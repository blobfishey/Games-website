import { net, store } from './core/net.js';
import { loadProfile, saveProfile } from './core/profile.js';
import { toast, clear, h } from './core/ui.js';
import { resumeSession, getAccountToken, signOutAccount, dropAccount, ACCOUNT_KEY } from './core/auth.js';
import { openSignIn } from './views/account.js';
import { runFx } from './core/fx.js';
import './core/power.js'; // (this computer's power score, measured quietly and sent to the server)
import './core/lag.js'; // (a high ping: asks to check why, and eases things for that player only)
import './core/helping.js'; // (helper computers: fast ones draw slow ones' 3D view and stream it: prompt 26)
import './core/season.js'; // (the site's season: winter's colours, decorations and music; a staff switch: server/core/Season.js)
import { initAdvent } from './core/advent.js'; // (🎄 December 14–31: the advent calendar, its buttons and daily pop-up)
import './core/update.js'; // (push updates: "Updating…", and the page reloads onto a new version)
import { HomeView } from './views/home.js';
import { RoomView } from './views/room.js';

const app = document.getElementById('app');
let view = null;
let booted = false;

function navigate(path, { replace = false } = {}) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({}, '', path);
  route();
}

let routeSeq = 0;
async function route() {
  // Each navigation gets a ticket; a slower, older navigation (e.g. still lazy-loading the
  // staff panel) must never overwrite a newer one.
  const seq = ++routeSeq;
  if (view) {
    try { view.destroy(); } catch (err) { console.error('view destroy failed', err); }
  }
  view = null;
  clear(app);
  window.scrollTo(0, 0);
  if (store.state.banned) {
    app.append(banScreen(store.state.banned));
    return;
  }
  // a room this browser has to stay in: everywhere leads there (after a name, for someone new to the site)
  const code = home();
  if (code) {
    if (store.state.otherTab) { app.append(otherTabScreen()); return; }
    if (store.state.profile && store.state.profile.isNew) { app.append(nameGate()); return; }
    if (location.pathname !== `/room/${code}`) history.replaceState({}, '', `/room/${code}`);
  }
  const m = location.pathname.match(/^\/room\/([A-Za-z]{4})\/?$/);
  if (m) {
    const code = m[1].toUpperCase();
    if (location.pathname !== `/room/${code}`) history.replaceState({}, '', `/room/${code}`);
    view = RoomView({ code, navigate });
  } else if (location.pathname === '/helper' && store.state.games.some((g) => g.helpers)) {
    // a helper tab: a second window that only helps slower computers (it never plays). Off while no game uses them.
    const { HelperView } = await import('./views/helper.js');
    if (seq !== routeSeq) return;
    view = HelperView({ navigate });
  } else if (location.pathname.startsWith('/staff')) {
    if (!store.state.auth || !store.state.auth.staff) {
      toast('The staff panel is for staff only 🛡️', 'warn');
      history.replaceState({}, '', '/');
      view = HomeView({ navigate, reidentify });
    } else {
      const { StaffView } = await import('./views/staff.js');
      if (seq !== routeSeq) return;
      view = StaffView({ navigate });
    }
  } else {
    if (location.pathname !== '/') history.replaceState({}, '', '/');
    view = HomeView({ navigate, reidentify });
  }
  app.append(view.el);
}

// (🧗 parkour practice, open over the page, has its own history entry: back closes it, nothing else)
window.addEventListener('popstate', (e) => { if (window.bullisPopGuard && window.bullisPopGuard(e)) return; route(); });

function banScreen({ reason, until }) {
  return h('div.ban-screen', h('div.card',
    h('div.big', '🚫'),
    h('h2', 'You\'ve been banned'),
    h('p.muted', until ? `Until ${new Date(until).toLocaleString()}` : 'Permanently.'),
    reason && h('p', `Reason: ${reason}`),
    h('p.hint', 'Talk to a staff member if you think this is a mistake.'),
    // (someone else's banned account on this computer: sign out of it. The ban also covers the browser it was on.)
    getAccountToken() && h('button.btn.btn-sm.btn-ghost', { style: { marginTop: '10px' }, onclick: () => signOutAccount(reidentify) }, 'Sign out of this account')));
}

