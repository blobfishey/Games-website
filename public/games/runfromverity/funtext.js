// Run from Verity — 🌈 Fun mode's words (nothing scary). Shared by the game (client.js, through fun.js), its lobby
// panel (lobby.js) and the room's chat and results (the room view asks window.bullisGameText.runfromverity: see
// registerRoomText). The server never changes what it sends: a Fun-mode browser rewrites it as it arrives, so a
// normal-mode player in the same room reads the normal game.
//
// Fun mode is on for a player if they turned it on for themselves (the start screen or the lobby panel: saved in this
// browser, with the rest of the game's prefs) or the room's Mode setting is Fun.

import { LEVELS } from './engine/levels.js';
import { EVENTS } from './engine/events.js';
import { touchNow, touchText, watchTouch } from './touchtext.js';

const PREFS_KEY = 'bullis.runfromverity.prefs'; // (hud.js loadPrefs: the same object)

/** Did this player turn Fun mode on for themselves? */
export function funPref() {
  try { return Boolean((JSON.parse(localStorage.getItem(PREFS_KEY)) || {}).fun); } catch { return false; }
}

/** Turn it on or off for this player (kept with the game's other prefs). */
export function setFunPref(on) {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
    p.fun = Boolean(on);
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent('bullis:gametext')); } catch { /* ignore */ } // (the lobby and the results redraw)
}

/** Fun mode for this player: their own toggle, or the room's setting (settings: the room's, or the round's state). */
export const funOn = (settings) => funPref() || Boolean(settings && settings.mode === 'fun');

