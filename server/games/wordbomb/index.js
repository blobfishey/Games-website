'use strict';

const BaseGame = require('../../core/BaseGame');
const { shuffle, randInt, pick } = require('../../core/utils');
const dictionary = require('./dictionary');

const ALPHABETS = {
  standard: 'abcdefghijklmnopqrstuvwy', // no X / Z — same as the classic game
  full: 'abcdefghijklmnopqrstuvwxyz',
  off: '',
};

const BOT_PROFILES = {
  easy: { think: [1400, 3800], cps: [4, 7], failChance: 0.22, typoChance: 0.15, maxLen: 8 },
  normal: { think: [700, 2200], cps: [7, 11], failChance: 0.09, typoChance: 0.08, maxLen: 11 },
  hard: { think: [300, 1000], cps: [11, 17], failChance: 0.03, typoChance: 0.03, maxLen: 14 },
  // staff autopilot only
  godlike: { think: [60, 180], cps: [28, 40], failChance: 0, typoChance: 0, maxLen: 15 },
};
const LETTER_HUNTERS = new Set(['hard']);

const COUNTDOWN_MS = 3500;
const MAX_WORD = 50; // longest word anyone (or godlike) can play
const EXPLOSION_PAUSE_MS = 1600;

class WordBomb extends BaseGame {
  static meta = {
    id: 'wordbomb',
    order: 1,
    name: 'Word Bomb',
    icon: '💣',
    accent: '#ff5d5d',
    tagline: 'Type fast or go boom.',
    description:
      'Pass the bomb around the circle. On your turn, type a word containing the letters on the bomb '
      + 'before it explodes. Use every letter of the alphabet to earn a bonus life. Last one standing wins!',
    tags: ['Words', 'Party', 'Fast'],
    decorations: ['ING', 'TH', 'ER', 'QU', 'ATE', 'OU'],
    minPlayers: 1,
    maxPlayers: 16,
    supportsBots: true,
    howToPlay: [
      'When the bomb points at you, type any word that contains the highlighted letters (e.g. "ING" → "singer").',
      'Press Enter to submit. Each word can only be used once per game.',
      'If the bomb explodes on your turn you lose a heart. Lose them all and you\'re out.',
      'Use every letter on your bonus alphabet to earn an extra heart.',
      'Last player standing wins. Play alone for practice — see how long you survive!',
    ],
    settings: [
      {
        key: 'difficulty', label: 'Prompt difficulty', type: 'select', default: 'normal',
        options: Object.entries(dictionary.DIFFICULTIES).map(([value, d]) => ({ value, label: d.label })),
        description: 'How many words fit each prompt. Insane prompts have only a few dozen answers.',
      },
      {
        key: 'promptLength', label: 'Prompt length', type: 'select', default: 'mixed',
        options: [
          { value: 'mixed', label: '2–3 letters' },
          { value: '2', label: '2 letters' },
          { value: '3', label: '3 letters' },
        ],
      },
      { key: 'startingLives', label: 'Starting hearts', type: 'number', default: 2, min: 1, max: 5 },
      { key: 'maxLives', label: 'Max hearts', type: 'number', default: 3, min: 1, max: 6 },
      {
        key: 'minFuse', label: 'Min fuse (sec)', type: 'number', default: 5, min: 2, max: 30, step: 0.5,
        description: 'Shortest possible bomb timer on a turn.',
      },
      {
        key: 'maxFuse', label: 'Max fuse (sec)', type: 'number', default: 12, min: 3, max: 45, step: 0.5,
        description: 'Longest possible bomb timer. The real fuse is random in between.',
      },
      {
        key: 'promptRotation', label: 'Failed prompt goes to', type: 'select', default: 'lap',
        options: [
          { value: 'lap', label: 'Everyone, then a new one' },
          { value: '1', label: 'New prompt after 1 boom' },
          { value: '2', label: 'New prompt after 2 booms' },
          { value: '3', label: 'New prompt after 3 booms' },
        ],
        description: 'Default: when someone blows up, the same prompt passes to the next player — it only changes once it has gone all the way around the circle.',
      },
      { key: 'minWordLength', label: 'Min word length', type: 'number', default: 2, min: 2, max: 8 },
      {
        key: 'bonusAlphabet', label: 'Bonus alphabet', type: 'select', default: 'standard',
        options: [
          { value: 'standard', label: 'A–Y (no X/Z)' },
          { value: 'full', label: 'A–Z (all 26)' },
          { value: 'off', label: 'Off' },
        ],
      },
      {
        key: 'speedUp', label: 'Bomb speeds up', type: 'boolean', default: true,
        description: 'Each full lap around the circle shaves time off the max fuse.',
      },
      {
        key: 'showFuse', label: 'Timer ring on bomb', type: 'boolean', default: true,
        description: 'A ring around the bomb drains clockwise as the fuse burns. Off = classic hidden fuse.',
      },
      {
        key: 'workFriendly', label: 'Work-friendly words', type: 'boolean', default: true,
        description: 'Reject profanity (see data/profanity.txt). Bots and hints always stay clean.',
      },
      {
        key: 'penalty', label: 'Wrong word penalty', type: 'boolean', default: false,
        description: 'Invalid submissions burn 1 second off the fuse.',
      },
    ],
    // Staff panel buttons (see BaseGame#onStaffAction). Rounds touched by these are unranked.
    staffActions: [
      { id: 'setPrompt', icon: '🎯', label: 'Set prompt now', params: [{ key: 'prompt', type: 'text', label: 'Letters', placeholder: 'e.g. ING' }] },
      { id: 'queuePrompt', icon: '📋', label: 'Queue next prompt', params: [{ key: 'prompt', type: 'text', label: 'Letters', placeholder: 'e.g. QU' }] },
      { id: 'explode', icon: '💥', label: 'Explode the bomb now' },
      { id: 'setFuse', icon: '⏱️', label: 'Set fuse', params: [{ key: 'seconds', type: 'number', label: 'Seconds', min: 0.5, max: 60, step: 0.5, default: 1.5 }] },
      { id: 'addTime', icon: '⏳', label: '+10 seconds' },
      { id: 'skipTurn', icon: '⏭️', label: 'Skip turn (no penalty)' },
      { id: 'passTo', icon: '👉', label: 'Pass the bomb to…', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'giveHeart', icon: '❤️', label: 'Give a heart', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'takeHeart', icon: '💔', label: 'Take a heart', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'revive', icon: '🧟', label: 'Revive', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'eliminate', icon: '☠️', label: 'Eliminate', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'fillAlphabet', icon: '🔤', label: 'Fill their bonus alphabet', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'goldenTicket', icon: '🎫', label: 'Golden ticket (next word auto-accepted)', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'jinx', icon: '🧿', label: 'Jinx (next real word rejected)', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'pullIn', icon: '🪝', label: 'Pull spectator into round', params: [{ key: 'playerId', type: 'spectator', label: 'Spectator' }] },
      { id: 'suddenDeath', icon: '⚡', label: 'Sudden death (everyone → 1 heart)' },
      { id: 'hyperMode', icon: '🚀', label: 'Toggle hyper mode (2–4s fuses)' },
      { id: 'declareWinner', icon: '👑', label: 'End round with a winner', params: [{ key: 'playerId', type: 'player', label: 'Winner' }] },
    ],
    // Chat commands (see server/core/Commands.js). Handled by static onCommand below.
    commands: [
      { name: 'solve', aliases: ['s'], args: '[letters]', description: 'Words containing those letters (default: the current prompt)' },
      { name: 'longest', aliases: ['l'], args: '[letters]', description: 'The longest words containing those letters' },
      { name: 'check', aliases: ['c'], args: '<word>', description: 'Is it a valid word? Already used this round?' },
      { name: 'prompt', aliases: ['p'], args: '', description: 'Current prompt and how many words fit it' },
    ],
    stats: [
      { key: 'words', label: 'Words', mode: 'sum' },
      { key: 'longestWordLength', label: 'Longest', mode: 'max' },
      { key: 'bonusLives', label: 'Bonus ♥', mode: 'sum' },
      { key: 'bestStreak', label: 'Best streak', mode: 'max' },
    ],
  };

