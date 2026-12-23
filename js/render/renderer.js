// WebGL renderer + post-processing chain + adaptive quality.
import * as THREE from 'three';

// Never let three.js release a compiled shader program when the last material using it is disposed.
// Effects/props are created and thrown away constantly; releasing their programs made the GPU
// recompile them on the next use, which froze the game for up to seconds. The set of shaders is
// small and fixed, so keeping them all resident is the right trade.
THREE.Material.prototype.dispose = function () {};

import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const QUALITY = {
  // pr = max render scale; ss = fraction of the screen's own pixel density. Nothing ever renders more pixels than
  // the display can show (ultra = exactly native resolution), so higher tiers never burn battery on invisible detail.
  // fpsCap: frames drawn per second (low halves the GPU work on top of everything else = real battery saving)
  // matTier: 'lite' = cheap Lambert shading (no PBR), 'std' = PBR without clearcoat, 'full' = everything.
  // lightRig: 'min' = 3 lights, 'basic' = 5, 'full' = 5 + per-fighter glow lights. fxLights: hit-flash lights.
  low:    { name: 'low', pr: 1, ss: 0.5, fpsCap: 30, bloom: true, bloomScale: 0.25, shadows: false, shadowSize: 512, msaa: 0, particles: 0.35, lights: false, stars: 0.5, matTier: 'lite', lightRig: 'min', fxLights: 0 },
  medium: { name: 'medium', pr: 2, ss: 0.75, bloom: true, bloomScale: 0.5, shadows: true, shadowSize: 1024, msaa: 0, particles: 0.7, lights: false, stars: 0.75, matTier: 'std', lightRig: 'basic', fxLights: 1 },
  high:   { name: 'high', pr: 1.5, ss: 1, bloom: true, bloomScale: 0.5, shadows: true, shadowSize: 2048, msaa: 4, particles: 1, lights: true, stars: 1, matTier: 'full', lightRig: 'full', fxLights: 3 },
  ultra:  { name: 'ultra', pr: 4, ss: 1, bloom: true, bloomScale: 0.6, shadows: true, shadowSize: 4096, msaa: 4, particles: 1.2, lights: true, stars: 1.2, matTier: 'full', lightRig: 'full', fxLights: 3 },
};
export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uAberration: { value: 0 }, uVignette: { value: 1 },
    uFlash: { value: new THREE.Color(0, 0, 0) }, uGrain: { value: 0.035 }, uRes: { value: new THREE.Vector2(1, 1) },
    uSat: { value: 1.0 }, uWarp: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uAberration, uVignette, uGrain, uSat; uniform vec3 uFlash; uniform vec2 uRes; uniform vec4 uWarp;
    varying vec2 vUv;
    float sq(float x){ return x * x; }
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      // shockwave screen ripple (uWarp.xy = centre, z = radius, w = strength)
      if (uWarp.w > 0.001) {
        vec2 asp = vec2(uRes.x/uRes.y, 1.0);
        vec2 d = (uv - uWarp.xy) * asp; float r = length(d);
        float band = exp(-sq((r - uWarp.z) * 18.0));
        uv -= normalize(d + 1e-5) / asp * band * uWarp.w * 0.03;
      }
      vec2 c = uv - 0.5;
      float ab = uAberration * (0.4 + dot(c,c) * 2.5);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(l), col, uSat);
      col += uFlash;
      float v = 1.0 - smoothstep(0.25, 0.95, length(c * vec2(1.0, 0.85)));
      col *= mix(1.0, v, 0.55 * uVignette);
      col += (h(vUv * uRes + fract(uTime) * 100.0) - 0.5) * uGrain;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.0;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);
    this.q = QUALITY.high;
    this.w = 1; this.h = 1;
    this.fx = { aberration: 0, flash: new THREE.Color(0, 0, 0), warp: new THREE.Vector4(0.5, 0.5, 0, 0), sat: 1 };
    this.buildComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
  }

  buildComposer() {
    if (this.composer) this.composer.dispose?.();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa });
    this.composer = new EffectComposer(this.gl, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.9, 0.0, 1.6);
    // tight neon glow: keep the fine mips, fade the wide ones so bright parts don't haze the whole frame
    this.bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.55, 0.22, 0.08, 0.03];
    // three's blur uses sigma = kernel radius and cuts off at that radius: an almost-flat kernel, which
    // turns small bright points into soft SQUARES. Re-weight each kernel with a properly tapered Gaussian.
    for (const m of this.bloom.separableBlurMaterials) {
      const k = m.defines.KERNEL_RADIUS, sig = k / 2.4;
      m.uniforms.gaussianCoefficients.value = Array.from({ length: k }, (_, i) => Math.exp(-0.5 * i * i / (sig * sig)));
    }
    this.bloom.enabled = this.q.bloom;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
  }

  setQuality(name) {
    const q = QUALITY[name] || QUALITY.high;
    const rebuild = q.msaa !== this.q.msaa;
    this.q = q;
    this.gl.shadowMap.enabled = q.shadows;
    if (rebuild) this.buildComposer();
    this.bloom.enabled = q.bloom;
    this.resize();
    this.onQuality?.(q);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1; // CSS px -> physical screen px: the most detail the monitor can display
    const pr = Math.min(dpr * Math.min(1, this.q.ss ?? 1), this.q.pr, dpr);
    this.w = w; this.h = h;
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, false);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w * pr * this.q.bloomScale, h * pr * this.q.bloomScale);
    this.bloom.setSize(Math.max(1, w * pr * this.q.bloomScale), Math.max(1, h * pr * this.q.bloomScale));
    this.final.uniforms.uRes.value.set(w * pr, h * pr);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.onResize?.(w, h);
  }

  render(dt, t) {
    const u = this.final.uniforms;
    u.uTime.value = t;
    this.fx.aberration *= Math.exp(-6 * dt);
    this.fx.flash.multiplyScalar(Math.exp(-7 * dt));
    this.fx.warp.z += dt * 1.1; this.fx.warp.w *= Math.exp(-3.5 * dt);
    u.uAberration.value = 0.001 + this.fx.aberration;
    u.uFlash.value.copy(this.fx.flash);
    u.uWarp.value.copy(this.fx.warp);
    u.uSat.value = this.fx.sat;
    this.composer.render(dt);
  }

  // screen-space shock ripple from a world point
  shock(worldPos, strength = 1) {
    const v = worldPos.clone().project(this.camera);
    if (v.z > 1) return;
    this.fx.warp.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 0.0, Math.min(1.5, strength));
  }
}
