// Run from Verity — the hiders' abilities in the browser (mixed into the game class: `this` is the game). What each
// one is and its numbers: engine/gear.js; the server decides everything (server/games/runfromverity/gear.js) and this
// only shows it: your ability key (H) and the goggles' key (N), night vision (a post effect and the exposure: no
// extra lights), flashbangs flying and going off (one pooled sprite and the existing flash light; the white is the
// post effect: one smooth fade, never a flicker), your shield in front of you and its break, being invisible, sitting
// in one of his parcels (the view through its hand hole), the props on everyone else (goggles, a shield, a laptop, a
// shimmer), and the laptop's screen (hacker.js). Prompt 14's: the tracker's blips (markers through walls) and its beep,
// noisemakers flying, lying there and playing (gunshots and feet where they are), the toolkit's clatter, the med kit,
// and the adrenaline shot's rush and crash (the speed: hider.js; the tint: gearPost).

import { GEAR, gearOf } from './engine/gear.js';
import { gearWith } from './engine/tree.js';
import { makeFlashbang, makeNoisemaker, makeShield, gearProps, setShimmer } from './engine/gearmodels.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const smooth = (t) => t * t * (3 - 2 * t);
/** How long you hold the ability key to open the laptop (so it doesn't open by accident). */
const HACK_HOLD = 450;

