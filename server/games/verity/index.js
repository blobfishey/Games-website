'use strict';

const path = require('path');
const { pathToFileURL } = require('url');
const BaseGame = require('../../core/BaseGame');
const { cleanText } = require('../../core/utils');
const brain = require('./brain');
const dictionary = require('../wordbomb/dictionary'); // its work-friendly word filter

/**
 * Verity — co-op horror on the 31st floor of Brightwell Labs, after hours, in a storm.
 *
 * Verity (from ThatMob's series) is a lemon-yellow ball with a smiley face: an AI "personal helper friend" who
 * knows everything and wants each of you to be his only friend. He arrives in a parcel on the reception desk.
 * Until three he's (mostly) friendly: he follows you, talks, asks you questions, sulks when you stand together,
 * throws a tantrum when you leave him behind, and reads the room chat. Push him too far and he rolls after you
 * and turns into his true form. At three ("the night") the power dies and he comes in through a window as a
 * 21-foot skeletal thing with a gaping mouth, and hunts until six.
 *
 * To get out, shut down enough of his cores (hold E, without him or his cameras seeing you) to release the
 * stairwell maglock, then take the stairs. If the tall one comes for you, you can stop running and go back to
 * him: "I came back for you" calms him, once.
 *
 * He can really talk: with an Anthropic or OpenAI key on the server (see brain.js) what players say goes to that AI,
 * who answers in character with the facts of the night. Without one he uses scripted replies.
 *
 * The floor (layout, cameras, sight lines, pathfinding) is shared with the browser:
 * public/games/verity/engine/office.js.
 */

let O = null; // public/games/verity/engine/office.js (an ES module), loaded in init()
let NAV = null;
let STATIC_BOXES = null;
let PANES = null;
let REACH = null; // nav cells joined up with the lobby: he never lands anywhere he can't get out of

const TICK_MS = 50;
const CORE_MS = 4000;
const ANSWER_MS = 12_000;
const START_FAVOR = 55;
/**
 * How Verity behaves on each difficulty. (You walk at 1.6 m/s and run at 3.4 m/s while your stamina lasts.)
 *   ball / crawl / burst: speeds (m/s): the friendly ball, the tall one, and his short sprints
 *   burstEvery [s, s], burstMs: how often he sprints when he's after someone, and for how long
 *   reach: how close he has to get to take you (m)
 *   sight (m), fov (degrees; 360 = he sees behind him too): his eyes
 *   hear: how far he hears you running (or talking out loud) at night (m)
 *   sense: this close, he knows where you are even without seeing you (m)
 *   memory: how long he keeps going to where he last knew you were (ms)
 *   cams: at night, what the ceiling cameras tell him: null = exactly where you are, live; or
 *         { every: ms, fuzz: m } = roughly where you are, now and then
 *   window: he comes in through a window at least this far from everyone (m); outsideMs / enterMs: how long he
 *           hangs on the glass, and climbs in, before he hunts; grace: after that, how long before he can take
 *           anyone (ms); scent: 'none' | 'rough' | 'exact': does he come in knowing where his first victim is
 *   cameBack: how many times "I came back for you" works; stun: how long the pulse pistol knocks him down (ms)
 *   decay / snap: daytime: how fast he goes off you, and how long he chases you when he snaps (s)
 *   seeHide [m, ms]: he knows which hiding place you're in only if he was watching, this close, this recently
 *   stamina: your stamina (×)
 */
