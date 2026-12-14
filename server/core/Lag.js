'use strict';

// Lag: why is one player's ping high, and sending them less when their connection can't keep up.
//
// The cause this fixes: Socket.IO queues everything for a slow connection, without limit. A round of Run from Verity
// is 20 snapshots a second (13–20 KB/s); a connection slower than that falls further behind every second, and the ping
// (which waits in the same queue) climbs to seconds, then the connection drops. So for a player whose browser says its
// ping is high (public/js/core/lag.js), a round's snapshots are held while earlier ones are still on their way, and
// merged so the next one sent has everything (the game says how: static mergeTick). Nobody else's data changes.
//
// And the diagnostics: the browser measures (with the player's yes), this adds what the server sees, says what it
// looks like (classify) and keeps it for staff (data/lag-reports.jsonl; BULLIS_LAG_FILE for tests). Kept: their
// display name and technical numbers. No IP addresses, ids or account details. Anyone can send anything, so only the
// fields below are taken, each clamped (clean), a few reports per connection, and the file is capped.

const fs = require('fs');
const path = require('path');
const { monitorEventLoopDelay } = require('perf_hooks');
const { cleanText } = require('./utils');

const FILE = process.env.BULLIS_LAG_FILE || path.join(__dirname, '..', '..', 'data', 'lag-reports.jsonl');
const MAX_BYTES = 256 * 1024;
const REPORTS_EACH = 6; // (per connection)
const BEHIND = 300; // (ms over their best round trip: something's queued)
const STARVE = 500; // (ms: held or not, one goes at least this often)
const SETTLED = 4; // (answers in a row no quicker than the best: the queue's gone, and that's their real round trip)
const STUCK = 8000; // (ms behind without a break: measure again, in case their round trip itself got longer)
// (Their real round trip is found first, by sending slowly till the answers stop getting quicker: a far-away player
// with a fast enough connection then gets every snapshot, and only a queue is ever held back.)

// the server's own hold-ups (everyone would feel these)
const loop = monitorEventLoopDelay({ resolution: 20 });
loop.enable();
setInterval(() => loop.reset(), 60_000).unref();

const state = (socket) => (socket.data.lag ||= { slow: false, ease: 0, pending: null, last: 0, marks: [], best: null, top: 0, settle: 0, known: false, behindAt: 0, room: null, held: 0, sent: 0, worst: 0, reports: 0 });
const paced = (socket) => Boolean(socket.data.lag && (socket.data.lag.slow || socket.data.lag.ease));

class Lag {
  constructor(manager = null) {
    this.manager = manager;
    this.sockets = new Set(); // the ones being paced
  }

  wire(socket) {
    // (the browser answers lag:mark once it has everything sent before it)
    const update = () => { if (paced(socket)) this.sockets.add(socket); else { this.flush(socket); this.sockets.delete(socket); } };
    socket.on('lag:slow', (d) => { state(socket).slow = Boolean(d && d.on); update(); });
    socket.on('lag:ease', (d) => { const ms = Number(d && d.ms); state(socket).ease = d && d.on ? Math.min(250, Math.max(50, ms || 100)) : 0; update(); });
    socket.on('lag:ping', (_d, cb) => { if (typeof cb === 'function') cb(this.serverSide(socket)); });
    socket.on('lag:report', (raw, cb) => {
      const ack = typeof cb === 'function' ? cb : () => {};
      const S = state(socket);
      if (!socket.data.profile || S.reports >= REPORTS_EACH) return ack({ ok: false });
      const data = clean(raw);
      if (!data) return ack({ ok: false });
      S.reports++;
      const server = this.serverSide(socket);
      const verdict = classify(data, server);
      const room = this.manager && this.manager.getRoom(socket.data.roomCode);
      this.save({ at: new Date().toISOString(), name: cleanText(socket.data.profile.name, 20), game: room ? room.gameId : null, kind: data.after ? 'follow-up' : 'check', cause: verdict.cause, summary: verdict.text, client: data, server });
      ack({ ok: true, ...verdict });
    });
    socket.on('disconnect', () => this.sockets.delete(socket));
  }

