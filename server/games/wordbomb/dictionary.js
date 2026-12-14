'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Word list + prompt ("syllable") generator for Word Bomb.
 *
 * Base list: the `word-list` package (~275k English words incl. plurals/inflections).
 * Add company jargon, team names, etc. to data/custom-words.txt (one per line).
 * data/banned-words.txt: words removed from the dictionary entirely.
 * data/profanity.txt: words hidden by the "work-friendly" filter (exact words, or
 *   "*root" to block every word containing that root).
 */

const CUSTOM_FILE = path.join(__dirname, '..', '..', '..', 'data', 'custom-words.txt');
const BANNED_FILE = path.join(__dirname, '..', '..', '..', 'data', 'banned-words.txt');
const PROFANITY_FILE = path.join(__dirname, '..', '..', '..', 'data', 'profanity.txt');

// Number of dictionary words containing the prompt, per difficulty.
const DIFFICULTIES = {
  beginner: { min: 5000, max: Infinity, label: 'Beginner' },
  easy: { min: 1500, max: Infinity, label: 'Easy' },
  normal: { min: 500, max: Infinity, label: 'Normal' },
  hard: { min: 150, max: 1500, label: 'Hard' },
  insane: { min: 30, max: 300, label: 'Insane' },
};

const HEADERS = {
  custom: '# Custom words for Word Bomb — one per line, lowercase letters only.\n'
    + '# Add company names, product names, team jargon, inside jokes, etc.\n'
    + '# Managed from the staff panel too (changes apply instantly).',
  banned: '# Words that should NOT be accepted in Word Bomb — one per line.\n'
    + '# Managed from the staff panel too (changes apply instantly).',
  profanity: '# Work-friendly filter for Word Bomb (used when the room\'s "Work-friendly words" setting is on,\n'
    + '# and always for bots and "could have played" hints).\n'
    + '#   word    → blocks exactly that word\n'
    + '#   *root   → blocks every word containing that root (careful: "*ass" would block "class")',
};

function writeList(file, header, items) {
  fs.writeFileSync(file, `${header}\n${[...new Set(items)].sort().join('\n')}\n`);
}

const parseWords = (input) => [...new Set(String(input || '').toLowerCase().split(/[\s,;]+/).map((w) => w.trim()).filter(Boolean))];

function readList(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w && !w.startsWith('#'));
}

class Dictionary {
  constructor() {
    this.words = new Set();
    this.list = [];
    this.promptCounts = new Map();
    this.pools = {};
    this.profane = new Set();
    this.profaneRoots = [];
    this.base = new Set();
    this.custom = new Set();
    this.banned = new Set();
  }

  load() {
    const started = Date.now();
    const base = fs.readFileSync(require('word-list'), 'utf8').split('\n');
    const banned = new Set(readList(BANNED_FILE));
    const custom = readList(CUSTOM_FILE);
    this.banned = banned;
    this.custom = new Set(custom);
    for (const raw of base) {
      const w = raw.trim().toLowerCase();
      if (/^[a-z]{2,}$/.test(w)) this.base.add(w);
    }
    for (const entry of readList(PROFANITY_FILE)) {
      if (entry.startsWith('*')) this.profaneRoots.push(entry.slice(1));
      else this.profane.add(entry);
    }
    for (const raw of base.concat(custom)) {
      const w = raw.trim().toLowerCase();
      if (/^[a-z]{2,}$/.test(w) && !banned.has(w)) this.words.add(w);
    }
    this.list = [...this.words];

    for (const w of this.list) {
      const seen = new Set();
      for (let len = 2; len <= 3; len++) {
        for (let i = 0; i + len <= w.length; i++) seen.add(w.slice(i, i + len));
      }
      for (const s of seen) this.promptCounts.set(s, (this.promptCounts.get(s) || 0) + 1);
    }

    for (const [key, d] of Object.entries(DIFFICULTIES)) {
      const all = [...this.promptCounts].filter(([, n]) => n >= d.min && n < d.max).map(([s]) => s);
      this.pools[key] = {
        mixed: all,
        2: all.filter((s) => s.length === 2),
        3: all.filter((s) => s.length === 3),
      };
    }
    console.log(`     📖 dictionary: ${this.list.length.toLocaleString()} words (${custom.length} custom), `
      + `${this.promptCounts.size.toLocaleString()} prompts in ${Date.now() - started}ms`);
  }

  has(word) {
    return this.words.has(word);
  }

  _addLive(w) {
    if (this.words.has(w)) return;
    this.words.add(w);
    this.list.push(w);
    const seen = new Set();
    for (let len = 2; len <= 3; len++) for (let i = 0; i + len <= w.length; i++) seen.add(w.slice(i, i + len));
    for (const s of seen) this.promptCounts.set(s, (this.promptCounts.get(s) || 0) + 1);
  }

