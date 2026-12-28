// All HTML UI: title, join, lobby (with 3D fighter select), HUD, results, pause, settings, help, toasts.
import * as THREE from 'three';
import { FIGHTERS, FIGHTER_INDEX, SLOT_COLORS } from '../data/fighters.js';
import { ARENAS, ARENA_INDEX } from '../data/arenas.js';
import { settings, saveSettings, randomName } from '../core/settings.js';
import { normalizeCode as lanCode, searchPublic } from '../net/peer.js';
import { normalizeIUCode, onlineAvailable } from '../net/iuNet.js';
import { ARENA } from '../core/env.js';
import { PROTO as PROTO_V } from '../net/protocol.js';
import { NAMES_LOCKED, isPresetName } from '../core/settings.js';
// IU Arena rooms use IU's 12-digit room codes; the LAN version uses 4 letters
const normalizeCode = ARENA ? normalizeIUCode : lanCode;
const CODE_LEN = ARENA ? 12 : 4;
const codeBoxes = () => Array.from({ length: CODE_LEN }, (_, i) => `<span class="code-box${ARENA && i % 4 === 3 && i < CODE_LEN - 1 ? ' gap' : ''}"></span>`).join('');
import { portraitSlot, paintPortraits } from '../render/portraits.js';
import { MUSIC_STYLES, TRACK_GROUPS } from '../audio/music.js';
import { TouchControls } from '../input/touch.js';
import { cssHex, isTouchDevice, clamp } from '../core/util.js';
import { SUDDEN_DEATH, edgeDistance } from '../sim/arena.js';
import { UIFx } from './uifx.js';
import { snowTitle } from './snowcap.js';
import { warmUI } from './warmup.js';
import { clipTitle } from '../game/clip.js';
import { KEY_ACTIONS, defaultKeys, keyLabel, keysLabel, normCode } from '../core/keys.js';

const $ = (root, sel) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fdef = (id) => FIGHTERS[FIGHTER_INDEX[id] ?? 0];
const slotCss = (slot) => cssHex(SLOT_COLORS[slot] ?? 0xffffff);
// host's Public switch. IU Arena: only before anyone else has joined (it opens a new IU room)
const pubChip = (l) => {
  const locked = ARENA && l.slots.some((p, i) => i > 0 && p.kind === 'human');
  return `<button class="chip pub-chip${l.public ? ' on' : ''}" data-l="public" aria-pressed="${l.public}" ${locked ? 'disabled' : ''}>🌐<span>${l.public ? 'Public' : 'Private'}</span></button>`;
};
const PU_INFO = {
  heavy: ['HEAVY', 'Triple mass for 6s. Immovable.', '#ffa040'],
  blink: ['BLINK', 'Your next dash teleports you.', '#c070ff'],
  blackhole: ['BLACK HOLE', 'Drops a vortex that swallows rivals.', '#9b4dff'],
  overcharge: ['OVERCHARGE', 'Next pulse hits twice as hard.', '#ffe040'],
  shield: ['SHIELD', 'Blocks one hit completely.', '#40d8ff'],
};
const ICONS = {
  film: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10 9l5 3-5 3z" fill="currentColor"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 4l8 9h-5v7H9v-7H4z" fill="currentColor"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  host: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M8.2 15.8a5.4 5.4 0 010-7.6M15.8 8.2a5.4 5.4 0 010 7.6M5.3 18.7a9.5 9.5 0 010-13.4M18.7 5.3a9.5 9.5 0 010 13.4"/></svg>',
  join: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4"/><path d="M3 12h11M10 8l4 4-4 4"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M7.5 10.5a3 3 0 013-3" opacity=".6"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm8.6 4.9l1.9 1.5-2 3.4-2.3-.9a7.7 7.7 0 01-1.7 1l-.4 2.4h-4l-.4-2.4a7.7 7.7 0 01-1.7-1l-2.3.9-2-3.4 1.9-1.5a7.8 7.8 0 010-2L1.5 9.4l2-3.4 2.3.9a7.7 7.7 0 011.7-1L7.9 3.5h4l.4 2.4a7.7 7.7 0 011.7 1l2.3-.9 2 3.4-1.9 1.5a7.8 7.8 0 010 2z" transform="translate(2 0)"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M9.3 9.2a2.8 2.8 0 015.4 1c0 1.9-2.7 2.3-2.7 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.6" r="1.3" fill="currentColor"/></svg>',
  share: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M5 15H4.5A1.5 1.5 0 013 13.5v-9A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5V5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  chevL: '<svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevR: '<svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bot: '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="16" height="12" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="9.5" cy="13" r="1.6" fill="currentColor"/><circle cx="14.5" cy="13" r="1.6" fill="currentColor"/><path d="M12 7V3.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  wifi: '<svg viewBox="0 0 24 24"><path d="M2.5 9a14 14 0 0119 0M5.8 12.5a9.2 9.2 0 0112.4 0M9.2 16a4.4 4.4 0 015.6 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="19.3" r="1.5" fill="currentColor"/></svg>',
};

