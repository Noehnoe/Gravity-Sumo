// The four languages of the game: English, Russian, Arabic, Spanish (js/i18n/*.js, same keys everywhere).
// Text in the page carries data-t="key" (data-tl = aria-label) and is rewritten in place when the language changes;
// messages keep their key or function, so whatever is on screen switches at once without restarting anything.
import en from '../i18n/en.js';
import ru from '../i18n/ru.js';
import ar from '../i18n/ar.js';
import es from '../i18n/es.js';
import { iu } from './env.js';

const D = { en, ru, ar, es };
export const LANGS = ['en', 'ru', 'ar', 'es'];
export const LANG_NAMES = Object.fromEntries(LANGS.map((l) => [l, D[l].langName]));
let cur = 'en', pref = 'auto', saveTo = null;
const subs = [], lives = new Map(); // element -> function giving its text

const known = (l) => { const c = String(l || '').slice(0, 2).toLowerCase(); return LANGS.includes(c) && /^[a-z]{2}(\b|_)/i.test(String(l)) ? c : ''; };
// Auto: IU Arena tells the player's language; elsewhere the first browser language we have, else English
function autoLang() {
  const a = globalThis.__GS_ARENA__ ? iu()?.language : null;
  for (const l of a ? [a] : navigator.languages?.length ? navigator.languages : [navigator.language]) if (known(l)) return known(l);
  return 'en';
}
export const lang = () => cur;
export const langPref = () => pref;
export const isRTL = () => cur === 'ar';

const RTL_CHARS = /[\u0590-\u08ff\ufb1d-\ufefc]/;
// a name or code from another writing direction must not reorder the sentence around it
const iso = (v) => (typeof v === 'number' ? String(v) : cur === 'ar' || RTL_CHARS.test(v) ? `\u2068${v}\u2069` : v);
export function t(key, p) {
  let s = D[cur][key];
  if (s === undefined) return '';
  if (typeof s === 'object') s = s[new Intl.PluralRules(cur).select(p?.n || 0)] ?? s.other;
  return p ? s.replace(/\{(\w+)\}/g, (_, k) => { const v = typeof p[k] === 'function' ? p[k]() : p[k]; return v === undefined || v === null ? '' : iso(v); }) : s;
}
// the same for innerHTML: values are escaped, the dictionary's own tags stay
const escv = (v) => (typeof v === 'string' ? v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) : v);
export const h = (key, p) => t(key, p && Object.fromEntries(Object.entries(p).map(([k, v]) => [k, escv(typeof v === 'function' ? v() : v)])));
export const has = (key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(en, key);
// a message is a key, { k: key, p: params } or a function. Anything else (such as text from another device) is never shown.
export const msg = (m) => (typeof m === 'function' ? m() : has(m) ? t(m) : m && has(m.k) ? t(m.k, m.p) : t('net.error'));
// 1.5 or 1,5
export const num = (v, digits = 1) => { const s = v.toFixed(digits); return cur === 'ru' || cur === 'es' ? s.replace('.', ',') : s; };
// what a player is called: bots and nameless players get a word in the reader's language
export const pname = (n) => { const b = /^Bot ([1-4])$/.exec(n || ''); return b ? t('bot.n', { n: +b[1] }) : n || t('player'); };

export function applyDom(root = document) {
  for (const e of root.querySelectorAll('[data-t]')) { const s = t(e.dataset.t); if (e.__t !== s) { e.innerHTML = s; e.__t = s; } } // our own dictionary text only
  for (const e of root.querySelectorAll('[data-tl]')) e.setAttribute('aria-label', t(e.dataset.tl));
}
// text that is computed: written now and again after every language change
export function say(el, m) { lives.set(el, m); el.textContent = msg(m); }
export const hush = (el) => { lives.delete(el); el.textContent = ''; };
export const onLang = (f) => subs.push(f);

function use(l) {
  const de = document.documentElement;
  de.lang = l; de.dir = l === 'ar' ? 'rtl' : 'ltr';
  if (l === cur) return;
  cur = l;
  applyDom();
  for (const [el, m] of lives) { if (el.isConnected) el.textContent = msg(m); else lives.delete(el); }
  for (const f of subs) f(l);
}
// 'auto' clears the saved choice
export function setLang(p) { pref = LANGS.includes(p) ? p : 'auto'; saveTo?.(pref === 'auto' ? '' : pref); use(pref === 'auto' ? autoLang() : pref); }
export function initLang(saved, save) { saveTo = save; pref = LANGS.includes(saved) ? saved : 'auto'; use(pref === 'auto' ? autoLang() : pref); }

export const langOptions = () => `<option value="auto" data-t="lang.auto">${t('lang.auto')}</option>${LANGS.map((l) => `<option value="${l}" lang="${l}">${LANG_NAMES[l]}</option>`).join('')}`;
// every language menu in the page (pause, settings, the no-3D notice) shows and changes the same choice
export function bindLangMenus(root, then) {
  const paint = () => { for (const s of root.querySelectorAll('select.lang-sel')) s.value = pref; };
  root.addEventListener('change', (e) => { if (!e.target.classList?.contains('lang-sel')) return; setLang(e.target.value); paint(); then?.(); });
  onLang(paint); paint(); return paint;
}
