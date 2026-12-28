// Authoritative game simulation. Runs on the host only (or locally in practice mode).
import { ARENAS, ARENA_INDEX } from '../data/arenas.js';
import { rng, clamp } from '../core/util.js';
import { createArenaState, updateArenaState, onSurface, spawnPoints, randomSurfacePoint, safeCenter, SUDDEN_DEATH } from './arena.js';
import { makePlayer, stepMotion, massOf, phasing, EMPTY_INPUT, FROST_TIME } from './player.js';
import { BotBrain } from './bot.js';

export const DT = 1 / 60;
export const INTRO_TIME = 3.4;
export const ROUND_END_TIME = 3.6;
export const POWERUPS = ['heavy', 'blink', 'blackhole', 'overcharge', 'shield'];
export const REACH = { beam: 9.5, sing: 4.2, frost: 4.6, meteor: 5.2, spore: 2.4 };
// The cast event of abilities that don't depend on who is hit, so a guest can show its own cast at once
// (the host's copy of the same event is then skipped). Orbit's swap and Magnus's tether need the host.
export function castEvent(p) {
  const fx = Math.cos(p.face), fz = Math.sin(p.face), b = { type: 'abil', s: p.slot, x: p.x, z: p.z, f: p.face };
  switch (p.fighter) {
    case 'bulwark': return { ...b, k: 'leap' };
    case 'zip': return { ...b, k: 'rush' };
    case 'flare': return { ...b, k: 'aura' };
    case 'nova': return { ...b, k: 'beam', r: REACH.beam };
    case 'vortex': return { ...b, k: 'sing', tx: p.x + fx * REACH.sing, tz: p.z + fz * REACH.sing };
    case 'frostbite': return { ...b, k: 'frost', r: REACH.frost + p.st.radius };
    case 'wisp': return { ...b, k: 'phase' };
    case 'starfall': return { ...b, k: 'meteorCall', tx: p.x + fx * REACH.meteor, tz: p.z + fz * REACH.meteor };
    case 'mossy': return { ...b, k: 'spore', tx: p.x + fx * REACH.spore, tz: p.z + fz * REACH.spore };
    case 'ringo': return { ...b, k: 'toss' };
    default: return null;
  }
}
export const LOCAL_CAST = new Set(['leap', 'rush', 'aura', 'beam', 'sing', 'frost', 'phase', 'meteorCall', 'spore', 'toss']);
const KO_CREDIT_WINDOW = 5;

export class World {
  constructor(cfg) {
    this.cfg = cfg;
    this.arenaId = cfg.arena;
    this.A = ARENAS[ARENA_INDEX[cfg.arena] ?? 0];
    this.S = createArenaState(this.A);
    this.rnd = rng(cfg.seed || (Math.random() * 1e9) | 0);
    this.roundsToWin = cfg.roundsToWin || 5;
    this.players = cfg.players.map((p) => makePlayer(p.slot, p.fighter, p.name, p.bot));
    this.brains = {};
    for (const p of this.players) if (p.bot) this.brains[p.slot] = new BotBrain(p.bot, this.rnd);
    this.scores = {}; for (const p of this.players) this.scores[p.slot] = 0;
    this.round = 0; this.phase = 'intro'; this.phaseT = 0; this.roundT = 0; this.time = 0;
    this.events = []; this.eid = 1;
    this.powerups = []; this.puId = 1; this.puTimer = 6;
    this.wells = []; this.objs = []; this.objId = 1; // objs: meteors, spore clouds, thrown rings
    this.asteroids = []; this.astId = 1; this.astTimer = 4;
    this.timeScale = 1; this.slowT = 0; this.bumpT = {};
    this.roundWinner = -1; this.matchWinner = -1;
    this.suddenDeath = false; this.bridgeBroken = false; this.lastCount = -1;
    this.startRound();
  }

  // hand a slot to the CPU (player dropped) or give it back to a human (rejoined)
  setBot(slot, level) {
    const p = this.player(slot); if (!p) return;
    p.bot = level || null;
    if (level) this.brains[slot] = new BotBrain(level, this.rnd); else delete this.brains[slot];
  }

