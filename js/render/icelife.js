// Small signs of life around every arena. Only decoration, nothing here takes part in the game:
// snow (or dust) blowing low across the platform, drifting mist around the island, snow sliding off the
// Christmas trees, and now and then a small chunk breaking off the rim.
import * as THREE from 'three';
import { softTexture } from './materials.js';

export class ArenaLife {
  // def: arena · festive: Christmas look (white snow instead of the arena's own dust) · lite: Low graphics
  constructor(parent, def, festive, lite) {
    const th = def.theme, W = def.radius + (def.shape === 'twin' ? def.offset : 0);
    this.next = 3; this.t = 0; this.lite = lite;
    this.snowy = festive || !!th.ice;
    const col = this.snowy ? new THREE.Color(0xdfeeff) : new THREE.Color(th.rock2).lerp(new THREE.Color(th.rim), 0.4);
    // blowing snow: short streaks that race over the ground, positions worked out on the graphics card
    this.time = { value: 0 }; this.rad = { value: def.radius };
    if (!lite) {
      const N = 240, seed = new Float32Array(N * 3), p = new Float32Array(N * 3);
      for (let i = 0; i < N * 3; i++) seed[i] = Math.random();
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(seed, 3));
      this.blow = new THREE.Points(g, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { uTime: this.time, uR: this.rad, uW: { value: W }, uC: { value: col }, uS: { value: 1 } },
        vertexShader: `attribute vec3 s; uniform float uTime, uR, uW, uS; varying float vA;
          void main(){ float gust = 0.35 + 0.65 * smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(uTime * 0.45 + s.y * 2.0));
            float x = (fract(s.x + uTime * (0.10 + 0.07 * s.z)) * 2.0 - 1.0) * (uW + 1.5), z = (s.y * 2.0 - 1.0) * uR + sin(x * 0.5 + s.z * 20.0 + uTime) * 0.5;
            float off = uW - uR, d = length(vec2(max(abs(x) - off, 0.0), z));
            vA = smoothstep(uR + 0.8, uR - 1.5, d) * gust * (0.35 + 0.65 * s.z);
            vec4 mv = modelViewMatrix * vec4(x, 0.1 + 0.4 * s.z * s.z + 0.06 * sin(uTime * 3.0 + s.x * 40.0), z, 1.0);
            gl_Position = projectionMatrix * mv; gl_PointSize = min((0.10 + 0.16 * s.z) * uS / max(1.0, -mv.z), 20.0); }`,
        fragmentShader: `uniform vec3 uC; varying float vA; void main(){ vec2 q = (gl_PointCoord - 0.5) * vec2(1.0, 2.6); gl_FragColor = vec4(uC, smoothstep(0.5, 0.0, length(q)) * vA * 0.55); }`,
      }));
      this.blow.frustumCulled = false; parent.add(this.blow);
      this.blow.onBeforeRender = (gl, sc, cam) => { this.blow.material.uniforms.uS.value = (gl.getRenderTarget()?.height || 720) * cam.projectionMatrix.elements[5] * 0.5; };
    }
    // mist: a few big, very faint puffs circling the island below the platform
    this.puffs = []; const mc = new THREE.Color(th.nebulaA).lerp(new THREE.Color(0xbfd4ff), this.snowy ? 0.55 : 0.25);
    for (let i = 0; i < (lite ? 0 : 9); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: mc, transparent: true, opacity: 0, depthWrite: false }));
      const k = 7 + (i % 3) * 2.5; s.scale.set(k * 1.7, k * 0.75, 1); parent.add(s);
      this.puffs.push({ s, a: (i / 9) * Math.PI * 2, d: W + 0.5 + (i % 3) * 2, y: -2.6 - (i % 4) * 1.1, sp: 0.035 + (i % 3) * 0.012, ph: i * 1.7 });
    }
  }
  // arena: the ArenaView (spawns the falling chunk) · fx: particles · islets: Christmas islands with trees
  update(dt, r, arena, fx) {
    const t = this.t += dt; this.time.value = t; this.rad.value = r;
    for (const p of this.puffs) {
      p.a += p.sp * dt; p.s.position.set(Math.cos(p.a) * p.d, p.y + Math.sin(t * 0.3 + p.ph) * 0.4, Math.sin(p.a) * p.d);
      p.s.material.opacity = 0.075 + 0.035 * Math.sin(t * 0.4 + p.ph);
    }
    if (this.snowy && (this.wind = (this.wind ?? 5) - dt) <= 0) { this.wind = 9 + Math.random() * 9; arena.sound?.('gust', (Math.random() - 0.5) * 20, 1); }
    if (!fx || (this.next -= dt) > 0) return;
    this.next = 2.5 + Math.random() * 3.5;
    const trees = arena.xmas?.trees;
    if (trees?.length && Math.random() < 0.6) { // a load of snow slides off a tree
      const q = trees[(Math.random() * trees.length) | 0], v = q.m.localToWorld(_v.set(q.x, q.y, q.z)), a = Math.random() * 6.283; arena.sound?.('slide', v.x, 0.7);
      for (let i = 0; i < 16; i++) fx.p(v.x + Math.cos(a) * 0.7 + (Math.random() - 0.5) * 0.6, v.y - Math.random() * 0.8, v.z + Math.sin(a) * 0.7 + (Math.random() - 0.5) * 0.6, Math.cos(a) * 0.5, -0.3, Math.sin(a) * 0.5, 0xeaf3ff, 0.1 + Math.random() * 0.14, 1 + Math.random() * 0.6, { drag: 0.8, grav: 2.2, bright: 0.8, sizeEnd: 0.05 });
    } else { // one or two small chunks break off the rim, with a puff of powder
      const d = arena.discs[(Math.random() * arena.discs.length) | 0]; if (!d) return;
      const n = 1 + (Math.random() < 0.5 ? 1 : 0); let q;
      for (let i = 0; i < n; i++) q = arena.spawnDebris(d.cx, r, 0.6);
      if (q) arena.sound?.('crack', q.x, 0.6);
      if (q) for (let i = 0; i < 8; i++) fx.p(q.x, -0.1, q.z, q.vx * 0.5 + (Math.random() - 0.5), Math.random() * 0.8, q.vz * 0.5 + (Math.random() - 0.5), this.snowy ? 0xdff2ff : 0xa89cc0, 0.14 + Math.random() * 0.14, 0.7, { drag: 2, grav: 2, bright: 0.7, sizeEnd: 0.3 });
    }
  }
}
const _v = new THREE.Vector3();

