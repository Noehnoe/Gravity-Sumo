// WISP — nebula phantom: a translucent ghost of swirling nebula gas (domed head flowing into a
// fluttering tail), glowing eyes with a mischievous glare, star specks inside and wispy arms.
// During PHASE SHIFT it turns fainter and shimmers.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { Beads } from './parts.js';
import { softTexture, GLSL_NOISE } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const ZERO = new THREE.Vector3(), _p = new THREE.Vector3();

const GHOST_VS = /* glsl */`
uniform float uTime, uFlow;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vY;
void main(){
  vec3 p = position; vY = p.y;
  float tail = smoothstep(0.55, -0.1, p.y); // the lower part ripples like cloth
  float a = atan(p.z, p.x);
  p.xz *= 1.0 + tail * 0.12 * sin(a * 5.0 + uTime * 4.0 + p.y * 6.0);
  p.x += tail * tail * 0.18 * sin(uTime * 2.3 + p.y * 3.0) * uFlow;
  p.z -= tail * tail * 0.22 * uFlow;
  vP = p; vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv;
}`;
const GHOST_FS = /* glsl */`
${GLSL_NOISE}
uniform float uTime, uAlpha, uPhase;
uniform vec3 uA, uB, uC;
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vY;
void main(){
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  vec2 q = vec2(atan(vP.z, vP.x) * 1.2, vP.y * 2.2);
  float n = fbm(q * 1.6 + vec2(uTime * 0.25, -uTime * 0.4));
  float m = fbm(q * 3.1 - vec2(uTime * 0.35, uTime * 0.2) + n);
  vec3 col = mix(uA, uB, smoothstep(0.25, 0.75, n));
  col = mix(col, uC, smoothstep(0.55, 0.9, m) * 0.8);
  float fade = smoothstep(-0.05, 0.35, vY); // tail fades out near the ground
  float shimmer = uPhase * (0.5 + 0.5 * sin(vY * 30.0 - uTime * 14.0));
  float a = (0.35 + 0.65 * pow(f, 1.6) + m * 0.25) * fade * uAlpha * (1.0 - uPhase * 0.45) + shimmer * 0.25 * fade;
  gl_FragColor = vec4(col * (0.8 + pow(f, 2.0) * 1.6 + shimmer), a);
}`;

