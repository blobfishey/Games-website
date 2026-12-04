// Run from Verity — the lobby's how-to-play on a touch screen: the key names swapped for the touch buttons (the room
// view asks window.bullisGameText.runfromverity for its words: funtext.js registerRoomText). In a round, every hint
// already goes through keyHint (keys.js), which does the same from the game's own touch mode (touch.js).

let lastTouch = null; // (whatever was used last: a finger or a mouse; null till one is)

/** Is this a touch screen right now (a finger last, or a touch-only screen before anything's been used)? */
export function touchNow() {
  if (lastTouch != null) return lastTouch;
  try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches; } catch { return false; }
}

/** Watch for a finger or a mouse (once), and have the room view redraw its words when it changes. */
export function watchTouch() {
  if (typeof window === 'undefined' || window.__rfvTouchWatch) return;
  window.__rfvTouchWatch = true;
  window.addEventListener('pointerdown', (e) => {
    const t = e.pointerType === 'touch' || e.pointerType === 'pen' ? true : e.pointerType === 'mouse' ? false : null;
    if (t == null || t === touchNow()) { if (t != null) lastTouch = t; return; }
    lastTouch = t;
    window.dispatchEvent(new CustomEvent('bullis:gametext'));
  }, true);
}

// whole lines (the two key lists), then words
const LINES = [
  [/^Hiders: WASD.*$/, 'Hiders, on a touch screen: put your left thumb down anywhere in the bottom-left to walk (push past the ring to run), drag anywhere else to look. The big button in the right-hand corner shoots (hold it for an automatic), and round it only what you can use right now: 🎯 aim, ✋ use (hold it), 🔄 reload, 📦 a block, your ability, 🤲 objects, 🧨 TNT, 👊 punch, 🔦 flashlight, 🥛 drink; 🏃 run and 🧎 crouch over the stick; ⏸ 📋 💬 ⋯ along the top. (The game\'s 🎮 Touch controls page has them all.)'],
  [/^Verity: click to grab.*?(?=With more than one of you)/, 'Verity, on a touch screen: the stick to crawl, drag to look, the big ✋ to grab (then you can\'t move or turn till you\'ve eaten them, or they shoot you off), and your abilities round it, each with its cooldown: 💨 lunge, 💥 smash a breaker that\'s on (once a minute, from 30 seconds into the hunt: get right up to it), 💡 flicker the lights, 👻 ghost, 🌀 noclip through a wall, 🧠 sense everyone, 🔌 blackout, ✨ your type\'s special; 🗺️ the map, and taunt 😈 in ⋯. '],
];
const WORDS = [
  [/\b([Hh])old E\b/g, '$1old ✋'], [/\(E\)/g, '(✋)'], [/\bE (picks|to pick)/g, '✋ $1'], [/\(E, beside/g, '(✋, beside'], [/open it with E\b/g, 'open it with ✋'],
  [/\bX puts it down/g, '📤 puts it down'], [/\bV picks one up/g, '🤲 picks one up'], [/\bV again\b/g, '🤲 again'], [/\bT \(or a click\) throws/g, '🤾 (the big button) throws'],
  [/\bB to put a block down \(click to place it\)/g, '📦 to put a block down (the big button places it)'], [/while you hold Tab\b/g, 'while 📋 is open'],
  [/\bH fills\b/g, 'its button fills'], [/\b([Hh])old H\b/g, '$1old its button'], [/\bH ([a-z])/g, 'its button $1'],
  [/\(C\)/g, '(🟡)'], [/\bHold C\b/g, 'Hold 🟡'], [/\(B\)/g, '(📦)'], [/\bB next to one\b/g, '📦 next to one'], [/\bB again\b/g, '📦 again'],
  [/\bF disguises\b/g, '✨ disguises'], [/holding F\b/g, 'holding ✨'], [/\bF calls\b/g, '✨ calls'], [/\(F again/g, '(✨ again'],
  [/click to burst out/g, 'tap ✋ to burst out'], [/\bclick your gun\b/g, 'tap your gun'], [/\bClick a part\b/g, 'Tap a part'], [/\bclick one you own\b/g, 'tap one you own'],
  [/⌨️ Keybinds/g, '🎮 Touch controls'],
];

/** The words for a touch screen. */
export function touchText(text) {
  if (typeof text !== 'string') return text;
  let t = text;
  for (const [re, to] of LINES) t = t.replace(re, to);
  for (const [re, to] of WORDS) t = t.replace(re, to);
  return t;
}
