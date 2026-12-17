import { sound } from '../../../js/core/sound.js';
import { PI } from '../build.js';
import { readBest, writeBest } from './mini.js';

const W = 640;
const H = 360;
const CX = 320;
const CY = 192;
const R = 152;
const ME = 15;
const FLAVOURS = [
  { name: 'Hot cocoa', drink: '#6b3a22', deep: '#4a2414', foam: '#a86d46', glow: '#ff9048' },
  { name: 'Peppermint', drink: '#2f8f6e', deep: '#1c6049', foam: '#8fe0c0', glow: '#40ffb0' },
  { name: 'Blueberry steamer', drink: '#4256a8', deep: '#2a3670', foam: '#9bb0f4', glow: '#4a7cff' },
  { name: 'Strawberry milk', drink: '#c4506e', deep: '#8a2f4a', foam: '#ffb0c4', glow: '#ff5a96' },
  { name: 'Midnight caramel', drink: '#7a4f8c', deep: '#4c2e5c', foam: '#e0b060', glow: '#c060ff' },
];
const PER_CUP = 8;

export function mallowGame(screen, { onColor }) {
  const { g, tex, font } = screen;
  let api = null;
  let state = 'title';
  let me; let spoons; let sprinkles; let bubbles; let extra; let parts;
  let score = 0; let best = readBest('mallow'); let lives = 3; let cup = 0; let got = 0; let combo = 0;
  let comboT = 0; let hopT = 0; let hopWait = 0; let safe = 0; let slow = 0; let time = 0; let flash = 0; let banner = 0; let shake = 0;
  let target = null;

  const flavour = () => FLAVOURS[cup % FLAVOURS.length];
  const inCup = (pad = 24) => {
    const a = Math.random() * PI * 2;
    const r = Math.sqrt(Math.random()) * (R - pad);
    return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
  };
  const away = () => {
    let p = inCup();
    for (let i = 0; i < 12 && Math.hypot(p.x - me.x, p.y - me.y) < 90; i++) p = inCup();
    return p;
  };
  const addSprinkle = () => sprinkles.push({ ...away(), a: Math.random() * PI, hue: (Math.random() * 360) | 0 });

  function spoonsFor() {
    const list = [{ a: -PI / 2, v: 0.9 + Math.min(1.5, cup * 0.2) }];
    if (cup >= 2) list.push({ a: PI / 2, v: -(0.55 + Math.min(1, (cup - 2) * 0.14)) });
    return list;
  }

  function reset() {
    score = 0; lives = 3; cup = 0; got = 0; combo = 0; hopT = 0; hopWait = 0; safe = 1.6; slow = 0; flash = 0; banner = 1.8; shake = 0;
    me = { x: CX, y: CY + 70, vx: 0, vy: 0 };
    spoons = spoonsFor();
    sprinkles = []; bubbles = []; extra = null; parts = [];
    for (let i = 0; i < 3; i++) addSprinkle();
    target = null;
    state = 'play';
    api?.say('');
    onColor(flavour().glow, 0.9);
  }

  function burst(x, y, color, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * PI * 2;
      const v = 40 + Math.random() * 120;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5 + Math.random() * 0.3, color });
    }
  }

  function hurt() {
    if (safe > 0 || state !== 'play') return;
    lives -= 1;
    combo = 0;
    safe = 1.7;
    flash = 0.4;
    shake = 0.35;
    burst(me.x, me.y, '#fff6e6', 18);
    sound.play('mgbad');
    onColor('#ff3030', 1.3);
    if (lives <= 0) {
      state = 'over';
      const fresh = score > best;
      if (fresh) { best = score; writeBest('mallow', best); }
      api?.say(fresh ? 'New best!' : 'Melted!', `You scored ${score} and reached ${flavour().name}.`, 'Float again');
    }
  }

  function hop() {
    if (state !== 'play' || hopWait > 0) return;
    hopT = 0.55;
    hopWait = 1.5;
    sound.play('mghop');
  }

  function step(dt) {
    time += dt;
    flash = Math.max(0, flash - dt);
    banner = Math.max(0, banner - dt);
    shake = Math.max(0, shake - dt);
    for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.93; p.vy *= 0.93; p.t -= dt; }
    parts = parts.filter((p) => p.t > 0);
    if (state !== 'play') return;
    const k = api.keys;
    let ax = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    let ay = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
    if (target && (ax || ay)) target = null;
    if (target) {
      const dx = target.x - me.x; const dy = target.y - me.y;
      const d = Math.hypot(dx, dy);
      if (d > 6) { ax = dx / d; ay = dy / d; } else { me.vx *= 0.8; me.vy *= 0.8; }
    }
    const len = Math.hypot(ax, ay) || 1;
    me.vx += (ax / len) * 620 * dt;
    me.vy += (ay / len) * 620 * dt;
    const rx = me.x - CX; const ry = me.y - CY;
    const swirl = (0.16 + Math.min(0.5, cup * 0.07)) * (spoons[0].v > 0 ? 1 : -1);
    me.vx += -ry * swirl * dt * 3;
    me.vy += rx * swirl * dt * 3;
    const drag = Math.max(0, 1 - dt * 3.1);
    me.vx *= drag; me.vy *= drag;
    me.x += me.vx * dt; me.y += me.vy * dt;
    const d = Math.hypot(me.x - CX, me.y - CY);
    if (d > R - ME) {
      const nx = (me.x - CX) / d; const ny = (me.y - CY) / d;
      me.x = CX + nx * (R - ME); me.y = CY + ny * (R - ME);
      const into = me.vx * nx + me.vy * ny;
      if (into > 0) { me.vx -= 1.5 * into * nx; me.vy -= 1.5 * into * ny; }
    }
    hopT = Math.max(0, hopT - dt);
    hopWait = Math.max(0, hopWait - dt);
    safe = Math.max(0, safe - dt);
    slow = Math.max(0, slow - dt);
    comboT = Math.max(0, comboT - dt);
    if (!comboT) combo = 0;

    for (const s of spoons) {
      s.a += s.v * (slow > 0 ? 0.35 : 1) * dt;
      if (hopT > 0) continue;
      const along = Math.cos(s.a) * (me.x - CX) + Math.sin(s.a) * (me.y - CY);
      const off = Math.abs(-Math.sin(s.a) * (me.x - CX) + Math.cos(s.a) * (me.y - CY));
      if (along > 42 && along < R && off < ME + 6) hurt();
    }

    const rate = cup >= 1 ? 0.35 + Math.min(0.9, cup * 0.15) : 0;
    if (Math.random() < rate * dt && bubbles.length < 2 + cup) bubbles.push({ ...away(), t: 0, r: 22 + Math.random() * 16 });
    for (const b of bubbles) {
      b.t += dt;
      if (b.t > 1.5 && b.t < 1.75 && hopT <= 0 && Math.hypot(me.x - b.x, me.y - b.y) < b.r + ME - 6) hurt();
      if (b.t >= 1.75 && !b.popped) { b.popped = true; burst(b.x, b.y, flavour().foam, 8); }
    }
    bubbles = bubbles.filter((b) => b.t < 1.75);

    for (let i = sprinkles.length - 1; i >= 0; i--) {
      const s = sprinkles[i];
      if (hopT > 0 || Math.hypot(me.x - s.x, me.y - s.y) > ME + 9) continue;
      sprinkles.splice(i, 1);
      combo = Math.min(5, combo + 1);
      comboT = 3;
      score += 10 * combo;
      got += 1;
      burst(s.x, s.y, `hsl(${s.hue} 90% 70%)`);
      sound.play('mgpick');
      onColor(flavour().glow, 1.35);
      addSprinkle();
      if (got >= PER_CUP) {
        got = 0;
        cup += 1;
        lives = Math.min(5, lives + 1);
        spoons = spoonsFor();
        safe = 1.4;
        banner = 1.8;
        bubbles = [];
        sound.play('mggoal');
      }
    }
    if (!extra && Math.random() < dt * 0.11) extra = { ...away(), kind: Math.random() < 0.55 ? 'star' : 'ice', t: 6 };
    if (extra) {
      extra.t -= dt;
      if (hopT <= 0 && Math.hypot(me.x - extra.x, me.y - extra.y) < ME + 13) {
        if (extra.kind === 'star') score += 60; else { slow = 4.5; score += 15; }
        burst(extra.x, extra.y, extra.kind === 'star' ? '#ffd23a' : '#bfe8ff', 16);
        sound.play('mggoal');
        extra = null;
      } else if (extra.t <= 0) extra = null;
    }
    onColor(slow > 0 ? '#8fd8ff' : flavour().glow, 0.9 + Math.sin(time * 3) * 0.08);
  }

  function mallow(x, y, scale, melt = 0) {
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    g.fillStyle = '#fff6ea';
    g.beginPath(); g.roundRect(-ME, -ME + melt, ME * 2, ME * 2 - melt, 9); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(0, -ME + 5 + melt, ME - 3, 5, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#3a2416';
    g.beginPath(); g.arc(-5, 1, 2.4, 0, PI * 2); g.arc(5, 1, 2.4, 0, PI * 2); g.fill();
    g.strokeStyle = '#3a2416'; g.lineWidth = 2; g.beginPath();
    if (safe > 0 && state === 'play' && lives < 3) g.arc(0, 10, 3, PI * 1.15, PI * 1.85);
    else g.arc(0, 4, 4.5, PI * 0.15, PI * 0.85);
    g.stroke();
    g.fillStyle = 'rgba(255,120,140,0.55)';
    g.beginPath(); g.arc(-10, 5, 3, 0, PI * 2); g.arc(10, 5, 3, 0, PI * 2); g.fill();
    g.restore();
  }

  function draw() {
    const f = flavour();
    g.save();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#141a38'); bg.addColorStop(1, '#2a1c2e');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 46; i++) g.fillRect((i * 149) % W, (i * 83 + time * (8 + (i % 4) * 5)) % H, 2, 2);
    if (shake > 0) g.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
    g.strokeStyle = '#d8313f'; g.lineWidth = 22;
    g.beginPath(); g.arc(CX + R + 14, CY, 46, -PI * 0.55, PI * 0.55); g.stroke();
    g.fillStyle = '#e8434f'; g.beginPath(); g.arc(CX, CY, R + 20, 0, PI * 2); g.fill();
    g.fillStyle = '#fff1dc'; g.beginPath(); g.arc(CX, CY, R + 9, 0, PI * 2); g.fill();
    const drink = g.createRadialGradient(CX, CY, 20, CX, CY, R);
    drink.addColorStop(0, f.drink); drink.addColorStop(1, f.deep);
    g.fillStyle = drink; g.beginPath(); g.arc(CX, CY, R, 0, PI * 2); g.fill();
    g.strokeStyle = f.foam; g.lineWidth = 5; g.globalAlpha = 0.28;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc(CX, CY, 46 + i * 36, time * (0.5 - i * 0.1) + i * 2, time * (0.5 - i * 0.1) + i * 2 + 2.3);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (state === 'title') {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + time * 0.3;
        g.fillStyle = `hsl(${i * 40} 90% 70%)`;
        g.fillRect(CX + Math.cos(a) * 118 - 7, CY + Math.sin(a) * 118 - 2, 14, 5);
      }
      mallow(CX + Math.sin(time * 1.3) * 16, CY + 50 + Math.cos(time * 2) * 5, 2);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#fff6e6'; g.font = font(46);
      g.fillText('Marshmallow', CX, CY - 56);
      g.fillStyle = '#ffd36b'; g.fillText('Mayday', CX, CY - 12);
      g.restore();
      g.fillStyle = '#bcd0ff'; g.font = font(18, 600); g.textAlign = 'center';
      g.fillText(`Best ${best}`, CX, H - 12);
      tex.needsUpdate = true;
      return;
    }
    for (const b of bubbles) {
      const grow = Math.min(1, b.t / 1.5);
      g.fillStyle = b.t > 1.5 ? '#ffffff' : f.foam;
      g.globalAlpha = 0.25 + grow * 0.45;
      g.beginPath(); g.arc(b.x, b.y, b.r * grow, 0, PI * 2); g.fill();
      g.globalAlpha = 0.8; g.strokeStyle = b.t > 1.05 && Math.sin(b.t * 30) > 0 ? '#ff5050' : f.foam; g.lineWidth = 2;
      g.beginPath(); g.arc(b.x, b.y, b.r, 0, PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    for (const s of sprinkles) {
      g.save(); g.translate(s.x, s.y); g.rotate(s.a + time);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(0, 0, 13, 0, PI * 2); g.fill();
      g.fillStyle = `hsl(${s.hue} 90% 68%)`; g.beginPath(); g.roundRect(-10, -4, 20, 8, 4); g.fill();
      g.restore();
    }
    if (extra && (extra.t > 1.5 || Math.sin(extra.t * 18) > 0)) {
      g.save(); g.translate(extra.x, extra.y); g.rotate(Math.sin(time * 4) * 0.2);
      if (extra.kind === 'star') {
        g.fillStyle = '#ffd23a'; g.beginPath();
        for (let i = 0; i < 10; i++) { const a = i * PI / 5 - PI / 2; const r = i % 2 ? 6 : 14; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.fill();
      } else {
        g.fillStyle = 'rgba(190,232,255,0.9)'; g.beginPath(); g.roundRect(-11, -11, 22, 22, 4); g.fill();
        g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-6, -4); g.lineTo(-2, -8); g.stroke();
      }
      g.restore();
    }
    if (state === 'play' || state === 'over') {
      const lift = Math.sin((hopT / 0.55) * PI);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(me.x + lift * 8, me.y + 14 + lift * 10, ME, 6, 0, 0, PI * 2); g.fill();
      if (safe <= 0 || Math.sin(time * 26) > -0.3) mallow(me.x, me.y - lift * 22, 1 + lift * 0.45, state === 'over' ? 14 : 0);
    }
    for (const s of spoons) {
      g.save(); g.translate(CX, CY); g.rotate(s.a);
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(36, 2, R - 40, 12);
      g.fillStyle = slow > 0 ? '#bfe8ff' : '#dfe4ec';
      g.beginPath(); g.roundRect(34, -6, R - 62, 12, 6); g.fill();
      g.beginPath(); g.ellipse(R - 24, 0, 24, 15, 0, 0, PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(R - 28, -4, 13, 5, 0, 0, PI * 2); g.fill();
      g.restore();
    }
    g.fillStyle = f.foam; g.beginPath(); g.arc(CX, CY, 13, 0, PI * 2); g.fill();
    for (const p of parts) { g.globalAlpha = Math.min(1, p.t * 2.4); g.fillStyle = p.color; g.fillRect(p.x - 3, p.y - 3, 6, 6); }
    g.globalAlpha = 1;
    g.restore();
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#ffd36b'; g.font = font(30); g.fillText(String(score), 18, 30);
    g.fillStyle = '#fff6e6'; g.font = font(17, 600); g.fillText(f.name, 18, 58);
    for (let i = 0; i < PER_CUP; i++) { g.fillStyle = i < got ? '#ffd36b' : 'rgba(255,255,255,0.2)'; g.fillRect(18 + i * 12, 72, 9, 6); }
    if (combo > 1) { g.fillStyle = '#8fffc0'; g.font = font(22); g.fillText(`x${combo}`, 18, 104); }
    for (let i = 0; i < lives; i++) mallow(W - 28 - i * 30, 28, 0.62);
    g.textAlign = 'right'; g.font = font(17, 600);
    g.fillStyle = hopWait > 0 ? 'rgba(255,255,255,0.4)' : '#8fffc0';
    g.fillText(hopWait > 0 ? 'hop resting' : 'hop ready', W - 14, H - 16);
    if (banner > 0 && state === 'play') {
      g.globalAlpha = Math.min(1, banner);
      g.textAlign = 'center'; g.fillStyle = '#fff6e6'; g.font = font(30);
      g.fillText(cup ? `${f.name}! +1 life` : 'Scoop up the sprinkles', CX, 26);
      g.globalAlpha = 1;
    }
    if (flash > 0) { g.fillStyle = `rgba(255,60,60,${flash * 0.6})`; g.fillRect(0, 0, W, H); }
    tex.needsUpdate = true;
  }

  const spot = (e) => {
    const hit = api.hit(e, screen.mesh);
    return hit ? { x: hit.uv.x * W, y: (1 - hit.uv.y) * H } : null;
  };
  let attract = 0;
  let since = 0;

  return {
    id: 'mallow',
    title: 'Marshmallow Mayday',
    help: {
      keys: 'Move the mouse to steer (no click needed) · or Arrows / WASD · Space to hop over the spoon · Esc to stop',
      touch: 'Hold on the screen to paddle towards your finger · Hop jumps the spoon',
    },
    view: (aspect) => screen.view(aspect),
    start(next) {
      api = next;
      state = 'title';
      best = readBest('mallow');
      me = { x: CX, y: CY, vx: 0, vy: 0 };
      parts = [];
      api.score('', best);
      api.say('Marshmallow Mayday', 'You are the marshmallow: just move the mouse to steer. Scoop up sprinkles, dodge the spoon and the hot bubbles.', 'Start');
      if (next && window.matchMedia('(pointer: coarse)').matches) api.button('⤒ Hop', 'Space');
    },
    press(code) {
      if (state !== 'play') { if (code === 'Enter' || code === 'Space' || code === 'KeyE') reset(); return; }
      if (code === 'Space') hop();
    },
    pointer(kind, e) {
      if (state !== 'play') return;
      if (kind === 'up') { if (e.pointerType !== 'mouse') target = null; }
      else if (kind === 'down' || kind === 'drag' || kind === 'hover') target = spot(e);
    },
    leave() {
      target = null;
    },
    update(dt) {
      step(dt);
      api.score(state === 'title' ? '' : `${score}`, best);
      if ((since += dt) >= 0.03) { since = 0; draw(); }
    },
    stop() {
      if (state === 'play' && score > best) { best = score; writeBest('mallow', best); }
      api = null;
      state = 'title';
      target = null;
      draw();
    },
    snap() {
      const r = Math.round;
      const c = (v) => Math.round(v * 100) / 100;
      return {
        f: (state === 'play' ? 1 : state === 'over' ? 2 : 0) | (hopT > 0 ? 4 : 0) | (safe > 0 ? 8 : 0) | (slow > 0 ? 16 : 0),
        sc: score, lv: lives, cp: cup, gt: got, cb: combo,
        m: [r(me.x), r(me.y), r(me.vx), r(me.vy)],
        sp: (spoons || []).slice(0, 2).map((p) => [c(p.a), c(p.v)]),
        sr: (sprinkles || []).slice(0, 4).map((p) => [r(p.x), r(p.y), r(p.hue)]),
        bb: (bubbles || []).slice(0, 4).map((b) => [r(b.x), r(b.y), c(b.t), r(b.r)]),
        ex: extra ? [r(extra.x), r(extra.y), extra.kind === 'star' ? 1 : 0, c(extra.t)] : 0,
      };
    },
    spectate(s, dt, age) {
      if (api || !s || typeof s !== 'object') return;
      const n = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
      const rows = (v, max, len) => (Array.isArray(v) ? v.slice(0, max).filter((e) => Array.isArray(e) && e.length >= len) : []);
      const f = n(s.f, 0, 63) | 0;
      const was = state;
      state = (f & 3) === 1 ? 'play' : (f & 3) === 2 ? 'over' : 'title';
      time += dt;
      const lag = n(age, 0, 0.6);
      score = n(s.sc, 0, 1e6); lives = n(s.lv, 0, 9); cup = n(s.cp, 0, 999) | 0; got = n(s.gt, 0, PER_CUP); combo = n(s.cb, 0, 9);
      hopT = f & 4 ? 0.28 : 0; safe = f & 8 ? 0.5 : 0; slow = f & 16 ? 1 : 0; hopWait = 0; banner = 0; flash = 0; shake = 0;
      const m = Array.isArray(s.m) ? s.m : [CX, CY, 0, 0];
      const lead = (1 - Math.exp(-3.1 * lag)) / 3.1;
      let tx = n(m[0], 0, W, CX) + n(m[2], -900, 900) * lead;
      let ty = n(m[1], 0, H, CY) + n(m[3], -900, 900) * lead;
      const d = Math.hypot(tx - CX, ty - CY);
      if (d > R - ME) { tx = CX + ((tx - CX) / d) * (R - ME); ty = CY + ((ty - CY) / d) * (R - ME); }
      if (!me || was !== state) me = { x: tx, y: ty, vx: 0, vy: 0 };
      const k = 1 - Math.exp(-dt * 14);
      me.x += (tx - me.x) * k; me.y += (ty - me.y) * k;
      spoons = rows(s.sp, 2, 2).map((p) => ({ a: n(p[0], -1e4, 1e4) + n(p[1], -9, 9) * (slow ? 0.35 : 1) * lag, v: n(p[1], -9, 9) }));
      if (!spoons.length) spoons = [{ a: 0, v: 1 }];
      sprinkles = rows(s.sr, 4, 3).map((p) => ({ x: n(p[0], 0, W), y: n(p[1], 0, H), a: 0, hue: n(p[2], 0, 360) }));
      bubbles = rows(s.bb, 4, 4).map((p) => ({ x: n(p[0], 0, W), y: n(p[1], 0, H), t: n(p[2], 0, 1.7) + lag, r: n(p[3], 4, 60, 24) })).filter((b) => b.t < 1.75);
      extra = Array.isArray(s.ex) && s.ex.length >= 4 && n(s.ex[3], -1, 9, 0) - lag > 0 ? { x: n(s.ex[0], 0, W), y: n(s.ex[1], 0, H), kind: s.ex[2] ? 'star' : 'ice', t: n(s.ex[3], 0, 9) - lag } : null;
      parts = [];
      onColor(slow ? '#8fd8ff' : flavour().glow, 0.9);
      draw();
    },
    idle(dt) {
      if (api) return;
      attract += dt;
      if (attract < 0.12) return;
      time += attract;
      attract = 0;
      state = 'title';
      best = readBest('mallow');
      draw();
      onColor(FLAVOURS[Math.floor(time / 4) % FLAVOURS.length].glow, 0.62);
    },
  };
}
