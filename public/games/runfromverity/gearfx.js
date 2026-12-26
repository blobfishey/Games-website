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
    this.snowUntil = 0; this.snowMs = GEAR.snowball.ms; this.snowV = 0; this.snowEl = null; // (a snowball in your face, as him)
    this.snowFx = new Map(); // snowballs flying: id → { p, g }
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
  /** As one of him: a snowball in your face right now? */
  snowNow() { return this.role === 'verity' && this.ctx.serverNow() < this.snowUntil; },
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
      case 'snowball':
        // (2026-12-26: the key takes them out into your hand; a click throws (or fires the cannon); the main weapon key puts them away)
        if (G.out) return;
        this.ads = false;
        this.ctx.send('gear', { k: 'use' });
        if (!(G.n > 0)) this.message(`❄️ No snowballs left this round: ${G.can ? GEAR.snowball.cannon.n : GEAR.snowball.n} more next round.`, 2000);
        else this.message(`${G.can ? '🌨️ Snow Cannon' : '❄️ Snowballs'} out: click to ${G.can ? 'fire (hold it down)' : 'throw'}. ${this.keyHint('hider', 'main')}: back to your gun.`, 2200);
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
      case 'snowball': this.onSnowball(p); return true;
      case 'snowSplat': this.onSnowSplat(p); return true;
      case 'snowed': this.onSnowed(p); return true;
      case 'snowOut': this.onSnowOut(p); return true;
      case 'slowed': this.onSlowed(p); return true;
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

  // ------------------------------------------------------------ snowballs
  /** One thrown: a white ball along the server's arc (everyone sees it, spectators too). */
  onSnowball(p) {
    if (!this.scene || this.snowFx.has(p.id) || !p.pts || !p.pts.length) return;
    const T = this.T;
    if (!this.snowGeo) { this.snowGeo = new T.IcosahedronGeometry(0.075, 1); this.snowMat = new T.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, emissive: 0x30343a }); }
    const g = new T.Mesh(this.snowGeo, this.snowMat);
    const a = p.pts[0]; g.position.set(a[0], a[1], a[2]);
    this.scene.add(g);
    this.snowFx.set(p.id, { p, g });
    if (this.audio) { const at = [a[0], a[1], a[2]]; this.audio.snowThrow(p.by === this.ctx.me ? null : at, p.by === this.ctx.me ? 0 : this.muffle(at)); }
    if (p.can) this.snowCannonShot(p);
  },

  /** The fire button with the snow in your hand: a throw a click, or the cannon held down. Returns true if it was. */
  snowTrigger(down) {
    const G = this.myGear();
    if (G.id !== 'snowball' || !G.out) { this.snowHold = false; return false; }
    if (!down) { this.snowHold = false; return true; }
    if (!(G.n > 0)) { this.message(`❄️ No snowballs left this round: ${G.can ? GEAR.snowball.cannon.n : GEAR.snowball.n} more next round.`, 2000); if (this.audio) this.audio.dryFire(); return true; }
    if (G.can) { this.snowHold = true; return true; } // (updateSnowCannon keeps it firing)
    const now = this.ctx.serverNow();
    if (G.cd > now || now - (this.snowSentAt || 0) < 200) return true;
    this.snowSentAt = now; this.snowThrowT = 0.35;
    this.ctx.send('gear', { k: 'throw', d: lookDir(this.viewYaw, this.viewPitch) });
    return true;
  },

  /** Out or away (theirs, or yours from the server): the snowball in hand or the cannon, the gun lowered. */
  onSnowOut(p) {
    if (p.id === this.ctx.me) { this.snowDrawT = p.on ? 0 : -1; if (!p.on) this.snowHold = false; return; }
    const r = this.remotes.get(p.id);
    if (!r || !r.fig) return;
    r.snowHeld = Boolean(p.on);
    if (p.on && p.can && !r.snowGun) { r.snowGun = this.snowCannonModel(0.875); r.snowGun.position.set(-0.05, 1.18, -0.34); r.fig.root.add(r.snowGun); }
    if (p.on && !p.can && !r.snowBall) { r.snowBall = new this.T.Mesh(new this.T.SphereGeometry(0.06, 12, 10), this.snowMatHand()); r.snowBall.position.set(0.22, 1.15, -0.3); r.fig.root.add(r.snowBall); }
    if (r.snowGun) r.snowGun.visible = r.snowHeld && Boolean(p.can);
    if (r.snowBall) r.snowBall.visible = r.snowHeld && !p.can;
    if (r.fig.rifle && r.fig.rifle.group) r.fig.rifle.group.visible = !r.snowHeld;
  },

  snowMatHand() { return this.snowHandMat || (this.snowHandMat = new this.T.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, emissive: 0x1a2a3a })); },

  /** The cannon's burst: someone near its muzzle slowed for a moment (you: everything moves at k; them: frost on them). */
  onSlowed(p) {
    const me = this.ctx.me;
    if (p.id === me) {
      this.slowUntil = p.until; this.slowK = p.k;
      this.message('🥶 Caught in the snow burst: slowed!', 1500, 'bad');
    }
    (this.slowedFx ||= new Map()).set(p.id || `v${p.vi}`, { id: p.id, vi: p.vi, until: p.until, at: 0 });
  },

  /** Speed while slowed (hider.js, seeker.js multiply by it). */
  slowMul() { return this.slowUntil > this.ctx.serverNow() ? this.slowK || 0.45 : 1; },

  /** Every frame: frost on whoever's slowed (yours: the frosty edges of your view). */
  updateSlowed(dt) {
    const now = this.ctx.serverNow();
    const mine = this.slowUntil > now;
    if (mine && !this.frostEl && this.wrap) {
      this.frostEl = document.createElement('div');
      this.frostEl.className = 'rv-frost';
      Object.assign(this.frostEl.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '6', transition: 'opacity 0.25s',
        background: 'radial-gradient(ellipse at center, rgba(200,235,255,0) 45%, rgba(190,230,255,0.45) 75%, rgba(240,250,255,0.85) 100%)', boxShadow: 'inset 0 0 80px rgba(150,210,255,0.8)' });
      this.wrap.append(this.frostEl);
    }
    if (this.frostEl) this.frostEl.style.opacity = mine ? String(Math.min(1, (this.slowUntil - now) / 600)) : '0';
    if (!this.slowedFx || !this.slowedFx.size) return;
    if (!this.frostMatS) this.frostMatS = new this.T.SpriteMaterial({ map: this.lib.dot(), color: new this.T.Color(1.3, 1.6, 2), transparent: true, opacity: 0.8, depthWrite: false });
    for (const [k, f] of [...this.slowedFx]) {
      if (now > f.until) { this.slowedFx.delete(k); continue; }
      f.at -= dt; if (f.at > 0) continue; f.at = 0.06;
      let pos = null;
      if (f.id && f.id !== this.ctx.me) { const r = this.remotes.get(f.id); if (r && r.cur) pos = [r.cur[0], 0.2 + Math.random() * 1.6, r.cur[2]]; }
      if (!pos && f.vi != null) { const H = this.vs[f.vi]; if (H && H.vr) pos = [H.vr.x, 0.2 + Math.random() * 2, H.vr.z]; }
      if (!pos) continue;
      for (let i = 0; i < 2; i++) {
        const sp = new this.T.Sprite(this.frostMatS);
        sp.position.set(pos[0] + (Math.random() - 0.5) * 0.7, pos[1], pos[2] + (Math.random() - 0.5) * 0.7);
        sp.scale.setScalar(0.04 + Math.random() * 0.05);
        this.scene.add(sp);
        this.fx.push({ m: sp, life: 0.6, t: 0, kind: 'spark', v: [(Math.random() - 0.5) * 0.3, -0.4, (Math.random() - 0.5) * 0.3] });
      }
    }
  },

  // ------------------------------------------------------------ the Snow Cannon
  /**
   * Its model: engine/snowcannonModel.js (made in Blender: a function that returns a THREE.Group), or, till that file's
   * there, a placeholder built here. Asked for once; every copy is a clone, scaled so its longest side is `len` m.
   */
  snowCannonModel(len = 0.805) {
    const T = this.T;
    if (!this.snowCanSrc) {
      this.snowCanSrc = this.snowCannonPlaceholder();
      if (!this.snowCanAsked) {
        this.snowCanAsked = true;
        import('./engine/snowcannonModel.js').then((m) => {
          const f = typeof m.default === 'function' ? m.default : m.buildSnowCannon || m.makeSnowCannon;
          const g = f ? f(T) : null;
          if (!g || !g.isObject3D || this.destroyed) return;
          this.snowCanSrc = g; this.snowCanMake = f; this.snowCanFire = typeof m.fireSnowCannon === 'function' ? m.fireSnowCannon : null;
          for (const c of this.snowCanCopies || []) this.snowCannonSwap(c);
        }).catch(() => {}); // (no model file yet: the placeholder stays)
      }
    }
    const holder = new T.Group();
    holder.userData.len = len;
    (this.snowCanCopies ||= []).push(holder);
    this.snowCannonSwap(holder);
    return holder;
  },

  /** Put the current model (a fresh clone) in a holder, fitted to its size; find its pump and its side port by name. */
  snowCannonSwap(holder) {
    const T = this.T;
    for (const c of [...holder.children]) holder.remove(c);
    const g = this.snowCanMake ? this.snowCanMake(this.T) : this.snowCanSrc.clone(true); // (a fresh build each: its materials ride in userData, which clone() would copy as JSON)
    const box = new T.Box3().setFromObject(g); const size = box.getSize(new T.Vector3());
    const k = holder.userData.len / Math.max(1e-3, size.x, size.y, size.z);
    g.scale.multiplyScalar(k);
    holder.add(g);
    let pump = null; let port = null;
    g.traverse((o) => { if (!pump && /^pump$/i.test(o.name)) pump = o; if (!port && /eject/i.test(o.name)) port = o; if (o.isMesh) o.frustumCulled = false; });
    holder.userData.model = g; holder.userData.fire = this.snowCanMake ? this.snowCanFire : null;
    holder.userData.pump = pump; holder.userData.pump0 = pump ? pump.position.clone() : null;
    holder.userData.port = port;
    holder.userData.side = new T.Vector3(size.x * k * 0.55, 0, 0); // (no port in the model: its right side, half way)
  },

  /** A stand-in till the Blender model arrives: a steel body, a frosted barrel, a pump under it, a lump of snow on top. */
  snowCannonPlaceholder() {
    const T = this.T; const g = new T.Group();
    const ice = new T.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.35, metalness: 0.1, emissive: 0x0b2a40 });
    const steel = new T.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.4, metalness: 0.7 });
    const snow = new T.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.95 });
    const add = (geo, m, x, y, z, rx = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
    add(new T.BoxGeometry(0.07, 0.08, 0.22), steel, 0, 0, 0);
    add(new T.CylinderGeometry(0.03, 0.035, 0.26, 16), ice, 0, 0.01, -0.22, Math.PI / 2);
    add(new T.SphereGeometry(0.045, 12, 10), snow, 0, 0.07, -0.02);
    add(new T.BoxGeometry(0.03, 0.09, 0.04), steel, 0, -0.07, 0.05, 0.25);
    const pump = add(new T.CylinderGeometry(0.022, 0.022, 0.09, 12), ice, 0, -0.035, -0.15, Math.PI / 2); pump.name = 'pump';
    const port = new T.Object3D(); port.name = 'eject'; port.position.set(0.04, 0.02, -0.05); g.add(port);
    return g;
  },

  /** A shot of it: a kick back, the pump racking, and ice shards and a frosty puff out of its side. */
  snowCannonShot(p) {
    const T = this.T;
    let holder = null;
    if (p.by === this.ctx.me) {
      if (!this.snowGun) { this.snowGun = this.snowCannonModel(0.805); this.camera.add(this.snowGun); }
      holder = this.snowGun; this.snowKick = 1;
    } else {
      const r = this.remotes.get(p.by);
      if (!r || !r.fig) return;
      if (!r.snowGun) { r.snowGun = this.snowCannonModel(0.875); r.snowGun.position.set(-0.05, 1.18, -0.34); r.fig.root.add(r.snowGun); }
      r.snowHeld = true; if (r.fig.rifle && r.fig.rifle.group) r.fig.rifle.group.visible = false;
      holder = r.snowGun; r.snowKick = 1;
    }
    holder.visible = true;
    holder.updateMatrixWorld(true);
    const port = holder.userData.port ? holder.userData.port.getWorldPosition(new T.Vector3()) : holder.localToWorld(holder.userData.side.clone());
    const right = new T.Vector3(1, 0.25, 0).transformDirection(holder.matrixWorld);
    if (!this.iceMat) this.iceMat = new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(1.4, 1.9, 2.4), transparent: true, depthWrite: false });
    if (!this.frostMat) this.frostMat = new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(0.9, 0.95, 1.05), transparent: true, opacity: 0.5, depthWrite: false });
    for (let i = 0; i < 7; i++) {
      const sp = new T.Sprite(this.iceMat);
      sp.position.copy(port); sp.scale.setScalar(0.018 + Math.random() * 0.02);
      this.scene.add(sp);
      const v = right.clone().multiplyScalar(1.6 + Math.random() * 1.8);
      this.fx.push({ m: sp, life: 0.3 + Math.random() * 0.25, t: 0, kind: 'spark', v: [v.x + (Math.random() - 0.5) * 0.8, v.y + Math.random() * 1.1, v.z + (Math.random() - 0.5) * 0.8] });
    }
    for (let i = 0; i < 3; i++) {
      const sp = new T.Sprite(this.frostMat);
      sp.position.copy(port); sp.scale.setScalar(0.07 + Math.random() * 0.05);
      this.scene.add(sp);
      const v = right.clone().multiplyScalar(0.35 + Math.random() * 0.3);
      this.fx.push({ m: sp, life: 0.45 + Math.random() * 0.2, t: 0, kind: 'spark', v: [v.x, v.y + 0.25, v.z] });
    }
    if (this.audio && p.by === this.ctx.me) this.audio.click(null);
    if (p.o && p.d) this.snowBurstFx(p.o, p.d, p.by === this.ctx.me ? holder : null);
  },

  /**
   * The cannon's burst at its muzzle o along d: engine/snowburstModel.js (from Blender: buildSnowBurst(T) and
   * animateSnowBurst(group, k), k 0…1 over 0.9 s) or, till that file's there, one built here: a cone of snow puffs, ice
   * shards and a shockwave ring; and two lights flashing cyan and white. Yours starts at the viewmodel's muzzle.
   */
  snowBurstFx(o, d, holder) {
    const T = this.T;
    if (!this.burstAsked) {
      this.burstAsked = true;
      import('./engine/snowburstModel.js').then((m) => { const f = typeof m.default === 'function' ? m.default : m.buildSnowBurst; if (f) { this.burstMake = f; this.burstAnim = m.animateSnowBurst || null; } }).catch(() => {});
    }
    let at = new T.Vector3(o[0], o[1], o[2]);
    if (holder && holder.userData.model) { const mz = holder.userData.model.getObjectByName('muzzle'); if (mz) at = mz.getWorldPosition(new T.Vector3()); }
    const pool = (this.burstPool ||= []);
    const g = pool.pop() || (this.burstMake ? this.burstMake(T) : this.burstPlaceholder());
    g.visible = true;
    g.position.copy(at);
    const sgn = g.userData.placeholder ? 1 : -1; // (lookAt turns +z to the target: the placeholder bursts along +z, the Blender one along -z)
    g.lookAt(at.x + sgn * d[0], at.y + sgn * d[1], at.z + sgn * d[2]);
    this.scene.add(g);
    this.snowLights();
    const lights = this.burstLights;
    for (const L of lights) L.position.copy(at);
    (this.bursts ||= []).push({ g, lights, t: 0, anim: this.burstMake ? this.burstAnim : null });
  },

  /** The burst's two lights: made once and kept in the scene (intensity 0 when idle); a new count of lights recompiles every material. */
  snowLights() {
    const T = this.T;
    if (!this.burstLights) this.burstLights = [new T.PointLight(0x7fe8ff, 0, 7), new T.PointLight(0xffffff, 0, 4)];
    for (const L of this.burstLights) if (L.parent !== this.scene) this.scene.add(L);
  },

  /**
   * At load, before the warm-up compile (client.js build, after accelSetup): the burst's lights in the scene now, both
   * models asked for, and once the burst's here a few built into the pool and their shaders compiled, so the first shot
   * costs nothing.
   */
  snowSetup() {
    if (!this.scene) return;
    this.snowLights();
    if (!this.snowCanAsked) { this.snowCanAsked = true; this.snowCanSrc = this.snowCanSrc || this.snowCannonPlaceholder(); import('./engine/snowcannonModel.js').then((m) => { const f = typeof m.default === 'function' ? m.default : m.buildSnowCannon || m.makeSnowCannon; const g = f ? f(this.T) : null; if (!g || !g.isObject3D || this.destroyed) return; this.snowCanSrc = g; this.snowCanMake = f; this.snowCanFire = typeof m.fireSnowCannon === 'function' ? m.fireSnowCannon : null; for (const c of this.snowCanCopies || []) this.snowCannonSwap(c); }).catch(() => {}); }
    const warm = () => {
      if (this.destroyed || !this.burstMake || !this.scene) return;
      const pool = (this.burstPool ||= []);
      for (let i = pool.length; i < 3; i++) pool.push(this.burstMake(this.T));
      const g = pool[0];
      if (this.renderer && this.camera) { try { g.visible = true; g.position.set(0, -50, 0); this.scene.add(g); this.renderer.compile(g, this.camera, this.scene); } catch { /* (a warm-up only) */ } this.scene.remove(g); }
    };
    if (this.burstMake) { warm(); return; }
    if (this.burstAsked) return;
    this.burstAsked = true;
    import('./engine/snowburstModel.js').then((m) => { const f = typeof m.default === 'function' ? m.default : m.buildSnowBurst; if (f) { this.burstMake = f; this.burstAnim = m.animateSnowBurst || null; warm(); } }).catch(() => {});
  },

  /** The burst till the Blender one arrives: puffs in a cone, shards, a ring; all along +z. */
  burstPlaceholder() {
    const T = this.T; const g = new T.Group();
    if (!this.burstMats) this.burstMats = { puff: new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(1.2, 1.3, 1.45), transparent: true, depthWrite: false }), shard: new T.MeshStandardMaterial({ color: 0xbfefff, emissive: 0x4fc8ff, emissiveIntensity: 1.2, roughness: 0.2, transparent: true }), ring: new T.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, side: T.DoubleSide, depthWrite: false }) };
    const B = this.burstMats;
    const puffs = new T.Group(); puffs.name = 'puffs'; g.add(puffs);
    for (let i = 0; i < 18; i++) { const s = new T.Sprite(B.puff.clone()); const a = Math.random() * Math.PI * 2; const r = Math.random() * 0.8; s.userData.v = [Math.cos(a) * r, Math.sin(a) * r, 1.2 + Math.random() * 1.2]; puffs.add(s); }
    const shards = new T.Group(); shards.name = 'shards'; g.add(shards);
    for (let i = 0; i < 12; i++) { const m = new T.Mesh(new T.ConeGeometry(0.012, 0.07, 4), B.shard); const a = Math.random() * Math.PI * 2; const r = Math.random() * 0.9; m.userData.v = [Math.cos(a) * r, Math.sin(a) * r, 1.6 + Math.random() * 1.6]; m.rotation.x = Math.PI / 2; shards.add(m); }
    const ring = new T.Mesh(new T.RingGeometry(0.08, 0.12, 32), B.ring.clone()); ring.name = 'ring'; g.add(ring);
    g.userData.placeholder = true;
    return g;
  },

  /** Every frame: the bursts growing and fading (0.9 s), their lights flashing. */
  updateBursts(dt) {
    if (!this.bursts || !this.bursts.length) return;
    for (const b of [...this.bursts]) {
      b.t += dt; const k = Math.min(1, b.t / 0.9);
      if (b.anim) b.anim(b.g, k);
      else {
        const pf = b.g.getObjectByName('puffs'); const sh = b.g.getObjectByName('shards'); const ring = b.g.getObjectByName('ring');
        const e = 1 - Math.pow(1 - k, 3);
        for (const s of pf.children) { const v = s.userData.v; s.position.set(v[0] * e, v[1] * e, v[2] * e); s.scale.setScalar(0.15 + e * 0.6); s.material.opacity = 0.9 * (1 - k); }
        for (const m of sh.children) { const v = m.userData.v; m.position.set(v[0] * e, v[1] * e - k * k * 0.4, v[2] * e); }
        sh.children[0].material.opacity = 1 - k;
        ring.scale.setScalar(1 + e * 14); ring.position.z = e * 0.6; ring.material.opacity = 0.8 * (1 - k);
      }
      b.lights[0].intensity = 30 * Math.max(0, 1 - k * 2.2); b.lights[1].intensity = 18 * Math.max(0, 1 - k * 4);
      if (k >= 1) {
        this.scene.remove(b.g); b.g.visible = false;
        if (this.burstPool.length < 8 && !(b.g.userData.placeholder && this.burstMake)) this.burstPool.push(b.g);
        this.bursts.splice(this.bursts.indexOf(b), 1);
        if (!this.bursts.length) for (const L of b.lights) L.intensity = 0;
      }
    }
  },

  /** Every frame: held down it keeps asking to fire (the server keeps the count and the pace); the gun out, its kick and pump. */
  updateSnowCannon(dt) {
    const G = this.myGear(); const now = this.ctx.serverNow();
    const out = G.id === 'snowball' && Boolean(G.out) && this.role === 'hider' && this.status === 'alive';
    if (this.snowHold && (!out || !G.can)) this.snowHold = false;
    if (this.snowHold && G.n > 0 && now >= (G.cd || 0) && now - (this.snowSentAt || 0) >= GEAR.snowball.cannon.cd) {
      this.snowSentAt = now;
      this.ctx.send('gear', { k: 'throw', d: lookDir(this.viewYaw, this.viewPitch) });
    }
    const pumpAt = (H, kick) => {
      if (H.userData.fire) { H.userData.fire(H.userData.model, 1 - kick); return; } // (the Blender model's own: pump, kick, glow)
      const pump = H.userData.pump;
      if (!pump || !H.userData.pump0) return;
      const k = kick > 0 ? Math.sin((1 - kick) * Math.PI) : 0; // (racks back and forward once a shot)
      pump.position.z = H.userData.pump0.z + k * 0.05 / Math.max(0.01, H.children[0] ? H.children[0].scale.z : 1);
    };
    // yours: drawn up from below (snowDrawT 0 → 1), the gun lowered out of sight meanwhile (hider.js: snowHides)
    this.snowDrawT = out ? Math.min(1, Math.max(0, this.snowDrawT || 0) + dt * 3) : 0;
    const k = this.snowDrawT; const ease = 1 - (1 - k) * (1 - k);
    if (out && G.can && !this.snowGun && this.camera) { this.snowGun = this.snowCannonModel(0.805); this.camera.add(this.snowGun); }
    if (out && !G.can && !this.snowHand && this.camera) { this.snowHand = new this.T.Mesh(new this.T.SphereGeometry(0.045, 14, 12), this.snowMatHand()); this.camera.add(this.snowHand); }
    this.snowKick = Math.max(0, (this.snowKick || 0) - dt * 7);
    if (this.snowGun) {
      pumpAt(this.snowGun, this.snowKick);
      this.snowGun.visible = out && Boolean(G.can);
      this.snowGun.position.set(0.2, -0.22 - (1 - ease) * 0.45, -0.52 + this.snowKick * 0.07);
      this.snowGun.rotation.set(this.snowKick * 0.12 + (1 - ease) * 0.6, 0.03, 0);
    }
    if (this.snowHand) {
      this.snowThrowT = Math.max(0, (this.snowThrowT || 0) - dt);
      const t = this.snowThrowT > 0 ? 1 - this.snowThrowT / 0.35 : 0; // (the arm comes over, then a new one's packed)
      this.snowHand.visible = out && !G.can && t < 0.5 && G.n > 0;
      this.snowHand.position.set(0.17 - t * 0.1, -0.17 - (1 - ease) * 0.35 + Math.sin(t * Math.PI) * 0.15, -0.33 - t * 0.3);
    }
    for (const r of this.remotes.values()) {
      if (!r.snowGun) continue;
      r.snowKick = Math.max(0, (r.snowKick || 0) - dt * 7);
      pumpAt(r.snowGun, r.snowKick);
      r.snowGun.visible = Boolean(r.snowHeld);
      r.snowGun.position.z = -0.34 + r.snowKick * 0.05;
    }
  },

  /** Is your main gun put away for the snow in your hand (hider.js hides it)? */
  snowHides() { const G = this.myGear(); return G.id === 'snowball' && Boolean(G.out); },

  /** It burst: on a wall or the floor, or in his face. */
  onSnowSplat(p) {
    const fx = this.snowFx.get(p.id);
    if (fx) { this.scene.remove(fx.g); this.snowFx.delete(p.id); }
    const at = [p.x, p.y, p.z];
    if (!this.snowPuffMat) this.snowPuffMat = new this.T.SpriteMaterial({ map: this.lib.dot(), color: new this.T.Color(1.3, 1.35, 1.45), transparent: true, depthWrite: false });
    if (this.scene) this.addSparks(at, p.vi != null ? 18 : 9, this.snowPuffMat);
    const mineV = p.vi != null && this.role === 'verity' && p.vi === this.myI;
    if (this.audio && !mineV) this.audio.snowSplat(at, this.muffle(at), p.vi != null);
    if (p.vi != null) {
      const H = this.vs[p.vi];
      if (H && p.until) H.snowUntil = p.until;
      if (p.by === this.ctx.me) this.message(p.head ? `❄️ Right in the face! He can barely see for ${GEAR.snowball.ms / 1000} s.` : `❄️ Hit! Snow all over him: he can barely see for ${GEAR.snowball.ms / 1000} s.`, 2000, 'good');
    }
  },

  /** You're him, and a snowball got you: white over most of your view for 4 s (a second one starts it again). */
  onSnowed(p) {
    this.snowUntil = p.until;
    this.snowMs = p.ms || GEAR.snowball.ms;
    if (this.audio) this.audio.snowSplat(null, 0, true);
    this.shake = Math.max(this.shake || 0, 0.35);
    this.message('❄️ A snowball in the face! You can barely see.', Math.min(this.snowMs, Math.max(800, p.until - this.ctx.serverNow())), 'bad');
  },

  /** The splat over your view (a soft white blob, heavy white edges): an element over the canvas, made once. */
  snowOverlay(k) {
    if (!this.snowEl) {
      if (!k || !this.wrap) return;
      const el = document.createElement('div');
      el.className = 'rv-snowface';
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '4', opacity: '0',
        background: 'radial-gradient(ellipse 38% 34% at 46% 52%, rgba(255,255,255,0.98) 0%, rgba(250,252,255,0.96) 55%, rgba(245,248,255,0) 100%),'
          + 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.9) 0 9%, rgba(255,255,255,0) 14%),'
          + 'radial-gradient(circle at 66% 68%, rgba(255,255,255,0.9) 0 8%, rgba(255,255,255,0) 13%),'
          + 'radial-gradient(circle at 64% 34%, rgba(255,255,255,0.85) 0 6%, rgba(255,255,255,0) 11%),'
          + 'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0) 22%, rgba(240,244,250,0.92) 62%, rgba(255,255,255,1) 85%)' });
      this.wrap.append(el);
      this.snowEl = el;
    }
    const o = k.toFixed(3);
    if (this.snowEl.style.opacity !== o) this.snowEl.style.opacity = o;
  },

  /** Snowballs in the air; the splat on your view; the snow on his face (for everyone else). */
  updateSnow(dt) {
    const now = this.ctx.serverNow();
    for (const fx of this.snowFx.values()) {
      const { p, g } = fx; const pts = p.pts;
      const t = (now - p.at) / 1000;
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
      const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
      const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
      g.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      if (t > pts[pts.length - 1][3] + 1) { this.scene.remove(g); this.snowFx.delete(p.id); }
    }
    this.updateSnowCannon(dt);
    this.updateBursts(dt);
    this.updateSlowed(dt);
    const on = this.snowNow();
    this.snowV = clamp(this.snowV + (on ? dt * 8 : -dt * 1.6), 0, 1);
    const left = on ? (this.snowUntil - now) / this.snowMs : 0;
    this.snowOverlay(this.snowV * (left > 0.15 || !on ? 1 : 0.75 + left * 1.6));
    for (const H of this.vs || []) {
      const v = H.v || {};
      const lit = Boolean(v.sn && now < v.sn && !v.hid && v.x != null) || Boolean(H.snowUntil && now < H.snowUntil && !v.hid && !v.dis);
      if (!lit && !H.snowFace) continue;
      if (!H.snowFace && H.m && H.m.headG) H.snowFace = this.makeSnowFace(H.m.headG);
      if (H.snowFace) H.snowFace.visible = lit && !(this.role === 'verity' && H.i === this.myI);
    }
  },

  /** A lump of snow stuck on his face (third person): a few white balls over his eyes and nose. */
  makeSnowFace(headG) {
    const T = this.T;
    const mat = this.snowFaceMat || (this.snowFaceMat = new T.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.95, emissive: 0x23262b }));
    const g = new T.Group();
    for (const [x, y, z, r] of [[0, 0.02, -0.22, 0.12], [-0.08, 0.07, -0.19, 0.08], [0.08, 0.06, -0.2, 0.085], [0.03, -0.06, -0.21, 0.075], [-0.06, -0.03, -0.22, 0.065]]) {
      const m = new T.Mesh(this.snowFaceGeo || (this.snowFaceGeo = new T.IcosahedronGeometry(1, 1)), mat);
      m.scale.setScalar(r); m.position.set(x, y, z); m.frustumCulled = false;
      g.add(m);
    }
    g.visible = false;
    headG.add(g);
    return g;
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
    this.updateSnow(dt);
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
    if (this.snowV > 0) {
      post.tintAmt = Math.max(post.tintAmt || 0, this.snowV * 0.35);
      post.tint = [1.35, 1.38, 1.45];
    }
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
    if (G.id === 'snowball') { n = String(G.n ?? 0); if (G.cd > now) { left = G.cd - now; total = D.cd; } }
    if (G.id === 'decoy') { n = String(G.n ?? 0); if (G.cd > now) { left = G.cd - now; total = D.cd; } }
    if (G.id === 'tracker' && G.on && G.cd > now) { left = G.cd - now; total = D.every; n = String(Math.ceil(left / 1000)); }
    const stim = G.id === 'stim' ? this.stimNow() : null;
    if (stim) { left = (stim === 'rush' ? G.rush : G.crash) - now; total = stim === 'rush' ? D.ms : D.crash; n = String(Math.ceil(left / 1000)); }
    const used = (D.per === 'floor' && G.n === 0 && !(G.id === 'invis' && G.until > now) && !stim) || ((G.id === 'flashbang' || G.id === 'decoy' || G.id === 'snowball') && !(G.n > 0)) || (G.id === 'tracker' && !G.on);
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
