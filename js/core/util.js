// Small math + helper library shared by sim, render and net code.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const smoothstep = (a, b, v) => { const t = invLerp(a, b, v); return t * t * (3 - 2 * t); };
// Frame-rate independent exponential smoothing. `rate` ~ 1/time-constant.
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const dampAngle = (a, b, rate, dt) => a + wrapAngle(b - a) * (1 - Math.exp(-rate * dt));
export const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const len = (x, y) => Math.sqrt(x * x + y * y);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const ease = {
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  outElastic: (t) => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1,
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
};

// Deterministic PRNG (mulberry32) for seeded things like arena craters.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Critically-damped-ish spring for procedural animation.
export class Spring {
  constructor(value = 0, stiffness = 180, damping = 14) {
    this.value = value; this.target = value; this.vel = 0;
    this.k = stiffness; this.d = damping;
  }
  update(dt) {
    // semi-implicit euler, sub-stepped for stability at low fps
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = (this.target - this.value) * this.k - this.vel * this.d;
      this.vel += a * h; this.value += this.vel * h;
    }
    return this.value;
  }
  kick(v) { this.vel += v; }
  snap(v) { this.value = this.target = v; this.vel = 0; }
}

// 2D value noise + fbm (used on CPU for procedural geometry).
export function makeNoise2(seed = 1) {
  const r = rng(seed); const p = new Uint8Array(512);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y) => { const u = h & 1 ? x : -x; const v = h & 2 ? y : -y; return u + v; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return function noise(x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    return lerp(lerp(grad(p[a], x, y), grad(p[b], x - 1, y), u), lerp(grad(p[a + 1], x, y - 1), grad(p[b + 1], x - 1, y - 1), u), v) * 0.7;
  };
}
export function makeNoise3(seed = 1) {
  const n2a = makeNoise2(seed), n2b = makeNoise2(seed + 17), n2c = makeNoise2(seed + 41);
  // cheap pseudo-3D noise from three 2D slices — good enough for rock displacement
  return (x, y, z) => (n2a(x, y) + n2b(y, z) + n2c(z, x)) / 3;
}

export function hexToRgb(hex) { return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; }
export function cssHex(hex) { return '#' + hex.toString(16).padStart(6, '0'); }

// Is the player using touch right now? Phones and tablets start with it; a laptop with a touchscreen starts with
// keyboard and mouse and only changes when the screen is really touched (and back on a key or the mouse).
let touching = !!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
const onTouch = [];
export const usingTouch = () => touching;
export const onTouchChange = (f) => { onTouch.push(f); f(touching); };
const setTouching = (on) => { if (on !== touching) { touching = on; for (const f of onTouch) f(on); } };
if (globalThis.document) {
  const seen = (e) => { if (e.pointerType === 'touch') setTouching(true); else if (e.pointerType === 'mouse') setTouching(false); };
  addEventListener('pointerdown', seen, true); addEventListener('pointermove', seen, { capture: true, passive: true });
  addEventListener('keydown', (e) => { if (e.code && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) setTouching(false); }, true); // not a phone's on-screen keyboard
}
export const isTouchDevice = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
export const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (isTouchDevice() && Math.min(screen.width, screen.height) < 820);
