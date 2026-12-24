// CPU opponent. Produces the same input shape a human controller does.
import { edgeDistance, safeCenter } from './arena.js';
import { TAP_TIME } from './player.js';

const LEVELS = {
  // rest: extra pause after each pulse · mercy: how much less they prefer picking on humans · whiff: chance to mistime a pulse
  easy:   { react: 0.5, aimErr: 0.8, aggro: 0.35, caution: 1.6, charge: 0.12, dodge: 0.1, pickups: 0.3, rest: 1.4, mercy: 3.5, whiff: 0.45, ram: 0.05, abil: 0.12 },
  normal: { react: 0.32, aimErr: 0.45, aggro: 0.6, caution: 2.2, charge: 0.3, dodge: 0.3, pickups: 0.55, rest: 0.7, mercy: 1.8, whiff: 0.25, ram: 0.15, abil: 0.3 },
  hard:   { react: 0.12, aimErr: 0.15, aggro: 0.95, caution: 2.8, charge: 0.65, dodge: 0.75, pickups: 0.9, rest: 0.15, mercy: 0, whiff: 0.05, ram: 0.35, abil: 0.65 },
};

export class BotBrain {
  constructor(level, rnd) {
    this.L = LEVELS[level] || LEVELS.normal; this.rnd = rnd;
    this.reset();
  }
  reset() {
    this.thinkT = 0; this.target = -1; this.goal = { x: 0, z: 0 };
    this.inp = { mx: 0, mz: 0, pulse: false, dash: 0, abil: 0, seq: 0 };
    this.holding = 0; this.holdGoal = 0; this.restT = 0; this.wander = this.rnd() * 6.28; this.dashWant = false;
  }

