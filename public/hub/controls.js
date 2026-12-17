import { h } from '../js/core/ui.js';
import { mouse } from './lock.js';

const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const PRESS = { KeyE: 'interact', KeyT: 'chat', Enter: 'chat', Digit1: 'wave', Digit2: 'dance' };

export function createControls({ canvas, root, touch, blocked }) {
  const keys = new Set();
  const listeners = new Map();
  const look = { yaw: 0, pitch: 0, scale: 1 };
  const stick = { x: 0, y: 0, id: null };
  let drag = null;
  let jumpHeld = false;

  const emit = (name) => { for (const fn of listeners.get(name) || []) fn(); };
  const typing = (t) => Boolean(t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]'));
  const turn = (dx, dy, k) => {
    look.yaw -= dx * k * look.scale;
    look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * k * look.scale));
  };
  const locked = () => mouse.held();
  const lock = () => { if (!touch) mouse.request(); };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || blocked()) return;
    if (MOVE[e.code] || e.code === 'Space') { e.preventDefault(); keys.add(e.code); return; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { keys.add('Shift'); return; }
    const name = PRESS[e.code];
    if (!name || e.repeat) return;
    if (e.code === 'Enter' && e.target && e.target.closest && e.target.closest('button, a')) return;
    e.preventDefault();
    emit(name);
  };
  const onKeyUp = (e) => {
    keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.delete('Shift');
  };
  const clear = () => { keys.clear(); stick.x = 0; stick.y = 0; stick.id = null; drag = null; jumpHeld = false; knob.style.transform = ''; };
  const onMouse = (e) => { if (locked() && !blocked()) turn(e.movementX, e.movementY, 0.0022); };

  const down = (e) => {
    if (blocked()) return;
    if (document.activeElement && typing(document.activeElement)) document.activeElement.blur();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, mouse: e.pointerType === 'mouse' };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id || locked()) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    turn(dx, dy, drag.mouse ? 0.004 : 0.0055);
  };
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tap = drag.mouse && drag.moved < 6;
    drag = null;
    if (tap && !blocked()) lock();
  };

  const knob = h('i');
  const pad = h('div.hub-stick', { 'aria-label': 'Move' }, knob);
  const jump = h('button.hub-touch-btn.jump', { type: 'button', 'aria-label': 'Jump' }, '⤒');
  const use = h('button.hub-touch-btn.use', { type: 'button', 'aria-label': 'Use', onclick: () => emit('interact') }, 'E');
  const pads = h('div.hub-pads', pad, jump, use);
  const steer = (e) => {
    const box = pad.getBoundingClientRect();
    const r = box.width / 2;
    let x = (e.clientX - box.left - r) / r; let y = (e.clientY - box.top - r) / r;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    stick.x = x; stick.y = -y;
    knob.style.transform = `translate(${x * r * 0.6}px, ${y * r * 0.6}px)`;
  };
  const release = (e) => {
    if (e.pointerId !== stick.id) return;
    stick.id = null; stick.x = 0; stick.y = 0; knob.style.transform = '';
  };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); stick.id = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch {} steer(e); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) steer(e); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  jump.addEventListener('pointerdown', (e) => { e.preventDefault(); jumpHeld = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) jump.addEventListener(ev, () => { jumpHeld = false; });
  if (touch) root.append(pads);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  document.addEventListener('mousemove', onMouse);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  return {
    look,
    use,
    locked,
    clear,
    lock,
    unlock() { mouse.release(); },
    hold(code) {
      if (code === 'ShiftLeft' || code === 'ShiftRight') keys.add('Shift');
      else if (MOVE[code] || code === 'Space') keys.add(code);
    },
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    read() {
      let x = stick.x; let y = stick.y;
      for (const code of keys) {
        const m = MOVE[code];
        if (m) { x += m[0]; y += m[1]; }
      }
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      return { x, y, run: keys.has('Shift') || Math.hypot(stick.x, stick.y) > 0.97, jump: jumpHeld || keys.has('Space') };
    },
    dispose() {
      clear();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      document.removeEventListener('mousemove', onMouse);
      pads.remove();
      listeners.clear();
    },
  };
}
