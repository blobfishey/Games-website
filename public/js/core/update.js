import { net, store } from './net.js';
import { h, clear, toast, modal } from './ui.js';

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
  const key = `${mine}>${version}`;
  const last = remembered();
  if (last && last.key === key && Date.now() - last.at < 60_000) { hideUpdating(); return; }
  showUpdating();
  try { sessionStorage.setItem(RELOADED, JSON.stringify({ key, at: Date.now(), say: true })); } catch {}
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
  hideUpdating();
  const s = await net.request('update:status');
  toast((s.ok && (s.note || s.message)) || 'The server is back.', 'info', 6000);
});
net.on('update:restarting', showUpdating);

let banner = null;
export function showLock({ locked, message, why } = {}) {
  if (!locked) { banner?.remove(); banner = null; return; }
  if (!banner) {
    banner = h('div.lock-banner', { role: 'alert' });
    document.body.prepend(banner);
  }
  banner.textContent = `🔒 ${message}${why ? ` (${why})` : ''}`;
}
net.on('server:hello', (hello) => showLock(hello.lock));

async function lockVersions(button) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Checking…';
  const res = await net.request('update:lockPreview', {}, 180_000);
  button.disabled = false;
  button.textContent = label;
  if (!res.ok) { modal({ title: 'Not locked', body: h('p', res.error), actions: [{ label: 'OK' }] }); return; }
  modal({
    title: res.resume ? 'Finish the lock?' : 'Lock?',
    body: h('div', res.resume
      ? h('p', 'A lock was started and didn\'t finish. This carries on from where it stopped.')
      : [
        h('p', 'Every other server has to be on the current code from now on. One that\'s older, or has changed files, or can\'t check, loses accounts, staff and leaderboards until it updates. Guests can still play there.'),
        h('p.muted', 'The shared accounts are saved to a backup file here, scrambled with a new code, and that code is pushed to GitHub. Signing in here keeps working. It takes up to a minute.'),
      ]),
    actions: [
      { label: 'Cancel', class: 'btn-ghost' },
      {
        label: res.resume ? 'Finish lock' : 'Lock',
        class: 'btn-primary',
        onClick: async () => {
          toast('Locking… this can take a minute.', 'info', 8000);
          const r = await net.request('update:lock', { token: res.token }, 600_000);
          if (r.ok) {
            toast(`🔒 Locked.${r.lost ? ` ${r.lost} unreadable account(s) are only in the backup.` : ''}`, 'success', 8000);
          } else modal({ title: 'Not locked', body: h('p', r.error), actions: [{ label: 'OK' }] });
          net.request('update:status').then((s) => { if (s.ok) window.dispatchEvent(new CustomEvent('bullis:update-status', { detail: s })); });
        },
      },
    ],
  });
}

async function toggleLock(button, on) {
  modal({
    title: on ? 'Turn the version lock off?' : 'Turn the version lock back on?',
    body: h('div', on
      ? [
        h('p', 'Every server goes back to needing the current, unmodified code to have accounts, staff and leaderboards. This is the normal state.'),
      ]
      : [
        h('p', 'Every other server gets accounts, staff and leaderboards back immediately, even if it\'s on an older or changed copy of the code. Guests already could play anywhere.'),
        h('p.muted', 'Nothing about the data changes: this only turns the version check off. Turn it back on any time.'),
      ]),
    actions: [
      { label: 'Cancel', class: 'btn-ghost' },
      {
        label: on ? 'Turn on' : 'Turn off',
        class: 'btn-primary',
        onClick: async () => {
          button.disabled = true;
          const r = await net.request('update:lockToggle', {}, 60_000);
          button.disabled = false;
          if (r.ok) toast(r.on ? '🔒 Version lock is back on.' : '🔓 Version lock is off: every server is open now.', 'success', 6000);
          else modal({ title: 'Not changed', body: h('p', r.error), actions: [{ label: 'OK' }] });
          net.request('update:status').then((s) => { if (s.ok) window.dispatchEvent(new CustomEvent('bullis:update-status', { detail: s })); });
        },
      },
    ],
  });
}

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

let warned = false;

export function updatePanel(cleanups) {
  const el = h('section.update-bar', { hidden: true });
  let s = null;
  const render = () => {
    el.hidden = !(s && s.ok);
    if (el.hidden) return;
    clear(el);
    const push = h('button.btn.btn-sm.btn-primary', { onclick: () => pushUpdate(push) }, '⬆️ Push update');
    const lock = h('button.btn.btn-sm', { onclick: () => lockVersions(lock) }, s.lockPending ? '🔒 Finish lock' : '🔒 Lock');
    const toggle = h('button.btn.btn-sm', { onclick: () => toggleLock(toggle, s.lockOn) }, s.lockOn ? '🔓 Turn lock off' : '🔒 Turn lock back on');
    const check = h('button.btn.btn-sm', {
      onclick: async () => {
        check.disabled = true;
        const r = await net.request('update:check', {}, 180_000);
        check.disabled = false;
        if (r.ok) { s = r; render(); toast(r.message || r.note || 'Checked.', r.state === 'failed' || r.state === 'skipped' ? 'warn' : 'info', 6000); } else toast(r.error, 'error');
      },
    }, '🔄 Check for updates');
    if (s.problem && !warned) { warned = true; toast(`⚠️ ${s.problem}`, 'warn', 15000); }
    const what = [
      s.problem ? `⚠️ ${s.problem}` : null,
      s.version ? `Version ${s.version}` : 'No version (not a git copy)',
      s.message,
      s.note && s.note !== s.message ? s.note : null,
      s.role === 'receiver' && !s.auto ? 'Auto-update is off.' : null,
      s.role === 'publisher' ? 'This computer pushes updates.' : null,
      s.pushHint,
    ].filter(Boolean).join(' · ');
    el.append(...[h('div.grow.update-text', what), s.state !== 'off' && check, s.canPush && push, s.canLock && lock, s.canToggleLock && toggle].filter(Boolean));
  };
  const load = async () => { s = await net.request('update:status'); render(); };
  const after = (e) => { s = e.detail; render(); };
  window.addEventListener('bullis:update-status', after);
  cleanups.push(() => window.removeEventListener('bullis:update-status', after));
  cleanups.push(net.on('update:status', (v) => { s = v; render(); }), store.on('auth', load), store.on('identifiedAt', load), store.on('developer', load));
  load();
  return el;
}
