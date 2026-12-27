// Background space traffic: rockets, flying saucers, satellites, a lost astronaut and tumbling asteroid groups
// that cross the sky far behind the arena, plus a few slow asteroids. Purely decorative, never part of the game.
// Everything shares one small self-lit shader (no scene lights, no extra shaders to compile mid-match).
import * as THREE from 'three';
import { rng } from '../core/util.js';

const VS = /* glsl */`
attribute vec3 color; attribute float glow; varying vec3 vC, vN, vV; varying float vG;
void main(){
  vec4 p = vec4(position, 1.0); vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vec4 mv = modelViewMatrix * p; vC = color; vG = glow; vN = normalMatrix * n; vV = -mv.xyz; gl_Position = projectionMatrix * mv;
}`;
// glow: 0 = painted surface, 1 = always lit, 2..3 = blinking lamp (the fraction is its phase)
const FS = /* glsl */`
uniform vec3 uKey, uRim; uniform float uTime; varying vec3 vC, vN, vV; varying float vG;
void main(){
  vec3 n = normalize(vN), v = normalize(vV);
  float d = max(dot(n, normalize(vec3(-0.55, 0.7, 0.5))), 0.0), r = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float s = pow(max(dot(reflect(-normalize(vec3(-0.55, 0.7, 0.5)), n), v), 0.0), 24.0);
  vec3 lit = vC * (0.16 + 0.95 * d) * uKey + uRim * r * 0.55 + s * 0.35;
  float blink = vG > 1.5 ? 0.25 + 1.6 * pow(0.5 + 0.5 * sin(uTime * 5.0 - fract(vG) * 6.283), 4.0) : 1.0;
  gl_FragColor = vec4(vG > 0.5 ? vC * 1.9 * blink : lit, 1.0);
}`;

// ---- tiny model kit: painted parts merged into one geometry per craft
export function merge(parts) {
  const P = [], N = [], C = [], G = [], col = new THREE.Color();
  for (const [geo, color, glow = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal; col.set(color);
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(col.r, col.g, col.b); G.push(glow); }
    g.dispose(); if (g !== geo) geo.dispose();
  }
  const out = new THREE.BufferGeometry(), set = (k, a, s) => out.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), s));
  set('position', P, 3); set('normal', N, 3); set('color', C, 3); set('glow', G, 1); return out;
}
export const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
export const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 20) => { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)); g.scale(sx, sy, sz); g.computeVertexNormals(); return at(g, x, y, z); };
export const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

