// IU Arena recording mode (globalThis.IUArenaRecording === true before start-up). The real simulation, fighters,
// arenas and effects play ten short staged scenes, drawn picture by picture on request: no clock, no
// requestAnimationFrame, no network, no saves. The storyboard in words is in IU-VIDEO.md; keep the two in step.
import * as THREE from 'three';
import { Renderer } from '../render/renderer.js';
import { GameView } from '../render/gameView.js';
import { World } from '../sim/world.js';
import { FIGHTERS, FIGHTER_INDEX } from '../data/fighters.js';
import { t, isRTL } from '../core/i18n.js';
import { clamp, lerp } from '../core/util.js';
import { seed } from './seed.js';

const W = 1280, H = 720, FPS = 30, BPM = 120, SUB = 2;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, out3 = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const put = (p, x, z, face) => Object.assign(p, { x, z, face, vx: 0, vz: 0 });
// full speed up to the hit on beat b, a second of slow motion while they fly, then full speed again
const slowAfter = (b, len = 2) => (u) => (u < b ? 1 : u < b + len ? lerp(0.35, 0.5, (u - b) / len) : lerp(0.5, 1, ease(u - b - len)));

// Times: u = beats since the scene began, s = simulated seconds. Inputs are what a player's keys would send.
const SCENES = [
  {
    tag: 'arrive', act: 0, beats: 4, action: 'Four fighters face each other on a tiny floating moon', cues: [[0, 'lift'], [2, 'ring']],
    arena: 'moon', seed: 5, fighters: ['orbit', 'bulwark', 'flare', 'nova'],
    setup: (w, P) => P.forEach((p, i) => { const a = Math.PI * (0.25 + i * 0.5); put(p, Math.cos(a) * 4.6, Math.sin(a) * 4.6, a + Math.PI); }),
    cam: (u) => { const k = ease(u / 4), a = lerp(0.9, 0.1, k), d = lerp(27, 17, k); return { p: [Math.sin(a) * d, lerp(3, 8.5, k), Math.cos(a) * d], l: [0, lerp(-1.5, 0.6, k), 0], fov: 46 }; },
    text: (u, d) => d.title('GRAVITY SUMO', u, 0.6, 4),
  },
  {
    tag: 'push', act: 0, beats: 6, action: 'Orbit taps pulse and blasts Mossy over the edge', cues: [[2, 'hit'], [5, 'finish']],
    arena: 'moon', seed: 8, fighters: ['orbit', 'mossy'],
    setup: (w, [a, b]) => { put(a, 7.4, 0.2, 0); put(b, 9.7, 0, Math.PI); },
    input: (i, s) => (i === 0 ? { pulse: s > 0.92 && s < 0.99, aim: 0 } : {}), speed: slowAfter(2),
    cam: (u) => ({ p: [lerp(9.4, 11, ease(u / 6)), 2.7, 9.4], l: [lerp(9, 11.4, ease(u / 5)), lerp(1.2, 0.2, ease(u / 6)), 0], fov: 42 }),
    text: (u, d) => d.title(t('demo.push'), u, 2, 6),
  },
  {
    tag: 'rush', act: 1, beats: 6, action: 'Zip rushes through three rivals like bowling pins', cues: [[2, 'boost'], [3, 'hit']],
    arena: 'moon', seed: 12, fighters: ['zip', 'orbit', 'magnus', 'ringo'],
    setup: (w, [a, b, c, d]) => { put(a, -5.6, 7.4, 0); put(b, -1.6, 7.55, Math.PI); put(c, 0.9, 7.2, Math.PI); put(d, 3.4, 7.6, Math.PI); },
    input: (i, s) => (i === 0 ? { abil: s > 0.98 ? 1 : 0, aim: 0 } : {}), speed: slowAfter(2.3, 2),
    cam: (u, P) => { const a = P[0], k = ease((u - 2) / 3); return { p: mix([a.x + 3.4, 1.1, a.z + 3.2], [a.x + 2.2, 2.4, a.z + 6.6], k), l: mix([a.x, 0.95, a.z], [a.x + 0.8, 0.8, a.z - 0.4], k), fov: lerp(42, 52, k) }; },
    text: (u, d) => d.card('zip', u),
  },
  {
    tag: 'beam', act: 1, beats: 6, action: 'Nova fires a solar beam across the ice', cues: [[2, 'blade'], [4, 'skid']],
    arena: 'ice', seed: 6, fighters: ['nova', 'vortex', 'magnus', 'mossy'],
    setup: (w, [a, b, c, d]) => { put(a, 1.6, 0, 0); put(b, 9, 1, Math.PI); put(c, 8, -0.9, Math.PI); put(d, 6.4, 0.3, Math.PI); },
    input: (i, s) => (i === 0 ? { abil: s > 0.98 ? 1 : 0, aim: 0 } : {}), speed: slowAfter(2),
    cam: (u) => { const k = out3((u - 1.8) / 3); return { p: mix([5.2, 1.3, 3.4], [-1.4, 3.6, 7.4], k), l: mix([1.6, 1, 0], [6.4, 0.7, 0], k), fov: 44 }; },
    text: (u, d) => d.card('nova', u),
  },
  {
    tag: 'quake', act: 1, beats: 8, action: 'Surrounded, Bulwark leaps up and slams everyone away', cues: [[3, 'jump'], [4, 'hit']],
    arena: 'moon', seed: 2, fighters: ['bulwark', 'zip', 'flare', 'mossy'],
    setup: (w, [a, b, c, d]) => { put(a, 6.6, 0.8, 0.5); put(b, 9.9, 2.7, 3.6); put(c, 9.2, -2.1, 2.4); put(d, 6, 4.4, -1.5); },
    input: (i, s, w, p) => { const a = w.players[0]; return i === 0 ? { abil: s > 1.56 ? 1 : 0 } : s > 0.7 && s < 1.2 ? { mx: (a.x - p.x) * 0.16, mz: (a.z - p.z) * 0.16 } : {}; }, speed: slowAfter(4),
    cam: (u) => { const k = ease(u / 8); return { p: mix([14.4, 1.7, 9.4], [16, 4.4, 9.8], k), l: [7.8, 1, 0.8], fov: 44 }; },
    text: (u, d) => d.card('bulwark', u),
  },
  {
    tag: 'meteor', act: 2, beats: 8, action: 'Starfall calls a meteor down onto Twin Moons', cues: [[2, 'lift'], [4, 'hit']],
    arena: 'twin', seed: 4, fighters: ['starfall', 'frostbite', 'zip', 'wisp'],
    setup: (w, [a, b, c, d]) => { const X = w.A.offset; put(a, X - 3.4, 0.6, 0.1); put(b, X + 2.6, 2.2, 3.6); put(c, X + 3, -0.4, 3); put(d, X + 0.9, -0.9, 2.6); },
    input: (i, s) => (i === 0 ? { abil: s > 1 ? 1 : 0, aim: 0.1 } : {}), speed: slowAfter(4),
    cam: (u, P, w) => { const k = ease((u - 1) / 6), X = w.A.offset; return { p: mix([X + 4.6, 1.6, 10.5], [X + 8.4, 5.4, 12.6], k), l: mix([X - 0.6, 2.2, 0.5], [X + 1.2, 0.8, 0.5], k), fov: 48 }; },
    text: (u, d) => d.card('starfall', u),
  },
  {
    tag: 'black-hole', act: 2, beats: 8, action: 'Vortex traps three rivals in a black hole that bursts', cues: [[2, 'switch'], [6, 'hit']],
    arena: 'asteroid', seed: 4, fighters: ['vortex', 'orbit', 'nova', 'flare'],
    setup: (w, P) => { w.A = { ...w.A, rotation: 0 }; put(P[0], 0.6, 0, 0); P.slice(1).forEach((p, i) => { const a = (i / 3) * 6.283 + 1, d = 3.6; put(p, 4.8 + Math.cos(a) * d, Math.sin(a) * d, a); }); },
    input: (i, s, w, p) => { if (i === 0) return { abil: s > 1 ? 1 : 0, aim: 0 }; const x = p.x - 4.8, d = Math.hypot(x, p.z) || 1; return s > 1.1 && s < 3 ? { mx: (x / d) * 0.4 - (p.z / d) * 0.4, mz: (p.z / d) * 0.4 + (x / d) * 0.4 } : {}; }, speed: slowAfter(6, 1.5),
    cam: (u) => { const k = ease(u / 6), a = lerp(1.9, 1.0, k), d = lerp(12.5, 9.8, k) + 3 * ease((u - 6) / 2); return { p: [4.4 + Math.cos(a) * d, lerp(5.6, 3.8, k), Math.sin(a) * d], l: [4.4, 0.8, 0], fov: 46 }; },
    text: (u, d) => d.card('vortex', u),
  },
  {
    tag: 'sudden-death', act: 2, beats: 4, action: 'The moon shrinks while four fighters battle on', cues: [[0, 'engine'], [2, 'hit']],
    arena: 'moon', seed: 21, fighters: ['orbit', 'bulwark', 'zip', 'flare'], bots: 'hard', pre: 0.1,
    setup: (w, P) => { P.forEach((p, i) => { const a = i * 1.57 + 0.4; put(p, Math.cos(a) * 3, Math.sin(a) * 3, a + 3.14); }); w.roundT = 55; w.suddenDeath = true; },
    cam: (u) => { const k = ease(u / 4), a = lerp(0.5, -0.2, k), d = lerp(20, 15.5, k); return { p: [Math.sin(a) * d, lerp(12, 7.5, k), Math.cos(a) * d], l: [0, -0.3, 0], fov: 42 }; },
    text: (u, d) => d.title(t('hud.sudden'), u, 0.3, 4, '#ff4a5e'),
  },
  {
    tag: 'swap', act: 3, beats: 8, action: 'Cornered at the edge, Orbit swaps places and knocks Bulwark off', cues: [[1, 'engine'], [4, 'switch'], [7, 'finish']],
    arena: 'moon', seed: 13, fighters: ['orbit', 'bulwark'],
    setup: (w, [a, b]) => { put(a, 5.75, 0, Math.PI); put(b, -4.9, 0, 0); w.roundT = 47; w.suddenDeath = true; },
    input: (i, s) => (i === 0 ? { aim: s < 1.2 ? Math.PI : 0, abil: s > 0.66 ? 1 : 0, pulse: s > 1.185 && s < 1.262 } : { mx: s > 0.15 ? 0.85 : 0, dash: s > 1.02 ? 1 : 0, aim: 0 }),
    speed: (u) => (u < 4 ? 0.585 : u < 5.4 ? 0.34 : 0.9),
    cam: (u) => { const k = ease((u - 2) / 5); return { p: mix([3.4, 2.4, 11.4], [6, 2.4, 9], k), l: mix([1.4, 0.8, 0], [6.4, 0, 0], k), fov: 44 }; },
    text: (u, d) => d.card('orbit', u),
  },
  {
    tag: 'champion', act: 3, beats: 8, action: 'Orbit dances on the winner podium in falling confetti', cues: [[2, 'ring'], [4, 'finish']],
    arena: 'moon', seed: 31, fighters: ['orbit', 'bulwark', 'zip', 'flare'], pre: 0.2, podium: true,
    cam: (u) => { const k = ease(u / 8), a = lerp(-0.35, 0.2, k); return { p: [Math.sin(a) * 12.5, lerp(2.4, 3.4, k), Math.cos(a) * 12.5], l: [0, 2.3, 0], fov: 40 }; },
    text: (u, d) => { d.title('GRAVITY SUMO', u, 1, 99); d.line(t('demo.last'), u, 3); },
  },
];