// Each fighter gives off its own kind of particle while standing or moving (a handful a second).
// The abilities have their own, much bigger effects. [per second, look]
const R = Math.random, ring = (r) => { const a = R() * 6.283; return [Math.cos(a) * r, Math.sin(a) * r]; };
const AURA = {
  bulwark: [7, (fx, x, y, z) => { const [a, b] = ring(0.8); fx.p(x + a, y + 0.5 + R(), z + b, a * 0.4, 1 + R(), b * 0.4, R() < 0.5 ? 0xff7a1f : 0xffc14a, 0.08, 0.8, { bright: 2.8, grav: 1.5, drag: 1 }); }], // embers popping up
  zip: [6, (fx, x, y, z) => { const [a, b] = ring(0.95); fx.p(x + a, y + 0.3 + R() * 1.3, z + b, -b * 2.4, 0.2, a * 2.4, 0x9ffbff, 0.07, 0.4, { bright: 3, drag: 0.5 }); }], // quick circling glints
  nova: [6, (fx, x, y, z) => { const [a, b] = ring(0.95); fx.p(x + a, y + 0.9, z + b, a * 0.9, 0.5 + R() * 0.5, b * 0.9, 0xffe27a, 0.11, 0.7, { bright: 2.4, drag: 0.8 }); }], // sunlight streaming out
  vortex: [9, (fx, x, y, z) => { const [a, b] = ring(1.7); fx.p(x + a, y + 0.3 + R() * 1.2, z + b, -a * 1.1 - b * 1.3, 0, -b * 1.1 + a * 1.3, R() < 0.5 ? 0xa64dff : 0x5a22c8, 0.13, 0.8, { bright: 2, drag: 0.4 }); }], // dark motes spiralling in
  orbit: [3, (fx, x, y, z) => { const [a, b] = ring(0.9); fx.p(x + a, y + 1.4 + R() * 0.4, z + b, 0, 0.35, 0, 0x7dffb8, 0.1, 0.5, { bright: 3, drag: 0 }); }], // blinking signal lights
  flare: [5, (fx, x, y, z) => { const [a, b] = ring(0.6); fx.p(x + a, y + 0.2, z + b, a * 0.2, -0.1 + R() * 0.3, b * 0.2, R() < 0.5 ? 0xff7ac3 : 0xffb27a, 0.12, 1.1, { bright: 1.8, drag: 0.6 }); }], // glowing plankton
  frostbite: [6, (fx, x, y, z) => { const [a, b] = ring(0.8); fx.p(x + a, y + 1.5, z + b, a * 0.3, -0.4, b * 0.3, 0xe6f7ff, 0.1, 1.2, { bright: 1.2, drag: 0.6, grav: 0.3 }); }], // its own snowfall
  magnus: [4, (fx, x, y, z) => { const [a, b] = ring(1), h = y + 0.4 + R(); for (let i = 0; i < 3; i++) fx.p(x + a * (1 + i * 0.12), h + (R() - 0.5) * 0.25, z + b * (1 + i * 0.12), 0, 0, 0, i ? 0xff5a5a : 0x9fd0ff, 0.08, 0.14, { bright: 3.4, drag: 0 }); }], // tiny crackles of static
  wisp: [6, (fx, x, y, z) => { const [a, b] = ring(0.6); fx.p(x + a, y + 0.2 + R() * 0.5, z + b, Math.sin(y + x * 3) * 0.3, 0.8, 0, 0xb9a4ff, 0.2, 1.1, { bright: 0.9, drag: 0.4, alpha: 0.6, sizeEnd: 0.32 }); }], // ghostly smoke
  starfall: [4, (fx, x, y, z) => { const [a, b] = ring(0.9); fx.p(x + a, y + 2.1, z + b, -0.5, -2.2, 0.2, 0xffd9a0, 0.09, 0.5, { bright: 3, drag: 0 }); }], // little falling stars
  mossy: [4, (fx, x, y, z) => { const [a, b] = ring(1); fx.p(x + a, y + 0.4 + R(), z + b, -b * 0.5, 0.25 * (R() - 0.3), a * 0.5, 0xc8ff5a, 0.09, 1.5, { bright: 2, drag: 0.2 }); }], // fireflies
  ringo: [7, (fx, x, y, z) => { const [a, b] = ring(1.45); fx.p(x + a, y + 0.95 + a * 0.2, z + b, -b * 1.5, 0.3 * -b * 0.2, a * 1.5, R() < 0.4 ? 0xffffff : 0xffc98a, 0.07, 0.6, { bright: 2.2, drag: 0 }); }], // ring dust in orbit
};
export function aura(fx, id, p, dt) {
  const A = AURA[id]; if (!A || p.state !== 'alive' || p.ghost) return;
  if (R() < A[0] * dt) A[1](fx, p.x, p.y || 0, p.z);
}