  static async init() {
    dictionary.load();
  }

  /** Global staff tools (public/games/wordbomb/staff.js): dictionary management. */
  /**
   * Chat commands. Solving tools are off-limits to anyone still alive in a live round
   * (spectators, eliminated players and staff can use them any time).
   */
  static onCommand(name, args, ctx) {
    const game = ctx.game instanceof WordBomb ? ctx.game : null;
    const live = game && game.phase !== 'over';
    const stillPlaying = live && game.ps.has(ctx.player.id) && game.ps.get(ctx.player.id).lives > 0;
    if (name !== 'prompt' && stillPlaying && !ctx.isStaff) {
      return ctx.reply('🙅 No solving while you\'re still in the round! Spectators and eliminated players can use it.');
    }
    const used = game ? game.usedWords : new Set();
    const letters = String(args.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 10)
      || (game && game.phase === 'playing' ? game.prompt : '');
    const up = (w) => w.toUpperCase();

    switch (name) {
      case 'prompt':
        if (!game || !game.prompt) return ctx.reply('No round is running.');
        return ctx.reply(`🎯 Prompt: ${up(game.prompt)} — about ${dictionary.countFor(game.prompt).toLocaleString()} words fit.`);
      case 'solve': {
        if (!letters) return ctx.reply('Usage: /s <letters>, e.g. /s ing');
        const all = dictionary.matching(letters, { used });
        if (!all.length) return ctx.reply(`😶 No unused words contain "${up(letters)}".`);
        const longest = all.reduce((a, b) => (b.length > a.length ? b : a));
        const pickN = [];
        const pool = all.filter((w) => w.length <= 10);
        for (let i = 0; i < 8 && pool.length; i++) pickN.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        return ctx.reply(`🔎 ${up(letters)} — ${all.length.toLocaleString()} words. Try: ${pickN.map(up).join(', ')}`
          + `\n📏 Longest: ${up(longest)} (${longest.length})`);
      }
      case 'longest': {
        if (!letters) return ctx.reply('Usage: /l <letters>');
        const top = dictionary.matching(letters, { used }).sort((a, b) => b.length - a.length).slice(0, 5);
        if (!top.length) return ctx.reply(`😶 No unused words contain "${up(letters)}".`);
        return ctx.reply(`📏 Longest with ${up(letters)}:\n${top.map((w, i) => `${i + 1}. ${up(w)} (${w.length})`).join('\n')}`);
      }
      case 'check': {
        const w = String(args || '').toLowerCase().replace(/[^a-z]/g, '');
        if (!w) return ctx.reply('Usage: /c <word>');
        const valid = dictionary.has(w);
        const clean = dictionary.isClean(w);
        const parts = [`${valid ? '✅' : '❌'} ${up(w)} ${valid ? 'is' : 'is not'} in the dictionary`];
        if (valid && !clean) parts.push('🧼 blocked when "Work-friendly words" is on');
        if (used.has(w)) parts.push('♻️ already used this round');
        if (game && game.prompt && valid) parts.push(w.includes(game.prompt) ? `fits ${up(game.prompt)}` : `doesn't contain ${up(game.prompt)}`);
        return ctx.reply(parts.join(' · '));
      }
      default:
        return ctx.reply('Unknown command.');
    }
  }

