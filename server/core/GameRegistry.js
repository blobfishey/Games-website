'use strict';

const fs = require('fs');
const path = require('path');
const BaseGame = require('./BaseGame');

const GAMES_DIR = path.join(__dirname, '..', 'games');

/**
 * Discovers games in server/games/<id>/index.js. Folders starting with "_" or "."
 * are skipped (e.g. the _template starter). Each module must export a class that
 * extends BaseGame and has a static `meta` object (see _template/index.js).
 */
class GameRegistry {
  constructor() {
    this.games = new Map();
  }

  async loadAll() {
    const dirs = fs.readdirSync(GAMES_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'));
    const loaded = [];

    for (const dir of dirs) {
      const file = path.join(GAMES_DIR, dir.name, 'index.js');
      if (!fs.existsSync(file)) continue;
      const GameClass = require(file);
      if (typeof GameClass.init === 'function') await GameClass.init();
      loaded.push(GameClass);
    }
    // meta.order controls the home page order (lower first); then alphabetical.
    loaded.sort((a, b) => (a.meta.order ?? 99) - (b.meta.order ?? 99) || a.meta.name.localeCompare(b.meta.name));
    for (const GameClass of loaded) {
      this.register(GameClass);
      console.log(`  🎮 loaded game: ${GameClass.meta.name} (${GameClass.meta.id})`);
    }
  }

  register(GameClass) {
    if (!(GameClass.prototype instanceof BaseGame)) {
      throw new Error('Games must extend BaseGame');
    }
    const meta = GameClass.meta;
    if (!meta || !meta.id || !meta.name) throw new Error('Game is missing static meta { id, name }');
    meta.settings = meta.settings || [];
    meta.stats = meta.stats || [];
    meta.minPlayers = meta.minPlayers || 1;
    meta.maxPlayers = meta.maxPlayers || 16;
    this.games.set(meta.id, GameClass);
  }

  get(id) {
    return this.games.get(id);
  }

  has(id) {
    return this.games.has(id);
  }

  defaultId() {
    return this.games.keys().next().value;
  }

  defaultSettings(id) {
    const out = {};
    for (const f of this.get(id).meta.settings) out[f.key] = f.default;
    return out;
  }

  /** Staff-only metadata (staff actions, global tools). */
  staffMeta() {
    return [...this.games.values()].map((G) => ({
      id: G.meta.id,
      name: G.meta.name,
      icon: G.meta.icon,
      staffActions: G.meta.staffActions || [],
      staffTools: fs.existsSync(path.join(__dirname, '..', '..', 'public', 'games', G.meta.id, 'staff.js'))
        ? `/games/${G.meta.id}/staff.js` : null,
      hasCommands: typeof G.onStaffCommand === 'function',
      helpers: Boolean(G.meta.helpers), // (helper computers: core/Helping.js)
    }));
  }

  /**
   * Metadata sent to clients. Players who aren't staff never see staff-only things: shop items marked staffOnly, or
   * howToPlay lines written as { staff: true, text } (staff get those as plain lines).
   */
  list({ staff = false } = {}) {
    return [...this.games.values()].map((G) => {
      const { id, name, tagline, description, icon, accent, minPlayers, maxPlayers,
        supportsBots, settings, stats, howToPlay, tags, joinInProgress, leaderboard, decorations } = G.meta;
      return {
        id, name, tagline, description, icon, accent, minPlayers, maxPlayers,
        joinInProgress: Boolean(joinInProgress), leaderboard: leaderboard !== false, decorations: decorations || [],
        helpers: Boolean(G.meta.helpers), // (helper computers can draw it for slow ones: core/Helping.js)
        supportsBots: Boolean(supportsBots), settings: (settings || []).filter((f) => !f.hidden), stats, tags: tags || [], // (a hidden setting is only for tests: never shown)
        howToPlay: (howToPlay || []).filter((l) => staff || !(l && l.staff)).map((l) => (typeof l === 'string' ? l : l.text)),
        client: `/games/${id}/client.js`,
        style: fs.existsSync(path.join(__dirname, '..', '..', 'public', 'games', id, 'style.css'))
          ? `/games/${id}/style.css` : null,
        // a panel of the game's own in the room lobby (e.g. Run from Verity's armory)
        lobby: fs.existsSync(path.join(__dirname, '..', '..', 'public', 'games', id, 'lobby.js'))
          ? `/games/${id}/lobby.js` : null,
        shop: G.meta.shop ? { items: G.meta.shop.items.filter((it) => staff || !it.staffOnly) } : null,
      };
    });
  }
}

module.exports = GameRegistry;