export const GearFxMixin = {
  gearFxInit() {
    this.nvOn = false;
    this.nvT = 0; // (night vision fading in and out)
    this.blindUntil = 0; this.blindFade = 2500; this.blindK = 0; this.blindV = 0;
    this.flashFx = new Map(); // id → { p, g, spin }
    this.flashSprite = null; this.flashSpriteT = 0;
    this.lightsUp = null; this.found = null;
    this.shieldT = 0; this.shieldView = null; this.shieldUpLocal = false;
    this.gearHold = null; // (the laptop: holding the key)
    this.invisT = 0;
    this.tracked = null; // (the motion tracker's last sweep: { pts, until })
    this.decoyFx = new Map(); // noisemakers: id → { p, g, spin, land }
    this.stimT = 0; this.stimWas = null; // (the adrenaline shot: how much of its tint; what it was last frame)
  },

  /** Your ability, as the server last said ('mine', 'gear'). */
  myGear() { return (this.mine && this.mine.gear) || { id: 'none', n: null, cd: 0, on: false, until: 0, box: null, hack: 0 }; },
  /** Your ability's numbers, with your upgrades on (engine/tree.js: as the server has them). */
  gearDef() {
    const id = this.myGear().id;
    if (!this.gearUps || this.gearUps.ups !== this.ups || this.gearUps.id !== id) this.gearUps = { ups: this.ups, id, def: gearWith(gearOf(id), this.ups) };
    return this.gearUps.def;
  },
  inParcel() { return this.role === 'hider' && this.status === 'alive' && Boolean(this.myGear().box); },
  shieldOn() { const g = this.myGear(); return this.role === 'hider' && g.id === 'shield' && (this.shieldUpLocal || g.on); },
  invisNow() { return this.role === 'hider' && this.myGear().until > this.ctx.serverNow(); },
  /** The adrenaline shot: 'rush', 'crash' or null. */
  stimNow() { const G = this.myGear(); if (this.role !== 'hider' || G.id !== 'stim' || !G.rush) return null; const now = this.ctx.serverNow(); return now < G.rush ? 'rush' : now < G.crash ? 'crash' : null; },

  // ------------------------------------------------------------- the keys
  /** Your ability key (H), down or up. */
  gearKey(down) {
    if (this.role !== 'hider' || this.status !== 'alive') return;
    const G = this.myGear();
    if (!down) { this.gearHold = null; return; }
    switch (G.id) {
      case 'nvg': this.toggleNv(); return;
      case 'hacker':
        if (this.hackOpen) return;
        if (G.n === 0) { this.message('You\'ve used the laptop on this floor. Again on the next one.', 2000); return; }
        this.gearHold = { at: this.ctx.serverNow() };
        return;
      case 'flashbang':
        if (!(G.n > 0)) { this.message('No flashbangs left.', 1600); return; }
        this.ctx.send('gear', { k: 'use', d: lookDir(this.viewYaw, this.viewPitch) });
        return;
      case 'decoy':
        if (!(G.n > 0)) { this.message('No noisemakers left on this floor.', 1600); return; }
        this.ctx.send('gear', { k: 'use', d: lookDir(this.viewYaw, this.viewPitch) });
        return;
      case 'tracker':
        this.message(G.on ? '📡 Tracker off: quiet, and blind.' : `📡 Tracker on: a sweep every ${+(this.gearDef().every / 1000).toFixed(1)} s (it beeps).`, 1800);
        this.ctx.send('gear', { k: 'use' });
        return;
      case 'stim':
        if (G.n === 0) { this.message('You\'ve used it on this floor. Again on the next one.', 2000); return; }
        this.ctx.send('gear', { k: 'use' });
        return;
      case 'shield':
        if (G.n === 0 && !G.on) { this.message('Your shield broke. You get a new one on the next floor.', 2200); return; }
        this.shieldUpLocal = !this.shieldOn(); // (straight away here: the server agrees in a moment)
        this.shieldSentAt = this.ctx.serverNow();
        if (this.shieldUpLocal) { this.ads = false; this.trigger = false; }
        if (this.audio) this.audio.shieldUp(this.shieldUpLocal);
        this.ctx.send('gear', { k: 'use' });
        return;
      case 'none': this.message('No ability. Pick one in 🧬 Upgrade Development (on the start screen while you hide, or in the lobby).', 2600); return;
      case 'excess': case 'silencer': case 'barricade': case 'toolkit': this.message(`${GEAR[G.id].icon} ${GEAR[G.id].name} works by itself.`, 1800); return;
      default: this.ctx.send('gear', { k: 'use' });
    }
  },

  /** N (or the ability key with the goggles): night vision on or off. */
  toggleNv(force = null) {
    if (this.role !== 'hider') return;
    if (this.myGear().id !== 'nvg') { if (force == null) this.message('Night vision is an ability: 🥽 Night Vision Goggles (unlocked and picked in Upgrade Development).', 2400); return; }
    const on = force != null ? force : !this.nvOn;
    if (on && this.p.battery <= 0) { this.message('The battery is dead. Find another.', 1800); if (this.audio) this.audio.click(null); return; }
    if (on === this.nvOn) return;
    this.nvOn = on;
    if (this.audio) this.audio.nvWhine(on);
    this.ctx.send('gear', { k: 'nv', on });
  },

  // ------------------------------------------------------------ the events
  /** The abilities' events (true: handled). */
  onGearEvent(type, p) {
    const me = this.ctx.me; const A = this.audio;
    switch (type) {
      case 'gear': {
        // (yours, from the server: the truth)
        const was = this.myGear();
        this.mine = { ...this.mine, gear: p };
        if (p.id !== 'shield' || p.on === this.shieldUpLocal || this.ctx.serverNow() - (this.shieldSentAt || 0) > 600) this.shieldUpLocal = p.id === 'shield' && p.on;
        if (p.id === 'nvg' && !p.on && this.nvOn) this.nvOn = false;
        if (was.box !== p.box) this.boxView(Boolean(p.box));
        if (p.id === 'hacker' && !p.hack && this.hackOpen && !this.hackOpen.done) this.closeHack('server');
        return true;
      }
      case 'gearNope': this.message(this.fillKeys(p.text), 1900); if (A) A.beep(false); return true;
      case 'gearSet':
        if (p.id === me) {
          const G = gearOf(p.gear); this.message(p.gear === 'none' ? 'No ability this round.' : `${G.icon} ${G.name}`, 1800, 'good'); this.nvOn = false;
          if (this.el.start.classList.contains('open')) setTimeout(() => { if (!this.destroyed && this.el.start.classList.contains('open')) this.restart(this.startPaused); }, 50); // (the start screen's card)
        }
        return true;
      case 'quickReload':
        if (p.id === me) { this.reloadUntil = 0; if (A) A.quickReload(null); this.message('⏩ Reloaded!', 900, 'good'); } else { const r = this.remotes.get(p.id); if (r && A && this.camDist(r.cur) < 20) A.quickReload([r.cur[0], 1.2, r.cur[2]]); }
        return true;
      case 'shield': {
        if (p.id === me) { if (p.knocked) { this.shieldUpLocal = false; this.message('His swat knocked your shield down.', 1800, 'bad'); } return true; }
        const r = this.remotes.get(p.id);
        if (r && A && this.camDist(r.cur) < 16) A.shieldUp(p.up, [r.cur[0], 1.1, r.cur[2]], this.muffle(r.cur));
        return true;
      }
      case 'shieldBreak': this.onShieldBreak(p); return true;
      case 'invis':
        if (p.id === me) {
          if (p.on) { if (A) A.shimmer(null, true); this.message(`🫧 Invisible for ${+(this.gearDef().ms / 1000).toFixed(1)} s. He can still hear you run, and bump into you.`, 2600, 'good'); } else {
            if (A) A.shimmer(null, false);
            this.message(p.why === 'shot' ? 'You fired: you\'re visible again.' : p.why === 'threw' ? 'You threw something: you\'re visible again.' : p.why === 'grabbed' ? '' : 'You\'re visible again.', 1800, 'bad');
          }
        } else { const r = this.remotes.get(p.id); if (r && A && this.camDist(r.cur) < 14) A.shimmer([r.cur[0], 1.2, r.cur[2]], p.on, this.muffle(r.cur)); }
        return true;
      case 'flashbang': this.onFlashbang(p); return true;
      case 'flashBoom': this.onFlashBoom(p); return true;
      case 'blind': this.onBlind(p); return true;
      case 'hiderBox': this.onHiderBox(p); return true;
      case 'boxSeen':
        // (one of him saw someone climb into one of his parcels)
        this.leads.push({ kind: 'parcel', x: p.x, z: p.z, r: 0, t: this.time, text: `📫 ${this.nameOf(p.who)} climbed in` });
        this.message(`📫 You saw ${this.nameOf(p.who)} climb into one of your parcels. Tear it open (${this.clickHint('verity', true)}).`, 3200, 'good');
        return true;
      case 'vOpen': {
        const at = [p.x, 0.3, p.z];
        if (A) A.boxBurst(at, this.role === 'verity' ? 0 : this.muffle(at), Boolean(p.found));
        this.addSparks(at, 6, this.dustMat);
        const H = this.hOf(p.vi);
        if (this.isMine(H)) this.message(p.found ? `📫 ${this.nameOf(p.found)} was in it! Take them.` : 'Empty.', 1800, p.found ? 'good' : '');
        return true;
      }
      case 'hack':
        if (p.id === me) { if (p.on) this.openHack(p); else if (this.hackOpen && p.why !== 'left') this.closeHack(p.why || 'server'); } else {
          const r = this.remotes.get(p.id);
          if (r && A && p.on && this.camDist(r.cur) < 10) A.keys([r.cur[0], 1, r.cur[2]]);
        }
        return true;
      case 'hackDone':
        if (p.id === me) { this.hackDoneFx(p); return true; }
        if (this.role === 'hider') this.message(`💻 ${this.nameOf(p.id)} hacked ${p.what === 'lights' ? 'the lights on' : p.what === 'breaker' ? (GEAR.hacker.part < 1 ? 'a breaker halfway on: finish it by hand' : 'a breaker on') : p.what === 'parts' ? 'the parts: their tags show for 30 s' : 'the vault\'s switches: they show for 30 s'}!`, 2800, 'good');
        return true;
      case 'hacked':
        // (one of him: something's been hacked; never where from; a breaker hacked all the way on is an override he can smash at once)
        this.message(`💻 ${p.text}`, 3200, 'bad');
        if (p.what === 'breaker' && p.x != null) this.leads.push({ kind: 'breaker', x: p.x, z: p.z, r: 0, t: this.time, text: '💻 Hacked breaker' });
        if (A) A.beep(false);
        return true;
      case 'lightsUp':
        this.lightsUp = p;
        if (this.blackout) this.blackout = null;
        this.flickers = [];
        if (A) A.lightsBack();
        return true;
      case 'found':
        this.found = p;
        if (A) A.ping(null);
        return true;
      case 'track':
        // (your motion tracker swept: what it picked up shows for a few seconds, through walls)
        this.tracked = p;
        if (A && p.pts.length) A.trackerBlip();
        if (p.pts.length) this.message(`📡 ${p.pts.length > 1 ? `${p.pts.length} blips` : 'A blip'} on the tracker!`, 1600, 'bad');
        return true;
      case 'trackBeep': {
        const at = [p.x, 1.1, p.z];
        if (A) A.trackerBeep(p.id === me ? null : at, p.id === me ? 0 : this.muffle(at));
        if (this.role === 'verity') this.message('📡 A beep: someone\'s motion tracker, close by.', 1800, 'good');
        return true;
      }
      case 'clatter': { if (p.id !== me && A) { const at = [p.x, 1, p.z]; A.clatter(at, this.muffle(at)); } else if (A) A.clatter(null); return true; }
      case 'medkit': {
        if (p.id === me) { if (A) A.medkit(null); this.dazedUntil = 0; this.message('🩹 Straight back up! His swat\'s safety is gone: move!', 2200, 'good'); } else if (A) { const at = [p.x, 1, p.z]; A.medkit(at, this.muffle(at)); }
        return true;
      }
      case 'stim':
        if (p.id === me) { if (A) A.stimJab(); this.message('💉 Adrenaline! Run: it lasts 6 s, then you crash.', 2400, 'good'); }
        return true;
      case 'noisemaker': this.onNoisemaker(p); return true;
      case 'decoyNoise': {
        // (a burst: a shot or two and running feet, where it lies; to him, the real thing)
        const at = [p.x, 1.2, p.z]; const mf = this.muffle(at);
        if (A) {
          A.gunshot(at, mf, p.gun || 'carbine');
          if (Math.random() < 0.5) setTimeout(() => { if (!this.destroyed && this.audio) this.audio.gunshot(at, mf, p.gun || 'carbine'); }, 180 + Math.random() * 250);
          for (let i = 0; i < 4; i++) setTimeout(() => { if (!this.destroyed && this.audio) this.audio.step([p.x, 0, p.z], 0.95, 0.3, mf, this.floorAt ? this.floorAt(p.x, p.z) : 'carpet'); }, 300 + i * 260);
        }
        const fx = this.decoyFx.get(p.id); if (fx) fx.playing = this.time;
        return true;
      }
      case 'decoyEnd': {
        const fx = this.decoyFx.get(p.id);
        if (fx) {
          const at = [fx.g.position.x, 0.2, fx.g.position.z];
          if (p.how === 'crushed') { this.addSparks(at, 8, this.dustMat); if (A) A.crunch && A.crunch(at); }
          this.scene.remove(fx.g); fx.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.decoyFx.delete(p.id);
        }
        if (p.how === 'crushed' && this.role === 'verity' && this.isMine(this.hOf(p.vi))) this.message('📢 Just a noisemaker. You crushed it.', 2000);
        return true;
      }
      default: return false;
    }
  },

  /** Hold the laptop's key long enough and it opens (the server says when: 'hack'). */
  updateGearHold() {
    const H = this.gearHold;
    if (!H || this.hackOpen) return;
    const now = this.ctx.serverNow();
    if (!this.held('hider', 'gear') && !this.touchGear) { this.gearHold = null; return; }
    if (now - H.at >= HACK_HOLD) { this.gearHold = null; this.ctx.send('gear', { k: 'hack', on: true }); }
  },

  // ---------------------------------------------------------- flashbangs
  onFlashbang(p) {
    if (!this.scene || this.flashFx.has(p.id)) return;
    const g = makeFlashbang(this.T, this.Ufig || this.U);
    g.scale.setScalar(1.2);
    this.scene.add(g);
    if (!p.pts) p.pts = [[p.x, 0.05, p.z, 0]];
    this.flashFx.set(p.id, { p, g, spin: (Math.random() - 0.5) * 16, tink: 0 });
    if (p.by === this.ctx.me && this.audio) this.audio.pinPull(null);
  },

  onFlashBoom(p) {
    const fx = this.flashFx.get(p.id);
    if (fx) { this.scene.remove(fx.g); fx.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.flashFx.delete(p.id); }
    const at = [p.x, 0.3, p.z];
    const seen = this.muffle(at) === 0;
    const d = this.camDist(at);
    if (this.audio) this.audio.flashBang(at, this.muffle(at), this.fun);
    // the flash itself: one pooled sprite, and the flash light (it's there already: no new light)
    const s = this.flashSprite || (this.flashSprite = this.makeFlashSprite());
    s.position.set(p.x, 0.5, p.z);
    s.visible = true;
    this.flashSpriteT = 0.7;
    this.flashPoint.position.set(p.x, 1.0, p.z);
    this.flashPoint.intensity = this.fun ? 40 : 160;
    this.addSparks(at, 12, this.sparkMat);
    // (not blinded, but it lit the place up: a short glare, by how close and in view it was)
    const blinded = (p.blinded || []).includes(this.ctx.me) || (this.role === 'verity' && (p.vs || []).includes(this.myI));
    if (!blinded) this.flash = Math.max(this.flash, seen ? clamp(0.55 - d / 40, 0.08, 0.5) : Math.max(0, 0.15 - d / 60));
    if (!blinded && this.role === 'verity' && (p.vs || []).length) this.message(`🌟 A flashbang: ${(p.vs || []).length > 1 ? 'some of you are' : 'one of you is'} blinded.`, 2000, 'bad');
  },

  /** A sprite for the flash: a soft white disc (made once, used again). */
  makeFlashSprite() {
    const T = this.T;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,250,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), color: new T.Color(6, 6, 5.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(6);
    s.visible = false;
    this.scene.add(s);
    return s;
  },

  /** Blinded: white, for k of the time (the server's), then it fades back. One smooth white: never a flicker. */
  onBlind(p) {
    this.blindUntil = p.until;
    this.blindFade = p.fade || 2500;
    this.blindK = p.k || 1;
    const secs = Math.max(1, (p.until - this.ctx.serverNow()) / 1000);
    this.ads = false;
    if (this.audio) { if (this.fun) this.audio.flashChime(); else this.audio.ringing(secs + this.blindFade / 1000 * 0.6); }
    if (this.role === 'hider') this.releaseBreaker();
    this.message(this.fun ? '✨ Sparkly! You can\'t see for a moment.' : 'Flashbanged: you can\'t see!', Math.round(secs * 1000), 'bad');
  },

  // ------------------------------------------------------------ noisemakers
  /** One thrown (the hiders see it fly; his browser just sees it land: no pts, no from). */
  onNoisemaker(p) {
    if (!this.scene || this.decoyFx.has(p.id)) return;
    const g = makeNoisemaker(this.T, this.Ufig || this.U);
    g.scale.setScalar(1.3);
    g.position.set(p.x, 0.05, p.z);
    this.scene.add(g);
    if (!p.pts) p.pts = [[p.x, 0.05, p.z, 0]];
    this.decoyFx.set(p.id, { p, g, spin: (Math.random() - 0.5) * 12, landed: 0, playing: 0 });
    if (p.by === this.ctx.me && this.audio) this.audio.windUp(null);
  },

  // ---------------------------------------------------------- the shield
  /** It broke: on someone (bits of it everywhere), or on the one of him who tried. */
  onShieldBreak(p) {
    const me = this.ctx.me; const A = this.audio;
    const at = [p.x, 1.1, p.z];
    if (A) A.shieldBreak(p.id === me ? null : at, p.id === me ? 0 : this.muffle(at));
    this.shardBurst(at);
    const H = p.vi != null ? this.hOf(p.vi) : null;
    if (p.id === me) {
      this.shieldUpLocal = false;
      this.shieldT = 0; // (gone from your hands at once)
      if (!p.crushed) this.dazedUntil = Math.max(this.dazedUntil || 0, this.ctx.serverNow() + GEAR.shield.jolt); // (winded: the server holds you still a moment)
      this.shake = Math.max(this.shake, 0.6);
      this.flash = Math.max(this.flash, 0.25);
      this.message(p.crushed ? '🛡️ Your shield took the landing! It\'s broken. Get away!' : p.zi ? `🛡️ Your shield broke and knocked ${this.fun ? 'the tagger' : 'the zombie'} down! RUN!` : '🛡️ Your shield broke and threw him back! Catch your breath… RUN!', 2800, 'good'); // (zi: Infection's zombie: zombiefx.js)
    } else if (this.isMine(H)) {
      this.shake = Math.max(this.shake, 0.8); this.glitch = Math.max(this.glitch, 0.6); this.red = Math.max(this.red, 0.4);
      this.message(`🛡️ ${this.nameOf(p.id)}'s riot shield broke and threw you back: stunned!`, 2200, 'bad');
    } else if (this.role === 'hider' && H) this.message(`🛡️ ${this.nameOf(p.id)}'s shield threw him back!`, 2000, 'good');
  },

  /** Clear shards flying (sparks, in the shield's colour). */
  shardBurst(at) {
    if (!this.shardMat) this.shardMat = new this.T.SpriteMaterial({ map: this.lib.dot(), color: new this.T.Color(1.6, 2.0, 2.6), transparent: true, blending: this.T.AdditiveBlending, depthWrite: false });
    this.addSparks(at, 22, this.shardMat);
  },

  // ---------------------------------------------------------- his parcels
  onHiderBox(p) {
    const me = this.ctx.me;
    const A = this.audio;
    if (p.id === me) {
      if (p.in) { if (A) A.boxOpen(null); this.message('📫 You\'re in one of his parcels. He can\'t see you in here. Your ability key to climb out.', 3000, 'good'); } else if (p.how === 'opened') {
        this.shake = Math.max(this.shake, 1); this.red = Math.max(this.red, 0.4);
        this.message('📫 He tore it open, and there you were!', 2400, 'bad');
      } else if (p.how === 'friend') this.message('📫 Someone opened your parcel.', 1800);
      else if (p.how !== 'quiet') this.message('📫 Your parcel\'s gone: you\'re out.', 1800, 'bad');
      return;
    }
    if (this.role === 'hider' && p.in && this.status === 'alive') {
      const r = this.remotes.get(p.id);
      if (r && this.camDist(r.cur) < 14) this.message(`📫 ${this.nameOf(p.id)} climbed into one of his parcels.`, 1800);
    }
    if (p.how === 'opened' && this.role === 'hider' && this.status === 'alive') this.message(`📫 He found ${this.nameOf(p.id)} in a parcel!`, 2200, 'bad');
  },

  /** Into a parcel (or out): the view through its hand hole. */
  boxView(on) {
    if (this.el.peek) this.el.peek.classList.toggle('on', on);
    // (your light and laser off in there, back on as you climb out: they'd shine out of the hand hole)
    if (on) { this.ads = false; this.trigger = false; this.placing = false; if (this.boxKit == null) this.boxKit = [this.flashOn, this.laserOn]; this.flashOn = false; this.laserOn = false; } else if (this.boxKit) { [this.flashOn, this.laserOn] = this.boxKit; this.boxKit = null; }
  },

  // ---------------------------------------------------------- every frame
  updateGearFx(dt) {
    const now = this.ctx.serverNow();
    const A = this.audio;
    this.updateGearHold();
    // flashbangs flying the way the server worked out, then lying there (a tink as it lands)
    for (const fx of this.flashFx.values()) {
      const { p, g } = fx;
      const pts = p.pts;
      const t = clamp((now - (p.land - pts[pts.length - 1][3] * 1000)) / 1000, 0, 99);
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
      const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
      const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
      g.position.set(a[0] + (b[0] - a[0]) * u, Math.max(0.04, a[1] + (b[1] - a[1]) * u), a[2] + (b[2] - a[2]) * u);
      if (now < p.land) { g.rotation.z += dt * fx.spin; g.rotation.x += dt * fx.spin * 0.5; } else {
        g.rotation.set(Math.PI / 2, g.rotation.y, 0);
        if (!fx.tink) { fx.tink = 1; if (A && this.camDist([g.position.x, 0.1, g.position.z]) < 18) A.tink([g.position.x, 0.1, g.position.z], this.muffle([g.position.x, 0, g.position.z])); }
      }
      if (now > p.at + 1500) { this.scene.remove(g); this.flashFx.delete(p.id); }
    }
    if (this.flashSprite && this.flashSprite.visible) {
      this.flashSpriteT -= dt;
      const k = clamp(this.flashSpriteT / 0.7, 0, 1);
      this.flashSprite.material.opacity = k * k;
      this.flashSprite.scale.setScalar(4 + (1 - k) * 6);
      if (this.flashSpriteT <= 0) this.flashSprite.visible = false;
    }
    // noisemakers: flying the way the server worked out, then lying there (shaking while they play)
    for (const fx of this.decoyFx.values()) {
      const { p, g } = fx;
      const pts = p.pts;
      const t = clamp((now - (p.land - pts[pts.length - 1][3] * 1000)) / 1000, 0, 99);
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
      const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
      const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
      g.position.set(a[0] + (b[0] - a[0]) * u, Math.max(0.04, a[1] + (b[1] - a[1]) * u), a[2] + (b[2] - a[2]) * u);
      if (now < p.land) { g.rotation.z += dt * fx.spin; g.rotation.x += dt * fx.spin * 0.5; } else {
        if (!fx.landed) { fx.landed = 1; g.rotation.set(0, Math.random() * 6.28, 0); if (A && this.camDist([g.position.x, 0.1, g.position.z]) < 14) A.windUp([g.position.x, 0.1, g.position.z], true); }
        const on = now >= p.start && now < p.end;
        g.position.y = 0.04 + (on ? Math.abs(Math.sin(this.time * 30)) * 0.012 : 0);
        if (on && g.userData.key) g.userData.key.rotation.y += dt * 8;
      }
      if (now > p.end + 2000) { this.scene.remove(g); this.decoyFx.delete(p.id); }
    }
    // the adrenaline shot: its tint in, then the crash's
    const stim = this.stimNow();
    if (stim !== this.stimWas) {
      if (stim === 'crash') { if (A) A.stimCrash(); this.message('💉 It\'s worn off: you can barely walk.', 2400, 'bad'); }
      if (!stim && this.stimWas === 'crash') this.message('💉 You\'ve got your legs back.', 1400);
      this.stimWas = stim;
    }
    this.stimT = clamp(this.stimT + (stim ? dt * 3 : -dt * 2), 0, 1);
    // the white: full till blindUntil, then one smooth fade back
    if (now < this.blindUntil) this.blindV = 1;
    else if (this.blindUntil && now < this.blindUntil + this.blindFade) this.blindV = 1 - smooth(clamp((now - this.blindUntil) / this.blindFade, 0, 1));
    else this.blindV = 0;
    if (this.status !== 'alive' && this.role === 'hider') this.blindV = 0;
    // night vision: in and out (a moment either way), and only while it's yours and you're up
    if (this.nvOn && (this.role !== 'hider' || this.status !== 'alive' || this.myGear().id !== 'nvg')) this.nvOn = false;
    this.nvT = clamp(this.nvT + (this.nvOn ? dt * 4 : -dt * 5), 0, 1);
    // your shield, in front of you: up or down
    if (this.role === 'hider') this.updateShieldView(dt);
    // invisible: a shimmer round the edge of your view
    this.invisT = clamp(this.invisT + (this.invisNow() ? dt * 3 : -dt * 3), 0, 1);
    // the laptop's screen
    if (this.hackOpen) this.updateHack(dt);
  },

  /** Your riot shield, held up in front of you (a child of the camera, like your gun). */
  updateShieldView(dt) {
    const on = this.shieldOn() && this.status === 'alive' && !this.dying;
    this.shieldT = clamp(this.shieldT + (on ? dt * 5 : -dt * 6), 0, 1);
    if (!this.shieldView && this.shieldT > 0) {
      this.shieldView = makeShield(this.T, this.Ufig || this.U, { w: 0.62, h: 0.95, view: true });
      this.shieldView.renderOrder = 5;
      this.camera.add(this.shieldView);
    }
    if (!this.shieldView) return;
    const k = smooth(this.shieldT);
    this.shieldView.visible = k > 0.01;
    this.shieldView.position.set(-0.07 + (1 - k) * -0.35, -0.13 - (1 - k) * 0.75, -0.56);
    this.shieldView.rotation.set(0.03, 0.06, 0.01);
  },

  /** What the post effect gets from the abilities (night vision, the flashbang's white, invisible's shimmer). */
  gearPost(post) {
    const G = gearOf('nvg');
    if (this.nvT > 0) {
      post.nv = this.nvT;
      post.exposure *= 1 + (G.exposure - 1) * this.nvT; // (brighter: the lights and his glow bloom)
    }
    if (this.blindV > 0) { post.blind = this.blindV; post.blindFun = this.fun ? 1 : 0; }
    if (this.invisT > 0) {
      post.tintAmt = Math.max(post.tintAmt || 0, this.invisT * 0.12);
      post.tint = [0.75, 0.95, 1.1];
    }
    if (this.stimT > 0 && !this.fun) {
      // (the rush: warm and sharp; the crash: grey and washed out)
      const crash = this.stimWas === 'crash';
      post.tintAmt = Math.max(post.tintAmt || 0, this.stimT * (crash ? 0.18 : 0.1));
      post.tint = crash ? [0.85, 0.85, 0.9] : [1.15, 0.9, 0.85];
    }
    return post;
  },

  /** Someone else's ability on them (updateRemotes): goggles, shield, laptop, a shimmer, or nobody at all (a parcel). */
  remoteGear(r, t, xr) {
    const gf = (t.s === 'alive' && t.gf) || 0;
    if (t.hid || (gf & 16)) { r.fig.root.visible = false; }
    if (gf & 7 || gf & 32 || r.props) {
      if (!r.props) r.props = gearProps(this.T, this.Ufig || this.U, r.fig);
      r.props.set({ goggles: Boolean(gf & 1), shield: Boolean(gf & 2), laptop: Boolean(gf & 32) });
    }
    // invisible: the rest of them see a ghost of them; one of him, close up, a ripple (never with his Sense on them)
    const inv = Boolean(gf & 8) && !xr;
    if (inv) {
      const sm = setShimmer(this.T, r.fig, true);
      const near = this.role === 'verity' ? 0.05 + 0.04 * Math.sin(this.time * 9 + r.cur[0]) : 0.16 + 0.04 * Math.sin(this.time * 5);
      sm.opacity = Math.max(0, near);
    } else if (r.fig.root.userData.shimmer) setShimmer(this.T, r.fig, false);
  },

  /** A remote went (dropRemote): its props too. */
  dropRemoteGear(r) { if (r && r.props) { r.props.dispose(); r.props = null; } },

  /** The laptop's screen markers for the hiders (hud.js updateMarkers): where the parts or the vault's switches are. */
  foundMarkers(list) {
    const now = this.ctx.serverNow();
    // (the motion tracker's blips: through walls, for a few seconds)
    const T = this.tracked;
    if (T && now < T.until && this.status === 'alive') for (const pt of T.pts || []) list.push({ x: pt.x, y: 1.4, z: pt.z, cls: 'ping danger', text: '📡 Movement' });
    const F = this.found;
    if (!F || now >= F.until) return;
    for (const pt of F.pts || []) list.push({ x: pt.x, y: 0.6, z: pt.z, cls: 'ping found', text: `${pt.icon} ${F.kind === 'parts' ? 'Part' : 'Switch'}` });
  },

  /** The ability's slot on your bar (hud.js): its icon, cooldown or charges, what it's doing. */
  gearSlot(slot) {
    const G = this.myGear(); const D = this.gearDef();
    const now = this.ctx.serverNow();
    slot.style.display = this.role === 'hider' && G.id !== 'none' ? '' : 'none';
    if (G.id === 'none') return;
    let left = 0; let total = 1; let n = '';
    if (G.id === 'reload' && G.cd > now) { left = G.cd - now; total = D.cd; n = String(Math.ceil(left / 1000)); }
    if (G.id === 'flashbang') { n = String(G.n ?? 0); if (G.cd > now) { left = G.cd - now; total = D.cd; } }
    if (G.id === 'invis' && G.until > now) { left = G.until - now; total = D.ms; n = String(Math.ceil(left / 1000)); }
    if (G.id === 'hacker' && G.hack) { left = Math.max(0, G.hack + D.ms - now); total = D.ms; }
    if (G.id === 'nvg') n = `${Math.round((this.p.battery || 0) * 100)}`;
    if (G.id === 'decoy') { n = String(G.n ?? 0); if (G.cd > now) { left = G.cd - now; total = D.cd; } }
    if (G.id === 'tracker' && G.on && G.cd > now) { left = G.cd - now; total = D.every; n = String(Math.ceil(left / 1000)); }
    const stim = G.id === 'stim' ? this.stimNow() : null;
    if (stim) { left = (stim === 'rush' ? G.rush : G.crash) - now; total = stim === 'rush' ? D.ms : D.crash; n = String(Math.ceil(left / 1000)); }
    const used = (D.per === 'floor' && G.n === 0 && !(G.id === 'invis' && G.until > now) && !stim) || ((G.id === 'flashbang' || G.id === 'decoy') && !(G.n > 0)) || (G.id === 'tracker' && !G.on);
    this.setText(slot.querySelector('.rv-slot-icon'), D.icon);
    slot.querySelector('.rv-slot-cd').style.setProperty('--p', `${clamp(left / total, 0, 1) * 360}deg`);
    slot.classList.toggle('cooling', left > 0);
    this.setText(slot.querySelector('.rv-slot-n'), n);
    slot.classList.toggle('blocked', used);
    slot.classList.toggle('lit', (G.id === 'nvg' && this.nvOn) || (G.id === 'shield' && this.shieldOn()) || (G.id === 'invis' && G.until > now) || Boolean(G.box) || Boolean(G.hack) || stim === 'rush');
    const tip = `${D.name}: ${D.perk} The catch: ${D.cost}`;
    if (slot.title !== tip) slot.title = tip;
    this.setText(slot.querySelector('.rv-slot-key'), D.key ? this.keyHint('hider', D.key === 'nvg' ? 'nvg' : 'gear') : '');
  },
};