/** The room this browser has to stay in for now (a code), or null. */
const home = () => store.state.home || null;

/** Someone new: a name first, then into the room. */
function nameGate() {
  const p = store.state.profile;
  const input = h('input.input', { value: p.name, maxlength: 20, placeholder: 'Your name', 'aria-label': 'Your name' });
  const go = async () => {
    const v = input.value.trim().slice(0, 20);
    if (!v) { input.focus(); return; }
    p.name = v;
    delete p.isNew;
    saveProfile(p);
    store.set({ profile: p });
    const res = await net.request('profile:set', p);
    if (res.ok && res.profile.name !== p.name) { p.name = res.profile.name; saveProfile(p); }
    route();
  };
  input.onkeydown = (e) => e.key === 'Enter' && go();
  setTimeout(() => { input.focus(); input.select(); }, 0);
  return h('div.ban-screen', h('div.card.gate-card',
    h('h2', 'Welcome!'),
    h('p.muted', 'Please enter your name to begin playing!'),
    input,
    h('button.btn.btn-primary.btn-xl', { style: { marginTop: '14px' }, onclick: go }, 'Play'),
    // (someone with an account, on a new browser: their own name and money instead)
    h('p.hint', { style: { marginTop: '12px' } }, 'Have an account? ',
      h('button.linkish', { onclick: () => openSignIn(reidentify, { onDone: () => route() }) }, 'Sign in'))));
}

/** The room is open in another of this browser's tabs (it can only be in one). */
function otherTabScreen() {
  return h('div.ban-screen', h('div.card.gate-card',
    h('h2', 'You\'re playing in another tab'),
    h('button.btn.btn-primary', { style: { marginTop: '14px' }, onclick: () => { store.set({ otherTab: false }); route(); } }, 'Play here instead')));
}

/**
 * A name staff gave you (named) is yours now: saved here too, so this browser doesn't send its old one back (the
 * server wouldn't take it anyway), and the name box is locked till staff give you your own back (own).
 */
function adoptName(name, named, own = null) {
  const p = store.state.profile;
  if (!p) return;
  const next = name || own;
  if (next && next !== p.name) { p.name = next; saveProfile(p); }
  store.set({ profile: p, named: Boolean(named) });
}

/**
 * Signed in to an account: its username is your name (the name this browser had is kept, and comes back when you
 * sign out).
 */
function adoptAccount(account) {
  const p = store.state.profile;
  if (!p) return;
  if (account) {
    if (p.anonName == null) p.anonName = p.name;
    p.name = account.name;
    delete p.isNew;
  } else if (p.anonName != null) {
    p.name = p.anonName;
    delete p.anonName;
  } else return;
  saveProfile(p);
  store.set({ profile: p });
}

/** Sign in state → player identity. Re-run after signing in/out. */
async function reidentify() {
  await resumeSession();
  // (signed out, here or in another tab: this browser's own name back before telling the server who we are)
  if (!getAccountToken() && store.state.profile.anonName != null) adoptAccount(null);
  const res = await net.request('profile:set', store.state.profile);
  if (res.banned) {
    store.set({ banned: res.banned });
    route();
    return false;
  }
  const wasBanned = Boolean(store.state.banned);
  const wasHome = home();
  if (res.games) store.set({ games: res.games, commands: res.commands });
  adoptAccount(res.account || null);
  adoptName(res.named ? res.profile.name : null, res.named);
  store.set({ banned: null, me: res.profile.id, auth: res.user, account: res.account || null, incognito: res.incognito, wallet: res.wallet || null, home: res.home || null, hold: res.hold || null, identifiedAt: Date.now() });
  if (wasBanned || (booted && wasHome !== home())) route();
  return true;
}

initAdvent({ reidentify });

