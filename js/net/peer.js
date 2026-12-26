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

// Public games: a public host also claims one of these well-known IDs on the broker, so "Search for
// games" can find it by trying each one. The host answers a search probe with a short summary.
export const PUB_SLOTS = 12;
const pubId = (n) => PREFIX + 'pub-' + n;

const BROKER_ERRORS = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);

// The PeerJS library (~2 s of start-up work in some browsers) is only loaded when someone actually
// hosts or joins, so the page and Practice start fast. (Not part of the IU Arena build at all.)
let peerLib = null;
function loadPeerJS() {
  if (window.Peer) return Promise.resolve(true);
  if (globalThis.__GS_ARENA__) return Promise.resolve(false);
  return (peerLib ||= new Promise((resolve) => {
    const s = document.createElement('script');
    s.onload = () => resolve(!!window.Peer);
    s.onerror = () => { peerLib = null; resolve(false); };
    s.setAttribute('src', 'vendor/peerjs.min.js');
    document.head.appendChild(s);
  }));
}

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
    this.conns = new Map(); // peerId -> conn (reliable, ordered: lobby, chat-like messages, fallback)
    this.fast = new Map();  // peerId -> conn (unreliable, unordered: snapshots + inputs, never waits for a lost packet)
    this.lossy = true;      // snapshots may arrive out of order (late ones are skipped): the session repeats recent events in each one
    this.handlers = {};
    this.code = null; this.peer = null; this.tries = 0;
  }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  open() {
    if (!window.Peer) { loadPeerJS().then((ok) => { if (this.closed) return; if (ok) this.open(); else this.emit('error', 'Multiplayer library failed to load.'); }); return; }
    this.code = makeCode();
    const peer = new window.Peer(PREFIX + this.code, PEER_OPTS);
    this.peer = peer;
    peer.on('open', () => {
      this.tries = 0; this.retry = 0;
      if (this.opened) { this.emit('warn', null); return; } // broker back after a drop: same room code
      this.opened = true; this.emit('open', this.code);
    });
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => this.rejoinBroker(peer));
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id' && !this.opened && this.tries++ < 5) { peer.destroy(); this.open(); return; }
      if (err.type === 'peer-unavailable') return; // irrelevant for host
      // Once the room exists the broker only matters for NEW players joining: the match itself runs
      // on this device (and over already-open data channels), so a broker drop must never end it.
      if (this.opened && BROKER_ERRORS.has(err.type)) { this.rejoinBroker(peer); return; }
      this.emit('error', friendlyError(err));
    });
  }

  rejoinBroker(peer) {
    if (this.closed || peer !== this.peer || this.retryT) return;
    this.emit('warn', 'Matchmaking is offline for a moment. New players can join once it reconnects.');
    const wait = Math.min(30000, 1500 * 2 ** Math.min(this.retry++ || 0, 5));
    this.retryT = setTimeout(() => {
      this.retryT = null;
      if (this.closed || peer !== this.peer || peer.destroyed) return;
      if (!peer.disconnected) return;
      try { peer.reconnect(); } catch { this.rejoinBroker(peer); }
    }, wait);
  }

  accept(conn) {
    if (conn.metadata?.fast) { // a guest's second, fast channel: same player, not a new join
      conn.on('open', () => this.fast.set(conn.peer, conn));
      conn.on('data', (msg) => this.emit('data', conn.peer, msg));
      const gone = () => { if (this.fast.get(conn.peer) === conn) this.fast.delete(conn.peer); };
      conn.on('close', gone); conn.on('error', gone);
      return;
    }
    conn.on('open', () => { this.conns.set(conn.peer, conn); this.emit('join', conn.peer); });
    conn.on('data', (msg) => this.emit('data', conn.peer, msg));
    const drop = () => { if (this.conns.get(conn.peer) === conn) { this.conns.delete(conn.peer); try { this.fast.get(conn.peer)?.close(); } catch { /* */ } this.fast.delete(conn.peer); this.emit('leave', conn.peer); } };
    conn.on('close', drop); conn.on('error', drop);
  }

  // ---- public listing: claim a free public slot and answer search probes with info()
  setPublic(on, info) {
    this.info = info;
    if (!on) { this.pubOn = false; clearTimeout(this.pubT); try { this.pubPeer?.destroy(); } catch { /* gone */ } this.pubPeer = null; return; }
    if (this.pubOn) return;
    this.pubOn = true; this.pubSlot = 0; this.claimPub();
  }
  claimPub() {
    if (!this.pubOn || this.closed) return;
    if (!window.Peer) { loadPeerJS().then((ok) => { if (ok) this.claimPub(); }); return; }
    const n = this.pubSlot;
    const peer = new window.Peer(pubId(n), PEER_OPTS);
    this.pubPeer = peer;
    peer.on('open', () => { if (!this.pubOn) peer.destroy(); });
    peer.on('connection', (conn) => {
      conn.on('open', () => { try { conn.send({ t: 'info', ...this.info?.() }); } catch { /* closing */ } setTimeout(() => conn.close(), 1500); });
    });
    peer.on('disconnected', () => { if (this.pubOn && peer === this.pubPeer) this.pubT = setTimeout(() => { try { if (peer.disconnected && !peer.destroyed) peer.reconnect(); } catch { /* retry later */ } }, 3000); });
    peer.on('error', (err) => {
      if (peer !== this.pubPeer) return;
      if (err.type === 'unavailable-id') { // slot taken by another public game: try the next one
        peer.destroy();
        if (++this.pubSlot < PUB_SLOTS) this.claimPub();
        else { this.pubOn = false; this.emit('warn', 'Too many public games right now. Friends can still join with the code.'); this.emit('pubFull'); }
        return;
      }
      if (BROKER_ERRORS.has(err.type)) { this.pubT = setTimeout(() => { if (peer === this.pubPeer && this.pubOn) { peer.destroy(); this.claimPub(); } }, 4000); }
    });
  }

  send(id, msg) { const c = this.conns.get(id); if (c && c.open) { try { c.send(msg); } catch { /* channel closing */ } } }
  broadcast(msg) { for (const c of this.conns.values()) if (c.open) { try { c.send(msg); } catch { /* ignore */ } } }
  broadcastFast(msg) { for (const [id, c] of this.conns) { const f = this.fast.get(id), ch = f && f.open ? f : c; if (ch.open) { try { ch.send(msg); } catch { /* ignore */ } } } }
  kick(id) { const c = this.conns.get(id); if (c) { this.send(id, { t: 'bye', reason: 'kicked' }); setTimeout(() => c.close(), 100); } }
  close() {
    this.closed = true; clearTimeout(this.retryT); this.setPublic(false);
    this.broadcast({ t: 'bye', reason: 'host-left' });
    setTimeout(() => { for (const c of this.fast.values()) { try { c.close(); } catch { /* */ } } for (const c of this.conns.values()) c.close(); this.peer?.destroy(); }, 150);
  }
}

