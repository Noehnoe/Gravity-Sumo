// Top-level game controller: owns renderer/view/input/audio, the active session and the main loop.
import { t } from '../core/i18n.js';
import { ARENA } from '../core/env.js';
import { Renderer, QUALITY_ORDER } from '../render/renderer.js';
import { GameView } from '../render/gameView.js';
import { LocalInput } from '../input/input.js';
import { HostSession, ClientSession, cleanName } from './session.js';
import { ClipRecorder, ClipPlayer } from './clip.js';
import { Replays } from './replays.js';
import { IUReplayRoom } from '../net/iuNet.js';
import { settings, saveSettings, clientId } from '../core/settings.js';
import { FIGHTERS } from '../data/fighters.js';
import { ARENAS } from '../data/arenas.js';
import { clamp } from '../core/util.js';
import { MUSIC_STYLES, SCORE } from '../audio/music.js';
import * as THREE from 'three';
const _aimV = new THREE.Vector3();

const BG_KEEP = new Set(['roundStart', 'roundEnd', 'matchEnd', 'suddenDeath', 'bridgeBreak', 'puSpawn', 'pickup', 'ko']);

const EXIT_TIME = 1.15; // title → lobby: how long the others take to slide off
const idlePlayer = (slot, x, y, z, o) => ({ slot, x, y, z, vx: 0, vz: 0, face: 0, state: 'alive', charging: false, charge: 0, pulseCd: 0, dashCd: 0, dashT: 0, heavyT: 0, stunT: 0, shield: false, blink: false, over: false, fallT: 0, hideRing: true, celebrate: false, ...o });

