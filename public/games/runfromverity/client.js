// Run from Verity — client. Mounted by the core GameHost (see /js/core/gameHost.js).
//
// The Backrooms in first person (or, if you're Verity, from behind his back or through his eyes). The server runs
// the round: who's where, his abilities, shots, blocks, breakers, the kill. This client draws the level and its
// failing lights, the other players, him (his true form, from the office game, or his ball: forms.js), his ghost,
// his parcels (parcels.js), the lasers and tracers, and plays the hum, the footsteps and him. The HUD is in
// hud.js; playing a hider in hider.js; playing him in seeker.js.
//
// There can be more than one of him (one for every three playing): `this.vs` has a record for each (his snapshot v,
// where he's drawn vr, his body m, his ball, his light), and `this.v` / `this.vr` / `this.monster` are the one you
// play, or (hiding, or watching) the one in focus: the last one you hit, or the nearest. Each is one of the types
// (Verity, Lovity, Falsity, Cruelty, the Lord: engine/vtypes.js), dressed and played by typefx.js.
//
// A three-floor run (engine/floors.js): when the elevator leaves, the server sends the next floor's level at once and
// this swaps it in place during the ride (newFloor: the old level's meshes go, the new map and level are built with
// the same lighting uniforms, everyone's carried to the same spot in the new car; events wait meanwhile). Someone who
// was eaten before it left is one of him from then on: their game starts again (mount), as him.
//
// Helper computers (helpfx.js): on a slow computer a faster one may draw this view and stream it here (the HUD, the
// sounds, the keys and the moves stay here); in that faster computer's hidden frame, this game draws only the 3D
// world, for them (ctx.drawFor).

import * as M from './engine/maze.js';
import { RoomsLib } from './engine/textures.js';
import { preload as preloadTextures, saveSoon as saveTextures, loadSculpt, saveSculpt, setLazy } from './engine/texcache.js';
import { themeOf } from './engine/themes.js';
import { levelFlicker } from './engine/levels.js';
import { buildLevel, cellLit, rebuildWalls } from './engine/world.js';
import { GLOW, placeGlow } from './engine/glow.js';
import { kindOf } from './engine/objects.js';
import { HP, gunOf, LIMB, bodyParts, partName, weak } from './engine/guns.js';
import { INFECT } from './engine/events.js';
import { glitchLevels, glitchTheme, buildPieces } from './engine/glitchworld.js';
import { LASERS, mulOf } from './engine/tree.js';
import { kitFromCode } from './engine/attachments.js';
import { OrbitalFx } from './orbital.js';
import { makeHider, makeGunView, blockMaterials, makeBlock, makeItem, ghostMaterial, makeBrain } from './engine/figures.js';
import { makeMonster, sculptData, useSculpt } from '../verity/engine/monster.js';
import { clipBody, makeClip, setClip } from './engine/wallclip.js';
import { RoomsAudio, Voice } from './engine/audio.js';
import { HuntPost } from './engine/post.js';
import { HudMixin, loadPrefs } from './hud.js';
import { SnowFxMixin } from './snowfx.js'; // (winter: snow in every level, looks only)
import { HiderMixin } from './hider.js';
import { SeekerMixin } from './seeker.js';
import { EventFxMixin } from './eventfx.js';
import { FormFxMixin } from './forms.js';
import { ParcelFx } from './parcels.js';
import { LevelFxMixin } from './levelfx.js';
import { TntFxMixin } from './tntfx.js';
import { TaskMixin } from './tasks.js';
import { VaultFxMixin } from './vaultfx.js';
import { KeysMixin, loadKeys } from './keys.js';
import { TypeFxMixin } from './typefx.js';
import { LiftFxMixin } from './liftfx.js';
import { FunMixin } from './fun.js';
import { GearFxMixin } from './gearfx.js';
import { HackMixin } from './hacker.js';
import { MissionFxMixin } from './missionfx.js';
import { ObjectsFxMixin } from './objectsfx.js';
import { VentFxMixin } from './ventfx.js';
import { HelpFxMixin } from './helpfx.js';
import { TouchMixin } from './touch.js';
import { FlameFxMixin } from './flamefx.js';
import { AccelFxMixin } from './accelfx.js';
import { SkinFxMixin } from './skinfx.js'; // (holiday gun skins' effects: looks only)
import { NadeFxMixin } from './nadefx.js'; // (grenades: the secondaries' other kind)
import { GlitchFxMixin } from './glitchfx.js';
import { CashFxMixin } from './cashoutfx.js';
import { ZombieFxMixin } from './zombiefx.js'; // (Infection's zombies)
import { TurncoatFxMixin } from './turncoatfx.js'; // (The Turncoat: the role cards, the ability bar, the vote)
import { WarzoneFxMixin } from './warzonefx.js'; // (Warzone: the respawns, the scoreboard, the rules card)
import { disposeObjGeometries } from './engine/objmodels.js';
import { typeOf } from './engine/vtypes.js';
import { blinkTags, makePart } from './engine/partmodels.js';
import { PART, PARTS } from './engine/parts.js';
import { closeTree } from './upgrades.js';
import { closeGunsmith } from './gunsmith.js';
import { current as powerNow, report as reportPower } from '/js/core/power.js';
import { music } from '/js/core/music.js'; // (winter's music: pushed right down in a round, gone when he's close)


const RUSH_MS = 10_000; // (loading longer than this: in now, and the rest fills in as you play: rush)
const THREE_URL = '/vendor/three/three.module.js';
const SEND_HZ = 20;
const PANEL_POOL = 4;
const FLASH_POOL = 3;
const PRINTS = 260;
const QUALITY = {
  high: { pr: 1.5, px: 1.8e6, shadow: 1024, msaa: 4, ao: true, bloom: true },
  medium: { pr: 1.0, px: 1.5e6, shadow: 1024, msaa: 0, ao: false, bloom: true },
  low: { pr: 0.75, px: 1.1e6, shadow: 512, msaa: 0, ao: false, bloom: false },
  // (for slow computers: half the pixels, the smallest flashlight shadow, and his lighter body even up close)
  lowpower: { pr: 0.5, px: 0.6e6, shadow: 256, msaa: 0, ao: false, bloom: false, light: true },
};
// (how much a frame is at each, per million pixels drawn, against High on a big window: the power score's frames)
const WORK = { high: 3.5, medium: 2.1, low: 1.5, lowpower: 1.4 };
// Auto: the steps it goes down when frames come too slowly (fewer pixels first, then the effects) and back up when
// there's plenty of room: [preset, the most pixels drawn per CSS pixel]. On Auto, px caps the pixels drawn a frame
// (a big window on a Retina screen at 1.5 was 3.3 million, with every effect: twice what high needs to look right).
const AUTO_STEPS = [['high', 1.5], ['high', 1.0], ['medium', 1.0], ['medium', 0.8], ['low', 0.75], ['low', 0.6], ['lowpower', 0.5]];
/**
 * Where Auto starts on a computer it hasn't settled on yet in this tab: by its power score (core/power.js). Fast ones
 * (50 and up, and before there's a score) at the top as ever; OK at High with fewer pixels; slow ones lower.
 */
function startStep(touch) {
  const p = powerNow(); const sc = p ? p.score : null;
  const step = sc == null || sc >= 50 ? 0 : sc >= 25 ? 1 : sc >= 15 ? 3 : sc >= 8 ? 5 : 6;
  return touch ? Math.max(2, step) : step;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tick = () => new Promise((r) => setTimeout(r, 0));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Closest approach between the ray a + dir·t (0 ≤ t ≤ maxT) and the segment p→q: { d, t, p: the point on p→q }. */
function raySegment(a, dir, maxT, p, q) {
  const d1 = [dir[0] * maxT, dir[1] * maxT, dir[2] * maxT];
  const d2 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const r = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const dot = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const A = dot(d1, d1); const E = dot(d2, d2); const F = dot(d2, r);
  let s; let t;
  if (E < 1e-9) { t = 0; s = clamp(-dot(d1, r) / A, 0, 1); } else {
    const C = dot(d1, r); const B = dot(d1, d2); const den = A * E - B * B;
    s = den > 1e-9 ? clamp((B * F - C * E) / den, 0, 1) : 0;
    t = (B * s + F) / E;
    if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
  }
  const c1 = [a[0] + d1[0] * s, a[1] + d1[1] * s, a[2] + d1[2] * s];
  const c2 = [p[0] + d2[0] * t, p[1] + d2[1] * t, p[2] + d2[2] * t];
  return { d: Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]), t: s * maxT, p: c2 };
}

export default {
  mount(root, ctx) {
    let game = new RunGame(root, ctx);
    return {
      onState: (s) => {
        if (game.state && s && s.role !== game.state.role && (s.role === 'verity' || s.role === 'hider')) {
          const brought = Boolean(s.staffIn && (!game.state.staffIn || game.state.staffIn.n !== s.staffIn.n));
          const rushed = game.rushed;
          game.destroy();
          if (game.wrap) game.wrap.remove();
          game = new RunGame(root, ctx, { turned: s.role === 'verity' && !brought, brought, rushNow: rushed });
        }
        game.onState(s);
      },
      onEvent: (t, p) => game.onEvent(t, p),
      onRoom: () => {},
      destroy: () => game.destroy(),
    };
  },
};

class RunGame {
  constructor(root, ctx, opts = {}) {
    this.root = root;
    this.ctx = ctx;
    this.turned = Boolean(opts.turned); // (eaten before the elevator left: one of him now)
    this.brought = Boolean(opts.brought);
    this.rushNow = Boolean(opts.rushNow); // (the last load here was slow: the light start straight away, rushWatch)
    this.h = ctx.ui.h;
    this.prefs = loadPrefs();
    this.binds = loadKeys(); // (which key does what: keys.js, changed on the start screen)
    this.keys = new Set();
    this.p = { pos: [0, 0, 0], vel: [0, 0], yaw: 0, pitch: 0, crouch: false, eye: M.EYE, stamina: 1, battery: 1, walked: 0, stepAcc: 0, running: false, moving: false };
    this.status = 'loading';
    this.role = null;
    this.state = null;
    this.remotes = new Map();
    this.culled = []; // (bodies left out of this frame: cullFigures)
    this.items = new Map();
    this.blocks = new Map();
    this.ghosts = new Map();
    this.debris = [];
    this.breakerState = {};
    this.exitOpen = false;
    this.flickers = [];
    this.blackout = null;
    this.surges = [];
    this.leads = [];
    this.pings = [];
    this.fx = [];
    this.prints = [];
    this.cds = {};
    this.cdTotal = {};
    this.mine = {};
    this.vs = []; // every one of him: { i, v (the server's snapshot), vr (where he's drawn), m (his body), ball, light, … }
    this.myI = null; // which one you play (if you do)
    this.focusI = 0; // (hiding or watching: the one the HUD's about)
    this.brains = 0;
    this.time = 0;
    this.shake = 0; this.glitch = 0; this.flash = 0; this.red = 0; this.black = 0; this.tintAmt = 0; this.exposure = 1;
    this.tpSeq = 0;
    this.sendT = 0;
    this.lastSent = '';
    this.spec = 0;
    this.touchMove = [0, 0];
    this.destroyed = false;
    this.firstState = new Promise((r) => { this.gotState = r; }); // (which level it is: the engine waits for it)
    this.ride = null; // the elevator on its way up: { at, until, from, to } (server time)
    this.liftClose = null; // its doors closing: { at, until }
    this.liftWait = null; // what it's waiting for: { why, inside, closing }
    this.swapping = false; // building the next floor (newFloor): events wait in swapEvents
    this.loadT = {}; this.loadAt = this.lapAt = performance.now(); // (how long loading took, a step at a time: lap)
    this.drawFor = ctx.drawFor || null; // (a helper computer's hidden frame: only the 3D world, for someone else: helpfx.js)
    this.touchInit(); // (touch screens, and whichever of touch, mouse and keys was used last: touch.js)
    try { if (localStorage.getItem('bullis.debug') === '1') window.__rfv = this; } catch { /* ignore */ }
    this.voice = new Voice();
    this.voice.enabled = this.prefs.voice !== false;
    this.hiderInit();
    this.seekerInit();
    this.eventInit();
    this.tntInit();
    this.nadeFxInit();
    this.objInit(); // (the objects lying about: objectsfx.js)
    this.vaultInit();
    this.ventInit();
    this.formInit();
    this.typeFxInit();
    this.levelFxInit();
    this.funInit();
    this.gearFxInit(); // (the hiders' abilities: gearfx.js)
    this.buildDom();
    this.helpInit(); // (helper computers: streamed here, or drawn for someone: helpfx.js)
    this.checkFun(); // (🌈 Fun mode, if they turned it on for themselves: fun.js)
    this.touchStart(); // (a touch-only screen starts with the buttons up: touch.js)
    if (!this.drawFor && this.ctx.onChat) this.ctx.onChat((m) => this.onChatLine(m)); // (the room's chat, for the in-game 💬)
    this.bindInput();
    this.rushWatch();
    this.ready = this.loadEngine().catch((err) => {
      console.error(err);
      this.fatal('Something went wrong loading the Backrooms.');
    });
  }

  /** Watch the loading: past RUSH_MS and not in yet, jump them in (rush). */
  rushWatch() {
    if (this.drawFor) return; // (a helper computer's hidden frame: nobody's waiting at it)
    let ms = RUSH_MS;
    try { ms = Number(localStorage.getItem('bullis.rushMs')) || RUSH_MS; } catch { /* ignore */ } // (a shorter one, for trying it)
    this.rushMs = ms;
    this.rushT = setTimeout(() => this.rush(), this.rushNow ? 0 : ms); // (rushNow: the last load here was slow too)
  }

  /**
   * Loading too long: the textures still to paint become plain stand-ins, his body is the lighter sculpt and the
   * shaders' warm-up is left out (a helper computer's light start does the same: helpfx.js), and they're filled in
   * once playing. No word from the server yet: ask again.
   */
  rush() {
    if (this.destroyed || this.built) return;
    if (!this.light) { this.light = true; this.rushed = true; setLazy(true); }
    if (!this.state) { this.ctx.send('resync'); this.rushT = setTimeout(() => this.rush(), 3000); }
  }

  /** The same, from inside a long step the timer can't break into. */
  rushCheck() { if (!this.built && !this.light && this.rushMs && performance.now() - this.loadAt > this.rushMs) this.rush(); }

  /** The one of him you play; otherwise the one in focus (the last you hit, or the nearest: updateMonster). */
  him() {
    if (this.role === 'verity' && this.myI != null && this.vs[this.myI]) return this.vs[this.myI];
    return this.vs[this.focusI] || this.vs[0] || null;
  }

  get v() { const H = this.him(); return H ? H.v : null; }

  get vr() { const H = this.him(); return H ? H.vr : null; }

  get monster() { const H = this.him(); return H ? H.m : null; }

  /** How high this floor's ceiling is (the warehouse's is higher: maze.js ceilOf). */
  get ceil() { return M.ceilOf(this.map); }

  /** The record for one of him (an event's vi: 0 if it doesn't say). */
  hOf(vi) { return this.vs[vi | 0] || this.vs[0] || null; }

  /** Is this one of him the one you play? */
  isMine(H) { return Boolean(H && this.role === 'verity' && H.i === this.myI); }

  /**
   * A body (and a ball) for one of him (i: which; mine: the one you play, its head and ball hidden when you look out
   * through them). lit: hook it up with the level's light at once (one more of him later in a run: the ones eaten
   * before the elevator left); at the start, setupLevel and setupLights do that for all of them.
   */
  async addHim(i, mine, progress = () => {}, lit = true) {
    const T = this.T;
    const m = await makeMonster(T, this.lib, progress, { quick: this.rushed });
    if (this.destroyed) return null;
    if (mine) m.headPivot.traverse((o) => o.layers.set(1)); // (yours: hidden when you look out through his face)
    this.markHim(m); // (each type's markings, there to show or hide)
    if (mine) m.headPivot.traverse((o) => o.layers.set(1)); // (and the ones on his head too: Baby Verity's bonnet would be round your eyes)
    clipBody(T, m); // (the bits of him that poke through a wall aren't there: engine/wallclip.js)
    this.scene.add(m.root);
    const H = { i, v: null, vr: null, m, ball: null, light: null, type: null, bs: { roll: 0, yaw: 0, pitch: 0, rollT: 0, giggleT: 6, blinkT: 2 } };
    this.vs[i] = H;
    this.makeBall(H, mine); // (his ball: forms.js)
    if (lit && this.U) {
      const hook = (o) => { if (o.isMesh && o.material && !o.material.userData.cellLit && o.material.isMeshStandardMaterial) cellLit(o.material, this.Ufig || this.U); };
      m.root.traverse(hook); H.ball.root.traverse(hook);
      H.light = { position: new T.Vector3(), color: new T.Color(0x9fd8ff), intensity: 0 };
      if (this.fun) this.befriend(m, 'verity', true);
    }
    return H;
  }

  /** Bodies for any more of him than there are (the state says how many: one he ate came up the elevator shaft). */
  async moreOfHim(s) {
    const snaps = (s && s.veritys) || [];
    for (let i = this.vs.length; i < snaps.length; i++) {
      const H = await this.addHim(i, s.myV === i);
      if (!H || this.destroyed) return;
      if (snaps[i] && snaps[i].type) this.dressHim(H, snaps[i].type);
    }
  }