  _removeLive(words) {
    const gone = new Set(words.filter((w) => this.words.delete(w)));
    if (gone.size) this.list = this.list.filter((w) => !gone.has(w));
    return gone.size;
  }

  _saveProfanity() {
    writeList(PROFANITY_FILE, HEADERS.profanity, [...this.profane, ...this.profaneRoots.map((r) => `*${r}`)]);
  }

  viewCommand(cmd, params = {}, state = {}) {
    const words = parseWords(params.words);
    const valid = words.filter((w) => /^[a-z]{2,50}$/.test(w));
    const invalid = words.filter((w) => !/^[a-z]{2,50}$/.test(w));
    const of = (list) => (state[list] ||= { add: new Set(), drop: new Set() });
    const add = (list, ws) => { for (const w of ws) { of(list).add.add(w); of(list).drop.delete(w); } };
    const drop = (list, ws) => { for (const w of ws) { of(list).drop.add(w); of(list).add.delete(w); } };
    const listed = (list, real) => [...new Set([...real, ...of(list).add])].filter((w) => !of(list).drop.has(w)).sort();
    const custom = () => listed('custom', this.custom);
    const banned = () => listed('banned', this.banned);
    switch (cmd) {
      case 'summary': {
        const s = this.staffCommand('summary');
        return { ...s, custom: custom().length, banned: banned().length, words: s.words + custom().length - this.custom.size };
      }
      case 'check': {
        const r = this.staffCommand('check', params);
        const w = r.word;
        const isCustom = custom().includes(w); const isBanned = banned().includes(w);
        return { ...r, custom: isCustom, banned: isBanned, valid: !isBanned && (r.inBaseList || isCustom) };
      }
      case 'explore': return this.staffCommand('explore', params);
      case 'listCustom': return { items: custom() };
      case 'listBanned': return { items: banned() };
      case 'listProfanity': return { items: listed('profanity', this.staffCommand('listProfanity').items) };
      case 'addWords': add('custom', valid); drop('banned', valid); return { added: valid, invalid, log: `Added words: ${valid.join(', ')}` };
      case 'removeWords': {
        const removed = valid.filter((w) => custom().includes(w));
        drop('custom', removed);
        return { removed, log: `Removed custom words: ${removed.join(', ')}` };
      }
      case 'banWords': {
        const n = valid.filter((w) => this.words.has(w) && !banned().includes(w)).length;
        add('banned', valid);
        return { banned: valid, removedFromDictionary: n, invalid, log: `Banned words: ${valid.join(', ')}` };
      }
      case 'unbanWords': {
        const unbanned = valid.filter((w) => banned().includes(w));
        drop('banned', unbanned);
        return { unbanned, log: `Unbanned words: ${unbanned.join(', ')}` };
      }
      case 'addProfanity': {
        const entries = words.filter((w) => /^\*?[a-z]{2,50}$/.test(w));
        add('profanity', entries);
        return { added: entries, log: `Added to work-friendly filter: ${entries.join(', ')}` };
      }
      case 'removeProfanity': drop('profanity', words); return { removed: words, log: `Removed from work-friendly filter: ${words.join(', ')}` };
      default: return this.staffCommand('', params); // (unknown: the same answer as ever)
    }
  }

