// Sessions: HostSession runs the lobby + authoritative world and streams snapshots;
// ClientSession joins with a room code, mirrors the lobby and renders via ClientSync.
import { NetHost, NetClient, normalizeCode as lanCode } from '../net/peer.js';
import { IUHost, IUClient, normalizeIUCode, seatName } from '../net/iuNet.js';
import { ARENA } from '../core/env.js';
import { myName } from '../core/settings.js';
import { has } from '../core/i18n.js';
const normalizeCode = ARENA ? normalizeIUCode : lanCode;
import { PROTO, SNAP_EVERY, encodeSnapshot, encodeInput, decodeInput } from '../net/protocol.js';
import { ClientSync } from '../net/sync.js';
import { World, DT } from '../sim/world.js';
import { FIGHTERS } from '../data/fighters.js';
import { ARENAS } from '../data/arenas.js';

export const MAX_PLAYERS = 4;
const emptySlot = () => ({ kind: 'empty' });
// Names typed by players on the web version. In IU Arena a name is never taken from a message or a save.
export const cleanName = (n, fallback) => (ARENA ? fallback : (String(n || '').replace(/[^\w \-!?.★♥]/g, '').trim().slice(0, 12) || fallback));

const given = (n, fallback) => (ARENA ? '' : cleanName(n, fallback));
// IU Arena: put names on seats on this device, from IU's roster. l: lobby slots or match players
function nameSeats(l, mine) {
  if (!ARENA || !Array.isArray(l)) return;
  l.forEach((s, i) => {
    if (!s || s.kind === 'empty') return;
    if ((s.slot ?? i) === mine) s.name = myName();
    else if (s.seat !== undefined && s.seat !== null) s.name = seatName(s.seat);
    else if (!/^Bot( [1-4])?$/.test(s.name)) s.name = '';
  });
}
const noNames = (l) => (ARENA ? l.map((s) => (/^Bot( [1-4])?$/.test(s.name) && (s.seat ?? null) === null ? s : { ...s, name: '' })) : l);

class Emitter {
  constructor() { this._h = {}; }
  on(ev, fn) { (this._h[ev] ||= []).push(fn); return this; }
  emit(ev, ...a) { for (const f of this._h[ev] || []) f(...a); }
}

// ------------------------------------------------------------------ HOST
export class HostSession extends Emitter {
  constructor({ name, fighter, offline = false, botLevel = 'normal' }) {
    super();
    this.isHost = true; this.offline = offline; this.localSlot = 0;
    this.lobby = {
      code: null, arena: 'moon', rounds: 5, randomArena: false, public: false, live: false,
      slots: [{ kind: 'human', name: given(name, 'HOST'), fighter: fighter || 'orbit', ready: true, cid: 'host' }, emptySlot(), emptySlot(), emptySlot()],
    };
    this.peerSlot = new Map(); // peerId -> slot
    this.lastSeen = new Map(); // peerId -> ms
    this.watchdog = setInterval(() => { this.checkTimeouts(); if (this.state === 'lobby') this.keepalive(); }, 1000);
    this.inputs = {}; this.queues = {}; this.acks = {}; this.lastSeq = {}; this.evHist = [];
    this.world = null; this.acc = 0; this.tick = 0; this.events = []; this.state = 'lobby';
    this.botLevel = botLevel;
    if (offline) { this.lobby.slots[1] = { kind: 'bot', name: 'Bot', fighter: 'zip', bot: botLevel, ready: true }; }
    else this.openNet();
  }

