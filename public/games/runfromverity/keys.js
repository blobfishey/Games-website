// Run from Verity — the keys, and changing them (the ⌨️ Keys screen on the start screen: hud.js). They're kept in
// this browser (localStorage), one set for hiding and one for playing him. Every key handler (hider.js, seeker.js,
// tasks.js, client.js), every key hint on the screen, and the guide on the start screen go through these. Mouse
// buttons count as keys ('Mouse2' is the right button, 'Mouse1' the middle, 'Mouse3'/'Mouse4' the side ones: client.js
// turns their clicks into key presses), all but the left one: that always shoots (or grabs, as him), and Esc (it lets
// go of the mouse). A third set, 'other', has the job screens' key, his three vents to drop from (put down: ventfx.js),
// and the Gunsmith's keys (gunsmith.js: its laser test, looking through the sight, putting the view back).

import { TOUCH_ICONS } from './touch.js';

const KEYS_KEY = 'bullis.runfromverity.keys';

/** What can be bound, for each side: [id, what it does, its default keys]. */
export const ACTIONS = {
  hider: [
    ['forward', 'Walk forward', ['KeyW', 'ArrowUp']],
    ['back', 'Walk back', ['KeyS', 'ArrowDown']],
    ['left', 'Step left', ['KeyA', 'ArrowLeft']],
    ['right', 'Step right', ['KeyD', 'ArrowRight']],
    ['run', 'Run (hold)', ['ShiftLeft', 'ShiftRight']],
    ['aim', 'Aim · the scope or sights (hold)', ['Mouse2']],
    ['crouch', 'Crouch (on / off)', ['KeyC']],
    ['crouchHold', 'Crouch (hold)', ['ControlLeft', 'ControlRight']],
    ['use', 'Use · hold on a breaker, a door, a button', ['KeyE']],
    ['reload', 'Reload', ['KeyR']],
    ['swap', 'Secondary: draw your sidearm (and put it back), or hold to aim a grenade and let go to throw', ['KeyJ']],
    ['melee', 'Melee · punch, or shoulder him with your hands full', ['KeyK']],
    ['laser', 'Laser on / off', ['KeyL']],
    ['flash', 'Flashlight', ['KeyF']],
    ['block', 'Put a block down', ['KeyB']],
    ['drink', 'Drink almond water', ['KeyQ']],
    ['tnt', 'Throw TNT', ['KeyG']],
    ['drop', 'Put down what you\'re carrying (a part, the cash box)', ['KeyX']],
    ['grab', 'Pick up an object · put it down where the ghost is', ['KeyV']],
    ['toss', 'Throw the object you\'re carrying (a click does too)', ['KeyT']],
    ['ping', 'Ping for your team', ['KeyZ']],
    ['getup', 'Get up when he swats you (mash it)', ['Space']],
    ['gear', 'Use your ability (hold it for the laptop)', ['KeyH']],
    ['nvg', 'Night vision goggles on / off (if that\'s your ability)', ['KeyN']],
    ['vote', 'The Turncoat: call a vote (then a number key picks, 0 skips)', ['KeyY']],
    ['main', 'Main weapon: put the snowballs (or your sidearm) away', ['Digit1']],
    ['tcCut', 'The Turncoat (if it\'s you): ✂️ cut the breaker you\'re at', ['Digit1']],
    ['tcMark', 'The Turncoat (if it\'s you): 🎯 mark who you\'re looking at for him', ['Digit2']],
    ['tcJam', 'The Turncoat (if it\'s you): 🔧 jam the gun of who you\'re looking at', ['Digit3']],
    ['list', "Who's left (hold)", ['Tab']],
  ],
  verity: [
    ['forward', 'Crawl forward', ['KeyW', 'ArrowUp']],
    ['back', 'Crawl back', ['KeyS', 'ArrowDown']],
    ['left', 'Crawl left', ['KeyA', 'ArrowLeft']],
    ['right', 'Crawl right', ['KeyD', 'ArrowRight']],
    ['lunge', 'Lunge', ['ShiftLeft', 'ShiftRight']],
    ['sabotage', 'Smash a breaker (Cashout: hold it at the cashout to steal)', ['KeyQ']],
    ['flicker', 'Flicker the lights', ['KeyE']],
    ['ghost', 'Send your ghost', ['KeyR']],
    ['noclip', 'Noclip through a wall', ['Space']],
    ['sense', 'Sense them', ['Digit2']],
    ['blackout', 'Blackout', ['Digit3']],
    ['form', 'Your ball / your true form', ['KeyC']],
    ['boxes', 'Parcels · climb in / out', ['KeyB']],
    ['special', "Your type's special (Falsity's disguise, the Lord's copies)", ['KeyF']],
    ['taunt', 'Taunt', ['KeyT']],
    ['mirror', 'Step through a mirror (The Other Side)', ['KeyG']],
    ['camera', 'First / third person', ['KeyV']],
    ['map', 'Big map', ['KeyM']],
    ['list', "Who's left (hold)", ['Tab']],
  ],
  // (the rest: a job on the screen while you hide, and his picks while he's gone; their own set, so they can share
  // keys with the two above)
  other: [
    ['job', 'In a job on the screen: pull the big switch, or stop the laptop\'s cursor', ['Space']],
    ['back1', 'Verity, put down: drop from vent 1', ['Digit1']],
    ['back2', 'Verity, put down: drop from vent 2', ['Digit2']],
    ['back3', 'Verity, put down: drop from vent 3', ['Digit3']],
    ['gsLaser', 'Gunsmith: laser test on / off', ['KeyL']],
    ['gsLook', 'Gunsmith: look through the sight', ['KeyV']],
    ['gsView', 'Gunsmith: put the view back', ['Digit0']],
  ],
  // 🧗 Parkour practice (parkour/client.js; its own ⌨️ Keys in its pause screen). A left click always punches too.
  parkour: [
    ['forward', 'Forward', ['KeyW', 'ArrowUp']],
    ['back', 'Back', ['KeyS', 'ArrowDown']],
    ['left', 'Left', ['KeyA', 'ArrowLeft']],
    ['right', 'Right', ['KeyD', 'ArrowRight']],
    ['jump', 'Jump', ['Space']],
    ['sprint', 'Sprint (hold; never runs out)', ['ShiftLeft', 'ShiftRight']],
    ['punch', 'Punch (a left click does too)', ['KeyF']],
    ['camera', 'First / third person', ['KeyV']],
    ['fly', 'Staff: fly on / off', ['KeyE']],
    ['down', 'Staff, flying: down (Jump goes up)', ['KeyQ']],
  ],
};

