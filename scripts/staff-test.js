#!/usr/bin/env node
'use strict';

/**
 * Staff panel + prompt-rotation test. Start a server first (ideally with
 * BULLIS_STATS_FILE=/tmp/x.json), then: node scripts/staff-test.js
 * Uses the staff key from data/staff-key.txt.
 */

const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(__dirname, '..', 'data', 'staff-key.txt'), 'utf8')).trim();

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
async function client(name, id = null) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, id: id || `stafftest_${name}_${Date.now()}`, room: null, state: null, events: [], fx: [], nav: [], toasts: [], banned: null, named: [] };
  c.req = (ev, data) => new Promise((res) => socket.timeout(5000).emit(ev, data, (err, r) => res(err ? { ok: false, error: String(err) } : r)));
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  socket.on('fx', (f) => c.fx.push(f));
  socket.on('nav:force', (n) => c.nav.push(n));
  socket.on('toast', (t) => c.toasts.push(t));
  socket.on('banned', (b) => { c.banned = b; });
  socket.on('room:kicked', (k) => { c.kicked = k; });
  socket.on('profile:named', (n) => c.named.push(n));
  await new Promise((resolve) => socket.on('server:hello', resolve));
  c.ack = await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

(async () => {
  const alice = await client('Alice');
  const bob = await client('Bob');
  const staff = await client('Sam');

  // ---- permissions
  assert(!(await alice.req('staff:overview', {})).ok, 'non-staff cannot use staff events');
  assert(!(await staff.req('auth:staffKey', { key: 'wrong' })).ok, 'wrong staff key rejected');
  const login = await staff.req('auth:staffKey', { key: STAFF_KEY });
  assert(login.ok && login.user.staff && login.token, 'staff key login works');
  const prof = await staff.req('profile:set', { id: staff.id, name: 'Sam', avatar: '🦊', color: '#ff5d5d' });
  assert(prof.ok && prof.user.staff, 'staff identity applied');
  const resumed = await alice.req('auth:resume', { token: login.token + 'x' });
  assert(!resumed.ok, 'tampered session token rejected');
  const boot = await staff.req('staff:bootstrap', {});
  assert(boot.ok && boot.games[0].staffActions.length > 10, `bootstrap lists ${boot.games[0].staffActions.length} Word Bomb staff actions`);

  // ---- room setup
  const { code } = await alice.req('room:create', { gameId: 'wordbomb', name: 'Staff test', isPublic: false });
  await bob.req('room:join', { code });
  alice.socket.emit('room:settings', { minFuse: 2, maxFuse: 3, startingLives: 3, maxLives: 3, promptRotation: 'lap', showFuse: true });
  await sleep(200);

  // ---- room actions
  assert((await staff.req('staff:room', { code, action: 'lock' })).ok, 'staff locked the room');
  const dave = await client('Dave');
  const denied = await dave.req('room:join', { code });
  assert(!denied.ok && /locked/i.test(denied.error), 'locked room refuses normal joins');
  assert((await staff.req('room:join', { code })).ok, 'staff can force-join a locked room');
  await staff.req('staff:room', { code, action: 'unlock' });
  await staff.req('room:leave');
  await sleep(150);

  await staff.req('staff:fx', { target: { kind: 'room', code }, fx: { type: 'flip', duration: 3 } });
  await sleep(150);
  assert(alice.fx.some((f) => f.type === 'flip') && bob.fx.length, 'room-wide flip effect delivered');

  await staff.req('staff:player', { playerId: bob.id, action: 'rename', params: { name: 'Sir Bob' } });
  await sleep(150);
  assert(alice.room.players.find((p) => p.id === bob.id).name === 'Sir Bob', 'force rename visible to others');
  assert(bob.named.length && bob.named[bob.named.length - 1].name === 'Sir Bob', 'their browser is told its new name (to keep it)');
  const back = await bob.req('profile:set', { id: bob.id, name: 'Bob', avatar: '🦊', color: '#ff5d5d' });
  await sleep(150);
  assert(alice.room.players.find((p) => p.id === bob.id).name === 'Sir Bob', 'forced name sticks even if they change it back');
  assert(back.ok && back.named && back.profile.name === 'Sir Bob', 'and their profile says so (named, Sir Bob)');

  await staff.req('staff:player', { playerId: bob.id, action: 'mute', params: { minutes: 1 } });
  bob.socket.emit('room:chat', 'can anyone hear me');
  await sleep(150);
  assert(bob.toasts.some((t) => /muted/i.test(t.text)), 'muted player cannot chat');

  await staff.req('staff:player', { playerId: dave.id, action: 'summon', params: { code } });
  await sleep(150);
  assert(dave.nav.some((n) => n.path === `/room/${code}`), 'summon sends a force-navigate');

  // ---- ban
  await staff.req('staff:player', { playerId: dave.id, action: 'ban', params: { minutes: 1, reason: 'testing' } });
  await sleep(150);
  assert(dave.banned && dave.banned.reason === 'testing', 'banned player is notified');
  const rejoin = await dave.req('profile:set', { id: dave.id, name: 'Dave', avatar: '🦊', color: '#ff5d5d' });
  assert(rejoin.banned, 'banned player is refused on reconnect');
  await staff.req('staff:player', { playerId: dave.id, action: 'unban' });
  assert((await dave.req('profile:set', { id: dave.id, name: 'Dave', avatar: '🦊', color: '#ff5d5d' })).ok, 'unban works');

  // ---- dictionary tools
  const chk = await staff.req('staff:gameCommand', { gameId: 'wordbomb', cmd: 'check', params: { word: 'operator' } });
  assert(chk.ok && chk.valid, 'dictionary check via staff tools');

  // ---- game rigging + prompt rotation
  alice.socket.emit('room:start');
  await untilPlaying(alice);
  await sleep(4200);
  assert(alice.state && alice.state.phase === 'playing', 'round started');
  const rig = await staff.req('staff:gameAction', { code, actionId: 'setPrompt', params: { prompt: 'zz' } });
  await sleep(150);
  assert(rig.ok && alice.state.prompt === 'zz', 'staff set the prompt to ZZ');
  const heart = await staff.req('staff:gameAction', { code, actionId: 'giveHeart', params: { playerId: alice.id } });
  await sleep(100);
  assert(heart.ok && alice.state.players.find((p) => p.id === alice.id).lives === 4, 'staff gave Alice a 4th heart');

  // Nobody answers: with 2 players in "lap" mode, ZZ should survive the first explosion
  // (passes to the other player) and change only after both have failed it.
  const explosions = [];
  const deadline = Date.now() + 20_000;
  while (explosions.length < 3 && Date.now() < deadline) {
    for (const e of alice.events.splice(0)) if (e.type === 'explode') explosions.push({ prompt: e.payload.prompt, who: e.payload.playerId });
    await sleep(100);
  }
  assert(explosions.length >= 3, `saw ${explosions.length} explosions`);
  console.log('   ', explosions.map((e) => `${e.prompt.toUpperCase()} (${e.who === alice.id ? 'Alice' : 'Bob'})`).join(' → '));
  assert(explosions[0].prompt === 'zz' && explosions[1].prompt === 'zz' && explosions[0].who !== explosions[1].who,
    'failed prompt passed to the next player');
  assert(explosions[2].prompt !== 'zz', 'prompt changed after going all the way around');

  let ov = await staff.req('staff:overview', {});
  let r = ov.rooms.find((x) => x.code === code);
  assert(r && !r.tampered && r.summary.length, `rigging doesn't mark the round "no rewards" by itself; overview shows the summary (${r.summary.join(' · ')})`);
  assert((await staff.req('staff:room', { code, action: 'noRewards', params: { value: true } })).ok, 'staff turned on No rewards');
  ov = await staff.req('staff:overview', {});
  r = ov.rooms.find((x) => x.code === code);
  assert(r && r.tampered, 'overview shows the no-rewards round');
  assert(ov.log.some((l) => /setPrompt/.test(l.action)), 'audit log recorded the rig');

  await staff.req('staff:room', { code, action: 'close' });
  await sleep(150);
  assert(alice.kicked && bob.kicked, 'closing the room sends everyone home');
  assert(!(await staff.req('staff:overview', {})).rooms.some((x) => x.code === code), 'closed room is gone');

  // ---- a staff rename is for good: a new visit with their old saved name, a new room, their account (the wallet file,
  // so a restart keeps it); and Restore their name/avatar gives them their own back
  bob.socket.close();
  await sleep(100);
  const bob2 = await client('Bob', bob.id);
  assert(bob2.ack.ok && bob2.ack.named && bob2.ack.profile.name === 'Sir Bob', 'a new visit with their old saved name still gets the one staff gave them');
  const { code: code2 } = await bob2.req('room:create', { gameId: 'wordbomb', name: 'Rename test', isPublic: false });
  await sleep(150);
  const me2 = () => bob2.room && bob2.room.players.find((p) => p.id === bob.id);
  assert(me2() && me2().name === 'Sir Bob', 'and it\'s their name in a new room');
  if (process.env.WALLET_FILE) {
    const w = JSON.parse(fs.readFileSync(process.env.WALLET_FILE, 'utf8')).players[bob.id];
    assert(w && w.staffName === 'Sir Bob' && w.name === 'Sir Bob' && w.ownName === 'Bob', 'saved on their account straight away (survives a restart)');
  }
  await staff.req('staff:player', { playerId: bob.id, action: 'unforce' });
  await sleep(150);
  assert(bob2.named.some((n) => n.name === null && n.own === 'Bob') && me2().name === 'Bob', 'restored: their own name back, and their browser is told');
  await bob2.req('profile:set', { id: bob.id, name: 'Bobby', avatar: '🦊', color: '#ff5d5d' });
  await sleep(150);
  assert(me2().name === 'Bobby', 'and they can choose their own again');
  await staff.req('staff:room', { code: code2, action: 'close' });

  // ---- helper computers (core/Helping.js, prompt 26): pairing picks the slow computer, its view is copied to the
  // helper's frame (which only receives), only direct local candidates go through, never across sides, and staff
  // pick, prefer and stop (logged). Skipped while no game uses them (on hold since 2026-12-03: RFV meta.helpers).
  if (!(boot.games || []).some((g) => g.id === 'runfromverity' && g.helpers)) console.log('⏸️  helper computers are on hold (runfromverity meta.helpers false): skipping their checks');
  else {
    const helpOf = (c) => {
      c.draws = []; c.links = []; c.unlinks = []; c.undraws = []; c.signals = [];
      c.socket.on('help:draw', (d) => c.draws.push(d));
      c.socket.on('help:undraw', (d) => c.undraws.push(d));
      c.socket.on('help:link', (d) => c.links.push(d));
      c.socket.on('help:unlink', (d) => c.unlinks.push(d));
      c.socket.on('help:signal', (d) => c.signals.push(d));
      return c;
    };
    const can = { draw: true, view: true };
    const slow = helpOf(await client('Slowpoke'));
    const fast = helpOf(await client('Rocket'));
    const other = helpOf(await client('Zoom'));
    slow.socket.emit('power:set', { score: 12, fps: 22, load: 14000 });
    fast.socket.emit('power:set', { score: 140, fps: 60 });
    other.socket.emit('power:set', { score: 120, fps: 60 });
    slow.socket.emit('help:set', { want: true, can });
    fast.socket.emit('help:set', { agree: true, can });
    other.socket.emit('help:set', { agree: false, can }); // (hasn't said yes)
    const { code: hc } = await slow.req('room:create', { gameId: 'runfromverity', name: 'Helpers', isPublic: false });
    await fast.req('room:join', { code: hc });
    await other.req('room:join', { code: hc });
    slow.socket.emit('room:settings', { seeker: 'bot', floors: 'one', event: 'none', botType: 'verity' });
    await sleep(200);
    slow.socket.emit('room:start');
    await untilPlaying(slow);
    await sleep(600);
    const d = fast.draws[0];
    assert(d && slow.links[0] && slow.links[0].link === d.link && /Rocket/.test(slow.links[0].helper), 'helpers: the fast computer that agreed is paired with the slow one as the round starts');
    assert(!other.draws.length && !fast.links.length, 'helpers: a computer whose player hasn\'t agreed is never used, and a fast one isn\'t helped');

    // its hidden frame: the one-time token, then what the slow player gets
    const frame = { socket: io(URL, { transports: ['websocket'], forceNew: true }), states: [], events: [], signals: [] };
    frame.req = (ev, data) => new Promise((res) => frame.socket.timeout(5000).emit(ev, data, (err, r) => res(err ? { ok: false } : r)));
    frame.socket.on('game:state', (s) => frame.states.push(s));
    frame.socket.on('game:event', (e) => frame.events.push(e));
    frame.socket.on('help:signal', (s) => frame.signals.push(s));
    await new Promise((r) => frame.socket.on('server:hello', r));
    const j = await frame.req('help:join', { token: d.token });
    assert(j.ok && j.me === slow.id && j.game && j.game.id === 'runfromverity', 'helpers: its frame joins with the one-time token, as the slow player\'s view');
    const again = io(URL, { transports: ['websocket'], forceNew: true });
    await new Promise((r) => again.on('server:hello', r));
    const j2 = await new Promise((res) => again.timeout(5000).emit('help:join', { token: d.token }, (err, r) => res(err ? { ok: false } : r)));
    assert(!j2.ok, 'helpers: the token works once');
    again.close();
    await sleep(900);
    const fs0 = frame.states[frame.states.length - 1];
    assert(fs0 && fs0.role === 'hider' && fs0.me && fs0.hiders && fs0.hiders[slow.id], 'helpers: the frame gets the slow player\'s own state (their role, their own record)');
    assert(frame.events.some((e) => e.type === 'tick'), 'helpers: and the round\'s ticks as they come');
    const ov = await staff.req('staff:overview', {});
    assert(!ov.players.some((p) => p.tabs > 1 && p.id === slow.id), 'helpers: the frame isn\'t a player (nothing it sends reaches the game)');

    // the handshake: only direct local candidates
    const cand = (c) => ({ cand: { candidate: c, sdpMid: '0', sdpMLineIndex: 0 } });
    frame.socket.emit('help:signal', { link: d.link, data: cand('candidate:1 1 udp 2122260223 4f1c-77aa.local 54321 typ host generation 0') });
    frame.socket.emit('help:signal', { link: d.link, data: cand('candidate:2 1 udp 1686052607 203.0.113.9 54322 typ srflx raddr 0.0.0.0 rport 0 generation 0') });
    frame.socket.emit('help:signal', { link: d.link, data: cand('candidate:3 1 udp 2122260223 8.8.8.8 54323 typ host generation 0') });
    frame.socket.emit('help:signal', { link: d.link, data: cand('candidate:4 1 udp 2122260223 192.168.1.20 54324 typ host generation 0') });
    await sleep(300);
    const got = slow.signals.flatMap((s) => (s.data.cands || []).map((c) => c.candidate));
    assert(got.some((c) => c.includes('.local')) && got.some((c) => c.includes('192.168.1.20')) && !got.some((c) => /srflx|8\.8\.8\.8/.test(c)), 'helpers: the handshake passes only direct local candidates (no STUN/TURN-style ones, no outside addresses)');

    // the staff panel's Computers tab: staff only (players never see the computers or the links)
    slow.socket.emit('help:report', { link: d.link, state: 'streaming', delay: 42, fps: 58, w: 1280, h: 720 });
    await sleep(150);
    const pa = await slow.req('help:all', {}); const pc = await slow.req('help:computers', { code: hc });
    assert(!pa.ok && !pc.ok, 'helpers: players can\'t see the computers or the links (staff only)');
    const all = (await staff.req('help:all', {})).view;
    const sv = all.rooms.find((r) => r.code === hc);
    const sl = sv && sv.links.find((l) => l.id === d.link);
    assert(sl && sl.delay === 42 && sl.quality === '720p 58 fps' && sv.computers.some((c) => c.score === 140 && c.agreed), 'helpers: staff see every room\'s computers, links, delay, quality and scores');

    // staff: prefer, load, trust (logged); picking a computer that hasn't agreed fails; pick one that has
    const comp = (name) => sv.computers.find((c) => c.name === name).id;
    assert((await staff.req('staff:room', { code: hc, action: 'helpPrefer', params: { computer: comp('Zoom'), value: true } })).ok, 'helpers: staff prefer a computer');
    assert((await staff.req('staff:room', { code: hc, action: 'helpLoad', params: { computer: comp('Rocket'), value: 2 } })).ok, 'helpers: staff set a computer\'s load');
    const no = await staff.req('staff:room', { code: hc, action: 'helpPick', params: { computer: comp('Zoom'), players: [slow.id] } });
    assert(!no.ok && /agreed/.test(no.error), 'helpers: staff can\'t pick a computer whose player hasn\'t agreed');
    other.socket.emit('help:set', { agree: true, can });
    await sleep(150);
    const pick = await staff.req('staff:room', { code: hc, action: 'helpPick', params: { computer: comp('Zoom'), players: [slow.id] } });
    await sleep(500);
    assert(pick.ok && other.draws.length === 1 && fast.undraws.some((u) => u.link === d.link) && slow.links.length === 2, 'helpers: staff pick another computer for the slow player: it takes over (overriding the automatic pairing)');
    assert(frame.socket.disconnected, 'helpers: the old frame is cut off at once (its copy of their view stops)');
    const d2 = other.draws[0];
    const stop = await staff.req('staff:room', { code: hc, action: 'helpStop', params: { link: d2.link } });
    await sleep(3500); // (a pairing pass)
    assert(stop.ok && slow.unlinks.some((u) => u.link === d2.link && /staff/.test(u.why)) && slow.links.length === 2, 'helpers: staff stop a link, and it isn\'t paired again by itself');
    const log = (await staff.req('staff:overview', {})).log.map((l) => l.action).join('\n');
    assert(/Prefer Zoom/.test(log) && /Picked Zoom to carry Slowpoke/.test(log) && /Stopped Zoom drawing for Slowpoke/.test(log), 'helpers: staff\'s helper actions are in the staff log');

    // never across sides: Rocket plays Verity next round, Zoom stops helping: no helper for the hider, till Rocket's trusted
    other.socket.emit('help:set', { agree: false, can });
    await staff.req('staff:room', { code: hc, action: 'forceEnd' });
    slow.socket.emit('room:settings', { seeker: 'auto' });
    await staff.req('staff:gameAction', { code: hc, actionId: 'pickVerity', params: { playerIds: [fast.id] } });
    await sleep(200);
    const drawsBefore = fast.draws.length;
    assert((await staff.req('staff:room', { code: hc, action: 'forceStart' })).ok, 'helpers: a new round, Rocket as Verity');
    await sleep(3500);
    assert(fast.state && fast.state.role === 'verity' && fast.draws.length === drawsBefore, 'helpers: Verity\'s computer is never paired with a hider');
    const sv2 = (await staff.req('help:all', {})).view.rooms.find((r) => r.code === hc);
    await staff.req('staff:room', { code: hc, action: 'helpTrust', params: { computer: sv2.computers.find((c) => c.name === 'Rocket').id, value: true } });
    await sleep(3500);
    assert(fast.draws.length === drawsBefore + 1, 'helpers: once staff trust it, it may help across sides');
    await staff.req('staff:room', { code: hc, action: 'helpRoom', params: { on: false } });
    await sleep(300);
    assert(fast.undraws.length > 1 && /off/.test(slow.unlinks[slow.unlinks.length - 1].why), 'helpers: staff turn helping off for the whole room');
    await staff.req('staff:room', { code: hc, action: 'close' });
    [slow, fast, other].forEach((c) => c.socket.close());
    frame.socket.close();
  }

  [alice, bob, bob2, staff, dave].forEach((c) => c.socket.close());
  console.log('\n🎉 All staff tests passed');
  process.exit(0);
})();
