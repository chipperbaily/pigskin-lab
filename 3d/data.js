/* data.js - two hand-made teams in the SHARED shape (DATA doc, "Records").
   team {id, nm, cf, dv, ow, lk:{c,d}, cr, rc, ro:[players]}; player {id, nm, ps, sl, rt, ag, pt, xp, st, cr}.
   Ids are 8 base-36 characters generated once (node crypto) and written here; never made at run time.
   sl = order inside the position; the first N per position are the starters (STARTERS below). */
const STARTERS = { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, DL: 4, LB: 3, DB: 4, K: 1 };

function P(id, nm, ps, sl, rt, ag) { return { id, nm, ps, sl, rt, ag, pt: Math.min(10, Math.round((Math.max.apply(null, Object.values(rt)) + 1.5) * 10) / 10), xp: 0, st: 0, cr: [] }; }

const TEAM_A = {
  id: 0, nm: 'HARBOR HAWKS', cf: 0, dv: 0, ow: 'ai', lk: { c: '#2b66ff', d: '#ffffff' }, cr: 0, rc: [0, 0, 0, 0, 0],
  ro: [
    P('dkrgl3p1', 'T. BRANT', 'QB', 0, { arm: 6.4, acc: 6.8 }, 27),
    P('vunlr9xn', 'D. COLE', 'RB', 0, { run: 5.8 }, 25),
    P('1uu216go', 'M. REYES', 'WR', 0, { spd: 6.6, cat: 6.2 }, 24),
    P('wzmen0cz', 'J. OKAFOR', 'WR', 1, { spd: 6.0, cat: 6.5 }, 26),
    P('orsunofk', 'C. LANE', 'WR', 2, { spd: 5.8, cat: 5.6 }, 23),
    P('t585gwfw', 'B. HOLT', 'TE', 0, { spd: 5.2, cat: 5.9 }, 28),
    P('sxd3jvuf', 'R. VOSS', 'OL', 0, { blk: 6.1 }, 29),
    P('55nmhvt5', 'A. PIKE', 'OL', 1, { blk: 5.8 }, 27),
    P('myzj1y0z', 'G. MOSS', 'OL', 2, { blk: 6.4 }, 30),
    P('27isxztg', 'K. DUNN', 'OL', 3, { blk: 5.6 }, 25),
    P('wy21b64p', 'S. ROWE', 'OL', 4, { blk: 6.0 }, 26),
    P('jtj74lyr', 'L. FARR', 'DL', 0, { def: 5.4 }, 27),
    P('x6j4w2e0', 'H. GRAY', 'DL', 1, { def: 5.8 }, 25),
    P('hiqqk7u5', 'P. WEST', 'DL', 2, { def: 5.2 }, 29),
    P('7bb4moi8', 'N. SHAW', 'DL', 3, { def: 5.6 }, 24),
    P('1oil5jx7', 'E. KANE', 'LB', 0, { def: 5.5 }, 26),
    P('hqsbdnbz', 'V. TATE', 'LB', 1, { def: 5.1 }, 28),
    P('eaxd7zne', 'O. BELL', 'LB', 2, { def: 5.3 }, 24),
    P('zltoj0om', 'W. FINN', 'DB', 0, { def: 5.7 }, 25),
    P('pixw06td', 'Z. ARCH', 'DB', 1, { def: 5.4 }, 26),
    P('b3p399ao', 'I. MACK', 'DB', 2, { def: 5.0 }, 27),
    P('kakziy7g', 'Q. DOLE', 'DB', 3, { def: 5.2 }, 23),
    P('g1138uw7', 'F. LUND', 'K', 0, { acc: 6.0, rng: 5.5 }, 31),
  ],
};
const TEAM_B = {
  id: 1, nm: 'RIDGE RAMS', cf: 0, dv: 1, ow: 'ai', lk: { c: '#e23b4a', d: '#1a1a1a' }, cr: 0, rc: [0, 0, 0, 0, 0],
  ro: [
    P('g265iakx', 'C. WADE', 'QB', 0, { arm: 5.4, acc: 5.2 }, 29),
    P('zx2xq5pw', 'M. GRIFF', 'RB', 0, { run: 5.2 }, 24),
    P('u0mptt7p', 'D. SOTO', 'WR', 0, { spd: 5.6, cat: 5.2 }, 25),
    P('eh49j4mf', 'R. PAYNE', 'WR', 1, { spd: 5.2, cat: 5.6 }, 27),
    P('wcbw5r0z', 'T. CROSS', 'WR', 2, { spd: 4.9, cat: 4.8 }, 23),
    P('ydkehcyd', 'B. NASH', 'TE', 0, { spd: 4.7, cat: 5.0 }, 26),
    P('teb7msby', 'J. WELLS', 'OL', 0, { blk: 5.2 }, 30),
    P('ufhzgkw6', 'A. CRUZ', 'OL', 1, { blk: 5.0 }, 28),
    P('0hr0xvix', 'K. BOYD', 'OL', 2, { blk: 5.4 }, 26),
    P('l8on2p5l', 'S. HALE', 'OL', 3, { blk: 4.8 }, 25),
    P('turjx6xq', 'L. KING', 'OL', 4, { blk: 5.1 }, 29),
    P('xyomffc6', 'H. DOYLE', 'DL', 0, { def: 5.0 }, 28),
    P('ypd8wsj7', 'P. MARS', 'DL', 1, { def: 5.2 }, 26),
    P('ujueikcr', 'N. QUINN', 'DL', 2, { def: 4.8 }, 24),
    P('sz3bqoys', 'E. BURKE', 'DL', 3, { def: 5.1 }, 27),
    P('qzjty6e5', 'V. DALE', 'LB', 0, { def: 4.8 }, 25),
    P('saqbmf4d', 'O. FOX', 'LB', 1, { def: 5.0 }, 26),
    P('mvjty8wo', 'W. REED', 'LB', 2, { def: 4.6 }, 23),
    P('nxn3ysq4', 'Z. HUNT', 'DB', 0, { def: 5.2 }, 24),
    P('9sbr98fp', 'I. SLATE', 'DB', 1, { def: 4.9 }, 27),
    P('94j3vdr1', 'Q. PRICE', 'DB', 2, { def: 4.7 }, 25),
    P('c2nlgho9', 'F. NOLAN', 'DB', 3, { def: 5.0 }, 28),
    P('5xb00j24', 'G. ASH', 'K', 0, { acc: 5.0, rng: 5.0 }, 30),
  ],
};

