// Run from Verity — The Turncoat, in the browser (mixed into the game class: `this` is the game). The server runs it
// (server/games/runfromverity/turncoat.js; the numbers: engine/events.js TURN, TC_ABILITIES). Here:
//
//   The role cards when the round starts: the turncoat's own ("You are the Turncoat": the goal, each trick with its key
//   and one line), and everyone else's (there's a turncoat, what they can do, how voting works); him, a short one. Only
//   the turncoat's own browser ever knows (`tc` in its state, the `turncoat` event): nothing here is ever sent anywhere.
//   The turncoat's ability bar (always up while they're in it): each trick's icon, name, key, cooldown, and whether it
//   can be used right now; under the crosshair, who or what it would hit, and the key. Pressing one that can't work says
//   why straight away; one that works is confirmed privately ('tcDid').
//   The vote: everyone hiding has a line saying they can call one (their vote key, or 🗳️) and when; once one's called,
//   the vote screen for everyone still hiding (each name in their colour, skip, the countdown, who's voted; number
//   keys, a click or a tap), a banner for him and anyone watching, then the result. The round's stopped meanwhile:
//   nothing moves (`active` is off: client.js), the clock holds (clockStop: hud.js), the mouse is let go to click.

import * as M from './engine/maze.js';
import { TURN, TC_ABILITIES, tcBreakerNear } from './engine/events.js';

const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));

