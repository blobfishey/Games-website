// ─── STARTER TEMPLATE (client) ───────────────────────────────────────────────
// Pairs with server/games/_template/index.js. Copy this folder to
// public/games/<your-id>/ — the folder name must equal the server meta.id.
// Add an optional style.css next to this file; it's loaded automatically.
// See public/js/core/gameHost.js for everything available on `ctx`.
// ─────────────────────────────────────────────────────────────────────────────

export default {
  mount(root, ctx) {
    const { h, clear, avatar } = ctx.ui;
    let state = null;

    const status = h('h2', { style: { fontSize: '48px', textAlign: 'center' } });
    const button = h('button.btn.btn-xl.btn-primary', {
      style: { width: '100%', height: '200px', fontSize: '40px' },
      onclick: () => ctx.send('click'),
    }, 'Wait…');
    const board = h('div', { style: { display: 'grid', gap: '6px', marginTop: '16px' } });

    root.append(h('div.card.card-pad', status, button, board));

    function render() {
      status.textContent = `Round ${state.round}/${state.rounds}`;
      button.textContent = state.phase === 'go' ? 'GO! CLICK!' : state.phase === 'waiting' ? 'Wait for it…' : 'Next round…';
      button.className = `btn btn-xl ${state.phase === 'go' ? 'btn-go' : 'btn-primary'}`;
      button.disabled = !state.isParticipant || Boolean(state.roundResults[ctx.me]);
      clear(board);
      for (const [id, score] of Object.entries(state.scores)) {
        const p = ctx.player(id);
        if (!p) continue;
        const r = state.roundResults[id];
        board.append(h('div.row', avatar(p, 'sm'), h('b.grow', p.name),
          h('span.chip', r ? (r.early ? 'too early!' : `${r.ms} ms`) : '…'),
          h('span.chip', `${score.roundWins} wins`)));
      }
    }

    return {
      onState(s) {
        state = s;
        if (s.phase === 'go') ctx.sound.play('go');
        render();
      },
      onEvent(type) {
        if (type === 'early') ctx.sound.play('wrong');
        if (type === 'clicked') ctx.sound.play('correct');
      },
      onRoom() {
        if (state) render();
      },
      destroy() {},
    };
  },
};
