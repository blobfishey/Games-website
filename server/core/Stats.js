'use strict';

const fs = require('fs');
const path = require('path');

// Override with BULLIS_STATS_FILE (e.g. to keep test runs out of the real leaderboard).
const STATS_FILE = process.env.BULLIS_STATS_FILE || path.join(__dirname, '..', '..', 'data', 'stats.json');
const DATA_DIR = path.dirname(STATS_FILE);

/**
 * Tiny JSON-file persistence for the cross-game leaderboard.
 * Keyed by the browser's persistent profile id (not the socket id), so a player's
 * history follows them across sessions on the same browser.
 */
class Stats {
  constructor(registry) {
    this.registry = registry;
    this.data = { players: {} };
    this._saveTimer = null;
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(STATS_FILE)) {
        this.data = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
        this.data.players = this.data.players || {};
        if (this.migrate()) this.save();
      }
    } catch (err) {
      console.warn('Could not read stats file, starting fresh:', err.message);
    }
  }

  /** One-time moves when a game changes id. Returns true if anything changed. */
  migrate() {
    let changed = false;
    for (const entry of Object.values(this.data.players)) {
      const g = entry.games && entry.games.verity;
      // The first horror game ("Verity", pages + stare-downs) is now Granny; the new Verity has different stats.
      if (g && g.stats && ('pages' in g.stats || 'stare' in g.stats)) {
        const to = (entry.games.granny ||= { played: 0, wins: 0, stats: {} });
        to.played += g.played || 0;
        to.wins += g.wins || 0;
        for (const [k, v] of Object.entries(g.stats)) to.stats[k] = k === 'stare' ? Math.max(to.stats[k] || 0, v) : (to.stats[k] || 0) + v;
        delete entry.games.verity;
        changed = true;
      }
    }
    return changed;
  }

  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${STATS_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, STATS_FILE);
    }, 500);
  }

  /**
   * @param {string} gameId
   * @param {object[]} players   participants (room member objects)
   * @param {object} results     results passed to BaseGame#finish
   */
  recordGame(gameId, players, results) {
    const GameClass = this.registry.get(gameId);
    if (!GameClass || results.practice) return;
    const statDefs = GameClass.meta.stats;
    const winners = new Set(results.winnerIds || []);

    for (const p of players) {
      if (p.isBot || !p.profileId) continue;
      const entry = (this.data.players[p.profileId] ||= { games: {} });
      entry.name = p.name;
      entry.avatar = p.avatar;
      entry.color = p.color;
      entry.lastSeen = Date.now();
      const g = (entry.games[gameId] ||= { played: 0, wins: 0, stats: {} });
      g.played += 1;
      if (winners.has(p.id)) g.wins += 1;

      const ps = (results.playerStats && results.playerStats[p.id]) || {};
      for (const def of statDefs) {
        const v = ps[def.key];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const prev = g.stats[def.key] ?? 0;
        g.stats[def.key] = def.mode === 'max' ? Math.max(prev, v) : prev + v;
      }
      // Text records (e.g. "longest word") — kept alongside the numeric max they belong to.
      if (results.playerRecords && results.playerRecords[p.id]) {
        g.records = g.records || {};
        for (const [key, rec] of Object.entries(results.playerRecords[p.id])) {
          if (!g.records[key] || rec.score > g.records[key].score) g.records[key] = rec;
        }
      }
    }
    this.save();
  }

  /** Their name on the leaderboards now (staff renamed them, or gave them their own back). */
  rename(profileId, name) {
    const entry = this.data.players[profileId];
    if (!entry || !name || entry.name === name) return;
    entry.name = name;
    this.save();
  }

  /** Their record moves to another id (into the account they just made); the old id starts again. */
  moveTo(from, to) {
    const entry = this.data.players[from];
    if (!entry || from === to || this.data.players[to]) return false;
    this.data.players[to] = entry;
    delete this.data.players[from];
    this.save();
    return true;
  }

  leaderboard(gameId, limit = 25) {
    const rows = [];
    for (const [profileId, entry] of Object.entries(this.data.players)) {
      const g = entry.games && entry.games[gameId];
      if (!g || !g.played) continue;
      rows.push({
        profileKey: profileId.slice(0, 6),
        name: entry.name,
        avatar: entry.avatar,
        color: entry.color,
        played: g.played,
        wins: g.wins,
        winRate: Math.round((g.wins / g.played) * 100),
        stats: g.stats,
        records: g.records || {},
      });
    }
    rows.sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.played - a.played);
    return rows.slice(0, limit);
  }

  /** Wipe one game's leaderboard. Writes a backup first; returns the backup file name. */
  reset(gameId) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const backup = path.join(DATA_DIR, `stats-backup-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify(this.data, null, 2));
    for (const entry of Object.values(this.data.players)) {
      if (entry.games) delete entry.games[gameId];
    }
    this.save();
    return path.basename(backup);
  }

  profile(profileId) {
    return this.data.players[profileId] || null;
  }
}

module.exports = Stats;
