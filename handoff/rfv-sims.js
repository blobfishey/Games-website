// Run from Verity: bot-vs-bot balance sims (in-process, a virtual clock; no server, nothing written: the rooms are
// fakes with no wallet). Kept here for the sessions after.
//   node handoff/rfv-sims.js                                  every level, three floors, 60 rounds each
//   N=300 LEVELS=level0 node handoff/rfv-sims.js              Level 0 only, 300 rounds
//   FLOORS=one N=200 LEVELS=level0 node handoff/rfv-sims.js   the classic one-floor round
// env: N (rounds per level), LEVELS (comma list), FLOORS ('three' | 'one'), P (hider bots, default 3), TYPE (the bot
// Verity's type, default 'verity'), MIN (minutes, default 7), EVENT (default none), BR (breakers, default 3: floor 2's
// parts too); and to try other floor knobs without editing the engine files: T1 / T2 / T3 (floor 1's / 2's / 3's share
// of the minutes), H2 / H3 (floor 2's / 3's hide, s), LATE2 / LATE (ms: the ones he ate coming up the stairs, onto
// floor 2 / 3), S1 / S2 / S3 (squeeze), WSQ (the warehouse's own squeeze: levels.js), LR (the levels' own rules to try,
// e.g. 'squeeze=0.6,hear=0.5,think=400': info.rules in their map files), PRY (ms to pry the doors alone),
// GIVE (ms into the hunt they give way), FIT (ms to fit a part), OUTN / RESUP ('1' or '0': BALANCE); GEAR (the bot
// hiders' abilities, engine/gear.js: 'random' (the default: what bots get in real rooms), 'none', or one for all of
// them, e.g. 'shield'), GK (ability numbers to try without editing engine/gear.js: 'stim.ms=5000,decoy.n=1'); UPS (who
// gets every upgrade in the tree, engine/tree.js: 'none' (the default: bots never have any in real rooms), 'hiders',
// 'verity' or 'both'); HIT (where a bullet lands, engine/guns.js HIT, without editing it: 'body=0.5,limb=0.15'), HPX (×
// his health: 1.2 tries 360 for 300), WEAK (the share of his health he's too hurt under: 0, never), HEAL (× how long
// he has to go unhurt for a wound to heal).
// Reports noneSafe (nobody lived or got out: the 70% target's measure), the game's verityWins, how far up they got,
// how floor 2 went (fixed, timed out), the nuke, how the elevator went on floor 1 (powered, or in overtime), and how
// long floors take.
const path = require('path');
const ROOT = path.join(__dirname, '..');
const N = Number(process.env.N || 60);
const LEVELS = (process.env.LEVELS || 'level0,level1,level2,level3,level5').split(',');
const FLOORS = process.env.FLOORS || 'three';
const P = Number(process.env.P || 3);
const TYPE = process.env.TYPE || 'verity';
const MIN = Number(process.env.MIN || 7);
const GEAR = process.env.GEAR || 'random';
const UPS = process.env.UPS || 'none';
const E = process.env;
(async () => {
  const Game = require(path.join(ROOT, 'server/games/runfromverity/index.js'));
  await Game.init();
  const FL = await import(path.join(ROOT, 'public/games/runfromverity/engine/floors.js'));
  const LV = await import(path.join(ROOT, 'public/games/runfromverity/engine/levels.js'));
  const PT = await import(path.join(ROOT, 'public/games/runfromverity/engine/parts.js'));
  const GR = await import(path.join(ROOT, 'public/games/runfromverity/engine/gear.js'));
  for (const kv of (E.GK || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); const [id, key] = k.split('.'); GR.GEAR[id][key] = Number(v); }
  const GU = await import(path.join(ROOT, 'public/games/runfromverity/engine/guns.js'));
  for (const kv of (E.HIT || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); if (GU.HIT && k in GU.HIT) GU.HIT[k] = Number(v); }
  if (E.WEAK) GU.WEAK.below = Number(E.WEAK); // (too hurt under this share of his health: 0 turns it off)
  if (E.HPX || E.HEAL) { const setup = Game.prototype.eventSetup; Game.prototype.eventSetup = function eventSetup(...a) { setup.apply(this, a); this.maxHp = Math.round(this.maxHp * Number(E.HPX || 1)); this.diff.heal = Math.round(this.diff.heal * Number(E.HEAL || 1)); }; }
  const F = FL.FLOORS;
  if (E.T1) F.lift.time = Number(E.T1);
  if (E.T2) F.parts.time = Number(E.T2);
  if (E.T3) F.vault.time = Number(E.T3);
  if (E.H2) F.parts.hide = Number(E.H2);
  if (E.H3) F.vault.hide = Number(E.H3);
  if (E.LATE2) F.parts.late = Number(E.LATE2);
  if (E.LATE) F.vault.late = Number(E.LATE);
  if (E.S1) F.lift.rules.squeeze = Number(E.S1);
  if (E.S2) F.parts.rules.squeeze = Number(E.S2);
  if (E.S3) F.vault.rules.squeeze = Number(E.S3);
  if (E.WSQ) LV.LEVELS.warehouse.rules.squeeze = Number(E.WSQ);
  for (const kv of (E.LR || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); for (const id of LEVELS) LV.LEVELS[id].rules[k] = Number(v); } // (LR='squeeze=0.6,hear=0.5': the levels' own rules, to try)
  if (E.PRY) FL.PRY.ms = Number(E.PRY);
  if (E.GIVE) FL.PRY.give = Number(E.GIVE);
  if (E.FIT) PT.PART.fit = Number(E.FIT);
  if (E.OUTN) FL.BALANCE.outnumbered = E.OUTN === '1';
  if (E.RESUP) FL.BALANCE.resupply = E.RESUP === '1';
  const realNow = Date.now;
  const quiet = console.error; console.error = () => {};
  const pct = (a, n) => `${Math.round((a / Math.max(1, n)) * 100)}%`;
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const med = (a) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  for (const level of LEVELS) {
    const st = { n: 0, none: 0, vw: 0, at: { 1: 0, 2: 0, 3: 0 }, nuked: 0, time: { 1: 0, 2: 0, 3: 0 }, eaten: { 1: 0, 2: 0, 3: 0 }, fixed: 0, f2: 0, ot: 0, powered: 0, ot2: 0,
      t1: [], t2: [], t3: [], total: [], riders2: 0, riders3: 0, turned3: 0, parts: [], downs: 0 };
    for (let k = 0; k < N; k++) {
      let now = 1_800_000_000_000 + k * 10_000_000; Date.now = () => now;
      const players = Array.from({ length: P }, (_, i) => ({ id: `bot${i}`, name: `Bot ${i}`, isBot: true, botDifficulty: 'normal' }));
      const room = { code: 'SIMS', hostId: null, roundsPlayed: k, players, getPlayer: (id) => players.find((p) => p.id === id) || null,
        sendTo() {}, broadcast() {}, systemMessage() {}, endGame: (r) => { room.results = r; }, manager: { wallet: null, autopilot: new Map() } };
      const g = new Game({ room, settings: { seeker: 'bot', botType: TYPE, difficulty: 'medium', minutes: MIN, hideTime: 30, size: 'auto', lights: 'normal', event: E.EVENT || 'none', breakers: Number(E.BR || 3), ammo: 'normal', blocks: 3, jumpscares: 'mild', level, vault: true, floors: FLOORS, botGear: GEAR, botUps: UPS }, players, preview: null });
      g.setTimer = () => {};
      g.onStart();
      const t0 = now; const arrived = {}; const left = {};
      let floor = g.floor.n; let phase = g.phase;
      for (let t = 0; t < 3_000_000 && !g.finished; t += 50) {
        now += 50;
        const ot = g.overtime; const opened = g.exitOpen; const fl = g.floor.n;
        g.tick();
        if (g.phase === 'ride' && phase !== 'ride') { left[fl] = now; if (fl === 1) { if (ot != null) st.ot++; else if (opened) st.powered++; } if (fl === 2 && ot != null) st.ot2++; }
        if (g.phase !== 'ride' && phase === 'ride') { arrived[g.floor.n] = now; if (g.floor.n === 2) st.riders2 += [...g.hiders.values()].filter((h) => h.status === 'alive').length; if (g.floor.n === 3) { st.riders3 += [...g.hiders.values()].filter((h) => h.status === 'alive').length; st.turned3 += [...g.hiders.values()].filter((h) => h.status === 'verity').length; } }
        if (g.floor.n === 2 && g.exitOpen && !st.fixedRun) st.fixedRun = true;
        floor = g.floor.n; phase = g.phase;
      }
      st.downs += g.vs.reduce((a, v) => a + (v.downs || 0), 0);
      if (st.fixedRun) st.fixed++;
      st.fixedRun = false;
      if (g.repair) st.parts.push(g.repair.fitted.length);
      const hs = [...g.hiders.values()];
      const reason = g.endReason;
      st.n++;
      const lived = hs.filter((h) => h.status === 'escaped' || ((reason === 'time' || reason === 'nuke') && (h.status === 'alive' || h.status === 'grabbed'))).length;
      if (!lived) st.none++;
      if (g.verityWon) st.vw++;
      st.at[floor] = (st.at[floor] || 0) + 1;
      if (floor >= 2) st.f2++;
      if (reason === 'nuke') st.nuked++;
      if (reason === 'time') st.time[floor]++;
      if (reason === 'eaten') st.eaten[floor]++;
      if (left[1]) st.t1.push((left[1] - t0) / 1000);
      if (arrived[2]) st.t2.push(((left[2] || now) - arrived[2]) / 1000);
      if (arrived[3]) st.t3.push((now - arrived[3]) / 1000);
      st.total.push((now - t0) / 1000);
    }
    const n = st.n; const up2 = st.f2; const up3 = st.at[3];
    console.log(`${level} (${n} runs, ${FLOORS}, ${P} bots vs ${TYPE}, ${MIN} min, ${E.BR || 3} breakers/parts; time ${F.lift.time}/${F.parts.time}/${F.vault.time}, hide2/3 ${F.parts.hide}/${F.vault.hide}, late ${F.parts.late}/${F.vault.late}, squeeze ${F.lift.rules.squeeze}/${F.parts.rules.squeeze}/${F.vault.rules.squeeze}, warehouse ${LV.LEVELS.warehouse.rules.squeeze}, pry ${FL.PRY.ms}/${FL.PRY.give}, fit ${PT.PART.fit}${E.GK ? `; gear ${E.GK}` : ''}${E.HIT ? `; hit ${E.HIT}` : ''}${E.HPX ? `; health ×${E.HPX}` : ''}${E.WEAK ? `; weak under ${E.WEAK}` : ''}${E.HEAL ? `; heal ×${E.HEAL}` : ''}${UPS !== 'none' ? `; upgrades: ${UPS}` : ''}):`
      + ` noneSafe ${pct(st.none, n)} · verityWins ${pct(st.vw, n)} · knockdowns ${(st.downs / Math.max(1, n)).toFixed(2)} a run`
      + ` · reached floor 2 ${pct(up2, n)} (riders ${(st.riders2 / Math.max(1, up2)).toFixed(1)}), floor 3 ${pct(up3, n)} (riders ${(st.riders3 / Math.max(1, up3)).toFixed(1)}, turned ${(st.turned3 / Math.max(1, up3)).toFixed(1)})`
      + ` · floor 2 fixed ${pct(st.fixed, up2)} of those there (in overtime ${st.ot2}), parts ${avg(st.parts).toFixed(1)}`
      + ` · nuke ${pct(st.nuked, n)} · ended: eaten on 1/2/3 ${st.eaten[1]}/${st.eaten[2]}/${st.eaten[3]}, time on 1/2/3 ${st.time[1]}/${st.time[2]}/${st.time[3]}`
      + ` · floor 1 elevator: powered ${pct(st.powered, n)}, overtime ${pct(st.ot, n)}`
      + ` · floor 1 till the ride ${mmss(med(st.t1))} · floor 2 ${mmss(med(st.t2))} · floor 3 ${mmss(med(st.t3))} (medians) · a run ${mmss(avg(st.total))} avg, ${mmss(Math.max(0, ...st.total))} max`);
  }
  Date.now = realNow; console.error = quiet;
})().catch((e) => { process.stderr.write(`${e.stack}\n`); process.exit(1); });
