// Christmas dressing for every arena: little floating islands with snowy trees, presents, candy canes and a
// snowman beside the platform, a string of lights around its rim, and falling snow. Only decoration: nothing
// stands on the platform or takes part in the game. Each island is one merged mesh, so it costs one draw call.
import * as THREE from 'three';
import { rng } from '../core/util.js';
import { merge, at, ball, lathe, paintMat } from './traffic.js';

const BULBS = [0xff3b4e, 0xffd23f, 0x3dff8a, 0x4db8ff, 0xff7ae0], SNOW = 0xf2f7ff, WOOD = 0x5a3a26;
// move a group of parts: scale, turn, then shift
const put = (parts, x, y, z, s = 1, ry = 0) => { for (const [g] of parts) { g.scale(s, s, s); g.rotateY(ry); g.translate(x, y, z); } return parts; };

// one skirt of branches: a cone whose hem zigzags and droops at the tips
function skirt(r, h, y, n, lift, seedA) {
  const pts = [], idx = [], ring = n * 2;
  pts.push(0, y + h, 0);
  for (let k = 1; k <= 3; k++) for (let i = 0; i < ring; i++) {
    const t = k / 3, a = (i / ring) * Math.PI * 2 + seedA, tip = i % 2 === 0, R = r * t * (tip ? 1 : 0.8);
    pts.push(Math.cos(a) * R, y + h * (1 - t) + (k === 3 ? (tip ? -0.07 : 0.05) * r : 0) + lift, Math.sin(a) * R);
  }
  for (let i = 0; i < ring; i++) { const j = (i + 1) % ring; idx.push(0, 1 + j, 1 + i); for (let k = 0; k < 2; k++) { const a = 1 + k * ring + i, b = 1 + k * ring + j, c = a + ring, d = b + ring; idx.push(a, b, d, a, d, c); } }
  const under = pts.length / 3; pts.push(0, y + h * 0.18 + lift, 0); for (let i = 0; i < ring; i++) idx.push(under, 1 + 2 * ring + i, 1 + 2 * ring + ((i + 1) % ring));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function tree(r) {
  const p = [[new THREE.CylinderGeometry(0.13, 0.18, 0.6, 8).translate(0, 0.3, 0), WOOD]], T = 4, greens = [0x0f5a3a, 0x136b43, 0x187a4c, 0x1e8a56];
  for (let i = 0; i < T; i++) {
    const R = 1.15 - i * 0.25, y = 0.42 + i * 0.6, h = 1.05 - i * 0.06, a = r() * 6;
    p.push([skirt(R, h, y, 9, 0, a), greens[i]]);
    p.push([skirt(R * 0.74, h * 0.74, y + h * 0.26, 9, 0.035, a + 0.17), SNOW]); // snow lying on the branches
    const n = 9 - i * 2; for (let j = 0; j < n; j++) { const b = a + (j / n) * 6.283; p.push([ball(0.075, Math.cos(b) * R * 0.93, y + 0.0, Math.sin(b) * R * 0.93, 1, 1, 1, 8), BULBS[(i + j) % 5], 2 + ((i * 3 + j) % 6) / 6.01]); }
  }
  const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 0.13 : 0.32; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  p.push([new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 1 }).translate(0, 3.45, -0.04), 0xffd23f, 1]);
  return p;
}
function gift(w, h, box, ribbon) {
  const B = (x, y, z, px, py, pz) => new THREE.BoxGeometry(x, y, z).translate(px, py, pz);
  const loop = (s) => at(new THREE.TorusGeometry(w * 0.17, w * 0.05, 6, 14).scale(1.25, 0.8, 1), s * w * 0.19, h * 1.18 + w * 0.08, 0, 0, 0, s * 0.45);
  return [[B(w, h, w, 0, h / 2, 0), box], [B(w * 1.08, h * 0.2, w * 1.08, 0, h * 0.98, 0), box], [B(w * 0.2, h * 1.1, w * 1.1, 0, h * 0.545, 0), ribbon], [B(w * 1.1, h * 1.1, w * 0.2, 0, h * 0.545, 0), ribbon], [loop(1), ribbon], [loop(-1), ribbon], [ball(w * 0.08, 0, h * 1.14, 0, 1, 1, 1, 8), ribbon]];
}
function cane() { // striped candy cane
  const path = new THREE.CurvePath(); path.add(new THREE.LineCurve3(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, 1.5, 0)));
  path.add(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const a = Math.PI - (i / 8) * Math.PI * 1.08; return new THREE.Vector3(0.38 + Math.cos(a) * 0.38, 1.5 + Math.sin(a) * 0.42, 0); })));
  const p = [], N = 13; for (let i = 0; i < N; i++) { const a = path.getPointAt(i / N), b = path.getPointAt((i + 1) / N), m = path.getPointAt((i + 0.5) / N); p.push([new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 3, 0.12, 10), i % 2 ? 0xffffff : 0xff2f45]); }
  p.push([ball(0.12, ...path.getPointAt(1).toArray(), 1, 1, 1, 10), 0xff2f45]); return p;
}
function snowman() {
  const p = [[ball(0.62, 0, 0.5, 0, 1, 0.92, 1), SNOW], [ball(0.45, 0, 1.3, 0, 1, 0.95, 1), SNOW], [ball(0.34, 0, 1.92, 0), SNOW],
    [at(new THREE.ConeGeometry(0.07, 0.42, 8), 0, 1.9, 0.5, Math.PI / 2), 0xff8a2a], [at(new THREE.TorusGeometry(0.33, 0.1, 8, 20), 0, 1.62, 0, Math.PI / 2), 0xe02a40], [new THREE.BoxGeometry(0.17, 0.5, 0.09).translate(0.2, 1.38, 0.4), 0xe02a40],
    [new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18).translate(0, 2.17, 0), 0x1c1c2c], [new THREE.CylinderGeometry(0.26, 0.28, 0.42, 18).translate(0, 2.38, 0), 0x1c1c2c], [new THREE.CylinderGeometry(0.29, 0.29, 0.1, 18).translate(0, 2.25, 0), 0xe02a40]];
  for (const s of [-1, 1]) { p.push([ball(0.05, s * 0.12, 2.0, 0.31, 1, 1, 1, 8), 0x14142a]); p.push([at(new THREE.CylinderGeometry(0.03, 0.04, 0.8, 6), s * 0.72, 1.5, 0, 0, 0, -s * 1.05), WOOD]); }
  for (let i = 0; i < 3; i++) p.push([ball(0.055, 0, 1.5 - i * 0.2, 0.42 + i * 0.02, 1, 1, 1, 8), 0x14142a]);
  return p;
}
function lamp() {
  return [[new THREE.CylinderGeometry(0.05, 0.08, 1.9, 8).translate(0, 0.95, 0), 0x2a2a3e], [new THREE.CylinderGeometry(0.2, 0.13, 0.4, 6).translate(0, 2.08, 0), 0xffc65a, 1], [new THREE.ConeGeometry(0.28, 0.22, 6).translate(0, 2.4, 0), 0x2a2a3e], [ball(0.2, 0, 2.47, 0, 1, 0.45, 1, 10), SNOW]];
}
// a chunk of rock with a thick, soft snow top
function islet(rad, r, theme) {
  const rock = new THREE.Color(theme.rock2).lerp(new THREE.Color(0x6b6480), 0.35), body = new THREE.IcosahedronGeometry(1, 4), p = body.attributes.position, ph = r() * 9;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.1 * Math.sin(a * 3 + ph) + 0.07 * Math.sin(a * 7 + y * 6 + ph * 2) + 0.06 * Math.sin(y * 14 + a * 2); p.setXYZ(i, x * rad * k, y > 0 ? y * 0.12 : y * rad * 1.05 * (1 + 0.12 * Math.sin(a * 5 + ph)), z * rad * k); }
  body.computeVertexNormals();
  const top = new THREE.SphereGeometry(1, 40, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), q = top.attributes.position;
  for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), a = Math.atan2(z, x), k = 1.04 + 0.1 * Math.sin(a * 3 + ph) + 0.07 * Math.sin(a * 7 + ph * 2); q.setXYZ(i, x * rad * k, y > 0 ? y * 0.3 : y * (0.55 + 0.5 * Math.sin(a * 9 + ph)), z * rad * k); } // drips over the side
  top.computeVertexNormals(); return [[body, rock], [top, SNOW]];
}

