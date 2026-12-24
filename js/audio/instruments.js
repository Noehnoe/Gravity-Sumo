// Synthesized acoustic-style instruments (no samples). Each voice takes a midi note,
// a start time, a velocity (0..1) and a destination node, and cleans itself up.
// Used by the sound effects (and reusable by the music sequencer).
export const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Instruments {
  constructor(ctx, noiseBuf) { this.c = ctx; this.noiseBuf = noiseBuf; }

  // Pre-render the busiest drum voices once (same synthesis, rendered offline into buffers), so every hit
  // costs 2 audio nodes instead of 3-8: much less main-thread and audio-thread work in busy grooves.
  // Several variants per voice keep the natural hit-to-hit variation of the noise.
  async bake() {
    const SR = this.c.sampleRate;
    const voices = {
      kick: [0.45, 0.42, 1, (I, d) => I.kick(0.005, 0.42, d)],
      bigSnare: [0.32, 0.4, 3, (I, d) => I.bigSnare(0.005, 0.4, d)],
      hat: [0.1, 0.6, 3, (I, d) => I.hat(0.005, 0.6, d, false)],
      hatOpen: [0.4, 0.6, 2, (I, d) => I.hat(0.005, 0.6, d, true)],
      clap: [0.26, 0.35, 3, (I, d) => I.clap(0.005, 0.35, d)],
      sleigh: [0.25, 0.6, 4, (I, d) => I.sleigh(0.005, 0.6, d)],
    };
    const bank = {};
    for (const [name, [len, v, n, fn]] of Object.entries(voices)) {
      bank[name] = { v, bufs: [] };
      for (let k = 0; k < n; k++) {
        const off = new OfflineAudioContext(1, Math.ceil(SR * len), SR);
        fn(new Instruments(off, this.noiseBuf), off.destination);
        bank[name].bufs.push(await off.startRendering());
      }
    }
    const play = (b, t, v, dest) => {
      const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b.bufs[(Math.random() * b.bufs.length) | 0];
      g.gain.value = v / b.v; s.connect(g); g.connect(dest); s.start(Math.max(0, t - 0.005));
    };
    this.kick = (t, v, d) => play(bank.kick, t, v, d);
    this.bigSnare = (t, v, d) => play(bank.bigSnare, t, v, d);
    this.hat = (t, v, d, open) => play(open ? bank.hatOpen : bank.hat, t, v, d);
    this.clap = (t, v, d) => play(bank.clap, t, v, d);
    this.sleigh = (t, v, d) => play(bank.sleigh, t, v, d);
  }

  // ---------------------------------------------------------------- building blocks
  osc(type, f, t, end, dest, detune = 0) {
    const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(end); return o;
  }
  gain(dest, v = 1) { const g = this.c.createGain(); g.gain.value = v; g.connect(dest); return g; }
  filt(type, f, dest, q = 0.7) { const b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; }
  // exponential pluck/strike envelope, returns stop time
  strike(g, t, a, peak, decay) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay); return t + a + decay + 0.03;
  }
  // sustained envelope: attack, hold until dur, release; returns stop time
  hold(g, t, a, peak, dur, rel) {
    const h = t + Math.max(a, dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, h); g.gain.linearRampToValueAtTime(0, h + rel);
    return h + rel + 0.03;
  }
  vibrato(targets, t, end, rate = 5.4, depth = 10, delay = 0.15) {
    const l = this.c.createOscillator(), lg = this.c.createGain(); l.frequency.value = rate;
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(depth, t + delay + 0.25);
    l.connect(lg); for (const o of targets) lg.connect(o.detune); l.start(t); l.stop(end);
  }
  noise(t, dur, dest, type, f, q = 1, peak = 0.3, a = 0.002, f2 = null) {
    const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(), g = this.c.createGain();
    s.buffer = this.noiseBuf; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q;
    if (f2) b.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + a + dur);
    const end = this.strike(g, t, a, peak, dur); s.connect(b); b.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(end);
  }

  // ---------------------------------------------------------------- tuned percussion / plucked
  piano(n, t, v, dest, dur = 1) {
    const f = midi(n), d = Math.max(0.5, Math.min(3, 2.6 - (n - 48) * 0.035)), out = this.filt('lowpass', 2400 + v * 4000, dest);
    [[1, 1], [2.001, 0.45], [3.003, 0.2], [4.01, 0.09]].forEach(([m, a], i) => {
      const g = this.gain(out, 0); const end = this.strike(g, t, 0.003, v * 0.22 * a, Math.min(d / (1 + i * 0.7), dur + 0.6));
      this.osc('sine', f * m, t, end, g);
    });
    this.noise(t, 0.03, dest, 'bandpass', 2600, 1.2, v * 0.04);
  }
  harp(n, t, v, dest) {
    const f = midi(n), out = this.filt('lowpass', 3200, dest), g = this.gain(out, 0), g2 = this.gain(out, 0);
    this.osc('triangle', f, t, this.strike(g, t, 0.002, v * 0.2, 1.4), g);
    this.osc('sine', f * 2, t, this.strike(g2, t, 0.002, v * 0.07, 0.5), g2);
  }
  pizz(n, t, v, dest) {
    const f = midi(n), lp = this.c.createBiquadFilter(), g = this.gain(dest, 0);
    lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(Math.min(6000, f * 8), t); lp.frequency.exponentialRampToValueAtTime(Math.max(120, f * 1.5), t + 0.25); lp.connect(g);
    const end = this.strike(g, t, 0.002, v * 0.28, 0.32); this.osc('sawtooth', f, t, end, lp); this.osc('triangle', f, t, end, lp);
  }
  celesta(n, t, v, dest) {
    const f = midi(n), g = this.gain(dest, 0), g2 = this.gain(dest, 0);
    this.osc('sine', f, t, this.strike(g, t, 0.002, v * 0.16, 1.1), g);
    this.osc('sine', f * 4, t, this.strike(g2, t, 0.001, v * 0.05, 0.25), g2);
  }
  glock(n, t, v, dest) {
    const f = midi(n);
    [[1, 1, 1.6], [2.76, 0.35, 0.6], [5.4, 0.14, 0.25]].forEach(([m, a, d]) => { const g = this.gain(dest, 0); this.osc('sine', f * m, t, this.strike(g, t, 0.001, v * 0.13 * a, d), g); });
  }
  marimba(n, t, v, dest) {
    const f = midi(n), g = this.gain(dest, 0), g2 = this.gain(dest, 0);
    this.osc('sine', f, t, this.strike(g, t, 0.002, v * 0.26, 0.38), g);
    this.osc('sine', f * 4, t, this.strike(g2, t, 0.001, v * 0.08, 0.05), g2);
  }
  // steel pan: bright, slightly inharmonic metallic strike with a soft "boing" bloom
  steel(n, t, v, dest) {
    const f = midi(n);
    [[1, 1, 0.9], [2, 0.5, 0.45], [3.01, 0.22, 0.25], [4.2, 0.1, 0.12]].forEach(([m, a, d]) => {
      const g = this.gain(dest, 0); const o = this.osc('sine', f * m, t, this.strike(g, t, 0.004, v * 0.2 * a, d), g);
      o.frequency.setValueAtTime(f * m * 1.012, t); o.frequency.exponentialRampToValueAtTime(f * m, t + 0.05);
    });
  }
  // plucked string (nylon guitar / zither): bright attack that darkens quickly
  pluck(n, t, v, dest, dur = 0.8) {
    const f = midi(n), lp = this.filt('lowpass', Math.min(9000, f * 9), dest, 0.9), g = this.gain(lp, 0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.5), t + Math.min(0.9, dur));
    const end = this.strike(g, t, 0.002, v * 0.17, Math.max(0.35, Math.min(1.4, dur * 1.2)));
    this.osc('sawtooth', f, t, end, g); this.osc('triangle', f * 2, t, end, g, 4);
    this.noise(t, 0.012, dest, 'bandpass', f * 4, 2, v * 0.06);
  }
  // chiptune square lead (25% pulse feel from two detuned squares), light vibrato
  chip(n, t, dur, v, dest) {
    const f = midi(n), lp = this.filt('lowpass', 5200, dest, 0.5), g = this.gain(lp, 0);
    const end = this.hold(g, t, 0.004, v * 0.065, Math.max(0.03, dur - 0.02), 0.03);
    const a = this.osc('square', f, t, end, g), b = this.osc('square', f * 2, t, end, this.gain(g, 0.25));
    if (dur > 0.22) this.vibrato([a, b], t, end, 6, 14, 0.12);
  }
  chipBass(n, t, dur, v, dest) {
    const f = midi(n), g = this.gain(dest, 0);
    this.osc('triangle', f, t, this.hold(g, t, 0.003, v * 0.36, Math.max(0.04, dur - 0.02), 0.02), g);
  }
  chipNoise(t, v, dest, long = false) { this.noise(t, long ? 0.16 : 0.035, dest, 'highpass', long ? 2500 : 6000, 0.5, v * 0.22); }
  // little songbird: two quick upward chirps
  chirp(t, v, dest, f = 2800) {
    for (const [dt, a, b] of [[0, f, f * 1.45], [0.085, f * 1.1, f * 1.6]]) {
      const g = this.gain(dest, 0), o = this.osc('sine', a, t + dt, this.strike(g, t + dt, 0.006, v * 0.05, 0.06), g);
      o.frequency.exponentialRampToValueAtTime(b, t + dt + 0.05);
    }
  }
  shaker(t, v, dest) { this.noise(t, 0.05, dest, 'highpass', 6500, 0.7, v * 0.12, 0.012); }

  woodblock(t, v, dest, f = 1100) {
    const bp = this.filt('bandpass', f, dest, 8), g = this.gain(bp, 0);
    this.osc('sine', f, t, this.strike(g, t, 0.001, v * 0.9, 0.06), g);
    this.noise(t, 0.015, dest, 'bandpass', f * 1.5, 3, v * 0.12);
  }

  // ---------------------------------------------------------------- sustained
  strings(n, t, dur, v, dest, { att = 0.12, rel = 0.3, tremolo = 0 } = {}) {
    const f = midi(n), lp = this.filt('lowpass', Math.min(8000, 1300 + f * 2.4), dest, 0.6), g = this.gain(lp, 0);
    const end = this.hold(g, t, att, v * 0.07, dur, rel);
    const os = [-9, 0, 8].map((d) => this.osc('sawtooth', f, t, end, g, d)); this.vibrato(os, t, end, 5.2, 7, 0.1);
    if (tremolo) { const l = this.c.createOscillator(), lg = this.c.createGain(); l.frequency.value = tremolo; lg.gain.value = v * 0.05; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(end); }
  }
  brass(n, t, dur, v, dest, { att = 0.04, rel = 0.14 } = {}) {
    const f = midi(n), lp = this.c.createBiquadFilter(), g = this.gain(dest, 0); lp.type = 'lowpass'; lp.Q.value = 1.2; lp.connect(g);
    const top = Math.min(9000, 900 + f * 3.5 * (0.6 + v * 0.6));
    lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(top, t + att + 0.03); lp.frequency.exponentialRampToValueAtTime(top * 0.65, t + att + 0.25);
    const end = this.hold(g, t, att, v * 0.09, dur, rel);
    const os = [-5, 5].map((d) => { const o = this.osc('sawtooth', f * 0.985, t, end, lp, d); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); return o; });
    this.vibrato(os, t, end, 5, 6, 0.3);
  }
  horn(n, t, dur, v, dest) {
    const f = midi(n), lp = this.filt('lowpass', 600 + f * 1.3, dest, 0.8), g = this.gain(lp, 0);
    const end = this.hold(g, t, 0.08, v * 0.12, dur, 0.3);
    this.vibrato([this.osc('sawtooth', f, t, end, g), this.osc('triangle', f, t, end, g, 4)], t, end, 4.8, 6, 0.3);
  }
  flute(n, t, dur, v, dest, glideTo = null) {
    const f = midi(n), g = this.gain(dest, 0), end = this.hold(g, t, 0.05, v * 0.14, dur, 0.12);
    const o = this.osc('sine', f, t, end, g), h = this.gain(g, 0.12), o2 = this.osc('triangle', f * 2, t, end, h);
    if (glideTo) { o.frequency.exponentialRampToValueAtTime(midi(glideTo), t + dur); o2.frequency.exponentialRampToValueAtTime(midi(glideTo) * 2, t + dur); }
    this.vibrato([o, o2], t, end, 5.6, 12, 0.18);
    this.noise(t, dur * 0.8, dest, 'bandpass', Math.min(9000, f * 2), 2, v * 0.035, 0.04);
  }
  choir(n, t, dur, v, dest, { att = 0.35, rel = 0.6 } = {}) {
    const f = midi(n), sum = this.gain(dest, 1), g = this.c.createGain(); g.gain.value = 0;
    const end = this.hold(g, t, att, v * 0.5, dur, rel);
    const f1 = this.filt('bandpass', 760, sum, 5), f2 = this.filt('bandpass', 1180, sum, 6), f3 = this.filt('bandpass', 2600, this.gain(sum, 0.4), 8);
    g.connect(f1); g.connect(f2); g.connect(f3);
    const os = [-11, 0, 10].map((d) => this.osc('sawtooth', f, t, end, g, d)); this.vibrato(os, t, end, 5, 9, 0.2);
  }

  // ---------------------------------------------------------------- drums
  timpani(n, t, v, dest) {
    const f = midi(n), g = this.gain(dest, 0), g2 = this.gain(dest, 0);
    const o = this.osc('sine', f * 1.03, t, this.strike(g, t, 0.004, v * 0.6, 1.3), g); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    this.osc('sine', f * 1.5, t, this.strike(g2, t, 0.004, v * 0.2, 0.5), g2);
    this.noise(t, 0.12, dest, 'lowpass', 700, 1, v * 0.3);
  }
  timpRoll(n, t, len, v, dest) { const step = 0.055; for (let x = 0; x < len; x += step) this.timpani(n, t + x, v * (0.25 + 0.75 * (x / len)) * 0.55, dest); }
  taiko(t, v, dest, f = 105) {
    const g = this.gain(dest, 0), o = this.osc('sine', f, t, this.strike(g, t, 0.003, v * 0.85, 0.55), g);
    o.frequency.exponentialRampToValueAtTime(f * 0.45, t + 0.25);
    this.noise(t, 0.07, dest, 'lowpass', 1300, 1, v * 0.4);
    this.noise(t, 0.3, dest, 'bandpass', 220, 1.5, v * 0.25);
  }
  snare(t, v, dest) {
    this.noise(t, 0.15, dest, 'bandpass', 2300, 0.7, v * 0.35);
    const g = this.gain(dest, 0); const o = this.osc('triangle', 210, t, this.strike(g, t, 0.001, v * 0.25, 0.08), g); o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
  }
  // ---- battle drum kit: punchy kick, cracking snare, crisp hats, deep toms
  kick(t, v, dest) {
    const g = this.gain(dest, 0), o = this.osc('sine', 150, t, this.strike(g, t, 0.002, v * 1.0, 0.32), g);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    const g2 = this.gain(dest, 0), o2 = this.osc('triangle', 95, t, this.strike(g2, t, 0.001, v * 0.35, 0.05), g2);
    o2.frequency.exponentialRampToValueAtTime(40, t + 0.05);
    this.noise(t, 0.018, dest, 'highpass', 2500, 0.7, v * 0.25); // beater click
  }
  bigSnare(t, v, dest) {
    const g = this.gain(dest, 0), o = this.osc('triangle', 240, t, this.strike(g, t, 0.001, v * 0.45, 0.11), g);
    o.frequency.exponentialRampToValueAtTime(165, t + 0.1);
    this.noise(t, 0.2, dest, 'bandpass', 1900, 0.6, v * 0.55);
    this.noise(t, 0.12, dest, 'highpass', 5000, 0.7, v * 0.28);
  }
  hat(t, v, dest, open = false) {
    this.noise(t, open ? 0.32 : 0.045, dest, 'highpass', 7800, 0.8, v * 0.16);
    this.noise(t, open ? 0.2 : 0.03, dest, 'bandpass', 11000, 1.2, v * 0.08);
  }
  tom(t, v, dest, f = 140) {
    const g = this.gain(dest, 0), o = this.osc('sine', f * 1.4, t, this.strike(g, t, 0.002, v * 0.7, 0.35), g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    this.noise(t, 0.06, dest, 'lowpass', 1500, 1, v * 0.25);
  }
  // ---- hype / funk kit
  clap(t, v, dest) { for (let k = 0; k < 3; k++) this.noise(t + k * 0.011, k === 2 ? 0.16 : 0.02, dest, 'bandpass', 1500, 1.1, v * 0.4); }
  // slap bass: plucky saw through a snapping low-pass, with a sub sine underneath
  funkBass(n, t, v, dest, dur = 0.16) {
    const f = midi(n), g = this.gain(dest, 0), lp = this.filt('lowpass', 2400, g, 7);
    lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.13);
    const end = this.strike(g, t, 0.003, v * 0.3, dur);
    this.osc('sawtooth', f, t, end, lp); this.osc('square', f * 0.5, t, end, lp, 4);
    const g2 = this.gain(dest, 0); this.osc('sine', f, t, this.strike(g2, t, 0.003, v * 0.35, dur * 1.1), g2);
  }
  // muted funk-guitar "chicken scratch": a very short, bright, band-passed chord
  chick(notes, t, v, dest) {
    const g = this.gain(dest, 0), bp = this.filt('bandpass', 1800, g, 1.4), end = this.strike(g, t, 0.002, v * 0.11, 0.07);
    for (const n of notes) this.osc('sawtooth', midi(n), t, end, bp, (Math.random() - 0.5) * 12);
  }
  // build-up riser: filtered noise sweeping upward over 'len' seconds
  riser(t, len, v, dest) {
    const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(), g = this.gain(dest, 0);
    s.buffer = this.noiseBuf; s.loop = true; b.type = 'bandpass'; b.Q.value = 2.5;
    b.frequency.setValueAtTime(350, t); b.frequency.exponentialRampToValueAtTime(9000, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.22, t + len * 0.97); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(b); b.connect(g); s.start(t, Math.random()); s.stop(t + len + 0.05);
  }
  // the drop: a big sub boom that slides down
  subDrop(t, v, dest) {
    const g = this.gain(dest, 0), o = this.osc('sine', 110, t, this.strike(g, t, 0.004, v * 0.9, 1.1), g);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.9);
  }
  cymbal(t, v, dest, len = 1.8) { this.noise(t, len, dest, 'highpass', 5200, 0.6, v * 0.22); this.noise(t, len * 0.6, dest, 'bandpass', 9000, 1, v * 0.12); }
  gong(t, v, dest, f = 62) {
    [[1, 1, 3.2], [1.48, 0.45, 2.4], [2.13, 0.3, 1.6], [2.9, 0.18, 1.1], [3.7, 0.1, 0.8]].forEach(([m, a, d]) => {
      const g = this.gain(dest, 0); const o = this.osc('sine', f * m, t, this.strike(g, t, 0.01, v * 0.3 * a, d), g); o.frequency.exponentialRampToValueAtTime(f * m * 0.985, t + d);
    });
    this.noise(t, 1.4, dest, 'bandpass', 1400, 0.8, v * 0.1, 0.05);
  }
  // sleigh bells: a shaken cluster of tiny inharmonic bells + a bright metallic hiss
  sleigh(t, v, dest) {
    for (let k = 0; k < 4; k++) { const tt = t + k * 0.008 + Math.random() * 0.006, g = this.gain(dest, 0), f = 4600 + Math.random() * 3600; this.osc('sine', f, tt, this.strike(g, tt, 0.001, v * 0.028, 0.09 + Math.random() * 0.06), g); }
    this.noise(t, 0.07, dest, 'highpass', 7500, 0.7, v * 0.05, 0.002);
  }
  // deep church bell: inharmonic partials (hum, prime, tierce, quint, nominal) with a long ring
  toll(n, t, v, dest) {
    const f = 440 * Math.pow(2, (n - 69) / 12);
    [[0.5, 0.5, 4.5], [1, 1, 3.2], [1.19, 0.45, 2.4], [1.5, 0.3, 2], [2, 0.35, 1.6], [2.74, 0.15, 1]].forEach(([m, a, len]) => {
      const g = this.gain(dest, 0); this.osc('sine', f * m, t, this.strike(g, t, 0.004, v * 0.07 * a, len), g);
    });
  }
  triangleBell(t, v, dest) { [[4200, 1], [5900, 0.5], [7300, 0.3]].forEach(([f, a]) => { const g = this.gain(dest, 0); this.osc('sine', f, t, this.strike(g, t, 0.001, v * 0.05 * a, 1.3), g); }); }
}
