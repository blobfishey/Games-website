'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { CloudDb, SealedDb, CloudError, loadConfig } = require('./CloudDb');
const M = require('./CloudMerge');
const Accounts = require('./Accounts');
const Parkour = require('./Parkour');

const FORMAT = 1;
const WAIT_MS = 2500;
const RETRY_MS = 20_000;
const TICK_MS = 4000;
const PULL_EVERY = 30_000;
const LIST_EVERY = 60 * 60_000;
const STALE_CLAIM = 10 * 60_000;
const timestamp = () => new Date().toISOString();
const enc = (s) => Buffer.from(String(s)).toString('base64url');
const dec = (s) => Buffer.from(String(s), 'base64url').toString('utf8');
const IDENTITY = ['id', 'username', 'key', 'ownName', 'nameAt', 'renamedFrom', 'pw', 'pv', 'pwAt', 'google'];
const token = () => crypto.randomBytes(9).toString('base64url');
const noCs = (rec) => { if (!rec) return null; const { cs, ...rest } = rec; return M.clone(rest); };

class CloudSync {
  constructor({ db, stateFile, accounts, wallet, stats, parkour = null, registry, lock = null, log = console.log }) {
    Object.assign(this, { db, stateFile, accounts, wallet, stats, parkour, registry, lock, log });
    this.paused = false;
    this.locking = false;
    this.locks = new Map();
    this.blocked = new Set();
    this.downAt = 0;
    this.handlers = {};
    this.state = null;
    this._resetsAt = 0;
    this._cloudResets = {};
  }

  init() {
    if (this.accounts._readOnly || this.wallet.unreadable || this.stats.unreadable) throw new Error('one of the data files couldn\'t be read');
    this.codeVer = {};
    for (const G of this.registry.games.values()) {
      if (!G.walletMigration) continue;
      this.codeVer[G.meta.id] = G.walletMigration.version;
      if (((this.wallet.data.versions || {})[G.meta.id] || 1) !== G.walletMigration.version && this.wallet.fromFile) {
        throw new Error(`the wallets here haven't moved to version ${G.walletMigration.version} (see the messages above)`);
      }
    }
    let s = null;
    try { if (fs.existsSync(this.stateFile)) s = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { s = null; }
    this.state = { serverId: crypto.randomBytes(8).toString('hex'), pending: {}, owed: {}, ...(s || {}) };
    if (!this.state.backedUp) { this.backup(); this.state.backedUp = true; }
    this.saveState();
    this.accounts.linked = this.wallet.linked = this.stats.linked = true;
    if (this.parkour) this.parkour.linked = true;
    return this;
  }

  backup(why = 'before-cloud') {
    const stamp = new Date().toISOString().replace(why === 'before-cloud' ? /\.\d+Z$/ : /\./, why === 'before-cloud' ? 'Z' : '-').replace(/:/g, '-');
    for (const file of [this.accounts.file, this.wallet.file, this.stats.file, this.parkour && this.parkour.file]) {
      if (!file || !fs.existsSync(file)) continue;
      const to = path.join(path.dirname(file), `${path.basename(file).replace(/\.json$/i, '')}.backup-${stamp}-${why}.json`);
      fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL);
      this.log(`  ☁️  Backup (${why.replace(/-/g, ' ')}): ${to}`);
    }
  }

