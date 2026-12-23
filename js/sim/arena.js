// Gameplay geometry of arenas: radius over time, surface tests, safe directions.
import { clamp, lerp, smoothstep } from '../core/util.js';

export const SHRINK_START = 8;     // seconds into round before shrinking starts
export const SUDDEN_DEATH = 45;    // seconds into round
export const SD_END = 62;          // shrink floor reached

export function arenaRadiusAt(def, t) {
  const R = def.radius;
  if (t < SHRINK_START) return R;
  if (t < SUDDEN_DEATH) return lerp(R, R * def.minRadius, smoothstep(SHRINK_START, SUDDEN_DEATH, t) * 0.5 + (t - SHRINK_START) / (SUDDEN_DEATH - SHRINK_START) * 0.5);
  return lerp(R * def.minRadius, R * def.sdRadius, clamp((t - SUDDEN_DEATH) / (SD_END - SUDDEN_DEATH), 0, 1));
}

export function createArenaState(def) {
  return { r: def.radius, angle: 0, bridge: def.shape === 'twin' ? 1 : 0, bridgeWarn: 0 };
}

export function updateArenaState(def, st, roundT, dt) {
  st.r = arenaRadiusAt(def, roundT);
  // overtime: no endless stand-offs (e.g. stranded on separate Twin Moons) — the ground keeps crumbling
  const ot = roundT - SUDDEN_DEATH - 12;
  if (ot > 0) st.r = Math.max(0.3, st.r - ot * 0.22);
  if (def.rotation) st.angle += def.rotation * dt;
  if (def.shape === 'twin') {
    const warn = def.bridgeBreak - 3.5;
    st.bridgeWarn = clamp((roundT - warn) / 3.5, 0, 1);
    st.bridge = roundT < def.bridgeBreak ? 1 : 0;
  }
}

// Is point (x,z) on solid ground? margin shrinks the effective surface.
export function onSurface(def, st, x, z, margin = 0) {
  const r = st.r - margin;
  if (def.shape === 'twin') {
    const o = def.offset;
    if ((x - o) * (x - o) + z * z < r * r) return true;
    if ((x + o) * (x + o) + z * z < r * r) return true;
    if (st.bridge > 0 && Math.abs(x) < o && Math.abs(z) < def.bridgeWidth / 2 - (margin > 0 ? margin * 0.3 : margin)) return true;
    return false;
  }
  return x * x + z * z < r * r;
}

// margin > 0 shrinks the usable area (keeps props away from the rim); margin < 0 grows it
// (players count as on the platform while any part of their body still overlaps it).
// Distance from point to nearest edge (positive = inside). Used by bots.
export function edgeDistance(def, st, x, z) {
  if (def.shape === 'twin') {
    const o = def.offset;
    const a = st.r - Math.hypot(x - o, z), b = st.r - Math.hypot(x + o, z);
    let d = Math.max(a, b);
    if (st.bridge > 0 && Math.abs(x) < o) d = Math.max(d, Math.min(def.bridgeWidth / 2 - Math.abs(z), o - Math.abs(x) + st.r));
    return d;
  }
  return st.r - Math.hypot(x, z);
}

// Point the bot should consider "home" (safest spot nearby).
export function safeCenter(def, st, x, z) {
  if (def.shape === 'twin') return { x: x >= 0 ? def.offset : -def.offset, z: 0 };
  return { x: 0, z: 0 };
}

export function spawnPoints(def, st, n) {
  const pts = [];
  if (def.shape === 'twin') {
    const o = def.offset, dz = n > 2 ? 2.2 : 0;
    const layout = [[o, -dz], [-o, dz], [o, dz], [-o, -dz]];
    for (let i = 0; i < n; i++) {
      const [cx, cz] = layout[i];
      pts.push({ x: cx, z: cz, face: cx > 0 ? Math.PI : 0 });
    }
    return pts;
  }
  const r = def.radius * 0.55;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI * 0.75;
    pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, face: a + Math.PI });
  }
  return pts;
}

export function randomSurfacePoint(def, st, rnd, frac = 0.7) {
  for (let i = 0; i < 30; i++) {
    let x, z;
    if (def.shape === 'twin') {
      const side = rnd() < 0.5 ? -1 : 1; const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * st.r * frac;
      x = side * def.offset + Math.cos(a) * d; z = Math.sin(a) * d;
    } else {
      const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * st.r * frac;
      x = Math.cos(a) * d; z = Math.sin(a) * d;
    }
    if (onSurface(def, st, x, z, 1)) return { x, z };
  }
  return safeCenter(def, st, 0, 0);
}
