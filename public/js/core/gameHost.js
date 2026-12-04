// Loads a game's client module (public/games/<id>/client.js) and bridges it to the room.
//
// A game client module default-exports:
//   {
//     mount(rootEl, ctx) {
//       return {
//         onState(state) {},          // full snapshot from the server's getState()
//         onEvent(type, payload) {},  // transient events from the server's emit()
//         onRoom(room) {},            // room snapshot changed (names, avatars, connections)
//         destroy() {},               // remove listeners / timers
//       };
//     },
//   }
//
// ctx (passed to mount):
//   ctx.me            your player id
//   ctx.meta          the game's public meta (name, settings schema, ...)
//   ctx.settings()    settings for the current round
//   ctx.send(type, payload)   → server onAction(playerId, type, payload)
//   ctx.room()        latest room snapshot
//   ctx.player(id)    room player { id, name, avatar, color, isBot, connected }
//   ctx.isHost()
//   ctx.serverNow()   Date.now() corrected for server clock skew
//   ctx.sound         play('boom'), define(name, fn)
//   ctx.ui            { h, clear, esc, toast, avatar, confetti }
//   ctx.fullscreen    { toggle(), active() }: the whole game area full screen (the room bar has a button too)
//   ctx.help          helper computers (games with meta.helpers: core/helping.js): view() → a faster computer's
//                     stream of your 3D view (or null), onView(fn) when one starts; wanted()/setWanted(on) (be helped),
//                     canHelp()/helping()/setHelping(on) (help others: for a settings switch). In a helper's hidden frame, the
//                     game gets ctx.drawFor instead (public/js/draw.js): draw only the 3D world, for someone else.

import { net, store } from './net.js';
import { sound } from './sound.js';
import { h, clear, esc, toast, avatar, confetti } from './ui.js';
import { view as helpView, onView as onHelpView, wantsHelp, setWant, can as helpCan, agreed as helpAgreed, setAgree } from './helping.js';

const modules = new Map();

export function loadGameClient(meta) {
  if (meta.style && !document.querySelector(`link[data-game-style="${meta.id}"]`)) {
    document.head.append(h('link', { rel: 'stylesheet', href: meta.style, 'data-game-style': meta.id }));
  }
  if (!modules.has(meta.id)) {
    modules.set(meta.id, import(meta.client).then((m) => m.default).catch((err) => {
      modules.delete(meta.id);
      throw err;
    }));
  }
  return modules.get(meta.id);
}

/** Put an element full screen (or leave full screen). Resolves false if the browser won't. */
export function toggleFullscreen(el) {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    return Promise.resolve(exit && exit.call(document)).then(() => true, () => false);
  }
  const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
  if (!req) {
    toast({ type: 'warn', text: 'Fullscreen isn\'t available in this browser.' });
    return Promise.resolve(false);
  }
  return Promise.resolve(req.call(el)).then(() => true, () => {
    toast({ type: 'warn', text: 'The browser blocked fullscreen. Try the button again.' });
    return false;
  });
}

export class GameHost {
  constructor(root, meta) {
    this.root = root;
    this.meta = meta;
    this.instance = null;
    this.pending = null;
    this.offset = 0;
    this.destroyed = false;
    const me = store.state.me;
    this.ctx = {
      me,
      meta,
      settings: () => store.state.room?.settings || {},
      send: (type, payload) => net.send('game:action', { type, payload }),
      room: () => store.state.room,
      player: (id) => store.state.room?.players.find((p) => p.id === id) || null,
      isHost: () => store.state.room?.hostId === me,
      serverNow: () => Date.now() + this.offset,
      sound,
      ui: { h, clear, esc, toast, avatar, confetti },
      /** Room chat from inside a game (e.g. a fullscreen chat overlay). Listeners are removed on destroy. */
      onChat: (fn) => {
        const off = net.on('room:chat', fn);
        this.offs.push(off);
        return off;
      },
      sendChat: (text) => net.send('room:chat', text),
      fullscreen: {
        toggle: () => toggleFullscreen(root),
        active: () => Boolean(document.fullscreenElement || document.webkitFullscreenElement),
      },
      help: meta.helpers ? { // (null for a game that doesn't use helper computers, or has them on hold)
        view: () => helpView(),
        onView: (fn) => { const off = onHelpView(fn); this.offs.push(off); return off; },
        can: () => helpCan.view, // (this browser can show a stream)
        wanted: () => wantsHelp(), // (and they haven't turned it off)
        setWanted: (on) => setWant(on),
        canHelp: () => helpCan.draw, // (this browser can draw for a slower one)
        helping: () => helpAgreed(), // (its player said yes to helping others)
        setHelping: (on) => setAgree(on),
      } : null,
    };
    this.offs = [];
  }

  async start() {
    clear(this.root);
    this.root.append(h('div.boot', { style: { minHeight: '300px' } }, h('div.boot-bomb', this.meta.icon), `Loading ${this.meta.name}…`));
    try {
      const mod = await loadGameClient(this.meta);
      if (this.destroyed) return;
      clear(this.root);
      this.instance = mod.mount(this.root, this.ctx) || {};
      if (this.pending) this.state(this.pending);
      this.pending = null;
    } catch (err) {
      console.error(err);
      clear(this.root);
      this.root.append(h('div.empty', h('div.big', '😵'), `Couldn't load ${this.meta.name}.`));
    }
  }

  state(s) {
    if (s && s.serverNow) this.offset = s.serverNow - Date.now();
    if (!this.instance) {
      this.pending = s;
      return;
    }
    this._safe('onState', s);
  }

  event(type, payload) {
    if (this.instance) this._safe('onEvent', type, payload);
  }

  room(r) {
    if (this.instance) this._safe('onRoom', r);
  }

  _safe(method, ...args) {
    try {
      this.instance[method] && this.instance[method](...args);
    } catch (err) {
      console.error(`[${this.meta.id}] ${method} failed`, err);
    }
  }

  destroy() {
    this.destroyed = true;
    this.offs.forEach((off) => off());
    if (this.instance) this._safe('destroy');
    this.instance = null;
    clear(this.root);
  }
}
