import { makeHider } from '../games/runfromverity/engine/figures.js';
import { GUNS } from '../games/runfromverity/engine/guns.js';

const PI = Math.PI;
const EMOJI = '"Noto Color Emoji"';

function bubbleSprite(T, text) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const font = `700 30px Nunito, system-ui, sans-serif, ${EMOJI}`;
  g.font = font;
  const words = text.split(' ').flatMap((w) => (w.length > 22 ? w.match(/.{1,22}/gu) : [w]));
  const lines = [''];
  for (const w of words) {
    const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
    if (g.measureText(next).width <= 440) lines[lines.length - 1] = next;
    else if (lines.length < 3) lines.push(w);
    else { lines[2] = `${lines[2].slice(0, 26)}…`; break; }
  }
  const width = Math.min(480, Math.max(...lines.map((l) => g.measureText(l).width)) + 44);
  const height = lines.length * 38 + 28;
  canvas.width = 512; canvas.height = 160;
  g.font = font;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const top = 160 - height - 14;
  g.fillStyle = 'rgba(255,248,232,0.96)';
  g.beginPath(); g.roundRect((512 - width) / 2, top, width, height, 22); g.fill();
  g.beginPath(); g.moveTo(244, top + height - 2); g.lineTo(256, 158); g.lineTo(270, top + height - 2); g.fill();
  g.fillStyle = '#2a1a10';
  lines.forEach((l, i) => g.fillText(l, 256, top + 14 + 19 + i * 38));
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.7, 0.53, 1);
  return sprite;
}

