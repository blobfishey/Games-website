import { h, clear, toast } from '../../../js/core/ui.js';
import { store } from '../../../js/core/net.js';
import { sound } from '../../../js/core/sound.js';
import { makeGunView, disposeGun } from '../../../games/runfromverity/engine/figures.js';
import { GUNS, ORDER, gunBlocked, gunOutOfSeason, pelletDirs } from '../../../games/runfromverity/engine/guns.js';
import * as AT from '../../../games/runfromverity/engine/attachments.js';
import { effectsOf, gunWith, passOwned } from '../../../games/runfromverity/engine/tree.js';
import { RoomsAudio } from '../../../games/runfromverity/engine/audio.js';
import { PI, FONT } from '../build.js';
import { HEIGHT, WING, LANES, LINE, GUN_AREA } from './plan.js';

const GID = 'runfromverity';
const BEST = 'bullis.range.best';
const ROUND_MS = 30000;
const COUNT_MS = 3000;
const BACK = 3;

class RangeAudio extends RoomsAudio {
  ambience() {}
  songChain() {}
}

const wallet = () => store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false };
const ownedList = () => (wallet().owned && wallet().owned[GID]) || [];
const mine = (id) => Boolean(GUNS[id]) && (GUNS[id].price === 0 || Boolean(wallet().staff) || Boolean(wallet().pass && !GUNS[id].staffOnly) || ownedList().includes(id));
const usable = (id) => mine(id) && !gunBlocked(wallet(), id);
const ownsPart = (gun, slot, part) => AT.priceOf(gun, slot, part) === 0 || Boolean(wallet().staff) || Boolean(wallet().pass) || ownedList().includes(AT.itemId(gun, slot, part));
const skinOn = (id) => Boolean(wallet().skins?.[GID]?.[id]?.on);
const kitOf = (id) => AT.cleanKit(id, wallet().attachments?.[GID]?.[id], (item) => { const f = AT.fromItem(item); return f ? ownsPart(f.gun, f.slot, f.part) : false; });
const statOf = (id, kit) => {
  const fx = { ...effectsOf(wallet().staff ? 'all' : wallet().pass ? passOwned() : ownedList()) };
  fx[`gun.${id}.kit`] = kit;
  return gunWith(GUNS[id], fx);
};

