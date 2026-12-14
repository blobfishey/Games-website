// The season's tunes (played by core/music.js). Plain data and the little parsers for it, nothing else: no audio, no
// page (scripts/carols-check.mjs reads this same file in Node to check every piece).
//
// A piece: { name, bpm (beats a minute), tune: seq('note:beats …'), chords: bars('chord:beats …'), and optionally
//   up: semitones the tune is moved (12 = an octave up, for the music box's register; chords and bass don't move),
//   beats: 3 for a waltz or a 6/8 written in eighths (the bass on every 3rd beat; otherwise every 2nd), bells: sleigh
//   bells on every beat, voice: 'box' (the music box, the default) | 'bell' | 'warm' | 'harp', times: play it n times,
//   key / pickup (beats before the first bar line) / from ('trad' | 'original'): for the checker only }.
// Notes: C4 is middle C, sharps or flats (F#4, Bb4), r for a rest. Chords: C, Am, G7, Dm7, Cmaj7, Bdim, Gsus4.
// Every tune here is either a traditional carol or hymn tune old enough to be public domain, in an arrangement made
// here, or an original piece written for this site. No words: titles only.

export const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
/** 'F#4' → its MIDI number (C4 = 60), or NaN if it isn't a note. */
export const midi = (n) => { const m = /^([A-G][#b]?)(\d)$/.exec(n); return m && m[1] in NOTE ? NOTE[m[1]] + (Number(m[2]) + 1) * 12 : NaN; };
export const freq = (n) => 440 * 2 ** ((midi(n) - 69) / 12);
export const CHORD = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], sus4: [0, 5, 7] };
/** 'G7' → its root's pitch class and the semitones above it, or null if it isn't a chord. */
export const chordShape = (c) => { const m = /^([A-G][#b]?)(maj7|m7|m|7|dim|sus4)?$/.exec(c); return m && m[1] in NOTE ? { root: NOTE[m[1]], steps: CHORD[m[2] || ''] } : null; };
/** 'G7' → the frequencies of its notes, around octave 3. */
export const chordNotes = (c) => { const { root, steps } = chordShape(c); const f = 440 * 2 ** ((root + 48 - 69) / 12); return steps.map((s) => f * 2 ** (s / 12)); };
export const seq = (s) => s.trim().split(/\s+/).map((t) => { const [n, b] = t.split(':'); return [n === 'r' ? null : n, Number(b)]; });
export const bars = (s) => s.trim().split(/\s+/).map((t) => { const [c, b] = t.split(':'); return [c, Number(b)]; });

export const WINTER = [
  // ------------------------------------------------------------------ the first three (traditional)
  {
    name: 'Jingle Bells', bpm: 116, up: 12, bells: true, key: 'C', from: 'trad',
    tune: seq(`E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4
      F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2
      E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:0.5 E4:4
      F4:1 F4:1 F4:1.5 F4:0.5 F4:1 E4:1 E4:1 E4:0.5 E4:0.5 G4:1 G4:1 F4:1 D4:1 C4:4`),
    chords: bars('C:4 C:4 C:4 C:4 F:4 C:4 D:4 G7:4 C:4 C:4 C:4 C:4 F:4 C:4 G7:4 C:4'),
  },
  {
    name: 'Deck the Halls', bpm: 124, up: 12, key: 'C', from: 'trad',
    tune: seq(`G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 C4:1 B3:1 C4:2
      G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:0.5 E4:0.5 F4:0.5 D4:0.5 E4:1.5 D4:0.5 C4:1 B3:1 C4:2
      D4:1.5 E4:0.5 F4:1 D4:1 E4:1.5 F4:0.5 G4:1 D4:1 E4:0.5 F#4:0.5 G4:1 A4:0.5 B4:0.5 C5:1 B4:1 A4:1 G4:2
      G4:1.5 F4:0.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 A4:0.5 A4:0.5 A4:0.5 A4:0.5 G4:1.5 F4:0.5 E4:1 D4:1 C4:2`),
    chords: bars(`C:4 C:4 Dm:2 C:2 G7:2 C:2 C:4 C:4 Dm:2 C:2 G7:2 C:2
      G:4 C:4 D:2 G:2 D7:2 G:2 C:4 C:4 F:2 C:2 G7:2 C:2`),
  },
  {
    name: 'We Wish You a Merry Christmas', bpm: 132, up: 12, beats: 3, times: 2, key: 'G', from: 'trad',
    tune: seq(`r:2 D4:1 G4:1 G4:0.5 A4:0.5 G4:0.5 F#4:0.5 E4:1 E4:1 E4:1 A4:1 A4:0.5 B4:0.5 A4:0.5 G4:0.5 F#4:1 D4:1 D4:1
      B4:1 B4:0.5 C5:0.5 B4:0.5 A4:0.5 G4:1 E4:1 D4:0.5 D4:0.5 E4:1 A4:1 F#4:1 G4:2 D4:1
      G4:1 G4:1 G4:1 F#4:2 F#4:1 G4:1 F#4:1 E4:1 D4:2 A4:1 B4:1 A4:1 G4:1 D5:1 D4:1 D4:0.5 D4:0.5 E4:1 A4:1 F#4:1 G4:3`),
    chords: bars(`G:3 G:3 C:3 A7:3 D:3 B7:3 C:2 D:1 C:1 D7:2 G:3
      G:3 D:3 Em:3 D:3 G:3 G:3 C:1 D7:2 G:3`),
  },

  // ------------------------------------------------------------------ traditional carols and hymn tunes
  {
    // Gruber, 1818. 6/8, written in eighths (bpm in eighths): a music-box lullaby.
    name: 'Silent Night', bpm: 150, up: 12, beats: 3, key: 'C', from: 'trad',
    tune: seq(`G4:3 A4:1 G4:2 E4:6 G4:3 A4:1 G4:2 E4:6
      D5:4 D5:2 B4:6 C5:4 C5:2 G4:6
      A4:4 A4:2 C5:3 B4:1 A4:2 G4:3 A4:1 G4:2 E4:6
      A4:4 A4:2 C5:3 B4:1 A4:2 G4:3 A4:1 G4:2 E4:6
      D5:4 D5:2 F5:3 D5:1 B4:2 C5:6 E5:6
      C5:3 G4:1 E4:2 G4:3 F4:1 D4:2 C4:12`),
    chords: bars('C:12 C:12 G7:12 C:12 F:12 C:12 F:12 C:12 G7:12 C:12 C:6 G7:6 C:12'),
  },
  {
    // Handel / Lowell Mason, "Antioch", 1839. 2/4, played twice.
    name: 'Joy to the World', bpm: 96, up: 12, beats: 2, bells: true, times: 2, key: 'D', from: 'trad',
    tune: seq(`D5:1 C#5:0.75 B4:0.25 A4:1.5 G4:0.5 F#4:1 E4:1 D4:1.5 A4:0.5
      B4:1.5 B4:0.5 C#5:1.5 C#5:0.5 D5:1.5 D5:0.5
      D5:0.5 C#5:0.5 B4:0.5 A4:0.5 A4:0.75 G4:0.25 F#4:0.5 D5:0.5 D5:0.5 C#5:0.5 B4:0.5 A4:0.5 A4:0.75 G4:0.25 F#4:0.5 F#4:0.5
      F#4:0.5 F#4:0.5 F#4:0.5 F#4:0.25 G4:0.25 A4:1.5 G4:0.25 F#4:0.25 E4:0.5 E4:0.5 E4:0.5 E4:0.25 F#4:0.25 G4:1.5 F#4:0.25 E4:0.25
      D4:0.5 D5:1 B4:0.5 A4:0.75 G4:0.25 F#4:0.5 G4:0.5 F#4:1 E4:1 D4:2`),
    chords: bars(`D:2 D:2 D:1 A7:1 D:2 G:2 A:2 D:2
      D:1 G:1 D:2 D:1 G:1 D:2
      D:2 D:2 A7:2 A7:2 D:1 G:1 D:2 D:1 A7:1 D:2`),
  },
  {
    // "Adeste Fideles", J. F. Wade, 18th century.
    name: 'O Come, All Ye Faithful', bpm: 96, up: 12, pickup: 1, key: 'G', from: 'trad',
    tune: seq(`G4:1 G4:2 D4:1 G4:1 A4:2 D4:2 B4:1 A4:1 B4:1 C5:1 B4:2 A4:1 G4:1
      G4:2 F#4:1 E4:1 F#4:1 G4:1 A4:1 B4:1 F#4:2 E4:1.5 D4:0.5 D4:3 D5:1
      D5:2 C5:1 B4:1 C5:2 B4:2 A4:1 B4:1 G4:1 A4:1 F#4:1.5 E4:0.5 D4:1 G4:1
      G4:1 F#4:1 G4:1 A4:1 G4:2 D4:1 B4:1 B4:1 A4:1 B4:1 C5:1 B4:2 A4:1 B4:1
      C5:1 B4:1 A4:1 G4:1 F#4:2 G4:1 C5:1 B4:2 A4:2 G4:3`),
    chords: bars(`G:1 G:4 D:4 G:1 D:1 G:1 Am:1 G:2 D:1 G:1
      G:2 D:1 Em:1 D:1 G:1 D:1 G:1 D:2 A7:2 D:4
      G:2 C:1 G:1 C:2 G:2 D:1 G:1 Em:1 D:1 D:3 G:1
      G:1 D:1 G:1 D:1 G:2 D:1 G:1 G:1 D:1 G:1 C:1 G:2 D:1 G:1
      C:1 G:1 D:1 Em:1 D:2 G:1 C:1 G:2 D7:2 G:3`),
  },
  {
    // Mendelssohn, 1840.
    name: 'Hark! The Herald Angels Sing', bpm: 112, up: 12, key: 'G', from: 'trad',
    tune: seq(`D4:1 G4:1 G4:1.5 F#4:0.5 G4:1 B4:1 B4:1 A4:1 D5:1 D5:1 D5:1.5 C5:0.5 B4:1 A4:1 B4:2
      D4:1 G4:1 G4:1.5 F#4:0.5 G4:1 B4:1 B4:1 A4:1 D5:1 A4:1 A4:1.5 F#4:0.5 F#4:1 E4:1 D4:2
      D5:1 D5:1 D5:1 G4:1 C5:1 B4:1 B4:1 A4:1 D5:1 D5:1 D5:1 G4:1 C5:1 B4:1 B4:1 A4:1
      E5:1 E5:1 E5:1 D5:1 C5:1 B4:1 C5:2 A4:1 B4:0.5 C5:0.5 D5:1.5 G4:0.5 G4:1 A4:1 B4:2
      E5:1.5 E5:0.5 E5:1 D5:1 C5:1 B4:1 C5:2 A4:1 B4:0.5 C5:0.5 D5:1.5 G4:0.5 G4:1 A4:1 G4:2`),
    chords: bars(`G:4 G:3 D:1 G:2 D7:2 G:1 D:1 G:2
      G:4 G:3 D:1 G:1 D:3 D:1 A7:1 D:2
      G:4 C:1 G:2 D:1 G:4 C:1 G:2 D:1
      C:3 G:1 Am:1 G:1 C:2 D:1 G:3 C:1 D:1 G:2
      C:3 G:1 Am:1 G:1 C:2 D:1 G:3 C:1 D7:1 G:2`),
  },
  {
    // English traditional. 3/4: the verse's two lines, then the refrain.
    name: 'The First Noel', bpm: 104, up: 12, beats: 3, pickup: 1, key: 'D', from: 'trad',
    tune: seq(`F#4:0.5 E4:0.5
      D4:1.5 E4:0.5 F#4:0.5 G4:0.5 A4:2 B4:0.5 C#5:0.5 D5:1 C#5:1 B4:1 A4:2 B4:0.5 C#5:0.5
      D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 D5:1 A4:1 G4:1 F#4:2 F#4:0.5 E4:0.5
      D4:1.5 E4:0.5 F#4:0.5 G4:0.5 A4:2 B4:0.5 C#5:0.5 D5:1 C#5:1 B4:1 A4:2 B4:0.5 C#5:0.5
      D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 D5:1 A4:1 G4:1 F#4:2 F#4:0.5 E4:0.5
      D4:1.5 E4:0.5 F#4:0.5 G4:0.5 A4:2 D5:0.5 C#5:0.5 B4:2 B4:1 A4:2 B4:0.5 C#5:0.5
      D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 D5:1 A4:1 G4:1 F#4:3`),
    chords: bars(`D:1
      D:3 D:2 G:1 D:1 A:1 G:1 D:2 G:1 D:1 A:1 G:1 D:1 G:1 A:1 Bm:1 D:1 A7:1 D:3
      D:3 D:2 G:1 D:1 A:1 G:1 D:2 G:1 D:1 A:1 G:1 D:1 G:1 A:1 Bm:1 D:1 A7:1 D:3
      D:3 D:3 G:3 D:2 G:1 D:1 A:1 G:1 D:1 G:1 A:1 Bm:1 D:1 A7:1 D:3`),
  },
  {
    // English traditional, in E minor.
    name: 'God Rest Ye Merry, Gentlemen', bpm: 126, up: 12, pickup: 1, voice: 'harp', key: 'Em', from: 'trad',
    tune: seq(`E4:1
      E4:1 B4:1 B4:1 A4:1 G4:1 F#4:1 E4:1 D4:1 E4:1 F#4:1 G4:1 A4:1 B4:3 E4:1
      E4:1 B4:1 B4:1 A4:1 G4:1 F#4:1 E4:1 D4:1 E4:1 F#4:1 G4:1 A4:1 B4:3 B4:1
      C5:1 A4:1 B4:1 C5:1 D5:1 E5:1 B4:1 A4:1 G4:1 E4:1 F#4:1 G4:1 A4:2 G4:1 A4:1
      B4:2 C5:1 B4:1 B4:1 A4:1 G4:1 F#4:1 E4:2 G4:1 F#4:1 E4:2 D4:2
      G4:1 F#4:1 G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 B4:1 A4:1 G4:1 F#4:1 E4:3`),
    chords: bars(`Em:1
      Em:3 D:1 C:1 B7:1 Em:1 D:1 Em:2 C:1 D:1 G:2 B7:1 Em:1
      Em:3 D:1 C:1 B7:1 Em:1 D:1 Em:2 C:1 D:1 G:2 B7:2
      Am:2 G:1 C:1 G:1 C:1 Em:1 D:1 Em:2 D:1 G:1 D:2 G:1 D:1
      G:2 Am:1 G:1 Em:1 D:1 Em:1 B7:1 Em:2 G:1 D:1 Am:2 D:2
      G:1 D:1 G:1 D:1 G:2 C:2 Em:1 D:1 C:1 B7:1 Em:3`),
  },
  {
    // French traditional ("Gloria"): the verse twice, the long Gloria twice.
    name: 'Angels We Have Heard on High', bpm: 116, up: 12, voice: 'bell', key: 'G', from: 'trad',
    tune: seq(`B4:1 B4:1 B4:1 D5:1 D5:1.5 C5:0.5 B4:2 B4:1 A4:1 B4:1 D5:1 B4:1.5 A4:0.5 G4:2
      B4:1 B4:1 B4:1 D5:1 D5:1.5 C5:0.5 B4:2 B4:1 A4:1 B4:1 D5:1 B4:1.5 A4:0.5 G4:2
      D5:2 E5:0.5 D5:0.5 C5:0.5 B4:0.5 C5:2 D5:0.5 C5:0.5 B4:0.5 A4:0.5 B4:2 C5:0.5 B4:0.5 A4:0.5 G4:0.5
      A4:1.5 D4:0.5 D4:2 G4:1 A4:1 B4:1 C5:1 B4:2 A4:2
      D5:2 E5:0.5 D5:0.5 C5:0.5 B4:0.5 C5:2 D5:0.5 C5:0.5 B4:0.5 A4:0.5 B4:2 C5:0.5 B4:0.5 A4:0.5 G4:0.5
      A4:1.5 D4:0.5 D4:2 G4:1 A4:1 B4:1 C5:1 B4:2 A4:2 G4:4`),
    chords: bars(`G:4 D7:2 G:2 G:1 D:1 G:2 G:4
      G:4 D7:2 G:2 G:1 D:1 G:2 G:4
      G:2 C:2 Am:2 D:2 G:2 C:2 D:4 G:1 D:1 G:1 C:1 G:2 D:2
      G:2 C:2 Am:2 D:2 G:2 C:2 D:4 G:1 D:1 G:1 C:1 G:2 D:2 G:4`),
  },
  {
    // "Tempus adest floridum", Piae Cantiones, 1582.
    name: 'Good King Wenceslas', bpm: 100, up: 12, voice: 'bell', key: 'G', from: 'trad',
    tune: seq(`G4:1 G4:1 G4:1 A4:1 G4:1 G4:1 D4:2 E4:1 D4:1 E4:1 F#4:1 G4:2 G4:2
      G4:1 G4:1 G4:1 A4:1 G4:1 G4:1 D4:2 E4:1 D4:1 E4:1 F#4:1 G4:2 G4:2
      D5:1 C5:1 B4:1 A4:1 B4:1 A4:1 G4:2 E4:1 D4:1 E4:1 F#4:1 G4:2 G4:2
      D4:1 D4:1 E4:1 F#4:1 G4:1 G4:1 A4:2 D5:1 C5:1 B4:1 A4:1 G4:2 C5:2 G4:4`),
    chords: bars(`G:3 D:1 G:2 D:2 C:1 G:1 Am:1 D:1 G:4
      G:3 D:1 G:2 D:2 C:1 G:1 Am:1 D:1 G:4
      G:1 Am:1 G:1 D:1 G:1 D:1 G:2 Am:1 G:1 C:1 D:1 G:4
      G:2 C:1 D:1 Em:2 D:2 G:1 Am:1 G:1 D:1 G:2 C:2 G:4`),
  },
  {
    // "Greensleeves", English, 16th century. 3/4 in A minor, on the harp.
    name: 'What Child Is This', bpm: 120, beats: 3, pickup: 1, voice: 'harp', key: 'Am', from: 'trad',
    tune: seq(`A4:1
      C5:2 D5:1 E5:1.5 F5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:2 A4:1 A4:1.5 G#4:0.5 A4:1 B4:2 G#4:1 E4:2 A4:1
      C5:2 D5:1 E5:1.5 F5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:1.5 B4:0.5 A4:1 G#4:1.5 F#4:0.5 G#4:1 A4:3 A4:3
      G5:3 G5:1.5 F#5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:2 A4:1 A4:1.5 G#4:0.5 A4:1 B4:2 G#4:1 E4:3
      G5:3 G5:1.5 F#5:0.5 E5:1 D5:2 B4:1 G4:1.5 A4:0.5 B4:1 C5:1.5 B4:0.5 A4:1 G#4:1.5 F#4:0.5 G#4:1 A4:3 A4:3`),
    chords: bars(`Am:1
      Am:3 C:3 G:3 Em:3 Am:3 Am:3 E:3 E:2 Am:1
      Am:3 C:3 G:3 Em:3 Am:3 E:3 Am:3 Am:3
      C:3 Em:3 G:3 Em:3 Am:3 Am:3 E:3 E:3
      C:3 Em:3 G:3 Em:3 Am:3 E:3 Am:3 Am:3`),
  },
  {
    // "Branle de l'Official", Arbeau, 1588: the verse and the Gloria, twice, on bells.
    name: 'Ding Dong Merrily on High', bpm: 120, up: 12, voice: 'bell', times: 2, key: 'G', from: 'trad',
    tune: seq(`G4:1 G4:1 A4:1 G4:1 F#4:1 E4:1 D4:2 E4:1 G4:1 G4:1 F#4:1 G4:2 G4:2
      G4:1 G4:1 A4:1 G4:1 F#4:1 E4:1 D4:2 E4:1 G4:1 G4:1 F#4:1 G4:2 G4:2
      D5:1.5 C5:0.5 B4:0.5 C5:0.5 D5:0.5 B4:0.5 C5:1.5 B4:0.5 A4:0.5 B4:0.5 C5:0.5 A4:0.5
      B4:1.5 A4:0.5 G4:0.5 A4:0.5 B4:0.5 G4:0.5 A4:1.5 G4:0.5 F#4:0.5 G4:0.5 A4:0.5 F#4:0.5
      G4:2 D4:2 E4:1 G4:1 G4:1 F#4:1 G4:4`),
    chords: bars(`G:2 D:1 G:1 D:1 Em:1 D:2 C:1 G:2 D:1 G:4
      G:2 D:1 G:1 D:1 Em:1 D:2 C:1 G:2 D:1 G:4
      G:4 Am:4 G:4 D:4 G:4 C:1 G:2 D:1 G:4`),
  },
  {
    // "Shchedryk", Ukrainian, in Leontovych's way (1914): the four-note bell figure all through, voices over it.
    name: 'Carol of the Bells', bpm: 168, up: 12, beats: 3, voice: 'bell', key: 'Gm', from: 'trad',
    tune: seq(`Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1
      Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1
      D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1
      D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1 D5:1 C5:0.5 D5:0.5 Bb4:1
      G5:0.5 G5:0.5 G5:0.5 F5:0.5 Eb5:1 D5:0.5 D5:0.5 D5:0.5 C5:0.5 Bb4:1 C5:0.5 C5:0.5 C5:0.5 D5:0.5 C5:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1
      G5:0.5 G5:0.5 G5:0.5 F5:0.5 Eb5:1 D5:0.5 D5:0.5 D5:0.5 C5:0.5 Bb4:1 C5:0.5 C5:0.5 C5:0.5 D5:0.5 C5:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1
      G5:1 F5:0.5 G5:0.5 D5:1 Eb5:1 D5:0.5 Eb5:0.5 C5:1 D5:1 C5:0.5 D5:0.5 Bb4:1 C5:1 Bb4:0.5 C5:0.5 A4:1
      Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 Bb4:1 A4:0.5 Bb4:0.5 G4:1 G4:3`),
    chords: bars(`Gm:6 Gm:6 Gm:6 Gm:6 Gm:6 Gm:6 Gm:6 Gm:6
      Eb:3 Bb:3 Cm:3 Gm:3 Eb:3 Bb:3 Cm:3 Gm:3 Gm:3 Cm:3 Gm:3 D7:3 Gm:12`),
  },
  {
    // "Veni Emmanuel", 15th-century French: slow and free, on the warm voice.
    name: 'O Come, O Come, Emmanuel', bpm: 76, voice: 'warm', key: 'Em', from: 'trad',
    tune: seq(`E4:1 G4:1 B4:1 B4:1 B4:1 A4:1 C5:1 B4:1 A4:1 G4:3
      A4:1 B4:1 G4:1 E4:1 G4:1 A4:1 F#4:1 E4:1 D4:1 E4:3
      E4:1 G4:1 B4:1 B4:1 B4:1 A4:1 C5:1 B4:1 A4:1 G4:3
      A4:1 B4:1 G4:1 E4:1 G4:1 A4:1 F#4:1 E4:1 D4:1 E4:3
      D5:1 D5:2 B4:1 B4:2 B4:1 A4:1 C5:1 B4:1 A4:1 G4:3
      A4:1 B4:1 G4:1 E4:1 G4:1 A4:1 F#4:1 E4:1 D4:1 E4:3`),
    chords: bars(`Em:5 Am:2 Em:1 D:1 G:3 D:1 G:1 C:3 D:1 B:1 Em:1 D:1 Em:3
      Em:5 Am:2 Em:1 D:1 G:3 D:1 G:1 C:3 D:1 B:1 Em:1 D:1 Em:3
      G:3 Em:4 Am:2 Em:1 D:1 G:3 D:1 G:1 C:3 D:1 B:1 Em:1 D:1 Em:3`),
  },
  {
    // "O Tannenbaum", German traditional. 3/4, twice.
    name: 'O Christmas Tree', bpm: 100, up: 12, beats: 3, pickup: 1, times: 2, key: 'G', from: 'trad',
    tune: seq(`D4:1 G4:0.75 G4:0.25 G4:1.5 A4:0.5 B4:0.75 B4:0.25 B4:2 B4:1 A4:1 B4:1 C5:1 F#4:1 A4:1 G4:2 D5:1
      D5:1 B4:1 E5:1 D5:1.5 C5:0.5 C5:1 C5:2 C5:1 C5:1 A4:1 D5:1 C5:1.5 B4:0.5 B4:1 B4:2 D4:1
      G4:0.75 G4:0.25 G4:1.5 A4:0.5 B4:0.75 B4:0.25 B4:2 B4:1 A4:1 B4:1 C5:1 F#4:1 A4:1 G4:2`),
    chords: bars(`G:1 G:3 G:3 G:1 D:1 G:1 Am:1 D7:2 G:3
      G:2 C:1 G:1 D7:2 Am:3 D7:3 D7:1 G:2 G:3
      G:3 G:3 G:1 D:1 G:1 Am:1 D7:2 G:2`),
  },
  {
    // Scottish traditional: for the turn of the year.
    name: 'Auld Lang Syne', bpm: 84, up: 12, pickup: 1, voice: 'harp', key: 'F', from: 'trad',
    tune: seq(`C4:1
      F4:1.5 F4:0.5 F4:1 A4:1 G4:1.5 F4:0.5 G4:1 A4:1 F4:1.5 F4:0.5 A4:1 C5:1 D5:3 D5:1
      C5:1.5 A4:0.5 A4:1 F4:1 G4:1.5 F4:0.5 G4:1 A4:1 F4:1.5 D4:0.5 D4:1 C4:1 F4:3 D5:1
      C5:1.5 A4:0.5 A4:1 F4:1 G4:1.5 F4:0.5 G4:1 D5:1 C5:1.5 A4:0.5 A4:1 C5:1 D5:3 D5:1
      C5:1.5 A4:0.5 A4:1 F4:1 G4:1.5 F4:0.5 G4:1 A4:1 F4:1.5 D4:0.5 D4:1 C4:1 F4:3`),
    chords: bars(`F:1
      F:4 C:3 F:1 F:4 Bb:4
      F:4 C:3 F:1 Dm:2 Bb:1 C7:1 F:3 Bb:1
      F:4 C:3 Bb:1 F:4 Bb:4
      F:4 C:3 F:1 Dm:2 Bb:1 C7:1 F:3`),
  },
  {
    // Brahms, "Wiegenlied", 1868: a music-box lullaby.
    name: "Brahms' Lullaby", bpm: 66, up: 12, beats: 3, pickup: 1, key: 'C', from: 'trad',
    tune: seq(`E4:0.5 E4:0.5
      G4:2 E4:0.5 E4:0.5 G4:2 E4:0.5 G4:0.5 C5:1 B4:1.5 A4:0.5 A4:1 G4:1 D4:0.5 E4:0.5
      F4:1 D4:1 D4:0.5 E4:0.5 F4:2 D4:0.5 F4:0.5 B4:0.5 A4:0.5 G4:1 B4:1 C5:2 C4:0.5 C4:0.5
      C5:2 A4:0.5 F4:0.5 G4:2 E4:0.5 C4:0.5 F4:1 G4:1 A4:1 G4:2 C4:0.5 C4:0.5
      C5:2 A4:0.5 F4:0.5 G4:2 E4:0.5 C4:0.5 F4:1 E4:1 D4:1 C4:3`),
    chords: bars(`C:1
      C:3 C:3 C:1 G7:2 Dm:1 G7:2 G7:3 G7:3 G7:3 C:3
      F:3 C:3 F:3 C:3
      F:3 C:3 G7:3 C:3`),
  },
  {
    // Beethoven, 1824 (the hymn "Joyful, Joyful" uses it too).
    name: 'Ode to Joy', bpm: 112, up: 12, key: 'D', from: 'trad',
    tune: seq(`F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1 D4:1 D4:1 E4:1 F#4:1 F#4:1.5 E4:0.5 E4:2
      F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1 D4:1 D4:1 E4:1 F#4:1 E4:1.5 D4:0.5 D4:2
      E4:1 E4:1 F#4:1 D4:1 E4:1 F#4:0.5 G4:0.5 F#4:1 D4:1 E4:1 F#4:0.5 G4:0.5 F#4:1 E4:1 D4:1 E4:1 A3:2
      F#4:1 F#4:1 G4:1 A4:1 A4:1 G4:1 F#4:1 E4:1 D4:1 D4:1 E4:1 F#4:1 E4:1.5 D4:0.5 D4:2`),
    chords: bars(`D:4 A7:2 D:1 A:1 D:2 A:1 D:1 D:1 A:3
      D:4 A7:2 D:1 A:1 D:2 A:1 D:1 A7:2 D:2
      A:2 D:2 A:1 D:3 A:1 D:2 A:1 D:1 E7:1 A:2
      D:4 A7:2 D:1 A:1 D:2 A:1 D:1 A7:2 D:2`),
  },

  // ------------------------------------------------------------------ original pieces, written for this site
  {
    name: 'Snowfall Lullaby', bpm: 84, up: 12, beats: 3, times: 2, key: 'C', from: 'original',
    tune: seq(`E4:2 G4:1 A4:2 C5:1 C5:1.5 A4:0.5 F4:1 G4:3 E4:2 G4:1 E5:2 C5:1 F4:1 D4:1 G4:1 E4:3
      A4:1 C5:1 F5:1 E5:2 C5:1 D5:1.5 C5:0.5 A4:1 B4:2 G4:1 G4:1 B4:1 E5:1 C5:2 A4:1 F4:1 A4:1 B4:1 C5:3`),
    chords: bars(`C:3 Am:3 F:3 G:3 C:3 Am:3 Dm:2 G7:1 C:3
      F:3 C:3 Dm:3 G:3 Em:3 Am:3 Dm:2 G7:1 C:3`),
  },
  {
    name: 'Sleigh Ride Waltz', bpm: 152, up: 12, beats: 3, bells: true, times: 2, key: 'F', from: 'original',
    tune: seq(`C4:1 F4:1 A4:1 C5:2 A4:1 Bb4:2 G4:1 E4:3 C4:1 E4:1 G4:1 Bb4:2 G4:1 A4:2 F4:1 C5:3
      C5:1 D5:1 C5:1 A4:1 C5:1 Eb5:1 D5:2 Bb4:1 D5:1 C5:1 Bb4:1 A4:2 C5:1 G4:1 Bb4:1 E4:1 A4:1 G4:1 F4:1 F4:3
      D5:2 F5:1 C5:2 A4:1 B4:1 D5:1 F5:1 E5:2 C5:1 D5:2 Bb4:1 C5:2 A4:1 G4:1 Bb4:1 E4:1 F4:3`),
    chords: bars(`F:3 F:3 C7:3 C7:3 C7:3 C7:3 F:3 F:3
      F:3 F7:3 Bb:3 Bb:3 F:3 C7:3 F:3 F:3
      Bb:3 F:3 G7:3 C7:3 Bb:3 F:3 C7:3 F:3`),
  },
  {
    name: 'Frost on the Window', bpm: 80, up: 12, voice: 'bell', key: 'Am', from: 'original',
    tune: seq(`A4:1 C5:1 E5:2 F5:1 E5:0.5 D5:0.5 C5:2 E5:1 D5:1 C5:1 G4:1 G#4:2 B4:2
      A4:1 C5:1 E5:1 A5:1 F5:1.5 E5:0.5 D5:2 B4:1 C5:0.5 D5:0.5 B4:1 G#4:1 A4:4
      A4:1 C5:1 F5:2 G5:1 F5:1 D5:2 E5:1 G5:1 C5:2 E5:1 D5:1 C5:1 A4:1
      D5:1 F5:1 A5:1 F5:1 E5:1.5 D5:0.5 B4:1 G#4:1 A4:2 E4:1 C5:1 A4:4`),
    chords: bars(`Am:4 F:4 C:4 E:4 Am:4 Dm:4 E:4 Am:4
      F:4 G:4 C:4 Am:4 Dm:4 E:4 Am:4 Am:4`),
  },
  {
    name: 'Fireside', bpm: 72, voice: 'warm', key: 'G', from: 'original',
    tune: seq(`B4:2 D5:2 E5:3 B4:1 C5:2 E5:2 D5:4 B4:2 G4:1 B4:1 E5:2 G5:2 C5:2 D5:1 C5:1 B4:4
      E5:2 G5:1 E5:1 D5:2 B4:2 C5:1 E5:1 G5:1 E5:1 D5:2 F#5:2 G5:2 E5:1 B4:1 E5:2 C5:2 A4:1 C5:1 A4:1 F#4:1 G4:4`),
    chords: bars(`G:4 Em:4 C:4 D:4 G:4 Em:4 Am:2 D7:2 G:4
      C:4 G:4 C:4 D:4 Em:4 C:4 Am:2 D:2 G:4`),
  },
  {
    name: 'Skating on the Pond', bpm: 144, up: 12, beats: 3, voice: 'harp', times: 2, key: 'D', from: 'original',
    tune: seq(`F#4:2 A4:1 D5:2 A4:1 G4:2 E4:1 C#5:2 A4:1 E4:1 G4:1 A4:1 C#5:2 E5:1 D5:2 A4:1 F#4:3
      F#4:1 A4:1 D5:1 F#5:2 C5:1 B4:2 D5:1 G5:2 D5:1 F#5:2 A4:1 G4:1 C#5:1 E5:1 F#5:1 E5:1 D5:1 D5:3`),
    chords: bars(`D:3 D:3 A7:3 A7:3 A7:3 A7:3 D:3 D:3
      D:3 D7:3 G:3 G:3 D:3 A7:3 D:3 D:3`),
  },
  {
    name: 'Gingerbread Gallop', bpm: 132, up: 12, bells: true, times: 2, key: 'C', from: 'original',
    tune: seq(`C5:0.5 G4:0.5 E4:0.5 G4:0.5 C5:1 C5:1 E5:0.5 D5:0.5 C5:0.5 D5:0.5 E5:1 G4:1
      F5:0.5 E5:0.5 D5:0.5 C5:0.5 B4:1 G4:1 C5:0.5 D5:0.5 E5:1 C5:2
      G4:0.5 G4:0.5 E5:1 G4:0.5 G4:0.5 E5:1 F5:0.5 E5:0.5 D5:0.5 C5:0.5 A4:2
      G4:0.5 A4:0.5 B4:0.5 C5:0.5 D5:1 F5:1 E5:1 G4:1 C5:2
      A4:0.5 C5:0.5 F5:1 F5:0.5 E5:0.5 D5:0.5 C5:0.5 E5:1 C5:0.5 E5:0.5 G5:2
      F5:1 D5:1 B4:1 G4:1 C5:1 E5:1 G5:2
      A5:0.5 G5:0.5 F5:0.5 E5:0.5 F5:1 C5:1 E5:0.5 D5:0.5 C5:0.5 D5:0.5 E5:1 G4:1
      D5:0.5 E5:0.5 F5:0.5 D5:0.5 B4:1 G4:1 C5:1 G4:1 C5:2`),
    chords: bars(`C:4 C:4 G7:4 C:4 C:4 F:4 G7:4 C:4
      F:4 C:4 G7:4 C:4 F:4 C:4 G7:4 C:4`),
  },
  {
    // 6/8, written in eighths (bpm in eighths).
    name: 'Midnight Snow', bpm: 168, up: 12, beats: 3, voice: 'bell', key: 'Em', from: 'original',
    tune: seq(`E4:2 G4:1 B4:2 G4:1 B4:3 E5:3 E5:2 D5:1 C5:3 B4:3 F#4:3
      G4:2 B4:1 E5:2 B4:1 C5:3 A4:3 D#5:2 C5:1 B4:2 A4:1 E4:6
      E5:2 G5:1 E5:2 C5:1 D5:3 B4:3 C5:2 E5:1 A4:3 D#5:3 B4:3
      G5:2 F#5:1 E5:3 E5:2 D5:1 C5:3 B4:2 A4:1 F#4:2 D#4:1 E4:6`),
    chords: bars(`Em:6 Em:6 C:6 B7:6 Em:6 Am:6 B7:6 Em:6
      C:6 G:6 Am:6 B7:6 Em:6 C:6 B7:6 Em:6`),
  },
  {
    name: 'Lanterns in the Square', bpm: 116, up: 12, key: 'G', from: 'original',
    tune: seq(`B4:1 G4:1 D5:2 E5:1 D5:1 C5:2 A4:1.5 B4:0.5 A4:1 F#4:1 G4:4
      B4:1 G4:1 D5:1 B4:1 E5:1.5 D5:0.5 C5:1 E5:1 C5:1 A4:1 D5:1 C5:1 B4:2 G4:2
      E5:1 G5:1 B4:2 C5:1 E5:1 G5:2 D5:1.5 C5:0.5 B4:1 D5:1 A4:4
      B4:1 E5:1 G5:1 E5:1 G5:1 E5:1 C5:2 C#5:1 E5:1 G5:1 E5:1 D5:2 A4:1 C5:1
      B4:1 G4:1 D5:2 E5:1 D5:1 C5:2 A4:1.5 B4:0.5 A4:1 F#4:1 G4:4
      B4:1 G4:1 D5:1 B4:1 E5:1.5 D5:0.5 C5:1 E5:1 C5:1 A4:1 D5:1 C5:1 B4:2 G4:2`),
    chords: bars(`G:4 C:4 D:4 G:4 G:4 C:4 Am:2 D7:2 G:4
      Em:4 C:4 G:4 D:4 Em:4 C:4 A7:4 D:2 D7:2
      G:4 C:4 D:4 G:4 G:4 C:4 Am:2 D7:2 G:4`),
  },
  {
    name: 'The Toy Shop Window', bpm: 120, up: 12, times: 2, key: 'F', from: 'original',
    tune: seq(`F4:0.75 G4:0.25 A4:1 C5:1 A4:1 Bb4:1.5 D5:0.5 F5:2 E5:1 C5:1 G4:1 Bb4:1 A4:2 F4:2
      F4:0.75 G4:0.25 A4:1 C5:1 F5:1 D5:1.5 C5:0.5 Bb4:1 D5:1 B4:1 D5:1 C5:1 Bb4:1 A4:1 G4:1 F4:2
      D5:1 F5:1 A5:1 F5:1 D5:1 Bb4:1 F4:2 A4:1 C5:1 F5:1.5 E5:0.5 G4:1 Bb4:1 C5:1 E5:1
      F5:1.5 E5:0.5 D5:1 A4:1 Bb4:1 D5:1 F5:2 E5:0.75 D5:0.25 C5:1 Bb4:1 G4:1 A4:1 C5:1 F4:2`),
    chords: bars(`F:4 Bb:4 C7:4 F:4 F:4 Bb:4 G7:2 C7:2 F:4
      Dm:4 Bb:4 F:4 C7:4 Dm:4 Bb:4 C7:4 F:4`),
  },
  {
    name: 'Starlight over the Hill', bpm: 88, beats: 3, voice: 'warm', times: 2, key: 'D', from: 'original',
    tune: seq(`F#4:2 A4:1 B4:2 D5:1 D5:2 B4:1 A4:3 F#4:1 A4:1 D5:1 F#5:2 D5:1 G4:1 B4:1 C#5:1 D5:3
      B4:2 D5:1 A4:2 F#4:1 G4:1 B4:1 E5:1 E5:2 C#5:1 D5:1 B4:1 G4:1 F#4:2 A4:1 B4:1 G4:1 E4:1 D4:3`),
    chords: bars(`D:3 Bm:3 G:3 A:3 D:3 Bm:3 Em:2 A:1 D:3
      G:3 D:3 Em:3 A:3 G:3 D:3 Em:2 A7:1 D:3`),
  },
  {
    name: "Snowman's Polka", bpm: 138, up: 12, bells: true, times: 2, key: 'G', from: 'original',
    tune: seq(`D5:0.5 B4:0.5 G4:0.5 B4:0.5 D5:1 D5:1 C5:0.5 A4:0.5 F#4:0.5 A4:0.5 C5:1 C5:1
      A4:0.5 B4:0.5 C5:0.5 A4:0.5 F#4:1 D4:1 G4:1 B4:1 G4:2
      D5:0.5 B4:0.5 G4:0.5 B4:0.5 D5:1 D5:1 C5:0.5 A4:0.5 F#4:0.5 A4:0.5 C5:1 C5:1
      A4:0.5 C5:0.5 F#5:0.5 D5:0.5 C5:1 A4:1 G4:1 D4:1 G4:2
      E5:0.5 E5:0.5 E5:0.5 D5:0.5 C5:1 G4:1 D5:0.5 D5:0.5 D5:0.5 C5:0.5 B4:1 G4:1
      C5:0.5 C5:0.5 C5:0.5 B4:0.5 A4:1 F#4:1 G4:1 B4:1 D5:2
      E5:0.5 G5:0.5 E5:0.5 C5:0.5 G4:1 C5:1 B4:0.5 D5:0.5 B4:0.5 G4:0.5 D5:2
      C5:0.5 B4:0.5 A4:0.5 F#4:0.5 D4:1 F#4:1 G4:1 B4:1 G4:2`),
    chords: bars(`G:4 D7:4 D7:4 G:4 G:4 D7:4 D7:4 G:4
      C:4 G:4 D7:4 G:4 C:4 G:4 D7:4 G:4`),
  },
  {
    name: 'Candle in the Window', bpm: 76, up: 12, beats: 3, times: 2, key: 'Bb', from: 'original',
    tune: seq(`D4:2 F4:1 G4:2 Bb4:1 Bb4:1.5 G4:0.5 Eb4:1 F4:3 D4:1 F4:1 Bb4:1 D5:2 Bb4:1 C5:1 Eb5:1 A4:1 Bb4:3
      G4:1 Bb4:1 Eb5:1 D5:2 Bb4:1 Eb5:1.5 D5:0.5 C5:1 A4:2 F4:1 G4:1 Bb4:1 D5:1 G4:2 Bb4:1 C5:1 Eb4:1 A4:1 Bb4:3`),
    chords: bars(`Bb:3 Gm:3 Eb:3 F:3 Bb:3 Gm:3 Cm:2 F:1 Bb:3
      Eb:3 Bb:3 Cm:3 F:3 Gm:3 Eb:3 Cm:2 F7:1 Bb:3`),
  },
  {
    name: 'Northern Lights', bpm: 96, up: 12, voice: 'harp', key: 'Dm', from: 'original',
    tune: seq(`D4:0.5 F4:0.5 A4:0.5 D5:0.5 A4:1 F4:1 F4:0.5 Bb4:0.5 D5:0.5 F5:0.5 D5:2 E5:1 C5:1 G4:1 E4:1
      C#5:0.5 E5:0.5 G5:0.5 E5:0.5 C#5:1 A4:1 D5:0.5 F5:0.5 A5:0.5 F5:0.5 D5:2 Bb4:1 D5:1 G5:2
      E5:1 C#5:1 A4:1 G4:1 F5:1 E5:1 D5:2
      A4:0.5 C5:0.5 F5:1 C5:1 A4:1 G4:0.5 C5:0.5 E5:1 G5:2 F5:1 D5:1 Bb4:1 D5:1 E5:1 C#5:1 A4:2
      D5:0.5 E5:0.5 F5:0.5 G5:0.5 A5:2 G5:1 D5:1 Bb4:2 A4:0.5 C#5:0.5 E5:0.5 G5:0.5 E5:1 C#5:1 D5:4`),
    chords: bars(`Dm:4 Bb:4 C:4 A7:4 Dm:4 Gm:4 A7:4 Dm:4
      F:4 C:4 Bb:4 A7:4 Dm:4 Gm:4 A7:4 Dm:4`),
  },
  {
    name: 'The Last Sleigh Home', bpm: 126, up: 12, bells: true, times: 2, key: 'C', from: 'original',
    tune: seq(`G4:1 C5:1 E5:1.5 D5:0.5 C5:2 A4:2 D5:1 F5:1 A5:1.5 G5:0.5 G5:2 F5:1 D5:1
      E5:1 C5:1 G4:1.5 A4:0.5 C5:1 E5:1 A4:2 F5:1 D5:1 B4:1 G4:1 C5:4
      A4:1 C5:1 F5:2 Ab4:1 C5:1 F5:2 G5:1.5 E5:0.5 C5:2 C#5:1 E5:1 G5:2
      F5:1.5 E5:0.5 D5:1 A4:1 B4:1 D5:1 G5:1 F5:1 E5:2 G4:2 C5:4`),
    chords: bars(`C:4 Am:4 Dm:4 G7:4 C:4 Am:4 Dm:2 G7:2 C:4
      F:4 Fm:4 C:4 A7:4 Dm:4 G7:4 C:4 C:4`),
  },
];
