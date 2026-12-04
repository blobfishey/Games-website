// Screen effects that staff can trigger on players ("troll zone"). Every effect is temporary.
import { h, confetti } from './ui.js';
import { sound } from './sound.js';

const CLASS_FX = {
  flip: 'fx-flip',
  spin: 'fx-spin',
  rainbow: 'fx-rainbow',
  invert: 'fx-invert',
  drunk: 'fx-drunk',
  tiny: 'fx-tiny',
  comic: 'fx-comic',
  disco: 'fx-disco',
  earthquake: 'fx-earthquake',
};
const timers = new Map();

function classFx(cls, seconds) {
  const root = document.documentElement;
  clearTimeout(timers.get(cls));
  root.classList.add(cls);
  timers.set(cls, setTimeout(() => root.classList.remove(cls), seconds * 1000));
}

function emojiRain(emoji, seconds) {
  const layer = h('div.fx-rain', { 'aria-hidden': 'true' });
  document.body.append(layer);
  const end = Date.now() + seconds * 1000;
  const spawn = () => {
    if (Date.now() > end) {
      setTimeout(() => layer.remove(), 4000);
      return;
    }
    for (let i = 0; i < 3; i++) {
      const drop = h('span', {
        style: {
          left: `${Math.random() * 100}vw`,
          fontSize: `${22 + Math.random() * 30}px`,
          animationDuration: `${2.2 + Math.random() * 2}s`,
        },
      }, emoji);
      layer.append(drop);
      setTimeout(() => drop.remove(), 4500);
    }
    setTimeout(spawn, 120);
  };
  spawn();
}

function banner(text, style, seconds) {
  document.querySelectorAll('.fx-banner').forEach((b) => b.remove());
  const el = h(`div.fx-banner.${style || 'info'}`, { role: 'status' },
    h('span.fx-banner-icon', style === 'party' ? '🎉' : style === 'alert' ? '🚨' : '📢'),
    h('span', text),
    h('button.fx-banner-x', { 'aria-label': 'Dismiss', onclick: () => el.remove() }, '×'));
  document.body.append(el);
  sound.play(style === 'alert' ? 'airhorn' : 'heart');
  if (style === 'party') confetti({ count: 200 });
  setTimeout(() => el.remove(), seconds * 1000);
}

export function runFx(fx) {
  if (!fx || typeof fx !== 'object') return;
  const seconds = Math.min(60, Math.max(1, Number(fx.duration) || 10));
  switch (fx.type) {
    case 'confetti':
      confetti({ count: 260 });
      setTimeout(() => confetti({ count: 200 }), 600);
      sound.play('win');
      break;
    case 'boom':
      sound.play('boom');
      classFx('fx-shake', 0.7);
      classFx('fx-flash', 0.5);
      break;
    case 'shake':
      classFx('fx-shake', 0.7);
      break;
    case 'emojiRain':
      emojiRain(fx.emoji || '🎉', seconds);
      break;
    case 'sound':
      sound.play(fx.sound);
      break;
    case 'banner':
      banner(fx.text, fx.style, Math.max(seconds, 6));
      break;
    default:
      if (CLASS_FX[fx.type]) {
        classFx(CLASS_FX[fx.type], fx.type === 'spin' ? Math.min(seconds, 4) : seconds);
        if (fx.type === 'disco') sound.play('drumroll');
      }
  }
}