// "localhost" only works on this device, so swap in the computer's Wi-Fi address
// (served by serve.py at /__lan) to make invite links that work on phones on the same network.
let lanOrigin = null;
async function inviteOrigin() {
  if (globalThis.__GS_ARENA__) return '';
  const h = location.hostname;
  if (!(h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1')) return location.origin;
  if (lanOrigin) return lanOrigin;
  try {
    const r = await fetch('/__lan', { cache: 'no-store' });
    const j = await r.json();
    if (j.ip && !j.ip.startsWith('127.')) return (lanOrigin = `${location.protocol}//${j.ip}:${location.port || j.port}`);
  } catch { /* plain server without /__lan */ }
  return location.origin;
}

// what each graphics setting actually changes (shown under the setting and as a toast)
const QUALITY_INFO = {
  auto: 'Auto: picks the best level your device can run smoothly',
  low: 'Low: half resolution, 30 fps, 3 lights, matte materials, no shadows',
  medium: 'Medium: 75% resolution, 6 lights, soft shadows, no anti-aliasing',
  high: 'High: full resolution, all lights, sharp shadows, anti-aliasing',
  ultra: 'Ultra: High + extra-sharp shadows, more particles and stars',
};

// "1–4" for the default emote keys, otherwise each emote's key
function emoteLabel(K) {
  const l = [1, 2, 3, 4].map((i) => K['emote' + i][0] || K['emote' + i][1]);
  return l.join() === 'Digit1,Digit2,Digit3,Digit4' ? '1–4' : l.map(keyLabel).join(' ');
}

// every style the big mid-screen banner uses
const BANNER_LOOKS = [['c', '<div class="count">3</div>'], ['g', '<div class="go">SUMO!</div>'], ['sdb', '<div class="sd-b">SUDDEN DEATH</div><div class="sub">A</div>'], ['kom', '<div class="ko-me">KNOCKED OUT</div>'], ['koy', '<div class="ko-you">K.O.!</div>'], ['re', '<div class="re">YOU WIN</div><div class="sub">A</div>']];
export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui');
    this.root.innerHTML = TEMPLATE;
    this.touch = new TouchControls(document.getElementById('touch'), game.input);
    this.tags = new Map();
    this.screen = null; this.lobby = null; this.lastHud = null;
    this.koFeed = $(this.root, '.ko-feed'); this.toasts = $(this.root, '.toasts');
    this.bindTitle(); this.bindJoin(); this.bindSearch(); this.bindLobby(); this.bindHud(); this.bindModals(); this.bindReplays(); this.bindOutside();
    // Ctrl aim mode: toast + ability-card row + crosshair cursor
    game.input.onAim((on) => {
      document.body.classList.toggle('aiming', on);
      const row = this.root.querySelector('[data-ab="aim"]');
      if (row) { row.classList.toggle('on', on); row.querySelector('.ab-cd span').textContent = on ? 'ON' : 'OFF'; }
      const k = keyLabel(settings.keys.aim[0] || settings.keys.aim[1]);
      if (settings.aimStyle === 'hold') { if (on && !this.aimHintShown) { this.aimHintShown = true; this.toast(`🎯 Aiming while you hold ${k}`); } }
      else this.toast(on ? `🎯 Aim mode ON: your fighter faces the mouse (press ${k} to turn off)` : 'Aim mode OFF: your fighter faces the way you move');
      this.sfx('click');
    });
    this.bindGame();
    // UI effects: cursor stardust, floating stars, click shockwaves, spotlight/tilt; the menu camera leans toward the mouse
    this.fx = new UIFx(this, {
      active: () => (this.screen !== 'hud' && !this.watching) || !!this.modalOpen,
      lowFx: () => game.renderer?.q?.name === 'low',
      aurora: () => game.view?.aurora,
      onHover: () => this.sfx('hover'),
      onPointer: (x, y) => { const c = game.view?.cam; if (c) c.pointerT = { x, y }; },
    });
    this.show('title');
    this.refreshName();
    snowTitle($(this.root, '.logo'));
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { if (this.modalOpen) this.closeModals(); else if (this.screen === 'hud') this.openPause(); else if (this.watching) this.stopWatching(); else if (this.screen === 'join' || this.screen === 'lobby' || this.screen === 'replays') this.leaveToTitle(); }
      if (e.code === 'Enter' && this.screen === 'title' && !this.modalOpen && document.activeElement?.tagName !== 'INPUT') this.go('practice');
    });
  }

  // see warmup.js: fills the copies of the lobby and match screens with sample content, so their looks are ready too
  warm() {
    const c = 'style="--c:#ff3fa4;--f:#ff3fa4;--a:#33f0ff;--b:#7b5cff"';
    const card = `<div class="pcard me" ${c}><div class="pc-num">P1</div><div class="pc-por"><canvas class="por" width="8" height="8"></canvas></div><div class="pc-info"><div class="pc-name">A<em>YOU</em><em class="h">HOST</em></div><div class="pc-f">A</div></div><button class="pc-lvl lvl-hard">HARD</button><button class="pc-x">x</button></div><div class="pcard bot" ${c}><div class="pc-name">BOT</div><button class="pc-lvl lvl-normal">N</button></div><div class="pcard empty" ${c}><button class="pc-add">ADD</button></div>`;
    const fill = { '.players': card, '.arenas': `<button class="arena sel" ${c}><b>A</b><small>a</small></button><button class="arena rnd" ${c}><b>A</b></button>`, '.rounds': '<button class="seg sel">5</button><button class="seg">3</button>', '.cta': '<button class="btn big primary"><span>START MATCH</span></button>',
      '.finfo': '<div class="fi-top"><button class="arrow">x</button><div class="fi-name"><div class="fi-title">A</div><h2>ORBIT</h2></div></div><div class="fi-dots"><i class="on"></i><i></i></div><p class="fi-blurb">a</p><div class="fi-passive"><div class="fi-ab"><small>A</small><em>8s</em></div><b>A</b><span>a</span></div>',
      '.chips': `<div class="chip-p me" ${c}><div class="cp-por"></div><div class="cp-body"><div class="cp-name">YOU</div><div class="cp-pips"><i class="on"></i><i></i></div></div></div><div class="chip-p dead" ${c}><div class="cp-name">A</div></div>`, '.timer': '0:45', '.round': 'ROUND 1', '.tags': `<div class="tag me" ${c}><b>YOU</b><i></i></div><div class="tag" ${c}><b>A</b></div>`,
      '.abil': `<div class="ab ready" ${c}><kbd>E</kbd><div class="ab-t"><b>A</b><small>a</small></div><div class="ab-cd"><i></i><span>1.0s</span></div></div><div class="ab ab-sig cd" ${c}><kbd>E</kbd><b>A</b></div>`, '.ko-feed': `<div class="ko-row"><b style="color:#fff">A</b> ✦ <b>B</b></div>`,
      '.results': `<div class="res-card" ${c}><div class="res-label">VICTORY</div><div class="res-por"></div><h1>YOU</h1><div class="res-f">a</div><table class="res-table"><tr class="w"><td>A</td></tr></table><button class="btn big primary">A</button></div>` };
    const banners = BANNER_LOOKS.map(([k, h]) => `<div class="banner on ${k}">${h}</div>`).join('');
    return warmUI(this.root, (e) => { for (const k in fill) { const t = e.querySelector(k); if (t) { t.innerHTML = fill[k]; if (k === '.results') t.classList.add('on'); } } if (e.dataset.scr === 'hud') e.insertAdjacentHTML('beforeend', banners + `<div class="cdpop">1.0s</div><div class="toast">A</div>`); });
  }

  // ------------------------------------------------------------------ helpers
  show(name) {
    this.screen = name;
    for (const el of this.root.querySelectorAll('.scr')) el.classList.toggle('on', el.dataset.scr === name);
    this.touch.show(name === 'hud' && isTouchDevice());
    document.body.dataset.screen = name;
    if (name !== 'hud') { this.saveBtn?.classList.remove('on'); this.clearTags(); $(this.root, '[data-scr="hud"] .results')?.classList.remove('on'); } // leaving the match: close the results card
  }
  toast(text, color) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    if (color) t.style.setProperty('--c', color);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3100);
  }
  error(msg) {
    const m = $(this.root, '.modal-error'); $(m, '.err-msg').textContent = msg;
    this.openModal('error');
  }
  sfx(name) { this.game.audio?.ui(name); }
  go(action) {
    this.sfx('click');
    this.game.audio?.unlock();
    if ((action === 'host' || action === 'join' || action === 'search') && ARENA && !onlineAvailable()) { this.toast('Online play opens once Gravity Sumo is published on IU Arena. Try PRACTICE!'); return; }
    if (action === 'host') { this.game.host(settings.fighter); this.show('lobby'); this.renderLobbyWaiting('Opening room…'); }
    else if (action === 'join') { this.show('join'); setTimeout(() => $(this.root, '.code-input').focus(), 60); }
    else if (action === 'search') { this.show('search'); this.runSearch(); }
    else if (action === 'practice') { this.game.practice(settings.fighter); this.show('lobby'); }
    else if (action === 'replays') this.openReplays();
    else if (action === 'help') this.openModal('help');
    else if (action === 'settings') this.openSettings();
    this.requestImmersive(action);
  }
  requestImmersive() {
    if (!isTouchDevice()) return;
    const el = document.documentElement;
    // only where the page may go fullscreen (not inside a frame that forbids it, e.g. an embedded player)
    if (!document.fullscreenElement && document.fullscreenEnabled && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    if ('wakeLock' in navigator && !this.wake) navigator.wakeLock.request('screen').then((w) => { this.wake = w; w.addEventListener('release', () => { this.wake = null; }); }).catch(() => {});
  }
  leaveToTitle() { this.sfx('back'); this.game.leave(); this.show('title'); }

  // Join, Search and Replays: a click outside the box goes back to the title. Never in the lobby
  // (Host game / Practice), where a stray click would close the room.
  bindOutside() {
    for (const S of this.root.querySelectorAll('.scr-join')) {
      let down = false; // the press must start outside too: selecting text and letting go outside doesn't count
      S.addEventListener('pointerdown', (e) => { down = e.target === S; });
      S.addEventListener('click', (e) => { if (down && e.target === S && !this.watching) this.leaveToTitle(); down = false; });
    }
  }

  // ------------------------------------------------------------------ title
  bindTitle() {
    const t = $(this.root, '[data-scr="title"]');
    t.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) this.go(b.dataset.act); });
    const nameBtn = $(t, '.name-chip');
    nameBtn.addEventListener('click', () => this.editName());
  }
  refreshName() { for (const el of this.root.querySelectorAll('.my-name')) el.textContent = settings.name; }
  editName() {
    const m = $(this.root, '.modal-name'); const inp = $(m, 'input');
    inp.value = settings.name; this.openModal('name'); setTimeout(() => { inp.focus(); inp.select(); }, 50);
  }

  // ------------------------------------------------------------------ join
  bindJoin() {
    const j = $(this.root, '[data-scr="join"]');
    const inp = $(j, '.code-input'), boxes = j.querySelectorAll('.code-box');
    const paint = () => { const v = normalizeCode(inp.value); inp.value = v; boxes.forEach((b, i) => { b.textContent = v[i] || ''; b.classList.toggle('filled', !!v[i]); b.classList.toggle('cur', i === v.length); }); $(j, '.btn-join').disabled = v.length !== CODE_LEN; };
    inp.addEventListener('input', () => { paint(); this.sfx('key'); if (inp.value.length === CODE_LEN) setTimeout(() => this.doJoin(), 150); });
    inp.addEventListener('paste', (e) => {
      const txt = e.clipboardData?.getData('text');
      if (txt == null) return;
      e.preventDefault();
      inp.value = normalizeCode(txt).slice(0, CODE_LEN);
      inp.dispatchEvent(new Event('input'));
    });
    $(j, '.code-boxes').addEventListener('click', () => inp.focus());
    inp.addEventListener('keydown', (e) => { if (e.code === 'Enter') this.doJoin(); });
    $(j, '.btn-join').addEventListener('click', () => this.doJoin());
    $(j, '.btn-back').addEventListener('click', () => this.leaveToTitle());
    this.paintCode = paint;
  }
  prefillJoin(code) { this.show('join'); const inp = $(this.root, '.code-input'); inp.value = normalizeCode(code); this.paintCode(); }
  doJoin() {
    const j = $(this.root, '[data-scr="join"]'); const code = normalizeCode($(j, '.code-input').value);
    if (code.length !== CODE_LEN || this.joining) return;
    this.joining = true; this.game.audio?.unlock();
    $(j, '.join-status').textContent = 'Connecting…'; $(j, '.join-status').className = 'join-status busy';
    this.game.join(code, settings.fighter);
  }

  // ------------------------------------------------------------------ saved replays: watch, vote, best on top
  bindReplays() {
    const g = this.game, S = $(this.root, '[data-scr="replays"]');
    // SAVE REPLAY floats over the match (its own layer: it must stay tappable above the touch stick)
    const b = this.saveBtn = document.createElement('button'); b.className = 'btn primary save-rep'; b.innerHTML = `${ICONS.film}<span>SAVE REPLAY</span>`;
    document.body.appendChild(b);
    const save = () => { this.game.audio?.unlock(); this.sfx('click'); g.saveReplay(); this.paintSave(); };
    b.addEventListener('click', () => { b.blur(); save(); }); this.saveReplay = save;
    g.on('replaySaved', (ok) => { this.paintSave(); this.sfx(ok ? 'ready' : 'error'); this.toast(ok ? '🎬 Replay saved! Find it under REPLAYS on the title screen' : 'This replay could not be saved'); });
    g.on('replayPeers', (n) => { $(S, '.rp-live').textContent = n < 0 ? 'Reconnecting…' : n ? `🟢 ${n} other player${n > 1 ? 's' : ''} here now, swapping replays` : 'Nobody else is here right now. New replays show up when someone opens this screen.'; });
    g.replays.on(() => { if (this.screen === 'replays') this.paintReplays(); });
    S.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.classList.contains('btn-back')) { if (this.watching) this.stopWatching(); else this.leaveToTitle(); return; }
      const [a, id] = [t.dataset.rp, t.dataset.id || this.watching];
      if (a === 'play') { this.sfx('click'); this.watch(id); }
      else if (a === 'vote') { this.sfx(g.replays.voted(id) ? 'back' : 'ready'); g.replays.vote(id); }
      else if (a === 'stop') this.stopWatching();
      else if (a === 'del') { this.sfx('click'); if (this.delAsk === id) { this.delAsk = null; g.replays.remove(id); } else { this.delAsk = id; this.paintReplays(); clearTimeout(this.delT); this.delT = setTimeout(() => { this.delAsk = null; if (this.screen === 'replays') this.paintReplays(); }, 3000); } }
    });
    g.on('replayTick', (r) => { const i = $(S, '.rp-time i'); i.style.transform = `scaleX(${(r.t / r.len).toFixed(3)})`; $(S, '.rp-badge').classList.toggle('slow', r.speed < 1); });
  }
  paintSave() {
    const g = this.game, saved = !!g.rec.last?.saved, busy = g.wantSave, txt = saved ? 'SAVED ✓' : busy ? 'SAVING…' : 'SAVE REPLAY';
    for (const b of [this.saveBtn, this.root.querySelector('[data-r="save"]')]) if (b) { b.disabled = saved || busy; $(b, 'span').textContent = txt; }
  }
  openReplays() { this.delAsk = null; this.game.replays.refresh(); this.show('replays'); this.paintReplays(); $(this.root, '.clips').scrollTop = 0; $(this.root, '.rp-live').textContent = ''; this.game.openReplayRoom(); }
  voteBtn(c) { const R = this.game.replays, on = R.voted(c.id), n = R.count(c.id); return `<button class="rp-vote${on ? ' on' : ''}" data-rp="vote" data-id="${c.id}" aria-pressed="${on}" aria-label="Vote for this replay">${ICONS.up}<b>${n}</b><small>${n === 1 ? 'vote' : 'votes'}</small></button>`; }
  paintReplays() {
    const S = $(this.root, '[data-scr="replays"]'), R = this.game.replays, list = R.list(), box = $(S, '.clips');
    if (this.watching) { const c = R.clips.get(this.watching); if (c) $(S, '.rp-v').innerHTML = this.voteBtn(c); }
    box.innerHTML = list.map((c, i) => {
      const w = c.players.find((p) => p[0] === c.w) || c.players[0], f = fdef(w[1]), a = ARENAS[ARENA_INDEX[c.arena] ?? 0], n = R.count(c.id);
      return `<div class="game-row clip${i === 0 && n ? ' top' : ''}" style="--c:${cssHex(f.color)}">
        <div class="rp-rank">${i === 0 && n ? '👑' : i + 1}</div>
        <button class="gr-por rp-play" data-rp="play" data-id="${c.id}" aria-label="Watch">${portraitSlot(f.id)}<i>▶</i></button>
        <div class="gr-txt"><b>${esc(clipTitle(c))}</b><small>${esc(a.name)} · ${c.players.length} fighters · saved by ${R.mine(c) ? 'you' : esc(c.name)}</small></div>
        ${this.voteBtn(c)}<button class="icon-btn rp-del${this.delAsk === c.id ? ' ask' : ''}" data-rp="del" data-id="${c.id}" aria-label="Remove from this device">${this.delAsk === c.id ? '<span>Remove?</span>' : ICONS.trash}</button></div>`;
    }).join('');
    paintPortraits(box);
    $(S, '.rp-empty').hidden = list.length > 0;
  }
  watch(id) {
    if (!this.game.playReplay(id)) return;
    const c = this.game.replays.clips.get(id), S = $(this.root, '[data-scr="replays"]');
    this.watching = id; S.classList.add('watching');
    $(S, '.rp-title').textContent = clipTitle(c);
    $(S, '.rp-who').innerHTML = c.players.map(([slot, f, name]) => `<span style="--c:${slotCss(slot)}"><i></i>${esc(name)} <small>${fdef(f).name}</small></span>`).join('');
    this.paintReplays();
  }
  stopWatching() {
    this.sfx('back'); this.watching = null; $(this.root, '[data-scr="replays"]').classList.remove('watching');
    this.game.enterMenu(); this.show('replays'); this.paintReplays();
  }

  // ------------------------------------------------------------------ search for public games
  bindSearch() {
    const S = $(this.root, '[data-scr="search"]');
    $(S, '.btn-back').addEventListener('click', () => this.leaveToTitle());
    $(S, '.btn-refresh').addEventListener('click', () => { this.sfx('click'); this.runSearch(); });
    $(S, '.games').addEventListener('click', (e) => {
      const b = e.target.closest('[data-code]'); if (!b || b.disabled) return;
      this.sfx('click'); this.prefillJoin(b.dataset.code); this.doJoin();
    });
  }
  searchStatus(msg, cls = '') { const st = $(this.root, '.search-status'); st.textContent = msg; st.className = 'join-status search-status ' + cls; }
  runSearch() {
    const S = $(this.root, '[data-scr="search"]'), list = $(S, '.games'), btn = $(S, '.btn-refresh');
    if (this.searching) return;
    this.searching = true; btn.disabled = true; list.innerHTML = '';
    if (ARENA) { // IU rooms can't be listed: join the public pool, IU puts us in a lobby with space
      this.searchStatus('Looking for an open public game…', 'busy');
      this.joining = true; this.game.audio?.unlock(); this.game.joinPublic(settings.fighter);
      return;
    }
    this.searchStatus('Searching for public games…', 'busy');
    const n = (this.searchN = (this.searchN || 0) + 1);
    searchPublic().then((games) => {
      if (n !== this.searchN || this.screen !== 'search') return;
      games.sort((a, b) => (a.state === 'lobby') - (b.state === 'lobby') || a.players - b.players).reverse();
      list.innerHTML = games.map((g) => {
        const f = FIGHTERS.find((x) => x.id === g.fighter), a = ARENAS.find((x) => x.id === g.arena);
        const full = g.players >= g.max, playing = g.state === 'match', old = g.v !== undefined && g.v !== PROTO_V;
        const why = old ? 'UPDATE' : playing ? 'PLAYING' : full ? 'FULL' : 'JOIN';
        return `<div class="game-row" style="--c:${f ? cssHex(f.color) : '#fff'}">
          <div class="gr-por">${f ? portraitSlot(f.id) : '<i class="dot"></i>'}</div>
          <div class="gr-txt"><b>${esc(g.host)}'s game</b><small>${a ? a.name : g.arena === 'random' ? 'Random arena' : 'Arena'} · ${g.players}/${g.max} players · ${playing ? 'match running' : 'in lobby'}</small></div>
          <button class="btn primary gr-join" data-code="${g.code}" ${why === 'JOIN' ? '' : 'disabled'}><span>${why}</span></button></div>`;
      }).join('');
      paintPortraits(list);
      this.searchStatus(games.length ? `${games.length} public game${games.length > 1 ? 's' : ''} found` : 'No public games right now. Host one and tap Public, or search again.');
    }).catch((err) => { if (n === this.searchN) this.searchStatus(err?.message || 'Search failed. Try again.', 'err'); })
      .finally(() => { if (n === this.searchN) { this.searching = false; btn.disabled = false; } });
  }

  // ------------------------------------------------------------------ lobby
  bindLobby() {
    const L = $(this.root, '[data-scr="lobby"]');
    L.addEventListener('click', (e) => {
      const b = e.target.closest('[data-l]'); if (!b || b.disabled) return;
      const s = this.game.session; if (!s) return;
      const a = b.dataset.l, slot = +b.dataset.slot;
      this.sfx('click');
      if (a === 'prev' || a === 'next') this.cycleFighter(a === 'prev' ? -1 : 1);
      else if (a === 'leave') this.leaveToTitle();
      else if (a === 'start') { if (s.isHost && s.start()) this.sfx('start'); }
      else if (a === 'ready') { this.myReady = !this.myReady; s.setReady(this.myReady); this.sfx(this.myReady ? 'ready' : 'unready'); }
      else if (a === 'addbot') s.addBot(slot);
      else if (a === 'botlvl') s.cycleBot(slot);
      else if (a === 'botf') s.cycleBotFighter(slot, 1);
      else if (a === 'kick') s.kick(slot);
      else if (a === 'arena') { this.sfx('arena'); s.setRandomArena(false); s.setArena(b.dataset.id); }
      else if (a === 'random') s.setRandomArena(!s.lobby.randomArena);
      else if (a === 'rounds') { s.setRounds(+b.dataset.n); settings.rounds = +b.dataset.n; saveSettings(); }
      else if (a === 'share') this.share();
      else if (a === 'public') { if (!s.setPublic(!s.lobby.public)) this.toast(ARENA ? 'Make the game public before anyone joins. Leave and host again to change it.' : 'Could not change that right now.'); else this.toast(s.lobby.public ? (ARENA ? 'Public: anyone who taps SEARCH FOR GAMES can join' : 'Public: your game shows up in Search for games') : 'Private: only people with the code can join'); }
      else if (a === 'help') this.openModal('help');
    });
    // swipe on the 3D area to change fighter (phones)
    let sx = null;
    const area = $(L, '.sel-swipe');
    area.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    area.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 40) this.cycleFighter(e.clientX < sx ? 1 : -1); sx = null; });
    addEventListener('keydown', (e) => {
      if (this.screen !== 'lobby' || this.modalOpen || document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.cycleFighter(-1);
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.cycleFighter(1);
      if (e.code === 'Enter' || e.code === 'Space') { const s = this.game.session; if (!s) return; if (s.isHost) { if (s.start()) this.sfx('start'); } else { this.myReady = !this.myReady; s.setReady(this.myReady); } e.preventDefault(); }
    });
  }

  cycleFighter(dir) {
    const s = this.game.session; if (!s || !this.lobby) return;
    const me = this.lobby.slots[s.localSlot]; if (!me) return;
    const i = FIGHTERS.findIndex((f) => f.id === me.fighter);
    const f = FIGHTERS[(i + dir + FIGHTERS.length) % FIGHTERS.length].id;
    settings.fighter = f; saveSettings();
    if (s.isHost) s.setFighter(f); else { s.setFighter(f); me.fighter = f; this.renderLobby(this.lobby); }
    this.sfx('swoosh');
    setTimeout(() => this.game.popSelect(), 30);
  }

  renderLobbyWaiting(msg) {
    const L = $(this.root, '[data-scr="lobby"]');
    $(L, '.room').innerHTML = `<div class="room-label">ROOM CODE</div><div class="room-code wait">····</div><div class="room-hint">${esc(msg)}</div>`;
  }

  renderLobby(l) {
    const s0 = this.game.session, people = l.slots.filter((p) => p && p.kind !== 'empty').length;
    if (s0 && this.lobbyOf === s0 && people !== this.lobbyN) this.sfx(people > this.lobbyN ? 'enter' : 'exit'); // somebody (or a bot) came or went
    this.lobbyOf = s0; this.lobbyN = people;
    this.lobby = l;
    const s = this.game.session; if (!s) return;
    const L = $(this.root, '[data-scr="lobby"]');
    const host = s.isHost, offline = host && s.offline;
    L.classList.toggle('is-host', host); L.classList.toggle('is-offline', !!offline);
    // room header
    if (offline) $(L, '.room').innerHTML = `<div class="room-label">PRACTICE</div><div class="room-title">YOU VS BOTS</div><div class="room-hint">Add or remove bots below · pick their difficulty</div>`;
    else if (!l.code && !l.live) this.renderLobbyWaiting(l.public ? 'Opening a public game…' : 'Opening room…');
    else if (ARENA && l.public) $(L, '.room').innerHTML = `<div class="room-label">PUBLIC GAME</div><div class="room-title">OPEN TO EVERYONE</div>
      <div class="room-hint">${host ? 'Players who tap <b>SEARCH FOR GAMES</b> on IU Arena join this lobby' : 'Connected to a public game — pick your fighter and ready up'}</div>
      ${host ? pubChip(l) : ''}`;
    else $(L, '.room').innerHTML = `<div class="room-label">ROOM CODE</div><div class="room-code${ARENA ? ' long' : ''}">${[...l.code].map((c, i) => `<span${ARENA && i % 4 === 3 && i < l.code.length - 1 ? ' class="gap"' : ''}>${c}</span>`).join('')}</div>
      <div class="room-hint">${host ? (ARENA ? 'Friends open Gravity Sumo on IU Arena, tap <b>JOIN</b> and enter this code' : 'Friends on the same Wi-Fi open Gravity Sumo, tap <b>JOIN</b> and enter this code') : 'Connected to room — pick your fighter and ready up'}</div>
      ${host ? `<div class="room-chips"><button class="chip" data-l="share">${ICONS.share}<span>${ARENA ? 'Copy room code' : 'Copy invite link'}</span></button>${pubChip(l)}</div>` : (l.public ? '<div class="room-hint">🌐 Public game</div>' : '')}`;
    // players
    const cards = l.slots.map((p, i) => {
      const c = slotCss(i), me = i === s.localSlot;
      if (p.kind === 'empty') {
        return `<div class="pcard empty" style="--c:${c}"><div class="pc-num">P${i + 1}</div>
          ${host ? `<button class="pc-add" data-l="addbot" data-slot="${i}">${ICONS.bot}<span>ADD BOT</span></button>` : '<div class="pc-wait">waiting for player<i>.</i><i>.</i><i>.</i></div>'}</div>`;
      }
      const f = fdef(p.fighter);
      const badge = p.kind === 'bot' ? `<button class="pc-lvl lvl-${p.bot}" ${host ? `data-l="botlvl" data-slot="${i}"` : 'disabled'}>${p.bot.toUpperCase()}</button>` : (p.dropped ? '<span class="pc-state off">OFFLINE</span>' : (p.ready || p.cid === 'host' ? '<span class="pc-state rdy">READY</span>' : '<span class="pc-state">PICKING…</span>'));
      return `<div class="pcard ${me ? 'me' : ''} ${p.kind}" style="--c:${c};--f:${cssHex(f.color)}">
        <div class="pc-num">P${i + 1}</div>
        <div class="pc-por" ${host && p.kind === 'bot' ? `data-l="botf" data-slot="${i}" title="Change bot fighter"` : ''}>${portraitSlot(f.id)}</div>
        <div class="pc-info"><div class="pc-name">${esc(p.kind === 'bot' ? 'BOT' : p.name)}${me ? '<em>YOU</em>' : ''}${p.cid === 'host' && !offline ? '<em class="h">HOST</em>' : ''}</div><div class="pc-f">${f.name}</div></div>
        ${badge}
        ${host && i !== 0 ? `<button class="pc-x" data-l="kick" data-slot="${i}" aria-label="Remove">${ICONS.x}</button>` : ''}
      </div>`;
    }).join('');
    $(L, '.players').innerHTML = cards; paintPortraits($(L, '.players'));
    // arena + rounds (host edits, clients view)
    $(L, '.arenas').innerHTML = ARENAS.map((a) => `<button class="arena ${!l.randomArena && l.arena === a.id ? 'sel' : ''}" data-l="arena" data-id="${a.id}" ${host ? '' : 'disabled'} style="--a:${cssHex(a.theme.edge)};--b:${cssHex(a.theme.nebulaB)}"><b>${a.name}</b><small>${a.desc}</small></button>`).join('') +
      `<button class="arena rnd ${l.randomArena ? 'sel' : ''}" data-l="random" ${host ? '' : 'disabled'}><b>RANDOM</b><small>Surprise me</small></button>`;
    $(L, '.rounds').innerHTML = [3, 5, 7].map((n) => `<button class="seg ${l.rounds === n ? 'sel' : ''}" data-l="rounds" data-n="${n}" ${host ? '' : 'disabled'}>${n}</button>`).join('');
    // fighter info
    const me = l.slots[s.localSlot];
    if (me) this.renderFighterInfo(me.fighter);
    // CTA
    const cta = $(L, '.cta');
    if (host) {
      const filled = l.slots.filter((x) => x.kind !== 'empty').length;
      const ok = s.canStart();
      const why = filled < 2 ? (offline ? 'Add at least one bot' : 'Waiting for players — or add a bot') : ok ? '' : 'Waiting for everyone to ready up';
      cta.innerHTML = `<button class="btn big primary" data-l="start" ${ok ? '' : 'disabled'}><span>START MATCH</span></button><div class="cta-why">${why}</div>`;
    } else {
      const ready = !!me?.ready; this.myReady = ready;
      cta.innerHTML = `<button class="btn big ${ready ? 'ready' : 'primary'}" data-l="ready"><span>${ready ? '✓ READY' : 'READY UP'}</span></button><div class="cta-why">${ready ? 'Waiting for the host to start…' : 'Tap when you\'ve picked your fighter'}</div>`;
    }
  }

  renderFighterInfo(id) {
    const f = fdef(id), L = $(this.root, '[data-scr="lobby"]');
    $(L, '.finfo').style.setProperty('--f', cssHex(f.color));
    $(L, '.finfo').innerHTML = `
      <div class="fi-top"><button class="arrow" data-l="prev" aria-label="Previous fighter">${ICONS.chevL}</button>
        <div class="fi-name"><div class="fi-title">${f.title}</div><h2>${f.name}</h2></div>
        <button class="arrow" data-l="next" aria-label="Next fighter">${ICONS.chevR}</button></div>
      <div class="fi-dots">${FIGHTERS.map((x) => `<i class="${x.id === id ? 'on' : ''}"></i>`).join('')}</div>
      <p class="fi-blurb">${f.blurb}</p>
      <div class="fi-passive"><div class="fi-ab"><small>SIGNATURE ABILITY</small><em>${f.abilityCd}s</em></div><b>★ ${f.ability}</b><span>${f.abilityText}</span></div>
      <div class="fi-same">Same weight, speed &amp; power as everyone — <b>skill + ability</b> wins.</div>`;
  }

  async share() {
    const code = this.lobby?.code; if (!code) return;
    // in IU Arena friends join with the code itself (there is no shareable page link)
    const url = ARENA ? code : `${await inviteOrigin()}${location.pathname}?join=${code}`;
    let ok = false;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(url); ok = true; } } catch { /* fall back below */ }
    if (!ok) { // plain http on the home network (e.g. http://192.168.x.x) has no clipboard API: use a hidden textarea
      const ta = document.createElement('textarea'); ta.value = url; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, url.length);
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    const btn = this.root.querySelector('[data-l="share"] span');
    const local = /\/\/(localhost|127\.|\[::1\])/.test(url);
    if (ok && local) this.toast('Copied, but this localhost link only works on this computer. Start the game with play-lan.bat to get a Wi-Fi link.');
    else if (ok) this.toast(ARENA ? 'Room code copied!' : 'Invite link copied!');
    this.sfx(ok ? 'copy' : 'error');
    if (ok) { if (btn) { btn.textContent = 'Copied ✓'; clearTimeout(this.copyT); this.copyT = setTimeout(() => { btn.textContent = ARENA ? 'Copy room code' : 'Copy invite link'; }, 1800); } }
    else this.toast(ARENA ? `Tell your friends this code: ${code}` : `Couldn't copy — share this: ${url}`);
  }

  // ------------------------------------------------------------------ HUD
  bindHud() {
    const H = $(this.root, '[data-scr="hud"]');
    $(H, '.btn-pause').addEventListener('click', () => this.openPause());
    $(H, '.results').addEventListener('click', (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      const s = this.game.session; this.sfx('click');
      if (b.dataset.r === 'save') { this.saveReplay(); return; }
      if (b.dataset.r === 'rematch' && s?.isHost) { s.backToLobby(); setTimeout(() => s.start(), 50); }
      else if (b.dataset.r === 'lobby' && s?.isHost) s.backToLobby();
      else if (b.dataset.r === 'leave') this.leaveToTitle();
    });
  }

  buildHud(cfg, localSlot) {
    const H = $(this.root, '[data-scr="hud"]');
    this.cfg = cfg; this.localSlot = localSlot;
    $(H, '.chips').innerHTML = cfg.players.map((p) => {
      const f = fdef(p.fighter);
      return `<div class="chip-p ${p.slot === localSlot ? 'me' : ''}" data-slot="${p.slot}" style="--c:${slotCss(p.slot)};--f:${cssHex(f.color)}">
        <div class="cp-por">${portraitSlot(f.id)}</div>
        <div class="cp-body"><div class="cp-name">${esc(p.slot === localSlot ? 'YOU' : p.name)}</div>
        <div class="cp-pips">${Array.from({ length: cfg.roundsToWin }, () => '<i></i>').join('')}</div></div></div>`;
    }).join('');
    paintPortraits($(H, '.chips'));
    $(H, '.results').classList.remove('on'); $(H, '.banner').className = 'banner';
    this.koFeed.innerHTML = '';
    this.clearTags();
    for (const p of cfg.players) {
      const el = document.createElement('div'); el.className = 'tag' + (p.slot === localSlot ? ' me' : '');
      el.style.setProperty('--c', slotCss(p.slot));
      el.innerHTML = p.slot === localSlot ? '<b>YOU</b><i></i>' : `<b>${esc(p.name)}</b>`;
      $(H, '.tags').appendChild(el); this.tags.set(p.slot, el);
    }
    this.lastScores = {};
    this.lastSecond = -1;
    this.buildAbilities(cfg, localSlot);
  }

  // bottom-right ability card: key, name, what it does, live cooldown
  buildAbilities(cfg, localSlot) {
    const A = $(this.root, '[data-scr="hud"] .abil');
    const me = cfg.players.find((p) => p.slot === localSlot);
    if (!me) { A.innerHTML = ''; return; }
    const f = fdef(me.fighter);
    A.style.setProperty('--f', cssHex(f.color));
    A.innerHTML = `
      <div class="ab" data-ab="pulse"><kbd data-k="pulse"></kbd><div class="ab-t"><b>PULSE</b><small>tap push · hold to pull</small></div><div class="ab-cd"><i></i><span></span></div></div>
      <div class="ab" data-ab="dash"><kbd data-k="dash"></kbd><div class="ab-t"><b>DASH</b><small>speed burst · ram</small></div><div class="ab-cd"><i></i><span></span></div></div>
      <div class="ab ab-sig" data-ab="abil"><kbd data-k="abil"></kbd><div class="ab-t"><b>★ ${esc(f.ability)}</b><small>${esc(f.abilityText)}</small></div><div class="ab-cd"><i></i><span></span></div></div>
      <div class="ab ab-aim ${this.game.input.aimMode ? 'on' : ''}" data-ab="aim"><kbd data-k="aim"></kbd><div class="ab-t"><b>AIM</b><small class="aim-how"></small></div><div class="ab-cd"><span>${this.game.input.aimMode ? 'ON' : 'OFF'}</span></div></div>
      <div class="ab ab-emo"><kbd data-k="emote"></kbd><div class="ab-t"><b>DANCE</b><small>Disco · Floss · Spin · Stomp</small></div></div>
      <div class="ab ab-pu" data-ab="pu"><kbd class="pu">⚡</kbd><div class="ab-t"><b></b><small></small></div><div class="ab-cd"><i></i><span></span></div></div>`;
    this.abState = {};
    // first match of the session: point out the signature move once the fight starts
    if (!this.abilHinted) {
      this.abilHinted = true;
      const key = isTouchDevice() ? 'tap ★' : this.game.input.device === 'pad' ? 'press X / Y' : 'press E';
      setTimeout(() => { if (document.body.dataset.screen === 'hud') this.toast(`★ ${f.ability} — ${key}`, cssHex(f.color)); }, 4600);
    }
  }

  // pressing an ability that's still recharging: a tiny popup over your fighter (fades in ~0.5 s) + a soft sound
  cooldownPresses(v, me, cam, w, h) {
    const inp = this.game.input;
    const now = { pulse: inp.pulsePresses || 0, dash: inp.dashCount, abil: inp.abilCount };
    const prev = this.cdSeen, cd = this.cdPrev; // cooldowns as they were when the key went down (last frame)
    this.cdSeen = now; this.cdPrev = { pulse: me.pulseCd || 0, dash: me.dashCd || 0, abil: (me.abilT || 0) > 0 ? -1 : (me.abilCd || 0) };
    if (!prev || !cd || v.phase !== 'play' || me.state !== 'alive') return;
    for (const k of ['abil', 'dash', 'pulse']) {
      if (now[k] === prev[k] || cd[k] <= 0.05) continue;
      const name = k === 'abil' ? '★ ' + (me.abilName || 'ABILITY') : k.toUpperCase();
      this.cdPop(`${name} <em>${cd[k].toFixed(1)}s</em>`, me, cam, w, h);
      this.sfx('cooldown');
      const row = $(this.root, `[data-scr="hud"] .abil [data-ab="${k}"]`);
      if (row) { row.classList.remove('denied'); void row.offsetWidth; row.classList.add('denied'); }
      break; // one popup per frame is plenty
    }
  }

  setQualityHint() { const el = this.root.querySelector('.q-hint'); if (el) el.textContent = (QUALITY_INFO[settings.quality] || '').replace(/^[^:]+: /, ''); }

  // a quick double knock when you get dangerously close to the rim (once per visit)
  edgeWarning(v, me) {
    const def = this.game.view.arenaDef; if (!def || v.phase !== 'play' || me.state !== 'alive' || !v.arena) { this.nearEdge = false; return; }
    const d = edgeDistance(def, v.arena, me.x, me.z);
    if (d < 0.55 && !this.nearEdge) { this.nearEdge = true; this.sfx('edge'); } else if (d > 1.5) this.nearEdge = false;
  }
  cdPop(html, me, cam, w, h) {
    this.cdEl?.remove();
    _v.set(me.x, (me.y || 0) + 1.7, me.z).project(cam);
    const el = document.createElement('div'); el.className = 'cdpop';
    el.style.transform = `translate(${((_v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - _v.y) / 2 * h).toFixed(1)}px)`;
    el.innerHTML = `<span><i>⏱</i>${html}</span>`;
    $(this.root, '[data-scr="hud"] .tags').appendChild(el); this.cdEl = el;
    setTimeout(() => el.remove(), 1040); // visible ~1 s, then gone
  }

  updateAbilities(me) {
    const A = this.hq(this.root, '[data-scr="hud"] .abil'); if (!A.firstElementChild) return;
    const st = this.abState || (this.abState = {});
    const pad = this.game.input.device === 'pad';
    const K = settings.keys, one = (a) => keyLabel(K[a][0] || K[a][1]);
    const keys = pad ? { pulse: 'A', dash: 'B', abil: 'X / Y', aim: one('aim'), emote: emoteLabel(K) } : { pulse: one('pulse'), dash: one('dash'), abil: one('abil'), aim: one('aim'), emote: emoteLabel(K) };
    const set = (el, prop, val) => { if (el && el[prop] !== val) el[prop] = val; };
    for (const k of ['pulse', 'dash', 'abil', 'aim', 'emote']) set(A.querySelector(`kbd[data-k="${k}"]`), 'textContent', keys[k]);
    set(A.querySelector('.aim-how'), 'textContent', settings.aimStyle === 'hold' ? 'face the mouse · hold' : 'face the mouse · tap to toggle');
    const row = (name, cd, max, extra) => {
      const r = A.querySelector(`[data-ab="${name}"]`);
      const ready = cd <= 0.001;
      const frac = max > 0 ? Math.max(0, Math.min(1, 1 - cd / max)) : 1;
      r.style.setProperty('--p', frac.toFixed(3));
      if (name === 'abil') { if (ready && !extra && this.abilWait && me.state === 'alive') this.sfx('recharged'); this.abilWait = !ready; }
      r.classList.toggle('ready', ready && !extra);
      set(r.querySelector('.ab-cd span'), 'textContent', extra || (ready ? 'READY' : cd.toFixed(1) + 's'));
    };
    row('pulse', me.pulseCd || 0, me.pulseMax || 1, me.charging ? `${Math.round((me.charge || 0) * 100)}%` : me.over ? '2× NEXT' : '');
    row('dash', me.dashCd || 0, me.dashMax || 1, me.blink ? 'BLINK' : '');
    row('abil', me.abilCd || 0, me.abilMax || 8, (me.abilT || 0) > 0 ? 'ACTIVE' : '');
    A.querySelector('[data-ab="abil"]').classList.toggle('active', (me.abilT || 0) > 0);
    // active power-up
    const pu = me.heavyT > 0 ? ['HEAVY', 'hard to push', me.heavyT, 6] : me.shield ? ['SHIELD', 'blocks the next hit', 0, 0] : me.over ? ['OVERCHARGE', 'next pulse 2× strength', 0, 0] : me.blink ? ['BLINK', 'next dash teleports', 0, 0] : null;
    const pr = A.querySelector('[data-ab="pu"]');
    pr.classList.toggle('on', !!pu);
    if (pu) {
      set(pr.querySelector('b'), 'textContent', pu[0]); set(pr.querySelector('small'), 'textContent', pu[1]);
      pr.style.setProperty('--p', pu[3] ? (pu[2] / pu[3]).toFixed(3) : '1');
      set(pr.querySelector('.ab-cd span'), 'textContent', pu[3] ? pu[2].toFixed(1) + 's' : 'ACTIVE');
    }
    A.classList.toggle('dead', me.state !== 'alive');
  }
  clearTags() { for (const el of this.tags.values()) el.remove(); this.tags.clear(); }

  // cached HUD element lookup (re-queried if the HUD gets rebuilt)
  hq(H, sel) { const m = this._hq || (this._hq = new Map()); let e = m.get(sel); if (!e || !e.isConnected) { e = $(H, sel); m.set(sel, e); } return e; }

  hud(v) {
    const H = this._hudEl?.isConnected ? this._hudEl : (this._hudEl = $(this.root, '[data-scr="hud"]'));
    // timer / round (text is only written when it changes: rewriting it every frame forces a layout pass)
    const tl = this.hq(H, '.timer');
    if (v.phase === 'play' || v.phase === 'roundEnd') {
      const left = Math.max(0, SUDDEN_DEATH - v.roundT);
      const txt = v.sd ? 'SUDDEN DEATH' : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      if (tl.textContent !== txt) tl.textContent = txt;
      tl.classList.toggle('sd', !!v.sd); tl.classList.toggle('low', !v.sd && left < 10);
      const sec = Math.ceil(left); if (!v.sd && sec <= 5 && sec !== this.lastSecond && v.phase === 'play') { this.lastSecond = sec; if (sec > 0) this.sfx('hurry'); }
    } else if (v.phase === 'intro') { const txt = `${Math.floor(SUDDEN_DEATH / 60)}:${String(SUDDEN_DEATH % 60).padStart(2, '0')}`; if (tl.textContent !== txt) tl.textContent = txt; tl.classList.remove('sd', 'low'); }
    const rl = this.hq(H, '.round'), rtxt = `ROUND ${v.round}`; if (rl.textContent !== rtxt) rl.textContent = rtxt;
    H.classList.toggle('ended', v.phase === 'matchEnd');
    // chips
    for (const p of v.players) {
      const chip = this.hq(H, `.chip-p[data-slot="${p.slot}"]`); if (!chip) continue;
      chip.classList.toggle('ko', p.state !== 'alive' && v.phase !== 'intro');
      const sc = v.scores[p.slot] || 0;
      if (this.lastScores[p.slot] !== sc) {
        chip.querySelectorAll('.cp-pips i').forEach((pip, i) => { const was = pip.classList.contains('on'); pip.classList.toggle('on', i < sc); if (!was && i < sc) pip.classList.add('pop'); });
        this.lastScores[p.slot] = sc;
      }
    }
    // name tags follow fighters
    const cam = this.game.renderer.camera, w = this.game.renderer.w, h = this.game.renderer.h;
    for (const p of v.players) {
      const el = this.tags.get(p.slot); if (!el) continue;
      const vis = p.state === 'alive' && v.phase !== 'matchEnd';
      el.classList.toggle('hide', !vis);
      if (!vis) continue;
      _v.set(p.x, (p.y || 0) + 2.35, p.z).project(cam);
      el.style.transform = `translate(${((_v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - _v.y) / 2 * h).toFixed(1)}px)`;
    }
    const me = v.players.find((p) => p.slot === this.localSlot);
    if (me) {
      const f = this.game.view.fighters.get(me.slot);
      if (f) { me.pulseMax = f.stats.pulseCooldown; me.dashMax = f.stats.dashCooldown; me.abilMax = f.def.abilityCd; me.abilName = f.def.ability; }
      this.touch.update(me);
      if (!isTouchDevice()) this.updateAbilities(me);
      this.cooldownPresses(v, me, cam, w, h);
      this.edgeWarning(v, me);
    }
    this.lastHud = v;
    // client stall warning
    const s = this.game.session;
    const stalled = s && !s.isHost && s.sync?.latest && (performance.now() - (s.lastHeard || 0) > 900);
    this.hq(H, '.stall').classList.toggle('on', !!stalled);
  }

  // big centre messages
  banner(html, cls = '', dur = 1200) {
    const b = $(this.root, '.banner');
    b.className = 'banner'; void b.offsetWidth;
    b.innerHTML = html; b.className = 'banner on ' + cls;
    clearTimeout(this.bannerT); if (dur) this.bannerT = setTimeout(() => b.classList.remove('on'), dur);
  }

  nameOf(slot) {
    if (slot === this.localSlot) return 'YOU';
    return this.cfg?.players.find((p) => p.slot === slot)?.name || `P${slot + 1}`;
  }

  onGameEvent(type, e) {
    if (this.screen !== 'hud') return;
    switch (type) {
      case 'count': this.banner(`<div class="count">${e.n}</div>`, 'c', 800); break;
      case 'go': this.banner('<div class="go">SUMO!</div>', 'g', 900); this.saveBtn.classList.remove('on'); break;
      case 'suddenDeath': this.banner('<div class="sd-b">SUDDEN DEATH</div><div class="sub">the arena is collapsing!</div>', 'sdb', 1800); break;
      case 'bridgeBreak': this.toast('The bridge collapsed!', '#ffb347'); break;
      case 'ko': {
        const victim = this.nameOf(e.s), by = e.by >= 0 ? this.nameOf(e.by) : null;
        const row = document.createElement('div'); row.className = 'ko-row';
        row.innerHTML = by ? `<b style="color:${slotCss(e.by)}">${esc(by)}</b><i>✦</i><b style="color:${slotCss(e.s)}">${esc(victim)}</b>` : `<b style="color:${slotCss(e.s)}">${esc(victim)}</b><span>fell into the void</span>`;
        this.koFeed.prepend(row); setTimeout(() => row.classList.add('out'), 3500); setTimeout(() => row.remove(), 4000);
        while (this.koFeed.children.length > 4) this.koFeed.lastChild.remove();
        if (e.s === this.localSlot) this.banner('<div class="ko-me">KNOCKED OUT</div>', 'kom', 1400);
        else if (e.by === this.localSlot) { this.banner('<div class="ko-you">K.O.!</div>', 'koy', 900); this.game.audio?.koHit(this.myKos = (this.myKos || 0) + 1); }
        break;
      }
      case 'pickup': if (e.s === this.localSlot) { const [n, d, c] = PU_INFO[e.pu]; this.toast(`${n} — ${d}`, c); } break;
      case 'toast': this.toast(e.text, slotCss(e.s)); break;
      case 'roundEnd': {
        const w = e.w; if (this.game.canSave) { this.paintSave(); this.saveBtn.classList.add('on'); }
        const champ = e.champ;
        if (w < 0) this.banner('<div class="re">DRAW!</div><div class="sub">nobody survived</div>', 're', 3000);
        else this.banner(`<div class="re" style="--c:${slotCss(w)}">${w === this.localSlot ? (champ ? 'YOU WIN THE MATCH!' : 'YOU WIN THE ROUND!') : esc(this.nameOf(w)) + (champ ? ' WINS THE MATCH' : ' WINS THE ROUND')}</div>${champ ? '<div class="sub">CHAMPION OF THE ARENA</div>' : ''}`, 're', 3000);
        break;
      }
      case 'matchEnd': this.saveBtn.classList.remove('on'); this.showResults(e.w); break;
      case 'roundStart': this.lastSecond = -1; this.myKos = 0; break;
    }
  }

  showResults(winner) {
    const H = $(this.root, '[data-scr="hud"]'), R = $(H, '.results');
    const s = this.game.session, w = s?.world;
    const cfgP = this.cfg.players.find((p) => p.slot === winner);
    const f = fdef(cfgP?.fighter);
    const stats = this.cfg.players.map((p) => {
      const wp = w?.players.find((x) => x.slot === p.slot);
      const sc = this.lastHud?.scores?.[p.slot] ?? 0;
      return { p, sc, kos: wp?.kos, falls: wp?.falls };
    }).sort((a, b) => b.sc - a.sc);
    const me = winner === this.localSlot;
    R.innerHTML = `
      <div class="res-card" style="--c:${slotCss(winner)};--f:${cssHex(f.color)}">
        <div class="res-label">${me ? 'VICTORY' : 'WINNER'}</div>
        <div class="res-por">${portraitSlot(f.id)}</div>
        <h1>${esc(me ? 'YOU' : cfgP?.name || '')}</h1>
        <div class="res-f">${f.name} · ${f.title}</div>
        <table class="res-table"><tr><th></th><th>ROUNDS</th>${w ? '<th>KOs</th><th>FALLS</th>' : ''}</tr>
          ${stats.map((x) => `<tr class="${x.p.slot === winner ? 'w' : ''}"><td style="color:${slotCss(x.p.slot)}">${esc(x.p.slot === this.localSlot ? 'YOU' : x.p.name)}</td><td>${x.sc}</td>${w ? `<td>${x.kos ?? 0}</td><td>${x.falls ?? 0}</td>` : ''}</tr>`).join('')}
        </table>
        <div class="res-btns">${s?.isHost ? '<button class="btn primary" data-r="rematch">REMATCH</button><button class="btn" data-r="lobby">LOBBY</button>' : '<div class="cta-why">Waiting for the host…</div>'}${this.game.rec.last ? `<button class="btn" data-r="save">${ICONS.film}<span>SAVE REPLAY</span></button>` : ''}<button class="btn ghost" data-r="leave">LEAVE</button></div>
      </div>`;
    paintPortraits(R); this.paintSave();
    setTimeout(() => R.classList.add('on'), 2800); // let the podium rise first
    this.game.audio?.victory(me);
  }

  // ------------------------------------------------------------------ modals
  bindModals() {
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('modal')) this.closeModals(); return; }
      const a = b.dataset.m; this.sfx('click');
      if (a === 'close') this.closeModals();
      else if (a === 'resume') this.closeModals();
      else if (a === 'quit') { this.closeModals(); this.leaveToTitle(); }
      else if (a === 'psettings') this.openSettings();
      else if (a === 'keyreset') { this.binding = null; settings.keys = defaultKeys(); saveSettings(); this.paintControls(); this.paintKeyHints(); this.toast('Controls reset to default'); }
      else if (a === 'phelp') this.openModal('help');
      else if (a === 'name-ok') this.saveName();
      else if (a === 'name-rnd') { $(this.root, '.modal-name input').value = randomName(); }
    });
    $(this.root, '.modal-name input').addEventListener('keydown', (e) => { if (e.code === 'Enter') this.saveName(); });
    const S = $(this.root, '.modal-settings');
    S.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bind]'); if (!b) return;
      const [act, i] = b.dataset.bind.split(':');
      this.binding = this.binding && this.binding.act === act && this.binding.i === +i ? null : { act, i: +i };
      this.sfx('click'); this.paintControls();
    });
    // while waiting for a key, swallow it before the game or the menus see it
    addEventListener('keydown', (e) => {
      if (!this.binding) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') { this.binding = null; this.paintControls(); return; }
      if (e.code === 'Backspace' || e.code === 'Delete') { this.bindKey(''); return; }
      this.bindKey(normCode(e.code)); this.sfx('tick');
    }, true);
    S.addEventListener('input', (e) => {
      const k = e.target.dataset.k; if (!k) return;
      settings[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? +e.target.value : e.target.value;
      if (k === 'quality') { const d = QUALITY_INFO[settings.quality]; this.setQualityHint(); if (d) this.toast(`Graphics: ${d}`); }
      if (k === 'rounds') settings.rounds = +settings.rounds;
      if (k === 'aimStyle') this.game.input.setAim(false);
      saveSettings(); this.game.applySettings();
      if (e.target.type === 'range') this.sfx('tick'); else if (e.target.type === 'checkbox') this.sfx(e.target.checked ? 'on' : 'off'); else this.sfx('click');
    });
  }
  saveName() {
    const v = $(this.root, '.modal-name input').value.replace(/[^\w \-!?.]/g, '').trim().slice(0, 12);
    if (NAMES_LOCKED && !isPresetName(v)) { this.closeModals(); return; }
    if (v) { settings.name = v; saveSettings(); this.refreshName(); this.game.session?.setName?.(v); if (this.game.session?.isHost) this.game.session.setMine({ name: v }); }
    this.closeModals();
  }
  openModal(name) {
    this.closeModals(true);
    $(this.root, `.modal-${name}`).classList.add('on'); this.modalOpen = name; this.sfx('open');
    if (name === 'pause' && this.game.session?.offline) this.game.session.paused = true;
    if (name === 'pause') this.game.audio?.muffle(true);
    if (name === 'help') this.paintKeyHints();
  }
  paintKeyHints() {
    const K = settings.keys;
    const move = [0, 1].map((i) => ['up', 'left', 'down', 'right'].map((a) => K[a][i])).filter((l) => l.some(Boolean))
      .map((l) => (l.join() === 'KeyW,KeyA,KeyS,KeyD' ? 'WASD' : l.join() === 'ArrowUp,ArrowLeft,ArrowDown,ArrowRight' ? 'arrows' : l.map(keyLabel).join(''))).join(' · ');
    for (const el of this.root.querySelectorAll('[data-kh]')) { const a = el.dataset.kh; el.textContent = a === 'move' ? move || '—' : keysLabel(K[a]); }
  }
  // Settings → Controls: one row per action with two key buttons
  paintControls() {
    const box = $(this.root, '.controls'); if (!box) return;
    for (const b of box.querySelectorAll('[data-bind]')) {
      const [act, i] = b.dataset.bind.split(':');
      const wait = this.binding && this.binding.act === act && this.binding.i === +i;
      b.textContent = wait ? 'press a key…' : keyLabel(settings.keys[act][+i]);
      b.classList.toggle('wait', !!wait); b.classList.toggle('empty', !wait && !settings.keys[act][+i]);
    }
  }
  bindKey(code) {
    const { act, i } = this.binding; this.binding = null;
    const K = {}; for (const [a] of KEY_ACTIONS) K[a] = [...settings.keys[a]];
    if (code) { for (const a in K) K[a] = K[a].map((c) => (c === code ? '' : c)); } // a key does only one thing
    K[act][i] = code;
    settings.keys = K; saveSettings(); this.paintControls(); this.paintKeyHints();
  }
  closeModals(silent) {
    if (!silent && this.modalOpen) this.sfx('close');
    for (const m of this.root.querySelectorAll('.modal.on')) m.classList.remove('on');
    this.binding = null;
    if (this.game.session) this.game.session.paused = false;
    this.game.audio?.muffle(false);
    this.modalOpen = null;
  }
  openPause() {
    const P = $(this.root, '.modal-pause');
    $(P, '.pause-note').textContent = this.game.session?.offline ? 'Game paused' : 'The match keeps running for everyone else!';
    this.openModal('pause');
  }
  openSettings() {
    const S = $(this.root, '.modal-settings');
    for (const el of S.querySelectorAll('[data-k]')) {
      const k = el.dataset.k;
      if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = settings[k];
    }
    this.setQualityHint();
    this.binding = null; this.paintControls();
    this.openModal('settings');
  }

  // ------------------------------------------------------------------ wiring
  bindGame() {
    const g = this.game;
    g.on('mode', (m) => {
      if (m === 'lobby') { this.joining = false; this.searching = false; $(this.root, '[data-scr="search"] .btn-refresh').disabled = false; this.show('lobby'); if (g.session?.lobby) this.renderLobby(g.session.lobby); }
      if (m === 'menu') this.show('title');
    });
    g.on('lobby', (l) => { if (this.screen === 'lobby') this.renderLobby(l); });
    g.on('match', (cfg, slot) => { this.buildHud(cfg, slot); this.show('hud'); this.closeModals(); });
    g.on('hud', (v) => { if (this.screen === 'hud') this.hud(v); });
    g.on('error', (msg) => {
      this.joining = false;
      if (this.screen === 'search') { this.searching = false; $(this.root, '[data-scr="search"] .btn-refresh').disabled = false; this.searchStatus(msg, 'err'); this.sfx('error'); g.closeSession(); }
      else if (this.screen === 'join') { const st = $(this.root, '.join-status'); st.textContent = msg; st.className = 'join-status err'; this.sfx('error'); g.closeSession(); }
      else { this.error(msg); g.leave(); this.show('title'); }
    });
    g.on('toast', (t) => this.toast(t));
    g.on('ping', (rtt) => { const el = $(this.root, '.ping'); el.textContent = `${Math.round(rtt)} ms`; el.className = 'ping ' + (rtt < 40 ? 'good' : rtt < 100 ? 'ok' : 'bad'); });
    g.view.on((type, e) => this.onGameEvent(type, e));
  }
}
const _v = new THREE.Vector3();

