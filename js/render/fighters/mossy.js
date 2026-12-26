// MOSSY — moon moss: a fuzzy mound of glowing moss on a grey moon-rock base, with
// bioluminescent mushrooms, leaf sprouts, a lichen-speckled face and drifting spores.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FighterView } from './base.js';
import { glowMat, softTexture } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

function mossGeometry(r, seed) { // rounded mound, flat underneath, fuzzy lumpy surface
  const ico = new THREE.IcosahedronGeometry(r, 5); ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const g = mergeVertices(ico), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const lump = 1 + 0.09 * Math.sin(n.x * 6 + seed) * Math.sin(n.y * 5 + seed) * Math.sin(n.z * 7 + seed) + 0.035 * Math.sin(n.x * 31 + n.y * 27 + n.z * 23);
    p.setXYZ(i, v.x * lump * 1.06, Math.max(v.y * lump * 0.86, -r * 0.45), v.z * lump * 1.02);
  }
  g.computeVertexNormals(); return g;
}

export class MossyView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.02;
    const cy = 0.66; this.cy = cy;
    const moss = this.mat({ physical: true, color: 0x6fae24, roughness: 0.95, sheen: 1, sheenColor: 0xd4ff8a, clearcoat: 0, rim: d.glow, rimStrength: 1.0, rimPower: 2.2 });
    const mossDark = this.mat({ physical: true, color: 0x3d6d18, roughness: 0.95, sheen: 0.8, sheenColor: 0x9be22e, clearcoat: 0, rim: d.color, rimStrength: 0.6 });
    const rock = this.mat({ color: 0x8b8d96, roughness: 0.9, metalness: 0.05, rim: 0xb8c0d0, rimStrength: 0.4, flat: true });

    // moon-rock base peeking out under the moss
    const base = this.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 1), rock)); base.position.y = 0.3; base.scale.set(1.15, 0.55, 1.1);
    for (let k = 0; k < 5; k++) { const a = k * 1.3 + 0.4, cr = new THREE.Mesh(new THREE.CircleGeometry(0.06 + (k % 2) * 0.03, 12), this.mat({ color: 0x5a5c66, roughness: 1 })); cr.position.set(Math.cos(a) * 0.66, 0.24, Math.sin(a) * 0.66); cr.lookAt(cr.position.x * 3, 0.24, cr.position.z * 3); B.add(cr); }
    // the moss mound
    const body = this.add(new THREE.Mesh(mossGeometry(0.72, 1.7), moss)); body.position.y = cy;
    // darker moss clumps for depth
    for (const [x, y, z, s] of [[-0.42, 0.95, -0.3, 0.3], [0.45, 0.88, -0.25, 0.26], [0.05, 1.12, -0.42, 0.28], [-0.5, 0.6, 0.25, 0.2], [0.55, 0.55, 0.2, 0.18]]) {
      const c = this.add(new THREE.Mesh(mossGeometry(s, x * 10), mossDark)); c.position.set(x, y, z);
    }
    // glowing lichen speckles
    const lichM = glowMat(0xd4ff6a, 1.6);
    for (let k = 0; k < 14; k++) {
      const a = k * 2.399, yy = 0.15 + (k % 5) * 0.13, rr = Math.sqrt(1 - yy * yy) * 0.74;
      if (Math.sin(a) > 0.55 && yy > 0.25 && yy < 0.6) continue; // keep the face clear
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.022 + (k % 3) * 0.01, 8, 6), lichM); sp.position.set(Math.cos(a) * rr, cy + yy * 0.72, Math.sin(a) * rr); B.add(sp);
    }

    // face: dark round eyes with glowing lime pupils under heavy mossy brows
    this.makeFace({ y: cy + 0.14, z: 0.66, size: 0.13, spacing: 0.22, style: 'classic', eyeColor: 0xf6ffe8, eyeGlow: 0.3, curve: 0.3, tall: 1.1, pupils: true, pupilColor: 0x081004, pupilSize: 0.6, iris: 0x8ee02a, irisGlow: 1.0, lidLine: new THREE.MeshBasicMaterial({ color: 0x1a3008 }), mouthW: 0.15,
      mouthY: -0.24, mouthThick: 0.32, mouthColor: 0x14260a, brows: false, lidMat: moss, lidTilt: 0.5, lidDrop: -0.36, restBrow: 0.5, restMouth: 'smirk', fang: 0xf2ffe0 });
    // rosy lichen cheeks
    for (const s of [-1, 1]) { const ch = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc8ff6a).multiplyScalar(0.8), transparent: true, opacity: 0.55, depthWrite: false })); ch.position.set(s * 0.34, cy - 0.02, 0.69); ch.rotation.y = s * 0.45; B.add(ch); }

    // bioluminescent mushrooms on top
    this.shrooms = [];
    const stemM = this.mat({ color: 0xf2f0e0, roughness: 0.6, rim: 0xd4ff8a, rimStrength: 0.6 });
    const capGeo = new THREE.SphereGeometry(1, 24, 12, 0, TAU, 0, Math.PI * 0.5);
    for (const [x, z, h, r, col, tilt] of [[0.18, -0.12, 0.34, 0.2, 0x4dffd2, -0.2], [-0.24, 0.02, 0.24, 0.14, 0xc8ff4a, 0.35], [0.0, -0.4, 0.2, 0.12, 0x7fe0ff, -0.5]]) {
      const g = new THREE.Group(); g.position.set(x, cy + 0.55, z); g.rotation.set(tilt * 0.5, 0, tilt); B.add(g);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, h, 10), stemM); stem.position.y = h / 2; stem.castShadow = true; g.add(stem);
      const capM = this.mat({ physical: true, color: col, roughness: 0.3, clearcoat: 1, emissive: col, emissiveIntensity: 0.3, rim: 0xffffff, rimStrength: 0.8 });
      const cap = new THREE.Mesh(capGeo, capM); cap.scale.set(r, r * 0.7, r); cap.position.y = h; cap.castShadow = true; g.add(cap);
      for (let k = 0; k < 5; k++) { const a = k * 1.25, dot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.13, 8, 6), glowMat(0xffffff, 2)); dot.position.set(Math.cos(a) * r * 0.6, h + r * 0.5, Math.sin(a) * r * 0.6); g.add(dot); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(col).multiplyScalar(0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
      glow.scale.setScalar(r * 4); glow.position.y = h; g.add(glow);
      this.shrooms.push({ g, capM, glow, base: tilt, sp: new Spring(0, 90, 6) });
    }
    // two little leaf sprouts like antennae
    const leafM = this.mat({ color: 0x9be22e, roughness: 0.5, side: THREE.DoubleSide, emissive: 0x3a7a10, emissiveIntensity: 0.3, rim: 0xd4ff8a, rimStrength: 0.8 });
    this.leaves = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * 0.38, cy + 0.42, 0.25); g.rotation.z = -s * 0.5; B.add(g);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.24, 6), leafM); stem.position.y = 0.12; g.add(stem);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), leafM); leaf.scale.set(0.5, 1, 0.12); leaf.position.y = 0.3; leaf.rotation.z = -s * 0.4; g.add(leaf);
      this.leaves.push({ g, s, sp: new Spring(0, 80, 5) });
    }
    // stubby root feet
    for (const s of [-1, 1]) { const f = this.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.16, 4, 10), mossDark)); f.position.set(s * 0.32, 0.1, 0.38); f.rotation.x = Math.PI / 2; }
    this.sporeT = 0;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') { for (const m of this.shrooms) m.sp.kick(8 + (d.c || 0) * 6); for (const l of this.leaves) l.sp.kick(8); }
    if (type === 'hit') for (const m of this.shrooms) m.sp.kick(-10);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, ch = s.charging ? s.charge : 0;
    for (const [i, m] of this.shrooms.entries()) {
      m.sp.target = -this.accelL.x * 0.004 + (s.celebrate ? Math.sin(t * 10 + i) * 0.5 : 0);
      m.g.rotation.z = m.base + m.sp.update(dt) * 0.08;
      m.capM.emissiveIntensity = 0.25 + ch * 1.1 + 0.15 * Math.sin(t * 2 + i * 2);
      m.glow.material.opacity = 0.4 + ch * 0.5;
    }
    for (const l of this.leaves) { l.sp.target = -this.accelL.y * 0.006; l.g.rotation.x = clamp(l.sp.update(dt) * 0.1, -0.8, 0.8) + Math.sin(t * 2.5 + l.s) * 0.08; }
    // spores drift up off the moss
    const fx = ctx.fx;
    if (fx && s.state === 'alive' && (this.sporeT -= dt) <= 0) {
      this.sporeT = 0.12 - ch * 0.08;
      const a = Math.random() * TAU, r = 0.3 + Math.random() * 0.4;
      fx.p(s.x + Math.cos(a) * r, s.y + this.cy + 0.5, s.z + Math.sin(a) * r, (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, Math.random() < 0.4 ? 0x7ff0d0 : 0xc8ff4a, 0.06 + Math.random() * 0.05, 1.3, { bright: 2.2, drag: 0.8, grav: -0.1 });
    }
  }

  dance(dt, t) { // squishy jelly bounce
    const b = Math.abs(Math.sin(t * 6)); this.body.position.y += b * 0.28; this.body.scale.set(1 + (1 - b) * 0.12, 1 - (1 - b) * 0.1, 1 + (1 - b) * 0.12);
  }
}