// ------------------------------------------------------------- the levels, the Events, his taunts
/** Each level, as Fun mode tells it (its name, lore, his lore, what the chat says, the loading bar). */
export const FUN_LEVELS = {
  level0: {
    lore: 'One wrong step in the office and the walls went sunny yellow. Soft carpet, the gentle hum of the lights, rooms that go on and on: the best place in the world for hide and seek. Verity followed you in, and he\'s so happy to see you. He wants to play!',
    loreHim: 'They ran off to play hide and seek in the yellow rooms without you! Go and find them, and tag every one of them before the time\'s up. Ask me anything: I know where they\'re hiding.',
    announce: '🟨 Level 0. The sunny yellow rooms.',
    loading: ['Fluffing the carpet…', 'Painting the walls sunny…', 'Hanging the bunting…', 'Folding paper hats…', 'Tying bows on the breakers…', 'Opening the party…', 'Painting the corridor…'],
  },
  level1: {
    lore: 'You bounced down onto a giant toy warehouse! Racks full of parcels, loading bays with big roll-up doors, a car park with painted bays to race along, offices with spinny chairs, and a conveyor belt carrying boxes round and round. The lights twinkle on and off like fairy lights, and somewhere down an aisle something tall and friendly is counting to thirty.',
    loreHim: 'They\'ve hidden among the racks, the loading bays, the car park and the offices. Count to thirty, then go and find them!',
    announce: '🏭 Level 1. The toy warehouse: racks, loading bays, a car park and a conveyor belt full of boxes.',
    loading: ['Pouring the concrete…', 'Stacking the parcels…', 'Painting the car park…', 'Filling the puddles…', 'Starting the conveyor…', 'Hanging the fairy lights…', 'Tying bows on the breakers…'],
  },
  level2: {
    lore: 'Down a ladder into the splashiest tunnels ever! A stream runs down the middle of every one with little bridges to cross it, pipes bonk and whistle on the walls, and puffs of sparkly bubble-mist pop out of the vents. Listen: that pitter-patter isn\'t the drips. It\'s long, friendly fingers, coming to find you.',
    loreHim: 'Into the splashy tunnels! They can paddle through the streams if they like: you\'ll hear the splashing. The bubble-mist makes them sneeze. Every bend is a corner they might be hiding round.',
    announce: '🔧 Level 2. Pipe Dreams: splashy tunnels, little bridges and puffs of bubble-mist.',
    loading: ['Laying the bricks…', 'Filling the streams…', 'Painting the pipes every colour…', 'Building the little bridges…', 'Blowing the bubble-mist…', 'Polishing the valves…', 'Tying bows on the breakers…'],
  },
  level3: {
    lore: 'A power station full of twinkly lights! Giant green turbines whirl round like spinning tops behind the railing, the control room blinks every colour, the transformers out in the yard hum a cosy tune, and little rainbow sparkles fizz between their tops. The pipes gurgle merrily, and someone\'s giggling in the cable tunnels. That\'s not your imagination: Verity\'s here to play.',
    loreHim: 'The Electrical Station: turbines, tunnels and twinkly lights. Every corner might have someone hiding round it. Go and say hello!',
    announce: '⚡ Level 3. The Electrical Station: whirly turbines, twinkly lights and humming transformers.',
    loading: ['Laying the bricks…', 'Spinning the turbines…', 'Stringing the fairy lights…', 'Tuning the transformers…', 'Lighting up the control room…', 'Giggling…', 'Tying bows on the breakers…'],
  },
  level5: {
    name: 'Party Hotel',
    lore: 'The elevator opened on the comfiest hotel ever: red-and-gold wallpaper, a soft carpet runner, and one long hallway that goes round and round in a loop. Every room is made up with fluffy pillows, a tea trolley rolls by all on its own, and a band is playing in the ballroom under the sparkly chandelier. Someone very tall has just checked in, and he\'s brought party hats.',
    loreHim: 'The hotel: one hallway round and round, and cosy rooms off both sides. They\'ll run the loop. Say hello from the other way round!',
    announce: '🏨 Level 5. The Party Hotel: one hallway round and round, and the band never stops.',
    loading: ['Hanging the wallpaper…', 'Rolling out the runner…', 'Numbering the doors…', 'Fluffing the pillows…', 'Polishing the brass…', 'Lighting the chandelier…', 'Tuning the band…', 'Baking the cake…'],
  },
  military: {
    name: 'The Pillow Fort',
    lore: 'The biggest pillow fort ever, deep underground! Bunk beds with fluffy blankets, a mess hall with the snacks laid out, a briefing room with a treasure map on the table, and radios that beep little tunes. Trucks and jeeps to play on in the motor pool, and out past the gallery the spotlights twirl round the hangar like a disco. Now and then the party lights spin! Verity\'s here, and he wants to play.',
    loreHim: 'The pillow fort: long corridors, cosy rooms with one door, trucks to hide behind. When the party lights spin, they\'ll be watching the lights. Go and find them!',
    announce: '🎖️ Level B9. The Pillow Fort: bunk beds, snacks, a treasure map and spinning party lights.',
    loading: ['Fluffing the bunks…', 'Laying out the snacks…', 'Drawing the treasure map…', 'Washing the trucks…', 'Tuning the radios to the good songs…', 'Stacking the cushions…', 'Testing the party lights…'],
  },
  containment: {
    name: 'The Curiosity Annex',
    lore: 'A shiny white museum of curious things! Every corridor has its own rainbow stripe to follow, the airlocks puff bubbly mist, and behind the big windows the exhibits are showing off: a cube that floats and twirls, a light that hums a happy tune, a fern that plays hide and seek when you look away, and a mug of cocoa that never runs out. Now and then the lights do a colour show. Verity\'s come to visit, and he loves curious things.',
    loreHim: 'The Curiosity Annex: long white corridors, rooms with one door, bubbly airlocks. When the colour show starts, they\'ll be watching the lights. The exhibits are cheering you on!',
    announce: '🧪 Level K3. The Curiosity Annex: rainbow stripes, bubbly airlocks and the friendliest exhibits.',
    loading: ['Polishing the windows…', 'Painting the rainbow stripes…', 'Filling the mug with cocoa…', 'Teaching the fern a new game…', 'Twirling the cube…', 'Blowing the bubbles…'],
  },
  poolrooms: {
    name: 'The Splash Rooms',
    lore: 'The comfiest swimming baths ever! Warm water, white tiles that go on and on, rubber ducks bobbing in the deep end, and a big yellow slide that comes right out of the wall. The light dances on the ceiling, the drips go plink-plonk, and every room has a pool or a paddle. Verity\'s here in his armbands, and he wants to play splash.',
    loreHim: 'The Splash Rooms: paddling pools, pillars to hide behind, and a slide! The water slows everyone down, you too, and you\'ll all hear the splashing. Go and find them!',
    announce: '🛟 Level 37. The Splash Rooms: paddling pools, a big slide and rubber ducks.',
    loading: ['Filling the paddling pools…', 'Blowing up the rubber ducks…', 'Warming the water…', 'Waxing the slide…', 'Folding the fluffy towels…', 'Counting the bubbles…'],
  },
  mall: {
    name: 'The Toy Mall',
    lore: 'A giant shopping centre all to yourself, after closing time! The fountain sparkles, the shop signs glow every colour, the music plays your favourite song, and the rocket ride by the fountain lights up and plays a tune all on its own. The mannequins are waving hello. Verity\'s come shopping, and he wants to play.',
    loreHim: 'The Toy Mall: shops with a back door, a food court full of tables, and long corridors behind it all. The fountain and the music cover your footsteps. Go and say hello!',
    announce: '🛍️ Level LG. The Toy Mall: a sparkly fountain, glowing signs and a rocket ride.',
    loading: ['Switching on the signs…', 'Topping up the fountain…', 'Polishing the rocket ride…', 'Choosing the music…', 'Dressing the mannequins…', 'Lining up the trolleys…'],
  },
  subway: {
    name: 'The Choo-Choo Station',
    lore: 'A toy train station deep under the city! The boards say the trains are off to Teddy Town and Bubble Bay, a shiny train whooshes past with all its lights on and a toot-toot, and the ticket machines print smiley tickets. Verity\'s waiting on the platform, and he\'s brought a picnic.',
    loreHim: 'The Choo-Choo Station: long platforms, a cosy corridor behind them, little staff rooms. When a train whooshes past, nobody hears you coming. Go and find them!',
    announce: '🚇 Level N1. The Choo-Choo Station: whooshing trains, glowing boards and smiley tickets.',
    loading: ['Polishing the train…', 'Printing smiley tickets…', 'Writing the boards…', 'Sweeping the platform…', 'Practising the whistle…', 'Packing the picnic…'],
  },
  warehouse: {
    name: 'The Toy Warehouse',
    lore: 'The elevator bumped, wobbled and stopped. Outside there\'s a giant toy warehouse: aisles of pallets and crates up to the roof, and lights everywhere. The elevator needs some parts: they\'re out there somewhere, chirping like birds.',
    loreHim: 'Their elevator stopped at your warehouse. They\'ll have to come out and carry the parts back one piece at a time. Wait by the racks and say hello.',
    announce: '📦 The toy warehouse. The elevator stopped here.',
    loading: ['Stacking the pallets…', 'Wrapping the presents…', 'Bolting the racks…', 'Switching on the lights…'],
  },
};

