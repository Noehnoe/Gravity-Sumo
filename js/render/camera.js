// Dynamic framing camera with trauma shake, zoom punch, cinematic modes.
import * as THREE from 'three';
import { damp, dampAngle, wrapAngle, clamp, lerp } from '../core/util.js';

// with a mouse the menu rests zoomed out, and pointing somewhere zooms in to the normal size there
const HOVER = !globalThis.matchMedia?.('(hover: none)').matches;
export class CameraRig {
  constructor(camera) {
    this.cam = camera;
    this.target = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.dist = 24; this.elev = 0.8; this.yaw = 0; this.trauma = 0; this.punch = 0;
    this.mode = 'game'; this.t = 0; this.shakeOn = true;
    this.cine = null; this.orbit = 0;
    this.pos = new THREE.Vector3(0, 20, 20);
    this.lookAt = new THREE.Vector3();
  }
  shake(a) { if (this.shakeOn) this.trauma = Math.min(1, this.trauma + a); }
  kick(a) { this.punch = Math.min(1.5, this.punch + a); }

  // focus: array of {x,z,w}, arenaR: current radius, local: own player pos or null
  update(dt, focus, arenaR, opts = {}) {
    this.t += dt;
    const aspect = this.cam.aspect;
    let cx = 0, cz = 0, wsum = 0;
    for (const f of focus) { cx += f.x * f.w; cz += f.z * f.w; wsum += f.w; }
    if (wsum > 0) { cx /= wsum; cz /= wsum; }
    let spread = 0;
    for (const f of focus) spread = Math.max(spread, Math.hypot(f.x - cx, f.z - cz));
    // blend toward arena centre so the stage stays readable
    const bc = opts.center || { x: 0, z: 0 };
    cx = lerp(bc.x, cx, 0.4); cz = lerp(bc.z, cz, 0.4);
    if (opts.local) { cx = lerp(cx, opts.local.x, 0.12); cz = lerp(cz, opts.local.z, 0.12); }
    // portrait screens need to back off more
    const fit = aspect < 1 ? 1 / Math.max(aspect, 0.45) * 0.8 : aspect < 1.4 ? 1.12 : 1;
    let dist = clamp(Math.max(spread * 2.3 + 6.5, arenaR * (opts.wide ? 2.15 : 1.95)) * fit, 12, 64);
    let elev = this.elev, yaw = this.yaw;
    let tx = cx, ty = -0.6, tz = cz + 1.8; // aim a little low + near so the island under the near rim is in frame

    // mouse position over the menus (-1..1, smoothed): the menu camera leans and zooms toward it
    const pt = this.pointerT || { x: 0, y: 0 }; this.pointer = this.pointer || { x: 0, y: 0 };
    this.pointer.x = damp(this.pointer.x, this.mode === 'game' ? 0 : pt.x, 2.6, dt); this.pointer.y = damp(this.pointer.y, this.mode === 'game' ? 0 : pt.y, 2.6, dt);
    const px = this.pointer.x, py = this.pointer.y;
    if (this.mode === 'cine' && this.cine) {
      // slow orbit close-up on a point (final KO / victory)
      this.orbit += dt * (this.cine.spin ?? 0.35);
      tx = this.cine.x; ty = this.cine.y ?? 0.6; tz = this.cine.z;
      dist = this.cine.dist ?? 9; elev = this.cine.elev ?? 0.42; yaw = this.orbit;
    } else if (this.mode === 'menu') {
      // no circling by itself: only the mouse moves the view. Coming from elsewhere it swings back to the front without a jump
      if (this.prevMode === 'select') this.orbit = wrapAngle((this.yawS ?? 0) - px * 0.32);
      this.orbit *= Math.exp(-dt * 1.6);
      tx = 0; ty = 0; tz = 0; dist = (opts.menuDist ?? (HOVER ? 42 : 30)) * fit; elev = 0.55 + py * 0.14; yaw = this.orbit + px * 0.32;
      // look toward the spot under the mouse (across the screen plane) and dolly in on it
      tx += Math.cos(yaw) * px * 2.4; tz -= Math.sin(yaw) * px * 2.4; ty -= py * 1.2;
      dist *= 1 - 0.07 * Math.min(1, Math.hypot(px, py));
    } else if (this.mode === 'select') {
      // fighter framed left of centre on landscape (UI panel on the right), upper half on portrait
      const port = opts.portrait;
      tx = (opts.selX ?? 0) + (port ? 0 : 2.3) + px * 0.45; ty = (port ? -0.9 : 0.15) - py * 0.3; tz = opts.selZ ?? 0; dist = port ? 10.5 : 8.2; elev = 0.16 + py * 0.05; yaw = px * 0.1;
    }
    this.prevMode = this.mode;
    // literal zoom on the mouse: the picture is magnified around the exact spot under the pointer
    // (that spot stays put while everything else spreads out from it)
    const want = this.mode === 'menu' && (pt.x || pt.y) ? 1.38 : 1; this.zoom = damp(this.zoom ?? 1, want, 2.4, dt);
    const rate = this.mode === 'game' ? 3.2 : this.mode === 'select' ? 3.4 : 2.2;
    this.target.x = damp(this.target.x, tx, rate, dt); this.target.y = damp(this.target.y, ty, rate, dt); this.target.z = damp(this.target.z, tz, rate, dt);
    this.dist = damp(this.dist, dist, this.mode === 'game' ? 1.8 : 2.4, dt);
    this.elevS = damp(this.elevS ?? elev, elev, 2.5, dt);
    // orbit angles accumulate in menus / cinematics; always return by the SHORTEST way round
    // (plain damping unwound every accumulated lap = the camera spinning around mid-fight)
    this.orbit = wrapAngle(this.orbit);
    this.yawS = this.mode === 'game' || this.mode === 'select' ? dampAngle(wrapAngle(this.yawS ?? 0), yaw, this.mode === 'select' ? 3.4 : 2, dt) : wrapAngle(yaw);

    this.punch = damp(this.punch, 0, 6, dt);
    const d = this.dist * (1 - this.punch * 0.12);
    const y = Math.sin(this.elevS) * d, h = Math.cos(this.elevS) * d;
    this.pos.set(this.target.x + Math.sin(this.yawS) * h, this.target.y + y, this.target.z + Math.cos(this.yawS) * h);
    // gentle handheld sway
    const sway = this.mode === 'game' ? 0.12 : 0.05;
    this.pos.x += Math.sin(this.t * 0.37) * sway; this.pos.y += Math.sin(this.t * 0.51) * sway;

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma;
    const n = (s) => Math.sin(this.t * 37 * s + s * 10) * 0.5 + Math.sin(this.t * 61 * s + s * 3) * 0.5;
    this.cam.position.set(this.pos.x + n(1.1) * sh * 0.9, this.pos.y + n(1.7) * sh * 0.9, this.pos.z + n(2.3) * sh * 0.9);
    this.lookAt.copy(this.target);
    this.cam.lookAt(this.lookAt);
    this.cam.rotateZ(n(3.1) * sh * 0.05);
    const Z = this.zoom ?? 1;
    if (Z > 1.002) { const k = 1 - 1 / Z, A = this.cam.aspect; this.cam.setViewOffset(A, 1, clamp((px + 1) / 2, 0, 1) * A * k, clamp((py + 1) / 2, 0, 1) * k, A / Z, 1 / Z); }
    else if (this.cam.view?.enabled) this.cam.clearViewOffset();
  }
}
