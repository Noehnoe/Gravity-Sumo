// Visual arena: displaced planetoid surface with energy hex-grid, burning shrink edge,
// rocky underside, impact ripples, twin-moon light bridge, orbiting debris.
import * as THREE from 'three';
import { ArenaLife } from './icelife.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLSL_NOISE, neonMat, softTexture, fixNormals, matTier } from './materials.js';
import { rng, makeNoise2, lerp, clamp } from '../core/util.js';

import { Christmas } from './christmas.js';

const uSnow = { value: 0 }; // 1 = Christmas look: snow lies on the stone (shared by the platform and the rock)
const MAX_RIP = 8;

// Relief: slopes are worked out in the rock's own space and applied along its axes in view space (vAx/vAy/vAz).
// (Screen-space derivatives, the usual shortcut, sprinkle wrong pixels along every triangle edge.)
const AXES_VARY = 'varying vec3 vAx, vAy, vAz;';
const AXES_SET = 'vAx = normalMatrix * vec3(1.0, 0.0, 0.0); vAy = normalMatrix * vec3(0.0, 1.0, 0.0); vAz = normalMatrix * vec3(0.0, 0.0, 1.0);';

function surfaceMaterial(theme, R) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: theme.ice ? 0.46 : 0.86, metalness: theme.ice ? 0.05 : 0.0, envMapIntensity: theme.ice ? 0.55 : 0.18 });
  const U = {
    uR: { value: R }, uRmax: { value: R }, uTime: { value: 0 }, uDanger: { value: 0 }, uSD: { value: 0 },
    uRock: { value: new THREE.Color(theme.rock) }, uRock2: { value: new THREE.Color(theme.rock2) },
    uGrid: { value: new THREE.Color(theme.grid) }, uEdge: { value: new THREE.Color(theme.edge) },
    uIce: { value: theme.ice ? 1 : 0 }, uRip: { value: Array.from({ length: MAX_RIP }, () => new THREE.Vector4(0, 0, -99, 0)) },
    uRipCol: { value: Array.from({ length: MAX_RIP }, () => new THREE.Color(1, 1, 1)) },
    uSnow, uFlick: { value: 0 }, uCenterWorld: { value: new THREE.Vector2(0, 0) },
  };
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aH;\nvarying vec2 vLoc;\nvarying vec3 vWp;\nvarying float vH;\n${AXES_VARY}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLoc = position.xz; vH = aH; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; ${AXES_SET}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uR, uRmax, uTime, uDanger, uSD, uIce, uFlick, uSnow; uniform vec3 uRock, uRock2, uGrid, uEdge;
        uniform vec4 uRip[${MAX_RIP}]; uniform vec3 uRipCol[${MAX_RIP}];
        varying vec2 vLoc; varying vec3 vWp; varying float vH; ${AXES_VARY}
        ${GLSL_NOISE}
        // which chunk of stone this point belongs to: xy = its random tilt, z = its tone
        vec3 facet(vec2 p){ vec2 c = floor(p), f = fract(p), best = c; float d = 9.0;
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), id = c + o, q = o + vec2(hash12(id), hash12(id + 57.3)) - f; float dd = dot(q, q); if (dd < d) { d = dd; best = id; } }
          return vec3(hash12(best + 11.7), hash12(best + 91.1), hash12(best + 33.9)) - vec3(0.5, 0.5, 0.0); }
        float hexEdge(vec2 p){ const vec2 s = vec2(1.0, 1.7320508); vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
          vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s); vec2 g = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
          vec2 a = abs(g); return 0.5 - max(dot(a, s * 0.5), a.x); }
        float hexId(vec2 p){ const vec2 s = vec2(1.0, 1.7320508); vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
          vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s); vec2 id = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? hC.xy : hC.zw + 0.5; return hash12(id * 7.13); }
      `)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float rl = length(vLoc);
        if (rl > uR) discard;
        float n1 = fbm(vLoc * 0.28 + 3.0), n2 = fbm(vLoc * 1.7), n3 = vnoise(vLoc * 9.0);
        vec3 rock = mix(uRock, uRock2, smoothstep(0.25, 0.8, n1));
        rock *= 0.72 + 0.45 * n2 + 0.1 * n3;
        rock *= 1.0 + clamp(vH, -0.12, 0.12) * 3.0; // crater bowls darker, rims brighter
        // solid rough stone like the island's: chiselled facets, each tilted its own way, over broad humps and fine pitting (no lines)
        vec2 wp = vLoc + (vec2(vnoise(vLoc * 0.9 + 70.0), vnoise(vLoc * 0.9 + 40.0)) - 0.5) * 0.8;
        const vec2 ex = vec2(0.2, 0.0);
        vec2 p1 = wp * 1.15 + 12.0, p3 = vLoc * 6.5 + 3.0;
        float h1 = vnoise(p1), h3 = vnoise(p3);
        vec3 fa = facet(wp * 0.8), fb = facet(wp * 2.1 + 19.0);
        vec2 slope = fa.xy * 0.75 + fb.xy * 0.6
                   + (vec2(vnoise(p1 + ex.xy), vnoise(p1 + ex.yx)) - h1) * 1.6
                   + (vec2(vnoise(p3 + ex.xy), vnoise(p3 + ex.yx)) - h3) * 0.6;
        float chip = fb.z;
        rock *= 0.55 + 0.34 * h1 + 0.26 * fa.z + 0.3 * fb.z + 0.22 * h3; // every chunk a slightly different shade
        // the rim: worn pale stone with dark bites chipped out of it
        float re = uR - rl, bite = vnoise(vLoc * 2.6 + 5.0) * 0.7 + vnoise(vLoc * 6.0) * 0.3;
        rock = mix(rock, mix(rock, uRock2, 0.6) * (0.9 + 0.6 * chip), ss(0.55, 0.1, re));
        rock *= 1.0 - 0.6 * ss(0.5, 0.0, re + (bite - 0.5) * 1.3);
        // drifts of snow: soft, rounded patches; the rim itself stays bare so the edge is easy to see
        float sn = uSnow * ss(0.5, 0.7, vnoise(vLoc * 0.42 + 20.0) * 0.68 + vnoise(vLoc * 1.15 + 9.0) * 0.24 + h1 * 0.08 + 0.12 * ss(4.2, 1.6, re)) * ss(0.35, 1.3, re + (bite - 0.5) * 0.9);
        rock = mix(rock, mix(vec3(0.42, 0.48, 0.62), uRock2, 0.2) * (0.8 + 0.25 * h1 + 0.1 * n3), sn * 0.9); slope *= 1.0 - 0.8 * sn;
        diffuseColor.rgb = rock;
      `)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal - vAx * slope.x - vAz * slope.y);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (n2 - 0.5) * 0.3, 0.05, 1.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // energy hex grid
        vec2 gp = vLoc * 0.62;
        float he = hexEdge(gp);
        float line = ss(0.045, 0.0, he);
        float cell = hexId(gp);
        float shimmer = 0.5 + 0.5 * sin(uTime * 1.3 + cell * 40.0);
        float patchM = smoothstep(0.42, 0.72, fbm(vLoc * 0.18 + uTime * 0.03));
        vec3 em = uGrid * line * (0.05 + 0.15 * shimmer * patchM);
        // dohyo ring painted near the current boundary + centre mark
        float ring = exp(-sq((rl - (uR - 1.05)) * 9.0)) * 0.55;
        em += uEdge * ring * (0.6 + 0.4 * sin(uTime * 3.0));
        float cm = exp(-sq((rl - 1.6) * 10.0)) * 0.18 + exp(-sq((rl - 0.5) * 12.0)) * 0.12;
        em += uGrid * cm;
        // impact ripples
        for (int i = 0; i < ${MAX_RIP}; i++) {
          vec4 rp = uRip[i]; float age = uTime - rp.z; if (age < 0.0 || age > 1.6) continue;
          float d = length(vWp.xz - rp.xy); float front = age * 9.0;
          float fade = sq(1.0 - age / 1.6) * exp(-d * 0.12);
          float w = exp(-sq((d - front) * 1.6)) * fade * rp.w;
          float cellLit = ss(front + 1.0, front - 1.5, d) * (1.0 - ss(front - 1.5, front - 5.0, d)) * fade * rp.w * step(0.72, cell);
          em += uRipCol[i] * (w * (0.1 + line * 0.55) + cellLit * 0.05);
        }
        // shrinking edge: crumbling burning lip + danger tint
        float e = uR - rl;
        float burnN = vnoise(vec2(atan(vLoc.y, vLoc.x + 1e-5) * 18.0, uTime * 2.0)) * 0.25;
        float burn = ss(0.45 + burnN, 0.0, e);
        // calm: bare broken stone with a hairline of light glinting in places; it only burns while the rim is crumbling
        float hot = clamp(uFlick * 0.9 + uDanger * 0.35, 0.0, 1.0);
        float glint = ss(0.42, 0.7, vnoise(vLoc * 1.1 + uTime * 0.12));
        em += uEdge * (ss(0.07, 0.0, e) * (0.12 + 0.4 * glint) + burn * hot * 1.5);
        em += mix(uEdge, vec3(1.0, 0.12, 0.08), 0.75) * ss(2.6, 0.0, e) * uDanger * (0.18 + 0.18 * sin(uTime * (6.0 + uSD * 8.0)));
        if (uIce > 0.5) { float gl = pow(max(hash12(floor(vLoc * 22.0)), 0.0), 520.0) * (0.5 + 0.5 * sin(uTime * 4.0 + n3 * 20.0)); em += vec3(0.8, 0.95, 1.0) * gl * 1.6;
          // light living deep under the ice: broad, blurry currents that brighten and fade as a slow wave passes (soft on purpose, no hard lines)
          vec2 dq = vLoc * 0.3 + (vec2(n1, vnoise(vLoc * 0.35 + 31.0)) - 0.5) * 1.6;
          float deep = 1.0 - abs(vnoise(dq + vec2(uTime * 0.015, 4.0)) * 2.0 - 1.0), wave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(rl * 0.55 - uTime * 0.7 + n1 * 5.0), 2.0);
          em += mix(uGrid, vec3(0.35, 0.25, 1.0), n1 * 0.6) * (pow(max(deep, 0.0), 5.0) * 0.34 + deep * deep * 0.05) * wave * (1.0 - 0.85 * sn) * ss(0.2, 1.6, e); }
        totalEmissiveRadiance += em;
      `);
  };
  m.customProgramCacheKey = () => 'arenaSurface';
  return m;
}

// Rock for the island and its loose pieces: layered strata, grain, a pale crust under the rim
// and energy veins in the grid colour that pulse down from the platform. `main` = the big island body.
const rockTime = { value: 0 };
function rockMaterial(th, o = {}, main = false) {
  const m = neonMat({ color: 0xffffff, roughness: 0.93, rim: th.rim, rimStrength: 0.3, rimPower: 3.2, ...o });
  const lite = matTier() === 'lite', base = m.onBeforeCompile, key = m.customProgramCacheKey();
  const U = { uRock: { value: new THREE.Color(th.rock) }, uRock2: { value: new THREE.Color(th.rock2) }, uVein: { value: new THREE.Color(th.edge).lerp(new THREE.Color(th.grid), 0.45) }, uIce: { value: th.ice ? 1 : 0 }, uTime: rockTime, uSnow };
  m.onBeforeCompile = (sh, ren) => {
    base(sh, ren); Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRp; ${AXES_VARY}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vRp = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + float(gl_InstanceID) * 3.7;
        #else
          vRp = position;
        #endif
        ${AXES_SET}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform vec3 uRock, uRock2, uVein; uniform float uIce, uTime, uSnow; varying vec3 vRp; ${AXES_VARY}
        ${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float rn1 = vnoise3(vRp * 0.55 + 5.0), rn2 = vnoise3(vRp * vec3(1.9, 2.6, 1.9)), rn3 = ${lite ? '0.5' : 'vnoise3(vRp * 6.5)'};
        // strata: warped layers of uneven thickness, each with its own tone and a dark seam below it
        float sy = vRp.y * 1.55 + rn1 * 2.6 + rn2 * 0.35, layer = floor(sy), lf = sy - layer;
        float tone = hash12(vec2(layer, 7.3));
        float seam = ss(0.0, 0.14, lf) * ss(1.0, 0.93, lf);
        // path of the energy veins: thin ridges of a warped noise field
        vec3 cp = vRp * vec3(0.95, 0.6, 0.95) + (rn2 - 0.5) * 0.9;
        float cr = abs(vnoise3(cp + 21.0) - 0.5);
        vec3 rk = mix(uRock * 0.75, uRock2 * 1.05, clamp(tone * 0.6 + rn1 * 0.55 - 0.1, 0.0, 1.0));
        rk *= 0.5 + 0.62 * rn2 + 0.32 * rn3;
        rk *= 0.42 + 0.58 * seam;
        ${main ? `float crust = ss(-0.95 - rn2 * 0.9, -0.3, vRp.y);
        rk = mix(rk, mix(uRock, uRock2, 0.75) * (0.75 + 0.7 * rn2), crust * 0.7);
        rk *= mix(1.0, 0.55, ss(-3.0, -13.0, vRp.y)); // the tip sinks into shade
        rk *= mix(0.4, 1.0, ss(-0.1, -2.4, vRp.y)); // shadow under the platform's lip: shows where the footing ends` : ''}
        // ice: frosted ledges and deep blue hollows
        rk = mix(rk, vec3(0.5, 0.74, 0.92) * (0.7 + 0.5 * rn3), uIce * 0.6 * ss(0.5, 0.85, rn2 * 0.6 + tone * 0.45) * seam);
        ${main ? 'rk = mix(rk, vec3(0.52, 0.58, 0.7) * (0.8 + 0.3 * rn2), uSnow * 0.92 * ss(0.5, 2.4, -vRp.y + (rn1 - 0.5) * 1.6) * ss(0.05, 0.4, dot(normalize(vNormal), normalize(vAy)) + (rn2 - 0.5) * 0.3)); // snow on the ledges' : ''}
        diffuseColor.rgb *= rk;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= 0.55 + 0.7 * rn2 * seam;
        ${main ? `float vp = ss(0.5, 0.72, rn1 + 0.08 * sin(uTime * 0.4));
        float pulse = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(vRp.y * 1.1 + uTime * 1.5 + rn1 * 5.0), 3.0);
        totalEmissiveRadiance += uVein * (ss(0.02, 0.002, cr) * 1.5 + ss(0.09, 0.0, cr) * 0.16) * vp * pulse;` : ''}
        ${lite ? '' : `if (uIce > 0.5) { float gl = pow(hash13(floor(vRp * 16.0)), 110.0); totalEmissiveRadiance += vec3(0.8, 0.95, 1.0) * gl * (0.5 + 0.5 * sin(uTime * 3.0 + rn1 * 40.0)); }`}`);
    // relief on the island body (the loose pieces are faceted already)
    if (main && !lite) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 rq = vRp * vec3(1.9, 2.6, 1.9); const vec2 e = vec2(0.22, 0.0);
          vec3 gr = (vec3(vnoise3(rq + e.xyy), vnoise3(rq + e.yxy), vnoise3(rq + e.yyx)) - rn2) * 2.4;
          gr.y += (ss(0.16, 0.0, lf) - ss(0.9, 1.0, lf)) * 0.5; // layers step in and out at their seams
          normal = normalize(normal - vAx * gr.x - vAy * gr.y - vAz * gr.z); }`);
  };
  m.customProgramCacheKey = () => `${key}rock${main ? 'M' : ''}${lite ? 'L' : ''}`;
  return m;
}

