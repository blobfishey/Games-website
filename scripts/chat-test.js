#!/usr/bin/env node
'use strict';

/**
 * Chat commands + "previous word" test. Start a server first, then:
 *   node scripts/chat-test.js            (URL=… and STAFF_KEY=… to override)
 */

const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(__dirname, '..', 'data', 'staff-key.txt'), 'utf8')).trim();
const WORDS = fs.readFileSync(require('word-list'), 'utf8').split('\n');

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
  const c = { name, socket, id: `chattest_${name}_${Date.now()}`, room: null, state: null, chat: [], fx: [], cleared: 0 };
  c.req = (ev, data) => new Promise((res) => socket.timeout(5000).emit(ev, data, (err, r) => res(err ? { ok: false } : r)));
  c.say = async (text) => { socket.emit('room:chat', text); await sleep(200); };
  c.last = () => c.chat[c.chat.length - 1] || {};
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('room:chat', (m) => c.chat.push(m));
  socket.on('room:chatClear', () => { c.cleared += 1; });
  socket.on('fx', (f) => c.fx.push(f));
  await new Promise((resolve) => socket.on('server:hello', resolve));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

(async () => {
  const alice = await client('Alice');
  const bob = await client('Bob');
  const { code } = await alice.req('room:create', { gameId: 'wordbomb', name: 'Chat test', isPublic: false });
  await bob.req('room:join', { code });
  await sleep(200);
  assert(alice.chat.some((m) => m.system && /🦊 Bob joined/.test(m.text)), 'join message shows avatar + name');

  // ---- core commands
  await alice.say('/roll 20');
  assert(/🎲 Alice rolled \d+ \(1–20\)/.test(bob.last().text), `/roll is public: "${bob.last().text}"`);
  const before = alice.chat.length;
  await bob.say('/help');
  assert(bob.last().private && /\/solve/.test(bob.last().text) && /\n/.test(bob.last().text), '/help is private, multi-line, lists /solve');
  assert(alice.chat.length === before, 'others do not see /help output');
  await bob.say('/me does a little dance');
  assert(alice.last().kind === 'emote' && /Bob does a little dance/.test(alice.last().text), '/me emote');
  await alice.say('/pick pizza, tacos, sushi');
  assert(/picks?|pick… (pizza|tacos|sushi)/.test(bob.last().text), `/pick: "${bob.last().text}"`);
  await alice.say('/nope');
  assert(alice.last().private && /Unknown command/.test(alice.last().text), 'unknown command → private hint');
  await alice.say('/clear');
  assert(alice.cleared === 1, '/clear clears only your chat');
  await alice.say('//not a command');
  assert(bob.last().text === '/not a command' && !bob.last().system, '"//" escapes a leading slash');

  // ---- word bomb commands in the lobby
  await bob.say('/s ing');
  assert(bob.last().private && /ING — [\d,]+ words/.test(bob.last().text), `/s ing → ${bob.last().text.split('\n')[0].slice(0, 70)}…`);
  await bob.say('/l qu');
  assert(/1\. \w+ \(\d+\)/.test(bob.last().text), '/l lists the longest words');
  await bob.say('/c operator');
  assert(/✅ OPERATOR is in the dictionary/.test(bob.last().text), '/c checks a word');

  // ---- in a round: alive players can't solve, spectators can
  alice.socket.emit('room:settings', { minFuse: 30, maxFuse: 30 });
  await sleep(150);
  alice.socket.emit('room:start');
  await untilPlaying(alice);
  await sleep(4000);
  const dave = await client('Dave');
  await dave.req('room:join', { code });
  await sleep(200);
  const cur = alice.state.currentId === alice.id ? alice : bob;
  await cur.say('/s');
  assert(/No solving/.test(cur.last().text), 'alive player is blocked from /s mid-round');
  await dave.say('/s');
  assert(new RegExp(`^🔎 ${alice.state.prompt.toUpperCase()}`).test(dave.last().text), 'spectator can /s the current prompt');

  // ---- previous word stays on the seat
  const word = WORDS.find((w) => w.includes(alice.state.prompt) && w.length > 5 && w.length < 10);
  cur.socket.emit('game:action', { type: 'submit', payload: { word } });
  await sleep(300);
  const seat = alice.state.players.find((p) => p.id === cur.id);
  assert(seat.lastWord === word && seat.lastPrompt, `previous word kept on the seat: ${word.toUpperCase()}`);

  // ---- staff chat commands
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  await sky.req('room:join', { code });
  await sleep(150);
  await dave.say('/fx flip');
  assert(/Unknown command/.test(dave.last().text), 'staff commands hidden from non-staff');
  await sky.say('/fx flip');
  assert(alice.fx.some((f) => f.type === 'flip'), 'staff /fx flip hits the room');
  await sky.say('/mute dave 2');
  await dave.say('hello?');
  await dave.say('/roll');
  assert(!alice.chat.some((m) => m.text === 'hello?' || /Dave rolled/.test(m.text || '')), 'muted player cannot chat or /roll');
  await sky.say('/announce pizza in the kitchen');
  assert(/📢 pizza in the kitchen/.test(alice.last().text), 'staff /announce');

  [alice, bob, dave, sky].forEach((c) => c.socket.close());
  console.log('\n🎉 Chat tests passed');
  process.exit(0);
})();
