// Updates a piece of the page in place. Setting innerHTML again throws every element away, so all entrance
// animations replay and the whole panel seems to refresh; patch() only touches what differs from last time.
// An element with a data-key is swapped for a new one when its key changes (a different player took the seat).
const last = new WeakMap(); // element -> { html, tree } as last written
const parse = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
const own = (n) => [...n.childNodes].filter((c) => !(c.nodeType === 1 && c.classList.contains('spot'))); // the hover glow is added by uifx.js

export function patch(el, html) {
  const was = last.get(el);
  if (was?.html === html) return false;
  const tree = parse(html);
  if (!was) el.replaceChildren(tree.cloneNode(true)); else kids(el, was.tree, tree);
  last.set(el, { html, tree });
  return true;
}
function kids(live, was, now) {
  const L = own(live), W = [...was.childNodes], N = [...now.childNodes];
  if (L.length !== W.length) { live.replaceChildren(...N.map((n) => n.cloneNode(true))); return; }
  for (let i = 0; i < Math.max(W.length, N.length); i++) {
    const l = L[i], w = W[i], n = N[i];
    if (!n) l.remove();
    else if (!w) live.appendChild(n.cloneNode(true));
    else if (w.nodeName !== n.nodeName || (n.nodeType === 1 && w.getAttribute('data-key') !== n.getAttribute('data-key'))) l.replaceWith(n.cloneNode(true));
    else if (n.nodeType !== 1) { if (w.nodeValue !== n.nodeValue) l.nodeValue = n.nodeValue; }
    else { attrs(l, w, n); kids(l, w, n); }
  }
}
function attrs(l, w, n) {
  for (const { name } of w.attributes) if (!n.hasAttribute(name)) l.removeAttribute(name);
  for (const { name, value } of n.attributes) {
    if (w.getAttribute(name) === value) continue;
    if (name === 'class') { const a = new Set(value.split(/\s+/)); for (const c of w.classList) if (!a.has(c)) l.classList.remove(c); for (const c of a) if (c) l.classList.add(c); } // keeps classes added while running
    else l.setAttribute(name, value);
  }
}