function buildSurfaceGeometry(R, seed) {
  const g = new THREE.RingGeometry(0.02, R, 180, 64);
  g.rotateX(-Math.PI / 2);
  const r = rng(seed); const n = makeNoise2(seed);
  const craters = [];
  for (let i = 0; i < Math.round(R * 1.4); i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.92;
    craters.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: 0.6 + Math.pow(r(), 2) * 2.4 });
  }
  const pos = g.attributes.position; const H = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let h = n(x * 0.25, z * 0.25) * 0.05 + n(x * 1.2, z * 1.2) * 0.03 - Math.abs(n(x * 2.1 + 30, z * 2.1)) * 0.05;
    for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d < 1.4) h += (d < 1 ? -(1 - d * d) * 0.11 : 0) + Math.exp(-Math.pow((d - 1) * 5, 2)) * 0.05;
    }
    const rr = Math.hypot(x, z) / R; h *= clamp((1 - rr) * 6, 0.2, 1);
    pos.setY(i, h * Math.min(1, c_scale(R))); H[i] = h;
  }
  g.setAttribute('aH', new THREE.BufferAttribute(H, 1));
  g.computeVertexNormals();
  return fixNormals(g, 0, 1, 0);
}
const c_scale = (R) => R / 10;
const ISLAND_DEPTH = 1.45;
// depth of the island's underside below a point at radius rho (matches undersideGeometry's profile)
const islandY = (R, rho) => -0.02 - Math.pow(Math.max(0, 1 - rho / R), 1 / 2.2) * R * ISLAND_DEPTH;