  openNet() {
    this.net = ARENA ? new IUHost() : new NetHost();
    this.net.on('open', (code, pub) => { this.lobby.code = code; this.lobby.live = true; if (ARENA) { this.lobby.public = !!pub; this.lobby.slots[0].seat = this.net.self; } this.emit('status', 'ready'); this.changed(); })
      .on('seat', (id, seat) => {
        const slot = this.peerSlot.get(id); (this.seats ||= new Map()).set(id, seat); if (slot === undefined) return;
        this.lobby.slots[slot].seat = seat; this.greet(id, slot); this.changed();
      })
      .on('roster', () => this.changed())
      .on('pubTaken', () => { this.lobby.public = false; this.changed(); })
      .on('pubFull', () => { this.lobby.public = false; this.changed(); })
      .on('error', (msg) => this.emit('error', msg))
      // matchmaking hiccups are a notice, not an error: only worth showing while people may be joining
      .on('warn', (msg) => { if (msg && this.state === 'lobby' && msg !== this.lastWarn) this.emit('toast', msg); this.lastWarn = msg; })
      .on('join', () => { /* wait for hello */ })
      .on('data', (id, m) => this.onData(id, m))
      .on('leave', (id) => this.onLeave(id));
    this.emit('status', 'connecting');
    this.net.open();
  }

  onData(id, m) {
    if (!m || typeof m !== 'object') return;
    this.lastSeen.set(id, performance.now());
    if (m.t === 'hello') return this.onHello(id, m);
    if (m.t === 'is') { // several inputs in one message
      if (Array.isArray(m.l)) for (const i of m.l.slice(0, 12)) if (i && typeof i === 'object') this.onData(id, { ...i, t: 'i', b: 1 });
      this.emit('nudge'); return;
    }
    const slot = this.peerSlot.get(id); if (slot === undefined) return;
    if (m.t === 'i') {
      const q = (this.queues[slot] ||= []), inp = decodeInput(m);
      if (inp.seq <= (this.lastSeq[slot] ?? -1)) return; // the fast lane is unordered: drop late/duplicate inputs
      this.lastSeq[slot] = inp.seq;
      q.push(inp);
      const max = m.b ? 10 : 6; if (q.length > max) q.splice(0, q.length - (m.b ? 4 : 2)); // badly behind: skip ahead
    } else if (m.t === 'lobby' && this.state === 'lobby') {
      const s = this.lobby.slots[slot];
      if (m.fighter && FIGHTERS.some((f) => f.id === m.fighter)) s.fighter = m.fighter;
      if (typeof m.ready === 'boolean') s.ready = m.ready;
      if (m.name) s.name = cleanName(m.name, s.name);
      this.changed();
    } else if (m.t === 'ping') this.net.send(id, { t: 'pong', c: m.c });
    else if (REPLAY_MSG.has(m.t)) this.emit('replay', m, id);
  }

  onHello(id, m) {
    if (m.v !== PROTO) { this.net.send(id, { t: 'reject', k: 'net.version', reason: 'Refresh the page on both devices.' }); return; }
    const slots = this.lobby.slots;
    // rejoin: same client id takes its slot back
    let slot = slots.findIndex((s) => s.kind !== 'empty' && s.cid && s.cid === m.cid);
    const moved = slot >= 0 && slots[slot].moving; // followed us into the private room
    if (slot < 0) {
      if (this.state !== 'lobby') { this.net.send(id, { t: 'reject', k: 'net.inMatch' }); return; }
      slot = slots.findIndex((s) => s.kind === 'empty');
      if (slot < 0) slot = slots.findIndex((s) => s.kind === 'bot'); // replace a bot
      if (slot < 0) { this.net.send(id, { t: 'reject', k: 'net.full' }); return; }
      const used = new Set(slots.filter((s) => s.kind !== 'empty').map((s) => s.fighter));
      const fighter = FIGHTERS.find((f) => f.id === m.fighter && !used.has(f.id))?.id || FIGHTERS.find((f) => !used.has(f.id))?.id || 'orbit';
      slots[slot] = { kind: 'human', name: given(m.name, 'P' + (slot + 1)), fighter, ready: false, cid: m.cid };
    } else {
      slots[slot].dropped = slots[slot].moving = false; slots[slot].kind = 'human';
      if (this.world) this.world.setBot(slot, null);
    }
    this.peerSlot.set(id, slot);
    slots[slot].peer = id; if (this.seats?.has(id)) slots[slot].seat = this.seats.get(id); nameSeats(slots, 0);
    this.net.send(id, { t: 'welcome', slot, lobby: this.wireLobby() }); this.emit('peer', id);
    if (this.state !== 'lobby' && this.world) this.net.send(id, { t: 'start', cfg: this.wireCfg(), rejoin: 1 });
    if (!moved) { (this.fresh ||= new Set()).add(id); if (!ARENA || slots[slot].seat !== undefined) this.greet(id, slot); }
    this.changed();
  }

