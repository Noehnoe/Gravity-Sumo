// Browsers prepare the drawing code for each new kind of panel (blur, glow, gradient, clipped text) the first time
// it appears, and that stalls everything for up to half a second. So while the game is still loading, nearly
// invisible copies of every screen are put on the page for a moment; afterwards the real ones open instantly.
export function warmUI(root, extra) {
  if (document.body.classList.contains('lowfx')) return Promise.resolve();
  const st = document.createElement('style'), stage = document.createElement('div'); stage.className = 'warm'; stage.setAttribute('aria-hidden', 'true'); stage.inert = true;
  // hover looks can't be triggered from code: repeat every :hover rule for the .wh class
  let css = '.warm{position:fixed;inset:0;z-index:0;overflow:clip;opacity:.012;pointer-events:none}.warm *{pointer-events:none!important;transition:none!important}.warm .scr,.warm .modal{opacity:1!important;visibility:visible!important}';
  for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } for (const r of rules) if (r.selectorText?.includes(':hover')) css += r.cssText.replaceAll(':hover', '.wh'); }
  st.textContent = css; document.head.appendChild(st); document.body.appendChild(stage);
  const add = (n) => { for (const e of [n, ...n.querySelectorAll('*')]) { for (const a of ['id', 'data-iu-start', 'data-act', 'data-l', 'data-m', 'data-k', 'data-bind', 'data-t', 'data-tl', 'data-iu-i18n']) e.removeAttribute(a); if (e.matches('button, .arena, .chip')) e.classList.add('wh'); } n.classList.add('on'); stage.replaceChildren(n); };
  const jobs = [...root.querySelectorAll('.scr, .modal')].map((e) => () => { const c = e.cloneNode(true); extra(c); add(c); });
  const frame = () => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); });
  return (async () => { for (const j of jobs) { try { j(); } catch (e) { console.warn('warm', e); } await frame(); await frame(); } stage.remove(); st.remove(); })();
}
