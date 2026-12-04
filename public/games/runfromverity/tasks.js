// Run from Verity — a breaker's job, on a screen: with more than one person playing, E at a breaker brings one up
// instead of holding E (on your own, it's hold E, as it always was). Mixed into the game class (`this` is the game).
// Two jobs: connect four coloured wires, top to bottom, each to its own colour (and shape: for colour blindness), or
// pull a big switch down and hold it there (about five seconds: let go and it springs back up). While it's up the
// mouse is yours, you can't move or shoot, and you're out in the open. The server says whether it's had time to be done
// (server/games/runfromverity/index.js: finishTask), and stops it if he grabs you, a blast knocks you silly, or
// someone else gets the breaker on first.

import { GEAR } from './engine/gear.js';

const SVG = 'http://www.w3.org/2000/svg';
const WIRES = [
  { c: '#e5383b', s: 'circle' }, { c: '#3a86ff', s: 'square' }, { c: '#ffd60a', s: 'triangle' }, { c: '#2dc653', s: 'diamond' },
];
const LEVER_SECS = 5;
const MIN_MS = { wires: 1500, lever: 4800 }; // (the server's TASK_MIN: it won't take one sooner; ÷ the Toolkit's mul with one)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** × how fast your jobs go: the 🔧 Toolkit (engine/gear.js), or 1. */
const workMul = (game) => (game.mine && game.mine.gear && game.mine.gear.id === 'toolkit' ? game.gearDef().mul : 1); // (upgraded: engine/tree.js)
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/**
 * Pointer capture, kept safe for Safari: never asked for pointer lock while something has the pointer captured, and
 * never removed from the page while it still has it (WebKit has crashed the whole page on both: the switch is held
 * down for seconds, so it's the one that got there). capture(T, node, e): take it (it can throw: a pointer the browser
 * has already let go of); release(T): let it go, if we have it.
 */
function capture(T, node, e) {
  try { node.setPointerCapture(e.pointerId); T.capture = { node, id: e.pointerId }; } catch { T.capture = null; }
}
function release(T) {
  const C = T && T.capture;
  if (!C) return;
  T.capture = null;
  try { if (C.node.hasPointerCapture(C.id)) C.node.releasePointerCapture(C.id); } catch { /* (gone already) */ }
}
const el = (tag, attrs = {}) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

/** A colour's shape, centred on (x, y), r across. */
function shape(kind, x, y, r) {
  if (kind === 'circle') return el('circle', { cx: x, cy: y, r });
  if (kind === 'square') return el('rect', { x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7 });
  if (kind === 'triangle') return el('polygon', { points: `${x},${y - r} ${x + r},${y + r * 0.8} ${x - r},${y + r * 0.8}` });
  return el('polygon', { points: `${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}` });
}

