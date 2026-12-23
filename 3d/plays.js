/* ============================================================================
   v0.12 (stage E1): PLAYS AS DATA. Sim-side: no drawing, no input, no random.
   A play = { id, name, cat, p: [5 specs] }, the specs in the order WR1, WR2, WR3, RB, TE (the order of PLAYBOOK / the phone's G.recs):
   each spec = { x, y, t, d, f }: x yards from the line (negative = behind), y across in the PHONE's units (0..40; the lab adds PHONE_Y0 to get its 53.3 wide field),
   t the route type (FLAT SLANT COMEBACK CURL OUT IN CORNER POST GO HITCH BLOCK), d depth (yards, the stem before the break; FLAT: how far it runs across), f flip (1 = the break goes the other way).
   The default alignments are the lab's own (WR1 wide left, WR2 wide right, WR3 right slot, RB behind the QB, TE left inline): x -1 / -5 (RB), y 5, 35, 28, 15.5, 11.
   Route SHAPES (routeShape) live here so the sim and the call-sheet diagrams use the very same numbers.
   ============================================================================ */
const ROUTE_TYPES = ['FLAT', 'SLANT', 'COMEBACK', 'CURL', 'OUT', 'IN', 'CORNER', 'POST', 'GO', 'HITCH', 'BLOCK', 'SLUGGO', 'STGO', 'OUTUP', 'OPT'];      /* v0.61: the phone's double moves (v4.18) and OPTION (v4.09) */
const PLAY_ALIGN = [{ x: -1, y: 5 }, { x: -1, y: 35 }, { x: -1, y: 28 }, { x: -5, y: 15.5 }, { x: -1, y: 11 }];      /* WR1 WR2 WR3 RB TE */
const PLAY_SLOTS = ['WR1', 'WR2', 'WR3', 'RB', 'TE'];
const PLAY_CATS = ['QUICK', 'MIDDLE', 'DEEP', 'SIDELINE', 'SCREEN'];      /* v0.26: the phone's play types (before: QUICK / MEDIUM / DEEP / SCREEN by the deepest route, which put 46 of the phone's 64 plays in DEEP) */

/* the shape of one route from RULES 6 (offsets in yards; "then" legs are from the end of the stem; y is not rescaled). Used by the sim (x0 = LOS + x, y0 lab y, FW 53.3) and the diagrams. */
function routeShape(type, depth, flip, x0, y0, FW) {
  const MID = FW / 2, o = (y0 < MID ? -1 : 1) * (flip ? -1 : 1), inn = -o, D = depth;
  const clampY = function (v) { return Math.max(1, Math.min(FW - 1, v)); };
  const pt = function (dx, dy) { return { x: x0 + dx, y: clampY(y0 + dy) }; };
  const s0 = pt(0, 0);
  switch (type) {
    case 'FLAT': return { pts: [s0, pt(1.5, 0), pt(1.5, o * D)], cont: true };
    case 'SLANT': return { pts: [s0, pt(2, 0), pt(0.8 * D, inn * 0.5 * D)], cont: true };
    case 'HITCH': return { pts: [s0, pt(D, 0), pt(D - 1.5, 0)], cont: false };
    case 'CURL': return { pts: [s0, pt(D, 0), pt(D - 3.5, inn * 1.5)], cont: false };
    case 'COMEBACK': return { pts: [s0, pt(D, 0), pt(D - 4.5, o * 3)], cont: false };
    case 'OUT': return { pts: [s0, pt(D, 0), pt(D, o * 8)], cont: true };
    case 'IN': return { pts: [s0, pt(D, 0), pt(D, inn * 12)], cont: true };
    case 'CORNER': return { pts: [s0, pt(D, 0), pt(D + 8, o * 9)], cont: true };
    case 'POST': return { pts: [s0, pt(D, 0), pt(D + 10, inn * 6)], cont: true };
    case 'BLOCK': return { pts: [s0, s0], cont: false };                  /* stays where he is */
    case 'SLUGGO': return { pts: [s0, pt(2, 0), pt(4.5, inn * 1.6), pt(4.5 + D, 0)], cont: true };      /* v0.61 = phone v4.18: a slant fake, then up */
    case 'STGO': return { pts: [s0, pt(5, 0), pt(4.3, 0), pt(4.3 + D, 0)], cont: true };      /* stutter-go: a hitch fake (he chops back), then up */
    case 'OUTUP': return { pts: [s0, pt(5, 0), pt(5.5, o * 3), pt(5.5 + D, o * 3)], cont: true };      /* out-and-up: an out fake, then up */
    case 'OPT': return { pts: [s0, pt(D + 1, 0), pt(D - 0.5, 0)], cont: false };      /* OPTION: the phone's read-off version (a hitch at d+1); the read itself is not in the lab yet */
    default: return { pts: [s0, pt(D, 0)], cont: true }; /* GO */
  }
}