let R, V, world, sc, si = -1, done = -1, st = 0, u = 0, out, g;
const starts = SCENES.map((_, i) => SCENES.slice(0, i).reduce((n, s) => n + s.beats, 0));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

async function open() {
  document.getElementById('ui')?.remove(); document.getElementById('boot')?.remove();
  out = document.createElement('canvas'); out.width = W; out.height = H; g = out.getContext('2d', { alpha: false });
  R = new Renderer(document.getElementById('gl'));
  // always 1280x720, whatever the window or the screen. Drawn at double size and scaled down for smooth edges: the graphics
  // card's own edge smoothing (MSAA) rounds a few pixels differently each time, and two recordings must be identical
  R.resize = () => { R.w = W; R.h = H; R.gl.setPixelRatio(2); R.gl.setSize(W, H, false); R.composer.setPixelRatio(2); R.composer.setSize(W, H); const b = [W * R.q.bloomScale, H * R.q.bloomScale]; R.bloom.resolution.set(...b); R.bloom.setSize(...b); R.final.uniforms.uRes.value.set(W * 2, H * 2); R.camera.aspect = W / H; R.camera.updateProjectionMatrix(); };
  R.setQuality('high'); R.q = { ...R.q, msaa: 0 }; R.buildComposer(); R.resize();
  R.canvas.style.display = 'none'; out.style.cssText = 'position:fixed;inset:0;margin:auto;max-width:100%;max-height:100%'; document.body.append(out);
  const all = SCENES.map((s) => FIGHTERS[FIGHTER_INDEX[s.fighters[0]]]).map((f) => f.name + t(`f.${f.id}.a`)).join('') + t('demo.push') + t('demo.last') + t('hud.sudden');
  await Promise.all([700, 900].map((w) => document.fonts.load(font(40, w), all).catch(() => {})));
}