  static onStaffCommand(cmd, params) {
    return dictionary.staffCommand(cmd, params);
  }

  constructor(ctx) {
    super(ctx);
    const s = this.settings;
    if (s.maxLives < s.startingLives) s.maxLives = s.startingLives;
    if (s.maxFuse < s.minFuse) s.maxFuse = s.minFuse;
    this.alphabet = ALPHABETS[s.bonusAlphabet] ?? ALPHABETS.standard;

    this.phase = 'countdown';
    this.order = shuffle(this.participantIds);
    this.solo = this.order.length === 1;
    this.ps = new Map();
    for (const id of this.order) {
      this.ps.set(id, {
        lives: s.startingLives,
        letters: new Set(),
        words: 0,
        longestWord: '',
        bonusLives: 0,
        explosions: 0,
        streak: 0,
        bestStreak: 0,
        totalLetters: 0,
        eliminatedAt: null,
        input: '',
        lastWord: '',
        lastPrompt: '',
      });
    }
    this.eliminationOrder = [];
    this.currentId = null;
    this.turnIndex = -1;
    this.turnId = 0;
    this.turnCount = 0;
    this.prompt = null;
    this.promptFailures = 0;
    this.promptFailedBy = new Set();
    this.recentPrompts = [];
    this.usedWords = new Set();
    this.log = [];
    this.turnStartedAt = 0;
    this.fuseEndsAt = 0;
    this.locked = true;
    this.countdownEndsAt = Date.now() + COUNTDOWN_MS;
    // staff tampering state
    this.queuedPrompts = [];
    this.goldenTickets = new Set();
    this.jinxed = new Set();
    this.hyper = false;
  }

  // ------------------------------------------------------------------ flow

  onStart() {
    this.announce(`💣 Word Bomb starting with ${this.order.length} player${this.order.length > 1 ? 's' : ''}! `
      + `Difficulty: ${this.settings.difficulty}.`);
    this.setTimer('countdown', COUNTDOWN_MS, () => {
      this.phase = 'playing';
      this.turnIndex = -1;
      this.nextTurn(true);
    });
  }

  alive() {
    return this.order.filter((id) => this.ps.get(id).lives > 0);
  }

  nextTurn(newPrompt) {
    const alive = this.alive();
    if (this.checkGameOver(alive)) return;

    // Advance to the next living player in seating order.
    for (let i = 1; i <= this.order.length; i++) {
      const idx = (this.turnIndex + i) % this.order.length;
      if (this.ps.get(this.order[idx]).lives > 0) {
        this.turnIndex = idx;
        break;
      }
    }
    this.currentId = this.order[this.turnIndex];

    if ((newPrompt || !this.prompt) && this.queuedPrompts.length) {
      this.prompt = this.queuedPrompts.shift();
      this.promptFailures = 0;
      this.promptFailedBy = new Set();
    } else if (newPrompt || !this.prompt) {
      this.prompt = dictionary.randomPrompt(this.settings.difficulty, this.settings.promptLength, this.recentPrompts);
      this.recentPrompts.push(this.prompt);
      if (this.recentPrompts.length > 40) this.recentPrompts.shift();
      this.promptFailures = 0;
      this.promptFailedBy = new Set();
    }

    const s = this.settings;
    const lap = Math.floor(this.turnCount / Math.max(1, alive.length));
    const maxFuse = s.speedUp ? Math.max(s.minFuse, s.maxFuse - lap * 0.5) : s.maxFuse;
    const fuseMs = this.hyper
      ? randInt(2000, 4000)
      : Math.max(50, Math.round((s.minFuse + Math.random() * (maxFuse - s.minFuse)) * 1000));

    this.turnId += 1;
    this.turnCount += 1;
    this.turnStartedAt = Date.now();
    this.fuseEndsAt = this.turnStartedAt + fuseMs;
    this.locked = false;
    for (const st of this.ps.values()) st.input = '';

    this.setTimer('fuse', fuseMs, () => this.explode());
    this.emit('turn', { playerId: this.currentId, prompt: this.prompt, turnId: this.turnId });
    this.sync();

    const cur = this.player(this.currentId);
    if (cur && this.playsAutomatically(cur)) this.runBot(cur, this.turnId);
  }

