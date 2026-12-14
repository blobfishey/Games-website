'use strict';

class BaseGame {
  constructor({ room, settings, players, preview = null }) {
    this.room = room;
    this.settings = settings;
    this.preview = preview;
    this.participantIds = players.map((p) => p.id);
    this.startedAt = Date.now();
    this._timers = new Map();
    this._finished = false;
  }

  onStart() {}

  onAction(playerId, type, payload) {}

  onPlayerJoin(player) {}

  onPlayerLeave(player) {}

  onPlayerDisconnect(player) {}

  onPlayerReconnect(player) {}

  onChat(player, text) {}

  getState(viewerId) {
    return {};
  }

  helpTeam(playerId) {
    return null;
  }

  onDestroy() {}

  onStaffAction(staff, actionId, params) {
    return { ok: false, message: 'This game has no staff actions.' };
  }

  onSettingsChanged(changed) {
    Object.assign(this.settings, changed);
    this.sync();
  }

  autopilotLevel(playerId) {
    return this.room.manager.autopilot.get(playerId) || null;
  }

  onAutopilotChanged(playerId) {}

  staffSummary() {
    return [];
  }

  markTampered() {}

  setNoRewards(on) {
    this.tampered = Boolean(on);
  }

  get participants() {
    return this.participantIds.map((id) => this.room.getPlayer(id)).filter(Boolean);
  }

  isParticipant(playerId) {
    return this.participantIds.includes(playerId);
  }

  player(playerId) {
    return this.room.getPlayer(playerId);
  }

  emit(type, payload = {}, toPlayerId = null) {
    if (toPlayerId) this.room.sendTo(toPlayerId, 'game:event', { type, payload });
    else this.room.broadcast('game:event', { type, payload });
  }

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

  announce(text) {
    this.room.systemMessage(text);
  }

  setTimer(name, ms, fn) {
    this.clearTimer(name);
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

  finish(results = {}) {
    if (this._finished) return;
    this._finished = true;
    this.clearAllTimers();
    this.room.endGame(results);
  }

  get finished() {
    return this._finished;
  }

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
