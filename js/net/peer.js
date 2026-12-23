// Thin wrapper over PeerJS (WebRTC data channels). The public PeerJS broker is used
// only for the handshake; gameplay traffic flows device-to-device over the LAN.
const PREFIX = 'gravsumo-v1-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O to avoid confusion
const PEER_OPTS = {
  debug: 0,
  config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] },
};

export function makeCode() {
  let s = ''; for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}
export const normalizeCode = (c) => (c || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

function friendlyError(err) {
  const t = err?.type || '';
  if (t === 'peer-unavailable') return 'No game found with that code. Check the code and that the host is still in the lobby.';
  if (t === 'unavailable-id') return 'That room code is taken. Trying another…';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Can\'t reach the matchmaking server. Check your internet connection.';
  if (t === 'browser-incompatible') return 'This browser does not support WebRTC multiplayer.';
  if (t === 'webrtc') return 'Connection failed. Make sure both devices are on the same Wi-Fi.';
  return err?.message || 'Network error';
}

export class NetHost {
  constructor() {
    this.conns = new Map(); // peerId -> conn
    this.handlers = {};
    this.code = null; this.peer = null; this.tries = 0;
  }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  open() {
    if (!window.Peer) { this.emit('error', 'Multiplayer library failed to load.'); return; }
    this.code = makeCode();
    const peer = new window.Peer(PREFIX + this.code, PEER_OPTS);
    this.peer = peer;
    peer.on('open', () => { this.tries = 0; this.emit('open', this.code); });
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => { if (!this.closed) { try { peer.reconnect(); } catch { /* ignore */ } } });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id' && this.tries++ < 5) { peer.destroy(); this.open(); return; }
      if (err.type === 'peer-unavailable') return; // irrelevant for host
      this.emit('error', friendlyError(err));
    });
  }

  accept(conn) {
    conn.on('open', () => { this.conns.set(conn.peer, conn); this.emit('join', conn.peer); });
    conn.on('data', (msg) => this.emit('data', conn.peer, msg));
    const drop = () => { if (this.conns.get(conn.peer) === conn) { this.conns.delete(conn.peer); this.emit('leave', conn.peer); } };
    conn.on('close', drop); conn.on('error', drop);
  }

  send(id, msg) { const c = this.conns.get(id); if (c && c.open) { try { c.send(msg); } catch { /* channel closing */ } } }
  broadcast(msg) { for (const c of this.conns.values()) if (c.open) { try { c.send(msg); } catch { /* ignore */ } } }
  kick(id) { const c = this.conns.get(id); if (c) { this.send(id, { t: 'bye', reason: 'kicked' }); setTimeout(() => c.close(), 100); } }
  close() {
    this.closed = true;
    this.broadcast({ t: 'bye', reason: 'host-left' });
    setTimeout(() => { for (const c of this.conns.values()) c.close(); this.peer?.destroy(); }, 150);
  }
}

export class NetClient {
  constructor() { this.handlers = {}; this.conn = null; this.peer = null; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  connect(code) {
    if (!window.Peer) { this.emit('error', 'Multiplayer library failed to load.'); return; }
    const peer = new window.Peer(PEER_OPTS);
    this.peer = peer;
    let opened = false;
    const timeout = setTimeout(() => { if (!opened) this.emit('error', 'Timed out connecting. Are both devices on the same Wi-Fi?'); }, 15000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => { opened = true; clearTimeout(timeout); this.emit('open'); });
      conn.on('data', (msg) => this.emit('data', msg));
      conn.on('close', () => { clearTimeout(timeout); if (!this.closed) this.emit('close'); });
      conn.on('error', () => { if (!this.closed) this.emit('close'); });
    });
    peer.on('error', (err) => { clearTimeout(timeout); this.emit('error', friendlyError(err)); });
    peer.on('disconnected', () => { if (!this.closed && opened) { try { peer.reconnect(); } catch { /* ignore */ } } });
  }
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(msg); } catch { /* ignore */ } } }
  close() { this.closed = true; try { this.conn?.close(); } catch { /* */ } setTimeout(() => this.peer?.destroy(), 100); }
}
