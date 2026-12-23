// Shared building blocks for fighter models: verlet chains (tails, tendrils) rendered as
// instanced glowing beads, and procedural rock geometry with baked lava seams.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeNoise3, smoothstep } from '../../core/util.js';

const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

// Verlet rope in WORLD space. p[0] is pinned to the anchor every step.
export class Chain {
  constructor(n, seg) {
    this.n = n; this.seg = seg; this.p = []; this.o = [];
    for (let i = 0; i < n; i++) { this.p.push(new THREE.Vector3()); this.o.push(new THREE.Vector3()); }
    this.ready = false;
  }
  reset(anchor, dir) {
    for (let i = 0; i < this.n; i++) { this.p[i].copy(anchor).addScaledVector(dir, i * this.seg); this.o[i].copy(this.p[i]); }
    this.ready = true;
  }
  step(dt, anchor, force, damping = 0.9, dir = _down) {
    if (!this.ready || this.p[0].distanceToSquared(anchor) > 16) this.reset(anchor, dir);
    dt = Math.min(dt, 1 / 30);
    const p = this.p, o = this.o;
    p[0].copy(anchor); o[0].copy(anchor);
    for (let i = 1; i < this.n; i++) {
      _v.subVectors(p[i], o[i]).multiplyScalar(damping);
      o[i].copy(p[i]);
      p[i].add(_v).addScaledVector(force, dt * dt);
    }
    for (let it = 0; it < 2; it++) {
      for (let i = 1; i < this.n; i++) {
        _v.subVectors(p[i], p[i - 1]); const l = _v.length();
        if (l > 1e-6) p[i].copy(p[i - 1]).addScaledVector(_v, this.seg / l);
      }
    }
  }
}
const _down = new THREE.Vector3(0, -1, 0);

// Instanced beads following one or more chains. sizeFn(i, n) -> radius, colFn(i, n) -> brightness (additive fade).
export class Beads {
  constructor(parent, count, color, intensity = 2.2, opts = {}) {
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: true });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, opts.seg ?? 12, opts.seg ? opts.seg * 0.7 : 9), this.mat, count);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = opts.order ?? 4;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    parent.add(this.mesh); this.count = count; this.k = 0;
  }
  begin() { this.k = 0; }
  put(worldPos, origin, r, bright = 1) {
    if (this.k >= this.count) return;
    _s.setScalar(Math.max(1e-4, r)); _v.subVectors(worldPos, origin);
    _m.compose(_v, _q, _s); this.mesh.setMatrixAt(this.k, _m);
    this.mesh.instanceColor.setXYZ(this.k, bright, bright, bright); this.k++;
  }
  end() {
    for (let i = this.k; i < this.count; i++) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, _m); }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// Lumpy rock: indexed icosphere displaced by layered noise. Returns geometry with
// `color` (rock albedo) and `lava` (emissive seam colour) vertex attributes.
export function rockGeometry({ detail = 4, seed = 3, amp = 0.22, seamW = 0.05, seamDepth = 0.06, squashY = 1, freq = 1.7, lava = [4.2, 1.0, 0.12], base = [0.085, 0.062, 0.055], face = null } = {}) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const n = makeNoise3(seed), pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3), lv = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const f = n(v.x * freq, v.y * freq, v.z * freq) + 0.5 * n(v.x * freq * 2 + 3, v.y * freq * 2 + 7, v.z * freq * 2 + 1) + 0.25 * n(v.x * freq * 4 + 9, v.y * freq * 4 + 2, v.z * freq * 4 + 5);
    const wx = v.x + 0.35 * n(v.y * 3 + 2, v.z * 3, v.x * 3), wy = v.y + 0.35 * n(v.z * 3 + 5, v.x * 3, v.y * 3), wz = v.z + 0.35 * n(v.x * 3 + 9, v.y * 3, v.z * 3);
    const cr = Math.abs(n(wx * 2.1 + 11, wy * 2.1 + 5, wz * 2.1 + 2) + 0.35 * n(wx * 5 + 1, wy * 5 + 8, wz * 5 + 3));
    const seam = 1 - smoothstep(0, seamW, cr);
    let r = 1 + f * amp - seam * seamDepth;
    if (face) { const w = smoothstep(face.from ?? 0.72, face.to ?? 0.93, v.dot(face.dir)); r += (face.r - r) * w; }
    pos.setXYZ(i, v.x * r, v.y * r * squashY, v.z * r);
    const grit = n(v.x * 14, v.y * 14, v.z * 14);
    const k = 0.8 + f * 1.4 + grit * 0.6;
    const sc = 1 - seam * 0.7;
    cols[i * 3] = base[0] * k * sc + seam * 0.05; cols[i * 3 + 1] = base[1] * k * sc + seam * 0.012; cols[i * 3 + 2] = base[2] * k * sc;
    const e = Math.pow(seam, 1.4);
    lv[i * 3] = lava[0] * e; lv[i * 3 + 1] = lava[1] * e; lv[i * 3 + 2] = lava[2] * e;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('lava', new THREE.BufferAttribute(lv, 3));
  g.computeVertexNormals();
  return g;
}

