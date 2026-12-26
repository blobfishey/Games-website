// The lobby's slot machines (2026-12-26): two machines on the south wall between the jukebox and the gift stack,
// with the house's cash box on the wall beside them.
// The server decides everything (server/core/Casino.js): the bet comes out of your wallet, it rolls the reels, pays
// what they pay. Here they're drawn: a cabinet with a marquee and chasing bulbs, three reels behind glass that spin and
// stop where the server said, a lever that's pulled, lights and sounds for a win. Everyone in the lobby sees every
// spin (the server's 'slt.spin' to the whole lobby). The cash box only answers a Developer (its prompt only shows for
// one): the tray slides out, the money pours into a sack, a counter runs up, and it's paid into their wallet.

import { h, toast } from '../../js/core/ui.js';
import { net, store } from '../../js/core/net.js';
import { sound } from '../../js/core/sound.js';

const PI = Math.PI;
const FONT = 'Fredoka, Nunito, system-ui, sans-serif, "Noto Color Emoji"';
const MACHINES = [{ x: -7.3, z: 7.6 }, { x: -6.35, z: 7.6 }]; // (the server's own list: Casino.MACHINES)
const CASHBOX = { x: -8.15, z: 7.75 };
const SYMBOLS = ['🍒', '🍋', '🔔', '⭐', '7️⃣', '💎']; // (cherry, lemon, bell, star, seven, diamond: Casino.SYMBOLS)
const BETS = [10, 50, 250];
const SPIN = [0.9, 1.15, 1.4]; // s each reel spins before it stops

sound.define('slotlever', (tone, noise) => { noise({ dur: 0.12, gain: 0.18, filterFrom: 2400, filterTo: 600 }); tone({ freq: 180, type: 'square', dur: 0.06, gain: 0.08, slideTo: 90, delay: 0.1 }); });
sound.define('slotspin', (tone) => { for (let i = 0; i < 12; i++) tone({ freq: 900 + (i % 3) * 120, type: 'square', dur: 0.03, gain: 0.04, delay: i * 0.09 }); });
sound.define('slotstop', (tone, noise) => { noise({ dur: 0.05, gain: 0.12, filterFrom: 3000, filterTo: 800 }); tone({ freq: 320, type: 'triangle', dur: 0.06, gain: 0.08 }); });
sound.define('slotwin', (tone) => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.2, gain: 0.12, delay: i * 0.08 })); });
sound.define('slotbig', (tone) => { for (let r = 0; r < 3; r++) [784, 988, 1175, 1568].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.16, gain: 0.12, delay: r * 0.4 + i * 0.07 })); });
sound.define('cashpour', (tone, noise) => { for (let i = 0; i < 16; i++) { tone({ freq: 2200 + (i % 4) * 330, type: 'sine', dur: 0.05, gain: 0.05, delay: i * 0.07 }); noise({ dur: 0.04, gain: 0.04, filterFrom: 6000, filterTo: 2500, delay: i * 0.07 + 0.02 }); } });

