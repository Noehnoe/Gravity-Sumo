// VFX: pooled GPU point particles, ground shockwave rings, energy domes, flash sprites, flash lights.
import * as THREE from 'three';
import { softTexture } from './materials.js';
import { rand } from '../core/util.js';

const P_VS = /* glsl */`
attribute vec4 aColor; attribute float aSize; attribute float aStretch; attribute vec3 aVel;
uniform float uPx;
varying vec4 vColor;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPx / max(0.1, -mv.z), 0.0, 256.0);
}`;
const P_FS = /* glsl */`
varying vec4 vColor;
void main(){
  vec2 c = gl_PointCoord - 0.5; float r2 = dot(c, c);
  // falloff reaches exactly zero before the sprite's edge, so bright HDR particles never show a square
  float a = (exp(-r2 * 14.0) + exp(-r2 * 60.0) * 0.8) * (1.0 - smoothstep(0.1, 0.25, r2));
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * vColor.a * a, 1.0);
}`;

const RING_FS = /* glsl */`
uniform vec3 uC; uniform float uT, uW, uA; varying vec2 vUv;
float sq(float x){ return x * x; }
void main(){
  float r = length(vUv - 0.5) * 2.0; // 0..1
  float edge = exp(-sq((r - 0.97) / uW));
  float inner = smoothstep(0.2, 0.97, r) * 0.18;
  float a = (edge * 1.6 + inner) * uA;
  if (r > 1.0) discard;
  gl_FragColor = vec4(uC * a, 1.0);
}`;
const DOME_FS = /* glsl */`
uniform vec3 uC; uniform float uA; varying vec3 vN; varying vec3 vV;
void main(){ float f = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 2.5); gl_FragColor = vec4(uC * f * uA * 1.5, 1.0); }`;

