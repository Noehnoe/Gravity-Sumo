// Northern lights behind the menus. Each curtain is one unbroken ribbon winding across the sky, extruded upwards
// and seen from below in perspective, so it folds over itself like the real thing. It is rendered small and soft into
// a texture, then painted into the sky at the far end of the 3D scene: the planet, island and fighters all cover it.
import * as THREE from 'three';

const BRIGHT = 1.5;
const FS = `
uniform vec2 uRes; uniform float uTime, uK; uniform vec2 uMouse; uniform vec4 uWave; uniform float uShift;
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float n1(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float h2(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 dir(vec2 s){ return vec3(s.x * uRes.x / uRes.y * 0.62, 0.17 + s.y * 0.62, 1.0); } // s.y: -1 bottom .. 1 top
void main(){
  vec2 s = gl_FragCoord.xy / uRes * 2.0 - 1.0; vec3 rd = dir(s);
  if (rd.y < 0.015) { gl_FragColor = vec4(0.0); return; }
  vec3 md = dir(uMouse); vec2 mp = md.xz * (1.15 / max(md.y, 0.12)); // where the cursor points on the sky
  float jit = h2(gl_FragCoord.xy), t = uTime; vec3 col = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    float k = (float(i) + jit) / float(STEPS), y = 1.0 + k * 0.7 + k * k * 0.9; // height inside the curtain, denser near the hem
    vec2 p = rd.xz * (y / rd.y); if (p.y > 16.0) continue;
    float near = exp(-dot(p - mp, p - mp) * 0.55) * uK;
    // the wind: slow, wide bends plus a few tighter curls, the same at every height so the sheet never tears
    vec2 q = p; q.x += uShift; q.x += 0.55 * sin(p.y * 0.8 + t * 0.13); q.y += near * 0.45 * sin(t * 1.3 + p.x * 2.0);
    float bend = 0.85 * sin(q.x * 0.55 + t * 0.10) + 0.34 * sin(q.x * 1.35 - t * 0.17 + 1.3) + 0.17 * sin(q.x * 2.9 + t * 0.31 + 1.2 * sin(q.x * 0.9)) + 0.05 * sin(q.x * 7.3 - t * 0.5);
    float a = q.y - 2.5 - bend, b = q.y - 4.6 + bend * 0.8 - 0.5 * sin(q.x * 0.4 - t * 0.07), c = q.y - 7.6 - bend * 1.3;
    float w = 0.045 + 0.13 * k;
    float ra = w * w / (a * a + w * w), rb = w * w * 1.8 / (b * b + w * w * 1.8), rc = w * w * 4.0 / (c * c + w * w * 4.0);
    // fine rays: gentle streaks that run along the sheet and grow stronger towards the top
    float ray = n1(q.x * 9.0 + t * 0.35) * 0.5 + n1(q.x * 26.0 - t * 0.7) * 0.5;
    ray = mix(1.0, 0.1 + 1.8 * ray * ray + 0.3 * ray, 0.45 + 0.5 * k);
    float flow = 0.72 + 0.28 * sin(q.x * 0.7 - t * 0.33); // light drifting along it, never fully dark
    float wd = length(p - uWave.xy) - uWave.z * 5.0, wave = exp(-wd * wd * 2.5) * uWave.w; // a wave of light through all curtains
    float fall = smoothstep(0.0, 0.05, k) * (0.75 * exp(-k * 7.0) + 0.42 * exp(-k * 1.6)) * (1.0 - k);
    vec3 lo = mix(vec3(0.10, 1.0, 0.78), vec3(0.16, 0.78, 1.0), 0.5 + 0.5 * sin(q.x * 0.35 + t * 0.09));
    vec3 hue = mix(lo, vec3(0.52, 0.28, 1.0), smoothstep(0.03, 0.34, k)); hue = mix(hue, vec3(1.0, 0.22, 0.68), smoothstep(0.28, 0.8, k));
    float d = ra + rb * 0.75 + rc * 0.35;
    col += hue * d * ray * fall * (flow + near * 0.9 + wave * 2.2) * exp(-p.y * 0.06);
  }
  col *= GAIN / float(STEPS) * smoothstep(0.015, 0.16, rd.y);
  col = 1.0 - exp(-col); gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0); // to linear light, like the rest of the scene
}`;

