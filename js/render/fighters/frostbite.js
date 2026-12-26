// FROSTBITE — comet yeti: a shaggy snowball of frosty fur with a crest of glowing ice crystals,
// a dark-blue face, stubby arms with crystal knuckles, tusks, and drifting snowflakes.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FighterView } from './base.js';
import { Beads } from './parts.js';
import { glowMat, softTexture } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const ZERO = new THREE.Vector3(), _p = new THREE.Vector3();

// fur: an icosphere pushed out into soft clumps, longer on the back and sides
function furGeometry(r, seed = 1) {
  const ico = new THREE.IcosahedronGeometry(r, 5); ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const g = mergeVertices(ico), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const clump = Math.sin(v.x * 9.1 + seed) * Math.sin(v.y * 8.3 + seed * 2) * Math.sin(v.z * 7.7 + seed * 3);
    const tuft = Math.pow(Math.max(0, clump), 2) * 0.24 + Math.abs(Math.sin(v.x * 23 + v.z * 19 + v.y * 17)) * 0.025;
    const back = 1 + Math.max(0, -v.z) * 0.08 - Math.max(0, v.z) * 0.06; // flatter where the face goes
    const k = r * (1 + tuft) * back * (v.y < -0.55 ? 0.9 + (v.y + 1) * 0.2 : 1);
    p.setXYZ(i, v.x * k, v.y * k * 0.94, v.z * k);
  }
  g.computeVertexNormals(); return g;
}

function crystalGeometry() { // hexagonal ice crystal: prism with a pointed tip
  const g = new THREE.CylinderGeometry(0.5, 0.62, 1, 6, 1); g.translate(0, 0.5, 0);
  const tip = new THREE.ConeGeometry(0.5, 0.7, 6); tip.translate(0, 1.35, 0);
  const merged = new THREE.BufferGeometry();
  const a = g.toNonIndexed(), b = tip.toNonIndexed();
  const pos = new Float32Array(a.attributes.position.count * 3 + b.attributes.position.count * 3);
  pos.set(a.attributes.position.array, 0); pos.set(b.attributes.position.array, a.attributes.position.array.length);
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3)); merged.computeVertexNormals();
  return merged;
}

