#!/usr/bin/env node
'use strict';

/**
 * Staff "no limits" settings + autopilot test. Start a server first, then:
 *   node scripts/autopilot-test.js
 */

const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(__dirname, '..', 'data', 'staff-key.txt'), 'utf8')).trim();

const DICT = fs.readFileSync(require('word-list'), 'utf8').split('\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) {
    console.error('❌', msg);
    process.exit(1);
  }
  console.log('✅', msg);
};


/** Rounds start after a countdown (5 s by default; BULLIS_COUNTDOWN_MS on the server): wait it out. */
async function untilPlaying(c, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !(c.room && c.room.status === 'playing')) await new Promise((r) => setTimeout(r, 50));
}
async function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, id: `aptest_${name}_${Date.now()}`, room: null, state: null, events: [] };
  c.req = (ev, data) => new Promise((res) => socket.timeout(5000).emit(ev, data, (err, r) => res(err ? { ok: false, error: String(err) } : r)));
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  await new Promise((resolve) => socket.on('server:hello', resolve));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

(async () => {
  const host = await client('Hana');
  const staff = await client('Sky');
  assert((await staff.req('auth:staffKey', { key: STAFF_KEY })).ok, 'staff signed in');
  await staff.req('profile:set', { id: staff.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });

  const { code } = await host.req('room:create', { gameId: 'wordbomb', name: 'Limits test', isPublic: false });
  await staff.req('room:join', { code });
  const set = (settings) => staff.req('staff:room', { code, action: 'settings', params: { settings } });

  // ---- no limits
  const r1 = await set({ minFuse: 0.1, maxFuse: 0.2, startingLives: 50, maxLives: 50 });
  await sleep(150);
  assert(r1.ok && host.room.settings.minFuse === 0.1 && host.room.settings.startingLives === 50,
    `staff set minFuse=${host.room.settings.minFuse}s, startingLives=${host.room.settings.startingLives} (schema min is 2s / max 5)`);
  host.socket.emit('room:settings', { minFuse: 0.1 }); // host is still bound by limits
  host.socket.emit('room:settings', { difficulty: 'easy' });
  await sleep(150);
  assert(host.room.settings.minFuse === 2, `host's own edit is still clamped (→ ${host.room.settings.minFuse}s)`);
  await set({ minFuse: 0.1 });
  host.socket.emit('room:settings', { difficulty: 'hard' });
  await sleep(150);
  assert(host.room.settings.minFuse === 0.1, 'staff value survives the host changing a different setting');
  assert(!(await host.req('staff:room', { code, action: 'settings', params: { settings: { minFuse: 0.1 } } })).ok, 'non-staff cannot use the no-limits path');

  // ---- 0.1s fuses in a real round
  host.socket.emit('room:start');
  await untilPlaying(host);
  await sleep(4000);
  const s = host.state;
  const fuse = s.fuseEndsAt - s.turnStartedAt;
  assert(s.phase === 'playing' && fuse <= 200 && fuse >= 50, `round running with a ${fuse}ms fuse`);
  // (0.1s fuses → someone may already have blown up once or twice)
  assert(s.players.every((p) => p.lives > 45), `players have ~50 hearts (${s.players.map((p) => p.lives).join(', ')})`);

  // ---- live change mid-round
  await set({ minFuse: 20, maxFuse: 20 });
  await sleep(1800);
  const s2 = host.state;
  assert(s2.fuseEndsAt - s2.turnStartedAt >= 19_000, `live change: fuse is now ${Math.round((s2.fuseEndsAt - s2.turnStartedAt) / 1000)}s`);

  // ---- autopilot plays the staffer's turns
  await set({ minFuse: 2, maxFuse: 2 });
  const ap = await staff.req('staff:settings', { action: 'autopilot', params: { level: 'godlike' } });
  assert(ap.ok && ap.level === 'godlike', 'autopilot on (godlike)');
  host.events.length = 0;
  const deadline = Date.now() + 40_000;
  let staffWords = 0;
  const godlikeLengths = [];
  while (Date.now() < deadline && staffWords < 2) {
    for (const e of host.events.splice(0)) {
      if (e.type === 'correct' && e.payload.playerId === staff.id) {
        staffWords += 1;
        const longest = Math.max(...DICT.filter((w) => w.includes(e.payload.prompt)).map((w) => w.length));
        godlikeLengths.push([e.payload.word.length, longest]);
        console.log(`    ⚡ godlike: ${e.payload.prompt.toUpperCase()} → "${e.payload.word}" (${e.payload.word.length} letters, max ${longest})`);
      }
    }
    await sleep(100);
  }
  assert(staffWords >= 2, 'autopilot answered on the staffer\'s turns with no input from them');
  // (slack of 2 for longest words already used or blocked by the work-friendly filter)
  assert(godlikeLengths.every(([len, max]) => len >= max - 2), 'godlike always went for the longest word');
  assert(staff.state.autopilot === 'godlike', 'staffer\'s client is told autopilot is on');

  const off = await staff.req('staff:settings', { action: 'autopilot', params: { level: null } });
  assert(off.ok && !off.level, 'autopilot off');

  // ---- 💻 hacker: instant + longest possible word
  await staff.req('staff:room', { code, action: 'forceEnd' });
  await sleep(200);
  host.socket.emit('room:addBot', 'hacker'); // hosts can't make hacker bots…
  await sleep(150);
  const sneaky = host.room.players.find((p) => p.isBot);
  assert(sneaky && sneaky.botDifficulty === 'normal', 'a host asking for a hacker bot just gets a normal bot');
  await staff.req('staff:room', { code, action: 'addBot', params: { difficulty: 'hacker' } });
  await sleep(150);
  const hacker = host.room.players.find((p) => p.botDifficulty === 'hacker');
  assert(hacker && hacker.avatar === '💻', `staff added hacker bot "${hacker && hacker.name}"`);
  await staff.req('staff:settings', { action: 'autopilot', params: { level: 'hacker' } });
  await set({ minFuse: 3, maxFuse: 3, startingLives: 2, maxLives: 3 });
  host.socket.emit('room:start');
  await untilPlaying(host);

  const dict = DICT;
  const turnStart = {};
  const plays = [];
  const end = Date.now() + 30_000;
  while (Date.now() < end && plays.length < 6) {
    for (const e of host.events.splice(0)) {
      if (e.type === 'turn') turnStart[e.payload.turnId] = { t: Date.now(), playerId: e.payload.playerId };
      if (e.type === 'correct' && (e.payload.playerId === hacker.id || e.payload.playerId === staff.id)) {
        const start = Object.values(turnStart).reverse().find((x) => x.playerId === e.payload.playerId);
        const longest = Math.max(...dict.filter((w) => w.includes(e.payload.prompt)).map((w) => w.length));
        plays.push({ who: e.payload.playerId === hacker.id ? 'bot' : 'Sky', word: e.payload.word, prompt: e.payload.prompt, ms: start ? Date.now() - start.t : -1, longest });
      }
    }
    await sleep(20);
  }
  for (const p of plays) console.log(`    💻 ${p.who}: ${p.prompt.toUpperCase()} → ${p.word} (${p.word.length} letters, max ${p.longest}) in ~${p.ms}ms`);
  assert(plays.some((p) => p.who === 'bot') && plays.some((p) => p.who === 'Sky'), 'hacker bot and hacker autopilot both played');
  assert(plays.every((p) => p.ms < 400), 'hacker answers instantly');
  // Longest possible (allowing a little slack for words already used, banned, or caught by the work filter).
  assert(plays.every((p) => p.word.length >= p.longest - 2), 'hacker picks the longest available word');

  await staff.req('staff:settings', { action: 'autopilot', params: { level: null } });
  [host, staff].forEach((c) => c.socket.close());
  console.log('\n🎉 Autopilot + no-limits tests passed');
  process.exit(0);
})();