// the rock's real, bumpy surface: height profile (t: 0 = rim, 1 = tip) and the bumps at a point of it
const islandRad = (R, t) => {
  const shelf = 0.05 * Math.exp(-Math.pow((t - 0.12) / 0.05, 2)) - 0.04 * Math.exp(-Math.pow((t - 0.2) / 0.04, 2));
  return R * ((1 - Math.pow(t, 2.2)) * (1 + 0.05 * Math.sin(t * 11)) + shelf);
};
// noise is sampled around a circle, so the bumps meet up where the shape closes (by angle they left a crack)
function islandBump(n, R, p) {
  const { x, y, z } = p, rho = Math.hypot(x, z) || 1, ca = x / rho, sa = z / rho, depth = -y / R;
  const k = 1 + (n(ca * 2.5 + y * 0.28, sa * 2.5 - y * 0.28) * 0.35 + n(ca * 7 + y * 0.9, sa * 7 - y * 0.9) * 0.12) * Math.min(1, depth * 4);
  // ledges: each layer juts out at its top and cuts back underneath; plus chunky knobs
  const l = depth * 8 + n(ca * 2 + 9, sa * 2) * 1.6, f = l - Math.floor(l), ledge = f < 0.8 ? 1 - f / 0.8 : (f - 0.8) / 0.2;
  const knob = Math.abs(n(ca * 15 + y * 1.7, sa * 15 - y * 1.7)), fine = Math.min(1, depth * 9);
  const k2 = k + ((ledge - 0.5) * 0.07 + (0.2 - knob) * 0.13) * fine;
  return p.set(x * k2, y * (1 + n(x * 0.3, z * 0.3) * 0.15 * depth), z * k2);
}

