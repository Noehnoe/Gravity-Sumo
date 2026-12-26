// NOVA — pocket star: boiling plasma surface (animated granulation), flaring corona
// spikes, magnetic loop prominences, warm halo, and dark shiny eyes for contrast.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { fibonacciDirs } from './parts.js';
import { softTexture, stdMat, GLSL_NOISE } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const PLASMA_VS = `varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const PLASMA_FS = /* glsl */`
${GLSL_NOISE}
uniform float uTime, uHeat, uHit; uniform vec3 uFlash;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  vec3 p = normalize(vP);
  float t = uTime * 0.35;
  float cells = fbm3(p * 3.2 + vec3(0.0, t, t * 0.6));
  float fine = vnoise3(p * 11.0 - vec3(t * 2.0));
  float gran = clamp(cells * 1.25 + fine * 0.25 - 0.18, 0.0, 1.0);
  vec3 deep = vec3(0.95, 0.18, 0.02), mid = vec3(1.35, 0.5, 0.05), hot = vec3(1.75, 1.05, 0.28);
  vec3 col = mix(deep, mid, ss(0.15, 0.55, gran));
  col = mix(col, hot, ss(0.6, 0.95, gran));
  float f = clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
  col += vec3(1.5, 0.45, 0.05) * pow(f, 2.2) * 1.4;
  col *= 0.72 + uHeat * 0.6;
  col += uFlash + vec3(uHit);
  gl_FragColor = vec4(col, 1.0);
}`;
const SPIKE_VS = `varying float vH; uniform float uLen;
void main(){ vH = position.y / uLen + 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const SPIKE_FS = `varying float vH; uniform vec3 uC; void main(){ float a = pow(max(1.0 - vH, 0.0), 1.6); gl_FragColor = vec4(uC * a, 1.0); }`;
const SHELL_FS = `uniform vec3 uC; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ float f = clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0); gl_FragColor = vec4(uC * pow(f, 3.0), 1.0); }`;

const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

export class NovaView extends FighterView {
  build() {
    const d = this.def;
    this.R = 0.9; this.hover = 0.3;
    const B = this.body, r = 0.78;
    this.cy = r + 0.05; this.r = r;
    this.plasma = new THREE.ShaderMaterial({ vertexShader: PLASMA_VS, fragmentShader: PLASMA_FS, uniforms: { uTime: { value: 0 }, uHeat: { value: 0 }, uHit: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) } } });
    const core = this.add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), this.plasma)); core.position.y = this.cy;
    this.core = core;
    // corona shell (fresnel glow just outside surface)
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 48, 32), new THREE.ShaderMaterial({ vertexShader: PLASMA_VS, fragmentShader: SHELL_FS, uniforms: { uC: { value: new THREE.Color(1.6, 0.75, 0.15) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    shell.position.y = this.cy; B.add(shell);
    // spikes
    this.dirs = fibonacciDirs(30).filter((v) => v.z < 0.35 && v.y < 0.6); // clear of the face and the flame crown // keep the face clear
    const len = 0.5;
    this.spikeM = new THREE.ShaderMaterial({ vertexShader: SPIKE_VS, fragmentShader: SPIKE_FS, uniforms: { uC: { value: new THREE.Color(1.7, 0.55, 0.08) }, uLen: { value: len } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.spikes = new THREE.InstancedMesh(new THREE.ConeGeometry(0.075, len, 8, 1, true), this.spikeM, this.dirs.length);
    this.spikes.frustumCulled = false; this.spikes.position.y = this.cy; B.add(this.spikes);
    this.spikeLen = len; this.phases = this.dirs.map(() => [Math.random() * TAU, 2 + Math.random() * 3]);
    this.burst = new Spring(0, 90, 7);
    // magnetic loops (rotate around the star)
    this.loops = new THREE.Group(); this.loops.position.y = this.cy; B.add(this.loops);
    const loopM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.9, 0.15), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    [[0.55, 0.5], [1.57, -0.15], [2.6, 0.7]].forEach(([a, el]) => { // back and sides only: never across the face
      const piv = new THREE.Group(); piv.rotation.set(0, a, 0); this.loops.add(piv);
      const tilt = new THREE.Group(); tilt.rotation.z = el; piv.add(tilt);
      const tor = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 28, Math.PI), loopM); tor.position.x = r * 0.97; tor.rotation.set(0, Math.PI / 2, -Math.PI / 2); tilt.add(tor);
    });
    // halo
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(1.0, 0.45, 0.08), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.scale.setScalar(4.0); this.halo.position.y = this.cy; B.add(this.halo);
    // sunspot scars: a cluster of dark umbra blotches across one cheek
    const spotM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.06, 0.0), transparent: true, opacity: 0.85, depthWrite: false });
    const penM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.22, 0.02), transparent: true, opacity: 0.55, depthWrite: false });
    [[0.4, -0.12, 0.05], [0.47, 0.0, 0.032], [0.33, -0.22, 0.026]].forEach(([x, y, rr]) => {
      const dir = new THREE.Vector3(x, y, 0).setZ(Math.sqrt(Math.max(0, 1 - x * x - y * y))).normalize();
      for (const [m, k] of [[penM, 1.7], [spotM, 1]]) { const c = new THREE.Mesh(new THREE.CircleGeometry(rr * k, 18), m); c.position.copy(dir).multiplyScalar(r + 0.003 * k); c.position.y += this.cy; c.lookAt(c.position.x + dir.x, c.position.y + dir.y, c.position.z + dir.z); B.add(c); }
    });
    // three big flame horns crowning the head (a fiery mohawk); they flicker and flare up when charging
    const hornGeo = new THREE.ConeGeometry(0.13, 0.9, 10, 1, true);
    this.hornM = new THREE.ShaderMaterial({ vertexShader: SPIKE_VS.replace('instanceMatrix * ', ''), fragmentShader: SPIKE_FS, uniforms: { uC: { value: new THREE.Color(1.7, 0.5, 0.06) }, uLen: { value: 0.9 } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.horns = [[0, 0.96, -0.1, 0, 1.15], [-0.32, 0.84, -0.05, 0.5, 0.85], [0.32, 0.84, -0.05, -0.5, 0.85]].map(([x, y, z, rz, k]) => {
      const piv = new THREE.Group(); piv.position.set(x * r, this.cy + y * r, z); piv.rotation.set(-0.35, 0, rz); B.add(piv);
      const h = new THREE.Mesh(hornGeo, this.hornM); h.position.y = 0.45 * k; h.scale.set(k, k, k); piv.add(h);
      const hot = new THREE.Mesh(hornGeo, this.hornM); hot.position.y = 0.26 * k; hot.scale.set(k * 0.4, k * 0.55, k * 0.4); piv.add(hot);
      return { piv, k, ph: Math.random() * TAU };
    });
    const darkM = stdMat({ color: 0x1e0700, roughness: 0.4 });
    this.makeFace({ y: this.cy + 0.08, z: r * 0.9, size: 0.14, spacing: 0.25, curve: 0.32, tall: 1.3, style: 'classic', eyeColor: 0x2a0d02, eyeGlow: 0.05, pupilColor: 0x000000, iris: 0xff9a1a, irisGlow: 1.5, pupilSize: 0.6, mouthY: -0.28, mouthW: 0.15, mouthThick: 0.32, mouthColor: 0x2a0800, browMat: darkM,
      lidMat: this.plasma, lidLine: darkM, lidTilt: 0.4, lidDrop: -0.42, restBrow: 0.45, restOpen: 0.95, restMouth: 'smirk', fang: 0xfff2c0,
      browThick: 1.7, browLen: 1.1, browY: 1.4, browFlat: 0.6 });
  }

  onEventExtra(type, d) {
    if (type === 'pulse') this.burst.kick(16 + (d.c || 0) * 16);
    if (type === 'hit') this.burst.kick(6);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, ch = s.charging ? s.charge : 0;
    const u = this.plasma.uniforms;
    u.uTime.value = t; u.uHeat.value = ch + (s.celebrate ? 0.4 : 0) + Math.max(0, this.burst.value) * 0.05;
    u.uHit.value = this.flash * this.flash * 2;
    const hv = s.heavyT > 0 ? Math.min(1, s.heavyT * 3) : 0;
    u.uFlash.value.setRGB(-0.5 * hv, -0.3 * hv, 0.2 * hv);
    const b = this.burst.update(dt);
    // spikes flicker like flares, extend while charging, burst on pulse
    for (let i = 0; i < this.dirs.length; i++) {
      const [ph, fr] = this.phases[i];
      const fl = 0.55 + 0.45 * Math.sin(t * fr + ph) * Math.sin(t * fr * 0.37 + ph * 2);
      const L = clamp(fl + ch * 1.1 + b * 0.06 + (s.celebrate ? 0.5 : 0), 0.1, 3.2);
      const dir = this.dirs[i];
      _q.setFromUnitVectors(_up, dir);
      _p.copy(dir).multiplyScalar(this.r * 0.92 + this.spikeLen * L * 0.5);
      _s.set(1 + ch * 0.4, L, 1 + ch * 0.4);
      _m.compose(_p, _q, _s); this.spikes.setMatrixAt(i, _m);
    }
    this.spikes.instanceMatrix.needsUpdate = true;
    this.spikes.rotation.y = t * 0.15;
    this.loops.rotation.y = Math.sin(t * 0.4) * 0.45;
    for (const h of this.horns) { const f = 0.85 + 0.15 * Math.sin(t * 9 + h.ph) * Math.sin(t * 3.7 + h.ph) + ch * 0.6 + Math.max(0, b) * 0.03 + (s.celebrate ? 0.3 : 0); h.piv.scale.set(1 + ch * 0.2, f, 1 + ch * 0.2); h.piv.rotation.z = (h.piv.userData.rz ??= h.piv.rotation.z) + Math.sin(t * 5 + h.ph) * 0.06; }
    this.halo.material.opacity = 0.28 + 0.08 * Math.sin(t * 3) + ch * 0.4;
    this.halo.scale.setScalar(4.2 + ch * 1.5 + Math.max(0, b) * 0.08);

    const fx = ctx.fx;
    if (fx && Math.random() < 0.25 + ch * 0.5) {
      const dir = this.dirs[Math.floor(Math.random() * this.dirs.length)];
      fx.p(s.x + dir.x * 0.9, s.y + this.cy + dir.y * 0.9, s.z + dir.z * 0.9, dir.x * 1.5, dir.y * 1.5 + 0.5, dir.z * 1.5, 0xffc040, 0.08, 0.5, { drag: 2, bright: 3, sizeEnd: 0 });
    }
  }

  dance(dt, t) {
    this.body.rotation.y = Math.sin(t * 5) * 0.6;
    this.body.position.y += Math.abs(Math.sin(t * 5)) * 0.3;
  }
}