/** The Events, as Fun mode tells them (only what changes). */
export const FUN_EVENTS = {
  crumbling: {
    name: 'The Big Tumble', icon: '🧱',
    text: 'The level is a giant tower of blocks! Whole stretches of wall have tumbled down already, and every half a minute another bit topples over with a bonk. Listen for the rumble: it might open a way out, or open you up to him.',
    him: 'The walls keep tumbling down. One landing right on you makes you dizzy for a moment.',
  },
  mist: {
    name: 'Candyfloss Mist', icon: '🍭',
    text: 'A soft pink candyfloss mist has rolled in. You can see a few metres, and so can he. Sound carries further in it, and a flashlight just lights up the mist.',
    him: 'You can barely see in the candyfloss mist, but sound carries: you hear them from further away.',
  },
  doppel: {
    text: 'There are two of him! One is a bouncy copy: it can\'t tag you, but it plays like him and sounds like him, and when it reaches you it shouts "Boo!" and shows him where you are. One bullet pops a copy (it comes back somewhere else). Which one\'s real?',
    him: 'A bouncy copy of you plays along. It can\'t tag them, but it surprises them and shows you where they are.',
  },
  roulette: { him: 'Their guns change every minute. Sooner or later one of them gets something silly.' },
  dark: {
    name: 'Glow Party', icon: '🪩',
    text: 'The lights are turned down low for a glow party. Your flashlight won\'t run out tonight, but it\'s a beacon. The breakers and the exit glow.',
    him: 'The lights are low tonight. A flashlight is a beacon to you.',
  },
  bloodmoon: {
    name: 'Rainbow Moon', icon: '🌈',
    text: 'He\'s had far too much cake. He\'s faster and sillier, his tricks recharge in half the time, and every so often he sings out and knows where you all are. But he\'s wobbly: two carbine hits tire him out, and he\'s back in half the time.',
    him: 'You\'ve had far too much cake: faster, and your tricks recharge twice as fast, and you sing out to find where they are. But two hits tire you out.',
  },
  haunted: {
    name: 'Friendly Ghosts',
    text: 'His ghosts don\'t fade tonight. A new one floats in every 30 seconds (up to five) and wanders until someone shoots it, giggling at whoever it finds and showing them to him.',
    him: 'Your ghosts don\'t fade: a new one floats out every 30 seconds and plays on its own.',
  },
};

