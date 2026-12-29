// Records the IU Arena demo (js/demo/demo.js) from the finished arena/ build, frame by frame, at 1280x720 and 30 fps.
//   npm run demo                  pictures go to test-results/demo/ (git-ignored); with ffmpeg installed also demo.mp4
//   npm run demo -- --only swap   just the scenes whose tag matches
//   npm run demo -- --every 15    every 15th picture (quick look)
//   npm run demo -- --check       no pictures: plays everything twice, in two pages, and compares the frames
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(root, 'arena');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
export const EFFECTS = ['engine', 'pass', 'boost', 'switch', 'ring', 'jump', 'hit', 'finish', 'skid', 'lift', 'block', 'bridge', 'blade'];

// the schema of the IU guide
export function checkScenes(d) {
  const bad = []; let act = 0;
  if (!Number.isInteger(d.bpm) || d.bpm < 96 || d.bpm > 182) bad.push('bpm ' + d.bpm);
  if (!d.music) bad.push('music');
  if (d.scenes.length < 5 || d.scenes.length > 32) bad.push('number of scenes');
  for (const s of d.scenes) {
    if (!/^[a-z0-9-]{1,28}$/.test(s.tag)) bad.push('tag ' + s.tag);
    if (s.act !== act && s.act !== act + 1) bad.push('act order at ' + s.tag); act = s.act;
    if (!Number.isInteger(s.beats) || s.beats < 1 || s.beats > 24) bad.push('beats ' + s.tag);
    if (!s.action) bad.push('action ' + s.tag);
    if (s.cues.length > 15 || s.cues.some(([b, e]) => !(b >= 0 && b < s.beats) || !EFFECTS.includes(e))) bad.push('cues ' + s.tag);
  }
  if (d.scenes[0].act !== 0 || act !== 3) bad.push('all four acts');
  if (bad.length) throw Error(bad.join(', '));
}

export async function openDemo(browser, { log = false } = {}) {
  const server = http.createServer((q, r) => { const f = path.join(A, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(A) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f)); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' }), page = await ctx.newPage(), errs = [], events = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  if (log) { await page.exposeFunction('__demoSay', (l) => { events.push(l); }); await page.addInitScript(() => { globalThis.__demoLog = (tag, u, e) => { if (['hit', 'ko', 'abil', 'pulse'].includes(e.type)) globalThis.__demoSay(`${tag} beat ${u.toFixed(2)} ${e.type} ${e.k || ''} ${e.s ?? e.a}${e.b !== undefined ? '>' + e.b : ''}`); }; }); }
  await page.addInitScript(() => { globalThis.IUArenaRecording = true; });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => globalThis.IUArenaDemo, null, { timeout: 5000 });
  const demo = await page.evaluate(() => { const { bpm, music, scenes } = globalThis.IUArenaDemo; return { bpm, music, scenes }; });
  let sum = 0; const at = demo.scenes.map((s) => { const a = Math.round(sum * 1800 / demo.bpm); sum += s.beats; return a; }); at.push(Math.round(sum * 1800 / demo.bpm));
  return { page, demo, at, errs, events, close: async () => { await ctx.close(); server.close(); } };
}

// a fingerprint of the pictures of one scene. Every frame is drawn; reading one back is slow, so every 4th is compared
// in full, plus the last (each picture builds on the ones before it, so a difference would still be there)
export const hashScene = (page, i, n) => page.evaluate(async ([i, n]) => {
  const out = [];
  for (let f = 0; f < n; f++) {
    const c = await globalThis.IUArenaDemo.draw(i, f, n); if (!(c instanceof HTMLCanvasElement) || c.width !== 1280 || c.height !== 720) throw Error('not a 1280x720 canvas');
    if (f % 4 && f !== n - 1) continue;
    const px = c.getContext('2d').getImageData(0, 0, 1280, 720).data; let h = 2166136261, dark = 0; const w = new Uint32Array(px.buffer);
    for (let k = 0; k < w.length; k++) h = Math.imul(h ^ w[k], 16777619); for (let k = 3; k < px.length; k += 4001 * 4) if (px[k] !== 255) dark++;
    if (dark) throw Error('see-through pixels'); out.push(h >>> 0);
  }
  return out;
}, [i, n]);

export async function checkDemo(browser, only) {
  const runs = [];
  for (let r = 0; r < 2; r++) {
    const d = await openDemo(browser); checkScenes(d.demo); const all = [];
    for (let i = 0; i < d.demo.scenes.length; i++) if (!only || only.test(d.demo.scenes[i].tag)) all.push([d.demo.scenes[i].tag, await hashScene(d.page, i, d.at[i + 1] - d.at[i])]);
    if (d.errs.length) throw Error(d.errs[0]); await d.close(); runs.push(all);
  }
  let n = 0; const diff = runs[0].map(([tag, h], i) => { n += h.length; return [tag, h.findIndex((x, f) => x !== runs[1][i][1][f]), h.filter((x, f) => x !== runs[1][i][1][f]).length]; }).filter((x) => x[2]);
  if (diff.length) throw Error('runs differ: ' + diff.map(([t, f, c]) => `${t} from frame ${f} (${c})`).join(', '));
  return `${runs[0].length} scenes, ${n} pictures compared, both runs identical`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1] ?? ''; };
  const only = arg('only') ? new RegExp(arg('only')) : null, every = +arg('every') || 1;
  const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11'].slice(0, process.platform === 'win32' ? 3 : 2) });
  try {
    if (process.argv.includes('--check')) console.log(await checkDemo(browser, only));
    else {
      const dir = path.join(root, 'test-results', 'demo'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      const d = await openDemo(browser, { log: true }); checkScenes(d.demo);
      for (let i = 0; i < d.demo.scenes.length; i++) {
        const s = d.demo.scenes[i], n = d.at[i + 1] - d.at[i]; if (only && !only.test(s.tag)) continue; const t0 = Date.now();
        for (let f = 0; f < n; f += every) {
          const b64 = await d.page.evaluate(async ([i, f, n, e]) => { let c; for (let k = f ? f - e + 1 : 0; k <= f; k++) c = await globalThis.IUArenaDemo.draw(i, k, n); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }, [i, f, n, every]);
          fs.writeFileSync(path.join(dir, every === 1 && !only ? `f${String(d.at[i] + f).padStart(5, '0')}.jpg` : `${String(i).padStart(2, '0')}-${s.tag}-${String(f).padStart(3, '0')}.jpg`), Buffer.from(b64, 'base64'));
        }
        console.log(`${s.tag}: ${n} frames, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      }
      console.log(d.events.join('\n')); if (d.errs.length) { console.error(d.errs.join('\n')); process.exitCode = 1; }
      if (every === 1 && !only) { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(dir, 'f%05d.jpg'), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', path.join(dir, 'demo.mp4')]); console.log(r.status === 0 ? 'test-results/demo/demo.mp4 (no sound yet)' : 'pictures only: install ffmpeg to get a video file'); }
      await d.close();
    }
  } finally { await browser.close(); }
}
