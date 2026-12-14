'use strict';

/**
 * Run from Verity — The Turncoat, on the server (mixed into the game: `this` is the game; the catalog and its numbers:
 * engine/events.js EVENTS.turncoat (veritys: 1: only ever one of him), TURN, TC_ABILITIES, tcBreakerNear).
 *
 *   Who: pickTurncoat (eventWorld, first: once a round, never again): this.tc, on the server only. Only their own
 *   browser hears it (the `turncoat` event, `tc` in their own getState); nobody else's state, snapshots, events or chat
 *   say who, but he's told (the 'tcHim' event and `tcHim` in his own getState, from the start: whoever plays him,
 *   never his bot's decisions). Their tricks (hiderAction 'turn' { what, id }): cut, mark, jam. Every refusal says why
 *   (privately: 'nope'), and each that works is confirmed privately ('tcDid').
 *   The vote (hiderAction 'vote' { call: 1 } or { pick: id | 'skip' }): any hider still in it can call one (voteCall);
 *   the round stops (tick → voteTick: nothing else runs, onAction lets nothing else through) while everyone still
 *   hiding picks a name or skips; more than half of them on one name and that one's out (voteClose); the result shows
 *   for TURN.vote.reveal, then the round goes on (voteResume), every time it keeps moved on by the pause (clockMarks /
 *   clockShift). Whoever's voted out is dead, out of the round (voteKill: status 'gone', votedOut: watching, and not
 *   back in by rejoining; since 2026-12-10, the turncoat or not); a wrong one also lets him see every hider for
 *   TURN.vote.wrong, and counts for his side at the end (tcEnd).
 *   Nothing about a vote names the turncoat before its result: who's voted is shown, never for whom; the result is how
 *   many votes each got.
 *
 * Hooks: events.js eventWorld → pickTurncoat, updateEvent → updateTurncoat, eventState → tcState, eventEnd → tcEnd,
 * eventPay → tcPay, eventCheckEnd. index.js: tick → voteTick (while one's on), onAction (only votes while one's on),
 * hiderAction 'turn' / 'vote', onPlayerRejoin (votedOut stays out). bots.js: the turncoat bot never switches a breaker on.
 */

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const NAMES = { cut: '✂️ Cut', mark: '🎯 Mark', jam: '🔧 Jam' };

