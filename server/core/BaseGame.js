'use strict';

/**
 * BaseGame — extend this to build a new Bullis multiplayer game.
 *
 * The Room owns players, chat, hosting, settings, and lobby flow. A game instance
 * only lives while a round is being played. Override the `on*` hooks and
 * `getState`, and use the helpers below to talk to clients.
 *
 * Lifecycle:  new Game(ctx) → onStart() → (onAction / onPlayerJoin / onPlayerLeave ...)
 *             → this.finish(results) → onDestroy()
 *
 * Client contract (see "Adding a new game" in README.md):
 *   - `game:state`  full snapshot from getState(viewerId), sent via this.sync()
 *   - `game:event`  transient { type, payload } events, sent via this.emit()
 *   - `game:action` client → server { type, payload }, delivered to onAction()
 */
class BaseGame {
  /**
   * @param {object} ctx
   * @param {import('./Room')} ctx.room
   * @param {object} ctx.settings  validated settings for this game
   * @param {object[]} ctx.players  players taking part this round (snapshot)
   * @param {object} [ctx.preview]   what the game's static preview() showed during the countdown (if it has one)
   */
  constructor({ room, settings, players, preview = null }) {
    this.room = room;
    this.settings = settings;
    this.preview = preview;
    this.participantIds = players.map((p) => p.id);
    this.startedAt = Date.now();
    this._timers = new Map();
    this._finished = false;
  }

  // ---------------------------------------------------------------- hooks

  /** Called once after construction. Kick off your game here. */
  onStart() {}

  /** A player in the room sent `game:action`. Validate everything — clients lie. */
  // eslint-disable-next-line no-unused-vars
  onAction(playerId, type, payload) {}

  /** Someone joined the room mid-round (they are a spectator by default). */
  // eslint-disable-next-line no-unused-vars
  onPlayerJoin(player) {}

  /** A player left the room for good (or was kicked / timed out). */
  // eslint-disable-next-line no-unused-vars
  onPlayerLeave(player) {}

  /** A player's connection dropped (they may come back within the grace period). */
  // eslint-disable-next-line no-unused-vars
  onPlayerDisconnect(player) {}

  /** A dropped player reconnected. Their snapshot is re-sent automatically. */
  // eslint-disable-next-line no-unused-vars
  onPlayerReconnect(player) {}

  /** Someone said something in the room chat during the round (after it was posted; commands don't count). */
  // eslint-disable-next-line no-unused-vars
  onChat(player, text) {}

  /** Return the state snapshot for one viewer (hide secrets per-player here). */
  // eslint-disable-next-line no-unused-vars
  getState(viewerId) {
    return {};
  }

  /**
   * Helper computers (core/Helping.js, for a game with meta.helpers): which side a player's on this round, so no
   * computer ever draws the view of someone on the other side (it would get their secrets). null: no side (a
   * spectator, or a game without sides).
   */
  // eslint-disable-next-line no-unused-vars
  helpTeam(playerId) {
    return null;
  }

  /** Cleanup. Timers registered with setTimer are cleared automatically. */
  onDestroy() {}

  // ---------------------------------------------------------- staff hooks
  //
  // Declare buttons in `static meta.staffActions` (see wordbomb/index.js):
  //   { id, label, icon, description?, lobby?, params?: [{ key, label, type: 'text'|'number'|'player'|'spectator'|'players'|'select', ... }] }
  // The staff panel renders them for any room playing this game and calls onStaffAction. ('players': any number of
  // the people in the room, in the order picked. lobby: true shows it between rounds too, when it goes to the game's
  // `static onLobbyStaffAction(room, staff, actionId, params)`; `static lobbySummary(room)` adds lines to the room's
  // card in the staff panel between rounds. See runfromverity's pickVerity.)
  // Optional global tools: `static onStaffCommand(cmd, params)` + public/games/<id>/staff.js.

  /**
   * @param {{ id: string, name: string }} staff  who pressed the button
   * @param {string} actionId
   * @param {object} params   raw values from the panel — validate them
   * @returns {{ ok: boolean, message?: string }}
   */
  // eslint-disable-next-line no-unused-vars
  onStaffAction(staff, actionId, params) {
    return { ok: false, message: 'This game has no staff actions.' };
  }

  /**
   * Staff changed settings mid-round (any value — guard against odd ones).
   * Default: merge and resync. Override if some settings are only read at start.
   */
  onSettingsChanged(changed) {
    Object.assign(this.settings, changed);
    this.sync();
  }