  staffCommand(cmd, params = {}) {
    const words = parseWords(params.words);
    const valid = words.filter((w) => /^[a-z]{2,50}$/.test(w));
    const invalid = words.filter((w) => !/^[a-z]{2,50}$/.test(w));
    switch (cmd) {
      case 'summary':
        return {
          words: this.words.size, custom: this.custom.size, banned: this.banned.size,
          profanity: this.profane.size + this.profaneRoots.length, prompts: this.promptCounts.size,
        };
      case 'check': {
        const w = String(params.word || '').toLowerCase().trim();
        return {
          word: w,
          valid: this.words.has(w),
          clean: this.isClean(w),
          custom: this.custom.has(w),
          banned: this.banned.has(w),
          inBaseList: this.base.has(w),
        };
      }
      case 'listCustom': return { items: [...this.custom].sort() };
      case 'listBanned': return { items: [...this.banned].sort() };
      case 'listProfanity': return { items: [...this.profane, ...this.profaneRoots.map((r) => `*${r}`)].sort() };
      case 'addWords': {
        for (const w of valid) {
          this.custom.add(w);
          this.banned.delete(w);
          this._addLive(w);
        }
        writeList(CUSTOM_FILE, HEADERS.custom, [...this.custom]);
        writeList(BANNED_FILE, HEADERS.banned, [...this.banned]);
        return { added: valid, invalid, log: `Added words: ${valid.join(', ')}` };
      }
      case 'removeWords': {
        const removed = valid.filter((w) => this.custom.delete(w));
        this._removeLive(removed.filter((w) => !this.base.has(w)));
        writeList(CUSTOM_FILE, HEADERS.custom, [...this.custom]);
        return { removed, log: `Removed custom words: ${removed.join(', ')}` };
      }
      case 'banWords': {
        for (const w of valid) this.banned.add(w);
        const n = this._removeLive(valid);
        writeList(BANNED_FILE, HEADERS.banned, [...this.banned]);
        return { banned: valid, removedFromDictionary: n, invalid, log: `Banned words: ${valid.join(', ')}` };
      }
      case 'unbanWords': {
        const unbanned = valid.filter((w) => this.banned.delete(w));
        for (const w of unbanned) if (this.base.has(w) || this.custom.has(w)) this._addLive(w);
        writeList(BANNED_FILE, HEADERS.banned, [...this.banned]);
        return { unbanned, log: `Unbanned words: ${unbanned.join(', ')}` };
      }
      case 'addProfanity': {
        const entries = words.filter((w) => /^\*?[a-z]{2,50}$/.test(w));
        for (const e of entries) {
          if (e.startsWith('*')) { if (!this.profaneRoots.includes(e.slice(1))) this.profaneRoots.push(e.slice(1)); }
          else this.profane.add(e);
        }
        this._saveProfanity();
        return { added: entries, log: `Added to work-friendly filter: ${entries.join(', ')}` };
      }
      case 'removeProfanity': {
        for (const e of words) {
          if (e.startsWith('*')) this.profaneRoots = this.profaneRoots.filter((r) => r !== e.slice(1));
          else this.profane.delete(e);
        }
        this._saveProfanity();
        return { removed: words, log: `Removed from work-friendly filter: ${words.join(', ')}` };
      }
      case 'explore': {
        const p = String(params.prompt || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 6);
        if (!p) throw new Error('Type a prompt.');
        const all = this.list.filter((w) => w.includes(p));
        const sample = [];
        for (let i = 0; i < 40 && all.length; i++) sample.push(all.splice(Math.floor(Math.random() * all.length), 1)[0]);
        const count = this.countFor(p) || all.length + sample.length;
        const tier = Object.entries(DIFFICULTIES).filter(([, d]) => count >= d.min && count < d.max).map(([k]) => k);
        return { prompt: p, count, tiers: tier, sample: sample.sort((a, b) => a.length - b.length) };
      }
      default:
        throw new Error(`Unknown command "${cmd}"`);
    }
  }

  /** Every (clean, unused) word containing `letters`. */
  matching(letters, { used = new Set(), clean = true } = {}) {
    return this.list.filter((w) => w.includes(letters) && !used.has(w) && (!clean || this.isClean(w)));
  }

  /** The longest unused word containing `prompt` (random among ties) — the "hacker" bot's pick. */
  longestWord(prompt, { used = new Set(), minLength = 2, maxLength = Infinity, clean = true } = {}) {
    let best = [];
    let bestLen = 0;
    for (const w of this.list) {
      if (w.length < bestLen || w.length < minLength || w.length > maxLength || !w.includes(prompt) || used.has(w)) continue;
      if (clean && !this.isClean(w)) continue;
      if (w.length > bestLen) {
        bestLen = w.length;
        best = [w];
      } else {
        best.push(w);
      }
    }
    return best.length ? best[Math.floor(Math.random() * best.length)] : null;
  }

  /** False for words caught by the work-friendly filter. */
  isClean(word) {
    if (this.profane.has(word)) return false;
    for (const root of this.profaneRoots) if (word.includes(root)) return false;
    return true;
  }

  /** Random prompt for a difficulty / length mode, avoiding recently used prompts. */
  randomPrompt(difficulty = 'normal', lengthMode = 'mixed', recent = []) {
    const pools = this.pools[difficulty] || this.pools.normal;
    let pool = pools[lengthMode] || pools.mixed;
    if (!pool.length) pool = pools.mixed.length ? pools.mixed : this.pools.normal.mixed;
    const avoid = new Set(recent);
    for (let tries = 0; tries < 30; tries++) {
      const p = pool[Math.floor(Math.random() * pool.length)];
      if (!avoid.has(p)) return p;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  countFor(prompt) {
    return this.promptCounts.get(prompt) || 0;
  }

  /**
   * Find up to `limit` unused words containing `prompt`, scanning from a random offset
   * so results vary. Optional `filter(word)` narrows candidates.
   */
  findWords(prompt, { used = new Set(), minLength = 2, maxLength = 30, limit = 3, filter = null, clean = true } = {}) {
    const out = [];
    const n = this.list.length;
    const start = Math.floor(Math.random() * n);
    for (let k = 0; k < n && out.length < limit; k++) {
      const w = this.list[(start + k) % n];
      if (w.length < minLength || w.length > maxLength) continue;
      if (!w.includes(prompt) || used.has(w)) continue;
      if (clean && !this.isClean(w)) continue;
      if (filter && !filter(w)) continue;
      out.push(w);
    }
    return out;
  }
}

const dictionary = new Dictionary();
dictionary.DIFFICULTIES = DIFFICULTIES;

module.exports = dictionary;
