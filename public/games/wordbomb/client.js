// Word Bomb — client. Mounted by the core GameHost (see /js/core/gameHost.js for the contract).

const REASONS = {
  notword: 'Not in the dictionary',
  used: 'Already used this game!',
  prompt: 'Must contain the prompt',
  short: 'Too short',
  letters: 'Letters only',
  blocked: 'Keep it work-friendly 🙂',
};

const BOMB_SVG = `
<svg viewBox="0 0 200 200" class="wb-bomb-svg" aria-hidden="true">
  <defs>
    <radialGradient id="wbBody" cx="38%" cy="32%" r="70%">
      <stop offset="0%" stop-color="#5b5f86"/>
      <stop offset="45%" stop-color="#25273f"/>
      <stop offset="100%" stop-color="#0b0c17"/>
    </radialGradient>
    <linearGradient id="wbCap" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0%" stop-color="#8a8fb8"/>
      <stop offset="100%" stop-color="#3b3e60"/>
    </linearGradient>
  </defs>
  <path class="wb-fuse" d="M128 42 C 140 22, 160 30, 165 14" fill="none" stroke="#c9a46b" stroke-width="6" stroke-linecap="round"/>
  <rect x="112" y="36" width="30" height="22" rx="5" transform="rotate(35 127 47)" fill="url(#wbCap)"/>
  <circle cx="100" cy="112" r="74" fill="url(#wbBody)"/>
  <ellipse cx="72" cy="78" rx="20" ry="12" fill="rgba(255,255,255,0.18)" transform="rotate(-35 72 78)"/>
</svg>`;

const HEART_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';

function highlight(h, word, prompt) {
  const w = String(word || '').toUpperCase();
  const p = String(prompt || '').toUpperCase();
  const i = p ? w.indexOf(p) : -1;
  if (i < 0) return h('span', w);
  return h('span', w.slice(0, i), h('mark', w.slice(i, i + p.length)), w.slice(i + p.length));
}

