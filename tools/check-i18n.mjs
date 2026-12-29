// Compares the four dictionaries: same keys, same {placeholders}, same tags, every plural form the language needs,
// and every key used in the code exists. Fallback plays no part here.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import en from '../js/i18n/en.js'; import ru from '../js/i18n/ru.js'; import ar from '../js/i18n/ar.js'; import es from '../js/i18n/es.js';
export const DICTS = { en, ru, ar, es };
export function checkI18n() {
  const out = [], forms = (v) => (typeof v === 'string' ? [v] : Object.values(v)), marks = (s) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort().join(' ');
  for (const [l, d] of Object.entries(DICTS)) {
    for (const k in en) if (!(k in d)) out.push(`${l}: missing ${k}`); else {
      if (typeof d[k] !== typeof en[k]) out.push(`${l}: ${k} plural shape`);
      const want = marks(forms(en[k])[0]);
      for (const s of forms(d[k])) { if (!s.trim()) out.push(`${l}: ${k} empty`); if (marks(s) !== want) out.push(`${l}: ${k} has "${marks(s)}", English "${want}"`); }
      if (typeof d[k] === 'object') for (const c of new Intl.PluralRules(l).resolvedOptions().pluralCategories) if (!d[k][c]) out.push(`${l}: ${k} lacks "${c}"`);
      if (l === 'ru' && /[a-z]{3,}/.test(forms(d[k]).join(' ').replace(/<[^>]+>|\{\w+\}|localhost|play-lan\.bat|Gravity Sumo|IU Arena|WebGL|Chrome|Edge|Firefox|Safari|Three\.js|PeerJS|Backspace/g, ''))) out.push(`ru: ${k} looks untranslated`);
    }
    for (const k in d) if (!(k in en)) out.push(`${l}: extra ${k}`);
  }
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'i18n' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  for (const f of walk(root)) { const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(/(?:\b(?:t|h|say|msg|T|H|L|fail)\(|data-(?:t|th|tl)=")'?((?:[a-z]+)\.[A-Za-z0-9.]+)['"]/g)) if (m[1].endsWith('.') ? !Object.keys(en).some((k) => k.startsWith(m[1])) : !(m[1] in en)) out.push(`${path.basename(f)}: unknown key ${m[1]}`); }
  return out;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) { const o = checkI18n(); console.log(o.join('\n') || `ok: ${Object.keys(en).length} keys x 4 languages`); process.exit(o.length ? 1 : 0); }
