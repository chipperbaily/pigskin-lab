/* brain-adapter.js - v0.18 (BRAIN ADAPTER, stage 1); v0.20 adds the brain 1.1 inputs (see THE v0.20 INPUTS below); v0.21 adds the brain 1.2 inputs (field.oob, brake ON); v0.22 adds the brain 1.3 inputs (obs.runs, call.runPlay, run play default outside). The PC lab's side of "one brain, three adapters" (claude/pixel-pigskin-bots-plan.md section 2).
   The brain (src/brain.js = D:\PigskinBots\brain.js, copied byte for byte, never edited here) is plain JavaScript: an observation goes in, an action comes out. It has no game code.
   This file is the DRIVER: it builds the brain's observation from the lab's sim and game state, and turns the brain's action into the SAME actions a human's controller makes
   (game.act CALL / PICK, sim actions SNAP, THROW_AT, STEER, JUKE). It runs in node (tests, test/brain_run.js) and in the page (stage 2). No DOM, no input, no Math.random, no Date.now.
   It only READS sim.state / game.state (it copies what it reads; nothing is changed) and never calls drainEvents. The sim files are untouched.

   THE CONTRACT: claude/pixel-pigskin-brain-interface.md. Section 6 (adapter obligations) is followed like this:
     1. the same playbook ARRAY OBJECT is passed to brain.offense every call (built once, concept order = PLAYS order);
     2. the pre-snap defender snapshot is taken after the call is applied and the play rebuilt, before SNAP, and kept for the whole play;
     3. tick() is called at every sim step of the dropback and the run (1/60 s), and a returned throw is applied in the same step;
     4. receiver ids are the index in sim.state.targets (stable for the play); path = only the route points NOT YET reached;
     5. one brain per game (per createBrainPlayer), never per play.

   COORDINATES AND UNITS (tested in test/brain_adapter.js):
     brain x = lab x - 10   (the lab's field is 120 long with two 10 yd end zones; the brain's x is yards from the offense's own goal line, 0..100, the goal line at 100 = the lab's GOAL_X 110)
     brain y = lab y - PHONE_Y0 (6.65)   (the lab's field is 53.3 wide; the brain's is 40. The lab's plays, receivers and defenders are ALREADY built in the phone's 0..40 units plus this same shift,
                                          so this is a pure translation: every distance the brain measures is a true lab distance, nothing is scaled.)
     What it costs: the brain's sidelines (y 0 and 40) sit 6.65 yd INSIDE the lab's real sidelines, so (a) its own idea of "out of bounds" (OBPEN at y <= .8 or >= 39.2) and its sideline steering are 6.65 yd early,
     (b) a route that runs into the lab's extra strip (y < 0 or > 40 in brain units) is predicted by the brain as ending at y .5 / 39.5 (it clamps), and (c) a throw-away to y .3 / 39.7 would land IN BOUNDS in the lab.
     (c) is fixed here: when the brain says it is throwing the ball away (brain.cur().away), the spot is moved to the lab's real sideline (y 0.4 or 52.9: out of bounds, the same effect as in the phone). (a) and (b) are left as they are and reported.
   THE v0.20 INPUTS (brain 1.1, claude/pixel-pigskin-brain-interface.md sections 3 and 4; every one is optional for the brain, and the options below switch each off again):
     field   {w: 120, h: 53.3, y0: -6.65} on EVERY obs (presnap, patchoice, every tick): the lab's sidelines as they appear in brain y (brain y = lab y - 6.65, so lab y 0 is brain -6.65 and lab y 53.3 is brain 46.65).
             Built from CFG.FIELD_LEN, CFG.FIELD_W and BA_DY, never typed in. With it the brain's own throw-away comes back at lab y 0.3 or 53.0 and the AWAY_Y override below is NOT applied (it stays only for field:false).
     run     {hole:{x, y}} on every tick of the run phase of a DESIGNED run play (never after a catch): x = S.los - 10 + RUNPLAYS[id].hole[0], y = FIELD_W/2 + RUNPLAYS[id].hole[1] - 6.65
             (hole[0] = yards past the line, hole[1] = yards from the field's centre line, both in lab yards; the lab's own scripted run bot reads them the same way). The play's design, never truth about the defense.
     brake   steer x = 1 instead of 0 while the brain steers a run (option brake; default OFF in v0.20, ON from v0.21).
   THE v0.21 INPUTS (brain 1.2, claude/pixel-pigskin-bots-brain-lab-report-2.md section 7):
     field.oob  CFG.OOB_MARGIN (1.0 yd) inside the very same frozen field object on every obs (option oob:false leaves it out). The brain keeps its aimed throws, predicted routes and out-of-bounds guard
                outside that strip; the throw-away still goes to y0+.3 / y0+h-.3 (it must land out).
     brake   default ON (option brake:false and the page setting AI RUN BRAKE turn it off): steer {x:1, y}. The sim brakes only for x < 0; a unit steer vector with y large costs speed, x = 1 damps the sideways part.
     preset mid  (a brain preset, nothing to do in the adapter).
   THE v0.22 INPUTS (brain 1.3, claude/pixel-pigskin-bots-run-choice-report.md, the list at its end):
     obs.runs   [{id, hole:{x, y}}] for every id in CFG.RUNPLAYS on every PRESNAP observation (x = los + hole[0], y = FIELD_W/2 + hole[1] - 6.65, from the config; one frozen array per los). Option runsObs (default true; false = the v0.21 calls).
     call.runPlay  the brain's answer for type 'run' (its param RUNPLAY; lab, mid and real ask for 'outside'): it is run instead of the option runPlay, and ITS hole goes in obs.run on every tick of the run.
     runPlay option default is now 'outside' (was 'inside'); it decides for brains that do not ask (tester, casual ...) and when runsObs is false.
     counters brain.newGame() when the player is made (one brain per game), P.gameStats() = brain.gameStats().
   THE CLOCK: the brain's seconds are the sim's game seconds (state.t). The lab's pace factor (GAME_SPEED .61) belongs to the caller's real-time clock, never to the sim, so the brain never sees it. */

const BA = {
  DX: 10,                    /* lab x -> brain x */
  RUN_PLAY: 'outside',       /* the brain's "run" is one thing; the lab has four run plays. v0.22: OUTSIDE is the default (the best fixed play in 200-game tables, BOTS chat A's run-choice report; v0.18 to v0.21 used the inside run). The brain may ask for another one (obs.runs / call.runPlay, option runsObs) */
  AWAY_Y: [0.4, 52.9],       /* the lab sidelines (out of bounds is within OOB_MARGIN 1.0 of the edge) */
};
const BA_DY = PHONE_Y0;      /* lab y -> brain y: y - 6.65 (config.js) */

/* ---------- the playbook: [{name, routes:[{t, d, y, end:{x,y}}]}], blockers left out. Built ONCE (the brain caches its features of this very array). ---------- */
let BA_PLAYBOOK = null;
function brainPlaybook() {
  if (BA_PLAYBOOK) return BA_PLAYBOOK;
  BA_PLAYBOOK = PLAYS.map(function (pl) {
    const geom = playGeom(pl);      /* x from the line, y in the phone's 0..40 (the lab's shift removed) */
    const routes = [];
    pl.p.forEach(function (s, i) {
      if (s.t === 'BLOCK') return;
      const pts = geom[i].pts, last = pts[pts.length - 1];
      routes.push({ t: s.t.toLowerCase(), d: s.d, y: s.y, end: { x: last.x, y: last.y } });
    });
    return { name: pl.name, routes: routes };
  });
  return BA_PLAYBOOK;
}

/* ---------- plain readers (they copy; nothing is changed) ---------- */
function baXf(p) { return { x: p.x - BA.DX, y: p.y - BA_DY, vx: p.vx || 0, vy: p.vy || 0 }; }
function baDef(p) { const o = baXf(p); o.k = p.role.slice(0, 2); return o; }
function baDefenders(S) { const out = []; for (let i = 0; i < S.players.length; i++) { const p = S.players[i]; if (p.side === 'def') out.push(baDef(p)); } return out; }
function baPlayer(S, id) { for (let i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i]; return null; }
function baQB(S) { for (let i = 0; i < S.players.length; i++) if (S.players[i].role === 'QB') return S.players[i]; return null; }
/* the speed of an ordinary ball at the line (the sim's airSpeed(arm, lob, 0)); the brain slows it for deep throws itself, the way the sim's float does */
function baBallSpeed(arm) { const C = activeCfg(); return (C.ARM_BASE + C.ARM_PER * arm) * C.LOB_MULT * C.THROW_K; }      /* v0.28: the REALISM config in use */
/* the points of a receiver's route that are still ahead of him, in brain units. The start point (cum 0) is never ahead. */
function baPath(r) {
  const out = []; if (!r.route || r.mode !== 'route') return out;
  for (let i = 1; i < r.route.length; i++) if (r.cum[i] > r.dist + 1e-9) out.push({ x: r.route[i].x - BA.DX, y: r.route[i].y - BA_DY });
  return out;
}
function baLastLeg(r) {
  if (!r.route || r.route.length < 2) return null;
  const n = r.route.length, b = r.route[n - 2], a = r.route[n - 1];
  return [{ x: b.x - BA.DX, y: b.y - BA_DY }, { x: a.x - BA.DX, y: a.y - BA_DY }];
}

/* ============================================================================================================================================
   createBrainPlayer({host, skill, seed, params, makeBrain, runPlay})
   host = { game, sim(), rebuild() }  game = the createGame object; sim() = the sim now on the field (or one that can be shown); rebuild() = build the play again from the game's standing call
   (the lab: newPlay(); the headless runner: cur = game.newSim()). The player never builds a sim itself.
   ============================================================================================================================================ */
