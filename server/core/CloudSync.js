'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { CloudDb, loadConfig } = require('./CloudDb');
const M = require('./CloudMerge');
const Accounts = require('./Accounts');
const Parkour = require('./Parkour');

// Cloud-linked accounts: an account (username and password) works on every server that has the same database key, with
// its money, unlocks, loadout, gun parts, missions, leaderboard stats and parkour records. The local JSON files stay
// the live data (and the saved copy when the database can't be reached); this keeps them and the database in step.
// Guests, bans, mutes, the staff log, the season and parkour's limits stay per server. Setup: README, "Cloud accounts".
//
// Each synced record keeps what it and the database last agreed on, beside it (`cs`: { t: the write's token, db, ver:
// the wallet versions, b: that part }), so both are written in one go and a three-way merge (CloudMerge.js) adds up
// what each side changed. In the database (under /bullis): accounts/<id> = { rev, seen: { serverId: its last write },
// data: a JSON string (Firebase drops empty objects and rewrites arrays) }, revs/<id> = rev (what to fetch), names/<name>
// = { id, at } (a username is claimed with a conditional write), resets/<board> = how many times it's been reset.
// cloud-sync.json (next to cloud.json): this server's id, and writes that might or might not have arrived (`pending`).

const FORMAT = 1;
const WAIT_MS = 2500; // (the longest a sign-in waits for the database)
const RETRY_MS = 20_000; // (after it couldn't be reached)
const TICK_MS = 4000;
const PULL_EVERY = 30_000;
const LIST_EVERY = 60 * 60_000; // (a backstop: every account fetched again)
const STALE_CLAIM = 10 * 60_000;
const enc = (s) => Buffer.from(String(s)).toString('base64url');
const dec = (s) => Buffer.from(String(s), 'base64url').toString('utf8');
const token = () => crypto.randomBytes(9).toString('base64url');
const noCs = (rec) => { if (!rec) return null; const { cs, ...rest } = rec; return M.clone(rest); };

class CloudSync {
  constructor({ db, stateFile, accounts, wallet, stats, parkour = null, registry, log = console.log }) {
    Object.assign(this, { db, stateFile, accounts, wallet, stats, parkour, registry, log });
    this.locks = new Map(); // id -> its sync going
    this.blocked = new Set(); // ids written by newer code
    this.downAt = 0;
    this.handlers = {};
    this.state = null;
    this._resetsAt = 0;
    this._cloudResets = {};
  }

  /** Before anything syncs: the checks, this server's id, the one-time backup. Throws a plain reason if it can't. */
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

