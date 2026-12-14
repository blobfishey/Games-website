'use strict';

const fs = require('fs');
const path = require('path');

// The site's season (its look, its music, and what the games add for it): a staff switch, saved here so it survives a
// restart. Override the file with BULLIS_SEASON_FILE (tests: a temp file). No file at all: the first season below is on
// (it was installed that way); once staff flip it, the file says.
const FILE = process.env.BULLIS_SEASON_FILE || path.join(__dirname, '..', '..', 'data', 'season.json');

/**
 * Every season the site knows. Another one later: an entry here (its look: public/css/<id>.css under html.season-<id>;
 * its music: public/js/core/music.js PIECES, the tunes in public/js/core/carols.js; whatever a game adds: the game reads `room.manager.season.active()`).
 */
const SEASONS = {
  winter: { id: 'winter', name: 'Winter', icon: '🎄' },
};
const DEFAULT = 'winter';

class Season {
  constructor(file = FILE) {
    this.file = file;
    this.id = DEFAULT;
    this.by = null;
    this.at = 0;
    this.listeners = [];
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.id = d && SEASONS[d.id] ? d.id : null;
      this.by = d.by || null;
      this.at = d.at || 0;
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn(`  ⚠️  ${this.file} unreadable: the season stays ${DEFAULT} (${err.message})`);
    }
  }

  /** The season that's on ('winter'), or null. */
  active() { return this.id; }

  /** What every browser is told: { id, name, icon } or { id: null }. */
  info() { return this.id ? { ...SEASONS[this.id] } : { id: null }; }

  /** Staff: a season on (its id), or off (null). Saved at once; everyone connected is told (onChange). */
  set(id, by = null) {
    const next = id && SEASONS[id] ? id : null;
    if (next === this.id) return false;
    this.id = next; this.by = by; this.at = Date.now();
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ id: this.id, by: this.by, at: this.at }, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) { console.warn(`  ⚠️  couldn't save the season: ${err.message}`); }
    for (const fn of this.listeners) { try { fn(this.info()); } catch (err) { console.error(err); } }
    return true;
  }

  onChange(fn) { this.listeners.push(fn); }
}

Season.SEASONS = SEASONS;
Season.DEFAULT = DEFAULT;
module.exports = Season;
