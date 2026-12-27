// Snow on the title: finds the real top edge of every letter and lets snow settle on it, with icicles hanging
// from the undersides and a Santa hat on the last letter. Redrawn only when the size or font changes.
import { rng } from '../core/util.js';

const HAT = '<svg class="santa" viewBox="0 0 100 84" aria-hidden="true"><path d="M14 62C18 28 44 6 66 10c14 3 24 14 25 30l-9 3C76 34 70 32 66 34c6 8 9 18 10 28Z" fill="#e3263b"/><path d="M14 62C18 28 44 6 66 10 48 14 34 34 32 62Z" fill="#ff5265"/><path d="M66 34c6 8 9 18 10 28H62c2-12 2-20 4-28Z" fill="#a8142a"/><rect x="6" y="56" width="78" height="20" rx="10" fill="#fff"/><path d="M9 68c2 6 6 8 12 8h50c6 0 11-3 12-8-22 5-52 5-74 0Z" fill="#cfe0f5"/><circle cx="88" cy="45" r="10" fill="#fff"/><path d="M80 50c3 6 12 7 17 0 0 0-2 8-9 8s-9-5-8-8Z" fill="#cfe0f5"/></svg>';

function cap(el, seed, icicles) {
  const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), ch = el.textContent, dpr = Math.min(2, devicePixelRatio || 1), W = el.offsetWidth, H = el.offsetHeight; if (!W || !fs) return;
  let c = el.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); c.className = 'cap'; el.appendChild(c); }
  const pad = Math.ceil(fs * 0.3), w = Math.ceil(W + pad * 2), h = Math.ceil(H + pad * 2);
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.cssText = `left:${-pad}px;top:${-pad}px;width:${w}px;height:${h}px`;
  const x = c.getContext('2d', { willReadFrequently: true }); x.scale(dpr, dpr); x.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`; x.textBaseline = 'alphabetic';
  const m = x.measureText('H'), base = pad + (H + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2; x.fillText(ch, pad, base);
  const d = x.getImageData(0, 0, c.width, c.height).data, CW = c.width, CH = c.height, ink = (i, j) => d[(j * CW + i) * 4 + 3] > 110; x.clearRect(0, 0, w, h);
  // top edge per column, then split into ledges wherever it jumps
  const step = fs * 0.05 * dpr, runs = []; let run = null, prev = -1;
  for (let i = 0; i < CW; i++) { let t = -1; for (let j = 0; j < CH; j++) if (ink(i, j)) { t = j; break; } if (t < 0 || (prev >= 0 && Math.abs(t - prev) > step)) run = null; if (t >= 0) { if (!run) runs.push(run = []); run.push([i / dpr, t / dpr]); } prev = t; }
  const r = rng(seed), capTop = Math.min(...runs.flat().map((p) => p[1]), 1e9);
  for (const R of runs) {
    const L = R.length / dpr; if (L < fs * 0.05 || R[0][1] > capTop + fs * 0.5) continue; // only what the sky can reach
    const n = R.length, T = Math.min(fs * 0.13, L * 0.45), a = r() * 6, b = r() * 6, top = [], bot = [];
    for (let i = 0; i < n; i += Math.max(1, dpr)) { const u = i / (n - 1 || 1), [px, py] = R[Math.floor(i)], e = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.96 + 0.02))), 0.45), q = px / fs;
      top.push([px, py - T * e * (0.72 + 0.2 * Math.sin(q * 9 + a) + 0.12 * Math.sin(q * 21 + b))]); bot.push([px, py + fs * (0.035 + 0.03 * Math.sin(q * 26 + b) + 0.018 * Math.sin(q * 47 + a)) * (0.4 + 0.6 * e)]); }
    const [x0, y0] = R[0], [x1, y1] = R[n - 1], o = fs * 0.028; x.beginPath(); x.moveTo(x0 - o, y0 + o); for (const p of top) x.lineTo(...p); x.lineTo(x1 + o, y1 + o); for (const p of bot.reverse()) x.lineTo(...p); x.closePath();
    const g = x.createLinearGradient(0, y0 - T, 0, y0 + fs * 0.08); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#eef6ff'); g.addColorStop(1, '#a9c8ee');
    x.shadowColor = 'rgba(20,30,80,.55)'; x.shadowBlur = fs * 0.03 * dpr; x.shadowOffsetY = fs * 0.018 * dpr; x.fillStyle = g; x.fill(); x.shadowColor = 'transparent';
  }
  if (!icicles) return;
  // icicles under the letter's lowest edge
  for (let px = pad + fs * 0.08; px < pad + W - fs * 0.05; px += fs * (0.07 + r() * 0.12)) {
    const i = Math.round(px * dpr); let b = -1; for (let j = CH - 1; j > 0; j--) if (ink(i, j)) { b = j / dpr; break; } if (b < base - fs * 0.06 || r() < 0.3) continue;
    const l = fs * (0.05 + r() * 0.12), k = fs * 0.018, g = x.createLinearGradient(0, b, 0, b + l); g.addColorStop(0, '#f4faff'); g.addColorStop(1, 'rgba(150,215,255,.55)'); x.fillStyle = g; x.beginPath(); x.moveTo(px - k, b - 1); x.quadraticCurveTo(px - k * 0.3, b + l * 0.5, px, b + l); x.quadraticCurveTo(px + k * 0.3, b + l * 0.5, px + k, b - 1); x.fill();
  }
}
export function snowTitle(logo) {
  const draw = () => { if (!document.body.classList.contains('xmas')) return; logo.querySelectorAll('.l1 i').forEach((e, i) => cap(e, i + 3, false)); logo.querySelectorAll('.l2 i').forEach((e, i) => cap(e, i + 20, true)); };
  logo.querySelector('.l2 i:last-of-type').insertAdjacentHTML('beforeend', HAT);
  let q = 0; const later = () => { cancelAnimationFrame(q); q = requestAnimationFrame(draw); };
  later(); document.fonts?.ready.then(later); addEventListener('resize', later);
  new MutationObserver(() => { if (document.body.classList.contains('xmas') && !logo.querySelector('.cap')) later(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
