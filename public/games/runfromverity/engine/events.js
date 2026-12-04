// Run from Verity — the Events: something different about every round. Shared by the server (which runs them) and
// the browsers (which show them, and draw the ones you can see: the mist, the dark, the blood moon, the rubble).
// Picked at random each round unless the host picks one (the Event setting); the countdown before the round reveals
// it. `text` is what hiders are told; `him` is what he's told.

export const EVENTS = {
  cardboard: {
    id: 'cardboard', name: 'Cardboard Kingdom', icon: '📦', color: '#e0a85a',
    text: 'Unlimited building. Endless boxes for everyone, and they go up in a blink: wall him out, build forts, box in the breakers. But he\'s had practice. He rips through them in a half a second.',
    him: 'They have endless boxes tonight. You rip through them in a half a second.',
  },
  crumbling: {
    id: 'crumbling', name: 'The Crumbling', icon: '🏚️', color: '#c9a978',
    text: 'The level is falling apart. Whole stretches of wall are already rubble, and every half a minute another part caves in with a roar. Listen for the rumble: it might open a way out, or open you up to him.',
    him: 'The walls are coming down all round. A collapse right on top of you stuns you for a moment.',
  },
  mist: {
    id: 'mist', name: 'The Mist', icon: '🌫️', color: '#cfc7a4',
    text: 'A thick, sour fog has rolled in. You can see a few metres, and so can he. Sound carries further in it, and a flashlight just lights up the fog.',
    him: 'You can barely see in the fog, but sound carries: you hear them from further away.',
  },
  doppel: {
    id: 'doppel', name: 'Doppelgänger', icon: '👯', color: '#a77bff',
    text: 'There are two of him. One is a hollow copy: it can\'t eat you, but it hunts like him and sounds like him, and when it reaches you it screams in your face and shows him where you are. One bullet breaks a copy (it re-forms somewhere else). Which one\'s real?',
    him: 'A hollow copy of you hunts with you. It can\'t eat them, but it scares them and shows you where they are.',
  },
  payday: {
    id: 'payday', name: 'Payday', icon: '💵', color: '#3ddc84',
    text: 'Cash is scattered all over the floor: real money for your account, if you live to spend it, and the whole round pays half as much again. But cash rustles when you pick it up, and he hears it. If he gets you, everything you were carrying spills out.',
    him: 'There\'s cash everywhere, and you hear every bill they pick up. The round pays half as much again.',
  },
  roulette: {
    id: 'roulette', name: 'Gun Roulette', icon: '🎰', color: '#ff7a3d',
    text: 'Everyone gets a random gun from the armory, and every 60 seconds the wheel spins again (fresh ammo each time). Every so often it lands on something nobody should have.',
    him: 'Their guns change every minute. Sooner or later one of them gets something terrible.',
  },
  dark: {
    id: 'dark', name: 'Lights Out', icon: '🌑', color: '#7d93d6',
    text: 'Every panel in the level is dead. All you have is the light you carry: your flashlight won\'t run out tonight, but in the dark it\'s a beacon. The breakers and the exit glow faintly.',
    him: 'Every light is dead. They\'re blind without their flashlights, and a flashlight is a beacon to you.',
  },
  bloodmoon: {
    id: 'bloodmoon', name: 'Blood Moon', icon: '🩸', color: '#ff4040',
    text: 'He\'s starving. He\'s faster and angrier, his tricks recharge in half the time, and every so often he howls and feels where you all are. But he\'s brittle: two carbine hits put him down, and he\'s back in half the time.',
    him: 'You\'re starving: faster, your tricks recharge twice as fast, and you howl to feel where they are. But two hits put you down.',
  },
  drops: {
    id: 'drops', name: 'Supply Drops', icon: '🪂', color: '#4fc3f7',
    text: 'Every 40 seconds something crashes down through the ceiling: ammo, almond water, boxes, and sometimes a gun from the armory, yours for the round if you get there first. Everyone hears where it lands. So does he.',
    him: 'Supplies crash through the ceiling every 40 seconds. You hear where. They\'ll come running.',
  },
  haunted: {
    id: 'haunted', name: 'Haunted', icon: '👻', color: '#9fe8ff',
    text: 'His ghosts don\'t fade tonight. A new one drifts in every 30 seconds (up to five) and wanders until someone shoots it, shrieking at whoever it finds and showing them to him.',
    him: 'Your ghosts don\'t fade: a new one drifts out every 30 seconds and hunts on its own.',
  },
  adrenaline: {
    id: 'adrenaline', name: 'Adrenaline', icon: '⚡', color: '#ffe14d',
    text: 'Everyone\'s wired. You never run out of breath and you run faster. He crawls and lunges faster too, and his lunge recharges sooner. Fast and loud.',
    him: 'You\'re wired: you crawl and lunge faster, and your lunge recharges sooner. So are they: they never tire.',
  },
};

export const EVENT_ORDER = ['cardboard', 'crumbling', 'mist', 'doppel', 'payday', 'roulette', 'dark', 'bloodmoon', 'drops', 'haunted', 'adrenaline'];

/** The round's Event: the one asked for, or a random one (not the same as last round). 'none': a classic round. */
export function pickEvent(setting, last = null, rnd = Math.random) {
  if (setting === 'none') return null;
  if (EVENTS[setting]) return setting;
  const pool = EVENT_ORDER.filter((id) => id !== last);
  return pool[Math.floor(rnd() * pool.length)];
}
