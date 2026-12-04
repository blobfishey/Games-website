// The staff panel's 🖥️ Computers tab (prompt 26, helper computers; the server's half: server/core/Helping.js). Staff
// only: every room whose game uses helpers, each computer in it (its power, whether its player agreed to help, the
// staff's settings for it), and a diagram of who's drawing for whom (a line from each helper to each player it
// carries: connecting, streaming with the delay and quality, or fell back and why). Helper tabs that aren't in any
// room are listed too, so staff can send one where it's needed. Live: the server pushes `help:all` to the staff room
// on every change (and it's asked again every few seconds, for people joining and leaving). Players never see this.

import { h, add, clear, toast } from '../core/ui.js';
import { net } from '../core/net.js';
import { staff, busy, ask, helpRoomControls, helperMenu } from './staffKit.js';

const TIER = { slow: 'Slow', ok: 'OK', fast: 'Fast', 'very fast': 'Very fast' };
const STATE = { connecting: '⏳ connecting', streaming: '🟢 streaming', 'fell back': '↩️ fell back', 'no direct connection': '🚫 no direct connection' };
const SVG = 'http://www.w3.org/2000/svg';

const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null && k !== false) el.append(typeof k === 'string' ? document.createTextNode(k) : k);
  return el;
};
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const tierText = (c) => (c.tier ? `${TIER[c.tier]} · ${c.score}` : 'not measured yet');

/** The tab: fills `root`, returns a stop function (listeners and the timer). */
export function computersTab(root) {
  let view = null;
  const live = h('div.staffcomp');
  const draw = () => {
    if (!view || busy()) return; // (a staff menu or question's open: not under their mouse)
    clear(live);
    const rooms = view.rooms;
    const comps = rooms.flatMap((r) => r.computers).concat(view.free);
    const links = rooms.flatMap((r) => r.links.filter((l) => !l.ago));
    const streaming = links.filter((l) => l.state === 'streaming');
    const delays = streaming.map((l) => l.delay).filter((d) => d != null);
    const tile = (n, label, icon) => h('div.stat-tile', h('div.stat-icon', icon), h('b', String(n)), h('span', label));
    add(live, h('div.stat-tiles',
      tile(comps.length, 'computers', '🖥️'),
      tile(comps.filter((c) => c.agreed && c.can).length, 'agreed to help', '🙋'),
      tile(comps.filter((c) => c.struggling).length, 'struggling', '🐢'),
      tile(streaming.length, 'streaming now', '🟢'),
      tile(delays.length ? `${Math.round(delays.reduce((a, b) => a + b, 0) / delays.length)} ms` : '–', 'average delay', '⏱️')));
    if (!rooms.length && !view.free.length) add(live, h('div.card.card-pad', h('p.hint', 'No rooms are playing a game that uses helper computers right now (Run from Verity does).')));
    for (const r of rooms) live.append(roomCard(r));
    if (view.free.length) live.append(freeCard(view.free, rooms));
  };
  const load = () => net.request('help:all', {}).then((res) => { if (res.ok) { view = res.view; draw(); } else { clear(live); live.append(h('div.hint', res.error || 'Not available.')); } });
  const off = net.on('help:all', (v) => { view = v; draw(); });
  const timer = setInterval(load, 4000);
  live.append(h('div.hint', 'Looking…'));
  load();
  add(root, live, h('p.hint', { style: { marginTop: '12px' } },
    'A fast computer whose player agreed draws a slow computer\'s 3D view in a hidden frame and streams it to it over the Wi-Fi, straight between the two (no outside servers). The game always runs on the server, so moves, rewards and stats are the same. Never between Verity and the hiders unless you trust that computer. Players only see the "helping n players" badge on a helper and a note on the computer being helped.'));
  return () => { if (typeof off === 'function') off(); else net.socket.off('help:all'); clearInterval(timer); };
}

/** One room: its switch, the diagram, and every computer with its numbers and the ⋯ staff menu. */
function roomCard(v) {
  const card = h('div.card.card-pad.staffcomp-room');
  add(card,
    h('div.staffcomp-head',
      h('h3', h('span.code', v.code), ` ${v.name || ''}`),
      h(`span.chip${v.playing ? '.good' : ''}`, v.playing ? '🎮 playing' : '🛋️ lobby'),
      !v.on && h('span.chip.warn', 'helpers off'),
      h('span.spacer'),
      helpRoomControls(v.code, v)));
  if (!v.computers.length) { card.append(h('p.hint', 'Nobody\'s computer has said what it can do yet.')); return card; }
  card.append(diagram(v));
  const list = h('div.comp-list.staffcomp-list');
  for (const c of v.computers) list.append(row(v, c));
  // links from a computer that's gone
  for (const l of v.links.filter((x) => !v.computers.some((c) => c.id === x.from))) {
    list.append(h(`div.comp-link.s-${l.state.replace(/ /g, '-')}`, h('b', l.fromName), h('span.comp-arrow', ' ➜ '), h('b', l.toName), ' ', STATE[l.state] || l.state, l.why ? ` · ${l.why}` : '', l.ago != null ? ` (${l.ago}s ago)` : ''));
  }
  card.append(list);
  return card;
}