  /** Bots, and staff with autopilot on, have their turns played by the server. */
  /** Godlike/hacker (staff-only levels): their words are shown huge to everyone — no shrinking. */
  showsOff(playerId) {
    const p = this.player(playerId);
    const level = p && (p.isBot ? p.botDifficulty : this.autopilotLevel(p.id));
    return level === 'godlike' || level === 'hacker';
  }

  playsAutomatically(p) {
    return Boolean(p && (p.isBot || this.autopilotLevel(p.id)));
  }

  onAutopilotChanged(playerId) {
    this.sync(playerId);
    if (this.phase !== 'playing' || this.locked || this.currentId !== playerId) return;
    this.clearTimer('bot');
    const p = this.player(playerId);
    if (this.playsAutomatically(p)) this.runBot(p, this.turnId);
  }

  onSettingsChanged(changed) {
    Object.assign(this.settings, changed);
    if ('bonusAlphabet' in changed) this.alphabet = ALPHABETS[this.settings.bonusAlphabet] ?? ALPHABETS.standard;
    // A shorter fuse should bite right away, not next turn.
    if (('minFuse' in changed || 'maxFuse' in changed) && this.phase === 'playing' && !this.locked) {
      const s = this.settings;
      const hi = Math.max(s.minFuse, s.maxFuse) * 1000;
      const lo = Math.min(s.minFuse, s.maxFuse) * 1000;
      if (this.fuseEndsAt - Date.now() > hi) this.restartFuse(Math.max(50, lo + Math.random() * (hi - lo)));
    }
    this.sync();
  }

  explode() {
    if (this.locked || this.phase !== 'playing') return;
    this.locked = true;
    this.clearTimer('bot');
    const id = this.currentId;
    const st = this.ps.get(id);
    st.lives -= 1;
    st.explosions += 1;
    st.streak = 0;
    this.promptFailures += 1;
    this.promptFailedBy.add(id);

    const examples = dictionary.findWords(this.prompt, {
      used: this.usedWords, minLength: Math.max(this.settings.minWordLength, 4), maxLength: 10, limit: 3,
    });
    let eliminated = false;
    if (st.lives <= 0) {
      st.lives = 0;
      st.eliminatedAt = Date.now();
      this.eliminationOrder.push(id);
      eliminated = true;
      const p = this.player(id);
      if (p) this.announce(`💥 ${p.name} has been eliminated!`);
    }
    this.emit('explode', { playerId: id, prompt: this.prompt, examples, livesLeft: st.lives, eliminated });
    this.sync();

    this.setTimer('next', EXPLOSION_PAUSE_MS, () => {
      this.nextTurn(this.promptExhausted());
    });
  }

  submit(playerId, raw) {
    if (this.phase !== 'playing' || this.locked || playerId !== this.currentId) return;
    const word = String(raw || '').toLowerCase().replace(/\s+/g, '').slice(0, MAX_WORD);
    if (!word) return;

    let reason = null;
    if (!/^[a-z]+$/.test(word)) reason = 'letters';
    else if (!word.includes(this.prompt)) reason = 'prompt';
    else if (word.length < this.settings.minWordLength) reason = 'short';
    else if (this.usedWords.has(word)) reason = 'used';
    else if (!dictionary.has(word)) reason = 'notword';
    else if (this.settings.workFriendly && !dictionary.isClean(word)) reason = 'blocked';

    // 🎫 golden ticket: anything made of letters goes. 🧿 jinx: the next real word bounces.
    if (this.goldenTickets.has(playerId) && /^[a-z]+$/.test(word) && !this.usedWords.has(word)) {
      reason = null;
      this.goldenTickets.delete(playerId);
    } else if (!reason && this.jinxed.has(playerId)) {
      reason = 'notword';
      this.jinxed.delete(playerId);
    }

    const st = this.ps.get(playerId);
    if (reason) {
      st.streak = 0;
      if (this.settings.penalty) {
        const remaining = Math.max(250, this.fuseEndsAt - Date.now() - 1000);
        this.fuseEndsAt = Date.now() + remaining;
        this.setTimer('fuse', remaining, () => this.explode());
      }
      this.emit('reject', {
        playerId, word, reason, fuseEndsAt: this.settings.showFuse ? this.fuseEndsAt : null,
      });
      return;
    }

    // ✅ valid word
    this.locked = true;
    this.clearTimer('fuse');
    this.clearTimer('bot');
    this.usedWords.add(word);
    st.words += 1;
    st.totalLetters += word.length;
    st.streak += 1;
    st.bestStreak = Math.max(st.bestStreak, st.streak);
    if (word.length > st.longestWord.length) st.longestWord = word;
    st.lastWord = word; // shown under their seat until their next turn
    st.lastPrompt = this.prompt;

    const newLetters = [];
    for (const ch of new Set(word)) {
      if (this.alphabet.includes(ch) && !st.letters.has(ch)) {
        st.letters.add(ch);
        newLetters.push(ch);
      }
    }
    let bonus = false;
    if (this.alphabet && st.letters.size >= this.alphabet.length) {
      st.letters.clear();
      if (st.lives < this.settings.maxLives) {
        st.lives += 1;
        st.bonusLives += 1;
        bonus = true;
      } else {
        bonus = 'full';
      }
      const p = this.player(playerId);
      if (p) this.announce(`❤️ ${p.name} completed the alphabet${bonus === true ? ' and gained a heart' : ''}!`);
    }

    this.log.push({ playerId, word, prompt: this.prompt, t: Date.now() });
    if (this.log.length > 30) this.log.shift();

    this.emit('correct', {
      playerId, word, prompt: this.prompt, newLetters, bonus, streak: st.streak,
      long: word.length >= 12, big: this.showsOff(playerId),
    });
    this.nextTurn(true);
  }

