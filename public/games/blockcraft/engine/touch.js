// Bullis Craft — touch controls for phones/tablets: left joystick to move, drag anywhere else to look,
// tap to place/use, press-and-hold to break, buttons for jump / sneak / fly / inventory / chat.

export function isTouchDevice() {
  return matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
}

export function setupTouch(game) {
  const h = game.h;
  const knob = h('div.bc-stick-knob');
  const stick = h('div.bc-stick', knob);
  const btn = (label, cls, onDown, onUp) => {
    const b = h(`button.bc-tbtn.${cls}`, { type: 'button' }, label);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('on'); onDown && onDown(); });
    const up = (e) => { e.preventDefault(); b.classList.remove('on'); onUp && onUp(); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    return b;
  };
  const jump = btn('⤒', 'jump', () => game.keys.add('Space'), () => game.keys.delete('Space'));
  const sneak = btn('⇩', 'sneak', () => {
    if (game.p.fly) game.keys.add('ShiftLeft');
    else { game.touchSneak = !game.touchSneak; sneak.classList.toggle('sticky', game.touchSneak); }
  }, () => { if (game.p.fly) game.keys.delete('ShiftLeft'); });
  const fly = btn('🕊️', 'fly', () => {
    if (game.mode !== 'creative') return;
    game.p.fly = !game.p.fly;
    game.p.vel[1] = 0;
    game.toast(game.p.fly ? '🕊️ Flying' : 'Walking', 900);
  });
  // Hold to draw a bow / raise a shield (= holding right click)
  const hold = btn('🏹', 'hold', () => { game.mouse.right = true; game.rightClick = true; }, () => { game.mouse.right = false; });
  const swap = btn('⇄', 'swap', () => game.swapHands());
  const inv = btn('🎒', 'inv', () => game.openInventory());
  const chat = btn('💬', 'chat', () => game.openChat(''));
  const pause = btn('⏸', 'pause', () => { game.touchPlaying = false; game.showPause(); });
  const ui = h('div.bc-touch', stick, jump, sneak, fly, hold, swap, inv, chat, pause);
  game.wrap.append(ui);
  game.wrap.classList.add('bc-is-touch');

  // Joystick
  let stickId = null;
  let origin = null;
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect();
    origin = [r.left + r.width / 2, r.top + r.height / 2];
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin[0]; let dy = e.clientY - origin[1];
    const len = Math.hypot(dx, dy); const max = 46;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    game.touchMove = [dx / max, -dy / max];
  });
  const release = () => { stickId = null; knob.style.transform = ''; game.touchMove = [0, 0]; };
  stick.addEventListener('pointerup', release);
  stick.addEventListener('pointercancel', release);

  // Look / tap / hold on the world
  const looks = new Map();
  const canvas = game.canvas;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !game.touchPlaying) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const s = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, holding: false };
    s.timer = setTimeout(() => {
      if (s.moved < 12) { s.holding = true; game.mouse.left = true; game.leftClick = true; }
    }, 320);
    looks.set(e.pointerId, s);
  });
  canvas.addEventListener('pointermove', (e) => {
    const s = looks.get(e.pointerId);
    if (!s) return;
    const dx = e.clientX - s.x; const dy = e.clientY - s.y;
    s.moved += Math.abs(dx) + Math.abs(dy);
    s.x = e.clientX; s.y = e.clientY;
    game.p.yaw -= dx * 0.006;
    game.p.pitch = Math.max(-1.55, Math.min(1.55, game.p.pitch - dy * 0.006));
  });
  const end = (e) => {
    const s = looks.get(e.pointerId);
    if (!s) return;
    clearTimeout(s.timer);
    if (s.holding) game.mouse.left = false;
    else if (s.moved < 12 && performance.now() - s.t < 320) game.rightClick = true; // tap = place / use
    looks.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return {
    update() {
      ui.style.display = game.touchPlaying && !game.invOpen && !game.p.dead ? '' : 'none';
      fly.style.display = game.mode === 'creative' ? '' : 'none';
      const held = game.heldThing();
      const bow = held === 143;
      hold.style.display = bow || game.shieldId() ? '' : 'none';
      hold.textContent = bow ? '🏹' : '🛡️';
    },
  };
}
