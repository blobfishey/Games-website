import { sound } from '../../../js/core/sound.js';
import { PI } from '../build.js';
import { readBest, writeBest } from './mini.js';

const W = 360;
const H = 480;
const FLOOR = 372;
const KINDS = [
  { color: '#e8424f', mark: '●', name: 'red' },
  { color: '#2fbf63', mark: '▲', name: 'green' },
  { color: '#3f8cff', mark: '■', name: 'blue' },
];
const CODES = { ArrowLeft: 0, KeyA: 0, ArrowDown: 1, KeyS: 1, ArrowRight: 2, KeyD: 2, ArrowUp: 'bin', KeyW: 'bin', Space: 'bin' };

export function sorterGame(screen, { onColor }) {
  const { g, tex, font } = screen;
  let api = null;
  let state = 'title';
  let items = []; let flying = []; let sacks = [0, 1, 2];
  let score = 0; let best = readBest('sorter'); let lives = 3; let done = 0; let streak = 0; let spawn = 0; let time = 0; let warn = 0; let flash = 0; let shuffled = 0;

  const speed = () => 104 * 1.04 ** done;
  const gap = () => Math.max(0.2, 150 / speed());

  function reset() {
    items = []; flying = []; sacks = [0, 1, 2];
    score = 0; lives = 3; done = 0; streak = 0; spawn = 0.4; warn = 0; flash = 0; shuffled = 0;
    state = 'play';
    api?.say('');
  }

  function over() {
    state = 'over';
    const fresh = score > best;
    if (fresh) { best = score; writeBest('sorter', best); }
    api?.say(fresh ? 'New best!' : 'Sleigh jammed!', `You scored ${score} and sorted ${done} parcels.`, 'Sort again');
  }

  function miss() {
    lives -= 1;
    streak = 0;
    flash = 0.35;
    sound.play('mgbad');
    onColor('#ff2a2a', 1.4);
    if (lives <= 0) over();
  }

  function send(to) {
    if (state !== 'play' || !items.length) return;
    let at = 0;
    for (let i = 1; i < items.length; i++) if (items[i].y > items[at].y) at = i;
    const item = items[at];
    if (item.y < 40) return;
    items.splice(at, 1);
    const right = item.coal ? to === 'bin' : to !== 'bin' && sacks[to] === item.kind;
    flying.push({ ...item, to, t: 0, right });
    if (right) {
      streak += 1;
      done += 1;
      score += 10 * Math.min(5, 1 + Math.floor(streak / 5));
      sound.play('mgpick');
      onColor(item.coal ? '#c0c8d8' : KINDS[item.kind].color, 1.2);
      if (done % 14 === 0) { warn = 2.2; sound.play('mggoal'); }
    } else miss();
  }

  function step(dt) {
    time += dt;
    flash = Math.max(0, flash - dt);
    shuffled = Math.max(0, shuffled - dt);
    for (const f of flying) f.t += dt;
    flying = flying.filter((f) => f.t < 0.25);
    if (state !== 'play') return;
    if (warn > 0) {
      warn -= dt;
      if (warn <= 0) {
        const old = sacks.join();
        while (sacks.join() === old) sacks = [...sacks].sort(() => Math.random() - 0.5);
        shuffled = 1.4;
        items = items.filter((i) => i.y < 120);
      }
    }
    spawn -= dt;
    if (spawn <= 0) {
      spawn = gap() * (0.85 + Math.random() * 0.3);
      const coal = done > 5 && Math.random() < 0.14;
      items.push({ y: -20, kind: (Math.random() * 3) | 0, coal, wobble: Math.random() * 6 });
    }
    const fall = speed() * dt;
    const parts = Math.max(1, Math.ceil(fall / 30));
    for (let n = 0; n < parts && state === 'play'; n++) {
      for (const item of items) item.y += fall / parts;
      const low = items.findIndex((i) => i.y > FLOOR);
      if (low >= 0) { items.splice(low, 1); miss(); }
    }
  }

  function parcel(x, y, item, scale = 1) {
    g.save(); g.translate(x, y); g.scale(scale, scale); g.rotate(Math.sin(time * 4 + item.wobble) * 0.07);
    if (item.coal) {
      g.fillStyle = '#2a2a32'; g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * PI / 4; const r = i % 2 ? 19 : 25; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(-7, -3, 3, 0, PI * 2); g.arc(7, -3, 3, 0, PI * 2); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.arc(0, 11, 6, PI * 1.2, PI * 1.8); g.stroke();
    } else {
      const k = KINDS[item.kind];
      g.fillStyle = k.color; g.beginPath(); g.roundRect(-24, -21, 48, 42, 5); g.fill();
      g.fillStyle = '#ffd36b'; g.fillRect(-24, -4, 48, 7); g.fillRect(-4, -21, 8, 42);
      g.beginPath(); g.ellipse(-8, -25, 8, 5, 0.5, 0, PI * 2); g.ellipse(8, -25, 8, 5, -0.5, 0, PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, 0, 13, 0, PI * 2); g.fill();
      g.fillStyle = k.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(17);
      g.fillText(k.mark, 0, 1);
    }
    g.restore();
  }

  const sackX = (i) => 68 + i * 112;

  function draw() {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1a1036'); bg.addColorStop(1, '#3a1430');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 40; i++) g.fillRect((i * 97) % W, (i * 61 + time * (14 + (i % 3) * 9)) % H, 2, 2);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (state === 'title') {
      g.fillStyle = '#fff6e6'; g.font = font(52); g.fillText('SLEIGH', W / 2, 108);
      g.fillStyle = '#ffd36b'; g.fillText('SORTER', W / 2, 164);
      for (let i = 0; i < 3; i++) parcel(W / 2 - 90 + i * 90, 262 + Math.sin(time * 3 + i * 2) * 14, { kind: i, wobble: i, coal: false }, 1.4);
      g.fillStyle = '#bcd0ff'; g.font = font(20, 600); g.fillText(`Best ${best}`, W / 2, 350);
      if (Math.sin(time * 4) > -0.2) { g.fillStyle = '#8fffc0'; g.fillText('PRESS E TO PLAY', W / 2, 420); }
      tex.needsUpdate = true;
      return;
    }
    g.fillStyle = 'rgba(255,214,150,0.12)'; g.fillRect(W / 2 - 46, 0, 92, FLOOR);
    g.strokeStyle = '#c9964a'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(W / 2 - 46, 0); g.lineTo(W / 2 - 46, FLOOR - 26); g.moveTo(W / 2 + 46, 0); g.lineTo(W / 2 + 46, FLOOR - 26); g.stroke();
    g.fillStyle = '#6b3f24'; g.fillRect(W / 2 - 58, FLOOR + 8, 116, 8);
    g.fillStyle = '#6a6a74'; g.beginPath(); g.roundRect(W - 62, 232, 48, 58, 7); g.fill();
    g.fillStyle = '#dfe4ec'; g.font = font(14); g.fillText('COAL', W - 38, 252); g.font = font(22); g.fillText('▲', W - 38, 274);
    for (const item of items) parcel(W / 2, item.y, item);
    for (const f of flying) {
      const k = f.t / 0.25;
      const tx = f.to === 'bin' ? W - 38 : sackX(f.to);
      const ty = f.to === 'bin' ? 260 : 420;
      parcel(W / 2 + (tx - W / 2) * k, f.y + (ty - f.y) * k, f, 1 - k * 0.4);
    }
    sacks.forEach((kind, i) => {
      const k = KINDS[kind];
      const x = sackX(i);
      const bump = warn > 0 ? Math.sin(time * 34 + i) * 4 : 0;
      g.fillStyle = k.color; g.beginPath(); g.roundRect(x - 46 + bump, 396, 92, 66, [8, 8, 26, 26]); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 46 + bump, 396, 92, 11);
      g.fillStyle = '#ffffff'; g.font = font(30); g.fillText(k.mark, x + bump, 430);
      g.fillStyle = '#fff6e6'; g.font = font(14, 600); g.fillText(['◀ A', '▼ S', 'D ▶'][i], x, 472);
    });
    g.textAlign = 'left';
    g.fillStyle = '#ffd36b'; g.font = font(30); g.fillText(String(score), 14, 28);
    if (streak >= 5) { g.fillStyle = '#8fffc0'; g.font = font(20); g.fillText(`x${Math.min(5, 1 + Math.floor(streak / 5))}`, 14, 58); }
    g.textAlign = 'right'; g.font = font(24); g.fillStyle = '#ff6a78'; g.fillText('♥'.repeat(Math.max(0, lives)), W - 12, 28);
    g.textAlign = 'center';
    if (warn > 0) { g.fillStyle = '#ffd36b'; g.font = font(24); if (Math.sin(time * 14) > -0.4) g.fillText('Sacks swapping!', W / 2, 190); }
    else if (shuffled > 0) { g.fillStyle = '#8fffc0'; g.font = font(24); g.fillText('New places!', W / 2, 190); }
    if (flash > 0) { g.fillStyle = `rgba(255,50,50,${flash})`; g.fillRect(0, 0, W, H); }
    tex.needsUpdate = true;
  }

  let attract = 0;
  let since = 0;
  return {
    id: 'sorter',
    title: 'Sleigh Sorter',
    help: {
      keys: 'A S D (or arrows) send the lowest parcel to a sack · W bins coal · Esc to stop',
      touch: 'Tap a sack to send the lowest parcel there · tap the grey bin for coal',
    },
    view: (aspect) => screen.view(aspect),
    start(next) {
      api = next;
      state = 'title';
      best = readBest('sorter');
      api.score('', best);
      api.say('Sleigh Sorter', 'Match each parcel to the sack with the same shape. Coal goes in the bin. The sacks swap places, and it speeds up with every parcel!', 'Start');
    },
    press(code) {
      if (state !== 'play') { if (code === 'Enter' || code === 'Space' || code === 'KeyE') reset(); return; }
      if (code in CODES) send(CODES[code]);
    },
    pointer(kind, e) {
      if (kind !== 'down' || state !== 'play') return;
      const hit = api.hit(e, screen.mesh);
      if (!hit) return;
      const x = hit.uv.x * W; const y = (1 - hit.uv.y) * H;
      if (y > 360) send(Math.max(0, Math.min(2, Math.floor((x - 12) / 112))));
      else if (x > W - 100 && y > 200) send('bin');
    },
    update(dt) {
      step(dt);
      api.score(state === 'title' ? '' : `${score}`, best);
      if ((since += dt) >= 0.03) { since = 0; draw(); }
    },
    stop() {
      if (state === 'play' && score > best) { best = score; writeBest('sorter', best); }
      api = null;
      state = 'title';
      draw();
    },
    snap() {
      const r = Math.round;
      return {
        f: (state === 'play' ? 1 : state === 'over' ? 2 : 0) | (warn > 0 ? 4 : 0) | (shuffled > 0 ? 8 : 0),
        sc: score, lv: lives, sk: streak, dn: done,
        sa: sacks.slice(0, 3),
        it: items.slice(0, 12).map((i) => [r(i.y), i.kind, i.coal ? 1 : 0, Math.round(i.wobble * 10) / 10]),
      };
    },
    spectate(s, dt, age) {
      if (api || !s || typeof s !== 'object') return;
      const n = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
      const f = n(s.f, 0, 15) | 0;
      state = (f & 3) === 1 ? 'play' : (f & 3) === 2 ? 'over' : 'title';
      time += dt;
      const before = lives;
      score = n(s.sc, 0, 1e6); lives = n(s.lv, 0, 9); streak = n(s.sk, 0, 1e4); done = n(s.dn, 0, 1e4) | 0;
      warn = f & 4 ? 1 : 0; shuffled = f & 8 ? 1 : 0;
      flash = lives < before ? 0.35 : Math.max(0, flash - dt);
      const kinds = Array.isArray(s.sa) && s.sa.length >= 3 ? s.sa.slice(0, 3).map((k) => n(k, 0, 2) | 0) : [0, 1, 2];
      sacks = kinds;
      const lag = n(age, 0, 0.6);
      items = Array.isArray(s.it) ? s.it.slice(0, 12).filter((e) => Array.isArray(e) && e.length >= 4).map((e) => ({ y: n(e[0], -40, FLOOR) + (state === 'play' ? speed() * lag : 0), kind: n(e[1], 0, 2) | 0, coal: Boolean(e[2]), wobble: n(e[3], 0, 7) })) : [];
      flying = [];
      draw();
    },
    idle(dt) {
      if (api) return;
      attract += dt;
      if (attract < 0.14) return;
      time += attract;
      attract = 0;
      best = readBest('sorter');
      draw();
      onColor(['#ff3a80', '#30d0ff', '#8a50ff'][Math.floor(time * 1.4) % 3], 0.72);
    },
  };
}