const TurncoatMixin = {
  /** One of the hiders, at random (a person or a bot), at the start of the round: never anyone else, later. */
  pickTurncoat() {
    this.tv = null; this.tvSeq = 0; this.tvCalls = new Map();
    this.tvNext = (this.huntAt || Date.now()) + this.E.TURN.vote.first;
    const hs = [...this.hiders.values()].filter((h) => h.status === 'alive');
    if (hs.length < 3) { this.tc = null; return; }
    const h = pick(hs);
    this.tc = { id: h.id, cutAt: 0, markAt: 0, jamAt: 0, caught: false, pending: [], cuts: 0, marks: 0, jams: 0, votedBy: [] };
    if (!h.bot) this.emit('turncoat', this.tcSnap(), h.id);
    this.tcTellHim(); // (and him: he knows who's on his side, 2026-12-10)
  },

  /**
   * Him (whoever plays him: a person, by id; the bot is never told anything, and plays as if he didn't know): who the
   * turncoat is. Only ever sent to his browser (here, and tcState: a rejoin or a full state); never anyone else's.
   */
  tcHimSnap() { const tc = this.tc; return tc ? { id: tc.id, out: tc.caught ? 1 : 0 } : null; },

  tcTellHim() {
    if (!this.tc) return;
    for (const v of this.vs) if (v.id) this.emit('tcHim', this.tcHimSnap(), v.id);
  },

  /** What the turncoat's own browser is told (when each trick's ready, the cuts on their way): never sent to anyone else. */
  tcSnap() {
    const T = this.tc;
    return { you: 1, cut: T.cutAt, mark: T.markAt, jam: T.jamAt, caught: T.caught ? 1 : 0, cuts: T.pending.filter((q) => q.kind === 'cut').map((q) => q.id) };
  },

  isTurncoat(h) { return Boolean(this.tc && h && this.tc.id === h.id); },

  /** Can one hider reach another (the mark, the jam): close enough, nothing in between. */
  inView(a, b, far) {
    return Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) <= far && this.M.los(this.map, [a.p[0], a.p[2]], [b.p[0], b.p[2]], this.blockRects);
  },

  /** The turncoat's tricks: 'turn' { what: cut | mark | jam, id }. Anyone else is told, privately, it isn't theirs to do. */
  turnAction(h, p, now) {
    if (this.eventId !== 'turncoat' || !this.tc || h.status !== 'alive') return false;
    const T = this.E.TURN; const tc = this.tc;
    const nope = (text) => { if (!h.bot) this.emit('nope', { text }, h.id); return false; };
    if (!this.isTurncoat(h)) return nope('🎭 You\'re not the turncoat: only they can do that.');
    if (tc.caught) return nope('🎭 You were voted out: no more tricks.');
    if (this.phase !== 'hunt') return nope('🎭 Not till the hunt starts.');
    const what = String((p && p.what) || '');
    if (!NAMES[what]) return false;
    if (now < tc[`${what}At`]) return nope(`🎭 ${NAMES[what]} isn't ready yet: ${Math.ceil((tc[`${what}At`] - now) / 1000)} s.`);
    let did;
    if (what === 'cut') {
      if (this.exitOpen) return nope('🎭 The exit\'s open: too late to cut the power.');
      const all = [...this.breakers.values()];
      const b = this.E.tcBreakerNear(all, (id) => { const x = this.breakers.get(id); return x.done && !tc.pending.some((q) => q.id === id); }, h.p[0], h.p[2], T.slack);
      if (!b) {
        const near = this.E.tcBreakerNear(all, () => true, h.p[0], h.p[2], T.slack);
        return nope(!near ? '🎭 No breaker near you: stand right at one that\'s on.' : tc.pending.some((q) => q.id === near.id) ? '🎭 You\'ve cut that one already: it goes off in a moment.' : '🎭 That breaker\'s off already: cut one that\'s on.');
      }
      tc.pending.push({ kind: 'cut', id: b.id, at: now + T.cut.delay }); tc.cutAt = now + T.cut.cd;
      did = { what, b: b.id, at: now + T.cut.delay };
    } else {
      const o = this.hiders.get(String((p && p.id) || ''));
      if (!o || o === h || o.status !== 'alive') return nope('🎭 Look straight at one of the others first.');
      const far = T[what].far;
      if (Math.hypot(o.p[0] - h.p[0], o.p[2] - h.p[2]) > far + T.slack) return nope(`🎭 Too far: get within ${far} m of ${this.nameOf(o.id)}.`);
      if (!this.M.los(this.map, [h.p[0], h.p[2]], [o.p[0], o.p[2]], this.blockRects)) return nope(`🎭 Something's in the way: you need to see ${this.nameOf(o.id)} clearly.`);
      tc[`${what}At`] = now + T[what].cd;
      if (what === 'mark') tc.pending.push({ kind: 'mark', id: o.id, at: now + T.mark.delay });
      else this.jamGun(o, now);
      did = { what, id: o.id, ...(what === 'mark' ? { at: now + T.mark.delay } : { until: o.jamUntil }) };
    }
    if (!h.bot) { this.emit('tcDid', did, h.id); this.emit('turncoat', this.tcSnap(), h.id); }
    return true;
  },

  /** A friend's gun jams for a moment (TURN.jam.ms). Nobody's told who. */
  jamGun(o, now) {
    o.jamUntil = now + this.E.TURN.jam.ms; this.tc.jams++;
    if (!o.bot) this.emit('jammed', { until: o.jamUntil }, o.id);
    for (const hb of this.hiderBots.values()) if (hb.h === o) this.suspect(hb, o, now); // (a bot jammed: anyone near it is suspect)
  },

  /** A bot that's been jammed or marked: everyone close enough to have done it is that much more suspect. */
  suspect(hb, o) {
    hb.sus = hb.sus || new Map();
    for (const x of this.aliveHiders()) if (x !== o && this.inView(o, x, this.E.TURN.mark.far)) hb.sus.set(x.id, (hb.sus.get(x.id) || 0) + 1);
  },

  /** Every tick (not while a vote's on: voteTick): the turncoat's delayed tricks, and the bots (the turncoat's, and calling votes). */
  updateTurncoat(now) {
    const T = this.E.TURN; const tc = this.tc;
    if (!tc) return;
    // (the delayed tricks: so it isn't obvious who)
    for (const q of tc.pending.filter((x) => now >= x.at)) {
      if (q.kind === 'cut') {
        const b = this.breakers.get(q.id);
        if (b && b.done && !this.exitOpen && !tc.caught) {
          b.done = false; b.broken = true; b.hacked = false; b.progress = 0; tc.cuts++;
          const done = [...this.breakers.values()].filter((x) => x.done).length;
          this.repower();
          this.emit('breaker', { id: b.id, p: 0, done: false, broken: true, count: done });
          this.announce(`🎭 A breaker lost its power (${this.M.areaName(this.map, b.x, b.z)}). Someone did that. ${done}/${this.breakersNeed} on.`);
          this.addFeed('🎭', `A breaker was cut (${done}/${this.breakersNeed})`);
          for (const hb of this.hiderBots.values()) hb.known.add(b.id);
          this.dirty = true;
        }
      } else if (q.kind === 'mark') {
        const o = this.hiders.get(q.id);
        if (o && o.status === 'alive' && !tc.caught) { this.reveal(o.id, T.mark.ms); tc.marks++; if (!o.bot) this.emit('marked', { until: now + T.mark.ms }, o.id); for (const hb of this.hiderBots.values()) if (hb.h === o) this.suspect(hb, o, now); }
      }
    }
    const was = tc.pending.length;
    tc.pending = tc.pending.filter((x) => now < x.at);
    if (was !== tc.pending.length) { const h = this.hiders.get(tc.id); if (h && !h.bot) this.emit('turncoat', this.tcSnap(), h.id); }
    // the bots
    const dt = Math.min(0.5, Math.max(0, (now - (this.tvBotAt || now)) / 1000)); this.tvBotAt = now;
    for (const hb of this.hiderBots.values()) {
      const h = hb.h;
      if (!h || h.status !== 'alive') continue;
      if (this.isTurncoat(h) && !tc.caught) this.tcBot(hb, h, now);
      if (this.phase !== 'hunt' || tc.caught || this.tv || this.voteWhy(h, now)) continue;
      // (a bot calls a vote when it's sure of someone; and now and then anyway, the turncoat's bot too, so calling one
      // proves nothing: about once in three minutes each)
      let top = 0; for (const n of (hb.sus || new Map()).values()) top = Math.max(top, n);
      if (top >= 2 || Math.random() < dt / 180) { this.voteCall(h, now); return; }
    }
  },

  /**
   * The turncoat as a bot: it plays along (it never switches a breaker on: the bot code skips that), and when its
   * tricks are ready, cuts a breaker it's next to, marks someone he's far from, or jams someone he's close to.
   */
  tcBot(hb, h, now) {
    const tc = this.tc; const T = this.E.TURN;
    if (now >= tc.cutAt && !this.exitOpen) {
      const b = [...this.breakers.values()].filter((x) => x.done).sort((a, c) => Math.hypot(a.x - h.p[0], a.z - h.p[2]) - Math.hypot(c.x - h.p[0], c.z - h.p[2]))[0];
      if (b && Math.hypot(b.x - h.p[0], b.z - h.p[2]) < T.cut.reach - 0.3) this.turnAction(h, { what: 'cut' }, now);
      else if (b && hb.mode === 'explore' && (!hb.goal || hb.goal.why !== 'cut')) { const f = [-Math.sin(b.yaw), 0, -Math.cos(b.yaw)]; hb.setGoal(b.x + f[0], b.z + f[2], 'cut'); }
    }
    const others = this.aliveHiders().filter((o) => o !== h && this.inView(h, o, T.jam.far));
    if (now >= tc.jamAt) { const o = others.find((x) => this.nearestV(x.p[0], x.p[2]).d < 9); if (o) this.turnAction(h, { what: 'jam', id: o.id }, now); }
    if (now >= tc.markAt && Math.random() < 0.02) { const o = others.find((x) => this.nearestV(x.p[0], x.p[2]).d > 15); if (o) this.turnAction(h, { what: 'mark', id: o.id }, now); }
  },

  // ------------------------------------------------------------------ the vote
  /** Why this hider can't call a vote right now (or null: they can). */
  voteWhy(h, now) {
    const V = this.E.TURN.vote;
    if (!this.tc || this.tc.caught) return '🗳️ The turncoat\'s been voted out: there\'s nobody left to vote for.';
    if (this.phase !== 'hunt') return '🗳️ Not till the hunt starts.';
    if (h.status !== 'alive') return '🗳️ Only hiders still in it can call a vote.';
    if (this.aliveHiders().length < V.min) return '🗳️ Too few of you left: with two, a vote is always one against one.';
    if ((this.tvCalls.get(h.id) || 0) >= V.per) return `🗳️ You've called your ${V.per} votes this round.`;
    if (now < this.tvNext) return `🗳️ The next vote can be called in ${Math.ceil((this.tvNext - now) / 1000)} s.`;
    return null;
  },

  /** 'vote': { call: 1 } to call one, { pick: id | 'skip' } in one. */
  voteAction(h, p, now) {
    if (this.eventId !== 'turncoat' || !this.tc) return;
    if (p && p.call) this.voteCall(h, now);
    else if (p && p.pick != null) this.votePick(h, String(p.pick), now);
  },

  voteCall(h, now) {
    const V = this.E.TURN.vote;
    if (this.tv) return;
    const why = this.voteWhy(h, now);
    if (why) { if (!h.bot) this.emit('nope', { text: why }, h.id); return; }
    const alive = this.aliveHiders();
    const ids = new Set(alive.map((x) => x.id));
    this.tvCalls.set(h.id, (this.tvCalls.get(h.id) || 0) + 1);
    this.tv = { n: ++this.tvSeq, by: h.id, at: now, until: now + V.ms, voters: new Set(ids), sus: [...this.hiders.keys()].filter((id) => ids.has(id)), picks: new Map(), botAt: new Map(), result: null, marks: null };
    for (const x of alive) if (x.bot) this.tv.botAt.set(x.id, now + V.botMin + Math.random() * (V.botMax - V.botMin)); // (the same for every bot, the turncoat's too)
    // (nothing's held or burning through it: let go of breakers, revives and flamethrowers)
    for (const x of this.hiders.values()) { this.stopHold(x); this.stopRevive(x); if (x.flame && x.flame.on) this.flameOff(x, now, 'vote'); }
    this.tv.marks = this.clockMarks(now); // (every time the round keeps, as it is now: moved on by the pause at the end)
    this.emit('vote', this.voteSnap());
    this.announce(`🗳️ ${this.nameOf(h.id)} called a vote. The hunt is paused while you pick who you think the turncoat is, or skip. More than half of you on one name and they're out.`);
    this.addFeed('🗳️', `${this.nameOf(h.id)} called a vote`);
    this.dirty = true;
  },

  votePick(h, choice, now) {
    const tv = this.tv;
    if (!tv || tv.result || !h) return;
    const nope = (text) => { if (!h.bot) this.emit('nope', { text }, h.id); };
    if (!tv.voters.has(h.id) || h.status !== 'alive') return nope('🗳️ You\'re not voting in this one.');
    if (tv.picks.has(h.id)) return nope('🗳️ You\'ve voted already.');
    if (choice !== 'skip' && (!tv.sus.includes(choice) || choice === h.id)) return nope('🗳️ Pick one of the others, or skip.');
    tv.picks.set(h.id, choice);
    if (!h.bot) this.emit('voted', { n: tv.n, pick: choice }, h.id);
    this.emit('vote', this.voteSnap());
    if (this.voteAllIn()) this.voteClose(now);
  },

  /** Has everyone still voting (still in it, and here) voted? */
  voteAllIn() {
    const tv = this.tv;
    return [...tv.voters].every((id) => { const x = this.hiders.get(id); return tv.picks.has(id) || !x || !(x.connected || x.bot); });
  },

  /** What everyone's browser is told about the vote (the same for everyone: who called it, who could be picked, who's voted; never for whom till the result). */
  voteSnap() {
    const tv = this.tv;
    if (!tv) return null;
    return { n: tv.n, by: tv.by, at: tv.at, until: tv.until, sus: tv.sus.slice(), voters: tv.voters.size, done: [...tv.picks.keys()].filter((id) => tv.voters.has(id)), ...(tv.result ? { res: tv.result } : {}) };
  },

  /** While a vote's on, every tick instead of the round: the bots pick, leavers drop out, and it's decided (or, once it's shown, the round goes on). */
  voteTick(now) {
    const tv = this.tv;
    if (tv.result) { if (now >= tv.result.until) this.voteResume(now); return; }
    const sig = `${tv.voters.size}:${tv.sus.length}`;
    for (const id of [...tv.voters]) { const x = this.hiders.get(id); if (!x || x.status !== 'alive') { tv.voters.delete(id); tv.picks.delete(id); } }
    tv.sus = tv.sus.filter((id) => { const x = this.hiders.get(id); return x && x.status === 'alive'; });
    if (sig !== `${tv.voters.size}:${tv.sus.length}`) this.emit('vote', this.voteSnap());
    for (const [id, at] of tv.botAt) {
      if (now < at || tv.picks.has(id) || !tv.voters.has(id)) continue;
      this.votePick(this.hiders.get(id), this.botVote(id), now);
      if (this.tv !== tv || tv.result) return;
    }
    if (now >= tv.until || this.voteAllIn() || !tv.voters.size) this.voteClose(now);
  },

  /** A bot's pick: its top suspect; with nothing to go on, half the time whoever's ahead, else skip. The turncoat's bot follows the crowd. */
  botVote(id) {
    const tv = this.tv; const h = this.hiders.get(id);
    const others = tv.sus.filter((x) => x !== id);
    const c = {}; for (const [v, p] of tv.picks) if (p !== 'skip' && p !== id && v !== id) c[p] = (c[p] || 0) + 1;
    const lead = Object.keys(c).filter((x) => others.includes(x)).sort((a, b) => c[b] - c[a])[0];
    if (this.isTurncoat(h)) return lead || (Math.random() < 0.4 && others.length ? pick(others) : 'skip');
    const hb = this.hiderBots.get(id); const sus = (hb && hb.sus) || new Map();
    let top = null; let ts = 0;
    for (const x of others) { const n = sus.get(x) || 0; if (n > ts) { top = x; ts = n; } }
    if (top) return top;
    return lead && Math.random() < 0.5 ? lead : 'skip';
  },

  /** Time's up, or everyone's voted: count it. More than half of the voters on one name and they're out. */
  voteClose(now) {
    const tv = this.tv; const V = this.E.TURN.vote;
    const counts = Object.fromEntries(tv.sus.map((id) => [id, 0]));
    let skip = 0;
    for (const id of tv.voters) { const c = tv.picks.get(id); if (c && c !== 'skip' && c in counts) counts[c]++; else skip++; } // (not voting counts as a skip)
    const need = Math.floor(tv.voters.size / 2) + 1;
    const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const out = top && counts[top] >= need ? top : null;
    const o = out && this.hiders.get(out);
    const right = Boolean(o && this.isTurncoat(o));
    tv.result = { out, tc: right ? 1 : 0, counts, skip, need, voters: tv.voters.size, until: now + V.reveal, ...(o ? { at: [Math.round(o.p[0] * 100) / 100, Math.round(o.p[2] * 100) / 100] } : {}) }; // (at: where they were, for the moment everyone sees them go: turncoatfx.js)
    if (right) {
      const tc = this.tc;
      tc.caught = true; tc.pending = [];
      tc.votedBy = [...tv.picks].filter(([, p]) => p === out).map(([id]) => id);
    }
    if (o) this.voteKill(o); // (whoever it is: dead, out of the round, 2026-12-10)
    this.emit('voteEnd', this.voteSnap());
    const name = out ? this.nameOf(out) : '';
    const of = out ? `${counts[out]} of ${tv.voters.size}` : '';
    this.announce(!out ? `🗳️ Nobody was voted out (it needed ${need} of ${tv.voters.size} on one name). The hunt goes on.`
      : right ? `🗳️ ${name} was voted out (${of}), and they WERE the turncoat! They're dead, out of the round, and their tricks are done.`
        : `🗳️ ${name} was voted out (${of}), but they weren't the turncoat. They're dead all the same, out of the round, and he sees all of you for ${V.wrong / 1000} s.`);
    this.addFeed('🗳️', !out ? 'Nobody was voted out' : right ? `${name} was voted out: the turncoat` : `${name} was voted out: not the turncoat`);
    this.dirty = true;
  },

  /**
   * Voted out (the turncoat or not): dead, out of the round. Status 'gone' with votedOut: watching, never brought back
   * (no brain to carry, never one of him or a zombie: The Turncoat has one Verity and nobody turns), and rejoining
   * doesn't bring them back (index.js onPlayerRejoin). What they were doing stops; what they carried drops.
   */
  voteKill(o) {
    this.stopHold(o, false); this.stopRevive(o); this.dropCarried(o);
    if (this.dropPart) this.dropPart(o);
    if (o.flame && o.flame.on && this.flameOff) this.flameOff(o, Date.now(), 'vote');
    o.status = 'gone'; o.votedOut = true; o.leftAs = 'out'; o.crawl = null; o.knock = null;
    for (const v of this.vs) if (v.victim === o.id) { v.state = 'hunt'; v.victim = null; }
    for (const v of this.vs) if (v.disguise && v.disguise.as === o.id) this.undisguise(v, Date.now(), 'quiet');
    this.hiderBots.delete(o.id);
    this.dirty = true;
  },

  /** The result's been shown: the round goes on, as if it had stopped (every time it keeps moved on by the pause). */
  voteResume(now) {
    const tv = this.tv; const V = this.E.TURN.vote;
    this.tv = null;
    this.clockShift(tv.marks, now - tv.at);
    this.tvNext = now + V.cd;
    for (const h of this.hiders.values()) {
      h.moveAt = now;
      if (h.status === 'alive') { h.tpSeq++; h.invulnUntil = Math.max(h.invulnUntil || 0, now + V.safe); }
    }
    for (const v of this.vs) { v.moveAt = now; v.tpSeq++; if (v.id && !v.bot) this.emit('cds', { cds: v.cds, vi: v.i }, v.id); }
    const r = tv.result;
    if (r.out) { const o = this.hiders.get(r.out); if (o) o.outAt = now; if (r.tc) this.tc.outAt = now; } // (on the hunt's clock, which the pause moved on: when the vote was called)
    if (r.out && !r.tc) for (const h of this.aliveHiders()) this.reveal(h.id, V.wrong); // (a wrong one: he sees every one of them, the turncoat too)
    const t = this.hiders.get(this.tc.id);
    if (t && !t.bot) this.emit('turncoat', this.tcSnap(), t.id);
    if (r.tc) this.tcTellHim(); // (his marker goes)
    this.emit('voteOver', { n: tv.n, next: this.tvNext });
    this.dirty = true;
    this.sync();
    this.checkEnd();
  },

  /**
   * Every time the round keeps (a number within a few hours of now: when things happen, happened, or are ready),
   * where it is: [object, key, value]. The round's own state, the bots' included; not the room, the map or the
   * catalogs. Anything written while the round's stopped isn't in it, so clockShift leaves that alone.
   */
  clockMarks(now) {
    const lo = now - 6 * 3600e3; const hi = now + 6 * 3600e3;
    const skip = new Set(['room', 'map', 'M', 'E', 'LV', 'VT', 'GR', 'settings', 'preview', 'ctx', 'plan', 'levelInfo', 'event', 'floor', 'tv']);
    const seen = new WeakSet(); const out = [];
    const isT = (x) => typeof x === 'number' && x > lo && x < hi;
    const walk = (o, depth) => {
      if (!o || typeof o !== 'object' || seen.has(o) || depth > 9 || ArrayBuffer.isView(o) || Object.isFrozen(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { o.forEach((x, i) => (isT(x) ? out.push([o, i, x]) : walk(x, depth + 1))); return; }
      if (o instanceof Map) { for (const [k, x] of o) { if (isT(x)) out.push([o, k, x, 1]); else walk(x, depth + 1); } return; }
      if (o instanceof Set) { for (const x of o) walk(x, depth + 1); return; }
      const proto = Object.getPrototypeOf(o);
      if (o !== this && o.g !== this && proto !== Object.prototype && !(proto === null && o[Symbol.toStringTag] !== 'Module')) return; // (plain data, and the bots: nothing else's, no modules)
      for (const k of Object.keys(o)) {
        if ((o === this && skip.has(k)) || (k === 'g' && o.g === this)) continue;
        const x = o[k];
        if (isT(x)) out.push([o, k, x]); else walk(x, depth + 1);
      }
    };
    walk(this, 0);
    return out;
  },

  /** Move every time clockMarks found on by ms (only where it's still what it was). */
  clockShift(marks, ms) {
    if (!marks || !(ms > 0)) return;
    for (const [o, k, x, map] of marks) {
      try {
        if (map) { if (o.get(k) === x) o.set(k, x + ms); } else if (o[k] === x) o[k] = x + ms;
      } catch { /* (read-only: not the round's) */ }
    }
  },

  // ------------------------------------------------------------------ the Event's hooks
  /** The Event's part of anyone's state: the turncoat's own (theirs only), and the vote (the same for everyone, but how many calls they've left). */
  tcState(viewerId) {
    const V = this.E.TURN.vote;
    const vote = { open: this.voteSnap(), next: this.tvNext || 0, left: Math.max(0, V.per - ((this.tvCalls && this.tvCalls.get(viewerId)) || 0)), over: this.tc && this.tc.caught ? 1 : 0 };
    return { ...(this.tc && viewerId === this.tc.id ? { tc: this.tcSnap() } : {}), ...(this.tc && viewerId && this.verityOf(viewerId) ? { tcHim: this.tcHimSnap() } : {}), vote }; // (tcHim: him only, whoever plays him now)
  },

  /** How the round ended: the turncoat counts for neither side's tally; they win with him, unless they were voted out. */
  tcEnd(info) {
    this.tv = null;
    const { reason, out, lived, lives, eatenRows, turned, n } = info;
    const tc = this.tc; const tcId = tc.id; const name = this.nameOf(tcId); const not = (h) => h.id !== tcId;
    const wrong = [...this.hiders.values()].filter((h) => h.votedOut && not(h)); // (voted out, and not the turncoat: dead, and they count for his side)
    const safe = out.filter(not).length + (lives ? lived.filter(not).length : 0);
    const kept = eatenRows.filter(not).length + turned.filter(not).length + wrong.length;
    const won = reason !== 'nuke' && kept > 0 && kept > safe;
    const voted = tc.caught ? ` (voted out at ${clock((tc.outAt || 0) - this.huntAt)})` : '';
    const wrongIds = new Set(wrong.map((h) => h.id));
    const tag = (rows) => rows.map((r) => (r.playerId === tcId ? { ...r, detail: tc.caught ? `🎭 The turncoat · 🗳️ Voted out at ${clock((tc.outAt || 0) - this.huntAt)}` : `🎭 The turncoat · ${r.detail}` }
      : wrongIds.has(r.playerId) ? { ...r, detail: r.detail.replace(/^👋 Left/, `🗳️ Voted out at ${clock((this.hiders.get(r.playerId).outAt || 0) - this.huntAt)} (not the turncoat)`) } : r));
    const winners = won ? (tc.caught ? [] : [tcId]) : [...out.filter(not).map((h) => h.id), ...(lives ? lived.filter(not).map((h) => h.id) : [])];
    const order = (vRow, hiderRows, vw) => {
      const rows = tag(hiderRows); const t = rows.filter((r) => r.playerId === tcId); const rest = rows.filter((r) => r.playerId !== tcId);
      if (vw) return tc.caught ? [...vRow, ...rest, ...t] : [...vRow, ...t, ...rest];
      const w = new Set(winners); // (they won: the ones who made it, then him, then the rest: eaten, voted out; the turncoat last)
      return [...rest.filter((r) => w.has(r.playerId)), ...vRow, ...rest.filter((r) => !w.has(r.playerId)), ...t];
    };
    const also = wrong.length ? ` · ${wrong.length} voted out wrongly` : '';
    const title = won ? (tc.caught ? `🎭 He won anyway: ${name} was the turncoat${voted}${also}` : `🎭 He won, with help: ${name} was the turncoat${also}`)
      : `🎭 ${safe} of ${n - 1} made it: ${name} was the turncoat${voted}${also}`;
    return { verityWins: won, winners, order, title };
  },

  /**
   * The money: the turncoat is paid as his side ($15, +$100 if he won and they weren't voted out); voted out, every
   * other hider gets +payAll, and each who voted for them +pay more (once: there's one turncoat). Nothing for calling
   * a vote or voting wrong.
   */
  tcPay(playerMoney, verityWins) {
    const tc = this.tc; const V = this.E.TURN.vote;
    if (playerMoney[tc.id] != null) playerMoney[tc.id] = 15 + (verityWins && !tc.caught ? 100 : 0);
    if (!tc.caught) return;
    for (const h of this.hiders.values()) {
      if (h.id === tc.id || playerMoney[h.id] == null || h.status === 'verity' || h.votedOut) continue; // (votedOut: dead before it was them: no team bonus)
      playerMoney[h.id] += V.payAll + (tc.votedBy.includes(h.id) ? V.pay : 0);
    }
  },
};

module.exports = { TurncoatMixin };