  // "… joined", once we know who it is
  greet(id, slot) { if (!this.fresh?.delete(id)) return; nameSeats(this.lobby.slots, 0); this.emit('toast', { k: 'net.joined', p: { name: this.lobby.slots[slot].name } }); }

  // WebRTC can take 10s+ to notice a vanished peer; clients ping every second, so 4s of silence = gone
  checkTimeouts() {
    const now = performance.now();
    // the host page itself was frozen: guests' pings are still queued, so give everyone a fresh start
    if (now - (this.lastCheck ?? now) > 2500) for (const id of this.lastSeen.keys()) this.lastSeen.set(id, now);
    this.lastCheck = now;
    for (const [id, t] of this.lastSeen) {
      if (now - t > 4000) { this.lastSeen.delete(id); try { this.net?.conns.get(id)?.close(); } catch { /* */ } this.onLeave(id); }
    }
  }

  onLeave(id) {
    this.lastSeen.delete(id);
    const slot = this.peerSlot.get(id); this.peerSlot.delete(id);
    if (slot === undefined) return;
    const s = this.lobby.slots[slot];
    this.emit('toast', { k: 'net.gone', p: { name: s.name } });
    if (this.state === 'lobby') this.lobby.slots[slot] = emptySlot();
    else { s.dropped = true; this.world?.setBot(slot, 'normal'); delete this.queues[slot]; }
    this.changed();
  }

  publicLobby() {
    return { ...this.lobby, slots: this.lobby.slots.map(({ peer, ...s }) => s) };
  }
  wireCfg() { return { ...this.matchCfg, players: noNames(this.matchCfg.players) }; }
  keepalive() { this.net?.broadcast({ t: 'ka' }); }
  wireLobby() { const l = this.publicLobby(); return { ...l, slots: noNames(l.slots) }; }
  changed() {
    nameSeats(this.lobby.slots, 0); nameSeats(this.matchCfg?.players, 0);
    this.emit('lobby', this.publicLobby()); this.net?.broadcast({ t: 'lobby', lobby: this.wireLobby() });
  }

