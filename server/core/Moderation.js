'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
// (BULLIS_BANS_FILE / BULLIS_STAFF_LOG: tests keep out of the real ones)
const BANS_FILE = process.env.BULLIS_BANS_FILE || path.join(DATA_DIR, 'bans.json');
const LOG_FILE = process.env.BULLIS_STAFF_LOG || path.join(DATA_DIR, 'staff-log.jsonl');
const LOG_MEMORY = 300;

/** Bans (persisted), chat mutes (in memory) and the staff audit log. */
class Moderation {
  constructor() {
    this.bans = [];
    this.mutes = new Map(); // playerId -> until
    this.log = [];
    try {
      if (fs.existsSync(BANS_FILE)) this.bans = JSON.parse(fs.readFileSync(BANS_FILE, 'utf8'));
    } catch { this.bans = []; }
    try {
      if (fs.existsSync(LOG_FILE)) {
        this.log = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-LOG_MEMORY)
          .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
      }
    } catch { this.log = []; }
  }

  _saveBans() {
    this.bans = this.bans.filter((b) => !b.until || b.until > Date.now());
    fs.writeFileSync(BANS_FILE, JSON.stringify(this.bans, null, 2));
  }

  /**
   * @returns ban record or null. browserId: the id their browser has (signed in to an account, playerId is the
   * account's): a ban also covers the browsers they were on when banned (`alts`), so signing out doesn't get round it.
   */
  banFor(playerId, email, browserId = null) {
    const now = Date.now();
    return this.bans.find((b) => (!b.until || b.until > now)
      && ((playerId && b.playerId === playerId) || (email && b.email && b.email === email)
        || (browserId && (b.playerId === browserId || (b.alts && b.alts.includes(browserId)))))) || null;
  }

  ban({ playerId, email, name, minutes, reason, by, alts = [] }) {
    this.bans = this.bans.filter((b) => b.playerId !== playerId);
    const rec = {
      playerId, email: email || null, name, reason: reason || '', by,
      at: Date.now(), until: minutes > 0 ? Date.now() + minutes * 60_000 : null,
    };
    alts = [...new Set(alts)].filter((a) => a && a !== playerId);
    if (alts.length) rec.alts = alts;
    this.bans.push(rec);
    this._saveBans();
    return rec;
  }

  unban(playerId) {
    this.bans = this.bans.filter((b) => b.playerId !== playerId);
    this._saveBans();
  }

  activeBans() {
    const now = Date.now();
    return this.bans.filter((b) => !b.until || b.until > now);
  }

  mute(playerId, minutes) {
    this.mutes.set(playerId, Date.now() + minutes * 60_000);
  }

  /** A mute moves with them (into the account they just made). */
  moveMute(from, to) {
    const until = this.mutes.get(from);
    if (!until) return;
    this.mutes.delete(from);
    this.mutes.set(to, until);
  }

  unmute(playerId) {
    this.mutes.delete(playerId);
  }

  mutedUntil(playerId) {
    const until = this.mutes.get(playerId);
    if (!until) return 0;
    if (until < Date.now()) {
      this.mutes.delete(playerId);
      return 0;
    }
    return until;
  }

  activeMutes() {
    return [...this.mutes].filter(([, u]) => u > Date.now()).map(([playerId, until]) => ({ playerId, until }));
  }

  /** Append to the audit log. */
  record(by, action, detail = '') {
    const entry = { t: Date.now(), by, action, detail };
    this.log.push(entry);
    if (this.log.length > LOG_MEMORY) this.log.shift();
    fs.appendFile(LOG_FILE, `${JSON.stringify(entry)}\n`, () => {});
    return entry;
  }
}

module.exports = Moderation;
