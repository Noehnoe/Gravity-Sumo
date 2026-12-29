// Client-side state reconstruction: snapshot interpolation for everything,
// plus client-side prediction + smooth reconciliation for the local player.
import { ARENAS, ARENA_INDEX } from '../data/arenas.js';
import { makePlayer, stepMotion, NET_FIELDS, NET_FLAGS } from '../sim/player.js';
import { INTRO_TIME, DT, castEvent, LOCAL_CAST } from '../sim/world.js';
import { decodeSnapshot, SNAP_EVERY } from './protocol.js';
import { lerp, wrapAngle } from '../core/util.js';

const STEP = SNAP_EVERY * DT * 1000; // ms between snapshots
// How far behind the host we show the others: just enough to cover how unevenly snapshots arrive right now.
// A steady connection gets a short delay, a shaky one a longer delay instead of stops and jumps.
const MIN_DELAY = STEP * 1.3 + 8, MAX_DELAY = 300;
const MAX_PENDING = 120;

export class ClientSync {
  constructor(cfg, localSlot) {
    this.cfg = cfg; this.localSlot = localSlot;
    this.A = ARENAS[ARENA_INDEX[cfg.arena] ?? 0];
    this.buf = []; this.playT = null; this.latest = null;
    this.base = null; this.jitter = STEP * 0.6; // fastest trip seen lately (clock offset included), and how much later others came
    this.lastEv = -1;        // highest event id already played (events can repeat across snapshots)
    this.pending = [];       // unacked local inputs
    const me = cfg.players.find((p) => p.slot === localSlot);
    this.pred = me ? makePlayer(localSlot, me.fighter, me.name, null) : null;
    this.err = { x: 0, z: 0 };
    this.localEvents = [];
    this.lastPredPulse = 0;
  }

  push(msg) {
    const s = decodeSnapshot(msg);
    if (this.latest && s.tick <= this.latest.tick) return;
    this.latest = s;
    this.buf.push(s);
    if (this.buf.length > 40) this.buf.shift();
    const trip = performance.now() - s.tm;
    this.base = this.base === null ? trip : Math.min(this.base + 1, trip);
    const late = trip - this.base;
    if (late > 1500) { this.base = trip; this.jitter = STEP; } // a real break (host asleep), not a shaky line
    else this.jitter = Math.max(late, this.jitter * 0.985);
    if (this.playT === null) this.playT = s.tm - MIN_DELAY;
    this.reconcile();
  }

  playing(s) { return s.phase === 'play' || s.phase === 'roundEnd' || (s.phase === 'intro' && s.phaseT >= INTRO_TIME - 0.6); }

  // re-run unacknowledged inputs on top of the authoritative state
  reconcile() {
    const s = this.latest, me = s && s.players.find((p) => p.slot === this.localSlot);
    if (!me || !this.pred) return;
    const before = { x: this.pred.x, z: this.pred.z };
    for (const f of NET_FIELDS) this.pred[f] = me[f];
    for (const f of NET_FLAGS) this.pred[f] = me[f];
    this.pred.state = me.state;
    this.pending = this.pending.filter((i) => i.seq > me.ack);
    const frozen = !this.playing(s) || s.phase === 'matchEnd';
    if (s.timeScale >= 0.99) for (const inp of this.pending) { stepMotion(this.pred, inp, DT, this.A, s.arena, frozen); this.bump(); }
    this.pred.fxPulse = -1; this.pred.fxDash = false; this.pred.fxFall = false;
    // carry the visual error and let it decay so corrections are invisible
    const dx = before.x - this.pred.x, dz = before.z - this.pred.z;
    if (Math.hypot(dx, dz) < 3) { this.err.x += dx; this.err.z += dz; } else { this.err.x = this.err.z = 0; }
  }

