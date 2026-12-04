// Word Bomb staff tools: dictionary management. Mounted in the staff panel's "Game tools" tab.
// Talks to WordBomb.onStaffCommand → dictionary.staffCommand on the server.

export default {
  mount(root, { command, ui }) {
    const { h, clear, toast } = ui;

    const summary = h('div.row.wrap', { style: { gap: '6px', marginBottom: '14px' } });
    async function loadSummary() {
      const s = await command('summary', {}, { quiet: true });
      if (!s.ok) return;
      clear(summary);
      [['📖', `${s.words.toLocaleString()} words`], ['✨', `${s.custom} custom`], ['⛔', `${s.banned} banned`],
        ['🧼', `${s.profanity} filter entries`], ['🎯', `${s.prompts.toLocaleString()} prompts`]]
        .forEach(([i, t]) => summary.append(h('span.chip', `${i} ${t}`)));
    }

    // ---- check a word
    const checkInput = h('input.input', { placeholder: 'Is this a word?', 'aria-label': 'Word to check' });
    const checkOut = h('div.wb-staff-out');
    const check = async () => {
      const w = checkInput.value.trim();
      if (!w) return;
      const r = await command('check', { word: w }, { quiet: true });
      if (!r.ok) return;
      clear(checkOut);
      checkOut.append(
        h('b', r.word.toUpperCase(), ' '),
        h(`span.chip${r.valid ? '.live' : '.warn'}`, r.valid ? '✅ accepted' : '❌ not accepted'),
        ' ', !r.clean && h('span.chip.warn', '🧼 blocked by work-friendly filter'),
        ' ', r.custom && h('span.chip', '✨ custom'), ' ', r.banned && h('span.chip.warn', '⛔ banned'),
        ' ', h('span.chip', r.inBaseList ? 'in base dictionary' : 'not in base dictionary'));
    };
    checkInput.addEventListener('keydown', (e) => e.key === 'Enter' && check());

    // ---- explore a prompt
    const exploreInput = h('input.input', { placeholder: 'Prompt, e.g. QU', maxlength: 6, 'aria-label': 'Prompt to explore' });
    const exploreOut = h('div.wb-staff-out');
    const explore = async () => {
      const r = await command('explore', { prompt: exploreInput.value }, { quiet: true });
      if (!r.ok) return;
      clear(exploreOut);
      exploreOut.append(
        h('div', h('b', r.prompt.toUpperCase()), ` → ${r.count.toLocaleString()} words`,
          r.tiers.length ? ` · fits: ${r.tiers.join(', ')}` : ' · too rare for any difficulty (only via "Set prompt")'),
        h('div.wb-staff-words', r.sample.map((w) => h('span.chip', w))));
    };
    exploreInput.addEventListener('keydown', (e) => e.key === 'Enter' && explore());

    // ---- editable lists
    function listEditor({ title, hint, listCmd, addCmd, removeCmd, addLabel, placeholder }) {
      const box = h('div.wb-staff-list');
      const input = h('textarea.input', { rows: 2, placeholder });
      async function load() {
        const r = await command(listCmd, {}, { quiet: true });
        if (!r.ok) return;
        clear(box);
        if (!r.items.length) box.append(h('span.hint', 'Empty.'));
        for (const w of r.items) {
          box.append(h('span.chip.wb-staff-item', w, h('button', {
            'aria-label': `Remove ${w}`, title: 'Remove',
            onclick: async () => { await command(removeCmd, { words: w }); load(); loadSummary(); },
          }, '×')));
        }
      }
      load();
      return h('div.wb-staff-section',
        h('h4', title), h('p.hint', hint),
        h('div.row', input, h('button.btn.btn-primary', {
          onclick: async () => {
            if (!input.value.trim()) return;
            const r = await command(addCmd, { words: input.value }, { quiet: true });
            if (r.ok) {
              const n = (r.added || r.banned || []).length;
              toast(`${addLabel}: ${n} word${n === 1 ? '' : 's'}${r.invalid && r.invalid.length ? ` (skipped: ${r.invalid.join(', ')})` : ''}`, 'success');
              input.value = '';
              load();
              loadSummary();
            }
          },
        }, addLabel)),
        box);
    }

    root.append(
      summary,
      h('div.wb-staff-grid',
        h('div.wb-staff-section', h('h4', '🔎 Check a word'), h('div.row', checkInput, h('button.btn', { onclick: check }, 'Check')), checkOut),
        h('div.wb-staff-section', h('h4', '🎯 Explore a prompt'), h('div.row', exploreInput, h('button.btn', { onclick: explore }, 'Explore')), exploreOut)),
      listEditor({
        title: '✨ Custom words', hint: 'Company names, jargon, inside jokes. Accepted immediately in every room.',
        listCmd: 'listCustom', addCmd: 'addWords', removeCmd: 'removeWords', addLabel: 'Add words', placeholder: 'bullis, standup, synergize…',
      }),
      listEditor({
        title: '⛔ Banned words', hint: 'Never accepted, even if they are in the dictionary.',
        listCmd: 'listBanned', addCmd: 'banWords', removeCmd: 'unbanWords', addLabel: 'Ban words', placeholder: 'words to ban…',
      }),
      listEditor({
        title: '🧼 Work-friendly filter', hint: 'Blocked when a room has "Work-friendly words" on. Prefix with * to block every word containing it.',
        listCmd: 'listProfanity', addCmd: 'addProfanity', removeCmd: 'removeProfanity', addLabel: 'Add to filter', placeholder: 'word or *root',
      }),
    );
    loadSummary();
  },
};
