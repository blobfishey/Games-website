// Run from Verity — the Hacker Laptop's screen (an ability: engine/gear.js; mixed into the game class: `this` is the
// game). Built like the breakers' job screens (tasks.js): while it's up the mouse is yours, you can't move or shoot,
// and you're out in the open (walk off, get grabbed, swatted or flashbanged and it shuts: the server decides,
// server/games/runfromverity/gear.js).
//
// On it: the level as a diagram (its walls, the wires from the exit or the elevator to each breaker, pulses running
// along them, you), code scrolling past, and the break-in: four firewalls, each a bar with a cursor sweeping across
// it; stop it (Space, or a click) inside the green window. Miss and that wall resets for a moment. Then the payload
// uploads (the server won't take a hack sooner than GEAR.hacker.ms), and you choose: every light on, or a breaker
// on (click it on the diagram, or its button), or on floor 2 where the parts are, on floor 3 where the vault's
// switches are. Nothing flashes or strobes: the pulses and the code move smoothly.

import * as M from './engine/maze.js';
import { GEAR } from './engine/gear.js';
import { cableRoutes } from './engine/world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WALLS = 4; // firewalls to get through
const HEX = '0123456789ABCDEF';
const CODE = ['ssh -p 2201 root@ballast.{n}', 'sudo ./override --grid {n}', 'mount /dev/relay{n} /mnt/pwr', 'echo 1 > /sys/lamp/{n}/on', 'nmap -sS 10.0.{n}.0/24', 'cat /etc/breakers.conf', 'chmod +x pwn_{n}.sh', 'tail -f /var/log/hum.log', 'ping -c1 exit.local', 'curl -s 10.0.0.{n}:8080/state', 'grep -r "VERITY" /proc', 'patch --forward < relay.diff'];