function reelTexture(T) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff8ea'; g.fillRect(0, 0, 768, 128);
  SYMBOLS.forEach((s, i) => {
    g.save();
    g.translate(i * 128 + 64, 64);
    g.rotate(-PI / 2); // (the reel turns it a quarter clockwise: drawn the other way, it stands up)
    g.font = `84px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000';
    g.fillText(s, 0, 6);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(i * 128, 0, 3, 128);
  });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

export function buildSlots(ctx) {
  const { T, room, kit, stage } = ctx;
  const sync = stage.sync;
  const lit = (o) => { stage.light.adopt(o); return o; };
  const reelTex = reelTexture(T);
  const reelMat = new T.MeshStandardMaterial({ map: reelTex, roughness: 0.5 });
  const bulbMats = [0xffd34d, 0xff4d6a, 0x4dd8ff].map((c) => new T.MeshBasicMaterial({ color: c }));
  const mats = new Map();
  const mat = (c, o = {}) => {
    const k = `${c}:${o.metal || 0}:${o.basic ? 1 : 0}`;
    if (!mats.has(k)) mats.set(k, o.basic ? new T.MeshBasicMaterial({ color: c }) : new T.MeshStandardMaterial({ color: c, roughness: o.metal ? 0.3 : 0.6, metalness: o.metal || 0 }));
    return mats.get(k);
  };
  // each piece is built facing -x (local) in its own group, then the group is turned to face the room (north, -z)
  const FACE = -PI / 2;
  const group = (x, z) => { const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = FACE; room.group.add(g); return g; };
  const box = (g, w, hh, d, c, x, y, z, o = {}) => { const m = lit(new T.Mesh(new T.BoxGeometry(w, hh, d), mat(c, o))); m.position.set(x, y, z); g.add(m); return m; };
  const machines = MACHINES.map((at, mi) => makeMachine(at, mi));
  const cash = makeCashBox();
  let house = null;
  let busy = false;

  function makeMachine(at, mi) {
    const { x, z } = at;
    const g = group(x, z);
    const BODY = mi ? 0x8a1430 : 0x1b3c8c;
    const GOLD = 0xd9a441;
    box(g, 0.7, 0.9, 0.8, BODY, 0, 0.45, 0); // base
    box(g, 0.76, 0.06, 0.84, GOLD, -0.02, 0.93, 0, { metal: 0.6 }); // ledge
    box(g, 0.5, 0.95, 0.78, BODY, 0.1, 1.42, 0); // head
    box(g, 0.04, 0.41, 0.78, BODY, -0.33, 1.155, 0); // the face round the reel window
    box(g, 0.04, 0.3, 0.78, BODY, -0.33, 1.75, 0);
    for (const s of [-1, 1]) box(g, 0.04, 0.24, 0.1, BODY, -0.33, 1.48, s * 0.34);
    box(g, 0.02, 0.26, 0.6, 0x0c0c10, -0.15, 1.48, 0); // the dark behind the reels
    for (const s of [-1, 1]) box(g, 0.04, 0.95, 0.05, GOLD, -0.36, 1.42, s * 0.39, { metal: 0.6 }); // gold trim
    box(g, 0.05, 0.03, 0.62, GOLD, -0.36, 1.61, 0, { metal: 0.6 }); box(g, 0.05, 0.03, 0.62, GOLD, -0.36, 1.35, 0, { metal: 0.6 });
    box(g, 0.62, 0.3, 0.84, 0x14141a, 0, 2.05, 0); // marquee box
    box(g, 0.06, 0.12, 0.5, 0x101010, -0.37, 0.7, 0); // coin tray
    for (const s of [-1, 0, 1]) box(g, 0.08, 0.03, 0.1, s ? 0xffd34d : 0xe8162e, -0.25, 0.975, s * 0.15 + 0.05);
    room.solid(x - 0.42, 0, z - 0.42, x + 0.42, 2.3, z + 0.42);
    ctx.glow({ at: [x, 1.7, z - 0.9], color: mi ? '#ff4d8a' : '#4db8ff', power: 0.35, range: 2.6 });
    const sign = kit.panel(0.8, 0.24, kit.texture(512, 154, (c, w, hh) => {
      c.fillStyle = mi ? '#3a0716' : '#081a40'; c.fillRect(0, 0, w, hh);
      c.font = `700 58px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#ffd34d'; c.fillText(mi ? '💎 DIAMOND 7s' : '🍒 LUCKY SLOTS', w / 2, hh / 2 + 4);
    }));
    sign.position.set(-0.315, 2.05, 0); sign.rotation.y = -PI / 2; g.add(sign);
    const bulbs = [];
    for (let i = 0; i < 14; i++) {
      const u = Math.floor(i / 2) / 6;
      const b = new T.Mesh(new T.SphereGeometry(0.02, 6, 5), bulbMats[i % 3]);
      b.position.set(-0.32, i % 2 ? 2.18 : 1.92, -0.38 + u * 0.76);
      g.add(b); bulbs.push(b);
    }
    const reels = [];
    for (let k = 0; k < 3; k++) {
      const holder = new T.Group(); holder.position.set(-0.22, 1.48, -0.18 + k * 0.18); holder.rotation.x = PI / 2; g.add(holder);
      const reel = lit(new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.15, 30, 1, true), reelMat));
      holder.add(reel);
      const R = { reel, from: 0, to: 0, t0: 0, dur: 0, spinning: false };
      reel.rotation.y = (3 * PI) / 2 - ((k * 2 + 0.5) / 6) * PI * 2;
      reels.push(R);
    }
    const glass = new T.Mesh(new T.PlaneGeometry(0.58, 0.24), new T.MeshPhysicalMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, depthWrite: false }));
    glass.position.set(-0.355, 1.48, 0); glass.rotation.y = -PI / 2; g.add(glass);
    const payline = new T.Mesh(new T.PlaneGeometry(0.58, 0.008), new T.MeshBasicMaterial({ color: 0xff3a4a }));
    payline.position.set(-0.358, 1.48, 0); payline.rotation.y = -PI / 2; g.add(payline);
    const lamp = new T.Mesh(new T.SphereGeometry(0.07, 14, 10), new T.MeshBasicMaterial({ color: 0x441010 }));
    lamp.position.set(0.05, 2.27, 0); g.add(lamp);
    const lever = new T.Group(); lever.position.set(0, 1.25, 0.43); g.add(lever);
    const arm = lit(new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.42, 10), mat(0xc8ced6, { metal: 0.9 })));
    arm.position.y = 0.21; lever.add(arm);
    const knob = lit(new T.Mesh(new T.SphereGeometry(0.05, 14, 10), mat(0xe8162e)));
    knob.position.y = 0.43; lever.add(knob);
    const hub = lit(new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.05, 14), mat(0x2a2c30, { metal: 0.7 })));
    hub.rotation.x = PI / 2; lever.add(hub);
    const M = { at, mi, g, bulbs, reels, lamp, lever, pull: -1, winT: -1, win: 0, bet: 0 };
    room.spot({ x, y: 1.2, z: z - 0.6, r: 1.5, label: () => `🎰 Play the slots ($${BETS.join(' / $')})`, use: () => openMachine(M) });
    return M;
  }

  function makeCashBox() {
    const { x, z } = CASHBOX;
    const g = group(x, z);
    box(g, 0.3, 0.36, 0.44, 0x3a3f46, 0.1, 1.1, 0, { metal: 0.5 }); // the safe on the wall
    box(g, 0.02, 0.3, 0.38, 0x23272c, -0.055, 1.12, 0);
    box(g, 0.32, 0.05, 0.48, 0xd9a441, 0.09, 0.9, 0, { metal: 0.6 });
    room.solid(x - 0.24, 0.85, z - 0.07, x + 0.24, 1.3, z + 0.27);
    const dial = lit(new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.02, 20), mat(0xd9a441, { metal: 0.9 })));
    dial.rotation.z = PI / 2; dial.position.set(-0.07, 1.18, 0.09); g.add(dial);
    const tray = box(g, 0.28, 0.06, 0.3, 0x8a9098, 0.08, 0.97, -0.03, { metal: 0.8 });
    const label = kit.panel(0.3, 0.08, kit.texture(256, 64, (c, w, hh) => { c.fillStyle = '#1a1a1a'; c.fillRect(0, 0, w, hh); c.fillStyle = '#ffd34d'; c.font = `700 36px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🏦 HOUSE', w / 2, hh / 2 + 2); }));
    label.position.set(-0.068, 1.235, -0.06); label.rotation.y = -PI / 2; g.add(label);
    const sack = new T.Group(); sack.visible = false; g.add(sack);
    const cloth = mat(0x8a6a3a);
    const body = lit(new T.Mesh(new T.SphereGeometry(0.16, 16, 12), cloth)); body.scale.set(1, 1.1, 1); body.position.y = 0.16; sack.add(body);
    const neck = lit(new T.Mesh(new T.CylinderGeometry(0.05, 0.09, 0.08, 12), cloth)); neck.position.y = 0.34; sack.add(neck);
    const tie = lit(new T.Mesh(new T.TorusGeometry(0.055, 0.012, 6, 14), mat(0xd9a441, { metal: 0.6 }))); tie.rotation.x = PI / 2; tie.position.y = 0.33; sack.add(tie);
    const tag = kit.panel(0.18, 0.18, kit.texture(64, 64, (c) => { c.font = `48px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('💰', 32, 36); }), { clear: true });
    tag.position.set(-0.17, 0.18, 0); tag.rotation.y = -PI / 2; sack.add(tag);
    sack.position.set(-0.5, 0, 0);
    const coinMat = new T.MeshStandardMaterial({ color: 0xffcf3a, metalness: 0.9, roughness: 0.25, emissive: 0x3a2800 });
    const billMat = new T.MeshStandardMaterial({ color: 0x5fbf6a, roughness: 0.7, side: T.DoubleSide });
    const coinGeo = new T.CylinderGeometry(0.018, 0.018, 0.005, 12); const billGeo = new T.PlaneGeometry(0.09, 0.045); // (shared by every coin and note; pooled meshes)
    const B = { g, tray, sack, coinMat, billMat, coinGeo, billGeo, flying: [], spare: { coin: [], bill: [] }, t: -1, n: 0, mine: false };
    room.spot({
      x, y: 1.1, z: z - 0.45, r: 1.4,
      label: () => (house == null ? '🏦 The house cash box' : house > 0 ? `💰 Collect $${house.toLocaleString()}` : '🏦 The cash box is empty'),
      when: () => Boolean(store.state.developer) && B.t < 0,
      use: () => collect(),
    });
    return B;
  }

  // ------------------------------------------------------------ playing
  function openMachine(M) {
    const p = store.state.profile;
    if (!p || !p.account) { toast('Sign in to an account to play the slots.', 'info'); return; }
    const money = h('b', `$${((store.state.wallet && store.state.wallet.money) || 0).toLocaleString()}`);
    const result = h('p.hint', 'Pick a bet. Three of a kind pays (💎 ×50, 7️⃣ ×20, ⭐ ×10, 🔔 ×5, 🍋 ×3, 🍒 ×2); two cherries on the left give your bet back.');
    const offW = store.on('wallet', () => { money.textContent = `$${((store.state.wallet && store.state.wallet.money) || 0).toLocaleString()}`; });
    const go = async (bet, btns) => {
      if (busy) return;
      busy = true; btns.forEach((b) => { b.disabled = true; });
      result.textContent = '🎰 Spinning…';
      const res = await net.request('slot:spin', { m: M.mi, bet }, 5000);
      if (!res || !res.ok) { busy = false; btns.forEach((b) => { b.disabled = false; }); result.textContent = (res && res.error) || 'That didn\'t work.'; return; }
      setTimeout(() => {
        busy = false; btns.forEach((b) => { b.disabled = false; });
        const show = res.reels.map((i) => SYMBOLS[i]).join(' ');
        result.textContent = res.win > 0 ? `${show}  ·  🎉 You won $${res.win.toLocaleString()}!` : `${show}  ·  No luck. Again?`;
      }, SPIN[2] * 1000 + 150);
    };
    const btns = [];
    for (const b of BETS) btns.push(h('button.btn.btn-go', { type: 'button', onclick: () => go(b, btns) }, `Spin $${b}`));
    stage.controls.unlock();
    stage.overlay.open({
      title: M.mi ? '💎 Diamond 7s' : '🍒 Lucky Slots',
      body: h('div.form-grid', h('div.row', h('span.grow', 'Your money: ', money)), h('div.row', ...btns), result,
        h('p.hint', 'The house keeps about a tenth of everything bet, over time (it pays back about 90%). Play for fun.')),
      onClose: () => offW(),
    });
  }

  // a spin (anyone's, the server's word): the lever, then the reels stop one by one where it said
  stage.onDispose(sync.on('slt.spin', (d) => {
    const M = machines[d && d.m];
    if (!M || !Array.isArray(d.r) || d.r.length !== 3) return;
    const now = sync.now();
    M.pull = now; M.win = d.w || 0; M.winT = -1; M.bet = d.b || 0;
    d.r.forEach((sym, k) => {
      const R = M.reels[k];
      const want = (3 * PI) / 2 - ((Number(sym) + 0.5) / 6) * PI * 2;
      const cur = R.reel.rotation.y;
      let to = want; while (to < cur + PI * 4) to += PI * 2; // (a few whole turns, then its symbol on the line)
      Object.assign(R, { from: cur, to, t0: now + 0.18, dur: SPIN[k], spinning: true, stopped: false });
    });
    if (near(M)) { sound.play('slotlever'); setTimeout(() => sound.play('slotspin'), 180); }
  }));

  const near = (M) => Math.hypot(stage.player.x - M.at.x, stage.player.z - M.at.z) < 10;

  // ------------------------------------------------------------ the house
  const askHouse = async () => {
    if (!store.state.developer) { house = null; return; }
    const res = await net.request('slot:state', {}, 4000);
    house = res && res.ok && typeof res.house === 'number' ? res.house : null;
  };
  askHouse();
  const offHouse = net.on('slot:house', (d) => { if (d && typeof d.house === 'number') house = d.house; });
  stage.onDispose(() => { if (typeof offHouse === 'function') offHouse(); });
  stage.onDispose(store.on('developer', askHouse));

  async function collect() {
    if (!store.state.developer || cash.t >= 0) return;
    const res = await net.request('slot:collect', {}, 6000);
    if (!res || !res.ok) { toast((res && res.error) || 'That didn\'t work.', 'error'); return; }
    if (!res.amount) { toast('The cash box is empty.', 'info'); house = 0; return; }
    house = 0;
    cash.mine = true;
  }

  // the cash box opening (anyone's, the server's word): the tray out, money pouring into the sack, a counter up
  stage.onDispose(sync.on('slt.cash', (d, from) => {
    const n = Math.max(0, Math.round(Number(d && d.n) || 0));
    cash.t = 0; cash.n = n; cash.counted = 0;
    cash.sack.visible = true; cash.sack.scale.setScalar(0.2);
    if (!from && cash.mine) counter(n);
    else if (from) toast(`💰 ${from.name || 'A Developer'} emptied the slots' cash box`, 'info', 2400);
    if (Math.hypot(stage.player.x - CASHBOX.x, stage.player.z - CASHBOX.z) < 12) sound.play('cashpour');
  }));

  function counter(n) {
    const el = h('div', { style: { position: 'fixed', left: '50%', top: '30%', transform: 'translate(-50%,-50%)', zIndex: '50', padding: '14px 26px', borderRadius: '16px', background: 'rgba(10,20,12,0.85)', color: '#ffd34d', font: `700 44px ${FONT}`, textShadow: '0 2px 12px rgba(255,200,60,0.6)', pointerEvents: 'none', transition: 'opacity 0.5s' } }, '💰 $0');
    document.body.append(el);
    const t0 = performance.now(); const dur = 1800;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      el.textContent = `💰 $${Math.round(n * (1 - Math.pow(1 - k, 3))).toLocaleString()}`;
      if (k < 1) requestAnimationFrame(step);
      else { el.textContent = `💰 +$${n.toLocaleString()} to your wallet`; setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 600); }, 1400); sound.play('slotwin'); }
    };
    requestAnimationFrame(step);
    stage.onDispose(() => el.remove());
  }

  // ------------------------------------------------------------ every frame
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    const now = sync.now();
    for (const M of machines) {
      // the bulbs chase (fast while it spins, wild on a win)
      const spinning = M.reels.some((R) => R.spinning);
      const rate = M.winT >= 0 ? 16 : spinning ? 9 : 3;
      const turn = Math.floor(time * rate);
      M.bulbs.forEach((b, i) => { b.visible = (i + turn) % 3 !== 0; });
      // the lever: down and back up
      if (M.pull >= 0) {
        const k = (now - M.pull) / 0.45;
        M.lever.rotation.z = k >= 1 ? 0 : Math.sin(Math.min(1, k) * PI) * 1.1;
        if (k >= 1) M.pull = -1;
      }
      for (const R of M.reels) {
        if (!R.spinning) continue;
        const k = (now - R.t0) / R.dur;
        if (k <= 0) continue;
        const e = k >= 1 ? 1 : 1 - Math.pow(1 - k, 3);
        R.reel.rotation.y = R.from + (R.to - R.from) * e;
        if (k >= 1) { R.spinning = false; R.reel.rotation.y = R.to % (PI * 2); if (near(M)) sound.play('slotstop'); }
      }
      if (!spinning && M.win > 0 && M.winT < 0 && M.reels.every((R) => !R.spinning) && M.pull < 0) {
        M.winT = now;
        if (near(M)) sound.play(M.win >= M.bet * 10 ? 'slotbig' : 'slotwin');
      }
      if (M.winT >= 0) {
        const k = now - M.winT;
        M.lamp.material.color.setHex(Math.floor(k * 8) % 2 ? 0xffe040 : 0xff3030);
        if (k > (M.win >= M.bet * 10 ? 4 : 2)) { M.winT = -1; M.win = 0; M.lamp.material.color.setHex(0x441010); }
      }
    }
    // the cash box: the tray slides out, coins and notes pour into the sack, it fills, and it all goes away
    if (cash.t >= 0) {
      cash.t += dt;
      const t = cash.t;
      cash.tray.position.x = 0.08 - Math.min(1, t / 0.5) * 0.22 * (t < 3.2 ? 1 : Math.max(0, 1 - (t - 3.2) / 0.5));
      cash.sack.scale.setScalar(Math.min(1, 0.2 + t * 0.4));
      if (t > 0.5 && t < 2.6 && Math.random() < 0.7) {
        const bill = Math.random() < 0.35;
        const kind = bill ? 'bill' : 'coin';
        const m = cash.spare[kind].pop() || new T.Mesh(bill ? cash.billGeo : cash.coinGeo, bill ? cash.billMat : cash.coinMat);
        m.userData.kind = kind; m.rotation.set(0, 0, 0);
        m.position.set(-0.16, 1.02, (Math.random() - 0.5) * 0.15);
        m.userData.v = [-0.6 - Math.random() * 0.4, 0.6 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3];
        m.userData.spin = (Math.random() - 0.5) * 20;
        cash.g.add(m); cash.flying.push(m);
      }
      if (t > 4.2) { cash.t = -1; cash.sack.visible = false; cash.mine = false; cash.tray.position.x = 0.08; }
    }
    for (const m of [...cash.flying]) {
      const v = m.userData.v;
      v[1] -= 9.8 * dt * 0.5;
      m.position.x += v[0] * dt; m.position.y += v[1] * dt; m.position.z += v[2] * dt;
      m.rotation.x += m.userData.spin * dt; m.rotation.z += m.userData.spin * dt * 0.6;
      const sx = cash.sack.position.x; const sz = cash.sack.position.z;
      if (m.position.y < 0.36 && Math.hypot(m.position.x - sx, m.position.z - sz) < 0.2 || m.position.y < 0) {
        cash.g.remove(m); cash.spare[m.userData.kind].push(m); cash.flying.splice(cash.flying.indexOf(m), 1);
      }
    }
  }));
  stage.onDispose(() => { reelTex.dispose(); reelMat.dispose(); for (const m of bulbMats) m.dispose(); cash.coinGeo.dispose(); cash.billGeo.dispose(); cash.coinMat.dispose(); cash.billMat.dispose(); });
}
