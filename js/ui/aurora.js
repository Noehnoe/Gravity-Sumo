// Northern lights behind the menus. Each curtain is one unbroken ribbon winding across the sky, extruded upwards
// and seen from below in perspective, so it folds over itself like the real thing. A small WebGL canvas (never
// added to the page) renders it soft and low-res; the effects layer stretches it over the sky.
const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `precision highp float;
uniform vec2 uRes; uniform float uTime, uK; uniform vec2 uMouse; uniform vec4 uWave;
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
    vec2 q = p; q.x += 0.55 * sin(p.y * 0.8 + t * 0.13); q.y += near * 0.45 * sin(t * 1.3 + p.x * 2.0);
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
  col = 1.0 - exp(-col); col += (h2(gl_FragCoord.yx + 7.0) - 0.5) / 255.0; col = max(col, 0.0);
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
}`;

export class Aurora {
  constructor() {
    this.cv = document.createElement('canvas'); this.ready = false; this.k = 0; this.wave = [0, 3, 9, 0]; this.next = 3; this.m = [0, 0];
    const gl = this.gl = this.cv.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl) return;
    this.cv.addEventListener('webglcontextlost', () => { this.gl = null; this.ready = false; });
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    this.prog = gl.createProgram(); gl.attachShader(this.prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(this.prog, sh(gl.FRAGMENT_SHADER, '#define STEPS 44\n#define GAIN 30.0\n' + FS)); gl.linkProgram(this.prog);
  }
  resize(w, h) { const k = Math.sqrt(130000 / (w * h)); this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); }
  finish() { // called once the driver is done compiling (it works in the background, so the menu never waits for it)
    const gl = this.gl, P = this.prog; this.prog = null;
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) { this.gl = null; return; }
    gl.useProgram(P); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(P, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['uRes', 'uTime', 'uK', 'uMouse', 'uWave']) this.u[n] = gl.getUniformLocation(P, n);
    this.ready = true; this.in = 0;
  }
  // a ring of light spreads from screen point (sx, sy), both -1..1 with +y up
  pulse(sx, sy, strength = 1) {
    const y = Math.max(0.12, 0.17 + sy * 0.62), k = 1.15 / y;
    this.wave = [sx * (this.cv.width / this.cv.height) * 0.62 * k, k, 0, strength];
  }
  // mouse: null or [x, y] in -1..1, +y up. Returns the canvas to draw, or null while it isn't available
  render(dt, t, mouse) {
    const gl = this.gl; if (!gl) return null;
    if (!this.ready) { if (!this.par || gl.getProgramParameter(this.prog, this.par.COMPLETION_STATUS_KHR)) this.finish(); if (!this.ready) return null; }
    const f = Math.min(1, dt * 3); if (mouse) for (const i of [0, 1]) this.m[i] += (mouse[i] - this.m[i]) * f; this.k += ((mouse ? 1 : 0) - this.k) * f;
    this.wave[2] += dt * 0.55; if ((this.next -= dt) <= 0) { this.next = 9 + Math.random() * 6; if (this.wave[2] > 2) this.pulse(Math.random() < 0.5 ? -1.2 : 1.2, 0.5, 0.8); }
    this.in = Math.min(1, this.in + dt / 1.2);
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.uniform2f(this.u.uRes, this.cv.width, this.cv.height); gl.uniform1f(this.u.uTime, t + 40); gl.uniform1f(this.u.uK, this.k);
    gl.uniform2f(this.u.uMouse, this.m[0], this.m[1]); gl.uniform4f(this.u.uWave, this.wave[0], this.wave[1], this.wave[2], this.wave[3] * Math.exp(-this.wave[2] * 0.7));
    gl.drawArrays(gl.TRIANGLES, 0, 3); return this.cv;
  }
}
