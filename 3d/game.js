/* game.js - the GAME RULES of the PC lab (v0.8; v0.9 adds run plays: outcomes RUSH and FUMBLE from the sim, rushing stats, lost fumble = turnover;
   v0.10 adds the coin toss, sudden-death overtime, the two-point try (phases 'xp' and 'two') and the CPU drive's play-by-play data). SIM SIDE: no DOM, no input, no drawing, no Math.random, no Date.now.
   Actions in (act), state and events out (state, takeMsgs, result). Fixed rules, one seeded stream: same seed + same actions = same game and same Result.
   The owner's offense is played live: the lab builds each play with newSim() (the v0.7 pass sim, untouched, started at the right yard line) and hands the finished
   play back with endPlay(sim). The CPU's offense is never played: its drives are rolled (simOppRoll, the phone's roll) and written as plays (od.js, ported to the injected rng).
   LOS is in yards from MY OWN goal line (goal line = 100). The lab's x = LOS + 10 (end zones are 10 yd). */
const PC_GAME = {
  QTR: [60, 90, 150],            /* legal quarter lengths (s) */
  FIRST: 10, START: 25,          /* first down distance; kickoff touchback / game start spot */
  XP_DIST: 33, XP_OPP: 0.93,     /* the phone: an extra point is a 33 yd kick; the CPU kicks it at 93% */
  FG_MAX: 68, LATE_S: 30,        /* the phone: FG allowed when 117 - LOS <= 68; in the last 30 s of a half or the game, on any down */
  RUNOFF: 3,                     /* the phone: 3 s after an in-bounds play that is not an incompletion (skipped when the clock is held on a quarter line) */
  KICK_S: 4,                     /* mine: a punt or field goal costs 4 s of game clock (the phone's average play is about 4.3 s); the docs give no number */
  PUNT_BASE: 34, PUNT_PER: 1.7, PUNT_NOISE: 3,   /* phone: punt distance 34 + 1.7 * kicker range rating; the +-3 yd spread is mine */
  KICK_RANGE_BASE: 40, KICK_RANGE_PER: 3.5,      /* phone: kick range = power * (40 + 3.5 * kicker range rating) */
  KICK_SIG_BASE: 0.59, KICK_SIG_PER: 0.13, KICK_POST: 3.5, KICK_POWER_K: 0.4, XP_SPREAD: 0.5,   /* phone: sigma = (0.59 + 0.13 * (10 - acc)) * (dist / 30) * (1 + 0.4 * power); posts +-3.5; extra points halve the spread */
  OPP_TD: 0.32, OPP_PER_RATING: 0.052, OPP_PER_K: 0.03, OPP_HOME: 0.025, OPP_PER_YD: 0.010,    /* phone simOpp */
  OPP_FG: 0.15, OPP_FG_K: 0.006, OPP_TO: 0.095, OPP_TO_K: -0.008,                          /* the .15 / .095 bases are the doc's "AUTO" numbers at level 5 */
  OPP_FG_MAKE: 0.84,             /* mine: share of CPU field goal tries that are good (the doc's drive mix: fg .135, missed .025) */
  OPP_CLAMP: { td: [0.08, 0.75], fg: [0.07, 0.30], to: [0.03, 0.20] },
  LATE_Q: 1.2,                   /* the phone: "late" = game clock <= 1.2 quarters (CPU passes more when trailing, runs when leading, drives take longer when leading) */
  OD_KT: 0.070,                  /* od.js: game seconds per clock unit as a share of the quarter */
  TWO_LOS: 98, TWO_CATCH: 0.08, TWO_DEF: 0.9,      /* the phone's two-point try: from the 2 (yard line 98), +0.08 catch chance, defenders x0.9 speed */
  CROWD_HOME: 1.05, CROWD_AWAY: 0.93,             /* the phone's crowd factor on the sack clock: I am the home team 1.05, the away team .93 (v0.11: both ways) */
  OT_S: 1,                                        /* overtime: one period of this many quarter lengths (sudden death; nobody scores = a tie: the docs do not say) */
  TOSS_SALT: 0x7F4A7C15,                          /* the coin toss comes from the game seed through its own stream */
  PBP_MS: 850, DRIVE_END_MS: 2200, SKIP_HOLD_S: 0.45,   /* the drive screen: ms per CPU play, how long the end of the drive stays up, seconds a pad button is held to skip */
                                     /* the lab shows one CPU play every this many ms (the clock ticks by the play's seconds meanwhile) */
  BANNER_MS: 2700,               /* the CPU drive banner (the lab shows it this long) */
};


/* ---------- v0.13 CALL YOUR DEFENSE: the phone's v1.83 table (dc.js), final tuned numbers; the lab's CPU drive is the phone's roll, so the call tilts pTD / pFG / pTO exactly as there ---------- */
const PC_DC = {
  SCHEMES: [      /* id, name, group, family, tags (the tags are mine, read off the factor table: what the call is good and bad against) */
    { id: 'c3', name: 'COVER 3', grp: 'ZONE', fam: 'Z', best: 'PASS', weak: 'RUN' }, { id: 'c2', name: 'COVER 2', grp: 'ZONE', fam: 'Z', best: 'PASS', weak: 'RUN' },
    { id: 't2', name: 'TAMPA 2', grp: 'ZONE', fam: 'Z', best: 'PASS', weak: 'RUN' }, { id: 'c4', name: 'COVER 4', grp: 'ZONE', fam: 'Z', best: 'PASS', weak: 'RUN (LIGHT BOX)' },
    { id: 'c6', name: 'COVER 6', grp: 'ZONE', fam: 'Z', best: 'PASS', weak: 'RUN' },
    { id: 'c1', name: 'COVER 1 MAN', grp: 'MAN', fam: 'M', best: 'PASS', weak: 'RUN' }, { id: 'c2m', name: 'COVER 2 MAN', grp: 'MAN', fam: 'M', best: 'PASS', weak: 'RUN' },
    { id: 'c0', name: '0 BLITZ', grp: 'PRESSURE', fam: 'P', best: 'RUN', weak: 'PASS' }, { id: 'b1', name: 'COVER 1 BLITZ', grp: 'PRESSURE', fam: 'P', best: 'RUN', weak: 'PASS' },
    { id: 'fz', name: 'FIRE ZONE', grp: 'PRESSURE', fam: 'P', best: 'RUN', weak: 'PASS' }, { id: 'six', name: '6-MAN PRESSURE', grp: 'PRESSURE', fam: 'P', best: 'RUN', weak: 'PASS' },
    { id: 'sb', name: 'SAFETY BLITZ', grp: 'PRESSURE', fam: 'P', best: 'RUN', weak: 'PASS' },
    { id: 'bear', name: '46 BEAR', grp: 'SPECIAL', fam: 'B', best: 'RUN', weak: 'PASS' }, { id: 'pv', name: 'PREVENT', grp: 'SPECIAL', fam: 'V', best: 'A LATE LEAD', weak: 'ANYTHING ELSE' },
  ],
  F: { Z: { PASS: [.95, 1, 1], RUN: [1.12, 1, 1] }, M: { PASS: [.90, 1, 1.15], RUN: [1.10, 1, .95] }, P: { PASS: [1.10, .90, 1.45], RUN: [.88, 1, 1.15] }, B: { PASS: [1.07, 1, 1], RUN: [.85, 1, 1.20] } },
  C4RUN: [1.18, 1, 1], PV_LATE: [.60, 1.40, .90], PV_EARLY: [1.30, 1.10, .80],
  TEND: { 0: .70, 1: .50, 2: .30 },       /* a tendency bucket -> the chance a drive is a PASS drive (pass-heavy, balanced, run-heavy) */
  TRAIL_LATE: .85, LEAD_LATE: .75,        /* the CPU trails late: 85% PASS; leads late: 75% RUN */
  SALT: 0x3C6EF372, STYLE_SALT: 0xD3F5E1A7,
};
const PC_DC_BY_ID = {}; PC_DC.SCHEMES.forEach(function (x) { PC_DC_BY_ID[x.id] = x; });
/* [pTD, pFG, pTO] factors of a call against a drive style; lateLead = late in the game and I am ahead (PREVENT) */
function dcFactors(id, style, lateLead) {
  const sc = PC_DC_BY_ID[id]; if (!sc) return null;
  if (sc.fam === 'V') return (lateLead ? PC_DC.PV_LATE : PC_DC.PV_EARLY).slice();
  if (id === 'c4' && style === 'RUN') return PC_DC.C4RUN.slice();
  return PC_DC.F[sc.fam][style].slice();
}
/* ---------- v0.96 (SIM, BODY.DC) THE CPU DEFENSIVE COORDINATOR ----------
   The old smart call (pickLive's liveScore) peeked at how deep the called play goes. The coordinator doesn't see the play. It knows the down, the distance,
   the field, the clock and the score, and it keeps a book on this opponent this game: in each down-and-distance bucket how often he ran, and for each kind
   of play (a run, a short, middle or deep pass, and each run play by name) what it has gained. It scores every call by what it is built to stop
   (rushers and few deep safeties stop runs, deep safeties stop deep passes, zone defenders stop short passes), weighs that by what this opponent is likely
   to do and by what is beating it, then draws one with noise (TEMP), so a player who reads its tendencies can still beat it. */