// The floating island under each platform: hanging rock spikes, glowing crystals, a core glow and hovering rubble.
function buildIsland(g, R, th, seed) {
  const rr = rng(seed * 13 + 3);
  const extras = { bob: [] };
  const n = makeNoise2(seed + 7), onRock = (a, t) => { const q = islandRad(R, t); return islandBump(n, R, new THREE.Vector3(Math.cos(a) * q, -0.02 - t * R * ISLAND_DEPTH, Math.sin(a) * q)); };
  const rockM = rockMaterial(th, { flat: true, emissive: th.rock2, emissiveIntensity: 0.05 });
  // stalactites
  const sGeo = new THREE.ConeGeometry(1, 1, 6, 1); sGeo.rotateX(Math.PI); sGeo.translate(0, -0.5, 0);
  const nS = 26, stal = new THREE.InstancedMesh(sGeo, rockM, nS);
  for (let i = 0; i < nS; i++) {
    const a = rr() * Math.PI * 2, rho = R * (0.12 + rr() * 0.78);
    const h = (0.7 + rr() * 2.2) * (0.5 + 0.6 * (1 - rho / R)) * (R / 10) * 1.6, w = 0.22 + rr() * 0.45;
    _d.position.set(Math.cos(a) * rho, islandY(R, rho) + 0.25, Math.sin(a) * rho);
    _d.rotation.set((rr() - 0.5) * 0.35, rr() * 6, (rr() - 0.5) * 0.35); _d.scale.set(w, h, w); _d.updateMatrix();
    stal.setMatrixAt(i, _d.matrix);
  }
  g.add(stal);
  // boulders wedged into the rock face, and a fringe of small spikes (icicles on the comet) under the rim
  const nB2 = matTier() === 'lite' ? 24 : 64, boul = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockM, nB2);
  for (let i = 0; i < nB2; i++) {
    const s = (0.16 + Math.pow(rr(), 2) * 0.62) * (R / 10) * 1.3;
    _d.position.copy(onRock(rr() * Math.PI * 2, 0.07 + rr() * 0.8)); _d.position.multiplyScalar(1 - s * 0.25 / R);
    _d.rotation.set(rr() * 6, rr() * 6, rr() * 6); _d.scale.set(s, s * (0.6 + rr() * 0.5), s * (0.7 + rr() * 0.5)); _d.updateMatrix();
    boul.setMatrixAt(i, _d.matrix);
  }
  g.add(boul);
  const nF = matTier() === 'lite' ? 30 : 84, fringe = new THREE.InstancedMesh(sGeo, rockM, nF);
  for (let i = 0; i < nF; i++) {
    const a = ((i + rr() * 0.9) / nF) * Math.PI * 2;
    _d.position.copy(onRock(a, 0.05 + rr() * 0.1)); _d.position.y += 0.12;
    const w = 0.07 + rr() * 0.13; _d.rotation.set((rr() - 0.5) * 0.2, rr() * 6, (rr() - 0.5) * 0.2); _d.scale.set(w, (0.35 + Math.pow(rr(), 2) * 1.3) * (R / 10) * 1.2, w); _d.updateMatrix();
    fringe.setMatrixAt(i, _d.matrix);
  }
  g.add(fringe);
  // glowing crystal clusters poking out of the rock (purple + arena accent)
  const cGeo = new THREE.OctahedronGeometry(1, 0); cGeo.scale(0.32, 1, 0.32);
  const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const nC = 22, crys = new THREE.InstancedMesh(cGeo, cMat, nC);
  const purple = new THREE.Color(0xa64dff), accent = new THREE.Color(th.edge), col = new THREE.Color();
  for (let i = 0; i < nC; i++) {
    const a = rr() * Math.PI * 2, at = onRock(a, 0.1 + rr() * 0.75);
    const out = new THREE.Vector3(Math.cos(a), -0.25 - rr() * 0.7, Math.sin(a)).normalize();
    _d.position.copy(at).addScaledVector(out, 0.12);
    _d.quaternion.setFromUnitVectors(_up, out); _d.scale.setScalar((0.35 + rr() * 0.75) * (R / 10) * 1.4); _d.updateMatrix();
    crys.setMatrixAt(i, _d.matrix);
    crys.setColorAt(i, col.copy(rr() < 0.6 ? purple : accent).multiplyScalar(1.4 + rr()));
  }
  g.add(crys);
  // energy core glow beneath the tip
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0x9a4dff).lerp(accent, 0.25).multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.y = -R * ISLAND_DEPTH * 0.82; glow.scale.setScalar(R * 1.5); g.add(glow);
  extras.glow = glow;
  // hovering rubble that bobs just below the island
  const bGeo = new THREE.DodecahedronGeometry(1, 0), nB = 5, bob = new THREE.InstancedMesh(bGeo, rockM, nB);
  for (let i = 0; i < nB; i++) {
    const a = rr() * Math.PI * 2, rho = R * (0.35 + rr() * 0.75);
    extras.bob.push({ x: Math.cos(a) * rho, z: Math.sin(a) * rho, y: islandY(R, Math.min(rho, R * 0.95)) - 1.2 - rr() * 3, s: (0.18 + rr() * 0.45) * (R / 10) * 1.3, ph: rr() * 6, rx: rr() * 6, sp: 0.2 + rr() * 0.5 });
  }
  g.add(bob); extras.bobMesh = bob;
  return extras;
}
// loose pebbles lying on the platform: ankle-high decoration, sorted by distance so the shrinking edge drops them
function buildPebbles(g, R, th, seed) {
  const rr = rng(seed * 7 + 41), n = matTier() === 'lite' ? 40 : 130, list = [];
  for (let i = 0; i < n; i++) {
    if (i % 4 && list.length) { const c = list[list.length - (i % 4)], a = rr() * 6.283, d = 0.15 + rr() * 0.4; list.push({ x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d, s: 0.03 + rr() * 0.05 }); } // little groups
    else { const a = rr() * 6.283, d = R * (0.22 + 0.76 * Math.sqrt(rr())); list.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s: 0.07 + rr() * 0.07 }); }
  }
  for (const q of list) q.d = Math.hypot(q.x, q.z) + q.s;
  list.sort((a, b) => a.d - b.d);
  const m = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMaterial(th, { flat: true, rimStrength: 0.15 }), n);
  list.forEach((q, i) => { _d.position.set(q.x, q.s * 0.2, q.z); _d.rotation.set(rr() * 6, rr() * 6, rr() * 6); _d.scale.set(q.s * 1.3, q.s * 0.8, q.s); _d.updateMatrix(); m.setMatrixAt(i, _d.matrix); });
  m.castShadow = m.receiveShadow = true; g.add(m);
  return { m, d: list.map((q) => q.d) };
}
// Ice Comet: little clusters of clear ice crystals standing on the platform (ankle-high, only decoration)
function buildCrystals(g, R, th, seed) {
  const rr = rng(seed * 17 + 9), lite = matTier() === 'lite', nC = lite ? 8 : 20, list = [];
  for (let i = 0; i < nC; i++) {
    const a = rr() * 6.283, d = R * (0.4 + 0.52 * Math.sqrt(rr())), k = 0.7 + rr() * 0.6;
    for (let j = 0; j < 4; j++) { const b = rr() * 6.283, o = j ? 0.1 + rr() * 0.12 : 0; list.push({ x: Math.cos(a) * d + Math.cos(b) * o, z: Math.sin(a) * d + Math.sin(b) * o, h: (j ? 0.12 + rr() * 0.1 : 0.27) * k, w: (j ? 0.04 : 0.065) * k, tx: Math.sin(b) * (j ? 0.45 : 0.1), tz: -Math.cos(b) * (j ? 0.45 : 0.1) }); }
  }
  for (const q of list) q.d = Math.hypot(q.x, q.z) + 0.1;
  list.sort((a, b) => a.d - b.d);
  const geo = new THREE.CylinderGeometry(0, 1, 0.45, 6, 1).translate(0, 0.775, 0), body = new THREE.CylinderGeometry(1, 0.8, 0.6, 6, 1).translate(0, 0.25, 0);
  const m = new THREE.InstancedMesh(joinGeo(geo, body), neonMat({ color: 0x9fdcff, roughness: 0.25, flat: true, emissive: th.grid, emissiveIntensity: 0.4, rim: 0xffffff, rimStrength: 0.7 }), list.length);
  list.forEach((q, i) => { _d.position.set(q.x, -0.02, q.z); _d.rotation.set(q.tx, rr() * 6, q.tz); _d.scale.set(q.w, q.h, q.w); _d.updateMatrix(); m.setMatrixAt(i, _d.matrix); });
  m.receiveShadow = true; g.add(m);
  return { m, d: list.map((q) => q.d) };
}
const joinGeo = (a, b) => mergeGeometries([a.toNonIndexed(), b.toNonIndexed()]);
const _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3();