/* one entry per receiver: a route type, or [type, depth, flip]; default depths from the route tree (PLAYBOOK designer defaults); built at the default alignments */
function mkPlay(id, name, entries, extra) {
  const p = entries.map(function (e, i) {
    const a = Array.isArray(e) ? e : [e], t = a[0];
    return { x: PLAY_ALIGN[i].x, y: PLAY_ALIGN[i].y, t: t, d: a[1] !== undefined ? a[1] : (t === 'BLOCK' ? 0 : CFG.ROUTE_DEF[t]), f: a[2] ? 1 : 0 };
  });
  const pl = { id: id, name: name, cat: '', p: p };
  if (extra) for (const k in extra) pl[k] = extra[k];
  pl.cat = pl.cat || playCategory(pl);
  return pl;
}
/* v0.26: the phone's own play type (pc.js playType, sugEff): eff = where the catch happens, in yards past the line (a flat 1.5; a post / corner: the break + 3; a slant: its end, 2 + .8 of its depth; the others: the end of the stem).
   The first rule that matches wins: SCREEN (2+ blocks, one of them more than 12 yd from the QB) / SIDELINE (2+ out or comeback) / DEEP (2+ routes with eff 19+) / QUICK (the average eff is 7.5 or less) / MIDDLE. */
const PT_DEEP = 19, PT_QUICK = 7.5;
function playEff(s) { if (s.t === 'BLOCK') return null; if (s.t === 'SLUGGO' || s.t === 'STGO' || s.t === 'OUTUP') return s.x + s.d;      /* v0.61: a double move counts as a go (phone v4.18) */ return s.t === 'FLAT' ? 1.5 : s.t === 'POST' || s.t === 'CORNER' ? s.x + s.d + 3 : s.t === 'SLANT' ? s.x + 2 + 0.8 * s.d : s.x + s.d; }
function playCategory(pl) {
  const bl = pl.p.filter(function (s) { return s.t === 'BLOCK'; }), E = pl.p.map(playEff).filter(function (e) { return e !== null; });
  if (bl.length >= 2 && bl.some(function (s) { return Math.abs(s.y - 20) > 12; })) return 'SCREEN';
  if (pl.p.filter(function (s) { return s.t === 'OUT' || s.t === 'COMEBACK'; }).length >= 2) return 'SIDELINE';
  if (E.filter(function (e) { return e >= PT_DEEP; }).length >= 2) return 'DEEP';
  if (E.length && E.reduce(function (a, e) { return a + e; }, 0) / E.length <= PT_QUICK) return 'QUICK';
  return 'MIDDLE';
}

/* THE LIBRARY (v0.26): the PHONE'S OWN play library. src/phone_plays.js is the phone's NFLC array verbatim (tools/sync_plays.js copies it from D:\\Pigskin\\src\\pd.js; node tools/sync_plays.js, then node build.js, when the phone's library changes).
   Each phone play becomes a lab play here: route types upper-cased, the phone's own alignment (x, y) kept, the id the name in lower case with _ (CORNER POST -> corner_post).
   The 4 phone RUN plays (DIVE, TOSS, DRAW, JET SWEEP) are not cards: the lab's own run plays are the RUN tab (DIVE = inside, TOSS and JET SWEEP = outside, DRAW = draw; runPlayOf knows the phone names).
   Play action (pa:1) comes in as a plain pass for now (the fake is not played). The 3 MAX PROTECT plays are plain passes whose back / tight end block (protT counts them).
   Category: the phone's play type (playCategory above). max:1 = the phone's playMax (blocks, none wide, one within 9.5 yd of the QB): the MAX tab. */
