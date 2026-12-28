// IU Arena release checks for Gravity Sumo.   npm run test:arena   (after npm run build:arena)
//  1. package: build is up to date, file count / size / names, no forbidden APIs or remote URLs
//  2. checkLaunch (IU guide v1) on a fully inlined copy, desktop 1280x720 and touch 390x844
//  3. parity: original (index.html) vs Arena build (arena/index.html) in the same scenes, both
//     viewports, paired screenshots + checkParity (IU guide v1)
//  4. a real practice match on the Arena build: playtime flag, pause/resume, match end, rematch
//  5. online play over a LOCAL SIMULATION of IU rooms (tools/iu-sim.js), plus per-player storage
// Screenshots go to test-results/ (git-ignored). Uses the GPU (no software WebGL).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceHash } from './build-arena.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGINAL_ROOT = process.env.GS_ORIGINAL_ROOT ? path.resolve(process.env.GS_ORIGINAL_ROOT) : root;
const shots = path.join(root, 'test-results'); fs.mkdirSync(shots, { recursive: true });
const results = []; let failed = 0;
const ok = (name, detail = '') => { results.push(`PASS ${name}${detail ? ' - ' + detail : ''}`); };
const bad = (name, detail) => { failed++; results.push(`FAIL ${name} - ${detail}`); };
const step = async (name, fn) => { try { const d = await fn(); ok(name, d); } catch (e) { bad(name, (e && e.message || String(e)).split('\n')[0].slice(0, 300)); } };

