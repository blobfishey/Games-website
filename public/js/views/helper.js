// /helper: a helper tab (prompt 26). Someone opens it in a second window on a fast computer: it never plays, it only
// draws slower computers' games and streams them to them (core/helping.js; the server pairs it: core/Helping.js). It
// helps in the room its player is in (their other tab), or one staff send it to. Keep the window visible: a hidden
// or minimised window isn't drawn by the browser, so it can't help (the server hands its players back).

import { h, add, clear } from '../core/ui.js';
import { store } from '../core/net.js';
import { topbar } from './shared.js';
import { setTab, setAgree, agreed, can } from '../core/helping.js';
import { current as powerNow } from '../core/power.js';

export function HelperView({ navigate }) {
  setTab(true);
  const card = h('div.card.card-pad.helper-tab');
  const render = () => {
    clear(card);
    const n = store.state.helping || 0;
    const p = powerNow();
    add(card,
      h('div.big', n ? '🖥️' : '💤'),
      h('h2', n ? `Helping ${n} player${n === 1 ? '' : 's'}` : agreed() ? 'Ready to help' : 'Helper tab'),
      h('p.muted', 'This window only helps: when someone in your room has a slow computer, this one draws their game and sends it to them over the Wi-Fi. It never plays, and it never changes the game.'),
      !can.draw && h('p.chip.warn', 'This browser can\'t draw for other computers. Try Chrome or Edge.'),
      p && h('p.hint', `This computer: ${{ slow: 'slow', ok: 'OK', fast: 'fast', 'very fast': 'very fast' }[p.tier]}.`),
      h('p.hint', 'Keep this window open and visible (not minimised or hidden behind another tab), and play in your other window as normal.'),
      can.draw && (agreed()
        ? h('button.btn.btn-danger', { onclick: () => { setAgree(false); render(); } }, 'Stop helping')
        : h('button.btn.btn-go.btn-xl', { onclick: () => { setAgree(true); render(); } }, 'Start helping')),
      h('p', h('button.linkish', { onclick: () => navigate('/') }, 'Back to the games')));
  };
  render();
  const offs = [store.on('helping', render), store.on('helpAgree', render), store.on('identifiedAt', render)];
  const tick = setInterval(render, 5000); // (the power score arrives a few seconds in)
  const el = h('div', topbar({ navigate }), card);
  return {
    el,
    destroy() { offs.forEach((f) => f()); clearInterval(tick); setTab(false); },
  };
}