  checkGameOver(alive) {
    if (this.phase === 'over') return true;
    const over = this.solo ? alive.length === 0 : alive.length <= 1;
    if (!over) return false;
    this.phase = 'over';
    this.locked = true;
    this.clearTimer('countdown');
    this.clearTimer('fuse');
    this.clearTimer('bot');
    this.currentId = null;
    this.sync();
    this.setTimer('finish', 600, () => this.finishGame(alive));
    return true;
  }

  finishGame(alive) {
    // Ranking: survivors first, then reverse elimination order.
    const placing = [...alive, ...[...this.eliminationOrder].reverse()];
    for (const id of this.order) if (!placing.includes(id)) placing.push(id);

    const ranking = placing.map((id, i) => {
      const st = this.ps.get(id);
      return {
        playerId: id,
        place: i + 1,
        score: st.words,
        detail: `${st.words} word${st.words === 1 ? '' : 's'}`
          + (st.longestWord ? ` · longest: ${st.longestWord.toUpperCase()}` : ''),
      };
    });

    const playerStats = {};
    const playerRecords = {};
    for (const [id, st] of this.ps) {
      playerStats[id] = {
        words: st.words,
        longestWordLength: st.longestWord.length,
        bonusLives: st.bonusLives,
        bestStreak: st.bestStreak,
      };
      if (st.longestWord) playerRecords[id] = { longestWord: { value: st.longestWord, score: st.longestWord.length } };
    }

    const best = (fn) => {
      let top = null;
      for (const [id, st] of this.ps) {
        const v = fn(st);
        if (v && (!top || v > top.v)) top = { id, v };
      }
      return top;
    };
    const longest = best((st) => st.longestWord.length);
    const most = best((st) => st.words);
    const streak = best((st) => st.bestStreak);
    const bonus = best((st) => st.bonusLives);
    const highlights = [];
    if (longest) highlights.push({ icon: '📏', label: 'Longest word', playerId: longest.id, value: this.ps.get(longest.id).longestWord.toUpperCase() });
    if (most) highlights.push({ icon: '⌨️', label: 'Most words', playerId: most.id, value: String(most.v) });
    if (streak && streak.v > 1) highlights.push({ icon: '🔥', label: 'Best streak', playerId: streak.id, value: `${streak.v} in a row` });
    if (bonus) highlights.push({ icon: '❤️', label: 'Bonus hearts', playerId: bonus.id, value: `+${bonus.v}` });

    const winner = this.solo ? null : alive[0];
    const winnerPlayer = winner && this.player(winner);
    if (winnerPlayer) this.announce(`🏆 ${winnerPlayer.name} wins Word Bomb!`);
    if (this.solo) {
      const st = this.ps.get(this.order[0]);
      this.announce(`Practice over — ${st.words} word${st.words === 1 ? '' : 's'} played.`);
    }

    this.finish({
      winnerIds: winner ? [winner] : [],
      practice: this.solo,
      ranking,
      playerStats,
      playerRecords,
      summary: {
        title: this.solo ? 'Practice complete' : winnerPlayer ? `${winnerPlayer.name} wins!` : 'Game over',
        subtitle: `${this.usedWords.size} word${this.usedWords.size === 1 ? '' : 's'} played over `
          + `${this.turnCount} turn${this.turnCount === 1 ? '' : 's'}`,
        highlights,
      },
      showForMs: 10_000,
    });
  }

  // --------------------------------------------------------------- actions

  onAction(playerId, type, payload) {
    switch (type) {
      case 'submit':
        this.submit(playerId, payload && payload.word);
        break;
      case 'typing': {
        if (this.phase !== 'playing' || playerId !== this.currentId || this.locked) return;
        const text = String((payload && payload.text) || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, MAX_WORD);
        const st = this.ps.get(playerId);
        if (st.input === text) return;
        st.input = text;
        this.emit('typing', { playerId, text, big: this.showsOff(playerId) });
        break;
      }
      default:
        break;
    }
  }

