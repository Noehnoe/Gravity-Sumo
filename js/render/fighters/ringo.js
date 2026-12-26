// RINGO — ringed planet: a little gas giant with swirling amber bands and a storm spot, a
// tilted glittering ring (the one it throws), a tough little face and two tiny moons.
import * as THREE from 'three';
import { FighterView } from './base.js';
import { glowMat, softTexture, GLSL_NOISE } from '../materials.js';
import { Spring, clamp, TAU } from '../../core/util.js';

// banded gas-giant surface: lit (standard material) with bands + a storm painted in the shader
function planetMat(self, d) {
  const m = self.mat({ physical: true, color: 0xffffff, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3, rim: d.glow, rimStrength: 0.7, rimPower: 2.8 });
  const prev = m.onBeforeCompile;
  m.userData.uTime = { value: 0 };
  m.onBeforeCompile = (sh) => {
    prev(sh);
    sh.uniforms.uTime = m.userData.uTime;
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = `varying vec3 vObj;\nuniform float uTime;\n${GLSL_NOISE}\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 n = normalize(vObj); float lat = n.y; float lon = atan(n.z, n.x);
        float w = fbm(vec2(lon * 1.5 + uTime * 0.08, lat * 6.0)) * 0.35;
        float b = sin((lat + w * 0.25) * 22.0) * 0.5 + 0.5; float b2 = sin((lat - w * 0.2) * 9.0 + 1.3) * 0.5 + 0.5;
        vec3 c1 = vec3(1.0, 0.66, 0.26), c2 = vec3(0.66, 0.26, 0.08), c3 = vec3(1.0, 0.9, 0.7);
        vec3 col = mix(c2, c1, b); col = mix(col, c3, smoothstep(0.65, 1.0, b2) * 0.7);
        // storm spot on the left cheek, swirling
        vec2 sp = vec2(lon - 2.15, (lat + 0.22) * 2.2); float sd = length(sp);
        float swirl = sin(atan(sp.y, sp.x) * 3.0 + sd * 18.0 - uTime * 2.0) * 0.5 + 0.5;
        col = mix(col, mix(vec3(0.9, 0.25, 0.12), vec3(1.0, 0.55, 0.3), swirl), smoothstep(0.32, 0.18, sd));
        diffuseColor.rgb *= col; }`);
  };
  m.customProgramCacheKey = () => 'ringo-planet';
  return m;
}

const RING_FS = /* glsl */`
uniform vec3 uC; uniform float uTime; varying vec2 vP;
float h(float x){ return fract(sin(x * 91.7) * 4375.5); }
void main(){
  float r = length(vP); float t = (r - 0.95) / 0.62; // 0 inner edge .. 1 outer edge
  float bands = 0.55 + 0.45 * sin(t * 40.0) * sin(t * 13.0 + 1.0);
  float gap = smoothstep(0.42, 0.46, t) * (1.0 - smoothstep(0.5, 0.54, t)); // the Cassini-like gap
  float a = atan(vP.y, vP.x); float glint = pow(max(0.0, sin(a * 3.0 - uTime * 2.0)), 24.0) * 0.8;
  float edge = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.92, 1.0, t));
  float i = bands * (1.0 - gap * 0.85) * edge;
  gl_FragColor = vec4(uC * (i + glint * edge), i * 0.9 * edge + glint * edge * 0.4);
}`;

