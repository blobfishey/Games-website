import { h, toast } from '/js/core/ui.js';
import { touchNow } from './touchtext.js';
import { net, store } from '/js/core/net.js';
import { NODES, BRANCHES, GID, canBuy, effectsOf, nodeLines, statText, isFree, ancestors, offGunOf, nodesFor, anyNode, SEASON_BRANCHES, HAT, NO_HAT, passOwned } from './engine/tree.js';
import { GUNS, gunBlocked, gunOutOfSeason, NO_SEC, NADES } from './engine/guns.js';
import { VTYPES, DEFAULT_TYPE } from './engine/vtypes.js';
import { GEAR, DEFAULT_GEAR } from './engine/gear.js';
import { traits } from './armory.js';
import { openGunsmith } from './gunsmith.js';
import { devSwitch } from './devswitch.js';

const TAU = Math.PI * 2;
const RING = (d) => (d <= 0 ? 0 : 320 + (d - 1) * 300); // (how far out each step from the middle is, in world units: roomy, so
// it opens on the middle and the first steps out, and you drag or zoom out to see the rest)
const ZMIN = 0.07; const ZMAX = 2.8; // (zoom: right out, the whole tree fits, a phone's too; right in)
const SIZE = { core: 50, hub: 38, item: 28, rare: 27, up: 22, link: 17 }; // (rare: the ★ at the tips; link: to the Gunsmith)
const LENS = { r: 170, push: 0.34, grow: 0.62 }; // (CSS px round the cursor; how far it pushes nodes apart; how much they grow)
const EMOJI = '"Apple Color Emoji", sans-serif, "Noto Color Emoji"';
const FONT = '"Helvetica Neue", Helvetica, Arial, system-ui, sans-serif, "Noto Color Emoji"';
const MONO = '"Courier New", monospace, "Noto Color Emoji"';

let current = null;

/** Open Upgrade Development (or, if it's open, look at `focus`). Returns the screen. */
export function openTree(opts = {}) {
  if (current) { if ('round' in opts) { current.opts.round = opts.round; current.renderCard(); current.renderTop(); } if (opts.focus) current.focus(opts.focus); return current; }
  current = new TreeScreen(opts);
  return current;
}

/** Close it, if it's open (the lobby or the game it was opened from went away). */
export function closeTree() { if (current) current.close(); }

const hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return ((x >>> 0) % 10000) / 10000; };
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (hex, a) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; };
const kindOf = (n) => (n.id === 'core' ? 'core' : n.parents[0] === 'core' ? 'hub' : n.item ? 'item' : n.link ? 'link' : n.rare ? 'rare' : 'up');
const BR = { ...BRANCHES, ...SEASON_BRANCHES }; // (a season's branch too: winter's, while it's on)
const seasonId = () => (store.state.season && store.state.season.id) || null; // (the site's, live: js/core/season.js)
const money = (n) => `$${Number(n || 0).toLocaleString()}`;
const SLOTS = {
  gun: { key: GID, def: 'carbine', icon: '🔫', use: 'Use this', on: '✓ In your hands', next: 'Bring it next round', toast: (n) => `${n.icon} You'll bring the ${n.name}.` },
  gear: { key: `${GID}:ability`, def: DEFAULT_GEAR, icon: '⭐', use: 'Bring this', on: '✓ You bring this', next: 'Bring it next round', toast: (n) => `${n.icon} You'll bring ${n.name}.` },
  type: { key: `${GID}:verity`, def: DEFAULT_TYPE, icon: '🫥', use: 'Be this one', on: '✓ You\'re him', next: 'Be this one next round', toast: (n) => `${n.icon} When you're Verity, you'll be ${n.name}.` },
  sec: { key: `${GID}:secondary`, def: NO_SEC, icon: '🔁', use: 'Carry this', on: '✓ Your secondary', next: 'Carry it next round', toast: (n) => `${n.icon} You'll carry the ${n.name} as your secondary.` },
  nade: { key: `${GID}:secondary`, def: NO_SEC, icon: '💣', use: 'Carry these', on: '✓ Your secondary', next: 'Carry them next round', toast: (n) => `${n.icon} You'll carry ${n.name}s as your secondary.` }, // (the same slot as a sidearm)
  hat: { key: `${GID}:hat`, def: NO_HAT, icon: '🎅', use: 'Wear it', on: '✓ You\'re wearing it', next: 'Wear it', toast: (n) => `${n.icon} You're wearing the ${n.name}.` }, // (winter's: looks only)
};

/** A soft round glow in a colour, drawn once. */
function glowSprite(color, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, rgba(color, 0.85)); gr.addColorStop(0.22, rgba(color, 0.42)); gr.addColorStop(0.55, rgba(color, 0.12)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}