  emit(type, data = {}) { this.events.push({ id: this.eid++, type, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }
  player(slot) { return this.players.find((p) => p.slot === slot); }

  startRound() {
    this.round++; this.phase = 'intro'; this.phaseT = 0; this.roundT = 0;
    this.S = createArenaState(this.A);
    this.powerups = []; this.wells = []; this.objs = []; this.asteroids = []; this.puTimer = 6; this.astTimer = 5;
    this.suddenDeath = false; this.bridgeBroken = false; this.lastCount = -1; this.roundWinner = -1; this.finalLock = -1;
    const pts = spawnPoints(this.A, this.S, this.players.length);
    this.players.forEach((p, i) => {
      Object.assign(p, {
        x: pts[i].x, z: pts[i].z, y: 0, vx: 0, vz: 0, vy: 0, face: pts[i].face,
        state: 'alive', fallT: 0, pulseCd: 0, dashCd: 0, dashT: 0, holdT: -1, charge: 0, charging: false,
        heavyT: 0, blink: false, over: false, shield: false, bedrock: false, frostT: 0, slowT: 0,
        abilCd: INTRO_TIME + 1.2, abilT: 0, guardT: 0, rushHit: null, zapT: {},
        lastHitBy: -1, lastHitT: -99, stunT: 0,
      });
    });
    for (const k in this.brains) this.brains[k].reset();
    this.emit('roundStart', { round: this.round });
  }

  // inputs: { [slot]: input }
  tick(inputs, dt = DT) {
    this.time += dt;
    if (this.slowT > 0) { this.slowT -= dt / Math.max(this.timeScale, 0.05); if (this.slowT <= 0) this.timeScale = 1; }
    this.phaseT += dt;
    const A = this.A, S = this.S;

    if (this.phase === 'intro') {
      const n = Math.ceil(INTRO_TIME - 0.6 - this.phaseT);
      if (n !== this.lastCount && n >= 1 && n <= 3) { this.lastCount = n; this.emit('count', { n }); }
      if (this.phaseT >= INTRO_TIME - 0.6 && this.lastCount !== 0) { this.lastCount = 0; this.emit('go'); }
      if (this.phaseT >= INTRO_TIME) { this.phase = 'play'; this.phaseT = 0; }
    }
    const playing = this.phase === 'play' || (this.phase === 'intro' && this.phaseT >= INTRO_TIME - 0.6);
    if (this.phase === 'play' || this.phase === 'roundEnd') {
      this.roundT += dt;
      if (this.phase === 'play') {
        updateArenaState(A, S, this.roundT, dt);
        if (!this.suddenDeath && this.roundT >= SUDDEN_DEATH) { this.suddenDeath = true; this.emit('suddenDeath'); }
        if (A.shape === 'twin' && !this.bridgeBroken && S.bridge === 0) { this.bridgeBroken = true; this.emit('bridgeBreak'); }
      }
    }

    // --- players
    for (const p of this.players) {
      let inp = inputs[p.slot] || EMPTY_INPUT;
      if (p.bot && this.brains[p.slot]) inp = this.brains[p.slot].think(this, p, dt);
      // Survivors keep control after the last KO (round end and the final slow-mo) so they can run
      // around and show off; only the podium and the pre-countdown freeze them.
      const safe = p.slot === this.finalLock || this.phase === 'roundEnd';
      const frozen = (!playing && this.phase !== 'roundEnd') || this.phase === 'matchEnd';
      stepMotion(p, inp, dt, A, S, frozen);
      this.emoteInput(p, inp, dt);
      if (safe) {
        if (p.state === 'falling' && p.fallT < 0.25) { // the winner can never throw away a decided round by walking off
          p.state = 'alive'; p.fxFall = false; p.y = 0; p.vy = 0; p.fallT = 0; p.vx = 0; p.vz = 0;
          const c = safeCenter(A, S, p.x, p.z);
          for (let i = 0; i < 40 && !onSurface(A, S, p.x, p.z, p.st.radius * 0.6); i++) { p.x += (c.x - p.x) * 0.08; p.z += (c.z - p.z) * 0.08; }
        }
      }
      if (p.fxPulse >= 0) this.firePulse(p, p.fxPulse);
      if (p.fxDash) this.emit(p.fxBlink ? 'blink' : 'dash', { s: p.slot, x: p.x, z: p.z, x0: p.fxBlink?.x0, z0: p.fxBlink?.z0, f: p.face });
      if (p.fxAbil) this.fireAbility(p);
      if (p.fxSlam) this.quake(p);
      if (p.fxFall) this.onFall(p);
      if (p.charging) this.applyPull(p, dt);
    }

    this.updateWells(dt);
    this.updateObjs(dt);
    this.collidePlayers();
    this.updateAuras();
    if (A.asteroids) this.updateAsteroids(dt);
    if (this.phase === 'play') this.updatePowerups(dt);
    this.updateRoundFlow();
  }

  // ---------------------------------------------------------------- combat
  firePulse(p, charge) {
    const st = p.st, over = p.over;
    const radius = (st.pushRadius * (1 + 0.35 * charge)) * (over ? 1.55 : 1);
    const force = st.pushForce * (1 + st.chargeBonus * charge) * (over ? 1.9 : 1);
    p.over = false;
    this.emit('pulse', { s: p.slot, x: p.x, z: p.z, c: charge, r: radius + st.radius, o: over ? 1 : 0 });
    let hits = 0;
    for (const q of this.players) {
      if (q === p || q.state !== 'alive') continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001;
      const reach = radius + st.radius + q.st.radius;
      if (d > reach) continue;
      const fall = Math.pow(clamp(1 - (d - st.radius - q.st.radius) / radius, 0, 1), 0.6);
      let mag = force * (0.35 + 0.65 * fall);
      mag = this.applyDefenses(q, mag);
      if (mag <= 0) continue;
      const m = massOf(q);
      q.vx += (dx / d) * mag / m; q.vz += (dz / d) * mag / m;
      q.stunT = Math.max(q.stunT, 0.12 + 0.25 * charge);
      q.lastHitBy = p.slot; q.lastHitT = this.time; q.holdT = -1; q.charging = false; q.charge = 0;
      hits++;
      this.emit('hit', { a: p.slot, b: q.slot, x: q.x, z: q.z, f: mag / m, k: 'pulse' });
    }
    for (const a of this.asteroids) {
      const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz) || 0.001;
      if (d > radius + st.radius + a.r) continue;
      a.vx += (dx / d) * force * 0.5 / a.m; a.vz += (dz / d) * force * 0.5 / a.m;
    }
    // small recoil gives the blast weight
    const rec = 1.2 + 2.2 * charge; p.vx -= Math.cos(p.face) * rec * 0.15; p.vz -= Math.sin(p.face) * rec * 0.15;
    return hits;
  }

  // ---------------------------------------------------------------- signature abilities
  // shove q along (dx,dz) with delta-v mag (mass-1 units), crediting `by` for the KO
  knock(by, q, dx, dz, mag, stun, kind) {
    const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
    mag = this.applyDefenses(q, mag); if (mag <= 0) return;
    const m = massOf(q); q.vx += dx * mag / m; q.vz += dz * mag / m;
    q.stunT = Math.max(q.stunT, stun); q.holdT = -1; q.charging = false; q.charge = 0;
    if (by && by !== q) { q.lastHitBy = by.slot; q.lastHitT = this.time; }
    this.emit('hit', { a: by && by !== q ? by.slot : -1, b: q.slot, x: q.x - dx * q.st.radius * 0.6, z: q.z - dz * q.st.radius * 0.6, f: mag / m, k: kind });
  }

  fireAbility(p) {
    const fx = Math.cos(p.face), fz = Math.sin(p.face), base = { s: p.slot, x: p.x, z: p.z, f: p.face };
    switch (p.fighter) {
      case 'bulwark': this.emit('abil', { k: 'leap', ...base }); break;
      case 'zip': p.rushHit = {}; this.emit('abil', { k: 'rush', ...base }); break;
      case 'flare': p.zapT = {}; this.emit('abil', { k: 'aura', ...base }); break;
      case 'nova': { // long narrow beam
        const range = REACH.beam, cosA = Math.cos(0.42);
        this.emit('abil', { k: 'beam', ...base, r: range });
        for (const q of this.players) {
          if (q === p || q.state !== 'alive') continue;
          const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001;
          if (d > range + q.st.radius || (dx * fx + dz * fz) / d < cosA) continue;
          this.knock(p, q, fx * 0.75 + dx / d * 0.25, fz * 0.75 + dz / d * 0.25, 17 + 9 * (1 - d / range), 0.3, 'beam');
        }
        p.vx -= fx * 3; p.vz -= fz * 3;
        break;
      }
      case 'vortex': { // thrown singularity: pulls for 2 s, then detonates
        const x = p.x + fx * REACH.sing, z = p.z + fz * REACH.sing;
        this.wells.push({ x, z, t: 2.0, r: 6.5, owner: p.slot, pull: 34, boom: true });
        this.emit('abil', { k: 'sing', ...base, tx: x, tz: z });
        break;
      }
      case 'orbit': { // swap places with the nearest rival ahead (or anyone close)
        let tgt = null, bs = 1e9;
        for (const q of this.players) {
          if (q === p || q.state !== 'alive') continue;
          const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001, ahead = (dx * fx + dz * fz) / d;
          if (d > 6.5 || ahead < 0.55) continue; // short range, must be aimed
          const sc = d - ahead * 3; if (sc < bs) { bs = sc; tgt = q; }
        }
        if (!tgt) { p.abilCd = 2; this.emit('abil', { k: 'fizzle', ...base }); break; }
        const x0 = p.x, z0 = p.z;
        p.x = tgt.x; p.z = tgt.z; tgt.x = x0; tgt.z = z0;
        // the rival keeps control (no stun); Orbit pays with a short warp recovery
        p.vx = 0; p.vz = 0; tgt.vx *= 0.4; tgt.vz *= 0.4; p.stunT = Math.max(p.stunT, 0.55);
        tgt.lastHitBy = p.slot; tgt.lastHitT = this.time;
        this.emit('abil', { k: 'swap', s: p.slot, b: tgt.slot, x: p.x, z: p.z, x0, z0 });
        break;
      }
      case 'frostbite': { // frost nova: rivals close by lose their grip and slide
        const R = REACH.frost;
        this.emit('abil', { k: 'frost', ...base, r: R + p.st.radius });
        for (const q of this.players) {
          if (q === p || q.state !== 'alive' || phasing(q)) continue;
          const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001;
          if (d > R + p.st.radius + q.st.radius) continue;
          if (q.shield) { this.applyDefenses(q, 99); continue; }
          q.frostT = FROST_TIME; this.knock(p, q, dx / d, dz / d, 4, 0.15, 'frost');
        }
        break;
      }
      case 'magnus': { // magnet tether: yank the rival you're facing up to you
        let tgt = null, bs = 1e9;
        for (const q of this.players) {
          if (q === p || q.state !== 'alive' || phasing(q)) continue;
          const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001, ahead = (dx * fx + dz * fz) / d;
          if (d > 9.5 || ahead < 0.5) continue;
          const sc = d - ahead * 4; if (sc < bs) { bs = sc; tgt = q; }
        }
        if (!tgt) { p.abilCd = 2; this.emit('abil', { k: 'tetherMiss', ...base }); break; }
        const dx = p.x - tgt.x, dz = p.z - tgt.z, d = Math.hypot(dx, dz) || 0.001;
        this.emit('abil', { k: 'tether', ...base, b: tgt.slot, tx: tgt.x, tz: tgt.z });
        this.knock(p, tgt, dx, dz, 6 + d * 1.15, 0.45, 'tether');
        break;
      }
      case 'wisp': this.emit('abil', { k: 'phase', ...base }); break;
      case 'starfall': { // a meteor lands on the marked spot a second later
        const x = p.x + fx * REACH.meteor, z = p.z + fz * REACH.meteor;
        this.objs.push({ id: this.objId++, k: 'meteor', x, z, t: 1.0, r: 2.9, owner: p.slot });
        this.emit('abil', { k: 'meteorCall', ...base, tx: x, tz: z });
        break;
      }
      case 'mossy': { // sticky spore cloud just ahead
        const x = p.x + fx * REACH.spore, z = p.z + fz * REACH.spore;
        this.objs.push({ id: this.objId++, k: 'spore', x, z, t: 3.6, r: 3.3, owner: p.slot });
        this.emit('abil', { k: 'spore', ...base, tx: x, tz: z });
        break;
      }
      case 'ringo': { // boomerang ring
        this.objs.push({ id: this.objId++, k: 'ring', x: p.x + fx, z: p.z + fz, vx: fx * 21, vz: fz * 21, t: 0, r: 0.55, owner: p.slot, back: false, hit: {} });
        this.emit('abil', { k: 'toss', ...base });
        break;
      }
    }
  }

  // meteors, spore clouds and Ringo's ring
  updateObjs(dt) {
    for (const o of this.objs) {
      const owner = this.player(o.owner);
      if (o.k === 'meteor') {
        o.t -= dt;
        if (o.t > 0) continue;
        o.dead = true;
        this.emit('abil', { k: 'meteor', s: o.owner, x: o.x, z: o.z, r: o.r });
        for (const q of this.players) {
          if (q.state !== 'alive' || q.slot === o.owner) continue;
          const dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz) || 0.001;
          if (d > o.r + q.st.radius) continue;
          this.knock(owner || q, q, dx / d, dz / d, 15 + 9 * clamp(1 - d / o.r, 0, 1), 0.4, 'meteor');
        }
        for (const a of this.asteroids) { const dx = a.x - o.x, dz = a.z - o.z, d = Math.hypot(dx, dz) || 0.001; if (d < o.r + a.r) { a.vx += dx / d * 7; a.vz += dz / d * 7; } }
      } else if (o.k === 'spore') {
        o.t -= dt; if (o.t <= 0) { o.dead = true; continue; }
        for (const q of this.players) {
          if (q.state !== 'alive' || q.slot === o.owner || phasing(q)) continue;
          if (Math.hypot(q.x - o.x, q.z - o.z) < o.r + q.st.radius * 0.5) { q.slowT = Math.max(q.slowT, 0.2); q.lastHitBy = o.owner; q.lastHitT = this.time; }
        }
      } else if (o.k === 'ring') {
        o.t += dt;
        if (!o.back && o.t > 0.42) { o.back = true; o.hit = {}; }
        if (o.back) { // home in on Ringo (or fade out if Ringo is gone)
          if (!owner || owner.state !== 'alive' || o.t > 2.4) { o.dead = true; continue; }
          const dx = owner.x - o.x, dz = owner.z - o.z, d = Math.hypot(dx, dz) || 0.001;
          if (d < owner.st.radius + 0.3) { o.dead = true; this.emit('abil', { k: 'catch', s: o.owner, x: owner.x, z: owner.z }); continue; }
          const sp = 23; o.vx += (dx / d * sp - o.vx) * Math.min(1, dt * 9); o.vz += (dz / d * sp - o.vz) * Math.min(1, dt * 9);
        }
        o.x += o.vx * dt; o.z += o.vz * dt;
        for (const q of this.players) {
          if (q.state !== 'alive' || q.slot === o.owner || o.hit[q.slot] || phasing(q)) continue;
          const dx = q.x - o.x, dz = q.z - o.z;
          if (Math.hypot(dx, dz) > q.st.radius + o.r) continue;
          o.hit[q.slot] = 1;
          const sp = Math.hypot(o.vx, o.vz) || 1;
          this.knock(owner || q, q, o.vx / sp, o.vz / sp, 13, 0.28, 'ring');
        }
      }
    }
    this.objs = this.objs.filter((o) => !o.dead);
  }

