// Run from Verity — the HUD (mixed into the game class: `this` is the game). Hiders get the bare minimum a person
// with a rifle and a flashlight would know: the time, ammo, blocks, almond water, stamina, battery, how scared they
// are, and his health when they're shooting him. Verity gets a hunter's kit: his abilities and their cooldowns, a
// map of the level (with the breakers, the exit, his ghost, his parcels, the rest of him and every lead), alerts, and
// his health. Which of him he is (vtypes.js) shows on his badge, and on the health bar the hiders see. The start
// screen's guide and key lists, and every key hint, use this player's keys (keys.js; the ⌨️ Keys screen).

import * as M from './engine/maze.js';
import { NADES, HP, WOUND, GUNS, gunOf, LIMB, WEAK, weak, shotsToDown, fireToDown, gunBlocked, accelToDown } from './engine/guns.js';
import { VTYPES, typeOf } from './engine/vtypes.js';
import { NOT_BALL, FROM_BOX } from './forms.js';
import { LEVELS } from './engine/levels.js';
import { EVENTS } from './engine/events.js';
import { store } from '/js/core/net.js';
import { ACTIONS, bindKey, defaultKeys, keysLabel, saveKeys } from './keys.js';
import { openGunsmith } from './gunsmith.js';
import * as AT from './engine/attachments.js';
import { floorLabel, floorOf } from './engine/floors.js';
import { PARTS } from './engine/parts.js';
import { GEAR, gearOf } from './engine/gear.js';

/** His abilities, in the order their buttons go along the bottom (which key does each: keys.js, his side). */
export const ABILITIES = [
  { k: 'lunge', icon: '💨', name: 'Lunge', tip: 'A burst of speed. Anyone your mouth touches is yours.' },
  { k: 'sabotage', icon: '💥', name: 'Smash a breaker', tip: "Get right up to a breaker that's on and tear it out of the wall: it's off again (the lights round it die, and the exit's a breaker further off) until one of them holds their use key on it long enough to fix it (half as long as switching it on). Once a minute, from 30 seconds into the hunt." },
  { k: 'flicker', icon: '💡', name: 'Flicker', tip: 'The lights where you look stutter and die for 14 s. Flashlights there cut out.' },
  { k: 'ghost', icon: '👻', name: 'Ghost', tip: 'Send a ghost of yourself to where you look. It shrieks at whoever it finds and shows them to you.' },
  { k: 'noclip', icon: '🌀', name: 'Noclip', tip: 'Walk through the wall in front of you (you can\'t grab anyone for a moment after).' },
  { k: 'sense', icon: '🧠', name: 'Sense', tip: 'See every one of them through the walls for 4 s. They feel it.' },
  { k: 'blackout', icon: '🔌', name: 'Blackout', tip: 'Every light in the level dies for 20 s.' },
  { k: 'form', icon: '🟡', name: 'Ball form', tip: "Curl up into your ball: faster than they can run, small and hard to hit, but the ball can't grab anyone. Hold it again (0.3 s) to grow back at once. Once you're big, it's 15 s before you can shrink again." },
  { k: 'boxes', icon: '📦', name: 'Parcels', tip: "Fifteen parcels come down all over the level, shaking. Again, right next to one, to climb in: they can't tell which one you're in, unless they shoot it or open it. Click to burst out at someone, or press it again to climb out." },
  { k: 'special', icon: '✨', name: 'Special', tip: "Your type's own trick (Falsity: look like one of them for 15 s; the Lord: 25 copies of you, or send them away)." },
];


const PREFS_KEY = 'bullis.runfromverity.prefs';
/** A graphics preset's name on screen ('lowpower': Low power). */
const qualityName = (q) => (q === 'lowpower' ? 'Low power' : q[0].toUpperCase() + q.slice(1));

