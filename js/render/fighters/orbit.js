// ORBIT — plucky retro satellite probe: glossy shell, visor face, flapping solar wings, springy antenna.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FighterView } from './base.js';
import { glowMat, stdMat, softTexture, GLSL_NOISE } from '../materials.js';
import { Spring, clamp } from '../../core/util.js';

function panelMat(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `float sq(float x){ return x * x; } uniform vec3 uC; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vec2 g = fract(vUv * vec2(6.0, 3.0)); float line = step(0.9, max(g.x, g.y));
      float sweep = pow(max(0.5 + 0.5 * sin(vUv.x * 6.0 - uTime * 3.0), 0.0), 8.0);
      float f = sq(1.0 - abs(dot(normalize(vN), normalize(vV))));
      vec3 base = vec3(0.03, 0.05, 0.12) + uC * 0.08;
      vec3 c = base + uC * (line * 0.9 + sweep * 0.35 + f * 0.6);
      gl_FragColor = vec4(c, 1.0); }`,
  });
}

export class OrbitView extends FighterView {
  build() {
    const d = this.def;
    this.hover = 0.32; this.R = 0.9;
    const shell = this.mat({ physical: true, color: 0xd5dce6, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, rim: d.color, rimStrength: 0.9, rimPower: 3 });
    const dark = this.mat({ color: 0x1a2030, roughness: 0.4, metalness: 0.6, rim: d.color, rimStrength: 0.4 });
    const trim = glowMat(d.color, 2.4);
    const B = this.body;

    const core = this.add(new THREE.Mesh(new RoundedBoxGeometry(1.34, 1.2, 1.22, 6, 0.32), shell));
    core.position.y = 0.72;
    // gold foil bottom half like real probes
    const foil = this.add(new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.42, 1.26, 4, 0.18), this.mat({ color: 0xd9a441, roughness: 0.35, metalness: 1, rim: 0xffd27a, rimStrength: 0.5 })));
    foil.position.y = 0.32;
    // glowing trim band
    const band = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.06, 1.28, 2, 0.03), trim); band.position.y = 0.55; B.add(band);
    // visor
    const visorM = this.mat({ physical: true, color: 0x05070d, roughness: 0.05, metalness: 0.2, clearcoat: 1, rim: d.color, rimStrength: 0.7, emissive: d.color, emissiveIntensity: 0.06 });
    const visor = this.add(new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.66, 0.14, 4, 0.07), visorM));
    visor.position.set(0, 0.86, 0.6);
    const visorFrame = new THREE.Mesh(new RoundedBoxGeometry(1.08, 0.74, 0.08, 4, 0.08), dark); visorFrame.position.set(0, 0.86, 0.57); B.add(visorFrame);
    // LED eyes with angled visor shutters = a mean robotic glare
    const shutM = new THREE.MeshBasicMaterial({ color: 0x05070d });
    this.makeFace({ y: 0.9, z: 0.69, size: 0.13, spacing: 0.23, style: 'glow', eyeColor: d.color, eyeGlow: 3.2, curve: 0, tall: 1.15, mouthY: -0.21, mouthW: 0.1, mouthColor: d.color, mouthGlow: d.color, brows: false,
      lidMat: shutM, lidTilt: 0.5, lidDrop: -0.36, restBrow: 0.4, restMouth: 'smirk' });
    // scanline glints across the visor
    for (let k = 0; k < 3; k++) { const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.008), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.color).multiplyScalar(0.5), transparent: true, opacity: 0.5, depthWrite: false })); ln.position.set(0, 0.66 + k * 0.2, 0.675); B.add(ln); }
    // chin vent grille
    for (let k = 0; k < 4; k++) { const v = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.028, 0.04, 2, 0.012), dark); v.position.set(0, 0.47 - k * 0.05, 0.635); B.add(v); }
    // hazard stripes on the gold foil skirt (front corners)
    const hzY = stdMat({ color: 0xffc21a, roughness: 0.4, emissive: 0xff9a00, emissiveIntensity: 0.25 }), hzK = stdMat({ color: 0x111114, roughness: 0.5 });
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.012), k % 2 ? hzK : hzY); st.position.set(s * (0.42 + k * 0.06), 0.32, 0.638); st.rotation.z = s * 0.6; B.add(st); }
    // side armour plates with rivets
    const plateM = this.mat({ color: 0x2a3142, roughness: 0.35, metalness: 0.75, rim: d.color, rimStrength: 0.5 });
    const rivM = this.mat({ color: 0xb4bcc8, roughness: 0.25, metalness: 1 });
    for (const s of [-1, 1]) {
      const pl = this.add(new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.62, 0.86, 3, 0.03), plateM)); pl.position.set(s * 0.69, 0.86, 0);
      for (const [y, z] of [[0.6, 0.36], [0.6, -0.36], [1.12, 0.36], [1.12, -0.36]]) { const rv = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), rivM); rv.position.set(s * 0.735, y, z); B.add(rv); }
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.color).multiplyScalar(1.4) })); vent.position.set(s * 0.735, 0.86, 0); B.add(vent);
    }
    // battle scratches across the top shell
    const scrM = new THREE.MeshBasicMaterial({ color: 0x5a6270 });
    [[-0.2, 0.1, 0.5, 0.36], [-0.12, 0.2, 0.45, 0.28], [0.3, -0.25, -0.7, 0.24]].forEach(([x, z, rot, len]) => { const sc = new THREE.Mesh(new THREE.BoxGeometry(len, 0.006, 0.012), scrM); sc.position.set(x, 1.322, z); sc.rotation.y = rot; B.add(sc); });
    // bolts
    const boltM = this.mat({ color: 0x9aa4b2, roughness: 0.3, metalness: 1 });
    for (const [x, y] of [[-0.55, 1.2], [0.55, 1.2], [-0.55, 0.52], [0.55, 0.52]]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), boltM); b.position.set(x, y, 0.62); B.add(b); }

    // solar wings
    this.wings = [];
    const pm = panelMat(0x4fa8ff); this.panelM = pm;
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(s * 0.68, 0.78, 0); B.add(pivot);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 10), boltM); arm.rotation.z = Math.PI / 2; arm.position.x = s * 0.17; pivot.add(arm);
      const joint = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), dark); joint.position.x = s * 0.02; pivot.add(joint);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.62), pm); panel.position.x = s * 0.82; panel.castShadow = true; pivot.add(panel);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.03, 0.66), dark); frame.position.set(s * 0.82, -0.012, 0); pivot.add(frame);
      // shoulder blaster on the wing root
      const gun = new THREE.Group(); gun.position.set(s * 0.82, 1.32, 0.05); B.add(gun);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.42, 14), plateM); barrel.rotation.x = Math.PI / 2; barrel.castShadow = true; gun.add(barrel);
      const mount = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.12, 0.2, 2, 0.04), dark); mount.position.set(0, -0.07, -0.08); gun.add(mount);
      const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 18), trim); muzzle.position.z = 0.21; gun.add(muzzle);
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8), boltM); strut.position.set(-s * 0.08, -0.22, -0.08); strut.rotation.z = s * 0.5; gun.add(strut);
      this.guns = this.guns || []; this.guns.push(gun);
      this.wings.push({ pivot, s, spring: new Spring(0, 120, 7) });
    }

    // antenna (springy)
    this.antG = new THREE.Group(); this.antG.position.set(0.28, 1.3, -0.1); B.add(this.antG); this.antBend = new THREE.Group(); this.antBend.rotation.z = -0.22; this.antG.add(this.antBend);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.62, 8), boltM); ant.position.y = 0.31; this.antBend.add(ant);
    this.tipM = glowMat(0xff3355, 4);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), this.tipM); tip.position.y = 0.64; this.antBend.add(tip);
    this.tipGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: 0xff3355, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.tipGlow.scale.setScalar(0.5); this.tipGlow.position.y = 0.64; this.antBend.add(this.tipGlow);
    this.antX = new Spring(0, 70, 5); this.antZ = new Spring(0, 70, 5);
    // little dish
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.26, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.38), this.mat({ color: 0x9aa6b5, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide, rim: d.color, rimStrength: 0.4 }));
    dish.rotation.x = Math.PI * 0.75; dish.position.set(-0.3, 1.38, -0.25); dish.castShadow = true; B.add(dish); this.dish = dish;
    // thruster
    const noz = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.16, 18, 1, true), dark)); noz.position.y = 0.06;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 18, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.color).multiplyScalar(2.5), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flame.rotation.x = Math.PI; this.flame.position.y = -0.2; B.add(this.flame);
  }

  onEventExtra(type) { if (type === 'pulse' && this.guns) for (const g of this.guns) g.position.z = -0.12; }

  updateExtra(dt, s) {
    if (this.guns) for (const g of this.guns) { g.position.z += (0.05 - g.position.z) * Math.min(1, dt * 8); g.rotation.x = s.charging ? -0.15 * s.charge : 0; }
    this.panelM.uniforms.uTime.value = this.t;
    const sp = Math.hypot(s.vx, s.vz);
    for (const w of this.wings) {
      w.spring.target = clamp(-this.accelL.y * 0.006, -0.5, 0.5) + (s.charging ? -0.5 * s.charge : 0) + Math.sin(this.t * 2 + w.s) * 0.05;
      if (s.celebrate) w.spring.target = Math.sin(this.t * 12) * 0.8;
      w.pivot.rotation.z = w.s * w.spring.update(dt) + (s.state === 'falling' ? w.s * Math.sin(this.t * 30) * 0.6 : 0);
    }
    this.antX.target = -this.accelL.y * 0.01 - this.body.rotation.x * 1.5; this.antZ.target = this.accelL.x * 0.01 - this.body.rotation.z * 1.5;
    this.antG.rotation.x = clamp(this.antX.update(dt), -0.9, 0.9); this.antG.rotation.z = clamp(this.antZ.update(dt), -0.9, 0.9);
    const on = Math.sin(this.t * 4) > 0.6 || s.charging;
    const col = s.charging ? 0xffee55 : (s.pulseCd > 0 ? 0xff3355 : 0x55ff99);
    this.tipM.color.set(col).multiplyScalar(on ? 5 : 0.6); this.tipGlow.material.color.set(col); this.tipGlow.material.opacity = on ? 1 : 0.15;
    this.dish.rotation.z += dt * 0.6;
    const thr = 0.6 + Math.min(1, sp / 6) * 0.6 + (s.dashT > 0 ? 1.4 : 0) + Math.random() * 0.15;
    this.flame.scale.set(1, thr, 1); this.flame.material.opacity = s.state === 'falling' ? 0.2 : 0.75;
  }

  dance(dt, t) {
    this.body.rotation.y = t * 6; this.body.position.y += Math.abs(Math.sin(t * 6)) * 0.35;
  }
}