function dcBucket(c) { return c.togo <= 3 ? 'S' : c.down === 1 ? 'F' : c.togo <= 7 ? 'M' : 'L'; }      /* short yardage, 1st down, medium, long */
function dcFeat(d) { let R = 0, M = 0, Z = 0; (d.nw ? d.p : d.lb.concat(d.db)).forEach(function (s) { if (!s.as) R++; else if (s.as.m !== undefined || s.as.mn !== undefined || s.as.bj !== undefined || s.as.gd !== undefined) M++; else Z++; }); if (!d.nw) R += 4; return { R: R, M: M, Z: Z, hi: d.hi || 0 }; }
function dcNew() { return { n: 0, b: { S: [0, 0], F: [0, 0], M: [0, 0], L: [0, 0] }, k: {}, last: [] }; }      /* b: [runs, plays] per bucket; k: kind -> [plays, yards] */
function dcLog(m, c, kind, rid, yds) {
  const b = m.b[dcBucket(c)]; b[1]++; if (kind === 'run') b[0]++; m.n++;
  [kind, rid ? 'run:' + rid : null].forEach(function (k) { if (!k) return; const e = m.k[k] = m.k[k] || [0, 0]; e[0]++; e[1] += yds; });
}
/* v1.21 (SIM, DC.HOT_PASS): the coordinator's memory of PASS CONCEPTS. Every pass play he notes the concept, the defense he had on and what it
   gained. When one concept keeps hurting him (HOT_PASS.N+ calls, HOT_PASS.YDS+ a play) and it is a big share of what he has seen lately, he
   calls, HOT_PASS.P of the time, the defense with the lowest expected yards against it: each scheme starts at that concept's own average
   (untried schemes get a look) and moves toward what it actually gave up. Football, not a counter chart: he finds what works against you. */
function dcPassLog(m, concept, scheme, yds) {
  if (!concept) return; const P = m.p = m.p || { c: {}, v: {}, last: [] };
  const a = P.c[concept] = P.c[concept] || [0, 0]; a[0]++; a[1] += yds;
  if (scheme) { const k = concept + '|' + scheme, b = P.v[k] = P.v[k] || [0, 0]; b[0]++; b[1] += yds; }
  P.last.push(concept); if (P.last.length > 8) P.last.shift();
}
function dcPassHot(m, H) {
  const P = m.p; if (!P) return null; let best = null, bv = -1e9;
  Object.keys(P.c).forEach(function (c) { const a = P.c[c], avg = a[1] / a[0], share = P.last.filter(function (x) { return x === c; }).length / Math.max(1, P.last.length);
    if (a[0] >= H.N && avg >= H.YDS && share >= H.SHARE && avg * share > bv) { bv = avg * share; best = c; } });
  return best;
}
function dcPassCounter(m, H, pool, r) {
  const hot = dcPassHot(m, H); if (!hot || r >= H.P) return null; const P = m.p, a = P.c[hot], prior = a[1] / a[0];
  let best = null, bs = 1e9; pool.forEach(function (s, i) { const v = P.v[hot + '|' + s.id] || [0, 0], est = (v[1] + prior * H.N0) / (v[0] + H.N0) + i * 1e-6; if (est < bs) { bs = est; best = s.id; } });
  return best ? { id: best, hot: hot } : null;
}
function dcAvg(m, k, prior, n0) { const e = m.k[k] || [0, 0]; return (e[1] + prior * n0) / (e[0] + n0); }
function dcPick(gameSeed, playNo, m, c, set, D) {
  const g = mulberry32((gameSeed ^ Math.imul(playNo + 1, 0x7FEB352D) ^ 0x2C9277B5) >>> 0);
  const bk = dcBucket(c), b = m.b[bk], pr = D.RUN_PRIOR[bk], pRun = (b[0] + pr * D.N0) / (b[1] + D.N0);      /* how often he runs here, starting from a normal team's mix */
  const run = dcAvg(m, 'run', D.YDS.run, D.N0), sh = dcAvg(m, 'short', D.YDS.short, D.N0), md = dcAvg(m, 'mid', D.YDS.mid, D.N0), dp = dcAvg(m, 'deep', D.YDS.deep, D.N0);
  let hot = 0, hotK = null; Object.keys(m.k).forEach(function (k) { if (k.indexOf('run:') !== 0 || m.k[k][0] < D.HOT_N) return; const a = m.k[k][1] / m.k[k][0]; if (a > hot) { hot = a; hotK = k; } });      /* one run play he keeps gaining on */
  const tRun = pRun * (run / D.YDS.run) * (hot > D.HOT_YDS ? D.HOT_K : 1), tPass = 1 - pRun, tShort = tPass * (sh / D.YDS.short), tDeep = tPass * ((md + dp) / (D.YDS.mid + D.YDS.deep));
  const goal = c.los >= 95, lateLead = c.late && c.lead;
  const pool = (set === 'ADVANCED' ? LIVE_ADV : LIVE_SCHEMES).filter(function (s) { return !s.sy || (c.down >= 3 && c.togo <= 2) || goal; });
  let best = null, bs = -1e9;
  const EV = D.EV && D.EV.ON && D.EV.MAT ? D.EV : null;
  const geAt = function (row, t) { if (t <= 0) return 1; const G = EV.GE; if (t <= G[0]) return row[1]; for (let i = 1; i < G.length; i++) if (t <= G[i]) { const u = (t - G[i - 1]) / (G[i] - G[i - 1]); return row[i] + u * (row[i + 1] - row[i]); } return row[G.length] * Math.max(0, 1 - (t - G[G.length - 1]) / 30); };
  let qn = 0; const qk = {}; if (EV) { ['short', 'mid', 'deep'].forEach(function (k) { qk[k] = (m.k[k] || [0, 0])[0]; qn += qk[k]; }); ['short', 'mid', 'deep'].forEach(function (k) { qk[k] = (qk[k] + EV.MIX[k] * D.N0) / (qn + D.N0); }); }
  const rk = EV ? { run: (run / D.YDS.run) * (hot > D.HOT_YDS ? D.HOT_K : 1), short: sh / D.YDS.short, mid: md / D.YDS.mid, deep: dp / D.YDS.deep } : null;      /* how much better than a normal offense this one does at each, from his book */
  const SB = EV && EV.STYLE_BIAS ? (EV.STYLE_BIAS[c.style || EV.STYLE] || {}) : {};      /* v1.31: the coordinator's style (lab setting CPU DEFENSE STYLE): a lean, in yards, toward press, off, the blitz or two deep */
  let bestTech = null;
  pool.forEach(function (s) { ['', ...((EV && EV.TECH && EV.TECH[s.id]) || [])].forEach(function (tq) {
    const f = dcFeat(s), fam = LIVE_FAM[s.id] || s.fam, key = tq ? s.id + '|' + tq : s.id;
    let sc;
    if (EV && EV.MAT[key]) {      /* v1.30 (DC.EV): minus what this defense is expected to give up here (v1.31: each technique, press or off, is its own row) */
      const M = EV.MAT[key]; let v = 0;
      [['run', pRun], ['short', (1 - pRun) * qk.short], ['mid', (1 - pRun) * qk.mid], ['deep', (1 - pRun) * qk.deep]].forEach(function (w) { const row = M[w[0]]; v += w[1] * (row[0] * rk[w[0]] + EV.FD * geAt(row, c.togo)); });
      sc = -v + Math.log(s.w || 1) * 0.5 - (EV.REPEAT && m.cs ? EV.REPEAT * (m.cs[key] || 0) / (m.csN + EV.REPEAT_N0) : 0) + (SB[tq || 'base'] || 0) + (fam === 'P' ? (SB.blitz || 0) : 0) + (f.hi >= 2 ? (SB.twoDeep || 0) : 0);
    } else sc = D.W_RUN * tRun * (f.R - 4 - 0.6 * f.hi) + D.W_DEEP * tDeep * (f.hi - 1) + D.W_SHORT * tShort * (f.Z + 0.6 * f.M - 6) + Math.log(s.w || 1);
    if (fam === 'V') sc += lateLead && c.togo >= 8 ? D.PREVENT : -D.PREVENT;      /* prevent: a late lead, and not on a short down */
    if (goal) sc += D.GOAL_K * (f.R - 4 - f.hi);
    sc += (EV ? EV.TEMP_Y : D.TEMP) * -Math.log(-Math.log(Math.max(1e-9, g())));      /* noise (a Gumbel draw: the higher TEMP, the less predictable) */
    if (sc > bs) { bs = sc; best = s; bestTech = tq || null; }
  }); });
  if (EV && EV.REPEAT) { m.cs = m.cs || {}; m.csN = m.csN || 0; Object.keys(m.cs).forEach(function (k) { m.cs[k] *= EV.REPEAT_DECAY; }); m.csN = m.csN * EV.REPEAT_DECAY + 1; const bk = best.id + (bestTech ? '|' + bestTech : ''); m.cs[bk] = (m.cs[bk] || 0) + 1; }      /* v1.31: what he has been calling lately (each call fades by REPEAT_DECAY a snap) */
  const nk = function (k) { return (m.k[k] || [0, 0]); }, dpN = nk('deep')[0] + nk('mid')[0];
  let note = 'A MIXED LOOK';
  if (hotK && hot > D.HOT_YDS) note = "THEY'VE SEEN " + m.k[hotK][0] + ' ' + ((RUNPLAYS_ALL[hotK.slice(4)] || {}).name || hotK.slice(4).toUpperCase()) + ' (' + hot.toFixed(1) + ' A TRY)';
  else if (dpN >= 3 && (md + dp) / 2 > 10) note = 'YOUR DOWNFIELD PASSES ARE HURTING THEM';
  else if (pRun >= 0.55) note = 'EXPECTING A RUN (' + Math.round(pRun * 100) + '%)';
  else if (pRun <= 0.3) note = 'EXPECTING A PASS (' + Math.round((1 - pRun) * 100) + '%)';
  else if (sh > D.YDS.short + 1.5 && nk('short')[0] >= 3) note = 'YOUR SHORT PASSES ARE WORKING';
  let spy = null;      /* v1.04 (SIM, DC.SPY_P): a QB spy: always once the QB's own runs have hurt them (DC.SPY_HOT: 2+ runs at that many yards a try), else now and then (SPY_P) if the QB is a runner (the sim checks his type: 'MOBILE') */
  if (D.SPY_P !== undefined) { const q = m.k.qbrun; if (q && q[0] >= 2 && q[1] / q[0] >= D.SPY_HOT) { spy = 'ALWAYS'; note = 'YOUR QB RUNS ARE HURTING THEM: A SPY'; } else if (g() < D.SPY_P) spy = 'MOBILE'; }
  return { id: best.id, pRun: pRun, hot: hotK, note: note, name: best.name, spy: spy, tech: bestTech };      /* v1.01: note = what the coordinator was thinking, for the play note */
}
/* the CPU team's hidden tendency bucket (0 pass-heavy, 1 balanced, 2 run-heavy): a salted hash of its id or name, so it is stable across games and nothing is stored */
function dcTendency(key) { let h = PC_DC.SALT >>> 0; const t = String(key); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0; h = (h ^ (h >>> 15)) >>> 0; h = Math.imul(h, 0x2C1B3C6D) >>> 0; h = (h ^ (h >>> 12)) >>> 0; h = Math.imul(h, 0x85EBCA6B) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return Math.floor(h / 4294967296 * 3); }