export const HackMixin = {
  /** It opened (the server said so: 'hack' on). */
  openHack(p) {
    if (this.hackOpen) return;
    const h = this.h;
    const opts = p.options || ['lights'];
    const canvas = h('canvas.rv-hack-map', { width: 320, height: 320 });
    const code = h('div.rv-hack-code');
    const bars = h('div.rv-hack-walls');
    const status = h('div.rv-hack-status', `Stop each cursor in the green (${this.keyHint('other', 'job')} or click)`);
    const choose = h('div.rv-hack-choose');
    const floorLabel = this.state && this.state.floor ? ` · FLOOR ${this.state.floor}` : '';
    const panel = h('div.rv-hack',
      h('div.rv-task-head', h('span.rv-task-tag', `💻 BREACH${floorLabel}`), h('span.rv-task-title', 'Take over the level'),
        h('button.rv-task-x', { type: 'button', title: 'Shut it', onclick: () => this.closeHack('click') }, '✕')),
      h('div.rv-hack-body', h('div.rv-hack-left', canvas), h('div.rv-hack-right', code)),
      bars, status, choose,
      h('div.rv-task-foot', this.touch ? "✕ to shut it · you're out in the open" : `Esc or ${this.keyHint('hider', 'use')} to shut it · you're out in the open`));
    this.wrap.append(panel);
    const walls = [];
    for (let i = 0; i < WALLS; i++) {
      const win = h('div.rv-hack-win'); const cur = h('div.rv-hack-cur');
      const bar = h('div.rv-hack-bar', h('span.rv-hack-tag', `FW${i + 1}`), h('div.rv-hack-track', win, cur));
      bars.append(bar);
      // (each one narrower and quicker than the last)
      const w = 0.3 - i * 0.04; const at = 0.15 + Math.random() * (0.85 - w - 0.15);
      win.style.left = `${at * 100}%`; win.style.width = `${w * 100}%`;
      walls.push({ bar, win, cur, at, w, x: Math.random(), dir: Math.random() < 0.5 ? 1 : -1, speed: 0.55 + i * 0.12, done: false, lockUntil: 0 });
    }
    bars.addEventListener('pointerdown', (e) => { e.preventDefault(); this.hackHit(); });
    let routes = [];
    try { routes = cableRoutes(this.map); } catch { routes = []; }
    this.hackOpen = { at: p.at || this.ctx.serverNow(), ms: p.ms || GEAR.hacker.ms, el: panel, canvas, ctx2: canvas.getContext('2d'), code, status, choose, walls, k: 0, opts, routes, lines: [], codeAcc: 0, drawAcc: 0, done: false, picked: false, chooseUp: false };
    for (let i = 0; i < 9; i++) this.hackLine();
    this.ads = false; this.trigger = false;
    this.p.vel = [0, 0];
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.audio) this.audio.hackBoot();
  },

  /** It's gone: done, or shut (how: 'click', 'esc', 'key', or why the server shut it). */
  closeHack(how = 'click') {
    const X = this.hackOpen;
    if (!X) return;
    this.hackOpen = null;
    X.el.remove();
    if (!X.picked && !['server', 'moved', 'knocked', 'grabbed', 'swat', 'blind', 'floor', 'box'].includes(how)) this.ctx.send('gear', { k: 'hack', on: false });
    if (['moved', 'knocked', 'grabbed', 'swat', 'blind'].includes(how)) this.message('💻 The laptop shut.', 1600, 'bad');
    if (this.touch || this.dying || this.status !== 'alive' || this.locked) return;
    if (how === 'key' || how === 'click' || how === 'done') this.begin();
    setTimeout(() => { if (!this.destroyed && !this.locked && !this.hackOpen && !this.taskOpen && this.status === 'alive' && !this.dying) this.message('Click to carry on.', 2200); }, 350);
  },

  /** Keys while it's up: Esc or E leave it; Space stops the cursor. */
  hackKey(e, down) {
    const X = this.hackOpen;
    if (!X) return;
    if (down && !e.repeat && (e.code === 'Escape' || this.actionOf('hider', e.code) === 'use')) { e.preventDefault(); this.closeHack(e.code === 'Escape' ? 'esc' : 'key'); return; }
    if (this.actionOf('other', e.code) === 'job') { e.preventDefault(); if (down && !e.repeat) this.hackHit(); } // (Space, or whatever it's set to: keys.js)
  },

  /** Space or a click: stop this firewall's cursor. In the window, it's through; out of it, it resets. */
  hackHit() {
    const X = this.hackOpen;
    if (!X || X.k >= WALLS) return;
    const W = X.walls[X.k];
    const now = this.ctx.serverNow();
    if (now < W.lockUntil) return;
    if (W.x >= W.at && W.x <= W.at + W.w) {
      W.done = true;
      W.bar.classList.add('done');
      X.k++;
      if (this.audio) this.audio.hackBlip(true);
      this.hackLine('ACCESS FW' + X.k + ' ... OK');
      if (X.k >= WALLS) this.setText(X.status, 'Uploading the payload…');
    } else {
      W.lockUntil = now + 650;
      W.bar.classList.add('miss');
      setTimeout(() => W.bar.classList.remove('miss'), 650);
      if (this.audio) this.audio.taskBuzz();
      this.hackLine('DENIED');
    }
  },

  /** A line of code onto the screen (the oldest scrolls off). */
  hackLine(text = null) {
    const X = this.hackOpen;
    if (!X) return;
    const n = Math.floor(Math.random() * 99);
    const t = text || (Math.random() < 0.4 ? Array.from({ length: 8 }, () => HEX[Math.floor(Math.random() * 16)] + HEX[Math.floor(Math.random() * 16)]).join(' ') : CODE[Math.floor(Math.random() * CODE.length)].replace('{n}', n));
    const line = this.h(`div${text ? '.hi' : ''}`, `> ${t}`);
    X.code.append(line);
    while (X.code.children.length > 14) X.code.firstChild.remove();
  },

  /** Every frame: the cursors, the code, the diagram, the upload, and the choice once it's in. */
  updateHack(dt) {
    const X = this.hackOpen;
    if (!X) return;
    const now = this.ctx.serverNow();
    if (this.status !== 'alive' || this.dying) { this.closeHack('server'); return; }
    for (let i = 0; i < X.walls.length; i++) {
      const W = X.walls[i];
      if (W.done) { W.cur.style.left = `${(W.at + W.w / 2) * 100}%`; continue; }
      if (i !== X.k || now < W.lockUntil) { W.cur.style.opacity = i === X.k ? '0.4' : '0.15'; continue; }
      W.cur.style.opacity = '1';
      W.x += W.dir * W.speed * dt;
      if (W.x > 1) { W.x = 1; W.dir = -1; } else if (W.x < 0) { W.x = 0; W.dir = 1; }
      W.cur.style.left = `${W.x * 100}%`;
    }
    X.codeAcc += dt;
    if (X.codeAcc > 0.22) { X.codeAcc = 0; this.hackLine(); }
    X.drawAcc += dt;
    if (X.drawAcc > 0.05) { X.drawAcc = 0; this.drawHackMap(X, now); }
    // through every wall: the upload (it can't be done before the server's least time)
    if (X.k >= WALLS && !X.chooseUp) {
      const p = clamp((now - X.at) / X.ms, 0, 1);
      this.setText(X.status, p < 1 ? `Uploading the payload… ${Math.round(p * 100)}%` : 'ACCESS GRANTED. What do you want?');
      if (p >= 1) this.hackChoices(X);
    }
  },

  /** The choice: every light on, or what this floor has (a breaker, the parts, the vault's switches). */
  hackChoices(X) {
    const h = this.h;
    X.chooseUp = true;
    if (this.audio) this.audio.taskDone();
    const D = this.gearDef(); const lights = Math.round(D.lights / 1000); const find = Math.round(D.find / 1000); // (upgraded: engine/tree.js)
    const pick = (what, id = null) => {
      if (X.picked) return;
      X.picked = true;
      this.ctx.send('gear', { k: 'hack', done: true, pick: what, id });
      this.setText(X.status, '…');
    };
    const btns = [h('button.btn.btn-sm.rv-hack-btn', { type: 'button', onclick: () => pick('lights') }, `💡 Every light on (${lights} s)`)];
    if (X.opts.includes('breaker')) {
      const off = this.map.breakers.filter((b) => !(this.breakerState[b.id] || {}).done);
      off.forEach((b) => {
        const n = this.map.breakers.indexOf(b) + 1;
        btns.push(h('button.btn.btn-sm.rv-hack-btn.brk', { type: 'button', onclick: () => pick('breaker', b.id) }, `⚡ Breaker ${n} ${GEAR.hacker.part < 1 ? `${Math.round(GEAR.hacker.part * 100)}% on` : 'on'} (${M.areaName(this.map, b.x, b.z)})`));
      });
      X.pickBreaker = (id) => pick('breaker', id);
      this.setText(X.status, `ACCESS GRANTED. Every light on, or ${this.tapWord()} a breaker on the map${GEAR.hacker.part < 1 ? ` (${Math.round(GEAR.hacker.part * 100)}% of the way: finish it by hand)` : ''}.`);
    }
    if (X.opts.includes('parts')) btns.push(h('button.btn.btn-sm.rv-hack-btn', { type: 'button', onclick: () => pick('parts') }, `🔧 Where the parts are (${find} s)`));
    if (X.opts.includes('switches')) btns.push(h('button.btn.btn-sm.rv-hack-btn', { type: 'button', onclick: () => pick('switches') }, `☢️ Where the vault's switches are (${find} s)`));
    X.choose.replaceChildren(...btns);
    X.canvas.onclick = (e) => {
      // (a breaker that's still off, on the diagram)
      if (!X.pickBreaker) return;
      const r = X.canvas.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width * X.canvas.width; const my = (e.clientY - r.top) / r.height * X.canvas.height;
      for (const b of this.map.breakers) {
        if ((this.breakerState[b.id] || {}).done) continue;
        const [bx, by] = X.toPx(b.x, b.z);
        if (Math.hypot(mx - bx, my - by) < 14) { X.pickBreaker(b.id); return; }
      }
    };
  },

  /** The server took it (hackDone): ACCESS GRANTED, and it shuts. */
  hackDoneFx(p) {
    const X = this.hackOpen;
    const what = { lights: '💡 Every light\'s on.', breaker: '⚡ The breaker\'s on.', parts: '🔧 The parts show for a while (the markers).', switches: '☢️ The vault\'s switches show for a while (the markers).' }[p.what] || '';
    this.message(`💻 Hacked! ${what}`, 2600, 'good');
    if (this.audio) this.audio.hackBlip(true);
    if (!X) return;
    X.done = true;
    X.el.classList.add('done');
    setTimeout(() => this.closeHack('done'), 700);
  },

  /** The diagram: walls, the wires to the breakers (pulses running along them), the breakers, the way out, you. */
  drawHackMap(X, now) {
    const map = this.map; const c = X.ctx2; const S = X.canvas.width;
    const k = (S - 20) / Math.max(map.W, map.D);
    const ox = (S - map.W * k) / 2; const oz = (S - map.D * k) / 2;
    X.toPx = (x, z) => [ox + x * k, oz + z * k];
    c.fillStyle = '#020905'; c.fillRect(0, 0, S, S);
    // grid
    c.strokeStyle = 'rgba(60, 255, 140, 0.06)'; c.lineWidth = 1;
    for (let g = 0; g <= S; g += 16) { c.beginPath(); c.moveTo(g, 0); c.lineTo(g, S); c.moveTo(0, g); c.lineTo(S, g); c.stroke(); }
    // walls
    c.fillStyle = 'rgba(70, 230, 130, 0.55)';
    for (const r of map.rects || []) if (r[4] !== 5) c.fillRect(ox + r[0] * k, oz + r[1] * k, Math.max(1, (r[2] - r[0]) * k), Math.max(1, (r[3] - r[1]) * k)); // (not deep water: RECT.deep)
    // the wires, each from the way out to its breaker, a pulse running along it (smoothly)
    const t = this.time;
    X.routes.forEach((R, i) => {
      const b = map.breakers[i]; if (!b || !R.cells || R.cells.length < 1) return;
      const on = (this.breakerState[b.id] || {}).done;
      const pts = R.cells.map(([cc, rr]) => X.toPx(M.center(cc), M.center(rr)));
      c.strokeStyle = on ? 'rgba(120, 255, 170, 0.9)' : 'rgba(255, 196, 60, 0.75)'; c.lineWidth = 2;
      c.beginPath(); pts.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      if (!on && pts.length > 1) {
        const u = ((t * 0.35 + i * 0.27) % 1) * (pts.length - 1);
        const j = Math.floor(u); const f = u - j; const A = pts[j]; const B = pts[Math.min(j + 1, pts.length - 1)];
        c.fillStyle = '#fff6b0'; c.beginPath(); c.arc(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, 2.6, 0, Math.PI * 2); c.fill();
      }
    });
    // the breakers (nodes), the way out, the vault's switches if they've been found
    c.font = '700 10px monospace, "Noto Color Emoji"'; c.textAlign = 'center'; c.textBaseline = 'middle';
    map.breakers.forEach((b, i) => {
      const [x, y] = X.toPx(b.x, b.z); const on = (this.breakerState[b.id] || {}).done;
      c.fillStyle = on ? '#58ff9a' : X.pickBreaker ? '#ffd23a' : '#ff9a3a';
      c.beginPath(); c.arc(x, y, X.pickBreaker && !on ? 8 : 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#021'; c.fillText(String(i + 1), x, y + 0.5);
    });
    if (map.exit) { const [x, y] = X.toPx(map.exit.x, map.exit.z); c.strokeStyle = '#9fe8ff'; c.lineWidth = 2; c.strokeRect(x - 6, y - 6, 12, 12); }
    if (map.vault) { const [x, y] = X.toPx(map.vault.x, map.vault.z); c.fillStyle = 'rgba(255, 80, 60, 0.8)'; c.fillRect(x - 5, y - 5, 10, 10); }
    // you
    const [mx, my] = X.toPx(this.p.pos[0], this.p.pos[2]);
    c.strokeStyle = 'rgba(160, 255, 200, 0.9)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(mx, my, 4 + 2 * Math.sin(t * 3), 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#c8ffe0'; c.beginPath(); c.arc(mx, my, 2.5, 0, Math.PI * 2); c.fill();
  },
};
