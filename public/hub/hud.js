import { h, add, clear } from '../js/core/ui.js';
import { store } from '../js/core/net.js';
import { soundButton } from '../js/views/shared.js';

const KEEP = 40;

export function createHud(root, { touch, classic, navigate, say, emote, interact, onTyping, onTyped = null, words = null }) {
  const offs = [];
  const online = h('span.hub-chip');
  const money = h('span.hub-chip');
  const staff = h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Staff panel', onclick: () => navigate('/staff') }, '🛡️', h('span.hide-sm', ' Staff'));
  const old = h('button.btn.btn-sm.hub-btn.hub-classic', { type: 'button', title: 'Use the classic website', onclick: classic }, '💻 Classic site');
  const paint = () => {
    const { stats, wallet, auth, connected, hubClassic } = store.state;
    old.hidden = !hubClassic;
    online.textContent = connected === false ? 'Reconnecting…' : `🟢 ${stats.online} online`;
    money.textContent = wallet ? `💵 $${wallet.money.toLocaleString()}` : '';
    money.hidden = !wallet;
    staff.hidden = !(auth && auth.staff);
  };
  for (const key of ['stats', 'wallet', 'auth', 'connected', 'hubClassic']) offs.push(store.on(key, paint));
  paint();

  const extra = h('span.hub-extra');
  const keyed = (label, button) => { if (!touch) button.append(h('span.hub-key', { 'aria-hidden': 'true' }, label)); return button; };
  const top = h('div.hub-top',
    old,
    extra,
    h('div.hub-spacer'),
    online, money, staff,
    keyed('1', h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Wave (1)', 'aria-label': 'Wave', onclick: (e) => { e.currentTarget.blur(); emote('wave'); } }, '👋')),
    keyed('2', h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Dance (2)', 'aria-label': 'Dance', onclick: (e) => { e.currentTarget.blur(); emote('dance'); } }, '💃')),
    keyed('T', h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Chat (T or Enter)', 'aria-label': 'Chat', onclick: () => openChat() }, '💬')),
    soundButton());

  const list = h('div.hub-log', { 'aria-live': 'polite' });
  const input = h('input.input', { maxlength: 300, placeholder: 'Say something…', 'aria-label': 'Chat message', autocomplete: 'off', enterkeyhint: 'send' });
  const form = h('form.hub-say', {
    hidden: true,
    onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      input.value = '';
      if (text) say(text);
      closeChat();
      if (onTyped) onTyped();
    },
  }, input, h('button.btn.btn-sm.btn-go', { type: 'submit' }, 'Send'));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChat(); if (onTyped) onTyped(); } });
  input.addEventListener('blur', () => setTimeout(() => { if (!form.contains(document.activeElement) && !input.value) closeChat(); }, 150));
  const chat = h('div.hub-chat', list, form);

  function openChat() {
    form.hidden = false;
    chat.classList.add('open');
    if (onTyping) onTyping();
    input.focus();
  }
  function closeChat() {
    form.hidden = true;
    chat.classList.remove('open');
    input.blur();
  }

  function line(msg) {
    const el = h(`div.hub-line${msg.system ? '.system' : ''}`,
      !msg.system && h('b', { style: { color: msg.color } }, `${msg.staff ? '🛡️ ' : ''}${msg.name}: `),
      words ? words(msg) : msg.text);
    list.append(el);
    while (list.children.length > KEEP) list.firstChild.remove();
    list.scrollTop = list.scrollHeight;
    setTimeout(() => el.classList.add('old'), 12000);
  }

  const prompt = h('button.hub-prompt', { type: 'button', hidden: true, onclick: interact });
  let prompted = '';
  const help = h('div.hub-help', touch
    ? 'Left stick to walk · drag to look · E to use'
    : 'Click to look around · WASD walk · Shift run · E use · T chat · 1 wave · 2 dance');
  const fade = h('div.hub-fade');
  const helpTimer = setTimeout(() => help.classList.add('gone'), 14000);
  const look = h('div.hub-lockhint', { hidden: true }, 'Click to look around');
  add(root, top, h('div.hub-dot', { 'aria-hidden': 'true' }), prompt, chat, help, look, fade);

  return {
    extra,
    openChat,
    get typing() { return document.activeElement === input; },
    log: line,
    history(msgs) {
      clear(list);
      for (const m of msgs || []) line(m);
    },
    prompt(label) {
      if ((label || '') === prompted) return;
      prompted = label || '';
      prompt.hidden = !label;
      clear(prompt);
      if (label) add(prompt, !touch && h('span.kbd', 'E'), ' ', label);
    },
    fade(on) { fade.classList.toggle('on', on); },
    lockHint(on) { if (look.hidden === Boolean(on)) look.hidden = !on; },
    dispose() {
      clearTimeout(helpTimer);
      for (const off of offs) off();
      for (const el of [top, prompt, chat, help, look, fade, ...root.querySelectorAll('.hub-dot')]) el.remove();
    },
  };
}
