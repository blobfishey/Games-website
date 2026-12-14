// Push updates (server/core/Updater.js). The page reloads itself when the server comes back on another version and says
// "Updating…" while it restarts; updatePanel() is the home page's "Check for updates" / "Push update" buttons (only
// for the server's own computer and staff: the server decides, and checks again on every press).

import { net, store } from './net.js';
import { h, clear, toast, modal } from './ui.js';

// the version this page's files came from (in index.html); a page without it takes the first one it hears
let mine = document.querySelector('meta[name="bullis-version"]')?.content || null;
const RELOADED = 'bullis.updated';
let overlay = null;
let slow = 0;

function showUpdating() {
  if (overlay) return;
  if (document.pointerLockElement) document.exitPointerLock();
  const later = h('p.hint', { hidden: true }, 'Taking a while? The server\'s window on the host computer says what\'s happening.');
  overlay = h('div.update-overlay', { role: 'alert' }, h('div.card.card-pad',
    h('div.big', '⬆️'), h('h2', 'Updating…'), h('p.muted', 'The page reloads by itself when the new version is ready.'), later));
  document.body.append(overlay);
  slow = setTimeout(() => { later.hidden = false; }, 90_000);
}

function hideUpdating() {
  clearTimeout(slow);
  if (overlay) overlay.remove();
  overlay = null;
}

const remembered = () => { try { return JSON.parse(sessionStorage.getItem(RELOADED)); } catch { return null; } };

function reload(version) {
  // (never round and round: the same switch only once a minute)
  const key = `${mine}>${version}`;
  const last = remembered();
  if (last && last.key === key && Date.now() - last.at < 60_000) { hideUpdating(); return; }
  showUpdating();
  try { sessionStorage.setItem(RELOADED, JSON.stringify({ key, at: Date.now(), say: true })); } catch { /* fine */ }
  // (a room doesn't live through a restart: back to the front page)
  if (location.pathname.startsWith('/room/')) location.replace('/'); else location.reload();
}

{
  const last = remembered();
  if (last && last.say && Date.now() - last.at < 30_000) {
    sessionStorage.setItem(RELOADED, JSON.stringify({ ...last, say: false }));
    setTimeout(() => toast('✨ Updated to the newest version', 'success', 4000), 500);
  }
}

net.on('update:version', async ({ version } = {}) => {
  if (!mine) mine = version;
  if (version && version !== mine) { reload(version); return; }
  if (!overlay) return;
  // (back on the same version: the update didn't go in)
  hideUpdating();
  const s = await net.request('update:status');
  toast((s.ok && (s.note || s.message)) || 'The server is back.', 'info', 6000);
});
net.on('update:restarting', showUpdating);

const LABEL = { A: 'new', M: 'changed', D: 'removed' };

async function pushUpdate(button) {
  button.disabled = true;
  button.textContent = 'Checking…';
  const res = await net.request('update:preview', {}, 180_000);
  button.disabled = false;
  button.textContent = '⬆️ Push update';
  if (!res.ok) { modal({ title: 'Not pushed', body: h('p', res.error), actions: [{ label: 'OK' }] }); return; }
  if (res.nothing) { toast('Nothing new to push.', 'info'); return; }
  modal({
    title: `Push ${res.files.length} changed file${res.files.length === 1 ? '' : 's'}?`,
    body: h('div',
      h('p.muted', 'They go to GitHub, which is public. Every server with auto-update on installs them within a minute and restarts straight away, even mid-round. This server restarts too.'),
      h('ul.update-files', res.files.map(([status, file]) => h('li', h('span.chip', LABEL[status] || status), ` ${file}`)))),
    actions: [
      { label: 'Cancel', class: 'btn-ghost' },
      {
        label: 'Push update',
        class: 'btn-primary',
        onClick: async () => {
          toast('Pushing…', 'info', 4000);
          const r = await net.request('update:push', { token: res.token }, 300_000);
          if (r.ok) toast('✅ Pushed! Restarting…', 'success', 5000);
          else modal({ title: 'Not pushed', body: h('p', r.error), actions: [{ label: 'OK' }] });
        },
      },
    ],
  });
}

/** The home page's update bar. Empty and hidden for everyone the server says no to. */
export function updatePanel(cleanups) {
  const el = h('section.update-bar', { hidden: true }); // (not a .card: winter hangs snow and holly on those)
  let s = null;
  const render = () => {
    el.hidden = !(s && s.ok);
    if (el.hidden) return;
    clear(el);
    const push = h('button.btn.btn-sm.btn-primary', { onclick: () => pushUpdate(push) }, '⬆️ Push update');
    const check = h('button.btn.btn-sm', {
      onclick: async () => {
        check.disabled = true;
        const r = await net.request('update:check', {}, 180_000);
        check.disabled = false;
        if (r.ok) { s = r; render(); toast(r.message || r.note || 'Checked.', r.state === 'failed' || r.state === 'skipped' ? 'warn' : 'info', 6000); } else toast(r.error, 'error');
      },
    }, '🔄 Check for updates');
    const what = [
      s.version ? `Version ${s.version}` : 'No version (not a git copy)',
      s.message,
      s.note && s.note !== s.message ? s.note : null,
      s.role === 'receiver' && !s.auto ? 'Auto-update is off.' : null,
      s.role === 'publisher' ? 'This computer pushes updates.' : null,
      s.pushHint,
    ].filter(Boolean).join(' · ');
    // (the DOM's own append writes out a false as text)
    el.append(...[h('div.grow.update-text', what), s.state !== 'off' && check, s.canPush && push].filter(Boolean));
  };
  const load = async () => { s = await net.request('update:status'); render(); };
  cleanups.push(net.on('update:status', (v) => { s = v; render(); }), store.on('auth', load), store.on('identifiedAt', load));
  load();
  return el;
}
