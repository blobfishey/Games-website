'use strict';

const path = require('path');
const { pathToFileURL } = require('url');
const BaseGame = require('../../core/BaseGame');

/**
 * Granny — a co-op horror game in old Mrs. Crawford's house.
 *
 * Players search a dark, storm-lashed house for the torn-out pages of Granny's diary, then escape
 * through the front door before dawn. Granny is supposed to be bedridden. She isn't: she only moves when
 * nobody can see her — in someone's view, in light (a flashlight beam, a lit room, lightning, or very
 * close), with nothing in the way. Look away and she comes for you.
 *
 * The server is the single source of truth for Granny, doors, lights, the power, lightning and the
 * pages. The house itself (layout, line of sight, pathfinding) is shared with the browser:
 * public/games/granny/engine/house.js. Players move client-side and send positions ~20×/s.
 */

let H = null; // public/games/granny/engine/house.js (an ES module), loaded in init()
let NAV = null;
let STATIC_BOXES = null;

const TICK_MS = 50;
const DIFFICULTY = {
  easy: { speed: 1.7, perPage: 0.12, max: 2.9, catchUp: 1.3, reach: 0.8 },
  normal: { speed: 2.3, perPage: 0.18, max: 3.9, catchUp: 1.55, reach: 0.9 },
  nightmare: { speed: 3.1, perPage: 0.26, max: 5.4, catchUp: 1.8, reach: 1.0 },
};
const POSES = 6; // standing pose variants (the client knows what they look like)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const round2 = (n) => Math.round(n * 100) / 100;