export class WispView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.42;
    const cy = 0.95; this.cy = cy;
    // ghost body: a lathe from a round dome down into a flared, tapering tail
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28; // 0 = top, 1 = tail tip
      const y = 1.45 - t * 1.5;
      let r = t < 0.42 ? Math.sin(Math.acos(1 - t / 0.42)) * 0.62 : 0.62 + Math.sin((t - 0.42) / 0.58 * Math.PI) * 0.1 - (t - 0.42) * 0.55;
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    const geo = new THREE.LatheGeometry(pts, 64);
    this.gU = { uTime: { value: 0 }, uFlow: { value: 0 }, uAlpha: { value: 1 }, uPhase: { value: 0 },
      uA: { value: new THREE.Color(0x6a4dff).multiplyScalar(0.9) }, uB: { value: new THREE.Color(0xc9a6ff) }, uC: { value: new THREE.Color(0x7ff0ff) } };
    const ghostM = new THREE.ShaderMaterial({ vertexShader: GHOST_VS, fragmentShader: GHOST_FS, uniforms: this.gU, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.ghost = new THREE.Mesh(geo, ghostM); this.ghost.renderOrder = 3; B.add(this.ghost);
    // soft inner core glow
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0xd8c8ff).multiplyScalar(1.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
    this.core.scale.setScalar(1.7); this.core.position.y = cy + 0.1; B.add(this.core);
    // star specks drifting inside the nebula
    this.stars = new Beads(B, 26, 0xffffff, 2.4, { seg: 8, order: 4 });
    this.st = Array.from({ length: 26 }, () => ({ a: Math.random() * TAU, r: Math.random() * 0.45, y: 0.5 + Math.random() * 0.85, sp: 0.3 + Math.random() * 0.8, tw: Math.random() * 6 }));

    // face: big glowing eyes with a slanted dark lid = a mischievous glare, a smirk with one fang
    const lidM = new THREE.MeshBasicMaterial({ color: 0x1a1040, transparent: true, opacity: 0.95 });
    this.makeFace({ y: cy + 0.18, z: 0.57, size: 0.13, spacing: 0.21, style: 'classic', eyeColor: 0xf8f5ff, eyeGlow: 0.9, curve: 0.3, tall: 1.2, pupils: true, pupilColor: 0x0c0626, pupilSize: 0.62, iris: 0x9a7bff, irisGlow: 1.4,
      mouthY: -0.22, mouthW: 0.13, mouthThick: 0.26, mouthColor: 0x0c0626, brows: false, lidMat: lidM, lidTilt: 0.5, lidDrop: -0.42, restBrow: 0.45, restMouth: 'smirk', fang: 0xffffff });
    this.face.traverse((o) => { if (o.isMesh) o.renderOrder = 5; });

    // wispy arms: tapered puffs that trail behind the motion
    this.arms = [];
    const armGeo = new THREE.ConeGeometry(0.16, 0.6, 16, 1, true); armGeo.translate(0, -0.3, 0);
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * 0.56, cy - 0.05, 0.05); B.add(g);
      const m = new THREE.Mesh(armGeo, ghostM); m.rotation.z = s * 1.1; m.renderOrder = 3; g.add(m);
      const tip = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0x9ff4ff).multiplyScalar(1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
      tip.scale.setScalar(0.35); tip.position.set(s * 0.5, -0.2, 0); g.add(tip);
      this.arms.push({ g, s, sw: new Spring(0, 60, 5) });
    }
    // a little star-shaped crown spark floating over its head
    this.spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0xfff4c8).multiplyScalar(1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.spark.scale.setScalar(0.3); this.spark.position.set(0.12, cy + 0.78, -0.05); B.add(this.spark);
    this.flowS = new Spring(0, 30, 6);
  }

  onEventExtra(type, d) {
    if (type === 'pulse') for (const a of this.arms) a.sw.kick(-8 - (d.c || 0) * 6);
    if (type === 'hit') this.flowS.kick(8);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, sp = Math.hypot(s.vx, s.vz), ch = s.charging ? s.charge : 0;
    const phase = s.fighter === 'wisp' || this.def.id === 'wisp' ? ((s.abilT || 0) > 0 ? 1 : 0) : 0;
    this.gU.uTime.value = t;
    this.flowS.target = Math.min(1.2, sp * 0.15);
    this.gU.uFlow.value = this.flowS.update(dt);
    this.gU.uPhase.value += (phase - this.gU.uPhase.value) * Math.min(1, dt * 10);
    this.gU.uAlpha.value = s.state === 'falling' ? Math.max(0.2, 1 - s.fallT) : 1;
    this.core.material.opacity = 0.55 + ch * 0.5 + 0.1 * Math.sin(t * 3) - this.gU.uPhase.value * 0.25;
    this.stars.begin();
    for (const p of this.st) {
      p.a += dt * p.sp; p.y += dt * 0.12 * p.sp; if (p.y > 1.4) p.y = 0.45;
      _p.set(Math.cos(p.a) * p.r, p.y, Math.sin(p.a) * p.r);
      this.stars.put(_p, ZERO, 0.016 + 0.008 * Math.sin(t * 6 + p.tw), 0.5 + 0.5 * Math.sin(t * 4 + p.tw));
    }
    this.stars.end();
    for (const a of this.arms) {
      a.sw.target = Math.sin(t * 2.5 + a.s) * 0.25 - ch * 0.6 + (s.celebrate ? Math.sin(t * 9) * 0.8 : 0);
      a.g.rotation.x = a.sw.update(dt) + Math.min(0.6, sp * 0.06);
      a.g.rotation.z = a.s * (0.1 + Math.sin(t * 1.7 + a.s) * 0.1);
    }
    this.spark.position.y = this.cy + 0.78 + Math.sin(t * 2.2) * 0.06;
    this.spark.material.opacity = 0.6 + 0.4 * Math.sin(t * 5);
    this.body.position.y += Math.sin(t * 1.9) * 0.06; // ghostly float
  }

  dance(dt, t) { // spooky loop-the-loop
    this.body.rotation.y = t * 5; this.body.position.y += Math.sin(t * 6) * 0.25;
  }
}