/* ---------- kicks (auto-resolved with the phone's formulas) ---------- */
function pcErf(x) { const s = x < 0 ? -1 : 1; x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; }
/* chance a kick of `dist` yd is good with PERFECT aim and no wind (what the phone's bot did) and the least power that reaches. k = the kicker's rt {acc, rng}. 0 beyond his range. */
function kickProb(k, dist, xp) {
  const G = PC_GAME, maxR = G.KICK_RANGE_BASE + G.KICK_RANGE_PER * k.rng;
  if (dist > maxR) return 0;
  const power = dist / maxR;
  let sigma = (G.KICK_SIG_BASE + G.KICK_SIG_PER * (10 - k.acc)) * (dist / 30) * (1 + G.KICK_POWER_K * power);
  if (xp) sigma *= G.XP_SPREAD;
  return pcErf(G.KICK_POST / (sigma * Math.SQRT2));
}

/* ---------- od.js: the opponent drive engine, ported to an injected rng (the code of the drive-engine doc; Math.random replaced; out.sub is explicit) ---------- */
function makeOd(rng) {
  const OD_KT = PC_GAME.OD_KT;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + rng() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1));
  function odSample(type, ys, hot) {          /* one play: {y, res} res = run | comp | inc | sack */
    if (type === 'run') { const r = rng(); let y = r < .12 ? ri(-2, 0) : r < .80 ? ri(1, 5) : r < .95 ? ri(6, 11) : ri(12, 28); if (y > 0) y = Math.round(y * ys); return { y: y, res: 'run' }; }
    const r = rng(); if (r < (hot ? .04 : .06)) return { y: -ri(3, 9), res: 'sack' }; if (r < (hot ? .30 : .42)) return { y: 0, res: 'inc' };
    const q = rng(); let y = q < .45 ? ri(2, 8) : q < .85 ? ri(9, 17) : ri(18, 40); return { y: Math.max(1, Math.round(y * ys)), res: 'comp' };
  }
  function odPassP(down, tg, c) { let p = .55 + (c.style === 'PASS' ? .15 : c.style === 'RUN' ? -.15 : 0); if (c.late && c.trail) p += .2; if (c.late && c.lead) p -= .2; if (down >= 3 && tg >= 7) p += .25; if (tg <= 2) p -= .3; return clamp(p, .12, .92); }
  const odSpot = x => x <= 50 ? 'OWN ' + Math.round(x) : 'YOUR ' + Math.round(100 - x);
  function odTry(o) {
    const kind = o.kind, sub = o.sub, c = o.c, start = o.start, E = kind === 'td' ? 100 : o.E, ys = clamp(1 + c.edge * .035 + .02 * c.k, .75, 1.35), pl = [];
    let spot = start, down = 1, tg = Math.min(10, 100 - spot), n = 0, short = false; const hot = kind === 'td' || sub === 'fg' || sub === 'fgm';
    const push = (ty, res, y, extra) => { const p = Object.assign({ dn: down, tg: tg, sp: spot, ty: ty, res: res, y: y, u: 0 }, extra || {}); pl.push(p); return p; };
    while ((kind === 'td' ? spot < 100 : spot < E) && n++ < 26) {
      const rem = (kind === 'td' ? 100 : E) - spot, type = rng() < odPassP(down, tg, c) ? 'pass' : 'run';
      if (down === 4 && kind !== 'td' && rem < tg) { short = true; break; }                /* the drive stops short of the rolled spot: they kick from here */
      let p = odSample(type, hot ? ys * 1.3 : ys, hot);
      if (down >= 3 && rem >= tg && p.y < tg) p = { y: tg + ri(0, 6), res: type === 'pass' ? 'comp' : 'run' };   /* a drive that goes on converts its 3rd and 4th downs */
      if (spot + p.y < 1) p.y = 1 - spot;
      if (kind === 'td') { if (spot + p.y >= 100) p.y = 100 - spot; } else if (p.y > rem) p.y = rem;
      if (down === 4 && p.y < tg) { short = true; break; }
      const fd = p.y >= tg, td = kind === 'td' && spot + p.y >= 100;
      push(type, p.res, p.y, { fd: fd && !td, td: td, u: p.res === 'inc' ? .2 : p.res === 'sack' ? .8 : p.res === 'comp' ? .8 : .9 });
      spot += p.y; if (fd) { down = 1; tg = Math.min(10, 100 - spot); } else { down++; tg -= p.y; }
      if (td) return { pl: pl, spot: 100, kind: kind, sub: sub };
    }
    if (kind === 'td') return null;
    /* the stall: they run out of downs at (about) the rolled spot, or the turnover happens */
    let stalls = down >= 4 ? 0 : (kind === 'to' ? (rng() < .7 ? 0 : ri(1, Math.max(1, 3 - down))) : 4 - down);
    if (kind === 'to' && down >= 4) stalls = 0;
    for (let i = 0; i < stalls && down < 4; i++) {
      const last = down === 3 && kind !== 'to', inc = rng() < .5, ty = inc || rng() < .5 ? 'pass' : 'run';
      let y = last ? clamp(E - spot, Math.max(-6, 1 - spot), tg - 1) : (ty === 'pass' && inc ? 0 : ri(-2, Math.max(-2, Math.min(tg - 1, 3))));
      if (y >= tg) y = tg - 1; if (spot + y < 1) y = 1 - spot;
      const res = ty === 'run' ? 'run' : inc && !last ? 'inc' : y === 0 && ty === 'pass' ? 'inc' : y < 0 && ty === 'pass' ? 'sack' : 'comp';
      push(ty, res, y, { fd: false, u: res === 'inc' ? .2 : .85 }); spot += y; down++; tg -= y;
    }
    if (pl.length > 24) return null;
    const sc = pl.length;
    if (kind === 'to') {
      const dn4 = down >= 4, r = rng();
      if (dn4) push(rng() < .5 ? 'pass' : 'run', 'down', 0, { u: .6 });
      else if (r < .6) push('pass', 'int', 0, { u: .4 }); else push(rng() < .5 ? 'run' : 'pass', 'fum', 0, { u: .5 });
      return { pl: pl, spot: spot, kind: kind, sub: sub, scr: sc };
    }
    if (sub === 'punt') { push('punt', 'punt', 0, { u: .3 }); return { pl: pl, spot: spot, kind: kind, sub: sub, scr: sc }; }
    push('fg', 'fg', 0, { u: .3, dist: Math.max(18, Math.round(117 - spot)) }); return { pl: pl, spot: spot, kind: kind, sub: sub, scr: sc };
  }
  function odText(p, m) {
    const h = p.dn + '&' + (p.sp >= 90 ? 'GOAL' : p.tg) + ' ' + odSpot(p.sp) + ': ';
    if (p.ty === 'punt') return h + 'PUNT' + (m.land >= 100 ? ' - TOUCHBACK' : ' ' + m.pyd + ' YDS');
    if (p.ty === 'fg') return h + 'FIELD GOAL ' + p.dist + ' YDS - ' + (m.fgok ? 'GOOD' : 'NO GOOD');
    if (p.res === 'int') return h + 'PASS INTERCEPTED'; if (p.res === 'fum') return h + 'FUMBLE - LOST'; if (p.res === 'down') return h + 'STOPPED ON 4TH DOWN';
    if (p.td) return h + (p.ty === 'run' ? 'RUN' : 'PASS') + ' ' + p.y + ' YDS - TOUCHDOWN';
    if (p.res === 'inc') return h + 'PASS INCOMPLETE'; if (p.res === 'sack') return h + 'SACK ' + p.y;
    return h + (p.ty === 'run' ? 'RUN ' : 'PASS ') + (p.y > 0 ? '+' : '') + p.y + (p.fd ? ' - 1ST DOWN' : '');
  }
  /* odApply(out, c): out = the rolled result {sub, pts, yd, ...}; c = {start, edge, k, late, trail, lead, style, qLen}. Adds out.log (a string per play), out.plt (game seconds per play), out.pl (the plays),
     and sets out.time (floored at 10% and capped at 75% of a quarter), out.plays, out.yd, out.next (the other team's start spot) and out.text. Returns false (and changes nothing) if no drive could be written. */
  function odApply(out, c) {
    const start = clamp(Math.round(c.start), 1, 99), sub = out.sub, kind = sub === 'td' ? 'td' : sub === 'to' ? 'to' : 'x';
    let E; if (kind === 'td') E = 100; else if (sub === 'fg') E = Math.max(start, 117 - out.yd); else if (sub === 'fgm') E = Math.min(start + out.yd, 85); else if (kind === 'to') E = Math.min(start + out.yd, 95); else E = Math.min(start + out.yd, 92);
    let r = null; for (let i = 0; i < 30 && !r; i++) r = odTry({ start: start, E: E, kind: kind, sub: sub, c: c });
    if (!r) return false;
    const L = r.pl, spot = r.spot, scr = L.filter(p => p.ty !== 'punt' && p.ty !== 'fg' && p.res !== 'int' && p.res !== 'fum').length;
    const m = { land: 0, pyd: 0, fgok: sub === 'fg' };
    if (sub === 'punt') { const line = Math.min(spot, 92), land = line + ri(34, 46); m.land = land; m.pyd = Math.round(land - line); out.next = land >= 100 ? 20 : clamp(100 - land + ri(0, 8), 5, 60); }
    else if (sub === 'fgm') { out.next = clamp(100 - Math.min(spot, 85) + 7, 20, 70); }
    else if (kind === 'to') { out.next = clamp(100 - Math.min(spot, 95) + ri(0, 10), 5, 80); }
    else out.next = PC_GAME.START;
    const base = c.late && c.lead ? 1.3 : c.late && c.trail ? .8 : 1; let sum = 0;
    L.forEach(p => { p.t = rnd(.85, 1.15) * p.u; sum += p.t; });
    const sec = clamp(sum * OD_KT * c.qLen * base, c.qLen * .10, c.qLen * .75);      /* floor and cap: no 5-second drives, none longer than three-quarters of a quarter */
    const fix = sec / (sum * OD_KT * c.qLen * base); out.plt = L.map(p => +(p.t * OD_KT * c.qLen * base * fix).toFixed(1));
    out.log = L.map(p => odText(p, m)); out.pl = L; out.start = start; out.time = sec; out.plays = Math.max(1, scr); out.yd = Math.max(0, Math.round(Math.min(spot, 100) - start));
    return true;
  }
  return { odApply: odApply, clamp: clamp, ri: ri, rnd: rnd };
}

