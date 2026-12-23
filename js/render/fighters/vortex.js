// VORTEX — hungry singularity: glossy void sphere with a hot violet event-horizon rim,
// a swirling accretion disk (spiral shader, doppler-bright side), infalling sparks.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { Beads } from './parts.js';
import { softTexture, GLSL_NOISE } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const DISK_VS = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISK_FS = /* glsl */`
${GLSL_NOISE}
uniform float uTime, uSpin, uR0, uR1, uBoost;
varying vec2 vP;
void main(){
  float r = length(vP); float a = atan(vP.y, vP.x + 1e-5);
  float rr = clamp((r - uR0) / (uR1 - uR0), 0.0, 1.0);
  float swirl = a * 2.0 + log(max(r, 0.05)) * 7.0 - uSpin;
  float bands = 0.5 + 0.5 * sin(swirl * 2.0);
  float streak = fbm(vec2(swirl * 1.3, rr * 6.0 - uTime * 0.6));
  float inten = pow(max(1.0 - rr, 0.0), 1.7) * ss(0.0, 0.08, rr) * (0.35 + 0.65 * bands * (0.5 + streak));
  float doppler = 1.0 + 0.55 * sin(a + 0.6);
  vec3 hot = vec3(2.2, 1.7, 2.6), mid = vec3(1.25, 0.35, 2.1), cool = vec3(0.45, 0.05, 0.6);
  vec3 col = mix(hot, mid, ss(0.0, 0.35, rr)); col = mix(col, cool, ss(0.35, 1.0, rr));
  gl_FragColor = vec4(col * inten * doppler * uBoost * 0.9, 1.0);
}`;
const SHELL_VS = `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const SHELL_FS = `uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0); gl_FragColor = vec4(uC * pow(f, 4.0), 1.0); }`;

const _v = new THREE.Vector3(), _o = new THREE.Vector3();

export class VortexView extends FighterView {
  build() {
    const d = this.def;
    this.R = 0.9; this.hover = 0.36;
    const B = this.body, r = 0.66;
    this.cy = 0.78; this.r = r;
    const voidM = this.mat({ physical: true, color: 0x010003, roughness: 0.3, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.1, rim: d.color, rimStrength: 2.4, rimPower: 3.2, env: 0.12 });
    const core = this.add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), voidM)); core.position.y = this.cy;
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r * 1.1, 48, 32), new THREE.ShaderMaterial({ vertexShader: SHELL_VS, fragmentShader: SHELL_FS, uniforms: { uC: { value: new THREE.Color(0.8, 0.28, 1.5) } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    shell.position.y = this.cy; B.add(shell); this.shell = shell;
    // accretion disk
    this.diskG = new THREE.Group(); this.diskG.position.y = this.cy - 0.06; this.diskG.rotation.x = -Math.PI / 2 + 0.32; B.add(this.diskG);
    this.diskU = { uTime: { value: 0 }, uSpin: { value: 0 }, uR0: { value: r * 1.18 }, uR1: { value: 1.9 }, uBoost: { value: 1 } };
    const disk = new THREE.Mesh(new THREE.RingGeometry(r * 1.18, 1.9, 128, 2), new THREE.ShaderMaterial({ vertexShader: DISK_VS, fragmentShader: DISK_FS, uniforms: this.diskU, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    disk.renderOrder = 4; this.diskG.add(disk); this.disk = disk;
    // thin bright inner ring (photon ring)
    const pr = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.016, 8, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 2.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.diskG.add(pr);
    // infalling sparks
    this.sparks = new Beads(this.diskG, 36, 0xe0b0ff, 2.4, { seg: 12, order: 5 });
    this.sp = Array.from({ length: 36 }, () => ({ a: Math.random() * TAU, r: r * 1.2 + Math.random() * 1.2, z: (Math.random() - 0.5) * 0.08 }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0.7, 0.25, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    this.halo.scale.setScalar(3.8); this.halo.position.y = this.cy; B.add(this.halo);
    const edgeGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.55, 2.4) });
    this.makeFace({ y: this.cy + 0.14, z: r * 0.93, size: 0.12, spacing: 0.22, style: 'glow', eyeColor: 0xf0dcff, eyeGlow: 1.9, curve: 0.34, tall: 1.05, pupils: true, pupilColor: 0x0c0018, pupilSlit: 0.36,
      mouthY: -0.24, mouthW: 0.1, mouthThick: 0.3, mouthColor: 0xd59bff, mouthGlow: 0xa64dff, brows: false,
      lidMat: voidM, lidLine: edgeGlow, lidTilt: 0.5, lidDrop: -0.38, restBrow: 0.45, restMouth: 'smirk', fang: 0xe8c8ff });
    // jagged obsidian horns: two segments each, curving up and out, with glowing violet fracture lines
    const hornM = this.mat({ physical: true, color: 0x07000f, roughness: 0.12, metalness: 0.35, clearcoat: 1, rim: d.color, rimStrength: 2.0, rimPower: 2.4 });
    const segGeo = new THREE.ConeGeometry(1, 1, 5, 1); segGeo.translate(0, 0.5, 0);
    for (const s of [-1, 1]) {
      const base = new THREE.Group(); base.position.set(s * r * 0.5, this.cy + r * 0.78, -0.05); base.rotation.set(-0.2, 0, -s * 0.62); B.add(base);
      const a = new THREE.Mesh(segGeo, hornM); a.scale.set(0.15, 0.4, 0.12); a.castShadow = true; base.add(a);
      const tipG = new THREE.Group(); tipG.position.y = 0.34; tipG.rotation.z = s * 0.85; base.add(tipG);
      const b = new THREE.Mesh(segGeo, hornM); b.scale.set(0.1, 0.36, 0.08); b.castShadow = true; tipG.add(b);
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.012), edgeGlow); crack.position.set(0, 0.12, 0.07); crack.rotation.z = 0.2; base.add(crack);
      const crack2 = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.14, 0.01), edgeGlow); crack2.position.set(0, 0.1, 0.05); tipG.add(crack2);
    }
    // debris chunks caught in the accretion disk (dark rock, rim-lit by the disk)
    const debM = this.mat({ color: 0x1a1024, roughness: 0.7, rim: 0xd08aff, rimStrength: 1.2, rimPower: 2 });
    const debGeo = new THREE.DodecahedronGeometry(1, 0); { const p = debGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + 0.3 * Math.sin(i * 1.7)), p.getY(i) * 0.7, p.getZ(i) * (1 + 0.25 * Math.cos(i * 2.3))); debGeo.computeVertexNormals(); }
    this.debris = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(debGeo, debM); m.scale.setScalar(0.05 + (i % 3) * 0.025); this.diskG.add(m); return { m, a: i / 7 * TAU, r: 1.05 + (i % 3) * 0.28, sp: new THREE.Vector3(Math.random(), Math.random(), Math.random()) }; });
    this.flip = new Spring(0, 70, 6); this.spin = 0;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') { this.flip.kick(6 + (d.c || 0) * 6); this.diskU.uBoost.value = 2.2; }
    if (type === 'hit') this.flip.kick(-8);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, ch = s.charging ? s.charge : 0;
    const spd = 1.6 + ch * 7 + (s.celebrate ? 4 : 0);
    this.spin += dt * spd;
    this.diskU.uTime.value = t; this.diskU.uSpin.value = this.spin;
    this.diskU.uBoost.value = Math.max(1 + ch * 0.8, this.diskU.uBoost.value - dt * 3);
    const f = this.flip.update(dt);
    this.diskG.rotation.x = -Math.PI / 2 + 0.32 + f * 0.05 + Math.sin(t * 1.3) * 0.04 - this.body.rotation.x * 0.6;
    this.diskG.rotation.y = Math.sin(t * 0.9) * 0.06 - this.body.rotation.z * 0.6;
    this.diskG.scale.setScalar(1 + ch * 0.22 - (s.state === 'falling' ? Math.min(0.7, s.fallT * 0.5) : 0));
    this.halo.material.opacity = 0.5 + ch * 0.4 + 0.08 * Math.sin(t * 4);
    // sparks spiral inward (Kepler-ish: faster near the hole)
    this.sparks.begin(); _o.set(0, 0, 0);
    for (const p of this.sp) {
      p.a -= dt * (1.2 + ch * 4) * 1.6 / Math.pow(p.r, 1.5);
      p.r -= dt * (0.25 + ch * 1.4) * (1.2 / p.r);
      if (p.r < this.r * 1.08) { p.r = 1.5 + Math.random() * 0.6; p.a = Math.random() * TAU; }
      _v.set(Math.cos(p.a) * p.r, Math.sin(p.a) * p.r, p.z);
      const k = clamp(1.8 - p.r, 0.1, 1.2);
      this.sparks.put(_v, _o, 0.018 + k * 0.018, k);
    }
    this.sparks.end();
    for (const p of this.debris) { p.a -= dt * (0.6 + ch * 2.5) / Math.pow(p.r, 1.5); p.m.position.set(Math.cos(p.a) * p.r, Math.sin(p.a) * p.r, 0); p.m.rotation.x += dt * p.sp.x * 2; p.m.rotation.y += dt * p.sp.y * 2; }
    const fx = ctx.fx;
    if (fx && ch > 0.2 && Math.random() < ch) {
      const a = Math.random() * TAU, rr = 2.5 + Math.random();
      fx.p(s.x + Math.cos(a) * rr, s.y + this.cy, s.z + Math.sin(a) * rr, -Math.cos(a) * 4, 0, -Math.sin(a) * 4, 0xc080ff, 0.06, 0.55, { drag: 0.5, bright: 3, sizeEnd: 0 });
    }
  }

  dance(dt, t) {
    this.body.position.y += Math.abs(Math.sin(t * 6)) * 0.3;
    this.body.rotation.z += Math.sin(t * 3) * 0.2;
  }
}
