#!/usr/bin/env node
'use strict';

/**
 * End-to-end multiplayer smoke test for Word Bomb.
 * Start a server first, then run: node scripts/smoke-test.js
 * Tip: start it with BULLIS_STATS_FILE=/tmp/test-stats.json so test games stay off the real leaderboard.
 *
 * Two real socket clients + one bot play a full game with short fuses.
 * Alice plays valid words; Bob tries an invalid word, then lets the bomb explode.
 */

const fs = require('fs');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const words = fs.readFileSync(require('word-list'), 'utf8').split('\n');
const used = new Set();
const findWord = (prompt) => words.find((w) => w.includes(prompt) && w.length < 10 && !used.has(w));

function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, id: `smoketest_${name}_${Date.now()}`, state: null, room: null, events: [] };
  c.req = (ev, data) => new Promise((res) => socket.timeout(5000).emit(ev, data, (err, r) => res(err ? { ok: false, error: String(err) } : r)));
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  return new Promise((resolve) => socket.on('server:hello', () => resolve(c)));
}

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
(async () => {
  const alice = await client('Alice');
  const bob = await client('Bob');
  assert((await alice.req('profile:set', { id: alice.id, name: 'Alice', avatar: '🦊', color: '#ff5d5d' })).ok, 'Alice identified');
  assert((await bob.req('profile:set', { id: bob.id, name: 'Bob', avatar: '🐼', color: '#48dbfb' })).ok, 'Bob identified');

  const created = await alice.req('room:create', { gameId: 'wordbomb', name: 'Smoke test', isPublic: false });
  assert(created.ok && /^[A-Z]{4}$/.test(created.code), `room created (${created.code})`);
  assert((await bob.req('room:join', { code: created.code })).ok, 'Bob joined by code');
  await sleep(200);
  assert(alice.room.players.length === 2 && alice.room.hostId === alice.id, 'Alice sees 2 players and is host');

  alice.socket.emit('room:addBot', 'hard');
  alice.socket.emit('room:settings', { minFuse: 2, maxFuse: 2.5, startingLives: 1, maxLives: 1, changePromptAfter: 1 });
  await sleep(250);
  assert(alice.room.players.some((p) => p.isBot), 'bot added');
  assert(bob.room.settings.minFuse === 2 && bob.room.settings.startingLives === 1, 'settings synced to Bob');

  bob.socket.emit('room:start'); // not host → ignored
  await sleep(150);
  assert(alice.room.status === 'lobby', 'non-host cannot start');

  alice.socket.emit('room:start');
  await untilPlaying(alice);
  await sleep(300);
  assert(alice.room.status === 'playing' && bob.state && bob.state.phase === 'countdown', 'game started, countdown running');

  let bobRejected = false;
  const deadline = Date.now() + 90_000;
  let handled = null;
  while (Date.now() < deadline && alice.room.status === 'playing') {
    const s = alice.state;
    if (s && s.phase === 'playing' && !s.locked && s.turnId !== handled) {
      handled = s.turnId;
      if (s.currentId === alice.id) {
        const w = findWord(s.prompt);
        used.add(w);
        alice.socket.emit('game:action', { type: 'typing', payload: { text: w } });
        alice.socket.emit('game:action', { type: 'submit', payload: { word: w } });
      } else if (s.currentId === bob.id && !bobRejected) {
        bob.socket.emit('game:action', { type: 'submit', payload: { word: 'zzzqqq' } });
        bobRejected = true;
      }
    }
    for (const e of bob.events.splice(0)) {
      if (e.type === 'correct') used.add(e.payload.word);
      if (e.type === 'reject') console.log(`   ↳ reject: ${e.payload.word} (${e.payload.reason})`);
      if (e.type === 'explode') console.log(`   💥 explode on ${e.payload.playerId.slice(0, 18)} prompt=${e.payload.prompt} eliminated=${e.payload.eliminated}`);
      if (e.type === 'correct') console.log(`   ✔ ${e.payload.word}`);
    }
    await sleep(50);
  }
  assert(alice.room.status === 'results', 'game finished and results shown');
  const r = alice.room.results;
  assert(r.ranking.length === 3, `ranking has 3 players (winner: ${r.ranking[0].name})`);
  assert(r.ranking.find((x) => x.playerId === bob.id).place > 1, 'Bob (who never played a word) did not win');

  alice.socket.emit('room:backToLobby');
  await sleep(200);
  assert(alice.room.status === 'lobby', 'host returned room to lobby');

  const lb = await alice.req('leaderboard:get', { gameId: 'wordbomb' });
  assert(lb.ok && lb.rows.some((row) => row.name === 'Alice'), 'leaderboard recorded Alice');

  // Reconnect: Bob drops and comes back with the same profile id
  bob.socket.disconnect();
  await sleep(300);
  assert(alice.room.players.find((p) => p.id === bob.id && !p.connected), 'Bob shown as disconnected (grace period)');
  const bob2 = await client('Bob');
  await bob2.req('profile:set', { id: bob.id, name: 'Bob', avatar: '🐼', color: '#48dbfb' });
  assert((await bob2.req('room:join', { code: created.code })).ok, 'Bob reconnected');
  await sleep(200);
  assert(alice.room.players.find((p) => p.id === bob.id).connected, 'Bob is back in his seat');

  alice.socket.close();
  bob2.socket.close();
  console.log('\n🎉 All smoke tests passed');
  process.exit(0);
})();
