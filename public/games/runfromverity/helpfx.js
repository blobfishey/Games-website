// Run from Verity — helper computers (prompt 26; the platform's half: /js/core/helping.js, /js/draw.js and
// server/core/Helping.js). Two modes of the same game:
//
// - Helped (a slow computer, ctx.help.view()): a faster computer draws this player's 3D view and streams it here as
//   video. Everything else runs here as ever: the HUD (drawn here, so text stays sharp), the sounds, the keys and the
//   mouse, and your moves to the server (so helping can't change the game). Each frame the camera and the few things
//   only this page knows (the gun's sway and recoil, the flashlight, the laser, the screen's effects) go down the
//   stream's data channel. Paired before the round loaded ("light"): its textures aren't painted (stand-ins:
//   engine/texcache.js setLazy) and no shaders are compiled, so it loads fast; they're painted in the background
//   while you play if this computer can spare it, else when it has to draw again. It falls back (a message, then it
//   draws itself) when the stream lags, stutters or the helper goes.
// - Draw for (a helper's hidden frame, ctx.drawFor): only the 3D world, for someone else: no HUD, no sound, no keys,
//   no network; a fixed size at the helped window's shape; the camera and those few things from their packets; and,
//   along the bottom of every frame, a strip of blocks with the packet's number (the helped page reads it back to
//   measure the delay, key press to frame: core/helping.js).

import { setLazy, lazyLeft, paintLazy, saveSoon as saveTextures } from './engine/texcache.js';
import { current as powerNow } from '/js/core/power.js';

const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 600 }) : setTimeout(r, 120)));
const tick = () => new Promise((r) => setTimeout(r, 0));
const r3 = (n) => Math.round(n * 1000) / 1000;
const WHY = {
  delay: 'the stream was lagging', stutter: 'the stream stuttered', closed: 'the helper computer left', failed: 'your computers couldn\'t connect directly',
  off: 'you turned it off', 'they left': 'the helper computer left', 'the helper left': 'the helper computer left',
};

