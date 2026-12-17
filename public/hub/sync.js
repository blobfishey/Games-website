import { net } from '../js/core/net.js';

const KEY = /^[a-z]{2,6}\.[a-z0-9]{1,14}$/;
const RATE = 24;

export function createSync({ others }) {
  const states = new Map();
  const keyWatch = new Map();
  const peerWatch = new Map();
  const kindOn = new Map();
  const mineNow = new Map();
  const buckets = new Map();
  let offset = 0;
  let live = false;

  const now = () => performance.now() / 1000 + offset;
  const add = (map, key, fn) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(fn);
    return () => map.get(key)?.delete(fn);
  };
  const fire = (map, key, ...args) => {
    for (const fn of [...(map.get(key) || [])]) {
      try { fn(...args); } catch (err) { console.warn('sync', key, err); }
    }
  };
  const current = (key) => {
    const e = states.get(key);
    if (!e) return undefined;
    if (e.exp && e.exp <= now()) { states.delete(key); return undefined; }
    return e.v;
  };
  const allowed = (kind) => {
    const t = performance.now();
    const b = buckets.get(kind) || { start: t, n: 0 };
    if (t - b.start >= 1000) { b.start = t; b.n = 0; }
    b.n += 1;
    buckets.set(kind, b);
    return b.n <= RATE;
  };

  const api = {
    now,
    get live() { return live; },
    emit(kind, data = null) {
      if (!live || !KEY.test(kind) || !allowed(kind)) return false;
      net.send('hub:fx', { k: kind, d: data });
      return true;
    },
    on(kind, fn) { return add(kindOn, kind, fn); },
    state(key, fallback = null) {
      const v = current(key);
      return v === undefined || v === null ? fallback : v;
    },
    set(key, value, { ttl = 0 } = {}) {
      if (!KEY.test(key)) return;
      if (value === undefined || value === null) states.delete(key);
      else states.set(key, { v: value, exp: ttl > 0 ? now() + ttl : 0 });
      if (live) net.send('hub:set', { k: key, v: value ?? null, ttl });
    },
    watch(key, fn) {
      const off = add(keyWatch, key, fn);
      const v = current(key);
      if (v !== undefined) fn(v, null);
      return off;
    },
    me(key, value) {
      if (!KEY.test(key)) return;
      if (value === undefined || value === null) mineNow.delete(key);
      else mineNow.set(key, value);
      if (live) net.send('hub:set', { k: key, v: value ?? null, me: true });
    },
    peer(id, key) { return others.get(id)?.st?.[key]; },
    watchPeers(key, fn) {
      const off = add(peerWatch, key, fn);
      for (const o of others.values()) if (o.st && o.st[key] !== undefined) fn(o, o.st[key]);
      return off;
    },
  };

  let round = 0;
  async function calibrate() {
    const mine = ++round;
    let best = Infinity;
    for (let i = 0; i < 6 && mine === round; i++) {
      const sent = performance.now();
      const res = await net.request('hub:clock', {}, 1500);
      const rtt = performance.now() - sent;
      if (mine !== round) return;
      if (res && typeof res.t === 'number' && rtt < best) {
        best = rtt;
        offset = res.t + rtt / 2000 - (sent + rtt) / 1000;
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  const feed = {
    load(res, rtt) {
      const before = new Set(states.keys());
      states.clear();
      live = true;
      const snap = res && res.sync;
      if (snap && typeof snap.t === 'number') offset = snap.t + rtt / 2000 - performance.now() / 1000;
      else offset = 0;
      const next = (snap && snap.state && typeof snap.state === 'object') ? snap.state : {};
      for (const k of Object.keys(next)) {
        if (!KEY.test(k) || !Array.isArray(next[k])) continue;
        const [v, rem] = next[k];
        states.set(k, { v, exp: rem > 0 ? now() + rem : 0 });
        before.delete(k);
        fire(keyWatch, k, v, null);
      }
      for (const k of before) fire(keyWatch, k, null, null);
      for (const [k, v] of mineNow) net.send('hub:set', { k, v, me: true });
      calibrate();
    },
    fx(msg) {
      if (!msg || typeof msg.k !== 'string' || !KEY.test(msg.k)) return;
      fire(kindOn, msg.k, msg.d, others.get(msg.id) || null);
    },
    got(msg) {
      if (!msg || typeof msg.k !== 'string' || !KEY.test(msg.k)) return;
      if (msg.me) {
        const o = others.get(msg.id);
        if (!o) return;
        o.st = o.st || {};
        if (msg.v === null || msg.v === undefined) delete o.st[msg.k];
        else o.st[msg.k] = msg.v;
        fire(peerWatch, msg.k, o, o.st[msg.k] ?? null);
        return;
      }
      if (msg.v === null || msg.v === undefined) states.delete(msg.k);
      else states.set(msg.k, { v: msg.v, exp: msg.ttl > 0 ? now() + msg.ttl : 0 });
      fire(keyWatch, msg.k, msg.v ?? null, others.get(msg.id) || null);
    },
    seen(o) {
      if (!o.st) return;
      for (const k of Object.keys(o.st)) fire(peerWatch, k, o, o.st[k]);
    },
    dispose() { live = false; round++; states.clear(); keyWatch.clear(); peerWatch.clear(); kindOn.clear(); },
  };
  return { api, feed };
}