function createBrainPlayer(o) {
  const host = o.host, game = host.game, GS = game.state;
  const mk = o.makeBrain || (typeof makeBrain !== 'undefined' ? makeBrain : null);
  if (!mk) throw new Error('createBrainPlayer: no makeBrain (src/brain.js is not loaded)');
  const RUFIX = (function () { const c = activeCfg(); return !!(c.BODY && c.BODY.RUSH && c.BODY.RUSH.ON && c.BODY.RUSH.HELD_FIX); })();      /* v1.49 */
  const QPICK = (function () { const c = activeCfg(); return !!(c.BODY && c.BODY.QBPICK && c.BODY.QBPICK.EV && PC_AIQB.EV && PC_AIQB.EV.ON); })();      /* v1.64: on the run, under pressure and at his clock he takes the open man worth the most (expected yards), not the most open one (missing = the most open) */
  const RTAFT = (function () { const c = activeCfg(); return c.BODY && c.BODY.QBRHY && c.BODY.QBRHY.RT_AFTER !== undefined ? c.BODY.QBRHY.RT_AFTER : null; })();      /* v1.61: the AI QB's rhythm (missing = READS.RT_LEAD as before) */
  const RUDS = (function () { const c = activeCfg(); return !!(c.BODY && c.BODY.RUSH && c.BODY.RUSH.ON && c.BODY.RUSH.DROP_SEE); })();      /* v1.61 (RUSH.DROP_SEE): pressure is seen during the drop too, from RUSH.SEE s (missing = the old early return) */
  const RUSEE = (function () { const c = activeCfg(); return c.BODY && c.BODY.RUSH && c.BODY.RUSH.ON && c.BODY.RUSH.SEE ? c.BODY.RUSH.SEE : 0; })();      /* v1.49: he sees pressure from SEE s (before: only once his drop and hitch were done) */
  const SIMQ = o.qbSense !== false && (function () { const c = activeCfg(); return !!(c.BODY && c.BODY.PRO); })();      /* v0.50: built in SIM (the lab makes a new brain player per game) */
  const brain = mk({ skill: o.skill || 'tester', seed: o.seed === undefined ? 1 : o.seed, params: SIMQ && o.simTune !== false ? Object.assign({}, PC_AIQB.PARAMS, o.params || {}) : o.params });      /* v0.50: in SIM a more patient passer (PC_AIQB.PARAMS) */
  const pb = brainPlaybook(), runPlay = RUNPLAYS_ALL[o.runPlay] ? o.runPlay : BA.RUN_PLAY;      /* v0.22: an unknown id falls back to the default; the old v0.21 behavior is {runPlay:'inside', runsObs:false} */
  /* v0.20 options. field and runHole default ON (the lab's way of calling brain 1.1); field:false / runHole:false give the v0.19 observations again (the comparison runs and the old tests use them). */
  const INSET = +o.fieldInset || 0;      /* an experiment, default 0 (the true sidelines): tell the brain the field is INSET yards narrower on each side (the lab calls a ball within OOB_MARGIN 1.0 of the sideline out; the brain's own margins are .3 to .8) */
  /* v0.21: field.oob (brain 1.2) = the lab's OOB_MARGIN from the config (the width of the strip along each sideline in which the SIM calls a ball out: sim.js resolveLanding, y <= OOB_MARGIN or y >= FIELD_W - OOB_MARGIN). Option oob:false leaves it out (the v0.20 field), oob:<number> sends that number (tests). */
  const OOB = o.oob === false ? null : (typeof o.oob === 'number' ? o.oob : CFG.OOB_MARGIN);
  const FIELD = o.field === false ? null : Object.freeze(o.field && typeof o.field === 'object' ? o.field : (function () { const f = { w: CFG.FIELD_LEN, h: CFG.FIELD_W - 2 * INSET, y0: -BA_DY + INSET }; if (OOB !== null) f.oob = OOB; return f; })());
  /* v0.22 (brain 1.3, interface section 9): option runsObs, default ON. On every presnap observation the adapter lists the lab's run plays with their holes (obs.runs, brain units, from the config); when the brain answers type 'run' with call.runPlay = one of those ids, that play is run (and its hole goes in obs.run on every tick of it); otherwise the option runPlay decides, as in v0.21. runsObs:false = the v0.21 observations and calls exactly. */
  const RUNSOBS = o.runsObs !== false;
  const RUNS_BY_LOS = {};      /* the list depends on the line of scrimmage only (its x); one frozen array per los, so the same los gives the very same object */
  function runsFor(los) { const k = String(los); if (RUNS_BY_LOS[k]) return RUNS_BY_LOS[k]; return (RUNS_BY_LOS[k] = Object.freeze(Object.keys(CFG.RUNPLAYS).map(function (id) { const hl = CFG.RUNPLAYS[id].hole; return Object.freeze({ id: id, hole: Object.freeze({ x: los + hl[0], y: CFG.FIELD_W / 2 + hl[1] - BA_DY }) }); }))); }
  const RUNHOLE = o.runHole !== false, BRAKE = o.brake !== false, HOLE_FLIP = !!o.holeFlip;      /* holeFlip is a test switch (the sign check): the hole's y is mirrored about the centre line */
  if (brain.newGame) brain.newGame();      /* the zero point of brain.gameStats() (a brain 1.0 has neither; the adapter still runs it) */
  const P = {
    brain: brain, playbook: pb, runId: null, held: null, snap: null, type: null, call: null, jukeT: -9, lastTruth: null, log: [], thrown: false,
    plays: 0, calls: { pass: 0, run: 0, punt: 0, fg: 0, go: 0, xp: 0, two: 0 }, errors: [],
  };

  /* ----- the pre-snap observation: mode 'presnap' (and 'patchoice' for the extra point box) ----- */
  function buildPre(sim, mode) {
    const g = GS, two = g.phase === 'two';
    const los = two ? PC_GAME.TWO_LOS : g.los, fd = two ? 100 : g.fd;
    const o2 = { mode: mode, down: two ? 1 : g.down, los: los, fd: fd, clock: g.clock, qLen: g.qLen, pat: two, score: { me: g.score[0], op: g.score[1] }, playbook: pb, defenders: [], receivers: [] };
    if (FIELD) o2.field = FIELD; if (RUNSOBS && mode === 'presnap') o2.runs = runsFor(los);      /* v0.22: the run plays and their holes, on the play-call observation only (not the extra-point box, not a tick) */
    if (sim && mode === 'presnap') {
      const S = sim.state; o2.defenders = baDefenders(S);
      S.targets.forEach(function (id, i) { const r = baPlayer(S, id), q = baXf(r); o2.receivers.push({ id: i, x: q.x, y: q.y, route: r.rtype.toLowerCase() }); });
    }
    return o2;
  }
  /* ----- the in-play observation ----- */
  function buildTick(sim, phase) {
    const S = sim.state, qb = baQB(S), q = baXf(qb);
    const ob = { phase: phase, type: S.run ? 'run' : 'pass', t: S.t, los: S.los - BA.DX, qb: { x: q.x, y: q.y, arm: qb.rt.arm }, bullet: false, ballSpeed: baBallSpeed(qb.rt.arm),
      defenders: baDefenders(S), preSnap: { defenders: P.snap }, receivers: [], runner: null };
    S.targets.forEach(function (id, i) {
      const r = baPlayer(S, id), p = baXf(r);
      ob.receivers.push({ id: i, x: p.x, y: p.y, spd: r.spd, route: r.rtype ? r.rtype.toLowerCase() : 'block', path: baPath(r), cont: !!r.cont, lastLeg: baLastLeg(r) });
    });
    if (FIELD) ob.field = FIELD;
    if (phase === 'run') {
      const c = baPlayer(S, S.ball.carrier), p = baXf(c);
      ob.runner = { x: p.x, y: p.y, vx: p.vx, vy: p.vy, spd: c.spd, jcd: Math.max(0, P.jukeT + CFG.RUN.JUKE_CD - S.t) };
      if (RUNHOLE && S.run) { const hl = RUNPLAYS_ALL[P.runId || runPlay].hole; ob.run = { hole: { x: S.los - BA.DX + hl[0], y: CFG.FIELD_W / 2 + (S.bd || 0) + ((HOLE_FLIP ? -1 : 1) * (S.flip ? -1 : 1) * hl[1]) - BA_DY } };      /* v1.45: the hole moves with the ball (hash) and turns over with a flipped run */
        if ((RUNPLAYS_ALL[P.runId || runPlay].read || S.runReadOn) && sim.info && sim.info.runRead) { const rr = sim.info.runRead(); if (rr) ob.run.hole.y = c.y + rr.y / 0.9 * 2.5 - BA_DY; } }      /* v0.88 (SIM): a read play (OUTSIDE ZONE): the hole is the lane the back's read picks (sim.info.runRead: bounce, the hole, cut up or cut back), not a fixed spot */      /* a designed run only: after a catch (S.run false) there is no hole */
    }
    return ob;
  }
  function truthOf(sim) {      /* what the brain must NOT see (contract section 5): kept for logs only */
    const S = sim.state; let man = 0, zone = 0, rush = 0;
    S.players.forEach(function (p) { if (p.side !== 'def') return; if (p.mode === 'rush') rush++; else if (p.cov && p.cov.type === 'man') man++; else if (p.cov) zone++; });
    return { scheme: S.live ? S.live.scheme : null, look: S.live ? S.live.look : null, defense: S.defense, rush: rush, man: man, zone: zone };
  }

  /* v1.29 (SIM, PC_AIQB.CALL) RUN OR PASS BY THE SITUATION (owner, Dec 20 2026: step 3 of the decision plan; "this is a more pass happy game ... allow for that style").
     The chance he calls a run: NFL-like by down and distance (RUN[down] by yards to go: about half on 1st-and-10, most on 3rd-and-1, almost none on
     3rd-and-long), more near the goal line, more when protecting a 4th-quarter lead, far less when behind late or in a 2-minute drill; then times the
     team's style (STYLE: BALANCED about 42% runs over a game like the NFL average, PASS about 30%, AIR about 20%). Which run: by the yards to go (MIX). */
  P.style = o.callStyle || null;      /* the team's style (lab setting AI OFFENSE STYLE), else PC_AIQB.CALL.STYLE */
  function callStyle() { const C0 = PC_AIQB.CALL; return (P.style && C0.LEAN[P.style] !== undefined) ? P.style : C0.STYLE; }
  function runChance(o) {
    const C0 = PC_AIQB.CALL, togo = Math.max(1, o.fd - o.los), dn = Math.min(4, Math.max(1, o.down)), tbl = C0.RUN[dn];
    let p = tbl[tbl.length - 1][1]; for (let i = 0; i < tbl.length; i++) if (togo <= tbl[i][0]) { p = tbl[i][1]; break; }
    if (dn === 1 && togo > 10) p = C0.FIRST_LONG;
    if (100 - o.los <= C0.GOAL_R) p += C0.GOAL_ADD;
    const qL = o.qLen || 900, half = o.clock > qL * 2 ? o.clock - qL * 2 : o.clock, lead = (o.score.me || 0) - (o.score.op || 0);
    if (o.clock <= qL && lead >= C0.LEAD_PTS) p *= C0.LEAD_K;      /* 4th quarter, ahead: run the clock */
    else if ((o.clock <= qL && lead <= -C0.TRAIL_PTS) || (half <= C0.TWO_MIN && lead <= 0)) p *= C0.HURRY_K;      /* behind late, or a 2-minute drill: throw */
    return Math.max(0, Math.min(0.9, p * C0.LEAN[callStyle()]));
  }
  /* v1.39 (SIM, PC_AIQB.AUD) THE AI QB'S AUDIBLE: with motion, the tell says man or zone (a zone tell can be a man defense that bumped, AUD.BUMP_P).
     From the coordinator's measured table (BODY.DC.EV.MAT: what each defense gives up to a short, middle or deep pass), what each kind is worth against the
     defenses that fit the tell, against what it is worth on average; if another kind gains AUD.MIN more than his call's kind, he checks to a play of that kind. */
  function shellOf(S) {      /* v1.40: how many deep safeties he sees before the snap (9+ yd off the ball, 0-2) */
    let n = 0; S.players.forEach(function (p) { if (p.side === 'def' && (p.pos === 'S' || p.pos === 'CB' || p.pos === 'DB') && p.x - S.los >= 9) n++; }); return Math.min(2, n);
  }
  function audibleFor(sim, o, id) {
    const S = sim.state, m = S.motion, A = PC_AIQB.AUD, B = activeCfg().BODY, EV = B && B.DC && B.DC.EV;
    const SH = A.SHELL_ON ? A.SHELL : null, sh = shellOf(S); if (A.DUMP) A.DUMP.push([S.live && S.live.scheme, sh, m ? m.tell : null]);      /* v1.40: the measuring hook (aiqb AQ="AUD.DUMP=[]") */
    if ((!m && !SH) || !EV || !EV.MAT) return null;
    const togo = Math.max(1, o.fd - o.los), GE = EV.GE || [1, 2, 3, 5, 7, 10, 15];
    const ge = function (row) { for (let i = 0; i < GE.length; i++) if (GE[i] >= togo) return row[i + 1]; return row[GE.length] * GE[GE.length - 1] / togo; };
    const val = function (row) { return row[0] + EV.FD * ge(row); }, kinds = ['short', 'mid', 'deep'], keys = Object.keys(EV.MAT).filter(function (k) { return k.indexOf('|') < 0; });
    /* v1.40: with A.SHELL, what each defense is worth is weighted by how often it is called (the prior) and how likely it is to show this many deep safeties
       (and, with motion, this tell); without it, as v1.39 (motion only, every defense alike) */
    const prior = function (k) { return SH ? (SH[k] ? SH[k][0] : 0) : 1; };
    const like = function (k) { const isMan = A.MAN.indexOf(k) >= 0; const tl = !m ? 1 : m.tell === 'MAN' ? (isMan ? 1 : 0) : (isMan ? A.BUMP_P : 1); return tl * (SH && SH[k] ? SH[k][1 + sh] : 1); };
    const all = {}, obs = {}; let ws = 0, wp = 0; kinds.forEach(function (q) { all[q] = 0; obs[q] = 0; });
    keys.forEach(function (k) { const p0 = prior(k); if (!p0) return; const w = p0 * like(k); ws += w; wp += p0; kinds.forEach(function (q) { const v = val(EV.MAT[k][q]); all[q] += p0 * v; obs[q] += w * v; }); });
    if (!ws || !wp) return null; kinds.forEach(function (q) { obs[q] /= ws; all[q] /= wp; });
    const kindOf = function (pid) { const d = playDepthOf(pid); return d <= 10 ? 'short' : d < 20 ? 'mid' : 'deep'; }, cur = kindOf(id);
    let best = cur, bg = 0; kinds.forEach(function (q) { const g = (obs[q] - all[q]) - (obs[cur] - all[cur]); if (g > bg) { bg = g; best = q; } });
    if (best === cur || bg < A.MIN) return null;
    const pool = PLAY_RANDOM_IDS.filter(function (pid) { return kindOf(pid) === best; }); return pool.length ? pool[Math.floor(qrng() * pool.length)] : null;
  }
  function runMix(o) {
    const C0 = PC_AIQB.CALL, togo = Math.max(1, o.fd - o.los), m = togo <= 2 ? C0.MIX.SHORT : (o.down >= 2 && togo >= 7) ? C0.MIX.LONG : C0.MIX.BASE;
    let u = qrng(), id = null; Object.keys(m).forEach(function (k) { if (id === null) { u -= m[k]; if (u <= 0) id = k; } }); return id || Object.keys(m)[0];
  }
  /* ----- before the snap: one decision per call, whichever box the game is in. Returns {did, actions}. ----- */
  P.presnap = function () {
    const ph = GS.phase;
    if (ph === 'xp') {      /* the extra point box: kick (PICK 0) or go for two (PICK 1) */
      const a = brain.offense(buildPre(null, 'patchoice')); game.act({ t: 'PICK', i: a.type === 'two' ? 1 : 0 }); P.calls[a.type === 'two' ? 'two' : 'xp']++;
      return { did: a.type === 'two' ? 'two' : 'xp', actions: [] };
    }
    if (ph === 'choice') {      /* 4th down box: PUNT 0, FIELD GOAL 1, GO FOR IT 2 (the brain's call for a go is held and used at the snap) */
      const sim0 = host.sim(), o4 = buildPre(sim0, 'presnap'); if (SIMQ && PC_AIQB.CALL && PC_AIQB.CALL.ON && brain.params) brain.params.RUNSHARE = runChance(o4); const a = brain.offense(o4);
      if (a.type === 'punt') { game.act({ t: 'PICK', i: 0 }); P.calls.punt++; return { did: 'punt', actions: [] }; }
      if (a.type === 'fg') { if (game.fgDist() <= PC_GAME.FG_MAX) { game.act({ t: 'PICK', i: 1 }); P.calls.fg++; return { did: 'fg', actions: [] }; } game.act({ t: 'PICK', i: 0 }); P.calls.punt++; return { did: 'punt', actions: [] }; }
      P.held = a; P.calls.go++; game.act({ t: 'PICK', i: 2 }); return { did: 'go', actions: [] };
    }
    if (ph !== 'presnap' && ph !== 'two') return { did: 'none', actions: [] };
    const sim0 = host.sim();
    const CALLQ = SIMQ && PC_AIQB.CALL && PC_AIQB.CALL.ON, o0 = buildPre(sim0, 'presnap');
    if (CALLQ && !P.held && brain.params) brain.params.RUNSHARE = runChance(o0);
    const a = P.held || brain.offense(o0); P.held = null;
    let id;
    if (a.type === 'run' && CALLQ) id = runMix(o0);
    else if (a.type === 'run') id = (RUNSOBS && a.runPlay && RUNPLAYS_ALL[a.runPlay]) ? a.runPlay : runPlay; else { const pl = a.play ? playOf(a.play) : null; id = pl ? pl.id : 'RANDOM'; }
    game.act({ t: 'CALL', play: id }); host.rebuild();      /* the call sheet, then the play is built for it (the formation and the defense's look follow the call, as they do for a human) */
    let sim = host.sim();
    if (SIMQ && PC_AIQB.AUD && PC_AIQB.AUD.ON && a.type !== 'run' && ph === 'presnap') { const nid = audibleFor(sim, o0, id); if (nid) { game.act({ t: 'AUDIBLE', play: nid }); host.rebuild(); sim = host.sim(); id = nid; P.calls.aud = (P.calls.aud || 0) + 1; } }      /* v1.39: the tell says his call is a poor one: check to a better kind */
    P.snap = baDefenders(sim.state).map(function (d) { return { x: d.x, y: d.y, k: d.k }; });      /* the snapshot: AFTER the call, BEFORE the snap, for the whole play */
    P.type = a.type; P.call = id; P.runId = a.type === 'run' ? id : null; P.thrown = false; P.thr = null; P.jukeT = -9; P.lastTruth = truthOf(sim); P.plays++; P.calls[a.type === 'run' ? 'run' : 'pass']++;
    return { did: 'snap', actions: [{ t: 'SNAP' }] };
  };

  /* ----- one sim step: the observation, the brain's action, the lab's actions. Call it before every sim.step while the play is live. ----- */
  P.step = function () {
    const sim = host.sim(), S = sim.state;
    if (S.phase !== 'live') return [];
    const b = S.ball.state;
    if (b === 'carried' && SIMQ && PC_AIQB.RUNEV && PC_AIQB.RUNEV.ON) { const cr = baPlayer(S, S.ball.carrier); if (cr && cr.role !== 'QB' && !S.run) return runChoose(sim, S, cr); }      /* v1.28: the AI ball carrier picks his way by expected yards (after a catch; on a run once he is past the line) */
    if (b === 'carried') { if (!S.run) return []; }      /* after a catch the lab's runner is automatic (a pass play takes no STEER): nothing to steer */
    else if (b === 'held') { if (S.run || P.type !== 'pass') return []; }
    else return [];                                       /* in the air, picked, dead: the brain is done with this play */
    if (TYPEMODE && P.tyPlay !== P.plays) { P.tyPlay = P.plays; typeFor(S); }      /* v0.70: this play's QB type */
    if (b === 'held' && SIMQ && S.qb && S.qb.drop && S.t < S.qb.drop.ready && activeCfg().BODY && activeCfg().BODY.DROP) {      /* v0.67: he reads from the top of his drop; before that only a hot throw (a rusher in his face) */
      const q0 = baQB(S); let nr = 99, free = false; S.players.forEach(function (p) { if (p.side === 'def' && (p.mode === 'rush' || p.mode === 'qbchase')) nr = Math.min(nr, Math.hypot(p.x - q0.x, p.y - q0.y)); if (p.side === 'def' && p.mode === 'qbchase') free = true; });
      if (nr > activeCfg().BODY.DROP.HOT_R && !free) return [];      /* v0.68: an unblocked rusher (a blitz nobody picked up) is a hot read: he reads it now */
    }
    if (SIMQ && b === 'held' && P.type === 'pass' && QBS && QBS.on() && (!P.qm || P.qm.play !== P.plays)) { const q1 = baQB(S); P.qm = { play: P.plays, mode: 'pocket', side: 0, t0: 0, y0: q1.y, x0: null, look: null, pend: null, pumped: false }; }      /* v0.70: his pocket state exists before the brain's first throw (before, the first throw at the top of the drop skipped every pocket rule) */
    const a0 = brain.tick(buildTick(sim, b === 'held' ? 'back' : 'run'));
    const qs = b === 'held' && P.type === 'pass' && QBS && QBS.on() ? qbSense(S) : [];      /* v0.46 (SIM): the AI QB's feet and eyes */
    let a = a0;
    if (a && a.throw && QBS && P.qm && P.type === 'pass' && b === 'held') {      /* v0.46: out of the pocket the adapter makes the throw; a forced throw (MAXWAIT / PRESS) may become a scramble */
      const cw = brain.cur() && brain.cur().why;
      if (P.qm.mode !== 'pocket') a = null;
      else if (TYPEMODE && KT.READS && KT.READS.ON && ((cw !== 'MAXWAIT' && cw !== 'PRESS') || KT.READS.OWN_ALL)) a = null;      /* v0.77 (OWN_ALL): the read progression makes every pocket throw, the forced ones too */      /* v0.71: the read progression makes the throws; the brain's own throws only when forced */
      else if (activeCfg().BODY && activeCfg().BODY.DROP && activeCfg().BODY.DROP.PROG && cw !== 'MAXWAIT' && cw !== 'PRESS') {      /* v0.70: on time: not before his route breaks */
        let ti = targetOf(sim, S, a.throw); const PG = activeCfg().BODY.DROP.PROG;
        if (ti === null) { let bd = 1e9; const tx = a.throw.x + BA.DX, ty = a.throw.y + BA_DY; S.targets.forEach(function (id, i) { const q = baPlayer(S, id); if (q && q.rtype !== 'BLOCK') { const dd = Math.hypot(q.x - tx, q.y - ty); if (dd < bd) { bd = dd; ti = i; } } }); }      /* a throw to a spot: the man nearest it */
        const r = ti !== null ? baPlayer(S, S.targets[ti]) : null;
        let nr = 99, free = false; const q0 = baQB(S); S.players.forEach(function (p) { if (p.side === 'def' && (p.mode === 'rush' || p.mode === 'qbchase')) nr = Math.min(nr, Math.hypot(p.x - q0.x, p.y - q0.y)); if (p.side === 'def' && p.mode === 'qbchase') free = true; });
        if (r && r.brkT !== undefined && S.t < r.brkT - PG.EARLY && nr > activeCfg().BODY.DROP.HOT_R && !free) a = null;
      }
      else if (STYLE === 'SCRAMBLER' && S.t < KT.S_HOLD_MAX && !(brain.cur() && brain.cur().away)) {      /* v0.51 SCRAMBLER: he does not throw into coverage: the brain's man must have S_SEP yd of room at the catch */
        const ti = targetOf(sim, S, a.throw); if (ti === null || sepOf(sim, S, ti) < KT.S_SEP) { a = null; P.qm.hold = true; }
      }
      else if ((cw === 'MAXWAIT' || cw === 'PRESS') && !P.qm.tried) { P.qm.tried = true; const sd = escSide(S); if (sd && qrng() < KT.SCR_P) { P.qm.mode = 'scr'; P.qm.side = sd; P.qm.t0 = S.t; a = null; } }
    }
    if (!a) return qs;
    const acts = qs;
    if (a.throw) {
      const away = !!(brain.cur() && brain.cur().away);
      let x = a.throw.x + BA.DX, y = a.throw.y + BA_DY;
      if (away && !FIELD) y = a.throw.y <= 20 ? BA.AWAY_Y[0] : BA.AWAY_Y[1];      /* only without the field: with it the brain's own spot (lab y 0.3 / 53.0) is used */
      let tgt = null;
      if (SIMQ && PC_AIQB.AUTOLEAD && !away) { let bd = PC_AIQB.AUTOLEAD_R; S.targets.forEach(function (id, i) { const r = baPlayer(S, id); if (!r || r.rtype === 'BLOCK') return; const ls = sim.info.lead(i, a.throw.bullet ? 'bullet' : 'lob'); if (!ls) return; const q = Math.hypot(ls.x - x, ls.y - y); if (q < bd) { bd = q; tgt = i; } }); }      /* v0.50 (SIM): the brain picks the man, the QB's own feel (the sim's lead and scatter) puts it on him */
      if (tgt !== null) { const qb0 = baQB(S), lsp = sim.info.lead(tgt, 'bullet'), bul = a.throw.bullet || (lsp && Math.hypot(lsp.x - qb0.x, lsp.y - qb0.y) <= PC_AIQB.BULLET_D); acts.push({ t: 'THROW', target: tgt, kind: bul ? 'bullet' : 'lob' }); }      /* a short throw is a bullet */
      else acts.push({ t: 'THROW_AT', x: x, y: y, kind: a.throw.bullet ? 'bullet' : 'lob', scheme: 2 });
      P.thrown = true; P.thr = { x: a.throw.x, y: a.throw.y, t: S.t, away: away, bullet: !!a.throw.bullet, los: S.los - BA.DX };
    }
    let rcOn = false; if (S.run && b === 'carried' && SIMQ && PC_AIQB.RUNEV && PC_AIQB.RUNEV.ON) { const cr = baPlayer(S, S.ball.carrier); if (cr && cr.role !== 'QB' && cr.x > S.los + PC_AIQB.RUNEV.RUN_X) { rcOn = true; runChoose(sim, S, cr, true).forEach(function (x) { acts.push(x); }); } }      /* v1.28: on a run, past the line: his line from the chooser, his jukes still the brain's */
    if (a.steer !== undefined && S.run && !rcOn) acts.push({ t: 'STEER', x: BRAKE ? 1 : 0, y: a.steer });
    if (a.juke && S.run) { acts.push({ t: 'JUKE' }); if (S.t >= P.jukeT + CFG.RUN.JUKE_CD) P.jukeT = S.t; }      /* the sim ignores a juke inside its cooldown, so the adapter's own cooldown clock restarts only on a juke the sim takes */
    return acts;
  };

  /* ----- after the whistle: one log line per play (truth next to what the brain read) ----- */
  P.endPlay = function (sim) {
    const r = sim.result(), p = r.play, cur = brain.cur(), rd = brain.lastRead();
    const line = { type: P.type, call: P.call, outcome: p.outcome, yds: p.yds, tt: p.tt, t: p.t, rushT: p.rushT, away: !!(cur && cur.away), thr: P.thr, why: cur && cur.why || null, read: rd, truth: Object.assign({}, P.lastTruth, { rushers: p.rush !== undefined ? p.rush : null }) };
    P.log.push(line); return line;
  };
  P.gameStats = function () { return brain.gameStats ? brain.gameStats() : null; };

  /* ---------- v0.46 (SIM only): THE AI QB'S FEET AND EYES ----------
     The brain still decides when and where to throw; the adapter adds what a real QB does around that, using only what he can see
     (defenders' positions and speeds). Its own random numbers (seeded by the brain's seed), never the sim's.
     EYES: from EYE_T he looks at a first read (one of his receivers); when the brain decides on a throw he looks at that man.
     PUMP: when the brain decides on an OPEN throw, now and then (PUMP_P) he first pump-fakes another receiver (the throw waits for the pump).
     POCKET: a rusher within NEAR yd: if he comes from the side or behind and the middle in front is clear, the QB steps up; otherwise he
       slides away from him. A rusher within ESC yd with a lane to one side: he scrambles that way (the scramble drill starts). Out there,
       with daylight in front (no defender within LANE yd ahead) or near the sideline, he tucks it and runs. */
  const QBS = o.qbSense === false ? null : { on: function () { const c = activeCfg(); return !!(c.BODY && c.BODY.PRO); } };
  const qrng = mulberry32(((o.seed === undefined ? 1 : o.seed) ^ 0x5eed1e) >>> 0);
  let STYLE = o.qbStyle === 'SCRAMBLER' ? 'SCRAMBLER' : 'POCKET';      /* v0.51: the AI QB's style (SIM) */
  /* v0.70 QB TYPES: with qbStyle 'TYPE' (or a type's name) the AI plays the QB the sim gave him: POCKET and HYBRID play the pocket style, SCRAMBLER and
     DUAL the scrambler style; each type's own settings (PC_AIQB.TYPES) go over the shared ones. */
  const TYPEMODE = o.qbStyle === 'TYPE' ? 'TYPE' : null;      /* the old POCKET / SCRAMBLER styles stay exactly as they were */
  let KT = PC_AIQB;
  function typeFor(S) {
    if (!TYPEMODE) return;
    const ty = TYPEMODE === 'TYPE' ? (S.qb && S.qb.type) || 'HYBRID' : TYPEMODE;
    STYLE = ty === 'SCRAMBLER' || ty === 'DUAL' ? 'SCRAMBLER' : 'POCKET'; KT = Object.assign({}, PC_AIQB, PC_AIQB.TYPES[ty] || {});
  }
  function targetOf(sim, S, th) { let tgt = null, bd = PC_AIQB.AUTOLEAD_R; const x = th.x + BA.DX, y = th.y + BA_DY; S.targets.forEach(function (id, i) { const r = baPlayer(S, id); if (!r || r.rtype === 'BLOCK') return; const ls = sim.info.lead(i, th.bullet ? 'bullet' : 'lob'); if (!ls) return; const q = Math.hypot(ls.x - x, ls.y - y); if (q < bd) { bd = q; tgt = i; } }); return tgt; }
  function sepOf(sim, S, i) { const ls = sim.info.lead(i, 'bullet'); if (!ls) return 0; let m = 99; S.players.forEach(function (d) { if (d.side !== 'def') return; m = Math.min(m, Math.hypot(d.x + (d.vx || 0) * 0.3 - ls.x, d.y + (d.vy || 0) * 0.3 - ls.y)); }); return m; }
  function bestOpen(sim, S, minSep) { let best = null, bs = 0; S.targets.forEach(function (id, i) { const r = baPlayer(S, id); if (!r || r.rtype === 'BLOCK' || r.x < S.los - 2) return; const sp = sepOf(sim, S, i), sc = sp + 0.04 * (r.x - S.los); if (sp >= minSep && sc > bs) { bs = sc; best = i; } }); return best; }
  function feetSpot(S, qb, R) {      /* v1.23: the eligible man nearest the QB who is past the line: the ball goes FEET_SHORT yd short of him, into the ground (legal: there is a receiver in the area) */
    let best = null, bd = 1e9; S.targets.forEach(function (id) { const r = baPlayer(S, id); if (!r || r.rtype === 'BLOCK' || r.x < S.los) return; const d = Math.hypot(r.x - qb.x, r.y - qb.y); if (d < bd) { bd = d; best = r; } });
    if (!best || bd > R.FEET_R) return null; const k = Math.max(0, bd - R.FEET_SHORT) / bd; return { x: qb.x + (best.x - qb.x) * k, y: qb.y + (best.y - qb.y) * k };
  }
  function eyeOf(S, i, r, qb, sim, R) {      /* v0.77: the QB's 'is he open' number (v0.74 anticipation: the room he sees coming at the catch spot), used by every throw he chooses, not only his reads */
    let eye = openOf(S, r);
          if (R.SPOT_K) { const ls = sim.info.lead(i, 'bullet'); if (ls) { const fl = Math.hypot(ls.x - qb.x, ls.y - qb.y) / R.SPOT_V + R.SPOT_T, AN = R.ANT;
            if (AN && AN.ON) {      /* v0.74 ANTICIPATION: he throws to where his man is going, not where he is: room = how far each cover man will be from the catch spot when the ball gets there. A defender carries on the way he is moving for his reaction time (AN.R), then closes at SPOT_K of his speed for the rest of the flight; one running the wrong way when the route breaks is out of it. The room he sees coming can be at most AN.GROW yd more than his room now */
              let sp = 99; S.players.forEach(function (d) { if (d.side !== 'def' || d.mode === 'rush' || d.mode === 'qbchase') return; const rt = Math.min(fl, AN.R), px = d.x + (d.vx || 0) * rt, py = d.y + (d.vy || 0) * rt; const dd = Math.hypot(px - ls.x, py - ls.y) || 1, vs = Math.hypot(d.vx || 0, d.vy || 0), sf = d.spdFull || 7, mine = AN.MAN && d.cov && d.cov.type === 'man' && S.targets[d.cov.r] === r.id, toward = mine || !AN.TW ? 0 : vs > 0.5 ? Math.max(0, ((d.vx || 0) * (ls.x - px) + (d.vy || 0) * (ls.y - py)) / (vs * dd)) * Math.min(1, vs / sf) : 0; sp = Math.min(sp, dd - ((AN.K !== undefined ? AN.K : R.SPOT_K) + (1 - (AN.K !== undefined ? AN.K : R.SPOT_K)) * toward) * sf * Math.max(0, fl - rt)); });      /* he closes at SPOT_K of his speed, up to all of it when he is already running at the spot; v0.75 (AN.MAN): not the man covering him: he is chasing the receiver, not the ball, until he turns and finds it, so his running the same way earns him nothing extra */
              eye = AN.GROW ? Math.min(sp, eye + AN.GROW) : sp;      /* the room he sees coming, but no more than GROW yd over his room now */
            } else S.players.forEach(function (d) { if (d.side !== 'def' || d.mode === 'rush' || d.mode === 'qbchase') return; eye = Math.min(eye, Math.hypot(d.x - ls.x, d.y - ls.y) - R.SPOT_K * (d.spdFull || 7) * fl); }); } }      /* v0.73: he also looks where the ball will meet his man: a defender who can get there while it is in the air (SPOT_K of his speed x the flight) takes the room away; an underneath zone man sitting in the lane of an in-cut is seen */
    return eye; }
  P.evProbe = function (i) {      /* v1.27: what the QB sees for a throw to receiver i right now (his 'room coming' number, where the ball would be caught, how far, how thrown); used by tools/realism/evdata.js to learn what throws really do */
    const sim = host.sim(), S = sim.state, qb = baQB(S), R = KT.READS, r = baPlayer(S, S.targets[i]); if (!qb || !r) return null; const ls = sim.info.lead(i, 'bullet'); if (!ls) return null;
    let nd = null, ndd = 99, n5 = 0, sn = 99; S.players.forEach(function (d) { if (d.side !== 'def' || d.mode === 'rush' || d.mode === 'qbchase') return; const q = Math.hypot(d.x - r.x, d.y - r.y); if (q < ndd) { ndd = q; nd = d; } const qs = Math.hypot(d.x - ls.x, d.y - ls.y); if (qs < 5) n5++; sn = Math.min(sn, qs); });
    return { eye: eyeOf(S, i, r, qb, sim, R), depth: ls.x - S.los, dist: Math.hypot(ls.x - qb.x, ls.y - qb.y), kind: lineK(r, ls, qb, R), now: openOf(S, r), n5: n5, spot: sn, over: nd ? nd.x - r.x : 0, rel: nd ? Math.hypot(r.vx || 0, r.vy || 0) - Math.hypot(nd.vx || 0, nd.vy || 0) : 0, man: nd && nd.cov && nd.cov.type === 'man' ? 1 : 0, lead: Math.hypot(ls.x - r.x, ls.y - r.y) };
  };
  function evOf(i, S) {      /* v1.27 (SIM, PC_AIQB.EV): what a throw to receiver i is worth now, in yards: catch chance x (yards + a first-down bonus) - pick chance x INT_COST, from the model fitted on forced throws and the chooser's own throws (tools/realism/evdata.js, evlogit.js) */
    const E = PC_AIQB.EV, pb = P.evProbe(i); if (!pb) return -99; const qb = baQB(S);
    if (E.ONBRK) { const rr = baPlayer(S, S.targets[i]); if (rr && E.ONBRK[rr.rtype] !== undefined && rr.cum && rr.cum.length > 1 && (rr.dist || 0) < rr.cum[1] - E.ONBRK[rr.rtype]) return -99; }      /* v1.42: a slant or hitch is thrown on the break (within ONBRK yd of the end of his stem), not while he is still in it */
    const acc = (qb && qb.rt && qb.rt.acc) || 5; let v, pc, y;
    if (!E.W) return -99;
    {      /* the fitted model (tools/realism/evlogit.js): the same features it was fitted on */
      const ee = Math.max(-8, Math.min(8, pb.eye)), nn = Math.min(8, pb.now), dd = pb.depth / 10, ff = pb.dist / 10, x = [1, ee, Math.min(ee, 0), Math.max(ee, 2), nn, Math.min(nn, 1.5), Math.min(nn, 3), dd, dd * dd, Math.max(0, dd - 2), ff, acc - 4, dd * ee / 2, dd < 0 ? 1 : 0, dd * nn / 2, Math.min(pb.n5, 3), Math.min(pb.spot, 8) / 4, Math.min(Math.max(pb.over, -5), 5) / 5, Math.max(-3, Math.min(3, pb.rel)) / 3, pb.man, Math.min(pb.lead, 15) / 10, pb.man * dd];
      const z = function (w) { let s0 = 0; for (let j = 0; j < w.length; j++) s0 += w[j] * x[j]; return s0; };
      pc = 1 / (1 + Math.exp(-z(E.W.C))); v = [pc, 1 / (1 + Math.exp(-z(E.W.I))), 0]; y = Math.max(0, z(E.W.Y));
    }
    const togo = Math.max(1, (GS.fd || 0) - (GS.los || 0)), dn = GS.down || 1;
    const gv = y >= togo ? y + E.FD : dn >= 3 ? y * E.SHORT3 : y, ag = (S.qb && S.qb.aggr !== undefined) ? S.qb.aggr : 0.5;
    P.evLast = Object.assign({ pc: pc, pi: v[1], y: y, acc: acc }, pb);
    return pc * gv - v[1] * E.INT_COST * (1 + E.AGGR_K * (0.5 - ag)) - Math.max(0, 1 - pc - v[1]) * E.INC_COST;
  }
  P.evOf = function (i) { return evOf(i, host.sim().state); };      /* for tools/realism */
  function evHold(S) { const E = PC_AIQB.EV, tr = S.t - (S.qb && S.qb.drop ? S.qb.drop.ready : 1); return E.HOLD[Math.max(0, Math.min(E.HOLD.length - 1, Math.floor(tr / E.HB)))]; }
  function evNoise(S) { const E = PC_AIQB.EV, qb = baQB(S), acc = (qb && qb.rt && qb.rt.acc) || 5, u1 = Math.max(1e-9, qrng()), u2 = qrng(); return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * E.NOISE * Math.max(0.5, 1 + E.NOISE_K * (5 - acc)); }
  /* v1.28 (SIM, PC_AIQB.RUNEV) THE BALL CARRIER'S EXPECTED-YARDS CHOOSER (owner, Dec 20 2026: step 2 of the decision plan).
     Every EVERY s he looks at a fan of directions (ANG, degrees off straight downfield). Down each one he runs at his speed; each defender he can see
     (not one locked on a block unless he is within ENG_R) needs REACT s to react and then comes at his own top speed; where the first one can get
     a hand on him (REACH yd) the run along that line ends. A direction is worth the yards downfield he gains before then (to the sideline if he gets
     there first, where he goes out), plus OPEN yd if nobody can get there within T s. Turning costs TURN yd per radian; he keeps his line unless
     another is worth HYST yd more. JUKE when one man will get to him within JUKE_T s and nobody else close behind. All judgment numbers, checked
     against what happens (tools/realism/aiqb.js, YAC and yards per carry). */
  function runChoose(sim, S, cr, noJuke) {
    const RV = PC_AIQB.RUNEV, FW = CFG.FIELD_W, sp = Math.max(4, Math.hypot(cr.vx || 0, cr.vy || 0), (cr.spd || 7) * (CFG.RUN_BOOST || 1));
    P.rc = P.rc && P.rc.play === P.plays && P.rc.id === cr.id ? P.rc : { play: P.plays, id: cr.id, th: 0, t: -9 };
    if (S.t - P.rc.t < RV.EVERY - 1e-6) return [{ t: 'STEER', x: Math.cos(P.rc.th), y: Math.sin(P.rc.th) }];
    P.rc.t = S.t;
    { const SO = activeCfg().BODY && activeCfg().BODY.SIDE && activeCfg().BODY.SIDE.ON ? activeCfg().BODY.SIDE : null, sl = Math.min(cr.y, FW - cr.y); if (SO && (sl <= SO.IN || (sl <= SO.SL && (cr.y < FW / 2 ? (cr.vy || 0) < -0.5 : (cr.vy || 0) > 0.5))) && S.players.some(function (d) { return d.side === 'def' && (SO.ANY || d.x > cr.x - 1) && Math.hypot(d.x - cr.x, d.y - cr.y) <= SO.R && !(S.t < (d.stun || 0)); })) { const sy = cr.y < FW / 2 ? -1 : 1, th = Math.atan2(sy * SO.K, Math.sqrt(Math.max(0, 1 - SO.K * SO.K))); P.rc.th = th; return [{ t: 'STEER', x: Math.cos(th), y: Math.sin(th) }]; } }      /* v1.62 (BODY.SIDE): the AI carrier steps out too, as the sim's own runner does */
    const ds = S.players.filter(function (d) { return d.side === 'def' && !(S.t < (d.stun || 0)) && (!(d.eng || d.bl) || Math.hypot(d.x - cr.x, d.y - cr.y) < RV.ENG_R); });
    let best = null, bv = -1e9, cur = -1e9;
    RV.ANG.forEach(function (deg) {
      const th = deg * Math.PI / 180, ux = Math.cos(th), uy = Math.sin(th), vy = Math.min(Math.abs(uy) * sp, CFG.RUN.VY_MAX) * Math.sign(uy), vx = Math.sqrt(Math.max(0, sp * sp - vy * vy));
      let tc = RV.T, oob = false;
      if (vy !== 0) { const ty = vy > 0 ? (FW - 0.6 - cr.y) / vy : (cr.y - 0.6) / -vy; if (ty < tc) { tc = Math.max(0, ty); oob = true; } }
      let hit = 99;
      for (let k = 1; k * RV.DT <= tc + 1e-9; k++) {
        const t = k * RV.DT, px = cr.x + vx * t, py = cr.y + vy * t;
        for (let j = 0; j < ds.length; j++) { const d = ds[j], dv = d.spdFull || d.spd || 7; if (RV.REACT + Math.max(0, Math.hypot(d.x - px, d.y - py) - RV.REACH) / dv <= t) { hit = t; break; } }
        if (hit < 99) break;
      }
      const tEnd = Math.min(tc, hit), open = hit >= 99 && !oob;
      const val = vx * tEnd + (hit < 99 && !oob ? RV.POST * vx / sp : 0) + (open ? RV.OPEN : 0) + (oob && hit >= 99 ? -RV.OOB : 0) - RV.TURN * Math.abs(th - P.rc.th);
      if (val > bv) { bv = val; best = th; }
      if (Math.abs(th - P.rc.th) < 1e-6) cur = val;
    });
    if (best !== null && (cur < -1e8 || bv > cur + RV.HYST)) P.rc.th = best;
    const acts = [{ t: 'STEER', x: Math.cos(P.rc.th), y: Math.sin(P.rc.th) }];
    if (!noJuke && RV.JUKE_T > 0 && S.t >= P.jukeT + CFG.RUN.JUKE_CD) {      /* one man about to get to him, nobody else close: make him miss */
      let n1 = 0, n2 = 0; ds.forEach(function (d) { const tt = RV.REACT * 0 + Math.max(0, Math.hypot(d.x - cr.x, d.y - cr.y) - RV.REACH) / (d.spdFull || d.spd || 7); if (tt < RV.JUKE_T) n1++; else if (tt < RV.JUKE_T * 2.5) n2++; });
      if (n1 === 1 && n2 === 0) { acts.push({ t: 'JUKE' }); P.jukeT = S.t; }
    }
    return acts;
  }
  function shortOK(sim, i, qb, R) {      /* v0.80: under duress (pressure, on the run, the scramble drill, the checkdown) he throws what he can get out quickly: a man whose ball travels no more than DURESS_MAX yd */
    if (!R.DURESS_MAX) return true; const ls = sim.info.lead(i, 'bullet'); return !ls || Math.hypot(ls.x - qb.x, ls.y - qb.y) <= R.DURESS_MAX; }
  function lineK(r, lsp, qb, R) {      /* v0.73: a bullet unless it is long AND he is going deep (over the top of the coverage) or it is past BULLET_MAX; an out or a dig 25 yd across the field goes on a line */
    const dd = lsp ? Math.hypot(lsp.x - qb.x, lsp.y - qb.y) : 0; if (dd <= R.BULLET_D) return 'bullet'; if (!R.BULLET_MAX) return 'lob';
    const sp = Math.hypot(r.vx || 0, r.vy || 0), up = sp > 1 && (r.vx || 0) > (R.EYE_UP || 0.6) * sp; return up || dd > R.BULLET_MAX ? 'lob' : 'bullet'; }
  function openOf(S, r) {      /* v0.71: how open a man is to the QB's eye: the nearest defender to HIM (not to a spot downfield), and a defender over the top (deeper, near his line) counts double */
    const EU = KT.READS && KT.READS.EYE_UP, sp = Math.hypot(r.vx || 0, r.vy || 0), up = !EU || sp < 1 || (r.vx || 0) > EU * sp;      /* v0.73: over the top matters only while he is still going up the field */
    let m = 99; S.players.forEach(function (d) { if (d.side !== 'def') return; const q = Math.hypot(d.x - r.x, d.y - r.y); const over = up && d.x > r.x + 0.5 && Math.abs(d.y - r.y) < 5 && q < 8; m = Math.min(m, over ? q * 0.5 : q); }); return m; }
  function escSide(S) {      /* a side with room to escape: no defender within ESC_LANE - .5 of a spot ESC_LANE yd that way, and room to the sideline */
    const qb = baQB(S), K = KT, defs = S.players.filter(function (p) { return p.side === 'def'; });
    let n = null, nd = 99; defs.forEach(function (d) { const q = Math.hypot(d.x - qb.x, d.y - qb.y); if (q < nd) { nd = q; n = d; } });
    const away = n ? -(Math.sign(n.y - qb.y) || 1) : 1;
    return [away, -away].find(function (s) { const y = qb.y + s * K.ESC_LANE; return y > K.EDGE && y < CFG.FIELD_W - K.EDGE && !defs.some(function (d) { return Math.hypot(d.x - qb.x, d.y - y) < K.ESC_LANE - 0.5; }); }) || 0;
  }
  function qbSense(S) {
    const K = KT, qb = baQB(S), t = S.t, out = [];
    if (!P.qm || P.qm.play !== P.plays) P.qm = { play: P.plays, mode: 'pocket', side: 0, t0: 0, y0: qb.y, x0: null, look: null, pend: null, pumped: false };
    const M = P.qm, defs = S.players.filter(function (p) { return p.side === 'def'; });
    const recIdx = []; S.targets.forEach(function (id, i) { const r = baPlayer(S, id); if (r && r.rtype !== 'BLOCK') recIdx.push(i); });
    /* eyes and pump */
    const cur = brain.cur(), pend = cur && cur.pending;
    if (pend && pend !== M.pend) {
      M.pend = pend; const rid = pend.rid;
      if (!M.pumped && pend.why === 'OPEN' && recIdx.length > 1 && qrng() < K.PUMP_P) { const others = recIdx.filter(function (i) { return i !== rid; }); M.pumped = true; out.push({ t: 'PUMP', target: others[Math.floor(qrng() * others.length)] }); }
      if (!M.pumped || out.length === 0) { out.push({ t: 'LOOK', target: rid }); M.look = rid; }
    } else if (M.look === null && t >= K.EYE_T && recIdx.length) { M.look = recIdx[Math.floor(qrng() * recIdx.length)]; out.push({ t: 'LOOK', target: M.look }); }
    /* feet */
    if (M.x0 === null && t >= (S.qb && S.qb.drop ? S.qb.drop.ready : CFG.QB_DROP_T)) M.x0 = qb.x;      /* v0.67: his feet start working at the top of the drop */
    if (M.x0 === null && !(RUDS && RUSEE && t >= RUSEE && K.READS && defs.some(function (d) { if (d.mode !== 'rush' && d.mode !== 'qbchase') return false; const dq = Math.hypot(d.x - qb.x, d.y - qb.y), held = d.mode === 'rush' && d.eng && !(d.lev >= 0.5); return (held ? dq * 2.5 : dq) <= K.READS.PRESS_R; }))) return out;      /* still in his drop (v1.61, RUSH.DROP_SEE: unless a rusher is on him from SEE s; then he reacts as he would after it) */
    let n = null, nd = 99; defs.forEach(function (d) { const q = Math.hypot(d.x - qb.x, d.y - qb.y); if (q < nd) { nd = q; n = d; } });
    const clearAt = function (x, y, r) { return !defs.some(function (d) { return Math.hypot(d.x - x, d.y - y) < r; }); };
    const los = S.los;
    let mv = { x: 0, y: 0 };
    const rushD = function () { let pr = 99; defs.forEach(function (d) { if (d.mode === 'rush' || d.mode === 'qbchase' || d.mode === 'pursue') pr = Math.min(pr, Math.hypot(d.x - qb.x, d.y - qb.y)); }); return pr; };
    const tuck = function () {      /* v1.04 (SIM, PC_AIQB.TUCK): on the move, he takes the yards when they are there: running straight upfield on his side, where would the first defender meet him (each at his own speed, from TUCK.REACH yd away; a man in a block needs TUCK.SHED s to get off it)? If that is TUCK.GAIN+ yd past the line he tucks it and runs. His type says how often he looks for it */
      const TU = K.TUCK; if (!TU || !TU.ON || !TYPEMODE || !SIMQ) return false; const ty = (S.qb && S.qb.type) || 'HYBRID', pk = TU.TYPES[ty] !== undefined ? TU.TYPES[ty] : 0;
      if (M.tuckSeen === undefined) M.tuckSeen = qrng() < pk; if (!M.tuckSeen) return false;
      const qP = S.players.find(function (p) { return p.side === 'off' && p.pos === 'QB'; }), qsp = (qP && qP.qbt && qP.qbt.spd) || 6, py = qb.y + (qb.vy || 0) * TU.TURN;      /* his lane: where his sideways run carries him while he turns upfield */
      const wall = S.players.some(function (p) { return p.pos !== 'QB' && p.x > qb.x + 0.5 && p.x < los + 1.5 && Math.abs(p.y - py) < TU.LANE; });      /* anyone (his own linemen too) standing in his lane to the line: no running lane yet */
      if (wall) return false;
      if (TU.OUTSIDE) {      /* v1.12 (TUCK.HELD): a rusher still getting off his block (CHASE.SHED) doesn't count */      /* v1.06: he only takes off once he is outside the rush: every rusher on his side is inside him (nearer the ball) or behind him */
        const sd = Math.sign(qb.y - CFG.FIELD_W / 2) || 1, out = Math.abs(qb.y - CFG.FIELD_W / 2);
        if (defs.some(function (d) { return (d.mode === 'rush' || d.mode === 'qbchase') && !(TU.HELD && d.cd !== undefined && d.cd > S.t + 0.15) && d.x > qb.x - TU.BEHIND && (Math.sign(d.y - CFG.FIELD_W / 2) !== sd ? false : Math.abs(d.y - CFG.FIELD_W / 2) > out - TU.OUT_GAP); })) return false;
      }
      const tLos = Math.max(0, los - qb.x) / qsp;      /* the men in coverage stay on their receivers until he crosses the line (the sim's plaster rule), then react (TUCK.REACT s) */
      let meet = null; for (let x = Math.max(qb.x, los - 3); x <= los + 20; x += 0.5) { const tq = TU.TURN + Math.hypot(x - qb.x, py - qb.y) / qsp; let hit = false; for (let k = 0; k < defs.length; k++) { const d = defs[k], v = d.spdFull || 6.5, cov = d.mode === 'cover' || d.mode === 'ball'; if ((cov ? tLos + TU.REACT : 0) + (d.eng || d.mode === 'blocked' ? TU.SHED : 0) + Math.max(0, Math.hypot(x - d.x, py - d.y) - TU.REACH) / v <= tq) { hit = true; break; } } if (hit) { meet = x; break; } }
      if (meet === null) meet = los + 20; M.tGain = Math.max(M.tGain === undefined ? -99 : M.tGain, meet - los);
      if (meet - los >= TU.GAIN) { M.mode = 'run'; M.tucked = true; return true; } return false;
    };
    const climb = function () {      /* v1.06 (SIM, PC_AIQB.TUCK.CLIMB): in the pocket, once his first read is gone (CLIMB_T s past the top of his drop), he steps up and runs through a crease: no defender within CREASE yd of his straight line up to the line, and the first man to meet him (coverage reacting late) is GAIN+ yd past it */
      const TU = K.TUCK; if (!TU || !TU.ON || !TU.CLIMB || !TYPEMODE || !SIMQ || S.qb.roll) return false; const ty = (S.qb && S.qb.type) || 'HYBRID', pk = TU.TYPES[ty] !== undefined ? TU.TYPES[ty] : 0;
      if (t < (S.qb.drop ? S.qb.drop.ready : 1) + TU.CLIMB_T) return false;
      if (M.tuckSeen === undefined) M.tuckSeen = qrng() < pk; if (!M.tuckSeen) return false;
      const crease = !defs.some(function (d) { return d.x > qb.x - 0.5 && d.x < los + 1.5 && Math.abs(d.y - qb.y) < TU.CREASE; }); if (!crease) return false;
      const qP = S.players.find(function (p) { return p.side === 'off' && p.pos === 'QB'; }), qsp = (qP && qP.qbt && qP.qbt.spd) || 6, tLos = Math.max(0, los - qb.x) / qsp;
      let meet = null; for (let x = los; x <= los + 20; x += 0.5) { const tq = TU.TURN + Math.hypot(x - qb.x, 0) / qsp; let hit = false; for (let k = 0; k < defs.length; k++) { const d = defs[k], v = d.spdFull || 6.5, cov = d.mode === 'cover' || d.mode === 'ball'; if ((cov ? tLos + TU.REACT : 0) + (d.eng ? TU.SHED : 0) + Math.max(0, Math.hypot(x - d.x, qb.y - d.y) - TU.REACH) / v <= tq) { hit = true; break; } } if (hit) { meet = x; break; } }
      if (meet === null) meet = los + 20; if (meet - los < TU.GAIN) return false;
      M.mode = 'run'; M.side = 0; M.tucked = true; M.climbed = true; return true;
    };
    const setOK = function () { const SE = K.SET; if (!SE || !SE.ON || !TYPEMODE) return false; if (rushD() <= SE.R) return false; return !(S.qb && S.qb.pers === 'IMPROVISER' && qrng() >= SE.IMPROV_P); };      /* v1.00 (SIM): room to stop and set his feet? (no rusher within SET.R yd; an IMPROVISER mostly throws on the run anyway) */
    if (M.mode === 'set') {      /* v1.00: he stopped to set his feet: he throws once he is set (under SET.V yd/s), after SET.MAX s at most, or at once if a rusher gets within SET.ABORT_R */
      const sp = Math.hypot(qb.vx || 0, qb.vy || 0);
      if (sp < K.SET.V || t - M.setT0 >= K.SET.MAX || rushD() <= K.SET.ABORT_R) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: M.setTgt, kind: 'bullet' }); P.thrown = true; M.mode = 'done'; M.why = M.setWhy + (sp < K.SET.V ? ' (SET)' : ''); return out; }
      out.push({ t: 'QBMOVE', x: 0, y: 0 }); return out;
    }
    if (M.mode === 'scr' && TYPEMODE && K.READS && K.READS.ON && M.reads) {      /* v0.71: on the run, a rusher on him: his best man, else away, else he runs it */
      if (tuck()) { /* v1.04: the lane is his: he runs */ }
      let pr = 99; defs.forEach(function (d) { if (d.mode === 'rush' || d.mode === 'qbchase' || d.mode === 'pursue') pr = Math.min(pr, Math.hypot(d.x - qb.x, d.y - qb.y)); });
      if (M.mode === 'scr' && pr <= K.READS.PRESS_R) {
        let bi = null, bo = -99; M.reads.forEach(function (i) { const rr = baPlayer(S, S.targets[i]), o = openOf(S, rr); if (K.READS.ALL_EYE) { if (o < M.need * K.READS.PRESS_K0 || !shortOK(host.sim(), i, qb, K.READS)) return; const e = QPICK ? evOf(i, S) : eyeOf(S, i, rr, qb, host.sim(), K.READS); if (e > bo) { bo = e; bi = i; } return; } if (o > bo) { bo = o; bi = i; } });      /* v0.77 (ALL_EYE): among the men with the room he wanted before (PRESS_K0 x his need, by the room now), the one with the most room coming (before: the most room now, which favoured the go route running away from everyone) */
        if (bi !== null && (K.READS.ALL_EYE || bo >= M.need * K.READS.PRESS_K)) { if (setOK()) { M.mode = 'set'; M.setT0 = t; M.setTgt = bi; M.setWhy = 'ON THE RUN'; out.push({ t: 'QBMOVE', x: 0, y: 0 }); return out; } out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: bi, kind: 'bullet' }); P.thrown = true; M.mode = 'done'; M.why = 'ON THE RUN'; return out; }
        if (qb.x < S.los - 1 && qrng() < K.READS.AWAY_P) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: qb.x + 12, y: qb.y < CFG.FIELD_W / 2 ? -2 : CFG.FIELD_W + 2, kind: 'lob', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = 'AWAY'; return out; }
        M.mode = 'run';
      }
    }
    if (M.mode === 'pocket' && M.reads && M.ri >= 1) climb();      /* v1.06 */
    if (M.mode === 'pocket' && TYPEMODE && K.READS && K.READS.ON) {      /* v0.71: the read progression */
      const R = K.READS, sim = host.sim(), ag = (S.qb && S.qb.aggr) || 0.5, ty = (S.qb && S.qb.type) || 'HYBRID';
      const QPB = S.qb && S.qb.pers && typeof activeCfg === 'function' && activeCfg().BODY ? activeCfg().BODY.QBP : null, QP = QPB && QPB.ON ? QPB.SET[S.qb.pers] : null;      /* v0.99: his personality's read rules (null: the v0.98 QB) */
      if (!M.reads) {
        const depth = function (i) { const r = baPlayer(S, S.targets[i]); let mx = 0; (r.route || []).forEach(function (p) { mx = Math.max(mx, p.x - S.los); }); return mx; };
        const backs = recIdx.filter(function (i) { const r = baPlayer(S, S.targets[i]); return r.pos === 'RB'; }), outs = recIdx.filter(function (i) { return backs.indexOf(i) < 0; });
        const quick = S.qb.drop && S.qb.drop.kind === 'QUICK';
        const deepPlay = S.qb.drop && S.qb.drop.kind === 'DEEP';
        const qmin = SIMQ && R.QUICK_MIN ? R.QUICK_MIN : 0, shal = function (i) { return qmin && depth(i) < qmin ? 1 : 0; };      /* v1.19 (SIM, READS.QUICK_MIN): on a quick drop his first look is the primary (a route that gets QUICK_MIN+ yd: stick, slant, hitch), the flat is the outlet after it */
        outs.sort(function (a, b) { return quick ? (shal(a) - shal(b)) || ((baPlayer(S, S.targets[a]).brkT || 0) - (baPlayer(S, S.targets[b]).brkT || 0)) : deepPlay ? depth(b) - depth(a) : Math.abs(depth(a) - R.MID_D) - Math.abs(depth(b) - R.MID_D); });      /* a deep play reads high to low; a middle or sideline play starts with its intermediate route (nearest 12 yd) */
        M.shot = !quick && qrng() < R.SHOT0 + R.SHOT_K * ag && outs.length && depth(outs[0]) >= R.DEEP;
        if (quick && qrng() < R.SHOT0 + R.SHOT_K * ag) { const dp = outs.slice().sort(function (a, b) { return depth(b) - depth(a); })[0]; if (dp !== undefined && depth(dp) >= R.DEEP) { outs.splice(outs.indexOf(dp), 1); outs.unshift(dp); M.shot = true; } }
        M.reads = outs.slice(0, R.MAX_READS).concat(backs); M.ri = 0; M.rt0 = null; M.need = ((R.ANT && R.ANT.ON && R.ANT.NEED !== undefined ? R.ANT.NEED : R.OPEN) - R.OPEN_AGGR * ag) * (QP ? QP.NEED : 1);
      }
      const EYE = activeCfg().BODY && activeCfg().BODY.QBEYE && activeCfg().BODY.QBEYE.ON ? activeCfg().BODY.QBEYE : null, eyeR = EYE ? baPlayer(S, S.targets[M.reads[Math.min(M.ri, M.reads.length - 1)]]) : null, eyeA = eyeR ? Math.atan2(eyeR.y - qb.y, eyeR.x - qb.x) : 0;      /* v1.63 (BODY.QBEYE): where his eyes are: the man he is reading */
      let pr = 99; defs.forEach(function (d) { if (d.mode === 'rush' || d.mode === 'qbchase') { const held = d.mode === 'rush' && d.eng && !(d.lev >= 0.5); let dq = Math.hypot(d.x - qb.x, d.y - qb.y); if (eyeR && dq > EYE.FELT) { let da = Math.abs(Math.atan2(d.y - qb.y, d.x - qb.x) - eyeA); if (da > Math.PI) da = 2 * Math.PI - da; if (da > EYE.FOV * Math.PI / 180) dq *= EYE.BLIND_K; }      /* a rusher outside his view counts BLIND_K x farther until he is within FELT yd (he feels him) */ pr = Math.min(pr, held ? (RUFIX ? dq * 2.5 : dq / 2.5) : dq); } });      /* v0.72: a rusher still held by his block is not pressure yet */      /* v1.49 (BODY.RUSH.HELD_FIX): x 2.5 as meant (it divided: a held rusher counted nearer) */
      const bootT = S.qb.roll && S.qb.roll.k === 'boot' ? activeCfg().BODY.ROLL.BOOT_FAKE + activeCfg().BODY.ROLL.BOOT_READ : 0;      /* v1.02: on a bootleg his back is turned in the fake: he reacts to pressure once his eyes come up */
      if (pr <= R.PRESS_R && t >= Math.max(bootT, S.qb.drop ? (RUSEE ? Math.min(RUSEE, S.qb.drop.ready) : S.qb.drop.ready) : 1) && (!M.pressed || (R.PRESS_RE && t >= M.pressed + R.PRESS_RE))) {
        M.pressed = t;      /* v0.77 (PRESS_RE, off): still under pressure PRESS_RE s later, he decides again (before: once, then he stood there and took the sack) */      /* he decides once: get rid of it, run, or hang in (and maybe take the sack) */      /* pressure: get rid of it: his best man with a little room, else (POCKET, HYBRID) throw it away; a SCRAMBLER or DUAL runs out of it */
        let bi = null, bo = -99;
        if (SIMQ && R.PRESS_ORDER && R.ALL_EYE) { const n = M.reads.length; for (let kk = 0; kk < n && bi === null; kk++) { const ii = M.reads[(Math.min(M.ri, n - 1) + kk) % n], rr = baPlayer(S, S.targets[ii]); if (openOf(S, rr) >= M.need * R.PRESS_K0 && shortOK(host.sim(), ii, qb, R)) { bi = ii; bo = 1; } } }      /* v1.19 (SIM, READS.PRESS_ORDER): under pressure he throws to the man he is reading if he has a little room, else the next one in his order (the back last): not just whoever has the most room (that was the back, behind the line, too often) */
        if (bi === null) M.reads.forEach(function (i) { const rr = baPlayer(S, S.targets[i]), o = openOf(S, rr); if (K.READS.ALL_EYE) { if (o < M.need * K.READS.PRESS_K0 || !shortOK(host.sim(), i, qb, K.READS)) return; const e = QPICK ? evOf(i, S) : eyeOf(S, i, rr, qb, host.sim(), K.READS); if (e > bo) { bo = e; bi = i; } return; } if (o > bo) { bo = o; bi = i; } });      /* v0.77 (ALL_EYE): among the men with the room he wanted before (PRESS_K0 x his need, by the room now), the one with the most room coming (before: the most room now, which favoured the go route running away from everyone) */
        if (bi !== null && (R.ALL_EYE || bo >= M.need * R.PRESS_K)) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: bi, kind: 'bullet' }); P.thrown = true; M.mode = 'done'; M.why = 'PRESSURE'; return out; }
        if (ty === 'SCRAMBLER' || ty === 'DUAL') { const sd = escSide(S); if (sd) { M.mode = 'scr'; M.side = sd; M.t0 = t; } }
        if (M.mode === 'pocket' && SIMQ && R.FEET && R.GROUND && Math.abs(qb.y - CFG.FIELD_W / 2) <= R.GROUND_BOX && qrng() < R.AWAY_P * (QP ? QP.AWAY : 1)) { const ft = feetSpot(S, qb, R); if (ft) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: ft.x, y: ft.y, kind: 'bullet', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = 'AWAY (AT HIS FEET)'; return out; } }      /* v1.23 (SIM, READS.FEET): inside the tackle box a throw-away is legal when it goes to an eligible man's area: he throws it at his feet (as NFL QBs do) instead of taking the sack */
        if (M.mode === 'pocket' && qrng() < R.AWAY_P * (QP ? QP.AWAY : 1) && !(R.GROUND && Math.abs(qb.y - CFG.FIELD_W / 2) <= R.GROUND_BOX)) {      /* v0.97 (SIM, READS.GROUND): INTENTIONAL GROUNDING: inside the tackle box (GROUND_BOX yd of the ball's spot) a throw to nowhere is a foul, so he doesn't throw it away there; he hangs in (or finds a man) */ out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: qb.x + 12, y: qb.y < CFG.FIELD_W / 2 ? -2 : CFG.FIELD_W + 2, kind: 'lob', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = 'AWAY'; return out; }
      }
      if (SIMQ && R.CLOCK2 && M.mode === 'pocket' && !S.qb.roll && t >= (R.CLOCK2_SET && S.qb.drop ? S.qb.drop.ready + R.CLOCK2_SET : R.CLOCK2 + (S.qb.drop ? S.qb.drop.ready - 1 : 0)) && !(ty === 'SCRAMBLER' || ty === 'DUAL')) {      /* v1.23 (SIM, READS.CLOCK2): the clock in his head for every dropback: at CLOCK2 s (later on a deeper drop); v1.24 (CLOCK2_SET): CLOCK2_SET s after he is set at the end of his drop a pocket passer is done waiting: the best man with any room (CLOCK2_K of what he wanted), else he throws it away (at a man's feet inside the tackle box, out of bounds outside it) */
        let bi = null, bo = -99; M.reads.forEach(function (i) { if (!shortOK(sim, i, qb, R)) return; const q = eyeOf(S, i, baPlayer(S, S.targets[i]), qb, sim, R); if (q < M.need * R.CLOCK2_K) return; const v = QPICK ? evOf(i, S) : q; if (v > bo) { bo = v; bi = i; } });      /* v1.64 (BODY.QBPICK): among the men with room, the most valuable throw */
        if (bi !== null) { const lsp = sim.info.lead(bi, 'bullet'); out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: bi, kind: lineK(baPlayer(S, S.targets[bi]), lsp, qb, R) }); P.thrown = true; M.mode = 'done'; M.why = 'CLOCK'; return out; }
        const inBox = Math.abs(qb.y - CFG.FIELD_W / 2) <= R.GROUND_BOX, ft = inBox ? (R.FEET ? feetSpot(S, qb, R) : null) : { x: qb.x + 12, y: qb.y < CFG.FIELD_W / 2 ? -2 : CFG.FIELD_W + 2 };
        if (ft) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: ft.x, y: ft.y, kind: inBox ? 'bullet' : 'lob', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = inBox ? 'AWAY (AT HIS FEET)' : 'AWAY'; return out; }
      }
      if (M.mode === 'pocket' && M.ri < M.reads.length) {
        const i = M.reads[M.ri], r = baPlayer(S, S.targets[i]), last = M.ri === M.reads.length - 1 && r.pos === 'RB';
        if (M.rt0 === null) M.rt0 = Math.max(t, (r.brkT || 0) - (RTAFT !== null ? -RTAFT : R.RT_LEAD !== undefined ? R.RT_LEAD : 0.15) - (QP ? QP.LEAD : 0));      /* v1.61 (BODY.QBRHY.RT_AFTER): he reads a man from RT_AFTER s after his break (NFL 2023: the ball comes out about .4-.5 s after the break), not .35 s before it */
        if (S.qb.roll && S.qb.roll.k === 'boot' && M.ri === 0) { const RO = activeCfg().BODY.ROLL; M.rt0 = Math.max(M.rt0, RO.BOOT_FAKE + RO.BOOT_READ); }      /* v1.02 (SIM): on a bootleg his eyes come up once he is out of the fake (BOOT_FAKE + BOOT_READ s) */
        if (t >= M.rt0) {
          let dmax = 0; (r.route || []).forEach(function (p) { dmax = Math.max(dmax, p.x - S.los); });
          const eye = eyeOf(S, i, r, qb, sim, R);
          const lsD = SIMQ && R.DEEP_GAP ? sim.info.lead(i, 'bullet') : null, dGap = lsD && lsD.x - S.los >= R.DEEP_AT ? R.DEEP_GAP : 0;      /* v1.25 (SIM, READS.DEEP_GAP): a ball caught DEEP_AT+ yd downfield is judged against what deep balls really do: the 'room coming' number runs DEEP_GAP yd lower for them (the long flight lets every defender close on paper), so he takes a deep shot when his man has a step, not only when he is wide open */
          const EVQ = SIMQ && PC_AIQB.EV && PC_AIQB.EV.ON;      /* v1.27: the expected-yards chooser: he throws to the man he is reading when that throw is worth more than holding on (what a typical later throw on this play is worth, learned), give or take his misjudgment; his last man (the back) when it is worth anything */
          if (EVQ && !(M.evN && M.evN[M.ri] !== undefined)) { M.evN = M.evN || {}; M.evN[M.ri] = evNoise(S); }      /* his misjudgment of this man: once per read, not a new guess every tick */
          if (EVQ ? evOf(i, S) + M.evN[M.ri] >= (last ? PC_AIQB.EV.LAST : evHold(S)) : eye >= (last ? R.CHECK_OPEN : M.need - dGap + (QP && dmax >= R.DEEP ? QP.DEEP : 0) + (R.ANT && R.ANT.ON && R.ANT.NEED !== undefined ? 0 : R.FLIGHT_K * Math.max(0, dmax - 10) / 10))) {      /* v0.99: a GUNSLINGER takes a deep ball with less room (QP.DEEP < 0), a MANAGER wants more */      /* v0.75: the anticipated room already counts the flight */      /* a longer throw needs more room: the defender closes while it is in the air */
            const lsp = sim.info.lead(i, 'bullet'); out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: i, kind: lineK(r, lsp, qb, R) });
            P.thrown = true; M.mode = 'done'; M.why = (M.shot && M.ri === 0 ? 'SHOT' : 'READ ' + (M.ri + 1)); return out;
          }
          if (t >= M.rt0 + (QP ? QP.READ_DT : R.READ_DT)) { M.ri++; M.rt0 = null; }
          if (QP && QP.CLOCK && t >= QP.CLOCK + (S.qb.drop ? S.qb.drop.ready - 1 : 0) && M.ri < M.reads.length - 1) { const bk = M.reads[M.reads.length - 1]; if (baPlayer(S, S.targets[bk]).pos === 'RB') { M.ri = M.reads.length - 1; M.rt0 = null; } }      /* v0.99: the clock in his head: time's up (CLOCK s, later on a deeper drop), he skips to his back */
        }
      } else if (M.mode === 'pocket' && M.noneT && R.CHECK_K) {      /* v0.77: every read gone: he keeps looking for anyone with a little room coming (the checkdown), else he hangs in */
        if (SIMQ && R.FEET && R.AWAY_HOLD && t >= M.noneT + R.AWAY_HOLD && !(ty === 'SCRAMBLER' || ty === 'DUAL')) { const inBox = Math.abs(qb.y - CFG.FIELD_W / 2) <= R.GROUND_BOX, ft = inBox ? feetSpot(S, qb, R) : { x: qb.x + 12, y: qb.y < CFG.FIELD_W / 2 ? -2 : CFG.FIELD_W + 2 }; if (ft) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: ft.x, y: ft.y, kind: inBox ? 'bullet' : 'lob', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = inBox ? 'AWAY (AT HIS FEET)' : 'AWAY'; return out; } }      /* v1.23 (SIM, READS.AWAY_HOLD): every read gone and no checkdown for AWAY_HOLD s: a pocket passer gets rid of it (NFL QBs throw away about 3-4% of dropbacks) instead of holding until he is sacked */
        let bi = null, bo = -99; M.reads.forEach(function (i) { if (!shortOK(sim, i, qb, R)) return; const q = eyeOf(S, i, baPlayer(S, S.targets[i]), qb, sim, R); if (q > bo) { bo = q; bi = i; } });
        if (bi !== null && bo >= M.need * R.CHECK_K * (QP ? QP.CHECK : 1)) { const lsp = sim.info.lead(bi, 'bullet'); out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: bi, kind: lineK(baPlayer(S, S.targets[bi]), lsp, qb, R) }); P.thrown = true; M.mode = 'done'; M.why = 'CHECKDOWN'; return out; }
      } else if (!M.noneT) {
        M.noneT = t;      /* nothing open: his type decides */
        if (ty === 'SCRAMBLER' || ty === 'DUAL') { const sd = escSide(S); if (sd) { M.mode = 'scr'; M.side = sd; M.t0 = t; } }
      }
    }
    let nE = n, ndE = nd;
    if (TYPEMODE && K.READS && K.READS.HELD) { nE = null; ndE = 99; defs.forEach(function (d) { const held = d.mode === 'rush' && d.eng && !(d.lev >= 1), q = Math.hypot(d.x - qb.x, d.y - qb.y) * (held ? K.READS.HELD : 1); if (q < ndE) { ndE = q; nE = d; } }); }      /* v0.73: a rusher still held by his block does not chase him out of the pocket (counts HELD x farther away) */
    if (M.mode === 'pocket' && STYLE === 'SCRAMBLER') {      /* v0.51: holding for a real window; out at the first real pressure, or when time runs out */
      const sim = host.sim();
      const TR = TYPEMODE && K.READS && K.READS.HELD && M.reads, H1 = TR ? M.ri >= 1 : M.hold, HN = TR ? M.ri >= M.reads.length : M.hold;      /* v0.73: with the read progression, he breaks the pocket on habit once his first read is not there (not at 1.0-1.3 s whatever the reads), and holds to S_HOLD_MAX only once every read is gone */
      if (M.hold && !TR) { const bo = bestOpen(sim, S, K.S_OPEN); if (bo !== null) { const lsp = sim.info.lead(bo, 'bullet'); out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: bo, kind: lsp && Math.hypot(lsp.x - qb.x, lsp.y - qb.y) <= K.BULLET_D ? 'bullet' : 'lob' }); P.thrown = true; M.mode = 'done'; return out; } }
      if (M.habit === undefined) M.habit = qrng() < K.S_HABIT;      /* some plays he breaks the pocket as soon as his first read is not there */
      if ((nE && ndE < K.S_ESC) || (HN && t >= K.S_HOLD_MAX) || (H1 && M.habit && t >= K.S_BREAK_T)) { const side = escSide(S); if (side) { M.mode = 'scr'; M.side = side; M.t0 = t; } }
    }
    if (M.mode === 'pocket') {
      if (SIMQ && K.STEP && K.STEP.ON && !S.qb.roll && qb.x < los - K.UP_MIN && clearAt(qb.x + 2, qb.y, K.FRONT)) {      /* v1.06 (SIM, PC_AIQB.STEP): the edge rush has reached his depth (an outside rusher at or behind him, within STEP.R yd): he climbs the pocket, away from the arc, before he thinks of leaving it */
        const edge = defs.some(function (d) { return (d.mode === 'rush' || d.mode === 'qbchase') && Math.abs(d.y - qb.y) > K.STEP.OUT && d.x <= qb.x + K.STEP.EDGE_X && Math.hypot(d.x - qb.x, d.y - qb.y) < K.STEP.R; });
        if (edge) { out.push({ t: 'QBMOVE', x: K.UP_SPD, y: 0 }); M.stepUp = (M.stepUp || 0) + 1; return out; }
      }
      if (nE && ndE < K.ESC) { const side = escSide(S); if (side) { M.mode = 'scr'; M.side = side; M.t0 = t; } }
      if (M.mode === 'pocket' && n && nd < K.NEAR && !S.qb.roll) {      /* v1.02: not on a called rollout (he is already on the move) */
        const fromSide = n.x <= qb.x + 1.0, front = clearAt(qb.x + 2, qb.y, K.FRONT);
        if (fromSide && front && qb.x < los - K.UP_MIN) { mv = { x: K.UP_SPD, y: 0 }; M.stepUp = (M.stepUp || 0) + 1; }      /* v1.06: counted for the play note (STEPPED UP) */
        else mv = { x: 0, y: -(Math.sign(n.y - qb.y) || 1) * K.SLIDE_SPD };
        if (Math.abs(qb.y - M.y0) > K.SLIDE_MAX && mv.y && Math.sign(mv.y) === Math.sign(qb.y - M.y0)) mv.y = 0;      /* he stays in the pocket while sliding */
      }
    }
    if (M.mode === 'scr') tuck();      /* v1.04 */
    if (M.mode === 'scr') {
      mv = { x: K.SCR_UP, y: M.side };
      if (t - M.t0 >= K.SCR_LOOK) {      /* the scramble drill: throw to a man who comes open */
        let best = null, bs = 0; S.targets.forEach(function (id, i) { const r = baPlayer(S, id); if (!r || r.rtype === 'BLOCK' || r.x < los + 1) return; let sep = 99; defs.forEach(function (d) { sep = Math.min(sep, Math.hypot(d.x - r.x, d.y - r.y)); }); if (TYPEMODE && K.READS && K.READS.ALL_EYE) { if (sep < K.SCR_OPEN || !shortOK(host.sim(), i, qb, K.READS)) return; const e = eyeOf(S, i, r, qb, host.sim(), K.READS); if (e > bs || best === null) { bs = e; best = i; } return; } const sc = sep + 0.05 * (r.x - los); if (sep >= K.SCR_OPEN && sc > bs) { bs = sc; best = i; } });      /* v0.77 (ALL_EYE): on the scramble too, the room he sees coming (before: the room now plus a bonus for depth, which favoured the deepest man) */
        if (best !== null) { if (setOK()) { M.mode = 'set'; M.setT0 = t; M.setTgt = best; M.setWhy = 'SCRAMBLE DRILL'; out.push({ t: 'QBMOVE', x: 0, y: 0 }); return out; } out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW', target: best, kind: 'bullet' }); P.thrown = true; M.mode = 'done'; M.why = 'SCRAMBLE DRILL'; return out; }
        if (t - M.t0 > K.SCR_MAX) M.mode = 'run';
      }
      const ahead = clearAt(qb.x + K.LANE / 2, qb.y, K.LANE / 2) && clearAt(qb.x + K.LANE, qb.y + M.side, K.LANE / 2), edge = qb.y < K.EDGE || qb.y > CFG.FIELD_W - K.EDGE;
      if ((t - M.t0 > (STYLE === 'SCRAMBLER' ? K.S_RUN_AFTER : K.RUN_AFTER) && ahead) || edge) M.mode = 'run';
    }
    if (M.mode === 'done') return out;
    if (M.mode === 'run') mv = { x: 1, y: M.side * 0.12 };
    if ((M.mode === 'run' || M.mode === 'scr') && TYPEMODE && K.READS && K.READS.DUMP_R && qb.x < los - 0.5 && Math.abs(qb.y - CFG.FIELD_W / 2) > K.READS.DUMP_BOX && !M.dumpTried && !M.tucked) {      /* v1.04: not once he has tucked it: he is going for the yards */      /* v0.77: about to go down behind the line outside the tackle box: throw it away (he decides once) */
      let pu = 99; defs.forEach(function (d) { if (d.mode === 'qbchase' || d.mode === 'pursue' || d.mode === 'rush') pu = Math.min(pu, Math.hypot(d.x - qb.x, d.y - qb.y)); });
      if (pu <= K.READS.DUMP_R) { M.dumpTried = true; if (qrng() < K.READS.DUMP_P) { out.push({ t: 'QBMOVE', x: 0, y: 0 }, { t: 'THROW_AT', x: qb.x + 10, y: qb.y < CFG.FIELD_W / 2 ? -2 : CFG.FIELD_W + 2, kind: 'lob', scheme: 2, junk: true }); P.thrown = true; M.mode = 'done'; M.why = 'AWAY (ON THE RUN)'; return out; } }
    }
    out.push({ t: 'QBMOVE', x: mv.x, y: mv.y });
    return out;
  }
  P.opts = { field: FIELD, runHole: RUNHOLE, brake: BRAKE, oob: OOB, runsObs: RUNSOBS, runPlay: runPlay };
  P.buildPre = buildPre; P.buildTick = buildTick; P.truthOf = truthOf;
  return P;
}
