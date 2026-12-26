// ZIP — comet speedster: a glossy teardrop head with a blazing swept-back plasma mane,
// racing goggles pushed up on the forehead, lightning-bolt cheek marks and a streaming comet tail.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { Chain, Beads, Tube } from './parts.js';
import { softTexture, stdMat } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

let _frost = null;
function glowFrost() { return _frost || (_frost = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8ffff).multiplyScalar(1.6), transparent: true, opacity: 0.85, depthWrite: false })); }
const _a = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3();

// one swept-back flame tongue: a solid cone bent backwards and curling up at the tip, coloured
// white-hot at the root -> cyan -> deep blue at the tip (unlit, so it glows under bloom)
const _fc = [new THREE.Color(0xeaffff).multiplyScalar(1.35), new THREE.Color(0x2ccaff).multiplyScalar(1.15), new THREE.Color(0x2440ff)];
function flameGeo(len, w) {
  const g = new THREE.ConeGeometry(w, len, 14, 12); g.translate(0, len / 2, 0);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getY(i) / len);
    p.setZ(i, p.getZ(i) - Math.sin(t * Math.PI * 0.5) * len * 0.55); p.setY(i, p.getY(i) * (1 - t * 0.3) + t * t * t * len * 0.18);
    p.setX(i, p.getX(i) * (1 - t * 0.15));
    if (t < 0.4) c.copy(_fc[0]).lerp(_fc[1], t / 0.4); else c.copy(_fc[1]).lerp(_fc[2], (t - 0.4) / 0.6);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

