// IU Arena transport: same host-authoritative protocol as net/peer.js, carried over IU rooms
// (iu.join + iu.Peer) instead of the public PeerJS broker. Used only in the Arena build.
import { iu, iuName } from '../core/env.js';

const MODE = 'sumo', LIMIT = 4;
// Public games: IU rooms cannot be listed, so a public lobby sits in IU's matchmaking pool for this
// mode and "Search for games" joins that pool (IU puts you in a public lobby that has space).
const PUB_MODE = 'sumo-public';
const HOST_PREFIX = 'gsh-';
const hostPeerId = (playerId) => HOST_PREFIX + 'p' + String(playerId).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
const NO_PUBLIC = 'net.none';
// IU room codes are 12 hex digits from iu.roomCode()
export const normalizeIUCode = (c) => (c || '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 12);
export const onlineAvailable = () => { const a = iu(); return !!(a && a.join && a.Peer); };
const unavailable = 'net.notYet';
const parse = (m) => { if (typeof m !== 'string') return m; try { return JSON.parse(m); } catch { return null; } };
const pack = (m) => JSON.stringify(m);
const sid = () => Math.random().toString(36).slice(2, 10);

// Who is who: names come only from IU's own roster (seat id -> playerName), never from what another device
// says about itself. Leavers stay known so "… disconnected" can still name them.
const names = new Map();
export const seatName = (id) => names.get(String(id)) || '';
const noteNames = (room) => { for (const p of room?.players || []) if (p && p.id !== undefined) names.set(String(p.id), iuName(p.playerName)); };

// IU listeners are registered once; each room attempt swaps in its own callbacks.
let cur = null, hooked = false, leftAt = -1e9;
function enterRoom(opts, onRoom, onOffline, onError, onMessage = null) {
  const a = iu();
  cur = { onRoom, onOffline, onError, onMessage };
  if (!hooked) {
    hooked = true;
    a.on?.('room', (r) => { noteNames(r); cur?.onRoom(r); });
    // IU reports 'offline' after we leave a room on purpose (e.g. switching Private -> Public): not a lost connection
    a.on?.('offline', () => { if (performance.now() - leftAt > 4000) cur?.onOffline(); });
    a.on?.('roomError', (e) => cur?.onError(e));
    a.on?.('message', (m) => cur?.onMessage?.(m));
  }
  a.join(opts);
}
function leaveRoom() {
  cur = null; leftAt = performance.now();
  try { iu()?.leave?.(); } catch { /* already gone */ }
}

// The replay exchange: everyone who has the REPLAYS screen open sits in one public IU room and swaps
// saved clips and votes, without having to play together. IU fills rooms of up to 16 players.
export class IUReplayRoom {
  constructor({ onData, onPeer, onCount }) { this.o = { onData, onPeer, onCount }; this.met = new Set(); this.inside = false; }
  open() {
    const a = iu(); if (!onlineAvailable() || !a.send || !a.sendTo) return false;
    try {
      enterRoom({ mode: 'sumo-replays', limit: 16 }, (room) => {
        if (this.closed || !room) return;
        this.self = room.self; const ids = (room.players || []).map((p) => p?.id).filter((id) => id !== undefined && id !== room.self);
        for (const id of [...this.met]) if (!ids.includes(id)) this.met.delete(id);
        if (!this.inside) { this.inside = true; for (const id of ids) this.met.add(id); if (ids.length) this.o.onPeer(); } // to everyone at once
        else for (const id of ids) this.meet(id);
        this.o.onCount(ids.length);
      }, () => { this.inside = false; this.met.clear(); if (!this.closed) this.o.onCount(-1); }, // IU reconnects by itself
      () => { this.inside = false; if (!this.closed) this.o.onCount(-1); },
      (m) => { const d = m && parse(m.data); if (this.closed || !d || typeof d !== 'object' || m.from === undefined || m.from === this.self) return; this.meet(m.from); this.o.onData(d, m.from); });
    } catch { return false; }
    return true;
  }
  meet(id) { if (!this.met.has(id)) { this.met.add(id); this.o.onPeer(id); } }
  send(msg, to) { if (!this.inside) return; try { if (to === undefined) iu().send(msg); else iu().sendTo(to, msg); } catch { /* left or reconnecting */ } }
  close() { if (this.closed) return; this.closed = true; leaveRoom(); }
}

export class IUHost {
  constructor() { this.conns = new Map(); this.handlers = {}; this.code = null; this.peer = null; this.said = new Map(); this.sent = new Map(); }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  open(pub = false, code = '') {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu();
    this.pub = pub; this.moving = false;
    this.code = pub ? '' : code || normalizeIUCode(a.roomCode());
    let opened = false;
    let peerOpen = false;
    const attempt = (this.attempt = (this.attempt || 0) + 1);
    // The match runs on the host's device, so once the room is up an IU hiccup is a notice (guests
    // pause on their side and IU reconnects), never a reason to end the host's game.
    enterRoom(pub ? { mode: PUB_MODE, limit: LIMIT } : { mode: MODE, limit: LIMIT, code: this.code }, (room) => {
      if (attempt !== this.attempt) return;
      if (pub && !opened && room && room.host !== undefined && room.host !== room.self) {
        // IU placed us in a public lobby someone else already hosts: go back to a private room
        this.emit('warn', 'net.pubTaken');
        this.emit('pubTaken'); leaveRoom(); this.open(false); return;
      }
      if (opened) { // back after an offline spell (or the roster changed): same room, restore the peer link
        this.emit('warn', null); this.emit('roster');
        try { if (this.peer && this.peer.disconnected !== false) this.peer.reconnect?.(); } catch { /* still reconnecting */ }
        return;
      }
      opened = true; this.self = room?.self;
      const peer = new a.Peer(pub ? hostPeerId(room?.self ?? a.playerId) : HOST_PREFIX + this.code);
      this.peer = peer;
      peer.on('open', () => { if (peerOpen) { this.emit('warn', null); return; } peerOpen = true; this.emit('open', this.code, pub); });
      peer.on('connection', (conn) => this.accept(conn));
      peer.on('error', (err) => { if (peerOpen) this.emit('warn', 'net.hiccup'); else this.emit('error', 'net.error'); });
    }, () => {
      if (attempt !== this.attempt) return;
      if (opened) { this.emit('warn', 'net.iuLost'); return; }
      // not in the room yet: IU reconnects by itself, so give it a moment before giving up
      clearTimeout(this.offT); this.offT = setTimeout(() => { if (!opened && attempt === this.attempt && !this.closed) this.emit('error', 'net.iuLostRetry'); }, 10000);
    },
    () => this.emit('error', 'net.cantOpen'),
    (m) => { const d = m && m.from !== undefined ? parse(m.data) : null; if (d?.t === 'me' && attempt === this.attempt) this.claim(this.sent, d.k, m.from); });
  }

  // Which seat is behind which link? A guest sends one random token down its link and the same token as a room
  // message, where IU itself states the sender's seat. Both halves together tie the link to that seat.
  claim(half, k, v) {
    if (typeof k !== 'string' || k.length > 40 || half.size > 40) return;
    half.set(k, v);
    if (!this.said.has(k) || !this.sent.has(k)) return;
    const id = this.said.get(k), seat = this.sent.get(k); this.said.delete(k); this.sent.delete(k);
    if (this.conns.has(id)) this.emit('seat', id, seat);
  }

  // Public on/off means a new IU room. Public -> private takes the guests along: they are told the new
  // code first and follow. Private -> public only works while nobody else is inside, because IU may put
  // the host into somebody else's public lobby.
  setPublic(on) {
    if (!!on === !!this.pub || this.closed) return true;
    if (this.moving) return false;
    if (this.conns.size) {
      if (on) return false;
      const code = normalizeIUCode(iu().roomCode());
      this.broadcast({ t: 'move', code });
      this.moving = true; this.attempt++; this.conns = new Map(); // the old links now close without counting as leaving
      setTimeout(() => {
        if (this.closed) return;
        try { this.peer?.destroy(); } catch { /* */ }
        this.peer = null; leaveRoom(); this.open(false, code);
      }, 350);
      return true;
    }
    try { this.peer?.destroy(); } catch { /* */ }
    this.peer = null; leaveRoom(); this.open(!!on);
    return true;
  }

  accept(conn) {
    if (this.moving) { try { conn.close(); } catch { /* */ } return; }
    const id = conn.peer;
    const ready = () => { this.conns.set(id, conn); if (this.self !== undefined) this.send(id, { t: 'lane', id: this.self }); this.emit('join', id); };
    if (conn.open) ready(); else conn.on('open', ready);
    conn.on('data', (raw) => { const m = parse(raw); if (m?.t === 'seat') this.claim(this.said, m.k, id); else if (m && typeof m === 'object') this.emit('data', id, m); });
    conn.on('close', () => { if (this.conns.get(id) === conn) { this.conns.delete(id); this.emit('leave', id); } });
  }

  send(id, msg) { const c = this.conns.get(id); if (c && c.open) { try { c.send(pack(msg)); } catch { /* closing */ } } }
  broadcast(msg) { const s = pack(msg); for (const c of this.conns.values()) if (c.open) { try { c.send(s); } catch { /* ignore */ } } }
  // Snapshots: one message to the whole room instead of one per guest. IU asks for about 20 messages a second;
  // three guests at 30 each was 90, and held-back messages show up as "Waiting for host".
  broadcastFast(msg) {
    if (!this.conns.size) return;
    const a = iu();
    if (this.self !== undefined && a?.send && JSON.stringify(msg).length < 7800) { try { a.send(msg); return; } catch { /* use the links */ } }
    this.broadcast(msg);
  }
  kick(id) { const c = this.conns.get(id); if (c) { this.send(id, { t: 'bye', reason: 'kicked' }); setTimeout(() => c.close(), 100); } }
  close() {
    this.closed = true;
    this.broadcast({ t: 'bye', reason: 'host-left' });
    setTimeout(() => { for (const c of this.conns.values()) { try { c.close(); } catch { /* */ } } try { this.peer?.destroy(); } catch { /* */ } leaveRoom(); }, 150);
  }
}

export class IUClient {
  constructor() { this.handlers = {}; this.conn = null; this.peer = null; this.gen = 0; this.bundle = 3; } // 60 inputs a second in 20 messages
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  // snapshots come as room messages; only the host's count
  fromRoom(m) { const d = m && this.lane !== undefined && m.from === this.lane ? parse(m.data) : null; if (d?.t === 's') this.emit('data', d); }

  // the link says which seat the host has: snapshots come from there, and it gets our token (see IUHost.claim)
  setLane(id, conn) { this.lane = id; const k = sid() + sid(), go = () => { try { conn.send(pack({ t: 'seat', k })); iu().sendTo?.(id, { t: 'me', k }); } catch { /* stays "Player" */ } };
    if (conn.open) go(); else conn.on('open', go); } // the host's first message can overtake the "open" of our end

  // the host went private: drop the old room quietly and follow to the new one
  move(code) {
    this.drop();
    this.moveT = setTimeout(() => { if (!this.closed) this.connect(code, 3); }, 900); // the host gets there first
  }
  drop() {
    this.gen++; clearTimeout(this.timer);
    try { this.conn?.close(); } catch { /* */ } try { this.peer?.destroy(); } catch { /* */ }
    this.conn = this.peer = null; this.lane = undefined; leaveRoom();
  }

  connect(code, retries = 0) {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu(), gen = ++this.gen, live = () => gen === this.gen && !this.closed;
    code = normalizeIUCode(code);
    const fail = (msg) => {
      if (!live()) return;
      clearTimeout(this.timer);
      if (retries > 0 && !opened) { this.drop(); this.moveT = setTimeout(() => { if (!this.closed) this.connect(code, retries - 1); }, 700); } else this.emit('error', msg);
    };
    let opened = false, started = false;
    this.timer = setTimeout(() => { if (!opened) fail('net.noGame'); }, retries ? 5000 : 15000);
    enterRoom({ mode: MODE, limit: LIMIT, code }, () => {
      if (live()) this.emit('roster');
      if (started || !live()) return; started = true;
      const peer = new a.Peer('gsc-' + sid());
      this.peer = peer;
      peer.on('open', () => {
        if (!live() || this.conn) return;
        const conn = peer.connect(HOST_PREFIX + code, { label: 'game', metadata: { v: 1 } });
        this.conn = conn;
        const ok = () => { if (!live()) return; opened = true; clearTimeout(this.timer); this.emit('open'); };
        if (conn.open) ok(); else conn.on('open', ok);
        conn.on('data', (raw) => { if (!live()) return; const m = parse(raw); if (m?.t === 'lane') this.setLane(m.id, conn); else if (m && typeof m === 'object') this.emit('data', m); });
        conn.on('close', () => { if (!live()) return; if (!opened && retries) fail('net.noGame'); else { clearTimeout(this.timer); this.emit('close'); } });
      });
      peer.on('error', (err) => fail('net.error'));
    }, () => { if (opened && live()) this.emit('close'); },
    (e) => fail(e?.code === 4013 ? 'net.closed' : 'net.cantJoin'), (m) => { if (live()) this.fromRoom(m); });
  }
  connectPublic() {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu(), gen = ++this.gen, live = () => gen === this.gen && !this.closed;
    let opened = false, started = false;
    const timeout = setTimeout(() => { if (!opened) { leaveRoom(); this.emit('error', NO_PUBLIC); } }, 12000);
    enterRoom({ mode: PUB_MODE, limit: LIMIT }, (room) => {
      if (live()) this.emit('roster');
      if (started) return;
      if (!room || room.host === undefined || room.host === room.self) { // nobody is hosting a public lobby
        started = true; clearTimeout(timeout); leaveRoom(); this.emit('error', NO_PUBLIC); return;
      }
      started = true;
      const peer = new a.Peer('gsc-' + sid());
      this.peer = peer;
      peer.on('open', () => {
        const conn = peer.connect(hostPeerId(room.host), { label: 'game', metadata: { v: 1 } });
        this.conn = conn;
        const ok = () => { opened = true; clearTimeout(timeout); this.emit('open'); };
        if (conn.open) ok(); else conn.on('open', ok);
        conn.on('data', (raw) => { if (!live()) return; const m = parse(raw); if (m?.t === 'lane') this.setLane(m.id, conn); else if (m && typeof m === 'object') this.emit('data', m); });
        conn.on('close', () => { clearTimeout(timeout); if (live()) this.emit('close'); });
      });
      peer.on('error', (err) => { clearTimeout(timeout); if (live()) this.emit('error', 'net.error'); });
    }, () => { if (opened && live()) this.emit('close'); },
    () => { clearTimeout(timeout); this.emit('error', NO_PUBLIC); }, (m) => { if (live()) this.fromRoom(m); });
  }
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(pack(msg)); } catch { /* ignore */ } } }
  close() { this.closed = true; clearTimeout(this.moveT); clearTimeout(this.timer); try { this.conn?.close(); } catch { /* */ } setTimeout(() => { try { this.peer?.destroy(); } catch { /* */ } leaveRoom(); }, 100); }
}