export default {
  mount(root, ctx) {
    const { h, clear, toast, avatar, confetti } = ctx.ui;
    const me = ctx.me;
    let state = null;
    let seatEls = new Map();
    let seatKey = '';
    let arrowAngle = -90;
    let lastTurnId = null;
    let tickTimer = null;
    let raf = null;
    let lastCountdownSecond = null;
    let destroyed = false;

    // ----------------------------------------------------------- skeleton
    const seatsLayer = h('div.wb-seats');
    const fxLayer = h('div.wb-fx');
    const arrow = h('div.wb-arrow', h('div.wb-arrow-head'));
    const promptEl = h('div.wb-prompt');
    const promptInfo = h('div.wb-prompt-info');
    const fuseRing = h('div.wb-fuse-ring');
    const spark = h('div.wb-spark');
    const bomb = h('div.wb-bomb', fuseRing, h('div.wb-bomb-body', { html: BOMB_SVG }), spark, promptEl);
    const centerMsg = h('div.wb-center-msg');
    const countdown = h('div.wb-countdown');
    const arena = h('div.wb-arena',
      h('div.wb-ring'),
      arrow,
      h('div.wb-center', bomb, centerMsg),
      promptInfo,
      seatsLayer,
      fxLayer,
      countdown,
    );

    const turnLabel = h('div.wb-turn-label');
    const input = h('input.wb-input', {
      type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxlength: 50,
      placeholder: 'Wait for your turn…', disabled: true, 'aria-label': 'Your word',
    });
    const feedback = h('div.wb-feedback');
    const submitBtn = h('button.btn.btn-primary.wb-submit', { disabled: true, onclick: () => submit() }, 'Send ⏎');
    const alphabetEl = h('div.wb-alphabet');
    const controls = h('div.wb-controls',
      turnLabel,
      h('div.wb-input-row', input, submitBtn),
      feedback,
      alphabetEl,
    );

    const logEl = h('div.wb-log');
    const statsEl = h('div.wb-stats');
    const side = h('aside.wb-side',
      h('div.wb-card', h('div.wb-card-title', '📊 Round'), statsEl),
      h('div.wb-card.grow', h('div.wb-card-title', '📝 Recent words'), logEl),
      h('div.wb-card.wb-tips',
        h('div.wb-card-title', '💡 Tips'),
        h('div', 'Type anywhere on your turn — the box grabs focus. ', h('span.kbd', 'Enter'), ' submits.'),
        h('div', 'Longer words knock out more bonus letters!')),
    );

    root.append(h('div.wb', h('div.wb-main', arena, controls), side));

    // ---------------------------------------------------------- input
    // Shrink the input text for long words so the whole word stays visible.
    function fitInput() {
      const n = input.value.length;
      input.style.fontSize = n > 22 ? '15px' : n > 16 ? '18px' : n > 12 ? '22px' : '';
    }
    input.addEventListener('input', () => {
      const clean = input.value.replace(/[^a-zA-Z]/g, '');
      if (clean !== input.value) input.value = clean;
      fitInput();
      ctx.send('typing', { text: clean });
      feedback.textContent = '';
      ctx.sound.play('key');
      renderMyBubble(clean);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    function submit() {
      const word = input.value.trim();
      if (!word || !isMyTurn()) return;
      ctx.send('submit', { word });
    }
    const onGlobalKey = (e) => {
      if (!isMyTurn() || document.activeElement === input) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && document.activeElement.value) return; // let them finish a chat message
      if (/^[a-zA-Z]$/.test(e.key)) input.focus();
    };
    document.addEventListener('keydown', onGlobalKey, true);

    const isMyTurn = () => state && state.phase === 'playing' && !state.locked && state.currentId === me;
    const pstate = (id) => state && state.players.find((p) => p.id === id);

    // ---------------------------------------------------------- seats
    function buildSeats() {
      const ids = state.players.map((p) => p.id);
      const key = ids.join(',');
      if (key === seatKey) return;
      seatKey = key;
      clear(seatsLayer);
      seatEls = new Map();
      const n = ids.length;
      arena.classList.toggle('compact', n > 8);
      arena.classList.toggle('tiny', n > 12);
      // Put "me" at the bottom so I always type from the same spot.
      const myIdx = ids.indexOf(me);
      ids.forEach((id, i) => {
        const offset = myIdx >= 0 ? i - myIdx : i;
        const angle = (myIdx >= 0 ? 90 : -90) + (offset * 360) / n;
        const rad = (angle * Math.PI) / 180;
        // Seats are anchored on the avatar; name/hearts/bubble hang below, so the ellipse sits a bit high.
        const x = 50 + Math.cos(rad) * 40;
        const y = 45 + Math.sin(rad) * 31;
        const p = ctx.player(id) || { name: '???', avatar: '👤', color: '#888' };
        const bubble = h('div.wb-bubble');
        const hearts = h('div.wb-hearts');
        const av = avatar(p);
        const name = h('div.wb-name', p.name);
        const seat = h('div.wb-seat', { style: { left: `${x}%`, top: `${y}%` }, dataset: { id } },
          h('div.wb-avatar-wrap', av, h('div.wb-streak')), name, hearts, bubble);
        if (id === me) seat.classList.add('me');
        seatEls.set(id, { seat, bubble, hearts, av, name, x, y, angle });
        seatsLayer.append(seat);
      });
    }

    function renderSeat(ps) {
      const s = seatEls.get(ps.id);
      if (!s) return;
      const p = ctx.player(ps.id);
      if (p) {
        s.name.textContent = p.name;
        s.av.textContent = p.avatar;
        s.av.style.setProperty('--c', p.color);
        s.seat.classList.toggle('offline', !p.connected);
      } else {
        s.seat.classList.add('offline');
      }
      s.seat.classList.toggle('dead', !ps.alive);
      s.seat.classList.toggle('active', state.phase === 'playing' && state.currentId === ps.id);
      clear(s.hearts);
      if (ps.alive) {
        const slots = Math.max(state.maxLives, Math.ceil(ps.lives));
        if (slots > 8) {
          // Staff can hand out absurd amounts of hearts — show a counter instead of a wall.
          s.hearts.append(h('span.wb-heart', { html: HEART_SVG }), h('b.wb-heart-count', `×${Math.round(ps.lives * 100) / 100}`));
        } else {
          for (let i = 0; i < slots; i++) {
            s.hearts.append(h(`span.wb-heart${i < ps.lives ? '' : '.lost'}`, { html: HEART_SVG }));
          }
        }
      } else {
        s.hearts.append(h('span.wb-dead-tag', '💀 OUT'));
      }
      const streak = s.seat.querySelector('.wb-streak');
      streak.textContent = ps.streak >= 3 ? `🔥${ps.streak}` : '';
      const holding = state.currentId === ps.id && state.phase === 'playing';
      if (ps.id === me && isMyTurn()) setBubble(me, input.value);
      else if (holding) setBubble(ps.id, ps.input);
      // Not their turn: keep showing the word they played last time around.
      else setBubble(ps.id, ps.lastWord, false, { last: true, prompt: ps.lastPrompt });
    }

    function setBubble(id, text, big = Boolean(pstate(id) && pstate(id).big), { last = false, prompt = state.prompt } = {}) {
      const s = seatEls.get(id);
      if (!s) return;
      clear(s.bubble);
      if (text) s.bubble.append(highlight(h, text, prompt));
      s.bubble.classList.toggle('last', last && Boolean(text));
      s.bubble.title = last && text ? 'Their previous word' : '';
      const len = (text || '').length;
      // Godlike/hacker words are never shrunk or wrapped — the bubble grows as big as it needs.
      s.bubble.classList.toggle('huge', big);
      s.bubble.classList.toggle('len-m', !big && len > 11 && len <= 16);
      s.bubble.classList.toggle('len-l', !big && len > 16);
      s.bubble.classList.toggle('show', Boolean(text) || (state.currentId === id && state.phase === 'playing'));
      arena.classList.toggle('has-huge', Boolean(seatsLayer.querySelector('.wb-bubble.huge.show')));
    }
    function renderMyBubble(text) {
      setBubble(me, text);
    }

    // ---------------------------------------------------------- arrow
    function pointArrowAt(id) {
      const s = seatEls.get(id);
      if (!s) return;
      const rect = arena.getBoundingClientRect();
      const dx = ((s.x - 50) / 100) * rect.width;
      const dy = ((s.y - 47) / 100) * rect.height;
      let target = (Math.atan2(dy, dx) * 180) / Math.PI;
      // shortest rotation from the current angle
      let delta = ((target - arrowAngle) % 360 + 540) % 360 - 180;
      arrowAngle += delta;
      arrow.style.transform = `translate(-50%, -50%) rotate(${arrowAngle}deg)`;
      arrow.classList.add('show');
    }

    // ---------------------------------------------------------- render
    function render() {
      if (!state) return;
      // turn change (handled first so the seat bubbles see a fresh input)
      if (state.turnId !== lastTurnId && state.phase === 'playing' && !state.locked) {
        lastTurnId = state.turnId;
        bomb.classList.remove('nervous');
        bomb.classList.remove('pass');
        void bomb.offsetWidth;
        bomb.classList.add('pass');
        if (state.currentId === me) {
          ctx.sound.play('turn');
          input.value = '';
          fitInput();
          feedback.textContent = '';
        }
      }

      buildSeats();
      state.players.forEach(renderSeat);

      // prompt / bomb
      promptEl.textContent = state.prompt ? state.prompt.toUpperCase() : '';
      promptEl.classList.toggle('long', Boolean(state.prompt && state.prompt.length > 2));
      promptInfo.textContent = state.prompt && state.phase === 'playing'
        ? `≈ ${state.promptCount.toLocaleString()} possible words` : '';
      bomb.classList.toggle('idle', state.phase !== 'playing');
      fuseRing.classList.toggle('show', Boolean(state.fuseEndsAt) && state.phase === 'playing' && !state.locked);

      if (state.phase === 'playing' && state.currentId) pointArrowAt(state.currentId);
      else arrow.classList.remove('show');

      // controls
      const mine = isMyTurn();
      const myPs = pstate(me);
      input.disabled = !mine;
      submitBtn.disabled = !mine;
      controls.classList.toggle('my-turn', mine);
      if (mine) {
        input.placeholder = `Type a word containing “${state.prompt.toUpperCase()}”`;
        const tag = document.activeElement && document.activeElement.tagName;
        const typingElsewhere = (tag === 'INPUT' || tag === 'TEXTAREA') && document.activeElement !== input && document.activeElement.value;
        if (!typingElsewhere) setTimeout(() => !destroyed && input.focus(), 0);
      } else {
        input.placeholder = state.isParticipant ? (myPs && !myPs.alive ? 'You\'re out — cheer them on!' : 'Wait for your turn…') : 'Spectating…';
        if (!state.locked) { input.value = ''; fitInput(); }
      }
      const cur = ctx.player(state.currentId);
      clear(turnLabel);
      if (state.phase === 'countdown') turnLabel.append('Get ready…');
      else if (state.phase === 'over') turnLabel.append('Game over!');
      else if (mine && state.autopilot) turnLabel.append(h('span.wb-you', '💣 Your turn!'), ' ', h('span.wb-autopilot', `🤖 Autopilot (${state.autopilot}) is playing for you`));
      else if (mine) turnLabel.append(h('span.wb-you', '💣 Your turn!'), ' Quick, type a word!');
      else if (cur) turnLabel.append(avatar(cur, 'xs'), h('b', cur.name), ' is holding the bomb…');

      renderAlphabet(myPs);
      renderLog();
      renderStats();
      startTicking();
    }

    function renderAlphabet(myPs) {
      clear(alphabetEl);
      if (!state.alphabet || !state.isParticipant || !myPs) {
        alphabetEl.style.display = 'none';
        return;
      }
      alphabetEl.style.display = '';
      const have = new Set(myPs.letters);
      alphabetEl.append(h('span.wb-alpha-label', '❤️ Bonus'));
      for (const ch of state.alphabet) {
        alphabetEl.append(h(`span.wb-letter${have.has(ch) ? '.on' : ''}`, { dataset: { l: ch } }, ch.toUpperCase()));
      }
      alphabetEl.append(h('span.wb-alpha-count', `${have.size}/${state.alphabet.length}`));
    }

    function renderLog() {
      clear(logEl);
      const items = [...state.log].reverse();
      if (!items.length) {
        logEl.append(h('div.wb-empty', 'No words yet…'));
        return;
      }
      for (const item of items) {
        const p = ctx.player(item.playerId) || { name: '?', avatar: '👤', color: '#888' };
        logEl.append(h('div.wb-log-row', avatar(p, 'xs'), h('div.wb-log-word', highlight(h, item.word, item.prompt))));
      }
    }

    function renderStats() {
      clear(statsEl);
      const alive = state.players.filter((p) => p.alive).length;
      const rows = [
        ['Turn', state.turnCount || '—'],
        ['Words used', state.usedCount],
        [state.solo ? 'Mode' : 'Still alive', state.solo ? 'Practice' : `${alive}/${state.players.length}`],
      ];
      const myPs = pstate(me);
      if (myPs) rows.push(['Your words', myPs.words]);
      for (const [k, v] of rows) statsEl.append(h('div.wb-stat', h('span', k), h('b', String(v))));
    }

    // -------------------------------------------------- ticking & fuse
    function startTicking() {
      if (tickTimer || destroyed) return;
      let n = 0;
      const loop = () => {
        if (destroyed) return;
        let delay = 520;
        if (state && state.phase === 'playing' && !state.locked) {
          const elapsed = ctx.serverNow() - state.turnStartedAt;
          if (elapsed > 4500) bomb.classList.add('nervous');
          let urgent = false;
          if (state.fuseEndsAt) {
            const left = state.fuseEndsAt - ctx.serverNow();
            urgent = left < 3000;
            delay = left < 1500 ? 160 : left < 3000 ? 280 : 520;
          }
          const mine = state.currentId === me;
          if (mine || urgent) ctx.sound.play(n++ % 2 ? 'tick' : 'tock', urgent);
          else if (n++ % 2 === 0) ctx.sound.play('tock');
        }
        tickTimer = setTimeout(loop, delay);
      };
      loop();
    }

    function frame() {
      if (destroyed) return;
      if (state) {
        if (state.fuseEndsAt && state.phase === 'playing' && !state.locked) {
          const total = Math.max(1, state.fuseEndsAt - state.turnStartedAt);
          const left = Math.max(0, state.fuseEndsAt - ctx.serverNow());
          // Elapsed share of the fuse: the empty wedge sweeps clockwise from 12 o'clock.
          const frac = left / total;
          fuseRing.style.setProperty('--e', `${(1 - frac) * 100}%`);
          fuseRing.classList.toggle('low', frac < 0.5 && frac >= 0.25);
          fuseRing.classList.toggle('urgent', frac < 0.25);
        }
        if (state.phase === 'countdown') {
          const left = state.countdownEndsAt - ctx.serverNow();
          const secs = Math.ceil(left / 1000);
          countdown.classList.add('show');
          const label = secs > 3 ? '' : secs > 0 ? String(secs) : 'GO!';
          if (label && label !== lastCountdownSecond) {
            lastCountdownSecond = label;
            countdown.textContent = label;
            countdown.classList.remove('pop');
            void countdown.offsetWidth;
            countdown.classList.add('pop');
            ctx.sound.play(label === 'GO!' ? 'go' : 'countdown');
          }
          if (!label && !countdown.textContent) countdown.textContent = '💣';
        } else if (countdown.classList.contains('show') && !countdown.dataset.hiding) {
          if (lastCountdownSecond !== 'GO!') ctx.sound.play('go');
          lastCountdownSecond = 'GO!';
          countdown.textContent = 'GO!';
          countdown.dataset.hiding = '1';
          setTimeout(() => {
            countdown.classList.remove('show');
            delete countdown.dataset.hiding;
          }, 450);
        }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    // ---------------------------------------------------------- effects
    function seatCenter(id) {
      const s = seatEls.get(id);
      return s ? { x: s.x, y: s.y } : { x: 50, y: 50 };
    }

    function floatText(id, content, cls = '') {
      const huge = cls.includes('huge');
      const { x: rawX, y } = seatCenter(id);
      // Normal long words are nudged inside the arena; huge (godlike/hacker) words are centred so
      // the whole thing is visible no matter which seat played it.
      const x = huge ? 50 : Math.min(78, Math.max(22, rawX));
      const el = h(`div.wb-float${cls ? '.' + cls : ''}`, { style: { left: `${x}%`, top: `${y}%` } }, content);
      if (!huge && el.textContent.length > 14) el.style.fontSize = el.textContent.length > 18 ? '15px' : '18px';
      fxLayer.append(el);
      setTimeout(() => el.remove(), 1600);
    }

    function burst(x = 50, y = 47, colors = ['#ff5d5d', '#ff9f43', '#feca57', '#fff'], count = 28) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 80 + Math.random() * 180;
        const el = h('div.wb-particle', {
          style: {
            left: `${x}%`, top: `${y}%`,
            background: colors[i % colors.length],
            width: `${6 + Math.random() * 10}px`, height: `${6 + Math.random() * 10}px`,
          },
        });
        el.style.setProperty('--dx', `${Math.cos(a) * d}px`);
        el.style.setProperty('--dy', `${Math.sin(a) * d}px`);
        fxLayer.append(el);
        setTimeout(() => el.remove(), 900);
      }
    }

    function pulse(el, cls, ms = 700) {
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
      setTimeout(() => el.classList.remove(cls), ms);
    }

    function showCenterMsg(content, ms = 1500) {
      clear(centerMsg);
      centerMsg.append(content);
      pulse(centerMsg, 'show', ms);
    }

    // ---------------------------------------------------------- events
    function onEvent(type, p) {
      switch (type) {
        case 'typing':
          if (state && p.playerId === state.currentId) {
            const ps = pstate(p.playerId);
            if (ps) { ps.input = p.text; ps.big = Boolean(p.big); }
            if (p.playerId !== me) {
              setBubble(p.playerId, p.text, Boolean(p.big));
              ctx.sound.play('key');
            } else if (state.autopilot) {
              // Autopilot is typing for me — mirror it in my own box.
              input.value = p.text;
              fitInput();
              setBubble(me, p.text, Boolean(p.big));
            }
          }
          break;

        case 'correct': {
          const done = pstate(p.playerId);
          if (done) { done.lastWord = p.word; done.lastPrompt = p.prompt; }
          const s = seatEls.get(p.playerId);
          if (s) pulse(s.seat, 'good', 700);
          floatText(p.playerId, highlight(h, p.word, p.prompt), p.big ? 'good.huge' : 'good');
          ctx.sound.play('correct');
          if (p.playerId === me) {
            input.value = '';
            fitInput();
            if (p.newLetters.length) {
              p.newLetters.forEach((l, i) => setTimeout(() => {
                const tile = alphabetEl.querySelector(`[data-l="${l}"]`);
                if (tile) pulse(tile, 'pop', 500);
              }, i * 60));
            }
            if (p.long) confetti({ count: 80, originY: 0.6 });
          }
          if (p.bonus === true) {
            ctx.sound.play('heart');
            floatText(p.playerId, '+❤️', 'heart');
            const who = ctx.player(p.playerId);
            if (p.playerId === me) toast('Alphabet complete! +1 heart ❤️', 'success');
            else if (who) toast(`${who.name} completed the alphabet! ❤️`);
          }
          if (p.streak >= 5 && p.streak % 5 === 0) floatText(p.playerId, `🔥 ${p.streak} streak!`, 'streak');
          if (p.long) {
            // Above the bomb, so it never covers the next prompt.
            const wow = h('div.wb-float.streak.wb-wow-float', { style: { left: '50%', top: '18%' } }, `🤯 ${p.word.length} letters!`);
            fxLayer.append(wow);
            setTimeout(() => wow.remove(), 1600);
          }
          break;
        }

        case 'reject': {
          const s = seatEls.get(p.playerId);
          if (s) pulse(s.seat, 'bad', 500);
          if (p.playerId === me) {
            ctx.sound.play('wrong');
            pulse(controls, 'shake', 500);
            feedback.textContent = p.reason === 'prompt' && state
              ? `Must contain “${state.prompt.toUpperCase()}”` : REASONS[p.reason] || 'Nope';
            input.select();
          } else {
            floatText(p.playerId, '✗', 'bad');
          }
          if (p.fuseEndsAt && state) state.fuseEndsAt = p.fuseEndsAt;
          break;
        }

        case 'explode': {
          ctx.sound.play('boom');
          pulse(bomb, 'boom', 900);
          pulse(arena, 'shake', 600);
          const { x, y } = seatCenter(p.playerId);
          burst(50, 47);
          burst(x, y, ['#ff5d5d', '#2c3060', '#feca57'], 14);
          const s = seatEls.get(p.playerId);
          if (s) pulse(s.seat, 'hit', 900);
          floatText(p.playerId, p.eliminated ? '💀' : '💔', 'bad');
          if (p.examples && p.examples.length) {
            showCenterMsg(h('div.wb-examples', h('div.muted', 'Could have played'),
              p.examples.map((w) => h('div', highlight(h, w, p.prompt)))), 1550);
          }
          if (p.playerId === me) {
            feedback.textContent = p.eliminated ? 'You\'re out! 💀' : 'Boom! You lost a heart.';
            if (p.eliminated) ctx.sound.play('lose');
          }
          break;
        }

        case 'staffHeart':
          floatText(p.playerId, p.delta > 0 ? '+❤️' : '💔', p.delta > 0 ? 'heart' : 'bad');
          ctx.sound.play(p.delta > 0 ? 'heart' : 'wrong');
          break;

        default:
          break;
      }
    }

    function onState(s) {
      state = s;
      render();
    }

    function onRoom() {
      if (state) render();
    }

    const ro = new ResizeObserver(() => state && state.currentId && pointArrowAt(state.currentId));
    ro.observe(arena);

    return {
      onState,
      onEvent,
      onRoom,
      destroy() {
        destroyed = true;
        clearTimeout(tickTimer);
        cancelAnimationFrame(raf);
        ro.disconnect();
        document.removeEventListener('keydown', onGlobalKey, true);
      },
    };
  },
};