export class RingoView extends FighterView {
  build() {
    const d = this.def, B = this.body;
    this.R = 0.9; this.hover = 0.36;
    const cy = 0.82; this.cy = cy;
    this.planetM = planetMat(this, d);
    const planet = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.66, 64, 48), this.planetM)); planet.position.y = cy; this.planet = planet;
    // thin atmosphere glow shell
    const atm = new THREE.Mesh(new THREE.SphereGeometry(0.71, 40, 28), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(1.6, 1.0, 0.45) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC * pow(f, 3.0), 1.0); }` }));
    atm.position.y = cy; B.add(atm);

    // the ring: a banded disc with a glowing inner edge, tilted (hidden while it's thrown)
    this.ringG = new THREE.Group(); this.ringG.position.y = cy - 0.02; this.ringG.rotation.set(-Math.PI / 2 + 0.38, 0.0, 0.22); B.add(this.ringG);
    this.ringU = { uC: { value: new THREE.Color(1.7, 1.25, 0.7) }, uTime: { value: 0 } };
    const disc = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.57, 128, 3), new THREE.ShaderMaterial({ uniforms: this.ringU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: RING_FS }));
    disc.renderOrder = 4; this.ringG.add(disc);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.018, 8, 128), glowMat(d.glow, 2.4)); this.ringG.add(inner);
    const outer = new THREE.Mesh(new THREE.TorusGeometry(1.57, 0.012, 6, 128), glowMat(0xffc27a, 1.4)); this.ringG.add(outer);
    // ice chunks glittering in the ring
    this.chunks = [];
    const chunkM = this.mat({ physical: true, color: 0xfff2dc, roughness: 0.2, clearcoat: 1, emissive: 0xffb347, emissiveIntensity: 0.3, flat: true });
    for (let k = 0; k < 14; k++) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.03 + (k % 3) * 0.015), chunkM); this.ringG.add(m); this.chunks.push({ m, a: (k / 14) * TAU, r: 1.0 + (k % 5) * 0.12 }); }

    // face: tough glowing eyes with dark lids and a confident smirk
    const lidM = this.mat({ color: 0x7a3d12, roughness: 0.6, rim: d.glow, rimStrength: 0.4 });
    this.makeFace({ y: cy + 0.1, z: 0.6, size: 0.12, spacing: 0.21, style: 'classic', eyeColor: 0xfffaf2, eyeGlow: 0.3, curve: 0.32, tall: 1.15, pupils: true, pupilColor: 0x140600, pupilSize: 0.62, iris: 0xff7a1a, irisGlow: 0.9, lidLine: new THREE.MeshBasicMaterial({ color: 0x2a0e02 }),
      mouthY: -0.25, mouthW: 0.12, mouthThick: 0.3, mouthColor: 0x2a0e02, brows: true, browMat: lidM, browThick: 1.4, browY: 1.45, browLen: 1.15, lidMat: lidM, lidTilt: 0.48, lidDrop: -0.36, restBrow: 0.45, restMouth: 'smirk', fang: 0xffffff });

    // two tiny moons in orbit
    this.moons = [];
    for (const [r, sz, col, sp, tilt] of [[1.25, 0.09, 0xdde6f2, 1.3, 0.4], [1.5, 0.065, 0xff9a6b, -0.9, -0.3]]) {
      const g = new THREE.Group(); g.position.y = cy; g.rotation.x = tilt; B.add(g);
      const m = new THREE.Mesh(new THREE.SphereGeometry(sz, 18, 12), this.mat({ color: col, roughness: 0.8, rim: d.glow, rimStrength: 0.6 })); m.castShadow = true; g.add(m);
      this.moons.push({ g, m, r, sp, a: Math.random() * TAU });
    }
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(d.color).multiplyScalar(0.7), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4 }));
    this.halo.scale.setScalar(3.4); this.halo.position.y = cy; B.add(this.halo);
    this.ringS = new Spring(0, 90, 7); this.ringScale = 1; this.ringOut = false;
  }

  onEventExtra(type, d) {
    if (type === 'pulse') this.ringS.kick(8 + (d.c || 0) * 6);
    if (type === 'hit') this.ringS.kick(-9);
  }

  updateExtra(dt, s) {
    const t = this.t, ch = s.charging ? s.charge : 0;
    this.planetM.userData.uTime.value = t;
    this.planet.rotation.y += dt * 0.3;
    this.ringU.uTime.value = t;
    // the ring vanishes while it's out being thrown, then pops back on the catch
    const want = this.ringOut ? 0 : 1;
    this.ringScale += (want - this.ringScale) * Math.min(1, dt * (want ? 9 : 20));
    this.ringG.visible = this.ringScale > 0.03;
    this.ringG.scale.setScalar(Math.max(0.001, this.ringScale * (1 + ch * 0.12)));
    this.ringG.rotation.x = -Math.PI / 2 + 0.38 + this.ringS.update(dt) * 0.04 + (s.celebrate ? Math.sin(t * 8) * 0.3 : 0);
    this.ringG.rotation.z = 0.22 + Math.sin(t * 0.8) * 0.05;
    for (const c of this.chunks) { c.a += dt * (0.5 + ch * 2.5); c.m.position.set(Math.cos(c.a) * c.r, Math.sin(c.a) * c.r, Math.sin(t * 3 + c.a * 5) * 0.02); c.m.rotation.x += dt * 2; }
    for (const m of this.moons) { m.a += dt * m.sp * (1 + ch * 2); m.m.position.set(Math.cos(m.a) * m.r, 0, Math.sin(m.a) * m.r); }
    this.halo.material.opacity = 0.35 + ch * 0.4;
  }

  dance(dt, t) { // bouncy hula spin
    this.body.position.y += Math.abs(Math.sin(t * 6)) * 0.3; this.body.rotation.y = Math.sin(t * 3) * 0.8;
  }
}