export class Aurora {
  constructor(scene) {
    this.want = false; this.mouse = null; // set by the menus: show it?, cursor as [x, y] in -1..1 with +y up
    this.t = 40; this.k = 0; this.in = 0; this.m = [0, 0]; this.wave = new THREE.Vector4(0, 3, 9, 0); this.next = 3; this.shift = 0; this.yaw = null; this.state = 0;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.u = { uRes: { value: new THREE.Vector2(4, 4) }, uTime: { value: 0 }, uK: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uWave: { value: this.wave }, uShift: { value: 0 } };
    const quad = new THREE.PlaneGeometry(2, 2);
    this.lights = new THREE.Scene(); this.cam = new THREE.Camera();
    const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ defines: { STEPS: 44, GAIN: '30.0' }, uniforms: this.u, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FS, depthTest: false, depthWrite: false }));
    m.frustumCulled = false; this.lights.add(m);
    this.sky = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      uniforms: { tex: { value: this.rt.texture }, uA: { value: 0 }, uPx: { value: new THREE.Vector2() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }', // as far away as it gets
      fragmentShader: // a small round blur melts the sampling grain
      `uniform sampler2D tex; uniform float uA; uniform vec2 uPx; varying vec2 vUv; vec3 s(float x, float y){ return texture2D(tex, vUv + uPx * vec2(x, y)).rgb; }
      void main(){ vec3 c = s(0.0, 0.0) * 0.16 + (s(1.5, 0.5) + s(-0.5, 1.5) + s(-1.5, -0.5) + s(0.5, -1.5)) * 0.13 + (s(2.5, -1.5) + s(1.5, 2.5) + s(-2.5, 1.5) + s(-1.5, -2.5)) * 0.08; gl_FragColor = vec4(c * uA, 1.0); }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -8; this.sky.visible = false; scene.add(this.sky);
  }
  // a ring of light spreads from screen point (sx, sy), both -1..1 with +y up
  pulse(sx, sy, strength = 1) {
    const k = 1.15 / Math.max(0.12, 0.17 + sy * 0.62);
    this.wave.set(sx * (this.u.uRes.value.x / this.u.uRes.value.y) * 0.62 * k, k, 0, strength); this.str = strength;
  }
  update(dt, gl, camera) {
    this.in = Math.max(0, Math.min(1, this.in + (this.want && this.state === 2 ? dt / 1.2 : -dt / 0.4)));
    this.sky.visible = this.in > 0; this.sky.material.uniforms.uA.value = this.in * BRIGHT;
    if (!this.want && !this.in) return;
    const old = gl.getRenderTarget();
    if (this.state === 0) { // compile in the background, so the menu never waits for it
      this.state = 1; gl.setRenderTarget(this.rt); const done = () => { this.state = 2; };
      gl.compileAsync(this.lights, this.cam).then(done, done); gl.setRenderTarget(old);
    }
    if (this.state < 2) return;
    const a = camera.aspect, h = Math.round(Math.sqrt(130000 / a)), w = Math.round(h * a); if (this.rt.width !== w || this.rt.height !== h) { this.rt.setSize(w, h); this.u.uRes.value.set(w, h); this.sky.material.uniforms.uPx.value.set(1 / w, 1 / h); this.odd = false; }
    // slide along with the turning camera so it belongs to the sky
    const e = camera.matrixWorld.elements, yaw = Math.atan2(-e[8], e[10]); if (this.yaw !== null) { let d = yaw - this.yaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; if (Math.abs(d) < 0.3) this.shift += d * 3; } this.yaw = yaw;
    const f = Math.min(1, dt * 3), M = this.mouse; if (M) for (const i of [0, 1]) this.m[i] += (M[i] - this.m[i]) * f; this.k += ((M ? 1 : 0) - this.k) * f;
    this.wave.z += dt * 0.55; if ((this.next -= dt) <= 0) { this.next = 9 + Math.random() * 6; if (this.wave.z > 2) this.pulse(Math.random() < 0.5 ? -1.2 : 1.2, 0.5, 0.8); }
    this.wave.w = (this.str || 0) * Math.exp(-this.wave.z * 0.7);
    this.u.uTime.value = this.t += dt; this.u.uK.value = this.k; this.u.uMouse.value.set(this.m[0], this.m[1]); this.u.uShift.value = this.shift;
    if ((this.odd = !this.odd) === false) return; // it moves slowly: a new picture every second frame is plenty
    gl.setRenderTarget(this.rt); gl.render(this.lights, this.cam); gl.setRenderTarget(old);
  }
}