export const TaskMixin = {
  /** E at a breaker, with more than one person playing: its job comes up. */
  openTask(id, kind) {
    if (this.taskOpen) return;
    const h = this.h;
    const n = this.map.breakers.findIndex((b) => b.id === id) + 1;
    const body = h('div.rv-task-body');
    const status = h('div.rv-task-status', kind === 'wires' ? 'Drag each wire down to its match' : `${this.touch ? 'Press and hold' : `Hold the mouse (or ${this.keyHint('other', 'job')})`} on the switch to pull it down`);
    const panel = h(`div.rv-task.${kind}`,
      h('div.rv-task-head', h('span.rv-task-tag', n > 0 ? `⚡ BREAKER ${n}` : '☢️ VAULT LOCK'), h('span.rv-task-title', kind === 'wires' ? 'Wire it up' : 'Throw the switch'),
        h('button.rv-task-x', { type: 'button', title: 'Leave it', onclick: () => this.closeTask(false, 'click') }, '✕')),
      body, status,
      h('div.rv-task-foot', this.touch ? "✕ to leave it · you're out in the open" : `Esc or ${this.keyHint('hider', 'use')} to leave it · you're out in the open`));
    this.wrap.append(panel);
    this.taskOpen = { id, kind, at: this.ctx.serverNow(), el: panel, body, status, done: false, p: 0, pulling: false, tick: 0 };
    this.ads = false; this.trigger = false;
    this.p.vel = [0, 0];
    this.ctx.send('breaker', { id, task: true });
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (kind === 'wires') this.buildWires(body); else this.buildLever(body);
  },

  /**
   * It's gone: done (the server's told it is), or left (how: 'esc', 'key', 'click', or why the server stopped it).
   * A click or a key gets you looking round again straight away; anything else, a click on the view does.
   */
  closeTask(done, how = null) {
    const T = this.taskOpen;
    if (!T) return;
    this.taskOpen = null;
    T.pulling = false;
    release(T); // (before it leaves the page: see capture)
    T.el.remove();
    if (!done && how !== 'server') this.ctx.send('breaker', { id: T.id, on: false }); // (leaving it: let go of it)
    if (this.touch || this.dying || this.status !== 'alive' || this.locked) return;
    if (how === 'key' || how === 'click' || how === 'done') this.begin();
    // (if the browser wouldn't hand the mouse straight back, a click on the view does)
    setTimeout(() => { if (!this.destroyed && !this.locked && !this.taskOpen && this.status === 'alive' && !this.dying) this.message('Click to carry on.', 2200); }, 350);
  },

  /** Keys while it's up: Esc or E (whatever "use" is) leave it; Space pulls the switch. */
  taskKey(e, down) {
    const T = this.taskOpen;
    if (!T) return;
    if (down && !e.repeat && (e.code === 'Escape' || this.actionOf('hider', e.code) === 'use')) { e.preventDefault(); this.closeTask(false, e.code === 'Escape' ? 'esc' : 'key'); return; }
    if (this.actionOf('other', e.code) === 'job') { e.preventDefault(); if (T.kind === 'lever' && !T.done) T.pulling = down; } // (Space, or whatever it's set to: keys.js)
  },

  /** Every frame: the switch moving, and the job going if you've walked off, been grabbed, or someone else got it on. */
  updateTask(dt) {
    const T = this.taskOpen;
    if (!T) return;
    const b = this.map.breakers.find((x) => x.id === T.id);
    const st = this.breakerState[T.id] || {};
    if (this.status !== 'alive' || this.dying || (st.done && !T.done) || (b && Math.hypot(b.x - this.p.pos[0], b.z - this.p.pos[2]) > 3.3)) {
      if (st.done && !T.done) this.message('Someone else got it on.', 1600, 'good');
      this.closeTask(false, 'server');
      return;
    }
    if (T.kind !== 'lever' || T.done) return;
    const was = T.p;
    T.p = clamp(T.p + (T.pulling ? (dt * workMul(this)) / LEVER_SECS : -dt * 0.9), 0, 1);
    T.handle.setAttribute('transform', `translate(0 ${T.p * 150})`);
    T.fill.setAttribute('height', String(T.p * 150));
    T.el.classList.toggle('pulling', T.pulling);
    T.sparks.style.opacity = T.pulling && Math.random() < 0.5 ? String(0.4 + Math.random() * 0.6) : '0';
    T.tick -= dt;
    if (T.pulling && T.tick <= 0 && this.audio) { T.tick = 0.22; this.audio.ratchet(T.p); }
    this.setText(T.status, T.pulling ? `Pulling… ${Math.round(T.p * 100)}%` : T.p > 0 ? 'It\'s springing back up: keep hold of it!' : `${this.touch ? 'Press and hold' : `Hold the mouse (or ${this.keyHint('other', 'job')})`} on the switch to pull it down`);
    if (T.p >= 1 && was < 1) this.completeTask();
  },

  /** Done on this side: tell the server (once it's had long enough to be), flash, and close. */
  completeTask() {
    const T = this.taskOpen;
    if (!T || T.done) return;
    T.done = true;
    T.el.classList.add('done');
    this.setText(T.status, '⚡ POWER ON');
    if (this.audio) this.audio.taskDone();
    const wait = Math.max(0, T.at + MIN_MS[T.kind] / workMul(this) - this.ctx.serverNow());
    setTimeout(() => { if (!this.destroyed) this.ctx.send('breaker', { id: T.id, done: true }); }, wait);
    // (straight back to looking round: a click or a key, so the browser lets us have the mouse back. The switch still
    // held down: not yet, it's when you let go of it, in its pointerup)
    if (!this.touch && !T.capture) this.begin();
    setTimeout(() => { if (this.taskOpen === T) this.closeTask(true, 'done'); }, Math.max(650, wait + 100));
  },

  // ----------------------------------------------------------------- wires
  buildWires(body) {
    const T = this.taskOpen;
    const svg = el('svg', { viewBox: '0 0 400 300', class: 'rv-wires' });
    const xs = [65, 155, 245, 335];
    const top = shuffle([0, 1, 2, 3]);
    let bottom = shuffle([0, 1, 2, 3]);
    while (bottom.every((w, i) => w === top[i])) bottom = shuffle([0, 1, 2, 3]);
    // the panel: two rows of terminals on a steel plate
    svg.append(el('rect', { x: 8, y: 8, width: 384, height: 284, rx: 10, class: 'rv-wires-plate' }));
    for (const [x, y] of [[22, 22], [378, 22], [22, 278], [378, 278]]) svg.append(el('circle', { cx: x, cy: y, r: 4, class: 'rv-wires-rivet' }));
    const lines = el('g'); svg.append(lines);
    const ends = []; const sockets = [];
    top.forEach((w, i) => {
      const g = el('g', { class: 'rv-wire-end', 'data-i': String(i) });
      g.append(el('rect', { x: xs[i] - 9, y: 20, width: 18, height: 34, rx: 4, fill: WIRES[w].c }));
      g.append(el('circle', { cx: xs[i], cy: 62, r: 15, fill: WIRES[w].c, class: 'rv-wire-knob' }));
      const s = shape(WIRES[w].s, xs[i], 62, 7); s.setAttribute('class', 'rv-wire-shape'); g.append(s);
      svg.append(g);
      ends.push({ w, x: xs[i], y: 62, g, done: false });
    });
    bottom.forEach((w, i) => {
      const g = el('g', { class: 'rv-wire-socket' });
      g.append(el('rect', { x: xs[i] - 9, y: 246, width: 18, height: 34, rx: 4, fill: WIRES[w].c, opacity: '0.75' }));
      g.append(el('circle', { cx: xs[i], cy: 238, r: 17, class: 'rv-wire-hole', stroke: WIRES[w].c }));
      const s = shape(WIRES[w].s, xs[i], 238, 7); s.setAttribute('class', 'rv-wire-shape'); s.setAttribute('fill', WIRES[w].c); g.append(s);
      svg.append(g);
      sockets.push({ w, x: xs[i], y: 238, g, done: false });
    });
    body.append(svg);
    const at = (e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };
    let drag = null;
    svg.addEventListener('pointerdown', (e) => {
      if (T.done) return;
      const p = at(e);
      const end = ends.find((x) => !x.done && Math.hypot(p.x - x.x, p.y - x.y) < 26);
      if (!end) return;
      e.preventDefault();
      capture(T, svg, e);
      const line = el('line', { x1: end.x, y1: end.y, x2: p.x, y2: p.y, stroke: WIRES[end.w].c, class: 'rv-wire-line' });
      lines.append(line);
      drag = { end, line };
      if (this.audio) this.audio.taskClick(false);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = at(e);
      drag.line.setAttribute('x2', String(p.x)); drag.line.setAttribute('y2', String(p.y));
    });
    const drop = (e) => {
      if (!drag) return;
      release(T);
      const p = at(e);
      const sock = sockets.find((x) => !x.done && Math.hypot(p.x - x.x, p.y - x.y) < 30);
      if (sock && sock.w === drag.end.w) {
        drag.line.setAttribute('x2', String(sock.x)); drag.line.setAttribute('y2', String(sock.y));
        drag.end.done = true; sock.done = true;
        drag.end.g.classList.add('done'); sock.g.classList.add('done');
        if (this.audio) this.audio.taskClick(true);
        const left = ends.filter((x) => !x.done).length;
        this.setText(T.status, left ? `${4 - left} of 4 connected` : 'All four connected');
        if (!left) this.completeTask();
      } else {
        drag.line.remove();
        if (sock && this.audio) this.audio.taskBuzz();
        if (sock) this.setText(T.status, "That's the wrong one: match the colour (and the shape).");
      }
      drag = null;
    };
    svg.addEventListener('pointerup', drop);
    svg.addEventListener('pointercancel', () => { release(T); if (drag) { drag.line.remove(); drag = null; } });
  },

  // ----------------------------------------------------------------- lever
  buildLever(body) {
    const T = this.taskOpen;
    const svg = el('svg', { viewBox: '0 0 400 300', class: 'rv-lever' });
    svg.append(el('rect', { x: 8, y: 8, width: 384, height: 284, rx: 10, class: 'rv-wires-plate' }));
    for (const [x, y] of [[22, 22], [378, 22], [22, 278], [378, 278]]) svg.append(el('circle', { cx: x, cy: y, r: 4, class: 'rv-wires-rivet' }));
    // the slot, OFF at the top and ON at the bottom, and a meter beside it
    svg.append(el('rect', { x: 182, y: 40, width: 36, height: 210, rx: 18, class: 'rv-lever-slot' }));
    const off = el('text', { x: 240, y: 62, class: 'rv-lever-label' }); off.textContent = 'OFF'; svg.append(off);
    const on = el('text', { x: 240, y: 242, class: 'rv-lever-label on' }); on.textContent = 'ON'; svg.append(on);
    svg.append(el('rect', { x: 120, y: 70, width: 14, height: 150, rx: 4, class: 'rv-lever-meter' }));
    const fill = el('rect', { x: 120, y: 70, width: 14, height: 0, rx: 4, class: 'rv-lever-fill' });
    svg.append(fill);
    // sparks where the blades meet the contacts
    const sparks = el('g', { class: 'rv-lever-sparks' });
    for (let k = 0; k < 6; k++) sparks.append(el('line', { x1: 200, y1: 235, x2: 200 + Math.cos(k) * 26, y2: 235 - Math.abs(Math.sin(k * 1.7)) * 24 }));
    sparks.style.opacity = '0';
    svg.append(sparks);
    // the handle: a bar across the slot, a big red grip
    const handle = el('g', { class: 'rv-lever-handle' });
    handle.append(el('rect', { x: 150, y: 60, width: 100, height: 22, rx: 6, class: 'rv-lever-bar' }));
    handle.append(el('rect', { x: 230, y: 54, width: 54, height: 34, rx: 10, class: 'rv-lever-grip' }));
    svg.append(handle);
    body.append(svg);
    Object.assign(T, { handle, fill, sparks });
    const down = (e) => { if (T.done || this.taskOpen !== T) return; e.preventDefault(); capture(T, svg, e); T.pulling = true; };
    // let go: (once it's done) the mouse back to looking round, from the pointerup itself (a real click, the capture
    // let go first); a cancel or a lost capture only lets go of the switch
    const up = (e) => {
      T.pulling = false;
      release(T);
      if (e.type === 'pointerup' && T.done && !this.touch && !this.destroyed && this.status === 'alive') this.begin();
    };
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('lostpointercapture', () => { T.pulling = false; T.capture = null; });
  },
};
