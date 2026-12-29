// The replay board on this device: saved clips and everybody's votes, best first.
// There is no central server: whenever people are in a room together, their devices swap clips and votes
// over that room's own connection, so a clip travels on from player to player.
import { store } from '../core/settings.js';
import { checkClip } from './clip.js';

const KEY = 'gravsumo.replays.v1', LIMIT = globalThis.__GS_ARENA__ ? 400000 : 1500000, MAX = 60, MAX_CLIP = 55000, MAX_VOTERS = 80, PART = 3500;
const rid = (n) => { let s = ''; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
const okId = (v) => typeof v === 'string' && /^[a-z0-9]{6,24}$/.test(v);

// A second copy in the browser's database, so replays survive when localStorage is cleared.
// (IU Arena keeps them in the player's IU save instead.)
const backup = (run) => new Promise((done) => {
  if (globalThis.__GS_ARENA__ || !globalThis.indexedDB) { done(null); return; }
  try {
    const q = indexedDB.open('gravsumo', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onerror = () => done(null);
    q.onsuccess = () => {
      const db = q.result, t = db.transaction('kv', 'readwrite'), a = run(t.objectStore('kv'));
      t.oncomplete = () => { done(a.result); db.close(); }; t.onerror = t.onabort = () => { done(null); db.close(); };
    };
  } catch { done(null); }
});

export class Replays {
  constructor(cleanName) {
    this.clean = cleanName; this.me = rid(12); this.clips = new Map(); this.votes = new Map(); this.gone = new Set(); this.listeners = []; this.known = false; this.parts = new Map();
    const v = store.get(KEY); if (v && typeof v.then === 'function') v.then((x) => this.load(x)).catch(() => {}); else this.load(v);
    const same = v; backup((kv) => kv.get(KEY)).then((x) => { if (typeof x === 'string' && x !== same) { this.load(x); this.save(); this.changed(); } else if (!x && typeof same === 'string') this.save(); });
  }
  on(f) { this.listeners.push(f); }
  changed() { for (const f of this.listeners) f(); }
  load(raw) {
    let o; try { o = JSON.parse(raw || 'null'); } catch { return; } if (!o || o.v !== 1) return;
    if (!this.known && okId(o.me)) { this.me = o.me; this.known = true; }
    for (const id of o.gone || []) if (okId(id)) this.gone.add(id);
    for (const c of o.clips || []) this.put(c); for (const [id, l] of o.votes || []) this.mergeVotes(id, l);
    this.changed();
  }
  put(raw) {
    if (!raw || this.gone.has(raw.id) || this.clips.has(raw.id)) return false;
    const c = checkClip(raw, this.clean); if (!c) return false;
    c.size = JSON.stringify(c).length; if (c.size > MAX_CLIP) return false;
    this.clips.set(c.id, c); return true;
  }
  // votes: clip -> Map(voter -> time); a negative time = took the vote back. The latest decision of a voter counts.
  mergeVotes(id, list) {
    if (!okId(id) || !Array.isArray(list)) return false; let m = this.votes.get(id), ch = false; const top = Date.now() + 864e5;
    for (const q of list.slice(0, MAX_VOTERS)) {
      if (!Array.isArray(q) || !okId(q[0]) || !Number.isFinite(q[1]) || Math.abs(q[1]) > top) continue;
      if (!m) this.votes.set(id, m = new Map()); if (!m.has(q[0]) && m.size >= MAX_VOTERS) continue;
      if (Math.abs(q[1]) > Math.abs(m.get(q[0]) || 0)) { m.set(q[0], q[1]); ch = true; }
    }
    return ch;
  }
  count(id) { let n = 0; for (const t of this.votes.get(id)?.values() || []) if (t > 0) n++; return n; }
  voted(id) { return (this.votes.get(id)?.get(this.me) || 0) > 0; }
  // most votes first; the same number of votes: newest first
  list() { return [...this.clips.values()].sort((a, b) => this.count(b.id) - this.count(a.id) || b.at - a.at); }
  mine(c) { return c.by === this.me; }

  refresh() { if (!globalThis.__GS_ARENA__) this.load(store.get(KEY)); } // another tab may have saved something meanwhile
  save() {
    this.refresh(); this.known = true;
    for (const id of this.gone) this.clips.delete(id);
    // full: drop the lowest-ranked clips, other people's first
    const size = () => [...this.clips.values()].reduce((n, c) => n + (c.size || 0) + this.voteList(c.id).length * 32, 0);
    while (this.clips.size > 1 && (this.clips.size > MAX || size() > LIMIT)) { const l = this.list().reverse(), c = l.find((x) => !this.mine(x)) || l[0]; this.clips.delete(c.id); }
    for (const id of this.votes.keys()) if (!this.clips.has(id)) this.votes.delete(id);
    const data = JSON.stringify({ v: 1, me: this.me, gone: [...this.gone].slice(-200), clips: [...this.clips.values()].map(({ size: _, ...c }) => c), votes: [...this.votes.keys()].map((id) => [id, this.voteList(id)]) });
    store.set(KEY, data); backup((kv) => kv.put(data, KEY));
  }
  voteList(id) { return [...(this.votes.get(id) || [])]; }
  add(clip) { const ok = this.put(clip); if (ok) { this.save(); this.changed(); this.announce([clip.id]); } return ok && this.clips.has(clip.id); }
  meta(name) { this.refresh(); return { id: rid(14), by: this.me, name: globalThis.__GS_ARENA__ ? '' : name, at: Date.now() }; }
  vote(id) { this.refresh(); if (!this.clips.has(id)) return; this.mergeVotes(id, [[this.me, this.voted(id) ? -Date.now() : Date.now()]]); this.save(); this.changed(); this.announce([id]); }
  remove(id) { this.gone.add(id); this.clips.delete(id); this.votes.delete(id); this.save(); this.changed(); }

  // ---- swapping with the people in the room. link: { send(msg, to?), idle() } (to: only that player; host only)
  connect(link) { this.link = link; this.out = []; this.asked = new Map(); this.parts.clear(); clearInterval(this.timer); this.timer = link ? setInterval(() => this.pump(), link.every || 350) : 0; }
  announce(ids = this.list().map((c) => c.id), to) {
    if (!this.link || this.out.length > 200) return;
    let l = [], n = 0; const flush = () => { if (l.length) this.out.push([{ t: 'rv', l }, to]); l = []; n = 0; };
    for (const id of ids) { const q = [id, this.voteList(id)]; if (l.length === 8 || n > 3500) flush(); l.push(q); n += 20 + q[1].length * 32; }
    flush();
  }
  // a clip goes out in parts: data channels don't take big messages
  sendClip({ size: _, ...clip }, to) { const s = JSON.stringify(clip), k = Math.ceil(s.length / PART); for (let n = 0; n < k; n++) this.out.push([{ t: 'rc', id: clip.id, n, k, d: s.slice(n * PART, (n + 1) * PART) }, to]); }
  pump() { if (this.link && this.out.length && this.link.idle()) this.link.send(...this.out.shift()); } // one small message at a time, never during a round
  // returns true when the message was about replays
  receive(m, from) {
    if (m.t === 'rv') {
      const want = [], news = []; if (!Array.isArray(m.l)) return true;
      for (const q of m.l.slice(0, 8)) { if (!Array.isArray(q) || !okId(q[0]) || this.gone.has(q[0])) continue; if (this.mergeVotes(q[0], q[1]) && this.clips.has(q[0])) news.push(q[0]); if (!this.clips.has(q[0]) && this.asked && Date.now() - (this.asked.get(q[0]) || 0) > 60000 && this.asked.size < 200) { this.asked.set(q[0], Date.now()); /* asked again later if whoever had it left */ want.push(q[0]); } }
      if (want.length) this.out?.push([{ t: 'rq', l: want }, from]);
      if (news.length) { this.save(); this.changed(); if (!this.link?.direct) this.announce(news); }
      return true;
    }
    if (m.t === 'rq') { if (Array.isArray(m.l) && this.out?.length < 120) for (const id of m.l.slice(0, 8)) { const c = this.clips.get(id); if (c) this.sendClip(c, from); } return true; }
    if (m.t === 'rc') {
      if (!this.asked?.has(m.id) || !Number.isInteger(m.n) || !Number.isInteger(m.k) || m.k < 1 || m.k > 16 || m.n < 0 || m.n >= m.k || typeof m.d !== 'string' || m.d.length > PART) return true;
      const key = m.id + '|' + (from || ''), a = this.parts.get(key) || []; a[m.n] = m.d; this.parts.set(key, a);
      for (let n = 0; n < m.k; n++) if (a[n] === undefined) return true;
      this.parts.delete(key); let c = null; try { c = JSON.parse(a.slice(0, m.k).join('')); } catch { return true; }
      if (c?.id === m.id && this.put(c)) { this.save(); this.changed(); if (this.clips.has(m.id) && !this.link?.direct) this.announce([m.id]); }
      return true;
    }
    return false;
  }
}
