// Run from Verity — the Cashout Event, in the browser (mixed into the game class: `this` is the game; the server runs
// it: server/games/runfromverity/cashout.js; the numbers: engine/events.js CASHOUT). The steel vault on its wall (a
// screen counting down while its dial turns, ticking), the cash box (bursting out of it in confetti, carried in front of
// whoever has it, a marker over it everyone sees through walls), the cashout (a tall machine with a screen: the 60
// seconds it counts), the big countdown under the clock and the warning when he's stealing it. Your use key on each
// (cashUse, cashPrompt), his smash key held at the cashout (stealPress; let go: cashFrame).
// Everything is made with the level (cashMake: plain unlit materials, the confetti's sprites like the sparks'), so
// nothing compiles mid-round.

import { CASHOUT } from './engine/events.js';

const DEPTH = { vault: 0.7, out: 0.8 }; // (the same as the server's: cashout.js)
const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const CONFETTI = [0xff4f6d, 0xffd23f, 0x3ddc84, 0x4fc3f7, 0xb57bff, 0xffffff];

export const CashFxMixin = {
  /** The level's just been built (eventfx.js eventLevel): the vault, the cash box, the cashout, the markers, the confetti. */
  cashMake(h) {
    const T = this.T; const ceil = this.ceil || 3;
    const basic = (color) => new T.MeshBasicMaterial({ color });
    const panel = (w, hh) => { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * hh / w); const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; return { c, tex, mat: new T.MeshBasicMaterial({ map: tex }) }; };
    const place = (g, o) => { g.position.set(o.x, 0, o.z); g.rotation.y = o.yaw; this.scene.add(g); };
    // the vault: a squat steel safe, its round door on the front (local -z), a screen over it
    const steel = basic(0x59606a); const dark = basic(0x2a2e34); const shine = basic(0x9aa3ad); const gold = basic(0xf5c842);
    const vault = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(1.15, 1.35, DEPTH.vault), steel); body.position.y = 0.675; vault.add(body);
    const hinge = new T.Group(); hinge.position.set(-0.42, 0.62, -DEPTH.vault / 2 - 0.02); vault.add(hinge); // (the door swings on its left)
    const door = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.08, 28), shine); door.rotation.x = Math.PI / 2; door.position.x = 0.42; hinge.add(door);
    const dial = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.06, 18), dark); dial.rotation.x = Math.PI / 2; dial.position.set(0.42, 0, -0.06); hinge.add(dial);
    for (let k = 0; k < 3; k++) { const s = new T.Mesh(new T.BoxGeometry(0.3, 0.02, 0.03), dark); s.position.y = -0.035; s.rotation.y = (k * Math.PI) / 3; dial.add(s); } // (its spokes, on its face)
    const inside = new T.Mesh(new T.PlaneGeometry(0.72, 0.72), basic(0x0b0c0e)); inside.position.set(0, 0.62, -DEPTH.vault / 2 - 0.005); inside.rotation.y = Math.PI; vault.add(inside);
    const vScr = panel(0.62, 0.2); const vs = new T.Mesh(new T.PlaneGeometry(0.62, 0.2), vScr.mat); vs.position.set(0, 1.2, -DEPTH.vault / 2 - 0.01); vs.rotation.y = Math.PI; vault.add(vs);
    place(vault, h.vault);
    // the cash box: green, gold bands, a gold $ on each side (in the vault till it bursts out)
    const box = new T.Group();
    const boxBody = new T.Mesh(new T.BoxGeometry(0.5, 0.3, 0.36), basic(0x23824a)); box.add(boxBody);
    for (const x of [-0.16, 0.16]) { const b = new T.Mesh(new T.BoxGeometry(0.05, 0.31, 0.37), gold); b.position.x = x; box.add(b); }
    const dollar = panel(0.2, 0.2); this.cashText(dollar, ['$'], '#23824a', '#ffd23f', 200);
    for (const [rx, ry, z, y] of [[0, 0, 0.181, 0], [0, Math.PI, -0.181, 0], [-Math.PI / 2, 0, 0, 0.151]]) { const d = new T.Mesh(new T.PlaneGeometry(0.2, 0.2), dollar.mat); d.position.set(0, y, z); d.rotation.set(rx, ry, 0); box.add(d); }
    box.position.set(h.vault.x, 0.5, h.vault.z); // (inside the vault: drawn, so it's compiled, but out of sight)
    this.scene.add(box);
    // the cashout: a tall dark machine, gold trim, a slot, a screen, a light along the top
    const out = new T.Group(); const tall = Math.min(2.6, ceil - 0.25);
    const tower = new T.Mesh(new T.BoxGeometry(0.95, tall, DEPTH.out), basic(0x262a35)); tower.position.y = tall / 2; out.add(tower);
    for (const y of [0.04, tall - 0.04]) { const t = new T.Mesh(new T.BoxGeometry(0.99, 0.08, DEPTH.out + 0.04), gold); t.position.y = y; out.add(t); }
    const slot = new T.Mesh(new T.BoxGeometry(0.56, 0.36, 0.06), basic(0x07080a)); slot.position.set(0, 0.95, -DEPTH.out / 2 - 0.02); out.add(slot);
    const lamp = new T.Mesh(new T.BoxGeometry(0.8, 0.07, 0.04), basic(0x6a5a20)); lamp.position.set(0, tall - 0.22, -DEPTH.out / 2 - 0.02); out.add(lamp);
    const oScr = panel(0.78, 0.5); const os = new T.Mesh(new T.PlaneGeometry(0.78, 0.5), oScr.mat); os.position.set(0, 1.62, -DEPTH.out / 2 - 0.01); os.rotation.y = Math.PI; out.add(os);
    place(out, h.out);
    // markers everyone sees through walls (the vault till it's open, the cash, the cashout), and the confetti's colours
    const mark = (lines, bg, fg) => { const p = panel(0.6, 0.24); this.cashText(p, lines, bg, fg, 90); const s = new T.Sprite(new T.SpriteMaterial({ map: p.tex, depthTest: false, depthWrite: false, transparent: true })); s.scale.set(0.9, 0.36, 1); s.renderOrder = 5; this.scene.add(s); return s; };
    const marks = { vault: mark(['VAULT'], 'rgba(40,44,52,0.85)', '#ffd23f'), cash: mark(['$ CASH'], 'rgba(20,90,50,0.9)', '#ffe27a'), out: mark(['CASHOUT'], 'rgba(30,30,40,0.85)', '#ffd23f') };
    marks.vault.position.set(h.vault.x, 2.3, h.vault.z); marks.out.position.set(h.out.x, Math.min(ceil - 0.2, tall + 0.4), h.out.z);
    const dot = this.sparkMat && this.sparkMat.map;
    const conf = CONFETTI.map((c) => new T.SpriteMaterial({ map: dot, color: c, transparent: true, depthWrite: false }));
    for (const m of conf) { const s = new T.Sprite(m); s.position.set(h.vault.x, -5, h.vault.z); s.scale.setScalar(0.01); this.scene.add(s); } // (one of each, under the floor: compiled with the level)
    this.cashFx3 = { vault, hinge, dial, box, out, lamp, lampMat: lamp.material, vScr, oScr, marks, conf, bits: [], shown: {} };
    this.cash = { ...h };
    this.stealHold = null;
    this.cashHud = this.h('div.rv-cashbig', { style: { position: 'absolute', left: '50%', top: '118px', transform: 'translateX(-50%)', textAlign: 'center', pointerEvents: 'none', zIndex: 6, fontWeight: '800', textShadow: '0 2px 6px #000', display: 'none' } });
    this.wrap.append(this.cashHud);
    this.cashScreens(true);
  },

  /** Lines of text on one of the canvas panels. */
  cashText(p, lines, bg, fg, size = 80) {
    const x = p.c.getContext('2d'); const W = p.c.width; const H = p.c.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((l, i) => { const s = Math.min(size, (H / n) * 0.8); x.font = `bold ${Math.round(s)}px sans-serif`; x.fillText(l, W / 2, (H / n) * (i + 0.5), W * 0.94); });
    p.tex.needsUpdate = true;
  },

  /** The two screens, only when what they say changes. */
  cashScreens(force = false) {
    const F = this.cashFx3; const H = this.cash; const now = this.ctx.serverNow();
    if (!F || !H) return;
    const v = H.st === 'shut' ? ['LOCKED', 'use key: open'] : H.st === 'opening' ? [`${Math.max(0, Math.ceil((H.readyAt - now) / 1000))}`] : ['OPEN'];
    const o = H.st === 'cashing' ? (H.steal ? ['! STEALING !', mmss(H.cashUntil - now)] : ['COUNTING', mmss(H.cashUntil - now)]) : H.st === 'done' ? ['CASHED OUT'] : H.st === 'stolen' ? ['STOLEN'] : ['CASHOUT', 'insert cash'];
    const vk = v.join('|'); const ok = o.join('|');
    if (force || F.shown.v !== vk) { F.shown.v = vk; this.cashText(F.vScr, v, '#101418', H.st === 'opening' ? '#ff6a3d' : '#7fe0a0', 70); }
    if (force || F.shown.o !== ok) { F.shown.o = ok; this.cashText(F.oScr, o, '#0d1016', H.steal ? '#ff4040' : H.st === 'cashing' ? '#ffd23f' : '#7fe0a0', 64); }
  },

  /** The state (a sync, or joining late): where things are. */
  cashApply(h) {
    if (!this.cashFx3) return;
    const was = this.cash || {};
    this.cash = { ...was, ...h, steal: h.steal ? { ...h.steal, at: this.ctx.serverNow() - h.steal.p * CASHOUT.steal } : null };
    if (h.st !== 'shut' && h.st !== 'opening') this.cashFx3.hinge.rotation.y = 1.9;
  },

  /** Confetti bursting out at (x, y, z). */
  confetti(at, n = 90) {
    const F = this.cashFx3; const T = this.T;
    if (!F) return;
    for (let i = 0; i < n; i++) {
      const s = new T.Sprite(F.conf[i % F.conf.length]);
      s.position.set(at[0], at[1], at[2]); s.scale.setScalar(0.05 + Math.random() * 0.04);
      this.scene.add(s);
      const a = Math.random() * Math.PI * 2; const sp = 1 + Math.random() * 3.5;
      F.bits.push({ s, v: [Math.cos(a) * sp, 2.5 + Math.random() * 3.5, Math.sin(a) * sp], t: 0, life: 2.2 + Math.random() * 1.6, w: Math.random() * 10 });
    }
  },

  /** The Event's socket messages (eventfx.js onEventFx: every 'cash…' one). Returns true if it was one. */
  cashFx(type, p) {
    const H = this.cash; const F = this.cashFx3; const A = this.audio; const now = this.ctx.serverNow();
    if (!H || !F) return false;
    const me = this.ctx.me; const him = this.role === 'verity';
    const vpos = [H.vault.x, 1, H.vault.z]; const opos = [H.out.x, 1.5, H.out.z];
    switch (type) {
      case 'cashVault':
        if (p.st === 'opening') {
          H.st = 'opening'; H.readyAt = p.until; H.opener = p.by;
          this.message(him ? '💰 They\'re cracking the vault. Get there before it opens.' : p.by === me ? `💰 The dial's turning: it opens in ${Math.round(CASHOUT.open / 1000)} s. Stay close (he heard that).` : `💰 ${this.nameOf(p.by)} cracked the vault: it opens in ${Math.round(CASHOUT.open / 1000)} s.`, 3000, him ? 'bad' : 'good');
          if (A) A.vaultTurn(vpos, 1, this.muffle(vpos));
        } else {
          H.st = 'loose'; H.x = p.x; H.z = p.z;
          F.hinge.rotation.y = 1.9;
          this.confetti([H.vault.x, 1, H.vault.z], 110);
          if (A) { A.vaultOpens(vpos, this.muffle(vpos)); A.pop(vpos); if (this.camDist(vpos) < 25) A.jackpot(true); }
          this.message(him ? '💰 The vault\'s open. Whoever picks up the cash box is your target.' : '💰 The vault burst open! Grab the cash box and get it to the cashout.', 3000, him ? 'bad' : 'good');
        }
        return true;
      case 'cashTake':
        H.st = 'carried'; H.carrier = p.id;
        if (A) A.partClank(p.id === me ? null : [H.x, 1, H.z], true);
        if (p.id === me) this.message(this.fillKeys('💰 You\'ve got the cash box! Get it to the cashout. Everyone can see it on you, and it slows you down ({h:drop} puts it down).'), 3500, 'good');
        else this.message(him ? `💰 ${this.nameOf(p.id)} has the cash. Get them.` : `💰 ${this.nameOf(p.id)} has the cash box. Cover them.`, 2200);
        return true;
      case 'cashDrop':
        H.st = 'loose'; H.carrier = null; H.x = p.x; H.z = p.z;
        if (A) A.partClank([p.x, 0.3, p.z]);
        if (p.why !== 'drop') this.message(p.id === me ? '💰 You dropped the cash box!' : `💰 ${p.id ? this.nameOf(p.id) : 'They'} dropped the cash box.${him ? '' : ' Pick it up!'}`, 2200, him ? 'good' : 'bad');
        return true;
      case 'cashAt': H.x = p.x; H.z = p.z; return true;
      case 'cashIn':
        H.st = 'cashing'; H.cashUntil = p.until; H.by = p.by; H.carrier = null; H.x = H.out.x; H.z = H.out.z;
        if (this.state && p.endsAt) this.state.endsAt = Math.max(this.state.endsAt || 0, p.endsAt);
        this.confetti([H.out.fx, 1.2, H.out.fz], 40);
        if (A) { A.partFit(opos, this.muffle(opos)); A.jackpot(false); }
        this.warn(him ? `💰 The cashout is counting: ${Math.round(CASHOUT.cash / 1000)} s. Get there and hold ${this.keyHint('verity', 'sabotage')} to steal it!` : `💰 ${p.by === me ? 'You' : this.nameOf(p.by)} put the cash in! ${Math.round(CASHOUT.cash / 1000)} s to go: keep him off the cashout.`, 4000);
        return true;
      case 'cashSteal': {
        const was = H.steal;
        if (p.mine && !p.on) { this.stealHold = null; this.message(p.why === 'far' ? 'Get right up to the cashout.' : p.why === 'stunned' ? 'You can\'t right now.' : 'Not now: get back on your feet first.', 1400); if (A) A.beep(false); return true; }
        H.steal = p.on ? { p: p.p, vi: p.vi, at: now - (p.p || 0) * CASHOUT.steal } : null;
        if (p.on && !was) {
          if (!him) { this.warn('⚠️ He\'s stealing the cash! Shoot him off the cashout!', 3000); if (A) A.alarmBell(); }
          else if (p.vi !== this.myI) this.message('💰 One of you is stealing it.', 1500, 'good');
        }
        if (!p.on && was && !p.done) {
          if (him && p.vi === this.myI) { this.stealHold = null; this.message(p.why === 'shot' ? '💰 They knocked you off it! Start again.' : '💰 Stopped.', 1600, 'bad'); }
          else if (!him && p.why === 'shot') this.message('💰 Knocked him off it!', 1500, 'good');
        }
        return true;
      }
      case 'cashDone':
        H.st = 'done';
        this.confetti([H.out.fx, 1.6, H.out.fz], 140);
        if (A) A.jackpot(true);
        return true;
      default: return false;
    }
  },

  /** Is your use key on something of the heist's (and what it'd do)? → { op, text } or null. */
  cashTarget() {
    const H = this.cash;
    if (!H || this.role !== 'hider' || this.status !== 'alive') return null;
    const p = this.p.pos; const key = this.keyHint('hider', 'use');
    const near = (o, r) => Math.hypot(o.fx - p[0], o.fz - p[2]) < r;
    const mine = H.carrier === this.ctx.me;
    if (H.st === 'shut' && near(H.vault, CASHOUT.use)) return { op: 'open', text: `${key}: 💰 Crack the vault (it opens ${Math.round(CASHOUT.open / 1000)} s later)` };
    if (H.st === 'opening' && near(H.vault, CASHOUT.use + 1)) return { op: null, text: `💰 The vault opens in ${Math.max(0, Math.ceil((H.readyAt - this.ctx.serverNow()) / 1000))} s` };
    if (H.st === 'loose' && Math.hypot(H.x - p[0], H.z - p[2]) < CASHOUT.take) return { op: 'take', text: `${key}: 💰 Pick up the cash box` };
    if (mine && near(H.out, CASHOUT.use)) return { op: 'deliver', text: `${key}: 💰 Put the cash in the cashout` };
    if (H.st === 'cashing' && near(H.out, CASHOUT.use + 1)) return { op: null, text: `💰 Counting… ${mmss(H.cashUntil - this.ctx.serverNow())}: keep him off it` };
    return null;
  },

  cashPrompt() { const t = this.cashTarget(); return t ? t.text : ''; },

  /** The use key (hider.js interact): true if it was the heist's. */
  cashUse() {
    const t = this.cashTarget();
    if (!t || !t.op) return false;
    this.ctx.send('cash', { op: t.op });
    return true;
  },

  /** Him: at the cashout while it's counting? */
  stealNear() {
    const H = this.cash;
    if (!H || H.st !== 'cashing' || this.role !== 'verity') return false;
    const p = this.p.pos;
    return Math.hypot(H.out.fx - p[0], H.out.fz - p[2]) < CASHOUT.reach - 0.2;
  },

  /** His smash key (or its slot) down, in this Event: start stealing (held: cashFrame lets go). code null: the slot. */
  stealPress(code) {
    const H = this.cash;
    if (!H || H.st !== 'cashing') { this.message('💰 Nothing to steal yet: they have to bring the cash to the cashout.', 1800); if (this.audio) this.audio.beep(false); return; }
    if (!this.free()) { this.message('You can\'t right now.', 1200); return; }
    if (this.isBall()) { this.message(`Not as a ball. Grow first (${this.keyHint('verity', 'form')}).`, 1400); return; }
    if (!this.stealNear()) { this.message('💰 Get right up to the cashout.', 1400); if (this.audio) this.audio.beep(false); return; }
    this.stealHold = { code, down: true };
    this.ctx.send('steal', { on: true });
  },

  stealPrompt() {
    const H = this.cash;
    if (!H || H.st !== 'cashing') return '';
    if (H.steal && H.steal.vi === this.myI) return `💰 Stealing it… ${Math.round(Math.min(1, (this.ctx.serverNow() - H.steal.at) / CASHOUT.steal) * 100)}% (keep holding)`;
    return this.stealNear() ? `Hold ${this.keyHint('verity', 'sabotage')}: 💰 Steal the cash (${CASHOUT.steal / 1000} s)` : '';
  },

  /** The goal line's extra (eventfx.js goalExtra). */
  cashGoal() {
    const H = this.cash; const now = this.ctx.serverNow();
    if (!H) return '';
    if (H.st === 'shut') return ' · the vault is shut';
    if (H.st === 'opening') return ` · the vault opens in ${Math.max(0, Math.ceil((H.readyAt - now) / 1000))} s`;
    if (H.st === 'loose') return ' · the cash box is loose';
    if (H.st === 'carried') return ` · ${H.carrier === this.ctx.me ? 'YOU have' : `${this.nameOf(H.carrier)} has`} the cash`;
    if (H.st === 'cashing') return ` · cashing out ${mmss(H.cashUntil - now)}`;
    return '';
  },

  /** Every frame (eventfx.js updateEventFx). */
  cashFrame(dt) {
    const H = this.cash; const F = this.cashFx3; const now = this.ctx.serverNow(); const A = this.audio;
    if (!H || !F) return;
    // his key let go (or the slot): stop
    const S = this.stealHold;
    if (S && (S.code ? !this.keys.has(S.code) : !S.down)) { this.stealHold = null; this.ctx.send('steal', { on: false }); }
    // the dial turning, the door
    if (H.st === 'opening') {
      const left = Math.ceil((H.readyAt - now) / 1000);
      F.dial.rotation.y += dt * (left <= 5 ? 9 : 3);
      if (left !== F.tickN && left >= 0) { F.tickN = left; const vp = [H.vault.x, 1, H.vault.z]; if (A && this.camDist(vp) < 40) { A.vaultTurn(vp, 1 - left / (CASHOUT.open / 1000), this.muffle(vp)); if (left <= 5) A.trackerBeep(vp, this.muffle(vp)); } }
    }
    if (H.st === 'cashing') {
      const left = Math.ceil((H.cashUntil - now) / 1000);
      if (left !== F.beepN) { F.beepN = left; const op = [H.out.x, 1.5, H.out.z]; if (A && this.camDist(op) < 45) A.trackerBeep(op, this.muffle(op)); }
      F.lampMat.color.setHex(H.steal ? (Math.floor(this.time * 8) % 2 ? 0xff2020 : 0x400000) : Math.floor(this.time * 2) % 2 ? 0xffd23f : 0x6a5a20);
    }
    this.cashScreens();
    // the cash box: in the vault, on the floor (turning, bobbing), or in front of whoever has it
    let bx = null; let bz = null; let by = 0.2; let yaw = this.time * 0.8;
    if (H.st === 'loose') { bx = H.x; bz = H.z; by = 0.2 + Math.sin(this.time * 3) * 0.03; }
    else if (H.st === 'carried') {
      const r = H.carrier && this.remotes.get(H.carrier);
      if (H.carrier === this.ctx.me) { bx = null; } // (yours: on the HUD instead)
      else if (r && r.fig && r.fig.root.visible) { yaw = r.yaw; bx = r.cur[0] - Math.sin(yaw) * 0.38; bz = r.cur[2] - Math.cos(yaw) * 0.38; by = 1.0 * (this.tinyK ? this.tinyK() : 1); }
      else { bx = H.x; bz = H.z; by = 1.0; }
    } else if (H.st === 'cashing' || H.st === 'done') { bx = null; }
    if (bx != null) { F.box.visible = true; F.box.position.set(bx, by, bz); F.box.rotation.y = yaw; } else if (H.st === 'shut' || H.st === 'opening') F.box.visible = true; else F.box.visible = false;
    // the markers
    F.marks.vault.visible = H.st === 'shut' || H.st === 'opening';
    F.marks.cash.visible = H.st === 'loose' || (H.st === 'carried' && H.carrier !== this.ctx.me);
    if (F.marks.cash.visible) F.marks.cash.position.set(bx ?? H.x, (by || 0.2) + 1.3, bz ?? H.z);
    F.marks.out.visible = H.st !== 'done' && H.st !== 'stolen';
    // confetti
    for (const b of F.bits) {
      b.t += dt; b.v[1] -= 6 * dt; b.v[0] *= 1 - dt * 1.2; b.v[2] *= 1 - dt * 1.2;
      b.s.position.x += b.v[0] * dt + Math.sin(this.time * 6 + b.w) * dt * 0.4; b.s.position.y = Math.max(0.02, b.s.position.y + b.v[1] * dt); b.s.position.z += b.v[2] * dt;
      if (b.s.position.y <= 0.02) { b.v[0] *= 0.5; b.v[2] *= 0.5; b.v[1] = 0; }
      if (b.t > b.life) { this.scene.remove(b.s); b.dead = true; }
    }
    if (F.bits.length) F.bits = F.bits.filter((b) => !b.dead);
    // the big countdown and the steal bar (both sides), and yours if you're carrying it
    let html = '';
    if (H.st === 'cashing') {
      const p = H.steal ? Math.min(1, (now - H.steal.at) / CASHOUT.steal) : 0;
      html = `<div style="font-size:30px;color:#ffd23f">💰 CASHING OUT ${mmss(H.cashUntil - now)}</div>`;
      if (H.steal) html += `<div style="font-size:18px;color:#ff5050;margin-top:4px">${this.role === 'verity' ? (H.steal.vi === this.myI ? 'STEALING IT' : 'ONE OF YOU IS STEALING IT') : '⚠️ HE\'S STEALING IT: SHOOT HIM OFF!'}</div><div style="width:260px;height:12px;margin:4px auto 0;background:rgba(0,0,0,0.55);border:2px solid #ff5050;border-radius:7px;overflow:hidden"><div style="height:100%;width:${Math.round(p * 100)}%;background:#ff4040"></div></div>`;
    } else if (H.st === 'carried' && H.carrier === this.ctx.me) html = `<div style="font-size:20px;color:#7fe0a0">💰 You have the cash box · ${this.keyHint('hider', 'drop')}: put it down</div>`;
    else if (H.st === 'opening') html = `<div style="font-size:20px;color:#ffb070">💰 The vault opens in ${Math.max(0, Math.ceil((H.readyAt - now) / 1000))} s</div>`;
    if (html !== F.shown.hud) { F.shown.hud = html; this.cashHud.innerHTML = html; this.cashHud.style.display = html ? '' : 'none'; }
  },
};