  /** Staff autopilot level for a player ('easy'|'normal'|'hard'|'godlike'), or null. */
  autopilotLevel(playerId) {
    return this.room.manager.autopilot.get(playerId) || null;
  }

  /** A player's autopilot was switched on/off. Games with bots should start playing for them. */
  // eslint-disable-next-line no-unused-vars
  onAutopilotChanged(playerId) {}

  /** Short live status lines for the staff panel, e.g. ['Prompt: ING', 'Turn: Alice']. */
  staffSummary() {
    return [];
  }

  /**
   * Staff stepping into a round used to mark it "tampered" automatically (no leaderboard, no rewards). The owner turned
   * that off (2026-11-17): the games still call this, and it does nothing. Rewards are switched off only by hand, with
   * setNoRewards (the staff panel's 🚫 No rewards), and nobody but staff is ever told.
   */
  markTampered() {}

  /**
   * Staff's switch (Staff.js roomAction 'noRewards'): on, this round pays nothing and stays off the leaderboard (and
   * Run from Verity's missions stop counting); off, back to normal. Silent: nothing is said to the players.
   */
  setNoRewards(on) {
    this.tampered = Boolean(on);
  }

  // -------------------------------------------------------------- helpers

  /** Players (room member objects) who are part of this round, in join order. */
  get participants() {
    return this.participantIds.map((id) => this.room.getPlayer(id)).filter(Boolean);
  }

  isParticipant(playerId) {
    return this.participantIds.includes(playerId);
  }

  player(playerId) {
    return this.room.getPlayer(playerId);
  }

  /** Broadcast a transient event to everyone in the room (or one player with `toPlayerId`). */
  emit(type, payload = {}, toPlayerId = null) {
    if (toPlayerId) this.room.sendTo(toPlayerId, 'game:event', { type, payload });
    else this.room.broadcast('game:event', { type, payload });
  }

  /** Push a fresh per-player snapshot (getState) to everyone, or a single player. */
  sync(toPlayerId = null) {
    const send = (p) => {
      if (p.isBot) return;
      this.room.sendTo(p.id, 'game:state', { ...this.getState(p.id), serverNow: Date.now() });
    };
    if (toPlayerId) {
      const p = this.room.getPlayer(toPlayerId);
      if (p) send(p);
    } else {
      this.room.players.forEach(send);
    }
  }

  /** Post a system line in the room chat. */
  announce(text) {
    this.room.systemMessage(text);
  }

  /** Named timers that are automatically cleaned up when the game ends. */
  setTimer(name, ms, fn) {
    this.clearTimer(name);
    // setTimeout overflows above ~24.8 days (fires instantly) — staff can set huge values.
    ms = Math.min(2_147_000_000, Math.max(0, Number(ms) || 0));
    const handle = setTimeout(() => {
      this._timers.delete(name);
      if (this._finished) return;
      try {
        fn();
      } catch (err) {
        console.error(`[${this.room.code}] timer "${name}" crashed:`, err);
      }
    }, ms);
    this._timers.set(name, handle);
  }

  clearTimer(name) {
    const handle = this._timers.get(name);
    if (handle) clearTimeout(handle);
    this._timers.delete(name);
  }

  clearAllTimers() {
    for (const handle of this._timers.values()) clearTimeout(handle);
    this._timers.clear();
  }

  /**
   * End the round and hand results back to the room.
   *
   * @param {object} results
   * @param {string[]} [results.winnerIds]         ids of winners (for leaderboard wins)
   * @param {object[]} [results.ranking]           [{ playerId, place, ...displayFields }]
   * @param {object}   [results.playerStats]       { [playerId]: { statKey: number } } — aggregated per meta.stats
   * @param {object}   [results.summary]           anything extra your client results screen needs
   * @param {boolean}  [results.practice]          true = solo/practice round, kept off the leaderboard
   * @param {number}   [results.showForMs=9000]    how long to show results before returning to lobby
   */
  finish(results = {}) {
    if (this._finished) return;
    this._finished = true;
    this.clearAllTimers();
    this.room.endGame(results);
  }

  get finished() {
    return this._finished;
  }

  /** @internal called by Room */
  _destroy() {
    this._finished = true;
    this.clearAllTimers();
    try {
      this.onDestroy();
    } catch (err) {
      console.error('onDestroy crashed', err);
    }
  }
}

module.exports = BaseGame;
