// IU Arena transport: same host-authoritative protocol as net/peer.js, carried over IU rooms
// (iu.join + iu.Peer) instead of the public PeerJS broker. Used only in the Arena build.
import { iu } from '../core/env.js';

const MODE = 'sumo', LIMIT = 4;
const HOST_PREFIX = 'gsh-';
// IU room codes are 12 hex digits from iu.roomCode()
export const normalizeIUCode = (c) => (c || '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 12);
export const onlineAvailable = () => { const a = iu(); return !!(a && a.join && a.Peer); };
const unavailable = 'Online play works on IU Arena once the game is published. Practice works everywhere.';
const parse = (m) => { if (typeof m !== 'string') return m; try { return JSON.parse(m); } catch { return null; } };
const pack = (m) => JSON.stringify(m);
const sid = () => Math.random().toString(36).slice(2, 10);

// IU listeners are registered once; each room attempt swaps in its own callbacks.
let cur = null, hooked = false;
function enterRoom(opts, onRoom, onOffline, onError) {
  const a = iu();
  cur = { onRoom, onOffline, onError };
  if (!hooked) {
    hooked = true;
    a.on?.('room', (r) => cur?.onRoom(r));
    a.on?.('offline', () => cur?.onOffline());
    a.on?.('roomError', (e) => cur?.onError(e));
  }
  a.join(opts);
}
function leaveRoom() {
  cur = null;
  try { iu()?.leave?.(); } catch { /* already gone */ }
}

export class IUHost {
  constructor() { this.conns = new Map(); this.handlers = {}; this.code = null; this.peer = null; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  open() {
    if (!onlineAvailable()) { this.emit('error', unavailable); return; }
    const a = iu();
    this.code = normalizeIUCode(a.roomCode());
    let opened = false;
    let peerOpen = false;
    // The match runs on the host's device, so once the room is up an IU hiccup is a notice (guests
    // pause on their side and IU reconnects), never a reason to end the host's game.
    enterRoom({ mode: MODE, limit: LIMIT, code: this.code }, () => {
      if (opened) { // back after an offline spell: same room, restore the peer link
        this.emit('warn', null);
        try { if (this.peer && this.peer.disconnected !== false) this.peer.reconnect?.(); } catch { /* still reconnecting */ }
        return;
      }
      opened = true;
      const peer = new a.Peer(HOST_PREFIX + this.code);
      this.peer = peer;
      peer.on('open', () => { if (peerOpen) { this.emit('warn', null); return; } peerOpen = true; this.emit('open', this.code); });
      peer.on('connection', (conn) => this.accept(conn));
      peer.on('error', (err) => { if (peerOpen) this.emit('warn', 'Connection hiccup. Reconnecting…'); else this.emit('error', err?.message || 'Connection error'); });
    }, () => { if (opened) this.emit('warn', 'Lost connection to IU Arena. Reconnecting…'); else this.emit('error', 'Lost connection to IU Arena. Try again.'); },
    (e) => this.emit('error', e?.code === 4013 ? 'This room could not be opened. Try again.' : 'Could not open a room. Try again.'));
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
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(pack(msg)); } catch { /* ignore */ } } }
  close() { this.closed = true; try { this.conn?.close(); } catch { /* */ } setTimeout(() => { try { this.peer?.destroy(); } catch { /* */ } leaveRoom(); }, 100); }
}