function teardrop(r, tail) {
  const g = new THREE.SphereGeometry(r, 56, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (z < 0) { const t = -z / r; const k = 1 - t * t * 0.62; x *= k; y *= k; z *= 1 + t * tail; y += t * t * 0.08; }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export class ZipView extends FighterView {
  build() {
    const d = this.def;
    this.R = 0.9 * 0.9; this.hover = 0.42;
    const B = this.body;
    this.cy = 0.62;
    const skin = this.mat({ physical: true, color: 0x7eefff, roughness: 0.14, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.5, emissive: 0x18c8ff, emissiveIntensity: 0.28, rim: d.color, rimStrength: 1.15, rimPower: 2.6 });
    const headGeo = teardrop(0.6, 0.95);
    { // icy gradient: frosty white crown -> bright cyan face -> deep ocean blue belly and tail
      const pos = headGeo.attributes.position, col = new Float32Array(pos.count * 3);
      const top = new THREE.Color(0xd8fbff), mid = new THREE.Color(0x2cc6ff), low = new THREE.Color(0x0c2fb0), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 0.6, z = pos.getZ(i) / 0.6;
        const t = clamp(0.5 + y * 0.6 - Math.max(0, -z) * 0.25, 0, 1);
        if (t > 0.55) c.copy(mid).lerp(top, (t - 0.55) / 0.45); else c.copy(low).lerp(mid, t / 0.55);
        col.set([c.r, c.g, c.b], i * 3);
      }
      headGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    skin.vertexColors = true; skin.color.set(0xffffff);
    const head = this.add(new THREE.Mesh(headGeo, skin)); head.position.y = this.cy;
    this.head = head;
    // belly highlight band
    const ice = this.mat({ physical: true, color: 0xe8ffff, roughness: 0.05, clearcoat: 1, iridescence: 1, emissive: 0x7ffbff, emissiveIntensity: 0.9, rim: 0xffffff, rimStrength: 1.2, transparent: true, opacity: 0.92 });
    // blazing plasma mane: flame tongues swept back over the head, flickering (additive, so they glow)
    this.crest = new THREE.Group(); this.crest.position.set(0, this.cy + 0.47, -0.08); this.crest.rotation.order = 'XYZ'; B.add(this.crest);
    this.flames = [];
    const flameM = new THREE.MeshBasicMaterial({ vertexColors: true }); this.flameM = flameM;
    [[0, 0.95, 0.15, 0], [-0.17, 0.78, 0.13, 0.32], [0.17, 0.78, 0.13, -0.32], [-0.32, 0.6, 0.11, 0.62], [0.32, 0.6, 0.11, -0.62], [-0.09, 0.7, 0.09, 0.15], [0.09, 0.7, 0.09, -0.15],
     [-0.12, 1.05, 0.14, 0.2, -0.26], [0.12, 1.05, 0.14, -0.2, -0.26], [-0.28, 0.85, 0.12, 0.5, -0.24], [0.28, 0.85, 0.12, -0.5, -0.24], [0, 1.15, 0.16, 0, -0.34]].forEach(([x, len, w, rz, back = 0], i) => { // front row + a longer back row for volume
      const m = new THREE.Mesh(flameGeo(len, w * 1.15), flameM); m.castShadow = true;
      m.position.set(x, -Math.abs(x) * 0.4 + back * 0.4, -Math.abs(x) * 0.3 + back); m.rotation.set(-0.3 - (back ? 0.45 : 0), 0, rz); this.crest.add(m);
      this.flames.push({ m, len, base: rz, ph: i * 1.3 });
    });
    this.crestSpring = new Spring(0, 140, 8);
    // racing goggles pushed up on the forehead: chrome frames, amber lenses, a strap round the head
    const chromeM = this.mat({ color: 0xdfe6ee, roughness: 0.18, metalness: 1, rim: 0xffffff, rimStrength: 0.6 });
    const lensM = this.mat({ physical: true, color: 0xffa21a, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, emissive: 0xff7a00, emissiveIntensity: 0.55, rim: 0xffe0a0, rimStrength: 1.2, transparent: true, opacity: 0.92 });
    this.goggles = new THREE.Group(); this.goggles.position.set(0, this.cy + 0.45, 0.36); this.goggles.rotation.x = -0.95; B.add(this.goggles);
    for (const s of [-1, 1]) {
      const fr = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.028, 10, 32), chromeM); fr.position.x = s * 0.15; fr.scale.y = 0.82; fr.castShadow = true; this.goggles.add(fr);
      const ln = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 12, 0, TAU, 0, Math.PI * 0.32), lensM); ln.rotation.x = Math.PI / 2; ln.position.set(s * 0.15, 0, -0.06); ln.scale.set(1, 1.8, 0.82); this.goggles.add(ln);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.026, 10), glowFrost()); gl.position.set(s * 0.15 - 0.035, 0.03, 0.03); this.goggles.add(gl);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.03), chromeM); this.goggles.add(bridge);
    // lightning-bolt marks on both cheeks
    const boltS = new THREE.Shape([[0.02, 0.1], [-0.045, -0.005], [-0.003, -0.005], [-0.025, -0.1], [0.05, 0.02], [0.008, 0.02], [0.035, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const boltG = new THREE.ExtrudeGeometry(boltS, { depth: 0.012, bevelEnabled: false }), boltM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe14a).multiplyScalar(1.5) });
    for (const s of [-1, 1]) {
      const n = new THREE.Vector3(s * 0.72, -0.18, 0.67).normalize(), b = new THREE.Mesh(boltG, boltM);
      b.position.copy(n).multiplyScalar(0.6); b.position.y += this.cy; b.lookAt(b.position.clone().add(n)); b.scale.set(s, 1, 1); B.add(b);
    }
    // frost freckles sprinkled across the crown
    const frost = glowFrost(); for (let k = 0; k < 14; k++) {
      const a = (k * 2.399) % TAU, r = 0.12 + (k % 5) * 0.05, dir = new THREE.Vector3(Math.cos(a) * r, 0.92, Math.sin(a) * r - 0.15).normalize();
      if (dir.z > 0.55) continue; // keep the face clean
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.018 + (k % 3) * 0.008, 8), frost);
      m.position.copy(dir).multiplyScalar(0.605); m.position.y += this.cy; m.lookAt(dir.clone().multiplyScalar(2).add(new THREE.Vector3(0, this.cy, 0))); B.add(m);
    }
    // swept-back ice blades at the temples, like a racer's fins
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
      const bl = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), ice); bl.castShadow = true;
      bl.scale.set(0.55, 0.4, 4.2 - k * 1.4); bl.position.set(s * (0.56 - k * 0.04), this.cy + 0.22 - k * 0.18, -0.08 - k * 0.06);
      bl.rotation.set(0.3 + k * 0.15, s * 0.62, s * 0.55); B.add(bl);
    }
    const lidM = this.mat({ physical: true, color: 0x3fc4f5, roughness: 0.18, clearcoat: 1, emissive: 0x18a8ff, emissiveIntensity: 0.25, rim: d.color, rimStrength: 0.8 });
    this.makeFace({ y: this.cy + 0.06, z: 0.54, size: 0.145, spacing: 0.215, curve: 0.38, tall: 1.3, eyeGlow: 0.35, pupilColor: 0x021018, iris: 0x1ec8ff, irisGlow: 0.9, pupilSize: 0.66, mouthY: -0.22, mouthW: 0.1, mouthThick: 0.28, brows: true,
      lidMat: lidM, lidLine: new THREE.MeshBasicMaterial({ color: 0x041a30 }), lidTilt: 0.42, lidDrop: -0.42, restBrow: 0.42, restOpen: 0.95, restMouth: 'smirk', fang: true,
      browThick: 1.6, browLen: 1.1, browY: 1.3, browMat: stdMat({ color: 0x06183a, roughness: 0.35 }) });
    // head halo
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(d.glow).multiplyScalar(0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.scale.setScalar(2.4); this.halo.position.y = this.cy; B.add(this.halo);
    // frosty inner core glowing through the glassy skin + orbiting ice glints
    const coreM = new THREE.MeshBasicMaterial({ color: new THREE.Color(d.glow).multiplyScalar(0.9), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 2), coreM); this.core.position.set(0, this.cy - 0.02, -0.12); B.add(this.core);
    this.glints = new Beads(this.root, 5, 0xe8ffff, 2.4, { order: 6 });

    // tail (world-space chain, rendered on root)
    this.tail = new Chain(18, 0.17);
    // smooth plasma comet tail + a fine bright core filament + a few twinkling knots
    this.tailTube = new Tube(this.root, 2, 18, { radial: 12, sub: 3, color: d.color, core: 0xe8ffff, intensity: 1.25, order: 5 });
    this.tailKnots = new Beads(this.root, 6, 0xffffff, 1.2, { order: 6 });
    this.tailAnchor = new THREE.Object3D(); this.tailAnchor.position.set(0, this.cy + 0.06, -0.95); B.add(this.tailAnchor);
  }

  onEventExtra(type) {
    if (type === 'dash') this.crestSpring.kick(-14);
    if (type === 'hit') this.crestSpring.kick(10);
  }

  updateExtra(dt, s, ctx) {
    const t = this.t;
    this.crestSpring.target = clamp(-this.accelL.y * 0.004, -0.4, 0.4) + Math.sin(t * 3) * 0.04;
    this.crest.rotation.x = this.crestSpring.update(dt);
    const sp = Math.hypot(s.vx || 0, s.vz || 0), dashing = s.dashT > 0 ? 1 : 0;
    for (const f of this.flames) { // flicker + stretch with speed
      const k = 1 + 0.1 * Math.sin(t * 13 + f.ph) + Math.min(0.5, sp * 0.04) + dashing * 0.35;
      f.m.scale.set(1 - dashing * 0.15, k, 1); f.m.rotation.z = f.base + Math.sin(t * 7 + f.ph) * 0.06;
    }
    this.halo.material.opacity = 0.3 + 0.1 * Math.sin(t * 5) + (s.dashT > 0 ? 0.5 : 0);
    this.core.rotation.set(t * 0.7, t * 1.1, 0); this.core.material.opacity = 0.28 + 0.1 * Math.sin(t * 4);
    this.head.getWorldPosition(_a);
    this.glints.begin();
    for (let j = 0; j < 5; j++) { const a = t * (1.2 + j * 0.15) + j * 1.26, rr = 0.82 + 0.06 * Math.sin(t * 2 + j); _f.set(_a.x + Math.cos(a) * rr, _a.y + Math.sin(a * 1.7 + j) * 0.35, _a.z + Math.sin(a) * rr); this.glints.put(_f, this.root.position, 0.022 + 0.012 * Math.sin(t * 6 + j * 3), 0.6 + 0.4 * Math.sin(t * 5 + j)); }
    this.glints.end();

    // tail: wind blows it opposite to facing + motion; sways when idle
    this.root.updateMatrixWorld(true);
    this.tailAnchor.getWorldPosition(_a);
    const yaw = this.yaw;
    _f.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    const sway = Math.sin(t * 3.1) * 2.2;
    const force = _d.set(_f.x * 7 + Math.cos(yaw) * sway - s.vx * 2.2, 1.6 + Math.sin(t * 2.3) * 1.2, _f.z * 7 - Math.sin(yaw) * sway - s.vz * 2.2);
    this.tail.step(dt, _a, force, 0.86, _f);
    const o = this.root.position, n = this.tail.n, falling = s.state === 'falling';
    const boost = s.dashT > 0 ? 1.5 : 1, sc = (falling ? 0.6 : 1) * this.yawG.scale.x;
    const flick = 1 + 0.12 * Math.sin(t * 17);
    this.tailTube.set(0, this.tail.p, o, (k) => (0.3 * Math.pow(1 - k, 0.8) + 0.012) * sc * flick, (k) => Math.pow(1 - k, 1.3) * boost * Math.min(1, 0.25 + k * 4));
    this.tailTube.set(1, this.tail.p, o, (k) => (0.08 * (1 - k) + 0.006) * sc, (k) => Math.pow(1 - k, 0.9) * 1.6 * boost * Math.min(1, 0.3 + k * 5));
    this.tailTube.commit();
    this.tailKnots.begin();
    for (let j = 0; j < 6; j++) { const i = 2 + ((j * 3 + Math.floor(t * 6)) % (n - 4)), k = i / (n - 1); this.tailKnots.put(this.tail.p[i], o, (0.06 * (1 - k) + 0.02) * sc, (1 - k) * (0.5 + 0.5 * Math.sin(t * 9 + j * 2))); }
    this.tailKnots.end();

    const fx = ctx.fx;
    if (fx && Math.random() < 0.35) {
      const p = this.tail.p[2 + Math.floor(Math.random() * (n - 4))];
      fx.p(p.x + (Math.random() - 0.5) * 0.3, p.y + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.3, 0, 0.3, 0, Math.random() < 0.5 ? 0xffffff : this.def.color, 0.07, 0.6, { bright: 3, sizeEnd: 0 });
    }
  }

  dance(dt, t) {
    // loop-de-loops
    this.body.position.y += 0.3 + Math.sin(t * 7) * 0.35;
    this.body.position.z = Math.cos(t * 7) * 0.35;
    this.body.rotation.x = -t * 7 % TAU;
  }
}
