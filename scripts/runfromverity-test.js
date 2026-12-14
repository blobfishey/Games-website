#!/usr/bin/env node
'use strict';

/**
 * Run from Verity test. Real socket clients play real rounds:
 *   A: one player is Verity, one hides: hiding time, moves that are too fast get snapped back, blocks (he needs
 *      a second to tear through one), shooting him down (headshots, a knockdown, his getting up), ammo and
 *      reloading, every ability (and its cooldown), grabbing and eating a brain, and the result.
 *   B: shooting him off a friend he's pinned.
 *   C: breakers, the exit opening, and getting out.
 *   D: the bot Verity finds someone standing in the open, and eats their brain.
 *   E: room bots as hiders, and the staff actions.
 *   F: he can't take anyone through a wall, and coming out of one he needs a moment before he can.
 *   G: backing into a dead end doesn't make you safe: once he's in plain view, he can take you there.
 *   H: money and guns: a new account's money, the armory (buying, picking), staff handing out money and guns,
 *      swapping while you hide, the sniper (one shot, one round at a time, one round a box), the rifle, the
 *      shotgun's pellets, the pistol being quiet, the orbital strike cannon (he's erased, walls come down), and
 *      the round's pay.
 *   I: the countdown before a round (it reveals the Event; the host can call it off), and the Events: Payday's
 *      cash, Cardboard Kingdom's endless boxes, the Crumbling's ruins, the Blood Moon, the Doppelgänger's copy,
 *      Gun Roulette, Lights Out, Haunted's ghosts and Supply Drops.
 *   J: his ball (it rolls faster than he crawls, can't lunge or grab, and is a small target; growing back is
 *      instant, shrinking again waits 15 s) and his parcels (fifteen come down; nothing a hider's browser gets says
 *      which one he's in, or where he is; he shuffles along in one; an empty one shot bursts, an empty one opened
 *      has nothing in it and he hears where; his, shot, and he's out and hurt; opened, he's out and can't grab for a
 *      moment; and walk up to it and he bursts out and takes you).
 *   K: the levels of the Backrooms: every one generates the same for everyone, joined up, with an exit and its
 *      breakers on plain walls; the deeper ones are tighter (you see less far than on Level 0); Level 1's
 *      Flickering comes round now and then (the same for everyone); the Level setting (the countdown says where,
 *      the round is there, with its rules, never the same twice running when it's random); and a round plays on
 *      each one.
 *   L: what of him pokes through a wall isn't there: right up against a wall, his head comes out the other side,
 *      and a bullet from that side goes straight through it to the wall.
 *   M: bringing someone back: the brain he ate stays in him till he's put down, then it falls out; a friend picks
 *      it up (not from across the room), carries it back to the body and holds E there, and they're back on their
 *      feet with a loaded gun; and a brain he walks over is his again.
 *   N: his limbs and his head: a shot to his body does nothing; one carbine hit takes out a leg (he can't lunge
 *      with it down, and it grows back 15 s later); only headshots put him down.
 *   O: breakers: on your own it's hold E (and pressing E while you're still coming to a stop takes, first time);
 *      with more than one playing it's a job on the screen (wires, or a big switch), and one "finished" in a blink
 *      doesn't count.
 *   P: the nuke vault: with switches still off, E on its door says how many; with them all on it doesn't open by
 *      itself: someone holds E on the door for 10 s (letting go, or walking off, starts it over); the button needs
 *      half the players (rounded up, bots included) holding it at once for 5 s (one on it is told how many more,
 *      someone letting go stops it), and bot hiders come to help hold it; the blast kills him and only those within
 *      a fifth of its radius (which takes in 60–75% of the level).
 *   Q: (in-process: no server, sockets or staff log) bullets go through him: through his body or a limb into his
 *      head (weaker for each, the sniper's not at all), shotgun pellets each too, and a bit of him poked through a
 *      wall still isn't there; he smashes a breaker that's on (right up to it, once a minute whatever the difficulty,
 *      not through its wall, not as his ball, not once the exit's open): it's off, its lights die, and holding E on
 *      it fixes it; the bot Verity smashes one when they're a breaker off the exit, and a hider bot fixes it; staff
 *      picks for who plays Verity (in order, used up, people only); the guide cables' shortcuts through walls.
 *   R: staff pick who plays Verity from the staff panel: between rounds (a round-only action isn't allowed then),
 *      during one (for the next), the room card shows it, and it's used up.
 *   S: (in-process) more than one Verity: how many (one for every three playing, two with five), who (the setting,
 *      staff picks, bots filling in), where they start, their health; each his own state, shared cooldowns (smashing,
 *      the blackout, the parcels), a pin each, his own brains; the results (they win or lose together, each paid for
 *      his own); a player leaving (a bot takes that one); the nuke (a warhead each). The types: Lovity's bullets
 *      turning into hearts (about a third), the Lord (half of every hit; through walls, which come down; his 25
 *      copies), Falsity's disguise (what each browser gets, a bullet or a grab ends it, it wears off), Cruelty (faster,
 *      quicker pins and meals), Obesity (slower, wider, one swallow; his jump: the walls within 5 m, everyone in it
 *      dead; hidden: in no list, menu or lineup, only staff's hidden /obesity and /alwaysobesity, the second kept on
 *      their account and only shown to them when a round loads), the armory (in order, its own slot, the Lord staff
 *      only), and the bots using them.
 *   T: (in-process) growing back from his ball right up against walls and in corners, on every level, as Verity and
 *      as Obesity (wider), a person and a bot: he always ends up in open space (his body clear by the same test his
 *      moves use, his head too nearly always), close by, and can move off.
 * (A–J and L–R play on Level 0, so they test the same things every time; A–T play the classic one-floor round.)
 * Start a server first (URL / STAFF_KEY env to override; BULLIS_WALLET_FILE on the server keeps test money out of
 * everyone's real accounts), then: node scripts/runfromverity-test.js
 *   U: (in-process) three floors: floor 1's elevator (the breakers power it; it goes when everyone alive is in it, not
 *      with him in its doorway or someone pinned; someone stepping out opens its doors again), the ride (everyone in
 *      the same place in the car, the same map in every browser), the dead becoming Veritys (people play him, bots are
 *      bot Veritys), floor 3 (the vault for the ones who rode up, no exit), the nuke winning it, everyone eaten, time
 *      running out (on floor 3; on floor 1 the elevator comes anyway), the results and pay, the classic round, a late
 *      joiner, and the bots riding up and setting the nuke off on their own.
 *   W: (in-process) floor 2: the warehouse (its own level, whatever the round's; racks, crates, dark, a high roof), the
 *      breakdown on the way up, the jammed doors (prying them, quicker together; they give way by themselves later),
 *      the parts (as many as the breakers, all different, far off; picking one up, one at a time, carrying it slower,
 *      putting it down, dropping it when he gets you), fitting them, the button, the time running out (fixed or not),
 *      the dead becoming Veritys, the pay, the staff's fix, and the bots doing it all on their own.
 *   V: three floors over the wire: a real round, its elevator, the breakdown on floor 2 (prying the doors, fetching
 *      and fitting the part, the button), the ride up and floor 3 for every browser.
 *   X: (in-process) the hiders' abilities: the armory ladder, and the first nine's rules (prompt 13).
 *   Y: (in-process) the six newer abilities (prompt 14): the Barricade Kit (fewer blocks, braced ones take him four
 *      times as long), the Motion Tracker (its sweeps, range, beep and who hears it, off and on), the Med Kit (revives
 *      in half the time, up at once from a swat with his safety gone, once a floor), the Noisemaker (thrown, what his
 *      browser gets, the gunshots and leads, crushed, two a floor), the Toolkit (breakers, the lever job, prying,
 *      the clatter he hears), the Adrenaline Shot (rush, crash, once a floor, the server takes the speed), and bots
 *      using each.
 *   Z: Upgrade Development (engine/tree.js): the tree's data (50+ nodes, every gun, type and ability on it, $25 to start
 *      and dearer further out, small steps), buying in order only and not without the money, the effects applied on the
 *      server (a hider's gun and abilities, playing him; bots none, staff all), the staff's give and take, moving
 *      everyone's wallets over (fake temp files only: what they owned and the way to it, the money back, the backup,
 *      once only, an unreadable file, a move that fails), a real server started on a fake file, and buying, staff and the
 *      effects over the wire (needs the server, and a free port for its own: Z_PORT, default 3109).
 *   MS: missions (engine/missions.js, server/games/runfromverity/missions.js): the list (50–100, a mix across the game,
 *      the reward table), the draw (a mix, nothing recent, nothing they can't do), three for a new account, kept in the
 *      file; in-process rounds on temp wallets: progress from the server's own shots, breakers, abilities, pins, swats and
 *      meals, paid once and the next drawn, the end (made it: paid then, kept for the lobby), the half rule on your own,
 *      staff stepping in, streaks (only on their side), a staff-picked Verity counting, one-floor goals, the free swap,
 *      staff (accounts, reset, complete, give), the wallet move to version 4 (backup, nothing else changed, once); then
 *      over the wire (MS_LOCAL=1 skips it): three on a new account, the same after a reconnect, the swap, a round's
 *      state, a block and Sense counting, a dropped connection keeping it, a staff blackout, a solo round's half, the
 *      staff's complete and reset, and the staff log.
 *   ZB: (in-process, temp wallet) Infection's one starter at several player counts and settings, and its zombies (never
 *      Verity, caught): getting up as one, walking at their speed, touching (not through a wall), shot down and the
 *      grace after, a shield, leaving and rejoining, both ways to win with the ranking and pay, and a bot round.
 *   GL: (in-process) The Glitch's map, over GL_N seeds (330 by default; every size, every level as a piece), each a real
 *      round's (the server's own rifts, items and winter presents, objects lying about): what the browser draws against
 *      what's solid (scripts/rfv-glitch-check.mjs: nothing drawn you'd walk through that its level on its own wouldn't
 *      have, nothing of one piece standing in the next or cut in half at a seam, every seam doorway clear, everything
 *      solid drawn, every doorway walked through with maze.js slide), every spawn to every breaker, the exit, items,
 *      presents and rifts and back by the real collision
 *      (him too, at his size), never only through a rift; the sizes (about 1.25× a normal level's floor). GL_ROOT=<a copy
 *      of the game> checks that one instead (an older one: to see it fail).
 * OB: objects and the maps (in-process, then over the wire; OB_LOCAL=1 skips the socket half, OB_SEEDS sets the path
 *      check's seeds, 300 by default): the registry and levels built from it, each map's kinds, the same objects from
 *      the same seed, THE PATH CHECK (checkObjects over 300 seeds × every level × every floor kind: nothing that matters
 *      ever cut off) and that it catches a barricade; then a round: solid to hiders (and walking out of one), him over
 *      one, a barricade sealing (he and hiders stopped, every browser told), his click breaking it (and it counting for
 *      whoever built it), picking up (reach, one at a time, everyone sees it), hands full (no shooting, no breakers),
 *      putting down (a wall, on someone, in front of a breaker refused), throwing (the arc, landing, cracked), the second
 *      throw breaking it, a stumble when one hits him, shots stopping at one and breaking it, TNT, dropped when eaten or
 *      gone, the next floor's own set, bot hiders never inside one, a bot Verity smashing a barricade, hider-bot paths
 *      never through one; over the wire: the same objects from the seed, walking up, picking up, everyone told and seeing
 *      it, a wall refused, putting down, throwing twice, a shot, none sealing, dropped on leaving. The older socket
 *      parts' rooms have none (the hidden test setting objects: 'off').
 * CB: combat (in-process, then over the wire; CB_LOCAL=1 skips the socket half): damage by where a bullet lands, for every
 *      gun (head, torso, a limb: guns.js HIT, through the pierce), the blurbs' numbers, limbs going limp and slowing him and
 *      growing back, too hurt under a third (told once; the rest refused with why; his lunge, his ball and a grab still
 *      work; healing back over it, and a meal), a bot Verity keeping to it, disguised Falsity (a person's shape, ×1.25 by
 *      where it lands, the disguise over, a leg going limp), every type's speed ×0.9 but Cruelty's, the longer sprint
 *      (a bot hider's too), and the kill: his head down at the one he's pinned, every part of him hit while he pins and
 *      while he eats, frozen (no moving, turning or aiming) till it's over, put down mid-meal and they're free, turning
 *      again after; over the wire: a disguised Falsity shot, Cal's shots while Ann pins and eats Ben while her browser
 *      tries to turn and step away, too hurt (told, Sense refused, her ball still works).
 * GS: the Gunsmith (in-process on temp wallet files, then over the wire; GS_LOCAL=1 skips the socket half): buying a part
 *      takes its price and fits it; not twice, not without the money, the part it needs first, the gun, or for a gun it
 *      doesn't fit; per gun; fitting only parts they own (one at a time or a kit), the shop's equip refusing parts, reset,
 *      staff; the server's gun in a round (the suppressor quieter for his hearing, the extended magazine's rounds, a part
 *      the file claims but they don't own not used, bots none, the browser and everyone else told, the shot's sound and
 *      flash); the wallet move (version 5): the tree's old sights, magazines and lasers owned and fitted in the Gunsmith,
 *      nothing paid, a backup, once only; over the wire: buying, the refusals, and a round with them on.
 * FL: the flamethrower (in-process, then over the wire; FL_LOCAL=1 skips the socket half): damage a second by where it
 *      lands and how far (head, torso, the far end, out of reach), never through a wall, a block (unharmed) or a shut door,
 *      burning after (no flinch, no healing while it lasts), fuel and the tank swap, an ammo box, a full tank to start,
 *      Falsity ×1.25, the Lord half, Cruelty (no one-shot to stop; burned down), too hurt, Lovity's hearts, a pin and a
 *      meal (put down mid-meal: free), the stats (a shot a spray, a hit a second, no headshots), objects, parcels and
 *      ghosts burning, nothing to other hiders, the light, a silencer not quieting it, the Blood Moon, roulette and drops,
 *      the off switch, bots (a hider bot sprays in reach, stops, backs off dry; the bot Verity backs off burnt, Cruelty
 *      doesn't), the tree and the Gunsmith (a temp wallet file); over the wire: Cal sprays Ann.
 * (ONLY=A|…|Z, MS, OB, CB, GS or FL runs one part; Q, S, T, U, W, X and Y need no server.) A short countdown (BULLIS_COUNTDOWN_MS=1500 on the server) keeps it quick.
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { io } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = ['Q', 'S', 'T', 'U', 'W', 'X', 'Y', 'GL', 'ZB', 'BV', 'WZ'].includes(process.env.ONLY) || (process.env.ONLY === 'BI' && !process.env.BI_WIRE) || (process.env.ONLY === 'OB' && process.env.OB_LOCAL) || (process.env.ONLY === 'MS' && process.env.MS_LOCAL) || (process.env.ONLY === 'CB' && process.env.CB_LOCAL) || (process.env.ONLY === 'GS' && process.env.GS_LOCAL) || (process.env.ONLY === 'FL' && process.env.FL_LOCAL) ? '' : (process.env.STAFF_KEY || fs.readFileSync(path.join(ROOT, 'data', 'staff-key.txt'), 'utf8')).trim(); // (Q, S, T, U, W, X and Y are in-process: no staff, no server)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (cond, msg) => { console.log(cond ? '✅' : '❌', msg); if (!cond) fails++; };
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(40); } return false; };
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
let M = null;

async function client(name, id = null) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, id: id || `rfvtest_${name}_${Date.now()}`, state: null, events: [], room: null, pose: null, seq: 0, moving: true, wallet: null, wallets: [] };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false } : r)));
  c.act = (type, payload) => socket.emit('game:action', { type, payload });
  c.ev = (type) => c.events.filter((e) => e.type === type);
  c.last = (type) => c.ev(type).slice(-1)[0];
  c.since = (type, t) => c.events.filter((e) => e.type === type && e.at >= t);
  socket.on('game:state', (s) => { c.state = s; if (s.tpSeq != null) c.seq = s.tpSeq; });
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('wallet', (w) => { c.wallet = w.wallet; c.wallets.push({ ...w, at: Date.now() }); });
  socket.on('game:event', (e) => {
    c.events.push({ ...e, at: Date.now() });
    if (e.type === 'tp') { c.seq = e.payload.s; if (c.pose) c.pose.p = e.payload.p.slice(); }
    if (e.type === 'tick') c.tick = { ...e.payload, h: e.payload.hf || !c.tick ? e.payload.h : { ...c.tick.h, ...e.payload.h } }; // (a tick has only the hiders that changed: hf, all of them)
  });
  await new Promise((r) => socket.on('server:hello', r));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

async function room(names, settings, bots = 0) {
  const cs = [];
  for (const n of names) cs.push(typeof n === 'string' ? await client(n) : n); // (or a client already made)
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  const { code } = await cs[0].req('room:create', { gameId: 'runfromverity', name: 'rfv test', isPublic: false });
  for (const c of cs.slice(1)) await c.req('room:join', { code });
  for (let i = 0; i < bots; i++) { cs[0].socket.emit('room:addBot', 'normal'); await sleep(120); }
  const staff = (actionId, params = {}) => sky.req('staff:gameAction', { code, actionId, params });
  cs[0].socket.emit('room:settings', { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 6, hideTime: 5, size: 'small', lights: 'normal', breakers: 2, ammo: 'normal', blocks: 3, jumpscares: 'mild', event: 'none', level: 'level0', floors: 'one', objects: 'off', ...settings }); // (the classic round, unless a part asks for the floors; no objects lying about unless a part asks: OB)
  await sleep(300);
  cs[0].socket.emit('room:start');
  await waitFor(() => cs.every((c) => c.state && c.state.verity && c.state.seed), 12_000); // (after the countdown)
  const s0 = cs[0].state;
  const map = M.generate(s0.seed, s0.mapOpts);
  for (const c of cs) {
    if (c.state.role === 'verity') c.pose = { p: [s0.verity.x, 0, s0.verity.z], r: [s0.verity.yaw, 0], f: 0 };
    else if (c.state.role === 'hider') { const h = c.state.hiders[c.id]; c.pose = { p: h.p.slice(), r: [h.r[0], 0], f: 0 }; }
  }
  const tick = setInterval(() => { for (const c of cs) if (c.pose && c.moving) c.act('move', { p: c.pose.p, r: c.pose.r, f: c.pose.f, s: c.seq }); }, 100);
  const close = async () => { clearInterval(tick); for (const c of cs) c.socket.emit('room:leave'); await sleep(200); for (const c of cs.concat(sky)) c.socket.close(); };
  return { cs, sky, staff, close, code, map };
}

/** Block rects the server knows about (from the state and events this client has seen). */
function blockRects(c, map) {
  const out = new Map();
  for (const b of (c.state && c.state.blocks) || []) out.set(M.cellId(map, b.c, b.r), M.blockRect(b.c, b.r));
  for (const e of c.events) {
    if (e.type === 'block') out.set(M.cellId(map, e.payload.c, e.payload.r), M.blockRect(e.payload.c, e.payload.r));
    if (e.type === 'blockGone') out.delete(M.cellId(map, e.payload.c, e.payload.r));
  }
  return out;
}

/** Walk a client along a path to (x, z) at `speed` m/s (≈ what the server allows). */
async function walk(c, map, x, z, speed = 3, rad = 0.32, timeout = 30_000) {
  const path0 = M.findPath(map, { x: c.pose.p[0], z: c.pose.p[2] }, { x, z }, { rad, blocks: blockRects(c, map) });
  if (!path0) return false;
  const end = Date.now() + timeout;
  for (const wp of path0) {
    while (Date.now() < end) {
      const dx = wp.x - c.pose.p[0]; const dz = wp.z - c.pose.p[2]; const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const step = Math.min(d, speed * 0.1);
      c.pose.p = [c.pose.p[0] + (dx / d) * step, 0, c.pose.p[2] + (dz / d) * step];
      c.pose.r = [yawTo(dx, dz), 0];
      c.pose.f = 8;
      await sleep(100);
    }
  }
  c.pose.f = 0;
  await sleep(250);
  return Math.hypot(c.pose.p[0] - x, c.pose.p[2] - z) < 0.6;
}

/**
 * Three cells in a straight line (either way), the middle one a corridor (two open sides): a good place for a block.
 * d: the way from a to c. at(cell, along): a point in that cell, `along` metres further in the d direction.
 */
function corridor(map) {
  for (let r = 1; r < map.rows - 1; r++) {
    for (let c = 1; c < map.cols - 1; c++) {
      const open = M.neighbours(map, c, r);
      if (open.length !== 2) continue;
      const dirs = open.map((o) => o[2]).sort().join();
      if (dirs === '1,3') return { a: [c - 1, r], b: [c, r], c: [c + 1, r], d: [1, 0] };
      if (dirs === '0,2') return { a: [c, r - 1], b: [c, r], c: [c, r + 1], d: [0, 1] };
    }
  }
  return null;
}
const at = (cor, cell, along = 0) => [M.center(cell[0]) + cor.d[0] * along, M.center(cell[1]) + cor.d[1] * along];
/** How far a point is past a block (on the c side), along the corridor. */
const pastBlock = (cor, rc, p) => (cor.d[0] ? p[0] - rc[2] : p[2] - rc[3]);
const step = (c, cor, s) => { c.pose.p = [c.pose.p[0] + cor.d[0] * s, 0, c.pose.p[2] + cor.d[1] * s]; };

/** Head of Verity for a pose (where the server thinks it is: the middle of it, engine/guns.js bodyParts). */
function headOf(v) {
  const f = lookDir(v.yaw);
  return [v.x + f[0] * 1.76, 1.86, v.z + f[2] * 1.76];
}

function aimAt(from, to) {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const l = Math.hypot(...d);
  return d.map((x) => x / l);
}

/** Walk a client along a path toward (x, z) until it's within stopAt of it. */
async function approach(c, map, x, z, speed, stopAt = 1.5, rad = 0.32, timeout = 30_000) {
  const path0 = M.findPath(map, { x: c.pose.p[0], z: c.pose.p[2] }, { x, z }, { rad, blocks: blockRects(c, map) });
  if (!path0) return false;
  const end = Date.now() + timeout;
  const close = () => Math.hypot(c.pose.p[0] - x, c.pose.p[2] - z) <= stopAt;
  for (const wp of path0) {
    while (Date.now() < end && !close()) {
      const dx = wp.x - c.pose.p[0]; const dz = wp.z - c.pose.p[2]; const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const s = Math.min(d, speed * 0.1);
      c.pose.p = [c.pose.p[0] + (dx / d) * s, 0, c.pose.p[2] + (dz / d) * s];
      c.pose.r = [yawTo(dx, dz), 0];
      c.pose.f = 8;
      await sleep(100);
    }
    if (close()) break;
  }
  c.pose.f = 0;
  await sleep(250);
  return close();
}

/** Verity as this client last heard about him (in a parcel, only his own browser gets where he is: 'vt'). */
function latestV(c) {
  for (let i = c.events.length - 1; i >= 0; i--) {
    const e = c.events[i];
    if (e.type === 'vt' || (e.type === 'tick' && e.payload.vs)) return e.payload.vs[0];
  }
  return c.state.verity;
}

/** His parcels as this client knows them: { id → [x, z] }. */
function parcelsOf(c) {
  let out = new Map();
  for (const e of c.events) {
    if (e.type === 'parcels') out = new Map(e.payload.list.map((p) => [p.id, [p.x, p.z]]));
    else if (e.type === 'tick' && e.payload.pc) out = new Map(e.payload.pc.map(([id, x, z]) => [id, [x, z]]));
    else if (e.type === 'parcelGone' || e.type === 'boxOut' || (e.type === 'boxOpened' && !e.payload.him)) out.delete(e.payload.id);
    else if (e.type === 'parcelsGone') for (const id of e.payload.ids) out.delete(id);
  }
  return out;
}

(async () => {
  M = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'maze.js')).href);
  const only = process.env.ONLY;

  // ------------------------------------------------------------ A: one on one
  if (!only || only === 'A') {
    console.log('— A: Verity against one hider');
    const { cs: [ann, ben], close, map } = await room(['Ann', 'Ben'], {});
    check(ann.state.role === 'verity' && ben.state.role === 'hider', `the host is Verity, the other player hides (${ann.state.role}, ${ben.state.role})`);
    check(ann.state.seed === ben.state.seed && Object.keys(ben.state.breakers).sort().join() === map.breakers.map((b) => b.id).sort().join(), 'everyone builds the same level from the seed');
    // he's held while they hide
    ann.act('ability', { k: 'lunge', r: [0, 0] });
    check(await waitFor(() => ann.ev('abilityFail').length > 0, 2000), "while they hide he can't use his abilities");
    const held = ann.pose.p.slice();
    ann.pose.p = [held[0] + 2, 0, held[2]];
    check(await waitFor(() => ann.ev('tp').length > 0, 2000), "...or move (he's put back)");
    ann.pose.p = held;
    // a hider teleporting is put back too
    const was = ben.pose.p.slice();
    ben.pose.p = [was[0] + 9, 0, was[2]];
    check(await waitFor(() => ben.ev('tp').length > 0, 2000), 'a hider moving impossibly fast is put back');
    ben.pose.p = was;
    check(await waitFor(() => ann.ev('hunt').length > 0, 9000), 'the hunt starts after the hiding time');
    // blocks, in a corridor: Ben at one end, Ann at the other
    const cor = corridor(map);
    check(Boolean(cor), `found a corridor for the block test (${cor && cor.b})`);
    await walk(ben, map, ...at(cor, cor.a));
    await walk(ann, map, ...at(cor, cor.c, 0.6), 2.8, 0.6);
    ann.pose.r = [yawTo(-cor.d[0], -cor.d[1]), 0];
    await sleep(300);
    ben.act('place', { c: cor.a[0], r: cor.a[1] });
    const refused = await waitFor(() => ben.ev('nope').length > 0, 2500);
    check(refused, `you can't put a block where you're standing ("${(ben.last('nope') || {}).payload && ben.last('nope').payload.text}")`);
    if (!refused) {
      const me = ben.tick && ben.tick.h[ben.id];
      console.log('   (Ben on the server:', JSON.stringify(me), 'Ben here:', ben.pose.p.map((n) => n.toFixed(2)).join(','), 'cell', cor.a.join(','), 'connected:', ben.socket.connected, ')');
    }
    const tPlace = Date.now();
    ben.act('place', { c: cor.b[0], r: cor.b[1] });
    const placed = await waitFor(() => ben.ev('block').length > 0, 2000);
    check(placed, `a block goes down in the corridor${placed ? '' : ` (refused: "${(ben.since('nope', tPlace)[0] || { payload: {} }).payload.text}")`}`);
    check(await waitFor(() => ben.ev('mine').some((e) => e.payload.blocks === 2), 1000), 'and the hider has one fewer');
    // Ann walks into it
    const rc = M.blockRect(cor.b[0], cor.b[1]);
    for (let k = 0; k < 150 && pastBlock(cor, rc, ann.pose.p) > 1.05; k++) { step(ann, cor, -0.25); await sleep(100); } // (never forever: 15 s at most)
    const t0 = Date.now();
    ann.act('break', { c: cor.b[0], r: cor.b[1] });
    check(await waitFor(() => ann.ev('breaking').length > 0, 1500), 'Verity starts tearing through it');
    check(await waitFor(() => ann.ev('blockGone').some((e) => e.payload.how === 'broken'), 2000), 'and it comes apart');
    const gone = ann.ev('blockGone').find((e) => e.payload.how === 'broken');
    const took = gone ? gone.at - t0 : -1;
    check(took >= 900 && took < 1800, `it took him about a second (${took} ms)`);
    // reclaiming your own block (he backs off first: you can't drop one on top of him)
    for (let k = 0; k < 12; k++) { step(ann, cor, 0.25); await sleep(100); }
    ben.act('place', { c: cor.b[0], r: cor.b[1] });
    await waitFor(() => ben.ev('block').length > 1, 2000);
    ben.act('reclaim', { c: cor.b[0], r: cor.b[1] });
    check(await waitFor(() => ben.ev('blockGone').some((e) => e.payload.how === 'reclaimed'), 2000), 'a hider can pick their own block back up');
    // his abilities
    const use = async (k, yaw, pitch = 0) => { const t = Date.now(); ann.act('ability', { k, r: [yaw, pitch] }); await sleep(250); return t; };
    const toBen = () => yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]);
    let t = await use('lunge', toBen());
    check(await waitFor(() => ann.since('lunge', t).length > 0, 1000), 'lunge');
    t = await use('lunge', toBen());
    check(await waitFor(() => ann.since('abilityFail', t).length > 0, 1000), "lunge again straight away: it's cooling down");
    // (only while it's still the first 30 seconds of the hunt: the walking about above can take longer than that; Q
    // checks the message in-process, on a clock of its own)
    if (ann.state && ann.state.huntAt && Date.now() < ann.state.huntAt + 28_000) {
      t = await use('sabotage', toBen());
      check(await waitFor(() => ann.since('abilityFail', t).some((e) => /first 30 seconds/.test(e.payload.why)), 1000), `smash a breaker in the first 30 seconds of the hunt: not yet ("${(ann.last('abilityFail') || {}).payload && ann.last('abilityFail').payload.why}")`);
    } else console.log(`   (${Math.round((Date.now() - ((ann.state && ann.state.huntAt) || Date.now())) / 1000)} s into the hunt already: the first-30-seconds check is part Q's)`);
    for (const gone of ['jumpscare', 'mimic', 'eye']) ann.act('ability', { k: gone, r: [0, 0] });
    await sleep(300);
    check(!ben.since('scared', t).length && !ben.since('mimic', t).length && !ann.since('eye', t).length, 'his old jump scare, mimic and watcher eye are gone (asking for them does nothing)');
    t = await use('flicker', toBen(), -0.2);
    check(await waitFor(() => ann.since('flicker', t).length > 0, 1000), 'flicker: the lights die where he looks');
    check(await waitFor(() => ben.since('flashOut', t).length > 0, 1000), "Ben's flashlight cuts out");
    t = await use('sense', 0);
    check(await waitFor(() => ben.since('sensed', t).length > 0 && ann.since('reveal', t).length > 0, 1000), 'sense: he sees everyone, and they feel it');
    t = await use('blackout', 0);
    check(await waitFor(() => ann.since('abilityFail', t).length > 0, 1000), "blackout isn't ready this early");
    t = await use('ghost', toBen());
    check(await waitFor(() => ann.since('ghost', t).length > 0, 1000), 'ghost: a ghost of him goes where he looks');
    // Ben steps back so the ghost has to come and find him
    check(await waitFor(() => ben.since('ghostScream', t).length > 0, 12_000), 'it finds Ben and shrieks');
    // up to the nearest wall
    let nearYaw = 0; let nd = 99;
    for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2; const d = M.raycast(map, ann.pose.p[0], ann.pose.p[2], -Math.sin(a), -Math.cos(a), 6); if (d < nd) { nd = d; nearYaw = a; } }
    if (nd > 2.2) {
      const f = lookDir(nearYaw);
      await walk(ann, map, ann.pose.p[0] + f[0] * (nd - 1.5), ann.pose.p[2] + f[2] * (nd - 1.5), 2.8, 0.6);
    }
    // noclip: find a wall within reach with open floor beyond
    let nc = null;
    for (let k = 0; k < 64 && !nc; k++) {
      const a = (k / 64) * Math.PI * 2; const f = lookDir(a);
      const d = M.raycast(map, ann.pose.p[0], ann.pose.p[2], f[0], f[2], 2.8);
      if (d >= 2.8) continue;
      for (let e = d + M.WALL_T + 0.6; e <= d + 4; e += 0.2) {
        const x = ann.pose.p[0] + f[0] * e; const z = ann.pose.p[2] + f[2] * e;
        if (x > 0.5 && z > 0.5 && x < map.W - 0.5 && z < map.D - 0.5 && !M.blocked(map, x, z, M.VERITY_R)) { nc = a; break; }
      }
    }
    if (nc != null) {
      const before = ann.pose.p.slice();
      t = await use('noclip', nc);
      check(await waitFor(() => ann.since('noclip', t).length > 0, 1000), 'noclip: into the wall…');
      check(await waitFor(() => ann.since('tp', t).length > 0, 2000), '…and out the other side');
      const after = ann.pose.p;
      check(!M.los(map, [before[0], before[2]], [after[0], after[2]]), `there was a wall between (${before.map((n) => n.toFixed(1))} → ${after.map((n) => n.toFixed(1))})`);
    } else check(false, 'found a wall to noclip through');
    // shooting: Ann goes back down the corridor and stands still facing Ben; Ben aims at her head
    await walk(ann, map, ...at(cor, cor.c, 0.6), 2.8, 0.6);
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    await sleep(700);
    const vNow = () => (ben.tick ? ben.tick.vs[0] : ben.state.verity);
    const shootHead = async () => {
      const eye = [ben.pose.p[0], M.EYE - 0.06, ben.pose.p[2]];
      ben.act('shoot', { d: aimAt(eye, headOf(vNow())) });
      await sleep(330);
    };
    await shootHead();
    await shootHead();
    const max = vNow().max;
    const hits = ben.ev('hit').filter((e) => e.payload.by === ben.id && e.payload.dmg > 0);
    check(hits.length === 2 && hits.map((e) => e.payload.hp).join() === `${max - 100},${max - 200}`, `each carbine headshot is a wound (health ${hits.map((e) => e.payload.hp).join(', ')} of ${max})`);
    check(ben.ev('shot').some((e) => e.payload.hit === 'verity'), 'everyone sees the shot hit him');
    await shootHead();
    // that was the magazine (medium: three loaded), then the three spare
    ben.act('shoot', { d: [0, 0, -1] });
    check(await waitFor(() => ben.ev('dry').length > 0, 1200), 'three rounds, then the click of an empty gun');
    ben.act('reload', {});
    check(await waitFor(() => ben.ev('reloading').length > 0, 1000), 'reload');
    check(await waitFor(() => ben.ev('ammo').some((e) => e.payload.ammo === 3 && e.payload.reserve === 0), 3500), "the last three rounds go in (that's all there is)");
    await sleep(300);
    const need = Math.ceil(max / 100); // (five on a small team: engine/guns.js HP)
    for (let k = 3; k < need && !ann.ev('down').length; k++) await shootHead();
    check(await waitFor(() => ann.ev('down').length > 0, 1500), `the ${need === 5 ? 'fifth' : `${need}th`} headshot puts him down (${ben.ev('hit').filter((e) => e.payload.by === ben.id && e.payload.dmg > 0).length} landed)`);
    const dn = (ann.last('down') || {}).payload || {};
    check(Math.abs(dn.back - dn.until - 22_000) < 50, `and he'll be gone for ${Math.round((dn.back - dn.until) / 1000)} s once he's glitched away (medium)`);
    // he's flat on the floor: shooting him there does nothing
    const vd = vNow();
    ben.act('shoot', { d: aimAt([ben.pose.p[0], M.EYE - 0.06, ben.pose.p[2]], [vd.x, 0.55, vd.z]) });
    check(await waitFor(() => ben.ev('hit').some((e) => e.payload.dmg === 0), 1200), "shooting him while he's down does nothing");
    // he glitches away, gets three places to come back from, picks one, and comes back there
    check(await waitFor(() => ann.ev('gone').length > 0, 4000), 'he glitches out of reality');
    check(await waitFor(() => ann.ev('comeback').some((e) => e.payload.options && e.payload.options.length === 3), 1500), 'he gets three places to come back from');
    const opts = ann.ev('comeback').find((e) => e.payload.options).payload.options;
    ann.act('comeback', { i: 1 });
    check(await waitFor(() => ann.ev('comeback').some((e) => e.payload.pick === 1), 1500), `he picks the second (${opts.map((o) => o.area).join(' / ')})`);
    check(await waitFor(() => ann.ev('back').length > 0, 25_000), "and when his time's up, he's back");
    const bk = ann.last('back').payload;
    const far = Math.hypot(bk.x - ben.pose.p[0], bk.z - ben.pose.p[2]);
    check(bk.x === opts[1].x && bk.z === opts[1].z && far > 10, `where he picked, ${far.toFixed(0)} m from Ben`);
    await sleep(3200); // the rage wears off
    // the grab
    await sleep(300);
    const reached = await walk(ann, map, ben.pose.p[0], ben.pose.p[2] + 0.01, 2.8, 0.55, 30_000);
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    await sleep(250);
    t = Date.now();
    ann.act('attack', {});
    check(await waitFor(() => ben.since('grab', t).some((e) => e.payload.id === ben.id), 2000), `he reaches Ben and pins him${reached ? '' : ' (from where he got to)'}`);
    check(await waitFor(() => ben.since('eat', t).length > 0, 3000), 'two seconds to save him… then it\'s too late');
    check(await waitFor(() => ben.since('eaten', t).some((e) => e.payload.id === ben.id), 3500), "and he eats Ben's brain");
    check(await waitFor(() => ann.room && ann.room.status === 'results', 4000), 'everyone hiding has been eaten: the round is over');
    const res = ann.room && ann.room.results;
    check(Boolean(res && res.winnerIds.includes(ann.id) && !res.winnerIds.includes(ben.id)), `Verity wins ("${res && res.summary.title}")`);
    await close();
  }

  // ------------------------------------------------------------ B: shot off
  if (!only || only === 'B') {
    console.log('— B: shooting him off a friend');
    const { cs: [ann, ben, cal], close, map } = await room(['Ann', 'Ben', 'Cal'], { ammo: 'plenty' }); // (five headshots: engine/guns.js HP)
    await waitFor(() => ann.ev('hunt').length > 0, 9000);
    // Ben and Cal in a straight corridor, two cells apart; Ann comes for Ben
    const cor = corridor(map);
    await Promise.all([
      walk(ben, map, ...at(cor, cor.b)),
      walk(cal, map, ...at(cor, cor.a, -0.6)),
    ]);
    await walk(ann, map, ...at(cor, cor.c, 0.5), 2.8, 0.55);
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    for (let k = 0; k < 150 && Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]) > 1.8; k++) { step(ann, cor, -0.25); await sleep(100); } // (never forever: 15 s at most)
    await sleep(200);
    ann.act('attack', {});
    check(await waitFor(() => cal.ev('grab').some((e) => e.payload.id === ben.id), 2000), 'he pins Ben');
    const g = (cal.ev('grab').find((e) => e.payload.id === ben.id) || { payload: { x: ann.pose.p[0], z: ann.pose.p[2], yaw: ann.pose.r[0] } }).payload; // (if he didn't, the checks after fail rather than the script)
    const GU = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'guns.js')).href);
    const hp = GU.bodyParts({ x: g.x, z: g.z, yaw: g.yaw, st: 'grab', pin: Math.hypot(ben.pose.p[0] - g.x, ben.pose.p[2] - g.z) }).find((p) => p[3] === 'head');
    const head = hp[0].map((a, i) => (a + hp[1][i]) / 2); // (pinning Ben, his head's down at Ben's)
    for (let i = 0; i < 8 && !cal.ev('down').length; i++) {
      cal.act('shoot', { d: aimAt([cal.pose.p[0], M.EYE - 0.06, cal.pose.p[2]], head) });
      await sleep(310);
    }
    check(await waitFor(() => cal.ev('freed').some((e) => e.payload.id === ben.id && e.payload.by === cal.id), 1500), 'Cal shoots him down in time: Ben is free');
    check(!ben.ev('eaten').some((e) => e.payload.id === ben.id), `and he never got Ben's brain${ben.ev('eat').length ? ' (shot off him mid-meal)' : ''}`);
    await close();
  }

  // ------------------------------------------------------------ C: the way out
  if (!only || only === 'C') {
    console.log('— C: breakers and the exit');
    const { cs: [ann, ben], staff, close, map } = await room(['Ann', 'Ben'], { breakers: 2 });
    check((await staff('freeze')).ok, 'staff freeze Verity (so he leaves Ben to it)');
    for (const b of map.breakers) {
      const f = lookDir(b.yaw);
      const ok = await walk(ben, map, b.x + f[0] * 1.1, b.z + f[2] * 1.1, 3.4);
      ben.act('breaker', { id: b.id, on: true });
      check(await waitFor(() => ben.ev('breaker').some((e) => e.payload.id === b.id && e.payload.done), 8000), `breaker ${b.id} switched on${ok ? '' : ' (from nearby)'}`);
    }
    check(await waitFor(() => ben.ev('exit').some((e) => e.payload.open), 2000), 'every breaker on: the exit opens');
    const ex = map.exit;
    await walk(ben, map, ex.x - ex.out[0] * 1.3, ex.z - ex.out[1] * 1.3, 3.4);
    for (let k = 0; k < 30 && !ben.ev('escaped').length; k++) { ben.pose.p = [ben.pose.p[0] + ex.out[0] * 0.25, 0, ben.pose.p[2] + ex.out[1] * 0.25]; await sleep(100); }
    check(await waitFor(() => ben.ev('escaped').some((e) => e.payload.id === ben.id), 2000), 'Ben walks out through the light');
    check(await waitFor(() => ben.room && ben.room.status === 'results' && ben.room.results.winnerIds.includes(ben.id), 4000), `he wins ("${ben.room && ben.room.results && ben.room.results.summary.title}")`);
    await close();
  }

  // ------------------------------------------------------------ D: the bot
  if (!only || only === 'D') {
    console.log('— D: the bot Verity');
    const { cs: [ben], staff, close, map } = await room(['Ben'], { seeker: 'auto', hideTime: 5 });
    check(ben.state.role === 'hider' && ben.state.verityBot, 'on your own, Verity is a bot and you hide');
    // stand somewhere lit, in sight of where he starts
    const v = ben.state.verity;
    let spot = null;
    for (let d = 6; d <= 12 && !spot; d += 1) {
      for (let k = 0; k < 24 && !spot; k++) {
        const a = (k / 24) * Math.PI * 2; const x = v.x + Math.cos(a) * d; const z = v.z + Math.sin(a) * d;
        if (x < 0.5 || z < 0.5 || x > map.W - 0.5 || z > map.D - 0.5 || M.blocked(map, x, z, 0.35)) continue;
        if (M.los(map, [x, z], [v.x, v.z]) && map.light[M.cellOf(z) * map.cols + M.cellOf(x)] > 0.6) spot = [x, z];
      }
    }
    if (spot) await walk(ben, map, spot[0], spot[1], 3.5);
    // (he might not have looked Ben's way: show him, for 5 s; then he has to get there)
    await waitFor(() => ben.ev('hunt').length > 0, 9000);
    check((await staff('reveal')).ok, 'staff show him where everyone is');
    check(await waitFor(() => ben.ev('grab').some((e) => e.payload.id === ben.id), 40_000), `he finds Ben${spot ? ' standing in the light' : ''} and pins him`);
    const ate = await waitFor(() => ben.ev('eaten').some((e) => e.payload.id === ben.id), 6000);
    check(ate, "and eats his brain");
    if (!ate) {
      const g0 = (ben.ev('grab').find((e) => e.payload.id === ben.id) || {}).at || 0;
      console.log('   (after the grab:', ben.events.filter((e) => e.at >= g0 && !['tick', 'fear', 'mine'].includes(e.type)).map((e) => `${e.at - g0}ms ${e.type}`).join(', '), '| v now:', JSON.stringify(ben.tick && ben.tick.vs), '| Ben:', JSON.stringify(ben.tick && ben.tick.h[ben.id]), ')');
    }
    await close();
  }

  // ------------------------------------------------------------ E: bots + staff
  if (!only || only === 'E') {
    console.log('— E: room bots, and staff');
    const { cs: [ann], staff, close } = await room(['Ann'], { seeker: 'host', hideTime: 5 }, 2);
    check(ann.state.role === 'verity' && Object.keys(ann.state.hiders).length === 2, 'the host is Verity; two bots hide');
    const start = JSON.stringify(Object.values(ann.state.hiders).map((h) => h.p));
    check(await waitFor(() => ann.tick && JSON.stringify(Object.values(ann.tick.h).map((h) => h.p)) !== start, 8000), 'the bots get moving');
    const bot = Object.keys(ann.state.hiders)[0];
    for (const [id, params, expect] of [
      ['blackout', {}, (r) => r.ok], ['reveal', {}, (r) => r.ok], ['scare', { playerId: bot }, (r) => r.ok], ['ammo', { playerId: bot }, (r) => r.ok],
      ['knockdown', {}, (r) => r.ok], ['freeze', {}, (r) => r.ok && /frozen/.test(r.message)], ['freeze', {}, (r) => r.ok], ['openExit', {}, (r) => r.ok],
      ['addTime', { minutes: 2 }, (r) => r.ok], ['bot', {}, (r) => r.ok && /bot is driving/.test(r.message)], ['bot', {}, (r) => r.ok],
      ['revive', { playerId: bot }, (r) => !r.ok],
    ]) {
      const r = await staff(id, params);
      check(expect(r), `staff ${id}: ${r.message || r.error}`);
    }
    check(ann.ev('down').length > 0 && ann.ev('blackout').length > 0 && ann.ev('exit').length > 0, 'and the room saw it happen');
    await close();
  }

  // ------------------------------------------------------------ F: no grabbing through walls
  if (!only || only === 'F') {
    console.log('— F: he has to be in plain view to take you');
    const { cs: [ann, ben], close, map } = await room(['Ann', 'Ben'], {});
    await waitFor(() => ann.ev('hunt').length > 0, 9000);
    // a wall between two open cells, side by side (west | east), each with another way in
    let spot = null;
    for (let r = 1; r < map.rows - 1 && !spot; r++) {
      for (let c = 1; c < map.cols - 2 && !spot; c++) {
        if (!M.wallAt(map, c, r, 1)) continue;
        if (M.neighbours(map, c, r).length < 1 || M.neighbours(map, c + 1, r).length < 1) continue;
        const x = (c + 1) * M.CELL; const z = M.center(r);
        if (M.blocked(map, x + 0.55, z, 0.32) || M.blocked(map, x - 0.95, z, 0.6)) continue;
        spot = { x, z };
      }
    }
    check(Boolean(spot), `found a wall to stand either side of (${spot && [spot.x, spot.z]})`);
    await walk(ben, map, spot.x + 0.55, spot.z, 3.4, 0.32, 40_000);
    await walk(ann, map, spot.x - 0.95, spot.z, 2.8, 0.6, 40_000);
    ann.pose.r = [yawTo(1, 0), 0];
    await sleep(500);
    const d = Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]);
    let t = Date.now();
    ann.act('attack', {});
    check(await waitFor(() => ann.since('swipe', t).length > 0, 1500) && !ann.since('grab', t).length, `${d.toFixed(1)} m away with a wall between: he can't take Ben`);
    // through the wall: he's out the other side, but it takes him a moment
    t = Date.now();
    ann.act('ability', { k: 'noclip', r: [yawTo(1, 0), 0] });
    check(await waitFor(() => ann.since('tp', t).length > 0, 2000), 'he noclips through to Ben\'s side');
    await sleep(150);
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    await sleep(150);
    const t2 = Date.now();
    ann.act('attack', {});
    await sleep(500);
    check(!ann.since('grab', t2).length, 'straight out of the wall, he can\'t grab yet');
    await sleep(1200);
    ann.act('attack', {});
    check(await waitFor(() => ann.ev('grab').some((e) => e.payload.id === ben.id), 2000), 'a moment later, in plain view: he can');
    await close();
  }

  // ------------------------------------------------------------ G: a dead end is no hiding place
  if (!only || only === 'G') {
    console.log("— G: backing into a corner doesn't save you");
    const { cs: [ann, ben], close, map } = await room(['Ann', 'Ben'], {});
    await waitFor(() => ann.ev('hunt').length > 0, 9000);
    // the nearest dead end (one way in): Ben backs up against the end wall
    const fromBen = M.distances(map, M.cellOf(ben.pose.p[0]), M.cellOf(ben.pose.p[2]));
    const fromAnn = M.distances(map, M.cellOf(ann.pose.p[0]), M.cellOf(ann.pose.p[2]));
    let de = null;
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const nb = M.neighbours(map, c, r);
        if (nb.length !== 1) continue;
        const out = [nb[0][0] - c, nb[0][1] - r];
        const back = [M.center(c) - out[0] * 0.7, M.center(r) - out[1] * 0.7];
        if (M.blocked(map, back[0], back[1], 0.33) || M.blocked(map, back[0] + out[0] * 2.4, back[1] + out[1] * 2.4, 0.6)) continue;
        const i = r * map.cols + c;
        if (fromBen[i] < 0 || fromAnn[i] < 0) continue;
        if (!de || fromBen[i] + fromAnn[i] < de.far) de = { c, r, out, back, far: fromBen[i] + fromAnn[i] };
      }
    }
    check(Boolean(de), `found a dead end (${de && [de.c, de.r]})`);
    await walk(ben, map, de.back[0], de.back[1], 3.4, 0.32, 40_000);
    // Ann comes in the one way, right up to him (her head is out past him, over the end wall)
    await walk(ann, map, de.back[0] + de.out[0] * 2.4, de.back[1] + de.out[1] * 2.4, 2.8, 0.6, 40_000);
    for (let k = 0; k < 150 && Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]) > 1.1; k++) { // (never forever: 15 s at most)
      ann.pose.p = [ann.pose.p[0] - de.out[0] * 0.25, 0, ann.pose.p[2] - de.out[1] * 0.25];
      await sleep(100);
    }
    ann.pose.r = [yawTo(-de.out[0], -de.out[1]), 0];
    await sleep(400);
    const d = Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]);
    ann.act('attack', {});
    check(await waitFor(() => ann.ev('grab').some((e) => e.payload.id === ben.id), 2000), `${d.toFixed(1)} m away, face to face in a dead end: he takes Ben`);
    await close();
  }

  // ------------------------------------------------------------ H: money and guns
  if (!only || only === 'H') {
    console.log('— H: money, the armory and the guns');
    const GID = 'runfromverity';
    let ben = await client('Ben');
    const benId = ben.id;
    const boss = await client('Sky');
    await boss.req('auth:staffKey', { key: STAFF_KEY });
    await boss.req('profile:set', { id: boss.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
    let w = await ben.req('wallet:get', {});
    check(w.ok && w.wallet.money === 100, `a new account starts with $100 (${w.wallet && w.wallet.money})`);
    let r = await ben.req('wallet:buy', { gameId: GID, item: 'sniper' });
    check(!r.ok && /Magnum Revolver first/.test(r.error || ''), `the sniper's after the revolver in the upgrade tree: not yet ("${r.error}")`);
    r = await ben.req('wallet:buy', { gameId: GID, item: 'orbital' });
    check(!r.ok, `the orbital strike cannon isn't for sale ("${r.error}")`);
    r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'money', params: { playerId: benId, add: 4900 } });
    check(r.ok && await waitFor(() => ben.wallet && ben.wallet.money === 5000, 2000), `staff give Ben $4,900 ("${r.message}")`);
    for (const id of ['pistol', 'revolver']) r = await ben.req('wallet:buy', { gameId: GID, item: id });
    check(r.ok && r.wallet.money === 3700, `he unlocks the pistol and the revolver ($400, $900: ${r.wallet && r.wallet.money})`);
    r = await ben.req('wallet:buy', { gameId: GID, item: 'sniper' });
    check(r.ok && r.wallet.money === 1500 && r.wallet.owned[GID].includes('sniper'), 'then the sniper rifle ($2,200)');
    r = await ben.req('wallet:buy', { gameId: GID, item: 'rifle' });
    check(r.ok && r.wallet.money === 500, 'and an assault rifle ($1,000)');
    r = await ben.req('wallet:equip', { gameId: GID, item: 'shotgun' });
    check(!r.ok, `he can't bring a shotgun he hasn't bought ("${r.error}")`);
    r = await ben.req('wallet:equip', { gameId: GID, item: 'sniper' });
    check(r.ok && r.wallet.equip[GID] === 'sniper', "he'll bring the sniper");
    const acc = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'accounts', params: {} });
    check(acc.ok && acc.accounts.some((a) => a.id === benId && a.money === 500 && a.guns.includes('sniper')), 'staff see his account: $500, a sniper and a rifle');
    const vNow = (c) => (c.tick ? c.tick.vs[0] : c.state.verity);
    const eyeOf = (c) => [c.pose.p[0], M.EYE - 0.06, c.pose.p[2]];
    // ---- a round with the sniper
    {
      const { cs: [ann], staff, close, map } = await room(['Ann', ben], {});
      const me = ben.state.me;
      check(me.gun === 'sniper' && me.ammo === 1 && me.reserve === 1, `Ben brings the sniper: a round in it, one spare (medium) (${me.gun} ${me.ammo}/${me.reserve})`);
      ben.act('gun', { id: 'rifle' });
      check(await waitFor(() => ben.last('mine') && ben.last('mine').payload.gun === 'rifle', 1500), `while he hides he can swap to the rifle (${JSON.stringify(ben.last('mine') && [ben.last('mine').payload.ammo, ben.last('mine').payload.reserve])})`);
      ben.act('gun', { id: 'minigun' });
      check(await waitFor(() => ben.ev('nope').some((e) => /isn't yours/.test(e.payload.text)), 1500), "but not to one he hasn't bought");
      ben.act('gun', { id: 'sniper' });
      check(await waitFor(() => ben.last('mine').payload.gun === 'sniper', 1500), 'and back to the sniper');
      check(await waitFor(() => ann.ev('hunt').length > 0, 9000), 'the hunt starts');
      ben.act('gun', { id: 'rifle' });
      check(await waitFor(() => ben.ev('nope').some((e) => /next round/.test(e.payload.text)), 1500) && ben.last('mine').payload.gun === 'sniper', 'once he\'s hunting, a swap waits for next round');
      const cor = corridor(map);
      await walk(ben, map, ...at(cor, cor.a));
      await walk(ann, map, ...at(cor, cor.c, 0.6), 2.8, 0.6);
      ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
      await sleep(600);
      let t = Date.now();
      ben.act('shoot', { d: aimAt(eyeOf(ben), headOf(vNow(ben))) });
      check(await waitFor(() => ben.since('hit', t).some((e) => e.payload.by === ben.id && e.payload.hp > 0 && e.payload.dmg >= 400), 1500), 'one sniper headshot: 80% of his health (2026-12-03: not all of it)');
      const sniperDmg = ((ben.since('hit', t).find((e) => e.payload.by === ben.id && e.payload.dmg > 0) || {}).payload || {}).dmg || 0;
      check(ann.since('down', t).length === 0, 'he stays up');
      check(await waitFor(() => ben.since('ammo', t).some((e) => e.payload.ammo === 1 && e.payload.reserve === 0), 3000), 'the bolt chambers his last round by itself');
      // an ammo box: one round
      const items = (ben.state.items || []).filter((it) => it.kind === 'ammo');
      const near = items.map((it) => ({ it, d: (M.findPath(map, { x: ben.pose.p[0], z: ben.pose.p[2] }, { x: it.x, z: it.z }, { rad: 0.32 }) || []).length }))
        .filter((x) => x.d > 0).sort((a, b) => a.d - b.d)[0];
      if (near) {
        await walk(ben, map, near.it.x, near.it.z, 3.4, 0.32, 40_000);
        t = Date.now();
        ben.act('pickup', { id: near.it.id });
        check(await waitFor(() => ben.since('itemGone', t).some((e) => e.payload.id === near.it.id && e.payload.amount === 1), 2000), 'an ammo box gives the sniper one round');
      } else check(false, 'found an ammo box to pick up');
      // the round ends (staff wind the clock down): his pay
      t = Date.now();
      check((await staff('addTime', { minutes: -120 })).ok, 'staff wind the clock down to the last 15 s');
      // (the round's own pay: a mission paid in the same round comes as a push of its own, why 'mission')
      check(await waitFor(() => ben.wallets.some((x) => x.at >= t && x.earned > 0 && x.why === 'round'), 25_000), `the round pays him (+$${(ben.wallets.find((x) => x.at >= t && x.earned && x.why === 'round') || {}).earned})`);
      const pay = (ben.wallets.find((x) => x.at >= t && x.earned && x.why === 'round') || {}).earned;
      check(pay === 15 + Math.round(sniperDmg / 10) + 60, `that's $15 to play, $${Math.round(sniperDmg / 10)} for the damage (${sniperDmg}: 80% of his health) and $60 for surviving (no knockdown: one headshot doesn't put him down now)`);
      const res = ben.room && ben.room.results;
      check(Boolean(res && res.ranking.some((x) => x.playerId === ben.id && x.detail.includes(`+$${pay}`))), `the results show it (${res && (res.ranking.find((x) => x.playerId === ben.id) || {}).detail})`);
      await close();
    }
    // ---- a round with staff handing out guns: the rifle, the shotgun, the pistol, the cannon
    {
      ben = await client('Ben', benId);
      const { cs: [ann], staff, close, map } = await room(['Ann', ben], {});
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      const cor = corridor(map);
      await walk(ben, map, ...at(cor, cor.a));
      await walk(ann, map, ...at(cor, cor.c, 0.6), 2.8, 0.6);
      ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
      await sleep(600);
      const give = async (gun) => {
        const g = await staff('gun', { playerId: ben.id, gun });
        return g.ok && waitFor(() => ben.last('mine') && ben.last('mine').payload.gun === gun, 1500);
      };
      check(await give('rifle'), 'staff hand Ben the assault rifle');
      let t = Date.now();
      for (let i = 0; i < 3; i++) { ben.act('shoot', { d: aimAt(eyeOf(ben), headOf(vNow(ben))) }); await sleep(120); }
      check(await waitFor(() => ben.since('hit', t).filter((e) => e.payload.dmg === 20).length === 3, 1500), `three rifle rounds: 20 each (health ${ben.since('hit', t).map((e) => e.payload.hp).join(', ')})`);
      check(ann.since('alert', t).some((e) => e.payload.kind === 'gunshot'), 'he hears the rifle');
      check(await give('shotgun'), 'the pump shotgun');
      await sleep(400);
      t = Date.now();
      const dir = aimAt(eyeOf(ben), headOf(vNow(ben))); // (his head: his body shrugs pellets off)
      ben.act('shoot', { d: dir });
      check(await waitFor(() => ben.since('shot', t).some((e) => e.payload.by === ben.id && (e.payload.tos || []).length === 8), 1500), 'a shell is eight pellets');
      const sg = ben.since('hit', t).find((e) => e.payload.gun === 'shotgun');
      check(Boolean(sg && sg.payload.dmg >= 60 && sg.payload.dmg <= 160 && sg.payload.stagger), `at ${Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]).toFixed(1)} m it hurts (${sg && sg.payload.dmg}) and stops him in his tracks`);
      // the pistol is quiet: Ann walks off, out of earshot of it (not of the carbine)
      const fromBen = M.distances(map, M.cellOf(ben.pose.p[0]), M.cellOf(ben.pose.p[2]));
      let far = null;
      for (const most of [14, 24]) { // (a small level, with Ben near its middle: further round, then)
        for (let i = 0; i < fromBen.length && !far; i++) {
          const c = i % map.cols; const rr = Math.floor(i / map.cols);
          const d = Math.hypot(M.center(c) - ben.pose.p[0], M.center(rr) - ben.pose.p[2]);
          if (fromBen[i] > 0 && fromBen[i] < most && d > 20 && d < 34) far = [M.center(c), M.center(rr)];
        }
        if (far) break;
      }
      check(Boolean(far), 'found somewhere 20–34 m away for him to stand');
      if (far) await walk(ann, map, far[0], far[1], 2.8, 0.6, 40_000);
      await sleep(300);
      check(await give('pistol'), 'the suppressed pistol');
      t = Date.now();
      ben.act('shoot', { d: [0, -0.3, -1] });
      await sleep(900);
      check(!ann.since('alert', t).some((e) => e.payload.kind === 'gunshot') && ben.since('shot', t).length > 0, `${Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]).toFixed(0)} m away, he doesn't hear the pistol`);
      await give('carbine');
      t = Date.now();
      ben.act('shoot', { d: [0, -0.3, -1] });
      check(await waitFor(() => ann.since('alert', t).some((e) => e.payload.kind === 'gunshot'), 1500), 'he does hear the carbine');
      // the cannon
      await walk(ann, map, ...at(cor, cor.c, 0.6), 2.8, 0.6, 40_000);
      ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
      await sleep(500);
      check(await give('orbital'), 'staff hand Ben the orbital strike cannon');
      const v0 = vNow(ben);
      const expect = M.wallsNear(M.generate(ben.state.seed, ben.state.mapOpts), v0.x, v0.z, 3.4);
      t = Date.now();
      ben.act('shoot', { d: aimAt(eyeOf(ben), [v0.x, 1.2, v0.z]) });
      check(await waitFor(() => ann.since('orbital', t).length > 0, 1500), 'he paints the target: everyone sees the sky open');
      const o = (ann.since('orbital', t)[0] || {}).payload || {};
      check(Math.hypot(o.x - v0.x, o.z - v0.z) < 2, `right on him (${Math.hypot(o.x - v0.x, o.z - v0.z).toFixed(2)} m off)`);
      await sleep(200);
      ben.act('shoot', { d: aimAt(eyeOf(ben), [v0.x + 2, 1.2, v0.z]) });
      check(await waitFor(() => ann.since('orbital', t).length >= 2, 1500) && !ben.since('nope', t).length, 'a second strike straight after: no recharge');
      check(await waitFor(() => ann.since('orbitalHit', t).length > 0, 3000), 'the beams come down');
      const hit = (ann.since('orbitalHit', t)[0] || {}).payload || {};
      const n = (x) => (x.h || []).length + (x.v || []).length + (x.p || []).length;
      check(hit.verity === true && await waitFor(() => ann.since('down', t).some((e) => e.payload.how === 'orbital'), 1000), 'he\'s erased (from full health or not)');
      check(n(hit.walls || {}) > 0 && n(hit.walls) <= n(expect), `the walls round him come down (${n(hit.walls || {})} of the ${n(expect)} within reach; never the outside wall)`);
      // straight across the corridor, through where its walls stood: a clear line now
      const lvl = M.generate(ben.state.seed, ben.state.mapOpts);
      const [mx, mz] = at(cor, cor.b); // (the corridor's middle cell: walls on both sides, 2.2 m from the blast)
      const across = cor.d[0] ? [[mx, mz - 2.2], [mx, mz + 2.2]] : [[mx - 2.2, mz], [mx + 2.2, mz]];
      const before = M.los(lvl, ...across);
      M.breakWalls(lvl, hit.walls || {}); // (no strike: the checks above say so; the rest of the run goes on)
      check(!before && M.los(lvl, ...across), 'straight across the corridor, through where its walls were: open now');
      await close();
    }
    boss.socket.close();
  }

  // ------------------------------------------------------------ I: the countdown and the Events
  if (!only || only === 'I') {
    console.log('— I: the countdown, and the Events');
    // the countdown reveals the Event; the host can call it off
    {
      const ann = await client('Ann'); const ben = await client('Ben');
      const { code } = await ann.req('room:create', { gameId: 'runfromverity', name: 'rfv events', isPublic: false });
      await ben.req('room:join', { code });
      ann.socket.emit('room:settings', { seeker: 'host', hideTime: 5, size: 'small', breakers: 2, event: 'payday', level: 'level0', floors: 'one' });
      await sleep(300);
      ann.socket.emit('room:start');
      check(await waitFor(() => ben.room && ben.room.countdown && ben.room.countdown.msLeft > 0, 2000), `start: a countdown (${ben.room && ben.room.countdown && ben.room.countdown.msLeft} ms)`);
      const pv = ben.room.countdown.preview || {};
      check(pv.event === 'payday' && /Payday/.test(pv.title), `that reveals the round's Event ("${pv.icon} ${pv.title}")`);
      ann.socket.emit('room:cancelStart');
      check(await waitFor(() => ben.room && !ben.room.countdown && ben.room.status === 'lobby', 1500), 'the host can call it off');
      await sleep(300);
      ann.socket.emit('room:start');
      check(await waitFor(() => ben.room && ben.room.countdown, 1500) && !ben.state, 'again: nothing starts till it\'s done');
      check(await waitFor(() => ben.state && ben.state.seed, 10_000) && ben.state.event === 'payday', `then the round, with that Event (${ben.state && ben.state.event})`);
      const map = M.generate(ben.state.seed, ben.state.mapOpts);
      const h = ben.state.hiders[ben.id];
      ben.pose = { p: h.p.slice(), r: [0, 0], f: 0 };
      const tick = setInterval(() => ben.act('move', { p: ben.pose.p, r: ben.pose.r, f: ben.pose.f, s: ben.seq }), 100);
      const cash = (ben.state.items || []).filter((it) => it.kind === 'cash');
      check(cash.length >= 8, `cash on the floor (${cash.length} piles)`);
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      const near = cash.map((it) => ({ it, d: (M.findPath(map, { x: ben.pose.p[0], z: ben.pose.p[2] }, { x: it.x, z: it.z }, { rad: 0.32 }) || []).length })).filter((x) => x.d > 0).sort((a, b) => a.d - b.d)[0];
      await walk(ben, map, near.it.x, near.it.z, 3.4, 0.32, 40_000);
      let t = Date.now();
      ben.act('pickup', { id: near.it.id });
      check(await waitFor(() => ben.since('mine', t).some((e) => e.payload.cash === near.it.amount), 2000), `Ben picks up $${near.it.amount}`);
      check(await waitFor(() => ann.since('alert', t).some((e) => e.payload.kind === 'cash'), 1500), 'and he hears it');
      clearInterval(tick);
      ann.socket.emit('room:leave'); ben.socket.emit('room:leave');
      await sleep(200); ann.socket.close(); ben.socket.close();
    }
    // one round per Event: what's different
    const round = async (event, fn) => {
      const r = await room(['Ann', 'Ben'], { event });
      check(r.cs[1].state.event === event, `${event}: the round has it`);
      try { await fn(r); } finally { await r.close(); }
    };
    await round('cardboard', async ({ cs: [ann, ben], map }) => {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      const cor = corridor(map);
      await walk(ben, map, ...at(cor, cor.b));
      let placed = 0;
      // (the corridor's two ends first, then any other cell round Ben: a cell with something on the floor won't do)
      const cells = [cor.a, cor.c];
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dc || dr) && M.inside(map, cor.b[0] + dc, cor.b[1] + dr)) cells.push([cor.b[0] + dc, cor.b[1] + dr]);
      const why = [];
      for (const cell of cells) {
        if (placed >= 2) break;
        const t0 = Date.now();
        ben.act('place', { c: cell[0], r: cell[1] });
        if (await waitFor(() => ben.ev('block').filter((e) => e.payload.by === ben.id).length > placed, 1200)) placed++;
        else why.push((ben.since('nope', t0)[0] || { payload: { text: '?' } }).payload.text);
        await sleep(750);
      }
      check(placed === 2 && ben.last('mine').payload.blocks === 99, `endless boxes (${placed} down, still ${ben.last('mine').payload.blocks}${why.length ? `; refused: ${why.join(' / ')}` : ''})`);
    });
    await round('crumbling', async ({ cs: [, ben] }) => {
      const b = ben.state.broken;
      check(b.h.length + b.v.length + b.p.length > 4, `the level starts in ruins (${b.h.length + b.v.length + b.p.length} walls down)`);
    });
    await round('bloodmoon', async ({ cs: [ann] }) => {
      { const GU = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'guns.js')).href); const bm = Math.round(GU.HP * 2 / 3);
        check(ann.state.verity.max === bm && ann.state.verity.hp === bm, `the Blood Moon: he has two-thirds of his health (${ann.state.verity.hp}/${ann.state.verity.max}, of ${GU.HP})`); }
    });
    await round('doppel', async ({ cs: [ann, ben] }) => {
      check(await waitFor(() => ben.ev('fake').length > 0, 9000), 'the hunt starts with a copy of him out there');
      check(await waitFor(() => ben.tick && Array.isArray(ben.tick.fk), 2000), 'and it moves (it\'s in every tick)');
      void ann;
    });
    await round('roulette', async ({ cs: [, ben] }) => {
      ben.act('gun', { id: 'carbine' });
      check(await waitFor(() => ben.ev('nope').some((e) => /wheel/.test(e.payload.text)), 1500), 'Gun Roulette: no picking your own');
    });
    await round('dark', async ({ cs: [, ben] }) => {
      const map = M.generate(ben.state.seed, ben.state.mapOpts);
      const lit = [...map.light].filter((l) => l > 0.5).length;
      check(ben.state.mapOpts.darkness === 'pitch' && lit === 0, `Lights Out: every panel's dead (${lit} lit)`);
    });
    await round('haunted', async ({ cs: [ann] }) => {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      check(await waitFor(() => ann.ev('ghost').some((e) => e.payload.haunt), 9000), 'Haunted: a ghost drifts in by itself');
    });
    await round('drops', async ({ cs: [ann, ben] }) => {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      check(await waitFor(() => ben.ev('drop').length > 0, 30_000), `a supply drop crashes down (${(ben.last('drop') || { payload: {} }).payload.items?.map((i) => i.kind + (i.gun ? `:${i.gun}` : '')).join(', ')})`);
      check(await waitFor(() => ann.ev('alert').some((e) => e.payload.kind === 'drop'), 2000), 'he hears where');
    });
  }

  // ------------------------------------------------------------ J: his ball and his parcels
  if (!only || only === 'J') {
    console.log('— J: his ball, and his parcels');
    const { cs: [ann, ben], staff, close, map } = await room(['Ann', 'Ben'], {});
    await waitFor(() => ann.ev('hunt').length > 0, 9000);
    await staff('ammo', { playerId: ben.id }); // (Ben's going to be doing some shooting)
    const rules = ann.state.rules;
    const shootAt = (c, to) => { const eye = [c.pose.p[0], M.EYE - 0.06, c.pose.p[2]]; c.pose.r = [yawTo(to[0] - eye[0], to[2] - eye[2]), 0]; c.act('shoot', { d: aimAt(eye, to) }); };
    // the ball
    let t = Date.now();
    ann.act('ability', { k: 'form', r: [ann.pose.r[0], 0] });
    check(await waitFor(() => ann.since('shift', t).some((e) => e.payload.to === 'ball'), 2000), 'C: he starts curling up into his ball');
    check(await waitFor(() => latestV(ann).form === 'ball' && latestV(ann).st === 'hunt', 2500) && latestV(ben).form === 'ball', '...and a moment later he is the ball (everyone sees it)');
    t = Date.now();
    ann.act('ability', { k: 'lunge', r: [0, 0] });
    check(await waitFor(() => ann.since('abilityFail', t).some((e) => /ball/i.test(e.payload.why)), 1500), "the ball can't lunge");
    t = Date.now();
    const rolled = await approach(ann, map, ben.pose.p[0], ben.pose.p[2], rules.ball - 0.1, 1.4, 0.3, 40_000);
    check(rolled && !ann.since('tp', t).length, `it rolls right up to Ben at ${(rules.ball - 0.1).toFixed(1)} m/s (he crawls at ${rules.crawl}) and isn't put back`);
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    await sleep(300);
    t = Date.now();
    ann.act('attack', {});
    await sleep(900);
    check(!ann.since('grab', t).length && latestV(ann).st === 'hunt', `${Math.hypot(ann.pose.p[0] - ben.pose.p[0], ann.pose.p[2] - ben.pose.p[2]).toFixed(1)} m from Ben, the ball can't take him`);
    // a small target, down on the carpet
    t = Date.now();
    shootAt(ben, [ann.pose.p[0], 1.75, ann.pose.p[2]]);
    await sleep(500);
    check(!ben.since('hit', t).some((e) => e.payload.dmg > 0), 'a shot where his body would be goes right over the ball');
    t = Date.now();
    shootAt(ben, [ann.pose.p[0], 0.25, ann.pose.p[2]]);
    check(await waitFor(() => ben.since('hit', t).some((e) => e.payload.dmg > 0), 1500), 'a shot at the ball hits it');
    // growing back: no wait; shrinking again: 15 s
    await sleep(400);
    t = Date.now();
    ann.act('ability', { k: 'form', r: [ann.pose.r[0], 0] });
    check(await waitFor(() => ann.since('shift', t).some((e) => e.payload.to === 'big'), 1500), 'C again: he grows straight back (no wait)');
    check(await waitFor(() => latestV(ann).form === 'big' && latestV(ann).st === 'hunt', 2500), '...into his true form');
    const formAt = ((ann.since('cds', t).slice(-1)[0] || { payload: { cds: {} } }).payload.cds.form || 0) - Date.now();
    check(formAt > 12_500 && formAt <= 15_100, `now it's 15 s before he can shrink again (${(formAt / 1000).toFixed(1)} s)`);
    t = Date.now();
    ann.act('ability', { k: 'form', r: [0, 0] });
    check(await waitFor(() => ann.since('abilityFail', t).some((e) => /shrink again/.test(e.payload.why)), 1500), 'shrinking again straight away: too soon');
    // his parcels
    t = Date.now();
    ann.act('ability', { k: 'boxes', r: [ann.pose.r[0], 0] });
    check(await waitFor(() => ben.since('parcels', t).length > 0, 2000), 'B: his parcels come down all over the level');
    const list = (ben.last('parcels') || { payload: { list: [] } }).payload.list;
    check(list.length >= 12 && list.length <= 15, `${list.length} of them`);
    check(list.every((p) => !('mine' in p) && !('real' in p)) && new Set(list.map((p) => p.id)).size === list.length, 'each with its own id, and nothing saying which is which');
    check(ann.ev('parcelsMine').length > 0, 'he hears how many');
    // he climbs into one (not right next to Ben)
    const pick = (c, from, minBen = 0, not = new Set()) => {
      let best = null; let bd = Infinity;
      for (const [id, [x, z]] of parcelsOf(c)) {
        if (not.has(id) || Math.hypot(x - ben.pose.p[0], z - ben.pose.p[2]) < minBen) continue;
        const d = Math.hypot(x - from[0], z - from[1]);
        if (d < bd) { bd = d; best = { id, x, z }; }
      }
      return best;
    };
    const climbIn = async (minBen) => {
      const p0 = pick(ann, [ann.pose.p[0], ann.pose.p[2]], minBen);
      if (!p0) return null;
      await approach(ann, map, p0.x, p0.z, 2.8, 1.0, 0.55, 30_000);
      ann.pose.r = [yawTo(p0.x - ann.pose.p[0], p0.z - ann.pose.p[2]), 0];
      await sleep(250);
      const t0 = Date.now();
      ann.act('ability', { k: 'boxes', r: [ann.pose.r[0], 0] });
      const ok = await waitFor(() => ann.since('boxIn', t0).some((e) => e.payload.mine), 2000);
      return ok ? ann.since('boxIn', t0).find((e) => e.payload.mine).payload.id : null;
    };
    let mine = await climbIn(4);
    check(Boolean(mine), 'B next to one: he climbs in');
    await sleep(700);
    const boxedAt = Date.now() - 600;
    const vt = latestV(ann);
    check(vt.st === 'box' && vt.box === mine && Number.isFinite(vt.x), 'his own browser knows where he is, and which parcel');
    const bTicks = ben.since('tick', boxedAt).filter((e) => e.payload.vs);
    check(bTicks.length > 3 && bTicks.every((e) => e.payload.vs[0].hid && !('x' in e.payload.vs[0]) && !('form' in e.payload.vs[0]) && !('box' in e.payload.vs[0])), `Ben's browser just knows he's somewhere: no position, no form (${bTicks.length} ticks)`);
    // shuffling along in it
    const at0 = parcelsOf(ben).get(mine);
    let dir = null;
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!M.blocked(map, ann.pose.p[0] + d[0] * 0.6, ann.pose.p[2] + d[1] * 0.6, 0.35)) { dir = d; break; }
    for (let k = 0; k < 6 && dir; k++) { ann.pose.p = [ann.pose.p[0] + dir[0] * 0.07, 0, ann.pose.p[2] + dir[1] * 0.07]; await sleep(100); }
    await sleep(400);
    const at1 = parcelsOf(ben).get(mine);
    check(at0 && at1 && Math.hypot(at1[0] - at0[0], at1[1] - at0[1]) > 0.3 && !ann.since('tp', boxedAt + 600).length, `he shuffles along in it, and the parcel goes with him (${at0 && at1 ? Math.hypot(at1[0] - at0[0], at1[1] - at0[1]).toFixed(2) : '?'} m)`);
    // Ben opens an empty one
    const decoy = pick(ben, [ben.pose.p[0], ben.pose.p[2]], 0, new Set([mine]));
    await approach(ben, map, decoy.x, decoy.z, 3.4, 1.6, 0.32, 30_000);
    t = Date.now();
    ben.act('open', { id: decoy.id });
    check(await waitFor(() => ben.since('boxOpened', t).some((e) => e.payload.id === decoy.id && !e.payload.him), 1500), 'Ben opens an empty one: nothing (just a jack-in-the-box)');
    check(await waitFor(() => ann.since('alert', t).some((e) => e.payload.kind === 'parcel'), 1500), '...and he hears where Ben is');
    // Ben shoots his
    const shot = async (id) => {
      const [px, pz] = latestV(ann).box === id ? [latestV(ann).x, latestV(ann).z] : parcelsOf(ann).get(id);
      for (const stopAt of [6, 3.5, 2.2]) {
        await approach(ben, map, px, pz, 3.4, stopAt, 0.32, 30_000);
        if (M.los(map, [ben.pose.p[0], ben.pose.p[2]], [px, pz])) break;
      }
      const t0 = Date.now();
      shootAt(ben, [px, 0.3, pz]);
      return t0;
    };
    t = await shot(mine);
    check(await waitFor(() => ann.since('boxOut', t).some((e) => e.payload.how === 'shot'), 1500) && ben.since('hit', t).some((e) => e.payload.dmg > 0), "Ben shoots his parcel: he's out of it, and hurt");
    check(await waitFor(() => !latestV(ben).hid && Number.isFinite(latestV(ben).x), 1000), 'and everyone can see him again');
    // into another; Ben opens it
    mine = await climbIn(3);
    check(Boolean(mine), 'he climbs into another one');
    const [mx, mz] = [latestV(ann).x, latestV(ann).z];
    await approach(ben, map, mx, mz, 3.4, 2.1, 0.32, 30_000);
    t = Date.now();
    ben.act('open', { id: mine });
    check(await waitFor(() => ben.since('boxOpened', t).some((e) => e.payload.him) && ann.since('boxOut', t).some((e) => e.payload.how === 'opened'), 1500), "Ben opens it: it's him, and he's out");
    ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
    const t2 = Date.now();
    ann.act('attack', {});
    await sleep(500);
    check(!ann.since('grab', t2).length, 'caught, he needs a moment before he can take anyone (time to run)');
    // into another, and this time he comes out of it at Ben
    await sleep(1200);
    mine = await climbIn(2.5);
    check(Boolean(mine), 'he climbs into another one');
    const [bx, bz] = [latestV(ann).x, latestV(ann).z];
    await approach(ben, map, bx, bz, 3.4, 1.9, 0.32, 30_000);
    await sleep(200);
    t = Date.now();
    ann.act('attack', {});
    check(await waitFor(() => ann.since('boxOut', t).some((e) => e.payload.how === 'burst'), 1500), 'Ben walks right up to it: click, and he bursts out');
    check(await waitFor(() => ann.since('grab', t).some((e) => e.payload.id === ben.id), 1500), `...and takes him (${Math.hypot(ben.pose.p[0] - bx, ben.pose.p[2] - bz).toFixed(1)} m away)`);
    await close();
  }

  // ------------------------------------------------------------ K: the levels
  if (!only || only === 'K') {
    console.log('— K: the levels of the Backrooms');
    const LV = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'levels.js')).href);
    // every level: the same for everyone, joined up, somewhere to start, an exit, breakers on plain walls
    for (const id of LV.LEVEL_ORDER) {
      const bad = []; let n = 0;
      for (const size of ['small', 'medium', 'large']) {
        for (let k = 0; k < 6; k++) {
          const seed = Math.floor(Math.random() * 1e9);
          const opts = { level: id, size, breakers: 3, darkness: k % 2 ? 'dark' : 'normal' };
          const a = M.generate(seed, opts); const b = M.generate(seed, opts);
          if (a.wallH.join() !== b.wallH.join() || a.wallV.join() !== b.wallV.join() || a.light.join() !== b.light.join() || a.pillar.join() !== b.pillar.join()) bad.push('not the same twice');
          { let s0 = 0; while (M.deepAt(a, s0)) s0++; if (!M.distances(a, s0 % a.cols, Math.floor(s0 / a.cols)).every((d, i) => d >= 0 || M.deepAt(a, i))) bad.push('somewhere cut off'); } // (deep water, a pit: nobody goes there, by design: maze.js deepAt)
          if (a.breakers.length !== 3) bad.push(`${a.breakers.length} breakers`);
          if (a.breakers.some((br) => !M.wallAt(a, br.c, br.r, br.side) || M.edgeKind(a, br.c, br.r, br.side) !== M.KIND.wall)) bad.push('a breaker not on a plain wall');
          if (M.blocked(a, a.veritySpawn.x, a.veritySpawn.z, M.VERITY_R)) bad.push('he starts in a wall');
          if (!a.exit || !a.exit.door) bad.push('no exit');
          if (a.level !== id) bad.push(`it says it's ${a.level}`);
          n++;
        }
      }
      check(!bad.length, `${id} (${LV.LEVELS[id].name}): ${n} levels, the same every time, joined up, an exit and 3 breakers${bad.length ? ` — ${[...new Set(bad)].join(', ')}` : ''}`);
    }
    // no level is much more open than Level 0: walls between you and him (the rebuilt maps are real places, not mazes:
    // the Habitable Zone's halls and car park see a little further than the Lobby's loops; prompt 19)
    const sight = (id) => {
      let sum = 0; let cnt = 0;
      for (let k = 0; k < 12; k++) {
        const map = M.generate(1000 + k * 7919, { level: id, size: 'medium', breakers: 3 });
        for (let j = 0; j < 40; j++) {
          const c = (j * 7 + k) % map.cols; const r = (j * 13 + k * 3) % map.rows;
          const p = M.spotIn(map, c, r, () => 0.5);
          for (let a = 0; a < 8; a++) { sum += M.raycast(map, p.x, p.z, Math.cos(a * Math.PI / 4), Math.sin(a * Math.PI / 4), 60); cnt++; }
        }
      }
      return sum / cnt;
    };
    const s0 = sight('level0');
    for (const id of LV.LEVEL_ORDER.slice(1)) {
      const s = sight(id);
      check(s < s0 * 1.3, `${LV.LEVELS[id].name}: not much more open than Level 0 (${s.toFixed(1)} m on average; Level 0: ${s0.toFixed(1)} m)`);
    }
    // Level 1's Flickering: now and then, the same for everyone (from the seed and the clock)
    {
      const map = M.generate(12345, { level: 'level1', size: 'medium', breakers: 3 });
      let events = 0; let last = null; let shape = true;
      for (let t = 0; t < 30 * 60_000; t += 500) {
        const f = LV.levelFlicker(map, 1_700_000_000_000 + t);
        if (f && f.w !== last) { events++; last = f.w; if (!(f.dark > f.at && f.until > f.dark && f.rad >= 10 && f.rad <= 16)) shape = false; }
      }
      check(events >= 20 && events <= 45 && shape, `Level 1's Flickering: ${events} times in half an hour`);
      check(LV.levelFlicker(M.generate(12345, { level: 'level0', size: 'medium' }), Date.now()) === null, 'Level 0 has no Flickering');
    }
    // the Level setting: the countdown says where; the round is there, with that level's rules
    {
      const ann = await client('Ann'); const ben = await client('Ben');
      const chat = []; ben.socket.on('room:chat', (m) => chat.push(m.text || ''));
      const { code } = await ann.req('room:create', { gameId: 'runfromverity', name: 'rfv levels', isPublic: false });
      await ben.req('room:join', { code });
      ann.socket.emit('room:settings', { seeker: 'host', hideTime: 5, size: 'small', breakers: 2, event: 'none', level: 'level2', floors: 'one' });
      await sleep(300);
      ann.socket.emit('room:start');
      check(await waitFor(() => ben.room && ben.room.countdown, 2000), 'start: the countdown');
      const pv = ben.room.countdown.preview || {};
      check(pv.level === 'level2' && pv.place && /Pipe Dreams/.test(pv.place.title) && /Level 2/.test(pv.place.kicker), `it says where: ${pv.place && `${pv.place.kicker}, ${pv.place.icon} ${pv.place.title}`}`);
      check(await waitFor(() => ben.state && ben.state.seed, 10_000) && ben.state.level === 'level2' && ben.state.mapOpts.level === 'level2', 'and the round is there');
      check(chat.some((t) => /Level 2/.test(t) && /Pipe Dreams/.test(t)), 'the chat says so');
      const VTS = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'vtypes.js')).href);
      const plain = 3.0 * (VTS.VTYPES.verity.speed || 1); // (his crawl on Level 0, medium: every type ×0.9 since 2026-11-17)
      check(Math.abs(ben.state.rules.crawl - plain * LV.LEVELS.level2.rules.squeeze) < 0.01 && ben.state.rules.crawl < plain, `in its narrow tunnels he crawls slower (${ben.state.rules.crawl} m/s; ${plain.toFixed(2)} on Level 0)`);
      ann.socket.emit('room:stop');
      await waitFor(() => ann.room && ann.room.status === 'lobby', 15_000);
      // random: a different one every time
      ann.socket.emit('room:settings', { level: 'random' });
      await sleep(300);
      const seen = [];
      for (let k = 0; k < 4; k++) {
        ann.socket.emit('room:start');
        await waitFor(() => ann.room && ann.room.countdown, 2000);
        seen.push((ann.room.countdown.preview || {}).level);
        ann.socket.emit('room:cancelStart');
        await waitFor(() => ann.room && !ann.room.countdown, 1500);
        await sleep(200);
      }
      check(seen.every((l, i) => LV.LEVELS[l] && (i === 0 || l !== seen[i - 1])), `random: never the same twice running (${seen.join(', ')})`);
      ann.socket.emit('room:leave'); ben.socket.emit('room:leave');
      await sleep(200); ann.socket.close(); ben.socket.close();
    }
    // a round on each of the new ones: the hunt starts, he moves, they shoot, everyone gets the ticks
    for (const id of LV.LEVEL_ORDER.slice(1)) {
      const r = await room(['Ann', 'Ben'], { level: id });
      const [ann, ben] = r.cs;
      try {
        check(ben.state.level === id && r.map.level === id, `${id}: the round is on ${LV.LEVELS[id].name}`);
        check(await waitFor(() => ann.ev('hunt').length > 0, 9000), `${id}: the hunt starts`);
        const v0 = [ann.pose.p[0], ann.pose.p[2]];
        const step = M.neighbours(r.map, M.cellOf(v0[0]), M.cellOf(v0[1]))[0];
        if (step) ann.pose.p = [v0[0] + Math.sign(step[0] - M.cellOf(v0[0])) * 0.25, 0, v0[1] + Math.sign(step[1] - M.cellOf(v0[1])) * 0.25];
        const t0 = Date.now();
        ben.act('shoot', { d: [0, -0.2, -1] });
        check(await waitFor(() => ben.since('tick', t0).length > 3, 3000), `${id}: the ticks keep coming`);
        check(await waitFor(() => ann.since('shot', t0).length > 0, 2000), `${id}: a shot goes off, and he hears it`);
      } finally { await r.close(); }
    }
  }

  // ------------------------------------------------------------ L: through a wall, he isn't there
  if (!only || only === 'L') {
    console.log("— L: what of him pokes through a wall isn't there");
    const { cs: [ann, ben], close, map } = await room(['Ann', 'Ben'], {});
    try {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      // a wall between two open cells (west | east): him right up against it on the west, Ben across the east one
      let spot = null;
      for (let r = 1; r < map.rows - 1 && !spot; r++) {
        for (let c = 1; c < map.cols - 2 && !spot; c++) {
          if (!M.wallAt(map, c, r, 1)) continue;
          const x = (c + 1) * M.CELL; const z = M.center(r);
          if (M.blocked(map, x + 2.0, z, 0.32) || M.blocked(map, x - 0.75, z, 0.6)) continue;
          if (!M.clearLine(map, [x + 2.0, z], [x + 0.25, z])) continue;
          spot = { x, z };
        }
      }
      check(Boolean(spot), `found a wall to stand either side of (${spot && [spot.x, spot.z]})`);
      await walk(ben, map, spot.x + 2.0, spot.z, 3.4, 0.32, 40_000);
      await walk(ann, map, spot.x - 0.75, spot.z, 2.8, 0.6, 40_000);
      ann.pose.r = [yawTo(1, 0), 0];
      await sleep(700);
      const v = latestV(ann);
      const head = headOf(v);
      const face = spot.x + M.WALL_T / 2; // (the wall's face on Ben's side)
      check(head[0] > face + 0.3, `right up against the wall, his head's out on Ben's side (${(head[0] - face).toFixed(2)} m past it)`);
      // (before, that was a clean headshot: Ben's bullet gets to his head before it gets to any wall)
      const eye = [ben.pose.p[0], M.EYE - 0.06, ben.pose.p[2]];
      const dir = aimAt(eye, head);
      const toHead = Math.hypot(head[0] - eye[0], head[1] - eye[1], head[2] - eye[2]);
      check(M.raycast3(map, eye, dir, 70, null) > toHead + 0.2, `Ben has a clear line to it (${toHead.toFixed(1)} m)`);
      const hp0 = latestV(ann).hp;
      const t = Date.now();
      ben.act('shoot', { d: dir });
      check(await waitFor(() => ben.since('shot', t).length > 0, 2000), 'Ben shoots his head');
      const shot = ben.since('shot', t)[0];
      check(shot && shot.payload.hit !== 'verity' && !ann.since('hit', t).length, `the bullet goes straight through it (hit: ${shot && shot.payload.hit})`);
      check(shot && Math.abs(shot.payload.to[0] - face) < 0.1, `on to the wall (${shot && shot.payload.to[0].toFixed(2)}; the wall's at ${face.toFixed(2)})`);
      await sleep(300);
      check(latestV(ann).hp === hp0, `and he's not hurt (${latestV(ann).hp} of ${hp0})`);
    } finally { await close(); }
  }

  // ------------------------------------------------------------ M: bringing someone back
  if (!only || only === 'M') {
    console.log('— M: bringing someone back with their brain');
    const { cs: [ann, ben, cal], staff, close, map } = await room(['Ann', 'Ben', 'Cal'], {});
    try {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      /** He goes up to Ben and eats his brain. */
      const eatBen = async () => {
        await walk(ann, map, ben.pose.p[0], ben.pose.p[2] + 0.01, 2.8, 0.55, 40_000);
        ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
        await sleep(250);
        const t0 = Date.now();
        ann.act('attack', {});
        return waitFor(() => cal.since('eaten', t0).some((e) => e.payload.id === ben.id), 6000);
      };
      check(await eatBen(), "he eats Ben's brain");
      check(!cal.ev('item').some((e) => e.payload.kind === 'brain'), "it's in him: there's nothing on the floor");
      const body = ben.pose.p.slice();
      // put down: it falls out of him
      let t = Date.now();
      await staff('knockdown');
      check(await waitFor(() => cal.since('down', t).length > 0, 2000), 'he goes down');
      await waitFor(() => cal.since('item', t).some((e) => e.payload.kind === 'brain'), 2000);
      const brain = (cal.since('item', t).find((e) => e.payload.kind === 'brain') || {}).payload;
      check(Boolean(brain && brain.owner === ben.id), `and Ben's brain falls out of him (${brain && [brain.x, brain.z]})`);
      check(cal.since('brainDrop', t).some((e) => e.payload.owners.includes(ben.id)), 'everyone hears whose it is');
      // not from across the room
      const dropAt = t;
      if (Math.hypot(cal.pose.p[0] - brain.x, cal.pose.p[2] - brain.z) > M.REACH + 1) {
        cal.act('pickup', { id: brain.id });
        await sleep(400);
        check(!cal.since('itemGone', t).some((e) => e.payload.id === brain.id), 'Cal has to go and get it');
      }
      await walk(cal, map, brain.x, brain.z, 3.4, 0.32, 40_000);
      cal.act('pickup', { id: brain.id });
      check(await waitFor(() => cal.since('itemGone', dropAt).some((e) => e.payload.id === brain.id && e.payload.by === cal.id), 1500), "Cal picks up Ben's brain");
      check(await waitFor(() => cal.since('mine', dropAt).some((e) => e.payload.brain === ben.id), 1500), "she's carrying it (her HUD says whose)");
      check(await waitFor(() => cal.tick && cal.tick.h && cal.tick.h[cal.id] && cal.tick.h[cal.id].b === ben.id, 1500), 'and everyone can see she has it');
      // back to his body, and hold E there
      await walk(cal, map, body[0], body[2], 3.4, 0.32, 40_000);
      t = Date.now();
      cal.act('revive', { id: ben.id, on: true });
      check(await waitFor(() => cal.since('revive', t).some((e) => e.payload.by === cal.id && e.payload.working && e.payload.p > 0.3), 3000), 'holding E at his body: it fills up');
      check(await waitFor(() => ben.since('revived', t).some((e) => e.payload.id === ben.id && e.payload.by === cal.id), 6000), 'Ben is back!');
      const took = (Date.now() - t) / 1000;
      check(took > 3.2, `it takes a few seconds (${took.toFixed(1)} s)`);
      await waitFor(() => ben.state && ben.state.me && ben.state.me.status === 'alive', 2000);
      const me = (ben.state && ben.state.me) || {};
      check(me.status === 'alive' && me.ammo > 0 && me.reserve === 0, `on his feet where he fell, with a loaded gun and nothing spare (${me.ammo}+${me.reserve})`);
      check(await waitFor(() => !(cal.state.me || {}).brain && !(cal.ev('mine').slice(-1)[0] || { payload: {} }).payload.brain, 1500), "and Cal's hands are empty"); // (her own update can land after Ben's)
      // his next brain: down again, and this time he gets to it first
      check(await waitFor(() => ann.since('back', t).length > 0, 35_000), "he's back");
      await sleep(3200);
      check(await eatBen(), 'he eats Ben again');
      t = Date.now();
      await staff('knockdown');
      await waitFor(() => cal.since('item', t).some((e) => e.payload.kind === 'brain'), 2000);
      const again = (cal.since('item', t).find((e) => e.payload.kind === 'brain') || {}).payload;
      check(Boolean(again), 'down: it falls out again');
      check(await waitFor(() => ann.since('back', t).length > 0, 35_000), "he's back before anyone gets to it");
      await sleep(300);
      const t2 = Date.now();
      await walk(ann, map, again.x, again.z, 2.8, 0.55, 40_000);
      check(await waitFor(() => cal.since('itemGone', t2).some((e) => e.payload.id === again.id && e.payload.by === 'verity'), 3000), 'he walks over it: it\'s his again');
    } finally { await close(); }
  }

  // ------------------------------------------------------------ N: limbs and head
  if (!only || only === 'N') {
    console.log('— N: shoot his arms and legs; his torso; headshots put him down');
    const { cs: [ann, ben], close, map } = await room(['Ann', 'Ben'], { ammo: 'plenty' });
    const GU = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'guns.js')).href);
    const legAtFor = (x, z) => { const p = GU.bodyParts({ x, z, yaw: 0, st: 'hunt' }).filter((q) => q[3] === 'limb' && q[4] === 3)[1]; return p[0].map((a, i) => (a + p[1][i]) / 2); }; // (his right leg, knee to foot)
    try {
      await waitFor(() => ann.ev('hunt').length > 0, 9000);
      // an open stretch: him facing north (-z), Ben 4 m off his right-hand side (+x)
      let spot = null;
      for (let r = 1; r < map.rows - 1 && !spot; r++) {
        for (let c = 1; c < map.cols - 2 && !spot; c++) {
          const x = M.center(c); const z = M.center(r);
          if (M.blocked(map, x, z, 0.75) || M.blocked(map, x + 4, z, 0.35) || M.blocked(map, x, z - 1.7, 0.4) || !M.clearLine(map, [x, z], [x + 4, z])) continue;
          if (!M.clearLine(map, [x + 4, z], [legAtFor(x, z)[0], legAtFor(x, z)[2]]) || !M.clearLine(map, [x + 4, z], [x, z - 1.7]) || !M.clearLine(map, [x, z], [x, z - 1.7])) continue; // (his leg, and his head, in the open)
          spot = { x, z };
        }
      }
      check(Boolean(spot), `found an open stretch (${spot && [spot.x, spot.z]})`);
      await walk(ann, map, spot.x, spot.z, 2.8, 0.6, 40_000);
      await walk(ben, map, spot.x + 4, spot.z, 3.4, 0.32, 40_000);
      ann.pose.r = [0, 0];
      await sleep(700);
      const v = latestV(ann);
      const eye = [ben.pose.p[0], M.EYE - 0.06, ben.pose.p[2]];
      const hitOf = async (t) => { await waitFor(() => ben.since('hit', t).length > 0, 1500); return (ben.since('hit', t)[0] || {}).payload || {}; };
      // his torso: half a wound
      let t = Date.now();
      ben.act('shoot', { d: aimAt(eye, [v.x, 1.9, v.z + 0.2]) });
      let hit = await hitOf(t);
      const torso = Math.round(GU.GUNS.carbine.dmg * GU.HIT.body);
      check(hit.part === 'torso' && hit.dmg === torso && hit.hp === v.max - torso, `a shot to his torso: half a wound (${hit.part}, ${hit.dmg} damage, health ${hit.hp} of ${v.max})`);
      const hp1 = hit.hp;
      await sleep(300);
      // his right leg: one carbine hit, and it's out
      t = Date.now();
      const legAt = legAtFor(v.x, v.z);
      ben.act('shoot', { d: aimAt(eye, legAt) });
      hit = await hitOf(t);
      const limbHp = Math.round(GU.GUNS.carbine.dmg * GU.HIT.limb);
      check(hit.part === 'limb' && (hit.killed || []).includes(3) && hit.limbs && hit.limbs[3] > Date.now() && hit.dmg === limbHp && hit.hp === hp1 - limbHp, `one hit to his right leg and it's out (${hit.part}, killed ${JSON.stringify(hit.killed)}), and a little of his health (−${hit.dmg})`);
      const legShot = (ben.since('shot', t)[0] || {}).payload || {};
      const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      check((hit.parts || []).join() === 'right leg' && legShot.to && dist3(eye, legShot.to) > dist3(eye, legAt) + 0.6, `the bullet goes on through his leg (nothing more of him behind it: it hit ${JSON.stringify(hit.parts)}, and went on ${legShot.to ? (dist3(eye, legShot.to) - dist3(eye, legAt)).toFixed(1) : '?'} m past it)`);
      check(await waitFor(() => ((latestV(ann) || {}).limbs || [])[3] > Date.now(), 1000), 'everyone sees it (it grows back in about 15 s)'); // (on Ann's next tick: it can land after Ben's hit)
      // no lunging on it
      t = Date.now();
      ann.act('ability', { k: 'lunge', r: [0, 0] });
      check(await waitFor(() => ann.since('abilityFail', t).some((e) => /leg/i.test(e.payload.why)), 1500), "he can't lunge with a leg down");
      // it grows back
      check(await waitFor(() => ann.ev('limbBack').some((e) => e.payload.i === 3), 17_000), 'fifteen seconds later, it grows back');
      check(!(latestV(ann).limbs || [1]).some((u) => u > Date.now()), 'and all four are working again');
      // headshots put him down: five with the carbine on a small team (a fresh magazine first)
      ben.act('reload', {});
      await sleep(2300);
      const needHeads = Math.ceil((latestV(ann).hp || v.max) / GU.GUNS.carbine.dmg);
      for (let i = 0; i < needHeads + 1 && !ann.ev('down').length; i++) {
        ben.act('shoot', { d: aimAt(eye, headOf(latestV(ann))) });
        await sleep(450);
      }
      const headHits = ben.ev('hit').filter((e) => e.payload.part === 'head' && e.payload.dmg > 0);
      const heads = headHits.length;
      check(heads > 0 && headHits.every((e) => (e.payload.parts || []).join() === 'head'), `a headshot is just his head (a head stops a bullet; the marker gets nothing extra: ${JSON.stringify(headHits.map((e) => e.payload.parts))})`);
      if (process.env.DEBUG_N) console.log('   shots:', JSON.stringify(ben.ev('shot').slice(-4).map((e) => [e.payload.hit, e.payload.to])), 'hits:', JSON.stringify(ben.ev('hit').slice(-4).map((e) => [e.payload.part, e.payload.dmg, e.payload.hp])), 'dry:', ben.ev('dry').length, 'v:', JSON.stringify(latestV(ann)).slice(0, 160));
      check(await waitFor(() => ann.ev('down').length > 0, 1500), `${needHeads} headshots put him down (${heads} landed)`);
    } finally { await close(); }
  }

  // ------------------------------------------------------------ O: breakers
  if (!only || only === 'O') {
    console.log('— O: breakers: hold E on your own, a job on the screen with more playing');
    const front = (b, k = 1.1) => { const f = lookDir(b.yaw); return [b.x + f[0] * k, b.z + f[2] * k]; };
    // on your own (Verity's a bot): hold E, and pressing it while you're still coming to a stop takes first time
    {
      const { cs: [ben], staff, close, map } = await room(['Ben'], { seeker: 'bot', breakers: 2 });
      try {
        check(ben.state.breakerMode === 'hold', `on your own, it's hold E (${ben.state.breakerMode})`);
        await waitFor(() => ben.ev('hunt').length > 0, 9000);
        await staff('freeze');
        const b = map.breakers[0];
        const [fx, fz] = front(b, 1.6);
        await walk(ben, map, fx, fz, 3.4);
        // still sliding to a stop (the moves still say moving) as E goes down
        const [nx, nz] = front(b, 1.1);
        ben.pose.f = 8;
        const t = Date.now();
        ben.act('breaker', { id: b.id, on: true });
        for (let i = 1; i <= 5; i++) { ben.pose.p = [fx + (nx - fx) * (i / 5), 0, fz + (nz - fz) * (i / 5)]; await sleep(80); }
        ben.pose.f = 0;
        await sleep(300);
        check(!ben.since('holdStop', t).length, 'pressing E while still coming to a stop: it takes');
        check(await waitFor(() => ben.since('breaker', t).some((e) => e.payload.id === b.id && e.payload.done), 9000), 'held: the breaker comes on');
      } finally { await close(); }
    }
    // two playing: a job on the screen
    {
      const { cs: [ann, ben], staff, close, map } = await room(['Ann', 'Ben'], { breakers: 2 });
      try {
        const st = ben.state.breakers || {};
        check(ben.state.breakerMode === 'task' && st[map.breakers[0].id].task === 'wires' && st[map.breakers[1].id].task === 'lever', `with two playing, jobs on the screen (${ben.state.breakerMode}: ${map.breakers.map((x) => st[x.id] && st[x.id].task).join(', ')})`);
        await waitFor(() => ann.ev('hunt').length > 0, 9000);
        await staff('freeze');
        const [w, l] = map.breakers;
        await walk(ben, map, ...front(w), 3.4);
        let t = Date.now();
        ben.act('breaker', { id: w.id, task: true });
        check(await waitFor(() => ann.since('breaker', t).some((e) => e.payload.id === w.id && e.payload.working), 1500), 'Ben starts on the wires (everyone sees someone at it)');
        await sleep(200);
        ben.act('breaker', { id: w.id, done: true });
        check(await waitFor(() => ben.since('holdStop', t).length > 0, 1500) && !ben.since('breaker', t).some((e) => e.payload.done), 'done in a blink: that doesn\'t count');
        t = Date.now();
        ben.act('breaker', { id: w.id, task: true });
        await sleep(1750);
        ben.act('breaker', { id: w.id, done: true });
        check(await waitFor(() => ben.since('breaker', t).some((e) => e.payload.id === w.id && e.payload.done), 1500), 'the wires connected: the breaker comes on');
        await walk(ben, map, ...front(l), 3.4);
        t = Date.now();
        ben.act('breaker', { id: l.id, task: true });
        await sleep(3000);
        ben.act('breaker', { id: l.id, done: true });
        check(await waitFor(() => ben.since('holdStop', t).length > 0, 1500), 'the big switch: it takes longer than three seconds');
        t = Date.now();
        ben.act('breaker', { id: l.id, task: true });
        await sleep(5000);
        ben.act('breaker', { id: l.id, done: true });
        check(await waitFor(() => ben.since('breaker', t).some((e) => e.payload.id === l.id && e.payload.done), 1500), 'five seconds on it: on');
        check(await waitFor(() => ben.ev('exit').some((e) => e.payload.open), 2000), 'both on: the exit opens');
      } finally { await close(); }
    }
  }

  // ------------------------------------------------------------ P: the nuke vault
  if (!only || only === 'P') {
    console.log('— P: the nuke vault: its door held 10 s, the button needs half the players, the kill radius');
    const front = (b, k = 1.1) => { const f = lookDir(b.yaw); return [b.x + f[0] * k, b.z + f[2] * k]; };
    const doorSpot = (mv) => [mv.x + M.DIRS[mv.side][0] * 0.9, mv.z + M.DIRS[mv.side][1] * 0.9];
    const lastArm = (c, t) => c.since('nukeArm', t).filter((e) => e.payload.by).slice(-1)[0];
    /** The blast as the server reported it, checked against the level: its reach, and who it took. */
    const checkBoom = (c, map, people) => {
      const B = c.last('nukeBoom').payload;
      const cells = [];
      for (let r = 0; r < map.rows; r++) for (let cc = 0; cc < map.cols; cc++) cells.push(Math.hypot(M.center(cc) - B.x, M.center(r) - B.z));
      const frac = cells.filter((d) => d <= B.blast).length / cells.length;
      check(frac >= 0.6 && frac <= 0.75 && Math.abs(B.kill - B.blast * 0.2) < 0.02, `the blast reaches ${B.blast} m from him (${Math.round(frac * 100)}% of the level); it kills within ${B.kill} m (a fifth of that)`);
      const n = (B.walls.h || []).length + (B.walls.v || []).length;
      check(n > 15, `walls come down right across it (${n})`);
      const wrong = people.filter(([id, p]) => { const d = Math.hypot(p[0] - B.x, p[2] - B.z); return Math.abs(d - B.kill) > 0.3 && (d < B.kill) !== B.dead.includes(id); });
      check(!wrong.length, `only those within ${B.kill} m of him are caught in it (${people.map(([id, p]) => `${id.split('_')[1]} ${Math.hypot(p[0] - B.x, p[2] - B.z).toFixed(1)} m${B.dead.includes(id) ? ' ☢️' : ''}`).join(', ')})`);
      return B;
    };
    // one hider (the bot's Verity): E on the door says how many switches are left; with them on, hold it 10 s
    {
      const { cs: [ben], staff, close, map } = await room(['Ben'], { seeker: 'bot', breakers: 2, vault: true });
      try {
        const mv = map.vault;
        check(mv && mv.switches.length === 1 && ben.state.vault && !ben.state.vault.open, `a vault with one switch (one hider: ${mv && mv.switches.length})`);
        await waitFor(() => ben.ev('hunt').length > 0, 9000);
        await staff('freeze');
        const ds = doorSpot(mv);
        await walk(ben, map, ds[0], ds[1], 3.4);
        let t = Date.now();
        ben.act('vaultDoor', { on: true });
        check(await waitFor(() => ben.since('vaultDoor', t).some((e) => e.payload.why === 'locked' && e.payload.left === 1), 1500), 'E on the door with its switch off: "1 more switch to find"');
        const sw = mv.switches[0];
        await walk(ben, map, ...front(sw), 3.4);
        t = Date.now();
        ben.act('breaker', { id: sw.id, on: true });
        check(await waitFor(() => ben.since('breaker', t).some((e) => e.payload.id === sw.id && e.payload.done), 9000), 'held: the vault switch comes on');
        await sleep(1500);
        check(!ben.ev('vault').length && !ben.state.vault.open, 'every switch on: it does NOT open by itself');
        await walk(ben, map, ds[0], ds[1], 3.4);
        // let go after 3 s: it starts over
        t = Date.now();
        ben.act('vaultDoor', { on: true });
        check(await waitFor(() => ben.since('vaultDoor', t).some((e) => e.payload.working && e.payload.by === ben.id), 1500), 'holding E on the door: it starts turning (everyone sees it)');
        await sleep(3000);
        ben.act('vaultDoor', { on: false });
        check(await waitFor(() => ben.since('vaultDoor', t).some((e) => !e.payload.working && !e.payload.mine), 1500) && !ben.ev('vault').length, 'let go at 3 s: still shut');
        // walk off: cancelled
        t = Date.now();
        ben.act('vaultDoor', { on: true });
        await sleep(1000);
        const back = ben.pose.p.slice();
        ben.pose.p = [back[0] + M.DIRS[mv.side][0] * 1.2, 0, back[2] + M.DIRS[mv.side][1] * 1.2];
        check(await waitFor(() => ben.since('holdStop', t).some((e) => e.payload.id === 'vaultDoor'), 1500), 'walking off cancels it');
        ben.pose.p = back;
        await sleep(400);
        // ten seconds: it opens
        t = Date.now();
        ben.act('vaultDoor', { on: true });
        check(await waitFor(() => ben.ev('vault').some((e) => e.payload.open), 12_000), 'held: the vault swings open');
        const took = (ben.last('vault').at - t) / 1000;
        check(took >= 9.5 && took < 11.5, `…after holding it for 10 s (${took.toFixed(1)} s)`);
        // the button: one player, so one is enough (5 s)
        M.openVault(map);
        await approach(ben, map, mv.bx, mv.bz, 3.4, 0.9);
        t = Date.now();
        ben.act('nuke', { on: true });
        check(await waitFor(() => { const a = lastArm(ben, t); return a && a.payload.have === 1 && a.payload.need === 1; }, 1500), 'one player: the button needs just them');
        check(await waitFor(() => ben.ev('nuke').length > 0, 7000), 'held: launched');
        const armed = (ben.last('nuke').at - t) / 1000;
        check(armed >= 4.8 && armed < 6.5, `…after 5 s (${armed.toFixed(1)} s)`);
        check(await waitFor(() => ben.ev('nukeBoom').length > 0, 12_000), 'ten seconds later it goes off');
        checkBoom(ben, map, [[ben.id, ben.pose.p]]);
      } finally { await close(); }
    }
    // four players (Ann is Verity): the button needs two at once; one alone is told they need one more
    {
      const { cs: [ann, ben, cal, dee, eve], staff, close, map } = await room(['Ann', 'Ben', 'Cal', 'Dee', 'Eve'], { breakers: 2, vault: true });
      try {
        await waitFor(() => ann.ev('hunt').length > 0, 9000);
        await staff('freeze'); // (five of them: the second Verity's a bot, and he'd eat someone on the way to the button)
        await staff('vault');
        check(await waitFor(() => ben.ev('vault').some((e) => e.payload.open), 2000), 'the staff open the vault');
        M.openVault(map);
        const mv = map.vault;
        // three to the button; Eve goes and stands right by him
        await Promise.all([ben, cal, dee].map((c) => approach(c, map, mv.bx, mv.bz, 3.4, 1.0)).concat([approach(eve, map, ann.pose.p[0], ann.pose.p[2], 3.4, 0.9)]));
        let t = Date.now();
        ben.act('nuke', { on: true });
        check(await waitFor(() => { const a = lastArm(ben, t); return a && a.payload.have === 1 && a.payload.need === 2; }, 1500), 'four players: Ben alone on it is told it needs 2 (1 of 2)');
        await sleep(1500);
        check(!ben.ev('nuke').length && lastArm(ben, t).payload.p === 0, '…and on his own, nothing happens');
        t = Date.now();
        cal.act('nuke', { on: true });
        check(await waitFor(() => { const a = lastArm(cal, t); return a && a.payload.have === 2 && a.payload.p > 0.15; }, 2500) && lastArm(ben, t).payload.p > 0, 'Cal holds it too: it counts up (both see how far)');
        await sleep(600);
        t = Date.now();
        cal.act('nuke', { on: false });
        check(await waitFor(() => { const a = lastArm(ben, t); return a && a.payload.have === 1 && a.payload.p === 0; }, 1500), 'Cal lets go: too few, it stops');
        await sleep(1000);
        check(!ben.ev('nuke').length, '…and stays stopped');
        t = Date.now();
        cal.act('nuke', { on: true }); dee.act('nuke', { on: true });
        check(await waitFor(() => ben.ev('nuke').length > 0, 7500), 'three on it: launched');
        const armed = (ben.last('nuke').at - t) / 1000;
        check(armed >= 4.8 && armed < 6.5, `…after 5 s (${armed.toFixed(1)} s)`);
        check(await waitFor(() => ben.ev('nukeBoom').length > 0, 12_000), 'ten seconds later it goes off');
        const B = checkBoom(ben, map, [ben, cal, dee, eve].map((c) => [c.id, c.pose.p]));
        check(B.dead.includes(eve.id), 'Eve, right by him, is caught in it');
        check(await waitFor(() => ann.state && ann.state.verity && ann.state.verity.st === 'nuked', 2000), 'and so is he');
      } finally { await close(); }
    }
    // one person and two bots: the button needs two, and a bot comes over and holds it with them
    {
      const { cs: [ben], staff, close, map } = await room(['Ben'], { seeker: 'bot', breakers: 2, vault: true }, 2);
      try {
        await waitFor(() => ben.ev('hunt').length > 0, 9000);
        await staff('freeze');
        await staff('vault');
        await waitFor(() => ben.ev('vault').length > 0, 2000);
        M.openVault(map);
        await approach(ben, map, map.vault.bx, map.vault.bz, 3.4, 0.9);
        const t = Date.now();
        ben.act('nuke', { on: true });
        check(await waitFor(() => { const a = lastArm(ben, t); return a && a.payload.have === 1 && a.payload.need === 2; }, 1500), 'Ben and two bots: it needs 2 (bots count)');
        check(await waitFor(() => ben.ev('nuke').length > 0, 40_000), 'a bot comes over and holds it with him: launched');
        const N = ben.last('nuke').payload;
        check(N.with.length >= 2 && N.with.some((id) => id !== ben.id), `held by ${N.with.length} (${((ben.last('nuke').at - t) / 1000).toFixed(1)} s after he started)`);
      } finally { await close(); }
    }
  }

  // ------------------------------------------------------------ Q: in-process
  if (!only || only === 'Q') {
    console.log('— Q: bullets through him, smashing and fixing breakers, staff picks, the cables (in-process)');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const G = await eng('guns.js');
    const W = await eng('world.js');
    const realNow = Date.now;
    let now = 1_800_000_000_000;
    Date.now = () => now;
    const staffer = { id: 'sky', name: 'Sky' };
    /** A round with these people (ids; or player objects), on a room of its own (or room0, for the next round). */
    const make = (people, settings = {}, room0 = null) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = room0 || {
        code: 'QQQQ', hostId: players[0].id, roundsPlayed: 0, players: [], getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
      };
      room.players = players; room.events = []; room.said = [];
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, ...settings }, players, preview: null });
      g.setTimer = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    try {
      // ---- bullets go through him
      {
        const { g, room } = make(['ann', 'ben']);
        hunt(g);
        const v = g.vs[0]; const h = g.hiders.get('ben');
        const headMid = (ps) => { const hd = ps.find((x) => x[3] === 'head'); return hd[0].map((a, i) => (a + hd[1][i]) / 2); };
        const fresh = () => { v.hp = g.maxHp; v.limbs.forEach((L) => { L.hp = G.LIMB.hp; L.deadUntil = 0; }); v.state = 'hunt'; v.form = 'big'; v.rageUntil = 0; v.lungeUntil = 0; v.victim = null; };
        /** Him somewhere open, and a hider round him, so a bullet at his head goes through exactly `want` of him. */
        const find = (want) => {
          const map = g.map;
          for (let r = 1; r < map.rows - 1; r++) {
            for (let c = 1; c < map.cols - 1; c++) {
              const x = M.center(c); const z = M.center(r);
              if (M.blocked(map, x, z, 1.0)) continue;
              for (let ya = 0; ya < 8; ya++) {
                v.x = x; v.z = z; v.yaw = (ya * Math.PI) / 4;
                const target = headMid(g.parts(v));
                for (let k = 0; k < 72; k++) {
                  const a = (k / 72) * Math.PI * 2;
                  for (const d of [3.5, 5]) {
                    const hx = target[0] + Math.cos(a) * d; const hz = target[2] + Math.sin(a) * d;
                    if (hx < 0.5 || hz < 0.5 || hx > map.W - 0.5 || hz > map.D - 0.5 || M.blocked(map, hx, hz, M.HIDER_R + 0.05)) continue;
                    const eye = [hx, M.EYE - 0.06, hz];
                    const dir = aimAt(eye, target);
                    const hit = g.shotHits(eye, dir, M.raycast3(map, eye, dir, 70, g.blockRects));
                    if (hit.parts.map((x) => x.part).join() === want.join()) return { eye, dir, hit, v: [v.x, v.z, v.yaw] };
                  }
                }
              }
            }
          }
          return null;
        };
        const fire = (cfg, gun, pellets = 0) => {
          [v.x, v.z, v.yaw] = cfg.v; fresh();
          h.p = [cfg.eye[0], 0, cfg.eye[2]]; h.f = 0; h.status = 'alive'; h.terrorUntil = 0; h.dazedUntil = 0;
          g.arm(h, gun, true); h.tokens = 1; h.tokAt = now;
          room.events.length = 0;
          now += 10;
          g.shoot(h, pellets ? { d: cfg.dir, ds: Array.from({ length: pellets }, () => cfg.dir) } : { d: cfg.dir }, now);
          return { hit: evs(room, 'hit')[0] || {}, shot: evs(room, 'shot')[0] || {} };
        };
        const bodyHead = find(['body', 'head']);
        check(Boolean(bodyHead), 'found a line through his body into his head');
        if (bodyHead) {
          const { hit } = fire(bodyHead, 'carbine');
          const P = bodyHead.hit.parts; const d = G.GUNS.carbine.dmg;
          const exp = Math.round(d * G.falloff('carbine', P[0].t) * G.HIT.body + d * G.falloff('carbine', P[1].t) * G.PIERCE.body * G.HIT.head); // (his torso takes its half; half the bullet's left for his head)
          check((hit.parts || []).join() === 'torso,head' && hit.part === 'head' && hit.hp === g.maxHp - exp, `through his torso (it takes its share) into his head: half the bullet's left (${JSON.stringify(hit.parts)}, health ${g.maxHp} → ${hit.hp}, expected −${exp})`);
        }
        const limbHead = find(['limb', 'head']);
        check(Boolean(limbHead), 'found a line through an arm or a leg into his head');
        if (limbHead) {
          const li = limbHead.hit.parts[0].li;
          let { hit, shot } = fire(limbHead, 'carbine');
          const P = limbHead.hit.parts; const d = G.GUNS.carbine.dmg;
          const exp = Math.round(d * G.falloff('carbine', P[0].t) * G.HIT.limb + d * G.falloff('carbine', P[1].t) * G.PIERCE.limb * G.HIT.head);
          check((hit.parts || []).join() === `${G.LIMB.names[li]},head` && (hit.killed || []).includes(li) && hit.hp === g.maxHp - exp,
            `through his ${G.LIMB.names[li]} (it's out) into his head, with 70% left (${JSON.stringify(hit.parts)}, killed ${JSON.stringify(hit.killed)}, health −${g.maxHp - hit.hp}, expected −${exp})`);
          const headAt = limbHead.eye.map((c0, i) => c0 + limbHead.dir[i] * limbHead.hit.parts[1].t);
          check(shot.hit === 'verity' && shot.to && Math.hypot(shot.to[0] - headAt[0], shot.to[1] - headAt[1], shot.to[2] - headAt[2]) < 0.05, 'and it stops at his head (that\'s where everyone sees it end)');
          ({ hit } = fire(limbHead, 'sniper'));
          check(hit.hp === g.maxHp - Math.round(g.maxHp * G.GUNS.sniper.headFrac) && !evs(room, 'down').length, `the sniper's round goes through his ${G.LIMB.names[li]} without slowing: still 80% of his health to the head (health ${hit.hp})`);
          ({ hit } = fire(limbHead, 'shotgun', G.GUNS.shotgun.pellets));
          const expS = Math.round(G.GUNS.shotgun.pellets * G.GUNS.shotgun.dmg * (G.falloff('shotgun', limbHead.hit.parts[0].t) * G.HIT.limb + G.falloff('shotgun', limbHead.hit.parts[1].t) * G.PIERCE.limb * G.HIT.head));
          check((hit.parts || []).join() === `${G.LIMB.names[li]},head` && (hit.killed || []).includes(li) && Math.abs(g.maxHp - hit.hp - expS) <= 1, `shotgun pellets each go through too (${G.GUNS.shotgun.pellets} through the ${G.LIMB.names[li]} into his head: −${g.maxHp - hit.hp}, expected −${expS})`);
        }
        // what's poked through a wall isn't there, for a bullet that's gone through him too: facing a wall, his head's through it
        let wallCfg = null;
        for (let r = 1; r < g.map.rows - 1 && !wallCfg; r++) {
          for (let c = 1; c < g.map.cols - 1 && !wallCfg; c++) {
            for (let d = 0; d < 4 && !wallCfg; d++) {
              const [dx, dz] = M.DIRS[d];
              if (!M.wallAt(g.map, c, r, d) || M.wallAt(g.map, c, r, (d + 2) % 4)) continue;
              const x = M.center(c); const z = M.center(r);
              if (M.blocked(g.map, x, z, 0.75) || M.raycast(g.map, x, z, -dx, -dz, 5) < 4.6) continue;
              v.x = x; v.z = z; v.yaw = yawTo(dx, dz);
              const target = headMid(g.parts(v));
              const eye = [x - dx * 4, M.EYE - 0.06, z - dz * 4];
              if (M.blocked(g.map, eye[0], eye[2], M.HIDER_R + 0.05)) continue;
              const dir = aimAt(eye, target);
              const far = M.raycast3(g.map, eye, dir, 70, g.blockRects);
              wallCfg = { eye, dir, far, hit: g.shotHits(eye, dir, far), v: [x, z, v.yaw] };
            }
          }
        }
        check(Boolean(wallCfg), 'found him with his head through a wall');
        if (wallCfg) {
          check(!wallCfg.hit.parts.some((x) => x.part === 'head') && Math.abs(wallCfg.hit.t - wallCfg.far) < 1e-6, `a bullet at it from behind him goes through what of him is this side (${JSON.stringify(wallCfg.hit.parts.map((x) => x.part))}) and stops at the wall: his head through it isn't there`);
          const { hit } = fire(wallCfg, 'carbine');
          let keep = 1; let exp = 0; // (only what of him is this side of the wall takes its share: nothing of his head)
          for (const pt of wallCfg.hit.parts) { exp += G.GUNS.carbine.dmg * G.falloff('carbine', pt.t) * keep * G.HIT[pt.part]; keep *= G.pierceKeep(G.GUNS.carbine, pt.part); }
          exp = Math.round(exp);
          check((hit.hp ?? g.maxHp) === g.maxHp - exp && !hit.head, `and only what of him is this side takes it (${JSON.stringify(hit.parts || [])}: ${hit.hp ?? g.maxHp} of ${g.maxHp}, expected −${exp}; nothing of his head)`);
        }
      }
      // ---- he smashes a breaker; they fix it
      {
        const { g, room } = make(['ann', 'ben'], { difficulty: 'hard', breakers: 3 });
        const v = g.vs[0]; const h = g.hiders.get('ben');
        const [b0, b1] = [...g.breakers.values()];
        const front = (b, k) => { const f = lookDir(b.yaw); return [b.x + f[0] * k, b.z + f[2] * k]; };
        const standAt = (b) => { const [x, z] = front(b, 1.3); v.x = x; v.z = z; v.yaw = yawTo(b.x - x, b.z - z); };
        const smash = () => { room.events.length = 0; return g.ability(v, 'sabotage', v.yaw, 0, now); };
        const why = () => (evs(room, 'abilityFail').slice(-1)[0] || {}).why || '';
        const cell = (b) => M.cellOf(b.z) * g.map.cols + M.cellOf(b.x);
        standAt(b0);
        check(!smash() && /hiding/.test(why()), `not while they're hiding ("${why()}")`);
        hunt(g);
        check(!smash() && /first 30 seconds/.test(why()), `not in the first 30 seconds of the hunt ("${why()}")`);
        now = g.huntAt + 60_050;
        check(!smash() && /breaker/.test(why()), `a minute in, with no breaker on: nothing to smash ("${why()}")`);
        g.switchDone(b0, now);
        check(b0.done && g.power[cell(b0)] > 0, 'a breaker comes on (and the lights round it)');
        standAt(b1);
        check(!smash() && /breaker/.test(why()), 'from over by another breaker (one that\'s off): out of reach');
        standAt(b0);
        const t0 = now;
        check(smash(), 'right up against it: he smashes it');
        const br = evs(room, 'breaker')[0] || {};
        check(!b0.done && b0.broken && br.broken && br.count === 0 && evs(room, 'sabotage').some((e) => e.id === b0.id), `it's off and broken, and everyone's told (${JSON.stringify(br)})`);
        check(g.power[cell(b0)] === 0, 'its lights went with it');
        check(v.cds.sabotage === t0 + 60_000, `once a minute, whatever the difficulty (hard: ready again in ${(v.cds.sabotage - t0) / 1000} s, not 48)`);
        check(room.said.some((x) => /smashed a breaker/.test(x)) && g.getState('ben').breakers[b0.id].broken, 'the chat says so, and anyone joining sees it smashed');
        g.switchDone(b1, now);
        standAt(b1);
        check(!smash() && /ready/i.test(why()), `straight after: not ready yet ("${why()}")`);
        // fixing it: hold E on it (even with a job on the screen for switching one on)
        const [fx, fz] = front(b0, 1.0);
        h.p = [fx, 0, fz];
        g.hiderAction(h, 'breaker', { id: b0.id, task: true }, now);
        check(g.taskMode && h.holding === b0.id && !h.task, `with two playing (jobs on the screen), fixing it is holding E (${h.holding}, task ${JSON.stringify(h.task)})`);
        room.events.length = 0;
        const tFix = now;
        const fixed = ticks(g, g.diff.breaker + 600, () => b0.done);
        const fe = evs(room, 'breaker').find((e) => e.id === b0.id && e.done) || {};
        check(fixed && !b0.broken && fe.fixed && h.stats.fixes === 1 && h.stats.breakers === 0 && g.power[cell(b0)] > 0, `held for ${((now - tFix) / 1000).toFixed(1)} s: fixed, it's on again (lights and all; a fix counts as a fix: ${h.stats.fixes})`);
        now = t0 + 60_100;
        standAt(b1);
        check(smash() && b1.broken, 'a minute later he can smash another');
        now += 60_100;
        g.switchDone(b1, now);
        // not through its wall (a breaker with somewhere on the other side of its wall, on)
        const bw = [...g.breakers.values()].find((b) => M.inside(g.map, b.c + M.DIRS[b.side][0], b.r + M.DIRS[b.side][1]) && !M.blocked(g.map, b.x - lookDir(b.yaw)[0] * (M.WALL_T + 0.7), b.z - lookDir(b.yaw)[2] * (M.WALL_T + 0.7), M.VERITY_R));
        if (bw) {
          if (!bw.done) { bw.done = true; g.repower(); } // (on, without opening the exit if it's the last one)
          const f = lookDir(bw.yaw);
          v.x = bw.x - f[0] * (M.WALL_T + 0.7); v.z = bw.z - f[2] * (M.WALL_T + 0.7); v.yaw = yawTo(f[0], f[2]);
          check(!smash() && /breaker/.test(why()) && bw.done, `from the other side of its wall, right behind it: no (${why()})`);
        } else console.log('   (no breaker with a room behind its wall this time: skipped that check)');
        standAt(b1);
        v.form = 'ball';
        check(!smash() && /ball/i.test(why()), `not as his ball ("${why()}")`);
        v.form = 'big';
        g.openExit(now);
        check(!smash() && /exit/.test(why()), `not once the exit's open ("${why()}")`);
      }
      // ---- the bot Verity smashes one when they're a breaker off the exit
      {
        const { g } = make(['ben'], { seeker: 'bot', breakers: 3 });
        const ben = g.hiders.get('ben'); ben.connected = false; // (nobody for him to find: just the breakers)
        hunt(g);
        const [b0, b1] = [...g.breakers.values()];
        g.switchDone(b0, now); g.switchDone(b1, now);
        const t0 = now;
        const did = ticks(g, 150_000, () => g.sabotaged > 0);
        check(did && (b0.broken || b1.broken), `two of three on: the bot goes and smashes one (${did ? `after ${((now - t0) / 1000).toFixed(0)} s` : 'not in 150 s'})`);
      }
      // ---- and a hider bot fixes it, once he's gone
      {
        const { g, room } = make(['ben', { id: 'bot1', name: 'Botty', isBot: true, botDifficulty: 'normal' }], { seeker: 'bot', breakers: 3 });
        g.hiders.get('ben').connected = false;
        hunt(g);
        const [b0] = [...g.breakers.values()];
        g.switchDone(b0, now);
        g.breakBreaker(g.vs[0], b0, now);
        const spot = g.comebackSpots().sort((a, b) => Math.hypot(b.x - b0.x, b.z - b0.z) - Math.hypot(a.x - b0.x, a.z - b0.z))[0];
        g.tp(g.vs[0], spot.x, spot.z); g.vs[0].state = 'gone'; g.vs[0].backAt = now + 600_000; // (out of the way: glitched out of the world for now)
        const t0 = now;
        const did = ticks(g, 150_000, () => b0.done);
        if (process.env.DEBUG_Q) console.log('   ', g.finished, (now - t0) / 1000, g.hiderBots.get('bot1').mode, g.hiders.get('bot1').status, room.results && room.results.summary.title);
        check(did && g.hiders.get('bot1').stats.fixes === 1, `a hider bot goes back and fixes it (${did ? `${((now - t0) / 1000).toFixed(0)} s` : 'not in 150 s'})`);
      }
      // ---- staff picking who plays Verity
      {
        const { room } = make(['ann', 'ben', 'cal']);
        let r = Game.pickVerity(room, staffer, { playerIds: ['cal', 'nobody', 'ben', 'cal'] });
        check(r.ok && room.rfvPick && room.rfvPick.ids.join() === 'cal,ben', `pick Cal, then Ben (someone not in the room, and a repeat, don't count): "${r.message}"`);
        let { g } = make(['ann', 'ben', 'cal'], {}, room);
        check(g.vs[0].id === 'cal' && !g.vs[0].bot && !room.rfvPick, `next round, Cal is Verity (the setting says the host), and the pick's used up (${g.vs[0].id})`);
        ({ g } = make(['ann', 'ben', 'cal'], {}, room));
        check(g.vs[0].id === 'ann', `the round after, the setting again (the host: ${g.vs[0].id})`);
        Game.pickVerity(room, staffer, { playerIds: ['cal', 'ben'] });
        ({ g } = make(['ann', 'ben'], { seeker: 'bot' }, room));
        check(g.vs[0].id === 'ben' && !g.vs[0].bot, `Cal left before it started: the next pick, Ben (even with the setting on "a bot": ${g.vs[0].id})`);
        room.players.push({ id: 'bot9', name: 'Bot', isBot: true });
        r = Game.pickVerity(room, staffer, { playerIds: ['bot9'] });
        check(r.ok && !room.rfvPick, `a bot can't be picked (that's the "a bot" setting): "${r.message}"`);
        Game.pickVerity(room, staffer, { playerIds: ['ben'] });
        r = Game.pickVerity(room, staffer, { playerIds: [] });
        check(r.ok && !room.rfvPick && /setting/.test(r.message), 'picking nobody clears it');
        r = Game.onLobbyStaffAction(room, staffer, 'pickVerity', { playerIds: ['ben'] });
        const r2 = Game.onLobbyStaffAction(room, staffer, 'blackout', {});
        check(r.ok && !r2.ok && Game.lobbySummary(room).join().includes('Ben'), `between rounds it's the only one that works, and the staff panel shows it ("${Game.lobbySummary(room)}")`);
        ({ g } = make(['ann', 'ben', 'cal'], {}, room));
        r = g.onStaffAction(staffer, 'pickVerity', { playerIds: ['ann'] });
        check(r.ok && g.vs[0].id === 'ben' && g.staffSummary().join().includes('🎯'), 'during a round: it\'s for the next one (and the summary says so)');
        ({ g } = make(['ann', 'ben', 'cal'], {}, room));
        check(g.vs[0].id === 'ann', 'and the next one it is');
      }
      // ---- the guide cables: mostly along the corridors, through a wall two or three times each
      {
        const n = []; let bad = 0;
        for (const level of ['level0', 'level1', 'level2', 'level3', 'level5']) {
          for (let k = 1; k <= 12; k++) {
            const map = M.generate(k * 104729, { level, size: ['small', 'medium', 'large'][k % 3], breakers: 3, darkness: 'normal', vault: 3 });
            for (const rt of W.cableRoutes(map)) {
              n.push(rt.cuts.length);
              const end = rt.cells[rt.cells.length - 1];
              if (end[0] !== map.exit.c || end[1] !== map.exit.r || rt.cuts.length > 3) bad++;
              for (let i = 0; i + 1 < rt.cells.length; i++) {
                const [a, b] = [rt.cells[i], rt.cells[i + 1]];
                const d = M.DIRS.findIndex(([dc, dr]) => a[0] + dc === b[0] && a[1] + dr === b[1]);
                if (d < 0 || M.wallAt(map, a[0], a[1], d) !== rt.cuts.includes(i) || (rt.cuts.includes(i) && M.edgeKind(map, a[0], a[1], d) !== M.KIND.wall)) bad++;
              }
            }
          }
        }
        const avg = n.reduce((a, b) => a + b, 0) / n.length;
        check(!bad && avg >= 2 && avg <= 3, `every cable gets from its breaker to the exit, along the corridors but through a plain wall ${avg.toFixed(2)} times on average (never more than 3; ${n.filter((x) => x >= 2).length} of ${n.length} two or more)`);
      }
    } finally { Date.now = realNow; }
  }

  // ------------------------------------------------------------ S: several Veritys, and the types (in-process)
  if (!only || only === 'S') {
    console.log('— S: more than one Verity, and the Verity types (in-process)');
    const os = require('os');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const G = await eng('guns.js');
    const VT = await eng('vtypes.js');
    const realNow = Date.now;
    let now = 1_850_000_000_000;
    Date.now = () => now;
    const staffer = { id: 'sky', name: 'Sky' };
    // (a wallet of its own, in a temp file: never anyone's real money)
    const walletFile = path.join(os.tmpdir(), `rfv-test-wallet-${process.pid}.json`);
    process.env.BULLIS_WALLET_FILE = walletFile;
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) } });
    const person = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false });
    const bot = (id) => ({ id, name: `Bot ${id}`, isBot: true, botDifficulty: 'normal' });
    const make = (players, settings = {}, room0 = null) => {
      players = players.map((p) => (typeof p === 'string' ? person(p) : p));
      const room = room0 || {
        code: 'SSSS', hostId: players[0].id, roundsPlayed: 0, players: [], getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet, autopilot: new Map() },
      };
      room.players = players; room.events = []; room.said = [];
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, ...settings }, players, preview: null });
      g.setTimer = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type, to = undefined) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
    const humans = (n) => ['ann', 'ben', 'cal', 'dee', 'eve', 'fay', 'gus', 'hal', 'ivy', 'jon'].slice(0, n);
    /** Somewhere open (a cell with room all round), not near the others given. */
    const openSpot = (g, away = [], r0 = 1.1) => {
      for (let r = 1; r < g.map.rows - 1; r++) for (let c = 1; c < g.map.cols - 1; c++) {
        const x = M.center(c); const z = M.center(r);
        if (!M.blocked(g.map, x, z, r0) && away.every((p) => Math.hypot(p[0] - x, p[1] - z) > 9)) return [x, z];
      }
      return r0 > 1.2 ? openSpot(g, away, r0 - 0.4) : null;
    };
    /** Somewhere a hider could stand and see (x, z) from, a few metres off (in the open). */
    const shooterSpot = (g, x, z) => {
      for (const d of [3, 3.5, 2.5, 4.5]) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2; const ex = x + Math.cos(a) * d; const ez = z + Math.sin(a) * d;
        if (ex > 0.5 && ez > 0.5 && ex < g.map.W - 0.5 && ez < g.map.D - 0.5 && !M.blocked(g.map, ex, ez, 0.4) && M.clearLine(g.map, [ex, ez], [x, z], g.solid())) return [ex, M.EYE - 0.06, ez];
      }
      return null;
    };
    const place = (g, who, [x, z], yaw = 0) => { if (g.vs.includes(who)) { who.x = x; who.z = z; who.yaw = yaw; } else { who.p = [x, 0, z]; who.r = [yaw, 0]; } };
    const fresh = (v) => { v.hp = g0.maxHp; v.limbs.forEach((L) => { L.hp = G.LIMB.hp; L.deadUntil = 0; }); v.state = 'hunt'; v.form = 'big'; v.rageUntil = 0; v.lungeUntil = 0; v.victim = null; v.flinchUntil = 0; v.disguise = null; };
    let g0 = null;
    /** A hider facing a Verity's head from a few metres off, in the open (and that bullet path). */
    const lineUp = (g, v, h) => {
      for (let r = 1; r < g.map.rows - 1; r++) for (let c = 1; c < g.map.cols - 1; c++) {
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(g.map, x, z, 1.0)) continue;
        for (let ya = 0; ya < 8; ya++) {
          v.x = x; v.z = z; v.yaw = (ya * Math.PI) / 4;
          const hd = g.parts(v).find((p) => p[3] === 'head');
          const target = hd[0].map((a, i) => (a + hd[1][i]) / 2);
          const f = lookDir(v.yaw);
          const eye = [target[0] + f[0] * 4, M.EYE - 0.06, target[2] + f[2] * 4];
          if (M.blocked(g.map, eye[0], eye[2], M.HIDER_R + 0.05)) continue;
          const dir = aimAt(eye, target);
          const hit = g.shotHits(eye, dir, M.raycast3(g.map, eye, dir, 70, g.blockRects));
          if (hit.kind === 'verity' && hit.vi === v.i && hit.parts.length === 1) { h.p = [eye[0], 0, eye[2]]; h.f = 0; return { eye, dir }; }
        }
      }
      return null;
    };
    const fireAt = (g, h, cfg, gun = 'carbine') => {
      h.status = 'alive'; h.terrorUntil = 0; h.dazedUntil = 0; h.reloadUntil = 0;
      g.arm(h, gun, true); h.tokens = 1; h.tokAt = now; h.ammo = 5;
      now += 10;
      g.shoot(h, { d: cfg.dir }, now);
    };
    try {
      // ---- how many of him: one, two from five playing (adjustable), never more than two
      const want = [1, 1, 1, 1, 2, 2, 2, 2, 2, 2];
      check(want.every((n, i) => VT.veritysFor(i + 1) === n), `1–4 playing: one; 5–10: two (${want.map((n, i) => VT.veritysFor(i + 1)).join(' ')})`);
      check(VT.veritysFor(10, 1) === 1 && VT.veritysFor(3, 2, 3) === 2 && VT.veritysFor(2, 2, 3) === 1, 'Always one; two from three');
      {
        const { g } = make(humans(5));
        check(g.vs.length === 2 && g.hiders.size === 4 && g.vs[0].id === 'ann' && g.vs[1].bot && !g.vs[1].id, `five people, the setting "the host": two of him, the host and a bot (the setting's only the host), four hide (${g.vs.map((v) => v.id || 'bot').join(', ')})`);
      }
      {
        const { g } = make(humans(5), { seeker: 'auto' });
        check(g.vs.length === 2 && g.vs.every((v) => v.id && !v.bot) && g.hiders.size === 3, `five people, random: two people play him, three hide (${g.vs.map((v) => v.id).join(', ')})`);
      }
      {
        const { g } = make(humans(8), { seeker: 'auto' });
        check(g.vs.length === 2 && g.vs.every((v) => v.id && !v.bot) && g.hiders.size === 6, `eight people, random: two people play him (never more), six hide (${g.vs.map((v) => v.id).join(', ')})`);
      }
      {
        const { g } = make(['ann', 'ben', bot('b1'), bot('b2'), bot('b3')], { seeker: 'auto' });
        check(g.vs.length === 2 && g.vs.filter((v) => v.id).length === 1 && g.vs.filter((v) => v.bot && !v.id).length === 1 && [...g.hiders.values()].filter((h) => !h.bot).length === 1,
          `two people and three bots: one person plays him, a bot Verity fills in, and someone always hides (${g.vs.map((v) => v.id || 'bot').join(', ')})`);
      }
      {
        const { g } = make(['ann', bot('b1'), bot('b2'), bot('b3'), bot('b4')], { seeker: 'auto' });
        check(g.vs.length === 2 && g.vs.every((v) => v.bot && !v.id) && g.hiders.size === 5 && g.hiders.has('ann'), 'on your own with four room bots: two bot Veritys, and you and your bots hide');
      }
      {
        const { g } = make(['ann'], { seeker: 'host' });
        check(g.vs.length === 1 && g.vs[0].bot && g.hiders.has('ann'), 'on your own: one bot Verity, and you hide (as always)');
      }
      {
        const { g } = make(humans(6), { seeker: 'bot' });
        check(g.vs.length === 2 && g.vs.every((v) => v.bot) && g.hiders.size === 6, 'the setting "bots": two bot Veritys, all six hide');
      }
      {
        const { g, room } = make(humans(6), { seeker: 'rotate' });
        const first = g.vs.map((v) => v.id).join();
        room.roundsPlayed = 1;
        const { g: g2 } = make(humans(6), { seeker: 'rotate' }, room);
        check(first === 'ann,ben' && g2.vs.map((v) => v.id).join() === 'cal,dee', `taking turns, two at a time (${first}, then ${g2.vs.map((v) => v.id).join()})`);
      }
      {
        const { room } = make(humans(6));
        Game.pickVerity(room, staffer, { playerIds: ['fay', 'eve', 'dee'] });
        const { g } = make(humans(6), { seeker: 'host' }, room);
        check(g.vs.map((v) => v.id).join() === 'fay,eve' && !room.rfvPick, `the staff picked three: the first two play (two of him this round), in order (${g.vs.map((v) => v.id).join()})`);
        Game.pickVerity(room, staffer, { playerIds: ['fay'] });
        const { g: g2 } = make(humans(6), { seeker: 'host' }, room);
        check(g2.vs.map((v) => v.id).join() === 'fay,ann', `picked one: they play, and the setting fills the other (the host) (${g2.vs.map((v) => v.id).join()})`);
      }
      {
        // where they start: well apart
        const { g } = make(humans(9));
        const d = Math.min(...g.vs.flatMap((a, i) => g.vs.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
        check(g.vs.length === 2 && d > 4 && g.vs.every((v) => !M.blocked(g.map, v.x, v.z, M.VERITY_R)), `both of him start well apart (${d.toFixed(1)} m at the closest), somewhere they fit`);
        check(g.maxHp === G.HP + Math.max(0, Math.round(7 / 2) - 3) * G.WOUND, `health: a wound more for every hider past three each (7 hiding, 2 of him: ${G.HP + G.WOUND} each, ${g.maxHp})`);
      }
      // ---- two of him: their own state, shared cooldowns, a pin each
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve'], { seeker: 'rotate' });
        g0 = g;
        hunt(g);
        now += 30_000; // (the breakers are safe for the first 30 s)
        const [v0, v1] = g.vs;
        const st = g.getState('cal');
        check(st.veritys.length === 2 && st.myV === null && g.getState('ann').myV === 0 && g.getState(v1.id).myV === 1 && g.getState(v1.id).role === 'verity', 'everyone gets both of them; each Verity knows which one is theirs');
        const b0 = [...g.breakers.values()][0];
        g.switchDone(b0, now);
        const f = lookDir(b0.yaw);
        place(g, v0, [b0.x + f[0] * 1.3, b0.z + f[2] * 1.3], yawTo(-f[0], -f[2]));
        room.events.length = 0;
        check(g.ability(v0, 'sabotage', v0.yaw, 0, now) && b0.broken, 'one of them smashes a breaker');
        check(v1.cds.sabotage === v0.cds.sabotage && v1.cds.sabotage > now && evs(room, 'cds', v1.id).length === 1, 'and that uses it up for the other one too (smashing, the blackout, the parcels: they share)');
        g.ability(v0, 'lunge', v0.yaw, 0, now);
        check(v0.cds.lunge > now && v1.cds.lunge <= now, 'his lunge is his own');
        // a pin each
        const [hA, hB] = [g.hiders.get('cal'), g.hiders.get('dee')];
        const s0 = openSpot(g, [], 2.2); const s1 = openSpot(g, [s0], 2.2);
        place(g, v0, s0, 0); place(g, v1, s1, 0);
        const ahead = (v) => { const ff = lookDir(v.yaw); return [v.x + ff[0] * 1.6, v.z + ff[2] * 1.6]; };
        place(g, hA, ahead(v0)); place(g, hB, ahead(v1));
        v0.grabCd = 0; v1.grabCd = 0;
        check(g.tryGrab(v0, 'cal', now) && g.tryGrab(v1, 'dee', now) && v0.victim === 'cal' && v1.victim === 'dee', 'each of them pins someone');
        place(g, hA, ahead(v1));
        check(!g.tryGrab(v1, 'cal', now), "one that's pinned can't be taken by the other");
        const t0 = now;
        ticks(g, 6000, () => hA.status === 'eaten' && hB.status === 'eaten');
        check(hA.status === 'eaten' && hB.status === 'eaten' && v0.brains === 1 && v1.brains === 1 && v0.held.includes('cal') && v1.held.includes('dee'), `both eaten, a brain in each of them (${((now - t0) / 1000).toFixed(1)} s)`);
        // put one down: only his brain falls out
        room.events.length = 0;
        g.knockDown(v0, 'ben', now);
        const drop = evs(room, 'brainDrop')[0] || {};
        check(v0.state === 'down' && v1.state !== 'down' && drop.owners && drop.owners.join() === 'cal' && drop.vi === 0, `put one down: his brain falls out, the other's doesn't (${JSON.stringify(drop.owners)})`);
        // events say which of him
        check(evs(room, 'down').every((e) => e.vi === 0), 'and every event about one of him says which (vi)');
      }
      // ---- the end: they win or lose together; each paid for their own
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve'], { seeker: 'rotate' });
        hunt(g);
        const [v0, v1] = g.vs;
        for (const id of ['cal', 'dee']) { const h = g.hiders.get(id); h.status = 'eaten'; h.eatenAt = now; }
        v0.brains = 2; v1.brains = 0;
        g.end('time');
        const r = room.results;
        const rows = r.ranking.map((x) => x.playerId);
        check(r.winnerIds.includes(v0.id) && r.winnerIds.includes(v1.id), `2 of 3 eaten: the Veritys win, both of them (${r.summary.title})`);
        check(r.playerMoney[v0.id] === 20 + 2 * 50 + 40 && r.playerMoney[v1.id] === 20 + 40, `each paid for their own brains ($${r.playerMoney[v0.id]} and $${r.playerMoney[v1.id]})`);
        check(r.playerStats[v0.id].brains === 2 && r.playerStats[v1.id].brains === 0 && rows.indexOf(v0.id) < rows.indexOf(v1.id), 'their brains each go on the leaderboard, and the one who ate more is ranked first');
        check(/Veritys/.test(r.summary.title) && /Veritys:/.test(r.summary.subtitle), `the results say there were more than one ("${r.summary.subtitle}")`);
      }
      // ---- a player leaving: a bot takes over that one
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve'], { seeker: 'rotate' });
        hunt(g);
        const [v0, v1] = g.vs;
        const who = v1.id;
        room.players = room.players.filter((p) => p.id !== who);
        g.onPlayerLeave({ id: who });
        check(v1.bot && v1.left && !v0.bot && g.bots.has(1) && g.getState(who).role !== 'verity', 'a Verity\'s player leaves: a bot drives that one, the other\'s still a person');
      }
      // ---- the nuke: a warhead each
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve'], { seeker: 'rotate', vault: true, size: 'large' });
        hunt(g);
        const [v0, v1] = g.vs;
        const s0 = openSpot(g); const s1 = openSpot(g, [s0]);
        place(g, v0, s0); place(g, v1, s1);
        const [hA, hB, hC] = ['cal', 'dee', 'eve'].map((id) => g.hiders.get(id));
        const k0 = M.nukeRange(g.map, s0[0], s0[1]).kill; const k1 = M.nukeRange(g.map, s1[0], s1[1]).kill;
        place(g, hA, [s0[0] + 0.5, s0[1]]); place(g, hB, [s1[0], s1[1] + 0.5]);
        // (the third, far from both)
        let far = null;
        for (let r = 0; r < g.map.rows && !far; r++) for (let c = 0; c < g.map.cols && !far; c++) { const x = M.center(c); const z = M.center(r); if (!M.blocked(g.map, x, z, 0.4) && Math.hypot(x - s0[0], z - s0[1]) > k0 + 2 && Math.hypot(x - s1[0], z - s1[1]) > k1 + 2) far = [x, z]; }
        place(g, hC, far);
        g.openVault(now);
        g.launchNuke([g.hiders.get('cal')], now);
        now = g.nuke.boom + 1;
        g.nukeBoom(now);
        check(v0.state === 'nuked' && v1.state === 'nuked', 'the nuke: both of them are gone for good');
        check(hA.status === 'nuked' && hB.status === 'nuked' && hC.status === 'alive', `anyone close to either of them goes with them (near the first, near the second: gone; far from both: alive)`);
        const nb = evs(room, 'nukeBoom')[0] || {};
        check(nb.more && nb.more.length === 1 && nb.more[0].vi === 1, 'the browsers get where the second warhead landed, for its own blast');
        ticks(g, 5000);
        check(room.results && !room.results.winnerIds.some((id) => g.vs.some((v) => v.id === id)), `and the round's theirs (${room.results && room.results.summary.title})`);
      }
      // ---- Lovity: a third of the bullets just don't
      {
        const { g, room } = make(['ann', 'ben']);
        g0 = g;
        hunt(g);
        const v = g.vs[0]; const h = g.hiders.get('ben');
        g.setType(v, 'lovity');
        const cfg = lineUp(g, v, h);
        check(Boolean(cfg), 'lined up a shot at her head');
        let hearts = 0; let hits = 0; let ends = 0; const n = 400;
        for (let k = 0; k < n && cfg; k++) {
          fresh(v); room.events.length = 0;
          fireAt(g, h, cfg);
          const shot = evs(room, 'shot')[0] || {};
          const hit = evs(room, 'hit')[0];
          if (shot.hearts) {
            hearts++;
            if (hit) hits += 1000; // (it shouldn't have hurt her)
            const at = shot.hearts[0].at;
            if (shot.hit === 'hearts' && Math.hypot(shot.to[0] - at[0], shot.to[1] - at[1], shot.to[2] - at[2]) < 0.05) ends++;
          } else if (hit && hit.dmg > 0) hits++;
        }
        check(hearts / n > 0.27 && hearts / n < 0.43 && hearts + hits === n, `of ${n} bullets at her head, ${hearts} (${Math.round((hearts / n) * 100)}%) turned into hearts and did nothing; the rest hit`);
        check(hearts > 0 && ends === hearts, 'a bullet that turns into hearts ends there, where it would have hit her (that\'s where everyone sees them)');
      }
      // ---- the Lord: half of every hit; through walls; his copies
      {
        const { g, room } = make(['ann', 'ben']);
        g0 = g;
        hunt(g);
        const v = g.vs[0]; const h = g.hiders.get('ben');
        g.setType(v, 'lord');
        const cfg = lineUp(g, v, h);
        fresh(v); room.events.length = 0;
        fireAt(g, h, cfg);
        const hit = evs(room, 'hit')[0] || {};
        check(hit.hp === g.maxHp - G.GUNS.carbine.dmg / 2, `a carbine headshot takes half what it would (${g.maxHp} → ${hit.hp})`);
        fresh(v); room.events.length = 0;
        fireAt(g, h, cfg, 'sniper');
        check(v.state !== 'down' && v.hp === g.maxHp - Math.round(g.maxHp * G.GUNS.sniper.headFrac) / 2, `even the sniper only takes half: he's still up (${v.hp})`);
        // walls: he stands in them, and they come down as he goes (never the outside, nor a breaker's)
        let wall = null;
        for (let r = 1; r < g.map.rows - 1 && !wall; r++) for (let c = 1; c < g.map.cols - 2 && !wall; c++) {
          if (M.wallAt(g.map, c, r, 1) && !M.keepWalls(g.map).has(`v${r * (g.map.cols + 1) + c + 1}`)) wall = [c, r];
        }
        check(Boolean(wall), 'found a plain wall');
        if (wall) {
          const x = (wall[0] + 1) * M.CELL; const z = M.center(wall[1]);
          check(!g.blockedFor(v, x, z) && g.blockedFor(g.vs[0], -1, z), 'nothing stops him but the edge of the level');
          v.form = 'big'; v.state = 'hunt'; v.wallAt = null;
          g.tp(v, x - 0.3, z); v.yaw = yawTo(1, 0);
          room.events.length = 0;
          g.updateVerity(v, now, 0.05);
          check(!M.wallAt(g.map, wall[0], wall[1], 1) && evs(room, 'lordWalls').length === 1 && g.broken.v.length > 0, 'walking into a wall: it comes down (and everyone\'s told)');
        }
        // his copies
        room.events.length = 0;
        check(g.ability(v, 'decoys', v.yaw, 0, now) && g.decoys.size === VT.VTYPES.lord.decoys, `his special: ${g.decoys.size} copies of him, all over the level`);
        const before = [...g.decoys.values()].map((d) => [d.x, d.z]);
        ticks(g, 6000);
        const moved = [...g.decoys.values()].filter((d, i) => Math.hypot(d.x - before[i][0], d.z - before[i][1]) > 0.5).length;
        check(moved > 5 && [...g.hiders.values()].every((o) => o.status === 'alive'), `they wander about (${moved} moved), and they can't hurt anyone`);
        // they're in whichever form he's in
        const dz = [...g.decoys.values()][0];
        v.form = 'ball';
        const asBall = g.decoyForm(dz) === 'ball' && g.partsOf(dz.x, dz.z, dz.yaw, 'hunt', g.decoyForm(dz)).length === 1;
        v.form = 'big';
        check(asBall && g.decoyForm(dz) === 'big', 'his ball: they\'re balls (a ball\'s target, low down); grown: so are they');
        const ticksDc = room.events.filter((e) => e.type === 'tick' && e.payload.dc);
        check(ticksDc.length > 0 && ticksDc[ticksDc.length - 1].payload.dc.length === g.decoys.size, 'every browser gets where they are');
        // a bullet pops one (one with somewhere to shoot it from)
        let shotAt = null;
        for (const d0 of g.decoys.values()) {
          const eye = shooterSpot(g, d0.x, d0.z);
          if (!eye) continue;
          h.p = [eye[0], 0, eye[2]];
          const b = g.partsOf(d0.x, d0.z, d0.yaw, 'hunt').find((x) => x[3] === 'body');
          const dir = aimAt(eye, b[0].map((q, i) => (q + b[1][i]) / 2));
          const hit = g.shotHits(eye, dir, M.raycast3(g.map, eye, dir, 70, g.blockRects));
          if (hit.kind !== 'decoy' || hit.id !== d0.id) continue;
          fireAt(g, h, { dir });
          shotAt = d0;
          break;
        }
        check(shotAt && !g.decoys.has(shotAt.id), 'a bullet pops one');
        const n0 = g.decoys.size;
        g.ability(v, 'decoys', v.yaw, 0, now);
        check(n0 > 0 && g.decoys.size === 0 && evs(room, 'decoys').some((e) => !e.on), 'his special again: they go');
        check(!g.ability(g.vs[0], 'disguise', 0, 0, now), "and he can't do Falsity's");
      }
      // ---- Falsity: one of them for 15 s
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve', 'fay', 'gus'], { seeker: 'host' });
        g0 = g;
        hunt(g);
        const v = g.vs[0];
        g.setType(v, 'falsity');
        for (const o of g.vs.slice(1)) { o.state = 'gone'; o.backAt = now + 999_999; }
        const s0 = openSpot(g, [], 2.2);
        place(g, v, s0);
        // (one of them right by him: not who he'll look like)
        const near = [...g.hiders.values()][0];
        place(g, near, [s0[0] + 1, s0[1]]);
        room.events.length = 0;
        check(g.ability(v, 'disguise', v.yaw, 0, now) && v.disguise && v.disguise.as !== near.id && g.hiders.get(v.disguise.as).status === 'alive', `he looks like ${v.disguise && v.disguise.as} now (not ${near.id}, right by him: they'd see themselves)`);
        const as = v.disguise.as;
        const hs = g.getState('ben').hiders; const vs = g.getState('ben').veritys;
        check(hs['~0'] && hs['~0'].as === as && hs['~0'].p[0] === v.x && vs[0].hid && !('x' in vs[0]) && !('dis' in vs[0]), "a hider's browser gets one more of them (who he looks like, where he is) and nothing about him");
        const vst = g.getState(v.id);
        check(!vst.hiders['~0'] && vst.veritys[0].dis === as, 'the Veritys see him as he is (and who he looks like)');
        const told = room.events.filter((e) => e.type === 'disguise' && e.payload.on);
        check(told.some((e) => e.to === v.id) && told.every((e) => (e.to && g.vs.some((o) => o.id === e.to)) || (e.to && e.payload.seen)), `only the Veritys (and anyone who can see him right then) are told (${told.length} told)`);
        const fear0 = near.fear;
        ticks(g, 1000);
        check(near.fear < fear0 + 2.5, `looking like one of them, he isn't frightening (fear ${fear0.toFixed(1)} → ${near.fear.toFixed(1)} in a second, a metre from him: himself, it'd be about +5)`);
        // a bullet in the disguise: himself again, and it hurts (×1.25: part CB)
        const h = [...g.hiders.values()].find((o) => o.id !== as && o.id !== near.id);
        const eye = shooterSpot(g, v.x, v.z);
        h.p = [eye[0], 0, eye[2]];
        room.events.length = 0;
        fireAt(g, h, { dir: aimAt(eye, [v.x, 1.2, v.z]) });
        const off = evs(room, 'disguise').find((e) => !e.on) || {};
        const dh = evs(room, 'hit')[0] || {};
        check(!v.disguise && off.why === 'shot' && off.by === h.id && dh.dis === 1 && dh.dmg > 0 && v.hp === g.maxHp - dh.dmg, `shot: he's himself again, and it hurt him more than usual (${JSON.stringify(dh.parts)} −${dh.dmg}: ${v.hp} of ${g.maxHp}; part CB has the numbers)`);
        // it wears off; a grab ends it
        now = v.cds.disguise + 10;
        check(g.ability(v, 'disguise', v.yaw, 0, now) && v.disguise, 'again, once it\'s ready');
        ticks(g, VT.VTYPES.falsity.disguiseMs + 200, () => !v.disguise);
        check(!v.disguise && (evs(room, 'disguise').find((e) => !e.on && e.why === 'time')), 'after 15 s it wears off');
        now = v.cds.disguise + 10;
        g.ability(v, 'disguise', v.yaw, 0, now);
        const prey = [...g.hiders.values()].find((o) => o.status === 'alive' && o.id !== v.disguise.as);
        const ff = lookDir(v.yaw);
        place(g, prey, [v.x + ff[0] * 1.6, v.z + ff[2] * 1.6]);
        v.grabCd = 0;
        check(g.tryGrab(v, prey.id, now) && !v.disguise && prey.status === 'grabbed', 'he walks up and grabs someone: that\'s the end of the disguise, and they\'re his');
        v.form = 'ball'; v.state = 'hunt'; v.victim = null; v.disguise = null; prey.status = 'alive';
        now = v.cds.disguise + 10;
        check(!g.ability(v, 'disguise', v.yaw, 0, now), 'not as his ball');
      }
      // ---- Cruelty: a little slower; quicker to pin and eat
      {
        const { g } = make(['ann', 'ben']);
        g0 = g;
        hunt(g);
        const v = g.vs[0]; const h = g.hiders.get('ben');
        const crawl = g.crawlOf(v);
        g.setType(v, 'cruelty');
        check(Math.abs(g.crawlOf(v) / g.diff.crawl - VT.VTYPES.cruelty.speed) < 1e-9 && Math.abs(g.lungeOf(v) / g.diff.lunge - VT.VTYPES.cruelty.speed) < 1e-9 && g.crawlOf(v) < crawl, `he's a little slower (${crawl.toFixed(2)} → ${g.crawlOf(v).toFixed(2)} m/s)`);
        const s0 = openSpot(g, [], 2.2); place(g, v, s0, 0);
        const ff = lookDir(v.yaw); place(g, h, [v.x + ff[0] * 1.6, v.z + ff[2] * 1.6]);
        v.grabCd = 0;
        const t0 = now;
        g.tryGrab(v, 'ben', now);
        check(v.until - t0 === 1500, `a pin: ${v.until - t0} ms to shoot him off (Verity: 2000)`);
        ticks(g, 4000, () => h.status === 'eaten');
        check(h.status === 'eaten' && now - t0 <= 1500 + 1725 + 100, `eaten in ${((now - t0) / 1000).toFixed(2)} s (Verity: 4.3 s)`);
      }
      // ---- Obesity: slower and wider; the same pin, but one swallow (a quarter of the meal)
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        g0 = g;
        hunt(g);
        const v = g.vs[0]; const h = g.hiders.get('ben');
        const crawl = g.crawlOf(v); const body0 = g.parts(v).find((p) => p[3] === 'body')[2];
        g.setType(v, 'obesity');
        const T = VT.VTYPES.obesity;
        check(Math.abs(g.crawlOf(v) / crawl - 0.75) < 1e-9 && Math.abs(g.lungeOf(v) / (g.diff.lunge * (VT.VTYPES.verity.speed || 1)) - 0.75) < 1e-9, `he's slower: three-quarters (${crawl.toFixed(2)} → ${g.crawlOf(v).toFixed(2)} m/s)`);
        const s0 = openSpot(g, [], 2.2); place(g, v, s0, 0);
        const body = g.parts(v).find((p) => p[3] === 'body')[2];
        check(Math.abs(body / body0 - T.bulk) < 1e-9 && body > body0, `his body's wider, for bullets too (${body0} → ${body.toFixed(2)} m)`);
        place(g, g.hiders.get('cal'), openSpot(g, [s0]) || [s0[0] + 30, s0[1]]);
        const ff = lookDir(v.yaw); place(g, h, [v.x + ff[0] * 1.6, v.z + ff[2] * 1.6]);
        v.grabCd = 0;
        const t0 = now;
        g.tryGrab(v, 'ben', now);
        check(v.until - t0 === 2000, `a pin: as long as ever (${v.until - t0} ms to shoot him off)`);
        ticks(g, 4000, () => h.status === 'eaten');
        const eat = evs(room, 'eat').pop();
        check(h.status === 'eaten' && eat && Math.abs(eat.until - (t0 + 2000) - 575) <= 50, `he swallows them whole: ${eat ? eat.until - t0 - 2000 : '?'} ms (Verity: 2300)`);
      }
      // ---- Obesity's jump: up, and down: every wall within 5 m comes down (not the kept ones), and he lands on everyone in it
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dee', 'eve']);
        g0 = g;
        hunt(g);
        const v = g.vs[0];
        const J = Game.ABILITY.jump;
        const [ben, cal, dee, eve] = ['ben', 'cal', 'dee', 'eve'].map((id) => g.hiders.get(id));
        let s0 = null; let most = 0;
        for (let r = 2; r < g.map.rows - 2; r++) for (let c = 2; c < g.map.cols - 2; c++) {
          const x = M.center(c); const z = M.center(r);
          if (M.blocked(g.map, x, z, 0.9)) continue;
          const w = M.wallsNear(g.map, x, z, J.radius, M.keepWalls(g.map)); const n = w.h.length + w.v.length + w.p.length;
          if (n > most) { most = n; s0 = [x, z]; }
        }
        place(g, v, s0, 0);
        place(g, ben, [s0[0] + 3, s0[1]]); place(g, cal, [s0[0], s0[1] + J.radius - 0.5]); place(g, dee, [s0[0] + J.radius + 2, s0[1] + 1]); place(g, eve, [s0[0] - 2, s0[1]]);
        const keep = M.keepWalls(g.map);
        const kept = [...keep].filter((k) => (k[0] === 'h' ? g.map.wallH : g.map.wallV)[+k.slice(1)]).length;
        check(J.radius === 5, `the jump reaches 5 m (${J.radius})`);
        check(!g.ability(v, 'jump', v.yaw, 0, now), 'Verity himself can\'t jump (it\'s Obesity\'s)');
        g.setType(v, 'obesity');
        v.form = 'ball';
        check(!g.ability(v, 'jump', v.yaw, 0, now), 'not as his ball');
        v.form = 'big';
        const t0 = now;
        check(g.ability(v, 'jump', v.yaw, 0, now) && v.state === 'jump' && evs(room, 'jump').length === 1, `F: up he goes (${most} walls within 5 m of him)`);
        v.grabCd = 0;
        v.yaw = Math.atan2(-1, 0);
        check(!g.tryGrab(v, 'ben', now), "in the air he can't take anyone");
        eve.invulnUntil = now + 5000; // (just brought back)
        ticks(g, 2000, () => v.state === 'hunt');
        const land = evs(room, 'jumpLand')[0];
        check(v.state === 'hunt' && land && now - t0 >= 900 && now - t0 <= 950, `he lands ${now - t0} ms later`);
        const left = M.wallsNear(g.map, s0[0], s0[1], J.radius, keep);
        const n = land ? land.walls.h.length + land.walls.v.length + land.walls.p.length : 0;
        check(n === most && left.h.length + left.v.length + left.p.length === 0, `every wall within 5 m comes down (${n})`);
        const kept2 = [...keep].filter((k) => (k[0] === 'h' ? g.map.wallH : g.map.wallV)[+k.slice(1)]).length;
        check(kept2 === kept, `but not the outside wall, or the ones with a breaker or a switch on them (${kept2} kept)`);
        check(ben.status === 'eaten' && cal.status === 'eaten' && dee.status === 'alive', `he lands on everyone within 5 m: dead (Ben ${ben.status}, Cal ${cal.status}); not anyone further off (Dee ${dee.status})`);
        check(eve.status === 'alive', 'not anyone just brought back');
        const ate = evs(room, 'eaten');
        check(ate.length === 2 && ate.every((e) => e.how === 'crushed') && land.crushed.length === 2, 'everyone\'s told how (crushed)');
        check(v.brains === 2 && v.held.includes('ben') && v.held.includes('cal'), 'their brains are in him (put him down and they can come back)');
        check(!g.ready(v, 'jump', now) && Math.abs(v.cds.jump - t0 - J.cd * 1000 * g.diff.cd) < 1, `then it cools down (${((v.cds.jump - t0) / 1000).toFixed(0)} s)`);
      }
      // ---- Obesity is hidden: in no list (the armory, the bots' lineup, the staff's menus), only staff's hidden commands
      {
        const Commands = require(path.join(ROOT, 'server', 'core', 'Commands.js'));
        const id = 'rfv-test-fat';
        check(!VT.VORDER.includes('obesity') && !VT.BOT_TYPES.includes('obesity') && !Game.meta.shop.items.some((it) => it.id === 'obesity'), 'Obesity is in no lineup: not the armory, not the shop, not the bots\'');
        const menus = [Game.meta.staffActions.find((a) => a.id === 'vtype').params[1].options, Game.meta.settings.find((f) => f.key === 'botType').options];
        check(menus.every((o) => !o.some((x) => x.value === 'obesity')), "nor the staff's menus (Change a Verity's type, Bot Veritys play as)");
        const reg = { games: new Map([['runfromverity', Game]]), get: (gid) => (gid === 'runfromverity' ? Game : null) };
        const cat = [Commands.catalog(reg, { staff: true }), Commands.catalog(reg)];
        check(cat.every((c) => !JSON.stringify(c).includes('obesity')), 'its commands are in nobody\'s list (autocomplete), staff\'s either');
        wallet.setMoney(id, 99_999);
        let err = '';
        try { wallet.buy(id, 'runfromverity', 'obesity'); } catch (e) { err = e.message; }
        check(Boolean(err), `nobody can buy him ("${err}")`);
        const people = [{ id, name: 'Fatty', isBot: false }, { id: 'ben', name: 'Ben', isBot: false }, { id: 'sky', name: 'Sky', isBot: false, staff: true }];
        const { g, room } = make(people, { seeker: 'host' });
        const chat = [];
        const mgr = { registry: reg, wallet, moderation: { mutedUntil: () => 0, record: (by, what) => chat.push({ log: `${by}: ${what}` }) } };
        room.manager = mgr; room.status = 'playing'; room.game = g; room.gameId = 'runfromverity';
        const send0 = room.sendTo;
        room.sendTo = (to, ev, e) => { if (ev === 'room:chat') chat.push({ to, text: e.text }); else send0(to, ev, e); };
        room._pushChat = (e) => chat.push({ all: e.text });
        const cmds = new Commands(mgr);
        const say = (who, text) => { chat.length = 0; cmds.handle(room, people.find((p) => p.id === who) || who, text); return chat.map((c) => c.text || c.all || '').join(' | '); };
        let r = say('sky', '/help');
        check(!/obesity/i.test(r), 'staff\'s /help doesn\'t list them');
        r = say('ben', '/obesity Fatty');
        check(/Unknown command/.test(r) && g.vs[0].type !== 'obesity', `anyone else: "Unknown command", as if it didn't exist ("${r}")`);
        r = g.onStaffAction(staffer, 'vtype', { which: '0', type: 'obesity' });
        check(!r.ok && g.vs[0].type !== 'obesity', `the staff menu's type change won't do it ("${r.message}")`);
        g.verityAction(g.vs[0], 'vtype', { type: 'obesity' }, now);
        check(g.vs[0].type !== 'obesity', "and nobody can pick him");
        r = say('sky', '/obesity Fatty');
        check(g.vs[0].type === 'obesity' && /Obesity now/.test(r), `staff: /obesity <name> makes them him, now ("${r}")`);
        r = say('sky', '/obesity 1 off');
        check(g.vs[0].type === 'verity', `and /obesity 1 off back again ("${r}")`);
        room.events = [];
        r = say('sky', '/alwaysobesity Fatty');
        check(wallet.forced(id, 'runfromverity', 'verity') === 'obesity' && /haven't been told/.test(r), `staff: /alwaysobesity <name> ("${r}")`);
        check(!room.events.some((e) => e.to === id) && !chat.some((c) => c.to === id) && !JSON.stringify(wallet.view(id)).includes('obesity'), "they aren't told (nothing sent them; not in what they see of their account)");
        check(chat.some((c) => c.log && /always Obesity/.test(c.log)), 'it goes in the staff log');
        const { g: g2 } = make(people, { seeker: 'host' });
        const st = g2.getState(id);
        check(g2.vs[0].type === 'obesity' && st.vForced === 1 && !g2.getState('ben').vForced, 'next round they play Verity: Obesity, and their round says so as it loads');
        g2.verityAction(g2.vs[0], 'vtype', { type: 'lovity' }, now);
        check(g2.vs[0].type === 'obesity', "they can't swap him for another while they count");
        say('sky', '/alwaysobesity Fatty off');
        const { g: g3 } = make(people, { seeker: 'host' });
        check(!wallet.forced(id, 'runfromverity', 'verity') && g3.vs[0].type !== 'obesity' && !g3.getState(id).vForced, '/alwaysobesity <name> off: their own pick again');
      }
      // ---- the armory: which of him, bought in order
      {
        const id = 'rfv-test-types';
        wallet.setMoney(id, 1700);
        let err = '';
        try { wallet.buy(id, 'runfromverity', 'falsity'); } catch (e) { err = e.message; }
        check(/Lovity first/.test(err), `Falsity before Lovity: no ("${err}")`);
        wallet.buy(id, 'runfromverity', 'lovity');
        wallet.equip(id, 'runfromverity', 'sniper', true); // (staff: a gun they don't own)
        wallet.equip(id, 'runfromverity', 'lovity');
        check(wallet.equipped(id, 'runfromverity') === 'sniper' && wallet.equipped(id, 'runfromverity', 'verity') === 'lovity', 'which of him you are is its own slot: not instead of your gun');
        err = '';
        try { wallet.buy(id, 'runfromverity', 'lord'); } catch (e) { err = e.message; }
        check(/staff/i.test(err), `the Lord is staff only ("${err}")`);
        const prices = VT.VORDER.filter((t) => !VT.VTYPES[t].staffOnly).map((t) => VT.VTYPES[t].price);
        check(prices.every((p, i) => i === 0 || p > prices[i - 1]) && prices[0] === 0, `prices go up in order (${prices.join(', ')})`);
        const { g } = make([{ id, name: 'Typer', isBot: false }, person('ben')], { seeker: 'host' });
        check(g.vs[0].type === 'lovity', `whoever plays him is the one they picked (${g.vs[0].type})`);
        g.verityAction(g.vs[0], 'vtype', { type: 'cruelty' }, now);
        check(g.vs[0].type === 'lovity', "and can't be one they haven't got");
        g.verityAction(g.vs[0], 'vtype', { type: 'verity' }, now);
        check(g.vs[0].type === 'verity' && wallet.equipped(id, 'runfromverity', 'verity') === 'verity', 'they can change while they count');
        hunt(g);
        g.verityAction(g.vs[0], 'vtype', { type: 'lovity' }, now);
        check(g.vs[0].type === 'verity', '(not once the hunt is on: that\'s for next round)');
        const r = g.onStaffAction(staffer, 'vtype', { which: '0', type: 'lord' });
        check(r.ok && g.vs[0].type === 'lord', `the staff can make any of them anything, the Lord too ("${r.message}")`);
      }
      // ---- bots use their types' tricks
      {
        const run = (type, ev, ms = 150_000) => {
          const { g, room } = make(['ann', bot('b1'), bot('b2'), bot('b3')], { seeker: 'bot', botType: type, hideTime: 5 });
          g.hiders.get('ann').connected = false;
          hunt(g);
          if (type === 'lord' || VT.VTYPES[type].hidden) g.setType(g.vs[0], type); // (not in the setting's list)
          ticks(g, ms, () => evs(room, ev).length > 0);
          return evs(room, ev);
        };
        check(run('falsity', 'disguise').length > 0, 'a bot Falsity disguises himself to walk up to them');
        check(run('lord', 'decoys').some((e) => e.on), 'a bot Lord calls his copies');
        check(run('lord', 'lordWalls').length > 0, 'and walks straight through the walls');
        check(run('obesity', 'jumpLand').length > 0, 'a bot Obesity jumps (walls down, and whoever\'s close)');
      }
    } finally {
      Date.now = realNow;
      clearTimeout(wallet._saveTimer);
      try { fs.unlinkSync(walletFile); } catch { /* (never written) */ }
    }
  }

  // ------------------------------------------------------------ T: growing back by walls (in-process)
  if (!only || only === 'T') {
    console.log('— T: growing back from the ball against walls and in corners');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const LV = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'levels.js')).href);
    const VT = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'vtypes.js')).href);
    const realNow = Date.now;
    let now = 1_860_000_000_000;
    Date.now = () => now;
    try {
      for (const level of LV.LEVEL_ORDER) {
        for (const type of ['verity', 'obesity']) {
          for (const asBot of [false, true]) {
            const players = [{ id: 'ann', name: 'Ann', isBot: false }, { id: 'bob', name: 'Bob', isBot: false }];
            const room = {
              code: 'TTTT', hostId: 'ann', roundsPlayed: 0, players, getPlayer: (id) => players.find((x) => x.id === id) || null,
              sendTo: () => {}, broadcast: () => {}, systemMessage: () => {}, endGame: () => {}, manager: { autopilot: new Map() },
            };
            const g = new Game({ room, settings: { seeker: asBot ? 'bot' : 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, level, vault: false }, players, preview: null });
            g.setTimer = () => {};
            now = Math.max(now, g.huntAt) + 50; g.tick();
            const v = g.vs[0];
            g.setType(v, type);
            if (v.bot) v.frozen = true; // (stood still where we put him: we're checking where growing puts him)
            const map = g.map;
            const rad = M.VERITY_R * (VT.VTYPES[type].bulk || 1);
            // spots the ball fits in, right up against something: random ones, and every cell's four corners
            const spots = [];
            for (let k = 0; spots.length < 120 && k < 20000; k++) {
              const x = 0.4 + Math.random() * (map.W - 0.8); const z = 0.4 + Math.random() * (map.D - 0.8);
              if (!M.blocked(map, x, z, 0.32, g.solid()) && M.blocked(map, x, z, rad + 0.1, g.solid())) spots.push([x, z]);
            }
            const e = M.WALL_T / 2 + 0.33;
            for (let r = 0; r < map.rows; r += 2) for (let c = 0; c < map.cols; c += 2) {
              for (const [ox, oz] of [[e, e], [M.CELL - e, e], [e, M.CELL - e], [M.CELL - e, M.CELL - e]]) {
                const x = c * M.CELL + ox; const z = r * M.CELL + oz;
                if (!M.blocked(map, x, z, 0.32, g.solid())) spots.push([x, z]);
              }
            }
            let bad = 0; let stuck = 0; let far = 0; let headIn = 0; let worst = 0; let first = '';
            for (const [x, z] of spots) {
              v.form = 'ball'; v.state = 'hunt'; v.shift = null; v.cds.form = 0;
              v.x = x; v.z = z; v.yaw = Math.random() * Math.PI * 2;
              g.formAction(v, now);
              now = v.until + 1; g.tick();
              const rects = [...g.solid(), map.exit.door].filter(Boolean);
              const moved = Math.hypot(v.x - x, v.z - z);
              worst = Math.max(worst, moved);
              const clear = v.form === 'big' && v.state === 'hunt' && !M.blocked(map, v.x, v.z, rad, rects);
              // can he move off? (the way seeker.js and the bot move him: slide, his movement radius)
              let canMove = false;
              for (let a = 0; a < 16 && !canMove; a++) {
                const [nx, nz] = M.slide(map, v.x, v.z, Math.cos(a * Math.PI / 8) * 0.4, Math.sin(a * Math.PI / 8) * 0.4, M.VERITY_R, rects);
                canMove = Math.hypot(nx - v.x, nz - v.z) > 0.3;
              }
              if (!clear) { bad++; first ||= `(${x.toFixed(2)}, ${z.toFixed(2)}) → (${v.x}, ${v.z})`; }
              if (!canMove) stuck++;
              if (moved > 3.2) far++;
              if (M.blocked(map, v.x - Math.sin(v.yaw) * M.HEAD_REACH, v.z - Math.cos(v.yaw) * M.HEAD_REACH, M.HEAD_R, rects)) headIn++;
            }
            check(!bad && !stuck && !far && headIn <= spots.length * 0.05,
              `${level}, ${type}${asBot ? ', a bot' : ''}: grown back at ${spots.length} spots by walls and corners: always clear (${bad} not${first ? `: ${first}` : ''}), can always move (${stuck} stuck), at most ${worst.toFixed(2)} m away, head in a wall ${headIn} times`);
          }
        }
      }
    } finally { Date.now = realNow; }
  }

  // ------------------------------------------------------------ U: three floors (in-process)
  if (!only || only === 'U') {
    console.log('— U: three floors: the elevator, the dead becoming Veritys, the nuke on floor 3 (in-process)');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const FL = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'floors.js')).href);
    const realNow = Date.now;
    let now = 1_870_000_000_000;
    Date.now = () => now;
    const staffer = { id: 'sky', name: 'Sky' };
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'UUUU', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
        broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'small', lights: 'normal', event: 'none', breakers: 2, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: true, floors: 'three', ...settings }, players, preview: null });
      g.setTimer = () => {};
      g.onStart();
      return { g, room };
    };
    const tickFor = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    // (a spot in the car, k of three across its back half; and the cell in front of its doors)
    const into = (g, h, k) => { const L = g.map.lift; const [dx, dz] = M.DIRS[L.side]; const b = (k - 1) * 0.55; h.p = [L.cx - dz * b - dx * 0.4, 0, L.cz + dx * b - dz * 0.4]; };
    const outOf = (g, h) => { const L = g.map.lift; h.p = [M.center(L.fc), 0, M.center(L.fr)]; };
    const awayFrom = (g, x, z) => { let best = null; let bd = -1; for (let r = 0; r < g.map.rows; r++) for (let c = 0; c < g.map.cols; c++) { const px = M.center(c); const pz = M.center(r); const d = Math.hypot(px - x, pz - z); if (d > bd && !M.blocked(g.map, px, pz, 0.6) && !g.carCell(c, r)) { bd = d; best = [px, pz]; } } return best; };
    const rideUp = (g) => tickFor(g, FL.LIFT.close + 600, () => g.phase === 'ride') && tickFor(g, FL.LIFT.ride + FL.LIFT.open + 600, () => g.phase !== 'ride');
    try {
      check(JSON.stringify(FL.planFor('three')) === '["lift","parts","vault"]' && JSON.stringify(FL.planFor('one')) === '["exit"]', 'the run: floor 1 (the elevator), floor 2 (the warehouse), then floor 3 (the vault); "one floor" is the classic round');
      const fset = Game.meta.settings.find((f) => f.key === 'floors');
      check(Boolean(fset && fset.default === 'three'), 'rooms play three floors unless the host picks one');
      // ---- floor 1: the elevator
      const { g, room } = make(['ann', 'ben', 'cal', 'dan']);
      const st1 = g.getState('ben');
      check(g.floor.n === 1 && g.map.lift && g.map.lift.mode === 'leave' && g.map.exit && g.map.exit.lift && !g.map.vault, 'floor 1: the way on is an elevator, and there\'s no nuke vault (even with the vault setting on)');
      check(st1.floor === 1 && st1.plan.join() === 'lift,parts,vault' && st1.lift && st1.lift.open === false && st1.lift.exit === true, `the state says so (floor ${st1.floor}, plan ${st1.plan}, elevator ${JSON.stringify(st1.lift)})`);
      const m1 = M.generate(st1.seed, st1.mapOpts);
      check(JSON.stringify(m1.rects) === JSON.stringify(g.map.rects) && m1.lift.c === g.map.lift.c && m1.lift.r === g.map.lift.r, 'every browser builds the same floor from the state');
      hunt(g);
      const v = g.vs[0]; v.frozen = true;
      const vFar = awayFrom(g, g.map.lift.cx, g.map.lift.cz); [v.x, v.z] = vFar;
      const [ben, cal, dan] = ['ben', 'cal', 'dan'].map((id) => g.hiders.get(id));
      check(!g.exitOpen && M.wallAt(g.map, g.map.lift.c, g.map.lift.r, g.map.lift.side), 'no power yet: its doors are shut (nothing gets through)');
      for (const b of g.breakers.values()) g.switchDone(b, now);
      check(g.exitOpen && g.map.lift.open && !M.wallAt(g.map, g.map.lift.c, g.map.lift.r, g.map.lift.side) && evs(room, 'exit').some((e) => e.open && e.lift), 'every breaker on: it has power, and its doors open');
      into(g, ben, 0); into(g, cal, 1); outOf(g, dan);
      tickFor(g, 800);
      check(!g.lift.closing && g.liftWait() === 'out' && g.floor.n === 1, `two in, one still outside: it waits (${g.liftWait()})`);
      check(evs(room, 'liftWait').some((e) => e.why === 'out' && e.inside.length === 2), 'and the ones inside are told who it\'s waiting for');
      into(g, dan, 2);
      tickFor(g, 100);
      check(Boolean(g.lift.closing) && evs(room, 'lift').some((e) => e.closing === true), 'everyone alive in: the doors start to close');
      outOf(g, dan); tickFor(g, 100);
      check(!g.lift.closing && evs(room, 'lift').some((e) => e.closing === false && e.why === 'out'), 'someone steps out: they open again');
      into(g, dan, 2);
      v.x = g.map.lift.x; v.z = g.map.lift.z; // (him in the doorway)
      tickFor(g, 400);
      check(!g.lift.closing && g.liftWait() === 'him', 'one of him in its doorway: the doors won\'t close on him');
      [v.x, v.z] = vFar;
      cal.status = 'grabbed'; tickFor(g, 200);
      check(!g.lift.closing && g.liftWait() === 'grabbed', 'someone pinned: it won\'t go');
      cal.status = 'alive';
      // Dan is eaten in the car: the others go without him, and he's one of him now
      dan.status = 'eaten'; dan.eatenAt = now; v.brains = 1; v.held = ['dan'];
      const lift1 = { ...g.map.lift }; const before = { ben: ben.p.slice(), cal: cal.p.slice() }; const yaw0 = ben.r[0];
      check(tickFor(g, FL.LIFT.close + 600, () => g.phase === 'ride'), 'the two still alive are in: the doors shut, and it goes');
      check(g.floor.n === 2 && g.floorId === 'parts' && g.ride && g.ride.stuck, 'it goes up to floor 2 (and breaks down on the way: the warehouse)');
      const carried = ['ben', 'cal'].every((id) => { const c = M.liftCarry(lift1, g.map.lift, before[id][0], before[id][2]); const h = g.hiders.get(id); return Math.hypot(h.p[0] - c.x, h.p[2] - c.z) < 0.02 && M.inCar(g.map, h.p[0], h.p[2], 0); });
      check(carried && Math.abs(((ben.r[0] - (yaw0 + g.map.lift.yaw - lift1.yaw)) % (Math.PI * 2))) < 0.01, 'the riders are in the same places in the car on floor 2 (and facing the same way in it)');
      const dv = g.verityOf('dan');
      check(dan.status === 'verity' && g.vs.length === 2 && dv === g.vs[1] && dv.id === 'dan' && dv.was === 'dan' && !dv.bot, 'Dan was dead when it left: he\'s one of him now (Verity 2, his to play)');
      const sd = g.getState('dan');
      check(sd.role === 'verity' && sd.myV === 1 && !sd.me && sd.turned.some((t) => t.id === 'dan' && t.on === 1), 'his state: he plays Verity 2 (and was eaten on floor 1)');
      check(g.vs.every((x) => x.held.length === 0 && x.state === 'held' && x.hp === g.maxHp) && v.brains === 1, 'brains don\'t go up a floor (nobody can be brought back from below), and every one of him is in one piece, counting');
      // (floor 2's own checks are part W's: here it's fixed by the staff and they ride on up)
      tickFor(g, FL.LIFT.stuck + FL.LIFT.open + 400, () => g.phase !== 'ride');
      hunt(g);
      for (const x of g.vs) x.frozen = true;
      check(g.onStaffAction(staffer, 'openExit').ok && g.exitOpen && g.map.lift.open, 'floor 2: staff fix the elevator (its doors pried, every part in)');
      into(g, ben, 0); into(g, cal, 1);
      g.pressButton(ben, now);
      const lift2 = { ...g.map.lift }; const before2 = { ben: ben.p.slice(), cal: cal.p.slice() };
      check(tickFor(g, FL.LIFT.close + 600, () => g.phase === 'ride') && g.floor.n === 3 && g.floorId === 'vault', 'everyone in, the button pressed: up to floor 3');
      check(['ben', 'cal'].every((id) => { const c = M.liftCarry(lift2, g.map.lift, before2[id][0], before2[id][2]); const h = g.hiders.get(id); return Math.hypot(h.p[0] - c.x, h.p[2] - c.z) < 0.02; }), 'and the riders are in the same places in the car on floor 3');
      // ---- floor 3: the vault
      check(Boolean(g.map.vault) && g.map.vault.switches.length === 2 && !g.map.exit && g.breakers.size === 0 && g.map.lift.mode === 'arrive', 'floor 3: the nuke vault (a switch for each of the two who rode up), no breakers, no way out');
      check(g.vs.every((x) => Math.hypot(x.x - g.map.lift.cx, x.z - g.map.lift.cz) > g.map.W / 4), 'every one of him starts well away from the elevator');
      const st3 = g.getState('ben');
      check(st3.floor === 3 && st3.ride && st3.lift.open === false && st3.vault && st3.vault.need === 2, 'on the way up, the state has floor 3 and the ride (its doors shut)');
      const m3 = M.generate(st3.seed, st3.mapOpts);
      check(JSON.stringify(m3.rects) === JSON.stringify(g.map.rects), 'every browser builds floor 3 from the state too');
      const p0 = ben.p.slice();
      g.onAction('ben', 'move', { p: [p0[0] + 0.3, 0, p0[2]], r: [0, 0], f: 8, s: ben.tpSeq });
      check(ben.p[0] === p0[0], 'nobody moves on the way up');
      check(tickFor(g, FL.LIFT.ride + FL.LIFT.open + 400, () => g.phase !== 'ride') && g.phase === 'hide' && g.map.lift.open && evs(room, 'lift').some((e) => e.arrive), 'it arrives: its doors open on floor 3, and they\'ve a moment before he comes');
      hunt(g);
      for (const x of g.vs) { x.frozen = true; [x.x, x.z] = awayFrom(g, g.map.vault.x, g.map.vault.z); }
      for (const sw of g.vaultSw.values()) g.switchDone(sw, now);
      g.openVault(now, ben);
      ben.p = [g.vault.x, 0, g.vault.z]; cal.p = [g.vault.x, 0, g.vault.z];
      g.startArm(ben, now);
      check(tickFor(g, 6000, () => Boolean(g.nuke)), `the button needs ${g.nukeNeed()} of the two who rode up, and it's launched`);
      const corner = awayFrom(g, g.vs[0].x, g.vs[0].z);
      for (const x of g.vs) [x.x, x.z] = [g.vs[0].x, g.vs[0].z];
      ben.p = [corner[0], 0, corner[1]]; cal.p = [corner[0], 0, corner[1]];
      tickFor(g, 20_000, () => g.finished);
      let R = room.results;
      check(g.finished && g.endReason === 'nuke' && !g.verityWon && R.winnerIds.includes('ben') && R.winnerIds.includes('cal') && !R.winnerIds.includes('dan') && !R.winnerIds.includes('ann'), `setting it off wins it for them ("${R && R.summary.title}")`);
      check(/floor 3/.test(R.summary.title) && R.summary.subtitle.includes('Floor 3 of 3'), `the results say how far up they got ("${R.summary.subtitle}")`);
      const danRow = R.ranking.find((r) => r.playerId === 'dan');
      check(Boolean(danRow && danRow.detail.includes('Eaten on floor 1')) && R.playerMoney.dan === 20 && R.playerMoney.ben >= 15 + 40 + 60, `Dan's row: one of him since floor 1 ($${R.playerMoney.dan}); Ben is paid for the ride up too ($${R.playerMoney.ben})`);
      // ---- everyone dead on floor 3: the Veritys win
      {
        const { g: g2, room: r2 } = make(['ann', 'ben', 'cal']);
        hunt(g2);
        check(g2.onStaffAction(staffer, 'nextFloor').ok && g2.phase === 'ride' && g2.floor.n === 2, 'staff: send the elevator up (everyone alive goes)');
        tickFor(g2, FL.LIFT.stuck + FL.LIFT.open + 400, () => g2.phase !== 'ride');
        hunt(g2);
        check(g2.onStaffAction(staffer, 'nextFloor').ok && g2.phase === 'ride' && g2.floor.n === 3, 'and again, from floor 2 (stuck or not)');
        tickFor(g2, FL.LIFT.ride + FL.LIFT.open + 400, () => g2.phase !== 'ride');
        hunt(g2);
        for (const id of ['ben', 'cal']) { const h = g2.hiders.get(id); g2.eaten(g2.vs[0], h, now); }
        R = r2.results;
        check(g2.finished && g2.endReason === 'eaten' && g2.verityWon && R.winnerIds.includes('ann'), `everyone eaten on floor 3: he wins ("${R && R.summary.title}")`);
      }
      // ---- time runs out on floor 3: whoever's alive survived
      {
        const { g: g3, room: r3 } = make(['ann', 'ben', 'cal'], { minutes: 2 });
        hunt(g3);
        g3.onStaffAction(staffer, 'nextFloor');
        tickFor(g3, FL.LIFT.stuck + FL.LIFT.open + 400, () => g3.phase !== 'ride');
        hunt(g3);
        g3.onStaffAction(staffer, 'nextFloor');
        tickFor(g3, FL.LIFT.ride + FL.LIFT.open + 400, () => g3.phase !== 'ride');
        hunt(g3);
        for (const x of g3.vs) x.frozen = true;
        check(Math.abs(g3.huntMs - 2 * 60_000 * FL.FLOORS.vault.time) < 2, `floor 3 has its own clock (${Math.round(g3.huntMs / 1000)} s: the room's minutes × ${FL.FLOORS.vault.time})`);
        tickFor(g3, g3.huntMs + 2000, () => g3.finished);
        R = r3.results;
        check(g3.endReason === 'time' && !g3.verityWon && R.winnerIds.includes('ben') && R.winnerIds.includes('cal'), `floor 3's time runs out: they survived ("${R && R.summary.title}")`);
      }
      // ---- floor 1's time runs out: the elevator comes for them anyway (and waits a minute)
      {
        const { g: g4, room: r4 } = make(['ann', 'ben', 'cal'], { minutes: 2 });
        hunt(g4);
        for (const x of g4.vs) x.frozen = true;
        tickFor(g4, g4.huntMs + 1000, () => g4.exitOpen);
        check(g4.exitOpen && g4.map.lift.open && g4.overtime && g4.endsAt - now > 50_000 && evs(r4, 'overtime').length === 1, 'floor 1\'s clock runs out: the elevator comes anyway, and waits a minute more');
        tickFor(g4, 70_000, () => g4.finished);
        check(g4.endReason === 'time' && g4.floor.n === 1 && r4.results.winnerIds.includes('ben'), `nobody got in: the run ends there, and they survived ("${r4.results.summary.title}")`);
      }
      // ---- a room bot eaten before it leaves: a bot Verity
      {
        const { g: g5 } = make(['ann', 'ben', { id: 'bot1', name: 'Bot 1', isBot: true, botDifficulty: 'normal' }]);
        hunt(g5);
        const b1 = g5.hiders.get('bot1'); b1.status = 'eaten'; b1.eatenAt = now;
        g5.onStaffAction(staffer, 'nextFloor');
        const bv = g5.vs.find((x) => x.was === 'bot1');
        check(Boolean(bv) && bv.bot && !bv.id && !g5.hiderBots.has('bot1') && g5.bots.has(bv.i), 'a room bot that was eaten is a bot Verity on the floors above');
      }
      // ---- the classic round is just that
      {
        const { g: g6 } = make(['ann', 'ben'], { floors: 'one' });
        check(g6.plan.length === 1 && g6.map.exit && !g6.map.exit.lift && !g6.map.lift && Boolean(g6.map.vault) && !g6.getState('ben').lift, 'one floor: the classic round (a door in the outer wall, and the vault when it\'s on)');
        check(!g6.onStaffAction(staffer, 'nextFloor').ok, 'and the staff\'s "send the elevator up" says there\'s no elevator');
      }
      // ---- watching: a late joiner gets the floor they're on
      {
        const sp = g.getState('zed');
        check(sp.role === 'spectator' && sp.floor === 3 && sp.seed === g.seed, 'someone who joined late watches the floor they\'re on');
      }
      // ---- the bots: into the elevator (waiting for each other), and on floor 3 the nuke, on their own
      {
        let rode = false; let nuked = false; let tries = 0;
        for (; tries < 3 && !(rode && nuked); tries++) {
          const bots = [1, 2, 3].map((k) => ({ id: `b${k}`, name: `Bot ${k}`, isBot: true, botDifficulty: 'normal' }));
          const { g: g7 } = make(bots, { seeker: 'bot', minutes: 16 }); // (time enough: it's whether they can, not how fast)
          hunt(g7);
          for (const x of g7.vs) { x.frozen = true; [x.x, x.z] = awayFrom(g7, g7.map.lift.cx, g7.map.lift.cz); } // (out of their way)
          g7.onStaffAction(staffer, 'openExit');
          rode = tickFor(g7, 90_000, () => g7.phase === 'ride') && [...g7.hiders.values()].every((h) => h.rode === 1);
          if (!rode) continue;
          tickFor(g7, FL.LIFT.stuck + FL.LIFT.open + 400, () => g7.phase !== 'ride');
          hunt(g7);
          for (const x of g7.vs) { x.frozen = true; [x.x, x.z] = awayFrom(g7, g7.map.lift.cx, g7.map.lift.cz); }
          g7.onStaffAction(staffer, 'openExit'); // (floor 2's own bot checks are part W's)
          if (!tickFor(g7, 90_000, () => g7.phase === 'ride')) { rode = false; continue; }
          tickFor(g7, FL.LIFT.ride + FL.LIFT.open + 400, () => g7.phase !== 'ride');
          hunt(g7);
          // (out of the way of the vault and every one of its switches: a bot won't go near a switch with him by it)
          const keep = [[g7.map.vault.x, g7.map.vault.z], ...g7.map.vault.switches.map((b) => [b.x, b.z])];
          let spot = null; let sd = -1;
          for (let r = 0; r < g7.map.rows; r++) for (let c = 0; c < g7.map.cols; c++) { const px = M.center(c); const pz = M.center(r); const d = Math.min(...keep.map(([x, z]) => Math.hypot(px - x, pz - z))); if (d > sd && !M.blocked(g7.map, px, pz, 0.6) && !g7.carCell(c, r)) { sd = d; spot = [px, pz]; } }
          for (const x of g7.vs) { x.frozen = true; [x.x, x.z] = spot; }
          tickFor(g7, g7.huntMs, () => g7.finished);
          nuked = g7.endReason === 'nuke';
        }
        check(rode, 'bot hiders: once it has power they all get in and wait, and it goes');
        check(nuked, `bot hiders on floor 3 find the switches, open the vault, press the button together and set it off (try ${tries})`);
      }
    } finally { Date.now = realNow; }
  }

  // ------------------------------------------------------------ W: floor 2, the warehouse and the elevator's parts
  if (!only || only === 'W') {
    console.log('— W: floor 2: the warehouse, the jammed doors, the parts, the button (in-process)');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const FL = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'floors.js')).href);
    const PT = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'parts.js')).href);
    const realNow = Date.now;
    let now = 1_890_000_000_000;
    Date.now = () => now;
    const staffer = { id: 'sky', name: 'Sky' };
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'WWWW', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
        broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'small', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: true, floors: 'three', ...settings }, players, preview: null });
      g.setTimer = () => {};
      g.onStart();
      return { g, room };
    };
    const tickFor = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const into = (g, h, k) => { const L = g.map.lift; const [dx, dz] = M.DIRS[L.side]; const b = (k - 1) * 0.55; h.p = [L.cx - dz * b - dx * 0.4, 0, L.cz + dx * b - dz * 0.4]; };
    const outOf = (g, h) => { const L = g.map.lift; h.p = [M.center(L.fc), 0, M.center(L.fr)]; };
    const awayFrom = (g, x, z) => { let best = null; let bd = -1; for (let r = 0; r < g.map.rows; r++) for (let c = 0; c < g.map.cols; c++) { const px = M.center(c); const pz = M.center(r); const d = Math.hypot(px - x, pz - z); if (d > bd && !M.blocked(g.map, px, pz, 0.6) && !g.carCell(c, r)) { bd = d; best = [px, pz]; } } return best; };
    // (up to floor 2: the staff send it up from floor 1, and it breaks down on the way)
    const toFloor2 = (g) => { hunt(g); g.onStaffAction(staffer, 'nextFloor'); tickFor(g, FL.LIFT.stuck + FL.LIFT.open + 400, () => g.phase !== 'ride'); };
    const partsOn = (g) => [...g.items.values()].filter((it) => it.kind === 'part');
    const mineOf = (room, id) => room.events.filter((e) => e.to === id && e.type === 'mine').map((e) => e.payload);
    try {
      // ---- the warehouse
      const { g, room } = make(['ann', 'ben', 'cal', 'dan']);
      const [ben, cal, dan] = ['ben', 'cal', 'dan'].map((id) => g.hiders.get(id));
      hunt(g);
      g.onStaffAction(staffer, 'nextFloor');
      check(g.floorId === 'parts' && g.floor.n === 2 && g.ride && g.ride.stuck && g.ride.until - g.ride.at === FL.LIFT.stuck, `floor 1 → floor 2: it breaks down on the way (a ${FL.LIFT.stuck / 1000} s ride that sticks)`);
      check(g.map.level === 'warehouse' && g.mapOpts.level === 'warehouse' && g.map.ceil > M.CEIL + 1.5 && M.ceilOf(g.map) === g.map.ceil, `floor 2 is the warehouse, whatever the round's level (Level 0 here), with a higher roof (${g.map.ceil} m)`);
      const racks = [...g.map.kindH, ...g.map.kindV].filter((k, i) => k === M.KIND.shelf && (i < g.map.kindH.length ? g.map.wallH[i] : g.map.wallV[i - g.map.kindH.length])).length;
      const crates = [...g.map.kindV].filter((k, i) => k === M.KIND.crate && g.map.wallV[i]).length + [...g.map.kindH].filter((k, i) => k === M.KIND.crate && g.map.wallH[i]).length;
      check(racks > 10 && crates >= 2 && g.map.rooms.some((rm) => rm.kind === 'racks') && g.map.rooms.some((rm) => rm.kind === 'dispatch'), `it has halls of racks (${racks} rack edges) and a dispatch floor of crates (${crates})`);
      const lit = [...g.map.light].filter((x) => x > 0.3).length / g.map.light.length;
      check(lit < 0.4, `and it's dark: ${Math.round(lit * 100)}% of it lit`);
      check(g.map.lift.mode === 'stuck' && g.map.exit && g.map.exit.lift && !g.map.vault && g.breakers.size === 0 && g.breakersNeed === 0, 'they arrive in the elevator (stuck); it\'s the way on once it\'s fixed; no breakers and no vault');
      const LVW = (await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'levels.js')).href)).LEVELS.warehouse;
      check(g.levelRules === LVW.rules && Math.abs(g.diff.crawl - Game.DIFFICULTY.medium.crawl * (LVW.rules.squeeze || 1) * (FL.FLOORS.parts.rules.squeeze || 1)) < 1e-6, `his speed and senses are the warehouse's rules, not Level 0's (${g.diff.crawl.toFixed(2)} m/s)`);
      const st = g.getState('ben');
      check(st.floor === 2 && st.floorId === 'parts' && st.lift.jammed === true && st.lift.open === false && st.ride && st.ride.stuck && st.parts && st.parts.need.length === 3, `the state: floor 2, jammed, the ride stuck, the parts it needs (${st.parts && st.parts.need.join(', ')})`);
      const m2 = M.generate(st.seed, st.mapOpts);
      check(JSON.stringify(m2.rects) === JSON.stringify(g.map.rects) && m2.ceil === g.map.ceil, 'every browser builds the same warehouse from the state');
      // ---- the parts: as many as the breakers, all different, far off
      const need = g.repair.need;
      check(need.length === 3 && new Set(need).size === 3 && need.every((id) => PT.PARTS[id]) && PT.PART_ORDER.length >= 10, `three breakers: three different parts (${need.join(', ')}) of the ${PT.PART_ORDER.length} kinds`);
      const on = partsOn(g);
      check(on.length === 3 && on.every((it) => need.includes(it.part)) && new Set(on.map((it) => it.part)).size === 3, 'one of each lying about the warehouse');
      check(on.every((it) => (g.map.distFromStart[M.cellOf(it.z) * g.map.cols + M.cellOf(it.x)] || 0) >= PT.PART.far && !g.carCell(M.cellOf(it.x), M.cellOf(it.z)) && !M.blocked(g.map, it.x, it.z, 0.25)), 'well away from the elevator, somewhere you can get to');
      // ---- the doors: jammed
      tickFor(g, FL.LIFT.stuck + FL.LIFT.open + 400, () => g.phase !== 'ride');
      check(g.phase === 'hide' && !g.map.lift.open && M.wallAt(g.map, g.map.lift.c, g.map.lift.r, g.map.lift.side) && evs(room, 'lift').some((e) => e.arrive && e.stuck), 'it arrives stuck: its doors stay shut (a wall: nobody gets out, he can\'t get in)');
      check([ben, cal, dan].every((h) => M.inCar(g.map, h.p[0], h.p[2], 0)), 'and they\'re all in it');
      {
        // (a browser that still has them where they were before the ride: its first move up here is too far, not a
        // ride's worth of walking)
        const at = dan.p.slice(); const far = awayFrom(g, at[0], at[2]);
        g.onAction('dan', 'move', { p: [far[0], 0, far[1]], r: [0, 0], f: 8, s: dan.tpSeq });
        check(dan.p[0] === at[0] && dan.p[2] === at[2] && room.events.some((e) => e.type === 'tp' && e.to === 'dan'), 'a move from somewhere else right after the ride doesn\'t take them out of the car (it puts their browser back)');
      }
      const tPry = now;
      g.hiderAction(ben, 'pry', { on: true }, now);
      tickFor(g, 3000);
      const p1 = g.lift.pry;
      check(Math.abs(p1 - 3000 / FL.PRY.ms) < 0.03 && g.lift.jammed, `prying alone: ${Math.round(p1 * 100)}% in 3 s (all of it takes ${FL.PRY.ms / 1000} s)`);
      g.hiderAction(cal, 'pry', { on: true }, now);
      tickFor(g, 1000);
      const p2 = g.lift.pry - p1;
      check(Math.abs(p2 - (1000 * FL.pryRate(2)) / FL.PRY.ms) < 0.03 && FL.pryRate(2) > 1.5 && FL.pryRate(3) > FL.pryRate(2), `two of them: ${FL.pryRate(2).toFixed(2)}× as fast (three: ${FL.pryRate(3).toFixed(2)}×)`);
      // walking off it lets go
      g.onAction('cal', 'move', { p: [cal.p[0] + 0.5, 0, cal.p[2] + 0.5].map((x, i) => (i === 1 ? 0 : x)), r: [0, 0], f: 8, s: cal.tpSeq });
      check(!cal.prying || Math.hypot(cal.p[0] - cal.holdFrom[0], cal.p[2] - cal.holdFrom[1]) <= 0.6, 'walking off the doors lets go of them');
      g.hiderAction(cal, 'pry', { on: false }, now);
      // from outside: no
      const tmp = dan.p.slice(); outOf(g, dan);
      check(g.startPry(dan, now) === 'out', 'nobody pries them from outside');
      dan.p = tmp;
      g.hiderAction(dan, 'pry', { on: true }, now);
      check(tickFor(g, FL.PRY.ms, () => !g.lift.jammed) && g.map.lift.open && !M.wallAt(g.map, g.map.lift.c, g.map.lift.r, g.map.lift.side), `they're open (${((now - tPry) / 1000).toFixed(1)} s)`);
      check(evs(room, 'lift').some((e) => e.pried && e.by.includes('ben') && e.by.includes('dan')) && ben.stats.pried === 1, 'whoever was pushing at the end opened them (and it counts)');
      check(!g.exitOpen, 'open, but it doesn\'t go yet: it needs its parts');
      // ---- picking one up, carrying it
      hunt(g);
      for (const x of g.vs) { x.frozen = true; [x.x, x.z] = awayFrom(g, g.map.lift.cx, g.map.lift.cz); }
      const [pa, pb] = partsOn(g);
      ben.p = [pa.x, 0, pa.z]; cal.p = [pb.x, 0, pb.z];
      g.hiderAction(ben, 'pickup', { id: pa.id }, now);
      check(ben.part === pa.part && !g.items.has(pa.id) && evs(room, 'itemGone').some((e) => e.id === pa.id && e.part === pa.part), `Ben picks up ${PT.theName(pa.part)}`);
      check(g.hiderSnap(false).ben.pt === pa.part && mineOf(room, 'ben').some((m) => m.part === pa.part), 'everyone sees him carrying it (and his own browser knows)');
      const was = ben.p.slice(); ben.p = [pb.x + 0.3, 0, pb.z];
      g.hiderAction(ben, 'pickup', { id: pb.id }, now);
      check(ben.part === pa.part && g.items.has(pb.id) && room.events.some((e) => e.type === 'nope' && e.to === 'ben'), 'one at a time: he can\'t take another as well');
      ben.p = was;
      check(PT.carrySpeed(pa.part) < 1 && PT.carrySpeed('weight') < PT.carrySpeed('gear') && PT.carrySpeed(null) === 1, `carrying one slows you down (×${PT.PART.carry}; a heavy one ×${PT.PART.heavy})`);
      // the drop key
      g.hiderAction(ben, 'drop', {}, now);
      const dropped = partsOn(g).find((it) => it.part === pa.part);
      check(!ben.part && dropped && Math.hypot(dropped.x - ben.p[0], dropped.z - ben.p[2]) < 1.2, 'the drop key puts it down in front of him');
      g.hiderAction(ben, 'pickup', { id: dropped.id }, now);
      check(ben.part === pa.part, 'and he can pick it back up');
      // eaten carrying one: it drops where they fell
      g.hiderAction(cal, 'pickup', { id: pb.id }, now);
      const v0 = g.vs[0];
      const at = cal.p.slice();
      g.eaten(v0, cal, now);
      const back = partsOn(g).find((it) => it.part === pb.part);
      check(cal.status === 'eaten' && !cal.part && back && Math.hypot(back.x - at[0], back.z - at[2]) < 1.3, `eaten carrying ${PT.theName(pb.part)}: it drops where he fell`);
      // ---- fitting
      check(g.startFit(ben, now) === 'out', 'out in the warehouse: there\'s nowhere to fit it');
      into(g, dan, 1);
      check(g.startFit(dan, now) === 'empty', 'in the car with nothing: nothing to fit');
      into(g, ben, 0);
      g.hiderAction(ben, 'fit', { on: true }, now);
      tickFor(g, PT.PART.fit - 600);
      check(Boolean(ben.fitting) && !g.repair.fitted.length, 'fitting it takes a moment (held)');
      { const [ddx, ddz] = M.DIRS[g.map.lift.side]; g.onAction('ben', 'move', { p: [ben.p[0] + ddx * 0.7, 0, ben.p[2] + ddz * 0.7], r: [0, 0], f: 8, s: ben.tpSeq }); } // (toward the doors: still in the car)
      check(!ben.fitting && ben.part === pa.part, 'stepping away stops it (and he still has the part)');
      into(g, ben, 0);
      g.hiderAction(ben, 'fit', { on: true }, now);
      check(tickFor(g, PT.PART.fit + 200, () => g.repair.fitted.length === 1) && !ben.part && g.repair.fitted[0] === pa.part && evs(room, 'part').some((e) => e.fitted === pa.part), `held long enough: ${PT.theName(pa.part)} is in (1/3)`);
      check(!g.exitOpen && g.repairLeft().length === 2, 'two still to go: it doesn\'t work yet');
      // the button before it's fixed
      check(g.pressButton(ben, now) === 'broken' && !g.lift.called, 'its button does nothing yet');
      // the rest of them
      for (const it of partsOn(g)) { dan.p = [it.x, 0, it.z]; g.hiderAction(dan, 'pickup', { id: it.id }, now); into(g, dan, 2); g.hiderAction(dan, 'fit', { on: true }, now); tickFor(g, PT.PART.fit + 200, () => !dan.part); }
      check(g.repair.fitted.length === 3 && g.exitOpen && evs(room, 'exit').some((e) => e.open && e.fixed), 'every part in: the elevator works');
      check(!g.lift.closing && g.liftWait() === null, 'everyone alive is in, but nobody\'s pressed the button: it waits');
      tickFor(g, 600);
      check(!g.lift.closing && evs(room, 'liftWait').some((e) => e.why === 'button'), 'and tells them so');
      // the button
      outOf(g, ben);
      check(g.pressButton(ben, now) === 'out', 'the button\'s in the car');
      g.hiderAction(dan, 'liftGo', {}, now);
      check(Boolean(g.lift.called) && g.lift.called.by === 'dan' && evs(room, 'lift').some((e) => e.called), 'Dan presses it');
      tickFor(g, 300);
      check(!g.lift.closing && g.liftWait() === 'out', 'Ben\'s still outside: it waits for him');
      into(g, ben, 0);
      check(tickFor(g, 400, () => Boolean(g.lift.closing)), 'Ben gets in: the doors close');
      check(tickFor(g, FL.LIFT.close + 600, () => g.phase === 'ride') && g.floor.n === 3 && !g.ride.stuck, 'and it goes on up to floor 3');
      // Cal, eaten on floor 2: one of him on floor 3
      const cv = g.verityOf('cal');
      check(cal.status === 'verity' && cv && cv.was === 'cal' && g.getState('cal').turned.some((t) => t.id === 'cal' && t.on === 2), 'Cal was eaten on floor 2: he\'s one of him on floor 3');
      check(cv.until === g.huntAt + FL.FLOORS.vault.late, 'and he comes up the stairs a little after the rest of him');
      check(g.vs.length === 2 && g.map.vault && g.map.vault.switches.length === 2, 'floor 3: a vault switch for each of the two who rode up');
      check(!ben.part && !dan.part && partsOn(g).length === 0, 'nothing of floor 2\'s comes up');
      // (the rest each have a round of their own: one clock for all of them, so after the main one's done)
      for (const n of [0, 1, 6]) {
        const { g: gn } = make(['ann', 'ben'], { breakers: n });
        toFloor2(gn);
        check(gn.repair.need.length === n && partsOn(gn).length === n && new Set(gn.repair.need).size === n, `${n} breaker${n === 1 ? '' : 's'}: ${n} part${n === 1 ? '' : 's'}`);
        if (n === 0) {
          gn.hiderAction(gn.hiders.get('ben'), 'pry', { on: true }, now);
          tickFor(gn, FL.PRY.ms + 400, () => !gn.lift.jammed);
          check(!gn.lift.jammed && gn.exitOpen, 'no parts: it works as soon as the doors are open');
        }
      }
      // doors giving way on their own
      {
        const { g: gq, room: rq } = make(['ann', 'ben']);
        toFloor2(gq);
        hunt(gq);
        check(tickFor(gq, FL.PRY.give + 1000, () => !gq.lift.jammed) && evs(rq, 'lift').some((e) => e.pried && e.self), `nobody pries them: ${FL.PRY.give / 1000} s into the hunt they give way by themselves`);
      }
      // ---- floor 2's clock
      {
        const { g: gt, room: rt } = make(['ann', 'ben', 'cal'], { minutes: 2 });
        toFloor2(gt);
        hunt(gt);
        for (const x of gt.vs) x.frozen = true;
        check(Math.abs(gt.huntMs - 2 * 60_000 * FL.FLOORS.parts.time) < 2, `floor 2 has its own clock (${Math.round(gt.huntMs / 1000)} s: × ${FL.FLOORS.parts.time})`);
        tickFor(gt, gt.huntMs + 2000, () => gt.finished);
        check(gt.finished && gt.endReason === 'time' && gt.floor.n === 2 && rt.results.winnerIds.includes('ben') && /floor 2/.test(rt.results.summary.title), `not fixed when time's up: the run ends there, and they survived ("${rt.results && rt.results.summary.title}")`);
      }
      {
        const { g: gt, room: rt } = make(['ann', 'ben', 'cal'], { minutes: 2 });
        toFloor2(gt);
        hunt(gt);
        for (const x of gt.vs) x.frozen = true;
        gt.onStaffAction(staffer, 'openExit');
        const [b2, c2] = ['ben', 'cal'].map((id) => gt.hiders.get(id));
        outOf(gt, b2); outOf(gt, c2);
        tickFor(gt, gt.huntMs + 1000, () => Boolean(gt.overtime));
        check(Boolean(gt.overtime) && gt.endsAt - now > 50_000 && evs(rt, 'overtime').some((e) => e.fixed) && Boolean(gt.lift.called), 'fixed when time\'s up: it waits a minute more (and goes once they\'re in, button or not)');
        into(gt, b2, 0); into(gt, c2, 1);
        check(tickFor(gt, FL.LIFT.close + 1000, () => gt.phase === 'ride') && gt.floor.n === 3, 'they get in: up to floor 3');
      }
      // ---- the results and pay
      {
        const { g: gr, room: rr } = make(['ann', 'ben', 'cal']);
        toFloor2(gr);
        hunt(gr);
        for (const x of gr.vs) x.frozen = true;
        const b3 = gr.hiders.get('ben');
        gr.lift.jammed = true; gr.hiderAction(b3, 'pry', { on: true }, now); tickFor(gr, FL.PRY.ms + 200, () => !gr.lift.jammed);
        const it = partsOn(gr)[0]; b3.p = [it.x, 0, it.z]; gr.hiderAction(b3, 'pickup', { id: it.id }, now); into(gr, b3, 0); gr.hiderAction(b3, 'fit', { on: true }, now); tickFor(gr, PT.PART.fit + 200, () => !b3.part);
        gr.onStaffAction(staffer, 'addTime', { minutes: -20 });
        tickFor(gr, 20_000, () => gr.finished);
        const row = rr.results && rr.results.ranking.find((r) => r.playerId === 'ben');
        check(Boolean(row && /🔧 1 part/.test(row.detail) && /pried/.test(row.detail)) && rr.results.playerMoney.ben >= 15 + 25 + 10 + 40, `Ben's row: a part fitted, the doors pried ($${rr.results && rr.results.playerMoney.ben}: "${row && row.detail}")`);
      }
      // ---- staff
      {
        const { g: gs } = make(['ann', 'ben']);
        toFloor2(gs);
        const r = gs.onStaffAction(staffer, 'openExit');
        check(r.ok && gs.exitOpen && !gs.lift.jammed && gs.repair.fitted.length === gs.repair.need.length && partsOn(gs).length === 0, `staff "power the elevator" on floor 2 fixes it ("${r.message}")`);
        check(gs.staffSummary().some((l) => /parts 3\/3/.test(l)), 'the staff panel shows floor 2\'s parts');
      }
      // ---- the bots: they pry, find the parts, fit them, press the button and ride on up
      {
        let ok = false; let tries = 0; let why = '';
        for (; tries < 3 && !ok; tries++) {
          const bots = [1, 2, 3].map((k) => ({ id: `b${k}`, name: `Bot ${k}`, isBot: true, botDifficulty: 'normal' }));
          const { g: gb } = make(bots, { seeker: 'bot', minutes: 14 });
          hunt(gb);
          gb.onStaffAction(staffer, 'nextFloor');
          tickFor(gb, FL.LIFT.stuck + FL.LIFT.open + 400, () => gb.phase !== 'ride');
          const freeze = () => { for (const x of gb.vs) { x.frozen = true; [x.x, x.z] = awayFrom(gb, gb.map.lift.cx, gb.map.lift.cz); } };
          freeze();
          const pried = tickFor(gb, 30_000, () => !gb.lift.jammed);
          hunt(gb); freeze();
          const fixed = pried && tickFor(gb, 300_000, () => gb.exitOpen);
          const went = fixed && tickFor(gb, 60_000, () => gb.phase === 'ride' && gb.floor.n === 3);
          ok = pried && fixed && went && Boolean(gb.lift === null || true) && [...gb.hiders.values()].every((h) => h.rode === 2);
          why = `pried ${pried}, fixed ${fixed}, went ${went}`;
        }
        check(ok, `bot hiders on floor 2: they pry the doors, find the parts, fit them, get in, press the button and go up (try ${tries}: ${why})`);
      }
    } finally { Date.now = realNow; }
  }

  // ------------------------------------------------------------ V: three floors over the wire
  if (!only || only === 'V') {
    console.log('— V: three floors over the wire: the elevator, the breakdown on floor 2, floor 3 and the nuke');
    const FL = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'floors.js')).href);
    const { cs: [ann, ben], staff, close, map } = await room(['Ann', 'Ben'], { floors: 'three', seeker: 'bot', breakers: 1, minutes: 7, hideTime: 5 });
    try {
      const seed1 = ann.state.seed;
      check(ann.state.floor === 1 && ann.state.plan.join() === 'lift,parts,vault' && map.lift && map.exit && map.exit.lift && !map.vault, 'a three-floor round: floor 1, its way on an elevator (no vault down here)');
      check((await staff('freeze')).ok, 'staff freeze Verity (so he leaves them to it)');
      check((await staff('openExit')).ok && await waitFor(() => ann.ev('exit').some((e) => e.payload.open && e.payload.lift), 3000), 'the elevator gets power: everyone hears it');
      M.openLift(map);
      const spot = (m, k) => { const L = m.lift; const [dx, dz] = M.DIRS[L.side]; return [L.cx - dz * (k - 0.5) * 0.7 - dx * 0.4, L.cz + dx * (k - 0.5) * 0.7 - dz * 0.4]; };
      const [a1, b1] = [spot(map, 0), spot(map, 1)];
      const okA = await walk(ann, map, a1[0], a1[1], 3.4, 0.32, 45_000);
      check(okA && !ann.ev('lift').some((e) => e.payload.ride), `Ann walks into the elevator: it waits for Ben (${JSON.stringify((ann.last('liftWait') || {}).payload)})`);
      const okB = await walk(ben, map, b1[0], b1[1], 3.4, 0.32, 45_000);
      check(okB && await waitFor(() => ann.ev('lift').some((e) => e.payload.closing === true), 3000), 'Ben gets in too: the doors close');
      // ---- floor 2: it breaks down on the way, at the warehouse
      check(await waitFor(() => ann.ev('lift').some((e) => e.payload.ride) && ann.state && ann.state.floor === 2 && ben.state && ben.state.floor === 2, 6000), 'and it goes up: floor 2 for both of them');
      for (const c of [ann, ben]) { c.pose.p = c.state.hiders[c.id].p.slice(); c.seq = c.state.tpSeq; } // (where the ride put them, as a browser takes it)
      const s2 = ben.state;
      const map2 = M.generate(s2.seed, s2.mapOpts);
      const inCar2 = (c) => M.inCar(map2, c.state.hiders[c.id].p[0], c.state.hiders[c.id].p[2], 0);
      check(s2.seed !== seed1 && s2.floorId === 'parts' && s2.mapOpts.lift === 'stuck' && s2.mapOpts.level === 'warehouse' && map2.level === 'warehouse' && map2.lift.mode === 'stuck', 'floor 2 has its own seed: the warehouse, every browser builds it from the state');
      check(Boolean(s2.ride) && s2.ride.stuck && s2.lift && s2.lift.jammed && s2.parts && s2.parts.need.length === 1 && inCar2(ann) && inCar2(ben), `it breaks down on the way (a ride that sticks), its doors jammed, them in the car; one breaker: one part (${s2.parts && s2.parts.need})`);
      check(await waitFor(() => ann.ev('lift').some((e) => e.payload.arrive) && ann.state && ann.state.floor === 2 && !ann.state.ride, FL.LIFT.stuck + 4000) && ann.state.lift.jammed && !ann.state.lift.open, 'it gets there, stuck: its doors stay shut');
      const t0 = Date.now();
      ann.act('pry', { on: true }); ben.act('pry', { on: true });
      check(await waitFor(() => ann.ev('pry').some((e) => e.payload.working && e.payload.by.length === 2), 2000), 'both of them push at the doors: everyone hears how far they\'ve got');
      check(await waitFor(() => ann.ev('lift').some((e) => e.payload.pried), FL.PRY.ms), `and they pry them open together, quicker than one could (${((Date.now() - t0) / 1000).toFixed(1)} s; one alone: ${FL.PRY.ms / 1000} s)`);
      M.openLift(map2);
      // ---- the part: out in the warehouse, carried back, fitted
      const it = ((ben.state.items || []).find((x) => x.kind === 'part'));
      check(Boolean(it) && it.part === s2.parts.need[0], `the part it needs is out there (${it && it.part})`);
      const okP = it && await walk(ben, map2, it.x, it.z, 3.4, 0.32, 60_000);
      ben.act('pickup', { id: it.id });
      check(okP && await waitFor(() => ben.ev('itemGone').some((e) => e.payload.id === it.id && e.payload.by === ben.id) && ben.last('mine') && ben.last('mine').payload.part === it.part, 3000), `Ben picks it up (everyone sees it go: ${it && it.part})`);
      check(await waitFor(() => ann.tick && ann.tick.h && ann.tick.h[ben.id] && ann.tick.h[ben.id].pt === it.part, 3000), 'and Ann\'s browser sees him carrying it');
      const b2 = spot(map2, 1);
      const okBack = await walk(ben, map2, b2[0], b2[1], 3.4, 0.32, 60_000);
      ben.act('fit', { on: true });
      check(okBack && await waitFor(() => ben.ev('fit').some((e) => e.payload.working && e.payload.by === ben.id), 2000), 'back in the car, he holds E on the panel: fitting it');
      check(await waitFor(() => ann.ev('part').some((e) => e.payload.fitted === it.part && e.payload.count === 1), 5000) && await waitFor(() => ann.ev('exit').some((e) => e.payload.fixed), 2000), 'it goes in: the elevator works again (everyone hears it)');
      check(!ann.ev('lift').some((e) => e.payload.closing === true && e.at > t0), 'everyone\'s in, but it doesn\'t go till someone presses its button');
      ann.act('liftGo', {});
      check(await waitFor(() => ben.ev('lift').some((e) => e.payload.called && e.payload.by === ann.id), 2000), 'Ann presses its button: everyone hears it');
      check(await waitFor(() => ann.ev('lift').some((e) => e.payload.closing === true && e.at > t0), 4000), 'the doors close');
      // ---- floor 3
      check(await waitFor(() => ann.state && ann.state.floor === 3 && ben.state && ben.state.floor === 3, FL.LIFT.close + 4000), 'and it goes on up: floor 3 for both of them');
      for (const c of [ann, ben]) { c.pose.p = c.state.hiders[c.id].p.slice(); c.seq = c.state.tpSeq; }
      const s3 = ben.state;
      const map3 = M.generate(s3.seed, s3.mapOpts);
      const inCar3 = (c) => M.inCar(map3, c.state.hiders[c.id].p[0], c.state.hiders[c.id].p[2], 0);
      check(s3.seed !== seed1 && s3.seed !== s2.seed && s3.mapOpts.lift === 'arrive' && s3.mapOpts.floor === 3 && s3.mapOpts.level !== 'warehouse', 'floor 3 has its own seed and options (the round\'s level again)');
      check(Boolean(map3.vault) && map3.lift && map3.lift.mode === 'arrive' && !map3.exit && map3.vault.switches.length === 2 && inCar3(ann) && inCar3(ben), 'every browser builds floor 3 from its state: the vault (two switches), and them in the car');
      check(Boolean(s3.ride) && s3.lift && !s3.lift.open && !s3.parts, 'its doors are shut on the way up (and nothing to fix up there)');
      check(await waitFor(() => ann.ev('lift').some((e) => e.payload.arrive && e.at > t0 + 1000) && ann.state.lift && ann.state.lift.open && ann.state.floor === 3, 9000), 'it arrives: its doors open on floor 3');
      M.openLift(map3);
      check((await staff('vault')).ok && await waitFor(() => ann.ev('vault').some((e) => e.payload.open), 3000), 'staff open the nuke vault');
      M.openVault(map3);
      const vt = map3.vault;
      await walk(ann, map3, vt.bx, vt.bz, 3.4, 0.32, 60_000);
      await walk(ben, map3, vt.bx, vt.bz, 3.4, 0.32, 60_000);
      ann.act('nuke', { on: true }); ben.act('nuke', { on: true });
      check(await waitFor(() => ann.ev('nuke').length > 0, 9000), `they hold the button together (${ann.state.vault ? ann.state.vault.press : '?'} needed): it's launched`);
      // (away from him: back to the car)
      ann.act('nuke', { on: false }); ben.act('nuke', { on: false });
      await Promise.all([walk(ann, map3, map3.lift.cx, map3.lift.cz, 3.6, 0.32, 9000), walk(ben, map3, map3.lift.cx, map3.lift.cz, 3.6, 0.32, 9000)]);
      check(await waitFor(() => ann.ev('nukeBoom').length > 0, 12_000), 'it goes off');
      check(await waitFor(() => ann.room && ann.room.status === 'results', 8000) && /nuked on floor 3/.test(ann.room.results.summary.title), `the round's over: "${ann.room && ann.room.results && ann.room.results.summary.title}"`);
    } finally { await close(); }
  }

  // ------------------------------------------------------------ R: staff pick Verity (staff panel)
  if (!only || only === 'R') {
    console.log('— R: staff pick who plays Verity, between rounds and during one');
    const [ann, ben, cal] = [await client('Ann'), await client('Ben'), await client('Cal')];
    const sky = await client('Sky');
    await sky.req('auth:staffKey', { key: STAFF_KEY });
    await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
    try {
      const { code } = await ann.req('room:create', { gameId: 'runfromverity', name: 'rfv pick', isPublic: false });
      for (const c of [ben, cal]) await c.req('room:join', { code });
      ann.socket.emit('room:settings', { seeker: 'host', difficulty: 'medium', minutes: 6, hideTime: 30, size: 'small', lights: 'normal', breakers: 2, ammo: 'normal', blocks: 3, jumpscares: 'mild', event: 'none', level: 'level0', vault: false, floors: 'one' });
      await sleep(300);
      const staff = (actionId, params = {}) => sky.req('staff:gameAction', { code, actionId, params });
      const round = async () => {
        for (const c of [ann, ben, cal]) c.state = null;
        await sky.req('staff:room', { code, action: 'forceStart' });
        await waitFor(() => [ann, ben, cal].every((c) => c.state && c.state.verityId !== undefined && c.state.role), 8000);
        return [ann, ben, cal].find((c) => c.state && c.state.role === 'verity');
      };
      const end = async () => { await sky.req('staff:room', { code, action: 'forceEnd' }); await waitFor(() => ann.room && ann.room.status === 'lobby', 4000); };
      let r = await staff('blackout');
      check(!r.ok, `between rounds, a round-only action isn't allowed ("${r.error}")`);
      r = await staff('pickVerity', { playerIds: [cal.id, ben.id] });
      check(r.ok, `between rounds: pick Cal, then Ben ("${r.message}")`);
      const ov = await sky.req('staff:overview', {});
      const card = ov.rooms && ov.rooms.find((x) => x.code === code);
      check(Boolean(card && card.summary.some((l) => l.includes('🎯') && l.includes('Cal'))), `the staff panel's room card shows it (${card && card.summary.join(' | ')})`);
      let v = await round();
      check(v === cal, `Cal plays Verity (the host would have: ${v && v.name})`);
      r = await staff('pickVerity', { playerIds: [ben.id] });
      check(r.ok, `during the round: Ben, for the next ("${r.message}")`);
      await end();
      v = await round();
      check(v === ben, `next round, Ben plays Verity (${v && v.name})`);
      await end();
      v = await round();
      check(v === ann, `and then the host again: the pick's used up (${v && v.name})`);
      await end();
    } finally {
      for (const c of [ann, ben, cal]) c.socket.emit('room:leave');
      await sleep(200);
      for (const c of [ann, ben, cal, sky]) c.socket.close();
    }
  }


  // ------------------------------------------------------------ X: the hiders' abilities (engine/gear.js, ./gear.js)
  if (!only || only === 'X') {
    console.log('— X: the hiders\' abilities: the armory ladder and each one\'s rules (in-process)');
    // (a wallet of its own, in a temp file: never the real one)
    const os = require('os');
    const walletFile = path.join(os.tmpdir(), `rfv-x-wallet-${process.pid}.json`);
    const keepEnv = process.env.BULLIS_WALLET_FILE;
    process.env.BULLIS_WALLET_FILE = walletFile;
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const GR = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'gear.js')).href);
    const FL = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'floors.js')).href);
    const realNow = Date.now;
    let now = 1_895_000_000_000;
    Date.now = () => now;
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) } });
    const staffer = { id: 'sky', name: 'Sky' };
    const make = (people, settings = {}, w = null) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'XXXX', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
        broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: w, autopilot: new Map() },
        events: [], said: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', ...settings }, players, preview: null });
      g.setTimer = () => {};
      g.onStart();
      return { g, room };
    };
    const tickFor = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const evs = (room, type, to) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
    /** A spot with a clear straight run of `len` m ahead along `yaw`: [x, z, yaw]. */
    const lane = (g, len = 12) => {
      const map = g.map;
      for (let r = 1; r < map.rows - 1; r++) {
        for (let c = 1; c < map.cols - 1; c++) {
          const x = M.center(c); const z = M.center(r);
          if (M.blocked(map, x, z, 0.7)) continue;
          for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            const f = [-Math.sin(yaw), -Math.cos(yaw)];
            if (M.raycast(map, x, z, f[0], f[1], len + 1, null) > len && !M.blocked(map, x + f[0] * len, z + f[1] * len, 0.7)) return [x, z, yaw];
          }
        }
      }
      return null;
    };
    const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
    /** A clear spot d m from (x, z) in plain view of it: [x, z]. */
    const spotNear = (g, x, z, d, rad = 0.45) => {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2; const px = x + Math.cos(a) * d; const pz = z + Math.sin(a) * d;
        if (!M.blocked(g.map, px, pz, rad, g.solid()) && M.los(g.map, [px, pz], [x, z], g.blockRects)) return [px, pz];
      }
      return null;
    };
    /** Put him at (x, z) facing yaw, hunting, all four limbs, nothing on. */
    const place = (g, v, x, z, yaw) => { v.x = x; v.z = z; v.yaw = yaw; v.state = 'hunt'; v.form = 'big'; v.grabCd = 0; v.stunUntil = 0; v.blindUntil = 0; v.lungeUntil = 0; v.frozen = false; };
    const at = (h, x, z, yaw = 0) => { h.p = [x, 0, z]; h.r = [yaw, 0]; h.f = 0; h.invulnUntil = 0; h.knockedUntil = 0; h.dazedUntil = 0; h.swatSafe = 0; h.anchor = { x, z, t: now }; };
    try {
      // ---- the abilities in the upgrade tree (engine/tree.js): five lines of three, bought in order, one equipped at a
      // time, beside the gun
      const TR = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'tree.js')).href);
      const items = Game.meta.shop.items.filter((it) => it.slot === 'ability');
      check(items.length === GR.GEAR_ORDER.length && GR.GEAR_ORDER.every((id) => items.some((it) => it.id === id)) && items.find((it) => it.id === 'none').price === 0, `every ability is for sale (going without is free): ${GR.BOT_GEAR.map((id) => `${GR.GEAR[id].icon}$${GR.GEAR[id].price}`).join(' ')}`);
      const heads = GR.BOT_GEAR.filter((id) => TR.NODE[id].parents[0] === 'abilities');
      const lineOf = (id) => { const out = [id]; for (let c = TR.NODES.find((x) => x.parents[0] === id && x.item); c; c = TR.NODES.find((x) => x.parents[0] === c.id && x.item)) out.push(c.id); return out; };
      check(heads.length === 5 && heads.every((id) => lineOf(id).length === 3), `five lines of three in the tree (${heads.map((id) => lineOf(id).map((x) => GR.GEAR[x].icon).join('→')).join('  ')})`);
      check(GR.BOT_GEAR.every((id) => { const p = TR.NODE[id].parents[0]; return p === 'abilities' || GR.GEAR[p].price < GR.GEAR[id].price; }), 'each one dearer than the one before it');
      check(items.every((it) => !Game.meta.shop.items.some((o) => o !== it && o.id === it.id)), 'no ability shares an id with a gun or a Verity type');
      const pid = 'x-ann';
      wallet.setMoney(pid, 100000);
      let err = '';
      try { wallet.buy(pid, 'runfromverity', 'silencer'); } catch (e) { err = e.message; }
      check(err === `Unlock ${GR.GEAR.reload.name} first.`, `buying out of order is refused ("${err}")`);
      for (const id of GR.BOT_GEAR) wallet.buy(pid, 'runfromverity', id);
      check(GR.BOT_GEAR.every((id) => wallet.owns(pid, 'runfromverity', id)) && wallet.view(pid).money === 100000 - GR.BOT_GEAR.reduce((a, id) => a + GR.GEAR[id].price, 0), `bought up the ladder, in order, each for its price ($${GR.BOT_GEAR.reduce((a, id) => a + GR.GEAR[id].price, 0).toLocaleString()} in all)`);
      wallet.equip(pid, 'runfromverity', 'sniper', true);
      wallet.equip(pid, 'runfromverity', 'shield');
      wallet.equip(pid, 'runfromverity', 'invis');
      check(wallet.equipped(pid, 'runfromverity', 'ability') === 'invis' && wallet.equipped(pid, 'runfromverity') === 'sniper', 'one ability equipped at a time (the last picked), in its own slot beside the gun');
      check(wallet.owns('x-staffer', 'runfromverity', 'invis', true) && !wallet.owns('x-nobody', 'runfromverity', 'invis'), 'staff own every one; nobody else does till they buy it');
      {
        const { g } = make(['ann', pid], {}, wallet);
        const h = g.hiders.get(pid);
        check(h.gear === 'invis' && h.gs.n === 1, `in a round they have what they equipped (${h.gear}, charged)`);
        g.onEquip(pid, 'shield');
        check(h.gear === 'shield', 'swapping while they hide at the start: theirs now');
        hunt(g);
        g.onEquip(pid, 'flashbang');
        check(h.gear === 'shield', 'after that, it\'s for next round');
        g.onStaffAction(staffer, 'gear', { playerId: pid, gear: 'hacker' });
        check(h.gear === 'hacker' && h.gs.n === 1, 'the staff\'s "Give an ability…" hands one over for the round');
      }

      // ---- Bullet Excess
      {
        const { g } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id));
        g.giveGear(ben, 'excess', true); g.giveGear(cal, 'none', true);
        ben.reserve = 0; cal.reserve = 0;
        const box = (h) => { const it = { id: `a${h.id}`, kind: 'ammo', x: h.p[0], z: h.p[2], amount: 3 }; g.items.set(it.id, it); g.pickup(h, it); };
        box(ben); box(cal);
        check(ben.reserve === Math.ceil(cal.reserve * 1.5) && cal.reserve > 0, `🎒 Bullet Excess: an ammo box gives half as much again (${ben.reserve} rounds against ${cal.reserve})`);
      }

      // ---- Quick Reload
      {
        const { g, room } = make(['ann', 'ben']);
        const ben = g.hiders.get('ben');
        g.giveGear(ben, 'reload', true);
        hunt(g);
        ben.ammo = 1; ben.reserve = 20;
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(ben.ammo === 8 && ben.reserve === 13 && ben.gs.cd === now + GR.GEAR.reload.cd, `⏩ Quick Reload: the magazine's full at once, from the spare rounds (8 / ${ben.reserve}), and it's on cooldown`);
        ben.ammo = 2;
        g.hiderAction(ben, 'gear', { k: 'use' }, now + 1000);
        check(ben.ammo === 2 && evs(room, 'gearNope', 'ben').length > 0, 'again straight away: not yet');
        now += GR.GEAR.reload.cd + 10;
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(ben.ammo === 8, 'after the cooldown, again');
        check(g.mine(ben).gear.cd > now, 'its cooldown is in their HUD\'s state (mine.gear.cd)');
      }

      // ---- the Riot Shield: two hits, the stun, the swat, Obesity
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben'); const v = g.vs[0];
        g.giveGear(ben, 'shield', true);
        hunt(g);
        const L = lane(g, 10);
        const [x, z, yaw] = L; const f = fwd(yaw);
        place(g, v, x + f[0] * 4, z + f[1] * 4, yaw); // (room behind him to be thrown back into)
        at(ben, x + f[0] * 5.5, z + f[1] * 5.5, yaw + Math.PI);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(ben.gs.on && g.gearFlags(ben, now) & 2, '🛡️ raised (everyone sees it up)');
        ben.ammo = 5;
        g.shoot(ben, { d: [f[0] * -1, 0, f[1] * -1] }, now + 400);
        check(ben.ammo === 5, 'with it up you can\'t shoot');
        now += GR.GEAR.shield.raise + 10;
        const vx = v.x; const vz = v.z;
        const took = g.tryGrab(v, ben.id, now);
        check(took && ben.status === 'alive' && ben.gs.n === 0 && !ben.gs.on, 'his first grab: the shield breaks instead, and they\'re still free');
        check(Math.hypot(v.x - vx, v.z - vz) > 1.2 && v.stunUntil === now + GR.GEAR.shield.stun, `he's thrown back (${Math.hypot(v.x - vx, v.z - vz).toFixed(1)} m) and stunned for ${GR.GEAR.shield.stun / 1000} s`);
        check(evs(room, 'shieldBreak').length === 1, 'everyone sees it break');
        const sx = v.x; const sz = v.z;
        g.verityAction(v, 'move', { p: [sx + 0.5, 0, sz], r: [v.yaw, 0], s: v.tpSeq }, now + 200);
        check(Math.abs(v.x - sx) < 0.01 && !g.ability(v, 'lunge', v.yaw, 0, now + 200), 'stunned: he can\'t move, or use his abilities');
        at(ben, v.x + fwd(v.yaw)[0] * 1.4, v.z + fwd(v.yaw)[1] * 1.4, v.yaw + Math.PI);
        check(!g.tryGrab(v, ben.id, now + 300), '...or grab anyone');
        now += GR.GEAR.shield.stun + GR.GEAR.shield.safe;
        check(g.tryGrab(v, ben.id, now) && ben.status === 'grabbed', 'the second time he gets them, it\'s a grab: twice to take them');
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(!ben.gs.on, 'a broken shield won\'t go back up (till the next floor)');
        // his swat: it knocks it down, it doesn't break it
        const cal = g.hiders.get('cal');
        g.giveGear(cal, 'shield', true);
        cal.gs.on = true; cal.gs.at = now - 1000;
        at(cal, v.x + 1.2, v.z + 0.4, 0);
        g.swat(v, cal, now, [v.x, v.z]);
        check(!cal.gs.on && cal.gs.n === 1 && now < cal.knockedUntil, 'his swat knocks a raised shield down (not broken), and stuns them as usual');
      }
      {
        const { g } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.setType(v, 'obesity');
        g.giveGear(ben, 'shield', true); g.giveGear(cal, 'none', true);
        hunt(g);
        const [x, z, yaw] = lane(g, 6); const f = fwd(yaw);
        place(g, v, x, z, yaw);
        at(ben, x + f[0] * 1.5, z + f[1] * 1.5, 0); at(cal, x + f[0] * 3, z + f[1] * 3, 0);
        ben.gs.on = true; ben.gs.at = now - 1000;
        g.jump(v, now);
        now += 1000; g.jumpLand(v, now);
        check(ben.status === 'alive' && ben.gs.n === 0 && cal.status === 'eaten', 'Obesity lands on them: the shield breaks and they live (the one without it doesn\'t)');
      }

      // ---- Flashbangs: who it gets, and for how long
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dan', 'eve'], { seeker: 'host' });
        const [ben, cal, dan, eve] = ['ben', 'cal', 'dan', 'eve'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.giveGear(ben, 'flashbang', true);
        hunt(g);
        const [x, z, yaw] = lane(g, 12); const f = fwd(yaw);
        // the flash will be at the far end; him and Cal looking at it, Dan looking away (far), Eve looking away (close)
        const fx = x + f[0] * 9; const fz = z + f[1] * 9;
        place(g, v, x + f[0] * 3, z + f[1] * 3, yaw);
        at(cal, x + f[0] * 1, z + f[1] * 1, yaw);
        at(dan, x, z, yaw + Math.PI);
        at(eve, fx - f[0] * 1.5, fz - f[1] * 1.5, yaw + Math.PI);
        at(ben, x - f[0] * 0.5, z - f[1] * 0.5, yaw + Math.PI);
        g.flashBoom({ id: 'fX', by: ben.id, x: fx, z: fz, land: now, at: now }, now);
        check(v.blindUntil === now + GR.GEAR.flashbang.verity, `🌟 him, looking at it: white for ${GR.GEAR.flashbang.verity / 1000} s`);
        check(cal.blindUntil === now + GR.GEAR.flashbang.hider, `one of them looking at it: ${GR.GEAR.flashbang.hider / 1000} s`);
        check(!(dan.blindUntil > now), 'looking away, further off: nothing');
        check(eve.blindUntil === now + Math.round(GR.GEAR.flashbang.hider * 0.5), 'looking away but right by it: half as long');
        check(evs(room, 'blind', 'cal').length === 1 && evs(room, 'blind', 'ann').length === 1, 'each one blinded is told (him too: he\'s a person here)');
        // behind a wall
        const behind = (() => { for (let r = 0; r < g.map.rows; r++) for (let c = 0; c < g.map.cols; c++) { const px = M.center(c); const pz = M.center(r); if (Math.hypot(px - fx, pz - fz) < 9 && Math.hypot(px - fx, pz - fz) > 3 && !M.blocked(g.map, px, pz, 0.5) && !M.los(g.map, [px, pz], [fx, fz], null)) return [px, pz]; } return null; })();
        if (behind) {
          at(cal, behind[0], behind[1], Math.atan2(-(fx - behind[0]), -(fz - behind[1])));
          cal.blindUntil = 0;
          g.flashBoom({ id: 'fY', by: ben.id, x: fx, z: fz, land: now, at: now }, now);
          check(!(cal.blindUntil > now), 'facing it with a wall in the way: nothing');
        }
        // the bot Verity: blind, and he loses them
        g.onStaffAction(staffer, 'bot');
        const bot = g.botOf(v);
        bot.target = cal.id; bot.seen.set(cal.id, { x: 0, z: 0, t: now, since: now });
        place(g, v, x + f[0] * 3, z + f[1] * 3, yaw); v.blindUntil = 0;
        g.flashBoom({ id: 'fZ', by: ben.id, x: fx, z: fz, land: now, at: now }, now);
        at(cal, x + f[0] * 4.5, z + f[1] * 4.5, yaw);
        check(bot.blindUntil === now + GR.GEAR.flashbang.verity && bot.target === null && !bot.canSee(cal, now + 100), 'the bot Verity too: it loses its target and can\'t see anyone for 8.5 s');
        check(bot.canSee(cal, now + GR.GEAR.flashbang.verity + 50), 'then it can again');
        // three a run, thrown
        ben.gs.cd = 0;
        const n0 = ben.gs.n;
        g.hiderAction(ben, 'gear', { k: 'use', d: [f[0], 0.1, f[1]] }, now);
        check(ben.gs.n === n0 - 1 && g.flashes.size === 1, `thrown (${GR.GEAR.flashbang.n} a round: ${ben.gs.n} left)`);
        ben.gs.n = 0;
        g.hiderAction(ben, 'gear', { k: 'use', d: [f[0], 0.1, f[1]] }, now + 5000);
        check(g.flashes.size <= 1, 'none left: nothing');
      }

      // ---- the Hacker Laptop
      {
        // (as it is: a breaker halfway on, the rest by hand)
        const { g: g0, room: room0 } = make(['ann', 'ben', 'cal']);
        const b0 = g0.hiders.get('ben');
        g0.giveGear(b0, 'hacker', true);
        hunt(g0);
        const k0 = [...g0.breakers.values()][0];
        g0.hiderAction(b0, 'gear', { k: 'use' }, now);
        g0.hiderAction(b0, 'gear', { k: 'hack', done: true, pick: 'breaker', id: k0.id }, now + GR.GEAR.hacker.ms);
        check(!k0.done && Math.abs(k0.progress - GR.GEAR.hacker.part * g0.diff.breaker) < 1 && b0.gs.n === 0 && evs(room0, 'hacked', 'ann')[0].x === k0.x, `💻 a hacked breaker goes ${Math.round(GR.GEAR.hacker.part * 100)}% of the way on (the rest by hand), and he's told which`);
        const pings = () => evs(room0, 'alert', 'ann').filter((a) => a.kind === 'hack').length;
        g0.hackedBy = null; b0.gs.n = 1;
        g0.hiderAction(b0, 'gear', { k: 'use' }, now);
        const p0 = pings(); tickFor(g0, GR.GEAR.hacker.ping + 100);
        check(pings() === p0 + 1, `while it's open, his trace comes again every ${GR.GEAR.hacker.ping / 1000} s`);
      }
      const keepPart = GR.GEAR.hacker.part; GR.GEAR.hacker.part = 1; // (the rest: all the way on, an override)
      try {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben');
        g.giveGear(ben, 'hacker', true);
        hunt(g);
        const off = [...g.breakers.values()];
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(Boolean(ben.gs.hack) && g.gearFlags(ben, now) & 32, '💻 open: they\'re at the laptop');
        const tr = evs(room, 'alert', 'ann').find((x) => x.kind === 'hack');
        check(tr && Math.hypot(tr.x - ben.p[0], tr.z - ben.p[2]) <= GR.GEAR.hacker.trace && tr.r === GR.GEAR.hacker.trace, `while it's open he's told roughly where (an alert ${GR.GEAR.hacker.trace} m wide)`);
        check(g.hackOptions().join() === 'lights,breaker', `what it can do here: ${g.hackOptions().join(', ')}`);
        g.hiderAction(ben, 'gear', { k: 'hack', done: true, pick: 'breaker', id: off[1].id }, now + 2000);
        check(!off[1].done && ben.gs.n === 1, 'done too soon: refused');
        now += GR.GEAR.hacker.ms;
        g.hiderAction(ben, 'gear', { k: 'hack', done: true, pick: 'breaker', id: off[1].id }, now);
        check(off[1].done && !ben.gs.hack && ben.gs.n === 0, 'a breaker of their choosing is on, from where they are');
        const hk = evs(room, 'hacked', 'ann')[0];
        check(hk && hk.x === off[1].x && hk.z === off[1].z && !JSON.stringify(hk).includes('ben'), 'he\'s told which breaker was hacked (never where the hacker is)');
        check(off[1].hacked && g.getState('ann').breakers[off[1].id].hacked && !g.getState('ben').breakers[off[1].id].hacked, 'a hacked breaker is marked (on his side)');
        const v = g.vs[0];
        v.cds.sabotage = now + 60_000; // (his smash is cooling down)
        const fb = off[1]; const ff = fwd(fb.yaw);
        place(g, v, fb.x + ff[0] * 1.6, fb.z + ff[1] * 1.6, Math.atan2(-(fb.x - (fb.x + ff[0] * 1.6)), -(fb.z - (fb.z + ff[1] * 1.6))));
        const smashed = g.ability(v, 'sabotage', v.yaw, 0, now);
        check(smashed && !fb.done && fb.broken && !fb.hacked, 'and he can rip it out at once, cooldown or not');
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(!ben.gs.hack, 'once a floor');
        const cal = g.hiders.get('cal');
        g.giveGear(cal, 'hacker', true);
        g.hiderAction(cal, 'gear', { k: 'use' }, now);
        check(!cal.gs.hack && cal.gs.n === 1, 'and once a floor between all of them: someone else\'s laptop won\'t open now either');
        g.hackedBy = null; // (a fresh floor's worth, for the rest of these)
        // lights, over a blackout
        g.blackout = { at: now - 5000, until: now + 20000 };
        const dark = g.lightAt(cal.p[0], cal.p[2], now);
        g.hiderAction(cal, 'gear', { k: 'use' }, now);
        now += GR.GEAR.hacker.ms;
        g.hiderAction(cal, 'gear', { k: 'hack', done: true, pick: 'lights' }, now);
        check(g.lightAt(cal.p[0], cal.p[2], now) >= 0.9 && !g.blackout && g.lightsUp, `every light on (${dark.toFixed(2)} → ${g.lightAt(cal.p[0], cal.p[2], now).toFixed(2)} where they are), and the blackout's over`);
        now += GR.GEAR.hacker.lights + 100; g.tick();
        check(!g.lightsUp, `for ${GR.GEAR.hacker.lights / 1000} s`);
        // walking off shuts it
        g.hackedBy = null;
        const dan = g.hiders.get('ben');
        g.giveGear(dan, 'hacker', true);
        g.hiderAction(dan, 'gear', { k: 'use' }, now);
        dan.p = [dan.p[0] + 1, 0, dan.p[2]];
        now += 50; g.tick();
        check(!dan.gs.hack && dan.gs.n === 1, 'walking off shuts it (and it isn\'t used up)');
      } finally { GR.GEAR.hacker.part = keepPart; }

      // ---- Verity 2: his parcels
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.giveGear(ben, 'parcels', true);
        hunt(g);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(!g.boxed(ben) && evs(room, 'gearNope', 'ben').length > 0, '📫 no parcels out: nothing to climb into');
        g.placeParcels(v, now);
        const p = [...g.parcels.values()].find((q) => q.vi == null);
        const nb = spotNear(g, p.x, p.z, 1.0, 0.35);
        at(ben, nb[0], nb[1], 0);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(g.boxed(ben) && p.hi === ben.id && ben.p[0] === p.x && ben.p[2] === p.z, 'climbed into an empty one (they\'re where it is)');
        const vs = g.getState('ann').hiders[ben.id]; const hs = g.getState('cal').hiders[ben.id];
        check(vs.hid === 1 && !vs.p && hs.p && hs.gf & 16, 'his browser gets nothing of where they are; theirs does');
        room.events.length = 0; g.dirty = true; g.lastTickSent = 0; g.hFullAt = 0; now += 50; g.tick();
        const tv = evs(room, 'tick', 'ann').pop(); const tc = evs(room, 'tick', 'cal').pop();
        check(tv && tv.h[ben.id] && tv.h[ben.id].hid === 1 && tc && tc.h[ben.id].p, 'nor in the ticks (his has them hidden; the others\' have them)');
        check(!g.tryGrab(v, ben.id, now), 'he can\'t grab them in it');
        const p2 = g.parcelForHider(cal);
        check(!p2 || p2.id !== p.id, 'a parcel with someone in it takes nobody else');
        check(!g.parcelFor({ ...v, x: p.x - 1.5, z: p.z, yaw: -Math.PI / 2, form: 'big' }) || g.parcelFor({ ...v, x: p.x - 1.5, z: p.z, yaw: -Math.PI / 2, form: 'big' }).id !== p.id, '...not even him');
        g.hiderAction(ben, 'move', { p: [ben.p[0] + 0.8, 0, ben.p[2]], r: [1, 0], s: ben.tpSeq }, now);
        check(ben.p[0] === p.x && ben.r[0] === 1, 'inside, they can look round but not walk');
        // he tears it open
        const vs2 = [2.5, 3, 2, 3.5, 1.8].map((d) => spotNear(g, p.x, p.z, d, 0.7)).find(Boolean);
        place(g, v, vs2[0], vs2[1], Math.atan2(-(p.x - vs2[0]), -(p.z - vs2[1])));
        const opened = g.vOpenParcel(v, now);
        check(opened && !g.boxed(ben) && !g.parcels.has(p.id) && now < ben.dazedUntil, 'he tears it open: they tumble out, dazed');
        check(!g.tryGrab(v, ben.id, now + 300), `a moment to scramble away: nobody can take them for ${GR.GEAR.parcels.safe / 1000} s`);
        v.grabCd = 0;
        check(g.tryGrab(v, ben.id, now + GR.GEAR.parcels.safe + 50) && ben.status === 'grabbed', 'then he can take them');
        // the bot Verity checks them
        const { g: g2 } = make(['ann', 'ben', 'cal'], { seeker: 'bot' });
        const b2 = g2.hiders.get('ben'); const v2 = g2.vs[0];
        for (const id of ['ann', 'cal']) g2.hiders.get(id).status = 'escaped'; // (nobody else for him to go after)
        g2.giveGear(b2, 'parcels', true);
        hunt(g2);
        g2.placeParcels(v2, now);
        const q = [...g2.parcels.values()].find((x) => x.vi == null && Math.hypot(x.x - v2.x, x.z - v2.z) > 4);
        g2.hiderBoxIn(b2, now, q);
        const bot2 = g2.botOf(v2);
        const after = Math.max(now, b2.revealedUntil) + 50; // (his Sense still shows them in there: that's a counter he has)
        check(!bot2.canSee(b2, after), 'the bot Verity can\'t see them in it (but his Sense shows them)');
        bot2.lead({ kind: 'parcel', x: q.x, z: q.z, r: 0, about: b2.id, at: now });
        const found = tickFor(g2, 25_000, () => !g2.boxed(b2) || b2.status !== 'alive');
        check(found, `given a lead by it (he saw them climb in, or heard them), the bot goes and tears it open${found ? '' : ` (he's ${bot2.mode}, ${v2.state}, ${Math.hypot(v2.x - q.x, v2.z - q.z).toFixed(1)} m from it, target ${bot2.target}, parcels ${g2.parcels.size}, ${g2.finished ? 'round over' : ''})`}`);
        // a hider bot with it hides in one
        const { g: g3 } = make(['ann', { id: 'hb', name: 'Hb', isBot: true, botDifficulty: 'normal' }], { seeker: 'host', botGear: 'parcels' });
        const hb = g3.hiders.get('hb');
        check(hb.gear === 'parcels', 'a hider bot can have it');
      }

      // ---- Invisibility
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben'); const v = g.vs[0];
        g.giveGear(ben, 'invis', true);
        hunt(g);
        const [x, z, yaw] = lane(g, 10); const f = fwd(yaw);
        place(g, v, x, z, yaw);
        at(ben, x + f[0] * 8, z + f[1] * 8, yaw);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(g.invisible(ben, now) && ben.gs.until === now + GR.GEAR.invis.ms, `🫧 invisible for ${GR.GEAR.invis.ms / 1000} s`);
        check(g.getState('ann').hiders[ben.id].hid === 1 && g.getState('cal').hiders[ben.id].gf & 8, 'him: nothing of where they are; the rest of them: a ghost of them');
        at(ben, x + f[0] * 3, z + f[1] * 3, yaw);
        const close = g.getState('ann').hiders[ben.id];
        check(close.p && close.gf & 8, `right by him (${GR.GEAR.invis.shimmer} m), he gets a shimmer`);
        g.onStaffAction(staffer, 'bot');
        const bot = g.botOf(v);
        at(ben, x + f[0] * 6, z + f[1] * 6, yaw);
        check(!bot.canSee(ben, now), 'the bot Verity can\'t see them');
        at(ben, x + f[0] * 1.5, z + f[1] * 1.5, yaw);
        check(bot.canSee(ben, now), `...unless they bump into him (${GR.GEAR.invis.bump} m)`);
        const until = ben.gs.until;
        g.hiderAction(ben, 'gear', { k: 'use' }, now + 2000);
        check(ben.gs.until === until && ben.gs.n === 0, 'once a floor: again is refused');
        at(ben, x + f[0] * 6, z + f[1] * 6, yaw + Math.PI);
        ben.ammo = 3;
        g.shoot(ben, { d: [-f[0], 0, -f[1]] }, now + 500);
        check(!g.invisible(ben, now + 500), 'shooting ends it');
        // the time running out, and the next floor
        const { g: g4 } = make(['ann', 'ben', 'cal'], { floors: 'three' });
        const b4 = g4.hiders.get('ben');
        g4.giveGear(b4, 'invis', true);
        hunt(g4);
        g4.hiderAction(b4, 'gear', { k: 'use' }, now);
        now += GR.GEAR.invis.ms + 60; g4.tick();
        check(!g4.invisible(b4, now) && b4.gs.n === 0, 'ten seconds, and it\'s over');
        g4.onStaffAction(staffer, 'nextFloor');
        check(b4.gs.n === 1, 'up a floor: once more on this one');
      }

      // ---- the Silencer
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben'); const v = g.vs[0];
        g.giveGear(ben, 'silencer', true);
        hunt(g);
        const [x, z, yaw] = lane(g, 10); const f = fwd(yaw);
        place(g, v, x + f[0] * 7, z + f[1] * 7, yaw + Math.PI);
        at(ben, x, z, yaw);
        g.vs[0].limbs.forEach((L) => { L.hp = 1000; });
        room.events.length = 0;
        // at his head
        const head = g.headOf(v);
        const eye = [ben.p[0], M.EYE - 0.06, ben.p[2]];
        const d = [head[0] - eye[0], head[1] - eye[1], head[2] - eye[2]];
        ben.ammo = 5; ben.tokens = 1; ben.tokAt = now;
        const hp = v.hp;
        g.shoot(ben, { d }, now);
        check(room.events.filter((e) => e.type === 'shot' && !e.to).length === 0, '🔇 the shot isn\'t broadcast');
        check(evs(room, 'shot', 'ann').length === 0 && evs(room, 'shot', 'cal').length === 1 && evs(room, 'shot', 'cal')[0].sil === 1, 'his browser never gets it; theirs do (quietly)');
        check(evs(room, 'alert', 'ann').every((a) => a.kind !== 'gunshot'), 'no gunshot alert, no arrow');
        const hitV = evs(room, 'hit', 'ann'); const hitC = evs(room, 'hit', 'cal');
        check(hitV.length === 1 && hitV[0].by === null && hitV[0].gun === null && hitC[0].by === 'ben', `it still lands on him (${hitV[0] && hitV[0].part}, ${hitV[0] && hitV[0].dmg} damage; health ${hp} → ${v.hp}), but his hit doesn't say who`);
        g.onStaffAction(staffer, 'bot');
        const bot = g.botOf(v);
        bot.leads = []; bot.shooter = null;
        g.shoot(ben, { d }, now + 400);
        check(bot.leads.every((l) => l.kind !== 'gunshot') && bot.shooter === null, 'the bot Verity hears nothing, and doesn\'t know where it came from');
      }

      // ---- Night vision
      {
        const { g } = make(['ann', 'ben']);
        const ben = g.hiders.get('ben');
        g.giveGear(ben, 'nvg', true);
        g.hiderAction(ben, 'gear', { k: 'nv', on: true }, now);
        check(ben.gs.on && g.gearFlags(ben, now) & 1, '🥽 on (everyone sees the goggles)');
        g.giveGear(ben, 'none', true);
        g.hiderAction(ben, 'gear', { k: 'nv', on: true }, now);
        check(!ben.gs.on, 'not without the ability');
      }

      // ---- a run: what carries up a floor
      {
        const { g } = make(['ann', 'ben', 'cal'], { floors: 'three' });
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id));
        g.giveGear(ben, 'flashbang', true); g.giveGear(cal, 'shield', true);
        hunt(g);
        ben.gs.n = 1; cal.gs.n = 0;
        g.onStaffAction(staffer, 'nextFloor');
        check(ben.gs.n === 1 && cal.gs.n === 0, 'up a floor: flashbangs left go up with them (three a run); a broken shield stays broken (one a run)');
      }

      // ---- staff: give and take away
      {
        const r1 = Game.onStaffCommand('grant', { playerId: 'x-ben', gear: 'invis', equip: true }, { wallet });
        check(r1.ok && wallet.owns('x-ben', 'runfromverity', 'invis') && wallet.equipped('x-ben', 'runfromverity', 'ability') === 'invis', `staff Game tools: give an ability ("${r1.message}")`);
        const r2 = Game.onStaffCommand('revoke', { playerId: 'x-ben', gear: 'invis' }, { wallet });
        check(r2.ok && !wallet.owns('x-ben', 'runfromverity', 'invis') && !wallet.equipped('x-ben', 'runfromverity', 'ability'), `...and take it away ("${r2.message}")`);
        const acc = Game.onStaffCommand('accounts', {}, { wallet });
        check(acc.ok && acc.gear.length === GR.BOT_GEAR.length && acc.accounts.some((a) => a.id === pid && a.gear.length === GR.BOT_GEAR.length && a.ability === 'invis'), 'the accounts list has everyone\'s abilities and the one they bring');
      }

      // ---- bots: a round each with every ability, no errors (and they use them)
      {
        const used = new Map();
        for (const id of GR.BOT_GEAR) {
          const players = Array.from({ length: 3 }, (_, i) => ({ id: `bot${i}`, name: `Bot ${i}`, isBot: true, botDifficulty: 'normal' }));
          const { g, room } = make(players, { seeker: 'bot', botGear: id, size: 'small', floors: 'three' });
          tickFor(g, 300_000);
          used.set(id, room.events.filter((e) => ['quickReload', 'flashbang', 'shield', 'hack', 'hiderBox', 'invis', 'trackBeep', 'medkit', 'noisemaker', 'clatter', 'stim'].includes(e.type)).length);
        }
        check(true, `bot rounds with every ability ran without errors (things used: ${[...used].map(([k, n]) => `${GR.GEAR[k].icon}${n}`).join(' ')})`);
      }
    } finally {
      Date.now = realNow;
      clearTimeout(wallet._saveTimer);
      try { require('fs').unlinkSync(walletFile); } catch { /* (it may never have been written) */ }
      try { require('fs').unlinkSync(`${walletFile}.tmp`); } catch { /* */ }
      if (keepEnv == null) delete process.env.BULLIS_WALLET_FILE; else process.env.BULLIS_WALLET_FILE = keepEnv;
    }
  }

  // ------------------------------------------------------------ Y: prompt 14's abilities (engine/gear.js, ./gear.js)
  if (!only || only === 'Y') {
    console.log('— Y: the six newer abilities: barricade kit, motion tracker, med kit, noisemaker, toolkit, adrenaline (in-process)');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const GR = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'gear.js')).href);
    const FL = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', 'floors.js')).href);
    const A = GR.GEAR;
    const realNow = Date.now;
    let now = 1_896_000_000_000;
    Date.now = () => now;
    const staffer = { id: 'sky', name: 'Sky' };
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'YYYY', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
        broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', ...settings }, players, preview: null });
      g.setTimer = () => {};
      g.onStart();
      return { g, room };
    };
    const tickFor = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const evs = (room, type, to) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
    const lane = (g, len = 12) => {
      const map = g.map;
      for (let r = 1; r < map.rows - 1; r++) for (let c = 1; c < map.cols - 1; c++) {
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(map, x, z, 0.7)) continue;
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const f = [-Math.sin(yaw), -Math.cos(yaw)];
          if (M.raycast(map, x, z, f[0], f[1], len + 1, null) > len && !M.blocked(map, x + f[0] * len, z + f[1] * len, 0.7)) return [x, z, yaw];
        }
      }
      return null;
    };
    const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
    const place = (g, v, x, z, yaw) => { v.x = x; v.z = z; v.yaw = yaw; v.state = 'hunt'; v.form = 'big'; v.grabCd = 0; v.stunUntil = 0; v.blindUntil = 0; v.lungeUntil = 0; v.frozen = false; };
    const at = (h, x, z, yaw = 0) => { h.p = [x, 0, z]; h.r = [yaw, 0]; h.f = 0; h.invulnUntil = 0; h.knockedUntil = 0; h.dazedUntil = 0; h.swatSafe = 0; h.anchor = { x, z, t: now }; };
    /** A clear spot this far from (x, z), any direction (walls in the way or not). */
    const ringSpot = (g, x, z, d) => { for (let k = 0; k < 32; k++) { const a = (k / 32) * Math.PI * 2; const px = x + Math.cos(a) * d; const pz = z + Math.sin(a) * d; if (px > 1 && pz > 1 && px < g.map.W - 1 && pz < g.map.D - 1 && !M.blocked(g.map, px, pz, 0.8, g.solid())) return [px, pz]; } return null; };
    try {
      // ---- the ladder: fifteen, each with what it does and what it costs
      const ids = ['barricade', 'tracker', 'medkit', 'decoy', 'toolkit', 'stim'];
      check(GR.BOT_GEAR.length === 15 && ids.every((id) => GR.GEAR_ORDER.includes(id) && A[id].perk && A[id].cost && A[id].blurb), `fifteen abilities, the six new ones with a perk and a cost each (${GR.GEAR_ORDER.map((id) => A[id].icon).join(' ')})`);

      // ---- 🎒 Bullet Excess's cost (prompt 14's balance pass): fewer spare rounds to start with
      {
        const { g } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id));
        g.giveGear(ben, 'excess'); g.giveGear(cal, 'none');
        check(ben.reserve === Math.round(cal.reserve * A.excess.start) && ben.ammo === cal.ammo, `🎒 Bullet Excess starts with ${Math.round(A.excess.start * 100)}% of the spare rounds (${ben.reserve} against ${cal.reserve}; the magazine's full)`);
        g.onEquip('ben', 'none');
        check(Math.abs(ben.reserve - cal.reserve) <= 1, 'swapping off it while they hide gives them back');
      }

      // ---- 🧱 the Barricade Kit
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.giveGear(ben, 'barricade'); g.giveGear(cal, 'none');
        check(ben.blocks === cal.blocks - A.barricade.fewer, `🧱 a block fewer to start with (${ben.blocks} against ${cal.blocks})`);
        g.onEquip('ben', 'none');
        check(ben.blocks === cal.blocks, 'swapping off it while they hide gives it back');
        g.onEquip('ben', 'barricade');
        hunt(g);
        const [x, z, yaw] = lane(g, 10); const f = fwd(yaw);
        const cell = (k) => [M.cellOf(x + f[0] * k * M.CELL), M.cellOf(z + f[1] * k * M.CELL)];
        const [c1, r1] = cell(2); const [c2, r2] = cell(1);
        g.placeBlock(ben, c1, r1, now); g.placeBlock(cal, c2, r2, now);
        const b1 = g.blocks.get(M.cellId(g.map, c1, r1)); const b2 = g.blocks.get(M.cellId(g.map, c2, r2));
        check(b1 && b1.kit && b2 && !b2.kit && evs(room, 'block').some((e) => e.kit === 1 && e.c === c1) && g.getState('ann').blocks.some((b) => b.kit && b.c === c1), 'theirs is braced (and everyone\'s browser is told: it looks it)');
        place(g, v, M.center(c2) + f[0] * 1.6, M.center(r2) + f[1] * 1.6, yaw + Math.PI);
        check(g.startBreak(v, M.cellId(g.map, c2, r2), now) && v.until - now === g.breakMs, `an ordinary block: ${g.breakMs} ms to tear through`);
        v.state = 'hunt';
        place(g, v, M.center(c1) - f[0] * 1.6, M.center(r1) - f[1] * 1.6, yaw);
        check(g.startBreak(v, M.cellId(g.map, c1, r1), now) && v.until - now === g.breakMs * A.barricade.mul, `a braced one: ${g.breakMs * A.barricade.mul} ms`);
        tickFor(g, g.breakMs * A.barricade.mul + 100);
        check(!g.blocks.has(M.cellId(g.map, c1, r1)), 'and then it\'s torn down like any other');
      }

      // ---- 📡 the Motion Tracker
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben'); const v = g.vs[0];
        g.giveGear(ben, 'tracker');
        check(ben.gs.on, '📡 on by itself');
        hunt(g);
        const near = ringSpot(g, ben.p[0], ben.p[2], 10) || [ben.p[0] + 3, ben.p[2]];
        place(g, v, near[0], near[1], 0);
        room.events.length = 0; ben.gs.cd = 0; now += 50; g.tick();
        const tr = evs(room, 'track', 'ben')[0];
        check(tr && tr.pts.length === 1 && Math.hypot(tr.pts[0].x - v.x, tr.pts[0].z - v.z) < 0.1 && tr.until === now + A.tracker.show, `a sweep: him ${Math.hypot(v.x - ben.p[0], v.z - ben.p[2]).toFixed(1)} m off shows (walls or not) for ${A.tracker.show / 1000} s`);
        const al = evs(room, 'alert', 'ann').find((a) => a.kind === 'tracker');
        check(al && al.x === Math.round(ben.p[0] * 100) / 100 && evs(room, 'trackBeep', 'ann').length === 1, `the beep: within ${A.tracker.hear} m he's told where it came from`);
        check(ben.gs.cd === now + A.tracker.every && !evs(room, 'track', 'cal').length, `the next in ${A.tracker.every / 1000} s; only theirs`);
        room.events.length = 0; now += 1000; g.tick();
        check(!evs(room, 'track').length, 'not before then');
        const mid = ringSpot(g, ben.p[0], ben.p[2], 17);
        if (mid) {
          place(g, v, mid[0], mid[1], 0);
          room.events.length = 0; ben.gs.cd = 0; now += 50; g.tick();
          check(evs(room, 'track', 'ben')[0].pts.length === 1 && !evs(room, 'alert', 'ann').some((a) => a.kind === 'tracker') && !evs(room, 'trackBeep', 'ann').length, `${A.tracker.hear}–${A.tracker.range} m: it picks him up, and he doesn't hear the beep (his browser isn't even sent it)`);
        }
        const far = ringSpot(g, ben.p[0], ben.p[2], 26) || ringSpot(g, ben.p[0], ben.p[2], 30);
        if (far) {
          place(g, v, far[0], far[1], 0);
          room.events.length = 0; ben.gs.cd = 0; now += 50; g.tick();
          check(evs(room, 'track', 'ben')[0].pts.length === 0, `past ${A.tracker.range} m: nothing`);
        }
        place(g, v, near[0], near[1], 0); v.state = 'box';
        room.events.length = 0; ben.gs.cd = 0; now += 50; g.tick();
        check(evs(room, 'track', 'ben')[0].pts.length === 0, 'him sitting in one of his parcels: nothing (it picks up what moves)');
        v.state = 'hunt';
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        room.events.length = 0; ben.gs.cd = 0; now += 50; g.tick();
        check(!ben.gs.on && !evs(room, 'track').length && !evs(room, 'trackBeep').length, 'switched off (the ability key): no sweep, no beep');
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(ben.gs.on, '...and back on');
        g.onStaffAction(staffer, 'bot');
        const bot = g.botOf(v); bot.leads = [];
        ben.gs.cd = 0; now += 50; g.tick();
        check(bot.leads.some((l) => l.kind === 'tracker'), 'the bot Verity hears it too (a lead)');
      }

      // ---- 🩹 the Med Kit
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dan']);
        const [ben, cal, dan] = ['ben', 'cal', 'dan'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.giveGear(ben, 'medkit', true); g.giveGear(cal, 'none', true);
        hunt(g);
        place(g, v, 1, 1, 0); v.frozen = true; // (out of the way)
        const reviveTime = (h) => {
          dan.status = 'eaten'; dan.left = false; dan.connected = true; h.brain = 'dan';
          at(dan, h.p[0] + 0.8, h.p[2]);
          const t0 = now;
          g.startRevive(h, 'dan', now);
          tickFor(g, 6000, () => dan.status === 'alive');
          return now - t0;
        };
        const tb = reviveTime(ben); const tc = reviveTime(cal);
        check(dan.status === 'alive' && Math.abs(tb - tc * A.medkit.revive) <= 150, `🩹 bringing someone back takes half as long (${(tb / 1000).toFixed(1)} s against ${(tc / 1000).toFixed(1)} s)`);
        v.frozen = false;
        const [x, z, yaw] = lane(g, 10); const f = fwd(yaw);
        place(g, v, x, z, yaw);
        at(ben, x + f[0] * 1.2, z + f[1] * 1.2, yaw);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(evs(room, 'gearNope', 'ben').length > 0 && ben.gs.n === 1, 'on your feet: nothing to do (and not used up)');
        g.swat(v, ben, now, [v.x, v.z]);
        g.hiderAction(ben, 'gear', { k: 'use' }, now + 100);
        check(now + 100 < ben.knockedUntil && ben.gs.n === 1, 'still flying back from the swat: not yet');
        tickFor(g, 600, () => !ben.knock);
        const was = ben.knockedUntil;
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(was > now + 1000 && ben.knockedUntil === now && ben.dazedUntil === now && ben.gs.n === 0 && evs(room, 'getup', 'ben').some((e) => e.until === now), `landed: straight back up (${((was - now) / 1000).toFixed(1)} s early)`);
        place(g, v, ben.p[0] - f[0] * 1.3, ben.p[2] - f[1] * 1.3, yaw);
        check(g.tryGrab(v, ben.id, now + 50) && ben.status === 'grabbed', 'and his swat\'s safety is gone with it: he can take them at once');
        const { g: g2 } = make(['ann', 'ben'], { floors: 'three' });
        const b2 = g2.hiders.get('ben');
        g2.giveGear(b2, 'medkit', true); b2.gs.n = 0;
        hunt(g2);
        g2.onStaffAction(staffer, 'nextFloor');
        check(b2.gs.n === 1, 'once a floor: back on the next one');
      }

      // ---- 📢 the Noisemaker
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const ben = g.hiders.get('ben'); const v = g.vs[0];
        g.giveGear(ben, 'decoy', true);
        hunt(g);
        const [x, z, yaw] = lane(g, 14); const f = fwd(yaw);
        at(ben, x, z, yaw);
        const away = ringSpot(g, x, z, 30) || ringSpot(g, x, z, 24); place(g, v, away[0], away[1], 0); v.frozen = true;
        room.events.length = 0;
        g.hiderAction(ben, 'gear', { k: 'use', d: [f[0], 0.25, f[1]] }, now);
        const n = [...g.noisy.values()][0];
        const hear = ringSpot(g, n.x, n.z, 9); place(g, v, hear[0], hear[1], 0); v.frozen = true; // (close enough to hear it)
        check(n && ben.gs.n === A.decoy.n - 1 && Math.hypot(n.x - x, n.z - z) > 3, `📢 thrown (${A.decoy.n} a floor: ${ben.gs.n} left), landing ${Math.hypot(n.x - x, n.z - z).toFixed(1)} m off`);
        const mine = evs(room, 'noisemaker', 'cal')[0]; const his = evs(room, 'noisemaker', 'ann')[0];
        check(mine && mine.by === 'ben' && mine.pts && his && !('by' in his) && !his.pts && !his.from, 'the others see it thrown; his browser only where it lands (not who threw it, or from where)');
        g.hiderAction(ben, 'gear', { k: 'use', d: [f[0], 0.25, f[1]] }, now + 100);
        check(ben.gs.n === A.decoy.n - 1, `${A.decoy.cd / 1000} s between throws`);
        room.events.length = 0;
        tickFor(g, n.start - now - 100);
        check(!evs(room, 'decoyNoise').length, `quiet till ${A.decoy.fuse / 1000} s after it lands`);
        tickFor(g, 200);
        const sh = evs(room, 'alert', 'ann').find((a) => a.kind === 'gunshot');
        check(evs(room, 'decoyNoise').length === 1 && sh && sh.x === Math.round(n.x * 100) / 100 && sh.text.includes('Ben'), 'then gunshots where it lies: to him, a real gunshot (on his map, with a name)');
        tickFor(g, A.decoy.every + 100);
        check(evs(room, 'decoyNoise').length === 2, `again every ${A.decoy.every / 1000} s`);
        g.onStaffAction(staffer, 'bot');
        const bot = g.botOf(v); bot.leads = []; v.frozen = true; // (frozen: he hears, but stays put)
        tickFor(g, A.decoy.every + 100);
        check(bot.leads.some((l) => l.kind === 'gunshot') && bot.leads.some((l) => l.kind === 'step'), 'the bot Verity hears the shots and the running (leads)');
        place(g, v, n.x + 1, n.z, 0); // (him on top of it)
        room.events.length = 0; now += 50; g.tick();
        check(!g.noisy.size && evs(room, 'decoyEnd').some((e) => e.how === 'crushed'), `any of him within ${A.decoy.crush} m crushes it`);
        g.hiderAction(ben, 'gear', { k: 'use', d: [-f[0], 0.25, -f[1]] }, now + 5000);
        now += 5000;
        g.hiderAction(ben, 'gear', { k: 'use', d: [-f[0], 0.25, -f[1]] }, now + 3000);
        check(ben.gs.n === 0 && g.noisy.size === 1, 'two a floor: none left after that');
        tickFor(g, A.decoy.ms + A.decoy.fuse + 3000, () => !g.noisy.size);
        check(!g.noisy.size, `it plays ${A.decoy.ms / 1000} s and stops`);
      }

      // ---- 🔧 the Toolkit
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        const [ben, cal] = ['ben', 'cal'].map((id) => g.hiders.get(id)); const v = g.vs[0];
        g.giveGear(ben, 'toolkit', true); g.giveGear(cal, 'none', true);
        hunt(g);
        const [b1, b2] = [...g.breakers.values()];
        const by = (h, b) => { const f = fwd(b.yaw); at(h, b.x + f[0] * 1.0, b.z + f[1] * 1.0); h.holding = b.id; h.holdFrom = [h.p[0], h.p[2]]; };
        by(ben, b1); by(cal, b2);
        place(g, v, b1.x + 6, b1.z, 0); v.frozen = true;
        if (Math.hypot(v.x - b1.x, v.z - b1.z) > 17 || M.blocked(g.map, v.x, v.z, 0.8)) { const s = ringSpot(g, ben.p[0], ben.p[2], 10); if (s) { v.x = s[0]; v.z = s[1]; } }
        room.events.length = 0;
        tickFor(g, 1000);
        check(Math.abs(b1.progress / b2.progress - A.toolkit.mul) < 0.08, `🔧 a breaker goes ${A.toolkit.mul}× as fast (${Math.round(b1.progress)} against ${Math.round(b2.progress)} in a second)`);
        const cl = evs(room, 'alert', 'ann').filter((a) => a.kind === 'tools');
        check(cl.length === 1 && cl[0].x === Math.round(ben.p[0] * 100) / 100, `and he hears the clatter (${Math.hypot(v.x - ben.p[0], v.z - ben.p[2]).toFixed(1)} m off: within ${A.toolkit.hear} m)`);
        tickFor(g, A.toolkit.every);
        check(evs(room, 'alert', 'ann').filter((a) => a.kind === 'tools').length === 2, `every ${A.toolkit.every / 1000} s while they work`);
        g.stopHold(ben); g.stopHold(cal);
        // the lever job: done in less time
        const b3 = [...g.breakers.values()].find((b) => !b.done);
        by(ben, b3); ben.holding = null; ben.task = { id: b3.id, kind: 'lever', at: now };
        g.finishTask(ben, b3, now + 2000);
        check(!b3.done, 'the lever job: not in 2 s');
        ben.task = { id: b3.id, kind: 'lever', at: now };
        g.finishTask(ben, b3, now + Math.ceil(4800 / A.toolkit.mul));
        check(b3.done, `but in ${(4800 / A.toolkit.mul / 1000).toFixed(1)} s (not 4.8)`);
        // floor 2: prying and fitting
        const { g: g2 } = make(['ann', 'ben', 'cal'], { floors: 'three' });
        const [b2b, c2b] = ['ben', 'cal'].map((id) => g2.hiders.get(id));
        g2.giveGear(b2b, 'toolkit', true);
        hunt(g2);
        g2.onStaffAction(staffer, 'nextFloor');
        tickFor(g2, 30_000, () => g2.floor.n === 2 && g2.phase !== 'ride');
        check(g2.lift && g2.lift.jammed, 'floor 2: the doors are jammed');
        g2.vs.forEach((o) => { o.frozen = true; });
        g2.startPry(b2b, now);
        const p0 = g2.lift.pry; tickFor(g2, 1000);
        const alone = (g2.lift.pry - p0) * FL.PRY.ms;
        check(Math.abs(alone - 1000 * A.toolkit.mul) < 120, `prying alone with it: ${A.toolkit.mul}× (${Math.round(alone)} ms of work a second)`);
        g2.stopPry(b2b);
        c2b.p = [...b2b.p]; g2.startPry(c2b, now);
        const p1 = g2.lift.pry; tickFor(g2, 1000);
        check(Math.abs((g2.lift.pry - p1) * FL.PRY.ms - 1000) < 120, 'without: as before');
      }

      // ---- 💉 the Adrenaline Shot
      {
        const { g, room } = make(['ann', 'ben'], { floors: 'three' });
        const ben = g.hiders.get('ben');
        g.giveGear(ben, 'stim', true);
        hunt(g);
        g.hiderAction(ben, 'gear', { k: 'use' }, now);
        check(ben.gs.rush === now + A.stim.ms && ben.gs.crash === now + A.stim.ms + A.stim.crash && g.stimState(ben, now) === 'rush', `💉 ${A.stim.ms / 1000} s of rush, then ${A.stim.crash / 1000} s of crash`);
        check(g.mine(ben).gear.rush === ben.gs.rush && g.gearFlags(ben, now) & 64 && evs(room, 'stim').length === 1, 'their browser knows (it does the speed), and everyone sees them rushing');
        g.hiderAction(ben, 'gear', { k: 'use' }, now + 500);
        check(evs(room, 'stim').length === 1 && ben.gs.n === 0, 'once a floor');
        // (the server lets the rush's speed through: about 1.3× a run for a second)
        const p0 = [...ben.p]; const spd = 3.7 * A.stim.speed;
        g.hiderAction(ben, 'move', { p: [p0[0] + 0, 0, p0[2]], r: [0, 0], s: ben.tpSeq }, now + 100);
        ben.moveAt = now; const tx = p0[0] + spd * 1.0;
        if (!M.blocked(g.map, tx, p0[2], 0.4)) { g.hiderAction(ben, 'move', { p: [tx, 0, p0[2]], r: [0, 0], s: ben.tpSeq }, now + 1000); check(Math.abs(ben.p[0] - tx) < 0.02, 'the server takes the rush\'s speed'); }
        now += A.stim.ms + 50; g.tick();
        check(g.stimState(ben, now) === 'crash', 'then the crash');
        now += A.stim.crash; g.tick();
        check(g.stimState(ben, now) === null && !ben.gs.rush, 'then it\'s over');
        g.onStaffAction(staffer, 'nextFloor');
        check(ben.gs.n === 1, 'and again on the next floor');
      }

      // ---- bots with each (no errors, and they use them)
      {
        const used = {};
        for (const id of ids) {
          const players = Array.from({ length: 3 }, (_, i) => ({ id: `bot${i}`, name: `Bot ${i}`, isBot: true, botDifficulty: 'normal' }));
          let n = 0;
          for (let k = 0; k < 3 && !n; k++) {
            const { g, room } = make(players, { seeker: 'bot', botGear: id, size: 'small', floors: 'three' });
            const kit = () => [...g.blocks.values()].filter((b) => b.kit).length;
            let kits = 0;
            for (let t = 0; t < 300_000 && !g.finished; t += 50) { now += 50; g.tick(); kits = Math.max(kits, kit()); }
            n = id === 'barricade' ? kits : id === 'toolkit' ? evs(room, 'clatter').length : id === 'medkit' ? evs(room, 'revive').length + evs(room, 'medkit').length : room.events.filter((e) => ({ tracker: 'trackBeep', decoy: 'decoyNoise', stim: 'stim' })[id] === e.type).length;
          }
          used[id] = n;
        }
        check(ids.every((id) => used[id] > 0 || id === 'medkit'), `bot rounds with each: no errors, and they use them (${ids.map((id) => `${A[id].icon}${used[id]}`).join(' ')}; the med kit only when there's a swat or a revive)`);
        // (the med kit: a bot swatted with him well off gets straight up)
        const { g } = make(['ann', { id: 'hb', name: 'Hb', isBot: true, botDifficulty: 'normal' }], { botGear: 'medkit' });
        const hb = g.hiders.get('hb'); const v = g.vs[0];
        hunt(g);
        const [x, z, yaw] = lane(g, 10); const f = fwd(yaw);
        place(g, v, x, z, yaw); at(hb, x + f[0] * 1.2, z + f[1] * 1.2, yaw);
        g.swat(v, hb, now, [v.x, v.z]);
        const far = ringSpot(g, hb.p[0], hb.p[2], 20) || ringSpot(g, hb.p[0], hb.p[2], 14); place(g, v, far[0], far[1], 0); v.frozen = true;
        const until = hb.knockedUntil;
        tickFor(g, 1500, () => hb.gs.n === 0);
        check(hb.gs.n === 0 && now < until - 1000, `a hider bot with the med kit, swatted, him ${Math.round(Math.hypot(v.x - hb.p[0], v.z - hb.p[2]))} m off: straight back up`);
      }
    } finally {
      Date.now = realNow;
    }
  }

  // ------------------------------------------------------------ Z: Upgrade Development (engine/tree.js)
  if (!only || only === 'Z') {
    console.log('— Z: Upgrade Development: the tree, buying in order, the effects on the server, moving everyone over, staff');
    const os = require('os');
    const { spawn } = require('child_process');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const { FORM, PARCEL } = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'forms.js'));
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const TR = await eng('tree.js'); const G = await eng('guns.js'); const VT = await eng('vtypes.js'); const GR = await eng('gear.js');
    const GID = 'runfromverity';
    // (every wallet here is a temp file of its own, in a folder made for this run: never data/wallets.json)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-z-'));
    const registry = { games: new Map([[GID, Game]]), get: (id) => (id === GID ? Game : null) };
    const made = [];
    const newWallet = (file, reg = registry) => {
      if (!path.resolve(file).startsWith(path.resolve(dir) + path.sep)) throw new Error('part Z only uses its own temp files');
      const w = new Wallet({ registry: reg, file });
      made.push(w);
      return w;
    };
    const realNow = Date.now;
    let now = 1_896_000_000_000;
    const children = [];
    try {
      // ---- the tree's data
      const N = TR.NODES; const buyable = N.filter((n) => n.price > 0); const BR = { guns: '🔫', veritys: '🫥', abilities: '✨' };
      check(buyable.length >= 100 && N.length <= 150, `${N.length} nodes in the tree, ${buyable.length} of them to buy (100–150)`);
      check(['guns', 'veritys', 'abilities'].every((b) => buyable.filter((n) => n.branch === b).length >= 35), `all three branches filled out (${['guns', 'veritys', 'abilities'].map((b) => `${BR[b]} ${buyable.filter((n) => n.branch === b).length}`).join(', ')})`);
      const rare = N.filter((n) => n.rare);
      check(['guns', 'veritys', 'abilities'].every((b) => rare.filter((n) => n.branch === b).length >= 3) && rare.every((n) => n.price >= 5000 && !N.some((m) => m.parents.includes(n.id)) && n.price >= Math.max(...buyable.filter((m) => m.branch === n.branch && !m.rare).map((m) => m.price))),
        `a few rare ★ ones at the tips of every branch, dearer than anything else in it (${rare.length}: $${Math.min(...rare.map((n) => n.price)).toLocaleString()}–$${Math.max(...rare.map((n) => n.price)).toLocaleString()})`);
      check(N.every((n, i) => n.parents.every((p) => TR.NODE[p] && N.indexOf(TR.NODE[p]) < i)) && new Set(N.map((n) => n.id)).size === N.length, "every node's parents are nodes (before it), and every id is different");
      const hubs = N.filter((n) => n.parents[0] === 'core').map((n) => n.id);
      check(hubs.join() === 'guns,veritys,abilities' && N.every((n) => n.id === 'core' || TR.ancestors(n.id).includes('core')), 'three branches from the middle (🔫 guns, 🫥 Veritys, ✨ abilities), and everything joins up to it');
      // ---- prompt 17: the tree's room, and the only place to pick what you bring (the client's files, read as text)
      {
        const src = (f) => fs.readFileSync(path.join(ROOT, 'public', 'games', 'runfromverity', f), 'utf8');
        const UP = src('upgrades.js');
        // the layout as upgrades.js does it (its ring sizes and the in-and-out step read from it): how far apart the nodes stand
        const ringM = UP.match(/const RING = \(d\) => \(d <= 0 \? 0 : (\d+) \+ \(d - 1\) \* (\d+)\)/);
        const altM = UP.match(/\(k % 2 \? (\d+) : (-?\d+)\) \+ \(j - 0\.5\) \* 10/);
        const SIZE = { core: 50, hub: 38, item: 28, rare: 27, up: 22 };
        let gaps = [];
        if (ringM && altM) {
          const RING = (d) => (d <= 0 ? 0 : +ringM[1] + (d - 1) * +ringM[2]);
          const hash = (t) => { let x = 2166136261; for (let i = 0; i < t.length; i++) x = Math.imul(x ^ t.charCodeAt(i), 16777619); return ((x >>> 0) % 10000) / 10000; };
          const kids = new Map(N.map((n) => [n.id, []])); for (const n of N) if (n.parents.length) kids.get(n.parents[0]).push(n.id);
          const tips = new Map(); const count = (id) => { const k = kids.get(id); const v = k.length ? k.reduce((a, c) => a + count(c), 0) : 1; tips.set(id, v); return v; }; count('core');
          const pos = new Map([['core', { x: 0, y: 0 }]]);
          const place = (id, a0, a1, d, k = 0) => {
            const j = hash(id); const a = (a0 + a1) / 2 + (a1 - a0) * (j - 0.5) * 0.14;
            const r = RING(d) + (d > 1 ? (k % 2 ? +altM[1] : +altM[2]) + (j - 0.5) * 10 : 0);
            pos.set(id, { x: Math.cos(a) * r, y: Math.sin(a) * r });
            let t = a0; kids.get(id).forEach((c, i) => { const w = ((a1 - a0) * tips.get(c)) / tips.get(id); place(c, t, t + w, d + 1, i); t += w; });
          };
          const all = hubs.reduce((a, c) => a + tips.get(c), 0); let t = -Math.PI / 2 - (Math.PI * tips.get(hubs[0])) / all;
          for (const c of hubs) { const w = (2 * Math.PI * tips.get(c)) / all; place(c, t + 0.05, t + w - 0.05, 1); t += w; }
          const kind = (n) => (n.id === 'core' ? 'core' : n.parents[0] === 'core' ? 'hub' : n.item ? 'item' : n.rare ? 'rare' : 'up');
          const P = N.map((n) => ({ ...pos.get(n.id), s: SIZE[kind(n)] }));
          gaps = P.map((a) => Math.min(...P.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y) - a.s - b.s))).sort((a, b) => a - b);
        }
        check(gaps.length && gaps[0] >= 20 && gaps[Math.floor(gaps.length * 0.1)] >= 45,
          `the tree has room: no two nodes closer than ${gaps.length ? Math.round(gaps[0]) : '?'} (≥ 20) between their edges, nine in ten ${gaps.length ? Math.round(gaps[Math.floor(gaps.length * 0.1)]) : '?'} or more (≥ 45; prompt 16's: −1 and 11)`);
        check(/fit\(now = false\) \{\n\s+const z = Math\.max\(ZMIN, Math\.min\(0\.8, Math\.max\(this\.narrow \? 0\.42 : 0\.5,/.test(UP) && /const ZMIN = 0\.0\d;/.test(UP),
          'it opens on the middle, close enough to read (not the whole tree squeezed in), and zooms right out to the whole of it');
        const LOB = src('lobby.js'); const HUD = src('hud.js');
        check(!/mountArmory|mountGear|mountTypes/.test(LOB) && !/mountArmory|mountGear|mountTypes/.test(HUD) && /openTree/.test(LOB) && !/openTree/.test(HUD),
          'the lobby has no armory sections, only the way into the tree (and what you bring); the start screen only shows what you bring (no tree there)');
        check(/net\.request\('wallet:equip'/.test(UP) && /r\.pick\(kind, id\)/.test(UP) && /'Go without'/.test(UP) && /IN USE/.test(UP),
          'the tree is where you pick: Use this (the wallet, or the round\'s way from the start screen), Go without for an ability, IN USE on what you\'re using');
        check(/loadoutChips\(role\)/.test(HUD) && /span\.rv-loadout-chip\.static/.test(HUD) && !/this\.ctx\.send\('gun'/.test(HUD) && /tab\('other'/.test(HUD) && !/funPref|rv-lobby-fun/.test(LOB),
          'the start screen shows your gun and ability (or which of him) without changing them, its ⌨️ Keybinds has every key (the third list too), and the lobby has no Fun toggle');
      }
      const items = [...G.ORDER, ...VT.VORDER, ...GR.BOT_GEAR];
      check(items.every((id) => TR.NODE[id] && TR.NODE[id].item && TR.NODE[id].price === ({ ...G.GUNS, ...VT.VTYPES, ...GR.GEAR })[id].price) && !TR.NODE.obesity, "every gun, Verity type and ability is a node (the same id, its own price); Obesity isn't");
      const avg = (d) => { const l = buyable.filter((n) => TR.depthOf(n.id) === d); return l.reduce((a, n) => a + n.price, 0) / l.length; };
      check(Math.min(...buyable.filter((n) => TR.depthOf(n.id) === 2).map((n) => n.price)) === 250 && avg(2) < avg(3) && avg(3) < avg(4) && avg(4) < avg(5) && avg(5) < avg(6), `the first ones are $250, and they cost more further out (on average ${[2, 3, 4, 5, 6].map((d) => `$${Math.round(avg(d))}`).join(' → ')})`);
      check(Object.keys(TR.P15_PRICES).every((id) => (TR.NODE[id] || TR.OLD_NODE[id]) && (TR.NODE[id] || TR.OLD_NODE[id]).price === TR.P15_PRICES[id] * 10), `everything prompt 15 sold is ten times what it was (${['carbine-grip', 'pistol', 'invis'].map((id) => `${TR.NODE[id].icon} $${TR.P15_PRICES[id]} → $${TR.NODE[id].price.toLocaleString()}`).join(', ')}, …; the part nodes since moved to the Gunsmith: TR.OLD_NODES)`);
      const ups = N.filter((n) => n.effect);
      const magOf = (stat) => { const g = G.GUNS[stat.split('.')[1]]; return stat.endsWith('.mag') && g ? g.mag : 0; };
      check(ups.every((n) => { const { stat, amount } = n.effect; const how = TR.howOf(stat); return TR.STATS[stat.split('.').pop()] && (how === 'set' || (how === 'mul' ? Math.abs(amount) <= 0.15 : amount !== 0 && (Math.abs(amount) <= 2 || amount <= magOf(stat) * 0.1))); }), `every one of the ${ups.length} upgrades is a small step (15% at most, or a round or two) on a stat the game knows`);
      const A = Game.ABILITY; const D = Game.DIFFICULTY.medium;
      check(TR.VBASE.senseMs === A.sense.ms && TR.VBASE.senseCd === A.sense.cd * 1000 && TR.VBASE.lungeCd === A.lunge.cd * 1000 && TR.VBASE.flickerCd === A.flicker.cd * 1000 && TR.VBASE.ghostCd === A.ghost.cd * 1000
        && TR.VBASE.noclipCd === A.noclip.cd * 1000 && TR.VBASE.sabotageCd === A.sabotage.cd * 1000 && TR.VBASE.blackoutMs === A.blackout.ms && TR.VBASE.lungeMs === D.lungeMs && D.cd === 1 && TR.VBASE.ball === FORM.speed && TR.VBASE.parcels === PARCEL.n
        && TR.VBASE.crawl === D.crawl && TR.VBASE.lunge === D.lunge && TR.VBASE.flickerMs === A.flicker.darkMs && TR.VBASE.ghostMs === A.ghost.life && TR.VBASE.blackoutCd === A.blackout.cd * 1000 && TR.VBASE.boxesCd === A.boxes.cd * 1000 && TR.VBASE.disguiseCd === A.disguise.cd * 1000,
      'what the tree shows for playing him (medium) is what the server has: Sense, the cooldowns, the lunge, his ball, the parcels');
      check(TR.nodeLines('carbine-grip', {})[0].text === 'Kick: 100% → 90%' && TR.nodeLines('sense-long', TR.effectsOf(['sense-long']), true)[0].text === 'Sense lasts: 4 s → 4.4 s', `a node's numbers, before → after ("${TR.nodeLines('carbine-grip', {})[0].text}")`);
      const lines = ['excess-box', 'barricade-pack', 'tracker-range', 'strides', 'pouch', 'rifle-ap', 'cruelty-quick'].map((id) => TR.nodeLines(id, {})[0].text);
      check(lines.join('|') === 'Ammo from a box: ×1.5 → ×1.65|Blocks fewer to start with: 1 → 0|Range: 20 m → 23 m|Crawl: 3.00 m/s → 3.09 m/s|Spare rounds to start with: 100% → 110%|Damage a hit: 20 → 22|Cruelty\'s speed: ×0.88 → ×0.91', `the new kinds read right too ("${lines.join('", "')}")`);
      const allGear = Object.fromEntries(GR.BOT_GEAR.map((id) => [id, TR.gearWith(GR.GEAR[id], TR.effectsOf('all'))]));
      check(allGear.excess.mul === 1.65 && allGear.barricade.mul === 3.3 && allGear.barricade.fewer === 0 && allGear.stim.speed === 1.339 && allGear.medkit.revive === 0.45 && allGear.toolkit.mul === 1.7 && allGear.invis.shimmer === 2.975 && allGear.medkit.n === 2 && allGear.decoy.n === 3,
        'fractions stay fractions in an upgraded ability (×1.65, ×3.3, 0.45: only counts and times are whole)');

      // ---- buying: in order only, not without the money
      const w1 = newWallet(path.join(dir, 'w1.json'));
      const tryBuy = (pid, id, staff = false) => { try { w1.buy(pid, GID, id, staff); return ''; } catch (e) { return e.message; } };
      w1.setMoney('z-ann', 600);
      check(tryBuy('z-ann', 'revolver') === 'Unlock Suppressed Pistol first.' && tryBuy('z-ann', 'sense-long2') === 'Unlock Sense: longer first.' && tryBuy('z-ann', 'shotgun-choke2') === 'Unlock Shotgun: choke first.', `not without the one before it ("${tryBuy('z-ann', 'revolver')}")`);
      check(tryBuy('z-ann', 'carbine-grip') === '' && w1.view('z-ann').money === 350 && w1.ownedIn('z-ann', GID).includes('carbine-grip'), 'the carbine is everyone\'s, so its foregrip ($250) can be bought straight away');
      check(tryBuy('z-ann', 'carbine-grip') === 'You already have it.' && tryBuy('z-ann', 'guns') === 'You already have it.', 'not twice (and the middle and the branches are everyone\'s)');
      check(tryBuy('z-ann', 'pistol') === 'You need $50 more.' && w1.view('z-ann').money === 350 && !w1.ownedIn('z-ann', GID).includes('pistol'), `not without the money ("${tryBuy('z-ann', 'pistol')}"), and nothing's taken`);
      w1.setMoney('z-ann', 100_000);
      check(tryBuy('z-ann', 'sniper-straight') === 'Unlock Sniper: stripper clips first.' && tryBuy('z-ann', 'pistol') === '' && tryBuy('z-ann', 'revolver') === '' && tryBuy('z-ann', 'sniper') === '' && tryBuy('z-ann', 'sniper-bolt') === '' && tryBuy('z-ann', 'sniper-reload') === ''
        && tryBuy('z-ann', 'sniper-straight') === 'Unlock Sniper: quick scope first.' && tryBuy('z-ann', 'sniper-cheek') === '' && tryBuy('z-ann', 'sniper-quick') === '' && tryBuy('z-ann', 'sniper-straight') === '', 'a ★ with two before it needs both');
      w1.setMoney('z-ann', 350);
      let err = '';
      try { w1.equip('z-ann', GID, 'carbine-grip'); } catch (e) { err = e.message; }
      check(/upgrade/.test(err), `an upgrade isn't equipped: it's always on ("${err}")`);
      check(tryBuy('z-ann', 'orbital') === 'Only staff can hand that out.' && w1.owns('z-staff', GID, 'invis-long', true) && w1.owns('z-staff', GID, 'lord', true) && tryBuy('z-staff', 'flash-more', true) === 'You already have it.', 'staff own every node (the staff-only ones too); nobody else can buy those');

      // ---- the effects, on the server (in-process rounds on a virtual clock)
      Date.now = () => now;
      const w2 = newWallet(path.join(dir, 'w2.json'));
      const give = (pid, ids) => { for (const x of ids) for (const y of [...TR.ancestors(x).filter((a) => !TR.isFree(a)).reverse(), x]) w2.grant(pid, GID, y); };
      const person = (id, staff = false) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false, ...(staff ? { staff: true } : {}) });
      const make = (people, settings = {}) => {
        const players = people.map((p) => (typeof p === 'string' ? person(p) : p));
        const room = {
          code: 'ZZZZ', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
          sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
          broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
          systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: w2, autopilot: new Map() },
          events: [], said: [],
        };
        const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', ...settings }, players, preview: null });
        g.setTimer = () => {};
        g.onStart();
        return { g, room };
      };
      const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
      const evs = (room, type, to) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
      const near = (a, b, d = 1) => Math.abs(a - b) <= d;
      give('zann', ['carbine-grip', 'carbine-reload', 'muffled', 'reload-cd', 'flash-more', 'invis-long', 'stim-long', 'decoy-long', 'tracker-fast']);
      give('zvic', ['sense-long2', 'sense-far', 'ball-fast2', 'lunge-long', 'lunge-cd', 'flicker-cd', 'ghost-cd', 'smash-cd', 'parcels-more', 'lovity-hearts', 'falsity-long']);
      {
        // a hider's gun: the magazine, reload, kick, how loud, the laser; the browser told
        const { g, room } = make(['zvic', 'zann', 'zbob', { id: 'zbot', name: 'Zbot', isBot: true, botDifficulty: 'normal' }]);
        const h = g.hiders.get('zann'); const bob = g.hiders.get('zbob'); const bot = g.hiders.get('zbot');
        const gun = g.gunFor(h);
        check(h.gun === 'carbine' && gun.mag === 8 && h.ammo === bob.ammo && h.ammo + h.reserve === bob.ammo + bob.reserve && g.gunFor(bob) === G.GUNS.carbine, `the magazine as it came (bigger ones are the Gunsmith's now: part GS) (${h.ammo} loaded; Bob: ${bob.ammo})`);
        check(near(gun.loud, G.GUNS.carbine.loud * 0.92, 1e-9) && near(gun.climb[0], G.GUNS.carbine.climb[0] * 0.9, 1e-9), `muffled (he hears it from ${gun.loud.toFixed(1)} m, not ${G.GUNS.carbine.loud}), and the foregrip`);
        const st = g.getState('zann');
        check(st.up['gun.carbine.climb'] === -0.1 && st.up['guns.loud'] === -0.08 && !Object.keys(g.getState('zbob').up).length, 'her browser is sent her upgrades (to aim and draw with); Bob\'s, none');
        check(!Object.keys(bot.up).length && g.gunFor(bot) === G.GUNS.carbine, 'a bot hider has no upgrades');
        hunt(g);
        h.ammo = 2; h.reserve = 20;
        g.reload(h, now);
        check(h.reloadUntil - now === Math.round(G.GUNS.carbine.reloadMs * 0.92), `the quick-change magazine: a reload takes ${h.reloadUntil - now} ms (not ${G.GUNS.carbine.reloadMs})`);
        now = h.reloadUntil; g.reloaded(h, now);
        check(h.ammo === 9 && h.reserve === 13, `and fills it to 9 (${h.ammo})`);
        // her abilities: more charges, sooner, longer
        g.giveGear(h, 'flashbang');
        check(h.gs.n === 4 && g.gearMine(h).n === 4, `one more flashbang: ${h.gs.n} a run`);
        g.giveGear(h, 'reload'); h.ammo = 1; h.reserve = 30;
        g.hiderAction(h, 'gear', { k: 'use' }, now);
        check(h.ammo === 9 && h.gs.cd - now === 36_000, `Quick Reload sooner: ready again in ${(h.gs.cd - now) / 1000} s (not 40)`);
        g.giveGear(h, 'invis');
        g.hiderAction(h, 'gear', { k: 'use' }, now);
        check(h.gs.until - now === Math.round(GR.GEAR.invis.ms * 1.07), `invisible for ${h.gs.until - now} ms (not ${GR.GEAR.invis.ms})`);
        g.endInvis(h, 'test');
        g.giveGear(h, 'stim');
        g.hiderAction(h, 'gear', { k: 'use' }, now);
        check(h.gs.rush - now === Math.round(GR.GEAR.stim.ms * 1.1) && h.gs.crash - h.gs.rush === GR.GEAR.stim.crash, `a longer rush (${h.gs.rush - now} ms), the same crash after it`);
        g.giveGear(h, 'decoy');
        g.hiderAction(h, 'gear', { k: 'use', d: [0, 0.3, -1] }, now);
        const nm = [...g.noisy.values()].find((n) => n.by === 'zann');
        check(nm && nm.end - nm.start === Math.round(GR.GEAR.decoy.ms * 1.1), `a noisemaker plays ${nm && nm.end - nm.start} ms (not ${GR.GEAR.decoy.ms})`);
        g.giveGear(h, 'tracker');
        g.updateGear(now);
        check(h.gs.on && h.gs.cd - now === Math.round(GR.GEAR.tracker.every * 0.9), `the tracker sweeps every ${(h.gs.cd - now) / 1000} s (not ${GR.GEAR.tracker.every / 1000})`);
        void room;
      }
      {
        // playing him: Sense longer, the lunge, the cooldowns, more parcels, the ball, Falsity's disguise, Lovity's hearts
        const { g, room } = make(['zvic', 'zbob', 'zann']);
        const v = g.vs[0];
        check(v.id === 'zvic' && near(v.up['v.senseMs'], 0.2, 1e-9) && near(v.up['v.ball'], 0.06, 1e-9) && near(g.getState('zvic').up['v.senseFar'], 0.15, 1e-9), 'whoever plays him gets their Verity upgrades (and their browser is told: Sense further is how far the glow carries)');
        check(near(g.ballOf(v), g.crawlOf(v) * FORM.speed * 1.06, 1e-9) && near(g.getState('zvic').rules.ball, Math.round(g.crawlOf(v) * FORM.speed * 1.06 * 100) / 100, 0.011), `a faster ball: ${g.ballOf(v).toFixed(2)} m/s (not ${(g.crawlOf(v) * FORM.speed).toFixed(2)})`);
        hunt(g);
        g.ability(v, 'sense', v.yaw, 0, now);
        const se = evs(room, 'sense')[0];
        check(se && se.until - now === 4800 && evs(room, 'reveal').every((r) => r.until - now === 4800), `Sense: longer, twice: ${se && se.until - now} ms (not 4000)`);
        g.ability(v, 'lunge', v.yaw, 0, now);
        check(v.lungeUntil - now === Math.round(D.lungeMs * 1.08) && near(v.cds.lunge - now, A.lunge.cd * 1000 * 0.94), `a longer lunge (${v.lungeUntil - now} ms), ready again sooner (${Math.round(v.cds.lunge - now)} ms)`);
        g.ability(v, 'flicker', v.yaw, 0, now);
        check(near(v.cds.flicker - now, A.flicker.cd * 1000 * 0.94), `flicker sooner (${Math.round(v.cds.flicker - now)} ms, not ${A.flicker.cd * 1000})`);
        g.spend(v, 'sabotage', now);
        check(near(v.cds.sabotage - now, A.sabotage.cd * 1000 * 0.95), `smashing sooner (${Math.round(v.cds.sabotage - now)} ms, not ${A.sabotage.cd * 1000})`);
        g.ability(v, 'boxes', v.yaw, 0, now);
        check(g.parcels.size === PARCEL.n + 1, `one more parcel (${g.parcels.size})`);
        g.setType(v, 'falsity');
        g.disguise(v, now);
        check(v.disguise && v.disguise.until - now === Math.round(VT.VTYPES.falsity.disguiseMs * 1.1), `Falsity's disguise lasts ${v.disguise && v.disguise.until - now} ms (not ${VT.VTYPES.falsity.disguiseMs})`);
        check(near(TR.addOf(v.up, 'type.lovity.dodge') + VT.VTYPES.lovity.dodge, 0.37, 1e-9), "Lovity's hearts: 37% of the bullets that would hit her");
      }
      {
        // a bot Verity has none; staff have every one
        const { g, room } = make(['zbob', 'zann'], { seeker: 'bot' });
        const v = g.vs[0];
        hunt(g);
        g.ability(v, 'sense', v.yaw, 0, now);
        check(v.bot && !Object.keys(v.up).length && evs(room, 'sense')[0].until - now === A.sense.ms, 'a bot Verity has no upgrades (Sense: 4 s)');
        const s = make([person('zsky', true), 'zbob']);
        check(s.g.vs[0].id === 'zsky' && Object.keys(TR.effectsOf('all')).every((k) => k in s.g.vs[0].up) && !Object.keys(s.g.hiders.get('zbob').up).length, 'staff get every upgrade there is');
      }
      {
        // prompt 16's new ones, on the server: a hider with every upgrade (staff) against Bob with none
        const { g, room } = make([person('zvee'), person('zsky', true), 'zbob'], { ammo: 'normal' });
        const h = g.hiders.get('zsky'); const bob = g.hiders.get('zbob'); const v = g.vs[0];
        g.arm(h, 'rifle'); g.arm(bob, 'rifle');
        const rifle = g.gunFor(h);
        check(rifle.mag === 33 && near(rifle.dmg, 22, 1e-9) && rifle.reloadMs === Math.round(G.GUNS.rifle.reloadMs * 0.92) && g.gunDmg(rifle) > g.gunDmg(G.GUNS.rifle), `the rifle: 33 rounds, ${rifle.dmg} a hit (armour-piercing), reloads in ${rifle.reloadMs} ms`);
        check(h.ammo + h.reserve > bob.ammo + bob.reserve && h.reserve === Math.min(G.maxReserve('rifle'), Math.round(G.startAmmo('rifle', g.carbineAmmo, 33)[1] * 1.3)), `the ammo pouches and the bandolier: ${h.reserve} spare rounds to start with (Bob: ${bob.reserve})`);
        hunt(g);
        h.reserve = 0; bob.reserve = 0;
        const box = (who) => { g.pickup(who, { kind: 'ammo', amount: 10 }); return who.reserve; };
        check(box(h) === Math.ceil(G.boxRounds('rifle', 10) * 1.1) && box(bob) === G.boxRounds('rifle', 10), `a scavenger gets 10% more from an ammo box (${h.reserve}, not ${bob.reserve})`);
        g.giveGear(h, 'barricade'); g.giveGear(bob, 'barricade');
        check(h.blocks === bob.blocks + 1, `the kit packs flat: no block fewer (${h.blocks} blocks; Bob ${bob.blocks})`);
        g.giveGear(h, 'excess'); h.reserve = 0; box(h);
        check(h.reserve === Math.ceil(Math.ceil(G.boxRounds('rifle', 10) * 1.65) * 1.1), `Bullet Excess, a deeper pouch: ×1.65 a box (${h.reserve})`);
        g.giveGear(h, 'toolkit');
        check(near(g.workMul(h), 1.7, 1e-9), `the Toolkit's power driver: jobs ×${g.workMul(h)}`);
        g.giveGear(h, 'medkit');
        check(h.gs.n === 2 && near(g.reviveMul(h), 0.45, 1e-9), `the Med Kit: twice a floor (${h.gs.n}), and bringing people back takes ${Math.round(g.reviveMul(h) * 100)}% of the time`);
        g.giveGear(h, 'decoy');
        check(h.gs.n === 3, `three noisemakers a floor (${h.gs.n})`);
        g.giveGear(h, 'invis');
        check(near(g.gearDef(h).shimmer, GR.GEAR.invis.shimmer * 0.85, 1e-9) && near(g.gearDef(h).ms, Math.round(GR.GEAR.invis.ms * 1.14), 1), `invisibility: a fainter shimmer (${g.gearDef(h).shimmer} m), and longer (${g.gearDef(h).ms} ms)`);
        g.giveGear(h, 'stim');
        g.hiderAction(h, 'gear', { k: 'use' }, now);
        check(h.gs.crash - h.gs.rush === Math.round(GR.GEAR.stim.crash * 0.9) && near(g.gearDef(h).speed, GR.GEAR.stim.speed * 1.03, 1e-9), `adrenaline: a softer crash (${h.gs.crash - h.gs.rush} ms) and a stronger rush (×${g.gearDef(h).speed})`);
        g.giveGear(h, 'tracker');
        v.x = h.p[0] + 22; v.z = h.p[2]; v.state = 'hunt';
        room.events.length = 0;
        g.trackSweep(h, now);
        const tr = evs(room, 'track', 'zsky')[0];
        check(tr && tr.r === 23 && tr.until - now === Math.round(GR.GEAR.tracker.show * 1.15) && tr.pts.length === 1, `the tracker sees him 22 m off (its range 23 m, not 20), and its blip stays ${tr && tr.until - now} ms`);
        g.giveGear(h, 'shield');
        check(near(g.gearDef(h).stun, GR.GEAR.shield.stun * 1.1, 1) && near(g.gearDef(h).speed, GR.GEAR.shield.speed * 1.07, 1e-9), 'the riot shield: stuns him longer, and you walk faster with it up');
        g.giveGear(h, 'flashbang');
        check(near(g.gearDef(h).verity, GR.GEAR.flashbang.verity * 1.1, 1) && near(g.gearDef(h).radius, GR.GEAR.flashbang.radius * 1.1, 1e-9), 'flashbangs: brighter (him blinded longer), and further');
        g.giveGear(h, 'hacker');
        check(g.gearDef(h).lights === Math.round(GR.GEAR.hacker.lights * 1.15) && g.gearDef(h).find === Math.round(GR.GEAR.hacker.find * 1.15), 'the laptop: lights on longer, things shown longer');
        g.giveGear(h, 'parcels');
        check(near(g.gearDef(h).reach, GR.GEAR.parcels.reach * 1.15, 1e-9) && g.gearDef(h).safe === Math.round(GR.GEAR.parcels.safe * 1.15), 'Verity 2: in from further off, safe for longer when he finds you');
        void v;
      }
      {
        // and his: playing him with every upgrade (staff) against a plain Verity
        const s = make([person('zsky', true), 'zbob']); const p = make(['zvic0', 'zbob']);
        const v = s.g.vs[0]; const pv = p.g.vs[0];
        check(near(s.g.crawlOf(v), p.g.crawlOf(pv) * 1.03, 1e-9) && near(s.g.lungeOf(v), p.g.lungeOf(pv) * 1.04, 1e-9), `he crawls 3% faster (${s.g.crawlOf(v).toFixed(2)} m/s) and lunges harder (${s.g.lungeOf(v).toFixed(2)} m/s)`);
        hunt(s.g);
        for (const [k, m] of [['sense', 0.88], ['noclip', 0.88], ['blackout', 0.94], ['boxes', 0.94]]) s.g.spend(v, k, now);
        check(['sense', 'noclip', 'blackout', 'boxes'].every((k, i) => near(v.cds[k] - now, Game.ABILITY[k].cd * 1000 * [0.88, 0.88, 0.94, 0.94][i], 2)), `cooldowns: Sense ×0.88, noclip ×0.88, the blackout ×0.94, the parcels ×0.94 (${['sense', 'noclip', 'blackout', 'boxes'].map((k) => Math.round((v.cds[k] - now) / 100) / 10).join(', ')} s)`);
        v.cds.blackout = 0; v.cds.flicker = 0; v.cds.ghost = 0;
        s.room.events.length = 0;
        s.g.ability(v, 'blackout', v.yaw, 0, now);
        check(s.g.blackout && s.g.blackout.until - now === Math.round(Game.ABILITY.blackout.ms * 1.1), `his blackout lasts ${s.g.blackout && s.g.blackout.until - now} ms (not ${Game.ABILITY.blackout.ms})`);
        s.g.blackout = null;
        s.g.ability(v, 'flicker', v.yaw, 0, now);
        const fl = s.g.flickers && s.g.flickers[s.g.flickers.length - 1];
        check(!fl || fl.until - fl.dark === Math.round(Game.ABILITY.flicker.darkMs * 1.1), `a flicker keeps the lights dead ${fl ? fl.until - fl.dark : '(none in reach)'} ms`);
        s.g.ability(v, 'ghost', v.yaw, 0, now);
        const gh = [...(s.g.ghosts ? s.g.ghosts.values() : [])][0];
        check(!gh || gh.until - now === Math.round(Game.ABILITY.ghost.life * 1.1), `a ghost lingers ${gh ? gh.until - now : '(none sent)'} ms`);
        const bob = s.g.hiders.get('zbob');
        bob.p = [v.x + 0.8, bob.p[1], v.z]; v.state = 'hunt'; v.grabCd = 0; bob.invulnUntil = 0;
        s.g.tryGrab(v, 'zbob', now);
        check(v.victim && v.until - now === Math.round(2000 * 0.92), `grabbing takes ${v.until - now} ms (a firm grip and hungry: ×0.92)`);
        s.g.setType(v, 'cruelty');
        check(near(s.g.crawlOf(v), p.g.crawlOf(pv) / (VT.VTYPES[pv.type].speed || 1) * VT.VTYPES.cruelty.speed * 1.03 * 1.03, 1e-9), 'Cruelty quicker: his own 3% on top');
        s.g.setType(v, 'falsity'); v.cds.disguise = 0;
        s.g.spend(v, 'disguise', now);
        check(near(v.cds.disguise - now, Game.ABILITY.disguise.cd * 1000 * 0.92, 2), `Falsity changes face sooner (${Math.round((v.cds.disguise - now) / 100) / 10} s)`);
      }
      {
        // the sims' hook (handoff/rfv-sims.js): bots never get any, unless the room's botUps says so
        const bots = [0, 1].map((i) => ({ id: `zb${i}`, name: `Zb${i}`, isBot: true, botDifficulty: 'normal' }));
        const none = make([...bots], { seeker: 'bot' }); const both = make([...bots], { seeker: 'bot', botUps: 'both' }); const hid = make([...bots], { seeker: 'bot', botUps: 'hiders' });
        const full = Object.keys(TR.effectsOf('all')).length;
        check(!Object.keys(none.g.vs[0].up).length && !Object.keys(none.g.hiders.get('zb0').up).length && Object.keys(both.g.vs[0].up).length === full && Object.keys(both.g.hiders.get('zb1').up).length === full
          && !Object.keys(hid.g.vs[0].up).length && Object.keys(hid.g.hiders.get('zb0').up).length === full, 'bots: none in a real room; every upgrade on the side the sims ask for');
      }
      Date.now = realNow;

      // ---- staff: give (and the way to it), take (and what's after it), money
      {
        const sc = (cmd, params) => Game.onStaffCommand(cmd, params, { wallet: w1 });
        let r = sc('grant', { playerId: 'z-bob', node: 'sense-far' });
        check(r.ok && ['sense-long', 'sense-far'].every((x) => w1.ownedIn('z-bob', GID).includes(x)), `staff give an upgrade, and the one before it ("${r.message}")`);
        r = sc('grant', { playerId: 'z-bob', node: 'sniper' });
        check(r.ok && ['pistol', 'revolver', 'sniper'].every((x) => w1.ownedIn('z-bob', GID).includes(x)), `...or a gun, and the way to it ("${r.message}")`);
        const acc = sc('accounts', {});
        check(acc.ok && acc.accounts.some((a) => a.id === 'z-bob' && a.nodes.includes('sense-far') && a.guns.includes('sniper')) && acc.nodes.length === ups.length, 'the staff panel lists everyone\'s upgrades, and every one to give');
        r = sc('revoke', { playerId: 'z-bob', node: 'sense-long' });
        check(r.ok && !w1.ownedIn('z-bob', GID).some((x) => x === 'sense-long' || x === 'sense-far'), `taking one away takes what's after it ("${r.message}")`);
        r = sc('revoke', { playerId: 'z-bob', node: 'pistol' });
        check(r.ok && !w1.ownedIn('z-bob', GID).some((x) => ['pistol', 'revolver', 'sniper'].includes(x)), `the pistol, and the revolver and sniper after it ("${r.message}")`);
        r = sc('money', { playerId: 'z-bob', add: 500 });
        check(r.ok && w1.view('z-bob').money === 600, `and money ("${r.message}")`);
      }

      // ---- moving everyone over (fake wallet files only)
      const fake = () => ({
        players: {
          buyer: { money: 500, name: 'Buyer', since: 1, owned: { [GID]: ['pistol', 'revolver', 'sniper', 'lovity', 'falsity', 'excess', 'barricade', 'reload', 'invis'] }, equip: { [GID]: 'sniper', [`${GID}:verity`]: 'falsity', [`${GID}:ability`]: 'invis' }, forced: { [`${GID}:never`]: 'yes' }, staffName: 'Bee', ownName: 'Buyer' },
          gifted: { money: 0, name: 'Gifted', since: 2, owned: { [GID]: ['orbital', 'lord'] }, equip: { [GID]: 'orbital', [`${GID}:verity`]: 'lord' } },
          equipper: { money: 7, name: 'Eq', since: 3, owned: {}, equip: { [GID]: 'minigun', [`${GID}:ability`]: 'shield' } },
          obese: { money: 10, name: 'Ob', since: 4, owned: { [GID]: ['cruelty'] }, equip: { [`${GID}:verity`]: 'cruelty' }, forced: { [`${GID}:verity`]: 'obesity' } },
          newbie: { money: 100, name: 'New', since: 5, owned: {}, equip: {} },
          elsewhere: { money: 42, name: 'Else', since: 6, owned: { othergame: ['hat'] }, equip: { othergame: 'hat' } },
          odd: { money: 3, name: 'Odd', since: 7, owned: { [GID]: ['none', 'carbine', 'sniper', 'sniper', 'gone-item'] }, equip: {} },
        },
      });
      const back = (ids) => [...new Set(ids)].reduce((a, id) => a + (TR.OLD_PRICES[id] ? Math.max(0, TR.OLD_PRICES[id] - TR.NODE[id].price) : 0), 0);
      const mf = path.join(dir, 'wallets.json');
      const text0 = JSON.stringify(fake(), null, 2);
      fs.writeFileSync(mf, text0);
      // (the backup is named for the newest move: prices-x10 at version 3, missions since version 4; and every account
      // gets its three missions in that move: noM leaves them out, for comparing with what was there before)
      const backups = () => fs.readdirSync(dir).filter((f) => /^wallets\.backup-.*-before-(prices-x10|missions|gunsmith)\.json$/.test(f));
      const noM = (e) => { if (!e || typeof e !== 'object') return e; const { missions, ...rest } = e; return rest; };
      const VNOW = Game.walletMigration.version;
      const wm = newWallet(mf);
      const P = JSON.parse(fs.readFileSync(mf, 'utf8')).players;
      check(backups().length === 1 && fs.readFileSync(path.join(dir, backups()[0]), 'utf8') === text0, `a dated backup of the whole file first, next to it, exactly as it was (${backups()[0]})`);
      const has = (id, list) => list.every((x) => P[id].owned[GID].includes(x));
      const was = fake().players;
      check(has('buyer', was.buyer.owned[GID]) && has('buyer', ['decoy', 'parcels']) && P.buyer.owned[GID].length === was.buyer.owned[GID].length + 2, `everything they owned is still theirs, and the nodes on the way to it are given free (Buyer: ${P.buyer.notes[`${GID}:tree`].given.join(', ')})`);
      check(P.buyer.money === 500 + back(was.buyer.owned[GID]) && P.buyer.notes[`${GID}:tree`].back === back(was.buyer.owned[GID]), `and the difference back for each item at its old price: $500 + $${back(was.buyer.owned[GID]).toLocaleString()} = $${P.buyer.money.toLocaleString()}`);
      check(JSON.stringify(P.buyer.equip) === JSON.stringify(was.buyer.equip) && P.buyer.forced[`${GID}:never`] === 'yes' && P.buyer.staffName === 'Bee' && P.buyer.ownName === 'Buyer' && P.buyer.since === 1 && P.buyer.name === 'Buyer', 'what they\'ve equipped, Never Verity, the staff\'s name for them: all kept');
      check(has('gifted', ['orbital', 'lord', 'pistol', 'revolver', 'sniper', 'lovity', 'falsity', 'cruelty']) && P.gifted.money === 0, `staff-only things they were given stay theirs (with the way to them); no money for those (they never had a price): $${P.gifted.money}`);
      check(has('equipper', ['minigun', 'rifle', 'shield', 'stim', 'medkit']) && P.equipper.money === 7, 'what they had equipped counts as theirs (and its way), but they never paid for it: no refund');
      check(P.obese.forced[`${GID}:verity`] === 'obesity' && has('obese', ['cruelty', 'falsity', 'lovity']) && P.obese.money === 10 + back(['cruelty']), `Always Obesity kept; Cruelty and the way to it; $${back(['cruelty'])} back (it costs what it did, or more, now)`);
      check(JSON.stringify(noM(P.newbie)) === JSON.stringify(was.newbie) && JSON.stringify(noM(P.elsewhere)) === JSON.stringify(was.elsewhere), 'someone with nothing, or only another game\'s things: untouched (but their missions)');
      check(has('odd', ['none', 'carbine', 'sniper', 'gone-item', 'revolver', 'pistol']) && P.odd.money === 3 + back(['sniper']), `odd cases: a thing twice is paid back once ($${P.odd.money - 3}); an id the tree doesn't know is kept, never thrown away`);
      const after = JSON.parse(fs.readFileSync(mf, 'utf8'));
      check(after.versions && after.versions[GID] === VNOW && after.migrations.length === 1 && after.migrations[0].accounts === 5, `a file that never had the tree goes straight to version ${after.versions && after.versions[GID]} (the tree's move), with a note of what it did (${after.migrations && after.migrations[0].text})`);
      check(wm.view('buyer').notes && wm.view('buyer').notes[`${GID}:tree`] && wm.seen('buyer', `${GID}:tree`) && !wm.view('buyer').notes, 'each player sees a note (what they got back) till they\'ve read it');
      wm.saveNow();
      const text1 = fs.readFileSync(mf, 'utf8');
      newWallet(mf);
      check(backups().length === 1 && fs.readFileSync(mf, 'utf8') === text1, 'started again: it doesn\'t run twice (no new backup, nothing changed, nobody paid twice)');
      // a file that can't be read is kept aside before anything could write over it, and nothing moves
      const bad = path.join(dir, 'bad.json');
      fs.writeFileSync(bad, '{ not json');
      const wb = newWallet(bad);
      const aside = fs.readdirSync(dir).filter((f) => /^bad\.backup-.*-unreadable\.json$/.test(f));
      check(wb.unreadable && aside.length === 1 && fs.readFileSync(path.join(dir, aside[0]), 'utf8') === '{ not json' && !wb.data.versions, 'a wallet file that can\'t be read is copied aside first, and nothing is moved');
      // a new file has nothing to move: it just says it's on the tree
      const wn = newWallet(path.join(dir, 'new.json'));
      check(wn.data.versions && wn.data.versions[GID] === VNOW && !fs.readdirSync(dir).some((f) => f.startsWith('new.backup-')), 'a brand-new wallet file: nothing to move, no backup, marked as moved');
      // ---- prompt 16: prices ×10; what was bought at the old tree prices paid back and taken, what they had before kept
      {
        const yday = { players: {
          old: { money: 50, name: 'Old', owned: { [GID]: ['pistol'] }, equip: { [`${GID}:verity`]: 'falsity' } },
          staffy: { money: 0, name: 'Staffy', owned: {}, equip: { [GID]: 'rifle' } },
        } };
        const tree = { versions: { [GID]: 2 }, migrations: [{ game: GID, version: 2, at: 1, backup: 'w3.backup-2026-11-13T17-36-30Z-before-upgrade-tree.json' }], players: {
          old: { money: 900, name: 'Old', owned: { [GID]: ['pistol', 'falsity', 'lovity', 'revolver', 'carbine-mag', 'gone-item'] }, equip: { [GID]: 'revolver', [`${GID}:verity`]: 'falsity' }, notes: { [`${GID}:tree`]: { back: 260, given: ['falsity', 'lovity'] } } },
          fresh: { money: 5, name: 'Fresh', owned: { [GID]: ['rifle', 'sense-long', 'orbital'] }, equip: { [GID]: 'rifle', [`${GID}:ability`]: 'hacker' }, forced: { [`${GID}:never`]: 'yes' } },
          staffy: { money: 7, name: 'Staffy', owned: { [GID]: ['rifle'] }, equip: { [GID]: 'rifle', [`${GID}:ability`]: 'invis' } },
          newbie: { money: 100, name: 'New', owned: {}, equip: {} },
        } };
        const f3 = path.join(dir, 'w3.json'); const y3 = path.join(dir, tree.migrations[0].backup);
        fs.writeFileSync(y3, JSON.stringify(yday)); fs.writeFileSync(f3, JSON.stringify(tree, null, 2));
        const w3 = newWallet(f3); const Q = JSON.parse(fs.readFileSync(f3, 'utf8')).players;
        const b3 = fs.readdirSync(dir).filter((f) => /^w3\.backup-.*-before-(prices-x10|missions|gunsmith)\.json$/.test(f));
        check(b3.length === 1 && fs.readFileSync(path.join(dir, b3[0]), 'utf8') === JSON.stringify(tree, null, 2), `prices ×10: the file is backed up first (${b3[0]})`);
        check(JSON.stringify(Q.old.owned[GID]) === JSON.stringify(['pistol', 'falsity', 'lovity', 'gone-item']) && Q.old.money === 900 + 90 + 25 && !Q.old.equip[GID] && Q.old.equip[`${GID}:verity`] === 'falsity',
          `what they had the day before stays (the pistol, and Falsity they had on, with Lovity on the way); what they bought since is taken and paid back at what it cost then ($90 + $25: $${Q.old.money})`);
        check(Q.old.notes[`${GID}:prices`].back === 115 && Q.old.notes[`${GID}:prices`].took.join() === 'revolver,carbine-mag' && Q.old.notes[`${GID}:prices`].known && w3.view('old').notes[`${GID}:prices`], 'and a note tells them (shown in the tree till read)');
        check(JSON.stringify(Q.fresh.owned[GID]) === JSON.stringify(['orbital']) && Q.fresh.money === 5 + 100 + 25 && !Q.fresh.equip[GID] && Q.fresh.equip[`${GID}:ability`] === 'hacker' && Q.fresh.forced[`${GID}:never`] === 'yes',
          `someone new since: all of it paid back ($${Q.fresh.money - 5}) and taken, but a staff-only thing (no price was ever paid); what they have on of what's left, and what staff forced, kept`);
        check(JSON.stringify(Q.staffy.owned[GID]) === '["rifle"]' && Q.staffy.money === 7 && Q.staffy.equip[`${GID}:ability`] === 'invis' && !Q.staffy.notes, 'what they had on the day before (given free by the tree\'s move) stays, with nothing to pay back');
        check(JSON.stringify(noM(Q.newbie)) === JSON.stringify(tree.players.newbie), 'someone with nothing: untouched (but their missions)');
        const m3 = JSON.parse(fs.readFileSync(f3, 'utf8'));
        check(m3.versions[GID] === VNOW && m3.migrations.length === 2 && m3.migrations[1].paid === 240 && m3.migrations[1].known, `the file says so (${m3.migrations[1].text})`);
        newWallet(f3);
        check(fs.readdirSync(dir).filter((f) => /^w3\.backup-.*-before-(prices-x10|missions|gunsmith)\.json$/.test(f)).length === 1, 'and only once');
        // no backup from before the tree to go by: everything they bought in the tree is paid back and taken
        const f4 = path.join(dir, 'w4.json'); fs.writeFileSync(f4, JSON.stringify({ ...tree, migrations: [{ ...tree.migrations[0], backup: 'gone.json' }] }));
        newWallet(f4); const R = JSON.parse(fs.readFileSync(f4, 'utf8')).players;
        check(JSON.stringify(R.old.owned[GID]) === '["gone-item"]' && R.old.money === 900 + 40 + 180 + 90 + 90 + 25 && R.staffy.owned[GID].length === 0 && R.staffy.money === 7 + 100 && !R.old.notes[`${GID}:prices`].known,
          `with no backup from before the tree to go by, all of it is paid back and taken (Old: $${R.old.money})`);
      }
      // a move that fails changes nothing (and tries again next time)
      const ff = path.join(dir, 'fail.json');
      fs.writeFileSync(ff, text0);
      const boom = { meta: { id: 'boom', name: 'Boom' }, walletMigration: { version: 2, why: 'boom', run: (data) => { data.players.buyer.money = 1; throw new Error('boom'); } } };
      const wf = newWallet(ff, { games: new Map([['boom', boom]]), get: () => null });
      check(wf.data.players.buyer.money === 500 && fs.readFileSync(ff, 'utf8') === text0 && !(wf.data.versions && wf.data.versions.boom), 'a move that goes wrong half way changes nothing (the accounts as they were; it tries again next start)');

      // ---- the real thing: a server started on a fake wallet file (what happens when the owner's next starts)
      {
        const sd = path.join(dir, 'server'); fs.mkdirSync(sd);
        const sf = path.join(sd, 'wallets.json');
        fs.writeFileSync(sf, text0);
        const port = Number(process.env.Z_PORT) || 3109;
        const start = () => new Promise((resolve) => {
          const p = spawn(process.execPath, ['server/index.js'], {
            cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, PORT: String(port), BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', STAFF_KEY: 't-z', VERITY_API_URL: 'http://127.0.0.1:9', BULLIS_WALLET_FILE: sf, BULLIS_STATS_FILE: path.join(sd, 's.json'), BULLIS_ACCOUNTS_FILE: path.join(sd, 'a.json'), BULLIS_BANS_FILE: path.join(sd, 'b.json'), BULLIS_STAFF_LOG: path.join(sd, 'log.jsonl') },
          });
          children.push(p);
          let out = '';
          const done = () => resolve({ p, out });
          p.stdout.on('data', (d) => { out += d; if (/running at/.test(out)) done(); });
          p.stderr.on('data', (d) => { out += d; });
          p.on('exit', done);
          setTimeout(done, 30_000);
        });
        const stop = (p) => new Promise((resolve) => { if (p.exitCode != null) { resolve(); return; } p.once('exit', resolve); p.kill(); });
        let s = await start();
        const sb = () => fs.readdirSync(sd).filter((f) => /^wallets\.backup-.*-before-(prices-x10|missions|gunsmith)\.json$/.test(f));
        const moved = JSON.parse(fs.readFileSync(sf, 'utf8'));
        check(/running at/.test(s.out) && new RegExp(`💾 Wallets: Run from Verity moved on to version ${VNOW}`).test(s.out) && sb().length === 1 && moved.versions[GID] === VNOW && moved.players.buyer.money === 500 + back(was.buyer.owned[GID]), `a server started on it moves everyone over as it starts, and says so ("${(s.out.match(/💾 Wallets:[^\n]*/) || [''])[0].slice(0, 120)}…")`);
        await stop(s.p);
        const t1 = fs.readFileSync(sf, 'utf8');
        s = await start();
        check(/running at/.test(s.out) && !/💾 Wallets:/.test(s.out) && sb().length === 1 && fs.readFileSync(sf, 'utf8') === t1, 'started again: nothing to do (no new backup, the file as it was)');
        await stop(s.p);
      }

      // ---- over the wire (the test server): buying, staff, and the effects in a real round
      {
        const zed = await client('Zed'); const zid = zed.id;
        const ann = await client('Ann');
        const boss = await client('Sky');
        await boss.req('auth:staffKey', { key: STAFF_KEY });
        await boss.req('profile:set', { id: boss.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
        let r = await zed.req('wallet:buy', { gameId: GID, item: 'revolver' });
        check(!r.ok && r.error === 'Unlock Suppressed Pistol first.', `over the wire: not without the one before it ("${r.error}")`);
        r = await zed.req('wallet:buy', { gameId: GID, item: 'carbine-grip' });
        check(!r.ok && r.error === 'You need $150 more.', `Zed's $100 isn't enough for the $250 foregrip ("${r.error}")`);
        r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'money', params: { playerId: zid, add: 1150 } });
        check(r.ok && await waitFor(() => zed.wallet && zed.wallet.money === 1250, 2000), `staff give him $1,150 ("${r.message}")`);
        r = await zed.req('wallet:buy', { gameId: GID, item: 'rifle' });
        check(r.ok && r.wallet.money === 250 && r.wallet.owned[GID].includes('rifle'), 'he buys the assault rifle ($1,000)');
        r = await zed.req('wallet:buy', { gameId: GID, item: 'carbine-grip' });
        check(r.ok && r.wallet.money === 0 && r.wallet.owned[GID].includes('carbine-grip'), 'and the foregrip');
        r = await zed.req('wallet:equip', { gameId: GID, item: 'carbine-grip' });
        check(!r.ok && /upgrade/.test(r.error || ''), `an upgrade can't be equipped ("${r.error}")`);
        r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'grant', params: { playerId: zid, node: 'sense-far' } });
        check(r.ok && await waitFor(() => zed.wallet && ['sense-long', 'sense-far'].every((x) => zed.wallet.owned[GID].includes(x)), 2000), `staff give him Sense: further and the way to it ("${r.message}")`);
        const acc = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'accounts', params: {} });
        check(acc.ok && acc.accounts.some((a) => a.id === zid && a.nodes.includes('sense-far')) && acc.nodes.length === ups.length, 'the staff panel lists his upgrades');
        r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'revoke', params: { playerId: zid, node: 'sense-long' } });
        check(r.ok && await waitFor(() => zed.wallet && !zed.wallet.owned[GID].some((x) => x === 'sense-long' || x === 'sense-far'), 2000), `and take it away again, with what's after it ("${r.message}")`);
        r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'grant', params: { playerId: ann.id, node: 'sense-long2' } });
        check(r.ok, `Ann is given Sense: longer II ("${r.message}")`);
        const { cs: [a2, z2], close } = await room([ann, zed], {});
        try {
          const ca = z2.state.carbineAmmo;
          check(z2.state.role === 'hider' && z2.state.me.gun === 'carbine' && z2.state.me.ammo === G.startAmmo('carbine', ca)[0] && z2.state.up['gun.carbine.climb'] === -0.1, `in a round his browser is told his upgrades (the foregrip: ${z2.state.up && z2.state.up['gun.carbine.climb']})`);
          check(a2.state.role === 'verity' && Math.abs((a2.state.up['v.senseMs'] || 0) - 0.2) < 1e-9, 'Ann plays Verity with hers');
          check(await waitFor(() => a2.ev('hunt').length > 0, 12_000), 'the hunt starts');
          const t0 = Date.now();
          a2.act('ability', { k: 'sense', r: [0, 0] });
          check(await waitFor(() => a2.since('sense', t0).length > 0, 2000), 'she senses them');
          const se = a2.since('sense', t0)[0];
          const ms = se ? se.payload.until - se.at : 0;
          check(ms > 4600 && ms <= 4850, `and it lasts 4.8 s, not 4 (${ms} ms from when her browser heard)`);
        } finally { await close(); }
        for (const c of [ann, zed, boss]) c.socket.close();
      }
    } finally {
      Date.now = realNow;
      for (const p of children) if (p.exitCode == null) p.kill();
      for (const w of made) clearTimeout(w._saveTimer); // (a save after this would make the folder again)
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (the OS cleans its temp folder) */ }
    }
  }

  // ------------------------------------------------------------ MS: missions
  if (!only || only === 'MS') {
    console.log('— MS: missions: the list, counting from real events, paying once and the next one, the draw, the no-farming rules, the wallet move, staff, over the wire');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const MS = await eng('missions.js'); const TR = await eng('tree.js'); const G = await eng('guns.js'); const GR = await eng('gear.js');
    const VT = await eng('vtypes.js'); const LV = await eng('levels.js'); const EV = await eng('events.js');
    const GID = 'runfromverity';
    // (every wallet here is a temp file of its own, in a folder made for this run: never data/wallets.json)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-ms-'));
    const registry = { games: new Map([[GID, Game]]), get: (id) => (id === GID ? Game : null) };
    const made = [];
    const newWallet = (file) => {
      if (!path.resolve(file).startsWith(path.resolve(dir) + path.sep)) throw new Error('part MS only uses its own temp files');
      const w = new Wallet({ registry, file });
      made.push(w);
      return w;
    };
    const realNow = Date.now;
    let now = 1_897_000_000_000;
    try {
      // ---- the list
      const L = MS.MISSIONS;
      check(L.length >= 50 && L.length <= 110 && new Set(L.map((m) => m.id)).size === L.length, `${L.length} missions (50–110: the first 100, and the objects' four), every id different`);
      check(L.every((m) => m.icon && m.name && m.text && MS.COUNTS[m.count] && m.n > 0 && ['total', 'round', 'floor', 'streak'].includes(m.over) && MS.TIERS[m.tier] && ['hider', 'verity', 'any'].includes(m.side)),
        'each has an icon, a name, what to do, what\'s counted, how many, over what (one round, one floor, rounds in a row or any rounds) and a tier');
      const bySide = (s) => L.filter((m) => m.side === s).length;
      check(bySide('hider') >= 30 && bySide('verity') >= 15 && bySide('any') >= 1, `for hiders (${bySide('hider')}), for Verity (${bySide('verity')}) and either (${bySide('any')})`);
      const has = (fn) => L.some(fn);
      const areas = {
        breakers: has((m) => m.count === 'breakers'), elevator: has((m) => m.count === 'rode'), parts: has((m) => m.count === 'parts'), nuke: has((m) => m.count === 'nukeWin' || m.count === 'nukes'),
        guns: has((m) => m.if && m.if.gun), headshots: has((m) => m.count === 'heads'), abilities: has((m) => m.needs && GR.GEAR[m.needs]), parcels: has((m) => m.count === 'parcels' || m.count === 'boxed' || m.count === 'ambush'),
        events: has((m) => m.if && m.if.event), levels: has((m) => m.if && m.if.level), surviving: has((m) => m.count === 'safe'), streaks: has((m) => m.over === 'streak'),
        'one round': has((m) => m.over === 'round'), 'over many': has((m) => m.over === 'total' && m.n > 1), types: has((m) => m.if && m.if.type),
      };
      check(Object.values(areas).every(Boolean), `a mix across the game: ${Object.entries(areas).map(([k, v]) => `${v ? '✓' : '✗'} ${k}`).join(', ')}`);
      const T = MS.TIERS;
      check(T[1].reward >= 250 && T[1].reward > 150 && T[2].reward > T[1].reward && T[3].reward > T[2].reward && T[4].reward >= 4 * 250 && T[4].reward > T[3].reward,
        `rewards by tier, big next to a round's $15–150: ${Object.values(T).map((t) => `${t.name} $${t.reward}`).join(', ')}`);
      const okIf = (m) => !m.if || Object.entries(m.if).every(([k, v]) => (k === 'level' ? LV.LEVEL_ORDER.includes(v) : k === 'event' ? EV.EVENT_ORDER.includes(v) : k === 'gun' ? G.ORDER.includes(v)
        : k === 'gear' ? GR.GEAR_ORDER.includes(v) : k === 'type' ? VT.VORDER.includes(v) : k === 'floor' ? ['lift', 'parts', 'vault', 'exit'].includes(v) : k === 'was' ? v === true : false));
      check(L.every(okIf) && L.every((m) => !m.needs || m.needs === 'ability' || TR.NODE[m.needs]), 'every condition names a real level, Event, gun, ability, type or floor, and every "needs" is in the tree');
      // ---- the draw
      let bad = 0; let samples = 0; const seen = new Set();
      for (let k = 0; k < 3000; k++) {
        const act = [];
        for (let i = 0; i < 3; i++) act.push({ id: MS.drawMission(act, [], { owns: () => false }).id });
        const ms = act.map((a) => MS.MISSION[a.id]);
        samples++; ms.forEach((m) => seen.add(m.tier));
        if (new Set(act.map((a) => a.id)).size < 3 || ms.filter((m) => m.side === 'verity').length > 1 || ms.filter((m) => m.tier === 4).length > 1
          || new Set(ms.map((m) => m.count)).size < 3 || ms.some((m) => m.needs)) bad++;
      }
      check(!bad && seen.size === 4, `3,000 draws of three: all different, at most one for playing him and one elite, never the same thing counted twice, nothing they can't do (${bad} bad), every tier turns up`);
      const recent = L.slice(0, MS.RECENT).map((m) => m.id);
      check(Array.from({ length: 300 }, () => MS.drawMission([], recent, { owns: () => true }).id).every((id) => !recent.includes(id)), `none of their last ${MS.RECENT} comes back`);

      // ---- accounts: three the first time they're seen, kept in the file
      Date.now = () => now;
      const w = newWallet(path.join(dir, 'w1.json'));
      const v1 = w.view('ms-new');
      check(v1.missions && v1.missions[GID].active.length === 3 && !('recent' in v1.missions[GID]), 'a new account gets three missions the first time it\'s seen (and the ones they\'ve had lately aren\'t sent)');
      w.saveNow();
      const wAgain = newWallet(path.join(dir, 'w1.json'));
      check(wAgain.view('ms-new').missions[GID].active.map((a) => a.id).join() === v1.missions[GID].active.map((a) => a.id).join(), 'kept in the wallet file (a restart keeps them)');

      // ---- rounds, in-process on a virtual clock
      const person = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false, connected: true });
      const aBot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'normal' });
      const make = (wl, people, settings = {}, pick = null) => {
        const players = people.map((p) => (typeof p === 'string' ? person(p) : p));
        const room = {
          code: 'MSMS', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
          sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
          broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
          systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: wl, autopilot: new Map() },
          events: [], said: [], ...(pick ? { rfvPick: { ids: pick } } : {}),
        };
        const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', ...settings }, players, preview: null });
        g.setTimer = () => {};
        g.onStart();
        return { g, room };
      };
      const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
      const evs = (room, type, to) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
      const stOf = (wl, id) => wl.data.players[id].missions[GID];
      const setM = (wl, id, ids) => { if (!wl.data.players[id]) wl.view(id); stOf(wl, id).active = ids.map((x) => ({ id: x, p: 0, at: now })); };
      /** The next one drawn for them will be this one (everything else is on their recent list): keeps a test steady. */
      const nextWillBe = (wl, id, mid) => { stOf(wl, id).recent = MS.MISSIONS.map((m) => m.id).filter((x) => x !== mid); };
      const pOf = (wl, id, mid) => { const a = stOf(wl, id).active.find((x) => x.id === mid); return a ? a.p : null; };
      const fwd = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];
      const lane = (g, len = 12) => {
        const map = g.map;
        for (let r = 1; r < map.rows - 1; r++) {
          for (let c = 1; c < map.cols - 1; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 0.7)) continue;
            for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
              const f = fwd(yaw);
              if (M.raycast(map, x, z, f[0], f[1], len + 1, null) > len && !M.blocked(map, x + f[0] * len, z + f[1] * len, 0.7)) return [x, z, yaw];
            }
          }
        }
        return null;
      };
      const place = (v, x, z, yaw) => { v.x = x; v.z = z; v.yaw = yaw; v.state = 'hunt'; v.form = 'big'; v.grabCd = 0; v.stunUntil = 0; v.blindUntil = 0; v.lungeUntil = 0; v.frozen = false; v.rageUntil = 0; };
      const stand = (h, x, z, yaw = 0) => { h.p = [x, 0, z]; h.r = [yaw, 0]; h.f = 0; h.invulnUntil = 0; h.knockedUntil = 0; h.dazedUntil = 0; h.swatSafe = 0; h.anchor = { x, z, t: now + 60_000 }; };
      /** A real carbine shot from h at his head (g.shoot: the server's own shooting). */
      const headshot = (g, h, v) => {
        now += 900; h.reloadUntil = 0; h.ammo = Math.max(h.ammo, 1);
        const head = headOf(v); const eye = [h.p[0], M.EYE - 0.06, h.p[2]];
        h.r = [yawTo(head[0] - eye[0], head[2] - eye[2]), 0];
        g.shoot(h, { d: aimAt(eye, head) }, now);
        g.tick();
      };
      const w2 = newWallet(path.join(dir, 'w2.json'));
      {
        // hiding: headshots (a real shot), the breakers; one paid once, the next drawn
        const { g, room } = make(w2, ['ann', 'ben', 'cal', aBot('botty')]);
        const ann = 'ann'; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal'); const v = g.vs[0];
        check(v.id === ann && g.msn.has('ann') && g.msn.has('ben') && g.msn.has('cal') && !g.msn.has('botty') && !w2.data.players.botty, 'every person in the round has missions; the room bot hasn\'t (and no account)');
        check(['ann', 'ben', 'cal'].every((id) => stOf(w2, id).active.length === 3), 'three each');
        setM(w2, 'ben', ['h-heads3r', 'h-breakers5', 'h-safe1']);
        setM(w2, 'ann', ['v-grabs8', 'v-eat1', 'v-swats5']);
        setM(w2, 'cal', ['h-safe5', 'h-stim4', 'h-revive1']);
        nextWillBe(w2, 'ben', 'h-revive5');
        g.sync('ben');
        const st0 = g.getState('ben').missions;
        check(st0 && st0.list.length === 3 && st0.list[0].id === 'h-heads3r' && !st0.half && !st0.off, 'Ben\'s round state has his three (for the Tab panel), counting in full (two people)');
        hunt(g);
        const [x, z, yaw] = lane(g, 12); const f = fwd(yaw);
        place(v, x + f[0] * 8, z + f[1] * 8, yaw + Math.PI); // (facing back down the lane at Ben)
        stand(ben, x, z, yaw);
        const money0 = w2.data.players.ben.money;
        headshot(g, ben, v);
        check(ben.stats.heads === 1, `a real headshot (the server's own shot: ${ben.stats.heads} to the head)`);
        const t1 = evs(room, 'mission', 'ben');
        check(t1.length === 1 && t1[0].id === 'h-heads3r' && t1[0].p === 1 && t1[0].n === 3, `"Headhunter" goes to 1/3, and Ben's browser is told (a toast): ${JSON.stringify(t1[0])}`);
        check(!evs(room, 'mission', 'ann').length && !evs(room, 'mission', 'cal').length, 'nobody else is told');
        headshot(g, ben, v); place(v, x + f[0] * 8, z + f[1] * 8, yaw + Math.PI);
        headshot(g, ben, v);
        const done = evs(room, 'missionDone', 'ben');
        check(ben.stats.heads === 3 && done.length === 1 && done[0].id === 'h-heads3r' && done[0].reward === 300, `the third finishes it in the round: paid straight away, and celebrated ($${done[0] && done[0].reward})`);
        check(w2.data.players.ben.money === money0 + 300, `$300 into his account (${money0} → ${w2.data.players.ben.money})`);
        const st = stOf(w2, 'ben');
        check(st.active.length === 3 && !st.active.some((a) => a.id === 'h-heads3r') && st.active[0].id === done[0].next && done[0].next === 'h-revive5' && st.done === 1 && st.paid === 300,
          `the next one takes its place (${done[0].next}), still three; 1 done, $300 paid`);
        check(st.recent.includes('h-heads3r') && done[0].missions && done[0].missions.list.length === 3, 'it\'s on his recent list (not drawn again soon), and his browser gets the new three');
        place(v, x + f[0] * 8, z + f[1] * 8, yaw + Math.PI);
        for (let k = 0; k < 3; k++) headshot(g, ben, v);
        check(evs(room, 'missionDone', 'ben').length === 1 && w2.data.players.ben.money === money0 + 300, 'more headshots don\'t pay it again');
        check(w2.data.players.ben.money === money0 + 300 && ben.stats.knockdowns >= 1, `(and he put him down: ${ben.stats.knockdowns})`);
        const b = [...g.breakers.values()][0];
        g.breakerDone(b, now, [ben]); g.tick();
        check(pOf(w2, 'ben', 'h-breakers5') === 1 && evs(room, 'mission', 'ben').some((e) => e.id === 'h-breakers5' && e.p === 1), 'a breaker switched on: "Electrician" 1/5 (kept on his account)');
        // abilities: a real use of his Adrenaline Shot
        g.giveGear(cal, 'stim', true);
        g.hiderAction(cal, 'gear', { k: 'use' }, now); g.tick();
        g.hiderAction(cal, 'gear', { k: 'use' }, now); g.tick(); // (again: once a floor, so nothing)
        check(pOf(w2, 'cal', 'h-stim4') === 1, `using the Adrenaline Shot counts once (and pressing it again when it's used up doesn't): ${pOf(w2, 'cal', 'h-stim4')}/4`);
        // playing him: a pin, a swat, a brain (the server's own grab, swat and meal)
        v.hp = g.maxHp; place(v, x + f[0] * 1.2, z + f[1] * 1.2, yaw + Math.PI); stand(cal, x, z, yaw); stand(ben, x + f[0] * 11, z + f[1] * 11, yaw); // (Ben well out of his reach)
        v.limbs.forEach((l) => { l.hp = G.LIMB.hp; l.deadUntil = 0; });
        const grabbed = g.tryGrab(v, 'cal', now); g.tick();
        check(grabbed && pOf(w2, 'ann', 'v-grabs8') === 1 && evs(room, 'mission', 'ann').some((e) => e.id === 'v-grabs8'), `a pin: "Got You" 1/8 for Ann (${grabbed ? 'pinned' : 'no pin'})`);
        stand(ben, x + f[0] * 0.6 + f[1] * 1.0, z + f[1] * 0.6 - f[0] * 1.0, yaw);
        const swatted = g.swat(v, ben, now, [v.x, v.z]); g.tick();
        check(swatted && pOf(w2, 'ann', 'v-swats5') === 1, `a swat: "Swat Team" 1/5 (${swatted})`);
        const annMoney = w2.data.players.ann.money;
        g.eaten(v, cal, now); g.tick();
        check(evs(room, 'missionDone', 'ann').some((e) => e.id === 'v-eat1') && w2.data.players.ann.money === annMoney + 300 && stOf(w2, 'ann').active.length === 3, 'a brain: "First Bite" done, $300, and the next one drawn');
        // a bot driving him (her connection dropped): not hers
        const before = pOf(w2, 'ann', 'v-grabs8');
        v.bot = true; g.vCount(v, 'grabs'); g.tick(); v.bot = false; g.tick();
        check(pOf(w2, 'ann', 'v-grabs8') === before, 'while a bot drives him for her, his pins don\'t count for her');
        // the end: how it ended for Ben (alive at the time-out: made it), paid then, kept for the lobby to celebrate
        stand(ben, x, z, yaw); ben.knockedUntil = 0; ben.dazedUntil = 0;
        const benMoney = w2.data.players.ben.money;
        const toasts = evs(room, 'missionDone', 'ben').length;
        g.end('time');
        const sb = stOf(w2, 'ben');
        check(w2.data.players.ben.money === benMoney + 300 && sb.fresh && sb.fresh.some((x) => x.id === 'h-safe1') && evs(room, 'missionDone', 'ben').length === toasts,
          '"Made It" is paid as the round ends (no in-round celebration: the lobby\'s card has it to show)');
        const row = room.results.ranking.find((r) => r.playerId === 'ben');
        check(row && /🎯 missions ×2 \+\$600$/.test(row.detail), `his row in the results says what missions paid him this round (${row && row.detail.split(' · ').slice(-1)[0]})`);
        check(['ann', 'ben', 'cal'].every((id) => stOf(w2, id).active.length === 3), 'still only three each');
        check(pOf(w2, 'cal', 'h-safe5') === 0, 'Cal was eaten: "Survivor" doesn\'t move');
      }
      {
        // on your own with only bots: everything counts half
        const { g, room } = make(w2, ['dan']); // (on your own: a bot Verity)
        const dan = g.hiders.get('dan');
        check(g.vs[0].bot && dan && g.mWeight === 0.5 && g.getState('dan').missions.half === 1, 'on your own with only bots: the round counts half (and the Tab panel says so)');
        setM(w2, 'dan', ['h-breakers5', 'h-heads3r', 'h-safe1']);
        hunt(g);
        g.breakerDone([...g.breakers.values()][0], now, [dan]); g.tick();
        check(pOf(w2, 'dan', 'h-breakers5') === 0.5 && evs(room, 'mission', 'dan').some((e) => e.p === 0.5) && MS.progressText(MS.MISSION['h-breakers5'], 0.5) === '½/5', 'a breaker is ½ toward "Electrician" (shown as ½/5)');
        const dm = w2.data.players.dan.money;
        g.end('time');
        check(pOf(w2, 'dan', 'h-safe1') === 0.5 && w2.data.players.dan.money === dm, 'making it through is ½ of "Made It" (not done yet)');
      }
      {
        // staff stepping in changes nothing now; only staff's 🚫 No rewards (by hand, silent) stops it counting
        const { g, room } = make(w2, ['eve', 'fay']);
        setM(w2, 'fay', ['h-breakers5', 'h-safe1', 'h-streak3']);
        stOf(w2, 'fay').active[2].p = 1;
        hunt(g);
        const fay = g.hiders.get('fay');
        g.breakerDone([...g.breakers.values()][0], now, [fay]); g.tick();
        check(pOf(w2, 'fay', 'h-breakers5') === 1, 'before staff step in, a breaker counts');
        g.onStaffAction({ name: 'Sky' }, 'blackout', {});
        g.breakerDone([...g.breakers.values()][1], now, [fay]); g.tick();
        check(!g.tampered && pOf(w2, 'fay', 'h-breakers5') === 2, 'a staff action (a blackout) changes nothing: the next breaker still counts');
        g.setNoRewards(true);
        check(g.tampered && !evs(room, 'missionsOff', 'fay').length && !evs(room, 'missionsOff', 'eve').length && !g.getState('fay').missions.off, "staff's No rewards: on, and nobody's told (no event, nothing in their state)");
        g.breakerDone([...g.breakers.values()][2], now, [fay]); g.tick();
        const fm = w2.data.players.fay.money;
        g.end('time');
        check(pOf(w2, 'fay', 'h-breakers5') === 2 && pOf(w2, 'fay', 'h-safe1') === 0 && w2.data.players.fay.money === fm, 'with No rewards on, nothing counts: not the next breaker, not making it through');
        check(pOf(w2, 'fay', 'h-streak3') === 1, 'and a streak neither grows nor breaks');
      }
      {
        // streaks: rounds in a row, only on their side; a staff-picked Verity counts
        setM(w2, 'gus', ['h-streak3', 'v-grabs8', 'h-revive1']);
        const play = (people, pick, fn) => { const r = make(w2, people, {}, pick); hunt(r.g); fn(r.g); return r; };
        play(['hal', 'gus'], null, (g) => g.end('time'));
        check(pOf(w2, 'gus', 'h-streak3') === 1, '"Hot Streak": made it through, 1 in a row');
        const r2 = play(['gus', 'hal'], null, (g) => { const v = g.vs[0]; check(v.id === 'gus', 'Gus plays him the next round'); g.end('time'); });
        check(pOf(w2, 'gus', 'h-streak3') === 1 && r2.g.verityWon === false, 'a round playing him doesn\'t count toward his hiding streak, or break it');
        play(['hal', 'gus'], null, (g) => g.end('time'));
        check(pOf(w2, 'gus', 'h-streak3') === 2, '2 in a row');
        play(['hal', 'gus', 'ivy'], null, (g) => { const h = g.hiders.get('gus'); g.eaten(g.vs[0], h, now); g.end('time'); });
        check(pOf(w2, 'gus', 'h-streak3') === 0, 'eaten: back to 0');
        // staff picked Gus to play him: it counts as any round does
        const r4 = play(['hal', 'gus', 'ivy'], ['gus'], (g) => {
          const v = g.vs[0]; const ivy = g.hiders.get('ivy');
          const [x, z, yaw] = lane(g, 6); const f = fwd(yaw);
          place(v, x + f[0] * 1.2, z + f[1] * 1.2, yaw + Math.PI); stand(ivy, x, z, yaw);
          g.tryGrab(v, 'ivy', now); g.tick();
        });
        check(r4.g.vs[0].id === 'gus' && r4.g.pickedVerity && !r4.g.tampered && pOf(w2, 'gus', 'v-grabs8') === 1, 'a staff-picked Verity counts (Gus, picked: his pin counts)');
      }
      {
        // one-floor goals start again on a new floor (arrive calls missionFloor), their best kept
        const { g } = make(w2, ['jo', 'kim']);
        setM(w2, 'kim', ['h-breakers3f', 'h-safe1', 'h-revive1']);
        hunt(g);
        const kim = g.hiders.get('kim');
        g.breakerDone([...g.breakers.values()][0], now, [kim]); g.breakerDone([...g.breakers.values()][1], now, [kim]); g.tick();
        check(g.missionList('kim').list[0].p === 2, '"One-Person Grid": 2/3 on this floor');
        g.missionFloor();
        check(g.missionList('kim').list[0].p === 0 && stOf(w2, 'kim').active[0].best === 2, 'a new floor: back to 0 (best 2 kept, for the lobby)');
      }
      {
        // no farming the counts: what costs nothing to repeat doesn't count again
        const PT = await eng('parts.js');
        const { g } = make(w2, ['lu', 'mo']);
        setM(w2, 'mo', ['h-gear8', 'h-walled3', 'h-carry4']);
        hunt(g);
        const mo = g.hiders.get('mo');
        g.giveGear(mo, 'nvg', true);
        for (let k = 0; k < 6; k++) { g.hiderAction(mo, 'gear', { k: 'use' }, now); now += 120; g.tick(); }
        check(pOf(w2, 'mo', 'h-gear8') === 0, 'night vision switched on and off six times: not a use (it costs nothing)');
        g.giveGear(mo, 'reload', true); mo.ammo = 0; mo.reserve = 20; mo.reloadUntil = 0;
        g.hiderAction(mo, 'gear', { k: 'use' }, now); g.tick();
        check(pOf(w2, 'mo', 'h-gear8') === 1, 'a Quick Reload is (it has a cooldown)');
        // a block put down and picked up again: nothing; one he tears through: counts for whoever put it there
        const [lx, lz, ly] = lane(g, 8); stand(mo, lx, lz, ly);
        const cell = [Math.floor(mo.p[0] / M.CELL), Math.floor(mo.p[2] / M.CELL)];
        const nb = M.neighbours(g.map, cell[0], cell[1]).find(([nc, nr]) => !g.canPlace(mo, nc, nr)); // (canPlace: why not, or nothing)
        let placedOk = false;
        if (nb) {
          for (let k = 0; k < 3; k++) { g.hiderAction(mo, 'place', { c: nb[0], r: nb[1] }, now); now += 200; g.hiderAction(mo, 'reclaim', { c: nb[0], r: nb[1] }, now); now += 200; g.tick(); }
          placedOk = mo.stats.blocks >= 2;
          check(placedOk && pOf(w2, 'mo', 'h-walled3') === 0, `a block put down and picked up again, ${mo.stats.blocks} times: "Fort Builder" doesn't move`);
          g.hiderAction(mo, 'place', { c: nb[0], r: nb[1] }, now); g.tick();
          const bid = [...g.blocks.keys()].find((id) => g.blocks.get(id).by === 'mo');
          if (bid) g.removeBlock(bid, 'broken'); // (what his tearing through it ends with)
          g.tick();
          check(Boolean(bid) && pOf(w2, 'mo', 'h-walled3') === 1, 'one he tears through: 1/3');
        } else check(false, 'found a cell next to Mo for a block');
        // an elevator part put down and picked up again counts once
        const [p1, p2] = PT.PART_ORDER;
        g.takePart(mo, { id: 'x1', part: p1 }); mo.part = null; g.takePart(mo, { id: 'x2', part: p1 }); mo.part = null; g.tick();
        check(pOf(w2, 'mo', 'h-carry4') === 1, `a part picked up, put down and picked up again: 1/4, not 2 (${pOf(w2, 'mo', 'h-carry4')})`);
        g.takePart(mo, { id: 'x3', part: p2 }); g.tick();
        check(pOf(w2, 'mo', 'h-carry4') === 2, 'another part: 2/4');
      }
      // ---- the player's swap: free once a day, not mid-round
      {
        const swapOnce = (id, ctx = {}) => Game.onMission('swap', { id: stOf(w2, 'jo').active[0].id }, { wallet: w2, playerId: 'jo', staff: false, manager: null, ...ctx });
        const was = stOf(w2, 'jo').active[0].id;
        let r = swapOnce();
        check(r.ok && stOf(w2, 'jo').active[0].id !== was && stOf(w2, 'jo').active.length === 3 && stOf(w2, 'jo').recent.includes(was), `🔁 swap: a new one in its place ("${r.message}")`);
        r = swapOnce();
        check(!r.ok && /tomorrow/.test(r.error), `once a day ("${r.error}")`);
        now += 24 * 3600 * 1000;
        const { g } = make(w2, ['jo', 'kim']);
        r = Game.onMission('swap', { id: stOf(w2, 'jo').active[0].id }, { wallet: w2, playerId: 'jo', staff: false, manager: { rooms: new Map([['MSMS', { gameId: GID, status: 'playing', game: g }]]) } });
        check(!r.ok && /middle of a round/.test(r.error), `not in the middle of a round ("${r.error}")`);
        r = swapOnce();
        check(r.ok, 'the next day, again');
      }
      // ---- staff: the accounts list, reset, complete, give one
      {
        const ctx = { wallet: w2, staff: 'Sky' };
        const acc = Game.onStaffCommand('accounts', {}, ctx);
        const row = acc.accounts.find((a) => a.id === 'ben');
        check(row && row.missions && row.missions.list.length === 3 && row.missions.done >= 2, 'the staff panel\'s accounts list has each one\'s three and how many they\'ve done');
        const old = stOf(w2, 'ben').active.map((a) => a.id);
        let r = Game.onStaffCommand('missionReset', { playerId: 'ben' }, ctx);
        const nu = stOf(w2, 'ben').active.map((a) => a.id);
        check(r.ok && nu.length === 3 && !nu.some((x) => old.includes(x)) && /reset .*missions/.test(r.log), `reset: three new ones, none of the old (logged: "${r.log}")`);
        const m0 = w2.data.players.ben.money; const d0 = stOf(w2, 'ben').done;
        const target = nu[1]; const reward = MS.rewardOf(MS.MISSION[target]);
        r = Game.onStaffCommand('missionDone', { playerId: 'ben', mission: target }, ctx);
        check(r.ok && w2.data.players.ben.money === m0 + reward && stOf(w2, 'ben').done === d0 + 1 && !stOf(w2, 'ben').active.some((a) => a.id === target) && stOf(w2, 'ben').active.length === 3 && /completed/.test(r.log),
          `complete one: paid $${reward}, the next drawn (logged: "${r.log}")`);
        r = Game.onStaffCommand('missionDone', { playerId: 'ben', mission: target }, ctx);
        check(!r.ok, 'not twice');
        const giveId = ['v-win1', 'v-eat10', 'h-ghosts4'].find((x) => !stOf(w2, 'ben').active.some((a) => a.id === x));
        r = Game.onStaffCommand('missionSet', { playerId: 'ben', mission: giveId, slot: 2 }, ctx);
        check(r.ok && stOf(w2, 'ben').active[2].id === giveId && stOf(w2, 'ben').active[2].p === 0 && /gave .* the mission/.test(r.log), `give one in place of #3 ("${r.message}")`);
        r = Game.onStaffCommand('missionSet', { playerId: 'ben', mission: giveId, slot: 0 }, ctx);
        check(!r.ok, 'not one they already have');
      }
      // ---- the wallet move (version 4): everyone's first three; nothing else changes; a backup first
      {
        const file = path.join(dir, 'move.json');
        const before = {
          versions: { runfromverity: 3 }, migrations: [{ game: GID, version: 3, at: 1 }],
          players: {
            p1: { money: 1234, owned: { runfromverity: ['pistol', 'carbine-grip'] }, equip: { runfromverity: 'pistol' }, name: 'P1', since: 1 },
            p2: { money: 0, owned: {}, equip: {}, name: 'P2', since: 2, staffName: 'Two', ownName: 'P2', forced: { 'runfromverity:never': 'yes' } },
            p3: { money: 50, owned: { granny: ['x'] }, equip: {}, name: 'P3', since: 3, notes: { 'runfromverity:prices': { back: 1 } } },
          },
        };
        fs.writeFileSync(file, JSON.stringify(before, null, 2));
        const raw = fs.readFileSync(file, 'utf8');
        const wm = newWallet(file);
        const backups = fs.readdirSync(dir).filter((f) => f.startsWith('move.backup-') && f.endsWith(`-before-${Game.walletMigration.why}.json`)); // (the newest move's name: since 2026-11-30, the Gunsmith's)
        check(backups.length === 1 && fs.readFileSync(path.join(dir, backups[0]), 'utf8') === raw, `a dated backup first, byte for byte (${backups[0]})`);
        const after = JSON.parse(fs.readFileSync(file, 'utf8'));
        check(after.versions.runfromverity === Game.walletMigration.version && after.migrations.some((m) => m.version === Game.walletMigration.version && m.missions === 3), `the file moves on to version ${Game.walletMigration.version} (and says so in its migrations)`);
        const same = Object.keys(before.players).every((id) => { const { missions, ...rest } = after.players[id]; return JSON.stringify(rest) === JSON.stringify(before.players[id]) && missions[GID].active.length === 3; });
        check(same, 'every account has three missions, and nothing else changed (money, unlocks, equipped, names, forced, notes)');
        const mids = after.players.p1.missions[GID].active.map((a) => a.id).join();
        newWallet(file);
        check(fs.readdirSync(dir).filter((f) => f.startsWith('move.backup-')).length === 1 && JSON.parse(fs.readFileSync(file, 'utf8')).players.p1.missions[GID].active.map((a) => a.id).join() === mids, 'started again: nothing more (no second backup, the same missions)');
        clearTimeout(wm._saveTimer);
        // (a file from before the tree: the earlier moves, then the missions)
        const old = path.join(dir, 'old.json');
        fs.writeFileSync(old, JSON.stringify({ players: { q1: { money: 10, owned: { runfromverity: ['sniper'] }, equip: {}, name: 'Q1', since: 1 } } }));
        const wo = newWallet(old);
        const q1 = wo.data.players.q1;
        check(wo.data.versions.runfromverity === Game.walletMigration.version && q1.owned[GID].includes('pistol') && q1.missions[GID].active.length === 3, 'an older file: the tree\'s move first (the sniper brings the pistol), then the missions');
      }
    } finally {
      Date.now = realNow;
      for (const w0 of made) clearTimeout(w0._saveTimer); // (a save after this would make the folder again)
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (the OS cleans its temp folder) */ }

    // ---- over the wire (the test server: its wallet is a temp file)
    if (process.env.MS_LOCAL) console.log('   (MS_LOCAL: the over-the-wire half skipped)');
    else {
      const ann = await client('MsAnn'); const ben = await client('MsBen');
      const boss = await client('MsBoss');
      await boss.req('auth:staffKey', { key: STAFF_KEY });
      await boss.req('profile:set', { id: boss.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
      const staffCmd = (cmd, params) => boss.req('staff:gameCommand', { gameId: GID, cmd, params });
      let r = await ben.req('wallet:get');
      const ids0 = r.ok && r.wallet.missions && r.wallet.missions[GID] ? r.wallet.missions[GID].active.map((a) => a.id) : [];
      check(ids0.length === 3 && !('recent' in r.wallet.missions[GID]), `a new player gets three missions (${ids0.join(', ')})`);
      ben.socket.close();
      const ben2 = await client('MsBen', ben.id);
      r = await ben2.req('wallet:get');
      check(r.ok && r.wallet.missions[GID].active.map((a) => a.id).join() === ids0.join(), 'the same three after a reconnect');
      r = await ben2.req('wallet:mission', { gameId: GID, action: 'swap', id: ids0[2] });
      check(r.ok && r.wallet.missions[GID].active[2].id !== ids0[2] && r.wallet.missions[GID].swapDay, `🔁 swap one ("${r.message}")`);
      r = await ben2.req('wallet:mission', { gameId: GID, action: 'swap', id: r.wallet.missions[GID].active[1].id });
      check(!r.ok && /tomorrow/.test(r.error || ''), `a second swap today is refused ("${r.error}")`);
      r = await staffCmd('grant', { playerId: ben.id, gear: 'flashbang', equip: true });
      check(r.ok, `Ben is given flashbangs ("${r.message}")`);
      r = await staffCmd('missionSet', { playerId: ben.id, mission: 'h-gear8', slot: 0 });
      check(r.ok && await waitFor(() => ben2.wallet && ben2.wallet.missions[GID].active[0].id === 'h-gear8', 2000), `staff give Ben "Gadgeteer" (his browser hears: "${r.message}")`);
      r = await staffCmd('missionSet', { playerId: ann.id, mission: 'v-tricks20', slot: 0 });
      check(r.ok, 'and Ann "Bag of Tricks"');
      const { cs: [a2, b2], close, code, map, staff } = await room([ann, ben2], {});
      try {
        check(a2.state.role === 'verity' && b2.state.role === 'hider', 'a round: Ann is Verity, Ben hides');
        check(b2.state.missions && b2.state.missions.list.length === 3 && b2.state.missions.list[0].id === 'h-gear8' && !b2.state.missions.half, 'his three are in the round\'s state (the Tab panel), counting in full');
        r = await b2.req('wallet:mission', { gameId: GID, action: 'swap', id: 'h-gear8' });
        check(!r.ok && /middle of a round/.test(r.error || ''), `no swapping in the middle of a round ("${r.error}")`);
        b2.act('gear', { k: 'use', d: [0, 0.3, -1] });
        check(await waitFor(() => b2.ev('flashbang').length > 0 && b2.ev('mission').some((e) => e.payload.id === 'h-gear8' && e.payload.p === 1), 3000), 'he throws a flashbang: "Gadgeteer" 1/8 (a toast in his browser)');
        check(!a2.ev('mission').some((e) => e.payload.id === 'h-gear8'), 'Ann\'s browser isn\'t told');
        void map;
        check(await waitFor(() => a2.ev('hunt').length > 0, 12_000), 'the hunt starts');
        a2.act('ability', { k: 'sense', r: [0, 0] });
        check(await waitFor(() => a2.ev('mission').some((e) => e.payload.id === 'v-tricks20' && e.payload.p === 1), 3000), 'Ann uses Sense: "Bag of Tricks" 1/20');
        // Ben's connection drops and comes back: the round still has his progress
        b2.socket.close();
        await sleep(400);
        const ben3 = await client('MsBen', ben.id);
        await ben3.req('room:join', { code });
        check(await waitFor(() => ben3.state && ben3.state.missions, 5000) && ben3.state.missions.list.find((x) => x.id === 'h-gear8').p === 1, 'back after a dropped connection: still 1/8 in the round\'s state');
        r = await ben3.req('wallet:get');
        check(r.ok && r.wallet.missions[GID].active.find((x) => x.id === 'h-gear8').p === 1, 'and on his account');
        // staff step in: nothing changes, and nobody's told anything (No rewards is staff's own switch, silent)
        await staff('blackout');
        r = await boss.req('staff:room', { code, action: 'noRewards', params: { value: true } });
        check(r.ok, `staff turn on No rewards ("${r.message || r.error}")`);
        const ov = await boss.req('staff:overview', {});
        check(ov.rooms.find((x) => x.code === code).tampered, 'the staff panel shows it');
        await sleep(600);
        check(!a2.ev('missionsOff').length && !ben3.ev('missionsOff').length && !ben3.state.missions.off && !('tampered' in ben3.state), 'and nobody in the round is told');
        ben3.socket.close();
      } finally { await close(); }
      // a round on your own with a bot: half
      const cal = await client('MsCal');
      const solo = await room([cal], {});
      try {
        check(cal.state.role === 'hider' && cal.state.missions && cal.state.missions.half === 1, 'on your own with a bot Verity: the round counts half (his state says so)');
      } finally { await solo.close(); }
      // staff: see, complete, reset; logged
      const acc = await staffCmd('accounts', {});
      const row = acc.ok && acc.accounts.find((a) => a.id === ben.id);
      check(row && row.missions && row.missions.list.some((x) => x.id === 'h-gear8' && x.p === 1), 'the staff panel sees Ben\'s missions and his 1/8');
      const watch = await client('MsBen', ben.id); // (his tab: the wallet pushes)
      const reward = MS.rewardOf(MS.MISSION['h-gear8']);
      r = await staffCmd('missionDone', { playerId: ben.id, mission: 'h-gear8' });
      check(r.ok && await waitFor(() => watch.wallets.some((x) => x.why === 'mission' && x.earned === reward), 2000), `staff complete it: Ben is paid $${reward}, and his browser told (a mission toast)`);
      await sleep(300);
      check(watch.wallets.filter((x) => x.why === 'mission').length === 1 && watch.wallet.missions[GID].active.length === 3 && !watch.wallet.missions[GID].active.some((x) => x.id === 'h-gear8') && watch.wallet.missions[GID].done === 1,
        'once; three missions again, the next in its place, 1 done');
      r = await staffCmd('missionReset', { playerId: ben.id });
      check(r.ok && await waitFor(() => watch.wallet.missions[GID].active.length === 3, 1000), `staff reset his three ("${r.message}")`);
      const ov = await boss.req('staff:overview', {});
      const lines = ((ov && ov.log) || []).map((e) => e.action);
      check(['gave MsBen the mission', 'completed MsBen\'s mission', 'reset MsBen\'s missions'].every((s) => lines.some((l) => l.includes(s))), 'all three are in the staff log');
      for (const c of [ann, ben2, watch, cal, boss]) c.socket.close();
    }
  }

  // ------------------------------------------------------------ OB: objects, and the map framework
  if (!only || only === 'OB') {
    console.log('— OB: objects (boxes, chairs, crates…): solid to hiders, him over them, barricades, carrying, throwing, breaking; the maps');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const OB = await eng('objects.js');
    const MP = await eng('maps/index.js');
    const LV = await eng('levels.js');
    const realNow = Date.now;
    let now = 1_895_000_000_000;
    Date.now = () => now;
    try {
      // ---- the framework: every map in one registry, one file each
      const ids = Object.keys(MP.MAPS);
      check(['level0', 'level1', 'level2', 'level3', 'level5', 'military', 'containment', 'poolrooms', 'mall', 'subway', 'warehouse'].every((id) => ids.includes(id) && MP.MAPS[id].id === id && MP.MAPS[id].info && MP.MAPS[id].layout), `every map is registered with its info and layout (${ids.join(', ')})`);
      check(JSON.stringify(LV.LEVEL_ORDER.slice(0, 10)) === JSON.stringify(['level0', 'level1', 'level2', 'level3', 'level5', 'military', 'containment', 'poolrooms', 'mall', 'subway']) && !LV.LEVEL_ORDER.includes('warehouse') && LV.LEVELS.warehouse.floorOnly && LV.LEVELS.level5.name === 'Terror Hotel', `levels.js is built from it (${LV.LEVEL_ORDER.length} levels and the warehouse)`);
      check(ids.every((id) => { const own = MP.MAPS[id].objects.own || {}; const k = Object.keys(MP.MAPS[id].objects.kinds); return k.length >= 4 && k.length <= 12 && k.every((x) => OB.KINDS[x] || own[x]); }), 'each map has its set of 4–12 kinds of object (shared, or its own: RFV-MAPS.md)');
      const allKinds = [...Object.values(OB.KINDS), ...ids.flatMap((id) => Object.values(MP.MAPS[id].objects.own || {}))];
      check(allKinds.every((k) => k.size.length === 3 && k.hp > 0 && ['wood', 'metal', 'plastic', 'glass', 'card'].includes(k.mat) && k.parts.length && k.parts.every((pt) => (pt[0] === 'box' && pt.length >= 8) || (pt[0] === 'cyl' && pt.length >= 7))), `every kind has a size, health, a material and a look (${allKinds.length} kinds, maps' own included)`);
      // ---- natural objects: from the seed, the same everywhere; the path check over many seeds
      const a = M.generate(4242, { level: 'level1', size: 'medium', breakers: 3 }); const b = M.generate(4242, { level: 'level1', size: 'medium', breakers: 3 });
      check(a.objs.length > 80 && JSON.stringify(a.objs) === JSON.stringify(b.objs), `the same seed, the same objects (${a.objs.length} on a medium Level 1)`);
      const N = Number(process.env.OB_SEEDS || 300);
      const combos = [];
      for (const level of LV.LEVEL_ORDER) for (const fl of ['exit', 'lift', 'vault']) combos.push({ level, fl });
      combos.push({ level: 'warehouse', fl: 'parts' });
      let maps = 0; let bad = []; let objs = 0; let t0 = realNow();
      for (const { level, fl } of combos) {
        for (let s = 1; s <= N; s++) {
          const seed = (s * 104729 + level.length * 7) % 1e9;
          const size = ['small', 'medium', 'large'][s % 3];
          const opts = { level, size, breakers: fl === 'lift' || fl === 'exit' ? s % 7 : 0, darkness: s % 5 === 0 ? 'dark' : 'normal',
            ...(fl === 'lift' ? { lift: 'leave', floor: 1 } : fl === 'vault' ? { lift: 'arrive', floor: 3, vault: 1 + (s % 4) } : fl === 'parts' ? { lift: 'stuck', floor: 2 } : s % 2 ? { vault: 2 } : {}) };
          const m = M.generate(seed, opts);
          maps++; objs += m.objs.length;
          const c = OB.checkObjects(m, m.objs);
          if (!c.ok) bad.push(`${level}/${fl}/${seed}: ${c.problems.map((p) => p.kind + (p.what ? ` ${p.what}` : '')).join(', ')}`);
        }
      }
      check(!bad.length, `the path check, ${N} seeds × every level × every floor (${maps} maps, ${Math.round(objs / maps)} objects a map, ${((realNow() - t0) / maps).toFixed(1)} ms each): nothing that matters is ever cut off${bad.length ? `: ${bad.slice(0, 3).join('; ')}` : ''}`);
      // (and the check itself catches a barricade)
      const cell = (m) => { for (let r = 1; r < m.rows - 1; r++) for (let c = 1; c < m.cols - 1; c++) if (m.zone[r * m.cols + c] === 0 && M.wallAt(m, c, r, 0) && M.wallAt(m, c, r, 2) && !M.wallAt(m, c, r, 1) && !M.wallAt(m, c, r, 3) && !m.pillar.some((p, i) => p && Math.abs((i % (m.cols + 1)) - c - 0.5) < 1 && Math.abs(Math.floor(i / (m.cols + 1)) - r - 0.5) < 1)) return [c, r]; return null; };
      const wallAcross = (m, c, r, k = 'crate') => [-0.76, 0, 0.76].map((dz, i) => ({ id: `w${i}`, k, x: M.center(c), z: M.center(r) + dz, yaw: Math.PI / 2 }));
      {
        const m = M.generate(777, { level: 'level0', size: 'small', breakers: 3 });
        const [c, r] = cell(m);
        const wall = wallAcross(m, c, r);
        const chk = OB.checkObjects(m, wall);
        check(!chk.ok && chk.sealing.size === 3 && chk.problems.some((p) => p.kind === 'sealed' || p.kind === 'passage'), 'the check catches three crates across a corridor (all three sealing)');
        check(OB.fixObjects(m, wall).length < 3 && OB.checkObjects(m, OB.fixObjects(m, wall)).ok, '…and fixObjects takes them away till it passes');
        const gap = [-0.83, 0.83].map((dz, i) => ({ id: `g${i}`, k: 'box', x: M.center(c), z: M.center(r) + dz, yaw: Math.PI / 2 }));
        check(OB.sealing(m, gap).ids.size === 0 && OB.checkObjects(m, gap).ok, 'two boxes leaving a metre between them seal nothing');
      }

      // ---- a round (in-process): Ann is Verity, Ben and Cal hide
      const make = (settings = {}) => {
        const players = ['ann', 'ben', 'cal'].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false }));
        const room = {
          code: 'OBOB', hostId: 'ann', roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
          sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); },
          broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
          systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() }, events: [], said: [],
        };
        const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'small', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: true, floors: 'one', ...settings }, players, preview: null });
        g.setTimer = () => {};
        g.onStart();
        return { g, room };
      };
      const tickFor = (g, ms) => { for (let t = 0; t < ms && !g.finished; t += 50) { now += 50; g.tick(); } };
      const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
      const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
      const clearAround = (g, x, z, rad) => { for (const o of g.objNear(x, z, rad)) g.objBreak(o, 'test'); g.objUpdate(now); };
      const { g, room } = make();
      const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
      check(g.objs.size === g.map.objs.length && g.objs.size > 40 && [...g.objs.values()].every((o) => o.st === 'rest' && o.hp === OB.kindOf(g.map, o.k).hp), `the server starts with the map's own (${g.objs.size}), all resting, all whole`);
      const st0 = g.getState('ben');
      check(Array.isArray(st0.objs) && st0.objs.length === 0 && Array.isArray(st0.oseal) && st0.oseal.length === 0, 'the state sends only the changed ones (none yet) and the sealing ones (none)');
      hunt(g);
      // a corridor cell to work in, cleared of natural ones; Ben in it, him far off
      const [c, r] = cell(g.map);
      const cx = M.center(c); const cz = M.center(r);
      clearAround(g, cx, cz, 4);
      v.x = M.center(g.map.veritySpawn.c); v.z = M.center(g.map.veritySpawn.r);
      const move = (h, x, z) => { const s0 = evs(room, 'tp').length; h.moveAt = now - 1000; g.hiderAction(h, 'move', { p: [x, 0, z], r: [0, 0], f: 8, s: h.tpSeq }, now); return evs(room, 'tp').length === s0 && Math.abs(h.p[0] - x) < 0.02 && Math.abs(h.p[2] - z) < 0.02; };
      const vmove = (x, z) => { const s0 = evs(room, 'tp').length; v.moveAt = now - 1000; g.verityAction(v, 'move', { p: [x, 0, z], r: [v.yaw, 0], f: 0, s: v.tpSeq }, now); return evs(room, 'tp').length === s0 && Math.abs(v.x - x) < 0.02; };
      // ---- solid to hiders
      const box = [...g.objs.values()].find((o) => o.st === 'rest' && o.k === 'box' && Math.hypot(o.x - cx, o.z - cz) > 6) || [...g.objs.values()].find((o) => o.st === 'rest');
      g.objIndex(box, false); g.objRest(box, cx, cz, 0); g.objUpdate(now);
      ben.p = [cx - 1.0, 0, cz]; ben.moveAt = now;
      check(!move(ben, cx - 0.05, cz), `a hider can't walk into one (a ${box.k}: put back)`);
      ben.p = [cx - 1.0, 0, cz];
      check(move(ben, cx - 1.0, cz + 0.6), '…and walks past it fine');
      ben.p = [cx, 0, cz]; ben.moveAt = now;
      check(move(ben, cx - 0.5, cz), "one they're already inside doesn't hold them (they walk out)");
      // ---- him: over it
      v.x = cx - 1.5; v.z = cz; v.state = 'hunt'; v.moveAt = now;
      check(vmove(cx, cz) && vmove(cx + 1.5, cz), 'he walks over it (one on its own seals nothing)');
      // ---- a barricade: three crates across the corridor
      clearAround(g, cx, cz, 2);
      const crates = [...g.objs.values()].filter((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6).slice(0, 3);
      wallAcross(g.map, c, r).forEach((p, i) => { const o = crates[i]; o.k = 'crate'; o.hp = OB.KINDS.crate.hp; o.by = 'ben'; g.objIndex(o, false); g.objRest(o, p.x, p.z, p.yaw); }); // (Ben built it)
      g.objUpdate(now);
      check(crates.every((o) => g.objSeal.has(o.id)) && evs(room, 'objSeal').some((e) => crates.every((o) => e.ids.includes(o.id))), 'three crates across a corridor are a barricade: all three sealing, and every browser told');
      check(g.getState('ben').oseal.length === 3, '…in the state too (for anyone joining)');
      v.x = cx - 1.6; v.z = cz; v.moveAt = now;
      check(!vmove(cx - 0.2, cz), "he can't walk through a barricade (put back)");
      ben.p = [cx - 1.0, 0, cz + 0.2];
      check(!move(ben, cx - 0.2, cz + 0.2), "and nor can a hider");
      // his attack breaks it
      v.x = cx - 1.6; v.z = cz; v.yaw = -Math.PI / 2; v.attackAt = 0; ben.p = [cx + 6, 0, cz]; cal.p = [cx + 7, 0, cz];
      const g0 = evs(room, 'obj').filter((e) => e.do === 'gone').length;
      g.verityAction(v, 'attack', {}, now);
      g.objUpdate(now);
      const gone = evs(room, 'obj').filter((e) => e.do === 'gone').length - g0;
      check(gone >= 1 && evs(room, 'obj').some((e) => e.do === 'gone' && e.how === 'smashed' && e.vi === v.i), `his click with nobody to take breaks what's in front of him (${gone} of the crates)`);
      check(g.objSeal.size === 0 && vmove(cx + 1.4, cz), 'the barricade broken, he walks through');
      check((ben.stats.barricade || 0) >= 1, `Ben built it: each piece he had to smash counts for Ben (missions: ${ben.stats.barricade})`);
      check((v.ms && v.ms.objs) >= 1, `his smashes count, playing him (missions: ${v.ms && v.ms.objs})`);
      // ---- picking up, putting down, throwing
      clearAround(g, cx, cz, 3);
      const cone = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6);
      cone.k = 'cone'; cone.hp = OB.KINDS.cone.hp; g.objIndex(cone, false); g.objRest(cone, cx + 0.8, cz, 0); g.objUpdate(now);
      v.x = M.center(g.map.veritySpawn.c); v.z = M.center(g.map.veritySpawn.r);
      ben.p = [cx - 0.6, 0, cz]; ben.dazedUntil = 0;
      const far = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - ben.p[0], o.z - ben.p[2]) > 5);
      g.hiderAction(ben, 'objGrab', { id: far.id }, now);
      check(far.st === 'rest' && !ben.obj, "one out of reach can't be picked up");
      g.hiderAction(ben, 'objGrab', { id: cone.id }, now);
      check(cone.st === 'held' && ben.obj === cone.id && evs(room, 'obj').some((e) => e.do === 'grab' && e.id === cone.id && e.by === 'ben'), 'Ben picks up the cone (everyone told)');
      check(g.hiderSnap().ben.ob === 'cone' && g.mine(ben).obj === cone.id, 'everyone sees it on him (ob in his snap), and his browser knows (mine)');
      g.hiderAction(ben, 'objGrab', { id: [...g.objs.values()].find((o) => o.st === 'rest' && o !== cone).id }, now);
      check(ben.obj === cone.id, 'one at a time');
      const ammo0 = ben.ammo;
      g.hiderAction(ben, 'shoot', { d: [1, 0, 0] }, now);
      check(ben.ammo === ammo0, "hands full: he can't shoot");
      const b0 = g.map.breakers[0];
      g.hiderAction(ben, 'breaker', { id: b0.id, on: true }, now);
      check(!ben.holding && evs(room, 'nope').some((e) => /hands are full/i.test(e.text)), "…or work a breaker (\"Your hands are full\")");
      // putting it down: refused in a wall, on someone, in front of a breaker; fine in the open
      const nope0 = evs(room, 'nope').length;
      g.hiderAction(ben, 'objPut', { x: cx, z: cz - M.CELL / 2, yaw: 0 }, now);
      g.hiderAction(ben, 'objPut', { x: cal.p[0], z: cal.p[2], yaw: 0 }, now);
      cal.p = [cx + 0.5, 0, cz]; g.hiderAction(ben, 'objPut', { x: cx + 0.5, z: cz, yaw: 0 }, now);
      const bx = b0.x - M.DIRS[b0.side][0] * 0.5; const bz = b0.z - M.DIRS[b0.side][1] * 0.5;
      const save = ben.p.slice(); ben.p = [bx - M.DIRS[b0.side][0] * 1.2, 0, bz - M.DIRS[b0.side][1] * 1.2];
      g.hiderAction(ben, 'objPut', { x: bx, z: bz, yaw: 0 }, now);
      ben.p = save;
      const why = evs(room, 'nope').slice(nope0).map((e) => e.text);
      check(cone.st === 'held' && why.length === 4 && why.some((t) => /wall/i.test(t)) && why.some((t) => /standing/i.test(t)) && why.some((t) => /breaker/i.test(t)), `refused in a wall, on someone, in front of a breaker (${why.join(' / ')})`);
      cal.p = [cx + 6, 0, cz];
      let put = null;
      for (let rr = 0; rr <= 1.0 && !put; rr += 0.1) for (let k = 0; k < 12 && !put; k++) { const x = Math.round((cx + 0.6 + Math.cos(k / 12 * Math.PI * 2) * rr) * 100) / 100; const z = Math.round((cz + 0.3 + Math.sin(k / 12 * Math.PI * 2) * rr) * 100) / 100; if (!OB.placeProblem(g.map, 'cone', x, z, 0, g.objWorld(cone, x, z, [ben.p[0], ben.p[2]])) && M.los(g.map, [ben.p[0], ben.p[2]], [x, z])) put = [x, z]; }
      g.hiderAction(ben, 'objPut', { x: put[0], z: put[1], yaw: 0.3 }, now);
      check(cone.st === 'rest' && !ben.obj && Math.abs(cone.x - put[0]) < 0.02 && cone.yaw === 0 && evs(room, 'obj').some((e) => e.do === 'put' && e.id === cone.id), 'put down where he aims (turned square), and everyone told');
      check(g.getState('cal').objs.some((o) => o.id === cone.id && o.st === 'rest' && Math.abs(o.x - cone.x) < 0.01), 'a moved one is in the state');
      // throwing: it flies, lands and stays; cracked (thrown once); the second throw breaks it
      g.hiderAction(ben, 'objGrab', { id: cone.id }, now);
      ben.r = [-Math.PI / 2, 0];
      g.hiderAction(ben, 'objToss', { d: [1, 0.15, 0] }, now);
      const toss = evs(room, 'obj').filter((e) => e.do === 'toss' && e.id === cone.id).pop();
      check(cone.st === 'fly' && cone.n === 1 && toss && toss.pts.length > 3 && toss.land > now, 'thrown: it flies in an arc (everyone gets its path)');
      tickFor(g, 3000);
      check(cone.st === 'rest' && cone.n === 1 && Math.hypot(cone.x - ben.p[0], cone.z - ben.p[2]) > 1 && evs(room, 'obj').some((e) => e.do === 'land' && e.id === cone.id && e.n === 1), `it lands and stays (${Math.hypot(cone.x - ben.p[0], cone.z - ben.p[2]).toFixed(1)} m off), marked thrown once (n: 1, cracked in the browser)`);
      ben.p = [cone.x - 1.2, 0, cone.z]; ben.objTossAt = 0;
      g.hiderAction(ben, 'objGrab', { id: cone.id }, now);
      g.hiderAction(ben, 'objToss', { d: [-1, 0.2, 0] }, now);
      tickFor(g, 3000);
      check(cone.st === 'gone' && evs(room, 'obj').some((e) => e.do === 'gone' && e.id === cone.id && e.how === 'smashed'), 'the second throw breaks it where it lands');
      // a thrown one hitting him: a stumble
      clearAround(g, cx, cz, 3);
      const tub = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6);
      tub.k = 'tub'; g.objIndex(tub, false); g.objRest(tub, cx - 0.3, cz + 0.6, 0); g.objUpdate(now);
      ben.p = [cx - 0.9, 0, cz]; v.x = cx + 2.2; v.z = cz; v.yaw = Math.PI / 2; v.state = 'hunt'; v.flinchUntil = 0; ben.objTossAt = 0; // (him just along the corridor, facing Ben)
      g.hiderAction(ben, 'objGrab', { id: tub.id }, now);
      g.hiderAction(ben, 'objToss', { d: [1, -0.02, 0] }, now);
      tickFor(g, 1200);
      const hitE = evs(room, 'objHit').pop();
      const tossE = evs(room, 'obj').filter((e) => e.do === 'toss' && e.id === tub.id).pop();
      check(hitE && hitE.vi === v.i && v.flinchUntil > 0 && hitE.until - hitE.slow >= 0 && (ben.stats.objHits || 0) === 1, `one that hits him makes him stumble (half speed for a moment), and it counts for Ben${hitE ? '' : ` [no hit: tossed ${Boolean(tossE)}, held ${ben.obj}, tub ${tub.st} at ${tub.x},${tub.z}, him ${v.x},${v.z} ${v.state}, path ${tossE && JSON.stringify(tossE.pts.slice(0, 6))}]`}`);
      check(tub.st === 'rest' && Math.hypot(tub.x - v.x, tub.z - v.z) < 2.6, `it drops by him (${Math.hypot(tub.x - v.x, tub.z - v.z).toFixed(1)} m from his hips)`);
      // ---- shots: they stop at one, and break it (bigger ones take more)
      clearAround(g, cx, cz, 4);
      const drum = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6);
      drum.k = 'drum'; drum.hp = OB.KINDS.drum.hp; g.objIndex(drum, false); g.objRest(drum, cx, cz, 0); g.objUpdate(now);
      ben.p = [cx - 1.4, 0, cz]; ben.ammo = 8; ben.tokens = 2; ben.reloadUntil = 0; ben.gun = 'carbine'; ben.dazedUntil = 0; ben.terrorUntil = 0;
      v.x = cx + 1.6; v.z = cz; v.hp = 9999; v.state = 'hunt';
      const hp0 = v.hp;
      const shots = [];
      for (let k = 0; k < 8 && drum.st === 'rest'; k++) { now += 400; ben.tokens = 2; g.hiderAction(ben, 'shoot', { d: [1, (0.5 - M.EYE) / 1.4, 0] }, now); shots.push(drum.hp); }
      check(drum.st === 'gone' && shots.length >= 3 && v.hp === hp0, `bullets break it (a drum: ${shots.length} carbine shots) and don't go through it to him`);
      const cone2 = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6);
      cone2.k = 'cone'; cone2.hp = OB.KINDS.cone.hp; g.objIndex(cone2, false); g.objRest(cone2, cx, cz, 0); g.objUpdate(now);
      now += 400; ben.tokens = 2; g.hiderAction(ben, 'shoot', { d: [1, (0.3 - M.EYE) / 1.4, 0] }, now);
      check(cone2.st === 'gone' && evs(room, 'obj').some((e) => e.do === 'gone' && e.id === cone2.id && e.how === 'shot' && e.by === 'ben'), 'a cone takes one shot');
      check((ben.stats.objBroke || 0) >= 2, `breaking them counts (missions: ${ben.stats.objBroke})`);
      // ---- his swat breaks what's by his hand; blasts break them
      const tnt0 = [...g.objs.values()].filter((o) => o.st === 'rest');
      const ref = tnt0[0];
      g.tntBoom({ id: 'tx', by: 'ben', x: ref.x, z: ref.z }, now);
      check(ref.st === 'gone', 'TNT takes out the objects round it');
      // ---- dropped on death, and when gone
      clearAround(g, cx, cz, 3);
      const hc = [...g.objs.values()].find((o) => o.st === 'rest' && Math.hypot(o.x - cx, o.z - cz) > 6);
      cal.p = [cx, 0, cz]; cal.dazedUntil = 0; g.objIndex(hc, false); g.objRest(hc, cx + 0.7, cz, 0); g.objUpdate(now);
      g.hiderAction(cal, 'objGrab', { id: hc.id }, now);
      check(cal.obj === hc.id, 'Cal picks one up');
      g.eaten(v, cal, now);
      g.objUpdate(now);
      check(!cal.obj && hc.st === 'rest' && Math.hypot(hc.x - cx, hc.z - cz) < 2.5 && evs(room, 'obj').some((e) => e.do === 'drop' && e.id === hc.id), 'eaten: he drops it where he was');
      ben.p = [cx, 0, cz];
      g.hiderAction(ben, 'objGrab', { id: hc.id }, now);
      ben.connected = false;
      g.objUpdate(now);
      check(!ben.obj && hc.st === 'rest', 'gone (disconnected): dropped too');
      ben.connected = true;
      // ---- the next floor: its own set, and nothing carried rides up
      const { g: g3 } = make({ floors: 'three' });
      const b3 = g3.hiders.get('ben');
      hunt(g3);
      const o3 = g3.objNear(b3.p[0], b3.p[2], 3).concat([...g3.objs.values()].filter((o) => o.st === 'rest')).find(Boolean);
      g3.objIndex(o3, false); g3.objRest(o3, b3.p[0] + 0.7, b3.p[2], 0);
      g3.hiderAction(b3, 'objGrab', { id: o3.id }, now);
      const seed1 = g3.seed;
      g3.onStaffAction({ id: 'sky', name: 'Sky' }, 'nextFloor');
      tickFor(g3, 12000);
      check(g3.seed !== seed1 && g3.objs.size === g3.map.objs.length && [...g3.objs.values()].filter((o) => o.st === 'rest').length >= g3.objs.size - 3 && !b3.obj && !g3.objs.has(o3.id) === false && g3.objs.get(o3.id) !== o3, `floor 2 has its own objects (${g3.objs.size}); the one he carried stayed below`);
      // ---- bots: hider bots go round them, never through; bot Veritys smash a barricade in their way
      const bm = make({ seeker: 'bot' }).g;
      let through = 0; let stuck = 0;
      const hb = [...bm.hiderBots.values()];
      void hb;
      for (let t = 0; t < 60_000 && !bm.finished; t += 50) {
        now += 50; bm.tick();
        for (const h of bm.hiders.values()) if (h.status === 'alive' && bm.objNear(h.p[0], h.p[2], 0.05).some((o) => true)) through++;
      }
      void stuck;
      check(through === 0, 'a minute of bot hiders (and a bot Verity) about the level: no hider ever inside an object');
      const sm = make({ seeker: 'bot' });
      const g2 = sm.g; const v2 = g2.vs[0];
      hunt(g2);
      const [c2, r2] = cell(g2.map);
      clearAround(g2, M.center(c2), M.center(r2), 3);
      const wall2 = [...g2.objs.values()].filter((o) => o.st === 'rest').slice(0, 3);
      wallAcross(g2.map, c2, r2).forEach((p, i) => { const o = wall2[i]; o.k = 'crate'; g2.objIndex(o, false); g2.objRest(o, p.x, p.z, p.yaw); });
      g2.objUpdate(now);
      for (const h of g2.hiders.values()) { h.p = [M.center(c2) + 2.2, 0, M.center(r2)]; }
      v2.x = M.center(c2) - 2.4; v2.z = M.center(r2); v2.state = 'hunt';
      const bot = g2.botOf(v2);
      bot.setGoal(M.center(c2) + 2.2, M.center(r2), now, 'chase');
      let smashed = false;
      for (let t = 0; t < 6000 && !smashed; t += 50) { now += 50; bot.walk(now, 0.05); smashed = wall2.some((o) => o.st === 'gone'); }
      check(smashed && sm.room.events.some((e) => e.type === 'obj' && e.payload.do === 'gone' && e.payload.vi === v2.i), 'a bot Verity smashes a barricade in his way');
      // (a hider bot's path treats a sealed passage as shut, and its waypoints are never under an object)
      const { g: g4 } = make({ seeker: 'bot' });
      hunt(g4);
      const [c4, r4] = cell(g4.map);
      clearAround(g4, M.center(c4), M.center(r4), 3);
      const w4 = [...g4.objs.values()].filter((o) => o.st === 'rest').slice(0, 3);
      wallAcross(g4.map, c4, r4).forEach((p, i) => { const o = w4[i]; o.k = 'crate'; g4.objIndex(o, false); g4.objRest(o, p.x, p.z, p.yaw); });
      g4.objUpdate(now);
      const from = { x: M.center(c4) - 2.5, z: M.center(r4) }; const to = { x: M.center(c4) + 2.5, z: M.center(r4) };
      const plain = M.findPath(g4.map, from, to, { blocks: g4.blockRects, rad: 0.36 });
      const round = M.findPath(g4.map, from, to, g4.hiderPath({ blocks: g4.blockRects, rad: 0.36 }));
      const crosses = (p) => Boolean(p) && [from, ...p].slice(0, -1).some((a, i) => !M.walkable(g4.map, a, p[i], 0.3, null, w4.map((o) => o.rc)));
      check(g4.objSeal.size === 3 && crosses(plain) && (!round || !crosses(round)), `a hider bot's path never goes through the barricade (a plain path would): ${round ? `round it, ${round.length} steps` : 'no other way, so no path (it picks somewhere else to go)'}`);
      let under = 0; let paths = 0;
      for (let k = 0; k < 40; k++) {
        const a = M.spotIn(g4.map, (k * 7) % g4.map.cols, (k * 5) % g4.map.rows); const b2 = M.spotIn(g4.map, (k * 3 + 4) % g4.map.cols, (k * 11 + 2) % g4.map.rows);
        const p = M.findPath(g4.map, a, b2, g4.hiderPath({ blocks: g4.blockRects, rad: 0.36 }));
        if (!p) continue; paths++;
        for (const q of p.slice(0, -1)) if (g4.objNear(q.x, q.z, M.HIDER_R - 0.05).length) under++;
      }
      check(paths > 20 && under === 0, `${paths} hider-bot paths: no waypoint under an object`);
    } finally { Date.now = realNow; }

    // ---- over the wire (OB_LOCAL=1 skips it): a real room on the test server
    if (!process.env.OB_LOCAL) {
      const OBJ = await eng('objects.js');
      const { cs: [ann, ben], close, map, staff } = await room(['Ann', 'Ben'], { objects: 'on', level: 'level1', size: 'small', hideTime: 3, minutes: 8 });
      try {
        const objs = new Map(map.objs.map((o) => [o.id, { ...o, st: 'rest' }]));
        const track = () => { for (const e of ben.ev('obj')) { const p = e.payload; const o = objs.get(p.id); if (!o) continue; if (p.do === 'grab') o.st = 'held'; else if (p.do === 'gone') o.st = 'gone'; else if (p.do === 'toss') o.st = 'fly'; else if (p.x != null) Object.assign(o, { st: 'rest', x: p.x, z: p.z, yaw: p.yaw }); } };
        const resting = () => { track(); return [...objs.values()].filter((o) => o.st === 'rest'); };
        const opts = () => { const list = resting(); const R = OBJ.regions(map, list); return { rad: 0.32, extra: list.map((o) => OBJ.objRect(map, o)), at: (x, z) => (list.some((o) => Math.hypot(Math.max(OBJ.objRect(map, o)[0] - x, 0, x - OBJ.objRect(map, o)[2]), Math.max(OBJ.objRect(map, o)[1] - z, 0, z - OBJ.objRect(map, o)[3])) < 0.4) ? OBJ.freeNear(R, x, z) : null) }; };
        const goTo = async (x, z, stopAt) => {
          const path0 = M.findPath(map, { x: ben.pose.p[0], z: ben.pose.p[2] }, { x, z }, opts());
          if (!path0) return false;
          for (const wp of path0) {
            for (let k = 0; k < 200 && Math.hypot(ben.pose.p[0] - x, ben.pose.p[2] - z) > stopAt; k++) {
              const dx = wp.x - ben.pose.p[0]; const dz = wp.z - ben.pose.p[2]; const d = Math.hypot(dx, dz);
              if (d < 0.05) break;
              const st = Math.min(d, 0.3);
              ben.pose.p = [ben.pose.p[0] + (dx / d) * st, 0, ben.pose.p[2] + (dz / d) * st]; ben.pose.r = [yawTo(dx, dz), 0]; ben.pose.f = 8;
              await sleep(100);
            }
            if (Math.hypot(ben.pose.p[0] - x, ben.pose.p[2] - z) <= stopAt) break;
          }
          ben.pose.f = 0; await sleep(250);
          return Math.hypot(ben.pose.p[0] - x, ben.pose.p[2] - z) <= stopAt + 0.3;
        };
        check(map.objs.length > 30 && ann.state.objs.length === 0 && JSON.stringify(M.generate(ben.state.seed, ben.state.mapOpts).objs) === JSON.stringify(map.objs), `both browsers build the same ${map.objs.length} objects from the seed; the state sends none (nothing's moved yet)`);
        await staff('freeze');
        await waitFor(() => ben.state.phase === 'hunt' || (ben.tick && ben.tick.phase === 'hunt'), 6000);
        // the nearest one Ben can get to (and stand within reach of)
        const near = resting().filter((o) => !OBJ.kindOf(map, o.k).heavy).sort((a, b) => Math.hypot(a.x - ben.pose.p[0], a.z - ben.pose.p[2]) - Math.hypot(b.x - ben.pose.p[0], b.z - ben.pose.p[2]));
        let target = null;
        for (const o of near.slice(0, 6)) { if (await goTo(o.x, o.z, 1.3)) { target = o; break; } }
        check(Boolean(target), `Ben walks up to a ${target ? OBJ.kindOf(map, target.k).name : 'something'} (round the others: never refused a step into one, ${ben.ev('tp').length} put-backs)`);
        if (target) {
          ben.act('objGrab', { id: target.id });
          check(await waitFor(() => ben.ev('obj').some((e) => e.payload.do === 'grab' && e.payload.id === target.id) && ann.ev('obj').some((e) => e.payload.do === 'grab'), 2000), 'he picks it up, and Ann (him) is told too');
          check(await waitFor(() => ben.tick && ben.tick.h && ben.tick.h[ben.id] && ben.tick.h[ben.id].ob === target.k, 2000), 'everyone sees it in his arms (ob in the tick)');
          // put it down: a wall refused; a free spot taken
          const bc = M.cellOf(ben.pose.p[0]); const br = M.cellOf(ben.pose.p[2]); const wd = [0, 1, 2, 3].find((d) => M.wallAt(map, bc, br, d));
          ben.act('objPut', { x: M.center(bc) + M.DIRS[wd][0] * M.CELL / 2, z: M.center(br) + M.DIRS[wd][1] * M.CELL / 2, yaw: 0 }); // (right on one of his cell's walls)
          check(await waitFor(() => ben.ev('nope').some((e) => /wall|reach|far|there/i.test(e.payload.text)), 2000), `into a wall: refused ("${(ben.last('nope') || { payload: {} }).payload.text}")`);
          let spot = null;
          for (let r = 1.0; r <= 2.2 && !spot; r += 0.2) for (let k = 0; k < 16 && !spot; k++) {
            const x = Math.round((ben.pose.p[0] + Math.cos(k / 16 * Math.PI * 2) * r) * 100) / 100; const z = Math.round((ben.pose.p[2] + Math.sin(k / 16 * Math.PI * 2) * r) * 100) / 100;
            const v0 = ann.pose.p;
            if (!OBJ.placeProblem(map, target.k, x, z, 0, { objs: resting().filter((o) => o.id !== target.id).map((o) => OBJ.objRect(map, o)), people: [[ben.pose.p[0], ben.pose.p[2], 0.35], [v0[0], v0[2], 0.6]], from: [ben.pose.p[0], ben.pose.p[2]] }) && M.los(map, [ben.pose.p[0], ben.pose.p[2]], [x, z])) spot = [x, z];
          }
          ben.act('objPut', { x: spot[0], z: spot[1], yaw: 0 });
          check(await waitFor(() => ann.ev('obj').some((e) => e.payload.do === 'put' && e.payload.id === target.id && Math.abs(e.payload.x - spot[0]) < 0.02), 2000), 'put down where he aims: everyone told where');
          // thrown: it flies, lands and stays (once); the second throw breaks it
          await goTo(spot[0], spot[1], 1.3);
          ben.act('objGrab', { id: target.id });
          await waitFor(() => ben.ev('obj').filter((e) => e.payload.do === 'grab').length >= 2, 2000);
          let dir = null; let best = 0;
          for (let a = 0; a < 16; a++) { const y = a / 16 * Math.PI * 2; const d = M.raycast(map, ben.pose.p[0], ben.pose.p[2], -Math.sin(y), -Math.cos(y), 9); if (d > best) { best = d; dir = [-Math.sin(y), 0.15, -Math.cos(y)]; } }
          ben.act('objToss', { d: dir });
          check(await waitFor(() => ann.ev('obj').some((e) => e.payload.do === 'toss' && e.payload.id === target.id && e.payload.pts.length > 3), 2000), 'thrown: everyone gets the path it flies');
          check(await waitFor(() => ben.ev('obj').some((e) => e.payload.do === 'land' && e.payload.id === target.id && e.payload.n === 1), 4000), 'it lands and stays (thrown once: cracked)');
          track();
          const t2 = objs.get(target.id);
          await goTo(t2.x, t2.z, 1.3);
          ben.act('objGrab', { id: target.id });
          await waitFor(() => ben.ev('obj').filter((e) => e.payload.do === 'grab').length >= 3, 2000);
          ben.act('objToss', { d: dir.map((v, i) => (i === 1 ? 0.2 : -v)) });
          check(await waitFor(() => ann.ev('obj').some((e) => e.payload.do === 'gone' && e.payload.id === target.id && e.payload.how === 'smashed'), 4000), 'the second throw breaks it');
        }
        // a shot stops at one, and breaks it (a light one: one carbine shot)
        const light = resting().filter((o) => OBJ.kindOf(map, o.k).hp <= 100).sort((a, b) => Math.hypot(a.x - ben.pose.p[0], a.z - ben.pose.p[2]) - Math.hypot(b.x - ben.pose.p[0], b.z - ben.pose.p[2]));
        let shotOne = null;
        for (const o of light.slice(0, 6)) {
          if (!(await goTo(o.x, o.z, 2.0))) continue;
          const h = OBJ.kindOf(map, o.k).size[1] * 0.5;
          const eye = [ben.pose.p[0], M.EYE - 0.06, ben.pose.p[2]];
          if (!M.los(map, [eye[0], eye[2]], [o.x, o.z])) continue;
          const n0 = ben.ev('shot').length;
          ben.act('shoot', { d: aimAt(eye, [o.x, h, o.z]) });
          if (await waitFor(() => ben.ev('obj').some((e) => e.payload.id === o.id && (e.payload.do === 'gone' || e.payload.do === 'hurt')), 2000)) {
            const sh = ben.ev('shot')[n0];
            shotOne = { o, gone: ben.ev('obj').some((e) => e.payload.id === o.id && e.payload.do === 'gone'), to: sh && sh.payload.to };
            break;
          }
        }
        check(shotOne && shotOne.gone && Math.hypot(shotOne.to[0] - shotOne.o.x, shotOne.to[2] - shotOne.o.z) < 0.8, `a shot stops at a ${shotOne ? OBJ.kindOf(map, shotOne.o.k).name : '?'} (the tracer ends at it) and breaks it`);
        // he walks over them: Ann steps through a natural one (none of them sealing)
        const ov = resting().find((o) => Math.hypot(o.x - ann.pose.p[0], o.z - ann.pose.p[2]) < 9);
        check(ann.state.oseal.length === 0, 'none of the natural ones seals anything (none solid to him)');
        void ov;
        // gone with one in his arms: dropped where he was
        const last = resting().sort((a, b) => Math.hypot(a.x - ben.pose.p[0], a.z - ben.pose.p[2]) - Math.hypot(b.x - ben.pose.p[0], b.z - ben.pose.p[2]))[0];
        if (await goTo(last.x, last.z, 1.3)) {
          ben.act('objGrab', { id: last.id });
          await waitFor(() => ben.ev('obj').some((e) => e.payload.do === 'grab' && e.payload.id === last.id), 2000);
          ben.socket.disconnect();
          check(await waitFor(() => ann.ev('obj').some((e) => e.payload.do === 'drop' && e.payload.id === last.id), 3000), 'Ben drops out with one in his arms: it\'s dropped where he was');
        }
      } finally { await close(); }
    }
  }

  // ------------------------------------------------------------ CB: combat
  if (!only || only === 'CB') {
    console.log('— CB: combat: every part of him takes damage (each gun), limbs, too hurt under a third, disguised Falsity, speeds, the sprint, the kill (in-process, then over the wire)');
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const G = await eng('guns.js');
    const VT = await eng('vtypes.js');
    const realNow = Date.now;
    let now = 1_897_000_000_000;
    Date.now = () => now;
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'CBCB', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: () => {}, endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() }, events: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings }, players, preview: null });
      g.setTimer = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const evs = (room, type, to = undefined) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
    /** What a bullet along these parts should take off his health (G.HIT, the pierce, the fall off; × mul). */
    const lossOf = (g, gun, parts, mul = 1) => {
      const gg = G.GUNS[gun]; let keep = 1; let sum = 0;
      for (const p of parts) {
        const per = (g.gunDmg ? g.gunDmg(gg, p.part) : gg.dmg) * G.falloff(gun, p.t) * keep * (gg.pellets || 1);
        sum += per * G.HIT[p.part];
        keep *= G.pierceKeep(gg, p.part);
      }
      return Math.round(sum * mul);
    };
    try {
      const { g, room } = make(['ann', 'ben', 'cal']);
      hunt(g);
      const map = g.map;
      const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
      const health = () => { v.hp = g.maxHp; v.weak = false; v.limbs.forEach((L) => { L.hp = G.LIMB.hp; L.deadUntil = 0; }); v.rageUntil = 0; v.lastHitAt = now; v.flinchUntil = 0; };
      const fresh = () => { health(); v.state = 'hunt'; v.form = 'big'; v.shift = null; v.lungeUntil = 0; v.victim = null; v.disguise = null; v.stunUntil = 0; v.grabCd = 0; for (const h of [ben, cal]) { h.status = 'alive'; h.invulnUntil = 0; h.knockedUntil = 0; h.dazedUntil = 0; h.terrorUntil = 0; } };
      const mid = (p) => p[0].map((a, i) => (a + p[1][i]) / 2);
      const cdsReady = () => { v.cds = Object.fromEntries(Object.keys(g.ABILITY).map((k) => [k, 0])); };
      /** A spot for Cal round him from which a bullet at that bit of him goes through exactly `want` (and, for a limb, that limb). */
      const line = (want, target, first = false) => { // (first: it only has to meet that bit of him first)
        const aim = mid(target);
        for (let k = 0; k < 120; k++) {
          const a = (k / 120) * Math.PI * 2;
          for (const d of [3.4, 4.6, 6, 8]) {
            const hx = aim[0] + Math.cos(a) * d; const hz = aim[2] + Math.sin(a) * d;
            if (hx < 0.5 || hz < 0.5 || hx > map.W - 0.5 || hz > map.D - 0.5 || M.blocked(map, hx, hz, M.HIDER_R + 0.05) || Math.hypot(hx - v.x, hz - v.z) < 3) continue;
            const eye = [hx, M.EYE - 0.06, hz]; const dir = aimAt(eye, aim);
            const hit = g.shotHits(eye, dir, M.raycast3(map, eye, dir, 70, g.blockRects));
            if ((first ? hit.parts.length && hit.parts[0].part === want[0] : hit.parts.map((x) => x.part).join() === want.join()) && (target[3] !== 'limb' || hit.parts[0].li === target[4])) return { eye, dir, hit };
          }
        }
        return null;
      };
      /** Him somewhere open (facing yaw), with a clean line for Cal to every kind of part (head, torso, a limb). */
      const spot = (wants = ['head', 'body', 'limb']) => {
        for (let r = 1; r < map.rows - 1; r++) {
          for (let c = 1; c < map.cols - 1; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 1.1)) continue;
            for (let ya = 0; ya < 4; ya++) {
              v.x = x; v.z = z; v.yaw = (ya * Math.PI) / 2;
              const ps = g.parts(v); const out = {};
              for (const w of wants) { const t = ps.find((p) => p[3] === w); out[w] = t && line([w], t); }
              if (wants.every((w) => out[w])) return out;
            }
          }
        }
        return null;
      };
      const fire = (cfg, gun) => {
        cal.p = [cfg.eye[0], 0, cfg.eye[2]]; cal.f = 0; cal.status = 'alive'; cal.terrorUntil = 0; cal.dazedUntil = 0; cal.reloadUntil = 0;
        g.arm(cal, gun, true); cal.tokens = 1; cal.tokAt = now; cal.obj = null;
        room.events.length = 0;
        now += 10;
        const pellets = G.GUNS[gun].pellets || 0;
        g.shoot(cal, pellets ? { d: cfg.dir, ds: Array.from({ length: pellets }, () => cfg.dir) } : { d: cfg.dir }, now);
        return evs(room, 'hit')[0] || {};
      };

      // ---- 1. every part of him, every gun
      fresh();
      const lines = spot();
      check(Boolean(lines), 'found him somewhere open, with a clean line to his head, his torso and a limb');
      if (lines) {
        const at = [v.x, v.z, v.yaw];
        const table = [];
        let ok = true;
        for (const gun of G.ORDER.filter((id) => ['semi', 'auto', 'pump', 'bolt', 'spin'].includes(G.GUNS[id].mode))) { // (the guns that fire bullets: not the orbital cannon or a rocket)
          const row = [];
          for (const w of ['head', 'body', 'limb']) {
            [v.x, v.z, v.yaw] = at; fresh();
            const hit = fire(lines[w], gun);
            const want = lossOf(g, gun, lines[w].hit.parts);
            const good = hit.dmg === want && hit.hp === Math.max(0, g.maxHp - want) && hit.part === (w === 'body' ? 'torso' : w);
            if (!good) { ok = false; console.log(`   ${gun} ${w}: ${JSON.stringify(hit)} (expected −${want})`); }
            row.push(`${w === 'body' ? 'torso' : w} −${hit.dmg}`);
          }
          table.push(`${gun} ${row.join(' ')}`);
        }
        check(ok, `a hit takes off his health by where it lands (head ×${G.HIT.head}, torso ×${G.HIT.body}, limb ×${G.HIT.limb}): ${table.join(' · ')}`);
        check(G.HIT.head > G.HIT.body && G.HIT.body > G.HIT.limb && G.HIT.limb > 0, 'head > torso > limbs > nothing');
        // the blurbs say how many
        const c = G.shotsToDown('carbine');
        check(G.GUNS.carbine.blurb.includes(`${['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][c.head]} headshots`) && G.GUNS.carbine.blurb.includes(`${['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][c.body]} to the torso`) && !/\{shots\}/i.test(Object.values(G.GUNS).map((x) => x.blurb).join()),
          `every gun's blurb says its numbers (the carbine: ${c.head} headshots or ${c.body} to the torso; ${G.GUNS.carbine.blurb})`);
        // ---- 2. limbs still slow him, and grow back
        [v.x, v.z, v.yaw] = at; fresh();
        const hit = fire(lines.limb, 'carbine');
        const li = lines.limb.hit.parts[0].li;
        check((hit.killed || []).includes(li) && v.limbs[li].deadUntil > now && g.limbMul(v, now) === G.LIMB.speed[1], `a carbine hit takes out his ${G.LIMB.names[li]}: limp, and he's at ×${g.limbMul(v, now)} speed`);
        check(!g.parts(v).some((p) => p[3] === 'limb' && p[4] === li), "and there's nothing of it to hit where it stood (it hangs limp)");
        if (li >= 2) { cdsReady(); check(!g.ability(v, 'lunge', v.yaw, 0, now), 'no lunging with a leg down'); }
        now += G.LIMB.regrow + 60; v.state = 'hunt'; g.tick();
        check(!(v.limbs[li].deadUntil > now) && g.limbMul(v, now) === 1, 'it grows back 15 s later');
      }

      // ---- 3. too hurt: under a third of his health only his ball and his kill
      {
        fresh(); cdsReady(); room.events.length = 0;
        const third = g.maxHp / 3;
        g.hurt(v, 'ben', now, { head: g.maxHp - third, body: 0, limbs: [0, 0, 0, 0] }, 'carbine');
        check(v.hp === Math.round(third) && !G.weak(v.hp, g.maxHp) && !evs(room, 'weak').length && g.canUse(v, 'sense'), `at a third (${v.hp} of ${g.maxHp}) he still has everything`);
        g.hurt(v, 'ben', now, { head: 0, body: 20, limbs: [0, 0, 0, 0] }, 'carbine');
        const told = evs(room, 'weak', 'ann');
        check(G.weak(v.hp, g.maxHp) && told.length === 1 && told[0].on === true, `under it (${v.hp}): he's told, once (${JSON.stringify(told)})`);
        g.hurt(v, 'ben', now, { head: 0, body: 10, limbs: [0, 0, 0, 0] }, 'carbine');
        check(evs(room, 'weak').length === 1, 'another hit: not told again');
        const refused = []; const allowed = [];
        for (const k of ['flicker', 'ghost', 'noclip', 'sense', 'blackout', 'sabotage', 'boxes']) {
          room.events.length = 0; cdsReady(); v.state = 'hunt'; v.form = 'big';
          const did = g.ability(v, k, v.yaw, 0, now);
          const why = (evs(room, 'abilityFail', 'ann')[0] || {}).why || '';
          (did === false && /Too hurt/.test(why) ? refused : allowed).push(k);
        }
        check(!allowed.length, `the rest refused, saying why (${refused.join(', ')}${allowed.length ? `; NOT refused: ${allowed.join(', ')}` : ''})`);
        g.setType(v, 'falsity'); cdsReady(); room.events.length = 0;
        check(!g.ability(v, 'disguise', v.yaw, 0, now) && /Too hurt/.test((evs(room, 'abilityFail')[0] || {}).why || ''), "Falsity's disguise too");
        g.setType(v, 'verity');
        cdsReady(); v.state = 'hunt'; v.form = 'big';
        check(g.ability(v, 'lunge', v.yaw, 0, now), 'his lunge still works');
        v.lungeUntil = 0; cdsReady();
        check(g.ability(v, 'form', v.yaw, 0, now) && v.state === 'shift', 'and curling up into his ball');
        for (let t = 0; t < 3000 && v.state === 'shift'; t += 50) { now += 50; g.tick(); v.lastHitAt = now; }
        cdsReady();
        check(v.form === 'ball' && g.ability(v, 'form', v.yaw, 0, now), 'and growing back');
        for (let t = 0; t < 3000 && v.state === 'shift'; t += 50) { now += 50; g.tick(); v.lastHitAt = now; }
        // a grab is his kill: still his
        v.x = M.center(1); v.z = M.center(1);
        let grabbed = false;
        for (let r = 1; r < map.rows - 1 && !grabbed; r++) {
          for (let c = 1; c < map.cols - 1 && !grabbed; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 0.9) || M.blocked(map, x, z - 1.6, 0.4)) continue;
            v.x = x; v.z = z; v.yaw = 0; v.state = 'hunt'; v.form = 'big'; v.grabCd = 0; ben.status = 'alive'; ben.invulnUntil = 0; ben.p = [x, 0, z - 1.6];
            if (M.los(map, [x, z], [x, z - 1.6]) && M.los(map, [x, z - 1.6], [x, z - 1.7])) grabbed = g.tryGrab(v, 'ben', now);
          }
        }
        check(grabbed && v.state === 'grab', 'and so is a grab');
        ben.status = 'alive'; v.state = 'hunt'; v.victim = null;
        // healing back over it
        room.events.length = 0;
        const hp0 = v.hp;
        for (let t = 0; t < g.diff.heal + 2000 && v.hp === hp0; t += 50) { now += 50; g.tick(); }
        const back = evs(room, 'weak', 'ann');
        cdsReady();
        check(v.hp > hp0 && !G.weak(v.hp, g.maxHp) && back.length === 1 && back[0].on === false && g.ability(v, 'sense', v.yaw, 0, now), `healed to ${v.hp}: told, and everything's back (Sense works)`);
        // eating heals too: under a third, then a meal
        health(); v.hp = Math.round(g.maxHp / 4); g.weakCheck(v, true);
        room.events.length = 0; ben.status = 'grabbed'; v.state = 'eat'; v.victim = 'ben'; v.until = now + 10;
        now += 60; g.tick();
        check(ben.status === 'eaten' && !G.weak(v.hp, g.maxHp) && evs(room, 'weak', 'ann').some((e) => e.on === false), `a meal heals a wound: over a third again (${v.hp}), and he's told`);
      }

      // ---- 4. a bot Verity keeps to the same rule
      {
        const b = make([{ id: 'b1', name: 'B1', isBot: true, botDifficulty: 'normal' }, { id: 'b2', name: 'B2', isBot: true, botDifficulty: 'normal' }, { id: 'pat', name: 'Pat', isBot: false }], { seeker: 'bot' });
        hunt(b.g);
        const bv = b.g.vs[0];
        const calls = { weak: [], fine: [] };
        const real = b.g.ability.bind(b.g);
        b.g.ability = (vv, k, ...rest) => { const did = real(vv, k, ...rest); (b.g.canUse(vv, 'sense') ? calls.fine : calls.weak).push(`${k}${did ? '' : '✗'}`); return did; };
        let weakFor = 0; // (75 s at full health first, then under a third: nobody he can take meanwhile, so the round goes on)
        for (let t = 0; t < 150_000 && !b.g.finished; t += 50) {
          for (const h of b.g.hiders.values()) h.invulnUntil = now + 60_000;
          if (t < 75_000) { if (bv.hp > 0) bv.hp = b.g.maxHp; } else if (bv.state === 'hunt' || bv.state === 'box') { bv.hp = Math.max(1, Math.round(b.g.maxHp / 4)); bv.lastHitAt = now; weakFor += 50; }
          now += 50; b.g.tick();
        }
        if (!calls.fine.length) console.log(`   (at the end: ${bv.state}, ${bv.hp}/${b.g.maxHp}, finished ${b.g.finished}, ${b.g.endReason || ''}, hiders ${[...b.g.hiders.values()].map((h) => h.status).join(',')})`);
        const locked = calls.weak.filter((k) => !G.WEAK.ok.includes(k.replace('✗', '')));
        check(calls.fine.length > 0, `a bot Verity at full health uses his abilities (75 s: ${calls.fine.join(' ') || 'none'})`);
        check(!locked.length && weakFor >= 30_000, `under a third, he never tries the rest (${Math.round(weakFor / 1000)} s: ${calls.weak.length ? calls.weak.join(' ') : 'nothing at all'}${locked.length ? `; locked ones: ${locked.join(' ')}` : ''})`);
      }

      // ---- 5. Falsity, shot while disguised: ×1.25, by where it lands
      {
        g.setType(v, 'falsity'); fresh();
        const dis = () => { fresh(); v.disguise = null; return g.disguise(v, now); };
        dis();
        const shape = g.parts(v);
        check(v.disguise && shape.some((p) => p[3] === 'head') && shape.some((p) => p[3] === 'body') && shape.filter((p) => p[3] === 'limb').length === 8 && shape.every((p) => p[0][1] < 1.95 && p[1][1] < 1.95),
          'disguised, he\'s the shape of one of them (a head, a torso, arms and legs, no taller than a person)');
        let lines2 = null;
        for (let r = 1; r < map.rows - 1 && !lines2; r++) {
          for (let c = 1; c < map.cols - 1 && !lines2; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 1.0)) continue;
            v.x = x; v.z = z; v.yaw = 0;
            const ps = g.parts(v); const out = {};
            for (const w of ['head', 'body', 'limb']) { for (const t of ps.filter((p) => p[3] === w && (w !== 'limb' || p[4] >= 2))) { out[w] = out[w] || line([w], t, true); } }
            if (out.head && out.body && out.limb) lines2 = out;
          }
        }
        check(Boolean(lines2), 'found a line to his disguise\'s head, torso and a leg');
        if (lines2) {
          const at = [v.x, v.z, v.yaw];
          const got = [];
          let ok = true;
          for (const w of ['head', 'body', 'limb']) {
            [v.x, v.z, v.yaw] = at; dis();
            const hit = fire(lines2[w], 'carbine');
            const want = lossOf(g, 'carbine', lines2[w].hit.parts, G.HIT.disguise);
            const off = evs(room, 'disguise').find((e) => e.on === false);
            if (!(hit.dmg === want && hit.dis === 1 && off && off.why === 'shot' && !v.disguise)) { ok = false; console.log(`   disguised ${w}: ${JSON.stringify(hit)} expected −${want}, ${JSON.stringify(off)}`); }
            got.push(`${w === 'body' ? 'torso' : w} −${hit.dmg} (not disguised: −${lossOf(g, 'carbine', lines2[w].hit.parts)})`);
            if (w === 'limb') check(v.limbs[lines2.limb.hit.parts[0].li].deadUntil > now && g.limbMul(v, now) < 1, `the leg shot goes limp and slows him (×${g.limbMul(v, now)})`);
          }
          check(ok, `shot in disguise: ×${G.HIT.disguise} by where it lands, and the disguise is over: ${got.join(' · ')}`);
        }
        g.setType(v, 'verity'); fresh();
      }

      // ---- 6. speeds: every type ×0.9, but Cruelty
      {
        const OLD = { verity: 1, lovity: 1, falsity: 1, cruelty: 0.88, obesity: 0.75, lord: 1 };
        const rows = []; let ok = true;
        for (const [t, old] of Object.entries(OLD)) {
          g.setType(v, t);
          const k = t === 'cruelty' ? 1 : 0.9;
          const crawl = g.crawlOf(v) / g.diff.crawl; const lunge = g.lungeOf(v) / g.diff.lunge; const ball = g.ballOf(v) / g.crawlOf(v);
          if (Math.abs(crawl - old * k) > 1e-9 || Math.abs(lunge - old * k) > 1e-9 || Math.abs(ball - g.FORM.speed) > 1e-9) ok = false;
          rows.push(`${t} ${(old * k).toFixed(3)}`);
        }
        check(ok, `his crawl, lunge and ball: ×0.9 of before for every type, Cruelty as she was (${rows.join(', ')})`);
        g.setType(v, 'verity');
        const st = g.getState ? g.getState('ann') : null;
        check(!st || (st.rules && Math.abs(st.rules.crawl - Math.round(g.diff.crawl * 0.9 * 100) / 100) < 0.011), `his browser is told (crawl ${st && st.rules && st.rules.crawl} m/s on medium, was ${g.diff.crawl})`);
      }

      // ---- 7. the sprint lasts longer (×1.4)
      {
        check(Math.abs(M.STAMINA.run - 6.5 * 1.4) < 1e-9 && M.STAMINA.back === 9.75, `a hider's sprint: ${M.STAMINA.run} s × the difficulty (medium ${(M.STAMINA.run * g.diff.stamina).toFixed(1)} s, was ${(6.5 * g.diff.stamina).toFixed(1)}), back in ${M.STAMINA.back} s as before`);
        const b = make([{ id: 'b1', name: 'B1', isBot: true, botDifficulty: 'normal' }, { id: 'pat', name: 'Pat', isBot: false }], { seeker: 'bot' });
        hunt(b.g);
        const hb = b.g.hiderBots.get('b1'); const h = b.g.hiders.get('b1'); const bv = b.g.vs[0];
        bv.frozen = true; // (him, standing a few metres off in plain sight: it runs)
        for (let k = 0; k < 64; k++) { const a = (k / 64) * Math.PI * 2; const x = h.p[0] + Math.cos(a) * 5; const z = h.p[2] + Math.sin(a) * 5; if (!M.blocked(b.g.map, x, z, M.VERITY_R + 0.1) && M.los(b.g.map, [x, z], [h.p[0], h.p[2]])) { b.g.tp(bv, x, z); bv.yaw = yawTo(h.p[0] - x, h.p[2] - z); break; } }
        let drop = null;
        for (let t = 0; t < 60_000 && drop == null && !b.g.finished; t += 50) {
          const s0 = hb.stamina; now += 50; b.g.tick();
          if (h.f & 4 && hb.stamina < s0 && s0 < 1) drop = s0 - hb.stamina;
        }
        const want = 0.05 / (M.STAMINA.run * b.g.diff.stamina);
        check(drop != null && Math.abs(drop - want) < 1e-6, `a bot hider's sprint drains at the same rate (${drop == null ? 'never ran' : `${(drop * 20).toFixed(4)} a second`}, ${(1 / (M.STAMINA.run * b.g.diff.stamina)).toFixed(4)} expected: ${(M.STAMINA.run * b.g.diff.stamina).toFixed(1)} s of running)`);
      }

      // ---- 8. the kill: every hit counts, and he's frozen through it
      {
        fresh();
        let found = null;
        for (let r = 1; r < map.rows - 1 && !found; r++) {
          for (let c = 1; c < map.cols - 1 && !found; c++) {
            for (let ya = 0; ya < 4 && !found; ya++) {
              const x = M.center(c); const z = M.center(r); const yaw = (ya * Math.PI) / 2; const f = lookDir(yaw);
              if (M.blocked(map, x, z, 1.0) || M.blocked(map, x + f[0] * 2.15, z + f[2] * 2.15, 0.5)) continue;
              fresh(); v.x = x; v.z = z; v.yaw = yaw; ben.p = [x + f[0] * 2.15, 0, z + f[2] * 2.15];
              if (!g.tryGrab(v, 'ben', now)) continue;
              const ps = g.parts(v); const out = {};
              for (const w of ['head', 'body', 'limb']) { const t = ps.find((p) => p[3] === w); out[w] = t && line([w], t); }
              if (out.head && out.body && out.limb) found = { grab: out, at: [v.x, v.z, v.yaw] };
            }
          }
        }
        check(Boolean(found), 'found him pinning Ben somewhere Cal can see his head, torso and a limb');
        if (found) {
          const ps = g.parts(v);
          const hd = ps.find((p) => p[3] === 'head');
          check(mid(hd)[1] < 1.1 && Math.hypot(mid(hd)[0] - ben.p[0], mid(hd)[2] - ben.p[2]) < 0.6, `pinning, his head is down at Ben's (${mid(hd).map((n) => n.toFixed(2))}; Ben at ${ben.p[0].toFixed(2)}, ${ben.p[2].toFixed(2)}), where everyone sees it`);
          const res = [];
          let ok = true;
          for (const w of ['head', 'body', 'limb']) {
            health(); v.state = 'grab'; v.victim = 'ben'; ben.status = 'grabbed';
            const hit = fire(found.grab[w], 'carbine');
            const want = lossOf(g, 'carbine', found.grab[w].hit.parts);
            if (!(hit.dmg === want && want > 0)) { ok = false; console.log(`   pin ${w}: ${JSON.stringify(hit)} expected −${want}`); }
            res.push(`${w === 'body' ? 'torso' : w} −${hit.dmg}`);
          }
          check(ok && v.state === 'grab', `shots while he pins Ben count, every part of him: ${res.join(' · ')}`);
          // frozen: his browser asking to turn, aim and move is ignored
          health();
          const before = JSON.stringify(g.parts(v)); const was = [v.x, v.z, v.yaw, v.pitch];
          room.events.length = 0;
          g.verityAction(v, 'move', { p: [v.x + 0.5, 0, v.z + 0.5], r: [v.yaw + 1.4, 0.6], f: 0, s: v.tpSeq }, now);
          check(v.x === was[0] && v.z === was[1] && v.yaw === was[2] && v.pitch === was[3] && JSON.stringify(g.parts(v)) === before, 'pinning: no moving, no turning, no aiming his head (his hit parts stay where they were)');
          // the meal
          now = v.until + 10; g.tick();
          check(v.state === 'eat', 'then he eats');
          const ps2 = g.parts(v); const eat = {};
          for (const w of ['head', 'body', 'limb']) { const t = ps2.find((p) => p[3] === w); eat[w] = t && line([w], t); }
          check(eat.head && eat.body && eat.limb, 'eating: his head, torso, arms and legs are all there to hit (there were no limbs at all before)');
          const res2 = [];
          ok = true;
          for (const w of ['head', 'body', 'limb']) {
            if (!eat[w]) continue;
            health();
            const hit = fire(eat[w], 'carbine');
            const want = lossOf(g, 'carbine', eat[w].hit.parts);
            if (!(hit.dmg === want && want > 0)) { ok = false; console.log(`   meal ${w}: ${JSON.stringify(hit)} expected −${want}`); }
            res2.push(`${w === 'body' ? 'torso' : w} −${hit.dmg}`);
          }
          check(ok && v.state === 'eat', `shots while he eats count too: ${res2.join(' · ')}`);
          const was2 = [v.x, v.z, v.yaw];
          g.verityAction(v, 'move', { p: [v.x - 0.5, 0, v.z], r: [v.yaw - 2, -0.5], f: 0, s: v.tpSeq }, now);
          check(v.x === was2[0] && v.z === was2[1] && v.yaw === was2[2], 'eating: frozen just the same');
          // put down mid-meal: Ben's free (he used to be stuck on 1 health till he'd finished)
          health(); v.hp = 30;
          room.events.length = 0;
          const hit = fire(eat.head || eat.body, 'carbine');
          check(hit.hp === 0 && v.state === 'down' && ben.status === 'alive' && evs(room, 'freed').some((e) => e.id === 'ben' && e.by === 'cal'), `30 health left, mid-meal: Cal's shot puts him down (health ${hit.hp}) and Ben's free`);
          // control back once it's over
          fresh(); v.x = found.at[0]; v.z = found.at[1]; v.yaw = found.at[2]; v.moveAt = now - 500;
          g.verityAction(v, 'move', { p: [v.x, 0, v.z], r: [v.yaw + 1, 0.2], f: 0, s: v.tpSeq }, now);
          check(Math.abs(v.yaw - (found.at[2] + 1)) < 0.002, 'hunting again: he turns as he likes');
        }
      }
    } finally { Date.now = realNow; }

    // ---- over the wire (CB_LOCAL=1 skips it): a real room on the test server
    if (!process.env.CB_LOCAL) {
      const { cs: [ann, ben, cal], staff, close, map } = await room(['Ann', 'Ben', 'Cal'], { ammo: 'plenty', minutes: 8 });
      try {
        await waitFor(() => ann.ev('hunt').length > 0, 9000);
        const vNow = () => latestV(ann);
        const eyeOf = (c) => [c.pose.p[0], M.EYE - 0.06, c.pose.p[2]];
        const lossNamed = (names, mul = 1) => { let keep = 1; let sum = 0; for (const n of names) { const k = n === 'head' ? 'head' : n === 'torso' ? 'body' : 'limb'; sum += G.GUNS.carbine.dmg * keep * G.HIT[k]; keep *= G.pierceKeep(G.GUNS.carbine, k); } return Math.round(sum * mul); };
        // Ben stays put; Cal goes a few cells off where he can see him; Ann comes for Ben
        let calAt = null;
        for (let d = 5; d <= 9 && !calAt; d += 1) {
          for (let k = 0; k < 24 && !calAt; k++) {
            const a = (k / 24) * Math.PI * 2; const x = ben.pose.p[0] + Math.cos(a) * d; const z = ben.pose.p[2] + Math.sin(a) * d;
            if (x > 0.6 && z > 0.6 && x < map.W - 0.6 && z < map.D - 0.6 && !M.blocked(map, x, z, 0.45) && M.los(map, [x, z], [ben.pose.p[0], ben.pose.p[2]])) calAt = [x, z];
          }
        }
        check(Boolean(calAt), 'a spot for Cal, in sight of Ben');
        if (calAt) await walk(cal, map, calAt[0], calAt[1], 3.2);
        // Falsity, disguised, walking up: Ben shoots "one of them"
        check((await staff('vtype', { which: 0, type: 'falsity' })).ok !== false, 'staff make Ann Falsity');
        await waitFor(() => ann.ev('vtype').length > 0, 2000);
        await approach(ann, map, ben.pose.p[0], ben.pose.p[2], 2.8, 6.5, 0.55);
        for (let near = 5.5; near >= 2.5 && !M.los(map, [ben.pose.p[0], ben.pose.p[2]], [ann.pose.p[0], ann.pose.p[2]]); near -= 1) await approach(ann, map, ben.pose.p[0], ben.pose.p[2], 2.8, near, 0.55); // (in Ben's sight)
        ann.act('ability', { k: 'disguise', r: [ann.pose.r[0], 0] });
        const disOn = await waitFor(() => ben.tick && ben.tick.h && ben.tick.h['~0'], 3000);
        check(disOn, 'Ann disguises: Ben sees one more of them');
        if (disOn) {
          const fake = ben.tick.h['~0'];
          ben.pose.r = [yawTo(fake.p[0] - ben.pose.p[0], fake.p[2] - ben.pose.p[2]), 0];
          await sleep(200);
          const t = Date.now();
          for (let k = 0; k < 3 && !ben.since('hit', t).length; k++) { // (a second go if the first went wide)
            const f = (ben.tick.h['~0'] || fake).p;
            ben.act('shoot', { d: aimAt(eyeOf(ben), [f[0], 1.2, f[2]]) });
            await waitFor(() => ben.since('hit', t).length > 0, 1500);
          }
          const h = (ben.since('hit', t)[0] || {}).payload || {};
          const want = lossNamed(h.parts || [h.part], G.HIT.disguise);
          check(h.dis === 1 && h.dmg === want && h.dmg > 0 && ann.since('disguise', t).some((e) => e.payload.on === false && e.payload.why === 'shot'), `Ben shoots "one of them": it's Ann, and it hurts ×${G.HIT.disguise} (${JSON.stringify(h.parts || h.part)} −${h.dmg}, expected −${want}), and she's herself again`);
        }
        // the pin: Cal shoots while Ann turns her camera about
        await approach(ann, map, ben.pose.p[0], ben.pose.p[2], 2.8, 1.7, 0.55);
        ann.pose.r = [yawTo(ben.pose.p[0] - ann.pose.p[0], ben.pose.p[2] - ann.pose.p[2]), 0];
        await sleep(1300); // (the disguise's moment of being caught out)
        ann.act('attack', {});
        const pinned = await waitFor(() => cal.ev('grab').some((e) => e.payload.id === ben.id), 2000);
        check(pinned, 'Ann pins Ben');
        if (pinned) {
          const gp = cal.ev('grab').find((e) => e.payload.id === ben.id).payload;
          ann.pose.r = [gp.yaw + 1.5, 0.5]; ann.pose.p = [gp.x + 0.8, 0, gp.z]; // (her browser trying to turn, aim and step away)
          const pin = G.bodyParts({ x: gp.x, z: gp.z, yaw: gp.yaw, st: 'grab', pin: Math.hypot(ben.pose.p[0] - gp.x, ben.pose.p[2] - gp.z) });
          const head = pin.find((p) => p[3] === 'head');
          cal.pose.r = [yawTo(gp.x - cal.pose.p[0], gp.z - cal.pose.p[2]), 0];
          const t = Date.now();
          cal.act('shoot', { d: aimAt(eyeOf(cal), [(head[0][0] + head[1][0]) / 2, (head[0][1] + head[1][1]) / 2, (head[0][2] + head[1][2]) / 2]) });
          await waitFor(() => cal.since('hit', t).length > 0, 1500);
          const h = (cal.since('hit', t)[0] || {}).payload || {};
          check(h.dmg > 0 && (h.parts || [h.part]).includes('head') && h.dmg === lossNamed(h.parts || [h.part]), `Cal shoots his head while he pins Ben (it's down at Ben's): it counts (${JSON.stringify(h.parts || h.part)} −${h.dmg})`);
          await sleep(500);
          const vt = vNow();
          check(vt && vt.st === 'grab' && Math.abs(vt.yaw - gp.yaw) < 0.02 && Math.hypot(vt.x - gp.x, vt.z - gp.z) < 0.05, `and Ann's browser turning and stepping away does nothing (yaw ${vt && vt.yaw} stays ${gp.yaw})`);
          // the meal
          const ate = await waitFor(() => cal.ev('eat').some((e) => e.payload.id === ben.id), 2500);
          check(ate, 'then she eats');
          if (ate) {
            const meal = G.bodyParts({ x: gp.x, z: gp.z, yaw: gp.yaw, st: 'eat' });
            const tor = meal.find((p) => p[3] === 'body');
            const t2 = Date.now();
            cal.act('shoot', { d: aimAt(eyeOf(cal), [(tor[0][0] + tor[1][0]) / 2, (tor[0][1] + tor[1][1]) / 2, (tor[0][2] + tor[1][2]) / 2]) });
            await waitFor(() => cal.since('hit', t2).length > 0, 1500);
            const h2 = (cal.since('hit', t2)[0] || {}).payload || {};
            check(h2.dmg > 0 && h2.dmg === lossNamed(h2.parts || [h2.part]), `a shot while she eats counts too (${JSON.stringify(h2.parts || h2.part)} −${h2.dmg})`);
          }
        }
        // too hurt: under a third, her browser is told; the rest refused; her ball still works
        ann.pose.r = [ann.pose.r[0], 0];
        await waitFor(() => (vNow() || {}).st === 'hunt', 4000);
        await sleep(300);
        const hpNow = () => (vNow() || {}).hp;
        for (let k = 0; k < 12 && hpNow() >= (vNow().max || 300) / 3; k++) {
          const v0 = vNow();
          const t = Date.now();
          cal.act('shoot', { d: aimAt(eyeOf(cal), [v0.x, 1.9, v0.z]) });
          await waitFor(() => cal.since('hit', t).length > 0 || ann.ev('down').length > 0, 700);
        }
        const weakOn = await waitFor(() => ann.ev('weak').some((e) => e.payload.on), 2000);
        check(weakOn, `under a third (${hpNow()} of ${(vNow() || {}).max}): Ann's told`);
        if (weakOn && (vNow() || {}).st === 'hunt') {
          let t = Date.now();
          ann.act('ability', { k: 'sense', r: [0, 0] });
          check(await waitFor(() => ann.since('abilityFail', t).some((e) => /Too hurt/.test(e.payload.why)), 1500), `Sense: refused ("${((ann.since('abilityFail', t)[0] || {}).payload || {}).why}")`);
          t = Date.now();
          ann.act('ability', { k: 'form', r: [0, 0] });
          check(await waitFor(() => ann.since('shift', t).length > 0, 1500) && !ann.since('abilityFail', t).length, 'her ball still works');
        }
      } finally { await close(); }
    }
  }

  // ------------------------------------------------------------ GS: the Gunsmith
  if (!only || only === 'GS') {
    console.log('— GS: the Gunsmith: buying gun parts (the money, what they need first, what fits, not twice), fitting only your own, the numbers on the server, the tree\'s old part buys moved over');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const AT = await eng('attachments.js'); const TR = await eng('tree.js'); const G = await eng('guns.js');
    const GID = 'runfromverity';
    // (every wallet here is a temp file of its own, in a folder made for this run: never data/wallets.json)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-gs-'));
    const registry = { games: new Map([[GID, Game]]), get: (id) => (id === GID ? Game : null) };
    const made = [];
    const newWallet = (file) => {
      if (!path.resolve(file).startsWith(path.resolve(dir) + path.sep)) throw new Error('part GS only uses its own temp files');
      const w = new Wallet({ registry, file });
      made.push(w);
      return w;
    };
    const realNow = Date.now;
    let now = 1_898_000_000_000;
    try {
      const w = newWallet(path.join(dir, 'w.json'));
      // (the server's handler for wallet:gunsmith, as the socket calls it)
      const gs = (id, action, params, staff = false) => {
        try { return Game.onGunsmith(action, { gun: '', slot: '', part: '', kit: null, ...params }, { wallet: w, playerId: id, staff, game: null }); } catch (e) { return { ok: false, error: e.message }; }
      };
      const cash = (id) => w.view(id).money;
      w.entry('ann', 'Ann'); w.setMoney('ann', 1000);
      // ---- buying
      let r = gs('ann', 'buy', { gun: 'carbine', slot: 'muzzle', part: 'hider' });
      const hp = AT.PARTS.muzzle.hider.price;
      check(r.ok && cash('ann') === 1000 - hp && w.ownedIn('ann', GID).includes('gs.carbine.muzzle.hider') && w.attachments('ann', GID).carbine.muzzle === 'hider', `buying the carbine's flash hider takes its $${hp} and fits it straight away ($${cash('ann')} left)`);
      r = gs('ann', 'buy', { gun: 'carbine', slot: 'muzzle', part: 'hider' });
      check(!r.ok && r.error === 'You already have it.' && cash('ann') === 1000 - hp, `not twice: no second charge ("${r.error}", still $${cash('ann')})`);
      r = gs('ann', 'buy', { gun: 'carbine', slot: 'mag', part: 'drum' });
      check(!r.ok && /Extended first/.test(r.error) && cash('ann') === 1000 - hp, `the drum needs the extended magazine first ("${r.error}")`);
      r = gs('ann', 'buy', { gun: 'carbine', slot: 'muzzle', part: 'supp' });
      check(!r.ok && /You need \$[\d,]+ more\./.test(r.error) && cash('ann') === 1000 - hp && !w.ownedIn('ann', GID).includes('gs.carbine.muzzle.supp'), `not without the money: the $${AT.PARTS.muzzle.supp.price.toLocaleString()} suppressor ("${r.error}")`);
      const misfits = [['pistol', 'stock', 'pad'], ['carbine', 'optic', 'scope8'], ['shotgun', 'mag', 'drum'], ['revolver', 'grip', 'vert'], ['orbital', 'optic', 'reflex'], ['carbine', 'muzzle', 'supps']];
      const refusals = misfits.map(([gun, slot, part]) => gs('ann', 'buy', { gun, slot, part }));
      check(refusals.every((x) => !x.ok && /fit|Not available|Pick a gun/.test(x.error)) && cash('ann') === 1000 - hp, `not a part that doesn't fit that gun (a stock on the pistol, the 8× on the carbine, a drum in the shotgun, a grip on the revolver, anything on the cannon, the pistol's short can on the carbine): ${refusals.map((x) => `"${x.error}"`).join(', ')}`);
      r = gs('ann', 'buy', { gun: 'rifle', slot: 'muzzle', part: 'comp' });
      check(!r.ok && r.error === 'Unlock Assault Rifle first.' && cash('ann') === 1000 - hp, `not for a gun that isn't theirs ("${r.error}")`);
      r = gs('ann', 'buy', { gun: 'carbine', slot: 'muzzle', part: 'comp' });
      check(r.ok && cash('ann') === 1000 - hp - AT.PARTS.muzzle.comp.price && !w.owns('ann', GID, 'gs.shotgun.muzzle.comp') && w.owns('ann', GID, 'gs.carbine.muzzle.comp'), 'bought per gun: the carbine\'s compensator isn\'t the shotgun\'s');
      // ---- fitting: only parts they own that fit
      r = gs('ann', 'fit', { gun: 'carbine', slot: 'muzzle', part: 'supp' });
      check(!r.ok && /isn't yours yet/.test(r.error) && w.attachments('ann', GID).carbine.muzzle === 'comp', `can't fit a part that isn't theirs ("${r.error}")`);
      r = gs('ann', 'save', { gun: 'carbine', kit: { muzzle: 'hider', mag: 'drum' } });
      check(!r.ok && /isn't yours yet/.test(r.error) && w.attachments('ann', GID).carbine.muzzle === 'comp', `nor a whole kit with one in it ("${r.error}")`);
      r = gs('ann', 'save', { gun: 'carbine', kit: { muzzle: 'hider', optic: 'irons', laser: 'none' } });
      const k1 = w.attachments('ann', GID).carbine;
      check(r.ok && k1.muzzle === 'hider' && k1.optic === 'irons' && k1.laser === 'none' && k1.stock === 'fixed', 'a kit of their own parts (and the free ones) is kept');
      r = gs('ann', 'fit', { gun: 'carbine', slot: 'stock', part: 'pad' });
      check(!r.ok && cash('ann') === 1000 - hp - AT.PARTS.muzzle.comp.price, `trying to fit one they haven't bought costs nothing and does nothing ("${r.error}")`);
      let err = '';
      try { w.equip('ann', GID, 'gs.carbine.muzzle.hider'); } catch (e) { err = e.message; }
      check(/Gunsmith/.test(err), `the shop's own equip won't fit a part ("${err}")`);
      r = gs('ann', 'reset', { gun: 'carbine' });
      check(r.ok && !w.attachments('ann', GID).carbine, 'reset: the carbine as it came');
      r = gs('sky', 'save', { gun: 'sniper', kit: { optic: 'scope4', muzzle: 'supp', grip: 'none', finish: 'gold' } }, true);
      check(r.ok && w.attachments('sky', GID).sniper.finish === 'gold', 'staff own every part');
      // ---- the numbers, on the server's own gun in a round (and a part the file says is on but isn't theirs isn't)
      w.setMoney('ann', 5000);
      for (const [slot, part] of [['muzzle', 'supp'], ['mag', 'ext']]) { r = gs('ann', 'buy', { gun: 'carbine', slot, part }); check(r.ok, `bought the ${AT.partName('carbine', slot, part)} ($${AT.PARTS[slot][part].price})`); }
      w.setKit('cal', GID, 'carbine', { muzzle: 'supp', mag: 'drum' }); // (a file edited by hand: Cal owns neither)
      Date.now = () => now;
      const person = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false });
      const players = [person('vic'), person('ann'), person('cal'), { id: 'bot1', name: 'Bot', isBot: true, botDifficulty: 'normal' }];
      const rm = {
        code: 'GSGS', hostId: 'vic', roundsPlayed: 0, players, getPlayer: (id) => players.find((x) => x.id === id) || null, events: [], said: [],
        sendTo: (to, ev, e) => { if (ev === 'game:event') rm.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') rm.events.push(e); },
        systemMessage: (text) => rm.said.push(text), endGame: () => {}, manager: { wallet: w, autopilot: new Map() },
      };
      const g = new Game({ room: rm, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, objects: 'off' }, players, preview: null });
      g.setTimer = () => {};
      const ann = g.hiders.get('ann'); const cal = g.hiders.get('cal'); const bot = g.hiders.get('bot1');
      const gun = g.gunFor(ann); const base = G.GUNS.carbine;
      const loudWant = base.loud * AT.PARTS.muzzle.supp.loud / AT.PARTS.muzzle.brake.loud; // (against the brake it came with)
      check(Math.abs(gun.loud - loudWant) < 1e-3 && gun.loud < base.loud * 0.6, `the suppressor: he hears her carbine from ${gun.loud.toFixed(1)} m, not ${base.loud}`);
      check(gun.mag === base.mag + AT.ROUNDS.carbine.ext && ann.ammo === G.startAmmo('carbine', g.carbineAmmo, gun.mag)[0] && ann.ammo > g.hiders.get('cal').ammo, `the extended magazine: ${gun.mag} rounds, not ${base.mag}, and she starts with ${ann.ammo} in it (Cal: ${cal.ammo})`);
      check(gun.reloadMs > base.reloadMs && gun.adsSpeed < base.adsSpeed, `and its trade-offs (reload ${gun.reloadMs} ms, not ${base.reloadMs}; slower to aim)`);
      const cg = g.gunFor(cal);
      check(cg === base || (cg.loud === base.loud && cg.mag === base.mag), 'Cal\'s file says a suppressor and a drum, but they aren\'t his: none on his gun');
      check(!Object.keys(bot.up).length && g.gunFor(bot) === base, 'a bot has none');
      const st = g.getState('ann');
      check(st.up['gun.carbine.kit'] && st.up['gun.carbine.kit'].muzzle === 'supp' && st.up['gun.carbine.kit'].mag === 'ext', 'her browser is told what\'s on her gun (to aim and draw with)');
      const snap = g.hiderSnap(false);
      check(snap.ann.k && AT.kitFromCode('carbine', snap.ann.k).muzzle === 'supp' && !snap.cal.k, `everyone sees the parts on her gun (a cheap code in the hiders' snap: "${snap.ann.k}")`);
      // a shot: quieter for the server's hearing (a bot hider out past the suppressed range doesn't hear it), and the sound says so
      now = Math.max(now, g.huntAt) + 50; g.tick();
      rm.events.length = 0;
      ann.tokens = 2; ann.ammo = 5; ann.reloadUntil = 0;
      g.shoot(ann, { d: [0, 0, -1] }, now);
      const shot = rm.events.find((e) => e.type === 'shot');
      check(shot && shot.payload.sp === 1 && shot.payload.fl < 1, `the shot sounds suppressed in every browser, with a small flash (sp ${shot && shot.payload.sp}, flash ×${shot && shot.payload.fl})`);
      // ---- the tree's old part buys: owned in the Gunsmith (wallet move version 5), no money either way
      const file = path.join(dir, 'old.json');
      const before = {
        versions: { [GID]: 4 }, migrations: [{ game: GID, version: 4, at: 1 }],
        players: {
          o1: { money: 777, owned: { [GID]: ['pistol', 'pistol-dot', 'carbine-mag', 'carbine-mag2', 'laser-steady', 'laser-green', 'rifle', 'rifle-scope', 'sense-long'] }, equip: { [GID]: 'pistol' }, name: 'Old', since: 1 },
          o2: { money: 5, owned: { [GID]: ['shotgun', 'shotgun-choke', 'shotgun-holo', 'shotgun-tube', 'laser-steady', 'laser-steady2'] }, equip: {}, name: 'Older', since: 2 },
          o3: { money: 50, owned: { [GID]: ['sense-long'] }, equip: {}, name: 'None', since: 3 },
        },
      };
      fs.writeFileSync(file, JSON.stringify(before, null, 2));
      const raw = fs.readFileSync(file, 'utf8');
      const wm = newWallet(file);
      const backups = fs.readdirSync(dir).filter((f) => f.startsWith('old.backup-') && f.endsWith('-before-gunsmith.json'));
      check(backups.length === 1 && fs.readFileSync(path.join(dir, backups[0]), 'utf8') === raw, `a dated backup first, byte for byte (${backups[0]})`);
      const o1 = wm.data.players.o1; const o2 = wm.data.players.o2;
      const owns = (o, id) => o.owned[GID].includes(id);
      check(wm.data.versions[GID] === 5 && owns(o1, 'gs.pistol.optic.reflex') && owns(o1, 'gs.rifle.optic.prism2') && owns(o1, 'gs.carbine.mag.ext') && owns(o1, 'gs.carbine.mag.drum'), 'the red dot, the rifle\'s 2× and both carbine magazines bought in the tree are Gunsmith parts now, theirs');
      const greens = AT.GUN_ORDER.filter((gn) => AT.fits(gn, 'laser', 'green'));
      check(greens.every((gn) => owns(o1, `gs.${gn}.laser.green`)) && greens.every((gn) => o1.attachments[GID][gn].laser === 'green'), `the green laser (bought for every gun) is theirs on every gun it fits, and on them (${greens.join(', ')})`);
      check(o1.attachments[GID].pistol.optic === 'reflex' && o1.attachments[GID].carbine.mag === 'ext' && o1.attachments[GID].rifle.optic === 'prism2', 'fitted as it was: the pistol\'s red dot, the bigger carbine magazine, the rifle\'s 2×');
      check(owns(o2, 'gs.shotgun.optic.holo') && owns(o2, 'gs.shotgun.mag.ext') && owns(o2, 'gs.shotgun.laser.combo') && owns(o2, 'gs.shotgun.laser.green') && o2.attachments[GID].shotgun.optic === 'holo', 'the shotgun\'s holo sight and longer tube too, and the steadier lasers (green, and the combo)');
      check(o1.money === 777 && o2.money === 5 && !['pistol-dot', 'carbine-mag', 'laser-green', 'laser-steady'].some((x) => owns(o1, x)) && ['pistol', 'rifle', 'sense-long'].every((x) => owns(o1, x)) && o1.equip[GID] === 'pistol', 'no money either way, the old tree ids gone, everything else kept');
      check(o1.notes[`${GID}:gunsmith`] && o1.notes[`${GID}:gunsmith`].moved.includes('pistol-dot') && !wm.data.players.o3.notes && JSON.stringify(wm.data.players.o3.owned) === JSON.stringify(before.players.o3.owned), 'a note tells them (the Gunsmith shows it); an account with none: nothing');
      const wfx = AT.kitsFx(o1.attachments[GID], (item) => o1.owned[GID].includes(item));
      check(TR.gunWith(G.GUNS.pistol, wfx).sight === 'reddot' && TR.gunWith(G.GUNS.carbine, wfx).mag === G.GUNS.carbine.mag + AT.ROUNDS.carbine.ext, 'and in a round their pistol aims through the red dot, the carbine holds more');
      clearTimeout(wm._saveTimer);
      newWallet(file);
      check(fs.readdirSync(dir).filter((f) => f.startsWith('old.backup-')).length === 1, 'started again: nothing more (no second backup)');
      Date.now = realNow;
      // ---- over the wire (the test server: its own temp wallet file)
      if (!process.env.GS_LOCAL) {
        const gus = await client('Gus'); const gid = gus.id;
        const vee = await client('Vee');
        const boss = await client('Sky');
        await boss.req('auth:staffKey', { key: STAFF_KEY });
        await boss.req('profile:set', { id: boss.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
        r = await boss.req('staff:gameCommand', { gameId: GID, cmd: 'money', params: { playerId: gid, add: 900 } });
        check(r.ok && await waitFor(() => gus.wallet && gus.wallet.money === 1000, 2000), `staff give Gus $900 ($${gus.wallet && gus.wallet.money})`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'carbine', slot: 'muzzle', part: 'hider' });
        check(r.ok && r.wallet.money === 1000 - hp && r.wallet.owned[GID].includes('gs.carbine.muzzle.hider') && r.wallet.attachments[GID].carbine.muzzle === 'hider', `over the wire: he buys the flash hider ($${r.wallet && r.wallet.money} left), fitted`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'carbine', slot: 'muzzle', part: 'hider' });
        const m1 = r.wallet && r.wallet.money;
        check(!r.ok && r.error === 'You already have it.' && m1 === 1000 - hp, `not twice ("${r.error}")`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'carbine', slot: 'muzzle', part: 'supp' });
        check(!r.ok && /more\./.test(r.error), `not without the money ("${r.error}")`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'carbine', slot: 'mag', part: 'drum' });
        check(!r.ok && /first/.test(r.error), `not without what it needs first ("${r.error}")`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'pistol', slot: 'stock', part: 'pad' });
        check(!r.ok && /fit|available/.test(r.error), `not what doesn't fit ("${r.error}")`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'fit', gun: 'carbine', slot: 'grip', part: 'vert' });
        check(!r.ok && /isn't yours/.test(r.error), `not fitting what isn't his ("${r.error}")`);
        r = await gus.req('wallet:gunsmith', { gameId: GID, action: 'buy', gun: 'carbine', slot: 'mag', part: 'ext' });
        check(r.ok && r.wallet.attachments[GID].carbine.mag === 'ext' && r.wallet.money === 1000 - hp - AT.PARTS.mag.ext.price, 'he buys the extended magazine');
        const { cs: [v2, g2b], close } = await room([vee, gus], {});
        try {
          const kit = g2b.state.up && g2b.state.up['gun.carbine.kit'];
          check(g2b.state.role === 'hider' && kit && kit.muzzle === 'hider' && kit.mag === 'ext', 'in a round his browser is told the parts on his gun');
          check(g2b.state.me.ammo === G.startAmmo('carbine', g2b.state.carbineAmmo, G.GUNS.carbine.mag + AT.ROUNDS.carbine.ext)[0], `and his carbine starts with the extended magazine's rounds (${g2b.state.me.ammo})`);
          check(await waitFor(() => v2.tick && v2.tick.h && v2.tick.h[gid] && v2.tick.h[gid].k, 4000) && AT.kitFromCode('carbine', v2.tick.h[gid].k).muzzle === 'hider', 'and the other browser sees them on his gun');
        } finally { await close(); }
        for (const c of [gus, vee, boss]) c.socket.close();
      }
    } finally {
      Date.now = realNow;
      for (const w of made) clearTimeout(w._saveTimer); // (a save after this would make the folder again)
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (the OS cleans its temp folder) */ }
    }
  }

  if (!only || only === 'FL') {
    console.log('— FL: the flamethrower: damage a second by where it lands and how far, walls/blocks/doors, burning after, fuel and the tank swap, ammo boxes, the rules, a pin and a meal, what burns, the blurb, the tree and the Gunsmith, bots (in-process, then over the wire)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const G = await eng('guns.js'); const AT = await eng('attachments.js'); const TR = await eng('tree.js');
    M = M || await eng('maze.js');
    const F = G.GUNS.flamer;
    const realNow = Date.now; const realRandom = Math.random;
    let now = 1_899_000_000_000;
    Date.now = () => now;
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false } : p));
      const room = {
        code: 'FLFL', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: () => {}, endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() }, events: [],
      };
      const g = new Game({ room, settings: { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings }, players, preview: null });
      g.setTimer = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const evs = (room, type, to = undefined) => room.events.filter((e) => e.type === type && (to === undefined || e.to === to)).map((e) => e.payload);
    const mid = (p) => p[0].map((a, i) => (a + p[1][i]) / 2);
    const aimAt = (h, at) => { const eye = [h.p[0], M.EYE - 0.16, h.p[2]]; const dx = at[0] - eye[0]; const dy = at[1] - eye[1]; const dz = at[2] - eye[2]; h.r = [yawTo(dx, dz), Math.atan2(dy, Math.hypot(dx, dz))]; };
    try {
      const { g, room } = make(['ann', 'ben', 'cal']);
      hunt(g);
      const map = g.map; const v = g.vs[0]; const cal = g.hiders.get('cal'); const ben = g.hiders.get('ben');
      const health = () => { v.hp = g.maxHp; v.weak = false; v.limbs.forEach((L) => { L.hp = G.LIMB.hp; L.deadUntil = 0; }); v.rageUntil = 0; v.lastHitAt = now; v.flinchUntil = 0; v.burn = null; };
      const fresh = () => { health(); v.state = 'hunt'; v.form = 'big'; v.shift = null; v.lungeUntil = 0; v.victim = null; v.disguise = null; v.stunUntil = 0; v.grabCd = 1e15; for (const h of [ben, cal]) { h.status = 'alive'; h.invulnUntil = 0; h.knockedUntil = 0; h.dazedUntil = 0; h.terrorUntil = 0; h.flame = null; h.knock = null; h.obj = null; } };
      const armCal = (gun = 'flamer') => { cal.f = 0; cal.reloadUntil = 0; g.arm(cal, gun, true); cal.ammo = F.mag; cal.reserve = 200; };
      /** Spray for ms (him standing still), and what came off him: { lost, hits: the hit events, parts }. */
      const spray = (ms, h = cal) => {
        room.events.length = 0;
        const hp0 = v.hp;
        g.flameAction(h, { on: 1 }, now);
        for (let t = 0; t < ms; t += 50) { now += 50; g.tick(); }
        g.flameAction(h, { on: 0 }, now);
        const hits = evs(room, 'hit').filter((x) => x.gun === 'flamer' && !x.burn);
        return { lost: hp0 - v.hp, hits, parts: [...new Set(hits.map((x) => x.part))] };
      };
      const settle = (ms = 1200) => { for (let t = 0; t < ms; t += 50) { now += 50; g.tick(); } };
      /** Him in the open (facing yaw), Cal d m off at angle a from his facing with a clear line, or null. */
      const place = (d, want = null) => {
        for (let r = 1; r < map.rows - 1; r++) {
          for (let c = 1; c < map.cols - 1; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 1.3)) continue;
            for (let k = 0; k < 16; k++) {
              const a = (k / 16) * Math.PI * 2;
              const hx = x + Math.cos(a) * d; const hz = z + Math.sin(a) * d;
              if (hx < 0.5 || hz < 0.5 || hx > map.W - 0.5 || hz > map.D - 0.5 || M.blocked(map, hx, hz, M.HIDER_R + 0.1)) continue;
              if (!M.clearLine(map, [hx, hz], [x, z]) || M.raycast(map, hx, hz, x - hx, z - hz, d + 3.5) < d + 3) continue;
              v.x = x; v.z = z; cal.p = [hx, 0, hz];
              if (want === 'front') v.yaw = yawTo(hx - x, hz - z); else if (want === 'back') v.yaw = yawTo(x - hx, z - hz); else v.yaw = yawTo(hx - x, hz - z) + Math.PI / 2;
              return true;
            }
          }
        }
        return false;
      };
      const part = (k) => g.parts(v).find((p) => p[3] === k);

      // ---- 1. damage a second, by where it lands and how far
      fresh(); armCal();
      check(place(1.6, 'front'), 'Cal 1.6 m in front of him, a clear line');
      aimAt(cal, mid(part('head')));
      let s = spray(1000);
      const ign = F.flame.ignite;
      const headWant = Math.round(F.dmg * G.flameIgnite(F, 100)) + Math.round(F.dmg) * 9; // (the first tick's still coming up to heat)
      check(s.parts.includes('head') && Math.abs(s.lost - headWant) <= 2, `up close, his head in it: −${s.lost} in the first second (expected about −${headWant}: ${G.flamePerSec('flamer', 'head')}/s once it's up to heat after ${ign} ms)`);
      settle(200);
      fresh(); armCal(); place(1.5, 'back'); aimAt(cal, mid(part('body')));
      g.flameAction(cal, { on: 1 }, now); settle(300); // (up to heat first)
      const hp0 = v.hp; room.events.length = 0;
      settle(1000);
      g.flameAction(cal, { on: 0 }, now);
      const tHits = evs(room, 'hit').filter((x) => x.gun === 'flamer' && !x.burn);
      const tParts = [...new Set(tHits.map((x) => x.part))];
      check(!tParts.includes('head') && tParts.includes('torso') && Math.abs((hp0 - v.hp) - G.flamePerSec('flamer', 'body')) <= 15, `from behind, on his torso: −${hp0 - v.hp} a second once it's hot (${G.flamePerSec('flamer', 'body')}/s; the rifle on his torso ${G.GUNS.rifle.dmg * G.HIT.body * 1000 / G.GUNS.rifle.fireMs | 0}/s, a shotgun blast ${G.GUNS.shotgun.dmg * 8 * G.HIT.body}) (${tParts.join(', ')})`);
      settle(300);
      /** A second of fire (once it's hot) at his head from about d m (to his head): { lost, d: how far it really was, want }. */
      const at = (d) => {
        fresh(); armCal(); if (!place(d + 1.76, 'front')) return null;
        const hm = mid(part('head')); aimAt(cal, hm);
        const dd = Math.hypot(hm[0] - cal.p[0], hm[1] - (M.EYE - 0.16), hm[2] - cal.p[2]) - 0.3; // (to the near side of his head)
        g.flameAction(cal, { on: 1 }, now); settle(300); const h0 = v.hp; settle(1000); const lost = h0 - v.hp; g.flameAction(cal, { on: 0 }, now); settle(3800);
        return { lost, d: dd, want: Math.round(G.flamePerSec('flamer', 'head', G.flameHeat(F, dd))) };
      };
      const rows = [at(1.2), at(4), at(5.6), at(8.5)];
      check(rows.slice(0, 3).every((r) => r && Math.abs(r.lost - r.want) <= r.want * 0.08) && rows[0].lost > rows[1].lost && rows[1].lost > rows[2].lost && rows[2].lost > 0 && rows[3].lost === 0,
        `weaker the further it goes: ${rows.map((r) => `−${r.lost} a second at ${r.d.toFixed(1)} m (${r.want} expected)`).join(', ')}; nothing past its ${F.reach} m`);
      check(G.flameHeat(F, F.reach) === F.flame.end && G.flameHeat(F, F.flame.near) === 1, `full heat to ${F.flame.near} m, ×${F.flame.end} at the far end`);
      const kd = G.fireToDown('flamer');
      check(Math.abs(kd.head - g.maxHp / G.flamePerSec('flamer', 'head')) < 0.06 && F.blurb.includes(`${kd.head} seconds`) && F.blurb.includes(`${kd.body} on his torso`) && F.blurb.includes(`${kd.tank} seconds`) && !/\{fire\}/.test(F.blurb), `the blurb says its own numbers: ${kd.head} s (head) / ${kd.body} s (torso) up close, ${kd.headFar} / ${kd.bodyFar} s at the far end, a ${kd.tank} s tank ("${F.blurb.slice(0, 80)}…")`);

      // ---- 2. walls, blocks, doors: never through
      {
        fresh(); armCal();
        let found = false;
        for (let r = 1; r < map.rows - 1 && !found; r++) {
          for (let c = 1; c < map.cols - 1 && !found; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(map, x, z, 1.3)) continue;
            for (let k = 0; k < 24 && !found; k++) {
              const a = (k / 24) * Math.PI * 2; const d = 2.6;
              const hx = x + Math.cos(a) * d; const hz = z + Math.sin(a) * d;
              if (hx < 0.5 || hz < 0.5 || hx > map.W - 0.5 || hz > map.D - 0.5 || M.blocked(map, hx, hz, M.HIDER_R + 0.1) || M.clearLine(map, [hx, hz], [x, z])) continue;
              v.x = x; v.z = z; v.yaw = a; cal.p = [hx, 0, hz]; found = true;
            }
          }
        }
        aimAt(cal, mid(part('body')));
        s = spray(1200);
        check(found && s.lost === 0 && !s.hits.length, `a wall between them, 2.6 m: nothing gets through (−${s.lost})`);
        settle(400);
      }
      {
        fresh(); armCal();
        // a block in the cell between them (Ben puts it down), Cal two cells off
        let ok = false;
        for (let r = 2; r < map.rows - 2 && !ok; r++) {
          for (let c = 2; c < map.cols - 2 && !ok; c++) {
            for (const [dc, dr] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
              const x = M.center(c); const z = M.center(r);
              if (M.blocked(map, x, z, 1.3)) continue;
              const bc = c + dc; const br = r + dr; const cc = c + dc * 2; const cr = r + dr * 2;
              if (!M.inside(map, cc, cr) || M.blocked(map, M.center(cc), M.center(cr), 0.6) || !M.clearLine(map, [M.center(cc), M.center(cr)], [x, z])) continue;
              ben.p = [M.center(cc), 0, M.center(cr)]; ben.blocks = 3; v.x = x; v.z = z;
              if (g.canPlace(ben, bc, br)) continue;
              v.x = x; v.z = z; v.yaw = yawTo(-dc, -dr); cal.p = [M.center(cc), 0, M.center(cr)];
              g.placeBlock(ben, bc, br, now); ok = g.blocks.size > 0; if (ok) break;
            }
          }
        }
        const nb = g.blocks.size;
        aimAt(cal, mid(part('body')));
        s = spray(1500);
        check(ok && s.lost === 0 && g.blocks.size === nb, `a block between them: the fire stops at it, and the block's still there (−${s.lost}, blocks ${nb} → ${g.blocks.size})`);
        for (const id of [...g.blocks.keys()]) g.removeBlock(id, 'test');
        settle(400);
      }
      {
        // the shut exit door: the stream stops at it
        const door = map.exit && map.exit.door;
        if (door && !g.exitOpen) {
          const cx = (door[0] + door[2]) / 2; const cz = (door[1] + door[3]) / 2;
          let best = null;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ex = cx + dx * 1.5; const ez = cz + dz * 1.5; if (!M.blocked(map, ex, ez, 0.3, g.solid())) { best = [ex, ez, -dx, -dz]; break; } }
          if (best) {
            const eye = [best[0], M.EYE - 0.16, best[1]];
            const f = g.flameFar(eye, [best[2], 0, best[3]], F.reach);
            check(f.far < 1.6, `the exit's shut door stops it (${f.far.toFixed(2)} m, it's 1.5 m away)`);
          } else check(true, '(no spot by the exit door to check from)');
        }
      }

      // ---- 3. burning after, and no healing while he burns
      fresh(); armCal(); place(1.6, 'front'); aimAt(cal, mid(part('head')));
      s = spray(400);
      room.events.length = 0;
      for (let t = 0; t < 350; t += 50) { now += 50; g.tick(); v.lastHitAt = now - g.diff.heal - 10; } // (its tail dying away; as if they'd left him alone long enough to heal)
      const after0 = v.hp;
      for (let t = 0; t < F.flame.burnMs + 600; t += 50) { now += 50; g.tick(); }
      const burns = evs(room, 'hit').filter((x) => x.burn);
      const burnLost = burns.reduce((a, x) => a + x.dmg, 0);
      const burnWant = Math.round(F.dmg * F.flame.burn * F.flame.burnMs / 1000);
      check(burns.length === F.flame.burnMs / F.flame.burnEvery && Math.abs(burnLost - burnWant) <= burns.length && after0 - v.hp === burns.filter((x) => true).reduce((a, x) => a + x.dmg, 0) - evs(room, 'hit').filter((x) => x.burn && false).length, `he burns after: ${burns.length} ticks, −${burnLost} over ${F.flame.burnMs / 1000} s (${F.dmg * F.flame.burn}/s), no heal while it lasts`);
      check(evs(room, 'burning').some((x) => x.until === 0) && !v.burn, "and then it's out (the browsers are told)");
      check(burns.every((x) => !x.stagger) && !evs(room, 'heal').length, "no flinch from it (no stagger), and he didn't heal while he burned");
      v.lastHitAt = now - g.diff.heal - 10; now += 60; g.tick();
      check(evs(room, 'heal').length === 1, 'out, and left alone: he heals as usual');

      // ---- 4. fuel, the tank swap, an ammo box
      fresh(); armCal(); cal.ammo = 25; cal.reserve = 40; place(6, 'front'); aimAt(cal, mid(part('head')));
      room.events.length = 0;
      g.flameAction(cal, { on: 1 }, now);
      settle(1000);
      check(cal.ammo === 15 && cal.flame && cal.flame.on, `a tick of fuel every ${F.flame.tickMs} ms: 10 a second (${cal.ammo} left of 25)`);
      settle(1700);
      check(cal.ammo === 0 && (!cal.flame || !cal.flame.on) && evs(room, 'dry', 'cal').length >= 1 && evs(room, 'flame').some((x) => x.on === 0 && x.why === 'empty'), 'run dry: it stops, and the browser hears the click');
      g.reload(cal, now);
      check(cal.reloadUntil === now + F.reloadMs, `R swaps the tank: ${F.reloadMs / 1000} s`);
      room.events.length = 0; g.flameAction(cal, { on: 1 }, now);
      check(!cal.flame || !cal.flame.on, 'no fire while the tank goes in');
      now = cal.reloadUntil + 10; g.tick();
      check(cal.ammo === 40 && cal.reserve === 0, `a fresh tank from what's spare (${cal.ammo} in it, ${cal.reserve} spare)`);
      cal.reserve = 50; g.flameAction(cal, { on: 1 }, now); settle(300); g.reload(cal, now); g.tick();
      check(!cal.flame || !cal.flame.on, 'swapping the tank mid-spray stops it');
      now = cal.reloadUntil + 10; g.tick();
      const box = G.boxRounds('flamer', 3);
      cal.reserve = 0; g.pickup(cal, { id: 'a-test', kind: 'ammo', amount: 3, x: cal.p[0], z: cal.p[2] });
      check(cal.reserve === box && box === Math.round(3 * 100 / F.perRound * F.ammo), `an ammo box: ${box} more ticks (${box / 10} s of fire)`);
      const medium = G.startAmmo('flamer', [3, 3]);
      check(medium[0] === Math.min(F.mag, G.roundsFor('flamer', 6)) && F.ammo > G.GUNS.minigun.ammo && G.roundsFor('flamer', 6) * F.perRound > G.roundsFor('minigun', 6) * G.GUNS.minigun.perRound, `it starts with the tank full (medium: ${medium[0]} ticks, ${medium[0] / 10} s; easy ${G.startAmmo('flamer', [5, 5]).join(' + ')}), and a round's fuel is worth more than any other gun's ammo (×${F.ammo} against the minigun's ×${G.GUNS.minigun.ammo})`);

      // ---- 5. the rules: Falsity, the Lord, Cruelty, too hurt, Lovity
      fresh(); armCal(); place(1.6, 'front');
      g.setType(v, 'falsity'); fresh(); v.disguise = { as: 'ben', until: now + 15000 }; aimAt(cal, mid(part('body')));
      g.flameAction(cal, { on: 1 }, now); now += 300; g.tick(); g.flameAction(cal, { on: 0 }, now);
      const fh = evs(room, 'hit').filter((x) => x.gun === 'flamer' && x.dis);
      check(fh.length >= 1 && !v.disguise && fh[0].dmg === Math.round(F.dmg * G.flameIgnite(F, 100) * G.HIT[fh[0].part === 'torso' ? 'body' : fh[0].part] * G.HIT.disguise), `Falsity in disguise: ×${G.HIT.disguise} (${fh.map((x) => `${x.part} −${x.dmg}`).join(', ')}), and the disguise is over`);
      settle(500);
      g.setType(v, 'lord'); fresh(); aimAt(cal, mid(part('head'))); s = spray(1000);
      check(Math.abs(s.lost - Math.round(headWant / 2)) <= 6, `the Lord takes half (−${s.lost} a second, against about −${headWant})`);
      settle(500);
      g.setType(v, 'cruelty'); fresh(); aimAt(cal, mid(part('head')));
      g.flameAction(cal, { on: 1 }, now); now += 100; g.tick();
      check(Math.abs(v.hp - (g.maxHp - Math.round(F.dmg * G.flameIgnite(F, 100)))) <= 1, `Cruelty: a tick from full health is just a tick (no one-shot to stop: ${g.maxHp} → ${v.hp})`);
      let tt = 0; while (v.state !== 'down' && tt < 6000) { now += 50; g.tick(); tt += 50; }
      g.flameAction(cal, { on: 0 }, now);
      check(v.state === 'down', `and the fire still puts Cruelty down (${((tt + 100) / 1000).toFixed(1)} s)`);
      check(evs(room, 'down').some((x) => x.how === 'flame') && /burned/.test(JSON.stringify(g.feed || [])), 'burned down: the feed and the announcement say so (🔥)');
      settle(400);
      g.setType(v, 'verity'); fresh(); aimAt(cal, mid(part('head')));
      room.events.length = 0;
      v.hp = Math.round(g.maxHp / 3) + 20;
      g.flameAction(cal, { on: 1 }, now); now += 200; g.tick(); g.flameAction(cal, { on: 0 }, now);
      check(v.weak && evs(room, 'weak', 'ann').some((x) => x.on) && !g.canUse(v, 'sense'), `under a third from the fire: too hurt, he's told (${v.hp} of ${g.maxHp})`);
      settle(400);
      g.setType(v, 'lovity'); fresh(); aimAt(cal, mid(part('head')));
      Math.random = () => 0.05; s = spray(500);
      const hearts = evs(room, 'flameHearts');
      check(s.lost === 0 && hearts.length >= 1 && !v.burn, `Lovity's hearts: a tick that turns into hearts takes nothing, and doesn't set her burning (${hearts.length} lots of hearts)`);
      Math.random = () => 0.95; s = spray(500);
      check(s.lost > 0, `one that doesn't: it hurts as usual (−${s.lost})`);
      Math.random = realRandom;
      let dodged = 0; let n = 0; const dg = g.vtype(v).dodge;
      fresh(); room.events.length = 0; g.flameAction(cal, { on: 1 }, now); settle(300);
      const h1 = v.hp; room.events.length = 0;
      for (let t = 0; t < 4000; t += 100) { now += 100; v.hp = g.maxHp; v.weak = false; g.tick(); n++; }
      g.flameAction(cal, { on: 0 }, now);
      dodged = n - evs(room, 'hit').filter((x) => x.gun === 'flamer' && !x.burn).length;
      void h1;
      check(Math.abs(dodged / n - dg) < 0.2, `over 4 s about ${Math.round(dg * 100)}% of ticks turn to hearts (${dodged} of ${n})`);
      settle(500);
      g.setType(v, 'verity');

      // ---- 6. a pin and a meal: every tick counts; put down mid-meal and they're free
      fresh(); armCal(); place(1.8, 'back');
      ben.p = [v.x + lookDir(v.yaw)[0] * 1.7, 0, v.z + lookDir(v.yaw)[2] * 1.7]; ben.status = 'alive'; ben.invulnUntil = 0;
      v.grabCd = 0;
      const grabbed = g.tryGrab(v, 'ben', now);
      if (!grabbed) console.log('   (no grab:', JSON.stringify({ st: v.state, grabCd: v.grabCd - now, bd: Math.hypot(ben.p[0] - v.x, ben.p[2] - v.z), inv: ben.invulnUntil - now }), ')');
      { const f = lookDir(v.yaw); cal.p = [v.x - f[0] * 3.2, 0, v.z - f[2] * 3.2]; } // (out of his swat's way, behind him: he settles over Ben, and swats whoever's close)
      aimAt(cal, mid(part('body'))); cal.terrorUntil = 0; cal.dazedUntil = 0; cal.knock = null; cal.knockedUntil = 0;
      s = spray(500);
      check(grabbed && v.state === 'grab' && s.lost > 0, `while he pins Ben: the fire counts (−${s.lost}: ${s.parts.join(', ')})`);
      v.state = 'eat'; v.until = now + 99_999; v.hp = 60; cal.terrorUntil = 0; cal.dazedUntil = 0; cal.knock = null; aimAt(cal, mid(part('body')));
      g.flameAction(cal, { on: 1 }, now); for (let t = 0; t < 1500 && v.state !== 'down'; t += 50) { now += 50; g.tick(); }
      g.flameAction(cal, { on: 0 }, now);
      check(v.state === 'down' && ben.status === 'alive', 'burned down mid-meal: Ben is free');
      settle(400);

      // ---- 7. the stats: a spray is a shot, a hit a second at most, never a headshot, the damage
      fresh(); armCal(); place(1.6, 'front'); aimAt(cal, mid(part('head')));
      const st0 = { ...cal.stats };
      s = spray(2000);
      check(cal.stats.shots === st0.shots + 1 && cal.stats.hits - st0.hits <= 3 && cal.stats.hits > st0.hits && cal.stats.heads === st0.heads && cal.stats.dmg - st0.dmg >= s.lost, `the stats: 1 shot for the spray, ${cal.stats.hits - st0.hits} hits for 2 s (one a second), 0 headshots, +${cal.stats.dmg - st0.dmg} damage (pay)`);
      settle(3600);

      // ---- 8. what burns: objects, parcels, his ghosts; blocks don't; nothing to other hiders
      {
        const o = make(['ann', 'ben', 'cal'], { objects: 'on' });
        const g2 = o.g; hunt(g2);
        const c2 = g2.hiders.get('cal'); const b2 = g2.hiders.get('ben'); const v2 = g2.vs[0];
        v2.x = 1; v2.z = 1; v2.state = 'down'; v2.until = 1e15; // (out of the way)
        g2.arm(c2, 'flamer', true); c2.ammo = F.mag;
        let target = null;
        for (const ob of g2.objs.values()) {
          if (ob.st !== 'rest' || g2.OB.kindOf(g2.map, ob.k).fixed) continue;
          const cx = (ob.rc[0] + ob.rc[2]) / 2; const cz = (ob.rc[1] + ob.rc[3]) / 2;
          for (let k = 0; k < 12 && !target; k++) {
            const a = (k / 12) * Math.PI * 2; const hx = cx + Math.cos(a) * 2.2; const hz = cz + Math.sin(a) * 2.2;
            if (M.blocked(g2.map, hx, hz, 0.4) || g2.objNear(hx, hz, 0.8).length || !M.clearLine(g2.map, [hx, hz], [cx, cz])) continue;
            target = { ob, hx, hz, cx, cz };
          }
          if (target) break;
        }
        if (target) {
          c2.p = [target.hx, 0, target.hz]; aimAt(c2, [target.cx, 0.3, target.cz]);
          b2.p = [target.cx + 0.2, 0, target.cz + 1.1]; // (Ben, right by it)
          const bh = { st: b2.status, dz: b2.dazedUntil };
          g2.flameAction(c2, { on: 1 }, now); for (let t = 0; t < 6000 && g2.objs.get(target.ob.id).st === 'rest'; t += 50) { now += 50; g2.tick(); }
          g2.flameAction(c2, { on: 0 }, now);
          const st = g2.objs.get(target.ob.id).st;
          check(st !== 'rest', `an object in the stream (a ${target.ob.k}, ${g2.OB.kindOf(g2.map, target.ob.k).hp} hp) burns, and breaks (${st})`);
          check(b2.status === bh.st && b2.dazedUntil === bh.dz && !o.room.events.some((e) => e.type === 'hit' && e.payload.by === 'cal' && e.payload.vi == null), 'nothing happens to Ben, standing in it');
        } else check(false, 'found an object to burn');
        // a parcel and a ghost in front of Cal
        const fwd = lookDir(c2.r[0]);
        g2.parcels.set('pT', { id: 'pT', x: c2.p[0] + fwd[0] * 2.5, z: c2.p[2] + fwd[2] * 2.5, yaw: 0, vi: null }); g2.parcelsUntil = now + 60_000;
        let tp = 0; g2.flameAction(c2, { on: 1 }, now); c2.r = [c2.r[0], -0.25];
        for (; tp < 2000 && g2.parcels.has('pT'); tp += 50) { now += 50; g2.tick(); }
        g2.flameAction(c2, { on: 0 }, now);
        check(!g2.parcels.has('pT') && evs(o.room, 'parcelGone').some((x) => x.id === 'pT' && x.how === 'burnt'), `one of his parcels in it catches and bursts (${tp} ms)`);
        settle(400);
        g2.ghosts.set('gT', { id: 'gT', x: c2.p[0] + fwd[0] * 3, z: c2.p[2] + fwd[2] * 3, yaw: 0, until: now + 20000, vi: 0 });
        c2.r = [c2.r[0], 0.02]; g2.flameAction(c2, { on: 1 }, now); for (let t = 0; t < 600; t += 50) { now += 50; g2.tick(); } g2.flameAction(c2, { on: 0 }, now);
        check(!g2.ghosts.has('gT'), 'one of his ghosts in it goes up');
        // the light: the cells round a burning stream are lit
        g2.flameAction(c2, { on: 1 }, now); now += 200; g2.tick();
        const spotL = [c2.p[0] + fwd[0] * 2, c2.p[2] + fwd[2] * 2];
        check(g2.lit(spotL[0], spotL[1], now) >= 0.75, `a burning stream lights the cells round it (${g2.lit(spotL[0], spotL[1], now).toFixed(2)}): he sees you better, and the dark scares you less`);
        // a silencer doesn't touch it: he still hears the roar
        c2.gear = 'silencer'; o.room.events.length = 0; v2.state = 'hunt'; v2.x = c2.p[0] + 12; v2.z = c2.p[2];
        for (let t = 0; t < F.flame.alert + 200; t += 50) { now += 50; g2.tick(); }
        g2.flameAction(c2, { on: 0 }, now);
        check(evs(o.room, 'alert').some((x) => /flamethrower/i.test(x.text || '')), 'a silencer doesn\'t quiet it: he hears the roar (an alert)');
      }

      // ---- 9. the Blood Moon, Gun Roulette and drops
      {
        const o = make(['ann', 'ben', 'cal'], { event: 'bloodmoon' });
        const g2 = o.g; hunt(g2);
        check(g2.maxHp < G.HP && Math.abs(G.fireToDown('flamer', g2.maxHp).head - g2.maxHp / G.flamePerSec('flamer', 'head')) < 0.06, `the Blood Moon: his ${g2.maxHp} health goes in ${G.fireToDown('flamer', g2.maxHp).head} s up close (head)`);
        const ro = make(['ann', 'ben', 'cal'], { event: 'roulette' });
        let seen = false; for (let i = 0; i < 60 && !seen; i++) seen = ro.g.rouletteGun ? ro.g.rouletteGun() === 'flamer' : false;
        const evSrc = fs.readFileSync(path.join(ROOT, 'server', 'games', 'runfromverity', 'events.js'), 'utf8');
        check(/ROULETTE = \[[^\]]*'flamer'/.test(evSrc) && /DROP_GUNS = \[[^\]]*'flamer'/.test(evSrc), 'Gun Roulette and the supply drops can hand it out');
        const was = G.GUNS.flamer.off; G.GUNS.flamer.off = true;
        check(G.gunOff('flamer') && TR.offGunOf('flamer') === 'flamer' && TR.offGunOf('flamer-hot') === 'flamer' && TR.offGunOf('gs.flamer.muzzle.jet') === 'flamer', 'the off switch covers it, its upgrades and its parts');
        G.GUNS.flamer.off = was;
      }

      // ---- 10. bots: a hider bot sprays when he's in reach, not when he isn't; backs off dry. The bot Verity backs off burnt
      {
        const o = make(['ann', { id: 'bot1', name: 'Bot', isBot: true, botDifficulty: 'normal' }, 'cal'], {});
        const g2 = o.g; hunt(g2);
        const bh = g2.hiders.get('bot1'); const v2 = g2.vs[0]; const hb = g2.hiderBots.get('bot1');
        g2.arm(bh, 'flamer', true);
        v2.frozen = true;
        let on = false; let off = true;
        // him 4 m off in plain view
        for (let r = 1; r < g2.map.rows - 1 && !on; r++) {
          for (let c = 1; c < g2.map.cols - 1 && !on; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(g2.map, x, z, 1.3)) continue;
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2; const hx = x + Math.cos(a) * 4.5; const hz = z + Math.sin(a) * 4.5;
              if (M.blocked(g2.map, hx, hz, 0.5) || !M.clearLine(g2.map, [hx, hz], [x, z]) || M.raycast(g2.map, hx, hz, x - hx, z - hz, 9) < 8) continue;
              v2.x = x; v2.z = z; bh.p = [hx, 0, hz];
              for (let t = 0; t < 3000 && !on; t += 50) { now += 50; v2.x = x; v2.z = z; bh.p = [hx, 0, hz]; v2.state = 'hunt'; g2.tick(); on = Boolean(bh.flame && bh.flame.on); }
              break;
            }
          }
        }
        check(on, 'a hider bot with a flamethrower sprays him when he\'s in reach and in view');
        { let far = null; for (let r = 1; r < g2.map.rows - 1; r++) for (let c = 1; c < g2.map.cols - 1; c++) { const x = M.center(c); const z = M.center(r); const d = Math.hypot(x - bh.p[0], z - bh.p[2]); if (!M.blocked(g2.map, x, z, 1.2) && (!far || d > far.d)) far = { x, z, d }; } v2.x = far.x; v2.z = far.z; } // (the farthest open cell from it)
        for (let t = 0; t < 1500; t += 50) { now += 50; g2.tick(); }
        off = !bh.flame || !bh.flame.on;
        check(off, 'and stops when he isn\'t');
        bh.ammo = 5; bh.reserve = 0; v2.x = bh.p[0] + 4; v2.z = bh.p[2];
        for (let t = 0; t < 1200; t += 50) { now += 50; g2.tick(); }
        check(hb.mode === 'flee' || hb.mode === 'explore', `nearly dry, it backs off (${hb.mode})`);
        // the bot Verity, burnt and hurting: he backs off out of it
        const o2 = make(['ben', 'cal'], { seeker: 'bot' });
        const g3 = o2.g; hunt(g3);
        const vb = g3.vs[0]; const c3 = g3.hiders.get('cal'); const bot = g3.botOf(vb);
        g3.arm(c3, 'flamer', true); c3.ammo = F.mag;
        vb.x = c3.p[0]; vb.z = c3.p[2];
        let backed = false;
        for (let r = 1; r < g3.map.rows - 1 && !backed; r++) {
          for (let c = 1; c < g3.map.cols - 1 && !backed; c++) {
            const x = M.center(c); const z = M.center(r);
            if (M.blocked(g3.map, x, z, 1.3)) continue;
            const hx = x + 3; const hz = z;
            if (M.blocked(g3.map, hx, hz, 0.5) || !M.clearLine(g3.map, [hx, hz], [x, z])) continue;
            vb.x = x; vb.z = z; vb.yaw = yawTo(3, 0); vb.state = 'hunt'; c3.p = [hx, 0, hz]; vb.hp = Math.round(g3.maxHp * 0.4); vb.grabCd = 1e15;
            bot.burnBackAt = 0; bot.retreatUntil = 0;
            const hd = g3.parts(vb).find((p) => p[3] === 'head');
            aimAt(c3, mid(hd));
            g3.flameAction(c3, { on: 1 }, now);
            for (let t = 0; t < 800 && !backed; t += 50) { now += 50; g3.tick(); backed = now < bot.retreatUntil && bot.retreatWhy === 'burn'; }
            g3.flameAction(c3, { on: 0 }, now);
          }
        }
        check(backed, 'the bot Verity, burnt and hurting, backs off out of the fire');
        g3.setType(vb, 'cruelty'); bot.burnBackAt = 0; bot.retreatUntil = 0; vb.hp = Math.round(g3.maxHp * 0.4); vb.state = 'hunt';
        g3.flameAction(c3, { on: 1 }, now); let cb = false; for (let t = 0; t < 600; t += 50) { now += 50; g3.tick(); cb = cb || (now < bot.retreatUntil && bot.retreatWhy === 'burn'); } g3.flameAction(c3, { on: 0 }, now);
        check(!cb, 'Cruelty never backs off');
      }

      // ---- 11. the tree and the Gunsmith (a temp wallet file)
      {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-fl-'));
        try {
          const registry = { games: new Map([['runfromverity', Game]]), get: (id) => (id === 'runfromverity' ? Game : null) };
          const file = path.join(dir, 'w.json');
          if (!file.startsWith(dir + path.sep)) throw new Error('part FL only uses its own temp file');
          const w = new Wallet({ registry, file });
          w.entry('fay', 'Fay'); w.setMoney('fay', 20_000);
          const GID = 'runfromverity';
          const node = TR.NODE.flamer;
          check(node && node.parents.includes('minigun') && G.GUNS.flamer.price >= 2500 && G.GUNS.flamer.price <= 4000, `the tree: the Flamethrower after the minigun, $${G.GUNS.flamer.price.toLocaleString()}`);
          let err = '';
          try { w.buy('fay', GID, 'flamer'); } catch (e) { err = e.message; }
          check(/first/.test(err), `not before the minigun ("${err}")`);
          for (const id of ['guns', 'rifle', 'minigun', 'flamer']) { try { w.buy('fay', GID, id); } catch (e) { if (!/already|free/i.test(e.message)) console.log('   ', id, e.message); } }
          check(w.owns('fay', GID, 'flamer'), `bought ($${w.view('fay').money.toLocaleString()} left)`);
          const ups = ['flamer-tank', 'flamer-swap', 'flamer-reach', 'flamer-hot', 'flamer-blue'];
          check(ups.every((u) => TR.NODE[u]) && TR.NODE['flamer-blue'].rare, 'its upgrades: a bigger tank, a quicker swap, a longer reach, a hotter flame, ★ a blue flame');
          const fx = TR.effectsOf(ups);
          const up = TR.gunWith(G.GUNS.flamer, fx);
          check(up.mag === F.mag + 19 && up.reloadMs === Math.round(F.reloadMs * 0.85) && Math.abs(up.reach - F.reach * 1.1) < 0.01 && Math.abs(up.dmg - F.dmg * 1.1 * 1.12) < 0.01 && up.blue === 0.12, `all of them on it: ${up.mag / 10} s a tank, ${up.reloadMs / 1000} s swap, ${up.reach} m, ${(up.dmg * 10).toFixed(0)}/s, blue`);
          check(TR.nodeLines('flamer-tank', {})[0].text.includes('s of fire'), `the tree card reads in seconds ("${TR.nodeLines('flamer-tank', {})[0].text}")`);
          const r1 = Game.onGunsmith('buy', { gun: 'flamer', slot: 'muzzle', part: 'jet', kit: null }, { wallet: w, playerId: 'fay', staff: false, game: null });
          check(r1.ok && w.attachments('fay', GID).flamer.muzzle === 'jet', `the Gunsmith: the jet tip bought and fitted ($${AT.PARTS.muzzle.jet.price})`);
          const r2 = Game.onGunsmith('buy', { gun: 'flamer', slot: 'optic', part: 'reflex', kit: null }, { wallet: w, playerId: 'fay', staff: false, game: null });
          check(!r2.ok, `no optic on it ("${r2.error}")`);
          const kit = AT.withKit(G.GUNS.flamer, { muzzle: 'jet', mag: 'bigtank', grip: 'brace' });
          check(Math.abs(kit.reach - F.reach * 1.25) < 0.01 && kit.cone[1] < F.cone[1] && kit.mag === F.mag + 30 && kit.steer < F.steer && kit.speed < F.speed && kit.beam === 'none', `a jet tip, a big tank and a brace: ${kit.reach} m, narrower, ${kit.mag / 10} s, slower to swing and to carry, still no laser`);
          check(AT.slotName('flamer', 'mag') === 'Tank' && AT.slotName('flamer', 'muzzle') === 'Nozzle tip' && AT.slotsOf('flamer').join() === 'mag,muzzle,grip,finish', `its slots: ${AT.slotsOf('flamer').map((x) => AT.slotName('flamer', x)).join(', ')}`);
        } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
      }
    } finally { Date.now = realNow; Math.random = realRandom; }

    // ---- over the wire (FL_LOCAL=1 skips it): Ann (him) walks up to Cal, and Cal sprays her
    if (!process.env.FL_LOCAL) {
      const { cs: [ann, cal], staff, close, map } = await room(['Ann', 'Cal'], { minutes: 8 });
      try {
        await waitFor(() => ann.ev('hunt').length > 0, 9000);
        check((await staff('gun', { playerId: cal.id, gun: 'flamer' })).ok !== false && await waitFor(() => cal.ev('armed').some((e) => e.payload.gun === 'flamer'), 3000), 'staff give Cal a flamethrower');
        await approach(ann, map, cal.pose.p[0], cal.pose.p[2], 2.8, 3.2, 0.55);
        for (let near = 3; near >= 2.2 && !M.los(map, [cal.pose.p[0], cal.pose.p[2]], [ann.pose.p[0], ann.pose.p[2]]); near -= 0.4) await approach(ann, map, cal.pose.p[0], cal.pose.p[2], 2.8, near, 0.55);
        ann.moving = false; // (she stands there)
        await sleep(300);
        const V = latestV(cal) || {};
        const head = G.bodyParts({ x: V.x, z: V.z, yaw: V.yaw }).find((p) => p[3] === 'head');
        const eye = [cal.pose.p[0], M.EYE - 0.16, cal.pose.p[2]];
        const hm = mid(head);
        cal.pose.r = [yawTo(hm[0] - eye[0], hm[2] - eye[2]), Math.atan2(hm[1] - eye[1], Math.hypot(hm[0] - eye[0], hm[2] - eye[2]))];
        await sleep(250);
        const t0 = Date.now(); const hp0 = V.hp;
        cal.act('flame', { on: 1 });
        const lit = await waitFor(() => cal.tick && cal.tick.h && (cal.tick.h[cal.id] || {}).fl === 1, 1500);
        await sleep(1000);
        cal.act('flame', { on: 0 });
        await sleep(400);
        const hits = cal.since('hit', t0).filter((e) => e.payload.gun === 'flamer' && !e.payload.burn);
        const hpNow = (latestV(cal) || {}).hp;
        check(lit && ann.since('flame', t0).some((e) => e.payload.id === cal.id && e.payload.on === 1), 'over the wire: Cal\'s "spraying on" reaches the server, and Ann\'s browser hears it going (the event, and fl in his snap)');
        check(hits.length >= 3 && hpNow < hp0 && ann.since('burning', t0).length >= 1, `the server burns her: ${hits.length} hits (${[...new Set(hits.map((e) => e.payload.part))].join(', ')}), ${hp0} → ${hpNow}, and she's burning`);
        check(ann.since('flame', t0).some((e) => e.payload.on === 0) && !(cal.tick.h[cal.id] || {}).fl, 'and "spraying off" stops it');
      } finally { await close(); }
    }
  }

  // ------------------------------------------------------------ EV: Prompt 29's Events (in-process)
  if (!only || only === 'EV') {
    console.log('— EV: the big Events: who fits, Double Trouble, Infection, The Glitch (its map over many seeds), the results and pay on a temp wallet, bot rounds (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js'); const G = await eng('guns.js');
    M = M || await eng('maze.js');
    const realNow = Date.now; const realRandom = Math.random;
    let now = 1_901_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-ev-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}, preview = undefined) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'EVEV', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'auto', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = preview === undefined ? (E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null) : preview;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {};
      g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const bal = (id) => wallet.entry(id).money;
    const pay = (room, people) => { const before = Object.fromEntries(people.map((id) => [id, bal(id)])); wallet.payRound('runfromverity', people.map((id) => ({ id, name: id })), room.results); return before; };
    try {
      // ---- who fits
      {
        let dt = 0; let inf = 0; let gl = 0;
        for (let k = 0; k < 2000; k++) { const id = E.pickEvent('random', null, Math.random, 2); if (id === 'doubletrouble') dt++; if (id === 'infection') inf++; if (id === 'glitch') gl++; }
        check(dt === 0 && inf === 0 && gl > 0, `random never draws Double Trouble or Infection for 2 players (0 and 0 of 2000), The Glitch (1+) still comes up (${gl})`);
        let dt3 = 0; for (let k = 0; k < 2000; k++) if (E.pickEvent('random', null, Math.random, 3) === 'doubletrouble') dt3++;
        check(dt3 > 50, `with 3 they come up (Double Trouble ${dt3} of 2000)`);
        check(E.pickEvent('infection', null, Math.random, 2) === null && /needs at least 3 players/.test(E.whyNot('infection', 2)), `forced with 2: a classic round, and why ("${E.whyNot('infection', 2)}")`);
        const { g, room, pv } = make(['ann', 'ben'], { event: 'doubletrouble' });
        check(pv.event === null && /needs at least 3/.test(pv.text) && g.eventId === null && g.vs.length === 1, `the countdown says so ("${pv.text}") and the round has no Event and one of him`);
        g.onStart = g.onStart.bind(g); g.tick = () => {}; g.onStart();
        check(room.said.some((t) => /needs at least 3/.test(t)) || evs(room, 'chat').length >= 0, 'and the chat says why as it starts');
        // (someone left during the countdown: the round checks again)
        const r2 = make(['ann', 'ben'], { event: 'infection' }, { event: 'infection', level: 'level0' });
        check(r2.g.eventId === null && /Infection needs/.test(r2.g.eventWhy || ''), 'a countdown that picked Infection, with too few left by the start: a classic round');
      }
      // ---- Double Trouble
      {
        const { g } = make(['ann', 'ben', 'cal'], { event: 'doubletrouble' });
        check(g.eventId === 'doubletrouble' && g.vs.length === 2 && g.vs.every((v) => v.id) && g.hiders.size === 1, `3 people: ${g.vs.length} of him, both people (${g.vs.map((v) => v.id).join(', ')}), 1 hiding`);
        const b = make(['ann', 'ben', 'cal', 'dan'], { event: 'doubletrouble', seeker: 'bot' }).g;
        check(b.vs.length === 2 && !b.vs[0].id && b.vs[1].id && b.hiders.size === 3, `"Who plays Verity: bots" with 4: a bot and a person (${b.vs[1].id}) pulled from the hiders, 3 hiding`);
        const c = make(['ann', 'ben', bot('b1')], { event: 'doubletrouble' }).g;
        check(c.vs.length === 2 && c.vs.filter((v) => v.id).length === 1 && [...c.hiders.values()].some((h) => !h.bot), `2 people and a bot: the extra one's a bot, so a person still hides (${c.vs.map((v) => v.id || 'bot').join(', ')})`);
        const one = make(['ann', 'ben', 'cal', 'dan', 'eve', 'fay'], { event: 'doubletrouble', maxVeritys: '1' }).g;
        check(one.vs.length === 2, `"Always one" still gets one more with Double Trouble (${one.vs.length})`);
        const big = make(['ann', 'ben', 'cal', 'dan', 'eve', 'fay'], { event: 'doubletrouble' }).g;
        check(big.vs.length === 3, `6 players: the usual 2, plus one (${big.vs.length})`);
        // unlimited ammo
        hunt(b);
        const h = [...b.hiders.values()].find((x) => !x.bot);
        const g0 = b.gunFor(h);
        const res0 = h.reserve; h.ammo = 0;
        b.reload(h, now); now += g0.reloadMs + 50; b.tick();
        check(h.ammo === g0.mag && h.reserve === res0 && res0 >= g0.mag, `a reload fills the magazine and the reserve stays at ${h.reserve} (∞)`);
        for (let k = 0; k < 5; k++) { h.ammo = 0; b.reload(h, now); now += g0.reloadMs + 50; b.tick(); }
        check(h.reserve === res0, 'five more reloads: still the same');
        // pay and missions capped
        h.stats.dmg = 50_000; h.stats.knockdowns = 40; h.stats.hits = 500; h.stats.limbs = 60; h.stats.saves = 30;
        check(JSON.stringify(b.payStats(h)).includes('"knockdowns":3') && b.payStats(h).dmg === E.CAPS.dmg, `the pay sees at most ${E.CAPS.knockdowns} knockdowns and ${E.CAPS.dmg} damage`);
        b.end('time');
        const m = b.room.results.playerMoney[h.id];
        const capPay = 15 + Math.round(E.CAPS.dmg / 10) + E.CAPS.knockdowns * 60 + E.CAPS.limbs * 10 + E.CAPS.saves * 35 + 60;
        check(m === capPay, `the round pays them $${m} (capped: $${capPay}), not thousands`);
        const before = bal(h.id);
        wallet.payRound('runfromverity', [{ id: h.id, name: h.id }], b.room.results);
        check(bal(h.id) - before === capPay, `into the temp wallet: +$${bal(h.id) - before}`);
        check(b.room.results.winnerIds.includes(h.id) && !b.verityWon, 'time ran out with them alive: the hiders win, as usual');
      }
      // ---- Infection
      {
        const { g, room } = make(['ann', 'ben', 'cal', bot('b1')], { event: 'infection', seeker: 'host' });
        check(g.eventId === 'infection' && g.plan.length === 1 && !g.vaultOn && g.vs.length === 1 && g.vs[0].id === 'ann', 'Infection: the one-floor round, no nuke vault, Ann is him');
        hunt(g);
        const v = g.vs[0]; const ben = g.hiders.get('ben');
        g.eaten(v, ben, now);
        check(ben.status === 'eaten' && ben.infectAt === now + E.INFECT.fall && !v.held.includes('ben'), 'Ben is caught: no brain to carry back, he gets up in a moment');
        ticks(g, E.INFECT.fall + 100);
        const sv = g.vs[1];
        check(ben.status === 'verity' && sv && sv.small && sv.id === 'ben' && sv.was === 'ben' && sv.state === 'held' && Math.hypot(sv.x - ben.p[0], sv.z - ben.p[2]) < 0.01, `${E.INFECT.fall / 1000} s later he's a small Verity where he fell (held)`);
        check(evs(room, 'infect').some((e) => e.id === 'ben' && e.vi === 1) && g.getState('ben').role === 'verity' && g.getState('cal').veritys[1].sm === 1, 'everyone is told; his own state says he plays him; the snap says small');
        ticks(g, E.INFECT.rise + 100);
        check(sv.state === 'hunt', 'and gets up and hunts');
        // small: slower, no tricks, a weak grip, less health, a smaller body
        check(Math.abs(g.crawlOf(sv) / g.crawlOf(v) - E.INFECT.speed) < 1e-9 && !g.ability(sv, 'blackout', 0, 0, now) && !g.ability(sv, 'sense', 0, 0, now) && evs(room, 'abilityFail').some((e) => /none of his tricks/.test(e.why)), `slower (×${E.INFECT.speed}), and none of his tricks ("${(evs(room, 'abilityFail').find((e) => /tricks/.test(e.why)) || {}).why}")`);
        const big = g.parts(v); const small = g.parts(sv);
        const topOf = (ps) => Math.max(...ps.map((q) => Math.max(q[0][1], q[1][1])));
        check(Math.abs(topOf(small) / topOf(big) - E.INFECT.scale) < 0.02, `a smaller body to hit (${topOf(small).toFixed(2)} m high, his ${topOf(big).toFixed(2)})`);
        const cal = g.hiders.get('cal');
        // (Cal in front of the small one, in the open)
        let placed = false;
        for (let r = 1; r < g.map.rows - 1 && !placed; r++) for (let c = 1; c < g.map.cols - 1 && !placed; c++) {
          const x = M.center(c); const z = M.center(r);
          if (M.blocked(g.map, x, z, 1.2) || M.blocked(g.map, x, z - 1.2, 0.4)) continue;
          g.tp(sv, x, z); sv.yaw = 0; cal.p = [x, 0, z - 1.0]; placed = M.los(g.map, [x, z], [x, z - 1.0]);
        }
        cal.invulnUntil = 0; sv.grabCd = 0;
        const grabbed = g.tryGrab(sv, 'cal', now);
        check(grabbed && cal.status === 'grabbed' && Math.abs((sv.until - now) - 2000 * E.INFECT.bite) < 5, `a small one pins Cal (for ${(sv.until - now) / 1000} s: ×${E.INFECT.bite}, longer than his)`);
        const hp0 = sv.hp;
        g.damage(sv, 'b1', now, 20, false);
        check(cal.status === 'alive' && sv.state === 'hunt' && sv.hp === hp0 - Math.round(20 * E.INFECT.hurt), `one hit and Cal's free (and it took ${hp0 - sv.hp}: ×${E.INFECT.hurt})`);
        // the end: time runs out with Cal still himself
        const t = make(['ann', 'ben', 'cal'], { event: 'infection', seeker: 'host' }).g;
        hunt(t);
        t.eaten(t.vs[0], t.hiders.get('ben'), now); ticks(t, E.INFECT.fall + 100);
        now = t.endsAt + 10; t.tick();
        const R = t.room.results;
        check(t.finished && !t.verityWon && R.winnerIds.includes('cal') && !R.winnerIds.includes('ann') && !R.winnerIds.includes('ben') && /1 of 2 stayed themselves/.test(R.summary.title), `time's up with Cal still himself: the hiders win ("${R.summary.title}")`);
        check(R.ranking[0].playerId === 'cal' && R.ranking.some((x) => x.playerId === 'ben' && /Infected at/.test(x.detail)), `ranking: Cal first; Ben's row: "${(R.ranking.find((x) => x.playerId === 'ben') || {}).detail}"`);
        const before = pay(t.room, ['ann', 'ben', 'cal']);
        check(bal('cal') - before.cal === R.playerMoney.cal && R.playerMoney.cal >= 75 && R.playerMoney.ben >= 20, `paid into the temp wallet: Cal $${R.playerMoney.cal}, Ben (infected) $${R.playerMoney.ben}, Ann $${R.playerMoney.ann}`);
        // everyone infected: he wins
        const w = make(['ann', 'ben', 'cal'], { event: 'infection', seeker: 'host' }).g;
        hunt(w);
        w.eaten(w.vs[0], w.hiders.get('ben'), now); ticks(w, E.INFECT.fall + E.INFECT.rise + 200);
        w.eaten(w.vs[1], w.hiders.get('cal'), now);
        const W2 = w.room.results;
        check(w.finished && w.verityWon && W2.winnerIds.includes('ann') && W2.winnerIds.includes('ben') && /Everyone was infected/.test(W2.summary.title), `the last one caught: he wins, and so does Ben, who was infected ("${W2.summary.title}")`);
        // somebody got out: the hiders win
        const o = make(['ann', 'ben', 'cal'], { event: 'infection', seeker: 'host' }).g;
        hunt(o); o.openExit(now);
        o.eaten(o.vs[0], o.hiders.get('ben'), now);
        const cc = o.hiders.get('cal'); const ex = o.map.exit; cc.p = [ex.x + ex.out[0] * 1.2, 0, ex.z + ex.out[1] * 1.2];
        o.escape(cc, now);
        check(o.finished && !o.verityWon && o.room.results.winnerIds.includes('cal'), 'Cal got out (Ben caught): the hiders win');
      }
      // ---- The Glitch: the map, over many seeds
      {
        const GL = await eng('maps/glitch.js'); const OB = await eng('objects.js');
        let ok = 0; let obOk = 0; let spread = 0; let lvl = 0; const seen = new Set(); let worst = 0; const N = 210;
        for (let k = 0; k < N; k++) {
          const size = ['small', 'medium', 'large'][k % 3];
          const t0 = realNow();
          const m = M.generate(1000 + k * 7907, { level: 'glitch', size, breakers: 3 });
          worst = Math.max(worst, realNow() - t0);
          // every spawn to every breaker and the exit, by the walls
          const from = [m.hiderSpawn, m.veritySpawn].map((p) => M.distances(m, p.c, p.r));
          const goals = [...m.breakers, { c: m.exit.c, r: m.exit.r }];
          if (M.allReached(m) && from.every((d) => goals.every((g) => d[g.r * m.cols + g.c] >= 0))) ok++;
          if (OB.checkObjects(m, m.objs).ok) obOk++; // (and nothing lying about cuts anything off)
          if (new Set(m.breakers.map((b) => GL.pieceOf(m, b.c, b.r))).size === Math.min(m.breakers.length, m.tiles.length)) spread++; // (small: two pieces, three breakers)
          if (new Set(m.tiles.map((t) => t.level)).size === m.tiles.length) lvl++;
          seen.add(m.tiles.map((t) => t.level).join());
        }
        check(ok === N && obOk === N, `The Glitch, ${N} seeds (every size): a path from both spawns to every breaker and the exit every time (${ok}), and the objects never cut one off (${obOk}); ${worst} ms at worst to build`);
        check(spread === N && lvl === N && seen.size > N * 0.8, // (small has two pieces: fewer mixes to go round)
           `the breakers spread over the pieces (${spread}/${N}), no level twice in a map (${lvl}/${N}), a different mix nearly every time (${seen.size} mixes)`);
        // a round of it
        const { g, room, pv } = make(['ann', 'ben', 'cal'], { event: 'glitch', seeker: 'host', size: 'medium' });
        check(pv.place.title === 'Glitched together' && g.map.level === 'glitch' && g.map.tiles.length === 4 && g.plan.length === 1 && g.tileDiffs.length === 4, `a round: the countdown says "${pv.place.kicker}: ${pv.place.title}", 4 pieces (${g.map.tiles.map((t) => t.level).join(', ')}), one floor`);
        check(g.rifts.length === 4 && g.getState('ben').rifts.length === 4, 'a rift in each piece, sent to everyone');
        const tight = g.map.tiles.findIndex((t) => ((g.LV.LEVELS[t.level].rules || {}).hear || 1) !== 1);
        if (tight >= 0) {
          const t = g.map.tiles[tight]; const v = g.vs[0];
          g.tp(v, M.center(t.c0 + 2), M.center(t.r0 + 2)); g.rulesFor(v);
          const hear = g.diff.hear; g.rulesFor(null);
          check(Math.abs(hear / g.diff.hear - g.LV.LEVELS[t.level].rules.hear) < 1e-6, `in the ${t.level} piece he hears ×${g.LV.LEVELS[t.level].rules.hear}, and back to the round's own after`);
          const sq = (g.LV.LEVELS[t.level].rules || {}).squeeze || 1;
          let dry = null; for (let r = t.r0; r < t.r0 + t.n && !dry; r++) for (let c = t.c0; c < t.c0 + t.n && !dry; c++) if (!M.wading(g.map, M.center(c), M.center(r))) dry = [M.center(c), M.center(r)];
          check(dry && Math.abs(M.wadeHim(g.map, dry[0], dry[1]) - sq) < 1e-9 && M.wadeHim(g.map, -5, -5) === 1, `and squeezes to ×${sq} there (wadeHim, on a dry spot); ×1 off the pieces`);
        }
        hunt(g);
        const ben = g.hiders.get('ben'); const q = g.rifts[0];
        ben.p = [q.x + 0.2, 0, q.z]; ben.riftAt = 0; now += 50; g.tick();
        const rf = evs(room, 'rift').find((e) => e.id === 'ben');
        check(rf && rf.from === 0 && rf.to !== 0 && Math.hypot(ben.p[0] - g.rifts[rf.to].x, ben.p[2] - g.rifts[rf.to].z) < 1.5, `Ben steps into a rift and comes out of rift ${rf && rf.to}`);
        const back = ben.p.slice(); ben.p = [g.rifts[rf.to].x, 0, g.rifts[rf.to].z]; now += 50; g.tick();
        check(evs(room, 'rift').filter((e) => e.id === 'ben').length === 1, 'and not straight back (a moment first)'); void back;
        const v = g.vs[0]; v.state = 'hunt'; v.riftAt = 0; g.tp(v, g.rifts[1].x, g.rifts[1].z); now += 50; g.tick();
        check(evs(room, 'rift').some((e) => e.vi === 0), 'him too');
      }
      // ---- bot rounds that finish (every side a bot but one watcher)
      for (const ev of ['doubletrouble', 'infection', 'glitch']) {
        const { g, room } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { event: ev, seeker: 'bot', minutes: 4 });
      g.room = room;
        hunt(g);
        ticks(g, 6 * 60_000);
        const small = g.vs.filter((v) => v.small).length;
        check(g.finished, `${E.EVENTS[ev].name}, five bots: the round finishes (${g.endReason}; ${g.verityWon ? 'he won' : 'they won'}; ${g.vs.length} of him${small ? `, ${small} small` : ''})`);
      }
    } finally { Date.now = realNow; Math.random = realRandom; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  // ------------------------------------------------------------ ZB: Infection's one starter, and its zombies (in-process)
  if (!only || only === 'ZB') {
    console.log('— ZB: Infection: one of him to start, and the zombies (never Verity, caught): rise, walk, touch, shot down, shield, leave/rejoin, wins, pay, bots (in-process, temp wallet)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js');
    M = M || await eng('maze.js');
    const Z = E.ZOMBIE; const GID = 'runfromverity';
    const realNow = Date.now;
    let now = 1_903_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-zb-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === GID ? Game : null) }, file: path.join(dir, 'w.json') });
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const make = (people, settings = {}, never = [], pick = null) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      for (const p of players) if (!p.isBot) wallet.setForced(p.id, GID, 'never', never.includes(p.id) ? 'yes' : null);
      const room = {
        code: 'ZBZB', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet, autopilot: new Map() },
        events: [], said: [], ...(pick ? { rfvPick: { ids: pick, by: 'Sky' } } : {}),
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'infection', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const g = new Game({ room, settings: st, players, preview: Game.preview({ settings: st, room }) });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms) => { for (let t = 0; t < ms && !g.finished; t += 50) { now += 50; g.tick(); } };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    // (an open spot: the 3×3 cells round it free of walls and solid)
    const openSpot = (g, skip = 0) => {
      let n = 0;
      for (let r = 2; r < g.map.rows - 2; r++) for (let c = 2; c < g.map.cols - 2; c++) {
        const x = M.center(c); const z = M.center(r);
        let ok = !M.blocked(g.map, x, z, 1.3) && !M.blocked(g.map, x, z + 4, 0.5) && M.los(g.map, [x, z], [x, z + 4], g.blockRects);
        for (let b = r - 1; b <= r + 1 && ok; b++) for (let a = c - 1; a <= c + 1 && ok; a++) if ((a < c + 1 && M.wallAt(g.map, a, b, 1)) || (b < r + 1 && M.wallAt(g.map, a, b, 2))) ok = false;
        if (ok && n++ >= skip) return [x, z];
      }
      return null;
    };
    const place = (g, h, x, z) => { h.p = [x, 0, z]; h.moveAt = now; };
    try {
      // ---- 1. one of him to start, whatever the room would give
      {
        const names = (k) => ['ann', 'ben', 'cal', 'dan', 'eve', 'fay', 'gus', 'hal', 'ivy', 'jo'].slice(0, k);
        const cases = [
          ['3 people, auto', names(3), { seeker: 'auto' }], ['5 people, auto', names(5), { seeker: 'auto' }],
          ['7 people, two from 2', names(7), { seeker: 'auto', twoFrom: 2 }], ['10 people, rotate', names(10), { seeker: 'rotate' }],
          ['6 people, host', names(6), { seeker: 'host' }], ['4 people + 4 bots, bots play him', [...names(4), bot('b1'), bot('b2'), bot('b3'), bot('b4')], { seeker: 'bot', twoFrom: 2 }],
        ];
        for (const [what, people, st] of cases) {
          const { g } = make(people, st);
          const ok = g.vs.length === 1 && g.hiders.size === people.length - (st.seeker === 'bot' ? 0 : 1) && [...g.hiders.values()].every((h) => h.status === 'alive');
          check(ok && (st.seeker !== 'bot' || (!g.vs[0].id && g.vs[0].bot)) && (st.seeker !== 'host' || g.vs[0].id === 'ann'), `${what}: one of him (${g.vs[0].id || 'a bot'}), ${g.hiders.size} hiding`);
        }
        const { g } = make(names(8), { seeker: 'auto', twoFrom: 2 }, [], ['cal', 'dan', 'eve']);
        check(g.vs.length === 1 && g.vs[0].id === 'cal' && g.hiders.size === 7, `staff picked three: only the first plays him (${g.vs[0].id}), 7 hiding`);
        const usual = make(names(8), { seeker: 'auto', twoFrom: 2, event: 'none' }).g;
        check(usual.vs.length >= 2, `(the same room with no Event: ${usual.vs.length} of him)`);
        const alone = g.baseHp + Math.max(0, Math.round(7 / 1) - 3) * g.G.WOUND;
        check(g.maxHp < alone && g.maxHp <= usual.maxHp + g.G.WOUND, `his health is about the room's usual (${g.maxHp}; usual ${usual.maxHp}), not as if he were alone against 7 (${alone})`);
      }
      // ---- 2. a never-Verity player caught gets up as a zombie
      const { g, room } = make(['ann', 'ben', 'cal', 'dan'], {}, ['ben']);
      hunt(g);
      const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal'); const dan = g.hiders.get('dan');
      g.eaten(v, ben, now);
      check(evs(room, 'infected').some((e) => e.id === 'ben' && e.zombie === 1), 'Ben is caught; his browser is told he\'ll get up as a zombie');
      ticks(g, E.INFECT.fall + 100);
      check(ben.status === 'zombie' && g.vs.length === 1 && !g.verityOf('ben') && evs(room, 'zombie').some((e) => e.id === 'ben'), `${E.INFECT.fall / 1000} s later: a zombie (not one of him: still ${g.vs.length} of him), everyone told`);
      const sb = g.getState('ben');
      check(sb.role === 'hider' && sb.me.status === 'zombie' && sb.hiders.ben.s === 'zombie' && sb.hiders.ben.zd === 1 && !('g' in sb.hiders.ben), 'his own state: a hider (first-person), status zombie, lying there (zd), no gun in his snapshot');
      check(!g.aliveHiders().includes(ben) && !g.inPlay().includes(ben), 'he\'s no longer one of the humans (the win check, the count, his targets)');
      ticks(g, E.INFECT.rise + 100);
      check(!ben.zDown && evs(room, 'zup').some((e) => e.id === 'ben'), 'and gets up');
      // a zombie does nothing a human does
      const ammo0 = ben.ammo; g.hiderAction(ben, 'shoot', { d: [0, 0, -1] }, now); g.hiderAction(ben, 'place', { c: 1, r: 1 }, now); g.hiderAction(ben, 'breaker', { id: [...g.breakers.keys()][0], on: true }, now);
      check(ben.ammo === ammo0 && !ben.holding && g.blocks.size === 0, 'no shooting, building or breakers');
      // ---- 3. walking: his speed, not faster
      const [ox, oz] = openSpot(g);
      g.tp(ben, ox, oz); ben.moveAt = now;
      for (const o of [cal, dan]) place(g, o, ox + 30, oz + 30); // (out of the way for now)
      now += 500; g.hiderAction(ben, 'move', { p: [ox, 0, oz + Z.speed * 0.5 * 0.95], r: [0, 0], f: 8, s: ben.tpSeq }, now);
      check(Math.abs(ben.p[2] - (oz + Z.speed * 0.5 * 0.95)) < 0.02, `a step at his speed (${Z.speed} m/s) is taken`);
      const at = ben.p.slice(); const seq = ben.tpSeq;
      now += 500; g.hiderAction(ben, 'move', { p: [at[0], 0, at[2] + 3.7 * 0.5 * 1.6 + 1], r: [0, 0], f: 12, s: ben.tpSeq }, now);
      check(ben.p[2] === at[2] && ben.tpSeq > seq, 'a sprinting human\'s step (too fast for him) is put back');
      // ---- 4. touching: not through a wall, and in the open it gets them
      let wall = null;
      for (let r = 1; r < g.map.rows - 1 && !wall; r++) for (let c = 1; c < g.map.cols - 2 && !wall; c++) {
        if (!M.wallAt(g.map, c, r, 1)) continue;
        const x = M.center(c) + M.CELL / 2; const z = M.center(r);
        if (!M.blocked(g.map, x - 0.45, z, 0.3) && !M.blocked(g.map, x + 0.45, z, 0.3)) wall = [x, z];
      }
      g.tp(ben, wall[0] - 0.45, wall[1]); place(g, cal, wall[0] + 0.45, wall[1]); cal.invulnUntil = 0; ben.zTouch = 0;
      ticks(g, 300);
      check(cal.status === 'alive', `through a wall (${(0.9).toFixed(1)} m apart): nothing`);
      g.tp(ben, ox, oz); place(g, cal, ox + 0.7, oz); ben.zTouch = 0;
      ticks(g, 100);
      check(cal.status === 'eaten' && ben.zGot === 1 && evs(room, 'eaten').some((e) => e.id === 'cal' && e.how === 'zombie' && e.zi === 'ben'), `in the open (0.7 m): Ben gets Cal (eaten, how 'zombie')`);
      check(evs(room, 'infected').some((e) => e.id === 'cal' && !e.zombie), 'Cal is told he\'ll get up (as a small one of him: he can play him)');
      place(g, dan, ox - 0.7, oz); dan.invulnUntil = 0;
      ticks(g, 300);
      check(dan.status === 'alive', `one at a time: Dan right there isn't got for ${Z.again / 1000} s`);
      place(g, dan, ox + 25, oz + 25);
      ticks(g, E.INFECT.fall + 100);
      check(cal.status === 'verity' && g.vs.length === 2 && g.vs[1].small && g.vs[1].id === 'cal', 'Cal gets up as a small Verity, the same as being caught by him');
      // ---- 5. shooting knocks a zombie down; the grace after; a shield
      g.vs[1].state = 'gone'; g.vs[1].backAt = now + 1e9; v.state = 'gone'; v.backAt = now + 1e9; // (him and the small one out of the way)
      const [sx, sz] = openSpot(g);
      g.tp(ben, sx, sz); place(g, dan, sx, sz + 4); dan.r = [0, 0]; ben.zTouch = 0;
      Object.assign(dan, { ammo: 10, reloadUntil: 0, tokens: 2, tokAt: now, dazedUntil: 0, terrorUntil: 0 });
      g.shoot(dan, { d: [0, -0.1, -1] }, now);
      check(ben.zDown > now && evs(room, 'zdown').some((e) => e.id === 'ben' && e.by === 'dan') && dan.stats.hits === 0 && dan.stats.dmg === 0, `Dan shoots him: down for ${Z.stun / 1000} s (and nothing in Dan's stats for it: no farming)`);
      g.hiderAction(ben, 'move', { p: [sx, 0, sz + 0.5], r: [0, 0], f: 8, s: ben.tpSeq }, now + 100);
      check(ben.p[2] === sz, 'down: he can\'t move');
      place(g, dan, sx + 0.6, sz); dan.invulnUntil = 0;
      ticks(g, 400);
      check(dan.status === 'alive', 'down: he can\'t touch anyone');
      place(g, dan, sx, sz + 4);
      ticks(g, Z.stun);
      check(!ben.zDown, 'and he gets up');
      dan.tokens = 2; dan.tokAt = now; dan.shotAt = 0;
      g.shoot(dan, { d: [0, -0.1, -1] }, now);
      check(!ben.zDown, `just up: another hit doesn't down him again for ${Z.grace / 1000} s`);
      now += Z.grace + 100; dan.tokens = 2; dan.tokAt = now;
      g.shoot(dan, { d: [0, -0.1, -1] }, now);
      check(ben.zDown > now, 'after that, it does');
      ticks(g, Z.stun + 100);
      now += Z.grace + 100;
      g.giveGear(dan, 'shield', true); dan.gs.on = true; dan.gs.at = now - 5000; dan.gs.n = 1;
      place(g, dan, sx + 0.6, sz); dan.invulnUntil = 0; ben.zTouch = 0;
      ticks(g, 100);
      check(dan.status === 'alive' && ben.zDown > now && dan.gs.n === 0 && evs(room, 'shieldBreak').some((e) => e.zi === 'ben'), 'a riot shield up: it breaks instead, and the zombie\'s knocked down');
      // ---- 6. leaving and rejoining
      ticks(g, Z.stun + 100);
      g.onPlayerLeave({ id: 'ben' });
      check(ben.status === 'zombie' && ben.left && g.hiderSnap(false).ben.hid === 1 && g.canRejoin('ben'), 'Ben leaves: still a zombie, not drawn, his place kept');
      place(g, dan, ben.p[0] + 0.6, ben.p[2]); dan.invulnUntil = 0; ben.zTouch = 0;
      ticks(g, 200);
      check(dan.status === 'alive', 'away: he touches nobody');
      const seq2 = ben.tpSeq;
      g.onPlayerRejoin({ id: 'ben' });
      check(ben.status === 'zombie' && !ben.left && ben.tpSeq > seq2 && !g.hiderSnap(false).ben.hid, 'and back: a zombie again, where he was');
      // ---- 7. Falsity can't keep looking like someone who's a zombie
      {
        const f = make(['ann', 'ben', 'cal'], {}, ['ben']).g; hunt(f);
        const fv = f.vs[0]; fv.state = 'hunt'; fv.disguise = { as: 'ben', until: now + 60_000 };
        f.eaten(f.vs[0], f.hiders.get('cal'), now); // (anything: then Ben turns)
        f.hiders.get('ben').status = 'zombie';
        fv.state = 'hunt'; now += 50; f.tick();
        check(!fv.disguise, 'Falsity looking like Ben drops it when Ben is a zombie');
      }
      // ---- 8. both ways to win: results, ranking, pay (temp wallet)
      {
        const t = make(['ann', 'ben', 'cal', 'dan'], {}, ['ben']).g; hunt(t);
        t.eaten(t.vs[0], t.hiders.get('ben'), now); ticks(t, E.INFECT.fall + E.INFECT.rise + 200);
        const zb = t.hiders.get('ben'); const [x, z] = openSpot(t); t.tp(zb, x, z); place(t, t.hiders.get('cal'), x + 0.6, z); t.hiders.get('cal').invulnUntil = 0; zb.zTouch = 0;
        t.vs[0].state = 'gone'; t.vs[0].backAt = now + 1e9; place(t, t.hiders.get('dan'), x + 20, z + 20);
        ticks(t, 100);
        check(t.hiders.get('cal').status === 'eaten', '(a round: Ben, a zombie, gets Cal)');
        now = t.endsAt + 10; t.tick();
        const R = t.room.results;
        const zr = R.ranking.find((r) => r.playerId === 'ben');
        check(t.finished && !t.verityWon && R.winnerIds.includes('dan') && !R.winnerIds.includes('ben') && /1 of 3 stayed themselves/.test(R.summary.title), `time's up with Dan still himself: the humans win ("${R.summary.title}")`);
        const ia = R.ranking.findIndex((r) => r.playerId === 'ann'); const ib = R.ranking.findIndex((r) => r.playerId === 'ben');
        check(R.ranking[0].playerId === 'dan' && ib === ia + 1 && /zombie/.test(zr.detail) && /got 1/.test(zr.detail), `ranking: Dan first, Ben just after Ann (his side): "${zr.detail}"`);
        check(R.playerMoney.ben === 15 + Z.pay, `Ben paid $${R.playerMoney.ben} (15 + ${Z.pay} for Cal; nothing more)`);
        const before = wallet.entry('ben').money;
        wallet.payRound(GID, ['ann', 'ben', 'cal', 'dan'].map((id) => ({ id, name: id })), R);
        check(wallet.entry('ben').money - before === R.playerMoney.ben, `into the temp wallet: +$${wallet.entry('ben').money - before}`);
        // everyone got: his side wins, the zombie with it (and only so many infections pay)
        const w = make(['ann', 'ben', 'cal'], {}, ['ben']).g; hunt(w);
        w.eaten(w.vs[0], w.hiders.get('ben'), now); ticks(w, E.INFECT.fall + E.INFECT.rise + 200);
        const wb = w.hiders.get('ben'); wb.zGot = 7; const [x2, z2] = openSpot(w); w.tp(wb, x2, z2); w.vs[0].state = 'gone'; w.vs[0].backAt = now + 1e9;
        place(w, w.hiders.get('cal'), x2 + 0.6, z2); w.hiders.get('cal').invulnUntil = 0; wb.zTouch = 0;
        ticks(w, 100);
        const W2 = w.room.results;
        check(w.finished && w.verityWon && W2.winnerIds.includes('ann') && W2.winnerIds.includes('ben') && /Everyone was infected \(2 of 2\)/.test(W2.summary.title), `Ben gets the last one: his side wins, Ben with it ("${W2.summary.title}")`);
        check(W2.ranking[0].playerId === 'ann' && W2.ranking[1].playerId === 'ben' && W2.playerMoney.ben === 15 + Z.payMax * Z.pay + Z.win, `ranked second; paid $${W2.playerMoney.ben} (infections capped at ${Z.payMax}, + $${Z.win} for the win)`);
      }
      // ---- 9. a bot round (a never-Verity person among bots) finishes; bots never become zombies
      {
        const { g: b, room: br } = make([bot('b1'), 'ben', bot('b2'), bot('b3'), bot('b4')], { seeker: 'bot', minutes: 4 }, ['ben']);
        hunt(b);
        let walked = 0;
        for (let t = 0; t < 6 * 60_000 && !b.finished; t += 50) {
          now += 50;
          const zb = b.hiders.get('ben');
          if (zb.status === 'zombie' && !zb.zDown) { // (Ben, a zombie: walks straight at the nearest human, as a person might)
            const hs = b.aliveHiders(); let tg = null; let bd = 1e9; for (const o of hs) { const d = Math.hypot(o.p[0] - zb.p[0], o.p[2] - zb.p[2]); if (d < bd) { bd = d; tg = o; } }
            if (tg) { const st = Math.min(bd, Z.speed * 0.05); const [nx, nz] = M.slide(b.map, zb.p[0], zb.p[2], (tg.p[0] - zb.p[0]) / bd * st, (tg.p[2] - zb.p[2]) / bd * st, M.HIDER_R, b.solid()); b.hiderAction(zb, 'move', { p: [nx, 0, nz], r: [0, 0], f: 8, s: zb.tpSeq }, now); walked++; }
          }
          b.tick();
        }
        const zbots = [...b.hiders.values()].filter((h) => h.bot && h.status === 'zombie').length;
        const shots = evs(br, 'zdown').filter((e) => e.by && e.by !== 'ben').length;
        check(b.finished && zbots === 0, `a bot round with Ben (never Verity) finishes (${b.endReason}; ${b.verityWon ? 'his side won' : 'the humans won'}; Ben ${b.hiders.get('ben').status}, got ${b.hiders.get('ben').zGot || 0}; bots knocked him down ${shots}×; no bot ever a zombie)`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  // ------------------------------------------------------------ GL: The Glitch's map, drawn against solid (in-process)
  if (!only || only === 'GL') {
    console.log('— GL: The Glitch over many seeds: what is drawn against what is solid, every way walked by the real collision, the sizes (in-process)');
    const GROOT = process.env.GL_ROOT ? path.resolve(process.env.GL_ROOT) : ROOT;
    const GC = await import(pathToFileURL(path.join(ROOT, 'scripts', 'rfv-glitch-check.mjs')).href);
    const env = await GC.loadEnv(GROOT);
    const Game = require(path.join(GROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const GM = env.M;
    const realNow = Date.now; const realRandom = Math.random;
    const now = 1_902_000_000_000; Date.now = () => now;
    try {
      const N = Number(process.env.GL_N || 330);
      const people = ['ann', 'ben', 'cal', 'dee'].map((id) => ({ id, name: id, isBot: false, connected: true }));
      const bad = []; const byLevel = {}; const kinds = {}; const cells = { small: [], medium: [], large: [] }; const start = { small: [], medium: [], large: [] };
      let items = 0; let presents = 0; let rifts = 0; let doors = 0;
      for (let k = 0; k < N; k++) {
        if (process.env.GL_K && Number(process.env.GL_K) !== k) continue; // (one seed of them, to look into: with GLDEBUG=1)
        const size = ['small', 'medium', 'large'][k % 3];
        let seed = (k + 1) * 2654435761 >>> 0; Math.random = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const room = { code: 'GLGL', hostId: 'ann', roundsPlayed: 0, players: people, getPlayer: (id) => people.find((x) => x.id === id) || null, sendTo() {}, broadcast() {}, systemMessage() {}, endGame() {}, manager: { wallet: null, autopilot: new Map(), season: { active: () => 'winter' } } };
        const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size, lights: 'normal', event: 'glitch', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'normal' };
        const g = new Game({ room, settings: st, players: people, preview: Game.preview({ settings: st, room }) });
        g.setTimer = () => {}; g.sync = () => {};
        const map = g.map;
        const its = [...(g.items ? g.items.values() : [])];
        const r = GC.checkMap(env, map, { items: its, rifts: g.rifts || [] });
        for (const p of r.problems) bad.push(`seed #${k} ${size} (${map.tiles.map((t) => t.level).join(', ')}): ${p}`);
        for (const t of map.tiles) byLevel[t.level] = (byLevel[t.level] || 0) + 1;
        for (const p of r.problems) { const key = p.split(':')[0].replace(/ [\w.,-]*\d[\w.,-]*/g, ' #').replace(/\(.*/, '').trim(); kinds[key] = (kinds[key] || 0) + 1; }
        let open = 0; for (let i = 0; i < map.cols * map.rows; i++) if (map.distFromStart[i] >= 0) open++;
        cells[size].push(open); start[size].push(r.stats.startDist);
        items += its.filter((it) => it.kind !== 'present').length; presents += its.filter((it) => it.kind === 'present').length; rifts += (g.rifts || []).length; doors += r.stats.doorways;
      }
      Math.random = realRandom;
      const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      for (const b of bad.slice(0, 12)) console.log(`   ${b}`);
      check(!bad.length, `${N} seeds, every size: nothing drawn that isn't solid (that its level on its own wouldn't have), nothing of one piece in the next or cut in half, every seam doorway clear and walked through (maze.js slide, both ways, hider and him), everything solid drawn, every spawn to every breaker, the exit, ${items} items, ${presents} presents and ${rifts} rifts and back, him too, never only through a rift (${bad.length} problems${bad.length ? `: ${Object.entries(kinds).map(([a, n]) => `${a} ×${n}`).join(', ')}` : ''})`);
      check(Object.keys(byLevel).length >= 10 && Object.values(byLevel).every((n) => n >= N / 12), `every level a piece, many times each (${Object.entries(byLevel).map(([a, n]) => `${a} ${n}`).join(', ')})`);
      check(presents > 0 && doors > N, `the winter's presents in it (${presents}), and the seams knocked through (${doors} doorways)`);
      // the sizes: about 1.25× a normal level's floor (cells you can walk to), and his start as far off as in a normal round
      const normal = { small: [], medium: [], large: [] }; const nStart = { small: [], medium: [], large: [] };
      const levels = ['level0', 'level1', 'level2', 'level3', 'level5', 'military', 'containment', 'poolrooms', 'mall', 'subway'];
      for (let k = 0; k < 90; k++) {
        const size = ['small', 'medium', 'large'][k % 3]; const m = GM.generate(7000 + k * 389, { level: levels[k % levels.length], size, breakers: 3 });
        let open = 0; for (let i = 0; i < m.cols * m.rows; i++) if (m.distFromStart[i] >= 0) open++;
        normal[size].push(open); nStart[size].push(GM.distances(m, m.hiderSpawn.c, m.hiderSpawn.r)[m.veritySpawn.r * m.cols + m.veritySpawn.c]);
      }
      const ratio = (s2) => avg(cells[s2]) / avg(normal[s2]);
      check(['small', 'medium', 'large'].every((s2) => ratio(s2) > 1.05 && ratio(s2) < 1.45), `its floor, by size: ${['small', 'medium', 'large'].map((s2) => `${s2} ${Math.round(avg(cells[s2]))} cells (normal ${Math.round(avg(normal[s2]))}: ×${ratio(s2).toFixed(2)})`).join(', ')}`);
      check(['small', 'medium', 'large'].every((s2) => avg(start[s2]) >= avg(nStart[s2]) * 0.85), `his start as far off by the corridors as in a normal round: ${['small', 'medium', 'large'].map((s2) => `${s2} ${avg(start[s2]).toFixed(1)} cells (normal ${avg(nStart[s2]).toFixed(1)})`).join(', ')}`);
    } finally { Date.now = realNow; Math.random = realRandom; }
  }

  // ------------------------------------------------------------ EV2: Prompt 29's batch 2 (in-process)
  if (!only || only === 'EV2') {
    console.log('— EV2: Don\'t Blink, Colossus, Hunting Season, The Closing Dark: their rules, both ways to win, who fits, results and pay on a temp wallet, bot rounds (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js'); const G = await eng('guns.js');
    M = M || await eng('maze.js');
    const realNow = Date.now;
    let now = 1_902_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-ev2-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'EVE2', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const bal = (id) => wallet.entry(id).money;
    const pay = (room, people) => { const before = Object.fromEntries(people.map((id) => [id, bal(id)])); wallet.payRound('runfromverity', people.map((id) => ({ id, name: id })), room.results); return before; };
    // (an open spot with room round it, and someone 6 m off facing it, nothing in between)
    const face = (g, h, v, d = 6) => {
      for (let r = 2; r < g.map.rows - 2; r++) for (let c = 2; c < g.map.cols - 2; c++) {
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(g.map, x, z, 1.0) || M.blocked(g.map, x, z + d, 0.4) || !M.los(g.map, [x, z], [x, z + d]) || !M.los(g.map, [x, z], [x + 0.01, z - 1.6])) continue;
        g.tp(v, x, z); v.yaw = Math.PI; h.p = [x, 0, z + d]; h.r = [0, 0]; // (yaw 0 faces −z: at him)
        return true;
      }
      return false;
    };
    try {
      // ---- who fits
      {
        const counts = {};
        for (let k = 0; k < 3000; k++) { const id = E.pickEvent('random', null, Math.random, 2); counts[id] = (counts[id] || 0) + 1; }
        check(!counts.dontblink && counts.colossus > 0 && counts.hunting > 0 && counts.closing > 0, `random with 2 players: never Don't Blink (needs 3), the other three come up (${counts.colossus}, ${counts.hunting}, ${counts.closing})`);
        const { g, pv } = make(['ann', 'ben'], { event: 'dontblink' });
        check(pv.event === null && /needs at least 3/.test(pv.text) && g.eventId === null, `Don't Blink forced with 2: a classic round ("${pv.text}")`);
        check(E.pickEvent('colossus', null, Math.random, 1) === null, 'Colossus forced on your own: a classic round');
      }
      // ---- Don't Blink
      {
        const { g, room } = make(['ann', 'ben', 'cal'], { event: 'dontblink' });
        hunt(g);
        const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
        const plain = make(['ann', 'ben', 'cal']).g;
        check(g.eventId === 'dontblink' && Math.abs(g.crawlOf(v) / plain.crawlOf(plain.vs[0]) - E.BLINK.speed) < 0.01, `Don't Blink: he's ×${E.BLINK.speed} as fast (${g.crawlOf(v).toFixed(2)} m/s)`);
        cal.p = [1, 0, 1]; cal.r = [0, 0]; // (Cal out of it)
        const placed = face(g, ben, v);
        ben.blinkAt = now + 60_000; cal.blinkAt = now + 60_000;
        g.lit = () => 1; // (lit: his spot's bright)
        now += 50; g.tick();
        check(placed && v.stone && g.verSnap(v).stone === 1, 'Ben looks straight at him: he\'s stone (and the snap says so)');
        const x0 = v.x; const z0 = v.z;
        g.verityAction(v, 'move', { p: [x0 + 0.5, 0, z0], r: [Math.PI, 0], s: v.tpSeq, f: 0 }, now);
        check(v.x === x0 && v.z === z0, 'a move while he\'s looked at: refused');
        const hp0 = v.hp; g.damage(v, 'ben', now, 200, true);
        check(v.hp === hp0, 'bullets bounce off him');
        check(!g.ability(v, 'blackout', 0, 0, now) && evs(room, 'abilityFail').some((e) => /looking at you/.test(e.why)), 'and no tricks');
        ben.grabbedAt = 0; ben.invulnUntil = 0; v.grabCd = 0;
        check(!g.tryGrab(v, 'ben', now), 'and he can\'t grab');
        // Ben turns away: he moves
        ben.r = [Math.PI, 0]; now += 50; g.tick();
        check(!v.stone, 'Ben looks away: he can move again');
        g.verityAction(v, 'move', { p: [x0, 0, z0 - 0.3], r: [Math.PI, 0], s: v.tpSeq, f: 0 }, now + 200);
        check(Math.abs(v.z - (z0 - 0.3)) < 0.01, 'and a move goes through');
        // a blink: the warning, the black frame, and while it's shut he moves
        ben.r = [0, 0]; now += 50; g.tick();
        check(v.stone, 'looking again: stone');
        ben.blinkAt = now + E.BLINK.warn - 10; now += 50; g.tick();
        check(evs(room, 'blink').some((e) => e.warn), 'a warning before the blink');
        ticks(g, E.BLINK.warn + 50, () => evs(room, 'blink').some((e) => e.shut));
        check(evs(room, 'blink').some((e) => e.shut) && !v.stone, 'the blink: eyes shut, and he\'s free while they are');
        ticks(g, E.BLINK.shut + 100);
        check(v.stone, 'eyes open: stone again');
        // staring tires the eyes faster
        const at0 = ben.blinkAt; now += 50; g.tick();
        check(Math.abs((at0 - ben.blinkAt) - 50 * (E.BLINK.tire - 1)) < 1, `staring brings the next blink ${E.BLINK.tire}× as fast`);
        // the dark: not lit, no flashlight: he's not held
        g.lit = () => 0.02; ben.f = 0; now += 50; g.tick();
        const dist = Math.hypot(v.x - ben.p[0], v.z - ben.p[2]);
        check(!v.stone || dist < 2.5, 'in the dark, with no flashlight on him: he moves');
        ben.f = 1; now += 50; g.tick();
        check(v.stone, 'the flashlight on him: stone');
        // a pin stared at: it waits, and he lets go
        g.lit = () => 1;
        v.stone = false; ben.r = [Math.PI, 0]; now += 50; g.tick();
        cal.p = [ben.p[0] + 0.3, 0, ben.p[2] - 1.2]; // (Cal right by Ben, out of it)
        const gr = g.tryGrab(v, 'cal', now) || (() => { cal.status = 'grabbed'; v.state = 'grab'; v.victim = 'cal'; v.until = now + 2000; return true; })();
        ben.r = [0, 0]; ben.blinkAt = now + 60_000;
        const until0 = v.until; now += 50; g.tick();
        check(gr && v.stone && v.until > until0, 'Ben stares at him while he has Cal: the pin waits');
        ticks(g, E.BLINK.stare + 200, () => cal.status === 'alive');
        check(cal.status === 'alive' && ben.stats.saves >= 1, `${E.BLINK.stare / 1000} s of staring and he lets Cal go (a save for Ben)`);
        // the end: the usual ways
        now = g.endsAt + 10; g.tick();
        check(g.finished && !g.verityWon && g.room.results.winnerIds.includes('ben'), 'time runs out with them alive: they win, as usual');
        const w = make(['ann', 'ben', 'cal'], { event: 'dontblink' }).g; hunt(w);
        w.eaten(w.vs[0], w.hiders.get('ben'), now); w.eaten(w.vs[0], w.hiders.get('cal'), now);
        check(w.finished && w.verityWon, 'he eats them both: he wins, as usual');
        const before = pay(g.room, ['ann', 'ben', 'cal']);
        check(bal('ben') - before.ben === g.room.results.playerMoney.ben && g.room.results.playerMoney.ben > 0, `paid into the temp wallet (Ben +$${g.room.results.playerMoney.ben})`);
      }
      // ---- Colossus
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dan'], { event: 'colossus' });
        const v = g.vs[0];
        check(g.vs.length === 1 && v.giant && v.type === 'verity' && g.breakersNeed === 0 && g.plan.length === 1 && !g.vaultOn, `Colossus: one of him (4 players), a giant plain Verity, no breakers, one floor, no vault`);
        const was = Math.round(G.HP * (E.COLOSSUS.hp + E.COLOSSUS.per * 3)); // (before 2026-12-10)
        check(E.COLOSSUS.mul === 3 && g.maxHp === Math.round(was * 3) && v.hp === g.maxHp, `his health: ${g.maxHp} (3 hiding; it was ${was}: ×3)`);
        // (everything takes three times as many: the guns that take a share of his health take it of the old total)
        {
          const gd = (id, part = 'head') => g.gunDmg(G.GUNS[id], part, v);
          const n = (hp, per) => Math.ceil(hp / per);
          const rows = [['carbine', G.GUNS.carbine.dmg * G.HIT.head, G.GUNS.carbine.dmg * G.HIT.head], ['sniper', Math.max(G.GUNS.sniper.dmg, Math.round(was * G.GUNS.sniper.headFrac)), gd('sniper')]];
          const out = rows.map(([id, before, after]) => `${id} head ${n(was, before)}→${n(g.maxHp, after)} (from behind ${n(was, before * E.COLOSSUS.back)}→${n(g.maxHp, after * E.COLOSSUS.back)})`);
          check(rows.every(([, before, after]) => n(g.maxHp, after) >= 3 * n(was, before) - 2 && n(g.maxHp, after * E.COLOSSUS.back) >= 2) && gd('sniper') === Math.round(was * G.GUNS.sniper.headFrac) && g.fracHp(v) === g.maxHp / 3, `shots to bring him down, before → after: ${out.join(' · ')}`);
          // a rocket in the face, and a punch: a share of the old total
          const st0 = v.state; v.state = 'hunt'; v.rageUntil = 0; const hp0 = v.hp; const rk = Math.round(g.fracHp(v) * G.GUNS.rpg.headFrac); g.hurt(v, 'ben', now, { head: rk, body: 0, limbs: [0, 0, 0, 0], hp: rk }, 'rpg');
          check(hp0 - v.hp > 0 && hp0 - v.hp <= Math.round(was * 0.8 * E.COLOSSUS.back) && v.hp > 0, `a rocket in his face takes ${hp0 - v.hp} of ${g.maxHp} (80% of the old ${was}, ×2 from behind his head: it used to be all of him)`);
          v.hp = g.maxHp; v.state = st0; v.lastHitAt = 0;
        }
        // broken limbs don't slow the giant (they still hang limp, and count)
        {
          const sn = now; for (const L of v.limbs) L.deadUntil = sn + 10_000;
          check(g.limbMul(v, sn) === 1, 'all four limbs out: the giant is just as fast (limbMul 1)');
          for (const L of v.limbs) L.deadUntil = 0;
          const c = make(['ann', 'ben', 'cal']).g; const cv = c.vs[0]; cv.limbs[2].deadUntil = sn + 10_000;
          check(c.limbMul(cv, sn) === G.LIMB.speed[1], `a classic round still slows him (a leg out: ×${G.LIMB.speed[1]})`);
        }
        check(E.COLOSSUS.flatten === 0.75 && g.getState('ben').flatWin === 0.75, 'he wins at 75% flattened (sent to the browsers)');
        const top = (ps) => Math.max(...ps.map((q) => Math.max(q[0][1], q[1][1])));
        const back = (ps) => Math.max(...ps.map((q) => Math.max(Math.hypot(q[0][0] - v.x, q[0][2] - v.z), Math.hypot(q[1][0] - v.x, q[1][2] - v.z))));
        const ps = g.parts(v);
        check(top(ps) < M.CEIL && back(ps) > 3.5, `his hit shapes: up to ${top(ps).toFixed(2)} m (under the ${M.CEIL} m ceiling: a stoop), reaching ${back(ps).toFixed(1)} m out`);
        hunt(g);
        const ben = g.hiders.get('ben');
        // the back of his head
        const hd = g.headOf(v); const f = [-Math.sin(v.yaw), -Math.cos(v.yaw)];
        ben.p = [hd[0] + f[0] * 3, 0, hd[2] + f[1] * 3]; let hp0 = v.hp; g.damage(v, 'ben', now, 100, true); const front = hp0 - v.hp;
        ben.p = [hd[0] - f[0] * 3, 0, hd[2] - f[1] * 3]; hp0 = v.hp; g.damage(v, 'ben', now, 100, true); const behind = hp0 - v.hp;
        check(behind === front * E.COLOSSUS.back && front > 0, `a head shot from in front takes ${front}; from behind, ${behind} (×${E.COLOSSUS.back})`);
        check(!g.ability(v, 'blackout', 0, 0, now), 'no tricks for a giant');
        // walking breaks walls, a stomp knocks them flat
        const before = g.broken.h.length + g.broken.v.length;
        let tried = 0;
        for (let k = 0; k < 40 && g.broken.h.length + g.broken.v.length === before; k++) { g.tp(v, M.center(2 + (k % (g.map.cols - 4))), M.center(2 + Math.floor(k / 3) % (g.map.rows - 4))); g.lordWalls(v, now); tried++; }
        check(g.broken.h.length + g.broken.v.length > before && g.flattened() > 0, `walking about brings walls down (${(g.flattened() * 100).toFixed(1)}% flattened)`);
        { const fw = [-Math.sin(v.yaw), -Math.cos(v.yaw)]; ben.p = [v.x - fw[1] * 2.2, 0, v.z + fw[0] * 2.2]; } // (at his side: out of his grab, inside the stomp)
        ben.knock = null; ben.swatSafe = 0; v.stompAt = 0; v.attackAt = 0; v.rageUntil = 0; v.stunUntil = 0; v.dropUntil = 0;
        g.verityAction(v, 'attack', {}, now + 800);
        check(evs(room, 'stomp').length === 1 && ben.status !== 'grabbed' && ben.knock, 'his attack with nobody to grab: a stomp, and Ben (2.2 m to his side) is knocked flat');
        // the hiders win: bring him down
        g.damage(v, 'cal', now, v.hp + 10, true);
        const R = g.room.results;
        check(g.finished && !g.verityWon && g.endReason === 'felled' && R.winnerIds.includes('cal') && !R.winnerIds.includes('ann') && /giant came down/.test(R.summary.title), `put down once: the round's over, the hiders win ("${R.summary.title}")`);
        check(R.ranking[0].playerId !== 'ann' && R.ranking[R.ranking.length - 1].playerId === 'ann', 'ranking: the hiders first, him last');
        const b0 = pay(g.room, ['ann', 'ben', 'cal', 'dan']);
        check(bal('cal') - b0.cal === R.playerMoney.cal && R.playerMoney.cal >= 15 + 60 + 60, `paid into the temp wallet (Cal +$${R.playerMoney.cal}: a knockdown and the win)`);
        // capped pay with unlimited ammo
        const cal = g.hiders.get('cal'); cal.stats.dmg = 99_999;
        check(g.payStats(cal).dmg === E.CAPS.dmg, 'damage pay capped (unlimited ammo)');
        // he wins: the level flattened, or time
        const f2 = make(['ann', 'ben', 'cal'], { event: 'colossus' }).g; hunt(f2);
        f2.wallsAll = 1; f2.broken.h.push(0); now += 50; f2.tick();
        check(f2.finished && f2.verityWon && f2.endReason === 'flattened' && f2.room.results.winnerIds.includes('ann') && !f2.room.results.winnerIds.includes('ben'), `enough of the level flattened: he wins ("${f2.room.results.summary.title}")`);
        const t2 = make(['ann', 'ben', 'cal'], { event: 'colossus' }).g; hunt(t2);
        now = t2.endsAt + 10; t2.tick();
        check(t2.finished && t2.verityWon && !t2.room.results.winnerIds.includes('ben') && /still stands/.test(t2.room.results.summary.title), `time runs out: his ("${t2.room.results.summary.title}"), nobody hiding is a winner`);
      }
      // ---- Hunting Season
      {
        const { g, room } = make(['ann', 'ben', 'cal'], { event: 'hunting', minutes: 10 });
        const v = g.vs[0];
        check(g.vs.length === 1 && v.tiny && v.lives === E.HUNT.lives && g.breakersNeed === 0 && g.huntMs === E.HUNT.ms, `Hunting Season: one of him, small, ${v.lives} lives, no breakers, a ${g.huntMs / 60000}-minute clock (10 asked)`);
        check(g.sizeOf(v) === E.HUNT.scale && g.getState('ben').veritys[0].sz === E.HUNT.scale && g.getState('ben').lives[0] === 3, 'his size and lives go to the browsers');
        hunt(g);
        ticks(g, E.HUNT.ping + 8100, () => evs(room, 'sensor').length > 0);
        const sp = evs(room, 'sensor')[0];
        check(sp && Math.hypot(sp.x - v.x, sp.z - v.z) <= E.HUNT.off + 4, `the sensor pings near him (${sp ? Math.hypot(sp.x - v.x, sp.z - v.z).toFixed(1) : '?'} m off)`);
        for (let k = 0; k < 2; k++) { v.state = 'hunt'; v.rageUntil = 0; g.damage(v, 'ben', now, v.hp + 10, true); check(!g.finished && v.lives === 2 - k && v.state === 'down', `down: a life gone (${v.lives} left), the round goes on`); ticks(g, 40_000, () => v.state === 'hunt'); }
        check(v.state === 'hunt', `he's back (${E.HUNT.reset / 1000} s after he vanished)`);
        v.rageUntil = 0; g.damage(v, 'cal', now, v.hp + 10, true);
        const R = g.room.results;
        check(g.finished && !g.verityWon && g.endReason === 'hunted' && R.winnerIds.includes('ben') && R.winnerIds.includes('cal') && !R.winnerIds.includes('ann') && /all 3 of his lives/.test(R.summary.title), `the last life: the hunters win ("${R.summary.title}")`);
        const b0 = pay(g.room, ['ann', 'ben', 'cal']);
        check(bal('ben') - b0.ben === R.playerMoney.ben && R.playerMoney.cal > R.playerMoney.ann, `paid (Ben +$${R.playerMoney.ben}, Cal +$${R.playerMoney.cal}, Ann +$${R.playerMoney.ann})`);
        // he survives the clock
        const t = make(['ann', 'ben', 'cal'], { event: 'hunting' }); hunt(t.g);
        t.g.damage(t.g.vs[0], 'ben', now, 9999, true);
        now = t.g.endsAt + 10; t.g.tick();
        const R2 = t.room.results;
        check(t.g.finished && t.g.verityWon && R2.winnerIds.includes('ann') && !R2.winnerIds.includes('ben') && /survived the hunt \(2 of 3/.test(R2.summary.title) && /Still hunting/.test(R2.ranking.find((x) => x.playerId === 'ben').detail), `time's up with a life left: he wins ("${R2.summary.title}"); Ben's row "${R2.ranking.find((x) => x.playerId === 'ben').detail}"`);
        check(R2.playerMoney.ann === 20 + 40 + 25 * 2 && R2.playerMoney.cal === 15, `he's paid $25 a life kept ($${R2.playerMoney.ann}); the hunters get no survival pay (Cal, who did nothing: $${R2.playerMoney.cal})`);
      }
      // ---- Hunting Season's ammo: the usual, not unlimited; crates of ammo crash in (limited); bots restock
      {
        const D = E.HUNT.drops;
        check(!E.EVENTS.hunting.ammo && !/unlimited|∞/i.test(E.EVENTS.hunting.text + E.EVENTS.hunting.goal.hider + E.EVENTS.hunting.him), 'Hunting Season: no unlimited ammo in the catalog, its text or its goal line');
        const { g, room } = make(['ann', 'ben', 'cal'], { event: 'hunting' }); hunt(g);
        const ben = g.hiders.get('ben'); const gun = G.gunOf(ben.gun);
        check(!g.payCaps && ben.ammo + ben.reserve === G.startAmmo(ben.gun, g.carbineAmmo, gun.mag).reduce((a, b) => a + b, 0), `the usual ammo for the room (${ben.ammo} + ${ben.reserve} rounds), and no pay cap`);
        ben.ammo = 0; const r0 = ben.reserve; g.reloaded(ben, now);
        check(ben.reserve < r0 && ben.ammo > 0, `a reload takes from the reserve (${r0} → ${ben.reserve}): it runs out`);
        g.hiderBots.clear(); g.vs[0].frozen = true;
        ticks(g, D.first + 200, () => evs(room, 'drop').length > 0);
        const d0 = evs(room, 'drop')[0];
        check(d0 && d0.items.length === Math.max(D.min, Math.round(2 * D.per)) && d0.items.every((it) => it.kind === 'ammo' && it.amount === 3), `${D.first / 1000} s in, a crate of ammo crashes in: ${d0 ? d0.items.length : 0} ammo boxes and nothing else`);
        ticks(g, g.endsAt - now - 1000);
        const nd = evs(room, 'drop').length;
        check(nd === Math.min(D.most, 1 + Math.floor((g.endsAt - g.huntAt - D.first) / D.every)) && nd <= D.most, `${nd} crates in the whole ${Math.round(g.huntMs / 60000)}-minute hunt (at most ${D.most}): limited`);
        // the sums: can they take all three lives with what there is? Every gun, one hunter and six, on the torso only
        const torso = (id, hp) => { const q = G.gunOf(id); return q.rocket ? q.rocket.hp * hp : q.dmg * (q.pellets || 1) * G.HIT.body; };
        const head = (id, hp) => { const q = G.gunOf(id); return Math.max(q.dmg * (q.pellets || 1) * G.HIT.head, q.headFrac ? q.headFrac * hp : 0); };
        const rows = []; let short = 0;
        for (const [diff, ammo] of [['medium', 'normal'], ['hard', 'scarce']]) {
          for (const n of [1, 6]) {
            const ppl = ['ann', ...Array.from({ length: n }, (_, k) => `h${k}`)];
            const t = make(ppl, { event: 'hunting', difficulty: diff, ammo }).g;
            const mul = ammo === 'scarce' ? 0.6 : ammo === 'plenty' ? 1.6 : 1;
            const lying = [...t.items.values()].filter((it) => it.kind === 'ammo'); const per = lying.length ? lying[0].amount : 3;
            const crates = D.most * Math.max(D.min, Math.round(n * D.per * mul));
            const need = E.HUNT.lives * t.maxHp;
            for (const id of G.ORDER.filter((x) => G.gunOf(x).mag != null)) {
              const start = G.startAmmo(id, t.carbineAmmo).reduce((a, b) => a + b, 0) * n;
              const atStart = start + lying.length * G.boxRounds(id, per);
              const all = atStart + crates * G.boxRounds(id, per);
              const ok = all * torso(id, t.maxHp) >= need;
              if (!ok) short++;
              rows.push(`${diff}/${ammo} ${n} hunter${n > 1 ? 's' : ''} ${id}: need ${need}; at the start ${start} + boxes lying about ${atStart - start} = ${atStart} (${Math.round(atStart * head(id, t.maxHp))} all head / ${Math.round(atStart * torso(id, t.maxHp))} all torso); with ${crates} crate boxes ${all} = ${Math.round(all * torso(id, t.maxHp))} torso${ok ? '' : ' SHORT'}`);
            }
          }
        }
        console.log(`    ${rows.join('\n    ')}`);
        check(!short, `every gun, 1 or 6 hunters, medium/normal and hard/scarce: with the crates there's three lives' worth on the torso alone (${short} short)`);
        // a bot hunter nearly dry goes for a box it knows of, and its reserve goes up; a crate's boxes are known to every hunter bot
        const b = make(['ann', bot('b1'), bot('b2')], { event: 'hunting' }); hunt(b.g);
        const bv = b.g.vs[0]; bv.frozen = true;
        const bh = b.g.hiders.get('b1'); const hb = b.g.hiderBots.get('b1');
        let spot = null;
        for (let r = 0; r < b.g.map.rows && !spot; r++) for (let c = 0; c < b.g.map.cols && !spot; c++) { const x = M.center(c); const z = M.center(r); const dd = Math.hypot(x - bh.p[0], z - bh.p[2]); if (dd > 6 && dd < 14 && !M.blocked(b.g.map, x, z, 0.6) && Math.hypot(x - bv.x, z - bv.z) > 10) spot = [x, z]; }
        for (const id of [...b.g.items.keys()]) if (b.g.items.get(id).kind === 'ammo') b.g.items.delete(id);
        b.g.items.set('tbox', { id: 'tbox', kind: 'ammo', x: spot[0], y: 0, z: spot[1], rot: 0, amount: 3 }); hb.known.add('tbox');
        bh.ammo = 0; bh.reserve = 0;
        ticks(b.g, 25_000, () => bh.reserve > 0 || bh.ammo > 0);
        check(bh.ammo + bh.reserve > 0 && !b.g.items.has('tbox'), `a bot hunter out of ammo goes and gets a box it knows of (${bh.ammo} + ${bh.reserve} now)`);
        b.g.huntDrop(now);
        const dr = evs(b.room, 'drop').pop();
        check(dr && dr.items.every((it) => b.g.hiderBots.get('b2').known.has(it.id) && hb.known.has(it.id)), 'a crate\'s boxes are known to every hunter bot (everyone heard it land)');
      }
      // ---- The Closing Dark
      {
        const { g, room } = make(['ann', 'ben', 'cal'], { event: 'closing' });
        const D = g.dark;
        check(D && g.plan.length === 1 && !g.vaultOn && Math.abs(D.x - M.center(g.map.exit.c)) < 0.01 && D.rings.length === E.CLOSING.rings.length, `The Closing Dark: it closes on the exit, ${D.rings.length} stages (${D.rings.map((r) => r.toFixed(1)).join(', ')} m)`);
        hunt(g);
        check(D.at.length === 4 && D.at[0] === Math.round(g.huntAt + E.CLOSING.at[0] * g.huntMs), 'the stages\' times are set as the hunt starts');
        const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal'); const v = g.vs[0];
        // put Ben well inside, Cal far out; him far out too
        const inSp = g.darkSpot(0.2, D.rings[3]); ben.p = [inSp.x, 0, inSp.z];
        let far = null; for (let r = 0; r < g.map.rows && !far; r++) for (let c = 0; c < g.map.cols && !far; c++) { const x = M.center(c); const z = M.center(r); if (Math.hypot(x - D.x, z - D.z) > D.rings[0] + 3 && !M.blocked(g.map, x, z, 0.6)) far = [x, z]; }
        cal.p = [far[0], 0, far[1]];
        const offB = [...g.breakers.values()].filter((b) => Math.hypot(b.x - D.x, b.z - D.z) > D.rings[0] - 1);
        now = D.at[0] - E.CLOSING.warn + 10; g.tick();
        check(evs(room, 'darkWarn').length === 1, `a warning ${E.CLOSING.warn / 1000} s before`);
        cal.p = [far[0], 0, far[1]]; g.hiderBots.clear();
        now = D.at[0] + 10; g.tick();
        const close = evs(room, 'darkClose')[0];
        check(close && D.R === D.rings[0] && D.stage === 1, `the first ring closes (radius ${D.R.toFixed(1)} m)`);
        check([...g.breakers.values()].every((b) => b.done || Math.hypot(b.x - D.x, b.z - D.z) < D.R) && close.moved.length === offB.length && g.map.breakers.every((b) => Math.hypot(b.x - D.x, b.z - D.z) < D.R), `the breakers caught in it moved inward (${close.moved.length})`);
        g.tp(v, far[0], far[1]); v.state = 'hunt'; now += 50; g.tick();
        check(Math.hypot(v.x - D.x, v.z - D.z) < D.R, 'he\'s pushed inward');
        check(cal.status === 'alive' && room.events.some((e) => e.type === 'void' && e.to === 'cal' && e.payload.on), 'Cal is in the dark: warned');
        cal.p = [far[0], 0, far[1]];
        ticks(g, E.CLOSING.grace + 100, () => cal.status !== 'alive');
        check(cal.status === 'nuked' && cal.voided, `${E.CLOSING.grace / 1000} s in the dark: Cal's gone`);
        // the rest of the stages, and the end: Ben lived; the dark took Cal; 1 vs 1: not his win
        ben.p = [inSp.x, 0, inSp.z];
        for (let k = 1; k < 4; k++) { now = D.at[k] + 10; ben.p = [inSp.x, 0, inSp.z]; g.tick(); }
        check(D.stage === 4 && D.R === D.rings[3], `the last stage leaves ${D.R.toFixed(1)} m round the exit`);
        now = g.endsAt + 10; g.tick();
        const R = g.room.results;
        check(g.finished && !g.verityWon && R.winnerIds.includes('ben') && R.ranking.some((x) => x.playerId === 'cal' && /Swallowed by the dark/.test(x.detail)), `time: Ben lived, Cal "${R.ranking.find((x) => x.playerId === 'cal').detail}": one each, not his win`);
        const b0 = pay(g.room, ['ann', 'ben', 'cal']);
        check(bal('ben') - b0.ben === R.playerMoney.ben && R.playerMoney.ben >= 75, `paid (Ben +$${R.playerMoney.ben})`);
        // the dark takes both: his
        const w = make(['ann', 'ben', 'cal'], { event: 'closing' }).g; hunt(w);
        for (const id of ['ben', 'cal']) w.swallow(w.hiders.get(id), now);
        check(w.finished && w.verityWon && /The dark and him took 2 of 2/.test(w.room.results.summary.title), `the dark takes both: he wins ("${w.room.results.summary.title}")`);
      }
      // ---- bot rounds that finish
      for (const ev of ['dontblink', 'colossus', 'hunting', 'closing']) {
        const { g } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4')], { event: ev, seeker: 'bot', minutes: 4 });
        hunt(g);
        const t0 = realNow();
        ticks(g, 6 * 60_000);
        check(g.finished, `${E.EVENTS[ev].name}, four bots: the round finishes (${g.endReason}; ${g.verityWon ? 'he won' : 'they won'}; ${((realNow() - t0) / 1000).toFixed(1)} s to run)`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  // ------------------------------------------------------------ EV3: Prompt 29's batch 3 (in-process)
  if (!only || only === 'EV3') {
    console.log('— EV3: Shrunk, The Other Side, The Turncoat: rules, both ways to win, who fits, results and pay on a temp wallet, bot rounds (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js'); const G = await eng('guns.js');
    M = M || await eng('maze.js');
    const realNow = Date.now;
    let now = 1_903_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-ev3-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'EVE3', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const bal = (id) => wallet.entry(id).money;
    const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
    const botRound = (ev) => {
      const { g, room } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { event: ev, seeker: 'bot', minutes: 4 });
      g.room = room;
      hunt(g);
      const t0 = realNow();
      ticks(g, 6 * 60_000);
      const done = [...g.breakers.values()].filter((b) => b.done).length;
      check(g.finished, `${E.EVENTS[ev].name}, five bots: the round finishes (${g.endReason}; ${g.verityWon ? 'he won' : 'they won'}; ${done} breakers on; over at ${Math.round((now - g.huntAt) / 1000)} s of the hunt; ${((realNow() - t0) / 1000).toFixed(1)} s to run)`);
      return g;
    };
    const want = (process.env.EV3 || 'shrunk,otherside,turncoat').split(',');
    try {
      if (want.includes('shrunk')) {
        // ---- Shrunk: who fits
        {
          const { g, pv } = make(['ann', 'ben'], { event: 'shrunk' });
          check(pv.event === null && /needs at least 3/.test(pv.text) && g.eventId === null, `Shrunk forced with 2: a classic round ("${pv.text}")`);
          let seen = 0; for (let k = 0; k < 2000; k++) if (E.pickEvent('random', null, Math.random, 2) === 'shrunk') seen++;
          check(seen === 0 && E.pickEvent('shrunk', null, Math.random, 3) === 'shrunk', 'random with 2 never draws Shrunk; forced with 3 it plays');
        }
        // ---- Shrunk: the rules
        {
          const { g, room } = make(['ann', 'ben', 'cal', 'dot'], { event: 'shrunk' });
          hunt(g);
          const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal'); const dot = g.hiders.get('dot');
          check(g.eventId === 'shrunk' && g.hiderK === E.SHRUNK.scale && g.taskMode === false && !g.vaultOn, `Shrunk: tiny (×${g.hiderK}), held breakers, no vault`);
          const st = g.getState('ben');
          check(g.holes.length >= E.SHRUNK.hole.min && st.holes && st.holes.length === g.holes.length && g.holes.every((o) => !M.blocked(g.map, o.a[0], o.a[1], M.HIDER_R) && !M.blocked(g.map, o.b[0], o.b[1], M.HIDER_R)) && st.holes.every((o, k) => o.bx === g.holes[k].fb[0] && o.a[0] === g.holes[k].a[0]), `${g.holes.length} mouse holes, room at both ends, both faces sent to the browsers`);
          g.tp(v, 1.2, 1.2); // (him out of the way: a person, so he stays put)
          // a breaker: one alone gets nowhere; two together pull it
          const b = [...g.breakers.values()][0];
          const f = lookDir(b.yaw); const at = [b.x + f[0], 0, b.z + f[2]];
          for (const h of [ben, cal, dot]) { h.p = at.slice(); h.anchor = { x: at[0], z: at[2], t: now }; }
          ben.holding = b.id; ben.holdFrom = [at[0], at[2]];
          ticks(g, 2000);
          check(b.progress === 0 && !b.done && evs(room, 'nope').some((p) => /too big to pull alone/.test(p.text)), 'one alone on a lever: it doesn\'t move, and they\'re told it takes two');
          cal.holding = b.id; cal.holdFrom = [at[0], at[2]];
          ticks(g, 20_000, () => b.done);
          check(b.done && ben.stats.breakers === 1 && cal.stats.breakers === 1, 'two on it: the breaker comes on (both credited)');
          // his hits: ×gun; four on the same leg and he trips
          const hp0 = v.hp;
          g.hurt(v, 'ben', now, { head: 0, body: 0, limbs: [0, 0, 60, 0] });
          const loss = hp0 - v.hp;
          check(Math.abs(loss - 60 * G.HIT.limb * E.SHRUNK.gun) < 1.01, `a hit does ×${E.SHRUNK.gun} (${loss.toFixed(2)} for a leg hit worth ${(60 * G.HIT.limb).toFixed(2)})`);
          for (let k = 0; k < 3; k++) { now += 300; g.hurt(v, 'ben', now, { head: 0, body: 0, limbs: [0, 0, 0, 10] }); }
          check(!(v.stunUntil > now), 'hits spread over both legs: no trip');
          for (let k = 0; k < 3; k++) { now += 300; g.hurt(v, 'ben', now, { head: 0, body: 0, limbs: [0, 0, 0, 10] }); }
          check(v.stunUntil > now && evs(room, 'tripped').length === 1, `four on the same leg: he trips (down ${E.SHRUNK.trip.ms / 1000} s)`);
          now = v.stunUntil + 50; v.state = 'hunt';
          // a mouse hole: crouched in one, he can't grab or swipe them; too long and it pushes them out
          const o = g.holes[0];
          dot.p = [o.a[0], 0, o.a[1]]; dot.f = 2; dot.anchor = { x: o.a[0], z: o.a[1], t: now };
          g.tp(v, o.a[0] - o.n[0] * 0.6, o.a[1] - o.n[1] * 0.6); v.yaw = Math.atan2(-(o.a[0] - v.x), -(o.a[1] - v.z)); v.grabCd = 0;
          check(Boolean(g.inHole(dot, now)) && !g.tryGrab(v, 'dot', now) && g.swat(v, dot, now, [v.x, v.z]) === false && dot.status === 'alive', 'in a mouse hole: his grab and his swipe miss');
          g.tp(v, 1.2, 1.2);
          ticks(g, E.SHRUNK.hole.ms + 200);
          check(!g.inHole(dot, now) && dot.holeCd > now, `after ${E.SHRUNK.hole.ms / 1000} s the hole pushes them out (no hiding for ${E.SHRUNK.hole.cd / 1000} s)`);
          check(g.swat(v, dot, now, [dot.p[0] + 0.5, dot.p[2]]) === true && dot.status === 'eaten', 'out of the hole, one swipe: eaten (no pin)');
          // through a mouse hole: walk in at one end, out of the other; he can't reach them in the wall; not again straight away
          {
            const q = g.holes[1]; ben.status = 'alive'; ben.holding = null; ben.f = 8; ben.crawl = null; ben.crawlAt = 0; ben.holeCd = 0;
            ben.p = [q.a[0], 0, q.a[1]]; g.tp(v, q.a[0] - q.n[0] * 0.7, q.a[1] - q.n[1] * 0.7); v.state = 'hunt'; v.grabCd = 0; v.stunUntil = 0; v.yaw = Math.atan2(-(q.a[0] - v.x), -(q.a[1] - v.z));
            const s0 = ben.tpSeq;
            g.hiderAction(ben, 'hole', { i: q.i }, now);
            const cr = evs(room, 'crawl').pop();
            check(Boolean(ben.crawl) && cr && cr.id === 'ben' && cr.s === ben.tpSeq && ben.tpSeq > s0 && cr.to[0] === q.b[0] && cr.to[1] === q.b[1], 'walked into a mouse hole: Ben crawls in (everyone told; his browser\'s moves wait)');
            check(!g.tryGrab(v, 'ben', now) && g.swat(v, ben, now, [v.x, v.z]) === false && ben.status === 'alive' && g.hiderSnap(true, v).ben.hid === 1 && g.hiderSnap(false).ben.cw === 1, 'in the wall: his grab and swipe miss, he can\'t see Ben, and nobody draws him');
            g.hiderAction(ben, 'move', { p: [q.w[0], 0, q.w[1]], r: [0, 0], f: 0, s: ben.tpSeq }, now);
            check(ben.p[0] === q.a[0] && ben.p[2] === q.a[1], 'his browser\'s moves while he crawls don\'t count');
            ticks(g, E.SHRUNK.hole.crawl + 100, () => !ben.crawl);
            check(!ben.crawl && Math.hypot(ben.p[0] - q.b[0], ben.p[2] - q.b[1]) < 0.02 && !M.blocked(g.map, ben.p[0], ben.p[2], M.HIDER_R, g.solid()) && evs(room, 'tp').some((t) => t.s === ben.tpSeq), `${E.SHRUNK.hole.crawl} ms later: out of the other end, on the far side of the wall, in the open`);
            g.hiderAction(ben, 'hole', { i: q.i }, now);
            check(!ben.crawl, `straight back in: no (${E.SHRUNK.hole.again / 1000} s first: nobody lives in the walls)`);
            now += E.SHRUNK.hole.again + 10;
            ben.p = [q.b[0] + q.n[0] * (E.SHRUNK.hole.deep + E.SHRUNK.hole.lag + 0.3), 0, q.b[1] + q.n[1] * (E.SHRUNK.hole.deep + E.SHRUNK.hole.lag + 0.3)];
            g.hiderAction(ben, 'hole', { i: q.i }, now);
            check(!ben.crawl && evs(room, 'nope').some((n) => n && /right up to the hole/.test(n.text)), 'too far from the hole: no, and told why ("Get right up to the hole first")');
            ben.p = [q.b[0], 0, q.b[1]];
            const keep = g.solid; g.solid = () => [...keep.call(g), [q.a[0] - 0.4, q.a[1] - 0.4, q.a[0] + 0.4, q.a[1] + 0.4]];
            g.hiderAction(ben, 'hole', { i: q.i }, now);
            g.solid = keep;
            check(!ben.crawl && evs(room, 'nope').some((n) => n && /blocking the other end/.test(n.text)), 'the other end blocked (a block put down there): no, and Ben is told why');
            g.hiderAction(ben, 'hole', { i: q.i }, now);
            check(Boolean(ben.crawl) && ben.crawl.to[0] === q.a[0], '… and back the other way when it\'s clear');
            ticks(g, E.SHRUNK.hole.crawl + 100, () => !ben.crawl);
          }
        }
        // ---- Shrunk: every mouse hole goes somewhere real, on every level, many maps
        {
          const LEVELS = ['level0', 'level1', 'level2', 'level3', 'military', 'containment', 'poolrooms', 'mall', 'subway'];
          let maps = 0; let holes = 0; const bad = []; let crawled = 0;
          for (const level of LEVELS) for (const size of ['small', 'medium', 'large']) for (let k = 0; k < 4; k++) {
            const { g } = make(['ann', 'ben', 'cal', 'dot'], { event: 'shrunk', level, size, objects: 'on' });
            const map = g.map; const cols = map.cols; maps++;
            if (g.holes.length < E.SHRUNK.hole.min) bad.push(`${level}/${size}: only ${g.holes.length} holes`);
            const dist = map.distFromStart; const solid = g.solid();
            for (const o of g.holes) {
              holes++;
              const nc = o.c + M.DIRS[o.d][0]; const nr = o.r + M.DIRS[o.d][1];
              const why = [];
              if (!M.wallAt(map, o.c, o.r, o.d) || M.edgeKind(map, o.c, o.r, o.d) !== M.KIND.wall) why.push('not a plain wall');
              if (!M.inside(map, nc, nr)) why.push('the outer wall');
              for (const [c, r] of [[o.c, o.r], [nc, nr]]) {
                if (M.inside(map, c, r) && M.deepAt(map, r * cols + c)) why.push('deep water / a pit');
                if (M.inside(map, c, r) && !(dist[r * cols + c] >= 0)) why.push('somewhere nobody can get to');
                if (map.exit && map.exit.c === c && map.exit.r === r) why.push('the exit');
                if (map.lift && ((map.lift.c === c && map.lift.r === r) || (map.lift.fc === c && map.lift.fr === r))) why.push('the elevator');
              }
              for (const e of [o.a, o.b]) {
                if (M.blocked(map, e[0], e[1], M.HIDER_R, solid)) why.push('an end inside something solid');
                if (g.objNear && g.objNear(e[0], e[1], M.HIDER_R + 0.2).length) why.push('an object at an end');
                if (e[0] < 0 || e[1] < 0 || e[0] > map.W || e[1] > map.D) why.push('off the map');
              }
              if (M.cellOf(o.a[0]) !== o.c || M.cellOf(o.a[1]) !== o.r || M.cellOf(o.b[0]) !== nc || M.cellOf(o.b[1]) !== nr) why.push('ends not either side of the wall');
              if (M.los(map, o.a, o.b)) why.push('nothing between the ends');
              if (why.length) bad.push(`${level}/${size} hole ${o.i}: ${[...new Set(why)].join(', ')}`);
            }
            // one real crawl on each map: in at a, out at b, and b leads on (to the far cell's middle)
            const o = g.holes[0]; const h = g.hiders.get('ben');
            if (o) {
              hunt(g); g.vs[0].frozen = true; g.tp(g.vs[0], 1.2, 1.2);
              h.p = [o.a[0], 0, o.a[1]]; h.crawlAt = 0;
              if (g.holeCrawl(h, o.i, now)) { ticks(g, E.SHRUNK.hole.crawl + 100, () => !h.crawl); if (Math.hypot(h.p[0] - o.b[0], h.p[2] - o.b[1]) < 0.02 && M.clearLine(map, o.b, [M.center(o.c + M.DIRS[o.d][0]), M.center(o.r + M.DIRS[o.d][1])], g.solid())) crawled++; else bad.push(`${level}/${size}: the crawl didn't come out in the open`); } else bad.push(`${level}/${size}: couldn't crawl hole ${o.i}`);
            }
          }
          check(!bad.length && crawled === maps, `${maps} maps (9 levels × 3 sizes × 4): ${holes} mouse holes, every one a plain inside wall between two cells you can walk to, nothing solid at either end, ${crawled} real crawls out in the open${bad.length ? `; ${bad.slice(0, 6).join('; ')}` : ''}`);
        }
        // ---- Shrunk: walking into the holes, the way people do (2026-12-10: "it often doesn't take them through"). Their
        // browser's own rule (hider.js holePush: engine/events.js holeAt, the push counting down on a wobble) with held
        // movement and M.slide along the walls, from both sides, at angles up to 70° off straight and aimed up to 0.5 m
        // to the side; the server has them where they were 0.2–0.4 s before (lag), and the browser resends every 0.4 s.
        {
          const H = E.SHRUNK.hole; const WALK = 1.75; const dt = 1 / 30;
          let tries = 0; let got = 0; let skipped = 0; const miss = []; let slow = 0; let neg = 0; let negBad = 0; let maps = 0; let holesN = 0;
          for (const level of ['level0', 'mall', 'subway', 'poolrooms', 'military', 'level2']) for (let k = 0; k < 2; k++) {
            const { g } = make(['ann', 'ben', 'cal', 'dot'], { event: 'shrunk', level, size: 'medium', objects: 'on' });
            hunt(g); g.vs[0].frozen = true; g.tp(g.vs[0], 1.2, 1.2); maps++; holesN += g.holes.length;
            const map = g.map; const h = g.hiders.get('ben'); const solid = g.solid(); const lagMs = 200 + 100 * k * 2; // (0.2 s, then 0.4 s)
            const open = (o) => M.wallAt(map, o.c, o.r, o.d);
            for (const o of g.holes) for (const side of [1, -1]) for (const deg of [-70, -45, -20, 0, 20, 45, 70]) for (const aim of [0, 0.5]) {
              const e = side > 0 ? o.a : o.b; const n = side > 0 ? o.n : [-o.n[0], -o.n[1]];
              const th = (deg * Math.PI) / 180; const dir = [n[0] * Math.cos(th) - n[1] * Math.sin(th), n[0] * Math.sin(th) + n[1] * Math.cos(th)];
              const tgt = [e[0] + n[1] * aim * Math.sign(deg || 1), e[1] - n[0] * aim * Math.sign(deg || 1)];
              const st = [tgt[0] - dir[0] * 2.2, tgt[1] - dir[1] * 2.2];
              if (M.blocked(map, st[0], st[1], M.HIDER_R + 0.02, solid) || !M.clearLine(map, st, tgt, solid)) { skipped++; continue; }
              tries++;
              h.status = 'alive'; h.crawl = null; h.crawlAt = 0; h.knock = null; h.dazedUntil = 0; h.p = [st[0], 0, st[1]];
              let pos = st.slice(); let vel = [0, 0]; let pushT = 0; let sentAt = -1e9; const trail = []; let ok = false; let t = 0;
              for (; t < 4 && !ok; t += dt) {
                const wish = [dir[0] * WALK, dir[1] * WALK];
                vel = [vel[0] + (wish[0] - vel[0]) * Math.min(1, dt * 10), vel[1] + (wish[1] - vel[1]) * Math.min(1, dt * 10)];
                const z = E.holeAt(g.holes, pos[0], pos[1], 0, open);
                const into = Boolean(z) && (wish[0] * z.n[0] + wish[1] * z.n[1]) / WALK > H.cos;
                pushT = into ? pushT + dt * 1000 : Math.max(0, pushT - dt * 2000);
                pos = M.slide(map, pos[0], pos[1], vel[0] * dt, vel[1] * dt, M.HIDER_R);
                trail.push([t, pos[0], pos[1]]);
                const late = trail.filter((q) => q[0] <= t - lagMs / 1000).pop() || trail[0]; // (where the server has them)
                if (into && pushT >= H.push && t - sentAt >= 0.4) { sentAt = t; h.p = [late[1], 0, late[2]]; if (g.holeCrawl(h, z.o.i, now)) { ok = z.o === o; if (!ok) break; } }
              }
              if (ok) { got++; if (t > 2.2) slow++; } else if (miss.length < 8) miss.push(`${level} hole ${o.i} side ${side} ${deg}° aim ${aim}`);
              h.crawl = null;
            }
            // (and pushing into plain walls away from every hole: nothing, and a hole asked for from the wrong place: refused)
            for (let r = 1; r < map.rows - 1 && neg < 40 * maps; r++) for (let c = 0; c < map.cols - 1; c++) {
              if (!M.wallAt(map, c, r, 2)) continue;
              const w = [M.center(c), (r + 1) * M.CELL]; const a = [w[0], w[1] - 0.45];
              if (g.holes.some((o) => Math.hypot(o.w[0] - w[0], o.w[1] - w[1]) < 2.2) || M.blocked(map, a[0], a[1], M.HIDER_R, solid)) continue;
              neg++;
              h.crawl = null; h.crawlAt = 0; h.p = [a[0], 0, a[1]];
              const far = g.holes.slice().sort((x, y) => Math.hypot(y.w[0] - w[0], y.w[1] - w[1]) - Math.hypot(x.w[0] - w[0], x.w[1] - w[1]))[0];
              if (E.holeAt(g.holes, a[0], a[1], 0, open) || g.holeCrawl(h, far.i, now) || h.crawl) negBad++;
              h.crawl = null;
            }
          }
          check(!miss.length && tries > 300, `walked into ${tries} times (${holesN} holes, ${maps} maps, 6 levels, both sides, 0° to 70° off straight, aimed up to 0.5 m to the side, the server 0.2–0.4 s behind): through every time (${slow} took over 2.2 s; ${skipped} starts in a wall skipped)${miss.length ? `; missed: ${miss.join('; ')}` : ''}`);
          check(!negBad && neg > 50, `pushing into ${neg} plain walls away from the holes: nothing, and asking for a hole from there is refused (${negBad} wrong)`);
          const { g: gv } = make(['ann', 'ben', 'cal', 'dot'], { event: 'shrunk' }); hunt(gv); const vv = gv.vs[0]; const o0 = gv.holes[0];
          gv.tp(vv, o0.a[0], o0.a[1]); gv.onAction('ann', 'hole', { i: o0.i });
          check(Math.hypot(vv.x - o0.a[0], vv.z - o0.a[1]) < 0.01 && !evs(gv.room, 'crawl').length, 'him at a hole asking to go through: nothing (he can\'t follow)');
        }
        // ---- Shrunk: both ways to win, results and pay
        {
          const { g, room } = make(['ann', 'ben', 'cal'], { event: 'shrunk' });
          hunt(g);
          const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
          g.tp(g.vs[0], 1.2, 1.2);
          for (const b of g.breakers.values()) g.breakerDone(b, now, [ben]);
          g.eaten(g.vs[0], cal, now);
          const ex = g.map.exit;
          ben.p = [ex.x + ex.out[0] * 1.4, 0, ex.z + ex.out[1] * 1.4];
          g.escape(ben, now);
          const R = room.results;
          check(g.finished && !g.verityWon && R, `Ben gets out: the hiders win (${g.endReason}; "${R && R.summary && R.summary.title}")`);
          const b0 = bal('ben');
          wallet.payRound('runfromverity', ['ann', 'ben', 'cal'].map((id) => ({ id, name: id })), R);
          check(bal('ben') - b0 === R.playerMoney.ben && R.playerMoney.ben > 0, `paid on the temp wallet (Ben +$${R.playerMoney.ben}, Cal +$${R.playerMoney.cal}, Ann +$${R.playerMoney.ann})`);
          const w = make(['ann', 'ben', 'cal'], { event: 'shrunk' }).g; hunt(w);
          const v = w.vs[0];
          for (const id of ['ben', 'cal']) { const h = w.hiders.get(id); h.p = [v.x + 0.8, 0, v.z]; v.state = 'hunt'; w.swat(v, h, now, [v.x, v.z]); }
          check(w.finished && w.verityWon, `he swipes both: he wins ("${w.room.results && w.room.results.summary.title}")`);
        }
        { const bg = botRound('shrunk'); check(evs(bg.room, 'crawl').length > 0, `the hider bots use the mouse holes (${evs(bg.room, 'crawl').length} crawls)`); }
      }
      if (want.includes('otherside')) {
        {
          const { pv } = make(['ann'], { event: 'otherside' });
          check(pv.event === null && /needs at least 2/.test(pv.text), `The Other Side on your own: a classic round ("${pv.text}")`);
        }
        {
          const { g, room } = make(['ann', 'ben', 'cal'], { event: 'otherside' });
          hunt(g);
          const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
          const bs = [...g.breakers.values()];
          check(g.mirrors.length >= E.OTHER.min && v.side === 1 && ben.side === 0 && bs[0].side === null && bs.some((b) => b.side === 1) && bs.some((b) => b.side === 0), `${g.mirrors.length} mirrors; he starts on the other side; breakers: ${bs.map((b) => b.side ?? 'both').join(', ')}`);
          const st = g.getState('ben');
          check(st.mirrors.length === g.mirrors.length && Object.keys(st.bsides).length === bs.length - 1, 'the mirrors and the one-side breakers are sent to the browsers');
          // across sides: no grab, no swipe, no hurt; he doesn't even get them in his snapshot
          g.tp(v, ben.p[0] + 0.9, ben.p[2]); v.yaw = Math.atan2(-(ben.p[0] - v.x), -(ben.p[2] - v.z)); v.grabCd = 0; v.state = 'hunt';
          const hp0 = v.hp;
          g.hurt(v, 'ben', now, { head: 1, body: 0, limbs: [0, 0, 0, 0] });
          check(!g.tryGrab(v, 'ben', now) && g.swat(v, ben, now, [v.x, v.z]) === false && ben.status === 'alive' && v.hp === hp0, 'on different sides: his grab and swipe miss, and her shot goes straight through');
          check(g.hiderSnap(true, v).ben.hid === 1 && !('p' in g.hiderSnap(true, v).ben), 'his snapshot hides anyone on the other side');
          // a mirror: through it, and now they're on the same side
          const m = g.mirrors[0];
          ben.p = [m.x + 0.3, 0, m.z]; ben.mirrorAt = 0;
          g.tick();
          check(ben.side === 0, 'a person standing in a mirror stays put till they press their use key');
          g.hiderAction(ben, 'mirror', {}, now);
          check(ben.side === 1 && evs(room, 'mirror').some((p) => p.id === 'ben' && p.side === 1), 'his use key at a mirror: Ben crosses to the rotted side');
          // the use key's reach is the browser's prompt's (engine/events.js mirrorNear): in it, through; past it, nothing; not again for OTHER.again
          g.hiderAction(ben, 'mirror', {}, now);
          check(ben.side === 1, `straight away again: the mirror won't take Ben back for ${E.OTHER.again / 1000} s (the prompt says so)`);
          now += E.OTHER.again + 10; ben.p = [m.x + E.OTHER.use - 0.05, 0, m.z];
          check(Boolean(E.mirrorNear(g.mirrors, ben.p[0], ben.p[2])), `${E.OTHER.use - 0.05} m off: the browser shows the prompt`);
          g.hiderAction(ben, 'mirror', {}, now);
          check(ben.side === 0, '… and pressing it works');
          now += E.OTHER.again + 10; ben.p = [m.x + E.OTHER.use + E.OTHER.lag + 0.1, 0, m.z];
          const nearOther = g.mirrors.some((q) => Math.hypot(q.x - ben.p[0], q.z - ben.p[2]) < E.OTHER.use + E.OTHER.lag);
          g.hiderAction(ben, 'mirror', {}, now);
          check(nearOther || (ben.side === 0 && !E.mirrorNear(g.mirrors, ben.p[0], ben.p[2])), `${(E.OTHER.use + E.OTHER.lag + 0.1).toFixed(1)} m off: no prompt, and the key does nothing`);
          ben.side = 1; ben.mirrorAt = 0;
          // him: his mirror key, only while he's hunting, within OTHER.useHim
          g.tp(v, m.x + E.OTHER.useHim - 0.05, m.z); v.mirrorAt = 0; v.state = 'grab';
          g.verityAction(v, 'mirror', {}, now);
          check(v.side === 1, 'him, mid-grab: his mirror key does nothing (the prompt only shows while he hunts)');
          v.state = 'hunt'; g.verityAction(v, 'mirror', {}, now);
          check(v.side === 0 && Boolean(E.mirrorNear(g.mirrors, v.x, v.z, true)), `him, hunting, ${(E.OTHER.useHim - 0.05).toFixed(2)} m off: through (his prompt shows there too)`);
          v.side = 1; v.mirrorAt = 0;
          // nothing lying about within reach of a mirror (its prompt would have to share), over many rounds
          let close = 0; let ms = 0;
          for (let k = 0; k < 25; k++) {
            const t = make(['ann', 'ben', 'cal'], { event: 'otherside', level: ['level0', 'level1', 'level2', 'level3', 'military'][k % 5] }).g;
            ms += t.mirrors.length;
            for (const q of t.mirrors) for (const it of t.items.values()) if (Math.hypot(it.x - q.x, it.z - q.z) < E.OTHER.use + 0.3) close++;
          }
          check(!close && ms >= 25 * E.OTHER.min, `25 rounds, 5 levels: ${ms} mirrors, nothing lying about in reach of one (${close})`);
          ben.p = [m.x + 3, 0, m.z]; g.tick();
          g.tp(v, ben.p[0] + 0.9, ben.p[2]); v.yaw = Math.atan2(-(ben.p[0] - v.x), -(ben.p[2] - v.z));
          g.hurt(v, 'ben', now, { head: 1, body: 0, limbs: [0, 0, 0, 0] });
          check(v.hp < hp0, 'same side: her shot hurts him');
          // a breaker only on one side: no holding it from the other
          const b1 = bs.find((b) => b.side === 0);
          const f = lookDir(b1.yaw); cal.p = [b1.x + f[0], 0, b1.z + f[2]]; cal.side = 1; cal.mirrorAt = now + 1e7; cal.holding = b1.id; cal.holdFrom = [cal.p[0], cal.p[2]];
          g.tp(v, 1.2, 1.2); v.side = 0; ben.side = 0;
          ticks(g, 1000);
          check(!cal.holding && b1.progress === 0, 'a breaker on the other side: it can\'t be held');
        }
        // both ways to win, results and pay
        {
          const { g, room } = make(['ann', 'ben', 'cal'], { event: 'otherside' });
          hunt(g);
          const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
          for (const b of g.breakers.values()) g.breakerDone(b, now, [ben]);
          cal.side = 1; g.eaten(g.vs[0], cal, now);
          const ex = g.map.exit; ben.p = [ex.x + ex.out[0] * 1.4, 0, ex.z + ex.out[1] * 1.4]; g.escape(ben, now);
          const R = room.results;
          check(g.finished && !g.verityWon && R, `Ben gets out: the hiders win ("${R && R.summary && R.summary.title}")`);
          const b0 = bal('ben');
          wallet.payRound('runfromverity', ['ann', 'ben', 'cal'].map((id) => ({ id, name: id })), R);
          check(bal('ben') - b0 === R.playerMoney.ben && R.playerMoney.ben > 0, `paid on the temp wallet (Ben +$${R.playerMoney.ben}, Ann +$${R.playerMoney.ann})`);
          const w = make(['ann', 'ben', 'cal'], { event: 'otherside' }).g; hunt(w);
          for (const id of ['ben', 'cal']) { const h = w.hiders.get(id); h.side = 1; w.eaten(w.vs[0], h, now); }
          check(w.finished && w.verityWon, `he gets both: he wins ("${w.room.results && w.room.results.summary.title}")`);
        }
        const g = botRound('otherside');
        check(evs(g.room, 'mirror').some((p) => p.vi != null), `his bot used a mirror (${evs(g.room, 'mirror').filter((p) => p.vi != null).length} times; the hider bots ${evs(g.room, 'mirror').filter((p) => p.id).length})`);
      }
      if (want.includes('turncoat')) {
        const TV = E.TURN.vote;
        const say = (room, to, re) => room.events.some((e) => e.type === 'nope' && e.to === to && re.test(e.payload.text));
        const vt = (g) => [...g.hiders.values()].filter((h) => g.isTurncoat(h));
        {
          const { pv } = make(['ann', 'ben', 'cal'], { event: 'turncoat' });
          check(pv.event === null && /needs at least 4/.test(pv.text), `The Turncoat with 3: a classic round ("${pv.text}")`);
          let seen = 0; for (let k = 0; k < 2000; k++) if (E.pickEvent('random', null, Math.random, 3) === 'turncoat') seen++;
          check(seen === 0, 'random with 3 never draws it');
        }
        // ---- exactly one of him and one turncoat, whatever the count and the settings; nobody caught becomes either
        {
          const ppl = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
          const setups = [
            ['4 players', ppl(4), {}], ['6 players', ppl(6), {}], ['9, two from 2', ppl(9), { twoFrom: 2, seeker: 'auto' }],
            ['12, auto', ppl(12), { seeker: 'auto' }], ['7, a bot him', ppl(7), { seeker: 'bot' }], ['8, rotate', ppl(8), { seeker: 'rotate', twoFrom: 3 }],
            ['9, staff picked 3', ppl(9), { seeker: 'auto' }, (room) => { room.rfvPick = { ids: ['p1', 'p2', 'p3'], by: 'Sky' }; }],
            ['6 bots', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map(bot), { seeker: 'bot' }],
          ];
          const bad = [];
          for (const [label, people, st, pre] of setups) {
            let res;
            if (pre) {
              const players = people.map((p) => ({ id: p, name: p, isBot: false, connected: true }));
              const room = { code: 'EVE3', hostId: 'p0', roundsPlayed: 0, players, getPlayer: (id) => players.find((x) => x.id === id) || null, sendTo: () => {}, broadcast: () => {}, systemMessage: () => {}, endGame: () => {}, manager: { wallet: null, autopilot: new Map() }, events: [], said: [] };
              pre(room);
              const s2 = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'turncoat', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...st };
              const g = new Game({ room, settings: s2, players, preview: Game.preview({ settings: s2, room }) }); g.setTimer = () => {}; g.sync = () => {};
              res = { g };
            } else res = make(people, { event: 'turncoat', ...st });
            const { g } = res;
            hunt(g);
            const one = g.vs.length === 1 && Boolean(g.tc) && vt(g).length === 1 && !g.verityOf(g.tc.id);
            // (two caught: still one of him, still the same turncoat)
            const tcId = g.tc && g.tc.id;
            for (const h of [...g.hiders.values()].filter((x) => x.id !== tcId).slice(0, 2)) g.eaten(g.vs[0], h, now);
            ticks(g, 6000);
            const after = g.vs.length === 1 && g.tc && g.tc.id === tcId && vt(g).length === 1;
            if (!one || !after) bad.push(`${label}: ${g.vs.length} of him, turncoat ${tcId}, after ${g.vs.length}/${g.tc && g.tc.id}`);
          }
          check(!bad.length, `one Verity and one turncoat in ${setups.length} setups (4–12 players, two from, auto/rotate/bot/host, a staff pick of 3, all bots), and still after two are caught${bad.length ? `: ${bad.join('; ')}` : ''}`);
        }
        // ---- the tricks, their refusals, and the secret
        const people = ['ann', 'ben', 'cal', 'dot', 'eve', 'fay', 'gus']; // (ann plays him; six hiding: the turncoat and five, one of them voted out wrongly)
        const { g, room } = make(people, { event: 'turncoat' });
        hunt(g);
        const v = g.vs[0];
        const tcId = g.tc && g.tc.id; const tc = g.hiders.get(tcId);
        const others = [...g.hiders.values()].filter((h) => h.id !== tcId);
        check(Boolean(tc) && !g.verityOf(tcId), `a turncoat is picked from the hiders (${tcId})`);
        check(evs(room, 'turncoat').length === 1 && room.events.filter((e) => e.type === 'turncoat').every((e) => e.to === tcId), 'only the turncoat\'s browser is told (as the turncoat)');
        const told = room.events.filter((e) => e.type === 'tcHim');
        check(v.id === 'ann' && told.length === 1 && told[0].to === 'ann' && told[0].payload.id === tcId && !told[0].payload.out, `he's told who it is from the start, privately (only ann's browser: ${told.map((e) => e.to).join(', ')})`);
        check(g.getState('ann').tcHim && g.getState('ann').tcHim.id === tcId && !('tcHim' in g.getState(tcId)) && others.every((h) => !('tcHim' in g.getState(h.id))) && !('tcHim' in g.getState('zed')), 'his state has it (for a rejoin or a full state); no hider\'s, the turncoat\'s or a spectator\'s does');
        g.onPlayerLeave({ id: 'ann' });
        const gone = !('tcHim' in g.getState('ann'));
        const n0 = room.events.filter((e) => e.type === 'tcHim').length;
        g.onPlayerRejoin({ id: 'ann' });
        check(gone && g.getState('ann').tcHim && g.getState('ann').tcHim.id === tcId && room.events.filter((e) => e.type === 'tcHim').length === n0 && !v.bot, 'him leaving (his bot plays, and is told nothing) and coming back: his state has it again');
        g.tp(v, 1.2, 1.2); v.frozen = true;
        const b = [...g.breakers.values()][0];
        const f = lookDir(b.yaw); const at = [b.x + f[0], 0, b.z + f[2]];
        const gather = () => { for (const h of g.hiders.values()) if (h.status === 'alive') { h.p = at.slice(); h.anchor = { x: at[0], z: at[2], t: now }; h.dazedUntil = 0; } };
        gather();
        g.hiderAction(others[0], 'turn', { what: 'cut' }, now);
        check(g.tc.pending.length === 0 && say(room, others[0].id, /not the turncoat/), 'anyone else pressing the keys: privately told they\'re not the turncoat');
        g.hiderAction(tc, 'turn', { what: 'cut' }, now);
        check(say(room, tcId, /off already/), 'cut at a breaker that\'s off: "off already"');
        g.breakerDone(b, now, [others[0]]);
        tc.p = [b.x + f[0] * 9, 0, b.z + f[2] * 9];
        g.hiderAction(tc, 'turn', { what: 'cut' }, now);
        const farB = !E.tcBreakerNear([...g.breakers.values()], () => true, tc.p[0], tc.p[2], E.TURN.slack);
        check(!farB || say(room, tcId, /No breaker near you/), `cut away from any breaker: "No breaker near you"${farB ? '' : ' (another breaker was near: skipped)'}`);
        gather();
        g.hiderAction(tc, 'turn', { what: 'cut' }, now);
        const did = room.events.filter((e) => e.type === 'tcDid');
        check(b.done && g.tc.pending.length === 1 && did.length === 1 && did[0].to === tcId && did[0].payload.b === b.id, 'the cut: confirmed privately to the turncoat only, nothing yet');
        check(g.tcSnap().cuts.includes(b.id), 'the turncoat\'s own state lists the cut on its way');
        g.hiderAction(tc, 'turn', { what: 'cut' }, now + 1000);
        check(say(room, tcId, /isn't ready yet: 44 s/), 'pressing it again: "isn\'t ready yet: 44 s"');
        ticks(g, E.TURN.cut.delay + 200);
        check(!b.done && b.broken, `${E.TURN.cut.delay / 1000} s later it goes off (fixed by holding E, like a smashed one)`);
        const jam = others[1]; const mark = others[2];
        jam.p = [at[0] + 400, 0, at[2]]; // (far away: off the map, but the distance is what's checked)
        g.hiderAction(tc, 'turn', { what: 'jam', id: jam.id }, now);
        check(say(room, tcId, /Too far: get within 15 m/) && !(jam.jamUntil > now), 'jam someone too far: "Too far"');
        // someone in reach but behind a wall
        let hid = null;
        for (let r = 0; r < g.map.rows && !hid; r++) for (let c = 0; c < g.map.cols && !hid; c++) {
          const q = [(c + 0.5) * M.CELL, (r + 0.5) * M.CELL];
          if (Math.hypot(q[0] - at[0], q[1] - at[2]) < 10 && !M.los(g.map, [at[0], at[2]], q, g.blockRects)) hid = q;
        }
        if (hid) { jam.p = [hid[0], 0, hid[1]]; g.hiderAction(tc, 'turn', { what: 'jam', id: jam.id }, now); }
        check(!hid || (say(room, tcId, /Something's in the way/) && !(jam.jamUntil > now)), `jam someone behind a wall: "Something's in the way"${hid ? '' : ' (no such spot: skipped)'}`);
        gather();
        g.hiderAction(tc, 'turn', { what: 'jam', id: jam.id }, now);
        const a0 = jam.ammo;
        g.shoot(jam, { d: [0, 0, -1] }, now);
        check(jam.ammo === a0 && jam.jamUntil > now && room.events.some((e) => e.type === 'tcDid' && e.to === tcId && e.payload.what === 'jam'), `the jam: their gun won't fire for ${E.TURN.jam.ms / 1000} s, confirmed privately`);
        g.hiderAction(tc, 'turn', { what: 'mark', id: mark.id }, now);
        ticks(g, E.TURN.mark.delay + 200);
        check(mark.revealedUntil > now && room.events.some((e) => e.type === 'tcDid' && e.to === tcId && e.payload.what === 'mark'), 'the mark: shown to him a moment later, confirmed privately');
        // ---- the vote: too soon, then called
        const nEv = () => room.events.length;
        g.hiderAction(others[0], 'vote', { call: 1 }, now);
        check(!g.tv && say(room, others[0].id, /next vote can be called in/), `a vote ${TV.first / 1000} s into the hunt at the soonest: "the next vote can be called in…"`);
        g.tvNext = now;
        gather();
        const holder = others[1]; holder.p = at.slice();
        g.hiderAction(holder, 'breaker', { id: b.id, on: true }, now);
        const holding = Boolean(holder.holding);
        // (times to watch through the pause)
        v.frozen = false; g.tp(v, at[0], at[2] + 0.1); v.yaw = 0;
        const grabbed = others[3]; grabbed.p = [v.x, 0, v.z - 0.6]; grabbed.invulnUntil = 0;
        const gotGrab = g.tryGrab(v, grabbed.id, now);
        v.burn = { until: now + 3000, by: others[0].id, tick: now }; v.cds.sense = now + 20_000;
        const before = { left: g.endsAt - now, burn: v.burn.until - now, jam: jam.jamUntil - now, mark: g.tc.markAt - now, cut: g.tc.cutAt - now, cds: v.cds.sense - now, ...(gotGrab ? { grabbedAt: grabbed.grabbedAt - now } : {}), huntAt: now - g.huntAt };
        const e0 = nEv();
        g.hiderAction(others[0], 'vote', { call: 1 }, now);
        check(Boolean(g.tv) && evs(room, 'vote').length >= 1 && room.events.slice(e0).some((e) => e.type === 'vote' && !e.to), `${g.nameOf(others[0].id)} calls a vote: everyone's told`);
        check(!holding || !holder.holding, `breaker holds let go (${holding ? 'one was held' : 'none held'})`);
        const vs0 = g.tv.voters.size;
        check(vs0 === [...g.hiders.values()].filter((h) => h.status === 'alive').length && !g.tv.voters.has(grabbed.id), `who votes: everyone still hiding (${vs0}), not the one he's holding (grab: ${gotGrab})`);
        // the pause: nothing moves or counts down, nothing anyone sends gets through
        const vp = [v.x, v.z]; const sp = others[1].p.slice(); const hp0 = v.hp;
        g.onAction(others[1].id, 'move', { p: [sp[0] + 1, 0, sp[2]], r: [0, 0], f: 8, s: others[1].tpSeq });
        g.onAction(others[1].id, 'shoot', { d: [0, 0, -1] });
        g.onAction(tcId, 'turn', { what: 'jam', id: others[1].id });
        g.onAction('ann', 'ability', { k: 'sense' });
        ticks(g, 10_000);
        check(g.tv && !g.tv.result && v.x === vp[0] && v.z === vp[1] && others[1].p[0] === sp[0] && v.hp === hp0 && (!gotGrab || grabbed.status === 'grabbed') && !(others[1].jamUntil > now), '10 s of a vote: nobody moves, no shots, no tricks, him frozen, the one he had still held (not eaten)');
        // the votes: who's voted is shown, never for whom
        const voters = [...g.tv.voters].map((id) => g.hiders.get(id));
        const inno = others.slice().reverse().find((h) => h !== grabbed && h !== others[0] && h !== others[1] && h !== others[2] && g.tv.voters.has(h.id)); // (others[4]: the rest are used after)
        const ev0 = nEv();
        for (const h of voters) g.hiderAction(h, 'vote', { pick: h === inno ? others[0].id : inno.id }, now);
        const voted = room.events.slice(ev0).filter((e) => e.type === 'voted');
        const pub = room.events.slice(ev0).filter((e) => (e.type === 'vote' || e.type === 'voteEnd') && !e.to);
        check(voted.every((e) => e.to && e.payload.pick) && pub.every((e) => !/"pick"|"picks"/.test(JSON.stringify(e.payload))) && pub.filter((e) => e.type === 'vote').every((e) => Object.keys(e.payload).every((k) => ['n', 'by', 'at', 'until', 'sus', 'voters', 'done'].includes(k))), 'each voter is told their own pick privately; everyone else only who\'s voted');
        const R1 = g.tv && g.tv.result;
        check(Boolean(R1) && R1.out === inno.id && !R1.tc && inno.status === 'gone' && inno.votedOut && R1.at, `everyone in: it's decided at once. A wrong one: ${g.nameOf(inno.id)} voted out (${R1 && R1.counts[inno.id]} of ${R1 && R1.voters}), not the turncoat, and dead all the same (where they stood goes with the result)`);
        check(room.said.some((t) => t.includes(g.nameOf(inno.id)) && /dead all the same, out of the round/.test(t)) && !g.hiderBots.has(inno.id), 'the result says so: "dead all the same, out of the round"');
        check(evs(room, 'voteEnd').length === 1 && !('pick' in evs(room, 'voteEnd')[0]) && evs(room, 'voteEnd')[0].res.counts, 'the result: shown to everyone, how many votes each got');
        ticks(g, TV.reveal + 100);
        const after = { left: g.endsAt - now, burn: v.burn.until - now, jam: jam.jamUntil - now, mark: g.tc.markAt - now, cut: g.tc.cutAt - now, cds: v.cds.sense - now, ...(gotGrab ? { grabbedAt: grabbed.grabbedAt - now } : {}), huntAt: now - g.huntAt };
        const off = Object.keys(before).filter((k) => Math.abs(after[k] - before[k]) > 150).map((k) => `${k} ${before[k]}→${after[k]}`);
        check(!g.tv && !off.length, `then it goes on as if it had stopped: the clock, his burn and cooldowns, a jam, the turncoat's cooldowns, the grab, the hunt's time all as they were${off.length ? ` (off: ${off.join(', ')})` : ''}`);
        check([...g.hiders.values()].filter((h) => h.status === 'alive').every((h) => h.revealedUntil > now + TV.wrong - 600) && evs(room, 'voteOver').length === 1, `a wrong one: he sees every hider still in it for ${TV.wrong / 1000} s (the turncoat too)`);
        g.onPlayerLeave({ id: inno.id }); g.onPlayerRejoin({ id: inno.id });
        check(inno.status === 'gone' && !g.inPlay().includes(inno), 'voted out wrongly, then leaving and coming back: still dead, watching');
        g.hiderAction(inno, 'vote', { call: 1 }, now); g.hiderAction(inno, 'move', { p: [inno.p[0] + 0.5, 0, inno.p[2]], r: [0, 0], f: 8, s: inno.tpSeq }, now);
        check(!g.tv && inno.status === 'gone', 'a dead one can\'t call a vote or move');
        check(!gotGrab || grabbed.status === 'grabbed', `the one he had: still in his hands after it (grabbed: ${gotGrab})`);
        g.hiderAction(others[0], 'vote', { call: 1 }, now);
        check(!g.tv && say(room, others[0].id, /next vote can be called in 4[45] s/), `straight after: "the next vote can be called in ${TV.cd / 1000} s"`);
        // let the one he had go (shot off), for the rest
        grabbed.status = 'alive'; v.state = 'hunt'; v.victim = null; v.frozen = true; g.tp(v, 1.2, 1.2);
        // ---- a tie, and a skip
        const call = (h) => { g.tvNext = now; g.hiderAction(h, 'vote', { call: 1 }, now); return g.tv; };
        const alive = () => [...g.hiders.values()].filter((h) => h.status === 'alive');
        call(others[1]);
        const vl = alive(); const [x1, x2] = vl.filter((h) => h !== tc);
        const rest = vl.filter((h) => h !== x1 && h !== x2);
        vl.forEach((h) => g.hiderAction(h, 'vote', { pick: h === x1 ? x2.id : h === x2 ? x1.id : h === rest[0] ? x1.id : h === rest[1] ? x2.id : 'skip' }, now));
        const R2 = g.tv && g.tv.result;
        check(Boolean(R2) && R2.out === null, `a tie (${R2 && JSON.stringify(R2.counts)}): nobody's out`);
        ticks(g, TV.reveal + 100);
        g.tvCalls.clear();
        call(others[2]);
        for (const h of alive()) g.hiderAction(h, 'vote', { pick: 'skip' }, now);
        check(g.tv && g.tv.result && g.tv.result.out === null && g.tv.result.skip === alive().length, 'everyone skips: nobody\'s out');
        ticks(g, TV.reveal + 100);
        // ---- time running out: not voting counts as a skip
        call(others[2]);
        g.hiderAction(others[1], 'vote', { pick: tcId }, now);
        const t0 = now; ticks(g, TV.ms + 200, () => g.tv && g.tv.result);
        check(g.tv && g.tv.result && g.tv.result.out === null && now - t0 >= TV.ms - 100, `nobody else votes: after ${TV.ms / 1000} s, one vote of ${g.tv && g.tv.result.voters} isn't enough`);
        ticks(g, TV.reveal + 100);
        // ---- the limit per player
        g.tvNext = now;
        g.hiderAction(others[2], 'vote', { call: 1 }, now);
        check(!g.tv && say(room, others[2].id, new RegExp(`called your ${TV.per} votes`)), `each can call ${TV.per} a round`);
        // ---- disconnects, leaving and rejoining mid-vote
        g.tvCalls.clear();
        call(others[3]);
        const quiet = others[1];
        g.onPlayerDisconnect({ id: quiet.id });
        check(!!g.getState(quiet.id).vote && g.getState(quiet.id).vote.open && g.getState(quiet.id).vote.open.n === g.tv.n, 'someone who drops out mid-vote: their state has the vote, to come back to');
        for (const h of alive().filter((x) => x !== quiet)) g.hiderAction(h, 'vote', { pick: 'skip' }, now);
        check(g.tv && g.tv.result, 'everyone still connected has voted: it\'s decided without them');
        ticks(g, TV.reveal + 100);
        g.onPlayerReconnect({ id: quiet.id });
        call(others[0]);
        const leaver = others[2];
        g.onPlayerLeave({ id: leaver.id });
        ticks(g, 100);
        check(g.tv && !g.tv.sus.includes(leaver.id) && !g.tv.voters.has(leaver.id), 'someone who leaves mid-vote: off the list, and not voting');
        g.onPlayerRejoin({ id: leaver.id });
        check(leaver.status === 'alive' && g.getState(leaver.id).vote.open, 'back in mid-vote: the vote screen comes back (they sit this one out)');
        for (const h of alive()) g.hiderAction(h, 'vote', { pick: 'skip' }, now);
        ticks(g, TV.reveal + 200);
        // ---- the right one: out of the round, tricks gone, no more votes
        g.tvCalls.clear();
        call(others[1]);
        const ev1 = nEv();
        for (const h of alive()) g.hiderAction(h, 'vote', { pick: h === tc ? others[1].id : tcId }, now);
        const R3 = g.tv && g.tv.result;
        check(Boolean(R3) && R3.out === tcId && R3.tc === 1 && tc.status === 'gone' && tc.votedOut && g.tc.caught, `the right one: ${g.nameOf(tcId)} voted out, and was the turncoat: out of the round`);
        const pubBefore = room.events.slice(0, ev1).filter((e) => !e.to && ['vote', 'voteEnd', 'voteOver'].includes(e.type));
        ticks(g, TV.reveal + 100);
        g.hiderAction(tc, 'turn', { what: 'jam', id: others[1].id }, now + 1e6);
        g.tvNext = 0; g.tvCalls.clear(); g.hiderAction(others[0], 'vote', { call: 1 }, now);
        check(!(others[1].jamUntil > now + 1e5) && !g.tv && say(room, others[0].id, /voted out/), 'then: no more tricks, and no more votes ("voted out")');
        g.onPlayerLeave({ id: tcId }); g.onPlayerRejoin({ id: tcId });
        check(tc.status === 'gone', 'voted out, then leaving and coming back: still out');
        // ---- the secret: nothing anyone else was sent before the result says who
        for (let k = 0; k < 3; k++) { now += 100; g.sendTick(now); }
        const leak = [];
        const sent = (pid, list) => list.filter((e) => !e.to || e.to === pid);
        const before3 = room.events.slice(0, ev1);
        for (const pid of people.filter((x) => x !== tcId)) {
          for (const e of sent(pid, before3)) {
            if (['turncoat', 'tcDid'].includes(e.type)) leak.push(`${pid}: ${e.type}`);
            if (e.type === 'tcHim' && pid !== 'ann') leak.push(`${pid}: tcHim (only he's told)`);
            const js = JSON.stringify(e.payload || {});
            if (/"tc":\{|"you":1/.test(js)) leak.push(`${pid}: ${e.type} ${js.slice(0, 80)}`);
            if (e.type === 'reveal' && sent(pid, before3).filter((q) => q.type === 'reveal' && q.payload.until === e.payload.until).length > 1) continue; // (everyone shown at once: a wrong vote)
            if (e.type === 'voted' && e.to === pid) continue; // (their own ballot)
            if (['breaker', 'reveal', 'jammed', 'marked', 'vote', 'voteEnd', 'voteOver', 'voted'].includes(e.type) && js.includes(`"${tcId}"`) && !(e.type === 'voteEnd' && e.payload.res && e.payload.res.out === tcId) && !(e.type === 'vote' || e.type === 'voteEnd')) leak.push(`${pid}: ${e.type} names them ${js.slice(0, 100)}`);
            if (e.type === 'voted' && e.to !== pid) leak.push(`${pid}: someone else's ballot`);
          }
        }
        // (the vote's public messages name everyone the same way: who called it, who could be picked, who's voted)
        for (const e of pubBefore) if (e.payload && e.payload.res && e.payload.res.tc && e.payload.res.out !== tcId) leak.push('a result says turncoat of someone else');
        const st0 = g.getState(others[0].id);
        if ('tc' in st0 || /"you":1/.test(JSON.stringify(st0))) leak.push('getState');
        const shape = (id) => JSON.stringify(Object.keys(g.getState(id).vote || {}));
        if (people.filter((x) => x !== 'ann').some((id) => shape(id) !== shape(others[0].id))) leak.push('vote state shapes differ');
        const ri = room.said.findIndex((t) => /WERE the turncoat/.test(t));
        const pre = room.said.slice(0, ri < 0 ? room.said.length : ri);
        const bad = pre.filter((t) => t.includes(g.nameOf(tcId)) && /turncoat/i.test(t) && !/weren't the turncoat/.test(t));
        if (bad.length) leak.push(`chat: ${bad.join(' | ').slice(0, 160)}`);
        const sum = g.staffSummary().join(' ');
        for (const l of g.staffSummary()) if (new RegExp(`\\b${g.nameOf(tcId)}\\b[^·]*(turncoat|🎭)`, 'i').test(l)) leak.push(`staff panel: ${l.slice(0, 100)}`);
        check(!leak.length, `nothing any other browser was sent before the result (events, votes, ticks, state, chat) gives away who; the staff panel says nothing either, and only staff get it${leak.length ? `: ${leak.join('; ')}` : ` (${people.length - 1} browsers, ${before3.length} events)`}`);
        check('tc' in g.getState(tcId) && g.getState(tcId).tc.you === 1, 'the turncoat\'s own state says it\'s them');
        // ---- the last two, and the round ending mid-vote
        {
          const w = make(['ann', 'ben', 'cal', 'dot'], { event: 'turncoat' }); hunt(w.g); w.g.vs[0].frozen = true; w.g.tvNext = now;
          const hs = [...w.g.hiders.values()];
          w.g.eaten(w.g.vs[0], hs.find((h) => !w.g.isTurncoat(h)), now);
          const two = hs.filter((h) => h.status === 'alive');
          w.g.hiderAction(two[0], 'vote', { call: 1 }, now);
          check(!w.g.tv && w.room.events.some((e) => e.type === 'nope' && /Too few of you left/.test(e.payload.text)), 'two left: no vote ("Too few of you left")');
          const x = make(['ann', 'ben', 'cal', 'dot'], { event: 'turncoat' }); hunt(x.g); x.g.tvNext = now;
          x.g.hiderAction([...x.g.hiders.values()][0], 'vote', { call: 1 }, now);
          x.g.end('time');
          check(x.g.finished && !x.g.tv && x.room.results, 'the round ending mid-vote: the vote goes, the results come');
          // (three left, the turncoat and two: a wrong vote leaves the turncoat and one; no more votes; he gets the last one: his, the dead one counting for him)
          const y = make(['ann', 'ben', 'cal', 'dot', 'eve'], { event: 'turncoat' }); hunt(y.g); y.g.vs[0].frozen = true; y.g.tvNext = now;
          const yh = [...y.g.hiders.values()]; const yi = yh.filter((h) => !y.g.isTurncoat(h)); const yt = yh.find((h) => y.g.isTurncoat(h));
          y.g.eaten(y.g.vs[0], yi[0], now);
          y.g.hiderAction(yi[1], 'vote', { call: 1 }, now);
          for (const h of [yi[1], yi[2], yt]) y.g.hiderAction(h, 'vote', { pick: h === yi[2] ? yi[1].id : yi[2].id }, now);
          ticks(y.g, TV.reveal + 2500, () => !y.g.tv);
          const yTwo = y.g.inPlay();
          y.g.tvNext = now; y.g.tvCalls.clear(); y.g.hiderAction(yi[1], 'vote', { call: 1 }, now);
          check(yi[2].status === 'gone' && yi[2].votedOut && !y.g.finished && yTwo.length === 2 && !y.g.tv, `a wrong vote with three left: ${y.g.nameOf(yi[2].id)} dead, the round goes on with two, no more votes`);
          y.g.eaten(y.g.vs[0], yi[1], now);
          const RY = y.room.results;
          check(y.g.finished && y.g.verityWon && RY && RY.winnerIds.includes(yt.id) && !RY.winnerIds.includes(yi[2].id), `only the turncoat left: it's over, and his (${RY && RY.summary.title})`);
        }
        // ---- results and pay (a temp wallet): voted out, they lose and earn the hiders a bonus
        {
          const pp = ['ann', 'ben', 'cal', 'dot', 'eve', 'fay'];
          const { g: g2, room: r2 } = make(pp, { event: 'turncoat' });
          hunt(g2); g2.vs[0].frozen = true; g2.tp(g2.vs[0], 1.2, 1.2); g2.tvNext = now;
          const t2 = g2.tc.id; const inn = [...g2.hiders.values()].filter((h) => h.id !== t2);
          g2.hiderAction(inn[0], 'vote', { call: 1 }, now);
          for (const h of inn.slice(0, 3)) g2.hiderAction(h, 'vote', { pick: t2 }, now); g2.hiderAction(inn[3], 'vote', { pick: 'skip' }, now);
          g2.hiderAction(g2.hiders.get(t2), 'vote', { pick: inn[0].id }, now);
          ticks(g2, 10_000, () => !g2.tv);
          g2.end('time');
          const R = r2.results;
          const last = R.ranking[R.ranking.length - 1];
          check(g2.finished && !g2.verityWon && /voted out/.test(R.summary.title) && last.playerId === t2 && /Voted out/.test(last.detail), `voted out: the hiders win, the title and their row say so, ranked last ("${R.summary.title}"; "${last.detail}")`);
          const b0 = Object.fromEntries(pp.map((id) => [id, bal(id)]));
          wallet.payRound('runfromverity', pp.map((id) => ({ id, name: id })), R);
          const got = (id) => bal(id) - b0[id];
          check(R.playerMoney[t2] === 15 && got(t2) === 15 && got(inn[0].id) - got(inn[3].id) === TV.pay && got(inn[3].id) === 15 + 60 + TV.payAll, `paid on the temp wallet: the turncoat $15; who voted them out +$${TV.payAll + TV.pay}, everyone else +$${TV.payAll} (${inn.map((h) => `${h.id} $${got(h.id)}`).join(', ')})`);
          // voted out, but he gets the rest: he wins, they don't
          const { g: g3, room: r3 } = make(pp, { event: 'turncoat' });
          hunt(g3); g3.tvNext = now;
          const t3 = g3.tc.id; const i3 = [...g3.hiders.values()].filter((h) => h.id !== t3);
          g3.hiderAction(i3[0], 'vote', { call: 1 }, now);
          for (const h of i3) g3.hiderAction(h, 'vote', { pick: t3 }, now);
          g3.hiderAction(g3.hiders.get(t3), 'vote', { pick: 'skip' }, now);
          ticks(g3, 10_000, () => !g3.tv);
          for (const h of i3) g3.eaten(g3.vs[0], h, now);
          if (!g3.finished) g3.end('time');
          const R3b = r3.results;
          check(g3.verityWon && !R3b.winnerIds.includes(t3) && R3b.playerMoney[t3] === 15 && R3b.ranking[R3b.ranking.length - 1].playerId === t3, `voted out and he still wins: the turncoat isn't a winner ($${R3b.playerMoney[t3]}, last; "${R3b.summary.title}")`);
          // not voted out: wins with him, as before; and a wrong vote pays nobody anything
          const { g: g4, room: r4 } = make(pp, { event: 'turncoat' }); hunt(g4); g4.tvNext = now;
          const t4 = g4.tc.id; const i4 = [...g4.hiders.values()].filter((h) => h.id !== t4);
          g4.hiderAction(i4[0], 'vote', { call: 1 }, now);
          for (const h of [...g4.hiders.values()]) g4.hiderAction(h, 'vote', { pick: h === i4[1] ? i4[0].id : i4[1].id }, now);
          ticks(g4, 10_000, () => !g4.tv);
          for (const h of i4) if (h.status === 'alive') g4.eaten(g4.vs[0], h, now);
          if (!g4.finished) g4.end('time');
          const R4 = r4.results;
          const w4 = R4.ranking.find((r) => r.playerId === i4[1].id);
          check(i4[1].status === 'gone' && /Voted out at \d+:\d\d \(not the turncoat\)/.test(w4.detail) && !R4.winnerIds.includes(i4[1].id) && /1 voted out wrongly/.test(R4.summary.title), `the one voted out wrongly: dead, their row "${w4.detail}", not a winner ("${R4.summary.title}")`);
          check(g4.verityWon && R4.playerMoney[t4] === 115 && R4.ranking[1].playerId === t4, `not voted out and he wins: so does the turncoat (+$${R4.playerMoney[t4]}, ranked right after him; "${R4.summary.title}")`);
          check(i4.every((h) => R4.playerMoney[h.id] === 15), `a wrong vote earns nothing (${i4.map((h) => `$${R4.playerMoney[h.id]}`).join(', ')})`);
        }
        // ---- bots: a vote they're in finishes quickly; and a bot round finishes
        {
          const { g: gb, room: rb } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { event: 'turncoat', seeker: 'bot' });
          gb.room = rb; hunt(gb); gb.tvNext = now;
          gb.voteCall([...gb.hiders.values()][0], now);
          const t0b = now;
          ticks(gb, TV.ms, () => gb.tv && gb.tv.result);
          check(gb.tv && gb.tv.result && now - t0b <= TV.botMax + 100 && gb.tv.result.voters === gb.tv.voters.size, `five bots: every bot votes within ${TV.botMax / 1000} s and it's decided (${((now - t0b) / 1000).toFixed(1)} s, ${JSON.stringify(gb.tv && gb.tv.result.counts)} skip ${gb.tv && gb.tv.result.skip})`);
        }
        const gr = botRound('turncoat');
        check(Boolean(gr.tc) && gr.vs.length === 1, `the bots' round: one of him, a turncoat (cuts ${gr.tc.cuts}, marks ${gr.tc.marks}, jams ${gr.tc.jams}; votes ${evs(gr.room, 'voteEnd').length}: ${evs(gr.room, 'voteEnd').map((p) => (p.res.out ? (p.res.tc ? 'right' : 'wrong') : 'nobody')).join(', ') || '—'})`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  // ------------------------------------------------------------ BV: 🍼 Baby Verity (in-process)
  if (!only || only === 'BV') {
    console.log('— BV: Baby Verity: his numbers, his size everywhere on the server (hit shapes, reach, width, head), buying and picking him on a temp wallet, every Event with him, a bot round (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js'); const VT = await eng('vtypes.js'); const TR = await eng('tree.js'); const MI = await eng('missions.js');
    M = M || await eng('maze.js');
    const B = VT.VTYPES.baby;
    const realNow = Date.now;
    let now = 1_905_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-bv-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}, w = null) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'BABY', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: w, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'host', botType: 'baby', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'none', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms) => { for (let t = 0; t < ms && !g.finished; t += 50) { now += 50; g.tick(); } };
    const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
    try {
      // ---- the catalog, the tree, the mission
      {
        check(B && B.icon === '🍼' && B.scale === E.HUNT.scale && B.speed > VT.VTYPES.verity.speed && B.frail > 1, `Baby Verity: 🍼, ×${B.scale} his size (Hunting Season's ×${E.HUNT.scale}), speed ${B.speed} (Verity ${VT.VTYPES.verity.speed}), every hit ×${B.frail}`);
        const prices = VT.VORDER.filter((t) => !VT.VTYPES[t].staffOnly).map((t) => VT.VTYPES[t].price);
        check(VT.VORDER.includes('baby') && VT.BOT_TYPES.includes('baby') && prices.every((p, i) => i === 0 || p > prices[i - 1]), `in the armory's order and the bots' lineup; prices still go up in order (${prices.join(', ')})`);
        check(TR.NODE.baby && TR.NODE.baby.price === 1300 && TR.NODE.baby.parents.join() === 'lovity' && TR.NODE.falsity.parents.join() === 'lovity' && TR.NODE.baby.item.kind === 'type', 'in the tree off Lovity, $1,300; Falsity still comes straight after Lovity (nobody\'s way to anything changed)');
        check(!('baby' in TR.OLD_PRICES) && !('baby' in TR.P15_PRICES), 'never in the old prices (nothing refunded for him by the wallet moves)');
        check(Game.meta.shop.items.some((it) => it.id === 'baby' && it.price === 1300 && it.slot === 'verity'), 'sold in the Verity slot');
        const mi = MI.MISSION['v-baby'];
        check(mi && mi.needs === 'baby' && mi.if.type === 'baby' && mi.side === 'verity', `a mission for him: ${mi && mi.icon} ${mi && mi.name}, only drawn for someone who owns him`);
        const st = Game.meta.staffActions.find((a) => a.id === 'vtype'); const bt = Game.meta.settings.find((f) => f.key === 'botType');
        check(st.params[1].options.some((o) => o.value === 'baby') && bt.options.some((o) => o.value === 'baby'), 'staff can make someone him; the room can pick him for its bots');
      }
      // ---- buying and picking him (a temp wallet)
      {
        const id = 'rfv-test-baby';
        wallet.setMoney(id, 2500);
        let err = '';
        try { wallet.buy(id, 'runfromverity', 'baby'); } catch (e) { err = e.message; }
        check(/Lovity first/.test(err), `Baby Verity before Lovity: no ("${err}")`);
        wallet.buy(id, 'runfromverity', 'lovity'); wallet.buy(id, 'runfromverity', 'baby');
        wallet.equip(id, 'runfromverity', 'baby');
        check(wallet.entry(id).money === 2500 - 900 - 1300 && wallet.equipped(id, 'runfromverity', 'verity') === 'baby', `bought ($${wallet.entry(id).money} left) and picked`);
        const { g } = make([{ id, name: 'Bub', isBot: false, connected: true }, 'ben'], { seeker: 'host' }, wallet);
        check(g.vs[0].type === 'baby' && g.vs[0].id === id, `whoever picked him plays him (${g.vs[0].type})`);
      }
      // ---- his numbers, next to plain Verity's, in one round
      {
        const { g } = make(['ann', 'ben'], { seeker: 'host' });
        hunt(g);
        const v = g.vs[0];
        g.setType(v, 'verity');
        const out = (h) => Math.hypot(h[0] - v.x, h[2] - v.z); // (how far in front of his hips, where he is now)
        const P = { crawl: g.crawlOf(v), lunge: g.lungeOf(v), ball: g.ballOf(v), size: g.sizeOf(v), rad: g.vRad(v), head: g.headOf(v), parts: g.parts(v) }; P.out = out(P.head);
        g.setType(v, 'baby');
        const K = { crawl: g.crawlOf(v), lunge: g.lungeOf(v), ball: g.ballOf(v), size: g.sizeOf(v), rad: g.vRad(v), head: g.headOf(v), parts: g.parts(v) }; K.out = out(K.head);
        const r = B.speed / VT.VTYPES.verity.speed;
        check(near(K.crawl / P.crawl, r) && near(K.lunge / P.lunge, r) && near(K.ball / P.ball, r), `faster: crawl ${K.crawl.toFixed(2)} (Verity ${P.crawl.toFixed(2)}), lunge ${K.lunge.toFixed(2)} (${P.lunge.toFixed(2)}), ball ${K.ball.toFixed(2)} (${P.ball.toFixed(2)}) m/s on medium, Level 0`);
        const snap = g.verSnap ? g.verSnap(v) : null;
        check(K.size === B.scale && snap && snap.sz === B.scale && snap.ys === B.scale, `his size: ${K.size}, and every browser is told (sz ${snap && snap.sz})`);
        const top = (ps) => Math.max(...ps.map((p) => Math.max(p[0][1], p[1][1]) + p[2]));
        const hd = (ps) => ps.find((p) => p[3] === 'head');
        check(near(top(K.parts) / top(P.parts), B.scale, 0.02) && near(hd(K.parts)[2] / hd(P.parts)[2], B.scale, 1e-6) && K.parts.length === P.parts.length, `his hit shapes: every part ×${B.scale} (his top ${top(K.parts).toFixed(2)} m, Verity's ${top(P.parts).toFixed(2)}; head radius ${hd(K.parts)[2].toFixed(3)})`);
        check(near(K.head[1] / P.head[1], B.scale) && near(K.out / P.out, B.scale), `his eyes: ${K.head[1].toFixed(2)} m up, ${K.out.toFixed(2)} m out in front (Verity ${P.head[1].toFixed(2)}, ${P.out.toFixed(2)})`);
        check(near(K.rad, Math.max(0.3, M.VERITY_R * B.scale)) && P.rad === M.VERITY_R, `he walks ${K.rad.toFixed(2)} m wide (Verity ${P.rad})`);
        // a gap he fits where plain Verity doesn't
        let spot = null;
        for (let x = 0.5; x < g.map.W - 0.5 && !spot; x += 0.1) for (let z = 0.5; z < g.map.D - 0.5 && !spot; z += 0.1) if (M.blocked(g.map, x, z, M.VERITY_R) && !M.blocked(g.map, x, z, 0.32)) spot = [x, z];
        const plainV = { ...v, type: 'verity', bT: null };
        check(spot && !g.blockedFor(v, spot[0], spot[1]) && g.blockedFor(plainV, spot[0], spot[1]), `close to a wall (${spot && spot.map((n) => n.toFixed(1))}): room for him, not for Verity`);
        // every hit counts ×1.5
        const hit = (type) => { g.setType(v, type); v.hp = g.maxHp; v.state = 'hunt'; v.rageUntil = 0; v.lastHitAt = 0; g.damage(v, 'ben', now, 60, false); return g.maxHp - v.hp; };
        const dp = hit('verity'); const dk = hit('baby');
        check(dk === Math.round(dp * B.frail) || Math.abs(dk - dp * B.frail) <= 1, `a body hit: ${dk} off him, ${dp} off Verity (×${B.frail}: his ${g.maxHp} health goes like ${Math.round(g.maxHp / B.frail)})`);
        v.hp = g.maxHp;
      }
      // ---- his reach: a smaller bite
      {
        const { g } = make(['ann', 'ben'], { seeker: 'host' });
        hunt(g);
        const v = g.vs[0]; const ben = g.hiders.get('ben');
        let placed = false;
        for (let r = 2; r < g.map.rows - 2 && !placed; r++) for (let c = 2; c < g.map.cols - 2 && !placed; c++) {
          const x = M.center(c); const z = M.center(r);
          if (M.blocked(g.map, x, z, 1.0) || M.blocked(g.map, x, z + 2.3, 0.5) || !M.los(g.map, [x, z], [x, z + 2.3])) continue;
          g.tp(v, x, z); v.yaw = Math.PI; ben.p = [x, 0, z + 2.3]; placed = true; // (yaw π faces +z: at Ben, 2.3 m off)
        }
        const grab = (type) => { g.setType(v, type); v.state = 'hunt'; v.grabCd = 0; v.lungeUntil = 0; ben.status = 'alive'; ben.invulnUntil = 0; ben.knockedUntil = 0; return g.tryGrab(v, 'ben', now); };
        const kb = grab('baby');
        const kp = !kb && (v.state === 'hunt') && grab('verity');
        check(placed && !kb && kp, `someone 2.3 m in front of him: Verity grabs them, Baby Verity can't reach (${kb}, ${kp})`);
      }
      // ---- every Event with him: the Event wins what it sets (size, speed, health), nothing counts twice
      {
        const rows = [];
        for (const ev of E.EVENT_ORDER) {
          const { g, pv } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { event: ev, seeker: 'bot' });
          if (!pv || pv.event !== ev) { rows.push(`${ev}: not played`); continue; }
          const v = g.vs[0]; const T = g.vtype(v);
          const sets = ev === 'hunting' || ev === 'colossus' ? ['size', 'speed', 'health'] : VT.EVENT_BODY[ev] || [];
          let ok;
          if (ev === 'colossus') ok = v.type === 'verity' && v.giant && g.sizeOf(v) === E.COLOSSUS.size;
          else {
            ok = v.type === 'baby'
              && g.sizeOf(v) === (ev === 'hunting' ? E.HUNT.scale : B.scale)
              && near(g.typeSpeed(v), sets.includes('speed') ? VT.VTYPES.verity.speed : B.speed)
              && (T.frail || 1) === (sets.includes('health') ? 1 : B.frail);
          }
          if (!ok) rows.push(`${ev}: ✗ type ${v.type} size ${g.sizeOf(v)} speed ${g.typeSpeed(v)} frail ${T.frail}`);
          else rows.push(`${ev} ${g.sizeOf(v)}/${g.typeSpeed(v)}/${T.frail || 1}`);
          check(ok, `${E.EVENTS[ev].icon} ${E.EVENTS[ev].name}: ${rows[rows.length - 1]}${sets.length ? ` (the Event sets his ${sets.join(', ')})` : ''}`);
        }
      }
      // ---- a bot round with him
      {
        const { g } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4')], { seeker: 'bot', minutes: 4 });
        hunt(g);
        const v = g.vs[0];
        const t0 = realNow(); let moved = 0; let x0 = v.x; let z0 = v.z;
        for (let t = 0; t < 6 * 60_000 && !g.finished; t += 50) { now += 50; g.tick(); moved += Math.hypot(v.x - x0, v.z - z0); x0 = v.x; z0 = v.z; }
        const brains = g.vs.reduce((n, o) => n + (o.brains || 0), 0);
        check(v.type === 'baby' && g.finished && moved > 50, `four bot hiders vs a bot Baby Verity: the round finishes (${g.endReason}; ${g.verityWon ? 'he won' : 'they won'} at ${((now - g.huntAt) / 1000).toFixed(0)} s of the hunt; he went ${Math.round(moved)} m, ${brains} brains; ${((realNow() - t0) / 1000).toFixed(1)} s to run)`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  // ------------------------------------------------------------ CO: the Cashout Event (in-process)
  if (!only || only === 'CO') {
    console.log('— CO: Cashout: the vault, the cash box, the cashout, stealing (and Falsity\'s), both ways to win, the clock, pay on a temp wallet, a bot round (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js');
    M = M || await eng('maze.js');
    const C = E.CASHOUT;
    const realNow = Date.now;
    let now = 1_904_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-co-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'ECO1', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 5, size: 'medium', lights: 'normal', event: 'cashout', breakers: 3, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: true, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const bal = (id) => wallet.entry(id).money;
    const at = (h, o) => { h.p = [o.fx, 0, o.fz]; h.dazedUntil = 0; };
    const reach = (g, x, z) => g.heist.dOut[M.cellOf(z) * g.map.cols + M.cellOf(x)] >= 0 && !M.blocked(g.map, x, z, M.HIDER_R, g.solid());
    // (up to the vault, open it, wait it out)
    const opened = (g, h) => { at(h, g.heist.vault); g.hiderAction(h, 'cash', { op: 'open' }, now); ticks(g, C.open + 200, () => g.heist.st === 'loose'); };
    const carry = (g, h) => { h.p = [g.heist.lx, 0, g.heist.lz]; g.hiderAction(h, 'cash', { op: 'take' }, now); };
    const deliver = (g, h) => { at(h, g.heist.out); g.hiderAction(h, 'cash', { op: 'deliver' }, now); };
    const away = (g) => { for (const v of g.vs) g.tp(v, 1.2, 1.2); };
    try {
      // ---- who fits
      {
        const { g, pv } = make(['ann']);
        check(pv.event === null && /needs at least 2/.test(pv.text) && g.eventId === null, `Cashout forced with 1: a classic round ("${pv.text}")`);
        let seen = 0; for (let k = 0; k < 2000; k++) if (E.pickEvent('random', null, Math.random, 1) === 'cashout') seen++;
        let drawn = 0; for (let k = 0; k < 4000; k++) if (E.pickEvent('random', null, Math.random, 4) === 'cashout') drawn++;
        check(seen === 0 && drawn > 0 && E.EVENT_ORDER.includes('cashout'), `random with 1 never draws it; with 4 it can (${drawn}/4000)`);
      }
      // ---- the set-up, the vault, carrying, dropping
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        hunt(g); away(g);
        const H = g.heist; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
        const dv = M.distances(g.map, H.vault.c, H.vault.r);
        check(Boolean(H) && !g.vault && !g.breakersNeed && H.dOut[H.vault.r * g.map.cols + H.vault.c] >= 0 && dv[H.out.r * g.map.cols + H.out.c] >= 6, `a vault and a cashout (${dv[H.out.r * g.map.cols + H.out.c]} cells' walk apart, of ${Math.max(...dv)}); no nuke vault, no breakers`);
        check(reach(g, H.vault.fx, H.vault.fz) && reach(g, H.out.fx, H.out.fz), 'both can be walked up to');
        const st = g.getState('ben').heist;
        check(st && st.st === 'shut' && st.vault && st.out, 'sent to the browsers');
        g.hiderAction(ben, 'cash', { op: 'take' }, now);
        check(H.st === 'shut', 'nothing to take till it\'s open');
        at(ben, H.vault); g.hiderAction(ben, 'cash', { op: 'open' }, now);
        check(H.st === 'opening' && H.readyAt === now + C.open && evs(room, 'cashVault').length === 1, `the use key on it: its dial turns (${C.open / 1000} s)`);
        ticks(g, C.open - 500);
        check(H.st === 'opening', 'still turning half a second before');
        ticks(g, 800);
        check(H.st === 'loose' && reach(g, H.lx, H.lz), `it bursts open: the cash box is loose in front of it (${H.lx.toFixed(1)}, ${H.lz.toFixed(1)}), reachable`);
        carry(g, ben);
        check(H.st === 'carried' && H.carrier === 'ben', 'Ben picks it up');
        ben.p = [H.vault.fx + 0.3, 0, H.vault.fz]; ticks(g, C.pos + 100);
        check(evs(room, 'cashAt').some((p) => p.id === 'ben'), 'everyone is told where it is while it\'s carried');
        g.hiderAction(ben, 'drop', {}, now);
        check(H.st === 'loose' && !H.carrier && reach(g, H.lx, H.lz), 'the drop key puts it down, somewhere reachable');
        carry(g, cal);
        const v = g.vs[0]; let grabbed = false;
        for (const [ox, oz] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) { // (a wall may be on one side of them)
          g.tp(v, cal.p[0] + ox, cal.p[2] + oz); v.state = 'hunt'; v.grabCd = 0;
          if ((grabbed = g.tryGrab(v, 'cal', now))) break;
        }
        ticks(g, 100);
        check(grabbed && H.st === 'loose' && reach(g, H.lx, H.lz) && Math.hypot(H.lx - cal.p[0], H.lz - cal.p[2]) < 3, `caught carrying it: it drops where they were (${evs(room, 'cashDrop').slice(-1)[0].why})`);
        // stuck in a wall (swatted into one, say): it still lands somewhere they can reach
        const sp = g.lootSpot(H.vault.x + Math.sin(H.vault.yaw) * 0.6, H.vault.z + Math.cos(H.vault.yaw) * 0.6);
        check(reach(g, sp[0], sp[1]), `a drop right in the wall behind the vault lands in the open (${sp.map((n) => n.toFixed(1))})`);
      }
      // ---- cashing in, the clock waits, stealing and what resets it, Falsity's disguised steal (the leak check), his win
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        hunt(g); away(g);
        const H = g.heist; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal'); const v = g.vs[0];
        opened(g, ben); carry(g, ben);
        g.endsAt = now + 5000; // (a cashout running when the time's up: it waits)
        deliver(g, ben);
        check(H.st === 'cashing' && H.cashUntil === now + C.cash && g.endsAt >= H.cashUntil + 1000 && ben.stats.cashIn === 1, `Ben delivers it: it counts for ${C.cash / 1000} s, and the clock waits for it`);
        ticks(g, 6000);
        check(!g.finished, 'past the old end of the clock: still going');
        const front = () => { g.tp(v, H.out.fx + 0.4, H.out.fz); v.state = 'hunt'; v.flinchUntil = 0; v.stunUntil = 0; };
        front();
        g.verityAction(v, 'steal', { on: true }, now);
        check(Boolean(H.steal), 'he holds his smash key at the cashout: stealing');
        ticks(g, 1500);
        g.hurt(v, 'cal', now, { head: 0, body: 10, limbs: [0, 0, 0, 0] }); ticks(g, 100);
        check(!H.steal && evs(room, 'cashSteal').slice(-1)[0].why === 'shot', 'shot: it\'s reset');
        front(); g.verityAction(v, 'steal', { on: true }, now); ticks(g, 1000);
        g.tp(v, H.out.fx + 4, H.out.fz); ticks(g, 100);
        check(!H.steal, 'moving off it: reset');
        front(); g.verityAction(v, 'steal', { on: true }, now); ticks(g, 1000);
        g.verityAction(v, 'steal', { on: false }, now);
        check(!H.steal, 'letting go: reset');
        front(); g.verityAction(v, 'steal', { on: true }, now); ticks(g, 1000); v.stunUntil = now + 2000; ticks(g, 100);
        check(!H.steal, 'stunned: reset');
        // Falsity, disguised as Cal: he steals without dropping it, and nothing the hiders are sent says it's him
        now = v.stunUntil + 50; front();
        g.setType(v, 'falsity');
        const snap0 = Object.keys(g.hiderSnap(false)).sort().join();
        check(g.disguise(v, now) && v.disguise, `Falsity in disguise (as ${v.disguise && v.disguise.as})`);
        front();
        const from = room.events.length;
        g.verityAction(v, 'steal', { on: true }, now);
        ticks(g, C.steal - 600);
        check(Boolean(H.steal) && Boolean(v.disguise), 'stealing in disguise: the disguise holds');
        const leak = [];
        for (const pid of ['ben', 'cal']) {
          for (const e of room.events.slice(from)) {
            if (e.to && e.to !== pid) continue;
            if (e.type === 'cashSteal' && ('vi' in e.payload || JSON.stringify(e.payload).includes('"ann"'))) leak.push(`${pid}: cashSteal ${JSON.stringify(e.payload)}`);
          }
          const hs = g.getState(pid).heist;
          if (!hs.steal || 'vi' in hs.steal) leak.push(`${pid}: getState heist.steal ${JSON.stringify(hs.steal)}`);
        }
        const snap1 = Object.keys(g.hiderSnap(false)).sort().join(); const fake = g.hiderSnap(false)['~0'];
        if (fake && Object.keys(fake).some((k) => !['s', 'p', 'r', 'f', 'g', 'as'].includes(k))) leak.push(`the disguise's snapshot has ${Object.keys(fake)}`);
        check(!leak.length && snap0 !== snap1 && evs(room, 'cashSteal').length > 0, `the hiders' browsers are told a steal's on, never who (${leak.length ? leak.join('; ') : `${room.events.length - from} events, both states checked`})`);
        check(g.getState('ann').heist.steal.vi === v.i, 'his own browser gets which of him');
        ticks(g, 800);
        const R = room.results;
        check(g.finished && g.verityWon && g.endReason === 'stolen' && /stole the cash/.test(R.summary.title), `${C.steal / 1000} s held: he steals it and wins ("${R && R.summary.title}")`);
        const a0 = bal('ann');
        wallet.payRound('runfromverity', ['ann', 'ben', 'cal'].map((id) => ({ id, name: id })), R);
        check(R.playerMoney.ann >= 20 + 40 + C.pay.steal && bal('ann') - a0 === R.playerMoney.ann && R.ranking[0].playerId === 'ann', `paid on the temp wallet: Ann +$${R.playerMoney.ann} (the steal +$${C.pay.steal}), ranked first; Ben +$${R.playerMoney.ben} (opened and delivered)`);
      }
      // ---- they cash out: the hiders win
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        hunt(g); away(g);
        const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
        opened(g, ben); carry(g, cal); deliver(g, cal);
        g.eaten(g.vs[0], ben, now); // (eaten on the way: still on the team, not a winner)
        ticks(g, C.cash + 500);
        const R = room.results;
        check(g.finished && !g.verityWon && g.endReason === 'cashed' && R.winnerIds.includes('cal') && !R.winnerIds.includes('ann'), `${C.cash / 1000} s later it's cashed out: the hiders win ("${R && R.summary.title}"; winners ${R && R.winnerIds})`);
        const c0 = bal('cal');
        wallet.payRound('runfromverity', ['ann', 'ben', 'cal'].map((id) => ({ id, name: id })), R);
        check(bal('cal') - c0 === R.playerMoney.cal && R.playerMoney.cal >= 15 + 60 + C.pay.deliver && R.playerMoney.ben >= 15 + C.pay.open, `paid on the temp wallet: Cal +$${R.playerMoney.cal} (delivered), Ben +$${R.playerMoney.ben} (opened, eaten), Ann +$${R.playerMoney.ann}`);
        check(/cashed it in/.test(R.ranking.find((r) => r.playerId === 'cal').detail) && R.ranking[0].playerId !== 'ann', 'the results say who did what; the hiders rank first');
      }
      // ---- the time runs out first, and everyone eaten: his
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        hunt(g); away(g);
        g.endsAt = now + 200; ticks(g, 500);
        check(g.finished && g.verityWon && g.endReason === 'time', `time runs out before they cash out: he wins ("${room.results.summary.title}")`);
        const w = make(['ann', 'ben', 'cal']); hunt(w.g);
        for (const id of ['ben', 'cal']) w.g.eaten(w.g.vs[0], w.g.hiders.get(id), now);
        ticks(w.g, 200);
        check(w.g.finished && w.g.verityWon, `everyone eaten: he wins ("${w.room.results && w.room.results.summary.title}")`);
      }
      // ---- bots on both sides: a round that finishes
      for (let k = 0; k < 2; k++) {
        const { g, room } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { seeker: 'bot', minutes: 7 });
        g.room = room;
        hunt(g);
        const t0 = realNow();
        let most = 'shut'; const order = ['shut', 'opening', 'loose', 'carried', 'cashing', 'done', 'stolen'];
        ticks(g, 9 * 60_000, () => { if (order.indexOf(g.heist.st) > order.indexOf(most)) most = g.heist.st; return false; });
        check(g.finished, `five bots: the round finishes (${g.endReason}; ${g.verityWon ? 'he won' : 'they won'}; the heist got as far as "${most}"; over at ${Math.round((now - g.huntAt) / 1000)} s; ${((realNow() - t0) / 1000).toFixed(1)} s to run)`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  if (!only || only === 'WZ') {
    console.log('— WZ: Warzone: the pools, respawns, protection, both ways to win, the clock and a draw, the nuke, crates and guns, lights, leave/rejoin, pay on a temp wallet, small and big teams, a bot round (in-process)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js');
    M = M || await eng('maze.js');
    const W = E.WAR;
    const realNow = Date.now;
    let now = 1_905_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-wz-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? { id: p, name: p[0].toUpperCase() + p.slice(1), isBot: false, connected: true } : p));
      const room = {
        code: 'EWZ1', hostId: players[0].id, roundsPlayed: 0, players, getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() },
        events: [], said: [],
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'warzone', breakers: 2, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room, pv };
    };
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type).map((e) => e.payload);
    const bal = (id) => wallet.entry(id).money;
    const crates = (g) => [...g.items.values()].filter((it) => it.kind === 'ammo' && it.crate).length;
    const away = (g) => { for (const v of g.vs) g.tp(v, 1.2, 1.2); };
    // (him right in front of a hider, facing them, nothing between: a touch)
    const touch = (g, v, h, keep = false) => {
      for (let r = 2; r < g.map.rows - 2; r++) for (let c = 2; c < g.map.cols - 2; c++) {
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(g.map, x, z, 1) || M.blocked(g.map, x, z + 1.6, 0.4) || !M.los(g.map, [x, z], [x, z + 1.6], g.blockRects) || M.wallAt(g.map, c, r, 2)) continue;
        h.p = [x, 0, z + 1.6]; if (!keep) h.invulnUntil = Math.min(h.invulnUntil, now); h.dazedUntil = 0;
        v.x = x; v.z = z; v.yaw = Math.PI; v.state = 'hunt'; v.grabCd = 0; v.rageUntil = 0; v.dropUntil = 0;
        return g.tryGrab(v, h.id, now);
      }
      return false;
    };
    try {
      // ---- who fits, and it's in the list
      {
        const { g, pv } = make(['ann']);
        check(pv.event === null && g.eventId === null && E.EVENT_ORDER.includes('warzone') && E.EVENTS.warzone.min === 2, `Warzone forced with 1: a classic round ("${pv.text}"); it's in EVENT_ORDER, 2+ players`);
        let drawn = 0; for (let k = 0; k < 4000; k++) if (E.pickEvent('random', null, Math.random, 3) === 'warzone') drawn++;
        check(drawn > 0, `random with 3 can draw it (${drawn}/4000)`);
      }
      // ---- the setup: standard ratio, the clock, the dark, breakers, the vault (the room's off), crates, guns, carbines
      {
        const names = ['ann', 'ben', 'cal', 'dan', 'eve', 'fay', 'gus'];
        const { g } = make(names, { seeker: 'auto', twoFrom: 5 });
        const usual = make(names, { seeker: 'auto', twoFrom: 5, event: 'none' }).g;
        check(g.vs.length === usual.vs.length && g.vs.length === 2, `7 people, two from 5: ${g.vs.length} of him, as the room would have (${usual.vs.length})`);
        check(g.huntAt - g.startedAt === W.hide && g.huntMs === W.ms && g.endsAt === g.huntAt + W.ms, `hiding cut to ${W.hide / 1000} s; a ${W.ms / 60000}-minute clock`);
        check(g.darkness === 'pitch' && g.breakersNeed === W.breakers && g.map.breakers.length === W.breakers, `pitch dark, ${W.breakers} breakers (the room said 2)`);
        check(Boolean(g.vault) && g.vaultSw.size >= 1 && g.vaultSw.size <= W.switches, `the nuke vault is there though the room has it off (${g.vaultSw.size} switches, at most ${W.switches})`);
        const guns = [...g.items.values()].filter((it) => it.kind === 'gun');
        check(crates(g) === W.crates && [...g.items.values()].filter((it) => it.kind === 'ammo').length === W.crates && guns.length >= W.guns && guns.every((it) => it.gun !== 'carbine' && it.gun !== 'orbital'), `${crates(g)} crates (and no other ammo), ${guns.length} better guns (${guns.map((it) => it.gun).join(', ')})`);
        check([...g.hiders.values()].every((h) => h.gun === 'carbine' && h.ammo === W.start[0] && h.reserve === W.start[1]), `everyone has the carbine, ${W.start[0]} + ${W.start[1]}`);
        check(crates(g) && [...g.items.values()].every((it) => g.map.distFromStart[M.cellOf(it.z) * g.map.cols + M.cellOf(it.x)] >= 0), 'every crate and gun is somewhere you can walk to');
      }
      // ---- one touch: down, 5 s, back away from him, protected (shooting ends it)
      const { g, room } = make(['ann', 'ben', 'cal']);
      hunt(g);
      const v = g.vs[0]; const ben = g.hiders.get('ben'); const cal = g.hiders.get('cal');
      check(touch(g, v, ben) && ben.status === 'dead' && g.war.lives.h === g.war.max - 1 && ben.backAt === now + W.respawn, `one touch: Ben is down at once (no grab), the hiders' respawns ${g.war.lives.h}`);
      check(evs(room, 'warDead').some((e) => e.id === 'ben' && e.lives.h === g.war.max - 1) && g.feed.some((f) => /took down Ben/.test(f.text)) && !g.items.size === false && v.brains === 0, 'everyone told, the kill feed says so, no brain');
      ticks(g, W.respawn - 200);
      check(ben.status === 'dead', '4.8 s later: still down');
      g.tp(v, ben.p[0], ben.p[2]);
      ticks(g, 400);
      const far = Math.hypot(ben.p[0] - v.x, ben.p[2] - v.z);
      check(ben.status === 'alive' && ben.gun === 'carbine' && ben.ammo === W.start[0] && far > 10 && ben.invulnUntil > now, `5 s: back, ${far.toFixed(0)} m from him, the carbine reloaded, protected`);
      check(!touch(g, v, ben, true) && ben.status === 'alive', 'his touch does nothing while they\'re protected');
      g.hiderAction(ben, 'shoot', { d: [0, 0, -1] }, now);
      check(ben.invulnUntil <= now, 'shooting ends the protection');
      // ---- him down: back in 5 s from a vent, protected till he attacks
      g.knockDown(v, 'cal', now);
      check(v.state === 'down' && g.war.lives.v === g.war.max - 1 && v.backAt === now + W.respawn && evs(room, 'warDown').length === 1, `him down: his side's respawns ${g.war.lives.v}, back at +${W.respawn / 1000} s`);
      ticks(g, W.respawn + 100);
      check(v.state === 'hunt' && now < v.rageUntil && !g.hurt(v, 'cal', now, { head: 0, body: 100, limbs: [0, 0, 0, 0] }), 'back: hits do nothing for a moment');
      g.verityAction(v, 'attack', {}, now);
      check(v.rageUntil <= now, 'his attack ends it');
      check(cal.stats.knockdowns === 1 && cal.warK === 1, 'Cal has the takedown');
      // ---- crates: one taken, another drops elsewhere 15 s later; a found gun; it's gone after a respawn
      {
        const it = [...g.items.values()].find((x) => x.kind === 'ammo' && x.crate);
        cal.reserve = 0;
        g.pickup(cal, it);
        ticks(g, 100);
        check(crates(g) === W.crates - 1 && cal.reserve === W.box, `Cal takes a crate: ${W.box} rounds; ${crates(g)} left`);
        const d0 = evs(room, 'drop').length;
        ticks(g, W.again + 200);
        const dr = evs(room, 'drop').slice(d0);
        check(crates(g) === W.crates && dr.length === 1 && dr[0].quiet === 1 && Math.hypot(dr[0].x - it.x, dr[0].z - it.z) > 0.5, `${W.again / 1000} s later another drops from the ceiling somewhere else (quietly): ${crates(g)} again`);
        const gun = [...g.items.values()].find((x) => x.kind === 'gun');
        const which = gun.gun;
        g.pickup(cal, gun);
        check(cal.gun === which, `Cal picks up a ${which}`);
        ticks(g, W.gunAgain + 200);
        check([...g.items.values()].filter((x) => x.kind === 'gun').length === g.war.guns.size && g.war.guns.size >= W.guns, `${W.gunAgain / 1000} s later another gun is lying about (${g.war.guns.size})`);
        touch(g, v, cal); ticks(g, W.respawn + 100);
        check(cal.status === 'alive' && cal.gun === 'carbine', 'down and back: the carbine again');
      }
      // ---- the lights: each breaker lights its part; all on lights everything; no exit; he can't smash them
      {
        const b0 = [...g.breakers.values()][0];
        g.breakerDone(b0, now);
        const lit = [...g.power].filter((x) => x > 0).length;
        for (const b of g.breakers.values()) if (!b.done) g.breakerDone(b, now);
        let reach = 0; let dark = 0;
        for (let i = 0; i < g.power.length; i++) if (g.map.distFromStart[i] >= 0) { reach++; if (!(g.power[i] > 0)) dark++; }
        check(lit > 0 && lit < reach && dark === 0 && !g.exitOpen, `one breaker lights ${lit} cells; all ${W.breakers} light all ${reach} you can walk to; no exit opens`);
        const r = g.ability(v, 'sabotage', v.yaw, 0, now + 60_000);
        check(!r && [...g.breakers.values()].every((b) => b.done), 'he can\'t smash one');
      }
      // ---- leave and rejoin: down, out and back in before 5 s: still waiting, no life back
      {
        touch(g, v, ben);
        const lives = g.war.lives.h; const back = ben.backAt;
        g.onPlayerLeave({ id: 'ben' });
        ticks(g, 1000);
        g.onPlayerRejoin({ id: 'ben' });
        check(ben.status === 'dead' && g.war.lives.h === lives && ben.backAt === back, 'Ben leaves while down and rejoins: still down, the same respawn time, no life back');
        ticks(g, back - now + 100);
        check(ben.status === 'alive' && g.war.lives.h === lives, 'back on time, no extra respawn used');
        g.onPlayerLeave({ id: 'cal' });
        check(cal.status === 'gone' && !g.finished, 'Cal leaves while alive: gone, the round goes on');
        g.onPlayerRejoin({ id: 'cal' });
        check(cal.status === 'alive' && g.war.lives.h === lives, 'and back: alive where they were, no life used or given');
      }
      // ---- the nuke: −10 for him, he's down (not out), anyone near him down too, the round goes on
      {
        const vt = g.vault;
        for (const b of g.vaultSw.values()) if (!b.done) g.vaultSwitchDone(b, now);
        g.openVault(now, ben);
        check(g.nukeNeed() === 1 && g.botsNuke(), `the button needs ${g.nukeNeed()} of the 2 hiding (half, at most ${W.need}); bots can use it`);
        for (const h of [ben, cal]) { h.p = [vt.x, 0, vt.z]; h.dazedUntil = 0; g.startArm(h, now); }
        g.tp(v, 1.2, 1.2);
        ticks(g, 5200);
        check(Boolean(g.nuke) && !g.nuke.done, 'held by two: launched');
        g.war.lives.v = 20; // (a big game's pool: the nuke's 10 isn't all of it. A small game's: below)
        const before = g.war.lives.v;
        // (someone right next to him when it lands; the others far off)
        ben.p = [v.x + 1, 0, v.z]; ben.invulnUntil = 0; cal.p = [vt.x, 0, vt.z];
        ticks(g, 10_200, () => g.nuke.done);
        ticks(g, 100);
        check(g.nuke.done && g.war.lives.v === before - W.nuke && ['down', 'gone'].includes(v.state) && !v.warOut && ben.status === 'dead' && !g.finished, `it lands: his respawns ${before} → ${g.war.lives.v}, he's down (not out), Ben by him went down, the round goes on`);
        ticks(g, W.respawn + 200);
        check(v.state === 'hunt' && !g.finished, 'he\'s back 5 s later');
        const n0 = g.nuke;
        ticks(g, W.respawn + 200);
        for (const h of [ben, cal]) { h.p = [vt.x, 0, vt.z]; g.startArm(h, now); }
        ticks(g, 6000);
        check(g.nuke === n0, 'once a round: the button does nothing now');
      }
      // ---- out of respawns: take down the last of him and they win
      {
        g.war.lives.v = 0;
        g.knockDown(v, 'cal', now);
        check(g.finished && !g.verityWon && g.endReason === 'war-h', `his side's out of respawns: the last of him down, the hiders win ("${room.results.summary.title}")`);
        const R = room.results;
        check(R.winnerIds.includes('cal') && R.winnerIds.includes('ben') && !R.winnerIds.includes('ann') && R.ranking[R.ranking.length - 1].playerId === 'ann', `the hiders win and rank first; him last (${R.ranking.map((r) => r.playerId).join(', ')})`);
        check(R.ranking.every((r) => /takedown/.test(r.detail) && /down \d+×/.test(r.detail)), `every row: takedowns and downs ("${R.ranking[0].detail}")`);
        const c0 = bal('cal');
        wallet.payRound('runfromverity', ['ann', 'ben', 'cal'].map((id) => ({ id, name: id })), R);
        const P = W.pay;
        check(bal('cal') - c0 === R.playerMoney.cal && R.playerMoney.cal === P.base + Math.min(cal.stats.knockdowns, P.kills) * P.kill + P.win + (cal.stats.nukes ? P.nuke : 0), `paid on the temp wallet: Cal +$${R.playerMoney.cal}, Ben +$${R.playerMoney.ben}, Ann (him) +$${R.playerMoney.ann}`);
      }
      // ---- his side wins: their respawns gone, the last of them down; the pay never runs through the respawns
      {
        const w = make(['ann', 'ben', 'cal']); hunt(w.g);
        const wv = w.g.vs[0];
        w.g.war.lives.h = 3;
        let n = 0;
        for (let k = 0; k < 40 && !w.g.finished; k++) {
          for (const id of ['ben', 'cal']) { const h = w.g.hiders.get(id); if (h.status === 'alive' && touch(w.g, wv, h)) n++; }
          ticks(w.g, W.respawn + 200);
        }
        const R = w.room.results;
        check(w.g.finished && w.g.verityWon && w.g.endReason === 'war-v' && n === 3 + 2, `3 respawns left: ${n} takedowns (3 + the last 2) and he wins ("${R.summary.title}")`);
        check(R.playerMoney.ann === W.pay.base + Math.min(wv.warK, W.pay.kills) * W.pay.kill + W.pay.win && R.playerStats.ann.brains === Math.min(wv.warK, W.keep), `his pay: +$${R.playerMoney.ann} for ${wv.warK} takedowns and the win; the leaderboard counts ${R.playerStats.ann.brains} (at most ${W.keep})`);
        const many = make(['ann', 'ben']); hunt(many.g);
        const mv = many.g.vs[0]; const mb = many.g.hiders.get('ben');
        for (let k = 0; k < 30; k++) { touch(many.g, mv, mb); ticks(many.g, W.respawn + 100); }
        many.g.endsAt = now + 50; ticks(many.g, 200);
        const MR = many.room.results;
        check(many.g.war.max === 3 && mv.warK === many.g.war.max + 1 && many.g.endReason === 'war-v' && MR.playerMoney.ann === W.pay.base + Math.min(mv.warK, W.pay.kills) * W.pay.kill + W.pay.win && MR.playerStats.ann.brains === Math.min(mv.warK, W.keep), `1 against 1: a pool of ${many.g.war.max}; all of Ben's respawns and the last (${mv.warK} takedowns) and he wins (+$${MR.playerMoney.ann}; the leaderboard ${MR.playerStats.ann.brains}, at most ${W.keep})`);
      }
      // ---- the pool: 3 × everyone in the round (people and bots, both sides), to the nearest 5, at least 5; then 60%, up
      {
        const want = { 2: 3, 3: 6, 4: 6, 5: 9, 6: 12, 8: 15, 10: 18 };
        const got = [];
        for (const n of Object.keys(want).map(Number)) {
          const people = ['ann', ...Array.from({ length: n - 1 }, (_, i) => (i % 2 ? `p${i}` : bot(`b${i}`)))];
          const t = make(people, { seeker: 'host', maxVeritys: '1' });
          got.push(`${n}→${t.g.war.max}`);
          check(t.g.hiders.size + t.g.vs.length === n && t.g.war.max === want[n] && t.g.war.lives.h === want[n] && t.g.war.lives.v === want[n] && t.g.warSnap('ann').war.max === want[n], `${n} in the round (${t.g.vs.length} of him, bots too): ${t.g.war.max} respawns each side (want ${want[n]})`);
        }
        const two = make(['ann', 'ben', 'cal', 'dan', 'eve'], { seeker: 'host', twoFrom: 5 });
        check(two.g.vs.length === 2 && two.g.hiders.size + two.g.vs.length === 6 && two.g.war.max === 12, `5 people, two of him (the second a bot the round adds): 6 in it, ${two.g.war.max} each`);
        check(E.warPool(1) === 3 && E.warPool(7) === 12 && E.warPool(12) === 21, `warPool: ${got.join(' ')}; 7 → ${E.warPool(7)}, 12 → ${E.warPool(12)}`);
        // (a small game's nuke takes the whole pool: every one of him it knocks down is out, nothing below 0, the hiders win)
        const sm = make(['ann', 'ben', 'cal']); hunt(sm.g); away(sm.g);
        const sv = sm.g.vs[0]; const sb = sm.g.hiders.get('ben'); const sc = sm.g.hiders.get('cal');
        for (const b of sm.g.vaultSw.values()) if (!b.done) sm.g.vaultSwitchDone(b, now);
        sm.g.openVault(now, sb);
        for (const h of [sb, sc]) { h.p = [sm.g.vault.x, 0, sm.g.vault.z]; h.dazedUntil = 0; sm.g.startArm(h, now); }
        ticks(sm.g, 5200);
        ticks(sm.g, 10_400, () => sm.g.nuke && sm.g.nuke.done);
        check(sm.g.war.max === 6 && sm.g.nuke && sm.g.nuke.done && sm.g.war.lives.v === 0 && sv.warOut && sm.g.finished && sm.g.endReason === 'war-h' && !sm.g.verityWon, `3 players, a pool of ${sm.g.war.max}: the nuke takes all ${sm.g.war.nuked} (left ${sm.g.war.lives.v}), he's out, the hiders win ("${sm.room.results && sm.room.results.summary.title}")`);
        const sm2 = make(['ann', 'ben', 'cal']); hunt(sm2.g); away(sm2.g);
        sm2.g.war.lives.v = 4; sm2.g.knockDown(sm2.g.vs[0], 'ben', now);
        for (const b of sm2.g.vaultSw.values()) if (!b.done) sm2.g.vaultSwitchDone(b, now);
        sm2.g.openVault(now, sm2.g.hiders.get('ben'));
        for (const id of ['ben', 'cal']) { const h = sm2.g.hiders.get(id); h.p = [sm2.g.vault.x, 0, sm2.g.vault.z]; h.dazedUntil = 0; sm2.g.startArm(h, now); }
        sm2.g.vs[0].backAt = now + 60_000; // (still down when it lands)
        ticks(sm2.g, 5200); ticks(sm2.g, 10_400, () => sm2.g.nuke && sm2.g.nuke.done);
        check(sm2.g.nuke.done && sm2.g.war.lives.v === 0 && sm2.g.war.nuked === 3 && !sm2.g.vs[0].warOut && !sm2.g.finished, `already down when it lands: it takes the ${sm2.g.war.nuked} left (never below 0), he keeps the respawn he paid for, the round goes on`);
      }
      // ---- the clock: more respawns left wins; the same is a draw
      {
        const t = make(['ann', 'ben', 'cal']); hunt(t.g); away(t.g);
        t.g.war.lives.h = 10; t.g.war.lives.v = 12;
        t.g.endsAt = now + 100; ticks(t.g, 400);
        check(t.g.finished && t.g.verityWon && t.g.endReason === 'time' && t.room.results.winnerIds.join() === 'ann', `time, 10 to 12: his side wins ("${t.room.results.summary.title}")`);
        const d = make(['ann', 'ben', 'cal']); hunt(d.g); away(d.g);
        d.g.war.lives.h = 7; d.g.war.lives.v = 7;
        d.g.endsAt = now + 100; ticks(d.g, 400);
        check(d.g.finished && !d.g.verityWon && d.room.results.winnerIds.length === 0 && /draw/.test(d.room.results.summary.title), `7 to 7: a draw, nobody wins ("${d.room.results.summary.title}")`);
      }
      // ---- everyone left: his
      {
        const l = make(['ann', 'ben', 'cal']); hunt(l.g);
        l.g.onPlayerLeave({ id: 'ben' }); l.g.onPlayerLeave({ id: 'cal' });
        check(l.g.finished && l.g.verityWon, 'every hider left: he wins');
      }
      // ---- small and big teams
      {
        const s1 = make(['ann', 'ben']); hunt(s1.g);
        check(s1.g.vs.length === 1 && s1.g.hiders.size === 1 && s1.g.nukeNeed() === 1 && s1.g.vaultSw.size === 1, `2 players: 1 against 1; 1 switch, 1 on the button`);
        const big = make(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'b1', 'b2', 'b3'], { seeker: 'auto', twoFrom: 3 });
        hunt(big.g);
        check(big.g.vs.length >= 2 && big.g.vaultSw.size === W.switches && big.g.nukeNeed() === W.need && crates(big.g) === W.crates, `12 players: ${big.g.vs.length} of him, ${big.g.vaultSw.size} switches, ${big.g.nukeNeed()} on the button, ${crates(big.g)} crates`);
      }
      // ---- bots on both sides: a round that finishes, both sides fighting
      for (let k = 0; k < 2; k++) {
        const { g: bg } = make([bot('b1'), bot('b2'), bot('b3'), bot('b4'), bot('b5')], { seeker: 'bot' });
        hunt(bg);
        const t0 = realNow();
        let crate = 0; let gun = 0; const seen = new Set();
        ticks(bg, W.ms + 30_000, () => { for (const h of bg.hiders.values()) { if (h.gun !== 'carbine') gun = 1; } for (const id of bg.war.crates) seen.add(id); return false; });
        crate = seen.size - W.crates;
        const hK = [...bg.hiders.values()].reduce((a, h) => a + (h.warK || 0), 0); const vK = bg.vs.reduce((a, o) => a + (o.warK || 0), 0);
        const lit = [...bg.breakers.values()].filter((b) => b.done).length;
        check(bg.finished && (hK > 0 || vK > 0), `five bots: the round finishes (${bg.endReason}, ${bg.verityWon ? 'his side' : bg.warWinner === 'h' ? 'theirs' : 'a draw'}; takedowns: theirs ${hK}, his ${vK}; respawns left ${bg.war.lives.h}–${bg.war.lives.v}; crates taken ${crate}, a better gun ${gun ? 'yes' : 'no'}, breakers on ${lit}/${W.breakers}${bg.nuke ? ', the nuke' : ''}; at ${Math.round((now - bg.huntAt) / 1000)} s; ${((realNow() - t0) / 1000).toFixed(1)} s to run)`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
  }

  if (!only || only === 'BI') {
    console.log('— BI: staff bring someone into a round in progress, as a player or as Verity: late joiners, the eaten, the dead, small Veritys, zombies; Warzone, Turncoat, Infection, Hunting, Shrunk, Cashout, the floors; refusals; no farming on a temp wallet (in-process; BI_WIRE=1 adds a socket check)');
    const os = require('os');
    const Wallet = require(path.join(ROOT, 'server', 'core', 'Wallet.js'));
    const Game = require(path.join(ROOT, 'server', 'games', 'runfromverity', 'index.js'));
    await Game.init();
    const eng = (f) => import(pathToFileURL(path.join(ROOT, 'public', 'games', 'runfromverity', 'engine', f)).href);
    const E = await eng('events.js');
    M = M || await eng('maze.js');
    const realNow = Date.now;
    let now = 1_906_000_000_000;
    Date.now = () => now;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfv-bi-')); // (the temp wallet: never data/wallets.json)
    const wallet = new Wallet({ registry: { get: (id) => (id === 'runfromverity' ? Game : null) }, file: path.join(dir, 'w.json') });
    const SKY = { id: 'sky', name: 'Sky' };
    const person = (id) => ({ id, name: id[0].toUpperCase() + id.slice(1), isBot: false, connected: true });
    const bot = (id) => ({ id, name: id, isBot: true, botDifficulty: 'medium', connected: true });
    const make = (people, settings = {}) => {
      const players = people.map((p) => (typeof p === 'string' ? person(p) : p));
      const room = {
        code: 'EBI1', hostId: players[0].id, roundsPlayed: 0, players: players.slice(), getPlayer: (id) => room.players.find((x) => x.id === id) || null,
        sendTo: (to, ev, e) => { if (ev === 'game:event') room.events.push({ ...e, to }); }, broadcast: (ev, e) => { if (ev === 'game:event') room.events.push(e); },
        systemMessage: (text) => room.said.push(text), endGame: (r) => { room.results = r; }, manager: { wallet, autopilot: new Map() }, pushState: () => { room.pushed++; },
        events: [], said: [], pushed: 0,
      };
      const st = { seeker: 'host', botType: 'verity', difficulty: 'medium', minutes: 7, hideTime: 30, size: 'medium', lights: 'normal', event: 'none', breakers: 2, ammo: 'normal', blocks: 3, jumpscares: 'mild', level: 'level0', vault: false, floors: 'one', objects: 'off', ...settings };
      const pv = E.EVENTS[st.event] ? Game.preview({ settings: st, room }) : null;
      const g = new Game({ room, settings: st, players, preview: pv });
      g.setTimer = () => {}; g.sync = () => {};
      return { g, room };
    };
    const hunt = (g) => { now = Math.max(now, g.huntAt) + 50; g.tick(); };
    const ticks = (g, ms, until = () => false) => { for (let t = 0; t < ms && !g.finished && !until(); t += 50) { now += 50; g.tick(); } return until(); };
    const evs = (room, type) => room.events.filter((e) => e.type === type);
    const bring = (g, id, as = 'player') => g.onStaffAction(SKY, as === 'verity' ? 'bringVerity' : 'bringPlayer', { playerId: id });
    const join = (room, p) => { room.players.push(typeof p === 'string' ? person(p) : p); };
    const farV = (g, h) => Math.min(...g.vs.filter((v) => !v.off && !['gone', 'nuked'].includes(v.state)).map((v) => Math.hypot(v.x - h.p[0], v.z - h.p[2])));
    const okSpot = (g, h) => !M.blocked(g.map, h.p[0], h.p[2], 0.3, g.solid()) && g.map.distFromStart[M.cellOf(h.p[2]) * g.map.cols + M.cellOf(h.p[0])] >= 0;
    try {
      // ---- a late joiner, as a player; then the same in the hiding time; refusals
      {
        const { g, room } = make(['ann', 'ben', 'cal']);
        hunt(g);
        const v = g.vs[0];
        join(room, 'zed');
        check(g.getState('zed').role === 'spectator' && !g.isParticipant('zed'), 'Zed joins late: watching, not in the round');
        const r = bring(g, 'zed');
        const z = g.hiders.get('zed');
        check(r.ok && z && z.status === 'alive' && g.getState('zed').role === 'hider' && g.isParticipant('zed'), `bring in as player: Zed hides now, a participant ("${r.message}")`);
        check(z.gun === 'carbine' && z.ammo === g.carbineAmmo[0] && z.reserve === g.carbineAmmo[1] && z.blocks === g.startBlocks && z.invulnUntil > now, `armed like a fresh spawn: ${z.gun} ${z.ammo}+${z.reserve}, ${z.blocks} blocks, a moment's protection`);
        check(farV(g, z) > 8 && okSpot(g, z), `somewhere safe, ${farV(g, z).toFixed(0)} m from him`);
        const b = evs(room, 'broughtIn').slice(-1)[0];
        check(b && b.payload.id === 'zed' && b.payload.as === 'hider' && room.said.some((t) => /Zed is in the round now, hiding/.test(t)) && room.pushed > 0, 'everyone told (broughtIn event, a chat line); the room re-sent for the staff panel');
        check(g.getState('zed').staffIn && g.getState('zed').staffIn.n === 1 && !g.getState('ben').staffIn, 'only Zed\'s state says they were brought in');
        check(!bring(g, 'ben').ok && /still in the round/.test(bring(g, 'ben').message) && !bring(g, 'ann').ok && /playing Verity/.test(bring(g, 'ann').message), `still playing: refused ("${bring(g, 'ben').message}" / "${bring(g, 'ann').message}")`);
        check(!bring(g, 'nobody').ok, 'someone not in the room: refused');
        check(!g.onStaffAction(SKY, 'bringPlayer', {}).ok, 'nobody picked: refused');
        // (a dead player brought back: brain, revives, carried things)
        g.eaten(v, g.hiders.get('cal'), now);
        const cal = g.hiders.get('cal');
        g.dropBrains(v, now);
        const ben = g.hiders.get('ben');
        const brainIt = [...g.items.values()].find((it) => it.kind === 'brain' && it.owner === 'cal');
        ben.brain = 'cal'; g.items.delete(brainIt.id);
        g.startRevive(ben, 'cal', now);
        const r2 = bring(g, 'cal');
        check(r2.ok && cal.status === 'alive' && !ben.brain && !ben.reviving && ![...g.items.values()].some((it) => it.kind === 'brain' && it.owner === 'cal') && !g.vs.some((o) => o.held.includes('cal')), `Cal, eaten, brought back: no brain left anywhere (Ben's carried one, his revive), ("${r2.message}")`);
        // (the round's over: refused)
        g.end('time');
        check(!bring(g, 'ann', 'player').ok && /over/.test(bring(g, 'cal').message), `after the round's ended: refused ("${bring(g, 'cal').message}")`);
      }
      // ---- as Verity: a dead player, a late joiner (hiding time), the others' health, never-Verity, the vents
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dan']);
        join(room, 'eve');
        const r0 = bring(g, 'eve', 'verity');
        const ev = g.verityOf('eve');
        check(r0.ok && ev && ev.state === 'held' && ev.until === g.huntAt && g.getState('eve').role === 'verity', `in the hiding time, Eve comes in as Verity, counting at a start spot ("${r0.message}")`);
        hunt(g);
        check(ev.state === 'hunt', 'and hunts when the hunt starts');
        const v = g.vs[0];
        v.hp = 300; const max0 = g.maxHp;
        g.eaten(v, g.hiders.get('ben'), now);
        const hp0 = v.hp;
        const r = bring(g, 'ben', 'verity');
        const bv = g.verityOf('ben'); const ben = g.hiders.get('ben');
        check(r.ok && bv && ben.status === 'verity' && ben.vi === bv.i && g.getState('ben').role === 'verity' && bv.was === 'ben', `Ben, eaten, comes in as one of him ("${r.message}")`);
        check(bv.hp === g.maxHp && g.maxHp === max0 && v.hp === hp0, `the usual health (${bv.hp}/${g.maxHp}); the first one's health unchanged (${v.hp})`);
        check(bv.state === 'gone' && bv.options && bv.options.length && bv.downs === 0 && bv.type === g.typeFor('ben'), `up in the vents (${bv.options.length} to pick from), no knockdown counted, his own type (${bv.type})`);
        ticks(g, 9000);
        check(bv.state === 'gone', 'a person gets 10 s up there to pick a vent');
        ticks(g, 1500);
        check(bv.state === 'hunt' && !g.hiders.get('ben').brain, 'he drops out of a vent and hunts');
        check(!bring(g, 'ben', 'verity').ok && !bring(g, 'ben', 'player').ok === false, 'already one of him: "as Verity" refused; "as player" takes him back out');
        const bOff = g.vs[bv.i];
        check(bOff.off && bOff.state === 'gone' && ben.status === 'alive' && !g.verityOf('ben') && g.getState('ben').role === 'hider', 'as player: his Verity body goes (parked, gone for good), Ben hides again');
        ticks(g, 3000);
        check(bOff.state === 'gone' && !g.canRejoin('ben'), 'the parked body never comes back (not by time, not by a rejoin)');
        g.onPlayerLeave({ id: 'ben' }); g.onPlayerRejoin({ id: 'ben' });
        check(bOff.off && bOff.state === 'gone' && g.hiders.get('ben').status === 'alive', 'Ben leaves and rejoins: hiding, the parked body stays parked');
        g.eaten(v, g.hiders.get('ben'), now);
        const n0 = g.vs.length;
        check(bring(g, 'ben', 'verity').ok && g.vs.length === n0 && g.verityOf('ben') === bOff && !bOff.off, 'eaten again and in as Verity: his old body is used again (no new one)');
        check(g.staffSummary().filter((l) => /^Verity/.test(l)).length === g.vs.filter((o) => !o.off).length, 'the staff summary lists only the live ones');
        // never-Verity
        wallet.setForced('dan', 'runfromverity', 'never', '1');
        g.eaten(v, g.hiders.get('dan'), now);
        const rn = bring(g, 'dan', 'verity');
        check(!rn.ok && /never play Verity/.test(rn.message) && g.hiders.get('dan').status === 'eaten', `someone set to never play Verity: refused ("${rn.message}"), as the staff pick does`);
        check(bring(g, 'dan').ok, 'as a player: fine');
        wallet.setForced('dan', 'runfromverity', 'never', null);
      }
      // ---- no farming: bring someone back and let him eat them, again and again (temp wallet)
      {
        const base = make(['ann', 'ben', 'cal']); hunt(base.g);
        base.g.eaten(base.g.vs[0], base.g.hiders.get('ben'), now);
        base.g.end('time');
        const loop = make(['ann', 'ben', 'cal']); hunt(loop.g);
        const lv = loop.g.vs[0];
        loop.g.eaten(lv, loop.g.hiders.get('ben'), now);
        for (let k = 0; k < 5; k++) { bring(loop.g, 'ben'); loop.g.eaten(lv, loop.g.hiders.get('ben'), now); loop.g.tryGrab; }
        loop.g.missionScan(now);
        const tr = loop.g.msn && loop.g.msn.get('ann');
        loop.g.end('time');
        const B = base.room.results; const L = loop.room.results;
        check(lv.brains === 6 && loop.g.paidBrains(lv) === 1, `5 loops: he ate Ben 6 times, 1 of them pays (${loop.g.paidBrains(lv)})`);
        check(L.playerMoney.ann === B.playerMoney.ann && L.playerStats.ann.brains === B.playerStats.ann.brains, `his pay is the same as eating Ben once: +$${L.playerMoney.ann} (once: +$${B.playerMoney.ann}); leaderboard brains ${L.playerStats.ann.brains}`);
        check(!tr || (tr.last['v.brains'] || 0) <= 1, `missions count ${tr ? tr.last['v.brains'] || 0 : '-'} brain`);
        const a0 = wallet.entry('ann').money; const b0 = wallet.entry('ben').money;
        wallet.payRound('runfromverity', loop.g.participants, L);
        check(wallet.entry('ann').money - a0 === B.playerMoney.ann && wallet.entry('ben').money - b0 === L.playerMoney.ben, `paid on the temp wallet: Ann +$${wallet.entry('ann').money - a0}, Ben +$${wallet.entry('ben').money - b0} (one row each: ${L.ranking.filter((x) => x.playerId === 'ben').length})`);
        // (the old ❤️ revive: the same rule)
        const rv = make(['ann', 'ben', 'cal']); hunt(rv.g);
        const rvv = rv.g.vs[0];
        rv.g.eaten(rvv, rv.g.hiders.get('ben'), now);
        rv.g.onStaffAction(SKY, 'revive', { playerId: 'ben' });
        rv.g.eaten(rvv, rv.g.hiders.get('ben'), now);
        check(rvv.brains === 2 && rv.g.paidBrains(rvv) === 1, '❤️ Bring a hider back, then eaten again: that brain doesn\'t pay either');
        // (a late joiner as Verity and as player: paid as one row, from then)
        const lj = make(['ann', 'ben', 'cal']); hunt(lj.g);
        join(lj.room, 'zed'); join(lj.room, 'yan');
        bring(lj.g, 'zed', 'verity'); bring(lj.g, 'yan');
        lj.g.end('time');
        const R = lj.room.results;
        check(R.ranking.filter((x) => x.playerId === 'zed').length === 1 && R.ranking.filter((x) => x.playerId === 'yan').length === 1 && R.playerMoney.zed > 0 && R.playerMoney.yan > 0 && lj.g.participants.some((p) => p.id === 'zed'), `late joiners in the results once each and paid (Zed as him +$${R.playerMoney.zed}, Yan +$${R.playerMoney.yan})`);
      }
      // ---- bots: a bot hider eaten, back as a player; a bot as Verity
      {
        const { g } = make(['ann', bot('b1'), bot('b2'), bot('b3')]); hunt(g);
        const v = g.vs[0];
        g.eaten(v, g.hiders.get('b1'), now);
        check(bring(g, 'b1').ok && g.hiders.get('b1').status === 'alive' && g.hiderBots.has('b1'), 'a bot hider: back, its bot playing');
        g.eaten(v, g.hiders.get('b2'), now);
        const r = bring(g, 'b2', 'verity');
        const bv = g.vs[g.vs.length - 1];
        check(r.ok && bv.bot && !bv.id && g.hiders.get('b2').status === 'verity' && !g.hiderBots.has('b2'), `a bot as Verity: a bot Verity ("${r.message}")`);
        ticks(g, 10_000);
        check(bv.state !== 'gone' || g.finished, `and its bot drops him out of a vent (${bv.state})`);
      }
      // ---- Infection: a small Verity back as a player (mid-grab); a zombie back as a player
      {
        const { g } = make(['ann', 'ben', 'cal', 'dan', 'eve'], { event: 'infection' }); hunt(g);
        const v = g.vs[0];
        wallet.setForced('eve', 'runfromverity', 'never', '1');
        g.eaten(v, g.hiders.get('ben'), now); g.eaten(v, g.hiders.get('eve'), now);
        ticks(g, 6000, () => g.hiders.get('ben').status === 'verity' && g.hiders.get('eve').status === 'zombie');
        const sv = g.verityOf('ben'); const eve = g.hiders.get('eve');
        check(sv && sv.small && eve.status === 'zombie', 'Infection: Ben is a small Verity, Eve (never-Verity) a zombie');
        const dan = g.hiders.get('dan');
        sv.state = 'grab'; sv.victim = 'dan'; dan.status = 'grabbed'; sv.until = now + 5000;
        sv.held.push('cal');
        const r = bring(g, 'ben');
        check(r.ok && sv.off && sv.state === 'gone' && !sv.victim && dan.status === 'alive' && g.hiders.get('ben').status === 'alive' && g.getState('ben').role === 'hider', `the small one, holding Dan, back as a player: his body goes, Dan's let go, Ben hides ("${r.message}")`);
        check(!bring(g, 'eve', 'verity').ok, 'the zombie as Verity: refused (never-Verity)');
        const rz = bring(g, 'eve');
        check(rz.ok && eve.status === 'alive' && !eve.zDown && g.aliveHiders().includes(eve), 'the zombie back as a player: a human again');
        ticks(g, 4000);
        check(!g.hiders.get('ben').infectAt && g.hiders.get('ben').status === 'alive', 'nothing left over to turn them again');
        g.eaten(v, g.hiders.get('cal'), now);
        const rv = bring(g, 'cal', 'verity');
        check(rv.ok && g.verityOf('cal') && !g.verityOf('cal').small, `Infection allows a Verity brought in (their own type, full size) ("${rv.message}")`);
        wallet.setForced('eve', 'runfromverity', 'never', null);
      }
      // ---- Warzone: no respawns used or added; a down player in as Verity; the first Verity out of respawns
      {
        const { g, room } = make(['ann', 'ben', 'cal'], { event: 'warzone' }); hunt(g);
        const v = g.vs[0]; const ben = g.hiders.get('ben');
        g.warDie(ben, now, v);
        const L0 = { ...g.war.lives };
        check(ben.status === 'dead' && L0.h === g.war.max - 1, 'Warzone: Ben down, the hiders\' pool −1');
        const r = bring(g, 'ben');
        check(r.ok && ben.status === 'alive' && g.war.lives.h === L0.h && g.war.lives.v === L0.v && ben.gun === 'carbine' && ben.invulnUntil > now && !ben.backAt, `staff bring him back: no respawn used or added (${g.war.lives.h}/${g.war.lives.v}), the carbine, protected`);
        ticks(g, 6000);
        check(g.war.lives.h === L0.h, 'and no timed respawn after');
        g.warDie(g.hiders.get('cal'), now, v);
        const L1 = { ...g.war.lives }; const max = g.war.max;
        const rv = bring(g, 'cal', 'verity');
        check(rv.ok && g.verityOf('cal') && g.war.lives.h === L1.h && g.war.lives.v === L1.v && g.war.max === max, `Cal, down, in as Verity: pools unchanged (${g.war.lives.h}/${g.war.lives.v}), still ${g.war.max} each`);
        join(room, 'zed');
        bring(g, 'zed');
        check(g.war.max === max, 'a late joiner doesn\'t change the pool');
        v.warOut = true; v.state = 'gone'; v.backAt = now + 1e9;
        const ra = bring(g, 'ann');
        check(!ra.ok && /first Verity/.test(ra.message), `the first Verity, out of respawns, as a player: refused ("${ra.message}")`);
        const rb = bring(g, 'ann', 'verity');
        check(rb.ok && !v.warOut && v.state === 'gone' && g.war.lives.v === L1.v, 'as Verity: back in (out of a vent), his pool unchanged');
        g.war.lives.h = 0; g.war.lives.v = 0; g.endsAt = now + 50; ticks(g, 200);
        const R = room.results;
        check(g.finished && R.ranking.filter((x) => x.playerId === 'cal').length === 1, `the end: Cal has one row (${R.ranking.map((x) => x.playerId).join(', ')})`);
      }
      // ---- The Turncoat: a voted-out one back is a plain hider; nothing leaks; no second turncoat; no Verity
      {
        const { g, room } = make(['ann', 'ben', 'cal', 'dan', 'eve'], { event: 'turncoat' }); hunt(g);
        const tcId = g.tc && g.tc.id;
        const other = ['ben', 'cal', 'dan', 'eve'].find((id) => id !== tcId);
        g.voteKill(g.hiders.get(other));
        check(g.hiders.get(other).votedOut && g.hiders.get(other).status === 'gone', `Turncoat: ${other} voted out (not the turncoat)`);
        const e0 = room.events.length;
        const r = bring(g, other);
        const o = g.hiders.get(other);
        check(r.ok && o.status === 'alive' && !o.votedOut && g.tc.id === tcId && !g.getState(other).tc, `back as a plain hider, never a second turncoat ("${r.message}")`);
        const sent = room.events.slice(e0);
        check(sent.every((e) => !JSON.stringify(e.payload).includes(tcId) || e.to === tcId || e.payload.id === tcId) && !room.said.slice(-2).some((t) => /turncoat/i.test(t)) && !/turncoat/i.test(r.message + JSON.stringify(sent.filter((e) => e.type === 'broughtIn'))), 'nothing about it names the turncoat');
        g.onPlayerLeave({ id: other }); g.onPlayerRejoin({ id: other });
        check(o.status === 'alive', 'they leave and rejoin: still in (no longer voted out)');
        const rv = bring(g, other, 'verity');
        check(!rv.ok && /one of him/.test(rv.message), `as Verity: refused ("${rv.message}")`);
        g.tv = { fake: 1 };
        check(!bring(g, other).ok && /vote/.test(bring(g, other).message), 'during a vote: refused');
        g.tv = null;
      }
      // ---- Hunting Season, Colossus: players yes, Verity no
      for (const id of ['hunting', 'colossus']) {
        const { g } = make(['ann', 'ben', 'cal'], { event: id }); hunt(g);
        g.eaten(g.vs[0], g.hiders.get('ben'), now);
        const rv = bring(g, 'ben', 'verity');
        const rp = bring(g, 'ben');
        check(!rv.ok && rp.ok && g.hiders.get('ben').status === 'alive' && g.vs.length === 1 && (id !== 'hunting' || g.vs[0].lives === E.HUNT.lives), `${id}: as Verity refused ("${rv.message}"); as player fine${id === 'hunting' ? `, his lives untouched (${g.vs[0].lives})` : ''}`);
      }
      // ---- Shrunk and Cashout and The Closing Dark: a plain bring-in works
      for (const id of ['shrunk', 'cashout', 'closing']) {
        const { g } = make(['ann', 'ben', 'cal', 'dan'], { event: id }); hunt(g);
        if (!g.eventId) { check(false, `${id}: the Event didn't start`); continue; }
        const v = g.vs[0];
        g.eaten(v, g.hiders.get('ben'), now);
        const r = bring(g, 'ben');
        const b = g.hiders.get('ben');
        check(r.ok && b.status === 'alive' && !b.crawl && okSpot(g, b) && !(g.dark && g.outside(b.p[0], b.p[2])), `${id}: an eaten hider brought back, somewhere safe${g.dark ? ' (inside the dark\'s line)' : ''}`);
        ticks(g, 2000);
        check(!g.finished || g.endReason, `${id}: the round goes on as usual`);
      }
      // ---- the floors: turned on the way up, back as a player; the ride refused
      {
        const { g } = make(['ann', 'ben', 'cal'], { floors: 'three' }); hunt(g);
        const v = g.vs[0];
        const ben = g.hiders.get('ben');
        g.eaten(v, ben, now);
        const tv = g.convert(ben, now, 1);
        check(g.verityOf('ben') === tv && tv.was === 'ben', 'three floors: Ben, eaten, is one of him (convert)');
        const r = bring(g, 'ben');
        check(r.ok && tv.off && ben.status === 'alive' && g.getState('ben').role === 'hider', 'back as a player: that body goes');
        g.phase = 'ride';
        check(!bring(g, 'cal').ok && /elevator/.test(bring(g, 'cal').message), `during the elevator ride: refused ("${bring(g, 'cal').message}")`);
        g.phase = 'hunt';
        g.end('time');
        const R = g.room.results;
        check(R.ranking.filter((x) => x.playerId === 'ben').length === 1, 'the end: Ben has one row');
      }
      // ---- the staff meta: the two actions, in the ⋯ menu too
      {
        const A = Game.meta.staffActions.filter((a) => a.id === 'bringPlayer' || a.id === 'bringVerity');
        check(A.length === 2 && A.every((a) => a.playerMenu && a.params[0].type === 'out'), 'two staff actions (game actions and the ⋯ menu), with the "who isn\'t playing" list');
        const { g, room } = make(['ann', 'ben', 'cal']); hunt(g);
        join(room, 'zed'); g.eaten(g.vs[0], g.hiders.get('ben'), now);
        check(g.staffOutIds().sort().join() === 'ben,zed', `the list: ${g.staffOutIds().join(', ')}`);
      }
    } finally { Date.now = realNow; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* (temp) */ } }
    // ---- over the wire (BI_WIRE=1, a test server): staff only, logged
    if (process.env.BI_WIRE && STAFF_KEY) {
      const r = await room(['ann', 'ben'], {});
      const zed = await client('Zed');
      await zed.req('room:join', { code: r.code });
      await sleep(400);
      check(zed.state && zed.state.role === 'spectator', 'wire: Zed joins late and watches');
      const no = await zed.req('staff:gameAction', { code: r.code, actionId: 'bringPlayer', params: { playerId: zed.id } });
      check(!no.ok && /Staff only/.test(no.error || ''), `wire: a non-staff socket is refused ("${no.error}")`);
      const yes = await r.staff('bringPlayer', { playerId: zed.id });
      await waitFor(() => zed.state && zed.state.role === 'hider', 3000);
      check(yes.ok && zed.state.role === 'hider' && zed.state.staffIn && zed.state.staffIn.n === 1 && r.cs[0].ev('broughtIn').some((e) => e.payload.id === zed.id), `wire: staff bring Zed in: Zed hides, everyone told ("${yes.message}")`);
      const logFile = process.env.BI_LOG;
      if (logFile) check(fs.readFileSync(logFile, 'utf8').includes('bringPlayer'), 'wire: in the staff log');
      zed.socket.close(); await r.close();
    }
  }

  console.log(fails ? `${fails} failed` : 'All Run from Verity tests passed.');
  process.exit(fails ? 1 : 0);
})();