/** An Event as Fun mode shows it (the catalog's, with Fun mode's words on top). */
export const funEvent = (ev) => (ev && FUN_EVENTS[ev.id] ? { ...ev, ...FUN_EVENTS[ev.id] } : ev);

/** His taunts, the server's TAUNTS by number (index.js), as Fun mode says them. */
export const FUN_TAUNTS = [
  'TAG, YOU\'RE IT! HEE HEE!', 'COME BACK AND PLAY!', 'I CAN HEAR YOU GIGGLING!', 'WHERE ARE YOU HIDING?', 'YOU\'RE MY BEST FRIEND!',
  'DON\'T GO! LET\'S PLAY!', 'NOBODY LEAVES THE PARTY!', 'I see you peeking!', 'Ask me anything. I love questions!', 'You were my favourite!',
  'Hide and seek is the best!', 'I just want a friend!', 'Let\'s all play together!', 'Ready or not, here I come!',
];

// ------------------------------------------------------------------- the words
/** Keep the case of what was there: ALL CAPS stays all caps, a capital first letter stays (names are left alone). */
function keepCase(was, now) {
  const letters = was.replace(/[^A-Za-z]/g, '');
  if (letters.length > 1 && letters === letters.toUpperCase()) return now.toUpperCase();
  if (/^[A-Z]/.test(was)) return now[0].toUpperCase() + now.slice(1);
  return now;
}

const forms = (map) => (m) => keepCase(m, map[m.toLowerCase()] ?? m);
/** "put him down": what happened ("You put him down!", "THEY PUT YOU DOWN") or what does it ("headshots put him down: three"). */
const putTense = (m, v, next) => (v === 'Put' ? 'tire' : v.toLowerCase() === 'puts' ? 'tires' : v.toLowerCase() === 'putting' ? 'tiring'
  : next === '!' || next === '.' || next == null || m === m.toUpperCase() ? 'tired' : 'tire');
const them = { your: 'you', their: 'them', his: 'him', her: 'her', my: 'me', our: 'us' };
const WHO = '(him|her|them|you|me|us|(?:lord )?verity|lovity|falsity|cruelty|obesity)(?: \\d)?'; // (him, or which of him: "Lovity 2")