// every scene gets a fresh stage, so what came before can never change its pictures
const built = new Set();
async function begin(i) {
  if (!built.has(i)) { // the first build in a page also draws shared textures with random numbers: start over once they exist
    built.add(i); stage(i, true);
    const env = V.envScene(V.arenaDef); await V.compileFor(env.scene); if (!envs.has(V.arenaDef.id)) V.bakeEnv(V.arenaDef, env); // all shaders side by side, not one by one
    V.buildEnv(); await V.compileFor(R.scene);
  }
  stage(i);
}
const envs = new Map(); // reflections, one per arena
function stage(i, first) {
  sc = SCENES[i]; si = i; done = -1; seed(1000 + i * 77);
  if (V) V.scene.traverse((o) => { o.geometry?.dispose(); o.shadow?.map?.dispose?.(); if (o.isInstancedMesh) o.dispose(); });
  R.scene = new THREE.Scene(); R.renderPass.scene = R.scene; R.fx.flash.setRGB(0, 0, 0); R.fx.aberration = 0; R.fx.warp.set(0.5, 0.5, 0, 0); R.fx.sat = 1;
  R.camera.clearViewOffset();
  V = new GameView(R, null); V.envCache = envs; V.bootDefer = !!first; V.prewarm = () => {}; V.setQuality(R.q); V.festive = true; V.cam.update = look; V.setArena(sc.arena);
  const players = sc.fighters.map((fighter, slot) => ({ slot, fighter, name: '', bot: sc.bots || null }));
  V.setRoster(players, -1);
  world = new World({ arena: sc.arena, seed: sc.seed, roundsToWin: 99, players }); world.drainEvents();
  world.phase = 'play'; world.phaseT = 0; world.puTimer = world.astTimer = 999; world.updateRoundFlow = () => {};
  for (const p of world.players) p.abilCd = 0;
  sc.setup?.(world, world.players);
  u = 0; st = -(sc.pre ?? 0.5); for (let n = Math.round(-st * FPS * SUB), k = 0; k < n; k++) step(1 / FPS / SUB, 1);
  st = 0; V.cam.trauma = V.cam.punch = 0; R.fx.aberration = 0; R.fx.flash.setRGB(0, 0, 0);
  if (sc.podium) { world.players.forEach((p, n) => { world.scores[p.slot] = 3 - n; }); V.handle({ type: 'matchEnd', w: 0 }, snapshot()); }
}

