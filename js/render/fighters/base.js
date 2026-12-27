// Shared fighter rig: transform hierarchy, spring animation, expressive face,
// status effects (heavy/shield/blink/overcharge), ground ring with cooldown arcs.
import * as THREE from 'three';
import { Spring, damp, dampAngle, clamp, lerp, TAU } from '../../core/util.js';
import { pose, DANCE_TIME } from './dances.js';
import { neonMat, glowMat, stdMat, blobShadowTexture, softTexture, GLSL_NOISE } from '../materials.js';

const RING_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const RING_FS = /* glsl */`
uniform vec3 uC; uniform vec3 uAC; uniform float uPulse, uDash, uAbil, uCharge, uLocal, uTime, uAlpha, uR;
varying vec2 vUv;
#define PI 3.14159265
float sq(float x){ return x * x; }
float arc(float r, float r0, float w){ return exp(-sq((r - r0) / w)); }
void main(){
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p); float a = atan(p.x, -p.y + 1e-5) / (2.0 * PI) + 0.5; // 0..1 clockwise from front
  float base = arc(r, 0.62, 0.025) * 0.9;
  vec3 col = uC * base;
  if (uLocal > 0.5) {
    // pulse readiness (outer arc), dash readiness (inner arc)
    float pr = step(a, uPulse); float ready = step(0.999, uPulse);
    col += uC * arc(r, 0.8, 0.035) * (0.25 + pr * (0.9 + ready * (0.6 + 0.4 * sin(uTime * 6.0))));
    float dr = step(a, uDash);
    col += vec3(1.0) * arc(r, 0.71, 0.018) * (0.12 + dr * 0.7);
    // signature ability readiness (outermost, fighter colour) with a sparkling sweep when ready
    float ar = step(a, uAbil); float ardy = step(0.999, uAbil);
    col += uAC * arc(r, 0.9, 0.022) * (0.12 + ar * (0.7 + ardy * (0.5 + 0.5 * sin(uTime * 4.0 + a * 25.0))));
  }
  // charge: filling disc + bright rim
  float ch = uCharge;
  col += uC * (1.0 - smoothstep(ch * 0.62 - 0.08, ch * 0.62, r)) * ch * 0.35;
  col += uC * arc(r, ch * 0.62, 0.03) * ch * 1.6;
  gl_FragColor = vec4(col * uAlpha, 1.0);
}`;

const SHIELD_FS = /* glsl */`
${GLSL_NOISE}
uniform vec3 uC; uniform float uTime, uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  float f = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 2.2);
  vec3 p = vP * 3.0; vec2 h = vec2(atan(p.z, p.x + 1e-5) * 3.0, p.y * 2.0);
  float hex = smoothstep(0.42, 0.5, abs(fract(h.x) - 0.5) + abs(fract(h.y + floor(h.x) * 0.5) - 0.5) * 0.6);
  float wave = 0.5 + 0.5 * sin(vP.y * 10.0 - uTime * 4.0);
  gl_FragColor = vec4(uC * (f * 1.4 + hex * 0.25 * wave + 0.04) * uA, 1.0);
}`;

// tapered, bevelled brow block: thick at the inner end, thinner and slightly dropped at the outer end
function browSlab(len, h, d) {
  const g = new THREE.BoxGeometry(len, h, d, 4, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / len + 0.5; p.setY(i, p.getY(i) * (1.15 - x * 0.45) - x * h * 0.18); p.setZ(i, p.getZ(i) * (1.05 - x * 0.3)); }
  g.computeVertexNormals(); return g;
}

export class FighterView {
  constructor(def, opts = {}) {
    this.def = def; this.opts = opts;
    this.color = new THREE.Color(def.color); this.glow = new THREE.Color(def.glow);
    this.slotColor = new THREE.Color(opts.slotColor ?? def.color);
    this.root = new THREE.Group();
    this.yawG = new THREE.Group(); this.root.add(this.yawG);
    this.stretchG = new THREE.Group(); this.yawG.add(this.stretchG);
    this.body = new THREE.Group(); this.stretchG.add(this.body);
    this.mats = [];
    this.t = Math.random() * 10; this.blinkT = 2 + Math.random() * 3; this.blink = 0;
    this.sq = new Spring(1, 320, 13); this.stretch = new Spring(0, 260, 16);
    this.leanX = new Spring(0, 140, 11); this.leanZ = new Spring(0, 140, 11); this.hop = new Spring(0, 240, 12);
    this.spinY = new Spring(0, 90, 10); this.tumble = 0; this.tumbleAxis = new THREE.Vector3(1, 0, 0);
    this.yaw = 0; this.exp = { open: 1, scale: 1, pupil: 1, brow: 0, browY: 0, look: new THREE.Vector2() };
    this.mouthKind = 'smile'; this.lookT = 0; this.lookTarget = new THREE.Vector2();
    this.hover = def.hover ?? 0.02; this.R = 0.9;
    this.visible = true; this.flash = 0;
    this.prevV = new THREE.Vector2(); this.accelL = new THREE.Vector2();

    this.build();
    this.buildGloves();
    this.buildCommon();
  }

