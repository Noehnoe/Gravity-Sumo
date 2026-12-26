// FLARE — solar jellyfish: translucent iridescent bell that pulses as it swims,
// a glowing sun-heart inside, light-organ beads on the frilled rim, verlet tendrils.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { Chain, Beads, Tube } from './parts.js';
import { softTexture, stdMat } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

const _a = new THREE.Vector3(), _g = new THREE.Vector3();
const N_TEN = 9, N_SEG = 9;

// Bell profile (radius, height): a soft-peaked crown, ogive shoulders, a slight waist, then a flared skirt.
const PROFILE = new THREE.SplineCurve([
  [0.0, 0.84], [0.12, 0.825], [0.26, 0.78], [0.4, 0.69], [0.52, 0.57], [0.61, 0.44], [0.665, 0.31], [0.685, 0.2],
  [0.7, 0.12], [0.75, 0.05], [0.84, -0.01], [0.92, -0.05], [0.89, -0.08],
].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48);
// radius of the bell surface at height y (upper surface, before ribs/scallops)
export function bellR(y) {
  for (let i = 1; i < PROFILE.length; i++) { const a = PROFILE[i - 1], b = PROFILE[i]; if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) return a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); }
  return PROFILE[PROFILE.length - 1].x;
}
function bellGeometry() {
  const pts = PROFILE.map((v) => new THREE.Vector2(Math.max(0.001, v.x), v.y));
  const g = new THREE.LatheGeometry(pts, 96);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    // 8 raised ribs over the dome (glowing canals run in the grooves between them)
    const ribU = clamp((y - 0.12) / 0.25, 0, 1) * clamp((0.8 - y) / 0.2, 0, 1);
    let k = 1 + 0.045 * Math.pow(0.5 + 0.5 * Math.cos(a * 8), 3) * ribU;
    // deep pointed scallops on the skirt, one lobe per tendril
    const w = clamp((0.08 - y) / 0.16, 0, 1);
    // skirt points line up with the tendrils
    if (w > 0) { const lobe = 0.5 + 0.5 * Math.cos((a - Math.PI / 2) * N_TEN - Math.PI); k *= 1 + 0.07 * lobe * w; y -= 0.075 * w * Math.pow(lobe, 3); }
    p.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export class FlareView extends FighterView {
  build() {
    const d = this.def;
    this.R = 0.9; this.hover = 0.55;
    const B = this.body;
    this.bell = new THREE.Group(); this.bell.position.y = 0.42; B.add(this.bell);
    const geo = bellGeometry();
    const skin = this.mat({ physical: true, color: 0xff86c8, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.9, sheen: 1, sheenColor: 0xffc0e8, emissive: d.color, emissiveIntensity: 0.28, rim: 0xffb0e0, rimStrength: 1.6, rimPower: 2, transparent: true, opacity: 0.8 });
    const outer = new THREE.Mesh(geo, skin); outer.castShadow = true; outer.renderOrder = 6; this.bell.add(outer);
    const innerM = this.mat({ color: 0x4a0838, roughness: 0.5, emissive: d.color, emissiveIntensity: 0.15, side: THREE.BackSide, rim: d.color, rimStrength: 0.6 });
    const inner = new THREE.Mesh(geo, innerM); inner.scale.setScalar(0.95); this.bell.add(inner);
    // sun-heart
    this.heartM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.4, 0.6) });
    const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 3), this.heartM); heart.position.y = 0.22; this.bell.add(heart); this.heart = heart;
    this.heartGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(1.6, 0.6, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.heartGlow.scale.setScalar(2.2); this.heartGlow.position.y = 0.25; this.bell.add(this.heartGlow);
    // radial canals
    const canalM = new THREE.MeshBasicMaterial({ color: new THREE.Color(d.color).multiplyScalar(1.8), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) / 8 * TAU; const pts = [];
      for (let i = 0; i <= 12; i++) { const y = 0.78 - i / 12 * 0.74, rr = bellR(y) * 1.006 + 0.004; pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)); }
      const c = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012, 5), canalM); this.bell.add(c);
    }
    // rim light organs
    this.rimBeads = [];
    const beadM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.7) });
    this.anchors = [];
    for (let k = 0; k < N_TEN; k++) {
      const a = (k / N_TEN) * TAU + Math.PI / 2 + Math.PI / N_TEN;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), beadM); b.position.set(Math.cos(a) * 0.92, -0.06, Math.sin(a) * 0.92); this.bell.add(b); this.rimBeads.push(b);
      const an = new THREE.Object3D(); an.position.set(Math.cos(a) * 0.66, -0.06, Math.sin(a) * 0.66); this.bell.add(an); this.anchors.push(an);
    }
    // face on the bell's front slope (bell front faces +Z)
    const lidM = this.mat({ physical: true, color: 0xc2287e, roughness: 0.25, clearcoat: 1, emissive: d.color, emissiveIntensity: 0.25, rim: 0xffb0e0, rimStrength: 0.9 });
    const inkM = stdMat({ color: 0x2a0322, roughness: 0.35 });
    const fy = 0.36, slope = (bellR(fy + 0.03) - bellR(fy - 0.03)) / 0.06;
    this.makeFace({ y: 0.42 + fy, z: bellR(fy) + 0.012, tilt: -Math.atan(-slope), size: 0.13, spacing: 0.24, curve: 0.4, tall: 1.3, eyeGlow: 0.4, pupilColor: 0x1a0216, iris: 0xff3aa8, irisGlow: 0.9, pupilSize: 0.66, mouthY: -0.2, mouthW: 0.08, mouthColor: 0x3a0530,
      lidMat: lidM, lidLine: inkM, lidTilt: 0.75, lidDrop: -0.22, restBrow: 0.42, restOpen: 0.95, restMouth: 'smirk', fang: 0xffe0f2,
      browThick: 1.4, browLen: 1.05, browY: 1.45, browMat: inkM });
    // venom stinger barbs ringing the bell rim, pointing out and down
    const barbM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.9, 1.6) });
    const barbGeo = new THREE.ConeGeometry(0.028, 0.16, 6); barbGeo.translate(0, 0.08, 0);
    const upv = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < N_TEN * 2; k++) {
      const a = (k / (N_TEN * 2)) * TAU + Math.PI / 2;
      const b = new THREE.Mesh(barbGeo, barbM); b.position.set(Math.cos(a) * 0.9, -0.085, Math.sin(a) * 0.9);
      b.quaternion.setFromUnitVectors(upv, new THREE.Vector3(Math.cos(a), -0.9, Math.sin(a)).normalize()); b.scale.setScalar(k % 2 ? 0.7 : 1); this.bell.add(b);
    }
    // bioluminescent spot pattern across the bell (rings of glowing dots, kept off the face)
    const spotM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.4, 0.6), transparent: true, opacity: 0.9, depthWrite: false });
    const spotGeo = new THREE.CircleGeometry(1, 10);
    [[0.74, 12, 0.022], [0.6, 16, 0.018], [0.46, 20, 0.015], [0.22, 26, 0.012]].forEach(([y, n, rr], ri) => {
      const rad = bellR(y) + 0.006;
      for (let k = 0; k < n; k++) {
        const a = (k + 0.5 + ri * 0.5) / n * TAU, x = Math.cos(a), z = Math.sin(a);
        if (z > 0.55 && y < 0.7 && y > 0.12) continue; // keep the face clear
        const m = new THREE.Mesh(spotGeo, spotM); m.scale.setScalar(rr * (k % 3 ? 1 : 1.5));
        m.position.set(x * rad, y, z * rad); m.lookAt(x * rad * 2, y + rad * 0.6, z * rad * 2); this.bell.add(m);
      }
    });

    // tendrils
    this.chains = this.anchors.map(() => new Chain(N_SEG, 0.13));
    // silky translucent tendrils + light-organ nodes that pulse down each one
    this.tubes = new Tube(this.root, N_TEN, N_SEG, { radial: 7, sub: 3, color: d.color, core: 0xffd6ef, intensity: 1.15, order: 5 });
    this.beads = new Beads(this.root, N_TEN * 3, 0xffd27a, 1.8, { seg: 8, order: 6 });
    this.swim = 0; this.swimKick = new Spring(0, 160, 9);
  }

  onEventExtra(type, d) {
    if (type === 'pulse') this.swimKick.kick(14 + (d.c || 0) * 10);
    if (type === 'dash') this.swimKick.kick(10);
    if (type === 'hit') this.swimKick.kick(-8);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t, ch = s.charging ? s.charge : 0;
    // jellyfish swim pulse: contract quickly, relax slowly
    this.swim += dt * (2.4 + ch * 5 + (s.celebrate ? 3 : 0));
    const ph = (this.swim % 1);
    const contract = ph < 0.3 ? Math.sin(ph / 0.3 * Math.PI * 0.5) : Math.cos((ph - 0.3) / 0.7 * Math.PI * 0.5);
    const kick = this.swimKick.update(dt) * 0.01;
    const c = contract * 0.07 + kick + ch * 0.06;
    this.bell.scale.set(1 - c, 1 + c * 1.1, 1 - c);
    this.bell.position.y = 0.42 + contract * 0.04;
    const hb = 0.8 + 0.4 * contract + ch * 0.9;
    this.heartM.color.setRGB(2.6 * hb, 1.4 * hb, 0.6 * hb);
    this.heartGlow.material.opacity = clamp(0.45 + contract * 0.25 + ch * 0.4, 0, 1);
    this.heart.rotation.y += dt * 1.5;
    this.rimBeads.forEach((b, i) => b.scale.setScalar(0.8 + 0.5 * Math.max(0, Math.sin(t * 6 - i * 0.7))));

    // tendrils: world-space verlet, drag behind motion
    this.root.updateMatrixWorld(true);
    const falling = s.state === 'falling';
    _g.set(-s.vx * 3, falling ? 14 : -7 + contract * 3, -s.vz * 3);
    const o = this.root.position;
    this.beads.begin();
    for (let k = 0; k < this.anchors.length; k++) {
      this.anchors[k].getWorldPosition(_a);
      _g.x += Math.sin(t * 2 + k) * 0.8; _g.z += Math.cos(t * 1.7 + k * 1.3) * 0.8;
      const ch_ = this.chains[k]; ch_.seg = 0.13 * this.yawG.scale.x;
      ch_.step(dt, _a, _g, 0.88);
      const sc = this.yawG.scale.x, ph = t * 5 + k;
      this.tubes.set(k, ch_.p, o, (q) => (0.05 * (1 - q) + 0.01) * sc * (1 + 0.25 * Math.max(0, Math.sin(ph - q * 7))), (q) => 0.45 + 0.55 * (1 - q) + 0.5 * Math.max(0, Math.sin(ph - q * 7)) - (q > 0.92 ? (q - 0.92) * 6 : 0));
      for (const i of [2, 5, 8]) { const q = i / (N_SEG - 1); this.beads.put(ch_.p[i], o, (0.035 * (1 - q) + 0.018) * sc, 0.4 + 0.8 * Math.max(0, Math.sin(ph - q * 7))); }
    }
    this.tubes.commit();
    this.beads.end();

    const fx = ctx.fx;
    if (fx && Math.random() < 0.15 + ch * 0.5) {
      const p = this.chains[Math.floor(Math.random() * this.chains.length)].p[N_SEG - 1];
      fx.p(p.x, p.y, p.z, 0, 0.4, 0, Math.random() < 0.5 ? 0xffd27a : this.def.color, 0.06, 0.8, { bright: 3, sizeEnd: 0 });
    }
  }

  dance(dt, t) {
    this.body.position.y += 0.2 + Math.sin(t * 5) * 0.25;
    this.body.rotation.y = t * 2.5;
  }
}
