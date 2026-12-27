// UI effects layer over the menus. Deliberately few effects, each with its own look:
//  - star field: three depth layers of floating stars that swirl out of the cursor's way and spring back
//  - button press: an ink ripple of light inside the button (CSS, from the click point)
//  - hover: a few sparks slip out of the button's edge; press: a burst from the click point (snowflakes with the Christmas look)
//  - main buttons (HOST, READY, START…): a gravity implosion, shards pulled into the click, then a pop
//  - click on empty space: one thin gravity ring
//  - behind the menus: northern lights that stir around the cursor (click the sky for a wave of light), comets that shed glitter, now and then a supernova
//  - stars near the cursor flare up into four-pointed sparkles
//  - at the cursor: a soft glow with a short, faint light trail
// plus a cursor spotlight on buttons and a gentle camera lean toward the mouse. Buttons themselves never move with the mouse.
// Purely cosmetic and local: nothing here touches the game state or the network.

const COLORS = { pink: [255, 63, 164], cyan: [46, 242, 255], violet: [166, 77, 255], gold: [255, 210, 63], white: [255, 255, 255] };
const STAR_COLORS = ['white', 'cyan', 'violet', 'white', 'pink', 'cyan', 'white', 'gold'];
const REACT = '.mbtn, .btn, .chip, .kb, .arena, .code-box, .icon-btn, .seg, .name-chip, .pc-lvl, .pc-x';
const BIG = '.mbtn.primary, .btn.primary, .btn.ready, .btn.big';
const LAYERS = [ // far → near: size, speed, how strongly the cursor pushes, how wide its reach
  { share: 0.5, size: 0.45, drift: 0.5, push: 0.45, reach: 120, alpha: 0.5 },
  { share: 0.33, size: 0.7, drift: 1, push: 1, reach: 160, alpha: 0.75 },
  { share: 0.17, size: 1.0, drift: 1.6, push: 1.7, reach: 200, alpha: 0.95 },
];

function glowSprite([r, g, b]) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, `rgba(${r},${g},${b},0.95)`);
  gr.addColorStop(0.42, `rgba(${r},${g},${b},0.3)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c;
}
function softSprite([r, g, b]) { // no bright core: for the aurora and the pointer glow
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${r},${g},${b},0.75)`); gr.addColorStop(0.35, `rgba(${r},${g},${b},0.34)`); gr.addColorStop(0.7, `rgba(${r},${g},${b},0.08)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return c;
}
function glintSprite([r, g, b]) { // four-pointed sparkle
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d'); x.translate(48, 48);
  const gr = x.createRadialGradient(0, 0, 0, 0, 0, 48);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, `rgba(${r},${g},${b},0.9)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.beginPath(); x.moveTo(0, -48);
  for (let i = 1; i <= 4; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 2; x.quadraticCurveTo(0, 0, Math.cos(a) * 48, Math.sin(a) * 48); }
  x.fill(); return c;
}
function flakeSprite() { // six-armed snowflake
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'); x.translate(32, 32); x.lineCap = 'round'; x.strokeStyle = '#f4faff'; x.shadowColor = '#8fdcff'; x.shadowBlur = 5; x.lineWidth = 3.2;
  for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -26); x.moveTo(-7, -23); x.lineTo(0, -16); x.lineTo(7, -23); x.moveTo(-5, -14); x.lineTo(0, -9); x.lineTo(5, -14); x.stroke(); }
  return c;
}
const rgba = (k, a) => { const [r, g, b] = COLORS[k] || COLORS.white; return `rgba(${r},${g},${b},${a})`; };

