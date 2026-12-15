// Run from Verity — Warzone, in the browser (mixed into the game class: `this` is the game). The server runs it
// (server/games/runfromverity/warzone.js; the numbers: engine/events.js WAR). Here:
//
//   The scoreboard under the clock: each side's respawns left (yours first), always up in a Warzone round.
//   Going down: a card with the countdown till you're back (or "out of respawns" once your side has none), while you
//   watch the others; back: where you are now, and the protection you have till you attack (a little pill).
//   One of him: put down, the vents as usual and back in 15 s; out of respawns, a card that says so.
//   The rules card as the round starts (once, for 14 s or till ✕), short: the full rules are in Help.
//   The kill feed is the usual feed (the server's addFeed); the nuke's line is here (warNukeFx, from vaultfx.js).

import { WAR } from './engine/events.js';

const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));

export const WarzoneFxMixin = {
  /** The round's state (a full one, or anyone joining late): the respawns left, and when you're back. */
  warApply(s) {
    if ((s.event || this.eventId) !== 'warzone' || !s.war) { if (s.event && s.event !== 'warzone') this.war = null; return; }
    this.war = { ...(this.war || {}), ...s.war };
    if (s.war.back != null) { this.warBackAt = s.war.back; this.warOutMe = Boolean(s.war.gone); }
  },

  /** Each side's respawns as the round started (the server's: E.warPool). */
  warMax() { return (this.war && this.war.max) || 0; },

  /** A message, as Fun mode says it in Fun mode. */
  warMsg(text, ms, cls) { this.message(this.ft ? this.ft(text) : text, ms, cls); },

  /** Its events (true: handled). */
  onWarFx(type, p) {
    if (this.eventId !== 'warzone') return false;
    const me = this.ctx.me;
    const lives = (l) => { if (l) this.war = { ...(this.war || {}), lives: l }; };
    switch (type) {
      case 'warDead': {
        lives(p.lives);
        if (p.id === me) {
          this.warBackAt = p.back; this.warOutMe = Boolean(p.out); this.warDownAt = this.time;
          this.status = 'dead'; this.dying = null; this.ads = false;
          this.red = Math.max(this.red, 0.7); this.shake = Math.max(this.shake, p.how === 'nuked' ? 1.2 : 0.6); this.glitch = Math.max(this.glitch, 0.4);
          if (this.audio) this.audio.yell(null, true);
          if (this.releaseBreaker) this.releaseBreaker();
          if (this.taskOpen) this.closeTask(false, 'server');
        } else if (this.role === 'verity' && this.isMine(this.hOf(p.vi))) this.warMsg(`⚔️ You took down ${this.nameOf(p.id)}${p.out ? ' (out: no respawns left)' : ''}.`, 1800, 'good');
        else if (this.role === 'hider' && this.status === 'alive') this.warMsg(`⚔️ ${this.nameOf(p.id)} is down${p.out ? ' for good' : ''}.`, 1600, 'bad');
        return true;
      }
      case 'warBack':
        lives(p.lives);
        if (p.id === me) {
          this.warBackAt = 0; this.warOutMe = false; this.warProtUntil = p.until;
          this.dying = null; this.black = 0; this.red = 0; this.knock = null;
          this.el.dead.classList.remove('open');
          this.warMsg(`⚔️ You're back. Protected for ${WAR.protect / 1000} s (attacking ends it).`, 2400, 'good');
          if (this.audio) this.audio.beep(true);
        }
        return true;
      case 'warDown': {
        lives(p.lives);
        const H = this.hOf(p.vi);
        if (H && H.v) H.v.back = p.back;
        if (p.out && this.war) { const o = (this.war.out || []).slice(); o[p.vi] = 1; this.war = { ...this.war, out: o }; }
        if (p.out) {
          if (this.isMine(H)) this.warMsg('⚔️ Your side has no respawns left: you\'re out. Watch the rest of it.', 4000, 'bad');
          else this.warMsg(`⚔️ ${this.vs.length > 1 ? this.vLabel(H) : 'He'}'s out for good: no respawns left.`, 3000, this.role === 'verity' ? 'bad' : 'good');
        }
        return true;
      }
      default: return false;
    }
  },

  /** The nuke went off in Warzone (vaultfx.js onNukeBoom): respawns off his side, and the round goes on. */
  warNukeFx(p) {
    const W = p.war || {};
    if (W.lives) this.war = { ...(this.war || {}), lives: W.lives, nuked: W.took };
    const took = W.took || 0; const left = W.lives ? W.lives.v : 0;
    if (this.role === 'verity') { this.red = 1; this.warMsg(`☢️ The nuke! Your side lost ${took} respawns (${left} left).`, 4500, 'bad'); } else this.warMsg(`☢️ The nuke took ${took} respawns off his side (${left} left)!`, 4500, 'good');
  },

  /** The goal line's extra (eventfx.js goalExtra): the respawns left, yours first. */
  warGoal() {
    return ''; // (the scoreboard under it has the respawns left: warHud)
  },

  /** (The respawns left as words: yours first.) */
  warLeftText() {
    const L = this.war && this.war.lives;
    if (!L) return '';
    const mine = this.role === 'verity' ? L.v : L.h; const theirs = this.role === 'verity' ? L.h : L.v;
    return ` · respawns: yours ${mine}, theirs ${theirs}`;
  },

  // ---------------------------------------------------------------- every frame
  warHud() {
    if (this.eventId !== 'warzone' || !this.built || !this.war) { if (this.warEl) { this.warEl.style.display = 'none'; this.warEl.board.style.display = 'none'; } return; }
    if (!this.warEl) this.warBuild();
    const E = this.warEl; const now = this.ctx.serverNow();
    E.style.display = ''; E.board.style.display = '';
    const L = this.war.lives || { h: this.warMax(), v: this.warMax() };
    const low = Math.max(2, Math.round(this.warMax() / 5)); // (the red: the last fifth of the pool)
    const him = this.role === 'verity';
    // the scoreboard: yours on the left
    const side = (who, n) => `${who} ${n}`;
    this.setText(E.mine, side(him ? (this.fun ? '🎈 Your team' : '👁️ Your side') : (this.fun ? '🎈 Your team' : '🫣 Your side'), him ? L.v : L.h));
    this.setText(E.theirs, side(him ? (this.fun ? 'Theirs' : 'Theirs 🫣') : (this.fun ? 'His team' : 'His 👁️'), him ? L.h : L.v));
    E.mine.classList.toggle('low', (him ? L.v : L.h) <= low);
    E.theirs.classList.toggle('low', (him ? L.h : L.v) <= low);
    // down: the countdown (or out)
    const meDead = this.role === 'hider' && this.status === 'dead';
    const V = him && this.myI != null && this.vs[this.myI] && this.vs[this.myI].v;
    const vOut = him && V && V.st === 'gone' && (V.back || 0) - now > 1e8;
    E.dead.style.display = meDead || vOut ? '' : 'none';
    if (meDead || vOut) {
      const out = vOut || this.warOutMe;
      const left = secs((this.warBackAt || 0) - now);
      this.setText(E.deadT, this.fun ? (out ? '🎈 OUT OF TURNS' : '🎈 TAGGED!') : out ? '⚔️ OUT OF RESPAWNS' : '⚔️ TAKEN DOWN');
      this.setText(E.deadN, out ? '' : String(left));
      this.setText(E.deadS, out ? `Your side has none left. Watch the rest of it${him ? '' : ` (${this.tapWord()} to switch)`}.` : `Back in ${left} s, somewhere away from ${this.fun ? 'the other team' : 'the enemy'}. Your side has ${him ? L.v : L.h} respawn${(him ? L.v : L.h) === 1 ? '' : 's'} left.`);
    }
    // protected (just back)
    const prot = this.role === 'hider' && this.status === 'alive' && now < (this.warProtUntil || 0);
    E.prot.style.display = prot ? '' : 'none';
    if (prot) this.setText(E.prot, `🛡️ Protected ${secs(this.warProtUntil - now)} s · attacking ends it`);
    this.warCard(now);
  },

  warBuild() {
    const h = this.h;
    const mine = h('span.rv-war-side.mine'); const theirs = h('span.rv-war-side.theirs');
    const deadT = h('div.rv-war-dead-t'); const deadN = h('div.rv-war-dead-n'); const deadS = h('div.rv-war-dead-s');
    const dead = h('div.rv-war-dead', deadT, deadN, deadS);
    const prot = h('div.rv-war-prot');
    const board = h('div.rv-war-board', mine, h('span.rv-war-vs', '⚔️'), theirs);
    this.warEl = h('div.rv-war', prot, dead);
    Object.assign(this.warEl, { board, mine, theirs, dead, deadT, deadN, deadS, prot });
    this.el.top.append(board); // (under the clock and the goal line, in their flow)
    if (this.el.boss) this.el.boss.style.top = '154px'; // (his health bar: under the scoreboard)
    this.wrap.append(this.warEl);
  },

  /** pressing a shot ends your protection here too (the server's the one that counts). */
  warAttacked() { if (this.eventId === 'warzone') this.warProtUntil = 0; },

  /** Help → This round (hud.js): the whole of the rules, with the numbers. */
  warHelp(role) {
    const h = this.h; const P = WAR.pay; const use = this.keyHint('hider', 'use');
    const lines = [
      `⚔️ Each side shares ${this.warMax()} respawns (more players, more respawns; set as the round started). Going down costs your side one, and you're back ${WAR.respawn / 1000} s later somewhere away from the enemy, protected for ${WAR.protect / 1000} s (attacking ends it). Once your side has none left, nobody on it comes back: the other side wins by taking down whoever's still standing.`,
      '🫣 One touch from him and you\'re down: no pinning, no brains to carry back. You come back with the carbine; a better gun you found stays where you fell.',
      `📦 About ${WAR.crates} ammo crates are always out there (${WAR.box} carbine rounds' worth each, for whatever gun you hold): take one and another drops from the ceiling somewhere else ${WAR.again / 1000} s later. Better guns lie around too, and come back ${WAR.gunAgain / 1000} s after one's taken.`,
      `⚡ It starts pitch dark. Each of the ${WAR.breakers} breakers lights up its own part of the level for good: he can't switch them off. There's no exit.`,
      `☢️ The nuke vault: switch on its switches (no more than ${WAR.switches}), hold ${use} on its door, then up to ${WAR.need} of you (half your side) hold the button. The blast takes ${WAR.nuke} respawns off his side (all of them, if that's all they have left), knocks every one of him down (back if they still have respawns; out if not, and then you win), and takes down anyone near him. Once a round.`,
      `👁️ Him: put down, he drops out of a vent ${WAR.vRespawn / 1000} s later (his side one respawn fewer), protected for ${WAR.protect / 1000} s till he grabs or uses a trick.`,
      `⏱️ ${WAR.ms / 60000} minutes. Then the side with more respawns left wins; the same number is a draw.`,
      `💵 Everyone: $${P.base}, +$${P.kill} a takedown (up to ${P.kills}), +$${P.win} for winning, +$${P.nuke} for pressing the nuke's button.`,
    ];
    return h('div.rv-rules', ...lines.map((l) => h('div', this.ft ? this.ft(l) : l)));
  },

  /** The rules card: as the round starts, for 14 s or till ✕. Short: the whole of it is in Help. */
  warCard(now) {
    if (this.warCardDone || !this.active || !this.state) return;
    if (!this.warCardAt) { this.warCardAt = now; return; }
    if (now - this.warCardAt < 600) return;
    this.warCardDone = true;
    const h = this.h; const him = this.role === 'verity';
    if (this.role !== 'hider' && !him) return;
    const title = '⚔️ Warzone';
    const goal = him ? 'Team against team. Take down their side.' : 'Team against team. Take down his side.';
    const lines = [
      `Each side shares ${this.warMax()} respawns. Anyone who goes down is back ${WAR.respawn / 1000} s later (him: ${WAR.vRespawn / 1000} s), away from the enemy, protected for ${WAR.protect / 1000} s.`,
      him ? 'One touch and they\'re down. When they put you down, you drop out of a vent.' : 'One touch from him and you\'re down. You start with a carbine: better guns lie around, and ammo crates keep dropping in.',
      'When a side has no respawns left, take down whoever\'s still standing to win.',
      him ? `Guard the nuke vault: if they set it off, your side loses ${WAR.nuke} respawns.` : `It's dark: each breaker lights up its part of the level. The nuke vault takes ${WAR.nuke} respawns off his side.`,
      `No exit. After ${WAR.ms / 60000} minutes, the side with more respawns left wins.`,
    ];
    const close = () => { if (this.warCardEl) { this.warCardEl.remove(); this.warCardEl = null; } };
    this.warCardEl = h('div.rv-tccard.rv-warcard',
      h('div.rv-tccard-head', h('span', this.ft(title)), h('button.rv-tccard-x', { type: 'button', title: 'Got it', onclick: (e) => { e.stopPropagation(); close(); } }, '✕')),
      h('div.rv-tccard-goal', this.ft(goal)), ...lines.map((l) => h('div.rv-tccard-line', this.ft(l))));
    this.wrap.append(this.warCardEl);
    setTimeout(close, 14_000);
  },
};
