// STARFALL — meteor monk: a hooded deep-blue robe with golden trim, a carved stone face glaring
// out of the hood's shadow, a glowing star orb held in stone hands, and a rosary of hot little
// meteors orbiting it like prayer beads.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { glowMat, softTexture } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

function lumpy(r, detail, amp, seed) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + amp * Math.sin(v.x * 7.3 + seed) * Math.cos(v.y * 6.1 + seed * 2) * Math.sin(v.z * 5.7 + seed * 3); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  g.computeVertexNormals(); return g;
}

export class StarfallView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.03;
    const robe = this.mat({ physical: true, color: 0x24306e, roughness: 0.75, sheen: 1, sheenColor: 0x6d86ff, clearcoat: 0, rim: d.color, rimStrength: 1.1, rimPower: 2.4 });
    { // embroidered constellations: tiny glowing stars stitched into the cloth, joined by faint threads
      const prev = robe.onBeforeCompile, uT = robe.userData.uT = { value: 0 }; this.robeT = uT;
      robe.onBeforeCompile = (sh) => {
        prev(sh); sh.uniforms.uT = uT;
        sh.vertexShader = 'varying vec3 vObjS;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjS = position;');
        sh.fragmentShader = 'varying vec3 vObjS;\nuniform float uT;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { vec2 uv = vec2(atan(vObjS.z, vObjS.x) * 2.2, vObjS.y * 4.2); vec2 id = floor(uv), f = fract(uv) - 0.5;
            float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5); vec2 o = vec2(fract(h * 7.3), fract(h * 13.1)) - 0.5;
            float d = length(f - o * 0.6); float star = smoothstep(0.07, 0.0, d) * step(0.45, h);
            float tw = 0.65 + 0.35 * sin(uT * 2.0 + h * 40.0);
            totalEmissiveRadiance += vec3(0.75, 0.85, 1.0) * star * tw * 2.2 ; }`);
      };
      robe.customProgramCacheKey = () => 'starfall-robe';
    }
    const robeDark = this.mat({ physical: true, color: 0x121638, roughness: 0.8, sheen: 0.6, sheenColor: 0x4d6bff, clearcoat: 0, rim: d.color, rimStrength: 0.6 });
    const gold = this.mat({ color: 0xe0b04a, roughness: 0.25, metalness: 1, rim: 0xffe08a, rimStrength: 0.8 });
    const stone = this.mat({ color: 0x8a8f9c, roughness: 0.85, metalness: 0.05, rim: d.glow, rimStrength: 0.7, rimPower: 2.6, flat: true });

    // robe: a bell that flares out at the hem
    const pts = [];
    for (let i = 0; i <= 20; i++) { const t = i / 20, y = 0.02 + t * 1.15; pts.push(new THREE.Vector2(0.78 - t * 0.42 + Math.pow(1 - t, 3) * 0.12, y)); }
    const robeM = this.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 48), robe));
    // golden hem band + a second thin trim line, with little star studs
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.035, 8, 64), gold); hem.rotation.x = Math.PI / 2; hem.position.y = 0.07; B.add(hem);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.018, 6, 64), glowMat(d.glow, 1.8)); trim.rotation.x = Math.PI / 2; trim.position.y = 0.2; B.add(trim);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU, st = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), glowMat(0xffe7a0, 2.2)); st.position.set(Math.cos(a) * 0.8, 0.13, Math.sin(a) * 0.8); B.add(st); }
    // sash across the chest
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 8, 40, Math.PI * 0.9), gold); sash.position.set(0, 0.72, 0.02); sash.rotation.set(0.2, 0, 2.3); sash.scale.z = 0.8; B.add(sash);

    // hood: a deep shell with a dark opening, pointed at the back
    const hood = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 40, 28, 0, TAU, 0, Math.PI * 0.62), robe)); hood.position.set(0, 1.24, -0.03); hood.scale.set(1, 1.08, 1.06);
    const tipG = new THREE.ConeGeometry(0.22, 0.42, 16); const tip = this.add(new THREE.Mesh(tipG, robe)); tip.position.set(0, 1.62, -0.32); tip.rotation.x = -1.1;
    const opening = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32), new THREE.MeshBasicMaterial({ color: 0x03040c })); opening.position.set(0, 1.18, 0.4); opening.scale.y = 1.15; B.add(opening);
    const rimH = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.035, 8, 40), gold); rimH.position.set(0, 1.18, 0.405); rimH.scale.y = 1.15; B.add(rimH);
    const hoodBack = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.47, 28, 20), robeDark)); hoodBack.position.set(0, 1.18, -0.05); hoodBack.scale.set(0.95, 1, 0.9);

    // carved stone face peering out of the hood
    const faceStone = this.add(new THREE.Mesh(lumpy(0.27, 2, 0.06, 2.3), stone)); faceStone.position.set(0, 1.16, 0.3); faceStone.scale.set(1, 1.1, 0.55);
    const browM = this.mat({ color: 0x6a6e7a, roughness: 0.9, flat: true, rim: d.glow, rimStrength: 0.5 });
    this.makeFace({ y: 1.2, z: 0.45, size: 0.075, spacing: 0.12, style: 'glow', eyeColor: 0xbfd0ff, eyeGlow: 3.6, curve: 0.2, tall: 0.9, mouthY: -0.17, mouthW: 0.07, mouthThick: 0.3, mouthColor: 0x1a1d2a, mouthGlow: 0x2a3a8a,
      brows: true, browMat: browM, browThick: 1.5, browY: 1.5, browLen: 1.2, lidMat: browM, lidTilt: 0.45, lidDrop: -0.34, restBrow: 0.6, restMouth: 'flat' });
    // a glowing third-eye star on the brow
    this.mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), glowMat(0x9db0ff, 3.4)); this.mark.position.set(0, 1.33, 0.44); B.add(this.mark);

    // stone hands cupping a star orb in front of the chest
    const handG = lumpy(0.1, 1, 0.08, 5.1);
    for (const s of [-1, 1]) { const h = this.add(new THREE.Mesh(handG, stone)); h.position.set(s * 0.17, 0.52, 0.58); h.scale.set(1, 0.8, 1.2); }
    const sleeveG = new THREE.CylinderGeometry(0.11, 0.17, 0.34, 16, 1, true);
    for (const s of [-1, 1]) { const sl = this.add(new THREE.Mesh(sleeveG, robe)); sl.position.set(s * 0.3, 0.72, 0.34); sl.rotation.set(1.25, 0, -s * 0.5); }
    this.orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 2), glowMat(0xdde6ff, 3)); this.orb.position.set(0, 0.62, 0.62); B.add(this.orb);
    this.orbGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(d.color).multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.orbGlow.scale.setScalar(0.62); this.orbGlow.position.copy(this.orb.position); B.add(this.orbGlow);

    // rosary of meteors orbiting on a tilted ring
    this.beadRing = new THREE.Group(); this.beadRing.position.y = 0.85; this.beadRing.rotation.x = 0.35; B.add(this.beadRing);
    const rockM = this.mat({ color: 0x3a3440, roughness: 0.8, emissive: 0xff8a3c, emissiveIntensity: 0.45, rim: 0xffb070, rimStrength: 1.4, rimPower: 2, flat: true });
    this.beads = [];
    for (let k = 0; k < 8; k++) {
      const m = new THREE.Mesh(lumpy(0.085 + (k % 3) * 0.02, 1, 0.2, k * 1.7), rockM); m.castShadow = true; this.beadRing.add(m);
      const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0xff9a4a).multiplyScalar(1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
      g.scale.setScalar(0.4); m.add(g);
      this.beads.push({ m, a: (k / 8) * TAU });
    }
    const cord = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.008, 4, 96), glowMat(0xffc27a, 1.2)); cord.rotation.x = Math.PI / 2; this.beadRing.add(cord);
    this.spin = 0; this.hood = hood; this.sway = new Spring(0, 60, 6);
  }

  onEventExtra(type, d) {
    if (type === 'pulse') { this.sway.kick(5 + (d.c || 0) * 5); this.orbFlash = 1; }
    if (type === 'hit') this.sway.kick(-6);
  }

  updateExtra(dt, s) {
    if (this.robeT) this.robeT.value += dt;
    const t = this.t, ch = s.charging ? s.charge : 0;
    this.spin += dt * (0.8 + ch * 4 + (s.celebrate ? 5 : 0));
    for (const b of this.beads) { const a = b.a + this.spin; b.m.position.set(Math.cos(a) * 1.08, Math.sin(a * 2 + t) * 0.04, Math.sin(a) * 1.08); b.m.rotation.x += dt * 2; b.m.rotation.y += dt * 1.4; }
    this.beadRing.rotation.z = Math.sin(t * 0.7) * 0.15 + this.sway.update(dt) * 0.03;
    this.orbFlash = Math.max(0, (this.orbFlash || 0) - dt * 2.5);
    const k = 1 + ch * 0.6 + this.orbFlash * 0.8;
    this.orb.scale.setScalar(k); this.orb.rotation.y += dt * 2; this.orb.position.y = 0.62 + Math.sin(t * 2.4) * 0.03; this.orbGlow.position.y = this.orb.position.y;
    this.orbGlow.position.copy(this.orb.position); this.orbGlow.scale.setScalar(0.9 * k + Math.sin(t * 5) * 0.05);
    this.mark.material.color.setRGB(1.5 + ch * 2, 1.8 + ch * 2, 3.4);
    this.mark.rotation.y += dt * 3;
  }

  dance(dt, t) { // serene levitating spin
    this.body.rotation.y = t * 3; this.body.position.y += 0.25 + Math.sin(t * 3) * 0.12;
  }
}