  // keep the predicted fighter from sliding into rivals (the host does the real bounce; this only stops
  // our own copy from overlapping them while we wait for its answer)
  bump() {
    const p = this.pred, s = this.latest;
    if (!p || !s || p.state !== 'alive' || (p.fighter === 'wisp' && p.abilT > 0)) return;
    const R = p.st.radius * 2;
    for (const o of s.players) {
      if (o.slot === this.localSlot || o.state !== 'alive') continue;
      const f = this.cfg.players.find((q) => q.slot === o.slot); if (f?.fighter === 'wisp' && o.abilT > 0) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      if (d >= R || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, push = R - d;
      p.x += nx * push; p.z += nz * push;
      const vn = p.vx * nx + p.vz * nz; if (vn < 0) { p.vx -= vn * nx; p.vz -= vn * nz; }
    }
  }

  // called at the fixed 60 Hz rate with the input that was just sent to the host
  stepLocal(inp) {
    const s = this.latest; if (!s || !this.pred) return;
    this.pending.push(inp);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
    if (s.timeScale < 0.99) return;
    const frozen = !this.playing(s) || s.phase === 'matchEnd';
    stepMotion(this.pred, inp, DT, this.A, s.arena, frozen);
    this.bump();
    const p = this.pred;
    if (p.fxAbil) { const e = castEvent(p); if (e) this.localEvents.push({ ...e, local: 1 }); } // our own cast shows at once
    // instant local feedback for our own actions (server duplicates are filtered out)
    if (p.fxPulse >= 0) {
      const st = p.st, c = p.fxPulse, over = p.over;
      const r = st.pushRadius * (1 + 0.35 * c) * (over ? 1.55 : 1) + st.radius;
      this.localEvents.push({ type: 'pulse', s: this.localSlot, x: p.x, z: p.z, c, r, o: over ? 1 : 0, local: 1 });
    }
    if (p.fxDash && !p.fxBlink) this.localEvents.push({ type: 'dash', s: this.localSlot, x: p.x, z: p.z, local: 1 });
  }

  // advance the playout clock and build a render state; returns {view, events}
  frame(dt) {
    if (!this.latest) return { view: null, events: [] };
    const target = performance.now() - this.base - Math.min(MAX_DELAY, this.jitter + MIN_DELAY);
    this.playT += dt * 1000;
    const drift = target - this.playT;
    if (Math.abs(drift) > 250) this.playT = target; else this.playT += drift * Math.min(1, dt * 2);
    // events from every snapshot we have now "played"
    const events = [];
    const mine = (e) => e.s === this.localSlot && (e.type === 'pulse' || e.type === 'dash' || (e.type === 'abil' && LOCAL_CAST.has(e.k))); // already shown locally
    const take = (s) => { for (const e of s.events) { if (e.id <= this.lastEv) continue; this.lastEv = e.id; if (!mine(e)) events.push(e); } };
    for (const s of this.buf) if (s.tm <= this.playT + 1) take(s);
    if (this.playT >= this.latest.tm) take(this.latest); // never sit on events if the buffer was trimmed past them
    events.push(...this.localEvents); this.localEvents = [];

    // drop snapshots we no longer need
    while (this.buf.length > 2 && this.buf[1].tm <= this.playT) this.buf.shift();
    const a = this.buf[0], b = this.buf[1] || a;
    const span = b.tm - a.tm;
    const t = span > 0 ? Math.min(1, Math.max(0, (this.playT - a.tm) / span)) : 1;


    const view = {
      ...b, arena: { ...b.arena, r: lerp(a.arena.r, b.arena.r, t), angle: lerp(a.arena.angle, b.arena.angle, t) },
      players: b.players.map((pb) => {
        const pa = a.players.find((x) => x.slot === pb.slot) || pb;
        const o = { ...pb };
        if (pa.state === pb.state) {
          o.x = lerp(pa.x, pb.x, t); o.z = lerp(pa.z, pb.z, t); o.y = lerp(pa.y, pb.y, t);
          o.face = pa.face + wrapAngle(pb.face - pa.face) * t;
        }
        return o;
      }),
      powerups: b.powerups.map((ub) => { const ua = a.powerups.find((u) => u.id === ub.id); return ua ? { ...ub, x: lerp(ua.x, ub.x, t), z: lerp(ua.z, ub.z, t) } : ub; }),
      asteroids: b.asteroids.map((ab) => { const aa = a.asteroids.find((u) => u.id === ab.id); return aa ? { ...ab, x: lerp(aa.x, ab.x, t), z: lerp(aa.z, ab.z, t), rot: lerp(aa.rot, ab.rot, t) } : ab; }),
      objs: (b.objs || []).map((ob) => { const oa = (a.objs || []).find((u) => u.id === ob.id); return oa ? { ...ob, x: lerp(oa.x, ob.x, t), z: lerp(oa.z, ob.z, t) } : ob; }),
    };
    // local player: predicted state + decaying correction offset
    if (this.pred && this.latest.timeScale >= 0.99) {
      const k = Math.exp(-14 * dt); this.err.x *= k; this.err.z *= k;
      const i = view.players.findIndex((p) => p.slot === this.localSlot);
      if (i >= 0) {
        const p = this.pred, o = { ...view.players[i] };
        for (const f of NET_FIELDS) o[f] = p[f];
        for (const f of NET_FLAGS) o[f] = p[f];
        o.state = p.state; o.x = p.x + this.err.x; o.z = p.z + this.err.z;
        view.players[i] = o;
      }
    }
    return { view, events };
  }
}
