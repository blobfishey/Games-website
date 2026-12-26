// Run from Verity — playing by touch (an iPad, a phone, a touch-screen laptop), mixed into the game class (`this` is
// the game). Every button goes through the same handlers as its key (onKeyDown / onKeyUp with that action's key, or
// hiderMouse / seekerMouse for the left button), so the server gets exactly what a keyboard would send: nothing here
// talks to it on its own, and there's no aim assist.
//
// Touch mode follows whatever was used last: a finger on the screen turns it on (an iPad with a trackpad reports a
// fine pointer, so `(pointer: coarse)` alone can't be trusted), a mouse click turns it off. Keys work in both; hints
// name keys again once a key's been pressed (keyHint: keys.js).
//
// Layout: a floating move stick for the left thumb (anywhere in the bottom-left; push past the ring to run), drag
// anywhere else to look, and the actions in rings round a big fire / grab button for the right thumb, only the ones
// that matter right now (his are the HUD's own ability slots: their cooldowns and the too-hurt grey come with them).
// Small ones along the top right: pause, who's left, chat, his map, ⋯ (the rarely used). Settings (❓ Help →
// Settings): look speed, invert, button size, left-handed (the sides swap). Kept clear of the iPad's rounded corners
// and home bar (env(safe-area-inset-*)).

import { GUNS, NADES } from './engine/guns.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Button sizes (px across) by the Button size setting. */
export const TOUCH_SIZES = { s: 52, m: 60, l: 72 };
/** Each action's button, for hints (keys.js keyHint) and the Touch controls page. */
export const TOUCH_ICONS = {
  hider: {
    forward: 'the stick', back: 'the stick', left: 'the stick', right: 'the stick', run: '🏃', aim: '🎯', crouch: '🧎', crouchHold: '🧎',
    use: '✋', reload: '🔄', swap: '🔁', main: '🔫', melee: '👊', laser: '🔴', flash: '🔦', block: '📦', drink: '🥛', tnt: '🧨', drop: '📤', grab: '🤲',
    toss: '🤾', ping: '📍', getup: '✋', gear: '⭐', nvg: '⭐', list: '📋', vote: '🗳️', tcCut: '✂️', tcMark: '🎯', tcJam: '🔧',
  },
  verity: {
    forward: 'the stick', back: 'the stick', left: 'the stick', right: 'the stick', lunge: '💨', sabotage: '💥', flicker: '💡',
    ghost: '👻', noclip: '🌀', sense: '🧠', blackout: '🔌', form: '🟡', boxes: '📦', special: '✨', taunt: '😈', camera: '🎥',
    map: '🗺️', list: '📋',
  },
  other: { job: 'a tap', back1: 'vent 1', back2: 'vent 2', back3: 'vent 3' },
};