  // ---- lobby controls (host only)
  setMine(patch) { Object.assign(this.lobby.slots[0], patch); this.changed(); }
  setFighter(f) { this.setMine({ fighter: f }); }
  setArena(a) { this.lobby.arena = a; this.changed(); }
  // Public game: shows up in "Search for games". Wi-Fi/web: a public slot on the matchmaking server,
  // the code still works. IU Arena: the lobby moves into IU's public pool (only before anyone joins).
  setPublic(on) {
    if (this.offline || !this.net) return false;
    on = !!on;
    if (ARENA) {
      if (!this.net.setPublic(on)) return false;
      if (!on && this.peerSlot.size) this.holdSeats();
      this.lobby.public = on; this.lobby.live = false; this.lobby.code = null;
    } else { this.net.setPublic(on, () => this.publicInfo()); this.lobby.public = on; }
    this.changed(); return true;
  }
  // Guests are on their way to the new private room: keep their seats, and free the ones who never arrive
  holdSeats() {
    for (const slot of this.peerSlot.values()) { const s = this.lobby.slots[slot]; if (s.kind === 'human') { s.moving = true; s.peer = null; } }
    this.peerSlot.clear(); this.lastSeen.clear();
    clearTimeout(this.seatT);
    this.seatT = setTimeout(() => {
      if (this.closed) return; let n = 0;
      this.lobby.slots.forEach((s, i) => { if (s.moving) { this.emit('toast', { k: 'net.gone', p: { name: s.name } }); this.lobby.slots[i] = emptySlot(); n++; } });
      if (n) this.changed();
    }, 20000);
  }
  publicInfo() {
    const l = this.lobby, h = l.slots[0];
    return { v: PROTO, code: l.code, host: h.name, fighter: h.fighter, players: l.slots.filter((s) => s.kind !== 'empty').length,
      arena: l.randomArena ? 'random' : l.arena, state: this.state === 'lobby' ? 'lobby' : 'match' };
  }
  setRounds(n) { this.lobby.rounds = n; this.changed(); }
  setRandomArena(v) { this.lobby.randomArena = v; this.changed(); }
  addBot(slot, level = this.botLevel) {
    const s = this.lobby.slots[slot]; if (!s || s.kind !== 'empty') return;
    const used = new Set(this.lobby.slots.filter((x) => x.kind !== 'empty').map((x) => x.fighter));
    const fighter = FIGHTERS.find((f) => !used.has(f.id))?.id || FIGHTERS[slot % FIGHTERS.length].id;
    this.lobby.slots[slot] = { kind: 'bot', name: 'Bot', fighter, bot: level, ready: true };
    this.changed();
  }
  cycleBot(slot) {
    const s = this.lobby.slots[slot]; if (!s || s.kind !== 'bot') return;
    const order = ['easy', 'normal', 'hard'];
    const i = order.indexOf(s.bot);
    if (i === order.length - 1) this.lobby.slots[slot] = emptySlot(); else s.bot = order[i + 1];
    this.changed();
  }
  cycleBotFighter(slot, dir = 1) {
    const s = this.lobby.slots[slot]; if (!s || s.kind !== 'bot') return;
    const i = FIGHTERS.findIndex((f) => f.id === s.fighter);
    s.fighter = FIGHTERS[(i + dir + FIGHTERS.length) % FIGHTERS.length].id; this.changed();
  }
  kick(slot) {
    const s = this.lobby.slots[slot]; if (!s || slot === 0) return;
    if (s.kind === 'human' && s.peer) this.net?.kick(s.peer);
    this.lobby.slots[slot] = emptySlot(); this.changed();
  }
  canStart() {
    const filled = this.lobby.slots.filter((s) => s.kind !== 'empty');
    return filled.length >= 2 && filled.every((s) => (s.ready && !s.moving) || s.kind === 'bot');
  }

  start() {
    if (!this.canStart()) return false;
    const arena = this.lobby.randomArena ? ARENAS[Math.floor(Math.random() * ARENAS.length)].id : this.lobby.arena;
    const players = [];
    this.lobby.slots.forEach((s, slot) => { if (s.kind !== 'empty') players.push({ slot, fighter: s.fighter, name: s.kind === 'bot' ? `Bot ${slot + 1}` : s.name, bot: s.kind === 'bot' ? s.bot : (s.dropped ? 'normal' : null), ...(ARENA && s.kind !== 'bot' ? { seat: s.seat ?? null } : {}) }); });
    nameSeats(players, 0);
    this.matchCfg = { arena, roundsToWin: this.lobby.rounds, players, seed: (Math.random() * 1e9) | 0 };
    this.world = new World(this.matchCfg);
    this.state = 'match'; this.acc = 0; this.tick = 0; this.events = [];
    this.queues = {}; this.inputs = {}; this.acks = {}; this.lastSeq = {}; this.evHist = [];
    this.net?.broadcast({ t: 'start', cfg: this.wireCfg() });
    this.emit('start', this.matchCfg, this.localSlot);
    return true;
  }

  backToLobby() {
    this.state = 'lobby'; this.world = null;
    for (const s of this.lobby.slots) { if (s.kind === 'human' && s.cid !== 'host') s.ready = false; if (s.dropped) Object.assign(s, emptySlot()); }
    this.lobby.slots = this.lobby.slots.map((s) => (s.dropped ? emptySlot() : s));
    this.net?.broadcast({ t: 'end' });
    this.emit('end');
    this.changed();
  }

