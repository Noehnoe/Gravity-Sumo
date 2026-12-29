// Persistent settings + a stable per-device client id for rejoining.
// Outside Arena they live in localStorage; in the IU Arena build they go to IUArena.storage
// (the player's own IU save), with an in-memory fallback in previews where IUArena is absent.
import { ARENA, iu, iuName } from './env.js';
import { initLang } from './i18n.js';
import { defaultKeys, sanitizeKeys } from './keys.js';
const NAMES = globalThis.__GS_ARENA__ ? [] : ['NEBULA', 'QUASAR', 'COMET', 'PULSAR', 'ZENITH', 'ORION', 'VEGA', 'LYRA', 'NOVA', 'ASTRO', 'PIXEL', 'BLITZ', 'MOCHI', 'TOFU', 'BOBA'];
const KEY = 'gravsumo.settings.v1';
const memory = new Map();
const settingsListeners = [];
export const store = globalThis.__GS_ARENA__ ? {
  get(k) { const a = iu(); return a ? a.storage.getItem(k) : memory.get(k); },
  set(k, v) { const a = iu(); if (a) { try { a.storage.setItem(k, v); } catch { /* quota */ } } else memory.set(k, v); },
  del(k) { const a = iu(); if (!a) memory.delete(k); else if (a.storage.removeItem) a.storage.removeItem(k); else a.storage.setItem(k, ''); },
} : {
  get(k) { try { return localStorage.getItem(k); } catch { return memory.get(k); } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
};
const DEFAULTS = {
  name: '', fighter: 'orbit', quality: 'auto', autoQuality: null, shake: true, saver: 'auto',
  master: 0.8, music: 0.55, sfx: 0.9, rounds: 5, botLevel: 'normal', lastArena: 'moon', seenHelp: false, musicTheme: 'christmas', festive: true, casualMusic: true, favTrack: 'auto',
  keys: defaultKeys(), aimStyle: 'toggle', lang: 'auto',
};
export const settings = { ...DEFAULTS };
// only known keys with the right type are taken from a save (guards against old or damaged data)
function applySaved(raw) {
  let o = null; try { o = JSON.parse(raw || '{}'); } catch { return; }
  if (!o || typeof o !== 'object') return;
  for (const k in DEFAULTS) if (k !== 'keys' && !(ARENA && k === 'name') && k in o && (typeof o[k] === typeof DEFAULTS[k] || (DEFAULTS[k] === null && typeof o[k] === 'string') || (k === 'name' && typeof o[k] === 'string'))) settings[k] = o[k];
  if ('keys' in o) settings.keys = sanitizeKeys(o.keys);
  if (settings.aimStyle !== 'hold') settings.aimStyle = 'toggle';
}
let loaded = null;
try { loaded = store.get(KEY); } catch { /* storage unavailable */ }
if (loaded && typeof loaded.then === 'function') loaded.then((v) => { applySaved(v); settingsListeners.forEach((f) => f()); }).catch(() => {});
else applySaved(loaded);
export const onSettingsLoaded = (f) => settingsListeners.push(f);
if (!settings.autoQuality) settings.autoQuality = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'medium' : 'high';

export function saveSettings() { try { store.set(KEY, JSON.stringify(ARENA ? { ...settings, name: undefined, lang: undefined } : settings)); } catch { /* ignore */ } }

export function clientId() {
  // per-tab id so two tabs on one machine count as two players, but a reload rejoins the same slot
  let id = null;
  if (globalThis.__GS_ARENA__) return (clientId.id ||= Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4));
  try { id = sessionStorage.getItem('gravsumo.cid'); } catch { /* */ }
  if (!id) { id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); try { sessionStorage.setItem('gravsumo.cid', id); } catch { /* */ } }
  return id;
}

export function randomName() { return NAMES[Math.floor(Math.random() * NAMES.length)] + Math.floor(Math.random() * 90 + 10); }
// IU Arena: the name is always the IU profile's nickname as it is right now, never one from a save. '' = shown as "Player".
export const myName = () => (globalThis.__GS_ARENA__ ? iuName(iu()?.playerName) : settings.name);
if (!globalThis.__GS_ARENA__ && !settings.name) { settings.name = randomName(); saveSettings(); }

// language: the player's own choice is kept apart from the settings in the IU save; Auto removes it
const LANG_KEY = 'gravsumo.lang.v1';
if (globalThis.__GS_ARENA__) {
  const save = (l) => { try { if (l) store.set(LANG_KEY, l); else store.del(LANG_KEY); } catch { /* storage unavailable */ } };
  let v = null; try { v = store.get(LANG_KEY); } catch { /* storage unavailable */ }
  initLang(v && typeof v.then === 'function' ? '' : v, save);
  if (v && typeof v.then === 'function') v.then((l) => { if (l) initLang(l, save); }).catch(() => {});
} else initLang(settings.lang, (l) => { settings.lang = l || 'auto'; saveSettings(); });
