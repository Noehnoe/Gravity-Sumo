// Replay clips. ClipRecorder keeps recording the match on this device; when a round is over its last seconds
// can be packed into a small clip (whole numbers, only what changed from frame to frame: 5-20 KB).
// ClipPlayer turns a clip back into the same "view" objects the renderer gets during a match.
import { FIGHTERS } from '../data/fighters.js';
import { ARENAS } from '../data/arenas.js';
import { POWERUPS } from '../sim/world.js';
import { ARENA } from '../core/env.js';
import { t, pname } from '../core/i18n.js';

const FPS = 15, SECONDS = 11, TAIL = 1.7; // a clip: up to 11 s of the round plus the moment after it
const STATES = ['alive', 'falling', 'out'], KINDS = ['meteor', 'spore', 'ring'];
// [field, scale]: saved as Math.round(value * scale)
const F = [['x', 100], ['y', 100], ['z', 100], ['face', 100], ['charge', 20], ['dashT', 20], ['fallT', 20], ['abilT', 20], ['guardT', 10], ['heavyT', 10], ['stunT', 10], ['frostT', 10], ['slowT', 10]];
const FLAGS = ['charging', 'blink', 'over', 'shield', 'bedrock'], COLS = F.length + 2; // + flags, state
const EVENTS = new Set(['pulse', 'hit', 'abil', 'ko', 'dash', 'blink', 'shieldPop', 'bedrock', 'pickup', 'puSpawn', 'well', 'suddenDeath', 'bridgeBreak', 'emote', 'roundEnd']);
const EV_TEXT = new Set(['leap', 'rush', 'aura', 'beam', 'sing', 'fizzle', 'swap', 'frost', 'tetherMiss', 'tether', 'phase', 'meteorCall', 'spore', 'toss', 'meteor', 'catch', 'quake', 'boom', 'pulse', 'bump', 'rock', 'ring', 'zap', 'ram', 'slam', ...POWERUPS]);
const i = Math.round, r2 = (v) => Math.round(v * 100) / 100;

const packPlayer = (p) => { const a = F.map(([k, s]) => i((p[k] || 0) * s)); let fl = 0; FLAGS.forEach((f, n) => { if (p[f]) fl |= 1 << n; }); a.push(fl, Math.max(0, STATES.indexOf(p.state))); return a; };
const packThings = (v) => [
  (v.powerups || []).map((u) => [u.id, POWERUPS.indexOf(u.type), i(u.x * 10), i(u.z * 10), i((u.t || 0) * 10)]),
  (v.asteroids || []).map((a) => [a.id, i(a.x * 100), i(a.z * 100), i(a.vx * 10), i(a.vz * 10), i(a.r * 100), i(a.rot * 50), a.seed]),
  (v.wells || []).map((w) => [i(w.x * 100), i(w.z * 100), i(w.t * 50), i(w.r * 10), w.owner]),
  (v.objs || []).map((o) => [o.id, KINDS.indexOf(o.k), i(o.x * 100), i(o.z * 100), i(o.t * 50), i(o.r * 10), o.owner, o.back ? 1 : 0]),
];

export class ClipRecorder {
  constructor() { this.reset(null); }
  reset(cfg) { this.cfg = cfg; this.cur = null; this.last = null; }
  // called every frame of a match with the render view and that frame's events
  frame(dt, view, events) {
    if (!this.cfg || !view) return;
    for (const e of events) if (e.type === 'roundStart') { this.finish(); this.cur = { t: 0, acc: 0, f: [], e: [], end: 0, round: view.round }; }
    const c = this.cur; if (!c || (view.phase !== 'play' && view.phase !== 'roundEnd' && !c.f.length)) return;
    if (c.end && c.t > c.end + TAIL) { this.finish(); return; }
    dt *= view.timeScale || 1; c.t += dt; c.acc += dt; // game time: slow motion is added again when it plays back
    for (const e of events) {
      if (!EVENTS.has(e.type)) continue;
      const o = { type: e.type }; for (const k in e) if (k !== 'type' && k !== 'id' && k !== 'scores' && k !== 'final' && k !== 'champ') { if (typeof e[k] === 'number') o[k] = r2(e[k]); else if (typeof e[k] === 'string') o[k] = e[k]; }
      c.e.push([r2(c.t), o]);
      if (e.type === 'roundEnd') { c.end = c.t; c.winner = e.w; this.last = { ...c, done: false, src: c }; }
    }
    if (c.acc < 1 / FPS) return; c.acc %= 1 / FPS;
    const A = view.arena;
    c.f.push([i(c.t * 100), [i(A.r * 100), i(A.angle * 1000), A.bridge ? 1 : 0, i((A.bridgeWarn || 0) * 10)], view.players.map(packPlayer), packThings(view)]);
    const old = c.t - SECONDS - TAIL; while (c.f.length && c.f[0][0] / 100 < old) c.f.shift(); while (c.e.length && c.e[0][0] < old) c.e.shift();
  }
  finish() { if (this.cur?.end && this.last) this.last.done = true; if (this.cur?.end) this.cur = null; }
  // the finished round is ready to be saved (its last moment has been recorded too)
  get ready() { return !!this.last?.done; }
  // pack the last finished round. meta: { id, by, name, at }
  pack(meta) {
    const c = this.last?.src; if (!c || !c.f.length) return null;
    const from = Math.max(c.f[0][0], i((c.end - SECONDS) * 100)), fr = c.f.filter((f) => f[0] >= from); if (fr.length < 5) return null;
    let pt = from, pA = [0, 0, 0, 0], pP = this.cfg.players.map(() => new Array(COLS).fill(0)), pX = '';
    const f = fr.map(([t, A, P, X]) => {
      const out = [t - pt, A.map((v, n) => v - pA[n]), P.map((a, n) => { let m = 0; const d = []; for (let k = 0; k < COLS; k++) if (a[k] !== pP[n][k]) { m |= 1 << k; d.push(a[k] - pP[n][k]); } return [m, ...d]; })];
      const x = JSON.stringify(X); if (x !== pX) out.push(X); // power-ups, asteroids... only when something moved
      pt = t; pA = A; pP = P; pX = x; return out;
    });
    const e = c.e.filter((q) => q[0] * 100 >= from).map(([t, q]) => [r2(t - from / 100), q]);
    return { v: 1, ...meta, arena: this.cfg.arena, round: c.round, w: c.winner, end: r2(c.end - from / 100), players: this.cfg.players.map((p) => [p.slot, p.fighter, ARENA && !/^Bot [1-4]$/.test(p.name) ? '' : p.name]), f, e };
  }
}

