// Persistent player identity, kept in this browser's localStorage.

const KEY = 'bullis.profile';
const ADJ = ['Swift', 'Clever', 'Mighty', 'Sneaky', 'Jolly', 'Turbo', 'Cosmic', 'Sly', 'Brave', 'Witty', 'Zippy', 'Lucky'];
const NOUN = ['Otter', 'Falcon', 'Panda', 'Badger', 'Lynx', 'Comet', 'Wombat', 'Koala', 'Gecko', 'Moose', 'Yak', 'Narwhal'];

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function loadProfile(avatars = [], colors = []) {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore */ }
  if (!p || typeof p.id !== 'string' || p.id.length < 12) {
    p = {
      id: randomId(),
      name: `${pick(ADJ)}${pick(NOUN)}`,
      avatar: pick(avatars.length ? avatars : ['😀']),
      color: pick(colors.length ? colors : ['#8b5cf6']),
      isNew: true,
    };
  }
  if (avatars.length && !avatars.includes(p.avatar)) p.avatar = pick(avatars);
  if (colors.length && !colors.includes(p.color)) p.color = pick(colors);
  saveProfile(p);
  return p;
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