/* the starters of one position, in depth order */
function startersOf(team, ps) {
  return team.ro.filter(function (p) { return p.ps === ps && p.st === 0; })
    .sort(function (a, b) { return a.sl - b.sl; }).slice(0, STARTERS[ps]);
}
function allStarters(team) {
  const out = [];
  Object.keys(STARTERS).forEach(function (ps) { startersOf(team, ps).forEach(function (p) { out.push(p); }); });
  return out;
}
function avg(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
/* DERIVED, never stored (DATA doc: the game's lgRt formula) */
function strength(team) {
  const qb = startersOf(team, 'QB')[0], rb = startersOf(team, 'RB')[0];
  const q = (qb.rt.arm + qb.rt.acc) / 2;
  const rc8 = [];
  startersOf(team, 'WR').concat(startersOf(team, 'TE')).forEach(function (p) { rc8.push(p.rt.spd, p.rt.cat); });
  const rc = avg(rc8);
  const blk = avg(startersOf(team, 'OL').map(function (p) { return p.rt.blk; }));
  const d = [].concat(startersOf(team, 'DL'), startersOf(team, 'LB'), startersOf(team, 'DB')).map(function (p) { return p.rt.def; });
  return { off: (q + rc + rb.rt.run + blk) / 4, def: avg(d) };
}