/** The keys nobody can bind (Esc lets go of the mouse, and cancels picking a key; the left button shoots). */
const RESERVED = new Set(['Escape', 'Mouse0']);

export function defaultKeys() {
  const out = {};
  for (const [side, list] of Object.entries(ACTIONS)) out[side] = Object.fromEntries(list.map(([id, , keys]) => [id, keys.slice()]));
  return out;
}

/** This browser's keys (the defaults, with whatever's been changed on top). */
export function loadKeys() {
  const out = defaultKeys();
  try {
    const saved = JSON.parse(localStorage.getItem(KEYS_KEY));
    for (const side of Object.keys(out)) {
      for (const id of Object.keys(out[side])) {
        const k = saved && saved[side] && saved[side][id];
        if (Array.isArray(k) && k.length && k.every((c) => typeof c === 'string' && c && !RESERVED.has(c))) out[side][id] = k.slice(0, 3);
      }
      // (an action that's new since they saved: its default key only if nothing of theirs is on it already)
      if (!saved || !saved[side]) continue;
      const theirs = new Set(Object.keys(out[side]).filter((id) => saved[side][id]).flatMap((id) => out[side][id]));
      for (const id of Object.keys(out[side])) if (!saved[side][id]) { const free = out[side][id].filter((c) => !theirs.has(c)); if (free.length) out[side][id] = free; }
    }
  } catch { /* (none saved, or storage is off: the defaults) */ }
  return out;
}

export function saveKeys(keys) {
  try { localStorage.setItem(KEYS_KEY, JSON.stringify(keys)); } catch { /* ignore */ }
}

/**
 * Put an action on a key (just that one). Whatever else on that side had the key gets this action's old keys
 * instead (a swap), so nothing's ever left without one. Returns the id of the action it swapped with, or null.
 */
