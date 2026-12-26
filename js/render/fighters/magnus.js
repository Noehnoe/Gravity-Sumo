// MAGNUS — junkyard magnet: a chunky gunmetal robot patched with red armour, two big horseshoe
// magnet arms, a slit visor with angry red optics, exhaust stacks, tank treads and orbiting scrap.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FighterView } from './base.js';
import { Beads } from './parts.js';
import { glowMat, stdMat, softTexture } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const ZERO = new THREE.Vector3(), _p = new THREE.Vector3();

export class MagnusView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.06;
    const steel = this.mat({ color: 0x4a515e, roughness: 0.42, metalness: 0.85, rim: d.color, rimStrength: 0.6, rimPower: 2.6 });
    const dark = this.mat({ color: 0x1c2028, roughness: 0.55, metalness: 0.7, rim: d.color, rimStrength: 0.35 });
    const red = this.mat({ physical: true, color: 0xd8202f, roughness: 0.32, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.2, rim: 0xff8a95, rimStrength: 0.9, rimPower: 2.4 });
    const chrome = this.mat({ color: 0xdfe4ea, roughness: 0.12, metalness: 1, rim: 0xffffff, rimStrength: 0.5 });
    const rust = this.mat({ color: 0x7a3e1e, roughness: 0.9, metalness: 0.3 });
    const hot = glowMat(d.color, 2.6);

    // torso: a heavy rounded block, slightly wider at the shoulders
    const torso = this.add(new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.96, 1.04, 6, 0.24), steel)); torso.position.y = 0.78;
    // red chest armour plate with a riveted border
    const plate = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.5, 0.12, 4, 0.06), red)); plate.position.set(0, 0.62, 0.52);
    const rivM = this.mat({ color: 0xaab2bd, roughness: 0.25, metalness: 1 });
    for (let k = 0; k < 6; k++) for (const y of [0.42, 0.82]) { const rv = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), rivM); rv.position.set(-0.4 + k * 0.16, y, 0.585); B.add(rv); }
    // magnet emblem on the chest (a glowing horseshoe)
    const bolt = new THREE.Shape([[0.03, 0.15], [-0.07, -0.01], [-0.005, -0.01], [-0.04, -0.15], [0.075, 0.03], [0.01, 0.03], [0.05, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)));
    const emb = new THREE.Mesh(new THREE.ExtrudeGeometry(bolt, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }), hot); emb.position.set(0, 0.62, 0.575); B.add(emb);
    const embRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 8, 40), rivM); embRing.position.set(0, 0.62, 0.585); B.add(embRing); // chrome badge rim
    // a rusty patch welded on the side + weld seams
    const patch = this.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.34), rust)); patch.position.set(-0.62, 0.9, -0.18); patch.rotation.x = 0.2;
    const weldM = stdMat({ color: 0xff9a4a, roughness: 0.5, emissive: 0xff5a1a, emissiveIntensity: 0.8 });
    for (let k = 0; k < 5; k++) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), weldM); w.position.set(-0.645, 0.76 + k * 0.07, -0.02 - k * 0.012); B.add(w); }

    // head block with a narrow visor slit and angry red optics
    const head = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.42, 0.7, 4, 0.12), steel)); head.position.set(0, 1.34, 0.06);
    const brow = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.1, 0.2, 3, 0.04), red)); brow.position.set(0, 1.5, 0.38); brow.rotation.x = -0.25;
    const visor = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.2, 0.08, 3, 0.05), this.mat({ physical: true, color: 0x050608, roughness: 0.05, clearcoat: 1, emissive: d.color, emissiveIntensity: 0.12, rim: d.color, rimStrength: 0.6 })));
    visor.position.set(0, 1.33, 0.41);
    const shutM = new THREE.MeshBasicMaterial({ color: 0x050608 });
    this.makeFace({ y: 1.335, z: 0.45, size: 0.075, spacing: 0.17, style: 'glow', eyeColor: 0xff4a55, eyeGlow: 3.4, curve: 0, tall: 0.9, mouthY: -0.17, mouthW: 0.08, mouthColor: d.color, mouthGlow: d.color, brows: false,
      lidMat: shutM, lidTilt: 0.6, lidDrop: -0.28, restBrow: 0.6, restMouth: 'grit' });
    // jaw grille
    for (let k = 0; k < 5; k++) { const g = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.1, 0.04, 2, 0.015), chrome); g.position.set(-0.16 + k * 0.08, 1.17, 0.42); B.add(g); }
    // antenna bolt on the head
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.22, 8), chrome); ant.position.set(-0.3, 1.64, -0.1); B.add(ant);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), glowMat(0xffaa22, 3)); this.lamp.position.set(-0.3, 1.77, -0.1); B.add(this.lamp);

    // exhaust stacks on the back
    this.stacks = [];
    for (const s of [-1, 1]) {
      const st = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.56, 14), dark)); st.position.set(s * 0.3, 1.2, -0.5);
      const cap = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 16), chrome); cap.position.set(s * 0.3, 1.48, -0.5); cap.rotation.x = Math.PI / 2; B.add(cap);
      this.stacks.push(new THREE.Vector3(s * 0.3, 1.52, -0.5));
    }

    // tank treads
    this.treads = [];
    for (const s of [-1, 1]) {
      const tr = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 1.0, 4, 0.14), dark)); tr.position.set(s * 0.5, 0.17, 0);
      const wheels = new THREE.Group(); wheels.position.set(s * 0.66, 0.17, 0); B.add(wheels);
      for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 14), chrome); w.rotation.z = Math.PI / 2; w.position.z = (k - 1) * 0.32; wheels.add(w); const hub = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.03), dark); hub.position.copy(w.position); hub.position.x = 0.01; wheels.add(hub); this.treads.push(hub); }
    }

    // horseshoe magnet arms: red U with chrome pole tips, mounted on shoulder joints
    this.arms = [];
    const uGeo = new THREE.TorusGeometry(0.2, 0.085, 14, 32, Math.PI);
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.72, 0.95, 0.05); B.add(sh);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12), dark); joint.castShadow = true; sh.add(joint);
      const up = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.3, 12), steel); up.position.set(s * 0.08, -0.12, 0.1); up.rotation.x = 1.0; sh.add(up);
      const mag = new THREE.Group(); mag.position.set(s * 0.1, -0.26, 0.32); sh.add(mag);
      const u = new THREE.Mesh(uGeo, red); u.rotation.set(Math.PI / 2, 0, Math.PI); u.castShadow = true; mag.add(u); // opens forward
      for (const t of [-1, 1]) {
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.14, 14), chrome); tip.rotation.x = Math.PI / 2; tip.position.set(t * 0.2, 0, 0.07); mag.add(tip);
        const face = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), hot); face.position.set(t * 0.2, 0, 0.142); mag.add(face);
      }
      this.arms.push({ sh, mag, s, sw: new Spring(0, 120, 8) });
    }
    // electric arcs that crackle between each magnet's poles while charging
    this.sparks = new Beads(B, 40, 0xff8a95, 3, { seg: 8, order: 6 });
    // scrap pulled into orbit by the magnetic field (bolts, nuts, plates)
    this.scrap = [];
    const geos = [new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), new THREE.TorusGeometry(0.04, 0.016, 6, 6), new THREE.BoxGeometry(0.1, 0.02, 0.08)];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(geos[i % 3], i % 2 ? chrome : rust); m.castShadow = true; B.add(m);
      this.scrap.push({ m, a: (i / 7) * TAU, r: 1.05 + (i % 3) * 0.12, y: 0.5 + (i % 4) * 0.25, sp: 0.8 + (i % 3) * 0.35, rot: new THREE.Vector3(Math.random(), Math.random(), Math.random()) });
    }
    this.glowS = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(d.color).multiplyScalar(0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3 }));
    this.glowS.scale.setScalar(3); this.glowS.position.y = 0.9; B.add(this.glowS);
    this.smokeT = 0; this.roll = 0;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') for (const a of this.arms) a.sw.kick(-9 - (d.c || 0) * 8);
    if (type === 'hit') for (const a of this.arms) a.sw.kick(7);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, sp = Math.hypot(s.vx, s.vz), ch = s.charging ? s.charge : 0;
    for (const a of this.arms) {
      a.sw.target = -ch * 0.7 + Math.sin(t * 2 + a.s) * 0.05 + (s.celebrate ? Math.sin(t * 9 + a.s * 1.6) * 0.9 : 0);
      a.sh.rotation.x = a.sw.update(dt);
      a.mag.rotation.z = ch * a.s * 0.3;
    }
    this.roll += dt * sp * 3;
    for (const h of this.treads) h.rotation.x = this.roll;
    this.lamp.material.color.setRGB(3, 1.6 + Math.sin(t * 8) * 1.2, 0.2);
    // arcs between the poles
    this.sparks.begin();
    if (ch > 0.05 || s.celebrate) {
      const o = ZERO;
      for (const a of this.arms) {
        a.mag.updateWorldMatrix(true, false);
        for (let k = 0; k < 10; k++) {
          const u = k / 9, p = _p.set(-0.2 + u * 0.4, Math.sin(u * Math.PI) * 0.12 * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.05, 0.16);
          p.applyMatrix4(a.mag.matrixWorld); this.body.worldToLocal(p);
          this.sparks.put(p, o, 0.018 + Math.random() * 0.012, 0.6 + ch);
        }
      }
    }
    this.sparks.end();
    for (const sc of this.scrap) {
      sc.a += dt * sc.sp * (1 + ch * 2.5);
      const r = sc.r - ch * 0.25;
      sc.m.position.set(Math.cos(sc.a) * r, sc.y + Math.sin(t * 2 + sc.a * 2) * 0.1, Math.sin(sc.a) * r);
      sc.m.rotation.x += dt * sc.rot.x * 3; sc.m.rotation.y += dt * sc.rot.y * 3;
    }
    this.glowS.material.opacity = 0.25 + ch * 0.4;
    // exhaust smoke puffs (more when moving fast)
    const fx = ctx.fx;
    if (fx && s.state === 'alive' && (this.smokeT -= dt) <= 0) {
      this.smokeT = sp > 2 ? 0.08 : 0.3;
      const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
      for (const p of this.stacks) {
        const wx = s.x + p.x * c + p.z * sn, wz = s.z - p.x * sn + p.z * c;
        fx.p(wx, s.y + p.y, wz, (Math.random() - 0.5) * 0.3, 1.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, 0x5a5a66, 0.16, 0.7, { bright: 0.35, drag: 1.5, grav: -0.5, alpha: 0.6, sizeEnd: 0.5 });
      }
    }
  }

  dance(dt, t) { // stiff robot boogie
    this.body.rotation.y = Math.round(Math.sin(t * 4) * 2) * 0.35;
    this.body.position.y += Math.abs(Math.sin(t * 8)) * 0.12;
  }
}