function look(dt) {
  const c = sc.cam(u, world.players, world), cam = this.cam; this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 1.9);
  const sh = this.trauma ** 2 * 0.45, n = (k) => Math.sin(this.t * 41 * k + k * 10) * 0.5 + Math.sin(this.t * 67 * k + k * 3) * 0.5;
  cam.position.set(c.p[0] + n(1.1) * sh, c.p[1] + n(1.7) * sh, c.p[2] + n(2.3) * sh); cam.lookAt(...c.l);
  if (cam.fov !== c.fov) { cam.fov = c.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
}

const snapshot = () => ({
  phase: sc.podium && V.podium ? 'matchEnd' : 'play', phaseT: 0, roundT: world.roundT, round: 1, sd: world.suddenDeath, roundWinner: sc.podium ? 0 : -1, matchWinner: sc.podium ? 0 : -1, scores: world.scores,
  arena: { r: world.S.r, angle: world.S.angle, bridge: world.S.bridge, bridgeWarn: world.S.bridgeWarn },
  players: world.players.map((p) => ({ ...p, st: undefined, hideRing: true })), powerups: [], asteroids: world.asteroids, wells: world.wells, objs: world.objs,
});

function step(real, speed) {
  const dt = real * speed, inputs = {};
  for (const p of world.players) inputs[p.slot] = { mx: 0, mz: 0, pulse: false, dash: 0, abil: 0, emote: 0, ...(st >= 0 ? sc.input?.(p.slot, st, world, p) : null) };
  world.tick(inputs, dt); st += dt;
  const view = snapshot();
  for (const e of world.drainEvents()) {
    if (['roundStart', 'roundEnd', 'count', 'go', 'matchEnd'].includes(e.type)) continue;
    globalThis.__demoLog?.(sc.tag, u, e);
    if (e.type === 'ko') e.final = false;
    V.handle(e, view); V.hitstop = 0;
  }
  V.update(dt, view); V.tickNovas(dt);
}