export function bindKey(keys, side, id, code) {
  if (!keys[side] || !keys[side][id] || !code || RESERVED.has(code)) return null;
  const old = keys[side][id];
  let swapped = null;
  for (const [other, list] of Object.entries(keys[side])) {
    if (other === id || !list.includes(code)) continue;
    const rest = list.filter((c) => c !== code);
    keys[side][other] = rest.length ? rest : old.filter((c) => c !== code).slice(0, 1);
    if (!keys[side][other].length) keys[side][other] = old.slice(0, 1);
    swapped = other;
  }
  keys[side][id] = [code];
  return swapped;
}

const NAMES = {
  ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt',
  MetaLeft: '⌘', MetaRight: 'R ⌘', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: '⌫', CapsLock: 'Caps',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[',
  BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
  Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  Mouse1: 'Middle-click', Mouse2: 'Right-click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
};

/** A key's name, as it's printed on it ('KeyE' → 'E', 'ShiftLeft' → 'Shift', 'Digit2' → '2'). */
export function keyName(code) {
  if (!code) return '—';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return NAMES[code] || code;
}

/** All of an action's keys, named (a left-and-right pair counts once: 'Shift', 'Ctrl'). */
export function keysLabel(codes) {
  const names = [];
  for (const c of codes || []) {
    const n = keyName(c).replace(/^R (Shift|Ctrl|Alt|⌘)$/, '$1');
    if (!names.includes(n)) names.push(n);
  }
  return names.join(' / ') || '—';
}

/** The game's side of it (mixed into the game class: `this` is the game; this.binds is loadKeys()). */
export const KeysMixin = {
  /** Do hints show the touch buttons (touch mode, and no key pressed since the last touch: touch.js)? */
  touchHints() { return Boolean(this.touch && !this.keysLast); },

  /** "Click" (the left button), or on a touch screen "Tap 🔫" / "Tap ✋" (the big button: touch.js). lower: mid-sentence. */
  clickHint(side = this.role === 'verity' ? 'verity' : 'hider', lower = false) {
    if (!this.touchHints()) return lower ? 'click' : 'Click';
    return `${lower ? 'tap' : 'Tap'} ${side === 'verity' ? '✋' : '🔫'}`;
  },

  /** "click" / "tap" (watching someone: a tap on the view switches who). */
  tapWord(lower = true) { return this.touchHints() ? (lower ? 'tap' : 'Tap') : (lower ? 'click' : 'Click'); },

  /** Is a key for this action held down right now? side: 'hider' or 'verity'. */
  held(side, id) {
    const k = this.binds[side] && this.binds[side][id];
    return Boolean(k && k.some((c) => this.keys.has(c)));
  },

  /** The action a key does on this side (or null). */
  actionOf(side, code) {
    for (const [id, list] of Object.entries(this.binds[side] || {})) if (list.includes(code)) return id;
    return null;
  },

  /** The key for an action, named for a hint ('E', 'Shift'); hold: "Hold E". On a touch screen, its button. */
  keyHint(side, id, hold = false) {
    const icons = this.touchHints() && TOUCH_ICONS[side];
    const touch = icons && ((id === 'gear' || id === 'nvg') && side === 'hider' && this.gearDef ? this.gearDef().icon : icons[id]); // (your ability's own icon)
    const k = touch || keyName((this.binds[side] && this.binds[side][id] || [])[0]);
    return hold ? `Hold ${k}` : k;
  },

  /** The four movement keys, named the way they're usually written: 'WASD' (or 'ZQSD', or '↑ ← ↓ →'). */
  moveKeys(side) {
    if (this.touchHints()) return 'The stick';
    const n = ['forward', 'left', 'back', 'right'].map((id) => keyName((this.binds[side][id] || [])[0]));
    return n.every((x) => x.length === 1) ? n.join('') : n.join(' ');
  },

  /** Text from the server with keys in it ({v:boxes}, {h:use}): this player's keys. */
  fillKeys(text) {
    return String(text || '').replace(/\{([hv]):(\w+)\}/g, (m, s, id) => this.keyHint(s === 'h' ? 'hider' : 'verity', id));
  },
};