export function makePerson(T, look) {
  const root = new T.Group();
  const inner = new T.Group();
  root.add(inner);
  let fig = null;
  let bubble = null;
  let bubbleT = 0;
  let key = '';
  let emote = null;
  let emoteT = 0;
  let clock = Math.random() * 10;
  let seat = null;
  let reach = null;
  let body = null;
  let heldGun = null;
  let lastLook = look;
  const veil = { shirt: false, cap: false };
  const dressed = () => {
    if (!fig) return;
    fig.setShirt(Boolean(lastLook.shirt) && !veil.shirt);
    fig.setCap(Boolean(lastLook.cap) && !veil.cap);
  };
  let tilt = 0;
  let tiltGoal = 0;
  let tiltT = 0;
  const aim = new T.Vector3();
  const reaching = () => (emote === 'pet' ? Math.max(0, Math.min(1, (2.9 - emoteT) / 0.45, emoteT / 0.45)) : 0);

  const snacks = {};
  const crunch = () => Math.max(0, Math.sin(clock * 9));

  function snack(kind) {
    if (snacks[kind]) return snacks[kind];
    const g = new T.Group();
    const paint = (color) => new T.MeshLambertMaterial({ color });
    if (kind === 'drink') {
      g.add(new T.Mesh(new T.CylinderGeometry(0.052, 0.045, 0.11, 12), paint(0xb8182b)));
      const top = new T.Mesh(new T.CylinderGeometry(0.044, 0.044, 0.006, 12), paint(0x4a2410));
      top.position.y = 0.056;
      const handle = new T.Mesh(new T.TorusGeometry(0.03, 0.009, 6, 12), paint(0xb8182b));
      handle.position.x = 0.062;
      g.add(top, handle);
    } else {
      const biscuit = new T.Mesh(new T.CylinderGeometry(0.066, 0.066, 0.022, 12), paint(0xc88a45));
      biscuit.rotation.x = PI / 2;
      g.add(biscuit);
    }
    g.visible = false;
    inner.add(g);
    snacks[kind] = g;
    return g;
  }

  const eating = () => emote === 'eat' || emote === 'drink';

  const hands = (side, shoulder, hand) => {
    if (emote === 'pet' && !seat) {
      const k = reaching();
      if (side !== 1) { hand.lerp({ x: shoulder.x * 0.9, y: 0.82, z: -0.36 }, k); return; }
      if (!body || !reach || !reach(aim)) return;
      body.updateWorldMatrix(true, false);
      body.worldToLocal(aim);
      aim.sub(shoulder);
      if (aim.length() > 1.5) aim.setLength(1.5);
      hand.lerp(aim.add(shoulder), k);
      return;
    }
    if (seat && !seat.stand && !emote) { hand.set(shoulder.x * 0.7, shoulder.y - 0.46, -0.3); return; }
    if (eating() && side === 1) {
      const k = Math.min(1, (2.6 - emoteT) / 0.35, emoteT / 0.35);
      const bite = emoteT < 2.1 && emoteT > 0.5 ? crunch() : 0;
      hand.lerp({ x: shoulder.x * 0.2, y: shoulder.y + 0.08 + bite * 0.035, z: -0.21 + bite * 0.04 }, Math.max(0, k));
      const item = snacks[emote];
      if (item) {
        item.position.set(hand.x, hand.y + 0.05, hand.z - 0.02);
        item.rotation.x = emote === 'drink' ? bite * 0.8 : 0;
      }
      return;
    }
    if (seat && !seat.stand && eating()) { hand.set(shoulder.x * 0.7, shoulder.y - 0.46, -0.3); return; }
    if (emote === 'wave' && side === 1) hand.set(shoulder.x + 0.26 + Math.sin(clock * 10) * 0.14, shoulder.y + 0.4, -0.08);
    else if (emote === 'dance') {
      const s = Math.sin(clock * 6 + (side === 1 ? 0 : Math.PI));
      hand.set(shoulder.x + side * (0.22 + s * 0.08), shoulder.y + 0.16 + s * 0.26, -0.2);
    }
  };

  function drop() {
    if (!fig) return;
    const materials = new Set();
    fig.root.traverse((o) => { if (o.material) materials.add(o.material); });
    fig.dispose();
    for (const m of materials) { if (m.map) m.map.dispose(); m.dispose(); }
    inner.remove(fig.root);
    fig = null;
  }

  function build(next) {
    lastLook = next;
    const k = JSON.stringify([next.name, next.color, next.elf, next.crown, next.staff, heldGun]);
    if (k === key) { dressed(); return; }
    key = k;
    drop();
    fig = makeHider(T, null, { name: `${next.staff ? '🛡️ ' : ''}${next.name}`, color: next.color, unarmed: !heldGun, gun: heldGun || 'carbine', elf: Boolean(next.elf), crown: Boolean(next.crown) });
    dressed();
    fig.tint(1);
    fig.setHands(hands);
    body = fig.headG.parent;
    inner.add(fig.root);
  }

  function hush() {
    if (!bubble) return;
    root.remove(bubble);
    bubble.material.map.dispose();
    bubble.material.dispose();
    bubble = null;
  }

  build(look);
  snack('eat');
  snack('drink');
  inner.rotation.order = 'YXZ';

  function show() {
    for (const kind of ['eat', 'drink']) snacks[kind].visible = emote === kind;
  }

  return {
    root,
    set: build,
    say(text) {
      hush();
      bubble = bubbleSprite(T, text);
      bubble.position.y = 2.42;
      bubbleT = 4 + Math.min(5, text.length * 0.05);
      root.add(bubble);
    },
    emote(kind) {
      emote = ['wave', 'dance', 'eat', 'drink'].includes(kind) ? kind : null;
      emoteT = kind === 'wave' ? 2.4 : kind === 'dance' ? Infinity : 2.6;
      show();
    },
    get emoting() { return emote; },
    get look() { return lastLook; },
    get figure() { return fig; },
    get inner() { return inner; },
    veil(part, on) {
      if (!(part in veil)) return;
      veil[part] = Boolean(on);
      dressed();
    },
    get holding() { return heldGun; },
    hold(id) {
      const next = typeof id === 'string' && Object.hasOwn(GUNS, id) ? id : null;
      if (next === heldGun) return;
      heldGun = next;
      tilt = 0; tiltGoal = 0; tiltT = 0;
      build(lastLook);
    },
    shot(pitch = 0) {
      if (!heldGun || !fig) return;
      tiltGoal = Math.max(-1, Math.min(1, pitch));
      tiltT = 2;
      fig.shot();
    },
    muzzle(out) {
      const gun = heldGun && fig && fig.rifle;
      if (!gun || !gun.muzzle) return null;
      gun.group.updateWorldMatrix(true, true);
      return gun.muzzle.getWorldPosition(out);
    },
    pet(target) {
      if (seat) return;
      const held = reaching();
      emote = 'pet';
      emoteT = held > 0 && emoteT > 0 ? Math.max(emoteT, 2.45) : 2.9;
      reach = target;
      show();
    },
    sit(next) { seat = next || null; },
    get seat() { return seat; },
    update(dt, speed) {
      clock += dt;
      if (bubble && (bubbleT -= dt) <= 0) hush();
      if (emote && (emoteT -= dt) <= 0) { emote = null; show(); }
      if (emote === 'dance' && speed > 0.4) emote = null;
      if (emote === 'pet' && speed > 1.2) emote = null;
      if (tiltT > 0) tiltT -= dt; else tiltGoal = 0;
      tilt += (tiltGoal - tilt) * Math.min(1, dt * 10);
      fig.animate(dt, seat ? 0 : speed, tilt, seat || speed < 0.15 ? 0 : speed > 3.8 && !heldGun ? 12 : 8);
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, 0, 0);
      const k = reaching();
      const up = 2.02 - 0.07 * k;
      const over = -0.6 * k;
      const cos = Math.cos(0.38 * k);
      const sin = Math.sin(0.38 * k);
      fig.tag.position.set(0, up * cos - over * sin, up * sin + over * cos);
      if (k > 0 && !seat) {
        if (reach && reach(aim)) {
          const turn = Math.atan2(root.position.x - aim.x, root.position.z - aim.z) - root.rotation.y;
          inner.rotation.y = Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
        }
        inner.position.y = -0.42 * k;
        inner.rotation.x = -0.38 * k;
        fig.legs[0].rotation.x = 0.82 * k;
        fig.legs[1].rotation.x = -0.84 * k;
        fig.headG.rotation.x = -0.25 * k;
      } else if (seat && !seat.stand) {
        inner.position.y = -0.8;
        for (const leg of fig.legs) leg.rotation.x = 1.45;
      } else if (emote === 'dance') {
        inner.position.y = Math.abs(Math.sin(clock * 6)) * 0.1;
        inner.rotation.y = Math.sin(clock * 3) * 0.7;
        fig.legs[0].rotation.x = Math.sin(clock * 6) * 0.35;
        fig.legs[1].rotation.x = -Math.sin(clock * 6) * 0.35;
      }
    },
    dispose() {
      hush();
      drop();
      for (const g of Object.values(snacks)) g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      root.removeFromParent();
    },
  };
}