const TEMPLATE = /* html */`
<section class="scr scr-title" data-scr="title">
  <div class="title-wrap">
    <h1 class="logo" aria-label="Gravity Sumo"><span class="l1">${[...'GRAVITY'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</span><span class="l2">${[...'SUMO'].map((c) => `<i>${c}</i>`).join('')}</span></h1>
    <p class="tagline">Knock your friends off the planet.</p>
    <button class="name-chip">PLAYING AS <b class="my-name"></b>${ICONS.edit}</button>
    <nav class="menu">
      <button class="mbtn primary" data-act="host"><i class="mi">${ICONS.host}</i><span class="mt"><b>HOST GAME</b><small>Create a room · friends join with a code</small></span><i class="mchev">${ICONS.chevR}</i></button>
      <button class="mbtn" data-act="join"><i class="mi">${ICONS.join}</i><span class="mt"><b>JOIN GAME</b><small>Enter the host's room code</small></span><i class="mchev">${ICONS.chevR}</i></button>
      <button class="mbtn" data-act="search"><i class="mi">${ICONS.search}</i><span class="mt"><b>SEARCH FOR GAMES</b><small>Find a public game to join</small></span><i class="mchev">${ICONS.chevR}</i></button>
      <button class="mbtn" data-act="practice" data-iu-start><i class="mi">${ICONS.target}</i><span class="mt"><b>PRACTICE</b><small>You vs bot fighters</small></span><i class="mchev">${ICONS.chevR}</i></button>
    </nav>
    <div class="menu-row"><button class="chip" data-act="replays">${ICONS.film}<span>Replays</span></button><button class="chip" data-act="help">${ICONS.help}<span>How to play</span></button><button class="chip" data-act="settings">${ICONS.gear}<span>Settings</span></button></div>
  </div>
  <footer class="title-foot">${ICONS.wifi}<span>${ARENA ? '2–4 players · one device each' : '2–4 players · one device each · same Wi-Fi'}</span></footer>
</section>

<section class="scr scr-join" data-scr="join">
  <button class="btn-back icon-btn" aria-label="Back">${ICONS.back}</button>
  <div class="panel join-panel">
    <h2>JOIN A ROOM</h2>
    <p>${ARENA ? 'Ask the host for the room code on their screen.' : 'Ask the host for the 4-letter code on their screen.'}</p>
    <div class="code-boxes${ARENA ? ' long' : ''}">${codeBoxes()}
      ${globalThis.__GS_ARENA__
        ? '<input class="code-input" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-label="Room code">'
        : '<input class="code-input" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-label="Room code">'}</div>
    <button class="btn big primary btn-join" disabled><span>JOIN</span></button>
    <div class="join-status"></div>
    <div class="join-tip">${ARENA ? 'Everyone plays from <b>IU Arena</b> on their own device.' : 'Both devices must be on the <b>same Wi-Fi</b>.'}</div>
  </div>
</section>

<section class="scr scr-join scr-search" data-scr="search">
  <button class="btn-back icon-btn" aria-label="Back">${ICONS.back}</button>
  <div class="panel join-panel search-panel">
    <h2>PUBLIC GAMES</h2>
    <p>${ARENA ? 'Jump into a public game that is waiting for players.' : 'Games their hosts made public show up here.'}</p>
    <div class="games"></div>
    <div class="join-status search-status"></div>
    <button class="btn big primary btn-refresh"><span>${ARENA ? 'FIND A GAME' : 'SEARCH AGAIN'}</span></button>
    <div class="join-tip">Hosts make a game public with the <b>🌐 Private / Public</b> switch in their lobby.</div>
  </div>
</section>

<section class="scr scr-join scr-replays" data-scr="replays">
  <button class="btn-back icon-btn" aria-label="Back">${ICONS.back}</button>
  <div class="panel join-panel replays-panel">
    <h2>REPLAYS</h2>
    <p>Vote for the best ones. Most votes is always on top.</p>
    <div class="games clips"></div>
    <p class="rp-empty">No replays yet. After any round, press <b>SAVE REPLAY</b>.</p>
    <div class="join-status rp-live"></div>
    <div class="join-tip">${ARENA ? 'Replays and votes are shared with everyone who has this screen open, and with people you play with.' : 'Replays and votes are swapped with everyone you share a room with.'}</div>
  </div>
  <div class="rp-badge"><i></i><b>REPLAY</b><em>SLOW MOTION</em></div>
  <div class="rp-bar"><div class="rp-info"><div class="rp-title"></div><div class="rp-who"></div><div class="rp-time"><i></i></div></div><div class="rp-v"></div><button class="btn" data-rp="stop"><span>BACK</span></button></div>
</section>

<section class="scr scr-lobby" data-scr="lobby">
  <button class="icon-btn lobby-leave" data-l="leave" aria-label="Leave">${ICONS.back}</button>
  <button class="icon-btn lobby-help" data-l="help" aria-label="How to play">${ICONS.help}</button>
  <div class="sel-swipe"></div>
  <div class="finfo panel"></div>
  <aside class="lpanel panel">
    <div class="room"></div>
    <div class="sec-label">PLAYERS</div>
    <div class="players"></div>
    <div class="sec-label">ARENA <span class="host-only-note">host picks</span></div>
    <div class="arenas"></div>
    <div class="row-rounds"><span class="sec-label">FIRST TO</span><div class="rounds"></div><span class="sec-label">ROUNDS</span></div>
    <div class="cta"></div>
  </aside>
</section>

<section class="scr scr-hud" data-scr="hud">
  <div class="tags"></div>
  <div class="hud-top">
    <button class="icon-btn btn-pause" aria-label="Pause">${ICONS.pause}</button>
    <div class="chips"></div>
    <div class="clock"><div class="round"></div><div class="timer"></div></div>
  </div>
  <div class="ping"></div>
  <div class="abil"></div>
  <div class="ko-feed"></div>
  <div class="banner"></div>
  <div class="stall"><div>Waiting for host…</div></div>
  <div class="results"></div>
</section>

<div class="toasts"></div>

<div class="modal modal-pause"><div class="panel mpanel">
  <h2>PAUSED</h2><p class="pause-note"></p>
  <button class="btn big primary" data-m="resume">RESUME</button>
  <div class="mrow"><button class="btn" data-m="psettings">SETTINGS</button><button class="btn" data-m="phelp">HOW TO PLAY</button></div>
  <button class="btn ghost" data-m="quit">LEAVE MATCH</button>
</div></div>

<div class="modal modal-name"><div class="panel mpanel">
  <h2>YOUR NAME</h2>
  <div class="name-row">${globalThis.__GS_ARENA__
    ? '<input type="text" maxlength="12" spellcheck="false" autocomplete="off" aria-label="Name" readonly>'
    : '<input type="text" maxlength="12" spellcheck="false" autocomplete="off" aria-label="Name">'}<button class="icon-btn" data-m="name-rnd" aria-label="Random name">🎲</button></div>
  ${NAMES_LOCKED ? '<p class="name-note">Tap 🎲 to pick a space name.</p>' : ''}
  <button class="btn big primary" data-m="name-ok">SAVE</button>
</div></div>

<div class="modal modal-error"><div class="panel mpanel">
  <h2>HMM…</h2><p class="err-msg"></p>
  <button class="btn big primary" data-m="close">OK</button>
</div></div>

<div class="modal modal-settings"><div class="panel mpanel wide">
  <button class="icon-btn mclose" data-m="close" aria-label="Close">${ICONS.x}</button>
  <h2>SETTINGS</h2>
  <div class="mscroll">
  <h3 class="set-h"><i>◆</i>DISPLAY</h3>
  <label class="set"><span>Graphics<small class="set-sub q-hint"></small></span><select data-k="quality"><option value="auto">Auto (recommended)</option><option value="low">Low — battery saver</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></label>
  <label class="set"><span>Battery saver<small class="set-sub">Simpler graphics, 30 fps menus, 60 fps matches</small></span><select data-k="saver"><option value="auto">Auto (when unplugged)</option><option value="on">On</option><option value="off">Off</option></select></label>
  <label class="set"><span>Screen shake</span><input type="checkbox" data-k="shake"><i class="tog"></i></label>
  <label class="set"><span>Christmas look<small class="set-sub">Snow, trees and fairy lights</small></span><input type="checkbox" data-k="festive"><i class="tog"></i></label>
  <h3 class="set-h"><i>♪</i>AUDIO</h3>
  <label class="set"><span>Master volume</span><input type="range" min="0" max="1" step="0.05" data-k="master"></label>
  <label class="set"><span>Music</span><select data-k="musicTheme">${Object.entries(MUSIC_STYLES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}<option value="random">🎲 Random (new every time)</option></select></label>
  <label class="set"><span>Soundtrack<small class="set-sub">Pick one track to play everywhere, or Auto</small></span><select data-k="favTrack"><option value="auto">Auto (by screen, arena &amp; style)</option>${TRACK_GROUPS.map((g) => `<optgroup label="${g.label}">${g.tracks.map(([id, where]) => `<option value="${id}">${g.label.replace(/^\S+\s/, '')} · ${where}</option>`).join('')}</optgroup>`).join('')}</select></label>
  <label class="set"><span>Casual music<small class="set-sub">Untick for hype mode: funk grooves &amp; beat drops in matches</small></span><input type="checkbox" data-k="casualMusic"><i class="tog"></i></label>
  <label class="set"><span>Music volume</span><input type="range" min="0" max="1" step="0.05" data-k="music"></label>
  <label class="set"><span>Sound effects</span><input type="range" min="0" max="1" step="0.05" data-k="sfx"></label>
  <h3 class="set-h"><i>★</i>GAMEPLAY</h3>
  <label class="set"><span>New bot difficulty</span><select data-k="botLevel"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></label>
  <h3 class="set-h"><i>⌨</i>CONTROLS <small>keyboard · click a key, then press the new one (Esc cancels, Backspace clears)</small></h3>
  <label class="set"><span>Aim style<small class="set-sub">How the aim key works</small></span><select data-k="aimStyle"><option value="toggle">Tap to toggle</option><option value="hold">Hold to aim</option></select></label>
  <div class="controls">${KEY_ACTIONS.map(([a, n]) => `<div class="krow"><span>${n}</span><button class="kb" data-bind="${a}:0"></button><button class="kb" data-bind="${a}:1"></button></div>`).join('')}</div>
  <button class="btn btn-keyreset" data-m="keyreset">Reset controls</button>
  <p class="fine">Gravity Sumo · made for IU Arena · Three.js + PeerJS</p>
  </div>
</div></div>

<div class="modal modal-help"><div class="panel mpanel wide help">
  <button class="icon-btn mclose" data-m="close" aria-label="Close">${ICONS.x}</button>
  <h2>HOW TO PLAY</h2>
  <div class="mscroll">
  <p class="goal">Be the last one standing on the planet. Win rounds to win the match. The arena <b>shrinks</b> — and at 0:00 it's <b>sudden death</b>.</p>
  <div class="steps">
    <div class="step"><div class="ico i-move"></div><b>MOVE</b><span>Left stick · <em class="kh" data-kh="move"></em></span></div>
    <div class="step"><div class="ico i-pulse"></div><b>PULSE</b><span><em>Tap</em> to blast rivals away.<br><em>Hold</em> to pull them in, release for a mega-blast.</span><small><em class="kh" data-kh="pulse"></em> · gamepad A · PULSE button</small></div>
    <div class="step"><div class="ico i-dash"></div><b>DASH</b><span>Burst forward to ram or dodge.</span><small><em class="kh" data-kh="dash"></em> · gamepad B · DASH button</small></div>
    <div class="step"><div class="ico i-abil"></div><b>ABILITY</b><span>Every fighter has one unique <em>signature move</em>.</span><small><em class="kh" data-kh="abil"></em> · gamepad X or Y · ★ button</small></div>
  </div>
  <div class="pus">${Object.entries(PU_INFO).map(([k, [n, d, c]]) => `<div class="pu" style="--c:${c}"><i></i><b>${n}</b><span>${d}</span></div>`).join('')}</div>
  <p class="fine">🎬 The game is always recording: press <b>SAVE REPLAY</b> after a round, then watch and vote under <b>REPLAYS</b> on the title screen.</p>
  <p class="fine">All fighters share the same stats — only their signature ability differs. Check them in the lobby. Bump into rivals while dashing for a big hit!</p>
  </div>
</div></div>
`;
