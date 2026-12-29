// Entry point: boot the renderer + game, build portraits and UI, honour invite links.
import { RECORDING } from './demo/seed.js'; // must stay first: it seeds the random numbers while IU Arena records
import { ARENA } from './core/env.js';
import * as THREE from 'three';
import { Game } from './game/game.js';
import { UI } from './ui/ui.js';
import { renderPortraits } from './render/portraits.js';
import { Audio } from './audio/audio.js';
import { settings } from './core/settings.js';
import { startDemo } from './demo/demo.js';
import { t, langOptions, bindLangMenus } from './core/i18n.js';

// Gravity Sumo is a 3D game and needs WebGL 2. Without it the page must not crash: it explains what is
// missing, keeps a working "Try again" (starts the game as soon as 3D works, e.g. after turning hardware
// acceleration back on) and shows tips. There is no reduced or software renderer: same game everywhere.
const hasWebGL2 = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

function noWebGL() {
  const b = document.getElementById('boot'); if (!b) return;
  let tips = false;
  const draw = () => {
    b.innerHTML = `<div class="boot-logo">GRAVITY<span>SUMO</span></div>
      <div class="nogl"><p class="nogl-msg">${t('gl.msg')}</p>
      <button class="btn primary nogl-retry" data-iu-start data-iu-i18n>${t('gl.retry')}</button>
      <label class="nogl-lang"><span data-iu-i18n>${t('lang')}</span> <select class="lang-sel" aria-label="${t('lang')}">${langOptions()}</select></label>
      <ul class="nogl-tips"${tips ? '' : ' hidden'}><li>${t('gl.tip1')}</li><li>${t('gl.tip2')}</li><li>${t('gl.tip3')}</li></ul></div>`;
    b.querySelector('.nogl-retry').addEventListener('click', () => { if (hasWebGL2()) { b.innerHTML = ''; boot(); } else { tips = true; draw(); } });
    paint?.();
  };
  let paint = null; draw(); paint = bindLangMenus(b, draw);
  document.documentElement.dataset.iuPlaying = 'false';
  globalThis.IUArenaTest = { state: () => (hasWebGL2() && !b.querySelector('.nogl') ? 'booted' : tips ? 'nowebgl|tips' : 'nowebgl'), async setLanguage(code) { const s = b.querySelector('.lang-sel'); s.value = code; s.dispatchEvent(new Event('change', { bubbles: true })); } };
}

if (RECORDING) startDemo(); else if (hasWebGL2()) boot(); else noWebGL();

function boot() {
// fighter portraits (a second small WebGL renderer) are drawn just after the page has loaded
if (document.readyState === 'complete') setTimeout(() => renderPortraits(), 1500);
else addEventListener('load', () => setTimeout(() => renderPortraits(), 1500), { once: true });
const audio = new Audio();
const game = new Game(document.getElementById('gl'), { audio });
// browsers only start audio after a user gesture — unlock on the first one of any kind
const unlock = () => audio.unlock();
for (const ev of ['pointerdown', 'keydown', 'touchstart', 'mousedown', 'click']) addEventListener(ev, unlock, { passive: true });
// try right away too: browsers allow sound on load for sites you've played before (otherwise the first gesture starts it)
audio.unlock();
const ui = new UI(game);
window.__gs = { game, ui, settings, THREE: globalThis.__GS_ARENA__ ? null : THREE, renderer: game.renderer, view: game.view, audio }; // debug handle (the Arena bundle leaves out the THREE namespace so unused three.js loaders are dropped)

// invite link: ?join=ABCD jumps straight to the join screen with the code filled in
const params = new URLSearchParams(ARENA ? '' : location.search); // Arena pages have no query string
const code = params.get('join');
if (code) ui.prefillJoin(code);
if (params.has('practice')) { ui.go('practice'); }

game.on('crash', () => ui.toast('crash', '#ff6b8a')); // details are in the console
if (document.readyState === 'complete') setTimeout(() => ui.warm(), 60); else addEventListener('load', () => setTimeout(() => ui.warm(), 60), { once: true });
document.getElementById('boot')?.classList.add('gone');
setTimeout(() => document.getElementById('boot')?.remove(), 700);
game.start();
document.documentElement.dataset.iuPlaying = 'false';

// IU Arena test hooks: observe real game state only (screen + match phase); never drive or fake it.
globalThis.IUArenaTest = {
  setLanguage: (code) => ui.setLanguage(code),
  state() {
    const s = game.session, v = game.mode === 'match' ? s?.view?.() : null;
    return [ui.screen || 'boot', game.mode, v ? v.phase + ':r' + v.round : (s?.lobby ? 'slots' + s.lobby.slots.filter((x) => x.kind !== 'empty').length : '-')].join('|');
  },
};
}
