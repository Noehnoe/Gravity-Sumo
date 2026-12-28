// IU Arena transport: same host-authoritative protocol as net/peer.js, carried over IU rooms
// (iu.join + iu.Peer) instead of the public PeerJS broker. Used only in the Arena build.
import { iu } from '../core/env.js';

const MODE = 'sumo', LIMIT = 4;
// Public games: IU rooms cannot be listed, so a public lobby sits in IU's matchmaking pool for this
// mode and "Search for games" joins that pool (IU puts you in a public lobby that has space).
const PUB_MODE = 'sumo-public';
const HOST_PREFIX = 'gsh-';
const hostPeerId = (playerId) => HOST_PREFIX + 'p' + String(playerId).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
export const NO_PUBLIC = 'No public games right now. Host a game and make it public, or search again in a moment.';
// IU room codes are 12 hex digits from iu.roomCode()
export const normalizeIUCode = (c) => (c || '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 12);
export const onlineAvailable = () => { const a = iu(); return !!(a && a.join && a.Peer); };
const unavailable = 'Online play works on IU Arena once the game is published. Practice works everywhere.';
const parse = (m) => { if (typeof m !== 'string') return m; try { return JSON.parse(m); } catch { return null; } };
const pack = (m) => JSON.stringify(m);
const sid = () => Math.random().toString(36).slice(2, 10);

// IU listeners are registered once; each room attempt swaps in its own callbacks.
let cur = null, hooked = false, leftAt = -1e9;
function enterRoom(opts, onRoom, onOffline, onError, onMessage = null) {
  const a = iu();
  cur = { onRoom, onOffline, onError, onMessage };
  if (!hooked) {
    hooked = true;
    a.on?.('room', (r) => cur?.onRoom(r));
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
  constructor() { this.conns = new Map(); this.handlers = {}; this.code = null; this.peer = null; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  open(pub = false) {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu();
    this.pub = pub;
    this.code = pub ? '' : normalizeIUCode(a.roomCode());
    let opened = false;
    let peerOpen = false;
    const attempt = (this.attempt = (this.attempt || 0) + 1);
    // The match runs on the host's device, so once the room is up an IU hiccup is a notice (guests
    // pause on their side and IU reconnects), never a reason to end the host's game.
    enterRoom(pub ? { mode: PUB_MODE, limit: LIMIT } : { mode: MODE, limit: LIMIT, code: this.code }, (room) => {
      if (attempt !== this.attempt) return;
      if (pub && !opened && room && room.host !== undefined && room.host !== room.self) {
        // IU placed us in a public lobby someone else already hosts: go back to a private room
        this.emit('warn', 'Another public game is already waiting. Tap Search for games to join it.');
        this.emit('pubTaken'); leaveRoom(); this.open(false); return;
      }
      if (opened) { // back after an offline spell (or the roster changed): same room, restore the peer link
        this.emit('warn', null);
        try { if (this.peer && this.peer.disconnected !== false) this.peer.reconnect?.(); } catch { /* still reconnecting */ }
        return;
      }
      opened = true;
      const peer = new a.Peer(pub ? hostPeerId(room?.self ?? a.playerId) : HOST_PREFIX + this.code);
      this.peer = peer;
      peer.on('open', () => { if (peerOpen) { this.emit('warn', null); return; } peerOpen = true; this.emit('open', this.code, pub); });
      peer.on('connection', (conn) => this.accept(conn));
      peer.on('error', (err) => { if (peerOpen) this.emit('warn', 'Connection hiccup. Reconnecting…'); else this.emit('error', err?.message || 'Connection error'); });
    }, () => {
      if (attempt !== this.attempt) return;
      if (opened) { this.emit('warn', 'Lost connection to IU Arena. Reconnecting…'); return; }
      // not in the room yet: IU reconnects by itself, so give it a moment before giving up
      clearTimeout(this.offT); this.offT = setTimeout(() => { if (!opened && attempt === this.attempt && !this.closed) this.emit('error', 'Lost connection to IU Arena. Try again.'); }, 10000);
    },
    (e) => this.emit('error', e?.code === 4013 ? 'This room could not be opened. Try again.' : 'Could not open a room. Try again.'));
  }

  // Public on/off. Only while no one else is in the room: moving to the pool means a new IU room.
  setPublic(on) {
    if (!!on === !!this.pub || this.closed) return true;
    if (this.conns.size) return false;
    try { this.peer?.destroy(); } catch { /* */ }
    this.peer = null; leaveRoom(); this.open(!!on);
    return true;
  }

  accept(conn) {
    const id = conn.peer;
    const ready = () => { this.conns.set(id, conn); this.emit('join', id); };
    if (conn.open) ready(); else conn.on('open', ready);
    conn.on('data', (raw) => { const m = parse(raw); if (m && typeof m === 'object') this.emit('data', id, m); });
    conn.on('close', () => { if (this.conns.get(id) === conn) { this.conns.delete(id); this.emit('leave', id); } });
  }

  send(id, msg) { const c = this.conns.get(id); if (c && c.open) { try { c.send(pack(msg)); } catch { /* closing */ } } }
  broadcast(msg) { const s = pack(msg); for (const c of this.conns.values()) if (c.open) { try { c.send(s); } catch { /* ignore */ } } }
  kick(id) { const c = this.conns.get(id); if (c) { this.send(id, { t: 'bye', reason: 'kicked' }); setTimeout(() => c.close(), 100); } }
  close() {
    this.closed = true;
    this.broadcast({ t: 'bye', reason: 'host-left' });
    setTimeout(() => { for (const c of this.conns.values()) { try { c.close(); } catch { /* */ } } try { this.peer?.destroy(); } catch { /* */ } leaveRoom(); }, 150);
  }
}

export class IUClient {
  constructor() { this.handlers = {}; this.conn = null; this.peer = null; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  connect(code) {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu();
    code = normalizeIUCode(code);
    let opened = false, started = false;
    const timeout = setTimeout(() => { if (!opened) this.emit('error', 'No game found with that code. Check it and that the host is still in the lobby.'); }, 15000);
    enterRoom({ mode: MODE, limit: LIMIT, code }, () => {
      if (started) return; started = true;
      const peer = new a.Peer('gsc-' + sid());
      this.peer = peer;
      peer.on('open', () => {
        const conn = peer.connect(HOST_PREFIX + code, { label: 'game', metadata: { v: 1 } });
        this.conn = conn;
        const ok = () => { opened = true; clearTimeout(timeout); this.emit('open'); };
        if (conn.open) ok(); else conn.on('open', ok);
        conn.on('data', (raw) => { const m = parse(raw); if (m && typeof m === 'object') this.emit('data', m); });
        conn.on('close', () => { clearTimeout(timeout); if (!this.closed) this.emit('close'); });
      });
      peer.on('error', (err) => { clearTimeout(timeout); this.emit('error', err?.message || 'Connection error'); });
    }, () => { if (opened && !this.closed) this.emit('close'); },
    (e) => { clearTimeout(timeout); this.emit('error', e?.code === 4013 ? 'That room is full or closed.' : 'Could not join that room.'); });
  }
  connectPublic() {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu();
    let opened = false, started = false;
    const timeout = setTimeout(() => { if (!opened) { leaveRoom(); this.emit('error', NO_PUBLIC); } }, 12000);
    enterRoom({ mode: PUB_MODE, limit: LIMIT }, (room) => {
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
        conn.on('data', (raw) => { const m = parse(raw); if (m && typeof m === 'object') this.emit('data', m); });
        conn.on('close', () => { clearTimeout(timeout); if (!this.closed) this.emit('close'); });
      });
      peer.on('error', (err) => { clearTimeout(timeout); this.emit('error', err?.message || 'Connection error'); });
    }, () => { if (opened && !this.closed) this.emit('close'); },
    () => { clearTimeout(timeout); this.emit('error', NO_PUBLIC); });
  }
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(pack(msg)); } catch { /* ignore */ } } }
  close() { this.closed = true; try { this.conn?.close(); } catch { /* */ } setTimeout(() => { try { this.peer?.destroy(); } catch { /* */ } leaveRoom(); }, 100); }
}
