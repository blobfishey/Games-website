// Run from Verity — your missions in a round (the list, the reward table: engine/missions.js; the server counts them:
// server/games/runfromverity/missions.js). Only shows what the server says: the three in the Tab panel ("Who's left
// (hold)", hud.js renderList), a small toast when one moves on, and a celebration when one's finished mid-round (the
// money counting up, a chime). One finished as the round ends is celebrated on the lobby's card (lobby.js).
//
// state.missions: { list: [{ id, p, best? }], off?: 1 (staff stepped in: nothing more counts), half?: 1 (on your own
// with bots: everything counts half) }. Events: mission { id, p, n, by }, missionDone { id, reward, next, missions },
// missions (the new three: a swap, or staff), missionsOff.

import { MISSION, TIERS, progressText, rewardOf } from './engine/missions.js';

export const MissionFxMixin = {
  /** From the round's state (a load, a new floor, a reconnect). */
  setMissions(m) { this.missions = m || null; },

  /** The toasts' and the celebration's boxes (made the first time). */
  missionEls() {
    if (this.mEls) return this.mEls;
    const h = this.h;
    this.mEls = { toasts: h('div.rv-mtoasts'), done: h('div.rv-mdone') };
    this.wrap.append(this.mEls.toasts, this.mEls.done);
    return this.mEls;
  },

  onMissionEvent(type, p) {
    switch (type) {
      case 'mission': {
        const m = this.missions && this.missions.list.find((x) => x.id === p.id);
        if (m) m.p = p.p;
        const mi = MISSION[p.id];
        if (mi) this.missionToast(mi, p.p);
        this.listAt = -9; // (the Tab panel redraws)
        return true;
      }
      case 'missionDone':
        if (p.missions) this.missions = p.missions;
        this.missionCelebrate(p);
        this.listAt = -9;
        return true;
      case 'missions':
        this.missions = p;
        this.listAt = -9;
        return true;
      case 'missionsOff':
        if (this.missions) this.missions.off = 1;
        this.missionToast(null, 0, '🎯 Staff stepped in, so the rest of this round doesn\'t count toward missions.');
        this.listAt = -9;
        return true;
      default: return false;
    }
  },

  /** "🎯 Headhunter · 2/3" for a few seconds, top right (a stack of three at most). */
  missionToast(mi, p, text = null) {
    const h = this.h;
    const E = this.missionEls();
    const row = text ? h('div.rv-mtoast', text)
      : h('div.rv-mtoast', { style: { '--mt': (TIERS[mi.tier] || TIERS[1]).color } },
        h('span.rv-mtoast-icon', mi.icon), h('span.rv-mtoast-name', mi.name), h('b', progressText(mi, p)),
        h('span.rv-mtoast-bar', h('i', { style: { width: `${Math.round(Math.min(1, p / mi.n) * 100)}%` } })));
    E.toasts.prepend(row);
    while (E.toasts.children.length > 3) E.toasts.lastChild.remove();
    requestAnimationFrame(() => row.classList.add('on'));
    setTimeout(() => row.classList.remove('on'), 3200);
    setTimeout(() => row.remove(), 3700);
    if (!text && this.audio && this.audio.tone) this.audio.tone({ type: 'triangle', freq: 880, toFreq: 1320, gain: 0.03, dur: 0.12 });
  },

  /** Finished: a gold card in the middle, the money counting up, a rising chime; then the next one. */
  missionCelebrate(p) {
    const mi = MISSION[p.id];
    if (!mi) return;
    const h = this.h;
    const E = this.missionEls();
    const reward = p.reward || rewardOf(mi);
    const money = h('div.rv-mdone-money', '+$0');
    const next = p.next && MISSION[p.next];
    E.done.replaceChildren(h('div.rv-mdone-card', { style: { '--mt': (TIERS[mi.tier] || TIERS[1]).color } },
      h('div.rv-mdone-k', '🎯 MISSION COMPLETE'),
      h('div.rv-mdone-name', `${mi.icon} ${mi.name}`),
      h('div.rv-mdone-text', mi.text),
      money,
      next ? h('div.rv-mdone-next', `Next: ${next.icon} ${next.name}`) : null));
    E.done.classList.remove('on'); void E.done.offsetWidth; E.done.classList.add('on');
    const t0 = performance.now();
    const count = () => {
      const k = Math.min(1, (performance.now() - t0) / 1400);
      money.textContent = `+$${Math.round(reward * (1 - (1 - k) ** 3)).toLocaleString()}`;
      if (k < 1 && E.done.classList.contains('on')) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    clearTimeout(this.mDoneTimer);
    this.mDoneTimer = setTimeout(() => E.done.classList.remove('on'), 4200);
    const A = this.audio;
    if (A && A.tone) {
      [523, 659, 784, 1047].forEach((f, i) => A.tone({ type: 'triangle', freq: f, gain: 0.06, dur: 0.22, delay: i * 0.09 }));
      for (let k = 0; k < 10; k++) A.tone({ type: 'square', freq: 2400 + (k % 3) * 300, gain: 0.012, dur: 0.04, delay: 0.4 + k * 0.1 }); // (the coins)
    }
  },

  /** The Tab panel's missions: the three, a bar each, the reward. */
  missionRows() {
    const m = this.missions;
    if (!m || !m.list || !m.list.length) return [];
    const h = this.h;
    const rows = m.list.map((a) => {
      const mi = MISSION[a.id];
      if (!mi) return null;
      const T = TIERS[mi.tier] || TIERS[1];
      const now = mi.over === 'round' || mi.over === 'floor';
      return h('div.rv-list-mission', { style: { '--mt': T.color } },
        h('span.rv-lm-icon', mi.icon),
        h('div.rv-lm-main',
          h('div.rv-lm-top', h('b', mi.name), h('span.rv-lm-p', `${progressText(mi, a.p)}${now ? (mi.over === 'round' ? ' this round' : ' this floor') : mi.over === 'streak' ? ' in a row' : ''}`)),
          h('div.rv-lm-bar', h('i', { style: { width: `${Math.round(Math.min(1, a.p / mi.n) * 100)}%` } })),
          h('div.rv-lm-text', mi.text)), // (it says "in one round", "in a row"… itself)
        h('span.rv-lm-reward', `$${rewardOf(mi).toLocaleString()}`));
    }).filter(Boolean);
    const note = m.off ? 'Staff stepped in: the rest of this round doesn\'t count.' : m.half ? 'On your own with bots: everything counts half.' : null;
    return [h('div.rv-list-title.rv-list-mtitle', '🎯 Missions'), ...rows, note ? h('div.rv-lm-note', note) : null].filter(Boolean);
  },
};