export function buildRange(ctx, { group, host, drawBoard }) {
  const { T, stage, kit, touch } = ctx;
  const sync = stage.sync;
  const { camera, scene, canvas, renderer } = stage.engine;
  const controls = stage.controls;
  const offs = [];
  const targets = [];
  const fx = [];
  const marks = [];
  let audio = null;
  let held = null;
  let trigger = false;
  let pressed = false;
  let aimHeld = false;
  let noLock = false;
  let round = null;
  let last = null;
  let shots = 0;
  let hits = 0;
  let session = 0;
  let boardAt = 0;
  let dead = false;
  let frameAt = 0;
  const flames = new Map();
  const accels = new Map();

  const readBest = () => { try { return JSON.parse(localStorage.getItem(BEST)) || null; } catch { return null; } };
  const soundOn = () => {
    if (!audio) audio = new RangeAudio(sound);
    audio.start();
    if (audio.master) audio.master.gain.value = sound.muted ? 0 : 0.9;
    return audio;
  };

  const tex = (draw) => kit.texture(256, 256, draw);
  const rings = tex((g, w) => {
    ['#f4efe2', '#1f2630', '#2f62b8', '#c8202f', '#ffd23a'].forEach((color, i) => {
      g.fillStyle = color; g.beginPath(); g.arc(w / 2, w / 2, 126 - i * 25.2, 0, PI * 2); g.fill();
    });
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, w / 2, 126, 0, PI * 2); g.stroke();
  });
  const snowman = tex((g) => {
    g.fillStyle = '#f4fbff';
    for (const [y, r] of [[188, 64], [88, 46]]) { g.beginPath(); g.arc(128, y, r, 0, PI * 2); g.fill(); }
    g.fillStyle = '#b8182b'; g.fillRect(86, 126, 84, 18); g.fillRect(148, 130, 18, 50);
    g.fillStyle = '#1c1f26'; g.fillRect(100, 26, 56, 26); g.fillRect(86, 48, 84, 10);
    for (const [x, y] of [[112, 80], [144, 80], [128, 164], [128, 188], [128, 212]]) { g.beginPath(); g.arc(x, y, 6, 0, PI * 2); g.fill(); }
    g.fillStyle = '#ff8b2a'; g.beginPath(); g.moveTo(126, 90); g.lineTo(168, 98); g.lineTo(126, 104); g.fill();
  });
  const disc = new T.MeshLambertMaterial({ color: 0xc7a46b });
  const gold = new T.MeshLambertMaterial({ color: 0xd9a441, emissive: 0x3a2a08 });
  const post = new T.MeshLambertMaterial({ color: 0x4a2a18 });
  const ringMat = new T.MeshLambertMaterial({ map: rings, transparent: true, emissive: 0x555555, emissiveMap: rings });
  const snowMat = new T.MeshLambertMaterial({ map: snowman, transparent: true, alphaTest: 0.5, emissive: 0x555555, emissiveMap: snowman });

  function target({ x, y, z, r, kind, mult, move = null }) {
    const root = new T.Group();
    root.position.set(x, y - r, z);
    const flip = new T.Group();
    root.add(flip);
    const t = { i: targets.length, x, y, z, r, kind, mult, move, root, flip, down: 0, swing: 0, angle: 0, z0: z, parts: [] };
    if (kind === 'snowman') {
      const face = new T.Mesh(new T.PlaneGeometry(r * 2, r * 2), snowMat);
      face.rotation.y = PI / 2;
      face.position.y = r;
      flip.add(face);
      t.parts = [{ dy: r * 0.31, r: r * 0.36, pts: 15 }, { dy: -r * 0.47, r: r * 0.5, pts: 6 }];
    } else {
      const back = new T.Mesh(new T.CylinderGeometry(r + 0.025, r + 0.025, 0.06, 24), kind === 'gong' ? gold : disc);
      back.rotation.z = PI / 2;
      back.position.set(-0.035, r, 0);
      flip.add(back);
      if (kind === 'gong') {
        const boss = new T.Mesh(new T.SphereGeometry(r * 0.35, 12, 8), gold);
        boss.position.y = r;
        boss.scale.x = 0.35;
        flip.add(boss);
      } else {
        const face = new T.Mesh(new T.CircleGeometry(r, 28), ringMat);
        face.rotation.y = PI / 2;
        face.position.y = r;
        flip.add(face);
      }
    }
    const foot = y - r;
    const leg = new T.Mesh(new T.BoxGeometry(0.06, Math.max(0.06, foot - (move ? 0.62 : 0.3)), 0.06), post);
    leg.position.y = -leg.geometry.parameters.height / 2;
    root.add(leg);
    group.add(root);
    targets.push(t);
    return t;
  }

  target({ x: -10, y: 1.45, z: LANES[0] - 0.8, r: 0.38, kind: 'bull', mult: 1 });
  target({ x: -10, y: 1.45, z: LANES[0] + 0.8, r: 0.38, kind: 'bull', mult: 1 });
  target({ x: -15, y: 1.55, z: LANES[0], r: 0.45, kind: 'bull', mult: 1.5 });
  target({ x: -12.55, y: 1.5, z: LANES[1], r: 0.36, kind: 'bull', mult: 2, move: { amp: 1.25, speed: 1.1, phase: 0 } });
  target({ x: -17.5, y: 1.9, z: LANES[1], r: 0.42, kind: 'bull', mult: 2 });
  target({ x: -10, y: 1.15, z: LANES[2] - 0.75, r: 0.55, kind: 'snowman', mult: 1 });
  target({ x: -12.55, y: 1.35, z: LANES[2], r: 0.3, kind: 'bull', mult: 2, move: { amp: 1.3, speed: 1.9, phase: 2 } });
  target({ x: -15, y: 1.15, z: LANES[2] + 0.75, r: 0.55, kind: 'snowman', mult: 1.5 });
  target({ x: -10, y: 1.4, z: LANES[3], r: 0.42, kind: 'bull', mult: 1 });
  target({ x: -15, y: 1.6, z: LANES[3] - 0.9, r: 0.3, kind: 'bull', mult: 2 });
  target({ x: -18.9, y: 1.9, z: LANES[3] + 0.5, r: 0.28, kind: 'gong', mult: 1 });

  const dot = kit.texture(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,0.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const sprite = (color, additive = true) => new T.SpriteMaterial({ map: dot, color, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending });
  const tracerGeo = new T.CylinderGeometry(0.008, 0.008, 1, 5);
  const markGeo = new T.CircleGeometry(0.022, 8);
  const markMat = new T.MeshBasicMaterial({ color: 0x160b06 });
  const fxGroup = new T.Group();
  scene.add(fxGroup);
  const UP = new T.Vector3(0, 1, 0);
  const V = () => new T.Vector3();

  const laserDot = new T.Sprite(sprite(0xff2a2a));
  laserDot.scale.setScalar(0.07);
  laserDot.visible = false;
  fxGroup.add(laserDot);

  function puff(at, color, size, life, vel = null, grow = 0, additive = true) {
    if (fx.length > 160) return;
    const s = new T.Sprite(sprite(color, additive));
    s.position.copy(at);
    s.scale.setScalar(size);
    fxGroup.add(s);
    fx.push({ m: s, t: 0, life, vel, grow, size });
  }
  function sparks(at, n, color = 0xffd9a0) {
    for (let i = 0; i < n; i++) puff(at, color, 0.04 + Math.random() * 0.05, 0.2 + Math.random() * 0.25, new T.Vector3((Math.random() - 0.3) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3));
  }
  function streak(from, to, color, width = 1, life = 0.07) {
    const d = to.clone().sub(from);
    const len = d.length();
    if (len < 0.3) return;
    const m = new T.Mesh(tracerGeo, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }));
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(len));
    m.scale.set(width, len, width);
    fxGroup.add(m);
    fx.push({ m, t: 0, life, fade: true });
  }

  function popText(at, text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.font = `800 60px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(20,10,5,0.85)'; g.strokeText(text, 128, 50);
    g.fillStyle = color; g.fillText(text, 128, 50);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false }));
    s.position.copy(at);
    s.position.x += 0.2;
    const k = 0.035 * Math.max(6, at.distanceTo(camera.position));
    s.scale.set(k * 2.6, k, 1);
    fxGroup.add(s);
    fx.push({ m: s, t: 0, life: 0.8, vel: new T.Vector3(0, 0.6, 0), steady: true, own: true });
  }

  const marker = h('div.wing-marker', h('i'), h('i'), h('i'), h('i'));
  function flash(bull) {
    marker.classList.remove('on', 'bull');
    void marker.offsetWidth;
    marker.classList.add('on');
    if (bull) marker.classList.add('bull');
    if (audio) audio.marker(bull);
  }

  const counting = () => round && Date.now() >= round.at && Date.now() < round.at + ROUND_MS;
  const nums = (a) => Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every((n) => typeof n === 'number' && Number.isFinite(n));
  const inside = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const spot = (a) => (nums(a) ? V().set(inside(a[0], WING.west, WING.east), inside(a[1], 0, HEIGHT + 2), inside(a[2], WING.north, WING.south)) : null);
  const where = (at) => [at.x, at.y, at.z];
  const heard = () => (dead || performance.now() - frameAt > 400 ? null : soundOn());
  const pitchOf = (d) => Math.asin(Math.max(-1, Math.min(1, d.y)));
  function award(t, at, pts, bull) {
    sync.emit('rng.pop', { p: where(at), v: pts, b: bull ? 1 : 0 });
    hits += 1;
    session += pts;
    if (counting()) { round.score += pts; round.hits += 1; }
    popText(at, `+${pts}`, bull ? '#ffd23a' : '#fff6e6');
    flash(bull);
    boardAt = 0;
  }

  function knock(t, age = -1) {
    const remote = age >= 0;
    if (t.kind === 'gong') {
      t.swing = Math.max(0, 1 - Math.max(0, age) * 0.6);
      if (!remote) sync.set(`rng.t${t.i}`, sync.now(), { ttl: 2 });
      return;
    }
    if (t.down) return;
    t.down = remote ? 1.4 - age : 1.4;
    if (!remote) sync.set(`rng.t${t.i}`, sync.now(), { ttl: 2 });
  }

  function hole(t, ry, rz) {
    if (marks.length > 36) marks.shift().removeFromParent();
    const mark = new T.Mesh(markGeo, markMat);
    mark.rotation.y = PI / 2;
    mark.position.set(0.012, ry, rz);
    t.flip.add(mark);
    marks.push(mark);
  }

  function strike(t, at, scale = 1) {
    let pts;
    let bull = false;
    if (t.kind === 'gong') {
      pts = 25;
      bull = true;
      if (audio) { audio.tone({ type: 'triangle', freq: 660, gain: 0.14, dur: 1.1 }); audio.tone({ freq: 990, gain: 0.07, dur: 0.9 }); }
    } else if (t.kind === 'snowman') {
      const head = at.y > t.root.position.y + t.r;
      pts = Math.round((head ? 15 : 6) * t.mult);
      bull = head;
    } else {
      const d = Math.hypot(at.y - t.y, at.z - t.z) / t.r;
      pts = Math.round((d < 0.2 ? 10 : d < 0.4 ? 8 : d < 0.6 ? 6 : d < 0.8 ? 4 : 2) * t.mult);
      bull = d < 0.2;
    }
    award(t, at, Math.max(1, Math.round(pts * scale)), bull);
    hole(t, at.y - t.root.position.y, at.z - t.root.position.z);
    knock(t);
  }

  function wallT(o, d, far = 60) {
    let t = far;
    const box = [[WING.west + 0.66, WING.east], [0, HEIGHT], [WING.north + 0.02, WING.south]];
    const from = [o.x, o.y, o.z];
    const dir = [d.x, d.y, d.z];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dir[i]) < 1e-6) continue;
      const k = ((dir[i] > 0 ? box[i][1] : box[i][0]) - from[i]) / dir[i];
      if (k >= 0 && k < t) t = k;
    }
    return t;
  }

  function cast(o, d, far = 60) {
    let best = wallT(o, d, far);
    let hit = null;
    if (d.x < -1e-4) {
      for (const t of targets) {
        if (t.down) continue;
        const k = (t.x - o.x) / d.x;
        if (k <= 0 || k >= best) continue;
        const y = o.y + d.y * k;
        const z = o.z + d.z * k;
        const inside = t.kind === 'snowman'
          ? t.parts.some((p) => Math.hypot(y - (t.y + p.dy), z - t.z) <= p.r)
          : Math.hypot(y - t.y, z - t.z) <= t.r;
        if (inside) { best = k; hit = t; }
      }
    }
    return { at: o.clone().addScaledVector(d, best), target: hit, t: best };
  }

  function aimDir(spread) {
    const d = V().set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (spread <= 0) return d;
    const side = V().set(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = V().set(0, 1, 0).applyQuaternion(camera.quaternion);
    const a = Math.random() * PI * 2;
    const r = Math.sqrt(Math.random()) * spread;
    return d.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
  }

  function muzzle() {
    if (!held) return camera.position.clone();
    held.view.root.updateWorldMatrix(true, true);
    return held.view.rifle.muzzle.getWorldPosition(V());
  }

  const hudName = h('b');
  const hudAmmo = h('span.wing-ammo');
  const hudRound = h('div.wing-round');
  const scope = h('div.wing-scope');
  const press = (cls, label, down, up) => h(`button.wing-btn.${cls}`, {
    type: 'button',
    'aria-label': label,
    onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); soundOn(); down(); },
    onpointerup: (e) => { e.stopPropagation(); if (up) up(); },
    onpointercancel: () => { if (up) up(); },
  }, label);
  const aimButton = press('aim', 'Aim', () => { aimHeld = !aimHeld; aimButton.classList.toggle('on', aimHeld); });
  const buttons = h('div.wing-buttons',
    press('fire', 'Fire', () => { trigger = true; pressed = true; }, () => { trigger = false; }),
    aimButton,
    press('reload', 'Reload', () => reload()),
    press('away', 'Put away', () => holster()));
  const hud = h('div.wing-hud',
    scope,
    h('div.wing-cross'),
    marker,
    hudRound,
    h('div.wing-gun', hudName, hudAmmo, !touch && h('small', 'Click fire · right click aim · R reload · Q put away')));
  if (touch) hud.append(buttons);
  host.append(hud);
  hud.hidden = true;

  function hudPaint() {
    if (!held) return;
    const g = held.stat;
    hudName.textContent = g.name;
    hudAmmo.textContent = g.mode === 'accel' ? accelText(g) : g.mag == null ? '∞' : held.reload ? 'Reloading…' : `${held.ammo} / ${g.mag}`;
  }

  let sinking = null;
  const wide = () => (camera.aspect < 1 ? 84 : 72);

  function zoom(fov) {
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function drop(view) {
    camera.remove(view.root);
    const gun = view.rifle;
    view.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    disposeGun(gun);
    camera.near = 0.08;
    camera.updateProjectionMatrix();
    if (!camera.children.length) camera.removeFromParent();
  }

  function settle() {
    if (!sinking) return;
    const { view } = sinking;
    sinking = null;
    zoom(wide());
    drop(view);
  }

  function lowering(view, e) {
    view.root.position.y = -0.42 * e;
    view.root.rotation.x = -0.8 * e;
  }

  function strip(slow = false) {
    settle();
    if (!held) return;
    if (held.loop) held.loop.stop();
    accelStop(false);
    if (audio) audio.spin(false);
    const view = held.view;
    held = null;
    if (!slow) { drop(view); return; }
    view.root.visible = true;
    sinking = { view, t: 0, fov: camera.fov };
  }

  function holster() {
    if (!held) return;
    sync.me('held.gun', null);
    strip(true);
    trigger = false; pressed = false; aimHeld = false;
    aimButton.classList.remove('on');
    hud.hidden = true;
    host.classList.remove('wing-armed');
    controls.look.scale = 1;
    laserDot.visible = false;
    round = null;
    boardAt = 0;
  }

  function lift(view) {
    view.root.traverse((o) => {
      const m = o.material;
      if (!o.isMesh || !m || !m.isMeshStandardMaterial || m.userData.lifted) return;
      m.userData.lifted = true;
      m.metalness = Math.min(m.metalness, 0.35);
      m.emissive.copy(m.color).multiplyScalar(0.16);
      if (m.map) m.emissiveMap = m.map;
    });
  }

  function give(id) {
    if (!usable(id)) { toast(gunOutOfSeason(id) ? 'The Accelerator is winter only.' : gunBlocked(wallet(), id) ? 'That gun is unavailable right now.' : 'That gun isn\'t yours yet.', 'warn'); return false; }
    strip();
    const gunKit = kitOf(id);
    const stat = statOf(id, gunKit);
    let view;
    try {
      view = makeGunView(T, null, id, gunKit, (gid) => skinOn(gid));
    } catch (err) {
      console.warn('range gun', id, err);
      toast('That gun didn\'t load.', 'error');
      return false;
    }
    lift(view);
    stage.hands.cancel();
    scene.add(camera);
    camera.add(view.root);
    lowering(view, 1);
    camera.near = 0.03;
    camera.updateProjectionMatrix();
    sync.me('held.gun', id);
    held = { id, stat, view, ammo: stat.mag, reload: 0, shotAt: 0, sentAt: 0, flameSent: 0, ads: 0, kick: 0, recoil: 0, bloom: 0, spin: 0, wind: 0, loop: null, flameAt: 0, paintAt: 0, raise: 0 };
    hud.hidden = false;
    host.classList.add('wing-armed');
    soundOn().reloadGun(id);
    hudPaint();
    return true;
  }

  const inArea = () => {
    const p = stage.player;
    return p.x > GUN_AREA.x0 && p.x < GUN_AREA.x1 && p.z > GUN_AREA.z0 && p.z < GUN_AREA.z1;
  };

  let chosen = null;
  const preferred = () => {
    if (chosen && usable(chosen)) return chosen;
    const w = wallet().equip?.[GID];
    return w && usable(w) ? w : 'carbine';
  };

  function menu() {
    const w = wallet();
    stage.overlay.open({
      title: '🔫 The gun rack',
      body: h('div.hub-menu',
        h('p.muted', 'Any gun you own, with its parts and skin, just as you take it into a round. Targets only, no money.'),
        h('div.wing-guns', ...ORDER.filter((id) => (!GUNS[id].staffOnly || w.staff) && !gunOutOfSeason(id)).map((id) => h(`button.btn.wing-pick${held && held.id === id ? '.btn-go' : ''}`, {
          type: 'button',
          disabled: !usable(id),
          onclick: () => { stage.overlay.close(); if (give(id)) chosen = id; },
        }, `${usable(id) ? GUNS[id].icon : gunBlocked(w, id) ? '⛔' : '🔒'} ${GUNS[id].name}`))),
        held && h('button.btn.btn-ghost', { type: 'button', onclick: () => { stage.overlay.close(); holster(); } }, 'Put the gun away')),
    });
  }

  function reload() {
    if (!held) return;
    const g = held.stat;
    if (g.mag == null || held.reload || held.ammo >= g.mag) return;
    held.reload = Date.now() + g.reloadMs;
    soundOn().reloadGun(held.id);
    hudPaint();
  }

  function blast(at, radius, remote = false) {
    sparks(at, 26, 0xffb060);
    for (let i = 0; i < 9; i++) puff(at.clone().add(V().set((Math.random() - 0.5) * 1.4, Math.random() * 1.2, (Math.random() - 0.5) * 1.4)), i % 2 ? 0xff8a2a : 0x6a5a50, 0.5, 0.6, null, 2.4, i % 2 === 1);
    if (remote) return;
    for (const t of targets) {
      if (t.down) continue;
      const c = new T.Vector3(t.x, t.y, t.z);
      if (c.distanceTo(at) > radius) continue;
      award(t, c, Math.round(8 * t.mult), false);
      knock(t);
    }
  }

  const later = [];

  function orbital(from, at, radius, delayMs, remote) {
    streak(from, at, 0x40e0ff, 2.4, 0.3);
    later.push({ at: Date.now() + delayMs, fn: () => {
      for (let i = 0; i < 7; i++) {
        const x = at.x + (i ? (Math.random() - 0.5) * 3 : 0);
        const z = at.z + (i ? (Math.random() - 0.5) * 3 : 0);
        streak(new T.Vector3(x, HEIGHT, z), new T.Vector3(x, 0, z), 0x66e8ff, i ? 6 : 22, 0.5);
      }
      const a = remote ? heard() : soundOn();
      if (a) a.orbitalImpact(remote ? where(at) : null);
      blast(at, radius, remote);
    } });
  }

  function rocket(from, to, g, remote) {
    const m = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.3, 8), new T.MeshBasicMaterial({ color: 0x55603a }));
    const d = to.clone().sub(from).normalize();
    m.quaternion.setFromUnitVectors(UP, d);
    m.position.copy(from);
    fxGroup.add(m);
    const life = from.distanceTo(to) / g.rocket.speed;
    fx.push({ m, t: 0, life, vel: d.multiplyScalar(g.rocket.speed), trail: true, done: () => {
      const a = remote ? heard() : soundOn();
      if (a) a.boom(remote ? where(to) : null);
      blast(to, g.rocket.radius, remote);
    } });
  }

  function discharge() {
    const g = held.stat;
    const now = Date.now();
    held.shotAt = now;
    if (counting()) round.shots += 1;
    shots += 1;
    if (g.mag != null) held.ammo -= 1;
    const a = soundOn();
    const aiming = held.ads > 0.9;
    const spread = (aiming ? g.spread[2] : g.spread[1] ?? g.spread[0]) + held.bloom;
    const from = muzzle();
    held.view.motion.shot();
    held.bloom = Math.min(g.bloom[2], held.bloom + (aiming ? g.bloom[1] : g.bloom[0]));
    held.kick = g.mode === 'spin' ? 0.3 : g.mode === 'auto' ? 0.55 : g.id === 'pistol' ? 0.6 : 1;
    const climb = aiming ? g.climb[1] : g.climb[0];
    held.recoil = Math.min(0.2, held.recoil + climb * 0.7);
    controls.look.pitch = Math.min(1.35, controls.look.pitch + climb * 0.3);

    if (g.mode === 'orbital') {
      const dir = aimDir(0);
      const at = cast(camera.position.clone(), dir, 90).at;
      a.orbitalLock();
      orbital(from, at, g.radius, g.delayMs, false);
      sync.emit('rng.orb', { o: where(from), s: where(at), p: pitchOf(dir) });
      return;
    }

    puff(from, 0xffd8a0, 0.16 * (g.flash || 1), 0.05);
    if (g.mode === 'rpg') {
      a.boom(null, 0.5);
      const dir = aimDir(spread);
      const end = cast(camera.position.clone(), dir, 60);
      rocket(from, end.at, g, false);
      sync.emit('rng.rkt', { o: where(from), e: where(end.at), p: pitchOf(dir) });
      return;
    }

    const base = aimDir(spread);
    const n = g.pellets || 1;
    const dirs = n > 1 ? pelletDirs([base.x, base.y, base.z], n, aiming ? g.spread[2] : g.spread[0]).map((v) => new T.Vector3(...v).normalize()) : [base];
    const quiet = g.kit && /^supp/.test(g.kit.muzzle || '') && g.id !== 'pistol';
    if (quiet) a.silencedShot(null, 0, g.id); else a.gunshot(null, 0, g.id);
    const candy = held.view.rifle.skin === 'candy';
    const got = new Map();
    const sent = [];
    for (const d of dirs) {
      const res = cast(camera.position.clone(), d, 60);
      if (sent.length < 12) sent.push([...where(res.at), res.target ? res.target.i + 1 : 0, res.target ? res.at.y - res.target.root.position.y : 0, res.target ? res.at.z - res.target.root.position.z : 0]);
      streak(from, res.at, candy ? (Math.random() < 0.5 ? 0xff4040 : 0x50ff80) : 0xffe0a0, g.mode === 'bolt' ? 2.4 : 0.8, g.mode === 'bolt' ? 0.14 : 0.06);
      sparks(res.at, res.target ? 4 : 2);
      if (candy) sparks(res.at, 3, Math.random() < 0.5 ? 0xff4040 : 0x50ff80);
      if (!res.target) puff(res.at, 0x8a7a58, 0.12, 0.6, null, 0.4, false);
      else if (!got.has(res.target)) got.set(res.target, res.at);
    }
    for (const [t, at] of got) strike(t, at);
    if (now - held.sentAt >= 70) {
      held.sentAt = now;
      sync.emit('rng.shot', { g: held.id, q: quiet ? 1 : 0, c: candy ? 1 : 0, o: where(from), p: pitchOf(base), e: sent });
    }
  }

  function flame(g, dt, now) {
    const a = soundOn();
    if (!held.loop) { a.flameIgnite(); held.loop = a.flameLoop(); }
    if (held.loop) held.loop.set(null, 1);
    const from = muzzle();
    const dir = aimDir(0);
    held.view.motion.burning(true);
    if (now - held.flameSent >= 160) {
      held.flameSent = now;
      sync.emit('rng.flm', { o: where(from), d: [dir.x, dir.y, dir.z], p: pitchOf(dir) });
    }
    for (let i = 0; i < 2; i++) {
      const v = aimDir(g.cone[1]).multiplyScalar(g.reach / 0.45);
      puff(from, Math.random() < 0.3 ? (g.blue ? 0x6ab8ff : skinOn('flamer') ? 0x9fdcff : 0xffd23a) : (g.blue || skinOn('flamer') ? 0x3a6aff : 0xff6a1a), 0.08, 0.35 + Math.random() * 0.1, v, 1.8);
    }
    held.spin += dt * 1000;
    if (held.spin >= g.flame.tickMs) {
      held.spin = 0;
      held.ammo -= 1;
      hudPaint();
      shots += 1;
      if (counting()) round.shots += 1;
      const origin = camera.position;
      for (const t of targets) {
        if (t.down || dir.x >= 0) continue;
        const to = new T.Vector3(t.x - origin.x, t.y - origin.y, t.z - origin.z);
        const along = to.dot(dir);
        if (along <= 0 || along > g.reach + 0.6) continue;
        if (to.addScaledVector(dir, -along).length() > g.cone[0] + g.cone[1] * along + t.r) continue;
        t.burn = (t.burn || 0) + 1;
        if (t.burn >= 3) { t.burn = 0; award(t, new T.Vector3(t.x, t.y, t.z), Math.round(6 * t.mult), false); knock(t); }
      }
    }
    held.shotAt = now;
  }

  function accelText(g) {
    const A = held.acc;
    if (!A) return `READY · ${(g.accel.windMs / 1000).toFixed(1)} s wind-up`;
    const left = (ms) => Math.max(0, ms - (Date.now() - A.t0)) / 1000;
    if (A.st === 'wind') return `WINDING ${left(g.accel.windMs).toFixed(1)} s`;
    if (A.st === 'burst') return `BEAM ${left(g.accel.burstMs).toFixed(1)} s`;
    return `COOLING ${left(g.accel.coolMs).toFixed(1)} s`;
  }

  function accelStop(sound = true) {
    const A = held && held.acc;
    if (!A) return;
    if (A.windH) { A.windH.stop(true); A.windH = null; }
    if (A.loop) { A.loop.stop(); A.loop = null; }
    held.view.motion.accel(0);
    if (sound && audio && A.st !== 'cool') audio.accelDown(null, 0);
    held.acc = null;
  }

  function accelUpdate(g, dt, now, on, click) {
    const w = g.accel;
    const a = soundOn();
    let A = held.acc;
    if (!A) {
      if (!click) return;
      A = held.acc = { st: 'wind', t0: now, last: now, acc: 0, ticks: 0, sent: 0, windH: a.accelWind(w.windMs, null), loop: null };
      held.shotAt = now;
      sync.emit('rng.acc', { s: 1, o: where(muzzle()), p: pitchOf(aimDir(0)), l: g.accelLv || 0 });
    }
    if (A.st === 'wind') {
      if (on) A.last = now;
      if (now - A.last > w.grace) { accelStop(); return; }
      const k = Math.min(1, (now - A.t0) / w.windMs);
      held.view.motion.accel(k);
      if (A.windH) A.windH.set(null, 0);
      if (k >= 1) {
        A.windH.stop(true); A.windH = null;
        A.st = 'burst'; A.t0 = now; A.acc = 0; A.ticks = 0;
        a.accelFire(null, 0);
        A.loop = a.accelBeam(null);
        shots += 1;
        if (counting()) round.shots += 1;
      }
      return;
    }
    if (A.st === 'burst') {
      const from = muzzle();
      const dir = aimDir(0);
      const res = cast(camera.position.clone(), dir, w.reach);
      const end = res.at;
      held.view.motion.accel(1.3);
      if (A.loop) A.loop.set(null, 1, 0);
      accelStreak(from, end, g.accelLv || 0);
      if (Math.random() < 0.6) sparks(end, 1, 0xd9c0ff);
      if (now - A.sent >= 160) { A.sent = now; sync.emit('rng.acc', { s: 2, o: where(from), e: where(end), p: pitchOf(dir), l: g.accelLv || 0 }); }
      A.acc += dt * 1000;
      while (A.acc >= w.tickMs) {
        A.acc -= w.tickMs;
        A.ticks += 1;
        if (A.ticks % Math.max(1, Math.round(1000 / w.tickMs)) === 0 && res.target) {
          award(res.target, end, Math.max(1, Math.round(6 * res.target.mult)), false);
          knock(res.target);
        }
      }
      if (!on || now - A.t0 >= w.burstMs) {
        if (A.loop) { A.loop.stop(); A.loop = null; }
        audio.accelDown(null, 0);
        held.view.motion.accel(0);
        A.st = 'cool'; A.t0 = now;
      }
      held.shotAt = now;
      return;
    }
    if (now - A.t0 >= w.coolMs) { held.acc = null; audio.accelReady(); }
  }

  /** The beam, thicker and brighter for each core level (the Gunsmith's Energy core), a deeper violet at Level 5. */
  function accelStreak(from, end, lv) {
    const k = 1 + inside(Number(lv) || 0, 0, 5) * 0.08;
    streak(from, end, lv >= 5 ? 0x9a3dff : 0xa56bff, 4.2 * k, 0.07);
    streak(from, end, lv >= 5 ? 0xf6dcff : 0xf1e6ff, 1.5 * k, 0.07);
    puff(end, 0xc9a0ff, 0.5 * k, 0.08);
  }

  function stopFlame() {
    if (!held || !held.loop) return;
    held.loop.stop();
    held.loop = null;
    held.view.motion.burning(false);
    if (audio) audio.flameSputter();
  }

  function hudAt(now) {
    if (now - held.paintAt < 100) return;
    held.paintAt = now;
    hudPaint();
  }

  function gunUpdate(dt, now, blocked) {
    const g = held.stat;
    const on = trigger && !blocked;
    const click = pressed && !blocked;
    pressed = false;
    if (g.mode === 'accel') { accelUpdate(g, dt, now, on, click); hudAt(now); return; }
    if (held.reload && now >= held.reload) {
      if (g.shells) {
        held.ammo = Math.min(g.mag, held.ammo + 1);
        held.reload = held.ammo < g.mag ? now + g.reloadMs : 0;
        if (held.reload) soundOn().reloadGun(held.id);
      } else { held.ammo = g.mag; held.reload = 0; }
      hudPaint();
    }
    if (held.reload && g.shells && click && held.ammo > 0) held.reload = 0;
    const want = g.mode === 'auto' || g.mode === 'spin' || g.mode === 'flame' ? on : click;
    if (g.mode === 'spin') {
      const spinning = on && !held.reload && held.ammo > 0;
      held.spin = spinning ? Math.min(1, held.spin + (dt * 1000) / g.spinMs) : Math.max(0, held.spin - dt * 2);
      held.view.motion.spinning(spinning);
      if (audio) audio.spin(spinning);
    }
    if (g.mode === 'flame') {
      if (want && !held.reload && held.ammo > 0) flame(g, dt, now);
      else {
        stopFlame();
        if (click && held.ammo <= 0) { if (audio) audio.flameDry(); reload(); }
      }
    } else if (held.wind) {
      if (now - held.wind >= g.windMs) { held.wind = 0; discharge(); hudPaint(); }
    } else if (want && !held.reload && now - held.shotAt >= g.fireMs * 0.92) {
      if (g.mag != null && held.ammo <= 0) {
        soundOn().dryFire();
        reload();
      } else if (g.mode === 'spin' && held.spin < 1) {
        held.shotAt = 0;
      } else if (g.mode === 'rpg') {
        held.wind = now;
        soundOn().rpgWind();
      } else {
        discharge();
        hudPaint();
      }
    }
    if (g.mag != null && held.ammo <= 0 && !held.reload && !held.wind && g.mode !== 'bolt' && now - held.shotAt > 250) reload();
    if (g.mode === 'bolt' && held.ammo <= 0 && !held.reload && now - held.shotAt > 450) reload();
  }

  let bob = 0;
  let px = 0;
  let pz = 0;
  function pose(dt, now) {
    const g = held.stat;
    const view = held.view;
    const aim = aimHeld && view.aims && !held.reload ? 1 : 0;
    const step = dt * (g.adsSpeed || 6);
    held.ads = aim > held.ads ? Math.min(aim, held.ads + step) : Math.max(aim, held.ads - step);
    const moved = Math.hypot(stage.player.x - px, stage.player.z - pz) / Math.max(dt, 0.001);
    px = stage.player.x; pz = stage.player.z;
    bob += dt * Math.min(moved, 6) * 2.4;
    const k = Math.min(1, moved / 4) * 0.008;
    held.kick = Math.max(0, held.kick - dt * 7);
    held.recoil *= Math.exp(-dt * 6);
    held.bloom *= Math.exp(-dt * 5);
    view.reloadK = held.reload && !g.shells ? Math.min(1, Math.max(0, 1 - (held.reload - now) / g.reloadMs)) : -1;
    const rl = held.reload ? Math.sin(Math.min(1, Math.max(0, 1 - (held.reload - now) / g.reloadMs)) * PI) * (g.shells ? 0.35 : g.mode === 'bolt' ? 0.45 : 1) : 0;
    const fire = held.wind ? Math.min(1, (now - held.wind) / g.fireMs) : -1;
    view.pose(held.ads, held.kick, [Math.sin(bob) * k, -Math.abs(Math.cos(bob)) * k], [0, 0], rl, 0, fire);
    view.update(dt);
    held.raise = Math.min(1, held.raise + dt / 0.35);
    lowering(view, 1 - held.raise * held.raise * (3 - 2 * held.raise));

    const e = held.ads;
    const magnified = g.sight === 'scope' || g.sight === 'sniper';
    const zoomK = !magnified ? e : e < 0.92 ? e * 0.35 : 0.322 + ((e - 0.92) / 0.08) * 0.678;
    const basis = camera.aspect < 1 ? 84 : 72;
    const fov = basis * (1 - zoomK * (g.zoom || 0));
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    controls.look.scale = fov / basis;
    const scoped = magnified && e > 0.92;
    view.root.visible = !scoped;
    scope.classList.toggle('on', scoped);
    camera.rotation.x += held.recoil;
    camera.updateMatrixWorld(true);

    const beam = g.beam !== 'none' && g.mode !== 'flame' && g.mode !== 'orbital' && !held.reload;
    laserDot.visible = beam;
    if (beam) {
      const res = cast(camera.position.clone(), aimDir(0), 60);
      laserDot.position.copy(res.at).addScaledVector(aimDir(0), -0.03);
      const candy = view.rifle.skin === 'candy';
      laserDot.material.color.set(candy ? (Math.floor(now / 300) % 2 ? 0x35ff6a : 0xff2a2a) : (g.laserTint ?? 0xff2a2a));
      laserDot.scale.setScalar(0.03 + res.t * 0.004);
    }
  }

  let ownRound = 0;
  let shooter = '';
  function pushRound(done) {
    if (!round) return;
    ownRound = Math.round((sync.now() + (round.at - Date.now()) / 1000) * 100) / 100;
    sync.set('rng.rnd', [ownRound, round.score, round.hits, round.shots, done ? 1 : 0], { ttl: done ? 20 : 5 });
  }
  const theirRound = () => {
    if (round) return null;
    const v = sync.state('rng.rnd', null);
    if (!Array.isArray(v) || v.length < 5 || !v.every((n) => typeof n === 'number' && Number.isFinite(n)) || v[0] === ownRound) return null;
    return v;
  };
  offs.push(sync.watch('rng.rnd', (v, from) => { if (from && from.name) shooter = String(from.name).slice(0, 18); else if (!from) shooter = ''; }));

  function startRound() {
    if (round && Date.now() < round.at + ROUND_MS) return;
    if (!held && !give(preferred())) return;
    round = { at: Date.now() + COUNT_MS, score: 0, hits: 0, shots: 0, gun: held.stat.short, said: 0 };
    soundOn();
    boardAt = 0;
    pushRound(false);
  }

  function finishRound() {
    const best = readBest();
    last = { score: round.score, hits: round.hits, shots: round.shots, gun: round.gun };
    const top = !best || round.score > best.score;
    if (top && round.score > 0) { try { localStorage.setItem(BEST, JSON.stringify(last)); } catch {} }
    toast(`⏱️ Time! ${round.score} points${top && round.score > 0 ? '. New best!' : ''}`, 'info', 3500);
    if (audio) audio.jackpot(top && round.score > 0);
    pushRound(true);
    round = null;
    boardAt = 0;
  }

  const percent = (a, b) => (b ? `${Math.min(100, Math.round((a / b) * 100))}%` : '—');
  function paintBoard() {
    const best = readBest();
    const now = Date.now();
    const th = theirRound();
    const sharedLeft = th ? th[0] + ROUND_MS / 1000 - sync.now() : 0;
    const sharedHead = !th ? '' : th[4] ? `${shooter || 'Round'} · done` : th[0] > sync.now() ? 'Get ready…' : sharedLeft > 0 ? `${shooter ? `${shooter} · ` : ''}${Math.ceil(sharedLeft)}s` : `${shooter || 'Round'} · done`;
    drawBoard((g, w) => {
      g.textAlign = 'center';
      g.fillStyle = '#ffd36b'; g.font = `700 52px ${FONT}`;
      g.fillText(th ? sharedHead : round ? (now < round.at ? 'Get ready…' : `Time ${Math.ceil((round.at + ROUND_MS - now) / 1000)}s`) : 'Free practice', w / 2, 60, w - 40);
      g.fillStyle = '#fff6e6'; g.font = `800 130px ${FONT}`;
      g.fillText(String(th ? Math.max(0, Math.round(th[1])) : round ? round.score : last ? last.score : session), w / 2, 185);
      g.fillStyle = '#bcd6c5'; g.font = `600 36px ${FONT}`;
      const n = th ? { hits: Math.max(0, Math.round(th[2])), shots: Math.max(0, Math.round(th[3])) } : round || last || { hits, shots };
      g.fillText(`${n.hits} hits from ${n.shots} shots · ${percent(n.hits, n.shots)}`, w / 2, 290, w - 40);
      g.fillStyle = '#ffd36b'; g.font = `700 40px ${FONT}`;
      g.fillText(best ? `Best 30 s: ${best.score} (${best.gun})` : 'No 30 s round yet', w / 2, 370, w - 40);
      g.fillStyle = '#bcd6c5'; g.font = `600 30px ${FONT}`;
      g.fillText(last ? `Last round: ${last.score} (${last.gun})` : 'Press the red button for a round', w / 2, 430, w - 40);
      g.fillText('Just for fun: no money, no rewards', w / 2, 490, w - 40);
    });
  }

  const typing = (t) => Boolean(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]'));
  const free = () => held && !stage.overlay.blocked() && !stage.driving && !stage.sitting;
  const listen = (el, name, fn) => { el.addEventListener(name, fn); offs.push(() => el.removeEventListener(name, fn)); };
  listen(document, 'mousedown', (e) => {
    if (!free() || touch) return;
    const locked = stage.mouse.held();
    if (!locked && !(noLock && e.target === canvas)) return;
    if (e.button === 0) { trigger = true; pressed = true; soundOn(); }
    if (e.button === 2) aimHeld = true;
  });
  listen(document, 'mouseup', (e) => {
    if (touch) return;
    if (e.button === 0) trigger = false;
    if (e.button === 2) aimHeld = false;
  });
  listen(document, 'pointerlockerror', () => { if (!stage.mouse.wanted) noLock = true; });
  listen(canvas, 'contextmenu', (e) => e.preventDefault());
  listen(window, 'blur', () => { trigger = false; if (!touch) aimHeld = false; });
  listen(window, 'keydown', (e) => {
    if (!free() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    if (e.code === 'KeyR') { e.preventDefault(); reload(); }
    if (e.code === 'KeyQ') { e.preventDefault(); holster(); }
  });

  paintBoard();

  const them = (o) => (o && o.person ? o.person : null);
  const busy = () => dead || fx.length > 200 || !heard();
  const origin = (o, d) => {
    const p = them(o);
    return (p && p.muzzle(V())) || (d && spot(d.o));
  };
  const lean = (o, d) => { const p = them(o); if (p && d && Number.isFinite(d.p)) p.shot(d.p); };

  offs.push(sync.on('rng.shot', (d, o) => {
    if (!d || typeof d.g !== 'string' || !Object.hasOwn(GUNS, d.g) || !Array.isArray(d.e) || busy()) return;
    const g = GUNS[d.g];
    lean(o, d);
    const from = origin(o, d);
    if (!from) return;
    const a = heard();
    if (d.q && d.g !== 'pistol') a.silencedShot(where(from), 0, d.g); else a.gunshot(where(from), 0, d.g);
    puff(from, 0xffd8a0, 0.16 * (g.flash || 1), 0.05);
    for (const e of d.e.slice(0, 12)) {
      const end = spot(e);
      if (!end) continue;
      streak(from, end, d.c ? (Math.random() < 0.5 ? 0xff4040 : 0x50ff80) : 0xffe0a0, g.mode === 'bolt' ? 2.4 : 0.8, g.mode === 'bolt' ? 0.14 : 0.06);
      const t = targets[Math.round(e[3]) - 1];
      sparks(end, t ? 4 : 2);
      if (!t) puff(end, 0x8a7a58, 0.12, 0.6, null, 0.4, false);
      else if (Number.isFinite(e[4]) && Number.isFinite(e[5])) hole(t, inside(e[4], -0.5, t.r * 2 + 0.5), inside(e[5], -t.r - 0.5, t.r + 0.5));
    }
  }));
  offs.push(sync.on('rng.rkt', (d, o) => {
    if (!d || busy()) return;
    const from = origin(o, d);
    const to = spot(d.e);
    if (!from || !to) return;
    lean(o, d);
    heard().boom(where(from), 0.5);
    puff(from, 0xffd8a0, 0.16 * (GUNS.rpg.flash || 1), 0.05);
    rocket(from, to, GUNS.rpg, true);
  }));
  offs.push(sync.on('rng.orb', (d, o) => {
    if (!d || busy()) return;
    const from = origin(o, d);
    const at = spot(d.s);
    if (!from || !at) return;
    lean(o, d);
    orbital(from, at, GUNS.orbital.radius, GUNS.orbital.delayMs, true);
  }));
  offs.push(sync.on('rng.flm', (d, o) => {
    if (!d || !o || busy() || !nums(d.d)) return;
    const was = flames.get(o.id);
    const dir = V().set(d.d[0], d.d[1], d.d[2]);
    if (dir.lengthSq() < 0.01) return;
    flames.set(o.id, { o, dir: dir.normalize(), from: spot(d.o), until: performance.now() + 320 });
    lean(o, d);
    if (!was || performance.now() > was.until) { const from = origin(o, d); if (from) heard().flameIgnite(where(from), 0); }
  }));
  offs.push(sync.on('rng.acc', (d, o) => {
    if (!d || !o || busy()) return;
    const from = origin(o, d);
    if (!from) return;
    lean(o, d);
    const was = accels.get(o.id);
    const lv = inside(Number(d.l) || 0, 0, 5);
    const windMs = (AT.ACCEL_LEVELS[Math.round(lv)] || {}).windMs || GUNS.accel.accel.windMs;
    if (d.s === 1) { if (!was || performance.now() > was.until) heard().accelWind(windMs, where(from)); accels.set(o.id, { o, to: null, until: performance.now() + windMs + 500, wind: true, lv }); return; }
    const end = spot(d.e);
    if (!end) return;
    if (!was || was.wind || performance.now() > was.until) heard().accelFire(where(from), 0);
    accels.set(o.id, { o, to: end, until: performance.now() + 360, wind: false, lv });
  }));
  offs.push(sync.on('rng.pop', (d) => {
    if (!d || busy() || typeof d.v !== 'number') return;
    const at = spot(d.p);
    if (at) popText(at, `+${Math.round(inside(d.v, 0, 999))}`, d.b ? '#ffd23a' : '#fff6e6');
  }));
  for (const t of targets) {
    offs.push(sync.watch(`rng.t${t.i}`, (v) => {
      if (typeof v !== 'number') return;
      const age = sync.now() - v;
      if (age > (t.kind === 'gong' ? 1.6 : 1.4) || age < -1) return;
      knock(t, Math.max(0, age));
    }));
  }

  return {
    menu,
    holster,
    get armed() { return Boolean(held); },
    take() { if (!held) give(preferred()); },
    round: startRound,
    update(dt, time) {
      if (dead) return;
      const now = Date.now();
      const shared = sync.now();
      frameAt = performance.now();
      if (audio) {
        const fwd = camera.getWorldDirection(V());
        audio.setListener([camera.position.x, camera.position.y, camera.position.z], [fwd.x, fwd.y, fwd.z]);
      }
      for (const [id, f] of flames) {
        if (frameAt > f.until || !f.o.person.root.parent) { flames.delete(id); continue; }
        const from = f.o.person.muzzle(V()) || f.from;
        if (!from) continue;
        const g = GUNS.flamer;
        for (let i = 0; i < 2; i++) {
          const v = f.dir.clone().add(V().set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * g.cone[1])).normalize().multiplyScalar(g.reach / 0.45);
          puff(from, Math.random() < 0.3 ? 0xffd23a : 0xff6a1a, 0.08, 0.35 + Math.random() * 0.1, v, 1.8);
        }
      }
      for (const [id, b] of accels) {
        if (frameAt > b.until || !b.o.person.root.parent) { accels.delete(id); continue; }
        const from = b.o.person.muzzle(V());
        if (!from) continue;
        if (b.wind) { if (Math.random() < 0.5) puff(from, 0xb98cff, 0.12 + Math.random() * 0.1, 0.1); continue; }
        accelStreak(from, b.to, b.lv || 0);
      }
      for (const t of targets) {
        if (t.move) { t.z = t.z0 + Math.sin(shared * t.move.speed + t.move.phase) * t.move.amp; t.root.position.z = t.z; }
        if (t.down) {
          t.down -= dt;
          if (t.down <= 0) {
            t.down = 0;
            for (let i = marks.length - 1; i >= 0; i--) if (marks[i].parent === t.flip) { marks[i].removeFromParent(); marks.splice(i, 1); }
          }
        }
        t.angle += ((t.down > 0.25 ? 1.5 : 0) - t.angle) * Math.min(1, dt * 12);
        t.swing = Math.max(0, t.swing - dt * 0.6);
        t.flip.rotation.z = t.kind === 'gong' ? Math.sin(time * 14) * t.swing * 0.3 : t.angle;
      }
      for (let i = later.length - 1; i >= 0; i--) if (now >= later[i].at) later.splice(i, 1)[0].fn();
      for (let i = fx.length - 1; i >= 0; i--) {
        const f = fx[i];
        f.t += dt;
        if (f.vel) {
          f.m.position.addScaledVector(f.vel, dt);
          if (!f.steady && !f.trail && !f.grow) f.vel.y -= 9 * dt;
        }
        if (f.trail) puff(f.m.position, 0xffa050, 0.14, 0.25);
        if (f.grow) f.m.scale.setScalar(f.size + f.grow * f.t * f.size * 2);
        if (f.m.material.transparent && (f.fade || f.grow || f.own)) f.m.material.opacity = Math.max(0, 1 - (f.t / f.life) ** 2);
        if (f.t >= f.life) {
          fxGroup.remove(f.m);
          if (f.own) f.m.material.map.dispose();
          f.m.material.dispose();
          if (f.trail) f.m.geometry.dispose();
          fx.splice(i, 1);
          if (f.done) f.done();
        }
      }
      if (sinking) {
        sinking.t += dt;
        const k = Math.min(1, sinking.t / 0.3);
        const e = k * k * (3 - 2 * k);
        lowering(sinking.view, e);
        zoom(sinking.fov + (wide() - sinking.fov) * e);
        if (k >= 1) settle();
      }
      if (held) {
        if (stage.driving || stage.sitting || !inArea()) {
          holster();
        } else {
          if (audio && audio.master) audio.master.gain.value = sound.muted ? 0 : 0.9;
          const blocked = stage.overlay.blocked();
          if (blocked) { trigger = false; pressed = false; }
          gunUpdate(dt, now, blocked);
          if (held) pose(dt, now);
        }
      }
      if (round) {
        const left = round.at - now;
        if (left > 0) {
          const n = Math.ceil(left / 1000);
          if (n !== round.said) { round.said = n; if (audio) audio.tone({ type: 'square', freq: 700, gain: 0.05, dur: 0.08 }); }
          hudRound.textContent = `Starting in ${n}…`;
        } else if (now < round.at + ROUND_MS) {
          hudRound.textContent = `⏱️ ${Math.ceil((round.at + ROUND_MS - now) / 1000)}s · ${round.score} points`;
        } else finishRound();
      }
      if (!round) hudRound.textContent = held && session ? `${session} points` : '';
      if (now >= boardAt) {
        boardAt = now + 500;
        if (counting()) pushRound(false);
        paintBoard();
      }
    },
    dispose() {
      if (dead) return;
      holster();
      settle();
      dead = true;
      flames.clear();
      accels.clear();
      for (const off of offs) off();
      for (const f of fx.splice(0)) { if (f.own) f.m.material.map.dispose(); f.m.material.dispose(); }
      fxGroup.removeFromParent();
      tracerGeo.dispose();
      markGeo.dispose();
      markMat.dispose();
      dot.dispose();
      hud.remove();
      host.classList.remove('wing-armed');
      if (audio) audio.dispose();
    },
  };
}