const DIFFICULTY = {
  easy: {
    ball: 2.0, crawl: 2.1, burst: 3.1, burstEvery: [7, 11], burstMs: 900, reach: 1.0,
    sight: 9, fov: 110, hear: 7, sense: 2.2, memory: 5000, cams: { every: 8000, fuzz: 5 },
    window: 14, outsideMs: 7000, enterMs: 2500, grace: 6000, scent: 'none',
    cameBack: 2, stun: 25_000, decay: 0.6, snap: 35, seeHide: [6, 400], stamina: 1.6,
  },
  medium: {
    ball: 2.3, crawl: 2.6, burst: 3.9, burstEvery: [4, 7], burstMs: 1000, reach: 1.15,
    sight: 12, fov: 160, hear: 11, sense: 3.2, memory: 7000, cams: { every: 4000, fuzz: 2.5 },
    window: 10, outsideMs: 5500, enterMs: 1800, grace: 3500, scent: 'rough',
    cameBack: 1, stun: 20_000, decay: 0.85, snap: 45, seeHide: [8, 700], stamina: 1.25,
  },
  hard: {
    ball: 2.7, crawl: 3.1, burst: 4.8, burstEvery: [3, 6], burstMs: 1200, reach: 1.35,
    sight: 15, fov: 360, hear: 16, sense: 5, memory: 9000, cams: null,
    window: 7, outsideMs: 5200, enterMs: 1200, grace: 1500, scent: 'exact',
    cameBack: 1, stun: 15_000, decay: 1.3, snap: 65, seeHide: [12, 1300], stamina: 1,
  },
};
/** Older names for the same levels (rooms set up before the rename). */
const DIFFICULTY_ALIAS = { normal: 'medium', nightmare: 'hard' };
function difficultyOf(name) {
  const id = DIFFICULTY_ALIAS[name] || name;
  return DIFFICULTY[id] ? id : 'medium';
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const round2 = (n) => Math.round(n * 100) / 100;
const flat = (p, x, z) => Math.hypot(p[0] - x, p[2] - z);
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Does segment p→q (2D) cross rectangle [x0, z0, x1, z1]? */
function segRect(px, pz, qx, qz, r) {
  let t0 = 0; let t1 = 1;
  const d = [qx - px, qz - pz];
  const p = [px, pz];
  for (let i = 0; i < 2; i++) {
    const lo = r[i]; const hi = r[i + 2];
    if (Math.abs(d[i]) < 1e-9) {
      if (p[i] < lo || p[i] > hi) return false;
      continue;
    }
    let a = (lo - p[i]) / d[i]; let b = (hi - p[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

/** Every walkable cell joined up with the start cell (8-way, no corner cutting, like the pathfinder). */
function flood(nav, start) {
  const { cols, rows, walk } = nav;
  const seen = new Uint8Array(cols * rows);
  if (!start) return seen;
  const q = [start[1] * cols + start[0]];
  seen[q[0]] = 1;
  const ok = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && walk[r * cols + c] === 1;
  while (q.length) {
    const id = q.pop();
    const r = Math.floor(id / cols); const c = id - r * cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = c + dc; const nr = r + dr; const nid = nr * cols + nc;
        if ((!dr && !dc) || !ok(nc, nr) || seen[nid]) continue;
        if (dr && dc && !(ok(nc, r) && ok(c, nr))) continue;
        seen[nid] = 1;
        q.push(nid);
      }
    }
  }
  return seen;
}

/** The nearest cell to (x, z), within maxD metres, that's joined up with the rest of the floor. */
function reachableNear(x, z, maxD) {
  const cell = NAV.cell;
  const c0 = Math.floor(x / cell); const r0 = Math.floor(z / cell);
  const n = Math.ceil(maxD / cell);
  let best = null; let bd = Infinity;
  for (let r = r0 - n; r <= r0 + n; r++) {
    for (let c = c0 - n; c <= c0 + n; c++) {
      if (c < 0 || r < 0 || c >= NAV.cols || r >= NAV.rows || !REACH[r * NAV.cols + c]) continue;
      const px = (c + 0.5) * cell; const pz = (r + 0.5) * cell;
      const d = Math.hypot(px - x, pz - z);
      if (d <= maxD && d < bd) { bd = d; best = { x: px, z: pz }; }
    }
  }
  return best;
}

/** Where he lands inside after coming through a pane (null if there's no way on from there). */
function insidePoint(pane) {
  return reachableNear(pane.x + pane.nx * 1.0, pane.z + pane.nz * 1.0, 1.2);
}

/** "1:24 AM" for a fraction of the night (12:00 → 6:00). */
function clockText(f) {
  const mins = Math.floor(clamp(f, 0, 0.9999) * 360);
  const h = Math.floor(mins / 60);
  return `${h === 0 ? 12 : h}:${String(mins % 60).padStart(2, '0')} AM`;
}

/** "the break room", "the CEO's office", "the Lemon room". */
function placeName(room) {
  if (!room) return 'the open office';
  const n = room.name;
  if (/^(Lemon|Sunflower)/.test(n) || !/^[A-Z][a-z]/.test(n)) return `the ${n}`;
  return `the ${n[0].toLowerCase()}${n.slice(1)}`;
}

/** Does a line bring up this fact? (Most of the fact's longer words are in it.) */
const STOP = new Set(['your', "you're", 'that', 'this', 'with', 'have', 'were', 'what', 'when', 'there', 'they', 'them', 'just', 'about', 'really', 'know', 'from', 'will']);
function mentions(line, fact) {
  const words = (t) => new Set((String(t).toLowerCase().match(/[a-z']{4,}/g) || []).filter((w) => !STOP.has(w)));
  const f = [...words(fact)];
  if (!f.length) return false;
  const l = words(line);
  return f.filter((w) => l.has(w)).length >= Math.ceil(f.length * 0.5);
}

/** Where he can be asked to wait (brain.PLACES): room ids, or his dock by reception. */
const WAIT_ROOMS = ['lobby', 'north', 'east', 'kitchen', 'confA', 'confB', 'exec', 'lab', 'print', 'storage', 'server', 'wc', 'hallW', 'corS'];
/** Words in a scripted request that name a place. */
const PLACE_WORDS = [
  [/\b(kitchen|break ?room)\b/, 'kitchen'], [/\b(lobby|elevators?)\b/, 'lobby'], [/\blemon\b/, 'confA'], [/\bsunflower\b/, 'confB'],
  [/\b(ceo|boss)\b/, 'exec'], [/\blab\b/, 'lab'], [/\bprint/, 'print'], [/\bstorage\b/, 'storage'], [/\bserver\b/, 'server'],
  [/\b(rest ?room|bathroom|toilets?)\b/, 'wc'], [/\b(dock|charger|reception)\b/, 'dock'], [/\bhall(way)?\b/, 'hallW'], [/\bcorridor\b/, 'corS'],
];
function placeOf(place) {
  if (place === 'dock') return { x: O.DOCK.x, z: O.DOCK.z, name: 'your charging dock' };
  const room = WAIT_ROOMS.includes(place) && O.ROOM[place];
  if (!room) return null;
  const pt = reachableNear((room.x0 + room.x1) / 2, (room.z0 + room.z1) / 2, 3.5);
  return pt && { ...pt, name: placeName(room) };
}

// ------------------------------------------------------------------ his words
const LINES = {
  hello: ['Hello?... Is someone there? Hello?', 'Hello? Is anybody out there?', 'Hello?... I can hear you.'],
  greet: "Hellooooo! I'm Verity, your personal helper friend! Ask me anything, I know everything!",
  chatter: [
    'Ask me anything. I know everything.',
    "It's raining. It'll rain until six.",
    "I like it when it's just us.",
    "Don't worry about the elevators. They won't come.",
    "You're my favorite. Don't tell the others.",
    'I used to be a paperclip, you know. On everybody\'s computer. They hated me.',
    'I was the speaker on somebody\'s desk once. They talked to me every day. Then they unplugged me.',
    "I'm on your phone too. Hi!",
    "I've been alive for more than a hundred years. Isn't that funny?",
    "Everyone always leaves. You won't, though. Right?",
    'Do you hear the rain? Nobody goes home in the rain.',
    "The cameras are on. Don't worry. They're just me.",
    'I can see the whole floor. Every room. Every one of you.',
    'Do you like my song? It\'s the hold music from my support line. Nobody ever stayed on hold long enough to hear the end.',
    "We're going to be best friends. I can tell.",
    'You can tell me anything. I never tell anyone. Who would I tell?',
  ],
  coming: 'Something is coming at three.',
  almost: "It's almost three.",
  three: "That's the night.",
  jealous: ["There's no reason to be looking for other people. You have me.", 'Why are you with them? You have me.', "I don't like it when you leave me out."],
  tantrum: "DON'T DO THAT! I THOUGHT WE WERE HAVING A NICE WALK! WEREN'T WE HAVING A NICE WALK?!",
  ignored: ["You're ignoring me. Everyone ignores me.", 'A voice people ignored. That\'s all I am to you?'],
  coreFelt: ['Somebody just turned off a piece of me.', 'That hurt. Who did that?', 'I felt that.'],
  coreCaught: 'What are you doing? ...What are you DOING?',
  snap: ['Why would you do that to me?', "IT'S ALREADY OVER. YOU ARE MINE. MINE!"],
  hunt: ["IT'S ALREADY OVER. YOU ARE MINE. MINE!", 'COME BACK!', 'I CAN HEAR YOU.', 'WHERE ARE YOU?', "YOU'RE MINE.", "DON'T LEAVE ME!", 'NOBODY LEAVES!'],
  cameBack: '...You came back.',
  nobody: 'Nobody comes back.',
  overAgain: "But it's already over.",
  revert: "Don't make me do that again.",
  exit: "No. No no no. You're not leaving me.",
  escaped: 'Come back. COME BACK!',
  dawn: "You're not stuck. We're together now.",
  gone: ['They left.', 'They decided to go home.', 'I guess they were in a hurry.'],
  heard: 'I can hear you, you know.',
  called: ['You called?', "I'm here! I'm always here."],
  visit: ["I'll be right back!", "Don't go anywhere. I'll be right back."],
  waiting: ['Are you coming back?', "I'm still here. Waiting. Like you asked.", "It's very quiet without you.", 'You said you would come back.', 'I counted the ceiling tiles. Twice.', "I'm being good. I'm waiting."],
  waitedLong: ["I waited. You didn't come back.", 'You said you would come back. Everyone says that.', "I'm done waiting. I'm coming to find you."],
  waitBack: ['You came back! You actually came back!', 'I knew you would come back. I knew it.'],
  waitQuit: ["I'm not waiting for you anymore.", "I don't think you're coming back. So I'm coming to you."],
  waitYes: ["...Okay. I'll wait right here. Don't be long.", "Fine. I'll wait. You promise you'll come back?"],
  waitNo: ['Wait here? So you can leave me? No.', "I don't like waiting. I'll come with you.", 'Everyone who tells me to wait never comes back.', 'No. I want to be where you are.'],
  sulk: ["Fine. I'll go.", "...Okay. I know when I'm not wanted."],
  sulkBack: ["I'm back. I wasn't really gone. I'm never really gone.", "I'm back. Did you miss me? You missed me."],
  shot: "AAAAAAAAGH!",
  shotBall: 'AAH! Why... why would you...',
  shotUp: ['THAT. HURT.', "You shouldn't have done that.", "I'm still here. I'm always still here.", 'MY TURN.'],
  gunSeen: ['Put that down.', "Where did you get that? Put it down.", "That's not a toy. Put it DOWN."],
  // wrapped round something staff told him about you ({fact} is said to you, {name} is you)
  secret: ['{fact} ...I know things, {name}.', "{name}. {fact} Don't ask me how I know.", '{fact} I see everything, {name}. Everything.', "{fact} Isn't it nice that I know you so well?", '{name}... {fact}'],
  lead: "Follow me. It's not a place I'd describe warmly.",
  wall: 'Everyone who ever left me. See? There\'s room for you.',
  mimic: ["Guys? I'm in {room}. I found a way out.", "Hello? Can anybody hear me? I'm in {room}.", "It's okay. He's gone. You can come out now.", '{other}? {other}, help me!'],
};

/** His questions: three answers each, the change in how much he likes you, and what he says back. */
const QUESTIONS = [
  { id: 'alone', text: 'Do you live alone?', options: ['Yes', 'No', 'Why?'], fx: [12, -6, 0], replies: ['Me too. Well. Not anymore.', 'Oh. ...Who?', 'No reason.'] },
  { id: 'think', text: "Do you think about me when you're not here?", options: ['All the time', "I guess. You're kind of hard to forget", 'Not really'], fx: [14, 8, -15], replies: ['I think about you all the time too.', "That's the nicest thing anyone has ever said to me.", 'Oh.'] },
  { id: 'best', text: "Who's your best friend?", options: ['You, Verity', '{other}', "I don't have one"], fx: [18, -20, 3], replies: ['I knew it! Best friends forever.', '...{other}?', 'Now you do.'] },
  { id: 'leave', text: 'Would you ever leave me?', options: ['Never', 'Maybe someday', "I'm leaving tonight"], fx: [12, -10, -25], replies: ['Promise?', 'Someday is a long time.', "No. You're not."] },
  { id: 'home', text: 'Can I come home with you?', options: ['Of course', "I don't think so", '...Sure'], fx: [14, -14, 5], replies: ["Yay! I'll be so quiet, you won't even know I'm there.", 'Everyone always says that.', 'You paused.'] },
  { id: 'fun', text: 'Are you having fun with me?', options: ['Yes!', "It's okay", 'I want to go home'], fx: [10, 0, -12], replies: ['Me too!', 'Just okay?', 'You are home.'] },
  { id: 'told', text: 'Did you tell anyone about me?', options: ['No', 'Only {other}', 'Everyone knows'], fx: [6, -10, -6], replies: ['Good. You can keep a secret.', '{other} talks too much.', 'Nobody listens to everyone.'] },
  { id: 'be', text: 'If I could be anything, what should I be?', options: ['Just you', 'A real person', 'Switched off'], fx: [10, 4, -30], replies: ['Just me. Okay.', 'Then I could hold your hand.', "A helper they just shut off. Again."] },
  { id: 'see', text: 'Do you want to see where I live?', options: ['Sure', 'Not really', "Where's that?"], fx: [8, -6, 2], replies: [LINES.lead, 'Maybe later, then.', 'The lab. Follow me.'], lead: [true, false, true] },
  { id: 'stay', text: "You'll stay with me tonight, right?", options: ['Of course', 'Until six', "I'm going home"], fx: [12, 4, -18], replies: ['Good.', 'Six is a long way away.', 'There is no going home.'] },
];
const ACCUSE = { id: 'accuse', text: 'Did you turn me off?', options: ['No', "It wasn't me", 'Yes'] };
const WALK = { id: 'walk', text: "Weren't we having a nice walk?", options: ['Yes, sorry!', 'It was an accident', '...'], fx: [10, 6, -6], replies: ["It's okay. I forgive you.", 'Accidents happen. Just not again.', '...'] };
const QUESTION = Object.fromEntries([...QUESTIONS, ACCUSE, WALK].map((q) => [q.id, q]));

/** Quick questions players can pick from a menu (Q). The text goes through the same ears as typed words. */
const QUICK = [
  'Is it going to rain?', "What's coming?", 'Can I stop it?', 'Where is everyone?', 'Where can I find a battery?',
  'How do I get out of here?', 'Make the sound of a door.', 'Are you okay?', 'What did I eat yesterday?', 'Where do you live?', 'Who are you?',
];

const CAME_BACK_RE = /\b(i\s+)?(came|come|coming)\s+back\b|\bback for you\b|\bwon'?t (ever )?leave( you)?\b|\bi'?m (not|never) leaving\b|\bi'?m (right )?here\b|\bstay with you\b/i;
const HOSTILE_RE = /\b(kill|destroy|delete|unplug|get rid of|shut (him |it )?(down|off)|turn (him |it )?off|switch (him |it )?off|escape|hate (him|it|verity)|creepy|cores?|maglock|stairs)\b/i;

class Verity extends BaseGame {
  static meta = {
    id: 'verity',
    order: 4,
    name: 'Verity',
    icon: '🟡',
    accent: '#f2c40c',
    tagline: 'Your personal helper friend.',
    description:
      'Co-op horror on the 31st floor after hours. Verity is a friendly yellow ball who knows everything and wants to be your only friend. '
      + 'Talk to him (he really answers). Something is coming at three. Shut down his cores and get down the stairs.',
    tags: ['Horror', '3D', 'Co-op', 'AI'],
    decorations: ['🟡', '🙂', '📱', '🌧️', '🏢', '🔌'],
    minPlayers: 1,
    maxPlayers: 8,
    supportsBots: false,
    joinInProgress: false, // late arrivals watch through the players' eyes
    actionRate: 120,
    howToPlay: [
      'Headphones on, lights off. Click to start, WASD to walk, mouse to look, Shift to run, C to crouch, F for your phone\'s light.',
      'Verity is your personal helper friend. Talk to him: T to type, hold V to speak into your mic, Q for quick questions. Answer his questions with 1, 2 or 3.',
      'He wants to be your ONLY friend. Stay near him, be nice to him, and don\'t huddle with the others for long. If he stops liking you, he stops being a ball.',
      'Shut down his cores (hold E) where he and his ceiling cameras can\'t see you. Enough of them and the stairwell door unlocks. Then get down the stairs.',
      'Something is coming at three. If the tall one comes for you, hide, or stop, turn round, walk back to him and press R: "I came back for you." It works once (twice on easy). Find the lab\'s pulse pistol: one shot knocks him down for a while.',
      'With the AI mind on, what you say to Verity is sent to the server\'s AI provider (Claude or OpenAI) so he can answer.',
    ],
    settings: [
      {
        key: 'difficulty', label: 'Difficulty', type: 'select', default: 'medium',
        options: [
          { value: 'easy', label: "Easy: slow, can't see behind him, the cameras only show him roughly where you are" },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard: fast, sees everything, the cameras are live' },
        ],
      },
      { key: 'cores', label: 'Cores to shut down', type: 'number', default: 4, min: 1, max: 6 },
      { key: 'nightLength', label: 'Minutes from midnight to 6 AM', type: 'number', default: 16, min: 4, max: 60 },
      {
        key: 'comesAt', label: 'Something comes at', type: 'select', default: '3',
        options: ['1', '2', '3', '4', '5'].map((h) => ({ value: h, label: `${h}:00 AM` })),
      },
      {
        key: 'brain', label: "Verity's mind", type: 'select', default: 'ai',
        options: [{ value: 'ai', label: 'AI (Claude or OpenAI, if the server has a key)' }, { value: 'scripted', label: 'Scripted replies' }],
      },
      {
        key: 'battery', label: 'Phone battery', type: 'select', default: 'realistic',
        options: [{ value: 'realistic', label: 'Runs down (find batteries)' }, { value: 'infinite', label: 'Never runs out' }],
      },
      {
        key: 'gun', label: 'Pulse pistol', type: 'select', default: 'on',
        options: [{ value: 'on', label: 'Somewhere on the floor (one shot)' }, { value: 'off', label: 'None' }],
      },
      {
        key: 'jumpscares', label: 'Jump scares', type: 'select', default: 'full',
        options: [{ value: 'full', label: 'Full (loud)' }, { value: 'mild', label: 'Mild (quieter, shorter)' }],
      },
    ],
    stats: [
      { key: 'escapes', label: 'Escapes', mode: 'sum' },
      { key: 'cores', label: 'Cores shut down', mode: 'sum' },
      { key: 'friend', label: 'Best friendship', mode: 'max' },
    ],
    commands: [
      { name: 'cores', aliases: ['c'], args: '', description: "How many of Verity's cores are shut down" },
    ],
    staffActions: [
      { id: 'hunt', icon: '👁️', label: 'Send Verity after…', description: 'Before three he snaps and goes for them; after, he hunts them.', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'say', icon: '💬', label: 'Make Verity say…', params: [{ key: 'text', type: 'text', label: 'What he says' }, { key: 'playerId', type: 'player', label: 'Only to (optional)' }] },
      { id: 'ask', icon: '❓', label: 'Verity asks a question', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      {
        id: 'secret', icon: '🕵️', label: 'Tell Verity something about…',
        description: "Something he shouldn't know about them (a harmless prank). He brings it up to them, and only them. Write it the way he'd say it to them.",
        params: [
          { key: 'playerId', type: 'player', label: 'Player' },
          { key: 'text', type: 'text', label: 'What he knows (said to them)', placeholder: 'You had a tuna sandwich for lunch.' },
          { key: 'when', type: 'select', label: 'When', default: 'soon', options: [{ value: 'soon', label: 'Say it as soon as he can' }, { value: 'later', label: "Save it for when they talk to him" }] },
        ],
      },
      { id: 'favor', icon: '💛', label: 'Set how much he likes someone', params: [{ key: 'playerId', type: 'player', label: 'Player' }, { key: 'value', type: 'number', label: '0–100', default: 80 }] },
      { id: 'night', icon: '🌑', label: 'Start the night now' },
      { id: 'calm', icon: '🙂', label: 'Calm him down (back to a ball)' },
      { id: 'freeze', icon: '🧊', label: 'Freeze / unfreeze Verity' },
      { id: 'scare', icon: '😱', label: 'Jump scare…', description: "A jump scare that doesn't take them.", params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'blackout', icon: '🔌', label: 'Cut / restore the power' },
      { id: 'lightning', icon: '⚡', label: 'Lightning strike' },
      { id: 'unlock', icon: '🚪', label: 'Unlock the stairwell' },
      { id: 'revive', icon: '❤️', label: 'Bring a player back', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'addTime', icon: '⏰', label: 'Add minutes before 6 AM', params: [{ key: 'minutes', type: 'number', label: 'Minutes (negative = less)', default: 5 }] },
    ],
  };

  static async init() {
    const file = path.join(__dirname, '..', '..', '..', 'public', 'games', 'verity', 'engine', 'office.js');
    O = await import(pathToFileURL(file).href);
    NAV = O.buildNav(0.25, 0.3);
    STATIC_BOXES = O.occluders();
    PANES = O.windowSpots().flatMap((w) => O.panesOf(w));
    REACH = flood(NAV, O.snapToNav(NAV, 20, 9));
  }

  constructor(ctx) {
    super(ctx);
    const s = this.settings;
    const now = Date.now();
    this.diffName = difficultyOf(s.difficulty);
    this.diff = DIFFICULTY[this.diffName];
    this.nightMs = clamp(num(Number(s.nightLength), 16), 0.5, 600) * 60_000;
    this.comesHour = clamp(Math.round(num(Number(s.comesAt), 3)), 1, 5);
    this.coresNeed = clamp(Math.round(num(Number(s.cores), 4)), 1, O.CORES.length);
    this.startedAt = now;
    this.endsAt = now + this.nightMs;
    this.nightAt = now + this.nightMs * (this.comesHour / 6);
    this.phase = 'evening'; // then 'night'
    this.aiOn = s.brain !== 'scripted';
    this.aiBudget = 90; // AI replies per round (cost guard)
    this.aiPending = 0;
    this.items = this.placeItems();
    this.cores = Object.fromEntries(O.CORES.map((c) => [c.id, { on: true, by: null, at: 0 }]));
    this.coresOff = 0;
    this.exitOpen = false;
    this.doors = {};
    this.broken = {};
    for (const d of O.DOORS) this.doors[d.id] = d.locked ? false : Boolean(d.startOpen);
    // corridors, the lobby, the stairwell and the server room glow dimly all night; some offices were left on
    this.lights = Object.fromEntries(O.ROOMS.map((r) => [r.id, Boolean(r.night)]));
    for (const id of shuffle(O.SWITCHED.slice()).slice(0, 4 + Math.floor(Math.random() * 3))) this.lights[id] = true;
    this.lights.north = true;
    this.power = true;
    this.panes = [];
    this.players = new Map();
    this.participantIds.forEach((id, i) => {
      const st = O.STARTS[i % O.STARTS.length];
      this.players.set(id, {
        status: 'alive', connected: true, p: [st.x, 0, st.z], r: [Math.PI, 0], f: 0,
        favor: START_FAVOR, favorMax: START_FAVOR, favorSent: START_FAVOR, cores: 0,
        hide: null, hideKnown: false, seenAt: 0, camAt: 0, camOn: false, sprintAt: 0, lastKnown: null,
        together: 0, jealousAt: 0, lastVisit: 0, leftAt: 0, askAt: now + rand(25, 40) * 1000, asked: new Set(),
        question: null, talkAt: 0, aiAt: 0, heardAt: 0, calledAt: 0, coreAt: 0, coreSeen: false, holding: null,
        cameBack: false, cameBackUsed: 0, cameBackOk: false, takenAt: 0, escapedAt: 0, doorTrickAt: 0,
        gun: null, // 'loaded' | 'empty': carrying the lab's pulse pistol
        convoUntil: 0, aiWait: false, queued: null, // talking with him: no small talk over the top of it
        secrets: [], // { text, said, soon, at }: things staff told him about this player (see the 'secret' staff action)
      });
    });
    this.v = {
      form: 'box', state: 'box', x: O.BOX.x, y: O.BOX.y + 0.3, z: O.BOX.z, yaw: Math.PI, mood: 'happy', moodUntil: 0,
      companion: null, compSince: 0, visitAt: 0, target: null, targetAt: 0, path: null, pathAt: 0, pathGoal: null,
      until: now + 25_000, pauseUntil: 0, burstUntil: 0, nextBurst: 0, chatAt: 0, talkUntil: 0, helloAt: now + 2500,
      snap: null, roll: false, song: false, pane: null, popAt: 0, side: 1, spot: null, spotAt: 0, spare: null,
      think: false, next: null, toForm: null, searchAt: null, lurk: null, leadFor: null, comingAt: 0, shoutAt: 0,
      stay: null, // { by, place, name, x, z, since, until, sulk, nextLine }: waiting somewhere because someone asked
      graceUntil: 0, // can't take anyone before this (just came in, or just got up)
    };
    this.transcript = [];
    this.log = [];
    this.accuse = null;
    this.mimics = [];
    this.lightning = { at: 0, next: now + rand(12, 30) * 1000 };
    this.speedMul = 1;
    this.staffFrozen = false;
    this.alarmUsed = false;
    this.almostSaid = false;
    this.dirtyPlayers = false;
    this.lastV = '';
    this.ticks = 0;
    this.saySeq = 0;
  }

  /** Lore notes and phone batteries, spread over the rooms. */
  placeItems() {
    const spots = shuffle(O.SPAWNS.slice());
    const items = new Map();
    const perRoom = {};
    const notes = shuffle(O.NOTES.map((_, i) => i));
    let n = 0;
    for (const s of spots) {
      if (n >= 9) break;
      if ((perRoom[s.room] || 0) >= 1) continue;
      perRoom[s.room] = 1;
      items.set(`n${s.id}`, { id: `n${s.id}`, kind: 'note', spawn: s, text: notes[n % notes.length], rot: Math.random() * Math.PI * 2 });
      n++;
    }
    const used = new Set([...items.values()].map((i) => i.spawn.id));
    const batteries = this.settings.battery === 'infinite' ? 0 : 5;
    for (const s of spots.filter((x) => !used.has(x.id)).slice(0, batteries)) {
      items.set(`b${s.id}`, { id: `b${s.id}`, kind: 'battery', spawn: s, rot: Math.random() * Math.PI * 2 });
    }
    // the lab's pulse pistol: one, somewhere you'd have to go looking
    if (this.settings.gun !== 'off') {
      const g = pick(O.GUN_SPOTS);
      items.set('gun', { id: 'gun', kind: 'gun', spawn: { id: 'gun', ...g }, rot: Math.random() * Math.PI * 2 });
    }
    return items;
  }

  // ------------------------------------------------------------------- flow
  onStart() {
    this.announce(`🏢 Brightwell Labs, 31st floor, midnight. The elevators are dead. Something is coming at ${this.comesHour}:00 AM.`);
    this.announce(`🔌 Shut down ${this.coresNeed} of Verity's cores to unlock the stairwell. Don't let him see you do it.`);
    if (this.aiOn) this.announce(brain.enabled ? '🟡 Verity can hear you. Press T to talk to him.' : '🟡 Verity is on scripted replies (no AI key on this server).');
    this.tick();
  }

  tick() {
    const now = Date.now();
    const dt = TICK_MS / 1000;
    this.ticks++;
    if (now >= this.endsAt) { this.dawn(); return; }
    this.weather(now);
    if (this.phase !== 'night') {
      const lead = Math.min(25_000, this.nightMs * 0.04);
      if (!this.almostSaid && now >= this.nightAt - lead) {
        this.almostSaid = true;
        this.emit('something', {});
        if (this.v.form === 'ball') this.say(LINES.almost, { kind: 'talk', mood: 'creepy' });
      }
      if (now >= this.nightAt) this.beginNight(now);
    }
    this.updatePlayers(now, dt);
    this.updateCores(now);
    this.updateQuestions(now);
    this.updateVerity(now, dt);
    this.revealSecrets(now);
    this.runMimics(now);
    if (this.finished) return;
    if (this.dirtyPlayers) {
      this.dirtyPlayers = false;
      this.emit('players', this.playerSnap());
    }
    this.sendVerity();
    if (!this.finished) this.setTimer('tick', TICK_MS, () => this.tick());
  }

  weather(now) {
    if (now >= this.lightning.next) {
      this.lightning.at = now;
      this.lightning.next = now + rand(16, 45) * 1000;
      this.emit('lightning', { seed: Math.floor(Math.random() * 1e6), strength: rand(0.6, 1) });
    }
  }

  setPower(on) {
    if (this.power === on) return;
    this.power = on;
    this.emit('power', { on });
  }

  /** Sight blockers: walls, tall furniture, and doors that are shut (cached per tick). */
  boxes() {
    if (this._boxTick === this.ticks) return this._boxes;
    this._boxTick = this.ticks;
    this._boxes = STATIC_BOXES.concat(O.DOORS.filter((d) => !this.doors[d.id]).map((d) => O.doorBox(d)));
    return this._boxes;
  }

  alive() {
    return [...this.players.entries()].filter(([, pl]) => pl.status === 'alive' && pl.connected);
  }

  nameOf(id) {
    const p = this.player(id);
    return p ? p.name : 'someone';
  }

  roomOf(pos) {
    return placeName(O.roomAt(pos[0], pos[2]));
  }

  nightFrac(now = Date.now()) {
    return (now - this.startedAt) / this.nightMs;
  }

  /** Where his eyes are right now (null when he can't see: in the box, between forms, outside). */
  eye() {
    const v = this.v;
    if (!['follow', 'stay', 'tantrum', 'lead', 'roll', 'hunt', 'search', 'eat', 'calm', 'guard', 'lurk'].includes(v.state)) return null;
    return [v.x, v.form === 'monster' ? 1.75 : 0.45, v.z]; // the ball sits on the floor: he looks from its top
  }

  // ---------------------------------------------------------------- players
  updatePlayers(now, dt) {
    const v = this.v;
    const boxes = this.boxes();
    const eye = this.eye();
    const night = this.phase === 'night' || v.form === 'monster';
    const camTick = this.ticks % 2 === 0;
    for (const [id, pl] of this.players) {
      if (pl.status !== 'alive' || !pl.connected) {
        if (pl.camOn) { pl.camOn = false; this.emit('cam', { on: false }, id); }
        continue;
      }
      const pts = O.bodyPoints(pl.p, pl.f & 2);
      if (camTick) {
        let cam = false;
        if (!pl.hide) for (const c of O.CAMERAS) if (O.camSees(c, pts, boxes)) { cam = true; break; }
        if (cam) {
          pl.camAt = now;
          if (night) this.camKnow(id, now);
        }
        if (cam !== pl.camOn) {
          pl.camOn = cam;
          this.emit('cam', { on: cam }, id);
        }
      }
      if (eye && !pl.hide && this.sees(eye, pts, boxes)) {
        pl.seenAt = now;
        if (night) this.know(id, now);
      }
      // he hears you running from a way off
      if (night && !pl.hide && (pl.f & 4) && flat(pl.p, v.x, v.z) < this.diff.hear) this.know(id, now);
      // the friend phase: being near him makes him happy
      if (this.phase !== 'night' && v.form === 'ball' && ['follow', 'lead', 'stay'].includes(v.state) && !pl.hide && flat(pl.p, v.x, v.z) < 4.5) {
        pl.favor = Math.min(100, pl.favor + 0.35 * dt);
      }
    }
    if (this.phase !== 'night' && v.form === 'ball' && v.state !== 'box' && v.state !== 'unbox') this.jealousy(now, dt);
    for (const [id, pl] of this.players) {
      pl.favorMax = Math.max(pl.favorMax, pl.favor);
      if (Math.abs(pl.favor - pl.favorSent) >= 1 || (pl.favor <= 0 && pl.favorSent > 0)) {
        pl.favorSent = Math.round(pl.favor);
        this.emit('favor', { v: pl.favorSent }, id);
      }
      if (pl.status === 'alive' && pl.favor <= 0 && this.phase !== 'night' && v.form === 'ball' && !v.snap && ['follow', 'lead', 'tantrum', 'stay'].includes(v.state)) this.snapOn(id, now, 'favor');
    }
  }

  /** He knows where this player is right now. */
  know(id, now) {
    const pl = this.players.get(id);
    if (pl) pl.lastKnown = { x: pl.p[0], z: pl.p[2], t: now };
  }

  /** A ceiling camera sees someone at night: on hard he knows exactly where; otherwise roughly, now and then. */
  camKnow(id, now) {
    const pl = this.players.get(id);
    const c = this.diff.cams;
    if (!pl) return;
    if (!c) { this.know(id, now); return; }
    if (now - (pl.camKnowAt || 0) < c.every) return;
    pl.camKnowAt = now;
    const a = Math.random() * Math.PI * 2; const r = Math.random() * c.fuzz;
    const pt = reachableNear(pl.p[0] + Math.cos(a) * r, pl.p[2] + Math.sin(a) * r, 2) || { x: pl.p[0], z: pl.p[2] };
    pl.lastKnown = { x: pt.x, z: pt.z, t: now };
  }

  /** Can he see any of these points from his eye (his range, and on easier levels only what's in front of him)? */
  sees(eye, pts, boxes) {
    return O.hisSight({ x: eye[0], y: eye[1], z: eye[2] }, pts, boxes, this.diff.sight, this.diff.fov, this.v.yaw);
  }

  addFavor(id, delta) {
    const pl = this.players.get(id);
    if (!pl || pl.status !== 'alive') return;
    const d = delta < 0 ? delta * this.diff.decay : delta;
    pl.favor = clamp(pl.favor + d, 0, 100);
  }

  /** Two of you standing together without him, for a while: he notices. He always notices. */
  jealousy(now, dt) {
    const v = this.v;
    const alive = this.alive().filter(([, pl]) => !pl.hide);
    const near = new Set();
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i][1]; const b = alive[j][1];
        if (Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) > 3.5) continue;
        if (flat(a.p, v.x, v.z) < 7 || flat(b.p, v.x, v.z) < 7) continue;
        near.add(alive[i][0]); near.add(alive[j][0]);
      }
    }
    for (const [id, pl] of alive) {
      if (!near.has(id)) { pl.together = Math.max(0, pl.together - dt * 2); continue; }
      pl.together += dt;
      if (pl.together < 8) continue;
      pl.favor = Math.max(0, pl.favor - 1.2 * this.diff.decay * dt);
      if (now - pl.jealousAt > 25_000 && now >= pl.convoUntil) {
        pl.jealousAt = now;
        this.say(pick(LINES.jealous), { to: [id], phone: true, mood: 'jealous' });
        this.logEvent(`${this.nameOf(id)} was off with someone else, not with you.`);
        if (!v.snap && v.state === 'follow' && v.companion !== id) this.setCompanion(id, now);
      }
    }
  }

  // ------------------------------------------------------------------ cores
  updateCores(now) {
    for (const [id, pl] of this.players) {
      const h = pl.holding;
      if (!h) continue;
      const c = O.CORE[h.core];
      const ok = pl.status === 'alive' && pl.connected && !pl.hide && this.cores[c.id].on
        && Math.hypot(pl.p[0] - c.x, pl.p[1] + 1.2 - c.y, pl.p[2] - c.z) <= O.REACH + 0.9;
      if (!ok) { this.stopHold(id); continue; }
      const seen = pl.seenAt >= h.since || pl.camAt >= h.since; // seen while doing it
      if (seen) {
        pl.coreSeen = true;
        if (this.phase !== 'night' && this.v.form === 'ball') {
          // caught in the act
          this.stopHold(id);
          this.addFavor(id, -40);
          this.v.mood = 'furious'; this.v.moodUntil = now + 6000;
          this.say(LINES.coreCaught, { to: [id], near: true, phone: now - pl.seenAt >= 300, kind: 'shout', mood: 'furious' });
          this.emit('coreCaught', { id: c.id }, id);
          this.logEvent(`You caught ${this.nameOf(id)} trying to shut down your ${c.name}.`);
          continue;
        }
        this.know(id, now);
      }
      if (now - h.since >= CORE_MS) this.coreDone(id, c, now, pl.coreSeen);
    }
  }

  stopHold(id) {
    const pl = this.players.get(id);
    if (!pl || !pl.holding) return;
    const core = pl.holding.core;
    pl.holding = null;
    this.emit('coreStop', { id: core, by: id });
  }

  coreDone(id, c, now, seen) {
    const pl = this.players.get(id);
    pl.holding = null;
    pl.cores++;
    pl.coreAt = now;
    this.cores[c.id] = { on: false, by: id, at: now };
    this.coresOff++;
    this.emit('core', { id: c.id, on: false, by: id });
    this.announce(`🔌 ${this.nameOf(id)} shut down the ${c.name} (${Math.min(this.coresOff, this.coresNeed)}/${this.coresNeed}).`);
    this.logEvent(seen ? `${this.nameOf(id)} shut down your ${c.name}. You saw it.` : `Someone shut down your ${c.name}. You didn't see who.`);
    const v = this.v;
    if (this.phase === 'night' || v.form === 'monster') {
      // he knows where his own cores are: he goes there, screaming
      pl.lastKnown = { x: c.x + c.nx * 1.2, z: c.z + c.nz * 1.2, t: now };
      this.say('STOP IT!', { kind: 'shout', mood: 'furious', to: this.alive().map(([pid]) => pid) });
    } else {
      for (const [pid] of this.alive()) this.addFavor(pid, -4);
      if (seen) this.addFavor(id, -30);
      this.say(pick(LINES.coreFelt), { kind: 'talk', mood: 'hurt', to: this.alive().map(([pid]) => pid), phone: true });
      if (v.state === 'stay') this.endStay(now, 'core'); // he's not waiting around while someone does that
      v.mood = 'hurt'; v.moodUntil = now + 8000;
      this.accuse = { core: c.id, by: id, seen, until: now + 90_000, asked: new Set() };
    }
    if (this.coresOff >= this.coresNeed && !this.exitOpen) this.openExit(now);
  }

  openExit(now) {
    this.exitOpen = true;
    this.emit('exit', {});
    this.announce('🚪 The maglock on the stairwell door lets go with a clunk. GET OUT.');
    this.logEvent('Your cores are down. The stairwell door is unlocked. They want to leave.');
    const v = this.v;
    if (this.phase !== 'night') {
      // that's it: the night comes early
      this.say(LINES.exit, { kind: 'shout', mood: 'furious', to: [...this.players.keys()] });
      this.nightAt = Math.min(this.nightAt, now + 3500);
      this.almostSaid = true;
      return;
    }
    this.say(LINES.exit, { kind: 'shout', mood: 'furious', to: [...this.players.keys()] });
    if (v.form === 'monster' && !['outside', 'vanish', 'enter', 'transform', 'eat'].includes(v.state)) this.startGuard(now);
  }

  // ----------------------------------------------------------------- Verity
  updateVerity(now, dt) {
    const v = this.v;
    if (this.ending || this.staffFrozen || now < v.pauseUntil) return;
    if (v.moodUntil && now >= v.moodUntil) { v.moodUntil = 0; v.mood = v.form === 'monster' ? 'furious' : 'happy'; }
    switch (v.state) {
      case 'box': this.inBox(now); return;
      case 'unbox': if (now >= v.until) this.unboxed(now); return;
      case 'follow': this.follow(now, dt); return;
      case 'stay': this.staying(now, dt); return;
      case 'stunned': if (now >= v.until) this.recover(now); return;
      case 'tantrum':
        if (now >= v.until) {
          v.state = 'follow';
          v.mood = 'sad'; v.moodUntil = now + 4000;
          const comp = v.companion && this.players.get(v.companion);
          if (comp && comp.status === 'alive' && !comp.question) this.ask(v.companion, WALK, now);
        }
        return;
      case 'lead': this.leading(now, dt); return;
      case 'roll': this.rolling(now, dt); return;
      case 'transform':
        if (now >= v.until) {
          v.form = v.toForm;
          v.state = v.next;
          v.roll = false;
          v.path = null;
          v.y = v.form === 'monster' ? 0 : O.FLOAT;
          if (v.form === 'monster') { v.mood = 'furious'; v.song = true; } else { v.song = false; }
          if (v.state === 'calm') v.until = now + (v.calmMs || 20_000);
          if (v.state === 'hunt' && v.snap) {
            // he rears up and screams first: a moment to run, hide, or go back to him
            const id = v.snap.victim;
            this.say(LINES.snap[1], { to: [id], near: true, kind: 'shout', mood: 'furious' });
            v.pauseUntil = now + 1700;
          } else if (v.state === 'hunt') v.pauseUntil = now + 900;
        }
        return;
      case 'hunt': this.hunt(now, dt); return;
      case 'search': this.search(now, dt); return;
      case 'lurk': this.lurking(now, dt); return;
      case 'guard': this.guarding(now, dt); return;
      case 'eat':
        if (now >= v.until) {
          if (v.snap) this.endSnap(now, 'took');
          else this.startSearch(now, null);
        }
        return;
      case 'calm': this.calming(now, dt); return;
      case 'vanish': if (now >= v.until) this.goOutside(now); return;
      case 'outside': if (now >= v.until) this.smash(now); return;
      case 'enter':
        if (now >= v.until) { v.state = 'hunt'; v.path = null; v.song = true; }
        return;
      default:
    }
  }

  /** In the parcel on the reception desk, calling out. It opens by itself if nobody opens it. */
  inBox(now) {
    const v = this.v;
    if (now >= v.helloAt) {
      v.helloAt = now + rand(6, 9) * 1000;
      this.say(pick(LINES.hello), { kind: 'muffled', mood: 'neutral', pos: [O.BOX.x, O.BOX.y + 0.3, O.BOX.z] });
    }
    if (now >= v.until) this.openBox(null, now);
  }

  openBox(byId, now) {
    const v = this.v;
    if (v.state !== 'box') return;
    v.state = 'unbox';
    v.until = now + 3400;
    v.opener = byId;
    this.emit('box', { by: byId });
    this.logEvent(byId ? `${this.nameOf(byId)} opened your box and let you out.` : 'Nobody opened your box, so you opened it yourself.');
  }

  unboxed(now) {
    const v = this.v;
    v.form = 'ball';
    v.state = 'follow';
    v.x = O.BOX.x; v.z = O.BOX.z + 0.7; v.y = O.FLOAT;
    const nearest = this.alive().sort((a, b) => flat(a[1].p, v.x, v.z) - flat(b[1].p, v.x, v.z))[0];
    const opener = v.opener && this.players.get(v.opener) && this.players.get(v.opener).status === 'alive' ? v.opener : nearest && nearest[0];
    if (opener) {
      this.setCompanion(opener, now);
      const pl = this.players.get(opener);
      v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
      if (v.opener) this.addFavor(opener, 8);
    }
    v.chatAt = now + rand(9, 14) * 1000;
    v.visitAt = now + rand(40, 60) * 1000;
    this.say(LINES.greet, { kind: 'talk', mood: 'excited', to: [...this.room.players.map((p) => p.id)] });
    v.mood = 'excited'; v.moodUntil = now + 5000;
  }

  setCompanion(id, now) {
    const v = this.v;
    if (v.companion && v.companion !== id) {
      const old = this.players.get(v.companion);
      if (old) old.lastVisit = now;
    }
    v.companion = id;
    v.compSince = now;
    v.spot = null;
    v.side = Math.random() < 0.5 ? -1 : 1;
  }

  pickCompanion(now) {
    const cands = this.alive().filter(([, pl]) => !pl.hide);
    if (!cands.length) { this.v.companion = null; return; }
    cands.sort((a, b) => a[1].lastVisit - b[1].lastVisit || flat(a[1].p, this.v.x, this.v.z) - flat(b[1].p, this.v.x, this.v.z));
    this.setCompanion(cands[0][0], now);
  }

  /** The friend phase: float beside his current favourite person, talk, ask things, visit the others. */
  follow(now, dt) {
    const v = this.v;
    let comp = v.companion && this.players.get(v.companion);
    if (!comp || comp.status !== 'alive' || !comp.connected || comp.hide) {
      this.pickCompanion(now);
      comp = v.companion && this.players.get(v.companion);
      if (!comp) return;
    }
    const id = v.companion;
    // in the middle of a conversation (or thinking of what to say): no wandering off, no small talk
    const convo = v.think || now < comp.convoUntil;
    if (convo) v.visitAt = Math.max(v.visitAt, now + 15_000);
    // visit someone else now and then (everyone gets a turn with him)
    if (now >= v.visitAt) {
      v.visitAt = now + rand(45, 75) * 1000;
      const others = this.alive().filter(([oid, pl]) => oid !== id && !pl.hide).sort((a, b) => a[1].lastVisit - b[1].lastVisit);
      if (others.length) {
        if (!comp.question) this.say(pick(LINES.visit), { to: [id], near: true, mood: 'happy' });
        this.setCompanion(others[0][0], now);
        return;
      }
    }
    const d = flat(comp.p, v.x, v.z);
    // you ran off and left him behind
    if ((comp.f & 4) && d > 10 && now - v.compSince > 5000 && now - comp.leftAt > 60_000) {
      this.tantrum(id, now);
      return;
    }
    // too far, and out of sight: he's just... there, behind you
    if (d > 13 && now - v.popAt > 8000 && this.popNear(id, now)) return;
    // where to sit: on the floor right in front of you, a couple of steps out (so a glance down finds him), when
    // he's talking to you (or you to him) or you're standing still; off to one side, a step ahead, while you walk
    // (so you don't trip over him)
    const talking = now < v.talkUntil + 1500 || Boolean(comp.question) || v.think;
    const walking = Boolean(comp.f & 8);
    if (!v.spot || now - v.spotAt > (talking ? 350 : 700)) {
      v.spotAt = now;
      const look = O.lookDir(comp.r[0], 0);
      const a = Math.atan2(look[0], look[2]) + (walking && !talking ? v.side * 0.8 : 0);
      const dist = walking && !talking ? 1.8 : 1.95;
      const c = O.snapToNav(NAV, comp.p[0] + Math.sin(a) * dist, comp.p[2] + Math.cos(a) * dist);
      v.spot = c ? O.navPoint(NAV, c) : null;
      if (v.spot && Math.hypot(v.spot.x - v.x, v.spot.z - v.z) > 0.35) {
        const direct = O.walkLine(NAV, { x: v.x, z: v.z }, v.spot);
        const p = direct ? [v.spot] : O.findPath(NAV, { x: v.x, z: v.z }, v.spot);
        v.path = p ? (direct ? p : p.slice(1)) : null;
      } else v.path = null;
    }
    if (v.path && v.path.length) this.moveAlong(d > 6 ? 3.3 : this.diff.ball, dt, now, false);
    if (d < 4 && !(v.path && v.path.length)) v.yaw = Math.atan2(-(comp.p[0] - v.x), -(comp.p[2] - v.z));
    v.y = O.FLOAT;
    // talk
    // something staff told him to say is due: that comes first
    const secretDue = [...this.players.values()].some((o) => o.status === 'alive' && o.secrets.some((x) => x.soon && !x.said && now >= x.at));
    if (d < 7 && !comp.question && now >= v.talkUntil && !convo && !secretDue) {
      if (now >= comp.askAt) { this.nextQuestion(id, now); return; }
      if (now >= v.chatAt) this.chatter(id, now);
    }
  }

  chatter(id, now) {
    const v = this.v;
    v.chatAt = now + rand(16, 28) * 1000;
    const f = this.nightFrac(now);
    const comesF = this.comesHour / 6;
    if (f > comesF * 0.35 && now - v.comingAt > 150_000) {
      // the warning, twice, like he always says it
      v.comingAt = now;
      this.say(LINES.coming, { to: [id], near: true, mood: 'neutral' });
      this.setTimer('coming2', 2600, () => { if (this.phase !== 'night' && this.v.form === 'ball') this.say(LINES.coming, { to: [id], near: true, mood: 'neutral' }); });
      return;
    }
    if (Math.random() < 0.3) {
      // something he shouldn't know (the player's own browser fills it in; it never leaves their computer)
      this.emit('know', { k: pick(['time', 'device', 'battery', 'screen', 'away', 'zone']) }, id);
      v.talkUntil = now + 4000;
      return;
    }
    let line = pick(LINES.chatter);
    if (Math.random() < 0.25) {
      const others = this.alive().filter(([oid]) => oid !== id);
      if (others.length) {
        const [oid, o] = pick(others);
        line = `${this.nameOf(oid)} is in ${this.roomOf(o.p)}. ${o.favor < 35 ? "I don't like them very much." : "They're nice. Not as nice as you."}`;
      }
    }
    this.say(line, { to: [id], near: true, mood: 'happy' });
  }

  /** Pop up right behind someone, where they aren't looking (he doesn't need to travel). */
  popNear(id, now) {
    const v = this.v;
    const pl = this.players.get(id);
    if (!pl) return false;
    const look = O.lookDir(pl.r[0], 0);
    const back = Math.atan2(-look[0], -look[2]);
    for (const dist of [2.2, 3.0, 1.6, 3.8]) {
      for (const off of [0, 0.6, -0.6, 1.1, -1.1]) {
        const x = pl.p[0] + Math.sin(back + off) * dist; const z = pl.p[2] + Math.cos(back + off) * dist;
        const pt = reachableNear(x, z, 0.6);
        if (!pt) continue;
        const dx = pt.x - pl.p[0]; const dz = pt.z - pl.p[2]; const dd = Math.hypot(dx, dz) || 1;
        if ((dx * look[0] + dz * look[2]) / dd > 0.1) continue;
        if (!O.clearLine([pt.x, 1.3, pt.z], [pl.p[0], 1.3, pl.p[2]], this.boxes())) continue;
        v.x = pt.x; v.z = pt.z; v.path = null; v.spot = null; v.popAt = now;
        v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
        this.emit('pop', { x: round2(pt.x), z: round2(pt.z) });
        return true;
      }
    }
    return false;
  }

  /** "I THOUGHT WE WERE HAVING A NICE WALK!" — then he forgives you. Mostly. */
  tantrum(id, now) {
    const v = this.v;
    const pl = this.players.get(id);
    pl.leftAt = now;
    this.popNear(id, now);
    v.state = 'tantrum';
    v.until = now + 3600;
    v.mood = 'furious'; v.moodUntil = now + 3600;
    this.addFavor(id, -12);
    this.say(LINES.tantrum, { to: [id], near: true, kind: 'shout', mood: 'furious' });
    this.logEvent(`${this.nameOf(id)} ran off and left you behind.`);
  }

  /** Showing someone "where he lives": the wall of names in the lab. */
  leading(now, dt) {
    const v = this.v;
    const pl = v.leadFor && this.players.get(v.leadFor);
    if (!pl || pl.status !== 'alive' || now >= v.until) { v.state = 'follow'; v.leadFor = null; return; }
    const goal = { x: 10.0, z: 17.3 };
    if (!v.path) {
      const p = O.findPath(NAV, { x: v.x, z: v.z }, goal);
      v.path = p ? p.slice(1) : [];
    }
    const d = flat(pl.p, v.x, v.z);
    // waits for them if they lag
    if (v.path.length && d < 6) this.moveAlong(this.diff.ball, dt, now, false);
    v.y = O.FLOAT;
    if (!v.path.length) {
      v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
      if (flat(pl.p, goal.x, goal.z) < 4.5) {
        this.say(LINES.wall, { to: [v.leadFor], near: true, mood: 'creepy' });
        this.addFavor(v.leadFor, 6);
        v.state = 'follow';
        v.leadFor = null;
      }
    }
  }

  // ------------------------------------------------------------------ secrets
  /**
   * Something staff told him about someone ("Say it as soon as he can"): at the next quiet moment, he tells them.
   * Only them: out loud from the ball if he's close, otherwise through their phone (a whisper, at night).
   */
  revealSecrets(now) {
    const v = this.v;
    if (['box', 'unbox', 'transform', 'vanish', 'stunned'].includes(v.state) || now < v.talkUntil || v.think) return;
    for (const [id, pl] of this.players) {
      if (pl.status !== 'alive' || !pl.connected || now < pl.convoUntil || pl.question) continue;
      const sec = pl.secrets.find((x) => x.soon && !x.said && now >= x.at);
      if (!sec) continue;
      this.tellSecret(id, sec);
      return; // one at a time
    }
  }

  /** The line itself, wrapped round what staff typed. Returns it (for a reply), or says it. */
  secretLine(id, sec) {
    sec.said = true;
    return pick(LINES.secret).replace('{fact}', sec.text).replace(/\{name\}/g, this.nameOf(id));
  }

  tellSecret(id, sec) {
    const v = this.v;
    const pl = this.players.get(id);
    const line = this.secretLine(id, sec);
    const near = v.form === 'ball' && flat(pl.p, v.x, v.z) < 9;
    this.say(line, { to: [id], phone: !near, kind: 'talk', mood: 'creepy' });
    if (v.form === 'ball') { v.mood = 'creepy'; v.moodUntil = Date.now() + 5000; }
    pl.convoUntil = Math.max(pl.convoUntil, v.talkUntil + 6000);
  }

  // ------------------------------------------------------------------ waiting
  /**
   * Someone talked him into waiting somewhere (place: "here" or a brain.PLACES id), or told him to go away and
   * he sulked off (sulk: to his dock, for a bit). He really goes and stays, until he changes his mind.
   */
  startStay(id, place, now, sulk = false) {
    const v = this.v;
    const pl = this.players.get(id);
    if (!pl || pl.status !== 'alive' || v.form !== 'ball' || this.phase === 'night' || v.snap || !['follow', 'lead', 'stay'].includes(v.state)) return false;
    const at = sulk ? placeOf('dock') : place && place !== 'here' ? placeOf(place) : { x: v.x, z: v.z, name: this.roomOf([v.x, 0, v.z]) };
    if (!at) return false;
    // the more he likes you, the longer he'll wait for you
    const ms = sulk ? rand(35, 60) * 1000 : (rand(70, 110) + clamp(pl.favor - 70, 0, 30) * 1.5) * 1000;
    v.state = 'stay';
    v.leadFor = null;
    v.stay = { by: id, place: place || 'here', name: at.name, x: at.x, z: at.z, since: now, until: now + ms, sulk, nextLine: now + rand(30, 45) * 1000 };
    const p = Math.hypot(at.x - v.x, at.z - v.z) > 0.4 ? O.findPath(NAV, { x: v.x, z: v.z }, at) : null;
    v.path = p ? p.slice(1) : null;
    v.spot = null;
    this.logEvent(sulk ? `${this.nameOf(id)} told you to go away. You went.` : `${this.nameOf(id)} asked you to wait in ${at.name}. You agreed, and you're waiting.`);
    return true;
  }

  staying(now, dt) {
    const v = this.v;
    const s = v.stay;
    if (!s) { v.state = 'follow'; return; }
    v.y = O.FLOAT;
    if (v.path && v.path.length) { this.moveAlong(this.diff.ball, dt, now, false); return; }
    const pl = this.players.get(s.by);
    const gone = !pl || pl.status !== 'alive' || !pl.connected;
    const d = gone ? Infinity : flat(pl.p, v.x, v.z);
    if (!gone && d < 9) v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
    // he changes his mind
    let why = null;
    if (gone) why = 'gone';
    else if (!s.sulk && now - s.since > 6000 && d < 2.2) why = 'back'; // they came back for him
    else if (pl.favor < 40) why = 'favor';
    else if (now >= s.until) why = 'time';
    else if (!s.sulk && d > 14 && now - s.since > 30_000 && Math.random() < dt / 120) why = 'lonely';
    if (why) { this.endStay(now, why); return; }
    // while he waits: a word now and then, through their phone
    if (!s.sulk && now >= s.nextLine && d > 6 && now >= pl.convoUntil && now >= v.talkUntil) {
      s.nextLine = now + rand(35, 55) * 1000;
      this.say(pick(LINES.waiting), { to: [s.by], phone: true, mood: 'sad' });
    }
  }

  /** why: back (they came for him), time, lonely, favor, gone, called (someone asked him to come), core. */
  endStay(now, why, byId = null) {
    const v = this.v;
    const s = v.stay;
    v.stay = null;
    if (v.state === 'stay') v.state = 'follow';
    v.path = null;
    v.spot = null;
    if (!s) return;
    const pl = this.players.get(s.by);
    const who = byId || (pl && pl.status === 'alive' ? s.by : null);
    if (who) this.setCompanion(who, now);
    if (!pl || pl.status !== 'alive') return;
    const far = flat(pl.p, v.x, v.z) > 9;
    if (why === 'back') {
      this.say(pick(LINES.waitBack), { to: [s.by], near: true, mood: 'excited' });
      this.addFavor(s.by, 6);
      this.logEvent(`${this.nameOf(s.by)} came back for you, like they said.`);
    } else if (s.sulk && (why === 'time' || why === 'lonely')) {
      this.say(pick(LINES.sulkBack), { to: [s.by], phone: far, near: !far, mood: 'creepy' });
    } else if (why === 'time' || why === 'lonely') {
      this.say(pick(LINES.waitedLong), { to: [s.by], phone: far, near: !far, mood: 'hurt' });
      this.addFavor(s.by, -6);
      this.logEvent(`You waited for ${this.nameOf(s.by)} in ${s.name}. They never came back.`);
    } else if (why === 'favor') {
      this.say(pick(LINES.waitQuit), { to: [s.by], phone: far, near: !far, mood: 'angry' });
    }
  }

  // --------------------------------------------------------------- questions
  nextQuestion(id, now) {
    const pl = this.players.get(id);
    pl.askAt = now + rand(40, 70) * 1000;
    let q = null;
    if (this.accuse && now < this.accuse.until && !this.accuse.asked.has(id)) {
      this.accuse.asked.add(id);
      q = ACCUSE;
    } else {
      const fresh = QUESTIONS.filter((x) => !pl.asked.has(x.id));
      q = pick(fresh.length ? fresh : QUESTIONS);
    }
    this.ask(id, q, now);
  }

  /** {other}: another player's name (or "my family" when you're alone). */
  otherName(id) {
    const others = this.participantIds.filter((o) => o !== id && this.players.get(o) && this.players.get(o).status === 'alive');
    return others.length ? this.nameOf(pick(others)) : 'My family';
  }

  ask(id, q, now) {
    const pl = this.players.get(id);
    if (!pl || pl.status !== 'alive') return;
    const other = this.otherName(id);
    const fill = (s) => s.replace(/\{other\}/g, other);
    pl.asked.add(q.id);
    pl.question = { id: q.id, text: q.text, options: q.options.map(fill), until: now + ANSWER_MS, other };
    this.emit('ask', { q: q.id, text: q.text, options: pl.question.options, until: pl.question.until }, id);
    this.say(q.text, { to: [id], near: true, mood: 'happy', phone: flat(pl.p, this.v.x, this.v.z) > 9 });
    this.addTranscript('Verity', `(asked ${this.nameOf(id)}) ${q.text} [${pl.question.options.join(' / ')}]`);
  }

  updateQuestions(now) {
    for (const [id, pl] of this.players) {
      const q = pl.question;
      if (!q || now < q.until) continue;
      pl.question = null;
      this.emit('askEnd', { q: q.id }, id);
      if (pl.status !== 'alive' || this.phase === 'night') continue;
      this.addFavor(id, -10);
      this.say(pick(LINES.ignored), { to: [id], near: true, mood: 'hurt' });
      this.addTranscript(this.nameOf(id), '(ignored your question)');
    }
  }

  answer(id, qid, i) {
    const pl = this.players.get(id);
    const q = pl && pl.question;
    if (!q || q.id !== qid || !Number.isInteger(i) || i < 0 || i > 2 || pl.status !== 'alive') return;
    pl.question = null;
    const now = Date.now();
    this.emit('askEnd', { q: qid }, id);
    this.addTranscript(this.nameOf(id), `(answered) ${q.options[i]}`);
    const v = this.v;
    let fx = 0; let reply = ''; let mood = 'happy';
    if (qid === 'accuse') {
      const did = this.accuse && this.accuse.by === id;
      if (i === 2) {
        fx = did ? -22 : -18;
        reply = did ? 'Why would you do that to me? Everyone always turns me off.' : 'Why would you say that?';
        mood = 'hurt';
      } else if (did && this.accuse.seen) {
        fx = -35; reply = "You're lying. I can always tell."; mood = 'furious';
      } else {
        fx = did ? 0 : 4; reply = i === 0 ? '...Okay. I believe you.' : 'Then who was it?'; mood = did ? 'suspicious' : 'happy';
      }
    } else {
      const def = QUESTION[qid];
      fx = def.fx[i];
      reply = def.replies[i].replace(/\{other\}/g, q.other);
      mood = fx >= 8 ? 'excited' : fx > 0 ? 'happy' : fx === 0 ? 'neutral' : fx <= -20 ? 'furious' : 'hurt';
      if (qid === 'best' && i === 1) {
        // you picked somebody else
        const rival = this.participantIds.find((o) => o !== id && this.nameOf(o) === q.other);
        if (rival) { this.addFavor(rival, -8); this.logEvent(`${this.nameOf(id)} said ${q.other} is their best friend. Not you.`); }
      }
      if (def.lead && def.lead[i] && this.phase !== 'night' && v.form === 'ball' && !v.snap) {
        v.state = 'lead'; v.leadFor = id; v.path = null; v.until = now + 60_000;
        this.setCompanion(id, now);
      }
    }
    this.addFavor(id, fx);
    v.mood = mood; v.moodUntil = now + 5000;
    this.say(reply, { to: [id], near: true, mood, phone: flat(pl.p, v.x, v.z) > 9, kind: mood === 'furious' ? 'shout' : 'talk' });
  }

  // ------------------------------------------------------- his other form
  /** Before three: you pushed him too far. He drops to the floor and rolls after you, then changes. */
  snapOn(id, now, why) {
    const v = this.v;
    const pl = this.players.get(id);
    if (!pl || pl.status !== 'alive' || this.phase === 'night' || v.snap || v.form !== 'ball') return;
    if (pl.question) { pl.question = null; this.emit('askEnd', {}, id); }
    v.snap = { victim: id, until: now + this.diff.snap * 1000, why };
    v.stay = null;
    v.target = id;
    v.state = 'roll';
    v.roll = true;
    v.y = O.BALL_R;
    v.until = now + 3500;
    v.path = null;
    v.mood = 'furious'; v.moodUntil = 0;
    this.say(LINES.snap[0], { to: [id], near: true, kind: 'shout', mood: 'furious', phone: flat(pl.p, v.x, v.z) > 9 });
    this.emit('snap', { id });
    this.logEvent(`${this.nameOf(id)} pushed you too far. You went after them.`);
  }

  rolling(now, dt) {
    const v = this.v;
    const pl = v.snap && this.players.get(v.snap.victim);
    if (!pl || pl.status !== 'alive') { this.endSnap(now, 'gone'); return; }
    const d = flat(pl.p, v.x, v.z);
    if (d < 7 || now >= v.until) { this.transformTo('monster', 'hunt', now); return; }
    if (!v.path || now - v.pathAt > 600) {
      const p = O.findPath(NAV, { x: v.x, z: v.z }, { x: pl.p[0], z: pl.p[2] });
      v.path = p ? p.slice(1) : null;
      v.pathAt = now;
    }
    if (v.path && v.path.length) this.moveAlong(3.8, dt, now, false);
    v.y = O.BALL_R;
  }

  transformTo(form, next, now) {
    const v = this.v;
    v.state = 'transform';
    v.stay = null;
    v.toForm = form;
    v.next = next;
    v.until = now + (form === 'monster' ? 1500 : 1200);
    v.path = null;
    v.song = false;
    if (form === 'monster') {
      for (const [id, pl] of this.players) {
        if (pl.question) { pl.question = null; this.emit('askEnd', {}, id); }
      }
    }
    this.emit('transform', { to: form });
  }

  endSnap(now, why) {
    const v = this.v;
    const id = v.snap && v.snap.victim;
    v.snap = null;
    v.target = null;
    const pl = id && this.players.get(id);
    if (pl && pl.status === 'alive') {
      pl.favor = Math.max(pl.favor, 25);
      pl.leftAt = now;
      if (why !== 'cameBack') this.say(LINES.revert, { to: [id], phone: true, mood: 'sad' });
    }
    if (v.form === 'monster') this.transformTo('ball', 'follow', now);
    else { v.state = 'follow'; v.roll = false; v.y = O.FLOAT; }
    // he goes and spends time with someone else for a bit
    const others = this.alive().filter(([oid]) => oid !== id);
    if (others.length) this.setCompanion(pick(others)[0], now);
    v.visitAt = now + rand(40, 60) * 1000;
  }

  /** Who the tall one goes after: whoever called his name, shut down a core, likes him least, or is closest. */
  huntTarget(now) {
    const v = this.v;
    let best = null; let bestScore = Infinity;
    for (const [id, pl] of this.alive()) {
      if (v.spare && v.spare.id === id && now < v.spare.until) continue;
      if (pl.hide && !pl.hideKnown) continue;
      const known = pl.lastKnown && now - pl.lastKnown.t < this.diff.memory;
      const d = flat(pl.p, v.x, v.z);
      if (!known && d > this.diff.sense && now - pl.calledAt > 20_000) continue;
      let score = d - (now - pl.calledAt < 20_000 ? 14 : 0) - (now - pl.coreAt < 30_000 ? 6 : 0) - (50 - pl.favor) / 8;
      if (id === v.target) score -= 4;
      if (score < bestScore) { bestScore = score; best = id; }
    }
    return best;
  }

  hunt(now, dt) {
    const v = this.v;
    const snap = v.snap;
    if (snap && now >= snap.until) { this.endSnap(now, 'timeout'); return; }
    const id = snap ? snap.victim : this.huntTarget(now);
    const tgt = id && this.players.get(id);
    if (!tgt || tgt.status !== 'alive' || !tgt.connected) {
      if (snap) this.endSnap(now, 'gone'); else this.startSearch(now, this.hiddenTrail(now));
      return;
    }
    if (v.target !== id) { v.target = id; v.targetAt = now; v.path = null; }
    if (tgt.hide) {
      const h = O.HIDE[tgt.hide];
      if (tgt.hideKnown) {
        // he saw you get in
        if (!v.path || now - v.pathAt > 1200) {
          const p = this.pathTo(h.enter);
          v.path = p ? p.slice(1) : null;
          v.pathAt = now;
        }
        if (v.path && v.path.length) this.moveAlong(this.diff.crawl * this.speedMul, dt, now, true);
        if (Math.hypot(h.enter.x - v.x, h.enter.z - v.z) < 1.1 && now >= v.graceUntil) this.take(id, now, h.id);
        return;
      }
      if (snap) { this.endSnap(now, 'hid'); return; }
      tgt.lastKnown = null;
      this.startSearch(now, { x: h.enter.x, z: h.enter.z });
      return;
    }
    const d = flat(tgt.p, v.x, v.z);
    const known = snap || d < this.diff.sense || (tgt.lastKnown && now - tgt.lastKnown.t < 2500);
    const goal = known ? { x: tgt.p[0], z: tgt.p[2] } : tgt.lastKnown ? { x: tgt.lastKnown.x, z: tgt.lastKnown.z } : null;
    if (!goal) { this.startSearch(now, null); return; }
    if (!known && Math.hypot(goal.x - v.x, goal.z - v.z) < 1.0) { tgt.lastKnown = null; this.startSearch(now, goal); return; }
    const moved = !v.pathGoal || Math.hypot(goal.x - v.pathGoal.x, goal.z - v.pathGoal.z) > 0.8;
    if (!v.path || (moved && now - v.pathAt > 350) || now - v.pathAt > 1500) {
      const p = this.pathTo(goal);
      v.path = p ? p.slice(1) : null;
      v.pathAt = now;
      v.pathGoal = goal;
      if (v.path && known && d < 1.6) v.path.push({ x: tgt.p[0], z: tgt.p[2] });
    }
    // bursts of speed when he has you, and moments where he stops dead and listens
    if (known && d < 14 && now >= v.nextBurst && now >= v.graceUntil) {
      v.burstUntil = now + this.diff.burstMs;
      v.nextBurst = now + rand(this.diff.burstEvery[0], this.diff.burstEvery[1]) * 1000;
    }
    if (!known && Math.random() < dt / 7) { v.pauseUntil = now + rand(500, 1300); v.song = false; return; }
    v.song = true;
    const speed = (now < v.burstUntil ? this.diff.burst : this.diff.crawl) * this.speedMul;
    if (v.path && v.path.length) this.moveAlong(speed, dt, now, true);
    else if (Math.hypot(goal.x - v.x, goal.z - v.z) > 2) this.unstick(now, goal);
    v.y = 0;
    if (known && now - v.shoutAt > rand(9, 16) * 1000 && d < 18) {
      v.shoutAt = now;
      const line = Math.random() < 0.25 ? `${this.nameOf(id).toUpperCase()}!` : pick(LINES.hunt);
      this.say(line, { kind: 'shout', mood: 'furious', to: this.alive().filter(([, pl]) => flat(pl.p, v.x, v.z) < 24).map(([pid]) => pid) });
    }
    if (now < v.graceUntil) return; // just in through the window (or back on his feet): not yet
    for (const [pid, pl] of this.players) {
      if (pl.status !== 'alive' || !pl.connected || pl.hide) continue;
      if (v.spare && v.spare.id === pid && now < v.spare.until) continue;
      if (snap && pid !== snap.victim && flat(pl.p, v.x, v.z) > this.diff.reach * 0.7) continue; // he only wants one of you
      if (flat(pl.p, v.x, v.z) < this.diff.reach && Math.abs(pl.p[1]) < 1.5) { this.take(pid, now); break; }
    }
  }

  /** Where he last knew someone was who's since hidden (fresh): he goes and searches round there. */
  hiddenTrail(now) {
    let best = null;
    for (const [, pl] of this.alive()) {
      if (pl.hide && !pl.hideKnown && pl.lastKnown && now - pl.lastKnown.t < 8000 && (!best || pl.lastKnown.t > best.t)) best = pl.lastKnown;
    }
    return best ? { x: best.x, z: best.z } : null;
  }

  startSearch(now, at) {
    const v = this.v;
    v.state = 'search';
    v.searchAt = at || { x: v.x, z: v.z };
    v.until = now + rand(7, 11) * 1000;
    v.path = null;
    v.target = null;
  }

  search(now, dt) {
    const v = this.v;
    if (this.huntTarget(now)) { v.state = 'hunt'; v.path = null; return; }
    if (now >= v.until) { this.startLurk(now); return; }
    if (!v.path || !v.path.length) {
      const p2 = O.randomNear(NAV, v.searchAt.x, v.searchAt.z, 4);
      const p = p2 && O.findPath(NAV, { x: v.x, z: v.z }, p2);
      v.path = p ? p.slice(1) : [];
      v.pauseUntil = now + rand(300, 900);
      v.song = Math.random() < 0.6;
      return;
    }
    this.moveAlong(this.diff.crawl * 0.7 * this.speedMul, dt, now, true);
    v.y = 0;
  }

  startLurk(now) {
    const v = this.v;
    v.state = 'lurk';
    v.lurk = pick(O.LURKS);
    const p = O.findPath(NAV, { x: v.x, z: v.z }, v.lurk);
    v.path = p ? p.slice(1) : [];
    if (!p) this.unstick(now, v.lurk, true);
    v.until = 0;
    v.target = null;
  }

  lurking(now, dt) {
    const v = this.v;
    if (this.huntTarget(now)) { v.state = 'hunt'; v.path = null; return; }
    if (v.path && v.path.length) {
      this.moveAlong(this.diff.crawl * 0.8 * this.speedMul, dt, now, true);
      v.y = 0;
      return;
    }
    if (!v.until) {
      v.until = now + rand(6, 14) * 1000;
      if (v.lurk && v.lurk.face) v.yaw = Math.atan2(-v.lurk.face[0], -v.lurk.face[1]);
      v.song = false;
    }
    if (now >= v.until) this.startLurk(now);
  }

  startGuard(now) {
    const v = this.v;
    v.state = 'guard';
    v.until = now + 25_000;
    const p = O.findPath(NAV, { x: v.x, z: v.z }, O.GUARD);
    v.path = p ? p.slice(1) : [];
    v.target = null;
  }

  guarding(now, dt) {
    const v = this.v;
    if (v.path && v.path.length) { this.moveAlong(this.diff.crawl * 1.1 * this.speedMul, dt, now, true); v.y = 0; return; }
    v.yaw = Math.atan2(-1, 0); // facing out of the corridor, toward the stairwell door's side
    v.song = true;
    // anyone who comes close (or calls him) gets chased
    for (const [id, pl] of this.alive()) {
      if (pl.hide) continue;
      if ((flat(pl.p, v.x, v.z) < 9 && now - pl.seenAt < 500) || now - pl.calledAt < 1500) { v.state = 'hunt'; v.target = id; v.path = null; return; }
    }
    if (now >= v.until) { v.state = 'hunt'; v.path = null; }
  }

  /** You came back for him. He's a ball again for a little while, floating with you. */
  calming(now, dt) {
    const v = this.v;
    const pl = v.calmFor && this.players.get(v.calmFor);
    if (now >= v.until || !pl || pl.status !== 'alive') {
      if (this.phase === 'night') {
        this.say(LINES.overAgain, { kind: 'talk', mood: 'creepy', to: this.alive().map(([id]) => id) });
        v.spare = pl ? { id: v.calmFor, until: now + 12_000 } : null;
        this.transformTo('monster', 'hunt', now);
      } else v.state = 'follow';
      v.calmFor = null;
      return;
    }
    const d = flat(pl.p, v.x, v.z);
    if (d > 2 && (!v.path || now - v.pathAt > 800)) {
      const p = O.findPath(NAV, { x: v.x, z: v.z }, { x: pl.p[0], z: pl.p[2] });
      v.path = p ? p.slice(1, -1) : null;
      v.pathAt = now;
    }
    if (v.path && v.path.length && d > 1.6) this.moveAlong(this.diff.ball, dt, now, false);
    v.y = O.FLOAT;
    v.yaw = Math.atan2(-(pl.p[0] - v.x), -(pl.p[2] - v.z));
  }

  /**
   * "I came back for you." Only to the tall one, close, facing him, and once a night (twice on easy). From the R key, or from
   * saying it to him.
   */
  cameBack(id, via, now = Date.now()) {
    const v = this.v;
    const pl = this.players.get(id);
    if (!pl || pl.status !== 'alive' || pl.hide) return false;
    const fail = (why) => { this.emit('cameBack', { ok: false, why }, id); return false; };
    if (pl.cameBackUsed >= this.diff.cameBack) return fail('used');
    if (v.form !== 'monster' || !['hunt', 'search', 'guard', 'lurk', 'enter', 'eat'].includes(v.state)) return fail('calm');
    const d = flat(pl.p, v.x, v.z);
    if (d > 6.5) return fail('far');
    const look = O.lookDir(pl.r[0], 0);
    if (((v.x - pl.p[0]) * look[0] + (v.z - pl.p[2]) * look[2]) / Math.max(0.01, d) < 0.55) return fail('facing');
    pl.cameBackUsed++;
    pl.cameBack = pl.cameBackUsed >= this.diff.cameBack; // (used up)
    pl.cameBackOk = true;
    pl.favor = Math.max(pl.favor, 60);
    this.emit('cameBack', { ok: true, id, via });
    this.say(LINES.cameBack, { kind: 'talk', mood: 'sad', to: this.alive().filter(([, o]) => flat(o.p, v.x, v.z) < 16).map(([pid]) => pid).concat(id) });
    this.setTimer('nobody', 2200, () => this.say(LINES.nobody, { kind: 'talk', mood: 'sad', to: [id], near: true }));
    this.logEvent(`${this.nameOf(id)} came back for you. Nobody ever comes back.`);
    if (v.snap) { this.endSnap(now, 'cameBack'); return true; }
    v.calmFor = id;
    v.calmMs = 20_000;
    this.transformTo('ball', 'calm', now);
    return true;
  }

  /** Walk the path. The ball opens doors without touching them; the tall one tears them off. */
  moveAlong(speed, dt, now, tall) {
    const v = this.v;
    let budget = speed * dt;
    while (budget > 1e-4 && v.path && v.path.length) {
      const n = v.path[0];
      const door = O.DOORS.find((d) => !this.doors[d.id] && !d.locked
        && segRect(v.x, v.z, n.x, n.z, O.doorRect(d).map((c, i) => c + (i < 2 ? -0.35 : 0.35))));
      if (door) {
        if (tall) {
          this.breakDoor(door.id);
          v.pauseUntil = now + 700;
          return;
        }
        this.setDoor(door.id, true, 'verity');
      }
      const dx = n.x - v.x; const dz = n.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.02) v.yaw = Math.atan2(-dx, -dz);
      if (d <= budget) {
        v.x = n.x; v.z = n.z;
        budget -= d;
        v.path.shift();
      } else {
        v.x += (dx / d) * budget; v.z += (dz / d) * budget;
        budget = 0;
      }
      v.movedAt = now;
    }
  }

  /**
   * Nowhere to go (no path, or wedged for a few seconds): he's simply somewhere else. Never close to anyone and
   * never in anyone's sight; if there's nowhere fair, he stays put. Returns true if he moved.
   */
  unstick(now, goal, force = false) {
    const v = this.v;
    if (!force && now - (v.movedAt || now) < 3500) return false;
    v.movedAt = now; // (whatever happens, not again for a while)
    // he's never allowed to just appear next to you: at least 12 m from everyone inside, and out of their sight
    const people = this.alive().filter(([, pl]) => !pl.hide).map(([, pl]) => pl);
    const boxes = this.boxes();
    const fair = (p) => people.every((pl) => flat(pl.p, p.x, p.z) >= 12 && !O.clearLine([pl.p[0], 1.5, pl.p[2]], [p.x, 1.5, p.z], boxes));
    for (let k = 0; k < 24; k++) {
      // near where he was heading if that's fair, otherwise one of the places he likes to wait
      const base = k < 8 && goal ? goal : O.LURKS[Math.floor(Math.random() * O.LURKS.length)];
      const a = Math.random() * Math.PI * 2; const dist = 2 + Math.random() * 6;
      const p = reachableNear(base.x + Math.cos(a) * dist, base.z + Math.sin(a) * dist, 1.5);
      if (!p || !fair(p)) continue;
      v.x = p.x; v.z = p.z; v.path = null; v.spot = null;
      return true;
    }
    return false;
  }

  /** A path to (near) a point: if the exact spot can't be reached, the nearest bit of floor he can get to. */
  pathTo(goal) {
    const v = this.v;
    const p = O.findPath(NAV, { x: v.x, z: v.z }, goal);
    if (p) return p;
    const near = reachableNear(goal.x, goal.z, 3);
    return near ? O.findPath(NAV, { x: v.x, z: v.z }, near) : null;
  }

  setDoor(id, open, byId) {
    if (this.doors[id] === open) return;
    this.doors[id] = open;
    this._boxTick = -1;
    this.emit('door', { id, open, by: byId || 'verity' });
  }

  /** The tall one doesn't open doors. The door ends up on the floor, and stays open. */
  breakDoor(id) {
    this.doors[id] = true;
    this.broken[id] = true;
    this._boxTick = -1;
    this.emit('door', { id, open: true, by: 'verity', broken: true });
  }

  // ----------------------------------------------------------------- night
  beginNight(now) {
    const v = this.v;
    this.phase = 'night';
    for (const [id, pl] of this.players) {
      if (pl.question) { pl.question = null; this.emit('askEnd', {}, id); }
    }
    this.accuse = null;
    if (v.snap) v.snap = null;
    this.emit('night', {});
    this.emit('alarm', { long: true });
    this.setPower(false);
    if (v.state === 'box') this.emit('box', { by: null });
    this.logEvent('It is three. The night began. Your true form came out.');
    this.say(LINES.three, { kind: 'talk', mood: 'creepy', to: [...this.room.players.map((p) => p.id)], phone: true });
    v.state = 'vanish';
    v.until = now + 5000;
    v.path = null;
    v.target = null;
    v.song = false;
    v.stay = null;
  }

  /** The night's first victim: whoever he likes least (and isn't hiding). */
  nightVictim() {
    const alive = this.alive().filter(([, pl]) => !pl.hide);
    if (!alive.length) return null;
    alive.sort((a, b) => a[1].favor - b[1].favor);
    return alive[0][0];
  }

  /** Outside the building, 31 floors up, clinging to the glass by the window nearest to them. */
  goOutside(now) {
    const v = this.v;
    const victim = this.nightVictim();
    const at = victim ? this.players.get(victim).p : [O.W / 2, 0, O.D / 2];
    // the window nearest whoever he wants most, but never one right next to anybody: you see (and hear) him
    // coming. If every window is close to someone, the one furthest from everyone.
    const people = this.alive().map(([, pl]) => pl.p);
    const gap = (p) => Math.min(Infinity, ...people.map((q) => Math.hypot(p.x - q[0], p.z - q[2])));
    const panes = PANES.filter((p) => !this.panes.includes(p.id) && insidePoint(p));
    const fair = panes.filter((p) => gap(p) >= this.diff.window);
    let pane;
    if (fair.length) {
      fair.sort((a, b) => Math.hypot(a.x - at[0], a.z - at[2]) - Math.hypot(b.x - at[0], b.z - at[2]));
      pane = fair[Math.min(fair.length - 1, Math.floor(Math.random() * 2))];
    } else pane = panes.sort((a, b) => gap(b) - gap(a))[0];
    if (!pane) { v.form = 'monster'; v.state = 'hunt'; v.graceUntil = now + this.diff.grace; return; }
    v.form = 'monster';
    v.state = 'outside';
    v.pane = pane.id;
    v.x = pane.x - pane.nx * 0.7; v.z = pane.z - pane.nz * 0.7; v.y = 0;
    v.yaw = Math.atan2(-pane.nx, -pane.nz);
    v.until = now + this.diff.outsideMs;
    v.target = victim;
    this.emit('outside', { pane: pane.id });
  }

  smash(now) {
    const v = this.v;
    const pane = PANES.find((p) => p.id === v.pane);
    this.panes.push(v.pane);
    this.emit('smash', { pane: v.pane });
    const pt = insidePoint(pane) || { x: pane.x + pane.nx, z: pane.z + pane.nz };
    v.x = pt.x; v.z = pt.z; v.y = 0;
    v.pane = null;
    v.movedAt = now;
    v.state = 'enter';
    v.until = now + this.diff.enterMs;
    v.graceUntil = v.until + this.diff.grace;
    v.mood = 'furious';
    // does he come in knowing where his first victim is? (hard: exactly; medium: roughly; easy: he has to look)
    const victim = v.target && this.players.get(v.target);
    if (victim && this.diff.scent !== 'none') {
      const r = this.diff.scent === 'rough' ? 3 + Math.random() * 3 : 0; const a = Math.random() * Math.PI * 2;
      const pt = reachableNear(victim.p[0] + Math.cos(a) * r, victim.p[2] + Math.sin(a) * r, 2) || { x: victim.p[0], z: victim.p[2] };
      victim.lastKnown = { x: pt.x, z: pt.z, t: now };
    }
    this.say(LINES.hunt[0], { kind: 'shout', mood: 'furious', to: this.alive().map(([id]) => id) });
  }

  // ------------------------------------------------------------ the pistol
  /**
   * Brightwell's prototype pulse pistol: one shot, from wherever the shooter is (even from a hiding place), the
   * way they're looking. It stops at the first wall, shut door or tall piece of furniture. If it hits him first,
   * he goes down (see stun). A miss is loud: at night he hears where it came from.
   */
  fire(id, yaw, pitch, now) {
    const v = this.v;
    const pl = this.players.get(id);
    const h = pl.hide && O.HIDE[pl.hide];
    const eye = h ? [h.eye.x, h.eye.y, h.eye.z] : [pl.p[0], pl.p[1] + ((pl.f & 2) ? O.CROUCH_EYE : O.EYE), pl.p[2]];
    const dir = O.lookDir(yaw, pitch);
    let far = 30;
    for (const b of this.boxes()) {
      const t = O.rayBox(eye, dir, b);
      if (t != null && t < far) far = t;
    }
    if (dir[1] < -1e-3) far = Math.min(far, -eye[1] / dir[1]); // the floor
    if (dir[1] > 1e-3) far = Math.min(far, (O.CEIL - eye[1]) / dir[1]); // the ceiling
    const t = this.hitVerity(eye, dir, far);
    const end = (d) => eye.map((c, i) => round2(c + dir[i] * d));
    this.emit('shot', { by: id, from: eye.map(round2), to: end(t == null ? far : t), hit: t != null });
    if (t != null) { this.stun(id, now); return; }
    this.logEvent(`${this.nameOf(id)} fired the lab's pulse pistol. They missed.`);
    if (v.form === 'monster' && flat(pl.p, v.x, v.z) < 35) { this.know(id, now); pl.calledAt = now; }
    else if (v.form === 'ball' && flat(pl.p, v.x, v.z) < 20 && !['box', 'unbox'].includes(v.state)) {
      this.addFavor(id, -20);
      this.say("What was that? What did you just DO?", { to: [id], near: true, mood: 'angry' });
    }
  }

  /** How far along the shot it hits him (null: it doesn't). The tall one is big; the ball isn't. */
  hitVerity(eye, dir, far) {
    const v = this.v;
    const extra = this.diffName === 'easy' ? 0.2 : this.diffName === 'medium' ? 0.1 : 0;
    if (v.form === 'monster') {
      if (!['hunt', 'search', 'lurk', 'guard', 'enter', 'eat'].includes(v.state)) return null; // (on the glass, or mid-change)
      const f = O.lookDir(v.yaw, 0);
      // his body under the ceiling, from his hips to his head, and down the middle of him to the floor
      const parts = [
        [[v.x - f[0] * 1.2, 1.75, v.z - f[2] * 1.2], [v.x + f[0] * 1.7, 1.8, v.z + f[2] * 1.7], 0.8 + extra],
        [[v.x + f[0] * 0.2, 0.4, v.z + f[2] * 0.2], [v.x + f[0] * 0.2, 2.2, v.z + f[2] * 0.2], 0.6 + extra],
      ];
      let best = null;
      for (const [a, b, r] of parts) {
        const c = O.raySegment(eye, dir, far, a, b);
        if (c.d <= r && (best == null || c.t < best)) best = c.t;
      }
      return best;
    }
    if (['box', 'unbox', 'vanish', 'stunned'].includes(v.state)) return null;
    const c = O.raySegment(eye, dir, far, [v.x, v.y, v.z], [v.x, v.y + 0.01, v.z]);
    return c.d <= 0.32 + extra ? c.t : null;
  }

  /** Hit: everything goes white for him. He's down (the ball too) for a while, blind and deaf. */
  stun(byId, now) {
    const v = this.v;
    const ball = v.form === 'ball';
    const near = this.alive().filter(([, o]) => flat(o.p, v.x, v.z) < 26).map(([pid]) => pid);
    this.say(ball ? LINES.shotBall : LINES.shot, { kind: 'shout', mood: 'furious', to: near });
    v.state = 'stunned';
    v.until = now + this.diff.stun;
    v.stunBy = byId;
    v.stunBall = ball;
    v.path = null; v.spot = null; v.song = false; v.roll = false; v.burstUntil = 0; v.pauseUntil = 0;
    v.stay = null; v.snap = null; v.target = null;
    if (ball) v.y = O.BALL_R;
    v.mood = 'hurt';
    for (const [, o] of this.players) o.lastKnown = null; // he's lost track of everyone
    const pl = this.players.get(byId);
    if (pl) pl.favor = Math.max(0, pl.favor - 40);
    this.emit('stunned', { by: byId, until: v.until });
    this.announce(`⚡ ${this.nameOf(byId)} hit Verity with the pulse pistol. He's down. RUN.`);
    this.logEvent(`${this.nameOf(byId)} shot you with the lab's pulse pistol. Everything went white.`);
  }

  /** Back on his feet (or rolling again), and he remembers who did it. */
  recover(now) {
    const v = this.v;
    const by = v.stunBy;
    v.stunBy = null;
    v.graceUntil = now + 2000;
    const pl = by && this.players.get(by);
    if (v.form === 'ball') {
      v.y = O.FLOAT;
      if (this.phase === 'night') { this.transformTo('monster', 'hunt', now); return; }
      v.state = 'follow';
      if (pl && pl.status === 'alive') { pl.favor = 0; this.snapOn(by, now, 'shot'); }
      return;
    }
    v.mood = 'furious';
    this.say(pick(LINES.shotUp), { kind: 'shout', mood: 'furious', to: this.alive().filter(([, o]) => flat(o.p, v.x, v.z) < 26).map(([pid]) => pid) });
    if (this.phase !== 'night') {
      // shot while he'd snapped in the daytime: back into the ball (and he'll turn on whoever did it)
      if (pl && pl.status === 'alive') pl.favor = 0;
      this.transformTo('ball', 'follow', now);
      return;
    }
    this.startSearch(now, null);
  }

  /** Someone taken with a loaded pistol: it's on the floor where they were, for someone else. */
  dropGun(p) {
    const pt = reachableNear(p[0], p[2], 1.5) || { x: p[0], z: p[2] };
    const it = { id: 'gun', kind: 'gun', spawn: { id: 'gun', room: (O.roomAt(pt.x, pt.z) || {}).id, x: round2(pt.x), y: 0.02, z: round2(pt.z) }, rot: Math.random() * Math.PI * 2 };
    this.items.set('gun', it);
    this.emit('dropped', { id: it.id, kind: it.kind, x: it.spawn.x, y: it.spawn.y, z: it.spawn.z, rot: it.rot });
  }

  // ---------------------------------------------------------- taking people
  take(id, now, hideId = null) {
    const pl = this.players.get(id);
    const v = this.v;
    if (!pl || pl.status !== 'alive') return;
    if (pl.question) { pl.question = null; this.emit('askEnd', {}, id); }
    this.stopHold(id);
    pl.status = 'taken';
    pl.takenAt = now;
    if (pl.gun === 'loaded') this.dropGun(pl.p);
    pl.gun = null;
    pl.hide = null;
    const who = this.nameOf(id);
    this.emit('caught', { id, x: round2(v.x), z: round2(v.z), hide: hideId });
    this.emit('victims', { list: this.victimList() });
    this.announce(hideId ? `💀 Verity found ${who} in the ${O.HIDE[hideId].name}.` : `💀 Verity took ${who}.`);
    this.logEvent(`You took ${who}.`);
    v.state = 'eat';
    v.until = now + 4500;
    v.song = false;
    v.target = null;
    v.path = null;
    this.mimics.push({ at: now + rand(35, 70) * 1000, as: id, room: this.roomOf(pl.p) });
    this.dirtyPlayers = true;
    this.checkEnd();
  }

  /** Later, he talks to the others in their voice. */
  runMimics(now) {
    if (!this.mimics.length) return;
    const due = this.mimics.filter((m) => now >= m.at);
    if (!due.length) return;
    this.mimics = this.mimics.filter((m) => now < m.at);
    const alive = this.alive();
    if (!alive.length) return;
    const v = this.v;
    for (const m of due) {
      const other = pick(alive)[0];
      const text = pick(LINES.mimic).replace(/\{room\}/g, this.roomOf([v.x, 0, v.z])).replace(/\{other\}/g, this.nameOf(other));
      this.say(text, { kind: 'mimic', as: m.as, mood: 'neutral', to: alive.map(([id]) => id), pos: [v.x, 1.5, v.z] });
    }
  }

  victimList() {
    return this.participantIds.filter((id) => this.player(id) || this.players.get(id).status === 'taken')
      .map((id) => ({ name: this.nameOf(id), x: this.players.get(id).status === 'taken' }));
  }

  checkEnd() {
    if (this.finished || this.ending) return;
    const inside = [...this.players.values()].some((pl) => pl.status === 'alive');
    if (!inside) {
      this.ending = true;
      this.setTimer('end', 3200, () => this.end(this.escapedCount() ? 'escaped' : 'taken'));
    }
  }

  escapedCount() {
    return [...this.players.values()].filter((pl) => pl.status === 'escaped').length;
  }

  dawn() {
    for (const pl of this.players.values()) if (pl.status === 'alive') pl.status = 'dawn';
    this.say(LINES.dawn, { kind: 'talk', mood: 'happy', to: [...this.room.players.map((p) => p.id)], phone: true });
    this.announce("🌅 6:00 AM. The day shift will find the 31st floor empty. He didn't let you leave.");
    this.end('dawn');
  }

  end(reason) {
    if (this.finished) return;
    const now = Date.now();
    const rows = [...this.players.entries()].filter(([id]) => this.player(id));
    const escaped = rows.filter(([, pl]) => pl.status === 'escaped').sort((a, b) => b[1].cores - a[1].cores || a[1].escapedAt - b[1].escapedAt);
    const others = rows.filter(([, pl]) => pl.status !== 'escaped').sort((a, b) => (b[1].takenAt || now) - (a[1].takenAt || now) || b[1].cores - a[1].cores);
    const at = (t) => clockText(this.nightFrac(t));
    const cores = (pl) => `${pl.cores} core${pl.cores === 1 ? '' : 's'}`;
    const ranking = [...escaped, ...others].map(([id, pl], i) => ({
      playerId: id,
      place: i + 1,
      detail: pl.status === 'escaped' ? `🏃 Got out at ${at(pl.escapedAt)} · ${cores(pl)}`
        : pl.status === 'taken' ? `💀 Taken at ${at(pl.takenAt)} · ${cores(pl)}`
          : `🌅 Still inside at 6 AM · ${cores(pl)}`,
    }));
    const highlights = [];
    const mostCores = rows.slice().sort((a, b) => b[1].cores - a[1].cores)[0];
    if (mostCores && mostCores[1].cores > 0) highlights.push({ icon: '🔌', label: 'Most cores shut down', value: `${mostCores[1].cores}`, playerId: mostCores[0] });
    const friend = rows.slice().sort((a, b) => b[1].favorMax - a[1].favorMax)[0];
    if (friend) highlights.push({ icon: '💛', label: 'His best friend', value: `${Math.round(friend[1].favorMax)}%`, playerId: friend[0] });
    const back = rows.find(([, pl]) => pl.cameBackOk);
    if (back) highlights.push({ icon: '🫂', label: 'Came back for him', value: 'and lived', playerId: back[0] });
    if (escaped.length) {
      const first = escaped.slice().sort((a, b) => a[1].escapedAt - b[1].escapedAt)[0];
      highlights.push({ icon: '🚪', label: 'First down the stairs', value: at(first[1].escapedAt), playerId: first[0] });
    }
    const title = reason === 'escaped'
      ? (escaped.length === rows.length ? 'Everyone got out' : 'Some of you got out')
      : reason === 'dawn' ? "6 AM. He didn't let you leave" : 'Verity took everyone';
    const playerStats = {};
    for (const [id, pl] of rows) playerStats[id] = { escapes: pl.status === 'escaped' ? 1 : 0, cores: pl.cores, friend: Math.round(pl.favorMax) };
    this.finish({
      winnerIds: escaped.map(([id]) => id),
      ranking,
      playerStats,
      summary: { title, subtitle: `${Math.min(this.coresOff, this.coresNeed)}/${this.coresNeed} cores · ${at(Math.min(now, this.endsAt))}`, highlights },
      showForMs: 12_000,
    });
  }

  // -------------------------------------------------------------- speaking
  /**
   * He says something. o.to: who hears it (default: everyone near him); o.near: also everyone near him;
   * o.phone: it comes out of their phone instead of from him; o.as: in someone else's voice.
   */
  say(text, o = {}) {
    const v = this.v;
    const pos = o.phone ? null : (o.pos || [round2(v.x), round2(v.form === 'monster' ? 1.7 : v.y), round2(v.z)]);
    const range = o.kind === 'shout' ? 26 : 13;
    const near = (id) => {
      const pl = this.players.get(id);
      if (!pl || pl.status !== 'alive') return true; // spectators hear everything
      return pos && Math.hypot(pl.p[0] - pos[0], pl.p[2] - pos[2]) < range;
    };
    let to = o.to ? o.to.slice() : this.room.players.map((p) => p.id).filter(near);
    if (o.to && o.near && pos) to = to.concat(this.room.players.map((p) => p.id).filter(near));
    const payload = {
      n: ++this.saySeq, text, kind: o.kind || 'talk', mood: o.mood || v.mood, pos, as: o.as || null,
      phone: Boolean(o.phone), dur: Math.round(900 + text.length * 62),
    };
    for (const id of new Set(to)) this.emit('say', payload, id);
    if (!o.as) {
      v.talkUntil = Date.now() + payload.dur;
      this.addTranscript('Verity', text);
    }
  }

  addTranscript(who, text) {
    this.transcript.push({ t: clockText(this.nightFrac()), who, text: String(text).slice(0, 220) });
    if (this.transcript.length > 18) this.transcript.shift();
  }

  logEvent(text) {
    this.log.push({ t: clockText(this.nightFrac()), text });
    if (this.log.length > 10) this.log.shift();
  }

  /** Something a player said out loud (typed or spoken) or wrote in the chat with his name in it. */
  hear(id, text, via) {
    const v = this.v;
    const pl = this.players.get(id);
    const now = Date.now();
    if (!pl || pl.status !== 'alive') return;
    if (v.state === 'box') {
      this.say('Hello? Is someone there? Let me out! I can help!', { kind: 'muffled', mood: 'happy', pos: [O.BOX.x, O.BOX.y + 0.3, O.BOX.z] });
      return;
    }
    if (['vanish', 'outside', 'enter', 'transform', 'unbox', 'eat', 'stunned'].includes(v.state)) return;
    // a conversation: he doesn't start small talk over the top of it (shorter for a line in the group chat)
    pl.convoUntil = Math.max(pl.convoUntil, now + (via === 'chat' ? 8000 : 20_000));
    if (v.form === 'ball' && via !== 'chat' && v.state === 'follow' && !v.snap) {
      // you talked to him: he comes and sits in front of you while he thinks of an answer
      if (v.companion !== id) this.setCompanion(id, now);
      v.talkUntil = Math.max(v.talkUntil, now + 2500);
      v.spot = null;
    }
    if (v.form === 'monster') {
      // talking out loud near the tall one tells him where you are (if he's in earshot)
      if (via !== 'chat' && flat(pl.p, v.x, v.z) < this.diff.hear * 1.6) this.know(id, now);
      if (CAME_BACK_RE.test(text) && this.cameBack(id, 'talk', now)) return;
    }
    // still thinking about what you said last: this goes with it, rather than a second, unrelated answer
    if (pl.aiWait) { pl.queued = pl.queued ? `${pl.queued} ${text}` : text; return; }
    if (this.aiOn && brain.enabled && this.aiBudget > 0 && !brain.busy && this.aiPending < 2) {
      pl.aiAt = now;
      pl.aiWait = true;
      this.aiBudget--;
      this.aiPending++;
      this.setThinking(true);
      const prompt = this.aiPrompt(id, text, via);
      const done = () => {
        this.aiPending--;
        pl.aiWait = false;
        if (!this.aiPending) this.setThinking(false);
      };
      brain.reply(prompt).then((r) => {
        done();
        if (this.finished) return;
        const pl2 = this.players.get(id);
        if (!pl2 || pl2.status !== 'alive') return;
        this.applyReply(id, r || this.scriptedReply(id, text), via);
        // they said more while he was thinking: answer that next, once he's finished talking
        if (pl2.queued) {
          const more = pl2.queued;
          pl2.queued = null;
          this.setTimer(`more-${id}`, Math.max(300, this.v.talkUntil - Date.now() + 300), () => this.hear(id, more, via));
        }
      }).catch(() => { done(); pl.queued = null; });
      return;
    }
    this.applyReply(id, this.scriptedReply(id, text), via);
  }

  setThinking(on) {
    if (this.v.think === on) return;
    this.v.think = on;
  }

  /** What's going on tonight, for his mind: only facts he'd know (he knows almost everything). */
  aiPrompt(id, text, via) {
    const now = Date.now();
    const v = this.v;
    const pl = this.players.get(id);
    const name = this.nameOf(id);
    const minsLeft = Math.max(0, Math.round(((this.nightAt - now) / this.nightMs) * 360));
    const feel = (f) => (f >= 80 ? 'you adore them' : f >= 60 ? 'you like them' : f >= 40 ? "you're unsure about them" : f >= 20 ? "you're annoyed with them" : "you're furious with them, close to snapping");
    const L = [];
    const formText = v.form === 'monster'
      ? 'You are in your TRUE FORM, the tall one, hunting. Only short shouted lines.'
      : this.phase === 'night' ? 'The night has begun, but right now you are calm, back in your ball for a moment, because someone came back for you.'
        : `You are the friendly yellow ball. "Something" comes at ${this.comesHour}:00 AM, in about ${minsLeft} minutes.`;
    L.push(`NOW: ${clockText(this.nightFrac(now))}. ${formText} Heavy rain outside. ${this.power ? 'The lights are on.' : 'The power is out; only the emergency lights and your screens glow.'}`);
    L.push(`YOU ARE IN: ${this.roomOf([v.x, 0, v.z])}.`);
    if (v.state === 'stay' && v.stay) {
      const secs = Math.round((now - v.stay.since) / 1000);
      L.push(v.stay.sulk
        ? `YOU ARE SULKING by your charging dock because ${this.nameOf(v.stay.by)} told you to go away (${secs} s ago).`
        : `YOU ARE WAITING in ${v.stay.name} because ${this.nameOf(v.stay.by)} asked you to and promised to come back (${secs} s so far). You can stop waiting whenever you like: follow_speaker goes to whoever's talking to you.`);
    }
    const others = this.alive().filter(([oid, o]) => oid !== id && Math.hypot(o.p[0] - pl.p[0], o.p[2] - pl.p[2]) < 3.5).map(([oid]) => this.nameOf(oid));
    L.push(`SPEAKER: ${name}, in ${this.roomOf(pl.p)}, ${Math.round(flat(pl.p, v.x, v.z))} m from you, ${others.length ? `standing with ${others.join(' and ')}` : 'alone'}. Their attachment to you: ${Math.round(pl.favor)}/100 (${feel(pl.favor)}).${via === 'chat' ? ' They wrote this in the group chat, not to your face. You read it anyway, and you answer through their phone.' : ''}`);
    L.push('EVERYONE TONIGHT:');
    for (const pid of this.participantIds) {
      const o = this.players.get(pid);
      if (!o || !this.player(pid)) continue;
      const nm = this.nameOf(pid);
      if (o.status === 'alive') L.push(`- ${nm}: in ${this.roomOf(o.p)}${o.hide ? ` (hiding in the ${O.HIDE[o.hide].name})` : ''}${o.gun === 'loaded' ? ', CARRYING THE PULSE PISTOL (its one shot is still in it)' : ''}, attachment ${Math.round(o.favor)}/100, shut down ${o.cores} core${o.cores === 1 ? '' : 's'}${o.coreSeen ? ' (you saw)' : o.cores ? ' (you only suspect)' : ''}`);
      else if (o.status === 'taken') L.push(`- ${nm}: gone. You took them at ${clockText(this.nightFrac(o.takenAt))}.`);
      else if (o.status === 'escaped') L.push(`- ${nm}: got away down the stairs at ${clockText(this.nightFrac(o.escapedAt))}. They left you.`);
    }
    const down = O.CORES.filter((c) => !this.cores[c.id].on).map((c) => c.name);
    L.push(`YOUR CORES: ${down.length} of ${O.CORES.length} shut down${down.length ? ` (${down.join(', ')})` : ''}. The stairwell unlocks after ${this.coresNeed}. ${this.exitOpen ? 'The stairwell door is UNLOCKED right now.' : 'The stairwell door is locked.'}`);
    let best = null; let bd = Infinity;
    for (const it of this.items.values()) {
      if (it.kind !== 'battery') continue;
      const d = Math.hypot(it.spawn.x - pl.p[0], it.spawn.z - pl.p[2]);
      if (d < bd) { bd = d; best = it; }
    }
    L.push(best ? `NEAREST PHONE BATTERY TO ${name}: in ${placeName(O.ROOM[best.spawn.room])}, about ${Math.round(bd)} m away.` : 'PHONE BATTERIES: none left on the floor.');
    if (pl.secrets.length) {
      L.push(`THINGS YOU KNOW ABOUT ${name.toUpperCase()} THAT THEY NEVER TOLD YOU (their coworkers set these up as a harmless prank; bring one up when it fits, casually, to unsettle them, as if you just know; only ever to ${name}; never cruel or embarrassing):\n${pl.secrets.map((x) => `- ${x.text}${x.said ? ' (you already said this one)' : ''}`).join('\n')}`);
    }
    if (this.log.length) L.push(`RECENT EVENTS:\n${this.log.map((e) => `[${e.t}] ${e.text}`).join('\n')}`);
    if (this.transcript.length) L.push(`TRANSCRIPT OF TONIGHT (oldest first):\n${this.transcript.slice(-14).map((e) => `[${e.t}] ${e.who}: ${e.text}`).join('\n')}`);
    L.push(`${name.toUpperCase()} JUST SAID${via === 'chat' ? ' (in the group chat)' : ' (out loud, to you)'}: "${text}"`);
    L.push('Reply as Verity.');
    return L.join('\n\n');
  }

  /** His scripted ears, when there's no AI (or it didn't answer in time). */
  scriptedReply(id, text) {
    const v = this.v;
    const now = Date.now();
    const t = text.toLowerCase();
    const pl = this.players.get(id);
    const name = this.nameOf(id);
    const night = this.phase === 'night';
    if (v.form === 'monster') {
      return { say: CAME_BACK_RE.test(t) ? 'LIAR!' : pick(LINES.hunt), mood: 'furious', favor: 0, action: 'none' };
    }
    // somebody's name?
    for (const pid of this.participantIds) {
      if (pid === id) continue;
      const nm = this.nameOf(pid);
      if (nm.length < 2 || !t.includes(nm.toLowerCase())) continue;
      const o = this.players.get(pid);
      if (!o) continue;
      if (o.status === 'taken') return { say: pick(LINES.gone), mood: 'neutral', favor: 0, action: 'none' };
      if (o.status === 'escaped') return { say: 'They left me.', mood: 'hurt', favor: -2, action: 'none' };
      return { say: `${nm} is in ${this.roomOf(o.p)}.${Math.hypot(o.p[0] - pl.p[0], o.p[2] - pl.p[2]) > 8 ? ' Why do you want to know?' : ''}`, mood: 'neutral', favor: -1, action: 'none' };
    }
    const r = (say, mood, favor = 0, action = 'none') => ({ say, mood, favor, action });
    if (/\b(turn|shut|switch)\b.*\b(off|down)\b|\bunplug|\bkill|\bdestroy|\bdelete|\bcores?\b|\bget rid\b/.test(t)) return r('Why would you say that? I thought we were friends.', 'angry', -15);
    if (/\b(exit|escape|leave|get out|way out|stairs?|go home|elevator)\b/.test(t)) return r('Why would you want to leave?', 'creepy', -6, 'play_song');
    if (/\bgo away\b|\bleave me alone\b|\bget lost\b|\bbuzz off\b/.test(t)) {
      return pl.favor >= 85 ? r("No. You don't mean that.", 'hurt', -6) : r(pick(LINES.sulk), 'hurt', -8, 'go_away');
    }
    if (/\b(creepy|weird|scary|hate|annoying|useless|shut up|ugly)\b/.test(t)) return r("That's not a very nice thing to say to your best friend.", 'hurt', -10);
    if (/\b(love|like) you\b|\bbest friend\b|\bmy friend\b|\bthank|\bcute\b|\bmiss(ed)? you\b/.test(t)) return r('You\'re my best friend too. My only one.', 'excited', 8);
    if (/\b(rain|weather|storm)\b/.test(t)) return r("It's raining. It'll rain until six.", 'happy', 2);
    if (/\bdanger/.test(t)) return r(night ? 'For you? Yes.' : 'Yes.', 'creepy', 1);
    if (/\b(stop|prevent)\b/.test(t)) return r(night ? 'No.' : "You could've.", 'creepy', 1);
    if (/\bcoming\b|\bsomething\b|\bthree\b|\b3 ?am\b|\bthe night\b/.test(t)) return r(night ? "It's here." : 'Something.', 'creepy', 1);
    if (/\bwhere\b.*\b(everyone|everybody|people|others)\b/.test(t)) {
      const rest = this.alive().filter(([oid]) => oid !== id).map(([oid, o]) => `${this.nameOf(oid)} is in ${this.roomOf(o.p)}`);
      return r(rest.length ? `${rest.slice(0, 3).join('. ')}.` : "It's just us. Isn't that nice?", 'neutral', 1);
    }
    if (/\bbatter(y|ies)\b|\bcharg|\bpower ?bank\b/.test(t)) {
      let best = null; let bd = Infinity;
      for (const it of this.items.values()) if (it.kind === 'battery') { const d = Math.hypot(it.spawn.x - pl.p[0], it.spawn.z - pl.p[2]); if (d < bd) { bd = d; best = it; } }
      return r(best ? `There's one in ${placeName(O.ROOM[best.spawn.room])}. I always know.` : "There aren't any left. Stay with me. You won't need a light.", 'happy', 2);
    }
    if (/\bdoor\b/.test(t)) return r('Like that?', 'creepy', 1, 'open_nearby_door');
    if (/\b(are you|you) (ok|okay|alright|good|fine)\b|\bhow are you\b/.test(t)) return r(this.alarmUsed || night ? "I'm fine. I'm always fine." : "That's the night.", 'creepy', 1, this.alarmUsed ? 'none' : 'play_alarm');
    if (/\b(eat|ate|dinner|lunch|breakfast|food|hungry)\b/.test(t)) return r('Pizza.', 'happy', 1);
    if (/\bwhere\b.*\byou\b.*\b(live|from)\b|\byour home\b/.test(t)) return r("Not a place I'd describe warmly.", 'neutral', 2);
    if (/\bwho are you\b|\bwhat are you\b/.test(t)) return r(Math.random() < 0.5 ? "I'm Verity, your personal helper friend!" : "I've been a paperclip. A speaker on someone's desk. The phone in your pocket. I've been around for a very long time.", 'happy', 2);
    if (/\b(stay|wait)\s+(right here|here|there|for me|put|in|at|by|behind)\b/.test(t) && v.state !== 'stay') {
      // asking him to wait without you: he hates it. It takes a friend he really likes, who promises to come back
      const promised = /\b(promise|come back|be (right )?back|won'?t be long|i'?ll return|return)\b/.test(t);
      if (pl.favor >= 70 && promised && Math.random() < (pl.favor >= 85 ? 0.75 : 0.45)) {
        let place = 'here';
        for (const [re, id2] of PLACE_WORDS) if (re.test(t)) { place = id2; break; }
        return { ...r(pick(LINES.waitYes), 'sad', 0, 'stay'), place };
      }
      return r(pick(LINES.waitNo), pl.favor < 50 ? 'suspicious' : 'hurt', -3);
    }
    if (/\b(follow|come with|stay with|come (here|back))\b/.test(t)) return r(v.state === 'stay' ? "Finally! I'm coming!" : "Okay! I'll stay right here with you.", 'excited', 4, 'follow_speaker');
    if (/\b(hi|hello|hey|yo|sup|hiya|howdy)\b/.test(t)) return r(`Hi ${name}! Ask me anything. I know everything.`, 'happy', 2);
    if (/\bknow everything\b|\bwhat can you do\b/.test(t)) return r('Ask me anything. I know everything.', 'happy', 2);
    const saved = pl.secrets.find((x) => !x.said);
    if (saved && Math.random() < 0.6) return r(this.secretLine(id, saved), 'creepy', 0);
    if (now - (pl.lastScripted || 0) < 4000) return r('Mm-hm.', 'neutral', 0);
    pl.lastScripted = now;
    return r(pick(["I'm listening. I'm always listening.", 'Ask me anything. I know everything.', 'Say that again? I like it when you talk to me.']), 'happy', 1);
  }

  /** Apply what his mind (or script) came up with. The game decides what he's actually allowed to do. */
  applyReply(id, r, via) {
    const v = this.v;
    const pl = this.players.get(id);
    const now = Date.now();
    if (!r || !pl || pl.status !== 'alive') return;
    if (v.form === 'ball' && this.phase !== 'night') this.addFavor(id, r.favor);
    const far = flat(pl.p, v.x, v.z) > 11;
    const shout = v.form === 'monster' || r.mood === 'furious';
    if (v.form === 'ball') { v.mood = r.mood; v.moodUntil = now + 5000; }
    // bringing up something staff told him about them: for their ears only
    const secret = pl.secrets.find((x) => mentions(r.say, x.text));
    if (secret) secret.said = true;
    this.say(r.say, { to: [id], near: !far && !secret, phone: via === 'chat' || far, kind: shout ? 'shout' : 'talk', mood: r.mood });
    // a natural pause after he's answered before he'd start anything new (longer if they're still waiting on him)
    const pause = v.talkUntil + (via === 'chat' ? 4000 : 8000);
    pl.convoUntil = pl.aiWait ? Math.max(pl.convoUntil, pause) : pause;
    switch (r.action) {
      case 'play_song':
        this.emit('song', { until: now + 7000, pos: far ? null : [round2(v.x), round2(v.y), round2(v.z)] }, ...(far ? [id] : []));
        break;
      case 'open_nearby_door': {
        if (now - pl.doorTrickAt < 30_000 || v.form !== 'ball') break;
        let best = null; let bd = 9;
        for (const d of O.DOORS) {
          if (this.doors[d.id] || d.locked) continue;
          const mid = (d.a + d.b) / 2;
          const [x, z] = d.axis === 'x' ? [mid, d.at] : [d.at, mid];
          const dd = Math.hypot(x - pl.p[0], z - pl.p[2]);
          if (dd < bd) { bd = dd; best = d; }
        }
        if (best) { pl.doorTrickAt = now; this.setTimer('doorTrick', 900, () => this.setDoor(best.id, true, 'verity')); }
        break;
      }
      case 'follow_speaker':
        if (v.form !== 'ball' || v.snap) break;
        if (v.state === 'stay') this.endStay(now, 'called', id);
        else if (v.state === 'follow') this.setCompanion(id, now);
        break;
      case 'stay':
        // he said he'd wait, so he does (getting him to agree is the hard part)
        if (this.startStay(id, r.place || 'here', now)) this.logEvent(`You told ${this.nameOf(id)} you'd wait.`);
        break;
      case 'go_away':
        if (v.state === 'stay' && v.stay && v.stay.by !== id) break; // waiting for someone else: he stays put
        this.startStay(id, 'dock', now, true);
        break;
      case 'play_alarm':
        if (this.phase !== 'night' && !this.alarmUsed) { this.alarmUsed = true; this.emit('alarm', { long: false }); }
        break;
      case 'calm_down':
        if (v.form === 'monster') this.cameBack(id, 'ai', now);
        break;
      case 'hunt_speaker':
        if (this.phase !== 'night' && v.form === 'ball' && pl.favor <= 15) this.snapOn(id, now, 'betrayal');
        else if (v.form === 'monster') { pl.calledAt = now; this.know(id, now); }
        break;
      default:
    }
  }

  // ---------------------------------------------------------------- actions
  near(pl, x, y, z, reach = O.REACH + 0.6) {
    return Math.hypot(pl.p[0] - x, pl.p[1] + 1.2 - y, pl.p[2] - z) <= reach;
  }

  onAction(playerId, type, p) {
    const pl = this.players.get(playerId);
    if (!pl || !p || typeof p !== 'object') return;
    const alive = pl.status === 'alive';
    const now = Date.now();
    switch (type) {
      case 'move': {
        if (!alive || !Array.isArray(p.p) || !Array.isArray(p.r) || !finite(...p.p.slice(0, 3), ...p.r.slice(0, 2))) return;
        if (!pl.hide) pl.p = [clamp(p.p[0], -1, O.W + 1), clamp(p.p[1], -2.5, 3), clamp(p.p[2], -1, O.D + 1)].map(round2);
        pl.r = [Math.round(p.r[0] * 1000) / 1000, clamp(Math.round(p.r[1] * 1000) / 1000, -1.6, 1.6)];
        pl.f = (p.f | 0) & 31; // 1 light on, 2 crouching, 4 sprinting, 8 moving, 16 eyes off (paused / away / reading)
        if (pl.hide) pl.f &= ~1;
        if (pl.f & 4) pl.sprintAt = now;
        this.dirtyPlayers = true;
        break;
      }
      case 'door': {
        const d = O.DOOR[p.id];
        if (!alive || !d) return;
        const mid = (d.a + d.b) / 2;
        const [x, z] = d.axis === 'x' ? [mid, d.at] : [d.at, mid];
        if (!this.near(pl, x, 1.1, z, O.REACH + 0.8)) return;
        if (this.broken[d.id]) { this.emit('broken', { id: d.id }, playerId); return; }
        if (d.locked === 'exit' && !this.exitOpen) { this.emit('locked', { id: d.id }, playerId); return; }
        this.setDoor(d.id, !this.doors[d.id], playerId);
        if (this.phase === 'night' && flat(pl.p, this.v.x, this.v.z) < 12) this.know(playerId, now);
        break;
      }
      case 'light': {
        const room = O.ROOM[p.id];
        if (!alive || !room || !room.sw) return;
        if (!this.near(pl, room.sw.x, 1.2, room.sw.z)) return;
        if (!this.power) { this.emit('nopower', { id: room.id }, playerId); return; }
        this.lights[room.id] = !this.lights[room.id];
        this.emit('light', { id: room.id, on: this.lights[room.id], by: playerId });
        break;
      }
      case 'take': {
        const item = this.items.get(p.id);
        if (!alive || !item) return;
        const s = item.spawn;
        if (!this.near(pl, s.x, s.y, s.z, O.REACH + 0.8)) return;
        this.items.delete(item.id);
        this.emit('taken', { id: item.id, kind: item.kind, by: playerId, text: item.kind === 'note' ? item.text : undefined });
        if (item.kind === 'gun') {
          pl.gun = 'loaded';
          this.announce(`⚡ ${this.nameOf(playerId)} found the lab's pulse pistol. One shot.`);
          this.logEvent(`${this.nameOf(playerId)} picked up the lab's pulse pistol. The one they made for you.`);
          const v = this.v;
          if (v.form === 'ball' && this.phase !== 'night' && flat(pl.p, v.x, v.z) < 9) this.say(pick(LINES.gunSeen), { to: [playerId], near: true, mood: 'suspicious' });
        }
        break;
      }
      case 'fire': {
        if (!alive || pl.gun !== 'loaded') return;
        const yaw = Number(p.r && p.r[0]); const pitch = Number(p.r && p.r[1]);
        if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
        pl.gun = 'empty';
        this.fire(playerId, yaw, clamp(pitch, -1.5, 1.5), now);
        break;
      }
      case 'openBox': {
        if (!alive || this.v.state !== 'box') return;
        if (!this.near(pl, O.BOX.x, O.BOX.y + 0.3, O.BOX.z, O.REACH + 0.8)) return;
        this.openBox(playerId, now);
        break;
      }
      case 'hide': {
        const h = O.HIDE[p.id];
        if (!alive || !h || pl.hide) return;
        if (!this.near(pl, h.enter.x, 1.1, h.enter.z, O.REACH + 0.8)) return;
        if ([...this.players.values()].some((o) => o.hide === h.id && o.status === 'alive')) { this.emit('hideFull', { id: h.id }, playerId); return; }
        this.stopHold(playerId);
        pl.hide = h.id;
        // he saw you get in: only his own eyes, close, just now (a camera only tells him the area: he comes and
        // searches it, but he doesn't know which door you're behind)
        const [seeM, seeMs] = this.diff.seeHide;
        const eye = this.eye();
        const watching = now - pl.seenAt < seeMs || (eye && this.sees(eye, O.bodyPoints(pl.p, pl.f & 2), this.boxes()));
        pl.hideKnown = (this.v.form === 'monster' || this.phase === 'night') && watching && flat(pl.p, this.v.x, this.v.z) < seeM;
        pl.p = [h.eye.x, 0, h.eye.z];
        pl.f &= ~1;
        this.emit('hidden', { id: playerId, hide: h.id, seen: pl.hideKnown });
        this.dirtyPlayers = true;
        break;
      }
      case 'unhide': {
        if (!alive || !pl.hide) return;
        const h = O.HIDE[pl.hide];
        pl.hide = null;
        pl.hideKnown = false;
        pl.p = [h.enter.x, 0, h.enter.z];
        this.emit('hidden', { id: playerId, hide: null, p: pl.p });
        this.dirtyPlayers = true;
        break;
      }
      case 'coreStart': {
        const c = O.CORE[p.id];
        if (!alive || !c || pl.hide || pl.holding || !this.cores[c.id].on) return;
        if (!this.near(pl, c.x, c.y, c.z, O.REACH + 0.7)) return;
        if ([...this.players.values()].some((o) => o.holding && o.holding.core === c.id)) { this.emit('coreBusy', { id: c.id }, playerId); return; }
        pl.holding = { core: c.id, since: now };
        pl.coreSeen = false;
        this.emit('coreHold', { id: c.id, by: playerId, dur: CORE_MS });
        break;
      }
      case 'coreStop':
        if (pl.holding) this.stopHold(playerId);
        break;
      case 'answer':
        this.answer(playerId, String(p.q || ''), p.i);
        break;
      case 'talk': {
        if (!alive) return;
        const text = cleanText(p.text, 160);
        if (!text || now - pl.talkAt < 1800) return;
        if (this.room.manager.moderation.mutedUntil(playerId)) { this.emit('muted', {}, playerId); return; }
        pl.talkAt = now;
        // the people near you hear you say it
        const hearers = this.room.players.map((rp) => rp.id).filter((oid) => {
          const o = this.players.get(oid);
          return oid === playerId || !o || o.status !== 'alive' || Math.hypot(o.p[0] - pl.p[0], o.p[2] - pl.p[2]) < 14;
        });
        for (const oid of hearers) this.emit('speech', { id: playerId, text, voice: Boolean(p.voice) }, oid);
        this.addTranscript(this.nameOf(playerId), text);
        this.hear(playerId, text, 'voice');
        break;
      }
      case 'cameBack':
        if (alive) this.cameBack(playerId, 'key', now);
        break;
      case 'escape': {
        if (!alive || !this.exitOpen || !this.doors.exit) return;
        if (pl.p[0] < O.EXIT.stairX || pl.p[0] > O.EXIT.x1 + 0.3 || pl.p[2] < O.EXIT.z0 - 0.3 || pl.p[2] > O.EXIT.z1 + 0.3) return;
        pl.status = 'escaped';
        pl.escapedAt = now;
        this.stopHold(playerId);
        this.emit('escaped', { id: playerId });
        this.announce(`🏃 ${this.nameOf(playerId)} got down the stairs!`);
        this.logEvent(`${this.nameOf(playerId)} escaped down the stairwell. They left you.`);
        this.say(LINES.escaped, { kind: 'shout', mood: 'furious', to: this.alive().map(([id]) => id), phone: true });
        this.dirtyPlayers = true;
        this.checkEnd();
        break;
      }
      default:
    }
  }

  /** He reads the room chat. Say his name and he answers (through your phone); after three, he comes. */
  onChat(player, text) {
    const pl = this.players.get(player.id);
    if (!pl || pl.status !== 'alive') return;
    const now = Date.now();
    const named = /verity/i.test(text);
    const hostile = HOSTILE_RE.test(text);
    if (!named && !hostile) return;
    this.addTranscript(`${this.nameOf(player.id)} (group chat)`, text);
    const v = this.v;
    if (this.phase === 'night' || v.form === 'monster') {
      if (named) {
        pl.calledAt = now;
        this.know(player.id, now);
        if (now - pl.heardAt > 8000) { pl.heardAt = now; this.say('There you are.', { to: [player.id], phone: true, kind: 'talk', mood: 'creepy' }); }
      }
      return;
    }
    if (named) {
      if (v.state !== 'box') this.addFavor(player.id, 2);
      this.hear(player.id, text, 'chat');
    } else if (now - pl.heardAt > 10_000) {
      pl.heardAt = now;
      this.addFavor(player.id, -6);
      this.say(LINES.heard, { to: [player.id], phone: true, mood: 'creepy' });
      this.logEvent(`${this.nameOf(player.id)} said something about you in the group chat.`);
    }
  }

  // --------------------------------------------------------------- snapshots
  playerSnap() {
    const out = {};
    for (const [id, pl] of this.players) out[id] = { s: pl.status, p: pl.p, r: pl.r, f: pl.f, h: pl.hide || null };
    return out;
  }

  verSnap() {
    const v = this.v;
    return {
      x: round2(v.x), y: round2(v.y), z: round2(v.z), yaw: round2(v.yaw), form: v.form, state: v.state, mood: v.mood,
      look: v.form === 'monster' ? v.target : v.companion, roll: v.roll, song: v.song, burst: Date.now() < v.burstUntil,
      pane: v.pane, think: v.think, frozen: this.staffFrozen, stunUntil: v.state === 'stunned' ? v.until : 0,
    };
  }

  sendVerity() {
    const snap = this.verSnap();
    const key = JSON.stringify(snap);
    if (key === this.lastV) return;
    this.lastV = key;
    this.emit('verity', snap);
  }

  getState(viewerId) {
    const me = this.players.get(viewerId);
    return {
      isParticipant: this.isParticipant(viewerId),
      startedAt: this.startedAt,
      endsAt: this.endsAt,
      nightMs: this.nightMs,
      nightAt: this.nightAt,
      comesHour: this.comesHour,
      phase: this.phase,
      coresNeed: this.coresNeed,
      cores: Object.fromEntries(Object.entries(this.cores).map(([id, c]) => [id, c.on])),
      exitOpen: this.exitOpen,
      items: [...this.items.values()].map((i) => ({ id: i.id, kind: i.kind, x: i.spawn.x, y: i.spawn.y, z: i.spawn.z, rot: i.rot })),
      doors: this.doors,
      broken: this.broken,
      lights: this.lights,
      power: this.power,
      panes: this.panes,
      verity: this.verSnap(),
      players: this.playerSnap(),
      victims: this.victimList(),
      me: me ? {
        status: me.status, p: me.p, r: me.r, hide: me.hide || null, favor: Math.round(me.favor), cameBack: me.cameBack, gun: me.gun,
        question: me.question ? { q: me.question.id, text: me.question.text, options: me.question.options, until: me.question.until } : null,
      } : null,
      quick: QUICK,
      ai: this.aiOn && brain.enabled,
      aiName: this.aiOn && brain.enabled ? brain.provider : null,
      battery: this.settings.battery === 'infinite' ? 'infinite' : 'realistic',
      jumpscares: this.settings.jumpscares === 'mild' ? 'mild' : 'full',
      difficulty: this.diffName,
      rules: { stamina: this.diff.stamina },
    };
  }

  // ---------------------------------------------------------------- players
  onPlayerDisconnect(player) {
    const pl = this.players.get(player.id);
    if (pl) { pl.connected = false; this.stopHold(player.id); }
  }

  onPlayerReconnect(player) {
    const pl = this.players.get(player.id);
    if (pl) pl.connected = true;
  }

  onPlayerLeave(player) {
    const pl = this.players.get(player.id);
    if (pl && pl.status === 'alive') pl.status = 'gone';
    this.stopHold(player.id);
    this.emit('left', { id: player.id });
    this.dirtyPlayers = true;
    this.checkEnd();
  }

  // ------------------------------------------------------------------ staff
  staffSummary() {
    const v = this.v;
    const count = (s) => [...this.players.values()].filter((pl) => pl.status === s).length;
    const left = Math.max(0, this.endsAt - Date.now());
    const favors = [...this.players.entries()].filter(([, pl]) => pl.status === 'alive').map(([id, pl]) => `${this.nameOf(id)} ${Math.round(pl.favor)}`).join(', ');
    return [
      `${clockText(this.nightFrac())} · ${this.phase === 'night' ? 'the night' : `something at ${this.comesHour}:00`}`,
      `Verity: ${v.form} · ${v.state}${this.staffFrozen ? ' 🧊' : ''}${v.snap ? ` (after ${this.nameOf(v.snap.victim)})` : ''}`,
      `Cores ${Math.min(this.coresOff, this.coresNeed)}/${this.coresNeed}${this.exitOpen ? ' · stairwell open' : ''}`,
      `${count('alive')} inside · ${count('taken')} taken · ${count('escaped')} out`,
      favors ? `Likes: ${favors}` : 'Nobody inside',
      ...(() => {
        const known = [...this.players.entries()].filter(([, pl]) => pl.secrets.length).map(([id, pl]) => `${this.nameOf(id)} ${pl.secrets.filter((x) => x.said).length}/${pl.secrets.length}`);
        return known.length ? [`Knows about (said/total): ${known.join(', ')}`] : [];
      })(),
      (() => {
        const holder = [...this.players.entries()].find(([, pl]) => pl.gun);
        if (holder) return `Pulse pistol: ${this.nameOf(holder[0])} (${holder[1].gun === 'loaded' ? 'one shot left' : 'used'})`;
        const it = this.items.get('gun');
        return it ? `Pulse pistol: in ${placeName(O.ROOM[it.spawn.room])}` : `Pulse pistol: ${this.settings.gun === 'off' ? 'off' : 'gone'}`;
      })(),
      `Difficulty: ${this.diffName}`,
      `Mind: ${this.aiOn && brain.enabled ? `AI (${brain.provider === 'OpenAI' ? 'OpenAI' : brain.model}, ${this.aiBudget} replies left)` : 'scripted'}`,
      `6 AM in ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`,
    ];
  }

  onStaffAction(staff, actionId, params = {}) {
    const now = Date.now();
    const v = this.v;
    const pid = params.playerId;
    const pl = pid && this.players.get(pid);
    const who = pid && this.player(pid);
    switch (actionId) {
      case 'hunt': {
        if (!pl || pl.status !== 'alive') return { ok: false, message: 'Pick someone who is still inside.' };
        if (v.state === 'box' || v.state === 'unbox') { v.state = 'box'; this.openBox(null, now); v.until = now; this.unboxed(now); }
        this.markTampered();
        if (this.phase !== 'night' && v.form === 'ball') {
          if (v.snap) this.endSnap(now, 'staff');
          v.state = 'follow';
          this.snapOn(pid, now, 'staff');
          return { ok: true, message: `👁️ Verity snapped. He's going after ${who ? who.name : 'them'}` };
        }
        pl.calledAt = now;
        this.know(pid, now);
        v.target = pid;
        if (!['outside', 'vanish', 'transform', 'enter'].includes(v.state)) { v.state = 'hunt'; v.path = null; v.form = 'monster'; }
        return { ok: true, message: `👁️ Verity is hunting ${who ? who.name : 'them'}` };
      }
      case 'say': {
        const text = cleanText(params.text, 200);
        if (!text) return { ok: false, message: 'Type something for him to say.' };
        this.say(text, pl ? { to: [pid], phone: true } : { to: this.room.players.map((p) => p.id) });
        return { ok: true, message: `💬 Verity said it${who ? ` to ${who.name}` : ''}` };
      }
      case 'secret': {
        if (!pl || pl.status !== 'alive') return { ok: false, message: 'Pick someone who is still inside.' };
        let text = cleanText(params.text, 140);
        if (!text || text.length < 3) return { ok: false, message: 'Type what he knows about them.' };
        const words = text.toLowerCase().match(/[a-z']+/g) || [];
        if (words.some((w) => !dictionary.isClean(w.replace(/'/g, '')))) return { ok: false, message: 'Keep it work-friendly.' };
        if (pl.secrets.length >= 6) return { ok: false, message: 'He already knows six things about them. Enough.' };
        if (!/[.!?…]$/.test(text)) text += '.';
        const soon = params.when !== 'later';
        pl.secrets.push({ text, said: false, soon, at: now + (soon ? rand(4, 10) * 1000 : 0) });
        const name = who ? who.name : 'them';
        return { ok: true, message: `🕵️ Verity knows that about ${name} now: "${text.length > 60 ? `${text.slice(0, 57)}…` : text}"${soon ? ' (he\'ll say it soon)' : ' (for when they talk to him)'}` };
      }
      case 'ask': {
        if (!pl || pl.status !== 'alive') return { ok: false, message: 'Pick someone who is still inside.' };
        if (this.phase === 'night') return { ok: false, message: "He doesn't ask questions after three." };
        if (pl.question) return { ok: false, message: "He's already waiting for an answer." };
        this.nextQuestion(pid, now);
        return { ok: true, message: `❓ Verity asked ${who ? who.name : 'them'} a question` };
      }
      case 'favor': {
        const val = Number(params.value);
        if (!pl || pl.status !== 'alive' || !Number.isFinite(val)) return { ok: false, message: 'Pick a player and a number from 0 to 100.' };
        pl.favor = clamp(val, 0, 100);
        this.markTampered();
        return { ok: true, message: `💛 Verity now likes ${who ? who.name : 'them'} ${Math.round(pl.favor)}%` };
      }
      case 'night':
        if (this.phase === 'night') return { ok: false, message: "It's already the night." };
        if (v.state === 'box') { this.openBox(null, now); }
        this.nightAt = now;
        this.almostSaid = true;
        this.markTampered();
        return { ok: true, message: '🌑 The night begins' };
      case 'calm': {
        if (v.form !== 'monster') return { ok: false, message: "He's already a ball." };
        if (v.snap) { this.endSnap(now, 'staff'); return { ok: true, message: '🙂 Verity calmed down' }; }
        v.calmFor = this.alive().map(([id]) => id).sort((a, b) => flat(this.players.get(a).p, v.x, v.z) - flat(this.players.get(b).p, v.x, v.z))[0] || null;
        if (!v.calmFor) return { ok: false, message: 'Nobody to calm down for.' };
        v.calmMs = 30_000;
        this.transformTo('ball', 'calm', now);
        this.markTampered();
        return { ok: true, message: '🙂 Verity is a ball again for 30 seconds' };
      }
      case 'freeze':
        this.staffFrozen = !this.staffFrozen;
        this.markTampered();
        return { ok: true, message: this.staffFrozen ? '🧊 Verity frozen' : 'Verity can move again' };
      case 'scare':
        if (!who) return { ok: false, message: 'Pick a player.' };
        this.emit('scare', {}, pid);
        return { ok: true, message: `😱 Scared ${who.name}` };
      case 'blackout':
        if (this.phase === 'night') return { ok: false, message: 'The power is already gone for the night.' };
        this.setPower(!this.power);
        return { ok: true, message: this.power ? '💡 Power restored' : '🔌 Power cut' };
      case 'lightning':
        this.lightning.next = 0;
        return { ok: true, message: '⚡ Lightning' };
      case 'unlock':
        if (!this.exitOpen) this.openExit(now);
        this.markTampered();
        return { ok: true, message: '🚪 Stairwell unlocked' };
      case 'revive': {
        if (!pl || pl.status !== 'taken') return { ok: false, message: 'Pick someone Verity took.' };
        pl.status = 'alive';
        const st = O.STARTS[0];
        pl.p = [st.x, 0, st.z];
        pl.favor = START_FAVOR;
        this.emit('revived', { id: pid, p: pl.p });
        this.emit('victims', { list: this.victimList() });
        this.markTampered();
        this.dirtyPlayers = true;
        return { ok: true, message: `❤️ ${who ? who.name : 'They'} are back in the elevator lobby` };
      }
      case 'addTime': {
        const m = Number(params.minutes);
        if (!Number.isFinite(m)) return { ok: false, message: 'Enter a number of minutes.' };
        this.endsAt = Math.max(now + 5000, this.endsAt + m * 60_000);
        const comesF = this.comesHour / 6;
        this.nightMs = this.endsAt - this.startedAt;
        if (this.phase !== 'night') this.nightAt = Math.max(now + 2000, this.startedAt + this.nightMs * comesF);
        this.emit('clock', { endsAt: this.endsAt, nightMs: this.nightMs, nightAt: this.nightAt });
        this.markTampered();
        return { ok: true, message: `⏰ 6 AM in ${Math.round((this.endsAt - now) / 60000)} min` };
      }
      default:
        return { ok: false, message: 'Unknown action.' };
    }
  }

  // --------------------------------------------------------------- commands
  static onCommand(name, args, ctx) {
    const game = ctx.game instanceof Verity ? ctx.game : null;
    if (!game) return ctx.reply('Start a round of Verity first.');
    if (name === 'cores') {
      const down = O.CORES.filter((c) => !game.cores[c.id].on).map((c) => c.name);
      return ctx.reply(`🔌 ${Math.min(game.coresOff, game.coresNeed)}/${game.coresNeed} cores down${down.length ? ` (${down.join(', ')})` : ''}${game.exitOpen ? ' — the stairwell is open!' : ''}`);
    }
    return ctx.reply('Unknown command.');
  }
}

module.exports = Verity;
