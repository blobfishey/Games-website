import { net, store } from './net.js';

const toBytes = (s) => {
  const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(s).length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const toText = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const ERRORS = {
  origin: 'This address can\'t use passkeys. Open the site at its https:// address, or at http://localhost:PORT on the server\'s own computer (not 127.0.0.1 or a Wi-Fi address).',
  'no-origin': 'This connection didn\'t say which site it came from (it fell back to the slower connection type, often because of a proxy). Reload the page and try again; if it keeps happening, the site\'s proxy needs to pass WebSockets.',
  none: 'No passkey is set up for this site and server yet. Use "Set up a passkey" below.',
  'not-ready': 'This server can\'t check passkeys (its root pin or server key is missing). Nobody is Developer here.',
  code: 'That setup code isn\'t valid or has expired. Make a new one on your computer.',
  'code-origin': 'That setup code was made for a different site address.',
  'code-used': 'That setup code was already used. Make a new one.',
  register: 'The new passkey didn\'t check out. Make a new setup code and try again.',
  proof: 'The passkey didn\'t prove it. If you just set it up, make sure it was certified on your computer.',
  rate: 'Too many tries. Wait a minute.',
  busy: 'The server is busy. Try again.',
  staff: 'Sign in as staff first.',
};
export const devError = (r) => (r && ERRORS[r.error]) || (r && r.error) || 'Something went wrong.';

export function support() {
  if (!window.isSecureContext) return { ok: false, why: `Passkeys need a secure page. This one is ${location.origin}: open the https:// address, or http://localhost:PORT on the server's own computer.` };
  if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.get) return { ok: false, why: 'This browser has no passkey support. Use a current Chrome, Safari, Edge or Firefox.' };
  if (location.hostname === '127.0.0.1' || location.hostname === '[::1]') return { ok: false, why: ERRORS.origin };
  return { ok: true };
}

export const devStatus = () => net.request('developer:status', {});

export async function prepare() {
  const c = await net.request('developer:challenge', {});
  return c && c.ok ? { ...c, at: Date.now() } : c;
}

const failed = (err) => {
  if (err && err.name === 'NotAllowedError') return { ok: false, error: 'Cancelled, timed out, or no matching passkey on this device.' };
  if (err && err.name === 'SecurityError') return { ok: false, error: ERRORS.origin };
  return { ok: false, error: (err && err.message) || 'The passkey prompt failed.' };
};

export async function prove(c) {
  if (!c || !c.ok || Date.now() - c.at > c.timeout - 2000) return { ok: false, error: 'stale' };
  let cred;
  try {
    cred = await navigator.credentials.get({
      publicKey: {
        challenge: toBytes(c.challenge),
        rpId: c.rpId,
        allowCredentials: c.allow.map((id) => ({ type: 'public-key', id: toBytes(id) })),
        userVerification: 'required',
        timeout: c.timeout,
      },
    });
  } catch (err) { return failed(err); }
  if (!cred) return { ok: false, error: 'No passkey was chosen.' };
  const r = cred.response;
  const out = await net.request('developer:prove', {
    challenge: c.challenge,
    id: cred.id,
    clientDataJSON: toText(r.clientDataJSON),
    authenticatorData: toText(r.authenticatorData),
    signature: toText(r.signature),
  }, 10000);
  if (out && out.ok) setHint(true);
  else if (out && out.error === 'none') setHint(false);
  return out;
}

const HINT = 'bullis.devhint';
function setHint(on) { try { if (on) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch {} }
const hinted = () => { try { return localStorage.getItem(HINT) === '1'; } catch { return false; } };

let autoFor = null;
async function auto() {
  const sid = net.socket.id;
  if (autoFor === sid) return;
  autoFor = sid;
  const go = async () => {
    if (net.socket.id !== sid || store.state.developer || !support().ok) return;
    const c = await prepare();
    if (!c || !c.ok) return;
    await prove(c);
  };
  const active = navigator.userActivation && navigator.userActivation.isActive;
  if (active) { await go(); return; }
  const once = () => { document.removeEventListener('pointerdown', once, true); document.removeEventListener('keydown', once, true); go(); };
  document.addEventListener('pointerdown', once, true);
  document.addEventListener('keydown', once, true);
}

export const enrollStart = (code) => net.request('developer:enrollStart', { code: String(code || '').trim() });

export async function enrollCreate(o) {
  let cred;
  try {
    cred = await navigator.credentials.create({
      publicKey: {
        challenge: toBytes(o.challenge),
        rp: o.rp,
        user: { id: toBytes(o.user.id), name: o.user.name, displayName: o.user.displayName },
        pubKeyCredParams: o.algs.map((alg) => ({ type: 'public-key', alg })),
        excludeCredentials: (o.exclude || []).map((id) => ({ type: 'public-key', id: toBytes(id) })),
        authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
        attestation: 'none',
        timeout: o.timeout,
      },
    });
  } catch (err) { return failed(err); }
  if (!cred) return { ok: false, error: 'No passkey was made.' };
  return net.request('developer:enrollFinish', {
    challenge: o.challenge,
    clientDataJSON: toText(cred.response.clientDataJSON),
    attestationObject: toText(cred.response.attestationObject),
  }, 10000);
}

export function developerCheck(res) {
  const staff = Boolean(res && res.user && res.user.staff);
  const developer = staff && Boolean(res.developer);
  if (Boolean(store.state.developer) !== developer) store.set({ developer });
  if (staff && !developer && hinted() && support().ok) auto();
}

net.on('developer:state', ({ developer } = {}) => store.set({ developer: Boolean(developer) }));
net.on('disconnect', () => store.set({ developer: false }));
