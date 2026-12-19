/* league.js - v0.11 (step D): the REAL league file in (read only), what the lab needs out of it, and the league-shaped Result helpers.
   SIM side: no DOM, no storage, no Math.random, no Date.now. It READS the league record and never writes to it (the lab deep-freezes what it loads).
   The league's own code (lg-std.js) is NOT used here; the few rules the lab needs are ported and tested against lg-std in test/league_accept.js:
     lgNext   = STD.nextGames   (which pairs are to be played next: regular week, or an open / not yet opened playoff round)
     lgRank   = STD.rank        (standings order with the seeded draw, only needed to find the playoff seeds before `po` exists)
     lgPower  = the game's teamPower (v2.24): my cost-table credits above the league (the other 7 teams averaged rating by rating). */
const PC_LEAGUE = {
  COST: [0, 0, 0, 0, 0, 3, 7, 12, 17, 23, 30],     /* cumulative credits for a whole rating 0..10 (4 or less = 0, 5 = 3, 6 = 7, 7 = 12, 8 = 17, 9 = 23, 10 = 30); a straight line in between */
  UPSHIFT: 4.5, UPCAP: 6,                          /* v2.24: levels of extra CPU difficulty per 100 credits above the league, at most 6 */
  TIEBREAK: 1006,                                  /* lg-std's reserved "week" number of the standings draw */
  N_TEAMS: 8, PO_TEAMS: 4,
};

/* the engine's seeded generator and seed mix, copied character for character from lg-engine.js (HQ does the same) */
function lgMulberry32(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function lgSeedFor(leagueSeed, season, week, gameIndex) {
  let h = (leagueSeed >>> 0) ^ 0x9E3779B9;
  for (const v of [season, week, gameIndex]) { h ^= (v | 0) + 0x7F4A7C15; h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B); h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35); h ^= h >>> 16; }
  return h >>> 0;
}

/* check a parsed league file and say what is wrong in plain words (throws Error). Returns the league. Does NOT change it. */
function lgCheck(L) {
  const bad = function (m) { throw new Error(m); };
  if (!L || typeof L !== 'object') bad('NOT A LEAGUE FILE');
  if (L.dp !== 'std' || L.fmt !== 'p8') bad('NOT A STANDARD 8-TEAM LEAGUE FILE (dp ' + L.dp + ', fmt ' + L.fmt + ')');
  if (!Array.isArray(L.teams) || L.teams.length !== PC_LEAGUE.N_TEAMS) bad('A STANDARD LEAGUE NEEDS 8 TEAMS');
  if (!Array.isArray(L.sch) || !L.sch.length || !Array.isArray(L.res)) bad('THE FILE HAS NO SCHEDULE OR RESULTS LIST');
  L.teams.forEach(function (t, i) {
    if (!t || !Array.isArray(t.ro) || !t.lk) bad('TEAM ' + i + ' HAS NO ROSTER');
    Object.keys(STARTERS).forEach(function (ps) {
      const s = startersOf(t, ps);
      if (s.length !== STARTERS[ps]) bad('TEAM ' + i + ' (' + t.nm + ') HAS ' + s.length + ' ' + ps + ' STARTERS, NEEDS ' + STARTERS[ps]);
      s.forEach(function (p) { if (!p.rt || !p.id) bad('TEAM ' + i + ' PLAYER WITHOUT RATINGS OR ID'); });
    });
  });
  return L;
}
function lgFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { lgFreeze(o[k]); }); } return o; }
function lgParse(text) { return lgFreeze(lgCheck(JSON.parse(text))); }

/* ---------- strength numbers, from the starters only (the game's formula; strength() in data.js is the same code the hand-made teams use) ---------- */
function lgStrengths(L) { return L.teams.map(function (t) { return strength(t); }); }

/* ---------- v2.24 difficulty shift ---------- */
function lgCost(v) {
  if (!(v > 4)) return 0;
  if (v >= 10) return PC_LEAGUE.COST[10];
  const lo = Math.floor(v), f = v - lo, C = PC_LEAGUE.COST;
  return C[lo] + f * (C[lo + 1] - C[lo]);
}
/* the counted ratings of one team: RB, O-line unit, defense unit, QB arm and acc, WR1-3 speed and catching (TE and K are NOT counted) */
function lgCounted(team) {
  const qb = startersOf(team, 'QB')[0], rb = startersOf(team, 'RB')[0], wr = startersOf(team, 'WR');
  const ol = avg(startersOf(team, 'OL').map(function (p) { return p.rt.blk; }));
  const df = avg([].concat(startersOf(team, 'DL'), startersOf(team, 'LB'), startersOf(team, 'DB')).map(function (p) { return p.rt.def; }));
  return [rb.rt.run, ol, df, qb.rt.arm, qb.rt.acc, wr[0].rt.spd, wr[0].rt.cat, wr[1].rt.spd, wr[1].rt.cat, wr[2].rt.spd, wr[2].rt.cat];
}
function lgSpent(r) { let s = 0; for (let i = 0; i < r.length; i++) s += lgCost(r[i]); return s; }
/* teamPower of team i against the other seven: max(0, mine - league), league = the SAME cost over the average of the others, rating by rating */
function lgPower(L, i) {
  const all = L.teams.map(lgCounted), mine = all[i], n = all.length - 1, oth = mine.map(function (_, k) { let s = 0; all.forEach(function (r, j) { if (j !== i) s += r[k]; }); return s / n; });
  return Math.max(0, lgSpent(mine) - lgSpent(oth));
}
function lgShift(L, i) { return Math.min(PC_LEAGUE.UPCAP, PC_LEAGUE.UPSHIFT * lgPower(L, i) / 100); }

