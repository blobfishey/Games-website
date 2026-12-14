// Run from Verity — the nuke vault, the nuke, and his swat, in the browser (mixed into the game class: `this` is the
// game). The server runs them (server/games/runfromverity/index.js: vaultSwitchDone, startDoor/updateDoor, openVault,
// updateButton, launchNuke, nukeBoom, swatAround, swat); here they're drawn: the vault's lamps, holding E on its door
// (the wheel spinning, the bolts drawing back) and it swinging open, holding the button with enough of the others,
// the siren and the countdown, the blast (nukefx.js), him burning away; and while he's got someone, one of his other
// limbs swinging at anyone who comes too close, and being knocked flying (and seeing stars) by it.

import * as M from './engine/maze.js';
import { NukeFx } from './nukefx.js';
import { WAR } from './engine/events.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const VaultFxMixin = {
  vaultInit() {
    this.nukeT = null; // the nuke, once it's launched: { by, with, at, boom, kill } (+ { done, dead, x, z, blast } once it's gone off)
    this.arming = false; // holding E on the button
    this.press = { by: [], have: 0, need: 1, p: 0, t: 0 }; // who's holding it (the server says), and how far along
    this.opening = false; // holding E on the vault's door
    this.doorT = null; // whoever's opening it: { by, p, working, t }
    this.callAt = -99; // (the last "more hands needed" message)
    this.swatFx = []; // his limbs swinging: { i, vi (which of him), at: [x, y, z], t, dur }
    this.knock = null; // you, flying back from one: { from, to, at, ms }
    this.nukeGoneAt = -99;
    this.nukeDead = null; // your dead screen, held back a moment so you see it go off: { kind, at }
  },

  /** The blast's effects (built with the level, if it has a vault). */
  buildNukeFx() {
    if (this.map.vault && !this.nukeFx) this.nukeFx = new NukeFx(this);
  },

  /** How far along the button is (the server's last word, carried on while enough of them are holding it). */
  pressP() {
    const P = this.press;
    return P.have >= P.need && P.have > 0 ? clamp(P.p + (this.time - P.t) / 5, 0, 1) : 0;
  },

  /** How far along the vault's door is (the same). */
  doorP() {
    const D = this.doorT;
    return D && D.working ? clamp(D.p + (this.time - D.t) / 10, 0, 1) : 0;
  },

  /** How many of the vault's switches are still off. */
  switchesLeft() {
    const vt = this.map.vault;
    return vt ? vt.switches.filter((b) => !(this.breakerState[b.id] || {}).done).length : 0;
  },

  /** The vault and the nuke as the server has them (joining, or catching up). */
  applyVault(s) {
    const V = s.vault;
    if (V && this.map.vault) {
      for (const [id, b] of Object.entries(V.switches || {})) this.breakerState[id] = { ...(this.breakerState[id] || {}), p: b.p, done: b.done, task: b.task, vault: true };
      if (V.press) this.press.need = V.press;
      if (V.door && !this.doorT) this.doorT = { by: V.door.by, p: V.door.p, working: true, t: this.time };
      if (V.open) this.vaultOpened(false);
      this.vaultLamps();
    }
    if (s.nuke && (!this.nukeT || (s.nuke.done && !this.nukeT.done))) this.nukeT = { ...s.nuke };
  },

  /** A lamp over the vault's door for each of its switches: green for each one that's on. */
  vaultLamps() {
    if (!this.level || !this.level.vault) return;
    this.level.vault.setLamps(this.map.vault.switches.filter((b) => (this.breakerState[b.id] || {}).done).length);
  },

  /** Held open long enough (or the staff): its door swings open (and its doorway's a way in now). */
  vaultOpened(fx = true) {
    const vt = this.map.vault;
    if (!vt) return;
    if (M.openVault(this.map) && this.level) this.wallsDirty = true; // (rebuilt in the loop, not here in the event)
    if (this.level && this.level.vault) this.level.vault.setOpen(true, !fx);
    this.opening = false; this.doorT = null;
    for (const b of vt.switches) this.breakerState[b.id] = { ...(this.breakerState[b.id] || {}), done: true, vault: true };
    this.vaultLamps();
    if (!fx || this.vaultTold) return;
    this.vaultTold = true;
    const at = [vt.x, 1.4, vt.z];
    if (this.audio) this.audio.vaultOpens(at, this.muffle(at));
    this.shakeNear([vt.x, 1, vt.z], 0.35, 16);
    const need = this.press.need;
    if (this.role === 'verity') this.message(this.eventId === 'warzone' ? `☢️ They've opened the nuke vault. Guard the button: if ${need} of them hold it down, your side loses ${WAR.nuke} respawns.` : `☢️ They've opened the nuke vault. Guard the button: if ${need} of them hold it down, you're gone for good.`, 4500, 'bad');
    else this.message(`☢️ The nuke vault is open! The button needs ${need === 1 ? 'one of you' : `${need} of you`} holding ${this.keyHint('hider', 'use')} on it at once. Then get away from him.`, 5000, 'good');
  },

  /** The vault's switches clunking on (the 'breaker' event, for one of them). */
  vaultSwitchOn(p) {
    const b = this.map.vault && this.map.vault.switches.find((x) => x.id === p.id);
    if (b && this.audio) this.audio.breaker([b.x, b.y, b.z]);
    this.vaultLamps();
    if (this.role === 'verity') this.message(`☢️ A vault switch came on (${p.count}/${p.need}). They're after the nuke.`, 2600, 'bad');
    else this.message(`☢️ A vault switch came on (${p.count}/${p.need})${p.count >= p.need ? `. Every one's on: hold ${this.keyHint('hider', 'use')} on the vault's door to open it` : '. Find the rest: no cables lead to them'}.`, 3200, 'good');
  },

  onVaultEvent(type, p) {
    const me = this.ctx.me;
    switch (type) {
      case 'vault': this.vaultOpened(true); return true;
      case 'vaultDoor': this.onVaultDoor(p); return true;
      case 'nukeArm': {
        if (p.mine) { // (you couldn't: why not)
          this.arming = false;
          const why = { shut: 'The vault is still shut.', gone: "It's already on its way.", dazed: "You can't, not yet.", far: 'Get a bit closer to it.' }[p.why];
          if (why) this.message(why, 1800);
          return true;
        }
        const had = this.press.have;
        this.press = { by: p.by || [], have: p.have || 0, need: p.need || 1, p: p.p || 0, t: this.time };
        // someone's on it and more hands are needed: tell everyone else who could help
        const short = this.press.need - this.press.have;
        if (this.role === 'hider' && this.status === 'alive' && short > 0 && this.press.have > had && !this.press.by.includes(me) && this.time - this.callAt > 3) {
          this.callAt = this.time;
          const who = this.press.by.map((id) => this.nameOf(id)).join(' and ');
          this.message(`☢️ ${who} ${this.press.have === 1 ? 'is' : 'are'} holding the nuke's button: ${short} more needed at the vault!`, 3500, 'good');
        }
        return true;
      }
      case 'nuke': this.onNuke(p); return true;
      case 'nukeBoom': this.onNukeBoom(p); return true;
      case 'swat': this.onSwat(p); return true;
      case 'getup': if (this.getUp) this.dazedUntil = p.until; return true; // (mashing: when you're up, for sure)
      default: return false;
    }
  },

  /** E on the button: hold it down. */
  pressNuke() {
    if (this.arming || this.nukeT) return;
    this.arming = true;
    this.p.vel = [0, 0];
    this.ctx.send('nuke', { on: true });
  },

  releaseNuke() {
    if (!this.arming) return;
    this.arming = false;
    this.ctx.send('nuke', { on: false });
  },

  /** E on the vault's door: with every switch on, hold it (ten seconds) and it opens; otherwise the server says how many are left. */
  pressDoor() {
    if (this.opening || (this.map.vault && this.map.vault.open)) return;
    if (!this.switchesLeft()) { this.opening = true; this.p.vel = [0, 0]; }
    this.ctx.send('vaultDoor', { on: true });
  },

  releaseDoor() {
    if (!this.opening) return;
    this.opening = false;
    this.ctx.send('vaultDoor', { on: false });
  },

  /** Someone at the vault's door (the wheel turning as they hold it), or why you can't be. */
  onVaultDoor(p) {
    const me = this.ctx.me;
    if (p.mine) {
      this.opening = false;
      const n = p.left || 0;
      const why = {
        locked: `☢️ It won't budge: ${n} more switch${n === 1 ? '' : 'es'} to find (${p.need - n} of ${p.need} on). No cables lead to them.`,
        busy: `${this.nameOf(p.by)} is already opening it.`, far: 'Get a bit closer to it.', dazed: "You can't, not yet.",
      }[p.why];
      if (why) this.message(why, p.why === 'locked' ? 3200 : 1800);
      return;
    }
    this.doorT = { by: p.by, p: p.p || 0, working: Boolean(p.working), t: this.time };
    if (p.by === me && !p.working) this.opening = false;
    const vt = this.map.vault;
    if (p.working && vt && this.audio) { const at = [vt.x, 1.1, vt.z]; this.audio.vaultTurn(at, p.p || 0, this.muffle(at)); }
    if (p.working && !p.p && p.by !== me && this.role === 'verity' && vt && this.camDist([vt.x, 1.1, vt.z]) < 22) this.message('☢️ Someone is opening the nuke vault.', 2500, 'bad'); // (he hears it, close by)
  },

  /** Launched: the siren, and ten seconds. */
  onNuke(p) {
    this.nukeT = { ...p };
    this.arming = false; this.press = { ...this.press, by: [], have: 0, p: 0 };
    this.shake = Math.max(this.shake, 0.4);
    this.nukeText(); // (the countdown says it all: ☢️ NUKE INCOMING!!!, the seconds, what to do. Who launched it is in the chat)
    if (this.el.msg.classList.contains('on')) this.el.msg.classList.remove('on'); // (it'd be right over the countdown)
  },

  /** The countdown's line under the number: what to do about it, in a few words. */
  nukeText() {
    this.setText(this.el.nuke.querySelector('.rv-nuke-t'), this.role === 'verity' ? 'Take them with you!' : `Stay away from ${this.vs.length > 1 ? 'every Verity' : 'Verity'}!`);
  },

  /**
   * It's gone off, and everyone sees it wherever they are (nukefx.js: the flash, the fireball, the shockwave, the fire
   * where the walls were); the walls across the blast in pieces, him burning away (and maybe you).
   */
  onNukeBoom(p) {
    this.nukeT = { ...(this.nukeT || {}), ...p, done: true };
    this.nukeGoneAt = this.time;
    if (this.audio) this.audio.nukeBoom(); // (not from anywhere: everyone hears all of it)
    this.flash = 1;
    this.shake = Math.max(this.shake, 1.6);
    this.glitch = Math.max(this.glitch, 0.8);
    this.addSparks([p.x, 1.2, p.z], 140, this.sparkMat);
    const w = p.walls || {};
    const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
    if (this.nukeFx) this.nukeFx.boom(p);
    if (this.orbital) {
      // chunks flying from a spread of the walls it took (there are too many for all of them), the ground scorched
      const pick = (a) => a.filter(() => Math.random() < 18 / Math.max(18, n));
      this.orbital.shatter({ h: pick(w.h || []), v: pick(w.v || []), p: pick(w.p || []) }, p.x, p.z, 1.5);
      this.orbital.scorch(p.x, p.z, Math.max(3, (p.kill || 3) * 1.8));
      this.orbital.scorch(p.x, p.z, Math.max(2, (p.kill || 3) * 1.2), true);
      // (the rest of him: a warhead each, smaller in the browser: a burst, scorched ground)
      for (const o of p.more || []) {
        this.orbital.scorch(o.x, o.z, Math.max(3, (o.kill || 3) * 1.6));
        this.orbital.scorch(o.x, o.z, Math.max(2, (o.kill || 3) * 1.1), true);
      }
    }
    for (const o of p.more || []) this.addSparks([o.x, 1.2, o.z], 90, this.sparkMat);
    if (this.fun) for (const o of [p, ...(p.more || [])]) this.funConfetti([o.x, 1.5, o.z], 160, 3.5, true); // (🌈 Fun mode: a giant firework)
    if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
    const dead = p.dead || [];
    if (p.war) { this.warNukeFx(p); return; } // (Warzone: respawns off his side, and the round goes on: warzonefx.js)
    const gone = this.vs.length > 1 ? `☢️ Every one of him is gone for good.` : "☢️ He's gone for good.";
    if (this.role === 'verity') { this.red = 1; this.nukeDead = { kind: 'vnuked', at: this.time + 2.6 }; } else if (this.role === 'hider' && !dead.includes(this.ctx.me) && this.status === 'alive') {
      this.message(dead.length ? `${gone} ${dead.map((id) => this.nameOf(id)).join(' and ')} didn't make it.` : `${gone} Everyone made it!`, 5000, 'good');
    }
  },

  /** One of his limbs swinging at someone: knocked flying (and if it's you, seeing stars). */
  onSwat(p) {
    const me = this.ctx.me; const A = this.audio;
    const at = [p.from[0], 1.0, p.from[1]];
    this.swatFx.push({ i: p.limb, vi: p.vi | 0, at, t: 0, dur: 0.6 });
    if (A) A.swat(p.id === me ? null : at, p.id === me ? 0 : this.muffle(at));
    if (p.id === me) {
      const now = this.ctx.serverNow();
      this.tpSeq = p.s;
      this.knock = { from: p.from, to: p.to, at: now, ms: p.ms };
      this.dazedUntil = p.until;
      this.getUp = { from: now, min: p.min || p.until, press: p.press || 0, bump: 0 }; // (mash to get up sooner: hider.js mashGetUp)
      this.ads = false; this.trigger = false;
      this.releaseBreaker();
      if (this.taskOpen) this.closeTask(false, 'server');
      this.shake = Math.max(this.shake, 1.5);
      this.red = Math.max(this.red, 0.55);
      this.glitch = Math.max(this.glitch, 0.7);
      if (A) A.ringing(Math.max(1, (p.until - now) / 1000));
      this.message('He swatted you away! You\'re stunned…', 1800, 'bad');
    } else if (this.isMine(this.hOf(p.vi))) this.message(`You swatted ${this.nameOf(p.id)} away.`, 1500, 'good');
    else {
      const r = this.remotes.get(p.id);
      if (r && A && this.camDist(r.cur) < 25) A.yell([r.cur[0], 1.2, r.cur[2]]);
    }
  },

  /** Where you are while you fly back (null when you're not). */
  knockedPos(now) {
    const K = this.knock;
    if (!K) return null;
    const u = clamp((now - K.at) / K.ms, 0, 1); const e = 1 - (1 - u) * (1 - u);
    if (u >= 1) this.knock = null;
    return [K.from[0] + (K.to[0] - K.from[0]) * e, K.from[1] + (K.to[1] - K.from[1]) * e];
  },

  /** Every frame: the vault (its door, the button, the beacon), the countdown, his limbs swinging. */
  updateVault(dt) {
    const now = this.ctx.serverNow();
    for (const s of this.swatFx) s.t += dt;
    this.swatFx = this.swatFx.filter((s) => s.t < s.dur);
    const N = this.nukeT;
    const V = this.level && this.level.vault;
    if (V) {
      const vt = this.map.vault;
      const near = this.role === 'hider' && Math.hypot(this.p.pos[0] - vt.bx, this.p.pos[2] - vt.bz) < 2.6;
      V.update(dt, this.time, { turn: this.doorP(), arming: this.press.have ? Math.max(this.pressP(), 0.15) : 0, launched: Boolean(N && !N.done), near });
    }
    // (caught in it, or him: your dead screen once you've seen it go off)
    if (this.nukeDead && this.time >= this.nukeDead.at) { this.deadScreen(this.nukeDead.kind); this.nukeDead = null; }
    const el = this.el.nuke;
    if (N && !N.done && now < N.boom + 400) {
      const left = Math.max(0, Math.ceil((N.boom - now) / 1000));
      if (left !== this.nukeLeft) {
        this.nukeLeft = left;
        this.setText(el.querySelector('.rv-nuke-n'), String(left));
        this.nukeText();
        if (this.audio && left > 0) this.audio.sirenWail(left <= 3);
      }
      el.classList.add('on');
      this.red = Math.max(this.red, 0.16 + 0.12 * Math.sin(this.time * 9));
    } else el.classList.remove('on');
  },
};
