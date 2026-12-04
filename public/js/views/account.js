// The sign-up and sign-in screens for accounts (a username and a password). See server/core/Accounts.js.
import { h, modal } from '../core/ui.js';
import { store } from '../core/net.js';
import { createAccount, signInAccount } from '../core/auth.js';

/** A small form in a modal: Enter submits, errors show inside it (it stays open till it works). */
function accountModal({ title, fields, note, submit, label, other }) {
  const err = h('div.form-error', { role: 'alert' });
  const inputs = fields.map((f) => h('input.input', {
    type: f.type || 'text', value: f.value || '', placeholder: f.placeholder || '', maxlength: f.max || 128,
    autocomplete: f.autocomplete, 'aria-label': f.label, disabled: Boolean(f.locked), name: f.name,
    spellcheck: 'false', autocapitalize: 'off',
  }));
  let busy = false;
  const go = async () => {
    if (busy) return false;
    busy = true;
    err.textContent = '';
    const btn = box.querySelector('.modal-actions .btn-primary');
    if (btn) btn.disabled = true;
    const msg = await submit(inputs.map((i) => i.value)).catch((e) => e.message || 'Something went wrong.');
    busy = false;
    if (btn) btn.disabled = false;
    if (msg) { err.textContent = msg; return false; }
    return true;
  };
  const body = h('form.form-grid.account-form', { onsubmit: (e) => e.preventDefault() },
    fields.map((f, i) => h('div', h('label.label', f.label), inputs[i], f.hint && h('div.hint', f.hint))),
    note,
    err,
    other && h('p.hint', { style: { margin: 0 } }, other.text, ' ', h('button.linkish', { type: 'button', onclick: () => { close(); other.open(); } }, other.link)));
  inputs.forEach((input) => input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    go().then((ok) => ok && close());
  }));
  const close = modal({ title, body, actions: [{ label: 'Cancel', class: 'btn-ghost' }, { label, class: 'btn-primary', onClick: go }] });
  const box = body.closest('.modal');
  setTimeout(() => (inputs.find((i) => !i.disabled && !i.value) || inputs.find((i) => !i.disabled))?.focus(), 40);
  return close;
}

/** Create an account: keeps what this browser has now (money, unlocks, stats). */
export function openSignUp(reidentify, { onDone = null } = {}) {
  const p = store.state.profile || {};
  const named = Boolean(store.state.named); // (a staff-given name: it becomes the username)
  const w = store.state.wallet;
  return accountModal({
    title: '🔑 Create an account',
    label: 'Create account',
    fields: [
      { label: 'Username', name: 'username', value: p.name || '', max: 20, autocomplete: 'username', locked: named,
        hint: named ? '🔒 A staff member set your name, so it\'s your username.' : 'This is your name everywhere. Nobody else can have it.' },
      { label: 'Password', name: 'password', type: 'password', autocomplete: 'new-password', hint: 'At least 6 characters.' },
      { label: 'Password again', name: 'password2', type: 'password', autocomplete: 'new-password' },
    ],
    note: h('div.account-note',
      h('div', '✨ What you have now comes with you: ', h('b', w ? `💵 $${w.money.toLocaleString()}` : 'your money'), ', your unlocks and your stats.'),
      h('div.hint', 'Sign in on any computer to get them there. There\'s no email: if you forget your password, ask a staff member for a new one.')),
    submit: async ([username, pw, pw2]) => {
      if (!named && !username.trim()) return 'Pick a username.';
      if (pw.length < 6) return 'Passwords need at least 6 characters.';
      if (pw !== pw2) return 'The two passwords don\'t match.';
      const res = await createAccount(named ? p.name : username, pw, reidentify);
      if (!res.ok) return res.error || 'Could not make your account.';
      if (onDone) onDone();
      return null;
    },
    other: { text: 'Already have one?', link: 'Sign in', open: () => openSignIn(reidentify, { onDone }) },
  });
}

/** Sign in: this browser becomes your account (what it had stays here for when you sign out). */
export function openSignIn(reidentify, { onDone = null } = {}) {
  return accountModal({
    title: '🔑 Sign in',
    label: 'Sign in',
    fields: [
      { label: 'Username', name: 'username', max: 20, autocomplete: 'username' },
      { label: 'Password', name: 'password', type: 'password', autocomplete: 'current-password' },
    ],
    note: h('div.hint', { style: { margin: 0 } }, 'Forgot your password? A staff member can set you a new one.'),
    submit: async ([username, pw]) => {
      if (!username.trim() || !pw) return 'Type your username and password.';
      const res = await signInAccount(username, pw, reidentify);
      if (!res.ok) return res.error || 'Could not sign in.';
      if (onDone) onDone();
      return null;
    },
    other: { text: 'New here?', link: 'Create an account', open: () => openSignUp(reidentify, { onDone }) },
  });
}