export class FX {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.budget = 1;
    this.initParticles(4000);
    this.rings = []; this.domes = []; this.flashes = []; this.freeRings = []; this.freeDomes = []; this.freeFlashes = [];
    this.ringGeo = new THREE.PlaneGeometry(2, 2); this.ringGeo.rotateX(-Math.PI / 2);
    this.domeGeo = new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 14, 2); scene.add(l); this.lights.push({ l, t: 0, dur: 1, i0: 0 }); }
    this.li = 0;
  }

  initParticles(n) {
    this.N = n;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.drag = new Float32Array(n); this.grav = new Float32Array(n); this.s0 = new Float32Array(n); this.s1 = new Float32Array(n);
    this.rgb = new Float32Array(n * 3); this.a0 = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.pmat = new THREE.ShaderMaterial({ vertexShader: P_VS, fragmentShader: P_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 600 } } });
    this.points = new THREE.Points(g, this.pmat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    this.scene.add(this.points);
    this.cursor = 0; this.alive = 0;
  }

  // spawn a single particle
  p(x, y, z, vx, vy, vz, color, size, life, o = {}) {
    if (this.budget < 1 && Math.random() > this.budget) return;
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.N;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    _c.set(color);
    const b = o.bright ?? 1.6;
    this.rgb[i * 3] = _c.r * b; this.rgb[i * 3 + 1] = _c.g * b; this.rgb[i * 3 + 2] = _c.b * b;
    this.a0[i] = o.alpha ?? 1;
    this.life[i] = life; this.max[i] = life;
    this.drag[i] = o.drag ?? 2; this.grav[i] = o.grav ?? 0;
    this.s0[i] = size; this.s1[i] = o.sizeEnd ?? 0;
  }

  update(dt, camera, h) {
    this.pmat.uniforms.uPx.value = (h * this.renderer.gl.getPixelRatio()) * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const N = this.N;
    for (let i = 0; i < N; i++) {
      let l = this.life[i];
      if (l <= 0) { if (this.size[i] !== 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; } continue; }
      l -= dt; this.life[i] = l;
      const k = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= k; this.vel[j + 1] = this.vel[j + 1] * k - this.grav[i] * dt; this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const t = 1 - Math.max(0, l) / this.max[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.col[i * 4] = this.rgb[j]; this.col[i * 4 + 1] = this.rgb[j + 1]; this.col[i * 4 + 2] = this.rgb[j + 2];
      this.col[i * 4 + 3] = this.a0[i] * Math.max(0, fade);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aColor.needsUpdate = true; g.attributes.aSize.needsUpdate = true;

    for (const r of this.rings) {
      r.t += dt; const u = Math.min(1, r.t / r.dur);
      const e = 1 - Math.pow(1 - u, 3);
      const s = r.r0 + (r.r1 - r.r0) * e; r.m.scale.set(s, 1, s);
      r.m.material.uniforms.uA.value = r.a * (1 - u) * (1 - u);
      if (u >= 1) { r.dead = true; r.m.visible = false; this.freeRings.push(r.m); }
    }
    this.rings = this.rings.filter((r) => !r.dead);
    for (const d of this.domes) {
      d.t += dt; const u = Math.min(1, d.t / d.dur);
      const s = d.r0 + (d.r1 - d.r0) * (1 - Math.pow(1 - u, 2.5)); d.m.scale.set(s, s * d.hy, s);
      d.m.material.uniforms.uA.value = d.a * (1 - u);
      if (u >= 1) { d.dead = true; d.m.visible = false; this.freeDomes.push(d.m); }
    }
    this.domes = this.domes.filter((d) => !d.dead);
    for (const f of this.flashes) {
      f.t += dt; const u = Math.min(1, f.t / f.dur);
      f.s.scale.setScalar(f.size * (0.6 + 0.6 * u)); f.s.material.opacity = (1 - u) * (1 - u);
      if (u >= 1) { f.dead = true; f.s.visible = false; this.freeFlashes.push(f.s); }
    }
    this.flashes = this.flashes.filter((f) => !f.dead);
    for (const L of this.lights) {
      if (L.t >= L.dur) { L.l.intensity = 0; continue; }
      L.t += dt; const u = Math.min(1, L.t / L.dur); L.l.intensity = L.i0 * (1 - u) * (1 - u);
    }
  }

  // ------------------------------------------------------------------ recipes
  ring(x, z, r1, color, o = {}) {
    let m = this.freeRings.pop();
    if (!m) {
      m = new THREE.Mesh(this.ringGeo, new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 }, uW: { value: 0.05 }, uA: { value: 1 } },
      }));
      m.renderOrder = 4; this.scene.add(m);
    }
    const u = m.material.uniforms; u.uC.value.set(color).multiplyScalar(o.bright ?? 2); u.uT.value = 0; u.uW.value = o.width ?? 0.05; u.uA.value = 1;
    m.position.set(x, o.y ?? 0.06, z); m.visible = true; m.scale.set(o.r0 ?? 0.3, 1, o.r0 ?? 0.3);
    this.rings.push({ m, t: 0, dur: o.dur ?? 0.45, r0: o.r0 ?? 0.3, r1, a: o.alpha ?? 1 });
  }
  dome(x, y, z, r1, color, o = {}) {
    let m = this.freeDomes.pop();
    if (!m) {
      m = new THREE.Mesh(this.domeGeo, new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: DOME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uC: { value: new THREE.Color() }, uA: { value: 1 } },
      }));
      m.renderOrder = 4; this.scene.add(m);
    }
    m.material.uniforms.uC.value.set(color); m.material.uniforms.uA.value = 1;
    m.position.set(x, y, z); m.visible = true; m.scale.setScalar(0.01);
    this.domes.push({ m, t: 0, dur: o.dur ?? 0.4, r0: o.r0 ?? 0.5, r1, a: o.alpha ?? 1, hy: o.hy ?? 0.55 });
  }
  flash(x, y, z, color, size, dur = 0.25, bright = 2) {
    let s = this.freeFlashes.pop();
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); s.renderOrder = 6; this.scene.add(s); }
    s.material.color.set(color).multiplyScalar(bright); s.material.opacity = 1;
    s.position.set(x, y, z); s.visible = true; s.scale.setScalar(size * 0.6);
    this.flashes.push({ s, t: 0, dur, size });
  }
  // how many hit-flash lights the graphics setting allows (the rest are hidden = not in any shader)
  setLights(n) { this.nLights = Math.min(n ?? 3, this.lights.length); this.lights.forEach((L, i) => { L.l.visible = i < this.nLights; if (i >= this.nLights) L.l.intensity = 0; }); }
  light(x, y, z, color, intensity, dur = 0.3, dist = 14) {
    const n = this.nLights ?? this.lights.length; if (!n) return;
    const L = this.lights[this.li++ % n];
    L.l.position.set(x, y, z); L.l.color.set(color); L.l.distance = dist; L.i0 = intensity; L.t = 0; L.dur = dur; L.l.intensity = intensity;
  }

  sparks(x, y, z, color, n, speed, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, el = (o.up ?? 0.5) * Math.random();
      const s = speed * (0.35 + Math.random() * 0.65);
      const dx = o.dir ? o.dir[0] + (Math.random() - 0.5) * (o.spread ?? 1) : Math.cos(a);
      const dz = o.dir ? o.dir[1] + (Math.random() - 0.5) * (o.spread ?? 1) : Math.sin(a);
      this.p(x, y, z, dx * s, el * s + (o.lift ?? 0), dz * s, Math.random() < 0.25 ? 0xffffff : color, (o.size ?? 0.16) * (0.5 + Math.random()), (o.life ?? 0.45) * (0.6 + Math.random() * 0.6), { drag: o.drag ?? 3, grav: o.grav ?? 9, bright: o.bright ?? 2.2 });
    }
  }
  dust(x, z, color, n, speed = 2.5) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      this.p(x + Math.cos(a) * 0.4, 0.15, z + Math.sin(a) * 0.4, Math.cos(a) * s, 0.4 + Math.random() * 0.8, Math.sin(a) * s, color, 0.5 + Math.random() * 0.4, 0.6 + Math.random() * 0.4, { drag: 3.5, grav: -0.3, bright: 0.45, alpha: 0.7, sizeEnd: 1.2 });
    }
  }
  // inward spiral used while charging
  charge(x, z, color, k, radius) {
    const n = Math.random() < 0.5 + k ? 1 + Math.floor(k * 2.5) : 0;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = radius * (0.5 + Math.random() * 0.5);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, py = 0.3 + Math.random() * 1.4;
      const tx = x - px, tz = z - pz, tl = Math.hypot(tx, tz);
      const sp = 5 + k * 6;
      this.p(px, py, pz, tx / tl * sp - tz / tl * sp * 0.5, (0.7 - py) * 2, tz / tl * sp + tx / tl * sp * 0.5, color, 0.12 + k * 0.1, r / sp * 0.9, { drag: 0.5, grav: 0, bright: 2.5, sizeEnd: 0.02 });
    }
  }
  setBudget(b) { this.budget = b; }
}
const _c = new THREE.Color();
