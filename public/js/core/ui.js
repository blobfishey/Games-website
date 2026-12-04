// Shared DOM/UI helpers. Games can import these too: import { h, toast } from '/js/core/ui.js';

/**
 * Hyperscript-style element builder.
 *   h('button.btn.btn-primary', { onclick: fn, disabled: true }, 'Start')
 */
export function h(tag, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = {};
  }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = [el.className, v].filter(Boolean).join(' ');
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

/** Like Element.append, but skips null/false/true (so `cond && node` is safe). */
export function add(el, ...children) {
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false || c === true) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function avatar(player, size = '') {
  const el = h(`div.avatar${size ? '.' + size : ''}`, { title: player?.name || '' }, player?.avatar || '👤');
  el.style.setProperty('--c', player?.color || '#8b5cf6');
  return el;
}

/** Verified (Google) and staff badges for a player-like object. */
export function badges(p) {
  return [
    p && p.verified && h('span.badge-verified', { title: 'Signed in with Google' }, '✓'),
    p && p.staff && h('span.badge-staff', { title: 'Bullis Games staff' }, '🛡️ STAFF'),
  ];
}

export function toast(text, type = 'info', ms = 2800) {
  const root = document.getElementById('toasts');
  const el = h(`div.toast.${type}`, text);
  root.append(el);
  while (root.children.length > 4) root.firstChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  }, ms);
}

/**
 * modal({ title, body: Node, actions: [{ label, class, onClick }] }) → close()
 * Return false from onClick to keep the modal open.
 */
export function modal({ title, body, actions = [], onClose }) {
  const root = document.getElementById('modal-root');
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    onClose && onClose();
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const backdrop = h('div.modal-backdrop', { onclick: (e) => e.target === backdrop && close() },
    h('div.modal.card', { role: 'dialog', 'aria-modal': 'true' },
      title && h('h3', title),
      body,
      actions.length > 0 && h('div.modal-actions', actions.map((a) =>
        h(`button.btn${a.class ? '.' + a.class.split(' ').join('.') : ''}`, {
          onclick: async () => {
            const keep = a.onClick && (await a.onClick());
            if (keep !== false) close();
          },
        }, a.label))),
    ));
  root.append(backdrop);
  document.addEventListener('keydown', onKey);
  setTimeout(() => backdrop.querySelector('input, select, button.btn-primary, button.btn-go')?.focus(), 30);
  return close;
}

let openMenu = null;
export function menu(anchor, items) {
  closeMenu();
  const rect = anchor.getBoundingClientRect();
  const el = h('div.menu', items.map((it) =>
    h(`button${it.danger ? '.danger' : ''}`, { onclick: () => { closeMenu(); it.onClick(); } }, it.label)));
  document.body.append(el);
  const w = el.offsetWidth;
  el.style.top = `${Math.min(window.innerHeight - el.offsetHeight - 8, rect.bottom + 4)}px`;
  el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, rect.right - w))}px`;
  openMenu = el;
  setTimeout(() => document.addEventListener('click', closeMenu, { once: true }), 0);
}
function closeMenu() {
  if (openMenu) openMenu.remove();
  openMenu = null;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

// ------------------------------------------------------------- confetti
let confettiParts = [];
let confettiRaf = null;
let confettiUntil = 0;
const CONFETTI_MS = 8000; // (however slowly the frames come, it's all gone by then)

/** The whole canvas, cleared (not just the window as it is now: it can have shrunk since). */
function clearConfetti(canvas, ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/** Stop it now and wipe it (the results going away, a new round, leaving the room). */
export function stopConfetti() {
  if (confettiRaf) cancelAnimationFrame(confettiRaf);
  confettiRaf = null;
  confettiParts = [];
  const canvas = document.getElementById('confetti');
  if (canvas) clearConfetti(canvas, canvas.getContext('2d'));
}

export function confetti({ count = 160, colors = ['#ff5d5d', '#feca57', '#1dd1a1', '#48dbfb', '#8b5cf6', '#ff6bcb'], originY = 0.35 } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('confetti');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  confettiUntil = performance.now() + CONFETTI_MS;
  for (let i = 0; i < count; i++) {
    confettiParts.push({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200,
      y: innerHeight * originY,
      vx: (Math.random() - 0.5) * 18,
      vy: -Math.random() * 16 - 6,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 8,
      h: 4 + Math.random() * 6,
      c: colors[Math.floor(Math.random() * colors.length)],
      life: 0,
    });
  }
  if (confettiRaf) return;
  // (the canvas follows the window every frame: the results going up ends fullscreen just after this starts, and
  // the bits drawn out past the smaller window used to stay there for good, stretched over the page)
  const tick = () => {
    confettiRaf = null;
    try {
      const w = Math.round(innerWidth * devicePixelRatio); const hh = Math.round(innerHeight * devicePixelRatio);
      if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; } else clearConfetti(canvas, ctx);
      if (performance.now() > confettiUntil) confettiParts = [];
      confettiParts = confettiParts.filter((p) => p.y < innerHeight + 40 && p.life < 400);
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      for (const p of confettiParts) {
        p.life += 1;
        p.vy += 0.42;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.cos(p.life / 6));
        ctx.restore();
      }
    } catch (err) {
      confettiParts = []; // (never leave a frame of it on the screen)
      console.warn('confetti', err);
    }
    if (confettiParts.length) confettiRaf = requestAnimationFrame(tick);
    else clearConfetti(canvas, ctx);
  };
  confettiRaf = requestAnimationFrame(tick);
}
