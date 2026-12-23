// Entry point: boot the renderer + game, build portraits and UI, honour invite links.
import { ARENA } from './core/env.js';
import * as THREE from 'three';
import { Game } from './game/game.js';
import { UI } from './ui/ui.js';
import { renderPortraits } from './render/portraits.js';
import { Audio } from './audio/audio.js';
import { settings } from './core/settings.js';

function fail(msg) {
  const b = document.getElementById('boot');
  if (b) b.innerHTML = `<div class="boot-logo">GRAVITY<span>SUMO</span></div><p style="max-width:420px;text-align:center;font:600 18px Rajdhani,system-ui;color:#ffb3c8;padding:0 20px">${msg}</p>`;
}

try {
  const test = document.createElement('canvas').getContext('webgl2');
  if (!test) throw new Error('webgl2');
} catch {
  fail('Your browser or device does not support WebGL 2, which Gravity Sumo needs. Try the latest Chrome, Edge, Firefox or Safari.');
  throw new Error('No WebGL2');
}

// fighter portraits (a second small WebGL renderer) are drawn just after the page has loaded
if (document.readyState === 'complete') setTimeout(() => renderPortraits(), 1500);
else addEventListener('load', () => setTimeout(() => renderPortraits(), 1500), { once: true });
const audio = new Audio();
const game = new Game(document.getElementById('gl'), { audio });
// browsers only start audio after a user gesture — unlock on the first one of any kind
const unlock = () => audio.unlock();
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, unlock, { passive: true });
const ui = new UI(game);
window.__gs = { game, ui, settings, THREE: globalThis.__GS_ARENA__ ? null : THREE, renderer: game.renderer, view: game.view, audio }; // debug handle (the Arena bundle leaves out the THREE namespace so unused three.js loaders are dropped)

// invite link: ?join=ABCD jumps straight to the join screen with the code filled in
const params = new URLSearchParams(ARENA ? '' : location.search); // Arena pages have no query string
const code = params.get('join');
if (code) ui.prefillJoin(code);
if (params.has('practice')) { ui.go('practice'); }

game.on('crash', (e) => ui.toast('Something went wrong: ' + (e?.message || e), '#ff6b8a'));
document.getElementById('boot')?.classList.add('gone');
setTimeout(() => document.getElementById('boot')?.remove(), 700);
game.start();
document.documentElement.dataset.iuPlaying = 'false';

// IU Arena test hooks: observe real game state only (screen + match phase); never drive or fake it.
globalThis.IUArenaTest = {
  state() {
    const s = game.session, v = game.mode === 'match' ? s?.view?.() : null;
    return [ui.screen || 'boot', game.mode, v ? v.phase + ':r' + v.round : (s?.lobby ? 'slots' + s.lobby.slots.filter((x) => x.kind !== 'empty').length : '-')].join('|');
  },
};