/** An emoji drawn once (grey: washed out, for locked nodes). */
function iconSprite(icon, grey, size = 72) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.font = `${Math.round(size * 0.68)}px ${EMOJI}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(icon, size / 2, size * 0.54);
  if (grey) {
    try {
      const im = g.getImageData(0, 0, size, size); const d = im.data;
      for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * 0.62; d[i] = l; d[i + 1] = l * 0.97; d[i + 2] = l * 0.9; }
      g.putImageData(im, 0, 0);
    } catch { /* (it stays in colour) */ }
  }
  return c;
}

class TreeScreen {
  constructor(opts) {
    this.opts = opts;
    this.sel = null; this.hover = null; this.busy = false;
    this.particles = []; this.rings = []; this.pops = new Map(); this.flows = new Map();
    this.cam = { x: 0, y: 0, z: 0.5 }; this.tgt = { x: 0, y: 0, z: 0.5 };
    this.rot = -0.15; this.drift = 0; this.lens = 0; this.lean = 0;
    this.mouse = { x: 0, y: 0, in: false }; this.cur = { x: 0, y: 0 };
    this.pointers = new Map(); this.drag = null; this.lastInput = performance.now();
    this.t = 0; this.last = performance.now();
    this.dprCap = 2; this.gapSum = 0; this.gapN = 0; this.qAt = performance.now() + 2500; // (a slow device: fewer pixels, see frame)
    this.build();
    this.layout();
    this.sprites();
    this.resize();
    this.fit(true);
    if (opts.focus) this.focus(opts.focus, true);
    this.offWallet = store.on('wallet', () => { this.layoutIfStaffChanged(); this.renderCard(); this.renderTop(); });
    this.offSeason = store.on('season', () => { this.layoutIfStaffChanged(); if (this.sel && !this.byId.has(this.sel)) this.sel = null; this.renderCard(); }); // (winter on or off: its branch comes and goes)
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
    // (on devices that use Google's emojis, draw the icons again once the font's in)
    if (document.documentElement.classList.contains('emoji-noto') && document.fonts && document.fonts.load) {
      document.fonts.load(`52px "Noto Color Emoji"`, NODES.map((n) => n.icon).join('')).then(() => { if (current === this) this.sprites(); }).catch(() => {});
    }
  }

  wallet() { return store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false }; }
  ownedList() { const w = this.wallet(); return (w.owned && w.owned[GID]) || []; }
  owns(id) { const w = this.wallet(); if (anyNode(id) && anyNode(id).advent) return Boolean(w.staff) || this.ownedList().includes(id); return Boolean(w.staff) || Boolean(w.pass && anyNode(id) && !anyNode(id).staffOnly) || isFree(id) || this.ownedList().includes(id); }
  /** 'own' | 'buy' (can be bought next) | 'locked'. */
  stateOf(id) {
    if (anyNode(id) && anyNode(id).link) return this.owns(anyNode(id).parents[0]) ? 'own' : 'locked'; // (the Gunsmith's links: lit once the gun's yours)
    if (this.owns(id)) return 'own';
    const w = this.wallet();
    return canBuy(id, new Set([...this.ownedList(), ...(w.staff ? NODES.map((n) => n.id) : [])])) ? 'buy' : 'locked';
  }
  fx() { const w = this.wallet(); return effectsOf(w.staff ? 'all' : w.pass ? passOwned() : this.ownedList()); }
  /** What you're using of a kind ('gun' | 'gear' | 'type'): this round's (from the start screen), or what you've picked. */
  using(kind) {
    const r = this.opts.round; const S = SLOTS[kind];
    if (kind === 'hat') return (this.wallet().equip || {})[S.key] === HAT ? HAT : NO_HAT;
    const now = r && r.current && r.current(kind);
    if (now) return now;
    const id = (this.wallet().equip || {})[S.key];
    if (kind === 'gun' && id && gunBlocked(this.wallet(), id)) return S.def; // (one that's off right now: the carbine)
    if (kind === 'sec' || kind === 'nade') return id && ((GUNS[id] && GUNS[id].sec) || NADES[id]) && this.owns(id) ? id : S.def;
    return id && (kind === 'gun' ? GUNS[id] : kind === 'type' ? VTYPES[id] : GEAR[id]) ? id : S.def;
  }
  inUse(id) { const n = anyNode(id); return Boolean(n && n.item) && this.using(n.item.kind) === id; }
  async use(kind, id) {
    if (this.busy) return;
    this.busy = true; this.renderCard();
    try {
      const r = this.opts.round;
      if (r && r.pick && kind !== 'hat') await r.pick(kind, id);
      else {
        const res = await net.request('wallet:equip', { gameId: GID, item: id });
        if (!res.ok) { this.say(res.error || "Couldn't pick that.", 'error'); return; }
        if (res.wallet) store.set({ wallet: res.wallet });
        this.say(id === DEFAULT_GEAR ? 'No ability next round.' : id === NO_SEC ? 'No secondary next round.' : id === NO_HAT ? 'Hat off.' : SLOTS[kind].toast(anyNode(id) || GEAR[id]), 'success');
      }
    } finally { this.busy = false; this.renderCard(); this.renderTop(); }
  }

  visible(n) { return !n.staffOnly || this.wallet().staff || this.ownedList().includes(n.id); }

  // ------------------------------------------------------------ the page
  build() {
    const root = h('div.rv-tree', { role: 'dialog', 'aria-label': 'Upgrade Development' });
    this.canvas = h('canvas.rv-tree-canvas', { 'aria-label': 'The upgrade tree: drag to move, scroll or pinch to zoom, click a node', tabindex: '0' });
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.topEl = h('div.rv-tree-top');
    this.cardEl = h('div.rv-tree-card.hidden');
    this.noteEl = h('div.rv-tree-note.hidden');
    const zoom = (k) => { this.tgt.z = Math.max(ZMIN, Math.min(ZMAX, this.tgt.z * k)); this.touched(); };
    this.tools = h('div.rv-tree-tools',
      h('button.rv-tree-btn', { title: 'Zoom in', 'aria-label': 'Zoom in', onclick: () => zoom(1.3) }, '＋'),
      h('button.rv-tree-btn', { title: 'Zoom out', 'aria-label': 'Zoom out', onclick: () => zoom(1 / 1.3) }, '－'),
      h('button.rv-tree-btn', { title: 'Back to the middle', 'aria-label': 'Back to the middle', onclick: () => { this.fit(); this.touched(); } }, '⌂'));
    this.hint = h('div.rv-tree-hint', touchNow() ? 'Drag to move · pinch to zoom · tap a node to buy it or use it' : 'Drag to move · zoom out to see it all · click a node to buy it or use it'); // (a touch screen: touchtext.js)
    this.legend = h('div.rv-tree-legend',
      ...Object.values(BRANCHES).map((b) => h('span', { style: { '--c': b.color } }, h('i'), `${b.icon} ${b.name}`)),
      ...Object.values(SEASON_BRANCHES).map((b) => h('span', { style: { '--c': b.color }, 'data-season': b.season, hidden: seasonId() !== b.season }, h('i'), `${b.icon} ${b.name}`)),
      h('span.own', h('i'), 'Yours'), h('span.buy', h('i'), 'Next'), h('span.lock', h('i'), 'Locked'));
    root.append(this.canvas, this.topEl, this.noteEl, this.cardEl, this.tools, this.legend, this.hint);
    this.root = root;
    (document.fullscreenElement || document.body).append(root);
    root.addEventListener('scroll', () => { root.scrollTop = 0; root.scrollLeft = 0; }); // (nothing in it scrolls it: a button brought into view mustn't)
    this.renderTop();
    this.renderNote();
    // pointer: drag, pinch, hover, click
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e, true));
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.mouse.in = false; this.setHover(null); } });
    c.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    // keys: Esc closes; nothing gets through to the game under it while it's open
    this.onKey = (e) => {
      if (!this.root.isConnected || document.querySelector('.rv-gs')) return; // (the Gunsmith open over it: its keys)
      e.stopPropagation();
      if (e.type !== 'keydown') return;
      if (e.key === 'Escape') { e.preventDefault(); this.close(); } else if (e.key === '+' || e.key === '=') zoom(1.25);
      else if (e.key === '-' || e.key === '_') zoom(0.8);
      else if (e.key === '0') this.fit();
    };
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    setTimeout(() => c.focus({ preventScroll: true }), 0);
  }

  renderTop() {
    const w = this.wallet();
    const own = NODES.filter((n) => this.visible(n) && !isFree(n.id) && this.owns(n.id)).length;
    const all = NODES.filter((n) => this.visible(n) && !isFree(n.id)).length;
    this.topEl.replaceChildren(
      h('div.rv-tree-title', h('b', 'UPGRADE DEVELOPMENT'), h('span', `Run from Verity · ${own} of ${all} unlocked`)),
      h('div.rv-tree-using', h('span.rv-tree-using-k', 'You bring'),
        ...['gun', 'sec', 'gear', 'type'].map((kind) => {
          const id = this.using(kind); const n = anyNode(id);
          const label = id === DEFAULT_GEAR ? `${SLOTS.gear.icon} No ability` : id === NO_SEC ? `${SLOTS.sec.icon} No secondary` : n ? `${n.icon} ${n.name}` : id;
          return h('button.rv-tree-chip', { title: kind === 'type' ? 'Which Verity you are when you play him: click to see it' : `Your ${kind === 'gun' ? 'gun' : kind === 'sec' ? 'secondary' : 'ability'}: click to see it`, onclick: () => this.focus(n ? id : kind === 'sec' ? 'secondaries' : 'abilities') }, label);
        })),
      h('div.rv-tree-right',
        devSwitch(),
        h('span.rv-tree-money', `💵 ${money(w.money)}`, w.staff ? ' · 🛡️ staff: every node' : w.pass ? ' · 🎁 everything till midnight' : ''),
        h('button.rv-tree-btn.close', { title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => this.close() }, '✕')));
  }

  /** The notes from the moves (money paid back, what they got on the way, what was taken back), till they've read them. */
  renderNote() {
    const w = this.wallet();
    const prices = w.notes && w.notes[`${GID}:prices`];
    if (prices) {
      // (prompt 16: every price ten times what it was; what was bought at the old tree prices paid back and taken off them)
      const took = (prices.took || []).filter((id) => anyNode(id));
      this.noteEl.classList.remove('hidden');
      this.noteEl.replaceChildren(
        h('b', '🧬 New prices'),
        h('p', 'Every price in Upgrade Development is ten times what it was: it was meant to start at $250, not $25, and there are lots more upgrades now.',
          prices.back ? ` So everything you bought here at the old prices has been taken back and paid back in full: ${money(prices.back)}.` : ' So what you got here at the old prices has been taken back.',
          took.length ? ` (${took.map((id) => `${anyNode(id).icon} ${anyNode(id).name}`).join(', ')}.)` : '',
          prices.known ? ' Everything you had before the tree is still yours.' : ''),
        h('button.btn.btn-sm.btn-go', { onclick: async () => { this.noteEl.classList.add('hidden'); await net.request('wallet:seen', { key: `${GID}:prices` }); } }, 'Got it'));
      return;
    }
    const note = w.notes && w.notes[`${GID}:tree`];
    if (!note) { this.noteEl.classList.add('hidden'); return; }
    const got = (note.given || []).filter((id) => anyNode(id));
    this.noteEl.classList.remove('hidden');
    this.noteEl.replaceChildren(
      h('b', '🧬 Welcome to Upgrade Development'),
      h('p', 'Everything you had is still yours, and it\'s all on the tree now.',
        got.length ? ` So is what leads to it: ${got.map((id) => `${anyNode(id).icon} ${anyNode(id).name}`).join(', ')}, free.` : '',
        note.back ? ` You got ${money(note.back)} back for what you had at the old prices.` : ''),
      h('button.btn.btn-sm.btn-go', { onclick: async () => { this.noteEl.classList.add('hidden'); await net.request('wallet:seen', { key: `${GID}:tree` }); } }, 'Got it'));
  }

  // ------------------------------------------------------------ the layout (once)
  /**
   * Where every node goes: the middle at 0, each step out a ring further; each node gets a slice of its parent's angle
   * in proportion to how many tips are under it (so the busy branches get room), a little jitter so it looks grown.
   */
  layout() {
    this.seasonView = seasonId();
    const vis = nodesFor(this.seasonView).filter((n) => this.visible(n));
    this.staffView = Boolean(this.wallet().staff);
    if (this.legend) for (const el of this.legend.querySelectorAll('[data-season]')) el.hidden = el.dataset.season !== this.seasonView;
    const kids = new Map(vis.map((n) => [n.id, []]));
    for (const n of vis) if (n.parents.length && kids.has(n.parents[0])) kids.get(n.parents[0]).push(n.id);
    const tips = new Map();
    const count = (id) => { const k = kids.get(id); const v = k.length ? k.reduce((a, c) => a + count(c), 0) : 1; tips.set(id, v); return v; };
    count('core');
    const pos = new Map();
    pos.set('core', { x: 0, y: 0, a: 0, r: 0, d: 0 });
    // (siblings step in and out by turns, so neighbours on a crowded ring stand further apart)
    const place = (id, a0, a1, d, k = 0) => {
      const j = hash(id);
      const a = (a0 + a1) / 2 + (a1 - a0) * (j - 0.5) * 0.14;
      const r = RING(d) + (d > 1 ? (k % 2 ? 70 : -18) + (j - 0.5) * 10 : 0);
      pos.set(id, { x: Math.cos(a) * r, y: Math.sin(a) * r, a, r, d });
      let t = a0; const total = tips.get(id);
      kids.get(id).forEach((c, i) => { const w = ((a1 - a0) * tips.get(c)) / total; place(c, t, t + w, d + 1, i); t += w; });
    };
    const hubs = kids.get('core'); const all = hubs.reduce((a, c) => a + tips.get(c), 0);
    let t = -Math.PI / 2 - (Math.PI * tips.get(hubs[0])) / all; // (guns at the top)
    this.sectors = [];
    for (const c of hubs) {
      const w = (TAU * tips.get(c)) / all;
      place(c, t + 0.05, t + w - 0.05, 1);
      this.sectors.push({ a0: t + 0.02, a1: t + w - 0.02, color: BR[c].color });
      t += w;
    }
    this.nodes = vis.map((n) => {
      const p = pos.get(n.id); const kind = kindOf(n);
      const b = BR[n.branch] || { color: '#f2e2b0', glow: '#fff4cf' };
      return { n, id: n.id, kind, x: p.x, y: p.y, a: p.a, r: p.r, d: p.d, size: SIZE[kind], color: b.color, glowC: b.glow, sx: 0, sy: 0, ss: 1, j: hash(n.id) };
    });
    this.byId = new Map(this.nodes.map((o) => [o.id, o]));
    this.links = [];
    for (const o of this.nodes) for (const p of o.n.parents) if (this.byId.has(p)) this.links.push({ from: this.byId.get(p), to: o, first: p === o.n.parents[0] });
    this.maxR = Math.max(...this.nodes.map((o) => o.r)) + 60;
  }

  layoutIfStaffChanged() {
    if (Boolean(this.wallet().staff) !== this.staffView || seasonId() !== this.seasonView || this.nodes.some((o) => !this.visible(o.n)) || NODES.some((n) => this.visible(n) && !this.byId.has(n.id))) { this.layout(); this.sprites(); }
  }

  sprites() {
    this.glows = {}; this.icons = new Map();
    for (const b of Object.values(BR)) { this.glows[b.color] = glowSprite(b.color); this.glows[b.glow] = glowSprite(b.glow, 64); }
    this.glows['#f2e2b0'] = glowSprite('#f2e2b0'); this.glows['#fff4cf'] = glowSprite('#fff4cf', 64);
    this.glows.white = glowSprite('#ffffff', 64);
    for (const o of this.nodes) this.icons.set(o.id, { on: iconSprite(o.n.icon, false), off: iconSprite(o.n.icon, true) });
    this.dust = Array.from({ length: 90 }, (_, i) => ({ x: hash(`dx${i}`), y: hash(`dy${i}`), z: 0.3 + hash(`dz${i}`) * 0.7, s: 0.6 + hash(`ds${i}`) * 1.6, p: hash(`dp${i}`) * TAU }));
  }

  resize() {
    // (its own box, not getBoundingClientRect: that counts the opening animation's scale)
    this.W = Math.max(1, this.root.clientWidth); this.H = Math.max(1, this.root.clientHeight);
    // (a big screen: at most about two million pixels; fewer still if frames come slowly: frame)
    const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, this.dprCap, Math.sqrt(2_000_000 / (this.W * this.H))));
    this.dpr = dpr;
    this.canvas.width = Math.round(this.W * dpr); this.canvas.height = Math.round(this.H * dpr);
    this.canvas.style.width = `${this.W}px`; this.canvas.style.height = `${this.H}px`;
    this.narrow = this.W < 720;
    this.bg = null; // (the background is drawn again at the new size)
  }

  /**
   * Where it opens (and ⌂, and 0): the middle, close enough that the nodes have room round them: the three branches and
   * the first steps out of each (not the whole tree: zoom out or drag for the rest). (now: no easing)
   */
  fit(now = false) {
    const z = Math.max(ZMIN, Math.min(0.8, Math.max(this.narrow ? 0.42 : 0.5, (Math.min(this.W, this.H * (this.narrow ? 0.8 : 1)) / 2 - 30) / (RING(2) + 120))));
    this.tgt = { x: 0, y: this.narrow ? 60 : 0, z };
    if (now) this.cam = { ...this.tgt };
  }

  /** Look at a node, and pick it. */
  focus(id, now = false) {
    const o = this.byId.get(id);
    if (!o) return;
    this.select(id);
    const z = Math.max(this.tgt.z, 0.95);
    // (it goes left of the middle, clear of the card on the right; on a narrow screen above the card at the bottom)
    const off = this.rotated(this.narrow ? 0 : 150 / z, this.narrow ? 120 / z : 0, -this.rot);
    this.tgt = { x: o.x + off.x, y: o.y + off.y, z };
    if (now) this.cam = { ...this.tgt };
    this.touched();
  }

  touched() { this.lastInput = performance.now(); }

  // ------------------------------------------------------------ input
  local(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  down(e) {
    this.touched();
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* (fine without) */ }
    if (this.pointers.size === 1) this.drag = { x: p.x, y: p.y, cx: this.tgt.x, cy: this.tgt.y, t: performance.now(), moved: 0, type: e.pointerType };
    else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.tgt.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: this.tgt.x, cy: this.tgt.y };
      this.drag = null;
    }
    if (e.pointerType !== 'mouse') { this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.in = true; }
  }

  move(e) {
    const p = this.local(e);
    if (e.pointerType === 'mouse' || this.pointers.has(e.pointerId)) { this.mouse.x = p.x; this.mouse.y = p.y; this.mouse.in = true; this.touched(); }
    if (!this.pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') this.setHover(this.hit(p.x, p.y)); return; }
    this.pointers.set(e.pointerId, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const z = Math.max(ZMIN, Math.min(ZMAX, (this.pinch.z * d) / this.pinch.d));
      // (the point under the fingers' middle stays put)
      const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const w0 = this.unproject(this.pinch.mx, this.pinch.my, { x: this.pinch.cx, y: this.pinch.cy, z: this.pinch.z });
      const off = this.rotated((mx - this.W / 2) / z, (my - this.H / 2) / z, -this.rot);
      this.tgt = { x: w0.x - off.x, y: w0.y - off.y, z };
      this.cam.z = z; this.cam.x = this.tgt.x; this.cam.y = this.tgt.y;
      return;
    }
    if (this.drag) {
      const dx = p.x - this.drag.x; const dy = p.y - this.drag.y;
      this.drag.moved = Math.max(this.drag.moved, Math.hypot(dx, dy));
      if (this.drag.moved > 5) {
        const w = this.rotated(dx / this.tgt.z, dy / this.tgt.z, -this.rot);
        this.tgt.x = this.drag.cx - w.x; this.tgt.y = this.drag.cy - w.y;
        this.cam.x += (this.tgt.x - this.cam.x) * 0.6; this.cam.y += (this.tgt.y - this.cam.y) * 0.6; // (dragging follows the finger closely)
        this.canvas.classList.add('dragging');
      }
    }
  }

  up(e, cancel = false) {
    const p = this.local(e);
    const d = this.drag;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    this.canvas.classList.remove('dragging');
    if (d && !cancel && d.moved <= 6 && performance.now() - d.t < 600) {
      const o = this.hit(p.x, p.y);
      this.select(o ? o.id : null);
    }
    this.drag = null;
    if (e.pointerType !== 'mouse' && !this.pointers.size) this.mouse.in = false;
  }

  wheel(e) {
    e.preventDefault();
    this.touched();
    const p = this.local(e);
    const k = Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 16 : 1))) * 0.0016);
    const z0 = this.tgt.z; const z = Math.max(ZMIN, Math.min(ZMAX, z0 * k));
    // zoom toward the cursor: the point under it stays under it
    const w0 = this.unproject(p.x, p.y, this.tgt);
    const off = this.rotated((p.x - this.W / 2) / z, (p.y - this.H / 2) / z, -this.rot);
    this.tgt = { x: w0.x - off.x, y: w0.y - off.y, z };
  }

  rotated(x, y, a) { const c = Math.cos(a); const s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; }
  /** The world point at screen (x, y) for a camera (no lens). */
  unproject(x, y, cam) { const w = this.rotated((x - this.W / 2) / cam.z, (y - this.H / 2) / cam.z, -this.rot); return { x: cam.x + w.x, y: cam.y + w.y }; }

  /** The node under screen (x, y), or null. */
  hit(x, y) {
    let best = null; let bd = Infinity;
    for (const o of this.nodes) {
      const r = o.size * this.cam.z * o.ss + 5;
      const d = Math.hypot(o.sx - x, o.sy - y);
      if (d < r && d < bd) { best = o; bd = d; }
    }
    return best;
  }

  setHover(o) {
    const id = o ? o.id : null;
    if (id === this.hover) return;
    this.hover = id;
    this.canvas.style.cursor = o ? 'pointer' : '';
    if (!this.sel) this.renderCard();
  }

  select(id) {
    this.sel = id;
    this.renderCard();
  }

  // ------------------------------------------------------------ the card
  renderCard() {
    const id = this.sel || this.hover;
    const n = id && anyNode(id);
    const o = id && this.byId.get(id);
    if (!n || !o) { this.cardEl.classList.add('hidden'); return; }
    const st = this.stateOf(id);
    const w = this.wallet();
    const b = BR[n.branch];
    const kind = n.item ? { gun: 'Gun', sec: 'Secondary', nade: 'Secondary (grenades)', type: 'Verity type', gear: 'Ability', hat: 'Cosmetic' }[n.item.kind] : kindOf(n) === 'hub' || id === 'core' ? 'Branch' : n.rare ? '★ Rare upgrade' : 'Upgrade';
    const kids = [
      h('div.rv-tree-kicker', b ? `${b.icon} ${b.name} · ${kind}` : 'The middle'),
      h('div.rv-tree-name', h('span.rv-tree-icon', st === 'locked' ? '🔒' : n.icon), h('b', n.name)),
    ];
    const offGun = offGunOf(id);
    if (offGun && gunBlocked(w, offGun)) {
      // (a gun that's off right now, or an upgrade for it: nothing to buy or use till it's back)
      kids.push(h('p.rv-tree-desc', n.desc), h('p.rv-tree-locked', gunOutOfSeason(offGun) ? `❄️ The ${GUNS[offGun].name} is winter only: it's still yours, and it's back with the season.` : `⛔ The ${GUNS[offGun].name} is unavailable right now: it's being reworked.`));
    } else if (n.link && st !== 'locked') {
      // (where gun parts used to be: they're bought and fitted in the Gunsmith now)
      kids[0].textContent = `${b.icon} ${b.name} · Gunsmith`;
      kids.push(h('p.rv-tree-desc', n.desc), h('div.rv-tree-act', h('button.btn.btn-go', { onclick: () => openGunsmith({ gun: n.link.gun }) }, '🔧 Open the Gunsmith')));
    } else if (n.advent && st !== 'own') {
      // (the advent calendar's: never for sale; behind its door)
      kids[0].textContent = `${b.icon} ${b.name} · Advent calendar`;
      kids.push(h('p.rv-tree-desc', n.desc), h('p.rv-tree-locked', `🎄 Not for sale: it's behind door ${n.advent} of the advent calendar (Christmas Day). Open the door and it's yours.`));
    } else if (st === 'locked') {
      // (locked: its name, and nothing else; which one opens it is on the tree, joined by a line)
      const need = n.parents.filter((p) => !this.owns(p)).map((p) => anyNode(p).name);
      kids.push(h('p.rv-tree-locked', `Locked. Unlock ${need.join(' and ')} first.`));
    } else {
      kids.push(h('p.rv-tree-desc', n.desc));
      const lines = nodeLines(id, this.fx(), st === 'own');
      if (lines.length) kids.push(h('ul.rv-tree-lines', lines.map((l) => h('li', h('span', l.name), h('b', `${this.fmt(l.stat, l.before)} → ${this.fmt(l.stat, l.after)}`)))));
      const extra = this.itemLines(n);
      if (extra.length) kids.push(h('ul.rv-tree-lines.item', extra.map((t) => h('li', t))));
      if (st === 'own' && n.item) {
        // (yours: use it, or it's what you're using; an ability you're using can be taken off: none)
        const S = SLOTS[n.item.kind]; const r = this.opts.round;
        const later = Boolean(r && r.later && r.later(n.item.kind));
        const on = this.inUse(id);
        kids.push(h('div.rv-tree-act',
          on ? h('span.rv-tree-have.using', later ? '✓ Next round' : S.on)
            : h('button.btn.btn-go.rv-tree-use', { disabled: this.busy, onclick: () => this.use(n.item.kind, id) }, later ? S.next : S.use),
          on && n.item.kind === 'gear' && h('button.btn.btn-sm', { disabled: this.busy, onclick: () => this.use('gear', DEFAULT_GEAR) }, 'Go without'),
          on && (n.item.kind === 'sec' || n.item.kind === 'nade') && h('button.btn.btn-sm', { disabled: this.busy, onclick: () => this.use('sec', NO_SEC) }, 'Go without'),
          on && n.item.kind === 'hat' && h('button.btn.btn-sm', { disabled: this.busy, onclick: () => this.use('hat', NO_HAT) }, 'Take it off'),
          n.item.kind === 'gun' && GUNS[id].mode !== 'orbital' && h('button.btn.btn-sm.rv-tree-gs', { title: 'Its parts: optics, lasers, magazines, muzzles, grips, stocks, finishes', onclick: () => openGunsmith({ gun: id }) }, '🔧 Gunsmith'),
          h('span.rv-tree-sub', n.item.kind === 'hat' ? 'Looks only: everyone sees it on you.' : later ? (n.item.kind === 'type' ? 'You can only change while you count: this is for next round.' : 'You can only swap while you hide at the start: this is for next round.')
            : isFree(id) ? 'Everyone has this.' : w.staff && !this.ownedList().includes(id) ? 'Yours (staff).' : w.pass && !this.ownedList().includes(id) ? 'Yours until midnight (a Developer\'s gift).' : 'Unlocked: yours to keep.')));
      } else if (st === 'own') {
        kids.push(h('div.rv-tree-act', h('span.rv-tree-have', isFree(id) ? '✓ Everyone has this' : w.staff && !this.ownedList().includes(id) ? '✓ Yours (staff)' : w.pass && !this.ownedList().includes(id) ? '🎁 Yours till midnight' : '✓ Unlocked')));
      } else {
        const short = Math.max(0, n.price - (w.money || 0));
        kids.push(h('div.rv-tree-act',
          h(`button.btn.rv-tree-buy${short ? '' : '.btn-go'}`, { disabled: Boolean(short) || this.busy, onclick: () => this.buy(id) }, short ? `${money(n.price)} · ${money(short)} more` : `Buy · ${money(n.price)}`),
          n.item && n.item.kind === 'gun' && h('button.btn.btn-sm.rv-tree-gs', { title: 'Look at it up close, and try parts on', onclick: () => openGunsmith({ gun: id }) }, '🔧 Look in the Gunsmith'),
          h('span.rv-tree-sub', n.item && n.item.kind === 'hat' ? 'Yours to keep, even when winter ends; wear it from here.' : n.item ? 'Yours to keep; then use it from here.' : 'Always on once it\'s yours (from your next round).')));
      }
    }
    if (this.sel) kids.unshift(h('button.rv-tree-x', { title: 'Close', 'aria-label': 'Close this card', onclick: () => this.select(null) }, '×'));
    this.cardEl.replaceChildren(...kids);
    this.cardEl.className = `rv-tree-card ${st}${this.sel ? ' pinned' : ''}`;
    this.cardEl.style.setProperty('--c', b ? b.color : '#e3c55a');
  }

  fmt(stat, v) { return statText(stat, v); }

  /** What an item is like, in a line or two (a gun's traits, a type's perk, an ability's perk and cost). */
  itemLines(n) {
    if (!n.item) return [];
    if (n.item.kind === 'gun') { const t = traits(GUNS[n.id]); return [t[0], `${t[1]} · ${t[2]} · ${t[3]}`]; }
    if (n.item.kind === 'nade') { const N = NADES[n.id]; return [N.blurb, `💣 ${N.n} a round · goes off ${(N.fuse / 1000).toFixed(1)} s after the throw · ${N.radius} m${N.dmg ? ` · up to ${N.dmg} damage` : ''}`]; }
    if (n.item.kind === 'sec') { const t = traits(GUNS[n.id]); return [t[0], `${t[1]} · ${t[2]} · ${t[3]}`, `🔁 A sidearm: ${GUNS[n.id].mag} a magazine and ${GUNS[n.id].spares} spare a round, no refills.`]; }
    if (n.item.kind === 'hat') return ['🎨 Cosmetic: it changes nothing in the game.'];
    const src = n.item.kind === 'type' ? VTYPES[n.id] : GEAR[n.id];
    if (n.advent) { const can = this.owns('snowcannon'); return [src.perk, can ? `🌨️ Snow Cannon: ${src.cannon.n} a round, held down to fire.` : `❄️ ${src.n} every round (🌨️ ${src.cannon.n} with the Snow Cannon).`, `⚖️ ${src.cost}`]; }
    return [src.perk, n.item.kind === 'gear' && src.cost && `⚖️ ${src.cost}`].filter(Boolean);
  }

  // ------------------------------------------------------------ buying
  async buy(id) {
    if (this.busy) return;
    this.busy = true;
    this.renderCard();
    try {
      const r = await net.request('wallet:buy', { gameId: GID, item: id });
      if (!r.ok) { this.say(r.error || "Couldn't buy that.", 'error'); return; }
      if (r.wallet) store.set({ wallet: r.wallet });
      const n = anyNode(id);
      this.say(`${n.icon} ${n.name} unlocked!`, 'success');
      this.burst(id);
    } finally {
      this.busy = false;
      this.renderCard(); this.renderTop();
    }
  }

  say(text, type) {
    toast(text, type);
    // (a toast can't be seen over a fullscreen game: one in the card too)
    if (document.fullscreenElement) { const el = h(`div.rv-tree-toast.${type}`, text); this.root.append(el); setTimeout(() => el.remove(), 2600); }
  }

  /** A little burst where it was bought: sparks, a ring, the node pops, and light runs down the path to it. */
  burst(id) {
    const o = this.byId.get(id);
    if (!o) return;
    for (let i = 0; i < 56; i++) {
      const a = Math.random() * TAU; const sp = 120 + Math.random() * 380;
      this.particles.push({ x: o.x, y: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6 + Math.random() * 0.8, age: 0, c: i % 4 === 0 ? 'white' : i % 2 ? o.color : o.glowC, s: 2.5 + Math.random() * 3.5 });
    }
    this.rings.push({ o, age: 0 }, { o, age: -0.12 });
    this.pops.set(id, 0);
    for (const l of this.links) if (l.to === o) this.flows.set(l, 0);
  }

  // ------------------------------------------------------------ every frame
  frame(now) {
    if (!this.root.isConnected) { this.close(); return; }
    if (this.opts.round && !(now < this.usingAt)) {
      this.usingAt = now + 500;
      const u = `${this.using('gun')}|${this.using('gear')}|${this.using('type')}`;
      if (u !== this.usingWas) { if (this.usingWas != null) { this.renderTop(); this.renderCard(); } this.usingWas = u; }
    }
    // too slow (a school laptop, a huge screen)? Draw fewer pixels: a step down every 1.5 s while frames average over
    // 25 ms (under 40 a second), never below three-quarters of a pixel each (gaps over 250 ms are a hidden tab: ignored)
    const gap = now - this.last;
    if (gap > 0 && gap < 250) { this.gapSum += gap; this.gapN++; }
    if (now > this.qAt) {
      if (this.gapN > 20 && this.gapSum / this.gapN > 25 && this.dpr > 0.76) { this.dprCap = Math.max(0.75, this.dpr * 0.8); this.resize(); }
      this.gapSum = 0; this.gapN = 0; this.qAt = now + 1500;
    }
    const dt = Math.min(0.05, Math.max(0, gap / 1000));
    this.last = now; this.t += dt;
    this.update(dt, now);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  }

  update(dt, now) {
    const k = 1 - Math.exp(-dt * 7);
    this.cam.x += (this.tgt.x - this.cam.x) * k;
    this.cam.y += (this.tgt.y - this.cam.y) * k;
    this.cam.z = Math.exp(Math.log(this.cam.z) + (Math.log(this.tgt.z) - Math.log(this.cam.z)) * k);
    // left alone a few seconds, it drifts round slowly (and breathes)
    const idle = now - this.lastInput > 4000 && !this.drag && !this.pinch;
    this.drift += ((idle ? 1 : 0) - this.drift) * (1 - Math.exp(-dt * (idle ? 0.5 : 5)));
    this.rot += dt * 0.022 * this.drift;
    // the lens follows the cursor (not while dragging, nor on a touch screen once the finger's off)
    const lensOn = this.mouse.in && !this.drag && !this.pinch;
    this.lens += ((lensOn ? 1 : 0) - this.lens) * (1 - Math.exp(-dt * (lensOn ? 5 : 3)));
    this.lean += ((this.mouse.in && !this.pinch ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * 3));
    const kc = 1 - Math.exp(-dt * 12);
    this.cur.x += (this.mouse.x - this.cur.x) * kc; this.cur.y += (this.mouse.y - this.cur.y) * kc;
    // bursts
    for (const p of this.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2.2; p.vy *= 1 - dt * 2.2; }
    if (this.particles.length) this.particles = this.particles.filter((p) => p.age < p.life);
    for (const r of this.rings) r.age += dt;
    if (this.rings.length) this.rings = this.rings.filter((r) => r.age < 0.9);
    for (const [id, a] of this.pops) if (a + dt > 0.6) this.pops.delete(id); else this.pops.set(id, a + dt);
    for (const [l, a] of this.flows) if (a + dt > 0.8) this.flows.delete(l); else this.flows.set(l, a + dt);
    // where each node is on screen this frame (the lens and all), for drawing and for the mouse
    this.project();
    if (this.mouse.in && !this.drag && this.pointers.size === 0) this.setHover(this.hit(this.mouse.x, this.mouse.y));
  }

  /** Every node's place on screen: the camera, the drift, the lean toward the cursor, and the lens round it. */
  project() {
    const { W, H } = this; const c = Math.cos(this.rot); const s = Math.sin(this.rot);
    const z = this.cam.z * (1 + Math.sin(this.t * 0.4) * 0.008 * this.drift);
    const cx = this.cur.x; const cy = this.cur.y;
    const lean = 1 + 0.045 * this.lean; const L = this.lens; const R2 = LENS.r * LENS.r;
    // (a little parallax: the tree slides a touch away from the cursor, the background further)
    this.parX = (cx - W / 2) * -0.025 * this.lean; this.parY = (cy - H / 2) * -0.025 * this.lean;
    const map = (wx, wy, out) => {
      const dx = wx - this.cam.x; const dy = wy - this.cam.y;
      let x = (dx * c - dy * s) * z + W / 2 + this.parX; let y = (dx * s + dy * c) * z + H / 2 + this.parY;
      x = cx + (x - cx) * lean; y = cy + (y - cy) * lean;
      const vx = x - cx; const vy = y - cy;
      const f = L * Math.exp(-(vx * vx + vy * vy) / R2);
      out.sx = cx + vx * (1 + LENS.push * f); out.sy = cy + vy * (1 + LENS.push * f); out.ss = lean * (1 + LENS.grow * f); out.f = f;
      return out;
    };
    this.map = map;
    for (const o of this.nodes) map(o.x, o.y, o);
  }

  draw() {
    const g = this.ctx; const { W, H, dpr } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    this.drawBackground(g);
    const z = this.cam.z;
    // the branches' faint wedges and the rings, out from the middle
    const c0 = this.map(0, 0, this.tmpA || (this.tmpA = {}));
    g.save();
    g.translate(c0.sx, c0.sy);
    const zr = z * (1 + 0.045 * this.lean);
    for (const sec of this.sectors) {
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, this.maxR * zr, sec.a0 + this.rot, sec.a1 + this.rot); g.closePath();
      g.fillStyle = rgba(sec.color, 0.035); g.fill();
    }
    g.lineWidth = 1;
    for (let d = 1; RING(d) < this.maxR; d++) {
      g.strokeStyle = `rgba(242, 226, 176, ${0.05 + (d % 2) * 0.025})`;
      g.setLineDash(d === 1 ? [] : [3, 9]); g.lineDashOffset = -this.t * 6 * (d % 2 ? 1 : -1);
      g.beginPath(); g.arc(0, 0, RING(d) * zr, 0, TAU); g.stroke();
    }
    g.setLineDash([]);
    g.restore();
    this.drawLinks(g, z);
    this.drawNodes(g, z);
    this.drawFx(g, z);
  }

  drawBackground(g) {
    const { W, H } = this;
    if (!this.bg || this.bg.width !== Math.round(W)) {
      const c = document.createElement('canvas'); c.width = Math.round(W); c.height = Math.round(H);
      const b = c.getContext('2d');
      const gr = b.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
      gr.addColorStop(0, '#1b160c'); gr.addColorStop(0.45, '#0e0b08'); gr.addColorStop(1, '#040305');
      b.fillStyle = gr; b.fillRect(0, 0, W, H);
      // (faint grid, like old graph paper)
      b.strokeStyle = 'rgba(227, 197, 90, 0.035)'; b.lineWidth = 1;
      for (let x = 0; x < W; x += 48) { b.beginPath(); b.moveTo(x + 0.5, 0); b.lineTo(x + 0.5, H); b.stroke(); }
      for (let y = 0; y < H; y += 48) { b.beginPath(); b.moveTo(0, y + 0.5); b.lineTo(W, y + 0.5); b.stroke(); }
      this.bg = c;
    }
    g.drawImage(this.bg, 0, 0, W, H);
    // dust drifting about (further back, slower, and the other way from the cursor)
    g.globalCompositeOperation = 'lighter';
    const px = this.parX || 0; const py = this.parY || 0;
    for (const d of this.dust) {
      const x = ((d.x * W + this.t * 6 * d.z + px * 3 * d.z) % W + W) % W;
      const y = ((d.y * H + Math.sin(this.t * 0.3 + d.p) * 12 + py * 3 * d.z) % H + H) % H;
      g.globalAlpha = 0.18 + 0.22 * d.z * (0.6 + 0.4 * Math.sin(this.t * 1.3 + d.p));
      g.fillStyle = '#f2e2b0';
      g.fillRect(x, y, d.s, d.s);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  /** A link's bend: out from the parent along its own angle, then round to the child (a radial tree's curve). */
  ctrl(l) {
    const a = l.from; const b = l.to;
    if (a.d === 0) return null;
    const r = (a.r + b.r) / 2;
    return this.map(Math.cos(a.a) * r, Math.sin(a.a) * r, l.c || (l.c = {}));
  }

  drawLinks(g, z) {
    const sel = this.sel || this.hover;
    const path = sel ? new Set([sel, ...ancestors(sel)]) : null;
    g.lineCap = 'round';
    // three passes: locked (dim), next (half lit), yours (glowing)
    for (const pass of ['locked', 'buy', 'own']) {
      for (const l of this.links) {
        const ownA = this.owns(l.from.id); const ownB = this.owns(l.to.id);
        const st = ownA && ownB ? 'own' : ownA ? 'buy' : 'locked';
        if (st !== pass) continue;
        const c = this.ctrl(l);
        const on = path && path.has(l.to.id) && path.has(l.from.id);
        const draw = () => { g.beginPath(); g.moveTo(l.from.sx, l.from.sy); if (c) g.quadraticCurveTo(c.sx, c.sy, l.to.sx, l.to.sy); else g.lineTo(l.to.sx, l.to.sy); g.stroke(); };
        if (st === 'locked') {
          g.strokeStyle = on ? 'rgba(242, 226, 176, 0.45)' : 'rgba(170, 160, 140, 0.16)'; g.lineWidth = Math.max(1, 1.6 * z); g.setLineDash(l.first ? [] : [4, 6]); draw(); g.setLineDash([]);
        } else if (st === 'buy') {
          g.strokeStyle = rgba(l.to.color, on ? 0.75 : 0.38); g.lineWidth = Math.max(1.2, 2.4 * z);
          g.setLineDash([6 * Math.max(0.6, z), 7 * Math.max(0.6, z)]); g.lineDashOffset = -this.t * 18; draw(); g.setLineDash([]);
        } else {
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = rgba(l.to.color, on ? 0.34 : 0.2); g.lineWidth = Math.max(3, 11 * z); draw();
          g.strokeStyle = rgba(l.to.glowC, on ? 1 : 0.85); g.lineWidth = Math.max(1.4, 3 * z); draw();
          g.globalCompositeOperation = 'source-over';
        }
      }
    }
    // light running out along what's yours (and a flash down a path just bought)
    g.globalCompositeOperation = 'lighter';
    for (const l of this.links) {
      const fl = this.flows.get(l);
      if (fl == null && !(this.owns(l.from.id) && this.owns(l.to.id))) continue;
      const u = fl != null ? Math.min(1, fl / 0.55) : (this.t * 0.32 + l.to.j) % 1;
      const c = this.ctrl(l);
      const v = 1 - u;
      const x = c ? v * v * l.from.sx + 2 * v * u * c.sx + u * u * l.to.sx : l.from.sx + (l.to.sx - l.from.sx) * u;
      const y = c ? v * v * l.from.sy + 2 * v * u * c.sy + u * u * l.to.sy : l.from.sy + (l.to.sy - l.from.sy) * u;
      const s = (fl != null ? 60 : 26) * Math.max(0.5, z) * (fl != null ? 1 : 0.6 + 0.4 * Math.sin(u * Math.PI));
      g.globalAlpha = fl != null ? 1 : 0.75;
      g.drawImage(this.glows[l.to.glowC], x - s / 2, y - s / 2, s, s);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  drawNodes(g, z) {
    const sel = this.sel; const hov = this.hover;
    const order = this.order || (this.order = []);
    order.length = 0;
    for (const o of this.nodes) { o.st = this.stateOf(o.id); order.push(o); }
    const rank = { locked: 0, buy: 1, own: 2 };
    order.sort((a, b) => (rank[a.st] - rank[b.st]) || (a.f - b.f) || ((a.id === sel || a.id === hov) - (b.id === sel || b.id === hov)));
    const w = this.wallet();
    for (const o of order) {
      const pop = this.pops.has(o.id) ? Math.sin((this.pops.get(o.id) / 0.6) * Math.PI) * 0.45 : 0;
      const r = o.size * z * o.ss * (1 + pop) * (o.id === hov && !sel ? 1.08 : 1);
      o.rs = 0;
      if (o.sx < -r * 3 || o.sy < -r * 3 || o.sx > this.W + r * 3 || o.sy > this.H + r * 3) continue;
      const st = o.st; const breathe = 0.5 + 0.5 * Math.sin(this.t * 2.4 + o.j * TAU);
      // the glow behind it
      if (st !== 'locked' || o.id === sel) {
        const gs = r * (st === 'own' ? 4.2 : 3.2) * (st === 'buy' ? 0.85 + breathe * 0.3 : 1);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = st === 'own' ? 0.55 : st === 'buy' ? 0.25 + breathe * 0.2 : 0.3;
        g.drawImage(this.glows[o.color], o.sx - gs / 2, o.sy - gs / 2, gs, gs);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
      // the disc
      g.beginPath(); g.arc(o.sx, o.sy, r, 0, TAU);
      g.fillStyle = st === 'own' ? (o.kind === 'hub' || o.kind === 'core' ? rgba(o.color, 0.55) : '#1e1810') : st === 'buy' ? '#14110c' : '#0c0b0d';
      g.fill();
      if (st === 'own' && o.kind !== 'hub' && o.kind !== 'core') { g.fillStyle = rgba(o.color, 0.22); g.fill(); }
      g.lineWidth = Math.max(1, (st === 'own' ? 3 : st === 'buy' ? 2.2 : 1.4) * Math.min(1.4, z * o.ss + 0.2));
      g.strokeStyle = st === 'own' ? o.glowC : st === 'buy' ? rgba(o.color, 0.6 + breathe * 0.4) : 'rgba(150, 140, 125, 0.45)';
      g.stroke();
      // items: a second ring; the middle: a turning one
      if (o.kind === 'link') { g.beginPath(); g.setLineDash([r * 0.3, r * 0.22]); g.lineDashOffset = -this.t * 4; g.arc(o.sx, o.sy, r + Math.max(2, r * 0.18), 0, TAU); g.lineWidth = Math.max(1, 1.2 * z * o.ss); g.strokeStyle = st === 'locked' ? 'rgba(150, 140, 125, 0.3)' : 'rgba(243, 215, 122, 0.7)'; g.stroke(); g.setLineDash([]); }
      if (o.kind === 'item' || o.kind === 'core' || o.kind === 'rare') {
        g.beginPath();
        if (o.kind === 'core') { g.setLineDash([r * 0.32, r * 0.18]); g.lineDashOffset = -this.t * 14; }
        else if (o.kind === 'rare') { g.setLineDash([r * 0.12, r * 0.12]); g.lineDashOffset = this.t * 6; } // (a ★: a ring of sparks, turning)
        g.arc(o.sx, o.sy, r + Math.max(2.5, r * 0.16), 0, TAU);
        g.lineWidth = Math.max(1, 1.2 * z * o.ss); g.strokeStyle = st === 'locked' ? 'rgba(150, 140, 125, 0.3)' : rgba(o.glowC, st === 'own' ? 0.8 : 0.45);
        g.stroke(); g.setLineDash([]);
      }
      if (o.kind === 'item' && st === 'own' && this.inUse(o.id)) {
        // (what you're using: a gold ring, breathing)
        g.beginPath(); g.arc(o.sx, o.sy, r + Math.max(4, r * 0.26) + breathe * 2, 0, TAU);
        g.lineWidth = Math.max(2, 2.6 * Math.min(1.4, z * o.ss + 0.2)); g.strokeStyle = `rgba(255, 211, 77, ${0.7 + breathe * 0.3})`; g.stroke();
      }
      if (o.id === sel) { g.beginPath(); g.arc(o.sx, o.sy, r + Math.max(5, r * 0.32), 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(255, 255, 255, 0.9)'; g.stroke(); }
      // the icon
      const ic = this.icons.get(o.id);
      if (ic && r > 3) {
        const s = r * 1.42;
        g.globalAlpha = st === 'locked' ? 0.55 : 1;
        g.drawImage(st === 'locked' ? ic.off : ic.on, o.sx - s / 2, o.sy - s / 2, s, s);
        g.globalAlpha = 1;
      }
      // ✓ on what's yours (not the free ones)
      if (st === 'own' && !isFree(o.id) && r > 7) {
        const bx = o.sx + r * 0.72; const by = o.sy - r * 0.72; const br = Math.max(4, r * 0.3);
        g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fillStyle = '#5dff8a'; g.fill();
        g.strokeStyle = '#0b1a0f'; g.lineWidth = Math.max(1.2, br * 0.28);
        g.beginPath(); g.moveTo(bx - br * 0.45, by + br * 0.02); g.lineTo(bx - br * 0.1, by + br * 0.38); g.lineTo(bx + br * 0.5, by - br * 0.35); g.stroke();
      }
      o.rs = r; // (its size on screen, for the labels after)
    }
    // the names, over everything (close enough, right by the cursor, or picked), and the price of what's next
    for (const o of order) {
      const r = o.rs; const st = o.st;
      if (!(r > 4) || o.sx < -200 || o.sy < -60 || o.sx > this.W + 200 || o.sy > this.H + 60) continue;
      const hub = o.kind === 'hub'; const core = o.kind === 'core';
      const showName = o.id === sel || o.id === hov || (hub ? true : core ? z * o.ss >= 0.75 : r >= 19 || o.f > 0.72 || (st === 'own' && o.kind === 'item' && r >= 8 && this.inUse(o.id)));
      if (showName) {
        const big = hub || core;
        const fs = big ? Math.max(11, Math.min(17, 13 * z * o.ss + 4)) : Math.max(10, Math.min(15, 10 * z * o.ss + 3.5));
        g.font = `${big ? 700 : 600} ${fs.toFixed(1)}px ${FONT}`;
        g.textAlign = 'center'; g.textBaseline = 'top';
        const name = big ? o.n.name.toUpperCase() : o.n.name;
        const ty = o.sy + r + (o.kind === 'item' ? 7 : 5);
        g.fillStyle = o.id === sel || o.id === hov ? 'rgba(6, 5, 4, 0.9)' : 'rgba(6, 5, 4, 0.72)';
        const tw = this.textW(name, g.font, g);
        g.fillRect(o.sx - tw / 2 - 4, ty - 2, tw + 8, fs + 4);
        g.fillStyle = st === 'locked' ? 'rgba(205, 195, 175, 0.7)' : st === 'own' ? '#fff3d0' : '#f2e2b0';
        g.fillText(name, o.sx, ty);
        if (st === 'own' && o.kind === 'item' && this.inUse(o.id)) {
          const pf = Math.max(9, fs - 2);
          g.font = `700 ${pf.toFixed(1)}px ${MONO}`; g.fillStyle = '#ffd34d';
          g.fillText('IN USE', o.sx, ty + fs + 5);
        }
        if (st === 'buy') {
          const pf = Math.max(9.5, fs - 1.5);
          g.font = `700 ${pf.toFixed(1)}px ${MONO}`;
          g.fillStyle = (w.money || 0) >= o.n.price ? '#5dff8a' : rgba(o.color, 0.95);
          g.fillText(money(o.n.price), o.sx, ty + fs + 5);
        }
      } else if (st === 'buy' && r > 6) {
        g.font = `700 ${Math.max(9, 9 * z * o.ss + 3).toFixed(1)}px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'top';
        g.fillStyle = (w.money || 0) >= o.n.price ? 'rgba(93, 255, 138, 0.85)' : rgba(o.color, 0.8);
        g.fillText(money(o.n.price), o.sx, o.sy + r + 4);
      }
    }
  }

  /** How wide a label is (worked out once per label and size). */
  textW(text, font, g) {
    const key = `${font}|${text}`;
    const c = this.widths || (this.widths = new Map());
    let w = c.get(key);
    if (w == null) { w = g.measureText(text).width; if (c.size > 600) c.clear(); c.set(key, w); }
    return w;
  }

  drawFx(g, z) {
    if (!this.particles.length && !this.rings.length) return;
    g.globalCompositeOperation = 'lighter';
    const tmp = this.tmpB || (this.tmpB = {});
    for (const r of this.rings) {
      if (r.age < 0) continue;
      const u = r.age / 0.9;
      g.beginPath(); g.arc(r.o.sx, r.o.sy, (r.o.size * 1.2 + u * 120) * z * r.o.ss, 0, TAU);
      g.strokeStyle = rgba(r.o.glowC, (1 - u) * 0.9); g.lineWidth = Math.max(1, (1 - u) * 7 * z); g.stroke();
    }
    for (const p of this.particles) {
      const m = this.map(p.x, p.y, tmp);
      const a = 1 - p.age / p.life;
      const s = p.s * 5 * Math.max(0.55, z) * a + 3;
      g.globalAlpha = a;
      g.drawImage(this.glows[p.c] || this.glows.white, m.sx - s, m.sy - s, s * 2, s * 2);
      g.fillStyle = '#fff6dc'; g.fillRect(m.sx - 1.2, m.sy - 1.2, 2.4, 2.4); // (a hot spark in the middle)
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  close() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    if (this.offWallet) this.offWallet();
    if (this.offSeason) this.offSeason();
    this.root.remove();
    if (current === this) current = null;
    if (this.opts.onClose) this.opts.onClose();
  }
}