  // ================================================================= input
  bindInput() {
    if (this.drawFor) return; // (a helper's frame: their keys stay on their computer)
    this.onKeyDown = (e) => {
      if (!this.built || window.bullisPractice) return; // (🧗 parkour practice open over it: its keys, not ours)
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (this.taskOpen) { this.taskKey(e, true); return; } // (a breaker's job on the screen: tasks.js)
      if (this.hackOpen) { this.hackKey(e, true); return; } // (the laptop's screen: hacker.js)
      if (this.voteKeyDown(e)) return; // (The Turncoat's vote: number keys pick, nothing else: turncoatfx.js)
      if (!this.locked && !this.touchPlaying) { if (this.inVent()) this.ventKey(e); return; } // (up in the vents, the mouse free: his three vents' keys still work: ventfx.js)
      this.keys.add(e.code);
      const side = this.role === 'verity' ? 'verity' : 'hider';
      if (this.actionOf(side, e.code) === 'list') { e.preventDefault(); this.listOpen = true; return; }
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (this.role === 'hider') this.hiderKey(e, true);
      else if (this.role === 'verity') this.seekerKey(e, true);
    };
    this.onKeyUp = (e) => {
      this.keys.delete(e.code);
      if (this.taskOpen) { this.taskKey(e, false); return; }
      if (this.hackOpen) { this.hackKey(e, false); return; }
      if (this.actionOf(this.role === 'verity' ? 'verity' : 'hider', e.code) === 'list') this.listOpen = false;
      if (this.role === 'hider') this.hiderKey(e, false);
    };
    this.onMouseMove = (e) => {
      if (!this.locked) { this.ventMouse(e, 'move'); return; } // (up in the vents: dragging to look round: ventfx.js)
      if (this.dying || this.killing()) return; // (in the middle of a kill, he's frozen over them: seeker.js)
      const s = this.prefs.sens * (this.role === 'hider' ? 1 - this.adsT * 0.55 : 1);
      this.p.yaw -= e.movementX * s;
      this.p.pitch = clamp(this.p.pitch - e.movementY * s, -1.45, 1.45);
    };
    this.onMouseDown = (e) => {
      if (window.bullisPractice) return;
      if (!this.locked) { this.ventMouse(e, 'down'); return; }
      if (this.role !== 'verity' && this.status !== 'alive' && this.status !== 'zombie' && !this.dying) { this.spec++; return; } // (a zombie plays on: zombiefx.js)
      if (e.button !== 0) { this.onKeyDown({ code: `Mouse${e.button}`, target: null, repeat: false, preventDefault() {} }); return; } // (the other buttons are keys you can bind: keys.js)
      if (this.role === 'hider') this.hiderMouse(e.button, true);
      else if (this.role === 'verity') this.seekerMouse(e.button, true);
    };
    this.onMouseUp = (e) => {
      if (this.ventMouse(e, 'up')) return;
      if (e.button !== 0) { this.onKeyUp({ code: `Mouse${e.button}` }); return; }
      if (this.role === 'hider') this.hiderMouse(e.button, false);
    };
    this.onLock = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.unlockAt = performance.now(); // (a lock asked for straight after is refused: touch.js onLockErr)
        this.keys.clear();
        this.ads = false;
        this.listOpen = false;
        this.placing = false;
        if (!this.touchPlaying) { this.flameStopMine('lock'); this.accelStopMine('lock'); } // (the flamethrower and the Accelerator: never left going: flamefx.js, accelfx.js)
        if (this.taskOpen) return; // (a breaker's job has the mouse: no pausing for that)
        if (this.voteOn) return; // (The Turncoat's vote has the mouse: turncoatfx.js)
        if (this.inVent()) return; // (up in the vents: the mouse is let go on purpose, to click a vent: ventfx.js)
        if (this.touchPlaying) return; // (they've gone on by touch: no pause for a lost mouse lock)
        if (this.role === 'hider') this.releaseBreaker();
        if (this.built && !this.dying) this.showStart(true);
      } else { this.touchPlaying = false; this.el.start.classList.remove('open'); this.stopBind(); }
    };
    this.onResize = () => this.resize();
    this.onVisibility = () => { if (document.hidden) { this.flameStopMine('hidden'); this.accelStopMine('hidden'); } this.lastSent = ''; this.network(0, true); if (!document.hidden && this.started && this.audio) this.audio.start(); }; // (sound back after the tab or the iPad was away; Safari may want a touch for it: touch.js)
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    this.onLagGraphics = () => { if (this.built && this.post) this.applyQuality(); };
    window.addEventListener('bullis:graphics', this.onLagGraphics);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('fullscreenchange', this.onResize);
    document.addEventListener('webkitfullscreenchange', this.onResize); // (Safari)
    document.addEventListener('visibilitychange', this.onVisibility);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('click', () => { if (!this.touch && this.built && !this.locked && !this.ventDragged() && !this.tvOpen) this.begin(); }); // (tvOpen: The Turncoat's vote screen has the mouse) // (not the end of a drag, looking round from a vent: ventfx.js)
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.wrap);
  }

  /** Start playing (a click: pointer lock + sound). */
  begin() {
    if (this.audio) this.audio.start();
    this.started = true;
    if (this.touch) { this.touchPlaying = true; this.el.start.classList.remove('open'); this.touchBegin(); return; }
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch { /* ignore */ }
  }

  get active() { return (this.locked || this.touchPlaying) && !this.dying && !this.voteOn; } // (voteOn: The Turncoat's vote, the round stopped: turncoatfx.js) // (touchPlaying: by touch, or a mouse that couldn't be locked: touch.js)

  nameOf(id) {
    if (id === 'verity' || id == null) return 'Verity';
    const p = this.ctx.player(id);
    return p ? p.name : 'someone';
  }

  aliveCount() {
    let n = 0;
    for (const r of this.roster || []) {
      const st = this.remotes.get(r.id) ? this.remotes.get(r.id).t.s : r.status;
      if (st === 'alive' || st === 'grabbed') n++;
    }
    if (this.role === 'hider' && this.status === 'alive' && !(this.roster || []).some((r) => r.id === this.ctx.me)) n++;
    return n;
  }

  // ================================================================ engine
  async loadEngine() {
    let T;
    try {
      T = await import(THREE_URL);
      this.lap('three');
    } catch (err) {
      this.fatal('Could not load the 3D engine. Restart the server after running npm install.');
      throw err;
    }
    this.T = T;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (err) {
      this.fatal("This browser or computer doesn't support WebGL, which this game needs.");
      throw err;
    }
    this.renderer = renderer;
    renderer.outputColorSpace = T.LinearSRGBColorSpace;
    renderer.toneMapping = T.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x000000);
    this.scene.fog = new T.FogExp2(0x000000, 0.05);
    this.camera = new T.PerspectiveCamera(this.prefs.fov, 1, 0.04, 200);
    this.camera.rotation.order = 'YXZ';
    this.camera.layers.enable(1);
    this.scene.add(this.camera);
    this.post = new HuntPost(T, renderer);
    this.lap('renderer');
    // which level of the Backrooms (the server's first state says; it's nearly always here already)
    const first = this.state || await this.firstState;
    if (this.destroyed) return;
    this.lap('state');
    // (the round's level; and the floor's, which in a three-floor run's warehouse isn't the same: floors.js)
    this.levelId = (first && (first.level || (first.mapOpts && first.mapOpts.level))) || 'level0';
    this.floorLevel = (first && first.mapOpts && first.mapOpts.level) || this.levelId;
    this.theme = themeOf(this.floorLevel);
    this.lib = new RoomsLib(T, renderer, this.levelId);
    // (the warehouse's textures too, if the run's still to get there: painted now, behind the loading screen, not
    // during the ride)
    // (the Glitch: the map now, for which levels its pieces are: only their textures, not Level 0's: engine/glitchworld.js)
    if (this.floorLevel === 'glitch' && first) this.map0 = M.generate(first.seed, first.mapOpts);
    const libs = this.map0 && this.map0.tiles ? glitchLevels(this.map0).map((lv) => this.lib.forLevel(lv)) : [this.lib];
    if (this.floorLevel !== this.levelId && !this.map0) libs.push(this.lib.forLevel(this.floorLevel));
    else if (first && first.plan && first.plan.includes('parts') && first.floorId === 'lift') libs.push(this.lib.forLevel('warehouse'));
    // (painted before, in this tab or on an earlier visit: from memory or this browser's disk, not painted again)
    // (and his sculpted head and body, the same)
    [this.texLoaded, this.sculptLoaded] = await Promise.all([Promise.all(libs.map((lib) => preloadTextures(lib.level))), loadSculpt(T, useSculpt)]);
    if (this.destroyed) return;
    this.lap('texDisk');
    const keys = libs.flatMap((lib) => lib.keys().filter((k) => !lib.painted(k)).map((k) => [lib, k])).concat([[this.lib, 'skin'], [this.lib, 'cardboard']]);
    this.checkFun(); // (the room's Mode: the first state says)
    const words = ((this.fun && this.funLevel(this.floorLevel)) || this.theme).loading.concat(['Locking the exit…', 'Something is following…']);
    for (let i = 0; i < keys.length; i++) {
      keys[i][0].get(keys[i][1]);
      this.progress(this.turned ? "You didn't make it. You're one of him now…" : words[Math.min(i, words.length - 1)] || 'Noclipping…', (i / keys.length) * 0.55);
      await tick();
      if (this.destroyed) return;
    }
    this.lap('textures');
    this.progress('He followed you in…', 0.6);
    await tick();
    // every one of him (how many: the round's first state says), each one's body dressed as his type (typefx.js)
    const snaps = (first && (first.veritys || (first.verity ? [first.verity] : null))) || [{ i: 0 }];
    if (this.turned) this.progress("You didn't make it. You're one of him now…", 0.6);
    for (let i = 0; i < snaps.length; i++) {
      await this.addHim(i, i === first.myV, (f) => this.progress(this.turned ? "You didn't make it. You're one of him now…" : 'He followed you in…', 0.6 + ((i + f) / snaps.length) * 0.3), false);
      if (this.destroyed) return;
    }
    this.myI = first.myV ?? null;
    const ghostClip = makeClip(T);
    this.ghostMat = ghostMaterial(T, null, ghostClip);
    this.ghost = await makeMonster(T, this.lib, () => {}, { material: this.ghostMat, eyeMaterial: new T.MeshBasicMaterial({ color: 0x000000 }), quick: this.rushed });
    clipBody(T, this.ghost, ghostClip);
    this.scene.add(this.ghost.root);
    if (snaps.some((v) => v.type === 'lord')) await this.decoyPool(); // (the Lord's copies: typefx.js)
    this.lap('figures');
    this.audio = new RoomsAudio(this.ctx.sound);
    this.audio.setLevel(this.floorLevel, this.theme);
    if (this.fun) this.setFun(true); // (its sounds: engine/funaudio.js)
    this.raycaster = new T.Raycaster();
    this.raycaster.camera = this.camera; // (sprites need it to be raycast at all)
    this.engineReady = true;
    this.lap('audio');
    this.progress('Noclipping…', 0.95);
    if (this.state && !this.built) this.setupLevel(this.state);
  }

  setupLevel(s) {
    const T = this.T;
    this.lap('wait'); // (for the round's first state, if it wasn't here yet)
    this.rushCheck();
    this.map = this.map0 && this.map0.seed === s.seed ? this.map0 : M.generate(s.seed, s.mapOpts);
    this.map0 = null;
    if (this.map.tiles) this.theme = glitchTheme(this.map); // (the Glitch: every piece's light colours in one)
    this.lap('map');
    this.applyBroken(s.broken, false); // (walls orbital strikes have already taken out)
    if (s.lift && s.lift.open) M.openLift(this.map); // (the elevator's doors: the breakers powered it, or it's arrived)
    this.level = buildLevel(T, this.floorLib(), this.map, this.theme);
    if (this.map.tiles) buildPieces(T, this.lib, this.map, this.level); // (the Glitch: every piece its own walls, lights, props)
    this.lap('level');
    // (past the fog there's nothing to see: don't draw it)
    if (this.theme.far) { this.camera.far = this.theme.far; this.camera.updateProjectionMatrix(); }
    this.scene.add(this.level.root);
    this.U = this.level.U;
    this.Ufig = { ...this.U, uFun: { value: 0 } }; // (people and guns: lit like the level, but their own colours in Fun mode)
    for (const H of this.vs) H.m.root.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.cellLit && o.material.isMeshStandardMaterial) cellLit(o.material, this.Ufig); }); // (Ufig: his own colours in Fun mode)
    this.ballLit();
    this.decoysLit();
    this.blockMats = blockMaterials(T, this.lib, this.U);
    this.objLevel(); // (this floor's objects: objectsfx.js)
    this.setupLights();
    this.setupFx();
    this.flameSetup(); // (the flamethrower's pools and its light: made now, so they're in the warm-up compile: flamefx.js)
    this.accelSetup(); // (the Accelerator's pools and its light, the same: accelfx.js)
    this.snowSetup(); // (the Snow Cannon's burst lights, kept in the scene, and its pooled, pre-compiled bursts: gearfx.js)
    this.orbital = new OrbitalFx(this);
    this.buildNukeFx(); // (the blast: nukefx.js)
    this.parcelFx = new ParcelFx(this);
    this.eventLevel(s); // (what the round's Event changes about how it looks)
    this.levelFxSetup(); // (the level's own goings-on: drips, steam, sparks, doors: levelfx.js)
    this.snowBuild(s); // (winter: drifts and flakes, before the warm-up compile: snowfx.js)
    this.itemGroup = new T.Group();
    this.scene.add(this.itemGroup);
    this.role = s.role;
    if (this.role === 'hider') {
      this.gunView = makeGunView(T, this.Ufig, (s.me && s.me.gun) || 'carbine', null, (gid) => this.holidaySkin(gid));
      this.camera.add(this.gunView.root);
      this.gunId = this.gunView.id;
    }
    if (this.role === 'verity') this.U.uCellFloor.value = 0.15; // he sees in the dark (dimly, but well enough to hunt)
    // the interactive things
    for (const [id, br] of this.level.breakers) { br.root.userData = { kind: 'breaker', id }; } // (the vault's switches too)
    if (this.level.vault) this.level.vault.button.userData = { kind: 'nuke' }; // (its door: 'vaultDoor', engine/vault.js)
    this.lap('extras');
    this.rushCheck();
    if (!this.light) this.compileHidden(); // (the vault's insides, the vent duct: ventfx.js. A light start: later, helpfx.js)
    this.lap('compile');
    if (!this.light) this.warmFigures();
    this.lap('warm');
    this.built = true;
    clearTimeout(this.rushT);
    this.applyState(s, true);
    this.applyQuality();
    this.resize();
    if (this.fun) this.funWorld(true);
    this.lap('start');
    this.loadT.total = Math.round(performance.now() - this.loadAt);
    if ((!this.light || this.rushed) && !this.drawFor) reportPower({ load: this.loadT.total }); // (the power score's load time: core/power.js; not a light start's, or a helper frame's)
    saveTextures(); // (what was painted just now, for the next visit: in the background)
    saveSculpt(sculptData);
    this.el.loading.style.display = 'none';
    this.showStart(false);
    if (!this.touch && !this.drawFor && document.pointerLockElement === document.documentElement) {
      this.begin();
      setTimeout(() => { if (document.pointerLockElement === document.documentElement) document.exitPointerLock(); }, 700);
    }
    this.loop();
    if (this.rushed) this.message('⚡ Loading was slow, so you\'re in already. The rest fills in as you play.', 5000, 'good');
    if ((s.veritys || []).length > this.vs.length) this.moreOfHim(s); // (more of him than when it started loading)
    this.helpBuilt(); // (a light start: the rest in the background, if this computer can spare it: helpfx.js)
  }

  /** How long that step of loading took (ms, in loadT): for the power score's load time (core/power.js). */
  lap(name) { const t = performance.now(); this.loadT[name] = Math.round(t - this.lapAt); this.lapAt = t; }

  /**
   * The vault's insides are hidden till its door opens, and the blast till it goes off: compile their shaders now
   * (and the rest of the level's), not with a hitch the moment they're needed.
   */
  compileHidden() {
    const inside = this.level.vault && this.level.vault.inside;
    const duct = this.level.vents && this.level.vents.duct; // (and the duct he's in when they put him down: ventfx.js)
    if (inside) inside.visible = true;
    if (duct) duct.visible = true;
    if (this.nukeFx) this.nukeFx.compiling = true;
    const flakes = this.snow && this.snow.pts; // (winter's flakes, even if this preset shows none: snowfx.js)
    if (flakes) flakes.visible = true;
    this.renderer.compile(this.scene, this.camera);
    if (flakes) this.snowQuality();
    if (inside) inside.visible = false;
    if (duct) duct.visible = false;
    if (this.nukeFx) this.nukeFx.compiling = false;
  }

  /** The textures this floor's level is painted with (floor 2's warehouse has its own: RoomsLib.forLevel). */
  floorLib() { return this.lib.forLevel(this.map && this.map.tiles ? this.map.tiles[0].level : this.floorLevel || this.levelId); } // (the Glitch: its first piece's)

  // ================================================================ floors
  /**
   * The elevator's gone up (a three-floor run: engine/floors.js): the floor it left goes, and the one it's going to
   * is built in its place while the doors are shut (the car's the same on every floor, and you're in the same spot in
   * it). Bodies for any more of him are built first (that takes a moment); events wait till it's done (onEvent).
   */
  async newFloor(s) {
    this.swapping = true;
    this.swapEvents = [];
    try {
      const t0 = performance.now();
      await this.moreOfHim(s);
      if (this.destroyed) return;
      // (not in the car: the screen goes black first, then it's swapped; in it, the doors are shut already)
      const wait = this.inCarNow() ? 0 : 700 - (performance.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (this.destroyed) return;
      this.swapLevel(s);
    } catch (err) { console.error('[runfromverity] the next floor', err); }
    this.swapping = false;
    const next = this.swapNext; this.swapNext = null;
    const evs = this.swapEvents; this.swapEvents = [];
    if (next) this.onState(next);
    for (const [t, p] of evs) this.onEvent(t, p);
  }

  /** The level swapped for the next floor's (the same lighting uniforms, so everything lit by them follows). */
  swapLevel(s) {
    const T = this.T;
    const old = this.level; const oldMap = this.map;
    const was = this.p.pos.slice(); const wasYaw = this.p.yaw;
    const rode = this.role === 'hider' && oldMap.lift && M.inCar(oldMap, was[0], was[2], -0.2);
    this.clearFloor();
    this.scene.remove(old.root);
    old.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); // (not their textures: the level's library is shared)
    });
    old.field.tex.dispose();
    this.map = M.generate(s.seed, s.mapOpts);
    this.applyBroken(s.broken, false);
    if (s.lift && s.lift.open) M.openLift(this.map);
    // (a floor in another level: the warehouse, and back again: its look, its air, how far you can see)
    const lv = (s.mapOpts && s.mapOpts.level) || this.levelId;
    if (lv !== this.floorLevel) {
      const leaving = this.floorLevel;
      if (leaving && leaving !== this.levelId && this.lib.levels.get(leaving)) this.lib.levels.get(leaving).release(); // (the warehouse's textures: freed once it's behind you)
      this.floorLevel = lv;
      this.theme = themeOf(lv);
      this.camera.far = this.theme.far || 200; this.camera.updateProjectionMatrix();
      if (this.audio) this.audio.swapLevel(lv, this.theme);
    }
    this.level = buildLevel(T, this.floorLib(), this.map, this.theme, this.U);
    this.scene.add(this.level.root);
    this.objLevel(); // (this floor's own objects: objectsfx.js)
    this.eventTint();
    if (this.eventId === 'crumbling' && s.broken && this.orbital) this.orbital.rubble(s.broken); // (this floor's ruins)
    for (const [id, br] of this.level.breakers) { br.root.userData = { kind: 'breaker', id }; }
    if (this.level.vault) this.level.vault.button.userData = { kind: 'nuke' };
    this.buildNukeFx();
    this.levelFxSetup();
    this.snowBuild(s); // (winter: this floor's snow: snowfx.js)
    if (!this.rushed) this.compileHidden(); // (a slow computer: straight to the floor)
    this.applyState(s, true);
    if (this.fun) this.funWorld(true); // (the new floor's light field and anything new)
    // (still looking the way you were, turned with the car)
    if (rode && this.map.lift) this.p.yaw = M.liftCarry(oldMap.lift, this.map.lift, was[0], was[2], wasYaw).yaw;
    this.p.vel = [0, 0];
    for (const H of this.vs) { if (H.v && H.vr && H.v.x != null) { H.vr.x = H.v.x; H.vr.z = H.v.z; H.vr.yaw = H.v.yaw; } H.m.resetFeet(); }
    for (const r of this.remotes.values()) r.cur = r.t.p.slice();
    if (!this.rushed) this.warmFigures();
    this.shake = Math.max(this.shake, 0.6); // (a jolt: the car lurching on its cables)
  }

  /** The floor it's leaving: everything that was on it goes (newFloor). */
  clearFloor() {
    for (const id of [...this.items.keys()]) this.removeItem(id);
    for (const id of [...this.blocks.keys()]) this.removeBlock(id, false);
    this.ghosts.clear(); this.ghostFade = null; this.ghostNow = null;
    for (const d of this.debris) this.scene.remove(d.m);
    this.debris = [];
    for (const f of this.fx) { this.scene.remove(f.m); if (f.kind === 'tracer' || f.kind === 'puff' || f.kind === 'ring') f.m.material.dispose(); }
    this.fx = [];
    for (const t of this.tntFx.values()) this.scene.remove(t.g);
    this.tntFx.clear();
    this.nadeClear(); // (grenades and smoke: nadefx.js)
    this.flameClear(); // (the streams and the scorch marks: flamefx.js)
    this.accelClear(); // (the beams: accelfx.js)
    if (this.orbital) this.orbital.clear();
    if (this.parcelFx) this.parcelFx.sync([]);
    this.syncDecoys([]);
    this.breakerState = {}; this.exitOpen = false; this.power = null;
    this.flickers = []; this.blackout = null; this.surges = []; this.leads = []; this.pings = []; this.prints = [];
    this.zapCell = null; this.breakingCell = null; this.brainAnim = null; this.swatFx = []; this.knock = null; this.dazedUntil = 0; this.getUp = null;
    this.holding = null; this.reviving = null; this.reviveP = 0; this.arming = false; this.opening = false; this.placing = false;
    if (this.taskOpen) this.closeTask(false, 'server');
    if (this.hackOpen) this.closeHack('floor');
    for (const f of this.flashFx.values()) this.scene.remove(f.g);
    this.flashFx.clear(); this.lightsUp = null; this.found = null; this.blindUntil = 0; this.snowUntil = 0; this.gearHold = null; // (the abilities' things: this floor's)
    this.nukeT = null; this.press = { by: [], have: 0, need: 1, p: 0, t: 0 }; this.doorT = null; this.vaultTold = false; this.nukeGoneAt = -99; this.nukeDead = null;
    this.comeback = null; this.liftClose = null; this.liftWait = null; this.liftTold = null;
    this.prying = false; this.fitting = false; this.pryP = 0; this.fitP = 0; this.pryWorking = false; this.liftJammed = false; this.liftCalled = false; this.liftParts = null; // (floor 2's)
    this.brokenN = 0; this.wallsDirty = false; this.mapBases = {}; this.interactDirty = true;
    if (this.placeMesh) this.placeMesh.visible = false;
    if (this.lfx && this.lfx.dropMat) { this.lfx.dropMat.dispose(); this.lfx.drops.length = 0; this.lfx.puffs.length = 0; this.lfx.steam.clear(); }
  }

  /** The elevator as the state has it (its doors, closing, the ride up): joining, catching up, or a new floor. */
  applyLift(s) {
    const lf = this.map && this.map.lift;
    if (lf && s.lift) {
      const changed = s.lift.open ? M.openLift(this.map) : M.shutLift(this.map);
      if (changed) { this.level.field.reopen(); this.mapBases = {}; }
      this.liftClose = s.lift.closing || null;
      const L = this.level.lift;
      if (L) {
        L.setOpen(s.lift.open, true);
        // (floor 2: broken down till it's fixed: its doors jammed, the panel's parts, its button)
        const stuck = lf.mode === 'stuck';
        L.setPower(stuck ? Boolean(s.exitOpen) || Boolean(s.ride) : s.lift.open || Boolean(s.ride) || Boolean(s.exitOpen));
        if (stuck) { L.setJammed(Boolean(s.lift.jammed)); L.setPry(s.lift.pry || 0); L.setCalled(Boolean(s.lift.called)); }
        if (s.parts) L.setParts(s.parts.need, s.parts.fitted);
      }
      this.liftJammed = Boolean(s.lift.jammed); this.liftCalled = Boolean(s.lift.called);
      this.interactDirty = true;
    }
    this.liftParts = s.parts ? { need: s.parts.need.slice(), fitted: s.parts.fitted.slice() } : null;
    this.ride = s.ride || null;
  }

  setupLights() {
    const T = this.T;
    // your flashlight
    const f = new T.SpotLight(0xf4f0e6, 0, 28, 0.5, 0.45, 1.5);
    f.map = this.lib.flashCookie();
    f.castShadow = true;
    f.shadow.mapSize.set(1024, 1024);
    f.shadow.camera.near = 0.1; f.shadow.camera.far = 26;
    f.shadow.bias = -0.0004; f.shadow.normalBias = 0.02;
    this.flash = 0;
    this.flashLight = f;
    this.scene.add(f, f.target);
    // other people's
    this.remoteFlash = [];
    for (let i = 0; i < FLASH_POOL; i++) {
      const s = new T.SpotLight(0xf4f0e6, 0, 22, 0.4, 0.6, 1.6); // (no cookie: a light with a map and no shadow doesn't project)
      this.scene.add(s, s.target);
      this.remoteFlash.push(s);
    }
    // the nearest few panels as real lights (sheen on the damp carpet, the wallpaper's relief)
    this.panelLights = [];
    for (let i = 0; i < PANEL_POOL; i++) {
      const L = new T.PointLight(0xfff0c8, 0, 6.5, 2);
      this.scene.add(L);
      this.panelLights.push({ L, cell: -1 });
    }
    // muzzle flashes, his rage, him shorting out
    this.flashPoint = new T.PointLight(0xffd8a0, 0, 8, 2);
    this.scene.add(this.flashPoint);
    for (const H of this.vs) H.light = { position: new T.Vector3(), color: new T.Color(0x9fd8ff), intensity: 0 };
    this.scareLight = new T.PointLight(0xff5040, 0, 5, 2);
    this.camera.add(this.scareLight);
    this.scareLight.position.set(0.05, -0.2, -0.15);
  }

  setupFx() {
    const T = this.T;
    const dot = this.lib.dot();
    this.tracerGeo = new T.CylinderGeometry(0.006, 0.006, 1, 6);
    this.tracerMat = new T.MeshBasicMaterial({ color: new T.Color(4, 3.4, 2.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    this.beamGeo = new T.CylinderGeometry(0.0035, 0.0035, 1, 5);
    this.beamMat = new T.MeshBasicMaterial({ color: new T.Color(2.2, 0.15, 0.08), transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false });
    this.dotMat = new T.SpriteMaterial({ map: dot, color: new T.Color(4, 0.3, 0.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    this.sparkMat = new T.SpriteMaterial({ map: dot, color: new T.Color(3, 2.4, 1.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    this.dustMat = new T.SpriteMaterial({ map: dot, color: 0x8a7a58, transparent: true, opacity: 0.5, depthWrite: false });
    this.beams = new Map();
    // the orbital cannon's designator is cyan
    this.beamMatCyan = new T.MeshBasicMaterial({ color: new T.Color(0.2, 1.8, 2.6), transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false });
    this.dotMatCyan = new T.SpriteMaterial({ map: dot, color: new T.Color(0.4, 3, 4), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    // a green laser (an upgrade: engine/tree.js), for whoever has one
    this.beamMatGreen = new T.MeshBasicMaterial({ color: new T.Color(0.25, 2.4, 0.35), transparent: true, opacity: 0.45, blending: T.AdditiveBlending, depthWrite: false });
    this.dotMatGreen = new T.SpriteMaterial({ map: dot, color: new T.Color(...LASERS.green.rgb), transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    // a faint laser (the Gunsmith's IR-style one): only you see it, a dim beam and a small dot
    this.beamMatFaint = new T.MeshBasicMaterial({ color: new T.Color(0.9, 0.12, 0.1), transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false });
    this.dotMatFaint = new T.SpriteMaterial({ map: dot, color: new T.Color(1.4, 0.2, 0.16), transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false });
    // the wet footprints only he can see
    if (this.role === 'verity' || (this.state && this.state.role === 'verity')) {
      const pg = new T.PlaneGeometry(0.13, 0.27);
      pg.rotateX(-Math.PI / 2);
      const pm = new T.MeshBasicMaterial({ map: this.lib.footprint(), color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
      this.printMesh = new T.InstancedMesh(pg, pm, PRINTS);
      this.printMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(PRINTS * 3), 3);
      this.printMesh.count = 0;
      this.printMesh.frustumCulled = false;
      this.scene.add(this.printMesh);
    }
    this.brain = makeBrain(T);
    this.brain.visible = false;
    this.scene.add(this.brain);
  }

  // ================================================================= state
  onState(s) {
    if (this.swapping) { this.swapNext = s; return; } // (building the next floor: the newest state goes in after)
    const first = !this.state;
    const up = !first && this.built && s.floor != null && s.floor !== this.state.floor; // (the elevator's gone up)
    this.state = s;
    if (first && this.gotState) this.gotState(s);
    if (first) this.role = s.role;
    if (!this.built) { if (this.engineReady) this.setupLevel(s); return; }
    if (up) { this.newFloor(s); return; }
    this.applyState(s, false);
  }

  applyState(s, full) {
    this.role = s.role;
    this.checkFun(); // (the room's Mode may have changed: fun.js)
    if ('myV' in s) this.myI = s.myV;
    this.final = s.finalOn;
    this.brains = s.brains || 0;
    this.roster = s.roster;
    this.flickers = s.flickers || [];
    this.blackout = s.blackout || null;
    this.lightsUp = s.lightsUp || null; // (the laptop: every light on: gearfx.js)
    this.found = s.found || null;
    if ('season' in s) this.season = s.season || null; // (winter: the round's own, kept to its end: season.js)
    if ('hats' in s) this.setHats(s.hats);
    if ('missions' in s) this.setMissions(s.missions); // (yours, as they stand: missionfx.js)
    this.staffInSay(s);
    this.setExit(s.exitOpen, full);
    this.applyLift(s);
    for (const [id, b] of Object.entries(s.breakers || {})) this.breakerState[id] = { ...(this.breakerState[id] || {}), p: b.p, done: b.done, task: b.task, broken: Boolean(b.broken) };
    this.applyVault(s);
    if (s.heist && this.cashApply) this.cashApply(s.heist); // (Cashout: cashoutfx.js)
    this.tcApply(s); // (The Turncoat: yours, if it's you, and the vote: turncoatfx.js)
    this.warApply(s); // (Warzone: the respawns left, and yours: warzonefx.js)
    this.repower();
    this.syncItems(s.items || []);
    this.syncBlocks(s.blocks || []);
    this.objApply(s); // (objects that aren't where the seed put them: objectsfx.js)
    this.syncGhosts(s.ghosts || []);
    if (this.parcelFx) this.parcelFx.sync(s.parcels || []);
    this.applyBroken(s.broken, true);
    if ('fake' in s) this.fakeT = s.fake;
    if (this.orbital) for (const st of s.strikes || []) this.orbital.add(st);
    for (const t of s.tnts || []) this.onTnt(t); // (dynamite already fizzing)
    for (const n of s.nades || []) this.onNade(n); // (grenades in the air or lying there, smoke hanging: nadefx.js)
    for (const c of s.smokes || []) this.onSmoke(c);
    if (s.cds) this.setCds(s.cds);
    this.comeback = s.comeback || null;
    this.tpSeq = s.tpSeq || 0;
    // (more of him mid-round: Infection's small ones, getting up)
    if (!full && (s.veritys || []).length > this.vs.length && !this.addingHim) { this.addingHim = true; this.moreOfHim(s).finally(() => { this.addingHim = false; }); }
    this.applyVeritys(s.veritys || (s.verity ? [s.verity] : []));
    if (s.decoys) this.syncDecoys(s.decoys);
    this.applyHiders(s.hiders || {}, true);
    if (s.up) this.ups = s.up; // (your upgrades, as the server has them: engine/tree.js)
    if (s.me) { const box = Boolean(this.mine && this.mine.gear && this.mine.gear.box); this.mine = { ...s.me }; if (s.me.gear && Boolean(s.me.gear.box) !== box) this.boxView(Boolean(s.me.gear.box)); }
    if (this.role === 'hider' && s.me) {
      const mine = s.hiders[this.ctx.me];
      if (full && mine) { this.p.pos = mine.p.slice(); this.p.yaw = mine.r[0]; }
      this.setStatus(s.me.status);
    } else if (this.role === 'verity') {
      const mine = (s.veritys || [])[this.myI] || s.verity;
      if (full && mine) { this.p.pos = [mine.x, 0, mine.z]; this.p.yaw = mine.yaw; this.bodyYaw = mine.yaw; }
      this.status = 'alive';
    } else this.status = 'spectating';
  }

  staffInSay(s) {
    const b = s.staffIn;
    if (!b || b.n === this.staffInN) return;
    this.staffInN = b.n; this.staffInBack = false;
    if (this.ctx.serverNow() - b.at > 30_000) return; // (a while ago: a page reloaded later)
    const say = (t) => (this.ft ? this.ft(t) : t);
    if (b.as === 'verity') this.message(say(this.state && this.state.phase === 'hide' ? "↩ You're in the round now, as one of him. Count with him: then go and find them." : "↩ You're in the round now, as one of him. You're up in the vents: pick one to drop out of."), 9000, 'good');
    else this.message(say("↩ You're in the round now, hiding: armed, and somewhere away from him. Don't waste it."), 5000, 'good');
  }

  setStatus(st) {
    if (st === this.status) return;
    const was = this.status;
    this.status = st === 'grabbed' ? 'alive' : st;
    if (st === 'grabbed' && !this.dying) this.dying = { kind: 'grab', t: 0 };
    if (st === 'alive' && this.dying && this.dying.kind === 'grab') this.dying = null;
    if (st === 'eaten' && was !== 'eaten') { this.status = 'eaten'; }
    if (st === 'nuked' && was !== 'nuked') { this.status = 'nuked'; this.dying = null; this.knock = null; this.nukeDead = { kind: this.voidedMe ? 'void' : 'nuked', at: this.time + (this.voidedMe ? 0.6 : 2.6) }; } // (voidedMe: the Closing Dark took you: eventfx.js) // (once you've seen it go off)
    if (st === 'escaped' && was !== 'escaped') { this.deadScreen('escaped'); this.flash = 1; }
    if (st !== 'alive' && st !== 'grabbed') { this.placing = false; this.releaseBreaker(); }
  }

  setCds(cds) {
    const now = this.ctx.serverNow();
    for (const [k, at] of Object.entries(cds)) {
      if (at > now && at !== this.cds[k]) this.cdTotal[k] = at - now;
    }
    this.cds = { ...cds };
  }

  /** Walls the orbital strikes took out (the server's list: catch up on any not taken out here yet). */
  applyBroken(b, rebuild = true) {
    if (!b || !this.map) return;
    const n = (b.h || []).length + (b.v || []).length + (b.p || []).length;
    if (n <= (this.brokenN || 0)) return;
    this.brokenN = n;
    M.breakWalls(this.map, b);
    if (rebuild && this.level) this.wallsChanged();
  }

  /** The level's walls changed: new wall meshes, light through the gaps, his map drawn again. */
  wallsChanged() {
    rebuildWalls(this.T, this.floorLib(), this.level, this.map);
    this.snowWalls(); // (the drifts, for the walls still standing: snowfx.js)
    this.mapBases = {};
    this.wallsDirty = false;
    this.wallsAt = this.time;
  }

  syncItems(list) {
    const keep = new Set(list.map((i) => i.id));
    for (const id of [...this.items.keys()]) if (!keep.has(id)) this.removeItem(id);
    for (const it of list) if (!this.items.has(it.id)) this.addItem(it);
  }

  addItem(it) {
    const g = makeItem(this.T, this.lib, it.kind === 'brain' && this.Ufig ? this.Ufig : this.U, it.kind, it); // (a brain, a star in Fun mode: its own colours)
    g.position.set(it.x, 0, it.z);
    g.rotation.y = it.rot || 0;
    g.userData = { kind: 'item', id: it.id, item: it.kind };
    this.itemGroup.add(g);
    this.items.set(it.id, { ...it, g });
    this.interactDirty = true;
  }

  removeItem(id) {
    const it = this.items.get(id);
    if (!it) return;
    this.itemGroup.remove(it.g);
    it.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.items.delete(id);
    this.interactDirty = true;
  }

  syncBlocks(list) {
    const keep = new Set(list.map((b) => M.cellId(this.map, b.c, b.r)));
    for (const id of [...this.blocks.keys()]) if (!keep.has(id)) this.removeBlock(id, false);
    for (const b of list) if (!this.blocks.has(M.cellId(this.map, b.c, b.r))) this.addBlock(b, false);
  }

  addBlock(b, animate) {
    const id = M.cellId(this.map, b.c, b.r);
    const blk = makeBlock(this.T, this.blockMats, id * 7 + 3);
    blk.root.position.set(M.center(b.c), 0, M.center(b.r));
    blk.root.userData = { kind: 'block', c: b.c, r: b.r, by: b.by };
    if (b.kit) { // (a Barricade Kit's: braced with steel straps: engine/gear.js)
      const T = this.T;
      this.braceMat ||= cellLit(new T.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.5, metalness: 0.75 }), this.U);
      this.braceGeo ||= [new T.BoxGeometry(2.24, 0.12, 0.04), new T.BoxGeometry(0.04, 0.12, 2.24)];
      for (const y of [0.55, 1.65]) for (const s of [-1, 1]) {
        const a = new T.Mesh(this.braceGeo[0], this.braceMat); a.position.set(0, y, s * 1.1); blk.root.add(a);
        const c = new T.Mesh(this.braceGeo[1], this.braceMat); c.position.set(s * 1.1, y, 0); blk.root.add(c);
      }
    }
    this.scene.add(blk.root);
    this.blocks.set(id, { ...b, blk, born: animate ? this.time : -9 });
    this.interactDirty = true;
    if (animate && this.audio) this.audio.blockDown([M.center(b.c), 1, M.center(b.r)]);
  }

  removeBlock(id, broken) {
    const b = this.blocks.get(id);
    if (!b) return;
    this.blocks.delete(id);
    this.interactDirty = true;
    if (!broken) { this.scene.remove(b.blk.root); b.blk.geo.dispose(); return; }
    // the boxes go everywhere
    const from = this.vr ? [this.vr.x, this.vr.z] : [M.center(b.c), M.center(b.r) + 3];
    for (const m of b.blk.boxes) {
      const wp = new this.T.Vector3(); m.getWorldPosition(wp);
      b.blk.root.remove(m);
      m.position.copy(wp);
      this.scene.add(m);
      const dx = wp.x - from[0]; const dz = wp.z - from[1]; const d = Math.hypot(dx, dz) || 1;
      this.debris.push({ m, v: [dx / d * (2 + Math.random() * 3) + (Math.random() - 0.5), 1.5 + Math.random() * 3, dz / d * (2 + Math.random() * 3) + (Math.random() - 0.5)], w: [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6], t: 0 });
    }
    this.scene.remove(b.blk.root);
    if (this.audio) this.audio.blockTorn([M.center(b.c), 1, M.center(b.r)]);
    this.shakeNear([M.center(b.c), 1, M.center(b.r)], 0.35, 10);
  }

  syncGhosts(list) {
    const keep = new Set(list.map((g) => g.id));
    for (const id of [...this.ghosts.keys()]) if (!keep.has(id)) this.ghosts.delete(id);
    for (const g of list) if (!this.ghosts.has(g.id)) this.ghosts.set(g.id, { ...g, cur: [g.x, g.z], yaw: g.yaw, fade: 0 });
  }

  setExit(open, snap) {
    if (open === this.exitOpen && !snap) return;
    const was = this.exitOpen;
    this.exitOpen = open;
    const ex = this.map && this.map.exit;
    const lift = Boolean(ex && ex.lift);
    if (this.level && this.level.exit) this.level.exit.setOpen(open);
    if (lift && open) {
      // (the elevator has power: its doors open; floor 2: they're open already, pried)
      if (!this.liftJammed && M.openLift(this.map)) { this.level.field.reopen(); this.mapBases = {}; }
      if (this.level.lift) this.level.lift.setPower(true);
    }
    if (open && !was && !snap && this.audio && ex) {
      const fixed = lift && this.map.lift && this.map.lift.mode === 'stuck'; // (floor 2: it works again)
      if (fixed) this.audio.liftFixed([ex.x, 2.4, ex.z], this.muffle([ex.x, 1.5, ex.z]));
      else if (lift) this.audio.liftDing([ex.x, 2.4, ex.z], this.muffle([ex.x, 1.5, ex.z]));
      else this.audio.exitOpens([ex.x, 1.5, ex.z]);
      this.message(fixed ? (this.role === 'verity' ? "Their elevator works again. They'll all be getting in it: be there." : `🛗 THE ELEVATOR WORKS AGAIN. Everyone in, and press its button (${this.keyHint('hider', 'use')} on the buttons by the doors).`)
        : lift ? (this.role === 'verity' ? 'The elevator has power. Stop them getting in it: anyone you eat before it leaves is one of you upstairs.' : '🛗 THE ELEVATOR HAS POWER. Get in, all of you: it goes up when everyone still alive is inside.')
          : this.role === 'verity' ? 'The exit is open. Stop them.' : 'THE EXIT IS OPEN. Follow the light.', 4000, 'good');
    }
  }

  /**
   * The hiders as the server has them. all: it's every one of them (a tick or a state): a stand-in that isn't in it
   * any more ('~' and a number: Falsity looking like one of them) is gone.
   */
  applyHiders(hs, all = false) {
    for (const [id, t] of Object.entries(hs)) {
      if (id === this.ctx.me && this.role === 'hider') { this.mySide = t.sd | 0; this.setStatus(t.s); continue; } // (sd: The Other Side, eventfx.js)
      if (id[0] === '~' && this.role === 'verity') continue; // (you see him as he is)
      let r = this.remotes.get(id);
      if (t.hid) { if (r) r.t = { ...r.t, s: t.s, hid: 1, gf: 0 }; continue; } // (hidden from you: in a parcel, or invisible: the server sends nothing of where)
      if (r && r.as !== (t.as || null)) { this.dropRemote(id); r = null; } // (looking like someone else now)
      if (!r) r = this.makeRemote(id, t);
      const was = r.t.s;
      r.t = t;
      r.fig.setElf(t.el);
      r.fig.setCrown(t.cr);
      r.fig.setShirt(t.fs);
      r.fig.setCap(t.mc);
      if (t.g && (r.fig.rifle.id !== t.g || (r.kc || '') !== (t.k || '') || Boolean(r.sk) !== Boolean(t.sk))) { r.kc = t.k || ''; r.sk = Boolean(t.sk); const kit = t.k ? kitFromCode(t.g, t.k) : null; r.lightK = kit && kit.laser === 'combo' ? 1.35 : 1; r.fig.setGun(t.g, kit, r.sk); } // (the parts on it: the Gunsmith's, cheap ones; sk: its holiday skin)
      if (was !== t.s && t.s === 'eaten') r.deadAt = this.time;
    }
    if (all) for (const id of [...this.remotes.keys()]) if (id[0] === '~' && !(id in hs)) this.dropRemote(id);
  }

  dropRemote(id) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.dropRemoteGear(r);
    this.scene.remove(r.fig.root); r.fig.dispose(); this.remotes.delete(id);
  }

  /** Someone to draw (as: a stand-in, drawn as whoever it looks like: their name, their colour). */
  makeRemote(id, t) {
    const pl = this.ctx.player(t.as || id) || { name: 'Player', color: '#777' };
    const fig = makeHider(this.T, this.Ufig || this.U, { name: pl.name, color: pl.color, gun: t.g || 'carbine', hat: this.hatOn(t.as || id), holiday: Boolean(t.sk), elf: Boolean(t.el), crown: Boolean(t.cr), shirt: Boolean(t.fs), cap: Boolean(t.mc) });
    this.scene.add(fig.root);
    const r = { id, fig, t, cur: t.p.slice(), yaw: t.r[0], pitch: t.r[1], stepAcc: 0, printAcc: 0, printSide: 1, xrayUntil: 0, speed: 0, as: t.as || null, sk: Boolean(t.sk) };
    this.remotes.set(id, r);
    return r;
  }

  /** A present opened (winter: season.js): yours gets a bell, a message and confetti where it was; anyone's, a little pop. */
  presentFx(p, at) {
    const mine = p.by === this.ctx.me;
    if (mine && this.audio) this.audio.present();
    if (mine) this.message(this.ft(`🎁 A present! +$${p.amount} (${p.n} this round)`), 2200, 'good');
    if (at && this.funConfetti) this.funConfetti([at[0], 0.5, at[1]], mine ? 30 : 12, 1.2);
  }

  /** Winter's hat (season.js): who has one on, as the round has it (the season it started with). A stand-in wears whoever it looks like's. */
  hatOn(id) { return this.season === 'winter' && Boolean(this.hats && this.hats.has(id)); }
  setHats(list) {
    this.hats = new Set(list || []);
    for (const r of this.remotes.values()) r.fig.setHat(this.hatOn(r.as || r.id));
    for (const H of this.vs || []) if (H && H.fig && H.figAs) H.fig.setHat(this.hatOn(H.figAs)); // (Falsity looking like one of them: typefx.js)
  }

  /** Every one of him, as the server has them (a tick, a state, or 'vt': the real thing while one's hidden). */
  applyVeritys(list) {
    for (const v of list || []) {
      const H = this.vs[v.i | 0];
      if (!v || !H) continue;
      if (v.hid && this.role === 'verity') continue; // (the Veritys' browsers get the real thing: 'vt')
      const prev = H.v;
      H.v = v;
      if (!H.vr && v.x != null) H.vr = { x: v.x, z: v.z, yaw: v.yaw, speed: 0 };
      if (v.type && v.type !== H.type) this.dressHim(H, v.type); // (typefx.js)
      if (!v.hid) this.wearHim(H, v.xa);
      const k = v.sz || (v.sm ? INFECT.scale : 1); const ky = v.ys || k; // (Infection's small ones: smaller, the same shape; Colossus: huge, stooping; Hunting Season: small)
      if (H.m.root.scale.x !== k || H.m.root.scale.y !== ky) H.m.root.scale.set(k, ky, k);
      if (prev && prev.st !== v.st) this.onVerityState(H, prev.st, v.st);
    }
  }

  /** How big one of him is drawn (× his height: Baby Verity, Hunting Season's, Infection's small ones; Colossus over 1). */
  hisSize(H) { return (H && H.m && H.m.root.scale.y) || 1; }
  /** × his voice's pitch: a small one of him is higher. */
  hisPitch(H) { const k = this.hisSize(H); return k < 1 ? 1 + (1 - k) * 0.8 : 1; }

  onVerityState(H, from, to) {
    if (to === 'noclip') this.glitch = Math.max(this.glitch, this.isMine(H) ? 1 : 0.2);
    if (from === 'noclip' || to === 'noclip') H.m.resetFeet();
  }

  // ================================================================ events
  onEvent(type, p) {
    if (!this.built || !p) return;
    if (this.swapping) { this.swapEvents.push([type, p]); return; } // (the next floor's being built: after that)
    if (this.onLiftEvent(type, p)) return; // (the elevator, the floors)
    if (this.onZombieFx(type, p)) return; // (Infection's zombies: zombiefx.js)
    if (this.onTurncoatFx(type, p)) return; // (The Turncoat: turncoatfx.js)
    if (this.onWarFx(type, p)) return; // (Warzone: warzonefx.js)
    if (this.onEventFx(type, p)) return; // (the round's Event: eventfx.js)
    if (this.onFormEvent(type, p)) return; // (his ball and his parcels: forms.js)
    if (this.onVaultEvent(type, p)) return; // (the nuke vault, the nuke, his swat: vaultfx.js)
    if (this.onTypeEvent(type, p)) return; // (the types: hearts, disguises, the Lord's walls and copies: typefx.js)
    if (this.onGearEvent(type, p)) return; // (the hiders' abilities: gearfx.js)
    if (this.onMissionEvent(type, p)) return; // (your missions: missionfx.js)
    if (this.onObjEvent(type, p)) return; // (objects: picked up, put down, thrown, broken: objectsfx.js)
    if (this.onLevelEvent(type, p)) return; // (the map's own: someone coughing in the gas: levelfx.js)
    const now = this.ctx.serverNow();
    const H = this.hOf(p.vi); // (which of him it's about)
    const mine = this.isMine(H);
    const R = H && H.vr;
    const who = H && H.v ? this.vLabel(H) : 'Verity'; // ("Verity", or with more than one of him, which)
    const me = this.ctx.me;
    const A = this.audio;
    switch (type) {
      case 'tick':
        this.applyVeritys(p.vs);
        this.applyHiders(p.h, true);
        if (p.dc) this.syncDecoys(p.dc);
        if ('fk' in p) this.fakeT = p.fk;
        if (p.pc && this.parcelFx) this.parcelFx.applySnap(p.pc);
        {
          const ids = new Set();
          for (const [id, x, z, yaw] of p.g || []) {
            ids.add(id);
            const g = this.ghosts.get(id);
            if (g) { g.x = x; g.z = z; g.yaw = yaw; } else this.ghosts.set(id, { id, x, z, yaw, cur: [x, z], fade: 0 });
          }
          for (const id of [...this.ghosts.keys()]) if (!ids.has(id)) this.ghosts.delete(id);
        }
        break;
      case 'hunt':
        if (A) A.huntStarts();
        this.message(this.role === 'verity' ? 'Ready or not. Go and find them.' : "Ready or not. He's coming.", 3000, 'bad');
        this.shake = 0.4;
        this.state.phase = 'hunt';
        break;
      case 'final':
        this.final = true;
        if (A) A.final();
        this.message(this.role === 'verity' ? 'The last minute. You can feel where they are.' : 'ONE MINUTE. The lights are dying, and he can feel where you are.', 4000, 'bad');
        break;
      case 'tp':
        this.p.pos = p.p.slice();
        this.tpSeq = p.s;
        this.p.vel = [0, 0];
        if (this.role === 'verity' && this.monster) this.monster.resetFeet();
        break;
      case 'mine': this.mine = { ...this.mine, ...p }; if (p.status) this.setStatus(p.status); break;
      case 'ammo':
        this.mine = { ...this.mine, ammo: p.ammo, reserve: p.reserve };
        // (a shotgun keeps loading a shell at a time)
        this.reloadUntil = p.reloading || 0;
        if (p.shell && p.reloading && A) A.reloadGun('shotgun');
        break;
      case 'fear': this.mine = { ...this.mine, fear: p.v }; break;
      case 'dry': if (p.flame) { if (A) A.flameDry(); } else if (A) A.dryFire(); break;
      case 'flame': case 'burning': case 'flameHearts': this.onFlameEvent(type, p); break; // (the flamethrower: flamefx.js)
      case 'accel': case 'accelLock': case 'accelBatt': this.onAccelEvent(type, p); break; // (the Accelerator: accelfx.js)
      case 'nope': this.message(p.present ? this.ft(this.fillKeys(p.text)) : this.fillKeys(p.text), p.present ? 2600 : 1800); if (A) A.beep(false); break;
      case 'hats': this.setHats(p.ids); break; // (winter's hat on or off: season.js)
      case 'reloading':
        if (p.id === me) this.reloadUntil = p.until;
        else { const r = this.remotes.get(p.id); if (r && A && this.camDist(r.cur) < 25) A.reloadGun(p.gun || 'carbine', [r.cur[0], 1.2, r.cur[2]]); }
        break;
      case 'armed':
        if (p.id !== me) { const r = this.remotes.get(p.id); if (r) { r.kc = ''; r.sk = false; r.fig.setGun(p.gun); } } // (its parts and skin come with their next snap)
        break;
      case 'orbital': if (this.orbital) this.orbital.add(p); break;
      case 'tnt': this.onTnt(p); break;
      case 'tntBoom': this.onTntBoom(p); break;
      case 'nade': this.onNade(p); break; // (grenades: nadefx.js)
      case 'nadeBoom': this.onNadeBoom(p); break;
      case 'smoke': this.onSmoke(p); break;
      case 'smokeGone': this.onSmokeGone(p); break;
      case 'rocket': this.onRocket(p); break; // (the rocket launcher: tntfx.js)
      case 'rocketBoom': this.onRocketBoom(p); break;
      case 'recoil': this.onRecoil(p); break;
      case 'melee': this.onMelee(p); break;
      case 'dazed': this.onDazed(p); break;
      case 'orbitalHit': {
        if (this.orbital) this.orbital.land(p);
        const w = p.walls || {};
        const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
        if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
        if (p.verity && this.role === 'verity') { this.red = 1; this.glitch = 1; }
        break;
      }
      case 'shot': this.onShot(p); break;
      case 'hit': {
        // (every part of him takes it, by where it lands: his head the most, his torso half, an arm or a leg a little, and
        // a limb hit slows him: engine/guns.js HIT. The marker says which, and what came off)
        const landed = p.dmg > 0 || p.part === 'limb' || (p.killed && p.killed.length > 0);
        const fl = p.gun === 'flamer' ? this.flameHitGate(p) : p.gun === 'accel' ? this.accelHitGate(p) : null; // (the flamethrower's and the Accelerator's ticks: a marker and a sound a few times a second, not ten: flamefx.js, accelfx.js)
        if (fl) { if (p.by === me && landed && fl.mark) { if (p.gun === 'accel') this.accelMark(); else this.flameMark(); if (A && fl.sound) A.marker(p.head); } } else if (p.by === me && landed) { this.hitMark(p.head ? 'head' : p.part, p.parts, p.dmg, p.killed, p.dis); if (A) A.marker(p.head); } else if (p.by === me && H && H.v && !['down', 'gone'].includes(H.v.st)) this.hitMark('none'); // (nothing came off him: he's only just back)
        if (H && H.v) { H.v.hp = p.hp; if (p.limbs) H.v.limbs = p.limbs; }
        if (H && this.role !== 'verity') this.focusI = H.i; // (the boss bar: the one you're shooting)
        if (this.role !== 'verity' || mine) this.bossAt = this.time;
        if (p.dmg > 0) {
          if (A && R && (!fl || fl.sound)) A.hit([R.x, 1.7, R.z], p.head);
          if (mine) { this.red = Math.max(this.red, fl ? (p.burn ? 0.15 : 0.3) : p.head ? 0.5 : 0.3); if (!p.burn) this.flinchUntil = now + 300; this.shake = Math.max(this.shake, fl ? 0.08 : 0.2); }
        }
        if (p.killed && p.killed.length) this.limbFx(p, H);
        break;
      }
      case 'holdStop':
        // the server let go of it for you (you walked off, he grabbed you, someone else finished it…)
        if (p.id === 'nuke') { this.arming = false; break; }
        if (p.id === 'vaultDoor') { this.opening = false; break; }
        if (p.id === 'pry') { this.prying = false; break; } // (floor 2: the jammed doors)
        if (p.id === 'fit') { this.fitting = false; this.fitP = 0; break; } // (and the panel)
        if (this.holding === p.id) this.holding = null;
        if (this.taskOpen && this.taskOpen.id === p.id) {
          if (p.why !== 'done') this.message(p.why === 'far' ? 'Get a bit closer to it.' : "It didn't take. Try again.", 1800);
          this.closeTask(false, 'server');
        } else if (p.why === 'far') this.message('Get a bit closer to it.', 1400);
        break;
      case 'limbBack':
        if (H && H.v) H.v.limbs = p.limbs;
        if (mine) this.message(`Your ${LIMB.names[p.i]} grew back.`, 1600, 'good');
        break;
      case 'weak':
        // (yours: under a third of your health only your ball and your kill work, till you heal back over it: guns.js WEAK)
        if (H && H.v) H.v.hp = p.hp;
        if (p.on) this.message('🩹 Too hurt! Under a third of your health only your ball and your kill work. Keep out of their sight to heal, or eat.', 4200, 'bad');
        else this.message('Healed past a third: all your abilities are back.', 2400, 'good');
        break;
      case 'down': {
        if (H && H.v) { H.v.until = p.until; H.v.back = p.back; H.v.hp = 0; }
        if (this.role !== 'verity' || mine) this.bossAt = this.time;
        const secs = Math.round((p.back - now) / 1000);
        if (A && R) A.collapse([R.x, 1.2, R.z]);
        if (R) this.shakeNear([R.x, 1, R.z], 0.6, 14);
        const orbital = p.how === 'orbital'; const burnt = p.how === 'flame'; const beamed = p.how === 'accel';
        const him = this.vs.length > 1 ? who : 'him';
        if (mine) { this.message(orbital ? 'ERASED FROM ORBIT. You\'ll be back.' : 'They put you down.', 2500, 'bad'); this.red = 0.6; } else if (this.role === 'verity') this.message(`They put ${who} down.`, 2200, 'bad');
        else if (orbital) this.message(`${p.by === me ? `You erased ${him} from orbit!` : `${this.nameOf(p.by)} erased ${him} from orbit!`} Back in ${secs} s.`, 3200, 'good');
        else if (beamed && p.by) this.message(`${p.by === me ? '⚡ You melted' : `⚡ ${this.nameOf(p.by)} melted`} ${him} down! Back in ${secs} s. Move.`, 3000, 'good');
        else if (burnt && p.by) this.message(`${p.by === me ? `🔥 You burned ${him} down!` : `🔥 ${this.nameOf(p.by)} burned ${him} down!`} Back in ${secs} s. Move.`, 3000, 'good');
        else this.message(`${p.by === me ? `You put ${him} down!` : `${who} is down!`} Back in ${secs} s. Move.`, 3000, 'good');
        break;
      }
      case 'gone':
        // he glitches out of the world where he lay
        if (H && H.v) H.v.back = p.back;
        if (A && R) A.noclip([R.x, 1, R.z]);
        if (this.role !== 'verity') this.message(this.vs.length > 1 ? `${who} is gone... for now.` : "He's gone... for now.", 2200);
        break;
      case 'comeback':
        this.comeback = p;
        if (p.pick != null && A) A.beep(true);
        break;
      case 'back':
        // somewhere a long way off, something tears back into the world
        if (mine) this.comeback = null;
        if (H && H.v) H.v.hp = H.v.max || HP;
        if (R) { R.x = p.x; R.z = p.z; }
        if (H) H.m.resetFeet();
        if (H && p.drop) this.ventDrop(H, p, mine); else if (H) H.backFx = { t: 0 }; // (out of a vent, falling: ventfx.js)
        if (A) { if (!p.drop) A.noclip([p.x, 1.4, p.z]); A.scream(true); }
        this.glitch = Math.max(this.glitch, mine ? 1 : 0.35);
        const firstIn = mine && this.state && this.state.staffIn && this.state.staffIn.as === 'verity' && this.ctx.serverNow() - this.state.staffIn.at < 20_000 && !this.staffInBack;
        if (firstIn) this.staffInBack = true;
        this.message(firstIn ? (this.ft ? this.ft("↩ You're in, as one of him. They don't know where you came down.") : "↩ You're in, as one of him. They don't know where you came down.") : mine ? "You're back. They don't know where." : this.role === 'verity' ? `${who} is back.` : this.vs.length > 1 ? `${who} is back. Somewhere.` : "He's back. Somewhere.", 2600, mine || this.role !== 'verity' ? 'bad' : '');
        break;
      case 'heal':
        if (H && H.v) H.v.hp = p.hp;
        break;
      case 'grab':
        if (p.id === me) {
          this.dying = { kind: 'grab', t: 0, vi: p.vi | 0 };
          this.ads = false;
          this.shake = 1;
          if (A) A.yell(null, true);
          this.glitch = 0.6;
          if (this.fun) this.funCaught(); // ("Caught you!": fun.js)
        } else {
          const r = this.remotes.get(p.id);
          if (r && A && this.camDist(r.cur) < 30) A.yell([r.cur[0], 1.2, r.cur[2]], true);
          if (this.role === 'hider' && r) this.message(`He's got ${this.nameOf(p.id)}! Shoot him off!`, 2200, 'bad');
        }
        if (mine) this.message(`You have ${this.nameOf(p.id)}.`, 1500);
        else if (this.role === 'verity') this.message(`${who} has ${this.nameOf(p.id)}.`, 1500);
        break;
      case 'eat': {
        // (Obesity doesn't chew: one swallow, and it's gone)
        const EH = this.hOf(p.vi | 0);
        const gulp = Boolean(EH && EH.type === 'obesity');
        if (EH) EH.eatFx = { at: this.ctx.serverNow(), until: p.until };
        if (p.id === me) this.dying = { kind: 'eat', t: 0, vi: p.vi | 0, gulp };
        else {
          const r = this.remotes.get(p.id);
          if (r) this.brainAnim = { at: [r.cur[0], 0.45, r.cur[2]], t: 0, vi: p.vi | 0, fast: gulp };
          if (A && r) { if (gulp) A.gulp([r.cur[0], 0.8, r.cur[2]]); else A.crunch([r.cur[0], 0.8, r.cur[2]], 7); }
        }
        break;
      }
      case 'eaten':
        if (p.id === me) {
          this.status = 'eaten';
          this.deadScreen(p.how === 'crushed' ? 'crushed' : p.how === 'zombie' ? 'zombie' : 'eaten'); // (Obesity landed on you; Infection: a zombie got you)
          if (p.how === 'zombie') { this.red = Math.max(this.red, 0.6); this.shake = Math.max(this.shake, 0.6); }
          if (p.how === 'crushed') { this.dying = null; this.black = 1; this.shake = 2; this.red = 1; }
          setTimeout(() => { this.dying = null; this.black = 0; }, 2600);
        }
        break;
      case 'freed':
        if (p.id === me) { this.dying = null; this.message('You broke free! RUN!', 2500, 'good'); this.red = 0; this.p.stamina = 1; } else if (mine) this.message(`${this.nameOf(p.by)} shot you off ${this.nameOf(p.id)}.`, 2200, 'bad');
        this.brainAnim = null;
        break;
      case 'escaped':
        if (p.id !== me && this.role === 'verity') this.message(`${this.nameOf(p.id)} got out.`, 2200, 'bad');
        break;
      case 'feed': this.addFeed(p); break;
      case 'item': if (!this.items.has(p.id)) this.addItem(p); break;
      case 'itemGone': {
        const was = this.items.get(p.id); const it0 = was ? [was.x, was.z] : null;
        this.removeItem(p.id);
        if (p.kind === 'brain') { this.brainGoneFx(p); break; }
        if (p.kind === 'present') { this.presentFx(p, it0); break; } // (winter: season.js)
        if (p.by === me && A && p.kind === 'part' && PARTS[p.part]) {
          // (floor 2: one of the elevator's parts)
          A.partClank(null, Boolean(PARTS[p.part].heavy));
          this.message(`${PARTS[p.part].icon} ${PARTS[p.part].name}! Take it back to the elevator and fit it (hold ${this.keyHint('hider', 'use')} on the panel at the back of the car).`, 3600, 'good');
        } else if (p.by === me && A) {
          A.pickup(p.kind);
          if (p.kind === 'battery') { this.p.battery = 1; this.message('Fresh battery. 🔦', 1500); } else if (p.kind === 'ammo') this.message(`+${p.amount} round${p.amount === 1 ? '' : 's'}`, 1200);
          else if (p.kind === 'cash') { this.cashHeld = (this.cashHeld || 0) + p.amount; this.message(`💵 +$${p.amount} (he heard that)`, 1600, 'good'); } else if (p.kind === 'gun') this.message(`${gunOf(p.gun).icon} The ${gunOf(p.gun).name}! Yours for the round.`, 2200, 'good');
          else if (p.kind === 'water') this.message(`Almond water. ${this.keyHint('hider', 'drink')} to drink it when it gets bad.`, 2000); else if (p.kind === 'blocks') this.message('+2 blocks', 1200);
          else if (p.kind === 'tnt') this.message(`🧨 TNT! ${this.touch ? 'The 🧨 button' : this.keyHint('hider', 'tnt')} throws it: it takes walls down and hurts him (and anyone too close).`, 3400, 'good');
        }
        break;
      }
      case 'drank':
        if (p.id === me && A) { A.drink(); this.message('Almond water. It tastes like... calm.', 2000, 'good'); this.p.stamina = 1; }
        break;
      case 'block':
        if (!this.blocks.has(M.cellId(this.map, p.c, p.r))) this.addBlock(p, true);
        break;
      case 'blockGone': {
        const id = M.cellId(this.map, p.c, p.r);
        this.removeBlock(id, p.how === 'broken' || p.how === 'blasted');
        if (p.how === 'reclaimed' && A) A.pickup('blocks');
        if (this.breakingCell === id) this.breakingCell = null;
        break;
      }
      case 'breaking':
        this.breakingCell = M.cellId(this.map, p.c, p.r);
        this.breakingUntil = p.until;
        this.breakingI = p.vi | 0;
        if (A) A.scratch([M.center(p.c), 1.2, M.center(p.r)]);
        break;
      case 'breaker': {
        const st = (this.breakerState[p.id] ||= {});
        st.p = p.p; st.working = Boolean(p.working); st.done = Boolean(p.done);
        if (p.done || p.broken) st.broken = Boolean(p.broken); // (smashed by him: off till it's fixed)
        if (p.vault) st.vault = true;
        if (p.broken) this.repower(); // (the lights round it die: see 'sabotage')
        if (p.done && p.vault) { this.vaultSwitchOn(p); if (this.holding === p.id) this.holding = null; } else if (p.done) {
          this.repower(); // (the lights round it come on)
          const b = this.map.breakers.find((x) => x.id === p.id);
          if (b) { this.surges.push({ x: b.x, z: b.z, t: this.time }); if (A) A.breaker([b.x, b.y, b.z]); }
          if (this.role !== 'verity') this.message(`${p.fixed ? '🔧 A smashed breaker is fixed' : '⚡ A breaker came on'} (${p.count}/${this.state.breakersNeed}).`, 2500, 'good');
          else if (p.fixed) this.message(`They fixed a breaker you smashed (${p.count}/${this.state.breakersNeed}).`, 2500, 'bad');
          if (this.holding === p.id) this.holding = null;
        }
        break;
      }
      case 'sabotage': {
        // he tears a breaker out of the wall: a bang, sparks, and the lights round it die
        const b = this.map.breakers.find((x) => x.id === p.id);
        if (b) {
          const at = [b.x, b.y || 1.35, b.z];
          this.addSparks(at, 26, this.sparkMat);
          if (A) { A.clang(at, this.muffle(at)); A.zap(at, this.muffle(at)); A.powerDown(at, false, this.muffle(at)); }
          this.shakeNear(at, 0.45, 12);
          this.zapCell = M.cellOf(b.z) * this.map.cols + M.cellOf(b.x); this.zapUntil = this.time + 0.6;
        }
        if (mine) this.message(`You smashed a breaker (${p.count}/${this.state.breakersNeed} on). They'll have to fix it.`, 2600, 'good');
        else if (this.role === 'verity') this.message(`${who} smashed a breaker (${p.count}/${this.state.breakersNeed} on).`, 2600, 'good');
        else this.message(`💥 ${this.vs.length > 1 ? who : 'He'} smashed a breaker! ${this.keyHint('hider', 'use', true)} on it to fix it (${p.count}/${this.state.breakersNeed} on).`, 3600, 'bad');
        break;
      }
      case 'exit': this.setExit(Boolean(p.open), false); break;
      case 'flicker':
        this.flickers.push(p);
        if (A) A.flicker([p.x, 2.6, p.z]);
        break;
      case 'flashOut':
        this.flashOutUntil = now + p.ms;
        this.message('Your flashlight cut out.', 1500, 'bad');
        break;
      case 'blackout':
        this.blackout = p;
        if (A) A.blackout();
        this.message(this.role === 'verity' ? 'Every light is out. 20 seconds.' : 'The lights went out.', 2500, 'bad');
        setTimeout(() => { if (!this.destroyed && this.audio) this.audio.lightsBack(); }, Math.max(0, p.until - now));
        break;
      case 'ghost':
        this.ghosts.set(p.id, { ...p, cur: [p.x, p.z], fade: 0 });
        if (mine && !p.haunt) this.message('Your ghost is out.', 1200);
        break;
      case 'ghostGone': {
        const g = this.ghosts.get(p.id);
        if (g) { this.ghostFade = { x: g.cur[0], z: g.cur[1], yaw: g.yaw, t: 0 }; if (A) A.ghostGone([g.cur[0], 1.5, g.cur[1]]); }
        this.ghosts.delete(p.id);
        if (p.by === me) this.message('It came apart.', 1200);
        break;
      }
      case 'ghostScream':
        this.ghosts.delete(p.id);
        if (A && p.victim !== me) A.ghostShriek([p.x, 1.5, p.z]);
        if (this.role === 'verity') this.message(`Your ghost found ${this.nameOf(p.victim)}.`, 1800, 'good');
        break;
      case 'reveal': {
        const r = this.remotes.get(p.id);
        if (r) r.xrayUntil = this.time + Math.max(0, (p.until - now) / 1000);
        break;
      }
      case 'sense':
        if (mine) { this.glitch = 0.5; this.tintAmt = 0.4; if (A) A.sensed(); }
        break;
      case 'sensed':
        if (A) A.sensed();
        this.tintAmt = 0.55; this.glitch = 0.35;
        this.warn('I see you. All of you.', 2500);
        if (this.voice && !window.bullisPractice) this.voice.say(this.fun ? 'Peekaboo! I see you!' : 'I see you.', { kind: 'muffled', mood: this.fun ? 'happy' : 'creepy', volume: 0.7 });
        break;
      case 'scared':
        this.terrorUntil = p.until;
        this.jumpScare(p.kind);
        break;
      case 'scaredNear':
        if (p.id !== me && A && this.camDist([p.x, 1.5, p.z]) < 18) A.yell([p.x, 1.5, p.z]);
        break;
      case 'scream':
        if (A) A.yell(p.id === me ? null : [p.x, p.y, p.z]);
        if (p.id === me) this.warn('You screamed. He heard that.', 2500);
        break;
      case 'linger':
        if (p.soon) this.warn("You've been still too long. He can feel you here. Move.", 4000);
        if (p.felt) { this.warn('He felt you. MOVE.', 3000); this.glitch = 0.3; }
        break;
      case 'taunt': this.hearTaunt(p); break;
      case 'lunge':
        if (mine) this.lungeUntil = p.until;
        if (A && R) { const k = this.hisSize(H); A.lunge([R.x, 1.6 * k, R.z], this.hisPitch(H), k < 1 ? 0.6 : 1); if (H.v && H.v.type === 'cruelty') A.snarl([R.x, 1.6, R.z]); } // (a small one of him: higher, quieter)
        break;
      case 'noclip':
        if (A) A.noclip([p.from[0], 1.5, p.from[1]]);
        if (H) H.noclipFx = { from: p.from, to: p.to, t: 0 };
        if (mine) this.glitch = 1;
        break;
      case 'swipe': if (A) A.swipe([p.x, 1.5, p.z]); break;
      case 'alert': this.showAlert(p); break;
      case 'cds': this.setCds(p.cds); break;
      case 'abilityFail': this.message(this.fillKeys(p.why), Math.max(1600, p.why.length * 30)); if (A) A.beep(false); break;
      case 'teamPing':
        this.pings.push({ ...p, t: this.time, text: p.by === me ? 'You' : this.nameOf(p.by) });
        if (this.pings.length > 12) this.pings.shift();
        if (A) A.ping([p.x, p.y, p.z]);
        break;
      case 'broughtIn': {
        if (p.id === me) {
          if (this.role === 'hider' && p.as === 'hider') { this.status = 'alive'; this.dying = null; this.black = 0; this.red = 0; this.knock = null; this.nukeDead = null; this.el.dead.classList.remove('open'); this.flash = 0.4; if (A) A.revived(null); }
        } else this.message(this.ft ? this.ft(`↩ ${this.nameOf(p.id)} is in the round now${p.as === 'verity' ? ', as one of him' : ''}.`) : `↩ ${this.nameOf(p.id)} is in the round now.`, 2600, p.as === 'verity' ? (this.role === 'verity' ? 'good' : 'bad') : (this.role === 'verity' ? 'bad' : 'good'));
        break;
      }
      case 'revived': {
        const r = this.remotes.get(p.id);
        const at = p.id === me ? null : r ? [r.cur[0], 1, r.cur[2]] : null;
        if (A) A.revived(at);
        if (p.id === me) {
          this.status = 'alive'; this.dying = null; this.black = 0; this.red = 0;
          this.el.dead.classList.remove('open');
          this.flash = 0.4;
          this.message(p.by ? `${this.nameOf(p.by)} brought you back. Don't waste it.` : "You're back. Don't waste it.", 3200, 'good');
        } else if (p.by === me) {
          this.reviving = null; this.reviveP = 0;
          this.message(`You brought ${this.nameOf(p.id)} back!`, 2600, 'good');
        } else if (p.by && this.role === 'hider') this.message(`${this.nameOf(p.by)} brought ${this.nameOf(p.id)} back!`, 2400, 'good');
        else if (p.by && this.role === 'verity') this.message(`${this.nameOf(p.id)} is back on their feet. Find them.`, 2400, 'bad');
        break;
      }
      case 'brainDrop': {
        if (A) A.squelch([p.x, 0.4, p.z]);
        const names = p.owners.filter((id) => id !== me).map((id) => this.nameOf(id));
        // (after the "put down" message has had its moment)
        setTimeout(() => {
          if (this.destroyed) return;
          if (p.owners.includes(me)) this.message("He dropped your brain! If someone carries it back to your body, you're back in.", 5000, 'good');
          else if (mine) this.message('Your brains spilled out. Walk over one to take it back before they use it.', 3600, 'bad');
          else if (this.role === 'verity') this.message(`${who}'s brains spilled out. Walk over one to take it back before they use it.`, 3600, 'bad');
          else if (this.role === 'hider' && this.status === 'alive') this.message(`🧠 He dropped ${names.join(' and ')}'s brain${names.length > 1 ? 's' : ''}! Take it back to their body.`, 3600, 'good');
        }, 1600);
        break;
      }
      case 'revive':
        if (p.by === me) { if (p.working) this.reviveP = p.p; else { this.reviving = null; this.reviveP = 0; } } else if (p.id === me && p.working && p.p === 0) this.message(`${this.nameOf(p.by)} is bringing you back…`, 3000, 'good');
        break;
      case 'left': this.dropRemote(p.id); break;
      case 'over': this.over = true; break;
      default:
    }
  }

  onShot(p) {
    const me = this.ctx.me;
    const mine = p.by === me;
    if (mine && !this.drawFor) return; // drawn when you fired (a helper's frame draws it now, from your gun)
    const r = mine ? null : this.remotes.get(p.by);
    const from = r ? this.worldOf(r.fig.rifle.muzzle) : mine && this.gunView ? this.worldOf(this.gunView.rifle.muzzle) : p.from;
    const tos = p.tos || [p.to];
    const hits = p.hits || [p.hit];
    tos.forEach((to, i) => {
      this.addTracer(from, to, false, p.gun);
      const dir = [to[0] - p.from[0], to[1] - p.from[1], to[2] - p.from[2]];
      const l = Math.hypot(...dir) || 1;
      this.addImpact(to, dir.map((x) => x / l), hits[i]);
      if (p.sk && p.gun === 'carbine') this.festiveSparkle(to, dir.map((x) => x / l)); // (a Candy Cane carbine: skinfx.js)
    });
    this.muzzleFlash(from, mine, p.gun, p.fl || 1);
    if (r) { r.fig.shot(); if (p.gun === 'minigun') r.spinUntil = this.time + 0.4; }
    if (mine && this.gunView) this.gunView.motion.shot();
    if (this.audio) { if (p.sil || p.sp) this.audio.silencedShot(from, this.muffle(from), p.gun || 'carbine'); else this.audio.gunshot(from, this.muffle(from), p.gun || 'carbine'); } // (a silencer: a cough, and only for them)
  }

  hearTaunt(p) {
    const d = this.role === 'verity' ? 0 : this.camDist([p.x, 1.6, p.z]);
    if (d > 34 && !p.loud) return;
    const vol = this.role === 'verity' ? 0.55 : clamp(1.15 - d / 30, 0.2, 1);
    const shout = p.text === p.text.toUpperCase();
    // (each of them sounds like itself: Lovity sweet, even saying that; Cruelty always furious; the Lord slow and low)
    const mood = this.fun ? (shout ? 'excited' : 'happy') : { lovity: shout ? 'excited' : 'happy', cruelty: 'furious', falsity: shout ? 'angry' : 'suspicious', lord: shout ? 'furious' : 'sad' }[p.type] || (shout ? 'furious' : 'creepy');
    const text = this.fun ? this.funTaunt(p) : p.text; // (Fun mode: his friendly lines, fun.js)
    const sm = this.hisSize(this.hOf(p.vi)); // (a small one of him (Baby Verity, Hunting Season's): higher and quieter)
    if (!window.bullisPractice) this.voice.say(text, { kind: shout || (p.type === 'cruelty' && !this.fun) ? 'shout' : 'talk', mood, volume: vol * (sm < 1 ? 0.75 : 1), pitch: this.hisPitch(this.hOf(p.vi)) });
    if (d < 30 || p.loud) this.showSub(this.vs.length > 1 || (p.type && p.type !== 'verity') ? this.vLabel(this.hOf(p.vi)) : 'Verity', text, 'him', 4200);
    if (this.audio && shout) this.audio.bellow([p.x, 1.6 * sm, p.z], this.role === 'verity' ? 0 : this.muffle([p.x, 1.6, p.z]), 0.6, this.hisPitch(this.hOf(p.vi)), sm < 1 ? 0.6 : 1);
  }

  // ================================================================== loop
  loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const raw = now - (this.last || now); // (ms since the last frame: how fast frames really come, for Auto quality)
    const dt = Math.min(0.05, raw / 1000);
    this.last = now;
    if (window.bullisPractice && this.built) { // (🧗 parkour practice covers the screen: nothing drawn under it, and the round's sound off: its
      // beds and anything it plays meanwhile go through this master, which update() turns back up when practice closes)
      const A = this.audio;
      if (A && A.ctx && A.master && !this.pkHush) { this.pkHush = true; A.master.gain.setTargetAtTime(0, A.ctx.currentTime, 0.08); if (this.voice) this.voice.stop(); }
      return;
    }
    this.pkHush = false;
    this.time += dt;
    if (!this.built) return;
    const pk = this.drawFor ? this.drawForPose() : null; // (a helper's frame: the helped player's newest camera: helpfx.js)
    if (this.interactDirty) this.rebuildInteract();
    if (this.drawFor) { if (this.role === 'hider') this.drawForGun(dt); } // (their keys aren't here: just the gun in their hands)
    else if (this.role === 'hider') this.hiderUpdate(dt);
    else if (this.role === 'verity') this.seekerUpdate(dt);
    this.updateRemotes(dt);
    this.updateMonster(dt);
    if (this.drawFor) this.drawForCamera(dt, pk); else this.updateCamera(dt);
    this.updateGhosts(dt);
    this.updateEventFx(dt);
    this.updateLevelFx(dt);
    this.updateTnt(dt);
    this.updateNades(dt);
    this.objFrame(dt); // (objects: their chunks, the ones in the air, pieces, yours, the ghost: objectsfx.js)
    this.updateTask(dt);
    this.updateGearFx(dt); // (the hiders' abilities: gearfx.js)
    this.updateVault(dt);
    this.updateVents(dt); // (the grates swinging; out of the vents: ventfx.js)
    this.updateTypeFx(dt);
    if (this.level && this.level.cables) this.level.cables.update(this.time); // (the pulses along the cables to the breakers)
    if (this.wallsDirty && this.time - (this.wallsAt || -9) > 0.25) this.wallsChanged(); // (strikes and blasts in a burst: one rebuild)
    if (this.parcelFx) this.parcelFx.update(dt);
    this.updateWorld(dt);
    this.updateLights(dt);
    this.updateFlashlights(dt);
    this.updateLasers(dt);
    this.updateFootprints(dt);
    this.updateFx(dt);
    this.flameFrame(dt); // (the flamethrowers' streams, him burning: flamefx.js)
    this.accelFrame(dt); // (the Accelerators' wind-ups and beams: accelfx.js)
    this.updateLift(dt);
    this.updateParts(dt); // (floor 2: the tags, what you're carrying: liftfx.js)
    if (this.orbital) this.orbital.update(dt, this.ctx.serverNow());
    if (this.nukeFx) this.nukeFx.update(dt); // (after the flash light's had its say this frame: the blast takes it over)
    this.updateScare(dt);
    this.updateFun(dt); // (Fun mode's confetti: fun.js)
    this.snowFrame(dt); // (winter's flakes: snowfx.js)
    if (!this.drawFor) { // (a helper's frame: no sound, no HUD, nothing sent)
      this.updateAudio(dt);
      this.duckMusic();
      this.updateHud(dt);
      this.zombieHud(); // (Infection: your banner as a zombie: zombiefx.js)
      this.tcHud(); // (The Turncoat: the role card, the ability bar, the vote: turncoatfx.js)
      this.warHud(); // (Warzone: the scoreboard, your respawn, the rules card: warzonefx.js)
      if (this.touchUi) this.touchUi.update();
      this.network(dt);
    }
    this.adaptExposure(dt);
    if (!this.drawFor && !this.streamed()) { this.watchFps(raw); this.countFrames(raw); } // (streamed: these frames aren't this computer drawing)
    const myFear = this.role === 'hider' ? ((this.mine && this.mine.fear) || 0) / 100 : 0;
    this.cullFigures();
    const post = {
      time: this.time, exposure: this.exposure, gamma: this.prefs.gamma,
      fear: this.dying ? 0.65 : Math.max(myFear * 0.75, this.nearFear || 0),
      flash: this.flash, red: this.red, black: this.black,
      hunter: this.role === 'verity' || (this.watching === 'verity') ? 1 : 0,
      glitch: Math.min(1, this.glitch),
      // (an orbital strike tints everything cyan for a moment; the nuke, a fiery orange while it burns)
      tintAmt: Math.max(this.tintAmt, this.orbitTint || 0, this.nukeTint || 0),
      tint: (this.nukeTint || 0) > Math.max(this.tintAmt, this.orbitTint || 0) ? [1.25, 0.62, 0.26] : (this.orbitTint || 0) > this.tintAmt ? [0.55, 0.95, 1.1] : [1, 0.86, 0.25],
    };
    this.zombiePost(post); // (Infection: you're a zombie: everything green: zombiefx.js)
    this.gearPost(post); // (night vision, a flashbang's white, invisible's shimmer: gearfx.js)
    const look = this.fun ? this.funPost(post) : post; // (Fun mode: no fear, red or glitch, fades to pastel)
    if (this.stream) this.sendView(look); // (helped: this frame's camera to the helper: helpfx.js)
    // (streamed, or a light start not loaded yet: nothing's drawn here. A helper's frame: at the frame rate it was given)
    if (this.drawFor ? !this.drawForDue(now) : this.streamed() || (this.light && !this.rushed)) return; // (rushed in: drawn, stand-ins and all)
    this.cullFigures();
    this.post.render(this.scene, this.camera, this.drawFor && pk && pk.o ? pk.o : look);
    for (const root of this.culled) root.visible = true; // (back for everything else that looks at them: see cullFigures)
    if (this.drawFor) { this.drawMarker(pk ? pk.q : 0); this.drawFor.frame(); } // (the packet's number along the bottom, then it's sent)
  }

  /**
   * Draw each of him once now, right in front of you and in your flashlight's shadow, both ways (monster.js detail):
   * the shader for his shadow compiles the first time he's in it, and a body goes to the graphics card the first
   * time it's drawn. Now that he's only drawn when you can see him (cullFigures), that would be a hitch the moment he
   * comes into view.
   */
  warmFigures() {
    const cam = this.camera; const f = this.flashLight;
    const rigs = this.vs.map((H) => H.m);
    cam.updateMatrixWorld();
    const fwd = cam.getWorldDirection(new this.T.Vector3()).setY(0).normalize();
    const was = rigs.map((m) => [m.root.visible, m.root.position.clone()]);
    const fl = [f.intensity, f.position.clone(), f.target.position.clone()];
    f.position.copy(cam.position); f.target.position.copy(cam.position).addScaledVector(fwd, 10); f.intensity = 1;
    rigs.forEach((m, i) => { m.root.visible = true; m.root.position.copy(cam.position).addScaledVector(fwd, 3 + i).setY(0); });
    for (const lo of [true, false]) { for (const m of rigs) m.detail(lo); this.renderer.render(this.scene, cam); }
    rigs.forEach((m, i) => { m.root.visible = was[i][0]; m.root.position.copy(was[i][1]); m.far = false; });
    f.intensity = fl[0]; f.position.copy(fl[1]); f.target.position.copy(fl[2]);
  }

  /**
   * Just before a frame's drawn: leave out the bodies you can't see. One of him is about 250k triangles (his
   * sculpted head), drawn again for your flashlight's shadow, and three.js would draw every one of him, his ghosts,
   * copies and decoys, and everyone else, straight through the walls (his parts move every frame, so they can't be
   * culled one by one). So: off the screen, or a few metres off with no straight line from you to any of him (his
   * middle, head, hands and feet; for a person, their middle and either shoulder), and it isn't drawn this frame
   * (back straight after: loop). Further off, he's drawn lighter (monster.js detail).
   */
  cullFigures() {
    const T = this.T; const cam = this.camera;
    const out = this.culled;
    out.length = 0;
    cam.updateMatrixWorld();
    const fr = this.cullFr || (this.cullFr = new T.Frustum());
    fr.setFromProjectionMatrix((this.cullMx || (this.cullMx = new T.Matrix4())).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const sph = this.cullSph || (this.cullSph = new T.Sphere());
    const v = this.cullV || (this.cullV = new T.Vector3());
    const cx = cam.position.x; const cz = cam.position.z;
    const from = [cx, cz]; const to = [0, 0];
    const sees = (x, z) => { to[0] = x; to[1] = z; return M.los(this.map, from, to, null); };
    const keep = new Set();
    if (this.scare && this.scare.m) keep.add(this.scare.m);
    for (const H of this.vs) if (this.isMine(H) || (this.watching === 'verity' && H.i === this.focusI)) keep.add(H.m);
    const rig = (m) => {
      if (!m || !m.root.visible) return;
      const R = m.root.position;
      const d = Math.hypot(R.x - cx, R.z - cz);
      m.far = this.lightRigs || d > (m.far ? 5 : 6.5); // (any closer, and it's the sculpted one: it's the same shape, and it can't be told apart)
      m.detail(m.far);
      m.culled = false;
      if (keep.has(m)) return;
      sph.center.set(R.x, 1.1, R.z); sph.radius = 3.6;
      let seen = fr.intersectsSphere(sph);
      if (seen && d > 4) {
        seen = sees(R.x, R.z);
        for (let i = 0; !seen && i < m.limbParts.length; i++) { v.copy(m.limbParts[i].end.position).applyMatrix4(m.root.matrixWorld); seen = sees(v.x, v.z); }
        if (!seen) { m.headPivot.getWorldPosition(v); seen = sees(v.x, v.z); }
      }
      if (!seen) { m.root.visible = false; m.culled = true; out.push(m.root); }
    };
    for (const H of this.vs) rig(H.m);
    for (const m of this.ghostModels || [this.ghost]) rig(m);
    if (this.fakeM) rig(this.fakeM);
    for (const m of this.decoyRigs || []) rig(m);
    // the people (not the ones he's seeing through the walls)
    const xray = this.role === 'verity';
    for (const r of this.remotes.values()) {
      const root = r.fig.root;
      if (!root.visible || (xray && r.xrayUntil > this.time)) continue;
      const dx = r.cur[0] - cx; const dz = r.cur[2] - cz; const d = Math.hypot(dx, dz);
      if (d < 3) continue;
      sph.center.set(r.cur[0], 0.9, r.cur[2]); sph.radius = 1.3;
      let seen = fr.intersectsSphere(sph);
      if (seen) { const sx = (-dz / d) * 0.45; const sz = (dx / d) * 0.45; seen = sees(r.cur[0], r.cur[2]) || sees(r.cur[0] + sx, r.cur[2] + sz) || sees(r.cur[0] - sx, r.cur[2] - sz); }
      if (!seen) { root.visible = false; out.push(root); }
    }
  }

  rebuildInteract() {
    this.interactDirty = false;
    this.interact3 = [...this.items.values()].map((it) => it.g)
      .concat([...this.level.breakers.values()].map((b) => b.root))
      .concat(this.level.vault ? [this.level.vault.button, ...this.level.vault.door] : [])
      .concat([...this.blocks.values()].map((b) => b.blk.root))
      .concat(this.parcelFx ? this.parcelFx.targets() : [])
      .concat(this.level.lift && this.level.lift.targets ? this.level.lift.targets() : []); // (floor 2: the jammed doors, the panel, the button)
  }

  worldOf(obj) {
    const v = this.tmpW || (this.tmpW = new this.T.Vector3());
    obj.getWorldPosition(v);
    return [v.x, v.y, v.z];
  }

  camDist(pos) {
    const c = this.camera.position;
    return Math.hypot(pos[0] - c.x, (pos.length > 2 ? pos[1] : 1.5) - c.y, pos[pos.length - 1] - c.z);
  }

  /** How muffled a sound from pos is (a wall in the way). */
  muffle(pos) {
    const c = this.camera.position;
    return M.los(this.map, [c.x, c.z], [pos[0], pos[2]], null) ? 0 : 0.7;
  }

  shakeNear(pos, amt, range) {
    const d = this.camDist(pos);
    if (d < range) this.shake = Math.max(this.shake, amt * (1 - d / range));
  }

  // ================================================================ camera
  updateCamera(dt) {
    const cam = this.camera;
    let view;
    this.watching = null;
    if (this.dying && this.role === 'hider') view = this.dyingView(dt);
    else if (this.role === 'hider' && (this.status === 'alive' || this.status === 'zombie' || (this.status === 'nuked' && this.nukeDead))) view = this.hiderCamera(dt); // (zombie: Infection's, zombiefx.js)
    else if (this.role === 'verity') view = this.seekerCamera(dt);
    else view = this.spectateView(dt);
    if (this.gunView && this.role === 'hider' && (this.status !== 'alive' || this.dying)) this.gunView.root.visible = false;
    this.shake = Math.max(0, this.shake - dt * 1.3);
    const sh = this.fun ? 0 : this.shake * 0.06; // (Fun mode: no shaking)
    cam.position.set(view.eye[0] + (Math.random() - 0.5) * sh, view.eye[1] + (Math.random() - 0.5) * sh + (this.camDip || 0) * (this.fun ? 0.25 : 1), view.eye[2] + (Math.random() - 0.5) * sh); // (camDip: the elevator dropping as it breaks: liftfx.js)
    cam.rotation.set(view.pitch + (Math.random() - 0.5) * sh * 0.5, view.yaw, (view.roll || 0) + (Math.random() - 0.5) * sh * 0.3);
    if (Math.abs(cam.fov - view.fov) > 0.05) { cam.fov += (view.fov - cam.fov) * Math.min(1, dt * 9); cam.updateProjectionMatrix(); }
    this.viewEye = view.eye; this.viewYaw = view.yaw; this.viewPitch = view.pitch;
    if (this.audio) this.audio.setListener([cam.position.x, cam.position.y, cam.position.z], lookDir(view.yaw, view.pitch));
  }

  /** Pinned, then eaten: you can't look away from him. */
  dyingView(dt) {
    if (this.fun) return this.funDyingView(dt); // (a hug: fun.js)
    const D = this.dying;
    D.t += dt;
    const p = this.p;
    const head = this.hOf(D.vi).m.headWorld(this.tmpHead2 || (this.tmpHead2 = new this.T.Vector3())); // (whichever of him has you)
    const low = D.kind === 'eat' ? 0.75 : 1.05;
    p.eye += (low - p.eye) * Math.min(1, dt * 4);
    const eye = [p.pos[0], p.eye, p.pos[2]];
    const dx = head.x - eye[0]; const dy = head.y - eye[1]; const dz = head.z - eye[2];
    if (Math.hypot(dx, dy, dz) > 0.35) {
      // (once his face is right on yours, stop chasing it)
      const yaw = Math.atan2(-dx, -dz); const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      p.yaw = lerpAngle(p.yaw, yaw, Math.min(1, dt * 8));
      p.pitch += (pitch - p.pitch) * Math.min(1, dt * 8);
    }
    this.shake = Math.max(this.shake, D.kind === 'eat' ? (D.crunched ? 1 : 0.5) : 0.3);
    this.scareLight.intensity = (D.kind === 'eat' ? 5 : 3) * (0.8 + Math.random() * 0.2);
    if (D.kind === 'eat') {
      const when = D.gulp ? 0.26 : 0.55; // (Obesity: one swallow, sooner)
      if (D.t > when && !D.crunched) { D.crunched = true; if (this.audio) { if (D.gulp) this.audio.gulp(null); else this.audio.crunch(null, 8); this.audio.jumpscare(this.state.jumpscares === 'mild'); } this.glitch = 1; this.red = 0.9; }
      if (!D.crunched) this.red = Math.max(this.red, 0.12);
      this.black = D.gulp ? clamp((D.t - 0.28) * 6, 0, 1) : clamp((D.t - 0.8) * 3, 0, 1);
    } else this.red = Math.max(this.red, 0.1 + Math.max(0, Math.sin(this.time * 7)) * 0.12);
    return { eye, yaw: p.yaw, pitch: p.pitch, fov: this.prefs.fov - (D.kind === 'eat' ? 14 : 4), roll: Math.sin(this.time * 3) * 0.06 };
  }

  /** Watching: through a hider's eyes, or behind one of him. Click to switch. */
  spectateView(dt) {
    const list = [...this.remotes.entries()].filter(([id, r]) => id[0] !== '~' && (r.t.s === 'alive' || r.t.s === 'grabbed')).map(([id]) => id);
    // (not one of him in a parcel, or looking like one of them: nobody gets to know which)
    for (const H of this.vs) if (H.v && H.vr && H.v.st !== 'box' && !H.v.hid && !['gone', 'nuked'].includes(H.v.st)) list.push(`~v${H.i}`);
    const p = this.p;
    if (!list.length) return { eye: [p.pos[0], M.EYE, p.pos[2]], yaw: p.yaw, pitch: p.pitch, fov: this.prefs.fov };
    const id = list[((this.spec % list.length) + list.length) % list.length];
    const WH = id.startsWith('~v') ? this.vs[Number(id.slice(2))] : null;
    this.watching = WH ? 'verity' : id;
    if (WH) this.focusI = WH.i;
    this.setText(this.el.spec, `Watching ${WH ? this.vLabel(WH) : this.nameOf(id)}${this.touch ? ' · tap to switch' : ' · click to switch'}`);
    if (WH) {
      const R = WH.vr;
      const f = lookDir(R.yaw);
      const pivot = [R.x - f[0] * 0.6, 2.55, R.z - f[2] * 0.6];
      const dir = lookDir(R.yaw, -0.18);
      let dist = 2.8;
      const t = M.raycast(this.map, pivot[0], pivot[2], -dir[0], -dir[2], dist + 0.35, null);
      dist = Math.min(dist, Math.max(0.2, t - 0.3));
      return { eye: [pivot[0] - dir[0] * dist, clamp(pivot[1] - dir[1] * dist, 0.5, this.ceil - 0.12), pivot[2] - dir[2] * dist], yaw: R.yaw, pitch: -0.18, fov: this.prefs.fov };
    }
    const r = this.remotes.get(id);
    return { eye: [r.cur[0], r.cur[1] + ((r.t.f & 2) ? M.CROUCH_EYE : M.EYE) * this.tinyK(), r.cur[2]], yaw: r.yaw, pitch: r.pitch, fov: this.prefs.fov * ((r.t.f & 32) ? 0.5 : 1) };
  }

  // =============================================================== people
  updateRemotes(dt) {
    const k = 1 - Math.exp(-14 * dt);
    const cam = this.camera.position;
    const verity = this.role === 'verity';
    for (const [id, r] of this.remotes) {
      const t = r.t;
      const shown = t.s === 'alive' || t.s === 'grabbed' || t.s === 'eaten' || (t.s === 'zombie' && !t.hid); // (zombie: Infection's; hid: away)
      this.zombieLook(r, t); // (green, or themselves: zombiefx.js)
      r.fig.root.visible = shown && !(this.watching === id);
      const px = r.cur[0]; const pz = r.cur[2];
      const by = t.s === 'grabbed' ? (this.vs.find((H) => H.v && H.v.victim === id) || this.him()) : null; // (which of him has them)
      const G = by && by.vr;
      if (G) {
        // pinned under him: on their back, his face over theirs
        for (let i = 0; i < 3; i++) r.cur[i] += (t.p[i] - r.cur[i]) * k;
      } else {
        for (let i = 0; i < 3; i++) r.cur[i] += (t.p[i] - r.cur[i]) * k;
        if (Math.hypot(t.p[0] - r.cur[0], t.p[2] - r.cur[2]) > 4) r.cur = t.p.slice();
      }
      r.yaw = lerpAngle(r.yaw, t.r[0], k);
      r.pitch += (t.r[1] - r.pitch) * k;
      const sp = Math.hypot(r.cur[0] - px, r.cur[2] - pz) / Math.max(dt, 1e-3);
      r.speed += (sp - r.speed) * Math.min(1, dt * 10);
      r.fig.root.position.set(r.cur[0], r.cur[1], r.cur[2]);
      if (this.eventId === 'shrunk') r.fig.root.scale.setScalar(this.tinyK()); // (Shrunk: everyone's tiny)
      r.fig.root.rotation.y = G ? Math.atan2(-(G.x - r.cur[0]), -(G.z - r.cur[2])) : r.yaw;
      r.fig.pose(t.s === 'eaten' || (t.s === 'zombie' && t.zd) ? (this.fun ? 'sit' : 'dead') : t.s === 'grabbed' ? 'grabbed' : 'stand'); // (a zombie knocked down: on the floor too) // (Fun mode: the tagged sit out)
      r.fig.motion.spinning(this.time < (r.spinUntil || 0));
      // carrying someone's brain back (under their arm)
      const carry = t.s === 'alive' && t.b;
      if (carry && !r.brainMesh) {
        r.brainMesh = makeBrain(this.T);
        cellLit(r.brainMesh.material, this.Ufig || this.U); // (Fun mode: a gold star, not washed)
        r.brainMesh.scale.setScalar(1.2);
        r.brainMesh.position.set(-0.26, 1.12, -0.08);
        r.fig.root.add(r.brainMesh);
      }
      if (r.brainMesh) r.brainMesh.visible = Boolean(carry);
      // (floor 2: one of the elevator's parts, in their arms)
      const pt = (t.s === 'alive' && t.pt) || null;
      if (pt !== (r.partId || null)) {
        if (r.partMesh) { r.fig.root.remove(r.partMesh); r.partMesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); r.partMesh = null; }
        r.partId = pt;
        if (pt) { r.partMesh = makePart(this.T, this.U, pt, { tag: false }); r.partMesh.scale.setScalar(0.85); r.partMesh.position.set(-0.3, 0.86, -0.22); r.partMesh.rotation.y = 0.5; r.fig.root.add(r.partMesh); }
      }
      this.objOnRemote(r, t); // (an object in their arms: objectsfx.js)
      if (r.fig.rifle) r.fig.rifle.tint = (LASERS[t.lc] && LASERS[t.lc].rgb) || null; // (their laser's colour: engine/tree.js)
      if (t.s === 'alive' || (t.s === 'zombie' && !t.zd)) r.fig.animate(dt, r.speed, r.pitch, t.f || 0);
      if (!shown) continue;
      const d = Math.hypot(r.cur[0] - cam.x, r.cur[2] - cam.z);
      // their names (for the other hiders, close, in sight)
      const tagOn = !verity && t.s === 'alive' && d < 9 && M.los(this.map, [cam.x, cam.z], [r.cur[0], r.cur[2]], null);
      r.fig.tint(tagOn ? 0.85 : 0);
      // what he sees when they're revealed
      const xr = verity && r.xrayUntil > this.time && t.s === 'alive' && !this.snowNow(); // (not through a snowball in his face: gearfx.js)
      this.remoteGear(r, t, xr); // (their ability: goggles, a shield, a laptop, a shimmer, a parcel: gearfx.js)
      r.fig.setXray(xr);
      if (xr) r.fig.xrayPulse((0.45 + Math.sin(this.time * 8) * 0.2) * this.xrayFade(d));
      // footsteps
      r.stepAcc += sp * dt;
      if ((t.s === 'alive' || t.s === 'zombie') && r.stepAcc > ((t.f & 4) ? 0.95 : (t.f & 2) ? 0.55 : 0.72)) {
        r.stepAcc = 0;
        const pos = [r.cur[0], 0.05, r.cur[2]];
        if (d < 22 && this.audio) this.audio.step(pos, (t.f & 2) ? 0.12 : (t.f & 4) ? 0.95 : 0.45, this.dampAt(r.cur[0], r.cur[2]), this.muffle(pos), this.floorAt(r.cur[0], r.cur[2]));
      }
      // wet prints he can follow
      if (verity && t.s === 'alive' && !(t.f & 2)) {
        r.printAcc += sp * dt;
        if (r.printAcc > 0.72) {
          r.printAcc = 0;
          r.printSide = -r.printSide;
          const run = (t.f & 4) !== 0;
          const dx = r.cur[0] - px; const dz = r.cur[2] - pz;
          const yaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(-dx, -dz) : r.yaw;
          const sx = Math.cos(yaw) * 0.11 * r.printSide; const sz = -Math.sin(yaw) * 0.11 * r.printSide;
          this.prints.push({ x: r.cur[0] + sx, z: r.cur[2] + sz, yaw, t: this.time, life: run ? 10 : 5, k: run ? 1 : 0.45 + this.dampAt(r.cur[0], r.cur[2]) * 0.4 });
          if (this.prints.length > PRINTS) this.prints.shift();
        }
      }
    }
  }

  /** Limbs shot out (p.killed): a crack and sparks where they were, and what that means for whoever's looking. */
  limbFx(p, H = this.him()) {
    const me = this.ctx.me; const A = this.audio;
    const m = H && H.m;
    const names = p.killed.map((i) => LIMB.names[i]);
    const what = names.join(' and ');
    const at = this.tmpLimb || (this.tmpLimb = new this.T.Vector3());
    for (const i of p.killed) {
      if (!m || !m.root.visible) break;
      m.limbWorld(i, at);
      this.addSparks([at.x, at.y, at.z], 16, this.sparkMat);
      if (A) A.crack([at.x, at.y, at.z], this.role === 'verity' ? 0 : this.muffle([at.x, at.y, at.z]));
    }
    const secs = Math.round(LIMB.regrow / 1000);
    if (this.isMine(H)) {
      this.red = Math.max(this.red, 0.6); this.glitch = Math.max(this.glitch, 0.5); this.shake = Math.max(this.shake, 0.4);
      this.message(`Your ${what} ${names.length > 1 ? 'are' : 'is'} dead: you're slower till ${names.length > 1 ? 'they grow' : 'it grows'} back (${secs} s).`, 2600, 'bad');
    } else if (p.by === me) this.message(`🦴 You took out ${this.vs.length > 1 ? `${this.vLabel(H)}'s` : 'his'} ${what}! ${this.vs.length > 1 ? 'Slower' : "He's slower"} for ${secs} s.`, 2200, 'good');
  }

  /** A brain off the floor: someone's picked it up, or he's got it back. */
  brainGoneFx(p) {
    const me = this.ctx.me;
    const name = this.nameOf(p.owner);
    if (p.by === me) {
      if (this.audio) this.audio.squelch(null);
      this.message(`You've got ${name}'s brain. Take it back to their body, and hold ${this.keyHint('hider', 'use')} there.`, 4000, 'good');
    } else if (p.by === 'verity') {
      if (p.owner === me) this.message("He's got your brain again.", 3000, 'bad');
      else if (this.role === 'verity') this.message(`You took ${name}'s brain back.`, 2200, 'good');
      else if (this.role === 'hider' && this.status === 'alive') this.message(`He took ${name}'s brain back.`, 2400, 'bad');
    } else if (p.by && p.owner === me) this.message(`${this.nameOf(p.by)} has your brain!`, 3000, 'good');
  }

  /** What can stand between the middle of him and the rest of him, besides the maze: blocks, and the exit door while it's shut. */
  clipRects() {
    const out = [];
    for (const b of this.blocks.values()) out.push(M.blockRect(b.c, b.r));
    if (!this.exitOpen && this.map.exit && this.map.exit.door) out.push(this.map.exit.door);
    return out;
  }

  /**
   * Every one of him: where he is, which pose, where he's looking, his hands and feet hitting the floor. And which of
   * him is in focus (hiding or watching): the one you last hit, for a while; otherwise the nearest that's about.
   */
  updateMonster(dt) {
    this.nearFear = 0;
    const cam = this.camera.position;
    let near = null; let nd = Infinity;
    for (const H of this.vs) {
      this.updateHim(H, dt);
      const v = H.v;
      if (!v || !H.vr || v.hid || ['gone', 'nuked'].includes(v.st)) continue;
      const d = Math.hypot(H.vr.x - cam.x, H.vr.z - cam.z);
      if (d < nd) { nd = d; near = H; }
    }
    if (near && this.time - (this.bossAt || -99) > 6) this.focusI = near.i;
    this.placeHisLights();
  }

  placeHisLights() {
    const cam = this.camera.position;
    const lit = this.vs.filter((H) => H.light && H.light.intensity > 0 && this.glowShown(H));
    if (lit.length > GLOW.lights) lit.sort((a, b) => a.light.position.distanceToSquared(cam) - b.light.position.distanceToSquared(cam));
    const list = lit.slice(0, GLOW.lights).map((H) => ({ cx: H.vr.x, cz: H.vr.z, pos: H.light.position, color: H.light.color, intensity: H.light.intensity * (H.glowFade ?? 1) }));
    placeGlow(this.U, this.map, list, this.clipRects(), (x, z) => this.glowLows(x, z));
  }

  glowShown(H) {
    const v = H.v;
    if (!v || !H.vr || v.hid || v.dis || v.x == null || v.st === 'box' || v.st === 'gone') return false;
    return !this.sides || this.isMine(H) || (v.sd | 0) === this.sideShown;
  }

  glowLows(x, z) {
    const out = [];
    const R = GLOW.range;
    const add = (rc, h) => { if (rc[2] > x - R && rc[0] < x + R && rc[3] > z - R && rc[1] < z + R) out.push([rc[0], rc[1], rc[2], rc[3], h]); };
    for (const o of this.objs ? this.objs.values() : []) if (o.st === 'rest') add(o.rc, this.objSeal.has(o.id) ? this.ceil : kindOf(this.map, o.k).size[1]);
    if (this.parcelFx) for (const P of this.parcelFx.live.values()) add([P.x - 0.31, P.z - 0.31, P.x + 0.31, P.z + 0.31], 0.56);
    return out;
  }

  /** One of him (H: his record). */
  updateHim(H, dt) {
    const sv = H.v; const R = H.vr; const m = H.m; const L = H.light;
    if (!sv || !R || !m) return;
    if (this.scare && this.scare.kind !== 'ghost' && this.scare.m === m) return; // the jump scare has him
    const T = this.T;
    const mine = this.isMine(H);
    // nuked: burning away in the flash, then nothing
    if (sv.st === 'nuked') {
      const age = this.time - this.nukeGoneAt;
      if (H.ball) H.ball.root.visible = false;
      if (H.fig) H.fig.root.visible = false;
      m.root.visible = !this.fun && age < 1.1 && Math.random() < 0.55; // (Fun mode: he's gone in the confetti)
      L.position.set(R.x, 1.3 * this.hisSize(H), R.z); L.color.setHex(this.fun ? 0xff9ad8 : 0xffa040);
      L.intensity = age < 1.4 ? 9 * (1 - age / 1.4) : 0;
      if (m.root.visible) { m.setMode('down'); m.update(dt, { speed: 0, ceiling: this.ceil, gapeAdd: 0.8 }); }
      return;
    }
    // hiding in a parcel: there's nothing of him to draw (his parcel's drawn with the rest of them: parcels.js); looking
    // like one of them (Falsity): they see one of them (a stand-in: applyHiders), and the rest of him see that too
    if (sv.st === 'box' || sv.hid || sv.x == null) {
      m.root.visible = false;
      if (H.ball) H.ball.root.visible = false;
      if (H.fig) H.fig.root.visible = false;
      L.intensity = 0;
      if (mine) { R.x = this.p.pos[0]; R.z = this.p.pos[2]; R.speed = 0; }
      return;
    }
    const px = R.x; const pz = R.z;
    if (mine) {
      R.x = this.p.pos[0]; R.z = this.p.pos[2]; R.yaw = this.bodyYaw;
    } else {
      const k = 1 - Math.exp(-10 * dt);
      if (Math.hypot(sv.x - R.x, sv.z - R.z) > 4) { R.x = sv.x; R.z = sv.z; m.resetFeet(); } else { R.x += (sv.x - R.x) * k; R.z += (sv.z - R.z) * k; }
      R.yaw = lerpAngle(R.yaw, sv.yaw, Math.min(1, dt * 7));
    }
    const speed = Math.hypot(R.x - px, R.z - pz) / Math.max(dt, 1e-3);
    R.speed += (speed - R.speed) * Math.min(1, dt * 8);
    if (sv.dis) { this.updateDisguise(H, dt, mine); return; } // (the Veritys see Falsity as who he looks like: typefx.js)
    if (H.fig) H.fig.root.visible = false;
    // walking through a wall: he flickers between the two sides
    let visible = true;
    if (sv.st === 'noclip' && H.noclipFx) {
      H.noclipFx.t += dt;
      visible = this.fun || Math.random() < 0.5;
      if (!mine && H.noclipFx.t > 0.3) { R.x = H.noclipFx.to[0]; R.z = H.noclipFx.to[1]; }
    }
    if (sv.st === 'gone') visible = false;
    if (H.backFx && H.backFx.t < 0.8) { H.backFx.t += dt; visible = visible && (this.fun || Math.random() < 0.3 + H.backFx.t); }
    if (sv.st === 'down' && sv.until && this.ctx.serverNow() > sv.until - 700) visible = visible && (this.fun || Math.random() < 0.5); // about to glitch away
    // his ball, or his true form (mid-change: flickering from one to the other)
    const show = this.formShow(sv, this.ctx.serverNow());
    const ballNow = show.form === 'ball';
    if (ballNow && visible) this.updateBall(H, dt, show); else if (H.ball) H.ball.root.visible = false;
    if (ballNow && sv.st !== 'shift') { m.root.visible = false; if (sv.st === 'down') L.intensity = Math.random() < 0.3 ? 1.5 : 0.1; return; }
    m.root.visible = visible && !ballNow;
    let mode = 'crawl';
    let lunge = null;
    if (sv.st === 'down') mode = 'down';
    let gape = 0;
    let onYou = false;
    if ((sv.st === 'grab' || sv.st === 'eat') && sv.victim === this.ctx.me && this.dying) {
      // it's you: his face comes at yours (stopping just short while he pins you; all the way when he eats)
      mode = 'lunge';
      onYou = true;
      const cam = this.camera.position;
      const dx = R.x - cam.x; const dz = R.z - cam.z; const d = Math.hypot(dx, dz) || 1;
      const stop = this.fun ? (sv.st === 'grab' ? 1.7 : 1.45) : sv.st === 'grab' ? 1.0 : Math.max(0.42, 1.0 - this.dying.t * (this.dying.gulp ? 2.4 : 1.1)); // (any closer and his face is behind the lens; Fun mode: a hug, his arms round you)
      lunge = new T.Vector3(cam.x + (dx / d) * stop, cam.y + 0.05, cam.z + (dz / d) * stop);
      gape = sv.st === 'eat' ? (this.dying.gulp ? (this.dying.t < 0.24 ? 1.15 : -0.1) : 0.95) : 0.35 + Math.sin(this.time * 3) * 0.1; // (Obesity: wide, then shut)
    } else if (sv.st === 'eat') mode = 'eat';
    else if (sv.st === 'grab' && sv.victim) {
      mode = 'lunge';
      const r = this.remotes.get(sv.victim);
      if (r) lunge = new T.Vector3(r.cur[0], 0.5, r.cur[2]);
    } else if (sv.st === 'break' && this.breakingCell != null && (this.breakingI | 0) === H.i) {
      mode = 'lunge';
      const c = this.breakingCell % this.map.cols; const r = Math.floor(this.breakingCell / this.map.cols);
      lunge = new T.Vector3(M.center(c), 1.3, M.center(r));
    } else if (mine && this.swipeT > 0) {
      this.swipeT -= dt;
      mode = 'lunge';
      const f = lookDir(this.viewYaw, this.viewPitch);
      lunge = new T.Vector3(R.x + f[0] * 2.6, 1.0, R.z + f[2] * 2.6);
    }
    m.setMode(mode);
    // Obesity: a crouch, up, and down (typefx.js); and his swallow, through the meal
    const [jy, air] = sv.st === 'jump' ? this.jumpHeight(this.jumpU(sv)) : [0, 0];
    let swallow = null;
    if (sv.st === 'eat' && H.type === 'obesity') { const E = H.eatFx; const now = this.ctx.serverNow(); swallow = E && E.until > E.at ? (now - E.at) / (E.until - E.at) : 1 - ((sv.until || now) - now) / 575; }
    const [dy, dropAir] = this.dropHeight(H, R, dt, mine); // (falling out of a vent: ventfx.js)
    H.glowFade = 1 - clamp(dy / (this.ceil - 0.2), 0, 1);
    m.root.position.set(R.x, jy + dy, R.z);
    m.root.rotation.y = R.yaw;
    // whatever of him pokes through a wall isn't there (all of him, while it's you he's got)
    setClip(m.clip, this.map, R.x, R.z, this.clipRects(), onYou);
    // where he looks: whoever's closest (or where he's aiming, if you're him); pinning someone, at them, whoever's
    // watching (so his head's where the server has it: engine/guns.js bodyParts)
    let look = null;
    const pinned = sv.st === 'grab' && sv.victim ? (sv.victim === this.ctx.me ? null : this.remotes.get(sv.victim)) : null;
    if (pinned) look = new T.Vector3(pinned.cur[0], 0.5, pinned.cur[2]);
    else if (mine) { const f = lookDir(this.viewYaw ?? this.p.yaw, this.viewPitch ?? 0); look = new T.Vector3(R.x + f[0] * 8, 1.6 + f[1] * 8, R.z + f[2] * 8); } else {
      let best = 13;
      const cam = this.camera.position;
      if (this.role === 'hider' && this.status === 'alive') { const d = Math.hypot(cam.x - R.x, cam.z - R.z); if (d < best) { best = d; look = new T.Vector3(cam.x, cam.y, cam.z); } }
      for (const r of this.remotes.values()) {
        if (r.t.s !== 'alive') continue;
        const d = Math.hypot(r.cur[0] - R.x, r.cur[2] - R.z);
        if (d < best) { best = d; look = new T.Vector3(r.cur[0], r.cur[1] + 1.5, r.cur[2]); }
      }
    }
    const near = this.camDist([R.x, 1.5, R.z]);
    H.wave = (H.wave || 0) + ((this.fun && mode === 'crawl' && R.speed < 0.4 && look && !mine ? 1 : 0) - (H.wave || 0)) * Math.min(1, dt * 3); // (Fun mode: standing about near someone, he waves)
    H.skip = (H.skip || 0) + dt;
    if ((near < 34 && !m.culled) || mine || H.skip > 0.12) { // (far off, or out of sight last frame: a few times a second)
      const tNow = this.ctx.serverNow();
      const swats = this.swatFx.filter((sw) => (sw.vi | 0) === H.i);
      m.update(H.skip, {
        speed: (mode === 'crawl' ? R.speed : 0) / (sv.sz || 1), look, burst: Boolean(sv.lunge), ceiling: this.ceil / (sv.ys || sv.sz || 1), lunge, // (scaled: his rig's own units)
        limp: sv.limbs ? sv.limbs.map((u) => u > tNow) : null, // (limbs they've shot out: hanging limp)
        swats: swats.length ? swats.map((sw) => ({ i: sw.i, at: new T.Vector3(sw.at[0], sw.at[1], sw.at[2]), u: sw.t / sw.dur })) : null,
        gapeAdd: gape || (sv.st === 'grab' ? 0.35 : sv.rage ? 0.15 : 0),
        thick: this.funThick(m), air: Math.max(air, dropAir), swallow, calm: this.fun, wave: H.wave,
        onStep: (pos, hand) => {
          if (!this.audio || near > 26 || (this.eventId === 'dontblink' && !mine)) return; // (Don't Blink: he makes no sound)
          const at = [pos.x, pos.y, pos.z];
          this.audio.thump(at, hand, mine ? 0 : this.muffle([pos.x, 0.5, pos.z]), (sv.lunge ? 1.3 : 0.85) * (mine ? 0.5 : 1) * (H.type === 'lord' ? 1.4 : H.type === 'obesity' ? 1.6 : 1) * (sv.sz > 1 ? 2 : sv.sz < 1 ? 0.45 : 1), this.hisPitch(H)); // (Colossus: thunderous; a small one (Hunting Season's, Baby Verity): light, pattering higher)
          if (M.wadeHim(this.map, pos.x, pos.z) < 1) this.audio.step(at, 1, 1, mine ? 0 : this.muffle([pos.x, 0.5, pos.z]), 'concrete'); // (wading the Poolrooms' water: a splash with every step)
        },
      });
      H.skip = 0;
    }
    if (this.fun) this.funRig(m, dt, sv.st); // (his friendly face: fun.js)
    // down: shorting out (blue sparks and crackles); up again: an angry red glow for a moment; and his type's own glow
    if (sv.st === 'down' && this.fun) {
      L.position.set(R.x, 0.9 * this.hisSize(H), R.z); L.color.setHex(0xffc6f0); L.intensity = 0.6; // (Fun mode: a soft glow while he has a rest)
      H.crackleT = (H.crackleT || 0) - dt;
      if (H.crackleT <= 0) { H.crackleT = 1.2 + Math.random(); if (near < 25 && this.audio) this.audio.crackle([R.x, 0.6, R.z]); }
    } else if (sv.st === 'down') {
      const f = lookDir(R.yaw); const hk = this.hisSize(H); // (× his size)
      L.position.set(R.x + f[0] * 0.4 * hk, 0.7 * hk, R.z + f[2] * 0.4 * hk);
      L.color.setHex(0x9fd8ff);
      L.intensity = Math.random() < 0.3 ? 2 + Math.random() * 4 : 0.2;
      H.crackleT = (H.crackleT || 0) - dt;
      if (H.crackleT <= 0) { H.crackleT = 0.12 + Math.random() * 0.4; if (near < 25 && this.audio) this.audio.crackle([R.x, 0.6, R.z]); }
    } else if (sv.rage) {
      const head = m.headWorld(this.tmpHead3 || (this.tmpHead3 = new T.Vector3()));
      L.position.copy(head).y -= 0.3;
      L.color.setHex(this.fun ? 0xff8ad0 : 0xff3018);
      L.intensity = 1.2 + Math.sin(this.time * 12) * 0.6;
    } else this.typeGlow(H, L); // (typefx.js)
    // how close he is (for your fear: the nearest of him counts)
    const close = this.role === 'hider' && this.status === 'alive' && !['held'].includes(sv.st);
    if (close) this.nearFear = Math.max(this.nearFear, clamp(1 - (near - 2) / 14, 0, 1) * 0.6 * (H.type === 'cruelty' ? 1.25 : 1));
  }

  /** His ghost (one at a time on screen), and the one fading away after it's shot. */
  updateGhosts(dt) {
    const models = this.ghostModels || (this.ghost ? [this.ghost] : []);
    if (!models.length) return;
    this.ghostMat.uniforms.uTime.value = this.time;
    if (this.scare && this.scare.kind === 'ghost') return;
    const cam = this.camera.position;
    const k = 1 - Math.exp(-8 * dt);
    const list = [...this.ghosts.values()];
    for (const cur of list) {
      const px = cur.cur[0]; const pz = cur.cur[1];
      cur.cur[0] += (cur.x - cur.cur[0]) * k; cur.cur[1] += (cur.z - cur.cur[1]) * k;
      cur.sp = Math.hypot(cur.cur[0] - px, cur.cur[1] - pz) / Math.max(dt, 1e-3);
    }
    // (as many bodies as there are: the nearest ghosts get them)
    list.sort((a, b) => Math.hypot(a.cur[0] - cam.x, a.cur[1] - cam.z) - Math.hypot(b.cur[0] - cam.x, b.cur[1] - cam.z));
    const extra = this.clipRects();
    models.forEach((g, i) => {
      const cur = list[i];
      if (cur) {
        g.root.visible = true;
        g.setMode('crawl');
        g.root.position.set(cur.cur[0], 0, cur.cur[1]);
        setClip(g.clip, this.map, cur.cur[0], cur.cur[1], extra);
        g.root.rotation.y = lerpAngle(g.root.rotation.y, cur.yaw, Math.min(1, dt * 8));
        g.update(dt, { speed: cur.sp, look: new this.T.Vector3(cam.x, cam.y, cam.z), ceiling: this.ceil, calm: this.fun, thick: this.fun ? this.funThick(g) : 1 });
        if (this.fun) this.funRig(g, dt);
      } else if (i === list.length && this.ghostFade && this.ghostFade.t < 0.8) {
        this.ghostFade.t += dt;
        g.root.visible = true;
        g.root.position.set(this.ghostFade.x, this.ghostFade.t * 0.5, this.ghostFade.z);
        setClip(g.clip, this.map, this.ghostFade.x, this.ghostFade.z, extra);
        g.update(dt, { speed: 0, ceiling: this.ceil, gapeAdd: 0.6, calm: this.fun, thick: this.fun ? this.funThick(g) : 1 });
      } else g.root.visible = false;
    });
    this.ghostMat.uniforms.uAlpha.value = list.length ? 0.75 + (this.fun ? 0.05 : Math.sin(this.time * 17) * 0.15) : this.ghostFade ? Math.max(0, 1 - this.ghostFade.t / 0.8) * 1.6 : 0;
    this.ghostNow = list[0] ? [list[0].cur[0], 1.5, list[0].cur[1]] : null;
  }

  /** Breakers (sparking, the ones he's smashed), the exit, boxes landing and flying apart, the brain. */
  updateWorld(dt) {
    for (const [id, br] of this.level.breakers) {
      const st = this.breakerState[id] || {};
      br.set(st.p || 0, Boolean(st.working), Boolean(st.done), this.time, Boolean(st.broken));
      if (st.broken && this.time >= (st.sparkAt || 0)) {
        st.sparkAt = this.time + 0.35 + Math.random() * 1.4;
        const b = this.map.breakers.find((x) => x.id === id);
        const at = b && [b.x, (b.y || 1.35) + 0.15, b.z];
        if (at && this.camDist(at) < 22) { this.addSparks(at, 4 + Math.floor(Math.random() * 6), this.sparkMat); if (this.audio && Math.random() < 0.6) this.audio.zap(at, this.muffle(at)); }
      }
    }
    if (this.level.exit && this.level.exit !== this.level.lift) this.level.exit.update(dt, this.time); // (the elevator: updateLift)
    const now = this.ctx.serverNow();
    for (const [id, b] of this.blocks) {
      const age = this.time - b.born;
      const root = b.blk.root;
      if (age < 0.3) { const e = age / 0.3; root.position.y = (1 - e * e) * 0.5; root.scale.setScalar(1.08 - e * 0.08); } else { root.position.y = 0; root.scale.setScalar(1); }
      if (this.breakingCell === id && now < (this.breakingUntil || 0) + 300) {
        root.position.x = M.center(b.c) + (Math.random() - 0.5) * 0.08;
        root.position.z = M.center(b.r) + (Math.random() - 0.5) * 0.08;
      }
    }
    for (const d of this.debris) {
      d.t += dt;
      d.v[1] -= 9.8 * dt;
      d.m.position.x += d.v[0] * dt; d.m.position.y += d.v[1] * dt; d.m.position.z += d.v[2] * dt;
      if (d.m.position.y < 0.45) { d.m.position.y = 0.45; d.v[1] = Math.abs(d.v[1]) * 0.25; d.v[0] *= 0.6; d.v[2] *= 0.6; d.w = d.w.map((w) => w * 0.6); }
      if (d.m.position.y > this.ceil - 0.5) { d.m.position.y = this.ceil - 0.5; d.v[1] = -Math.abs(d.v[1]) * 0.3; }
      d.m.rotation.x += d.w[0] * dt; d.m.rotation.y += d.w[1] * dt; d.m.rotation.z += d.w[2] * dt;
      if (d.t > 2.6) d.m.scale.setScalar(Math.max(0.01, 1 - (d.t - 2.6) / 0.6));
      if (d.t > 3.2) { this.scene.remove(d.m); d.dead = true; }
    }
    this.debris = this.debris.filter((d) => !d.dead);
    // the brain: up out of them, and into him
    const B = this.brainAnim;
    if (B) {
      B.t += dt;
      const head = this.hOf(B.vi).m.headWorld(this.tmpHead4 || (this.tmpHead4 = new this.T.Vector3()));
      const rise = clamp(B.t / (B.fast ? 0.12 : 0.6), 0, 1); const go = B.fast ? clamp((B.t - 0.12) / 0.25, 0, 1) : clamp((B.t - 0.8) / 0.9, 0, 1); // (Obesity: straight down, whole)
      const sx = B.at[0]; const sy = B.at[1] + rise * 0.55; const sz = B.at[2];
      this.brain.position.set(sx + (head.x - sx) * go, sy + (head.y - 0.12 - sy) * go, sz + (head.z - sz) * go);
      this.brain.rotation.y += dt * 2;
      this.brain.scale.setScalar(1 - go * 0.6);
      this.brain.visible = B.t < (B.fast ? 0.38 : 1.75);
      if (B.t > 2.2) this.brainAnim = null;
    } else this.brain.visible = false;
  }

  // ================================================================ light
  /** The lights the breakers that are on keep going (the same on the server: M.powered). */
  repower() {
    if (!this.map) return;
    this.power = M.powered(this.map, Object.entries(this.breakerState).filter(([, b]) => b.done).map(([id]) => id), this.eventId === 'warzone'); // (Warzone: whole parts of the level: the same as the server)
    // (and its cable glows: world.js makeCables)
    if (this.level && this.level.cables) for (const [id, b] of Object.entries(this.breakerState)) this.level.cables.set(id, Boolean(b.done));
  }

  /** Every panel's brightness this frame: flickering ones, dead ones, his aura, his flickers, blackouts, surges. */
  updateLights(dt) {
    const map = this.map; const field = this.level.field; const L = field.level;
    const t = this.time; const now = this.ctx.serverNow();
    // (the lights round each of him stutter: not round Falsity looking like one of them)
    const auras = this.vs.filter((H) => H.v && H.vr && !H.v.hid && !H.v.dis && ['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump'].includes(H.v.st)).map((H) => H.vr);
    const bl = this.blackout;
    this.flickers = this.flickers.filter((f) => now < f.until + 1500);
    this.surges = this.surges.filter((s) => t - s.t < 1);
    // (Level 1's Flickering and Level 3's surges: the same for everyone, from the seed and the clock)
    const lf = levelFlicker(map, now);
    const fls = lf && now >= lf.at ? this.flickers.concat([lf]) : this.flickers;
    const zap = this.zapCell != null && t < this.zapUntil ? this.zapCell : -1;
    const up = this.lightsUp && now < this.lightsUp.until; // (the laptop: every light on, over everything: gearfx.js)
    const { cols, rows } = map;
    const P = this.power; const surges = this.surges;
    if (this.fun) this.funCells(L, now, t); // (bright and warm everywhere: fun.js)
    else for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        let lv = map.light[i];
        const f = map.flick[i];
        if (f === 1) { if (hash(i, Math.floor(t * 9)) < 0.17) lv *= 0.12 + hash(i + 7, Math.floor(t * 31)) * 0.3; } else if (f === 2) { if (hash(i, Math.floor(t * 2.5)) > 0.94) lv = 0.6 * hash(i, Math.floor(t * 25)); } else if (f === 3) {
          // a lamp, wavering (a little, all the time)
          lv *= 0.9 + 0.1 * Math.sin(t * (5.3 + (i % 7) * 0.7) + i) * Math.sin(t * 1.7 + i * 2.1);
        }
        const pw = P ? P[i] : 0;
        if (pw) lv = M.poweredLight(lv, pw, false);
        if (i === zap) lv = Math.max(lv, 0.5) * 2.2;
        const cx = M.center(c); const cz = M.center(r);
        // (index loops: a for…of here made an iterator for every cell, three times a frame: ~60 KB of garbage)
        for (let a = 0; a < auras.length; a++) { const R = auras[a]; const d = Math.hypot(cx - R.x, cz - R.z); if (d < 9 && hash(i * 3 + 1, Math.floor(t * 13)) < (1 - d / 9) * 0.5) { lv *= 0.1; break; } }
        for (let q = 0; q < fls.length; q++) {
          const fl = fls[q];
          if (Math.hypot(cx - fl.x, cz - fl.z) > fl.rad) continue;
          if (now < fl.dark) lv *= fl.surge ? (hash(i, Math.floor(t * 30)) < 0.35 ? 0.1 : 1.9) : hash(i, Math.floor(t * 22)) < 0.5 ? 0.08 : 1.15;
          else if (now < fl.until) lv = 0.02;
          else lv *= hash(i + 3, Math.floor(t * 14)) < 0.45 ? 0.15 : 1;
        }
        if (bl) {
          if (now < bl.at + 1200) lv *= hash(i, Math.floor(t * 20)) < 0.55 ? 0.08 : 1.1;
          else if (now < bl.until) lv = M.poweredLight(0.02, pw, true); // (all but the lights right by a breaker that's on)
          else if (now < bl.until + 1200) lv *= hash(i + 1, Math.floor(t * 12)) < 0.5 ? 0.12 : 1;
        }
        if (this.final) lv *= 0.62 + (hash(i, Math.floor(t * 6)) < 0.05 ? -0.5 : 0);
        for (let q = 0; q < surges.length; q++) {
          const s = surges[q];
          const d = Math.hypot(cx - s.x, cz - s.z);
          if (d < 12) lv *= 1 + (1 - (t - s.t)) * 1.3 * (1 - d / 12);
        }
        if (up) lv = Math.max(lv, 0.95);
        L[i] = lv;
      }
    }
    field.write();
    // the nearest panels as real lights
    const cam = this.camera.position;
    const cc = clamp(M.cellOf(cam.x), 0, cols - 1); const cr = clamp(M.cellOf(cam.z), 0, rows - 1);
    if (t - (this.poolAt || 0) > 0.2) {
      this.poolAt = t;
      const cands = [];
      for (let r = cr - 2; r <= cr + 2; r++) {
        for (let c = cc - 2; c <= cc + 2; c++) {
          if (!M.inside(map, c, r) || Math.max(map.light[r * cols + c], P ? M.poweredLight(0, P[r * cols + c], false) : 0) < 0.3) continue;
          cands.push([Math.hypot(M.center(c) - cam.x, M.center(r) - cam.z), r * cols + c]);
        }
      }
      cands.sort((a, b) => a[0] - b[0]);
      this.panelLights.forEach((pl, k) => { pl.cell = cands[k] ? cands[k][1] : -1; });
    }
    for (const pl of this.panelLights) {
      if (pl.cell < 0) { pl.L.intensity = 0; continue; }
      const c = pl.cell % cols; const r = Math.floor(pl.cell / cols);
      pl.L.position.set(M.center(c), this.ceil - 0.35, M.center(r));
      pl.L.intensity = L[pl.cell] * 1.6;
    }
    // the air: yellow haze where it's lit, black where it isn't
    const here = this.localLight();
    const fog = this.scene.fog;
    const k = clamp(here, 0, 1.2);
    const F = this.theme.fog;
    if (this.fun) this.funFog(fog); // (a light pastel haze: fun.js)
    else if (this.eventId === 'mist') {
      // the Mist: a thick, dirty fog (yellow on Level 0), pale where it's lit
      const mc = this.theme.mist;
      fog.color.setRGB(0.05 + mc[0] * k, 0.05 + mc[1] * k, 0.04 + mc[2] * k);
      fog.density = this.role === 'verity' ? 0.16 : 0.24;
    } else if (this.eventId === 'bloodmoon') {
      fog.color.setRGB(0.16 * k, 0.015 * k, 0.012 * k);
      fog.density = Math.max(0.05, F.density) + (1 - Math.min(1, k)) * F.dark * (this.role === 'verity' ? 0.3 : 1);
    } else {
      // the level's air: Level 0's yellow haze, Level 1's cold damp fog, Level 2's hot brown murk… (he sees through
      // the dark much further than they do)
      fog.color.setRGB(F.color[0] * k, F.color[1] * k, F.color[2] * k);
      fog.density = F.density + (1 - Math.min(1, k)) * F.dark * (this.role === 'verity' ? 0.3 : 1);
    }
    if (this.snowV > 0) {
      // (a snowball in his face: thick white fog, he can't see past a few metres: gearfx.js)
      const s = this.snowV;
      fog.color.setRGB(fog.color.r + (0.85 - fog.color.r) * s, fog.color.g + (0.87 - fog.color.g) * s, fog.color.b + (0.9 - fog.color.b) * s);
      fog.density = fog.density + (0.55 - fog.density) * s;
    }
    this.hereLight = here;
  }

  /** How bright it is where the camera is. */
  localLight() {
    const map = this.map; const cam = this.camera.position;
    const c = M.cellOf(cam.x); const r = M.cellOf(cam.z);
    if (!M.inside(map, c, r)) return 1.2;
    return this.level.field.level[r * map.cols + c];
  }

  updateFlashlights(dt) {
    const now = this.ctx.serverNow();
    // yours
    const f = this.flashLight;
    const mineOn = this.role === 'hider' && this.status === 'alive' && !this.dying && this.flashOn && this.p.battery > 0 && now >= this.flashOutUntil;
    const low = this.p.battery < 0.15 ? (Math.random() < 0.08 ? 0.2 : 1) : 1;
    f.intensity = mineOn ? 70 * low * (0.55 + this.p.battery * 0.45) : 0;
    f.angle = 0.5 * Math.min(1.5, this.role === 'hider' ? this.myGun().light || 1 : 1); // (a laser + light combo: a wider beam)
    if (mineOn) {
      // it's on the rifle: it points where the rifle points (at the floor while you sprint)
      const aim = this.gunView ? this.myAim() : null;
      const src = aim ? aim.light : [this.camera.position.x, this.camera.position.y - 0.1, this.camera.position.z];
      const d = aim ? aim.dir : lookDir(this.viewYaw, this.viewPitch);
      f.position.set(src[0], src[1], src[2]);
      f.target.position.set(src[0] + d[0] * 10, src[1] + d[1] * 10, src[2] + d[2] * 10);
    }
    // theirs (the nearest few)
    const cam = this.camera.position;
    const on = [...this.remotes.values()].filter((r) => r.t.s === 'alive' && (r.t.f & 1) && this.watching !== r.id)
      .map((r) => [Math.hypot(r.cur[0] - cam.x, r.cur[2] - cam.z), r]).sort((a, b) => a[0] - b[0]);
    this.remoteFlash.forEach((s, i) => {
      const e = on[i];
      if (!e || e[0] > 40) { s.intensity = 0; return; }
      const r = e[1];
      r.fig.root.updateMatrixWorld();
      const src = this.worldOf(r.fig.rifle.lightTip);
      const d = this.barrelDir(r.fig.rifle);
      s.position.set(src[0], src[1], src[2]);
      s.target.position.set(src[0] + d[0] * 10, src[1] + d[1] * 10, src[2] + d[2] * 10);
      s.intensity = 50;
      s.angle = 0.4 * (r.lightK || 1);
    });
    // spectating someone: their light is yours
    if (this.watching && this.watching !== 'verity') {
      const r = this.remotes.get(this.watching);
      if (r && (r.t.f & 1)) {
        const d = lookDir(r.yaw, r.pitch);
        f.position.set(r.cur[0], r.cur[1] + M.EYE - 0.15, r.cur[2]);
        f.target.position.set(f.position.x + d[0] * 10, f.position.y + d[1] * 10, f.position.z + d[2] * 10);
        f.intensity = 60;
      }
    }
    if (this.fun) { f.intensity *= 0.15; for (const s of this.remoteFlash) s.intensity *= 0.15; } // (Fun mode: it's bright anyway; a full beam just glares)
  }

  /**
   * How much of someone he's sensing still shows d m off: the glow fades into the fog as the fog would hide them, and
   * Sense: further (engine/tree.js) carries it further.
   */
  xrayFade(d) {
    const k = ((this.scene.fog && this.scene.fog.density) || 0) * d / mulOf(this.ups, 'v.senseFar');
    return Math.exp(-k * k);
  }

  /** Where your rifle points this frame (worked out once, for the laser and the flashlight). */
  myAim() {
    if (this.aimFrame !== this.time) { this.aimFrame = this.time; this.aimNow = this.gunAim(); }
    return this.aimNow;
  }

  /** Which way a rifle's barrel points, in the world. */
  barrelDir(rifle) {
    const T = this.T;
    const q = rifle.group.getWorldQuaternion(this.tmpQ2 || (this.tmpQ2 = new T.Quaternion()));
    const v = (this.tmpV2 || (this.tmpV2 = new T.Vector3())).set(0, 0, -1).applyQuaternion(q);
    return [v.x, v.y, v.z];
  }

  /** Laser beams: thin red lines through the dust, a dot where they land (he sees them too). */
  updateLasers(dt) {
    const T = this.T;
    const seen = new Set();
    const beam = (id, from, dir, cyan = false, tint = null, faint = false, candy = false) => {
      let b = this.beams.get(id);
      if (!b) {
        b = { line: new T.Mesh(this.beamGeo, this.beamMat), dot: new T.Sprite(this.dotMat) };
        b.line.frustumCulled = false;
        this.scene.add(b.line, b.dot);
        this.beams.set(id, b);
      }
      const green = !cyan && tint === 'green';
      b.line.material = cyan ? this.beamMatCyan : faint ? this.beamMatFaint : green ? this.beamMatGreen : this.beamMat;
      b.dot.material = cyan ? this.dotMatCyan : faint ? this.dotMatFaint : green ? this.dotMatGreen : this.dotMat;
      seen.add(id);
      const t = Math.min(60, this.localHit(from, dir, 60));
      const end = from.map((c, i) => c + dir[i] * t);
      b.line.position.set((from[0] + end[0]) / 2, (from[1] + end[1]) / 2, (from[2] + end[2]) / 2);
      b.line.quaternion.setFromUnitVectors(this.UP || (this.UP = new T.Vector3(0, 1, 0)), new T.Vector3(dir[0], dir[1], dir[2]));
      b.line.scale.set(1, Math.max(0.01, t), 1);
      if (candy && !cyan && !faint) this.candyBeam(b, t); // (the Candy Cane carbine's laser: skinfx.js)
      b.line.visible = true;
      b.dot.position.set(end[0] - dir[0] * 0.03, end[1] - dir[1] * 0.03, end[2] - dir[2] * 0.03);
      const s = (0.05 + t * 0.003) * (faint ? 0.6 : 1);
      b.dot.scale.set(s, s, 1);
      b.dot.visible = true;
    };
    if (this.role === 'hider' && this.status === 'alive' && !this.dying && this.laserOn && this.gunView && !(this.mine && this.mine.obj)) { // (not with an object in your arms: the gun's put away)
      // zeroed to the crosshair; down at the floor while the rifle's lowered (see gunAim)
      const aim = this.myAim();
      const gun = this.gunView.rifle;
      const tint = this.myGun().laserTint; // (a green laser: the Gunsmith's, engine/attachments.js)
      beam(this.ctx.me, aim.from, aim.dir, Boolean(gun.laserColor), tint, this.myGun().beam === 'faint', gun.skin === 'candy');
      gun.laserMat.color.setRGB(...(gun.laserColor || (LASERS[tint] && LASERS[tint].rgb) || [4, 0.3, 0.2]));
    } else if (this.gunView) this.gunView.rifle.laserMat.color.setHex(this.gunView.rifle.laserColor ? 0x002830 : this.myGun().laserTint ? 0x003008 : 0x300000);
    if (this.gunView) this.gunView.rifle.lightMat.color.setScalar(this.flashLight.intensity > 0 ? 6 : 0.13);
    for (const r of this.remotes.values()) {
      if (r.t.s !== 'alive' || !(r.t.f & 16)) continue;
      r.fig.root.updateMatrixWorld();
      beam(r.id, this.worldOf(r.fig.rifle.laserTip), this.barrelDir(r.fig.rifle), Boolean(r.fig.rifle.laserColor), r.t.lc, false, r.fig.rifle.skin === 'candy');
    }
    for (const [id, b] of this.beams) if (!seen.has(id)) { b.line.visible = false; b.dot.visible = false; }
  }

  updateFootprints() {
    const pm = this.printMesh;
    if (!pm) return;
    const T = this.T;
    const m4 = this.m4 || (this.m4 = new T.Matrix4());
    const q = this.q4 || (this.q4 = new T.Quaternion());
    const up = this.UP || (this.UP = new T.Vector3(0, 1, 0));
    const pos = this.p4 || (this.p4 = new T.Vector3());
    const one = this.s4 || (this.s4 = new T.Vector3(1, 1, 1));
    this.prints = this.prints.filter((p) => this.time - p.t < p.life);
    let n = 0;
    for (const p of this.prints) {
      const age = (this.time - p.t) / p.life;
      const k = p.k * (1 - age) * (age < 0.05 ? age / 0.05 : 1) * 0.55;
      q.setFromAxisAngle(up, p.yaw);
      pos.set(p.x, 0.012, p.z);
      m4.compose(pos, q, one);
      pm.setMatrixAt(n, m4);
      pm.instanceColor.setXYZ(n, 0.55 * k, 0.75 * k, 0.35 * k);
      n++;
    }
    pm.count = n;
    pm.instanceMatrix.needsUpdate = true;
    pm.instanceColor.needsUpdate = true;
  }

  // ================================================================== fx
  /**
   * What a ray hits first among him, his ghosts, his copy and his parcels (null: none of them before far). thru: an
   * array for a bullet (it goes through his arms, legs and body and stops at his head, as on the server: shotHits):
   * how far along it each bit it went through is goes in there, and it's where it stops that comes back.
   */
  hitParts(eye, dir, far, thru = null) {
    let best = null;
    // (a bit of a body that's poked through a wall isn't there: engine/wallclip.js)
    const extra = this.clipRects();
    const there = (x, z, c) => M.clearLine(this.map, [x, z], [c.p[0], c.p[2]], extra);
    for (const g of this.ghosts.values()) {
      const f = lookDir(g.yaw);
      const c = raySegment(eye, dir, far, [g.cur[0] - f[0] * 0.9, 1.7, g.cur[1] - f[2] * 0.9], [g.cur[0] + f[0] * 1.6, 1.7, g.cur[1] + f[2] * 1.6]);
      if (c.d <= 0.6 && (best == null || c.t < best) && there(g.cur[0], g.cur[1], c)) best = c.t;
    }
    if (this.fakeR && this.fakeT) {
      const R = this.fakeR; const f = lookDir(R.yaw);
      const c = raySegment(eye, dir, far, [R.x - f[0], 1.8, R.z - f[2]], [R.x + f[0] * 1.7, 1.7, R.z + f[2] * 1.7]);
      if (c.d <= 0.45 && (best == null || c.t < best) && there(R.x, R.z, c)) best = c.t;
    }
    if (this.parcelFx) { const t = this.parcelFx.hit(eye, dir, far, raySegment); if (t != null && (best == null || t < best)) best = t; }
    { const t = this.decoyHit(eye, dir, far, raySegment, there); if (t != null && (best == null || t < best)) best = t; } // (the Lord's copies: typefx.js)
    // every one of him (as the server works it out: shotHits; the same shapes, engine/guns.js bodyParts)
    const on = [];
    const tNow = this.ctx.serverNow();
    const add = (parts, x, z) => {
      for (const [a, b, r, k] of parts) {
        const c = raySegment(eye, dir, far, a, b);
        if (c.d <= r + 0.04 && (best == null || c.t < best) && there(x, z, c)) on.push([c.t, k]);
      }
    };
    for (const H of this.vs) {
      const v = H.v; const R = H.vr;
      if (!v || !R || v.hid) continue;
      if (!v.dis && !['hunt', 'grab', 'eat', 'down', 'break', 'noclip', 'shift', 'jump'].includes(v.st)) continue;
      const victim = v.st === 'grab' && v.victim ? (v.victim === this.ctx.me ? [this.p.pos[0], 0, this.p.pos[2]] : (this.remotes.get(v.victim) || {}).cur) : null;
      add(bodyParts({
        x: R.x, z: R.z, yaw: R.yaw, st: v.st, form: v.form === 'ball' && ['hunt', 'down', 'noclip'].includes(v.st) ? 'ball' : 'big', bulk: typeOf(v.type).bulk || 1,
        dead: v.limbs ? v.limbs.map((u) => u > tNow) : null, dis: Boolean(v.dis), pin: victim ? Math.hypot(victim[0] - R.x, victim[2] - R.z) : null,
        scale: v.sz || (v.sm ? INFECT.scale : 1), ys: v.ys || v.sz || (v.sm ? INFECT.scale : 1), // (Infection's small ones: engine/events.js; sz/ys: Colossus, Hunting Season)
      }), R.x, R.z);
    }
    // (Falsity in disguise, to the hiders: just one more of them, '~' and his number. A bullet finds him all the same; a
    // laser or a ping goes straight past, as it does past anyone else, so nothing gives him away)
    if (thru) for (const [id, r] of this.remotes) if (id[0] === '~' && r.t && r.t.s === 'alive') add(bodyParts({ x: r.cur[0], z: r.cur[2], yaw: r.yaw || 0, dis: true }), r.cur[0], r.cur[2]);
    on.sort((x, y) => x[0] - y[0]);
    for (const [t, k] of on) {
      if (!thru || k === 'head') return t; // (a laser, a ping: the first bit of him; a bullet: his head)
      thru.push(t);
    }
    return best;
  }

  /** A shot's streak of light: thicker and longer-lived for the sniper, cyan for the cannon's designator. */
  addTracer(from, to, mine, gun = 'carbine') {
    const T = this.T;
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const l = Math.hypot(...d);
    if (l < 0.3) return;
    const [w, life, col] = { orbital: [3, 0.3, [0.5, 3, 4]], sniper: [2.4, 0.13, null], shotgun: [0.75, 0.06, null], minigun: [0.8, 0.05, null], pistol: [0.7, 0.05, null] }[gun] || [1, 0.07, null];
    const m = new T.Mesh(this.tracerGeo, this.tracerMat.clone());
    if (col) m.material.color.setRGB(...col);
    m.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
    m.quaternion.setFromUnitVectors(this.UP || (this.UP = new T.Vector3(0, 1, 0)), new T.Vector3(d[0] / l, d[1] / l, d[2] / l));
    m.scale.set(w * (mine ? 1 : 1.5), l, w * (mine ? 1 : 1.5));
    m.frustumCulled = false;
    this.scene.add(m);
    this.fx.push({ m, life, t: 0, kind: 'tracer' });
  }

  addSparks(at, n, mat) {
    const T = this.T;
    for (let i = 0; i < n; i++) {
      const s = new T.Sprite(this.fun && this.glitter ? this.glitterMat() : mat); // (Fun mode: glitter)
      s.position.set(at[0], at[1], at[2]);
      s.scale.setScalar(0.05 + Math.random() * 0.05);
      this.scene.add(s);
      this.fx.push({ m: s, life: 0.25 + Math.random() * 0.25, t: 0, kind: 'spark', v: [(Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4] });
    }
  }

  addImpact(at, dir, kind = null) {
    const T = this.T;
    const back = [at[0] - dir[0] * 0.05, at[1] - dir[1] * 0.05, at[2] - dir[2] * 0.05];
    if (kind === 'verity' || kind === 'ghost' || kind === 'fake') { this.addSparks(back, 8, this.sparkMat); return; }
    this.addSparks(back, 3, this.sparkMat);
    const puff = new T.Sprite(this.dustMat.clone());
    puff.position.set(back[0], back[1], back[2]);
    puff.scale.setScalar(0.12);
    this.scene.add(puff);
    this.fx.push({ m: puff, life: 0.7, t: 0, kind: 'puff' });
  }

  muzzleFlash(at, mine, gun = 'carbine', size = 1) {
    const T = this.T;
    const k = ({ pistol: 0.3, revolver: 1.4, shotgun: 1.8, rifle: 0.9, minigun: 0.8, sniper: 1.9, rpg: 2.4, orbital: 0.7 }[gun] ?? 1) * size; // (size: its muzzle device, the Gunsmith's)
    const s = new T.Sprite(gun === 'orbital' ? this.dotMatCyan : this.sparkMat);
    s.position.set(at[0], at[1], at[2]);
    s.scale.setScalar((mine ? 0.22 : 0.35) * k);
    this.scene.add(s);
    this.fx.push({ m: s, life: 0.05 * Math.max(1, k * 0.8), t: 0, kind: 'flash' });
    this.flashPoint.position.set(at[0], at[1], at[2]);
    this.flashPoint.intensity = 6 * Math.min(2, k);
  }

  updateFx(dt) {
    for (const f of this.fx) {
      f.t += dt;
      const k = 1 - f.t / f.life;
      if (f.kind === 'tracer') f.m.material.opacity = Math.max(0, k);
      else if (f.kind === 'spark') { f.m.position.x += f.v[0] * dt; f.m.position.y += f.v[1] * dt; f.m.position.z += f.v[2] * dt; f.v[1] -= 9 * dt; f.m.scale.setScalar(Math.max(0.001, f.m.scale.x * (1 - dt * 3))); } else if (f.kind === 'puff') {
        f.m.scale.setScalar(f.big ? 0.5 + f.t * 1.5 : 0.12 + f.t * 0.5);
        f.m.material.opacity = (f.big ? 0.55 : 0.45) * Math.max(0, k);
      } else if (f.kind === 'ring') { const u = 1 - k; f.m.scale.setScalar(0.5 + Math.sqrt(u) * f.r); f.m.material.opacity = 0.6 * Math.max(0, k); } // (Obesity landing: out across the floor)
      if (f.t >= f.life) { this.scene.remove(f.m); if (f.kind === 'tracer' || f.kind === 'puff' || f.kind === 'ring') f.m.material.dispose(); f.dead = true; }
    }
    this.fx = this.fx.filter((f) => !f.dead);
    if (this.holidayFx && this.holidayFx.length) this.updateHolidayFx(dt); // (holiday skins' sparkles: skinfx.js)
    this.flashPoint.intensity = Math.max(0, this.flashPoint.intensity - dt * 90);
    this.glitch = Math.max(0, this.glitch - dt * 1.6);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.red = Math.max(0, this.red - dt * 1.8);
    if (!this.dying) this.black = Math.max(0, this.black - dt * 2);
    if (!this.dying && !this.scare) this.scareLight.intensity = 0;
    this.tintAmt = Math.max(0, this.tintAmt - dt * 0.4);
    this.orbitTint = Math.max(0, (this.orbitTint || 0) - dt * 0.45);
  }

  // ============================================================== scares
  /** His face in yours (kind 'jumpscare') or his ghost's ('ghost'). */
  jumpScare(kind) {
    if (this.fun) { this.funSurprise(kind); return; } // (confetti instead: fun.js)
    const mild = this.state && this.state.jumpscares === 'mild';
    this.scare = { kind, t: 0, dur: kind === 'ghost' ? 0.45 : mild ? 0.45 : 0.75, mild, m: kind === 'ghost' ? this.ghost : this.monster };
    if (this.audio) { if (kind === 'ghost') this.audio.ghostShriek(null); else this.audio.jumpscare(mild); }
    this.glitch = 1;
    this.shake = mild ? 0.4 : 1;
    this.ads = false;
    this.p.yaw += (Math.random() - 0.5) * 0.5; this.p.pitch = clamp(this.p.pitch + (Math.random() - 0.5) * 0.4, -1.4, 1.4);
  }

  updateScare(dt) {
    const S = this.scare;
    if (!S) { if (!this.dying) this.scareLight.intensity = 0; return; }
    S.t += dt;
    const m = S.m || (S.kind === 'ghost' ? this.ghost : this.monster);
    const cam = this.camera.position;
    const f = lookDir(this.viewYaw, 0);
    const dist = (2.0 - Math.min(1, S.t / S.dur) * 0.4) * Math.min(1, 0.45 + 0.55 * (m.root.scale.x || 1)); // (a small one of him (Baby Verity): closer, his face at yours)
    m.root.visible = true;
    setClip(m.clip, null, 0, 0, null, true); // (all of him, wherever that puts him)
    m.root.position.set(cam.x + f[0] * dist, 0, cam.z + f[2] * dist);
    m.root.rotation.y = this.viewYaw + Math.PI;
    m.setMode('lunge');
    m.update(dt, { lunge: new this.T.Vector3(cam.x, cam.y, cam.z), gapeAdd: 0.6, ceiling: this.ceil });
    this.scareLight.intensity = S.kind === 'ghost' ? 0 : (S.mild ? 3 : 6) * (0.7 + Math.random() * 0.3);
    this.red = Math.max(this.red, S.kind === 'ghost' ? 0.15 : 0.35);
    if (S.t >= S.dur) {
      this.scare = null;
      m.resetFeet();
      this.scareLight.intensity = 0;
      if (S.kind !== 'ghost' && this.audio) this.audio.scareCut();
      this.flash = S.mild ? 0.2 : 0.5;
    }
  }

  // ================================================================= sound
  /**
   * The site's music (winter: js/core/music.js) under the round: quiet all the time, quieter and muffled while you hide,
   * gone when one of him is within 20 m (nothing over his cues). Only told when it changes.
   */
  duckMusic() {
    let g = 0.3; let lp = 2600;
    if (this.role === 'hider' && this.status === 'alive') {
      g = 0.18; lp = 1800;
      // (only the one his own sounds come from: updateAudio. Never one that's hidden, in a parcel or looking like one of
      // them, or the music would say which one he is)
      g *= clamp(((this.musicNear ?? Infinity) - 8) / 12, 0, 1); // (20 m out: as it is; 8 m: silent)
    }
    g = Math.round(g * 20) / 20;
    if (this.musicDuck && this.musicDuck.gain === g) return;
    this.musicDuck = { gain: g, lp };
    music.duck('rfv', this.musicDuck);
  }

  updateAudio(dt) {
    const A = this.audio;
    if (!A || !A.ctx) return;
    const cam = this.camera.position;
    // (his sounds: the nearest of him you could hear; yours, if you're him)
    let HN = this.role === 'verity' ? this.him() : null;
    if (!HN) {
      let nd = Infinity;
      for (const H of this.vs) {
        if (!H.v || !H.vr || H.v.hid || H.v.dis || ['gone', 'nuked'].includes(H.v.st)) continue;
        const d = Math.hypot(H.vr.x - cam.x, H.vr.z - cam.z);
        if (d < nd) { nd = d; HN = H; }
      }
    }
    const R = HN && HN.vr; const v = HN && HN.v;
    this.musicNear = Infinity; // (how far the one you can hear is: duckMusic)
    const s = { hum: this.hereLight ?? 1, zone: this.zoneHere() };
    const role = this.role;
    const now = this.ctx.serverNow();
    if (R && v && v.st !== 'box' && !v.hid && !v.dis) { // (in a parcel, or looking like one of them, he makes no sound of his own: it would say which one)
      const ball = v.form === 'ball' && v.st !== 'shift';
      const head = ball ? { x: R.x, y: 0.3, z: R.z } : HN.m.headWorld(this.tmpHead5 || (this.tmpHead5 = new this.T.Vector3()));
      const d = Math.hypot(head.x - cam.x, head.z - cam.z);
      this.musicNear = d;
      s.monsterPos = [head.x, head.y, head.z];
      s.monster = v.st === 'gone' ? 0 : (role === 'verity' ? 0.25 : clamp(1 - d / 18, 0, 1)) * (ball ? 0.35 : 1);
      s.panting = ball ? 0 : v.lunge ? 1 : v.st === 'grab' || v.st === 'eat' ? 0.8 : 0;
      s.dread = role === 'hider' ? clamp(1 - d / 24, 0, 1) * (ball ? 0.6 : 1) : 0;
      // his song, when he's close (a warning, faint through the walls)
      if (role !== 'verity') s.song = { on: d < 13 && v.st === 'hunt', pos: s.monsterPos, muffle: this.muffle(s.monsterPos) };
    }
    if (role === 'hider') {
      const fear = ((this.mine && this.mine.fear) || 0) / 100;
      s.fear = Math.max(fear, this.nearFear || 0) * (this.status === 'alive' ? 1 : 0);
      s.breath = this.status === 'alive' ? Math.max(this.winded ? 0.9 : 0, (1 - this.p.stamina) * 0.6, fear > 0.6 ? fear : 0) : 0;
    }
    if (this.exitOpen && role !== 'verity' && this.map.exit && !this.map.exit.lift) { const ex = this.map.exit; s.exitPos = [ex.x + ex.out[0] * 1.5, 1.5, ex.z + ex.out[1] * 1.5]; s.exit = 1; }
    s.ride = Boolean(this.ride) && !this.rideBroke && this.map.lift && M.inCar(this.map, cam.x, cam.z, -0.2); // (the elevator's hum, on the way up: not once it's broken down)
    // the nearest breaker still off
    let bd = 18; let bp = null;
    for (const b of this.map.breakers) {
      if ((this.breakerState[b.id] || {}).done) continue;
      const d = Math.hypot(b.x - cam.x, b.z - cam.z);
      if (d < bd) { bd = d; bp = [b.x, b.y, b.z]; }
    }
    if (bp) { s.breakerPos = bp; s.breaker = clamp(1 - bd / 18, 0, 1) * (role === 'verity' ? 0.6 : 1); }
    if (this.ghostNow) { s.ghostPos = this.ghostNow; s.ghost = clamp(1 - this.camDist(this.ghostNow) / 30, 0, 1); }
    s.deaf = role === 'verity' && this.state && now < this.state.huntAt;
    A.update(dt, s);
  }

  // =============================================================== network
  network(dt, force = false) {
    if (!this.built) return;
    this.sendT += dt;
    if (!force && this.sendT < 1 / SEND_HZ) return;
    this.sendT = 0;
    let msg = null;
    const r3 = (n) => Math.round(n * 1000) / 1000;
    const r2 = (n) => Math.round(n * 100) / 100;
    if (this.role === 'hider' && (this.status === 'alive' || this.status === 'zombie') && !this.dying) { // (a zombie walks too: zombiefx.js)
      const at = this.knock ? [this.knock.to[0], 0, this.knock.to[1]] : this.p.pos; // (flying back: where you'll land)
      msg = { p: [r2(at[0]), 0, r2(at[2])], r: [r3(this.viewYaw ?? this.p.yaw), r3(this.viewPitch ?? this.p.pitch)], f: this.hiderFlags(), s: this.tpSeq };
    } else if (this.role === 'verity') {
      msg = { p: [r2(this.p.pos[0]), 0, r2(this.p.pos[2])], r: [r3(this.bodyYaw), r3(this.p.pitch)], f: (this.prefs.third ? 0 : 1) | (this.bigMap ? 2 : 0), s: this.tpSeq };
    }
    if (!msg) return;
    const key = JSON.stringify(msg);
    if (!force && key === this.lastSent && this.time - (this.sentAt || 0) < 0.5) return;
    this.lastSent = key;
    this.sentAt = this.time;
    this.ctx.send('move', msg);
  }

  // =============================================================== quality
  /**
   * The graphics: a preset you picked, or Auto (step: which of AUTO_STEPS; it starts where it settled last round in
   * this tab, high on a computer, medium on a touch screen).
   */
  applyQuality(step = null) {
    const auto = this.prefs.quality === 'auto';
    let name = this.prefs.quality; let cap = Infinity;
    if (auto) {
      if (step == null) {
        let kept = null;
        try { kept = sessionStorage.getItem('rfv.autoStep'); } catch { /* (none) */ }
        step = this.autoStep ?? (kept != null ? Number(kept) : startStep(this.touchDevice));
      }
      this.autoStep = clamp(step | 0, 0, AUTO_STEPS.length - 1);
      [name, cap] = AUTO_STEPS[this.autoStep];
      try { sessionStorage.setItem('rfv.autoStep', String(this.autoStep)); } catch { /* (fine) */ }
    }
    if (window.bullisLowGraphics) { name = 'low'; cap = 0.6; } // (the lag check found this computer struggling: core/lag.js; not saved)
    this.qualityNow = QUALITY[name] ? name : 'high';
    const Q = QUALITY[this.qualityNow];
    this.prMax = Math.min(Q.pr, cap);
    this.lightRigs = Boolean(Q.light); // (Low power: his lighter body even up close: cullFigures)
    this.pxBudget = auto || window.bullisLowGraphics ? Q.px : Infinity; // (pick a preset yourself and you get all of it)
    if (this.flashLight && this.flashLight.shadow.mapSize.x !== Q.shadow) {
      this.flashLight.shadow.mapSize.set(Q.shadow, Q.shadow);
      if (this.flashLight.shadow.map) { this.flashLight.shadow.map.dispose(); this.flashLight.shadow.map = null; }
    }
    this.post.setQuality({ msaa: Q.msaa, ao: Q.ao, bloom: Q.bloom });
    this.snowQuality(); // (fewer flakes, or none: snowfx.js)
    this.fpsSum = 0; this.fpsN = 0;
    this.resize();
  }

  /**
   * The power score's frames (core/power.js): how fast they really come, whatever the graphics, and how much each one
   * was (WORK: the pixels drawn and the preset). Reported 20 s in, then each half minute and at the end of the round.
   */
  countFrames(ms) {
    if (document.hidden || this.time < 3 || !(ms > 0) || ms > 250) return;
    const px = this.renderer.domElement.width * this.renderer.domElement.height;
    this.frSum = (this.frSum || 0) + ms; this.frN = (this.frN || 0) + 1;
    this.frWork = (this.frWork || 0) + (1 + (px / 1e6) * (WORK[this.qualityNow] || 3.5)) / 7.4;
    if (this.time > (this.frAt ?? (this.frAt = 20))) { this.frAt = this.time + 30; this.sendFrames(); }
  }

  sendFrames() {
    if (!(this.frN > 30)) return;
    reportPower({ fps: (1000 * this.frN) / this.frSum, work: this.frWork / this.frN });
    this.frSum = 0; this.frN = 0; this.frWork = 0;
  }

  /**
   * Auto: how fast frames really come (the browser only hands out a frame when the graphics card's got through the
   * last one), every second and a half. Under 48 a second, a step down; over 80 four times running, a step back up
   * (not to one that was too slow in the last minute). Two of the game open on one computer share its graphics card,
   * so each settles lower.
   */
  watchFps(ms) {
    if (this.prefs.quality !== 'auto' || document.hidden || this.time < 3 || window.bullisLowGraphics) return;
    if (!(ms > 0) || ms > 250) return; // (the tab was hidden, or a one-off hitch: not the pace)
    this.fpsSum = (this.fpsSum || 0) + ms; this.fpsN = (this.fpsN || 0) + 1;
    if (this.fpsSum < 1500) return;
    const fps = (1000 * this.fpsN) / this.fpsSum;
    this.fpsSum = 0; this.fpsN = 0;
    const s = this.autoStep | 0;
    const slow = this.slowAt || (this.slowAt = {});
    if (fps < 48 && s < AUTO_STEPS.length - 1) {
      slow[s] = this.time;
      this.fastN = 0;
      const was = this.qualityNow;
      this.applyQuality(s + 1);
      if (this.qualityNow !== was) this.message(`Graphics lowered to ${this.qualityNow === 'lowpower' ? 'Low power' : this.qualityNow} for smoother play.`, 2500);
    } else if (fps > 80 && s > 0) {
      this.fastN = (this.fastN || 0) + 1;
      if (this.fastN >= 4 && !(this.time - (slow[s - 1] ?? -Infinity) < 60)) { this.fastN = 0; this.applyQuality(s - 1); }
    } else this.fastN = 0;
  }

  resize() {
    if (!this.renderer) return;
    if (this.drawFor) {
      // (a helper's frame: the helped window's shape, at the height the server set for this helper: helpfx.js)
      const hh = this.drawFor.quality.h || 720;
      const ww = Math.round((hh * clamp(this.streamAspect || 16 / 9, 0.5, 3)) / 2) * 2;
      this.viewW = ww; this.viewH = hh; this.pixelRatio = 1;
      this.renderer.setPixelRatio(1); this.renderer.setSize(ww, hh, false); this.post.setSize(ww, hh, 1);
      this.camera.aspect = ww / hh; this.camera.updateProjectionMatrix();
      return;
    }
    const w = this.wrap.clientWidth || 800;
    const hgt = this.wrap.clientHeight || 500;
    this.viewW = w; this.viewH = hgt; // (for the HUD: reading clientWidth every frame forces a layout)
    // (as sharp as the preset allows, but on Auto no more pixels a frame than its budget: applyQuality)
    this.pixelRatio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, this.prMax ?? 1.5, Math.sqrt((this.pxBudget ?? Infinity) / (w * hgt))));
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, hgt, false);
    this.post.setSize(w, hgt, this.pixelRatio);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
  }

  /** Your eyes adjusting: brighter in the dark (his much more than yours). */
  adaptExposure(dt) {
    if (this.fun) { this.exposure += (1.0 - this.exposure) * Math.min(1, dt * 2); return; } // (Fun mode: always bright)
    // (his eyes go by how lit the place is, not by the panels stuttering around him)
    const him = this.role === 'verity' || this.watching === 'verity';
    const map = this.map; const cam = this.camera.position;
    const cc = M.cellOf(cam.x); const cr = M.cellOf(cam.z);
    const base = M.inside(map, cc, cr) ? map.light[cr * map.cols + cc] * (this.final ? 0.6 : 1) : 1.2;
    const L = clamp(him ? Math.max(base * 0.5, this.hereLight ?? 1) : (this.hereLight ?? 1), 0, 1.4);
    const flash = this.flashLight && this.flashLight.intensity > 0 ? 0.4 : 0;
    let target = him
      ? clamp(1.25 / (0.3 + L * 0.9), 0.95, 3.4)
      : clamp(1.0 / (0.6 + (L + flash) * 0.4), 0.9, 1.35);
    if (this.dying) target = 1.1;
    this.exposure += (target - this.exposure) * Math.min(1, dt * (target < this.exposure ? 2.5 : 0.9));
  }

  // =============================================================== cleanup
  destroy() {
    music.duck('rfv', null); // (the music back up, off the game)
    if (this.built && !this.destroyed && !this.drawFor) this.sendFrames(); // (the round's last frames, for the power score)
    this.destroyed = true;
    this.helpDestroy();
    this.flameClear();
    this.accelClear();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rushT);
    this.stopBind();
    if (this.offLoadout) { this.offLoadout(); this.offLoadout = null; } // (the start screen's "what you bring": hud.js)
    if (this.loadoutUi) { closeTree(); closeGunsmith(); } // (opened from this round's start screen, its buttons go to this round: not after it)
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('bullis:graphics', this.onLagGraphics);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('fullscreenchange', this.onResize);
    document.removeEventListener('webkitfullscreenchange', this.onResize);
    this.touchDestroy();
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.ro) this.ro.disconnect();
    if (this.funObs) this.funObs.disconnect();
    clearTimeout(this.msgTimer);
    clearTimeout(this.warnTimer);
    clearTimeout(this.hitTimer);
    this.voice.stop();
    if (this.orbital) this.orbital.dispose();
    if (this.nukeFx) this.nukeFx.dispose();
    if (this.parcelFx) this.parcelFx.dispose();
    this.levelFxDispose();
    disposeObjGeometries(); // (the objects' shapes: built once a game)
    if (this.audio) this.audio.dispose();
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      });
    }
    if (this.post) this.post.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    }
  }
}

Object.assign(RunGame.prototype, HudMixin, HiderMixin, SeekerMixin, EventFxMixin, FormFxMixin, LevelFxMixin, TntFxMixin, TaskMixin, VaultFxMixin, KeysMixin, TypeFxMixin, LiftFxMixin, FunMixin, GearFxMixin, HackMixin, MissionFxMixin, ObjectsFxMixin, VentFxMixin, HelpFxMixin, TouchMixin, FlameFxMixin, AccelFxMixin, GlitchFxMixin, CashFxMixin, SnowFxMixin, ZombieFxMixin, TurncoatFxMixin, WarzoneFxMixin, SkinFxMixin, NadeFxMixin);