  /** What only the server can see about this connection. */
  serverSide(socket) {
    const S = state(socket);
    const conn = socket.conn || {};
    const ws = conn.transport && conn.transport.socket;
    const headers = (socket.handshake && socket.handshake.headers) || {};
    const local = /^(::ffff:)?127\.0\.0\.1$|^::1$/.test((socket.handshake && socket.handshake.address) || '');
    const room = this.manager && this.manager.getRoom(socket.data.roomCode);
    const game = room && this.manager.registry.get(room.gameId);
    return {
      lighter: Boolean(game && game.mergeTick), // (has this game anything lighter to send? only Run from Verity so far)
      transport: conn.transport ? conn.transport.name : null,
      route: local && headers['x-forwarded-for'] ? 'internet link' : local ? 'this computer' : 'local network',
      queued: conn.writeBuffer ? conn.writeBuffer.length : 0,
      bufferedKB: ws && Number.isFinite(ws.bufferedAmount) ? Math.round(ws.bufferedAmount / 1024) : 0,
      loopP99: Math.round((loop.percentile(99) || 0) / 1e6),
      held: S.held, sent: S.sent, behindMs: Math.round(S.worst),
    };
  }

  // ------------------------------------------------------------ pacing (Room.broadcast / sendTo call these)

  isPaced(socket) { return paced(socket); }

  /**
   * One of a round's events for a paced player (the game: its class, with mergeTick). Snapshots are paced; 'vt' (a
   * hidden Verity's own extra one) goes with them, newest only; the game may skip some of a flood (lagSkips); the rest
   * go at once. Nothing else pushes a held snapshot out: it only ever leaves with the newest merged into it.
   */
  round(socket, msg, game, now = Date.now()) {
    if (msg.type === 'tick') this.tick(socket, msg, game.mergeTick, now);
    else if (msg.type === 'vt') state(socket).extra = msg;
    else if (!(game.lagSkips && game.lagSkips(msg, socket.data.playerId, (state(socket).seen ||= new Map()), now))) socket.emit('game:event', msg);
  }

  /** A snapshot for a paced player: send it now, or keep it (merged) while they're behind. */
  tick(socket, msg, merge, now = Date.now()) {
    const S = state(socket);
    if (S.pending) S.held++;
    S.pending = S.pending ? { type: 'tick', payload: merge(S.pending.payload, msg.payload) } : msg;
    S.room = socket.data.roomCode;
    const waiting = S.marks.length ? now - S.marks[0] : 0;
    if (S.known) S.worst = Math.max(S.worst, waiting - S.best);
    const clear = !S.marks.length || (S.known && waiting < S.best + BEHIND);
    if (!S.known || clear) S.behindAt = 0;
    else if (!(S.behindAt ||= now) || now - S.behindAt > STUCK) { S.known = false; S.best = null; S.top = 0; S.settle = 0; S.behindAt = 0; }
    const since = now - S.last;
    if (since < (S.ease ? S.ease - 5 : 0) || (!clear && since < STARVE)) return;
    this.flush(socket, now);
  }

  /** Send what's being kept (always before anything else of the round's, so nothing arrives out of order). */
  flush(socket, now = Date.now()) {
    const S = socket.data.lag;
    if (!S || !S.pending) return;
    const msg = S.pending;
    const extra = S.extra;
    S.pending = null; S.extra = null;
    if (S.room !== socket.data.roomCode) return; // (from a room they've since left)
    S.last = now; S.sent++;
    socket.emit('game:event', msg);
    if (extra) socket.emit('game:event', extra);
    if (S.marks.length >= 40) return;
    S.marks.push(now);
    socket.timeout(20_000).emit('lag:mark', 0, (err) => {
      const i = S.marks.indexOf(now);
      if (i >= 0) S.marks.splice(0, i + 1);
      if (err) return;
      const rtt = Date.now() - now;
      this.answered(S, rtt);
    });
  }

  /** A mark came back after rtt ms. */
  answered(S, rtt) {
    if (S.known) { S.best = Math.min(S.best, rtt); return; } // (never upward: a queue would teach it that queueing is normal)
    S.top = Math.max(S.top, rtt);
    S.settle = S.best == null || rtt < S.best - 50 ? 0 : S.settle + 1;
    S.best = S.best == null ? rtt : Math.min(S.best, rtt);
    if (S.settle >= SETTLED) { S.known = true; S.worst = Math.max(S.worst, S.top - S.best); }
  }

  // ------------------------------------------------------------ reports

  save(record) {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.appendFileSync(FILE, `${JSON.stringify(record)}\n`);
      if (fs.statSync(FILE).size > MAX_BYTES) {
        const lines = fs.readFileSync(FILE, 'utf8').trim().split('\n');
        fs.writeFileSync(`${FILE}.tmp`, `${lines.slice(Math.ceil(lines.length / 2)).join('\n')}\n`);
        fs.renameSync(`${FILE}.tmp`, FILE);
      }
      console.log(`  📶 lag ${record.kind} from ${record.name}: ${record.cause} (staff panel → Lag)`);
    } catch (err) {
      console.error('Could not save a lag report:', err.message);
    }
  }

  /** Newest first, for staff. */
  list(n = 40) {
    try {
      return fs.readFileSync(FILE, 'utf8').trim().split('\n').slice(-n).reverse()
        .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    } catch { return []; }
  }
}