export class Christmas {
  // parent: arena root (does not turn or shrink) · discs: the platforms · lite: Low graphics
  constructor(parent, discs, def, lite) {
    this.t = 0; const th = def.theme, r = rng(1224), mat = this.mat = paintMat(th); this.islets = []; this.trees = [];
    const W = def.radius + (def.shape === 'twin' ? def.offset : 0), D = def.radius;
    const gifts = () => { const c = [[0xe02a40, 0xffd23f], [0x2457d6, 0xffffff], [0x1f9a55, 0xff3b4e], [0x8a3cff, 0xffd23f]][(r() * 4) | 0], w = 0.45 + r() * 0.35; return gift(w, w * (0.7 + r() * 0.5), c[0], c[1]); };
    // angle (0 = right, 90 = towards the camera), distance beyond the rim, height, size, what stands on it
    const plan = [
      [200, 4.4, -1.2, 2.7, (o) => { o.push(...put(tree(r), -0.5, 0.25, -0.5, 1.25), ...put(tree(r), 1.2, 0.2, -0.3, 0.75), ...put(gifts(), 0.5, 0.2, 0.9, 1.1, 0.4), ...put(gifts(), -0.5, 0.2, 1.2, 0.9, 1)); }],
      [335, 4.2, -1.6, 2.5, (o) => { o.push(...put(tree(r), 0.5, 0.25, -0.5, 1.2), ...put(cane(), -1.0, 0.2, 0.4, 1, 0.3), ...put(gifts(), 0.4, 0.2, 1.0, 1.1, 0.7)); }],
      [158, 4.0, -3.0, 2.2, (o) => { o.push(...put(snowman(), 0.1, 0.2, 0, 1, 0.8), ...put(cane(), 1.1, 0.15, 0.2, 0.8, -0.4), ...put(gifts(), -1.0, 0.15, 0.6, 1, 0.2)); }],
      [18, 3.8, -3.4, 2.1, (o) => { o.push(...put(tree(r), 0, 0.25, -0.2, 1.0), ...put(lamp(), -1.1, 0.15, 0.5, 0.9), ...put(gifts(), 0.8, 0.2, 0.8, 0.9, 0.5)); }],
      [238, 5.5, -2.0, 2.0, (o) => { o.push(...put(tree(r), 0, 0.25, 0, 1.1), ...put(lamp(), 1.0, 0.15, 0.6, 0.9)); }],
      [302, 5.5, -2.4, 1.8, (o) => { o.push(...put(tree(r), -0.3, 0.25, 0, 0.95), ...put(gifts(), 0.8, 0.2, 0.5, 0.9)); }],
    ];
    for (const [deg, out, y, rad, fill] of lite ? plan.slice(0, 4) : plan) {
      const o = islet(rad, r, th); fill(o); const m = new THREE.Mesh(merge(o.map(([g, c, l]) => [g, c, l])), mat), a = deg * Math.PI / 180;
      m.position.set(Math.cos(a) * (W + out), y, Math.sin(a) * (D + out)); parent.add(m); this.islets.push({ m, y, ph: r() * 6 });
      const T = { 200: [-0.5, 1.25, -0.5], 335: [0.5, 1.2, -0.5], 18: [0, 1, -0.2], 238: [0, 1.1, 0], 302: [-0.3, 0.95, 0] }[deg]; if (T) this.trees.push({ m, x: T[0], y: 0.25 + 1.9 * T[1], z: T[2] }); // where snow can slide off (see icelife.js)
    }
    // fairy lights slung around the rim; they hang on the island, so they shrink with it
    for (const d of discs) {
      const R = def.radius * 1.075, n = Math.round(def.radius * 7), parts = [], wire = [];
      for (let i = 0; i <= n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, y = -0.3 - 0.28 * Math.abs(Math.sin(a * n / 14)); wire.push(new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R)); if (i % 2 === 0 && i < n * 2) parts.push([ball(0.105, Math.cos(a) * R, y - 0.1, Math.sin(a) * R, 1, 1.35, 1, 7), BULBS[(i / 2) % 5], 2 + ((i / 2) % 7) / 7.01]); }
      wire.pop(); parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire, true), n * 2, 0.022, 4, true), 0x1b4a34]);
      const m = new THREE.Mesh(merge(parts), mat); d.isl.add(m);
    }
    // falling snow: positions are worked out on the graphics card
    const N = lite ? 130 : 420, pos = new Float32Array(N * 3), k = new Float32Array(N); for (let i = 0; i < N; i++) { pos.set([r(), r(), r()], i * 3); k[i] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
    this.snow = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: mat.uniforms.uTime, uS: { value: 1 } },
      vertexShader: `attribute float k; uniform float uTime, uS; varying float vA;
        void main(){ vec3 b = vec3(54.0, 26.0, 44.0), p = position; p.y = fract(p.y - uTime * (0.035 + 0.03 * k)); p.x = fract(p.x + uTime * 0.012); vA = smoothstep(0.0, 0.12, p.y) * smoothstep(1.0, 0.85, p.y);
        p = (p - vec3(0.5, 0.42, 0.5)) * b; p.x += sin(uTime * (0.5 + k) + k * 40.0) * 0.7; p.z += cos(uTime * (0.4 + k * 0.7) + k * 70.0) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min((0.09 + 0.09 * k) * uS / max(1.0, -mv.z), 14.0); }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.92, 0.96, 1.0), smoothstep(0.5, 0.15, d) * vA * 0.75); }',
    }));
    this.snow.frustumCulled = false; this.snow.onBeforeRender = (gl, s, cam) => { this.snow.material.uniforms.uS.value = (gl.getRenderTarget()?.height || 720) * cam.projectionMatrix.elements[5] * 0.5; };
    parent.add(this.snow);
  }
  update(dt) {
    this.t += dt; const t = this.t; this.mat.uniforms.uTime.value = t;
    for (const i of this.islets) { i.m.position.y = i.y + Math.sin(t * 0.6 + i.ph) * 0.22; i.m.rotation.y = Math.sin(t * 0.23 + i.ph) * 0.12; }
  }
}
