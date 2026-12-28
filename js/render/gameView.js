// Orchestrates everything visible in a match: arena, fighters, pickups, asteroids,
// black holes, and turns sim events into VFX + camera + audio cues.
import { aura } from './icelife.js';
import * as THREE from 'three';
import { ArenaView } from './arenaView.js';
import { Sky } from './sky.js';
import { Aurora } from './aurora.js';
import { FX } from './fx.js';
import { CameraRig } from './camera.js';
import { createFighterView } from './fighters/index.js';
import { neonMat, glowMat, softTexture, GLSL_NOISE, setMatTier } from './materials.js';
import { ARENAS, ARENA_INDEX } from '../data/arenas.js';
import { FIGHTERS, FIGHTER_INDEX, SLOT_COLORS, fighterStats } from '../data/fighters.js';
import { edgeDistance } from '../sim/arena.js';
import { makeNoise3, rng, damp, clamp } from '../core/util.js';

// Detach + free GPU geometry of a spawned object (power-up, asteroid, well). Materials are left to the GC on
// purpose: disposing every material of a shader would delete the compiled program and the next spawn would stall.
const drop = (o) => { if (!o) return; o.removeFromParent(); o.traverse((c) => c.geometry?.dispose()); };
const PU_COLORS = { heavy: 0xffa040, blink: 0xc070ff, blackhole: 0x9b4dff, overcharge: 0xffe040, shield: 0x40d8ff };

export class GameView {
  constructor(renderer, audio) {
    this.r = renderer; this.audio = audio;
    this.scene = renderer.scene;
    this.scene.fog = new THREE.FogExp2(0x000000, 0.0);
    this.sky = new Sky(this.scene); this.aurora = new Aurora(this.scene);
    this.arena = new ArenaView(this.scene);
    this.fx = new FX(this.scene, renderer);
    this.cam = new CameraRig(renderer.camera);
    this.fighters = new Map();
    this.pus = new Map(); this.asts = new Map(); this.wellViews = []; this.objViews = new Map();
    this.lanes = new THREE.Group(); this.scene.add(this.lanes);
    this.t = 0; this.fxScale = 1; this.hitstop = 0;
    this.localSlot = -1;
    this.listeners = [];
  }

  on(fn) { this.listeners.push(fn); }
  emitUI(type, d) { for (const f of this.listeners) f(type, d); }

  setArena(id) {
    const def = ARENAS[ARENA_INDEX[id] ?? 0];
    if (this.arenaDef === def) return;
    this.arenaDef = def;
    this.sky.build(def.theme, this.r.q);
    this.arena.build(def, this.r.q, this.festive);
    this.scene.fog.color.set(def.theme.fog);
    if (this.bootDefer) this.envPending = true; else this.buildEnv();
  }

  // three.js builds a separate shader for every lit material per NUMBER of point lights. Each fighter
  // carries a glow light, so 4 fighters on the title, 2 in a practice lobby, 3 after adding a bot ...
  // recompiled the whole scene (~90 shaders, a long freeze) on every line-up change. Zero-brightness
  // spare lights keep the count at 4 (the most fighters a match can have), so nothing recompiles.
  padFighterLights() {
    const used = [...this.fighters.values()].filter((f) => f.pl).length;
    const want = this.r.q.lights ? Math.max(0, 4 - used) : 0;
    this.spareLights ||= [];
    while (this.spareLights.length < want) { const l = new THREE.PointLight(0xffffff, 0, 1, 2); l.position.set(0, -200, 0); this.scene.add(l); this.spareLights.push(l); }
    while (this.spareLights.length > want) this.scene.remove(this.spareLights.pop());
  }

  // Page finished loading: the work held back so the page loads fast (nothing is drawn before this)
  // Runs a moment AFTER the load event (not inside it), in separate tasks, so the page reports "loaded"
  // straight away and a first click or tap is handled in between (the env map + shader warm-up can take
  // seconds on a cold start).
  bootReady() {
    setTimeout(async () => {
      if (this.envPending && this.arenaDef) { // compile the reflection shaders in the background first: doing it on the spot froze the page for 2 s
        const def = this.arenaDef, env = this.envScene(def);
        try { await this.compileFor(env.scene); } catch (e) { console.warn('env', e); }
        if (!this.envCache?.has(def.id)) this.bakeEnv(def, env);
      }
      if (this.envPending) { this.envPending = false; this.buildEnv(); }
      setTimeout(() => {
        if (this.envPending) { this.envPending = false; this.buildEnv(); }
        this.bootDefer = false;
        const p = this.prewarmPending ? this.prewarm(true) : null; this.prewarmPending = false;
        Promise.resolve(p).then(() => this.warmArenas());
      }, 0);
    }, 250);
  }

  // Prepare a scene's shaders without blocking. They only match later if they are compiled while drawing into a
  // texture (not to the screen), because the colour output is part of the shader.
  compileFor(scene, target = null) {
    const gl = this.r.gl, old = gl.getRenderTarget(); gl.setRenderTarget(this.r.composer.readBuffer);
    try { return gl.compileAsync(scene, this.r.camera, target); } finally { gl.setRenderTarget(old); }
  }

