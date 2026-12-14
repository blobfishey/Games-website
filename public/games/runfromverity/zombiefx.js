// Run from Verity — Infection's zombies, in the browser (mixed into the game class: `this` is the game). Someone
// caught who can't play him (staff's never-Verity) gets up as a zombie: still a hider in their own browser (status
// 'zombie': first-person, their own movement keys), but green, slower than a sprint, and on his side. The server does
// the rest (server/games/runfromverity/events.js zombify, zombieMove, updateZombies, zombieShot; ZOMBIE's numbers in
// engine/events.js). Here: your own walk and view as one (a green tint, a banner), how everyone else's look
// (figures.js setZombie: colours only, nothing new to compile), and their events.

import * as M from './engine/maze.js';
import { ZOMBIE } from './engine/events.js';

export const ZombieFxMixin = {
  /** Are you one? */
  zombieMe() { return this.role === 'hider' && this.status === 'zombie'; },

  /** Your own walk as a zombie (hider.js hiderUpdate, instead of a human's): your keys, ZOMBIE.speed, no running; still while you're down. */
  zombieWalk(dt, now) {
    const p = this.p;
    const held = (id) => this.held('hider', id);
    const act = this.active;
    let fwd = act ? (held('forward') ? 1 : 0) - (held('back') ? 1 : 0) : 0;
    let str = act ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) : 0;
    if (act && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    const down = now < (this.zDownUntil || 0);
    if (down) { fwd = 0; str = 0; }
    p.running = false; p.crouch = down; // (down: your eyes are low)
    this.placing = false; this.trigger = false; this.ads = false; this.adsT = 0; this.lowerT = 0;
    const len = Math.hypot(fwd, str);
    const speed = ZOMBIE.speed * (M.wading(this.map, p.pos[0], p.pos[2]) ? M.WADE.speed : 1);
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str; let wz = -cy * fwd - sy * str;
    if (len > 0) { const m = Math.min(1, len) / len; wx *= m * speed; wz *= m * speed; }
    const a = Math.min(1, dt * 10);
    p.vel[0] += (wx - p.vel[0]) * a; p.vel[1] += (wz - p.vel[1]) * a;
    const before = [p.pos[0], p.pos[2]];
    const [nx, nz] = M.slide(this.map, p.pos[0], p.pos[2], p.vel[0] * dt, p.vel[1] * dt, M.HIDER_R, this.extraRects());
    p.pos[0] = nx; p.pos[2] = nz;
    const moved = Math.hypot(nx - before[0], nz - before[1]);
    p.moving = moved > 0.002;
    p.walked += moved;
    const was = p.phase;
    p.phase += moved / 0.8;
    if (Math.floor(p.phase) !== Math.floor(was) && this.audio) this.audio.step(null, 0.6, this.dampAt(p.pos[0], p.pos[2]), 0, this.floorAt(p.pos[0], p.pos[2]));
    if (!p.moving) p.phase += (Math.round(p.phase) - p.phase) * Math.min(1, dt * 3);
    this.sway = [0, 0]; this.recoil = 0; this.spreadNow = 0;
    this.target = null;
  },

  /** Every frame: your banner while you're one (made the first time: a line of text over the view). */
  zombieHud() {
    const on = this.zombieMe() && !this.dying;
    if (!on && !this.zBanner) return;
    if (!this.zBanner) {
      this.zBanner = document.createElement('div');
      this.zBanner.className = 'rv-zombie';
      this.root.appendChild(this.zBanner);
    }
    this.zBanner.classList.toggle('on', on);
    if (!on) return;
    const left = Math.ceil(((this.zDownUntil || 0) - this.ctx.serverNow()) / 1000);
    const text = left > 0 ? (this.zRising ? `🧟 Getting up in ${left} s…` : this.fun ? `🧟 Bonk! Back up in ${left} s` : `🧟 Knocked down: back up in ${left} s`)
      : this.fun ? '🧟 You\'re a tagger: touch someone to tag them' : '🧟 You\'re a zombie: touch a human to get them';
    if (this.zBanner.textContent !== text) this.zBanner.textContent = text;
  },

  /** The look of your view as one: everything green (post.js tint; Fun mode keeps it gentler). */
  zombiePost(post) {
    if (!this.zombieMe() || this.dying) return;
    post.tint = [0.62, 1.3, 0.5];
    post.tintAmt = Math.max(post.tintAmt || 0, this.ctx.serverNow() < (this.zDownUntil || 0) ? 0.6 : 0.42);
    post.fear = 0;
  },

  /** A remote figure, each frame (client.js updateRemotes): green and shambling, or themselves. */
  zombieLook(r, t) {
    const z = t.s === 'zombie';
    if (r.fig.zombie !== z) r.fig.setZombie(z, this.fun);
  },

  /** Infection's zombie events (client.js onEvent). true: it was one. */
  onZombieFx(type, p) {
    const me = this.ctx.me; const A = this.audio;
    switch (type) {
      case 'zombie': { // (someone got up as one: you, or someone else)
        const at = [p.x, 1, p.z];
        if (A && (p.id === me || this.camDist(at) < 26)) A.glitch(at, 0.4);
        if (p.id === me) {
          this.dying = null; this.black = 0; this.red = 0;
          this.status = 'zombie';
          this.zDownUntil = p.until; this.zRising = true;
          this.el.dead.classList.remove('open');
          this.message(this.fun ? '🧟 You\'re on the tagging team now! Touch someone to tag them. A hit bonks you down for a moment.' : '🧟 You\'re a zombie now. Touch a human to get them. A hit knocks you down for a few seconds.', 4500, 'bad');
        } else this.message(this.fun ? `🧟 ${this.nameOf(p.id)} is a tagger now: don't let them touch you!` : `🧟 ${this.nameOf(p.id)} is a zombie now: don't let them touch you!`, 2600, this.role === 'hider' && this.status === 'alive' ? 'bad' : 'good');
        return true;
      }
      case 'zdown': { // (one was hit: down for a moment)
        const r = this.remotes.get(p.id); const at = r ? [r.cur[0], 1, r.cur[2]] : [p.x, 1, p.z];
        if (A) A.thump(at, false, p.id === me ? 0 : this.muffle(at), 0.6);
        if (p.id === me) { this.zDownUntil = p.until; this.zRising = false; this.shake = Math.max(this.shake, 0.5); this.message(this.fun ? '🧟 Bonk! You\'re down for a moment.' : '🧟 You were hit: knocked down for a few seconds.', 2000, 'bad'); } else if (p.by === me) {
          this.hitMark('body'); if (A) A.marker(false);
          this.message(`🧟 You knocked ${this.nameOf(p.id)} down (${this.fun ? 'tagger' : 'zombie'}). Get away!`, 1800, 'good');
        }
        return true;
      }
      case 'zup':
        if (p.id === me) this.zDownUntil = 0;
        return true;
      case 'infected': // (you were caught: you'll get up in a moment, as one of him, or as a zombie)
        if (!p.zombie) return false;
        this.red = Math.max(this.red || 0, 0.5);
        this.message(this.fun ? '🧟 Tagged! In a moment you\'re up again, on the taggers\' team.' : '🧟 You\'re infected. In a moment you get up as a zombie.', 2600, 'bad');
        return true;
      default: return false;
    }
  },
};