export class FrostbiteView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.04;
    const cy = 0.8; this.cy = cy;
    const fur = this.mat({ physical: true, color: 0xa6d4ff, roughness: 0.85, metalness: 0, sheen: 0.45, sheenColor: 0x9fd8ff, emissive: 0x2a6aa8, emissiveIntensity: 0.12, clearcoat: 0, rim: d.color, rimStrength: 1.1, rimPower: 2.2 });
    const furShade = this.mat({ physical: true, color: 0x6fa8e0, roughness: 0.9, sheen: 0.4, sheenColor: 0x7fc0ff, emissive: 0x1a4a7a, emissiveIntensity: 0.1, clearcoat: 0, rim: d.color, rimStrength: 0.8, rimPower: 2.4 });
    const skin = this.mat({ color: 0x1b3a66, roughness: 0.45, metalness: 0.1, rim: d.glow, rimStrength: 0.8, rimPower: 2.8 });
    const ice = this.mat({ physical: true, color: 0x9fe0ff, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, emissive: 0x3aa8ff, emissiveIntensity: 0.55, rim: 0xffffff, rimStrength: 1.8, rimPower: 1.8, transparent: true, opacity: 0.92, iridescence: 0.6 });
    this.iceM = ice;

    // body: big fluffy snowball
    const body = this.add(new THREE.Mesh(furGeometry(0.74, 1.3), fur)); body.position.y = cy;
    // lighter belly fluff + darker underside fur
    const belly = this.add(new THREE.Mesh(furGeometry(0.46, 4.1), fur)); belly.position.set(0, cy - 0.22, 0.42); belly.scale.set(1, 0.85, 0.5);
    const under = this.add(new THREE.Mesh(furGeometry(0.6, 2.7), furShade)); under.position.set(0, cy - 0.34, -0.05); under.scale.set(1.05, 0.55, 1);

    // dark-blue face patch (a soft mask), slightly recessed into the fur
    const mask = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.42, 40, 28), skin)); mask.position.set(0, cy + 0.06, 0.5); mask.scale.set(1.12, 0.82, 0.5);
    // shaggy fringe over the brow: a row of fur tufts
    for (let i = 0; i < 7; i++) {
      const t = (i / 6 - 0.5) * 2, tuft = this.add(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 7), fur));
      tuft.position.set(t * 0.36, cy + 0.42 - Math.abs(t) * 0.07, 0.56 - Math.abs(t) * 0.12); tuft.rotation.set(2.5, 0, t * 0.5);
    }
    // glowing ice-blue eyes under a heavy fur brow = a grumpy glare
    this.makeFace({ y: cy + 0.12, z: 0.66, size: 0.11, spacing: 0.19, style: 'classic', eyeColor: 0xf2fbff, eyeGlow: 0.35, curve: 0.3, tall: 1.0, pupils: true, pupilColor: 0x02101f, pupilSize: 0.6, iris: 0x2ab4ff, irisGlow: 1.2, lidLine: new THREE.MeshBasicMaterial({ color: 0x0a1a33 }),
      mouthY: -0.24, mouthW: 0.12, mouthThick: 0.3, mouthColor: 0x061428, brows: false, lidMat: fur, lidTilt: 0.55, lidDrop: -0.32, restBrow: 0.5, restMouth: 'smirk', fang: 0xf4fbff });
    // two little tusks curving up from the jaw
    const tuskM = this.mat({ physical: true, color: 0xf6fbff, roughness: 0.2, clearcoat: 1, rim: 0xbfe6ff, rimStrength: 0.6 });
    for (const s of [-1, 1]) {
      const tusk = this.add(new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 10), tuskM));
      tusk.position.set(s * 0.15, cy - 0.12, 0.66); tusk.rotation.set(0.25, 0, -s * 0.35);
    }
    // frosty nose
    const nose = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), this.mat({ physical: true, color: 0x0e2240, roughness: 0.2, clearcoat: 1, rim: d.glow, rimStrength: 1 })));
    nose.position.set(0, cy - 0.02, 0.71); nose.scale.set(1.3, 0.85, 0.9);

    // crest of glowing ice crystals along the head and back (the comet's frozen tail)
    const cg = crystalGeometry();
    this.crystals = [];
    const crest = [[0, 1.16, -0.02, 0.15, 0.42, -0.35, 0], [0.2, 1.08, -0.12, 0.11, 0.32, -0.5, -0.45], [-0.2, 1.08, -0.12, 0.11, 0.32, -0.5, 0.45],
      [0, 1.02, -0.38, 0.13, 0.38, -1.0, 0], [0.26, 0.9, -0.45, 0.09, 0.26, -1.1, -0.6], [-0.26, 0.9, -0.45, 0.09, 0.26, -1.1, 0.6],
      [0, 0.74, -0.68, 0.11, 0.3, -1.45, 0], [0.4, 1.0, 0.06, 0.07, 0.2, -0.2, -0.9], [-0.4, 1.0, 0.06, 0.07, 0.2, -0.2, 0.9]];
    for (const [x, y, z, w, h, rx, rz] of crest) {
      const m = new THREE.Mesh(cg, ice); m.scale.set(w, h, w); m.position.set(x, y + cy - 0.8, z); m.rotation.set(rx, 0, rz); m.castShadow = true; B.add(m);
      const core = new THREE.Mesh(cg, glowMat(0x7fd4ff, 2.2)); core.scale.setScalar(0.45); m.add(core);
      this.crystals.push(m);
    }

    // stubby furry arms with ice-crystal knuckles
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.66, cy - 0.02, 0.06); B.add(sh);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.26, 6, 14), fur); arm.position.y = -0.2; arm.castShadow = true; sh.add(arm);
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), skin); fist.position.y = -0.42; fist.scale.set(1, 0.9, 1.05); fist.castShadow = true; sh.add(fist);
      for (let k = 0; k < 3; k++) { const kn = new THREE.Mesh(cg, ice); kn.scale.set(0.035, 0.08, 0.035); kn.position.set((k - 1) * 0.07, -0.42, 0.15); kn.rotation.x = 1.2; sh.add(kn); }
      sh.rotation.z = s * 0.35;
      this.arms.push({ g: sh, s, sw: new Spring(0, 110, 8) });
    }
    // big flat feet
    for (const s of [-1, 1]) {
      const foot = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), skin)); foot.position.set(s * 0.3, 0.1, 0.12); foot.scale.set(1.1, 0.5, 1.4);
      for (let k = 0; k < 3; k++) { const toe = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), tuskM); toe.position.set(s * 0.3 + (k - 1) * 0.09, 0.1, 0.38); B.add(toe); }
    }

    // swirl of snowflakes around the body
    this.flakes = new Beads(B, 22, 0xd8f4ff, 2.2, { seg: 8, order: 5 });
    this.fl = Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * TAU, r: 0.95 + (i % 4) * 0.12, y: 0.25 + (i % 5) * 0.28, sp: 0.6 + (i % 3) * 0.3 }));
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0x7fd4ff).multiplyScalar(0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4 }));
    this.halo.scale.setScalar(3.2); this.halo.position.y = cy; B.add(this.halo);
    this.puffT = 1;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') { for (const a of this.arms) a.sw.kick(-10 - (d.c || 0) * 8); this.crystalFlash = 1; }
    if (type === 'hit') for (const a of this.arms) a.sw.kick(6);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, sp = Math.hypot(s.vx, s.vz), ch = s.charging ? s.charge : 0;
    for (const a of this.arms) {
      a.sw.target = Math.sin(t * (4 + sp * 1.2) + (a.s > 0 ? 0 : Math.PI)) * Math.min(0.7, sp * 0.1) - ch * 0.9 + (s.celebrate ? Math.sin(t * 10) * 0.9 - 1.2 : 0);
      a.g.rotation.x = a.sw.update(dt); a.g.rotation.z = a.s * (0.35 + ch * 0.4 + (s.celebrate ? 0.6 : 0));
    }
    this.crystalFlash = Math.max(0, (this.crystalFlash || 0) - dt * 3);
    this.iceM.emissiveIntensity = 0.5 + ch * 1.2 + this.crystalFlash * 1.5 + 0.12 * Math.sin(t * 3);
    this.crystals.forEach((c, i) => { c.scale.y = c.userData.h ?? (c.userData.h = c.scale.y); c.scale.y = c.userData.h * (1 + ch * 0.18 + 0.03 * Math.sin(t * 4 + i)); });
    this.flakes.begin(); const o = ZERO;
    for (const f of this.fl) {
      f.a += dt * f.sp * (1 + ch * 3);
      const p = _p.set(Math.cos(f.a) * f.r, f.y + Math.sin(t * 2 + f.a * 3) * 0.08, Math.sin(f.a) * f.r);
      this.flakes.put(p, o, 0.022 + 0.01 * Math.sin(t * 5 + f.a * 7), 0.6 + 0.4 * Math.sin(t * 3 + f.a));
    }
    this.flakes.end();
    this.halo.material.opacity = 0.35 + ch * 0.4;
    // frosty breath puffs now and then
    const fx = ctx.fx;
    if (fx && s.state === 'alive' && (this.puffT -= dt) <= 0) {
      this.puffT = 1.2 + Math.random() * 1.5;
      const fxd = Math.cos(s.face), fzd = Math.sin(s.face);
      for (let i = 0; i < 6; i++) fx.p(s.x + fxd * 0.75, s.y + this.cy - 0.1, s.z + fzd * 0.75, fxd * (1 + Math.random()), 0.2 + Math.random() * 0.3, fzd * (1 + Math.random()), 0xdff6ff, 0.18 + Math.random() * 0.12, 0.6, { bright: 0.8, drag: 2.5, grav: -0.3, alpha: 0.5, sizeEnd: 0.5 });
    }
    if (fx && sp > 3 && Math.random() < dt * 20) fx.p(s.x - s.vx * 0.08, s.y + 0.5 + Math.random() * 0.6, s.z - s.vz * 0.08, -s.vx * 0.1, 0.2, -s.vz * 0.1, 0xbfeaff, 0.12, 0.5, { bright: 2, drag: 2, grav: 0.5 });
  }

  dance(dt, t) { // big stompy yeti dance
    this.body.position.y += Math.abs(Math.sin(t * 5)) * 0.32;
    this.body.rotation.z += Math.sin(t * 5) * 0.18;
  }
}