export function loadPrefs() {
  const def = { sens: 0.0021, gamma: 1.0, quality: 'auto', voice: true, fov: 74, third: true, bob: 'full', fun: false, tsens: 0.006, tinvert: false, tsize: 'm', lefty: false }; // (fun: 🌈 Fun mode, just for them: fun.js; t…/lefty: playing by touch: touch.js)
  try { return { ...def, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return def; }
}
export function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export const HudMixin = {
  buildDom() {
    const h = this.h;
    this.canvas = h('canvas.rv-canvas', { tabindex: 0 });
    const bar = h('div.rv-bar-fill');
    const el = this.el = {
      loading: h('div.rv-loading', h('div.rv-loading-title', 'RUN FROM VERITY'), h('div.rv-loading-text', 'Noclipping…'), h('div.rv-bar', bar)),
      bar,
      scope: h('div.rv-scope', h('div.rv-scope-cross')),
      cross: h('div.rv-cross', h('i'), h('i'), h('i'), h('i')),
      hit: h('div.rv-hitmark'),
      thru: h('div.rv-hitthru'), // (what a bullet went through on its way: LEFT LEG ▸ HEAD)
      prompt: h('div.rv-prompt'),
      ring: h('div.rv-ring'),
      top: h('div.rv-top', h('div.rv-floor'), h('div.rv-phase'), h('div.rv-time'), h('div.rv-obj'), h('div.rv-event')),
      // his health: three wounds' worth (the carbine takes one a hit; other guns take more, or less)
      boss: h('div.rv-boss', h('div.rv-boss-name', 'VERITY'), h('div.rv-boss-bar', h('div.rv-boss-fill'), h('div.rv-boss-ghost')),
        h('div.rv-boss-limbs', ...['L arm', 'R arm', 'L leg', 'R leg'].map((n) => h('span.rv-limb', { 'data-n': n }, n))), h('div.rv-boss-state')),
      gone: h('div.rv-gone', h('div.rv-gone-top', h('div.rv-gone-title', 'IN THE VENTS'), h('div.rv-gone-t', 'You drop in'), h('div.rv-gone-n')),
        h('div.rv-gone-foot', h('div.rv-gone-t', 'Pick the vent you drop out of'), h('div.rv-gone-opts'), h('div.rv-gone-hint'))),
      feed: h('div.rv-feed'),
      alerts: h('div.rv-alerts'),
      msg: h('div.rv-msg'),
      warn: h('div.rv-warn'),
      subs: h('div.rv-subs'),
      markers: h('div.rv-markers'),
      arrow: h('div.rv-arrow', h('span.rv-arrow-glyph', '➤'), h('span.rv-arrow-text', 'EXIT')),
      hb: h('div.rv-hb'),
      vb: h('div.rv-vb'),
      map: h('canvas.rv-map', { width: 360, height: 360 }),
      bigmap: h('div.rv-bigmap', h('canvas', { width: 900, height: 900 })),
      list: h('div.rv-list'),
      spec: h('div.rv-spec'),
      start: h('div.rv-overlay.rv-start'),
      dead: h('div.rv-overlay.rv-dead'),
      nuke: h('div.rv-nuke', h('div.rv-nuke-k', '☢️ NUKE INCOMING!!!'), h('div.rv-nuke-n', '10'), h('div.rv-nuke-t')),
      held: h('div.rv-held', h('div.rv-held-n'), h('div.rv-held-t')),
      scare: h('div.rv-scare'),
      fade: h('div.rv-fade'),
      lore: h('div.rv-hint'),
      peek: h('div.rv-peek'), // looking out of a parcel's hand hole
      vtype: h('div.rv-vtype', h('span.rv-vtype-icon'), h('span.rv-vtype-name'), h('span.rv-vtype-perk')), // which of him you are
      team: h('div.rv-vteam'), // (more than one of him: the rest, for him)
      funBadge: h('div.rv-fun-badge', { title: 'Fun mode is on: nothing scary' }, '🌈 Fun mode'),
    };
    // hider bottom bar
    this.hb = {
      ammo: h('div.rv-ammo', h('div.rv-gun', h('span.rv-gun-icon'), h('span.rv-gun-name'), h('span.rv-gun-mode')),
        h('div.rv-ammo-row', h('span.rv-ammo-mag', '8'), h('span.rv-ammo-sep', '/'), h('span.rv-ammo-res', '16')),
        h('div.rv-fuel', h('div.rv-fuel-bar', h('div.rv-fuel-fill')), h('div.rv-fuel-text')), h('div.rv-reload', h('div.rv-reload-fill'))), // (rv-fuel: the flamethrower's tank, a gauge not a count)
      inv: h('div.rv-inv', h('span.rv-inv-part'), h('span.rv-inv-brain'), h('span.rv-inv-tnt'), h('span.rv-inv-cash'), h('span.rv-inv-blocks', '📦 ×3'), h('span.rv-inv-water', '🥛 ×0'), h('span.rv-inv-laser', 'LASER')),
      meters: h('div.rv-meters',
        h('div.rv-meter.rv-fear', h('span', '♥'), h('div.rv-meter-bar', h('div.rv-meter-fill')), h('span.rv-fear-word', 'calm')),
        h('div.rv-meter.rv-stam', h('span', '⚡'), h('div.rv-meter-bar', h('div.rv-meter-fill'))),
        h('div.rv-meter.rv-batt', h('span', '🔦'), h('div.rv-meter-bar', h('div.rv-meter-fill')))),
    };
    // your ability (engine/gear.js): its own slot, like his (gearfx.js gearSlot keeps it up to date)
    this.hb.gear = h('div.rv-slot.rv-hslot', { title: 'Your ability' }, h('div.rv-slot-icon', '▫️'), h('div.rv-slot-cd'), h('div.rv-slot-n'), h('div.rv-slot-key', 'H'));
    this.hb.gear.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.role === 'hider') { this.touchGear = true; this.gearKey(true); } });
    this.hb.gear.addEventListener('pointerup', () => { this.touchGear = false; this.gearKey(false); });
    el.hb.append(this.hb.meters, this.hb.inv, this.hb.gear, this.hb.ammo);
    // Verity's abilities
    this.slots = new Map();
    for (const a of ABILITIES) {
      const slot = h('div.rv-slot', { title: `${a.name}: ${a.tip}` }, h('div.rv-slot-icon', a.icon), h('div.rv-slot-cd'), h('div.rv-slot-n'), h('div.rv-slot-key', this.keyHint('verity', a.k)));
      slot.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (this.role !== 'verity') return;
        if (a.k === 'sabotage' && this.eventId === 'cashout') { const S = this.stealPress(null) || this.stealHold; if (S) { const up = () => { S.down = false; window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); }; window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); } return; } // (Cashout: held, it steals: cashoutfx.js)
        if (!this.needsHold(a.k)) { this.useAbility(a.k); return; }
        // (back to his true form: held, like the key: seeker.js updateBackHold)
        const B = this.backHold = { act: a.k, code: null, down: true, t: 0 };
        const up = () => { B.down = false; window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
        window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      });
      this.slots.set(a.k, slot);
      el.vb.append(slot);
    }
    // (too hurt: under a third of his health only his ball and his kill work; why, over the bar: engine/guns.js WEAK)
    this.vbWhy = h('div.rv-vb-why', '🩹 Too hurt: only your ball and your kill till you heal past a third');
    el.vb.append(this.vbWhy);
    this.wrap = h('div.rv',
      this.canvas, el.peek, el.scope, el.cross, el.hit, el.thru, el.prompt, el.ring, el.markers, el.top, el.boss, el.feed, el.alerts, el.arrow, el.warn,
      el.msg, el.subs, el.hb, el.vb, el.vtype, el.team, el.map, el.bigmap, el.list, el.spec, el.scare, el.held, el.gone, el.fade, el.nuke, el.funBadge, el.start, el.dead, el.loading);
    this.root.append(this.wrap);
    this.mapCtx = el.map.getContext('2d');
    this.bigCtx = el.bigmap.querySelector('canvas').getContext('2d');
  },

  /** The keys on his ability buttons (after they've been changed). */
  refreshSlotKeys() {
    for (const a of ABILITIES) { const slot = this.slots.get(a.k); if (slot) this.setText(slot.querySelector('.rv-slot-key'), this.keyHint('verity', a.k)); }
  },

  fatal(text) {
    this.el.loading.querySelector('.rv-loading-text').textContent = text;
    this.el.loading.querySelector('.rv-bar').style.display = 'none';
    this.el.loading.style.display = '';
  },

  progress(text, f) {
    this.el.loading.querySelector('.rv-loading-text').textContent = text;
    this.el.bar.style.width = `${Math.round(f * 100)}%`;
  },

  setText(node, text) { text = this.ft(text); if (node.textContent !== text) node.textContent = text; }, // (ft: Fun mode's words, fun.js)

  // ------------------------------------------------------------- overlays
  showStart(paused, keep = false) {
    if (this.drawFor) return; // (a helper's frame draws only the 3D world: helpfx.js)
    const h = this.h;
    this.startPaused = paused;
    if (!keep) { this.menu = null; this.stopBind(); } // (a fresh start screen: its card, not a menu left open)
    const k = (key, what) => h('div.rv-key', h('span.kbd', key), h('span', what));
    const hk = (id) => this.keyHint('hider', id); const vk = (id) => this.keyHint('verity', id); // (this player's keys: keys.js)
    const use = hk('use');
    const s = this.state || {};
    const role = this.role || s.role;
    const gamma = h('input', { type: 'range', min: 0.7, max: 1.8, step: 0.05, value: this.prefs.gamma, oninput: (e) => { this.prefs.gamma = Number(e.target.value); this.save(); } });
    const sens = h('input', { type: 'range', min: 0.0006, max: 0.005, step: 0.0001, value: this.prefs.sens, oninput: (e) => { this.prefs.sens = Number(e.target.value); this.save(); } });
    const mins = s.endsAt && s.huntAt ? mmss(s.endsAt - s.huntAt) : '7:00';
    if (role === 'verity' && s.vForced && !this.forcedTold) { this.forcedTold = true; const FT = typeOf(this.v && this.v.type); this.message(`${FT.icon} You're ${FT.name} this round.`, 4200, 'good'); }
    const verityName = this.verityNames();
    const many = (s.veritys || []).length > 1;
    const T = typeOf(this.v && this.v.type);
    const types = new Set((s.veritys || []).map((v) => v.type).filter((t) => t && t !== 'verity')); // (the others there are this round)
    const lvId = this.floorLevel || this.levelId || (s.mapOpts && s.mapOpts.level);
    const lv0 = LEVELS[lvId] || LEVELS.level0; // (floor 2: the warehouse)
    const lv = this.fun && this.funLevel(lv0.id) ? { ...lv0, ...this.funLevel(lv0.id) } : lv0; // (🌈 Fun mode tells it its own way)
    const floors = s.plan && s.plan.length > 1; // (a three-floor run: engine/floors.js)
    const F = floorOf(s.floorId); const top = floors ? floorOf(s.plan[s.plan.length - 1]).n : 1;
    const where = `${lv.floorOnly ? lv.name : `Level ${lv.num} · ${lv.name}`}${floors ? ` · 🛗 ${floorLabel(s.floorId, s.plan)}` : ''}`;
    const lift = Boolean(this.map && this.map.exit && this.map.exit.lift) && s.floorId !== 'parts'; // (floor 1's: the breakers power it)
    const parts = s.floorId === 'parts'; // (floor 2: the warehouse, the elevator's parts)
    const need = parts ? 0 : (s.breakersNeed ?? 3);
    const partList = ((s.parts && s.parts.need) || []).map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(', ');
    let title; let sub; let lore; let goal; let keys;
    if (role === 'verity') {
      title = `YOU ARE ${T.short}`;
      sub = paused ? `Paused · ${where}` : where;
      lore = lv.loreHim;
      const others = (s.veritys || []).filter((v) => v.i !== this.myI);
      const team = others.length ? ` You're not alone: ${this.verityNames(others)} ${others.length === 1 ? 'is' : 'are'} hunting too.` : '';
      if (floors && lift) goal = `Eat their brains before they all get in the elevator. ${need ? `${need} breaker${need === 1 ? '' : 's'} power${need === 1 ? 's' : ''} it: guard them.` : 'It works once you\'re hunting.'} Anyone you eat before it leaves is one of you on the floors above (it goes when every one of them still alive is inside: get in its doorway and it can't).${team}`;
      else if (parts) goal = `${F.title} of ${top}: the warehouse. ${F.him} Their elevator needs ${partList || 'nothing'}: the parts are on your map (🔧). Eat them all before ${mins} is up, or the elevator takes them up to the nuke.${this.turnedHere() ? ' You were one of them till the elevator left without you.' : ''}${team}`;
      else if (floors) goal = `${F.title} of ${top}. ${F.him} Eat them all before ${mins} is up.${this.turnedHere() ? ' You were one of them till the elevator left without you.' : ''}${team}`;
      else goal = `Eat their brains. All of them, before ${mins} is up.${need ? ` They need ${need} breaker${need === 1 ? '' : 's'} to open the exit: guard them.` : ''}${team}`;
      const vb = this.binds.verity; const what = Object.fromEntries(ACTIONS.verity.map(([id, label]) => [id, label]));
      keys = this.touch
        ? h('div.rv-keys', k('Left stick', 'Crawl (bottom left: put your thumb down anywhere there)'), k('Drag', 'Look (anywhere else)'), k('✋', 'Grab (or 💥 burst out of a parcel)'),
          ...['lunge', 'sense', 'form', 'special', 'boxes', 'ghost', 'flicker', 'noclip', 'blackout', 'sabotage'].map((id) => k(vk(id), what[id])), k('🗺️', 'Big map'), k('📋', "Who's left and your missions"), k('💬', 'Chat'), k('⋯', 'Taunt 😈, camera 🎥'), k('⏸', 'Pause'))
        : h('div.rv-keys', k(this.moveKeys('verity'), 'Crawl'), k('Mouse', 'Look'), k('Click', 'Grab'),
          ...['lunge', 'sabotage', 'flicker', 'ghost', 'noclip', 'sense', 'blackout', 'form', 'boxes', ...(T.special ? ['special'] : []), 'taunt', 'camera', 'map', 'list'].map((id) => k(keysLabel(vb[id]), what[id])));
    } else if (role === 'hider') {
      title = 'RUN FROM VERITY';
      sub = paused ? `Paused · ${where}` : where;
      lore = lv.lore;
      const is = many ? `There are ${(s.veritys || []).length} of him: ${verityName}.` : `Verity is ${verityName}.`;
      if (floors && lift) goal = `${need ? `Switch on ${need} breaker${need === 1 ? '' : 's'} to power the elevator.` : 'The elevator works once he\'s hunting.'} When every one of you still alive is inside, it takes you up to floor ${top}, where the nuke is (it isn't safe in there: he can still get you). Anyone he's eaten by then is one of him from then on. If the time runs out first, it comes for you anyway. ${is}`;
      else if (parts) goal = `${F.title} of ${top}: the elevator broke down at a warehouse. Pry its doors open (hold ${use} on them, together if you can), then find what it needs out in the dark: ${partList || 'nothing'}. Their tags blink and chirp: listen for them. Carry each one back (one at a time: it slows you down) and hold ${use} on the panel at the back of the car to fit it. Then everyone in, and press its button. Or survive ${mins}. ${is}`;
      else if (floors) goal = `${F.goal} Or survive ${mins}. ${is}`;
      else goal = need ? `Switch on ${need} breaker${need === 1 ? '' : 's'} and get out through the exit, or survive ${mins}. ${is}` : `There's no way out. Survive ${mins}. ${is}`;
      const hb = this.binds.hider; const what = Object.fromEntries(ACTIONS.hider.map(([id, label]) => [id, label]));
      keys = this.touch
        ? h('div.rv-keys', k('Left stick', 'Walk (push past the ring to run)'), k('Drag', 'Look (anywhere else)'), k(this.myGun().icon || '🔫', this.myGun().mode === 'flame' ? 'Spray (hold it: it burns for as long as you do)' : 'Shoot (hold for an automatic)'), k('🎯', 'Aim (on / off)'), k('✋', 'Use (hold it on a breaker, a door, the button)'),
          k('🔄', 'Reload'), k('📦', 'Block (then the big button puts it down)'), k(this.gearDef().icon, 'Your ability (hold it for the laptop)'), k('🤲', 'Pick up / put down an object (🤾 throws it)'), k('🧨', 'TNT'), k('📤', 'Put a part down'), k('👊', 'Punch (when he\'s close)'), k('🔦', 'Flashlight'), k('🥛', 'Drink'), k('🏃', 'Run (on / off)'), k('🧎', 'Crouch'), k('📋', "Who's left and your missions"), k('💬', 'Chat'), k('⋯', 'Laser 🔴, ping 📍'), k('⏸', 'Pause'))
        : h('div.rv-keys', k(this.moveKeys('hider'), 'Walk'), k('Mouse', 'Look'), k(keysLabel(hb.run), 'Run'), k(`${keysLabel(hb.crouch)} / ${keysLabel(hb.crouchHold)}`, 'Crouch'),
          k(['flame', 'accel'].includes(this.myGun().mode) ? 'Hold click' : 'Click', this.myGun().mode === 'flame' ? 'Spray fire (for as long as it\'s held)' : this.myGun().mode === 'accel' ? 'Wind up, then beam (hold it)' : 'Shoot'), k(keysLabel(hb.aim), 'Aim (hold)'), k(keysLabel(hb.getup), 'Get up when he swats you (mash)'),
          ...['reload', 'laser', 'flash', 'block', 'use', 'drink', 'tnt', 'gear', ...(this.myGear().id === 'nvg' ? ['nvg'] : []), 'ping', 'list'].map((id) => k(keysLabel(hb[id]), what[id])));
    } else {
      title = 'RUN FROM VERITY';
      sub = 'Watching';
      lore = `You're watching this round. ${this.tapWord(false)} to switch who you're watching.`;
      goal = '';
      keys = h('div.rv-keys', k(this.touch ? 'Tap the view' : 'Click', 'Watch someone else'));
    }
    // The start screen is short (the owner's ask): the Event, the level, your role, what you bring (to look at: it's
    // changed in the lobby), ❓ Help, Click to begin and ⛶ Fullscreen, ⌨️ Keybinds. Everything else is in the Help
    // menu's tabs (startMenu): this round, how to play, your gun and ability (or which of him), settings.
    const ev = this.eventInfo();
    const playing = role === 'hider' || role === 'verity';
    const roleText = role === 'verity' ? (T.id === 'verity' ? '🫥 Verity' : `${T.icon} ${T.name} (Verity)`) : role === 'hider' ? '🫣 Hiding' : '👀 Watching';
    const S = { round: [], how: [], gear: [], settings: [] };
    S.round.push(h('div.rv-sub', { style: { '--lv': lv.color } }, h('span.rv-sub-icon', lv.icon), ' ', sub));
    if (ev && playing) {
      S.round.push(h('div.rv-event-card', { style: { '--ev': ev.color } },
        h('div.rv-event-kicker', "This round's Event"),
        h('div.rv-event-name', `${ev.icon} ${ev.name}`),
        h('p', role === 'verity' ? ev.him : ev.text)));
      if (this.eventId === 'warzone') S.round.push(this.warHelp(role)); // (the whole of the rules, with the numbers: warzonefx.js)
    }
    S.round.push(h('p.rv-lore', lore), goal && h('div.rv-goal', goal));
    const card = (
      role === 'hider' && (many || types.size > 0) && h('div.rv-rules.rv-rules-types',
        many && h('div', `🫥 There's more than one of him this round (two once enough of you are playing). They hunt together: smashing a breaker, the blackout and the parcels are theirs to share, and the nuke has a warhead for each.`),
        types.has('lovity') && h('div', `${VTYPES.lovity.icon} Lovity: about a third of the bullets that would hit her just don't (they turn into little hearts). Keep shooting.`),
        types.has('falsity') && h('div', `${VTYPES.falsity.icon} Falsity can look like one of you for 15 s, name and all. If a friend's acting strange (or is somewhere they can't be), shoot them: it doesn't hurt a real friend, it's the end of his disguise, and it hurts him a quarter more than usual (wherever it lands).`),
        types.has('baby') && h('div', `${VTYPES.baby.icon} Baby Verity is about half his size and quicker than him: low down and hard to hit. But he's fragile: every hit on him counts half again as much. Aim low.`),
        types.has('cruelty') && h('div', `${VTYPES.cruelty.icon} Cruelty is a little slower than him, but more frightening, and pins and eats in three-quarters of the time: shoot him off a friend fast.`),
        types.has('obesity') && h('div', `${VTYPES.obesity.icon} Obesity is slow, but he jumps: when he lands, every wall within 10 m of him comes down and he lands on anyone within 5 m of him: they're dead (and he swallows you in a moment). When you hear him heave himself up, get away from him.`),
        types.has('lord') && h('div', `${VTYPES.lord.icon} Lord Verity walks straight through the walls (they come down), and half of every hit doesn't count. He can call 25 copies of himself: they're harmless, and a bullet pops one.`)));
    S.round.push(card, h('p.rv-hint', '🎧 Headphones on, lights off. You will hear him before you see him.'));
    S.how.push(
      role === 'hider' && h('div.rv-rules',
        h('div', `🔫 Every part of him takes it, by where it lands: his head the most (${shotsToDown('carbine').head} carbine headshots put him down), his torso half as much (${shotsToDown('carbine').body} to the torso), an arm or a leg a little, but it goes limp: he's much slower till it grows back (15 s). (More with a bigger team; your gun's card says how many for it.) Then he's gone for a while, up in the vents in the ceiling (the grates), and drops out of one somewhere else. A bullet goes through an arm, a leg or his torso and on into whatever of him is behind (a leg, then his head), a bit weaker for each (the sniper's doesn't slow down); his head stops it. Under a third of his health he's too hurt for his tricks (only his ball and his kill work) till he heals. Wounds heal if you leave him alone, and you don't have many rounds. If he pins a friend, shoot him off them: put him down before he's finished eating and they're free.`),
        h('div', '👁️ He can only take you when all of him is in plain view: never through a wall or round a corner. When he noclips through a wall, you get a moment to shoot or run.'),
        this.myGun().mode === 'accel' && h('div', `⚡ Your Accelerator (winter only) works like the tower in Tower Defense Simulator: hold the trigger for ${+(this.myGun().accel.windMs / 1000).toFixed(1)} s to wind it up (you can't run or aim while it does, and letting go resets it), then a beam of plasma runs for ${(this.myGun().accel.burstMs / 1000).toFixed(1)} s while you keep holding, locking onto his body if he's near where you aim and in sight. It only ever hurts his body, never a limb or his head: ${accelToDown(this.myGun()).toFixed(1)} s of beam puts him down. Then it cools for ${+(this.myGun().accel.coolMs / 1000).toFixed(1)} s. The Gunsmith's Energy core has five levels, bought in order ($2,000, $6,000, $9,500, the Supercharger at $24,500, $43,500), like the tower's upgrades: a longer reach and faster ticks, a quicker wind-up (3.2 s, then 2 s, then 1.5 s), a stronger beam (130% of his health from Level 3), and at Level 5 a 4 s cooldown and purple trim. It runs on a battery (the bar under the gauge): winding up and the beam drain it fast, about two whole bursts a round at Level 0 and three times as long at Level 5; it doesn't recharge during the round, and flat, it's dead till the next one.`),
        this.myGun().mode === 'flame' && h('div', `🔥 Your flamethrower sprays while the trigger's held: ${fireToDown('flamer').head} s of fire up close with his head in it puts him down, ${fireToDown('flamer').body} s on his torso (much longer at the far end, ${this.myGun().reach} m off). He burns for ${this.myGun().flame.burnMs / 1000} s after and can't heal while he does. Walls, blocks, doors and objects stop it. The gauge is your tank (${fireToDown('flamer').tank} s); ${this.keyHint('hider', 'reload')} swaps it, slowly. No running while it's going, and he hears the roar from far off.`),
        h('div', `🧠 Put him down and the brains he's eaten fall out. Pick one up (${use}), carry it back to its owner's body and hold ${use} there: they're back. If he walks over it first, it's his again.`),
        floors && h('div', `🛗 Three floors. On floor 1 the breakers power the elevator; it goes up when every one of you still alive is inside, and it isn't safe in there (he can walk in, reach in, and he won't let its doors close on him). Anyone he's eaten when it leaves is one of him on the floors above (they come up the stairs, a little after the rest of him). On the way up it breaks down at floor 2, a dark warehouse: pry its doors open, bring back the parts it needs and fit them, then all of you in and press its button. On floor 3 you come out with your gun loaded, and there's the nuke, and nothing else: set it off and you've won. Each floor has its own clock; if floor 1's runs out, the elevator comes for you anyway (and waits a minute), and so it does on floor 2 if you've fixed it.`),
        parts && h('div', `🔧 Floor 2: the parts are hidden all over the warehouse, against the walls and the racks, in the dark. Each one's tag blinks amber and chirps every few seconds: follow the sound. You carry one at a time, more slowly (a heavy one, more slowly still), and everyone sees it in your arms; ${this.keyHint('hider', 'drop')} puts it down. Eaten carrying one, it drops where you fell. Hold ${use} on the panel at the back of the car to fit it.`),
        need > 0 && !parts && h('div', `🔌 Lost? Follow the cables from the ${lift ? 'elevator' : 'exit'}: pulses of light run along them toward the breakers that are still off. They keep to the corridors, but here and there they cut through a wall (a steel plate where they go in, and another where they come out): go round.`),
        need > 0 && h('div', `💥 Once a minute (but never in the first 30 seconds of the hunt) he can smash a breaker that's on: it goes off again (the lights round it die, and the exit's a breaker further off), sparking, until one of you holds ${use} on it to fix it (half as long as switching it on).`),
        h('div', '🖐️ While he\'s got someone, don\'t crowd him: anyone else in his reach gets swatted away by one of his other limbs and stunned for 5 s. Shoot him off them from further back (a limb you\'ve shot out can\'t swat).'),
        this.map && this.map.vault && h('div', `☢️ There's a nuke vault on this level. Its ${this.map.vault.switches.length} switch${this.map.vault.switches.length === 1 ? '' : 'es'} (red boxes, one for each of you) are hidden: no cables lead to them. With them all on, hold ${use} on the vault's door for 10 seconds to open it (walk off or get grabbed and it starts over). The button inside needs half of you (rounded up; bots count, and they come to help) holding ${use} on it at once for 5 seconds. Ten seconds later the blast flattens most of the level: he's gone for good, and so is anyone close to him, so stay away from him.`),
        h('div', '📦 Blocks wall off a corridor. He tears through them, but it costs him.'),
        h('div', `🪑 Objects lie about everywhere (boxes, chairs, crates, drums…): you can't walk through them, but he walks right over them. ${this.keyHint('hider', 'grab')} picks one up (one at a time: you're slower, and your hands are full: no shooting, breakers or doors till you put it down) and ${this.keyHint('hider', 'grab')} again puts it down where the ghost shows (green: it fits). ${this.keyHint('hider', 'toss')} or a click throws it: it lands and stays, cracked, and a second throw breaks it. One that hits him makes him stumble for a moment. Bullets stop at them and break them (bigger ones take more). Close a corridor or a doorway with them (so nobody could squeeze through) and it's a barricade: he can't walk over it, he has to smash his way through. Broken ones don't come back.`),
        h('div', '🟡 Sometimes he\'s his ball: faster than you can run, small, hard to hit, but it can\'t grab you. It grows back into him in a second.'),
        h('div', `📫 When his parcels come down, any one of them could be him. Shoot one (an empty one just bursts: that round's gone) or walk up and open it with ${use} (and he hears where you are).`),
        h('div', '⏳ Stay in one place too long and he feels it. Lights matter: in the dark he can barely see you, but your flashlight and laser give you away.'),
        h('div', `🎯 Missions: your three are on the lobby's panel, and here while you hold ${this.keyHint('hider', 'list')} (under who's left), with how far along you are. Each pays a lot ($300 easy to $2,500 elite) the moment it's done (or as the round ends, if it's about how it ended), and a new one takes its place. On your own with only bots, everything counts half.`),
        h('div', `🧬 Upgrade Development (in the lobby, between rounds): one tree of everything you can buy, and where you pick what you bring (click one you own: Use this), guns, Verity types, abilities and upgrades to each (faster reloads, less kick, ammo pouches, more charges, longer effects, and rare ★ ones at the tips). Each needs the one before it; they're small steps, always on from your next round. From $250.`),
        h('div', `⭐ Abilities: one each, beside your gun (unlocked and picked in Upgrade Development, five lines of three). 🎒 Bullet Excess: ammo boxes give half as much again (you start with fewer spare rounds). 🧱 Barricade Kit: your blocks hold him three times as long (you start with one fewer). ⏩ Quick Reload: ${this.keyHint('hider', 'gear')} slams a full magazine in (40 s cooldown). 🔇 Silencer: he never hears your shots or learns where they came from (they don't go through him). 📡 Motion Tracker: every 15 s, any of him within 20 m shows through walls, but it beeps and he can hear that (${this.keyHint('hider', 'gear')} off and on). 🥽 Night vision: ${this.keyHint('hider', 'nvg')}, green and bright, on your flashlight's batteries (twice as fast). 🩹 Med Kit: bring people back twice as fast; once a floor, ${this.keyHint('hider', 'gear')} gets you straight up from his swat (and he can take you straight away). 📫 Verity 2: hide in his empty parcels (${this.keyHint('hider', 'gear')} in and out): he can't see you in there, but he can tear one open (then run: you've 3 s before he can take you). 📢 Noisemaker: two a floor, thrown; running and gunshots where it lands, for 8 s (he crushes it if he gets there). 🌟 Flashbangs: three a round, thrown; anyone looking at it goes white (him for 8.5 s, you for 5: look away). 🔧 Toolkit: breakers, switches, the vault door, prying and fitting go 60% faster, but he hears the clatter within 18 m. 💻 Hacker Laptop: hold ${this.keyHint('hider', 'gear')} and break in (you're stuck at it, and he can tell roughly where while it's open): every light on, or a breaker all the way on (one hack a floor between all of you). 💉 Adrenaline Shot: once a floor, 6 s of running a third faster that never tires you, then 8 s of crash (slow, no running). 🛡️ Riot Shield: up, it takes his first grab and throws him back, stunned, and winds you for a moment (slow, and no shooting while it's up; one a round). 🫧 Invisibility: seven seconds he can't see you, once a floor (he can still hear your footsteps; shooting ends it).`)),
    );
    const eqGun = ((store.state.wallet || {}).equip || {}).runfromverity;
    const gunNow = GUNS[(this.mine && this.mine.gun) || (gunBlocked(store.state.wallet, eqGun) ? 'carbine' : eqGun)] || GUNS.carbine;
    S.gear.push(
      role === 'hider' && h('div.rv-gear-card', { style: { '--vt': '#e3c55a' } }, h('div.rv-type-kicker', 'Your gun'), h('div.rv-type-name', `${gunNow.icon} ${gunNow.name}`), h('p', gunNow.blurb || ''),
        (() => { const g = this.myGun(); const k = g.kit; const on = k ? AT.slotsOf(g.id).filter((sl) => k[sl] !== AT.factoryOf(g.id, sl)) : []; return on.length ? h('p.rv-type-key', `🔧 On it: ${on.map((sl) => AT.partName(g.id, sl, k[sl])).join(', ')}.`) : null; })(),
        h('p.rv-hint', '🔧 The Gunsmith (click your gun on the start card, or the 🔧 by your gun in the lobby): your gun on a workbench, to turn round and fit with parts, each bought per gun and each a trade-off: optic (closer, but slower to come up), laser (green: seen further; faint: only you see it), magazine (more rounds, slower to change), muzzle (a suppressor halves how far he hears you, but it\'s long and heavy), grip, stock and finish. Try a part on before you buy it. While you hide at the start, a change is on your gun at once; after that, from your next round.')),
      role === 'hider' && this.gearCard(),
      role === 'verity' && h('div.rv-type-card', { style: { '--vt': T.color } },
        h('div.rv-type-kicker', s.vForced ? 'Which of him you are this time' : 'Which of him you are'),
        h('div.rv-type-name', `${T.icon} ${T.name}`),
        h('p', T.blurb),
        T.special && h('p.rv-type-key', `${vk('special')}: ${T.special === 'disguise' ? 'look like one of them for 15 s (their name over your head and all). Click, lunge or smash something and you\'re yourself again; a bullet in you ends it too, and hurts a quarter more.' : T.special === 'jump' ? 'jump. When you come down, every wall within 5 m comes down too (not the outside wall, or one with a breaker or a switch on it), and you land on anyone in it: they\'re yours. Not as your ball.' : 'call 25 copies of yourself all over the level (they only wander, but nobody can tell); again to send them away.'}`),
        many && h('p.rv-type-key', '🫥 There\'s more than one of you: you share smashing a breaker, the blackout and the parcels (one of you using it uses it up for all of you), and you see each other on your maps.')),
      playing && h('p.rv-hint', s.vForced && role === 'verity' ? 'Staff made you this one this round.' : 'Unlock and pick what you bring in 🧬 Upgrade Development, in the lobby between rounds.'),
    );
    S.how.push(
      role === 'verity' && h('div.rv-rules',
        h('div', '🧠 Click on someone to pin them. All of you has to be in their plain view (no reaching through walls or round corners), and coming out of a noclip you need a moment first. Till you\'ve finished eating them you can\'t move or turn, and every bullet counts: their friends can shoot you off them right up to the last bite.'),
        h('div', `📦 Walk into their boxes to tear through them. 🔫 Every bullet hurts: your head the most (${shotsToDown('carbine').head} carbine headshots put you down, and you're out of the game for a while), your torso half as much, an arm or a leg a little, but it goes limp and slows you right down till it grows back (15 s). A bullet goes through an arm, a leg or your torso into whatever's behind (your head, too). 🩹 Under a third of your health you're too hurt for your tricks: only your ball and your kill work till you heal (keep out of their sight a while, or eat). Don't walk down their sightlines: stalk them. Put down, you're up in the vents: pick one of three to drop out of (click it, or 1, 2, 3) and watch through its grate till you drop.`),
        need > 0 && h('div', `💥 ${vk('sabotage')} smashes a breaker that's on, once a minute (the first 30 seconds into the hunt): get right up to it. It goes off again (the lights round it die, and the exit's a breaker further off) until one of them holds their use key on it long enough to fix it. Best when they're one breaker off the exit.`),
        h('div', '🧠 Put down, the brains you\'ve eaten fall out of you, and they can carry them back to bring their friends back. Walk over one to take it back; eat whoever\'s carrying one and you get both.'),
        h('div', `🟡 ${vk('form')} curls you up into your ball: faster than they can run and hard to hit, but the ball can't grab anyone (or smash a breaker). ${vk('form')} again and you grow back right away; once you're big, it's 15 s before you can shrink again.`),
        h('div', `📫 ${vk('boxes')} sends for fifteen parcels, all over the level. ${vk('boxes')} right next to one and you climb in: they can't tell which one you're in unless they shoot it or open it. Click to burst out at whoever comes close.`),
        floors && h('div', `🛗 Three floors. On floor 1 the breakers power the elevator (🛗 on your map): once every one of them still alive is in it, the doors close and it takes them up. While you're in its doorway (or anyone's pinned) it can't go. Everyone you eat before it leaves is one of you on the floors above (they come up the stairs, a little after the rest of you). On the way up their elevator breaks down at floor 2, a dark warehouse: they need parts for it from all over (🔧 on your map), and they bring them back to it one at a time, slowly, clanking. Watch the elevator. On floor 3 there's the nuke: if they set it off, you're all gone. (With more of you than of them up there, each of you goes down sooner.)`),
        h('div', '🗺️ Your map shows the breakers, the exit, your parcels, and everything you hear: gunshots, screams, breakers, anyone who stays still too long.'),
        h('div', '🪑 You walk over the objects lying about (they can\'t). But objects they pile up across a corridor or a doorway, so nobody could squeeze through, are a barricade: you can\'t walk over that. Click to smash through (your swat, a landing, blasts break them too). Something thrown at you makes you stumble for a moment.'),
        h('div', `🎯 Missions: hold ${this.keyHint('verity', 'list')} to see your three (some are for playing him: eat brains, pin, swat, smash, win). Each pays a lot the moment it's done (or as the round ends), and a new one takes its place.`),
        h('div', '🧬 Upgrade Development (in the lobby, between rounds) has the types and upgrades for playing him: Sense for longer, further and sooner, a faster ball and crawl, a longer, quicker, harder lunge, a firmer grip, your tricks sooner and longer, more parcels, and rare ★ ones at the tips. Small steps, always on from your next round.'),
        h('div', '🖐️ While you\'ve got someone pinned, anyone else who comes within your reach is swatted away by one of your other limbs and stunned for 5 s (if that limb still works).'),
        this.map && this.map.vault && h('div', '☢️ There\'s a nuke vault (☢ on your map), and its red switches. If they switch them all on, hold its door open and enough of them press the button together, you\'re gone for good ten seconds later (and so is anyone right by you). Guard it.'),
        h('div', '⭐ Their abilities: a 🌟 flashbang blinds you for 8.5 s if you\'re looking at it when it goes off; a 🛡️ riot shield takes your first grab and throws you back, stunned for a moment; 📫 one of them could be curled up in any of your parcels (click one to tear it open: they tumble out at your feet, with a few seconds to run before you can take them); 🫧 one who\'s invisible only shimmers right up close (you can still hear them run, and Sense shows them); 🔇 silenced shots still hurt, but nothing says where from; 💻 a hacker\'s laptop can turn every light on, or put a breaker all the way on (you can smash that one straight away): while one\'s open you\'re told roughly where (on your map, every few seconds). 📡 A motion tracker shows them you through walls every 15 s, but its beep shows you them (within 14 m). 📢 Gunshots that never move could be a noisemaker (walk up to it and you crush it). 🔧 Tools clattering on your map: someone at a breaker with a toolkit, fast. 🧱 Some of their blocks are braced: three times as long to tear through. 💉 One who suddenly outruns you will crash a few seconds later.')),
      // (helper computers: helpfx.js)
      this.ctx.help && h('div.rv-rules', h('div', '🖥️ A slow computer can have a faster one in the room draw the game for it, sent over the Wi-Fi (its player says yes first, and can change it in Settings → Help slower computers). Your HUD, sounds and moves stay here, so it plays the same; if the picture lags it switches back by itself. Settings → Helper computer turns it off. A hider\'s game is never drawn by a computer playing Verity, or the other way round.')),
      (this.touch || this.touchDevice) && h('div.rv-rules', h('div', '📱 Playing on an iPad: hold it sideways. Left thumb: put it down anywhere in the bottom-left to walk (push past the ring to run). Right thumb: drag anywhere else to look, and the buttons in the corner (only the ones you can use right now show up). Two fingers at once work: walk, look and shoot together. ⏸ pauses, 📋 shows who\'s left and your missions, 💬 is the chat. Settings has the look speed, invert, button size and left-handed (the sides swap). Tap ⛶ Fullscreen, or add the site to your Home Screen (Share → Add to Home Screen) and it opens with no browser bars: sign in to your account there, because a Home Screen app keeps its own storage (your money is on your account, not the browser). A keyboard or trackpad works too: whichever you use last.')),
      h('div.rv-menu-k', this.touch ? 'Touch controls' : 'Keys'), keys,
    );
    S.settings.push(
      h('div.rv-prefs',
        h('label', 'Brightness', gamma),
        !this.touch && h('label', 'Mouse sensitivity', sens),
        // (playing by touch: touch.js)
        (this.touch || this.touchDevice) && h('label', 'Look speed (touch)', h('input', { type: 'range', min: 0.002, max: 0.014, step: 0.0005, value: this.prefs.tsens, oninput: (e) => { this.prefs.tsens = Number(e.target.value); this.save(); } })),
        (this.touch || this.touchDevice) && h('label', 'Invert look', h('select', { onchange: (e) => { this.prefs.tinvert = e.target.value === 'on'; this.save(); } },
          [['off', 'Off: drag up to look up'], ['on', 'On: drag down to look up']].map(([v, l]) => h('option', { value: v, selected: Boolean(this.prefs.tinvert) === (v === 'on') }, l)))),
        (this.touch || this.touchDevice) && h('label', 'Button size', h('select', { onchange: (e) => { this.prefs.tsize = e.target.value; this.save(); this.touchSig = ''; } },
          [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.tsize || 'm') === v }, l)))),
        (this.touch || this.touchDevice) && h('label', 'Buttons for', h('select', { onchange: (e) => { this.prefs.lefty = e.target.value === 'left'; this.save(); this.touchSig = ''; } },
          [['right', 'Right hand (stick on the left)'], ['left', 'Left hand (stick on the right)']].map(([v, l]) => h('option', { value: v, selected: Boolean(this.prefs.lefty) === (v === 'left') }, l)))),
        h('label', 'Graphics', h('select', {
          onchange: (e) => { this.prefs.quality = e.target.value; this.save(); this.applyQuality(); },
        }, ['auto', 'high', 'medium', 'low', 'lowpower'].map((q) => h('option', { value: q, selected: this.prefs.quality === q }, q === 'auto' ? `Auto (${qualityName(this.qualityNow || 'high')})` : qualityName(q))))),
        // (helper computers: a faster computer may draw this game for a slow one: helpfx.js, /js/core/helping.js)
        this.ctx.help && this.ctx.help.can() && h('label', 'Helper computer', h('select', {
          title: 'When this computer is slow, a faster one in the room can draw your game and stream it here (your HUD, sounds and moves stay on this computer). Off: always draw it here.',
          onchange: (e) => this.ctx.help.setWanted(e.target.value === 'on'),
        }, [['on', this.stream && this.stream.live ? `On (${this.stream.helper} is drawing)` : 'On when this computer is slow'], ['off', 'Off: always draw it here']].map(([v, l]) => h('option', { value: v, selected: this.ctx.help.wanted() === (v === 'on') }, l)))),
        this.ctx.help && this.ctx.help.canHelp && this.ctx.help.canHelp() && h('label', 'Help slower computers', h('select', {
          title: 'Let this computer draw the game for a slower one in the room and stream it to them over the Wi-Fi. It uses some of this computer\'s power and network.',
          onchange: (e) => this.ctx.help.setHelping(e.target.value === 'on'),
        }, [['on', 'Yes'], ['off', 'No']].map(([v, l]) => h('option', { value: v, selected: this.ctx.help.helping() === (v === 'on') }, l)))),
        h('label', 'His voice', h('select', {
          onchange: (e) => { this.prefs.voice = e.target.value === 'on'; this.save(); this.voice.enabled = this.prefs.voice; if (!this.prefs.voice) this.voice.stop(); },
        }, [['on', 'Spoken + subtitles'], ['off', 'Subtitles only']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.voice !== false) === (v === 'on') }, l)))),
        role === 'hider' && h('label', 'Head bob', h('select', {
          onchange: (e) => { this.prefs.bob = e.target.value; this.save(); },
        }, [['full', 'Full'], ['subtle', 'Subtle'], ['off', 'Off']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.bob || 'full') === v }, l)))),
        h('label', '🌈 Fun mode', h('select', {
          title: 'Nothing scary: bright, a friendly Verity, cheerful sounds, no jump scares. Only for you (it plays the same).',
          onchange: (e) => { this.prefs.fun = e.target.value === 'on'; this.save(); this.checkFun(); },
        }, [['off', s.mode === 'fun' ? 'Room has it on' : 'Off'], ['on', 'On (just for me)']].map(([v, l]) => h('option', { value: v, selected: Boolean(this.prefs.fun) === (v === 'on') }, l)))),
        role === 'verity' && h('label', 'Camera', h('select', {
          onchange: (e) => { this.prefs.third = e.target.value === 'third'; this.save(); },
        }, [['third', 'Behind him'], ['first', 'Through his eyes']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.third ? 'third' : 'first') === v }, l))))),
    );
    for (const k of Object.keys(S)) S[k] = S[k].filter(Boolean);
    // the start screen: the Event, the level, your role; ❓ Help; what you bring (to look at); begin; ⌨️ Keybinds
    const chip = (k, text, color) => h('div.rv-start-chip', color ? { style: { '--c': color } } : {}, h('span.rv-start-chip-k', k), h('span.rv-start-chip-v', text));
    this.el.start.replaceChildren(this.menu ? this.startMenu(paused, S, role) : h('div.rv-card.rv-card-start',
      paused && h('div.rv-paused', 'Paused'),
      h('div.rv-title', title),
      h('div.rv-start-chips',
        chip('Event', ev ? `${ev.icon} ${ev.name}` : 'None', ev && ev.color),
        chip('Level', `${lv.icon} ${where}`, lv.color),
        chip('Role', roleText, role === 'verity' ? T.color : null)),
      h('button.rv-menu-btn', { type: 'button', onclick: () => this.openMenu('help', paused) }, '❓ Help: how it all works'),
      playing && this.loadoutChips(role),
      h('div.rv-go-row',
        h('button.btn.btn-xl.rv-go', { onclick: () => this.begin() }, this.touch ? (paused ? 'Resume' : 'Tap to begin') : (paused ? 'Click to resume' : 'Click to begin')),
        this.ctx.fullscreen && h('button.btn.rv-fs', { title: 'Full screen (Esc to leave)', onclick: () => this.ctx.fullscreen.toggle() }, '⛶ Fullscreen')),
      h('button.rv-menu-btn.rv-keys-btn', { type: 'button', onclick: () => this.openMenu('keys', paused) }, this.touch ? '🎮 Touch controls' : '⌨️ Keybinds')));
    this.el.start.classList.add('open');
  },

  save() { savePrefs(this.prefs); },

  /** The start screen again (the same scroll, the same menu), after something on it changed. */
  restart(paused) {
    const top = this.el.start.scrollTop;
    this.showStart(paused, true);
    this.el.start.scrollTop = top;
  },

  openMenu(which, paused) { this.menu = which; this.stopBind(); this.restart(paused); this.el.start.scrollTop = 0; },
  closeMenu(paused) { this.menu = null; this.stopBind(); this.restart(paused); this.el.start.scrollTop = 0; },

  /**
   * The ❓ Help menu (tabs: this round, how to play, your gun and ability or which of him, settings) or the ⌨️ Keybinds
   * page, in place of the start screen's card; ← Back to it.
   */
  startMenu(paused, S, role) {
    const h = this.h;
    const head = (title) => h('div.rv-menu-head', h('button.rv-menu-back', { type: 'button', onclick: () => this.closeMenu(paused) }, '← Back'), h('div.rv-menu-title', title));
    if (this.menu === 'keys') return this.touch ? h('div.rv-card.rv-menu', head('🎮 Touch controls'), this.touchPanel()) : h('div.rv-card.rv-menu', head('⌨️ Keybinds'), this.bindsPanel(paused));
    const tabs = [['round', 'This round'], ['how', 'How to play'], ['gear', role === 'verity' ? 'Which of him' : 'Your gun & ability'], ['settings', 'Settings']].filter(([id]) => S[id].length);
    const cur = tabs.some(([id]) => id === this.menuTab) ? this.menuTab : tabs[0][0];
    return h('div.rv-card.rv-menu', head('❓ How it all works'),
      h('div.rv-menu-tabs', tabs.map(([id, label]) => h(`button.rv-binds-tab${cur === id ? '.on' : ''}`, { type: 'button', onclick: () => { this.menuTab = id; this.restart(paused); } }, label))),
      h('div.rv-menu-body', ...S[cur]));
  },

  /**
   * The ⌨️ Keys screen: every key, for hiding and for playing him (whichever you're doing now first). Click one and
   * press the new key (Esc keeps it); a key that's already doing something else on that side swaps over. Saved in
   * this browser (keys.js).
   */
  bindsPanel(paused) {
    const h = this.h;
    const side = this.bindsSide || (this.role === 'verity' ? 'verity' : 'hider');
    const tab = (id, label) => h(`button.rv-binds-tab${side === id ? '.on' : ''}`, { type: 'button', onclick: () => { this.bindsSide = id; this.stopBind(); this.restart(paused); } }, label);
    const rows = ACTIONS[side].map(([id, label]) => {
      const waiting = this.bindWait && this.bindWait.side === side && this.bindWait.id === id;
      const swapped = this.bindSwap && this.bindSwap.side === side && this.bindSwap.id === id;
      return h(`div.rv-bind${waiting ? '.wait' : ''}${swapped ? '.swapped' : ''}`, h('span.rv-bind-what', label),
        h('button.rv-bind-key', { type: 'button', title: 'Click, then press the new key', onclick: () => this.captureKey(side, id, paused) }, waiting ? 'Press a key…' : keysLabel(this.binds[side][id])));
    });
    return h('div.rv-binds',
      h('div.rv-binds-head', tab('hider', '🫣 Hiding'), tab('verity', '🫥 Playing Verity'), tab('other', '🧰 Jobs, comebacks, Gunsmith'), h('span.rv-binds-gap'),
        h('button.rv-binds-reset', {
          type: 'button', title: 'Every key back to how it was (hiding and playing him)',
          onclick: () => { this.stopBind(); this.binds = defaultKeys(); saveKeys(this.binds); this.bindSwap = null; this.refreshSlotKeys(); this.restart(paused); },
        }, '↺ Reset to defaults')),
      h('div.rv-binds-list', rows),
      h('p.rv-binds-note', this.bindSwap && this.bindSwap.msg ? this.bindSwap.msg
        : 'Every key in the game, for hiding, for playing him, and the rest (a job on the screen, which vent he drops out of). Click a key, then press the new one (Esc keeps it). A key that\'s already doing something in the same list swaps over. Mouse buttons work too (right, middle and side buttons). Only two can\'t move: the left button always shoots (or grabs, as him), and Esc lets go of the mouse. Kept in this browser.'));
  },

  /** The Touch controls page (on a touch screen, in place of ⌨️ Keybinds): what each button does, for both sides. */
  touchPanel() {
    const h = this.h;
    const row = (icon, what) => h('div', h('span.rv-ti', icon), h('span', what));
    const hid = [['🕹️', 'Walk: put your left thumb down anywhere in the bottom-left; push past the ring to run'], ['👆', 'Look: drag anywhere else on the screen'],
      ['🔫', 'Shoot (hold it for an automatic or the minigun; the flamethrower sprays for as long as it\'s held). It changes: 🤾 throws what you\'re carrying, ✅ puts a block down, 💫 gets you up after a swat'],
      ['🎯', 'Aim down the sights (on / off)'], ['✋', 'Use: hold it on a breaker, a body, the vault door, the button, the elevator\'s doors or panel'], ['🔄', 'Reload'],
      ['📦', 'A block (then the big button puts it where you look)'], ['⭐', 'Your ability (its own icon; hold it to open the laptop)'], ['🤲', 'Pick up an object / put it down where the ghost is'],
      ['🧨', 'Throw TNT'], ['📤', 'Put down the part you\'re carrying'], ['👊', 'Punch (shows when he\'s close)'], ['🔦', 'Flashlight'], ['🥛', 'Drink almond water'],
      ['🏃', 'Run on / off'], ['🧎', 'Crouch on / off'], ['🔴', 'Laser (in ⋯)'], ['📍', 'Ping for your team (in ⋯)']];
    const him = [['🕹️', 'Crawl'], ['👆', 'Look'], ['✋', 'Grab (💥 bursts out of a parcel)'], ...ABILITIES.map((a) => [a.icon, `${a.name} (its cooldown on the button; grey when you\'re too hurt)`]),
      ['🗺️', 'Big map'], ['😈', 'Taunt (in ⋯)'], ['🎥', 'First / third person (in ⋯)'], ['🕳️', 'Put down: tap a vent\'s button to drop from it; drag to look round']];
    const both = [['⏸', 'Pause (the start screen, Help, Settings)'], ['📋', "Who's left, and your missions"], ['💬', 'The room\'s chat'], ['⋯', 'The rarely used buttons']];
    return h('div.rv-binds',
      h('p.rv-binds-note', 'Only the buttons you can use right now show up. Two fingers at once work: walk, look and shoot together. Settings has the look speed, invert, button size and left-handed (the sides swap). A keyboard and trackpad work too: whatever you used last.'),
      h('div.rv-menu-k', '🫣 Hiding'), h('div.rv-tlist', hid.map(([i, w]) => row(i, w))),
      h('div.rv-menu-k', '🫥 Playing Verity'), h('div.rv-tlist', him.map(([i, w]) => row(i, w))),
      h('div.rv-menu-k', 'Both'), h('div.rv-tlist', both.map(([i, w]) => row(i, w))));
  },

  /** Waiting for the new key for an action: the next one pressed (Esc: keep it as it was). */
  captureKey(side, id, paused) {
    this.stopBind();
    this.bindWait = { side, id };
    this.bindSwap = null;
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      this.stopBind();
      if (e.code && e.code !== 'Escape') {
        const other = bindKey(this.binds, side, id, e.code);
        saveKeys(this.binds);
        this.refreshSlotKeys();
        const label = (x) => (ACTIONS[side].find((a) => a[0] === x) || [])[1];
        this.bindSwap = other ? { side, id: other, msg: `"${label(id)}" is on ${keysLabel(this.binds[side][id])} now; "${label(other)}" swapped over to ${keysLabel(this.binds[side][other])}.` } : null;
      }
      this.restart(paused);
    };
    // (or a mouse button: any but the left one, which always shoots; the right one's menu stays shut meanwhile)
    const onButton = (e) => { if (e.button !== 0) onKey({ code: `Mouse${e.button}`, preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation() }); };
    const noMenu = (e) => e.preventDefault();
    this.bindStop = () => {
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onButton, true);
      setTimeout(() => window.removeEventListener('contextmenu', noMenu, true), 0); // (after the right-click's own menu event)
      this.bindStop = null; this.bindWait = null;
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onButton, true);
    window.addEventListener('contextmenu', noMenu, true);
    this.restart(paused);
  },

  /** Stop waiting for a key (the start screen went, or another key was clicked). */
  stopBind() { if (this.bindStop) this.bindStop(); this.bindWait = null; },

  /** Who plays him, for the start screen: "Ann", "a bot", "Ann (💗 Lovity) and a bot (😈 Cruelty)". */
  verityNames(list = (this.state && this.state.veritys) || []) {
    const one = (v) => {
      const who = v.id ? this.nameOf(v.id) : 'a bot';
      return list.length > 1 || (v.type && v.type !== 'verity') ? `${who} (${typeOf(v.type).icon} ${typeOf(v.type).name})` : who;
    };
    if (!list.length) return this.state && this.state.verityId ? this.nameOf(this.state.verityId) : 'a bot';
    const names = list.map(one);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  },

  /** Your secondary, under the gun's count: what it is, its rounds (or, with it out, your main gun's), and the swap key. */
  secSlot(box, me) {
    const S = me.sec;
    if (!S) { if (box.secEl) box.secEl.style.display = 'none'; return; }
    if (!box.secEl) { box.secEl = this.h('div.rv-sec', { style: { fontSize: '12px', opacity: '0.85', marginTop: '3px', whiteSpace: 'nowrap' } }); box.append(box.secEl); }
    box.secEl.style.display = '';
    const key = this.touch ? '🔁' : this.keyHint('hider', 'swap');
    if (S.nade) { const N = NADES[S.nade]; this.setText(box.secEl, `${N.icon} ${N.short} ×${S.n} · hold ${key} to aim, let go to throw`); return; }
    const other = S.on ? S.main : S;
    const it = GUNS[other && other.gun];
    const txt = !it ? '' : S.on ? `${it.icon} ${it.short || it.name} ${Number.isFinite(other.ammo) ? `${other.ammo}/${other.reserve}` : ''} · ${key} back` : `${it.icon} ${it.short || it.name} ${other.ammo}/${other.reserve} · ${key} to draw`;
    this.setText(box.secEl, txt);
  },

  loadoutChips(role) {
    const h = this.h;
    if (!this.loadoutUi) {
      const el = h('div.rv-loadout-row.rv-start-loadout');
      const chip = (kind) => {
        const eq = (store.state.wallet && store.state.wallet.equip) || {};
        const id = kind === 'gun' ? (this.mine && (this.mine.sec && this.mine.sec.on && this.mine.sec.main ? this.mine.sec.main.gun : this.mine.gun)) || (gunBlocked(store.state.wallet, eq.runfromverity) ? 'carbine' : eq.runfromverity)
          : kind === 'sec' ? (this.mine ? this.mine.sec && (this.mine.sec.on ? this.mine.gun : this.mine.sec.gun) : eq['runfromverity:secondary'])
          : kind === 'gear' ? (this.mine && this.mine.gear && this.mine.gear.id) || eq['runfromverity:ability']
            : (this.v && this.v.type) || eq['runfromverity:verity'];
        if (kind === 'sec') { const sid = this.mine && this.mine.sec && this.mine.sec.nade ? this.mine.sec.nade : id; const g = (GUNS[sid] && GUNS[sid].sec ? GUNS[sid] : null) || NADES[sid] || null; return h('span.rv-loadout-chip.static', h('span.rv-loadout-k', 'Secondary'), g ? `${g.icon} ${g.name}` : '▫️ None'); }
        const it = kind === 'gun' ? GUNS[id] || GUNS.carbine : kind === 'gear' ? GEAR[id] || GEAR.none : typeOf(id);
        if (kind === 'gun' && it.mode !== 'orbital') return h('button.rv-loadout-chip.gs', { type: 'button', title: 'Its parts: open the Gunsmith', onclick: (e) => { e.stopPropagation(); openGunsmith({ gun: it.id }); } }, h('span.rv-loadout-k', 'Gun'), `${it.icon} ${it.name} 🔧`); // (click it: the Gunsmith)
        return h('span.rv-loadout-chip.static', h('span.rv-loadout-k', kind === 'gun' ? 'Gun' : kind === 'gear' ? 'Ability' : 'Verity'), `${it.icon} ${it.name}`);
      };
      const render = () => el.replaceChildren(...((this.role || role) === 'verity' ? ['type'] : ['gun', 'sec', 'gear']).map(chip));
      this.loadoutUi = { el, update: render };
      this.offLoadout = store.on('wallet', render);
    }
    this.loadoutUi.update();
    return this.loadoutUi.el;
  },

  /** Your ability, on your start screen: what it is, what it does, what it costs, and its key. */
  gearCard() {
    const h = this.h;
    const G = this.gearDef();
    if (G.id === 'none') return h('div.rv-gear-card.none', h('div.rv-type-kicker', 'Your ability'), h('div.rv-type-name', '▫️ None'), h('p', 'Unlock and pick one in 🧬 Upgrade Development, in the lobby: each one adds something, at a cost.'));
    const key = G.key ? (G.key === 'nvg' ? `${this.keyHint('hider', 'nvg')} (or ${this.keyHint('hider', 'gear')})` : `${G.hold ? 'Hold ' : ''}${this.keyHint('hider', 'gear')}`) : 'Always on';
    return h('div.rv-gear-card', h('div.rv-type-kicker', 'Your ability'), h('div.rv-type-name', `${G.icon} ${G.name}`), h('p', G.blurb),
      h('p.rv-type-key', `${key}: ${G.perk}`), h('p.rv-gear-cost', `The catch: ${G.cost}`));
  },

  /** The end of the line: 'eaten' (he ate your brain) or 'escaped'. */
  deadScreen(kind) {
    const h = this.h;
    if (this.fun && kind !== 'escaped') { this.funDeadScreen(kind); return; }
    const card = kind === 'escaped'
      ? h('div.rv-dead-card.out', h('div.rv-dead-title', 'YOU GOT OUT'), h('div.rv-dead-sub', `The light at the end was real. Watch the others (${this.tapWord()} to switch).`))
      : kind === 'nuked' ? h('div.rv-dead-card.nuked', h('div.rv-dead-title', '☢️ CAUGHT IN THE BLAST'), h('div.rv-dead-sub', 'You were too close to him when it landed. But he\'s gone for good.'))
      : kind === 'crushed' ? h('div.rv-dead-card', h('div.rv-dead-title', '🍩 HE LANDED ON YOU'), h('div.rv-dead-sub', `Obesity jumped, and you were too close. Your brain's in him now: put him down and it falls out, and if someone carries it back to your body, you're back in. Watch the others (${this.tapWord()} to switch).`))
      : kind === 'zombie' ? h('div.rv-dead-card', h('div.rv-dead-title', '🧟 A ZOMBIE GOT YOU'), h('div.rv-dead-sub', 'It touched you, and that\'s all it takes. In a moment you get up on his side.')) // (Infection: zombiefx.js)
      : kind === 'voted' || kind === 'votedTc' ? h('div.rv-dead-card', h('div.rv-dead-title', '🗳️ VOTED OUT'), h('div.rv-dead-sub', `They voted you out${kind === 'votedTc' ? ', and you were the turncoat' : ', but you weren\'t the turncoat'}. You're dead, out of the round. Watch the others (${this.tapWord()} to switch).`)) // (The Turncoat: turncoatfx.js)
      : kind === 'void' ? h('div.rv-dead-card', h('div.rv-dead-title', '🕳️ THE DARK TOOK YOU'), h('div.rv-dead-sub', `You were still outside the line when it closed. You count for him now. Watch the others (${this.tapWord()} to switch).`))
      : kind === 'vnuked' ? h('div.rv-dead-card.nuked', h('div.rv-dead-title', '☢️ NUKED'), h('div.rv-dead-sub', 'They found every switch, opened the vault and pressed the button. You\'re gone for good.'))
      : h('div.rv-dead-card', h('div.rv-dead-title', 'VERITY ATE YOUR BRAIN'), h('div.rv-dead-sub', this.map && this.map.exit && this.map.exit.lift
        ? `You're his now. Put him down and it falls out of him: if someone carries it back to your body, you're back in. But if the elevator leaves without you, you're one of him on the floors above.${this.mine && this.mine.part ? ' (What you were carrying is on the floor where you fell.)' : ''}`
        : `You're his now. But put him down and it falls out of him: if someone carries it back to your body, you're back in. Watch the others (${this.tapWord()} to switch).`));
    this.el.dead.replaceChildren(card);
    this.el.dead.classList.add('open');
    setTimeout(() => this.el.dead.classList.remove('open'), kind === 'escaped' ? 3500 : 4500);
  },

  /** The end of the line in Fun mode: caught in a hug (or the confetti), never anything scary. */
  funDeadScreen(kind) {
    const h = this.h;
    const lift = this.map && this.map.exit && this.map.exit.lift;
    const back = 'Tire him out and it falls out of him: if someone carries it back to you, you\'re back in.';
    const [title, sub] = kind === 'nuked' ? ['🎉 CAUGHT IN THE CONFETTI', 'You were right next to him when the party popper went off. Confetti everywhere, and he\'s off to bed for good!']
      : kind === 'voted' || kind === 'votedTc' ? ['🎈 POPPED OUT!', `They voted you out${kind === 'votedTc' ? ', and you were the turncoat' : ', but you weren\'t the turncoat'}. You're popped out of the round. Watch the others (${this.tapWord()} to switch).`]
      : kind === 'void' ? ['🌙 TUCKED IN BY THE DARK', `You were still outside the line when it closed, so you're out for the round. Watch the others (${this.tapWord()} to switch).`]
      : kind === 'vnuked' ? ['🎉 POPPED!', 'They found every switch, opened the party vault and pressed the button together. Confetti everywhere! You\'re out for the round.']
        : kind === 'zombie' ? ['🧟 A TAGGER GOT YOU!', 'They tagged you! In a moment you\'re up again, on the taggers\' team.']
        : kind === 'crushed' ? ['🍩 SQUISHED IN A HUG', `Obesity bounced, and you were right there. What a hug! He's got your star now. ${back} Watch the others (${this.tapWord()} to switch).`]
          : ['🤗 VERITY CAUGHT YOU!', `Tagged! He's got your star now. ${back} ${lift ? 'But if the elevator leaves without you, you join his team on the floors above.' : `Watch the others (${this.tapWord()} to switch).`}${this.mine && this.mine.part ? ' (What you were carrying is on the floor where you were.)' : ''}`];
    this.el.dead.replaceChildren(h('div.rv-dead-card.fun', h('div.rv-dead-title', title), h('div.rv-dead-sub', sub)));
    this.el.dead.classList.add('open');
    setTimeout(() => this.el.dead.classList.remove('open'), 4500);
  },

  message(text, ms = 2200, cls = '') {
    const m = this.el.msg;
    m.textContent = text;
    m.className = `rv-msg on ${cls}`;
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => m.classList.remove('on'), ms);
  },

  warn(text, ms = 3500) {
    const w = this.el.warn;
    w.textContent = text;
    w.classList.add('on');
    clearTimeout(this.warnTimer);
    this.warnTimer = setTimeout(() => w.classList.remove('on'), ms);
  },

  addFeed(item) {
    const row = this.h('div.rv-feed-row', h2(this, item.icon), ` ${item.text}`);
    this.el.feed.prepend(row);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    setTimeout(() => row.classList.add('old'), 9000);
    setTimeout(() => row.remove(), 12_000);
  },

  showSub(who, text, cls = '', ms = 4500) {
    const row = this.h(`div.rv-sub-row${cls ? `.${cls}` : ''}`, who && this.h('b', `${who}: `), text);
    this.el.subs.append(row);
    while (this.el.subs.children.length > 3) this.el.subs.firstChild.remove();
    setTimeout(() => row.classList.add('out'), ms);
    setTimeout(() => row.remove(), ms + 600);
  },

  /** Something for Verity: a line on the left, a mark on his map and a ring in the world. */
  showAlert(a) {
    const icons = { gunshot: '🔫', breaker: '⚡', scream: '😱', linger: '⏳', ghost: '👻', exit: '🚪', final: '🧠', cash: '💵', drop: '🪂', fake: '👯', orbital: '🛰️', revive: '🧠', tnt: '🧨', vault: '☢️', parcel: '📦', hack: '💻', flashbang: '🌟', tracker: '📡', tools: '🔧' }; // (hack, flashbang, tracker, tools: the hiders' abilities, gearfx.js)
    const row = this.h('div.rv-alert-row', `${icons[a.kind] || '❗'} ${a.text}`);
    this.el.alerts.prepend(row);
    while (this.el.alerts.children.length > 5) this.el.alerts.lastChild.remove();
    setTimeout(() => row.remove(), 7000);
    this.leads.push({ ...a, t: this.time });
    if (this.leads.length > 30) this.leads.shift();
  },

  /**
   * Your hit on him. kind: 'head' (red), 'torso' (pale gold), 'limb' (orange) or 'none' (nothing came off him: grey,
   * small). thru: what the bullet went through on its way (['left leg', 'head']: more than one and it's ringed); dmg:
   * what came off his health; killed: the limbs it took out (they go limp); dis: it was Falsity in disguise (×1.25).
   * The label under it says it all: LEFT LEG ▸ HEAD −85 · LIMP, TORSO −50, RIGHT ARM −15 · LIMP.
   */
  hitMark(kind, thru = null, dmg = 0, killed = null, dis = false) {
    const m = this.el.hit;
    const k = kind === true ? 'head' : kind || '';
    const pierce = Array.isArray(thru) && thru.length > 1;
    m.className = `rv-hitmark on${k ? ` ${k}` : ''}${pierce ? ' pierce' : ''}`;
    if (k !== 'none') {
      const where = (Array.isArray(thru) && thru.length ? thru : [k === 'limb' ? 'limb' : k]).map((x) => x.toUpperCase()).join(' ▸ ');
      const out = (killed || []).map((i) => LIMB.names[i].toUpperCase());
      const limp = !out.length ? '' : out.every((n) => where.includes(n)) ? ' · LIMP' : ` · ${out.join(' & ')} LIMP`; // (RIGHT ARM −15 · LIMP)
      this.setText(this.el.thru, `${where}${dmg > 0 ? ` −${dmg}` : ''}${dis ? ' · ×1.25' : ''}${limp}`);
      this.el.thru.className = `rv-hitthru on ${k}`;
      clearTimeout(this.thruTimer);
      this.thruTimer = setTimeout(() => this.el.thru.classList.remove('on'), pierce || limp ? 1300 : 1000);
    }
    clearTimeout(this.hitTimer);
    this.hitTimer = setTimeout(() => m.classList.remove('on'), pierce ? 280 : k === 'head' ? 220 : 160);
  },

  // ------------------------------------------------------------- per frame
  updateHud(dt) {
    const s = this.state;
    if (!s) return;
    this.lastHudDt = dt;
    const now = this.ctx.serverNow();
    const role = this.role;
    const el = this.el;
    // the clock (and which floor: a three-floor run)
    const riding = Boolean(this.ride);
    const hiding = !riding && s.phase === 'hide' && now < s.huntAt;
    this.setText(el.top.querySelector('.rv-floor'), s.plan && s.plan.length > 1 ? `🛗 ${floorLabel(s.floorId, s.plan).toUpperCase()}` : '');
    this.setText(el.top.querySelector('.rv-phase'), riding ? 'GOING UP' : hiding ? (role === 'verity' ? 'THEY\'RE HIDING' : 'HIDE') : this.final ? 'THE LAST MINUTE' : role === 'verity' ? 'HUNT' : 'SURVIVE');
    this.setText(el.top.querySelector('.rv-time'), riding ? mmss(this.ride.until - now) : hiding ? mmss(s.huntAt - now) : mmss(s.endsAt - (this.clockStop || now))); // (clockStop: The Turncoat's vote, the clock held: turncoatfx.js)
    el.top.classList.toggle('final', Boolean(this.final));
    const obj = this.objective(s);
    this.setText(el.top.querySelector('.rv-obj'), role === 'verity' ? (this.eventId === 'warzone' ? `${obj} · ${this.aliveCount()} standing` : `${obj} · 🧠 ${this.brains || 0} · ${this.aliveCount()} hiding`) : this.vs.length > 1 ? `${obj} · 🫥 ${this.vs.length} of him` : obj);
    el.top.querySelector('.rv-obj').classList.toggle('open', this.exitOpen || Boolean(this.map && this.map.vault && this.map.vault.open));
    el.top.querySelector('.rv-obj').classList.toggle('parts', s.floorId === 'parts' && !this.exitOpen && !this.liftJammed);
    // the round's Event, under the clock
    const ev = this.eventInfo();
    const evEl = el.top.querySelector('.rv-event');
    // (the big Events: the goal too, for your side; Infection: how many are still themselves)
    const goal = ev && ev.goal ? (role === 'verity' || this.status === 'zombie' ? ev.goal.him : ev.goal.hider).replace(/^\S+\s/, '') : '';
    const left = this.eventId === 'infection' ? ` · ${this.aliveCount()} still themselves` : this.goalExtra(); // (the batch-2 Events' own: eventfx.js)
    const evKey = `${this.eventId || ''}|${goal}|${left}`;
    if (evEl.dataset.ev !== evKey) {
      evEl.dataset.ev = evKey;
      evEl.textContent = ev ? `${ev.icon} ${ev.name.toUpperCase()}${goal ? ` · ${goal}` : ''}${left}` : '';
      evEl.style.setProperty('--ev', ev ? ev.color : 'transparent');
    }
    // his health (hiders see it while they're shooting him: the one they shot last, or the nearest), and which of him
    const V = this.v;
    const gone = V && (V.st === 'down' || V.st === 'gone');
    if (V) {
      const T = typeOf(V.type);
      const H = this.him();
      const name = `${T.icon} ${T.short}${(this.state.veritys || []).length > 1 && H ? ` · ${H.i + 1} of ${this.vs.length}` : ''}`;
      this.setText(el.boss.querySelector('.rv-boss-name'), name);
      if (el.boss.dataset.vt !== T.id) { el.boss.dataset.vt = T.id; el.boss.style.setProperty('--vt', T.color); }
    }
    const max = (V && V.max) || HP;
    const hp = V ? (V.hp ?? max) : max;
    const limbsDown = V && V.limbs ? V.limbs.filter((u) => u > now).length : 0;
    const showBoss = V && !(role === 'verity' && V.st === 'gone') && (role === 'verity' || this.time - (this.bossAt || -99) < 6 || gone || hp < max || limbsDown > 0);
    el.boss.classList.toggle('on', Boolean(showBoss));
    if (V && showBoss) {
      // his health in wounds (three; more with a bigger team; they heal back one at a time if he's left alone)
      if (this.bossNotches !== max) {
        this.bossNotches = max;
        const bar = el.boss.querySelector('.rv-boss-bar');
        bar.querySelectorAll('i').forEach((n) => n.remove());
        for (let w = WOUND; w < max - 1; w += WOUND) bar.append(this.h('i', { style: { left: `calc(${(w / max) * 100}% - 1px)` } }));
      }
      const k = gone ? 0 : clamp(hp / max, 0, 1);
      el.boss.querySelector('.rv-boss-fill').style.width = `${k * 100}%`;
      const ghost = el.boss.querySelector('.rv-boss-ghost');
      this.bossShown = Math.max(k, (this.bossShown ?? k) - 0.6 * (this.lastHudDt || 0.016));
      ghost.style.width = `${this.bossShown * 100}%`;
      el.boss.classList.toggle('low', !gone && hp <= WOUND);
      // his limbs: the ones they've shot out, and how long till each grows back
      el.boss.querySelectorAll('.rv-limb').forEach((node, i) => {
        const left = V.limbs && !gone ? Math.ceil(((V.limbs[i] || 0) - now) / 1000) : 0;
        node.classList.toggle('dead', left > 0);
        this.setText(node, left > 0 ? `${node.dataset.n} ${left}` : node.dataset.n);
      });
      const back = Math.max(0, Math.ceil(((V.back || 0) - now) / 1000));
      const st = V.st === 'gone' && back > 1e5 ? 'OUT · NO RESPAWNS LEFT' : V.st === 'down' ? `DOWN · BACK IN ${back}` : V.st === 'gone' ? `GONE · BACK IN ${back}` : V.dis && role === 'verity' ? `DISGUISED · ${Math.max(0, Math.ceil(((V.disUntil || 0) - now) / 1000))} s` : V.rage ? 'ENRAGED' : V.st === 'grab' || V.st === 'eat' ? 'FEEDING' : V.st === 'jump' ? 'JUMPING' : '';
      this.setText(el.boss.querySelector('.rv-boss-state'), st);
      el.boss.classList.toggle('down', Boolean(gone));
    }
    // him, gone: up in the vents, watching through a grate; which of three he drops out of (ventfx.js)
    const away = role === 'verity' && V && V.st === 'gone' && !((V.back || 0) - now > 1e8); // (Warzone: out for good: nothing to pick: warzonefx.js says so)
    el.gone.classList.toggle('on', Boolean(away));
    if (away) {
      this.setText(el.gone.querySelector('.rv-gone-n'), String(Math.max(0, Math.ceil(((V.back || 0) - now) / 1000))));
      const cb = this.comeback || {};
      const at = cb.pick ?? 0;
      const key = JSON.stringify([cb.options, at]);
      if (key !== this.goneKey) {
        this.goneKey = key;
        el.gone.querySelector('.rv-gone-opts').replaceChildren(...(cb.options || []).map((o, i) => this.h(`button.rv-gone-opt${at === i ? '.on' : ''}`, { type: 'button', onclick: (e) => { e.stopPropagation(); this.pickVent(i); } },
          this.h('span.kbd', this.keyHint('other', `back${i + 1}`)), ` ${o.area}`)));
      }
      this.setText(el.gone.querySelector('.rv-gone-hint'), this.touch ? 'Drag to look round' : this.locked ? `${['back1', 'back2', 'back3'].map((k) => this.keyHint('other', k)).join(' ')} to switch vents` : 'Drag to look round · click the view to take the mouse back');
    }
    // crosshair, scope, prompt
    const alive = this.status === 'alive';
    el.cross.classList.toggle('on', alive && !this.dying && !away && !(role === 'hider' && (this.adsT > 0.92 || this.laserOn)) && role !== 'spectator'); // (the laser's dot is the aim)
    el.cross.style.setProperty('--spread', `${role === 'hider' ? 4 + ((this.spreadNow || 0) + (this.bloom || 0)) * 260 : 6}px`);
    // aiming: through a scope, a holo sight or a sniper's scope (iron sights: you see the gun)
    const sight = role === 'hider' ? this.myGun().sight : 'none';
    const scoped = sight === 'scope' || sight === 'holo' || sight === 'sniper' || sight === 'reddot' || sight === 'prism'; // (the optic on it: the Gunsmith's, engine/attachments.js; irons and canted irons: you see the gun)
    if (el.scope.dataset.sight !== sight) el.scope.dataset.sight = sight;
    el.scope.classList.toggle('on', role === 'hider' && alive && scoped && this.adsT > 0.92);
    el.hb.classList.toggle('on', role === 'hider' && alive);
    el.vb.classList.toggle('on', role === 'verity' && !away); // (up in the vents: nothing to use)
    el.vtype.classList.toggle('on', role === 'verity' && Boolean(V) && !away);
    if (role === 'verity' && V) this.updateTypeBadge(now, V);
    el.team.classList.toggle('on', role === 'verity' && this.vs.length > 1);
    if (role === 'verity' && this.vs.length > 1) this.updateTeam(now);
    el.map.classList.toggle('on', role === 'verity');
    el.alerts.classList.toggle('on', role === 'verity');
    if (role === 'hider' && alive) this.updateHiderHud(now);
    if (role === 'verity') {
      this.updateSlots(now);
      this.drawMap(this.mapCtx, 360, false);
      if (this.bigMap) this.drawMap(this.bigCtx, 900, true);
      // what he can do with his parcels (and looking out of one)
      const pr = (this.backHold ? (this.backHold.act === 'form' ? 'Growing back…' : 'Dropping the disguise…') : '') || (this.ventMouseOff && !this.locked ? '🖱️ Click to hunt' : '') || [this.formPrompt() || this.sabotagePrompt(), this.mirrorPrompt()].filter(Boolean).join(' · '); // (dropped out of a vent with the mouse still free: ventfx.js. The Other Side: his mirror key, beside whatever else)
      this.setText(el.prompt, pr);
      el.prompt.classList.toggle('on', Boolean(pr));
    }
    el.peek.classList.toggle('on', (role === 'verity' && Boolean(V && V.st === 'box') && !this.prefs.third) || this.inParcel()); // (or a hider in one of his parcels: Verity 2, gearfx.js)
    el.bigmap.classList.toggle('on', role === 'verity' && Boolean(this.bigMap));
    // Verity counting (one he ate on the floor below: coming up the stairs, a while after the rest)
    const late = role === 'verity' && V && V.st === 'held' && !hiding && !riding;
    const held = role === 'verity' && (hiding || late);
    el.held.classList.toggle('on', held);
    if (held) {
      this.setText(el.held.querySelector('.rv-held-n'), String(Math.max(0, Math.ceil(((late ? V.until : s.huntAt) - now) / 1000))));
      this.setText(el.held.querySelector('.rv-held-t'), late ? "You're coming up the stairs. They're already hunting." : V && V.st === 'held' && this.state.floor > 1 && !s.vForced && this.turnedHere() ? "Count. You're one of him now: they came up without you." : 'Count. They\'re hiding.');
    }
    // the exit arrow (or the elevator's: not once you're in it)
    const ex = this.map && this.map.exit;
    const carrying = s.floorId === 'parts' && Boolean(this.mine && this.mine.part); // (floor 2: one of its parts, to take back)
    const showArrow = (this.exitOpen || carrying) && role === 'hider' && alive && Boolean(ex) && !riding && !(ex.lift && this.inCarNow(0));
    el.arrow.classList.toggle('on', showArrow);
    if (showArrow) {
      const tx = ex.lift ? this.map.lift.cx : ex.x; const tz = ex.lift ? this.map.lift.cz : ex.z;
      const dx = tx - this.camera.position.x; const dz = tz - this.camera.position.z;
      const ang = Math.atan2(-dx, -dz) - this.viewYaw;
      el.arrow.querySelector('.rv-arrow-glyph').style.transform = `rotate(${-ang - Math.PI / 2}rad)`;
      this.setText(el.arrow.querySelector('.rv-arrow-text'), `${ex.lift ? '🛗 ELEVATOR' : 'EXIT'} · ${Math.round(Math.hypot(dx, dz))} m`);
    }
    // the spectator label
    el.spec.classList.toggle('on', this.status !== 'alive' && this.status !== 'zombie' && role !== 'verity' && !this.dying); // (a zombie plays on: zombiefx.js)
    // world markers (pings for hiders; leads for him)
    this.updateMarkers();
    if (this.listOpen) this.renderList();
    el.list.classList.toggle('on', Boolean(this.listOpen));
  },

  /**
   * What the floor's about, on one line: the breakers and the exit (the classic round); the breakers, then the
   * elevator and how many are in it (floor 1); the vault (floor 3). (How many of the vault's switches are on is on the
   * lamps over its door, not up here.)
   */
  objective(s) {
    if (this.ride) return `🛗 GOING UP TO FLOOR ${this.ride.to}`;
    if (s.floorId === 'parts') return this.partsObjective();
    const need = s.breakersNeed || 0;
    const done = Object.values(this.breakerState).filter((b) => b.done && !b.vault).length;
    const ex = this.map && this.map.exit; const vt = this.map && this.map.vault;
    let obj;
    if (ex && ex.lift) {
      if (!this.exitOpen) obj = need ? `⚡ Breakers ${done}/${need} power the elevator` : '🛗 The elevator works once he\'s hunting';
      else {
        const W = this.liftWait || {};
        const alive = this.aliveCount();
        obj = this.liftClose ? '🛗 THE DOORS ARE CLOSING' : `🛗 THE ELEVATOR HAS POWER · ${Math.min(alive, (W.inside || []).length)} of ${alive} in`;
      }
    } else if (ex && this.eventId === 'warzone') obj = `⚔️ Lights ${done}/${need}`; // (no exit: warzonefx.js has the rest)
    else if (ex) obj = this.exitOpen ? '🚪 THE EXIT IS OPEN' : need ? `⚡ Breakers ${done}/${need}` : this.eventId === 'colossus' ? '🗿 Bring him down' : this.eventId === 'hunting' ? '🏹 Hunt him down' : this.eventId === 'cashout' ? '💰 Cash out' : '⏳ No way out'; // (the big Events with no way out: their goal)
    else if (vt && this.role === 'verity') obj = vt.open ? '☢️ THEY OPENED THE VAULT: GUARD THE BUTTON' : this.switchesLeft() ? "☢️ They're after the vault's switches" : "☢️ Every switch is on: guard the vault's door";
    else if (vt) obj = vt.open ? '☢️ THE VAULT IS OPEN: PRESS THE BUTTON' : this.switchesLeft() ? "☢️ Find the vault's switches" : "☢️ Every switch is on: open the vault's door";
    else obj = '⏳ No way out';
    if (vt && vt.open && ex) obj += ' · ☢️ VAULT OPEN'; // (the classic round's vault)
    return obj;
  },

  /** Floor 2's line: the jammed doors; the parts still needed (and how many are in); the button; who's in. */
  partsObjective() {
    const P = this.liftParts || { need: [], fitted: [] };
    const left = this.partsLeft();
    const him = this.role === 'verity';
    if (this.liftJammed) return him ? '🛗 THEY\'RE SHUT IN THEIR ELEVATOR (FOR NOW)' : `🛗 THE DOORS ARE JAMMED: PRY THEM OPEN (${Math.round((this.pryP || 0) * 100)}%)`;
    if (!this.exitOpen) {
      if (him) return `🔧 Their elevator needs ${left.length} more part${left.length === 1 ? '' : 's'} (${P.fitted.length}/${P.need.length} in): guard it`;
      return `🔧 PARTS ${P.fitted.length}/${P.need.length} · still needed: ${left.map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(' · ')}`;
    }
    const W = this.liftWait || {}; const alive = this.aliveCount();
    if (this.liftClose) return '🛗 THE DOORS ARE CLOSING';
    if (him) return '🛗 THEIR ELEVATOR WORKS: STOP THEM GETTING IN';
    return `🛗 IT WORKS${this.liftCalled ? ' · BUTTON PRESSED' : ': PRESS ITS BUTTON'} · ${Math.min(alive, (W.inside || []).length)} of ${alive} in`;
  },

  /** Were you one of them till the elevator left (and one of him since)? */
  turnedHere() {
    const t = (this.state && this.state.turned) || [];
    return t.some((x) => x.id === this.ctx.me);
  },

  updateHiderHud(now) {
    const me = this.mine || {};
    const hb = this.hb;
    const g = this.myGun();
    this.setText(hb.ammo.querySelector('.rv-gun-icon'), g.icon);
    this.setText(hb.ammo.querySelector('.rv-gun-name'), g.short);
    const modes = { semi: 'SEMI', auto: 'AUTO', pump: 'PUMP', bolt: 'BOLT', spin: this.spinT >= 1 ? 'FIRING' : this.spinT > 0 ? 'SPINNING' : 'HOLD', orbital: 'UPLINK', flame: this.myFlame() ? 'BURNING' : 'HOLD', accel: { idle: 'READY', wind: 'WINDING', burst: 'BEAM', cool: 'COOLING' }[this.accelHud().st] };
    this.setText(hb.ammo.querySelector('.rv-gun-mode'), modes[g.mode] || '');
    hb.ammo.classList.toggle('fuel', g.mode === 'flame' || g.mode === 'accel');
    hb.ammo.classList.toggle('acc', g.mode === 'accel');
    if (hb.batt && g.mode !== 'accel') hb.batt.style.display = 'none';
    if (g.mode === 'accel') {
      // no magazine: a gauge for the wind-up filling, the beam draining, the cooldown refilling
      const a = this.accelHud();
      const k = a.st === 'wind' ? a.k : a.st === 'burst' ? 1 - a.k : a.st === 'cool' ? a.k : 1;
      const fill = hb.ammo.querySelector('.rv-fuel-fill');
      const w = `${(k * 100).toFixed(1)}%`;
      if (fill.style.width !== w) fill.style.width = w;
      fill.classList.toggle('low', a.st === 'burst' && a.left < 1.5);
      fill.classList.toggle('cool', a.st === 'cool');
      const b = this.accelBatt(); // (its battery: accelfx.js)
      const t = b <= 0 && a.st !== 'burst' ? '🔋 BATTERY DEAD' : `${a.st === 'wind' ? `WIND-UP ${a.left.toFixed(1)} s` : a.st === 'burst' ? `BEAM ${a.left.toFixed(1)} s` : a.st === 'cool' ? `COOLING ${a.left.toFixed(1)} s` : `READY · ${(g.accel.windMs / 1000).toFixed(1)} s wind-up`} · 🔋 ${Math.round(b * 100)}%`;
      this.setText(hb.ammo.querySelector('.rv-fuel-text'), t);
      hb.ammo.classList.toggle('empty', b <= 0);
      hb.ammo.classList.remove('uplink');
      if (!hb.batt) {
        hb.batt = this.h('div.rv-batt', { title: 'Accelerator battery', style: { height: '4px', margin: '3px 0 0', borderRadius: '2px', background: 'rgba(255,255,255,0.18)', overflow: 'hidden' } }, this.h('i', { style: { display: 'block', height: '100%', background: '#7cf29a', transition: 'width 0.3s' } }));
        hb.ammo.append(hb.batt);
      }
      const bw = `${(b * 100).toFixed(1)}%`; const bi = hb.batt.firstChild;
      if (bi.style.width !== bw) { bi.style.width = bw; bi.style.background = b < 0.2 ? '#ff5a4a' : b < 0.45 ? '#ffc94a' : '#7cf29a'; }
      hb.batt.style.display = '';
    } else if (g.mode === 'flame') {
      if (hb.batt) hb.batt.style.display = 'none';
      // the tank: a gauge (seconds of fire left in it), and what's spare for the next one
      const sec = (n) => (n * g.flame.tickMs / 1000).toFixed(1);
      const k = clamp((me.ammo ?? 0) / (g.mag || 1), 0, 1);
      const fill = hb.ammo.querySelector('.rv-fuel-fill');
      const w = `${(k * 100).toFixed(1)}%`;
      if (fill.style.width !== w) fill.style.width = w;
      fill.classList.toggle('low', k < 0.2);
      this.setText(hb.ammo.querySelector('.rv-fuel-text'), `FUEL ${sec(me.ammo ?? 0)} s${this.eventId && (EVENTS[this.eventId] || {}).ammo === 'unlimited' ? ' · ∞ spare' : (me.reserve ?? 0) > 0 ? ` · +${sec(me.reserve)} s spare` : ' · no spare'}`);
      hb.ammo.classList.toggle('empty', (me.ammo ?? 0) === 0);
      hb.ammo.classList.remove('uplink');
    } else if (g.mode === 'orbital') {
      // no ammo, and no recharge: as many strikes as you can click
      this.setText(hb.ammo.querySelector('.rv-ammo-mag'), 'READY');
      this.setText(hb.ammo.querySelector('.rv-ammo-res'), '∞');
      hb.ammo.classList.remove('empty');
      hb.ammo.classList.add('uplink');
    } else {
      hb.ammo.classList.remove('uplink');
      this.setText(hb.ammo.querySelector('.rv-ammo-mag'), String(me.ammo ?? 0));
      this.setText(hb.ammo.querySelector('.rv-ammo-res'), this.eventId && (EVENTS[this.eventId] || {}).ammo === 'unlimited' ? '∞' : String(me.reserve ?? 0)); // (Double Trouble: never runs out)
      hb.ammo.classList.toggle('empty', (me.ammo ?? 0) === 0);
    }
    const rl = this.reloadUntil && now < this.reloadUntil ? 1 - (this.reloadUntil - now) / (g.reloadMs || 1900) : 0;
    hb.ammo.querySelector('.rv-reload').classList.toggle('on', rl > 0);
    hb.ammo.querySelector('.rv-reload-fill').style.width = `${clamp(rl, 0, 1) * 100}%`;
    this.setText(hb.inv.querySelector('.rv-inv-blocks'), this.eventId === 'cardboard' ? '📦 ×∞' : `📦 ×${me.blocks ?? 0}`);
    this.setText(hb.inv.querySelector('.rv-inv-cash'), me.cash ? `💵 $${me.cash}` : '');
    this.setText(hb.inv.querySelector('.rv-inv-brain'), me.brain ? `🧠 ${this.nameOf(me.brain)}'s brain` : '');
    this.setText(hb.inv.querySelector('.rv-inv-part'), me.part && PARTS[me.part] ? `${PARTS[me.part].icon} ${PARTS[me.part].name} · ${this.keyHint('hider', 'drop')} to put down` : '');
    this.setText(hb.inv.querySelector('.rv-inv-tnt'), me.tnt ? `🧨 ×${me.tnt} · ${this.touch ? '🧨' : 'G'} to throw` : ''); // (only once you've found some)
    this.setText(hb.inv.querySelector('.rv-inv-water'), `🥛 ×${me.water ?? 0}`);
    this.gearSlot(hb.gear); // (your ability: gearfx.js)
    this.secSlot(hb.ammo, me); // (your secondary: next to the gun)
    hb.inv.querySelector('.rv-inv-laser').classList.toggle('on', Boolean(this.laserOn));
    const fear = clamp((me.fear ?? 0) / 100, 0, 1);
    const ff = hb.meters.querySelector('.rv-fear');
    ff.querySelector('.rv-meter-fill').style.width = `${fear * 100}%`;
    ff.classList.toggle('high', fear > 0.7);
    this.setText(ff.querySelector('.rv-fear-word'), fear > 0.85 ? 'terrified' : fear > 0.6 ? 'scared' : fear > 0.3 ? 'uneasy' : 'calm');
    ff.style.setProperty('--beat', `${1.1 - fear * 0.75}s`);
    hb.meters.querySelector('.rv-stam .rv-meter-fill').style.width = `${clamp(this.p.stamina, 0, 1) * 100}%`;
    hb.meters.querySelector('.rv-stam').classList.toggle('low', this.p.stamina < 0.2);
    hb.meters.querySelector('.rv-batt .rv-meter-fill').style.width = `${clamp(this.p.battery, 0, 1) * 100}%`;
    hb.meters.querySelector('.rv-batt').classList.toggle('off', !this.flashOn);
  },

  /** His badge: which of him you are, and what that means right now (a disguise's seconds, the Lord's copies). */
  updateTypeBadge(now, V) {
    const T = typeOf(V.type);
    const el = this.el.vtype;
    if (el.dataset.vt !== T.id) { el.dataset.vt = T.id; el.style.setProperty('--vt', T.color); this.setText(el.querySelector('.rv-vtype-icon'), T.icon); this.setText(el.querySelector('.rv-vtype-name'), T.name); }
    let perk = T.perk;
    if (V.dis) perk = `You look like ${this.nameOf(V.dis)} · ${Math.max(0, Math.ceil(((V.disUntil || 0) - now) / 1000))} s`;
    else if (T.special === 'decoys') perk = this.decoys && this.decoys.size ? `${this.decoys.size} copies of you are out (${this.keyHint('verity', 'special')}: send them away)` : `${this.keyHint('verity', 'special')}: call 25 copies of you`;
    this.setText(el.querySelector('.rv-vtype-perk'), perk);
    el.classList.toggle('dis', Boolean(V.dis));
  },

  /** With more than one of him: the rest, for each of him (who, which, and what they're doing). */
  updateTeam(now) {
    if (this.time - (this.teamAt || -9) < 0.25) return;
    this.teamAt = this.time;
    const rows = this.vs.filter((H) => H.i !== this.myI && H.v).map((H) => {
      const v = H.v; const T = typeOf(v.type);
      const back = Math.max(0, Math.ceil(((v.back || 0) - now) / 1000));
      const doing = v.st === 'down' ? `down · ${back} s` : v.st === 'gone' ? `gone · ${back} s` : v.st === 'box' ? 'in a parcel' : v.dis ? `disguised as ${this.nameOf(v.dis)}` : v.st === 'grab' || v.st === 'eat' ? 'feeding' : v.st === 'jump' ? 'jumping' : v.st === 'nuked' ? 'nuked' : v.st === 'held' ? 'counting' : v.form === 'ball' ? 'his ball' : 'hunting';
      return this.h('div.rv-vteam-row', { style: { '--vt': T.color } }, this.h('span', T.icon), this.h('b', v.id ? this.nameOf(v.id) : 'Bot'), this.h('span', doing));
    });
    this.el.team.replaceChildren(...rows);
  },

  updateSlots(now) {
    const ready = this.cds || {};
    const V = this.v;
    const T = typeOf(V && V.type);
    const st = V ? V.st : 'held';
    const ball = Boolean(V && V.form === 'ball');
    const boxed = st === 'box';
    const parcels = this.parcelFx ? this.parcelFx.size : 0;
    const canClimb = !boxed && st === 'hunt' && Boolean(this.formPrompt());
    const hurt = Boolean(V && V.max && weak(V.hp, V.max) && st !== 'down' && st !== 'gone');
    const WHY = 'Too hurt: under a third of your health only your ball and your kill work. Keep out of their sight to heal, or eat.';
    this.vbWhy.classList.toggle('on', hurt);
    for (const a of ABILITIES) {
      const slot = this.slots.get(a.k);
      if (a.k === 'special') {
        // (only the types with one: Falsity, Obesity, the Lord)
        slot.style.display = T.special ? '' : 'none';
        if (!T.special) continue;
        const at = ready[T.special] || 0;
        const dis = Boolean(V && V.dis);
        const left = T.special === 'decoys' || dis ? 0 : at - now;
        this.setText(slot.querySelector('.rv-slot-icon'), T.special === 'disguise' ? (dis ? '🫥' : '🎭') : T.special === 'jump' ? '💥' : this.decoys && this.decoys.size ? '✖️' : '👑');
        const total = this.cdTotal[T.special] || Math.max(1, left);
        slot.querySelector('.rv-slot-cd').style.setProperty('--p', `${clamp(left / total, 0, 1) * 360}deg`);
        this.setText(slot.querySelector('.rv-slot-n'), left > 0 ? String(Math.ceil(left / 1000)) : '');
        slot.classList.toggle('cooling', left > 0);
        slot.classList.toggle('blocked', st === 'box' || (ball && NOT_BALL.includes(T.special)) || (st !== 'hunt' && st !== 'box'));
        slot.classList.toggle('lit', dis || (T.special === 'decoys' && Boolean(this.decoys && this.decoys.size)));
        slot.classList.toggle('weak', hurt && !dis);
        const title = hurt && !dis ? WHY : T.special === 'disguise' ? (dis ? 'Be yourself again.' : `Disguise: ${T.perk}`) : T.special === 'jump' ? T.perk : this.decoys && this.decoys.size ? 'Send your copies away.' : 'Call 25 copies of yourself, all over the level (harmless: they only wander).';
        if (slot.title !== title) slot.title = title;
        continue;
      }
      const at = ready[a.k] || 0;
      let left = at - now;
      if (a.k === 'form' && ball) left = 0; // (growing never waits)
      if (a.k === 'boxes' && (boxed || canClimb)) left = 0; // (getting in or out never waits)
      const total = a.k === 'form' ? ((this.state && this.state.rules && this.state.rules.shrinkCd) || 15_000) : this.cdTotal[a.k] || Math.max(1, left);
      const cd = slot.querySelector('.rv-slot-cd');
      if (left > 0) {
        cd.style.setProperty('--p', `${clamp(left / total, 0, 1) * 360}deg`);
        this.setText(slot.querySelector('.rv-slot-n'), String(Math.ceil(left / 1000)));
      } else this.setText(slot.querySelector('.rv-slot-n'), '');
      slot.classList.toggle('cooling', left > 0);
      const blocked = boxed ? a.k !== 'boxes' && !FROM_BOX.includes(a.k) : st !== 'hunt' || (ball && NOT_BALL.includes(a.k)) || ((a.k === 'sabotage' && !(this.map && this.map.breakers.length) && this.eventId !== 'cashout') || (a.k === 'sabotage' && this.eventId === 'warzone')); // (no breakers on this floor: nothing to smash. Cashout: it steals. Warzone: the breakers stay on)
      slot.classList.toggle('blocked', blocked);
      const w = hurt && !WEAK.ok.includes(a.k) && !(a.k === 'boxes' && boxed); // (climbing out of a parcel is fine)
      slot.classList.toggle('weak', w);
      if (a.k !== 'form' && a.k !== 'boxes') { const title = w ? WHY : a.k === 'sabotage' && this.eventId === 'cashout' ? '💰 Steal the cash: hold it at the cashout while it counts (4 s). A hit knocks you off it.' : `${a.name}: ${a.tip}`; if (slot.title !== title) slot.title = title; }
      slot.classList.toggle('lit', (a.k === 'lunge' && this.lungeUntil > now) || (a.k === 'boxes' && (boxed || canClimb)) || (a.k === 'sabotage' && left <= 0 && st === 'hunt' && Boolean(this.breakerNear())) || (a.k === 'sabotage' && this.eventId === 'cashout' && this.stealNear()));
      if (a.k === 'form') {
        this.setText(slot.querySelector('.rv-slot-icon'), ball ? '🫥' : '🟡');
        const title = ball ? 'True form: grow back into your true form (right away).' : `Ball form: ${a.tip}`;
        if (slot.title !== title) slot.title = title;
      }
      if (a.k === 'boxes') {
        this.setText(slot.querySelector('.rv-slot-icon'), parcels ? `📦${parcels}` : '📦');
        const title = boxed ? 'Climb out of the parcel (or click to burst out at someone).' : hurt ? WHY : canClimb ? 'Climb into this parcel.' : `Parcels: ${a.tip}`;
        if (slot.title !== title) slot.title = title;
      }
    }
  },

  /** The level from above, for him. big: the full-screen version (M). */
  drawMap(g, S, big) {
    const map = this.map;
    if (!map) return;
    const pad = big ? 30 : 12;
    const sc = (S - pad * 2) / Math.max(map.W, map.D);
    const ox = pad + (S - pad * 2 - map.W * sc) / 2; const oz = pad + (S - pad * 2 - map.D * sc) / 2;
    this.mapBases ||= {};
    if (!this.mapBases[S]) {
      // the walls and the light, drawn once per size
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const b = c.getContext('2d');
      b.fillStyle = 'rgba(20,16,4,0.72)'; b.fillRect(0, 0, S, S);
      for (let r = 0; r < map.rows; r++) {
        for (let cc = 0; cc < map.cols; cc++) {
          const L = map.light[r * map.cols + cc];
          b.fillStyle = L < 0.2 ? 'rgba(0,0,0,0.55)' : L < 0.6 ? 'rgba(80,66,20,0.35)' : 'rgba(150,126,46,0.28)';
          b.fillRect(ox + cc * M.CELL * sc, oz + r * M.CELL * sc, M.CELL * sc + 0.5, M.CELL * sc + 0.5);
        }
      }
      for (const rc of map.rects) { b.fillStyle = rc[4] === M.RECT.deep ? 'rgba(70,150,190,0.5)' : '#d8c46a'; b.fillRect(ox + rc[0] * sc, oz + rc[1] * sc, Math.max(1, (rc[2] - rc[0]) * sc), Math.max(1, (rc[3] - rc[1]) * sc)); } // (deep water, a pit: blue)
      this.mapBases[S] = c;
    }
    g.clearRect(0, 0, S, S);
    g.drawImage(this.mapBases[S], 0, 0);
    const X = (x) => ox + x * sc; const Z = (z) => oz + z * sc;
    const t = this.time;
    // blocks
    g.fillStyle = '#a07a44';
    for (const b of this.blocks.values()) { const rc = M.blockRect(b.c, b.r); g.fillRect(X(rc[0]), Z(rc[1]), (rc[2] - rc[0]) * sc, (rc[3] - rc[1]) * sc); }
    // the exit (or the elevator: the way on; or the one they came up in)
    const ex = map.exit; const lf = map.lift;
    if (ex && !ex.lift) {
      g.fillStyle = this.exitOpen ? `rgba(80,255,120,${0.7 + 0.3 * Math.sin(t * 4)})` : '#7c7c7c';
      g.beginPath(); g.arc(X(ex.x), Z(ex.z), big ? 12 : 8, 0, Math.PI * 2); g.fill();
    }
    if (lf) {
      g.globalAlpha = ex ? (this.exitOpen ? 0.7 + 0.3 * Math.sin(t * 4) : 0.75) : 0.45;
      g.font = `${big ? 30 : 22}px sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🛗', X(lf.cx), Z(lf.cz));
      g.globalAlpha = 1;
    }
    // floor 2: the elevator's parts, lying about (not the ones they're carrying: those, he has to find)
    for (const it of this.items.values()) {
      if (it.kind !== 'part') continue;
      g.font = `${big ? 24 : 16}px sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.globalAlpha = 0.85 + 0.15 * Math.sin(t * 3);
      g.fillText('🔧', X(it.x), Z(it.z));
      g.globalAlpha = 1;
    }
    // breakers (the ones he's smashed, sparking orange)
    for (const b of map.breakers) {
      const st = this.breakerState[b.id] || {};
      g.fillStyle = st.done ? '#41e070' : st.working ? (Math.sin(t * 10) > 0 ? '#ffb21a' : '#ff4020') : st.broken ? (Math.sin(t * 17) > 0.2 ? '#ff9a2a' : '#7a3010') : '#ff4020';
      g.font = `${big ? 30 : 22}px sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(st.broken ? '💥' : '⚡', X(b.x), Z(b.z));
    }
    // the nuke vault, and its switches
    if (map.vault) {
      g.font = `${big ? 30 : 22}px sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = map.vault.open ? `rgba(255,70,40,${0.7 + 0.3 * Math.sin(t * 5)})` : '#d8b020';
      g.fillText(this.fun ? '🎉' : '☢', X(M.center(map.vault.c)), Z(M.center(map.vault.r)));
      for (const b of map.vault.switches) {
        g.fillStyle = (this.breakerState[b.id] || {}).done ? '#41e070' : '#ff4020';
        g.font = `${big ? 20 : 14}px sans-serif, "Noto Color Emoji"`;
        g.fillText(this.fun ? '🎉' : '☢', X(b.x), Z(b.z));
      }
    }
    // his parcels (his own ringed)
    if (this.parcelFx) {
      for (const P of this.parcelFx.live.values()) {
        const w = Math.max(big ? 6 : 3.5, 0.62 * sc);
        g.fillStyle = '#b58a52';
        g.fillRect(X(P.x) - w / 2, Z(P.z) - w / 2, w, w);
        if (P.mine) { g.strokeStyle = '#ffd84a'; g.lineWidth = big ? 2.5 : 1.5; g.strokeRect(X(P.x) - w / 2 - 2, Z(P.z) - w / 2 - 2, w + 4, w + 4); }
      }
    }
    // his ghost
    for (const gh of this.ghosts.values()) { g.fillStyle = 'rgba(255,250,220,0.9)'; g.beginPath(); g.arc(X(gh.x), Z(gh.z), big ? 6 : 3.5, 0, Math.PI * 2); g.fill(); }
    // the Lord's copies (faint), and the rest of him (in their colours)
    if (this.decoys) for (const d of this.decoys.values()) { g.fillStyle = 'rgba(180,140,255,0.45)'; g.beginPath(); g.arc(X(d.x), Z(d.z), big ? 5 : 2.5, 0, Math.PI * 2); g.fill(); }
    for (const H of this.vs) {
      if (H.i === this.myI || !H.v || H.v.x == null || ['gone', 'nuked'].includes(H.v.st)) continue;
      const T = typeOf(H.v.type);
      g.save(); g.translate(X(H.v.x), Z(H.v.z)); g.rotate(-H.v.yaw);
      g.fillStyle = T.color; g.strokeStyle = '#1a0a04'; g.lineWidth = 1.5;
      const a2 = big ? 10 : 6;
      g.beginPath(); g.moveTo(0, -a2); g.lineTo(a2 * 0.65, a2 * 0.7); g.lineTo(0, a2 * 0.35); g.lineTo(-a2 * 0.65, a2 * 0.7); g.closePath(); g.fill(); g.stroke();
      g.restore();
      if (big) { g.fillStyle = T.color; g.font = '13px sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText(H.v.id ? this.nameOf(H.v.id) : T.name, X(H.v.x), Z(H.v.z) - 16); }
    }
    // leads
    for (const a of this.leads) {
      const age = t - a.t;
      if (age > 12) continue;
      const k = 1 - age / 12;
      g.strokeStyle = `rgba(255,60,40,${k})`; g.fillStyle = `rgba(255,60,40,${k * 0.25})`;
      g.lineWidth = big ? 2.5 : 1.5;
      const rad = Math.max(big ? 8 : 4, (a.r || 0) * sc) + (1 - k) * (big ? 6 : 3);
      g.beginPath(); g.arc(X(a.x), Z(a.z), rad, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // anyone he can see through the walls right now
    for (const [id, r] of this.remotes) {
      if (!(r.xrayUntil > this.time) || r.t.s !== 'alive') continue;
      g.fillStyle = '#ff3a24'; g.beginPath(); g.arc(X(r.cur[0]), Z(r.cur[2]), big ? 6 : 3.5, 0, Math.PI * 2); g.fill();
      if (big) { g.fillStyle = '#ffd0c0'; g.font = '14px sans-serif, "Noto Color Emoji"'; g.fillText(this.nameOf(id), X(r.cur[0]), Z(r.cur[2]) - 14); }
    }
    // gone: the places he could come back from
    if (this.v && this.v.st === 'gone' && this.comeback && this.comeback.options) {
      this.comeback.options.forEach((o, i) => {
        const on = this.comeback.pick === i;
        g.fillStyle = on ? '#ffd84a' : 'rgba(255,90,60,0.85)';
        g.beginPath(); g.arc(X(o.x), Z(o.z), big ? 16 : 10, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#1a0a04'; g.font = `bold ${big ? 18 : 12}px sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i + 1), X(o.x), Z(o.z) + 1);
      });
    }
    // him
    const px = X(this.p.pos[0]); const pz = Z(this.p.pos[2]);
    g.save(); g.translate(px, pz); g.rotate(-this.p.yaw);
    g.fillStyle = this.vs.length > 1 || (this.v && this.v.type !== 'verity') ? typeOf(this.v && this.v.type).color : '#ffd84a';
    const a = big ? 12 : 7;
    g.beginPath(); g.moveTo(0, -a); g.lineTo(a * 0.65, a * 0.7); g.lineTo(0, a * 0.35); g.lineTo(-a * 0.65, a * 0.7); g.closePath(); g.fill();
    g.restore();
  },

  /** Rings in the world: teammates' pings for hiders; his leads for him. */
  updateMarkers() {
    const el = this.el.markers;
    const list = [];
    for (const it of this.items.values()) if (it.kind === 'brain') list.push({ x: it.x, y: 0.5, z: it.z, cls: 'brain', text: `🧠 ${this.nameOf(it.owner)}` });
    const carrying = this.role === 'hider' && this.status === 'alive' && this.mine && this.mine.brain;
    const body = carrying && this.remotes.get(carrying);
    if (body && body.t.s === 'eaten') list.push({ x: body.cur[0], y: 0.4, z: body.cur[2], cls: 'brain body', text: `${this.nameOf(carrying)} · hold ${this.keyHint('hider', 'use')} here` });
    if (this.role === 'verity' && this.snowNow()) {
      // (a snowball in his face: no leads, no names, no markers till it's gone: gearfx.js)
    } else if (this.role === 'verity') {
      for (const a of this.leads) if (this.time - a.t < 5 && a.kind !== 'final') list.push({ x: a.x, y: 1.2, z: a.z, cls: 'lead', text: a.text });
      for (const [, r] of this.remotes) if (r.xrayUntil > this.time && r.t.s === 'alive') { /* drawn in 3D */ }
      if (this.tcMarker) this.tcMarker(list); // (The Turncoat: who it is, for him only: turncoatfx.js)
    } else {
      for (const p of this.pings) if (this.time - p.t < 8) list.push({ x: p.x, y: p.y, z: p.z, cls: p.kind === 'verity' ? 'ping danger' : 'ping', text: p.text });
      this.foundMarkers(list); // (the laptop showed where the parts or the vault's switches are: gearfx.js)
    }
    while (el.children.length < list.length) el.append(this.h('div.rv-marker', this.h('span.rv-marker-ring'), this.h('span.rv-marker-text')));
    const T = this.T; const cam = this.camera;
    const v = this.tmpV || (this.tmpV = new T.Vector3());
    const W = this.viewW || this.wrap.clientWidth; const H = this.viewH || this.wrap.clientHeight; // (from resize: reading them here forced a layout every frame)
    [...el.children].forEach((node, i) => {
      const m = list[i];
      if (!m) { if (node.style.display !== 'none') node.style.display = 'none'; return; }
      v.set(m.x, m.y, m.z).project(cam);
      const behind = v.z > 1;
      let sx = (v.x * 0.5 + 0.5) * W; let sy = (-v.y * 0.5 + 0.5) * H;
      if (behind) { sx = W - sx; sy = H - 40; }
      sx = clamp(sx, 24, W - 24); sy = clamp(sy, 60, H - 60);
      node.style.display = '';
      node.className = `rv-marker ${m.cls}`;
      node.style.transform = `translate(${sx}px, ${sy}px)`;
      const d = Math.hypot(m.x - cam.position.x, m.z - cam.position.z);
      this.setText(node.lastChild, `${m.text ? `${m.text} · ` : ''}${Math.round(d)} m`);
    });
  },

  renderList() {
    const h = this.h;
    const s = this.state;
    if (!s) return;
    if (this.time - (this.listAt || -9) < 0.5) return;
    this.listAt = this.time;
    const rows = [];
    for (const H of this.vs) {
      const v = H.v || {}; const T = typeOf(v.type);
      rows.push(h('div.rv-list-row.verity', { style: { '--vt': T.color } }, h('span', T.icon), h('b', `${v.id ? this.nameOf(v.id) : 'Bot'}${H.i === this.myI ? ' (you)' : ''}`), h('span', T.name)));
    }
    if (this.vs.length && this.eventId === 'warzone' && this.war) rows.push(h('div.rv-list-row.verity', h('span', '⚔️'), h('b', `Respawns left: you ${this.war.lives.h} · him ${this.war.lives.v}`), h('span', ''))); // (warzonefx.js)
    else if (this.vs.length) rows.push(h('div.rv-list-row.verity', h('span', '🧠'), h('b', `${this.brains || 0} brain${this.brains === 1 ? '' : 's'} eaten`), h('span', '')));
    for (const r of this.roster || []) {
      const t = this.remotes.get(r.id);
      const st = (t && t.t.s) || r.status;
      const icon = st === 'alive' ? '🫣' : st === 'dead' ? '⏳' : st === 'grabbed' ? '😱' : st === 'eaten' ? '🧠' : st === 'escaped' ? '🏃' : st === 'nuked' ? '☢️' : st === 'verity' ? '🫥' : st === 'zombie' ? '🧟' : '👋';
      const tcHim = this.role === 'verity' && this.tcHim && this.tcHim.id === r.id; // (The Turncoat: him only: turncoatfx.js)
      rows.push(h(`div.rv-list-row.${st}`, h('span', icon), h('b', this.nameOf(r.id) + (r.id === this.ctx.me ? ' (you)' : '') + (tcHim ? ' 🎭' : '')), h('span', tcHim ? (st === 'alive' ? 'the turncoat · on your side' : 'the turncoat') : st === 'alive' ? 'hiding' : st === 'verity' ? 'one of him now' : st === 'zombie' ? (this.fun ? 'a tagger' : 'a zombie') : st === 'dead' ? 'respawning' : st)));
    }
    this.el.list.replaceChildren(h('div.rv-list-title', 'In the Backrooms'), ...rows, ...this.missionRows()); // (and your missions: missionfx.js)
  },
};

function h2(game, icon) { return game.h('span.rv-feed-icon', icon); }
