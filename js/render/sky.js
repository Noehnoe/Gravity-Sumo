// Space backdrop: procedural nebula dome, twinkling star layers, a hero planet, distant galaxy dust.
import * as THREE from 'three';
import { GLSL_NOISE, softTexture } from './materials.js';
import { rng } from '../core/util.js';
import { Traffic } from './traffic.js';

const NEBULA_VS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`;
const NEBULA_FS = /* glsl */`
uniform vec3 uA, uB, uC; uniform float uTime; uniform vec3 uBandN;
varying vec3 vDir;
${GLSL_NOISE}
void main(){
  vec3 d = normalize(vDir);
  vec3 p = d * 2.2 + vec3(uTime * 0.007, 0.0, uTime * 0.012); // the clouds drift slowly
  float n1 = fbm3(p * 1.3);
  float n2 = fbm3(p * 2.7 + n1 * 1.8 + 4.0);
  float n3 = fbm3(p * 5.5 - n2 * 1.2);
  // galactic band
  // galactic band: a great circle tilted so it sweeps diagonally behind the arena in the match camera
  float bd = dot(d, uBandN) + sin(dot(d, vec3(2.0, 1.3, 0.7)) * 2.0) * 0.06;
  float band = exp(-bd * bd * 9.0);
  float cloud = smoothstep(0.35, 0.95, n2) * (0.35 + band * 0.9);
  float dust = smoothstep(0.45, 0.8, n3) * band;
  vec3 col = vec3(0.004, 0.003, 0.012);
  col += uC * pow(max(n1, 0.0), 2.2) * 0.35;
  col += uA * cloud * 0.7;
  col += mix(uA, vec3(1.0, 0.92, 0.85), 0.35) * band * band * 0.09 * (0.6 + 0.8 * n3); // milky glow along the band
  col += uB * pow(max(cloud, 0.0), 2.5) * 0.8 * smoothstep(0.4, 0.9, n3);
  col -= dust * 0.08;
  // faint bright core glows
  col += uB * pow(max(0.0, n2 - 0.55) * 2.0, 3.0) * 1.6;
  // below horizon darker so the arena pops
  col *= mix(0.78, 1.0, smoothstep(-0.9, 0.2, d.y));
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const STAR_VS = /* glsl */`
attribute float aSize; attribute float aPhase; attribute vec3 aColor;
uniform float uTime; uniform float uScale;
varying vec3 vColor; varying float vTw;
void main(){
  vColor = aColor;
  vTw = 0.65 + 0.35 * sin(uTime * (1.5 + aPhase * 2.5) + aPhase * 30.0);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w * 0.99985;
  gl_PointSize = aSize * uScale * vTw;
}`;
const STAR_FS = /* glsl */`
varying vec3 vColor; varying float vTw;
void main(){
  vec2 c = gl_PointCoord - 0.5; float r = length(c);
  float core = exp(-r * r * 60.0);
  float glow = exp(-r * r * 9.0) * 0.35;
  float spike = (exp(-abs(c.x) * 40.0) + exp(-abs(c.y) * 40.0)) * exp(-r * 5.0) * 0.25;
  float a = (core + glow + spike) * (1.0 - smoothstep(0.32, 0.5, r));
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * a * vTw * 2.2, 1.0);
}`;

const PLANET_FS = /* glsl */`
uniform vec3 uCol, uCol2, uSun, uAtmo; uniform float uTime; uniform int uKind;
varying vec3 vN; varying vec3 vP; varying vec3 vV;
${GLSL_NOISE}
void main(){
  vec3 n = normalize(vN);
  float lat = vP.y;
  float t;
  vec3 base;
  if (uKind == 0) { // banded gas giant
    float w = fbm(vec2(lat * 7.0, vP.x * 1.2 + uTime * 0.01)) ;
    t = sin(lat * 18.0 + w * 6.0) * 0.5 + 0.5;
    base = mix(uCol2, uCol, t);
    base = mix(base, vec3(1.0, 0.95, 0.9), smoothstep(0.75, 1.0, fbm(vec2(lat * 30.0, vP.z * 3.0))) * 0.3);
  } else if (uKind == 1) { // ice world
    t = fbm3(vP * 3.0);
    base = mix(uCol2, uCol, smoothstep(0.3, 0.7, t));
    base += vec3(0.8, 0.95, 1.0) * smoothstep(0.6, 0.95, abs(lat)) * 0.8;
  } else { // earthy/oceanic
    t = fbm3(vP * 2.5 + 3.0);
    float land = smoothstep(0.5, 0.56, t);
    base = mix(uCol * 0.6, uCol2 * 1.4 + vec3(0.05,0.12,0.03), land);
    base = mix(base, vec3(1.0), smoothstep(0.62, 0.8, fbm3(vP * 4.0 + uTime * 0.01)) * 0.6);
  }
  float diff = max(dot(n, normalize(uSun)), 0.0);
  float term = smoothstep(-0.15, 0.35, dot(n, normalize(uSun)));
  vec3 col = base * (0.03 + diff * 1.1) * term;
  float fres = pow(max(1.0 - max(dot(n, normalize(vV)), 0.0), 0.0), 3.0);
  col += uAtmo * fres * (0.25 + term * 1.6);
  // city-like glints on the night side for earthy
  gl_FragColor = vec4(col, 1.0);
}`;
const PLANET_VS = `varying vec3 vN; varying vec3 vP; varying vec3 vV; void main(){ vP = position / ${'1.0'}; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;

// Match camera looks ~52° down towards -Z: put the interesting stuff where it can actually be seen.
const VIEW_DIR = new THREE.Vector3(0, -0.78, -0.62).normalize();
const BAND_N = new THREE.Vector3(0.8, 0.37, -0.47).normalize(); // perpendicular to VIEW_DIR, so the band crosses the view
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function skyDir(az, el) { return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); }

const _galaxyCache = new Map();
function galaxyTexture(seed, theme) {
  const key = seed + ':' + theme.nebulaA + theme.nebulaB; if (_galaxyCache.has(key)) return _galaxyCache.get(key);
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  const r = rng(seed), cA = new THREE.Color(theme.nebulaA), cB = new THREE.Color(theme.nebulaB);
  const core = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * 0.22);
  core.addColorStop(0, 'rgba(255,245,230,0.95)'); core.addColorStop(0.35, `rgba(${cB.r * 255 | 0},${cB.g * 255 | 0},${cB.b * 255 | 0},0.35)`); core.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = core; g.fillRect(0, 0, N, N);
  const arms = 2 + (seed % 2);
  for (let i = 0; i < 2600; i++) {
    const t = Math.pow(r(), 0.7), arm = Math.floor(r() * arms), ang = arm / arms * Math.PI * 2 + t * 5.2 + (r() - 0.5) * 0.55 * (1 - t * 0.5);
    const rad = t * N * 0.46, x = N / 2 + Math.cos(ang) * rad + (r() - 0.5) * 6, y = N / 2 + Math.sin(ang) * rad + (r() - 0.5) * 6;
    const col = r() < 0.5 ? cA : cB, a = (1 - t) * 0.5 * r();
    g.fillStyle = `rgba(${Math.min(255, col.r * 255 + 60) | 0},${Math.min(255, col.g * 255 + 60) | 0},${Math.min(255, col.b * 255 + 60) | 0},${a.toFixed(3)})`;
    const sz = r() < 0.08 ? 2.2 : 1.1; g.fillRect(x, y, sz, sz);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; _galaxyCache.set(key, tex); return tex;
}
function meteorTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 16; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.85, 'rgba(190,230,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 8); g.lineTo(246, 3); g.arc(246, 8, 5, -Math.PI / 2, Math.PI / 2); g.lineTo(0, 8); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.t = 0;
  }

  build(theme, quality) {
    this.dispose();
    const g = this.group;
    // nebula dome
    this.nebulaMat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VS, fragmentShader: NEBULA_FS, side: THREE.BackSide, depthWrite: false,
      uniforms: { uA: { value: new THREE.Color(theme.nebulaA) }, uB: { value: new THREE.Color(theme.nebulaB) }, uC: { value: new THREE.Color(theme.nebulaC) }, uTime: { value: 0 }, uBandN: { value: BAND_N.clone() } },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), this.nebulaMat);
    this.dome.renderOrder = -10;
    g.add(this.dome);

    // stars (3 shells for parallax)
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    });
    const r = rng(1234);
    const count = Math.floor(2400 * (quality?.stars ?? 1));
    const B1 = VIEW_DIR.clone(), B2 = new THREE.Vector3().crossVectors(BAND_N, B1).normalize(), tmp = new THREE.Vector3();
    const pos = new Float32Array(count * 3), size = new Float32Array(count), ph = new Float32Array(count), col = new Float32Array(count * 3);
    const palette = [[1, 1, 1], [0.75, 0.85, 1], [1, 0.85, 0.7], [0.9, 0.75, 1], [0.7, 1, 1]];
    for (let i = 0; i < count; i++) {
      const R = 300 + r() * 150, inBand = r() < 0.45;
      if (inBand) { const th = r() * Math.PI * 2, off = (r() + r() + r() - 1.5) * 0.16; tmp.copy(B1).multiplyScalar(Math.cos(th)).addScaledVector(B2, Math.sin(th)).addScaledVector(BAND_N, off).normalize(); }
      else { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); tmp.set(Math.cos(a) * s, u, Math.sin(a) * s); }
      pos[i * 3] = tmp.x * R; pos[i * 3 + 1] = tmp.y * R; pos[i * 3 + 2] = tmp.z * R;
      const big = r() < 0.02;
      size[i] = big ? 3.6 + r() * 3 : (inBand ? 1.1 + Math.pow(r(), 3) * 1.6 : 1.2 + Math.pow(r(), 3) * 2.2);
      ph[i] = r();
      const c = palette[Math.floor(r() * palette.length)];
      const b = 0.4 + r() * 0.6;
      col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    sg.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    sg.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.renderOrder = -9; this.stars.frustumCulled = false;
    g.add(this.stars);

    // hero planet
    const kind = theme.planet === 'gas' || theme.planet === 'ringed' ? 0 : theme.planet === 'ice' ? 1 : 2;
    this.planetMat = new THREE.ShaderMaterial({
      vertexShader: PLANET_VS, fragmentShader: PLANET_FS,
      uniforms: {
        uCol: { value: new THREE.Color(theme.planetColor) }, uCol2: { value: new THREE.Color(theme.planetColor2) },
        uSun: { value: new THREE.Vector3(-0.6, 0.5, 0.6) }, uAtmo: { value: new THREE.Color(theme.planetColor).lerp(new THREE.Color(0xffffff), 0.3) },
        uTime: { value: 0 }, uKind: { value: kind },
      },
    });
    this.planet = new THREE.Group();
    const pm = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), this.planetMat);
    this.planet.add(pm);
    // atmosphere halo
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.12, 64, 48), new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
      uniforms: { uC: { value: new THREE.Color(theme.planetColor).multiplyScalar(1.4) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float d = -dot(normalize(vN), normalize(vV)); float a = pow(max(smoothstep(0.0, 0.46, d), 0.0), 2.5); gl_FragColor = vec4(uC * a * 0.8, 1.0); }`,
    }));
    this.planet.add(halo);
    if (theme.planet === 'ringed' || theme.planet === 'gas') {
      const ringMat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, depthWrite: false,
        uniforms: { uC: { value: new THREE.Color(theme.planetColor) }, uC2: { value: new THREE.Color(theme.planetColor2) } },
        vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `${GLSL_NOISE} uniform vec3 uC, uC2; varying vec3 vP; void main(){ float r = length(vP.xy); float t = (r - 1.35) / 0.95; if (t < 0.0 || t > 1.0) discard; float bands = 0.5 + 0.5 * sin(t * 80.0 + vnoise(vec2(t * 30.0, 0.0)) * 6.0); float a = smoothstep(0.0, 0.08, t) * ss(1.0, 0.85, t) * (0.25 + 0.55 * bands) * (1.0 - smoothstep(0.42, 0.47, t) * ss(0.52, 0.47, t)); float shadow = smoothstep(-0.2, 0.3, vP.x + vP.y * 0.3); vec3 c = mix(uC2, uC, bands) * (0.12 + 0.6 * shadow) * 0.75; gl_FragColor = vec4(c, a * 0.7); }`,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 2.35, 160, 1), ringMat);
      ring.rotation.x = -Math.PI / 2 + 0.38; ring.rotation.y = 0.25;
      this.planet.add(ring);
    }
    this.planet.position.set(-170, 40, -260);
    this.planet.scale.setScalar(kind === 0 ? 85 : 60);
    this.planet.rotation.z = 0.3;
    g.add(this.planet);

    // a few huge soft glows (distant galaxies / suns)
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(theme.key).multiplyScalar(2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sun.position.set(240, 160, 220); sun.scale.setScalar(120); g.add(sun);
    const sun2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(theme.nebulaB).multiplyScalar(0.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sun2.position.set(260, 120, -200); sun2.scale.setScalar(260); g.add(sun2);

    // a second world that peeks out from behind the arena in the match camera
    this.moonMat = this.planetMat.clone();
    this.moonMat.uniforms.uCol.value = new THREE.Color(theme.nebulaA).lerp(new THREE.Color(0xffffff), 0.15);
    this.moonMat.uniforms.uCol2.value = new THREE.Color(theme.nebulaC).lerp(new THREE.Color(0x101020), 0.3);
    this.moonMat.uniforms.uKind.value = kind === 0 ? 1 : 0;
    this.moonMat.uniforms.uAtmo.value = new THREE.Color(theme.nebulaA).lerp(new THREE.Color(0xffffff), 0.4);
    this.moonMat.uniforms.uSun.value = new THREE.Vector3(-0.4, 0.8, 0.5);
    this.moon = new THREE.Group();
    this.moon.add(new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), this.moonMat));
    this.moon.add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), halo.material));
    this.moon.position.copy(skyDir(0.55, -0.6)).multiplyScalar(320); this.moon.scale.setScalar(40); this.moon.rotation.z = -0.4;
    g.add(this.moon);
    // spiral galaxies tucked into the corners of the view
    [[-0.62, -0.72, 46, 0.4, 11], [0.72, -1.02, 30, -0.9, 23], [-0.42, -1.12, 22, 1.7, 37], [0.2, -0.42, 18, 2.4, 41], [-0.9, -0.5, 26, -0.3, 53]].forEach(([az, el, sz, rot, seed]) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: galaxyTexture(seed, theme), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, rotation: rot, opacity: 0.85 }));
      sp.position.copy(skyDir(az, el)).multiplyScalar(360); sp.scale.set(sz, sz * 0.55, 1); g.add(sp);
    });
    // shooting stars
    this.meteorTex = this.meteorTex || meteorTexture();
    this.meteors = Array.from({ length: 9 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.meteorTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); m.visible = false; g.add(m); return { m, t: 0, life: 0, v: new THREE.Vector3() }; });
    this.meteorCd = 2; this.shower = 0;
    this.traffic = quality?.env ? null : new Traffic(g, theme, quality?.name === 'low');

    // close-by drifting space dust (sells depth/motion)
    // Animated entirely on the GPU: mostly purple/violet/magenta motes plus some in the arena's accent colour.
    const dn = Math.floor(1100 * Math.min(1.2, quality?.particles ?? 1));
    const dpos = new Float32Array(dn * 3), dcol = new Float32Array(dn * 3), dsz = new Float32Array(dn), dph = new Float32Array(dn);
    const pal = [0x9b4dff, 0xc77dff, 0x7a3cff, 0xff5fd2, 0x6f5bff, theme.edge, theme.nebulaB].map((c) => new THREE.Color(c));
    for (let i = 0; i < dn; i++) {
      const rad = 14 + Math.pow(r(), 0.7) * 85, a = r() * Math.PI * 2;
      dpos[i * 3] = Math.cos(a) * rad; dpos[i * 3 + 1] = -45 + r() * 70; dpos[i * 3 + 2] = Math.sin(a) * rad;
      const c = pal[r() < 0.72 ? Math.floor(r() * 5) : 5 + Math.floor(r() * 2)];
      dcol[i * 3] = c.r; dcol[i * 3 + 1] = c.g; dcol[i * 3 + 2] = c.b;
      dsz[i] = r() < 0.06 ? 1.4 + r() * 1.6 : 0.35 + Math.pow(r(), 2) * 0.9; dph[i] = r() * 100;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dg.setAttribute('color', new THREE.BufferAttribute(dcol, 3));
    dg.setAttribute('size', new THREE.BufferAttribute(dsz, 1)); dg.setAttribute('phase', new THREE.BufferAttribute(dph, 1));
    this.dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      vertexShader: `attribute vec3 color; attribute float size, phase; uniform float uTime, uScale; varying vec3 vC; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y + 45.0 + uTime * (0.35 + fract(phase) * 0.6), 70.0) - 45.0;   // slow upward drift, wraps
          float sw = uTime * 0.05 + phase; p.x += sin(sw) * 1.5; p.z += cos(sw * 0.8) * 1.5; // gentle swirl
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(uTime * (1.2 + fract(phase * 7.0) * 2.0) + phase);
          vA = tw * smoothstep(-45.0, -38.0, p.y) * (1.0 - smoothstep(18.0, 25.0, p.y));
          vC = color;
          gl_PointSize = min(size * uScale * 160.0 / max(1.0, -mv.z), 28.0 * uScale);
        }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;
          float a = exp(-r * r * 5.0) + 0.35 * exp(-r * r * 40.0); if (a < 0.01) discard;
          gl_FragColor = vec4(vC * a * vA * 1.35, 1.0); }`,
    });
    this.dust = new THREE.Points(dg, this.dustMat); this.dust.frustumCulled = false;
    g.add(this.dust);
  }

  update(dt, camera) {
    this.t += dt;
    if (!this.nebulaMat) return;
    this.nebulaMat.uniforms.uTime.value = this.t;
    this.starMat.uniforms.uTime.value = this.t;
    this.starMat.uniforms.uScale.value = Math.min(window.devicePixelRatio || 1, 2);
    this.planetMat.uniforms.uTime.value = this.t;
    this.planet.rotation.y += dt * 0.01;
    if (this.moon) this.moon.rotation.y += dt * 0.006;
    if (this.traffic) { this.traffic.update(dt, camera); if (this.traffic.shower) { this.traffic.shower = false; this.shower = 5; this.showerA = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.5; this.meteorCd = 0; } }
    this.updateMeteors(dt, camera);
    // dome follows camera so it is effectively at infinity
    this.dome.position.copy(camera.position); this.stars.position.copy(camera.position);
    this.dust.rotation.y += dt * 0.008;
    this.dustMat.uniforms.uTime.value = this.t;
    this.dustMat.uniforms.uScale.value = this.starMat.uniforms.uScale.value;
  }

  updateMeteors(dt, camera) {
    if (!this.meteors) return;
    this.meteorCd -= dt;
    for (const s of this.meteors) {
      if (s.life <= 0) {
        if (this.meteorCd > 0) continue;
        const rain = this.shower > 0; if (rain) this.shower--; // a shower: many in a row, all falling the same way
        this.meteorCd = rain ? 0.15 + Math.random() * 0.35 : 7 + Math.random() * 8;
        // enter from above the screen, mostly over the open sky beside the arena, and streak down until out of view
        const h = Math.tan(camera.fov * Math.PI / 360) * 240, w = h * camera.aspect, e = camera.matrixWorld.elements;
        const edge = Math.random() < 0.75, sd = Math.random() < 0.5 ? -1 : 1, sx = sd * w * (edge ? 0.68 + Math.random() * 0.3 : Math.random() * 0.68), sy = h + 18;
        s.m.position.set(sx, sy, -240).applyMatrix4(camera.matrixWorld);
        const a = rain ? this.showerA + (Math.random() - 0.5) * 0.15 : (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.9; const c = Math.cos(a), d = edge ? -1.6 : -1;
        s.v.set(e[0] * c + e[4] * d, e[1] * c + e[5] * d, e[2] * c + e[6] * d).normalize().multiplyScalar(150 + Math.random() * 110);
        s.life = s.t = 4; s.m.visible = true;
      }
      s.t -= dt; _a.copy(s.m.position).applyMatrix4(camera.matrixWorldInverse); const hh = -_a.z * Math.tan(camera.fov * Math.PI / 360);
      if (s.t <= 0 || (s.life - s.t > 0.3 && (_a.y < -hh - 16 || Math.abs(_a.x) > hh * camera.aspect + 16))) { s.life = 0; s.m.visible = false; continue; }
      s.m.position.addScaledVector(s.v, dt);
      // align the streak with its on-screen motion
      _a.copy(s.m.position).project(camera); _b.copy(s.m.position).addScaledVector(s.v, 0.02).project(camera);
      s.m.material.rotation = Math.atan2(_b.y - _a.y, (_b.x - _a.x) * camera.aspect);
      s.m.material.opacity = 0.95; s.m.scale.set(30, 1.3, 1);
    }
  }

  dispose() {
    while (this.group.children.length) {
      const c = this.group.children.pop();
      c.traverse?.((o) => { o.geometry?.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
    }
  }
}
