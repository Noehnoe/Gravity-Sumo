// Renders a studio-lit portrait of every fighter into a small 2D canvas, then the UI copies it into
// <canvas data-por> slots with paintPortraits(). No image URLs are built or loaded.
import * as THREE from 'three';
import { FIGHTERS } from '../data/fighters.js';
import { createFighterView } from './fighters/index.js';

const cache = {};
// One fighter at a time, spread over idle moments after page load (see main.js), so the page never
// freezes; a portrait the UI asks for before its turn is drawn on the spot.
let studio = null;
function openStudio(size) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  let r;
  try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); }
  catch { return null; }
  r.setPixelRatio(1); r.setSize(size, size, false);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xb9a8ff, 0x1a0830, 1.1));
  const key = new THREE.DirectionalLight(0xfff2e6, 3.2); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7a5cff, 3.5); rim.position.set(4, 2, -4); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xff3fa4, 2); rim2.position.set(-4, 1, -3); scene.add(rim2);
  return { r, scene, canvas, cam: new THREE.PerspectiveCamera(30, 1, 0.1, 50) };
}
// Shaders are compiled in the background first, so drawing a portrait never holds up the page.
async function renderOne(def) {
  if (cache[def.id]) return;
  studio ||= openStudio(256);
  if (!studio) { cache[def.id] = ''; return; }
  const { r, scene, canvas, cam } = studio;
  const v = createFighterView(def.id, { lights: false });
  v.shadow.visible = false; v.ring.visible = false; v.groundGlow.visible = false; v.aura.visible = false;
  v.yaw = 0.35; v.yawG.rotation.y = -0.4;
  v.update(0.016, { x: 0, y: 0, z: 0, vx: 0, vz: 0, face: Math.PI / 2 - 0.4, state: 'alive', pulseCd: 0, dashCd: 0 }, {});
  v.yawG.rotation.y = -0.4;
  if (v.mouths) v.setMouth('grin');
  scene.add(v.root);
  const box = new THREE.Box3().setFromObject(v.body);
  const c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3());
  const d = Math.max(h.x, h.y, h.z) * 2.1;
  cam.position.set(c.x + d * 0.18, c.y + d * 0.12, c.z + d); cam.lookAt(c.x, c.y - h.y * 0.02, c.z);
  try { await r.compileAsync(scene, cam); } catch { /* compiled while drawing instead */ }
  r.setClearColor(0x000000, 0); r.clear();
  r.render(scene, cam);
  const snap = document.createElement('canvas'); snap.width = snap.height = canvas.width;
  snap.getContext('2d').drawImage(canvas, 0, 0);
  cache[def.id] = snap;
  scene.remove(v.root); v.dispose(); paintPortraits(document);
  if (FIGHTERS.every((f) => cache[f.id] !== undefined)) { r.dispose(); r.forceContextLoss(); studio = null; }
}
// A portrait the UI wants before its turn jumps the queue; its slot is filled the moment it is ready.
const wanted = []; let running = null;
export const portrait = (id) => { if (cache[id] === undefined) { if (!wanted.includes(id)) wanted.push(id); renderPortraits(0); } return cache[id] || null; };
// Markup for a portrait slot; paintPortraits(root) fills it after the HTML is inserted.
export const portraitSlot = (id) => `<canvas class="por" width="256" height="256" data-por="${id}"></canvas>`;
export function paintPortraits(root) {
  for (const c of root.querySelectorAll('canvas[data-por]')) {
    const src = portrait(c.dataset.por);
    if (!src || c.dataset.painted === c.dataset.por) continue;
    const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
    c.dataset.painted = c.dataset.por;
  }
}
export function renderPortraits(gap = 150) {
  return (running ||= (async () => {
    for (;;) {
      const id = wanted.shift(), next = id ? FIGHTERS.find((f) => f.id === id) : FIGHTERS.find((f) => cache[f.id] === undefined);
      if (!next) { if (!wanted.length) break; continue; }
      try { await renderOne(next); } catch (e) { console.warn('portrait', e); cache[next.id] = ''; }
      if (!wanted.length) await new Promise((r) => setTimeout(r, gap));
    }
    running = null;
  })());
}
