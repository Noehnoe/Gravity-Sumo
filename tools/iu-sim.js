// LOCAL SIMULATION of the IU Arena runtime (globalThis.IUArena) for tests only. It is never shipped:
// tools/test-arena.mjs injects it into test pages. Rooms and peer channels go over BroadcastChannel
// between pages of one browser context; storage is per simulated player. Not the real IU service.
(() => {
  const P = globalThis.__IUSIM || {}; // { player: 'alice' }
  const player = P.player || 'p-' + Math.random().toString(36).slice(2, 7);
  const listeners = {};
  const emit = (ev, d) => (listeners[ev] || []).forEach((f) => f(d));
  const bus = new BroadcastChannel('iusim');
  let room = null, joinedAt = 0, roll = null; // roll: members answering a 'who' while we join
  const peers = new Map(); // id -> SimPeer (local)
  const conns = new Map(); // connectionId -> SimConn (local end)
  const send = (m) => bus.postMessage({ ...m, room });
  bus.onmessage = ({ data: m }) => {
    if (!room || m.room !== room) return;
    if (m.k === 'connect' && peers.has(m.to)) peers.get(m.to).incoming(m);
    else if (m.k === 'accept' && conns.has(m.cid + 'b')) conns.get(m.cid + 'b').opened();
    else if (m.k === 'data' && conns.has(m.cid + m.to)) conns.get(m.cid + m.to).deliver(m.d);
    else if (m.k === 'close' && conns.has(m.cid + m.to)) conns.get(m.cid + m.to).remoteClose();
    else if (m.k === 'who' && m.from !== player) send({ k: 'here', id: player, at: joinedAt, to: m.from });
    else if (m.k === 'here' && m.to === player && roll) roll.push(m);
    else if (m.k === 'hello') { emit('room', { self: player, players: [{ id: player }], host: player, mode: 'sumo', limit: 4 }); }
  };
  class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); return this; } fire(e, d) { (this.h[e] || []).forEach((f) => f(d)); } }
  class SimConn extends Emitter {
    constructor(peer, remote, cid, side, opts = {}) { super(); this.peer = remote; this.connectionId = cid; this.metadata = opts.metadata; this.label = opts.label; this.open = false; this.side = side; this.local = peer; conns.set(cid + (side === 'a' ? 'a' : 'b'), this); }
    opened() { if (this.open) return; this.open = true; this.fire('open'); }
    deliver(d) { this.fire('data', d); }
    send(d) { if (!this.open) throw new Error('closed'); if (typeof d === 'string' && d.length > 65536) throw new Error('too big'); send({ k: 'data', cid: this.connectionId, to: this.side === 'a' ? 'b' : 'a', d }); }
    close() { if (!this.open) return; this.open = false; send({ k: 'close', cid: this.connectionId, to: this.side === 'a' ? 'b' : 'a' }); this.fire('close'); }
    remoteClose() { if (!this.open) return; this.open = false; this.fire('close'); }
  }
  class SimPeer extends Emitter {
    constructor(id) { super(); if (!/^[A-Za-z0-9._-]{1,96}$/.test(id)) throw new Error('bad peer id'); this.id = id; peers.set(id, this); setTimeout(() => this.fire('open', id), 30); }
    connect(id, opts) { const cid = Math.random().toString(36).slice(2, 10); const c = new SimConn(this, id, cid, 'b', opts); send({ k: 'connect', to: id, from: this.id, cid, opts }); return c; }
    incoming(m) { const c = new SimConn(this, m.from, m.cid, 'a', m.opts); this.fire('connection', c); setTimeout(() => { c.opened(); send({ k: 'accept', cid: m.cid, side: 'b' }); }, 10); }
    reconnect() {}
    destroy() { peers.delete(this.id); }
  }
  const storeKey = (k) => 'iusim:' + player + ':' + k;
  globalThis.IUArena = {
    gameId: 'sim-gravity-sumo', playerId: player,
    storage: {
      getItem: (k) => { try { return localStorage.getItem(storeKey(k)); } catch { return null; } },
      setItem: (k, v) => { localStorage.setItem(storeKey(k), v); setTimeout(() => emit('saved', { rev: Date.now() }), 5); },
    },
    on(ev, f) { (listeners[ev] ||= []).push(f); },
    roomCode() { return Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); },
    join(opts) {
      if (opts.mode && !/^[a-z0-9_-]{1,32}$/.test(opts.mode)) throw new Error('bad mode');
      room = (opts.mode || '') + ':' + (opts.code || 'public'); joinedAt = Date.now() + Math.random(); roll = [];
      send({ k: 'who', from: player }); // the earliest member present is the room's host
      setTimeout(() => {
        const all = [...roll, { id: player, at: joinedAt }].sort((a, b) => a.at - b.at); roll = null;
        emit('room', { self: player, players: all.map((x) => ({ id: x.id })), host: all[0].id, mode: opts.mode, limit: opts.limit });
      }, 120);
    },
    // like the live service: leaving a room is followed by an 'offline' event a moment later
    leave() { room = null; roll = null; for (const p of peers.values()) p.destroy(); setTimeout(() => emit('offline'), 40); },
    Peer: SimPeer,
  };
})();