// What happens in a clip, in a few words. In IU Arena clips carry no nicknames: the fighters' names are used.
export const clipName = (p) => (p ? (ARENA ? FIGHTERS.find((f) => f.id === p[1]).name : pname(p[2])) : '?');
export function clipTitle(c) {
  const name = (s) => clipName(c.players.find((p) => p[0] === s));
  const kos = c.e.filter(([, e]) => e.type === 'ko'), last = kos[kos.length - 1]?.[1];
  const mine = kos.filter(([, e]) => e.by === c.w && e.s !== c.w).length;
  if (c.w < 0) return t('clip.double');
  if (mine >= 3) return t('clip.all', { a: name(c.w) });
  if (mine === 2) return t('clip.two', { a: name(c.w) });
  if (last && last.by === c.w && last.s !== c.w) return t('clip.one', { a: name(c.w), b: name(last.s) });
  return t('clip.survive', { a: name(c.w), n: c.round });
}

// Clips can come from other devices: rebuild them from checked values only. cleanName(raw, fallback)
export function checkClip(c, cleanName) {
  const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const id = (v) => typeof v === 'string' && /^[a-z0-9]{6,24}$/.test(v);
  if (!c || c.v !== 1 || !id(c.id) || !id(c.by) || !num(c.at, 1.6e12, 5e12) || !num(c.round, 0, 99) || !num(c.w, -1, 3) || !num(c.end, 0, 60)) return null;
  if (!ARENAS.some((a) => a.id === c.arena) || !Array.isArray(c.players) || c.players.length < 2 || c.players.length > 4) return null;
  const slots = new Set(), players = [];
  for (const p of c.players) { if (!Array.isArray(p) || !num(p[0], 0, 3) || slots.has(p[0]) || !FIGHTERS.some((f) => f.id === p[1])) return null; slots.add(p[0]); players.push([p[0], p[1], /^Bot [1-4]$/.test(p[2]) ? p[2] : cleanName(p[2], ARENA ? '' : `P${p[0] + 1}`)]); }
  const ints = (a, lo, hi, max = 1e7) => Array.isArray(a) && a.length >= lo && a.length <= hi && a.every((v) => Number.isInteger(v) && Math.abs(v) <= max);
  if (!Array.isArray(c.f) || c.f.length < 5 || c.f.length > 260 || !Array.isArray(c.e) || c.e.length > 900) return null;
  for (const q of c.f) {
    if (!Array.isArray(q) || !num(q[0], 0, 3000) || !ints(q[1], 4, 4) || !Array.isArray(q[2]) || q[2].length !== players.length || !q[2].every((a) => ints(a, 1, COLS + 1))) return null;
    if (q[3] !== undefined && !(Array.isArray(q[3]) && q[3].length === 4 && q[3].every((l) => Array.isArray(l) && l.length <= 24 && l.every((a) => ints(a, 5, 8, 2e9))))) return null;
  }
  const e = [];
  for (const q of c.e) {
    if (!Array.isArray(q) || !num(q[0], 0, 60) || !q[1] || !EVENTS.has(q[1].type)) return null;
    const o = { type: q[1].type }; for (const k of Object.keys(q[1]).slice(0, 14)) if (k !== 'type' && /^[a-z0-9]{1,6}$/i.test(k)) { const v = q[1][k]; if (num(v, -1000, 1000) || EV_TEXT.has(v)) o[k] = v; }
    e.push([q[0], o]);
  }
  return { v: 1, id: c.id, by: c.by, name: cleanName(c.name, ARENA ? '' : 'PLAYER'), at: c.at, arena: c.arena, round: c.round | 0, w: c.w, end: c.end, players, f: c.f, e };
}