  // ---- per-frame: run sim, stream snapshots. localInputFn() samples the host's own controller.
  update(dt, localInputFn) {
    if (this.state !== 'match' || !this.world) return [];
    if (this.paused) return [];
    const w = this.world;
    this.acc += dt * w.timeScale;
    const out = [];
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      this.prev = w.players.map((p) => ({ x: p.x, y: p.y, z: p.z, face: p.face }));
      const inputs = { [this.localSlot]: localInputFn() };
      for (const slot in this.queues) {
        const q = this.queues[slot];
        if (q.length) this.inputs[slot] = q.shift();
        if (this.inputs[slot]) { inputs[slot] = this.inputs[slot]; this.acks[slot] = this.inputs[slot].seq; }
      }
      w.tick(inputs);
      const evs = w.drainEvents();
      this.events.push(...evs); out.push(...evs);
      this.tick++;
      if (this.net && this.tick % SNAP_EVERY === 0) {
        // on a lossy link (the unreliable fast lane) every snapshot repeats the last few snapshots' events,
        // so one lost packet never loses a hit or KO; the guest plays each event id once
        const hist = this.net.lossy ? this.evHist : [];
        const evs = hist.length ? [].concat(...hist, this.events) : this.events;
        const snap = encodeSnapshot(w, this.tick, this.acks, evs, performance.now()); snap.g = this.matchCfg.seed; // which match it belongs to
        if (this.net.broadcastFast) this.net.broadcastFast(snap); else this.net.broadcast(snap);
        if (this.net.lossy) { this.evHist.push(this.events); if (this.evHist.length > 4) this.evHist.shift(); }
        this.events = [];
      }
      this.acc -= DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    if (!this.net) this.events = [];
    return out;
  }

  // interpolated render state for the host's own screen
  view() {
    const w = this.world; if (!w) return null;
    const a = Math.min(1, this.acc / DT), prev = this.prev || [];
    return {
      phase: w.phase, phaseT: w.phaseT, roundT: w.roundT, round: w.round, sd: w.suddenDeath,
      roundWinner: w.roundWinner, matchWinner: w.matchWinner, scores: w.scores, timeScale: w.timeScale,
      arena: { r: w.S.r, angle: w.S.angle, bridge: w.S.bridge, bridgeWarn: w.S.bridgeWarn },
      players: w.players.map((p, i) => {
        const q = prev[i] || p;
        return { ...p, st: undefined, x: q.x + (p.x - q.x) * a, y: q.y + (p.y - q.y) * a, z: q.z + (p.z - q.z) * a };
      }),
      powerups: w.powerups, asteroids: w.asteroids, wells: w.wells, objs: w.objs,
    };
  }

  close() { clearInterval(this.watchdog); clearTimeout(this.seatT); this.net?.close(); this.closed = true; }
}

const REPLAY_MSG = new Set(['rv', 'rq', 'rc']); // saved clips and votes (replays.js)

// ------------------------------------------------------------------ CLIENT
export class ClientSession extends Emitter {
  constructor({ code, name, fighter, cid, pub = false }) {
    super();
    this.isHost = false; this.code = pub ? '' : normalizeCode(code); this.pub = pub;
    this.name = name; this.fighter = fighter; this.cid = cid;
    this.localSlot = -1; this.lobby = null; this.sync = null; this.state = 'connecting';
    this.acc = 0; this.rtt = 0;
    this.net = ARENA ? new IUClient() : new NetClient();
    this.net.on('open', () => { this.net.send({ t: 'hello', v: PROTO, ...(ARENA ? {} : { name }), fighter, cid }); this.emit('status', 'joined'); })
      .on('roster', () => { if (!this.lobby) return; nameSeats(this.lobby.slots, this.localSlot); nameSeats(this.matchCfg?.players, this.localSlot); this.emit('lobby', this.lobby); })
      .on('data', (m) => this.onData(m))
      .on('close', () => { if (!this.closed) { this.emit('error', this.byeReason || 'net.lost'); } })
      .on('error', (msg) => this.emit('error', msg));
    this.emit('status', 'connecting');
    if (pub) this.net.connectPublic(); else this.net.connect(this.code);
    this.lastHeard = performance.now();
    this.lastTick = performance.now();
    this.pingTimer = setInterval(() => {
      const now = performance.now();
      // this page itself was frozen (busy start-up, hidden tab, slow phone): the host's messages are still
      // queued, so don't blame the host; restart the silence clock
      if (now - this.lastTick > 2500) this.lastHeard = now;
      this.lastTick = now;
      this.net.send({ t: 'ping', c: now });
      if (this.state !== 'connecting' && !this.moving && now - this.lastHeard > 5000 && !this.closed) { this.emit('error', this.byeReason || 'net.lost'); this.close(); }
    }, 1000);
  }