/* the phone's simOpp roll: which way a CPU drive ends. c = {start, off, def, diff, home (+.025 if the CPU is at home, -.025 away), shift (v0.11, v2.24: extra levels from my team being stronger than the league, added to k in the touchdown chance only)}. Returns {sub: td|fg|fgm|punt|to, pts, yd, p:[pTD,pFG,pTO]} */
function simOppRoll(rng, c) {
  const G = PC_GAME, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ri = (a, b) => Math.floor(a + rng() * (b - a + 1)), k = c.diff - 5;
  let pTD = clamp(G.OPP_TD + G.OPP_PER_RATING * (c.off - c.def) + G.OPP_PER_K * (k + (c.shift || 0)) + c.home + G.OPP_PER_YD * (c.start - 25), G.OPP_CLAMP.td[0], G.OPP_CLAMP.td[1]);
  let pFG = clamp(G.OPP_FG + G.OPP_FG_K * k, G.OPP_CLAMP.fg[0], G.OPP_CLAMP.fg[1]);
  let pTO = clamp(G.OPP_TO + G.OPP_TO_K * k, G.OPP_CLAMP.to[0], G.OPP_CLAMP.to[1]);
  if (c.f) {      /* v0.13: a called defense (the phone's dcFactors): multiply, then the same clamps; with no call (AUTO, OFF) this line is never taken */
    pTD = clamp(pTD * c.f[0], G.OPP_CLAMP.td[0], G.OPP_CLAMP.td[1]); pFG = clamp(pFG * c.f[1], G.OPP_CLAMP.fg[0], G.OPP_CLAMP.fg[1]); pTO = clamp(pTO * c.f[2], G.OPP_CLAMP.to[0], G.OPP_CLAMP.to[1]);
  }
  const r = rng(); let sub;
  if (r < pTD) sub = 'td'; else if (r < pTD + pFG) sub = rng() < G.OPP_FG_MAKE ? 'fg' : 'fgm'; else if (r < pTD + pFG + pTO) sub = 'to'; else sub = 'punt';
  const out = { sub: sub, pts: 0, p: [pTD, pFG, pTO], next: G.START };
  if (sub === 'td') { out.pts = 6; out.yd = 100 - c.start; }
  else if (sub === 'fg') { out.pts = 3; out.yd = 117 - Math.max(c.start + 1, ri(62, 90)); }     /* yd = the kick distance (odApply reads it that way for a field goal) */
  else if (sub === 'fgm') out.yd = Math.max(1, ri(55, 85) - c.start);
  else if (sub === 'to') out.yd = ri(0, 35);
  else out.yd = ri(0, 22);
  return out;
}

/* a CPU drive that would run past the half or the end of the game (the v2.21 rule): plays that START with time left are played; a drive whose LAST play starts with time left counts
   as rolled (its clock cost is capped); otherwise it is CUT after the first play that reaches the line: no points, no turnover, no kick; the cost is exactly timeLeft. */
function odCut(out, timeLeft) {
  if (!(out.time >= timeLeft)) return out;
  const plt = out.plt, n = plt.length; let s = 0; for (let i = 0; i < n - 1; i++) s += plt[i];
  if (s < timeLeft) { out.time = timeLeft; return out; }
  let run = 0, keep = n; for (let i = 0; i < n; i++) { run += plt[i]; if (run >= timeLeft) { keep = i + 1; break; } }
  out.pl = out.pl.slice(0, keep); out.log = out.log.slice(0, keep); out.plt = plt.slice(0, keep);
  const last = out.pl[keep - 1], spot = Math.max(1, Math.min(100, last.sp + (last.y || 0)));
  out.plays = Math.max(1, out.pl.filter(p => p.ty !== 'punt' && p.ty !== 'fg' && p.res !== 'int' && p.res !== 'fum').length);
  out.yd = Math.max(0, Math.round(spot - out.start)); out.sub = 'cut'; out.pts = 0; out.time = timeLeft; out.next = null;
  return out;
}