/** Does segment p→q (2D) cross rectangle [x0, z0, x1, z1]? */
function segRect(px, pz, qx, qz, r) {
  let t0 = 0; let t1 = 1;
  const d = [qx - px, qz - pz];
  const p = [px, pz];
  const lo = [r[0], r[1]]; const hi = [r[2], r[3]];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (p[i] < lo[i] || p[i] > hi[i]) return false;
      continue;
    }
    let a = (lo[i] - p[i]) / d[i]; let b = (hi[i] - p[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

/** "3:24 AM" for a fraction of the night (3:00 → 6:00). */
function clockText(f) {
  const mins = Math.floor(clamp(f, 0, 1) * 180);
  const h = 3 + Math.floor(mins / 60);
  return `${h}:${String(mins % 60).padStart(2, '0')} AM`;
}

class Granny extends BaseGame {
  static meta = {
    id: 'granny',
    order: 3,
    name: 'Granny',
    icon: '👵',
    accent: '#b3261e',
    tagline: "She can't move. Can she?",
    description:
      'Co-op horror in Granny\'s dark old house. Find the torn-out pages of her diary and get out before dawn. '
      + 'Granny only moves when nobody is looking at her. So keep your eyes on her.',
    tags: ['Horror', '3D', 'Co-op'],
    decorations: ['👵', '🕯️', '📄', '🔦', '🌧️', '🚪'],
    minPlayers: 1,
    maxPlayers: 8,
    supportsBots: false,
    joinInProgress: false, // late arrivals watch through the players' eyes
    actionRate: 120,
    howToPlay: [
      'Headphones on, lights off. Click to start, WASD to walk, mouse to look, Shift to run, C to crouch.',
      'F switches your flashlight on and off. Batteries are scattered around the house. E opens doors, flips light switches and picks things up.',
      'Find every page of Granny\'s diary, then get out through the front door before dawn (6 AM).',
      'Granny only moves when no one can see her: she has to be in front of someone, with nothing in the way, and lit by a flashlight, a lamp, lightning, or right next to you.',
      'Look away and she comes for you. Stick together: one person can watch her while the others search.',
    ],
    settings: [
      {
        key: 'difficulty', label: 'Difficulty', type: 'select', default: 'normal',
        options: [{ value: 'easy', label: 'Easy (slow)' }, { value: 'normal', label: 'Normal' }, { value: 'nightmare', label: 'Nightmare (fast)' }],
      },
      { key: 'pages', label: 'Pages to find', type: 'number', default: 7, min: 1, max: 12 },
      { key: 'nightLength', label: 'Minutes until dawn', type: 'number', default: 15, min: 3, max: 60 },
      { key: 'wakeAfter', label: 'Granny wakes after (seconds)', type: 'number', default: 45, min: 0, max: 600 },
      {
        key: 'battery', label: 'Flashlight battery', type: 'select', default: 'realistic',
        options: [{ value: 'realistic', label: 'Runs down (find batteries)' }, { value: 'infinite', label: 'Never runs out' }],
      },
      { key: 'outages', label: 'Power cuts', type: 'boolean', default: true, description: 'The power goes out now and then.' },
      {
        key: 'jumpscares', label: 'Jump scares', type: 'select', default: 'full',
        options: [{ value: 'full', label: 'Full (loud)' }, { value: 'mild', label: 'Mild (quieter, shorter)' }],
      },
    ],
    stats: [
      { key: 'escapes', label: 'Escapes', mode: 'sum' },
      { key: 'pages', label: 'Pages', mode: 'sum' },
      { key: 'stare', label: 'Longest stare (s)', mode: 'max' },
    ],
    commands: [
      { name: 'pages', aliases: ['p'], args: '', description: 'How many diary pages are found' },
    ],
    staffActions: [
      { id: 'hunt', icon: '👁️', label: 'Send Granny after…', description: 'She appears behind them, out of sight.', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'scare', icon: '😱', label: 'Jump scare…', description: "A jump scare that doesn't catch them.", params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'outage', icon: '🔌', label: 'Cut / restore the power' },
      { id: 'lightning', icon: '⚡', label: 'Lightning strike' },
      { id: 'freeze', icon: '🧊', label: 'Freeze / unfreeze Granny' },
      { id: 'wake', icon: '🛏️', label: 'Wake Granny now' },
      { id: 'speed', icon: '💨', label: 'Granny speed ×', params: [{ key: 'multiplier', type: 'number', label: 'Multiplier', default: 2 }] },
      { id: 'unlock', icon: '🚪', label: 'Unlock the front door' },
      { id: 'revive', icon: '❤️', label: 'Bring a player back', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'addTime', icon: '⏰', label: 'Add minutes before dawn', params: [{ key: 'minutes', type: 'number', label: 'Minutes (negative = less)', default: 5 }] },
    ],
  };

  static async init() {
    const file = path.join(__dirname, '..', '..', '..', 'public', 'games', 'granny', 'engine', 'house.js');
    H = await import(pathToFileURL(file).href);
    NAV = H.buildNav();
    STATIC_BOXES = H.occluders();
  }

  constructor(ctx) {
    super(ctx);
    const s = this.settings;
    const now = Date.now();
    this.diff = DIFFICULTY[s.difficulty] || DIFFICULTY.normal;
    this.pagesTotal = clamp(Math.round(num(Number(s.pages), 7)), 1, 12);
    this.nightMs = clamp(num(Number(s.nightLength), 15), 0.5, 600) * 60_000;
    this.startedAt = now;
    this.endsAt = now + this.nightMs;
    this.wakeAt = now + clamp(num(Number(s.wakeAfter), 45), 0, 3600) * 1000;
    this.items = this.placeItems();
    this.pagesFound = 0;
    this.exitOpen = false;
    this.doors = {};
    for (const d of H.DOORS) this.doors[d.id] = d.locked ? false : Math.random() < 0.2 ? !d.startOpen : d.startOpen;
    // A few lights left on: the front hall, plus one or two other rooms (never hers).
    this.lights = Object.fromEntries(H.ROOMS.map((r) => [r.id, false]));
    this.lights.hall = true;
    for (const id of shuffle(['living', 'kitchen', 'office', 'upper', 'guest', 'dining']).slice(0, 1 + Math.floor(Math.random() * 2))) this.lights[id] = true;
    this.power = true;
    this.players = new Map();
    this.participantIds.forEach((id, i) => {
      const st = H.STARTS[i % H.STARTS.length];
      this.players.set(id, {
        status: 'alive', connected: true, p: [st.x, 0, st.z], r: [0, 0], f: 1, pages: 0, stare: 0, stareNow: 0,
        sprintAt: 0, caughtAt: 0, escapedAt: 0, seenAt: now,
      });
    });
    this.granny = {
      l: 1, x: H.BED.x, y: H.UP + H.BED.y, z: H.BED.z, yaw: 0, pose: 'bed', variant: 0,
      state: 'bed', frozen: false, target: null, path: null, pathAt: 0, pathGoal: null, waitUntil: 0, pauseUntil: 0,
      lurk: null, targetAt: 0,
    };
    this.lightning = { at: 0, next: now + rand(15, 40) * 1000 };
    this.outage = { next: now + rand(80, 170) * 1000, until: 0, staff: false };
    this.speedMul = 1;
    this.staffFrozen = false;
    this.dirtyPlayers = false;
    this.lastGranny = '';
    this.ticks = 0;
  }

  /** Pick spots for the pages (spread over rooms and both floors) and a few batteries. */
  placeItems() {
    const spots = shuffle(H.SPAWNS.slice());
    const perRoom = {};
    const items = new Map();
    const texts = shuffle(H.PAGES.map((_, i) => i));
    let n = 0;
    for (const s of spots) {
      if (n >= this.pagesTotal) break;
      if ((perRoom[s.room] || 0) >= (this.pagesTotal > 10 ? 2 : 1)) continue; // spread them out
      perRoom[s.room] = (perRoom[s.room] || 0) + 1;
      items.set(`p${s.id}`, { id: `p${s.id}`, kind: 'page', spawn: s, text: texts[n % texts.length], rot: Math.random() * Math.PI * 2 });
      n++;
    }
    // top up if the one-per-room rule left us short
    for (const s of spots) {
      if (n >= this.pagesTotal) break;
      if (items.has(`p${s.id}`)) continue;
      items.set(`p${s.id}`, { id: `p${s.id}`, kind: 'page', spawn: s, text: texts[n % texts.length], rot: Math.random() * Math.PI * 2 });
      n++;
    }
    const used = new Set([...items.values()].map((i) => i.spawn.id));
    const batteries = this.settings.battery === 'infinite' ? 0 : 4;
    for (const s of spots.filter((x) => !used.has(x.id)).slice(0, batteries)) {
      items.set(`b${s.id}`, { id: `b${s.id}`, kind: 'battery', spawn: s, rot: Math.random() * Math.PI * 2 });
    }
    return items;
  }

  // ------------------------------------------------------------------- flow
  onStart() {
    this.announce(`🕯️ The Crawford house, 3:00 AM. Find ${this.pagesTotal} page${this.pagesTotal === 1 ? '' : 's'} of Granny's diary and get out the front door before dawn.`);
    this.announce("🛏️ Granny is in her bed upstairs. She can't move. Don't take your eyes off her.");
    this.tick();
  }

  tick() {
    const now = Date.now();
    this.ticks++;
    if (now >= this.endsAt) { this.dawn(); return; }
    this.weather(now);
    this.updateGranny(now, TICK_MS / 1000);
    if (this.finished) return;
    if (this.dirtyPlayers) {
      this.dirtyPlayers = false;
      this.emit('players', this.playerSnap());
    }
    this.sendGranny();
    if (!this.finished) this.setTimer('tick', TICK_MS, () => this.tick());
  }

  weather(now) {
    if (now >= this.lightning.next) {
      this.lightning.at = now;
      this.lightning.next = now + rand(18, 55) * 1000;
      this.emit('lightning', { seed: Math.floor(Math.random() * 1e6), strength: rand(0.6, 1) });
    }
    if (this.outage.staff) return;
    if (this.settings.outages !== false && this.power && now >= this.outage.next) {
      this.setPower(false);
      this.outage.until = now + rand(14, 26) * 1000;
    } else if (!this.power && now >= this.outage.until) {
      this.setPower(true);
      this.outage.next = now + rand(100, 210) * 1000;
    }
  }

  setPower(on) {
    if (this.power === on) return;
    this.power = on;
    this.emit('power', { on });
  }

  // ----------------------------------------------------------------- Granny
  /** Closed doors as sight blockers (cached per tick). */
  boxes() {
    if (this._boxTick === this.ticks) return this._boxes;
    this._boxTick = this.ticks;
    this._boxes = STATIC_BOXES.concat(H.DOORS.filter((d) => !this.doors[d.id]).map((d) => H.doorBox(d)));
    return this._boxes;
  }

  eyeOf(pl) {
    if (pl.hide) {
      const h = H.HIDE[pl.hide];
      return [h.eye.x, H.LEVEL_Y[h.l] + h.eye.y, h.eye.z];
    }
    return [pl.p[0], pl.p[1] + ((pl.f & 2) ? H.CROUCH_EYE : H.EYE), pl.p[2]];
  }

  /** Can this player's eyes count right now? (Not while paused, tabbed away, reading a page, or shut in a wardrobe.) */
  looking(pl) {
    if (pl.status !== 'alive' || !pl.connected || (pl.f & 16)) return false;
    return !pl.hide || H.HIDE[pl.hide].watch;
  }

  /** Who can see Granny right now? */
  watchers(now) {
    const v = this.granny;
    const boxes = this.boxes();
    const alive = [...this.players.entries()].filter(([, pl]) => pl.status === 'alive' && pl.connected);
    const flashes = alive.filter(([, pl]) => (pl.f & 1) && !pl.hide).map(([, pl]) => ({ eye: this.eyeOf(pl), dir: H.lookDir(pl.r[0], pl.r[1]) }));
    const env = {
      boxes, flashes, lightning: now - this.lightning.at < 380,
      lit: (p) => H.isLit(p, this.lights, this.power),
    };
    const pts = H.grannyPoints(v);
    return alive.filter(([, pl]) => this.looking(pl) && H.canSee({ eye: this.eyeOf(pl), dir: H.lookDir(pl.r[0], pl.r[1]) }, pts, env)).map(([id]) => id);
  }

  /** What Granny sees: anyone in plain sight of her (she knows this house in the dark). */
  herSight(now) {
    const v = this.granny;
    if (v.state === 'bed' || v.pose === 'bed') return;
    const eye = [v.x, v.y + 1.55, v.z];
    const boxes = this.boxes();
    for (const pl of this.players.values()) {
      if (pl.status !== 'alive' || pl.hide) continue;
      const chest = [pl.p[0], pl.p[1] + 1.1, pl.p[2]];
      if (Math.hypot(chest[0] - eye[0], chest[1] - eye[1], chest[2] - eye[2]) < 14 && H.clearLine(eye, chest, boxes)) pl.seenAt = now;
    }
  }

  updateGranny(now, dt) {
    const v = this.granny;
    if (this.ending) return;
    this.herSight(now);
    const watchers = this.watchers(now);
    for (const [id, pl] of this.players) {
      if (watchers.includes(id)) {
        pl.stareNow += dt;
        pl.stare = Math.max(pl.stare, pl.stareNow);
      } else pl.stareNow = 0;
    }
    const watched = watchers.length > 0 || this.staffFrozen;
    if (watched !== v.frozen) {
      v.frozen = watched;
      // She changes how she's standing only while nobody can see.
      if (!watched && v.pose !== 'bed') v.variant = Math.floor(Math.random() * POSES);
    }
    if (watched || now < v.pauseUntil) return;

    switch (v.state) {
      case 'bed':
        if (now >= this.wakeAt) {
          // Gets up when no one's looking.
          Object.assign(v, { l: H.BED_SIDE.l, x: H.BED_SIDE.x, z: H.BED_SIDE.z, y: H.UP, pose: 'stand', state: 'hunt', variant: Math.floor(Math.random() * POSES) });
          this.emit('awake', {});
        }
        return;
      case 'wait':
        if (now < v.waitUntil) return;
        if (v.pose === 'bed') Object.assign(v, { l: H.BED_SIDE.l, x: H.BED_SIDE.x, z: H.BED_SIDE.z, y: H.UP });
        v.pose = 'stand';
        v.state = 'hunt';
        v.path = null;
        return;
      case 'lurk': {
        if (!v.path || !v.path.length) {
          this.arriveLurk(now);
          return;
        }
        this.moveAlong(v, this.speed(null) * 0.7, dt, now);
        if (!v.path.length) this.arriveLurk(now);
        return;
      }
      default:
        this.hunt(now, dt);
    }
  }

  arriveLurk(now) {
    const v = this.granny;
    const spot = v.lurk;
    v.state = 'wait';
    v.waitUntil = now + (spot && spot.search ? rand(4, 8) : rand(9, 20)) * 1000;
    if (!spot) return;
    v.pose = spot.pose;
    if (spot.pose === 'bed') Object.assign(v, { l: 1, x: H.BED.x, z: H.BED.z, y: H.UP + H.BED.y, yaw: 0 });
    else if (spot.face) v.yaw = Math.atan2(-spot.face[0], -spot.face[1]);
  }

  speed(target) {
    const d = this.diff;
    let s = Math.min(d.max, d.speed + d.perPage * this.pagesFound);
    if (target) {
      const v = this.granny;
      const dist = Math.hypot(target.p[0] - v.x, target.p[2] - v.z) + Math.abs(target.p[1] - v.y) * 2;
      if (dist > 12) s *= d.catchUp; // she's never far behind for long
    }
    if (!this.power) s *= 1.15;
    return Math.max(0, s * this.speedMul);
  }

  pickTarget(now) {
    const v = this.granny;
    const alive = [...this.players.entries()].filter(([, pl]) => pl.status === 'alive' && pl.connected && (!pl.hide || pl.hideKnown));
    if (!alive.length) return null;
    let best = null; let bestScore = Infinity;
    for (const [id, pl] of alive) {
      const dist = Math.hypot(pl.p[0] - v.x, pl.p[2] - v.z) + Math.abs(pl.p[1] - v.y) * 3;
      const alone = !alive.some(([oid, o]) => oid !== id && Math.hypot(o.p[0] - pl.p[0], o.p[2] - pl.p[2]) < 6 && Math.abs(o.p[1] - pl.p[1]) < 1.5);
      const loud = now - pl.sprintAt < 3000;
      let score = dist - (alone ? 4 : 0) - (loud ? 5 : 0);
      if (id === v.target) score -= 4; // don't flip-flop
      if (score < bestScore) { bestScore = score; best = id; }
    }
    return best;
  }

  hunt(now, dt) {
    const v = this.granny;
    const cur = v.target && this.players.get(v.target);
    if (cur && cur.status === 'alive' && cur.hide && !cur.hideKnown) {
      // they slipped into a hiding place while she wasn't looking: she checks where she last had them, then gives up
      const h = H.HIDE[cur.hide];
      v.target = null;
      this.searchAt(now, { l: h.l, x: h.enter.x, z: h.enter.z });
      return;
    }
    if (!v.target || now - v.targetAt > 2500 || !cur || cur.status !== 'alive') {
      v.target = this.pickTarget(now);
      v.targetAt = now;
    }
    const tgt = v.target && this.players.get(v.target);
    if (!tgt) {
      // nobody left to chase: wander off somewhere
      this.startLurk(now);
      return;
    }
    if (tgt.hide) {
      // she saw them hide: straight to the hiding place, and open it
      const h = H.HIDE[tgt.hide];
      const goal = { l: h.l, x: h.enter.x, z: h.enter.z };
      if (!v.path || now - v.pathAt > 1200) {
        const p = H.findPath(NAV, { l: v.l, x: v.x, z: v.z }, goal);
        v.path = p ? p.slice(1) : null;
        v.pathAt = now;
      }
      if (v.path && v.path.length) this.moveAlong(v, this.speed(tgt), dt, now);
      if (Math.hypot(h.enter.x - v.x, h.enter.z - v.z) < 0.9 && Math.abs(H.LEVEL_Y[h.l] - v.y) < 1.2) this.catchPlayer(v.target, now, h.id);
      return;
    }
    // Sometimes she loses interest and goes to stand somewhere creepy instead.
    if (Math.random() < dt / 70 && Math.hypot(tgt.p[0] - v.x, tgt.p[2] - v.z) > 14) {
      this.startLurk(now);
      return;
    }
    const goal = { l: H.levelOf(tgt.p[1] + 0.2), x: tgt.p[0], z: tgt.p[2] };
    const moved = !v.pathGoal || Math.hypot(goal.x - v.pathGoal.x, goal.z - v.pathGoal.z) > 0.8 || goal.l !== v.pathGoal.l;
    if (!v.path || (moved && now - v.pathAt > 350) || now - v.pathAt > 1500) {
      const p = H.findPath(NAV, { l: v.l, x: v.x, z: v.z }, goal);
      v.path = p ? p.slice(1) : null;
      v.pathAt = now;
      v.pathGoal = goal;
      // close enough that the grid can't get nearer: walk straight at them
      if (v.path && Math.hypot(tgt.p[0] - v.x, tgt.p[2] - v.z) < 1.5 && Math.abs(tgt.p[1] - v.y) < 1) v.path.push({ l: goal.l, x: tgt.p[0], z: tgt.p[2] });
    }
    if (v.path && v.path.length) this.moveAlong(v, this.speed(tgt), dt, now);
    // caught?
    for (const [id, pl] of this.players) {
      if (pl.status !== 'alive' || !pl.connected || pl.hide) continue;
      if (Math.abs(pl.p[1] - v.y) < 1.2 && Math.hypot(pl.p[0] - v.x, pl.p[2] - v.z) < this.diff.reach) {
        this.catchPlayer(id, now);
        break;
      }
    }
  }

  /** Go to a spot, stand there a few seconds (listening), then wander off. */
  searchAt(now, spot) {
    const v = this.granny;
    v.state = 'lurk';
    v.lurk = { ...spot, pose: 'stand', face: null, search: true };
    const p = H.findPath(NAV, { l: v.l, x: v.x, z: v.z }, spot);
    v.path = p ? p.slice(1) : [];
    v.pathAt = now;
  }

  startLurk(now) {
    const v = this.granny;
    const spot = H.LURKS[Math.floor(Math.random() * H.LURKS.length)];
    v.lurk = spot;
    v.state = 'lurk';
    const p = H.findPath(NAV, { l: v.l, x: v.x, z: v.z }, { l: spot.l, x: spot.x, z: spot.z });
    v.path = p ? p.slice(1) : [];
    v.pathAt = now;
  }

  /** Walk along the path; open closed doors on the way (with a pause and a creak). */
  moveAlong(v, speed, dt, now) {
    let budget = speed * dt;
    while (budget > 1e-4 && v.path && v.path.length) {
      const n = v.path[0];
      const door = H.DOORS.find((d) => !this.doors[d.id] && !d.locked && (d.l === v.l || d.l === n.l)
        && segRect(v.x, v.z, n.x, n.z, H.doorRect(d).map((c, i) => c + (i < 2 ? -0.25 : 0.25))));
      if (door) {
        this.setDoor(door.id, true, null);
        v.pauseUntil = now + 550;
        v.through = door.id;
        return;
      }
      // once she's through a door she opened, sometimes she slams it shut behind her
      if (v.through) {
        const d = H.DOOR[v.through];
        const mid = (d.a + d.b) / 2;
        const [dx, dz] = d.axis === 'x' ? [mid, d.at] : [d.at, mid];
        if (Math.hypot(v.x - dx, v.z - dz) > 1.4) {
          if (Math.random() < 0.3) { this.doors[d.id] = false; this.emit('door', { id: d.id, open: false, by: 'granny', slam: true }); this._boxTick = -1; }
          v.through = null;
        }
      }
      const dx = n.x - v.x; const dz = n.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.02) v.yaw = Math.atan2(-dx, -dz);
      if (d <= budget) {
        v.x = n.x; v.z = n.z; v.l = n.l;
        budget -= d;
        v.path.shift();
      } else {
        v.x += (dx / d) * budget; v.z += (dz / d) * budget;
        budget = 0;
      }
    }
    v.y = H.onStairs(v.x, v.z) ? H.stairHeight(v.z) : H.LEVEL_Y[v.l];
  }

  catchPlayer(id, now, hideId = null) {
    const pl = this.players.get(id);
    const v = this.granny;
    pl.status = 'caught';
    pl.caughtAt = now;
    pl.hide = null;
    const who = this.player(id);
    this.emit('caught', { id, x: v.x, y: v.y, z: v.z, hide: hideId });
    this.announce(hideId ? `💀 Granny found ${who ? who.name : 'someone'} in the ${H.HIDE[hideId].name}.` : `💀 Granny got ${who ? who.name : 'someone'}.`);
    v.state = 'wait';
    v.waitUntil = now + 3500;
    v.target = null;
    v.path = null;
    this.checkEnd();
  }

  grannySnap() {
    const v = this.granny;
    return {
      x: round2(v.x), y: round2(v.y), z: round2(v.z), l: v.l, yaw: round2(v.yaw), pose: v.pose, variant: v.variant,
      frozen: v.frozen, awake: v.state !== 'bed',
    };
  }

  sendGranny() {
    const snap = this.grannySnap();
    const key = JSON.stringify(snap);
    if (key === this.lastGranny) return;
    this.lastGranny = key;
    this.emit('granny', snap);
  }

  // ---------------------------------------------------------------- actions
  near(pl, x, y, z, reach = H.REACH + 0.6) {
    return Math.hypot(pl.p[0] - x, pl.p[1] + 1.2 - y, pl.p[2] - z) <= reach;
  }

  setDoor(id, open, byId) {
    if (this.doors[id] === open) return;
    this.doors[id] = open;
    this.emit('door', { id, open, by: byId || 'granny' });
  }

  onAction(playerId, type, p) {
    const pl = this.players.get(playerId);
    if (!pl || !p || typeof p !== 'object') return;
    const alive = pl.status === 'alive';
    switch (type) {
      case 'move': {
        if (!alive || !Array.isArray(p.p) || !Array.isArray(p.r) || !finite(...p.p.slice(0, 3), ...p.r.slice(0, 2))) return;
        if (!pl.hide) pl.p = [clamp(p.p[0], -1, H.W + 1), clamp(p.p[1], -1, 8), clamp(p.p[2], -1, H.D + 3)].map(round2);
        pl.r = [Math.round(p.r[0] * 1000) / 1000, clamp(Math.round(p.r[1] * 1000) / 1000, -1.6, 1.6)];
        pl.f = (p.f | 0) & 31; // 1 flashlight on, 2 crouching, 4 sprinting, 8 moving, 16 eyes off (paused / away / reading)
        if (pl.hide) pl.f &= ~1; // no flashlight inside a hiding place
        if (pl.f & 4) pl.sprintAt = Date.now();
        this.dirtyPlayers = true;
        break;
      }
      case 'door': {
        const d = H.DOOR[p.id];
        if (!alive || !d) return;
        const mid = (d.a + d.b) / 2;
        const [x, z] = d.axis === 'x' ? [mid, d.at] : [d.at, mid];
        if (!this.near(pl, x, H.LEVEL_Y[d.l] + 1.1, z, H.REACH + 0.8)) return;
        if (d.locked === 'jammed' || (d.locked === 'exit' && !this.exitOpen)) {
          this.emit('locked', { id: d.id }, playerId);
          return;
        }
        this.setDoor(d.id, !this.doors[d.id], playerId);
        break;
      }
      case 'light': {
        const room = H.ROOM[p.id];
        if (!alive || !room) return;
        if (!this.near(pl, room.switch.x, H.LEVEL_Y[room.level] + 1.25, room.switch.z)) return;
        if (!this.power) {
          this.emit('nopower', { id: room.id }, playerId);
          return;
        }
        this.lights[room.id] = !this.lights[room.id];
        this.emit('light', { id: room.id, on: this.lights[room.id], by: playerId });
        break;
      }
      case 'take': {
        const item = this.items.get(p.id);
        if (!alive || !item) return;
        const s = item.spawn;
        if (!this.near(pl, s.x, H.LEVEL_Y[s.l] + s.y, s.z, H.REACH + 0.8)) return;
        this.items.delete(item.id);
        if (item.kind === 'page') {
          this.pagesFound++;
          pl.pages++;
          // The first page wakes her soon, if she isn't up already.
          if (this.granny.state === 'bed') this.wakeAt = Math.min(this.wakeAt, Date.now() + 6000);
          const who = this.player(playerId);
          this.emit('taken', { id: item.id, kind: 'page', by: playerId, text: item.text, found: this.pagesFound, total: this.pagesTotal });
          this.announce(`📄 ${who ? who.name : 'Someone'} found a page (${this.pagesFound}/${this.pagesTotal}).`);
          if (this.pagesFound >= this.pagesTotal && !this.exitOpen) {
            this.exitOpen = true;
            this.emit('exit', {});
            this.announce('🚪 Somewhere downstairs, the front door clicks unlocked. Get out!');
          }
        } else {
          this.emit('taken', { id: item.id, kind: item.kind, by: playerId });
        }
        break;
      }
      case 'hide': {
        const h = H.HIDE[p.id];
        if (!alive || !h || pl.hide) return;
        if (!this.near(pl, h.enter.x, H.LEVEL_Y[h.l] + 1.1, h.enter.z, H.REACH + 0.8)) return;
        if ([...this.players.values()].some((o) => o.hide === h.id && o.status === 'alive')) { this.emit('hideFull', { id: h.id }, playerId); return; }
        const now = Date.now();
        pl.hide = h.id;
        // she saw you get in (or you were in her sight a moment ago)
        pl.hideKnown = this.granny.state !== 'bed' && now - (pl.seenAt || 0) < 1800;
        pl.p = [h.eye.x, H.LEVEL_Y[h.l], h.eye.z];
        pl.f &= ~1; // flashlight off in there
        this.emit('hidden', { id: playerId, hide: h.id });
        this.dirtyPlayers = true;
        break;
      }
      case 'unhide': {
        if (!alive || !pl.hide) return;
        const h = H.HIDE[pl.hide];
        pl.hide = null;
        pl.hideKnown = false;
        pl.p = [h.enter.x, H.LEVEL_Y[h.l], h.enter.z];
        this.emit('hidden', { id: playerId, hide: null, p: pl.p });
        this.dirtyPlayers = true;
        break;
      }
      case 'escape': {
        if (!alive || !this.exitOpen || !this.doors.front) return;
        if (pl.p[2] < H.EXIT_Z - 0.3 || Math.abs(pl.p[0] - 10) > 1.6 || pl.p[1] > 1) return;
        pl.status = 'escaped';
        pl.escapedAt = Date.now();
        const who = this.player(playerId);
        this.emit('escaped', { id: playerId });
        this.announce(`🏃 ${who ? who.name : 'Someone'} escaped Granny's house!`);
        this.checkEnd();
        break;
      }
      default:
        break;
    }
  }

  playerSnap() {
    const out = {};
    for (const [id, pl] of this.players) out[id] = { s: pl.status, p: pl.p, r: pl.r, f: pl.f, h: pl.hide || null };
    return out;
  }

  checkEnd() {
    if (this.finished || this.ending) return;
    const inside = [...this.players.values()].some((pl) => pl.status === 'alive');
    if (!inside) {
      // give the last jump scare (or the walk out into the rain) a moment before the results
      this.ending = true;
      this.setTimer('end', 3200, () => this.end(this.escapedCount() ? 'escaped' : 'caught'));
    }
  }

  escapedCount() {
    return [...this.players.values()].filter((pl) => pl.status === 'escaped').length;
  }

  dawn() {
    for (const pl of this.players.values()) if (pl.status === 'alive') pl.status = 'dawn';
    this.announce('🌅 Dawn. The house keeps its secrets.');
    this.end('dawn');
  }

  end(reason) {
    if (this.finished) return;
    const now = Date.now();
    const rows = [...this.players.entries()].filter(([id]) => this.player(id));
    const escaped = rows.filter(([, pl]) => pl.status === 'escaped').sort((a, b) => b[1].pages - a[1].pages || a[1].escapedAt - b[1].escapedAt);
    const others = rows.filter(([, pl]) => pl.status !== 'escaped').sort((a, b) => (b[1].caughtAt || now) - (a[1].caughtAt || now) || b[1].pages - a[1].pages);
    const nightFrac = (t) => (t - this.startedAt) / this.nightMs;
    const ranking = [...escaped, ...others].map(([id, pl], i) => ({
      playerId: id,
      place: i + 1,
      detail: pl.status === 'escaped' ? `🏃 Escaped · ${pl.pages} page${pl.pages === 1 ? '' : 's'}`
        : pl.status === 'caught' ? `💀 Caught at ${clockText(nightFrac(pl.caughtAt))} · ${pl.pages} page${pl.pages === 1 ? '' : 's'}`
          : `🌅 Still inside at dawn · ${pl.pages} page${pl.pages === 1 ? '' : 's'}`,
    }));
    const highlights = [];
    const mostPages = rows.slice().sort((a, b) => b[1].pages - a[1].pages)[0];
    if (mostPages && mostPages[1].pages > 0) highlights.push({ icon: '📄', label: 'Most pages found', value: `${mostPages[1].pages}`, playerId: mostPages[0] });
    const stare = rows.slice().sort((a, b) => b[1].stare - a[1].stare)[0];
    if (stare && stare[1].stare >= 1) highlights.push({ icon: '👁️', label: 'Longest stare-down', value: `${stare[1].stare.toFixed(1)} s`, playerId: stare[0] });
    if (escaped.length) highlights.push({ icon: '🚪', label: 'First one out', value: clockText(nightFrac(Math.min(...escaped.map(([, pl]) => pl.escapedAt)))), playerId: escaped.slice().sort((a, b) => a[1].escapedAt - b[1].escapedAt)[0][0] });
    const title = reason === 'escaped'
      ? (escaped.length === rows.length ? 'Everyone got out' : 'Some of you got out')
      : reason === 'dawn' ? 'Dawn broke. Nobody got out' : 'Granny got everyone';
    const playerStats = {};
    for (const [id, pl] of rows) playerStats[id] = { escapes: pl.status === 'escaped' ? 1 : 0, pages: pl.pages, stare: Math.round(pl.stare * 10) / 10 };
    this.finish({
      winnerIds: escaped.map(([id]) => id),
      ranking,
      playerStats,
      summary: { title, subtitle: `${this.pagesFound}/${this.pagesTotal} pages found · ${clockText(nightFrac(Math.min(now, this.endsAt)))}`, highlights },
      showForMs: 12_000,
    });
  }

  // ---------------------------------------------------------------- players
  onPlayerDisconnect(player) {
    const pl = this.players.get(player.id);
    if (pl) pl.connected = false;
  }

  onPlayerReconnect(player) {
    const pl = this.players.get(player.id);
    if (pl) pl.connected = true;
  }

  onPlayerLeave(player) {
    const pl = this.players.get(player.id);
    if (pl && pl.status === 'alive') pl.status = 'gone';
    this.emit('left', { id: player.id });
    this.dirtyPlayers = true;
    this.checkEnd();
  }

  getState(viewerId) {
    const me = this.players.get(viewerId);
    return {
      isParticipant: this.isParticipant(viewerId),
      startedAt: this.startedAt,
      endsAt: this.endsAt,
      nightMs: this.nightMs,
      pagesFound: this.pagesFound,
      pagesTotal: this.pagesTotal,
      exitOpen: this.exitOpen,
      items: [...this.items.values()].map((i) => ({ id: i.id, kind: i.kind, l: i.spawn.l, x: i.spawn.x, y: i.spawn.y, z: i.spawn.z, rot: i.rot })),
      doors: this.doors,
      lights: this.lights,
      power: this.power,
      granny: this.grannySnap(),
      players: this.playerSnap(),
      me: me ? { status: me.status, p: me.p, r: me.r, pages: me.pages, hide: me.hide || null } : null,
      battery: this.settings.battery === 'infinite' ? 'infinite' : 'realistic',
      jumpscares: this.settings.jumpscares === 'mild' ? 'mild' : 'full',
      difficulty: this.settings.difficulty || 'normal',
    };
  }

  // ------------------------------------------------------------------ staff
  staffSummary() {
    const v = this.granny;
    const count = (s) => [...this.players.values()].filter((pl) => pl.status === s).length;
    const left = Math.max(0, this.endsAt - Date.now());
    return [
      `Pages ${this.pagesFound}/${this.pagesTotal}`,
      `Granny: ${v.state}${v.frozen ? ' (being watched)' : ''}${this.staffFrozen ? ' 🧊' : ''}${this.speedMul !== 1 ? ` ×${this.speedMul}` : ''}`,
      `${count('alive')} inside · ${count('caught')} caught · ${count('escaped')} out`,
      `Dawn in ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`,
      this.power ? '💡 Power on' : '🔌 Power out',
    ];
  }

  onStaffAction(staff, actionId, params = {}) {
    const now = Date.now();
    const v = this.granny;
    const pid = params.playerId;
    const pl = pid && this.players.get(pid);
    const who = pid && this.player(pid);
    switch (actionId) {
      case 'hunt': {
        if (!pl || pl.status !== 'alive') return { ok: false, message: 'Pick someone who is still inside.' };
        // Appear a couple of metres behind them, somewhere they can't see.
        const back = [Math.sin(pl.r[0]), Math.cos(pl.r[0])];
        const l = H.levelOf(pl.p[1] + 0.2);
        for (const dist of [2.4, 3.2, 1.8, 4]) {
          const spot = H.snapToNav(NAV, l, pl.p[0] + back[0] * dist, pl.p[2] + back[1] * dist);
          if (!spot) continue;
          const [sl, c, r] = spot;
          Object.assign(v, { l: sl, x: (c + 0.5) * NAV.cell, z: (r + 0.5) * NAV.cell, pose: 'stand', state: 'hunt', target: pid, targetAt: now, path: null });
          v.y = H.onStairs(v.x, v.z) ? H.stairHeight(v.z) : H.LEVEL_Y[sl];
          v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
          break;
        }
        this.markTampered();
        return { ok: true, message: `👁️ Granny is right behind ${who ? who.name : 'them'}` };
      }
      case 'scare':
        if (!who) return { ok: false, message: 'Pick a player.' };
        this.emit('scare', {}, pid);
        return { ok: true, message: `😱 Scared ${who.name}` };
      case 'outage':
        this.outage.staff = this.power; // holding the power off until staff restore it
        this.setPower(!this.power);
        if (this.power) this.outage.next = now + rand(100, 210) * 1000;
        return { ok: true, message: this.power ? '💡 Power restored' : '🔌 Power cut' };
      case 'lightning':
        this.lightning.next = 0;
        return { ok: true, message: '⚡ Lightning' };
      case 'freeze':
        this.staffFrozen = !this.staffFrozen;
        this.markTampered();
        return { ok: true, message: this.staffFrozen ? '🧊 Granny frozen' : 'Granny can move again' };
      case 'wake':
        this.wakeAt = now;
        return { ok: true, message: '🛏️ Granny is getting up' };
      case 'speed': {
        const m = Number(params.multiplier);
        if (!Number.isFinite(m) || m < 0) return { ok: false, message: 'Enter a number (0 or more).' };
        this.speedMul = m;
        this.markTampered();
        return { ok: true, message: `💨 Granny speed ×${m}` };
      }
      case 'unlock':
        if (!this.exitOpen) {
          this.exitOpen = true;
          this.emit('exit', {});
          this.announce('🚪 The front door clicks unlocked.');
        }
        this.markTampered();
        return { ok: true, message: '🚪 Front door unlocked' };
      case 'revive': {
        if (!pl || pl.status !== 'caught') return { ok: false, message: 'Pick someone Granny caught.' };
        pl.status = 'alive';
        const st = H.STARTS[0];
        pl.p = [st.x, 0, st.z];
        this.emit('revived', { id: pid, p: pl.p });
        this.markTampered();
        this.dirtyPlayers = true;
        return { ok: true, message: `❤️ ${who ? who.name : 'They'} are back in the front hall` };
      }
      case 'addTime': {
        const m = Number(params.minutes);
        if (!Number.isFinite(m)) return { ok: false, message: 'Enter a number of minutes.' };
        this.endsAt = Math.max(now + 5000, this.endsAt + m * 60_000);
        this.nightMs = this.endsAt - this.startedAt;
        this.emit('clock', { endsAt: this.endsAt, nightMs: this.nightMs });
        this.markTampered();
        return { ok: true, message: `⏰ Dawn in ${Math.round((this.endsAt - now) / 60000)} min` };
      }
      default:
        return { ok: false, message: 'Unknown action.' };
    }
  }

  // --------------------------------------------------------------- commands
  static onCommand(name, args, ctx) {
    const game = ctx.game instanceof Granny ? ctx.game : null;
    if (!game) return ctx.reply('Start a round of Granny first.');
    if (name === 'pages') {
      return ctx.reply(`📄 ${game.pagesFound}/${game.pagesTotal} pages found${game.exitOpen ? ' — the front door is open!' : ''}`);
    }
    return ctx.reply('Unknown command.');
  }
}

module.exports = Granny;