export class NetClient {
  constructor() { this.handlers = {}; this.conn = null; this.peer = null; }
  on(ev, fn) { this.handlers[ev] = fn; return this; }
  emit(ev, ...a) { this.handlers[ev]?.(...a); }

  connect(code) {
    if (!window.Peer) { loadPeerJS().then((ok) => { if (this.closed) return; if (ok) this.connect(code); else this.emit('error', 'Multiplayer library failed to load.'); }); return; }
    const peer = new window.Peer(PEER_OPTS);
    this.peer = peer;
    let opened = false;
    const timeout = setTimeout(() => { if (!opened) this.emit('error', 'Timed out connecting. Are both devices on the same Wi-Fi?'); }, 15000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => {
        opened = true; clearTimeout(timeout); this.emit('open');
        // second channel without retransmits or ordering for snapshots + inputs (Wi-Fi friendly)
        try {
          const f = peer.connect(PREFIX + code, { reliable: false, serialization: 'json', metadata: { fast: 1 } });
          f.on('open', () => { this.fast = f; }); f.on('data', (msg) => this.emit('data', msg));
          const gone = () => { if (this.fast === f) this.fast = null; }; f.on('close', gone); f.on('error', gone);
        } catch { /* reliable channel only */ }
      });
      conn.on('data', (msg) => this.emit('data', msg));
      conn.on('close', () => { clearTimeout(timeout); if (!this.closed) this.emit('close'); });
      conn.on('error', () => { if (!this.closed) this.emit('close'); });
    });
    peer.on('error', (err) => { clearTimeout(timeout); this.emit('error', friendlyError(err)); });
    peer.on('disconnected', () => { if (!this.closed && opened) { try { peer.reconnect(); } catch { /* ignore */ } } });
  }
  send(msg) { if (this.conn && this.conn.open) { try { this.conn.send(msg); } catch { /* ignore */ } } }
  sendFast(msg) { const f = this.fast; if (f && f.open) { try { f.send(msg); return; } catch { /* fall back */ } } this.send(msg); }
  close() { this.closed = true; try { this.fast?.close(); } catch { /* */ } try { this.conn?.close(); } catch { /* */ } setTimeout(() => this.peer?.destroy(), 100); }
}

// "Search for games": ask every public slot for a summary. Resolves with the games found
// (each { code, host, fighter, players, max, arena, state }) after about 3.5 s.
export function searchPublic() {
  return loadPeerJS().then((ok) => new Promise((resolve, reject) => {
    if (!ok) { reject(new Error('Multiplayer library failed to load.')); return; }
    const found = new Map();
    const peer = new window.Peer(PEER_OPTS);
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(t); setTimeout(() => { try { peer.destroy(); } catch { /* */ } }, 50); resolve([...found.values()]); };
    const t = setTimeout(finish, 6000);
    peer.on('open', () => {
      setTimeout(finish, 3500);
      for (let n = 0; n < PUB_SLOTS; n++) {
        const c = peer.connect(pubId(n), { reliable: true, serialization: 'json', metadata: { probe: 1 } });
        c.on('data', (m) => {
          if (!m || m.t !== 'info' || typeof m.code !== 'string') return;
          const code = normalizeCode(m.code); if (code.length !== 4) return;
          found.set(code, { code, host: String(m.host || 'Host').slice(0, 12), fighter: String(m.fighter || ''), players: Math.max(0, Math.min(4, m.players | 0)), max: 4, arena: String(m.arena || ''), state: m.state === 'match' ? 'match' : 'lobby', v: m.v });
          try { c.close(); } catch { /* */ }
        });
        c.on('error', () => {});
      }
    });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') return; // an empty slot
      if (!done && BROKER_ERRORS.has(err.type)) { done = true; clearTimeout(t); try { peer.destroy(); } catch { /* */ } reject(new Error(friendlyError(err))); }
    });
  }));
}
