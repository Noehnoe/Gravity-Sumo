import { t } from '../core/i18n.js';
const T = (key, tag, attrs = '') => `<${tag}${attrs} data-t="${key}">${t(key)}</${tag}>`, AL = (key) => `aria-label="${t(key)}" data-tl="${key}"`;
// On-screen touch controls: floating joystick (left), PULSE (hold to charge) + DASH (right).
export class TouchControls {
  constructor(root, input) {
    this.root = root; this.input = input;
    this.stick = null; this.pulseId = null;
    root.innerHTML = `
      <div class="tc-zone"></div>
      <div class="tc-stick"><div class="tc-base"></div><div class="tc-knob"></div></div>
      ${T('hud.drag', 'div', ' class="tc-hint"')}
      <button class="tc-btn tc-dash" ${AL('hud.dash')}><span class="tc-ring"></span>${T('hud.dash', 'b')}</button>
      <button class="tc-btn tc-abil" ${AL('hud.ability')}><span class="tc-ring"></span><b>★</b><small class="tc-an">${t('hud.ability')}</small></button>
      <button class="tc-btn tc-pulse" ${AL('hud.pulse')}><span class="tc-ring"></span><span class="tc-charge"></span>${T('hud.pulse', 'b')}${T('hud.charge', 'small')}</button>
      <div class="tc-emo"><button class="tc-emo-open" ${AL('hud.dances')}>🕺</button><div class="tc-emo-list">${[1, 2, 3, 4].map((i) => T('emo.' + i, 'button', ` data-e="${i}"`)).join('')}</div></div>`;
    this.zone = root.querySelector('.tc-zone');
    this.stickEl = root.querySelector('.tc-stick'); this.knob = root.querySelector('.tc-knob');
    this.pulseBtn = root.querySelector('.tc-pulse'); this.dashBtn = root.querySelector('.tc-dash');
    this.hint = root.querySelector('.tc-hint'); this.abilBtn = root.querySelector('.tc-abil');
    const opt = { passive: false };
    this.zone.addEventListener('pointerdown', (e) => this.stickDown(e), opt);
    addEventListener('pointermove', (e) => this.stickMove(e), opt);
    addEventListener('pointerup', (e) => this.pointerUp(e), opt);
    addEventListener('pointercancel', (e) => this.pointerUp(e), opt);
    this.pulseBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pulseId = e.pointerId; this.input.touch.pulse = true; this.input.latchPulse(); this.pulseBtn.classList.add('on'); navigator.vibrate?.(8); }, opt);
    this.dashBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.dash(); this.dashBtn.classList.add('on'); setTimeout(() => this.dashBtn.classList.remove('on'), 140); navigator.vibrate?.(12); }, opt);
    this.abilBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.ability(); this.abilBtn.classList.add('on'); setTimeout(() => this.abilBtn.classList.remove('on'), 160); navigator.vibrate?.(16); }, opt);
    for (const b of [this.pulseBtn, this.dashBtn, this.abilBtn]) b.addEventListener('contextmenu', (e) => e.preventDefault());
    const emo = root.querySelector('.tc-emo');
    emo.querySelector('.tc-emo-open').addEventListener('pointerdown', (e) => { e.preventDefault(); emo.classList.toggle('open'); }, opt);
    emo.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.emote(+b.dataset.e); emo.classList.remove('open'); navigator.vibrate?.(10); }, opt));
    this.emoEl = emo;
    this.visible = false;
  }

  show(on) { this.visible = on; this.root.classList.toggle('show', on); if (!on) this.reset(); }
  reset() { this.emoEl?.classList.remove('open'); this.stick = null; this.pulseId = null; this.input.touch.mx = 0; this.input.touch.mz = 0; this.input.touch.pulse = false; this.stickEl.classList.remove('on'); this.pulseBtn.classList.remove('on'); }

  stickDown(e) {
    e.preventDefault();
    if (this.stick) return;
    this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.stickEl.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    this.knob.style.transform = 'translate(-50%, -50%)';
    this.stickEl.classList.add('on'); this.hint.classList.add('gone');
  }
  stickMove(e) {
    if (!this.stick || e.pointerId !== this.stick.id) return;
    e.preventDefault();
    const R = Math.min(70, innerWidth * 0.09 + 20);
    let dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y;
    const d = Math.hypot(dx, dy);
    // drag the base along if the thumb wanders far (comfortable on big phones)
    if (d > R * 1.6) { const k = (d - R * 1.6) / d; this.stick.x += dx * k; this.stick.y += dy * k; this.stickEl.style.transform = `translate(${this.stick.x}px, ${this.stick.y}px)`; dx = e.clientX - this.stick.x; dy = e.clientY - this.stick.y; }
    const dd = Math.hypot(dx, dy), cl = Math.min(dd, R);
    const nx = dd > 0 ? dx / dd : 0, ny = dd > 0 ? dy / dd : 0;
    this.knob.style.transform = `translate(calc(-50% + ${nx * cl}px), calc(-50% + ${ny * cl}px))`;
    const mag = Math.max(0, (cl / R - 0.12) / 0.88);
    this.input.touch.mx = nx * mag; this.input.touch.mz = ny * mag;
  }
  pointerUp(e) {
    if (this.stick && e.pointerId === this.stick.id) { this.stick = null; this.input.touch.mx = 0; this.input.touch.mz = 0; this.stickEl.classList.remove('on'); }
    if (e.pointerId === this.pulseId) { this.pulseId = null; this.input.touch.pulse = false; this.pulseBtn.classList.remove('on'); }
  }

  // live cooldown/charge feedback from the local player's state
  update(p) {
    if (!this.visible || !p) return;
    const pc = p.pulseMax ? 1 - Math.min(1, p.pulseCd / p.pulseMax) : 1;
    const dc = p.dashMax ? 1 - Math.min(1, p.dashCd / p.dashMax) : 1;
    this.pulseBtn.style.setProperty('--cd', pc.toFixed(3));
    this.pulseBtn.style.setProperty('--ch', (p.charging ? p.charge : 0).toFixed(3));
    this.dashBtn.style.setProperty('--cd', dc.toFixed(3));
    this.pulseBtn.classList.toggle('ready', pc >= 1); this.dashBtn.classList.toggle('ready', dc >= 1);
    const ac = p.abilMax ? 1 - Math.min(1, (p.abilCd || 0) / p.abilMax) : 1;
    this.abilBtn.style.setProperty('--cd', ac.toFixed(3)); this.abilBtn.classList.toggle('ready', ac >= 1); this.abilBtn.classList.toggle('active', (p.abilT || 0) > 0);
    if (p.abilName && this.abilBtn.dataset.n !== p.abilName) { this.abilBtn.dataset.n = p.abilName; this.abilBtn.querySelector('.tc-an').textContent = p.abilName; }
    this.pulseBtn.classList.toggle('over', !!p.over); this.dashBtn.classList.toggle('blink', !!p.blink);
  }
}
