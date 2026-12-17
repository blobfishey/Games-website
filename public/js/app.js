import { net, store } from './core/net.js';
import { loadProfile, saveProfile } from './core/profile.js';
import { toast, clear, h } from './core/ui.js';
import { resumeSession, getAccountToken, signOutAccount, dropAccount, ACCOUNT_KEY } from './core/auth.js';
import { developerCheck } from './core/developer.js';
import { openSignIn } from './views/account.js';
import { runFx } from './core/fx.js';
import './core/power.js';
import './core/lag.js';
import './core/helping.js';
import './core/season.js';
import { initAdvent } from './core/advent.js';
import { hideLoader, expectRoom, roomPath } from './core/loader.js';
import { showLock } from './core/update.js';
import { HomeView } from './views/home.js';
import { RoomView } from './views/room.js';

const app = document.getElementById('app');
let view = null;
let booted = false;
if (roomPath()) expectRoom();

function navigate(path, { replace = false } = {}) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState']({}, '', path);
  route();
}

let routeSeq = 0;
async function route() {
  if (view && view.keep && view.keep()) return;
  const seq = ++routeSeq;
  if (view) {
    try { view.destroy(); } catch (err) { console.error('view destroy failed', err); }
  }
  view = null;
  clear(app);
  window.scrollTo(0, 0);
  if (!roomPath()) hideLoader(true);
  if (store.state.banned) {
    app.append(banScreen(store.state.banned));
    return;
  }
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
    if (store.state.hub) expectRoom(); else hideLoader(true);
    const gate = store.state.hub ? await hubGate() : null;
    if (seq !== routeSeq) return;
    view = gate ? gate.roomView({ code, navigate, reidentify, reroute: route, RoomView }) : RoomView({ code, navigate });
  } else if (location.pathname === '/helper' && store.state.games.some((g) => g.helpers)) {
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
    const gate = store.state.hub ? await hubGate() : null;
    if (seq !== routeSeq) return;
    if (gate && gate.wants3d() && store.state.profile && store.state.profile.isNew) { app.append(nameGate()); return; }
    view = gate ? gate.homeView({ navigate, reidentify, reroute: route, HomeView }) : HomeView({ navigate, reidentify });
  }
  app.append(view.el);
}

const hubGate = () => import('./core/hubGate.js').catch((err) => { console.warn('3D lobby:', err); return null; });

function hubChanged(on, classic) {
  const same = Boolean(store.state.hub) === on && Boolean(store.state.hubClassic) === classic;
  if (same) return;
  store.set({ hubClassic: classic });
  store.set({ hub: on });
  if (booted && location.pathname === '/') route();
}

window.addEventListener('popstate', (e) => { if (window.bullisPopGuard && window.bullisPopGuard(e)) return; route(); });

function banScreen({ reason, until }) {
  return h('div.ban-screen', h('div.card',
    h('div.big', '🚫'),
    h('h2', 'You\'ve been banned'),
    h('p.muted', until ? `Until ${new Date(until).toLocaleString()}` : 'Permanently.'),
    reason && h('p', `Reason: ${reason}`),
    h('p.hint', 'Talk to a staff member if you think this is a mistake.'),
    getAccountToken() && h('button.btn.btn-sm.btn-ghost', { style: { marginTop: '10px' }, onclick: () => signOutAccount(reidentify) }, 'Sign out of this account')));
}

const home = () => store.state.home || null;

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
    h('p.hint', { style: { marginTop: '12px' } }, 'Have an account? ',
      h('button.linkish', { onclick: () => openSignIn(reidentify, { onDone: () => route() }) }, 'Sign in'))));
}

function otherTabScreen() {
  return h('div.ban-screen', h('div.card.gate-card',
    h('h2', 'You\'re playing in another tab'),
    h('button.btn.btn-primary', { style: { marginTop: '14px' }, onclick: () => { store.set({ otherTab: false }); route(); } }, 'Play here instead')));
}