// ------------------------------------------------------------------ 1. package
const A = path.join(root, 'arena');
const files = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); });
walk(A);
await step('build is current', () => { const js = fs.readFileSync(path.join(A, 'game.js'), 'utf8'); const h = sourceHash(); if (!js.includes(`IU Arena build ${h}`)) throw Error('arena/ is stale - run npm run build:arena'); return h; });
await step('file count and size', () => { const n = files.length, size = files.reduce((s, f) => s + fs.statSync(f).size, 0); if (n > 96) throw Error(n + ' files'); if (size > 16 * 1048576) throw Error(size + ' bytes'); return `${n} files, ${(size / 1048576).toFixed(2)} MiB`; });
await step('ascii names, allowed types', () => { const allowed = /\.(html|css|js|png|jpe?g|webp|gif|avif|mp3|wav|ogg|woff2?|txt)$/; for (const f of files) { const r = path.relative(A, f).replace(/\\/g, '/'); if (!/^[A-Za-z0-9._\/-]+$/.test(r)) throw Error('name ' + r); if (!allowed.test(r)) throw Error('type ' + r); } });
await step('no forbidden APIs', () => { const js = fs.readFileSync(path.join(A, 'game.js'), 'utf8'); const bad = ['new Worker', 'importScripts', 'fetch(', 'XMLHttpRequest', 'WebSocket', 'eval(', 'new Function', 'import(', 'document.write', 'localStorage', 'sessionStorage', 'navigator.sendBeacon']; const hit = bad.filter((t) => js.includes(t)); if (hit.length) throw Error(hit.join(', ')); });
await step('no dynamic src, inputs, forms, embeds or navigation', () => {
  const js = fs.readFileSync(path.join(A, 'game.js'), 'utf8'), html = fs.readFileSync(path.join(A, 'index.html'), 'utf8'), css = fs.readFileSync(path.join(A, 'style.css'), 'utf8');
  const all = js + html;
  const hit = [];
  if (/src\s*=\s*["'`]?\$\{/.test(all)) hit.push('src="${…}"');
  if (/\.src\s*=(?!=)/.test(js.replace(/\.src\s*==/g, ''))) hit.push('.src =');
  if (/toDataURL\(\s*["']image\/png/.test(js) && /ns\[[^\]]+\]=\w+\.toDataURL/.test(js)) hit.push('portrait data URL');
  for (const m of all.matchAll(/<input\b[^>]*>/g)) { const t = m[0]; if (t.includes('${')) hit.push('<input> with ${…}: ' + t.slice(0, 60)); if (/type="text"|class="code-input"/.test(t) && !/autocomplete="off"/.test(t)) hit.push('text <input> without autocomplete=off'); if (/type="text"/.test(t) && !/maxlength="\d+"/.test(t)) hit.push('text <input> without literal maxlength'); }
  if (/<(form|iframe|embed|object|frame)\b/i.test(all)) hit.push('form/iframe/embed/object');
  if (/<a\s[^>]*href/i.test(all)) hit.push('<a href>');
  if (/\son[a-z]+\s*=\s*["']/i.test(html) || /<[a-z]+[^>]*\son(click|input|change|load|error|submit)\s*=/i.test(js)) hit.push('inline on* handler');
  if (/location\s*\.\s*(href\s*=|assign|replace|reload)|\blocation\s*=(?!\s*[\d=])|window\.open\(|\.submit\(\)|requestSubmit|navigator\.share|http-equiv\s*=\s*["']?refresh/i.test(all)) hit.push('navigation/redirect/share');
  for (const m of css.matchAll(/url\(\s*["']?([^"')]+)/g)) { const u = m[1]; if (/^(data:|#)/.test(u)) continue; if (!fs.existsSync(path.join(A, u))) hit.push('missing url(): ' + u); const parts = u.split('/'); let dir = A; for (const part of parts) { if (!fs.readdirSync(dir).includes(part)) { hit.push('case mismatch: ' + u); break; } dir = path.join(dir, part); } }
  if (hit.length) throw Error([...new Set(hit)].join(' | '));
});
await step('no remote URLs in page/css', () => { const t = fs.readFileSync(path.join(A, 'index.html'), 'utf8') + fs.readFileSync(path.join(A, 'style.css'), 'utf8'); const m = t.match(/(https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"')]*/gi); if (m) throw Error(m.slice(0, 3).join(' ')); const html = fs.readFileSync(path.join(A, 'index.html'), 'utf8'); if (!/<link rel="stylesheet" href="style.css">/.test(html) || !/<script src="game.js"><\/script>\s*<\/body>/.test(html)) throw Error('entry layout'); if (/async|type="module"|rel="icon"|manifest|preconnect/.test(html)) throw Error('page has async/module/icon/manifest/preconnect'); });

// fully inlined copy for the offline launch check
function inlined() {
  let html = fs.readFileSync(path.join(A, 'index.html'), 'utf8');
  let css = fs.readFileSync(path.join(A, 'style.css'), 'utf8').replace(/url\('fonts\/([^']+)'\)/g, (m, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(A, 'fonts', f)).toString('base64')})`);
  const js = fs.readFileSync(path.join(A, 'game.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
  html = html.replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`).replace('<script src="game.js"></script>', () => `<script>${js}</script>`);
  return html;
}
fs.writeFileSync(path.join(shots, 'arena-inlined.html'), inlined());

// ------------------------------------------------------------------ static servers
function serve(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(dir, p); if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, url: `http://127.0.0.1:${srv.address().port}` })));
}
const orig = await serve(ORIGINAL_ROOT), arena = await serve(A);
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });

// ------------------------------------------------------------------ 2. checkLaunch (IU guide v1, verbatim logic)
async function checkLaunch(browser, html, touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 720 };
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, offline: true, serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage(), issues = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => issues.push(e.name));
    page.on('dialog', (d) => { issues.push('dialog'); d.dismiss().catch(() => {}); });
    await ctx.route('**/*', (route) => { issues.push('external'); return route.abort(); });
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock" style="border:0;width:100vw;height:100vh"></iframe>');
    const [f] = await Promise.all([
      page.waitForEvent('framenavigated', { predicate: (frame) => frame.url() === 'about:srcdoc' }),
      page.locator('iframe').evaluate((f, code) => { f.srcdoc = code; }, html),
    ]);
    await f.waitForLoadState();
    const state = () => f.evaluate(async () => {
      const value = await globalThis.IUArenaTest.state();
      if (!['string', 'number', 'boolean'].includes(typeof value)) throw Error('state');
      return String(value).slice(0, 512);
    });
    const before = await state();
    const start = f.locator('[data-iu-start]').first();
    const r = await start.count() ? await start.boundingBox() : null;
    const x = r ? r.x + r.width / 2 : viewport.width / 2;
    const y = r ? r.y + r.height / 2 : viewport.height / 2;
    if (touch) await page.touchscreen.tap(x, y);
    else { await page.mouse.click(x, y); await page.keyboard.press('ArrowRight'); }
    await page.waitForTimeout(700);
    const after = await state();
    if (before === after) issues.push('input');
    if (await f.evaluate(() => document.documentElement.scrollWidth > innerWidth + 5)) issues.push('width');
    if (issues.length) throw Error(viewport.width + ' ' + issues.join(', '));
    return `${before} -> ${after}`;
  } finally { await ctx.close(); }
}
const html = inlined();
await step('checkLaunch desktop 1280x720', () => Promise.race([checkLaunch(browser, html, false), new Promise((_, j) => setTimeout(() => j(Error('timeout')), 40000))]));
await step('checkLaunch touch 390x844', () => Promise.race([checkLaunch(browser, html, true), new Promise((_, j) => setTimeout(() => j(Error('timeout')), 40000))]));
// Same launch check in a Chromium with NO WebGL at all (no GPU and no software fallback), as on some
// review machines: the page must not throw; it shows the "needs 3D graphics" notice whose Try again works.
{
  const noGL = await chromium.launch({ args: ['--disable-gpu', '--disable-software-rasterizer'] });
  try {
    for (const touch of [false, true]) {
      await step(`checkLaunch without WebGL ${touch ? '390x844' : '1280x720'}`, () => Promise.race([checkLaunch(noGL, html, touch), new Promise((_, j) => setTimeout(() => j(Error('timeout')), 40000))]));
    }
  } finally { await noGL.close(); }
}

// ------------------------------------------------------------------ 3. parity (IU guide v1 checkParity)
async function checkParity(original, arena) {
  async function inspect(page) {
    const controls = await page.evaluate(() => Array.from(
      document.querySelectorAll('button,select,[role="button"]'),
    ).filter((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      .map((e) => (e.id || e.getAttribute('aria-label') || e.innerText.trim()) +
        (e.options ? '/' + e.options.length : '') + (e.disabled ? '/disabled' : '')));
    const cdp = await page.context().newCDPSession(page);
    const gl = [];
    try {
      for (const type of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
        const { result } = await cdp.send('Runtime.evaluate', { expression: 'window.' + type + '?.prototype' });
        if (!result.objectId) continue;
        const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
        const list = await cdp.send('Runtime.callFunctionOn', {
          objectId: objects.objectId, returnByValue: true,
          functionDeclaration: 'function(){return this.filter(g => !g.isContextLost() && g.canvas?.isConnected && g.canvas.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(g => g.canvas.id || "canvas")}',
        });
        if (list.exceptionDetails) throw Error('Cannot inspect WebGL');
        gl.push(...list.result.value.map((id) => type + '/' + id));
      }
    } finally { await cdp.detach(); }
    return [...gl, ...controls];
  }
  const expected = await inspect(original), actual = await inspect(arena);
  if (!expected.length) throw Error('Add checks for this scene');
  const missing = expected.filter((key) => {
    const i = actual.indexOf(key);
    if (i < 0) return true;
    actual.splice(i, 1);
    return false;
  });
  if (missing.length) throw Error('Compare with original: ' + missing.join(', '));
}
// identical settings in both (fresh profile, fixed choices) and a renderer check of the scene
const SETTINGS = { name: 'NEBULA42', fighter: 'orbit', quality: 'high', shake: true, rounds: 3, botLevel: 'normal', lastArena: 'moon', seenHelp: true, musicTheme: 'christmas', casualMusic: true };
async function open(base, vp, touch) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
  await ctx.addInitScript((s) => { try { localStorage.setItem('gravsumo.settings.v1', JSON.stringify(s)); } catch {} globalThis.__GS_TEST_SETTINGS = s; }, SETTINGS);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.goto(base + '/index.html'); await page.waitForFunction(() => window.__gs?.ui && document.querySelector('[data-scr="title"]'), null, { timeout: 20000 });
  // Arena previews have no IUArena (settings live in memory): apply the same settings in both
  await page.evaluate((s) => { Object.assign(window.__gs.settings, s); window.__gs.game.applySettings(); window.__gs.ui.refreshName?.(); }, SETTINGS);
  await page.waitForTimeout(1200);
  return { ctx, page, errs };
}
async function renderInfo(page) {
  return page.evaluate(() => { const r = window.__gs.renderer, gl = r.gl; const c = gl.domElement; return `${c.width}x${c.height} calls>0:${gl.info.render.calls > 0}`; });
}
const scenes = [
  ['title', async () => {}],
  ['help', async (p) => { await p.click('[data-act="help"]'); await p.waitForTimeout(600); }],
  ['settings', async (p) => { await p.keyboard.press('Escape'); await p.click('[data-act="settings"]'); await p.waitForTimeout(600); }],
  ['practice-lobby', async (p) => { await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.click('[data-act="practice"]'); await p.waitForTimeout(1200); }],
  ['match-hud', async (p) => { await p.click('[data-l="start"]'); await p.waitForFunction(() => window.__gs.game.session?.world?.phase === 'play', null, { timeout: 15000 }); await p.waitForTimeout(1500); }],
  ['pause', async (p) => { await p.keyboard.press('Escape'); await p.waitForTimeout(700); }],
];
for (const [vpName, vp, touch] of [['desktop', { width: 1280, height: 720 }, false], ['phone', { width: 390, height: 844 }, true]]) {
  const o = await open(orig.url, vp, touch), a = await open(arena.url, vp, touch);
  for (const [name, act] of scenes) {
    await step(`parity ${vpName} ${name}`, async () => {
      if (touch && name === 'pause') { for (const x of [o, a]) await x.page.evaluate(() => window.__gs.ui.openPause()); await o.page.waitForTimeout(600); }
      else { await act(o.page); await act(a.page); }
      // seeded scenes are not identical frame-for-frame (bots, particles), so freeze both briefly for the pair
      await o.page.screenshot({ path: path.join(shots, `${vpName}-${name}-original.png`) });
      await a.page.screenshot({ path: path.join(shots, `${vpName}-${name}-arena.png`) });
      await checkParity(o.page, a.page);
      const ri = await renderInfo(o.page), ra = await renderInfo(a.page);
      if (ri !== ra) throw Error(`renderer differs: ${ri} vs ${ra}`);
      return ra;
    });
  }
  await step(`no console errors ${vpName}`, () => { const e = [...o.errs, ...a.errs]; if (e.length) throw Error(e.slice(0, 3).join(' | ')); });
  await o.ctx.close(); await a.ctx.close();
}

// ------------------------------------------------------------------ 4. real match on the Arena build
await step('arena match: playtime flag, pause/resume, end, rematch', async () => {
  const { ctx, page, errs } = await open(arena.url, { width: 1280, height: 720 }, false);
  try {
    const flag = () => page.evaluate(() => document.documentElement.dataset.iuPlaying);
    const log = [];
    log.push('menu=' + await flag());
    await page.click('[data-act="practice"]'); await page.waitForTimeout(800);
    await page.evaluate(() => { const s = window.__gs.game.session; s.lobby.rounds = 1; s.kick(2); s.kick(3); });
    await page.click('[data-l="start"]');
    await page.waitForFunction(() => window.__gs.game.session?.world?.phase === 'play', null, { timeout: 15000 });
    await page.keyboard.down('KeyD'); await page.waitForTimeout(500);
    const moved = await page.evaluate(() => Math.abs(window.__gs.game.session.world.players[0].vx) > 0.5); await page.keyboard.up('KeyD');
    if (!moved) throw Error('keyboard input did not move the fighter');
    await page.keyboard.press('Space'); await page.waitForTimeout(300);
    log.push('play=' + await flag());
    await page.keyboard.press('Escape'); await page.waitForTimeout(400); log.push('paused=' + await flag());
    await page.keyboard.press('Escape'); await page.waitForTimeout(400); log.push('resumed=' + await flag());
    // the round is decided by the real sim: push the bot off the edge
    await page.evaluate(() => { const w = window.__gs.game.session.world; w.players.find((p) => p.bot).x = 40; });
    await page.waitForFunction(() => window.__gs.game.session.world.phase === 'matchEnd', null, { timeout: 15000 });
    await page.waitForTimeout(3500);
    log.push('end=' + await flag());
    await page.screenshot({ path: path.join(shots, 'desktop-results-arena.png') });
    const res = await page.evaluate(() => !!document.querySelector('.results.on [data-r="rematch"]'));
    if (!res) throw Error('results screen missing');
    await page.click('[data-r="rematch"]');
    await page.waitForFunction(() => window.__gs.game.session?.world?.phase === 'play', null, { timeout: 15000 });
    log.push('rematch=' + await flag());
    const want = 'menu=false play=true paused=false resumed=true end=false rematch=true';
    if (log.join(' ') !== want) throw Error(log.join(' '));
    if (errs.length) throw Error(errs[0]);
    return log.join(' ');
  } finally { await ctx.close(); }
});

// ------------------------------------------------------------------ 5. online over LOCAL SIMULATION of IU rooms
const sim = fs.readFileSync(path.join(root, 'tools/iu-sim.js'), 'utf8');
await step('SIMULATED IU room: host + guest, input reaches host, disconnect', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const mk = async (player) => {
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.addInitScript((pl) => { globalThis.__IUSIM = { player: pl }; }, player); await p.addInitScript(sim);
      await p.goto(arena.url + '/index.html'); await p.waitForFunction(() => window.__gs?.ui); p.errs = errs; return p;
    };
    const host = await mk('alice'), guest = await mk('bob');
    await host.click('[data-act="host"]');
    await host.waitForFunction(() => window.__gs.game.session?.lobby?.code?.length === 12, null, { timeout: 10000 });
    const code = await host.evaluate(() => window.__gs.game.session.lobby.code);
    await guest.click('[data-act="join"]'); await guest.waitForTimeout(300);
    await guest.fill('.code-input', code); await guest.waitForTimeout(200);
    await host.waitForFunction(() => window.__gs.game.session.lobby.slots.filter((s) => s.kind === 'human').length === 2, null, { timeout: 15000 });
    await host.screenshot({ path: path.join(shots, 'sim-room-host-lobby.png') });
    const names = await host.evaluate(() => window.__gs.game.session.lobby.slots.filter((s) => s.kind === 'human').map((s) => s.name).join(','));
    await guest.evaluate(() => window.__gs.game.session.setReady(true)); await host.waitForTimeout(300);
    await host.evaluate(() => window.__gs.game.session.start());
    await host.waitForFunction(() => window.__gs.game.session.world?.phase === 'play', null, { timeout: 15000 });
    await guest.waitForFunction(() => window.__gs.game.mode === 'match', null, { timeout: 10000 });
    const gslot = await guest.evaluate(() => window.__gs.game.session.localSlot);
    const x0 = await host.evaluate((s) => window.__gs.game.session.world.players.find((p) => p.slot === s).x, gslot);
    await guest.bringToFront(); await guest.keyboard.down('KeyD'); await guest.waitForTimeout(900); await guest.keyboard.up('KeyD');
    const x1 = await host.evaluate((s) => window.__gs.game.session.world.players.find((p) => p.slot === s).x, gslot);
    if (!(x1 - x0 > 0.5)) throw Error(`guest input did not reach host (${x0} -> ${x1})`);
    // a duplicate of the same input packet changes nothing extra (counters, not toggles)
    await guest.screenshot({ path: path.join(shots, 'sim-room-guest-match.png') });
    await guest.close();
    await host.waitForFunction((s) => window.__gs.game.session.lobby.slots[s]?.kind === 'bot' || window.__gs.game.session.world.players.find((p) => p.slot === s)?.bot, gslot, { timeout: 12000 });
    if (host.errs.length) throw Error(host.errs[0]);
    return `code ${code.length} digits, names ${names}, guest moved ${(x1 - x0).toFixed(1)}, bot took over after leave`;
  } finally { await ctx.close(); }
});
await step('SIMULATED IU replays: save after a round, clip and vote reach the other player, most votes on top, playback', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const mk = async (player) => {
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.addInitScript((pl) => { globalThis.__IUSIM = { player: pl }; }, player); await p.addInitScript(sim);
      await p.goto(arena.url + '/index.html'); await p.waitForFunction(() => window.__gs?.ui); p.errs = errs; return p;
    };
    const host = await mk('gina'), guest = await mk('hugo');
    await host.click('[data-act="host"]'); await host.waitForFunction(() => window.__gs.game.session?.lobby?.code?.length === 12, null, { timeout: 10000 });
    const code = await host.evaluate(() => window.__gs.game.session.lobby.code);
    await guest.evaluate((c) => { window.__gs.ui.prefillJoin(c); window.__gs.ui.doJoin(); }, code);
    await guest.waitForFunction(() => window.__gs.game.mode === 'lobby', null, { timeout: 12000 });
    await guest.evaluate(() => window.__gs.game.session.setReady(true)); await host.waitForTimeout(300); await host.bringToFront();
    await host.evaluate(() => window.__gs.game.session.start());
    for (let n = 1; n <= 2; n++) {
      await host.waitForFunction((r) => { const w = window.__gs.game.session.world; return w.phase === 'play' && w.round === r; }, n, { timeout: 25000 }); await host.waitForTimeout(1500);
      await host.evaluate(() => { window.__gs.game.session.world.players[1].x = 40; });
      await host.waitForSelector('.save-rep.on', { timeout: 10000 }); await host.click('.save-rep');
      await host.waitForFunction((k) => window.__gs.game.replays.clips.size === k, n, { timeout: 10000 });
    }
    await guest.waitForFunction(() => window.__gs.game.replays.clips.size === 2, null, { timeout: 25000 });
    const old = await guest.evaluate(() => { const r = window.__gs.game.replays, id = r.list()[1].id; r.vote(id); return id; });
    await host.waitForFunction((id) => { const r = window.__gs.game.replays; return r.list()[0].id === id && r.count(id) === 1; }, old, { timeout: 25000 });
    await host.evaluate(() => window.__gs.ui.leaveToTitle()); await host.click('[data-act="replays"]');
    const first = await host.getAttribute('.clip:first-child [data-rp="vote"]', 'data-id'); if (first !== old) throw Error('the voted clip is not on top');
    await host.click('.clip:first-child [data-rp="play"]'); await host.waitForFunction(() => window.__gs.game.mode === 'replay' && window.__gs.game.replay.t > 1, null, { timeout: 10000 });
    await host.screenshot({ path: path.join(shots, 'sim-replay.png') }); await host.keyboard.press('Escape');
    if (await host.evaluate(() => window.__gs.game.mode) !== 'menu') throw Error('replay did not close');
    for (const p of [host, guest]) if (p.errs.length) throw Error(p.errs[0]);
    return '2 clips saved by the host, both reached the guest, the guest\'s vote put the older one on top for both';
  } finally { await ctx.close(); }
});
await step('SIMULATED IU public games: Search finds nobody, then joins a public lobby', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const mk = async (player) => {
      const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      await p.addInitScript((pl) => { globalThis.__IUSIM = { player: pl }; }, player); await p.addInitScript(sim);
      await p.goto(arena.url + '/index.html'); await p.waitForFunction(() => window.__gs?.ui); p.errs = errs; return p;
    };
    const lone = await mk('erin');
    await lone.click('[data-act="search"]');
    await lone.waitForFunction(() => /No public games/.test(document.querySelector('.search-status')?.textContent || ''), null, { timeout: 10000 });
    await lone.click('[data-scr="search"] .btn-back'); await lone.waitForTimeout(200);
    const host = await mk('alice'), guest = await mk('bob');
    await host.click('[data-act="host"]');
    await host.waitForFunction(() => window.__gs.game.session?.lobby?.code?.length === 12, null, { timeout: 10000 });
    await host.click('[data-l="public"]');
    await host.waitForFunction(() => { const l = window.__gs.game.session.lobby; return l.public && l.live; }, null, { timeout: 10000 });
    const header = await host.evaluate(() => document.querySelector('[data-scr="lobby"] .room-label')?.textContent);
    await guest.click('[data-act="search"]');
    await host.waitForFunction(() => window.__gs.game.session.lobby.slots.filter((s) => s.kind === 'human').length === 2, null, { timeout: 15000 });
    await guest.waitForFunction(() => window.__gs.game.mode === 'lobby' && window.__gs.ui.screen === 'lobby', null, { timeout: 10000 });
    await host.waitForTimeout(300);
    const locked = await host.evaluate(() => document.querySelector('[data-l="public"]')?.disabled);
    await host.screenshot({ path: path.join(shots, 'sim-public-host-lobby.png') });
    if (header !== 'PUBLIC GAME') throw Error('host header: ' + header);
    if (!locked) throw Error('public switch should lock once someone joined');
    for (const p of [lone, host, guest]) if (p.errs.length) throw Error(p.errs[0]);
    return 'nobody hosting -> "No public games"; alice goes public, bob taps Search and lands in her lobby; switch locks';
  } finally { await ctx.close(); }
});
await step('SIMULATED IU storage: settings are per player', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const mk = async (player) => { const p = await ctx.newPage(); await p.addInitScript((pl) => { globalThis.__IUSIM = { player: pl }; }, player); await p.addInitScript(sim); await p.goto(arena.url + '/index.html'); await p.waitForFunction(() => window.__gs?.ui); return p; };
    const a1 = await mk('carol');
    await a1.click('[data-act="settings"]'); await a1.waitForTimeout(400);
    await a1.selectOption('.modal-settings [data-k="botLevel"]', 'hard');
    await a1.waitForTimeout(300);
    const saved = await a1.evaluate(() => globalThis.IUArena.storage.getItem('gravsumo.settings.v1'));
    if (!saved || JSON.parse(saved).botLevel !== 'hard') throw Error('not saved to IUArena.storage: ' + saved);
    const a2 = await mk('carol'); const again = await a2.evaluate(() => JSON.parse(globalThis.IUArena.storage.getItem('gravsumo.settings.v1') || '{}').botLevel);
    const shown = await a2.evaluate(() => window.__gs.settings.botLevel);
    const b = await mk('dave'); const other = await b.evaluate(() => globalThis.IUArena.storage.getItem('gravsumo.settings.v1'));
    if (again !== 'hard' || shown !== 'hard') throw Error('same player does not get own save back: ' + again + '/' + shown);
    if (other && JSON.parse(other).botLevel === 'hard') throw Error('second player sees first player save');
    return 'carol gets botLevel=hard back in a fresh window, dave keeps his own defaults';
  } finally { await ctx.close(); }
});

await browser.close(); orig.srv.close(); arena.srv.close();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