/* ---------- what is to be played next (same logic as lg-std's nextGames; nothing is changed) ---------- */
/* team indexes, best first: win share (a tie counts half), then points difference, then the seeded draw (one number per team, in team order) */
function lgRank(L, tag) {
  const rng = lgMulberry32(lgSeedFor(L.rs, L.ssn, PC_LEAGUE.TIEBREAK, tag || 0)), draw = L.teams.map(function () { return rng(); });
  const key = function (t, i) { return [(t.rc[0] + 0.5 * t.rc[2]) / Math.max(1, t.rc[0] + t.rc[1] + t.rc[2]), t.rc[3] - t.rc[4], draw[i]]; };
  return L.teams.map(function (t, i) { return [i, key(t, i)]; }).sort(function (a, b) { return b[1][0] - a[1][0] || b[1][1] - a[1][1] || b[1][2] - a[1][2]; }).map(function (x) { return x[0]; });
}
/* {kind: 'reg'|'po'|'done', week, round, pairs: [[home, away], ...]}.  week = the row's `wk` as the league stores it (0-based position in `sch` for the
   regular season; sch.length + round for the playoffs: 14 the semifinals, 15 the final). A pair is [home index, away index], home FIRST. */
function lgNext(L) {
  const nG = L.sch.length;
  if (L.po && L.po.ch != null) return { kind: 'done', week: null, round: null, pairs: [] };
  if (!L.po && L.wk < nG) return { kind: 'reg', week: L.wk, round: null, pairs: L.sch[L.wk].map(function (p) { return [p[0], p[1]]; }) };
  const seeds = L.po ? L.po.seeds : lgRank(L, 0).slice(0, PC_LEAGUE.PO_TEAMS);
  const r0 = L.res.filter(function (r) { return r.wk === nG; });
  if (r0.length < 2) return { kind: 'po', week: nG, round: 0, seeds: seeds, pairs: [[seeds[0], seeds[3]], [seeds[1], seeds[2]]] };
  const w = r0.map(function (r) { return r.sc[0] > r.sc[1] ? r.h : r.a; }).sort(function (x, y) { return seeds.indexOf(x) - seeds.indexOf(y); });
  return { kind: 'po', week: nG + 1, round: 1, seeds: seeds, pairs: [[w[0], w[1]]] };
}

/* one short line about a league state for the pick screen */
function lgStateText(L) {
  const n = lgNext(L);
  if (n.kind === 'reg') return 'SEASON ' + L.ssn + '   WEEK ' + (n.week + 1) + ' OF ' + L.sch.length + ' NEXT (' + L.wk + ' PLAYED)';
  if (n.kind === 'po') return 'SEASON ' + L.ssn + '   PLAYOFFS: ' + (n.round === 0 ? 'SEMIFINALS' : 'THE FINAL') + ' NEXT';
  return 'SEASON ' + L.ssn + '   PLAYOFFS OVER (NO GAME TO PLAY)';
}

/* the game setup for one league game (a pair from lgNext) or an exhibition between two teams of the file.
   my = the index I play, opp = the other; meHome says which side I am. Returns the options createGame needs besides seed / qLen / diff. */
function lgSetup(L, o) {
  const N = o.kind === 'lg' ? lgNext(L) : null;
  let h, a;
  if (o.kind === 'lg') { const pr = N.pairs[o.pair]; if (!pr) throw new Error('NO SUCH GAME'); h = pr[0]; a = pr[1]; } else { h = o.meHome ? o.me : o.opp; a = o.meHome ? o.opp : o.me; }
  const meHome = o.kind === 'lg' ? o.side === 'h' : !!o.meHome, mi = meHome ? h : a, oi = meHome ? a : h;
  return {
    me: L.teams[mi], cpu: L.teams[oi], meHome: meHome,
    shift: o.shiftOn ? lgShift(L, mi) : 0,
    ctx: { kind: o.kind, lid: L.id, ssn: L.ssn, rs: L.rs, wk: o.kind === 'lg' ? N.week : null, rd: o.kind === 'lg' ? N.round : null, playoff: o.kind === 'lg' && N.kind === 'po',
      h: h, a: a, hid: L.teams[h].id, aid: L.teams[a].id, ix: { me: mi, cpu: oi } },
  };
}