/** Helpers on the left, everyone else on the right, a line for each link (ended ones dashed, for a minute). */
function diagram(v) {
  const isHelper = (c) => c.helping > 0 || v.links.some((l) => l.from === c.id) || (c.agreed && c.can && !c.struggling);
  const left = v.computers.filter(isHelper);
  const right = v.computers.filter((c) => !isHelper(c));
  const ROW = 46; const W = 760; const BOX = 230; const top = 26;
  const H = top + Math.max(left.length, right.length, 1) * ROW + 6;
  const pos = new Map();
  left.forEach((c, i) => pos.set(c.id, { x: 8, y: top + i * ROW, side: 'l' }));
  right.forEach((c, i) => pos.set(c.id, { x: W - BOX - 8, y: top + i * ROW, side: 'r' }));
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'staffcomp-svg', role: 'img', 'aria-label': `Who's drawing for whom in ${v.code}` });
  s.append(
    svg('text', { x: 8, y: 14, class: 'sc-col' }, 'CAN HELP / HELPING'),
    svg('text', { x: W - 8, y: 14, class: 'sc-col', 'text-anchor': 'end' }, 'PLAYING ON THEIR OWN / HELPED'));
  // the lines first (under the boxes)
  const byTarget = new Map();
  for (const l of v.links) {
    const a = pos.get(l.from); const b = v.computers.find((c) => c.playerId === l.to && !c.tab);
    const bp = b && pos.get(b.id);
    if (!a || !bp) continue;
    const x1 = a.x + BOX; const y1 = a.y + 18; const x2 = bp.side === 'r' ? bp.x : bp.x + BOX; const y2 = bp.y + 18 + (byTarget.get(b.id) || 0) * 6;
    byTarget.set(b.id, (byTarget.get(b.id) || 0) + 1);
    const cls = `sc-line s-${l.state.replace(/ /g, '-')}${l.ago != null ? ' ended' : ''}`;
    const mx = (x1 + x2) / 2;
    s.append(svg('path', { d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`, class: cls }, svg('title', {}, `${l.fromName} ➜ ${l.toName}: ${l.state}${l.why ? ` (${l.why})` : ''}`)));
    const label = l.state === 'streaming' ? `${l.delay != null ? `${l.delay} ms · ` : ''}${l.quality || ''}` : l.state === 'connecting' ? 'connecting…' : short(l.why || l.state, 30);
    const ly = (y1 + y2) / 2 - 5;
    s.append(svg('text', { x: mx, y: ly, class: `sc-label s-${l.state.replace(/ /g, '-')}${l.ago != null ? ' ended' : ''}`, 'text-anchor': 'middle' }, label));
  }
  for (const c of v.computers) {
    const p = pos.get(c.id);
    const g = svg('g', { class: `sc-node${c.struggling ? ' slow' : ''}${c.helping ? ' busy' : ''}` });
    g.append(
      svg('rect', { x: p.x, y: p.y, width: BOX, height: 36, rx: 8 }),
      svg('text', { x: p.x + 10, y: p.y + 15, class: 'sc-name' }, short(`${c.tab ? '🪟 ' : ''}${c.name}`, 26)),
      svg('text', { x: p.x + 10, y: p.y + 29, class: 'sc-sub' }, short(`${tierText(c)}${c.fps != null ? ` · ${c.fps} fps` : ''}${c.agreed && c.can ? ' · agreed' : ''}${c.trusted ? ' · trusted' : ''}${c.team ? ` · ${c.team}` : ''}`, 40)),
      svg('rect', { x: p.x + BOX - 52, y: p.y + 8, width: 42, height: 5, rx: 2.5, class: 'sc-bar' }),
      svg('rect', { x: p.x + BOX - 52, y: p.y + 8, width: Math.max(2, 42 * c.bar), height: 5, rx: 2.5, class: `sc-fill t-${(c.tier || 'none').replace(' ', '-')}` }),
      svg('title', {}, `${c.name}: ${tierText(c)}`));
    s.append(g);
  }
  return h('div.staffcomp-diagram', s);
}

/** A computer's row: name, tier, its numbers, the ⋯ menu, and its links with a Stop each. */
function row(v, c) {
  const bar = h('div.comp-bar', h('div.comp-bar-fill', { style: { width: `${Math.round(c.bar * 100)}%` } }));
  return h(`div.comp-row${c.struggling ? '.slow' : ''}`,
    h('div.comp-head',
      h('b.comp-name', c.tab ? '🪟 ' : '', c.name),
      h(`span.comp-tier.t-${(c.tier || 'none').replace(' ', '-')}`, c.tier ? TIER[c.tier] : 'not measured yet'), bar,
      h('button.btn.btn-sm.btn-ghost', { 'aria-label': `Staff controls for ${c.name}`, onclick: (e) => helperMenu(e.currentTarget, v.code, v, c) }, '⋯')),
    h('div.comp-nums',
      `score ${c.score ?? '–'} · ${c.fps != null ? `${c.fps} fps` : '– fps'} · load ${c.load != null ? `${(c.load / 1000).toFixed(1)} s` : '–'}`,
      c.cores ? ` · ${c.cores} cores` : '', c.mem ? ` · ${c.mem} GB` : '',
      ` · ${c.agreed ? '✅ agreed to help' : c.can ? '✖ hasn\'t agreed' : '✖ can\'t draw'}`,
      c.struggling ? ' · 🐢 struggling' : '', c.want === false ? ' · 🙅 turned off being helped' : '',
      c.prefer ? ' · ⭐ preferred' : '', c.capSet ? ` · load ${c.cap}` : '', c.trusted ? ' · 🔐 trusted' : '',
      c.team ? ` · ${c.team}` : '', c.hidden ? ' · 💤 window hidden' : '', c.pageFps != null && c.helping ? ` · its page ${c.pageFps} fps` : '',
      c.sentTo ? ` · sent to ${c.sentTo}` : ''),
    v.links.filter((l) => l.from === c.id).map((l) => h(`div.comp-link.s-${l.state.replace(/ /g, '-')}`, h('span.comp-arrow', '➜'), h('b', l.toName), ' ', STATE[l.state] || l.state,
      l.delay != null ? ` · ${l.delay} ms` : '', l.quality ? ` · ${l.quality}` : '', l.by === 'staff' ? ' · picked by staff' : '', l.why ? ` · ${l.why}` : '', l.ago != null ? ` (${l.ago}s ago)` : '',
      !l.ago && l.state !== 'fell back' && h('button.btn.btn-sm.btn-ghost', { onclick: () => staff.room(v.code, 'helpStop', { link: l.id }) }, 'Stop'))));
}

/** Helper tabs whose player isn't in any room: send one to a room (trusted, since it isn't on anyone's side there). */
function freeCard(free, rooms) {
  const card = h('div.card.card-pad.staffcomp-room', h('div.staffcomp-head', h('h3', '🪟 Helper tabs not in a room')));
  const list = h('div.comp-list.staffcomp-list');
  for (const c of free) {
    const bar = h('div.comp-bar', h('div.comp-bar-fill', { style: { width: `${Math.round(c.bar * 100)}%` } }));
    list.append(h('div.comp-row',
      h('div.comp-head',
        h('b.comp-name', '🪟 ', c.name),
        h(`span.comp-tier.t-${(c.tier || 'none').replace(' ', '-')}`, c.tier ? TIER[c.tier] : 'not measured yet'), bar,
        h('button.btn.btn-sm', {
          disabled: !rooms.length || !c.agreed,
          title: c.agreed ? 'Send it to carry players in a room' : 'Its player hasn\'t pressed Start helping',
          onclick: async () => {
            const x = await ask(`🚚 Send ${c.name} to a room`, [
              { key: 'code', label: 'Room', type: 'select', default: rooms[0].code, options: rooms.map((r) => ({ value: r.code, label: `${r.code} ${r.name || ''}` })) },
              { key: 'players', label: 'Who it carries there: names, comma-separated (or pick later with its ⋯ there)', placeholder: 'optional' },
            ], { confirmLabel: 'Send', note: 'It\'s trusted first (it isn\'t on either side there, so it may draw for anyone).' });
            if (!x) return;
            const code = String(x.code).toUpperCase();
            const t = await staff.room(code, 'helpTrust', { computer: c.id, value: true });
            if (!t.ok) return toast(t.error || 'Couldn\'t trust it.', 'warn');
            staff.room(code, 'helpTab', { computer: c.id, code, players: String(x.players || '').split(',').map((s) => s.trim()).filter(Boolean) });
          },
        }, '🚚 Send to a room…')),
      h('div.comp-nums', `score ${c.score ?? '–'}${c.fps != null ? ` · ${c.fps} fps` : ''} · ${c.agreed ? '✅ ready to help' : '✖ not started'}${c.hidden ? ' · 💤 window hidden' : ''}`)));
  }
  card.append(list);
  return card;
}