  onPlayerLeave(player) {
    const st = this.ps.get(player.id);
    if (!st || st.lives <= 0) return;
    st.lives = 0;
    st.eliminatedAt = Date.now();
    this.eliminationOrder.push(player.id);
    this.emit('left', { playerId: player.id });
    if (this.phase === 'playing' && this.currentId === player.id && !this.locked) {
      this.locked = true;
      this.clearTimer('fuse');
      this.clearTimer('bot');
      this.setTimer('next', 400, () => this.nextTurn(false));
    } else if (this.phase !== 'over') {
      this.checkGameOver(this.alive()) || this.sync();
    }
  }

  // ------------------------------------------------------------------ bots

  runBot(bot, turnId) {
    const level = bot.isBot ? bot.botDifficulty : this.autopilotLevel(bot.id) || 'normal';
    const prof = BOT_PROFILES[level] || BOT_PROFILES.normal;
    const still = () => this.turnId === turnId && !this.locked && this.currentId === bot.id && this.playsAutomatically(bot);

    // ⚡ Godlike (staff autopilot): the longest word it can still type before the bomb goes off.
    // Longest word up to 50 letters (shorter only if nothing longer contains the prompt).
    // It never settles for a shorter word because of the fuse — it just types faster.
    if (level === 'godlike') {
      const think = randInt(...prof.think);
      const word = dictionary.longestWord(this.prompt, {
        used: this.usedWords, minLength: this.settings.minWordLength, maxLength: MAX_WORD,
      });
      if (!word) return;
      const budget = this.fuseEndsAt - Date.now() - think - 350; // 350ms for the submit pause + network
      const neededCps = (word.length * 1000) / Math.max(1, budget);
      const cps = Math.max(prof.cps[1], neededCps);
      this.setTimer('bot', think, () => {
        if (still()) this.typeOut(bot, word, { ...prof, cps: [cps, cps] }, turnId, () => this.submit(bot.id, word));
      });
      return;
    }

    // 💻 Hacker (staff only): instantly plays the longest word in the dictionary for this prompt.
    if (level === 'hacker') {
      const word = dictionary.longestWord(this.prompt, { used: this.usedWords, minLength: this.settings.minWordLength });
      if (!word) return;
      this.setTimer('bot', 30, () => {
        if (!still()) return;
        this.onAction(bot.id, 'typing', { text: word });
        this.submit(bot.id, word);
      });
      return;
    }
    const think = randInt(...prof.think);

    if (Math.random() < prof.failChance) {
      // Bot "blanks" — types a little, deletes it, and lets the bomb go off.
      this.setTimer('bot', think, () => {
        if (!still()) return;
        this.typeOut(bot, this.prompt, prof, turnId, () => {
          this.setTimer('bot', 900, () => still() && this.onAction(bot.id, 'typing', { text: '' }));
        });
      });
      return;
    }

    const st = this.ps.get(bot.id);
    const wantsLetters = LETTER_HUNTERS.has(level) && this.alphabet;
    const candidates = dictionary.findWords(this.prompt, {
      used: this.usedWords,
      minLength: this.settings.minWordLength,
      maxLength: prof.maxLen,
      limit: wantsLetters ? 40 : 8,
    });
    if (!candidates.length) return; // nothing found → boom
    let word;
    if (wantsLetters) {
      const score = (w) => [...new Set(w)].filter((c) => this.alphabet.includes(c) && !st.letters.has(c)).length;
      word = candidates.sort((a, b) => score(b) - score(a))[0];
    } else if (level === 'easy') {
      word = candidates.sort((a, b) => a.length - b.length)[0];
    } else {
      word = pick(candidates);
    }

    this.setTimer('bot', think, () => {
      if (!still()) return;
      const doTypo = Math.random() < prof.typoChance && word.length > 3;
      if (doTypo) {
        const i = randInt(0, word.length - 1);
        const typo = word.slice(0, i) + 'qxz'[randInt(0, 2)] + word.slice(i + 1);
        this.typeOut(bot, typo, prof, turnId, () => {
          this.submit(bot.id, typo);
          this.setTimer('bot', randInt(400, 900), () => {
            if (!still()) return;
            this.typeOut(bot, word, prof, turnId, () => this.submit(bot.id, word));
          });
        });
      } else {
        this.typeOut(bot, word, prof, turnId, () => this.submit(bot.id, word));
      }
    });
  }

  typeOut(bot, word, prof, turnId, done) {
    let i = 0;
    const step = () => {
      if (this.turnId !== turnId || this.locked || !this.playsAutomatically(bot)) return;
      i += 1;
      this.onAction(bot.id, 'typing', { text: word.slice(0, i) });
      if (i >= word.length) {
        this.setTimer('bot', randInt(120, 300), done);
      } else {
        this.setTimer('bot', Math.round(1000 / randInt(...prof.cps)), step);
      }
    };
    step();
  }