const PT_WIDE = 12, PT_MAXR = 9.5;
function phoneId(name) { return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }
function fromPhone(q) {
  const p = q.p.map(function (s) { return { x: s.x, y: s.y, t: String(s.t).toUpperCase(), d: s.d, f: s.f ? 1 : 0 }; });
  const pl = { id: phoneId(q.name), name: q.name, cat: '', p: p };
  const bl = p.filter(function (s) { return s.t === 'BLOCK'; });
  if (q.pa) pl.pa = 1;
  pl.cat = playCategory(pl);
  if (!q.pa && bl.length && !bl.some(function (s) { return Math.abs(s.y - 20) > PT_WIDE; }) && bl.some(function (s) { return Math.abs(s.y - 20) <= PT_MAXR; })) pl.max = 1;
  return pl;
}
const PLAYS = PHONE_PLAYS.filter(function (q) { return !q.run && !q.qp && q.name !== 'HAIL MARY'; }).map(fromPhone);      /* v0.61: rollouts (qp) wait for the QB movement; HAIL MARY is the lab's own (below) */
/* the lab's own extra: never drawn by RANDOM, the brain skips it by name */
PLAYS.push(mkPlay('hail_mary', 'HAIL MARY', [['GO', 30], ['GO', 30], ['GO', 28], ['GO', 22], ['GO', 26]], { noRandom: true }));
const PLAY_BY_ID = {}; PLAYS.forEach(function (pl) { PLAY_BY_ID[pl.id] = pl; });
/* v1.02 (SIM): the phone's three QB-movement plays (SPRINT OUT, ROLL SMASH, BOOTLEG), callable by id; kept out of PLAYS / PLAY_IDS / RANDOM so ARCADE and the old lists do not move */
const PLAYS_QP = PHONE_PLAYS.filter(function (q) { return q.qp && !q.run; }).map(function (q) { const pl = fromPhone(q); pl.qp = q.qp; pl.noRandom = true; return pl; });
PLAYS_QP.forEach(function (pl) { PLAY_BY_ID[pl.id] = pl; });
const PLAY_IDS_QP = PLAYS_QP.map(function (pl) { return pl.id; });
const PLAY_IDS = PLAYS.map(function (pl) { return pl.id; });
const PLAY_RANDOM_IDS = PLAYS.filter(function (pl) { return !pl.noRandom; }).map(function (pl) { return pl.id; });
/* an id, a name ("SMASH") or a play object -> the play (null if there is none) */
function playOf(x) {
  if (!x) return null; if (typeof x === 'object') return x;
  if (PLAY_BY_ID[x]) return PLAY_BY_ID[x];
  const s = String(x).toLowerCase().replace(/[^a-z0-9]+/g, '_'); return PLAY_BY_ID[s] || null;
}
/* RANDOM: the play for snap number n of a game: its OWN stream (seed + play number), so it never touches the sim's or the game's randomness */
function randomPlayId(gameSeed, playNo, runs) {
  const g = mulberry32((gameSeed ^ Math.imul(playNo + 1, 0x85EBCA6B) ^ 0x51A7) >>> 0), r = g();
  if (runs) { const q = g(), u = g(); if (q < CFG.RUN_RANDOM_P) return RUN_IDS[Math.floor(u * RUN_IDS.length)]; }      /* v0.14: with RUNS IN RANDOM on, a share of the calls are run plays (two more numbers from the same stream; off = nothing changes) */
  return PLAY_RANDOM_IDS[Math.floor(r * PLAY_RANDOM_IDS.length)];
}
/* v0.14 (E3): the run plays. Their numbers live in CFG.RUNPLAYS (config.js); here only the ids, the names and a lookup. */
const RUN_IDS = Object.keys(CFG.RUNPLAYS);
const RUN_NAMES = {}; RUN_IDS.forEach(function (id) { RUN_NAMES[id] = CFG.RUNPLAYS[id].name; });
const RUN_IDS_SIM = Object.keys(RUNPLAYS_ALL).filter(function (id) { return !CFG.RUNPLAYS[id]; }); RUN_IDS_SIM.forEach(function (id) { RUN_NAMES[id] = RUNPLAYS_ALL[id].name; });      /* v0.87: the SIM-only run plays (COUNTER); the lab lists them after the four */
const RUN_ALIAS = { 'DIVE': 'inside', 'TOSS': 'outside', 'DRAW': 'draw', 'JET SWEEP': 'outside' };      /* v0.26: the phone's run play names -> the lab's run plays */
function runPlayOf(x) { if (!x) return null; if (CFG.RUNPLAYS[x]) return x; if (RUNPLAYS_ALL[x] && typeof activeCfg === 'function' && activeCfg().RUNPLAYS[x]) return x;      /* v0.87: a SIM-only run, while SIM is on */
  const u = String(x).toUpperCase(); if (u === 'JET SWEEP' && typeof activeCfg === 'function' && activeCfg().RUNPLAYS.jet && activeCfg().BODY && activeCfg().BODY.MOTION && activeCfg().BODY.MOTION.ON) return 'jet';      /* v1.35 (SIM): the phone's JET SWEEP is the real one now (it was the outside run) */
  if (RUN_ALIAS[u] && CFG.RUNPLAYS[RUN_ALIAS[u]]) return RUN_ALIAS[u]; for (let i = 0; i < RUN_IDS.length; i++) if (RUN_NAMES[RUN_IDS[i]] === u) return RUN_IDS[i]; return null; }
/* the route geometry of a play for drawing / testing, in the lab's coordinates relative to the line: x from the line, y 0..40 (phone units) -> [{slot, x, y, t, d, pts, cont}] */
function playGeom(pl) {
  return pl.p.map(function (s, i) {
    const y0 = s.y + PHONE_Y0, sh = routeShape(s.t, s.d, s.f, s.x, y0, CFG.FIELD_W);
    return { slot: PLAY_SLOTS[i], x: s.x, y: s.y, t: s.t, d: s.d, pts: sh.pts.map(function (q) { return { x: q.x, y: q.y - PHONE_Y0 }; }), cont: sh.cont };
  });
}

