// Persistent settings + a stable per-device client id for rejoining.
// Outside Arena they live in localStorage; in the IU Arena build they go to IUArena.storage
// (the player's own IU save), with an in-memory fallback in previews where IUArena is absent.
import { ARENA, iu } from './env.js';
import { defaultKeys, sanitizeKeys } from './keys.js';
const NAMES = ['NEBULA', 'QUASAR', 'COMET', 'PULSAR', 'ZENITH', 'ORION', 'VEGA', 'LYRA', 'NOVA', 'ASTRO', 'PIXEL', 'BLITZ', 'MOCHI', 'TOFU', 'BOBA'];
export function isPresetName(n) { return typeof n === 'string' && new RegExp(`^(${NAMES.join('|')})[1-9][0-9]$`).test(n); }
const KEY = 'gravsumo.settings.v1';
const memory = new Map();
const settingsListeners = [];
export const store = globalThis.__GS_ARENA__ ? {
  get(k) { const a = iu(); return a ? a.storage.getItem(k) : memory.get(k); },
  set(k, v) { const a = iu(); if (a) { try { a.storage.setItem(k, v); } catch { /* quota */ } } else memory.set(k, v); },
} : {
  get(k) { try { return localStorage.getItem(k); } catch { return memory.get(k); } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
};
const DEFAULTS = {
  name: '', fighter: 'orbit', quality: 'auto', autoQuality: null, shake: true, saver: 'auto',
  master: 0.8, music: 0.55, sfx: 0.9, rounds: 5, botLevel: 'normal', lastArena: 'moon', seenHelp: false, musicTheme: 'christmas', festive: true, casualMusic: true, favTrack: 'auto',
  keys: defaultKeys(), aimStyle: 'toggle',
};
export const settings = { ...DEFAULTS };
// only known keys with the right type are taken from a save (guards against old or damaged data)
function applySaved(raw) {
  let o = null; try { o = JSON.parse(raw || '{}'); } catch { return; }
  if (!o || typeof o !== 'object') return;
  for (const k in DEFAULTS) if (k !== 'keys' && k in o && (typeof o[k] === typeof DEFAULTS[k] || (DEFAULTS[k] === null && typeof o[k] === 'string') || (k === 'name' && typeof o[k] === 'string'))) settings[k] = o[k];
  if ('keys' in o) settings.keys = sanitizeKeys(o.keys);
  if (settings.aimStyle !== 'hold') settings.aimStyle = 'toggle';
  if (ARENA && !isPresetName(settings.name)) settings.name = '';
}
let loaded = null;
try { loaded = store.get(KEY); } catch { /* storage unavailable */ }
if (loaded && typeof loaded.then === 'function') loaded.then((v) => { applySaved(v); settingsListeners.forEach((f) => f()); }).catch(() => {});
else applySaved(loaded);
export const onSettingsLoaded = (f) => settingsListeners.push(f);
if (!settings.autoQuality) settings.autoQuality = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'medium' : 'high';

export function saveSettings() { try { store.set(KEY, JSON.stringify(settings)); } catch { /* ignore */ } }

export function clientId() {
  // per-tab id so two tabs on one machine count as two players, but a reload rejoins the same slot
  let id = null;
  if (globalThis.__GS_ARENA__) return (clientId.id ||= Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4));
  try { id = sessionStorage.getItem('gravsumo.cid'); } catch { /* */ }
  if (!id) { id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); try { sessionStorage.setItem('gravsumo.cid', id); } catch { /* */ } }
  return id;
}

export function randomName() { return NAMES[Math.floor(Math.random() * NAMES.length)] + Math.floor(Math.random() * 90 + 10); }
// In IU Arena (players are children; names are seen by others) only preset names are allowed: no free text.
export const NAMES_LOCKED = ARENA;
if (!settings.name) { settings.name = randomName(); saveSettings(); }
