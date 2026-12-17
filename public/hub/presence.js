import { net, store } from '../js/core/net.js';
import { makePerson } from './people.js';
import { createSync } from './sync.js';

const SEND_MS = 100;

export function createPresence({ T, scene, seats, hud, adopt, me }) {
  const group = new T.Group();
  scene.add(group);
  const others = new Map();
  const offs = [];
  const { api: sync, feed } = createSync({ others });
  const handlers = new Map();
  let space = null;
  let you = null;
  let socketId = null;
  let seq = 0;
  let sentAt = 0;
  let last = '';
  let retry = null;

  const on = (event, fn) => offs.push(net.on(event, fn));
  const pose = () => {
    const p = me();
    return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100, r: Math.round(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw)) * 100) / 100 };
  };

  function add(data) {
    drop(data.id);
    const person = makePerson(T, data);
    const o = { id: data.id, pid: data.pid || null, name: data.name || '', person, x: data.x, y: data.y, z: data.z, r: data.r, speed: 0, st: data.st && typeof data.st === 'object' ? { ...data.st } : {} };
    person.root.position.set(data.x, data.y, data.z);
    person.root.rotation.y = data.r;
    if (data.emote) person.emote(data.emote);
    if (data.seat) person.sit(seats.get(data.seat));
    group.add(person.root);
    adopt(person.root);
    others.set(data.id, o);
    feed.seen(o);
  }

  function drop(id) {
    const o = others.get(id);
    if (!o) return;
    o.person.dispose();
    others.delete(id);
  }

  function empty() { for (const id of [...others.keys()]) drop(id); }

  async function join(next, tries = 0) {
    space = next;
    const mine = ++seq;
    clearTimeout(retry);
    socketId = net.socket.id;
    const asked = performance.now();
    const res = await net.request('hub:join', { space, ...pose() });
    if (mine !== seq) return;
    if (!res || !res.ok) {
      if (tries < 5) retry = setTimeout(() => join(next, tries + 1), 1200);
      return;
    }
    you = res.you;
    last = '';
    empty();
    for (const p of res.players) add(p);
    feed.load(res, performance.now() - asked);
    if (space === 'lobby') hud.history(res.chat);
  }

  on('hub:enter', (p) => { if (space && p.id !== you) add(p); });
  on('hub:gone', ({ id }) => drop(id));
  on('hub:tick', (list) => {
    for (const [id, x, y, z, r] of list) {
      const o = others.get(id);
      if (o) Object.assign(o, { x, y, z, r });
    }
  });
  on('hub:look', (p) => { const o = others.get(p.id); if (o) { o.name = p.name || o.name; o.person.set(p); adopt(o.person.root); } });
  on('hub:emote', ({ id, kind }) => {
    const o = others.get(id);
    if (!o) return;
    if (kind === 'pet') { for (const fn of handlers.get('pet') || []) fn(o); return; }
    o.person.emote(kind);
  });
  on('hub:sit', ({ id, seat }) => others.get(id)?.person.sit(seat ? seats.get(seat) : null));
  on('hub:chat', (msg) => {
    if (space !== 'lobby') return;
    hud.log(msg);
    others.get(msg.from)?.person.say(msg.text);
  });
  on('room:chat', (msg) => {
    if (!space || space === 'lobby') return;
    hud.log(msg);
    if (msg.system) return;
    for (const o of others.values()) if (o.pid === msg.playerId) o.person.say(msg.text);
  });
  on('hub:ball', (b) => { for (const fn of handlers.get('ball') || []) fn(b); });
  on('hub:hockey', (d) => { for (const fn of handlers.get('hockey') || []) fn(d); });
  on('hub:dart', (d) => { for (const fn of handlers.get('dart') || []) fn(d); });
  on('hub:fx', (msg) => feed.fx(msg));
  on('hub:set', (msg) => feed.got(msg));
  sync.watchPeers('held.gun', (o, id) => { o.person.hold(typeof id === 'string' ? id : null); adopt(o.person.root); });
  offs.push(store.on('identifiedAt', () => { if (space && net.socket.id !== socketId) join(space); }));

  return {
    join,
    sync,
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
    },
    get others() { return others; },
    get count() { return others.size; },
    get you() { return you; },
    emote(kind) { net.send('hub:emote', { kind }); },
    sit(seat) { return net.request('hub:sit', { seat }, 3000); },
    ball(data) { net.send('hub:ball', data); },
    hockey(data) { net.send('hub:hockey', data); },
    dart(data) { net.send('hub:dart', data); },
    chat(text) { net.send(space === 'lobby' ? 'hub:chat' : 'room:chat', space === 'lobby' ? { text } : text); },
    update(dt) {
      if (space && you) {
        const now = performance.now();
        if (now - sentAt >= SEND_MS) {
          const p = pose();
          const k = JSON.stringify(p);
          if (k !== last) { last = k; sentAt = now; net.send('hub:move', p); }
        }
      }
      for (const o of others.values()) {
        const at = o.person.root.position;
        const seat = o.person.seat;
        if (seat) {
          at.set(seat.x, seat.y, seat.z);
          o.person.root.rotation.y = seat.yaw;
          o.person.update(dt, 0);
          continue;
        }
        const k = Math.hypot(o.x - at.x, o.z - at.z) > 5 ? 1 : Math.min(1, dt * 12);
        const px = at.x; const pz = at.z;
        at.x += (o.x - at.x) * k; at.y += (o.y - at.y) * k; at.z += (o.z - at.z) * k;
        const turn = Math.atan2(Math.sin(o.r - o.person.root.rotation.y), Math.cos(o.r - o.person.root.rotation.y));
        o.person.root.rotation.y += turn * Math.min(1, dt * 12);
        const v = k === 1 ? 0 : Math.hypot(at.x - px, at.z - pz) / Math.max(dt, 0.001);
        o.speed += (v - o.speed) * Math.min(1, dt * 8);
        o.person.update(dt, o.speed);
      }
    },
    dispose() {
      seq++;
      clearTimeout(retry);
      if (space) net.send('hub:leave');
      space = null;
      feed.dispose();
      for (const off of offs) off();
      empty();
      group.removeFromParent();
    },
  };
}
