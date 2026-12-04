'use strict';

const crypto = require('crypto');

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O to avoid confusion

function randomCode(length = 4) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function randomId(bytes = 8) {
  return crypto.randomBytes(bytes).toString('hex');
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/** Trim, collapse whitespace, strip control chars, and cap length. */
function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

const AVATARS = [
  '😀', '😎', '🤓', '🥳', '🤠', '👻', '🤖', '👽', '🐱', '🐶', '🦊', '🐼',
  '🐸', '🐵', '🦁', '🐯', '🐨', '🐙', '🦄', '🐝', '🦖', '🐧', '🦉', '🐢',
  '🍕', '🌮', '🍩', '☕', '🚀', '⚡', '🔥', '🌈', '🎸', '🎮', '💎', '🧠',
];

const COLORS = [
  '#ff5d5d', '#ff9f43', '#feca57', '#1dd1a1', '#10ac84', '#48dbfb',
  '#2e86de', '#5f27cd', '#a55eea', '#ff6bcb', '#ee5a24', '#c8d6e5',
];

/**
 * Validate & coerce a settings object against a game's settings schema.
 * Unknown keys are dropped; invalid values fall back to the previous/default value.
 * Only keys present in `incoming` are validated — untouched keys keep their previous value
 * (so a staff override like a 0.1s fuse survives the host changing some other setting).
 * `unbounded` (staff): numbers may be any finite value — no min/max/step.
 */
function applySettingsSchema(schema, incoming, previous = {}, { unbounded = false } = {}) {
  const out = {};
  for (const field of schema || []) {
    const fallback = field.key in previous ? previous[field.key] : field.default;
    if (!(incoming && field.key in incoming)) {
      out[field.key] = fallback;
      continue;
    }
    const raw = incoming[field.key];
    switch (field.type) {
      case 'number': {
        const n = Number(raw);
        if (!Number.isFinite(n)) { out[field.key] = fallback; break; }
        if (unbounded) { out[field.key] = n; break; }
        const step = field.step || 1;
        const snapped = Math.round(n / step) * step;
        out[field.key] = clamp(Number(snapped.toFixed(4)), field.min ?? -Infinity, field.max ?? Infinity);
        break;
      }
      case 'boolean':
        out[field.key] = typeof raw === 'boolean' ? raw : Boolean(fallback);
        break;
      case 'select': {
        const values = field.options.map((o) => o.value);
        out[field.key] = values.includes(raw) ? raw : fallback;
        break;
      }
      case 'text':
        out[field.key] = cleanText(String(raw ?? ''), field.maxLength || 200);
        break;
      default:
        out[field.key] = fallback;
    }
  }
  return out;
}

module.exports = {
  randomCode,
  randomId,
  randInt,
  pick,
  shuffle,
  clamp,
  cleanText,
  applySettingsSchema,
  AVATARS,
  COLORS,
};