  // ---- helpers for subclasses
  mat(o) { const m = neonMat(o); this.mats.push(m); return m; }
  add(mesh, parent = this.body) { mesh.castShadow = true; parent.add(mesh); return mesh; }

  // Build eyes/brows/mouth on a group at the front of the body.
  makeFace(o) {
    const f = new THREE.Group();
    f.position.set(0, o.y, o.z); f.rotation.x = o.tilt ?? 0;
    this.body.add(f); this.face = f; this.faceO = o;
    const size = o.size ?? 0.17, sp = o.spacing ?? 0.27;
    const style = o.style ?? 'classic';
    const white = style === 'glow' ? glowMat(o.eyeColor ?? 0xffffff, o.eyeGlow ?? 3) : neonMat({ color: o.eyeColor ?? 0xffffff, roughness: 0.15, emissive: o.eyeColor ?? 0xffffff, emissiveIntensity: o.eyeGlow ?? 0.55, rim: 0xffffff, rimStrength: 0.2 });
    // pupilGlow = a hot glowing core instead of a dark pupil (ember eyes)
    const pupilM = o.pupilGlow ? glowMat(o.pupilGlow, o.pupilGlowI ?? 3) : stdMat({ color: o.pupilColor ?? 0x0a0614, roughness: 0.2, metalness: 0.2 });
    const shineM = glowMat(0xffffff, 4);
    this.eyes = [];
    const eyeGeo = new THREE.SphereGeometry(1, 28, 20);
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(s * sp, 0, 0); g.rotation.y = s * (o.curve ?? 0.28);
      const lid = new THREE.Group(); g.add(lid);
      const w = new THREE.Mesh(eyeGeo, white); w.scale.set(size, size * (o.tall ?? 1.25), size * 0.45); lid.add(w);
      let pupil = null, shine = null, eyelid = null, iris = null;
      if (o.lidMat) { // heavy upper lid: a hemisphere shell just outside the eye, slanted down towards the nose = a glare
        const lp = new THREE.Group(); lp.scale.set(size * 1.1, size * (o.tall ?? 1.25) * 1.1, size * 0.45 * 1.35); lid.add(lp);
        eyelid = new THREE.Mesh(_lidGeo || (_lidGeo = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2)), o.lidMat);
        eyelid.rotation.order = 'ZXY'; eyelid.rotation.z = s * (o.lidTilt ?? 0.38); eyelid.rotation.x = o.lidDrop ?? -0.5; lp.add(eyelid);
        if (o.lidLine) { // dark lash line along the lid edge
          const ll = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 6, 40, Math.PI), o.lidLine); ll.rotation.x = Math.PI / 2; ll.scale.set(1, 1, 0.6); eyelid.add(ll);
        }
      }
      if (style === 'classic' || o.pupils) {
        pupil = new THREE.Mesh(eyeGeo, pupilM); pupil.scale.set(size * 0.55, size * 0.7 * (o.tall ?? 1.25) / 1.25, size * 0.3); pupil.position.z = size * (style === 'glow' ? 0.36 : 0.3); lid.add(pupil);
        if (o.iris) { // coloured iris behind the pupil: gives the eye depth and colour without blooming white
          iris = new THREE.Mesh(eyeGeo, neonMat({ color: o.iris, roughness: 0.25, emissive: o.iris, emissiveIntensity: o.irisGlow ?? 0.7, rim: 0xffffff, rimStrength: 0.15 }));
          iris.scale.set(size * 0.66, size * 0.7 * (o.tall ?? 1.25) / 1.25 * 1.08, size * 0.3); iris.position.z = size * 0.26; lid.add(iris);
          pupil.position.z = size * 0.36;
        }
        if (o.shine !== false) {
          shine = new THREE.Mesh(eyeGeo, shineM); shine.scale.setScalar(size * 0.17); shine.position.set(-size * 0.22, size * 0.32, size * 0.5); lid.add(shine);
          const s2 = new THREE.Mesh(eyeGeo, shineM); s2.scale.setScalar(size * 0.075); s2.position.set(size * 0.2, -size * 0.18, size * 0.5); lid.add(s2); // small second catch-light
        }
      }
      // brow
      let brow = null;
      if (o.brows !== false) {
        const bt = o.browThick ?? 1;
        const slab = o.browShape === 'slab'; // angular chunk (rock / metal) instead of a soft capsule
        brow = new THREE.Mesh(slab ? browSlab(size * 1.45 * (o.browLen ?? 1), size * 0.34 * bt, size * 0.4) : new THREE.CapsuleGeometry(size * 0.16 * bt, size * 1.1 * (o.browLen ?? 1), 4, 10), o.browMat ?? pupilM);
        brow.rotation.z = slab ? 0 : Math.PI / 2; if (slab) brow.scale.x = s; /* thick end towards the nose on both sides */ brow.position.set(0, size * (o.browY ?? 1.75), size * 0.1); brow.scale.z = o.browFlat ?? 1;
        const bg = new THREE.Group(); bg.add(brow); g.add(bg); brow = bg;
      }
      f.add(g);
      this.eyes.push({ g, lid, w, pupil, shine, brow, s, eyelid, iris });
    }
    // mouths
    const mm = stdMat({ color: o.mouthColor ?? 0x12051c, roughness: 0.4, emissive: o.mouthGlow ?? 0x000000, emissiveIntensity: 1 });
    const tongue = stdMat({ color: 0xff5a8a, roughness: 0.5 });
    const mw = o.mouthW ?? 0.13, my = o.mouthY ?? -0.24;
    const mouths = {};
    const smile = new THREE.Mesh(new THREE.TorusGeometry(mw, mw * (o.mouthThick ?? 0.2), 10, 28, Math.PI), mm); smile.rotation.z = Math.PI; smile.scale.z = o.mouthThick ? 0.45 : 1; mouths.smile = smile;
    const frown = new THREE.Mesh(new THREE.TorusGeometry(mw * 0.8, mw * 0.18, 8, 24, Math.PI), mm); frown.position.y = -mw * 0.5; mouths.frown = frown;
    const o_ = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mm); o_.scale.set(mw * 0.55, mw * 0.75, mw * 0.3); mouths.o = o_;
    const grit = new THREE.Group();
    const gb = new THREE.Mesh(new THREE.CapsuleGeometry(mw * 0.3, mw * 1.3, 4, 10), mm); gb.rotation.z = Math.PI / 2; gb.scale.set(1, 1, 0.5); grit.add(gb);
    const teeth = new THREE.Mesh(new THREE.BoxGeometry(mw * 1.5, mw * 0.12, mw * 0.2), glowMat(0xffffff, 1.4)); teeth.position.z = mw * 0.12; grit.add(teeth);
    mouths.grit = grit;
    const grin = new THREE.Group();
    const gd = new THREE.Mesh(new THREE.CircleGeometry(mw * 1.05, 24, Math.PI, Math.PI), mm); grin.add(gd);
    const tg = new THREE.Mesh(new THREE.CircleGeometry(mw * 0.55, 16, Math.PI, Math.PI), tongue); tg.position.set(0, -mw * 0.45, 0.005); tg.scale.y = 0.6; grin.add(tg);
    mouths.grin = grin;
    const flat = new THREE.Mesh(new THREE.CapsuleGeometry(mw * 0.15, mw * 1.1, 4, 8), mm); flat.rotation.z = Math.PI / 2; mouths.flat = flat;
    const smirk = new THREE.Group(); // lopsided confident half-smile
    const sk = new THREE.Mesh(new THREE.TorusGeometry(mw, mw * (o.mouthThick ?? 0.2), 10, 28, Math.PI * 0.62), mm);
    sk.rotation.z = Math.PI * 1.3; sk.scale.z = o.mouthThick ? 0.45 : 1; sk.position.set(-mw * 0.32, mw * 0.55, 0); smirk.add(sk);
    if (o.fang) { // a single tough little fang at the raised corner
      const fg = new THREE.Mesh(new THREE.ConeGeometry(mw * 0.16, mw * 0.36, 8), glowMat(o.fang === true ? 0xffffff : o.fang, 1.2));
      fg.rotation.z = Math.PI; fg.position.set(mw * 0.36, -mw * 0.06, mw * 0.05); smirk.add(fg);
    }
    mouths.smirk = smirk;
    this.mouthG = new THREE.Group(); this.mouthG.position.set(0, my, o.mouthZ ?? 0.02); f.add(this.mouthG);
    if (o.mouth === false) this.mouthG.visible = false;
    for (const k in mouths) { mouths[k].visible = k === 'smile'; this.mouthG.add(mouths[k]); }
    this.mouths = mouths;
    // happy ^ ^ eyes for celebrations
    this.happyEyes = [];
    for (const e of this.eyes) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(size * 0.85, size * 0.22, 8, 20, Math.PI), style === 'glow' ? white : pupilM);
      h.position.y = -size * 0.3; h.visible = false; e.g.add(h); this.happyEyes.push(h);
    }
    // X eyes for KO
    this.xEyes = [];
    for (const e of this.eyes) {
      const x = new THREE.Group();
      for (const r of [0.785, -0.785]) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(size * 0.16, size * 1.6, 4, 8), style === 'glow' ? white : pupilM); b.rotation.z = r; x.add(b); }
      x.visible = false; e.g.add(x); this.xEyes.push(x);
    }
  }

  setMouth(k) {
    if (!this.mouths || this.mouthKind === k) return;
    this.mouths[this.mouthKind].visible = false; this.mouthKind = k; this.mouths[k].visible = true;
    this.mouthG.scale.setScalar(1.35); // pop
  }

  buildCommon() {
    // contact shadow
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; sh.renderOrder = 2;
    sh.scale.setScalar(this.R * 2.6); this.root.add(sh); this.shadow = sh;
    // ground ring (slot colour + cooldown arcs)
    this.ringMat = new THREE.ShaderMaterial({
      vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: this.slotColor.clone().multiplyScalar(1.6) }, uPulse: { value: 1 }, uDash: { value: 1 }, uAbil: { value: 1 }, uAC: { value: this.glow.clone().multiplyScalar(1.4) }, uCharge: { value: 0 }, uLocal: { value: this.opts.local ? 1 : 0 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uR: { value: 1 } },
    });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.renderOrder = 3; ring.scale.setScalar(this.R * 3.4);
    this.root.add(ring); this.ring = ring;
    // light spill
    if (this.opts.lights) {
      const l = new THREE.PointLight(this.glow, 5, 7, 2); l.position.y = 1.3; this.root.add(l); this.pl = l;
    }
    // ground glow
    const gg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softTexture(), color: this.glow.clone().multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    gg.rotation.x = -Math.PI / 2; gg.position.y = 0.04; gg.scale.setScalar(this.R * 4.5); gg.renderOrder = 2; this.root.add(gg); this.groundGlow = gg;
    // shield bubble
    this.shieldMat = new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: SHIELD_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(0x7fd8ff) }, uTime: { value: 0 }, uA: { value: 0 } },
    });
    this.shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(this.R * 1.45, 40, 28), this.shieldMat);
    this.shieldMesh.position.y = this.R * 0.95; this.shieldMesh.visible = false; this.root.add(this.shieldMesh);
    // overcharge / blink auras
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: this.glow.clone().multiplyScalar(1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
    this.aura.scale.setScalar(this.R * 4); this.aura.position.y = this.R; this.root.add(this.aura);
    this.mats.forEach((m) => { m.userData.baseColor = m.color.clone(); m.userData.baseMetal = m.metalness; m.userData.baseRough = m.roughness; });
  }

  // floating gloves for the dances, only for fighters without arms; hidden the rest of the time
  buildGloves() {
    this.dancePose = { hands: [{}, {}] };
    if (this.arms || this.fists) return;
    const skin = neonMat({ color: 0xffffff, emissive: this.def.glow, emissiveIntensity: 0.12, roughness: 0.4, rim: this.def.glow, rimStrength: 1.1 });
    const cuffM = neonMat({ color: this.def.color, emissive: this.def.glow, emissiveIntensity: 0.9, roughness: 0.35, rim: this.def.glow });
    this.gloves = [-1, 1].map((s) => {
      const g = new THREE.Group(); g.visible = false;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 14), skin); palm.scale.set(1, 1.08, 0.85); palm.castShadow = true; g.add(palm);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.1, 4, 10), skin); thumb.position.set(-s * 0.17, 0.05, 0.05); thumb.rotation.z = s * 0.7; g.add(thumb);
      const point = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.16, 4, 10), skin); point.position.set(0, 0.23, 0.02); g.add(point);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.05, 10, 24), cuffM); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.16; g.add(cuff);
      this.body.add(g); return g;
    });
  }

  // ------------------------------------------------------------------ events
  onEvent(type, d = {}) {
    if (type === 'pulse' || type === 'dash' || type === 'hit' || type === 'ko') this.emoteT = 0; // real moves cut a dance short
    if (type === 'pulse') { this.sq.kick(d.c > 0.05 ? 7 + d.c * 6 : 5); this.sq.value = 0.72 - d.c * 0.12; this.hop.kick(3 + d.c * 3); this.setMouth('grin'); this.mouthHold = 0.35; }
    else if (type === 'dash') { this.stretch.kick(9); this.sq.kick(-2); }
    else if (type === 'hit') {
      // d.dx,d.dz = direction pushed (world)
      const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
      const lx = d.dx * c - d.dz * s, lz = d.dx * s + d.dz * c;
      const k = clamp(d.f / 10, 0.3, 2.2);
      this.leanZ.kick(-lx * 9 * k); this.leanX.kick(lz * 9 * k);
      this.sq.kick(-6 * k); this.flash = Math.min(1, 0.6 + k * 0.3);
      this.hurtT = 0.45; this.spinY.kick((Math.random() - 0.5) * 14 * k);
    } else if (type === 'land') { this.sq.kick(-5); }
    else if (type === 'pickup') { this.hop.kick(6); this.sq.kick(4); this.setMouth('grin'); this.mouthHold = 0.6; this.flash = 0.5; }
    else if (type === 'ko') { this.tumbleAxis.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(); }
    else if (type === 'spawn') { this.sq.snap(0.2); this.sq.kick(14); this.hop.kick(4); this.tumble = 0; this.visible = true; }
    this.onEventExtra?.(type, d);
  }

  // ------------------------------------------------------------------ update
  emote(id) { this.emoteT = DANCE_TIME; this.emoteId = id; this.stompN = -1; }

  update(dt, s, ctx) {
    this.t += dt;
    const R = this.R;
    // ---- visibility / transform
    const out = s.state === 'out';
    // Hide by children, never the root: the root holds this fighter's point light, and changing the
    // number of visible lights forces every lit shader to recompile (a big hitch on each KO).
    if (out !== this.wasOut) { this.wasOut = out; for (const c of this.root.children) if (c !== this.pl) c.visible = !out; }
    if (out) { if (this.pl) this.pl.intensity = 0; return; }
    this.root.position.set(s.x, s.y, s.z);
    const falling = s.state === 'falling';

    // ---- local-space velocity & acceleration for lean
    const showing = this.emoteT > 0 && Math.hypot(s.vx, s.vz) < 1.5; // dancing on the spot: perform for the camera
    const yawTarget = showing ? 0 : Math.PI / 2 - s.face;
    this.yaw = dampAngle(this.yaw, yawTarget, falling ? 2 : 12, dt);
    this.yawG.rotation.y = this.yaw + this.spinY.update(dt) * 0.05;
    const c = Math.cos(-this.yaw), sn = Math.sin(-this.yaw);
    const lvx = s.vx * c - s.vz * sn, lvz = s.vx * sn + s.vz * c;
    const ax = (lvx - this.prevV.x) / Math.max(dt, 1e-3), az = (lvz - this.prevV.y) / Math.max(dt, 1e-3);
    this.prevV.set(lvx, lvz);
    this.accelL.x = damp(this.accelL.x, clamp(ax, -80, 80), 10, dt); this.accelL.y = damp(this.accelL.y, clamp(az, -80, 80), 10, dt);
    const speed = Math.hypot(s.vx, s.vz);
    this.leanX.target = clamp(lvz * 0.035 + this.accelL.y * 0.004, -0.5, 0.5);
    this.leanZ.target = clamp(-lvx * 0.035 - this.accelL.x * 0.004, -0.5, 0.5);

    // ---- squash/stretch & bob
    const breathe = Math.sin(this.t * 2.4) * 0.025;
    const moveBob = Math.abs(Math.sin(this.t * 11)) * clamp(speed / 7, 0, 1) * 0.12;
    let sqT = 1 + breathe;
    if (s.charging) sqT = 0.86 - s.charge * 0.1 + Math.sin(this.t * 60) * 0.02 * s.charge;
    if (s.heavyT > 0) sqT *= 0.92;
    this.sq.target = sqT;
    const sq = this.sq.update(dt);
    const st = this.stretch.update(dt);
    this.stretchG.scale.set(1 - st * 0.04, 1 - st * 0.03, 1 + st * 0.08);
    const hop = this.hop.update(dt);
    const sxz = 1 / Math.sqrt(Math.max(0.3, sq));
    this.body.scale.set(sxz, sq, sxz);
    this.body.position.y = this.hover + moveBob + Math.max(0, hop) * 0.06;
    this.body.rotation.x = this.leanX.update(dt); this.body.rotation.z = this.leanZ.update(dt);

    // charge shake
    if (s.charging) { const a = 0.025 + s.charge * 0.045; this.body.position.x = (Math.random() - 0.5) * a; this.body.position.z = (Math.random() - 0.5) * a; }
    else { this.body.position.x = 0; this.body.position.z = 0; }

    // ---- falling tumble
    if (falling) {
      this.tumble += dt * (4 + s.fallT * 4);
      this.body.rotation.x += this.tumble * this.tumbleAxis.z; this.body.rotation.z += this.tumble * this.tumbleAxis.x;
      const k = clamp(1 - s.fallT * 0.35, 0.4, 1); this.yawG.scale.setScalar(k);
    } else { this.yawG.scale.setScalar(1); this.tumble = 0; }

    // ---- emote dances (keys 1-4) and the celebration
    this.body.rotation.y = 0;
    if (falling || s.charging) this.emoteT = 0;
    this.emoteT = Math.max(0, (this.emoteT || 0) - dt);
    const emo = this.emo = this.emoteT > 0 ? this.emoteId : 0;
    if (emo) this.danceStep(emo, s, ctx);
    else if (s.celebrate) this.dance?.(dt, this.t);
    this.danceK = damp(this.danceK || 0, emo && this.emoteT > 0.25 ? 1 : 0, 14, dt);

    // ---- face
    if (this.eyes) this.updateFace(dt, s, falling);

    // ---- hit flash
    this.flash = Math.max(0, this.flash - dt * 4);
    const fl = this.flash * this.flash * 2.5;
    const over = s.over ? 0.25 + 0.2 * Math.sin(this.t * 30) : 0;
    for (const m of this.mats) {
      m.userData.uFlash.value.setRGB(fl + over * this.glow.r, fl + over * this.glow.g, fl + over * this.glow.b);
      // heavy = metallic chrome tint
      const hv = s.heavyT > 0 ? Math.min(1, s.heavyT * 3) : 0;
      if (m.userData.baseColor) {
        m.metalness = lerp(m.userData.baseMetal, 1, hv * 0.85); m.roughness = lerp(m.userData.baseRough, 0.18, hv);
        m.color.copy(m.userData.baseColor).lerp(_steel, hv * 0.55);
      }
    }

    // ---- ground elements
    const ground = !falling;
    this.shadow.visible = ground; this.ring.visible = ground && !s.hideRing; this.groundGlow.visible = ground;
    const lift = this.body.position.y;
    this.shadow.position.y = 0.03 - s.y; this.shadow.scale.setScalar(R * 2.6 * (1 - lift * 0.4));
    this.shadow.material.opacity = 0.85 - lift * 0.8;
    const ru = this.ringMat.uniforms;
    ru.uTime.value = this.t; ru.uCharge.value = s.charging ? s.charge : 0;
    ru.uPulse.value = 1 - clamp(s.pulseCd / (s.pulseMax || 1), 0, 1);
    ru.uDash.value = 1 - clamp(s.dashCd / (s.dashMax || 1), 0, 1);
    ru.uAbil.value = (s.abilT || 0) > 0 ? 1 : 1 - clamp((s.abilCd || 0) / (this.def.abilityCd || 8), 0, 1);
    ru.uAlpha.value = s.dim ? 0.35 : 1;
    this.groundGlow.material.opacity = 0.65 + (s.charging ? s.charge * 0.8 : 0) + this.flash * 0.5;
    if (this.pl) this.pl.intensity = (5 + (s.charging ? s.charge * 10 : 0) + this.flash * 12) * (falling ? Math.max(0, 1 - s.fallT) : 1);

    // ---- status effects
    this.shieldMesh.visible = !!s.shield;
    if (s.shield) { this.shieldMat.uniforms.uTime.value = this.t; this.shieldMat.uniforms.uA.value = damp(this.shieldMat.uniforms.uA.value, 1, 6, dt); this.shieldMesh.rotation.y += dt; }
    else this.shieldMat.uniforms.uA.value = 0;
    const auraT = s.over ? 0.7 + 0.3 * Math.sin(this.t * 20) : s.blink ? 0.45 + 0.25 * Math.sin(this.t * 8) : 0;
    this.aura.material.opacity = damp(this.aura.material.opacity, auraT, 8, dt);
    if (s.blink) this.aura.material.color.setRGB(1.2, 0.6, 2.2); else this.aura.material.color.copy(this.glow).multiplyScalar(1.5);

    // ---- particles
    const fx = ctx.fx;
    if (fx) {
      if (s.dashT > 0 || speed > 9) { for (let i = 0; i < 2; i++) fx.p(s.x + (Math.random() - 0.5) * R, s.y + R * (0.4 + Math.random()), s.z + (Math.random() - 0.5) * R, -s.vx * 0.1, 0.3, -s.vz * 0.1, this.def.glow, 0.35, 0.35, { drag: 2, bright: 1.4, sizeEnd: 0.05 }); }
      if (s.charging) fx.charge(s.x, s.z, this.def.glow, s.charge, (s.pullR || 5) * 0.8);
      if (falling) fx.p(s.x, s.y + R, s.z, (Math.random() - 0.5), 1, (Math.random() - 0.5), this.def.glow, 0.5 + s.fallT * 0.3, 0.5, { drag: 1, bright: 2, sizeEnd: 0 });
      if (s.over && Math.random() < 0.5) { const a = Math.random() * TAU; fx.p(s.x + Math.cos(a) * R * 1.2, s.y + R * (0.3 + Math.random() * 1.4), s.z + Math.sin(a) * R * 1.2, 0, 2, 0, 0xffffff, 0.15, 0.25, { bright: 3 }); }
      if (s.blink && Math.random() < 0.35) { const a = Math.random() * TAU; fx.p(s.x + Math.cos(a) * R, s.y + R * Math.random() * 2, s.z + Math.sin(a) * R, 0, 0.8, 0, 0xc080ff, 0.2, 0.6, { bright: 2.5 }); }
      if (s.heavyT > 0 && speed > 2 && Math.random() < 0.3) fx.dust(s.x, s.z, 0x8899aa, 1, 1.2);
    }
    this.updateExtra?.(dt, s, ctx);
    this.danceHands();
  }

  danceStep(id, s, ctx) {
    const t = DANCE_TIME - this.emoteT, k = Math.min(1, t * 8, this.emoteT * 5), o = pose(id, t, this.dancePose), b = this.body, R = this.R;
    const sq = 1 + (o.sq - 1) * k, w = 1 / Math.sqrt(sq); b.scale.x *= w; b.scale.z *= w; b.scale.y *= sq;
    b.rotation.z += o.rz * k; b.rotation.y = id === 3 ? o.ry : o.ry * k;
    b.position.x += o.x * k; b.position.y += o.y * k;
    if (o.rx) { // flip around the middle of the body, not the feet
      b.rotation.x += o.rx; const h = R * 1.0; b.position.y += h * (1 - Math.cos(o.rx)); b.position.z -= h * Math.sin(o.rx);
    }
    if (o.stomp >= 0 && o.stomp !== this.stompN) { // each stomp lands with a puff of dust
      this.stompN = o.stomp;
      const side = o.side * Math.cos(this.yaw) * R * 0.8, dz = -o.side * Math.sin(this.yaw) * R * 0.8;
      ctx?.fx?.dust(s.x - side, s.z - dz, 0xb9a8d8, 8, 3);
    }
    if (id === 1 && ctx?.fx && Math.random() < 0.25) { const a = Math.random() * TAU; ctx.fx.p(s.x + Math.cos(a) * R * 1.3, s.y + R * (0.6 + Math.random() * 1.6), s.z + Math.sin(a) * R * 1.3, 0, 0.9, 0, [0xff3fa4, 0x2ef2ff, 0xffd23f][(Math.random() * 3) | 0], 0.16, 0.6, { bright: 2.4 }); }
  }
  // runs after updateExtra so the dance has the last word on the hands
  danceHands() {
    const k = this.danceK, H = this.dancePose.hands;
    if (this.gloves) { const on = k > 0.02; for (const g of this.gloves) g.visible = on; }
    if (k <= 0.02 || H[0].x === undefined) return;
    const R = this.R, own = this.fists || this.arms;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, h = H[i], g = this.gloves ? this.gloves[i] : own[i].g || own[i].sh;
      if (this.gloves || this.fists) {
        const x = s * h.x * R * (this.fists ? 1.2 : 1.08), y = h.y * R, z = h.z * R;
        if (this.gloves) { g.position.set(x, y, z); g.scale.setScalar(k * 1.15); g.rotation.set(h.sw * 0.5, 0, -s * (1.5 - h.up * 1.2)); }
        else { g.position.x = lerp(g.position.x, x, k); g.position.y = lerp(g.position.y, y, k); g.position.z = lerp(g.position.z, z, k); }
      } else { g.rotation.x = lerp(g.rotation.x, h.sw, k); g.rotation.z = lerp(g.rotation.z, s * (0.35 + h.up * 2.1), k); }
    }
  }

  updateFace(dt, s, falling) {
    // choose expression
    const fo = this.faceO;
    let open = fo.restOpen ?? 1, scale = 1, pupil = 1, brow = fo.restBrow ?? 0, browY = 0, mouth = fo.restMouth ?? 'smile';
    const nearEdge = s.edge !== undefined && s.edge < 1.6 && !falling;
    this.hurtT = Math.max(0, (this.hurtT || 0) - dt);
    this.mouthHold = Math.max(0, (this.mouthHold || 0) - dt);
    if (falling) { open = 1; scale = 1.3; pupil = 0.55; brow = -0.35; browY = 0.06; mouth = 'o'; }
    else if (this.hurtT > 0) { open = 0.25; scale = 1.0; brow = 0.4; mouth = 'grit'; }
    else if (s.charging) { open = 0.55 - s.charge * 0.2; brow = 0.5; browY = -0.03; mouth = 'grit'; }
    else if (nearEdge) { open = 1; scale = 1.18; pupil = 0.7; brow = -0.3; browY = 0.04; mouth = 'o'; }
    else if (s.sad) { open = 0.6; brow = -0.45; mouth = 'frown'; }
    else if (s.dashT > 0) { open = 0.7; brow = 0.3; mouth = 'flat'; }
    if (this.mouthHold > 0 && !falling) mouth = this.mouthKind;
    const em = this.emo || 0;
    if (em === 4) { open = 0.45; brow = 0.7; browY = -0.04; mouth = 'grit'; }
    if (s.celebrate || em === 1 || em === 2 || em === 3) mouth = 'grin';
    this.setMouth(mouth);
    this.mouthG.scale.setScalar(damp(this.mouthG.scale.x, 1, 12, dt));

    // blink
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 1; this.blinkT = 1.8 + Math.random() * 3.5; if (Math.random() < 0.15) this.blinkT = 0.18; }
    this.blink = Math.max(0, this.blink - dt * 9);
    const blinkK = this.blink > 0 ? Math.abs(Math.sin(this.blink * Math.PI)) : 0;

    // look direction: toward movement, occasionally glance around
    this.lookT -= dt;
    if (this.lookT <= 0) { this.lookT = 0.8 + Math.random() * 2; this.lookTarget.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6); }
    const sp = Math.hypot(s.vx, s.vz);
    const lx = sp > 1 ? clamp(this.prevV.x / 7, -1, 1) : this.lookTarget.x, ly = sp > 1 ? -0.1 : this.lookTarget.y;
    const e = this.exp;
    e.open = damp(e.open, open, 18, dt); e.scale = damp(e.scale, scale, 14, dt); e.pupil = damp(e.pupil, pupil, 14, dt);
    e.brow = damp(e.brow, brow, 14, dt); e.browY = damp(e.browY, browY, 14, dt);
    e.look.x = damp(e.look.x, falling ? Math.sin(this.t * 20) * 0.8 : lx, 10, dt); e.look.y = damp(e.look.y, falling ? 0.6 : ly, 10, dt);
    const sz = this.faceO.size ?? 0.17;
    const happy = !!s.celebrate || this.emo === 1 || (this.emo === 3 && this.danceK > 0.5), ko = falling && s.fallT > 0.5;
    this.eyes.forEach((ey, i) => {
      ey.lid.visible = !happy && !ko;
      this.happyEyes[i].visible = happy; this.xEyes[i].visible = ko;
      ey.lid.scale.set(e.scale, Math.max(0.06, e.open * (1 - blinkK)) * e.scale, e.scale);
      if (ey.pupil) {
        const lk = this.faceO.lookRange ?? 0.35; ey.pupil.position.x = e.look.x * sz * lk; ey.pupil.position.y = e.look.y * sz * lk * (this.faceO.tall ?? 1.25) / 1.25;
        const ps = fo.pupilSize ?? 1, py = fo.pupilGlow ? (fo.tall ?? 1.25) / 1.25 : 1;
        ey.pupil.scale.set(sz * 0.55 * e.pupil * ps * (fo.pupilSlit ?? 1), sz * 0.7 * e.pupil * ps * py, sz * 0.3);
        if (ey.iris) { ey.iris.position.x = ey.pupil.position.x * 0.85; ey.iris.position.y = ey.pupil.position.y * 0.85; }
      }
      if (ey.brow) { ey.brow.rotation.z = ey.s * e.brow; ey.brow.position.y = e.browY; } // + = inner ends down (angry)
      if (ey.eyelid) ey.eyelid.rotation.x = (fo.lidDrop ?? -0.5) + clamp(e.brow - (fo.restBrow ?? 0), -0.6, 0.6) * 0.35;
    });
  }

  dispose() {
    this.root.traverse((o) => { o.geometry?.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
    this.root.removeFromParent();
  }
}
const _steel = new THREE.Color(0xb8c4d0);
let _lidGeo = null;
