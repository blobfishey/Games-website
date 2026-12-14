'use strict';

// 🎄 THE ADVENT CALENDAR'S GIFTS: edit them here (and restart the server). core/Advent.js hands them out. Door N opens on
// December (13 + N); missed doors stay openable till December 31. This file stays on the server, so nobody can read ahead.
//
//   { kind: 'money', amount }            dollars
//   { kind: 'upgrade', value }           a random upgrade-tree node they don't own, priced about `value` (and whose
//                                        prerequisites they have); nothing suitable left: `value` in money instead
//   { kind: 'skin', gun, or }            a holiday gun skin (public/games/runfromverity/engine/skins.js); if they have
//                                        it already (a year before), `or` dollars instead
//   { kind: 'reserved' }                 shown as the mystery door; can't be opened. To give door 12 its gift later,
//                                        put one of the above in its place; or, for something new: a function of that
//                                        kind in core/Advent.js Advent.GIVE (what it hands out, and the record of it),
//                                        what the player is told about it in Advent's shown(), and how it looks in
//                                        public/js/views/adventCalendar.js (peek, summary and fill)

module.exports = {
  1: { kind: 'skin', gun: 'carbine', or: 500 },
  2: { kind: 'money', amount: 250 },
  3: { kind: 'skin', gun: 'rpg', or: 750 },
  4: { kind: 'upgrade', value: 450 },
  5: { kind: 'skin', gun: 'flamer', or: 750 },
  6: { kind: 'money', amount: 600 },
  7: { kind: 'upgrade', value: 900 },
  8: { kind: 'money', amount: 1000 },
  9: { kind: 'upgrade', value: 1400 },
  10: { kind: 'money', amount: 1500 },
  11: { kind: 'money', amount: 2000 },
  12: { kind: 'reserved' }, // (Christmas Day: something bigger is coming)
};
