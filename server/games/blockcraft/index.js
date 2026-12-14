'use strict';

const fs = require('fs');
const path = require('path');
const BaseGame = require('../../core/BaseGame');
const { randomId } = require('../../core/utils');

/**
 * Bullis Craft — a Minecraft-style voxel sandbox.
 *
 * The server never generates terrain. A world is { seed, size, terrain } plus an ordered log of
 * edits ("ops"). Every client runs the same deterministic generator, then replays the ops,
 * so only edits travel over the network. Player movement is client-side; the server relays
 * positions 10×/s and runs anything that needs one source of truth (TNT, time of day, modes).
 */

const HEIGHT = 96;
// Keep in sync with public/games/blockcraft/engine/blocks.js: blocks are 0–88 and 200–233, items 100–164.
const MAX_BLOCK_ID = 88;
const MIN_BLOCK_ID2 = 200;
const MAX_BLOCK_ID2 = 233;
const MAX_ITEM_ID = 164;
const validBlock = (id) => Number.isInteger(id) && ((id >= 0 && id <= MAX_BLOCK_ID) || (id >= MIN_BLOCK_ID2 && id <= MAX_BLOCK_ID2));
const validThing = (id) => id !== 0 && (validBlock(id) || (Number.isInteger(id) && id >= 100 && id <= MAX_ITEM_ID));
const MOB_TYPES = ['pig', 'cow', 'sheep', 'chicken', 'zombie', 'skeleton', 'creeper', 'villager', 'spider', 'slime'];
const DEATHS = {
  fall: 'hit the ground too hard', tnt: 'blew up', player: 'was slain', void: 'fell out of the world',
  smite: 'was struck by lightning', kill: 'gave up', drown: 'drowned', lava: 'tried to swim in lava',
  zombie: 'was eaten by a zombie', arrow: 'was shot by a skeleton', starve: 'starved to death', mob: 'was killed by a mob',
  creeper: 'was blown up by a creeper', spider: 'was bitten by a spider', slime: 'was squished by a slime', bow: 'was shot',
};
const TNT = 28;
const TICK_MS = 100;
const MAX_OPS = 400_000;
const SAVE_DIR = path.join(__dirname, '..', '..', '..', 'data', 'worlds');
const TIMES = { sunrise: 0, day: 0.08, noon: 0.25, sunset: 0.48, night: 0.62, midnight: 0.75 };

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const seedFrom = (s) => {
  const t = String(s || '').trim();
  if (!t) return Math.floor(Math.random() * 2 ** 31);
  if (/^-?\d+$/.test(t)) return Number(t) | 0;
  let h = 2166136261;
  for (const ch of t) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h | 0;
};
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));