function createGame(o) {
  const G = PC_GAME, FW = CFG.FIELD_W, me = o.me, cpu = o.cpu, qLen = o.qLen, diff = o.diff, kicker = startersOf(me, 'K')[0].rt, qbP = startersOf(me, 'QB')[0];
  const rng = mulberry32((o.seed ^ 0xA5F1C3E7) >>> 0);                 /* the game's own stream: defense picks, kicks, CPU drives */
  const od = makeOd(rng), clamp = od.clamp;
  const sMe = strength(me), sCpu = strength(cpu);
  const st = { phase: 'presnap', seed: o.seed, qLen: qLen, diff: diff, clock: qLen * 4, hold: false, score: [0, 0], los: G.START, down: 1, dist: 10, fd: G.START + 10, goal: false, go4: false,
    defIdx: 0, snapId: 0, playNo: 0, dcm: dcNew(), halfShown: false, recv0: 'me', kick2: 'cpu', ot: false, otN: 0, meHome: o.meHome !== false, shift: +o.shift || 0, playoff: !!(o.ctx && o.ctx.playoff), msgs: [], drive: null, next: null, over: false, result: null, concept: null, call: (o.call && (o.call === 'RANDOM' || PLAY_BY_ID[o.call])) ? o.call : (o.call && runPlayOf(o.call)) || 'RANDOM', lastPlay: null, dc: null, dcStyles: [], dcLast: null };
  const pl = {}, box = { sf: 0, two: [0, 0], rush: { att: 0, yds: 0, td: 0, fum: 0, stuffed: 0, long: 0 }, plays: 0, att: 0, cmp: 0, yds: 0, td: 0, int: 0, sacks: 0, third: [0, 0], fourth: [0, 0], punts: 0, puntYds: 0, fg: [0, 0], xp: [0, 0], drives: 0, clk: 0, firsts: 0, cpuDrives: 0, longFg: 0 };
  const msg = (text, kind) => st.msgs.push({ text: text, kind: kind || 'info' });
  function line(id) { return pl[id] || (pl[id] = { pa: 0, pc: 0, py: 0, ptd: 0, int: 0, rec: 0, ry: 0, rtd: 0, sk: 0, ra: 0, ryd: 0, rutd: 0, fum: 0 }); }

  const fgDist = () => 117 - st.los;
  const lineBelow = c => c > 1e-9 ? Math.floor((c - 1e-9) / qLen) * qLen : 0;       /* the next quarter line under the clock (a game-clock value; 0 = the end) */
  const qOf = c => clamp(4 - Math.floor((c - 1e-9) / qLen), 1, 4);
  function hud(clockNow) {
    if (st.ot) return { q: 5, sec: Math.max(0, clockNow === undefined ? st.clock : clockNow) };       /* overtime: one period, shown as OT */                                                          /* what the clock shows: {q, sec} (the quarter that just ended while the clock is held on its line) */
    const c = clockNow === undefined ? st.clock : clockNow;
    const held = clockNow === undefined ? st.hold : (c > 0 && c <= lineBelow(st.clock) + 1e-9);      /* on a quarter line: still the quarter that just ended */
    let q = qOf(c); if (held) q = Math.max(1, q - 1);
    return { q: q, sec: Math.max(0, c - (4 - q) * qLen) };
  }
  function hudAt(c) {      /* what the clock shows at an arbitrary game-clock value (the CPU drive screen ticks it); on a quarter line it is the quarter that just ended at 0:00 */
    if (st.ot) return { q: 5, sec: Math.max(0, c) };
    let q = qOf(c); const r = c / qLen;
    if (c > 0 && c < 4 * qLen - 1e-6 && Math.abs(r - Math.round(r)) < 1e-6) q = Math.max(1, q - 1);
    return { q: q, sec: Math.max(0, c - (4 - q) * qLen) };
  }
  /* what the CPU drive screen shows after k of its plays (0..n): the plays' text so far, the ball spot (yards from the CPU's goal line... as the drive's own spot 0..100 from its end zone), and the game clock ticking by each play's seconds.
     The result of the drive is already in the game state; this is only a view of it, so watched and skipped give the same score and the same total time (driveView(out, n).clock === state.clock). */
  function driveView(out, k) {
    const n = out.log.length; k = Math.max(0, Math.min(n, k | 0)); let used = 0; for (let i = 0; i < k; i++) used += out.plt[i] || 0;
    const clock = k >= n ? out.clock1 : Math.max(out.clock1, out.clock0 - used);
    const spot = k === 0 ? out.start : out.spots[k - 1];
    return { k: k, n: n, lines: out.log.slice(0, k), spot: spot, clock: clock, hud: hudAt(clock), done: k >= n };
  }
  function lateFG() {      /* the phone: in the last 30 s of a half or the game, a field goal on any down when it is in range (not on 4th down: that box has it anyway) */
    if (st.over || st.ot || st.phase !== 'presnap' || st.down === 4 || fgDist() > G.FG_MAX) return false;
    if (!st.halfShown) return st.clock > qLen * 2 && st.clock <= qLen * 2 + G.LATE_S;
    return st.clock > 0 && st.clock <= G.LATE_S;
  }
  function charge(sec, runoff) {      /* take game seconds off the clock; the clock stops ON a quarter line if the play crosses it (and then no runoff) */
    const ln = lineBelow(st.clock); let c = st.clock - sec;
    if (c <= ln + 1e-9) { st.clock = ln; st.hold = ln > 0; return; }
    if (runoff) { c -= G.RUNOFF; if (c <= ln + 1e-9) { c = ln; st.hold = ln > 0; } }
    st.clock = c;
  }
  function setBall(los) { st.los = los; st.down = 1; st.dist = Math.min(G.FIRST, 100 - los); st.fd = los + st.dist; st.goal = st.fd >= 100; st.go4 = false; }
  function startPresnap() {
    st.snapId++; st.defIdx = Math.floor(rng() * DEFENSE_NAMES.length); st.playNo++;
    st.phase = st.down === 4 && !st.go4 ? 'choice' : 'presnap';
  }
  /* ---- the flow between possessions: stops (end of game, half) are checked first ---- */
  const sudden = () => st.ot && st.score[0] !== st.score[1];      /* overtime is sudden death: the first score (any score) ends it */
  function finish() {
    if (st.score[0] === st.score[1] && (!st.ot || st.playoff)) return startOT();      /* tied: overtime; a playoff game cannot end tied, so another sudden-death period every time it ends tied */
    st.phase = 'final'; st.over = true; st.result = result();
  }
  function startOT() {      /* tied after four quarters: one overtime period, sudden death, I get the ball at my 25, no late field goal rule. Time out with nobody scoring = a tie. */
    st.ot = true; st.otN++; st.halfShown = true; st.clock = qLen * G.OT_S; st.hold = false; box.ot = true;
    msg(st.otN === 1 ? 'TIED - OVERTIME: FIRST SCORE WINS' : 'STILL TIED - ANOTHER OVERTIME PERIOD (PLAYOFF: NO TIES)', 'info'); go('me', G.START);
  }
  function proceed(owner, start) {
    st.next = { owner: owner, start: start };
    if (st.clock <= 0 || sudden()) return finish();
    if (!st.halfShown && st.clock <= qLen * 2) { st.phase = 'half'; return; }
    go(owner, start);
  }
  function go(owner, start) { st.hold = false; if (st.bd) st.bd = 0;      /* v1.44: a new drive (kickoff, punt, turnover, score, half) starts in the middle */ if (owner === 'me') { setBall(start); box.drives++; startPresnap(); } else cpuStart(start); }
  /* v0.13: with CALL YOUR DEFENSE on, the pick screen comes before each CPU drive (after the half and clock checks, before the roll). The hidden drive style is rolled here from its OWN stream
     (game seed + the CPU drive number), never the game's rng, so AUTO plays exactly the game that OFF would. */
  function cpuStart(start) {
    if (!o.dc) return cpuDrive(start);
    const late = st.clock <= qLen * G.LATE_Q, trail = st.score[1] < st.score[0], lead = st.score[1] > st.score[0];
    const pPass = late && trail ? PC_DC.TRAIL_LATE : late && lead ? 1 - PC_DC.LEAD_LATE : PC_DC.TEND[dcTendency(cpu.id !== undefined && cpu.id !== null ? cpu.id : cpu.nm)];
    const r = mulberry32((o.seed ^ PC_DC.STYLE_SALT ^ Math.imul(box.cpuDrives + 1, 0x9E3779B1)) >>> 0)();
    st.dc = { start: start, style: r < pPass ? 'PASS' : 'RUN' }; st.phase = 'dcall'; st.snapId++;
  }
  function scoreMe(pts, text) { st.score[0] += pts; msg(text, 'good'); }
  function myTD() {
    box.td++; scoreMe(6, 'TOUCHDOWN +6');
    if (st.ot) return proceed('cpu', G.START);                      /* sudden death: the touchdown wins it, no extra point */
    st.phase = 'xp'; st.snapId++;                                   /* the box: KICK THE EXTRA POINT (auto) or GO FOR 2 (played live from the 2) */
  }
  function kickXP() {
    const p = kickProb(kicker, G.XP_DIST, true), ok = rng() < p; box.xp[1]++; if (ok) { box.xp[0]++; st.score[0] += 1; msg('EXTRA POINT GOOD', 'good'); } else msg('EXTRA POINT NO GOOD', 'bad');
    proceed('cpu', G.START);
  }
  function startTwo() { st.snapId++; st.defIdx = Math.floor(rng() * DEFENSE_NAMES.length); st.playNo++; st.phase = 'two'; }
  function endTwo(sim) {                                            /* a finished two-point play: good only if it ends as a touchdown from the 2 (no stats, no clock, no return) */
    const P = sim.result().play, out = P.outcome, td = (out === 'COMPLETE' || out === 'RUSH') && 10 + G.TWO_LOS + (P.yds || 0) >= 109.9;
    box.two[1]++; st.lastPlay = { outcome: out, yds: P.yds || 0, td: td, t: P.t, run: out === 'RUSH' || out === 'FUMBLE', two: true, play: (out === 'RUSH' || out === 'FUMBLE') ? (sim.state.playId || 'inside') : playIdOf(st.concept) };
    if (td) { box.two[0]++; st.score[0] += 2; msg('TWO POINT TRY GOOD +2', 'good'); } else msg('TWO POINT TRY NO GOOD', 'bad');
    proceed('cpu', G.START);
  }
  /* ---- a CPU drive ---- */
  function cpuDrive(start, dcId) {
    const late = st.clock <= qLen * G.LATE_Q, trail = st.score[1] < st.score[0], lead = st.score[1] > st.score[0];
    const called = o.dc && dcId && dcId !== 'AUTO' && PC_DC_BY_ID[dcId] ? dcId : null, style = called && st.dc ? st.dc.style : null;
    const f = called ? dcFactors(called, style, late && trail) : null;      /* PREVENT: late and I (the other team) lead = the CPU trails */
    const out = simOppRoll(rng, { start: start, off: sCpu.off, def: sMe.def, diff: diff, home: st.meHome ? -G.OPP_HOME : G.OPP_HOME, shift: st.shift, f: f });   /* the CPU is the away team when I am home (-.025), the home team when I am away (+.025) */
    const ok = od.odApply(out, { start: start, edge: sCpu.off - sMe.def, k: diff - 5, late: late, trail: trail, lead: lead, style: style, qLen: qLen });
    if (!ok) { out.time = qLen * 0.33; out.plt = [+out.time.toFixed(1)]; out.log = ['DRIVE']; out.pl = [{ sp: start, y: 0, ty: 'run', res: 'run' }]; out.plays = 3; out.start = start; out.yd = out.yd || 0; out.fallback = true; }
    if (out.sub === 'td') out.pts = st.ot ? 6 : 6 + (rng() < G.XP_OPP ? 1 : 0);      /* the CPU never goes for 2 and kicks the extra point at 93% (none in overtime) */
    out.before = [st.score[0], st.score[1]]; out.clock0 = st.clock; out.spots = out.pl.map(function (p) { return Math.max(0, Math.min(100, p.sp + (p.y || 0))); });
    odCut(out, st.halfShown ? st.clock : st.clock - qLen * 2);
    out.spots = out.pl.map(function (p) { return Math.max(0, Math.min(100, p.sp + (p.y || 0))); });
    st.clock = out.sub === 'cut' ? (st.halfShown ? 0 : qLen * 2) : st.clock - out.time;
    st.hold = out.sub === 'cut' && st.clock > 0;
    st.score[1] += out.pts; box.cpuDrives++;
    const lbl = { td: 'TOUCHDOWN', fg: 'FIELD GOAL', fgm: 'FIELD GOAL MISSED', punt: 'PUNT', to: 'TURNOVER', cut: 'TIME EXPIRES' }[out.sub];
    out.label = lbl; out.banner = 'OPPONENT DRIVE: ' + lbl + (out.sub === 'cut' ? '' : ', ' + out.plays + ' PLAYS ' + out.yd + ' YDS');
    out.clock1 = st.clock; out.ot = st.ot;
    if (o.dc && st.dc) {      /* the drive's hidden style is shown after the fact (LAST DRIVES); a called scheme gets its line on the replay */
      st.dcStyles.push(st.dc.style); if (st.dcStyles.length > 3) st.dcStyles.shift(); st.dcLast = called; out.dcId = called; out.dcStyle = st.dc.style;
      if (called) { box.dc = (box.dc || 0) + 1; out.dcLine = 'YOU CALLED ' + PC_DC_BY_ID[called].name + ' - THEY ' + (st.dc.style === 'RUN' ? 'RAN IT' : 'PASSED'); }
      st.dc = null;
    }
    st.drive = out; st.phase = 'drive';
    st.next = { owner: out.sub === 'cut' ? null : 'me', start: out.sub === 'td' || out.sub === 'fg' ? G.START : out.next };
  }
  /* ---- my kicks ---- */
  function doPunt() {
    const dist = Math.round(G.PUNT_BASE + G.PUNT_PER * kicker.rng + (rng() * 2 - 1) * G.PUNT_NOISE), land = st.los + dist;
    box.punts++; box.puntYds += dist; charge(G.KICK_S, false);
    let start; if (land >= 100) { start = 20; msg('PUNT ' + dist + ' YDS - TOUCHBACK', 'info'); } else { start = clamp(100 - land, 1, 99); msg('PUNT ' + dist + ' YDS', 'info'); }
    proceed('cpu', start);
  }
  function doFG(late) {
    const dist = fgDist(); if (late) { st.clock = st.halfShown ? 0 : qLen * 2; st.hold = st.clock > 0; } else charge(G.KICK_S, false);
    const p = kickProb(kicker, dist, false), ok = rng() < p; box.fg[1]++;
    if (ok) { box.fg[0]++; box.longFg = Math.max(box.longFg, dist); st.score[0] += 3; msg('FG GOOD ' + dist + ' YDS', 'good'); proceed('cpu', G.START); }
    else { msg('FG NO GOOD ' + dist + ' YDS', 'bad'); proceed('cpu', st.los >= 80 ? 20 : clamp(100 - st.los, 1, 99)); }
  }
  /* ---- the play I played ---- */
  function endPlay(sim) {
    if (st.phase === 'two') return endTwo(sim);
    const res = sim.result(), S = sim.state, P = res.play, out = P.outcome, los0 = st.los, runP = out === 'RUSH' || out === 'FUMBLE';
    const xOf = P.yds || 0; let spotRaw = los0 + (out === 'COMPLETE' || out === 'SACKED' || runP ? xOf : 0);
    const td = (out === 'COMPLETE' || out === 'RUSH') && 10 + los0 + xOf >= 109.9;      /* the sim whistles a carrier at x >= 110 (the goal line) */
    /* stats: only my team's players get lines (all of my offense is mine; defenders are the CPU's) */
    box.plays++;
    if (runP) {
      const rid = Object.keys(res.pl).filter(function (id) { return res.pl[id].car; })[0], gain = Math.round(Math.min(xOf, 100 - los0)), rl = line(rid), R = box.rush;
      rl.ra++; rl.ryd += gain; R.att++; R.yds += gain; R.long = Math.max(R.long, gain); if (gain <= -2) R.stuffed++;
      if (td) { rl.rutd++; R.td++; } if (out === 'FUMBLE') { rl.fum++; R.fum++; }
    } else {
      if (out !== 'SACKED') box.att++; else box.sacks++;
      const qbL = line(qbP.id); if (out !== 'SACKED') qbL.pa++; if (out === 'COMPLETE') { qbL.pc++; box.cmp++; } if (out === 'INTERCEPTED') { qbL.int++; box.int++; } if (out === 'SACKED') qbL.sk++;
      if (out === 'COMPLETE') {
        const gain = Math.round(Math.min(xOf, 100 - los0)); qbL.py += gain; box.yds += gain;
        Object.keys(res.pl).forEach(function (id) { if (res.pl[id].rec) { const r = line(id); r.rec++; r.ry += gain; if (td) r.rtd++; } });
        if (td) { qbL.ptd++; }
      }
    }
    const Bh = activeCfg(), DCh = Bh.BODY && Bh.BODY.DC; if (st.dcLast && !runP && DCh && DCh.ON && DCh.HOT_PASS && DCh.HOT_PASS.ON) dcPassLog(st.dcm, playIdOf(st.concept), P.scheme || null, out === 'INTERCEPTED' ? -15 : xOf);      /* v1.21 */
    st.lastPlay = { outcome: out, yds: xOf, td: td, t: P.t, run: runP, play: runP ? (S.playId || 'inside') : playIdOf(st.concept), def: P.scheme || null, look: P.look || null };
    if (st.dcLast && !runP && out === 'RUSH') { const e = st.dcm.k.qbrun = st.dcm.k.qbrun || [0, 0]; e[0]++; e[1] += xOf; }      /* v1.04: the QB ran on a pass play: the coordinator remembers (DC.SPY_HOT) */
    if (st.dcLast) { const dpt = runP ? 0 : playDepthOf(playIdOf(st.concept)), kind = runP ? 'run' : dpt <= 10 ? 'short' : dpt < 20 ? 'mid' : 'deep'; dcLog(st.dcm, { togo: Math.max(0, st.fd - los0), down: st.dcDown }, kind, runP ? (S.playId || 'inside') : null, out === 'INTERCEPTED' ? -15 : xOf); }      /* v0.96: the coordinator's book on this opponent (what he called, by down and distance, and what it gained; an interception counts as -15) */
    const tries = st.down === 3 ? box.third : st.down === 4 ? box.fourth : null; if (tries) tries[1]++;
    const oob = (function () { const c = S.players.filter(function (p) { return p.id === S.ball.carrier; })[0]; return !!c && (c.y <= 0.6 || c.y >= FW - 0.6); })();
    /* the clock: the play's own seconds, then 3 s if it ended in bounds and was not an incompletion (not on a touchdown) */
    const c0 = st.clock; charge(P.t, out !== 'INCOMPLETE' && !oob && !td); box.clk += c0 - st.clock;
    if (td) { if (tries) tries[0]++; return myTD(); }
    if (out === 'FUMBLE') { msg('FUMBLE - LOST', 'bad'); return proceed('cpu', clamp(100 - Math.round(spotRaw), 1, 99)); }      /* a lost fumble: the CPU has the ball where it came out */
    if (out === 'INTERCEPTED') {
      const R = P.ret;      /* v1.53 (SIM, BODY.RET): the pick was run back; the CPU has it where the returner went down, or scored */
      if (R && R.td) { const pts = st.ot ? 6 : 6 + (rng() < G.XP_OPP ? 1 : 0); st.score[1] += pts; box.p6 = (box.p6 || 0) + 1; msg('INTERCEPTED - RETURNED FOR A TOUCHDOWN +' + pts + ' CPU', 'bad'); return proceed('me', G.START); }
      if (R && !R.tb && !R.two) { msg('INTERCEPTED - RETURNED ' + Math.max(0, Math.round(R.yds)) + ' YDS', 'bad'); return proceed('cpu', clamp(Math.round(110 - R.ex), 1, 99)); }
      const at = P.land ? Math.round(P.land.x - 10) : los0; msg('INTERCEPTED', 'bad');
      return proceed('cpu', at >= 100 ? 20 : clamp(100 - at, 1, 99));
    }
    if ((out === 'COMPLETE' || out === 'SACKED' || out === 'RUSH') && spotRaw <= 0) { st.score[1] += 2; box.sf++; msg('SAFETY +2 CPU', 'bad'); return proceed('cpu', G.START); }
    const spot = out === 'INCOMPLETE' ? los0 : Math.min(99, Math.round(spotRaw));
    { const HS = activeCfg().BODY && activeCfg().BODY.HASH; if (HS && HS.GAME && P.endY !== undefined && P.endY !== null) st.bd = clamp(Math.round(P.endY * 2) / 2, -HS.BD, HS.BD); }      /* v1.44 (SIM, BODY.HASH): the next snap is where this play ended, held to the hashes (to the half yard); an incompletion keeps the spot */
    if (out !== 'INCOMPLETE' && spot >= st.fd) { if (tries) tries[0]++; box.firsts++; setBall(spot); }
    else { st.los = spot; st.down++; st.dist = st.fd - spot; st.go4 = false;
      if (st.down > 4) { msg('TURNOVER ON DOWNS', 'bad'); return proceed('cpu', clamp(100 - spot, 1, 99)); } }
    if (st.clock <= 0) return finish();
    if (!st.halfShown && st.clock <= qLen * 2) { st.phase = 'half'; st.next = { owner: null, start: null }; return; }
    startPresnap();
  }
  function act(a) {
    if (st.over) return;
    if (st.phase === 'choice' && a.t === 'PICK') {
      if (a.i === 0) return doPunt();
      if (a.i === 1 && fgDist() <= G.FG_MAX) return doFG(false);
      if (a.i === 2) { st.go4 = true; st.phase = 'presnap'; }
      return;
    }
    if (st.phase === 'dcall' && a.t === 'DCALL') return cpuDrive(st.dc.start, a.id);       /* a.id = a scheme id or 'AUTO' */
    if (a.t === 'AUDIBLE') {      /* v1.39 (SIM, BODY.AUD): change the call at the line: the same defense (its scheme, look and press/off), the same motion; a pass play only */
      if (PLAY_BY_ID[a.play] && !runPlayOf(a.play)) { st.call = a.play; const B0 = activeCfg().BODY; if (B0 && B0.AUD && B0.AUD.ON) st.audible = true; }
      return;
    }
    if (a.t === 'CALL') { if (a.play === 'RANDOM' || PLAY_BY_ID[a.play] || runPlayOf(a.play)) st.call = runPlayOf(a.play) || a.play; return; }       /* v0.12: the play call is an action; it sticks until it is changed */
    if (st.phase === 'presnap' && a.t === 'KICK_LATE' && lateFG()) return doFG(true);
    if (st.phase === 'drive' && a.t === 'CONTINUE') {
      const n = st.next; st.drive = null;
      if (st.clock <= 0 || sudden()) return finish();
      if (!st.halfShown && st.clock <= qLen * 2) { st.phase = 'half'; return; }
      return go(n.owner, n.start);
    }
    if (st.phase === 'half' && a.t === 'CONTINUE') { st.halfShown = true; return go(st.kick2, G.START); }     /* the second-half kickoff goes to the team that did not get the ball first */
    if (st.phase === 'xp' && a.t === 'PICK') { if (a.i === 0) return kickXP(); if (a.i === 1) return startTwo(); }
  }
  /* the play for this snap: the standing call, or for RANDOM a draw from its OWN stream (game seed + play number), never the game's rng, so a random call cannot disturb anything else */
  function playIdOf(n) { const p = n ? playOf(n) : null; return p ? p.id : null; }
  function callId() { return st.call === 'RANDOM' ? randomPlayId(o.seed, st.playNo, !!o.runsInRandom) : st.call; }
  /* v1.35 (SIM, BODY.MOTION) the offense's pre-snap motion: o.motion = OFF / ACROSS / SHORT / JET (every pass play) or MIX (about half the pass plays, a kind drawn from
     its OWN stream, game seed + play number: nothing else's randomness moves). The slot receiver (WR3) goes in motion. */
  /* v1.46 (SIM, BODY.HASH.PASS_STRONG; #320): from a hash, a pass play is flipped when its strength (the side with more men running routes, the back left out) is away from the wide side */
  function passFlip(concept, bd) {
    const pp = playOf(concept); if (!pp || !pp.p || !bd) return false;
    let s = 0; pp.p.forEach(function (q, i) { if (i === 3 || String(q.t).toUpperCase() === 'BLOCK') return; s += Math.sign(q.y - 20); });
    return s !== 0 && Math.sign(s) !== (bd < 0 ? 1 : -1);
  }
  function motionCall(run, concept) {
    const M = activeCfg().BODY && activeCfg().BODY.MOTION; if (!M || !M.ON || run || !o.motion || o.motion === 'OFF') return null;
    let k = o.motion;
    if (k === 'AUTO') {      /* v1.38: by the call's depth (BODY.MOTION.AUTO shares; own stream) */
      const dpt = playDepthOf(playOf(concept) ? playOf(concept).id : concept), tb = M.AUTO && M.AUTO[dpt <= 10 ? 'short' : dpt < 20 ? 'mid' : 'deep']; if (!tb) return null;
      let u = mulberry32((o.seed ^ Math.imul(st.playNo + 1, 0x2545F491) ^ 0x4D07) >>> 0)(); k = null; Object.keys(tb).forEach(function (q) { if (k === null) { u -= tb[q]; if (u < 0) k = q; } });
    }
    if (k === 'MIX') { const u = mulberry32((o.seed ^ Math.imul(st.playNo + 1, 0x2545F491) ^ 0x4D07) >>> 0)(); k = u < 0.5 ? null : u < 0.65 ? 'ACROSS' : u < 0.75 ? 'SHORT' : u < 0.85 ? 'JET' : u < 0.92 ? 'ORBIT' : 'STACK'; }
    return k && M[k] ? { kind: k, r: 2 } : null;
  }
  function newSim(concept, run) {
    const two = st.phase === 'two' || st.phase === 'xp';           /* the box behind the extra point screen shows the two-point spot too */
    if (concept === undefined || concept === null) concept = callId();
    if (runPlayOf(concept) && !run) { run = runPlayOf(concept); concept = 'SMASH'; }      /* v0.14: a run play id as the call builds that run (the same formation, snapped like any play) */
    const rid = run ? runPlayOf(run) : null;                                                /* run === true is the v0.9 run (concept RUN = the inside run); a run play id is one of the four */
    st.concept = run ? (rid ? RUNPLAYS_ALL[rid].name : 'RUN') : (playOf(concept) ? playOf(concept).name : concept); st.hold = false;     /* the clock hold ends when the next formation is set (v1.61) */
    const seed = (o.seed ^ Math.imul(st.playNo + 1, 0x9E3779B1)) >>> 0;
    const B = activeCfg(), cfg = Object.assign({}, B, { LOS: 10 + (two ? G.TWO_LOS : st.los), CROWD: st.meHome ? G.CROWD_HOME : G.CROWD_AWAY });
    if (two) { cfg.CATCH_BASE = B.CATCH_BASE + G.TWO_CATCH; cfg.DEF_BOOST = B.DEF_BOOST * G.TWO_DEF; }      /* v0.28: from the REALISM config in use */
    const sim = createSim({ teams: [me, cpu], rng: mulberry32(seed), config: cfg });
    /* v0.15 (E4): LIVE DEFENSE = FULL picks the scheme and the look from their own stream (the game's and the sim's randomness are untouched, so a FULL game differs from a BASIC one only in the defense); a run keeps the BASIC front */
    const BDg = B.BODY, DC = BDg && BDg.DC && BDg.DC.ON ? BDg.DC : null, runCall = !!(BDg && BDg.FRONTS && BDg.FRONTS.ON && BDg.FRONTS.CALLED);      /* v0.96 (SIM): the coordinator calls the defense (FULL / ADVANCED), on runs too (FRONTS.CALLED): he doesn't know it's a run */
    const ctxDC = DC && !two && (o.liveDefense === 'FULL' || o.liveDefense === 'ADVANCED') ? { togo: Math.max(0, st.fd - st.los), los: st.los, down: st.down, late: st.clock <= qLen * G.LATE_Q, lead: st.score[1] > st.score[0], style: o.dcStyle || null } : null;
    const keep = st.audible && st.preSnap && st.preSnap.playNo === st.playNo && !run && !two ? st.preSnap : null; st.audible = false;      /* v1.39: an audible keeps what the defense already showed */
    let dcId = keep ? keep.dcId : ctxDC && !o.forceLive ? dcPick(o.seed, st.playNo, st.dcm, ctxDC, o.liveDefense, DC) : null;
    if (!keep && dcId && DC.HOT_PASS && DC.HOT_PASS.ON && !run) { const g2 = mulberry32((o.seed ^ Math.imul(st.playNo + 1, 0x3C6EF372) ^ 0x9E37) >>> 0), pool = (o.liveDefense === 'ADVANCED' ? LIVE_ADV : LIVE_SCHEMES).filter(function (s) { return !s.sy && LIVE_FAM[s.id] !== 'V'; }), cx = dcPassCounter(st.dcm, DC.HOT_PASS, pool, g2()); if (cx) { dcId = { id: cx.id }; st.dcHot = cx.hot; } else st.dcHot = null; }      /* v1.21 (SIM) */ st.dcLast = dcId; st.dcDown = st.down;
    const live = keep ? (keep.live ? JSON.parse(JSON.stringify(keep.live)) : undefined) : (o.liveDefense === 'FULL' || o.liveDefense === 'ADVANCED') && (!run || (runCall && ctxDC)) ? pickLive(o.seed, st.playNo, diff - 5, dcId ? dcId.id : o.forceLive, two ? undefined : { togo: Math.max(0, st.fd - st.los), los: st.los, depth: playDepthOf(playIdOf(concept)), down: st.down }, o.liveDefense) : undefined;      /* v0.27: ADVANCED = the phone's 41 (the down only matters there: the short-yardage fronts) */      /* v0.15.1: the smart call reads the distance to go, the field spot and how deep the play goes (not on a two-point try) */
    if (!keep && live && dcId && dcId.tech) live.tech = dcId.tech;      /* v1.31: press or off, the coordinator's call */
    const mo = keep ? keep.mo : motionCall(run, concept);
    const hb = !two && st.bd && B.BODY && B.BODY.HASH ? (run ? (st.bd < 0 ? { bd: st.bd, flip: true } : { bd: st.bd }) : (B.BODY.HASH.PASS_STRONG && passFlip(concept, st.bd) ? { bd: st.bd, flip: true } : { bd: st.bd })) : {};      /* v1.44: the ball's spot across the field; v1.45: from the left hash a run goes the other way, to the wide side (runs go to -y unflipped) */
    { const B1 = B.BODY; if (B1 && B1.AUD && B1.AUD.ON) st.preSnap = !run && !two ? { playNo: st.playNo, dcId: dcId, live: live ? JSON.parse(JSON.stringify(live)) : null, mo: mo } : null; }
    sim.setup(Object.assign({ concept: concept, defense: DEFENSE_NAMES[st.defIdx], run: !!run, runPlay: rid || undefined, diffK: diff - 5, two: two, live: live }, dcId && dcId.spy ? { spy: dcId.spy } : {}, mo ? { motion: mo } : {}, hb));      /* v1.04: the coordinator's spy */      /* a run play: the same formation, a handoff to the RB; diffK only changes the run defense's speed and reaction */
    return sim;
  }
  /* the Result in the league's shape (v0.11): top level {wk, h, a, sc, src:"pc"} like a stored game row, h and a team INDEXES (0..7 = position in the file's teams), sc = [home points, away points],
     then extra keys the league may ignore. An exhibition has wk null and ex: 1. box and pl are for MY team only. */
  const cx = o.ctx || { kind: 'ex', lid: null, ssn: null, rs: null, wk: null, rd: null, playoff: false };
  function result() {
    const o2 = {}; Object.keys(pl).forEach(function (id) { o2[id] = Object.assign({}, pl[id]); });
    const mine = st.score[0], theirs = st.score[1], mh = st.meHome, R = box.rush;
    const mi = cx.ix ? cx.ix.me : me.id, ci = cx.ix ? cx.ix.cpu : cpu.id;
    const h = cx.h !== undefined && cx.h !== null ? cx.h : (mh ? mi : ci), a = cx.a !== undefined && cx.a !== null ? cx.a : (mh ? ci : mi);
    const r = { wk: cx.kind === 'lg' ? cx.wk : null, h: h, a: a, sc: mh ? [mine, theirs] : [theirs, mine], src: 'pc' };
    if (cx.kind !== 'lg') r.ex = 1;
    r.hid = mh ? me.id : cpu.id; r.aid = mh ? cpu.id : me.id; r.lid = cx.lid; r.ssn = cx.ssn; r.rs = cx.rs; r.gs = st.seed; r.lv = diff; r.sh = +st.shift.toFixed(3);
    r.ot = st.ot ? 1 : 0; r.ver = PC_VERSION; r.me = mh ? 'h' : 'a';
    r.box = { fd: box.firsts, to: box.int + R.fum, sk: box.sacks, pa: box.att, pc: box.cmp, py: box.yds, ptd: box.td - R.td, int: box.int, ra: R.att, ry: R.yds, rtd: R.td, fgm: box.fg[0], fgt: box.fg[1], xp: [box.xp[0], box.xp[1]], two: [box.two[0], box.two[1]], sf: box.sf };
    r.pl = o2; if (box.dc) r.box.dc = box.dc;      /* v0.13: an optional count of the defenses I called */
    return r;
  }
  /* the coin toss: its own stream from the game seed; the team that does not get the ball first gets the second-half kickoff */
  st.recv0 = o.toss || (mulberry32((o.seed ^ G.TOSS_SALT) >>> 0)() < 0.5 ? 'me' : 'cpu'); st.kick2 = st.recv0 === 'me' ? 'cpu' : 'me';
  msg('COIN TOSS: ' + (st.recv0 === 'me' ? 'YOU RECEIVE' : cpu.nm + ' RECEIVE'), 'info');
  if (st.recv0 === 'me') { setBall(G.START); box.drives = 1; startPresnap(); } else { setBall(G.START); cpuStart(G.START); }
  return {
    state: st, box: box, act: act, newSim: newSim, callId: callId, endPlay: endPlay, hud: hud, hudAt: hudAt, driveView: driveView, fgDist: fgDist, lateFG: lateFG, result: result,
    takeMsgs: function () { const m = st.msgs; st.msgs = []; return m; },
    clockAt: function (t) { const ln = lineBelow(st.clock); return Math.max(ln, st.clock - t); },    /* the clock while a play is running: stops on a quarter line */
    choices: function () {
      if (st.phase === 'xp') return [{ k: 'xp', on: true, label: 'KICK EXTRA POINT' }, { k: 'two', on: true, label: 'GO FOR 2  (LIVE PLAY FROM THE 2)' }];
      return [{ k: 'punt', on: true, label: 'PUNT' }, { k: 'fg', on: fgDist() <= G.FG_MAX, label: 'KICK FG ' + fgDist() }, { k: 'go', on: true, label: 'GO FOR IT' }]; },
    teams: { me: me, cpu: cpu }, ctx: cx,
  };
}