  // Emotes travel as a counter*8+id in the input so a tap can't be lost between packets.
  emoteInput(p, inp, dt) {
    p.emoteCd = Math.max(0, p.emoteCd - dt);
    if (p.botEmote > 0 && (p.botEmote -= dt) <= 0) { if (p.state === 'alive' && p.emoteCd <= 0) { p.emoteCd = 1.1; this.emit('emote', { s: p.slot, e: p.botEmoteId }); } return; }
    const em = inp.emote | 0;
    if (em === p.lastEmote) return;
    const first = p.lastEmote < 0; p.lastEmote = em;
    const id = em & 7;
    if (first || !id || id > 4 || p.emoteCd > 0 || p.state !== 'alive') return;
    p.emoteCd = 1.1;
    this.emit('emote', { s: p.slot, e: id });
  }

  quake(p) { // Bulwark lands
    const R = 5.4;
    this.emit('abil', { k: 'quake', s: p.slot, x: p.x, z: p.z, r: R + p.st.radius });
    for (const q of this.players) {
      if (q === p || q.state !== 'alive') continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001;
      if (d > R + p.st.radius + q.st.radius) continue;
      // knockback slides ~v/friction, so soften the blast on slippery arenas (ice) to keep the throw distance fair
      const slick = clamp((this.A.friction || 3.2) / 3.2, 0.3, 1);
      this.knock(p, q, dx / d, dz / d, (12 + 12 * clamp(1 - (d - p.st.radius) / R, 0, 1)) * slick, 0.4 * (0.5 + 0.5 * slick), 'quake');
    }
    for (const a of this.asteroids) { const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz) || 0.001; if (d < R + a.r) { a.vx += dx / d * 8; a.vz += dz / d * 8; } }
  }

  updateAuras() { // Flare's static field zaps anything it touches
    for (const p of this.players) {
      if (p.fighter !== 'flare' || p.abilT <= 0 || p.state !== 'alive') continue;
      for (const q of this.players) {
        if (q === p || q.state !== 'alive') continue;
        const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.001;
        if (d > p.st.radius + q.st.radius + 0.5) continue;
        if (this.time < (p.zapT[q.slot] || 0)) continue;
        p.zapT[q.slot] = this.time + 0.8;
        this.knock(p, q, dx / d, dz / d, 11, 0.08, 'zap'); // only a flinch: victims can always steer back
      }
    }
  }

  applyDefenses(q, mag) {
    if (phasing(q)) return 0; // Wisp's phase shift: nothing can push it
    if (q.shield && mag > 3) { q.shield = false; this.emit('shieldPop', { s: q.slot, x: q.x, z: q.z }); return 0; }
    if (q.bedrock && mag > 10) { q.bedrock = false; this.emit('bedrock', { s: q.slot, x: q.x, z: q.z }); return mag * 0.35; }
    return mag;
  }

  applyPull(p, dt) {
    const st = p.st, R = st.pullRadius * (0.6 + 0.4 * p.charge) + st.radius;
    for (const q of this.players) {
      if (q === p || q.state !== 'alive' || phasing(q)) continue;
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 0.001;
      if (d > R || d < st.radius + q.st.radius + 0.15) continue;
      const f = st.pullForce * Math.sqrt(1 - d / R) * (0.5 + 0.5 * p.charge) / massOf(q);
      q.vx += (dx / d) * f * dt; q.vz += (dz / d) * f * dt;
      q.lastHitBy = p.slot; q.lastHitT = this.time;
    }
  }

  updateWells(dt) {
    for (const w of this.wells) {
      w.t -= dt;
      for (const q of this.players) {
        if (q.state !== 'alive' || q.slot === w.owner || phasing(q)) continue;
        const dx = w.x - q.x, dz = w.z - q.z, d = Math.hypot(dx, dz) || 0.001;
        if (d > w.r) continue;
        const f = (w.pull || 26) * Math.sqrt(1 - d / w.r) / massOf(q);
        // swirl a little so it reads as a vortex
        q.vx += ((dx / d) * f + (-dz / d) * f * 0.35) * dt; q.vz += ((dz / d) * f + (dx / d) * f * 0.35) * dt;
        q.lastHitBy = w.owner; q.lastHitT = this.time;
      }
    }
    for (const w of this.wells) if (w.t <= 0 && w.boom) {
      this.emit('abil', { k: 'boom', s: w.owner, x: w.x, z: w.z });
      const owner = this.player(w.owner);
      for (const q of this.players) {
        if (q.state !== 'alive' || q.slot === w.owner) continue;
        const dx = q.x - w.x, dz = q.z - w.z, d = Math.hypot(dx, dz) || 0.001;
        if (d < 5.2) this.knock(owner || q, q, dx / d, dz / d, 13 + 9 * (1 - d / 5.2), 0.3, 'boom');
      }
    }
    this.wells = this.wells.filter((w) => w.t > 0);
  }

  collidePlayers() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]; if (a.state !== 'alive') continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j]; if (b.state !== 'alive') continue;
        if (phasing(a) || phasing(b)) continue; // Wisp glides straight through
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), rs = a.st.radius + b.st.radius;
        if (d >= rs || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d, ma = massOf(a), mb = massOf(b);
        // positional correction
        const pen = rs - d, wa = mb / (ma + mb), wb = ma / (ma + mb);
        a.x -= nx * pen * wa; a.z -= nz * pen * wa; b.x += nx * pen * wb; b.z += nz * pen * wb;
        // Zip's comet rush smashes straight through whoever it meets
        const rush = a.fighter === 'zip' && a.abilT > 0 ? a : b.fighter === 'zip' && b.abilT > 0 ? b : null;
        if (rush) {
          const o = rush === a ? b : a, sg = rush === a ? 1 : -1;
          rush.rushHit = rush.rushHit || {};
          if (!rush.rushHit[o.slot]) { rush.rushHit[o.slot] = 1; const sp = Math.hypot(rush.vx, rush.vz) || 1; this.knock(rush, o, nx * sg * 0.7 + rush.vx / sp * 0.5, nz * sg * 0.7 + rush.vz / sp * 0.5, 16, 0.3, 'rush'); }
          continue;
        }
        const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (vn <= 0) continue;
        // ramming: dashing bodies hit harder; base bounce slightly super-elastic for fun
        const boost = 1.18 + (a.dashT > 0 ? 0.75 * a.st.bump : 0) + (b.dashT > 0 ? 0.75 * b.st.bump : 0);
        let j0 = (1 + 0.55) * vn / (1 / ma + 1 / mb) * boost;
        const ja = this.applyDefenses(a, j0 / ma) * ma, jb = this.applyDefenses(b, j0 / mb) * mb;
        a.vx -= nx * ja / ma; a.vz -= nz * ja / ma;
        b.vx += nx * jb / mb; b.vz += nz * jb / mb;
        a.lastHitBy = b.slot; a.lastHitT = this.time; b.lastHitBy = a.slot; b.lastHitT = this.time;
        const f = j0 / Math.min(ma, mb);
        const key = a.slot * 8 + b.slot, last = this.bumpT[key] ?? -9;
        if (f > 2.6 && this.time - last > 0.22) {
          this.bumpT[key] = this.time;
          a.stunT = Math.max(a.stunT, 0.08); b.stunT = Math.max(b.stunT, 0.08);
          this.emit('hit', { a: a.slot, b: b.slot, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, f, k: 'bump' });
        }
      }
    }
  }

  onFall(p) {
    p.falls++;
    let by = -1;
    if (p.lastHitBy >= 0 && this.time - p.lastHitT < KO_CREDIT_WINDOW && p.lastHitBy !== p.slot) {
      by = p.lastHitBy; const k = this.player(by);
      if (k) { k.kos++; if (k.bot && k.state === 'alive' && this.rnd() < 0.45) { k.botEmote = 0.5 + this.rnd() * 0.5; k.botEmoteId = 1 + Math.floor(this.rnd() * 4); } }
    }
    const alive = this.players.filter((q) => q.state === 'alive');
    let final = false;
    if (alive.length === 1 && this.phase === 'play') {
      const w = alive[0];
      if (this.scores[w.slot] + 1 >= this.roundsToWin) { final = true; this.finalLock = w.slot; }
    }
    this.emit('ko', { s: p.slot, by, x: p.x, z: p.z, vx: p.vx, vz: p.vz, final: final ? 1 : 0 });
    if (final) { this.timeScale = 0.28; this.slowT = 1.6; }
  }

  // ---------------------------------------------------------------- powerups
  updatePowerups(dt) {
    const A = this.A, S = this.S;
    this.puTimer -= dt;
    if (this.puTimer <= 0 && this.powerups.length < 2) {
      this.puTimer = 7 + this.rnd() * 3;
      for (let tries = 0; tries < 10; tries++) {
        const pt = randomSurfacePoint(A, S, this.rnd, 0.62);
        if (this.players.every((p) => p.state !== 'alive' || Math.hypot(p.x - pt.x, p.z - pt.z) > 2.6)) {
          const type = POWERUPS[Math.floor(this.rnd() * POWERUPS.length)];
          this.powerups.push({ id: this.puId++, type, x: pt.x, z: pt.z, t: 0 });
          this.emit('puSpawn', { pu: type, x: pt.x, z: pt.z });
          break;
        }
      }
    }
    for (const u of this.powerups) {
      u.t += dt;
      if (A.rotation) { const a = A.rotation * dt, c = Math.cos(a), s = Math.sin(a); const x = u.x * c - u.z * s; u.z = u.x * s + u.z * c; u.x = x; }
      if (!onSurface(A, S, u.x, u.z, 0.4)) u.dead = true;
      if (u.t > 14) u.dead = true;
      if (u.dead || u.t < 0.6) continue;
      for (const p of this.players) {
        if (p.state !== 'alive') continue;
        if (Math.hypot(p.x - u.x, p.z - u.z) < p.st.radius + 0.75) { this.grant(p, u.type); u.dead = true; break; }
      }
    }
    this.powerups = this.powerups.filter((u) => !u.dead);
  }

  grant(p, type) {
    if (type === 'heavy') p.heavyT = 6.5;
    else if (type === 'blink') { p.blink = true; p.dashCd = 0; }
    else if (type === 'overcharge') { p.over = true; p.pulseCd = 0; }
    else if (type === 'shield') p.shield = true;
    else if (type === 'blackhole') {
      const d = 3.2; const x = p.x + Math.cos(p.face) * d, z = p.z + Math.sin(p.face) * d;
      this.wells.push({ x, z, t: 4.5, r: 6, owner: p.slot });
      this.emit('well', { x, z, s: p.slot });
    }
    this.emit('pickup', { s: p.slot, pu: type, x: p.x, z: p.z });
  }

  // ---------------------------------------------------------------- asteroids
  updateAsteroids(dt) {
    if (this.phase === 'play') {
      this.astTimer -= dt;
      if (this.astTimer <= 0) {
        this.astTimer = (this.suddenDeath ? 1.6 : 2.6) + this.rnd() * 2.2;
        const ang = this.rnd() * Math.PI * 2, dist = this.S.r + 22;
        const tx = (this.rnd() - 0.5) * this.S.r * 1.1, tz = (this.rnd() - 0.5) * this.S.r * 1.1;
        const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
        const sp = 7.5 + this.rnd() * 3.5, dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz);
        const r = 0.75 + this.rnd() * 0.7;
        this.asteroids.push({ id: this.astId++, x, z, vx: dx / d * sp, vz: dz / d * sp, r, m: 2.5 + r * 3, rot: this.rnd() * 6, seed: (this.rnd() * 1000) | 0 });
      }
    }
    for (const a of this.asteroids) {
      a.x += a.vx * dt; a.z += a.vz * dt; a.rot += dt * 1.5;
      if (Math.hypot(a.x, a.z) > this.A.radius + 34) a.dead = true;
      for (const p of this.players) {
        if (p.state !== 'alive') continue;
        const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz), rs = a.r + p.st.radius;
        if (d >= rs || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d, mp = massOf(p);
        p.x += nx * (rs - d); p.z += nz * (rs - d);
        const vn = (a.vx - p.vx) * nx + (a.vz - p.vz) * nz;
        if (vn <= 0) continue;
        let j = 1.7 * vn / (1 / a.m + 1 / mp);
        j = this.applyDefenses(p, j / mp) * mp;
        p.vx += nx * j / mp; p.vz += nz * j / mp; a.vx -= nx * j / a.m * 0.4; a.vz -= nz * j / a.m * 0.4;
        p.stunT = Math.max(p.stunT, 0.2);
        this.emit('hit', { a: -1, b: p.slot, x: p.x - nx * p.st.radius, z: p.z - nz * p.st.radius, f: j / mp, k: 'rock' });
      }
    }
    this.asteroids = this.asteroids.filter((a) => !a.dead);
  }

  // ---------------------------------------------------------------- round flow
  updateRoundFlow() {
    if (this.phase === 'play') {
      const alive = this.players.filter((p) => p.state === 'alive');
      const falling = this.players.some((p) => p.state === 'falling' && p.fallT < 1.1);
      this.endWait = alive.length <= 1 ? (this.endWait || 0) + DT : 0; // safety net: never wait more than 2.5 s
      if (alive.length <= 1 && (!falling || this.endWait > 2.5)) {
        this.endWait = 0;
        this.phase = 'roundEnd'; this.phaseT = 0;
        const w = alive[0];
        this.roundWinner = w ? w.slot : -1;
        if (w) this.scores[w.slot]++;
        const champ = w && this.scores[w.slot] >= this.roundsToWin;
        this.emit('roundEnd', { w: this.roundWinner, scores: { ...this.scores }, champ: champ ? 1 : 0 });
        if (champ) this.matchWinner = w.slot;
      }
    } else if (this.phase === 'roundEnd') {
      if (this.phaseT >= ROUND_END_TIME) {
        if (this.matchWinner >= 0) { this.phase = 'matchEnd'; this.phaseT = 0; this.emit('matchEnd', { w: this.matchWinner }); }
        else this.startRound();
      }
    }
  }
}