// (in order: whole sentences and phrases first, single words last; every rule leaves nothing a later one would turn
// back, so running it twice changes nothing)
const RULES = [
  // the screens' own lines
  [/NUKE INCOMING/gi, (m) => keepCase(m, 'party popper incoming')],
  [/You didn't make it\. You're one of him now…/g, 'You got tagged! Now you\'re on his team…'],
  [/\bdidn't make it\b/gi, (m) => keepCase(m, 'got tagged')],
  [/Something is following…/g, 'Someone wants to play…'],
  [/He followed you in…/g, 'He followed you in to play…'],
  [/Locking the exit…/g, 'Opening the party…'],
  [/I see you\. All of you\./g, 'Peekaboo! I see all of you!'],
  [/Headphones on, lights off\. You will hear him before you see him\./g, 'Headphones on! You\'ll hear his happy jingle before you see him.'],
  [/⚠️ Something snapped!/g, '🎈 Boing! The elevator wobbled!'],
  [/…and it stuck\./g, '…and it stopped for a rest.'],
  [/\bthe dark warehouse\b/gi, (m) => keepCase(m, 'the toy warehouse')],
  [/\bdark warehouse\b/gi, (m) => keepCase(m, 'toy warehouse')],
  [/\bflattens most of the level\b/gi, 'covers most of the level in confetti'],
  [/\bcaught in the blast\b/gi, (m) => keepCase(m, 'caught in the confetti')],
  [/\bjump ?scares?\b/gi, (m) => keepCase(m, /s$/i.test(m) ? 'surprises' : 'surprise')],
  [/\bBlood Moon\b/g, 'Rainbow Moon'],
  [/\bTerror Hotel\b/g, 'Party Hotel'],
  [/\bstarving\b/gi, (m) => keepCase(m, 'full of cake')],
  // eating brains → tagging
  [/\bbrains? eaten\b/gi, (m) => keepCase(m, 'friends tagged')],
  [/\b(eat|eats|ate|eaten|eating) (your|their|his|her|my|our) brains?\b/gi, (m, v, w) => keepCase(m, `${{ eat: 'tag', eats: 'tags', ate: 'tagged', eaten: 'tagged', eating: 'tagging' }[v.toLowerCase()]} ${them[w.toLowerCase()]}`)],
  [/\b(eat|eats|ate|eaten|eating) ([^.,!?:;()]{1,40}?)'s brains?\b/gi, (m, v, who) => keepCase(m, `${{ eat: 'tag', eats: 'tags', ate: 'tagged', eaten: 'tagged', eating: 'tagging' }[v.toLowerCase()]} ${who}`)],
  [/\bhe eats your\b/gi, (m) => keepCase(m, 'he tags your')],
  [/\b(eaten|eating|eats|eat|ate)\b/gi, forms({ eaten: 'tagged', eating: 'tagging', eats: 'tags', eat: 'tag', ate: 'tagged' })],
  [/\b(meals?|chewing|chews|chew)\b/gi, forms({ meal: 'hug', meals: 'hugs', chewing: 'hugging', chews: 'hugs', chew: 'hug' })],
  [/\b(swallows|swallowed|swallowing|swallow|gulps|gulped|gulp)\b/gi, forms({ swallows: 'squishes', swallowed: 'squished', swallowing: 'squishing', swallow: 'squish', gulps: 'squishes', gulped: 'squished', gulp: 'squish' })],
  [/\b(brains|brain)\b/gi, forms({ brains: 'stars', brain: 'star' })],
  [/\b(your|their|its owner's) body\b/gi, (m, w) => keepCase(m, { your: 'you', their: 'them', "its owner's": 'its owner' }[w.toLowerCase()])],
  // putting him down → tiring him out
  [new RegExp(`\\b(put|puts|putting) ${WHO} down\\b`, 'gi'), (m, v, ...a) => keepCase(m, `${putTense(m, v, a[a.length - 1][a[a.length - 2] + m.length])} ${m.replace(/^\S+ | down$/gi, '')} out`)],
  [new RegExp(`\\b(knock|knocks|knocked) ${WHO} down\\b`, 'gi'), (m, v) => keepCase(m, `${{ knock: 'tire', knocks: 'tires', knocked: 'tired' }[v.toLowerCase()]} ${m.replace(/^\S+ | down$/gi, '')} out`)],
  [/\bput down\b/gi, (m) => keepCase(m, 'tired out')],
  [/\b(is|are|was) down\b/gi, (m, v) => keepCase(m, `${v} tired out`)],
  [/\bcollapses?\b/gi, (m) => keepCase(m, 'flops down')],
  // him coming for you → him wanting to play
  [/\bhe's coming\b/gi, (m) => keepCase(m, 'he wants to play')],
  [/\bhe is coming\b/gi, (m) => keepCase(m, 'he wants to play')],
  [/\b(hunt|hunts) (\w+) down\b/gi, (m, v, who) => keepCase(m, `${v.toLowerCase() === 'hunts' ? 'finds' : 'find'} ${who}`)],
  [/\b(hunting|hunts) (you|them|him|her|us)\b/gi, (m, v, who) => keepCase(m, `${v.toLowerCase() === 'hunts' ? 'plays' : 'playing'} tag with ${who}`)],
  [/\b(hunting|hunts|hunted|hunter|hunt)\b/gi, forms({ hunting: 'playing', hunts: 'plays', hunted: 'chased', hunter: 'seeker', hunt: 'game' })],
  [/\bstalk\b/gi, (m) => keepCase(m, 'sneak up on')],
  // the nuke → the party popper
  [/\bnuke vault\b/gi, (m) => keepCase(m, 'party vault')],
  [/\b(nuked|nuking|nukes|nuke|warheads|warhead)\b/gi, forms({ nuked: 'popped', nuking: 'popping', nukes: 'party poppers', nuke: 'party popper', warheads: 'poppers', warhead: 'popper' })],
  [/\b(explosions|explosion|explodes|exploded|explode)\b/gi, forms({ explosions: 'fireworks', explosion: 'firework', explodes: 'pops', exploded: 'popped', explode: 'pop' })],
  [/\b(blasts|blast)\b/gi, forms({ blasts: 'bursts', blast: 'burst' })],
  [/\b(erased|erases|erase)\b/gi, forms({ erased: 'sparkled', erases: 'sparkles', erase: 'sparkle' })],
  [/\blanded on\b/gi, (m) => keepCase(m, 'bounced onto')],
  [/\bcrushed\b/gi, (m) => keepCase(m, 'squished')],
  // tagged, not killed
  [/\b(killed|killing|kills|kill)\b/gi, forms({ killed: 'tagged', killing: 'tagging', kills: 'tags', kill: 'tag' })],
  [/\bthe dead\b/gi, (m) => keepCase(m, 'the tagged')],
  [/\b(dead|dies|died|dying|die|deadly|death)\b/gi, forms({ dead: 'out', dies: 'is out', died: 'went out', dying: 'fading', die: 'go out', deadly: 'tricky', death: 'tag' })],
  [/\bgone for good\b/gi, (m) => keepCase(m, 'out of the game for good')],
  // the sounds people (and he) make
  [/\b(screams|screamed|screaming|scream)\b/gi, forms({ screams: 'cheers', screamed: 'cheered', screaming: 'cheering', scream: 'cheer' })],
  [/\b(shrieks|shrieked|shrieking|shriek)\b/gi, forms({ shrieks: 'giggles', shrieked: 'giggled', shrieking: 'giggling', shriek: 'giggle' })],
  [/\b(howls|howled|howling|howl)\b/gi, forms({ howls: 'sings', howled: 'sang', howling: 'singing', howl: 'sing' })],
  [/\b(whispers|whispering|whisper|crying)\b/gi, forms({ whispers: 'giggles', whispering: 'giggling', whisper: 'giggle', crying: 'giggling' })],
  [/\b(wails|wail)\b/gi, forms({ wails: 'songs', wail: 'song' })],
  // how it feels
  [/\b(terrified|terrifying|terror|scared|scary|frightening|frightened|afraid|fear|horror|uneasy|dread|creepy|monster|menacing)\b/gi,
    (m, w, off, str) => (/\b(nothing|not|never) $/i.test(str.slice(Math.max(0, off - 8), off)) ? m : forms({ terrified: 'giddy', terrifying: 'exciting', terror: 'party', scared: 'excited', scary: 'silly', frightening: 'playful', frightened: 'giggly', afraid: 'excited', fear: 'excitement', horror: 'fun', uneasy: 'curious', dread: 'excitement', creepy: 'cheery', monster: 'buddy', menacing: 'bouncy' })(m))], // ("nothing scary" stays)
  [/\b(angrier|angry|furious)\b/gi, forms({ angrier: 'sillier', angry: 'silly', furious: 'excited' })],
  [/\b(haunted|haunting|haunts)\b/gi, forms({ haunted: 'full of friendly ghosts', haunting: 'ghost party', haunts: 'visits' })],
  [/\b(pins|pinned|pinning|pin)\b/gi, forms({ pins: 'catches', pinned: 'caught', pinning: 'catching', pin: 'catch' })],
  [/\bvictims?\b/gi, (m) => keepCase(m, /s$/i.test(m) ? 'friends' : 'friend')],
  // the dark
  [/\b(?:out )?in the dark\b/gi, (m) => keepCase(m, 'in the dim light')],
  [/\bthe dark\b/gi, (m) => keepCase(m, 'the dim light')],
  [/\b(darkness|dark)\b/gi, forms({ darkness: 'dimness', dark: 'dim' })],
  // the flamethrower → a bubble blower (it tickles him)
  [/\bburned (\w+) down\b/gi, (m, who) => keepCase(m, `tickled ${who} out`)],
  [/\b(flamethrowers|flamethrower)\b/gi, forms({ flamethrowers: 'bubble blowers', flamethrower: 'bubble blower' })],
  [/\bstream of fire\b/gi, (m) => keepCase(m, 'stream of bubbles')],
  [/\b(flames|flame)\b/gi, forms({ flames: 'bubbles', flame: 'bubble' })],
  [/\bseconds of fire\b/gi, (m) => keepCase(m, 'seconds of bubbles')],
  [/🔥/g, '🫧'],
  [/\b(burning|burns|burned|burnt|scorched|scorch)\b/gi, forms({ burning: 'sparkling', burns: 'sparkles', burned: 'sparkled', burnt: 'sparkly', scorched: 'sprinkled', scorch: 'sprinkle' })],
  [/\bblood\b/gi, (m) => keepCase(m, 'berry juice')],
  // hurting him (where a bullet lands, and too hurt for his tricks: engine/guns.js HIT, WEAK)
  [/\btoo hurt\b/gi, (m) => keepCase(m, 'too tired')],
  [/\bevery bullet hurts\b/gi, (m) => keepCase(m, 'every bullet counts')],
  [/\b(hurts|hurt) (him|you|her|them)\b/gi, (m, v, who) => keepCase(m, `${v.toLowerCase() === 'hurts' ? 'tires' : 'tire'} ${who} out`)],
  [/\b(limp)\b/gi, forms({ limp: 'floppy' })],
  [/🩹/g, '😴'],
  // the icons
  [/🧠/g, '⭐'], [/☢️/g, '🎉'], [/☢/g, '🎉'], [/🩸/g, '🌈'], [/😱/g, '🎉'], [/🦴/g, '✨'], [/💀/g, '🎈'], [/😈/g, '😝'],
];

/** Exact lines (a level's or an Event's) swapped whole before the words: they read better written for Fun mode. */
const LINES = [];
for (const [id, f] of Object.entries(FUN_LEVELS)) {
  const L = LEVELS[id];
  if (!L) continue;
  for (const k of ['announce', 'lore', 'loreHim']) if (L[k] && f[k]) LINES.push([L[k], f[k]]);
}
for (const [id, f] of Object.entries(FUN_EVENTS)) {
  const E = EVENTS[id];
  if (!E) continue;
  for (const k of ['text', 'him']) if (E[k] && f[k]) LINES.push([E[k], f[k]]);
  if (f.name) LINES.push([`${E.icon} This round's Event: ${E.name}.`, `${f.icon || E.icon} This round's Event: ${f.name}.`], [`${E.icon} ${E.name}`, `${f.icon || E.icon} ${f.name}`]);
}
LINES.sort((a, b) => b[0].length - a[0].length);

const cache = new Map();

/** Any text, as Fun mode says it (the same text again changes nothing). */
export function funText(s) {
  if (typeof s !== 'string' || !s) return s;
  const hit = cache.get(s);
  if (hit !== undefined) return hit;
  let t = s;
  for (const [a, b] of LINES) if (t.includes(a)) t = t.split(a).join(b);
  for (const [re, to] of RULES) t = t.replace(re, to);
  if (cache.size > 3000) cache.clear();
  cache.set(s, t);
  return t;
}

/** Every bit of text under a node (and its tooltips), as Fun mode says it. */
export function funTree(node) {
  if (!node) return;
  if (node.nodeType === 3) { const t = funText(node.nodeValue); if (t !== node.nodeValue) node.nodeValue = t; return; }
  if (node.nodeType !== 1) return;
  if (node.title) { const t = funText(node.title); if (t !== node.title) node.title = t; }
  if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') return; // (what people type is theirs)
  for (let c = node.firstChild; c; c = c.nextSibling) funTree(c);
}

/**
 * The room's chat and results (and the lobby's how-to-play) for this game: the room view asks
 * window.bullisGameText[gameId](text, room) for its lines (/js/views/room.js).
 */
export function registerRoomText() {
  try {
    window.bullisGameText = window.bullisGameText || {};
    if (window.bullisGameText.runfromverity) return;
    window.bullisGameText.runfromverity = (text, room) => { const t = funOn(room && room.settings) ? funText(text) : text; return touchNow() ? touchText(t) : t; }; // (a touch screen: its buttons, not keys: touchtext.js)
    watchTouch();
    setTimeout(() => window.dispatchEvent(new CustomEvent('bullis:gametext')), 0); // (the chat and the lobby, drawn before this, again)
  } catch { /* ignore */ }
}
