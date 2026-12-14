'use strict';

const fs = require('fs');
const path = require('path');

const FILE = process.env.BULLIS_SEASON_FILE || path.join(__dirname, '..', '..', 'data', 'season.json');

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

  active() { return this.id; }

  info() { return this.id ? { ...SEASONS[this.id] } : { id: null }; }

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
