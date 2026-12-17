import { net, store } from './net.js';

const STORE_KEY = 'bullis.signer';
const DEFAULT_PORT = 47381;
let running = false;
let tried = null;

function ports() {
  let saved = null;
  try { saved = Number(localStorage.getItem(STORE_KEY)); } catch {}
  return [saved > 0 && saved < 65536 ? saved : DEFAULT_PORT];
}

async function sign(c) {
  for (const port of ports()) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/sign`, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sid: c.sid, nonce: c.nonce, exp: c.exp }),
        signal: AbortSignal.timeout(6000),
      });
      const out = res.ok ? await res.json() : null;
      if (out && out.ok && typeof out.sig === 'string' && typeof out.origin === 'string') return out;
    } catch {}
  }
  return null;
}

const DELAYS = [0, 4000, 12000, 25000, 45000];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function attempt() {
  const c = await net.request('developer:challenge', {});
  if (!c || !c.ok) return;
  const signed = await sign(c);
  if (!signed) return;
  await net.request('developer:prove', { nonce: c.nonce, origin: signed.origin, sig: signed.sig });
}

async function attach(sid) {
  for (const d of DELAYS) {
    if (d) await wait(d);
    const a = store.state.auth;
    if (net.socket.id !== sid || !net.socket.connected || !a || !a.staff || store.state.developer) return;
    await attempt();
    if (store.state.developer) return;
  }
}

export function developerCheck(res) {
  const staff = Boolean(res && res.user && res.user.staff);
  const developer = staff && Boolean(res.developer);
  if (Boolean(store.state.developer) !== developer) store.set({ developer });
  if (!staff) { tried = null; return; }
  if (developer || running || tried === net.socket.id) return;
  tried = net.socket.id;
  running = true;
  attach(net.socket.id).catch(() => {}).finally(() => { running = false; });
}

net.on('developer:state', ({ developer } = {}) => store.set({ developer: Boolean(developer) }));
net.on('disconnect', () => { tried = null; store.set({ developer: false }); });
