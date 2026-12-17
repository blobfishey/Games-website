import { h, clear, toast } from '../core/ui.js';
import { net } from '../core/net.js';
import { sound } from '../core/sound.js';
import { openSignIn } from './account.js';

sound.define('cuckoo', (tone) => {
  tone({ freq: 988, type: 'sine', dur: 0.18, gain: 0.12 });
  tone({ freq: 740, type: 'sine', dur: 0.34, gain: 0.12, delay: 0.22 });
});
sound.define('cuckoorare', (tone) => [988, 740, 988, 740, 1318].forEach((f, i) => tone({ freq: f, type: 'sine', dur: i === 4 ? 0.5 : 0.16, gain: 0.12, delay: i * 0.18 })));
sound.define('cuckodeny', (tone) => {
  tone({ freq: 196, type: 'square', dur: 0.1, gain: 0.07 });
  tone({ freq: 147, type: 'square', dur: 0.16, gain: 0.07, delay: 0.11 });
});
sound.define('cuckoomiss', (tone) => tone({ freq: 330, type: 'triangle', dur: 0.32, gain: 0.1, slideTo: 200 }));

const TIER_COLOR = ['#9fb3a6', '#7fd3a0', '#6fb7ff', '#c58bff', '#ffd36b'];

export const cuckoo = {
  state: null,
  skew: 0,
  pending: null,
  refresh() {
    if (cuckoo.pending) return cuckoo.pending;
    cuckoo.pending = net.request('cuck:get', undefined, 6000)
      .then((r) => {
        if (r && r.ok) { cuckoo.state = r; cuckoo.skew = r.now - Date.now(); }
        return r || { ok: false };
      })
      .catch(() => ({ ok: false }))
      .finally(() => { cuckoo.pending = null; });
    return cuckoo.pending;
  },
  now() { return Date.now() + cuckoo.skew; },
  phase() {
    const s = cuckoo.state;
    if (!s) return null;
    const t = cuckoo.now();
    if (s.phase === 'closed' || t >= s.closesAt) return 'closed';
    if (s.phase === 'open') return 'open';
    return t >= s.opensAt ? 'open' : 'before';
  },
};

export function clockText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const hr = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}d ${hr}h`;
  if (hr) return `${hr}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function clockArt() {
  const bird = h('div.cuck-bird', '🐦');
  return h('div.cuck-clock', { 'aria-hidden': 'true' },
    h('div.cuck-roof'),
    h('div.cuck-house',
      h('div.cuck-door', bird),
      h('div.cuck-face', h('div.cuck-hand.long'), h('div.cuck-hand.short'))),
    h('div.cuck-pend', h('div.cuck-bob')));
}

const money = (n) => `$${Number(n || 0).toLocaleString()}`;

function boardList(board) {
  if (!board || !board.top || !board.top.length) return h('p.muted', 'Nobody has finished yet. Be the first!');
  return h('ol.cuck-board', board.top.map((r) => h(`li${r.you ? '.you' : ''}`,
    h('span.cuck-rank', r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : `#${r.rank}`),
    h('span.cuck-name', r.name, r.won ? ' 👑' : ''),
    h('b.cuck-score', r.score.toLocaleString()))));
}