// ---- captions, in the player's language
const font = (px, w = 900) => `${w} ${px}px Orbitron, "Exo 2", Cairo, sans-serif`;
function word(txt, x, y, px, { a = 1, glow = '#ff3fa4', color = '#fff', align = 'center', w = 900, max = W - 120 } = {}) {
  if (a <= 0) return;
  g.save(); g.globalAlpha = Math.min(1, a); g.direction = isRTL() ? 'rtl' : 'ltr'; g.textAlign = align; g.font = font(px, w); const m = g.measureText(txt).width; if (m > max) g.font = font(px * max / m, w);
  g.shadowColor = glow; g.shadowBlur = px * 0.5; g.fillStyle = color; g.fillText(txt, x, y); g.shadowColor = '#000'; g.shadowBlur = px * 0.12; g.fillText(txt, x, y); g.restore();
}
const draw2d = {
  title(txt, u, a, b, glow) { const k = out3((u - a) / 0.6), z = clamp((b - u) / 0.3, 0, 1); word(txt, W / 2, 132 - (1 - k) * 40, 74, { a: Math.min(k, z), glow }); },
  line(txt, u, a) { const k = out3((u - a) / 0.6); word(txt, W / 2, 664 + (1 - k) * 24, 34, { a: k, glow: '#2ef2ff', w: 700 }); },
  card(id, u) { // fighter name over the name of their power
    const f = FIGHTERS[FIGHTER_INDEX[id]], k = out3((u - 0.4) / 0.6), c = hex(f.glow), x = 72 - (1 - k) * 50; if (k <= 0) return;
    g.save(); g.globalAlpha = k; const s = g.createLinearGradient(0, 0, 640, 0); s.addColorStop(0, 'rgba(4,2,16,.7)'); s.addColorStop(1, 'rgba(4,2,16,0)'); g.fillStyle = s; g.fillRect(0, 556, 640, 116); g.fillStyle = c; g.fillRect(48, 572, 6, 84); g.restore();
    const o = { a: k, glow: c, align: isRTL() ? 'end' : 'start', max: 660 }; word(f.name, x, 600, 26, { ...o, color: c, w: 700 }); word(t(`f.${id}.a`), x, 650, 46, o);
  },
};

export function startDemo() {
  const opening = open().then(() => begin(0)); opening.catch(() => {}); // get ready straight away; a failure is reported by draw()
  globalThis.IUArenaDemo = {
    bpm: BPM,
    music: 'Original upbeat electronic track with taiko drums and shamisen, 120 BPM in E minor: spacey intro, driving beat, heavier drums for sudden death, bright major ending',
    scenes: SCENES.map(({ tag, act, beats, action, cues }) => ({ tag, act, beats, action, cues })),
    async draw(sceneIndex, frameIndex, frameCount) {
      await opening;
      if (!SCENES[sceneIndex]) throw new RangeError('no scene ' + sceneIndex);
      if (sceneIndex !== si || frameIndex !== done + 1) await begin(sceneIndex);
      while (done < frameIndex) {
        done++;
        for (let j = 0; j < SUB; j++) { u = (done + j / SUB) * SCENES[si].beats / frameCount; step(1 / FPS / SUB, sc.speed ? sc.speed(u) : 1); }
      }
      R.render(1 / FPS, starts[si] + u); // the film grain runs on scene time too
      g.globalAlpha = 1; g.imageSmoothingQuality = 'high'; g.drawImage(R.canvas, 0, 0, W, H);
      sc.text?.(u, draw2d);
      const last = si === SCENES.length - 1 ? SCENES[si].beats - u : 9, dark = Math.max(si ? 0 : 1 - u / 0.8, last < 0.8 ? 1 - last / 0.8 : 0); // fade in at the start, out at the end
      if (dark > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`; g.fillRect(0, 0, W, H); }
      return out;
    },
  };
}