export const TouchMixin = {
  /** Set up before the DOM: which kind of device this is (for the graphics and memory), and the input watchers. */
  touchInit() {
    this.touch = false; // (touch mode: the buttons are up and hints show them)
    this.touchDevice = !this.drawFor && ((navigator.maxTouchPoints || 0) > 1 || matchMedia('(pointer: coarse)').matches); // (an iPad, trackpad or not)
    this.touchMove = [0, 0];
    this.touchPush = false; // (the stick pushed past its ring: running)
    this.keysLast = false;
    if (this.drawFor) return;
    // whatever was used last: a finger turns touch mode on, a mouse click turns it off (keys work either way)
    this.onAnyPointer = (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        this.keysLast = false;
        this.setTouch(true);
        if (this.started && this.audio) this.audio.start(); // (the iPad slept, or the tab was away: sound back on the next touch)
      } else if (e.pointerType === 'mouse') this.setTouch(false);
    };
    this.onAnyKey = (e) => { const t = e.target && e.target.tagName; if (t !== 'INPUT' && t !== 'TEXTAREA') this.keysLast = true; }; // (typing in the chat isn't playing by keys)
    this.onGesture = (e) => e.preventDefault(); // (Safari's pinch zoom)
    window.addEventListener('pointerdown', this.onAnyPointer, true);
    window.addEventListener('keydown', this.onAnyKey, true);
    document.addEventListener('gesturestart', this.onGesture);
    document.addEventListener('gesturechange', this.onGesture);
    this.onLockErr = () => {
      // (no pointer lock here, e.g. some iPad trackpads: play on, dragging to look; a computer refused straight after
      // Esc (Chrome's second's wait) just clicks again, as it always has)
      if (!this.built || this.destroyed || this.locked) return;
      if (!this.touchDevice || performance.now() - (this.unlockAt || -1e9) < 2000) { this.message('Click again to play.', 1800); return; }
      this.touchPlaying = true;
      this.el.start.classList.remove('open');
      this.message('This browser won\'t lock the mouse: drag to look round.', 3000);
    };
    document.addEventListener('pointerlockerror', this.onLockErr);
  },

  /** After the DOM's built: start in touch mode on a touch-only screen. */
  touchStart() {
    if (this.drawFor) return;
    this.wrap.addEventListener('contextmenu', (e) => e.preventDefault()); // (no long-press menus)
    this.wrap.append(this.h('div.rv-safe')); // (reads env(safe-area-inset-*): touchLayout)
    const rot = this.h('div.rv-rotate', this.h('div.rv-rotate-i', '📱↻'), this.h('div', 'Turn your iPad sideways to play'),
      this.h('button.btn.btn-sm', { type: 'button', onclick: () => this.wrap.classList.add('portrait-ok') }, 'Play like this anyway'));
    this.wrap.append(rot);
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) this.setTouch(true);
  },

  /** Touch mode on or off (whatever was used last). */
  setTouch(on) {
    if (this.drawFor || !this.wrap || on === this.touch) return;
    this.touch = on;
    if (on && !this.touchUi) this.buildTouch();
    this.wrap.classList.toggle('touchmode', on);
    if (!on) { this.touchRelease(); this.el.hb.style.left = ''; this.el.hb.style.width = ''; } // (the bar back where the CSS has it)
    this.touchSig = '';
    if (this.refreshSlotKeys) this.refreshSlotKeys();
    // (the start screen's words again, but only once this tap or click is over: redrawn under the finger, its button
    // would never get the click)
    if (this.el.start.classList.contains('open') && this.built) {
      const redo = () => { window.removeEventListener('pointerup', redo, true); window.removeEventListener('pointercancel', redo, true); setTimeout(() => { if (!this.destroyed && this.el.start.classList.contains('open')) this.restart(this.startPaused); }, 0); };
      window.addEventListener('pointerup', redo, true); window.addEventListener('pointercancel', redo, true);
    }
  },

  /** Let go of everything held by a finger (the stick, the view, every button). */
  touchRelease() {
    this.touchMove = [0, 0]; this.touchPush = false;
    const T = this.tState;
    if (!T) return;
    T.stick = null; T.look = null;
    T.stickEl.classList.remove('on');
    T.knob.style.transform = '';
    for (const b of T.all) if (b.dataset.down) b.upNow();
  },

  /** Is the round going for a finger (or a mouse that couldn't be locked)? */
  touchLive() { return Boolean((this.touchPlaying || this.locked) && this.built && !this.el.start.classList.contains('open')); },

  // ---------------------------------------------------------------- building
  buildTouch() {
    const h = this.h;
    const T = this.tState = { stick: null, look: null, all: [], more: false, sig: '' };
    T.knob = h('div.rv-stick-knob');
    T.stickEl = h('div.rv-stick', T.knob);
    const ui = h('div.rv-touch', T.stickEl);
    // a key-backed button presses its action's key (the same handler, the same message to the server)
    const key = (side, act) => (down) => {
      const code = ((this.binds[side] && this.binds[side][act]) || [])[0];
      if (!code) return;
      const e = { code, target: null, repeat: false, preventDefault() {}, stopPropagation() {} };
      if (down) this.onKeyDown(e); else this.onKeyUp(e);
    };
    const mk = (id, icon, where, press, show, opts = {}) => {
      const b = h(`button.rv-tbtn.t-${id}${where === 'top' || where === 'more' ? '.small' : ''}`, { type: 'button', 'aria-label': opts.label || id }, h('span.rv-tbtn-i', icon));
      b.def = { id, where, show, icon: opts.icon, side: opts.side };
      b.upNow = () => {
        if (!b.dataset.down) return;
        const id = Number(b.dataset.down);
        delete b.dataset.down; b.classList.remove('down');
        try { if (b.hasPointerCapture(id)) b.releasePointerCapture(id); } catch { /* (gone already) */ } // (before it's hidden: WebKit and held captures, see tasks.js)
        press(false, b);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (b.dataset.down) return; // (one finger per button)
        try { b.setPointerCapture(e.pointerId); } catch { /* (fine) */ }
        b.dataset.down = String(e.pointerId);
        b.classList.add('down');
        press(true, b);
      });
      const up = (e) => { if (b.dataset.down === String(e.pointerId)) b.upNow(); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      T.all.push(b); ui.append(b);
      return b;
    };
    const tap = (fn) => (down, b) => { if (down) fn(b); }; // (a tap: on the way down)
    const hider = () => this.role === 'hider' && this.status === 'alive';
    const him = () => this.role === 'verity';
    const me = () => this.mine || {};
    const busy = () => Boolean(this.holding || this.reviving || this.arming || this.opening || this.prying || this.fitting);
    const mash = () => Boolean(this.getUp && this.ctx.serverNow() < (this.dazedUntil || 0));
    // ---- the right thumb: fire (or grab, as him) in the corner, the rest in rings round it
    T.fire = mk('fire', '🔫', 'fire', (down) => {
      if (this.role === 'verity') { if (down) this.seekerMouse(0, true); return; }
      if (this.status !== 'alive') return;
      if (down && this.mashGetUp()) return; // (swatted: both big buttons mash)
      this.hiderMouse(0, down); // (the trigger: held for an automatic, the minigun spins up, the flamethrower sprays; carrying something, it's thrown; placing a block, it goes down)
    }, () => hider() || (him() && this.v && this.v.st !== 'gone'), { icon: () => (this.role === 'verity' ? (this.v && this.v.st === 'box' ? '💥' : '✋') : mash() ? '💫' : this.placing ? '✅' : this.mine && this.mine.obj ? '🤾' : this.myGun().icon || '🔫') });
    mk('aim', '🎯', 'arc', tap(() => { if (this.placing) this.placing = false; else this.ads = !this.ads; }), () => hider() && !me().obj && this.myGun().sight !== 'none' && !this.placing);
    mk('use', '✋', 'arc', key('hider', 'use'), () => hider() && !this.taskOpen && !this.hackOpen && (Boolean(this.target) || busy() || mash() || Boolean(this.liftPrompt && this.liftPrompt()) || Boolean(this.cash && this.cashTarget()))); // (Cashout: cashoutfx.js)
    mk('reload', '🔄', 'arc', key('hider', 'reload'), () => hider() && !me().obj && (me().reserve ?? 0) > 0 && (me().ammo ?? 0) < (this.myGun().mag || 1));
    mk('block', '📦', 'arc', key('hider', 'block'), () => hider() && !me().obj && ((me().blocks ?? 0) > 0 || this.placing || this.eventId === 'cardboard'));
    mk('gear', '⭐', 'arc', key('hider', 'gear'), () => { const G = this.myGear(); return hider() && G.id !== 'none' && G.id !== 'excess' && G.id !== 'silencer' && G.id !== 'barricade'; }, { icon: () => this.gearDef().icon });
    mk('grab', '🤲', 'arc', key('hider', 'grab'), () => hider() && Boolean(me().obj || this.objTarget));
    mk('tnt', '🧨', 'arc', key('hider', 'tnt'), () => hider() && (me().tnt || 0) > 0 && !me().obj);
    mk('main', '🔫', 'arc', key('hider', 'main'), () => hider() && Boolean((me().gear && me().gear.out) || (me().sec && me().sec.on)));
    mk('swap', '🔁', 'arc', key('hider', 'swap'), () => hider() && Boolean(me().sec) && !me().obj, { icon: () => { const S = me().sec; const o = S && (S.on ? S.main : S); return (S && S.nade && NADES[S.nade].icon) || (o && GUNS[o.gun] && GUNS[o.gun].icon) || '🔁'; } });
    mk('drop', '📤', 'arc', key('hider', 'drop'), () => hider() && Boolean(me().part || (this.cash && this.cash.carrier === this.ctx.me))); // (Cashout's cash box too)
    mk('melee', '👊', 'arc', key('hider', 'melee'), () => hider() && this.himNear(3.5));
    mk('flash', '🔦', 'arc', key('hider', 'flash'), () => hider());
    mk('drink', '🥛', 'arc', key('hider', 'drink'), () => hider() && (me().water ?? 0) > 0);
    // ---- the left thumb: above the stick
    mk('run', '🏃', 'left', tap((b) => { this.touchRun = !this.touchRun; b.classList.toggle('on', this.touchRun); }), () => hider());
    mk('crouch', '🧎', 'left', key('hider', 'crouch'), () => hider());
    // ---- small, along the top right
    mk('pause', '⏸', 'top', tap(() => this.touchPause()), () => true, { label: 'Pause' });
    mk('list', '📋', 'top', tap(() => { this.listOpen = !this.listOpen; }), () => Boolean(this.role), { label: "Who's left" });
    T.chatBtn = mk('chat', '💬', 'top', tap(() => this.toggleChat()), () => Boolean(this.ctx.sendChat), { label: 'Chat' });
    mk('map', '🗺️', 'top', tap(() => { this.bigMap = !this.bigMap; }), () => him() && this.v && this.v.st !== 'gone', { label: 'Big map' });
    mk('more', '⋯', 'top', tap(() => { T.more = !T.more; this.touchSig = ''; }), () => hider() || him(), { label: 'More' });
    // ---- the ⋯ drawer: the rarely used
    mk('laser', '🔴', 'more', key('hider', 'laser'), () => hider() && this.myGun().beam !== 'none');
    mk('ping', '📍', 'more', key('hider', 'ping'), () => hider());
    mk('taunt', '😈', 'more', key('verity', 'taunt'), () => him());
    mk('camera', '🎥', 'more', key('verity', 'camera'), () => him());
    mk('mirror', '🪞', 'arc', key('verity', 'mirror'), () => him() && Boolean(this.mirrorPrompt())); // (The Other Side: his mirror key, at a mirror; the hiders' is ✋)
    // (The Turncoat: calling a vote, every hider; the turncoat's three tricks, theirs only, labelled: turncoatfx.js)
    mk('vote', '🗳️', 'left', key('hider', 'vote'), () => hider() && this.eventId === 'turncoat' && !(this.tvInfo && this.tvInfo.over), { label: 'Call a vote' }).append(this.h('span.rv-tbtn-l', 'Vote'));
    for (const [act, what, label] of [['tcCut', 'cut', 'Cut'], ['tcMark', 'mark', 'Mark'], ['tcJam', 'jam', 'Jam']]) {
      const b = mk(act, TOUCH_ICONS.hider[act], 'arc', key('hider', act), () => hider() && this.tcIsMe() && !this.tcMe.caught, { label });
      b.classList.add('rv-tbtn-tc'); b.dataset.what = what; b.append(this.h('span.rv-tbtn-l', label));
    }
    this.wrap.append(ui);
    T.ui = ui;
    this.bindTouchView();
    this.touchUi = { update: () => this.updateTouch() };
  },

  /** Is one of him within d metres (the punch button)? */
  himNear(d) {
    const p = this.p.pos;
    for (const H of this.vs) if (H && H.vr && Math.hypot(H.vr.x - p[0], H.vr.z - p[2]) < d && H.v && H.v.st !== 'down' && H.v.st !== 'gone') return true;
    return false;
  },

  /** ⏸: the start screen (paused). */
  touchPause() {
    this.touchPlaying = false;
    this.touchRelease();
    this.listOpen = false;
    if (this.role === 'hider') this.releaseBreaker();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.showStart(true);
  },

  /** The stick and looking round: fingers anywhere on the view (not on a button or a panel). */
  bindTouchView() {
    const T = this.tState;
    const wrap = this.wrap;
    const mine = (e) => {
      const t = e.target;
      if (t === this.canvas) return true;
      return !(t && t.closest && t.closest('button, input, select, textarea, a, label, .rv-slot, .rv-task, .rv-overlay, .rv-chat, .rv-list, .rv-gone-opt, .rv-tree, .rv-hack, .rv-vote, .rv-tccard'));
    };
    wrap.addEventListener('pointerdown', (e) => {
      if (!this.touch && !(e.pointerType === 'mouse' && this.touchPlaying && !this.locked)) return;
      if (e.pointerType === 'mouse' && this.locked) return;
      if (!this.touchLive() || !mine(e)) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      const x = e.clientX - r.left; const y = e.clientY - r.top;
      const lefty = Boolean(this.prefs.lefty);
      const stickSide = lefty ? x > r.width * 0.6 : x < r.width * 0.4;
      const canMove = this.role === 'hider' ? this.status === 'alive' || this.status === 'zombie' : this.role === 'verity'; // (zombie: Infection's: zombiefx.js)
      if (e.pointerType !== 'mouse' && canMove && stickSide && y > r.height * 0.3 && !T.stick) {
        T.stick = { id: e.pointerId, x, y };
        T.stickEl.style.left = `${x}px`; T.stickEl.style.top = `${y}px`;
        T.stickEl.classList.add('on');
      } else if (!T.look) T.look = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 };
      else return;
      try { wrap.setPointerCapture(e.pointerId); } catch { /* (fine) */ }
    });
    wrap.addEventListener('pointermove', (e) => {
      if (T.stick && e.pointerId === T.stick.id) {
        const r = wrap.getBoundingClientRect();
        const R = this.touchSize() * 0.95;
        let dx = e.clientX - r.left - T.stick.x; let dy = e.clientY - r.top - T.stick.y;
        const len = Math.hypot(dx, dy);
        const max = R * 1.45; // (past the ring, a little further: running)
        if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
        T.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const n = Math.min(1, len / R);
        this.touchMove = len > 4 ? [(dx / Math.max(len, 1)) * n, (-dy / Math.max(len, 1)) * n] : [0, 0];
        this.touchPush = len > R * 1.18;
        T.stickEl.classList.toggle('push', this.touchPush);
        return;
      }
      const L = T.look;
      if (!L || e.pointerId !== L.id) return;
      const dx = e.clientX - L.x; const dy = e.clientY - L.y;
      L.x = e.clientX; L.y = e.clientY; L.moved += Math.abs(dx) + Math.abs(dy);
      if (this.dying || this.killing()) return; // (frozen over a kill: seeker.js)
      const vent = this.inVent();
      const s = (this.prefs.tsens || 0.006) * (vent ? 1.6 : this.role === 'hider' ? 1 - this.adsT * 0.55 : 1);
      this.p.yaw -= dx * s;
      this.p.pitch = clamp(this.p.pitch - dy * s * (this.prefs.tinvert ? -1 : 1), vent ? -1.55 : -1.45, vent ? -0.2 : 1.45);
    });
    const end = (e) => {
      if (T.stick && e.pointerId === T.stick.id) {
        T.stick = null; this.touchMove = [0, 0]; this.touchPush = false;
        T.stickEl.classList.remove('on', 'push'); T.knob.style.transform = ''; T.stickEl.style.left = ''; T.stickEl.style.top = '';
      }
      const L = T.look;
      if (L && e.pointerId === L.id) {
        T.look = null;
        // a tap on the view (not a drag): watching someone, it switches who
        if (e.type === 'pointerup' && L.moved < 12 && performance.now() - L.at < 350 && this.role !== 'verity' && this.status !== 'alive' && this.status !== 'zombie' && !this.dying) this.spec++;
      }
    };
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    wrap.addEventListener('lostpointercapture', end);
  },

  /** A button's size (px) by the setting. */
  touchSize() { return TOUCH_SIZES[this.prefs.tsize] || TOUCH_SIZES.m; },

  // ---------------------------------------------------------------- each frame
  updateTouch() {
    const T = this.tState;
    if (!T) return;
    const live = this.touch && this.touchLive() && !this.dying && !this.voteOn; // (voteOn: The Turncoat's vote, its own buttons: turncoatfx.js)
    T.ui.style.display = live ? '' : 'none';
    this.wrap.classList.toggle('tplay', Boolean(this.touch && (this.touchPlaying || this.locked) && this.built));
    document.documentElement.classList.toggle('rv-lock', Boolean(this.touch && this.touchPlaying && !this.destroyed));
    if (!live) { if (T.stick || T.look || T.all.some((b) => b.dataset.down)) this.touchRelease(); return; }
    let sig = `${this.role}|${this.prefs.lefty ? 1 : 0}|${this.touchSize()}|${this.viewW}x${this.viewH}|${T.more ? 1 : 0}|`;
    for (const b of T.all) {
      const on = Boolean(b.def.show()) && (b.def.where !== 'more' || T.more);
      if (!on && b.dataset.down) b.upNow(); // (gone while held: let go of it)
      if (b.style.display !== (on ? '' : 'none')) b.style.display = on ? '' : 'none';
      if (on && b.def.icon) { const ic = b.def.icon(); const s = b.firstChild; if (s.textContent !== ic) s.textContent = ic; }
      sig += on ? '1' : '0';
    }
    // his ability slots (the HUD's own) sit in the rings too: the ones that matter on this floor
    if (this.role === 'verity') {
      for (const [k, slot] of this.slots) {
        const off = (k === 'sabotage' && ((!(this.map && this.map.breakers.length) && this.eventId !== 'cashout') || this.eventId === 'warzone')) || (k === 'special' && slot.style.display === 'none');
        slot.classList.toggle('t-off', off);
        sig += off ? '0' : '1';
      }
    }
    T.chatBtn.classList.toggle('lit', Boolean(this.chatUnread));
    const walk = this.role === 'hider' ? this.status === 'alive' || this.status === 'zombie' : this.role === 'verity' && !this.inVent(); // (a zombie walks: just the stick, no buttons)
    if (T.stickEl.style.display !== (walk ? '' : 'none')) T.stickEl.style.display = walk ? '' : 'none'; // (nothing to walk: up in the vents, or out of the round)
    if (sig !== this.touchSig) { this.touchSig = sig; this.touchLayout(); }
  },

  /**
   * Where everything goes (when what's shown, the size, the side or the window changes). The fire button in the
   * bottom corner of the thumb's side, the rest on quarter-circles round it, nearest first; the stick's home and
   * run/crouch on the other side; small ones along the top right, under the map.
   */
  touchLayout() {
    const T = this.tState;
    const W = this.viewW || this.wrap.clientWidth; const H = this.viewH || this.wrap.clientHeight;
    const cs = getComputedStyle(this.wrap.querySelector('.rv-safe'));
    const safe = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
    const B = this.touchSize(); const F = Math.round(B * 1.45); const g = Math.round(B * 0.16); const m = 18;
    const lefty = Boolean(this.prefs.lefty);
    this.wrap.style.setProperty('--tb', `${B}px`);
    this.wrap.style.setProperty('--tf', `${F}px`);
    const put = (el, cx, cy, size) => { el.style.width = el.style.height = `${size}px`; el.style.transform = `translate(${Math.round(cx - size / 2)}px, ${Math.round(cy - size / 2)}px)`; };
    const shown = (b) => b.style.display !== 'none';
    // the fire button's corner, and the rings
    const C = { x: lefty ? safe.l + m + F / 2 : W - safe.r - m - F / 2, y: H - safe.b - m - F / 2 };
    put(T.fire, C.x, C.y, F);
    const ring = T.all.filter((b) => b.def.where === 'arc' && shown(b));
    if (this.role === 'verity') {
      const order = ['lunge', 'sense', 'form', 'special', 'boxes', 'ghost', 'flicker', 'noclip', 'blackout', 'sabotage'];
      for (const k of order) { const s = this.slots.get(k); if (s && !s.classList.contains('t-off')) ring.push(s); }
    }
    let k = 0; let i = 0; let top = C.y; let lowLeft = C.x - F / 2; // (lowLeft: the rings' left edge near the bottom, for the HUD bar)
    while (i < ring.length) {
      const r = F / 2 + g + B / 2 + k * (B + g);
      const n = Math.max(2, Math.floor((Math.PI / 2) * r / (B + g)) + 1);
      for (let j = 0; j < n && i < ring.length; j++, i++) {
        const a = Math.PI / 2 * (j / (n - 1)); // (0: beside the fire button, toward the middle; π/2: straight above it)
        const cx = C.x + (lefty ? 1 : -1) * Math.cos(a) * r; const cy = C.y - Math.sin(a) * r;
        put(ring[i], cx, cy, B);
        top = Math.min(top, cy - B / 2);
        if (cy + B / 2 > H - safe.b - 96) lowLeft = lefty ? Math.max(lowLeft, cx + B / 2) : Math.min(lowLeft, cx - B / 2);
      }
      k++;
    }
    // too hurt: why, over the rings
    if (this.vbWhy) { this.vbWhy.style.setProperty('--ty', `${Math.max(safe.t + 60, top - 34)}px`); }
    // the stick's home, and run / crouch above it
    const R = B * 0.95;
    const S = { x: lefty ? W - safe.r - m - R * 1.25 : safe.l + m + R * 1.25, y: H - safe.b - m - R * 1.25 };
    this.wrap.style.setProperty('--sx', `${S.x}px`); this.wrap.style.setProperty('--sy', `${S.y}px`); this.wrap.style.setProperty('--sr', `${R}px`);
    const left = T.all.filter((b) => b.def.where === 'left' && shown(b));
    left.forEach((b, j) => put(b, S.x + (lefty ? -1 : 1) * (j - 0.5) * (B + g) * 1.05, S.y - R * 1.25 - g - B / 2 - 8, B));
    // the HUD's bottom bar (meters, what you carry, ammo) between the stick and the rings
    const hb = this.el.hb; const stickEdge = lefty ? S.x - R - 12 : S.x + R + 12; const ringEdge = lefty ? lowLeft + 12 : lowLeft - 12;
    const a0 = Math.min(stickEdge, ringEdge); const a1 = Math.max(stickEdge, ringEdge);
    hb.style.left = `${Math.round(a0)}px`; hb.style.width = `${Math.max(200, Math.round(a1 - a0))}px`;
    // the small ones: a row along the top right (under the map, if it's showing), the ⋯ drawer down from ⋯
    const s = Math.max(46, Math.round(B * 0.8));
    const map = this.el.map; const mapOn = map.offsetWidth > 0 && getComputedStyle(map).display !== 'none';
    const y0 = safe.t + (mapOn ? map.offsetTop + map.offsetHeight + 10 : 12) + s / 2;
    let x = W - safe.r - 12 - s / 2;
    let moreAt = null;
    for (const b of T.all.filter((q) => q.def.where === 'top' && shown(q))) { put(b, x, y0, s); if (b.def.id === 'more') moreAt = x; x -= s + 8; }
    let y = y0 + s + 8;
    for (const b of T.all.filter((q) => q.def.where === 'more' && shown(q))) { put(b, moreAt ?? (W - safe.r - 12 - s / 2), y, s); y += s + 8; }
  },

  // ---------------------------------------------------------------- chat (the room's, inside the game)
  /** The room's chat, over the game (full screen hides the room's own panel). */
  toggleChat(open = !this.chatEl) {
    if (!open) { if (this.chatEl) { const inp = this.chatEl.querySelector('input'); if (inp) inp.blur(); this.chatEl.remove(); this.chatEl = null; } return; }
    const h = this.h;
    this.chatUnread = 0;
    const log = h('div.rv-chat-log');
    const input = h('input.rv-chat-in', { type: 'text', maxLength: 200, placeholder: 'Say something…', enterKeyHint: 'send', autocomplete: 'off' });
    const send = () => { const t = input.value.trim(); if (t) this.ctx.sendChat(t); input.value = ''; };
    const form = h('form.rv-chat-form', { onsubmit: (e) => { e.preventDefault(); send(); } }, input, h('button.rv-chat-send', { type: 'submit' }, 'Send'));
    this.chatEl = h('div.rv-chat', h('div.rv-chat-head', h('span', '💬 Chat'), h('button.rv-chat-x', { type: 'button', onclick: () => this.toggleChat(false) }, '✕')), log, form);
    this.wrap.append(this.chatEl);
    this.drawChat();
  },

  /** A chat line came in (kept: the last 30). */
  onChatLine(m) {
    if (!m) return;
    (this.chatLines || (this.chatLines = [])).push(m);
    if (this.chatLines.length > 30) this.chatLines.shift();
    if (this.chatEl) this.drawChat(); else if (!m.system && m.playerId !== this.ctx.me) this.chatUnread = (this.chatUnread || 0) + 1;
  },

  drawChat() {
    const log = this.chatEl && this.chatEl.querySelector('.rv-chat-log');
    if (!log) return;
    const h = this.h;
    log.replaceChildren(...(this.chatLines || []).slice(-12).map((m) => (m.system
      ? h('div.rv-chat-line.sys', this.ft(String(m.text || '')))
      : h('div.rv-chat-line', h('b', { style: { color: m.color } }, m.name || ''), `: ${m.text || ''}`))));
    log.scrollTop = log.scrollHeight;
  },

  /** Going full screen the first time they tap to begin (where the iPad allows it; a home-screen app already is). */
  touchBegin() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // (sound even with the iPad on silent)
    } catch { /* (older Safari) */ }
    if (this.fsTried || document.fullscreenElement || document.webkitFullscreenElement) return;
    this.fsTried = true;
    if (matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone) return;
    const el = this.root; const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
    if (!req) return; // (an iPhone: no element full screen; the game fills the window instead: .tplay)
    try { const r = req.call(el); if (r && r.catch) r.catch(() => {}); } catch { /* (not allowed: fine) */ }
  },

  touchDestroy() {
    if (this.drawFor) return;
    window.removeEventListener('pointerdown', this.onAnyPointer, true);
    window.removeEventListener('keydown', this.onAnyKey, true);
    document.removeEventListener('gesturestart', this.onGesture);
    document.removeEventListener('gesturechange', this.onGesture);
    document.removeEventListener('pointerlockerror', this.onLockErr);
    document.documentElement.classList.remove('rv-lock');
    if (this.chatEl) this.chatEl.remove();
  },
};
