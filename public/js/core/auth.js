// Optional sign-in: Google Identity Services + staff key, and accounts (a username and a password). The server
// issues our own session tokens: one for Google/the staff key, one for the account (a staffer can have both).
import { net, store } from './net.js';
import { toast } from './ui.js';

const KEY = 'bullis.session';
export const ACCOUNT_KEY = 'bullis.account';

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch { /* ignore */ }
};
export const getSession = () => read(KEY);
const setSession = (token) => write(KEY, token);
export const getAccountToken = () => read(ACCOUNT_KEY);
const setAccountToken = (token) => write(ACCOUNT_KEY, token);

/** Run once per connection, before profile:set. */
export async function resumeSession() {
  const token = getSession();
  const account = getAccountToken();
  if (!token && !account) {
    store.set({ auth: null });
    return;
  }
  const res = await net.request('auth:resume', { token, account });
  if (res.error) return; // (no answer: keep both, the next connection tries again)
  if (token && !res.ok) setSession(null);
  if (account) setAccountToken(res.account ? res.account.token : null);
  store.set({ auth: res.ok ? res.user : null });
}

// ------------------------------------------------------------ accounts
/** Make an account with what you have now. Returns { ok, error? }. */
export async function createAccount(username, password, reidentify) {
  const res = await net.request('account:create', { username, password }, 15000);
  if (!res.ok) return res;
  setAccountToken(res.token);
  await reidentify();
  toast(`🔑 Account made. Welcome, ${res.account.name}! Your money and unlocks are saved to it.`, 'success', 5000);
  return res;
}

export async function signInAccount(username, password, reidentify) {
  const res = await net.request('account:signin', { username, password }, 15000);
  if (!res.ok) return res;
  setAccountToken(res.token);
  await reidentify();
  toast(`🔑 Signed in as ${res.account.name} ✔`, 'success');
  return res;
}

export async function signOutAccount(reidentify, { quiet = false } = {}) {
  setAccountToken(null);
  await net.request('account:signout');
  await reidentify();
  if (!quiet) toast('Signed out of your account.');
}

/** Staff reset your password (or the token stopped working): this browser isn't signed in any more. */
export function dropAccount() {
  setAccountToken(null);
}

async function finishSignIn(res, reidentify) {
  if (!res.ok) {
    toast(res.error || 'Sign-in failed.', 'error', 5000);
    return false;
  }
  setSession(res.token);
  store.set({ auth: res.user });
  await reidentify();
  toast(res.user.staff ? `🛡️ Welcome, ${res.user.name} — staff powers active.` : `Signed in as ${res.user.name} ✔`, 'success');
  return true;
}

export async function signInWithStaffKey(key, reidentify) {
  return finishSignIn(await net.request('auth:staffKey', { key }), reidentify);
}

export async function signOut(reidentify) {
  setSession(null);
  await net.request('auth:logout');
  if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect();
  store.set({ auth: null });
  await reidentify();
  toast('Signed out.');
}

// ------------------------------------------------------------ Google
let gsiPromise = null;
function loadGsi() {
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve(window.google);
      s.onerror = () => { gsiPromise = null; reject(new Error('Could not load Google sign-in.')); };
      document.head.append(s);
    });
  }
  return gsiPromise;
}

let initializedFor = null;
/** Render the official "Sign in with Google" button into `el`. */
export async function renderGoogleButton(el, reidentify) {
  const clientId = store.state.authConfig && store.state.authConfig.googleClientId;
  if (!clientId) return false;
  try {
    const google = await loadGsi();
    if (initializedFor !== clientId) {
      google.accounts.id.initialize({
        client_id: clientId,
        auto_select: false,
        callback: async ({ credential }) => {
          finishSignIn(await net.request('auth:google', { credential }), reidentify);
        },
      });
      initializedFor = clientId;
    }
    google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 260 });
    return true;
  } catch (err) {
    el.textContent = err.message;
    return false;
  }
}
