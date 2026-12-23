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
      // aim mode: a tap of Ctrl on its own toggles it (Ctrl+R, Ctrl+F5, Ctrl+C … never do)
      if (e.code === 'ControlLeft' || e.code === 'ControlRight') { if (!e.repeat) { this.ctrlDown = true; this.ctrlUsed = false; } }
      else if (this.ctrlDown) this.ctrlUsed = true;
      if (!this.keys.has(e.code)) {
        if (['ShiftLeft', 'ShiftRight', 'KeyK'].includes(e.code)) this.dashCount++;
        if (['KeyE', 'KeyQ', 'KeyL'].includes(e.code)) this.abilCount++;
        const em = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Numpad1: 1, Numpad2: 2, Numpad3: 3, Numpad4: 4 }[e.code];
        if (em) this.emote(em);
        if (['Space', 'KeyJ', 'KeyF'].includes(e.code)) this.pulseLatch = true;
        for (const f of this.pressedListeners) f(e.code);
      }
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && this.ctrlDown) {
        this.ctrlDown = false;
        if (!this.ctrlUsed) { this.aimMode = !this.aimMode; for (const f of this.aimListeners) f(this.aimMode); }
      }
    });
    addEventListener('blur', () => { this.keys.clear(); this.ctrlDown = false; });
  }
  onPress(f) { this.pressedListeners.push(f); }
  onAim(f) { this.aimListeners.push(f); }
  // a tap that starts and ends between two samples must still register
  latchPulse() { this.pulseLatch = true; }
  dash() { this.dashCount++; }
  ability() { this.abilCount++; }
  emote(id) { this.emoteN++; this.emoteId = id; }

  // aimFn(screenX, screenY) -> world facing angle toward the mouse (or null), used while aim mode is on
  sample(camYaw = 0, aimFn = null) {
    const k = this.keys;
    let x = 0, y = 0, pulse = false;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    if (k.has('Space') || k.has('KeyJ') || k.has('KeyF')) pulse = true;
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