export class UIFx {
  // active(): true while menus or a modal are showing (not during play); lowFx(): battery saver
  constructor(ui, { active, lowFx, onPointer, aurora, onHover }) {
    this.onHover = onHover; this.sparks = []; this.flake = flakeSprite(); this.hoverT = 0;
    this.ui = ui; this.active = active; this.lowFx = lowFx; this.onPointer = onPointer; this.aurora = aurora; // aurora(): the northern lights in the 3D sky (render/aurora.js)
    this.reduced = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // two layers: the star field behind the menus, click effects in front of them
    this.cv = document.createElement('canvas'); this.cv.className = 'uifx uifx-back';
    this.cf = document.createElement('canvas'); this.cf.className = 'uifx uifx-front';
    for (const c of [this.cv, this.cf]) { c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c); }
    this.x = this.cv.getContext('2d'); this.xf = this.cf.getContext('2d');
    this.sprites = {}; this.soft = {}; for (const k in COLORS) { this.sprites[k] = glowSprite(COLORS[k]); this.soft[k] = softSprite(COLORS[k]); }
    this.glints = {}; for (const k in COLORS) this.glints[k] = glintSprite(COLORS[k]);
    this.dust = []; this.novas = []; this.novaT = 4;
    this.shards = []; this.rings = []; this.stars = []; this.trail = []; this.comets = []; this.cometT = 1.2; this.t = 0; this.glowK = 0; this.glowS = 1;
    this.mouse = null; this.mv = { x: 0, y: 0 }; this.last = performance.now(); this.wasDrawing = false;
    this.resize(); addEventListener('resize', () => this.resize());
    this.bind();
    const loop = (t) => { requestAnimationFrame(loop); const cap = document.body.classList.contains('saver') ? 30 : 60; if (t - this.last >= 1000 / cap - 3) this.frame(t); };
    requestAnimationFrame(loop);
  }
  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.w = innerWidth; this.h = innerHeight;
    for (const c of [this.cv, this.cf]) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
    const n = this.reduced ? 0 : Math.round(Math.min(30, Math.max(12, (this.w * this.h) / 40000)));
    this.stars = [];
    LAYERS.forEach((L, li) => { for (let i = 0; i < Math.round(n * L.share); i++) this.stars.push(this.newStar(li, true)); });
  }
  newStar(li, anywhere) {
    const L = LAYERS[li];
    return { li, x: Math.random() * this.w, y: anywhere ? Math.random() * this.h : this.h + 12,
      vx: (Math.random() - 0.5) * 5 * L.drift, vy: -(3 + Math.random() * 8) * L.drift,
      s: L.size * (0.7 + Math.random() * 0.6), c: STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0],
      tw: Math.random() * 6.28, tws: 1.5 + Math.random() * 2.5, ox: 0, oy: 0, ovx: 0, ovy: 0 };
  }

  bind() {
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const p = { x: e.clientX, y: e.clientY };
      if (this.mouse) { this.mv.x = p.x - this.mouse.x; this.mv.y = p.y - this.mouse.y; }
      this.mouse = p;
      this.onPointer?.((p.x / this.w) * 2 - 1, (p.y / this.h) * 2 - 1);
      this.react(e);
    }, { passive: true });
    document.addEventListener('mouseleave', () => { this.mouse = null; this.trail.length = 0; this.onPointer?.(0, 0); });
    addEventListener('pointerdown', (e) => {
      if (!this.active()) return;
      const el = e.target.closest?.(REACT);
      if (el && !el.disabled) { this.ripple(el, e); this.burst(e.clientX, e.clientY); if (el.matches(BIG) && !this.reduced) this.implode(e.clientX, e.clientY, el.classList.contains('ready') ? 'gold' : 'pink'); }
      else if (!el && !e.target.closest?.('input, select, label, a')) this.rings.push({ x: e.clientX, y: e.clientY, t: 0, life: 0.7, max: 90, c: 'cyan' }), this.aurora()?.pulse(e.clientX / this.w * 2 - 1, 1 - e.clientY / this.h * 2, 1.2);
      // touch: a tap also scatters the stars around it
      if (e.pointerType !== 'mouse') this.scatter(e.clientX, e.clientY, 220, 380);
    }, { passive: true });
  }
  // the spotlight layer doubles as the ripple's clipping box (it has the element's rounded corners)
  spotOf(el) {
    let s = el.querySelector(':scope > .spot');
    if (!s) { s = document.createElement('i'); s.className = 'spot'; el.appendChild(s); }
    return s;
  }
  ripple(el, e) {
    const s = this.spotOf(el), r = el.getBoundingClientRect();
    const d = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
    const rp = document.createElement('i'); rp.className = 'ripple';
    rp.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;width:${d}px;height:${d}px`;
    s.appendChild(rp); setTimeout(() => rp.remove(), 700);
  }
  // shards fall into the click point, then a bright ring pops out of it
  implode(x, y, c) {
    const n = this.lowFx() ? 8 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + Math.random() * 0.3, d = 70 + Math.random() * 50;
      this.shards.push({ x, y, a, d0: d, t: 0, life: 0.32 + Math.random() * 0.08, c: i % 2 ? c : 'white' });
    }
    this.rings.push({ x, y, t: -0.3, life: 0.55, max: 120, c, bold: true });
    setTimeout(() => this.scatter(x, y, 260, 520), 300);
  }
  spark(x, y, vx, vy, s, life) {
    if (this.sparks.length > 90) this.sparks.shift();
    const snow = document.body.classList.contains('xmas') && Math.random() < 0.65;
    this.sparks.push({ x, y, vx, vy, s: snow ? s * 1.25 : s, life, t: 0, a: Math.random() * 6.28, w: (Math.random() - 0.5) * 5, im: snow ? this.flake : this.glints[STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0]], snow });
  }
  // press: a small fountain from the click point
  burst(x, y) {
    if (this.reduced || this.lowFx()) return;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283 + Math.random() * 0.4, v = 90 + Math.random() * 190; this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v - 50, 5 + Math.random() * 6, 0.5 + Math.random() * 0.45); }
  }
  // hover: a few sparks leave the button all around its edge
  edge(el) {
    const r = el.getBoundingClientRect(), n = Math.round(Math.min(11, 5 + r.width / 60)), P = 2 * (r.width + r.height);
    for (let i = 0; i < n; i++) {
      let d = ((i + Math.random()) / n) * P, x, y, nx = 0, ny = 0;
      if (d < r.width) { x = r.left + d; y = r.top; ny = -1; } else if ((d -= r.width) < r.height) { x = r.right; y = r.top + d; nx = 1; }
      else if ((d -= r.height) < r.width) { x = r.right - d; y = r.bottom; ny = 1; } else { x = r.left; y = r.bottom - (d - r.width); nx = -1; }
      const v = 26 + Math.random() * 40; this.spark(x, y, nx * v + (Math.random() - 0.5) * 30, ny * v - 12, 3.5 + Math.random() * 4, 0.5 + Math.random() * 0.4);
    }
  }
  drawSparks(x, dt) {
    const damp = Math.exp(-dt * 2.6);
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i], k = (p.t += dt) / p.life; if (k >= 1) { this.sparks.splice(i, 1); continue; }
      p.vx *= damp; p.vy = p.vy * damp + (p.snow ? 90 : 150) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.w * dt;
      const s = p.s * Math.min(1, p.t * 14) * (1 - k * 0.45);
      x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.globalAlpha = Math.min(1, (1 - k) * 1.7); x.drawImage(p.im, -s, -s, s * 2, s * 2); x.restore();
    }
    x.globalAlpha = 1;
  }
  // a shove for every star near (x, y): used by taps and by the implosion's pop
  scatter(x, y, reach, power) {
    for (const p of this.stars) {
      const dx = p.x + p.ox - x, dy = p.y + p.oy - y, d = Math.hypot(dx, dy);
      if (d < reach && d > 0.1) { const k = (1 - d / reach) * power * LAYERS[p.li].push; p.ovx += (dx / d) * k; p.ovy += (dy / d) * k; }
    }
  }
  // spotlight, sparks and a soft sound on the element under the cursor
  react(e) {
    const el = e.target.closest?.(REACT);
    if (el !== this.spotEl) {
      const old = this.spotEl;
      if (old) old.classList.remove('spot-on');
      this.spotEl = el;
      if (el) {
        this.spotOf(el); el.classList.add('spot-on');
        const now = performance.now();
        if (!el.disabled && this.active() && now - this.hoverT > 70) { this.hoverT = now; this.onHover?.(el); if (!this.reduced && !this.lowFx()) this.edge(el); }
      }
    }
    if (el) {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
  }

  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    const on = this.active() && !document.hidden && !this.lowFx();
    const low0 = this.lowFx(), au = this.aurora(), m = this.mouse;
    if (au) { au.want = on && !this.reduced; au.mouse = m && [m.x / this.w * 2 - 1, 1 - m.y / this.h * 2]; }
    if (low0) { this.shards.length = 0; this.rings.length = 0; this.sparks.length = 0; } // battery saver: the effects layer is off entirely
    const busy = this.shards.length || this.rings.length || this.sparks.length;
    if (!on && !busy) { if (this.wasDrawing) { for (const x of [this.x, this.xf]) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.cv.width, this.cv.height); } this.wasDrawing = false; } return; }
    this.wasDrawing = true;
    const low = this.lowFx();
    for (const c of [this.x, this.xf]) { c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h); c.globalCompositeOperation = 'lighter'; }
    if (on) { this.t += dt; this.drawNovas(dt); this.drawComets(dt); this.drawDust(dt); this.drawStars(dt, low); this.drawCursor(dt); }
    this.x.globalAlpha = 1; this.x.globalCompositeOperation = 'source-over';
    const x = this.xf;
    // gravity rings (the bold one is the implosion's pop, it waits for the shards to land)
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; if (r.t < 0) continue;
      const k = r.t / r.life; if (k >= 1) { this.rings.splice(i, 1); continue; }
      const e = 1 - (1 - k) ** 3, rad = 3 + r.max * e;
      x.globalAlpha = 1; x.strokeStyle = rgba(r.c, (1 - k) * (r.bold ? 0.95 : 0.55)); x.lineWidth = r.bold ? 4 * (1 - k) + 1 : 1.5;
      x.beginPath(); x.arc(r.x, r.y, rad, 0, 6.283); x.stroke();
      if (r.bold) { x.strokeStyle = rgba('white', (1 - k) * 0.6); x.lineWidth = 1; x.beginPath(); x.arc(r.x, r.y, rad * 0.62, 0, 6.283); x.stroke(); }
    }
    // implosion shards: thin diamonds that accelerate into the centre and vanish there
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i]; s.t += dt; const k = s.t / s.life;
      if (k >= 1) { this.shards.splice(i, 1); continue; }
      const d = s.d0 * (1 - k * k), px = s.x + Math.cos(s.a) * d, py = s.y + Math.sin(s.a) * d;
      x.save(); x.translate(px, py); x.rotate(s.a); x.globalAlpha = Math.min(1, 0.3 + k);
      x.fillStyle = rgba(s.c, 0.95); const L = 10 + 10 * k;
      x.beginPath(); x.moveTo(-L, 0); x.lineTo(0, -1.6); x.lineTo(L * 0.4, 0); x.lineTo(0, 1.6); x.closePath(); x.fill();
      x.restore();
    }
    this.drawSparks(x, dt);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }

  // every so often a star goes supernova: flash, sparkle, a soft shell, and a shove for the stars around it
  drawNovas(dt) {
    const x = this.x;
    if (!this.reduced && (this.novaT -= dt) <= 0) {
      this.novaT = 7 + Math.random() * 6;
      const n = { x: this.w * (0.08 + Math.random() * 0.84), y: this.h * (0.08 + Math.random() * 0.5), t: 0, c: ['cyan', 'pink', 'gold'][(Math.random() * 3) | 0] };
      this.novas.push(n); this.scatter(n.x, n.y, 240, 300);
      for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, v = 40 + Math.random() * 110; this.puff(n.x, n.y, Math.cos(a) * v, Math.sin(a) * v, n.c, 1.1); }
    }
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i], k = (n.t += dt) / 1.8; if (k >= 1) { this.novas.splice(i, 1); continue; }
      const up = Math.min(1, n.t / 0.18), fade = (1 - k) ** 2, z = Math.min(1, 0.35 + this.w / 1900), R = (30 + 130 * (1 - (1 - k) ** 3)) * z, g = 95 * z * up * (1 - k * 0.6);
      x.globalAlpha = 0.5 * up * fade; x.drawImage(this.soft[n.c], n.x - R, n.y - R, R * 2, R * 2);
      x.globalAlpha = up * fade; x.drawImage(this.glints[n.c], n.x - g, n.y - g, g * 2, g * 2);
    }
    x.globalAlpha = 1;
  }
  // glitter: tiny sparkles that slow down, sink a little and twinkle out
  puff(x, y, vx, vy, c, life) { if (this.dust.length < 70) this.dust.push({ x, y, vx, vy, c, t: 0, life: life * (0.6 + Math.random() * 0.6), s: 3 + Math.random() * 5, p: Math.random() * 6 }); }
  drawDust(dt) {
    const x = this.x, damp = Math.exp(-dt * 1.8);
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const d = this.dust[i], k = (d.t += dt) / d.life; if (k >= 1) { this.dust.splice(i, 1); continue; }
      d.vx *= damp; d.vy = d.vy * damp + 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      const s = d.s * (1 - k * 0.5); x.globalAlpha = (1 - k) * (0.6 + 0.4 * Math.sin(d.t * 16 + d.p));
      x.drawImage(this.glints[d.c], d.x - s, d.y - s, s * 2, s * 2);
    }
    x.globalAlpha = 1;
  }
  // a comet crosses the sky every few seconds; the cursor's gravity bends its path
  drawComets(dt) {
    const x = this.x, m = this.mouse;
    if (!this.reduced && (this.cometT -= dt) <= 0) {
      this.cometT = 2.6 + Math.random() * 3; const left = Math.random() < 0.5, v = 420 + Math.random() * 260, a = 0.25 + Math.random() * 0.35;
      this.comets.push({ x: left ? -40 : this.w + 40, y: Math.random() * this.h * 0.55, vx: (left ? 1 : -1) * Math.cos(a) * v, vy: Math.sin(a) * v, c: ['cyan', 'gold', 'pink'][(Math.random() * 3) | 0], pts: [] });
    }
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      if (m) { const dx = m.x - c.x, dy = m.y - c.y, d = Math.hypot(dx, dy); if (d < 320 && d > 8) { const g = (1 - d / 320) * 1500 * dt; c.vx += (dx / d) * g; c.vy += (dy / d) * g; } }
      c.x += c.vx * dt; c.y += c.vy * dt; c.pts.push(c.x, c.y); if (c.pts.length > 44) c.pts.splice(0, 2);
      if (c.x < -400 || c.x > this.w + 400 || c.y > this.h + 400 || c.y < -400) { this.comets.splice(i, 1); continue; }
      if (Math.random() < dt * 26) this.puff(c.x, c.y, c.vx * 0.12 + (Math.random() - 0.5) * 50, c.vy * 0.12 + (Math.random() - 0.5) * 50, Math.random() < 0.4 ? 'white' : c.c, 1);
      this.ribbon(x, c.pts, c.c, 3.2, 0.75);
      x.globalAlpha = 1; x.drawImage(this.sprites[c.c], c.x - 13, c.y - 13, 26, 26);
    }
  }
  // tapered line through pts [x,y,x,y…]: thin and clear at the old end, full at the new one
  ribbon(x, pts, c, w, a) {
    const n = pts.length / 2; x.strokeStyle = rgba(c, 1); x.lineCap = 'round';
    for (let i = 1; i < n; i++) { const k = i / n; x.globalAlpha = a * k * k; x.lineWidth = Math.max(0.4, w * k); x.beginPath(); x.moveTo(pts[i * 2 - 2], pts[i * 2 - 1]); x.lineTo(pts[i * 2], pts[i * 2 + 1]); x.stroke(); }
    x.globalAlpha = 1;
  }
  // soft glow around the pointer plus a short faint trail behind it
  drawCursor(dt) {
    const x = this.xf, m = this.mouse, T = this.trail;
    if (m) T.push(m.x, m.y); if (T.length > 22 || (!m && T.length)) T.splice(0, 2);
    if (T.length > 4 && !this.reduced) this.ribbon(x, T, 'violet', 3, 0.4);
    this.glowK += ((m ? 1 : 0) - this.glowK) * Math.min(1, dt * 8); if (!m) return;
    this.glowS += ((this.spotEl ? 1.35 : 1) - this.glowS) * Math.min(1, dt * 10); // swells over a button
    const r = 46 * this.glowS * (1 + 0.05 * Math.sin(this.t * 3));
    x.globalAlpha = 0.5 * this.glowK; x.drawImage(this.soft.violet, m.x - r, m.y - r, r * 2, r * 2);
    x.globalAlpha = 0.45 * this.glowK; x.drawImage(this.soft.cyan, m.x - r * 0.5, m.y - r * 0.5, r, r); x.globalAlpha = 1;
  }

  drawStars(dt, low) {
    const x = this.x, m = this.mouse;
    // how fast the cursor is moving: a quick swipe shoves harder (and leaves a wake), a still cursor just parts them
    const sp = Math.min(1.5, Math.hypot(this.mv.x, this.mv.y) / 30); this.mv.x *= 0.85; this.mv.y *= 0.85;
    const damp = Math.exp(-dt * 3.2), spring = 9;
    for (let i = 0; i < this.stars.length; i++) {
      const p = this.stars[i], L = LAYERS[p.li];
      if (low && i % 2) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.tw += dt * p.tws;
      if (m) {
        const dx = p.x + p.ox - m.x, dy = p.y + p.oy - m.y, d = Math.hypot(dx, dy), R = L.reach * (1 + sp * 0.35);
        if (d < R && d > 0.1) {
          const k = (1 - d / R) ** 2 * L.push * (900 + sp * 1400) * dt;
          // push outward plus a sideways swirl, so stars curl around the cursor instead of just fleeing
          p.ovx += (dx / d) * k - (dy / d) * k * 0.45; p.ovy += (dy / d) * k + (dx / d) * k * 0.45;
          p.ovx += this.mv.x * (1 - d / R) * 0.6 * L.push; p.ovy += this.mv.y * (1 - d / R) * 0.6 * L.push;
        }
      }
      // a soft spring pulls every star back to its drifting home
      p.ovx = (p.ovx - p.ox * spring * dt) * damp; p.ovy = (p.ovy - p.oy * spring * dt) * damp;
      p.ox += p.ovx * dt; p.oy += p.ovy * dt;
      if (p.y < -20) Object.assign(p, this.newStar(p.li, false));
      if (p.x < -20) p.x = this.w + 20; else if (p.x > this.w + 20) p.x = -20;
      const px = p.x + p.ox, py = p.y + p.oy, v = Math.hypot(p.ovx, p.ovy);
      const a = L.alpha * (0.55 + 0.45 * Math.sin(p.tw)), s = 9 * p.s * (1 + Math.min(0.6, v / 600));
      x.globalAlpha = a;
      if (v > 140 && !low) { // fast stars stretch into short streaks along their motion
        const ux = p.ovx / v, uy = p.ovy / v, len = Math.min(26, v / 22) * p.s;
        x.strokeStyle = rgba(p.c, a * 0.7); x.lineWidth = 1.4 * p.s; x.beginPath(); x.moveTo(px, py); x.lineTo(px - ux * len, py - uy * len); x.stroke();
      }
      x.drawImage(this.sprites[p.c], px - s, py - s, s * 2, s * 2);
      // near the cursor a star flares into a sparkle; the closest layer also glints by itself at the top of its twinkle
      const md = m ? Math.hypot(px - m.x, py - m.y) : 1e9, hot = Math.max(0, 1 - md / 280);
      p.hot = (p.hot || 0) + (hot - (p.hot || 0)) * Math.min(1, dt * 7);
      const gl = Math.max(p.hot, p.li === 2 ? Math.max(0, Math.sin(p.tw) - 0.6) * 1.6 : 0);
      if (gl > 0.03) { const g = (10 + 20 * gl) * (0.6 + p.s * 0.5); x.globalAlpha = Math.min(1, gl * 1.3); x.drawImage(this.glints[p.c], px - g, py - g, g * 2, g * 2); }
    }
  }
}