/* who blocks whom on a run play, for the diagrams: the play's own table, or for INSIDE the pairs the v0.9 rule gives on the standard formation (each OL the nearest DL, the spare OL and the TE the nearest LBs, each WR the nearest DB) */
const RUN_INSIDE_BLK = [['OL1', 'DL1'], ['OL2', 'DL2'], ['OL3', 'DL3'], ['OL4', 'DL4'], ['OL5', 'LB3'], ['TE', 'LB1'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']];
function runBlocks(id) { const rp = CFG.RUNPLAYS[id]; return rp ? (rp.blk || RUN_INSIDE_BLK) : []; }

/* ---------- v0.15.1: the phone's live defenses, ported from the phone's real df.js (claude/pixel-pigskin-df-js-source.md) ----------
   v0.15 was my reading of the defense doc; this is the real DEFD table, entry for entry, in the phone's own notation:
     al: LAT(x, y) = x yards off the line at y across the field (phone units 0..40); LAC(i, x) = x yards off the line level with receiver i (0-2 = WR 1-3)
     as: null = rushes, {m: i} = man on receiver i (phone numbering: 0-2 WR, 3 = the RB, 4 = the TE; the sim maps that to the lab's order), {z: [depth, y, halfWidth]} = a zone
   hi = one-high (1, 0) or two-high (2); w = pick weight; dbw / lbw = run-chase delays (they matter only for runs, which stay on the BASIC front: kept, not used).
   The lab's y is the phone's y + PHONE_Y0 (the same shift SMASH and FLOOD use); the sim does that when it lines them up. */
const LAT = function (x, y) { return { x: x, y: y }; }, LAC = function (i, x) { return { x: x, a: i }; };
const LIVE_SCHEMES = [      /* the order of the phone's table; lb = LB1..LB3, db = DB1..DB4 (DB1/DB2 the corners, DB3/DB4 the safeties) */
  { id: 'c1', name: 'COVER 1 MAN', hi: 1, w: 1, dbw: 0.9, lbw: 0.4,
    lb: [{ al: LAT(4.5, 11), as: { m: 3 } }, { al: LAT(4.5, 20), as: { z: [9, 15, 6] } }, { al: LAT(4.5, 26), as: { z: [9, 26, 6] } }],
    db: [{ al: LAC(0, 7), as: { m: 0 } }, { al: LAC(1, 7), as: { m: 1 } }, { al: LAC(2, 7), as: { m: 2 } }, { al: LAT(14, 20), as: { z: [20, 20, 10] } }] },
  { id: 'c3', name: 'COVER 3', hi: 1, w: 1, dbw: 1.1, lbw: 0.4,
    lb: [{ al: LAT(4.5, 9), as: { z: [7, 9, 7] } }, { al: LAT(4.5, 17), as: { z: [9, 17, 5.5] } }, { al: LAT(4.5, 23), as: { z: [9, 23, 5.5] } }],
    db: [{ al: LAC(0, 8), as: { z: [19, 7, 9] } }, { al: LAC(1, 8), as: { z: [19, 33, 9] } }, { al: LAC(2, 5), as: { z: [7, 31, 7] } }, { al: LAT(14, 20), as: { z: [20, 20, 9] } }] },
  { id: 't2', name: 'TAMPA 2', hi: 2, w: 1, dbw: 1, lbw: 0.4,
    lb: [{ al: LAT(4.5, 13), as: { z: [8, 13, 6] } }, { al: LAT(4.5, 20), as: { z: [18, 20, 6] } }, { al: LAT(4.5, 27), as: { z: [8, 27, 6] } }],
    db: [{ al: LAC(0, 5), as: { z: [5, 6, 6] } }, { al: LAC(1, 5), as: { z: [5, 34, 6] } }, { al: LAT(12, 11), as: { z: [19, 10, 10] } }, { al: LAT(12, 29), as: { z: [19, 30, 10] } }] },
  { id: 'c4', name: 'COVER 4', hi: 2, w: 1, dbw: 0.6, lbw: 0.4,
    lb: [{ al: LAT(4.5, 10), as: { z: [8, 10, 7] } }, { al: LAT(4.5, 20), as: { z: [8, 20, 7] } }, { al: LAT(4.5, 30), as: { z: [8, 30, 7] } }],
    db: [{ al: LAC(0, 8), as: { z: [18, 5, 6] } }, { al: LAC(1, 8), as: { z: [18, 35, 6] } }, { al: LAT(9, 15), as: { z: [18, 15, 6] } }, { al: LAT(9, 25), as: { z: [18, 25, 6] } }] },
  { id: 'c0', name: '0 BLITZ', hi: 0, w: 1, dbw: 1.2, lbw: 0.2,
    lb: [{ al: LAT(2.5, 14), as: null }, { al: LAT(2.5, 20), as: null }, { al: LAT(2.5, 26), as: null }],
    db: [{ al: LAC(0, 4), as: { m: 0 } }, { al: LAC(1, 4), as: { m: 1 } }, { al: LAC(2, 4), as: { m: 2 } }, { al: LAT(5, 15.5), as: { m: 3 } }] },
  { id: 'c2', name: 'COVER 2', hi: 2, w: 1, dbw: 1, lbw: 0.4,
    lb: [{ al: LAT(4.5, 12), as: { z: [7, 12, 5.5] } }, { al: LAT(4.5, 20), as: { z: [12, 20, 5] } }, { al: LAT(4.5, 28), as: { z: [7, 28, 5.5] } }],
    db: [{ al: LAC(0, 5), as: { z: [5, 6, 6] } }, { al: LAC(1, 5), as: { z: [5, 34, 6] } }, { al: LAT(12, 11), as: { z: [19, 10, 10] } }, { al: LAT(12, 29), as: { z: [19, 30, 10] } }] },
  { id: 'c2m', name: 'COVER 2 MAN', hi: 2, w: 1, dbw: 1, lbw: 0.5,
    lb: [{ al: LAT(4.5, 13), as: { z: [8, 13, 6] } }, { al: LAT(4.5, 20), as: { z: [11, 20, 6] } }, { al: LAT(4.5, 27), as: { z: [8, 27, 6] } }],
    db: [{ al: LAC(0, 7), as: { m: 0 } }, { al: LAC(1, 7), as: { m: 1 } }, { al: LAT(12, 11), as: { z: [19, 10, 10] } }, { al: LAT(12, 29), as: { z: [19, 30, 10] } }] },
  { id: 'c6', name: 'COVER 6', hi: 2, w: 1, dbw: 0.8, lbw: 0.4,
    lb: [{ al: LAT(4.5, 10), as: { z: [8, 10, 7] } }, { al: LAT(4.5, 20), as: { z: [8, 20, 7] } }, { al: LAT(4.5, 29), as: { z: [8, 29, 6] } }],
    db: [{ al: LAC(0, 8), as: { z: [18, 5, 6] } }, { al: LAC(1, 5), as: { z: [5, 34, 6] } }, { al: LAT(9, 15), as: { z: [18, 14, 6] } }, { al: LAT(12, 29), as: { z: [19, 30, 10] } }] },
  { id: 'pv', name: 'PREVENT', hi: 2, w: 0.35, dbw: 1.8, lbw: 1,
    lb: [{ al: LAT(5, 10), as: { z: [13, 10, 7] } }, { al: LAT(5, 20), as: { z: [13, 20, 7] } }, { al: LAT(5, 30), as: { z: [13, 30, 7] } }],
    db: [{ al: LAC(0, 10), as: { z: [26, 6, 7] } }, { al: LAC(1, 10), as: { z: [26, 34, 7] } }, { al: LAT(15, 14), as: { z: [24, 14, 7] } }, { al: LAT(15, 26), as: { z: [24, 26, 7] } }] },
  { id: 'b1', name: 'COVER 1 BLITZ', hi: 1, w: 1, dbw: 0.9, lbw: 0.3,
    lb: [{ al: LAT(4.5, 11), as: { m: 3 } }, { al: LAT(2.5, 20), as: null }, { al: LAT(4.5, 26), as: { z: [8, 22, 7] } }],
    db: [{ al: LAC(0, 7), as: { m: 0 } }, { al: LAC(1, 7), as: { m: 1 } }, { al: LAC(2, 7), as: { m: 2 } }, { al: LAT(14, 20), as: { z: [20, 20, 10] } }] },
  { id: 'fz', name: 'FIRE ZONE', hi: 1, w: 1, dbw: 1.1, lbw: 0.3,
    lb: [{ al: LAT(2.5, 14), as: null }, { al: LAT(4.5, 17), as: { z: [8, 13, 7] } }, { al: LAT(4.5, 24), as: { z: [8, 26, 7] } }],
    db: [{ al: LAC(0, 8), as: { z: [19, 7, 9] } }, { al: LAC(1, 8), as: { z: [19, 33, 9] } }, { al: LAC(2, 5), as: { z: [7, 31, 7] } }, { al: LAT(14, 20), as: { z: [20, 20, 9] } }] },
  { id: 'six', name: '6-MAN PRESSURE', hi: 1, w: 1, dbw: 1, lbw: 0.25,
    lb: [{ al: LAT(2.5, 14), as: null }, { al: LAT(4.5, 20), as: { m: 3 } }, { al: LAT(2.5, 26), as: null }],
    db: [{ al: LAC(0, 7), as: { m: 0 } }, { al: LAC(1, 7), as: { m: 1 } }, { al: LAC(2, 7), as: { m: 2 } }, { al: LAT(14, 20), as: { z: [20, 20, 10] } }] },
  { id: 'sb', name: 'SAFETY BLITZ', hi: 1, w: 1, dbw: 1, lbw: 0.3,
    lb: [{ al: LAT(4.5, 9), as: { z: [7, 9, 7] } }, { al: LAT(4.5, 20), as: { z: [9, 20, 6] } }, { al: LAT(4.5, 31), as: { z: [7, 31, 7] } }],
    db: [{ al: LAC(0, 8), as: { z: [19, 7, 9] } }, { al: LAC(1, 8), as: { z: [19, 33, 9] } }, { al: LAT(5, 24), as: null }, { al: LAT(14, 20), as: { z: [20, 20, 9] } }] },
  { id: 'bear', name: '46 BEAR', hi: 0, w: 1, dbw: 1.2, lbw: 0.1,
    lb: [{ al: LAT(4, 12), as: { m: 3 } }, { al: LAT(2.5, 18), as: null }, { al: LAT(4.5, 26), as: { z: [10, 22, 8] } }],
    db: [{ al: LAC(0, 6.5), as: { m: 0 } }, { al: LAC(1, 6.5), as: { m: 1 } }, { al: LAT(2.5, 23), as: null }, { al: LAC(2, 6.5), as: { m: 2 } }] },
];
const LIVE_SHELL_IDS = ['c1', 'c3', 't2', 'c4', 'c2'];      /* the five plain looks: the phone's SHELLS. A look is the alignment of that scheme (its own table entry) */
const LIVE_IDS = LIVE_SCHEMES.map(function (s) { return s.id; });
const LIVE_BY_ID = {}; LIVE_SCHEMES.forEach(function (s) { LIVE_BY_ID[s.id] = s; });
const LIVE_SHELLS = {}; LIVE_SHELL_IDS.forEach(function (id) { LIVE_SHELLS[id] = LIVE_BY_ID[id]; });
const LIVE_REC = [0, 1, 2, 4, 3, 3];      /* the phone numbers its receivers WR1 WR2 WR3 RB TE; the lab's order is WR1 WR2 WR3 TE RB: phone index -> lab index */
/* ---------- v0.27: ADVANCED = the phone's 41 schemes: the 14 above + the 27 of the phone's DEF43_SRC (src/phone_defs.js, copied verbatim by tools/sync_plays.js), parsed the way the phone's dfParse (df.js v3.07) does.
   A new scheme is ONE list of 11 (p, in the order DL, LB, DB): {r: 'DL' | 'LB' | 'DB', x: yards off the line, dy: yards across from the ball (+ = the strong side, or the field side for "mirror by field") | over: a receiver named by where he stands (S#1, W#2, RB),
   as: null = rushes | {mn: name} man | {bj: name} banjo | {gd: name} green dog (rushes when his man blocks) | {zr: [depth, dy, halfWidth]} an underneath zone from the ball | {dp: [depth, y, halfWidth]} a deep zone at a spot (mirrors as 40 - y)}.
   It has 3 to 7 linemen; the sim fills the slots with the team's 11 defensive starters. hi / w / dbw / lbw come from the BASIC scheme it is "like" (as on the phone); sy = goal line / short yardage only for the random pick. */
const LIVE_FAM = { c3: 'Z', c2: 'Z', t2: 'Z', c4: 'Z', c6: 'Z', c1: 'M', c2m: 'M', c0: 'P', b1: 'P', fz: 'P', six: 'P', sb: 'P', bear: 'B', pv: 'V' };      /* the phone's DC_FAM (dc.js) */
const LIVE_FAKE = ['creep', 'bfire', 'fzdrop', 'sbdrop'], LIVE_KEEP5 = ['firex', 'mug'];      /* phone v3.25 FAKE_BLITZ (the dropping lineman at .55), v3.30 KEEP5 (no TE pickup off the rush) */
function liveParse(src) {
  const out = [];
  src.split(/^### /m).slice(1).forEach(function (blk) {
    const L = blk.split('\n'), h = L[0].match(/^(\w+): (.+)$/), meta = L[1], like = meta.match(/tilt like (\w+)/)[1], o = LIVE_BY_ID[like], names = [], P = [];
    const nm = function (n) { if (names.indexOf(n) < 0) names.push(n); };
    let what = '', best = '', weak = '';
    L.slice(2).forEach(function (ln) {
      if (ln.indexOf('WHAT: ') === 0) { what = ln.slice(6); return; } if (ln.indexOf('BEST: ') === 0) { best = ln.slice(6); return; } if (ln.indexOf('WEAK: ') === 0) { weak = ln.slice(6); return; }
      const m = ln.match(/^(DL|LB|DB) x([\d.]+) (?:dy([+-][\d.]+)|over ([SW]#\d|RB)) : (.+)$/); if (!m) return;
      const j = m[5]; let as = null, q;
      if (j === 'rush') as = null;
      else if ((q = j.match(/^man (\S+)$/))) { as = { mn: q[1] }; nm(q[1]); }
      else if ((q = j.match(/^banjo (\S+)$/))) { as = { bj: q[1] }; nm(q[1]); }
      else if ((q = j.match(/^greendog (\S+)$/))) { as = { gd: q[1] }; nm(q[1]); }
      else if ((q = j.match(/^zone d([\d.]+) dy([+-][\d.]+) w([\d.]+)$/))) as = { zr: [+q[1], +q[2], +q[3]] };
      else if ((q = j.match(/^deep d([\d.]+) y([\d.]+) w([\d.]+)$/))) as = { dp: [+q[1], +q[2], +q[3]] };
      if (m[4]) nm(m[4]);
      P.push(m[4] ? { r: m[1], x: +m[2], over: m[4], as: as } : { r: m[1], x: +m[2], dy: +m[3], as: as });
    });
    const fam = meta.match(/^fam (\w)/)[1];
    out.push({ id: h[1], name: h[2], fam: fam, like: like, nums: (meta.match(/numbers like (\w+)/) || [])[1] || like, mir: /mirror by field/.test(meta) ? 'F' : 'S', sy: /short yardage/.test(meta), nw: 1, names: names, what: what, best: best, weak: weak,
      hi: o.hi, w: o.w, dbw: o.dbw, lbw: o.lbw, p: P });
  });
  return out;
}
const LIVE_ADV_NEW = liveParse(PHONE_DEF43_SRC);
LIVE_ADV_NEW.forEach(function (s) { LIVE_BY_ID[s.id] = s; LIVE_FAM[s.id] = s.fam; });
const LIVE_ADV = LIVE_SCHEMES.concat(LIVE_ADV_NEW), LIVE_ADV_IDS = LIVE_ADV.map(function (s) { return s.id; });
/* the phone's defCtx (df.js) with no hash shift: who is who. R = the five receivers in the PHONE's order (WR1 WR2 WR3 RB TE) as {x, y} with y in phone units, l = the line.
   S#n / W#n = the n-th receiver from the outside on the strong / weak side (the side with more receivers; a tie = the right), RB = a back 4+ yards behind the line. dir = +1 / -1: the way "+dy" points. ix(name) = the phone index of the named receiver. */
function liveCtx(R, l, D, teI) {      /* v0.95: teI (SIM, FRONTS.TE_STRONG): the TE's index in R; on a tie (2x2) the strength is the TE's side, as a front sets to the tight end */
  const by = 20; let rb = -1;
  if (R[3] && l - R[3].x >= 4) rb = 3; else for (let i = 0; i < R.length; i++) if (l - R[i].x >= 4) { rb = i; break; }
  const P = [], N = []; R.forEach(function (r, i) { if (i !== rb) (r.y >= by ? P : N).push(i); });
  const srt = function (a) { return a.sort(function (p, q) { return Math.abs(R[q].y - by) - Math.abs(R[p].y - by) || p - q; }); }; srt(P); srt(N);
  const st = P.length > N.length ? 1 : N.length > P.length ? -1 : (teI !== undefined && R[teI] && teI !== rb ? (R[teI].y >= by ? 1 : -1) : 1), dir = st, S = st > 0 ? P : N, W = st > 0 ? N : P, map = {};      /* no hash: "mirror by field" = by strength */
  const has = function (nm) { if (nm === 'RB') return rb >= 0 ? rb : null; const m = nm.match(/^([SW])#(\d)$/); if (!m) return null; const v = (m[1] === 'S' ? S : W)[+m[2] - 1]; return v === undefined ? null : v; };
  const nms = (D && D.names) || [];
  nms.forEach(function (nm) { const v = has(nm); if (v !== null) map[nm] = v; });
  const used = Object.keys(map).map(function (k) { return map[k]; });
  const spare = [0, 1, 2, 3, 4].filter(function (i) { return i < R.length && used.indexOf(i) < 0; }).sort(function (p, q) { return ((p === rb) - (q === rb)) || Math.abs(R[q].y - by) - Math.abs(R[p].y - by) || p - q; });
  nms.forEach(function (nm) { if (map[nm] === undefined) map[nm] = spare.length ? spare.shift() : (rb >= 0 ? rb : 3); });
  const ix = function (nm) { if (map[nm] !== undefined) return map[nm]; const v = has(nm); return v !== null ? v : (rb >= 0 ? rb : 3); };
  return { by: by, dir: dir, st: st, rb: rb, S: S, W: W, ix: ix };
}
function liveOf(x) { if (!x) return null; if (LIVE_BY_ID[x]) return x; const u = String(x).toUpperCase(); for (let i = 0; i < LIVE_ADV.length; i++) if (LIVE_ADV[i].name === u) return LIVE_ADV[i].id; return null; }
function liveRushers(sc) { return sc.nw ? sc.p.filter(function (a) { return !a.as; }).length - 4 : sc.lb.concat(sc.db).filter(function (a) { return !a.as; }).length; }      /* v0.27: a new scheme counts its whole list, less the 4 a BASIC front always rushes (green dogs count as cover) */      /* the back-line rushers (the four DL always rush); the TE pickup can pull one off in the sim */
/* how deep a play goes (the phone's playDepth: its furthest route point past the line); the smart call reads it */
function playDepthOf(id) { const pl = PLAY_BY_ID[id]; if (!pl) return 0; let m = 0; playGeom(pl).forEach(function (g) { g.pts.forEach(function (q) { if (q.x > m) m = q.x; }); }); return m; }
/* the phone's defScore: a defense score from the distance to go, the field position and how deep the called play goes */
function liveScore(d, c) {
  let R = 0, M = 0, Z = 0; (d.nw ? d.p : d.lb.concat(d.db)).forEach(function (s) { if (!s.as) R++; else if (s.as.m !== undefined || s.as.mn !== undefined || s.as.bj !== undefined || s.as.gd !== undefined) M++; else Z++; });
  if (d.nw) R -= 4;      /* v0.27: on the BASIC scale (the 4 linemen of a BASIC front are not counted there) */
  const two = d.hi >= 2 ? 1 : 0; let s = 0;
  if (c.togo >= 8) s += 0.8 * two + 0.1 * Z - 1 * R; else if (c.togo <= 3) s += 0.6 * R + 0.3 * M - 0.8 * two;
  if (c.los >= 88) s += 0.4 * M - 0.6 * two + 0.3 * R;
  if (c.depth >= 20) s += 0.7 * two - 0.6 * R; else if (c.depth <= 10) s += 0.4 * M + 0.4 * R;
  return s;
}
/* the scheme and the look of snap number n: the phone's pickDef + pickLook on their OWN seeded stream (game seed + play number + a salt), so the sim's and the game's randomness never move.
   diffK = difficulty - 5. A fixed 20 numbers are drawn every time (so a forced scheme, a random one and a smart one all use the same stream):
   r q u v = the weighted pick, the disguise roll, the opposite-shell roll and the shell choice; a b = the smart-call rolls; then 14 noise numbers (0..1) for the 14 scores.
   ctx = {togo, los, depth} (a game gives it; practice does not, and then the pick is the plain weighted one, as in the phone before a play is called). */
function pickLive(gameSeed, playNo, diffK, forceId, ctx, set) {
  const g = mulberry32((gameSeed ^ Math.imul(playNo + 1, 0xC2B2AE35) ^ 0x1D3F) >>> 0), r = g(), q = g(), u = g(), v = g(), a = g(), b = g(), nz = []; for (let i = 0; i < 14; i++) nz.push(g());
  const adv = set === 'ADVANCED'; if (adv) for (let i = 14; i < LIVE_ADV.length; i++) nz.push(g());      /* v0.27: ADVANCED draws 27 more noise numbers AFTER the 14, so FULL picks are what they were */
  /* ADVANCED: the 41; the two short-yardage fronts (GOAL LINE 6-2, GAP-8) only on 3rd/4th and 2 or less, or inside the 5 (the phone's dfSy); practice (no ctx) never draws them at random */
  const POOL = !adv ? LIVE_SCHEMES : LIVE_ADV.filter(function (s) { return !s.sy || (ctx && ((ctx.down >= 3 && ctx.togo <= 2) || ctx.los >= 95)); });
  const k = diffK || 0;
  let sc = LIVE_BY_ID[forceId] || null;
  if (!sc) {
    let tot = 0; POOL.forEach(function (s) { tot += s.w; }); let x = r * tot; sc = POOL[0];
    for (let i = 0; i < POOL.length; i++) { x -= POOL[i].w; if (x <= 0) { sc = POOL[i]; break; } }      /* pickWeighted */
    if (k !== 0 && ctx) {       /* pickDef: a harder level sometimes takes one of the two best-scoring schemes, an easier one sometimes a bad call */
      const cand = POOL.map(function (d, i) { return { d: d, s: liveScore(d, ctx) + nz[LIVE_ADV.indexOf(d)] * 0.3 }; }).sort(function (p, p2) { return p2.s - p.s; });
      if (k > 0) { if (a < Math.min(0.75, k * 0.15)) sc = cand[b < 0.7 ? 0 : 1].d; }
      else if (a < -k * 0.12) sc = cand[cand.length - 1 - (b < 0.5 ? 1 : 0)].d;
    }
  }
  let look = null;      /* null = he shows his real alignment */
  const rate = Math.max(0.1, Math.min(0.92, CFG.LIVE.DISGUISE + CFG.LIVE.DISG_K * k));
  const rushingBack = sc.nw ? sc.p.some(function (s) { return s.r === 'DB' && !s.as; }) : sc.db.some(function (s) { return !s.as; });      /* a back who rushes is already at linebacker depth: no disguise (SAFETY BLITZ, 46 BEAR) */
  if (!rushingBack && q < rate) {
    const hiOf = function (id) { return LIVE_BY_ID[id].hi >= 2; }, rh = sc.hi >= 2;
    const opp = LIVE_SHELL_IDS.filter(function (id) { return id !== sc.id && hiOf(id) !== rh; }), any = LIVE_SHELL_IDS.filter(function (id) { return id !== sc.id; });
    const list = opp.length && u < CFG.LIVE.DISG_OPP + CFG.LIVE.DISG_OPP_K * k ? opp : any;
    look = list[Math.min(list.length - 1, Math.floor(v * list.length))];
  }
  return { scheme: sc.id, look: look };
}
