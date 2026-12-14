// The season's music checker: every piece in public/js/core/carols.js (the same file the browser plays), parsed and
// checked: real notes, positive lengths, chords that exist, tune and chords the same length (within a beat), 30–90 s
// a piece, no two names the same, the melody in the music box's range, ending on the home chord, and how many of the
// melody's notes on the bar's strong beats sit in the chord under them (a wrong bar or a slipped pickup shows up here;
// under 60% fails, under 75% is a warning to read).
//   node scripts/carols-check.mjs           the checks
//   node scripts/carols-check.mjs --score   and every tune, bar by bar, as scale degrees of its key (to read against
//                                           the real melody: 1 = the key note, b3 = a flat third, ...)
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = await import(`${ROOT}/public/js/core/carols.js`);
const score = process.argv.includes('--score');

const DEG = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
const keyOf = (k) => { const minor = k.endsWith('m'); return { tonic: C.NOTE[minor ? k.slice(0, -1) : k], minor, chord: k }; };
const LO = C.midi('D4'); const HI = C.midi('A6');
let fails = 0; let warns = 0;
const fail = (p, msg) => { fails++; console.log(`  ✗ ${p.name}: ${msg}`); };
const warn = (p, msg) => { warns++; console.log(`  ! ${p.name}: ${msg}`); };

const names = new Set();
console.log(`${C.WINTER.length} pieces (${C.WINTER.filter((p) => p.from === 'trad').length} traditional, ${C.WINTER.filter((p) => p.from === 'original').length} original)\n`);
let total = 0;
for (const p of C.WINTER) {
  if (names.has(p.name)) fail(p, 'a second piece with this name'); names.add(p.name);
  if (!p.key || !p.from) fail(p, 'no key or from');
  if (!(p.bpm > 0)) fail(p, `bpm ${p.bpm}`);
  if (p.up && p.up % 12) fail(p, `up ${p.up} isn't whole octaves (the chords don't move)`);
  if (p.voice && !['box', 'bell', 'warm', 'harp'].includes(p.voice)) fail(p, `voice ${p.voice}`);
  if (p.beats && ![2, 3, 4].includes(p.beats)) fail(p, `beats ${p.beats}`);
  let tl = 0; let lo = 99; let hi = 0;
  for (const [n, b] of p.tune) {
    if (!(b > 0) || !Number.isFinite(b)) fail(p, `a note of ${b} beats at ${tl}`);
    if (n !== null) {
      const m = C.midi(n);
      if (!Number.isFinite(m)) fail(p, `"${n}" isn't a note (at beat ${tl})`);
      else { lo = Math.min(lo, m + (p.up || 0)); hi = Math.max(hi, m + (p.up || 0)); }
    }
    tl += b;
  }
  let cl = 0;
  for (const [c, b] of p.chords) {
    if (!(b > 0)) fail(p, `a chord of ${b} beats at ${cl}`);
    if (!C.chordShape(c)) fail(p, `"${c}" isn't a chord (at beat ${cl})`);
    else if (!C.chordNotes(c).every(Number.isFinite)) fail(p, `chord ${c} has no frequencies`);
    cl += b;
  }
  if (Math.abs(tl - cl) > 1) fail(p, `the tune is ${tl} beats, the chords ${cl}`);
  const len = Math.max(tl, cl) * (p.times || 1);
  const secs = (len + 1) * 60 / p.bpm;
  total += secs;
  if (secs < 30 || secs > 90) fail(p, `${secs.toFixed(1)} s long`);
  if (lo < LO || hi > HI) warn(p, `range ${lo}–${hi} (MIDI, after up) is outside D4–A6`);
  // the chord under each note; strong beats = the start of each group of `beats` (after the pickup)
  const per = p.beats || 4; const pick = p.pickup || 0;
  const chordAt = (t) => { let c = 0; for (const [n, b] of p.chords) { if (t < c + b - 1e-9) return n; c += b; } return p.chords[p.chords.length - 1][0]; };
  const fits = (note, ch) => { const s = C.chordShape(ch); const pc = ((C.midi(note) - s.root) % 12 + 12) % 12; return s.steps.includes(pc); };
  let strong = 0; let ok = 0; const off = []; let t = 0;
  for (const [n, b] of p.tune) {
    const rel = t - pick;
    if (n && rel >= 0 && Math.abs(rel / per - Math.round(rel / per)) < 1e-9) { strong++; if (fits(n, chordAt(t))) ok++; else off.push(`${n}/${chordAt(t)}@${t}`); }
    t += b;
  }
  const pct = strong ? Math.round((ok / strong) * 100) : 100;
  if (pct < 60) fail(p, `only ${pct}% of strong-beat notes in their chord: ${off.join(' ')}`);
  else if (pct < 75) warn(p, `${pct}% of strong-beat notes in their chord (suspensions and passing notes are fine; read them): ${off.join(' ')}`);
  const last = [...p.tune].reverse().find(([n]) => n);
  const lastChord = p.chords[p.chords.length - 1][0];
  const k = keyOf(p.key);
  if (lastChord !== p.key) fail(p, `ends on ${lastChord}, not its home chord ${p.key}`);
  if (!fits(last[0], lastChord)) fail(p, `the last note ${last[0]} isn't in the last chord ${lastChord}`);
  console.log(`  ✓ ${p.name.padEnd(30)} ${p.from.padEnd(8)} ${String(p.key).padEnd(3)} ${String(per === 3 ? '3' : per).padEnd(2)} ${String(p.bpm).padStart(3)} bpm  ${secs.toFixed(1).padStart(5)} s  ${(p.voice || 'box').padEnd(4)}${p.bells ? ' +bells' : '       '}  strong beats in chord ${pct}%${off.length ? `  (off: ${off.slice(0, 6).join(' ')}${off.length > 6 ? ' …' : ''})` : ''}`);
  if (score) {
    // the tune in scale degrees, a bar to a group: "5" a beat, "5:2" two beats, "5:.5" half a beat
    const deg = (n) => { if (!n) return 'r'; const m = C.midi(n); const o = Math.floor((m - 60 - k.tonic) / 12); return DEG[((m - k.tonic) % 12 + 12) % 12] + (o > 0 ? "'".repeat(o) : ','.repeat(-o)); }; // (no mark: the octave from the key note above middle C)
    const barLen = per === 3 ? 3 : per === 2 ? 2 : 4; const out = []; let bar = []; let bt = -pick; let tt = 0;
    for (const [n, b] of p.tune) {
      bar.push(b === 1 ? deg(n) : `${deg(n)}:${String(b).replace(/^0/, '')}`); bt += b; tt += b;
      if (bt >= barLen - 1e-9 || bt >= 0 && Math.abs(bt) < 1e-9) { out.push(bar.join(' ')); bar = []; bt = 0; }
    }
    if (bar.length) out.push(bar.join(' '));
    const lines = []; for (let i = 0; i < out.length; i += 4) lines.push(out.slice(i, i + 4).join(' | '));
    console.log(`      ${lines.join('\n      ')}\n`);
  }
}
console.log(`\n${C.WINTER.length} pieces, ${(total / 60).toFixed(1)} minutes before it goes round again. ${fails ? `${fails} FAILED` : 'All checks pass'}${warns ? `, ${warns} warnings` : ''}.`);
process.exit(fails ? 1 : 0);
