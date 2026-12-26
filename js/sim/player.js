// Player state + the per-player motion step. stepMotion is deterministic and
// shared by the host simulation and by client-side prediction.
import { fighterStats, ABILITY_CD } from '../data/fighters.js';
import { onSurface } from './arena.js';
import { dampAngle } from '../core/util.js';

export const TAP_TIME = 0.17;     // hold shorter than this = tap pulse
export const FALL_GRAVITY = 30;
export const OUT_DEPTH = -18;
export const BLINK_DIST = 4.6;
// signature abilities (timings shared by host + prediction)
export const SLAM_TIME = 0.42;    // Bulwark hop before the quake lands
export const GUARD_TIME = 1.1;    // Bulwark is immovable after landing
export const RUSH_TIME = 0.36, RUSH_SPEED = 27; // Zip comet rush
export const AURA_TIME = 2.0;     // Flare static field
export const WARP_TIME = 0.5;     // Orbit warp wind-up (visible, rivals can step out of range; a hit cancels it)
export const PHASE_TIME = 1.6;    // Wisp phase shift
export const FROST_TIME = 1.6;    // Frostbite: how long a frozen rival slides without grip

export function makePlayer(slot, fighter, name, bot) {
  return {
    slot, fighter, name, bot: bot || null,
    st: fighterStats(fighter),
    x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, face: 0,
    state: 'alive', fallT: 0,
    pulseCd: 0, dashCd: 0, dashT: 0, holdT: -1, charge: 0, charging: false, pulseWas: false, lastDash: 0,
    heavyT: 0, blink: false, over: false, shield: false, bedrock: false, frostT: 0, slowT: 0,
    abilCd: 0, abilT: 0, guardT: 0, lastAbil: 0, lastEmote: -1, emoteCd: 0, fxAbil: false, fxSlam: false,
    lastHitBy: -1, lastHitT: -99, stunT: 0,
    fxPulse: -1, fxDash: false, fxBlink: null, fxFall: false,
    kos: 0, falls: 0,
  };
}

export const EMPTY_INPUT = { mx: 0, mz: 0, pulse: false, dash: 0, abil: 0, seq: 0 };

export const phasing = (p) => p.fighter === 'wisp' && p.abilT > 0;
export function massOf(p) { return p.st.mass * (p.heavyT > 0 ? 3 : 1) * (p.guardT > 0 ? 4 : 1); }

