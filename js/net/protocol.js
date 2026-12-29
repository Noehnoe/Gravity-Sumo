// Wire format. Snapshots are compact arrays with quantised floats (JSON over a reliable data channel).
import { NET_FIELDS, NET_FLAGS } from '../sim/player.js';
import { POWERUPS } from '../sim/world.js';

import { ARENA } from '../core/env.js';

export const PROTO = 3; // 3: inputs may travel in bundles, snapshots carry their match's id; 2: six new fighters + ability objects (meteors, spores, rings)
const OBJ_KINDS = ['meteor', 'spore', 'ring'];
// ticks per snapshot (60 Hz sim): 30 a second device to device, 20 through IU's rooms (the rate IU asks for)
export const SNAP_EVERY = ARENA ? 3 : 2;
const STATES = ['alive', 'falling', 'out'];
const PHASES = ['intro', 'play', 'roundEnd', 'matchEnd'];
const q = (v) => Math.round(v * 1000) / 1000;

export function encodeSnapshot(w, tick, acks, events, tm) {
  const p = w.players.map((pl) => {
    let flags = 0; NET_FLAGS.forEach((f, i) => { if (pl[f]) flags |= 1 << i; });
    const a = [pl.slot];
    for (const f of NET_FIELDS) a.push(q(pl[f]));
    a.push(flags, STATES.indexOf(pl.state), acks[pl.slot] || 0);
    return a;
  });
  return {
    t: 's', k: tick, tm: Math.round(tm),
    ph: PHASES.indexOf(w.phase), pt: q(w.phaseT), rt: q(w.roundT), rd: w.round, sd: w.suddenDeath ? 1 : 0,
    rw: w.roundWinner, mw: w.matchWinner, sc: w.players.map((pl) => w.scores[pl.slot]), ts: q(w.timeScale),
    ar: [q(w.S.r), q(w.S.angle), w.S.bridge, q(w.S.bridgeWarn)],
    p,
    pu: w.powerups.map((u) => [u.id, POWERUPS.indexOf(u.type), q(u.x), q(u.z), q(u.t)]),
    as: w.asteroids.map((a) => [a.id, q(a.x), q(a.z), q(a.vx), q(a.vz), q(a.r), q(a.rot), a.seed]),
    w: w.wells.map((x) => [q(x.x), q(x.z), q(x.t), x.r, x.owner]),
    o: w.objs.map((o) => [o.id, OBJ_KINDS.indexOf(o.k), q(o.x), q(o.z), q(o.t), q(o.r), o.owner, o.back ? 1 : 0]),
    e: events.length ? events : undefined,
  };
}

export function decodeSnapshot(m) {
  const players = m.p.map((a) => {
    const o = { slot: a[0] };
    NET_FIELDS.forEach((f, i) => { o[f] = a[1 + i]; });
    const base = 1 + NET_FIELDS.length;
    const flags = a[base];
    NET_FLAGS.forEach((f, i) => { o[f] = !!(flags & (1 << i)); });
    o.state = STATES[a[base + 1]]; o.ack = a[base + 2];
    return o;
  });
  const scores = {}; players.forEach((p, i) => { scores[p.slot] = m.sc[i]; });
  return {
    tick: m.k, tm: m.tm,
    phase: PHASES[m.ph], phaseT: m.pt, roundT: m.rt, round: m.rd, sd: !!m.sd,
    roundWinner: m.rw, matchWinner: m.mw, scores, timeScale: m.ts,
    arena: { r: m.ar[0], angle: m.ar[1], bridge: m.ar[2], bridgeWarn: m.ar[3] },
    players,
    powerups: m.pu.map((u) => ({ id: u[0], type: POWERUPS[u[1]], x: u[2], z: u[3], t: u[4] })),
    asteroids: m.as.map((a) => ({ id: a[0], x: a[1], z: a[2], vx: a[3], vz: a[4], r: a[5], rot: a[6], seed: a[7] })),
    wells: m.w.map((x) => ({ x: x[0], z: x[1], t: x[2], r: x[3], owner: x[4] })),
    objs: (m.o || []).map((o) => ({ id: o[0], k: OBJ_KINDS[o[1]], x: o[2], z: o[3], t: o[4], r: o[5], owner: o[6], back: !!o[7] })),
    events: m.e || [],
  };
}

// Input packet: {t:'i', s: seq, x, z, p, d}
export const encodeInput = (inp) => ({ t: 'i', s: inp.seq, x: q(inp.mx), z: q(inp.mz), p: inp.pulse ? 1 : 0, d: inp.dash, a: inp.abil | 0, f: inp.aim == null ? undefined : q(inp.aim), m: inp.emote | 0 });
export const decodeInput = (m) => ({ seq: m.s, mx: +m.x || 0, mz: +m.z || 0, pulse: !!m.p, dash: m.d | 0, abil: m.a | 0, aim: Number.isFinite(m.f) ? m.f : null, emote: m.m | 0 });