  /**
   * Should the prompt change after an explosion? In "lap" mode the prompt passes around the
   * circle and only changes once every player still alive has failed it (i.e. it is about
   * to come back to whoever had it first). Otherwise, after N explosions.
   */
  promptExhausted() {
    const mode = this.settings.promptRotation;
    if (mode === 'lap' || !mode) return this.alive().every((id) => this.promptFailedBy.has(id));
    return this.promptFailures >= Number(mode);
  }

  // ----------------------------------------------------------------- staff

  staffSummary() {
    const cur = this.player(this.currentId);
    const alive = this.alive().length;
    return [
      this.phase === 'playing' && this.prompt ? `Prompt: ${this.prompt.toUpperCase()}` : `Phase: ${this.phase}`,
      cur ? `Bomb: ${cur.name}` : null,
      `Alive ${alive}/${this.order.length}`,
      `Turn ${this.turnCount}`,
      this.hyper ? '🚀 HYPER' : null,
      this.queuedPrompts.length ? `Queued: ${this.queuedPrompts.map((p) => p.toUpperCase()).join(', ')}` : null,
    ].filter(Boolean);
  }

  /** Knock a player out without an explosion (staff, or leaving). */
  knockOut(id) {
    const st = this.ps.get(id);
    if (!st || st.lives <= 0) return;
    st.lives = 0;
    st.eliminatedAt = Date.now();
    this.eliminationOrder.push(id);
    if (this.phase === 'playing' && this.currentId === id && !this.locked) {
      this.locked = true;
      this.clearTimer('fuse');
      this.clearTimer('bot');
      this.setTimer('next', 500, () => this.nextTurn(false));
    }
  }

  restartFuse(ms) {
    this.fuseEndsAt = Date.now() + ms;
    this.setTimer('fuse', ms, () => this.explode());
  }