export const TurncoatFxMixin = {
  /** A message (in Fun mode, as Fun mode says it). */
  tcMsg(text, ms, cls) { this.message(this.ft(text), ms, cls); },

  /** Is this The Turncoat, and am I the turncoat (only ever known here, in my own browser)? */
  tcIsMe() { return this.eventId === 'turncoat' && Boolean(this.tcMe && this.tcMe.you); },

  /** The state (a full one, or anyone joining late): the turncoat's own, and the vote. */
  tcApply(s) {
    if (this.eventId !== 'turncoat' && s.event !== 'turncoat') return;
    if (s.tc) this.tcMe = s.tc;
    this.tcHimSet(this.role === 'verity' ? s.tcHim || null : null); // (him only: who the turncoat is. Anyone else's state never has it)
    if (s.vote) {
      this.tvInfo = { next: s.vote.next, left: s.vote.left, over: s.vote.over };
      if (s.vote.open) this.voteShow(s.vote.open); else if (this.tvOpen) this.voteHide();
    }
  },

  /** Its events (true: handled). Only the turncoat's own browser ever gets 'turncoat' and 'tcDid'. */
  onTurncoatFx(type, p) {
    switch (type) {
      case 'turncoat': this.tcMe = p; if (p.caught) this.tcMsg('🗳️ They voted you out. No more tricks: you\'re watching now.', 3500, 'bad'); return true;
      case 'tcHim': this.tcHimSet(this.role === 'verity' ? p : null); return true; // (him only: the server sends it nowhere else)
      case 'tcDid': {
        const name = p.id ? this.nameOf(p.id) : '';
        const n = p.b ? this.map.breakers.findIndex((b) => b.id === p.b) + 1 : 0;
        const text = p.what === 'cut' ? `✂️ Cut: breaker ${n || ''} loses its power in ${secs(p.at - this.ctx.serverNow())} s. Nobody saw who.`
          : p.what === 'mark' ? `🎯 Marked ${name}: he'll see them for ${TURN.mark.ms / 1000} s, in a moment.` : `🔧 Jammed ${name}'s gun for ${TURN.jam.ms / 1000} s.`;
        this.tcMsg(text, 2600, 'good');
        this.tcFlash = { what: p.what, t: this.time };
        return true;
      }
      case 'vote': this.voteShow(p); return true;
      case 'voted': this.tvMine = { n: p.n, pick: p.pick }; return true;
      case 'voteEnd': this.voteShow(p); return true;
      case 'voteOver': this.tvInfo = { ...(this.tvInfo || {}), next: p.next }; this.voteHide(); return true;
      case 'over': this.tvRelock = false; this.voteHide(); return false; // (the round's over: the results take it from here)
      default: return false;
    }
  },

  // ---------------------------------------------------------------- him: he knows who it is
  /** Him: who the turncoat is ({ id, out }), the first time with a message only he sees. */
  tcHimSet(t) {
    this.tcHim = t && t.id ? t : null;
    if (!this.tcHim || this.tcHim.out || this.tcHimTold === this.tcHim.id) return;
    this.tcHimTold = this.tcHim.id;
    this.tcMsg(`🎭 ${this.nameOf(this.tcHim.id)} is the turncoat: secretly on your side. Only you know. Their name is marked 🎭 when you see them.`, 7000, 'good');
  },

  /** Him: the turncoat's marker, with their name, while he can actually see them (on screen, nothing in between). */
  tcMarker(list) {
    const T = this.tcHim;
    if (this.eventId !== 'turncoat' || this.role !== 'verity' || !T || T.out) return;
    const r = this.remotes.get(T.id);
    if (!r || r.t.s !== 'alive' || r.t.hid || !r.fig.root.visible) return;
    const cam = this.camera; const y = r.cur[1] + 2.0 * this.tinyK();
    const v = this.tmpTc || (this.tmpTc = new this.T.Vector3());
    v.set(r.cur[0], y, r.cur[2]).project(cam);
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return; // (off the screen: no arrow to them)
    const rects = new Map([...this.blocks.values()].map((b) => [b.r * this.map.cols + b.c, M.blockRect(b.c, b.r)]));
    if (!M.los(this.map, [cam.position.x, cam.position.z], [r.cur[0], r.cur[2]], rects)) return; // (behind a wall: not through it)
    list.push({ x: r.cur[0], y, z: r.cur[2], cls: 'tc', text: this.ft(`🎭 ${this.nameOf(T.id)} · the turncoat`) });
  },

  // ---------------------------------------------------------------- the turncoat's keys
  /** One of the turncoat's keys (tcCut, tcMark, tcJam): it says why straight away if it can't work. */
  tcKey(act) {
    if (this.eventId !== 'turncoat') return;
    const what = { tcCut: 'cut', tcMark: 'mark', tcJam: 'jam' }[act];
    if (!this.tcIsMe()) { this.tcMsg('🎭 You\'re not the turncoat: only they can do that.', 1600); return; }
    const t = this.tcCheck(what);
    if (t.why) { this.tcMsg(`🎭 ${t.why}`, 1800, 'bad'); if (this.audio) this.audio.beep(false); return; }
    this.ctx.send('turn', t.id ? { what, id: t.id } : { what });
  },

  /** Can this trick be used right now: { ok, id (who), b (which breaker), why (if not) }. */
  tcCheck(what) {
    const T = this.tcMe; const now = this.ctx.serverNow(); const name = TC_ABILITIES.find((a) => a[0] === what);
    if (!T || T.caught) return { why: 'You were voted out: no more tricks.' };
    if (this.status !== 'alive') return { why: 'Not now.' };
    if (this.state && now < this.state.huntAt) return { why: 'Not till the hunt starts.' };
    if (now < (T[what] || 0)) return { why: `${name[2]} ${name[3]} isn't ready yet: ${secs(T[what] - now)} s.` };
    const me = this.p.pos;
    if (what === 'cut') {
      if (this.exitOpen) return { why: 'The exit\'s open: too late to cut the power.' };
      const pend = new Set(T.cuts || []);
      const b = tcBreakerNear(this.map.breakers, (id) => Boolean((this.breakerState[id] || {}).done) && !pend.has(id), me[0], me[2]);
      if (b) return { ok: true, b };
      const near = tcBreakerNear(this.map.breakers, () => true, me[0], me[2]);
      return { why: !near ? 'No breaker near you: stand right at one that\'s on.' : pend.has(near.id) ? 'You\'ve cut that one already: it goes off in a moment.' : 'That breaker\'s off already: cut one that\'s on.' };
    }
    const far = TURN[what].far;
    const id = this.tcLooking(far + 25);
    if (!id) return { why: `Look straight at one of the others (within ${far} m).` };
    const r = this.remotes.get(id);
    const d = Math.hypot(r.cur[0] - me[0], r.cur[2] - me[2]);
    if (d > far) return { why: `Too far: ${this.nameOf(id)} is ${Math.round(d)} m away (get within ${far} m).`, id, far: true };
    const rects = new Map([...this.blocks.values()].map((b) => [b.r * this.map.cols + b.c, M.blockRect(b.c, b.r)])); // (cell → rect, as the server's blockRects)
    if (!M.los(this.map, [me[0], me[2]], [r.cur[0], r.cur[2]], rects)) return { why: `Something's in the way: you need to see ${this.nameOf(id)} clearly.`, id };
    return { ok: true, id };
  },

  /** The one of them nearest the middle of your view (within far m and a narrow cone), or null. */
  tcLooking(far) {
    const eye = this.viewEye; const d = lookDir(this.viewYaw, this.viewPitch);
    if (!eye) return null;
    let best = null; let ba = 0.16;
    for (const r of this.remotes.values()) {
      if (r.t.s !== 'alive' || !r.fig.root.visible || r.id === this.ctx.me) continue;
      const to = [r.cur[0] - eye[0], r.cur[1] + 1.1 * this.tinyK() - eye[1], r.cur[2] - eye[2]];
      const l = Math.hypot(to[0], to[1], to[2]);
      if (l > far || l < 0.3) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, (to[0] * d[0] + to[1] * d[1] + to[2] * d[2]) / l)));
      if (a < ba) { ba = a; best = r.id; }
    }
    return best;
  },

  // ---------------------------------------------------------------- the vote's keys
  /** The vote key: call one. */
  voteKey() {
    if (this.eventId !== 'turncoat' || this.status !== 'alive') return;
    const why = this.voteWhyHere();
    if (why) { this.tcMsg(why, 2000); return; }
    this.ctx.send('vote', { call: 1 });
  },

  /** Why I can't call a vote now, as far as this browser knows (the server has the last word), or null. */
  voteWhyHere() {
    const I = this.tvInfo || {}; const now = this.ctx.serverNow();
    if (I.over) return '🗳️ The turncoat\'s been voted out: no more votes.';
    if (this.state && now < this.state.huntAt) return '🗳️ Not till the hunt starts.';
    if (I.left === 0) return `🗳️ You've called your ${TURN.vote.per} votes this round.`;
    if (now < (I.next || 0)) return `🗳️ The next vote can be called in ${secs(I.next - now)} s.`;
    if (this.aliveCount() < TURN.vote.min) return '🗳️ Too few of you left: with two, a vote is always one against one.';
    return null;
  },

  /** While the vote screen's up, every key comes here first (true: it's taken). Number keys pick; 0 skips. */
  voteKeyDown(e) {
    const V = this.tvOpen;
    if (!V) return false;
    if (e.code === 'Tab' || e.code === 'Escape') return false;
    e.preventDefault();
    if (e.repeat || !this.voteCanPick()) return true;
    const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (!m) return true;
    const k = Number(m[1]);
    if (k === 0) this.votePick('skip');
    else { const id = this.voteChoices()[k - 1]; if (id) this.votePick(id); }
    return true;
  },

  /** The names on the screen, in order (everyone but me: I can't vote for myself). */
  voteChoices() { return ((this.tvOpen && this.tvOpen.sus) || []).filter((id) => id !== this.ctx.me); },

  voteCanPick() {
    const V = this.tvOpen;
    return Boolean(V && !V.res && this.role === 'hider' && this.status === 'alive' && !(V.done || []).includes(this.ctx.me) && !(this.tvMine && this.tvMine.n === V.n));
  },

  votePick(id) {
    if (!this.voteCanPick()) return;
    this.tvMine = { n: this.tvOpen.n, pick: id };
    this.ctx.send('vote', { pick: id });
    if (this.audio) this.audio.beep(true);
    this.voteDraw();
  },

  // ---------------------------------------------------------------- the vote screen
  /** A vote's on (or its result's in): up comes the screen (or his banner), and everything stops. */
  voteShow(v) {
    if (!v) return;
    const first = !this.tvOpen || this.tvOpen.n !== v.n;
    this.tvOpen = v;
    if (first) {
      this.tvMine = this.tvMine && this.tvMine.n === v.n ? this.tvMine : null;
      this.voteOn = true;
      this.keys.clear(); this.ads = false; this.trigger = false; this.placing = false; this.listOpen = false;
      if (this.flameStopMine) this.flameStopMine('vote');
      if (this.role === 'hider') this.releaseBreaker();
      if (this.taskOpen) this.closeTask(false, 'server');
      if (this.hackOpen) this.closeHack('server');
      if (this.touchRelease) this.touchRelease();
      // (the mouse back, to click a name: number keys work either way)
      this.tvRelock = this.locked && !this.touch;
      if (this.role === 'hider' && this.status === 'alive' && document.pointerLockElement === this.canvas) document.exitPointerLock();
      if (this.audio) this.audio.beep(true);
    }
    if (v.res && !this.tvShown) { this.tvShown = v.n; if (this.audio) this.audio.beep(Boolean(v.res.tc)); this.tcKillFx(v.res); }
    this.voteDraw();
  },

  /**
   * Whoever the vote put out is dead, out of the round (2026-12-10): everyone sees it as the result comes up. Where they
   * stood, a burst of sparks and a puff (or confetti, in Fun mode: they're "popped out"; the same sprites as a bullet's
   * hit, nothing new to compile), and the server's next snapshot has them gone. Them: their own card once it's over.
   */
  tcKillFx(R) {
    if (!R || !R.out) return;
    const r = this.remotes.get(R.out);
    const at = r ? [r.cur[0], r.cur[2]] : R.at;
    this.tvDead = { id: R.out, tc: Boolean(R.tc), me: R.out === this.ctx.me }; this.tvDeadAt = this.time;
    if (!at || !this.scene) return;
    const y = 0.9 * this.tinyK();
    if (this.fun && this.funConfetti) this.funConfetti([at[0], y, at[1]], 50, 2, true);
    else this.addSparks([at[0], y, at[1]], 18, this.sparkMat);
    for (let k = 0; k < 4; k++) {
      const s = new this.T.Sprite(this.dustMat.clone());
      s.position.set(at[0] + (Math.random() - 0.5) * 0.4, y * (0.4 + k * 0.3), at[1] + (Math.random() - 0.5) * 0.4);
      s.scale.setScalar(0.3);
      this.scene.add(s);
      this.fx.push({ m: s, life: 1.2 + k * 0.2, t: 0, kind: 'puff', big: true });
    }
    if (this.audio && this.audio.beep) this.audio.beep(false);
  },

  voteHide() {
    const was = this.tvOpen;
    this.tvOpen = null; this.voteOn = false; this.tvShown = null;
    if (this.tvEl) { this.tvEl.remove(); this.tvEl = null; }
    if (!was) return;
    const dead = this.tvDead; this.tvDead = null;
    if (dead && dead.me && this.role === 'hider') { this.deadScreen(dead.tc ? 'votedTc' : 'voted'); return; } // (voted out: dead, watching now)
    if (this.touch || this.dying || !this.built) return;
    if (this.tvRelock && !this.locked && this.role === 'hider' && this.status === 'alive') {
      this.begin();
      setTimeout(() => { if (!this.destroyed && !this.locked && !this.tvOpen && this.status === 'alive') this.message('Click to carry on.', 2400); }, 350);
    }
  },

  /** Draw the screen (on every change, and each second for the countdown). */
  voteDraw() {
    const V = this.tvOpen;
    if (!V) return;
    const h = this.h; const now = this.ctx.serverNow();
    const voter = this.role === 'hider' && this.status === 'alive' && (V.sus || []).includes(this.ctx.me);
    const left = secs((V.res ? V.res.until : V.until) - now);
    const sig = JSON.stringify([V, left, this.tvMine, voter, this.touchHints()]);
    if (sig === this.tvSig && this.tvEl) return;
    this.tvSig = sig;
    if (!this.tvEl) { this.tvEl = h('div.rv-vote'); this.wrap.append(this.tvEl); }
    const el = this.tvEl;
    el.className = `rv-vote${voter || V.res ? '' : ' small'}`;
    const dot = (id) => h('span.rv-vote-dot', { style: { background: (this.ctx.player(id) || {}).color || '#888' } });
    // him, and anyone watching (not voting): a banner
    if (!voter && !V.res) {
      el.replaceChildren(h('div.rv-vote-ban', this.ft(`🗳️ ${this.role === 'verity' ? 'They\'re voting on who the turncoat is. The hunt is paused' : 'They\'re voting. The round is paused'}: ${left} s · ${(V.done || []).length} of ${V.voters} voted`)));
      return;
    }
    const head = h('div.rv-vote-head', h('span.rv-vote-t', this.ft(V.res ? '🗳️ The vote' : '🗳️ Who\'s the turncoat?')), h('span.rv-vote-time', V.res ? '' : `${left} s`));
    if (V.res) {
      const R = V.res; const name = R.out ? this.nameOf(R.out) : '';
      const me = R.out === this.ctx.me;
      const line = !R.out ? `Nobody was voted out (it needed ${R.need} of ${R.voters} on one name).`
        : R.tc ? `${me ? 'You were' : `${name} was`} voted out, and ${me ? 'you were' : 'they WERE'} the turncoat!`
          : `${me ? 'You were' : `${name} was`} voted out, but ${me ? 'you weren\'t' : 'they weren\'t'} the turncoat. He sees all of you for ${TURN.vote.wrong / 1000} s.`;
      const fate = R.out ? h(`div.rv-vote-dead${this.time - (this.tvDeadAt || -9) < 0.7 ? '.pop' : ''}`, this.fun ? `🎈 ${me ? 'You\'re' : `${name} is`} popped out of the round!` : `💀 ${me ? 'You\'re' : `${name} is`} dead, out of the round.`) : null;
      const rows = Object.entries(R.counts || {}).sort((a, b) => b[1] - a[1]).map(([id, n]) => h(`div.rv-vote-row.res${id === R.out ? (R.tc ? '.right' : '.wrong') : ''}`, dot(id), h('span.rv-vote-name', this.nameOf(id)), h('span.rv-vote-n', `${n}`)));
      rows.push(h('div.rv-vote-row.res', h('span.rv-vote-dot.skip'), h('span.rv-vote-name', 'Skipped / didn\'t vote'), h('span.rv-vote-n', `${R.skip}`)));
      el.replaceChildren(head, h(`div.rv-vote-verdict${R.out ? (R.tc ? '.right' : '.wrong') : ''}`, this.ft(line)), fate, h('div.rv-vote-list', ...rows), h('div.rv-vote-foot', `Back to it in ${left} s`));
      return;
    }
    const picked = this.tvMine && this.tvMine.n === V.n ? this.tvMine.pick : null;
    const can = this.voteCanPick();
    const tap = this.touchHints();
    const btn = (id, i) => h(`button.rv-vote-row${picked === id ? '.mine' : ''}${can ? '' : '.off'}`, { type: 'button', disabled: !can, onclick: (e) => { e.stopPropagation(); this.votePick(id); } },
      tap ? null : h('span.kbd', String(i)), dot(id), h('span.rv-vote-name', this.nameOf(id)), (V.done || []).includes(id) ? h('span.rv-vote-ok', '✓ voted') : null);
    const rows = this.voteChoices().map((id, i) => btn(id, i + 1));
    rows.push(h(`button.rv-vote-row.skip${picked === 'skip' ? '.mine' : ''}${can ? '' : '.off'}`, { type: 'button', disabled: !can, onclick: (e) => { e.stopPropagation(); this.votePick('skip'); } },
      tap ? null : h('span.kbd', '0'), h('span.rv-vote-dot.skip'), h('span.rv-vote-name', 'Skip (nobody)')));
    const sub = picked ? `You voted: ${picked === 'skip' ? 'skip' : this.nameOf(picked)}. Waiting for the others…`
      : `${V.by === this.ctx.me ? 'You' : this.nameOf(V.by)} called it. ${tap ? 'Tap' : 'Press a number or click'} a name, or skip. More than half of you on one name and they're ${this.fun ? 'popped out of the round' : 'dead, out of the round'}, turncoat or not.`;
    el.replaceChildren(head, h('div.rv-vote-sub', sub), h('div.rv-vote-list', ...rows),
      h('div.rv-vote-foot', `${(V.done || []).length} of ${V.voters} voted · the hunt is paused`));
  },

  // ---------------------------------------------------------------- every frame
  tcHud() {
    if (this.eventId !== 'turncoat' || !this.built) { if (this.tcEl) this.tcEl.style.display = 'none'; return; }
    if (this.tvOpen) this.voteDraw();
    this.clockStop = this.tvOpen ? this.tvOpen.at : 0; // (the round's clock holds while they vote: hud.js)
    if (!this.tcEl) this.tcBuild();
    const now = this.ctx.serverNow();
    const E = this.tcEl;
    const hunting = this.state && now >= this.state.huntAt;
    const hider = this.role === 'hider' && this.status === 'alive' && !this.dying;
    const show = (hider || this.role === 'verity') && !this.tvOpen;
    E.style.display = show ? '' : 'none';
    // the role card (once, as the round starts: the same size for everyone)
    this.tcCard(now);
    if (!show) { E.aim.classList.remove('on'); return; }
    // the vote line (every hider)
    const I = this.tvInfo || {};
    if (hider && !I.over) {
      const why = this.voteWhyHere();
      const k = this.keyHint('hider', 'vote');
      const text = !hunting ? `🗳️ ${k}: call a vote (once the hunt starts)` : why ||`🗳️ ${k}: call a vote · ${I.left ?? TURN.vote.per} left`;
      this.setText(E.vote, text);
      E.vote.classList.toggle('ready', hunting && !why);
      E.vote.style.display = '';
    } else E.vote.style.display = 'none';
    // the turncoat's bar
    const me = hider && this.tcIsMe() && !this.tcMe.caught;
    E.bar.style.display = me ? '' : 'none';
    if (!me) { E.aim.classList.remove('on'); return; }
    const aims = [];
    for (const [what, key, icon, name] of TC_ABILITIES) {
      const S = E.slots[what];
      const wait = Math.max(0, (this.tcMe[what] || 0) - now);
      const t = hunting && !wait ? this.tcCheck(what) : null;
      const ok = Boolean(t && t.ok);
      this.setText(S.key, this.keyHint('hider', key));
      this.setText(S.cd, !hunting ? 'soon' : wait ? `${secs(wait)} s` : ok ? 'NOW' : 'ready');
      S.el.classList.toggle('cool', !hunting || wait > 0);
      S.el.classList.toggle('ok', ok);
      S.el.classList.toggle('flash', Boolean(this.tcFlash && this.tcFlash.what === what && this.time - this.tcFlash.t < 0.8));
      S.el.style.setProperty('--cd', `${wait ? Math.min(1, wait / TURN[what].cd) : 0}`);
      if (ok) aims.push(`${this.keyHint('hider', key)}: ${icon} ${name} ${what === 'cut' ? `breaker ${this.map.breakers.findIndex((b) => b.id === t.b.id) + 1}` : this.nameOf(t.id)}`);
      else if (t && t.id && t.why) aims.push(`${icon} ${t.why.split(':')[0]}`); // (looking at someone, but too far or behind something)
    }
    const aim = aims.join(' · ');
    this.setText(E.aim, aim ? `🎭 ${aim}` : '');
    E.aim.classList.toggle('on', Boolean(aim));
  },

  tcBuild() {
    const h = this.h;
    const slots = {};
    const bar = h('div.rv-tcbar', ...TC_ABILITIES.map(([what, , icon, name]) => {
      const S = { key: h('span.rv-tc-key'), cd: h('span.rv-tc-cd') };
      S.el = h(`div.rv-tc-slot.t-${what}`, h('span.rv-tc-i', icon), h('span.rv-tc-name', name), S.key, S.cd);
      slots[what] = S;
      return S.el;
    }));
    const vote = h('div.rv-tcvote');
    const aim = h('div.rv-tcaim');
    this.tcEl = h('div.rv-tc', vote, bar);
    this.tcEl.bar = bar; this.tcEl.vote = vote; this.tcEl.slots = slots; this.tcEl.aim = aim;
    this.wrap.append(this.tcEl, aim);
  },

  /** The role card: as the round starts (shown once you're playing), for 14 s or till ✕ / Enter. */
  tcCard(now) {
    if (this.tcCardDone || !this.active || !this.state) return;
    if (!this.tcCardAt) { this.tcCardAt = now; return; }
    if (now - this.tcCardAt < 600) return; // (a moment after you start playing: the same for everyone, the turncoat's news in by then)
    this.tcCardDone = true;
    const h = this.h; const k = (id) => this.keyHint('hider', id);
    let title; let goal; let lines;
    if (this.role === 'verity') {
      const who = this.tcHim && this.nameOf(this.tcHim.id);
      title = '🎭 The Turncoat'; goal = who ? `${who} is the turncoat: secretly on your side. Only you know.` : 'One of them is secretly on your side.';
      lines = [`Breakers will lose their power, guns will jam, and now and then one of them is shown to you.${who ? ` ${who} is marked 🎭 when you can see them.` : ''}`, `They can stop the hunt to vote. Whoever they vote out is ${this.fun ? 'popped out of' : 'dead, out of'} the round; if it's the wrong one, you see all of them for 10 s.`];
    } else if (this.tcIsMe()) {
      title = '🎭 You are the Turncoat'; goal = `You win if he does. Play along, and don't get voted out (anyone voted out is ${this.fun ? 'popped out of' : 'dead, out of'} the round). He knows it's you; nobody else does.`;
      lines = TC_ABILITIES.map(([, key, icon, name, line]) => h('span', h('span.kbd', k(key)), ` ${icon} ${name}: ${line}`));
      lines.push(h('span', h('span.kbd', k('vote')), ' 🗳️ You vote like everyone else: blend in.'));
    } else if (this.role === 'hider') {
      title = '🎭 There\'s a turncoat among you'; goal = 'One of you secretly works for him. Find them, and get out or survive.';
      lines = ['They can cut a breaker\'s power, mark you so he sees you, or jam your gun for a moment.',
        h('span', h('span.kbd', k('vote')), this.ft(' 🗳️ Call a vote: the hunt pauses, everyone picks a name or skips. More than half on one name and they\'re dead, out of the round, turncoat or not. Be sure.'))];
    } else return;
    const close = () => { if (this.tcCardEl) { this.tcCardEl.remove(); this.tcCardEl = null; } };
    this.tcCardEl = h(`div.rv-tccard${this.tcIsMe() ? '.me' : ''}`,
      h('div.rv-tccard-head', h('span', this.ft(title)), h('button.rv-tccard-x', { type: 'button', title: 'Got it', onclick: (e) => { e.stopPropagation(); close(); } }, '✕')),
      h('div.rv-tccard-goal', this.ft(goal)), ...lines.map((l) => h('div.rv-tccard-line', typeof l === 'string' ? this.ft(l) : l)));
    this.wrap.append(this.tcCardEl);
    setTimeout(close, 14_000);
    this.tcCardClose = close;
  },
};
