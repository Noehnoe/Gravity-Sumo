// Gravity Sumo audio: every sound is synthesized live with WebAudio (no files).
// SFX: layered oscillators + filtered noise, stereo-panned by world position.
// Music: an orchestral score (music.js) — composed themes, a different ensemble per arena,
// with a sudden-death intensity layer. Browsers only allow audio after a user gesture:
// call unlock() from the first click/tap/key.
import { ARENA } from '../core/env.js';
import { Instruments, midi } from './instruments.js';
import { Music } from './music.js';


export class Audio {
  constructor() {
    this.pulseListeners = [];
    this.ctx = null; this.vol = { master: 0.8, music: 0.55, sfx: 0.9 };
    this.track = null; this.wantTrack = null; this.score = null;
    this.charge = null; this.lastHit = 0;
  }

  // ------------------------------------------------------------------ setup
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC({ latencyHint: 'interactive' });
      this.out = c.createDynamicsCompressor(); this.out.threshold.value = -14; this.out.ratio.value = 4; this.out.attack.value = 0.004; this.out.release.value = 0.2;
      this.master = c.createGain(); this.master.connect(this.out); this.out.connect(c.destination);
      this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
      this.musicBus = c.createGain(); this.musicBus.connect(this.master);
      // ducking stage every track plays through (dips under the 3-2-1 countdown), with the hall reverb send after it
      this.duck = c.createGain();
      // pause menu: the music goes muffled (low-pass) instead of stopping
      this.muf = c.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 20000; this.muf.Q.value = 0.5;
      this.duck.connect(this.muf); this.muf.connect(this.musicBus);
      // shared space reverb (generated impulse) for both buses
      this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.4, 2.8);
      this.verbIn = c.createGain(); this.verbIn.gain.value = 1; this.verbIn.connect(this.verb);
      const vr = c.createGain(); vr.gain.value = 0.5; this.verb.connect(vr); vr.connect(this.master);
      // music delay (for arps)
      this.delay = c.createDelay(1); this.delayFb = c.createGain(); this.delayFb.gain.value = 0.32;
      this.delay.connect(this.delayFb); this.delayFb.connect(this.delay);
      const dOut = c.createGain(); dOut.gain.value = 0.45; this.delay.connect(dOut); dOut.connect(this.musicBus);
      this.noiseBuf = this.makeNoise();
      this.applyVolumes();
      // Keep the music going when the window is minimised or covered: page timers get throttled to
      // once a second (or less) in the background, so the note scheduler is ticked from a Worker,
      // whose timers keep running, and it schedules further ahead while hidden.
      if (globalThis.__GS_ARENA__) { // IU Arena allows no workers: tick from the audio clock instead (it keeps running in the background)
        this.timer = setInterval(() => this.schedule(), 25);
        this.clockPulse();
      } else try {
        const src = 'setInterval(() => postMessage(0), 25);';
        this.ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        this.ticker.onmessage = () => this.schedule();
      } catch { this.timer = setInterval(() => this.schedule(), 25); }
      // if the browser pauses the audio (window unfocused / covered), start it again as soon as it lets us
      const revive = () => { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {}); setTimeout(() => this.syncLoop(), 0); };
      document.addEventListener('visibilitychange', revive); addEventListener('focus', revive); addEventListener('blur', revive);
      c.addEventListener('statechange', () => { if (c.state !== 'running') setTimeout(revive, 250); else this.schedule(); });
      if (!globalThis.__GS_ARENA__) this.clockPulse(); // second driver: audio-clock ticks keep the queue full even if worker timers get throttled
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.wantTrack && !this.track) this.music(this.wantTrack);
  }
  // A silent 50 ms oscillator chain: its 'ended' events come from the audio thread, so they keep
  // arriving when the tab is hidden (unlike page timers). Drives music + the hidden host sim in Arena.
  clockPulse() {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    g.gain.value = 0; o.connect(g); g.connect(this.ctx.destination);
    o.onended = () => { o.disconnect(); g.disconnect(); if (document.hidden || !document.hasFocus()) this.schedule(); if (document.hidden) for (const f of this.pulseListeners) f(); this.clockPulse(); };
    const t = this.ctx.currentTime; o.start(t); o.stop(t + 0.05);
  }
  onPulse(f) { this.pulseListeners.push(f); }
  setVolumes(master, music, sfx) { this.vol = { master, music, sfx }; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.75, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.05);
  }
  makeNoise() { const c = this.ctx, b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  impulse(sec, decay, ctx = this.ctx) {
    const c = ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  get ok() { return this.ctx && this.ctx.state === 'running'; }

  // ------------------------------------------------------------------ voice helpers
  // destination chain: [gain] -> panner -> sfx bus (+ reverb send)
  chain(pan = 0, verb = 0.15, bus = this.sfxBus) {
    const c = this.ctx, g = c.createGain(), p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(bus);
    if (verb > 0) { const s = c.createGain(); s.gain.value = verb; p.connect(s); s.connect(this.verbIn); }
    return g;
  }
  env(g, t, a, peak, d, sus = 0) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + d);
  }
  tone({ type = 'sine', f = 440, f2 = null, t = 0, a = 0.005, d = 0.2, peak = 0.3, dest, detune = 0, glide = null }) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(f2, 1), t + (glide ?? a + d));
    this.env(g, t, a, peak, d); o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  }
  noise({ t = 0, a = 0.002, d = 0.2, peak = 0.3, dest, type = 'bandpass', f = 1000, f2 = null, q = 1, glide = null }) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(Math.max(f2, 20), t + (glide ?? a + d));
    this.env(g, t, a, peak, d); s.connect(fl); fl.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.05);
  }

  // ------------------------------------------------------------------ game SFX
  // Every effect is built from acoustic-style instruments (see instruments.js):
  // taiko/timpani/gong for impacts, harp/celesta/glock for magic, brass/horn for calls.
  get I() {
    if (!this.inst) { this.inst = new Instruments(this.ctx, this.noiseBuf); this.inst.bake().catch(() => { /* keep live synthesis */ }); }
    return this.inst;
  }
  pulse(c = 0, over = false, pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, k = Math.min(1, c), I = this.I;
    const o = this.chain(pan, 0.22 + k * 0.25);
    I.taiko(t, 0.7 + k * 0.3, o, 110 - k * 30);                                                         // drum body
    this.noise({ t, d: 0.2 + k * 0.35, peak: 0.16 + k * 0.14, dest: o, type: 'lowpass', f: 2200 + k * 2000, f2: 180 }); // air push
    if (k > 0.3) { I.timpani(38, t + 0.01, 0.5 + k * 0.4, o); I.cymbal(t, 0.25 + k * 0.4, o, 0.8 + k); }   // charged: timpani + splash
    if (k > 0.85) I.gong(t + 0.02, 0.6, o, 55);
    if (over) { [50, 57, 62].forEach((n) => I.brass(n, t, 0.28, 0.9, o)); I.cymbal(t, 0.6, o, 1.4); }    // overcharge: brass stab
    this.stopCharge();
  }
  dash(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.25);
    [67, 71, 74, 79].forEach((n, i) => this.I.harp(n, t + i * 0.022, 0.55, o));                         // quick harp swipe
    this.noise({ t, a: 0.01, d: 0.18, peak: 0.14, dest: o, type: 'bandpass', f: 600, f2: 3200, q: 1.4 });
  }
  blink(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.45);
    [84, 88, 91, 96, 100].forEach((n, i) => this.I.celesta(n, t + i * 0.035, 0.8, o));                  // celesta sparkle
    this.noise({ t, d: 0.25, peak: 0.05, dest: o, type: 'highpass', f: 6000 });
  }
  hit(f = 8, kind = 'pulse', pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, I = this.I;
    if (t - this.lastHit < 0.03) return; this.lastHit = t;
    const k = Math.min(1, f / 24), soft = kind === 'bump' ? 0.6 : 1, o = this.chain(pan, 0.12 + k * 0.15);
    I.woodblock(t, (0.35 + k * 0.4) * soft, o, 900 - k * 350);                                           // clack
    I.taiko(t, (0.35 + k * 0.5) * soft, o, 150 - k * 60);                                                // thud
    if (k > 0.5) { I.timpani(36, t, k * 0.7, o); I.cymbal(t, k * 0.35, o, 0.6); }
    if (kind === 'zap') [91, 98].forEach((n, i) => I.glock(n + Math.floor(Math.random() * 3), t + i * 0.02, 0.6, o));
  }
  fall(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.45), I = this.I;
    I.flute(91, t, 0.9, 0.9, o, 67);                                                                     // slide whistle down
    [88, 84, 81, 76, 72, 69, 64, 60].forEach((n, i) => I.harp(n, t + 0.05 + i * 0.05, 0.45, o));       // harp gliss down
    I.timpani(33, t + 0.55, 0.5, o);
  }
  // ---- movement and world sounds: quiet and dry, so they sit under the fight instead of on top of it
  world(name, pan = 0, v = 1) {
    if (!this.ok || v < 0.02) return; v *= { step: 2.2, skid: 2.6, crack: 1.3, slide: 2, gust: 2.2, flyby: 1.3 }[name] || 1; const t = this.ctx.currentTime, W = this.worldT ||= {}, gap = { step: 0.05, skid: 0.25, crack: 0.3, slide: 0.3, gust: 3, flyby: 0.5, full: 0.3, phew: 1 }[name];
    if (t - (W[name] ?? -9) < gap) return; W[name] = t;
    const o = this.chain(pan, name === 'step' ? 0.05 : 0.3), I = this.I, r = Math.random;
    if (name === 'step') { this.noise({ t, a: 0.004, d: 0.05, peak: 0.07 * v, dest: o, f: 1500 + r() * 900, q: 0.9 }); this.noise({ t: t + 0.03, a: 0.004, d: 0.04, peak: 0.04 * v, dest: o, f: 2600 + r() * 1200, q: 1.2 }); this.tone({ f: 120, f2: 70, t, d: 0.05, peak: 0.05 * v, dest: o }); } // crunch in two parts
    else if (name === 'skid') this.noise({ t, a: 0.02, d: 0.24, peak: 0.09 * v, dest: o, f: 3400, f2: 1300, q: 2.2 });
    else if (name === 'crack') { for (let i = 0; i < 4; i++) this.noise({ t: t + i * (0.03 + r() * 0.05), d: 0.03, peak: 0.16 * v * (1 - i * 0.18), dest: o, type: 'highpass', f: 2200 + r() * 1800 }); I.glock(96 + Math.floor(r() * 5), t + 0.16, 0.12 * v, o); this.tone({ f: 180, f2: 60, t, d: 0.18, peak: 0.12 * v, dest: o }); }
    else if (name === 'slide') { this.noise({ t, a: 0.14, d: 0.3, peak: 0.09 * v, dest: o, type: 'lowpass', f: 1400, f2: 500 }); this.noise({ t: t + 0.42, a: 0.01, d: 0.16, peak: 0.16 * v, dest: o, type: 'lowpass', f: 500, f2: 120 }); } // ssshh... flump
    else if (name === 'gust') { this.noise({ t, a: 1.3, d: 1.8, peak: 0.05 * v, dest: o, f: 380, f2: 760, q: 1.6 }); this.noise({ t: t + 0.4, a: 1.1, d: 1.4, peak: 0.022 * v, dest: o, f: 900, f2: 1500, q: 5 }); }
    else if (name === 'flyby') { this.noise({ t, a: 0.35, d: 0.6, peak: 0.16 * v, dest: o, type: 'lowpass', f: 900, f2: 160 }); this.tone({ type: 'triangle', f: 95, f2: 48, t, a: 0.3, d: 0.6, peak: 0.12 * v, dest: o }); }
    else if (name === 'full') { I.triangleBell(t, 0.3 * v, o); I.glock(91, t + 0.03, 0.3 * v, o); } // your charge is at its maximum
    else if (name === 'phew') { [67, 72, 76].forEach((n, i) => I.pizz(n, t + i * 0.06, 0.5 * v, o)); I.glock(88, t + 0.2, 0.3 * v, o); } // pulled back from the very edge
  }
  // you knocked somebody off: bright brass hit; a second and third in the same round go higher
  koHit(n = 1) {
    if (!this.ok) return; const t = this.ctx.currentTime + 0.04, o = this.chain(0, 0.35), I = this.I, up = Math.min(3, n - 1) * 2;
    [62, 69, 74].forEach((k, i) => I.brass(k + up, t + i * 0.05, i === 2 ? 0.3 : 0.1, 0.7, o)); I.cymbal(t + 0.1, 0.35, o, 1);
    if (n > 1) [86, 90, 93, 98].forEach((k, i) => I.glock(k + up, t + 0.16 + i * 0.05, 0.55, o));
  }
  // round intro: the fighters drop in
  arrive() {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.35), I = this.I;
    this.noise({ t, a: 0.25, d: 0.3, peak: 0.06, dest: o, type: 'bandpass', f: 1800, f2: 350, q: 1 }); [0, 0.07, 0.13, 0.2].forEach((d, i) => I.tom(t + 0.3 + d, 0.35, o, 170 - i * 22));
  }
  nova(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan * 0.6, 0.8), I = this.I;
    I.gong(t, 1, o, 48); I.taiko(t, 1, o, 80); I.cymbal(t, 0.6, o, 2.2);
    [38, 45, 50].forEach((n) => I.brass(n, t, 0.5, 0.8, o));
  }
  shield(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.5);
    [79, 83, 86, 91].forEach((n, i) => this.I.glock(n, t + i * 0.012, 0.9, o));                         // glock chord
  }
  bedrock(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.3), I = this.I;
    I.taiko(t, 1, o, 70); I.brass(31, t, 0.35, 1, o); I.brass(38, t, 0.35, 0.8, o);
    for (let i = 0; i < 4; i++) I.woodblock(t + 0.05 + i * 0.045, 0.3, o, 500 + Math.random() * 500);
  }
  pickup(type = 'heavy', pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.4), I = this.I;
    if (type === 'heavy') [36, 43, 48].forEach((n, i) => I.brass(n, t + i * 0.07, 0.22, 0.9, o));        // low tuba steps
    else if (type === 'blink') [79, 86, 91, 98].forEach((n, i) => I.celesta(n, t + i * 0.045, 0.8, o));
    else if (type === 'blackhole') { I.choir(50, t, 0.5, 0.7, o, { att: 0.08, rel: 0.4 }); I.choir(53, t, 0.5, 0.6, o, { att: 0.08, rel: 0.4 }); I.gong(t, 0.4, o, 70); }
    else if (type === 'overcharge') [62, 66, 69, 74].forEach((n, i) => I.brass(n, t + i * 0.06, 0.18, 0.85, o)); // trumpet call
    else if (type === 'shield') [72, 76, 79, 84].forEach((n, i) => I.glock(n, t + i * 0.05, 0.8, o));
    else [72, 79, 84].forEach((n, i) => I.harp(n, t + i * 0.05, 0.7, o));
  }
  spawn(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.5);
    [72, 76, 79, 84].forEach((n, i) => this.I.harp(n, t + i * 0.04, 0.3, o));
  }
  well(pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(pan, 0.6), I = this.I;
    I.choir(41, t, 1.2, 0.8, o, { att: 0.25, rel: 0.6 }); I.choir(44, t, 1.2, 0.6, o, { att: 0.25, rel: 0.6 });
    I.gong(t, 0.5, o, 45);
  }
  count(n) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.3), I = this.I;
    const note = { 3: 50, 2: 55, 1: 57 }[n] ?? 50;
    this.duckMusic(true);
    I.timpani(note - 12, t, 0.8, o); I.horn(note, t, 0.3, 0.8, o); I.horn(note + 7, t, 0.3, 0.5, o);
  }
  go() {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.45), I = this.I;
    [62, 66, 69, 74].forEach((n) => I.brass(n, t, 0.55, 1, o)); I.strings(50, t, 0.6, 0.9, o, { att: 0.02 });
    I.taiko(t, 1, o, 90); I.timpani(38, t, 0.9, o); I.cymbal(t, 0.8, o, 2);
    this.intensity = 0;
    setTimeout(() => this.duckMusic(false), 450);
  }
  muffle(on) {
    if (!this.muf) return; const t = this.ctx.currentTime, f = this.muf.frequency;
    f.cancelScheduledValues(t); f.setTargetAtTime(on ? 650 : 20000, t, on ? 0.08 : 0.25);
  }
  // two fighters left: low strings tremble up under a timpani roll
  tension() {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.32), I = this.I;
    I.timpRoll(40, t, 0.9, 0.7, o); I.strings(40, t, 1.2, 0.7, o, { att: 0.3, rel: 0.6 }); I.strings(47, t + 0.1, 1.1, 0.5, o, { att: 0.3, rel: 0.6 });
    I.horn(52, t + 0.85, 0.5, 0.6, o); I.horn(59, t + 0.85, 0.5, 0.45, o);
  }
  suddenDeath() {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.4), I = this.I;
    [[50, 0], [50, 0.18], [50, 0.36], [53, 0.54]].forEach(([n, dt], i) => { I.horn(n, t + dt, i === 3 ? 0.6 : 0.14, 1, o); I.horn(n + 12, t + dt, i === 3 ? 0.6 : 0.14, 0.6, o); });
    I.timpRoll(38, t, 0.54, 0.9, o); I.gong(t + 0.54, 0.8, o, 50);
    this.intensity = 1;
  }
  crumble() {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.35), I = this.I;
    I.timpRoll(31, t, 0.9, 0.6, o);
    for (let i = 0; i < 9; i++) I.woodblock(t + Math.random() * 0.9, 0.25, o, 400 + Math.random() * 900);
  }
  roundEnd(win) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.45), I = this.I;
    this.duckMusic(false);
    if (win) { [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => I.harp(n, t + i * 0.045, 0.7, o)); [60, 64, 67].forEach((n) => I.brass(n, t + 0.32, 0.6, 0.7, o)); }
    else { [69, 65, 62, 57].forEach((n, i) => I.pizz(n, t + i * 0.13, 0.8, o)); I.timpani(33, t + 0.52, 0.5, o); }
    this.intensity = 0;
  }
  victory(me) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.55), I = this.I;
    const mel = me ? [[72, 0, 0.12], [72, 0.14, 0.12], [72, 0.28, 0.12], [76, 0.42, 0.4], [74, 0.84, 0.12], [76, 0.98, 0.12], [79, 1.12, 1.2]]
                   : [[69, 0, 0.3], [72, 0.32, 0.3], [76, 0.64, 0.3], [74, 0.96, 0.9]];
    for (const [n, dt, d] of mel) { I.brass(n, t + dt, d, 0.9, o); I.brass(n - 12, t + dt, d, 0.5, o); }
    const end = mel[mel.length - 1][1], chord = me ? [48, 55, 60, 64, 67] : [45, 52, 57, 60, 64];
    for (const n of chord) I.strings(n, t + end, 1.6, 0.8, o, { att: 0.1, rel: 0.9 });
    I.timpRoll(36, t + end - 0.4, 0.4, 0.8, o); I.cymbal(t + end, 0.8, o, 2.4); I.timpani(36, t + end, 1, o);
    [84, 88, 91, 96].forEach((n, i) => I.glock(n, t + end + 0.1 + i * 0.06, 0.6, o));
  }

  // signature abilities: each fighter gets its own little orchestral moment
  ability(k, pan = 0) {
    if (!this.ok) return; const t = this.ctx.currentTime, I = this.I, o = this.chain(pan, 0.4);
    switch (k) {
      case 'leap': I.brass(31, t, 0.38, 0.7, o, { att: 0.25 }); I.timpRoll(31, t, 0.38, 0.7, o); this.noise({ t, a: 0.2, d: 0.25, peak: 0.08, dest: o, type: 'bandpass', f: 300, f2: 1400, q: 1 }); break;
      case 'quake': I.taiko(t, 1, o, 62); I.gong(t, 0.9, o, 41); I.timpani(26, t, 1, o); I.cymbal(t, 0.5, o, 1.6); [26, 33, 38].forEach((n) => I.brass(n, t, 0.45, 1, o)); break;
      case 'rush': I.flute(79, t, 0.32, 0.9, o, 96); [72, 76, 79, 84, 88, 91].forEach((n, i) => I.harp(n, t + i * 0.025, 0.6, o)); this.noise({ t, a: 0.01, d: 0.35, peak: 0.16, dest: o, type: 'bandpass', f: 800, f2: 4000, q: 1.2 }); break;
      case 'beam': [62, 69, 74, 78].forEach((n) => I.brass(n, t, 0.42, 1, o, { att: 0.02 })); I.choir(74, t, 0.45, 0.8, o, { att: 0.03, rel: 0.4 }); I.cymbal(t, 0.6, o, 1.4); I.timpani(38, t, 0.8, o); break;
      case 'sing': I.choir(38, t, 1.9, 0.9, o, { att: 0.3, rel: 0.3 }); I.choir(41, t, 1.9, 0.7, o, { att: 0.3, rel: 0.3 }); I.strings(50, t, 1.9, 0.8, o, { att: 1.6, rel: 0.1, tremolo: 12 }); break;
      case 'boom': I.gong(t, 1, o, 46); I.taiko(t, 1, o, 70); I.cymbal(t, 0.7, o, 2); [38, 45].forEach((n) => I.brass(n, t, 0.4, 0.9, o)); break;
      case 'swap': [96, 91, 88, 84].forEach((n, i) => I.celesta(n, t + i * 0.03, 0.8, o)); [72, 79, 84, 91].forEach((n, i) => I.glock(n, t + 0.1 + i * 0.03, 0.7, o)); this.noise({ t, d: 0.3, peak: 0.07, dest: o, type: 'highpass', f: 5000 }); break;
      case 'aura': I.strings(76, t, 2.6, 0.7, o, { att: 0.05, rel: 0.4, tremolo: 18 }); I.strings(83, t, 2.6, 0.5, o, { att: 0.05, rel: 0.4, tremolo: 18 }); [88, 95, 100].forEach((n, i) => I.glock(n, t + i * 0.04, 0.6, o)); break;
      case 'fizzle': I.pizz(45, t, 0.8, o); I.pizz(44, t + 0.1, 0.7, o); break;
      case 'frost': [91, 96, 98, 103].forEach((n, i) => I.celesta(n, t + i * 0.035, 0.8, o)); [84, 88, 91].forEach((n, i) => I.glock(n, t + 0.05 + i * 0.04, 0.6, o)); I.strings(79, t, 0.9, 0.5, o, { att: 0.02, rel: 0.6, tremolo: 16 }); this.noise({ t, a: 0.005, d: 0.6, peak: 0.12, dest: o, type: 'highpass', f: 4000 }); I.cymbal(t, 0.35, o, 2.4); break;
      case 'tether': I.brass(43, t, 0.3, 0.8, o, { att: 0.01 }); I.brass(50, t + 0.06, 0.3, 0.7, o, { att: 0.01 }); this.noise({ t, a: 0.01, d: 0.3, peak: 0.12, dest: o, type: 'bandpass', f: 3000, f2: 500, q: 2 }); I.timpani(31, t + 0.05, 0.8, o); break;
      case 'tetherMiss': this.noise({ t, a: 0.01, d: 0.25, peak: 0.08, dest: o, type: 'bandpass', f: 2500, f2: 900, q: 2 }); I.pizz(43, t + 0.08, 0.7, o); break;
      case 'phase': I.choir(74, t, 1.4, 0.6, o, { att: 0.05, rel: 0.8 }); I.choir(81, t, 1.4, 0.45, o, { att: 0.05, rel: 0.8 }); [86, 93, 98].forEach((n, i) => I.celesta(n, t + i * 0.06, 0.6, o)); this.noise({ t, a: 0.1, d: 0.8, peak: 0.05, dest: o, type: 'highpass', f: 6000 }); break;
      case 'meteorCall': [67, 74, 79].forEach((n, i) => I.glock(n, t + i * 0.05, 0.7, o)); I.choir(55, t, 1.0, 0.6, o, { att: 0.5, rel: 0.2 }); this.noise({ t, a: 0.9, d: 0.1, peak: 0.1, dest: o, type: 'bandpass', f: 400, f2: 3000, q: 1 }); break;
      case 'meteor': I.taiko(t, 1, o, 58); I.gong(t, 0.8, o, 44); I.timpani(26, t, 1, o); I.cymbal(t, 0.6, o, 1.8); [26, 33].forEach((n) => I.brass(n, t, 0.5, 1, o)); this.noise({ t, a: 0.002, d: 0.7, peak: 0.25, dest: o, type: 'lowpass', f: 900 }); break;
      case 'spore': [60, 64, 67].forEach((n, i) => I.marimba(n, t + i * 0.05, 0.7, o)); I.flute(72, t + 0.1, 0.6, 0.5, o, 84); this.noise({ t, a: 0.05, d: 0.5, peak: 0.07, dest: o, type: 'bandpass', f: 900, f2: 400, q: 0.8 }); break;
      case 'toss': [76, 81, 86].forEach((n, i) => I.harp(n, t + i * 0.03, 0.6, o)); this.noise({ t, a: 0.01, d: 0.25, peak: 0.08, dest: o, type: 'bandpass', f: 1200, f2: 3500, q: 1.5 }); break;
      case 'catch': I.glock(88, t, 0.6, o); I.glock(93, t + 0.05, 0.5, o); break;
    }
  }

  // held-charge riser for the LOCAL player (level 0..1, 0 = stop): tremolo strings that climb
  chargeLevel(level) {
    if (!this.ok) return;
    if (level <= 0) { this.stopCharge(); return; }
    const c = this.ctx, t = c.currentTime;
    if (!this.charge) {
      const fl = c.createBiquadFilter(), g = this.chain(0, 0.3), vg = c.createGain(), trem = c.createGain();
      fl.type = 'lowpass'; fl.Q.value = 1.5; vg.gain.value = 0; trem.gain.value = 1;
      const os = [-10, 0, 9].map((d) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.connect(fl); o.start(); return o; });
      const o5 = c.createOscillator(); o5.type = 'sawtooth'; o5.connect(fl); o5.start(); os.push(o5);
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 11; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(trem.gain); lfo.start();
      fl.connect(trem); trem.connect(vg); vg.connect(g);
      this.charge = { os, fl, vg, lfo };
    }
    const ch = this.charge, f = midi(43 + level * 19);
    ch.os.forEach((o, i) => o.frequency.setTargetAtTime(i === 3 ? f * 1.5 : f, t, 0.04));
    ch.lfo.frequency.setTargetAtTime(9 + level * 8, t, 0.05);
    ch.fl.frequency.setTargetAtTime(700 + level * 3000, t, 0.04);
    ch.vg.gain.setTargetAtTime(0.025 + level * 0.05, t, 0.03);
  }
  stopCharge() {
    if (!this.charge) return; const ch = this.charge, t = this.ctx.currentTime; this.charge = null;
    ch.vg.gain.setTargetAtTime(0, t, 0.02); for (const o of ch.os) o.stop(t + 0.15); ch.lfo.stop(t + 0.15);
  }

  // ------------------------------------------------------------------ UI (marimba / woodblock / harp)
  ui(name) {
    if (!this.ok) return; const t = this.ctx.currentTime, o = this.chain(0, 0.12), I = this.I;
    if (name === 'click') I.marimba(79, t, 0.7, o);
    else if (name === 'tick') I.woodblock(t, 0.35, o, 1700);
    else if (name === 'back') { I.marimba(74, t, 0.6, o); I.marimba(67, t + 0.06, 0.6, o); }
    else if (name === 'error') { I.pizz(45, t, 0.9, o); I.pizz(44, t + 0.12, 0.9, o); }
    else if (name === 'start') { [60, 64, 67, 72, 76, 79].forEach((n, i) => I.harp(n, t + i * 0.035, 0.7, o)); I.glock(84, t + 0.22, 0.6, o); }
    else if (name === 'cooldown') { I.woodblock(t, 0.22, o, 820); I.pizz(43, t + 0.03, 0.42, o); } // soft muted 'not yet'
    else if (name === 'hover') { if (t - (this.lastHover || 0) < 0.06) return; this.lastHover = t; this.hoverN = ((this.hoverN ?? -1) + 1) % 5; I.celesta([79, 81, 84, 86, 88][this.hoverN], t, 0.16, o); } // climbs a scale from button to button
    else if (name === 'open') { [67, 74, 79].forEach((n, i) => I.harp(n, t + i * 0.03, 0.4, o)); this.noise({ t, a: 0.05, d: 0.16, peak: 0.035, dest: o, type: 'bandpass', f: 400, f2: 2200, q: 1 }); }
    else if (name === 'close') { [79, 74, 67].forEach((n, i) => I.harp(n, t + i * 0.03, 0.35, o)); }
    else if (name === 'on') { I.marimba(76, t, 0.55, o); I.glock(88, t + 0.07, 0.4, o); }
    else if (name === 'off') { I.marimba(76, t, 0.5, o); I.marimba(69, t + 0.07, 0.5, o); }
    else if (name === 'ready') { [67, 71, 74].forEach((n) => I.brass(n, t, 0.14, 0.45, o)); I.snare(t, 0.35, o); I.glock(91, t + 0.1, 0.5, o); }
    else if (name === 'unready') { I.pizz(62, t, 0.7, o); I.pizz(55, t + 0.09, 0.7, o); }
    else if (name === 'enter') { [72, 76, 79].forEach((n, i) => I.marimba(n, t + i * 0.07, 0.6, o)); I.triangleBell(t + 0.2, 0.25, o); } // someone joined
    else if (name === 'exit') { [76, 72, 65].forEach((n, i) => I.marimba(n, t + i * 0.08, 0.5, o)); }
    else if (name === 'copy') { I.woodblock(t, 0.3, o, 1300); I.triangleBell(t + 0.06, 0.4, o); }
    else if (name === 'arena') { I.taiko(t, 0.4, o, 120); [60, 67, 72].forEach((n, i) => I.pizz(n, t + i * 0.04, 0.5, o)); }
    else if (name === 'recharged') { I.glock(86, t, 0.28, o); I.glock(93, t + 0.05, 0.24, o); } // your ability is ready again
    else if (name === 'edge') { I.woodblock(t, 0.3, o, 640); I.woodblock(t + 0.1, 0.24, o, 520); } // you are close to falling
    else if (name === 'hurry') { I.woodblock(t, 0.4, o, 1500); I.timpani(43, t, 0.3, o); }
    else if (name === 'key') { I.woodblock(t, 0.2, o, 1100 + Math.random() * 250); I.pizz(74, t, 0.18, o); } // typing a room code
    else if (name === 'swoosh') this.noise({ t, a: 0.03, d: 0.2, peak: 0.06, dest: o, type: 'bandpass', f: 500, f2: 2600, q: 1.2 });
  }

  // a short groove under each emote dance
  dance(id) {
    if (!this.ok) return; const t = this.ctx.currentTime + 0.02, o = this.chain(0, 0.12), I = this.I;
    if (id === 1) for (let i = 0; i < 5; i++) { I.kick(t + i * 0.5, 0.35, o); I.clap(t + 0.25 + i * 0.5, 0.25, o); I.marimba([60, 63, 67, 65, 60][i], t + i * 0.5, 0.45, o); I.marimba([72, 75, 79, 77, 72][i], t + i * 0.5 + 0.25, 0.4, o); }
    else if (id === 2) for (let i = 0; i < 11; i++) { I.pizz(i % 4 === 3 ? 55 : i % 2 ? 60 : 48, t + i * 0.24, 0.5, o); if (i % 2) I.clap(t + i * 0.24, 0.2, o); }
    else if (id === 3) { this.noise({ t, a: 0.1, d: 0.5, peak: 0.05, dest: o, type: 'bandpass', f: 400, f2: 2400, q: 1.2 }); for (let i = 0; i < 14; i++) I.harp(60 + [0, 3, 5, 7, 10][i % 5] + 12 * (i % 2), t + 0.35 + i * 0.13, 0.4, o); }
    else if (id === 4) for (let i = 0; i < 4; i++) I.taiko(t + 0.7 * i + 0.5, 0.8, o);
  }

  // ------------------------------------------------------------------ music (see music.js)
  get intensity() { return this.score ? this.score.intensity : 0; }
  set intensity(v) { if (this.score) this.score.intensity = v; }
  music(name) {
    this.wantTrack = name;
    if (!this.ctx) return;
    if (this.track && this.track.name === name) return;
    const t = this.ctx.currentTime;
    this.stopLoop(0.4);
    if (this.track) { const old = this.track; old.gain.gain.setTargetAtTime(0, t, 0.4); setTimeout(() => old.gain.disconnect(), 3000); }
    const first = !this.track; // the very first track comes in at once; later ones crossfade
    const gain = this.ctx.createGain(); gain.gain.value = 0; gain.gain.setTargetAtTime(1, t + (first ? 0.01 : 0.1), first ? 0.08 : 0.6); gain.connect(this.duck);
    const vs = this.ctx.createGain(); vs.gain.value = 0.38; gain.connect(vs); vs.connect(this.duckSend()); // concert-hall send
    this.track = { name, gain };
    this.duckMusic(false);
    this.score = this.score || new Music(this); this.score.theme = this.theme || 'original'; this.score.casual = this.casual !== false;
    this.score.intensity = 0;
    this.score.play(name, gain);
    // record this track's background loop once it has settled in (see bakeLoop)
    clearTimeout(this.bakeT); this.bakeT = setTimeout(() => this.bakeLoop(), 2500);
  }

  // ------------------------------------------------------------------ background loop
  // Browsers (Brave above all) slow down or pause a background tab's code and its CPU (Windows efficiency
  // mode). Live synthesis can't keep up there: it crackles, then stops. So every track also gets recorded
  // once, offline (on the audio engine's own thread), into a seamless loop; whenever the window is in the
  // background that recording plays instead. Playing a recording needs no page code and almost no CPU.
  // Coming back crossfades to the live music at the same spot in the song.
  inBackground() { return document.hidden || (document.hasFocus && !document.hasFocus()); }
  loopKey(tr) { return `${tr.name}|${this.score.theme}|${this.score.casual}`; }
  bakeLoop() {
    const tr = this.score?.track, c = this.ctx; if (!tr || !c || tr.baking) return;
    const key = this.loopKey(tr); if (tr.loop && tr.loopKey === key) { this.syncLoop(); return; }
    tr.baking = true;
    const s16 = 60 / tr.sc.bpm / 4, MAX = 64;
    // the loop: the whole song if it fits, otherwise the longest run of whole sections from the top
    let steps = tr.total;
    if (steps * s16 > MAX) { steps = 0; for (const x of tr.tl) if ((x.at + x.len) * s16 <= MAX) steps = x.at + x.len; if (!steps) steps = tr.tl[0].len; }
    // Rendered in short pieces: in one long render every note of the song costs time for the whole length.
    // Each piece's ringing tail is added onto what follows it (the last one wraps to the start: a seamless loop).
    const SR = 32000, n = Math.round(steps * s16 * SR), PIECE = 16, tail = 3;
    const out = c.createBuffer(2, n, SR), theme = this.score.theme, casual = this.score.casual;
    let nextPiece = 0, left = Math.ceil(steps / PIECE);
    const piece = () => {
      if (this.score.track !== tr) { tr.baking = false; return; } // the song changed meanwhile
      const from = nextPiece; nextPiece += PIECE;
      if (left <= 0) { if (tr.loop === out) return; tr.baking = false; tr.loop = out; tr.loopSteps = steps; tr.loopS16 = s16; tr.loopKey = key; this.syncLoop(); return; }
      if (from >= steps) return; // the other lane is finishing the last piece
      const to = Math.min(steps, from + PIECE);
      const off = new OfflineAudioContext(2, Math.ceil(((to - from) * s16 + tail) * SR), SR);
      const bus = off.createGain(); bus.connect(off.destination);
      const verb = off.createConvolver(); verb.buffer = this.impulse(1.4, 2.6, off); const wet = off.createGain(); wet.gain.value = 0.38 * 0.5;
      bus.connect(wet); wet.connect(verb); verb.connect(off.destination);
      const m = new Music({ ctx: off, I: new Instruments(off, this.noiseBuf) });
      m.theme = theme; m.casual = casual; m.intensity = 0; m.play('=' + tr.name, bus);
      for (let k = from; k < to; k++) m.step(m.track, k, (k - from) * s16, s16);
      off.startRendering().then((buf) => {
        const at = Math.round(from * s16 * SR);
        for (let ch = 0; ch < 2; ch++) { const src = buf.getChannelData(ch), dst = out.getChannelData(ch); for (let i = 0, p = at; i < src.length; i++) { dst[p] += src[i]; if (++p >= n) p = 0; } }
        left--; piece();
      }).catch(() => { tr.baking = false; });
    };
    piece(); setTimeout(piece, 30); // two lanes side by side
  }
  // background → play the recording; foreground → back to live (called on focus / visibility changes)
  syncLoop() {
    if (!this.ctx || this.ctx.state === 'closed') return;
    const tr = this.score?.track; if (!tr) return;
    if (this.inBackground()) {
      if (this.loopSrc) return;
      if (tr.loop && tr.loopKey === this.loopKey(tr)) this.startLoop(tr); else this.bakeLoop(); // style changed since: record it again
    }
    else if (this.loopSrc) this.resumeLive(tr);
  }
  startLoop(tr) {
    const c = this.ctx, now = c.currentTime, at = now + 0.06;
    const s16 = 60 / (tr.sc.bpm * (1 + this.score.intensity * 0.06)) / 4;
    const stepNow = (tr.step - (tr.next - at) / s16) % tr.total; // where the live song is right now
    const offset = (((stepNow % tr.loopSteps) + tr.loopSteps) % tr.loopSteps) * tr.loopS16;
    const src = c.createBufferSource(); src.buffer = tr.loop; src.loop = true;
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, at, 0.06); src.connect(g); g.connect(this.duck);
    src.start(at, offset);
    this.loopSrc = { src, g, t0: at - offset, len: tr.loop.duration, tr };
    // silence the live track (its queued notes play into a muted gain) and stop queuing more
    this.track.gain.gain.cancelScheduledValues(now); this.track.gain.gain.setTargetAtTime(0, at, 0.06);
    tr.paused = true;
  }
  resumeLive(tr) {
    const L = this.loopSrc, c = this.ctx, now = c.currentTime, at = now + 0.06;
    const pos = ((at - L.t0) % L.len + L.len) % L.len, stepF = pos / tr.loopS16, step = Math.ceil(stepF);
    this.stopLoop(0.06);
    // fresh output for the live notes from here on (notes queued before the switch stay on the muted one)
    const old = this.track.gain; setTimeout(() => old.disconnect(), 14000);
    const gain = c.createGain(); gain.gain.value = 0; gain.gain.setTargetAtTime(1, at, 0.06); gain.connect(this.duck);
    const vs = c.createGain(); vs.gain.value = 0.38; gain.connect(vs); vs.connect(this.duckSend());
    this.track.gain = gain;
    const lv = c.createGain(); lv.gain.value = tr.sc.vol || 1; lv.connect(gain); tr.out = lv;
    const s16 = 60 / (tr.sc.bpm * (1 + this.score.intensity * 0.06)) / 4;
    tr.step = step; tr.next = at + (step - stepF) * s16; tr.paused = false;
    this.schedule();
  }
  stopLoop(tc) {
    const L = this.loopSrc; if (!L) return; this.loopSrc = null;
    const t = this.ctx.currentTime; L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, tc);
    try { L.src.stop(t + tc * 8); } catch { /* already stopped */ }
    if (L.tr) L.tr.paused = false;
  }
  schedule() { this.score?.schedule(); }
  duckSend() { if (!this.duckVerb) { this.duckVerb = this.ctx.createGain(); this.duckVerb.connect(this.verbIn); } return this.duckVerb; }
  // music dips while the countdown plays, then swells back in on SUMO!
  duckMusic(on) {
    if (!this.duck) return; const t = this.ctx.currentTime, v = on ? 0.35 : 1;
    for (const g of [this.duck.gain, this.duckSend().gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(v, t, on ? 0.12 : 0.5); }
  }
}