// Patch a neonMat with per-pixel lava fissures: a warped 3D Voronoi crack network computed in
// object space (crisp at any distance, no vertex blotches), white-hot cores fading to deep orange,
// charred rock around each crack and a slow molten flow. The baked `lava` attribute adds broad warmth.
export function withLava(m, uLava, uTime = { value: 0 }, o = {}) {
  m.vertexColors = true;
  const prev = m.onBeforeCompile;
  const freq = (o.freq ?? 2.3).toFixed(3), width = (o.width ?? 0.075).toFixed(3), fine = o.fine === false ? '0.0' : '1.0';
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.uniforms.uLava = uLava; sh.uniforms.uLTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lava;\nvarying vec3 vLava;\nvarying vec3 vObjP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLava = lava; vObjP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLava; varying vec3 vObjP; uniform float uLava; uniform float uLTime;
vec3 lhash(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec3 lvor(vec3 x){ vec3 i = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0; vec3 c1 = vec3(0.0);
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int l = -1; l <= 1; l++) {
    vec3 g = vec3(float(l), float(j), float(k)); vec3 h = lhash(i + g); vec3 rr = g + h - f; float d = dot(rr, rr);
    if (d < d1) { d2 = d1; d1 = d; c1 = h; } else if (d < d2) d2 = d; }
  return vec3(sqrt(d2) - sqrt(d1), sqrt(d1), c1.x); }
float lss(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 lp = vObjP * ${freq}; lp += 0.22 * sin(lp.yzx * 2.7 + 1.3) + 0.12 * sin(lp.zxy * 5.3);
  vec3 lv1 = lvor(lp); vec3 lv2 = lvor(lp * 2.6 + 7.0);
  float lcr = (1.0 - lss(0.0, ${width}, lv1.x)) * (0.75 + 0.25 * lv1.z);
  float lcr2 = (1.0 - lss(0.0, ${width} * 0.6, lv2.x)) * 0.45 * lss(0.15, 0.5, lv1.x) * step(0.45, lv2.z) * ${fine};
  float lcrack = max(lcr, lcr2);
  float lcore = (1.0 - lss(0.0, ${width} * 0.35, lv1.x));
  float lchar = lss(0.0, ${width} * 3.2, min(lv1.x, mix(1.0, lv2.x + 0.1, ${fine})));
  diffuseColor.rgb *= mix(0.35, 1.0, lchar);`)
      .replace('totalEmissiveRadiance += uRim * rimF + uFlash;', `float lflow = 0.72 + 0.28 * sin(uLTime * 2.2 + vObjP.y * 7.0 + lv1.y * 9.0) * sin(uLTime * 1.3 + vObjP.x * 5.0);
  vec3 lcol = mix(vec3(2.6, 0.42, 0.04), vec3(5.0, 2.6, 0.7), lcore * lflow);
  totalEmissiveRadiance += uRim * rimF + uFlash + (lcol * lcrack * lflow + vLava * 0.18) * uLava;`);
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => key + 'lava' + freq + width + fine;
  return m;
}

// Evenly spread unit directions over a sphere.
export function fibonacciDirs(n) {
  const out = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * ga; out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  return out;
}

// Smooth tapered glowing tubes that follow chains (comet tails, tendrils). Several strands share
// one geometry/draw call. Catmull-Rom subdivided, rotation-minimising frames, view-facing glow:
// bright core along the middle of the tube that fades towards its silhouette (reads as plasma).
const TUBE_VS = /* glsl */`
attribute float aFade; varying vec3 vN; varying vec3 vV; varying float vF;
void main(){ vF = aFade; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const TUBE_FS = /* glsl */`
uniform vec3 uC; uniform vec3 uCore; uniform float uI;
varying vec3 vN; varying vec3 vV; varying float vF;
void main(){
  float f = abs(dot(normalize(vN), normalize(vV)));
  vec3 col = mix(uC, uCore, pow(f, 5.0) * 0.8) * (pow(f, 1.4) * 0.95 + 0.05);
  gl_FragColor = vec4(col * vF * uI, 1.0);
}`;
const _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3();
export class Tube {
  constructor(parent, strands, nPts, { radial = 10, sub = 3, color = 0xffffff, core = 0xffffff, intensity = 1.6, order = 5 } = {}) {
    this.S = strands; this.nP = nPts; this.sub = sub; this.M = (nPts - 1) * sub + 1; this.Rn = radial;
    const V = strands * this.M * radial;
    this.pos = new Float32Array(V * 3); this.nor = new Float32Array(V * 3); this.fade = new Float32Array(V);
    const idx = [];
    for (let s = 0; s < strands; s++) {
      const base = s * this.M * radial;
      for (let i = 0; i < this.M - 1; i++) for (let j = 0; j < radial; j++) {
        const a = base + i * radial + j, b = base + i * radial + (j + 1) % radial, c = a + radial, d = b + radial;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFade', new THREE.BufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: TUBE_VS, fragmentShader: TUBE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(color) }, uCore: { value: new THREE.Color(core) }, uI: { value: intensity } },
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    parent.add(this.mesh);
    this.tmp = Array.from({ length: this.M }, () => new THREE.Vector3());
  }
  // pts: array of world-space Vector3 (nPts). radiusFn(k 0..1) and fadeFn(k) shape the strand.
  set(s, pts, origin, radiusFn, fadeFn) {
    const M = this.M, R = this.Rn, sub = this.sub, n = this.nP, T = this.tmp;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
      for (let k = 0; k < sub; k++) {
        const t = k / sub, t2 = t * t, t3 = t2 * t;
        T[i * sub + k].set(
          0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
          0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3));
      }
    }
    T[M - 1].copy(pts[n - 1]);
    // initial frame
    _t0.subVectors(T[1], T[0]).normalize(); if (!isFinite(_t0.x) || _t0.lengthSq() < 0.5) _t0.set(0, -1, 0);
    _n.set(0, 1, 0); if (Math.abs(_t0.y) > 0.9) _n.set(1, 0, 0);
    _n.addScaledVector(_t0, -_n.dot(_t0)).normalize();
    const base = s * M * R;
    for (let i = 0; i < M; i++) {
      if (i < M - 1) _t1.subVectors(T[i + 1], T[i]); else _t1.subVectors(T[i], T[i - 1]);
      if (_t1.lengthSq() > 1e-10) { _t1.normalize(); _n.addScaledVector(_t1, -_n.dot(_t1)); if (_n.lengthSq() < 1e-8) _n.set(_t1.y, -_t1.x, 0); _n.normalize(); }
      _b.crossVectors(_t1, _n);
      const k = i / (M - 1), r = radiusFn(k), fd = fadeFn(k);
      _p.subVectors(T[i], origin);
      for (let j = 0; j < R; j++) {
        const a = (j / R) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), v = base + i * R + j;
        const nx = _n.x * c + _b.x * sn, ny = _n.y * c + _b.y * sn, nz = _n.z * c + _b.z * sn;
        this.pos[v * 3] = _p.x + nx * r; this.pos[v * 3 + 1] = _p.y + ny * r; this.pos[v * 3 + 2] = _p.z + nz * r;
        this.nor[v * 3] = nx; this.nor[v * 3 + 1] = ny; this.nor[v * 3 + 2] = nz; this.fade[v] = fd;
      }
    }
  }
  commit() { const a = this.mesh.geometry.attributes; a.position.needsUpdate = true; a.normal.needsUpdate = true; a.aFade.needsUpdate = true; }
}
