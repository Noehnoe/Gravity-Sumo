// BULWARK — the living asteroid: lumpy basalt body split by glowing lava seams,
// heavy brow, floating rock fists that punch on pulse, a ring of orbiting pebbles.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { rockGeometry, withLava } from './parts.js';
import { softTexture } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

export class BulwarkView extends FighterView {
  build() {
    const d = this.def;
    this.R = 0.9 * 1.08; this.hover = 0.04;
    const R = this.R;
    this.uLava = { value: 1 }; this.uLTime = { value: 0 };
    const rockM = withLava(this.mat({ color: 0xffffff, roughness: 0.88, metalness: 0.04, rim: d.color, rimStrength: 0.55, rimPower: 2.4 }), this.uLava, this.uLTime, { freq: 1.35, width: 0.06, fine: false });
    // plain dark basalt for the brows, fists and pebbles so the glowing seams stay special
    const basaltM = this.mat({ color: 0x3a2c27, roughness: 0.92, metalness: 0.03, rim: d.color, rimStrength: 0.45, rimPower: 2.4 });
    this.rockM = rockM;
    const B = this.body;

    // body
    this.cy = R * 0.92;
    const body = this.add(new THREE.Mesh(rockGeometry({ detail: 5, seed: 11, seamW: 0.022, seamDepth: 0.05, amp: 0.17, squashY: 0.9, face: { dir: new THREE.Vector3(0, 0.15, 1).normalize(), r: 0.93 } }), rockM));
    body.scale.setScalar(R); body.position.y = this.cy; body.receiveShadow = true;
    // inner glow (seen through seams under bloom) + back-lit core sprite
    const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0xff7a20).multiplyScalar(0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.scale.setScalar(R * 2.8); core.position.y = this.cy; B.add(core); this.coreGlow = core;

    // eye sockets + heavy brow ridge
    const socketM = this.mat({ color: 0x120604, roughness: 0.9, emissive: 0xff4a00, emissiveIntensity: 0.06, rim: 0x000000, rimStrength: 0 });
    for (const s of [-1, 1]) {
      const so = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), socketM);
      so.scale.set(0.18, 0.12, 0.08); so.position.set(s * 0.27, this.cy + 0.11, R * 0.85); so.rotation.y = s * 0.18; B.add(so);
    }
    const browM = this.mat({ color: 0x2a1d17, roughness: 0.85, metalness: 0.05, rim: d.color, rimStrength: 0.35 });
    const ridgeM = this.mat({ color: 0x4a362a, roughness: 0.8, metalness: 0.04, emissive: 0xff5a10, emissiveIntensity: 0.04, rim: 0xff7a2a, rimStrength: 1.5, rimPower: 1.8, flat: true }); // lighter, lava-rimmed so the scowl reads
    const ridgeGeo = rockGeometry({ detail: 1, seed: 4, amp: 0.2, seamW: 0.03, squashY: 1 }); // low detail + flat shading = chiselled stone, not a smooth log
    this.ridge = new THREE.Group(); this.ridge.position.set(0, this.cy + 0.25, R * 0.8); this.ridge.rotation.x = -0.4; B.add(this.ridge);
    for (const s of [-1, 1]) { // two craggy brows that meet in a stubborn frown
      const b = new THREE.Mesh(ridgeGeo, ridgeM); b.castShadow = true;
      b.scale.set(0.27, 0.13, 0.17); b.position.set(s * 0.2, 0.0, 0.14); b.rotation.set(0.15, s * 0.3, s * 0.34); this.ridge.add(b); // inner ends DOWN = scowl
    }

    this.makeFace({ y: this.cy + 0.12, z: R * 0.93, size: 0.11, spacing: 0.27, style: 'glow', eyeColor: 0xff6a10, eyeGlow: 1.7, curve: 0.18, tall: 0.78, pupils: true, pupilGlow: 0xfff0b0, pupilGlowI: 2.6, pupilSize: 0.72, shine: false, lookRange: 0.22, brows: false,
      lidMat: browM, lidTilt: 0.42, lidDrop: -0.32, restBrow: 0.2, restMouth: 'grit',
      mouthY: -0.3, mouthW: 0.19, mouthZ: 0.05, mouthThick: 0.36, mouthColor: 0x140400, mouthGlow: 0xff7a1a, browMat: browM });

    // obsidian spikes erupting from the shoulders and back: volcanic glass, glossy black with a lava rim
    const obsM = this.mat({ physical: true, color: 0x0b0710, roughness: 0.12, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, rim: 0xff6a1a, rimStrength: 1.1, rimPower: 2.2 });
    const spikeGeo = new THREE.ConeGeometry(1, 1, 6, 1); spikeGeo.translate(0, 0.5, 0);
    const up = new THREE.Vector3(0, 1, 0);
    [[0.55, 0.62, -0.3, 0.42, 0.1], [-0.55, 0.62, -0.3, 0.42, 0.1], [0.3, 0.8, -0.5, 0.52, 0.11], [-0.3, 0.8, -0.5, 0.52, 0.11], [0, 0.72, -0.7, 0.6, 0.12],
     [0.72, 0.35, -0.45, 0.32, 0.085], [-0.72, 0.35, -0.45, 0.32, 0.085], [0.15, 0.45, -0.88, 0.4, 0.09], [-0.18, 0.3, -0.92, 0.34, 0.08]].forEach(([x, y, z, len, w], i) => {
      const dir = new THREE.Vector3(x, y, z).normalize();
      const sp = new THREE.Mesh(spikeGeo, obsM); sp.castShadow = true;
      sp.quaternion.setFromUnitVectors(up, dir.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize());
      sp.scale.set(w, len, w * 0.8); sp.position.copy(dir).multiplyScalar(R * 0.86); sp.position.y += this.cy; B.add(sp);
      if (i < 5) { // a smaller shard beside the big ones = a crystal cluster, not a lone cone
        const s2 = new THREE.Mesh(spikeGeo, obsM); s2.quaternion.copy(sp.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, (i % 2 ? 1 : -1) * 0.5)));
        s2.scale.set(w * 0.6, len * 0.55, w * 0.5); s2.position.copy(sp.position); B.add(s2);
      }
    });

    // floating fists (children of body so they lean with it)
    this.fists = [];
    const fistGeo = rockGeometry({ detail: 3, seed: 21, amp: 0.28, seamW: 0.035, squashY: 0.85, freq: 2.2 });
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); B.add(g);
      const f = new THREE.Mesh(fistGeo, basaltM); f.scale.setScalar(0.34); f.castShadow = true; g.add(f);
      // knuckle ridge
      for (let k = 0; k < 3; k++) {
        const kn = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), browM); kn.position.set((k - 1) * 0.13, 0.12, 0.25); g.add(kn);
      }
      // iron shackle with rivets and a broken chain: he fought his way out of something
      const iron = this.ironM || (this.ironM = this.mat({ color: 0x3b3a40, roughness: 0.42, metalness: 0.92, rim: 0xff7a2a, rimStrength: 0.35, side: THREE.DoubleSide }));
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 20, 1, true), iron); cuff.rotation.x = Math.PI / 2; cuff.position.z = -0.2; g.add(cuff);
      for (const e of [-0.08, 0.08]) { const lip = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 24), iron); lip.position.z = -0.2 + e; g.add(lip); }
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + 0.3, rv = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), iron); rv.position.set(Math.cos(a) * 0.31, Math.sin(a) * 0.31, -0.2); g.add(rv); }
      const linkGeo = new THREE.TorusGeometry(0.06, 0.018, 6, 14);
      for (let k = 0; k < 3; k++) { const l = new THREE.Mesh(linkGeo, iron); l.scale.y = 1.45; l.position.set(s * 0.05, -0.33 - k * 0.13, -0.22); l.rotation.y = k % 2 ? Math.PI / 2 : 0; l.castShadow = true; g.add(l); }
      this.fists.push({ g, s, px: new Spring(0, 160, 10), py: new Spring(0, 120, 8), pz: new Spring(0, 220, 11), phase: s * 1.3 });
    }

    // orbiting pebbles (on root so they don't lean)
    this.pebbles = [];
    const pebGeo = rockGeometry({ detail: 1, seed: 33, amp: 0.35, seamW: 0.12, freq: 2.5 });
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(pebGeo, basaltM); p.scale.setScalar(0.07 + (i % 2) * 0.04); p.castShadow = true; this.root.add(p);
      this.pebbles.push({ m: p, a: i * TAU / 4, sp: 0.9 + i * 0.17, r: R * 1.45 + (i % 2) * 0.25, tilt: 0.3 + i * 0.12, spin: new THREE.Vector3(Math.random(), Math.random(), Math.random()) });
    }
    this.lavaKick = 0;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') { for (const f of this.fists) f.pz.kick(18 + (d.c || 0) * 14); this.lavaKick = 1.4; }
    else if (type === 'hit') { for (const f of this.fists) { f.px.kick(f.s * 10); f.py.kick(8); } }
    else if (type === 'dash') { for (const f of this.fists) f.pz.kick(-10); }
    else if (type === 'bedrock') { this.lavaKick = 2.5; }
  }

  updateExtra(dt, s, ctx) {
    const R = this.R, t = this.t;
    this.lavaKick = Math.max(0, this.lavaKick - dt * 2.5);
    const breath = 0.75 + 0.25 * Math.sin(t * 2.2) + (s.charging ? s.charge * 1.4 : 0) + this.lavaKick + (s.bedrock ? 0.2 : 0);
    this.uLava.value = breath; this.uLTime.value = this.t;
    this.coreGlow.material.opacity = clamp(0.35 + breath * 0.25, 0, 1);

    // fists: hover beside the body, sway with motion, wind back while charging, punch on pulse
    for (const f of this.fists) {
      const charge = s.charging ? s.charge : 0;
      f.px.target = f.s * (R * 1.2 + charge * 0.15) - this.accelL.x * 0.004;
      f.py.target = this.cy - 0.15 + Math.sin(t * 2.6 + f.phase) * 0.07 + charge * 0.35;
      f.pz.target = 0.25 - charge * 0.45 - this.accelL.y * 0.003;
      if (s.celebrate) { f.py.target = this.cy + 0.6 + Math.sin(t * 9 + f.phase * 2) * 0.45; f.pz.target = 0.35; }
      if (s.state === 'falling') { f.py.target = this.cy + 0.9; f.px.target = f.s * R * 1.6; }
      f.g.position.set(f.px.update(dt), f.py.update(dt), f.pz.update(dt));
      f.g.rotation.set(-0.3 + charge * 0.4, f.s * 0.2, f.s * (0.3 + Math.sin(t * 2 + f.phase) * 0.08));
    }

    // pebbles
    for (const p of this.pebbles) {
      p.a += dt * p.sp * (s.charging ? 1 + s.charge * 3 : 1);
      const x = Math.cos(p.a) * p.r, z = Math.sin(p.a) * p.r, y = this.cy + Math.sin(p.a) * p.tilt * p.r * 0.5 + 0.2;
      p.m.position.set(x, y + this.body.position.y, z);
      p.m.rotation.x += dt * p.spin.x * 3; p.m.rotation.y += dt * p.spin.y * 3;
      p.m.visible = s.state !== 'falling';
    }

    // ember particles from seams
    const fx = ctx.fx;
    if (fx && Math.random() < (s.charging ? 0.6 : 0.12)) {
      const a = Math.random() * TAU;
      fx.p(s.x + Math.cos(a) * R * 0.8, s.y + this.cy + (Math.random() - 0.3) * R, s.z + Math.sin(a) * R * 0.8, Math.cos(a) * 0.3, 1.2 + Math.random(), Math.sin(a) * 0.3, 0xff7a20, 0.06, 0.9, { drag: 1.5, bright: 2.5, sizeEnd: 0 });
    }
  }

  dance(dt, t) {
    this.body.position.y += Math.abs(Math.sin(t * 4.5)) * 0.25;
    this.body.rotation.z += Math.sin(t * 4.5) * 0.12;
  }
}