// Advance one player by dt with the given input. Writes fx* flags for the world to act on.
export function stepMotion(p, inp, dt, A, S, frozen = false) {
  p.fxPulse = -1; p.fxDash = false; p.fxBlink = null; p.fxFall = false; p.fxAbil = false; p.fxSlam = false;
  if (p.state === 'out') return;
  if (p.state === 'falling') {
    p.vy -= FALL_GRAVITY * dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    const k = Math.exp(-0.12 * dt); p.vx *= k; p.vz *= k;
    p.fallT += dt;
    if (p.y < OUT_DEPTH) p.state = 'out';
    return;
  }
  const st = p.st;
  p.pulseCd = Math.max(0, p.pulseCd - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.dashT = Math.max(0, p.dashT - dt);
  p.heavyT = Math.max(0, p.heavyT - dt);
  p.stunT = Math.max(0, p.stunT - dt);
  p.abilCd = Math.max(0, p.abilCd - dt);
  p.guardT = Math.max(0, p.guardT - dt);
  p.frostT = Math.max(0, p.frostT - dt);
  p.slowT = Math.max(0, p.slowT - dt);

  let mx = frozen ? 0 : inp.mx, mz = frozen ? 0 : inp.mz;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const pulse = !frozen && inp.pulse;

  // --- Pulse: tap to push, hold to pull + charge, release to blast
  if (pulse && !p.pulseWas) p.holdT = p.pulseCd <= 0 ? 0 : -1;
  if (pulse && p.holdT >= 0) {
    p.holdT += dt;
    if (p.holdT > TAP_TIME) { p.charging = true; p.charge = Math.min(1, (p.holdT - TAP_TIME) / st.chargeTime); }
  }
  if (!pulse && p.pulseWas && p.holdT >= 0) {
    p.fxPulse = p.charging ? p.charge : 0;
    p.holdT = -1; p.charging = false; p.charge = 0;
    p.pulseCd = st.pulseCooldown;
  }
  if (!pulse) { p.holdT = -1; p.charging = false; p.charge = 0; }
  p.pulseWas = pulse;

  // --- Facing
  const aim = Number.isFinite(inp.aim) ? inp.aim : null; // aim mode: face the mouse instead of the way you move
  if (aim !== null && p.stunT <= 0) p.face = dampAngle(p.face, aim, 22, dt);
  else if (ml > 0.15 && p.stunT <= 0) p.face = dampAngle(p.face, Math.atan2(mz, mx), 14, dt);

  // --- Dash
  if (!frozen && inp.dash !== p.lastDash) {
    p.lastDash = inp.dash;
    if (p.dashCd <= 0 && p.stunT <= 0) {
      let dx = Math.cos(p.face), dz = Math.sin(p.face);
      if (ml > 0.2) { dx = mx; dz = mz; }
      const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
      if (p.blink) {
        const x0 = p.x, z0 = p.z;
        p.x += dx * BLINK_DIST; p.z += dz * BLINK_DIST; p.blink = false;
        p.vx = dx * st.maxSpeed * 0.8; p.vz = dz * st.maxSpeed * 0.8;
        p.fxBlink = { x0, z0 };
      } else {
        p.vx = p.vx * 0.25 + dx * st.dashSpeed; p.vz = p.vz * 0.25 + dz * st.dashSpeed;
        p.dashT = st.dashTime;
      }
      p.face = Math.atan2(dz, dx);
      p.dashCd = st.dashCooldown;
      p.fxDash = true;
    }
  }

  // --- Signature ability (third button). Instant ones are resolved by the world on fxAbil.
  const abil = inp.abil | 0;
  if (!frozen && abil !== p.lastAbil) {
    p.lastAbil = abil;
    if (p.abilCd <= 0 && p.stunT <= 0 && p.abilT <= 0) {
      if (aim !== null) p.face = aim; else if (ml > 0.2) p.face = Math.atan2(mz, mx); // abilities fire toward the mouse in aim mode
      const dx = Math.cos(p.face), dz = Math.sin(p.face);
      p.abilCd = ABILITY_CD[p.fighter] || 8; p.fxAbil = true;
      if (p.fighter === 'bulwark') { p.abilT = SLAM_TIME; p.vx *= 0.3; p.vz *= 0.3; }
      else if (p.fighter === 'zip') { p.abilT = RUSH_TIME; p.vx = dx * RUSH_SPEED; p.vz = dz * RUSH_SPEED; p.dashT = RUSH_TIME; }
      else if (p.fighter === 'flare') p.abilT = AURA_TIME;
      else if (p.fighter === 'orbit') { p.abilT = WARP_TIME; p.fxAbil = false; } // swap resolves when the wind-up ends
      else if (p.fighter === 'wisp') p.abilT = PHASE_TIME;
      p.holdT = -1; p.charging = false; p.charge = 0;
    }
  }
  if (p.abilT > 0) {
    p.abilT = Math.max(0, p.abilT - dt);
    if (p.fighter === 'bulwark' && p.abilT === 0) { p.fxSlam = true; p.guardT = GUARD_TIME; }
    if (p.fighter === 'orbit') { if (p.stunT > 0.1) p.abilT = 0; else if (p.abilT === 0) p.fxAbil = true; } // getting hit cancels the warp
    if (p.fighter === 'zip') {
      const sp = Math.hypot(p.vx, p.vz) || 1;
      // edge brake: if the rush would carry Zip off the platform, stop short of the edge
      const ax = p.x + p.vx * 0.09, az = p.z + p.vz * 0.09;
      // leftover speeds scale with friction so the coast afterwards (~v / friction) stays short, even on ice
      const fr = A.friction || 3;
      if (!onSurface(A, S, ax, az, 0.35)) { p.abilT = 0; p.dashT = 0; const kb = Math.min(st.maxSpeed * 0.35, 1.0 * fr) / sp; p.vx *= kb; p.vz *= kb; }
      else if (p.abilT === 0) { const ke = Math.min(1, Math.min(st.maxSpeed * 1.1, 3.2 * fr) / sp); p.vx *= ke; p.vz *= ke; p.dashT = 0; } // rush over: back to normal speed
      else { const k = Math.max(sp, RUSH_SPEED * 0.85) / sp; p.vx *= k; p.vz *= k; }
    }
  }
  const slamming = p.fighter === 'bulwark' && p.abilT > 0, aura = p.fighter === 'flare' && p.abilT > 0, warping = p.fighter === 'orbit' && p.abilT > 0;
  const ghost = phasing(p), frost = p.frostT > 0, slow = p.slowT > 0;

  // --- Control acceleration (cannot push you past max speed, but knockback can)
  const ctrl = (p.stunT > 0 ? 0.25 : 1) * (slamming ? 0.2 : 1) * (aura ? 1.15 : 1) * (warping ? 0.3 : 1) * (frost ? 0.12 : 1) * (slow ? 0.5 : 1) * (ghost ? 1.15 : 1);
  const accel = st.accel * A.accelMul * (p.charging ? 0.42 : 1) * (p.heavyT > 0 ? 0.75 : 1) * ctrl;
  const maxS = st.maxSpeed * (p.charging ? 0.5 : 1) * (A.accelMul < 1 ? 1.25 : 1) * (aura ? 1.15 : 1) * (slow ? 0.45 : 1) * (ghost ? 1.15 : 1);
  const sp0 = Math.hypot(p.vx, p.vz);
  let nvx = p.vx + mx * accel * dt, nvz = p.vz + mz * accel * dt;
  const sp1 = Math.hypot(nvx, nvz);
  if (sp1 > maxS && sp1 > sp0) { const lim = Math.max(sp0, maxS) / sp1; nvx *= lim; nvz *= lim; }
  p.vx = nvx; p.vz = nvz;

  const fr = p.dashT > 0 ? 0.6 : A.friction * (p.heavyT > 0 ? 1.4 : 1) * (frost ? 0.35 : 1); // frozen: no grip, keeps sliding
  const k = Math.exp(-fr * dt); p.vx *= k; p.vz *= k;

  // --- Rotating platform carries you along
  if (A.rotation) {
    const a = A.rotation * dt, c = Math.cos(a), s = Math.sin(a);
    const x = p.x * c - p.z * s, z = p.x * s + p.z * c; p.x = x; p.z = z;
  }

  p.x += p.vx * dt; p.z += p.vz * dt; p.vy = 0;
  p.y = slamming ? Math.sin(Math.PI * (1 - p.abilT / SLAM_TIME)) * 1.5 : 0; // Bulwark's quake hop

  // still standing while any part of the body overlaps the platform (5% grace so a bare touch counts)
  if (!onSurface(A, S, p.x, p.z, -st.radius * 0.95)) {
    // carry momentum over the edge: guarantee an outward fling so you arc away from the rim
    // instead of stopping dead and dropping through it
    let ox = p.x, oz = p.z;
    if (A.shape === 'twin') { if (Math.abs(p.x) < A.offset - S.r * 0.5) { ox = 0; oz = Math.sign(p.z) || 1; } else ox = p.x - Math.sign(p.x) * A.offset; }
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const out = p.vx * ox + p.vz * oz, MIN_OUT = 4.5;
    if (out < MIN_OUT) { p.vx += ox * (MIN_OUT - out); p.vz += oz * (MIN_OUT - out); }
    p.state = 'falling'; p.fallT = 0; p.vy = 3.2; p.fxFall = true;
    p.holdT = -1; p.charging = false; p.charge = 0; p.abilT = 0; p.y = 0;
  }
}

// Fields copied across the network for each player (prediction needs all motion state).
export const NET_FIELDS = ['x', 'z', 'y', 'vx', 'vz', 'vy', 'face', 'pulseCd', 'dashCd', 'dashT', 'holdT', 'charge', 'heavyT', 'stunT', 'fallT', 'lastDash', 'abilCd', 'abilT', 'guardT', 'lastAbil', 'frostT', 'slowT'];
export const NET_FLAGS = ['charging', 'pulseWas', 'blink', 'over', 'shield', 'bedrock'];
