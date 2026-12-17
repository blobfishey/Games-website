import { h } from '../js/core/ui.js';

const OUTSIDE = '#modal-root > *, .advent, .update-overlay';

export function createOverlay(root, { blocking = '', covering = '', closed = null } = {}) {
  let current = null;
  const stops = blocking ? `${OUTSIDE}, ${blocking}` : OUTSIDE;
  const hides = covering ? `.advent, .update-overlay, ${covering}` : '.advent, .update-overlay';

  function close(quiet = false) {
    if (!current) return false;
    const was = current;
    current = null;
    window.removeEventListener('keydown', onKey, true);
    was.el.remove();
    if (was.onClose) was.onClose();
    if (closed && quiet !== true) closed();
    return true;
  }

  function onKey(e) {
    if (e.key !== 'Escape' || document.querySelector(OUTSIDE)) return;
    e.preventDefault();
    e.stopPropagation();
    close();
  }

  function open({ title, body, onClose = null, wide = false }) {
    close(true);
    const x = h('button.btn.btn-sm.btn-ghost', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => close() }, '✕');
    const el = h('div.hub-panel-back', { onclick: (e) => { if (e.target === el) close(); } },
      h(`div.card.hub-panel${wide ? '.wide' : ''}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div.hub-panel-head', h('h3', title), x),
        h('div.hub-panel-body', body)));
    root.append(el);
    current = { el, onClose };
    window.addEventListener('keydown', onKey, true);
    setTimeout(() => { if (current && current.el === el) (el.querySelector('[data-autofocus]') || x).focus(); }, 30);
    return close;
  }

  return {
    open,
    close,
    get isOpen() { return Boolean(current); },
    menu: () => Boolean(current) || Boolean(document.querySelector(stops)),
    blocked: () => Boolean(current) || Boolean(document.querySelector(stops)),
    covered: () => Boolean(document.querySelector(hides)),
  };
}
