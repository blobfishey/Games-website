// Run from Verity — playing a hider (mixed into the game class: `this` is the game). Walking (and running, while
// your stamina lasts) on the damp carpet, your gun (whichever it is: hip fire, aiming, recoil, reloading, the
// laser, the flashlight on its battery; see engine/guns.js), putting blocks down, picking things up, holding a
// breaker, almond water, pings.

import * as M from './engine/maze.js';
import { gunOf, pelletDirs, MELEE } from './engine/guns.js';
import { gunWith } from './engine/tree.js';
import { PARTS, carrySpeed, theName } from './engine/parts.js';
import { GEAR } from './engine/gear.js';
import { SHRUNK, CASHOUT, mirrorNear, holeAt } from './engine/events.js';

const SPEED = { walk: 1.75, run: 3.7, crouch: 0.95 };
const BATTERY_DRAIN = 1 / 240;
/** Head bob settings. */
const BOB = { full: 1, subtle: 0.5, off: 0 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

export const HiderMixin = {
  hiderInit() {
    this.flashOn = true; // (both on to start with: F and L turn them off)
    this.laserOn = true;
    this.adsT = 0;
    this.kick = 0;
    this.shotAt = 0;
    this.reloadUntil = 0;
    this.placing = false;
    this.holding = null;
    this.terrorUntil = 0;
    this.flashOutUntil = 0;
    this.spreadNow = 0;
    this.sway = [0, 0];
    this.bloom = 0; // shots fired quickly spread
    this.recoil = 0; // how far the last shots kicked the barrel up (it settles back)
    this.lowerT = 0; // 0: rifle up; 1: lowered across your body while you sprint
    this.wantShot = 0; // a trigger pull waiting to go (a hair too soon, or while the rifle comes up)
    this.trigger = false; // held down (automatics keep firing; the minigun spins up)
    this.spinT = 0; // the minigun's barrels: 0 still … 1 up to speed
    this.rpgWind = null; // the rocket launcher's trigger pull: { at, fired } (it goes windMs in, the rest is the launcher settling)
    this.meleeAt = 0; // your last punch (MELEE)
    this.gunId = null;
    this.noSprintUntil = 0;
    this.bob = 0;
    this.p.phase = 0; // steps taken (the fraction: how far through this one)
  },

  /** A key (whichever does what: keys.js). */
  hiderKey(e, down) {
    const act = this.actionOf('hider', e.code);
    if (!down) {
      if (act === 'use') this.releaseBreaker();
      if (act === 'aim') this.ads = false;
      if (act === 'gear') this.gearKey(false);
      if (act === 'swap') this.secKey(false);
      return;
    }
    if (e.repeat) return;
    if (this.status !== 'alive') return;
    if (e.code === 'Escape') { this.placing = false; return; }
    switch (act) {
      case 'flash': this.toggleFlash(); break;
      case 'laser': this.toggleLaser(); break;
      case 'reload': this.reload(); break;
      case 'swap': this.secKey(true); break; // (your secondary: draw it or put it back; a grenade: hold to aim)
      case 'main': // (back to your main gun: the snowballs or the sidearm away; the Turncoat's ✂️ if it shares the key)
        if (this.snowHides() || (this.mine && this.mine.sec && this.mine.sec.on)) this.ctx.send('main', {});
        else if (this.tcIsMe && this.tcIsMe() && (this.binds.hider.tcCut || []).includes(e.code)) this.tcKey('tcCut');
        break;
      case 'block': this.togglePlace(); break;
      case 'use': this.interact(); break;
      case 'drink': this.ctx.send('drink', {}); break;
      case 'ping': this.ping(); break;
      case 'tnt': this.throwTnt(); break;
      case 'drop': if ((this.mine && this.mine.part) || (this.cash && this.cash.carrier === this.ctx.me)) this.ctx.send('drop', {}); break; // (floor 2: the part you're carrying; Cashout's cash box)
      case 'grab': this.objGrabKey(); break; // (an object: pick it up, or put it down where the ghost is: objectsfx.js)
      case 'toss': this.objToss(); break;
      case 'crouch': this.crouchToggle = !this.crouchToggle; break;
      case 'aim': if (this.placing) this.placing = false; else this.ads = true; break; // (placing a block: it cancels that instead)
      case 'getup': this.mashGetUp(); break;
      case 'gear': this.gearKey(true); break; // (your ability: gearfx.js)
      case 'nvg': this.toggleNv(); break; // (night vision, if that's your ability)
      case 'melee': this.melee(); break; // (a punch, or a shoulder)
      case 'vote': this.voteKey(); break; // (The Turncoat: call a vote: turncoatfx.js)
      case 'tcCut': case 'tcMark': case 'tcJam': this.tcKey(act); break; // (The Turncoat's tricks: turncoatfx.js)
      default:
    }
  },

  /**
   * Swatted: each press of the get-up key (Space) gets you up sooner: 5 s if you don't, 3 at the soonest (the server
   * decides: SWAT in its index.js, and it says when with 'getup'). Returns whether you're down to get up from.
   */
  mashGetUp() {
    const G = this.getUp; const now = this.ctx.serverNow();
    if (!G || now >= (this.dazedUntil || 0)) return false;
    this.ctx.send('getup', {});
    this.dazedUntil = Math.max(G.min, this.dazedUntil - G.press);
    G.bump = 1;
    return true;
  },

  hiderMouse(button, down) {
    if (button === 0 && !down) { this.trigger = false; this.flameTrigger(false); this.accelTrigger(false); this.snowTrigger(false); } // (the flamethrower and the Accelerator: let go, it stops: flamefx.js, accelfx.js)
    if (this.status !== 'alive') return;
    if (button !== 0 || !down) return;
    if (this.placing) { this.placeBlock(); return; }
    if (this.objToss()) return; // (carrying an object: both hands full, so a click throws it: objectsfx.js)
    if (this.snowTrigger(true)) return; // (the snowballs out: a throw, or the cannon held: gearfx.js)
    this.trigger = true;
    if (this.myGun().mode === 'flame') { this.flameTrigger(true); return; } // (it sprays while it's held: flamefx.js)
    if (this.myGun().mode === 'accel') { this.accelTrigger(true); return; } // (it winds up while it's held: accelfx.js)
    this.pullTrigger();
  },

  /**
   * The gun in your hands (engine/guns.js), with your upgrades on it (engine/tree.js: the server sends them, `up` in the
   * state): its magazine, reload, kick, spread, sight and laser, as the server has them.
   */
  myGun() {
    const id = (this.mine && this.mine.gun) || 'carbine';
    const ups = this.ups;
    if (!ups) return gunOf(id);
    if (!this.gunUps || this.gunUps.ups !== ups) this.gunUps = { ups };
    return this.gunUps[id] || (this.gunUps[id] = gunWith(gunOf(id), ups));
  },

  onMyGun(id) {
    if (id === this.gunId) return;
    const first = this.gunId == null;
    this.gunId = id;
    if (this.gunView) { this.gunView.setGun(id, this.myGun().kit); this.gunView.kitFor = this.myGun(); }
    this.flameStopMine('swap');
    this.accelStopMine('swap');
    this.bloom = 0; this.recoil = 0; this.spinT = 0; this.trigger = false; this.wantShot = 0; this.reloadUntil = 0; this.rpgWind = null;
    if (this.audio) this.audio.spin(false);
    if (this.loadoutUi) this.loadoutUi.update();
    if (!first) {
      const g = gunOf(id);
      this.lowerT = 1; // (it comes up from low: a draw)
      this.message(`${g.icon} ${g.name}`, 1800, 'good');
      if (this.audio) this.audio.reloadGun(g.id);
    }
  },

  /**
   * A pull of the trigger. Semi-automatics (and the shotgun, the sniper, the cannon): one pull, one shot; pulled a
   * hair too soon after the last one, or while you're sprinting with it down, the shot waits a moment and goes as
   * soon as it can. Automatics fire for as long as you hold it (in hiderUpdate); the minigun spins up first.
   */
  pullTrigger() {
    const now = this.ctx.serverNow();
    const g = this.myGun();
    if (this.p.running || this.lowerT > 0.3) { this.noSprintUntil = now + 550; if (g.mode !== 'auto' && g.mode !== 'spin') this.wantShot = now; return; }
    if (g.mode === 'auto' || g.mode === 'spin') return;
    if (g.mode === 'orbital') { this.shoot(); return; }
    if (g.mode === 'rpg') { if (!this.rpgWind) this.shoot(); return; } // (one trigger pull at a time: it takes a second)
    if (g.shells && this.reloadUntil > now && ((this.mine && this.mine.ammo) || 0) > 0) this.reloadUntil = 0; // (a shell's enough: stop loading and fire)
    if (now - this.shotAt < g.fireMs) { this.wantShot = now; return; }
    this.shoot();
  },

  /** Solid things you walk into: walls (the maze), blocks, the exit door while it's shut, and his parcels. */
  extraRects() {
    const out = [];
    for (const b of this.blocks.values()) out.push(M.blockRect(b.c, b.r));
    if (!this.exitOpen && this.map.exit && this.map.exit.door) out.push(this.map.exit.door);
    if (this.parcelFx) out.push(...this.parcelFx.rects(this.p.pos[0], this.p.pos[2], M.HIDER_R));
    if (this.objs) out.push(...this.objHiderRects(this.p.pos[0], this.p.pos[2])); // (the objects lying about: objectsfx.js)
    return out;
  },

  blockMap() {
    const m = new Map();
    for (const [id, b] of this.blocks) m.set(id, M.blockRect(b.c, b.r));
    return m;
  },

  hiderUpdate(dt) {
    const p = this.p;
    const now = this.ctx.serverNow();
    const alive = this.status === 'alive' && !this.dying;
    const g = this.myGun();
    if (this.mine && this.mine.gun && this.mine.gun !== this.gunId) this.onMyGun(this.mine.gun);
    // the parts on it (the Gunsmith: engine/attachments.js), changed while you hide at the start
    if (this.gunView && (this.gunView.kitFor !== g || this.gunView.skinsFor !== (this.mine && this.mine.sk)) && this.gunView.id === g.id) { this.gunView.kitFor = g; this.gunView.skinsFor = this.mine && this.mine.sk; this.gunView.setGun(g.id, g.kit); } // (or a holiday skin put on or off)
    if (this.gunView) { this.gunView.setElf(this.mine && this.mine.el); this.gunView.setShirt(this.mine && this.mine.fs); }
    if (g.beam === 'none' && this.laserOn) this.laserOn = false; // (no laser on it)
    // the sights come up (not while running, reloading or panicking; never on the minigun)
    const canAds = alive && this.ads && g.sight !== 'none' && !this.accelBusy() && !p.running && !(this.reloadUntil > now) && !(this.terrorUntil > now) && !this.placing;
    this.adsT = clamp(this.adsT + (canAds ? dt * g.adsSpeed : -dt * 7), 0, 1);
    this.kick = Math.max(0, this.kick - dt * 7);
    // the minigun spins up while you hold the trigger (and down when you let go)
    const spinning = g.mode === 'spin' && alive && this.trigger && this.active && !(this.reloadUntil > now) && !this.placing;
    const wasSpun = this.spinT > 0.05;
    this.spinT = g.mode === 'spin' ? clamp(this.spinT + (spinning ? dt / (g.spinMs / 1000) : -dt * 1.4), 0, 1) : 0;
    if (this.audio && (this.spinT > 0.05) !== wasSpun) this.audio.spin(this.spinT > 0.05);
    if (this.gunView) {
      this.gunView.motion.spinning(spinning);
      if (g.mode === 'orbital') this.gunView.motion.charge(clamp(1 - (((this.mine && this.mine.uplink) || 0) - now) / g.fireMs, 0, 1));
      this.gunView.update(dt);
    }
    if (this.status === 'zombie' && !this.dying) { this.releaseBreaker(); this.zombieWalk(dt, now); return; } // (Infection: a zombie walks on: zombiefx.js)
    if (!alive) { p.moving = false; p.running = false; this.placing = false; this.trigger = false; this.releaseBreaker(); this.holeNear = null; this.crawl = null; return; }
    const act = this.active;
    const held = (id) => this.held('hider', id);
    let fwd = act ? (held('forward') ? 1 : 0) - (held('back') ? 1 : 0) : 0;
    let str = act ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) : 0;
    if (act && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    if (this.holding || this.reviving || this.taskOpen || this.arming || this.opening || this.prying || this.fitting || this.ride || this.inParcel() || this.hackOpen) { fwd = 0; str = 0; } // (the elevator going up: you wait; in his parcel, or at the laptop: you stay put)
    if (now < (this.dazedUntil || 0) || this.crawl) { fwd = 0; str = 0; this.trigger = false; } // (knocked silly by a blast; Shrunk: crawling through a mouse hole)
    const len = Math.hypot(fwd, str);
    const shift = held('run') || (this.touch && (this.touchRun || this.touchPush)); // (by touch: 🏃, or the stick pushed past its ring: touch.js)
    if (shift && this.crouchToggle && fwd > 0) this.crouchToggle = false; // running stands you up
    p.crouch = Boolean(this.crouchToggle) || held('crouchHold');
    const firing = (this.trigger && (g.mode === 'auto' || g.mode === 'spin')) || this.myFlame() || this.accelBusy(); // (the flamethrower going, the Accelerator winding up or beaming: no running)
    if (firing) this.noSprintUntil = Math.max(this.noSprintUntil, now + 250);
    const shield = this.shieldOn(); // (the riot shield up: slower, and no running: gearfx.js)
    const stim = this.stimNow(); // (the adrenaline shot: running that never tires you, then the crash: gearfx.js)
    const wantRun = act && shift && fwd > 0 && !p.crouch && this.adsT < 0.3 && now >= this.noSprintUntil && this.spinT < 0.05 && !shield && stim !== 'crash';
    p.running = wantRun && (stim === 'rush' || (p.stamina > 0.02 && !this.winded)) && len > 0.1;
    // sprinting, the rifle comes down across your body
    this.lowerT += ((p.running || shield ? 1 : 0) - this.lowerT) * Math.min(1, dt * (p.running || shield ? 7 : 11));
    const stMul = (this.state.rules && this.state.rules.stamina) || 1; // (the difficulty's: M.STAMINA)
    p.stamina = this.eventId === 'adrenaline' ? 1 : clamp(p.stamina + (p.running && stim !== 'rush' ? -dt / (M.STAMINA.run * stMul) : dt / (M.STAMINA.back * stMul)), 0, 1); // (Adrenaline, the Event or the shot: never tires)
    if (stim === 'rush') this.winded = 0;
    if (p.stamina < 0.02) this.winded = 2.2;
    this.winded = Math.max(0, (this.winded || 0) - dt);
    let speed = p.crouch ? SPEED.crouch : p.running ? SPEED.run * (this.eventId === 'adrenaline' ? 1.22 : 1) * (stim === 'rush' ? this.gearDef().speed : 1) : SPEED.walk; // (your ability's numbers, upgrades on: gearfx.js)
    speed *= this.slowMul() * (1 - this.adsT * 0.45) * g.speed * (this.spinT > 0.05 ? 0.6 : 1) * (this.accelBusy() ? 0.7 : 1) * carrySpeed(this.mine && this.mine.part) * (this.cash && this.cash.carrier === this.ctx.me ? CASHOUT.slow : 1) * this.objCarryMul() * (shield ? this.gearDef().speed : 1) * (stim === 'crash' ? this.gearDef().slow : 1) * (M.wading(this.map, p.pos[0], p.pos[2]) ? M.WADE.speed : 1); // (floor 2: one of the elevator's parts is heavy; wading a channel: Pipe Dreams)
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str; let wz = -cy * fwd - sy * str;
    if (len > 0) { const m = Math.min(1, len) / len; wx *= m * speed; wz *= m * speed; }
    const a = Math.min(1, dt * 10);
    p.vel[0] += (wx - p.vel[0]) * a;
    p.vel[1] += (wz - p.vel[1]) * a;
    const before = [p.pos[0], p.pos[2]];
    if (this.holes && this.eventId === 'shrunk') this.holePush(wx, wz, dt, now); // (Shrunk: walking into a mouse hole)
    const flying = this.knockedPos(now) || this.crawlPos(now); // (swatted: flying back where the server says; Shrunk: through a mouse hole)
    if (flying) p.vel = [0, 0];
    const [nx, nz] = flying || M.slide(this.map, p.pos[0], p.pos[2], p.vel[0] * dt, p.vel[1] * dt, M.HIDER_R, this.extraRects());
    p.pos[0] = nx; p.pos[2] = nz;
    const moved = Math.hypot(nx - before[0], nz - before[1]);
    p.moving = moved > 0.002;
    p.walked += moved;
    // a footstep each time a foot comes down (the same moment your head dips: see hiderCamera)
    const stride = p.crouch ? 0.55 : p.running ? 0.95 : 0.72;
    const was = p.phase;
    p.phase += moved / stride;
    if (Math.floor(p.phase) !== Math.floor(was)) this.audio.step(null, p.crouch ? 0.12 : p.running ? 0.95 : 0.45, this.dampAt(p.pos[0], p.pos[2]), 0, this.floorAt(p.pos[0], p.pos[2]));
    if (!p.moving) p.phase += (Math.round(p.phase) - p.phase) * Math.min(1, dt * 3); // standing still: both feet down
    // the flashlight's battery
    if (this.flashOn && this.eventId !== 'dark') { // (Lights Out: it doesn't run out)
      p.battery = Math.max(0, p.battery - dt * BATTERY_DRAIN);
      if (p.battery <= 0) { this.flashOn = false; this.message('Your flashlight died.', 2000); }
    }
    // night vision runs off the same batteries, twice as fast (even in Lights Out: that's the flashlight's)
    if (this.nvOn) {
      p.battery = Math.max(0, p.battery - dt * BATTERY_DRAIN * (this.myGear().id === 'nvg' ? this.gearDef().drain : GEAR.nvg.drain));
      if (p.battery <= 0) { this.toggleNv(false); this.flashOn = false; this.message('Your batteries are flat: night vision off.', 2200); }
    }
    // the barrel settles after a shot, and so does the spread
    this.bloom = Math.max(0, this.bloom - dt * g.bloom[3]);
    this.recoil *= Math.exp(-dt * (g.mode === 'auto' || g.mode === 'spin' ? 7 : 10));
    if (this.wantShot && now - this.wantShot > 400) this.wantShot = 0;
    if (this.wantShot && this.lowerT < 0.3 && now - this.shotAt >= g.fireMs) { this.wantShot = 0; if (!this.rpgWind) this.shoot(); }
    // the rocket launcher: the trigger's pulled, and windMs later the rocket goes (knocked silly or swatted first: it doesn't)
    if (this.rpgWind) {
      const W = this.rpgWind;
      if (g.mode !== 'rpg' || now < (this.dazedUntil || 0) || this.terrorUntil > now || this.knock && !W.fired) this.rpgWind = null;
      else {
        if (!W.fired && now - W.at >= g.windMs) { W.fired = true; this.shotAt = 0; this.rpgGo = true; this.shoot(); this.rpgGo = false; if (!W.went) this.rpgWind = null; }
        if (this.rpgWind && now - W.at >= g.fireMs) this.rpgWind = null;
      }
    }
    if (this.gunView && g.mode === 'rpg') this.gunView.motion.loaded(((this.mine && this.mine.ammo) || 0) > 0 && !(this.rpgWind && this.rpgWind.went));
    // automatics: for as long as the trigger's down (the minigun once it's spun up)
    if (firing && this.active && this.lowerT < 0.3 && now - this.shotAt >= g.fireMs && (g.mode === 'auto' || this.spinT >= 1)) this.shoot(true);
    // how wide the shots go (shown by the crosshair)
    let sp = this.adsT > 0.9 ? g.spread[2] : this.laserOn ? g.spread[1] : g.spread[0];
    if (p.moving) sp *= this.adsT > 0.9 ? 2.5 : 1.6;
    if (p.running) sp += 0.05;
    if (p.crouch) sp *= 0.8 * (g.steady || 1); // (a bipod: much steadier crouched)
    sp += ((this.mine && this.mine.fear) || 0) / 100 * 0.02;
    this.spreadNow += (sp - this.spreadNow) * Math.min(1, dt * 10);
    // sway (more when scared; a lot while he's in your head)
    const fear = ((this.mine && this.mine.fear) || 0) / 100;
    const terror = this.terrorUntil > now ? 1 : 0;
    const amp = (0.0025 + fear * 0.006) * (this.adsT > 0.5 ? 1 : 0.4) + terror * (this.fun ? 0.01 : 0.03); // (Fun mode: a little wobble)
    this.sway = [Math.sin(this.time * 1.3) * amp + Math.sin(this.time * 3.7) * amp * 0.4, Math.sin(this.time * 1.7 + 1) * amp * 0.8];
    // what you're looking at
    this.updateTarget();
    if (this.holding && (!this.target || this.target.kind !== 'breaker' || this.target.id !== this.holding)) this.releaseBreaker();
    if (this.arming && (!this.target || this.target.kind !== 'nuke')) this.releaseNuke();
    if (this.opening && (!this.target || this.target.kind !== 'vaultDoor')) this.releaseDoor();
    if (this.reviving && (!this.target || this.target.kind !== 'body' || this.target.id !== this.reviving)) this.releaseBreaker();
    if (this.prying && (!this.target || this.target.kind !== 'liftDoors')) this.releasePry();
    if (this.fitting && (!this.target || this.target.kind !== 'liftPanel')) this.releaseFit();
    if (this.placing) this.updatePlace(); else if (this.placeMesh) this.placeMesh.visible = false;
    // into the light (the classic round's exit: on floor 1 the way on is the elevator, and you wait in it: liftfx.js)
    if (this.exitOpen && this.map.exit && !this.map.exit.lift && now - (this.escapeAt || 0) > 900) {
      const ex = this.map.exit;
      const out = ex.out[0] === 0 ? (p.pos[2] - ex.z) * ex.out[1] : (p.pos[0] - ex.x) * ex.out[0];
      if (out > 0.85) { this.escapeAt = now; this.network(0, true); this.ctx.send('escape', {}); }
    }
  },

  dampAt(x, z) {
    const c = M.cellOf(x); const r = M.cellOf(z);
    if (M.wading(this.map, x, z)) return 1; // (in the water: every step a splash)
    return M.inside(this.map, c, r) ? this.map.damp[r * this.map.cols + c] : 0;
  },

  hiderFlags() {
    const p = this.p;
    const now = this.ctx.serverNow();
    const light = this.flashOn && p.battery > 0 && now >= this.flashOutUntil;
    return (light ? 1 : 0) | (p.crouch ? 2 : 0) | (p.running && p.moving ? 4 : 0) | (p.moving ? 8 : 0) | (this.laserOn && !(this.mine && this.mine.obj) ? 16 : 0)
      | (this.adsT > 0.5 ? 32 : 0) | (this.reloadUntil > now ? 64 : 0) | (this.placing ? 128 : 0);
  },

  /**
   * The Other Side: the mirror your use key takes you through, as a target ({ kind: 'mirror', m, left: s till it will
   * again, 0: now }), or null. The same rule as the server's (events.js useMirror; engine/events.js mirrorNear).
   */
  mirrorHere() {
    if (this.eventId !== 'otherside' || !this.mirrorSpots || this.status !== 'alive' || this.inParcel() || this.ctx.serverNow() < (this.dazedUntil || 0)) return null;
    const m = mirrorNear(this.mirrorSpots, this.p.pos[0], this.p.pos[2]);
    return m ? { kind: 'mirror', m, left: Math.max(0, Math.ceil(((this.mirrorAt || 0) - this.ctx.serverNow()) / 1000)) } : null;
  },

  /** What the prompt says at a mirror (Fun mode: the gloomy side). */
  mirrorText(t, key) {
    if (t.left) return `🪞 The mirror will take you again in ${t.left} s`;
    return `${key}: 🪞 Step through the mirror (${this.mySide ? 'back to your own side' : this.fun ? 'to the gloomy side' : 'to the rotted side'})`;
  },

  /**
   * Shrunk: the mouse hole you're at (this.holeNear, for the prompt: anywhere in its catch zone, engine/events.js
   * holeAt, the same rule as the server's), and walking into it: SHRUNK.hole.push ms of moving into the wall there
   * (anything within about 75° of straight at it, so coming at it at an angle or sliding along the wall still takes
   * you; a wobble counts it down, not back to nothing) and you're through. Your use key there does it at once (interact).
   */
  holePush(wx, wz, dt, now) {
    const S = SHRUNK.hole;
    const z = this.crawl ? null : this.holeZone();
    this.holeNear = z ? z.o : null;
    const sp = Math.hypot(wx, wz);
    const into = Boolean(z) && sp > 0.05 && (wx * z.n[0] + wz * z.n[1]) / sp > S.cos;
    this.pushT = into ? (this.pushT || 0) + dt * 1000 : Math.max(0, (this.pushT || 0) - dt * 2000);
    if (into && this.pushT >= S.push) this.holeGo(z.o, now);
  },

  /** Shrunk: the hole whose catch zone you're in (holeAt), or null. */
  holeZone() {
    if (!this.holes || this.eventId !== 'shrunk' || this.status !== 'alive') return null;
    return holeAt(this.holes, this.p.pos[0], this.p.pos[2], 0, (o) => M.wallAt(this.map, o.c, o.r, o.d)); // (its wall's come down: no hole)
  },

  /** Shrunk: through this hole (walked into, or the use key). The server decides (events.js holeCrawl) and says why not. */
  holeGo(o, now = this.ctx.serverNow()) {
    if (now < (this.holeSentAt || 0) || now < (this.crawlAgain || 0) || this.crawl) return;
    this.holeSentAt = now + 400;
    this.ctx.send('hole', { i: o.i });
  },

  /** Shrunk: where you are while you crawl through a mouse hole (null when you're not): the server's tp puts you out. */
  crawlPos(now) {
    const C = this.crawl;
    if (!C) return null;
    const u = clamp((now - C.at) / Math.max(1, C.until - C.at), 0, 1);
    if ((u >= 1 && this.tpSeq !== C.s) || now > C.until + 3000) { this.crawl = null; return null; } // (out: the tp's come)
    return [C.from[0] + (C.to[0] - C.from[0]) * u, C.from[1] + (C.to[1] - C.from[1]) * u];
  },

  /** Shrunk: what the prompt says at a mouse hole. */
  holePrompt() {
    if (this.crawl) return '🐭 Crawling through the wall…';
    if (!this.holeNear) return '';
    const left = Math.ceil(((this.crawlAgain || 0) - this.ctx.serverNow()) / 1000);
    if (left > 0) return `🐭 Catching your breath: the holes take you through again in ${left} s`;
    return `${this.keyHint('hider', 'use')}: 🐭 Crawl through the mouse hole (or just walk into it) · ${this.keyHint('hider', 'crouch')} here: hide in it`;
  },

  /** Shrunk: how big the hiders are (1: as ever). */
  tinyK() { return this.eventId === 'shrunk' ? SHRUNK.scale : 1; },

  hiderCamera(dt) {
    const p = this.p;
    const target = (this.inParcel() ? 0.42 : p.crouch ? M.CROUCH_EYE : M.EYE) * this.tinyK(); // (in his parcel: looking out of its hand hole. Shrunk: tiny)
    p.eye += (target - p.eye) * Math.min(1, dt * 8);
    // your head as you walk, like anyone's: down as each foot lands, up again mid-stride, over a little toward
    // the foot you're on (so side to side, a step each way), with a slight roll and a nod at each footfall.
    // Running: bigger, with a jolt when a foot lands. Crouching: lower and more side to side. Less when aiming.
    const speed = Math.hypot(p.vel[0], p.vel[1]);
    const scale = BOB[this.prefs.bob] ?? 1;
    const run = p.running ? 1 : 0;
    const gait = run ? 1 : p.crouch ? 0.6 : 0.85;
    const want = p.moving ? Math.min(1, speed / (run ? 3.7 : p.crouch ? 0.95 : 1.75)) * gait * scale * (1 - this.adsT * 0.7) : 0;
    this.bob += (want - this.bob) * Math.min(1, dt * 7);
    const f = p.phase - Math.floor(p.phase);
    const up = -Math.cos(f * Math.PI * 2); // −1 as the foot lands, +1 mid-stride
    const side = Math.sin(p.phase * Math.PI); // toward one foot, then the other
    const bobY = ((0.032 + run * 0.026) * up - run * 0.016 * Math.exp(-f * 9)) * this.bob + Math.sin(this.time * 1.7) * 0.004 * scale;
    const bobX = side * (0.028 + run * 0.01 + (p.crouch ? 0.014 : 0)) * this.bob;
    const nod = Math.max(0, -up) * (0.01 + run * 0.012) * this.bob;
    const roll = side * (0.012 + run * 0.006) * this.bob;
    const rx = Math.cos(p.yaw); const rz = -Math.sin(p.yaw);
    const eye = [p.pos[0] + rx * bobX, p.pos[1] + p.eye + bobY, p.pos[2] + rz * bobX];
    const g = this.myGun();
    // (a magnified scope: most of its zoom comes in once you're looking through it (the scope's view is up at 0.92),
    // not on the way up, when it only blew the back of the scope up to fill the screen)
    const mag = g.sight === 'scope' || g.sight === 'sniper';
    const zoomK = !mag ? this.adsT : this.adsT < 0.92 ? this.adsT * 0.35 : 0.322 + ((this.adsT - 0.92) / 0.08) * 0.678;
    const fov = this.prefs.fov * (1 - zoomK * g.zoom) * (1 + this.lowerT * 0.06);
    if (this.gunView) {
      const now = this.ctx.serverNow();
      const rl = this.reloadUntil > now ? Math.sin(clamp(1 - (this.reloadUntil - now) / g.reloadMs, 0, 1) * Math.PI) * (g.shells ? 0.35 : g.mode === 'bolt' ? 0.45 : 1) : 0;
      // the gun lags your head a little
      const fire = this.rpgWind ? clamp((now - this.rpgWind.at) / g.fireMs, 0, 1) : -1; // (the launcher's second)
      const punch = now - this.meleeAt < MELEE.ms ? (now - this.meleeAt) / MELEE.ms : -1;
      this.gunView.reloadK = this.reloadUntil > now && !g.shells ? clamp(1 - (this.reloadUntil - now) / g.reloadMs, 0, 1) : -1; // (the magazine drops out)
      this.gunView.crouch = this.p.crouch;
      this.gunView.pose(this.adsT, this.kick, [-bobX * 0.35, -bobY * 0.45], [this.sway[0] * 0.6, this.sway[1] * 0.6], rl, this.lowerT, fire, punch);
      // (through a scope you see the scope, not the gun; over iron sights you see the gun)
      const scoped = g.sight === 'scope' || g.sight === 'sniper' || g.sight === 'holo' || g.sight === 'reddot' || g.sight === 'prism';
      this.gunView.root.visible = this.status === 'alive' && !this.dying && !(scoped && this.adsT >= 0.93) && !this.inParcel() && !this.snowHides(); // (the snowballs out: gearfx.js)
    }
    // stunned (his swat, a blast): your head swims
    const tNow = this.ctx.serverNow();
    const dz = tNow < (this.dazedUntil || 0) ? clamp((this.dazedUntil - tNow) / 2500, 0, 1) : 0;
    const swim = [Math.sin(this.time * 2.1) * 0.05 * dz, Math.sin(this.time * 1.6 + 1) * 0.035 * dz];
    return { eye, yaw: p.yaw + this.sway[0] + swim[0], pitch: p.pitch + this.sway[1] + this.recoil - nod + swim[1], fov, roll: roll + Math.sin(this.time * 2.7) * 0.09 * dz };
  },

  // ------------------------------------------------------------ the rifle
  aimDir(spread = 0) {
    const yaw = this.viewYaw; const pitch = this.viewPitch;
    const d = lookDir(yaw, pitch);
    if (!spread) return d;
    const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * spread;
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)];
    const out = d.map((v, i) => v + right[i] * Math.cos(a) * r + up[i] * Math.sin(a) * r);
    const l = Math.hypot(...out);
    return out.map((v) => v / l);
  },

  /**
   * The secondary key: down, the sidearm comes out (or goes back). A grenade (Part 2) aims while it's held and is
   * thrown when it's let go: secfx in grenadefx.js, if there.
   */
  secKey(down) {
    const S = this.mine && this.mine.sec;
    if (!S) { if (down) this.message('No secondary. Pick one in 🧬 Upgrade Development (Secondaries).', 1800); return; }
    if (S.nade) { if (this.nadeKey) this.nadeKey(down); return; }
    if (!down) return;
    this.ads = false;
    this.ctx.send('swap', {});
  },

  /** One shot (held: an automatic's next round, so an empty magazine just clicks). */
  shoot(held = false) {
    const now = this.ctx.serverNow();
    const me = this.mine || {};
    const g = this.myGun();
    if (this.terrorUntil > now || now < (this.dazedUntil || 0) || this.ride || g.mode === 'flame' || g.mode === 'accel') return; // (the flamethrower sprays, the Accelerator winds up: flamefx.js, accelfx.js)
    if (this.shieldOn() || this.inParcel() || this.hackOpen) { if (!held && now - (this.fullAt || 0) > 1500) { this.fullAt = now; this.message(this.shieldOn() ? `Your shield's up: lower it (${this.keyHint('hider', 'gear')}) to shoot.` : this.inParcel() ? 'Not from in here.' : 'Not while the laptop\'s open.', 1500); } return; }
    if (g.mode === 'orbital') { this.callStrike(now); return; }
    if (this.reloadUntil > now) { if (g.shells && (me.ammo ?? 0) > 0) this.reloadUntil = 0; else return; }
    if (me.sec && me.sec.draw > now) return; // (still drawing after a swap: the server won't let it go off)
    if (this.snowHides()) return; // (the snowballs in your hand: a click throws: gearfx.js snowTrigger)
    if (now - this.shotAt < g.fireMs * 0.92) return;
    if ((me.ammo ?? 0) <= 0) {
      if (now - (this.dryAt || 0) > 300) { this.dryAt = now; this.audio.dryFire(); }
      if ((me.reserve ?? 0) > 0) this.reload(); else if (!held) this.message('Out of ammo.', 1400);
      if (held) this.trigger = false;
      return;
    }
    if (g.mode === 'rpg' && !this.rpgGo) {
      // the trigger pull: it heaves onto your shoulder and winds up, and goes off windMs later (hiderUpdate)
      if (this.rpgWind) return;
      this.rpgWind = { at: now, fired: false };
      this.shotAt = now; this.wantShot = 0;
      if (this.audio) this.audio.rpgWind();
      return;
    }
    if (this.rpgWind) this.rpgWind.went = true;
    this.shotAt = now;
    this.wantShot = 0;
    me.ammo--;
    const aiming = this.adsT > 0.9;
    const dir = this.aimDir(this.spreadNow + this.bloom);
    const n = g.pellets || 1;
    const dirs = n > 1 ? pelletDirs(dir, n, aiming ? g.spread[2] : g.spread[0]) : [dir];
    this.bloom = Math.min(g.bloom[2], this.bloom + (aiming ? g.bloom[1] : g.bloom[0]));
    this.ctx.send('shoot', n > 1 ? { d: dir, ds: dirs } : { d: dir }); this.warAttacked(); // (Warzone: that ends your protection: warzonefx.js)
    // what you see right away (the server decides what it hit)
    const eye = [this.p.pos[0], this.p.pos[1] + ((this.p.crouch ? M.CROUCH_EYE : M.EYE) - 0.06) * this.tinyK(), this.p.pos[2]];
    const from = this.gunView ? this.worldOf(this.gunView.rifle.muzzle) : eye;
    for (const pd of g.mode === 'rpg' ? [] : dirs) { // (a rocket: the server says where it flies: tntfx.js onRocket)
      const thru = []; // (where it went through him on its way: an arm, a leg, his body)
      const t = this.localHit(eye, pd, 70, thru);
      const end = eye.map((c, i) => c + pd[i] * t);
      this.addTracer(from, end, true, g.id);
      for (const tt of thru) this.addSparks(eye.map((c, i) => c + pd[i] * tt), 5, this.sparkMat);
      this.addImpact(end, pd);
      if (this.gunView && this.gunView.rifle.skin === 'candy') this.festiveSparkle(end, pd); // (the Candy Cane carbine: skinfx.js)
    }
    this.muzzleFlash(from, true, g.id, g.flash || 1);
    if (this.myGear().id === 'silencer' || (g.id !== 'pistol' && g.kit && /^supp/.test(g.kit.muzzle))) this.audio.silencedShot(null, 0, g.id); else this.audio.gunshot(null, 0, g.id); // (a silencer, or a suppressor on it: a cough, not a bang)
    if (this.gunView) this.gunView.motion.shot();
    this.kick = g.mode === 'spin' ? 0.3 : g.mode === 'auto' ? 0.55 : g.id === 'pistol' ? 0.6 : 1;
    this.shake = Math.max(this.shake, { sniper: 0.32, shotgun: 0.28, revolver: 0.2, minigun: 0.06, rpg: 0.9 }[g.id] || 0.1);
    // the barrel climbs: most of it settles back by itself, the rest is yours to pull down
    const climb = (aiming ? g.climb[1] : g.climb[0]) * (this.p.crouch ? g.steady || 1 : 1);
    this.recoil = Math.min(0.2, this.recoil + climb * 0.7);
    this.p.pitch = clamp(this.p.pitch + climb * 0.3, -1.45, 1.45);
    this.p.yaw += (Math.random() - 0.5) * 0.01 * Math.max(0.5, climb / 0.026);
    // empty: a magazine goes in (a bolt action chambers the next round itself)
    if (me.ammo === 0 && (me.reserve ?? 0) > 0 && g.mode !== 'bolt' && g.mode !== 'rpg') setTimeout(() => this.reload(), 250);
  },

  /**
   * The quick melee (the melee key): a punch, or a shoulder with your hands full, at whatever of him is right in front
   * of you. The server decides if it landed (an eighth of his health: MELEE); the swing's yours straight away.
   */
  melee() {
    const now = this.ctx.serverNow();
    if (this.status !== 'alive' || this.dying || now < (this.dazedUntil || 0) || this.terrorUntil > now || this.ride || this.knock || this.inParcel() || this.rpgWind) return;
    if (now - this.meleeAt < MELEE.cd) return;
    this.meleeAt = now;
    this.ads = false;
    this.ctx.send('melee', { yaw: this.viewYaw }); this.warAttacked();
    this.shake = Math.max(this.shake, 0.12);
  },

  /** The orbital strike cannon: paint where you're looking (the server says where it lands, and when). */
  callStrike(now) {
    const g = this.myGun();
    const ready = (this.mine && this.mine.uplink) || 0;
    if (now < ready) return; // (a moment between clicks: no recharge to speak of)
    const dir = this.aimDir(0);
    this.ctx.send('shoot', { d: dir }); this.warAttacked();
    this.shotAt = now;
    if (this.mine) this.mine.uplink = now + g.fireMs; // (the server says for sure in a moment)
    // the designator: a cyan line to the spot
    const eye = [this.p.pos[0], this.p.pos[1] + ((this.p.crouch ? M.CROUCH_EYE : M.EYE) - 0.06) * this.tinyK(), this.p.pos[2]];
    const from = this.gunView ? this.worldOf(this.gunView.rifle.muzzle) : eye;
    const t = this.localHit(eye, dir, 90);
    this.addTracer(from, eye.map((c, i) => c + dir[i] * t), true, 'orbital');
    if (this.gunView) this.gunView.motion.shot();
    this.kick = 0.5;
    this.recoil = Math.min(0.2, this.recoil + 0.02);
  },

  /**
   * Where your rifle points, for its laser and its flashlight. Normally at what you're aiming at (the laser is
   * zeroed to the crosshair); while the rifle's down (sprinting, reloading) along the barrel, at the floor.
   * Returns { from (the laser), light (the flashlight), dir }.
   */
  gunAim() {
    const T = this.T;
    const r = this.gunView.rifle;
    const from = this.worldOf(r.laserTip);
    const light = this.worldOf(r.lightTip);
    const q = r.group.getWorldQuaternion(this.tmpQ || (this.tmpQ = new T.Quaternion()));
    const barrel = (this.tmpB || (this.tmpB = new T.Vector3())).set(0, 0, -1).applyQuaternion(q);
    const eye = this.viewEye; const aim = lookDir(this.viewYaw, this.viewPitch);
    const at = Math.min(40, this.localHit(eye, aim, 40));
    const conv = [eye[0] + aim[0] * at - from[0], eye[1] + aim[1] * at - from[1], eye[2] + aim[2] * at - from[2]];
    const cl = Math.hypot(...conv) || 1;
    const now = this.ctx.serverNow();
    const k = clamp(Math.max(this.lowerT, this.reloadUntil > now ? 1 : 0), 0, 1);
    const d = [conv[0] / cl * (1 - k) + barrel.x * k, conv[1] / cl * (1 - k) + barrel.y * k, conv[2] / cl * (1 - k) + barrel.z * k];
    const l = Math.hypot(...d) || 1;
    return { from, light, dir: d.map((x) => x / l) };
  },

  /**
   * How far a shot from here goes before something stops it (walls, blocks, him, his ghosts). thru: an array for a
   * bullet, which goes through his limbs and body to his head (see hitParts).
   */
  localHit(eye, dir, far, thru = null) {
    let t = M.raycast3(this.map, eye, dir, far, this.blockMap());
    const ob = this.objs && this.objRay(eye, dir, t); // (an object in the way stops it: objectsfx.js)
    if (ob) t = ob.t;
    const best = this.hitParts(eye, dir, t, thru);
    return best == null ? t : best;
  },

  reload() {
    const me = this.mine || {};
    const g = this.myGun();
    const now = this.ctx.serverNow();
    if (this.status !== 'alive' || this.reloadUntil > now || g.mag == null || (me.ammo ?? 0) >= g.mag || (me.reserve ?? 0) <= 0 || this.shieldOn() || this.inParcel() || this.hackOpen) return;
    this.reloadUntil = now + g.reloadMs;
    this.ads = false;
    this.trigger = false;
    this.ctx.send('reload', {});
    this.audio.reloadGun(g.id);
  },

  /** G (or whatever throws it): a stick of dynamite where you're looking (if you've found any). */
  throwTnt() {
    const now = this.ctx.serverNow();
    if (!((this.mine && this.mine.tnt) > 0)) return;
    if (now < (this.dazedUntil || 0) || now - (this.tntAt || 0) < 700 || this.shieldOn() || this.inParcel() || this.hackOpen) return;
    this.tntAt = now;
    this.ctx.send('throw', { d: lookDir(this.viewYaw, this.viewPitch) }); this.warAttacked();
  },

  toggleLaser() {
    if (!this.laserOn && this.myGun().beam === 'none') { this.message('No laser on this gun (the Gunsmith took it off).', 1600); return; }
    this.laserOn = !this.laserOn;
    this.audio.beep(this.laserOn);
  },

  toggleFlash() {
    if (this.p.battery <= 0) { this.message('The battery is dead. Find another.', 1800); this.audio.click(null); return; }
    this.flashOn = !this.flashOn;
    this.audio.click(null);
  },

  ping() {
    const eye = this.viewEye; const dir = this.aimDir(0);
    const t = Math.min(40, this.localHit(eye, dir, 40));
    const pt = eye.map((c, i) => c + dir[i] * Math.max(0.5, t - 0.2));
    const onHim = this.vs.some((H) => H.v && H.vr && H.v.st !== 'box' && !H.v.hid && Math.hypot(pt[0] - H.vr.x, pt[2] - H.vr.z) < 3);
    this.ctx.send('ping', { x: pt[0], y: pt[1], z: pt[2], kind: onHim ? 'verity' : 'here' });
  },

  // -------------------------------------------------------------- things
  /** What's under the crosshair, within reach: an item, a breaker, one of your blocks, or nothing. */
  updateTarget() {
    const T = this.T;
    if (!this.interact3) { this.target = null; return; }
    this.raycaster.set(this.camera.position, new T.Vector3(...lookDir(this.viewYaw, this.viewPitch)));
    this.raycaster.far = M.REACH + 0.5;
    const hits = this.raycaster.intersectObjects(this.interact3, true);
    let t = null;
    for (const hit of hits) {
      let o = hit.object;
      while (o && !o.userData.kind) o = o.parent;
      if (!o) continue;
      // a wall in front of it?
      const wall = M.raycast3(this.map, [this.camera.position.x, this.camera.position.y, this.camera.position.z], lookDir(this.viewYaw, this.viewPitch), hit.distance + 0.05, null);
      if (wall < hit.distance - (o.userData.kind === 'vaultDoor' || o.userData.kind === 'liftDoors' ? 0.45 : 0.1)) break; // (the vault's door, and the elevator's jammed ones, are walls of their own: they stand just proud of them)
      t = { ...o.userData, dist: hit.distance };
      break;
    }
    // near enough to an item on the floor counts too (they're small); and his parcels
    if (!t) {
      let best = null; let bd = 1.6;
      for (const [id, it] of this.items) {
        const d = Math.hypot(it.x - this.p.pos[0], it.z - this.p.pos[2]);
        if (d < bd) { bd = d; best = { kind: 'item', id, item: it.kind }; }
      }
      if (!best && this.parcelFx) {
        const P = this.parcelFx.nearest(this.p.pos[0], this.p.pos[2], 1.7);
        if (P) best = { kind: 'parcel', id: P.id };
      }
      t = best;
    }
    // with someone's brain, right by their body: bringing them back comes first
    const carrying = this.mine && this.mine.brain;
    if (carrying) {
      const r = this.remotes.get(carrying);
      if (r && r.t.s === 'eaten' && Math.hypot(r.cur[0] - this.p.pos[0], r.cur[2] - this.p.pos[2]) < M.REACH) t = { kind: 'body', id: carrying };
    }
    // (a parcel's only in reach when you're close enough to it, not just looking at it)
    if (t && t.kind === 'parcel' && this.parcelFx) {
      const P = this.parcelFx.live.get(t.id);
      if (!P || Math.hypot(P.x - this.p.pos[0], P.z - this.p.pos[2]) > ((this.state.rules && this.state.rules.open) || 2.8) - 0.25) t = null;
    }
    // (The Other Side: a mirror in reach comes before anything lying about; only a breaker, a body and the like beat it)
    const mir = this.mirrorHere();
    if (mir && (!t || ['item', 'parcel', 'block'].includes(t.kind))) t = mir;
    // (Shrunk: a mouse hole you're at comes before anything lying about: your use key takes you through)
    const hz = this.eventId === 'shrunk' && !this.crawl && !this.inParcel() ? this.holeZone() : null;
    if (hz && (!t || ['item', 'parcel', 'block'].includes(t.kind))) t = { kind: 'hole', o: hz.o };
    this.target = t;
    let text = '';
    if (t) {
      const key = this.keyHint('hider', 'use');
      if (t.kind === 'item' && t.item === 'brain') {
        const it = this.items.get(t.id);
        text = !it ? '' : carrying ? "You're already carrying a brain" : `${key}: Pick up ${this.nameOf(it.owner)}'s brain`;
      } else if (t.kind === 'item' && t.item === 'part') {
        const it = this.items.get(t.id); const mine = this.mine && this.mine.part;
        text = !it || !PARTS[it.part] ? '' : mine ? `You're carrying ${theName(mine)} already (${this.keyHint('hider', 'drop')}: put it down)` : `${key}: Pick up ${PARTS[it.part].icon} ${theName(it.part)} (the elevator needs it)`;
      } else if (t.kind === 'item') text = { ammo: `${key}: Take the ammo`, water: `${key}: Take the almond water`, battery: `${key}: Take the battery`, blocks: `${key}: Take the boxes (+2 blocks)`, tnt: `${key}: Take the TNT`, present: `${key}: 🎁 Open the present (+$${(this.items.get(t.id) || {}).amount || 0})` }[t.item] || '';
      else if (t.kind === 'liftDoors') text = this.liftJammed ? (this.inCarNow(0) ? `Hold ${key}: 🛗 Pry the doors open` : '') : '';
      else if (t.kind === 'liftPanel') {
        const left = this.partsLeft(); const mine = this.mine && this.mine.part;
        text = !left.length ? '🔧 Every part is in' : mine && left.includes(mine) ? `Hold ${key}: 🔧 Fit ${PARTS[mine].icon} ${theName(mine)}` : `🔧 It still needs: ${left.map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(' · ')}`;
      } else if (t.kind === 'liftButton') {
        const left = this.partsLeft();
        text = this.liftJammed ? '🛗 Pry the doors open first' : !this.exitOpen ? `🛗 It won't go yet: ${left.length} part${left.length === 1 ? '' : 's'} still needed` : this.liftCalled ? '🛗 Pressed: it goes as soon as everyone still alive is in' : `${key}: 🛗 Press the button (up to floor 3)`;
      }
      else if (t.kind === 'body') text = `Hold ${key}: Bring ${this.nameOf(t.id)} back`;
      else if (t.kind === 'mirror') text = this.mirrorText(t, key);
      else if (t.kind === 'hole') text = this.holePrompt();
      else if (t.kind === 'breaker') {
        const st = this.breakerState[t.id] || {};
        const job = this.state && this.state.breakerMode === 'task';
        const what = st.vault ? "the vault's lock" : 'the breaker';
        text = st.broken ? `Hold ${key}: 🔧 Fix the breaker (he smashed it)`
          : st.done ? (st.vault ? 'This vault lock is open' : 'This breaker is on') : job ? `${key}: Switch on ${what} (${st.task === 'lever' ? 'throw the switch' : 'wire it up'})` : `Hold ${key}: Switch on ${what}`;
      } else if (t.kind === 'nuke') {
        const P = this.press;
        text = this.nukeT ? (this.nukeT.done ? '' : "☢️ It's on its way. RUN.")
          : `Hold ${key}: ☢️ Launch the nuke (${P.need === 1 ? 'one of you' : `${P.need} of you at once`}${P.have ? `: ${P.have} on it` : ''})`;
      } else if (t.kind === 'vaultDoor') {
        const vt = this.map.vault; const left = this.switchesLeft(); const D = this.doorT;
        text = !vt || vt.open ? '' : left ? `${key}: ☢️ The vault door (locked: ${left} switch${left === 1 ? '' : 'es'} still off)`
          : D && D.working && D.by !== this.ctx.me ? `☢️ ${this.nameOf(D.by)} is opening it…` : `Hold ${key}: ☢️ Open the vault (10 seconds)`;
      } else if (t.kind === 'block') text = t.by === this.ctx.me ? `${key}: Pick your boxes back up` : `${key}: Pick up the boxes${this.nameOf(t.by) ? ` (${this.nameOf(t.by)}'s)` : ''}`; // (anyone's)
      else if (t.kind === 'parcel') text = `${key}: Open the parcel${this.myGear().id === 'parcels' ? ` · ${this.keyHint('hider', 'gear')}: 📫 Climb in` : ''}`;
    }
    const cashT = this.cash ? this.cashPrompt() : ''; // (Cashout: the vault, the cash box, the cashout come first: cashoutfx.js)
    if (cashT) text = cashT;
    const objText = this.objPrompt(Boolean(text)); // (an object: what V does with it: objectsfx.js)
    if (objText && t && t.kind === 'mirror' && this.mine && this.mine.obj) text = `${text} · ${objText}`; // (carrying something: the mirror still takes you)
    else if (objText && (!text || (this.mine && this.mine.obj))) text = objText;
    if (this.placing) text = this.placeOk ? (this.touchHints() ? 'Tap ✅: Put the block here · 📦 again: cancel' : `Click: Put the block here · ${this.keyHint('hider', 'block')} / ${this.keyHint('hider', 'aim')}: cancel`) : (this.placeWhy || "Can't put it there");
    if (this.holding) {
      const st = this.breakerState[this.holding] || {};
      text = `${st.broken ? 'Fixing it' : 'Switching it on'}… ${Math.round((st.p || 0) * 100)}%`;
    }
    if (this.reviving) text = `Bringing ${this.nameOf(this.reviving)} back… ${Math.round((this.reviveP || 0) * 100)}%`;
    if (this.arming) {
      const P = this.press; const short = P.need - Math.max(1, P.have);
      text = short > 0 ? `☢️ Holding the button: ${short} more ${short === 1 ? 'person' : 'people'} needed (${Math.max(1, P.have)}/${P.need})` : `☢️ Launching… ${Math.round(this.pressP() * 100)}% (${P.have}/${P.need})`;
    }
    if (this.opening) text = `☢️ Opening the vault… ${Math.round(this.doorP() * 100)}%`;
    if (this.prying) text = `🛗 Prying the doors open… ${Math.round((this.pryP || 0) * 100)}%`;
    if (this.fitting) text = `🔧 Fitting ${theName(this.mine && this.mine.part)}… ${Math.round((this.fitP || 0) * 100)}%`;
    if (this.inParcel()) text = `📫 In his parcel: he can't see you · ${this.keyHint('hider', 'gear')}: climb out`;
    if (this.gearHold) text = '💻 Opening the laptop…';
    if (!text) text = this.liftPrompt(); // (in the elevator: who it's waiting for)
    if (!text && this.holes) text = this.holePrompt(); // (Shrunk: at a mouse hole)
    // swatted: mash to get up (the ring fills as you get closer to standing)
    const G = this.getUp; const tNow = this.ctx.serverNow();
    const mash = Boolean(G && tNow < (this.dazedUntil || 0));
    if (mash) text = `💫 Mash ${this.keyHint('hider', 'getup')} to get up!`;
    this.setText(this.el.prompt, text);
    this.el.prompt.classList.toggle('on', Boolean(text));
    this.el.prompt.classList.toggle('mash', mash);
    if (mash && G.bump) { this.el.prompt.style.transform = `translateX(-50%) scale(${1 + 0.12 * G.bump})`; G.bump = Math.max(0, G.bump - 0.2); } else this.el.prompt.style.transform = '';
    const ring = this.el.ring;
    if (mash) {
      ring.style.setProperty('--p', `${clamp((tNow - G.from) / Math.max(1, this.dazedUntil - G.from), 0, 1) * 360}deg`);
      ring.classList.add('on');
    } else if (this.holding || this.reviving || this.arming || this.opening || this.prying || this.fitting) {
      const pr = this.prying ? this.pryP || 0 : this.fitting ? this.fitP || 0 : this.opening ? this.doorP() : this.arming ? this.pressP() : this.reviving ? this.reviveP || 0 : (this.breakerState[this.holding] || {}).p || 0;
      ring.style.setProperty('--p', `${clamp(pr, 0, 1) * 360}deg`);
      ring.classList.add('on');
    } else ring.classList.remove('on');
  },

  interact() {
    const t = this.target;
    if (this.cash && this.cashUse()) return; // (Cashout: cashoutfx.js)
    if (!t) return;
    if (t.kind === 'mirror') { if (!t.left) this.ctx.send('mirror', {}); return; } // (The Other Side: through it: mirrorHere)
    if (t.kind === 'hole') { const left = Math.ceil(((this.crawlAgain || 0) - this.ctx.serverNow()) / 1000); if (left > 0) this.message(`🐭 Catching your breath: ${left} s`, 1200); else this.holeGo(t.o); return; } // (Shrunk: through it at once)
    if (t.kind === 'item') this.ctx.send('pickup', { id: t.id });
    else if (t.kind === 'breaker') {
      const st = this.breakerState[t.id] || {};
      if (st.done) return;
      // with more than one person playing, it's a job on the screen (tasks.js); on your own, hold E (and fixing one
      // he smashed is always holding E)
      if (this.state && this.state.breakerMode === 'task' && !st.broken) { this.openTask(t.id, st.task || (st.vault ? 'lever' : 'wires')); return; }
      this.holding = t.id;
      this.p.vel = [0, 0]; // (stop dead: no sliding off it)
      this.ctx.send('breaker', { id: t.id, on: true });
    } else if (t.kind === 'block') this.ctx.send('reclaim', { c: t.c, r: t.r }); // (anyone's)
    else if (t.kind === 'nuke') this.pressNuke();
    else if (t.kind === 'vaultDoor') this.pressDoor();
    else if (t.kind === 'parcel') this.ctx.send('open', { id: t.id });
    else if (t.kind === 'liftDoors' && this.liftJammed && !this.prying) { this.prying = true; this.p.vel = [0, 0]; this.ctx.send('pry', { on: true }); } // (floor 2: held)
    else if (t.kind === 'liftPanel' && !this.fitting) {
      if (this.mine && this.mine.part) { this.fitting = true; this.fitP = 0; this.p.vel = [0, 0]; this.ctx.send('fit', { on: true }); } else this.ctx.send('fit', { on: true }); // (with nothing: the server says what it needs)
    } else if (t.kind === 'liftButton') this.ctx.send('liftGo', {});
    else if (t.kind === 'body' && !this.reviving) {
      this.reviving = t.id;
      this.reviveP = 0;
      this.p.vel = [0, 0];
      this.ctx.send('revive', { id: t.id, on: true });
    }
  },

  /** Floor 2: let go of the jammed doors, or the panel. */
  releasePry() { if (this.prying) { this.ctx.send('pry', { on: false }); this.prying = false; } },

  releaseFit() { if (this.fitting) { this.ctx.send('fit', { on: false }); this.fitting = false; this.fitP = 0; } },

  /** Let go of E: stop switching on a breaker, or bringing someone back. */
  releaseBreaker() {
    this.releaseNuke();
    this.releaseDoor();
    this.releasePry();
    this.releaseFit();
    if (this.reviving) { this.ctx.send('revive', { id: this.reviving, on: false }); this.reviving = null; this.reviveP = 0; }
    if (!this.holding) return;
    this.ctx.send('breaker', { id: this.holding, on: false });
    this.holding = null;
  },

  // ------------------------------------------------------------- blocks
  togglePlace() {
    if (!this.placing && ((this.mine && this.mine.blocks) || 0) <= 0) { this.message('No blocks left. Find flat-packed boxes, or pick some back up.', 2200); return; }
    this.placing = !this.placing;
    this.ads = false;
  },

  /** Where the block would go: the cell you're looking at, next to yours. */
  updatePlace() {
    const T = this.T;
    const map = this.map;
    const p = this.p;
    const f = lookDir(p.yaw);
    let c = M.cellOf(p.pos[0] + f[0] * 2.3); let r = M.cellOf(p.pos[2] + f[2] * 2.3);
    const myC = M.cellOf(p.pos[0]); const myR = M.cellOf(p.pos[2]);
    if (c === myC && r === myR) { c = M.cellOf(p.pos[0] + f[0] * 3.4); r = M.cellOf(p.pos[2] + f[2] * 3.4); }
    let why = null;
    if (!M.inside(map, c, r)) why = 'Not there.';
    else {
      const id = M.cellId(map, c, r);
      const rc = M.blockRect(c, r);
      const touches = (x, z, rad) => x + rad > rc[0] && x - rad < rc[2] && z + rad > rc[1] && z - rad < rc[3];
      if (this.blocks.has(id)) why = "There's already a block there.";
      else if (touches(p.pos[0], p.pos[2], M.HIDER_R)) why = "You're standing there.";
      else if (map.lift && map.lift.c === c && map.lift.r === r) why = 'Not in the elevator.';
      else if (map.exit && map.exit.c === c && map.exit.r === r) why = map.exit.lift ? 'Not in front of the elevator.' : 'Not in front of the exit.';
      else if (map.breakers.some((b) => b.c === c && b.r === r)) why = 'Not on top of a breaker.';
      else if (this.parcelFx && [...this.parcelFx.live.values()].some((P) => touches(P.x, P.z, 0.31))) why = "There's a parcel there.";
      else if (this.vs.some((H) => H.vr && H.v && H.v.st !== 'box' && !H.v.hid && !['gone', 'nuked'].includes(H.v.st) && touches(H.vr.x, H.vr.z, H.v.form === 'ball' ? 0.4 : 1.2))) why = "He's right there.";
      else if ([...this.items.values()].some((it) => touches(it.x, it.z, 0.1))) why = "There's something on the floor there.";
      else if ([...this.remotes.values()].some((o) => o.t.s === 'alive' && touches(o.cur[0], o.cur[2], M.HIDER_R))) why = 'Someone is standing there.';
      else if (!M.los(map, [p.pos[0], p.pos[2]], [M.center(c), M.center(r)], null) && Math.hypot(M.center(c) - p.pos[0], M.center(r) - p.pos[2]) > 2) why = "You can't reach round the wall.";
    }
    this.placeCell = [c, r];
    this.placeOk = !why;
    this.placeWhy = why;
    if (!this.placeMesh) {
      this.placeMat = new T.MeshBasicMaterial({ color: 0x40ff70, transparent: true, opacity: 0.22, depthWrite: false });
      this.placeMesh = new T.Mesh(new T.BoxGeometry(2.16, M.BLOCK_H, 2.16), this.placeMat);
      const edges = new T.LineSegments(new T.EdgesGeometry(this.placeMesh.geometry), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
      this.placeMesh.add(edges);
      this.scene.add(this.placeMesh);
    }
    this.placeMesh.visible = M.inside(map, c, r);
    this.placeMesh.position.set(M.center(c), M.BLOCK_H / 2, M.center(r));
    this.placeMat.color.setHex(this.placeOk ? 0x40ff70 : 0xff4030);
    this.placeMat.opacity = 0.16 + Math.sin(this.time * 6) * 0.05;
  },

  placeBlock() {
    if (!this.placeOk || !this.placeCell) { this.audio.dryFire(); return; }
    this.ctx.send('place', { c: this.placeCell[0], r: this.placeCell[1] });
    this.placing = false;
  },
};