// ---------------------------------------------------------------- what a browser sends

const NUMS = {
  before: 60000, ping: 60000, ping90: 60000, jitter: 60000, http: 60000, http90: 60000, lighter: 60000, after: 60000,
  timeouts: 1000, drops: 1000, ticks: 1000, kbps: 100000, frame: 60000, frame90: 60000, stall: 600000, mainLag: 600000,
  longTasks: 100000, hidden: 100, cores: 512, mem: 4096, downlink: 100000, netRtt: 60000,
};
const TEXTS = { effective: 12, netType: 12, gpu: 90, browser: 20, os: 20, transport: 12, view: 20 };

/** Only the fields above, numbers clamped, short plain texts. Null if it isn't a report. */
function clean(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [k, max] of Object.entries(NUMS)) {
    const v = raw[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
  }
  for (const [k, len] of Object.entries(TEXTS)) {
    if (typeof raw[k] !== 'string') continue;
    const v = raw[k].replace(/[^\w ().,/+-]/g, '').trim().slice(0, len);
    if (v) out[k] = v;
  }
  if (raw.software === true) out.software = true;
  if (raw.inRound === true) out.inRound = true;
  return out.ping != null || out.after != null ? out : null;
}

// ---------------------------------------------------------------- what it looks like

/** → { cause, text (a line or two for the player), fix: { lite, graphics, websocket } } */
function classify(c, s) {
  const fix = {};
  const can = s.lighter !== false; // (a game with lighter updates and graphics to lower: elsewhere, only say what it is)
  const out = (cause, text) => { if (!can) { delete fix.lite; delete fix.graphics; } return { cause, text, fix }; };
  const say = (changed, advice) => (can ? `${changed} ${advice}` : `${advice} Nothing in this game was changed.`).trim();
  if (c.after != null) return out('follow-up', `Ping since the changes: ${c.after} ms (it was ${c.before ?? '?'}).`);
  if ((c.hidden || 0) > 50) return out('hidden tab', 'This tab was in the background for most of the check, and browsers slow those down. Keep it in front.');
  if (s.loopP99 > 200) return out('server', 'The game\'s server computer is struggling, so it isn\'t your end. Nothing to change here: tell whoever runs it.');
  if ((c.mainLag || 0) > 150 || (c.frame || 0) > 90) {
    fix.graphics = true; fix.lite = true;
    return out('this computer', c.software
      ? `This computer is drawing without its graphics chip, so replies wait. ${say('Graphics lowered.', 'Turn on "hardware acceleration" in your browser settings.')}`
      : `This computer is too busy to answer quickly. ${say('Graphics lowered and fewer updates.', 'Closing other tabs and apps helps.')}`);
  }
  if ((c.transport || s.transport) === 'polling') {
    fix.websocket = true; fix.lite = true;
    return out('transport', `Your network is blocking the fast kind of connection (WebSocket). ${can ? 'Sending fewer updates, and trying' : 'Trying'} the fast kind again between rounds.`);
  }
  const ping = c.ping || 0;
  const piled = (s.held > 20 && s.behindMs > BEHIND) || (c.http != null && ping - c.http > 200) || (c.lighter != null && ping - c.lighter > 200);
  if (piled) {
    fix.lite = true;
    return out('connection backlog', `Your connection can't keep up with the game's updates, so they were queueing. ${say('You now get fewer, newest-only updates.', 'A better Wi-Fi signal may help.')}`);
  }
  if ((c.http || 0) > 150 || (c.jitter || 0) > 100 || ping > 200 || c.timeouts > 0) {
    fix.lite = true;
    return out('network', `The delay is on the network between you and the server${s.route === 'internet link' ? ' (you came in through the internet link: the same Wi-Fi and its address is quicker)' : ''}. ${say('Fewer updates now.', 'Moving nearer the Wi-Fi may help.')}`);
  }
  if ((c.before || 0) > 200 && s.held > 20 && s.behindMs > BEHIND) { fix.lite = true; return out('connection backlog', `Your connection couldn't keep up, so updates were queueing. ${say('You now get newest-only updates.', '')}`); }
  return out('nothing found', 'Your connection looks fine right now, so nothing was changed.');
}

module.exports = { Lag, clean, classify, FILE };