  // Then, one at a time in the background: the skies' shaders and reflections of the arenas not shown yet, so
  // switching arena in the lobby is instant (the first switch used to freeze for up to a second).
  async warmArenas() {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const def of ARENAS) {
      await wait(500); if (this.envCache?.has(def.id)) continue;
      try {
        const tmp = new THREE.Scene(), sky = new Sky(tmp); sky.build(def.theme, this.r.q); await wait(30);
        await this.compileFor(tmp, this.scene);
        sky.dispose(); await wait(60);
        const env = this.envScene(def); await this.compileFor(env.scene); await wait(30);
        if (!this.envCache.has(def.id)) this.bakeEnv(def, env); // (someone may have switched to it meanwhile)
      } catch (e) { console.warn('warm arena', e); }
    }
  }

  buildEnv() {
    // reflection probe from the sky (gives glossy fighters a nebula to reflect)
    this.envCache ||= new Map();
    const def = this.arenaDef;
    this.scene.environment = this.envCache.get(def.id) || this.bakeEnv(def, this.envScene(def));
    this.scene.environmentIntensity = 0.65;
  }
  bakeEnv(def, { scene, sky }) {
    // one generator for the whole session: disposing it threw its blur shader away, so every arena
    // change recompiled it (a visible stall in the lobby)
    this.envCache ||= new Map();
    const pm = (this.pmrem ||= new THREE.PMREMGenerator(this.r.gl));
    const rt = pm.fromScene(scene, 0.02);
    this.envCache.set(def.id, rt.texture); // at most one per arena, kept for the session
    sky.dispose(); scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return rt.texture;
  }
  envScene(def) {
    const envScene = new THREE.Scene();
    const sky = new Sky(envScene); sky.build(def.theme, { stars: 0.3, env: true });
    sky.update(0, new THREE.PerspectiveCamera());
    const hemi = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(def.theme.rim).multiplyScalar(0.25), side: THREE.BackSide }));
    envScene.add(hemi);
    // bright softboxes so chrome/clearcoat gets nice highlights
    const box = (c, x, y, z, s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(6), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
    box(def.theme.key, -20, 40, 20, 30); box(def.theme.rim, 30, 10, -30, 25); box(def.theme.fill, 30, 5, 30, 18);
    return { scene: envScene, sky };
  }

  // lobby = true: only fighters whose slot / fighter / local flag changed are rebuilt.
  // Matches rebuild everyone and warm every shader up during their countdown.
  setRoster(players, localSlot, { lobby = false } = {}) {
    this.clearPodium();
    const key = (p) => `${p.slot}|${p.fighter}|${p.slot === localSlot}|${this.r.q.lights}`;
    const keep = new Map();
    if (lobby) for (const p of players) { const v = this.fighters.get(p.slot); if (v && v.rosterKey === key(p)) keep.set(p.slot, v); }
    for (const [slot, f] of this.fighters) if (keep.get(slot) !== f) { this.scene.remove(f.root); f.dispose(); }
    this.fighters = new Map(keep);
    this.localSlot = localSlot;
    this.roster = players;
    for (const p of players) {
      if (keep.has(p.slot)) { const v = keep.get(p.slot); v.name = p.name; continue; }
      const v = createFighterView(p.fighter, { slotColor: SLOT_COLORS[p.slot], local: p.slot === localSlot, lights: this.r.q.lights });
      v.stats = fighterStats(p.fighter);
      v.slot = p.slot; v.name = p.name; v.rosterKey = key(p);
      this.scene.add(v.root);
      this.fighters.set(p.slot, v);
    }
    this.padFighterLights();
    if (this.bootDefer) { this.prewarmPending = true; return; } // runs right after the page has loaded
    // lobby: every fighter's shaders were compiled at start-up and are kept alive (warmHolder), so a
    // new fighter appears instantly with nothing to compile
    if (!lobby) this.prewarm();
  }

  // Compile every shader a match can need up front (power-ups, asteroids, wells, effects), so the
  // first pickup / asteroid / pulse doesn't stall the frame while the GPU builds its program.
  // async = true (boot only): compile in parallel (KHR_parallel_shader_compile) without blocking the
  // page; frames are skipped meanwhile (this.warming) so the temporary objects are never seen.
  prewarm(async = false) {
    if (!this.scene) return;
    const tmp = new THREE.Group(); this.scene.add(tmp);
    for (const type of Object.keys(PU_COLORS)) { const v = this.makePowerup({ id: -1, type, x: 0, z: 0, t: 0 }); tmp.add(v.g); }
    const a = this.makeAsteroid({ id: -1, seed: 1, r: 1.2, x: 0, z: 0, vx: 1, vz: 0, rot: 0 }); tmp.add(a.g); tmp.add(a.lane);
    const wells = this.wellViews.length; this.updateWells(0, [{ x: 0, z: 0, t: 1 }]);
    for (const k of ['meteor', 'spore', 'ring']) { const v = this.makeObj({ k, x: 0, z: 0, t: 1, r: 3, owner: -1 }); tmp.add(v.g); }
    this.fx.ring(0, 0, 1, 0xffffff, { alpha: 0, dur: 0.01 }); this.fx.dome(0, -50, 0, 1, 0xffffff, { alpha: 0, dur: 0.01 }); this.fx.flash(0, -50, 0, 0xffffff, 0.01, 0.01, 0);
    // hidden parts (KO eyes, alt mouths, shield bubbles, auras) only compile when first shown — so show them for the compile
    // every fighter type, not just the ones on screen: switching fighters in the lobby then compiles
    // nothing. These copies are never drawn or disposed (disposing a fighter's materials deletes its
    // shaders when it was the last of its kind), so the programs stay ready for the whole session.
    if (!this.warmHolder) {
      this.warmHolder = FIGHTERS.map((f, i) => {
        const v = createFighterView(f.id, { slotColor: SLOT_COLORS[i % SLOT_COLORS.length], local: i === 0, lights: false });
        v.update(0.016, { x: 0, y: 0, z: -40, vx: 0, vz: 0, face: 0, state: 'alive', pulseCd: 0, dashCd: 0 }, {});
        tmp.add(v.root); return v;
      });
      this.warmHolderTier = this.r.q;
    }
    const hidden = []; this.scene.traverse((o) => { if (!o.visible && !o.isLight) { hidden.push(o); o.visible = true; } });
    // compile against the composer's render target: that's what we really draw into (linear, no tonemap),
    // and the program variant differs from drawing straight to the canvas
    const gl = this.r.gl, prev = gl.getRenderTarget();
    const finish = () => {
      // actually DRAW once (not just compile): on Windows, ANGLE finishes each shader's D3D variant on first draw
      try { gl.setRenderTarget(this.r.composer.readBuffer); gl.render(this.scene, this.r.camera); } catch (e) { console.warn('prewarm', e); }
      gl.setRenderTarget(prev);
      for (const o of hidden) o.visible = false;
      for (const v of this.warmHolder || []) v.root.removeFromParent();
      drop(tmp);
      if (!wells) { for (const w of this.wellViews) drop(w.g); this.wellViews = []; } else this.updateWells(0, []);
      this.warming = false;
    };
    if (async && gl.compileAsync) {
      this.warming = true;
      gl.setRenderTarget(this.r.composer.readBuffer);
      let p; try { p = gl.compileAsync(this.scene, this.r.camera); } catch (e) { p = Promise.resolve(); }
      gl.setRenderTarget(prev);
      return p.then(finish, finish);
    }
    try { gl.setRenderTarget(this.r.composer.readBuffer); gl.compile(this.scene, this.r.camera); } catch (e) { console.warn('prewarm', e); }
    finish();
  }

  // ------------------------------------------------------------------ victory podium
  buildPodium(winner, view) {
    this.clearPodium();
    const def = this.arenaDef, cx = def.shape === 'twin' ? def.offset : 0, z0 = -0.5;
    const order = [...view.players].sort((a, b) => (b.slot === winner) - (a.slot === winner) || (view.scores[b.slot] || 0) - (view.scores[a.slot] || 0) || (b.kos || 0) - (a.kos || 0));
    const spots = [[0, 0, 1.5], [-2.7, 0.5, 0.95], [2.7, 0.5, 0.55], [-5.1, 1.2, 0]];
    const g = new THREE.Group(); g.position.set(cx, 0, z0); this.scene.add(g);
    const P = { g, winner, t: 0, spots: {}, cx, z0, steps: [] };
    order.forEach((p, rank) => {
      const [x, z, h] = spots[rank] || spots[3];
      P.spots[p.slot] = { x: cx + x, z: z0 + z, h, rank };
      if (h <= 0) return;
      const col = new THREE.Color(SLOT_COLORS[p.slot]);
      const step = new THREE.Group(); step.position.set(x, 0, z); g.add(step);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.28, h, 48), neonMat({ color: 0x16102a, roughness: 0.35, metalness: 0.6, rim: col, rimStrength: 1.6, rimPower: 2.2 }));
      body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; step.add(body);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.035, 8, 64), glowMat(col, 3)); ring.rotation.x = Math.PI / 2; ring.position.y = h; step.add(ring);
      const base = new THREE.Mesh(new THREE.TorusGeometry(1.29, 0.03, 8, 64), glowMat(col, 2)); base.rotation.x = Math.PI / 2; base.position.y = 0.04; step.add(base);
      // rank number on the front face
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c2 = cv.getContext('2d');
      c2.font = '900 96px Orbitron, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.shadowColor = '#' + col.getHexString(); c2.shadowBlur = 18; c2.fillStyle = '#fff'; c2.fillText(String(rank + 1), 64, 70);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: new THREE.Color(1.6, 1.6, 1.6) }));
      num.position.set(0, Math.max(0.32, h * 0.52), 1.29); step.add(num);
      step.scale.y = 0.001; P.steps.push({ step, delay: rank * 0.18 });
    });
    this.podium = P;
    const port = this.r.w < this.r.h;
    this.cam.mode = 'cine'; this.cam.orbit = -0.25;
    this.cam.cine = { x: cx + (port ? 0 : 2.4), z: z0 + 0.4, y: port ? 0.2 : 1.3, dist: port ? 16 : 12.5, elev: 0.2, spin: 0.06 };
  }
  podiumPose(p, view) {
    const P = this.podium, s = P.spots[p.slot]; if (!s) return;
    const rise = clamp((P.t - s.rank * 0.18) / 0.7, 0, 1), e = 1 - Math.pow(1 - rise, 3);
    Object.assign(p, { x: s.x, z: s.z, y: s.h * e, vx: 0, vz: 0, vy: 0, state: 'alive', face: Math.PI / 2 + (s.x - P.cx) * -0.08, charging: false, charge: 0,
      dashT: 0, fallT: 0, shield: false, blink: false, over: false, heavyT: 0, hideRing: true, celebrate: p.slot === P.winner && rise >= 1, sad: p.slot !== P.winner && s.rank > 0, edge: 9 });
  }
  updatePodium(dt) {
    const P = this.podium; if (!P) return;
    P.t += dt;
    P.steps.forEach((x) => { const k = clamp((P.t - x.delay) / 0.7, 0, 1); x.step.scale.y = Math.max(0.001, 1 - Math.pow(1 - k, 3)); });
    // confetti in every player's colour, raining over the podium
    if (P.t > 0.5) for (let i = 0; i < 5; i++) {
      const c = SLOT_COLORS[Math.floor(Math.random() * SLOT_COLORS.length)];
      this.fx.p(P.cx + (Math.random() - 0.5) * 14, 9 + Math.random() * 3, P.z0 + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 1.5, -1.5, (Math.random() - 0.5) * 1.5, c, 0.12 + Math.random() * 0.08, 4, { drag: 0.6, grav: 1.2, bright: 2.2, sizeEnd: 0.1 });
    }
    if (P.t > 0.9 && !P.burst) { P.burst = true; const w = P.spots[P.winner]; if (w) { this.fx.sparks(w.x, w.h + 1.2, w.z, 0xffffff, 60, 9, { up: 1.5, life: 1, size: 0.18 }); this.fx.ring(w.x, w.z, 4, SLOT_COLORS[P.winner], { dur: 0.8, bright: 2, y: w.h + 0.05 }); this.cam.kick(0.2); } }
  }
  clearPodium() { if (this.podium) { drop(this.podium.g); this.podium = null; } }

  clearMatchObjects() {
    this.clearPodium();
    for (const v of this.pus.values()) { drop(v.g); }
    this.pus.clear();
    for (const v of this.asts.values()) { drop(v.g); drop(v.lane); }
    this.asts.clear();
    for (const w of this.wellViews) drop(w.g);
    this.wellViews = [];
    for (const v of this.objViews.values()) drop(v.g);
    this.objViews.clear();
  }

  // ------------------------------------------------------------------ per-frame
  update(dt, view) {
    this.t += dt;
    this.arena.fx = this.fx; this.arena.sound = this.worldSound ||= (n, x, v) => this.audio?.world(n, this.pan(x), v * (this.arena.menuLook ? 0.45 : 1)); this.arena.menuLook = this.cam.mode === 'menu' || this.cam.mode === 'select';
    const def = this.arenaDef;
    // hitstop: briefly slows visual-only animation for punch
    this.hitstop = Math.max(0, this.hitstop - dt);
    const vdt = this.hitstop > 0 ? dt * 0.12 : dt;
    if (view) {
      this.updatePodium(dt);
      const S = view.arena;
      const danger = clamp((def.radius - S.r) / (def.radius * (1 - def.minRadius)), 0, 1);
      this.arena.update(vdt, { ...S, danger: view.phase === 'play' ? danger : 0, sd: view.sd });
      const focus = [];
      for (const p of view.players) {
        const f = this.fighters.get(p.slot); if (!f) continue;
        const st = f.stats;
        p.pulseMax = st.pulseCooldown; p.dashMax = st.dashCooldown; p.pullR = st.pullRadius;
        p.edge = p.state === 'alive' ? edgeDistance(def, S, p.x, p.z) + st.radius * 0.9 : 0;
        p.celebrate = (view.phase === 'roundEnd' || view.phase === 'matchEnd') && view.roundWinner === p.slot && p.state === 'alive';
        p.sad = view.phase === 'matchEnd' && view.matchWinner !== p.slot;
        if (this.podium && view.phase === 'matchEnd') { this.podiumPose(p, view); f.update(vdt, p, { fx: this.fx, t: this.t }); continue; }
        f.update(vdt, p, { fx: this.fx, t: this.t }); aura(this.fx, f.def.id, p, vdt);
        if (this.audio && view.phase === 'play') this.moveSounds(p, f, vdt);
        if (p.state === 'alive' && ((p.abilT || 0) > 0 || (p.guardT || 0) > 0)) this.abilityFx(p, f, vdt);
        if (p.state === 'alive' && ((p.frostT || 0) > 0 || (p.slowT || 0) > 0)) this.statusFx(p, vdt);
        if (p.slot === this.localSlot && this.audio) { const lv = p.charging && p.state === 'alive' ? p.charge || 0.01 : 0; if (lv || this.chargeSnd) this.audio.chargeLevel(lv); this.chargeSnd = lv > 0; }
        if (p.state === 'alive') focus.push({ x: p.x, z: p.z, w: p.slot === this.localSlot ? 1.4 : 1 });
        else if (p.state === 'falling' && p.fallT < 0.6) focus.push({ x: p.x, z: p.z, w: 0.6 });
      }
      if (!focus.length) focus.push({ x: 0, z: 0, w: 1 });
      const local = view.players.find((p) => p.slot === this.localSlot && p.state === 'alive');
      // safety: a final-KO cinematic never outlives the fight (e.g. the 'winner' also fell and play continued)
      // the champion can move during the slow-mo now: the cinematic glides after them instead of orbiting an empty spot
      const cf = this.cam.mode === 'cine' && this.cam.cine?.follow >= 0 ? view.players.find((p) => p.slot === this.cam.cine.follow && p.state === 'alive') : null;
      if (cf) { const k = 1 - Math.exp(-3 * dt); this.cam.cine.x += (cf.x - this.cam.cine.x) * k; this.cam.cine.z += (cf.z - this.cam.cine.z) * k; }
      if (this.cam.mode === 'cine' && view.phase !== 'matchEnd') { this.cineT = (this.cineT || 0) + dt; if (this.cineT > 3.2 || view.phase === 'intro') this.cam.mode = 'game'; } else this.cineT = 0;
      if (this.cam.mode === 'game') this.cam.update(dt, focus, S.r + (def.shape === 'twin' ? def.offset : 0), { local, wide: view.phase === 'intro' });
      else this.cam.update(dt, focus, S.r, this.camOpts || {});
      this.updatePowerups(vdt, view.powerups || []);
      this.updateAsteroids(vdt, view.asteroids || []);
      this.updateWells(vdt, view.wells || []);
      this.updateObjs(vdt, view.objs || []);
    } else {
      this.arena.update(dt, { r: def?.radius ?? 10, angle: this.t * 0.02 });
      this.cam.update(dt, [{ x: 0, z: 0, w: 1 }], def?.radius ?? 10, this.camOpts || {});
    }
    this.sky.update(dt, this.r.camera);
    if (!this.warming) this.aurora.update(dt, this.r.gl, this.r.camera);
    this.fx.update(vdt, this.r.camera, this.r.h);
  }

  // sounds that belong to moving around, worked out from what the fighters do (works the same online)
  moveSounds(p, f, dt) {
    const A = this.audio, me = p.slot === this.localSlot, v = me ? 1 : 0.4, m = f.snd ||= { d: 0, vx: 0, vz: 0, c: 0, edge: 9 };
    const sp = Math.hypot(p.vx, p.vz), ground = p.state === 'alive' && (p.y || 0) < 0.05, pan = this.pan(p.x);
    if (ground && sp > 1.2 && !(p.dashT > 0)) { m.d += Math.min(sp, 8) * dt; if (m.d > 1.55) { m.d = 0; A.world('step', pan, v * Math.min(1, 0.4 + sp / 9)); } }
    if (ground && sp > 2.5 && Math.hypot(m.vx, m.vz) > 4 && (p.vx * m.vx + p.vz * m.vz) < 0) A.world('skid', pan, v);
    const k = 1 - Math.exp(-dt * 7); m.vx += (p.vx - m.vx) * k; m.vz += (p.vz - m.vz) * k;
    if (me) {
      if (p.charging && p.charge >= 0.995 && m.c < 0.995) A.world('full', pan); m.c = p.charging ? p.charge : 0;
      if (p.state !== 'alive') m.edge = 9; else if (p.edge < 0.55) m.edge = 0; else if (m.edge === 0 && p.edge > 3) { m.edge = 9; A.world('phew', pan); }
    }
  }

  // continuous effects while an ability is running
  abilityFx(p, f, dt) {
    const fx = this.fx, id = f.def.id, c = f.def.glow, y = (p.y || 0);
    const n = (rate) => { const k = rate * dt; return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); };
    if (id === 'flare' && p.abilT > 0) { // crackling plasma shell + arcs
      for (let i = n(90); i--;) { const a = Math.random() * 6.283, e = (Math.random() - 0.3) * 1.6, r = 1.25 + Math.random() * 0.35; fx.p(p.x + Math.cos(a) * r, y + 0.9 + e * 0.6, p.z + Math.sin(a) * r, Math.cos(a) * 1.5, (Math.random() - 0.5) * 2, Math.sin(a) * 1.5, Math.random() < 0.4 ? 0xffffff : c, 0.12 + Math.random() * 0.1, 0.18, { bright: 3, drag: 4, grav: 0 }); }
      if (Math.random() < dt * 14) { // a jagged arc
        let ax = p.x, az = p.z, ay = y + 0.9; const a = Math.random() * 6.283, len = 1.6 + Math.random() * 0.9;
        for (let k = 0; k < 8; k++) { ax += Math.cos(a) * len / 8 + (Math.random() - 0.5) * 0.3; az += Math.sin(a) * len / 8 + (Math.random() - 0.5) * 0.3; ay += (Math.random() - 0.5) * 0.3; fx.p(ax, ay, az, 0, 0, 0, 0xffffff, 0.16, 0.09, { bright: 4, drag: 0, grav: 0 }); }
      }
      if (Math.random() < dt * 10) fx.light(p.x, y + 1.2, p.z, c, 8, 0.08, 6);
    }
    if (id === 'zip' && p.abilT > 0) { // comet streak
      for (let i = n(160); i--;) fx.p(p.x + (Math.random() - 0.5) * 0.8, y + 0.6 + Math.random() * 0.7, p.z + (Math.random() - 0.5) * 0.8, -p.vx * 0.12 + (Math.random() - 0.5), Math.random() * 0.6, -p.vz * 0.12 + (Math.random() - 0.5), Math.random() < 0.35 ? 0xffffff : c, 0.22 + Math.random() * 0.2, 0.35, { bright: 2.6, drag: 3, grav: 0 });
    }
    if (id === 'orbit' && p.abilT > 0) { // warp wind-up: motes spiral in, a ring tightens (the tell rivals can react to)
      const t = 1 - p.abilT / 0.5;
      for (let i = n(70); i--;) { const a = Math.random() * 6.283, r = 2.2 - t * 1.2; fx.p(p.x + Math.cos(a) * r, y + 0.4 + Math.random() * 1.2, p.z + Math.sin(a) * r, -Math.cos(a) * 3, 0, -Math.sin(a) * 3, Math.random() < 0.4 ? 0xffffff : c, 0.12 + Math.random() * 0.08, 0.25, { bright: 3, drag: 1, grav: 0 }); }
      if (Math.random() < dt * 8) fx.ring(p.x, p.z, 2.4 - t * 1.4, c, { dur: 0.18, bright: 2, alpha: 0.6 });
    }
    if (id === 'wisp' && p.abilT > 0) { // phase: drifting ghost motes and a faint after-image trail
      for (let i = n(60); i--;) { const a = Math.random() * 6.283, r = 0.5 + Math.random() * 0.8; fx.p(p.x + Math.cos(a) * r, y + 0.3 + Math.random() * 1.4, p.z + Math.sin(a) * r, -p.vx * 0.2 + Math.cos(a) * 0.4, 0.6 + Math.random() * 0.6, -p.vz * 0.2 + Math.sin(a) * 0.4, Math.random() < 0.3 ? 0xffffff : c, 0.18 + Math.random() * 0.14, 0.6, { bright: 1.6, drag: 1.5, grav: -0.5, alpha: 0.6, sizeEnd: 0.4 }); }
    }
    if (id === 'bulwark') {
      if (p.abilT > 0) for (let i = n(40); i--;) fx.p(p.x + (Math.random() - 0.5) * 1.6, y + 0.3, p.z + (Math.random() - 0.5) * 1.6, 0, -1, 0, 0xff8a2c, 0.14, 0.4, { bright: 2.5, grav: 6 });
      if (p.guardT > 0) for (let i = n(50); i--;) { const a = Math.random() * 6.283; fx.p(p.x + Math.cos(a) * 1.15, 0.08, p.z + Math.sin(a) * 1.15, 0, 1.4 + Math.random(), 0, 0xffb347, 0.12, 0.35, { bright: 2.4, grav: 0, drag: 1 }); }
    }
  }

  // rivals hit by Frost Nova (frozen: ice crystals, a frosty ring) or caught in spores (slowed)
  statusFx(p, dt) {
    const fx = this.fx, y = p.y || 0;
    const n = (rate) => { const k = rate * dt; return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); };
    if (p.frostT > 0) {
      for (let i = n(36); i--;) { const a = Math.random() * 6.283, r = 0.55 + Math.random() * 0.5; fx.p(p.x + Math.cos(a) * r, y + 0.2 + Math.random() * 1.3, p.z + Math.sin(a) * r, 0, 0.3, 0, Math.random() < 0.5 ? 0xffffff : 0xa8e6ff, 0.08 + Math.random() * 0.08, 0.5, { bright: 2.4, drag: 2, grav: 1.5 }); }
      if (Math.random() < dt * 6) fx.ring(p.x, p.z, 1.25, 0x9fdcff, { dur: 0.3, r0: 1.0, bright: 1.6, alpha: 0.5 });
    }
    if (p.slowT > 0) for (let i = n(18); i--;) { const a = Math.random() * 6.283; fx.p(p.x + Math.cos(a) * 0.7, y + 0.4 + Math.random() * 1.1, p.z + Math.sin(a) * 0.7, 0, -0.4, 0, 0xb6ff5a, 0.1 + Math.random() * 0.06, 0.6, { bright: 1.6, drag: 3, grav: 1 }); }
  }

  // ability objects: meteor (marker + falling rock), spore cloud, Ringo's thrown ring
  makeObj(o) {
    const g = new THREE.Group(), f = this.fighters.get(o.owner), c = new THREE.Color(f ? f.def.glow : 0xffffff);
    const v = { g, k: o.k, t: 0 };
    if (o.k === 'meteor') {
      v.mark = new THREE.Mesh(new THREE.RingGeometry(0.05, 1, 64), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: c.clone().multiplyScalar(1.6) }, uT: { value: 0 }, uA: { value: 1 } },
        vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uC; uniform float uT, uA; varying vec2 vP; float sq(float x){ return x * x; }
          void main(){ float r = length(vP); float a = atan(vP.y, vP.x + 1e-5);
            float rim = exp(-sq((r - 0.96) * 30.0)); float inner = exp(-sq((r - (1.0 - fract(uT * 2.2)) * 0.95) * 22.0)) * 0.7;
            float cross = (exp(-sq(vP.x * 40.0)) + exp(-sq(vP.y * 40.0))) * step(r, 0.42) * 0.8; float dashes = step(0.5, fract(a * 6.0 / 3.14159 + uT)) * exp(-sq((r - 0.7) * 40.0)) * 0.6;
            gl_FragColor = vec4(uC * (rim + inner + cross + dashes + 0.08 * (1.0 - r)) * uA, 1.0); }`,
      }));
      v.mark.rotation.x = -Math.PI / 2; v.mark.position.y = 0.08; v.mark.scale.setScalar(o.r); v.mark.renderOrder = 4; g.add(v.mark);
      const geo = new THREE.IcosahedronGeometry(0.75, 1); { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.22 * Math.sin(p.getX(i) * 5.1 + p.getY(i) * 3.7) * Math.cos(p.getZ(i) * 4.3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } geo.computeVertexNormals(); }
      v.rock = new THREE.Mesh(geo, neonMat({ color: 0x2a2230, roughness: 0.85, emissive: c.getHex(), emissiveIntensity: 0.6, rim: c.getHex(), rimStrength: 2.2, rimPower: 2 }));
      v.rock.castShadow = true; g.add(v.rock);
      v.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: c.clone().multiplyScalar(1.8), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); v.glow.scale.setScalar(3.2); g.add(v.glow);
    } else if (o.k === 'spore') {
      v.puffs = Array.from({ length: 26 }, (_, i) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(i % 3 ? 0x7dcf2a : 0xc8ff6a).multiplyScalar(0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
        g.add(s); return { s, a: Math.random() * 6.283, r: Math.random(), y: 0.3 + Math.random() * 1.6, sp: (Math.random() - 0.5) * 1.2, sz: 1.2 + Math.random() * 1.4 };
      });
      v.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ map: softTexture(), color: new THREE.Color(0x6bd12a).multiplyScalar(0.7), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      v.ground.rotation.x = -Math.PI / 2; v.ground.position.y = 0.06; g.add(v.ground);
    } else if (o.k === 'ring') {
      v.ring = new THREE.Group(); v.ring.position.y = 0.95; g.add(v.ring);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 12, 64), neonMat({ color: f ? f.def.color : 0xffb347, roughness: 0.25, metalness: 0.5, emissive: c.getHex(), emissiveIntensity: 0.7, rim: 0xffffff, rimStrength: 1.4 }));
      band.rotation.x = Math.PI / 2; band.scale.z = 0.45; v.ring.add(band);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 48), glowMat(c.getHex(), 2.2)); inner.rotation.x = Math.PI / 2; v.ring.add(inner);
      v.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: c.clone().multiplyScalar(1.2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); v.glow.scale.setScalar(2.2); v.ring.add(v.glow);
    }
    this.scene.add(g); return v;
  }

  updateObjs(dt, list) {
    const seen = new Set();
    for (const f of this.fighters.values()) f.ringOut = false;
    for (const o of list) {
      seen.add(o.id);
      let v = this.objViews.get(o.id); if (!v) { v = this.makeObj(o); this.objViews.set(o.id, v); }
      v.t += dt; v.g.position.set(o.x, 0, o.z);
      const fx = this.fx, f = this.fighters.get(o.owner), c = f ? f.def.glow : 0xffffff;
      if (o.k === 'meteor') { // the rock falls from high above as the timer runs out
        const k = clamp(o.t / 1.0, 0, 1), h = 0.6 + k * k * 16;
        v.rock.position.set(k * 3.5, h, -k * 2.5); v.rock.rotation.x += dt * 4; v.rock.rotation.y += dt * 3;
        v.glow.position.copy(v.rock.position); v.glow.material.opacity = 0.9;
        v.mark.material.uniforms.uT.value = v.t; v.mark.material.uniforms.uA.value = clamp(v.t / 0.15, 0, 1) * (0.7 + 0.3 * Math.sin(v.t * 18));
        if (Math.random() < 0.9) fx.p(o.x + v.rock.position.x + (Math.random() - 0.5) * 0.6, v.rock.position.y + 0.5, o.z + v.rock.position.z + (Math.random() - 0.5) * 0.6, 1.5, 4, -1, Math.random() < 0.3 ? 0xffffff : c, 0.35 + Math.random() * 0.3, 0.4, { bright: 2.6, drag: 2, grav: 0, sizeEnd: 0.1 });
      } else if (o.k === 'spore') {
        const life = clamp(v.t / 0.35, 0, 1) * clamp(o.t / 0.6, 0, 1);
        for (const p of v.puffs) { p.a += dt * p.sp; const r = o.r * (0.25 + 0.75 * p.r); p.s.position.set(Math.cos(p.a) * r, p.y + Math.sin(v.t * 1.3 + p.a) * 0.2, Math.sin(p.a) * r); p.s.scale.setScalar(p.sz * (0.7 + 0.3 * life)); p.s.material.opacity = 0.32 * life; }
        v.ground.scale.setScalar(o.r * 1.15); v.ground.material.opacity = 0.55 * life;
        if (Math.random() < dt * 14 * life) { const a = Math.random() * 6.283, r = Math.random() * o.r; fx.p(o.x + Math.cos(a) * r, 0.2, o.z + Math.sin(a) * r, 0, 0.6 + Math.random() * 0.6, 0, Math.random() < 0.3 ? 0xffffff : 0xb6ff5a, 0.08 + Math.random() * 0.06, 1.0, { bright: 2, drag: 1, grav: -0.2 }); }
      } else if (o.k === 'ring') {
        v.ring.rotation.y += dt * 22; v.ring.rotation.z = Math.sin(v.t * 9) * 0.12;
        if (f) f.ringOut = true;
        for (let i = 0; i < 3; i++) fx.p(o.x + (Math.random() - 0.5) * 0.9, 0.95, o.z + (Math.random() - 0.5) * 0.9, 0, 0.2, 0, Math.random() < 0.3 ? 0xffffff : c, 0.14, 0.28, { bright: 2.4, drag: 2, grav: 0 });
      }
    }
    for (const [id, v] of this.objViews) if (!seen.has(id)) { drop(v.g); this.objViews.delete(id); }
  }

  abilityEvent(e) {
    const fx = this.fx, A = this.audio, f = this.fighters.get(e.s), c = f ? f.def.glow : 0xffffff, pan = this.pan(e.x);
    const local = e.s === this.localSlot;
    switch (e.k) {
      case 'leap': fx.dust(e.x, e.z, 0x9a8a80, 14, 4); fx.ring(e.x, e.z, 1.8, c, { dur: 0.3, alpha: 0.6 }); f?.onEvent('dash'); break;
      case 'quake': {
        fx.ring(e.x, e.z, e.r, c, { dur: 0.55, width: 0.09, bright: 3 }); fx.ring(e.x, e.z, e.r * 0.6, 0xffffff, { dur: 0.35, width: 0.06, bright: 1.4, alpha: 0.6 });
        fx.dome(e.x, 0, e.z, e.r * 0.8, c, { dur: 0.5, alpha: 0.4 }); fx.light(e.x, 1, e.z, c, 30, 0.4, e.r * 3);
        fx.dust(e.x, e.z, 0x9a8070, 40, 9); fx.sparks(e.x, 0.3, e.z, c, 60, 12, { up: 1.2, life: 0.7, size: 0.2 });
        this.arena.ripple(e.x, e.z, 1.8, c); this.r.shock(new THREE.Vector3(e.x, 0.3, e.z), 1.6);
        this.cam.shake(0.7); this.cam.kick(0.3); this.hitstop = 0.06; f?.onEvent('pulse', { c: 1 });
        if (local) navigator.vibrate?.(60); break;
      }
      case 'rush': { const dx = Math.cos(e.f), dz = Math.sin(e.f); fx.flash(e.x, 0.9, e.z, c, 3, 0.2); fx.ring(e.x, e.z, 2.2, c, { dur: 0.3, bright: 2 }); fx.sparks(e.x, 0.8, e.z, c, 30, 10, { dir: [-dx, -dz], spread: 1.2, up: 0.4, life: 0.4 }); this.cam.kick(0.1); f?.onEvent('dash'); break; }
      case 'beam': {
        const dx = Math.cos(e.f), dz = Math.sin(e.f);
        for (let k = 0; k <= 28; k++) { const t = k / 28, w = 0.3 + t * 2.2; fx.p(e.x + dx * e.r * t + (Math.random() - 0.5) * w * 0.4, 0.9, e.z + dz * e.r * t + (Math.random() - 0.5) * w * 0.4, dx * 4, 0, dz * 4, Math.random() < 0.15 ? 0xffffff : c, 0.6 - t * 0.3, 0.3, { bright: 2.2, drag: 2, grav: 0 }); }
        fx.sparks(e.x, 0.9, e.z, c, 80, 30, { dir: [dx, dz], spread: 0.75, up: 0.1, life: 0.4, size: 0.18, grav: 0 });
        fx.flash(e.x + dx, 0.9, e.z + dz, c, 3.5, 0.22, 1.6); fx.light(e.x + dx * 3, 1.2, e.z + dz * 3, c, 22, 0.3, 14);
        this.cam.shake(0.4); this.cam.kick(0.15); this.r.fx.aberration += 0.01; f?.onEvent('pulse', { c: 0.8 }); break;
      }
      case 'sing': { for (let k = 0; k < 18; k++) { const t = k / 17; fx.p(e.x + (e.tx - e.x) * t, 1 + Math.sin(t * 3.14) * 1.2, e.z + (e.tz - e.z) * t, 0, 0, 0, c, 0.35, 0.3 + t * 0.2, { bright: 3, grav: 0 }); } fx.flash(e.tx, 0.9, e.tz, c, 3.5, 0.3); f?.onEvent('pulse', { c: 0.3 }); break; }
      case 'boom': { fx.dome(e.x, 0, e.z, 5.2, c, { dur: 0.45, alpha: 0.5 }); fx.ring(e.x, e.z, 5.6, c, { dur: 0.5, width: 0.08, bright: 3 }); fx.sparks(e.x, 0.8, e.z, c, 70, 12, { up: 0.8, life: 0.6 }); fx.light(e.x, 1, e.z, c, 30, 0.35, 16); this.r.shock(new THREE.Vector3(e.x, 0.5, e.z), 1.2); this.cam.shake(0.5); this.arena.ripple(e.x, e.z, 1.4, c); break; }
      case 'swap': {
        const g = this.fighters.get(e.b);
        for (let k = 0; k < 24; k++) { const t = k / 23; fx.p(e.x0 + (e.x - e.x0) * t, 0.9 + Math.sin(t * 3.14) * 1.5, e.z0 + (e.z - e.z0) * t, 0, 0.4, 0, c, 0.4, 0.45, { bright: 3, grav: 0 }); fx.p(e.x + (e.x0 - e.x) * t, 0.9 - Math.sin(t * 3.14) * 0.3, e.z + (e.z0 - e.z) * t, 0, 0.4, 0, 0xffffff, 0.3, 0.4, { bright: 2.5, grav: 0 }); }
        for (const [x, z] of [[e.x, e.z], [e.x0, e.z0]]) { fx.flash(x, 0.9, z, c, 4, 0.3); fx.ring(x, z, 2, c, { dur: 0.35, bright: 2 }); fx.sparks(x, 0.9, z, c, 26, 6, { up: 1, grav: 0, life: 0.5 }); }
        f?.onEvent('dash'); g?.onEvent('hit', { dx: 0, dz: 0, f: 6 }); this.r.fx.aberration += 0.012; break;
      }
      case 'fizzle': fx.sparks(e.x, 1, e.z, 0x8090a0, 10, 3, { up: 1, life: 0.3 }); break;
      case 'aura': fx.ring(e.x, e.z, 2.4, c, { dur: 0.35, bright: 2.5 }); fx.flash(e.x, 1, e.z, c, 3.5, 0.3); f?.onEvent('pickup'); break;
      case 'frost': {
        fx.ring(e.x, e.z, e.r, 0xbfeaff, { dur: 0.5, width: 0.08, bright: 2.6 }); fx.ring(e.x, e.z, e.r * 0.7, 0xffffff, { dur: 0.4, width: 0.05, bright: 1.4, alpha: 0.6 });
        fx.dome(e.x, 0, e.z, e.r * 0.85, 0x9fdcff, { dur: 0.5, alpha: 0.4 }); fx.flash(e.x, 1, e.z, 0xdff6ff, 5, 0.3); fx.light(e.x, 1.2, e.z, 0x9fdcff, 26, 0.4, e.r * 2.5);
        for (let k = 0; k < 70; k++) { const a = Math.random() * 6.283, s = 6 + Math.random() * 8; fx.p(e.x + Math.cos(a) * 0.8, 0.3 + Math.random() * 1.2, e.z + Math.sin(a) * 0.8, Math.cos(a) * s, 1 + Math.random() * 2, Math.sin(a) * s, Math.random() < 0.4 ? 0xffffff : 0xa8e6ff, 0.1 + Math.random() * 0.12, 0.5 + Math.random() * 0.3, { bright: 2.8, drag: 2.5, grav: 4 }); }
        this.arena.ripple(e.x, e.z, 1.2, 0x9fdcff); this.cam.shake(0.35); this.cam.kick(0.12); f?.onEvent('pulse', { c: 0.7 }); break;
      }
      case 'tether': case 'tetherMiss': {
        const tx = e.k === 'tether' ? e.tx : e.x + Math.cos(e.f) * 8, tz = e.k === 'tether' ? e.tz : e.z + Math.sin(e.f) * 8;
        for (let k = 0; k <= 30; k++) { const t = k / 30, wob = Math.sin(t * 18) * 0.12; fx.p(e.x + (tx - e.x) * t - Math.sin(e.f) * wob, 0.95, e.z + (tz - e.z) * t + Math.cos(e.f) * wob, 0, 0, 0, k % 4 ? c : 0xffffff, 0.2, e.k === 'tether' ? 0.35 : 0.2, { bright: 3, drag: 0, grav: 0 }); }
        fx.flash(e.x + Math.cos(e.f), 0.95, e.z + Math.sin(e.f), c, 3, 0.2);
        if (e.k === 'tether') { fx.flash(tx, 0.95, tz, c, 4, 0.3); fx.ring(tx, tz, 1.6, c, { dur: 0.3, bright: 2.2 }); fx.sparks(tx, 0.95, tz, c, 24, 7, { up: 0.6, life: 0.4 }); this.cam.kick(0.12); this.r.fx.aberration += 0.008; }
        f?.onEvent('pulse', { c: 0.4 }); break;
      }
      case 'phase': fx.flash(e.x, 1, e.z, c, 4.5, 0.35); fx.ring(e.x, e.z, 2.2, c, { dur: 0.4, bright: 2 }); fx.dome(e.x, 0, e.z, 1.6, c, { dur: 0.35, alpha: 0.35 }); f?.onEvent('pickup'); break;
      case 'meteorCall': fx.flash(e.x, 1.6, e.z, c, 3.5, 0.3); fx.sparks(e.x, 1.6, e.z, c, 20, 5, { up: 1.5, grav: -1, life: 0.5 }); fx.ring(e.tx, e.tz, 2.9, c, { dur: 0.3, bright: 1.6, alpha: 0.6 }); f?.onEvent('pulse', { c: 0.3 }); break;
      case 'meteor': {
        fx.ring(e.x, e.z, e.r + 0.6, c, { dur: 0.5, width: 0.1, bright: 3 }); fx.dome(e.x, 0, e.z, e.r, c, { dur: 0.45, alpha: 0.5 });
        fx.flash(e.x, 0.8, e.z, 0xffffff, 6, 0.3, 3); fx.flash(e.x, 0.8, e.z, c, 9, 0.5); fx.light(e.x, 1.5, e.z, c, 40, 0.45, 18);
        fx.dust(e.x, e.z, 0x8a7a90, 40, 8); fx.sparks(e.x, 0.4, e.z, c, 70, 13, { up: 1.4, life: 0.8, size: 0.22 }); fx.sparks(e.x, 0.4, e.z, 0x3a3040, 30, 9, { up: 1.6, life: 1, size: 0.3, bright: 0.6 });
        this.arena.ripple(e.x, e.z, 2, c); this.r.shock(new THREE.Vector3(e.x, 0.3, e.z), 1.5); this.cam.shake(0.65); this.cam.kick(0.25); this.hitstop = 0.05;
        if (local) navigator.vibrate?.(50); break;
      }
      case 'spore': { for (let k = 0; k < 40; k++) { const a = Math.random() * 6.283, s = 1.5 + Math.random() * 3; fx.p(e.tx, 0.6 + Math.random(), e.tz, Math.cos(a) * s, 0.5 + Math.random(), Math.sin(a) * s, Math.random() < 0.3 ? 0xffffff : 0x9be22e, 0.3 + Math.random() * 0.3, 0.8, { bright: 1.4, drag: 2.5, grav: -0.3, alpha: 0.7, sizeEnd: 1.4 }); } fx.flash(e.x, 1, e.z, c, 3, 0.25); f?.onEvent('pulse', { c: 0.4 }); break; }
      case 'toss': fx.flash(e.x + Math.cos(e.f), 1, e.z + Math.sin(e.f), c, 3, 0.2); fx.sparks(e.x, 1, e.z, c, 16, 6, { dir: [Math.cos(e.f), Math.sin(e.f)], spread: 0.8, up: 0.3, life: 0.3 }); f?.onEvent('dash'); break;
      case 'catch': fx.flash(e.x, 1, e.z, c, 2.5, 0.2); fx.ring(e.x, e.z, 1.4, c, { dur: 0.25, bright: 1.8 }); f?.onEvent('pickup'); break;
    }
    if (local || (e.k !== 'fizzle' && e.k !== 'tetherMiss')) A?.ability(e.k, pan);
  }

  // ------------------------------------------------------------------ events → juice
  handle(e, view) {
    const fx = this.fx, A = this.audio;
    const fv = (s) => this.fighters.get(s);
    const col = (s) => { const f = fv(s); return f ? f.def.glow : 0xffffff; };
    switch (e.type) {
      case 'pulse': {
        const c = col(e.s), big = e.c > 0.3 || e.o;
        fx.ring(e.x, e.z, e.r, c, { dur: 0.38 + e.c * 0.2, width: 0.04 + e.c * 0.03, bright: 1.7 + e.c * 1.1 });
        fx.ring(e.x, e.z, e.r * 0.65, 0xffffff, { dur: 0.25, width: 0.05, bright: 0.9, alpha: 0.5 });
        if (big) { fx.dome(e.x, 0, e.z, e.r, c, { dur: 0.45, alpha: 0.45 }); fx.light(e.x, 1.5, e.z, c, 22, 0.35, e.r * 2.5); this.r.shock(new THREE.Vector3(e.x, 0.5, e.z), 0.6 + e.c); this.cam.shake(0.25 + e.c * 0.3); }
        fx.sparks(e.x, 0.7, e.z, c, 12 + e.c * 24, 10 + e.c * 10, { up: 0.3, life: 0.4, size: 0.12 });
        fx.dust(e.x, e.z, 0x8a8aa0, 8 + e.c * 10, 4 + e.c * 3);
        this.arena.ripple(e.x, e.z, 0.8 + e.c, c);
        fv(e.s)?.onEvent('pulse', { c: e.c });
        this.cam.kick(0.05 + e.c * 0.15);
        A?.pulse(e.c, e.o, this.pan(e.x));
        break;
      }
      case 'dash': { const f = fv(e.s); f?.onEvent('dash'); fx.dust(e.x, e.z, 0x9a9ab0, 6, 3); fx.ring(e.x, e.z, 1.6, col(e.s), { dur: 0.25, bright: 1.5, alpha: 0.5 }); A?.dash(this.pan(e.x)); break; }
      case 'blink': {
        const c = 0xc070ff;
        fx.sparks(e.x0, 0.8, e.z0, c, 30, 6, { up: 1, grav: 0, life: 0.5 }); fx.sparks(e.x, 0.8, e.z, c, 30, 6, { up: 1, grav: 0, life: 0.5 });
        fx.flash(e.x, 0.9, e.z, c, 4, 0.3); fx.flash(e.x0, 0.9, e.z0, c, 3, 0.3);
        for (let i = 0; i < 16; i++) { const k = i / 15; fx.p(e.x0 + (e.x - e.x0) * k, 0.8, e.z0 + (e.z - e.z0) * k, 0, 0.5, 0, c, 0.5, 0.4, { bright: 2.5 }); }
        fv(e.s)?.onEvent('dash'); A?.blink(this.pan(e.x)); break;
      }
      case 'hit': {
        const f = e.f; const b = fv(e.b); const a = fv(e.a);
        const bv = view?.players.find((p) => p.slot === e.b);
        let dx = 0, dz = 0;
        if (bv) { const sp = Math.hypot(bv.vx, bv.vz) || 1; dx = bv.vx / sp; dz = bv.vz / sp; }
        b?.onEvent('hit', { dx, dz, f });
        if (e.k === 'bump' && a) { const av = view?.players.find((p) => p.slot === e.a); if (av) { const sp = Math.hypot(av.vx, av.vz) || 1; a.onEvent('hit', { dx: av.vx / sp, dz: av.vz / sp, f: f * 0.7 }); } }
        const c = e.a >= 0 ? col(e.a) : 0xffaa66;
        const n = clamp(f * 2.2, 6, 50);
        fx.sparks(e.x, 0.8, e.z, c, n, 6 + f * 0.8, { up: 0.8, life: 0.5, size: 0.16, dir: [dx, dz], spread: 1.6 });
        fx.sparks(e.x, 0.8, e.z, 0xffffff, n * 0.3, 8 + f, { up: 0.6, life: 0.25, size: 0.08 });
        if (f > 6) { fx.flash(e.x, 0.9, e.z, c, 1.6 + f * 0.18, 0.16, 1.4); fx.light(e.x, 1.2, e.z, c, 12 + f * 1.4, 0.25); }
        this.arena.ripple(e.x, e.z, clamp(f / 12, 0.3, 1.4), c);
        this.cam.shake(clamp(f / 35, 0.05, 0.55));
        if (f > 10) { this.hitstop = clamp(f / 300, 0.04, 0.09); this.r.fx.aberration += clamp(f / 600, 0, 0.02); }
        A?.hit(f, e.k, this.pan(e.x));
        if (e.b === this.localSlot && f > 8) navigator.vibrate?.(clamp(f * 2, 15, 60));
        break;
      }
      case 'emote': {
        const f = fv(e.s); if (f) f.emote(e.e);
        A?.dance(e.e);
        break;
      }
      case 'ko': {
        const f = fv(e.s); f?.onEvent('ko');
        const c = col(e.s);
        fx.sparks(e.x, 0.2, e.z, c, 40, 9, { up: 1.2, life: 0.7, size: 0.2 });
        fx.ring(e.x, e.z, 3, c, { dur: 0.5, bright: 3 });
        this.cam.shake(0.45); this.cam.kick(0.25);
        A?.fall(this.pan(e.x));
        // the supernova fires when they reach the void (see FighterFall timer below)
        this.pendingNova = this.pendingNova || [];
        this.pendingNova.push({ s: e.s, t: 0.9, c, x: e.x + e.vx * 0.9, z: e.z + e.vz * 0.9 });
        if (e.final) {
          const champ = view?.players?.find((q) => q.state === 'alive' && q.slot !== e.s);
          const fx0 = champ ? (champ.x * 2 + e.x) / 3 : e.x * 0.8, fz0 = champ ? (champ.z * 2 + e.z) / 3 : e.z * 0.8;
          this.cam.mode = 'cine'; this.cam.cine = { x: fx0, z: fz0, y: 0.2, dist: 11, elev: 0.38, spin: 0.22, follow: champ ? champ.slot : -1 }; this.cam.orbit = Math.atan2(e.x - fx0, e.z - fz0) + 0.5;
          this.r.fx.sat = 0.6; setTimeout(() => { this.r.fx.sat = 1; }, 1400);
        }
        if (e.s === this.localSlot) navigator.vibrate?.([40, 40, 90]);
        break;
      }
      case 'shieldPop': { fx.sparks(e.x, 1, e.z, 0x40d8ff, 40, 8, { up: 1, grav: 2, life: 0.6 }); fx.dome(e.x, 0, e.z, 2.2, 0x40d8ff, { dur: 0.3, hy: 1 }); A?.shield(this.pan(e.x)); break; }
      case 'bedrock': { fx.sparks(e.x, 1, e.z, 0xff9a3c, 30, 6, { up: 1, life: 0.6 }); fx.ring(e.x, e.z, 2.5, 0xff9a3c, { dur: 0.35 }); A?.bedrock(this.pan(e.x)); this.emitUI('toast', { s: e.s, text: 'BEDROCK!' }); break; }
      case 'abil': this.abilityEvent(e); break;
      case 'pickup': { fv(e.s)?.onEvent('pickup'); const c = PU_COLORS[e.type]; fx.sparks(e.x, 1, e.z, c, 30, 5, { up: 1.5, grav: -2, life: 0.7 }); fx.flash(e.x, 1, e.z, c, 3.5, 0.3); fx.ring(e.x, e.z, 2, c, { dur: 0.3 }); A?.pickup(e.type, this.pan(e.x)); break; }
      case 'puSpawn': A?.spawn(this.pan(e.x)); break;
      case 'well': A?.well(this.pan(e.x)); break;
      case 'roundStart': A?.arrive(); this.clearMatchObjects(); this.cam.mode = 'game'; for (const f of this.fighters.values()) f.onEvent('spawn'); break;
      case 'count': A?.count(e.n); break;
      case 'go': A?.go(); this.cam.kick(0.2); for (const f of this.fighters.values()) f.onEvent('pulse', { c: 0 }); break;
      case 'suddenDeath': A?.suddenDeath(); this.cam.shake(0.3); break;
      case 'bridgeBreak': A?.crumble(); this.cam.shake(0.5); break;
      case 'roundEnd': A?.roundEnd(e.w === this.localSlot || this.localSlot < 0); break;
      case 'matchEnd': this.buildPodium(e.w, view); break;
    }
    this.emitUI(e.type, e);
  }

  // sweep pending supernovas (called every frame from main)
  tickNovas(dt) {
    if (!this.pendingNova) return;
    for (const n of this.pendingNova) {
      n.t -= dt;
      if (n.t <= 0) {
        const y = -16;
        this.fx.flash(n.x, y, n.z, n.c, 14, 0.7, 3); this.fx.flash(n.x, y, n.z, 0xffffff, 6, 0.35, 3);
        this.fx.sparks(n.x, y, n.z, n.c, 60, 16, { up: 1, grav: 0, life: 0.9, size: 0.3 });
        this.fx.light(n.x, y + 6, n.z, n.c, 140, 0.6, 30);
        this.audio?.nova(this.pan(n.x));
        n.done = true;
      }
    }
    this.pendingNova = this.pendingNova.filter((n) => !n.done);
  }

  pan(x) { return clamp(x / 14, -1, 1); }

  // ------------------------------------------------------------------ pickups
  makePowerup(u) {
    const c = PU_COLORS[u.type];
    const g = new THREE.Group();
    const icon = new THREE.Group(); icon.position.y = 1.1; g.add(icon);
    const m = (o) => neonMat({ rim: c, rimStrength: 1.4, ...o });
    if (u.type === 'heavy') {
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 20), m({ color: 0x6a7380, metalness: 1, roughness: 0.25 })); k.position.y = -0.1; icon.add(k);
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 12, 24, Math.PI), m({ color: 0x6a7380, metalness: 1, roughness: 0.25 })); h.position.y = 0.2; icon.add(h);
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.025, 8, 40), glowMat(c, 3)); t.rotation.x = Math.PI / 2; t.position.y = -0.1; icon.add(t);
    } else if (u.type === 'blink') {
      const o = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), m({ color: 0x6a2aa0, emissive: c, emissiveIntensity: 0.6, roughness: 0.1, flat: true })); o.scale.y = 1.3; icon.add(o);
      const o2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2), wireframe: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending })); o2.scale.y = 1.3; icon.add(o2);
    } else if (u.type === 'blackhole') {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })); icon.add(s);
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 10, 48), glowMat(c, 3)); r.rotation.x = Math.PI / 2.4; icon.add(r);
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 8, 48), glowMat(0xffffff, 2)); r2.rotation.x = Math.PI / 2.4; icon.add(r2);
    } else if (u.type === 'overcharge') {
      const sh = new THREE.Shape(); sh.moveTo(0.08, 0.5); sh.lineTo(-0.25, 0.0); sh.lineTo(-0.02, 0.0); sh.lineTo(-0.12, -0.5); sh.lineTo(0.25, 0.08); sh.lineTo(0.02, 0.08); sh.lineTo(0.08, 0.5);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); geo.center();
      icon.add(new THREE.Mesh(geo, m({ color: 0xffc000, emissive: c, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.3 })));
    } else if (u.type === 'shield') {
      const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 6); geo.rotateX(Math.PI / 2);
      icon.add(new THREE.Mesh(geo, m({ color: 0x0a4a70, emissive: c, emissiveIntensity: 0.5, roughness: 0.1, metalness: 0.4, flat: true })));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 6, 6), glowMat(c, 3)); rim.rotation.z = Math.PI / 6; icon.add(rim);
    }
    icon.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // glass bubble
    const bub = new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 20), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(c) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uC; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 3.0); gl_FragColor = vec4(uC * (f * 1.6 + 0.03), 1.0); }`,
    }));
    bub.position.y = 1.1; g.add(bub);
    // pad + beam
    const pad = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.06; g.add(pad);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 6, 32, 1, true), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(c) }, uA: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uC; uniform float uA; varying vec2 vUv; void main(){ float a = pow(max(1.0 - vUv.y, 0.0), 2.5) * 0.7; gl_FragColor = vec4(uC * a * uA, 1.0); }`,
    }));
    beam.position.y = 3; g.add(beam);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(c).multiplyScalar(1.3), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    glow.position.y = 1.1; glow.scale.setScalar(2.6); g.add(glow);
    g.position.set(u.x, 0, u.z);
    this.scene.add(g);
    this.fx.sparks(u.x, 0.2, u.z, c, 24, 4, { up: 2, grav: -1, life: 0.8 });
    return { g, icon, bub, beam, pad, t: 0, c };
  }

  updatePowerups(dt, list) {
    const seen = new Set();
    for (const u of list) {
      seen.add(u.id);
      let v = this.pus.get(u.id);
      if (!v) { v = this.makePowerup(u); this.pus.set(u.id, v); }
      v.t += dt;
      v.g.position.set(u.x, 0, u.z);
      const k = Math.min(1, v.t / 0.6), s = 1 + Math.sin(k * Math.PI) * 0.3;
      v.g.scale.setScalar(Math.max(0.01, k * s));
      v.icon.rotation.y += dt * 1.8; v.icon.position.y = 1.1 + Math.sin(v.t * 2.5) * 0.12;
      v.bub.position.y = v.icon.position.y;
      v.beam.material.uniforms.uA.value = Math.max(0.15, 1 - v.t * 0.6);
      v.pad.rotation.z += dt;
      const expiring = (u.t ?? v.t) > 11; v.g.visible = !expiring || Math.sin(v.t * 20) > -0.3;
    }
    for (const [id, v] of this.pus) if (!seen.has(id)) { drop(v.g); this.pus.delete(id); }
  }

  // ------------------------------------------------------------------ asteroids
  makeAsteroid(a) {
    const n3 = makeNoise3(a.seed);
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const k = 1 + n3(v.x * 1.5, v.y * 1.5, v.z * 1.5) * 0.45 + n3(v.x * 4, v.y * 4, v.z * 4) * 0.12;
      v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const th = this.arenaDef.theme;
    const mesh = new THREE.Mesh(geo, neonMat({ color: 0x3a3430, roughness: 0.95, emissive: 0xff5a1a, emissiveIntensity: 0.12, rim: 0xff8a3a, rimStrength: 1.6, rimPower: 2 }));
    mesh.castShadow = true;
    const g = new THREE.Group(); g.add(mesh); mesh.scale.setScalar(a.r);
    mesh.position.y = a.r * 0.7;
    this.scene.add(g);
    // warning lane on the ground
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uT, uA; varying vec2 vUv; void main(){ float edge = smoothstep(0.35, 0.5, abs(vUv.x - 0.5)); float chev = step(0.5, fract(vUv.y * 14.0 - uT * 3.0 + abs(vUv.x - 0.5) * 2.0)); float a = (edge * 0.8 + chev * 0.15) * uA * (0.6 + 0.4 * sin(uT * 12.0)); gl_FragColor = vec4(vec3(1.0, 0.25, 0.1) * a * 1.5, 1.0); }`,
    }));
    lane.rotation.x = -Math.PI / 2; lane.position.y = 0.08; lane.renderOrder = 3;
    this.lanes.add(lane);
    return { g, mesh, lane };
  }

  updateAsteroids(dt, list) {
    const seen = new Set();
    for (const a of list) {
      seen.add(a.id);
      let v = this.asts.get(a.id);
      if (!v) { v = this.makeAsteroid(a); this.asts.set(a.id, v); }
      v.g.position.set(a.x, 0, a.z); v.mesh.rotation.set(a.rot, a.rot * 0.7, 0);
      const sp = Math.hypot(a.vx, a.vz) || 1, dx = a.vx / sp, dz = a.vz / sp;
      // lane: from asteroid forward 30u, only drawn while approaching the arena
      const L = 30; v.lane.scale.set(a.r * 2.2, L, 1);
      v.lane.position.set(a.x + dx * L / 2, 0.08, a.z + dz * L / 2);
      v.lane.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
      const inside = Math.hypot(a.x, a.z) < this.arenaDef.radius; if (inside && !v.heard) { v.heard = true; this.audio?.world('flyby', this.pan(a.x)); }
      v.lane.material.uniforms.uT.value += dt; v.lane.material.uniforms.uA.value = damp(v.lane.material.uniforms.uA.value, inside ? 0 : 1, 4, dt);
      // fiery trail
      if (Math.random() < 0.8) this.fx.p(a.x - dx * a.r, a.r * 0.7 + (Math.random() - 0.5) * a.r, a.z - dz * a.r, -dx * 2, 0.5, -dz * 2, 0xff6a2a, a.r * 0.9, 0.6, { bright: 1.6, sizeEnd: 0.1, drag: 1 });
    }
    for (const [id, v] of this.asts) if (!seen.has(id)) { drop(v.g); drop(v.lane); this.asts.delete(id); }
  }

  // ------------------------------------------------------------------ black holes
  updateWells(dt, list) {
    while (this.wellViews.length < list.length) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000 })); core.position.y = 1; g.add(core);
      const disk = new THREE.Mesh(new THREE.RingGeometry(0.7, 2.6, 96, 1), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uA: { value: 0 } },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `${GLSL_NOISE} uniform float uT, uA; varying vec3 vP; void main(){ float r = length(vP.xy); float a = atan(vP.y, vP.x + 1e-5); float t = (r - 0.7) / 1.9; float sw = vnoise(vec2(a * 3.0 + r * 4.0 - uT * 5.0, r * 3.0)); float i = sq(1.0 - t) * (0.4 + 0.8 * sw) * smoothstep(0.0, 0.08, t); vec3 c = mix(vec3(0.6, 0.2, 1.0), vec3(1.0, 0.8, 1.0), pow(max(1.0 - t, 0.0), 4.0)); gl_FragColor = vec4(c * i * 2.2 * uA, 1.0); }`,
      }));
      disk.rotation.x = -Math.PI / 2 + 0.25; disk.position.y = 1; g.add(disk);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: new THREE.Color(0x9b4dff).multiplyScalar(1.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); halo.position.y = 1; halo.scale.setScalar(4); g.add(halo);
      const ground = new THREE.Mesh(new THREE.RingGeometry(0.2, 6, 64), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uA: { value: 0 } },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `float sq(float x){ return x * x; } uniform float uT, uA; varying vec3 vP; void main(){ float r = length(vP.xy) / 6.0; float a = atan(vP.y, vP.x + 1e-5); float spiral = 0.5 + 0.5 * sin(a * 3.0 + r * 18.0 + uT * 6.0); float i = (1.0 - r) * spiral * 0.35 + exp(-sq((r - 0.98) * 40.0)); gl_FragColor = vec4(vec3(0.6, 0.25, 1.0) * i * uA, 1.0); }`,
      }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = 0.07; g.add(ground);
      this.scene.add(g); this.wellViews.push({ g, disk, ground, halo, t: 0 });
    }
    this.wellViews.forEach((v, i) => {
      const w = list[i];
      v.g.visible = !!w;
      if (!w) { v.t = 0; return; }
      v.t += dt;
      v.g.position.set(w.x, 0, w.z);
      const life = clamp(w.t / 0.4, 0, 1) * clamp(v.t / 0.3, 0, 1);
      v.g.scale.setScalar(0.3 + 0.7 * life);
      v.disk.material.uniforms.uT.value = v.t; v.disk.material.uniforms.uA.value = life;
      v.ground.material.uniforms.uT.value = v.t; v.ground.material.uniforms.uA.value = life;
      v.disk.rotation.z += dt * 2;
      if (Math.random() < 0.9) { const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 2; this.fx.p(w.x + Math.cos(a) * r, 0.3 + Math.random() * 2, w.z + Math.sin(a) * r, -Math.cos(a) * r * 1.2 - Math.sin(a) * 3, 1, -Math.sin(a) * r * 1.2 + Math.cos(a) * 3, 0xb070ff, 0.18, 0.7, { drag: 0.5, bright: 2.2, sizeEnd: 0 }); }
    });
  }

  // Christmas look on/off (Settings): redress the arena on the spot
  setFestive(on) {
    if (this.festive === on) return; this.festive = on;
    if (this.arenaDef) { const id = this.arenaDef.id; this.arenaDef = null; this.setArena(id); }
  }
  setQuality(q) {
    this.fx.setBudget(q.particles);
    this.fx.setLights(q.fxLights);
    const tier = `${q.matTier}/${q.lightRig}/${q.lights}`, changed = this.tier !== undefined && this.tier !== tier;
    this.tier = tier; setMatTier(q.matTier);
    // materials / light rig changed: rebuild the arena and fighters with the new set (everything re-compiles here,
    // which is why auto-quality only switches during the countdown)
    if (changed && this.arenaDef) { const id = this.arenaDef.id; this.arenaDef = null; this.setArena(id); }
    else this.arena.setShadows(q.shadows, q.shadowSize);
    if (changed && this.roster) this.setRoster(this.roster, this.localSlot);
  }
}
