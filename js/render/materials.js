// Shared material builders: neon rim-lit PBR, additive glow, soft sprite textures.
import * as THREE from 'three';

// MeshStandard/Physical with a fresnel rim term and a hit-flash term injected into emissive.
// Material quality follows the graphics setting (set before fighters / arenas are built):
// 'full' = Physical + Standard PBR, 'std' = Standard only (no clearcoat/sheen), 'lite' = Lambert (cheapest lit shading).
let MAT_TIER = 'full';
export function setMatTier(t) { MAT_TIER = t || 'full'; }
export const matTier = () => MAT_TIER;
// plain lit material for small parts (pupils, mouths, trims) that follows the tier too
export function stdMat(p) {
  if (MAT_TIER !== 'lite') return new THREE.MeshStandardMaterial(p);
  const { roughness, metalness, envMapIntensity, ...rest } = p; return new THREE.MeshLambertMaterial(rest);
}

export function neonMat(o = {}) {
  const lite = MAT_TIER === 'lite', phys = !!o.physical && MAT_TIER === 'full';
  const common = {
    color: o.color ?? 0xffffff, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat,
  };
  const m = lite ? new THREE.MeshLambertMaterial(common)
    : new (phys ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ ...common, roughness: o.roughness ?? 0.35, metalness: o.metalness ?? 0.05, envMapIntensity: o.env ?? 1 });
  if (lite && (o.metalness ?? 0) > 0.5) m.color.multiplyScalar(0.75); // metals read darker without reflections
  if (phys) { m.clearcoat = o.clearcoat ?? 0.8; m.clearcoatRoughness = o.clearcoatRoughness ?? 0.15; if (o.sheen) { m.sheen = o.sheen; m.sheenColor = new THREE.Color(o.sheenColor ?? 0xffffff); } if (o.iridescence) m.iridescence = o.iridescence; }
  if (o.depthWrite === false) m.depthWrite = false;
  const rim = new THREE.Color(o.rim ?? 0xffffff).multiplyScalar(o.rimStrength ?? 1.2);
  m.userData.uRim = { value: rim };
  m.userData.uRimPow = { value: o.rimPower ?? 2.6 };
  m.userData.uFlash = { value: new THREE.Color(0, 0, 0) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = m.userData.uRim; sh.uniforms.uRimPow = m.userData.uRimPow; sh.uniforms.uFlash = m.userData.uFlash;
    sh.fragmentShader = 'uniform vec3 uRim;\nuniform float uRimPow;\nuniform vec3 uFlash;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rimF = pow(max(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 0.0), uRimPow);
      totalEmissiveRadiance += uRim * rimF + uFlash;`);
  };
  const ck = 'neon' + (lite ? 'L' : phys ? 'P' : 'S');
  m.customProgramCacheKey = () => ck;
  return m;
}

export function glowMat(color, intensity = 2, o = {}) {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(intensity), transparent: o.transparent ?? false, opacity: o.opacity ?? 1,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: o.depthWrite ?? !o.additive,
    side: o.side ?? THREE.FrontSide, toneMapped: true,
  });
}

let _soft = null;
export function softTexture() {
  if (_soft) return _soft;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _soft = new THREE.CanvasTexture(c); _soft.colorSpace = THREE.SRGBColorSpace; return _soft;
}
let _shadow = null;
export function blobShadowTexture() {
  if (_shadow) return _shadow;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _shadow = new THREE.CanvasTexture(c); return _shadow;
}

export function glowSprite(color, size, intensity = 1.5, opacity = 1) {
  const m = new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(color).multiplyScalar(intensity), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
}

// Replace zero/NaN normals produced by degenerate triangles (poles, ring centres) — they become NaN in shaders.
export function fixNormals(geo, fx = 0, fy = 1, fz = 0) {
  const n = geo.attributes.normal; if (!n) return geo;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z);
    if (!(l > 1e-6) || !isFinite(l)) n.setXYZ(i, fx, fy, fz); else if (Math.abs(l - 1) > 1e-3) n.setXYZ(i, x / l, y / l, z / l);
  }
  n.needsUpdate = true; return geo;
}

// GLSL snippets reused across custom shaders
export const GLSL_NOISE = /* glsl */`
float sq(float x){ return x * x; }
float ss(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); vec3 u = f*f*(3.0-2.0*f);
  float a = mix(mix(hash13(i), hash13(i+vec3(1,0,0)), u.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), u.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vnoise3(p); p = p * 2.01 + 11.7; a *= 0.5; } return s; }
`;