  saveState() {
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    const tmp = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state), { mode: 0o600 });
    fs.renameSync(tmp, this.stateFile);
  }

  records(id) {
    const P = this.parkour;
    return {
      account: this.accounts.data.accounts[id], wallet: this.wallet.data.players[id], stats: this.stats.data.players[id],
      parkour: P ? { cs: (P.data.cs || {})[id] } : undefined,
    };
  }

  local(id) {
    this.applyReset(id);
    const r = this.records(id);
    const P = this.parkour;
    const pk = P ? M.clone({ best: P.data.best[id], days: P.data.days[id] }) : null;
    return this.fresh({ account: noCs(r.account), wallet: noCs(r.wallet), stats: noCs(r.stats), parkour: pk });
  }

  fresh(parts) {
    const out = { ...parts };
    if (out.stats && out.stats.games) {
      const games = Object.fromEntries(Object.entries(out.stats.games).filter(([g, rec]) => (rec.gen || 0) >= ((this.stats.data.resets || {})[g] || 0)));
      out.stats = { ...out.stats, games };
    }
    if (out.parkour) {
      const { best, days } = out.parkour;
      const b = best && (best.gen || 0) >= ((this.parkour && this.parkour.data.gen) || 0) ? best : undefined;
      const d = days && days.day >= Parkour.dayOf(Date.now()) ? days : undefined;
      out.parkour = { ...(b ? { best: b } : {}), ...(d ? { days: d } : {}) };
    }
    return out;
  }

  applyReset(id) {
    const a = this.accounts.data.accounts[id];
    const resets = this.stats.data.resets || {};
    const s = this.stats.data.players[id];
    for (const [g, rec] of Object.entries((s && s.games) || {})) {
      if (!resets[g] || (rec.gen || 0) >= resets[g]) continue;
      if (a && a.cs) delete s.games[g]; else rec.gen = resets[g];
      this.stats.save();
    }
    const P = this.parkour;
    const best = P && P.data.best[id];
    if (best && P.data.gen && (best.gen || 0) < P.data.gen) {
      if (a && a.cs) delete P.data.best[id]; else best.gen = P.data.gen;
      P.save();
    }
  }

  base(id, doc) {
    const r = this.records(id);
    const synced = Boolean(r.account && r.account.cs && r.account.cs.db === this.db.id);
    const sent = doc && doc.seen && (this.state.pending[id] || []).find((p) => p.t === doc.seen[this.state.serverId]);
    const out = {};
    for (const k of M.PARTS) {
      const cs = r[k] && r[k].cs && r[k].cs.db === this.db.id ? r[k].cs : null;
      const none = k === 'wallet' ? null : {};
      if (sent && (!cs || cs.t !== sent.t)) out[k] = sent.sent[k] || none;
      else if (cs) out[k] = M.clone(cs.b) || none;
      else out[k] = synced ? none : null;
    }
    if (out.wallet) out.wallet = this.migrate(out.wallet, (sent && sent.ver) || (r.wallet && r.wallet.cs && r.wallet.cs.ver));
    return this.fresh(out);
  }

  migrate(entry, from) {
    let e = entry;
    for (const G of this.registry.games.values()) {
      const move = G.walletMigration;
      const v = (from && from[G.meta.id]) || 1;
      if (!e || !move || v >= move.version) continue;
      const data = { players: { x: M.clone(e) }, versions: { ...(from || {}) } };
      move.run(data, { gameId: G.meta.id, from: v, backup: null, dir: null });
      e = data.players.x;
    }
    return e;
  }

  changed(id) {
    const r = this.records(id);
    if (!r.account) return false;
    if (!r.account.cs || r.account.cs.db !== this.db.id) return true;
    const now = this.local(id);
    const was = this.fresh(Object.fromEntries(M.PARTS.map((k) => [k, M.clone(r[k] && r[k].cs && r[k].cs.b) || null])));
    return M.PARTS.some((k) => (k !== 'parkour' || this.parkour) && !M.same(now[k], was[k]));
  }

  statMode(game, key) {
    const G = this.registry.get(game);
    const def = G && (G.meta.stats || []).find((d) => d.key === key);
    return def ? (def.mode === 'max' ? 'max' : 'sum') : null;
  }

  async guard(fn) {
    try {
      const out = await fn();
      if (this.downAt) { this.downAt = 0; this.log(`  [${timestamp()}] ☁️  Cloud accounts: the database is reachable again.`); }
      return out;
    } catch (err) {
      if (err.name !== 'CloudError') throw err;
      if (err.code === 'sealed') { await this.lock?.tripped(); throw err; }
      if (!this.downAt) this.log(`  [${timestamp()}] ☁️  Cloud accounts: ${err.message} Working from the saved copy; changes sync later.`);
      this.downAt = Date.now();
      throw err;
    }
  }

  get down() { return Boolean(this.downAt) && Date.now() - this.downAt < RETRY_MS; }

  get ownerGuard() {
    return Boolean(this.lock && this.lock.owner && (this.db.sealed || this.locking));
  }

  async mayWrite() {
    if (this.paused) return false;
    return !this.lock || this.lock.mayWrite(this.state.epoch || 0);
  }

  sync(id, depth = 0) {
    const run = (this.locks.get(id) || Promise.resolve()).catch(() => {}).then(async () => (await this.mayWrite() ? this.guard(() => this._sync(id, depth)) : false));
    this.locks.set(id, run);
    const done = () => { if (this.locks.get(id) === run) this.locks.delete(id); };
    run.then(done, done);
    return run;
  }

  async _sync(id, depth) {
    await this.resets();
    const where = `accounts/${enc(id)}`;
    for (let attempt = 0; attempt < 6; attempt++) {
      const tagged = await this.db.getTagged(where);
      const { etag, bad } = tagged;
      let doc = tagged.data;
      const guard = this.ownerGuard;
      if (bad && !guard) throw new CloudError('sealed', 'An account in the database can\'t be read by this copy of the game.');
      const mine = this.records(id).account;
      if (doc && mine && mine.cs && mine.cs.t === doc.rev && !this.state.pending[id] && !this.changed(id)) return true;
      let remote = null;
      let d = null;
      if (doc) {
        try { d = JSON.parse(doc.data); } catch { d = null; }
        const spoiled = guard && mine && mine.cs && (!d || !d.account
          || Boolean(mine.cs.n && (d.n || 0) <= mine.cs.n && doc.rev !== mine.cs.t));
        if (spoiled) {
          this.log(`  ☁️  ${mine.username}: the database's copy was damaged or older than this one, so it's written again.`);
          doc = null;
        }
      }
      if (doc) {
        const newer = !d || d.f > FORMAT || Object.entries(d.ver || {}).some(([g, v]) => v > (this.codeVer[g] || 0));
        if (newer) {
          if (!this.blocked.has(id)) this.log(`  ☁️  ${(d && d.account && d.account.username) || id}: saved by a newer version of the game. Pull the latest code (git pull, npm install) to sync it.`);
          this.blocked.add(id);
          return false;
        }
        remote = { account: d.account, wallet: this.migrate(d.wallet, d.ver), stats: d.stats, parkour: d.parkour };
        remote = this.fresh(remote);
      }
      this.blocked.delete(id);
      if (this.lock && this.lock.locked) return false;
      const local = this.local(id);
      if (!local.account && !remote) return false;
      const base = this.base(id, doc);
      if (remote && local.account && !base.account && attempt === 0) this.log(`  ☁️  ${local.account.username}: joining up with the copy in the database (nothing is removed).`);
      const theirs = remote;
      if (guard && remote && remote.account && local.account && mine && mine.cs) {
        const account = { ...remote.account };
        for (const k of IDENTITY) if (local.account[k] === undefined) delete account[k]; else account[k] = local.account[k];
        remote = { ...remote, account };
      }
      const merged = M.merge(base, local, remote || {}, { mode: (g, k) => this.statMode(g, k) });
      if (!theirs || theirs.account.key !== merged.account.key) await this.settleName(id, merged.account);

      const push = !theirs || M.PARTS.some((k) => !M.same(merged[k] || null, theirs[k] || null));
      const t = push ? token() : doc.rev;
      const n = !this.db.sealed ? 0 : push ? Math.max((d && d.n) || 0, (mine && mine.cs && mine.cs.n) || 0) + 1 : (d && d.n) || 0;
      if (push) {
        this.flush();
        const list = this.state.pending[id] || []; const got = doc && doc.seen && doc.seen[this.state.serverId];
        this.state.pending[id] = [...list.filter((p) => p.t === got), ...list.filter((p) => p.t !== got).slice(-6), { t, ver: this.codeVer, sent: local }];
        this.saveState();
        const body = { rev: t, seen: { ...((doc && doc.seen) || {}), [this.state.serverId]: t }, data: JSON.stringify({ f: FORMAT, ver: this.codeVer, ...(n ? { n } : {}), ...merged }) };
        if (!await this.db.putIf(where, body, etag)) continue;
      }
      const other = this.accounts.byName(merged.account.username);
      if (other && other.id !== id && other.cs && depth < 1 && !this.locks.has(other.id)) await this.sync(other.id, depth + 1);
      const unsure = Boolean(this.state.pending[id]);
      if (push || unsure) this.state.owed[id] = t;
      if (this.lock && this.lock.locked) return false;
      this.apply(id, local, merged, t, n);
      if (this.state.owed[id]) await this.note(id, t);
      if (base.account && base.account.key && base.account.key !== merged.account.key) await this.releaseName(base.account.key, id);
      return true;
    }
    return false;
  }

  async note(id, t) {
    await this.db.put(`revs/${enc(id)}`, t);
    delete this.state.owed[id];
    this.saveState();
  }

  apply(id, sent, merged, t, n = 0) {
    const now = this.local(id);
    const since = {
      account: sent.account, wallet: sent.wallet, stats: sent.stats || (now.stats ? {} : null), parkour: sent.parkour || (now.parkour ? {} : null),
    };
    const out = M.merge(since, now, merged, { mode: (g, k) => this.statMode(g, k) });
    const before = { account: M.clone(this.accounts.data.accounts[id]), wallet: M.clone(noCs(this.wallet.data.players[id])) };
    const cs = (k) => ({ t, db: this.db.id, ...(k === 'wallet' ? { ver: this.codeVer } : {}), ...(k === 'account' && n ? { n } : {}), b: M.clone(merged[k] || null) });

    const clash = this.accounts.byName(out.account.username);
    if (clash && clash.id !== id) { if (this.ownerGuard && clash.cs) this.rename(out.account, id); else this.suffix(clash); }

    const put = (store, k) => {
      if (!out[k]) return;
      const rec = store[id] || (store[id] = {});
      for (const key of Object.keys(rec)) if (out[k][key] === undefined) delete rec[key];
      for (const [key, v] of Object.entries(out[k])) if (!M.same(rec[key], v)) rec[key] = M.clone(v);
      rec.cs = cs(k);
    };
    put(this.wallet.data.players, 'wallet');
    put(this.stats.data.players, 'stats');
    const P = this.parkour;
    if (P) {
      const { best, days } = out.parkour || {};
      if (best) P.data.best[id] = M.clone(best); else delete P.data.best[id];
      if (days) P.data.days[id] = M.clone(days); else delete P.data.days[id];
      (P.data.cs ||= {})[id] = cs('parkour');
    }
    put(this.accounts.data.accounts, 'account');
    this.flush();
    delete this.state.pending[id];
    this.saveState();
    this.tell(id, before);
  }

  flush() {
    this.wallet.saveNow();
    this.stats.saveNow();
    if (this.parkour) this.parkour.saveNow();
    this.accounts.save();
  }

  tell(id, before) {
    const a = this.accounts.get(id);
    const was = before.account;
    if (was && a) {
      if ((was.pv || 1) !== (a.pv || 1)) this.handlers.password?.(id);
      else if (was.username !== a.username) this.handlers.renamed?.(id, a.username);
    }
    const e = noCs(this.wallet.data.players[id]);
    if (before.wallet && e && !M.same(before.wallet, e)) this.handlers.wallet?.(id, !M.same(before.wallet.missions, e.missions));
  }

  async claim(key, id) {
    const where = `names/${enc(key)}`;
    for (let i = 0; i < 3; i++) {
      const { data, etag, bad } = await this.db.getTagged(where);
      if (bad && !this.ownerGuard) throw new CloudError('sealed', 'A username in the database can\'t be read by this copy of the game.');
      if (data && data.id === id) return true;
      if (data && !await this.staleClaim(data, key)) return false;
      if (await this.db.putIf(where, { id, at: Date.now() }, etag)) return true;
    }
    return false;
  }

  async staleClaim(claim, key) {
    if (Date.now() - (claim.at || 0) < STALE_CLAIM) return false;
    const doc = await this.db.get(`accounts/${enc(claim.id)}`, { skipBad: this.ownerGuard });
    if (!doc) return true;
    try { return JSON.parse(doc.data).account.key !== key; } catch { return false; }
  }

  async releaseName(key, id) {
    const where = `names/${enc(key)}`;
    const { data, etag } = await this.db.getTagged(where);
    if (data && data.id === id) await this.db.removeIf(where, etag);
  }

  async settleName(id, account) {
    if (await this.claim(account.key, id)) return;
    const shared = this.accounts.data.accounts[id];
    if (this.ownerGuard && shared && shared.cs) { await this.db.put(`names/${enc(account.key)}`, { id, at: Date.now() }); return; }
    const stem = account.username; const was = account.key;
    for (let n = 2; n < 1000; n++) {
      const name = `${stem.slice(0, 20 - String(n).length).trimEnd()}${n}`;
      if (this.accounts.taken(name, id) || !await this.claim(Accounts.keyOf(name), id)) continue;
      account.username = name; account.key = Accounts.keyOf(name); account.renamedFrom = was;
      this.log(`  ☁️  Name clash: another account already has "${stem}" in the database, so this server's "${stem}" is now "${name}". Both are kept.`);
      return;
    }
    throw new Error(`No free name near "${stem}".`);
  }

  rename(account, id) {
    const stem = account.username; const was = account.key;
    for (let n = 2; n < 1000; n++) {
      const name = `${stem.slice(0, 20 - String(n).length).trimEnd()}${n}`;
      if (this.accounts.taken(name, id)) continue;
      account.username = name; account.key = Accounts.keyOf(name); account.renamedFrom = was;
      this.log(`  ☁️  Name clash: another account here is already "${stem}", so the one from the database is "${name}". Both are kept.`);
      return;
    }
  }

  suffix(a) {
    const stem = a.username; const was = a.key;
    for (let n = 2; n < 1000; n++) {
      const name = `${stem.slice(0, 20 - String(n).length).trimEnd()}${n}`;
      if (this.accounts.taken(name, a.id)) continue;
      a.username = name; a.key = Accounts.keyOf(name); a.renamedFrom = was; delete a.nameAt;
      this.log(`  ☁️  Name clash: the account "${stem}" made on this server is now "${name}" (the name belongs to an account in the database). Both are kept.`);
      this.handlers.renamed?.(a.id, name);
      return;
    }
  }

  async resets(force = false) {
    const mine = () => ({
      ...Object.fromEntries(Object.entries(this.stats.data.resets || {}).map(([g, n]) => [enc(g), n])),
      ...(this.parkour && this.parkour.data.gen ? { parkour: this.parkour.data.gen } : {}),
    });
    const ahead = Object.entries(mine()).some(([k, n]) => n > (this._cloudResets[k] || 0));
    if (!force && !ahead && Date.now() - this._resetsAt < 10_000) return;
    const guard = this.ownerGuard;
    const cloud = (await this.db.get('resets', { skipBad: guard })) || {};
    let learnt = false;
    for (const [k, n] of Object.entries(cloud)) {
      if (guard || n <= (mine()[k] || 0)) continue;
      if (k === 'parkour') { if (this.parkour) this.parkour.data.gen = n; } else (this.stats.data.resets ||= {})[dec(k)] = n;
      learnt = true;
    }
    const all = { ...(guard ? Object.fromEntries(Object.keys(cloud).map((k) => [k, 0])) : {}), ...mine() };
    for (const [k, n] of Object.entries(all)) {
      if (guard ? n === (cloud[k] || 0) : n <= (cloud[k] || 0)) continue;
      const { data, etag, bad } = await this.db.getTagged(`resets/${k}`);
      if (bad && !guard) throw new CloudError('sealed', 'A leaderboard reset in the database can\'t be read by this copy of the game.');
      if ((guard || n > (data || 0)) && !await this.db.putIf(`resets/${k}`, n, etag)) continue;
      cloud[k] = n;
    }
    this._cloudResets = cloud;
    this._resetsAt = Date.now();
    if (learnt) {
      for (const id of Object.keys(this.accounts.data.accounts)) this.applyReset(id);
      this.flush();
    }
  }

  within(work, ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ms);
      work.then(() => { clearTimeout(timer); resolve(true); }, (err) => {
        clearTimeout(timer);
        if (err.name !== 'CloudError') console.error('[cloud]', err);
        resolve(false);
      });
    });
  }

  pull(id, ms = WAIT_MS) {
    const work = this.sync(id);
    return this.within(work, this.down ? 0 : ms);
  }

  pullName(name, ms = WAIT_MS) {
    const work = this.guard(async () => {
      if (!await this.mayWrite()) return;
      const claim = await this.db.get(`names/${enc(Accounts.keyOf(name))}`, { skipBad: this.ownerGuard });
      const mine = this.accounts.byName(name);
      for (const id of new Set([claim && claim.id, mine && mine.id].filter(Boolean))) await this.sync(id);
    });
    return this.within(work, this.down ? 0 : ms);
  }

  async claimName(name, id, ms = WAIT_MS) {
    let got = null;
    const work = this.guard(async () => (await this.mayWrite() ? this.claim(Accounts.keyOf(name), id) : null)).then((ok) => { got = ok; });
    await this.within(work, this.down ? 0 : ms);
    return got === null ? 'unknown' : got ? 'ok' : 'taken';
  }

  async cycle({ pull = true, list = false } = {}) {
    if (!await this.mayWrite()) return;
    await this.guard(() => this.resets(pull || Boolean(this.downAt)));
    const one = async (id) => {
      try { await this.sync(id); } catch (err) {
        if (err.name === 'CloudError') throw err;
        console.error(`[cloud] ${id}`, err);
      }
    };
    for (const id of Object.keys(this.accounts.data.accounts)) {
      if (!this.blocked.has(id) && this.changed(id)) await one(id);
    }
    for (const id of Object.keys(this.state.owed)) {
      await this.guard(async () => { const rev = await this.db.get(`accounts/${enc(id)}/rev`, { skipBad: this.ownerGuard }); if (rev) await this.note(id, rev); });
    }
    if (!pull) return;
    const skipBad = this.ownerGuard;
    const revs = (await this.guard(() => this.db.get('revs', { skipBad }))) || {};
    const ids = new Set(Object.keys(revs).map(dec));
    if (list) for (const k of await this.guard(() => this.db.keys('accounts', { skipBad }))) ids.add(dec(k));
    const gone = new Set();
    if (skipBad) {
      const there = new Set((await this.guard(() => this.db.keys('accounts', { skipBad }))).map(dec));
      for (const a of Object.values(this.accounts.data.accounts)) if (a.cs && !there.has(a.id)) { gone.add(a.id); ids.add(a.id); }
    }
    for (const id of ids) {
      const a = this.accounts.get(id);
      const rev = revs[enc(id)];
      if (list || gone.has(id) || !a || !a.cs || (rev && a.cs.t !== rev)) await one(id);
    }
  }

  async join() {
    const epoch = this.db.sealed ? this.db.epoch : 0;
    if (!epoch || (this.lock && this.lock.owner) || this.state.epoch === epoch) return;
    await Promise.allSettled([...this.locks.values()]);
    const docs = [];
    for (const k of await this.guard(() => this.db.keys('accounts'))) {
      const { data: doc, bad } = await this.guard(() => this.db.getTagged(`accounts/${k}`));
      if (bad) { await this.lock?.tripped(); throw new CloudError('sealed', 'An account can\'t be read.'); }
      let d = null;
      try { d = doc ? JSON.parse(doc.data) : null; } catch { d = null; }
      if (!d || !d.account || d.f > FORMAT || Object.entries(d.ver || {}).some(([g, v]) => v > (this.codeVer[g] || 0))) continue;
      docs.push({ id: dec(k), t: doc.rev, d });
    }
    const resets = (await this.guard(() => this.db.get('resets'))) || {};

    this.flush();
    this.backup(`before-epoch-${epoch}`);
    const P = this.parkour;
    this.accounts.data.accounts = {};
    this.wallet.data.players = {};
    this.stats.data.players = {};
    this.stats.data.resets = Object.fromEntries(Object.entries(resets).filter(([k]) => k !== 'parkour').map(([k, v]) => [dec(k), v]));
    if (P) Object.assign(P.data, { best: {}, days: {}, cs: {}, gen: resets.parkour || 0 });
    for (const { id, t, d } of docs) {
      const parts = this.fresh({ account: d.account, wallet: this.migrate(d.wallet, d.ver), stats: d.stats, parkour: d.parkour });
      const cs = (k) => ({ t, db: this.db.id, ...(k === 'wallet' ? { ver: this.codeVer } : {}), ...(k === 'account' && d.n ? { n: d.n } : {}), b: M.clone(parts[k] || null) });
      if (parts.wallet) this.wallet.data.players[id] = { ...M.clone(parts.wallet), cs: cs('wallet') };
      if (parts.stats) this.stats.data.players[id] = { ...M.clone(parts.stats), cs: cs('stats') };
      if (P) {
        if (parts.parkour && parts.parkour.best) P.data.best[id] = M.clone(parts.parkour.best);
        if (parts.parkour && parts.parkour.days) P.data.days[id] = M.clone(parts.parkour.days);
        P.data.cs[id] = cs('parkour');
      }
      this.accounts.data.accounts[id] = { ...M.clone(parts.account), cs: cs('account') };
    }
    this.state.pending = {}; this.state.owed = {}; this.state.epoch = epoch;
    this.flush();
    this.saveState();
    this.log(`  ☁️  Loaded the shared accounts for this version (${docs.length}). The files from before are kept as backups.`);
  }

  start() {
    let busy = false; let pulled = 0; let listed = 0;
    const tick = async () => {
      if (busy || this.down) return;
      busy = true;
      try {
        const now = Date.now();
        const list = now - listed >= LIST_EVERY;
        const pull = list || now - pulled >= (Number(process.env.BULLIS_CLOUD_PULL_MS) || PULL_EVERY);
        await this.cycle({ pull, list });
        if (pull) pulled = now;
        if (list) listed = now;
      } catch (err) {
        if (err.name !== 'CloudError') console.error('[cloud]', err);
      } finally { busy = false; }
    };
    this.timer = setInterval(tick, Number(process.env.BULLIS_CLOUD_TICK_MS) || TICK_MS);
    if (this.timer.unref) this.timer.unref();
    this.first = tick();
    return this;
  }

  stop() { clearInterval(this.timer); }

  static create(stores, env = process.env, lock = stores.lock || null) {
    const off = (line) => ({ cloud: null, line: `   ☁️  Cloud accounts: ${line}` });
    const cfg = loadConfig(env);
    if (cfg.off === 'test') return off('off (test data files are set)');
    if (cfg.off) return off('not set up (accounts stay on this computer; README: "Cloud accounts")');
    if (cfg.error) return off(`not set up: ${cfg.error}`);
    try {
      const raw = new CloudDb(cfg);
      if (lock) lock.db = raw;
      const epoch = lock ? lock.epoch() : 0;
      const code = epoch ? lock.codeFor(epoch) : null;
      if (epoch && !code) return off('off: the code for the current lock isn\'t here (git pull).');
      const db = epoch ? new SealedDb(raw, epoch, code) : raw;
      const cloud = new CloudSync({ ...stores, lock, db, stateFile: cfg.stateFile }).init();
      return { cloud, line: null };
    } catch (err) {
      return off(`off: ${err.message}`);
    }
  }

  async hello() {
    try {
      if (!await this.mayWrite()) return `   ☁️  Cloud accounts: waiting (${this.paused ? 'a lock is being made' : 'update required'})`;
      await this.resets(true);
      return `   ☁️  Cloud accounts: linked (${new URL(this.db.url).host})`;
    } catch (err) {
      this.downAt = Date.now();
      return `   ☁️  Cloud accounts: can't reach it, so using the saved copy. ${err.message}  (npm run cloud:check explains)`;
    }
  }

  wire({ manager, wallet, staff }) {
    this.handlers = {
      wallet: (id, missions) => {
        wallet.push(id);
        if (!missions) return;
        for (const room of manager.rooms.values()) if (room.game && room.game.msn && room.game.msn.has(id)) room.game.missionsChanged(id);
      },
      password: (id) => staff.signOutAccount(id, 'Your password was changed on the other server. Sign in with the new one.'),
      renamed: (id, name) => {
        const room = staff.findPlayerRoom(id);
        if (room) room.forceRename(id, name);
        staff.accountRenamed(id, name, `✨ Your username is ${name} now (changed on the other server, or the old one was taken).`);
      },
    };
  }
}

module.exports = CloudSync;