  onData(m) {
    if (!m || typeof m !== 'object') return;
    this.lastHeard = performance.now();
    switch (m.t) {
      case 's': if (m.g !== undefined && m.g !== this.matchCfg?.seed) break; if (this.sync) this.sync.push(m); break;
      case 'move': // the host made this public game private (IU Arena): follow to the new room
        if (this.state !== 'lobby' || !this.net.move || normalizeCode(m.code).length !== 12) break;
        this.moving = true; this.pub = false; this.code = normalizeCode(m.code); this.emit('toast', 'net.moved'); this.net.move(this.code); break;
      case 'welcome': this.moving = false; this.localSlot = m.slot; nameSeats(m.lobby?.slots, m.slot); this.lobby = m.lobby; this.state = 'lobby'; this.emit('lobby', m.lobby); this.emit('peer'); break;
      case 'rv': case 'rq': case 'rc': this.emit('replay', m); break; // saved clips and votes
      case 'lobby': {
        // quick taps: ignore the host's answer to an earlier pick until it knows the latest one, or we'd flick back
        const me = m.lobby?.slots?.[this.localSlot];
        if (me && this.pickT) { if (me.fighter === this.fighter || performance.now() - this.pickT > 2000) this.pickT = 0; else me.fighter = this.fighter; }
        nameSeats(m.lobby?.slots, this.localSlot); this.lobby = m.lobby; this.emit('lobby', m.lobby); break;
      }
      case 'start': nameSeats(m.cfg?.players, this.localSlot); this.matchCfg = m.cfg; this.sync = new ClientSync(m.cfg, this.localSlot); this.state = 'match'; this.emit('start', m.cfg, this.localSlot); break;
      case 'end': this.state = 'lobby'; this.sync = null; this.emit('end'); break;
      case 'reject': this.byeReason = /^net\./.test(m.k) && has(m.k) ? m.k : 'net.version'; this.emit('error', this.byeReason); // codes only, never the other device's text
        this.close(); break;
      case 'bye': this.byeReason = m.reason === 'kicked' ? 'net.kicked' : 'net.hostLeft'; break;
      case 'pong': this.rtt = performance.now() - m.c; this.emit('ping', this.rtt); break;
    }
  }

  // Through IU's rooms inputs go three to a message; a button press goes out at once
  sendInput(pk) {
    if (!this.net.bundle) { if (this.net.sendFast) this.net.sendFast(pk); else this.net.send(pk); return; }
    const l = (this.outbox ||= []), was = this.lastPk; this.lastPk = pk; l.push(pk);
    if (l.length < this.net.bundle && was && was.p === pk.p && was.d === pk.d && was.a === pk.a && was.m === pk.m) return;
    this.net.send({ t: 'is', l }); this.outbox = [];
  }

  setFighter(f) { this.fighter = f; this.pickT = performance.now(); this.net.send({ t: 'lobby', fighter: f }); }
  setReady(r) { this.net.send({ t: 'lobby', ready: r }); }
  setName(n) { this.net.send({ t: 'lobby', name: n }); }

  update(dt, localInputFn) {
    if (this.state !== 'match' || !this.sync) return [];
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      const inp = localInputFn();
      const pk = encodeInput(inp);
      this.sendInput(pk);
      this.sync.stepLocal(inp);
      this.acc -= DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    const { view, events } = this.sync.frame(dt);
    this._view = view;
    return events;
  }
  view() { return this._view; }

  close() { this.closed = true; clearInterval(this.pingTimer); this.net.close(); }
}