export class ClipPlayer {
  constructor(clip) {
    this.clip = clip; this.frames = []; this.t = 0; this.ei = 0;
    let t = 0, A = [0, 0, 0, 0], P = clip.players.map(() => new Array(COLS).fill(0)), X = [[], [], [], []];
    for (const [dt, dA, dP, x] of clip.f) {
      t += dt; A = A.map((v, n) => v + dA[n]);
      P = P.map((a, n) => { const b = a.slice(), d = dP[n]; let j = 1; for (let k = 0; k < COLS; k++) if (d[0] & (1 << k)) b[k] += d[j++] || 0; return b; });
      if (x) X = x; this.frames.push({ t: t / 100, A, P, X });
    }
    this.len = this.frames[this.frames.length - 1].t;
    // slow motion around the hit that decided the round
    const kos = clip.e.filter(([, e]) => e.type === 'ko'), ko = kos[kos.length - 1];
    this.hit = -9; if (ko) { const h = clip.e.filter(([q, e]) => e.type === 'hit' && e.b === ko[1].s && q <= ko[0] && q > ko[0] - 3).pop(); this.hit = h ? h[0] : ko[0]; }
  }
  get speed() { return this.t > this.hit - 0.12 && this.t < this.hit + 0.5 ? 0.25 : 1; }
  // moves on by dt seconds; returns { view, events, done }
  step(dt) {
    const c = this.clip, from = this.t; this.t = Math.min(this.len, this.t + dt * this.speed);
    const events = []; while (this.ei < c.e.length && c.e[this.ei][0] <= this.t) events.push(c.e[this.ei++][1]);
    const L = this.frames; let n = this.n || 0; while (n < L.length - 2 && L[n + 1].t <= this.t) n++; this.n = n;
    const a = L[n], b = L[Math.min(n + 1, L.length - 1)], span = Math.max(0.01, b.t - a.t), k = Math.min(1, Math.max(0, (this.t - a.t) / span)), mix = (u, v) => u + (v - u) * k;
    const over = this.t >= c.end;
    const players = c.players.map(([slot], j) => {
      const p = a.P[j], q = b.P[j], o = { slot, vy: 0, pulseCd: 0, dashCd: 0, abilCd: 0, holdT: 0 };
      F.forEach(([f, s], m) => { o[f] = (f === 'face' ? p[m] + turn(q[m] - p[m]) * k : mix(p[m], q[m])) / s; });
      if (Math.hypot(q[0] - p[0], q[2] - p[2]) > 350) { o.x = p[0] / 100; o.z = p[2] / 100; } // teleported: no gliding across
      else { o.vx = (q[0] - p[0]) / 100 / span; o.vz = (q[2] - p[2]) / 100 / span; }
      o.vx ||= 0; o.vz ||= 0; FLAGS.forEach((f, m) => { o[f] = !!(p[F.length] & (1 << m)); }); o.state = STATES[p[F.length + 1]] || 'out'; return o;
    });
    const near = (l, id) => l.find((z) => z[0] === id) || null, [pu, as, w, ob] = a.X, Y = b.X;
    return {
      events, done: this.t >= this.len, from,
      view: {
        phase: over ? 'roundEnd' : 'play', phaseT: over ? this.t - c.end : this.t, roundT: this.t, round: c.round, sd: false, roundWinner: over ? c.w : -1, matchWinner: -1, scores: {}, timeScale: 1,
        arena: { r: mix(a.A[0], b.A[0]) / 100, angle: mix(a.A[1], b.A[1]) / 1000, bridge: a.A[2], bridgeWarn: a.A[3] / 10 }, players,
        powerups: pu.map((u) => ({ id: u[0], type: POWERUPS[u[1]] || POWERUPS[0], x: u[2] / 10, z: u[3] / 10, t: u[4] / 10 })),
        asteroids: as.map((u) => { const v = near(Y[1], u[0]) || u; return { id: u[0], x: mix(u[1], v[1]) / 100, z: mix(u[2], v[2]) / 100, vx: u[3] / 10, vz: u[4] / 10, r: u[5] / 100, rot: mix(u[6], v[6]) / 50, seed: u[7] }; }),
        wells: w.map((u) => ({ x: u[0] / 100, z: u[1] / 100, t: u[2] / 50, r: u[3] / 10, owner: u[4] })),
        objs: ob.map((u) => { const v = near(Y[3], u[0]) || u; return { id: u[0], k: KINDS[u[1]] || KINDS[0], x: mix(u[2], v[2]) / 100, z: mix(u[3], v[3]) / 100, t: mix(u[4], v[4]) / 50, r: u[5] / 10, owner: u[6], back: !!u[7] }; }),
      },
    };
  }
}
const turn = (d) => { const f = 628.3185; return d - Math.round(d / f) * f; }; // shortest way round (face is saved x100)