  backup() {
    const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
    for (const file of [this.accounts.file, this.wallet.file, this.stats.file, this.parkour && this.parkour.file]) {
      if (!file || !fs.existsSync(file)) continue;
      const to = path.join(path.dirname(file), `${path.basename(file).replace(/\.json$/i, '')}.backup-${stamp}-before-cloud.json`);
      fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL);
      this.log(`  ☁️  Backup before the first cloud sync: ${to}`);
    }
  }

  saveState() {
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    const tmp = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state), { mode: 0o600 });
    fs.renameSync(tmp, this.stateFile);
  }

  // ------------------------------------------------------------ this server's side
  /** The account's four records, as they are in memory. */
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

  /** Without what a leaderboard reset has wiped since, or parkour counts from another day. */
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

  /** A reset (here or on the other server) on this account's live records. One never synced keeps what it has. */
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

  /** What this server and the database last agreed on, for each part (null: never synced). */
  base(id, doc) {
    const r = this.records(id);
    const synced = Boolean(r.account && r.account.cs && r.account.cs.db === this.db.id);
    const sent = doc && doc.seen && (this.state.pending[id] || []).find((p) => p.t === doc.seen[this.state.serverId]);
    const out = {};
    for (const k of M.PARTS) {
      const cs = r[k] && r[k].cs && r[k].cs.db === this.db.id ? r[k].cs : null;
      // (a wallet with no snapshot on a synced account was made afresh here: not a change to add up)
      const none = k === 'wallet' ? null : {};
      if (sent && (!cs || cs.t !== sent.t)) out[k] = sent.sent[k] || none; // (that write did arrive: this is our side of it)
      else if (cs) out[k] = M.clone(cs.b) || none;
      else out[k] = synced ? none : null;
    }
    if (out.wallet) out.wallet = this.migrate(out.wallet, (sent && sent.ver) || (r.wallet && r.wallet.cs && r.wallet.cs.ver));
    return this.fresh(out);
  }

  /** A wallet entry from before a wallet move, moved the same way (on a copy), so the move isn't counted twice. */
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

  /** Is anything here different from what was last synced? */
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

  // ------------------------------------------------------------ the database
  /** Run something against the database, noting when it can't be reached (said once) and when it's back. */
  async guard(fn) {
    try {
      const out = await fn();
      if (this.downAt) { this.downAt = 0; this.log('  ☁️  Cloud accounts: the database is reachable again.'); }
      return out;
    } catch (err) {
      if (err.name !== 'CloudError') throw err;
      if (!this.downAt) this.log(`  ☁️  Cloud accounts: ${err.message} Working from the saved copy; changes sync later.`);
      this.downAt = Date.now();
      throw err;
    }
  }

  get down() { return Boolean(this.downAt) && Date.now() - this.downAt < RETRY_MS; }

  /** One account, both ways (one at a time per account). */
  sync(id, depth = 0) {
    const run = (this.locks.get(id) || Promise.resolve()).catch(() => {}).then(() => this.guard(() => this._sync(id, depth)));
    this.locks.set(id, run);
    const done = () => { if (this.locks.get(id) === run) this.locks.delete(id); };
    run.then(done, done);
    return run;
  }

  async _sync(id, depth) {
    await this.resets();
    const where = `accounts/${enc(id)}`;
    for (let attempt = 0; attempt < 6; attempt++) {
      const { data: doc, etag } = await this.db.getTagged(where);
      // (nothing new on either side)
      const mine = this.records(id).account;
      if (doc && mine && mine.cs && mine.cs.t === doc.rev && !this.state.pending[id] && !this.changed(id)) return true;
      let remote = null;
      if (doc) {
        let d = null;
        try { d = JSON.parse(doc.data); } catch { d = null; }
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
      const local = this.local(id);
      if (!local.account && !remote) return false;
      const base = this.base(id, doc);
      if (remote && local.account && !base.account && attempt === 0) this.log(`  ☁️  ${local.account.username}: joining up with the copy in the database (nothing is removed).`);
      const merged = M.merge(base, local, remote || {}, { mode: (g, k) => this.statMode(g, k) });
      if (!remote || remote.account.key !== merged.account.key) await this.settleName(id, merged.account);

      const push = !remote || M.PARTS.some((k) => !M.same(merged[k] || null, remote[k] || null));
      const t = push ? token() : doc.rev;
      if (push) {
        this.flush(); // (what we're about to send must be on disk first)
        // (kept till it's applied: the one the database did get, and the latest few)
        const list = this.state.pending[id] || []; const got = doc && doc.seen && doc.seen[this.state.serverId];
        this.state.pending[id] = [...list.filter((p) => p.t === got), ...list.filter((p) => p.t !== got).slice(-6), { t, ver: this.codeVer, sent: local }];
        this.saveState();
        const body = { rev: t, seen: { ...((doc && doc.seen) || {}), [this.state.serverId]: t }, data: JSON.stringify({ f: FORMAT, ver: this.codeVer, ...merged }) };
        if (!await this.db.putIf(where, body, etag)) continue; // (the other server wrote first: again)
      }
      // (someone else here has that username: theirs is settled first)
      const other = this.accounts.byName(merged.account.username);
      if (other && other.id !== id && other.cs && depth < 1 && !this.locks.has(other.id)) await this.sync(other.id, depth + 1);
      const unsure = Boolean(this.state.pending[id]); // (a write that may have arrived without its "look again" note)
      // (the "look again" note the other server polls: owed till it's written, apply saves that with the rest)
      if (push || unsure) this.state.owed[id] = t;
      this.apply(id, local, merged, t);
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

  /** Put the merged result into the live data (all at once: nothing else runs in between) and write it down. */
  apply(id, sent, merged, t) {
    // (what's changed here while we were talking to the database goes on top)
    const now = this.local(id);
    const since = {
      account: sent.account, wallet: sent.wallet, stats: sent.stats || (now.stats ? {} : null), parkour: sent.parkour || (now.parkour ? {} : null),
    };
    const out = M.merge(since, now, merged, { mode: (g, k) => this.statMode(g, k) });
    const before = { account: M.clone(this.accounts.data.accounts[id]), wallet: M.clone(noCs(this.wallet.data.players[id])) };
    const cs = (k) => ({ t, db: this.db.id, ...(k === 'wallet' ? { ver: this.codeVer } : {}), b: M.clone(merged[k] || null) });

    const clash = this.accounts.byName(out.account.username);
    if (clash && clash.id !== id) this.suffix(clash);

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
    put(this.accounts.data.accounts, 'account'); // (last: the account shows up once the rest is there)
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

  /** The people signed in to it here hear what changed. */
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

  // ------------------------------------------------------------ usernames
  /** Claim a username (conditional write). false: it's someone else's. */
  async claim(key, id) {
    const where = `names/${enc(key)}`;
    for (let i = 0; i < 3; i++) {
      const { data, etag } = await this.db.getTagged(where);
      if (data && data.id === id) return true;
      if (data && !await this.staleClaim(data, key)) return false;
      if (await this.db.putIf(where, { id, at: Date.now() }, etag)) return true;
    }
    return false;
  }

  /** A claim left behind: old, and its account is missing or goes by another name now. */
  async staleClaim(claim, key) {
    if (Date.now() - (claim.at || 0) < STALE_CLAIM) return false;
    const doc = await this.db.get(`accounts/${enc(claim.id)}`);
    if (!doc) return true;
    try { return JSON.parse(doc.data).account.key !== key; } catch { return false; }
  }

  async releaseName(key, id) {
    const where = `names/${enc(key)}`;
    const { data, etag } = await this.db.getTagged(where);
    if (data && data.id === id) await this.db.removeIf(where, etag);
  }

  /** Two accounts with one name: the one already in the database keeps it, this one gets a number. */
  async settleName(id, account) {
    if (await this.claim(account.key, id)) return;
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

  /** The same, without the database (an account arriving takes a name an unsynced one here had). */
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

  // ------------------------------------------------------------ resets
  /** Leaderboard resets go both ways as counters: stats boards by game, and parkour's. */
  async resets(force = false) {
    const mine = () => ({
      ...Object.fromEntries(Object.entries(this.stats.data.resets || {}).map(([g, n]) => [enc(g), n])),
      ...(this.parkour && this.parkour.data.gen ? { parkour: this.parkour.data.gen } : {}),
    });
    const ahead = Object.entries(mine()).some(([k, n]) => n > (this._cloudResets[k] || 0));
    if (!force && !ahead && Date.now() - this._resetsAt < 10_000) return;
    const cloud = (await this.db.get('resets')) || {};
    let learnt = false;
    for (const [k, n] of Object.entries(cloud)) {
      if (n <= (mine()[k] || 0)) continue;
      if (k === 'parkour') { if (this.parkour) this.parkour.data.gen = n; } else (this.stats.data.resets ||= {})[dec(k)] = n;
      learnt = true;
    }
    for (const [k, n] of Object.entries(mine())) {
      if (n <= (cloud[k] || 0)) continue;
      const { data, etag } = await this.db.getTagged(`resets/${k}`);
      if (n > (data || 0) && !await this.db.putIf(`resets/${k}`, n, etag)) continue;
      cloud[k] = n;
    }
    this._cloudResets = cloud;
    this._resetsAt = Date.now();
    if (learnt) {
      for (const id of Object.keys(this.accounts.data.accounts)) this.applyReset(id);
      this.flush();
    }
  }

  // ------------------------------------------------------------ what the server asks for
  /** Wait for work, but no longer than ms (it carries on, and lands when it lands). true: done in time. */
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

  /** Fresh from the database before it's used (sign-in, staff tools). Never waits when it's known to be away. */
  pull(id, ms = WAIT_MS) {
    const work = this.sync(id);
    return this.within(work, this.down ? 0 : ms);
  }

  /** Signing in by name: fetch whoever has it (an account made on the other server). */
  pullName(name, ms = WAIT_MS) {
    const work = this.guard(async () => {
      const claim = await this.db.get(`names/${enc(Accounts.keyOf(name))}`);
      const mine = this.accounts.byName(name);
      for (const id of new Set([claim && claim.id, mine && mine.id].filter(Boolean))) await this.sync(id);
    });
    return this.within(work, this.down ? 0 : ms);
  }

  /** For a new account (or a staff rename): 'ok' claimed, 'taken', or 'unknown' (can't ask: settled at the next sync). */
  async claimName(name, id, ms = WAIT_MS) {
    let got = null;
    const work = this.guard(() => this.claim(Accounts.keyOf(name), id)).then((ok) => { got = ok; });
    await this.within(work, this.down ? 0 : ms);
    return got === null ? 'unknown' : got ? 'ok' : 'taken';
  }

  /** Send what's changed here, fetch what's changed there. */
  async cycle({ pull = true, list = false } = {}) {
    await this.guard(() => this.resets(pull || Boolean(this.downAt)));
    const one = async (id) => {
      try { await this.sync(id); } catch (err) {
        if (err.name === 'CloudError') throw err;
        console.error(`[cloud] ${id}`, err); // (one odd account doesn't stop the rest)
      }
    };
    for (const id of Object.keys(this.accounts.data.accounts)) {
      if (!this.blocked.has(id) && this.changed(id)) await one(id);
    }
    // (notes that didn't get written: with the database's own rev now, which may be newer than ours was)
    for (const id of Object.keys(this.state.owed)) {
      await this.guard(async () => { const rev = await this.db.get(`accounts/${enc(id)}/rev`); if (rev) await this.note(id, rev); });
    }
    if (!pull) return;
    const revs = (await this.guard(() => this.db.get('revs'))) || {};
    const ids = new Set(Object.keys(revs).map(dec));
    if (list) for (const k of await this.guard(() => this.db.keys('accounts'))) ids.add(dec(k));
    for (const id of ids) {
      const a = this.accounts.get(id);
      const rev = revs[enc(id)];
      // (list: every one of them now and then, whatever the notes say)
      if (list || !a || !a.cs || (rev && a.cs.t !== rev)) await one(id);
    }
  }

  /** Keep in step from now on: changes go within a few seconds; the other server's are fetched every half minute. */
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

  // ------------------------------------------------------------ setting up
  /** From the config (if any). → { cloud, line } (cloud null: everything stays as it was without it). */
  static create(stores, env = process.env) {
    const off = (line) => ({ cloud: null, line: `   ☁️  Cloud accounts: ${line}` });
    const cfg = loadConfig(env);
    if (cfg.off === 'test') return off('off (test data files are set)');
    if (cfg.off) return off('not set up (accounts stay on this computer; README: "Cloud accounts")');
    if (cfg.error) return off(`not set up: ${cfg.error}`);
    try {
      const cloud = new CloudSync({ ...stores, db: new CloudDb(cfg), stateFile: cfg.stateFile }).init();
      return { cloud, line: null };
    } catch (err) {
      return off(`off: ${err.message}`);
    }
  }

  /** The startup line, once it's been tried. */
  async hello() {
    try {
      await this.resets(true);
      return `   ☁️  Cloud accounts: linked (${new URL(this.db.url).host})`;
    } catch (err) {
      this.downAt = Date.now();
      return `   ☁️  Cloud accounts: can't reach it, so using the saved copy. ${err.message}  (npm run cloud:check explains)`;
    }
  }

  /** What people signed in here see when the other server changed their account. */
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
