// The four emote dances. Each is a full-body performance on the shared rig, so every fighter can do them:
// pose() returns where the body and both hands are at time t. Fighters without arms of their own get a
// pair of floating gloves that pop in for the dance (see base.js).
export const DANCE_TIME = 2.8;
const TAU = Math.PI * 2, BEAT = 0.5;
const cl = (v) => Math.min(1, Math.max(0, v)), ease = (v) => { v = cl(v); return v * v * (3 - 2 * v); };

// body: x, y (lift), rx, ry, rz, sq (squash, 1 = none)
// hands [left, right]: x out from the side, y height, z forward (units of the body radius), up 0..1 and sw = arm raise / swing
export function pose(id, t, o) {
  const [L, R] = o.hands;
  o.x = o.y = o.rx = o.ry = o.rz = 0; o.sq = 1; o.stomp = -1;
  if (id === 1) { // DISCO: hip sway, one hand points at the sky, then down across the body, swapping sides
    const b = t / BEAT, sw = Math.sin(b * Math.PI), side = Math.floor(b / 2) % 2 ? -1 : 1, hit = ease((b % 1) * 4);
    const high = Math.floor(b) % 2 === 0;
    o.x = sw * 0.16; o.rz = -sw * 0.2; o.ry = side * 0.4; o.y = Math.abs(Math.cos(b * Math.PI)) * 0.12; o.sq = 1 - Math.abs(sw) * 0.06;
    const P = side > 0 ? R : L, Q = side > 0 ? L : R, k = high ? hit : 1 - hit;
    P.x = 0.55 + k * 0.75; P.y = 0.45 + k * 1.55; P.z = 0.85 - k * 0.55; P.up = k; P.sw = -0.5 + k * 0.3;
    Q.x = 1.05; Q.y = 0.75; Q.z = 0.2; Q.up = 0.15; Q.sw = 0;
  } else if (id === 2) { // FLOSS: both arms whip to one side while the hips go to the other
    const b = t / 0.24, dir = Math.sin(b * Math.PI), front = Math.sin(b * Math.PI * 0.5) > 0 ? 1 : -1;
    o.x = -dir * 0.15; o.rz = dir * 0.24; o.y = Math.abs(dir) * 0.05; o.sq = 1 - Math.abs(dir) * 0.05;
    for (const [h, s] of [[L, -1], [R, 1]]) {
      h.x = 0.75 + s * dir * 0.6; h.y = 0.62 + Math.abs(dir) * 0.12; h.z = front * s * 0.75; h.up = 0.12 + s * dir * 0.3; h.sw = -front * s * 1.1;
    }
  } else if (id === 3) { // HEADSPIN: flips onto its head, spins with arms out, flips back up
    const T = DANCE_TIME, k = ease(t / 0.45) * ease((T - 0.15 - t) / 0.45), spin = Math.max(0, t - 0.25);
    o.rx = k * Math.PI; o.ry = Math.min(spin, T - 0.65) / (T - 0.65) * TAU * 4; // whole turns: ends facing forward
    o.y = Math.sin(k * Math.PI) * 0.55; o.sq = 1 - k * 0.04;
    for (const h of o.hands) { h.x = 1.05 + k * 0.3; h.y = 0.95; h.z = 0; h.up = 0.5; h.sw = 0; }
  } else { // SUMO STOMP: hands on the knees, tip onto one side, hold, slam
    const P = 0.7, n = Math.floor(t / P), u = (t % P) / P, side = n % 2 ? -1 : 1;
    const lift = u < 0.62 ? ease(u / 0.42) : 1 - cl((u - 0.62) / 0.1) ** 2, land = u > 0.72 ? 1 - (u - 0.72) / 0.28 : 0;
    o.rz = side * lift * 0.5; o.x = -side * lift * 0.2; o.y = lift * 0.16; o.sq = 1 - land * 0.24 * Math.cos(land * 3) - 0.04;
    if (u > 0.72) { o.stomp = n; o.side = side; }
    for (const [h, s] of [[L, -1], [R, 1]]) { const up = s === side ? lift : 0; h.x = 1.0 + up * 0.35; h.y = 0.5 + up * 0.75; h.z = 0.55; h.up = 0.1 + up * 0.5; h.sw = -0.6; }
  }
  return o;
}
