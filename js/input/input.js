import { settings } from '../core/settings.js';
import { normCode, MODIFIERS } from '../core/keys.js';
// Unified local controller: keyboard + gamepad + touch merged into one input sample.
// Movement is camera-relative (screen up = world -Z when camera yaw is 0).
export class LocalInput {
  constructor() {
    this.keys = new Set();
    this.dashCount = 0; this.abilCount = 0; this.seq = 0; this.emoteN = 0; this.emoteId = 0;
    this.touch = { mx: 0, mz: 0, pulse: false };
    this.padPrev = {};
    this.pressedListeners = [];
    this.enabled = true;
    this.device = 'kb'; // last used: 'kb' | 'pad' (for on-screen key hints)
    this.aimMode = false; this.mouse = null; this.aimListeners = [];
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY }; });
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.device = 'kb';
      const code = normCode(e.code), acts = this.actsOf(code);
      // aim: a lone modifier key (Ctrl…) toggles only on a clean tap, so Ctrl+R, Ctrl+F5, Ctrl+C … never do
      if (acts.includes('aim')) {
        if (!e.repeat) {
          if (settings.aimStyle === 'hold') this.setAim(true);
          else if (MODIFIERS.has(code)) { this.aimDown = code; this.aimUsed = false; }
          else this.setAim(!this.aimMode);
        }
      } else if (this.aimDown) this.aimUsed = true;
      if (!this.keys.has(code)) {
        if (acts.includes('dash')) this.dashCount++;
        if (acts.includes('abil')) this.abilCount++;
        for (let i = 1; i <= 4; i++) if (acts.includes('emote' + i)) this.emote(i);
        if (acts.includes('pulse')) this.pulseLatch = true;
        for (const f of this.pressedListeners) f(e.code);
      }
      // Mac: while Cmd is held the system never reports other keys being let go, so they would stay stuck
      if (!(e.metaKey && !MODIFIERS.has(code))) this.keys.add(code);
      // keep bound keys from scrolling the page or toggling browser features (Space, arrows, '/', Tab …)
      if (acts.length && !MODIFIERS.has(code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const code = normCode(e.code);
      this.keys.delete(code);
      if (code === 'Meta') this.keys.clear(); // see above: let go of everything that was held with Cmd
      if (!this.actsOf(code).includes('aim')) return;
      if (settings.aimStyle === 'hold') { if (!this.held('aim')) this.setAim(false); }
      else if (this.aimDown === code) { this.aimDown = null; if (!this.aimUsed) this.setAim(!this.aimMode); }
    });
    addEventListener('blur', () => { this.keys.clear(); this.aimDown = null; if (settings.aimStyle === 'hold') this.setAim(false); });
  }
  // code -> list of actions, rebuilt whenever settings.keys is replaced (rebinding assigns a new object)
  actsOf(code) {
    if (this.kref !== settings.keys) {
      this.kref = settings.keys; this.kmap = new Map();
      for (const [act, list] of Object.entries(settings.keys || {})) for (const c of list) if (c) { if (!this.kmap.has(c)) this.kmap.set(c, []); this.kmap.get(c).push(act); }
    }
    return this.kmap.get(code) || [];
  }
  held(act) { for (const c of (settings.keys?.[act] || [])) if (c && this.keys.has(c)) return true; return false; }
  setAim(on) { if (on === this.aimMode) return; this.aimMode = on; for (const f of this.aimListeners) f(on); }
  onPress(f) { this.pressedListeners.push(f); }
  onAim(f) { this.aimListeners.push(f); }
  // a tap that starts and ends between two samples must still register
  latchPulse() { this.pulseLatch = true; }
  dash() { this.dashCount++; }
  ability() { this.abilCount++; }
  emote(id) { this.emoteN++; this.emoteId = id; }

  // aimFn(screenX, screenY) -> world facing angle toward the mouse (or null), used while aim mode is on
  sample(camYaw = 0, aimFn = null) {
    let x = 0, y = 0, pulse = false;
    this.actsOf(''); // refresh the key map if the bindings changed
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
    if (this.held('up')) y -= 1;
    if (this.held('down')) y += 1;
    if (this.held('pulse')) pulse = true;
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    // gamepads
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, m = Math.hypot(ax, ay);
      if (m > 0.3 || gp.buttons.some((bt) => bt.pressed)) this.device = 'pad';
      if (m > 0.18) { const s = Math.min(1, (m - 0.18) / 0.72) / m; x += ax * s; y += ay * s; }
      const b = (i) => gp.buttons[i]?.pressed;
      if (b(0) || b(5) || b(7)) pulse = true;
      const dashNow = b(1) || b(4) || b(6), abilNow = b(2) || b(3);
      const prev = this.padPrev[gp.index] || {};
      if (dashNow && !prev.d) this.dashCount++;
      if (abilNow && !prev.a) this.abilCount++;
      this.padPrev[gp.index] = { d: dashNow, a: abilNow };
      if (b(12)) y -= 1; if (b(13)) y += 1; if (b(14)) x -= 1; if (b(15)) x += 1;
    }
    x += this.touch.mx; y += this.touch.mz; pulse = pulse || this.touch.pulse || this.pulseLatch;
    if (pulse && !this.pulsePrev) this.pulsePresses = (this.pulsePresses || 0) + 1;
    this.pulsePrev = pulse;
    this.pulseLatch = false;
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    // rotate by camera yaw so "up" is always away from the camera
    const c = Math.cos(camYaw), s = Math.sin(camYaw);
    const mx = x * c + y * s, mz = -x * s + y * c;
    const aim = this.aimMode && this.mouse && aimFn ? aimFn(this.mouse.x, this.mouse.y) : null;
    const emote = this.emoteN * 8 + this.emoteId;
    if (!this.enabled) return { mx: 0, mz: 0, pulse: false, dash: this.dashCount, abil: this.abilCount, seq: ++this.seq, aim: null, emote };
    return { mx, mz, pulse, dash: this.dashCount, abil: this.abilCount, seq: ++this.seq, aim, emote };
  }

  anyGamepadPressed() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) if (gp && gp.buttons.some((b) => b.pressed)) return true;
    return false;
  }
}