net.on('server:hello', async (hello) => {
  store.set({
    games: hello.games,
    avatars: hello.avatars,
    colors: hello.colors,
    stats: hello.stats,
    lanOrigin: hello.lanOrigin,
    network: hello.network || {},
    authConfig: hello.auth,
    commands: hello.commands,
    season: hello.season || { id: null },
  });
  if (!store.state.profile) store.set({ profile: loadProfile(hello.avatars, hello.colors) });
  // Identify before any view sends room requests.
  await reidentify();
  if (!booted) {
    booted = true;
    route();
  }
});

net.on('connect', () => {
  if (booted && !store.state.connected) toast('Reconnected ✔', 'success');
  store.set({ connected: true });
});
net.on('disconnect', () => {
  store.set({ connected: false });
  toast('Connection lost — reconnecting…', 'warn', 4000);
});
net.on('rooms:list', (rooms) => store.set({ publicRooms: rooms }));
// the internet link coming on or off (see server/core/Tunnel.js)
net.on('server:network', (network) => store.set({ network }));
// your money (and what you've bought): pushed whenever it changes
net.on('wallet', ({ wallet, earned, why, title, quiet } = {}) => {
  if (wallet) store.set({ wallet });
  // (a game's mission paid: quiet when the game is celebrating it on screen itself)
  if (earned > 0 && !quiet) toast(why === 'mission' ? `🎯 Mission complete${title ? `: ${title}` : ''} · +$${earned.toLocaleString()}` : `💵 +$${earned.toLocaleString()} for that round`, 'success', why === 'mission' ? 5000 : 3500);
});
net.on('server:stats', (stats) => store.set({ stats }));
// the season flipped by staff (core/season.js changes the look and the music at once, no refresh)
net.on('season', (season) => store.set({ season: season || { id: null } }));
// staff renamed you (name), or gave you your own name back (own)
net.on('profile:named', ({ name, own } = {}) => {
  adoptName(name, Boolean(name), own);
  toast(name ? `✨ A staff member renamed you to ${name}.` : '✨ You can choose your own name again.', 'info', 4000);
});

// Staff-driven events
net.on('fx', runFx);
net.on('nav:force', ({ path, reason }) => {
  if (reason) toast(reason, 'success', 4000);
  if (typeof path === 'string' && path.startsWith('/')) navigate(path);
});
// the room you have to stay in (or null: free again). Re-route only when it changes where you are.
net.on('room:home', ({ code } = {}) => {
  const was = home();
  store.set({ home: code || null });
  if (was === home()) return;
  if (!code) store.set({ otherTab: false });
  if (booted && (code ? location.pathname !== `/room/${code}` || store.state.profile.isNew : app.querySelector('.gate-card'))) route();
});
// (staff) what's being held, for the staff tools
net.on('staff:hold', ({ hold, reason } = {}) => {
  const was = store.state.hold;
  store.set({ hold: hold || null });
  if (hold && (!was || was.code !== hold.code)) toast(`🧲 Holding everyone in "${hold.name}" (${hold.by}).`, 'success', 4000);
  if (!hold && was) toast(`🧲 Everyone is free again${reason ? ` (${reason})` : ''}.`, 'success', 5000);
});
net.on('banned', (ban) => {
  store.set({ banned: ban });
  route();
});
net.on('auth:changed', () => reidentify().then(() => route()));
// accounts: staff reset your password (signed out everywhere), or changed your username
net.on('account:signedOut', ({ reason } = {}) => {
  dropAccount();
  toast(reason || 'You were signed out of your account.', 'warn', 6000);
  reidentify();
});
net.on('account:renamed', ({ name, reason } = {}) => {
  reidentify();
  toast(reason || `✨ A staff member changed your username to ${name}.`, 'info', 5000);
});
// signed in or out in another tab of this browser: this one follows
window.addEventListener('storage', (e) => {
  if (e.key === ACCOUNT_KEY && booted && Boolean(e.newValue) !== Boolean(e.oldValue)) reidentify().then(() => route());
});