function adoptName(name, named, own = null) {
  const p = store.state.profile;
  if (!p) return;
  const next = name || own;
  if (next && next !== p.name) { p.name = next; saveProfile(p); }
  store.set({ profile: p, named: Boolean(named) });
}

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

async function reidentify() {
  await resumeSession();
  if (!getAccountToken() && store.state.profile.anonName != null) adoptAccount(null);
  const res = await net.request('profile:set', store.state.profile);
  if (res.banned) {
    store.set({ banned: res.banned });
    route();
    return false;
  }
  const wasBanned = Boolean(store.state.banned);
  const wasHome = home();
  const hubWas = Boolean(store.state.hub);
  if (res.games) store.set({ games: res.games, commands: res.commands });
  const classicWas = Boolean(store.state.hubClassic);
  store.set({ hubClassic: Boolean(res.classic) });
  adoptAccount(res.account || null);
  adoptName(res.named ? res.profile.name : null, res.named);
  store.set({ banned: null, me: res.profile.id, auth: res.user, account: res.account || null, incognito: res.incognito, wallet: res.wallet || null, home: res.home || null, hold: res.hold || null, identifiedAt: Date.now() });
  developerCheck(res);
  if (wasBanned || (booted && wasHome !== home())) { store.set({ hub: Boolean(res.hub) }); route(); } else if (hubWas !== Boolean(res.hub) || (res.hub && classicWas !== Boolean(res.classic))) { store.set({ hub: Boolean(res.hub) }); if (booted && location.pathname === '/') route(); }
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
net.on('server:network', (network) => store.set({ network }));
net.on('wallet', ({ wallet, earned, why, title, quiet } = {}) => {
  if (wallet) store.set({ wallet });
  if (earned > 0 && !quiet) toast(why === 'mission' ? `🎯 Mission complete${title ? `: ${title}` : ''} · +$${earned.toLocaleString()}` : `💵 +$${earned.toLocaleString()} for that round`, 'success', why === 'mission' ? 5000 : 3500);
});
net.on('server:stats', (stats) => store.set({ stats }));
net.on('season', (season) => store.set({ season: season || { id: null } }));
net.on('profile:named', ({ name, own } = {}) => {
  adoptName(name, Boolean(name), own);
  toast(name ? `✨ A staff member renamed you to ${name}.` : '✨ You can choose your own name again.', 'info', 4000);
});

net.on('hub:state', ({ on, classic } = {}) => hubChanged(Boolean(on), Boolean(classic)));
net.on('fx', runFx);
net.on('nav:force', ({ path, reason }) => {
  if (reason) toast(reason, 'success', 4000);
  if (typeof path === 'string' && path.startsWith('/')) navigate(path);
});
net.on('room:home', ({ code } = {}) => {
  const was = home();
  store.set({ home: code || null });
  if (was === home()) return;
  if (!code) store.set({ otherTab: false });
  if (booted && (code ? location.pathname !== `/room/${code}` || store.state.profile.isNew : app.querySelector('.gate-card'))) route();
});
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
net.on('lock:state', (lock = {}) => {
  showLock(lock);
  if (lock.signedOut) adoptAccount(null);
  const redraw = lock.signedOut || (!lock.locked && Boolean(getAccountToken()));
  reidentify().then(() => { if (redraw) route(); });
});
net.on('account:signedOut', ({ reason } = {}) => {
  dropAccount();
  toast(reason || 'You were signed out of your account.', 'warn', 6000);
  reidentify();
});
net.on('account:renamed', ({ name, reason } = {}) => {
  reidentify();
  toast(reason || `✨ A staff member changed your username to ${name}.`, 'info', 5000);
});
window.addEventListener('storage', (e) => {
  if (e.key === ACCOUNT_KEY && booted && Boolean(e.newValue) !== Boolean(e.oldValue)) reidentify().then(() => route());
});