function undersideGeometry(R, seed) {
  // lumpy inverted dome: a planetoid chunk hanging under the arena
  const pts = [];
  const lite = matTier() === 'lite', N = lite ? 36 : 84;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const rad = islandRad(R, t);
    pts.push(new THREE.Vector2(Math.max(0.001, rad), -0.02 - t * R * ISLAND_DEPTH));
  }
  pts.reverse(); // tip → rim: LatheGeometry then winds its faces outward (rim → tip showed the inside of the far wall)
  const SEG = lite ? 96 : 208, g = new THREE.LatheGeometry(pts, SEG);
  const n = makeNoise2(seed + 7);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    islandBump(n, R, _v.fromBufferAttribute(p, i)); p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  g.computeVertexNormals();
  // the first and last columns are the same edge: share their normals so no shading line shows
  const nm = g.attributes.normal, row = pts.length;
  for (let j = 0; j < row; j++) {
    const b = SEG * row + j; _v.set(nm.getX(j) + nm.getX(b), nm.getY(j) + nm.getY(b), nm.getZ(j) + nm.getZ(b)).normalize();
    nm.setXYZ(j, _v.x, _v.y, _v.z); nm.setXYZ(b, _v.x, _v.y, _v.z);
  }
  return fixNormals(g, 0, -1, 0);
}

function edgeCurtainMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uC: { value: new THREE.Color(color) }, uTime: { value: 0 }, uI: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${GLSL_NOISE} uniform vec3 uC; uniform float uTime, uI; varying vec2 vUv;
      void main(){ float y = clamp(vUv.y, 0.0, 1.0); float n = vnoise(vec2(vUv.x * 120.0, y * 3.0 - uTime * 1.5));
      float a = pow(max(y, 0.0), 5.0) * (0.25 + 0.75 * n) * 0.4 + pow(max(y, 0.0), 60.0) * 0.9; gl_FragColor = vec4(uC * a * uI, 1.0); }`,
  });
}

export class ArenaView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); scene.add(this.root);
    this.spin = new THREE.Group(); this.root.add(this.spin);
    this.ripIdx = 0; this.t = 0; this.discs = []; this.debris = [];
    this.lights = new THREE.Group(); scene.add(this.lights);
  }

  build(def, quality, festive = false) {
    uSnow.value = festive ? 1 : 0;
    this.iceMats = [];
    this.clear();
    this.def = def; const th = def.theme;
    const R = def.radius;
    const centers = def.shape === 'twin' ? [-def.offset, def.offset] : [0];
    centers.forEach((cx, i) => {
      const g = new THREE.Group(); g.position.x = cx; this.spin.add(g);
      const mat = surfaceMaterial(th, R);
      if (th.ice) this.iceMats.push(mat);
      const top = new THREE.Mesh(buildSurfaceGeometry(R, 11 + i * 31), mat);
      top.receiveShadow = true; g.add(top);
      const pebbles = buildPebbles(g, R, th, 5 + i), crystals = th.ice ? buildCrystals(g, R, th, 5 + i) : null;
      const isl = new THREE.Group(); g.add(isl);
      const under = new THREE.Mesh(undersideGeometry(R, 5 + i), rockMaterial(th, { emissive: th.rock2, emissiveIntensity: 0.05 }, true));
      under.receiveShadow = false; isl.add(under);
      const island = buildIsland(isl, R, th, 5 + i);
      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.6, 160, 1, true), edgeCurtainMaterial(th.edge));
      curtain.position.y = -0.78; g.add(curtain);
      this.discs.push({ g, top, mat, under, isl, island, pebbles, crystals, curtain, cx });
    });

    if (def.shape === 'twin') this.buildBridge(def);

    // orbiting debris ring
    const rr = rng(99);
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const rockMat = rockMaterial(th, { flat: true, rimStrength: 0.45 });
    const n = 10;
    this.orbiters = new THREE.InstancedMesh(rockGeo, rockMat, n);
    this.orbData = [];
    for (let i = 0; i < n; i++) {
      this.orbData.push({ a: rr() * Math.PI * 2, d: R * (1.5 + rr() * 1.4) + (def.shape === 'twin' ? def.offset : 0), y: -3 - rr() * 6, s: 0.15 + Math.pow(rr(), 3) * 0.9, sp: (0.02 + rr() * 0.05) * (rr() < 0.5 ? 1 : 1), rx: rr() * 6, ry: rr() * 6 });
    }
    this.root.add(this.orbiters);

    this.xmas = festive ? new Christmas(this.root, this.discs, def, matTier() === 'lite') : null;
    this.life = new ArenaLife(this.root, def, festive, matTier() === 'lite');

    // falling edge chunks pool
    const dGeo = new THREE.DodecahedronGeometry(1, 0);
    this.debrisMesh = new THREE.InstancedMesh(dGeo, neonMat({ color: th.rock, roughness: 0.9, flat: true, emissive: th.edge, emissiveIntensity: 0.25, rim: th.edge, rimStrength: 0.8 }), 80);
    this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false;
    this.root.add(this.debrisMesh);
    this.debris = []; this.debrisAcc = 0; this.lastR = R;

    // lighting rig
    const L = this.lights;
    const rig = quality?.lightRig || 'full';
    // 'min' rig (Low graphics) drops the fill and underside lights and lifts the sky light to make up for them
    L.add(new THREE.HemisphereLight(new THREE.Color(th.nebulaB).lerp(new THREE.Color(0xffffff), 0.5), new THREE.Color(th.nebulaA), rig === 'min' ? 0.62 : 0.32));
    const key = new THREE.DirectionalLight(th.key, 3.2);
    key.position.set(-15, 17, 9); key.castShadow = !!quality?.shadows;
    const sc = key.shadow.camera; const ext = def.shape === 'twin' ? 16 : 14;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 60;
    key.shadow.mapSize.set(quality?.shadowSize || 2048, quality?.shadowSize || 2048);
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
    L.add(key); this.key = key;
    const rim = new THREE.DirectionalLight(th.rim, 2.2); rim.position.set(12, 6, -16); L.add(rim);
    if (rig !== 'min') {
      const fill = new THREE.DirectionalLight(th.fill, 0.9); fill.position.set(14, 4, 14); L.add(fill);
      const under = new THREE.PointLight(th.edge, 30, 40, 2); under.position.set(0, -6, 0); L.add(under);
    }
  }

  buildBridge(def) {
    const th = def.theme, o = def.offset, w = def.bridgeWidth;
    const len = o * 2 - def.radius * 0.8;
    this.bridge = new THREE.Group(); this.spin.add(this.bridge);
    this.bridgeTiles = [];
    const segs = 10; const segL = len / segs;
    const tileMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(th.edge) }, uC2: { value: new THREE.Color(th.grid) }, uTime: { value: 0 }, uWarn: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${GLSL_NOISE} uniform vec3 uC, uC2; uniform float uTime, uWarn; varying vec2 vUv;
        void main(){ vec2 g = abs(fract(vUv * vec2(3.0, 2.0)) - 0.5); float line = smoothstep(0.47, 0.5, max(g.x, g.y));
        float edge = smoothstep(0.42, 0.5, abs(vUv.y - 0.5));
        float flick = uWarn > 0.0 ? step(0.5 - uWarn * 0.45, vnoise(vec2(uTime * 18.0, vUv.x * 4.0))) : 1.0;
        vec3 c = mix(uC2 * 0.25, uC, line * 0.7 + edge) * (0.6 + 0.4 * sin(uTime * 4.0 - vUv.x * 12.0));
        float a = (0.45 + line * 0.5 + edge * 0.5) * flick;
        gl_FragColor = vec4(c * 1.6, a); }`,
    });
    this.bridgeMat = tileMat;
    for (let i = 0; i < segs; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(segL * 0.96, 0.12, w), tileMat);
      m.position.set(-len / 2 + segL * (i + 0.5), -0.05, 0);
      this.bridge.add(m); this.bridgeTiles.push({ m, vy: 0, spin: (Math.random() - 0.5) * 3, falling: false, delay: Math.abs(i - segs / 2 + 0.5) * 0.06 });
    }
    // rails
    const railMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.edge).multiplyScalar(3) });
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), railMat); r.position.set(0, 0.05, s * w / 2); this.bridge.add(r); this.bridgeTiles.push({ m: r, vy: 0, spin: (Math.random() - 0.5), falling: false, delay: 0.3 }); }
  }

  ripple(x, z, strength = 1, color = 0xffffff) {
    const i = this.ripIdx++ % MAX_RIP;
    for (const d of this.discs) {
      const U = d.mat.userData.U;
      U.uRip.value[i].set(x, z, this.t, strength);
      U.uRipCol.value[i].set(color);
    }
  }

  // view: { r, angle, bridge, bridgeWarn, danger, sd }
  update(dt, v) {
    this.t += dt; rockTime.value = this.t; this.xmas?.update(dt);
    // Ice Comet behind the menus: a matte frost so the big mirror-like glare doesn't wash out the UI;
    // in a match it eases back to the glossy ice (uniform-only change, no shader rebuild)
    if (this.iceMats?.length) {
      const k = 1 - Math.exp(-dt * 3), rough = this.menuLook ? 0.8 : 0.46, env = this.menuLook ? 0.06 : 0.55;
      for (const m of this.iceMats) { m.roughness += (rough - m.roughness) * k; m.envMapIntensity += (env - m.envMapIntensity) * k; }
    }
    const def = this.def; if (!def) return;
    const R = def.radius, r = v.r ?? R;
    this.spin.rotation.y = -(v.angle || 0);
    for (const d of this.discs) {
      const U = d.mat.userData.U;
      U.uTime.value = this.t; U.uR.value = r; U.uDanger.value = v.danger || 0; U.uSD.value = v.sd ? 1 : 0;
      U.uFlick.value = Math.max(0, U.uFlick.value - dt * 2);
      const k = r / R;
      d.isl.scale.set(k, 0.55 + 0.45 * k, k);
      for (const P of [d.pebbles, d.crystals]) if (P) { let c = P.d.length; while (c && P.d[c - 1] > r - 0.15) c--; P.m.count = c; } // the rest fell with the rim
      const I = d.island;
      I.glow.material.opacity = 0.75 + 0.25 * Math.sin(this.t * 1.3 + d.cx);
      for (let j = 0; j < I.bob.length; j++) {
        const b = I.bob[j];
        _d.position.set(b.x, b.y + Math.sin(this.t * b.sp + b.ph) * 0.35, b.z);
        _d.rotation.set(b.rx + this.t * 0.15, b.ph + this.t * 0.1, 0); _d.scale.setScalar(b.s); _d.updateMatrix();
        I.bobMesh.setMatrixAt(j, _d.matrix);
      }
      I.bobMesh.instanceMatrix.needsUpdate = true;
      d.curtain.scale.set(r, 1, r);
      d.curtain.material.uniforms.uTime.value = this.t;
      d.curtain.material.uniforms.uI.value = 0.1 + (v.danger || 0) * 0.6 + U.uFlick.value * 0.6;
    }
    // shrinking: shed chunks from the rim
    if (r < this.lastR - 0.001) {
      this.debrisAcc += (this.lastR - r) * 14 + dt * 0.5;
      for (const d of this.discs) for (; this.debrisAcc > 1; this.debrisAcc--) this.spawnDebris(d.cx, r);
      for (const d of this.discs) d.mat.userData.U.uFlick.value = Math.min(1, d.mat.userData.U.uFlick.value + dt * 4);
    }
    this.lastR = r;
    this.life?.update(dt, r, this, this.fx);
    this.updateDebris(dt);
    // bridge
    if (this.bridge) {
      this.bridgeMat.uniforms.uTime.value = this.t;
      this.bridgeMat.uniforms.uWarn.value = v.bridge > 0 ? (v.bridgeWarn || 0) : 0;
      if (v.bridge === 0 && !this.bridgeFalling) { this.bridgeFalling = true; this.bridgeFallT = 0; }
      if (v.bridge > 0 && this.bridgeFalling) this.resetBridge();
      if (this.bridgeFalling) {
        this.bridgeFallT += dt;
        for (const t of this.bridgeTiles) {
          if (this.bridgeFallT < t.delay) continue;
          t.vy -= 22 * dt; t.m.position.y += t.vy * dt; t.m.rotation.x += t.spin * dt; t.m.rotation.z += t.spin * 0.7 * dt;
        }
      }
    }
    // orbiters
    const dummy = _d;
    for (let i = 0; i < this.orbData.length; i++) {
      const o = this.orbData[i]; o.a += o.sp * dt; o.rx += dt * 0.3; o.ry += dt * 0.2;
      dummy.position.set(Math.cos(o.a) * o.d, o.y + Math.sin(this.t * 0.5 + i) * 0.3, Math.sin(o.a) * o.d);
      dummy.rotation.set(o.rx, o.ry, 0); dummy.scale.setScalar(o.s); dummy.updateMatrix();
      this.orbiters.setMatrixAt(i, dummy.matrix);
    }
    this.orbiters.instanceMatrix.needsUpdate = true;
  }

  resetBridge() {
    this.bridgeFalling = false;
    const o = this.def.offset, len = o * 2 - this.def.radius * 0.8, segs = 10, segL = len / segs;
    this.bridgeTiles.forEach((t, i) => {
      t.vy = 0; t.m.rotation.set(0, 0, 0);
      if (i < segs) t.m.position.set(-len / 2 + segL * (i + 0.5), -0.05, 0); else t.m.position.y = 0.05;
    });
  }

  spawnDebris(cx, r, k = 1) {
    if (this.debris.length >= 80) return null;
    const a = Math.random() * Math.PI * 2;
    const q = { x: cx + Math.cos(a) * r, z: Math.sin(a) * r, y: -0.1, vx: Math.cos(a) * 1.5, vz: Math.sin(a) * 1.5, vy: (1 + Math.random() * 1.5) * k, s: (0.12 + Math.random() * 0.25) * k, rx: Math.random() * 6, rv: (Math.random() - 0.5) * 8, t: 0 };
    this.debris.push(q); return q;
  }
  updateDebris(dt) {
    let n = 0;
    for (const d of this.debris) {
      d.t += dt; d.vy -= 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.rv * dt;
      if (d.y < -25) { d.dead = true; continue; }
      _d.position.set(d.x, d.y, d.z); _d.rotation.set(d.rx, d.rx * 0.7, 0); _d.scale.setScalar(d.s * Math.min(1, d.t * 6));
      _d.updateMatrix(); this.debrisMesh.setMatrixAt(n++, _d.matrix);
    }
    this.debris = this.debris.filter((d) => !d.dead);
    this.debrisMesh.count = n; this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // world-space surface position (for placing FX on rotating arena)
  clear() {
    const kill = (o) => o.traverse((c) => { c.geometry?.dispose(); if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose()); });
    for (const c of [...this.spin.children]) { kill(c); this.spin.remove(c); }
    for (const c of [...this.root.children]) { if (c !== this.spin) { kill(c); this.root.remove(c); } }
    for (const c of [...this.lights.children]) { c.dispose?.(); this.lights.remove(c); }
    this.discs = []; this.bridge = null; this.bridgeTiles = []; this.bridgeFalling = false; this.debris = [];
  }

  setShadows(on, size) {
    if (!this.key) return;
    this.key.castShadow = on;
    if (on && this.key.shadow.mapSize.x !== size) { this.key.shadow.mapSize.set(size, size); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
  }
}
const _d = new THREE.Object3D();