export const HelpFxMixin = {
  helpInit() {
    this.drawFor = this.ctx.drawFor || null;
    this.stream = null;
    if (this.drawFor) {
      // (a helper's hidden frame: silent, no keys, the picture only)
      this.wrap.classList.add('rv-drawfor');
      this.voice.enabled = false; this.voice.say = () => {};
      this.prefs = { ...this.prefs, quality: this.drawFor.quality.preset || 'high', fun: false };
      this.drawFor.attach(this.canvas);
      this.drawnAt = 0;
      return;
    }
    const help = this.ctx.help;
    if (!help) return;
    // paired before the round loaded: skip painting and compiling (light), for now
    const v = help.view();
    this.light = Boolean(v);
    if (this.light) setLazy(true);
    this.helpNoteEl = this.h('div.rv-helpnote', { style: { display: 'none' } }); // (hidden till it has something to say: empty, it was a dark pill under the crosshair)
    this.wrap.append(this.helpNoteEl);
    if (v) this.useStream(v);
    help.onView((sv) => this.useStream(sv));
  },

  /** A helper's stream for this player: shown under the HUD once it's live. */
  useStream(sv) {
    if (this.destroyed || this.drawFor || !sv || sv.closed) return;
    if (this.streamOffs) this.streamOffs.forEach((f) => f());
    this.stream = sv;
    sv.video.classList.add('rv-video');
    this.wrap.insertBefore(sv.video, this.canvas); // (under the canvas, which stays on top, see-through, for clicks)
    this.helpNote(`🖥️ ${sv.helper} is drawing your game…`);
    const live = () => { this.wrap.classList.add('rv-streamed'); this.helpNote(''); this.message(`🖥️ ${sv.helper} is drawing your game for you.`, 2600, 'good'); };
    this.streamOffs = [sv.on('live', live), sv.on('fallback', (why) => this.streamOver(why))];
    if (sv.live) live();
  },

  /** The stream's over: draw it here again (after the rest of the loading, if it was light). */
  streamOver(why) {
    if (this.destroyed) return;
    const sv = this.stream;
    this.stream = null;
    if (this.streamOffs) this.streamOffs.forEach((f) => f());
    this.streamOffs = null;
    this.wrap.classList.remove('rv-streamed');
    if (sv) sv.video.remove();
    if (why !== 'the round ended') this.message(`🖥️ Your computer's drawing the game again: ${WHY[why] || why || 'the helper stopped'}.`, 3600);
    if (this.light) this.finishLoad(false);
    else this.helpNote('');
  },

  /** The textures and shaders a light start left out: in the background (idle moments), or now with a progress note. */
  finishLoad(background) {
    if (this.loadingRest) { if (!background) this.restFg = true; return this.loadingRest; }
    this.restFg = !background;
    this.loadingRest = (async () => {
      const total = Math.max(1, lazyLeft());
      while (lazyLeft() > 0) {
        if (this.destroyed) return;
        if (this.restFg) this.helpNote(`Loading the 3D view… ${Math.round(100 * (1 - lazyLeft() / total))}%`);
        await (this.restFg ? tick() : idle());
        if (this.destroyed) return;
        paintLazy();
      }
      setLazy(false);
      if (!this.restFg) await idle();
      while (!this.built && !this.destroyed) await new Promise((r) => setTimeout(r, 100)); // (it fell back before the round had loaded)
      if (this.destroyed) return;
      this.compileHidden(); // (the shaders: only now)
      this.warmFigures();
      this.light = false;
      if (!this.stream) this.helpNote('');
      saveTextures(); // (what was painted just now, for the next visit)
    })();
    return this.loadingRest;
  },

  /**
   * Once it's built: a light start paints the rest in the background if this computer can spare it (an OK one or
   * better, or nothing left to paint: it all came from this browser's disk); a slow one waits till it's needed.
   */
  helpBuilt() {
    if (!this.light) return;
    const sc = (powerNow() || {}).score || 0;
    if (this.rushed || lazyLeft() === 0 || sc >= 25) this.finishLoad(true); // (rushed in: always, they're looking at the stand-ins)
  },

  /** A small note in the middle of the screen (connecting, loading), or '' for none. */
  helpNote(text) {
    if (!this.helpNoteEl) return;
    if (this.helpNoteEl.textContent !== text) this.helpNoteEl.textContent = text;
    this.helpNoteEl.style.display = text ? '' : 'none';
  },

  /** Is the stream showing instead of this page's own drawing? */
  streamed() { return Boolean(this.stream && this.stream.live); },

  /** Helped: this frame's camera (and what only this page knows) down the stream, for the helper to draw. */
  sendView(post) {
    const sv = this.stream;
    if (!sv || sv.closed) return;
    const c = this.camera; const p = this.p; const gv = this.gunView;
    if (gv && !gv.posed) { const orig = gv.pose.bind(gv); gv.pose = (...a) => { gv.lastPose = a; return orig(...a); }; gv.posed = true; } // (its pose, as hiderCamera sets it)
    const o = {};
    for (const k in post) { const x = post[k]; o[k] = typeof x === 'number' ? r3(x) : x; }
    const g = gv && gv.lastPose;
    sv.send({
      c: [r3(c.position.x), r3(c.position.y), r3(c.position.z), r3(c.rotation.x), r3(c.rotation.y), r3(c.rotation.z), r3(c.fov), c.layers.mask],
      a: r3((this.viewW || 16) / (this.viewH || 9)),
      o,
      p: [r3(p.pos[0]), r3(p.pos[1]), r3(p.pos[2]), r3(p.yaw), r3(p.pitch), p.crouch ? 1 : 0, r3(p.eye), r3(p.vel[0]), r3(p.vel[1]), p.moving ? 1 : 0, p.running ? 1 : 0, r3(p.phase || 0), r3(p.battery)],
      b: r3(this.bodyYaw || 0),
      f: (this.flashOn ? 1 : 0) | (this.laserOn ? 2 : 0) | (this.nvOn ? 4 : 0) | (this.placing ? 8 : 0),
      g: g ? [r3(g[0]), r3(g[1]), g[2].map(r3), g[3].map(r3), r3(g[4]), r3(g[5]), r3(g[6]), r3(g[7]), r3(gv.reloadK ?? -1), gv.crouch ? 1 : 0, gv.root.visible ? 1 : 0] : null,
      k: [r3(this.spinT || 0), r3(this.adsT || 0), r3(this.lowerT || 0)],
      w: this.watching || null,
      fo: this.flashOutUntil || 0,
      u: this.fun ? 1 : 0, // (🌈 Fun mode: theirs)
    });
  },

  // ---------------------------------------------------------------- draw for (a helper's hidden frame)

  /** The newest packet's state, before this frame's updates: where they are, which way, what's on. */
  drawForPose() {
    const k = this.drawFor.pose();
    if (!k || k === this.lastPkt) return this.lastPkt || null;
    this.lastPkt = k;
    const p = this.p; const q = k.p || [];
    if (q.length >= 13) {
      p.pos = [q[0], q[1], q[2]]; p.yaw = q[3]; p.pitch = q[4]; p.crouch = Boolean(q[5]); p.eye = q[6]; p.vel = [q[7], q[8]];
      p.moving = Boolean(q[9]); p.running = Boolean(q[10]); p.phase = q[11]; p.battery = q[12];
    }
    this.bodyYaw = k.b ?? this.bodyYaw;
    this.flashOn = Boolean(k.f & 1); this.laserOn = Boolean(k.f & 2); this.nvOn = Boolean(k.f & 4); this.placing = Boolean(k.f & 8);
    if (k.k) { this.spinT = k.k[0]; this.adsT = k.k[1]; this.lowerT = k.k[2]; }
    this.flashOutUntil = k.fo || 0;
    if (Boolean(k.u) !== Boolean(this.fun)) { this.prefs.fun = Boolean(k.u); this.checkFun(); }
    if (k.a && Math.abs(k.a - (this.streamAspect || 0)) > 0.01) { this.streamAspect = k.a; this.resize(); }
    return k;
  },

  /** The gun in your hands (what hiderUpdate does to it, without the keys). */
  drawForGun(dt) {
    if (this.mine && this.mine.gun && this.mine.gun !== this.gunId) this.onMyGun(this.mine.gun);
    const g = this.myGun();
    if (this.gunView && (this.gunView.kitFor !== g || this.gunView.skinsFor !== (this.mine && this.mine.sk)) && this.gunView.id === g.id) { this.gunView.kitFor = g; this.gunView.skinsFor = this.mine && this.mine.sk; this.gunView.setGun(g.id, g.kit); }
    if (this.gunView) { this.gunView.setElf(this.mine && this.mine.el); this.gunView.setShirt(this.mine && this.mine.fs); this.gunView.motion.spinning((this.spinT || 0) > 0.05); this.gunView.update(dt); }
    if (this.placing && this.status === 'alive') this.updatePlace(); else if (this.placeMesh) this.placeMesh.visible = false;
  },

  /** The camera exactly as theirs was (and the gun's pose with it); before their first packet, the usual camera. */
  drawForCamera(dt, k) {
    if (!k || !k.c) { this.updateCamera(dt); return; }
    const cam = this.camera; const c = k.c;
    cam.position.set(c[0], c[1], c[2]);
    cam.rotation.set(c[3], c[4], c[5]);
    if (Math.abs(cam.fov - c[6]) > 0.01) { cam.fov = c[6]; cam.updateProjectionMatrix(); }
    cam.layers.mask = c[7] | 0;
    this.viewEye = [c[0], c[1], c[2]]; this.viewYaw = c[4]; this.viewPitch = c[3];
    this.watching = k.w || null;
    const gv = this.gunView; const g = k.g;
    if (gv) {
      if (g) { gv.reloadK = g[8]; gv.crouch = Boolean(g[9]); gv.pose(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]); gv.root.visible = Boolean(g[10]); } else gv.root.visible = false;
    }
  },

  /** Their frame's strip: a white block, the packet's number in eight blocks, a black block, along the bottom. */
  drawMarker(q) {
    const R = this.renderer; const W = R.domElement.width; const H = R.domElement.height;
    const cell = Math.max(2, Math.round(H / 90));
    const col = this.markCol || (this.markCol = new this.T.Color());
    R.getClearColor(col); const alpha = R.getClearAlpha();
    R.setRenderTarget(null);
    R.setScissorTest(true);
    const bits = [1]; for (let i = 7; i >= 0; i--) bits.push((q >> i) & 1); bits.push(0);
    for (let i = 0; i < 10; i++) {
      R.setViewport(i * 2 * cell, 0, 2 * cell, cell); R.setScissor(i * 2 * cell, 0, 2 * cell, cell);
      R.setClearColor(bits[i] ? 0xffffff : 0x000000, 1);
      R.clear(true, false, false);
    }
    R.setScissorTest(false);
    R.setViewport(0, 0, W, H);
    R.setClearColor(col, alpha);
  },

  /** Draw for: is it time for a frame (the frame rate the server set for this helper)? */
  drawForDue(now) {
    const fps = this.drawFor.quality.fps || 30;
    if (now - this.drawnAt < 1000 / fps - 4) return false;
    this.drawnAt = now;
    return true;
  },

  helpDestroy() {
    if (this.streamOffs) this.streamOffs.forEach((f) => f());
    if (this.stream) this.stream.video.remove(); // (the stream itself goes on: the game may be starting again, as him)
    if (this.light) setLazy(false);
  },
};