  think(w, p, dt) {
    const L = this.L, A = w.A, S = w.S, inp = this.inp;
    if (p.state !== 'alive') { inp.mx = inp.mz = 0; inp.pulse = false; return inp; }
    // opening beat: everyone gets a moment to find their feet before CPUs start swinging
    const opening = w.phase === 'play' && w.roundT < 0.9 + this.rnd() * 0.1;
    if (opening) { inp.pulse = false; this.holding = 0; }

    // pulse hold state machine (keeps holding until goal reached, even between thinks)
    if (this.holding > 0) {
      this.holding += dt;
      if (this.holding >= this.holdGoal) { inp.pulse = false; this.holding = 0; }
    }

    this.thinkT -= dt; this.restT -= dt;
    if (this.thinkT > 0 || opening) { if (opening) { inp.mx *= 0.5; inp.mz *= 0.5; } return inp; }
    this.thinkT = L.react * (0.7 + this.rnd() * 0.6);

    const edge = edgeDistance(A, S, p.x, p.z) + p.st.radius * 0.9;
    const home = safeCenter(A, S, p.x, p.z);
    let hx = home.x - p.x, hz = home.z - p.z; const hd = Math.hypot(hx, hz) || 1; hx /= hd; hz /= hd;

    // pick the most vulnerable rival
    let best = null, bestScore = 1e9;
    for (const q of w.players) {
      if (q === p || q.state !== 'alive') continue;
      const qe = edgeDistance(A, S, q.x, q.z) + q.st.radius * 0.9;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      // spread out: don't all dog-pile one player; go easier on humans at lower difficulties
      const piled = w.players.some((o) => o !== p && o.bot && w.brains[o.slot]?.target === q.slot) ? 2.5 : 0;
      const s = qe * 1.2 + d * 0.5 + (q.slot === this.target ? -1.5 : 0) + piled + (q.bot ? 0 : L.mercy);
      if (s < bestScore) { bestScore = s; best = q; }
    }
    this.target = best ? best.slot : -1;

    let mx = 0, mz = 0;
    const danger = edge < L.caution;
    const sp = Math.hypot(p.vx, p.vz);
    const outward = sp > 0.1 ? -(p.vx * hx + p.vz * hz) / sp : 0;

    if (danger) {
      mx = hx; mz = hz;
      // emergency dash home when sliding out
      if (edge < 1.3 && outward > 0.3 && p.dashCd <= 0 && this.rnd() < 0.5 + L.dodge * 0.5) { inp.dash++; }
    } else if (best) {
      const dx = best.x - p.x, dz = best.z - p.z, d = Math.hypot(dx, dz) || 1;
      // stand between rival and its safe centre, then push outward
      const bh = safeCenter(A, S, best.x, best.z);
      let ox = best.x - bh.x, oz = best.z - bh.z; const od = Math.hypot(ox, oz) || 1; ox /= od; oz /= od;
      const gx = best.x - ox * 2.4, gz = best.z - oz * 2.4;
      let tx = gx - p.x, tz = gz - p.z; const td = Math.hypot(tx, tz) || 1;
      if (td > 0.6) { mx = tx / td; mz = tz / td; } else { mx = dx / d; mz = dz / d; }
      mx = mx * L.aggro + hx * (1 - L.aggro) * 0.4; mz = mz * L.aggro + hz * (1 - L.aggro) * 0.4;

      const reach = p.st.pushRadius + p.st.radius + best.st.radius;
      const align = (dx / d) * ox + (dz / d) * oz; // >0 means pushing them off the edge
      if (p.pulseCd <= 0 && this.holding === 0 && this.restT <= 0 && this.rnd() > L.whiff) {
        if (d < reach * 0.85 && align > 0.15 - L.aggro * 0.2) {
          this.press(this.rnd() < L.charge * 0.4 ? 0.45 + this.rnd() * 0.3 : TAP_TIME * 0.5);
        } else if (d < p.st.pullRadius * 0.9 && d > reach && this.rnd() < L.charge * 0.6 && edge > 3) {
          // pull them in then blast
          this.press(0.55 + p.st.chargeTime * 0.7);
        }
      }
      // ram if aligned and close
      if (p.dashCd <= 0 && d < 4.2 && d > 1.9 && align > 0.5 && edge > 3 && this.rnd() < L.ram) inp.dash++;
      // dodge an incoming charged pull
      if (best.charging && best.charge > 0.5 && d < best.st.pullRadius && p.dashCd <= 0 && this.rnd() < L.dodge) {
        mx = -dx / d * 0.4 + hx * 0.6; mz = -dz / d * 0.4 + hz * 0.6; inp.dash++;
      }
    } else {
      this.wander += (this.rnd() - 0.5) * 1.5;
      mx = hx * 0.5 + Math.cos(this.wander) * 0.3; mz = hz * 0.5 + Math.sin(this.wander) * 0.3;
    }

    // signature ability
    if (best && p.abilCd <= 0 && p.abilT <= 0 && this.holding === 0 && this.rnd() < L.abil * (best.bot || !L.mercy ? 1 : 0.5)) {
      const dx = best.x - p.x, dz = best.z - p.z, d = Math.hypot(dx, dz) || 1;
      const be = edgeDistance(A, S, best.x, best.z) + best.st.radius * 0.9;
      const bh = safeCenter(A, S, best.x, best.z);
      let ox = best.x - bh.x, oz = best.z - bh.z; const od = Math.hypot(ox, oz) || 1;
      const align = (dx / d) * (ox / od) + (dz / d) * (oz / od);
      let use = false, aim = false;
      switch (p.fighter) {
        case 'bulwark': use = d < 5.5 && !danger; break;
        case 'zip': use = d < 9 && d > 2 && align > 0.2 && edge > 3; aim = true; break;
        case 'nova': use = d < 8.5 && align > -0.1; aim = true; break;
        case 'vortex': use = d < 9 && d > 3 && !danger; aim = true; break;
        case 'orbit': use = d < 6.2 && ((danger && be > edge + 2) || (be > 4 && edge < 2.5)); aim = true; break;
        case 'flare': use = d < 4 && !danger; break;
        case 'frostbite': use = d < 4.4 && be < 5 && !danger; break; // freeze them where a push finishes the job
        case 'magnus': use = d < 9 && d > 3.2 && edge > 3.5; aim = true; break; // only reel in from a safe spot
        case 'wisp': use = (danger && d < 5) || (best.charging && best.charge > 0.35 && d < best.st.pullRadius) || (best.dashT > 0 && d < 3); break;
        case 'starfall': use = d > 3.4 && d < 7.2 && Math.hypot(best.vx, best.vz) < 5; aim = true; break;
        case 'mossy': use = d < 5.2 && !danger; aim = true; break;
        case 'ringo': use = d < 9 && d > 2.4 && align > -0.3; aim = true; break;
      }
      if (use) { inp.abil++; if (aim) { mx = dx / d; mz = dz / d; } }
    }

    // power-ups
    if (!danger && w.powerups.length && this.rnd() < L.pickups) {
      let pu = null, pd = 1e9;
      for (const u of w.powerups) { const d = Math.hypot(u.x - p.x, u.z - p.z); if (d < pd) { pd = d; pu = u; } }
      if (pu && pd < 6 && edgeDistance(A, S, pu.x, pu.z) > 1.8) { mx = (pu.x - p.x) / pd; mz = (pu.z - p.z) / pd; }
    }
    // avoid black holes / asteroids lanes
    for (const wl of w.wells) {
      if (wl.owner === p.slot) continue;
      const dx = p.x - wl.x, dz = p.z - wl.z, d = Math.hypot(dx, dz) || 1;
      if (d < wl.r) { mx += dx / d * 1.2; mz += dz / d * 1.2; }
    }
    for (const o of w.objs || []) { // step out of meteor markers and spore clouds
      if (o.owner === p.slot || o.k === 'ring') continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1, R = o.r + p.st.radius + (o.k === 'meteor' ? 0.8 : 0.3);
      if (d < R && this.rnd() < L.dodge + 0.3) { const k = o.k === 'meteor' ? 1.8 : 1; mx += dx / d * k; mz += dz / d * k; }
    }
    for (const a of w.asteroids) {
      const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz) || 1;
      if (d < 6) { const sv = Math.hypot(a.vx, a.vz) || 1; const side = (dx * -a.vz + dz * a.vx) / sv >= 0 ? 1 : -1; mx += (-a.vz / sv) * side * 0.9; mz += (a.vx / sv) * side * 0.9; }
    }

    // aim error
    const err = (this.rnd() - 0.5) * L.aimErr;
    const c = Math.cos(err), s = Math.sin(err);
    const ml = Math.hypot(mx, mz) || 1;
    inp.mx = (mx * c - mz * s) / Math.max(ml, 1); inp.mz = (mx * s + mz * c) / Math.max(ml, 1);
    return inp;
  }

  press(holdTime) { this.inp.pulse = true; this.holding = 0.0001; this.holdGoal = holdTime; this.restT = holdTime + this.L.rest * (0.6 + this.rnd() * 0.8); }
}