class BullisCraft extends BaseGame {
  static meta = {
    id: 'blockcraft',
    order: 2,
    name: 'Bullis Craft',
    icon: '⛏️',
    accent: '#5cb85c',
    tagline: 'Build anything. Together.',
    description:
      'A blocky sandbox world to explore, mine and build in — alone or with the whole office. '
      + 'Creative mode for building, Survival mode for mining, crafting and fighting, plus redstone, caves, biomes, TNT and day/night.',
    tags: ['Sandbox', '3D', 'Building'],
    decorations: ['🟫', '🟩', '⬜', '🟨', '🟦', '🟥'],
    minPlayers: 1,
    maxPlayers: 16,
    supportsBots: false,
    joinInProgress: true, // people who join mid-round spawn straight into the world
    // Movement, mob snapshots and the world host's liquid/redstone edits are each ~10 messages a second.
    actionRate: 150,
    leaderboard: false,
    howToPlay: [
      'Click the world to play. WASD to move, mouse to look, Space to jump, Shift to sneak, Ctrl to sprint.',
      'Left click breaks blocks, right click places them. 1–9 or the scroll wheel picks a block. E opens your inventory.',
      'Creative: double-tap Space to fly, every block is free. Survival: mine blocks to collect them, craft, and watch your hearts.',
      'Combat: wait for the meter under the crosshair to fill for a full-strength hit; hit while falling for a critical. Hold right click to draw a bow or raise a shield (F swaps it to your off-hand).',
      'Redstone: levers, buttons, pressure plates and redstone torches power dust, lamps, repeaters, pistons, doors and TNT.',
      'Left-click TNT to light it. T or / opens chat (try /tp, /gamemode, /time, /spawn). Esc pauses.',
      'Give the world a save name in settings to keep your builds for next time.',
    ],
    settings: [
      {
        key: 'mode', label: 'Game mode', type: 'select', default: 'creative',
        options: [{ value: 'creative', label: '🎨 Creative' }, { value: 'survival', label: '⛏️ Survival' }],
      },
      {
        key: 'terrain', label: 'World type', type: 'select', default: 'normal',
        options: [
          { value: 'normal', label: 'Normal' }, { value: 'amplified', label: 'Amplified (huge mountains)' },
          { value: 'islands', label: 'Islands' }, { value: 'flat', label: 'Superflat' },
        ],
      },
      {
        key: 'worldSize', label: 'World size', type: 'select', default: '192',
        options: [{ value: '128', label: 'Small (128×128)' }, { value: '192', label: 'Medium (192×192)' }, { value: '256', label: 'Large (256×256)' }],
      },
      { key: 'seed', label: 'Seed', type: 'text', default: '', maxLength: 40, description: 'Blank = random. Same seed = same world.' },
      {
        key: 'saveName', label: 'Save world as', type: 'text', default: '', maxLength: 40,
        description: 'Blank = don\'t save. Use the same name again to continue that world.',
      },
      { key: 'dayLength', label: 'Day length (min)', type: 'number', default: 10, min: 1, max: 60 },
      {
        key: 'mobs', label: 'Mobs', type: 'select', default: 'normal',
        options: [{ value: 'normal', label: 'Animals + monsters' }, { value: 'peaceful', label: 'Peaceful (animals only)' }, { value: 'off', label: 'No mobs' }],
      },
      { key: 'pvp', label: 'PvP', type: 'boolean', default: false, description: 'Players can hurt each other in Survival.' },
      { key: 'keepInventory', label: 'Keep inventory on death', type: 'boolean', default: true },
      { key: 'allowModeSwitch', label: 'Players can /gamemode', type: 'boolean', default: true },
    ],
    commands: [
      { name: 'tp', aliases: ['teleport'], args: '<player>', description: 'Teleport to another player' },
      { name: 'spawn', aliases: [], args: '', description: 'Go back to spawn' },
      { name: 'gamemode', aliases: ['gm'], args: '<creative|survival>', description: 'Switch your game mode' },
      { name: 'time', aliases: [], args: '<day|noon|sunset|night|midnight>', description: 'Set the time (host/staff)' },
      { name: 'where', aliases: ['pos', 'coords'], args: '', description: 'Your coordinates' },
      { name: 'seed', aliases: [], args: '', description: 'The world seed' },
      { name: 'kill', aliases: [], args: '', description: 'Respawn yourself' },
    ],
    staffActions: [
      {
        id: 'setTime', icon: '🕒', label: 'Set time',
        params: [{ key: 'time', type: 'select', label: 'Time', default: 'noon', options: Object.keys(TIMES).map((t) => ({ value: t, label: t })) }],
      },
      { id: 'toggleDaylight', icon: '⏸️', label: 'Freeze / unfreeze time' },
      { id: 'summonAll', icon: '🧲', label: 'Teleport everyone to…', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'launch', icon: '🚀', label: 'Launch into the sky', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'tntRain', icon: '💣', label: 'TNT rain on…', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'smite', icon: '⚡', label: 'Smite (lightning)', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'heal', icon: '❤️', label: 'Heal', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      {
        id: 'setMode', icon: '🎮', label: 'Set game mode',
        params: [
          { key: 'playerId', type: 'player', label: 'Player' },
          { key: 'mode', type: 'select', label: 'Mode', default: 'creative', options: [{ value: 'creative', label: 'Creative' }, { value: 'survival', label: 'Survival' }] },
        ],
      },
      {
        id: 'spawnMob', icon: '🧟', label: 'Spawn mobs next to…',
        params: [
          { key: 'playerId', type: 'player', label: 'Player' },
          { key: 'type', type: 'select', label: 'Mob', default: 'creeper', options: MOB_TYPES.map((t) => ({ value: t, label: t })) },
          { key: 'count', type: 'number', label: 'How many', default: 3, min: 1, max: 12 },
        ],
      },
      { id: 'resetWorld', icon: '🌍', label: 'Reset the world (delete all builds)' },
    ],
  };

  constructor(ctx) {
    super(ctx);
    const s = this.settings;
    this.saveName = slug(s.saveName);
    this.size = [128, 192, 256].includes(Number(s.worldSize)) ? Number(s.worldSize) : 192;
    this.terrain = ['normal', 'amplified', 'islands', 'flat'].includes(s.terrain) ? s.terrain : 'normal';
    this.seed = seedFrom(s.seed);
    this.ops = [];
    this.time = { base: TIMES.day, at: Date.now(), frozen: false };
    this.loaded = false;
    if (this.saveName) this.load();
    this.worldId = randomId(4);
    this.tnt = new Set();
    this.lit = new Set();
    for (const op of this.ops) this.trackTnt(op);
    this.pos = new Map(); // playerId -> { p:[x,y,z], r:[yaw,pitch], f, h }
    this.modes = new Map(this.participantIds.map((id) => [id, s.mode === 'survival' ? 'survival' : 'creative']));
    this.dirty = false;
    this.mobSnap = [];
    this.mobHost = null;
    this.sleepers = new Set();
    this.hidden = new Set(); // players whose tab is in the background
    this.ticks = 0;
  }

  // ----------------------------------------------------------- world host
  /**
   * One connected player simulates mobs, liquids and redstone for everyone. Prefer the room host, but
   * skip anyone whose game is in a background tab (browsers pause hidden tabs, which would freeze the world).
   */
  electMobHost() {
    const connected = (id) => {
      const p = this.player(id);
      return p && !p.isBot && p.connected && this.isParticipant(id);
    };
    const anyVisible = this.participantIds.some((id) => connected(id) && !this.hidden.has(id));
    const ok = (id) => connected(id) && (!anyVisible || !this.hidden.has(id));
    if (this.mobHost && ok(this.mobHost) && (this.mobHost === this.room.hostId || !ok(this.room.hostId))) return;
    const next = ok(this.room.hostId) ? this.room.hostId : this.participantIds.find(ok) || null;
    if (next !== this.mobHost) {
      this.mobHost = next;
      this.emit('mobhost', { id: next });
    }
  }

  // ---------------------------------------------------------------- saves
  get savePath() {
    return path.join(SAVE_DIR, `${this.saveName}.json`);
  }

  load() {
    try {
      if (!fs.existsSync(this.savePath)) return;
      const w = JSON.parse(fs.readFileSync(this.savePath, 'utf8'));
      Object.assign(this, { seed: w.seed | 0, size: w.size, terrain: w.terrain, ops: Array.isArray(w.ops) ? w.ops : [] });
      if (typeof w.dayFraction === 'number') this.time.base = w.dayFraction;
      this.loaded = true;
    } catch (err) {
      console.warn(`Could not load world "${this.saveName}":`, err.message);
    }
  }

  save() {
    if (!this.saveName) return;
    try {
      fs.mkdirSync(SAVE_DIR, { recursive: true });
      const tmp = `${this.savePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({
        seed: this.seed, size: this.size, terrain: this.terrain, ops: this.ops,
        dayFraction: this.dayFraction(), savedAt: Date.now(),
      }));
      fs.renameSync(tmp, this.savePath);
    } catch (err) {
      console.warn(`Could not save world "${this.saveName}":`, err.message);
    }
  }

  // ----------------------------------------------------------------- time
  dayFraction() {
    if (this.time.frozen) return this.time.base;
    const len = Math.max(0.1, Number(this.settings.dayLength) || 10) * 60_000;
    return (((this.time.base + (Date.now() - this.time.at) / len) % 1) + 1) % 1;
  }

  timeState() {
    return { fraction: this.dayFraction(), at: Date.now(), frozen: this.time.frozen, dayLength: Number(this.settings.dayLength) || 10 };
  }

  setTime(fraction, frozen = this.time.frozen) {
    this.time = { base: fraction, at: Date.now(), frozen };
    this.emit('time', this.timeState());
  }

  // ----------------------------------------------------------------- flow
  onStart() {
    this.electMobHost();
    this.announce(this.loaded
      ? `⛏️ Loaded world "${this.saveName}" (${this.ops.length.toLocaleString()} edits).`
      : `⛏️ New ${this.terrain} world, seed ${this.seed}.${this.saveName ? ` Saving as "${this.saveName}".` : ''}`);
    this.tick();
    if (this.saveName) this.autosave();
  }

  tick() {
    if (++this.ticks % 10 === 0) this.electMobHost();
    if (this.dirty) {
      this.dirty = false;
      const players = {};
      for (const [id, v] of this.pos) players[id] = v;
      this.emit('players', players);
    }
    this.setTimer('tick', TICK_MS, () => this.tick());
  }

  autosave() {
    this.setTimer('autosave', 60_000, () => {
      this.save();
      this.autosave();
    });
  }

  inBounds(x, y, z) {
    return Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z)
      && x >= 0 && z >= 0 && x < this.size && z < this.size && y >= 0 && y < HEIGHT;
  }

  pushOp(op) {
    if (this.ops.length >= MAX_OPS) return false;
    this.ops.push(op);
    this.trackTnt(op);
    this.emit('op', { i: this.ops.length - 1, op });
    return true;
  }

  trackTnt(op) {
    if (op.t === 'set') {
      const k = `${op.x},${op.y},${op.z}`;
      if (op.id === TNT) this.tnt.add(k); else this.tnt.delete(k);
    } else if (op.t === 'boom') {
      for (const k of [...this.tnt]) {
        const [x, y, z] = k.split(',').map(Number);
        if ((x - op.x) ** 2 + (y - op.y) ** 2 + (z - op.z) ** 2 <= op.r * op.r) this.tnt.delete(k);
      }
    }
  }

  ignite(x, y, z, delay = 3000) {
    const k = `${x},${y},${z}`;
    if (!this.tnt.has(k) || this.lit.has(k)) return;
    this.lit.add(k);
    this.emit('tntlit', { x, y, z, ms: delay });
    this.setTimer(`tnt:${k}`, delay, () => this.explode(x, y, z));
  }

  explode(x, y, z, r = 4, cause = 'tnt') {
    const k = `${x},${y},${z}`;
    this.lit.delete(k);
    // Chain reaction: TNT inside the blast lights up too.
    const chain = [...this.tnt].map((t) => t.split(',').map(Number))
      .filter(([a, b, c]) => `${a},${b},${c}` !== k && (a - x) ** 2 + (b - y) ** 2 + (c - z) ** 2 <= r * r);
    this.tnt.delete(k);
    for (const [a, b, c] of chain) this.ignite(a, b, c, 300 + Math.floor(Math.random() * 500));
    this.pushOp({ t: 'boom', x, y, z, r });
    for (const [id, v] of this.pos) {
      const d = Math.hypot(v.p[0] - x - 0.5, v.p[1] + 0.9 - y - 0.5, v.p[2] - z - 0.5);
      if (d < r * 2) {
        const dir = [(v.p[0] - x) / (d || 1), 0.6, (v.p[2] - z) / (d || 1)];
        this.emit('damage', { amount: Math.round((1 - d / (r * 2)) * 16), cause, dir, knock: 14 }, id);
      }
    }
  }

  isNight() {
    const f = this.dayFraction();
    return f > 0.52 && f < 0.97;
  }

  onAction(playerId, type, p) {
    if (!this.isParticipant(playerId) || !p || typeof p !== 'object') {
      if (type === 'resync') this.sync(playerId);
      return;
    }
    switch (type) {
      case 'move': {
        const { pos, rot } = p;
        if (!Array.isArray(pos) || !Array.isArray(rot) || !finite(...pos, ...rot)) return;
        const thing = (id) => (validThing(id) ? id : 0);
        this.pos.set(playerId, {
          p: pos.slice(0, 3).map((n) => Math.round(n * 100) / 100),
          r: rot.slice(0, 2).map((n) => Math.round(n * 1000) / 1000),
          f: (p.flags | 0) & 127, // sneak, fly, swim, creative, dead, blocking, drawing a bow
          h: thing(p.held),
          o: thing(p.off), // off-hand (shield)
          a: Array.isArray(p.armor) ? [0, 1, 2, 3].map((i) => thing(p.armor[i])) : [0, 0, 0, 0],
          s: (p.swing | 0) & 1023, // swing counter: avatars swing when it changes
        });
        this.dirty = true;
        break;
      }
      case 'set': {
        const { x, y, z } = p;
        const id = p.id | 0;
        if (!this.inBounds(x, y, z) || !validBlock(id)) return;
        this.pushOp({ t: 'set', x, y, z, id });
        break;
      }
      case 'ignite':
        if (this.inBounds(p.x, p.y, p.z)) this.ignite(p.x, p.y, p.z);
        break;
      case 'attack': {
        // PvP. The attacker's client works out the damage (weapon, swing charge, critical); we sanity-check it.
        const target = this.pos.get(p.target);
        const me = this.pos.get(playerId);
        if (!this.settings.pvp || !target || !me || this.modes.get(p.target) !== 'survival') return;
        const d = Math.hypot(target.p[0] - me.p[0], target.p[1] - me.p[1], target.p[2] - me.p[2]);
        if (d > (p.ranged ? 120 : 6)) return;
        const amount = finite(p.dmg) ? Math.max(0.5, Math.min(p.ranged ? 12 : 15, p.dmg)) : 2;
        const knock = finite(p.knock) ? Math.max(0, Math.min(2, p.knock)) : 0.8;
        const me2 = this.player(playerId);
        this.emit('damage', {
          amount, cause: p.ranged ? 'bow' : 'player', by: playerId, byName: me2 ? me2.name : undefined,
          dir: [(target.p[0] - me.p[0]) / (d || 1), 0.4, (target.p[2] - me.p[2]) / (d || 1)], knock: 7 * knock,
        }, p.target);
        break;
      }
      case 'arrow':
        // Someone fired a bow: everyone else sees the arrow fly (damage is handled by the shooter).
        if (!Array.isArray(p.p) || !Array.isArray(p.v) || !finite(...p.p.slice(0, 3), ...p.v.slice(0, 3))) return;
        if (Math.hypot(...p.v.slice(0, 3)) > 60) return;
        this.emit('arrow', { p: p.p.slice(0, 3), v: p.v.slice(0, 3), by: playerId });
        break;
      case 'died': {
        const pl = this.player(playerId);
        let cause = DEATHS[p.cause] || 'died';
        const by = typeof p.byName === 'string' ? p.byName.slice(0, 40) : '';
        if (by && (p.cause === 'player' || p.cause === 'bow')) cause = `${cause} by ${by}`;
        if (pl) this.announce(`💀 ${pl.name} ${cause}`);
        break;
      }
      case 'resync':
        this.sync(playerId);
        break;
      case 'setMany': {
        const list = Array.isArray(p.list) ? p.list.slice(0, 256) : [];
        for (const e of list) {
          if (!Array.isArray(e)) continue;
          const [x, y, z, id] = e;
          if (this.inBounds(x, y, z) && validBlock(id)) this.pushOp({ t: 'set', x, y, z, id });
        }
        break;
      }
      // ---- mobs (the world host simulates; everyone else just sees snapshots)
      case 'mobs':
        if (playerId !== this.mobHost || !Array.isArray(p.list)) return;
        this.mobSnap = p.list.slice(0, 120).filter((m) => Array.isArray(m) && m.length === 8 && m.every((n) => typeof n === 'number' && Number.isFinite(n)));
        this.emit('mobs', { list: this.mobSnap });
        break;
      case 'hitMob':
        if (!this.mobHost || !finite(p.id, p.dmg)) return;
        this.emit('mobHit', {
          id: p.id, dmg: Math.max(0.1, Math.min(25, p.dmg)), dir: Array.isArray(p.dir) ? p.dir.slice(0, 3) : [0, 0, 0],
          knock: finite(p.knock) ? Math.max(0, Math.min(3, p.knock)) : 1, by: playerId,
        }, this.mobHost);
        break;
      case 'mobAttack':
        if (playerId !== this.mobHost || !this.isParticipant(p.target) || !finite(p.amount)) return;
        this.emit('damage', {
          amount: Math.max(1, Math.min(20, p.amount)), cause: String(p.cause || 'mob').slice(0, 12),
          dir: Array.isArray(p.dir) ? p.dir.slice(0, 3) : [0, 0.5, 0], knock: 6,
        }, p.target);
        break;
      case 'give': {
        if (playerId !== this.mobHost || !this.isParticipant(p.to) || !Array.isArray(p.items)) return;
        const items = p.items.slice(0, 8).filter((it) => Array.isArray(it) && validThing(it[0]) && Number.isInteger(it[1]) && it[1] > 0 && it[1] <= 64);
        const pos = Array.isArray(p.pos) && p.pos.length === 3 && finite(...p.pos) ? p.pos : undefined;
        if (items.length) this.emit('give', { items, pos }, p.to);
        break;
      }
      case 'explode':
        if (playerId !== this.mobHost || !this.inBounds(p.x, p.y, p.z)) return;
        this.explode(p.x, p.y, p.z, Math.max(1, Math.min(4, p.r | 0)), p.cause === 'creeper' ? 'creeper' : 'tnt');
        break;
      case 'sleep': {
        const pl = this.player(playerId);
        if (!this.isNight()) { this.emit('sleepFail', { reason: 'You can only sleep at night.' }, playerId); return; }
        this.sleepers.add(playerId);
        const humans = this.participantIds.filter((id) => { const x = this.player(id); return x && !x.isBot && x.connected; });
        const needed = Math.max(1, Math.ceil(humans.length / 2));
        if (this.sleepers.size >= needed) {
          this.sleepers.clear();
          this.setTime(TIMES.sunrise + 0.01);
          this.announce('☀️ Everyone slept through the night.');
        } else if (pl) {
          this.announce(`🛏️ ${pl.name} is sleeping (${this.sleepers.size}/${needed} needed to skip the night)`);
        }
        break;
      }
      case 'wake':
        this.sleepers.delete(playerId);
        break;
      case 'visible':
        if (p.visible) this.hidden.delete(playerId); else this.hidden.add(playerId);
        this.electMobHost();
        break;
      default:
        break;
    }
  }

  setMode(playerId, mode) {
    this.modes.set(playerId, mode);
    this.emit('mode', { mode }, playerId);
  }

  onPlayerJoin(player) {
    if (!this.modes.has(player.id)) this.modes.set(player.id, this.settings.mode === 'survival' ? 'survival' : 'creative');
    this.electMobHost();
  }

  onPlayerDisconnect() { this.electMobHost(); }

  onPlayerReconnect() { this.electMobHost(); }

  onPlayerLeave(player) {
    this.pos.delete(player.id);
    this.participantIds = this.participantIds.filter((id) => id !== player.id);
    this.emit('left', { id: player.id });
    this.sleepers.delete(player.id);
    this.hidden.delete(player.id);
    this.electMobHost();
  }

  onDestroy() {
    this.save();
  }

  getState(viewerId) {
    return {
      worldId: this.worldId,
      seed: this.seed,
      size: this.size,
      height: HEIGHT,
      terrain: this.terrain,
      ops: this.ops,
      time: this.timeState(),
      players: Object.fromEntries(this.pos),
      mode: this.modes.get(viewerId) || 'creative',
      pvp: Boolean(this.settings.pvp),
      mobSetting: ['normal', 'peaceful', 'off'].includes(this.settings.mobs) ? this.settings.mobs : 'normal',
      keepInventory: this.settings.keepInventory !== false,
      mobHost: this.mobHost,
      mobSnap: this.mobSnap,
      saveName: this.saveName || null,
      isParticipant: this.isParticipant(viewerId),
    };
  }

  staffSummary() {
    const f = this.dayFraction();
    const hours = Math.floor((f * 24 + 6) % 24);
    return [`Seed ${this.seed}`, `${this.terrain} ${this.size}²`, `${this.ops.length.toLocaleString()} edits`,
      `${String(hours).padStart(2, '0')}:00${this.time.frozen ? ' (frozen)' : ''}`, this.saveName ? `💾 ${this.saveName}` : 'not saved'];
  }

  onStaffAction(staff, actionId, params = {}) {
    const pid = params.playerId;
    const target = pid && this.player(pid);
    const at = pid && this.pos.get(pid);
    const need = () => (!target ? 'Pick a player.' : !at ? `${target.name} hasn't spawned yet.` : null);
    switch (actionId) {
      case 'setTime':
        this.setTime(TIMES[params.time] ?? TIMES.noon);
        return { ok: true, message: `Time set to ${params.time}` };
      case 'toggleDaylight':
        this.setTime(this.dayFraction(), !this.time.frozen);
        return { ok: true, message: this.time.frozen ? 'Time frozen' : 'Time running' };
      case 'summonAll': {
        const err = need();
        if (err) return { ok: false, message: err };
        for (const id of this.pos.keys()) if (id !== pid) this.emit('teleport', { pos: at.p }, id);
        return { ok: true, message: `Everyone teleported to ${target.name}` };
      }
      case 'launch':
        if (!target) return { ok: false, message: 'Pick a player.' };
        this.emit('launch', { vy: 38 }, pid);
        return { ok: true, message: `🚀 ${target.name} launched` };
      case 'tntRain': {
        const err = need();
        if (err) return { ok: false, message: err };
        const [px, py, pz] = at.p.map(Math.floor);
        const spots = [];
        for (let i = 0; i < 10; i++) {
          const x = px + Math.floor(Math.random() * 9) - 4;
          const z = pz + Math.floor(Math.random() * 9) - 4;
          const y = Math.min(HEIGHT - 1, py + 6 + Math.floor(Math.random() * 6));
          if (this.inBounds(x, y, z)) spots.push([x, y, z]);
        }
        for (const [x, y, z] of spots) this.pushOp({ t: 'set', x, y, z, id: TNT });
        spots.forEach(([x, y, z], i) => this.ignite(x, y, z, 1200 + i * 250));
        return { ok: true, message: `💣 TNT rain on ${target.name}` };
      }
      case 'smite':
        if (!target) return { ok: false, message: 'Pick a player.' };
        if (at) this.emit('lightning', { pos: at.p });
        this.emit('damage', { amount: 999, cause: 'smite' }, pid);
        return { ok: true, message: `⚡ Smote ${target.name}` };
      case 'heal':
        if (!target) return { ok: false, message: 'Pick a player.' };
        this.emit('heal', {}, pid);
        return { ok: true, message: `❤️ Healed ${target.name}` };
      case 'setMode':
        if (!target) return { ok: false, message: 'Pick a player.' };
        this.setMode(pid, params.mode === 'survival' ? 'survival' : 'creative');
        return { ok: true, message: `${target.name} → ${params.mode}` };
      case 'spawnMob': {
        const err = need();
        if (err) return { ok: false, message: err };
        if (!this.mobHost) return { ok: false, message: 'Nobody is hosting mobs right now.' };
        const type = MOB_TYPES.includes(params.type) ? params.type : 'creeper';
        const count = Math.max(1, Math.min(12, Number(params.count) || 3));
        this.emit('spawnMob', { type, count, pos: at.p }, this.mobHost);
        return { ok: true, message: `Spawned ${count} ${type}(s) near ${target.name}` };
      }
      case 'resetWorld':
        this.ops = [];
        this.tnt.clear();
        this.lit.clear();
        this.worldId = randomId(4);
        this.announce('🌍 The world was reset.');
        this.sync();
        return { ok: true, message: 'World reset' };
      default:
        return { ok: false, message: 'Unknown action.' };
    }
  }

  // ------------------------------------------------------------- commands
  static onCommand(name, args, ctx) {
    const game = ctx.game instanceof BullisCraft ? ctx.game : null;
    if (!game) return ctx.reply('Start a Bullis Craft round first.');
    const me = ctx.player.id;
    const canAdmin = ctx.isStaff || ctx.room.hostId === me;
    switch (name) {
      case 'tp': {
        const t = ctx.findPlayer(args);
        const at = t && game.pos.get(t.id);
        if (!t) return ctx.reply(`No player matching "${args}".`);
        if (!at) return ctx.reply(`${t.name} hasn't spawned yet.`);
        game.emit('teleport', { pos: at.p }, me);
        return ctx.say(`🌀 ${ctx.player.name} teleported to ${t.name}`);
      }
      case 'spawn':
        return game.emit('tospawn', {}, me);
      case 'gamemode': {
        const m = /^(c|creative|1)$/i.test(args) ? 'creative' : /^(s|survival|0)$/i.test(args) ? 'survival' : null;
        if (!m) return ctx.reply('Usage: /gamemode creative|survival');
        if (!game.settings.allowModeSwitch && !canAdmin) {
          if (ctx.isStaffView) return ctx.echo(`🎮 ${ctx.player.name} switched to ${m}`, 'cmd-public');
          return ctx.reply('The host turned off /gamemode.');
        }
        game.setMode(me, m);
        return ctx.say(`🎮 ${ctx.player.name} switched to ${m}`);
      }
      case 'time': {
        if (!canAdmin && !ctx.isStaffView) return ctx.reply('Only the host (or staff) can change the time.');
        const key = String(args).toLowerCase();
        if (!(key in TIMES)) return ctx.reply(`Usage: /time ${Object.keys(TIMES).join('|')}`);
        if (!canAdmin) return ctx.echo(`🕒 ${ctx.player.name} set the time to ${key}`, 'cmd-public');
        game.setTime(TIMES[key]);
        return ctx.say(`🕒 ${ctx.player.name} set the time to ${key}`);
      }
      case 'where': {
        const at = game.pos.get(me);
        return ctx.reply(at ? `📍 x ${Math.floor(at.p[0])}, y ${Math.floor(at.p[1])}, z ${Math.floor(at.p[2])}` : 'You haven\'t spawned yet.');
      }
      case 'seed':
        return ctx.reply(`🌱 Seed: ${game.seed} (${game.terrain}, ${game.size}×${game.size})`);
      case 'kill':
        return game.emit('damage', { amount: 999, cause: 'kill' }, me);
      default:
        return ctx.reply('Unknown command.');
    }
  }
}

module.exports = BullisCraft;
