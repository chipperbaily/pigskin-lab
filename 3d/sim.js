/* sim.js - the play simulation. NO canvas, DOM, keyboard, gamepad, Math.random or Date.now in here.
   World: yards. x along the field (offense goes +x), y across (0..53.3, left = low y). Fixed step, caller owns the clock.
   Input: actions {t:"SNAP"}, {t:"THROW", target:0..4, kind:"bullet"|"lob"} and (v0.3) {t:"THROW_AT", x, y, kind:"bullet"|"lob"} = a throw to a spot
   (the phone game's throwAt). Both may carry scheme:1|2|3, which only goes into the play record (res.play.thr). target order: WR1, WR2, WR3, TE, RB.
   v0.9 RUN PLAYS: setup({run:true, diffK}) builds the same formation as a handoff to the RB. {t:"SNAP"} starts it, {t:"STEER", x, y} (a field direction, x downfield, any time) steers the runner after the handoff,
   {t:"JUKE"} is the juke. Outcomes RUSH and FUMBLE (a lost fumble). Pass plays do not touch any of this code (same seed = same pass play as v0.8).
   Output: sim.state, sim.drainEvents(), sim.result(). Same seed + same actions = same play. */
function createSim(o) {
  const C = o.config, rng = o.rng, offT = o.teams[0], defT = o.teams[1];
  const spdRt = (d) => { const S = C.BODY && C.BODY.MAN && C.BODY.MAN.SPD_AB; return S && (d.pos === 'DB' || d.pos === 'LB') ? S.WR + S.K * (d.rt.def - S[d.pos]) : d.rt.def; };      /* v0.68 (SIM): speed from a speed rating */
  const defTop = (d) => (C.DEF_SPD_BASE + C.DEF_SPD_PER * spdRt(d)) * C.DEF_BOOST * (C.DEF_POS ? (C.DEF_POS[d.pos] || 1) : 1);      /* v0.28: SIM gives LBs and DL their own top speed (DEF_POS); ARCADE has none = as before */
  const FW = C.FIELD_W, LOS = C.LOS, FMID = FW / 2; let MID = FMID, BDY = 0;      /* v1.44 (SIM, BODY.HASH): MID is the BALL's line across the field (FMID + BDY, BDY = the hash offset); FMID stays the field's middle */
  const state = { phase: 'pre', t: 0, los: LOS, concept: null, defense: null, players: [], targets: [],
    ball: { x: 0, y: 0, height: 0, state: 'held', carrier: null }, outcome: null };
  let events = [], recs = [], defs = [], rushers = [], ols = [], QB = null, banjo = null;
  let ret = null, retInfo = null;      /* v1.53: the interception return (BODY.RET) */
  let recSpec = [], jumpPlan = null, jumpN = 0, fillPlan = null, fillN = 0, spyWant = null, ctlMv = { x: 0, y: 0 }, opts_front = null, runLosY = null, runFirst = null, called = false, isRun = false, runPl = null, runId = null, front = null, diffK = 0, steer = { x: 0, y: 0 }, juke = null, jukeCd = 0, blockers = [], thr = null, thrRec = null, tSack = 0, winner = null, tThrow = null, res = null, wrS = 0, carrier = null, landSpot = null, teamStats = null, yacMan = false, qbm = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const r1 = v => Math.round(v * 10) / 10;
  const r2 = v => Math.round(v * 100) / 100;
  function emit(type, data) { const e = { type: type, t: r2(state.t) }; for (const k in data) e[k] = data[k]; events.push(e); }

  /* ---------- building the play ---------- */
  function mk0(rec, side, role, x, y) {
    return { id: rec.id, nm: rec.nm, side: side, pos: rec.ps, role: role, x: x, y: y, vx: 0, vy: 0,
      facing: side === 'off' ? 0 : Math.PI, rt: rec.rt, mode: 'idle', x0: x, y0: y};
  }
  function mk(rec, side, role, x, y) { const p = mk0(rec, side, role, x, y); if (BD && BD.SIZE) bodyOf(p); return p; }
  /* route shapes: routeShape() in plays.js (RULES 6), shared with the call-sheet diagrams */
  function routePts(type, depth, flip, x0, y0) {
    const RS = C.BODY && C.BODY.ROUTES;      /* v1.42 (SIM, BODY.ROUTES): NFL-shaped short routes (from the v1.41 route check); no key = the shapes of routeShape() */
    if (RS && RS[type]) {
      const R = RS[type], o = (y0 < MID ? -1 : 1) * (flip ? -1 : 1), inn = -o, cy = function (v) { return Math.max(1, Math.min(FW - 1, v)); }, pt = function (dx, dy) { return { x: x0 + dx, y: cy(y0 + dy) }; };
      if (type === 'HITCH') { const D = Math.max(depth, R.MIN); return { pts: [pt(0, 0), pt(D, 0), pt(D - R.BACK, 0)], cont: false }; }
      if (type === 'SLANT') { const S = R.STEM, D = depth; return { pts: [pt(0, 0), pt(S, 0), pt(S + 0.8 * D - 2, inn * 0.5 * D)], cont: true }; }
      if ((type === 'FLAT' || type === 'OUT') && R.SL !== undefined && !flip) {      /* v1.57 (BODY.ROUTES.FLAT / OUT .SL): on the 53-yard field the flat and the out run out to SL yd from the sideline (the phone drew them for 40 yd; NFL flats caught 10.3 yd from it, outs 7.4); never shorter than drawn */
        const room = o < 0 ? y0 - R.SL : (FW - R.SL) - y0, L = Math.max(type === 'FLAT' ? depth : 8, room), sx = type === 'FLAT' ? 1.5 : depth;
        return { pts: [pt(0, 0), pt(sx, 0), pt(sx, o * L)], cont: true }; }
    }
    if (!BDY) return routeShape(type, depth, flip, x0, y0, FW);
    const rs = routeShape(type, depth, flip, x0, y0 - BDY, FW);      /* v1.44: the route's sides come from where he is against the ball, not the field's middle */
    rs.pts = rs.pts.map(function (q) { return { x: q.x, y: Math.max(1, Math.min(FW - 1, q.y + BDY)) }; }); return rs;
  }
  function setRoute(r, spec) { let rt = routePts(spec[0], spec[1], spec[2], r.x0, r.y0);
    const FD = C.BODY && C.BODY.WIDE && C.BODY.WIDE.ON && C.BODY.WIDE.FADE; if (FD && spec[0] === 'GO' && r.wideOut) { const sd = r.y0 < MID ? -1 : 1, sl = sd < 0 ? r.y0 : FW - r.y0;      /* v1.55 (BODY.WIDE.FADE): the outside man's go route fades to FD.SL yd from the sideline by FD.X yd (NFL go routes: caught 5.6 yd from it) */
      if (sl > FD.SL) { const yT = sd < 0 ? FD.SL : FW - FD.SL, D = Math.max(spec[1], FD.X + 2); rt = { pts: [{ x: r.x0, y: r.y0 }, { x: r.x0 + FD.X, y: yT }, { x: r.x0 + D, y: yT }], cont: true }; } }
    setPts(r, rt, spec[0]); }
  function setPts(r, rt, type) {      /* v1.35: the rest of setRoute, also used for a motion man's new path (rt = {pts, cont}) */
    r.route = rt.pts; r.cont = rt.cont; r.rtype = type;
    r.cum = [0];
    for (let i = 1; i < rt.pts.length; i++) r.cum.push(r.cum[i - 1] + dist(rt.pts[i], rt.pts[i - 1]));
    r.total = r.cum[r.cum.length - 1]; r.dist = 0;
    r.cor = null;
    if (C.BODY) { r.cor = []; const B = C.BODY;      /* v0.28 body model: each break of the route and how slow he must be at it */
      for (let i = 1; i < rt.pts.length - 1; i++) { const a = rt.pts[i - 1], b = rt.pts[i], c = rt.pts[i + 1];
        let ang = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x); while (ang > Math.PI) ang -= 2 * Math.PI; while (ang < -Math.PI) ang += 2 * Math.PI; ang = Math.abs(ang);
        if (ang > 0.15) r.cor.push({ at: r.cum[i], v: r.spd * Math.max(B.CUT_MIN, 1 - B.CUT_K * ang) }); } }
    if (C.BODY && C.BODY.DROP && C.BODY.DROP.PROG) { const P0 = C.BODY.DROP.PROG, at = r.cor && r.cor.length ? r.cor[0].at : Math.min(r.total, P0.STEM); const RL0 = C.BODY.REL && C.BODY.REL.ON ? C.BODY.REL : null; r.brkT = r2(at / (P0.SPD_K * (r.spd || 8)) + P0.ACC_T + (r.cor && r.cor.length ? P0.CUT_T : 0) + (RL0 ? RL0.DELAY + RL0.DELAY_RND / 2 + P0.ACC_T * (1 / RL0.ACC_K - 1) * RL0.T_K : 0)); }      /* v1.54: + the release (BODY.REL) */      /* v0.70: when his route breaks (the QB throws on time) */
  }
  let xCap = Infinity;      /* v0.10 two-point try: everything stays inside the back of the end zone (x <= 119) - routes stop there, defenders do not stand outside the field */
  function pathPos(r, d) { const q = pathPos0(r, d); if (q.x > xCap) q.x = xCap; return q; }
  function pathPos0(r, d) {
    const pts = r.route, cum = r.cum;
    if (d >= r.total) {
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      if (!r.cont) return { x: b.x, y: b.y };
      const L = dist(a, b) || 1, ex = d - r.total;
      if (BD && BD.TURN_UP) {      /* v0.76 (SIM): a route that runs on toward the sideline turns up the field TURN_UP yd from it (he does not run in place against the line) */
        const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, lo = BD.TURN_UP, hi = FW - BD.TURN_UP;
        let e1 = ex; if (uy < -1e-6 && b.y + uy * ex < lo) e1 = Math.max(0, (b.y - lo) / -uy); else if (uy > 1e-6 && b.y + uy * ex > hi) e1 = Math.max(0, (hi - b.y) / uy);
        if (e1 < ex) return { x: b.x + ux * e1 + (ex - e1), y: clamp(b.y + uy * e1, 1, FW - 1) };
      }
      return { x: b.x + (b.x - a.x) / L * ex, y: clamp(b.y + (b.y - a.y) / L * ex, 1, FW - 1) };
    }
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const seg = (cum[i] - cum[i - 1]) || 1, u = (d - cum[i - 1]) / seg;
    return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
  }

  function setup(opts) {
    opts = opts || {};
    { const HS = C.BODY && C.BODY.HASH; BDY = HS ? clamp(+opts.bd || 0, -HS.BD, HS.BD) : 0; MID = FMID + BDY; if (HS) state.bd = BDY; else if ('bd' in state) delete state.bd; }      /* v1.44 (SIM, BODY.HASH): the ball's spot across the field: opts.bd yd from the middle, held to the hashes */
    state.concept = opts.concept || (opts.play && playOf(opts.play) ? playOf(opts.play).name : 'SMASH'); state.defense = opts.defense || 'MAN'; state.live = null; called = false; runLosY = null; runFirst = null;
    state.phase = 'pre'; state.t = 0; state.outcome = null;
    state.runPath = null; events = []; thr = null; thrRec = null; tSack = 0; winner = null; tThrow = null; res = null; carrier = null; landSpot = null; retInfo = null; ret = null; if ('ret' in state) delete state.ret;
    teamStats = null; qbHitV = null; batV = null; state.contact = null; state.run = false; state.yac = false; state.scrDrill = false; state.plaster = false; yacMan = false; qbm = { mv: { x: 0, y: 0 }, moved: false, loose: false, pumpT: 0, pumps: 0, look: null, lookT0: 0, pend: null, y0: null, rollT: 0 }; state.qb = { loose: false, pump: 0, look: null, drop: null }; opts_front = opts.front === undefined ? null : opts.front; isRun = !!opts.run; runId = isRun && C.RUNPLAYS[opts.runPlay] ? opts.runPlay : null; runPl = isRun ? C.RUNPLAYS[runId || 'inside'] : null; if (isRun && BD && BD.RUNREAD && BD.RUNREAD.PLAYS && BD.RUNREAD.PLAYS[runId || 'inside']) runPl = Object.assign({}, runPl, BD.RUNREAD.PLAYS[runId || 'inside']);      /* v0.83 (SIM): a run's blocking scheme can be the real one (POWER for off tackle) */ if (runPl && runPl.jet && !(BD && BD.MOTION && BD.MOTION.ON)) { runId = 'outside'; runPl = C.RUNPLAYS.outside; }      /* v1.35: a JET SWEEP needs the motion (BODY.MOTION); without it, it is the outside run */ front = null; diffK = opts.diffK || 0; steer = { x: 0, y: 0 }; juke = null; jukeCd = 0; blockers = [];
    const S = (ps) => startersOf(offT, ps), D = (ps) => startersOf(defT, ps);
    const pl = [];
    QB = mk(S('QB')[0], 'off', 'QB', LOS + C.QB_X, MID); pl.push(QB);
    const wr = S('WR'), te = S('TE')[0], rb = S('RB')[0];
    /* v0.12: the receivers line up where the play's specs say (x from the line, y in the phone's 0..40 units + PHONE_Y0); a run uses SMASH's alignment and routes */
    const play = playOf(isRun ? 'SMASH' : (opts.play || state.concept)) || PLAY_BY_ID.smash; state.concept = play.name; state.playId = play.id;
    if (BD && BD.QBT && QB) {      /* v0.70: the QB's type */
      let ty = opts.qbType && BD.QBT[opts.qbType] ? opts.qbType : BD.QBT.FORCE && BD.QBT[BD.QBT.FORCE] ? BD.QBT.FORCE : null;
      if (!ty) { const u = hash01(String(QB.id || QB.nm || 'qb'), 11); let acc0 = 0; ty = BD.QBT.MIX[BD.QBT.MIX.length - 1][0]; for (let i = 0; i < BD.QBT.MIX.length; i++) { acc0 += BD.QBT.MIX[i][1]; if (u < acc0) { ty = BD.QBT.MIX[i][0]; break; } } }
      state.qb.aggr = r2(hash01(String(QB.id || QB.nm || 'qb'), 13));      /* v0.71: how much he likes a shot downfield (0 careful .. 1 gunslinger), the same every game */
      if (BD.QBP && BD.QBP.ON) { let pe = opts.qbPers && BD.QBP.SET[opts.qbPers] ? opts.qbPers : null; if (!pe) { const u = hash01(String(QB.id || QB.nm || 'qb'), 17); let ac = 0; pe = BD.QBP.MIX[BD.QBP.MIX.length - 1][0]; for (let i = 0; i < BD.QBP.MIX.length; i++) { ac += BD.QBP.MIX[i][1]; if (u < ac) { pe = BD.QBP.MIX[i][0]; break; } } } state.qb.pers = pe; }      /* v0.99 step 6: his personality (GUNSLINGER, MANAGER, TIMING, IMPROVISER, PROCESSOR), the same every game; any type can have any one */
      state.qb.type = ty; const T = BD.QBT[ty]; QB.qbt = T; QB.rt = Object.assign({}, QB.rt, { acc: clamp((QB.rt.acc || 5) + T.acc, 1, 10) });
    }
    jumpPlan = opts.jumpPlan || null; jumpN = 0; fillPlan = opts.fillPlan || null; fillN = 0;      /* v1.33: tools/realism/filldata.js forces the first deep defender's fill-or-stay-over-the-top choice on a run */      /* v1.32: tools/realism/jumpdata.js forces one jump-or-hold choice: { val: true|false } at the first chance */
    spyWant = BD && BD.SPY && BD.SPY.ON && !isRun && opts.spy && state.qb && (opts.spy === 'ALWAYS' || state.qb.type === 'SCRAMBLER' || state.qb.type === 'DUAL') ? opts.spy : null; state.spy = null;      /* v1.04 (SIM): a QB spy (opts.spy: 'MOBILE' = only on a SCRAMBLER or DUAL QB, 'ALWAYS'); picked at the first step (spyPick) */
    state.qb.roll = BD && BD.ROLL && BD.ROLL.ON && !isRun && play.qp ? { k: play.qp.k, s: play.qp.s >= 0 ? 1 : -1 } : null;      /* v1.02 (SIM): a called rollout or bootleg moves the QB on a path (qbStep) */
    if (BD && BD.DROP && !isRun) { const dp = BD.DROP[play.cat] || BD.DROP.MIDDLE, rk = BD.RUSH && BD.RUSH.ON && BD.RUSH.DROP_K && BD.RUSH.DROP_K[play.cat] !== undefined ? BD.RUSH.DROP_K[play.cat] : 1; state.qb.drop = { back: dp.back, t: r2(dp.t * rk), ready: r2(dp.t * rk + dp.hitch), steps: dp.steps, kind: play.cat }; }      /* v1.49 (RUSH.DROP_K): the drop takes DROP_K x as long (NFL tracking: a QB is 5.3 yd deep at 1 s, 7.4 yd at 2 s) */      /* v0.67: the drop goes with the play */
    const WD = BD && BD.WIDE && BD.WIDE.ON && !play.custom ? BD.WIDE : null;      /* v1.55 (SIM, BODY.WIDE; #347, NFL 2021 tracking): field width */
    const outMan = function (i) {      /* the widest WR / TE on his side of a SPREAD set (8+ yd from the ball, the next man 2+ yd inside him): not bunch, stack or tight */
      if (i === 3) return false; const q = play.p[i], sd = Math.sign(q.y - 20); if (!sd) return false;
      const mine = [0, 1, 2, 4].filter(function (j) { return Math.sign(play.p[j].y - 20) === sd && play.p[j].t !== 'BLOCK'; }).map(function (j) { return { j: j, d: Math.abs(play.p[j].y - 20) }; }).sort(function (a, b) { return b.d - a.d; });
      return mine.length && mine[0].j === i && mine[0].d >= 8 && !(mine.length > 1 && mine[0].d - mine[1].d < 2);
    };
    const slotMan = function (i) {      /* v1.57 (BODY.WIDE.SLOT): the next man inside the outside man of a spread side (2+ yd inside him, not stacked on the next) */
      if (i === 3) return false; const q = play.p[i], sd = Math.sign(q.y - 20); if (!sd) return false;
      const mine = [0, 1, 2, 4].filter(function (j) { return Math.sign(play.p[j].y - 20) === sd && play.p[j].t !== 'BLOCK'; }).map(function (j) { return { j: j, d: Math.abs(play.p[j].y - 20) }; }).sort(function (a, b) { return b.d - a.d; });
      return mine.length >= 2 && mine[1].j === i && outMan(mine[0].j) && !(mine.length > 2 && mine[1].d - mine[2].d < 2);
    };
    const al = (i) => {
      const q = play.p[i]; let y = q.y;
      if (WD && WD.SLOT && BDY && !isRun && slotMan(i)) return { x: LOS + q.x, y: y + PHONE_Y0 + BDY * (1 - WD.SLOT) };      /* pass plays only (v1.57b: on a run from the right hash the moved slot stood in TOSS's path, #352 check); from a hash the slot keeps most of his place on the field too (NFL slots: 10.9 yd from the ball on the wide side, 5.7 on the short side, 8.7 from the middle) */
      if (WD && WD.SPLIT && BDY && outMan(i)) return { x: LOS + q.x, y: y + PHONE_Y0 + BDY * (1 - WD.SPLIT), wide: true };      /* from a hash the outside man keeps his place on the field (the NFL's widest man is about 10.5 yd from the sideline wherever the ball is), not his split from the ball */
      if (i === 4 && C.TE_IN && q.x >= -1.5 && Math.abs(q.y - 20) <= 10 && Math.abs(q.y - 20) > C.TE_IN) y = 20 + Math.sign(q.y - 20) * C.TE_IN;      /* v0.28 SIM: an inline TE (on the line, within 10 yd of the ball) is pulled in tight to the tackle */
      return { x: LOS + q.x, y: y + PHONE_Y0 + BDY };
    };
    const wr1 = mk(wr[0], 'off', 'WR1', al(0).x, al(0).y);
    const wr2 = mk(wr[1], 'off', 'WR2', al(1).x, al(1).y);
    const wr3 = mk(wr[2], 'off', 'WR3', al(2).x, al(2).y);
    const teP = mk(te, 'off', 'TE', al(4).x, al(4).y);
    const rbP = mk(rb, 'off', 'RB', al(3).x, al(3).y);
    recs = [wr1, wr2, wr3, teP, rbP];
    if (WD) { wr1.wideOut = outMan(0); wr2.wideOut = outMan(1); wr3.wideOut = outMan(2); teP.wideOut = outMan(4); }      /* v1.55: the outside man of a spread side (his go route fades, BODY.WIDE.FADE) */
    if (BDY) {      /* v1.44: from a hash the short side is squeezed: no receiver closer than HASH.EDGE yd to the sideline, and HASH.GAP yd between them (the phone's rule, v3.06) */
      const HS = C.BODY.HASH, sd = BDY < 0 ? -1 : 1, edge = sd < 0 ? HS.EDGE : FW - HS.EDGE;
      const sq = recs.filter(function (r) { return r.pos !== 'RB' && Math.sign(r.y - MID) === sd; }).sort(function (a, b) { return sd * (b.y - a.y); });
      let lim = edge; sq.forEach(function (r) { if (sd * (r.y - lim) > 0) { r.y = r.y0 = lim; if (r.h) r.h = [{ x: r.x, y: r.y }]; } lim = r.y - sd * HS.GAP; });
    }
    const spdOf = (p) => p.pos === 'RB' ? C.RB_SPD_BASE + C.RB_SPD_PER * p.rt.run
      : (C.WR_SPD_BASE + C.WR_SPD_PER * p.rt.spd) * (p.pos === 'TE' ? C.TE_SPD_MULT : 1);
    recs.forEach(function (r) { r.spd = spdOf(r); r.cat = r.pos === 'RB' ? r.rt.run : r.rt.cat; r.mode = 'route'; r.h = [{ x: r.x, y: r.y }]; pl.push(r); });
    const map = [0, 1, 2, 4, 3]; /* play order WR1 WR2 WR3 RB TE -> recs order */
    recSpec = []; play.p.forEach(function (s, i) { setRoute(recs[map[i]], [s.t, s.d, s.f]); recSpec[map[i]] = [s.t, s.d, s.f]; });      /* v1.36: recSpec keeps each receiver's route call (a STACK motion re-draws his route from his new spot) */
    ols = S('OL').map(function (p, i) { const o2 = mk(p, 'off', 'OL' + (i + 1), LOS + C.OL_X, MID + C.OL_Y[i]); o2.mode = 'block'; pl.push(o2); return o2; });
    wrS = avg([wr1.spd, wr2.spd, wr3.spd, teP.spd]);
    /* defense */
    banjo = null;
    const calledRun = !!(isRun && BD && BD.FRONTS && BD.FRONTS.ON && BD.FRONTS.CALLED && opts.live && LIVE_BY_ID[opts.live.scheme]);      /* v0.95 (SIM) RUNS AGAINST THE CALLED DEFENSE: a run lines up in the scheme that was called (its own alignment, not the disguise look), 3-man fronts, bear and goal-line fronts and blitzes included; setupRun gives each man his run job from where he stands */
    const advSc = (!isRun || calledRun) && opts.live && LIVE_BY_ID[opts.live.scheme] && LIVE_BY_ID[opts.live.scheme].nw ? LIVE_BY_ID[opts.live.scheme] : null;
    if (advSc) advDefense(advSc, !isRun && LIVE_SHELLS[opts.live.look] ? opts.live.look : null, D, pl, rbP, teP, !!opts.two); else {
    const dl = D('DL'), lb = D('LB'), db = D('DB');
    rushers = dl.map(function (p, i) { const d = mk(p, 'def', 'DL' + (i + 1), LOS + C.DL_X, MID + C.DL_Y[i]); d.mode = 'rush'; pl.push(d); return d; });
    const isMan = state.defense === 'MAN', Y0 = C.FIELD_W / 2 - 20 + BDY;
    /* v0.15 (E4) LIVE DEFENSE = FULL: a scheme from LIVE_SCHEMES lines up in its real alignment or in a plain shell (the look) and plays its own assignments; passes only, a run keeps the BASIC front */
    const live = (!isRun || calledRun) && opts.live && LIVE_BY_ID[opts.live.scheme] ? { sc: LIVE_BY_ID[opts.live.scheme], look: !isRun && LIVE_SHELLS[opts.live.look] ? opts.live.look : null } : null;
    const lAl = function (kind, i) {      /* where one defender lines up: the look's alignment (or the scheme's own), the phone's alignDef: x <= 109 (119 on a two-point try), y 1.5..38.5 in the phone's 40-yard units */
      const a = (live.look ? LIVE_BY_ID[live.look] : live.sc)[kind][i].al, py = (a.a !== undefined ? recs[a.a].y - Y0 : a.y);
      return { x: Math.min(LOS + a.x, opts.two ? 119 : 109), y: clamp(py, 1.5, 38.5) + Y0 };
    };
    if (live) { state.live = { scheme: live.sc.id, look: live.look }; if (opts.live.tech) state.live.tech = opts.live.tech; state.defense = live.sc.name + (opts.live.tech === 'press' ? ' PRESS' : opts.live.tech === 'off' ? ' OFF' : ''); }
    const lbs = lb.map(function (p, i) { const a = live ? lAl('lb', i) : null; return mk(p, 'def', 'LB' + (i + 1), a ? a.x : LOS + C.LB_X, a ? a.y : MID + C.LB_Y[i]); });
    const dbs = live ? db.map(function (p, i) { const a = lAl('db', i); return mk(p, 'def', 'DB' + (i + 1), a.x, a.y); }) : isMan ? [
      mk(db[0], 'def', 'DB1', LOS + C.CB_X, wr1.y), mk(db[1], 'def', 'DB2', LOS + C.CB_X, wr2.y),   /* ACROSS(i, 7): level with the receiver, 7 off */
      mk(db[2], 'def', 'DB3', LOS + C.CB_X, wr3.y), mk(db[3], 'def', 'DB4', LOS + C.FS_X, MID)
    ] : [
      mk(db[0], 'def', 'DB1', LOS + C.ZCB_X, 6 + Y0), mk(db[1], 'def', 'DB2', LOS + C.ZCB_X, 34 + Y0),
      mk(db[2], 'def', 'DB3', LOS + C.SS_X, 30 + Y0), mk(db[3], 'def', 'DB4', LOS + C.FS_X, MID)];
    defs = lbs.concat(dbs);
    defs.forEach(function (d) { d.mode = 'cover'; d.spd = wrS; d.spdFull = defTop(d); d.cd = 0; pl.push(d); });
    rushers.forEach(function (d) { d.spd = wrS; d.spdFull = defTop(d); d.cd = 0; });
    const zone = (depth, zy, hw, lv) => ({ type: 'zone', depth: depth, zy: zy + Y0 - (depth >= C.ZONE_DEEP_DEPTH ? BDY : 0), hw: hw, deep: depth >= C.ZONE_DEEP_DEPTH, live: !!lv }); /* zy in phone units (0..40); lv = the phone's own zoneStep (a FULL scheme) */
    const man = (r, lbOnTe) => ({ type: 'man', r: r, slow: lbOnTe ? C.LB_ON_TE : 1 });
    if (live) {      /* v0.15.1: the real DEFD entry's assignments: null = rushes, {m: i} = man on receiver i (the phone's numbering, mapped to the lab's), {z: [depth, y, halfWidth]} = a zone */
      const asg = function (d, e) { const a = e.as; d.cov = !a ? { type: 'rush' } : a.m !== undefined ? man(LIVE_REC[a.m]) : zone(a.z[0], a.z[1], a.z[2], true); };
      lbs.forEach(function (d, i) { asg(d, live.sc.lb[i]); }); dbs.forEach(function (d, i) { asg(d, live.sc.db[i]); });
    } else if (isMan) { /* DEFENSE "Cover 1 man": DB 1-3 man on WR 1-3, an LB man on the RB, one deep middle safety, two hook LBs */
      dbs[0].cov = man(0); dbs[1].cov = man(1); dbs[2].cov = man(2); dbs[3].cov = zone(18, 20, 15);
      lbs[0].cov = man(4); lbs[1].cov = zone(9, 15.5, 6.75); lbs[2].cov = zone(9, 24.5, 6.75);
    } else { /* DEFENSE "Cover 3": deep thirds, two flats, two hooks (centres are the base shell's: LB y 11/20/26, DB y 6/34/30) */
      dbs[0].cov = zone(18, 6.7, 6.75); dbs[1].cov = zone(18, 33.3, 6.75); dbs[3].cov = zone(18, 20, 6.75);
      lbs[0].cov = zone(5, 8, 6.75); dbs[2].cov = zone(5, 31.5, 6.75); lbs[1].cov = zone(10, 15.5, 6); lbs[2].cov = zone(10, 24.5, 6);
    }
    /* v1.46 / v1.62 assignDef(): nobody on the RB -> the nearest LB covers him; nobody on the TE -> the nearest zone LB covers him (x .9) */
    const near = (list, r) => { let b = null, bd = 1e9; list.forEach(function (d) { const q = Math.hypot(d.x - r.x, d.y - r.y); if (q < bd) { bd = q; b = d; } }); return b; };
    const onRec = (k) => defs.some(function (d) { return d.cov && d.cov.type === 'man' && d.cov.r === k; });
    /* v0.2: with two LBs tied at the snap the old pick (first LB) left the RB's flat route uncovered; pick the LB nearest where the RB will be (PICKUP_LOOK s down his route) */
    const lbc = lbs;
    const rbAim = C.PICKUP_LOOK > 0 ? pathPos(rbP, rbP.spd * C.PICKUP_LOOK) : rbP;
    if (live) {      /* v0.15.1: the phone's assignDef, as written (v1.46 RB, v1.62 TE): by distance across the field (|y|) at the snap, in the look the defense shows */
      const pureZ = CV && CV.ZONE_NO_MAN && !defs.some(function (d) { return d.cov && d.cov.type === 'man'; });      /* v0.52 (SIM): a pure zone keeps its zones: the pattern-match rules pick up the RB and the TE */
      const zoneLb = () => pureZ ? [] : lbs.filter(function (l) { return l.cov.type === 'zone' && !(CV && l.cov.deep); }), byY = (list, r) => { let b = null, bd = 99; list.forEach(function (d) { const q = Math.abs(d.y - r.y); if (q < bd) { bd = q; b = d; } }); return b; };
      if (!onRec(4)) { const d = byY(zoneLb(), rbP); if (d) d.cov = man(4); }      /* nobody on the RB: the nearest zone LB drops his zone and covers him */
      if (!onRec(3)) {      /* nobody on the TE: the nearest zone LB covers him; with none left, the nearest blitzing LB comes off the rush while 5 or more still rush */
        const d = byY(zoneLb(), teP);
        if (d) d.cov = man(3, true);
        else { const bl = byY(lbs.filter(function (l) { return l.cov.type === 'rush'; }), teP), nr = 4 + defs.filter(function (q) { return q.cov.type === 'rush'; }).length; if (bl && nr >= 5) bl.cov = man(3, true); }
      }
    } else if (!onRec(4)) { const d = near(lbc, rbAim); if (d) d.cov = man(4); }
    else if (C.PICKUP_LOOK > 0) { /* man scheme: the LB nearest the RB's route takes him and the LB who had him takes that LB's zone */
      const m = defs.filter(function (d) { return d.cov && d.cov.type === 'man' && d.cov.r === 4; })[0], d = near(lbc, rbAim);
      if (m && d && d !== m && d.cov.type === 'zone') { const z = d.cov; d.cov = m.cov; m.cov = z; }
    }
    if (!live && !onRec(3)) { const d = near(lbs.filter(function (l) { return l.cov.type === 'zone'; }), teP); if (d) d.cov = man(3, true); }
    if (live) {      /* the blitzers leave the coverage list and join the pass rush (the four DL stay first in it) */
      const bl = defs.filter(function (d) { return d.cov.type === 'rush'; });
      defs = defs.filter(function (d) { return d.cov.type !== 'rush'; });
      bl.forEach(function (d) { d.mode = 'rush'; d.cov = null; rushers.push(d); });
    }
    }      /* v0.27: end of the BASIC / FULL defense (an ADVANCED scheme is advDefense) */
    pl.forEach(function (p) { p.stat = {}; });
    if (CV && state.live && !isRun) {      /* v0.37 Stage 3: no deep help (0 BLITZ, BEAR...): the man corners press at the line */
      const lsc = LIVE_BY_ID[state.live.scheme];
      const TQ = BD && BD.TECH && !(BD.LOOK && BD.LOOK.ON) ? state.live.tech : null;      /* v1.50: with BODY.LOOK the call is a lean (lookSet), not every corner */      /* v1.31 (SIM, BODY.TECH): the coordinator's technique: 'press' = every man corner on the line, hands on his man, whatever the help; 'off' = they start TECH.OFF_ADD yd deeper and never press */
      if (TQ === 'press') defs.forEach(function (d) { if (d.cov && d.cov.type === 'man' && d.pos === 'DB') { const r = recs[d.cov.r]; if (r && r.x - LOS < 1.5) { d.x = d.x0 = LOS + CV.PRESS_X; d.y = d.y0 = r.y; d.press = true; } } });
      else if (TQ === 'off') defs.forEach(function (d) { if (d.cov && d.cov.type === 'man' && d.pos === 'DB') { d.x = d.x0 = Math.max(d.x0, LOS + C.MAN_CUSHION) + BD.TECH.OFF_ADD; if (BD.TECH.OFF_OVER) d.offOver = BD.TECH.OFF_OVER; } });      /* v1.34: and he keeps that extra cushion all the way (TECH.OFF_OVER yd more over the top in manStep): off coverage gives the short stuff to stay on top */
      else if (lsc && lsc.hi === 0) defs.forEach(function (d) { if (d.cov && d.cov.type === 'man' && d.pos === 'DB' && d.x - LOS <= CV.PRESS_FROM) { d.x = d.x0 = LOS + CV.PRESS_X; d.press = true; } });
    }
    if (BD && BD.LOOK && BD.LOOK.ON && CV && state.live && !isRun) lookSet(BD.LOOK);      /* v1.50 (SIM, BODY.LOOK): each corner's own look (press or off, inside or outside shade), drawn from NFL shares and the team's personality */
    if ('flip' in state) delete state.flip;
    if (isRun && opts.flip && runPl && C.BODY && C.BODY.HASH) {      /* v1.45 (SIM, BODY.HASH; bulletin #319): a run the other way: the whole play mirrored across the ball (players, zones, hole and mesh). Deep zones mirror across the field's middle (they stay with the field) */
      const ms0 = runPl.mesh || C.RUN.MESH; mirrorPlay(pl);
      runPl = Object.assign({}, runPl, { hole: [runPl.hole[0], -runPl.hole[1]], mesh: [ms0[0], -ms0[1]] }); state.flip = true;
    }
    if ('motion' in state) delete state.motion;
    if (BD && BD.MOTION && BD.MOTION.ON && !isRun && opts.motion && opts.motion.kind && BD.MOTION[opts.motion.kind]) motionSet(opts.motion, BD.MOTION);      /* v1.35 (SIM, BODY.MOTION): pre-snap motion (no motion asked = nothing changes) */
    if (!isRun && opts.flip && C.BODY && C.BODY.HASH) { mirrorPlay(pl); state.flip = true; }
    if (BDY && C.BODY.HASH.FB) fieldBoundary(C.BODY.HASH.FB);      /* v1.48 (#321): from a hash the defense plays the two sides differently */      /* v1.46 (#320): a pass play the other way (its formation, routes, motion and rollout mirrored across the ball) */
    state.players = pl; state.targets = recs.map(function (r) { return r.id; });
    state.ball.state = 'held'; state.ball.carrier = null; state.ball.x = QB.x; state.ball.y = QB.y; state.ball.height = 1.2;
    teamStats = { off: strength(offT), def: strength(defT) };
    if (isRun) setupRun();
    xCap = opts.two ? 119 : Infinity;
    if (opts.two) pl.forEach(function (p) { if (p.x > xCap) p.x = xCap; if (p.x0 > xCap) p.x0 = xCap; if (p.h && p.h[0] && p.h[0].x > xCap) p.h[0].x = xCap; });
  }

  /* ---------- v1.35 (SIM, BODY.MOTION) PRE-SNAP MOTION ----------
     The play's own spot for the receiver (D) is where the motion takes him; the defense has lined up against that (it saw the motion).
     ACROSS: he starts on the other side (mirrored) and is set at D at the snap.  SHORT: he starts SHORT.DY yd wider and comes in to D, set.
     JET: he starts mirrored and the ball is snapped as he passes in front of the QB at full speed; his route becomes a flat to D's side.
     The defense: a man defender on him TRAVELS with him (the tell: MAN). He arrives a step behind (TRAIL yd on the side he came from), and
     may lose a step (BUST, by his rating). On a jet he is still chasing at the snap, LAG yd behind. Zone defenders don't travel; they slide
     over a little (the tell: ZONE); on a jet they haven't finished sliding (ZLAG). state.motion keeps where everyone was (for drawing the
     motion before the snap) and the tell. */
  /* v1.45/1.46 (SIM, BODY.HASH): the whole play mirrored across the ball: players (spots, paths, speeds, routes), zones (deep ones across the field's middle) */
  /* v1.48 (SIM, BODY.HASH.FB; bulletin #321) FIELD AND BOUNDARY. With the ball on a hash, the corner on the short side (the boundary) lines up FB.BX yd
     tighter and, in a flat zone, sits FB.BZ yd shallower (the sideline helps him); the corner on the wide side (the field) lines up FB.FX yd deeper.
     In cover 3 the deep middle safety's spot moves FB.ROT yd toward the field. Corners = DB1 and DB2. */
  function fieldBoundary(FB) {
    const sd = Math.sign(BDY);
    defs.forEach(function (d) {
      if (d.role !== 'DB1' && d.role !== 'DB2') return;
      const bnd = Math.sign(d.y - MID) === sd;
      if (bnd) { d.x = d.x0 = Math.max(LOS + 1, d.x - FB.BX); if (d.cov && d.cov.type === 'zone' && !d.cov.deep) d.cov = Object.assign({}, d.cov, { depth: Math.max(2, d.cov.depth - FB.BZ) }); }
      else d.x = d.x0 = d.x + FB.FX;
      if (d.h) d.h = [{ x: d.x, y: d.y }];
    });
    if (state.live && state.live.scheme === 'c3') defs.forEach(function (d) { if (d.cov && d.cov.type === 'zone' && d.cov.deep && Math.abs(d.cov.zy - FMID) < 3) d.cov = Object.assign({}, d.cov, { zy: d.cov.zy - sd * FB.ROT }); });
  }
  function mirrorPlay(pl) {
    const my = function (y) { return 2 * MID - y; }, mp = function (q) { return { x: q.x, y: my(q.y) }; };
    pl.forEach(function (p) { p.y = my(p.y); if (p.y0 !== undefined) p.y0 = my(p.y0); if (p.h) p.h = p.h.map(mp); if (p.vy) p.vy = -p.vy; if (p.route) p.route = p.route.map(mp);
      if (p.cov && p.cov.zy !== undefined) p.cov = Object.assign({}, p.cov, { zy: p.cov.deep ? 2 * FMID - p.cov.zy : my(p.cov.zy) }); });
    if (state.qb.roll) state.qb.roll = Object.assign({}, state.qb.roll, { s: -state.qb.roll.s });
    const m = state.motion; if (m) { const r = function (q) { return { x: q.x, y: r2(my(q.y)) }; }; m.dir = -m.dir; m.from = r(m.from); m.at = r(m.at); m.spot = r(m.spot); m.pre = m.pre.map(function (q) { return { role: q.role, x: q.x, y: r2(my(q.y)) }; }); if (m.path) m.path = m.path.map(r); }
  }
  function motionSet(m, MO, jr) {      /* jr: a JET SWEEP (the run play): he goes toward the run's side (-y) and keeps no route */
    const k = m.r !== undefined ? m.r : 2, r = recs[k]; if (!r || (!jr && r.rtype === 'BLOCK') || r.pos === 'RB') return;
    const kind = m.kind, D = { x: r.x, y: jr ? MID + (Math.sign(jr.hole[1]) || -1) * Math.max(Math.abs(r.y - MID), MO.MIN_DY + 3) : r.y }, out = Math.sign(D.y - MID) || 1;
    const J = MO.JET, cy = function (y) { return clamp(y, 1.5, FW - 1.5); };
    let S = null, dir = 0, N = { x: D.x, y: D.y }, v = 0, path = null;
    if (kind === 'ORBIT') {      /* v1.36: he loops in behind the QB and is snapped heading back out: a swing to the flat on his own side, on the run */
      const O = MO.ORBIT, qx = LOS + C.QB_X; S = { x: D.x, y: D.y }; dir = out; N = { x: qx - O.BACK, y: MID - out * O.PAST }; v = r.spd * O.V;
      path = [S, { x: qx + 1.2, y: MID - out * 2.5 }, { x: qx - O.BACK - 0.4, y: MID - out * 4 }, N];
      setPts(r, { pts: [{ x: N.x, y: N.y }, { x: qx + 1.5, y: cy(MID + out * 7) }, { x: LOS - 0.5, y: cy(MID + out * 12) }, { x: LOS + 3, y: cy(MID + out * 14) }], cont: true }, 'SWING');
      r.x = r.x0 = N.x; r.y = r.y0 = N.y; r.vx = 0; r.vy = dir * v; r.h = [{ x: r.x, y: r.y }];
    } else if (kind === 'STACK') {      /* v1.36: he comes in and lines up right behind the next receiver out on his side (off the line: nobody can jam him); his own route, from there */
      const ST = MO.STACK, P = recs.filter(function (q, i) { return i !== k && q.pos !== 'RB' && q.rtype !== 'BLOCK' && Math.sign(q.y - MID) === out && Math.abs(q.y - MID) > Math.abs(D.y - MID); })
        .sort(function (a, b) { return Math.abs(a.y - D.y) - Math.abs(b.y - D.y); })[0];
      if (!P || !recSpec[k]) return;
      S = { x: D.x, y: D.y }; N = { x: LOS - ST.BACK, y: P.y - out * ST.IN }; if (Math.abs(N.y - D.y) < 2) return; dir = Math.sign(N.y - D.y);
      r.x = r.x0 = N.x; r.y = r.y0 = N.y; setRoute(r, recSpec[k]); r.h = [{ x: r.x, y: r.y }];
    } else {
    S = kind === 'SHORT' ? { x: D.x, y: clamp(D.y + out * MO.SHORT.DY, 1.5, FW - 1.5) } : { x: D.x, y: clamp(2 * MID - D.y, 2, FW - 2) };
    if (Math.abs(S.y - D.y) < MO.MIN_DY) return;
    dir = Math.sign(D.y - S.y);
    if (kind === 'JET') {
      N = { x: LOS + (jr && jr.jetX !== undefined ? jr.jetX : J.X), y: MID - dir * J.PAST }; v = r.spd * J.V;
      if (jr) { r.x = r.x0 = N.x; r.y = r.y0 = N.y; r.vx = 0; r.vy = dir * v; r.h = [{ x: r.x, y: r.y }]; r.route = null; }
      else {
      const fy = clamp(D.y, 1.5, FW - 1.5);
      setPts(r, { pts: [{ x: N.x, y: N.y }, { x: LOS + J.FLAT_X, y: fy }, { x: LOS + J.FLAT_X + 4, y: clamp(fy + dir * 3, 1.5, FW - 1.5) }], cont: true }, 'JET');
      r.x = r.x0 = N.x; r.y = r.y0 = N.y; r.vx = 0; r.vy = dir * v; r.h = [{ x: r.x, y: r.y }];
      }
    }
    }
    const pre = [{ role: r.role, x: S.x, y: S.y }];
    const trav = defs.filter(function (d) { return d.cov && d.cov.type === 'man' && d.cov.r === k; });
    const BU = MO.BUMP, bump = !!(BU && trav.length && BU.KINDS.indexOf(kind) >= 0 && rng() < BU.P);      /* v1.38 BUMP: a man defense switches who it has instead of running across with him: no one travels (the tell reads ZONE), and the men on that side are a beat slower (BU.T) while they sort it out */
    if (bump) defs.forEach(function (d) { if (d.cov && d.cov.type === 'man' && Math.sign(d.y - MID) === Math.sign(N.y - MID)) d.motDelay = (d.motDelay || 0) + BU.T; });
    trav.forEach(function (d) {
      pre.push(bump ? { role: d.role, x: d.x, y: d.y } : { role: d.role, x: d.x, y: clamp(d.y + (S.y - D.y), 1, FW - 1) });      /* before the motion he was over the receiver's first spot */
      if (kind === 'JET') { d.press = false; d.x = d.x0 = Math.max(LOS + J.DEF_X, Math.min(d.x, LOS + J.DEF_X + 2)); d.y = d.y0 = clamp(N.y - dir * J.LAG, 1, FW - 1); d.vx = 0; d.vy = dir * J.DEF_V; d.motReact = J.REACT; }
      else if (kind === 'ORBIT') { const O = MO.ORBIT; d.press = false; d.x = d.x0 = LOS + O.DEF_X; d.y = d.y0 = clamp(N.y - dir * O.LAG, 1, FW - 1); d.vx = 0; d.vy = dir * O.DEF_V; d.motReact = J.REACT; }      /* he chased him through the box and back */
      else if (kind === 'STACK') { d.press = false; d.y = d.y0 = clamp(d.y + (N.y - D.y), 1, FW - 1); d.x = d.x0 = Math.max(d.x, LOS + MO.STACK.DEF_X); }      /* he goes with him; an off-the-line man can't be pressed */
      else if (!d.press) { d.y = d.y0 = clamp(d.y - dir * MO.TRAIL, 1, FW - 1); }
      const pb = clamp(MO.BUST[0] - MO.BUST[1] * (((d.rt && d.rt.def) || 5) - 5), 0, MO.BUST_MAX);
      d.motDelay = (d.motDelay || 0) + (MO.MOVE_T || 0) + (rng() < pb ? MO.BUST_T : 0);      /* he just got there: a beat to reset, more if he lost a step */
    });
    defs.forEach(function (d) {
      if (!d.cov || d.cov.type !== 'zone') return;
      const sl = kind === 'SHORT' || kind === 'STACK' ? MO.ZSLIDE / 3 : kind === 'ORBIT' ? MO.ZSLIDE / 2 : MO.ZSLIDE;
      if (kind === 'ORBIT') { d.y = d.y0 = clamp(d.y + dir * MO.ORBIT.ZLAG, 1, FW - 1); }      /* they slid with him toward the far side and are late coming back */
      if (kind === 'JET') { d.y = d.y0 = clamp(d.y - dir * J.ZLAG, 1, FW - 1); }
      pre.push({ role: d.role, x: d.x, y: clamp(d.y - dir * sl, 1, FW - 1) });      /* they slid over with him */
    });
    state.motion = { r: k, role: r.role, kind: kind, dir: dir, from: { x: r2(S.x), y: r2(S.y) }, at: { x: r2(N.x), y: r2(N.y) }, spot: { x: r2(D.x), y: r2(D.y) },
      tell: trav.length && !bump ? 'MAN' : 'ZONE', truth: trav.length ? 'MAN' : 'ZONE', bumped: bump, traveler: trav.length && !bump ? trav[0].role : null, bust: trav.some(function (d) { return d.motDelay > (MO.MOVE_T || 0) + (bump ? MO.BUMP.T : 0); }), pre: pre.map(function (q) { return { role: q.role, x: r2(q.x), y: r2(q.y) }; }) };
    if (path) state.motion.path = path.map(function (q) { return { x: r2(q.x), y: r2(q.y) }; });      /* the motion man's way there, when it isn't a straight line (ORBIT) */
    emit('MOTION', { kind: kind, r: k, tell: state.motion.tell, truth: state.motion.truth, bumped: bump, traveler: state.motion.traveler, bust: state.motion.bust });
  }
  /* ---------- v0.27 ADVANCED: one of the phone's 27 new schemes (plays.js LIVE_ADV_NEW), lined up and assigned the way the phone's alignDef / assignDef (df.js v3.07-v3.30) do ----------
     The 11 defensive starters fill the scheme's slots (3 to 7 DL): each slot takes a starter of its own position first, then a spare from the next position (DB <- LB <- DL, LB <- DB <- DL, DL <- LB <- DB).
     Coordinates: the phone's y = the lab's y - Y0 (0..40 across); receivers in the phone's order WR1 WR2 WR3 RB TE = recs 0 1 2 4 3 (LIVE_REC). */
  function advDefense(sc, lookId, D, pl, rbP, teP, two) {
    const Y0 = C.FIELD_W / 2 - 20 + BDY, A = C.ADV, xMax = two ? 119 : 109;
    const need = { DL: 0, LB: 0, DB: 0 }; sc.p.forEach(function (s) { need[s.r]++; });
    const pool = { DL: D('DL').concat(backupsOf(defT, 'DL')), LB: D('LB').concat(backupsOf(defT, 'LB')), DB: D('DB').concat(backupsOf(defT, 'DB')) }, take = {};      /* v0.64 (SIM): the backups come after the starters, so a nickel or dime uses real DBs */
    ['DL', 'LB', 'DB'].forEach(function (k) { take[k] = pool[k].splice(0, need[k]); });
    const from = { DL: ['LB', 'DB'], LB: ['DB', 'DL'], DB: ['LB', 'DL'] };
    ['DL', 'LB', 'DB'].forEach(function (k) { from[k].forEach(function (f) { while (take[k].length < need[k] && pool[f].length) take[k].push(pool[f].shift()); }); });
    const R = [0, 1, 2, 4, 3].map(function (i) { return { x: recs[i].x, y: recs[i].y - Y0 }; });      /* phone order, phone units */
    const XR = liveCtx(R, LOS, sc, BD && BD.FRONTS && BD.FRONTS.TE_STRONG ? 4 : undefined);      /* the real scheme: assignments (v0.95: TE_STRONG, a 2x2 sets its strength to the TE) */
    /* where they line up: the look (a plain BASIC shell, paired in list order DL, LB, DB as the phone's alignDef does) or the scheme's own list */
    let spots;
    if (lookId) {
      const lk = LIVE_BY_ID[lookId], fl = C.DL_Y.map(function (o) { return { x: LOS + C.DL_X, y: MID + o - Y0 }; });
      lk.lb.concat(lk.db).forEach(function (e) { const a = e.al; fl.push({ x: LOS + a.x, y: a.a !== undefined ? recs[a.a].y - Y0 : a.y }); });
      spots = fl;
    } else spots = sc.p.map(function (s) { return { x: LOS + s.x, y: s.over ? R[XR.ix(s.over)].y : XR.by + XR.dir * s.dy }; });
    if (C.DL_K && !lookId) { const by = MID - Y0; spots.forEach(function (q) { if (q.x <= LOS + 2 && Math.abs(q.y - by) < 10) q.y = by + (q.y - by) * C.DL_K; }); }      /* v0.28 SIM: the phone's DL squeeze (DL_K .70) for a scheme's own down linemen (the 4-man look uses DL_Y) */
    spots.forEach(function (q) { q.x = Math.min(q.x, xMax); q.y = clamp(q.y, 1.5, 38.5); });
    if (!lookId) for (let it = 0; it < 60; it++) {      /* the phone's sepDef: two on one spot are pushed apart across the field until every pair is 1.52 yd apart */
      let mv = false;
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
        const p = spots[i], q = spots[j], dy = q.y - p.y, d = Math.hypot(q.x - p.x, dy); if (d >= A.SEP) continue; mv = true;
        const g = (A.SEP_GAP - d) / 2 + 0.02, sg = Math.abs(dy) < 1e-6 ? (j % 2 ? 1 : -1) : (dy > 0 ? 1 : -1);
        p.y = clamp(p.y - sg * g, 1.5, 38.5); q.y = clamp(q.y + sg * g, 1.5, 38.5);
      }
      if (!mv) break;
    }
    const dem = function (s) { const a = s.as; return s.r === 'DB' ? (!a ? 0 : a.dp ? 3 : a.mn !== undefined || a.bj !== undefined ? 2 : 1) : s.r === 'DL' ? (!a ? 1 : 0) : 0; };
    const slotOf = {}; if (CV && CV.SLOTS) ['DL', 'LB', 'DB'].forEach(function (k) { sc.p.map(function (s, i) { return { s: s, i: i }; }).filter(function (o) { return o.s.r === k; }).sort(function (a, b) { return dem(b.s) - dem(a.s) || a.i - b.i; }).forEach(function (o, j) { slotOf[o.i] = j; }); });      /* v0.59: his own position's players take the most demanding slots (DB: deep, then man, then zone; DL: rush, then the drop); a fill-in from another position gets what is left */
    const cnt = { DL: 0, LB: 0, DB: 0 }, ros = sc.p.map(function (s, i) { const k = s.r, rec = take[k][slotOf[i] !== undefined ? (cnt[k]++, slotOf[i]) : cnt[k]++]; const d = mk(rec, 'def', k + cnt[k], spots[i].x, spots[i].y + Y0); d.mode = 'cover'; return d; });
    const zone = function (depth, zy, hw) { return { type: 'zone', depth: depth, zy: zy + Y0 - (depth >= C.ZONE_DEEP_DEPTH ? BDY : 0), hw: hw, deep: depth >= C.ZONE_DEEP_DEPTH, live: true }; };
    const man = function (r, lbOnTe) { return { type: 'man', r: r, slow: lbOnTe ? C.LB_ON_TE : 1 }; };
    const lr = function (nm) { return LIVE_REC[XR.ix(nm)]; }, bj = [];
    ros.forEach(function (d, i) {
      const a = sc.p[i].as;
      if (!a) d.cov = { type: 'rush' };
      else if (a.mn !== undefined) d.cov = man(lr(a.mn));
      else if (a.zr) d.cov = zone(a.zr[0], clamp(XR.by + XR.dir * a.zr[1], 2, 38), a.zr[2]);
      else if (a.dp) d.cov = zone(a.dp[0], XR.dir > 0 ? a.dp[1] : 40 - a.dp[1], a.dp[2]);
      else if (a.bj !== undefined) { d.cov = man(lr(a.bj)); bj.push(d); }
      else if (a.gd !== undefined) { const k = lr(a.gd); d.cov = recs[k].rtype === 'BLOCK' ? { type: 'rush' } : man(k); }      /* green dog: rushes when his man blocks */
      if (LIVE_FAKE.indexOf(sc.id) >= 0 && sc.p[i].r === 'DL' && d.cov.type === 'zone') d.dropK = A.DROP_DL;      /* phone v3.25 */
    });
    if (bj.length >= 2) banjo = { d: bj, done: false, by: XR.by + Y0, dir: XR.dir };
    const onRec = function (k) { return ros.some(function (d) { return d.cov.type === 'man' && d.cov.r === k; }); };
    const pureZ = CV && CV.ZONE_NO_MAN && (!ros.some(function (d) { return d.cov && d.cov.type === 'man'; }) || (CV.SLOTS && sc.fam === 'Z'));      /* v0.52 (SIM): as in the FULL path; v0.59: a zone-family scheme with a man-checked corner (MABLE, TITE...) is still a zone: its hook men pick up the back and the tight end */
    const zoneLb = function () { return pureZ ? [] : ros.filter(function (d) { return d.role.indexOf('LB') === 0 && d.cov.type === 'zone' && !(CV && d.cov.deep); }); };
    const byY = function (list, r) { let b = null, bd = 99; list.forEach(function (d) { const q = Math.abs(d.y - r.y); if (q < bd) { bd = q; b = d; } }); return b; };
    if (!onRec(4)) { const d = byY(zoneLb(), rbP); if (d) d.cov = man(4); }      /* v1.46: nobody on the RB: the nearest zone LB */
    if (!onRec(3)) {      /* v1.62: nobody on the TE: the nearest zone LB, else the nearest blitzing LB while 5+ rush (not FIRE X / MUG, v3.30) */
      const d = byY(zoneLb(), teP);
      if (d) d.cov = man(3, true);
      else { const bl = byY(ros.filter(function (l) { return l.role.indexOf('LB') === 0 && l.cov.type === 'rush'; }), teP), nr = ros.filter(function (q) { return q.cov.type === 'rush'; }).length; if (bl && nr >= 5 && LIVE_KEEP5.indexOf(sc.id) < 0) bl.cov = man(3, true); }
    }
    /* v3.09: a receiver nobody is on (no man defender, and his route never enters a zone) gets the nearest underneath zone defender man to man; twice over, in the phone's receiver order */
    const pts = function (r) { const o = [{ x: r.x, y: r.y }]; let a = o[0]; (r.route || []).forEach(function (q) { const n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y))); for (let k = 1; k <= n; k++) o.push({ x: a.x + (q.x - a.x) * k / n, y: a.y + (q.y - a.y) * k / n }); a = q; }); return o; };
    const on = function (k) { const r = recs[k]; return onRec(k) || ros.some(function (d) { const z = d.cov; if (z.type !== 'zone') return false; const dp = z.depth >= A.DEEP_AT, xa = dp ? LOS + z.depth - 9 : LOS + 1, xb = dp ? 1e9 : LOS + z.depth + 4; return pts(r).some(function (p) { return Math.abs(p.y - z.zy) < z.hw && p.x >= xa && p.x <= xb; }); }); };
    if (!pureZ && !(CV && CV.NO_PEEK)) for (let pass = 0; pass < 2; pass++) LIVE_REC.slice(0, 5).forEach(function (k) {      /* v0.58 (SIM): off: it reads each route to the end before the snap; the zones and Stage 3 rules pick up whoever comes into them */
      if (recs[k].rtype === 'BLOCK' || on(k)) return;
      let best = null, bd = 99; ros.forEach(function (d) { if (d.cov.type !== 'zone' || d.cov.depth >= A.DEEP_AT) return; const q = Math.abs(d.y - recs[k].y); if (q < bd) { bd = q; best = d; } });
      if (best) best.cov = man(k);
    });
    rushers = []; defs = [];
    ros.forEach(function (d) { pl.push(d); if (d.cov.type === 'rush') { d.mode = 'rush'; d.cov = null; rushers.push(d); } else defs.push(d); });
    ros.forEach(function (d) { d.spd = wrS; d.spdFull = defTop(d); d.cd = 0; });
    state.live = { scheme: sc.id, look: lookId, man: sc.fam === 'M' }; state.defense = sc.name;
  }
  /* v0.27: the phone's banjoStep (v3.07): at .5 s the banjo group re-matches by where its receivers went: the one who broke farthest OUT goes to the outside defender, the farthest IN to the inside one, the one between to the deepest */
  function banjoStep() {
    const B = banjo; if (!B || B.done || state.t < C.ADV.BANJO_T) return; B.done = true;
    const cs = B.d.filter(function (d) { return d.cov && d.cov.type === 'man'; }); if (cs.length < 2) return;
    const out = function (y) { return B.dir * (y - B.by); };
    const ds = cs.slice().sort(function (a, b) { return b.x0 - a.x0; }), deep = ds[0], rest = ds.slice(1).sort(function (a, b) { return out(b.y0) - out(a.y0); });
    const rr = cs.map(function (d) { return d.cov.r; }).sort(function (a, b) { return out(recs[b].y) - out(recs[a].y); }), mid = rr.length > 2 ? rr.splice(1, rr.length - 2) : [];
    if (cs.length === 2) { rest[0].cov.r = rr[0]; deep.cov.r = rr[rr.length - 1]; return; }
    rest[0].cov.r = rr[0]; rest[1].cov.r = rr[rr.length - 1]; deep.cov.r = mid[0];
  }
  /* v0.25 = phone protT (v3.13/v3.15): linemen plus backs/TE on a BLOCK route near the QB, against the rushers */
  function protT() {
    const bl = recs.filter(function (r) { return r.rtype === 'BLOCK'; });
    const near = bl.some(function (r) { return Math.abs(r.y - QB.y) > C.PROT_SCREEN; }) ? [] : bl.filter(function (r) { return Math.abs(r.y - QB.y) <= C.PROT_NEAR; });
    const P = C.PROT, sp = 5 + near.length - rushers.length;
    return sp < 0 ? P.free : sp === 0 ? P.even : Math.min(P.max, 1 + P.step * (sp - 1));
  }
  /* ---------- actions ---------- */
  function snap() {
    state.phase = 'live'; state.t = 0;
    const olAvg = avg(ols.map(function (p) { return p.rt.blk; })), dlAvg = avg(rushers.slice(0, 4).map(function (p) { return p.rt.def; }));      /* the four DL; a blitz counts through RUSHT instead */
    const noise = (rng() * 2 - 1) * C.RUSH_NOISE;
    tSack = clamp(C.RUSH_BASE + C.RUSH_K * (olAvg - dlAvg) + noise, C.RUSH_MIN, C.RUSH_MAX) * protT() * C.RUSH_SPEED * (C.CROWD || 1);
    let tot = 0; rushers.forEach(function (d) { tot += d.rt.def * d.rt.def; });
    let u = rng() * tot; winner = rushers[rushers.length - 1];
    for (let i = 0; i < rushers.length; i++) { u -= rushers[i].rt.def * rushers[i].rt.def; if (u <= 0) { winner = rushers[i]; break; } }
    rushers.forEach(function (d) { d.f = 0; d.fz = null; });
    recs.forEach(function (r) { r.spd += (rng() * 2 - 1) * C.SPD_NOISE; });
    wrS = avg(recs.slice(0, 4).map(function (r) { return r.spd; }));
    if (CV && CV.ROTATE && state.live && state.live.look) rotateJobs();      /* v0.59 */
    if (CV && CV.SPACE) zoneSpace();      /* v0.59 */
    rushers.concat(defs).forEach(function (d) {
      d.spdFull = defTop(d) * (C.DEF_ROLL[0] + rng() * (C.DEF_ROLL[1] - C.DEF_ROLL[0]));
      d.spd = DS ? d.spdFull : wrS * C.PRE_DEF; d.delay = C.REACT[0] + rng() * (C.REACT[1] - C.REACT[0]);
    });
    if (state.motion) defs.forEach(function (d) { if (d.motDelay) d.delay += d.motDelay; if (d.motReact !== undefined) d.delay = Math.min(d.delay, d.motReact); });      /* v1.35: motion: a busted traveler is a step late; a jet chaser is already running */
    if (PR && !isRun) proInit();
    if (SM && PR && !isRun && SM.CHIP_ADD) chipInit();      /* v0.41 */
    if (CV) defs.forEach(function (d) {      /* v0.37: the press: the corner jams his man (he loses speed off the line) or gets beaten (the corner turns late) */
      if (!d.press || !d.cov || d.cov.type !== 'man') return; const r = recs[d.cov.r]; if (!r) return;
      if (rng() < clamp(CV.JAM[0] + CV.JAM[1] * (d.rt.def - (r.rt.spd || 5)), 0.2, 0.8)) r.jamUntil = CV.JAM_T; else { d.delay += CV.BEAT_T; d.beatT = d.delay; }      /* v0.68: a lost jam still costs the corner his turn (BEAT_T) */
    });
    emit('SNAP', state.live ? { concept: state.concept, defense: state.defense, look: state.live.look, rushers: rushers.length } : { concept: state.concept, defense: state.defense });
  }
  /* v0.35 HOLD TO POWER: a throw may carry power 0..1 (how long its button was held). Speed x (POW_SPD[0] + POW_SPD[1] x power), range x (POW_RNG[0] + POW_RNG[1] x power).
     No power given (bots, keyboard, schemes that do not send it) = the full normal throw, exactly as before. */
  function powK(pw, which) { if (pw === undefined || pw === null) return 1; const P = C.QBM, k = which === 'rng' ? P.POW_RNG : P.POW_SPD; return k[0] + k[1] * clamp(pw, 0, 1); }
  function airSpeed(arm, bullet, fl, pw, d) {
    const v = (C.ARM_BASE + C.ARM_PER * arm) * (bullet ? C.BULLET_MULT : C.LOB_MULT) * C.THROW_K * (1 - C.FLOAT_SLOW * fl) * powK(pw, 'spd');
    const K = BD && BD.BALLV && BD.BALLV.ON ? BD.BALLV : null; if (!K || d === undefined) return v;      /* v1.62 (BODY.BALLV; NFL 2023 tracking): the ball's average speed over its path, by how far it goes */
    return Math.min(v, K.VMAX * (1 - Math.exp(-d / K.D0)) * ((C.ARM_BASE + C.ARM_PER * arm) / (C.ARM_BASE + C.ARM_PER * 5)) * (bullet ? K.BUL : K.TOUCH) * powK(pw, 'spd'));
  }
  function floatF(x, bullet) { return bullet ? 0 : clamp((x - LOS - C.FLOAT_FROM) / C.FLOAT_SPAN, 0, 1); }
  function ringR(acc, bullet) { return clamp(C.RING_BASE + C.RING_ACC * acc, C.RING_MIN, C.RING_MAX) * (bullet ? C.BULLET_RING : 1); }
  /* auto-lead: where will receiver r be when the ball gets there (no rng; also used by the lab to draw the lead spot) */
  function leadSpot(r, bullet, pw) {
    const arm = QB.rt.arm; let land = { x: r.x, y: r.y }, fl = 0;
    for (let k = 0; k < 4; k++) {
      const d = dist(QB, land), flight = Math.max(C.MIN_FLIGHT, d / airSpeed(arm, bullet, fl, pw, d));
      land = r.scr && !r.scr.keep || r.chip ? { x: r.x + (r.vx || 0) * flight, y: clamp(r.y + (r.vy || 0) * flight, 1, FW - 1) } : pathPos(r, r.dist + (BD && r.mode === 'route' ? routeAhead(r, flight) : r.spd * flight)); if (r.oy !== undefined && !r.scr) { const sm = BD.SMART.SET_MAX, ahead = r.dist + (BD && r.mode === 'route' ? routeAhead(r, flight) : 0) >= r.total && !r.cont; land.y = clamp(land.y + clamp(r.oy + (ahead ? (r.oyv || 0) * flight : 0), -sm, sm), 1, FW - 1); } fl = floatF(land.x, bullet);      /* v0.41: a scramble-drill or chipping man is led along where he is going; a settled man where he sits */      /* v0.28 body: the lead follows his real speed along the route */
    }
    if (BD && BD.CATCH && BD.CATCH.LEAD_FIX) {      /* v0.72 (SIM): a man past the end of his route goes where he is going (the path said he would stop at its end, and many keep running);
                                                     and a QB leads him inside the field, never out of bounds */
      const LF = BD.CATCH.LEAD_FIX;
      if (r.route && r.dist >= r.total - 0.1 && (r.cont || !LF.SET) && Math.hypot(r.vx || 0, r.vy || 0) > 1) {      /* v0.73 (SET): not a man who settles at his route's end (curl, hitch: he stops; his last steps back are not where he is going) */
        const d = dist(QB, land), fl = Math.max(C.MIN_FLIGHT, d / airSpeed(arm, bullet, 0, pw, d)); land = { x: r.x + (r.vx || 0) * fl, y: r.y + (r.vy || 0) * fl }; }
      land.y = clamp(land.y, LF.IN_Y, FW - LF.IN_Y);
    }
    return land;
  }
  function maxThrowOf(bullet, pw) { return (C.MAX_THROW_BASE + C.MAX_THROW_PER * QB.rt.arm) * (bullet ? C.BULLET_RANGE : 1) * powK(pw, 'rng'); }
  /* the spot a throw to (x, y) really aims at: inside the field box, then inside the QB's range (v0.3 THROW_AT) */
  function clampSpot(x, y, bullet, margin, pw) {
    const m = margin ? C.OOB_MARGIN + 0.05 : 0, maxT = maxThrowOf(bullet, pw);
    let p = { x: clamp(x, 0, Math.min(C.FIELD_LEN, xCap + 0.5)), y: clamp(y, m, FW - m) };
    const d = dist(QB, p); if (d > maxT) p = { x: QB.x + (p.x - QB.x) / d * maxT, y: QB.y + (p.y - QB.y) / d * maxT };
    return p;
  }
  function throwIt(a) {
    if (state.phase !== 'live' || state.ball.state !== 'held') return;
    const r = recs[a.target]; if (!r) return;
    const bullet = a.kind === 'bullet';
    launch(r, leadSpot(r, bullet, a.power), bullet, a.scheme === undefined ? 1 : a.scheme, false, a.power);
  }
  function throwAt(a) {
    if (state.phase !== 'live' || state.ball.state !== 'held') return;
    if (!(isFinite(a.x) && isFinite(a.y))) return;
    const bullet = a.kind === 'bullet', p = clampSpot(+a.x, +a.y, bullet, false, a.power);
    const PH = a.help && CT && CT.PULL && CT.PULL.ON ? CT.PULL : null;      /* v1.71 (#381, CATCH.PULL): an aimed throw sent with help (NEW's PULL) that lands within R yd of where a receiver will be goes to him */
    if (PH) { let hb = null, hd = PH.R; recs.forEach(function (r) { if (r.rtype === 'BLOCK' && r.mode !== 'route') return; const q = dist(leadSpot(r, bullet, a.power), p); if (q <= hd) { hd = q; hb = r; } }); if (hb) { launch(hb, leadSpot(hb, bullet, a.power), bullet, a.scheme === undefined ? 2 : a.scheme, false, a.power); return; } }
    launch(null, p, bullet, a.scheme === undefined ? 2 : a.scheme, true, a.power);
    if (a.junk && C.BODY && C.BODY.JUNK && thr) thr.junk = true;      /* v1.25 (SIM, BODY.JUNK): a ball thrown away (into the ground at a man's feet, or out of bounds) is thrown so nobody can catch it */
  }
  function launch(r, aim, bullet, scheme, atSpot, pw) {
    const arm = QB.rt.arm, acc = QB.rt.acc;
    const maxT = maxThrowOf(bullet, pw);
    let land = aim, fl = 0, batBy = null, vErr = 0;
    const h0 = CT && CT.HGT ? QB.ht * CT.RELEASE : 1.2, aimH = CT && CT.HGT ? (r ? r.ht * CT.CHEST : 1.35) : CATCH_H;      /* v0.64: release height; aimed at his chest */
    let d0 = dist(QB, land);
    if (d0 > maxT) { land = { x: QB.x + (land.x - QB.x) / d0 * maxT, y: QB.y + (land.y - QB.y) / d0 * maxT }; d0 = maxT; }
    const at = { x: r2(land.x), y: r2(land.y) };
    const qsp = Math.hypot(QB.vx || 0, QB.vy || 0), sg = (C.SCATTER_BASE + (10 - acc) * C.SCATTER_PER) * (0.5 + d0 / C.SCATTER_D0) * (1 + C.QBM.RUN_SCATTER * qsp);      /* v0.33: throwing on the move is less accurate */
    if (CT && CT.ANG) {      /* v0.53 (SIM): an error in direction and in distance (gaussian), growing with the distance, lower accuracy and throwing on the move */
      const mv = 1 + C.QBM.RUN_SCATTER * qsp, gH = function () { return Math.sqrt(-2 * Math.log(1 - rngH() * 0.999999)) * Math.cos(2 * Math.PI * rngH()); }, g = function () { return Math.sqrt(-2 * Math.log(1 - rng() * 0.999999)) * Math.cos(2 * Math.PI * rng()); };
      const a0 = Math.atan2(land.y - QB.y, land.x - QB.x);
      let mk = mv, shortK = 0;
      if (CT.MOVE_BACK !== undefined) {      /* v0.60: the way he moves against the throw, and the rush in his face */
        const ux = Math.cos(a0), uy = Math.sin(a0), va = (QB.vx || 0) * ux + (QB.vy || 0) * uy, vl = Math.abs(-(QB.vx || 0) * uy + (QB.vy || 0) * ux);
        mk = 1 + (CT.MOVE_FWD * Math.max(0, va) + CT.MOVE_SIDE * vl + CT.MOVE_BACK * Math.max(0, -va)) * (QB.qbt ? QB.qbt.move : 1);      /* v0.70: his type */ shortK = CT.BACK_SHORT * Math.max(0, -va);
        let pr = 99, prD = null; rushers.forEach(function (d) { if (!(d.mode === 'rush' || d.mode === 'qbchase')) return; const held = LN && d.mode === 'rush' && d.eng && !(d.lev >= LN.UP_L); const q = held ? (RU && RU.HELD_FIX ? dist(d, QB) * CT.HELD_K : dist(d, QB) / CT.HELD_K) : dist(d, QB);      /* v1.49 (RUSH.HELD_FIX): x, as the v0.72 note says (it divided: a held rusher counted nearer) */ if (q < pr) { pr = q; prD = d; } });      /* v0.72 (SIM): a rusher still held by his block (engaged, not winning) bothers the throw far less, and cannot hit him: he counts as if HELD_K times farther away */
        if (pr < CT.PRESS_R) mk *= 1 + CT.PRESS_K * (1 - pr / CT.PRESS_R);
        if (CT.HIT_R && pr < CT.HIT_R && rng() < CT.HIT_P * (1 - pr / CT.HIT_R + 0.3) / 1.3) { mk *= CT.HIT_K; shortK += CT.HIT_SHORT; emit('QB_HIT', { by: prD ? prD.id : null }); qbHitV = { by: prD ? prD.id : null, until: state.t + 0.4 }; }      /* v0.60: hit as he lets it go: a wounded duck */
      }
      { const TD = BD && BD.THROWD && BD.THROWD.ON ? BD.THROWD : null, ay0 = land.x - LOS; if (TD && ay0 > TD.FROM) mk *= 1 + TD.K * (ay0 - TD.FROM); }      /* v1.65 (BODY.THROWD; NFL 2023): a long ball is harder to place: the miss grows K an air yard past FROM (NFL: with 3-5 yd of room a 20+ yd ball is caught 47%, a 0-9 yd one 88%; the lab's deep balls were caught 73%) */
      const da = g() * (CT.ANG + CT.ANG_PER * (10 - acc)) * mk, eL = g() * (CT.LEN + CT.LEN_PER * (10 - acc)) * mk, lineL = CT.LINE_LEN && CT.HGT && bullet;
      const dl = 1 - shortK + (lineL ? 0 : eL);
      land = { x: QB.x + Math.cos(a0 + da) * d0 * dl, y: QB.y + Math.sin(a0 + da) * d0 * dl };
      if (CT.HGT) vErr = gH() * (CT.ANG + CT.ANG_PER * (10 - acc)) * mk * CT.VERR * (bullet ? 1 : CT.VERR_LOB) * d0;      /* v0.64: the miss up or down */
      if (lineL) { const pk = C.ARC_BULLET_K * d0 + C.ARC_BULLET_C, sl = Math.max(0, 4 * pk / d0 - (aimH - h0) / d0); vErr += eL * d0 * sl * CT.LINE_LEN; }      /* v0.73 (SIM): a bullet is a line: thrown long it goes past him at his spot a little high, short it gets to him low; the miss along the line is a miss in height where he is (the ball's slope there), not a ball that comes down 3 yd past him. Before, a long out route sailed out of bounds */
      if (CT.BAT_R) {      /* v0.60: a rusher in the lane right in front of him can bat it down */
        const L0 = Math.hypot(land.x - QB.x, land.y - QB.y) || 1, ux = (land.x - QB.x) / L0, uy = (land.y - QB.y) / L0;
        for (let i = 0; i < rushers.length; i++) {
          const e = rushers[i]; if (e.mode !== 'rush' && e.mode !== 'qbchase') continue;
          const px = e.x - QB.x, py = e.y - QB.y, along = px * ux + py * uy, off = Math.abs(-px * uy + py * ux);
          if (along < 0.3 || e.x > LOS + CT.BAT_R || off > CT.BAT_LANE) continue;
          if (CT.HGT && along > L0 - 0.5) continue;      /* v0.64: the ball comes down before it gets to him */
          if (CT.HGT) { const u = along / L0, pk = bullet ? C.ARC_BULLET_K * L0 + C.ARC_BULLET_C : C.ARC_K * L0 + C.ARC_C; if (h0 * (1 - u) + aimH * u + pk * 4 * u * (1 - u) > e.top) continue; }      /* v0.64: the ball is over his hands (a lob, a tall QB, a short rusher) */
          if (rng() < (LN ? (e.mode === 'rush' && !(e.lev >= LN.UP_L) ? LN.BAT_UP : LN.BAT_FREE) : clamp(CT.BAT_P + CT.BAT_DEF * ((e.rt && e.rt.def || 5) - 5), 0.05, 0.8)) * (bullet || CT.HGT ? 1 : CT.BAT_LOB) * (1 - off / CT.BAT_LANE * 0.5)) {      /* v0.66: a rusher still in front of his man (not past him) gets his hands up when he sees the throw */ land = { x: e.x + ux * 1.5, y: e.y + uy * 1.5 }; batBy = e; batV = { id: e.id, until: state.t + 0.5 }; emit('BATTED', { defender: e.id }); break; }
        }
      }
    } else land = { x: land.x + (rng() * 2 - 1) * sg, y: land.y + (rng() * 2 - 1) * sg };
    fl = floatF(land.x, bullet);
    const d = dist(QB, land), flight = Math.max(C.MIN_FLIGHT, d / airSpeed(arm, bullet, fl, pw, d));
    const peak = (bullet ? C.ARC_BULLET_K * d + C.ARC_BULLET_C : (C.ARC_K * d + C.ARC_C) * (1 + C.FLOAT_ARC * fl));
    if (atSpot) { let bd = 1e9; r = null; recs.forEach(function (p) { const q = dist(leadSpot(p, bullet, pw), aim); if (q < bd && q <= C.BREAK_NEAR) { bd = q; r = p; } }); } /* THROW_AT: the receiver whose auto-lead spot is nearest the aimed spot (within 10 yd, if any) is the nominal target, as the receiver is for THROW */
    thr = { t0: state.t, flight: flight, from: { x: QB.x, y: QB.y }, to: land, peak: peak, bullet: bullet, rec: r, d: d, at: atSpot, batted: !!batBy };
    if (CT && CT.HGT) { thr.h0 = h0; thr.h1 = Math.max(0, (r ? r.ht * CT.CHEST : aimH) + vErr); thr.ln = {}; }      /* v0.64: where the ball is when it gets there (up and down), and who it passes on the way */
    thrRec = { scheme: scheme, kind: bullet ? 'bullet' : 'lob', at: at, to: r ? r.role : null, rt: r ? r.rtype : null, ay: land ? r2(land.x - state.los) : null, rx: r ? r2(r.x - state.los) : null, brk: r && r.brkT !== undefined ? r2(state.t - r.brkT) : null };      /* v1.41: who and what route (for the by-route numbers) */ if (pw !== undefined && pw !== null) thrRec.power = r2(pw);
    tThrow = state.t; landSpot = land; qbm.look = null; state.qb.look = null;
    state.ball.state = 'air';
    const thE = { target: r ? r.id : null, kind: bullet ? 'bullet' : 'lob', x: r2(land.x), y: r2(land.y), flight: r2(flight) };
    if (BD) { let pr = 99; rushers.concat(defs).forEach(function (q) { if (q.mode === 'rush' || q.mode === 'qbchase' || q.mode === 'pursue') pr = Math.min(pr, dist(q, QB)); }); let rm = 99; if (r) defs.concat(rushers).forEach(function (q) { rm = Math.min(rm, dist(q, r)); }); thE.qbv = r2(Math.hypot(QB.vx || 0, QB.vy || 0)); thE.press = r2(pr); thE.room = r ? r2(rm) : null;
      if (r) { const ri = recs.indexOf(r), mn = defs.concat(rushers).filter(function (q) { return q.cov && q.cov.type === 'man' && q.cov.r === ri; })[0];
        thE.manD = mn ? r2(dist(mn, r)) : null; thE.bust = rm >= 5 ? (mn ? 'MAN' : 'ZONE') : null;      /* v1.01: 5+ yd open: his man lost him, or the zone let him go */
        const cmp = mn || defs.concat(rushers).reduce(function (a, q) { return !a || dist(q, r) < dist(a, r) ? q : a; }, null); if (cmp && r.spd) thE.edge = r2(r.spd - (cmp.spdFull || 0));      /* v1.01: his speed over the man covering him (yd/s) */
      } }      /* v1.00 (SIM): for the pass note: how fast the QB was moving, the nearest rusher, and the target's room (nearest defender) at the throw */
    emit('THROW', thE);
    /* receivers and defenders break to the ball (DESIGN v1.7, v1.32) */
    function brk(list, mode) {
      let best = null, bd = 1e9; const alsoR = CT && CT.RALLY_R && list === defs ? CT.RALLY_R : C.BREAK_ALSO;      /* v0.82 (SIM): every cover man within RALLY_R yd of the spot rallies to the ball (after his own reaction; blind ones later), not only those within 4 yd */
      list.forEach(function (p) { const q = dist(p, land); if (q < bd) { bd = q; best = p; } });
      list.forEach(function (p) { const q = dist(p, land); if (p === best || q <= alsoR) {      /* v0.24 = phone v2.68: the nearest goes at any distance */
        if (mode === 'ball' && CT && p.side === 'def') { p.tb = state.t + catchReact(p, land, flight); if (EY && p.cov && p.cov.type === 'zone' && Math.abs(p.lean || 0) > EY.LATE_FROM && Math.sign(p.lean) !== Math.sign(land.y - p.cov.zy - p.lean)) p.tb += EY.LATE * Math.min(1, Math.abs(p.lean) / EY.LEAN_DEEP); }      /* v0.53: he sees the throw (facing the QB) or reads the receiver (back to the QB) */
        else if (mode === 'ball' && p.cov && p.cov.type === 'man' && land.x - LOS >= C.MAN_BLIND_X) p.tb = state.t + C.MAN_BLIND;
        else if (mode === 'ball' && EY && p.cov && p.cov.type === 'zone' && Math.abs(p.lean || 0) > EY.LATE_FROM && Math.sign(p.lean) !== Math.sign(land.y - p.cov.zy - p.lean)) p.tb = state.t + EY.LATE * Math.min(1, Math.abs(p.lean) / EY.LEAN_DEEP);      /* v0.33: he was leaning with the QB's eyes the other way: he breaks late */
        else p.mode = mode; } });      /* v0.25 = phone v3.19: a man defender is blind to a deep throw for .45 s (he stays in cover) */
    }
    brk(recs, 'ball'); brk(defs, 'ball');
    /* v0.2: "plus any within 4 yd" is ANY defender, so a rusher near the landing spot also breaks to the ball (RULES 4; DEFENSE: "all of them read p.dtrks") */
    rushers.forEach(function (d) { if (d.mode === 'rush' && dist(d, land) <= C.BREAK_ALSO) d.mode = 'ball'; });
    if (thr.rec) thr.rec.mode = 'ball'; /* the target always goes for it */
  }
  /* v1.39 (SIM, BODY.AUD) HOT ROUTE: before the snap, change one receiver's route ({t:'HOT', i: target number 0-4, type: a route, or none = the next in HOT.LIST,
     the last of which is his own route again}). An action, so films keep it. A route a motion gave him (jet, orbit) can be changed too. */
  function hotRoute(a) {
    const H = C.BODY && C.BODY.AUD && C.BODY.AUD.ON ? C.BODY.AUD.HOT : null, r = recs[a.i]; if (!H || !r || r.pos === 'RB' && r.mode === 'pblock') return;
    state.hot = state.hot || {}; const cur = state.hot[r.role] || null, L = H.LIST.concat(['OWN']);
    const type = a.type || L[(L.indexOf(cur || 'OWN') + 1) % L.length];
    if (type === 'OWN') { if (r.hot0) { setPts(r, r.hot0.rt, r.hot0.type); r.mode = r.hot0.mode; } delete state.hot[r.role]; }
    else { if (!r.hot0) r.hot0 = { rt: { pts: r.route ? r.route.slice() : [{ x: r.x, y: r.y }, { x: r.x, y: r.y }], cont: r.cont }, type: r.rtype, mode: r.mode };
      setRoute(r, [type, H.DEPTH[type] || 8, 0]); if (r.mode === 'block' || r.mode === 'pblock' || r.mode === 'idle') r.mode = 'route'; state.hot[r.role] = type; }
    emit('HOT', { role: r.role, route: state.hot[r.role] || 'OWN' });
  }
  function act(a) {
    if (a.t === 'DCTL' || a.t === 'DMOVE' || a.t === 'DSWITCH' || a.t === 'DSPOT') return ctlAct(a);      /* v1.03: PLAY DEFENSE (the lab's YOU PLAY = DEFENSE): the human's defender */
    if (isRun) {                       /* v0.9: a run play only takes SNAP, STEER and JUKE */
      if (a.t === 'SNAP' && state.phase === 'pre') snapRun();
      else if (a.t === 'STEER') { const m = Math.hypot(a.x, a.y); steer = m > 1 ? { x: a.x / m, y: a.y / m } : { x: a.x || 0, y: a.y || 0 }; if (state.yac && m > 0.25) yacMan = true; }
      else if (a.t === 'JUKE') { if (state.yac) yacMan = true; doJuke(); }
      return;
    }
    if ((a.t === 'THROW' || a.t === 'THROW_AT') && state.t < qbm.pumpT) { qbm.pend = a; return; }      /* v0.33: a throw during a pump fake goes as soon as the pump is over */
    if (a.t === 'HOT' && state.phase === 'pre') { hotRoute(a); return; }
    if (a.t === 'SNAP' && state.phase === 'pre') snap();
    else if (a.t === 'THROW') throwIt(a);
    else if (a.t === 'THROW_AT') throwAt(a);
    else if (a.t === 'QBMOVE') { const m = Math.hypot(a.x, a.y); qbm.mv = m > 1 ? { x: a.x / m, y: a.y / m } : { x: a.x || 0, y: a.y || 0 }; if (state.yac && carrier === QB) { steer = qbm.mv; if (m > 0.25) yacMan = true; } }      /* v0.33: the left stick moves the QB */
    else if (a.t === 'LOOK') { if (state.ball.state === 'held') { const tg = a.target === null || a.target === undefined || !recs[a.target] ? null : a.target; if (tg !== qbm.look) { qbm.look = tg; qbm.lookT0 = state.t; state.qb.look = tg; } } }      /* v0.33: holding a receiver's button = the QB stares at him */
    else if (a.t === 'PUMP') doPump(a.target);
    else if (a.t === 'LOOKDIR') { if (state.ball.state === 'held') { const m = Math.hypot(a.x, a.y) || 1; let best = null, bc = 0.5; recs.forEach(function (r, i) { if (r.rtype === 'BLOCK') return; const dx = r.x - QB.x, dy = r.y - QB.y, dd = Math.hypot(dx, dy) || 1, c = (dx * a.x + dy * a.y) / (dd * m); if (c > bc) { bc = c; best = i; } }); if (best !== null && best !== qbm.look) { qbm.look = best; qbm.lookT0 = state.t; state.qb.look = best; } } }      /* v0.34: the right stick points his eyes at the receiver most in that direction */
    else if (a.t === 'STEER' && state.yac) { const m = Math.hypot(a.x, a.y); steer = m > 1 ? { x: a.x / m, y: a.y / m } : { x: a.x || 0, y: a.y || 0 }; if (m > 0.25) yacMan = true; }      /* v0.29: after a catch you steer the catcher */
    else if (a.t === 'JUKE' && state.yac) { yacMan = true; doJuke(); }
  }

  /* ---------- movement ---------- */
  /* ---------- v0.28 STAGE 1, THE BODY MODEL (SIM only; C.BODY is not set in ARCADE, which moves exactly as before) ----------
     A player has a speed and a heading. He gains speed at his acceleration (faster off the mark, less near top speed), brakes at BRAKE,
     turns at most TURN_W0 * TURN_V / (TURN_V + speed) radians a second (quick when slow, wide when fast), and brakes into a sharp turn.
     Acceleration comes from his speed rating (WR / TE spd, RB run, OL blk, defenders def, QB 5) and his position. */
  const BD = C.BODY || null; let stepNo = 0;
  const RHOLD = BD && BD.DROP && BD.DROP.RUSH_HOLD !== undefined ? BD.DROP.RUSH_HOLD : C.RUSH_HOLD;      /* v0.68 (SIM) */
  const CATCH_H = 1.2;      /* v0.30: chest height in yards, where a thrown ball ends its flight (drawing only) */
  function bodyRt(p) { const r = p.rt || {}; return p.pos === 'RB' ? r.run : (p.pos === 'WR' || p.pos === 'TE') ? r.spd : p.pos === 'OL' ? r.blk : (p.pos === 'DL' || p.pos === 'LB' || p.pos === 'DB') ? r.def : 5; }
  function accOf(p) { if (p.bA === undefined) { const rr = bodyRt(p); p.bA = (BD.A0 + BD.A_PER * ((rr === undefined ? 5 : rr) - 5)) * (BD.POS[p.pos] || 1); } return p.bA; }
  /* v0.64 (SIM) BODIES: each player's own height and weight, drawn from his id (not the play's random numbers: the same man is the same size every game).
     ht = height (yd), wt = weight (lb), reach = standing reach (yd), top = reach + his jump (yd): the highest a ball can be and still be his. */
  /* v0.64 (SIM): the new rules (the ball's height, the lane) draw from their own stream, seeded from the play's seed, so the play's other random numbers stay
     exactly where they were: before-and-after measurements stay paired. */
  const rngH = BD && BD.SIZE ? mulberry32((((o.rng && o.rng.seed) || 0) ^ 0x5bd1e995) >>> 0) : null;
  function hash01(s, k) { let h = (2166136261 ^ k) >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return ((h >>> 0) + 0.5) / 4294967296; }
  function gzOf(s, k) { return Math.sqrt(-2 * Math.log(hash01(s, k))) * Math.cos(2 * Math.PI * hash01(s, k + 7)); }
  function bodyOf(p) {
    const S = BD.SIZE, t = S[p.pos] || S.WR, id = String(p.id || p.nm || p.role), zh = clamp(gzOf(id, 1), -2.2, 2.2), zw = clamp(0.6 * zh + 0.8 * gzOf(id, 2), -2.2, 2.2);
    p.ht = r2((t[0] + t[1] * zh) / 36); p.wt = Math.round(t[2] + t[3] * zw); p.reach = r2(p.ht * S.RCH); p.top = r2(p.reach + (S.JUMP[p.pos] || 30) / 36);
    const r = p.rt || {}, b = function (k) { return r[k] !== undefined ? r[k] : 5; };      /* v0.64 abilities: each starts from today's rating (nothing reads them yet: steps 2-6 will) */
    p.ab = p.pos === 'QB' ? { arm: b('arm'), acc: b('acc'), accMove: b('acc'), spd: b('spd'), pocket: b('acc'), decide: b('acc') }
      : p.pos === 'RB' ? { spd: b('run'), vision: b('run'), elusive: b('run'), power: b('run'), hands: b('run'), passBlk: b('run') }
      : p.pos === 'WR' || p.pos === 'TE' ? { spd: b('spd'), route: b('cat'), hands: b('cat'), blk: p.pos === 'TE' ? b('cat') : 3 }
      : p.pos === 'OL' ? { passBlk: b('blk'), runBlk: b('blk'), str: b('blk'), agil: b('blk') }
      : p.pos === 'DL' ? { speedRush: b('def'), powerRush: b('def'), runStop: b('def'), str: b('def') }
      : p.pos === 'LB' ? { cover: b('def'), runFit: b('def'), spd: b('def'), tackle: b('def'), blitz: b('def') }
      : p.pos === 'DB' ? { cover: b('def'), ball: b('def'), spd: b('def'), tackle: b('def') } : {};
  }
  /* v0.64 (SIM) DEPTH: a team's backups, generated from its id (the league data has starters only). A backup is DEPTH.DROP below his starters' average. */
  const BK_NM = ['J. ALDEN', 'T. BROOKS', 'M. CRANE', 'D. ELLIS', 'K. FORD', 'R. GAINES', 'L. HOLT', 'C. IVES', 'B. JUDD', 'S. KNOX', 'P. LANE', 'A. MOSS', 'W. NOLL', 'E. ORR', 'G. PIKE', 'N. QUINN'];
  function backupsOf(team, k) {
    const n = BD && BD.DEPTH ? BD.DEPTH[k] || 0 : 0, st = startersOf(team, k), out = [];
    for (let i = 0; i < n; i++) {
      const rt = {}; st.forEach(function (q) { Object.keys(q.rt || {}).forEach(function (key) { rt[key] = (rt[key] || 0) + q.rt[key] / st.length; }); });
      const dr = BD.DEPTH.DROP[k] || [0.5]; Object.keys(rt).forEach(function (key) { rt[key] = Math.round(Math.max(1, rt[key] - dr[Math.min(i, dr.length - 1)]) * 10) / 10; });
      const id = team.id + '-' + k + (st.length + i + 1);
      out.push({ id: id, nm: BK_NM[Math.floor(hash01(id, 3) * BK_NM.length)], ps: k, sl: st.length + i, rt: rt, st: 0, backup: true });
    }
    return out;
  }
  function bodySync(p) { const v = Math.hypot(p.vx || 0, p.vy || 0); if (p.bk !== stepNo - 1 && p.bk !== stepNo) p.bv = v; if (v > 0.3) p.bh = Math.atan2(p.vy, p.vx); else if (p.bh === undefined) p.bh = 0; p.bk = stepNo; }      /* v0.31: the heading always follows how he is really moving (a route, a run), so the turn starts from the right direction */
  function bodyGain(p, v, top, dt) { return Math.min(top, v + accOf(p) * Math.max(0.15, 1 - BD.A_K * v / Math.max(1, top)) * dt); }      /* the acceleration falls off near top speed */
  function bodyMove(p, tx, ty, spd, dt, through) {
    bodySync(p);
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d < BD.ARRIVE && !through) { const s = Math.min(d, Math.max(p.bv, 1) * dt); if (d > 1e-6) { p.x += dx / d * s; p.y += dy / d * s; } p.bv = s / dt; p.vx = d > 1e-6 ? dx / d * p.bv : 0; p.vy = d > 1e-6 ? dy / d * p.bv : 0; return; }
    const th = Math.atan2(dy, dx); let df = th - p.bh; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
    const pl = BD.PLANT && p.side === 'def' && p.mode === 'cover' && Math.abs(df) > BD.PLANT.ANG;      /* v1.23 (SIM, BODY.PLANT): a cover man reversing (target behind him) plants and drives: he brakes at PLANT.BRAKE and can turn at up to PLANT.PIVOT yd/s, a DB's footwork, not a runner rounding a turn */
    if (p.bv < (pl ? BD.PLANT.PIVOT : BD.PIVOT)) p.bh = th;      /* nearly stopped: he can face anywhere */
    else { const w = BD.TURN_W0 * BD.TURN_V / (BD.TURN_V + p.bv) * dt; p.bh += clamp(df, -w, w); }
    let want = through ? spd : Math.min(spd, Math.sqrt(2 * BD.BRAKE * d));      /* do not run past a spot (a moving target is chased at full speed) */
    if (Math.abs(df) > BD.CUT_FROM) want = Math.min(want, spd * Math.max(BD.CUT_MIN, Math.cos(df)));      /* brake into a sharp turn */
    p.bv = want > p.bv ? bodyGain(p, p.bv, want, dt) : Math.max(want, p.bv - (pl ? BD.PLANT.BRAKE : BD.BRAKE) * dt);
    p.vx = Math.cos(p.bh) * p.bv; p.vy = Math.sin(p.bh) * p.bv; p.x += p.vx * dt; p.y += p.vy * dt; p.facing = p.bh;
  }
  /* a route: the receiver runs the drawn path, but his speed along it follows the body: he builds up from the snap and slows into each break
     (to CUT_K of top speed per radian of the turn, never under CUT_MIN), then builds up again: a sharp break costs a step, a rounded one less */
  function relOf(r) {      /* v1.54 (SIM, BODY.REL; NFL tracking): a receiver's release off the line: he leaves REL.DELAY s after the snap (+ up to DELAY_RND, fixed for him), and builds speed at ACC_K x his acceleration */
    const RL = BD && BD.REL && BD.REL.ON ? BD.REL : null; if (!RL) return null;
    if (r.relD === undefined) r.relD = RL.DELAY + RL.DELAY_RND * hash01(String(r.id), 77);
    return RL;
  }
  function routeSpeed(r, dt) {
    const RL = relOf(r); if (RL && state.t < r.relD) { bodySync(r); r.bv = 0; return 0; }
    bodySync(r); let want = r.spd; if (r.jamUntil && state.t < r.jamUntil) want = r.spd * CV.JAM_K;      /* v0.37: jammed at the line */
    if (r.cor) for (let i = 0; i < r.cor.length; i++) { const c = r.cor[i], ahead = c.at - r.dist; if (ahead < -0.05) continue; want = Math.min(want, Math.sqrt(c.v * c.v + 2 * BD.BRAKE * Math.max(0, ahead))); if (ahead > 12) break; }
    r.bv = want > r.bv ? (RL ? Math.min(want, r.bv + (bodyGain(r, r.bv, want, dt) - r.bv) * RL.ACC_K) : bodyGain(r, r.bv, want, dt)) : Math.max(want, r.bv - BD.BRAKE * dt);
    return r.bv;
  }
  /* how far along his route he gets in T seconds (the same rules as routeSpeed, played forward on a copy; for the auto-lead) */
  function routeAhead(r, T) {
    let v = r.bk === stepNo || r.bk === stepNo - 1 ? r.bv : Math.hypot(r.vx || 0, r.vy || 0), d = r.dist, t = 0; const RL = relOf(r), h = 0.02, A = accOf(r) * (RL ? RL.ACC_K : 1);
    while (t < T) { const dt = Math.min(h, T - t); if (RL && state.t + t < r.relD) { t += dt; continue; } let want = r.spd;
      if (r.cor) for (let i = 0; i < r.cor.length; i++) { const c = r.cor[i], ahead = c.at - d; if (ahead < -0.05) continue; want = Math.min(want, Math.sqrt(c.v * c.v + 2 * BD.BRAKE * Math.max(0, ahead))); if (ahead > 12) break; }
      v = want > v ? Math.min(want, v + A * Math.max(0.15, 1 - BD.A_K * v / Math.max(1, want)) * dt) : Math.max(want, v - BD.BRAKE * dt);
      d += v * dt; t += dt; }
    return d - r.dist;
  }
  /* v0.28 body: where a pursuer at speed s meets a runner at (r, v) if both run straight (the earliest t with |r + v t - d| = s t), at most CAP seconds ahead.
     With momentum, aiming at the meeting point (an angle) is what lets a defender catch a runner instead of trailing him. */
  function interceptPt(d, r, s) {
    const px = r.x - d.x, py = r.y - d.y, vx = r.vx || 0, vy = r.vy || 0, a = vx * vx + vy * vy - s * s, b = 2 * (px * vx + py * vy), c = px * px + py * py;
    let t = -1;
    if (Math.abs(a) < 1e-6) { if (b < 0) t = -c / b; }
    else { const disc = b * b - 4 * a * c; if (disc >= 0) { const sq = Math.sqrt(disc), t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a); const tt = [t1, t2].filter(function (x) { return x > 0; }); if (tt.length) t = Math.min.apply(null, tt); } }
    if (t < 0) t = Math.min(BD.INT_CAP, Math.sqrt(c) / Math.max(1, s));      /* v0.32: he cannot catch him running straight: aim as far ahead as it takes to get there, not at the cap */
    t = Math.min(t, BD.INT_CAP);
    return { x: r.x + vx * t, y: r.y + vy * t, t: t };
  }
  /* v0.32 STAGE 2: PURSUIT, LEVERAGE AND CONTAIN (SIM: C.BODY.PURSUIT; ARCADE and Stage 1 without it chase as before).
     Every step the pursuers are ranked by how soon they can meet the runner. The first goes for the tackle. Each one after him aims a little
     deeper, between the runner and the goal line (DEPTH yd a rank, at most DEPTH_MAX), so a miss is not a touchdown; a linebacker comes
     inside-out (INSIDE yd toward the middle of the field), a deep safety comes down last (SAFE_DEPTH yd deeper until the runner is SAFE_NEAR away).
     On a run, the outermost front defender on each side and the corner on that side keep CONTAIN: while the runner is behind the line + CONT_X
     and on their side, they stay outside him and in front (CONT_OUT, CONT_AHEAD), turning him back inside instead of crashing on him. */
  let pPlan = -1;
  function pursuitPlan() {
    if (pPlan === stepNo) return; pPlan = stepNo; const r = carrier; if (!r) return;
    const list = rushers.concat(defs).filter(function (d) { return d.mode === 'pursue' && !(state.t < d.stun); });
    list.forEach(function (d) { const q = interceptPt(d, r, d.spdFull); d.pq = q; });
    list.sort(function (a, b) { return a.pq.t - b.pq.t || dist(a, r) - dist(b, r); });
    list.forEach(function (d, i) { d.prank = i; });
  }
  function containAim(d, r, P) {
    if (!d.cside || !isRun || r.x > LOS + P.CONT_X) return null;
    if (Math.sign(r.y - MID) !== d.cside && Math.abs(r.y - MID) > 1.5) return null;      /* the play is going the other way */
    if (d.cside * (d.y - r.y) < -0.3) return null;      /* the runner is already outside him: chase */
    if (dist(d, r) < P.CONT_HIT) return null;           /* close enough: make the tackle */
    return { x: Math.max(r.x + P.CONT_AHEAD, LOS + 0.5), y: r.y + d.cside * P.CONT_OUT };
  }
  function pursue(d, r, spd, dt, lead) {
    if (!BD) return moveToward(d, r.x + r.vx * lead, r.y + r.vy * lead, spd, dt);
    const P = BD.PURSUIT;
    if (!P) { const q = interceptPt(d, r, spd); return bodyMove(d, q.x, q.y, spd, dt, true); }
    pursuitPlan();
    const c = containAim(d, r, P); if (c) return bodyMove(d, c.x, c.y, spd, dt, true);
    const q = d.pq || interceptPt(d, r, spd), rk = d.prank || 0; let ax = q.x, ay = q.y;
    const FL = P.FILL; if (FL && (FL.ON || fillPlan) && isRun && d.deep && d.fill === undefined && r.x >= LOS - FL.DECLARE) {      /* v1.33 (SIM, PURSUIT.FILL): the run has declared: a deep defender decides once to FILL (come down hard at the runner, no staying back) or STAY over the top as the last line (as before) */
      let nf = 0, nb = 0; rushers.concat(defs).forEach(function (o) { if (o !== d && o.mode === 'pursue' && o.x < d.x && Math.abs(o.y - r.y) < 6 && !(o.eng || o.bl)) nf++; }); recs.concat(ols).forEach(function (o) { if (o !== r && o.x > r.x - 1 && o.x < r.x + 6 && Math.abs(o.y - r.y) < 4) nb++; });
      const f = { dd: dist(d, r), dx: d.x - r.x, dy: Math.abs(d.y - r.y), rx: r.x - LOS, rv: Math.hypot(r.vx || 0, r.vy || 0), nf: nf, nb: nb, def: (d.rt && d.rt.def) || 5, t: state.t };
      if (fillPlan) { d.fill = fillN === 0 ? !!fillPlan.val : false; if (fillN === 0) emit('FILLOPP', { def: d.id, f: f }); fillN++; }
      else { const W = FL.W, x = [1, f.dd / 10, f.dy / 10, f.rx / 5, f.rv / 5, f.nf, f.nb, (f.def - 5) / 2]; let z = 0; for (let i = 0; i < W.length; i++) z += W[i] * x[i]; z += FL.NOISE * Math.max(0.3, 1 - FL.NOISE_DEF * (f.def - 5)) * gH0(); d.fill = z > 0; }
      if (d.fill) emit('FILL', { def: d.id });
    }
    if (d.fill) return bodyMove(d, q.x, q.y, spd, dt, true);
    if (P.YAC_FIT && !isRun && d.x > r.x + 0.5) { ax = Math.max(q.x, r.x) + P.YAC_FIT; return bodyMove(d, ax, ay, spd, dt, true); }      /* v1.22 (SIM, PURSUIT.YAC_FIT): after a CATCH a defender in front of the receiver (between him and the goal line) comes up and fits him at the meeting point, staying YAC_FIT yd on the goal-line side of it: no pursuit-lane depth and no deep-man waiting (those are for runs, where the defense has to keep leverage on a back with blockers) */
    if (rk > 0) {
      ax += Math.min(P.DEPTH_MAX, P.DEPTH * rk);
      if (d.pos === 'LB') ay += clamp(MID - ay, -P.INSIDE, P.INSIDE);
      if (d.deep && dist(d, r) > P.SAFE_NEAR) ax += P.SAFE_DEPTH;
      if (ax < r.x) ax = r.x;      /* never aim behind the runner */
    }
    return bodyMove(d, ax, ay, spd, dt, true);
  }
  /* v0.28: chase() = moveToward for a MOVING target (a runner, a receiver, a defender to block): the body model does not brake to stop at it */
  function chase(p, tx, ty, spd, dt) { if (BD) return bodyMove(p, tx, ty, spd, dt, true); return moveToward(p, tx, ty, spd, dt); }
  function moveToward(p, tx, ty, spd, dt, raw) {
    if (BD && !raw) return bodyMove(p, tx, ty, spd, dt);
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) { p.vx = 0; p.vy = 0; return; }
    const s = Math.min(spd * dt, d);
    p.x += dx / d * s; p.y += dy / d * s; p.vx = dx / d * s / dt; p.vy = dy / d * s / dt; p.facing = Math.atan2(dy, dx);
  }
  function stand(p) { p.vx = 0; p.vy = 0; }
  /* v0.28 body: after a missed tackle he stumbles on in the same direction, slowing (STUN_BRAKE), instead of stopping dead; ARCADE: he stands */
  function stunStep(p, dt) { if (!BD) return stand(p); bodySync(p); p.bv = Math.max(0, p.bv - BD.STUN_BRAKE * dt); p.vx = Math.cos(p.bh) * p.bv; p.vy = Math.sin(p.bh) * p.bv; p.x += p.vx * dt; p.y += p.vy * dt; }

  /* ---------- v0.41 STAGE 5: THE OFFENSE'S SMARTS (SIM; BD.SMART) ----------
     SETTLE: a receiver whose route ends in a stop (hitch, curl, comeback) keeps working once he is there: he slides across, up to SET_MAX yd,
       away from the defenders around him (zone: into the window between them; man: away from his man).
     SCRAMBLE DRILL: once the QB is out of the pocket every receiver plays off him: a deep man (12+ yd) goes deep on the QB's side (from the far
       side he drifts across deep), a short man works toward the sideline the QB is heading for, ahead of him, and a crosser already heading
       that way keeps going. The QB's auto-lead then leads them along their new path.
     CHIP: on a pass play the RB first chips the edge rusher on his side (he hits him, the rusher loses CHIP_ADD s), then runs his route from there.
     COMBO (runs): a lineman whose man is a linebacker first doubles the down lineman next to him for COMBO_T s (that block holds COMBO_ADD s
       longer), then climbs to his linebacker. */
  function smartRec(r, dt) {
    const K = SM;
    if (r.chip) return chipStep(r, dt);
    if (!state.scrDrill && qbm && qbm.loose && state.ball.state === 'held' && !(state.qb.roll && BD && BD.ROLL && BD.ROLL.NO_DRILL) && qbm.y0 !== null && Math.abs(QB.y - qbm.y0) >= K.SCR_Y && Math.abs(QB.vy || 0) >= K.SCR_VY) state.scrDrill = true;      /* v0.42: only a real scramble (5+ yd off his spot, still running sideways) starts the drill */
    if (state.scrDrill && state.ball.state === 'held' && r.rtype !== 'BLOCK') {
      const side = Math.sign(QB.y - qbm.y0) || 1;
      if (!r.scr) { const v = Math.hypot(r.vx || 0, r.vy || 0) || 1; r.scr = { side: side, deep: r.x - LOS >= K.SCR_DEEP, keep: r.cont && r.dist < r.total + 30 && (r.vy || 0) * side >= -0.3 * v }; emit('SCRAMBLE_DRILL', { rec: r.id, keep: r.scr.keep }); }
      const S = r.scr; S.side = side;
      if (S.keep) return false;      /* v0.42: a man whose route already runs upfield or toward the QB's side keeps it; only stopped routes and routes heading away break off */
      let tx, ty;
      if (S.deep) { const mine = Math.sign(r.y - MID) === side; tx = r.x + 8; ty = mine ? r.y + side * 1 : r.y + side * 6; }
      else { tx = clamp(r.x, LOS + K.SCR_SHORT[0], LOS + K.SCR_SHORT[1]) + 1; ty = QB.y + side * K.SCR_W; }
      ty = clamp(ty, 2.5, FW - 2.5);
      if (BD) { bodySync(r); bodyMove(r, tx, ty, r.spd, dt, Math.hypot(tx - r.x, ty - r.y) > 1.5); } else moveToward(r, tx, ty, r.spd, dt);
      return true;
    }
    if (!r.cont && r.dist >= r.total && r.rtype !== 'BLOCK') {      /* settle in the window (v0.42: smaller, and only from SET_WAIT s after he gets there) */
      if (r.atSpot === undefined) r.atSpot = state.t; if (state.t - r.atSpot < K.SET_WAIT) return false;
      let push = 0; state.players.forEach(function (d) { if (d.side !== 'def') return; const q = dist(d, r); if (q > K.SET_R) return; const dy = r.y - d.y; push += (Math.sign(dy) || (r.y < MID ? 1 : -1)) * (K.SET_R - q) / K.SET_R; });
      const v = state.ball.state === 'air' ? 0 : clamp(push * K.SET_K, -K.SET_V, K.SET_V), o0 = r.oy || 0;      /* the ball is in the air: he holds his spot */
      r.oy = clamp(o0 + v * dt, -K.SET_MAX, K.SET_MAX); r.oyv = (r.oy - o0) / dt;
    }
    return false;
  }
  function chipStep(r, dt) {
    const c = r.chip, d = c.d, t = state.t;
    if (!c.hit && d.mode === 'rush') {
      const side = Math.sign(d.y - QB.y) || 1, tx = d.x - 0.7, ty = d.y - side * 0.6;
      chase(r, tx, ty, r.spd * 0.9, dt);
      if (dist(r, d) <= SM.CHIP_R) { c.hit = true; c.until = t + SM.CHIP_HOLD; d.tb += SM.CHIP_ADD; emit('CHIP', { rb: r.id, rusher: d.id }); }
      else if (t < SM.CHIP_MAX) return true;
    }
    if (c.hit && t < c.until) { stand(r); return true; }
    const dx = r.x - r.route[0].x, dy = r.y - r.route[0].y;      /* release: his route starts where he is */
    r.route = r.route.map(function (p) { return { x: p.x + dx, y: p.y + dy }; }); r.dist = 0; r.chip = null; r.bv = 0;
    return false;
  }
  function chipInit() {
    const rb = recs[4]; if (!rb || rb.rtype === 'BLOCK' || !PR) return;
    const side = Math.sign(rb.y0 - MID) || (rb.route && rb.route.length > 1 ? Math.sign(rb.route[rb.route.length - 1].y - MID) : 1) || 1;
    let best = null, bd = 1e9; rushers.forEach(function (d) { if (Math.abs(d.y0 - MID) <= PR.EDGE_Y || Math.sign(d.y0 - MID) !== side) return; const q = dist(d, rb); if (q < bd) { bd = q; best = d; } });
    const need = best && (rushers.length >= 5 || (best.bl && best.bl.pos === 'OL' && best.rt.def >= best.bl.rt.blk + SM.CHIP_EDGE));      /* he chips only when it is needed: a 5+ man rush, or an edge rusher clearly better than the tackle */
    if (need && bd < SM.CHIP_FROM) rb.chip = { d: best, hit: false, until: 0 };
  }
  function updReceivers(dt) {
    recs.forEach(function (r) {
      if (r.mode === 'route' && SM && smartRec(r, dt)) { /* v0.41: moved by the Stage 5 rules */ }
      else if (r.mode === 'route') {
        r.dist += (BD ? routeSpeed(r, dt) : r.spd) * dt;
        const q = pathPos(r, r.dist); if (r.oy) q.y = clamp(q.y + r.oy, 1, FW - 1);
        const dx = q.x - r.x, dy = q.y - r.y;
        r.vx = dx / dt; r.vy = dy / dt; if (Math.hypot(dx, dy) > 1e-6) r.facing = Math.atan2(dy, dx);
        r.x = q.x; r.y = q.y;
      } else if (r.mode === 'ball' && CT && CT.THRU && thr && r === thr.rec && !thr.junk) {      /* v1.62 (BODY.CATCH.THRU; the v1.52 trial): the target runs through the catch: he times his run to be at the spot when the ball is (never slower than THRU x his speed) and aims THRU_PAST yd past it, so he doesn't pull up and wait there (NFL 2023: an IN, OUT or SLANT is caught at about 6 yd/s) */
        const T = Math.max(0.05, thr.t0 + thr.flight - state.t), dx = landSpot.x - r.x, dy = landSpot.y - r.y, D = Math.hypot(dx, dy);
        const ux = D > 0.05 ? dx / D : Math.cos(r.facing || 0), uy = D > 0.05 ? dy / D : Math.sin(r.facing || 0), sp = Math.min(r.spd * C.TRACK_MULT, Math.max(D / T, r.spd * CT.THRU));
        if (D > 0.05) r.thruU = { x: ux, y: uy }; const U = r.thruU || { x: ux, y: uy };
        moveToward(r, landSpot.x + U.x * CT.THRU_PAST, landSpot.y + U.y * CT.THRU_PAST, sp, dt);
      } else if (r.mode === 'ball') moveToward(r, landSpot.x, landSpot.y, r.spd * C.TRACK_MULT, dt);
      else if (r.mode === 'idle') stand(r);
      r.h.push({ x: r.x, y: r.y });
    });
  }
  /* ---------- v0.38 STAGE 4: PASS PROTECTION (SIM; BD.PRO) ----------
     At the snap every rusher gets a blocker: the five linemen, plus a back or tight end kept in to block (a BLOCK route near the box).
     Each blocker takes the nearest free rusher across from him; a blocker left over doubles the nearest pair; a rusher left over is free at once.
     A blocked rusher comes at his blocker, then drives him back toward the QB (PUSH0 + PUSHK x (def - blk) yd/s, less when doubled), the blocker
     always between him and the QB. At his beat time (B0 + BK x (blk - def) + noise, + HELP when doubled) he sheds the block and is free;
     driven into the QB's lap (within COLLAPSE yd) he is free too. A free rusher chases the QB: a sack is a tackle (qbChase). There is no sack clock.
     The side that loses first is where the pocket caves in; stepping up or sliding away from it buys time. */
  /* ---------- v0.66 (SIM) LINE PLAY: step 3 of the realism plan ----------
     A blocked rusher and his blocker are a running contest. Each rusher picks a move: SPEED (around the edge or a quick swim: his quickness
     against the blocker's feet) or POWER (a bull rush: his weight and strength against the blocker's anchor). Leverage L starts even (0); each
     moment it moves toward the rusher by a drift (no block holds forever), by his edge in the move he is using, and by noise. At L = 1 he is past
     his man. A stalled rusher switches moves once (the counter). A bull rush drives the pocket back; a speed rush runs the arc. Doubled, the
     blockers' anchor and feet add up. Nothing is rolled at the snap: when he gets free comes out of the contest. */
  const LN = BD && BD.LINE ? BD.LINE : null;
  const RU = BD && BD.RUSH && BD.RUSH.ON ? BD.RUSH : null;      /* v1.49 (SIM) THE PUSHED POCKET (NFL Big Data Bowl 2023 tracking, claude/pixel-pigskin-pc-pass-rush-nfl-dec23.md): an engaged pair keeps moving toward the QB (BASE yd/s, by the contest), the inside anchor is FLOOR yd behind the line, each block starts with its own lean (LEV0 sd), a rusher who wins comes off it moving (BURST_IN) */
  function lineAb(p, k, fb) { const a = p.ab || {}; return a[k] !== undefined ? a[k] : fb; }
  function rushPow(d) { return (wtOf(d) / 290) * (1 + LN.K * (lineAb(d, 'powerRush', (d.rt && d.rt.def) || 5) - 5)); }
  function rushSpd(d) { return Math.sqrt(290 / wtOf(d)) * (1 + LN.K * (lineAb(d, 'speedRush', (d.rt && d.rt.def) || 5) - 5)); }
  function blkAnc(b) { return (wtOf(b) / 315) * (1 + LN.K * ((b.pos === 'OL' ? lineAb(b, 'str', b.rt.blk) : PR.BACK_BLK) - 5)); }
  function blkFeet(b) { return Math.sqrt(315 / wtOf(b)) * (1 + LN.K * ((b.pos === 'OL' ? lineAb(b, 'agil', b.rt.blk) : PR.BACK_BLK) - 5)); }
  function lineAdv(d, b, move) {
    const h = d.help ? LN.HELP * d.help : 0;
    return move === 'power' ? rushPow(d) - blkAnc(b) * (1 + h) : rushSpd(d) - blkFeet(b) * (1 + h);
  }
  function lookOf(LK) {      /* v1.50: the defense's personality: from its team, the same every game (JUDGMENT spread, set from the NFL 2023 team range: press share 1-29%, median cushion 2.5-8.2 yd, inside shade 3-31%) */
    const key = String((defT && (defT.nm || defT.id)) || 'D'); let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    const u = function (k) { h = Math.imul(h ^ (h >>> 15), 2246822507 + k) >>> 0; return (h % 10000) / 10000; };
    return { press: Math.exp(LK.TEAM.PRESS * (u(1) * 2 - 1)), cush: LK.TEAM.CUSH * (u(2) * 2 - 1), shade: LK.TEAM.SHADE * (u(3) * 2 - 1) };
  }
  function lookSet(LK) {
    const lsc = LIVE_BY_ID[state.live.scheme], id = state.live.scheme, P = lookOf(LK); state.look = { press: 0, off: 0, inside: 0, outside: 0 };
    defs.forEach(function (d) {
      if (d.pos !== 'DB' || !d.cov) return;
      const man = d.cov.type === 'man', r = man ? recs[d.cov.r] : null;
      let w = r; if (!man) { let bd = 99; recs.forEach(function (q) { if (q.pos !== 'WR') return; const dd = Math.hypot(q.x - d.x, q.y - d.y); if (dd < bd && Math.abs(q.y - MID) > LK.WIDE) { bd = dd; w = q; } }); if (bd > LK.NEAR) return; }
      if (!w || w.pos !== 'WR' || Math.abs(w.y - MID) <= LK.WIDE) return;      /* outside receivers only */
      const T = LK.T[id] || LK.T[man ? (lsc && lsc.hi === 2 ? 'man2' : 'man1') : 'zone'];
      const tq = state.live.tech, off = tq === 'off' && man; let pp = off ? 0 : T[0] * P.press * (tq === 'press' && man ? LK.CALL_PRESS : 1); const rest = 1 - T[0], k = (1 - Math.min(0.9, pp)) / (rest || 1);
      const q = [Math.min(0.9, pp), T[1] * k, T[2] * k, T[3] * k], x = rng();
      const out = Math.sign(w.y - MID) || 1, sx = rng(), si = T[4] * (1 + P.shade), so = T[6] * (1 - P.shade), sh = sx < si / (si + T[5] + so) ? -1 : sx < (si + T[5]) / (si + T[5] + so) ? 0 : 1;
      if (x < q[0]) { d.x = d.x0 = LOS + CV.PRESS_X; d.press = true; state.look.press++; }
      else { const b = x < q[0] + q[1] ? 0 : x < q[0] + q[1] + q[2] ? 1 : 2, R = LK.CUSH[b], c = Math.max(R[0], R[0] + (R[1] - R[0]) * rng() + P.cush) + (off ? BD.TECH.OFF_ADD : 0); if (off && BD.TECH.OFF_OVER) d.offOver = BD.TECH.OFF_OVER; d.x = d.x0 = Math.max(LOS + 1, w.x + c); d.press = false; state.look.off++; }
      d.y = d.y0 = w.y + out * sh * LK.SHADE_Y; d.lookSh = sh; if (sh < 0) state.look.inside++; else if (sh > 0) state.look.outside++;
    });
  }
  function lineInit(d) {
    d.tb = 99; d.lev = 0; d.ctr = false; d.engT = null;
    const edge = Math.abs(d.y0 - MID) > PR.EDGE_Y, ps = lineAdv(d, d.bl, 'speed') + (edge ? 0.1 : -0.05), pp = lineAdv(d, d.bl, 'power');
    d.move = ps + (rngH() - 0.5) * 0.2 >= pp ? 'speed' : 'power';      /* he goes with what works best against this man (an edge likes the speed rush) */
    if (RU && RU.LEV0) d.lev = Math.max(LN.L_MIN, RU.LEV0 * gH0());      /* v1.49: each block starts its own way (a good get-off, a bad set) */
  }
  function lineStep(d, b, edge, dt) {
    const t = state.t; if (d.engT === null) d.engT = t;
    const adv = lineAdv(d, b, d.move), g = Math.sqrt(-2 * Math.log(1 - rngH() * 0.999999)) * Math.cos(2 * Math.PI * rngH());
    d.lev = Math.max(LN.L_MIN, d.lev + ((edge ? LN.DRIFT_EDGE : LN.DRIFT) + LN.RATE * adv) * dt + LN.SIG * Math.sqrt(dt) * g);
    if (!d.ctr && t - d.engT >= LN.CTR_T && d.lev < LN.CTR_L) {      /* the counter */
      d.ctr = true; const other = d.move === 'speed' ? 'power' : 'speed', oa = lineAdv(d, b, other);
      if (oa > adv - 0.05) { d.move = other; d.lev += LN.CTR_J + LN.RATE * 0.3 * Math.max(0, oa); emit('COUNTER', { rusher: d.id, move: other }); }
    }
    if (d.lev >= 1) d.tb = t;      /* past him: proStep frees him (an edge once he is around) */
    if (d.move === 'power') return LN.PUSH * clamp(0.5 + LN.PUSH_K * (rushPow(d) - blkAnc(b)) + d.lev / 2, 0.05, 2);
    return LN.EDGE_V * clamp(0.6 + (rushSpd(d) - blkFeet(b)) + d.lev / 2, 0.2, 1.6) * (edge ? 1 : 0.5);
  }
  function runDrive(b) { const rt = b.brt !== undefined ? b.brt : (b.rt && b.rt.blk) || 4; return (wtOf(b) / 315) * (1 + LN.K * (rt - 5)); }
  function runAnchor(d) { const a = d.ab || {}, rt = a.runStop !== undefined ? a.runStop : a.runFit !== undefined ? a.runFit : (d.rt && d.rt.def) || 5; return (wtOf(d) / 290) * (1 + LN.K * (rt - 5)); }
  function runFit(b, d) { return LN.RATE * (blkFeet(b) - Math.sqrt(290 / wtOf(d)) * (1 + LN.K * (((d.rt && d.rt.def) || 5) - 5))) + LN.FIT_SIG * gH0(); }
  function gH0() { return Math.sqrt(-2 * Math.log(1 - rngH() * 0.999999)) * Math.cos(2 * Math.PI * rngH()); }
  function geoFit(b, d) {      /* v0.92 (SIM, RUNREAD.GEO): the block's start by its geometry at contact: a man on the far side of the blocker from the hole (a down block) starts DOWN_K a yd behind (at most DOWN_MAX yd); a blocker who came more than TRAVEL0 yd to get there (a long pull, a climb) arrives off-balance: the man starts TRAVEL_K a yd ahead */
    const G = LN && BD.RUNREAD && BD.RUNREAD.GEO; if (!G || !G.ON || !isRun || !runPl) return;
    const hy = MID + runPl.hole[1], sd = Math.sign(b.y - hy) || 1, off = (d.y - b.y) * sd;
    if (off > 0) d.rlev -= G.DOWN_K * Math.min(off, G.DOWN_MAX);
    const tr = Math.hypot(b.x - b.x0, b.y - b.y0); if (tr > G.TRAVEL0) d.rlev += G.TRAVEL_K * (tr - G.TRAVEL0);
  }
  function runContest(d, b, dt) {      /* v0.66: the defender works to get off the block; the blocker drives him */
    if (BD.RUNREAD && BD.RUNREAD.DRAW_SELL && runPl && runPl.drop && d.role.indexOf('DL') === 0 && state.t < (runPl.hand || RC.HAND_T) + BD.RUNREAD.DRAW_SELL) { d.rlev = Math.min(d.rlev, 0); d.pen = Math.max(d.pen, 0); return; }      /* v0.84 (SIM): the DRAW: the line pass-sets and lets the rushers come upfield; until just after the handoff a lineman is rushing the passer, not fighting to get off a run block (he does not shed and is not in the backfield's lane) */
    const adv = runAnchor(d) - runDrive(b);
    d.rlev += (d.rdrift + LN.RUN_RATE * adv) * dt + LN.RUN_SIG * Math.sqrt(dt) * gH0();
    if (d.rlev >= 1) d.until = state.t;      /* off the block */
    d.pen = clamp(d.pen + LN.RUN_PUSH * (-adv - d.rlev / 2) * dt, -LN.PEN_MAX, RC.PUSH_MAX);      /* + : driven back; - : into the backfield */
  }
  function proInit() {
    const QBy = QB.y;
    const bl = ols.slice().concat(recs.filter(function (r) { return r.rtype === 'BLOCK' && Math.abs(r.y - QBy) <= C.PROT_NEAR && r.x > LOS - 8; }));
    bl.forEach(function (b) { b.pr = null; b.prHelp = null; if (b.pos !== 'OL') b.mode = 'pblock'; });
    const free = rushers.slice();
    rushers.forEach(function (d) { d.bl = null; d.help = 0; d.tb = 99; d.eng = false; });
    bl.slice().sort(function (a, b) { return Math.abs(a.y - QBy) - Math.abs(b.y - QBy); }).forEach(function (b) {
      let best = null, bd = 1e9; free.forEach(function (d) { const q = Math.abs(d.y - b.y) + (b.pos === 'OL' ? 0 : 0.5); if (q < bd) { bd = q; best = d; } });
      if (best && bd <= PR.REACH) { b.pr = best; best.bl = b; free.splice(free.indexOf(best), 1); if (b.pos === 'OL') b.man = best; }
    });
    if (PR.SLIDE && free.length) {      /* v0.81 (SIM): the slide: a blocker left with no man (none within his reach) takes the free rusher nearest him, however far (before: a 5-man rush against 6 or 7 blockers could still leave a man free when the spare blocker was over 3.5 yd away across) */
      bl.forEach(function (b) { if (b.pr || !free.length) return; let best = null, bd = 1e9; free.forEach(function (d) { const q = Math.abs(d.y - b.y); if (q < bd) { bd = q; best = d; } }); if (best && bd <= PR.SLIDE) { b.pr = best; best.bl = b; free.splice(free.indexOf(best), 1); if (b.pos === 'OL') b.man = best; } });
    }
    if (PR.CHECK_REL && free.length) {      /* v0.75 (SIM): the check release: a back with a route looks for a blitzer before he goes out; with a rusher nobody has, he stays in and blocks him (the free man nearest the QB) */
      const rb = recs[4];
      if (rb && rb.rtype !== 'BLOCK' && rb.x < LOS && dist(rb, QB) <= PR.CHECK_REL) {
        let best = null, bd = 1e9; free.forEach(function (d) { const q = dist(d, QB); if (q < bd) { bd = q; best = d; } });
        if (best) { setRoute(rb, ['BLOCK', 0, 0]); rb.mode = 'pblock'; rb.pr = best; rb.prHelp = null; best.bl = rb; free.splice(free.indexOf(best), 1); bl.push(rb); emit('CHECK_STAY', { back: rb.id, rusher: best.id }); }
      }
    }
    bl.forEach(function (b) { if (b.pr) return; let best = null, bd = 1e9; rushers.forEach(function (d) { if (!d.bl) return; const q = Math.abs(d.y - b.y); if (q < bd) { bd = q; best = d; } }); if (best && bd <= PR.HELP_R) { b.prHelp = best; best.help++; } });
    rushers.forEach(function (d) {
      if (!d.bl) return;
      d.tb = clamp(PR.B0 + PR.BK * ((d.bl.pos === 'OL' ? d.bl.rt.blk : PR.BACK_BLK) - d.rt.def) + (rng() * 2 - 1) * PR.NOISE, PR.BMIN, PR.BMAX) / (C.CROWD || 1) + PR.HELP * d.help + (Math.abs(d.y0 - MID) > PR.EDGE_Y ? 0 : PR.IN_EXTRA);      /* v0.39: the middle holds longer */
      if (LN) lineInit(d);      /* v0.66: no beat time: the contest decides */
    });
  }
  function proStep(dt) {
    const t = state.t;
    rushers.forEach(function (d) {
      if (d.mode !== 'rush') return;
      if (t < RHOLD) { stand(d); return; }
      const RB2 = state.qb.roll && state.qb.roll.k === 'boot' && BD.ROLL;      /* v1.02 (SIM): the bootleg's run fake: a rusher on the boot side may bite on it (ROLL.BITE_P, his own coin) and chase the fake toward the mesh until BOOT_FAKE + BITE_T s; one who stays home keeps contain on the QB */
      if (RB2) { if (d.bootBite === undefined) { d.bootBite = Math.sign(d.y0 - MID) === state.qb.roll.s && rng() < RB2.BITE_P; if (d.bootBite) emit('BITE', { def: d.id, fake: 'BOOT' }); } if (d.bootBite && t < RB2.BOOT_FAKE + RB2.BITE_T) { bodyMove(d, LOS - 2, MID - state.qb.roll.s * 3, d.spdFull, dt, true); return; } }
      const b = d.bl;
      const edge0 = Math.abs(d.y0 - MID) > PR.EDGE_Y;
      if (!b || (t >= d.tb && (!edge0 || !d.eng || d.x <= QB.x + PR.EDGE_SHED_X || t >= d.tb + PR.EDGE_LATE))) { d.mode = 'qbchase'; d.cd = b && edge0 && d.x < QB.x - 0.5 ? t + PR.EDGE_TURN : t; if (b) { bodySync(d); d.bv = Math.max(d.bv, d.spdFull * (edge0 ? PR.BURST : RU && RU.BURST_IN !== undefined ? RU.BURST_IN : PR.BURST_IN)); if (!edge0 || d.x > QB.x) d.bh = Math.atan2(QB.y - d.y, QB.x - d.x); }      /* v0.39: an edge ridden past the QB keeps his heading: he has to turn back */ emit('PRESSURE', BD ? { rusher: d.id, t: r2(t), blocker: b ? b.id : null, move: b ? (d.ctr ? 'counter' : d.move || null) : null, dbl: (d.help || 0) > 0, blitz: d.pos !== 'DL' } : { rusher: d.id, t: r2(t) }); return; }      /* v1.01: who beat whom, with what (speed rush, power, a counter), through a double team, a blitzer */      /* he beats the block with a burst (v0.39: an engaged edge only once he is ridden to the QB's depth, or EDGE_LATE s after his time) */
      const side = Math.sign(d.y0 - MID) || 1, edge = Math.abs(d.y0 - MID) > PR.EDGE_Y;
      /* v0.39 the pocket: an EDGE rusher's path goes around the corner, wide of the QB (QB.y + EDGE_W) and on past him (EDGE_DEEP behind),
         and the tackle rides him further back; an INSIDE rusher comes straight at the QB but the guards and center anchor at FLOOR yd behind the line */
      let ax, ay;
      if (edge) { ax = Math.min(QB.x - PR.EDGE_DEEP, d.x - (d.eng && d.x < QB.x + 0.5 ? 2 : 0)); ay = (qbm.y0 === null ? QB.y : qbm.y0) + side * PR.EDGE_W; }      /* the arc is set off the pocket's spot, so a QB who slides toward an edge slides into him */
      else { ax = QB.x; ay = QB.y + side * 0.3; }
      const dx = ax - d.x, dy = ay - d.y, dd = Math.hypot(dx, dy) || 1, ux = dx / dd, uy = dy / dd;
      if (!d.eng) {
        bodyMove(d, ax, ay, d.spdFull * (RU && RU.APPROACH ? RU.APPROACH : PR.APPROACH), dt, true);
        chase(b, d.x + ux * PR.CONTACT, d.y + uy * PR.CONTACT, PR.SET_SPD, dt);
        if (dist(d, b) <= PR.ENGAGE) { d.eng = true; d.wasEng = b.id; emit('BLOCK', { blocker: b.id, defender: d.id }); }
        return;
      }
      if (thr) { stand(d); stand(b); return; }      /* the ball is out: the fight stops where it is */
      let v = clamp(PR.PUSH0 + PR.PUSHK * (d.rt.def - (b.pos === 'OL' ? b.rt.blk : PR.BACK_BLK)), PR.PUSH_MIN, PR.PUSH_MAX) / (1 + PR.HELP_PUSH * d.help);
      if (LN) v = lineStep(d, b, edge, dt);      /* v0.66: the contest moves him (and may free him) */
      else if (edge) v *= PR.EDGE_PUSH;      /* the edge is run around the arc (faster), but past the QB */
      if (RU) v += RU.BASE * clamp(1 + RU.BASE_K * (d.rt.def - (b.pos === 'OL' ? b.rt.blk : PR.BACK_BLK)) + RU.BASE_L * d.lev, 0.2, 2) / (1 + PR.HELP_PUSH * d.help);      /* v1.49: the pocket is driven back: the pair moves toward the QB, faster when he is winning, slower when doubled */
      if (!edge) { const fl = LOS - (RU ? RU.FLOOR : PR.FLOOR); v *= clamp((d.x - fl) / (RU ? RU.FLOOR_SOFT : PR.FLOOR_SOFT), 0, 1); }      /* inside: the push dies out as he reaches the anchor point (a pocket the QB can step up into) */
      d.x += ux * v * dt; d.y += uy * v * dt; d.vx = ux * v; d.vy = uy * v; d.facing = Math.atan2(uy, ux);
      b.x = d.x + ux * PR.CONTACT; b.y = d.y + uy * PR.CONTACT; b.vx = d.vx; b.vy = d.vy; b.facing = Math.atan2(-uy, -ux);
      if (dist(d, QB) <= PR.COLLAPSE) { d.tb = t; }      /* driven into the QB: he is free next step */
    });
    ols.concat(recs).forEach(function (h) {      /* a helper stands beside the pair he doubles */
      if (!h.prHelp || h.pr) return; const d = h.prHelp; if (d.mode !== 'rush' || !d.eng) { if (h.pos === 'OL' && d.mode !== 'rush') freeBlocker(h, dt); return; }
      chase(h, d.x + (QB.x - d.x) * 0.15, d.y + (Math.sign(h.y - d.y) || 1) * 0.8, PR.SET_SPD, dt);
    });
  }
  function updRushers(dt) {
    const t = state.t, prog = clamp((t - RHOLD) / (tSack - RHOLD), 0, 1);
    rushers.forEach(function (d) {
      if (d.mode === 'pursue') { if (state.t < d.stun) { stunStep(d, dt); return; } pursue(d, carrier, d.spdFull, dt, C.PURSUE_LEAD); return; }
      if (d.mode === 'ball') { moveToward(d, landSpot.x, landSpot.y, CT && CT.OWN_SPD ? d.spdFull : wrS * C.TRACK_MULT * C.TRACK_DEF, dt); return; }      /* v0.53 (SIM): his own speed */
      if (d.mode !== 'rush') return;
      if (PR) return;      /* v0.38: proStep moves them */
      if (t < RHOLD) return;
      let f = C.RUSH_LOCK * Math.min(prog / 0.8, 1);
      if (d === winner) f = prog < 0.8 ? f : C.RUSH_LOCK + (1 - C.RUSH_LOCK) * ((prog - 0.8) / 0.2);
      if (thr) { if (d.fz === null) d.fz = Math.min(f, d === winner ? C.RUSH_LOCK : f); f = d.fz; }
      const nx = d.x0 + (QB.x - d.x0) * f, ny = d.y0 + (QB.y - d.y0) * f;
      d.vx = (nx - d.x) / dt; d.vy = (ny - d.y) / dt; d.facing = Math.atan2(QB.y - d.y0, QB.x - d.x0); d.x = nx; d.y = ny;
    });
    if (PR) { proStep(dt); ols.forEach(function (o2) { if (o2.mode === 'block' && !o2.pr && !o2.prHelp && t >= RHOLD) freeBlocker(o2, dt); else if (o2.pr && o2.pr.mode !== 'rush') freeBlocker(o2, dt); }); return; }
    ols.forEach(function (o2) {
      if (o2.mode !== 'block' || t < RHOLD) return;
      if (BD && o2.man && o2.man.mode !== 'rush') { if (state.phase === 'live') freeBlocker(o2, dt); return; }      /* v0.34 (SIM): his man is past him or chasing: he keeps moving with the play */
      let best = null, bd = 1e9;
      rushers.forEach(function (d) { if (d.mode !== 'rush') return; const q = Math.abs(d.y0 - o2.y0); if (q < bd) { bd = q; best = d; } });
      if (best && bd < 2.6) { if (BD) o2.man = best; const nx = o2.x0 + (best.x - o2.x0) * 0.55, ny = o2.y0 + (best.y - o2.y0) * 0.55; if (BD) { o2.vx = (nx - o2.x) / dt; o2.vy = (ny - o2.y) / dt; } o2.x = nx; o2.y = ny; o2.facing = Math.PI; }
    });
  }
  /* ---------- v0.37 STAGE 3: COVERAGE RULES (SIM; BD.COVER) ----------
     Each zone defender of a FULL / ADVANCED scheme gets a role from his zone: FLAT, HOOK, THIRD (outside / middle), HALF, QUARTER.
     Receivers are numbered from the sideline in: #1 outside, #2, #3.
     COVER 3 flat (1-high): jumps a receiver in the flat; with none there he sinks under #1 (walls the out and the curl).
     COVER 2 corner (2-high flat): re-routes #1 short; once #1 is past SQUAT_X he lets him go to the safety and squats outside (the corner-route hole).
     Outside THIRD: carries #1 vertical; if #1 breaks short he takes #2 vertical into his third.
     QUARTERS: the inside safety reads #2: #2 vertical = he takes him; else he helps over the top of #1. The quarter corner carries #1.
     HOOK, HALF, middle THIRD: as before (plus: a crosser leaving a short zone is passed on). Man: leverage by help, press with no help. */
  /* v0.59 (SIM): ZONE SPACING. A zone has no gaps: each zone defender owns the grass out to halfway to the next zone defender at his level
     (underneath or deep), and the outside man owns it to the sideline. Each zone's half-width becomes at least that. The role (flat, hook,
     third, quarter...) is still read from the zone as drawn (hw0). */
  /* v0.59 (SIM): ROTATING OUT OF A DISGUISE. When the defense shows one look and plays another, each coverage player takes the job nearest
     where he is lined up (his own side's flat or third, the receiver across from him), not the job that came with his place in a list.
     A best fit at the snap (the least total distance for the whole defense); a linebacker or lineman costs extra on a deep zone or on a wide receiver in man.
     The banjo pair keeps its own jobs. */
  function rotateJobs() {
    const ds = defs.filter(function (d) { return d.cov && (d.cov.type === 'zone' || d.cov.type === 'man') && !(banjo && banjo.d.indexOf(d) >= 0); });
    const jobs = ds.map(function (d) { return d.cov; }), pairs = [];
    ds.forEach(function (d, i) { jobs.forEach(function (c, j) {
      let cost;
      if (c.type === 'zone') cost = Math.abs(d.y - c.zy) + 0.5 * Math.abs(d.x - (LOS + c.depth));
      else { const r = recs[c.r]; cost = r ? Math.hypot(d.x - r.x, d.y - r.y) : 99; }
      if (d.pos !== 'DB' && (c.deep || (c.type === 'man' && c.r <= 2))) cost += CV.ROT_POS;
      pairs.push({ i: i, j: j, c: cost });
    }); });
    const n = ds.length, M = []; for (let i = 0; i < n; i++) M.push([]); pairs.forEach(function (p) { M[p.i][p.j] = p.c; });
    const asg = hungarian(M), out = []; for (let i = 0; i < n; i++) out[i] = jobs[asg[i]];
    ds.forEach(function (d, i) { d.cov = out[i]; d.pmRole = null; });
  }
  function hungarian(a) {      /* the least total cost, one job each (the Hungarian method, O(n^3)); returns job index per row */
    const n = a.length, INF = 1e18, u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0), p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const minv = new Array(n + 1).fill(INF), used = new Array(n + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) { const cur = a[i0 - 1][j - 1] - u[i0] - v[j]; if (cur < minv[j]) { minv[j] = cur; way[j] = j0; } if (minv[j] < delta) { delta = minv[j]; j1 = j; } }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const r = new Array(n); for (let j = 1; j <= n; j++) r[p[j] - 1] = j - 1; return r;
  }
  function zoneSpace() {
    [true, false].forEach(function (deep) {
      const z = defs.filter(function (d) { return d.cov && d.cov.type === 'zone' && !!d.cov.deep === deep; }).sort(function (a, b) { return a.cov.zy - b.cov.zy; });
      z.forEach(function (d, i) {
        const cv = d.cov; if (cv.hw0 === undefined) cv.hw0 = cv.hw;
        const lo = i === 0 ? 0 : (z[i - 1].cov.zy + cv.zy) / 2, hi = i === z.length - 1 ? C.FIELD_W : (cv.zy + z[i + 1].cov.zy) / 2;
        cv.hw = Math.max(cv.hw0, cv.zy - lo, hi - cv.zy);
      });
    });
  }
  function pmRole(d, cv) {
    if (d.pmRole) return d.pmRole;
    const lsc = state.live ? LIVE_BY_ID[state.live.scheme] : null, hi = lsc ? lsc.hi : 1, dy = Math.abs(cv.zy - MID); const HW = cv.hw0 !== undefined ? cv.hw0 : cv.hw;      /* v0.59: the zone as drawn */
    let role;
    if (cv.deep) role = d.pos === 'LB' ? 'mof' : HW <= CV.QTR_HW && (hi >= 2 || !CV.SLOTS) ? 'quarter' : hi >= 2 ? 'half' : dy < 3 ? 'mof' : 'third';      /* v0.59 (SLOTS): a narrow deep zone is a quarter only in a 2-high shell; a 1-high scheme's 7-yd thirds are thirds */
    else role = dy >= CV.FLAT_DY ? (hi >= 2 && d.pos === 'DB' ? 'cflat' : 'flat') : 'hook';      /* only a corner squats; a linebacker in a 2-high flat plays it like Cover 3 */
    d.pmRole = role; return role;
  }
  function numbersOn(side) {      /* the receivers on that side, outside first (blockers left out) */
    return recs.filter(function (r) { return r.rtype !== 'BLOCK' && Math.sign((r.y0 === undefined ? r.y : r.y0) - MID) === side; })
      .sort(function (a, b) { return Math.abs(b.y0 - MID) - Math.abs(a.y0 - MID); });
  }
  function deepX(d, r) {      /* a deep defender on a receiver: never comes forward while he runs at him; keeps CUSH yd over him (backpedals early) */
    return r.vx > 2 ? Math.max(d.x, r.x + CV.CUSH) : Math.max(r.x + 1.5, Math.min(d.x, r.x + CV.CUSH));
  }
  /* v0.98 (SIM, COVER.KEEP): a deep defender keeps his cushion by giving ground BEFORE the receiver gets to it: with a receiver running at him he backs off
     (opens and runs), faster as the cushion runs out: standing still KEEP_RUN yd before the cushion, the receiver's own speed at the cushion. Before, he
     stood still until the receiver was 3.5 yd off, then had to start from nothing, and a vertical ran past him by 2-4 yd while the ball was in the air.
     A faster receiver than he is (SPEED_K a yd/s of edge) gets more cushion. */
  function deepChase(d, r, ty, spd, dt) {
    const K = CV.KEEP; if (!K || !(r.vx > 2)) return chase(d, deepX(d, r), ty, spd, dt);
    const cush = CV.CUSH + K.SPEED_K * Math.max(0, (r.spd || 0) - d.spdFull), g = d.x - r.x;
    if (g < cush) return chase(d, r.x + cush, ty, spd, dt);
    const vb = Math.min(d.spdFull, r.vx * clamp(1 - (g - cush) / K.RUN, 0, 1));
    chase(d, d.x + Math.max(vb, 0.3) * 0.5, ty, Math.min(spd, Math.max(vb, Math.abs(ty - d.y) * 2)), dt);
  }
  function ZLp(d, r, dt) {      /* v1.66 (BODY.ZLANE, PM): a flat or curl-flat defender playing a short receiver walls off the throwing lane CUSH yd from him at SHORT_CLOSE of his speed, once the receiver has broken (before: he jumped to a yard off him at full speed) */
    const ZL = BD && BD.ZLANE && BD.ZLANE.ON && BD.ZLANE.PM ? BD.ZLANE : null; if (!ZL || r.brkT === undefined || state.t < r.brkT) return false;
    const qx = QB.x - r.x, qy = QB.y - r.y, qd = Math.hypot(qx, qy) || 1; chase(d, r.x + qx / qd * ZL.CUSH, r.y + qy / qd * ZL.CUSH, d.spd * (ZL.SPD || C.SHORT_CLOSE), dt); return true;
  }
  function pmStep(d, cv, t, dt) {
    if (t < d.delay + C.ZONE_DELAY) return false;
    if (thr && state.ball.state === 'air') return false;
    const role = pmRole(d, cv), side = Math.sign(cv.zy - MID) || 1, nums = numbersOn(side), r1 = nums[0], r2 = nums[1];
    const flatMan = function () { let best = null, bd = 1e9; recs.forEach(function (r) { if (r.rtype === 'BLOCK') return; if (Math.abs(r.y - cv.zy) < cv.hw + 2 && r.x < LOS + CV.FLAT_X && Math.sign(r.y - MID) === side) { const q = dist(d, r); if (q < bd) { bd = q; best = r; } } }); return best; };
    if (role === 'flat') {
      const f = flatMan(); if (f) { if (ZLp(d, f, dt)) return true; chase(d, f.x + 1, f.y, d.spdFull * (DS ? 1 : C.PRE_DEF), dt); return true; }
      if (!r1) return false;
      chase(d, clamp(r1.x - 1, LOS + 4, LOS + CV.SINK_X), cv.zy * 0.4 + r1.y * 0.6, d.spd * C.SHORT_CLOSE, dt); return true;
    }
    if (role === 'cflat') {
      const f = flatMan(); if (f && f !== r1) { if (ZLp(d, f, dt)) return true; chase(d, f.x + 1, f.y, d.spdFull * (DS ? 1 : C.PRE_DEF), dt); return true; }
      if (!r1) return false;
      if (r1.x - LOS < CV.SQUAT_X) { if (ZLp(d, r1, dt)) return true; chase(d, r1.x + 1, r1.y + side * 0.5, d.spdFull * (DS ? 1 : C.PRE_DEF), dt); return true; }
      chase(d, LOS + CV.SQUAT_X, clamp(r1.y + side * 1.5, 1.5, FW - 1.5), d.spd * C.SHORT_CLOSE, dt); return true;      /* he lets #1 go deep and squats */
    }
    if (role === 'third' && r1) {
      if (r1.x - LOS > 6 && r1.vx > 2) { deepChase(d, r1, r1.y + side * 0.5, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, r1)), dt); return true; }
      if (r2 && r2.x - LOS > 8 && r2.vx > 3 && Math.abs(r2.y - cv.zy) < cv.hw + 2) { deepChase(d, r2, r2.y, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, r2)), dt); return true; }
      moveToward(d, Math.max(LOS + 12, d.x), cv.zy, d.spd * C.DEEP_DROP, dt); return true;
    }
    if (role === 'quarter') {
      const inside = Math.abs(cv.zy - MID) < CV.QTR_IN;
      if (!inside) {
        if (!r1) return false;
        if (CV.QTR_SINK && r2 && r1.x - LOS < CV.QREAD_X + 3 && (r1.vx || 0) < 2 && r2.x - LOS > CV.QREAD_X) { chase(d, Math.max(d.x - 0.2, r2.x + 2), r2.y + (r2.vy || 0) * CV.QTR_LEAD, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, r2)), dt); return true; }      /* v0.52: #1 stopped short: the quarter corner stays deep over #2 (the corner route) */
        deepChase(d, r1, r1.y, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, r1)), dt); return true;
      }
      const k = r2 || r1; if (!k) return false;
      if (k.x - LOS > CV.QREAD_X && k.vx > 2.5) { deepChase(d, k, k.y + (CV.QTR_LEAD ? (k.vy || 0) * CV.QTR_LEAD : 0), Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, k)), dt); return true; }      /* v0.52: he leads #2's break */
      if (r1) { chase(d, Math.max(r1.x + CV.QHELP_X, LOS + CV.QHELP_MIN), r1.y * 0.4 + cv.zy * 0.6, d.spd * C.DEEP_CLOSE, dt); return true; }      /* he helps over the top of #1 (deep): the dig under him is open */
      return false;
    }
    if (role === 'half') {      /* COVER 2 safety: the deepest threat in his half, but he works from the hash: he only gets part of the way to the sideline */
      let tg = null; recs.forEach(function (r) { if (r.rtype === 'BLOCK' || Math.sign(r.y - MID) !== side || r.x - LOS < 8) return; if (!tg || r.x > tg.x) tg = r; });
      if (!tg) return false;
      deepChase(d, tg, cv.zy + (tg.y - cv.zy) * CV.HALF_Y, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, tg)), dt); return true;
    }
    if (CV.READ) {      /* v0.56: the roles left: read rules, and a man with no one to play holds his spot */
      if (role === 'mof') return pmMof(d, cv, t, dt);
      if (role === 'hook') return pmHook(d, cv, t, dt);
      pmHold(d, cv, dt); return true;
    }
    return false;      /* hook, half, middle third: the usual zone */
  }
  /* v0.56 (SIM): a zone defender with no one in his area holds his spot: his depth (never forward), drifting with the QB's eyes */
  function pmHold(d, cv, dt) {
    const LN = d.lean || 0, zx = Math.max(LOS + cv.depth, cv.deep ? d.x : LOS + 1);
    moveToward(d, Math.min(zx, 108), cv.zy + LN, d.spd * (cv.deep ? C.DEEP_DROP : C.ZONE_DROP), dt);
  }
  /* v0.56 (SIM): MIDDLE OF THE FIELD (the Cover 3 / Cover 1 free safety, the Tampa 2 linebacker). He owns the deep middle (MOF_W yd each side;
     the linebacker MOF_W_LB). A receiver past MOF_X there going vertical, or already deep, is a threat. None: he gets to his depth over the
     middle and drifts with the QB's eyes. One: he plays over him. Two or more: he splits the two deepest, deeper than both, ready for either. */
  function pmMof(d, cv, t, dt) {
    const W = d.pos === 'LB' ? CV.MOF_W_LB : CV.MOF_W, LN = d.lean || 0;
    const th = recs.filter(function (r) { return r.rtype !== 'BLOCK' && Math.abs(r.y - MID) < W && r.x - LOS > CV.MOF_X && ((r.vx || 0) > 1.5 || r.x - LOS > 15); })
      .sort(function (a, b) { return b.x - a.x; });
    const SH = CV.SHADE || 0;      /* v1.06 (SIM, COVER.SHADE): the middle safety cheats SHADE yd toward the clearly faster receiver (SHADE_DIFF+ yd/s faster than the next): the man most likely to beat a corner deep */
    let shade = 0; if (SH) { const ws = recs.filter(function (r) { return r.rtype !== 'BLOCK' && r.pos !== 'RB'; }).sort(function (p, q) { return q.spd - p.spd; }); if (ws.length > 1 && ws[0].spd - ws[1].spd >= CV.SHADE_DIFF) shade = SH * (Math.sign(ws[0].y - MID) || 0); }
    if (!th.length) { moveToward(d, Math.max(LOS + cv.depth, d.x), FMID + LN + shade, d.spd * C.DEEP_DROP, dt); return true; }      /* v1.44: the deep middle is the field's */
    const a = th[0], b = th[1];
    if (!b) { deepChase(d, a, a.y + LN * 0.5, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, a)), dt); return true; }
    const tw = SH && Math.abs(a.spd - b.spd) >= CV.SHADE_DIFF ? SH * (Math.sign((a.spd > b.spd ? a : b).y - (a.y + b.y) / 2) || 0) : 0;      /* v1.06: between two threats, toward the faster */
    if (CV.KEEP) { deepChase(d, a, (a.y + b.y) / 2 + tw + LN * 0.5, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, a), mSpd(d, b)), dt); return true; }      /* v0.98: two threats: he keeps his cushion on the deeper one, between them */
    chase(d, Math.max(deepX(d, a), deepX(d, b)), (a.y + b.y) / 2 + LN * 0.5, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, a), mSpd(d, b)), dt); return true;
  }
  /* v0.56 (SIM): HOOK / CURL. He takes the nearest route in his area (within HOOK_R yd; a crosser leaving it is passed on). A short route: he
     plays it from on top. A vertical: he carries him (underneath, inside) to HOOK_CARRY yd past his depth, then lets him go to the safety and
     sinks under him: he walls the dig and the curl. No one: he holds his spot with the QB's eyes. */
  function pmHook(d, cv, t, dt) {
    const LN = d.lean || 0, deepEnd = LOS + cv.depth + CV.HOOK_CARRY;
    let tg = null, bd = CV.HOOK_R, sinkOn = null;
    recs.forEach(function (r) {
      if (r.rtype === 'BLOCK' || Math.abs(r.y - cv.zy) > cv.hw + 1 || r.x < LOS + 1) return;
      if (Math.abs(r.vy || 0) > CV.HAND_VY && Math.sign(r.vy) === Math.sign(r.y - cv.zy) && Math.abs(r.y - cv.zy) > cv.hw * CV.HAND_K) return;      /* a crosser leaving his zone is passed on */
      if (r.x > deepEnd) { if (!sinkOn || r.x < sinkOn.x) sinkOn = r; return; }      /* past his carry: the safety's man; he sinks under him */
      const q = dist(d, r); if (q < bd) { bd = q; tg = r; }
    });
    if (tg) {
      if ((tg.vx || 0) > 2 && tg.x > LOS + cv.depth - 1) { chase(d, Math.min(tg.x - 1, deepEnd), tg.y - Math.sign(tg.y - MID) * 0.8, Math.min(d.spdFull, Math.max(d.spd * C.SHORT_CLOSE, tg.spd)), dt); return true; }      /* carry the vertical, inside and under */
      const tx = (tg.vx || 0) > C.MAN_BAIL_VX && d.x > tg.x + 0.5 ? Math.max(tg.x + 0.5, d.x) : tg.x + 0.5;
      if (ZLp(d, tg, dt)) return true;
      chase(d, tx, tg.y, d.spd * C.SHORT_CLOSE, dt); return true;
    }
    if (sinkOn) { moveToward(d, Math.max(d.x, LOS + cv.depth + 2), cv.zy * 0.5 + sinkOn.y * 0.5 + LN * 0.5, d.spd * C.ZONE_DROP, dt); return true; }      /* under the vertical he let go: the dig and curl window */
    pmHold(d, cv, dt); return true;
  }

  /* v0.44 SCRAMBLE DEFENSE (SIM; BD.SMART.PL_*): when the scramble drill starts, every zone defender PLASTERS: he takes the nearest receiver
     in his area (deep men take deep receivers, man defenders stay on their men) and plays him like man, over the top if deep, underneath if
     short. A zone defender left with no one SPIES the QB: he mirrors him a few yards past the line, and comes up once the QB gets near it. */
  function plasterInit() {
    const taken = {}; defs.forEach(function (d) { if (d.cov && d.cov.type === 'man') taken[d.cov.r] = 1; });
    const zs = defs.filter(function (d) { return d.mode === 'cover' && d.cov && d.cov.type !== 'man'; }).sort(function (a, b) { return a.x - b.x; });      /* v0.44: the underneath men pick first (the nearest receivers), then the deep men take what is left, deep ones first */
    zs.forEach(function (d) {
      const deep = d.x - LOS >= SM.PL_DEEP; let best = null, bd = SM.PL_R;
      recs.forEach(function (r, i) { if (taken[i] || r.rtype === 'BLOCK' || r.mode !== 'route') return; if (deep && r.x - LOS < SM.PL_DEEP - 4) return; const q = dist(d, r); if (q < bd) { bd = q; best = i; } });
      if (best === null && deep) { const side = Math.sign(QB.y - MID) || 1; let b2 = 1e9; recs.forEach(function (r, i) { if (taken[i] || r.rtype === 'BLOCK' || r.mode !== 'route') return; const q = dist(d, r) - (Math.sign(r.y - MID) === side ? 4 : 0); if (q < b2 && q < SM.PL_R * 1.5) { b2 = q; best = i; } }); }      /* a deep man with no deep receiver drops on top of the nearest one, the QB's side first */
      if (best !== null) { taken[best] = 1; d.plast = { r: best }; } else d.plast = deep ? { deep: true } : { spy: true };
    });
    emit('PLASTER', { n: zs.length });
  }
  function plasterStep(d, dt) {
    if (!state.plaster) { state.plaster = true; plasterInit(); }
    const P = d.plast; if (!P) return false;
    if (P.deep) return false;      /* nobody near: he keeps his deep zone */
    if (P.spy) {
      const near = QB.x >= LOS - SM.SPY_COME, tx = near ? QB.x + 0.5 : Math.max(LOS + SM.SPY_X, Math.min(d.x, LOS + SM.SPY_X + 3)), ty = QB.y;
      chase(d, tx, ty, d.spdFull * (near ? 1 : SM.SPY_K), dt); return true;
    }
    const r = recs[P.r], deep = d.x - LOS >= SM.PL_DEEP - 2, side = Math.sign(QB.y - r.y) || 0;
    const tx = deep ? Math.max(r.x + SM.PL_OVER, d.x - 0.5) : r.x - SM.PL_UNDER, ty = r.y + (deep ? 0 : side * 0.8);      /* deep: over the top, never closer; short: underneath, toward the QB */
    chase(d, tx, ty, Math.max(r.spd, d.spdFull) * 0.97, dt); return true;
  }
  /* v0.54 (SIM): MAN COVERAGE AS A CHASE. The defender plays the receiver as he saw him a reaction time ago (REACT, less for a better defender):
     that spot, carried forward along the receiver's velocity at that moment. So he runs with him stride for stride on a straight line, and on a
     break he keeps going the old way for his reaction time before he turns (the body model then sets how fast he can turn and brake).
     He aims OVER yd over the top (downfield of him) plus the Stage 3 leverage (outside with 1-high help; inside, and trailing underneath with
     2-high help), never comes forward to close his cushion while the receiver is still going deep (he gives ground, faster as the
     cushion runs out, so he is up to speed when the receiver gets to him), and runs at the receiver's speed plus GAIN
     yd/s for each yd he is off his spot, capped at his own top speed. A slower defender loses ground; a faster one closes. */
  function manStep(d, r, under, lev, dt) {
    const rt = (d.rt && d.rt.def) || 5, tau = d.press && MN.PRESS_TAU ? MN.PRESS_TAU : clamp(MN.REACT - MN.REACT_DEF * (rt - 5), MN.REACT_MIN, MN.REACT_MAX), H = r.h, n = H.length;
    const k = Math.min(n - 1, Math.round(tau / C.DT)), p = H[n - 1 - k], p0 = H[Math.max(0, n - 2 - k)];
    let vx = (p.x - p0.x) / C.DT, vy = (p.y - p0.y) / C.DT;
    if (MN.READ_DECEL) { const j = Math.round(0.1 / C.DT), pa = H[Math.max(0, n - 1 - k - j)], pb = H[Math.max(0, n - 2 - k - j)], vxa = (pa.x - pb.x) / C.DT, ax = (vx - vxa) / (j * C.DT); if (ax < -MN.READ_DECEL && vx > 0) vx = Math.max(0, vx + ax * tau); }      /* v1.22 (SIM, MAN.READ_DECEL): he reads the receiver sinking his hips: when the receiver (as he saw him) is slowing down by READ_DECEL+ yd/s2 going deep, he plays where that slowing takes him (no longer where full speed would), so he does not run past a stop route */
    const edge = MN.SPEED_K && r.pos !== 'RB' ? Math.max(0, (r.spd || 0) - d.spdFull) : 0, cushK = 1 + (MN.SPEED_CUSH || 0) * edge;      /* v0.98 (SIM): against a receiver faster than he is (edge yd/s), he plays SPEED_K yd a yd/s of edge deeper and gives ground SPEED_CUSH x sooner: he concedes the short throw to stay on top */
    const ovr = MN.OVER + (d.offOver || 0);      /* v1.34: off coverage plays further over the top */
    let tx = p.x + vx * tau + ovr + under + (MN.SPEED_K || 0) * edge, ty = p.y + vy * tau + lev;
    if (MN.MIRROR && p.x < LOS) tx = Math.max(tx, Math.min(d.x, LOS + MN.MIRROR));      /* v0.55: a back still in the backfield: he mirrors him from depth instead of running into the backfield */
    if (vx > 1 && tx < d.x) {      /* the receiver is coming at him from under his cushion: he never comes forward; he gives ground, faster as the cushion runs out */
      const g = d.x - (p.x + vx * tau), vb = Math.min(d.spdFull, Math.max(MN.BACKPEDAL, vx * clamp(1 - (g - ovr - (MN.SPEED_K || 0) * edge) / (MN.CUSH * cushK), 0, 1)));
      chase(d, d.x + vb * 0.5, ty, Math.min(d.spdFull, Math.hypot(vb, (ty - d.y) * MN.GAIN)), dt); return;
    }
    const off = Math.hypot(tx - d.x, ty - d.y), spd = Math.min(d.spdFull, Math.hypot(vx, vy) + MN.GAIN * off);
    chase(d, tx, ty, spd, dt);
  }
  /* v1.04 (SIM) QB SPY. One coverage player (the linebacker nearest the middle who isn't blitzing; else the nearest-middle cover man) leaves his job
     and mirrors the QB SPY.DEPTH yd past the line. If the QB breaks the pocket or steps up to the line, the spy comes after him (he becomes a rusher:
     a tackle behind the line is a sack). Whatever he was covering is left open: that is the price of a spy. */
  function spyPick() {
    let best = null, bs = 1e9; defs.forEach(function (d) { if (d.mode !== 'cover') return; const s = Math.abs(d.y - MID) + (d.pos === 'LB' ? 0 : 20) + (d.x - LOS > 12 ? 10 : 0); if (s < bs) { bs = s; best = d; } });
    spyWant = null; if (!best) return; best.spy = true; state.spy = best.id; emit('SPY', { def: best.id, pos: best.pos });
  }
  function spyStep(d, dt) {
    const SP = BD.SPY;
    if (state.t < SP.T0) return false;
    if (qbm.loose || QB.x >= LOS - SP.COME) {      /* he goes: now a rusher on the QB */
      const i = defs.indexOf(d); if (i >= 0) { defs.splice(i, 1); rushers.push(d); d.mode = 'qbchase'; d.cd = state.t; d.stun = 0; d.spy = false; emit('SPY_GO', { def: d.id }); } return true;
    }
    chase(d, LOS + SP.DEPTH, clamp(QB.y, 2, FW - 2), d.spdFull * SP.K, dt); return true;
  }
  function updDefenders(dt0) {
    const t = state.t;
    if (banjo) banjoStep();
    if (spyWant && !state.spy) spyPick();
    defs.forEach(function (d) {
      const dt = d.dropK && d.cov && d.cov.type === 'zone' && d.mode !== 'pursue' ? dt0 * d.dropK : dt0;      /* v0.27 = phone v3.25: a fake blitz's dropping lineman, in every zone move and breaking on the ball */
      if (d.tb && state.t >= d.tb && d.mode === 'cover' && state.ball.state === 'air') { d.tb = 0; d.mode = 'ball'; }      /* v0.25: the blind time is over: he breaks on the ball */
      if (d.mode === 'ball') { if (CT && CT.OWN_SPD) { const tu = CT.THRU && CT.THRU_DEF && thr && thr.rec && thr.rec.thruU; moveToward(d, landSpot.x + (tu ? tu.x * CT.THRU_DEF : 0), landSpot.y + (tu ? tu.y * CT.THRU_DEF : 0), d.spdFull, dt); return; }      /* v1.62 (CATCH.THRU_DEF): with the target running through the catch, a defender breaks to where he is going (THRU_DEF yd past the spot) */ const und = d.cov && d.cov.type === 'man' && recs[d.cov.r].x > d.x + C.MAN_UNDER; moveToward(d, landSpot.x, landSpot.y, wrS * (und ? 1 : C.TRACK_MULT) * C.TRACK_DEF, dt); return; }      /* v0.53 (SIM): his own speed */      /* v0.25 = v3.19: 1.0 x (not 1.15) when underneath his man */
      if (d.mode === 'pursue') { if (state.t < d.stun) { stunStep(d, dt); return; } pursue(d, carrier, d.spdFull, dt, C.PURSUE_LEAD); return; }
      if (d.mode !== 'cover') { stand(d); return; }
      if (d.spy) { if (state.ball.state === 'held' && !carrier) { if (spyStep(d, dt)) return; } else { d.spy = false; if (state.ball.state === 'air') { d.mode = 'ball'; return; } } }      /* v1.04: the spy mirrors the QB; once the ball is out he goes to it */
      if (d.bite && t >= d.bite.t0 && t < d.bite.t1 && state.ball.state === 'held') { chase(d, d.bite.x, d.bite.y, d.spdFull * EY.BITE_SPD, dt); return; }      /* v0.33: he bites on the pump fake */
      if (d.jump && state.ball.state === 'held' && t < d.jump.t1) { const r = recs[d.jump.r]; chase(d, r.x + (r.vx || 0) * EY.JUMP.LEAD, r.y + (r.vy || 0) * EY.JUMP.LEAD, d.spdFull, dt); return; }      /* v1.32 (SIM, EYES.JUMP): he jumps the route the QB is staring at: drives on where the receiver is going */
      if (SM && SM.PL_R && state.scrDrill && state.ball.state === 'held' && t >= d.delay && d.cov && d.cov.type !== 'man' && plasterStep(d, dt)) return;      /* v0.44: plaster on a scramble */
      const cv = d.cov, LN = d.lean || 0;      /* v0.33 (SIM): a zone defender with no receiver to play drifts with the QB's eyes (d.lean) */
      if (t < d.delay && !(MN && MN.NO_READ && cv.type === 'man' && !(d.beatT && t < d.beatT))) { moveToward(d, d.x + 10, d.y, C.BACKPEDAL, dt); return; } /* RULES 4: backpedals while he reads (v0.68 SIM: not a man defender: his lag is in manStep) */
      if (cv.type === 'man') {
        const r = recs[cv.r];
        let ms = r.spd * C.MAN_SPD * cv.slow, ax = r.x + C.MAN_OFF, lev = 0;
        if (CV && state.live && d.pos === 'DB' && r.pos !== 'RB') {      /* v0.37 leverage: 1-high man = outside (force him in to the safety), 2-high man = inside and trail underneath, no help = inside */
          const lsc = LIVE_BY_ID[state.live.scheme], out = Math.sign(r.y - MID) || 1, hi = lsc ? lsc.hi : 1;
          if (hi === 1) lev = out * CV.LEV; else { lev = -out * CV.LEV; if (hi === 2) ax = r.x - CV.TRAIL_X; }
          if (d.lookSh) lev = d.lookSh * out * CV.LEV;      /* v1.50 (BODY.LOOK): a corner shaded inside plays inside leverage, outside plays outside (head-up keeps the coverage's rule) */
        }
        if (MN) { manStep(d, r, ax - r.x - C.MAN_OFF, lev, dt); return; }      /* v0.54 (SIM) */
        if (r.x - LOS < C.MAN_DRIVE_X && r.vx < C.MAN_DRIVE_VX && d.x > r.x + C.MAN_DRIVE_D) { chase(d, r.x + C.MAN_DRIVE_OFF, r.y, Math.max(ms, d.spdFull * (DS ? 1 : C.PRE_DEF)), dt); return; }      /* v0.25 = phone v3.32: drive downhill on a short route */
        if (r.vx > C.MAN_BAIL_VX && d.x > ax) { chase(d, Math.max(ax, d.x + r.vx * C.MAN_BAIL_LEAD), r.y, ms * C.MAN_BAIL_SPD, dt); return; }      /* v0.24 = phone v3.01: he bails with a receiver running at him, never comes forward */
        /* v0.24 = phone v2.93: more than 4 yd from his aim point he runs spdFull*.95 until within 4 (the TE/LB slow factor stays on the normal speed) */
        if (C.MAN_CATCH && t < C.MAN_CATCH_T && Math.hypot(d.x - ax, d.y - r.y) > C.MAN_CATCH_D) ms = Math.max(ms, d.spdFull * C.MAN_CATCH);
        chase(d, ax, r.y + lev, ms, dt);
      } else if (cv.live) {
        if (CV && pmStep(d, cv, t, dt)) return;      /* v0.37: the coverage's own rules (pattern match) */      /* v0.15.1: the phone's zoneStep (v1.62) for a FULL scheme; BASIC keeps the lab's own zone below */
        if (thr && state.ball.state === 'air' && dist(d, landSpot) < 6) { moveToward(d, landSpot.x, landSpot.y, d.spd * 0.8, dt); return; }      /* the ball is up and lands within 6 yd of him: he runs at it */
        const deep = cv.deep, xa = deep ? LOS + cv.depth - 9 : LOS + 1, xb = LOS + cv.depth + (deep ? 1e9 : C.SHORT_KEEP);      /* v0.24: deep box has no back edge (phone v2.93); shallow keeps to depth+11 (v2.99) */
        const inBox = function (r) { return Math.abs(r.y - cv.zy) < cv.hw && r.x >= xa && r.x <= xb; };
        let tgt = null, bd = 99;
        if (t > d.delay + C.ZONE_DELAY) {
          if (deep) {      /* v0.24 = phone v2.68/v2.93: the DEEPEST receiver in his zone at any distance; he keeps a lock while that receiver stays past xa and within hw+4 of the zone */
            let bs = -99;      /* v0.25 = phone v3.32: the most dangerous receiver: depth + 1.5 x the nearest other defender (cap 8); 3 yd wider past 10; blockers skipped */
            recs.forEach(function (r) {
              if (r.rtype === 'BLOCK' || !(Math.abs(r.y - cv.zy) < cv.hw + (r.x >= LOS + C.DEEP_WIDE_X ? C.DEEP_WIDE : 0) && r.x >= xa)) return;
              let o = 99; defs.concat(rushers).forEach(function (e) { if (e !== d) o = Math.min(o, dist(e, r)); });
              const sc = (r.x - LOS) + C.DEEP_SCORE_K * Math.min(o, C.DEEP_SCORE_CAP); if (sc > bs) { bs = sc; tgt = r; }
            });
            const lk = d.zl;
            if (lk && lk.x >= xa && Math.abs(lk.y - cv.zy) < cv.hw + C.DEEP_LOCK_W && (!tgt || tgt.x <= lk.x)) tgt = lk;
            d.zl = tgt;
          } else recs.forEach(function (r) {      /* shallow: nearest within 6; past depth+4 only if no other pass defender is within 5 yd of him (phone v2.99) */
            if (!inBox(r)) return; const q = dist(d, r);
            if (CV && Math.abs(r.vy || 0) > CV.HAND_VY && Math.sign(r.vy) === Math.sign(r.y - cv.zy) && Math.abs(r.y - cv.zy) > cv.hw * CV.HAND_K) return;      /* v0.37: a crosser leaving his zone is passed on to the next defender */
            if (r.x > LOS + cv.depth + 4 && defs.some(function (e) { return e !== d && e.mode === 'cover' && dist(e, r) < C.SHORT_ALONE; })) return;
            if (q < 6 && q < bd) { bd = q; tgt = r; }
          });
        }
        if (tgt && deep) {
          let tx = tgt.vx > C.MAN_BAIL_VX ? Math.max(tgt.x + C.DEEP_OVER, d.x) : Math.max(tgt.x + C.DEEP_OVER, Math.min(d.x, tgt.x + C.DEEP_CUSHION));      /* up to 4 yd cushion; never forward while the receiver comes at him (v3.01) */
          tx += Math.max(0, tgt.vx) * C.DEEP_LEAD;
          const ty = tgt.y + LN * 0.5;      /* v0.25 = phone v3.32: he plays the one receiver (no split); v0.33: half the eyes' pull */
          chase(d, tx, ty, Math.max(d.spd * C.DEEP_CLOSE, mSpd(d, tgt)), dt);      /* as fast as the receiver (v2.99) */
        } else if (tgt) {
          const tx = tgt.vx > C.MAN_BAIL_VX && d.x > tgt.x + 0.5 ? Math.max(tgt.x + 0.5, d.x) : tgt.x + 0.5;      /* v3.01: no charging a receiver running past him */
          const ZL = BD && BD.ZLANE && BD.ZLANE.ON ? BD.ZLANE : null;      /* v1.66 (BODY.ZLANE): an underneath zone defender walls off the throwing lane: he stands CUSH yd from the receiver on the line to the QB (NFL: the hook/curl defender sits in the window), not half a yard off him */
          if (ZL) { const qx = QB.x - tgt.x, qy = QB.y - tgt.y, qd = Math.hypot(qx, qy) || 1; chase(d, tgt.x + qx / qd * ZL.CUSH, tgt.y + qy / qd * ZL.CUSH, d.spd * C.SHORT_CLOSE, dt); }
          else chase(d, tx, tgt.y, d.spd * C.SHORT_CLOSE, dt);
        } else if (deep) moveToward(d, Math.min(LOS + cv.depth, d.x0 + t * C.DEEP_DROP_SPD, 108), cv.zy + LN, d.spd * C.DEEP_DROP, dt);      /* v2.99: deep drop 8 yd/s at .9 */
        else moveToward(d, Math.min(LOS + cv.depth, d.x0 + t * 6, 108), cv.zy + LN, d.spd * C.ZONE_DROP, dt);
      } else {
        const zx = LOS + cv.depth;
        let tgt = null;
        if (t >= d.delay + C.ZONE_DELAY) {
          const rd = cv.deep ? C.ZONE_READ_DEEP : C.ZONE_READ_SHORT; let bs = 1e9;
          recs.forEach(function (r) {
            if (Math.abs(r.y - cv.zy) > cv.hw + 1.5 || Math.hypot(r.x - zx, r.y - cv.zy) > rd) return;
            const sc = Math.hypot(r.x - zx, r.y - cv.zy) - 0.12 * (r.x - LOS) * (cv.deep ? 1 : 0);
            if (sc < bs) { bs = sc; tgt = r; }
          });
        }
        if (tgt) chase(d, tgt.x + (cv.deep ? C.DEEP_OVER : C.SHORT_OFF), tgt.y + (cv.deep ? LN * 0.5 : 0), d.spd * (cv.deep ? C.DEEP_CLOSE : C.SHORT_CLOSE), dt);
        else moveToward(d, zx, cv.zy + LN, d.spd * C.ZONE_DROP, dt);
      }
    });
  }

  /* ---------- the ball: flight, catch, interception ---------- */
  /* v0.53 (SIM): how long after the throw a defender breaks on the ball. A zone defender (eyes on the QB) or a man defender facing within SEE rad of the QB sees it leave and breaks after REACT;
     with his back to the QB (running with a receiver) he only knows when the receiver looks back and reaches: BACK_LATE s before it gets there,
     and he never sees the ball itself (p.blindBall: he can only play through the receiver's hands). */
  function catchReact(p, land, flight) {
    const f = p.facing !== undefined ? p.facing : (p.bh || 0), a = Math.atan2(QB.y - p.y, QB.x - p.x); let df = Math.abs(a - f); while (df > Math.PI) df = Math.abs(df - 2 * Math.PI);
    const rt = (p.rt && p.rt.def) || 5;
    if (df <= CT.SEE || (p.cov && p.cov.type !== 'man')) { p.blindBall = false;      /* a zone defender has his eyes on the QB even while he runs */
       return Math.max(0.05, CT.REACT - CT.REACT_DEF * (rt - 5)); }
    p.blindBall = true; return Math.max(CT.REACT, flight - CT.BACK_LATE);
  }
  /* v0.53 (SIM): the ball gets to its spot. Whoever is there plays it: every receiver and every pass defender within REACH + LUNGE yd of the spot.
     A defender who saw the ball and is INT_EDGE yd closer than the receiver plays it himself (a pick or a knock-down). Otherwise each defender who gets to the
     catch within SECURE s tries to get it out (more the sooner he is there; through the hands only if he never saw it), then the receiver tries to catch it
     (his hands, less on a lunge). No ring, no separation bonus: position at the moment the ball arrives decides it. */
  function closeT(d, L, q) {      /* how long he needs to get a hand to the spot from how he is moving now (his speed toward it, plus his acceleration) */
    const s = Math.max(0, q - CT.REACH); if (s <= 0) return 0;
    const v = Math.max(0, ((d.vx || 0) * (L.x - d.x) + (d.vy || 0) * (L.y - d.y)) / Math.max(q, 1e-6)), a = accOf(d);
    return (-v + Math.sqrt(v * v + 2 * a * s)) / a;
  }
  function catchLand(L, oob) {
    const ball = state.ball, RM = CT.REACH + CT.LUNGE;
    if (thr && thr.junk) { ball.height = 0; return incomplete('THROWN_AWAY'); }      /* v1.25 (BODY.JUNK): a throw-away: it hits the grass (or goes out of bounds) */
    let rec = null, rq = 1e9;
    recs.forEach(function (r) { if (r.rtype === 'BLOCK' && r.mode !== 'ball') return; const q = dist(r, L); if (q < rq) { rq = q; rec = r; } });
    if (rq > RM) rec = null;
    const H = thr.ln ? thr.h1 : null, over = function (p) { return H !== null && p.top !== undefined && H > p.top; };      /* v0.64: the ball's height when it gets there */
    let why0 = 'NO_RECEIVER';
    if (H !== null && H < CT.LOW) { if (!oob) return incomplete('LOW'); }
    if (rec && over(rec)) { rec = null; why0 = 'OVERTHROWN'; }      /* over his head, even jumping */
    const ds = defs.concat(rushers).filter(function (d) { return d.mode !== 'rush' && d.mode !== 'qbchase' && !over(d) && dist(d, L) <= RM + (d.spdFull || 8) * CT.SECURE + 1; })
      .map(function (d) { const q = dist(d, L); return { d: d, q: q, ta: closeT(d, L, q), saw: !d.blindBall && d.mode === 'ball' }; }).sort(function (a, b) { return a.q - b.q; });
    if (!rec && !ds.length) ball.height = 0;
    if (oob && CT.SIDELINE && rec && L.x >= 0 && L.x <= C.FIELD_LEN && rec.y > CT.SIDELINE.IN && rec.y < FW - CT.SIDELINE.IN && rng() < CT.SIDELINE.FEET) oob = false;      /* v0.73 (SIM): a ball coming down at (or past) the sideline that his man can reach with his feet still in: he catches it in bounds (the toe tap); the ball's landing spot is not where he catches it */
    if (oob) return incomplete('OOB');
    const dr = function (d) { return (d.rt && d.rt.def) || 5; };
    const lungeK = function (q) { return q <= CT.REACH ? 1 : 1 - CT.LUNGE_K * (q - CT.REACH) / CT.LUNGE; };
    const hgtK = function (p) { return H === null || p.reach === undefined ? 1 : clamp(1 - CT.HIGH_K * Math.max(0, H - p.reach) - CT.LOW_K * Math.max(0, CT.COMF - H), 0.2, 1); };      /* v0.64: a jump or a scoop is harder */
    const hpK = function (d) { return H === null || !rec || d.top === undefined || H <= Math.min(rec.reach, d.reach) ? 1 : clamp(1 + CT.HP_K * (d.top - rec.top), 0.3, 1.7); };      /* v0.64: a high ball goes to whoever gets higher */
    const ID = CT.INTD && CT.INTD.ON ? CT.INTD : null, dB = ID ? clamp((L.x - state.los - ID.FROM) * ID.K, 0, ID.MAX) : 0;      /* v1.70 (CATCH.INTD): on a ball thrown past FROM air yards, a defender in position catches more of what he gets his hands on (K a yard, up to MAX): he has had time to find it. NFL 2023: about 1 interception to 4.3 balls defended (the lab had 1 to 8), and picks on 10+ yd balls 4.7-5.1% (lab 1.3-2.7%) */
    const first = ds.find(function (e) { return e.saw && e.q <= RM; });
    if (first && (!rec || first.q <= rq - CT.INT_EDGE)) {      /* he is there first: his ball */
      const pk = clamp((rec ? CT.INT_HANDS : CT.INT_FREE) + dB + CT.INT_DEF * (dr(first.d) - 5), 0.05, 0.9) * lungeK(first.q) * hgtK(first.d);
      if (rng() < pk) return intercept(first.d);
      return incomplete(rec ? 'BROKEN_UP' : why0, first.d);
    }
    if (!rec) return incomplete(why0);
    for (let i = 0; i < ds.length; i++) {      /* defenders at the catch point try to get it out, the nearest first */
      const e = ds[i]; if (e.ta >= CT.SECURE) continue;      /* he gets to the catch while it is being secured */
      const p = clamp(CT.PBU + CT.PBU_DEF * (dr(e.d) - 5), 0.05, 0.95) * Math.pow(1 - e.ta / CT.SECURE, CT.LATE_POW || 1) * (e.saw ? 1 : CT.PBU_BLIND) * hpK(e.d);
      if (rng() < p) { if (e.saw && e.q <= RM && e.q - rq < CT.INT_EDGE && rng() < CT.TIP + dB) return intercept(e.d); return incomplete('BROKEN_UP', e.d); }
    }
    const lk = lungeK(rq), hk = hgtK(rec);
    let pc = clamp(CT.HANDS + CT.HANDS_K * (rec.cat - 5), 0.5, 0.99) * lk * hk;
    if (thr.bullet && thr.d < CT.BULLET_D) pc -= CT.BULLET_CLOSE;
    if (rng() < pc) return complete(rec);
    return incomplete(CT.MISS_WHY && lk < CT.MISS_WHY ? 'REACHED' : CT.MISS_WHY && hk < CT.MISS_WHY ? (H !== null && H > (rec.reach || 0) ? 'TOO_HIGH' : 'TOO_LOW') : 'DROPPED');      /* v1.12: a miss on a hard ball (a lunge, a jump, a scoop: catch chance cut below MISS_WHY) is named for it; DROPPED is a ball he had */
  }
  function catchChance(r, thrownDist, bullet, dd, nd, miss) {
    const acc = QB.rt.acc;
    let pc = C.CATCH_BASE + C.CATCH_GAP * Math.min(dd, 5) + C.CATCH_REC * (r.cat - 5) + C.CATCH_QB * (acc - 5)
      - C.CATCH_DEPTH * Math.max(0, thrownDist - C.CATCH_DEPTH_FROM) - C.CATCH_DEF * ((nd ? nd.rt.def : 5) - 5)
      - C.CATCH_MISS * Math.max(0, miss - C.CATCH_MISS_FROM) - (thr && thr.to.x - LOS >= C.CONTEST_DEEP ? C.CONTEST_K_DEEP : C.CONTEST_K) * Math.max(0, C.CONTEST_FROM - dd) - (bullet ? C.BULLET_PC : 0);
    pc = clamp(pc, C.PC_MIN, C.PC_MAX);
    if (dd >= C.OPEN_DD) pc = Math.max(pc, C.OPEN_PC - (bullet ? C.BULLET_PC : 0));
    return pc;
  }
  function nearestDefNot(p, skip) { let b = null, bd = 1e9; state.players.forEach(function (q) { if (q.side !== 'def' || skip(q)) return; const d = dist(p, q); if (d < bd) { bd = d; b = q; } }); return { d: b, dd: bd }; }
  function nearestDef(p) { let b = null, bd = 1e9; state.players.forEach(function (q) { if (q.side !== 'def') return; const d = dist(p, q); if (d < bd) { bd = d; b = q; } }); return { d: b, dd: bd }; }
  function intP(base, d, qbTerm) { return clamp(base + C.INT_DEF_K * (d.rt.def - 5) + (qbTerm ? C.INT_QB_K * (5 - QB.rt.acc) : 0), 0, 1); }
  function resolveLanding() {
    const L = thr.to, bullet = thr.bullet, ball = state.ball;
    ball.x = L.x; ball.y = L.y; ball.height = thr && thr.ln ? thr.h1 : CATCH_H;
    const oob = L.y <= C.OOB_MARGIN || L.y >= FW - C.OOB_MARGIN || L.x < 0 || L.x > C.FIELD_LEN;
    if (CT && thr && thr.batted) return incomplete('BATTED', batV ? rushers.concat(defs).find(function (q) { return q.id === batV.id; }) : null);      /* v0.60: knocked down at the line */
    if (CT) return catchLand(L, oob);      /* v0.53 (SIM) */
    const R = ringR(QB.rt.acc, bullet);
    let rec = null, rd = 1e9;
    recs.forEach(function (r) { const q = dist(r, L); if (q <= R && q < rd) { rd = q; rec = r; } });
    const nl = PR ? nearestDefNot(L, function (q) { return q.mode === 'rush' || q.mode === 'qbchase'; }) : nearestDef(L);      /* v0.50 (SIM): a pass rusher (still rushing or chasing the QB) does not pick off a pass that lands by him */
    if (!rec && !(nl.d && nl.dd <= C.LOOSE_R)) ball.height = 0;      /* v0.30: nobody there: the ball hits the grass */
    if (oob) return incomplete('OOB');
    if (!rec) {
      if (nl.d && nl.dd <= C.LOOSE_R && rng() < intP(C.INT_OPEN, nl.d, false)) return intercept(nl.d);
      return incomplete('NO_RECEIVER');
    }
    const nr = nearestDef(rec), dd = nr.dd;
    if (nl.d && nl.dd <= C.CONTEST_R && rd - nl.dd >= C.CONTEST_EDGE && rng() < intP(C.CONTEST_P, nl.d, true)) return intercept(nl.d);
    const pc = catchChance(rec, thr.d, bullet, dd, nr.d, rd);
    if (rng() < pc) return complete(rec);
    if (nl.d && nl.dd <= C.FAIL_R && rng() < intP(C.INT_FAIL, nl.d, true)) return intercept(nl.d);
    return incomplete('DROPPED');
  }
  function complete(r) {
    const ball = state.ball; ball.state = 'carried'; ball.carrier = r.id;
    carrier = r; r.mode = 'run'; r.catchX = r.x; r.catchT = state.t; state.yac = true;      /* v0.29: the lab hands the stick to you now */
    r.safe = BD && BD.NO_SAFE ? 0 : (r.x - LOS >= C.SAFE_LONG || state.defense === 'MAN' || (state.live && (C.SAFE_MAN.indexOf(state.live.scheme) >= 0 || state.live.man))) ? 0 : C.TK_SAFE;      /* v0.27: an ADVANCED man scheme (family M) too */      /* v0.25 = phone v3.13/v3.21 */
    emit('CATCH', BD ? { receiver: r.id, x: r2(r.x), y: r2(r.y), air: r2(r.x - LOS), room: r2(roomAt(r)) } : { receiver: r.id, x: r2(r.x), y: r2(r.y), air: r2(r.x - LOS) });      /* v1.00: room = the nearest defender when the ball got there */
    defs.concat(rushers).forEach(function (d) { d.mode = 'pursue'; d.cd = 0; d.stun = 0; d.cside = 0; d.deep = BD && BD.PURSUIT ? d.x - r.x >= BD.PURSUIT.DEEP_X : false; });      /* v0.32: after a catch, a defender 8+ yd past the catch is the deep man */
  }
  function helpOf(d) { return d.cov && d.cov.type === 'man' && thr && thr.rec && recs[d.cov.r] === thr.rec ? 'MAN' : d.pos === 'DB' && d.x0 - LOS >= 8 ? 'SAFETY' : d.pos === 'DL' ? 'LINEMAN' : 'ZONE'; }      /* v1.00: who made the play on the ball: the target's own man, a safety coming over, a zone defender, a lineman */
  function roomAt(r) { let m = 99; defs.concat(rushers).forEach(function (q) { m = Math.min(m, dist(q, r)); }); return m; }
  function incomplete(why, by) {
    state.ball.state = 'dead'; state.ball.height = 0;      /* v0.30: an incomplete pass ends on the grass */
    const ie = by ? { why: why, target: thr.rec ? thr.rec.id : null, by: by.id } : { why: why, target: thr.rec ? thr.rec.id : null }; if (BD && thr.rec) ie.room = r2(roomAt(thr.rec)); if (BD && by) ie.help = helpOf(by); emit('INCOMPLETE', ie); if (thrRec) thrRec.why = why + (ie.help ? '/' + ie.help : '');      /* v1.43: why it fell (for the by-route numbers) */      /* v0.63: who knocked it down */
    whistle('INCOMPLETE', null, 0);
  }
  function intercept(d) {
    state.ball.state = 'picked'; state.ball.carrier = d.id; d.stat.pk = 1; if (thrRec && BD) thrRec.why = 'INT/' + helpOf(d);
    emit('INTERCEPTION', BD ? { defender: d.id, x: r2(d.x), y: r2(d.y), help: helpOf(d) } : { defender: d.id, x: r2(d.x), y: r2(d.y) });
    const RT = BD && BD.RET && BD.RET.ON ? BD.RET : null;      /* v1.53 (SIM, BODY.RET; bulletin #332): the pick is run back */
    if (RT) { const own = C.FIELD_LEN - C.GOAL_X;
      if (xCap < 1e8 || d.x >= C.GOAL_X) { retInfo = { px: r2(d.x), py: r2(d.y), ex: r2(d.x), ey: r2(d.y), by: d.id, tkl: null, td: false, tb: d.x >= C.GOAL_X && xCap >= 1e8, two: xCap < 1e8, oob: false }; return whistle('INTERCEPTED', d, 0); }      /* in his own end zone: a touchback; on a two-point try: dead at once */
      retStart(d, RT, own); return; }
    whistle('INTERCEPTED', d, 0);
  }
  /* v0.64 (SIM) THE LANE: a defender the ball passes on its way (not at the catch point: catchLand has that) can get a hand on it if he sees it and it is under his top reach.
     He gets one try, where the ball passes closest to him. A lob over a linebacker goes over him; a bullet he can reach does not. */
  function facesThrow(d) { const f = d.facing !== undefined ? d.facing : (d.bh || 0), a = Math.atan2(thr.from.y - d.y, thr.from.x - d.x); let df = Math.abs(a - f); while (df > Math.PI) df = Math.abs(df - 2 * Math.PI); return df <= CT.SEE; }
  function laneCheck(b) {
    const L = thr.to;
    if (Math.hypot(L.x - b.x, L.y - b.y) <= CT.REACH + CT.LUNGE) return;
    const all = defs.concat(rushers);
    for (let i = 0; i < all.length; i++) {
      const d = all[i]; if (d.top === undefined || d.mode === 'rush' || d.mode === 'qbchase' || d.mode === 'blocked') continue;
      const st = thr.ln[d.id], q = Math.hypot(d.x - b.x, d.y - b.y);
      if (st && st.done) continue;
      if (q <= CT.LANE_R && (!st || q < st.q)) { thr.ln[d.id] = { q: q, h: b.height }; continue; }      /* still closing on it */
      if (!st) continue;
      st.done = true;      /* the ball is past him: his one try, at its closest */
      if (st.h > d.top || st.h < CT.LOW || d.blindBall || !((d.cov && d.cov.type === 'zone') || facesThrow(d))) continue;
      const rt = (d.rt && d.rt.def) || 5, hk = st.h > d.reach ? Math.max(0.2, 1 - CT.HIGH_K * 2 * (st.h - d.reach)) : 1;
      if (rngH() < clamp(CT.LANE_P + CT.LANE_DEF * (rt - 5), 0.05, 0.8) * (1 - st.q / CT.LANE_R) * hk) {
        if (rngH() < CT.LANE_INT) return intercept(d);
        return incomplete('TIPPED', d);
      }
    }
  }
  function updBall(dt) {
    const b = state.ball;
    if (b.state === 'held') { b.x = QB.x; b.y = QB.y; b.height = 1.2; }
    else if (b.state === 'air') {
      const u = (state.t - thr.t0) / thr.flight;
      if (u >= 1) { resolveLanding(); return; }
      b.x = thr.from.x + (thr.to.x - thr.from.x) * u; b.y = thr.from.y + (thr.to.y - thr.from.y) * u;
      if (thr.ln) { b.height = thr.h0 * (1 - u) + thr.h1 * u + thr.peak * 4 * u * (1 - u); laneCheck(b); return; }      /* v0.64 (SIM): the ball's real height, and the defenders it passes */
      b.height = 1.2 * (1 - u) + CATCH_H * u + thr.peak * 4 * u * (1 - u);      /* v0.30: the ball comes down to the catcher's chest (CATCH_H), not his feet: drawing only */
    } else if (b.state === 'carried') { b.x = carrier.x; b.y = carrier.y; b.height = 0.9; }
  }

  /* ---------- after the catch ---------- */
  /* v0.29: the catcher is yours. Until you touch the stick (or juke) the game runs him as before (straight, sliding away from a tackler in front);
     from your first push on, he runs where you steer, exactly like a called run (the same speeds, brake, juke and body model). The bots never steer, so they play as before. */
  /* v0.39 SIM: the carrier's wanted velocity from the stick. Stick back (b = how far) brakes him to a stop at b = STOP, and past that he runs
     backwards, up to BACK of his speed at full stick back. Sideways speed is free (up to VY_MAX), the total never more than his speed. */
  function backRun(spd, r) {
    const K = BD.BACK, b = Math.max(0, -steer.x), f = b <= K.STOP ? 1 - b / K.STOP : -K.BACK * (b - K.STOP) / (1 - K.STOP);
    const sp = f >= 0 ? spd * Math.max(f, Math.abs(steer.y)) : spd;      /* going forward: as before (a side push still runs at full speed) */
    let vy = clamp(steer.y, -1, 1) * Math.min(RC.VY_MAX, sp), vx = f >= 0 ? 0 : f * spd;
    if (r.y < 4 && vy < 0) vy *= 0.5; else if (r.y > FW - 4 && vy > 0) vy *= 0.5;
    if (f >= 0) vx = Math.sqrt(Math.max(0, sp * sp - vy * vy)) * (f > 0 ? 1 : 0);
    const m = Math.hypot(vx, vy); if (m > spd) { vx *= spd / m; vy *= spd / m; }
    return { x: vx, y: vy };
  }
  function yacStep(r, spd, dt) {
    let sp = spd * (1 - RC.BRAKE * Math.max(0, -steer.x)), vyT = clamp(steer.y, -1, 1) * Math.min(RC.VY_MAX, sp);
    if (juke && state.t - juke.t0 < RC.JUKE_T) { const jm = jkMove(spd, vyT); sp = jm.sp; vyT = jm.vy; }
    else if (juke) juke = null;
    if (r.y < 4 && vyT < 0) vyT *= 0.5; else if (r.y > FW - 4 && vyT > 0) vyT *= 0.5;
    if (BD) bodySync(r);
    let vxT = Math.sqrt(Math.max(0, sp * sp - vyT * vyT)); const k = Math.min(1, RC.ACC * dt);
    if (BD && BD.BACK && !juke) { const v = backRun(spd, r); vxT = v.x; vyT = v.y; }      /* v0.39 SIM: the stick back slows him, then turns him around (he can run backwards) */
    r.vx += (vxT - r.vx) * k; r.vy += (vyT - r.vy) * k;
    if (BD) { const cap = bodyGain(r, r.bv, Math.max(r.bv, spd * jkBoost()), dt), v = Math.hypot(r.vx, r.vy); if (v > cap) { r.vx *= cap / v; r.vy *= cap / v; } r.bv = Math.min(v, cap); }
    r.x += r.vx * dt; r.y += r.vy * dt; r.facing = Math.atan2(r.vy, r.vx);
    if (r.y <= 0.5 || r.y >= FW - 0.5) { r.y = clamp(r.y, 0, FW); emit('OUT_OF_BOUNDS', {}); return whistle(r === QB ? 'RUSH' : 'COMPLETE', null, r.x - LOS); }
    if (r.x >= C.GOAL_X) return whistle(r === QB ? 'RUSH' : 'COMPLETE', null, r.x - LOS);
  }
  function updCarrier(dt) {
    const r = carrier, spd = r.spd * C.RUN_BOOST;
    if (yacMan) { yacStep(r, spd, dt); if (state.phase !== 'live') return; }      /* v0.29: you steer him (stick / arrows, A or RT = juke) */
    else {
    let vyT = 0, near = null, nd = 1e9;
    defs.concat(rushers).forEach(function (d) { const dx = d.x - r.x; if (dx > -1 && dx < 7 && Math.abs(d.y - r.y) < 4 && dx < nd) { nd = dx; near = d; } });
    if (near) vyT = -Math.sign(near.y - r.y || 1) * 0.55 * spd;
    if (r.y < 5) vyT = Math.max(vyT, 0.5 * spd); else if (r.y > FW - 5) vyT = Math.min(vyT, -0.5 * spd);
    { const SO = BD && BD.SIDE && BD.SIDE.ON ? BD.SIDE : null, sl = Math.min(r.y, FW - r.y); if (SO && r !== QB && (sl <= SO.IN || (sl <= SO.SL && (r.y < FMID ? (r.vy || 0) < -0.5 : (r.vy || 0) > 0.5))) && defs.concat(rushers).some(function (d) { return (SO.ANY || d.x > r.x - 1) && dist(d, r) <= SO.R && !(state.t < (d.stun || 0)); })) vyT = (r.y < FMID ? -1 : 1) * SO.K * spd; }      /* v1.62 (BODY.SIDE): near the sideline with a tackler on him, he takes what he has and steps out (NFL 2023: about a third of out and flat catches end out of bounds; before, he always cut back inside within 5 yd of it) */
    let sp2 = spd; if (BD) { bodySync(r); sp2 = bodyGain(r, r.bv, spd, dt); r.bv = sp2; }      /* v0.28 body: a receiver caught standing still builds up speed */
    r.vy += (clamp(vyT, -sp2, sp2) - r.vy) * Math.min(1, 6 * dt); r.vy = clamp(r.vy, -sp2, sp2);
    r.vx = Math.sqrt(Math.max(0, sp2 * sp2 - r.vy * r.vy));
    r.x += r.vx * dt; r.y += r.vy * dt; r.facing = Math.atan2(r.vy, r.vx);
    if (r.y <= 0.5 || r.y >= FW - 0.5) { r.y = clamp(r.y, 0, FW); return whistle(r === QB ? 'RUSH' : 'COMPLETE', null, r.x - LOS); }
    if (r.x >= C.GOAL_X) return whistle(r === QB ? 'RUSH' : 'COMPLETE', null, r.x - LOS);
    }
    /* tackle attempts (RULES 7) */
    if (state.t < r.catchT + (r.safe !== undefined ? r.safe : C.TK_SAFE)) return;
    const all = defs.concat(rushers);
    if (CN && holdStep(r, C.DT, r === QB ? 'RUSH' : 'COMPLETE')) return;      /* v0.65 */
    for (let i = 0; i < all.length; i++) {
      const d = all[i];
      if (d.mode !== 'pursue' || d.cd > state.t || state.t < d.stun) continue;
      const behind = d.x < r.x, reach = behind ? C.TK_REACH_BEHIND : C.TK_REACH_HEAD, q = dist(d, r);
      if (q > reach) continue;
      state.contact = { by: d.id, runner: r.id, t: state.t };      /* v0.62 view only: the moment a tackle try starts */
      let near = 0; all.forEach(function (e) { if (dist(e, r) <= C.TK_EXTRA_R) near++; });
      const rr = r.pos === 'RB' ? r.rt.run : r.rt.spd;
      if (CN) {      /* v0.65: contact (a QB on the run can fumble; a receiver's fumbles wait for the game to count them) */
        if (contactTry(d, r, state.t < (r.jk || 0))) { if (wrap(d, r, r === QB)) return; continue; }
        d.stun = state.t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); d.cd = state.t + C.TK_COOL; emit('MISSED_TACKLE', { defender: d.id }); continue;
      }
      let p = C.TK_BASE + C.TK_DEF_K * (d.rt.def - 5) - C.TK_RUNNER * (rr - 5) + C.TK_EXTRA * (near - 1);
      if (q >= C.TK_LONG) p *= C.TK_LONG_MULT;
      p = clamp(p, C.TK_MIN, C.TK_MAX);
      if (state.t < (r.jk || 0)) { const M = RC.JUKE_M; p *= clamp(M[0] - (rr - 5) * M[1], M[2], M[3]); }      /* v0.29: a juke after the catch works as on a run */
      if (TKP) p = tkChance(d, r, p, all);
      if (rng() < p) { d.stat.tkl = 1; return whistle(r === QB ? 'RUSH' : 'COMPLETE', d, r.x - LOS + (TKP ? tkFall(d, r) : 0)); }
      d.stun = state.t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); d.cd = state.t + C.TK_COOL; if (TKP) tkStumble(r, rr);
      emit('MISSED_TACKLE', { defender: d.id });
    }
  }


  /* ---------- v0.9: the run play ---------- */
  const RC = C.RUN;
  function nearestFree(from, list, used) { let b = null, bd = 1e9; list.forEach(function (d) { if (used.indexOf(d) >= 0) return; const q = Math.abs(d.y0 - from.y0); if (q < bd) { bd = q; b = d; } }); return b; }
  function inBox(d) {      /* v0.95: a front man on a run: a lineman, anyone rushing in this call, or a backer within 8 yd deep and BOX_LB yd of the ball, or a DB within BOX_W; without a called defense, the old rule (linemen, backers and the DB4 safety within 8 yd) */
    if (!called) return d.x0 - LOS < 8 && (d.pos !== 'DB' || d.role === 'DB4');
    return d.pos === 'DL' || d.blitz || (d.x0 - LOS < 8 && Math.abs(d.y0 - MID) <= (d.pos === 'LB' ? BD.FRONTS.BOX_LB : BD.FRONTS.BOX_W));      /* a backer counts out to BOX_LB yd (a 4-3's outside backers), a DB to BOX_W */
  }
  function slotOf(name) { const all = state.players; for (let i = 0; i < all.length; i++) if (all[i].role === name) return all[i]; return null; }
  function frontMatch(spots, cands, none) {      /* v0.91: the line call: give each blocker (by his target spot) one front man so the total miss (yd across + half yd deep) is least; with none, a blocker may take nobody at that cost; at most 8 x 8, by search */
    const k = spots.length, out = new Array(k), cur = new Array(k), usedC = cands.map(function () { return false; }); let best = 1e9;
    const cost = function (i, j) { return Math.abs(cands[j].y0 - spots[i].y) + 0.5 * Math.abs(cands[j].x0 - spots[i].x); };
    (function go(i, acc) { if (acc >= best) return; if (i === k) { best = acc; for (let q = 0; q < k; q++) out[q] = cur[q]; return; }
      for (let j = 0; j < cands.length; j++) { if (usedC[j]) continue; usedC[j] = true; cur[i] = j; go(i + 1, acc + cost(i, j)); usedC[j] = false; }
      if (none !== undefined) { cur[i] = -1; go(i + 1, acc + none); } })(0, 0);
    return out.map(function (j) { return j === undefined || j < 0 ? null : cands[j]; });
  }
  function setupRun() {
    let rp = runPl;
    state.concept = runId ? rp.name : 'RUN'; state.playId = runId || 'inside'; state.run = true;
    if (rp.rush) { front = (opts_front !== undefined && opts_front !== null) ? !!opts_front : rng() < rp.FRONT_P; state.front = front; } else state.front = null;
    state.runFront = null; state.runReadOn = !!runPl.read;      /* v0.91: the back reads this run (the AI runner follows sim.info.runRead) */
    called = !!(BD && BD.FRONTS && BD.FRONTS.ON && BD.FRONTS.CALLED && state.live);      /* v0.95: the called defense is already lined up (setup); no random front */
    if (called) {
      state.runFront = 'call:' + state.live.scheme;
      rushers.forEach(function (d) { d.blitz = d.pos !== 'DL'; }); defs.forEach(function (d) { d.blitz = false; });      /* a backer or a DB who was rushing the passer in this call shoots his gap on a run */
      if (rp.rush && (opts_front === undefined || opts_front === null)) { const lsc = LIVE_BY_ID[state.live.scheme]; front = rushers.length >= 5 || !!(lsc && lsc.fam === 'B'); state.front = front; }      /* a DRAW: a blitz or a run front is a run look (the backers come); a 3- or 4-man rush with zones behind is the pass look it was made for (the backers drop) */
    } else
    if (BD && BD.FRONTS && BD.FRONTS.ON && rngH) {      /* v0.91 (SIM): the defense's run front is not always the same 4-3: WIDE (the old one), OVER (the line shifted to the TE), UNDER (away from him, the strong backer on the line), BEAR (both guards and the center covered); and a safety comes down into the box on SAFETY_P of runs. Its own stream (rngH), so nothing else moves */
      const FR = BD.FRONTS, s = Math.sign(recs[3].y - MID) || -1, fl = -s, ls = rushers.filter(function (d) { return d.pos === 'DL'; }), bs = defs.filter(function (d) { return d.pos === 'LB'; });
      let u = rngH(), nm = null; for (const k in FR.P) { u -= FR.P[k]; if (u < 0) { nm = k; break; } } nm = nm || 'wide';
      if (rp.rush && !front) nm = 'wide';      /* a draw against a pass-rush look: the defense is in its pass alignment, not a run front */
      const F = FR.SET[nm], put = function (d, a) { d.x = d.x0 = LOS + a[0]; d.y = d.y0 = MID + a[1] * fl; };
      if (F && ls.length === F.dl.length && bs.length === F.lb.length) { ls.forEach(function (d, i) { put(d, F.dl[i]); }); bs.forEach(function (d, i) { put(d, F.lb[i]); }); }
      const sd = rngH() < FR.SAFETY_P && !(rp.rush && !front), fs = defs.filter(function (d) { return d.role === 'DB4'; })[0];
      if (sd && fs) put(fs, FR.SAFETY);
      state.runFront = nm + (sd ? '+S' : '');
    }
    if (rp.jet) {      /* v1.35 JET SWEEP: WR3 comes across in jet motion and takes the ball as he passes the QB; he is the runner (recs[4]) and the back is a blocker in his place */
      motionSet({ kind: 'JET', r: 2 }, BD.MOTION, rp);
      if (state.motion) { const t2 = recs[2]; recs[2] = recs[4]; recs[4] = t2; } else { rp = runPl = C.RUNPLAYS.outside; runId = 'outside'; state.playId = 'outside'; state.concept = rp.name; }
    }
    const rb = recs[4]; rb.mode = rp.qb ? 'idle' : 'hand'; rb.route = null; if (rp.qb) rb.wasBlk = true; if (rp.qb === 'sneak') { QB.x = LOS - 1; QB.y = MID; }      /* v1.04: on a QB run the back is a blocker; a sneak is from under center */
    { const ms = rp.mesh || RC.MESH, hx = LOS + rp.hole[0], hy = MID + rp.hole[1];      /* v0.76: the runner's planned path, for drawing only (the lab shows it like a route): his spot, the mesh, the hole, and on up the field */
      state.runPath = [{ x: r2(rb.x), y: r2(rb.y) }, { x: r2(LOS + ms[0]), y: r2(MID + ms[1]) }, { x: r2(hx), y: r2(hy) }, { x: r2(hx + 8), y: r2(hy + (rp.hole[1] < -6 ? -1 : 0)) }]; }
    recs.slice(0, 4).forEach(function (r) { r.mode = 'idle'; r.route = null; r.h = [{ x: r.x, y: r.y }]; });
    const lbs = defs.filter(function (d) { return d.role.indexOf('LB') === 0; }), dbs = defs.filter(function (d) { return d.role.indexOf('DB') === 0; }), used = [];
    const pairs = [];
    ols.forEach(function (o2) { o2.pullMe = false; });
    const zoneIt = !!(state.runFront && rp.rush && front && BD.FRONTS.DRAW_ZONE);      /* v0.93: a draw against a run front: the line sees it and blocks the front zone-style (the backers it would leave to drop are not dropping) */
    if (rp.blk && !zoneIt) {
      /* v0.14: the play's own table of who blocks whom */
      const FRw = BD && BD.FRONTS && state.runFront && BD.FRONTS.SET.wide, flw = -(Math.sign(recs[3].y - MID) || -1);      /* v0.91 (SIM): the line call: the play's table names who to block against the WIDE front; against any front the blockers share out the front men (linemen, backers, a safety in the box) so each gets the man nearest where his WIDE man would be (frontMatch) */
      let frontC = rushers.concat(defs).filter(inBox);
      const nFp = rp.blk.filter(function (pr) { return /^(DL|LB)\d$/.test(pr[1]) && slotOf(pr[0]); }).length;
      if (called && frontC.length > nFp) { const hy2 = MID + rp.hole[1]; frontC = frontC.slice().sort(function (a, b) { return (a.x0 - LOS + 0.25 * Math.abs(a.y0 - hy2)) - (b.x0 - LOS + 0.25 * Math.abs(b.y0 - hy2)); }).slice(0, nFp); }      /* v0.96: more front men than blockers: block the nearest to the hole (on the line first) and leave the farthest from it, as a line counts the box; before, a blitzer in the A gap could go free while a lineman took a safety 6 yd off */
      const fp = FRw ? rp.blk.filter(function (pr) { return /^(DL|LB)\d$/.test(pr[1]) && slotOf(pr[0]); }) : [];
      const fm = fp.length ? frontMatch(fp.map(function (pr) { const m = /^(DL|LB)(\d)$/.exec(pr[1]), a = FRw[m[1] === 'DL' ? 'dl' : 'lb'][+m[2] - 1] || [1.3, 0]; return { x: LOS + a[0], y: MID + a[1] * flw }; }), frontC, called ? BD.FRONTS.NONE : undefined) : [];      /* v0.95: against a called defense there may be fewer front men than the table names: a blocker may take nobody (at NONE yd), and then climbs to whoever is left */
      rp.blk.forEach(function (pr) {
        const fi = fp.indexOf(pr), b = slotOf(pr[0]); let d = fi >= 0 ? fm[fi] : slotOf(pr[1]);
        if (called && b && fi < 0 && /^DB/.test(pr[1])) d = nearestFree(b, dbs.filter(function (q) { return !inBox(q); }), used);      /* v0.95: a receiver blocks the DB nearest him outside the box (a called defense's DB numbers say nothing about where they stand) */
        if (called && b && fi < 0 && /^(DL|LB)/.test(pr[1]) && !fp.length) d = null;
        if (!b || !d || used.indexOf(d) >= 0) return;
        const rt = (b.pos === 'OL' ? b.rt.blk : b.pos === 'TE' ? RC.TE_BLK : RC.WR_BLK) + rp.blkAdd + (b.pos === 'WR' ? rp.wrAdd : 0);
        used.push(d); pairs.push([b, d, rt]); b.pullMe = !!(rp.pull && rp.pull.indexOf(pr[0]) >= 0);      /* v0.87: a play's own pullers (COUNTER) */
      });
      if (called) rp.blk.forEach(function (pr) {      /* v0.95: a lineman or the TE the line call left with nobody climbs to the nearest man still free (front men first, then anyone within 12 yd) */
        const b = slotOf(pr[0]); if (!b || (b.pos !== 'OL' && b.pos !== 'TE') || pairs.some(function (q) { return q[0] === b; })) return;
        const d = nearestFree(b, frontC, used) || nearestFree(b, rushers.concat(defs).filter(function (q) { return q.x0 - LOS < 12; }), used); if (!d) return;
        used.push(d); pairs.push([b, d, (b.pos === 'OL' ? b.rt.blk : RC.TE_BLK) + rp.blkAdd]); b.pullMe = !!(rp.pull && rp.pull.indexOf(pr[0]) >= 0);
      });
    } else {
      /* who blocks whom (v0.9): each OL takes the DL nearest his spot, the spare OL and the TE take LBs, each WR takes the DB nearest him (the safety and one LB stay free) */
      if (BD && BD.FRONTS && state.runFront) {      /* v0.91 (SIM): zone rules against any front: the five linemen and the TE share out the front men so each takes the man nearest him (least total yd across + half yd deep); the one left over is the farthest */
        const te = recs[3], bl = ols.concat([te]), fc = rushers.concat(defs).filter(inBox);
        const line = fc.filter(function (d) { return d.x0 - LOS < 2.5; }), back = fc.filter(function (d) { return d.x0 - LOS >= 2.5; }), hy1 = MID + rp.hole[1], got = {};
        /* covered / uncovered: a blocker with a man on the line within COVER yd across of him (nearest first, each man once) blocks him; the uncovered climb to the nearest backer, toward the hole first */
        const CV = BD.FRONTS.COVER || 1.3, cl = [];
        bl.forEach(function (b) { line.forEach(function (d) { const q = Math.abs(d.y0 - b.y0); if (q <= CV) cl.push([q, b, d]); }); });
        if (called && BD.FRONTS.COVER_BEST) { const mt = frontMatch(bl.map(function (b) { return { x: b.x0, y: b.y0 }; }), line, BD.FRONTS.COVER_NONE); bl.forEach(function (b, i) { const d = mt[i]; if (d && Math.abs(d.y0 - b.y0) <= CV + 1.2) { got[b.role] = d; used.push(d); } }); }      /* v0.96: against a called defense the covered men are shared out so the whole line's total miss is least (a guard takes the A-gap blitzer and the tackle the 3-technique, not the guard the nearer man and the tackle a 3-yd chase) */
        else cl.sort(function (a, b2) { return a[0] - b2[0]; }).forEach(function (c) { if (got[c[1].role] || used.indexOf(c[2]) >= 0) return; got[c[1].role] = c[2]; used.push(c[2]); });
        bl.slice().sort(function (a, b2) { return Math.abs(a.y0 - hy1) - Math.abs(b2.y0 - hy1); }).forEach(function (b) { if (got[b.role]) return;
          let best = null, bd = 1e9; back.concat(line).forEach(function (d) { if (used.indexOf(d) >= 0) return; const q = Math.abs(d.y0 - b.y0) + 0.5 * Math.abs(d.x0 - LOS - 1.3) + (d.x0 - LOS < 2.5 ? (called ? BD.FRONTS.LINE_FIRST : 2) : 0);      /* v0.96: against a called defense a man still free on the line (a blitzer in a gap) is picked up before anyone is climbed to */ if (q < bd) { bd = q; best = d; } });
          if (best) { got[b.role] = best; used.push(best); } });
        bl.forEach(function (b) { pairs.push([b, got[b.role] || null, b === te ? RC.TE_BLK : b.rt.blk]); });
      } else {
      ols.forEach(function (o2) { const d = nearestFree(o2, rushers, used); if (d) { used.push(d); pairs.push([o2, d, o2.rt.blk]); } else pairs.push([o2, null, o2.rt.blk]); });
      pairs.forEach(function (pr) { if (!pr[1]) { const d = nearestFree(pr[0], lbs, used); if (d) { used.push(d); pr[1] = d; } } });
      const te = recs[3]; { const d = nearestFree(te, lbs, used); if (d) { used.push(d); pairs.push([te, d, RC.TE_BLK]); } }
      }
      recs.slice(0, 3).forEach(function (w) { const d = nearestFree(w, dbs, used); if (d) { used.push(d); pairs.push([w, d, RC.WR_BLK]); } });
    }
    if (BD && BD.RUNREAD && (BD.RUNREAD.PLAYSIDE || runPl.playside)) {      /* v0.83 (SIM): block the playside first: the blockers given a linebacker take the linebackers nearest the hole (each the nearest of them to himself), and the one left free is the backside one, who has the farthest to go. Before, the table named LB1-LB3 by slot, so on some fronts the playside linebacker was the free one */
      const hy0 = MID + rp.hole[1], lbP = pairs.filter(function (pr) { return pr[1] && pr[1].role.indexOf('LB') === 0; });
      const want = lbs.slice().sort(function (a, b) { return Math.abs(a.y - hy0) - Math.abs(b.y - hy0); }).slice(0, lbP.length);
      const freeP = (BD.FRONTS && state.runFront) ? [] : lbP.slice(); want.forEach(function (d) { let best = null, bd = 1e9; freeP.forEach(function (pr) { const q = dist(pr[0], d); if (q < bd) { bd = q; best = pr; } }); if (best) { best[1] = d; freeP.splice(freeP.indexOf(best), 1); } });      /* the linebacker nearest the hole gets the nearest of these blockers, and so on */
      pairs.forEach(function (pr) { pr[0].izCombo = null; pr[0].izTake = false; });
      if (runPl.playside && lbP.length && !state.runFront) {      /* (with the fronts on, the covered/uncovered rule already gives the climbers; their double team is the general combo below) */      /* v0.86 inside zone: the linebacker over the hole is the job of the lineman nearest him (usually the center or a guard), who doubles the down lineman first and climbs when the backer commits; whoever had the backer takes that lineman's down man */
        const L = lbP.map(function (pr) { return pr[1]; }).sort(function (a, b) { return Math.abs(a.y - hy0) - Math.abs(b.y - hy0); })[0];
        let o = null, od = 1e9; pairs.forEach(function (pr) { if (pr[0].pos === 'OL' && pr[1] && Math.abs(pr[0].y - L.y) < od) { od = Math.abs(pr[0].y - L.y); o = pr; } });
        const pl = pairs.find(function (pr) { return pr[1] === L; });
        if (o && pl && o !== pl && o[1].role.indexOf('DL') === 0) { const dl = o[1]; o[1] = L; pl[1] = dl; o[0].izCombo = dl; pl[0].izTake = true; }
      }
    }
    if (called) pairs.forEach(function (pr) {      /* v0.96: a receiver can't get to a blitzer coming off the edge in time: the lineman or TE nearest him (within 2.5 yd across) takes the blitzer, and the receiver takes that man */
      if (pr[0].pos !== 'WR' || !pr[1] || !pr[1].blitz) return; let sw = null, sd = 2.5;
      pairs.forEach(function (q) { if ((q[0].pos === 'OL' || q[0].pos === 'TE') && q[1] && !q[1].blitz && !q[0].pullMe) { const dd = Math.abs(q[0].y0 - pr[1].y0); if (dd < sd) { sd = dd; sw = q; } } });
      if (sw) { const t = sw[1]; sw[1] = pr[1]; pr[1] = t; } });
    if (called && BD.FRONTS.PULL_FRONT) {      /* v0.96: a puller whose man is a DB off the box (the table's corner or safety) leads on the first free front man nearest the hole instead (a blitzing edge, a backer): the first threat, as a pulling lineman does */
      const hyP = MID + rp.hole[1], byLine = pairs.filter(function (pr) { return pr[0].pos !== 'WR'; }).map(function (pr) { return pr[1]; });
      pairs.forEach(function (pr) { if (!pr[0].pullMe || !pr[1] || inBox(pr[1])) return;
        let best = null, bd = 1e9; rushers.concat(defs).forEach(function (d) { if (!(inBox(d) || (d.pos === 'LB' && d.x0 - LOS < 6)) || byLine.indexOf(d) >= 0) return; const q = Math.abs(d.y0 - hyP) + 0.5 * (d.x0 - LOS) - (d.blitz ? 2 : 0); if (q < bd) { bd = q; best = d; } });
        if (best) { const wr = pairs.find(function (q) { return q[0].pos === 'WR' && q[1] === best; }); if (wr) wr[1] = pr[1]; byLine.push(best); pr[1] = best; } });      /* (a man a receiver had: the receiver takes the puller's DB) */
    }
    pairs.forEach(function (pr) { if (!pr[1]) return; pr[0].mode = 'seek'; pr[0].tgt = pr[1]; pr[0].brt = pr[2]; blockers.push(pr[0]); });
    rushers.concat(defs).forEach(function (d) { d.mode = 'wait'; d.shed = false; d.stun = 0; d.cd = 0; d.jk = 0; d.bk = null; });
  }
  function snapRun() {
    state.phase = 'live'; state.t = 0;
    const rb = recs[4]; rb.spd += (rng() * 2 - 1) * C.SPD_NOISE; carrier = rb; rb.jk = 0;
    if (runPl.qb) { carrier = QB; QB.mode = 'qbhold'; QB.jk = 0; QB.spd = QB.qbt ? QB.qbt.spd : C.QBM.SPD; QB.rt = Object.assign({}, QB.rt, { run: QB.rt.run || 5 }); }      /* v1.04 (SIM): QB SNEAK / QB DRAW: the QB keeps it (QB.mode 'qbhold' until runPl.hand s, then 'run') */
    const rl = runPl.rush ? (front ? runPl.front : runPl.rush) : null;
    const dm = 1 + 0.035 * diffK, rm = 1 - 0.06 * diffK;     /* phone difficulty: pursuit speed x(1 + .035 k), reaction x(1 - .06 k) */
    if (BD && BD.PURSUIT) {      /* v0.32 Stage 2: who keeps contain on each side (the outermost front man and the corner), who is a deep safety */
      const all0 = rushers.concat(defs); all0.forEach(function (d) { d.cside = 0; d.deep = d.x0 - LOS >= BD.PURSUIT.DEEP_X; });
      [-1, 1].forEach(function (sd) {
        let edge = null, cb = null;
        all0.forEach(function (d) { const off = (d.y0 - MID) * sd; if (off <= 0) return;
          const fe = state.runFront && BD.FRONTS.EDGE, tk = fe && blockers.some(function (b) { return b.tgt === d; });      /* v0.93 (fronts on, EDGE): the edge is the outermost front man nobody blocks */
          if ((called ? inBox(d) && !d.deep : (d.pos === 'DL' || d.pos === 'LB' || (fe && d.role === 'DB4' && !d.deep))) && d.x0 - LOS < (fe ? 8 : 6) && !tk && (!edge || off > (edge.y0 - MID) * sd)) edge = d;      /* v0.95: against a called defense, any front man (a blitzing corner too) */
          if (d.pos === 'DB' && !d.deep && !(called && inBox(d)) && (!cb || off > (cb.y0 - MID) * sd)) cb = d; });
        if (!edge && state.runFront && BD.FRONTS.EDGE) { all0.forEach(function (d) { if (d.pos === 'DB' && d !== cb && !blockers.some(function (b) { return b.tgt === d; }) && (!edge || Math.abs(d.y0 - (MID + sd * 8)) < Math.abs(edge.y0 - (MID + sd * 8)))) edge = d; }); }      /* everyone on that side blocked: the nearest free safety forces it */
        if (edge) edge.cside = sd; if (cb) cb.cside = sd; });
    }
    rushers.concat(defs).forEach(function (d) {
      d.spdFull = defTop(d) * (C.DEF_ROLL[0] + rng() * (C.DEF_ROLL[1] - C.DEF_ROLL[0])) * dm;
      d.trapRd = false; d.fitDone = false; d.fitOn = !!(BD && BD.FITS && BD.FITS.ON && !runPl.drop && (d.pos === 'DL' || d.blitz || (BD.FITS.LB_ON && (called ? d.pos !== 'DL' && inBox(d) : (d.pos === 'LB' || (d.role === 'DB4' && d.x0 - LOS < 8))))));      /* v0.95: a blitzer always plays his gap the way a lineman does (he shoots it) */      /* v0.91: who plays a gap (FITS.ON) */
      const rd = d.role.indexOf('DL') === 0 || d.blitz ? RC.DL_READ : d.role.indexOf('LB') === 0 ? RC.LB_READ : RC.DB_READ;      /* v0.95: a blitzer is going at the snap: a lineman's get-off */
      d.rstart = (rd[0] + rng() * (rd[1] - rd[0])) * rm;
      if (BD && BD.RUNREAD) {      /* v0.78 (SIM): when a run defender starts is a read, not a timer: a lineman feels his blocker fire out; a linebacker reads the guards and the backfield flow; a corner in man reads his receiver turn into a block; a deep defender reads the line and the backfield. Each takes his reaction time (a better defender is quicker). The same rng draw as before, so the rest of the play's draws line up */
        const RR = BD.RUNREAD, g0 = d.rstart / rm, u = (g0 - rd[0]) / ((rd[1] - rd[0]) || 1), key = d.role.indexOf('DL') === 0 || d.blitz ? RR.DL : d.role.indexOf('LB') === 0 ? RR.LB : (d.cov && d.cov.type === 'man' && d.x0 - LOS < BD.PURSUIT.DEEP_X ? RR.DB_MAN : RR.DB_DEEP);
        d.rstart = Math.max(0.05, (key[0] + u * (key[1] - key[0]) - RR.DEF_K * (((d.rt && d.rt.def) || 5) - 5)) * rm);
      }
      if (BD && BD.FITS && BD.FITS.PULL_KEY && BD.FITS.LB_ON && runPl.pull && d.role.indexOf('LB') === 0) d.rstart = Math.max(0.05, d.rstart - BD.FITS.PULL_KEY);      /* v0.94 (SIM): a backer keys the guards; a pulling guard is the loudest key there is, so on a play with a puller he reads it PULL_KEY s sooner (no rng draw) */
      if (rl) d.rstart = Math.max(0, d.rstart + (d.role.indexOf('LB') === 0 ? rl.lbDelay : d.role.indexOf('DB') === 0 ? rl.dbDelay : 0));      /* v0.14 DRAW: the LBs / DBs that dropped read late (or early against a run front) */
      d.drop = !!(rl && rl.lbDrop && d.role.indexOf('LB') === 0 && !d.blitz); d.pushK = runPl.push;
      const base = d.role.indexOf('DL') === 0 ? RC.DL_BASE : d.role.indexOf('LB') === 0 ? RC.LB_BASE : RC.DB_BASE;
      d.dur = 0; d.base = base;
    });
    blockers.forEach(function (b) {
      const d = b.tgt, isDL = d.role.indexOf('DL') === 0; d.dur = clamp(d.base + RC.BLK_K * (b.brt - d.rt.def) + (rng() * 2 - 1) * RC.BLK_NOISE * runPl.noise, RC.BLK_MIN, RC.BLK_MAX);
      if (rl && isDL) d.dur = clamp(d.dur * rl.holdK, RC.BLK_MIN, RC.BLK_MAX * rl.holdK);
      if (BD && BD.PURSUIT && BD.PURSUIT.HOLD_K) d.dur *= BD.PURSUIT.HOLD_K;      /* v0.32 Stage 2: run blocks hold a little less in SIM (defenders who get off a block are slower to recover than in ARCADE) */
      if (rng() < clamp(RC.BEAT_BASE + RC.BEAT_K * (d.rt.def - b.brt) + (rl && isDL ? rl.beatAdd : 0), RC.BEAT_MIN, RC.BEAT_MAX + (rl && isDL ? rl.beatAdd : 0))) d.dur = RC.BEAT_T[0] + rng() * (RC.BEAT_T[1] - RC.BEAT_T[0]);   /* the blocker is beaten: he is off him almost at once */
    });
    if (BD && BD.FITS && BD.FITS.TRAP_READ && rngH && runPl.kick) blockers.forEach(function (b) { const d = b.tgt; if (!b.pullMe || d.pos !== 'DL') return; d.trapRd = rngH() < clamp(BD.FITS.TRAP_READ + BD.FITS.TRAP_K * (((d.rt && d.rt.def) || 5) - 5), 0, 0.9); });      /* v0.94 (SIM) READING THE TRAP: the man a trap leaves unblocked feels nobody block him and the guard next to him block down; a lineman who reads it (TRAP_READ, + TRAP_K a rating point) doesn't take the free run into the backfield: he sits on the line and closes toward the ball, so the trapper has to dig him out of the hole (rngH, its own stream) */
    if (LN) blockers.forEach(function (b) { const d = b.tgt; const f0 = runFit(b, d); b.fit = f0 + LN.FIT0 + (LN.FIT_PLAY[runId || 'inside'] || 0); d.rlev = -LN.FIT_LEV * f0; if (BD.RUNREAD && BD.RUNREAD.REACH_K && !runPl.drop && !(b.pullMe && BD.FRONTS && BD.FRONTS.PULL_NO_REACH)) {      /* v0.93: a play's puller (a trap or a kick-out) comes from inside with the angle: not a reach */ const sg = Math.sign(runPl.hole[1]) || -1, out = (d.y0 - b.y0) * sg; if (out > 0 && out < BD.RUNREAD.REACH_MAX && (b.y0 - MID) * sg < Math.abs(runPl.hole[1])) d.rlev += BD.RUNREAD.REACH_K * out; }      /* v0.83 (SIM): a reach block: when the hole is outside the blocker, a defender lined up outside him (toward the hole, up to REACH_MAX yd) is that much harder to get to the outside of; he starts with leverage, REACH_K per yd (not a draw: the line pass-sets) */ d.dur = 99; d.rdrift = (LN.RUN_DRIFT[d.pos] || 0.6) / (rl && d.role.indexOf('DL') === 0 ? rl.holdK : 1); });      /* v0.66: run blocks are a contest too; who wins the first fit starts ahead (a defender who beats it badly is through at once). A draw: the rushing linemen are easier to ride */      /* v0.66: run blocks are a contest too (a draw: the rushing linemen are easier to ride) */
    if (LN && BD && BD.RUNREAD && (BD.RUNREAD.IZ_TAKE_LEV || BD.RUNREAD.IZ_TAKE_P)) blockers.forEach(function (b) { if (!b.izTake) return; b.tgt.rlev += BD.RUNREAD.IZ_TAKE_LEV || 0; if (BD.RUNREAD.IZ_TAKE_P && rngH() < BD.RUNREAD.IZ_TAKE_P) { b.tgt.rlev += BD.RUNREAD.IZ_TAKE_WIN; } });      /* v0.86 inside zone: the lineman taking over a down man from the next spot over starts behind (the down man can win early and make it a short run); on IZ_TAKE_P of runs he beats it at the snap (IZ_TAKE_WIN more leverage) and is in the backfield */
    if (BD && BD.RUNB) { const hy = MID + runPl.hole[1]; blockers.forEach(function (b) { b.seal = Math.sign(b.tgt.y0 - hy) || (b.y0 < hy ? -1 : 1); b.wash = 0; if (LN) { b.lev = b.fit > 0; return; } b.lev = rng() < clamp(BD.RUNB.WIN0 + (BD.RUNB.WIN_PLAY[runId || 'inside'] || 0) + BD.RUNB.WIN_K * (b.brt - b.tgt.rt.def), 0.1, 0.9); });      /* b.lev: did he win the angle? (a lost one = his man gets across his face toward the hole) */ }      /* v0.48: each blocker keeps his man on the far side of the hole */
    if (SM && SM.COMBO_T) blockers.forEach(function (b) {      /* v0.41 COMBO: a lineman on a linebacker first doubles the down lineman beside him */
      if (b.pos !== 'OL' || b.tgt.role.indexOf('LB') !== 0 || (called && (b.tgt.blitz || b.tgt.x0 - LOS < 2.5))) return;      /* v0.96: not on a backer who is on the line or blitzing: he is a front man, blocked at once */
      let h = null, hd = 1e9; blockers.forEach(function (o) { if (o === b || o.tgt.role.indexOf('DL') !== 0) return; const q = Math.abs(o.tgt.y0 - b.y0); if (q < hd) { hd = q; h = o.tgt; } });
      if (h && hd <= SM.COMBO_R) { b.combo = { d: h, until: SM.COMBO_T + (state.runFront && runPl.playside ? BD.FRONTS.IZ_ADD + rngH() * BD.FRONTS.IZ_RND : 0) };      /* v0.92: with the fronts on, an inside-zone climber's double team lasts IZ_ADD s more plus up to IZ_RND s (a late climb lets the backer fill) */ h.dur += SM.COMBO_ADD; if (LN) h.rlev -= SM.COMBO_ADD * h.rdrift; }      /* v0.66: the double team sets him back */
    });
    blockers.forEach(function (b) { if (b.izCombo && SM) { b.combo = { d: b.izCombo, until: SM.COMBO_T + (BD.RUNREAD.IZ_COMBO_ADD || 0) + (BD.RUNREAD.IZ_COMBO_RND ? rngH() * BD.RUNREAD.IZ_COMBO_RND : 0) }; } });      /* v0.86: the inside-zone climber doubles his old down man first (with the man who took him over), then climbs; when he leaves varies by up to IZ_COMBO_RND s (a late climb lets the backer fill the hole) */
    emit('SNAP', { concept: state.concept, defense: state.defense });
  }
  function jkBoost() { return BD && BD.CONTACT && BD.CONTACT.JUKE_BOOST !== undefined ? BD.CONTACT.JUKE_BOOST : RC.JUKE_BOOST; }      /* v0.87 (SIM): a cut costs speed, it doesn't add it */
  function jkMove(spd, vyT) {      /* v0.87 (SIM, CONTACT.MOVES): what the move does to his feet. A juke cuts (JUKE_VY across); a spin keeps his line but costs speed; a stiff arm keeps his line and nearly all his speed */
    const MV = BD && BD.CONTACT && BD.CONTACT.MOVES, k = juke.move;
    if (MV && k === 'spin') return { sp: spd * MV.SPIN_SPD, vy: vyT };
    if (MV && k === 'stiff') return { sp: spd * MV.STIFF_SPD, vy: vyT };
    if (MV && k === 'juke' && state.t < juke.t0) return { sp: spd * MV.PLANT_SPD, vy: vyT };      /* v0.90: the plant step: he keeps his line at PLANT_SPD for PLANT s (the cut starts at t0) */
    return { sp: spd * jkBoost(), vy: clamp(vyT + juke.dir * RC.JUKE_VY, -RC.VY_MAX * 1.2, RC.VY_MAX * 1.2) };
  }
  function doJuke() {
    if (state.phase !== 'live' || !carrier || carrier.mode !== 'run' || state.t < jukeCd) return;
    let dir = Math.abs(steer.y) > 0.2 ? Math.sign(steer.y) : 0, near = null, nd = 1e9;
    rushers.concat(defs).forEach(function (d) { const q = dist(d, carrier); if (d.mode === 'pursue' && q < nd) { nd = q; near = d; } });
    if (!dir) dir = near ? (carrier.y >= near.y ? 1 : -1) : 1;
    if (carrier.y < 6) dir = 1; else if (carrier.y > FW - 6) dir = -1;
    juke = { t0: state.t, dir: dir }; jukeCd = state.t + RC.JUKE_CD;
    carrier.jk = state.t + RC.JUKE_WIN;      /* v0.24 = phone v3.01: a window that lowers the tackle chance; no stun, no free pass */
    const MV = BD && BD.CONTACT && BD.CONTACT.MOVES;
    if (MV) {      /* v0.87 (SIM): one button, the move that fits the man it is aimed at (the nearest pursuer): square in front and close, a SPIN; coming from the side, a STIFF ARM (not at a man behind him: a cut); else a JUKE (a cut). The move works on that man only */
      const a0 = near ? angOf(near, carrier) : 0; juke.move = !near || a0 === 2 ? 'juke' : a0 === 1 ? 'stiff' : nd < MV.SPIN_R ? 'spin' : 'juke'; carrier.jkOn = near; carrier.jkMove = juke.move;
      const pT = juke.move === 'juke' && MV.PLANT ? MV.PLANT : 0; if (pT) { juke.t0 = state.t + pT; carrier.jk = state.t + pT + RC.JUKE_WIN; }      /* v0.90 (#280): a juke plants first: the cut and its window start PLANT s later */
      emit('JUKE', pT ? { dir: dir, move: juke.move, at: near ? near.id : null, plantT: pT } : { dir: dir, move: juke.move, at: near ? near.id : null }); return;
    }
    emit('JUKE', { dir: dir });
  }
  function stepRun(dt) {
    const t = state.t, rb = recs[4], all = rushers.concat(defs);
    /* the offense: handoff, runner, blockers */
    if (runPl.drop && (rb.mode === 'hand' || QB.mode === 'qbhold')) QB.x = LOS + C.QB_X - Math.min(t * C.QB_DROP, runPl.dropMax !== undefined ? runPl.dropMax : C.QB_DROP_T * C.QB_DROP);      /* v1.04: a QB draw's drop is short (dropMax yd) */      /* v0.14 DRAW: the QB drops back exactly as on a pass */
    if (rb.mode === 'hand') {
      const mesh = runPl.mesh || RC.MESH, hT = runPl.hand || RC.HAND_T, mx = LOS + mesh[0], my = MID + mesh[1], d0 = Math.hypot(mx - rb.x, my - rb.y);
      moveToward(rb, mx, my, rb.spd * C.RUN_BOOST * RC.APPR, dt, true);      /* v0.32: the RB's steps to the mesh are scripted (no body model): he gets there on time, as in ARCADE */
      if (t >= hT && d0 < 0.8 || t >= hT + 0.5) {
        rb.mode = 'run'; rb.catchT = t; state.ball.state = 'carried'; state.ball.carrier = rb.id;
        if (BD) { bodySync(rb); rb.bv = Math.max(rb.bv, BD.HAND_V * rb.spd * C.RUN_BOOST); }      /* v0.28 body: he takes the ball on the move (his first steps are not drawn), not from a standing start */
        emit('HANDOFF', { runner: rb.id, x: r2(rb.x), y: r2(rb.y) });
      }
    }
    if (QB.mode === 'qbhold' && t >= (runPl.hand || 0)) {      /* v1.04: the QB keeps it and goes */
      QB.mode = 'run'; QB.catchT = t; state.ball.state = 'carried'; state.ball.carrier = QB.id; if (BD) bodySync(QB);
      emit('QB_KEEP', { runner: QB.id, kind: runPl.qb, x: r2(QB.x), y: r2(QB.y) });
    }
    if (state.ball.state === 'held') { state.ball.x = QB.x; state.ball.y = QB.y; state.ball.height = 1.2; }
    if (carrier && carrier.mode === 'run') runnerStep(dt);
    { const SN = BD && BD.SNEAK && BD.SNEAK.ON ? BD.SNEAK : null; if (SN && runPl.qb === 'sneak' && carrier === QB && QB.mode === 'run' && state.phase === 'live' && QB.x - LOS >= SN.FALL) { QB.x += SN.LUNGE; emit('QB_FALL', { runner: QB.id, x: r2(QB.x), y: r2(QB.y) }); return whistle('RUSH', null, QB.x - LOS); } }      /* v1.56 (SIM, BODY.SNEAK): a QB on a sneak falls forward once he is through (FALL yd past the line, + LUNGE): NFL sneaks gain a yard or two, rarely more */
    const RR3 = BD && BD.RUNREAD;
    recs.forEach(function (r) { if (r !== carrier) { if (r.mode === 'seek' || r.mode === 'engaged') blockStep(r, dt); else if (BD && r.mode === 'idle' && (r.wasBlk || (RR3 && RR3.MOVE))) freeBlocker(r, dt); else stand(r); } });      /* v0.84 (SIM): a receiver left out of the pairing works too (runs with the play and looks for a man) */
    if (RR3 && RR3.QB_FAKE && rb.mode !== 'hand' && rb.catchT !== undefined) {      /* v0.84 (SIM): the QB carries out his fake (a few yards of bootleg away from the run), then drifts after the play */
      const ts = t - rb.catchT, aw = -(Math.sign(runPl.hole[1]) || -1);
      if (ts < RR3.QB_FAKE) moveToward(QB, QB.x - 0.4, QB.y + aw * 3, RR3.QB_FAKE_V, dt); else if (carrier) moveToward(QB, carrier.x - 7, QB.y + clamp(carrier.y - QB.y, -2, 2), RR3.QB_DRIFT_V, dt);      /* he trails the play, about 7 yd behind it */
    }
    ols.forEach(function (o2) { if (o2.combo && o2.mode === 'seek' && t < o2.combo.until && o2.combo.d.mode !== 'pursue' && !(BD && BD.RUNREAD && BD.RUNREAD.PULL && o2.tgt && Math.abs(o2.y0 - o2.tgt.y0) > BD.RUNREAD.PULL)) {      /* v0.83: a puller does not combo first; v0.86 (COMBO_LB): the double team ends when his linebacker comes within COMBO_LB yd (eyes on the backer: he comes off when the backer commits, not on a clock) */ const h = o2.combo.d; chase(o2, h.x - 0.9, h.y + (o2.y0 < h.y ? -0.5 : 0.5), RC.BLK_SPD, dt); return; } if (o2.mode === 'seek' || o2.mode === 'engaged') blockStep(o2, dt); else if (BD) freeBlocker(o2, dt); });      /* v0.41: the combo, then he climbs */
    all.forEach(function (d) { defStep(d, dt); });
    recs.forEach(function (r) { r.h.push({ x: r.x, y: r.y }); });
    if (state.ball.state === 'carried') { state.ball.x = carrier.x; state.ball.y = carrier.y; state.ball.height = 0.9; }
    if (state.phase !== 'live') return;
    if (carrier && carrier.mode === 'run') runTackles();
    if (state.phase !== 'live') return;
    if (state.t >= C.MAX_PLAY_T) whistle('RUSH', null, carrier.x - LOS);
  }
  /* v0.34 (SIM): a blocker whose man got past him keeps playing: he turns and runs toward the defender nearest the ball (drawing and feel; he does not block again) */
  function freeBlocker(b, dt) {
    const tgt = carrier || QB; let best = null, bd = 1e9;
    if (BD.RUNREAD && BD.RUNREAD.REBLOCK && (b.reblk || 0) < BD.RUNREAD.REBLOCK && carrier) {      /* v0.84 (SIM): a blocker with no man (his man shed him, or he had none) picks up the nearest defender still heading for the ball and blocks him (REBLOCK times a play at most); else he runs with the play as before */
      let rb2 = null, rd2 = BD.RUNREAD.REBLOCK_R; rushers.concat(defs).forEach(function (d) { if (d.mode === 'blocked' || d.hold || d.bk === b || d.x < b.x + 0.3) return;      /* not a man already past him into the backfield */ const q = dist(d, b); if (q < rd2 && dist(d, carrier) < dist(b, carrier) + 2) { rd2 = q; rb2 = d; } });
      if (rb2) { b.reblk = (b.reblk || 0) + 1; b.mode = 'seek'; b.tgt = rb2; b.brt = b.brt !== undefined ? b.brt : (b.pos === 'OL' ? b.rt.blk : RC.WR_BLK); rb2.shed = false; if (LN) { rb2.rlev = BD.RUNREAD.REBLOCK_LEV; rb2.rdrift = rb2.rdrift || (LN.RUN_DRIFT[rb2.pos] || 0.6); } if (blockers.indexOf(b) < 0) blockers.push(b); return; }
    }
    rushers.concat(defs).forEach(function (d) { const q = dist(d, tgt); if (q < bd && d.mode !== 'blocked') { bd = q; best = d; } });
    if (!best || dist(b, best) < 0.9) { stunStep(b, dt); return; }
    chase(b, best.x - 0.6, best.y, BD.OL_CHASE * (b.pos === 'OL' ? 1 : 1.15), dt);
  }
  function blockStep(b, dt) {
    const d = b.tgt; b.wasBlk = true;
    if (b.mode === 'seek' && BD && BD.RUNREAD && BD.RUNREAD.PULL && b.pos === 'OL' && (b.pullMe ? Math.abs(b.y - d.y) > 1.2 : d.role.indexOf('LB') === 0 && Math.abs(b.y - d.y) > BD.RUNREAD.PULL) && b.x < LOS + 1) {      /* v0.83 (SIM): a lineman whose man is far across the formation pulls: he runs along behind the line (not through the traffic) until he is level with him, then turns up on him */
      const ps = Math.min(runPl.pullSpd || BD.RUNREAD.PULL_SPD, (b.pull || 0) + (runPl.pullA || BD.RUNREAD.PULL_A) * dt);      /* v0.93: a play can set its pullers' speed (TRAP: a short pull at full speed) */ b.pull = ps; moveToward(b, LOS - BD.RUNREAD.PULL_X, d.y, ps, dt, true); b.facing = Math.sign(d.y - b.y) * Math.PI / 2; return;      /* he opens his hips and runs flat down the line (PULL_SPD, building up at PULL_A), not a lineman's turn-and-chase */
    }
    if (b.mode === 'seek') {
      if (dist(b, d) <= RC.ENGAGE && !d.shed && d.mode !== 'blocked') { b.mode = 'engaged'; d.mode = 'blocked'; d.until = state.t + d.dur; d.blkT = state.t; d.pen = 0; d.bk = b; d.px = d.x; geoFit(b, d); emit('BLOCK', { blocker: b.id, defender: d.id }); }
      else { chase(b, d.x, d.y, RC.BLK_SPD, dt); return; }
    }
    if (b.mode === 'engaged') { stand(b); b.facing = 0; if (b.seal && BD && BD.RUNB) { b.x = d.x - BD.RUNB.SET_X; b.y = d.y - b.seal * BD.RUNB.SET_Y; b.facing = Math.atan2(b.seal * 0.6, 1); } else { b.x = d.x - 0.95; b.y = d.y + (b.y0 < d.y ? -0.15 : 0.15); } }      /* v0.48 (SIM): he sets up on the hole side of his man */
  }
  function defStep(d, dt) {
    const t = state.t, r = carrier;
    if (d.mode === 'blocked') {
      if (LN && d.bk) runContest(d, d.bk, dt);      /* v0.66 */
      if (t >= d.until) { d.mode = 'pursue'; d.shed = true; if (d.bk) { d.bk.mode = 'idle'; stand(d.bk); } return; }
      const push = LN ? d.pen : Math.min(RC.PUSH_MAX, RC.PUSH * d.pushK * (t - (d.until - d.dur)));
      d.x = d.px + push; stand(d); d.facing = Math.PI;
      const RB = BD && BD.RUNB, sl = RB && d.bk && d.bk.seal && d.bk.lev ? d.bk.seal : 0;
      if (sl && r) {      /* v0.48 (SIM) leverage: the blocker is on the hole side of him. Toward the hole he barely moves (SEAL_K) and is washed away from it;
                             if the runner cuts back to HIS side, he flows freely and gets off the block CUT_SHED times faster */
        const toward = Math.sign(r.y - d.y) === -sl;
        if (toward) { if (d.bk.wash < RB.WASH_MAX) { const w = Math.min(RB.WASH * dt, RB.WASH_MAX - d.bk.wash); d.bk.wash += w; d.y += sl * w; } }
        else if (Math.abs(r.y - d.y) > 0.5) { d.until -= dt * (RB.CUT_SHED - 1); if (LN) d.rlev += dt * (RB.CUT_SHED - 1) * d.rdrift; }
        if (BD.PURSUIT && Math.abs(r.y - d.y) > BD.PURSUIT.FLOW_FROM) { const fl = Math.sign(r.y - d.y) * Math.min(BD.PURSUIT.FLOW * (toward ? RB.SEAL_K : 1) * dt, Math.abs(r.y - d.y) - BD.PURSUIT.FLOW_FROM); d.y += fl; d.vy = fl / dt; }
      } else if (BD && BD.PURSUIT && r && Math.abs(r.y - d.y) > BD.PURSUIT.FLOW_FROM) { const fl = Math.sign(r.y - d.y) * Math.min(BD.PURSUIT.FLOW * dt, Math.abs(r.y - d.y) - BD.PURSUIT.FLOW_FROM); d.y += fl; d.vy = fl / dt; }      /* v0.32 Stage 2: a blocked defender works along the line with the play (FLOW yd/s), so when he gets off the block he is near the runner and already moving */
      return;
    }
    if (d.mode === 'wait') {
      if (t >= d.rstart) { d.mode = 'pursue'; return; }
      if (d.role.indexOf('DB') === 0 || d.drop) moveToward(d, d.x + 10, d.y, C.BACKPEDAL, dt); else stand(d);
      return;
    }
    if (d.mode === 'pursue') {
      if (t < d.stun) { stunStep(d, dt); return; }
      const lead = Math.min(RC.LEAD_MAX, RC.LEAD_K * dist(d, r) / d.spdFull);      /* aim where the runner will be (an intercept), not where he is */
      const RR2 = BD && BD.RUNREAD, flow = RR2 && RR2.LB_FLOW && d.pos === 'LB' && !d.shed && r && r.x < LOS + RR2.FLOW_X && dist(d, r) > RR2.FLOW_NEAR;      /* v0.83 (SIM): a linebacker scrapes over the top until the back declares (past the line, or close): he flows to the ball at full speed but stays FLOW_DEPTH yd on his side of the line instead of running into the backfield, so the blockers can get up to him and the back can cut behind him */
      const FT = BD && BD.FITS;
      if (BD && BD.RUNREAD && BD.RUNREAD.DRAW_RUSH && runPl.drop && (d.pos === 'DL' || d.blitz) && !d.shed && state.t < (runPl.hand || RC.HAND_T) + (runPl.qb && BD.RUNREAD.QBDRAW_READ ? BD.RUNREAD.QBDRAW_READ : BD.RUNREAD.DRAW_SELL)) { if (runPl.qb) { const sd = Math.sign(d.y - QB.y) || 1; bodyMove(d, QB.x - 1.5, QB.y + sd * BD.RUNREAD.QBDRAW_W, d.spdFull, dt, true); } else bodyMove(d, QB.x, QB.y, d.spdFull, dt, true); return; }      /* v1.04: on a QB DRAW the rusher's pass rush aims past the QB's shoulder in his own lane (QBDRAW_W yd outside him), the way a rusher rushes a passer, so the QB can step up past him */      /* v0.95 (SIM): the DRAW sells pass: a free rusher (a lineman nobody blocked, a blitzer) goes for the QB until just after the handoff, the way he would on a pass, and the back runs past him */
      if (BD && BD.RUNREAD && BD.RUNREAD.QBDRAW_DROP && runPl.qb === 'draw' && d.pos !== 'DL' && !d.blitz && !d.shed && state.t < (runPl.hand || RC.HAND_T) + BD.RUNREAD.QBDRAW_READ) { bodyMove(d, Math.max(d.x, LOS + BD.RUNREAD.QBDRAW_DROP), d.y, d.spdFull * 0.8, dt, true); return; }      /* v1.12 (SIM): on a QB DRAW the linebackers read pass (the QB drops, the line pass sets) and drop to QBDRAW_DROP yd until QBDRAW_READ s after the QB takes off (it takes a linebacker that long to see he is running): the draw's whole idea */
      const oy = r ? r.y - MID : 0, lbOut = FT && d.pos !== 'DL' && r && ((FT.LB_OUT && Math.abs(r.y - d.y0) > FT.LB_W + FT.LB_OUT) || (FT.BOX && Math.abs(oy) > FT.BOX && (r.vy || 0) * oy > 0 && (!FT.BACKSIDE || (d.y0 - MID) * oy > -FT.BACKSIDE)));      /* v0.94 (SIM) FILL, THEN CHASE: a backer plays his gap only until the ball declares: the back heading out past the tackle box (BOX yd from the middle, still moving out), or LB_OUT yd beyond his slide. Then he leaves the gap and runs his pursuit angle (scrape over the top). The backside backer (lined up more than BACKSIDE yd on the far side) stays home for the cutback until the back crosses the line */
      if (lbOut) d.fitDone = true;      /* once he has left it he doesn't go back to it */
      if (FT && d.fitOn && !d.fitDone && r && !d.cside && r.x < LOS + FT.DECLARE_X && dist(d, r) > FT.NEAR && state.t < FT.MAX_T) {      /* v0.91 (SIM) GAP FIT: until the ball declares (the back past the line, or on him), a front man plays his own gap: a lineman steps a yard into the backfield in his gap and stays within DL_W yd of it across; a backer comes downhill to LB_X yd and slides with the back up to LB_W yd (his scrape). He does not run at the mesh. The contain men keep contain */
        const isDL = d.pos === 'DL' || d.blitz, w = d.trapRd ? FT.TRAP_W : isDL ? FT.DL_W : FT.LB_W, gy = d.y0 + clamp(r.y - d.y0, -w, w), gx = LOS + (d.trapRd ? FT.TRAP_X : isDL ? FT.DL_X : FT.LB_X);
        bodyMove(d, gx, gy, d.spdFull, dt, true); return;
      }
      if (flow) { const q = interceptPt(d, r, d.spdFull); bodyMove(d, Math.max(q.x, LOS + RR2.FLOW_DEPTH), q.y, d.spdFull, dt, true); return; }
      pursue(d, r, d.spdFull, dt, lead);
    }
  }
  function runnerStep(dt) {
    const r = carrier, spd = r.spd * C.RUN_BOOST, t = state.t;
    let sp = spd * (1 - RC.BRAKE * Math.max(0, -steer.x)), vyT = clamp(steer.y, -1, 1) * Math.min(RC.VY_MAX, sp);
    if (juke && t - juke.t0 < RC.JUKE_T) { const jm = jkMove(spd, vyT); sp = jm.sp; vyT = jm.vy; }
    else if (juke) juke = null;
    if (r.y < 4 && vyT < 0) vyT *= 0.5; else if (r.y > FW - 4 && vyT > 0) vyT *= 0.5;   /* a runner who hugs the sideline is not pushed out by the stick alone (a soft edge) */
    if (BD) bodySync(r);
    let vxT = Math.sqrt(Math.max(0, sp * sp - vyT * vyT)); const k = Math.min(1, RC.ACC * dt);
    if (BD && BD.BACK && !juke) { const v = backRun(spd, r); vxT = v.x; vyT = v.y; }      /* v0.39 SIM: the stick back slows him, then turns him around (he can run backwards) */
    r.vx += (vxT - r.vx) * k; r.vy += (vyT - r.vy) * k;
    if (BD) { const cap = bodyGain(r, r.bv, Math.max(r.bv, spd * jkBoost()), dt), v = Math.hypot(r.vx, r.vy); if (v > cap) { r.vx *= cap / v; r.vy *= cap / v; } r.bv = Math.min(v, cap); }      /* v0.28 body: the runner builds up to his speed */
    const xPrev = r.x; r.x += r.vx * dt; r.y += r.vy * dt; r.facing = Math.atan2(r.vy, r.vx); if (runLosY === null && xPrev < LOS && r.x >= LOS) runLosY = r.y;      /* v1.00: where he crossed the line */
    if (r.y <= 0.5 || r.y >= FW - 0.5) { r.y = clamp(r.y, 0, FW); emit('OUT_OF_BOUNDS', {}); return whistle('RUSH', null, r.x - LOS); }
    if (r.x >= C.GOAL_X) return whistle('RUSH', null, r.x - LOS);
  }

  /* ---------- v0.49 TACKLING PHYSICS (SIM; BD.TACKLE) ----------
     MASS x SPEED: the chance is scaled by (tackler's momentum / runner's momentum)^EXP, kept within [MIN_K, MAX_K]. The tackler's momentum
       counts his own speed toward the runner plus BASE_V (a standing tackler still has his body), the runner's his full speed.
     ANGLE: from behind it is an arm tackle (x BEHIND_K). GANG: each other defender within GANG_R adds GANG (on top of the old TK_EXTRA).
     FALL FORWARD: a tackled runner falls forward FALL_K x his forward speed (at most FALL_MAX yd); hit head-on only HEAD_K of that, scaled by
       his weight over the tackler's. BROKEN TACKLE: the runner loses STUMBLE (less a little per rating point over 5) of his speed. */
  const TKP = BD && BD.TACKLE ? BD.TACKLE : null;
  function tkMass(p) { return (TKP.MASS[p.pos] || 220); }
  function tkChance(d, r, p, all) {
    const rv = Math.hypot(r.vx || 0, r.vy || 0), dx = r.x - d.x, dy = r.y - d.y, dd = Math.hypot(dx, dy) || 1;
    const close = Math.max(0, ((d.vx || 0) * dx + (d.vy || 0) * dy) / dd);      /* the tackler's speed toward the runner */
    const k = Math.pow((tkMass(d) * (close + TKP.BASE_V)) / (tkMass(r) * Math.max(TKP.BASE_V, rv)), TKP.EXP);
    let q = p * clamp(k, TKP.MIN_K, TKP.MAX_K);
    if (d.x < r.x - 0.3) q *= TKP.BEHIND_K;
    let g = 0; all.forEach(function (e) { if (e !== d && dist(e, r) <= TKP.GANG_R) g++; }); q += TKP.GANG * g;
    return clamp(q, C.TK_MIN, TKP.P_MAX);
  }
  function tkFall(d, r) {
    const fwd = Math.max(0, r.vx || 0), head = d.x > r.x + 0.3;
    const f = Math.min(TKP.FALL_MAX, fwd * TKP.FALL_K) * (head ? TKP.HEAD_K * tkMass(r) / tkMass(d) : 1);
    if (f > 0.05) { r.x += f; emit('FALL_FORWARD', { runner: r.id, yds: r2(f) }); }
    return f;
  }
  function tkStumble(r, rating) {
    const f = 1 - clamp(TKP.STUMBLE - TKP.STUMBLE_K * ((rating || 5) - 5), 0.1, 0.6);
    r.vx *= f; r.vy *= f; if (r.bv !== undefined) r.bv *= f;
  }
  /* ---------- v0.65 (SIM) CONTACT: step 2 of the realism plan ----------
     A tackle try (a defender in reach) is a contact. First the WHIFF: did he get hold of him at all (the runner sliding sideways faster than he can
     follow, him coming in out of control, a juke, elusiveness against tackling)? If he did, the HIT: momentum along the line between them
     (each man's own weight), which can slow, stop or knock the runner back; then the HOLD: the runner keeps driving, the tacklers on him slow him
     by their grip (weight, tackling, angle: an arm tackle from behind holds little) against his drive (weight, power), more men join, and he either
     goes down or breaks free. Nothing is rolled for the tackle itself except the whiff and the break-free chance. */
  const CN = BD && BD.CONTACT ? BD.CONTACT : null;
  function wtOf(p) { return p.wt || (TKP && TKP.MASS[p.pos]) || 220; }
  function tklOf(d) { const a = d.ab || {}; return a.tackle !== undefined ? a.tackle : a.runStop !== undefined ? a.runStop : (d.rt && d.rt.def) || 5; }
  function powOf(r) { const a = r.ab || {}; return a.power !== undefined ? a.power : r.pos === 'TE' ? 6 : 4.5; }
  function eluOf(r) { const a = r.ab || {}; return a.elusive !== undefined ? a.elusive : a.spd !== undefined ? a.spd : 5; }
  function angOf(d, r) {      /* 0 head-on (he meets him), 1 from the side, 2 from behind */
    const rv = Math.hypot(r.vx || 0, r.vy || 0); if (rv < 0.5) return 0;
    const c = ((d.x - r.x) * r.vx + (d.y - r.y) * r.vy) / (rv * (dist(d, r) || 1));      /* + : the tackler is where he is going */
    return c > 0.5 ? 0 : c > -0.4 ? 1 : 2;
  }
  function jkWhiff(d, r, close) {      /* the extra miss chance a move gives against this tackler */
    const bite = CN.JUKE_BITE ? clamp((close - CN.JUKE_BITE[0]) / (CN.JUKE_BITE[1] - CN.JUKE_BITE[0]), 0, 1) : 1, MV = CN.MOVES;
    if (!MV) return CN.W_JUKE * bite;
    if (r.jkOn !== d) return 0;      /* v0.87: a move beats the man it was aimed at, not everyone who arrives in the next half second */
    if (r.jkMove === 'spin') return MV.W_SPIN * bite;
    if (r.jkMove === 'stiff') { const a = r.ab || {}, pw = a.power !== undefined ? a.power : 5; return MV.W_STIFF * clamp(wtOf(r) / wtOf(d), 0.6, 1.5) * (1 + MV.POW_K * (pw - 5)); }      /* a stiff arm: his weight over the tackler's, and his power */
    return CN.W_JUKE * bite;
  }
  function contactTry(d, r, jk) {
    const dx = r.x - d.x, dy = r.y - d.y, q = Math.hypot(dx, dy) || 1, ux = dx / q, uy = dy / q;
    const lat = Math.abs(-(r.vx || 0) * uy + (r.vy || 0) * ux), close = Math.max(0, (d.vx || 0) * ux + (d.vy || 0) * uy), tk = tklOf(d);
    const held = r.hold && r.hold.ds.length;      /* a man already wrapped up is easy to get hold of */
    let pw = CN.W0 + CN.W_LAT * Math.max(0, lat - CN.ADJ * (1 + CN.ADJ_K * (tk - 5))) + CN.W_FAST * Math.max(0, close - CN.V_CTRL) + CN.W_ELU * (eluOf(r) - 5) - CN.W_TKL * (tk - 5) + (jk ? jkWhiff(d, r, close) : 0);      /* v0.87 (SIM): a juke fools a tackler only as far as he has committed (JUKE_BITE: none closing at 2 yd/s or less, all at 6+); with MOVES, only the man the move was aimed at (jkWhiff) */
    pw = held ? CN.W_MIN : clamp(pw, CN.W_MIN, CN.W_MAX);
    return rng() >= pw;
  }
  function wrap(d, r, canFumble) {      /* he has him: the hit, then he holds on */
    const dx = r.x - d.x, dy = r.y - d.y, q = Math.hypot(dx, dy) || 1, ux = dx / q, uy = dy / q, mr = wtOf(r), md = wtOf(d);
    const ang = angOf(d, r), first = !(r.hold && r.hold.ds.length);
    if (first) {
      const vr = (r.vx || 0) * ux + (r.vy || 0) * uy, vd = (d.vx || 0) * ux + (d.vy || 0) * uy, v2 = (mr * vr + md * vd * CN.HIT) / (mr + md * CN.HIT);
      let nvx = (r.vx || 0) + (v2 - vr) * ux, nvy = (r.vy || 0) + (v2 - vr) * uy;
      if (nvx < -CN.KB_MAX) { nvy *= -CN.KB_MAX / nvx; nvx = -CN.KB_MAX; }
      r.vx = nvx; r.vy = nvy; r.hold = { ds: [], t0: state.t, v: Math.hypot(nvx, nvy), dir: Math.atan2(nvy, nvx), ang: ang };
      if (canFumble) {
        const imp = (md / 220) * Math.max(0, vd - vr) / CN.IMP0, sec = (r.ab && r.ab.hands !== undefined && r.pos !== 'RB') ? r.ab.hands : 5;
        if (rngH() < CN.F0 * imp * imp * (1 - CN.SEC_K * (sec - 5))) return fumble(d, r);
      }
    } else if (canFumble && r.hold.ds.length === 1 && rngH() < CN.F_STRIP) return fumble(d, r);
    d.hold = { ox: d.x - r.x, oy: d.y - r.y, g: (md / 220) * (1 + CN.TK_A * (tklOf(d) - 5)) * CN.ANG[ang] };
    d.stun = state.t + 99; r.hold.ds.push(d);
    emit('CONTACT', BD ? { defender: d.id, runner: r.id, angle: ['head-on', 'side', 'behind'][ang], x: r2(r.x - LOS) } : { defender: d.id, runner: r.id, angle: ['head-on', 'side', 'behind'][ang] }); if (isRun && !runFirst && r === carrier) runFirst = { pos: d.pos, x: r2(r.x - LOS), free: !d.bk, blitz: !!d.blitz, t: r2(state.t) };      /* v1.00: the run's first contact */
    return false;
  }
  function fumble(d, r) {
    if (rngH() < CN.LOST) { emit('FUMBLE', { runner: r.id, defender: d.id }); d.stat.tkl = 1; state.ball.state = 'dead'; whistle('FUMBLE', d, r.x - LOS); return true; }
    emit('FUMBLE_KEPT', { runner: r.id, defender: d.id }); d.stat.tkl = 1; whistle(isRun || r === QB ? 'RUSH' : 'COMPLETE', d, r.x - LOS); return true;      /* the offense falls on it: down at the spot */
  }
  function holdStep(r, dt, kind) {      /* the runner drives on, the men on him drag him down; true when the play ended */
    const h = r.hold, t = state.t;
    if (!h || !h.ds.length) { r.lx = r.x; r.ly = r.y; return false; }
    const lx = r.lx !== undefined ? r.lx : r.x, ly = r.ly !== undefined ? r.ly : r.y;
    let g = 0; h.ds.forEach(function (d) { g += d.hold.g; });
    const drive = (wtOf(r) / 220) * (1 + CN.PW_A * (powOf(r) - 5));
    if (rngH() < CN.BRK * Math.pow(drive / Math.max(0.05, g), CN.BRK_EXP) * dt) {      /* he breaks free */
      h.ds.forEach(function (d) { d.hold = null; d.stun = t + C.TK_STUN[0] + rngH() * (C.TK_STUN[1] - C.TK_STUN[0]); d.cd = t + C.TK_COOL; emit('MISSED_TACKLE', { defender: d.id, broken: true }); });
      r.hold = null; r.bv = Math.max(0, h.v); r.lx = r.x; r.ly = r.y; return false;
    }
    if (CN.TRIP_K && h.ang > 0 && h.v > CN.TRIP_V && rngH() < CN.TRIP_K * (h.v - CN.TRIP_V) * dt) {      /* v0.69: tripped up at speed */
      const d = h.ds[0]; d.stat.tkl = 1; h.ds.forEach(function (e) { e.hold = null; }); emit('TRIPPED', { runner: r.id, defender: d.id });
      r.x += Math.cos(h.dir) * Math.min(1.5, h.v * 0.15); whistle(kind, d, r.x - LOS); return true;      /* he falls forward a little */
    }
    const ctk = CT && CT.THRU && CT.THRU_TK && !isRun && thr && r === thr.rec ? CT.THRU_TK : 1;      /* v1.62 (CATCH.THRU_TK): a receiver wrapped up after the catch goes down THRU_TK x faster */
    h.v -= CN.DECEL * ctk * (g / drive) * dt;
    if (CN.STRIDE && t - h.t0 >= CN.STRIDE.T && h.v > 0) h.v = Math.min(h.v, Math.max(CN.STRIDE.V_MIN, CN.STRIDE.V + CN.STRIDE.PW * (powOf(r) - 5)) * Math.min(1, drive / Math.max(0.05, g)));      /* v0.79 (SIM): wrapped up, he loses his stride: after STRIDE.T s he can only churn forward (STRIDE.V yd/s, more for a powerful runner, less when the men on him outweigh him); before, a man grabbed from behind kept running at full speed and dragged the tackler 4-5 yd */
    const wantA = Math.hypot(r.x - lx, r.y - ly) > 1e-4 ? Math.atan2(r.y - ly, r.x - lx) : h.dir;      /* where he is trying to go */
    if (h.v > 0) h.dir = h.dir + clamp(((wantA - h.dir + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, -1.5 * dt, 1.5 * dt);      /* held, he turns slowly */
    const v = h.v; r.x = lx + Math.cos(h.dir) * v * dt; r.y = ly + Math.sin(h.dir) * v * dt; r.vx = Math.cos(h.dir) * v; r.vy = Math.sin(h.dir) * v; r.bv = Math.abs(v);
    h.ds.forEach(function (d) { d.x = r.x + d.hold.ox; d.y = r.y + d.hold.oy; d.vx = r.vx; d.vy = r.vy; });
    r.lx = r.x; r.ly = r.y;
    if ((v <= CN.STOP_V && t - h.t0 >= CN.MIN_HOLD) || t - h.t0 >= CN.MAX_HOLD) {
      const d = h.ds[0]; d.stat.tkl = 1; h.ds.forEach(function (e) { e.hold = null; });
      if (CN.FALL && Math.cos(h.dir) > 0) { const fw = CN.FALL * Math.cos(h.dir) * Math.min(1, drive / Math.max(0.05, g)); r.x += fw; }      /* v0.83 (SIM): brought down going forward, he falls forward (the ball is spotted where it lands, not where his feet stopped): up to FALL yd, less when they outweigh him */
      whistle(kind, d, r.x - LOS); return true;
    }
    return false;
  }
  function runTackles() {
    const r = carrier, t = state.t, all = rushers.concat(defs);
    if (t < r.catchT + C.TK_SAFE) return;
    if (CN && holdStep(r, C.DT, 'RUSH')) return;      /* v0.65 */
    for (let i = 0; i < all.length; i++) {
      const d = all[i];
      if (d.mode !== 'pursue' || d.cd > t || t < d.stun) continue;
      const behind = d.x < r.x, reach = behind ? C.TK_REACH_BEHIND : C.TK_REACH_HEAD, q = dist(d, r);
      if (q > reach) continue;
      state.contact = { by: d.id, runner: r.id, t: state.t };      /* v0.62 view only: the moment a tackle try starts */
      let near = 0; all.forEach(function (e) { if (dist(e, r) <= C.TK_EXTRA_R) near++; });
      if (CN) {      /* v0.65: contact */
        if (contactTry(d, r, t < (r.jk || 0))) { if (wrap(d, r, true)) return; continue; }
        d.stun = t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); d.cd = t + C.TK_COOL; emit('MISSED_TACKLE', { defender: d.id }); continue;
      }
      let p = C.TK_BASE + C.TK_DEF_K * (d.rt.def - 5) - C.TK_RUNNER * (r.rt.run - 5) + C.TK_EXTRA * (near - 1);
      if (q >= C.TK_LONG) p *= C.TK_LONG_MULT;
      p = clamp(p, C.TK_MIN, C.TK_MAX);
      if (t < (r.jk || 0)) { const M = RC.JUKE_M; p *= clamp(M[0] - (r.rt.run - 5) * M[1], M[2], M[3]); }
      if (TKP) p = tkChance(d, r, p, all);
      if (rng() < p) {
        d.stat.tkl = 1;
        if (rng() < RC.FUMBLE) { emit('FUMBLE', { runner: r.id, defender: d.id }); state.ball.state = 'dead'; return whistle('FUMBLE', d, r.x - LOS); }
        return whistle('RUSH', d, r.x - LOS + (TKP ? tkFall(d, r) : 0));
      }
      d.stun = t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); d.cd = t + C.TK_COOL; if (TKP) tkStumble(r, r.rt.run);
      emit('MISSED_TACKLE', { defender: d.id });
    }
  }

  /* ---------- ending the play ---------- */
  function whistle(kind, who, yds) {
    if (state.phase === 'dead') return;
    { const WO = BD && BD.WIDE && BD.WIDE.ON && BD.WIDE.OOB_R; if (WO && carrier && who && who.side !== carrier.side && (kind === 'COMPLETE' || kind === 'RUSH') && Math.min(carrier.y, FW - carrier.y) <= WO) { carrier.y = carrier.y < MID ? 0 : FW; emit('OUT_OF_BOUNDS', { forced: true, by: who.id }); } }      /* v1.55 (BODY.WIDE.OOB_R; NFL: about a third of sideline catches end out of bounds): brought down within OOB_R yd of the sideline = driven out of bounds (no random draw) */
    state.phase = 'dead'; state.outcome = kind;
    vwEnd = { who: who || null, kind: kind };      /* v0.45: for the view fields only */
    const fin = { COMPLETE: kind === 'COMPLETE' ? r1(yds) : 0, INCOMPLETE: 0, INTERCEPTED: 0, SACKED: r1(yds), RUSH: r1(yds), FUMBLE: r1(yds) };
    const pl = {}; const g = (p) => pl[p.id] || (pl[p.id] = {});
    const passer = g(QB);
    if (kind === 'RUSH' || kind === 'FUMBLE') { const rn = g(carrier); rn.car = 1; rn.ryd = fin[kind]; if (kind === 'FUMBLE') rn.fum = 1; if (who) g(who).tkl = 1; }
    else if (kind === 'SACKED') { passer.sck = 1; if (who) g(who).sck = 1; }      /* v1.57b: a ball still held at MAX_PLAY_T is a sack with no sacker (#352: it threw here) */
    else { passer.att = 1; if (kind === 'COMPLETE') { passer.cmp = 1; passer.yds = fin.COMPLETE; } else if (kind === 'INTERCEPTED') passer.int = 1; else passer.yds = 0; }
    if (thr && thr.rec) { const t = g(thr.rec); t.tgt = 1; if (kind === 'COMPLETE') { t.rec = 1; t.yds = fin.COMPLETE; } }
    if (kind === 'INTERCEPTED') { if (ret) { g(ret.d).pk = 1; if (who && who.side === 'off') g(who).tkl = 1; } else g(who).pk = 1; }      /* v1.53: on a return the pick is the returner's; the man who brought him down gets the tackle */
    if (kind === 'COMPLETE' && who) g(who).tkl = 1;
    res = { wk: 0, h: 0, a: 1, sc: [0, 0], src: 'pc',
      play: Object.assign({ concept: state.concept, defense: state.defense, outcome: kind, yds: fin[kind], tt: tThrow === null ? null : r2(tThrow),
        t: r2(state.t), rushT: r2(tSack), thr: thrRec, land: landSpot ? { x: r2(landSpot.x), y: r2(landSpot.y) } : null }, state.live ? { scheme: state.live.scheme, look: state.live.look, rush: rushers.length } : {}), pl: pl };
    if (C.BODY && C.BODY.HASH) { const eb = kind === 'INCOMPLETE' || kind === 'THROWN_AWAY' ? null : carrier || (kind === 'SACKED' ? QB : null); res.play.bd = r2(BDY); res.play.endY = eb ? r2(eb.y - FMID) : null; }      /* v1.44: where across the field it started and ended (from the middle; null = no carrier: the spot stays) */
    if (retInfo) { if (ret) { const R = ret.d; retInfo.ex = r2(R.x); retInfo.ey = r2(R.y); retInfo.tkl = who && who.side === 'off' ? who.id : retInfo.tkl; }
      retInfo.yds = r1(retInfo.px - retInfo.ex); retInfo.pickYd = r1(retInfo.px - LOS); res.play.ret = retInfo; }      /* v1.53: px/py where he picked it, ex/ey where he went down (field yards: x along, 0-120, the offense going up; y across), yds = return yards, by / tkl = who returned it / who brought him down, td = a pick-six, tb = a touchback, two = a two-point try (dead at once) */
    if (isRun) { res.play.runPlay = runId || 'inside'; if (front !== null) res.play.front = front; }      /* v0.14: which run play (and, for a draw, which front) */
    const we = { outcome: kind, yds: fin[kind], who: who ? who.id : null };
    if (BD && isRun && carrier) { const fc = state.contact || null; we.hole = runPl ? r2(MID + runPl.hole[1]) : null; we.ry = r2(runLosY !== null ? runLosY : carrier.y); if (who) { we.whoFree = !who.bk; we.whoBlitz = !!who.blitz; we.whoPos = who.pos; } we.first = runFirst; }      /* v1.00: for the run note: where he crossed the line vs the hole, the tackler (never blocked? a blitzer?), the first contact */
    emit('WHISTLE', we);
    state.players.forEach(function (p) { if (p.mode !== 'dead') { p.vx = 0; p.vy = 0; } });
  }
  function doSack() {
    const r = QB; winner.x = r.x - 0.8; winner.y = r.y;
    emit('SACK', BD ? { qb: r.id, rusher: winner.id, t: r2(state.t), blitz: winner.pos !== 'DL', beat: winner.wasEng || null, rush: rushers.length, held: !!(qbm && qbm.moved) } : { qb: r.id, rusher: winner.id });      /* v1.00: for the play note: when, a blitzer or a lineman, the blocker he beat (null: nobody blocked him), how many rushed, whether the QB had left his spot */
    whistle('SACKED', winner, r.x - LOS);
  }

  /* ---------- v0.33: THE QB MOVES, PUMP FAKES, AND DEFENDERS READ HIM ----------
     QB: after his drop (QB_DROP_T) the left stick moves him (C.QBM). Moving 3+ yd to the side or 3+ yd deeper than his drop takes him out of the
     pocket: the sack clock stops and the rushers chase him; a sack is then a tackle (SACK_R, SACK_P). Across the line he is a runner (the stick
     steers, A / RT jukes). Out of bounds: the play ends there. Throwing on the move is less accurate (RUN_SCATTER per yd/s).
     PUMP: the QB fakes toward a receiver (PUMP_T, no throw meanwhile; a throw pressed during it goes right after).
     EYES (SIM only, BD.EYES): zone defenders drift toward where the QB looks: the receiver whose button is held (a stare), or the side he rolls to.
     A pump makes them bite toward that receiver for a moment. Man defenders watch their man (only a short route's man bites on a pump).
     A zone defender leaning with the eyes when the ball goes the other way breaks late. */
  const EY = BD && BD.EYES ? BD.EYES : null;
  const CV = BD && BD.COVER ? BD.COVER : null;
  const SM = BD && BD.SMART ? BD.SMART : null;      /* v0.41 Stage 5: the offense's smarts (SIM) */
  const DS = !!(BD && BD.DSPD);      /* v0.55: own speeds before the catch (SIM) */
  const mSpd = function (d, r) { return DS ? Math.min(d.spdFull, r.spd) : r.spd * C.PRE_DEF; };      /* as fast as the receiver he is matching (ARCADE: .95 of him) */
  const MN = BD && BD.MAN ? BD.MAN : null;      /* v0.54: man coverage as a chase (SIM) */
  const CT = BD && BD.CATCH ? BD.CATCH : null;      /* v0.53: the catch by position (SIM) */
  const PR = BD && BD.PRO ? BD.PRO : null;      /* v0.38 Stage 4: real pass protection (SIM) */      /* v0.37 Stage 3: coverage rules (SIM) */
  function doPump(target) {
    if (state.phase !== 'live' || state.ball.state !== 'held' || state.t < qbm.pumpT) return;
    const r = recs[target]; if (!r) return;
    qbm.pumpT = state.t + C.QBM.PUMP_T; qbm.pumps++; state.qb.pump = qbm.pumpT; qbm.look = target; qbm.lookT0 = state.t - (EY ? EY.PUMP_STARE : 0); state.qb.look = target;
    emit('PUMP', { target: r.id, n: qbm.pumps });
    if (!EY) return;
    const k = Math.pow(EY.PUMP_DECAY, qbm.pumps - 1);
    defs.forEach(function (d) {
      if (d.mode !== 'cover' || !d.cov) return;
      const sk = k * clamp(1 - EY.BITE_DEF * (d.rt.def - 5), 0.4, 1.3), t0 = state.t + EY.BITE_REACT;
      if (d.cov.type === 'man') { if (d.cov.r === target && r.x - LOS < EY.BITE_MAN_X) d.bite = { t0: t0, t1: t0 + EY.BITE_T * sk, x: r.x + 0.5, y: r.y }; return; }      /* only his man on a short route */
      if (dist(d, r) > EY.BITE_R) return;
      const bx = d.cov.deep ? Math.max(r.x + 2, d.x - EY.BITE_DEEP_X * sk) : r.x + 1, by = d.y + clamp(r.y - d.y, -EY.BITE_Y, EY.BITE_Y) * sk;
      d.bite = { t0: t0, t1: t0 + EY.BITE_T * sk, x: bx, y: by };
    });
    const bit = defs.filter(function (d) { return d.bite && d.bite.t0 > state.t; }); if (bit.length) emit('BITE', { ids: bit.map(function (d) { return d.id; }), deep: bit.some(function (d) { return d.cov && d.cov.deep; }) });      /* v1.01: who bit on the pump */
  }
  function eyesStep(dt) {
    if (!EY || state.ball.state !== 'held') return;
    const vy = QB.vy || 0;
    if (Math.abs(vy) > EY.ROLL_V) qbm.rollT += dt; else qbm.rollT = Math.max(0, qbm.rollT - 2 * dt);
    let ey = null, stare = 0;
    if (qbm.look !== null && recs[qbm.look]) { ey = recs[qbm.look].y; stare = state.t - qbm.lookT0; }
    else if (qbm.rollT > 0) { ey = QB.y + Math.sign(vy || 1) * EY.ROLL_Y; stare = qbm.rollT; }
    const JP = EY.JUMP && (EY.JUMP.ON || jumpPlan) && qbm.look !== null && recs[qbm.look] ? EY.JUMP : null;
    defs.forEach(function (d) {
      if (!d.cov || d.cov.type !== 'zone') return;
      if (JP && !d.cov.deep && !d.jump && !d.jumpSeen && d.mode === 'cover' && !d.spy) {      /* v1.32 (SIM, EYES.JUMP): an underneath zone defender, the QB staring at a man near him: jump the route, or hold his zone (once a play) */
        const r = recs[qbm.look], react = clamp(EY.REACT - EY.REACT_DEF * (d.rt.def - 5), 0.15, 0.6), dr = dist(d, r);
        if (stare > react && dr < JP.R && r.x - LOS < JP.MAX_X && r.x - LOS > -1) {
          d.jumpSeen = true;
          let nb = 0; recs.forEach(function (q) { if (q !== r && q.x > d.x && q.x - d.x < 12 && Math.abs(q.y - d.y) < 8) nb++; });
          const f = { dr: dr, rx: r.x - LOS, dx: d.x - LOS, nb: nb, st: stare, def: d.rt.def || 5, rv: Math.hypot(r.vx || 0, r.vy || 0), tw: ((r.x - d.x) * (r.vx || 0) + (r.y - d.y) * (r.vy || 0)) < 0 ? 1 : 0 };
          let go;
          if (jumpPlan) { go = jumpN === 0 ? jumpPlan.val : false; if (jumpN === 0) emit('JUMPOPP', { def: d.id, r: qbm.look, f: f }); jumpN++; }
          else { const W = JP.W, x = [1, f.dr / 5, f.rx / 10, f.dx / 10, f.nb, f.st, (f.def - 5) / 2, f.rv / 5, f.tw]; let z = 0; for (let i = 0; i < W.length; i++) z += W[i] * x[i]; z += JP.NOISE * Math.max(0.3, 1 - JP.NOISE_DEF * (f.def - 5)) * gH0(); go = z > 0; }
          if (go) { d.jump = { r: qbm.look, t1: state.t + JP.T }; emit('JUMP', { def: d.id, r: qbm.look }); }
        }
      }
      const lmax = d.cov.deep ? EY.LEAN_DEEP : EY.LEAN_SHORT, react = clamp(EY.REACT - EY.REACT_DEF * (d.rt.def - 5), 0.15, 0.6);
      let want = 0;
      if (ey !== null && stare > react) want = clamp(ey - d.cov.zy, -lmax, lmax) * Math.min(1, (stare - react) / EY.BUILD);
      d.lean = (d.lean || 0) + (want - (d.lean || 0)) * Math.min(1, (want ? EY.RATE : EY.BACK) * dt);
    });
  }
  function qbRun() {      /* the QB crossed the line: he is a runner now */
    carrier = QB; QB.mode = 'run'; QB.catchT = state.t; QB.catchX = QB.x; QB.safe = 0; QB.spd = QB.qbt ? QB.qbt.spd : C.QBM.SPD; QB.rt = Object.assign({}, QB.rt, { run: QB.rt.run || 5, spd: QB.rt.spd || 5 });      /* a copy: the team's own ratings are never changed */
    state.ball.state = 'carried'; state.ball.carrier = QB.id; state.yac = true; yacMan = true; steer = qbm.mv; state.qb.loose = true;
    emit('SCRAMBLE', { x: r2(QB.x), y: r2(QB.y) });
    defs.concat(rushers).forEach(function (d) { d.mode = 'pursue'; d.cd = 0; d.stun = 0; d.cside = 0; d.deep = EY ? d.x - QB.x >= BD.PURSUIT.DEEP_X : false; d.bite = null; });
  }
  function dropT() { return state.qb.drop ? state.qb.drop.t : C.QB_DROP_T; }
  function dropBack() { return state.qb.drop ? state.qb.drop.back : C.QB_DROP_T * C.QB_DROP; }
  function dropXAt(t) { return LOS + C.QB_X - Math.min(t, dropT()) / dropT() * dropBack(); }
  function qbStep(dt) {
    const Q = C.QBM, dropX = dropXAt(state.t), m = qbm.mv, mm = Math.hypot(m.x, m.y);
    if (qbm.y0 === null) qbm.y0 = QB.y;
    const RO = state.qb.roll && BD.ROLL;
    if (RO && (mm < 0.2 || qbm.mv === qbm.smv) && state.ball.state === 'held') {      /* v1.02: the called QB path: a sprint-out or roll goes from the snap (ROLL.T0) to ROLL.Y yd outside, ROLL.X yd deep; a bootleg sells the run fake the other way first (BOOT_FAKE s), then boots out; past the spot he keeps drifting toward the sideline (DRIFT) */
      const sd = state.qb.roll.s * (state.qb.roll.k === 'boot' ? 1 : 1), boot = state.qb.roll.k === 'boot', t0 = boot ? RO.BOOT_FAKE : RO.T0;
      if (state.t >= t0) { const ty = MID + sd * RO.Y, tx = LOS - RO.X, dx = tx - QB.x, dy = ty - QB.y, dd = Math.hypot(dx, dy); qbm.mv = qbm.smv = dd > 0.8 ? { x: dx / dd, y: dy / dd } : { x: 0.3, y: sd * RO.DRIFT }; qbm.scripted = true; }
      else if (boot) { qbm.mv = qbm.smv = { x: -0.5, y: -sd * 0.3 }; qbm.scripted = true; }
    }
    const m2 = qbm.mv, mm2 = Math.hypot(m2.x, m2.y);
    if (!qbm.moved && (mm2 < 0.2 || (state.t < dropT() && !(RO && qbm.scripted)))) { QB.x = dropX; QB.vx = state.qb.drop && state.t < dropT() ? -dropBack() / dropT() : 0; QB.vy = 0; return; }      /* v0.67: in his drop he is moving back (a throw now is off his back foot) */      /* the drop as before (bots never move him) */
    qbm.moved = true;
    const sp = (state.t < qbm.pumpT ? Q.PUMP_SLOW : 1) * (QB.qbt ? QB.qbt.spd : Q.SPD), tvx = m2.x * sp, tvy = m2.y * sp;
    if (BD) { bodySync(QB); const k = Math.min(1, Q.ACC * dt); QB.vx += (tvx - QB.vx) * k; QB.vy += (tvy - QB.vy) * k; const cap = bodyGain(QB, QB.bv, sp, dt), v = Math.hypot(QB.vx, QB.vy); if (v > cap) { QB.vx *= cap / v; QB.vy *= cap / v; } QB.bv = Math.min(v, cap); }
    else { const k = Math.min(1, Q.ACC * dt); QB.vx += (tvx - QB.vx) * k; QB.vy += (tvy - QB.vy) * k; }
    QB.x += QB.vx * dt; QB.y += QB.vy * dt; if (Math.hypot(QB.vx, QB.vy) > 0.3) QB.facing = Math.atan2(QB.vy, QB.vx); else QB.facing = 0;
    if (QB.y <= 0.5 || QB.y >= FW - 0.5) { QB.y = clamp(QB.y, 0, FW); carrier = QB; emit('OUT_OF_BOUNDS', {}); return whistle('RUSH', null, QB.x - LOS); }
    if (QB.x >= LOS) return qbRun();
    if (!qbm.loose && (Math.abs(QB.y - qbm.y0) > Q.ESC_Y || QB.x < LOS + C.QB_X - dropBack() - Q.ESC_BACK)) {      /* out of the pocket: the rush becomes a chase */
      qbm.loose = true; state.qb.loose = true; emit('SCRAMBLE', { pocket: false });
      rushers.forEach(function (d) { if (d.mode === 'rush') { d.mode = 'qbchase'; d.cd = state.t + (BD && BD.CHASE ? BD.CHASE.DELAY + (BD.CHASE.SHED && d.eng ? BD.CHASE.SHED * (d.lev >= 0.5 ? 0.5 : 1) : 0) : Q.CHASE_DELAY); } });      /* v1.06 (SIM, CHASE.SHED): a rusher still in his block when the QB breaks the pocket has to get off it first (half the time if he was already winning it) */
    }
  }
  function qbChase(dt) {      /* rushers after a QB out of the pocket; a sack is a tackle */
    rushers.forEach(function (d) {
      if (d.mode !== 'qbchase') return;
      if (state.t < d.cd) { stunStep(d, dt); return; }
      if (state.t < d.stun) { stunStep(d, dt); return; }
      if (BD && BD.CHASE) {      /* v0.60: own speed; the rusher outside the QB on his running side keeps contain */
        const K = BD.CHASE, sp = d.spdFull * K.K, q = interceptPt(d, QB, sp), sd = Math.sign(QB.vy || 0);
        let wide = null; if (sd !== 0 && Math.abs(QB.vy) > 2) rushers.forEach(function (e) { if (e.mode === 'qbchase' && Math.sign(e.y - QB.y) === sd && (!wide || (e.y - wide.y) * sd > 0)) wide = e; });
        bodyMove(d, q.x, q.y + (d === wide ? sd * K.CONTAIN : 0), sp, dt, true);
      } else if (BD) { const q = interceptPt(d, QB, d.spdFull * C.QBM.CHASE_K); bodyMove(d, q.x, q.y, d.spdFull * C.QBM.CHASE_K, dt, true); } else moveToward(d, QB.x + QB.vx * 0.3, QB.y + QB.vy * 0.3, d.spdFull * C.QBM.CHASE_K, dt);
      if (dist(d, QB) <= (RU && RU.SACK_R ? RU.SACK_R : C.QBM.SACK_R) && state.phase === 'live' && state.ball.state === 'held') {      /* v1.49 (RUSH.SACK_R): the reach at which a rusher gets a hand on him */
        state.contact = { by: d.id, runner: QB.id, t: state.t };      /* v0.62 view only */
        if (CN ? contactTry(d, QB, false) : rng() < clamp(C.QBM.SACK_P + C.TK_DEF_K * (d.rt.def - 5), 0.3, 0.95)) { winner = d; return doSack(); }      /* v0.65: a sack is a tackle on the QB: if he gets hold of him, he is down */
        d.stun = state.t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); emit('MISSED_TACKLE', { defender: d.id });
      }
    });
  }

  /* ---------- v0.45 VIEW STATE (output only) ----------
     After every step each player gets plain fields a view can draw without guessing. Nothing in the sim reads them; no rng is used.
     p.act  : stance | ready | run | drop | throw | pump | block | beaten | rush | cover | catch | carry | juke | tackle | down | idle
     p.face : body direction, radians (0 = downfield, +x; pi/2 = toward +y)
     p.look : what his head points at: a player id (string), {x, y} on the field, or null (straight ahead)
     p.pump : the QB only: { target: id, k: 0..1 } during a pump fake, else null
     v0.62 (for the 3D page, bulletin #242): act 'hit' (the QB for .4 s after QB_HIT; p.hitBy and look = the hitter), act 'bat' (the rusher who
     batted the ball, .5 s); state.contact = { by, runner, t } the moment each tackle try starts (made or missed); p.drop on the QB = { start, back, steps }. */
  let vwEnd = null;
  function vwId(p) { return p ? p.id : null; }
  function viewState() {
    const t = state.t, ph = state.phase, b = state.ball, air = b.state === 'air', bp = { x: r2(b.x), y: r2(b.y) };
    const pumpOn = qbm && qbm.pumpT && t < qbm.pumpT && b.state === 'held', thrT = thr ? thr.t0 + thr.flight : null;
    if (ph !== 'dead') vwEnd = null;
    state.players.forEach(function (p) {
      let act = 'idle', look = null;
      const sp = Math.hypot(p.vx || 0, p.vy || 0), off = p.side === 'off', lineman = p.pos === 'OL' || p.pos === 'DL';
      if (ph === 'pre') { act = lineman ? 'stance' : 'ready'; look = off ? (p === QB ? { x: r2(p.x + 15), y: r2(p.y) } : null) : vwId(QB); }
      else if (ph === 'dead') {
        const w = vwEnd && vwEnd.who, k = vwEnd && vwEnd.kind;
        if (w === p) act = k === 'INTERCEPTED' ? 'catch' : 'tackle';
        else if ((k === 'SACKED' && p === QB) || ((k === 'RUSH' || k === 'COMPLETE') && p === carrier && w)) act = 'down';
        else act = 'idle';
        look = w && p !== w ? vwId(w) : null;
      } else if (p === carrier) {
        act = juke && t - juke.t0 < RC.JUKE_T ? 'juke' : (!isRun && p !== QB && p.catchT !== undefined && t - p.catchT < 0.4 ? 'catch' : 'carry');
        look = { x: r2(p.x + 10), y: r2(p.y) };
      } else if (p === QB) {
        if (b.state === 'held') {
          if (pumpOn) { act = 'pump'; look = vwId(recs[qbm.look]); }
          else { act = isRun ? (sp > 0.5 ? 'run' : 'ready') : (!qbm.moved && t < dropT() ? 'drop' : sp > 1 ? 'run' : 'ready');
            if (qbm.look !== null && recs[qbm.look]) look = vwId(recs[qbm.look]);
            else if (qbm.rollT > 0) look = { x: r2(QB.x + 10), y: r2(QB.y + Math.sign(QB.vy || 1) * 12) };
            else look = { x: r2(QB.x + 15), y: r2(QB.y) }; }
        } else { act = tThrow !== null && t - tThrow < 0.3 ? 'throw' : (sp > 1 ? 'run' : 'ready'); look = air ? bp : (landSpot ? { x: r2(landSpot.x), y: r2(landSpot.y) } : null); }
      } else if (off) {
        if (p.pos === 'OL') {
          if (isRun) { act = p.mode === 'engaged' ? 'block' : p.mode === 'seek' ? 'run' : p.wasBlk ? 'beaten' : 'run'; look = vwId(p.combo && t < p.combo.until ? p.combo.d : p.tgt); }
          else { const m = p.pr || p.man || p.prHelp; act = m && (m.mode === 'qbchase' || m.mode === 'pursue') ? 'beaten' : 'block'; look = vwId(m); }
        } else if (p.mode === 'pblock') { const m = p.pr || p.prHelp; act = m && m.mode !== 'rush' ? 'beaten' : 'block'; look = vwId(m); }
        else if (p.mode === 'engaged') { act = 'block'; look = vwId(p.tgt); }
        else if (p.mode === 'seek') { act = 'run'; look = vwId(p.tgt); }
        else if (p.mode === 'idle' && p.wasBlk) { act = 'beaten'; look = vwId(carrier); }
        else if (p.mode === 'hand') { act = 'run'; look = vwId(QB); }
        else if (p.chip) { act = p.chip.hit ? 'block' : 'run'; look = vwId(p.chip.d); }
        else if (p.mode === 'route' || p.mode === 'ball') {
          const mine = thr && thr.rec === p && (air || ph !== 'live');
          act = p.rtype === 'BLOCK' ? 'block' : mine && thrT - t <= 0.4 ? 'catch' : 'run';
          look = mine ? bp : (p.rtype === 'BLOCK' ? null : { x: r2(p.x + 10), y: r2(p.y) });
        } else { act = 'idle'; look = null; }
      } else {      /* defense */
        if (p.stun && t < p.stun) { act = 'tackle'; look = vwId(carrier || QB); }
        else if (p.mode === 'blocked' || (p.mode === 'rush' && p.eng)) { act = 'block'; look = vwId(p.bk || p.bl); }
        else if (p.mode === 'rush' || p.mode === 'qbchase') { act = 'rush'; look = vwId(QB); }
        else if (p.mode === 'pursue') { act = 'run'; look = vwId(carrier); }
        else if (p.mode === 'wait') { act = 'ready'; look = vwId(carrier || QB); }
        else if (p.mode === 'ball') { act = thrT !== null && thrT - t <= 0.4 && thr && dist(p, thr.to) < 2 ? 'catch' : 'cover'; look = bp; }
        else if (p.mode === 'cover') {
          act = 'cover';
          if (air) look = p.cov && p.cov.type === 'man' && !(p.tb && t >= p.tb) ? vwId(recs[p.cov.r]) : bp;
          else if (p.plast && state.plaster) look = p.plast.spy || p.plast.deep ? vwId(QB) : vwId(recs[p.plast.r]);
          else look = p.cov && p.cov.type === 'man' ? vwId(recs[p.cov.r]) : vwId(QB);
        } else { act = 'idle'; look = null; }
      }
      if (p === QB && qbHitV && t < qbHitV.until) { act = 'hit'; look = qbHitV.by; }      /* v0.62: hit as he threw */
      if (batV && p.id === batV.id && t < batV.until) act = 'bat';      /* v0.62: hands up, batting the ball */
      if (p.ht !== undefined) { const ps = PC_BODY_SIZE[p.pos] || PC_BODY_SIZE.WR, sz = BD.SIZE[p.pos] || BD.SIZE.WR; p.size = { h: p.ht, w: r2(ps.w * Math.sqrt(p.wt / sz[2])) }; }      /* v0.64: his own height and width (yd) for the 3D page */
      p.act = act; p.look = look; p.face = typeof p.facing === 'number' ? p.facing : (off ? 0 : Math.PI);
      if (p === QB) { p.hitBy = qbHitV && t < qbHitV.until ? qbHitV.by : null; p.drop = state.qb.drop ? { start: -C.QB_X, back: state.qb.drop.back, steps: state.qb.drop.steps, t: state.qb.drop.t, kind: state.qb.drop.kind } : { start: -C.QB_X, back: r2(C.QB_DROP_T * C.QB_DROP), steps: 3 }; }      /* v0.62: every pass is a 3-step drop from 5 yd back today (QB types will vary it) */
      p.pump = p === QB && pumpOn ? { target: vwId(recs[qbm.look]), k: r2(clamp(1 - (qbm.pumpT - t) / C.QBM.PUMP_T, 0, 1)) } : null;
    });
  }
  /* v0.62 FILM (output only): what it takes to rebuild this play exactly: the seed, the config and teams it was built with, the setup, and every
     step's actions. Recording reads nothing back and draws no random numbers. */
  let qbHitV = null, batV = null;      /* v0.62 view only: the QB hit as he threw (by whom, until when), the rusher who batted the ball */
  const film = { v: 1, seed: o.rng && o.rng.seed !== undefined ? o.rng.seed : null, config: o.config, teams: o.teams, setup: null, n: 0, acts: [] };
  function step(dt, actions) { film.n++; if (actions && actions.length) film.acts.push([film.n, JSON.parse(JSON.stringify(actions))]); step0(dt, actions); viewState(); }      /* v0.45: the view fields are written after every step (output only) */
  /* v1.03 PLAY DEFENSE. One defender (state.ctl) is the human's: DCTL {id} picks him, DSWITCH takes the defender nearest the ball, DMOVE {x, y} is the stick
     (field yards, length 0..1 = walk to full speed). Every rule still runs for him (his call's job, blocks, tackles, catches): only his feet are the human's,
     and only while he is free (not in a block, not wrapping up a runner). With no DCTL action nothing here runs: every old play and film is unchanged. */
  function ctlDef() { if (!state.ctl) return null; for (let i = 0; i < state.players.length; i++) { const p = state.players[i]; if (p.id === state.ctl && p.side === 'def') return p; } return null; }
  function ctlAct(a) {
    if (a.t === 'DCTL') { state.ctl = a.id || null; ctlMv = { x: 0, y: 0 }; return; }
    if (a.t === 'DSPOT' && state.phase === 'pre') { const d = state.players.find(function (p) { return p.id === a.id && p.side === 'def'; }); if (d) { d.x = d.x0 = clamp(a.x, LOS + 0.8, LOS + 25); d.y = d.y0 = clamp(a.y, 1, FW - 1); } return; }      /* v1.05: PLAY DEFENSE: the human moves his man before the snap (on his side of the ball) */
    if (a.t === 'DMOVE') { const m = Math.hypot(a.x || 0, a.y || 0); ctlMv = m > 1 ? { x: a.x / m, y: a.y / m } : { x: a.x || 0, y: a.y || 0 }; return; }
    if (a.t === 'DSWITCH' && state.ctl) {
      const b = carrier || (state.ball.state === 'air' && thr ? thr.to : QB);
      let best = null, bd = 1e9; state.players.forEach(function (p) { if (p.side !== 'def') return; const q = Math.hypot(p.x - b.x, p.y - b.y); if (q < bd) { bd = q; best = p; } });
      if (best && best.id !== state.ctl) { state.ctl = best.id; emit('DSWITCH', { def: best.id }); }
    }
  }
  function ctlSave() { const d = ctlDef(); return d ? { d: d, x: d.x, y: d.y, vx: d.vx, vy: d.vy, f: d.facing } : null; }
  function ctlMove(sv, dt) {
    if (!sv || state.phase !== 'live') return; const d = sv.d;
    if (d.eng || d.mode === 'blocked' || d.hold || (d.stun && d.stun > state.t) || d.mode === 'down') return;      /* in a block, wrapping up, or on the ground: the rules have him */
    d.x = sv.x; d.y = sv.y; d.vx = sv.vx; d.vy = sv.vy; d.facing = sv.f;
    const m = Math.hypot(ctlMv.x, ctlMv.y), spd = (d.spdFull || (d.rt && d.rt.spd) || 6) * Math.min(1, m);
    if (m < 0.15) { const k = Math.min(1, 6 * dt); d.vx -= d.vx * k; d.vy -= d.vy * k; d.x += d.vx * dt; d.y += d.vy * dt; return; }
    if (BD) bodyMove(d, d.x + ctlMv.x / m * 5, d.y + ctlMv.y / m * 5, spd, dt, true);
    else { d.vx = ctlMv.x * spd; d.vy = ctlMv.y * spd; d.x += d.vx * dt; d.y += d.vy * dt; }
    d.x = clamp(d.x, -5, 125); d.y = clamp(d.y, 0, FW); if (Math.hypot(d.vx, d.vy) > 0.3) d.facing = Math.atan2(d.vy, d.vx);
    if (!isRun && state.ball.state === 'held' && d.x <= LOS - 0.5 && d.mode !== 'qbchase' && d.mode !== 'rush') { const i = defs.indexOf(d); if (i >= 0) { defs.splice(i, 1); rushers.push(d); d.mode = 'qbchase'; d.cd = state.t; d.stun = 0; d.blitz = true; emit('DBLITZ', { def: d.id }); } }      /* he crossed the line while the QB has the ball: he is rushing now (a sack is a tackle on the QB) */
  }
  /* v1.53 (SIM, BODY.RET; bulletin #332) THE INTERCEPTION RETURN. The picker runs for the other end zone (down the field: x falling); his teammates
     block (each takes the nearest pursuer not taken, after BLK_REACT s); the offense sees it late (REACT s, a lineman or the QB REACT_OL s) and then
     chases at its own speed and tackles with the engine's contact rules (contactTry, wrap, holdStep), each man with a tackle rating by position (TKL).
     It ends on a tackle, out of bounds, a touchdown (the goal line at x = FIELD_LEN - GOAL_X) or after MAX_T s. No random draw before the pick. */
  function retStart(d, RT, own) {
    const offP = state.players.filter(function (p) { return p.side === 'off'; });
    offP.forEach(function (p) { p.retT = state.t + (p.pos === 'OL' || p === QB ? RT.REACT_OL : RT.REACT) + rng() * RT.REACT_RND; p.ab = Object.assign({}, p.ab || {}, { tackle: RT.TKL[p.pos] !== undefined ? RT.TKL[p.pos] : RT.TKL.X }); p.stun = 0; p.cd = 0; p.hold = null; p.retBlk = null; });
    defs.concat(rushers).forEach(function (q) { q.hold = null; q.retBy = null; });
    ret = { d: d, t0: state.t, own: own, RT: RT, offP: offP, blk: defs.concat(rushers).filter(function (q) { return q !== d; }) };
    retInfo = { px: r2(d.x), py: r2(d.y), ex: r2(d.x), ey: r2(d.y), by: d.id, tkl: null, td: false, tb: false, two: false, oob: false };
    d.mode = 'run'; d.catchT = state.t; d.catchX = d.x; d.hold = null; d.stun = 0; d.vx = 0; d.vy = 0; d.bv = 0; ret.go = state.t + (RT.TURN || 0) + rng() * (RT.TURN_RND || 0);      /* he caught it facing the throw: he gathers and turns before he runs */
    state.ball.state = 'carried'; state.ball.carrier = d.id; state.ret = { carrier: d.id, t0: r2(state.t) };
    emit('RETURN', { carrier: d.id, x: r2(d.x), y: r2(d.y), dir: -1 });      /* for the view: the ball changes sides (the carrier is a defender running down the field) */
  }
  function retStep(dt) {
    const R = ret.d, RT = ret.RT, t = state.t;
    state.ball.x = R.x; state.ball.y = R.y; state.ball.height = 0.9;
    /* the returner: down the field, away from the nearest man in front of him */
    if (t < ret.go) { stand(R); } else if (!(CN && R.hold && R.hold.ds.length)) {
      let near = null, nd = 1e9; ret.offP.forEach(function (p) { const dx = R.x - p.x; if (dx > -1 && dx < 7 && Math.abs(p.y - R.y) < 4 && dx < nd && !(p.retBlk && t < p.retBlk.until)) { nd = dx; near = p; } });
      let vyT = near ? -Math.sign(near.y - R.y || 1) * 0.55 * R.spdFull : 0;
      if (R.y < 5) vyT = Math.max(vyT, 0.5 * R.spdFull); else if (R.y > FW - 5) vyT = Math.min(vyT, -0.5 * R.spdFull);
      let sp = R.spdFull; if (BD) { sp = bodyGain(R, R.bv || 0, R.spdFull, dt); R.bv = sp; }
      R.vy += (clamp(vyT, -sp, sp) - (R.vy || 0)) * Math.min(1, 6 * dt); R.vy = clamp(R.vy, -sp, sp);
      R.vx = -Math.sqrt(Math.max(0, sp * sp - R.vy * R.vy)); R.x += R.vx * dt; R.y += R.vy * dt; R.facing = Math.atan2(R.vy, R.vx);
    }
    if (R.y <= 0.5 || R.y >= FW - 0.5) { R.y = clamp(R.y, 0, FW); retInfo.oob = true; emit('OUT_OF_BOUNDS', {}); return whistle('INTERCEPTED', R, 0); }
    if (R.x <= ret.own) { retInfo.td = true; emit('TOUCHDOWN', { carrier: R.id, pick6: true }); return whistle('INTERCEPTED', R, 0); }
    if (t - ret.t0 >= RT.MAX_T) return whistle('INTERCEPTED', R, 0);
    /* his blockers */
    if (t >= ret.t0 + RT.BLK_REACT) ret.blk.forEach(function (b) {
      if (b.retOn && b.retOn.retBlk && b.retOn.retBlk.by === b && t < b.retOn.retBlk.until) { const p = b.retOn; b.x = p.x - (p.x - R.x) / Math.max(0.5, dist(p, R)) * 0.9; b.y = p.y - (p.y - R.y) / Math.max(0.5, dist(p, R)) * 0.9; b.vx = p.vx; b.vy = p.vy; return; }
      if (b.retOn && (!b.retOn.retBlk || t >= b.retOn.retBlk.until)) { b.retDone = true; b.retOn = null; }
      if (b.retDone) { if (BD) bodyMove(b, R.x + 3, R.y, (b.spdFull || 6) * 0.7, dt, true); else moveToward(b, R.x + 3, R.y, 5, dt); return; }
      let best = null, bd = 1e9; ret.offP.forEach(function (p) { if (p.retBlk || ret.blk.some(function (o) { return o !== b && o.retOn === p; })) return; const q = dist(p, R); if (q < RT.BLK_R && q < bd && dist(b, p) < RT.BLK_REACH) { bd = q; best = p; } });
      if (!best) { if (BD) bodyMove(b, R.x + 2, R.y, (b.spdFull || 6) * 0.8, dt, true); else moveToward(b, R.x + 2, R.y, 5, dt); return; }
      b.retOn = best; const ux = (R.x - best.x), uy = (R.y - best.y), un = Math.hypot(ux, uy) || 1;
      if (BD) bodyMove(b, best.x + ux / un * 0.8, best.y + uy / un * 0.8, b.spdFull || 6, dt, true); else moveToward(b, best.x, best.y, 6, dt);
      if (dist(b, best) <= RT.BLK_ENGAGE) { best.retBlk = { by: b, until: t + RT.BLK_T[0] + rng() * (RT.BLK_T[1] - RT.BLK_T[0]) }; emit('BLOCK', { blocker: b.id, defender: best.id }); }
    });
    /* the offense: late, then the chase; a man being blocked is held up */
    ret.offP.forEach(function (p) {
      if (t < p.retT) { if (BD) bodyMove(p, p.x + (p.vx || 0) * 0.1, p.y + (p.vy || 0) * 0.1, Math.hypot(p.vx || 0, p.vy || 0) * 0.85, dt, true); return; }
      if (p.retBlk && t < p.retBlk.until) { stand(p); p.x -= (p.retBlk.by.vx || 0) * 0 ; return; }
      if (t < (p.stun || 0)) { stand(p); return; }
      p.mode = 'pursue'; const sp = (p.spdFull || p.spd || 6) * (p.pos === 'OL' ? RT.OL_SPD : 1), q = interceptPt(p, R, sp);
      if (BD) bodyMove(p, q.x, q.y, sp, dt, true); else moveToward(p, q.x, q.y, sp, dt);
    });
    /* tackles: the contact rules */
    if (CN && holdStep(R, dt, 'INTERCEPTED')) return;
    for (let i = 0; i < ret.offP.length; i++) {
      const p = ret.offP[i]; if (p.mode !== 'pursue' || t < (p.stun || 0) || (p.cd || 0) > t || (p.retBlk && t < p.retBlk.until)) continue;
      const behind = p.x > R.x, reach = behind ? C.TK_REACH_BEHIND : C.TK_REACH_HEAD; if (dist(p, R) > reach) continue;
      state.contact = { by: p.id, runner: R.id, t: t };
      if (CN) { if (contactTry(p, R, false)) { if (wrap(p, R, false)) return; continue; } p.stun = t + C.TK_STUN[0] + rng() * (C.TK_STUN[1] - C.TK_STUN[0]); p.cd = t + C.TK_COOL; emit('MISSED_TACKLE', { defender: p.id }); continue; }
      if (rng() < C.TK_BASE) { retInfo.tkl = p.id; return whistle('INTERCEPTED', p, 0); }
    }
  }
  function step0(dt, actions) {
    if (state.phase === 'dead') return;
    if (actions) for (let i = 0; i < actions.length; i++) act(actions[i]);
    if (state.phase !== 'live') return;
    state.t += dt; stepNo++;
    const AC = BD && BD.ACCEL && BD.ACCEL.ON ? BD.ACCEL : null;
    if (AC) state.players.forEach(function (p) { p._ax = p.x; p._ay = p.y; });
    if (state.ctl) { const sv = ctlSave(); step1(dt); ctlMove(sv, dt); } else step1(dt);
    if (AC) accelCap(AC, dt);
  }
  /* v1.59 (SIM, BODY.ACCEL; bulletin #328, NFL tracking via PC 3D): no man changes speed faster than his position's limit (yd/s2, about the NFL's
     99th percentile): after the step his move is scaled so his speed is within [last - DEC x dt, last + ACC x dt], in the direction he moved
     (a sudden stop keeps his last direction for the steps it takes to slow down). Blocks then ease in instead of a one-step lurch. No random draw. */
  function accelCap(AC, dt) {
    state.players.forEach(function (p) {
      if (p._ax === undefined || p.mode === 'dead') return;
      if (p.mode === 'hand' || (AC.FREE_T && p.catchT !== undefined && p.catchT !== null && carrier === p && state.t - p.catchT < AC.FREE_T)) { p._av = Math.hypot(p.x - p._ax, p.y - p._ay) / dt; p._avx = (p.x - p._ax) / dt; p._avy = (p.y - p._ay) / dt; return; }      /* the scripted mesh and the first FREE_T s with the ball are left alone (the handoff is a scripted path) */
      const dx = p.x - p._ax, dy = p.y - p._ay, d = Math.hypot(dx, dy), v = d / dt, v0 = p._av !== undefined ? p._av : v;
      const A = AC.A[p.pos] || AC.A.X, lo = Math.max(0, v0 - A * AC.DEC_K * dt), hi = v0 + A * dt;
      let v1 = v;
      if (v > hi) v1 = hi; else if (v < lo) v1 = lo;
      if (v1 !== v) {
        if (d > 1e-6) { p.x = p._ax + dx * v1 / v; p.y = p._ay + dy * v1 / v; }
        else if (p._adx !== undefined) { p.x = p._ax + p._adx * v1 * dt; p.y = p._ay + p._ady * v1 * dt; }
        else v1 = 0;
        p.x = clamp(p.x, -5, C.FIELD_LEN + 5); p.y = clamp(p.y, 0, FW);
        const m = Math.hypot(p.vx || 0, p.vy || 0); if (m > 1e-6) { p.vx *= v1 / m; p.vy *= v1 / m; }
        if (p.bv !== undefined) p.bv = Math.min(p.bv, v1 + 0.01);
      }
      if (AC.VEC_K && p._avx !== undefined) {      /* and no instant turn: the whole velocity changes by at most VEC_K x his limit (a cut takes a few steps, as a real one does) */
        const vx = (p.x - p._ax) / dt, vy = (p.y - p._ay) / dt, ex = vx - p._avx, ey = vy - p._avy, e = Math.hypot(ex, ey), mx = A * AC.VEC_K * dt;
        if (e > mx) { const k = mx / e, nx = p._avx + ex * k, ny = p._avy + ey * k; p.x = clamp(p._ax + nx * dt, -5, C.FIELD_LEN + 5); p.y = clamp(p._ay + ny * dt, 0, FW); const m = Math.hypot(p.vx || 0, p.vy || 0), nv = Math.hypot(nx, ny); if (m > 1e-6) { p.vx *= nv / m; p.vy *= nv / m; } if (p.bv !== undefined) p.bv = Math.min(p.bv, nv + 0.01); v1 = nv; }
      }
      const md = Math.hypot(p.x - p._ax, p.y - p._ay); if (md > 1e-6) { p._adx = (p.x - p._ax) / md; p._ady = (p.y - p._ay) / md; }
      p._avx = (p.x - p._ax) / dt; p._avy = (p.y - p._ay) / dt; p._av = v1;
    });
  }
  function step1(dt) {
    if (ret) { retStep(dt); return; }      /* v1.53: an interception being returned */
    if (isRun) { stepRun(dt); return; }
    if (state.ball.state === 'held') { qbStep(dt); if (state.phase !== 'live') return; }
    if (qbm.pend && state.t >= qbm.pumpT && state.ball.state === 'held') { const a = qbm.pend; qbm.pend = null; act(a); }      /* v0.33: the throw held back by a pump */
    eyesStep(dt);
    updReceivers(dt); updRushers(dt); if (qbm.loose || PR) qbChase(dt); if (state.phase !== 'live') return; updDefenders(dt); updBall(dt);
    if (xCap < 1e8) state.players.forEach(function (p) { if (p.x > xCap) p.x = xCap; });
    if (state.phase !== 'live') return;
    if (carrier) updCarrier(dt);
    if (state.phase !== 'live') return;
    if (!PR && !thr && !qbm.loose && state.ball.state === 'held' && state.t >= tSack) doSack();      /* v0.38: with real protection there is no sack clock */      /* v0.33: out of the pocket there is no clock: the chase decides */
    else if (state.t >= C.MAX_PLAY_T) whistle(carrier ? (carrier === QB ? 'RUSH' : 'COMPLETE') : (state.ball.state === 'held' ? 'SACKED' : 'INCOMPLETE'), null, carrier ? carrier.x - LOS : (state.ball.state === 'held' ? QB.x - LOS : 0));
  }

  return {
    state: state, setup: function (so) { film.setup = JSON.parse(JSON.stringify(so || {})); const r = setup(so); viewState(); return r; }, step: step, film: function () { return film; },
    drainEvents: function () { const e = events; events = []; return e; },
    result: function () { return res; },
    strengths: function () { return teamStats; },
    /* read-only helpers for the lab / input layer (no rng, no state change) */
    info: {
      runRead: function () {      /* v0.85: the back's read (for the lab's AI and the bots; read-only, no rng): which lane to run. Lanes: the hole, a gap either side of it, and the cutback (back across the formation). Each is scored by how much room it will have when he gets there (every defender in front of him moved on by his speed for .5 s; a man still blocked counts as half as close), minus the cost of getting across. Before the line he picks a lane; past it he runs to daylight (the widest room ahead). Returns the steer {x, y} */
        const r = carrier; if (!r || !state.run || !runPl) return null;
        const RRd = (BD && BD.RUNREAD) || {}, hy = MID + runPl.hole[1], sg = Math.sign(runPl.hole[1]) || -1, past = r.x >= LOS + runPl.hole[0] + 1;
        const lanes = past ? [r.y - 6, r.y - 3, r.y, r.y + 3, r.y + 6] : [hy, hy + 3, hy - 3, hy - sg * 6, MID - runPl.hole[1] * 0.4];
        const ax = past ? r.x + 5 : Math.max(r.x + 2, LOS + runPl.hole[0] + 1);
        let best = null, bs = -1e9;
        lanes.forEach(function (y) { if (y < 2 || y > FW - 2) return; let m = 99;
          defs.concat(rushers).forEach(function (d) { if (d.x < r.x - 1.5) return; const px = d.x + (d.vx || 0) * 0.5, py = d.y + (d.vy || 0) * 0.5, q = Math.hypot(px - ax, py - y) * (d.mode === 'blocked' ? 2 : 1); m = Math.min(m, q); });
          const sc = m - (RRd.LANE_COST || 0.25) * Math.abs(y - r.y) - (past ? 0 : (RRd.LANE_HOLE || 0.15) * Math.abs(y - hy)); if (sc > bs) { bs = sc; best = y; } });
        if (best === null) return { x: 1, y: 0 };
        return { x: 1, y: clamp((best - r.y) / 2.5, -1, 1) * 0.9 };
      },
      lead: function (target, kind, pw) { const r = recs[target]; return r ? leadSpot(r, kind === 'bullet', pw) : null; },
      clamp: function (x, y, kind, margin, pw) { return clampSpot(x, y, kind === 'bullet', !!margin, pw); },
      ring: function (kind) { return ringR(QB.rt.acc, kind === 'bullet'); },
      flight: function (x, y, kind, pw) { const b = kind === 'bullet', d = dist(QB, { x: x, y: y }); return Math.max(C.MIN_FLIGHT, d / airSpeed(QB.rt.arm, b, floatF(x, b), pw, d)); },
      qb: function () { return { x: QB.x, y: QB.y }; },
    },
  };
}