  onStaffAction(staff, actionId, params) {
    const s = this.settings;
    const playing = this.phase === 'playing';
    const pid = params && params.playerId;
    const st = pid ? this.ps.get(pid) : null;
    const target = pid ? this.player(pid) : null;
    const who = target ? target.name : 'them';
    const fail = (message) => ({ ok: false, message });
    const needAlive = () => (!st ? 'Pick a player in this round.' : st.lives <= 0 ? `${who} is already out.` : null);
    const cleanPrompt = () => String((params && params.prompt) || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 6);

    let message;
    switch (actionId) {
      case 'setPrompt':
      case 'queuePrompt': {
        const p = cleanPrompt();
        if (!p) return fail('Type some letters.');
        const anyWord = dictionary.findWords(p, { used: this.usedWords, limit: 1, clean: false }).length;
        if (!anyWord) return fail(`No unused dictionary word contains "${p.toUpperCase()}" — that would be impossible.`);
        if (actionId === 'queuePrompt' || !playing) {
          this.queuedPrompts.push(p);
          message = `"${p.toUpperCase()}" queued`;
        } else {
          this.prompt = p;
          this.promptFailures = 0;
          this.promptFailedBy = new Set();
          for (const x of this.ps.values()) x.input = '';
          const cur = this.player(this.currentId);
          if (this.playsAutomatically(cur) && !this.locked) {
            this.clearTimer('bot');
            this.runBot(cur, this.turnId);
          }
          message = `Prompt is now "${p.toUpperCase()}"`;
        }
        break;
      }
      case 'explode':
        if (!playing || this.locked) return fail('No live bomb right now.');
        this.clearTimer('fuse');
        this.explode();
        message = 'Boom.';
        break;
      case 'setFuse': {
        if (!playing || this.locked) return fail('No live bomb right now.');
        const sec = Math.min(60, Math.max(0.5, Number(params.seconds) || 1.5));
        this.restartFuse(sec * 1000);
        message = `Fuse set to ${sec}s`;
        break;
      }
      case 'addTime':
        if (!playing || this.locked) return fail('No live bomb right now.');
        this.restartFuse(Math.max(0, this.fuseEndsAt - Date.now()) + 10_000);
        message = '+10 seconds';
        break;
      case 'skipTurn':
        if (!playing || this.locked) return fail('No live bomb right now.');
        this.locked = true;
        this.clearTimer('fuse');
        this.clearTimer('bot');
        this.nextTurn(false);
        message = 'Turn skipped';
        break;
      case 'passTo': {
        const err = needAlive();
        if (err) return fail(err);
        if (!playing) return fail('The round has not started yet.');
        this.locked = true;
        this.clearTimer('fuse');
        this.clearTimer('bot');
        this.turnIndex = (this.order.indexOf(pid) - 1 + this.order.length) % this.order.length;
        this.nextTurn(false);
        message = `Bomb passed to ${who}`;
        break;
      }
      case 'giveHeart': {
        const err = needAlive();
        if (err) return fail(err);
        st.lives = Math.min(9, st.lives + 1);
        this.emit('staffHeart', { playerId: pid, delta: 1 });
        message = `${who} now has ${st.lives} hearts`;
        break;
      }
      case 'takeHeart': {
        const err = needAlive();
        if (err) return fail(err);
        st.lives -= 1;
        this.emit('staffHeart', { playerId: pid, delta: -1 });
        if (st.lives <= 0) {
          st.lives = 1;
          this.knockOut(pid);
          this.announce(`💀 ${who} has been eliminated!`);
        }
        message = `${who} now has ${st.lives} hearts`;
        break;
      }
      case 'revive':
        if (!st) return fail('Pick a player in this round.');
        if (st.lives > 0) return fail(`${who} is still alive.`);
        st.lives = 1;
        st.eliminatedAt = null;
        this.eliminationOrder = this.eliminationOrder.filter((id) => id !== pid);
        this.announce(`🧟 ${who} has risen from the dead!`);
        message = `${who} revived`;
        break;
      case 'eliminate': {
        const err = needAlive();
        if (err) return fail(err);
        this.knockOut(pid);
        this.announce(`💀 ${who} has been eliminated!`);
        message = `${who} eliminated`;
        break;
      }
      case 'fillAlphabet': {
        const err = needAlive();
        if (err) return fail(err);
        if (!this.alphabet) return fail('Bonus alphabet is off in this room.');
        for (const ch of this.alphabet) st.letters.add(ch);
        message = `${who}'s next word earns a bonus heart`;
        break;
      }
      case 'goldenTicket': {
        const err = needAlive();
        if (err) return fail(err);
        this.goldenTickets.add(pid);
        this.jinxed.delete(pid);
        message = `${who} has a golden ticket 🎫`;
        break;
      }
      case 'jinx': {
        const err = needAlive();
        if (err) return fail(err);
        this.jinxed.add(pid);
        this.goldenTickets.delete(pid);
        message = `${who} is jinxed 🧿`;
        break;
      }
      case 'pullIn': {
        const p = this.player(pid);
        if (!p) return fail('Pick someone in the room.');
        if (this.ps.has(pid) && this.ps.get(pid).lives > 0) return fail(`${p.name} is already playing.`);
        if (!this.ps.has(pid)) {
          this.order.push(pid);
          this.participantIds.push(pid);
          this.ps.set(pid, {
            lives: s.startingLives, letters: new Set(), words: 0, longestWord: '', bonusLives: 0,
            explosions: 0, streak: 0, bestStreak: 0, totalLetters: 0, eliminatedAt: null, input: '',
          });
          this.solo = false;
        } else {
          this.ps.get(pid).lives = s.startingLives;
          this.eliminationOrder = this.eliminationOrder.filter((id) => id !== pid);
        }
        this.announce(`🪝 ${p.name} was pulled into the round!`);
        this.room.pushState();
        message = `${p.name} joined the round`;
        break;
      }
      case 'suddenDeath':
        for (const x of this.ps.values()) if (x.lives > 1) x.lives = 1;
        this.announce('⚡ SUDDEN DEATH — everyone is down to one heart!');
        message = 'Sudden death!';
        break;
      case 'hyperMode':
        this.hyper = !this.hyper;
        if (this.hyper) this.announce('🚀 HYPER MODE — the fuses just got very short.');
        message = `Hyper mode ${this.hyper ? 'on' : 'off'}`;
        break;
      case 'declareWinner': {
        const err = needAlive();
        if (err) return fail(err);
        if (this.phase === 'over') return fail('The round is already over.');
        for (const id of this.alive()) if (id !== pid) {
          const x = this.ps.get(id);
          x.lives = 0;
          x.eliminatedAt = Date.now();
          this.eliminationOrder.push(id);
        }
        this.clearTimer('fuse');
        this.clearTimer('bot');
        this.markTampered();
        this.checkGameOver(this.alive());
        return { ok: true, message: `${who} wins!` };
      }
      default:
        return fail('Unknown action.');
    }
    this.markTampered();
    if (this.phase !== 'over' && !this.checkGameOver(this.alive())) this.sync();
    return { ok: true, message };
  }

  // ----------------------------------------------------------------- state

  getState(viewerId) {
    return {
      phase: this.phase,
      countdownEndsAt: this.countdownEndsAt,
      players: this.order.map((id) => {
        const st = this.ps.get(id);
        return {
          id,
          lives: st.lives,
          letters: [...st.letters],
          words: st.words,
          streak: st.streak,
          alive: st.lives > 0,
          input: st.input,
          big: this.showsOff(id),
          lastWord: st.lastWord || '',
          lastPrompt: st.lastPrompt || '',
        };
      }),
      currentId: this.currentId,
      prompt: this.prompt,
      promptCount: this.prompt ? dictionary.countFor(this.prompt) : 0,
      turnId: this.turnId,
      turnStartedAt: this.turnStartedAt,
      fuseEndsAt: this.settings.showFuse ? this.fuseEndsAt : null,
      locked: this.locked,
      alphabet: this.alphabet,
      maxLives: this.settings.maxLives,
      usedCount: this.usedWords.size,
      turnCount: this.turnCount,
      log: this.log.slice(-12),
      solo: this.solo,
      isParticipant: this.isParticipant(viewerId),
      autopilot: this.autopilotLevel(viewerId),
    };
  }
}

module.exports = WordBomb;
