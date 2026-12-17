'use strict';

const { mergeAdvent } = require('./Advent');
const { mergeCuck } = require('./Cuckillion');

const MAX_MONEY = 1_000_000_000;
const PARTS = ['account', 'wallet', 'stats', 'parkour'];

const clone = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
const same = (a, b) => canon(a) === canon(b);
const num = (v) => (Number.isFinite(v) ? v : 0);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

function value(b, l, r, theirs = 'remote') {
  if (same(l, r)) return l;
  if (same(l, b)) return r;
  if (same(r, b)) return l;
  return theirs === 'local' ? l : r;
}

function map(b, l, r, fn = (k, x, y, z) => value(x, y, z)) {
  const out = {};
  for (const k of new Set([...Object.keys(obj(r)), ...Object.keys(obj(l)), ...Object.keys(obj(b))])) {
    const v = fn(k, obj(b)[k], obj(l)[k], obj(r)[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function count(b, l, r, first = false) {
  if (first) return Math.max(num(l), num(r));
  if (l === undefined) return num(r);
  if (r === undefined) return num(l);
  return Math.max(0, num(l) + num(r) - num(b));
}

function set(b, l, r, key = (x) => x) {
  if (l === undefined && r === undefined) return undefined;
  if (l === undefined) return r;
  if (r === undefined) return l;
  const B = new Set((b || []).map(key)); const L = new Set((l || []).map(key)); const R = new Set((r || []).map(key));
  const seen = new Set(); const out = [];
  for (const x of [...r, ...l]) {
    const k = key(x);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!B.has(k) || (L.has(k) && R.has(k))) out.push(x);
  }
  return out;
}

const newer = (lat, rat) => (num(lat) > num(rat) ? 'local' : 'remote');

function account(B, L, R) {
  if (!L) return clone(R);
  if (!R) return clone(L);
  const first = !B;
  const base = B || {};
  const out = first ? { ...L, ...R } : map(base, L, R);
  out.since = Math.min(num(L.since) || Date.now(), num(R.since) || Date.now());
  out.last = Math.max(num(L.last), num(R.last));

  const lpv = L.pv || 1; const rpv = R.pv || 1;
  let from = R; let pv = rpv;
  if (lpv > rpv) { from = L; pv = lpv; } else if (lpv === rpv && !same(L.pw, R.pw)) {
    if (first) from = R;
    else if (same(L.pw, base.pw)) from = R;
    else if (same(R.pw, base.pw)) from = L;
    else { from = newer(L.pwAt, R.pwAt) === 'local' ? L : R; pv = lpv + 1; }
  }
  out.pw = from.pw; out.pv = pv;
  if (from.pwAt) out.pwAt = from.pwAt; else delete out.pwAt;

  const NAME = ['username', 'key', 'ownName', 'nameAt', 'renamedFrom'];
  const pick = (a) => Object.fromEntries(NAME.map((k) => [k, a && a[k] !== undefined ? a[k] : null]));
  const name = first ? pick(R) : value(pick(base), pick(L), pick(R), newer(L.nameAt, R.nameAt));
  for (const k of NAME) if (name[k] === null) delete out[k]; else out[k] = name[k];
  return out;
}

function missions(B, L, R, first) {
  if (!L) return R;
  if (!R) return L;
  const base = B || {};
  const out = map(base, L, R);
  out.done = count(base.done, L.done, R.done, first);
  out.paid = count(base.paid, L.paid, R.paid, first);
  if (L.swapDay || R.swapDay) out.swapDay = [L.swapDay, R.swapDay].filter(Boolean).sort().pop();
  const id = (a) => `${a.id}@${a.at || 0}`;
  const index = (list) => new Map((list || []).filter(Boolean).map((a) => [id(a), a]));
  const bi = index(base.active); const li = index(L.active); const ri = index(R.active);
  let active = [];
  for (const k of new Set([...ri.keys(), ...li.keys()])) {
    const b = bi.get(k); const l = li.get(k); const r = ri.get(k);
    if (b && (!l || !r)) continue;
    const a = { ...(l || {}), ...(r || {}) };
    if (l && r) {
      a.p = b && l.p === b.p ? r.p : b && r.p === b.p ? l.p : Math.max(num(l.p), num(r.p));
      if (l.best !== undefined || r.best !== undefined) a.best = Math.max(num(l.best), num(r.best));
    }
    active.push({ a, kept: Boolean(b) });
  }
  const cap = Math.max((L.active || []).length, (R.active || []).length);
  const rank = [...active].sort((x, y) => (y.kept - x.kept) || (num(y.a.p) - num(x.a.p)) || (num(y.a.at) - num(x.a.at)));
  const keep = new Set(); const ids = new Set();
  for (const x of rank) if (keep.size < cap && !ids.has(x.a.id)) { keep.add(x); ids.add(x.a.id); }
  out.active = active.filter((x) => keep.has(x)).map((x) => x.a);
  const had = new Set(base.recent || []);
  const recent = [...new Set([...(L.recent || []).filter((x) => !had.has(x)), ...(R.recent || []), ...(L.recent || [])])];
  out.recent = recent.slice(0, Math.max((L.recent || []).length, (R.recent || []).length));
  const fresh = set(base.fresh, L.fresh || [], R.fresh || [], id);
  if (fresh.length) out.fresh = fresh.slice(-5); else delete out.fresh;
  return out;
}

function wallet(B, L, R) {
  if (!L) return clone(R);
  if (!R) return clone(L);
  const first = !B;
  const base = B || {};
  const at = map(base.at, L.at, R.at, (k, b, l, r) => Math.max(num(l), num(r)) || undefined);
  const later = (k) => newer(obj(L.at)[k], obj(R.at)[k]);
  const out = map(base, L, R);
  out.money = Math.min(MAX_MONEY, Math.round(count(base.money, L.money, R.money, first)));
  out.since = Math.min(num(L.since) || Date.now(), num(R.since) || Date.now());

  const lists = (k) => map(base[k], L[k], R[k], (g, b, l, r) => set(b, l, r));
  out.owned = lists('owned');
  if (L.gifts || R.gifts) out.gifts = lists('gifts');

  out.equip = map(base.equip, L.equip, R.equip, (k, b, l, r) => value(b, l, r, later(`equip:${k}`)));
  for (const [k, item] of Object.entries(out.equip)) {
    const g = k.split(':')[0];
    const was = [...((obj(L.owned)[g]) || []), ...((obj(R.owned)[g]) || []), ...((obj(base.owned)[g]) || [])];
    if (was.includes(item) && !(out.owned[g] || []).includes(item)) delete out.equip[k];
  }
  if (L.attachments || R.attachments) {
    out.attachments = map(base.attachments, L.attachments, R.attachments, (g, b, l, r) => {
      const kits = map(b, l, r, (gun, x, y, z) => value(x, y, z, later(`kit:${g}:${gun}`)));
      return Object.keys(kits).length ? kits : undefined;
    });
    if (!Object.keys(out.attachments).length) delete out.attachments;
  }
  for (const [k, stamp] of [['forced', 'forced:'], ['notes', 'note:']]) {
    if (!L[k] && !R[k]) continue;
    out[k] = map(base[k], L[k], R[k], (key, b, l, r) => value(b, l, r, later(`${stamp}${key}`)));
    if (!Object.keys(out[k]).length) delete out[k];
  }
  if (L.missions || R.missions) out.missions = map(base.missions, L.missions, R.missions, (g, b, l, r) => missions(b, l, r, first));

  if (L.buys || R.buys) {
    let back = 0;
    out.buys = map(base.buys, L.buys, R.buys, (k, b, l, r) => {
      if (!first && l && r && l.n !== r.n && (!b || (b.n !== l.n && b.n !== r.n))) back += Math.min(num(l.p), num(r.p));
      return value(b, l, r);
    });
    out.money = Math.min(MAX_MONEY, out.money + back);
  }
  mergeAdvent(B, L, R, out);
  mergeCuck(B, L, R, out);
  if (Object.keys(at).length) out.at = at;
  return out;
}

function stats(B, L, R, mode) {
  if (!L) return clone(R);
  if (!R) return clone(L);
  const first = !B;
  const base = B || {};
  const theirs = newer(L.lastSeen, R.lastSeen);
  const out = map(base, L, R, (k, b, l, r) => value(b, l, r, theirs));
  out.lastSeen = Math.max(num(L.lastSeen), num(R.lastSeen));
  out.games = map(base.games, L.games, R.games, (game, b, l, r) => {
    if (!l) return r;
    if (!r) return l;
    const g = map(b, l, r);
    g.played = count(b && b.played, l.played, r.played, first);
    g.wins = count(b && b.wins, l.wins, r.wins, first);
    g.stats = map(b && b.stats, l.stats, r.stats, (key, x, y, z) => {
      if (y === undefined) return z;
      if (z === undefined) return y;
      const m = mode(game, key);
      if (m === 'max') return Math.max(num(y), num(z));
      if (m === 'sum') return count(x, y, z, first);
      return same(y, x) ? z : same(z, x) ? y : Math.max(num(y), num(z));
    });
    if (l.records || r.records) {
      g.records = map(b && b.records, l.records, r.records, (key, x, y, z) => (!y ? z : !z ? y : num(y.score) > num(z.score) ? y : z));
    }
    return g;
  });
  return out;
}

function parkour(B, L, R) {
  if (!L) return clone(R);
  if (!R) return clone(L);
  const first = !B;
  const out = {};
  const l = L.best; const r = R.best;
  const best = !l ? r : !r ? l : l.score > r.score || (l.score === r.score && num(l.at) < num(r.at)) ? l : r;
  if (best) out.best = best;
  const day = [L.days && L.days.day, R.days && R.days.day].filter(Boolean).sort().pop();
  if (day) {
    const on = (x) => (x && x.days && x.days.day === day ? x.days : undefined);
    const [bd, ld, rd] = [on(B), on(L), on(R)];
    out.days = { day };
    for (const k of ['money', 'jumps', 'knocks']) out.days[k] = count(bd && bd[k], ld && ld[k], rd && rd[k], first);
  }
  return out;
}

function merge(base, local_, remote, { mode = () => null } = {}) {
  const b = base || {};
  return {
    account: account(b.account, local_.account, remote.account),
    wallet: wallet(b.wallet, local_.wallet, remote.wallet),
    stats: stats(b.stats, local_.stats, remote.stats, mode),
    parkour: parkour(b.parkour, local_.parkour, remote.parkour),
  };
}

module.exports = { merge, canon, same, clone, value, set, count, PARTS, MAX_MONEY };