export class Game {
  constructor(canvas, { audio = null } = {}) {
    this.bgEvents = [];
    this.renderer = new Renderer(canvas);
    this.audio = audio;
    this.view = new GameView(this.renderer, audio);
    this.view.bootDefer = document.readyState !== 'complete';
    if (this.view.bootDefer) addEventListener('load', () => this.view.bootReady(), { once: true });
    this.input = new LocalInput();
    this.session = null; this.mode = 'menu';
    this.rec = new ClipRecorder(); this.replays = new Replays(cleanName); this.replay = null;
    this.t = 0; this.last = performance.now();
    this.frameTimes = []; this.qualityLock = settings.quality !== 'auto';
    this.listeners = {};
    this.applySettings();
    this.view.setArena(ARENAS[0].id);
    this.enterMenu();
    this.watchBattery();
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const f of this.listeners[ev] || []) f(...a); }

  // Battery mode: on by hand, or by itself while the device runs on battery (where the browser tells us).
  // Fewer frames where nobody notices, no blurred glass, and Auto graphics uses Low (measured: Medium draws a third more power).
  get saver() { return settings.saver === 'on' || (settings.saver !== 'off' && !!this.onBattery); }
  watchBattery() {
    navigator.getBattery?.().then((b) => {
      const f = () => { const was = this.saver; this.onBattery = !b.charging; if (this.saver !== was) this.applySaver(); };
      f(); b.addEventListener('chargingchange', f);
    }).catch(() => { /* not available here: the setting still works by hand */ });
  }
  applySaver() {
    document.body.classList.toggle('saver', this.saver);
    if (settings.quality !== 'auto') return; // a level picked by hand stays
    if (this.mode === 'match') this.pendingQ = this.autoLevel(); else this.applyQuality(this.autoLevel()); // mid-match it waits for the next countdown
  }
  autoLevel() { return this.saver ? 'low' : settings.autoQuality && settings.autoQuality !== 'ultra' ? settings.autoQuality : 'high'; }
  // frames per second to aim for (0 = as fast as the screen). Menus never need more than 60.
  frameCap() {
    const away = !document.hasFocus(), menu = (this.mode !== 'match' && this.mode !== 'replay') || this.session?.paused || !!this.view.podium;
    const cap = this.qualityLock ? this.renderer.q.fpsCap || 0 : 0; // Low picked by hand: 30
    const want = away ? 30 : this.saver ? (menu ? 30 : 60) : menu ? 60 : 0;
    return cap && want ? Math.min(cap, want) : cap || want;
  }

  applySettings() {
    const q = settings.quality === 'auto' ? this.autoLevel() : settings.quality;
    document.body.classList.toggle('saver', this.saver);
    this.renderer.setQuality(q);
    document.body.classList.toggle('lowfx', this.renderer.q.name === 'low'); // battery saver: no UI effects (see lively.css)
    this.view.setQuality(this.renderer.q);
    this.view.setFestive(settings.festive); document.body.classList.toggle('xmas', settings.festive);
    this.view.cam.shakeOn = settings.shake;
    this.audio?.setVolumes(settings.master, settings.music, settings.sfx);
    this.qualityLock = settings.quality !== 'auto';
    // music style; "random" picks a style each time the music moves to a new scene (see playMusic)
    const pref = settings.musicTheme === 'random' || MUSIC_STYLES[settings.musicTheme] ? settings.musicTheme : 'original';
    if (pref === 'random' && (!this.randomStyle || this.musicPref !== 'random')) this.randomStyle = this.pickStyle(this.audio?.theme);
    if (pref === 'random' && this.musicPref !== 'random' && this.musicPref !== undefined) this.announceStyle();
    this.musicPref = pref;
    const mt = pref === 'random' ? this.randomStyle : pref;
    if (this.audio) { // casual / hype: switches live with a build-up and a drop on the next bar
      const cas = settings.casualMusic !== false;
      if (this.audio.casual !== cas) { this.audio.casual = cas; if (this.audio.score?.track) this.audio.score.switchStyle(cas); else if (this.audio.score) this.audio.score.casual = cas; }
    }
    // soundtrack changed (Settings, in menus or the pause menu): switch right away, unless a
    // one-off event track (match point, sudden death, podium) is playing; the next scene picks it up then
    const fav = settings.favTrack;
    if (this.audio && this.favPrev !== undefined && fav !== this.favPrev && this.sceneBase) {
      const was = this.sceneTrack(this.sceneBase, this.favPrev);
      if (!this.audio.track || this.audio.track.name === was || this.audio.wantTrack === was) this.audio.music(this.sceneTrack(this.sceneBase));
    }
    this.favPrev = fav;
    if (this.audio && this.audio.theme !== mt) { // music style: swap the menu theme / seasonal percussion live
      this.audio.theme = mt; if (this.audio.score) this.audio.score.theme = mt;
      const n = this.audio.track?.name; if (n) { this.audio.track.name = '_'; this.audio.music(n); } // also swaps the in-match track
    }
  }

  // in-match scene: the arena's track in the current style (sceneTrack swaps in the favourite)
  matchTrack() { return this.matchCfg?.arena || 'moon'; }
  // the chosen soundtrack replaces every scene track (menu, lobby, arena); event tracks stay
  sceneTrack(base, fav = settings.favTrack) { return fav && fav !== 'auto' && SCORE[fav] ? '=' + fav : base; }

  pickStyle(not) {
    const ids = Object.keys(MUSIC_STYLES).filter((k) => k !== not);
    return ids[Math.floor(Math.random() * ids.length)];
  }
  announceStyle() { const st = this.randomStyle; if (MUSIC_STYLES[st]) this.emit('toast', { k: 'mus.now', p: { name: () => `${MUSIC_STYLES[st].icon} ${t('mus.' + st)}`.trim() } }); }
  // Start a scene's music. With the Random style a new style is rolled whenever the scene changes
  // (title, lobby, a new match); inside a match every track keeps that match's style.
  playMusic(base) {
    const A = this.audio; if (!A) return;
    this.sceneBase = base; const name = this.sceneTrack(base);
    if (settings.musicTheme === 'random' && A.track?.name !== name) {
      this.randomStyle = this.pickStyle(this.randomStyle);
      A.theme = this.randomStyle; if (A.score) A.score.theme = this.randomStyle;
      if (A.track) this.announceStyle(); // not on the very first track, before the player has clicked anything
    }
    A.music(name);
  }

  // ------------------------------------------------------------------ flow
  enterMenu() {
    this.mode = 'menu'; this.replay = null;
    this.view.cam.mode = 'menu';
    this.view.clearMatchObjects();
    this.exitT = 0;
    this.view.setArena('ice'); // the title always plays on Ice Comet
    // your saved fighter is always in the line-up (slot 0: the one the camera goes to on HOST GAME)
    const mine = FIGHTERS.find((f) => f.id === settings.fighter) || FIGHTERS[0];
    this.view.setRoster([mine, ...FIGHTERS.filter((f) => f !== mine).slice(0, 3)].map((f, i) => ({ slot: i, fighter: f.id, name: f.name })), 0);
    this.menuT = 0;
    this.playMusic('menu');
    this.emit('mode', 'menu');
  }

  // HOST / PRACTICE from the title: the others slide off the planet while the camera closes in on your
  // fighter; the lobby line-up takes over when they're gone (see idleView and previewLobby)
  startExit() {
    this.exitT = EXIT_TIME; this.exitFrom = null; this.audio?.ui('swoosh');
  }
  endExit() {
    this.exitT = 0; this.lobbyKey = null;
    if (this.mode !== 'lobby' || !this.session) return;
    const old = this.view.arenaDef; this.previewLobby(this.session.lobby); const def = this.view.arenaDef;
    const cx = (d) => (d.shape === 'twin' ? d.offset : 0);
    this.view.cam.target.x += cx(def) - cx(old); // the stage moved: the camera moves with it, unseen
    for (const [slot, f] of this.view.fighters) if (slot !== this.session.localSlot) f.onEvent('spawn');
  }

  practice(fighter, opts = {}) {
    const fromMenu = this.mode === 'menu';
    this.closeSession(); if (fromMenu) this.startExit();
    const s = new HostSession({ name: settings.name, fighter, offline: true, botLevel: settings.botLevel });
    // fill with bots for a full arena feel
    for (let i = 1; i < (opts.players || 4); i++) if (s.lobby.slots[i].kind === 'empty') s.addBot(i, settings.botLevel);
    if (s.lobby.slots[1].kind === 'bot') s.lobby.slots[1].bot = settings.botLevel;
    s.lobby.arena = opts.arena || settings.lastArena || 'moon';
    s.lobby.rounds = settings.rounds;
    this.attach(s);
    this.mode = 'lobby';
    this.emit('mode', 'lobby'); this.playMusic('lobby');
    this.previewLobby(s.lobby); // lobby events fired before attach() — show the real line-up now
    return s;
  }

  host(fighter) {
    const fromMenu = this.mode === 'menu';
    this.closeSession(); if (fromMenu) this.startExit();
    const s = new HostSession({ name: settings.name, fighter, botLevel: settings.botLevel });
    s.lobby.rounds = settings.rounds; s.lobby.arena = settings.lastArena || 'moon';
    this.attach(s);
    this.mode = 'lobby'; this.emit('mode', 'lobby'); this.playMusic('lobby');
    this.previewLobby(s.lobby);
    return s;
  }

  // IU Arena "Search for games": join an open public lobby through IU's matchmaking pool
  joinPublic(fighter) { return this.join('', fighter, true); }

  join(code, fighter, pub = false) {
    this.closeSession();
    const s = new ClientSession({ code, name: settings.name, fighter, cid: clientId(), pub });
    this.attach(s);
    this.mode = 'joining'; this.emit('mode', 'joining');
    return s;
  }

  attach(s) {
    this.session = s;
    if (s.net) { // saved replays and votes travel between the devices in a room, outside of the fights
      s.on('replay', (m, from) => this.replays.receive(m, from)); s.on('peer', (id) => this.replays.announce(undefined, id));
      this.replays.connect({ idle: () => this.mode !== 'match' || this.lastPhase !== 'play', send: (m, to) => { if (!s.isHost) s.net.send(m); else if (to) s.net.send(to, m); else s.net.broadcast(m); } });
    }
    s.on('lobby', (l) => { if (this.mode === 'joining') { this.mode = 'lobby'; this.emit('mode', 'lobby'); this.playMusic('lobby'); } this.emit('lobby', l); this.previewLobby(l); });
    s.on('start', (cfg, slot) => this.startMatch(cfg, slot));
    s.on('end', () => { this.mode = 'lobby'; this.view.cam.mode = 'menu'; this.emit('mode', 'lobby'); this.playMusic('lobby'); this.previewLobby(s.lobby); });
    s.on('error', (msg) => { this.emit('error', msg); });
    s.on('status', (st) => this.emit('status', st));
    s.on('toast', (t) => this.emit('toast', t));
    s.on('ping', (r) => this.emit('ping', r));
    s.on('nudge', () => this.hiddenStep()); // guests' messages keep a hidden host going, even with the sound off
  }

  previewLobby(l) {
    if (!l || this.exitT > 0) return; // endExit() shows it
    // show the lobby line-up standing on the arena
    const roster = [];
    l.slots.forEach((s, i) => { if (s.kind !== 'empty') roster.push({ slot: i, fighter: s.fighter, name: s.name }); });
    const key = JSON.stringify(roster) + l.arena;
    if (key !== this.lobbyKey) {
      this.lobbyKey = key;
      this.view.setArena(l.randomArena ? this.view.arenaDef?.id || 'moon' : l.arena);
      this.view.setRoster(roster, this.session?.localSlot ?? -1, { lobby: true });
    }
  }

  startMatch(cfg, slot) {
    this.mode = 'match';
    this.lobbyKey = null; this.exitT = 0;
    this.view.setArena(cfg.arena);
    this.view.setRoster(cfg.players.map((p) => ({ slot: p.slot, fighter: p.fighter, name: p.name })), slot);
    this.view.clearMatchObjects();
    this.view.cam.mode = 'game';
    this.input.enabled = true;
    settings.lastArena = this.session?.lobby?.arena || cfg.arena; saveSettings();
    this.matchCfg = cfg; this.arenaTrack = this.matchTrack(); this.rec.reset(cfg); this.wantSave = false;
    this.playMusic(this.arenaTrack);
    this.emit('match', cfg, slot);
  }

  leave() { this.closeSession(); this.enterMenu(); }
  // IU Arena: while REPLAYS is open, swap clips and votes with everyone else who has it open
  openReplayRoom() {
    if (!ARENA || this.replayRoom || this.session) return;
    const R = this.replays, room = new IUReplayRoom({ onData: (m, from) => R.receive(m, from), onPeer: (id) => R.announce(undefined, id), onCount: (n) => this.emit('replayPeers', n) });
    R.connect({ idle: () => true, every: 150, direct: true, send: (m, to) => room.send(m, to) });
    if (room.open()) this.replayRoom = room; else R.connect(null);
  }
  closeReplayRoom() { if (this.replayRoom) { this.replayRoom.close(); this.replayRoom = null; this.replays.connect(null); } }
  closeSession() { this.closeReplayRoom(); if (this.session) { this.session.close(); this.session = null; this.replays.connect(null); } this.lobbyKey = null; this.exitT = 0; }

  // ------------------------------------------------------------------ replays
  // SAVE REPLAY: keeps the round that just ended. Pressed right at the K.O. it waits until the last moment is recorded too.
  get canSave() { return !!this.rec.last && !this.rec.last.saved && !this.wantSave; }
  saveReplay() { if (this.canSave) { this.wantSave = true; this.checkSave(); } }
  checkSave() {
    if (!this.wantSave || !this.rec.ready) return;
    this.wantSave = false; let ok = false;
    try { const c = this.rec.pack(this.replays.meta(settings.name)); ok = !!c && this.replays.add(c); } catch (e) { console.error(e); }
    if (ok) this.rec.last.saved = true;
    this.emit('replaySaved', ok);
  }
  playReplay(id) {
    const clip = this.replays.clips.get(id); if (!clip) return false;
    this.mode = 'replay'; this.view.setArena(clip.arena);
    this.view.setRoster(clip.players.map(([slot, fighter, name]) => ({ slot, fighter, name })), -1);
    this.startClip(clip); this.playMusic(clip.arena); return true;
  }
  startClip(clip) {
    this.replay = new ClipPlayer(clip); this.replayHold = 0;
    this.view.clearMatchObjects(); this.view.cam.mode = 'game'; for (const f of this.view.fighters.values()) f.onEvent('spawn');
  }
  replayView(dt) {
    const { view, events, done } = this.replay.step(dt);
    for (const e of events) { try { this.view.handle(e, view); } catch (err) { console.error(err); } }
    this.emit('replayTick', this.replay);
    if (done && (this.replayHold += dt) > 1.4) this.startClip(this.replay.clip); // and again, until it is closed
    return view;
  }

  // ------------------------------------------------------------------ loop
  hiddenStep() {
    if (!document.hidden || !this.session?.isHost || this.mode !== 'match') return;
    const now = performance.now(); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    try {
      const evs = this.session.update(dt, () => ({ mx: 0, mz: 0, pulse: false, dash: this.input.dashCount, abil: this.input.abilCount, seq: ++this.input.seq, emote: this.input.emoteN * 8 + this.input.emoteId }));
      const hv = this.session.view(); if (!this.session.paused) this.rec.frame(dt, hv, evs); this.lastPhase = hv?.phase; this.checkSave();
      // keep what happened while hidden: the round/match flow (results screen, podium, scores) replays on return
      for (const e of evs) if (BG_KEEP.has(e.type)) { if (e.type === 'roundStart') this.bgEvents.length = 0; this.bgEvents.push(e); }
      if (this.bgEvents.length > 400) this.bgEvents.splice(0, this.bgEvents.length - 400);
    } catch (e) { console.error(e); }
  }

  // Event music: each part of a match gets its own track (the arena theme, match point, sudden death,
  // then a victory or a 'next time' theme on the podium) plus a sting when it comes down to two.
  musicCue(e, view) {
    const A = this.audio; if (!A || !view) return;
    const need = (this.matchCfg?.roundsToWin || view.roundsToWin || 5) - 1;
    if (e.type === 'roundStart') {
      const point = Object.values(view.scores || {}).some((sc) => sc >= need);
      A.music(point ? 'matchPoint' : this.sceneTrack(this.arenaTrack));
    } else if (e.type === 'suddenDeath') { A.music('sudden'); if (A.score) A.score.intensity = 0.6; }
    else if (e.type === 'ko' && view.phase === 'play' && !e.final) {
      const alive = view.players.filter((p) => p.state === 'alive').length;
      if (alive === 2 && view.players.length >= 3) A.tension();
    } else if (e.type === 'matchEnd') {
      const ls = this.session?.localSlot ?? -1, won = ls < 0 || e.w === ls;
      clearTimeout(this.podiumT); this.podiumT = setTimeout(() => { if (this.mode === 'match') A.music(won ? 'victory' : 'defeat'); }, 2600);
    }
  }

  // Events the hidden-tab ticker produced: hand them to the view/UI once we're visible again,
  // so a match that ended in the background still shows its podium and results.
  replayHidden() {
    const evs = this.bgEvents; this.bgEvents = [];
    if (!evs.length || this.mode !== 'match' || !this.session) return;
    const view = this.session.view();
    for (const e of evs) { try { this.view.handle(e, view); } catch (err) { console.error(err); } }
  }

  frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; this.t += dt;
    const s = this.session;
    let view = null;
    if (this.mode === 'match' && s) {
      const camYaw = this.view.cam.yawS || 0;
      const events = s.update(dt, () => this.input.sample(camYaw, this.aimAt));
      view = s.view();
      this.localPos = view?.players?.find((p) => p.slot === s.localSlot) || null;
      if (!s.paused) this.rec.frame(dt, view, events); this.lastPhase = view?.phase; this.checkSave(); // before the events reach the screen: SAVE REPLAY needs the finished round
      if (this.bgEvents.length && !document.hidden) this.replayHidden();
      for (const e of events) { try { this.view.handle(e, view); } catch (err) { console.error(err); } }
      for (const e of events) this.musicCue(e, view);
      // last-resort safety: the match is over but the podium/results never appeared
      if (view?.phase === 'matchEnd' && !this.view.podium && view.phaseT > 1.5 && this.mendFixed !== s.world) { this.mendFixed = s.world; this.view.handle({ type: 'matchEnd', w: view.matchWinner }, view); }
      if (view) this.emit('hud', view);
    } else if (this.mode === 'replay' && this.replay) view = this.replayView(dt);
    else {
      view = this.idleView(dt);
    }
    // a quality step-down queued mid-fight lands during the countdown (or once out of the match)
    if (this.pendingQ && (this.mode !== 'match' || view?.phase === 'intro')) this.applyQuality(this.pendingQ);
    this.view.update(dt, view);
    // IU Arena active-playtime flag: true only while a match is actually being played
    const playing = this.mode === 'match' && !!view && !this.session?.paused && view.phase !== 'matchEnd' ? 'true' : 'false';
    if (playing !== this.iuPlaying) { this.iuPlaying = playing; document.documentElement.dataset.iuPlaying = playing; }
    this.view.tickNovas(dt);
    this.renderer.render(dt, this.t);
    this.autoQuality(dt);
  }

  // fighters idling on the arena behind menus / in the lobby
  idleView(dt) {
    this.menuT = (this.menuT || 0) + dt;
    if (this.exitT > 0 && (this.exitT -= dt) <= 0) this.endExit();
    const exit = this.exitT > 0 ? EXIT_TIME - this.exitT : -1;
    const def = this.view.arenaDef; if (!def) return null;
    const ids = [...this.view.fighters.keys()];
    const local = this.session?.localSlot ?? -1;
    const lobby = this.mode === 'lobby' || this.mode === 'joining';
    const others = ids.filter((s) => s !== local);
    const cx = def.shape === 'twin' ? def.offset : 0;
    const players = ids.map((slot, i) => {
      let x, z, face;
      if (exit >= 0) {
        // start from wherever each fighter stood on the title
        this.exitFrom ||= new Map(ids.map((id) => { const f = this.view.fighters.get(id); return [id, { x: f.root.position.x, z: f.root.position.z }]; }));
        const from = this.exitFrom.get(slot) || { x: 0, z: 0 };
        if (slot === 0) { // yours: glides to the front
          const k = Math.min(1, exit / 0.8), e = k * k * (3 - 2 * k);
          return idlePlayer(slot, from.x + (cx - from.x) * e, 0, from.z + (2.2 - from.z) * e, { face: Math.PI / 2 });
        }
        // the others: one after another they lose their grip, slide outward and drop off the rim
        const u = Math.max(0, exit - i * 0.08), d0 = Math.hypot(from.x, from.z) || 1, ux = from.x / d0, uz = from.z / d0;
        const d = d0 + u * u * 26, v = u * 52, rim = def.radius * 0.98, off = d > rim ? u - Math.sqrt((rim - d0) / 26) : 0;
        return idlePlayer(slot, ux * d, -off * off * 30, uz * d, { vx: ux * Math.min(14, v), vz: uz * Math.min(14, v), face: Math.atan2(-uz, -ux), state: off > 0 ? 'falling' : 'alive', fallT: off, edge: rim - d });
      }
      if (lobby && slot === local) { x = cx; z = 2.2; face = Math.PI / 2 + Math.sin(this.menuT * 0.8) * 0.35; }
      else if (lobby) {
        const k = others.indexOf(slot), n = others.length;
        // spread across the visible stage (the lobby panel covers the right of the screen)
        const port = this.renderer.w < this.renderer.h, span = port ? 7 : 8.5, t = n > 1 ? k / (n - 1) - 0.5 : 0;
        x = cx + (port ? 0 : -1.6) + t * span; z = -3.6 - Math.abs(t) * 1.4 + (k % 2) * 0.5; face = Math.atan2(2.2 - z, cx - x) + Math.sin(this.menuT + k) * 0.3;
      } else {
        const a = (i / Math.max(1, ids.length)) * Math.PI * 2 + Math.PI * 0.25;
        const r = def.shape === 'twin' ? 1.8 : def.radius * (this.mode === 'menu' ? 0.66 : 0.32); // title: wide enough to show beside the menu
        x = cx + Math.cos(a) * r; z = Math.sin(a) * r;
        face = Math.atan2(-z, cx - x) + Math.sin(this.menuT * 0.7 + i) * 0.4;
        if (this.mode === 'menu') { // on the title they stroll around their side of the planet
          const at = (t) => { const b = a + Math.sin(t * 0.37 + i * 1.9) * 0.42, q = r * (1 + 0.17 * Math.sin(t * 0.61 + i * 2.3)); return [cx + Math.cos(b) * q, Math.sin(b) * q]; };
          const p = at(this.menuT), n = at(this.menuT + 0.05), vx = (n[0] - p[0]) / 0.05, vz = (n[1] - p[1]) / 0.05;
          return idlePlayer(slot, p[0], 0, p[1], { vx, vz, face: Math.atan2(vz, vx), hideRing: true });
        }
      }
      const cel = this.mode === 'menu' ? Math.sin(this.menuT * 0.5 + i * 1.7) > 0.93 : (lobby && this.selPop > 0 && slot === local);
      return idlePlayer(slot, x, 0, z, { face, hideRing: !lobby, celebrate: cel });
    });
    this.selPop = Math.max(0, (this.selPop || 0) - dt);
    if (lobby && local >= 0) { this.view.cam.mode = 'select'; this.view.camOpts = { selX: cx, selZ: 2.2, portrait: this.renderer.w < this.renderer.h }; }
    else { this.view.cam.mode = 'menu'; this.view.camOpts = { menuDist: def.shape === 'twin' ? 34 : 28 }; }
    return {
      phase: 'menu', phaseT: 0, roundT: 0, round: 0, sd: false, roundWinner: -1, matchWinner: -1, scores: {}, timeScale: 1,
      arena: { r: def.radius, angle: lobby && exit < 0 ? 0 : this.menuT * 0.03, bridge: 1, bridgeWarn: 0 }, players, powerups: [], asteroids: [], wells: [],
    };
  }
  popSelect() { this.selPop = 1.2; const f = this.view.fighters.get(this.session?.localSlot); f?.onEvent('pickup'); }

  // adaptive quality: step down when frames are slow, step up when there is headroom
  autoQuality(dt) {
    const cap = this.capNow; // below 60 the frame times say nothing about how fast the device is
    if (this.qualityLock || this.mode === 'menu' && this.t < 3 || (cap && cap < 60)) { this.frameTimes = []; return; }
    const inMatch = this.mode === 'match';
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 120) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    const i = QUALITY_ORDER.indexOf(this.renderer.q.name);
    let ni = i;
    // mid-match only step DOWN, and only when clearly struggling (a quality switch rebuilds shaders = brief hitch).
    // Step up only in menus, never past 'high' automatically, and never again after we've had to step down.
    if (avg > (inMatch ? 1 / 40 : 1 / 45) && i > 0) { ni = i - 1; this.steppedDown = true; }
    // mid-fight, a quality switch rebuilds every shader (a visible freeze): queue it for the next countdown instead
    if (ni !== i && inMatch) { this.pendingQ = QUALITY_ORDER[ni]; return; }
    else if (!inMatch && !this.steppedDown && avg < 1 / 58 && i < QUALITY_ORDER.indexOf(this.saver ? 'low' : 'high') && (this.upCredit = (this.upCredit || 0) + 1) >= 4) { ni = i + 1; this.upCredit = 0; }
    if (ni !== i) this.applyQuality(QUALITY_ORDER[ni]);
  }
  applyQuality(name) {
    this.pendingQ = null;
    if (!this.saver) { settings.autoQuality = name; saveSettings(); } // battery mode is temporary: remember the normal level
    this.renderer.setQuality(name); this.view.setQuality(this.renderer.q);
    document.body.classList.toggle('lowfx', name === 'low');
  }

  // Troubleshooting link for the local serve.py only: every 2 s post a small status snapshot to /__state
  // (what screen / round / phase we're in, every fighter's state). Silently does nothing on other hosts.
  // screen point -> facing angle from the local fighter to where the mouse ray hits the arena floor
  aimAt = (sx, sy) => {
    const me = this.localPos, cam = this.renderer.camera; if (!me || !cam) return null;
    const ndx = (sx / this.renderer.w) * 2 - 1, ndy = -(sy / this.renderer.h) * 2 + 1;
    const o = cam.position, d = _aimV.set(ndx, ndy, 0.5).unproject(cam).sub(o).normalize();
    if (d.y > -0.02) return null;
    const t = (0 - o.y) / d.y, x = o.x + d.x * t, z = o.z + d.z * t;
    const dx = x - me.x, dz = z - me.z; if (dx * dx + dz * dz < 0.04) return null;
    return Math.atan2(dz, dx);
  };

  start() {
    const loop = (now) => {
      requestAnimationFrame(loop); if (document.hidden) return;
      // the 3D scene starts drawing once the page has loaded and its shaders are compiled (menus work meanwhile)
      if (this.view.bootDefer || this.view.warming) { this.last = now; return; }
      const cap = this.capNow = this.frameCap();
      if (cap && now - (this.lastDraw || 0) < 1000 / cap - 3) return;
      this.lastDraw = now;
      try { this.frame(now); } catch (e) { console.error(e); this.emit('crash', e); }
    };
    requestAnimationFrame(loop);
    // When the host's tab is hidden rAF stops, which would freeze the match for everyone.
    // A worker-driven pulse keeps the authoritative sim + snapshots flowing (no rendering).
    // IU Arena allows no workers, so there the audio clock's pulses drive the same step.
    if (globalThis.__GS_ARENA__) {
      this.audio?.onPulse(() => this.hiddenStep());
      document.addEventListener('visibilitychange', () => { this.last = performance.now(); if (!document.hidden) this.replayHidden(); });
      return;
    }
    try {
      const src = 'let h=null;onmessage=e=>{clearInterval(h);if(e.data)h=setInterval(()=>postMessage(0),16)}';
      this.ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      this.ticker.onmessage = () => this.hiddenStep();
      document.addEventListener('visibilitychange', () => {
        this.ticker.postMessage(document.hidden ? 1 : 0); this.last = performance.now();
        if (!document.hidden) this.replayHidden();
      });
    } catch { /* workers unavailable: host simply pauses while hidden */ }
  }
}