export function cuckillionPanel({ reidentify = null, close = () => {} } = {}) {
  const root = h('div.cuck');
  let dead = false;
  let ticker = 0;
  let practice = false;
  let score = 0;
  const stop = () => { clearInterval(ticker); ticker = 0; };
  const show = (...nodes) => { stop(); clear(root); root.append(...nodes.filter(Boolean)); };
  const ask = async (event, data) => {
    try { return await net.request(event, data, 9000); } catch { return { ok: false, error: 'The server did not answer. Try again in a moment.' }; }
  };
  const focusSoon = (el) => setTimeout(() => { if (!dead) el.focus({ preventScroll: true }); }, 60);

  function rules(seconds = 25, questions = 7) {
    return h('ul.cuck-rules',
      h('li', `${questions} questions about Run from Verity: levels, guns, Veritys, events, abilities, the leaderboard and more.`),
      h('li', `${seconds} seconds for each. Type an answer. Spelling doesn't have to be perfect.`),
      h('li', 'The rarer your answer, the more cuckoo points it is worth.'),
      h('li', 'One try per account. Everyone who finishes gets cash; the top score wins a big prize and the 👑 Cuckoo Crown.'));
  }

  function resultTable(result) {
    return h('div.cuck-rows', result.rows.map((r) => h('div.cuck-row' + (r.pts ? '' : '.miss'),
      h('span.cuck-ico', r.icon),
      h('div.cuck-rowtext', h('div.cuck-rowq', r.prompt), h('div', r.label ? h('b', r.label) : h('span.muted', r.said ? `“${r.said}”: not on the list` : 'No answer'), r.tier ? h('span.cuck-tier', { style: { color: TIER_COLOR[tierIndex(r.tier)] } }, ` · ${r.tier}`) : null)),
      h('b.cuck-pts', r.pts ? `+${r.pts}` : '0'))));
  }

  const tierIndex = (name) => ['Common', 'Uncommon', 'Rare', 'Very rare', 'One in a Cuckillion'].indexOf(name);

  function finalScreen(result, state = cuckoo.state) {
    const best = state && state.board;
    show(
      h('div.cuck-final',
        clockArt(),
        h('div.cuck-big', result.score.toLocaleString(), h('small', ' cuckoo points')),
        result.practice
          ? h('p.muted', 'Practice run: not scored, no prize.')
          : h('p', result.cash ? h('b', `+${money(result.cash)}`) : null, result.cash ? ' added to your wallet' : '', result.rank ? ` · you're #${result.rank} of ${result.total} so far` : ''),
        result.won ? h('p.cuck-won', `🏆 You won! +${money(result.bonus)} and the 👑 Cuckoo Crown (turn it on in the wardrobe).`) : null),
      resultTable(result),
      best ? h('div', h('h4', '🏆 Top scores'), boardList(best)) : null,
      h('div.cuck-actions', h('button.btn.btn-go', { type: 'button', onclick: close }, 'Done')));
    if (!result.practice) cuckoo.refresh().then(() => { if (!dead && root.querySelector('.cuck-final')) finalScreen(result, cuckoo.state); });
  }

  function reveal(a, question) {
    const r = a.result;
    score = a.score;
    const hit = r.pts > 0;
    const rank = r.tier ? r.tier.rank : -1;
    sound.play(hit ? (rank >= 3 ? 'cuckoorare' : 'cuckoo') : 'cuckoomiss');
    const art = clockArt();
    const next = h('button.btn.btn-go.btn-lg', { type: 'button' }, a.last ? 'See my score' : 'Next question →');
    async function go() {
      next.disabled = true;
      const q = await ask('cuck:next', { practice });
      if (dead) return;
      if (!q.ok) { toast(q.error || 'Something went wrong.', 'error'); next.disabled = false; return; }
      if (q.final) { finalScreen(q.final); return; }
      ask_(q);
    }
    next.onclick = a.last ? () => finalScreen(a.final) : go;
    const stars = hit && rank >= 3 ? h('div.cuck-sparks', ['✨', '⭐', '✨', '🌟', '✨'].map((s, i) => h('span', { style: { '--i': i } }, s))) : null;
    show(
      h('div.cuck-top', h('span', `Question ${a.index + 1} of ${a.total}`), h('b', `${score.toLocaleString()} points`)),
      h('div.cuck-reveal' + (hit ? '.hit' : '.nope'),
        h('div.cuck-pop' + (hit ? '.on' : ''), { style: { '--k': 1 + Math.max(0, rank) * 0.12 } }, art, stars),
        h('div.cuck-revtext',
          h('div.cuck-said', r.late ? '⏰ Time ran out' : r.blank ? '⏰ No answer' : `You said: “${r.said}”`),
          hit
            ? h('div', h('div.cuck-label', r.label), h('div.cuck-gain', `+${r.pts}`), h('div.cuck-tierline', { style: { color: TIER_COLOR[rank] } }, `${r.tier.name}. ${r.tier.text}`), r.note ? h('div.muted', r.note) : null)
            : h('div', h('div.cuck-label', r.note || (r.late || r.blank ? 'No points this time.' : 'That isn\'t one we have on the list.')), h('div.cuck-gain.zero', '+0')))),
      h('div.cuck-actions', next));
    art.querySelector('.cuck-bird').classList.toggle('out', hit);
    requestAnimationFrame(() => art.parentElement && art.parentElement.classList.add('go'));
    focusSoon(next);
  }

  function ask_(q) {
    const total = q.total;
    const deadline = performance.now() + q.ms;
    let sent = false;
    const input = h('input.input.cuck-input', { type: 'text', maxlength: 60, placeholder: 'Type your answer…', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
    const bar = h('div.cuck-bar', h('i'));
    const secs = h('b.cuck-secs', String(Math.ceil(q.ms / 1000)));
    const note = h('div.cuck-deny', { role: 'alert' });
    const deny = (msg) => {
      note.textContent = msg || 'Not on the list. Try another!';
      note.classList.add('on');
      const card = root.closest('.hub-panel') || root;
      card.classList.remove('cuck-shake');
      input.classList.remove('bad');
      void card.offsetWidth;
      card.classList.add('cuck-shake');
      input.classList.add('bad');
      setTimeout(() => { card.classList.remove('cuck-shake'); input.classList.remove('bad'); }, 600);
      sound.play('cuckodeny');
      input.value = '';
      input.disabled = false;
      sent = false;
      input.focus({ preventScroll: true });
    };
    const send = async () => {
      if (sent || dead) return;
      sent = true;
      input.disabled = true;
      const res = await ask('cuck:answer', { text: input.value, practice, final: performance.now() >= deadline });
      if (dead) return;
      if (res.ok && res.retry) { deny(res.note); return; }
      if (!res.ok) {
        toast(res.error || 'Something went wrong.', 'error');
        if (/no question/i.test(res.error || '')) { home(); return; }
        sent = false;
        input.disabled = false;
        return;
      }
      reveal(res, q);
    };
    const form = h('form.cuck-form', { onsubmit: (e) => { e.preventDefault(); send(); } }, input, h('button.btn.btn-go', { type: 'submit' }, 'Answer'));
    input.addEventListener('input', () => note.classList.remove('on'));
    show(
      h('div.cuck-top', h('span', `Question ${q.index + 1} of ${total}`), h('b', `${score.toLocaleString()} points`)),
      q.notice ? h('div.cuck-notice', q.notice) : null,
      h('div.cuck-timer', bar, secs),
      h('div.cuck-q', h('span.cuck-qico', q.icon), h('h3', q.prompt)),
      h('p.cuck-hint', q.hint),
      form,
      note);
    const paint = () => {
      const left = Math.max(0, deadline - performance.now());
      bar.firstChild.style.width = `${Math.min(100, (left / (q.seconds * 1000)) * 100)}%`;
      bar.classList.toggle('low', left < 8000);
      secs.textContent = String(Math.ceil(left / 1000));
      if (left <= 0) send();
    };
    paint();
    ticker = setInterval(paint, 100);
    focusSoon(input);
  }

  async function begin(isPractice) {
    practice = isPractice;
    score = 0;
    const q = await ask('cuck:start', { practice });
    if (dead) return;
    if (!q.ok) {
      if (q.result) { finalScreen(q.result); return; }
      toast(q.error || 'Something went wrong.', 'error');
      home();
      return;
    }
    if (q.final) { finalScreen(q.final); return; }
    ask_(q);
  }

  async function home() {
    show(h('div.cuck-hero', clockArt(), h('div', h('h2', 'Cuckillion'), h('p.muted', 'Loading…'))));
    const s = (await cuckoo.refresh()) && cuckoo.state;
    if (dead) return;
    if (!s) { show(h('p', 'Cuckillion couldn\'t load. Check your connection and try again.'), h('button.btn', { type: 'button', onclick: home }, 'Try again')); return; }
    const phase = cuckoo.phase();
    const body = [];
    const practiceBtn = s.staff ? h('button.btn.btn-sm', { type: 'button', onclick: () => begin(true) }, '🛡️ Practice run (staff only, not scored)') : null;
    if (phase === 'before') {
      const left = h('div.cuck-count');
      const paint = () => { left.textContent = `Opens in ${clockText(s.opensAt - cuckoo.now())}`; if (s.opensAt - cuckoo.now() <= 0) { stop(); home(); } };
      paint();
      ticker = setInterval(paint, 1000);
      body.push(left, rules(s.seconds, s.questions), practiceBtn);
    } else if (phase === 'open') {
      const left = h('div.cuck-count.small');
      const paint = () => { left.textContent = `Open for ${clockText(s.closesAt - cuckoo.now())} more`; };
      paint();
      if (s.result) {
        body.push(h('p.cuck-yours', `You played: ${s.result.score.toLocaleString()} points${s.result.rank ? ` · #${s.result.rank}` : ''}`), resultTable(s.result), h('h4', '🏆 Top scores'), boardList(s.board));
      } else if (!s.account) {
        body.push(rules(s.seconds, s.questions), h('p', 'Sign in to an account to play (it keeps your prize safe).'), h('button.btn.btn-go.btn-lg', { type: 'button', onclick: () => { close(); if (reidentify) openSignIn(reidentify); } }, 'Sign in'));
      } else {
        body.push(left, rules(s.seconds, s.questions), h('button.btn.btn-go.btn-lg', { type: 'button', onclick: () => begin(false) }, s.started ? '▶ Continue' : '▶ Start (one try!)'));
      }
      body.push(practiceBtn);
    } else {
      body.push(h('div.cuck-count', 'Cuckillion has ended'));
      if (s.winner) body.push(h('p.cuck-won', `🏆 Winner: ${s.winner.name} with ${s.winner.score.toLocaleString()} points`));
      if (s.result) body.push(h('p.cuck-yours', `You scored ${s.result.score.toLocaleString()}${s.result.rank ? ` · #${s.result.rank}` : ''}`));
      body.push(h('h4', '🏆 Final top scores'), boardList(s.board));
    }
    show(h('div.cuck-hero', clockArt(), h('div', h('h2', 'Cuckillion'), h('p.muted', 'A one-day Run from Verity knowledge dive.'))), ...body);
  }

  home();
  return { el: root, destroy() { dead = true; stop(); } };
}
