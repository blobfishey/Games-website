import { h, toast } from '/js/core/ui.js';
import { net, store } from '/js/core/net.js';

export function devSwitch() {
  if (!store.state.developer) return null;
  const on = () => Boolean(store.state.wallet && store.state.wallet.staff);
  const btn = h('button.btn.btn-sm', { type: 'button', title: 'Dev mode: every weapon and upgrade unlocked (off by default, resets when the server restarts)' });
  const paint = () => { btn.textContent = on() ? '🧑‍💻 Dev mode: ON' : '🧑‍💻 Dev mode: off'; btn.classList.toggle('btn-go', on()); };
  btn.onclick = async () => {
    btn.disabled = true;
    const r = await net.request('staff:settings', { action: 'devGear', params: { value: !on() } });
    btn.disabled = false;
    if (!r || !r.ok) toast((r && r.error) || 'Dev mode could not change.', 'error');
    paint();
  };
  paint();
  return btn;
}
