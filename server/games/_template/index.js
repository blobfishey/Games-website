'use strict';

/**
 * ─── STARTER TEMPLATE ────────────────────────────────────────────────────────
 * A tiny but complete multiplayer game ("Quick Draw": wait for GO, click first).
 *
 * To make a new game:
 *   1. Copy server/games/_template  → server/games/<your-id>
 *   2. Copy public/games/_template  → public/games/<your-id>
 *   3. Change meta.id below to <your-id> (must match both folder names)
 *   4. Restart the server. It shows up on the home page and in every room's game picker.
 *
 * Folders starting with "_" are ignored, so this template never appears in the app.
 * ─────────────────────────────────────────────────────────────────────────────
 */

const BaseGame = require('../../core/BaseGame');
const { randInt } = require('../../core/utils');

class QuickDraw extends BaseGame {
  static meta = {
    id: 'quickdraw', // ← must match the folder name in server/games and public/games
    name: 'Quick Draw',
    icon: '🤠',
    accent: '#feca57',
    tagline: 'Fastest click in the office.',
    description: 'Wait for the signal, then click as fast as you can. Click too early and you lose the round.',
    tags: ['Reflex'],
    minPlayers: 1,
    maxPlayers: 16,
    supportsBots: false,
    howToPlay: ['Wait for GO!', 'Click the big button.', 'Fastest total over all rounds wins.'],
    // Rendered automatically as the host's settings form. Types: number | select | boolean | text
    settings: [
      { key: 'rounds', label: 'Rounds', type: 'number', default: 3, min: 1, max: 10 },
    ],
    // Numeric per-player stats aggregated on the leaderboard ('sum' or 'max').
    stats: [{ key: 'roundWins', label: 'Round wins', mode: 'sum' }],
  };

  // Optional: load assets once when the server boots.
  // static async init() {}

  constructor(ctx) {
    super(ctx);
    this.round = 0;
    this.phase = 'waiting'; // waiting | go | between
    this.goAt = 0;
    this.scores = Object.fromEntries(this.participantIds.map((id) => [id, { roundWins: 0, totalMs: 0 }]));
    this.roundResults = {};
  }

  onStart() {
    this.nextRound();
  }

  nextRound() {
    this.round += 1;
    this.phase = 'waiting';
    this.roundResults = {};
    this.sync();
    this.setTimer('go', randInt(1500, 4500), () => {
      this.phase = 'go';
      this.goAt = Date.now();
      this.sync();
      this.setTimer('timeout', 3000, () => this.endRound());
    });
  }

  onAction(playerId, type) {
    if (type !== 'click' || !this.isParticipant(playerId) || this.roundResults[playerId]) return;
    if (this.phase === 'waiting') {
      this.roundResults[playerId] = { early: true };
      this.emit('early', { playerId });
    } else if (this.phase === 'go') {
      this.roundResults[playerId] = { ms: Date.now() - this.goAt };
      this.emit('clicked', { playerId, ms: this.roundResults[playerId].ms });
    } else return;
    if (Object.keys(this.roundResults).length === this.participantIds.length && this.phase === 'go') this.endRound();
    this.sync();
  }

  endRound() {
    this.clearTimer('timeout');
    this.phase = 'between';
    const valid = Object.entries(this.roundResults).filter(([, r]) => r.ms != null).sort((a, b) => a[1].ms - b[1].ms);
    if (valid[0]) this.scores[valid[0][0]].roundWins += 1;
    for (const id of this.participantIds) this.scores[id].totalMs += this.roundResults[id]?.ms ?? 3000;
    this.sync();
    if (this.round >= this.settings.rounds) this.setTimer('end', 2500, () => this.gameOver());
    else this.setTimer('next', 2500, () => this.nextRound());
  }

  gameOver() {
    const order = [...this.participantIds].sort((a, b) =>
      this.scores[b].roundWins - this.scores[a].roundWins || this.scores[a].totalMs - this.scores[b].totalMs);
    this.finish({
      winnerIds: order.length > 1 ? [order[0]] : [],
      ranking: order.map((id, i) => ({ playerId: id, place: i + 1, detail: `${this.scores[id].roundWins} round wins` })),
      playerStats: Object.fromEntries(order.map((id) => [id, { roundWins: this.scores[id].roundWins }])),
      summary: { title: 'Quick Draw complete', highlights: [] },
    });
  }

  onPlayerLeave(player) {
    this.participantIds = this.participantIds.filter((id) => id !== player.id);
    if (this.participantIds.length === 0) this.finish({});
    else this.sync();
  }

  getState(viewerId) {
    return {
      round: this.round,
      rounds: this.settings.rounds,
      phase: this.phase,
      roundResults: this.roundResults,
      scores: this.scores,
      isParticipant: this.isParticipant(viewerId),
    };
  }
}

module.exports = QuickDraw;