function rocketGeo(main, trim) { // nose towards +Y, about 6 long
  const parts = [
    [lathe([[0.5, -2.1], [0.78, -1.5], [0.92, -0.4], [0.88, 0.8], [0.66, 1.8]]), main],
    [lathe([[0.665, 1.8], [0.42, 2.5], [0.14, 3.0], [0.001, 3.15]]), trim],
    [lathe([[0.89, 0.86], [0.91, 0.95], [0.86, 1.06]]), trim], [lathe([[0.8, -1.5], [0.86, -1.36], [0.84, -1.2]]), trim],
    [lathe([[0.62, -2.6], [0.5, -2.35], [0.34, -2.05]]), 0x3a3f55],
    [at(new THREE.TorusGeometry(0.4, 0.09, 8, 24), 0, 0.35, 0.86), trim], [ball(0.36, 0, 0.35, 0.78, 1, 1, 0.45), 0x5fe8ff, 1],
    [at(new THREE.TorusGeometry(0.4, 0.09, 8, 24), 0, 0.35, -0.86), trim], [ball(0.36, 0, 0.35, -0.78, 1, 1, 0.45), 0x5fe8ff, 1],
    [ball(0.09, 0, 3.2, 0, 1, 1, 1, 10), 0xff4a4a, 2.2],
  ];
  for (let i = 0; i < 4; i++) { // swept fins
    const s = new THREE.Shape(); s.moveTo(0.7, -0.5); s.quadraticCurveTo(1.6, -1.1, 1.85, -2.7); s.lineTo(1.5, -2.55); s.quadraticCurveTo(1.1, -1.9, 0.6, -1.8);
    const f = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    f.translate(0, 0, -0.07); f.rotateY((i + 0.5) * Math.PI / 2); parts.push([f, trim]);
  }
  return merge(parts);
}
function saucerGeo(hull, lamp) {
  const parts = [
    [lathe([[0.001, -0.55], [0.9, -0.5], [1.9, -0.22], [3.0, 0.0]], 48), 0x565d7a],
    [lathe([[3.0, 0.0], [3.06, 0.06], [2.9, 0.16], [1.9, 0.42], [1.15, 0.56]], 48), hull],
    [lathe([[1.18, 0.54], [1.22, 0.62], [1.05, 0.68], [0.001, 0.66]], 36), 0x8890b0],
    [lathe([[0.001, -0.72], [0.6, -0.68], [0.95, -0.5]], 32), lamp, 1],
    // the pilot: a small round green someone with one big eye
    [ball(0.46, 0, 1.0, 0, 1, 1.05, 1), 0x7dff6a], [ball(0.2, 0, 1.12, 0.36, 1, 1, 0.6), 0xffffff], [ball(0.1, 0.02, 1.12, 0.47, 1, 1, 0.6), 0x14142a],
    [at(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), 0, 1.58, 0), 0x7dff6a], [ball(0.08, 0, 1.78, 0, 1, 1, 1, 10), 0xffe45a, 1],
  ];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; parts.push([ball(0.15, Math.cos(a) * 2.45, 0.27, Math.sin(a) * 2.45, 1, 0.8, 1, 10), i % 2 ? lamp : 0xffd23f, 2 + (i % 6) / 6.01]); }
  return merge(parts);
}
function satelliteGeo() {
  const parts = [
    [new THREE.CylinderGeometry(0.62, 0.62, 1.7, 8), 0xe0b04a], [at(new THREE.CylinderGeometry(0.66, 0.66, 0.16, 8), 0, 0.6, 0), 0xf2f4ff], [at(new THREE.CylinderGeometry(0.66, 0.66, 0.16, 8), 0, -0.6, 0), 0xf2f4ff],
    [at(new THREE.CylinderGeometry(0.06, 0.06, 5.4, 6), 0, 0, 0, 0, 0, Math.PI / 2), 0xb8c0d8],
    [at(lathe([[0.001, 0], [0.45, 0.1], [0.85, 0.42]]), 0, 0.95, 0), 0xf2f4ff], [at(lathe([[0.85, 0.42], [0.45, 0.14], [0.001, 0.04]]), 0, 0.96, 0), 0xc8d0ea],
    [at(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), 0, 1.3, 0), 0xb8c0d8], [ball(0.1, 0, 1.68, 0, 1, 1, 1, 10), 0xff4a4a, 2.5], [ball(0.12, 0, -0.95, 0, 1, 1, 1, 10), 0x5fff9a, 2.0],
  ];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) parts.push([at(new THREE.BoxGeometry(0.78, 1.5, 0.07), s * (1.35 + i * 0.86), 0, 0), i % 2 ? 0x2a4bb8 : 0x3560dd]);
  return merge(parts);
}
function astronautGeo() {
  const W = 0xf4f6ff, T = 0xff7a3c, D = 0x9aa2bd, limb = (x0, y0, x1, y1, z, r) => { const g = new THREE.CapsuleGeometry(r, Math.hypot(x1 - x0, y1 - y0), 4, 12); return at(g, (x0 + x1) / 2, (y0 + y1) / 2, z, 0, 0, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2); };
  return merge([
    [ball(0.8, 0, 0, 0, 0.95, 1.05, 0.8), W], [ball(0.74, 0, 1.25, 0), W], [ball(0.6, 0, 1.27, 0.24, 1, 0.82, 0.92), 0x2a3f9a], [ball(0.13, -0.24, 1.48, 0.74, 1, 1, 0.5, 10), 0xd8f0ff, 1],
    [at(new THREE.BoxGeometry(1.15, 1.35, 0.5), 0, 0.15, -0.72), D], [at(new THREE.BoxGeometry(0.5, 0.34, 0.14), 0, 0.12, 0.62), D], [ball(0.07, -0.12, 0.14, 0.71, 1, 1, 1, 8), 0xff4a4a, 1], [ball(0.07, 0.12, 0.14, 0.71, 1, 1, 1, 8), 0x5fff9a, 2.3],
    [limb(-0.7, 0.35, -1.45, 0.95, 0.1, 0.24), W], [limb(0.7, 0.35, 1.4, -0.15, 0.2, 0.24), W], [ball(0.29, -1.6, 1.1, 0.1), T], [ball(0.29, 1.55, -0.28, 0.22), T],
    [limb(-0.35, -0.75, -0.7, -1.6, 0.1, 0.27), W], [limb(0.35, -0.75, 0.55, -1.65, -0.15, 0.27), W], [ball(0.33, -0.78, -1.85, 0.2, 1, 0.8, 1.25), T], [ball(0.33, 0.6, -1.92, -0.05, 1, 0.8, 1.25), T],
  ]);
}
function rockGeo(seed, colA, colB) { // lumpy faceted asteroid with craters
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new THREE.Vector3();
  const dirs = Array.from({ length: 9 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), a: (r() - 0.35) * 0.55, w: 1.5 + r() * 3 }));
  const cr = Array.from({ length: 5 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), s: 0.2 + r() * 0.25 }));
  const C = new Float32Array(p.count * 3), G = new Float32Array(p.count), a = new THREE.Color(colA), b = new THREE.Color(colB), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let k = 1, dark = 0;
    for (const o of dirs) k += o.a * Math.exp(-o.w * (1 - v.dot(o.d)));
    for (const o of cr) { const q = Math.acos(Math.min(1, v.dot(o.d))) / o.s; if (q < 1.25) { k += q < 1 ? -0.14 * (1 - q * q) : 0.03; if (q < 1) dark = Math.max(dark, 1 - q * q); } }
    p.setXYZ(i, v.x * k * 1.15, v.y * k * 0.85, v.z * k);
    c.copy(a).lerp(b, Math.min(1, Math.max(0, (k - 0.75) * 1.4))).multiplyScalar(1 - 0.5 * dark); C.set([c.r, c.g, c.b], i * 3);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('glow', new THREE.BufferAttribute(G, 1)); return g;
}

// self-lit painted material; uTime drives the blinking lamps
export function paintMat(theme) {
  return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uTime: { value: 0 }, uKey: { value: new THREE.Color(theme.key) }, uRim: { value: new THREE.Color(theme.rim).lerp(new THREE.Color(1, 1, 1), 0.2) } } });
}

const _d = new THREE.Object3D(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
const _fr = new THREE.Frustum(), _s = new THREE.Sphere();
const SIZE = { rocket: 22, rocket2: 22, ufo: 9, ufo2: 9, satellite: 6, astronaut: 4, asteroids: 14 }; // reach including flame or beam
const D2R = Math.PI / 180, ease = (k) => k * k * (3 - 2 * k);

export class Traffic {
  // group: the sky's group (it disposes everything in it on the next build) · low: battery saver keeps just the odd visitor
  constructor(group, theme, low) {
    this.max = 1; this.next = 4; this.live = []; this.bag = []; this.t = 0; this.shower = false;
    this.mat = paintMat(theme);
    this.fire = new THREE.ShaderMaterial({ // rocket flame and saucer beam: soft cone, bright at the top
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: this.mat.uniforms.uTime },
      vertexShader: 'attribute vec3 color; varying vec3 vC; varying vec2 vUv; void main(){ vC = color; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uTime; varying vec3 vC; varying vec2 vUv; void main(){ float k = clamp(vUv.y, 0.0, 1.0); float f = 0.8 + 0.2 * sin(uTime * 38.0 + k * 9.0); vec3 c = mix(vC, vec3(1.0, 0.95, 0.8), pow(k, 5.0)); gl_FragColor = vec4(c * pow(k, 2.2) * f * 1.5, 1.0); }',
    });
    const cone = (top, bot, len, y, color) => { const g = new THREE.CylinderGeometry(top, bot, len, 20, 1, true), c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.translate(0, y - len / 2, 0); return g; };
    const add = (o) => { o.visible = false; o.frustumCulled = false; group.add(o); return o; };
    const craft = (geo, ...fx) => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo, this.mat)); for (const f of fx) g.add(new THREE.Mesh(f, this.fire)); return add(g); };
    const flames = () => [cone(0.5, 0.05, 3.4, -2.5, 0xff8a2a), cone(0.42, 0.9, 15, -2.6, 0x6a5cff)];
    const rock = new THREE.Color(theme.rock2).lerp(new THREE.Color(0x8a7f92), 0.55), dark = rock.clone().multiplyScalar(0.45);
    const cluster = new THREE.Group(), rk = rng(77);
    this.rocks = Array.from({ length: 3 }, (_, i) => { const m = new THREE.Mesh(rockGeo(i + 3, dark, rock), this.mat); m.position.set((rk() - 0.5) * 11, (rk() - 0.5) * 7, (rk() - 0.5) * 8); m.scale.setScalar(i ? 0.35 + rk() * 0.9 : 2.1); m.userData.s = 0.3 + rk() * 0.8; cluster.add(m); return m; });
    this.kinds = {
      rocket: craft(rocketGeo(0xf4f6ff, 0xff3f5f), ...flames()), rocket2: craft(rocketGeo(0xffd23f, 0x7a3cff), ...flames()),
      ufo: craft(saucerGeo(0xc8d0ea, 0x2ef2ff), cone(0.7, 2.3, 7, -0.6, 0x5fffd0)), ufo2: craft(saucerGeo(0xb08aff, 0xff3fa4), cone(0.7, 2.3, 7, -0.6, 0xff7ae0)),
      satellite: craft(satelliteGeo()), astronaut: craft(astronautGeo()), asteroids: add(cluster),
    };
    // a handful of lone rocks drifting behind the arena
    const n = low ? 5 : 9; this.belt = new THREE.InstancedMesh(rockGeo(21, dark, rock), this.mat, n); this.belt.frustumCulled = false; group.add(this.belt);
    const r = rng(4242);
    this.beltData = Array.from({ length: n }, () => ({ a: -1.7 + r() * 3.4, off: (r() + r() - 1), R: 125 + r() * 90, s: 0.5 + Math.pow(r(), 4) * 4.2, rx: r() * 6, ry: r() * 6, sp: 0.1 + r() * 0.35 }));
  }

  spawn(cam) {
    if (!this.bag.length) this.bag = ['rocket', 'ufo', 'asteroids', 'satellite', 'shower', 'rocket2', 'astronaut', 'ufo2'].sort(() => Math.random() - 0.5);
    const kind = this.bag.pop(); if (kind === 'shower') { this.shower = true; return; }
    const o = this.kinds[kind]; if (this.live.some((l) => l.o === o)) return;
    // start just off one side of the screen, leave on the other, far behind the arena
    const D = 85 + Math.random() * 45, h = Math.tan(cam.fov * D2R / 2) * D, w = h * cam.aspect, side = Math.random() < 0.5 ? -1 : 1, fast = kind.startsWith('rocket');
    const y0 = (0.6 + Math.random() * 0.28) * h, y1 = (0.6 + Math.random() * (fast ? 0.55 : 0.28)) * h; // the strip of open sky above the arena
    cam.updateMatrixWorld(); cam.matrixWorld.extractBasis(_r, _u, _f); _f.negate();
    const pt = (x, y, d) => new THREE.Vector3().copy(cam.position).addScaledVector(_f, d).addScaledVector(_r, x).addScaledVector(_u, y);
    // the arena fills the middle of the view, so most visitors pass top to bottom (or launch upwards) through the open sky beside it
    const beside = Math.random() < 0.72, x0 = side * w * (0.82 + Math.random() * 0.08), x1 = side * w * (0.88 + Math.random() * 0.08), top = h + 5 + SIZE[kind] * 1.6, out = w + 5 + SIZE[kind] * 1.6, up = fast && Math.random() < 0.75;
    const from = beside ? (up ? pt(x1, -top, D) : pt(x0, top, D)) : pt(-side * out, y0, D), to = beside ? (up ? pt(x0, top, D * 1.2) : pt(x1, -top, D)) : pt(side * out, y1, D * (fast ? 1.25 : 1));
    const l = { kind, o, a: from, b: to, t: 0, up: _u.clone(), fwd: _f.clone(), ph: Math.random() * 6,
      dur: { rocket: 7, rocket2: 6, ufo: 10, ufo2: 10, satellite: 22, astronaut: 24, asteroids: 18 }[kind] * (0.85 + Math.random() * 0.3) * Math.max(0.55, Math.min(1, cam.aspect / 1.6)) };
    l.bend = beside ? 0 : Math.random() * h * (fast ? 0.12 : 0.06);
    o.scale.setScalar({ rocket: 1.6, rocket2: 1.4, ufo: 1.7, ufo2: 1.45, satellite: 1.6, astronaut: 1.6, asteroids: 1.3 }[kind] * D / 100); o.visible = true; this.live.push(l);
  }
  place(l, k, out) { return out.copy(l.a).lerp(l.b, k).addScaledVector(l.up, Math.sin(Math.min(1, k) * Math.PI) * l.bend); }

  update(dt, cam) {
    this.t += dt; const t = this.t; this.mat.uniforms.uTime.value = t;
    // one visitor at a time, with a quiet stretch after each
    if (this.live.length < this.max && (this.next -= dt) <= 0) { this.next = 9 + Math.random() * 9; this.spawn(cam); }
    if (this.live.length) { cam.updateMatrixWorld(); _fr.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i], o = l.o; let k = (l.t += dt) / l.dur;
      // the camera moves and zooms, so keep flying past the end point until really out of view
      if (k >= 1 && (k > 4 || !_fr.intersectsSphere(_s.set(o.position, SIZE[l.kind] * o.scale.x)))) { o.visible = false; this.live.splice(i, 1); continue; }
      if (l.kind.startsWith('ufo')) { // glides in, hovers and has a look around, then shoots off
        k = k < 0.4 ? 0.45 * (1 - (1 - k / 0.4) ** 2) : k < 0.8 ? 0.45 + 0.03 * ease((k - 0.4) / 0.4) : 0.48 + 0.52 * ((k - 0.8) / 0.2) ** 3;
        this.place(l, k, o.position).addScaledVector(l.up, Math.sin(t * 2.2 + l.ph) * 0.8);
        this.place(l, k + 0.02, _v).sub(o.position).normalize();
        _w.copy(l.up).addScaledVector(l.fwd, -0.4).addScaledVector(_v, k > 0.5 ? 0.6 : 0.12 * Math.sin(t * 1.7)).normalize(); // tipped so the dome and pilot face us
        _v.copy(l.fwd).negate(); _r.crossVectors(_w, _v).normalize(); _f.crossVectors(_r, _w); o.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _w, _f));
      } else {
        this.place(l, k, o.position);
        if (l.kind.startsWith('rocket')) { this.place(l, k + 0.01, _v).sub(o.position).normalize(); o.quaternion.setFromUnitVectors(UP, _v); o.rotateY(t * 0.9 + l.ph); }
        else if (l.kind === 'asteroids') { o.rotation.set(0, t * 0.05, 0); for (const m of this.rocks) m.rotation.set(t * m.userData.s, t * m.userData.s * 0.7, 0); }
        else o.rotation.set(l.ph + t * 0.23, l.ph * 2 + t * 0.31, t * 0.17);
      }
    }
    this.beltData.forEach((b, i) => {
      const a = ((b.a + t * 0.006 + 1.7) % 3.4) - 1.7, el = -0.5 + a * 0.28 + b.off * 0.24;
      _d.position.set(Math.sin(a) * Math.cos(el) * b.R, Math.sin(el) * b.R, -Math.cos(a) * Math.cos(el) * b.R);
      _d.rotation.set(b.rx + t * b.sp, b.ry + t * b.sp * 0.6, 0); _d.scale.setScalar(b.s * Math.min(1, (1.7 - Math.abs(a)) * 6)); _d.updateMatrix(); this.belt.setMatrixAt(i, _d.matrix);
    });
    this.belt.instanceMatrix.needsUpdate = true;
  }
}
