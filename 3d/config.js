/* config.js - every constant. Each block names the project doc it came from.
   RULES = pixel-pigskin-rules-constants.md (read from index.html v2.18; NEWEST, wins over every other doc).
   Docs: DESIGN = pixel-pigskin-design.md, DEFENSE = pixel-pigskin-defense.md, PLAYBOOK = pixel-pigskin-playbook.md,
   U144 = pixel-pigskin-updates-v144-v153.md, U161/U162/U165/U174/U187 = the update notes of those versions,
   BOT = pixel-pigskin-bot-smart.md, DATA = pixel-pigskin-data-model-draft.md. "mine" = not in the docs, my choice.
   Where an old design doc and a newer update note differ, the NEWER note is used (named below). */
const PC_VERSION = '1.47';

const PHONE_Y0 = (53.3 - 40) / 2;   /* shift from the phone's 0..40 field to the 0..53.3 field */
const CFG = {
  DT: 1 / 60,                       /* fixed step (PC plan rule 1) */
  /* ---- field, yards. x along the field (offense goes +x), y across, 0..53.3. */
  FIELD_LEN: 120, FIELD_W: 53.3,    /* mock-up: 120 x 53.3 */
  LOS: 35,                          /* mine: ball on the offense's 25 (10 end zone + 25) */
  GOAL_X: 110,                      /* mine: ball is dead at the goal line (no scoring in 0.1) */
  MAX_PLAY_T: 25,                   /* RULES whistle: 25 s */
  /* ---- pace. The phone game runs live play at 0.61 of "game seconds" (DESIGN, Game speed v1.28). All speeds
     below are per game second. The CALLER (lab.js) multiplies real time by this; the sim never does. */
  GAME_SPEED: 0.61,

  /* ---- speeds (DESIGN "Defense speed", U144 v1.46, U174 v1.74) */
  WR_SPD_BASE: 7.6, WR_SPD_PER: 0.34, /* receiver speed = 7.6 + .34 * spd */
  TE_SPD_MULT: 0.93,                  /* TE runs at .93 of a WR (PLAYBOOK, tight end v1.34) */
  RB_SPD_BASE: 8, RB_SPD_PER: 0.3,    /* RB = 8 + .3 * run */
  DEF_SPD_BASE: 8, DEF_SPD_PER: 0.34, /* defender top speed (after the catch) = (8 + .34 * def) * DEF_BOOST */
  DEF_BOOST: 1.19, RUN_BOOST: 1.2,    /* RULES 4: DEF_BOOST 1.19 (docs 1.25), RUN_BOOST 1.2 */
  SPD_NOISE: 0.35, DEF_ROLL: [0.95, 1.04], /* RULES 3, 4: receiver +-.35 per snap; defender roll .95 to 1.04 */
  PRE_DEF: 0.95,                      /* RULES 4: until the catch every defender runs at avg WR speed * .95 */
  TRACK_MULT: 1.15, TRACK_DEF: 0.95,  /* RULES 3, 4: receivers go to the ball at spd*1.15; defenders at wrS*1.15*.95 */
  LB_ON_TE: 0.9,                      /* LB covering the TE closes at 90% (U162) */

  /* ---- throwing (U144 v1.46 to v1.50, DESIGN) */
  ARM_BASE: 20, ARM_PER: 2.2,         /* ball speed = (20 + 2.2 * arm) * mult */
  LOB_MULT: 1.265, BULLET_MULT: 1.8,  /* RULES 1; v0.24: lob 1.15 x 1.1 (phone v2.72 PASS_K 1.1: a regular throw flies 10% faster, bullet unchanged) */
  THROW_K: 0.95,                      /* RULES 1: ball speed also x .95 (ballK = 1 at the default .61 pace) */
  MAX_THROW_BASE: 28, MAX_THROW_PER: 3, /* max throw = 28 + 3 * arm */
  BULLET_RANGE: 0.7, BULLET_RING: 0.88, BULLET_PC: 0.06,   /* v0.25 = phone v3.13 (was .12) */
  /* BUL = {rng .7, rad .88, pc .12} (U144 v1.47) */
  MIN_FLIGHT: 0.3,                    /* DESIGN Ball speed */
  ARC_K: 0.1, ARC_C: 1,               /* lob arc height = .1 * distance + 1 (DESIGN) */
  ARC_BULLET_K: 0.03, ARC_BULLET_C: 0.4, /* mine: a bullet is flat */
  FLOAT_FROM: 10, FLOAT_SPAN: 15, FLOAT_SLOW: 0.18, FLOAT_ARC: 0.9, /* U161: deep lobs float, never a bullet */
  SCATTER_BASE: 0.2, SCATTER_PER: 0.06, SCATTER_D0: 30, /* RULES 1: uniform +-(.2 + (10-acc)*.06) * (.5 + d/30) in x and y */

  /* ---- catch ring and catch chance (U144: catchR(); DESIGN Catch chance; U160, U161) */
  RING_BASE: 1.02, RING_ACC: 0.12, RING_MIN: 0.9, RING_MAX: 2.5, /* catchR = clamp(1.02 + .12*acc, .9, 2.5) */
  CATCH_BASE: 0.64,   /* v0.25: +.04 as phone v3.13 (.70 -> .74); the lab keeps its own .10 lower calibration */
  CATCH_MISS: 0.05, CATCH_MISS_FROM: 1.5, /* RULES 2: base .70 (docs .60) */ CATCH_GAP: 0.076, CATCH_REC: 0.04, CATCH_QB: 0.025,
  CATCH_DEPTH_FROM: 22, CATCH_DEPTH: 0.01, CATCH_DEF: 0.015,
  CONTEST_FROM: 2.2, CONTEST_K: 0.04, CONTEST_K_DEEP: 0.07, CONTEST_DEEP: 15, /* U160: -max(0, 2.2 - dd) * .04; v0.25 = phone v3.13: .07 when the ball lands 15+ yd past the line */
  OPEN_DD: 4.5, OPEN_PC: 0.995,       /* U161: wide open (4.5 yd) catches >= 99.5%, a bullet -.12 */
  PC_MIN: 0.10, PC_MAX: 0.98,
  /* ---- interceptions (DEFENSE "Interceptions"; failed-catch chance .14 from U160) */
  LOOSE_R: 1.8, INT_OPEN: 0.80,       /* RULES 2: no receiver in the ring: .80 + .03*(def-5) */
  CONTEST_R: 1.7, CONTEST_EDGE: 0.5, CONTEST_P: 0.32, /* receiver in the ring: .32 + .03*(def-5) + .01*(5-acc) */
  FAIL_R: 1.9, INT_FAIL: 0.12,        /* catch roll fails: .28 + .03*(def-5) + .01*(5-acc) */
  INT_DEF_K: 0.03, INT_QB_K: 0.01,
  OOB_MARGIN: 1.0,                    /* RULES: landing within .8 of the sideline (40-wide units) is out; scaled to 53.3 */

  /* ---- pass rush (DESIGN Pass rush, U144 v1.50, U165 v1.65, U187) */
  RUSH_BASE: 3, RUSH_K: 0.35, RUSH_NOISE: 0.5, RUSH_MIN: 2, RUSH_MAX: 6.5, /* p.T = clamp(3 + .35*(OL - DEF) +- .5, 2, 6.5) */
  CROWD: 1,                           /* v0.11: the crowd factor on the sack clock (home 1.05, away .93 in the phone); 1 = neutral (practice). A game sets it from which side I am. */
  RUSH_SPEED: 0.78,                   /* RULES 5 (.78; v1.65 note said .72). Crowd factor (home 1.05, away .93) left out: neutral field */
  QB_DROP: 3, QB_DROP_T: 0.6,         /* RULES 5: QB stands at LOS - 5 - min(t, .6) * 3 */
  RUSHT: [1.0, 0.9, 0.8, 0.7],        /* v0.25: no longer used for the sack clock (PROT below replaces it) */
  ADV: { DROP_DL: 0.55, BANJO_T: 0.5, SEP: 1.52, SEP_GAP: 1.56, DEEP_AT: 15 },      /* v0.27 ADVANCED (phone df.js): a fake blitz's dropping lineman moves at .55 in zone (v3.25), the banjo re-match at .5 s (v3.07), sepDef keeps defenders 1.52 apart, a zone of depth 15+ is deep for the v3.09 pickup */
  PROT: { free: 0.75, even: 0.85, step: 0.1, max: 1.4 }, PROT_NEAR: 9.5, PROT_SCREEN: 12, /* v0.25 = phone v3.13/v3.15 protT: blockers (5 OL + backs/TE on BLOCK within 9.5 yd, none if one is 12+ wide) minus rushers: <0 .75, 0 .85, else 1+.1*(n-1) up to 1.4 */
         /* by rushers: 4, 5, 6, 7 (DEFENSE); v0.15: LIVE DEFENSE = FULL uses all four (BASIC always rushes 4 = RUSHT[0]) */
  LIVE: { DISGUISE: 0.5, DISG_K: 0.08, DISG_OPP: 0.7, DISG_OPP_K: 0.04 },   /* v0.15 (E4): the phone's disguise: a look differs from the real alignment with chance .5 + .08 * (difficulty - 5), clamped .1 to .92; of those .7 + .04 * (difficulty - 5) show the opposite-high shell (v0.15.1: the phone's real numbers) */
  RUSH_HOLD: 0.35,                    /* BOT: rushers stand still for the first .35 s */
  RUSH_LOCK: 0.7,
  QBM: { SPD: 7.2, ACC: 7, PUMP_T: 0.35, PUMP_SLOW: 0.3, ESC_Y: 3.0, ESC_BACK: 3.0, CHASE_DELAY: 0.5, CHASE_K: 0.92, SACK_R: 1.0, SACK_P: 0.62, RUN_SCATTER: 0.07, POW_T: [0.05, 0.35], POW_SPD: [0.85, 0.3], POW_RNG: [0.65, 0.45] },      /* v0.35 HOLD TO POWER (v0.37: full at 0.4 s, owner): held 0.05 s = 0, 0.4 s = full; speed x .85 to 1.15, range x .65 to 1.10 */      /* v0.33: the QB on the move: 7.2 yd/s; a pump fake .35 s (he slows to 30%); 3 yd to the side or 3 yd deeper than his drop = out of the pocket (the rushers get off their blocks and chase him after .5 s, at 92% of their speed; a sack is a tackle within 1 yd, 62% + .045 x (def - 5)); each yd/s he is moving adds 7% to the throw's scatter */                     /* mine: how far a blocked rusher gets toward the QB before the winner breaks free */

  /* ---- man and zone (DEFENSE, U162, U174) */
  MAN_CUSHION: 7,                     /* DEFENSE: man defenders start 7 yd off */
  MAN_OFF: 1.1, MAN_SPD: 0.95,        /* RULES 4: man defender follows receiver spot +1.1 yd at that receiver's speed * .95 */
  MAN_CATCH: 0.95, MAN_CATCH_D: 4,       /* v0.24 = phone v2.93: more than 4 yd from his aim point he runs spdFull*PRE_DEF (.95) until within 4 (was .85 beyond 2.5 yd from the receiver) */
  MAN_CATCH_T: 1.2,  /* v0.25 = phone v3.13: the catch-up only in the first 1.2 s */
  MAN_DRIVE_X: 7, MAN_DRIVE_VX: 3, MAN_DRIVE_D: 2, MAN_DRIVE_OFF: 0.6, /* v0.25 = phone v3.32: 2+ yd deeper than a short route (< 7 yd out, vx < 3): drive on him at full speed */
  MAN_BLIND: 0.45, MAN_BLIND_X: 12, MAN_UNDER: 0.5, /* v0.25 = phone v3.19: a man defender does not see a throw landing 12+ yd out for .45 s; then breaks at 1.0 (not 1.15) when underneath his man */
  SAFE_LONG: 12, SAFE_MAN: ['c1', 'c2m'], /* v0.25 = phone v3.13/v3.21: no safe moment after a catch 12+ yd out or against man (BASIC MAN, COVER 1 MAN, COVER 2 MAN) */
  MAN_BAIL_VX: 3, MAN_BAIL_LEAD: 0.5, MAN_BAIL_SPD: 0.8,  /* v0.24 = phone v3.01: receiver going downfield (vx > 3) and DB deeper than his aim point: aim max(r.x+1.1, d.x+vx*.5) at .8 x man speed (he bails, never comes forward) */
  PICKUP_LOOK: 1.2,                     /* v0.2: seconds down the RB route used to pick the LB who covers him (0 = RB spot at the snap) */
  REACT: [0.12, 0.38], BACKPEDAL: 2.5, /* RULES 4: delay rnd(.12,.38), backpedals 2.5 yd/s meanwhile */
  ZONE_DELAY: 0.3, ZONE_DROP: 0.7, ZONE_READ_DEEP: 9, ZONE_READ_SHORT: 6, /* DEFENSE knobs */
  ZONE_DEEP_DEPTH: 15, DEEP_OVER: 2.5, DEEP_CLOSE: 0.9, SHORT_CLOSE: 0.65, /* U162 */
  DEEP_CUSHION: 4, DEEP_LEAD: 0.15, DEEP_LOCK_W: 4, DEEP_SCORE_K: 1.5, DEEP_SCORE_CAP: 8, DEEP_WIDE: 3, DEEP_WIDE_X: 10, /* v0.25 = phone v3.32: take the most dangerous receiver (depth + 1.5 x nearest other defender, cap 8; 3 yd wider past 10), no split */ DEEP_DROP_SPD: 8, DEEP_DROP: 0.9, /* v0.24 FULL deep zones = phone v2.68/v2.93/v2.99/v3.01: lock the deepest, up to 4 yd cushion, split two deep routes .6/.4, drop 8 yd/s at .9 */
  SHORT_KEEP: 11, SHORT_ALONE: 5,     /* v0.24 FULL shallow zones = phone v2.99: keep a receiver to depth+11 (was +4) only when no other pass defender is within 5 yd of him */
  SHORT_OFF: 1.0,                     /* mine: shallow zone defender stays 1 yd in front of his man */
  BREAK_NEAR: 10, BREAK_ALSO: 4,      /* DESIGN v1.7, v1.32: nearest within 10 yd of the landing spot, others within 4. v0.24 = phone v2.68: the nearest receiver and defender go at ANY distance (BREAK_NEAR is now only the THROW_AT target pick) */

  /* ---- after the catch: tackling (U162, U160) */
  /* v0.9 THE RUN GAME - every run constant is in this one block (mine unless marked "phone"). Yards, seconds. Rules marked phone are the tackle rule and speeds above (TK_*, RB_SPD_*, DEF_*, RUN_BOOST). */
  RUN: {
    HAND_T: 0.45, MESH: [-4.2, -1.2], APPR: 0.6,      /* the QB hands off no earlier than this (s); the RB goes to this mesh spot (x from the LOS, y from the middle) at APPR x his run speed */
    BLK_SPD: 9.0, ENGAGE: 1.5,             /* blockers (OL, TE, WR) run at this speed to the defender they were given and lock on within this distance */
    DL_READ: [0.10, 0.25], LB_READ: [0.70, 1.05], DB_READ: [0.90, 1.40],   /* seconds before each group starts after the runner (DB backpedals until then) */
    DL_BASE: 1.60, LB_BASE: 1.30, DB_BASE: 1.20, BLK_K: 0.22, BLK_NOISE: 0.50, BLK_MIN: 0.45, BLK_MAX: 3.2,   /* a blocked defender is held base + K * (blocker rating - his rating) +- noise seconds, then he is free */
    BEAT_BASE: 0.18, BEAT_K: 0.04, BEAT_MIN: 0.03, BEAT_MAX: 0.4, BEAT_T: [0.15, 0.35],   /* chance a block is beaten at once = BASE + K x (his rating - blocker's); then he is free after BEAT_T seconds */
    TE_BLK: 5.0, WR_BLK: 3.5,              /* blocking rating of the TE and of the WRs (they have none in the data) */
    PUSH: 0.6, PUSH_MAX: 3.0,              /* a blocked defender is driven back this fast (yd/s), at most this far */
    VY_MAX: 11, ACC: 18, BRAKE: 0.55,      /* steering: sideways speed cap (phone 12), how fast the runner's velocity follows the stick (phone 18), stick back slows him down to 1 - BRAKE */
    JUKE_T: 0.35, JUKE_BOOST: 1.0, JUKE_VY: 4, JUKE_CD: 1.1, JUKE_WIN: 0.5, JUKE_M: [0.7, 0.03, 0.5, 0.8],   /* v0.24 = phone v3.01: no stun, no free pass; for .5 s every tackle try is x clamp(.7-(run-5)*.03, .5, .8); sidestep 2/3 of before (JUKE_VY 6 -> 4, phone 1.5 -> 1.0 yd); cooldown 1.1 */   /* JUKE: burst + sideways kick for JUKE_T */
    LEAD_K: 0.10, LEAD_MAX: 1.0,            /* run defenders aim at where the runner will be: runner velocity x min(LEAD_MAX, LEAD_K x distance / their speed) seconds ahead */
    FUMBLE: 0.012,                         /* phone: 1.2% on a made tackle (a lost fumble = turnover at the spot) */
  },
  /* v0.14 (E3) THE FOUR RUN PLAYS - one block, all mine. Same run game as above; each play changes WHERE the runner starts, WHO blocks WHOM, and how hard / how steady the blocks are.
     blk = [blocker, defender] pairs (OL1..OL5 y -6..+6, TE, WR1..3 / DL1..4 y -8,-2,+2,+8, LB1..3 y -9,0,+6, DB1..4); null = the v0.9 rule (each OL takes the nearest DL, the spare OL and the TE take LBs, each WR the nearest DB).
     mesh = where the RB takes the handoff, [x from the line, y from the middle]; hole = where the play is meant to go (diagram + bot aim), same units. Low y is the TE side.
     blkAdd / wrAdd = added to every blocker's rating / to the WRs' only; noise = x BLK_NOISE (the spread of how long a defender is held); push = x PUSH (how hard the line drives).
     INSIDE (= the v0.9 run exactly): every number neutral; the middle LB is the one man the line leaves free.
     OFF TACKLE: the TE seals the end and the line slides one man over, so the free LB is the one at the hole's edge; a wider hole than inside, the runner has to bend to it.
     OUTSIDE: the line reaches (a loose block: a wide spread of hold times and a lower rating), the TE takes the outside LB, the far end is left free: more losses AND more breakaways.
     DRAW: the QB drops 0.8 s like a pass; the OL pass-sets, the TE and WRs run routes (nobody blocks the DBs) and the RB starts 1.2 yd deeper. Against a pass rush ("rush") the DL are
     held longer and beat blocks less, and the LBs and DBs drop and read late: a big play. Against a run-stopping front ("front", rolled FRONT_P of the time, the player cannot see it) nobody drops: it dies. */
  RUNPLAYS: {
    inside:  { name: 'INSIDE RUN', mesh: null, hole: [3, -2], blk: null, blkAdd: 0, wrAdd: 0, noise: 1.0, push: 1.0,
      how: ['A-B gap, the line drives straight ahead.', 'Short and steady: few losses, few big gains.'] },
    tackle:  { name: 'OFF TACKLE', mesh: [-4.2, -2.4], hole: [3, -8], blkAdd: 0, wrAdd: 0, noise: 1.25, push: 1.0,
      blk: [['TE', 'DL1'], ['OL1', 'DL2'], ['OL2', 'DL3'], ['OL3', 'DL4'], ['OL4', 'LB2'], ['OL5', 'LB3'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],
      how: ['Outside the strong tackle: the TE seals the end, the line slides over.', 'A wider hole than inside, but the runner has to bend to it.'] },
    outside: { name: 'OUTSIDE RUN', mesh: [-4.4, -3.8], hole: [4, -13], blkAdd: -0.9, wrAdd: 0, noise: 3.2, push: 0.7,
      blk: [['TE', 'LB1'], ['OL1', 'DL1'], ['OL2', 'DL2'], ['OL3', 'DL3'], ['OL5', 'LB2'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],
      how: ['To the sideline: the line reaches, the WRs block the DBs, the far end is left free.', 'High variance: more losses and more breakaways.'] },
    draw:    { name: 'DRAW', mesh: [-5.4, -1.2], hole: [3, -4], hand: 0.8, drop: true, blkAdd: 0, wrAdd: 0, noise: 1.0, push: 0.4,
      blk: [['OL1', 'DL1'], ['OL2', 'DL2'], ['OL3', 'DL3'], ['OL4', 'DL4'], ['OL5', 'LB3']],
      FRONT_P: 0.30,                       /* chance the defense is in a run-stopping front on a draw */
      rush: { holdK: 1.40, beatAdd: -0.15, lbDelay: 0.65, dbDelay: 0.50, lbDrop: true },    /* a pass rush: DL held x1.4 as long, -.15 beat chance, LBs read .65 s late and back-pedal, DBs .5 s late */
      front: { holdK: 1.25, beatAdd: -0.06, lbDelay: 0, dbDelay: 0, lbDrop: false },        /* a run-stopping front: nobody drops, nobody is late (the DL are still held a little longer than on a run) */
      how: ['The QB drops back, then hands off; the OL pass-sets, nobody blocks the DBs.', 'Strong against a pass rush (the LBs drop), weak against a run-stopping front.'] },
  },
  RUN_RANDOM_P: 0.30,                      /* v0.14: with the setting RUNS IN RANDOM on, this share of RANDOM calls is a run play (its own stream) */
  TK_BASE: 0.83,     /* v0.24 = phone v2.99 (was .77) */
  TK_LONG: 0.95, TK_LONG_MULT: 0.88, TK_RUNNER: 0.03, TK_EXTRA: 0.10,
  TK_REACH_HEAD: 1.0, TK_REACH_BEHIND: 2.0, TK_EXTRA_R: 1.4, TK_DEF_K: 0.045, /* RULES 7 */
  TK_MIN: 0.3, TK_MAX: 0.99, TK_STUN: [0.45, 0.7], TK_COOL: 1.0, TK_SAFE: 0.25, /* RULES 7: stun, cooldown, safe after catch (fumbles left out) */
  PURSUE_LEAD: 0.3,                   /* mine: tacklers aim .3 s ahead of the runner */

  /* ---- alignments. v0.2: these are the PHONE game's numbers (40 yd wide, FM/BASE in pixel-pigskin-rules-constants.md and
     pixel-pigskin-prompt-defense-cards.md) with y shifted by (53.3 - 40) / 2 so every distance between players is the phone's.
     Offsets from the middle: OL y 14..26 = -6..+6, TE y 11 = -9, RB y 15.5 = -4.5, WR1 5 / WR3 28 / WR2 35 are absolute (+Y0).
     v0.1 had stretched everything by 1.33 (my own spacing), which put zone defenders far from their zones. */
  OL_Y: [-6, -3, 0, 3, 6], OL_X: -1, QB_X: -5, RB: [-5, -4.5], TE: [-1, -9],
  WR1: [-1, 5 + PHONE_Y0], WR2: [-1, 35 + PHONE_Y0], WR3: [-1, 28 + PHONE_Y0],
  DL_X: 1.3, DL_Y: [-8, -2, 2, 8], LB_X: 4.5, LB_Y: [-9, 0, 6],     /* DL y 12/18/22/28, LB y 11/20/26 */
  CB_X: 7, ZCB_X: 6, SS_X: 6, FS_X: 14,                             /* man DBs 7 off (DEFENSE); zone base shell DBs x 6 at y 6/34/30, FS 14 */

  /* ---- route tree depths (PLAYBOOK designer defaults) and shapes (mine, built from the tree) */
  ROUTE_DEF: { FLAT: 10, SLANT: 9, COMEBACK: 14, CURL: 10, OUT: 10, IN: 10, CORNER: 12, POST: 12, GO: 22, HITCH: 6 },
};

/* the plays themselves are data now: src/plays.js (v0.12). CONCEPT_NAMES stays as the v0.1 pair the older tests and bots cycle through. */
const CONCEPT_NAMES = ['SMASH', 'FLOOD'];
const DEFENSE_NAMES = ['MAN', 'ZONE'];

/* one table for every button (INPUT layer only). Standard gamepad layout indexes. */
const INPUT_MAP = {
  pad: { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 },   /* v0.3: LB cycles the throw scheme, RT = trigger throw (scheme 2) / lob (scheme 3) */
  padTargets: [2, 3, 1, 0, 5],     /* target 0..4 = WR1, WR2, WR3, TE, RB  -> X, Y, B, A, RB */
  padGlyphs: ['X', 'Y', 'B', 'A', 'RB'],
  padSnap: 0,                       /* A */
  keySnap: ' ', keyTargets: ['1', '2', '3', '4', '5'], keyReset: 'r', keySettings: 'Escape',
  keyLeft: 'ArrowLeft', keyRight: 'ArrowRight', keyUp: 'ArrowUp', keyDown: 'ArrowDown',
};
/* v0.3 lab settings (all live in the settings panel and are saved in pcLab.settings):
   scheme      1 = face buttons (tap bullet / hold lob), 2 = FREE AIM (left stick moves a ring, RT or A throws), 3 = HYBRID (button locks, stick adjusts the lead, release throws)
   aimSens     scheme 2: how fast the ring moves, a multiplier (1.0 = 25 yd/s at full stick; the default is 1.25 since v0.11.1)
   stickCurve  'squared' (small pushes are slow, full push is full speed) or 'linear'
   aimAssist   scheme 2: yards. Within this distance the ring is pulled toward the nearest receiver's predicted catch spot (0 = off)
   hybridMax   scheme 3: yards. Most the stick can move the aim point away from the auto-lead spot
   camView     'side', 'behind', 'iso' or 'free' (v0.16 / v0.17: the view; RB before the snap or the V key switches it). In the behind view the aim stick follows the screen: up = downfield, right = screen right
   isoZoom     v0.16: ISO view zoom, 1 = the LOS minus 8 yd to the LOS plus 25 yd and the whole width in frame
   isoAngle    v0.16: ISO view, degrees the camera looks down (25 to 45)
   isoCorner   v0.16: ISO view, 'left' or 'right' corner (the camera sits behind the offence on that side)
   isoAim      v0.16: ISO and FREE views: 'SCREEN' (stick up = up the screen) or 'FIELD' (stick up = downfield, left / right = across)
   freeFov     v0.17: FREE view, degrees of view across
   freeCam     v0.17: FREE view, the last camera { yaw, pitch, dist (yd), follow 'FOLLOW'|'FIXED', fx, fy (the fixed look-at point) }, restored when FREE is chosen
   camDist     behind view: yards the camera sits behind the QB
   camHeight   behind view: camera height in yards
   camZoom     behind view: zoom multiplier (1 = about a 70 degree field of view)
   aimStick    'left' or 'right': the stick that aims in schemes 2 and 3
   qLen        v0.8: quarter length in game seconds, 60 / 90 / 150 (read when a game starts)
   diff        v0.8: difficulty 1-10 (5 = the phone's default); k = diff - 5 moves the CPU's drives only (read when a game starts)
   deadzone    existing setting; now applies to the stick in schemes 2 and 3 (radial, and the rest of the stick range is rescaled) */
const PASS_STYLES = ['TAGS', 'PULL', 'BUTTONS'];      /* v1.16 the touch pass styles */
const DEFAULT_SETTINGS = { touch: 'OFF', passStyle: 'TAGS', phoneTest: 'OFF', youPlay: 'OFFENSE', holdTime: 0.25, deadzone: 0.15, speed: 1, routes: true, debug: true, scheme: 1, aimSens: 1.25, stickCurve: 'squared', aimAssist: 1, hybridMax: 2.5, camView: 'side', isoZoom: 1, isoAngle: 32, isoCorner: 'left', isoAim: 'SCREEN', freeFov: 60, freeCam: { yaw: 0, pitch: 28, dist: 36, follow: 'FOLLOW', fx: 60, fy: 26.65 }, camDist: 16, camHeight: 12, camZoom: 0.85, aimStick: 'left', qLen: 90, diff: 5, leagueShift: true, callDefense: true, runsInRandom: false, liveDefense: 'FULL', aiOff: 'OFF', aiSkill: 'real', aiSeed: 1, aiSpeed: 1, aiRead: false, aiBrake: true, aiRunPlay: 'outside', aiOffStyle: 'PASS', cpuDefStyle: 'BALANCED', motion: 'OFF', hash: 'MIDDLE' };      /* v0.19: AI OFFENSE (OFF / WATCH / ASSIST), the brain's skill preset and seed, the WATCH speed (1, 2, 4), the read-vs-truth readout */
const SCHEME_NAMES = { 1: 'FACE BUTTONS', 2: 'FREE AIM', 3: 'HYBRID' };
const PC_AIM = {
  ASSIST_PULL: 0.7,        /* scheme 2: share of the way to the receiver's spot the ring is pulled when the ring is on top of it, falling to 0 at the assist distance (mine) */
  TRIGGER_DOWN: 0.6,       /* scheme 2: trigger counts as pressed above this value (same as buttons) */
  TRIGGER_LOB: 0.5,
  HYB_RATE: 1.2,      /* v0.39: scheme 3 LT + stick: the aim moves at most 1.2 x full stick a second (full 2.5 yd in about .8 s), so small nudges stay small */
  TAP_MAX: 0.15, DBL_TAP: 0.25,      /* v0.33: a button tapped for under .15 s waits .25 s for a second tap (= pump fake) before it throws */        /* scheme 3: trigger pulled past half at release = LOB (the brief) */
  CURSOR_SPEED: 25,        /* scheme 2: yd/s the ring moves at full stick and aimSens 1.0 (the old AIM SPEED default) */
  START_BACK: 1,           /* scheme 2: the ring starts this many yards behind the line, level with the QB (mine) */
};
/* v0.7 behind camera (camera.js) */
const PC_CAM = {
  DIST: 16, HEIGHT: 12,   /* defaults of camDist, camHeight (yards); picked by looking at SMASH and FLOOD from behind */
  HFOV: 70,               /* degrees of view across at zoom 1 (mine) */
  LOOK_AHEAD: 14,         /* the camera is tilted to look at the ground this many yards ahead of the QB (mine) */
  HORIZON: 0.5,           /* where the middle of the view sits on the canvas, share of its height (mine) */
  NEAR: 0.8,              /* yards: nearer than this to the lens a point is hidden */
  FOLLOW_X: 2.5, FOLLOW_Y: 2.0,   /* how quickly the camera follows the QB (per second) (mine) */
  BALL_PULL: 0.35,        /* once the ball is thrown the camera drifts this share of the way toward it */
  LAT_MIN: 10,            /* the camera stays at least this far from the sidelines (yards) */
};
/* v0.16 / v0.17: the ISO and FREE cameras (camera.js, makeGenCamera). Drawing and input mapping only; none of it reaches the sim. */
const PC_CAM2 = {
  NEAR: 0.6,                         /* yards: nearer than this to the lens a point is hidden (perspective only) */
  ISO_HALF_LEN: 16.5, ISO_AHEAD: 8.5, /* ISO frames the LOS minus 8 yd to the LOS plus 25 yd: half of that length, and how far past the LOS its middle is (mine) */
  ISO_TOP: 3.2,                      /* yards of height the fit allows for (the glyph over a receiver's head) */
  ISO_FOLLOW: 3.5, ISO_FIELD_MAX: 104, ISO_BALL_AHEAD: 4,   /* how quickly ISO follows the action (per second), the furthest it looks downfield, how far past the ball it looks */
  ISO_FIT_X: 0.96, ISO_USABLE_Y: 100, ISO_TOP_BAR: 38, /* the fit uses 96% of the canvas width and the canvas height minus this (the bars); the top bar takes 38 px */
  PITCH_MIN: 8, PITCH_MAX: 85,       /* FREE: degrees the camera may look down */
  DIST_MIN: 5, DIST_MAX: 90, EYE_MIN: 1.2,   /* FREE: yards from the look-at point; the eye is never lower than EYE_MIN above the grass */
  FREE_FOLLOW: 3.0, FREE_AHEAD: 9,   /* FOLLOW: smoothing (per second) and how far ahead of the QB it looks while the ball is held */
  FREE_DEF: { yaw: 0, pitch: 28, dist: 36 }, FOV_DEF: 60,
  ORBIT_DEG_PX: 0.3, ORBIT_RATE: 150, PITCH_RATE: 100, ZOOM_RATE: 1.1, KEY_ORBIT: 90, KEY_ZOOM: 1.1,   /* mouse degrees per canvas pixel; stick / key rates (degrees per second; e-folds per second) */
  WHEEL_K: 0.0012,                   /* wheel: distance x exp(deltaY * WHEEL_K) */
  LOOK_MARGIN: 10,                   /* the look-at point may be this far outside the field */
};
const SETTINGS_KEY = 'pcLab.settings';
const PADPICK_KEY = 'pcLab.padpick';  /* id of the pad the owner pinned in the test view */
const PADMAP_KEY = 'pcLab.padmap';   /* { [pad.id]: { A:{k,i,..}, X:.. } } written by the guided remap */


/* v0.19: AI OFFENSE (the page side of the brain adapter). WAIT = real seconds the AI waits before it acts at a box or at the line (pace only, never touches the game); PAUSE / NOTE_S = the short pause and the plain note when control changes hands. */
const PC_AI = { MODES: ['OFF', 'WATCH', 'ASSIST'], SKILLS: ['casual', 'default', 'strong', 'bomber', 'tester', 'lab', 'mid', 'real'], RUNPLAYS: ['inside', 'tackle', 'outside', 'draw'], SPEEDS: [1, 2, 4], SEEDS: [1, 2, 3, 5, 7, 11, 21, 42, 99, 123, 1000], WAIT: 0.8, PAUSE: 0.9, NOTE_S: 1.8 };

/* ---- v0.28 STAGE 0 OF THE REALISM WORK: the SIM numbers (owner, Dec 16 2026: "a different level of realism ... more accurate
   size of field and players on the field and speed of players"). The lab is now the realistic game; the phone keeps its own engine.
   SETTINGS > REALISM: SIM (default) or ARCADE (= the numbers above, unchanged, for comparing). Only numbers change here, no behaviour.
   Real-world marks used (yards per second): fastest NFL ball carriers about 10.5; a receiver on a route about 8 to 9.5; DBs as fast as
   receivers; LBs a little slower; DL slower again; linemen blocking downfield about 7.5. A thrown ball about 23 to 33 yd/s (a touch
   pass to a hard throw). A player about 2 yd tall and about 0.7 yd across the shoulders. Everything at REAL TIME (pace 1.0, was .61). */
const SIM_OVR = {
  GAME_SPEED: 1.0,                                      /* real time (ARCADE .61) */
  WR_SPD_BASE: 8.0, WR_SPD_PER: 0.25,                   /* WR: rating 1 = 8.25, 5 = 9.25, 10 = 10.5 yd/s (ARCADE 7.6 + .34 r) */
  RB_SPD_BASE: 8.2, RB_SPD_PER: 0.22, RUN_BOOST: 1.0,   /* RB: 5 = 9.3, 10 = 10.4; no extra carrier boost (ARCADE x1.2) */
  DEF_SPD_BASE: 8.0, DEF_SPD_PER: 0.25, DEF_BOOST: 1.0, /* defenders the same top speed as receivers at equal ratings (ARCADE x1.19) */
  DEF_POS: { DB: 1.0, LB: 0.97, DL: 0.9 },              /* by position: a DB as fast as a WR, LB 97%, DL 90% (ARCADE: all 100%) */
  TRACK_MULT: 1.0, TRACK_DEF: 1.0,                      /* nobody gets a burst when the ball is in the air (ARCADE 1.15 / .95) */
  ARM_BASE: 21, ARM_PER: 0.8, THROW_K: 1.0,             /* base 25 yd/s at arm 5, 29 at arm 10 */
  LOB_MULT: 1.0, BULLET_MULT: 1.3,                      /* v0.35 (owner: arm too weak): regular throw 25 (arm 5) to 29 (arm 10); bullet 32.5 to 37.7 yd/s (ARCADE lob 37, bullet 53 at arm 5) */
  MAX_THROW_BASE: 38,                                   /* v0.35: longest throw 38 + 3 x arm: 53 yd at arm 5, 68 at arm 10 (ARCADE 43 / 58) */
  OL_Y: [-3.5, -1.75, 0, 1.75, 3.5],                   /* the phone's tight line (v4.29 #76, OL_SP 1.75): 7 yd tackle to tackle (ARCADE 3 yd apart, 12 wide) */
  DL_Y: [-5.6, -1.4, 1.4, 5.6], DL_K: 0.70,             /* the phone's DL squeeze (v4.36, DL_K .70): the 4-man front at .70 of the old spots, and any scheme's linemen pulled in by .70 */
  BODY: {                                               /* v0.28 STAGE 1, the body model (sim.js bodyMove / routeSpeed). ARCADE has none. */
    A0: 9, A_PER: 0.2, A_K: 0.75,                       /* acceleration off the mark: 9 yd/s2 at rating 5 (+.2 a point), falling off to 25% near top speed: 10 yd in about 1.8 s */
    POS: { OL: 0.75, DL: 0.85, LB: 0.95, DB: 1.0, WR: 1.0, TE: 0.9, RB: 1.05, QB: 0.9 },
    BRAKE: 12,                                          /* yd/s2 of braking (into a cut, at a spot) */
    TECH: { OFF_ADD: 2, OFF_OVER: 2 },
    HASH: { BD: 3.08, EDGE: 4, GAP: 1.5, GAME: 1, PASS_STRONG: 0 },      /* v1.44 NFL hashes (bulletin #318): the ball is snapped up to BD yd either side of the middle (hashes 18 ft 6 in apart = 3.08 yd each side); from a hash the short-side receivers stay EDGE yd off the sideline (JUDGMENT), GAP yd apart (the phone's rule). GAME 0: games don't carry the spot yet: every run play goes to the same side (-y), so the ball drifts to that hash and runs go into the short side (150 AI games with GAME 1: 4.04 yd a carry from the left hash, 5.46 from the middle, 4.58 from the right; 4.42 overall vs 4.78). Turn on once run plays can go either way (v1.45: GAME 1). PASS_STRONG (v1.46): flip a pass play so its strength faces the wide side; tried in 200 AI games and it did slightly worse (passes from a hash 6.61 / 6.48 yd vs 6.77 / 6.64 without), so 0 */
    ROUTES: { HITCH: { MIN: 7.5, BACK: 1 } },      /* v1.42 NFL-shaped short routes (sim.js routePts): HITCH = at least MIN yd deep, comes back BACK; SLANT = a STEM-yd stem before the break (was 2; tried STEM 3.5: no better, so not set). Set from the v1.41 route check (NFL Next Gen Stats: hitch air 7.7 yd, slant 6.0) */
    AUD: { ON: 1, HOT: { LIST: ['SLANT', 'FLAT', 'HITCH', 'OUT', 'CURL', 'GO'], DEPTH: { SLANT: 7, FLAT: 6, HITCH: 6, OUT: 10, CURL: 12, GO: 22 } } },      /* v1.39 audibles and hot routes (SIM): HOT = the routes a receiver can be switched to at the line (sim.js hotRoute); the audible keeps the defense (game.js) */
    MOTION: { ON: 1, MIN_DY: 3, TRAIL: 0, MOVE_T: 0.1, BUST: [0.12, 0.03], BUST_MAX: 0.25, BUST_T: 0.35, ZSLIDE: 1.5, ACROSS: {}, SHORT: { DY: 5 }, JET: { X: -2, PAST: 0.5, V: 0.85, FLAT_X: 1.5, DEF_X: 1.5, LAG: 0.8, DEF_V: 7.5, REACT: 0.05, ZLAG: 1 }, ORBIT: { BACK: 1.8, PAST: 0.5, V: 0.75, DEF_X: 2.5, LAG: 1.2, DEF_V: 6.5, ZLAG: 0.7 }, STACK: { BACK: 1.2, IN: 0.6, DEF_X: 3 }, BUMP: { P: 0.3, T: 0.15, KINDS: ['ACROSS', 'SHORT', 'STACK'] },
      AUTO: { short: { JET: 0.25, ORBIT: 0.2, ACROSS: 0.1 }, mid: { STACK: 0.35, SHORT: 0.05 }, deep: { SHORT: 0.05 } } },      /* v1.38: BUMP = a man defense switches instead of traveling on a set motion (JUDGMENT: 30% of the time, a 0.15 s cost on that side; the tell lies); AUTO = the AI's motion by the call's depth (JUDGMENT shares, from the v1.35-37 measures: orbit/jet help short passes, stack the middle; the rest is no motion; re-set from 200 AI games by depth: short none 3.9 / jet 6.3 / orbit 4.7 / across 4.7, mid none 7.0 / stack 7.4 / across 6.1, deep none 7.3 / across 6.9) */      /* v1.35 pre-snap motion (sim.js motionSet; JUDGMENT numbers): asked for per play (setup opts.motion), never on its own */      /* v1.31 press or off coverage, called by the coordinator (live.tech; sim.js): off = man corners start 2 yd deeper than their usual 7 */
    DC: { EV: { ON: 1, TECH: { c1: ['press', 'off'], c2m: ['press', 'off'], b1: ['press'], c0: ['off'] }, STYLE: 'BALANCED', STYLE_BIAS: { BALANCED: {}, AGGRESSIVE: { press: 0.6, blitz: 0.6, off: -0.6 }, SOFT: { off: 0.8, twoDeep: 0.6, blitz: -0.6, press: -0.4 } },      /* v1.31 (owner, Dec 20 2026: 'different styles of defense ... sometimes press ... mix it up, so one thing doesn't always work'): TECH = the man defenses he can also call with every corner pressed or played off (each its own measured MAT row, 'c1|press'); STYLE (lab setting CPU DEFENSE STYLE; createGame dcStyle) leans his pick by these yards: AGGRESSIVE presses and blitzes more, SOFT plays off and two deep (judgment) */
          REPEAT: 3, REPEAT_N0: 4, REPEAT_DECAY: 0.9,      /* v1.31: he does not want to be predictable: a call costs REPEAT yd x its share of his recent calls (the last 10 or so snaps), so whatever he leans on he moves off, and one look never shuts an offense down for long (judgment) */
          TEMP_Y: 0.6, FD: 4, MIX: { short: 0.5, mid: 0.3, deep: 0.2 }, GE: [1, 2, 3, 5, 7, 10, 15],      /* v1.30 THE COORDINATOR PICKS BY EXPECTED YARDS (owner, Dec 20 2026: step 4 of the decision plan; game.js dcPick): for each defense, what it gives up against what this offense does here: MAT[defense][run|short|mid|deep] = [average yards (a pick -15), share gaining 1, 2, 3, 5, 7, 10, 15+ yd], measured with the AI offense (tools/realism/dcmatrix.js, 400 plays a cell, 1st-and-10 at the 35); his own book of the offense (how often it runs here, its mix of short/middle/deep passes from MIX on, how much better than normal it does at each) weights them; a play that moves the sticks counts FD yd more; TEMP_Y yd of unpredictability (a Gumbel draw) so he still mixes it up */
          /* v1.47: MAT re-measured on the v1.46 engine (dcmatrix 400 a cell, 14 defenses + 6 press/off) and averaged with the old table (less noise); 200 unseen AI games: the offense 6.86 -> 6.79 net a dropback, 27.3 -> 27.0 points */
          MAT: {c1: {run: [5.17,0.917,0.811,0.676,0.477,0.286,0.11,0.013],short: [4.79,0.807,0.788,0.728,0.544,0.216,0.032,0.01],mid: [8.03,0.649,0.642,0.637,0.561,0.465,0.319,0.136],deep: [10.52,0.649,0.641,0.633,0.593,0.52,0.372,0.247]},c3: {run: [4.95,0.885,0.743,0.571,0.438,0.326,0.129,0.013],short: [3.72,0.584,0.57,0.55,0.436,0.266,0.135,0.025],mid: [7.13,0.601,0.599,0.587,0.532,0.463,0.326,0.092],deep: [7.5,0.64,0.627,0.599,0.538,0.459,0.314,0.155]},t2: {run: [5.6,0.919,0.843,0.716,0.504,0.244,0.104,0.035],short: [3.25,0.531,0.521,0.481,0.333,0.163,0.1,0.053],mid: [5.35,0.54,0.525,0.512,0.47,0.414,0.307,0.119],deep: [6.14,0.611,0.593,0.569,0.491,0.421,0.313,0.116]},c4: {run: [4.97,0.89,0.821,0.685,0.473,0.18,0.065,0.022],short: [3.34,0.623,0.597,0.551,0.389,0.197,0.045,0.021],mid: [6.31,0.611,0.604,0.591,0.528,0.432,0.328,0.08],deep: [7.1,0.661,0.66,0.641,0.59,0.498,0.378,0.144]},c0: {run: [4.02,0.728,0.603,0.482,0.172,0.068,0.033,0.03],short: [5.51,0.706,0.665,0.621,0.454,0.285,0.103,0.041],mid: [9.98,0.651,0.651,0.65,0.633,0.555,0.438,0.208],deep: [13.05,0.631,0.627,0.627,0.609,0.568,0.451,0.288]},c2: {run: [5.74,0.9,0.796,0.667,0.471,0.26,0.099,0.04],short: [2.34,0.443,0.427,0.399,0.231,0.114,0.061,0.029],mid: [4.17,0.479,0.461,0.445,0.362,0.308,0.233,0.076],deep: [7,0.604,0.597,0.584,0.496,0.425,0.335,0.18]},c2m: {run: [4.85,0.874,0.774,0.646,0.418,0.216,0.073,0.02],short: [6.73,0.837,0.834,0.821,0.71,0.394,0.17,0.076],mid: [5.78,0.611,0.597,0.589,0.544,0.454,0.267,0.065],deep: [4.75,0.526,0.514,0.498,0.454,0.375,0.242,0.106]},c6: {run: [5.33,0.915,0.837,0.724,0.52,0.246,0.064,0.027],short: [2.22,0.512,0.483,0.443,0.289,0.133,0.042,0.011],mid: [4.65,0.514,0.501,0.488,0.441,0.367,0.293,0.077],deep: [7.88,0.649,0.645,0.641,0.574,0.486,0.375,0.177]},pv: {run: [6.17,0.897,0.809,0.702,0.574,0.343,0.171,0.043],short: [4.24,0.656,0.633,0.589,0.454,0.282,0.141,0.018],mid: [6.48,0.584,0.579,0.57,0.506,0.456,0.339,0.129],deep: [7.16,0.65,0.647,0.636,0.587,0.492,0.402,0.113]},b1: {run: [4.59,0.857,0.713,0.581,0.386,0.272,0.073,0.013],short: [5.64,0.805,0.776,0.733,0.57,0.318,0.09,0.03],mid: [9.98,0.749,0.748,0.746,0.718,0.653,0.459,0.174],deep: [9.27,0.643,0.643,0.643,0.601,0.534,0.37,0.218]},fz: {run: [4.91,0.882,0.761,0.618,0.432,0.2,0.098,0.012],short: [5.92,0.685,0.669,0.659,0.552,0.439,0.268,0.059],mid: [8.73,0.655,0.649,0.641,0.607,0.536,0.395,0.148],deep: [9.03,0.693,0.684,0.676,0.623,0.548,0.394,0.182]},six: {run: [4.1,0.81,0.696,0.512,0.31,0.188,0.099,0.019],short: [5.45,0.811,0.79,0.766,0.589,0.28,0.051,0.024],mid: [8.74,0.702,0.702,0.702,0.663,0.558,0.4,0.154],deep: [9.8,0.661,0.661,0.661,0.627,0.565,0.393,0.213]},sb: {run: [4.58,0.879,0.7,0.532,0.301,0.207,0.123,0.02],short: [3.73,0.615,0.55,0.517,0.358,0.248,0.142,0.032],mid: [6.44,0.577,0.573,0.548,0.501,0.45,0.314,0.089],deep: [7.68,0.639,0.608,0.575,0.511,0.447,0.338,0.156]},bear: {run: [4.36,0.708,0.512,0.367,0.297,0.237,0.1,0.052],short: [6.62,0.821,0.806,0.764,0.541,0.281,0.087,0.038],mid: [10.14,0.726,0.726,0.726,0.686,0.597,0.366,0.182],deep: [11.91,0.641,0.641,0.639,0.611,0.528,0.357,0.242]},"c1|press": {run: [5.17,0.917,0.811,0.676,0.477,0.286,0.11,0.013],short: [3.31,0.597,0.525,0.458,0.305,0.14,0.046,0.024],mid: [6.04,0.514,0.504,0.491,0.423,0.382,0.315,0.147],deep: [10.27,0.61,0.598,0.585,0.527,0.475,0.367,0.277]},"c1|off": {run: [5,0.895,0.794,0.661,0.466,0.275,0.119,0.006],short: [5.76,0.837,0.831,0.816,0.653,0.338,0.079,0.011],mid: [9.81,0.793,0.782,0.778,0.729,0.669,0.492,0.158],deep: [10.75,0.698,0.694,0.69,0.662,0.607,0.504,0.276]},"c2m|press": {run: [5.29,0.9,0.802,0.688,0.461,0.237,0.087,0.025],short: [5.46,0.692,0.655,0.6,0.475,0.3,0.173,0.079],mid: [3.78,0.48,0.445,0.418,0.341,0.304,0.235,0.036],deep: [5.08,0.497,0.487,0.47,0.427,0.358,0.269,0.119]},"c2m|off": {run: [4.98,0.889,0.797,0.665,0.436,0.236,0.071,0.024],short: [7.25,0.86,0.859,0.857,0.806,0.5,0.163,0.069],mid: [7.49,0.718,0.709,0.705,0.661,0.605,0.438,0.063],deep: [5.87,0.567,0.564,0.559,0.514,0.475,0.351,0.116]},"b1|press": {run: [4.43,0.831,0.692,0.542,0.365,0.262,0.082,0.013],short: [4.9,0.666,0.573,0.527,0.379,0.248,0.137,0.053],mid: [8.84,0.62,0.611,0.604,0.557,0.504,0.424,0.214],deep: [10.63,0.625,0.617,0.614,0.544,0.486,0.411,0.266]},"c0|off": {run: [4.34,0.748,0.621,0.492,0.199,0.089,0.044,0.033],short: [7.58,0.877,0.876,0.871,0.784,0.533,0.137,0.029],mid: [10.69,0.796,0.796,0.796,0.78,0.724,0.524,0.182],deep: [11.17,0.71,0.71,0.71,0.693,0.649,0.502,0.246]}} },
          HOT_PASS: { ON: 1, N: 3, YDS: 7, SHARE: 0.25, P: 0.7, N0: 2 },      /* v1.21: a pass concept called 3+ times for 7+ yd a play, and at least a quarter of his last 8 calls, makes the coordinator call (70% of the time) the defense with the lowest expected yards against it (each scheme starts at the concept's average, 2 plays' weight) (judgment, not tuned) */
          ON: 1, SPY_P: 0.35, SPY_HOT: 5, N0: 4, RUN_PRIOR: { S: 0.6, F: 0.5, M: 0.4, L: 0.2 }, YDS: { run: 4.3, short: 4.5, mid: 7, deep: 9 }, HOT_N: 3, HOT_YDS: 6, HOT_K: 1.4,
      W_RUN: 1.0, W_DEEP: 1.0, W_SHORT: 0.35, PREVENT: 3, GOAL_K: 0.5, TEMP: 0.9 },      /* v0.96 (game.js dcPick): THE CPU DEFENSIVE COORDINATOR in a game. N0: how many plays of a normal team he assumes before he trusts his book; RUN_PRIOR: how often a normal team runs on short (3 or less), medium and long yardage; YDS: a normal gain for a run and a short, middle and deep pass; a run play gaining HOT_YDS+ over HOT_N tries makes him HOT_K x as worried about runs; the W_ weights turn worry into a lean toward rushers and few deep safeties (runs), deep safeties (deep passes) or zone defenders (short passes); TEMP: his noise (higher = harder to read) */
    FRONTS: {      /* v0.95: TE_STRONG: against a 2x2 the called defense takes the TE's side as its strength (plays.js liveCtx; passes too). CALLED: a run lines up in the called defense (sim.js setup / setupRun) and each man gets his run job from where he stands (BOX_W: a backer or DB within 8 yd deep and 7 yd of the ball is a front man); without a called defense the fronts below are used. v0.91 (ON from v0.93): the run fronts (sim.js setupRun): the share of each, and where the 4 linemen and 3 backers line up (yd past the line, yd across with the TE's side negative). WIDE is the old front. A safety comes down to 7.5 yd, 3 yd to the TE side, on 35% of runs (8 in the box) */
      ON: 1, CALLED: 1, TE_STRONG: 1, BOX_W: 7, BOX_LB: 11, NONE: 6, LINE_FIRST: -1, COVER_BEST: 1, COVER_NONE: 4, PULL_FRONT: 1, EDGE: 1, DRAW_ZONE: 1, PULL_NO_REACH: 1, COVER: 1.5, IZ_ADD: 0.1, IZ_RND: 0.6, P: { wide: 0.25, over: 0.3, under: 0.3, bear: 0.15 }, SAFETY_P: 0.35, SAFETY: [7.5, -3],
      SET: {
        wide: { dl: [[1.3, -5.6], [1.3, -1.4], [1.3, 1.4], [1.3, 5.6]], lb: [[4.5, -9], [4.5, 0], [4.5, 6]] },
        over: { dl: [[1.3, -4.3], [1.3, -2.3], [1.3, 0.5], [1.3, 4.3]], lb: [[4.5, -6.5], [4.5, -1.5], [4.5, 3.5]] },      /* 5-tech and 3-tech to the TE, 1-tech and 5-tech away; the Sam over the TE */
        under: { dl: [[1.3, -5.8], [1.3, -0.6], [1.3, 2.4], [1.3, 4.6]], lb: [[1.3, -6.8], [4.5, 0.5], [4.5, 4.5]] },      /* the line shifted away; the Sam on the line outside the TE */
        bear: { dl: [[1.3, -4.3], [1.3, -2.1], [1.3, 0], [1.3, 2.1]], lb: [[1.5, -6.8], [4.5, -2.0], [1.5, 4.6]] },      /* both guards and the center covered; a backer on the line at each end */
      },
    },
    FITS: { ON: 1, LB_ON: 0, LB_OUT: 0, BOX: 3, BACKSIDE: 0, PULL_KEY: 0, TRAP_READ: 0, TRAP_K: 0.08, TRAP_X: 0.2, TRAP_W: 2.0, DECLARE_X: 1, NEAR: 2, MAX_T: 2.0, DL_X: -0.8, DL_W: 1.0, LB_X: 1.5, LB_W: 3.0 },      /* v0.94: LB_ON stays 0. FILL THEN CHASE is built (BOX, used only with LB_ON): it fixed the backers' pursuit (OUTSIDE and TOSS back to their v0.93 numbers) but didn't touch TRAP and sent OUTSIDE ZONE against WIDE from 6.4 to 8.4, so it stays off. TRAP_READ (the trapped lineman reads it and squeezes instead of penetrating, TRAP_K a rating point, sits TRAP_X past the line, closes up to TRAP_W across): tried and off, it made TRAP better (6.9). In detail: a backer leaves his gap once the back heads out past the tackle box (BOX: 3 yd from the middle, still moving out) and runs his pursuit angle; LB_OUT (leave when the ball is that far beyond his slide) and BACKSIDE (the far backer stays home) tried and off; PULL_KEY (backers read a pulling guard sooner) tried and off: it fixed TRAP only by wrecking COUNTER. v0.91 (ON from v0.93 for the linemen; LB_ON: 1 for the backers too, off: they stopped pursuing outside runs): GAP FITS on runs (sim.js defStep): until the back is 1 yd past the line or within 2 yd (at most 2 s), a free lineman attacks his gap (.8 yd into the backfield, within 1 yd across of where he lined up) and a free backer (or a safety in the box) fills downhill to 1.5 yd past the line, sliding with the back up to 3 yd (one gap and a bit); the contain men keep contain */
    RUNREAD: { DL: [0.10, 0.25], LB: [0.40, 0.65], DB_MAN: [0.55, 0.85], DB_DEEP: [0.70, 1.00], DEF_K: 0.02,
      LB_FLOW: 0, FLOW_DEPTH: 1.5, FLOW_X: 1, FLOW_NEAR: 3, PLAYSIDE: 0, PULL: 4, PULL_X: 1, PULL_SPD: 6.5, PULL_A: 14, REACH_K: 0.25, REACH_MAX: 5, MOVE: 1, REBLOCK: 0, REBLOCK_R: 2, REBLOCK_LEV: 0.7, QB_FAKE: 0.9, QB_FAKE_V: 5, QB_DRIFT_V: 3, DRAW_SELL: 0.05, DRAW_RUSH: 1, QBDRAW_W: 2.0, QBDRAW_DROP: 7, QBDRAW_READ: 0.5, LANE_COST: 0.5, LANE_HOLE: 0.4,      /* v0.85: LANE_COST / LANE_HOLE: sim.info.runRead(), the back's lane read for the AI and the bots (cost a yd across, and a yd off the hole); not in use by the AI yet (see the v0.85 notes) */
           /* v0.83: PULL: a lineman whose linebacker is over 4 yd across pulls along 1 yd behind the line (opening his hips: up to 6.5 yd/s, building at 14 yd/s2; v0.83 6 and 10) until level with him, then turns up on him. REACH_K: a defender lined up outside his blocker, toward the hole, starts the contest .25 a yd ahead (a reach block on a man outside you is hard) (LB_FLOW, PLAYSIDE: tried and off; see the v0.83 notes). v0.86: INSIDE is inside zone: PLAYS.inside.playside: the blockers given a linebacker take the ones nearest the hole (the backside one goes free); COMBO_LB: 0a lineman doubling the down lineman comes off onto his linebacker when the backer comes within 4 yd of him (not after a fixed .6 s). v0.84 (#275, nobody stands around): MOVE: a receiver given no block runs with the play like a blocker whose man got off him (toward the defender nearest the ball). REBLOCK (picking up a new man and blocking him again) is in but off: it took away nearly every loss and sent outside runs to 8 yd a carry. DRAW_SELL: on a DRAW the defensive linemen rush the passer until .05 s after the handoff (they get no early win against the pass-set) (no shedding, not in the back's lane). QB_FAKE: after the handoff the QB runs a .9 s bootleg fake away from the run at 5 yd/s, then drifts after the play at 3 yd/s */
      GEO: { ON: 0, DOWN_K: 0.25, DOWN_MAX: 3, TRAVEL0: 1.5, TRAVEL_K: 0.12 },      /* v0.92 (OFF: with the fronts on it lowered every run alike and did not narrow the swings between fronts): block difficulty by the geometry at contact (sim.js geoFit): a down block (the man on the far side of the blocker from the hole) starts .25 a yd ahead for the blocker (at most 3 yd); a blocker who came over 1.5 yd to get there starts .12 a yd behind */
      IZ_COMBO_ADD: 0.4, IZ_COMBO_RND: 0.6, IZ_TAKE_LEV: 0, IZ_TAKE_P: 0.15, IZ_TAKE_WIN: 1.5, PLAYS: { inside: { playside: 1 }, tackle: { hand: 0.75, blk: [['TE', 'DL1'], ['OL1', 'DL2'], ['OL2', 'DL3'], ['OL3', 'DL4'], ['OL4', 'LB1'], ['OL5', 'LB2'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']] } } },      /* v0.83: OFF TACKLE as POWER: the playside blocks down, the backside guard (OL4) pulls to the playside linebacker, the backside tackle climbs to the middle one, the backside linebacker is left; the handoff comes at .75 s (was .45; .6 in v0.83) so the puller is there first. Before, OL4 and OL5 climbed to LB2 and LB3 on their own side and the playside linebacker was free on every snap */      /* v0.78: run defenders start on a read, not a timer (before: LBs stood 0.70-1.05 s, DBs backpedalled 0.90-1.40 s, whatever the play). A lineman feels his blocker fire out (.10-.25 s); a linebacker reads the guards and the backfield flow (.25-.45 s, the read step); a corner in man reads his receiver turn into a block (.45-.70 s); a deep defender reads the line and the backfield (.55-.85 s); .02 s quicker per rating point over 5. A DRAW's fake still holds the LBs and DBs (its own delays on top) */
           /* v0.86 INSIDE as real INSIDE ZONE (PLAYS.inside.playside): the lineman nearest the linebacker over the hole (the center or a guard) takes him; whoever had him takes that lineman's down man. The climber doubles the down man first, IZ_COMBO_ADD s past COMBO_T plus up to IZ_COMBO_RND s more (drawn each run: a late climb lets the backer fill the hole). The man taking over the down man from the next spot starts IZ_TAKE_LEV behind, and on IZ_TAKE_P of runs the down man beats him at once (IZ_TAKE_WIN leverage). Tried and dropped: the climb ending when the backer comes within 2.5–4 yd (no effect); the unblocked backside backer filling the backside A gap (lined up 6 yd from the hole, he never got there in time; no effect) */
    TURN_UP: 2,      /* v0.75 (SIM): a route that keeps going toward the sideline after its last point (a flat, an out) turns up the field 2 yd from the line, the rest of his run goes upfield. Before, he ran in place against the line (stuck at 1 yd, his speed still pointing out of bounds) and could not get back to a ball led 2.5 yd inside */
    JUNK: 1,      /* v1.25: a throw-away (THROW_AT with junk: into the ground at a man's feet, or out of bounds) is uncatchable: before, a defender near the spot picked off 1 in 6 balls thrown at a man's feet */
    PLANT: { ANG: 2.0, BRAKE: 20, PIVOT: 3.0 },      /* v1.23: a cover man whose target swings 2+ rad behind him (his man stopped and came back) plants: brakes at 20 yd/s2 and turns at up to 3 yd/s (judgment: a DB's plant-and-drive) */
    TURN_W0: 14, TURN_V: 3, PIVOT: 1.2,                 /* turn rate: 14 rad/s standing, 3.2 at 10 yd/s; under 1.2 yd/s he faces anywhere */
    CUT_FROM: 0.5, CUT_MIN: 0.3, CUT_K: 0.4,            /* off his heading by more than .5 rad he brakes to cos(angle) of his speed; a route break: 1 - .4 x angle, at least .3 (a 90-degree break at 37%) */
    HAND_V: 0.45,                                       /* a run: the RB has the ball at 45% of his speed at the handoff (the steps into the mesh) */
    OL_CHASE: 6.5,                                      /* v0.34: a lineman whose man got by him keeps moving toward the play at 6.5 yd/s */
    STUN_BRAKE: 8,                                      /* after a missed tackle he slows at 8 yd/s2 while he recovers */
    INT_CAP: 2.5,
    BACK: { STOP: 0.6, BACK: 0.8 },      /* v0.39: carrier, stick back: stopped at 60% back, past that he turns and runs backwards (up to 80% of his speed) */
    TACKLE: {      /* v0.49 tackling physics (weights in lb) */
      MASS: { QB: 225, RB: 215, WR: 200, TE: 250, OL: 315, DL: 290, LB: 240, DB: 195 },
      BASE_V: 3, EXP: 0.3, MIN_K: 0.75, MAX_K: 1.2, P_MAX: 0.97, BEHIND_K: 0.92, GANG_R: 2.0, GANG: 0.06,      /* mass x speed scaling; arm tackles from behind; a second man within 2 yd +6% */
      FALL_K: 0.18, FALL_MAX: 1.5, HEAD_K: 0.35, STUMBLE: 0.35, STUMBLE_K: 0.03,      /* fall forward .18 s of his forward speed (max 1.5 yd), 35% of it head-on; a broken tackle costs 35% of his speed (-3% a rating point) */
    },
    CONTACT: {      /* v0.65 step 2: a tackle is a contact, not a roll (sim.js contactTry / holdStep). Weights are each man's own (p.wt); abilities from p.ab */
      W0: 0.02, W_LAT: 0.03, ADJ: 2.5, ADJ_K: 0.08, W_FAST: 0.03, V_CTRL: 7, W_ELU: 0.012, W_TKL: 0.012, W_JUKE: 0.25, W_MIN: 0.02, W_MAX: 0.7,      /* WHIFF: 5%, +6% a yd/s the runner slides sideways past what the tackler can follow (2.5 yd/s, +8% a tackling point), +3% a yd/s he comes in over 5 yd/s (out of control), +-1.2% a point of elusiveness or tackling, +25% into a juke */
      HIT: 0.6, KB_MAX: 1.5, ANG: [1.0, 0.8, 0.55],      /* the hit: 60% of the tackler's momentum goes into the runner (a big man head-on can knock him back, at most 1.5 yd/s); grip by angle: head-on 1, side .8, from behind .55 (an arm tackle) */
      DECEL: 11, TK_A: 0.08, PW_A: 0.08,      /* wrapped up, he slows DECEL yd/s/s x (the tacklers' grip / his drive); grip = weight/220 x (1 + 8% a tackling point) x angle, summed over everyone on him; drive = weight/220 x (1 + 8% a power point) */
      BRK: 0.1, BRK_EXP: 2,      /* he breaks free at .5 a second x (drive / grip)^2 */
      TRIP_V: 5, TRIP_K: 0.8,      /* v0.69 BALANCE: grabbed from the side or behind while running fast, he can be tripped: he goes down at .8 a second for each yd/s he is over 5 yd/s (at 9 yd/s: 3.2 a second, about .3 s). Head-on is momentum, not balance */
      STRIDE: { T: 0.2, V: 2.5, PW: 0.3, V_MIN: 1.0 },      /* v0.79: wrapped up, he loses his stride after .2 s: from then on he churns at most 2.5 yd/s (+.3 a power point, at least 1), times his drive / their grip when they outweigh him. Before, a receiver grabbed from behind ran on at 5-6 yd/s and dragged the tackler 4.6 yd on average */
      JUKE_BITE: [2, 6], JUKE_BOOST: 1.0,      /* v0.87: the juke's extra miss chance (W_JUKE) counts only as far as the tackler has committed: none when he closes at 2 yd/s or less (broken down), all of it at 6+. During the cut he runs at .9 of his speed (ARCADE: 1.25, faster) */
      MOVES: { SPIN_R: 1.8, SPIN_SPD: 0.7, W_SPIN: 0.3, STIFF_SPD: 0.95, W_STIFF: 0.2, POW_K: 0.08, PLANT: 0.08, PLANT_SPD: 0.6 },      /* v0.90 (#280): a juke plants first: .08 s keeping his line at .6 speed, then the cut (JUKE plantT .08; .12 cost .2 yd a carry, for the 3D page's plant-and-cut) */      /* v0.87: the JUKE button makes the move that fits the nearest pursuer: square in front within 1.8 yd a SPIN (he runs at .7 of his speed through it; +30% miss on that man, as much as he has committed); from the side a STIFF ARM (from behind, a cut) (.95 speed; +20% miss x his weight over the man's, +8% a power point); else a JUKE (the cut, W_JUKE). Each works on that one man only */
      FALL: 0.6,      /* v0.83: brought down while going forward, he falls forward up to .6 yd (x his drive / their grip, at most 1); the ball is spotted where it lands */
      STOP_V: 0.6, MIN_HOLD: 0.2, MAX_HOLD: 2.5,      /* down when he is under .6 yd/s after at least .2 s, or after 2.5 s in a pile */
      F0: 0.002, IMP0: 6, F_STRIP: 0.002, SEC_K: 0.06, LOST: 0.5,      /* FUMBLE (runs and QB runs): .2% x (the hit's force / a 220-lb man closing at 6 yd/s)^2, +.2% when a second man gets on him; -6% a point of ball security; half are lost */
    },
    RUNB: {      /* v0.48 run blocking with leverage: each blocker sets up on the hole side of his man (SET_X behind, SET_Y across) */
      SET_X: 0.85, SET_Y: 0.45, SEAL_K: 0.2, WASH: 1.2, WASH_MAX: 1.5, CUT_SHED: 2.0, WIN0: 0.36, WIN_K: 0.06, WIN_PLAY: { outside: -0.3 },      /* a reach block (outside run) is harder to win */
           /* toward the hole he flows at 20%, washed away 1.2 yd/s (at most 1.5 yd); a cutback to his side: full flow and his block runs out twice as fast; he wins the angle 50% + 6% a rating point (blk - def), else his man is free to flow */
    },
    SMART: {      /* v0.41 Stage 5: the offense's smarts */
      SET_R: 7, SET_K: 2.0, SET_V: 1.4, SET_MAX: 2.5, SET_WAIT: 0,      /* v0.43: back to the v0.41 settle (owner: it was fine; the real problem was the scramble drill starting too easily) */      /* settle: defenders within 7 yd push him across, at most 1.4 yd/s and 2.5 yd from his spot */
      SCR_DEEP: 12, SCR_SHORT: [4, 10], SCR_W: 9, SCR_Y: 5, SCR_VY: 2.5,
      PL_R: 12, PL_DEEP: 12, PL_OVER: 2, PL_UNDER: 1.2, SPY_X: 3, SPY_K: 0.8, SPY_COME: 1.5,      /* v0.44 scramble defense: plaster the nearest receiver within 12 yd (a 12+ yd deep man takes a deep one), 2 yd over / 1.2 yd under; no one = spy the QB 3 yd past the line at 80% speed, coming up once he is within 1.5 yd of it */      /* scramble drill: 12+ yd = a deep man; short men work 4-10 yd past the line, 9 yd outside the QB */
      CHIP_FROM: 9, CHIP_R: 1.2, CHIP_HOLD: 0.25, CHIP_ADD: 0.35, CHIP_MAX: 1.4, CHIP_EDGE: 2,      /* RB chip: the edge rusher within 9 yd on his side; contact 1.2 yd, he stays .25 s, the rusher loses .35 s; he gives up after 1.4 s; only on a 5+ man rush or an edge 2+ points better than the tackle */
      COMBO_R: 2.5, COMBO_T: 0.6, COMBO_ADD: 0.25,      /* run combo: the down lineman within 2.5 yd, doubled for .6 s, holds .25 s longer */
    },
    PRO: {                                              /* v0.38 STAGE 4: pass protection (sim.js proInit / proStep). SIM only. */
      SLIDE: 12,      /* v0.81: the slide: a blocker with no man takes the free rusher nearest him across the line, up to 12 yd away (the REACH rule leaves a spare blocker idle when the free man is over 3.5 yd across) */
      CHECK_REL: 7,      /* v0.75: the check release: a back with a route who starts within 7 yd of the QB stays in to block when the rush has a man nobody picked up (else he runs his route) */
      REACH: 3.5, HELP_R: 3,                            /* a blocker takes a rusher within 3.5 yd across from him; a spare one doubles a pair within 3 yd */
      B0: 2.1, BK: 0.35, NOISE: 0.8, BMIN: 1.3, BMAX: 6, HELP: 0.8, BACK_BLK: 4,      /* beat time: 2.5 s + .35 s a rating point of blk over def, +-0.8, 1.3 to 6 s; +0.8 s doubled; a back blocks as a 4 */
      PUSH0: 2.6, PUSHK: 0.18, PUSH_MIN: 0.2, PUSH_MAX: 3.0, HELP_PUSH: 0.8,      /* the push toward the QB: 1.5 yd/s + .18 a rating point (def - blk), less when doubled */
      APPROACH: 0.75, SET_SPD: 5, CONTACT: 0.95, ENGAGE: 1.1, COLLAPSE: 1.0,      /* the rusher comes at 75% speed, the blocker sets at 5 yd/s; contact .95 yd; driven within 1.6 yd of the QB = free */
      EDGE_Y: 5, ARC_X: 1.5, ARC_Y: 1.5, BURST: 1.0,
      EDGE_W: 3.2, EDGE_DEEP: 2.5, EDGE_PUSH: 2.0, EDGE_SHED_X: 0.5, EDGE_LATE: 1.0, BURST_IN: 0.6, IN_EXTRA: 1.0, EDGE_TURN: 0.35, FLOOR: 2.5, FLOOR_SOFT: 1.5,      /* v0.39 the pocket: edges are ridden 3.2 yd wide of the QB and on past him; inside push stops 3.5 yd behind the line (soft over 1.5 yd) */      /* ... a rusher who beats his block comes off it at 60% of his speed */                /* an edge rusher (5+ yd off the ball) arcs to a point 1.5 yd behind and 1.5 yd outside the QB */
    },
    SPY: { ON: 1, DEPTH: 4.5, K: 0.9, COME: 1.0, T0: 0.3 },      /* v1.04 (SIM): the QB spy (sim.js spyStep): a linebacker mirrors the QB DEPTH yd past the line at K x his speed from T0 s, and comes after him when the QB breaks the pocket or gets within COME yd of the line */
    ROLL: { NO_DRILL: 1, ON: 1, T0: 0.25, X: 5.5, Y: 8, DRIFT: 0.35, BOOT_FAKE: 0.6, BOOT_READ: 1.0, BITE_P: 0.5, BITE_T: 0.5 },      /* v1.02 (SIM): called rollouts and bootlegs (sim.js qbStep): the QB heads from T0 s for a spot Y yd outside the ball and X yd behind the line (a bootleg first fakes the handoff the other way for BOOT_FAKE s), then drifts toward the sideline; the throw on the move uses the usual on-the-move rules (his type) */
    QBP: { ON: 1, MIX: [['GUNSLINGER', 0.2], ['MANAGER', 0.2], ['TIMING', 0.2], ['IMPROVISER', 0.2], ['PROCESSOR', 0.2]],      /* v0.99 step 6: QB PERSONALITIES (brain-adapter read rules; sim.js gives each QB one from his id, the same every game, any type with any one).
        NEED: x the room he wants before he throws; DEEP: added room he wants on a deep route (15+; minus = takes contested shots); LEAD: s earlier than usual he looks at a route (throws before the break); READ_DT: s per read;
        CLOCK: s after a normal drop when he skips to his back (later on a deeper drop; 0 = none); CHECK: x the room his checkdown needs; AWAY: x his chance to throw it away under pressure. First guesses, set once. */
      SET: {
        GUNSLINGER: { NEED: 0.8, DEEP: -0.4, LEAD: 0, READ_DT: 0.45, CLOCK: 0, CHECK: 1.2, AWAY: 0.5 },
        MANAGER: { NEED: 1.15, DEEP: 0.3, LEAD: 0, READ_DT: 0.4, CLOCK: 2.5, CHECK: 0.7, AWAY: 1 },
        TIMING: { NEED: 1, DEEP: 0, LEAD: 0.15, READ_DT: 0.35, CLOCK: 2.8, CHECK: 1, AWAY: 1 },
        IMPROVISER: { NEED: 0.95, DEEP: -0.1, LEAD: 0, READ_DT: 0.45, CLOCK: 0, CHECK: 1, AWAY: 0.6 },
        PROCESSOR: { NEED: 1, DEEP: 0, LEAD: 0.05, READ_DT: 0.3, CLOCK: 2.8, CHECK: 0.85, AWAY: 1 } } },
    QBT: {      /* v0.70 step 4: QB TYPES. spd = his top speed (yd/s; every QB was 7.2), acc = added to his accuracy in the pocket, move = how much worse a throw on the move is (x the v0.60 on-the-move error).
                   A QB's type comes from the setup (the lab's QB TYPE setting), else from his id (MIX: 35% POCKET, 35% HYBRID, 20% SCRAMBLER, 10% DUAL THREAT), the same every game. */
      POCKET: { spd: 6.4, acc: 0.6, move: 1.4 }, HYBRID: { spd: 7.0, acc: 0, move: 1.0 }, SCRAMBLER: { spd: 7.8, acc: -0.3, move: 0.75 }, DUAL: { spd: 8.4, acc: -0.6, move: 0.85 },
      MIX: [['POCKET', 0.35], ['HYBRID', 0.35], ['SCRAMBLER', 0.2], ['DUAL', 0.1]],
    },
    DROP: {      /* v0.67 step 4: the QB's drop by the play's category (from the shotgun, 5 yd back): how far back (yd), how long to the top (s), the hitch at the top (s), steps (for the 3D page).
                   QUICK = a 1-step (the slant and hitch game), MIDDLE / SIDELINE = a 3-step from the gun (5-step timing under center), DEEP = a 5-step from the gun (7-step timing), SCREEN = drift and wait. */
      QUICK: { back: 1.0, t: 0.45, hitch: 0.1, steps: 1 }, MIDDLE: { back: 2.5, t: 0.9, hitch: 0.3, steps: 3 }, SIDELINE: { back: 2.5, t: 0.9, hitch: 0.3, steps: 3 },
      DEEP: { back: 4.0, t: 1.35, hitch: 0.35, steps: 5 }, SCREEN: { back: 2.5, t: 0.9, hitch: 0.6, steps: 3 },
      HOT_R: 2.5,      /* the AI QB reads from the top of his drop (plus the hitch); before that he only throws if a rusher is within 2.5 yd, or (v0.68) a rusher is unblocked: a hot read */
      PROG: { STEM: 14, SPD_K: 0.85, ACC_T: 0.35, CUT_T: 0.15, EARLY: 0.15 },      /* v0.70 THROW ON TIME: each route's break time = the distance to its first cut (a straight route: 14 yd) / (85% of his speed) + .35 s to get going + .15 s for the cut. The AI QB throws to a man no earlier than .15 s before his break, unless he is pressured, the rush is free, or time is up */
      RUSH_HOLD: 0.15,      /* v0.68: the rush gets off the ball .15 s after the snap (was .35 s for every mode: a bot rule) */
    },
    LINE: {      /* v0.66 step 3: pass protection as a contest (sim.js lineInit / lineStep). Replaces the beat-time roll and the fixed push. */
      K: 0.08, DRIFT: 0.19, DRIFT_EDGE: 0.24, RATE: 1.4, SIG: 0.25, L_MIN: -0.6,      /* leverage L (0 even, 1 = he is past his man): it drifts to the rusher .37 a second inside (.43 on the edge: a block cannot be held forever), plus RATE x his edge in the move he is using, plus noise (.48 a root-second; v0.68: was .55 before the rush got off the ball at .15 s) */      /* v0.73: DRIFT .37 -> .30, DRIFT_EDGE .43 -> .36, SIG .48 -> .25. Measured right (league teams, real dropbacks; v0.66 was set against the fake sacks score.js counted before v0.67), some rusher had beaten his block by 2.5 s on 84% of dropbacks; NFL about 40-45% (ESPN pass block win rate 55-65%). Now 54%. The noise was most of it: five rushers each on a random walk, the first to reach 1 wins early v0.75: DRIFT .30 -> .22, DRIFT_EDGE .36 -> .27: with the QB now standing in on time, some rusher had won by 2.5 s on 60-65% of dropbacks; now 46-49% (NFL 40-45%). v0.81: .22 -> .19 / .27 -> .24 once the slide (PRO.SLIDE) left no rusher free at the snap: 52% -> 47% (NFL 40-45%). */
      HELP: 0.6, CTR_T: 0.8, CTR_L: 0.25, CTR_J: 0.15,      /* a second blocker adds .6 of a man to the anchor and the feet; a stalled rusher (under .25 after .8 s) switches moves once: a jolt of .15 plus his edge in the new move */
      PUSH: 1.6, PUSH_K: 1.2, EDGE_V: 2.6,      /* the bull rush drives the pocket back 1.6 yd/s x (.5 + 1.2 x power edge + L/2); the speed rush runs the arc at 2.6 yd/s x (.6 + speed edge + L/2) */
      UP_L: 0.5, BAT_UP: 0.12, BAT_FREE: 0.03,
      RUN_DRIFT: { DL: 0.2, LB: 0.3, DB: 0.6 }, RUN_RATE: 1.4, RUN_SIG: 0.3, FIT_SIG: 0.4, FIT0: -0.09, FIT_PLAY: { outside: -0.3 }, FIT_LEV: 1.2,      /* the fit also sets where the contest starts: leverage = -2.2 x (feet - quickness + noise), so a defender who beats the first step badly is through at once */      /* RUN BLOCKS: the defender's leverage drifts .45 a second for a lineman (.6 LB, .65 DB: they take blocks on the move), plus RUN_RATE x his edge (anchor and run-stopping against the blocker's drive), plus noise; at 1 he is off the block. The first fit (who wins the angle) is the blocker's feet against the defender's quickness, plus noise, less .09 (the defender reads it first: about 36% of angles are won inside) and .3 more on an outside run (a reach block: about 6%) */      /* v0.83: RUN_DRIFT DL .45 -> .2, LB .6 -> .3 (DB .65 -> .6), RUN_SIG .5 -> .3, FIT_LEV 2.2 -> 1.2: measured on league teams (tools/realism/runs.js) a defensive lineman was off his block by 2.5 s on 86-98% of runs and by 1 s on 42-78% (the fit started about a quarter of them already through); NFL about 30% within 2.5 s. Now 38-79% by 2.5 s, 25-44% by 1.5 s v0.84: FIT_SIG .25 -> .4: the first contact decides more runs both ways (a lineman who wins the snap is in the backfield: losses 1% -> 4-7% on inside runs). */
      RUN_PUSH: 1.2, PEN_MAX: 2.5,      /* the line drives him back 1.2 yd/s x (the blocker's edge - his leverage/2), or he drives into the backfield (at most 2.5 yd) */      /* batted: a rusher still in front of his man (L under .5) gets his hands up when the ball comes out: 12% (in the lane); one already free, on the move, 3% */
    },
    SIZE: {      /* v0.64 each player's own height (in) and weight (lb): his position's average and spread (1 sd), drawn from his id, the same every game. Standing reach = 1.33 x height; JUMP = his vertical (in) */
      QB: [75, 1.5, 225, 9], RB: [71, 1.6, 212, 12], WR: [73, 2.2, 200, 13], TE: [77, 1.2, 250, 8], OL: [77, 1.3, 315, 11], DL: [76, 1.6, 290, 22], LB: [74, 1.2, 240, 8], DB: [72, 1.5, 195, 8], K: [73, 2, 200, 12],
      RCH: 1.33, JUMP: { WR: 35, DB: 36, RB: 34, TE: 32, LB: 33, QB: 30, DL: 30, OL: 27, K: 28 },
    },
    DEPTH: { DB: 2, LB: 1, DL: 1, DROP: { DB: [0.2, 0.6], LB: [0.5], DL: [0.5] } },      /* v0.64 each team's backups (generated in the lab): a nickel or dime puts real DBs on the field, not a linebacker. The nickel back is nearly a starter (.2 under the DBs' average; he plays most snaps in today's game), the dime back .6 under, a backup LB or DL .5 under */
    CATCH: {      /* v0.53: who gets hands on the ball (sim.js catchStart / catchLand). Replaces the ring, the catch roll and the INT rolls in SIM. */
      RALLY_R: 15,      /* v0.82: when the ball is thrown, every cover man within 15 yd of where it is going rallies to it (each after his own reaction: REACT seeing the QB, later with his back turned). Before, only the nearest one and those within 4 yd did; the rest kept dropping into their zones while the ball was in the air and the catcher had 4+ yd before anyone touched him */
      SEE: 1.75, REACT: 0.3, REACT_DEF: 0.02, BACK_LATE: 0.35,      /* a zone defender (eyes on the QB), or a man defender facing within 100 deg of him, sees the throw and breaks after .3 s (v0.77: was .15; see the v0.82 notes) (-.02 a rating point); back to the QB: he reads the receiver and turns .35 s before the ball gets there */
      REACH: 1.0, LUNGE: 0.7,                           /* hands at 1 yd; a lunge or dive reaches .7 yd more, at a cost */
      HANDS: 0.96, HANDS_K: 0.012, LUNGE_K: 0.45, BULLET_CLOSE: 0.04, BULLET_D: 10,      /* clean catch 93% at catch 5 (+1.2% a point); a full lunge loses 45%; a bullet thrown under 10 yd is 4% harder to handle */
      PBU: 0.6, PBU_DEF: 0.04, SECURE: 0.35, PBU_BLIND: 0.7, LATE_POW: 2,      /* v1.26: LATE_POW: a defender who gets there after the ball does knocks it out by (1 - late/SECURE)^2 of PBU, not in a straight line: once the ball is in the receiver's hands he has to rip it out (.1 s late: 31% not 43%; .2 s: 11% not 26%). Judgment, from the AI game numbers: 1-2 yd windows completed 42% */
           /* the catch takes .35 s to secure: a defender who gets a hand to it in that time knocks it out 60% (+4% a point), less the later he gets there; through the receiver's hands (he never saw the ball) at 70% of that */
      MISS_WHY: 0.85, INT_EDGE: 0.3, INT_HANDS: 0.35, INT_DEF: 0.04, INT_FREE: 0.5, TIP: 0.2,      /* a defender who saw the ball and is .3+ yd closer to it than the receiver plays it himself: catches it 35% (+4% a point; 50% with no receiver there); a break-up by a level defender who saw it is picked 20% */
      ANG: 0.021, ANG_PER: 0.0045, LEN: 0.04, LEN_PER: 0.01,      /* v0.53 the throw's error (gaussian, 1 sd): direction 1.2 deg + .26 deg a point of accuracy under 10 (acc 5: 2.5 deg = 1.3 yd at 30 yd), distance 4% + 1% a point (acc 5: 9% = 2.7 yd at 30 yd); x (1 + RUN_SCATTER x his speed) on the move */
      MOVE_FWD: 0.03, MOVE_SIDE: 0.08, MOVE_BACK: 0.2, BACK_SHORT: 0.015,      /* v0.60 throwing on the move, by the way he is moving against the throw (per yd/s): stepping into it +3%, across his body +8%, falling away +20% error, and the ball comes up 1.5% short a yd/s falling away */
      PRESS_R: 2.5, PRESS_K: 0.8,      /* v0.60 a rusher within 2.5 yd when the ball comes out: up to +80% error (he can't step into it or finish), from 0 at 2.5 yd */
      HIT_R: 2.2, HIT_P: 0.6, HIT_K: 3, HIT_SHORT: 0.25,      /* v0.60 hit as he throws: a rusher within 2.2 yd when the ball comes out hits him 60% at contact (less farther off): a wounded duck, 3x the error and 25% short */
      BAT_R: 1.5, BAT_LANE: 1.1,      /* v0.66: a rusher's hands reach about 1.1 yd to either side (was .8) */ BAT_P: 0.08, BAT_DEF: 0.01, BAT_LOB: 0.3,      /* v0.60 batted at the line: a rusher between the QB and 1.5 yd past the line of scrimmage, in front of him and within .8 yd of the ball's line, gets a hand on it 8% (+1% a rating point; a lob, which climbs over him, 30% of that) */
      OWN_SPD: 1,      /* on the ball everyone runs at his own speed (receivers r.spd, defenders spdFull) */
      LEAD_FIX: { IN_Y: 2.5, SET: 1 },
      SIDELINE: { IN: 0.3, FEET: 0.85 },
      LINE_LEN: 1,      /* v0.73: a bullet's long/short miss becomes a high/low miss at the receiver (the ball's slope where he is) */      /* v0.73: a ball landing out (or inside the 1-yd margin) that the receiver can reach while standing in bounds (.3 yd or more inside the line) is caught in bounds 85% of the time (his feet: a toe tap); before, the landing spot decided it */
      HELD_K: 2.5,      /* v0.72: a rusher still held by his blocker (engaged, not winning) counts as 2.5 x farther away for the pressure error and a hit */      /* v0.72: the lead goes where a man past his route's end is really going, and stays 2.5 yd inside the sideline */
      HGT: 1, RELEASE: 1.1, CHEST: 0.72, VERR: 0.5, VERR_LOB: 0.5,      /* v0.64 the ball's height: it leaves the QB's hand at 110% of his height (over his head: about 6'10" for a 6'3" QB) and is aimed at the receiver's chest (72% of his height). The miss up or down is half the spread (in angle) of the miss left or right: most of a high or low release already shows as long or short (LEN), which he runs to; a lob comes down steeply, so half again of what is left */
      LOW: 0.25, COMF: 0.55, HIGH_K: 0.25, LOW_K: 0.35,      /* under .25 yd it is in the dirt; a catch above his standing reach (a jump) loses 25% a yd, one under .55 yd (a scoop) 35% a yd */
      LANE_R: 0.9, LANE_P: 0.35, LANE_DEF: 0.03, LANE_INT: 0.35,      /* a defender who sees the throw and is within .9 yd of where the ball passes, with the ball under his top reach, gets a hand on it 35% (+3% a point, less the farther off); 35% of those he catches, the rest are tipped away */
      HP_K: 0.5,      /* a ball above both men's standing reach goes to whoever gets higher: the knock-down chance moves 50% a yd of top-reach difference */
    },
    NO_SAFE: 1,      /* v0.57: no free moment after a catch (TK_SAFE .25 s, none vs man): a defender who is there can tackle him at once; whether one is there is up to the coverage */
    CHASE: { DELAY: 0.25, K: 1.0, CONTAIN: 0, SHED: 1.0 },      /* v0.60: a QB out of the pocket: the rush turns on him after .25 s (was .5) at its own full speed (was 92%). CONTAIN (the widest rusher aims that many yd outside him) tested at 1.5 and dropped: it gave a QB running for the sideline more room */
    DSPD: 1,      /* v0.55: before the catch every defender runs at his own speed (spdFull: rating x position) instead of the average WR speed x .95 (PRE_DEF); matching a receiver he runs as fast as him, never over his own top speed */
    MAN: {      /* v0.54: man coverage as a chase (sim.js manStep). Replaces MAN_OFF / MAN_SPD / MAN_CATCH / drive / bail in SIM. */
      REACT: 0.25, REACT_DEF: 0.025, REACT_MIN: 0.1, REACT_MAX: 0.4,      /* he plays where the receiver was .25 s ago (-.025 a rating point), moving the way he was moving then: a break shows up late */
      CUSH: 5, BACKPEDAL: 2.5, SPEED_K: 1.5, SPEED_CUSH: 0.3,      /* v0.98: against a receiver faster than he is, a man defender plays 1.5 yd deeper per yd/s of the receiver's edge and starts giving ground 30% sooner per yd/s (guesses, set once, not tuned) */      /* off coverage: with the receiver coming at him he gives ground, faster as the cushion runs out: standing still 1 + 5 yd off, the receiver's speed at 1 yd (never under 2.5 yd/s once he moves) */
      NO_READ: 1, PRESS_TAU: 0.1,      /* v0.68: a man defender does not also stand and backpedal through the zone read delay (REACT): his lag is tau above. A press corner (on the line, hands on him) feels the release: his lag is .1 s */
      SPD_AB: { WR: 4.13, DB: 3.41, LB: 3.48, K: 0.6 },      /* v0.68: a defender's top speed comes from a speed rating, not his coverage rating: an average DB is as fast as an average WR (league means: WR speed 4.13, DB 3.41, LB 3.48 coverage); each coverage point over his position's mean is .6 of a speed point */
      MIRROR: 3,      /* v0.55: a back still behind the line is mirrored from depth: the defender stays at least 3 yd off the line (or where he is, if closer) until the back crosses it */
      READ_DECEL: 6,      /* v1.22: a receiver slowing by 6+ yd/s2 (as he saw it) is breaking off a stop route: the man defender plays the slowing, not full speed (judgment) */
      OVER: 1.0, GAIN: 2.0,                             /* he aims 1 yd over the top of him (plus the Stage 3 leverage); he runs at the receiver's speed + 2 yd/s for each yd he is off his spot, never over his own top speed */
    },
    COVER: {
      ZONE_NO_MAN: 1, QTR_SINK: 1, QTR_LEAD: 0.5,      /* v0.52: quarters: the corner sinks over #2 when #1 stops short; the safety leads #2's break .5 s */
           /* v0.52: a pure zone (no man defender) does not turn its zone LBs into man on the RB / TE; a deep LB (Tampa 2 middle) never does */                                            /* v0.37 STAGE 3: coverage rules (sim.js pmStep and the man branch). SIM only. */
      FLAT_DY: 9, FLAT_X: 6, QTR_HW: 7, QTR_IN: 8,      /* a short zone 9+ yd off the middle is a flat; a receiver under 6 yd in it is a flat threat; a deep zone 7 yd wide or less is a quarter (inside if within 8 yd of the middle) */
      SINK_X: 12, SQUAT_X: 9, QREAD_X: 7, CUSH: 3.5, KEEP: { RUN: 6, SPEED_K: 1.5 }, SHADE: 2.5, SHADE_DIFF: 0.4,      /* v0.98: a deep zone defender gives ground before a vertical reaches his cushion (from 6 yd out, matching the receiver's speed at the cushion), and keeps 1.5 yd more cushion per yd/s a receiver is faster than he is (guesses, set once) */      /* CUSH: a deep defender on a receiver keeps 3.5 yd over him and never comes forward while the receiver runs at him */               /* Cover 3 flat sinks to 12 yd under #1; Cover 2 corner squats at 9; quarters safety: #2 past 7 yd going vertical = his man */
      QHELP_X: 5, QHELP_MIN: 15, HALF_Y: 0.6,           /* quarters safety helping on #1 stays 5 yd over him (at least 15 deep); a Cover 2 safety only gets 60% of the way from his hash to the receiver (the sideline hole) */
      ROTATE: 1, ROT_POS: 20,      /* v0.59: out of a disguise each coverage player takes the job nearest where he lined up (best fit at the snap; a linebacker or lineman costs 20 yd extra on a deep zone or a wide receiver in man) */
      SPACE: 1,      /* v0.59: zone spacing: each zone defender owns the grass halfway to the next zone defender at his level (the outside man to the sideline): no gaps between zones */
      SLOTS: 1,      /* v0.59 ADVANCED setup: a narrow deep zone is a quarter only in a 2-high shell; a zone-family scheme with a man-checked corner keeps its hook men in zone; real DBs take the deep slots, a fill-in the shallowest */
      NO_PEEK: 1,      /* v0.58: the phone's v3.09 "a receiver whose route never enters a zone gets the nearest underneath zone defender in man" is off: no one knows a route before the snap (it ran in C4 SOLO, MABLE, TITE and MUG) */
      READ: 1,      /* v0.56: the middle-of-field safety and the hook defenders play read rules (sim.js pmMof / pmHook); the phone's "most dangerous receiver" score (DEEP_SCORE_*) and SHORT_KEEP no longer run in SIM */
      MOF_W: 10, MOF_W_LB: 6, MOF_X: 8,      /* middle of the field: he owns the deep middle 10 yd each side of the middle (the Tampa 2 linebacker 6); a receiver past 8 yd there going vertical is a threat: one, he plays over him; two, he splits them, deeper than both */
      HOOK_CARRY: 5, HOOK_R: 7,      /* a hook defender takes the nearest route in his area within 7 yd, carries a vertical to 5 yd past his depth, then lets him go to the safety and sinks under him (walls the dig and the curl) */
      HAND_VY: 3, HAND_K: 0.6,                          /* a receiver crossing faster than 3 yd/s and already .6 of the zone width out of a short zone is passed on */
      LEV: 1.0, TRAIL_X: 0.6,                           /* man leverage 1 yd (1-high: outside, 2-high: inside and .6 yd underneath, no help: inside) */
      PRESS_FROM: 4.5, PRESS_X: 1.3, JAM: [0.5, 0.06], JAM_T: 0.5, JAM_K: 0.55, BEAT_T: 0.3,      /* no deep help: man corners within 4.5 yd press at 1.3; a jam (50% + 6% a rating point) slows the receiver to 55% for .5 s, a lost jam turns the corner .3 s late */
    },
    EYES: {                                             /* v0.33: zone defenders read the QB (sim.js eyesStep / doPump). SIM only. */
      REACT: 0.35, REACT_DEF: 0.02, BUILD: 0.8,         /* a stare (a held receiver button) or a rollout starts to move them after .35 s (less for a better defender), fully after .8 s more */
      LEAN_DEEP: 2, LEAN_SHORT: 1.5, RATE: 2.5, BACK: 1.5,      /* how far a deep / short zone shifts toward the eyes (yd), how fast, how fast it comes back */
      ROLL_V: 2.5, ROLL_Y: 12,                          /* rolling out faster than 2.5 yd/s sideways: the eyes go 12 yd to that side */
      LATE_FROM: 0.8, LATE: 0.25,                       /* leaning 0.8+ yd the wrong way when the ball goes: he breaks up to .25 s late */
      JUMP: { ON: 1, R: 6, MAX_X: 15, LEAD: 0.4, T: 1.2, W: [0.36, -0.202, 0.06, 0.196, 0.246, 0.013, 0.055, -0.261, 0.121], NOISE: 0.5, NOISE_DEF: 0.15 },      /* v1.32 (sim.js eyesStep; owner, Dec 20 2026: defenders' own choices) JUMP THE ROUTE OR HOLD THE ZONE: an underneath zone defender who sees the QB staring at a man within R yd of him (no deeper than MAX_X) decides once: jump (drive at where the receiver is going, LEAD s ahead, for up to T s) or hold. W = the yards jumping saves, as a straight line in what he can see (closeness/5, the receiver's depth/10, his own depth/10, receivers behind him, how long the QB has stared, (his rating-5)/2, the receiver's speed/5, the receiver coming toward him), fitted on 9,470 plays each played both ways with the AI QB reacting (tools/realism/jumpdata.js); he jumps when it says yes, misjudging by NOISE yd (less for a better defender). Small: about .1 yd a time it comes up */
      PUMP_STARE: 0.6, PUMP_DECAY: 0.5,                 /* a pump counts as .6 s of staring; each pump after the first works half as well */
      BITE_REACT: 0.12, BITE_T: 0.45, BITE_SPD: 0.95, BITE_DEF: 0.06, BITE_R: 15, BITE_Y: 5, BITE_DEEP_X: 3, BITE_MAN_X: 10,      /* the bite: .12 s after the pump, for .45 s, zone defenders within 15 yd drive at the faked receiver (a deep one comes up 3 yd); a better defender bites less; his man bites only on a route under 10 yd */
    },
    PURSUIT: {                                          /* v0.32 STAGE 2: pursuit angles, leverage, contain (sim.js pursue / pursuitPlan / containAim) */
      HOLD_K: 1.0,                                      /* run blocks hold this share of their ARCADE time */
      FLOW: 5, FLOW_FROM: 1.0,                          /* once the RB has the ball, a blocked defender 2.5+ yd to the side of him slides along the line toward him at 5 yd/s (his blocker goes with him) */
      DEPTH: 1.2, DEPTH_MAX: 4,                         /* each pursuer after the first aims 1.2 yd deeper per rank (at most 4): between the runner and the goal line */
      INSIDE: 0.8,                                      /* a linebacker comes inside-out: .8 yd toward the middle of the field */
      FILL: { ON: 1, DECLARE: 1, W: [0.052, -0.218, 0.072, 0.014, 0.143, -0.014, 0.046, -0.011], NOISE: 0.5, NOISE_DEF: 0.15 },      /* v1.33 (sim.js pursue; owner, Dec 20 2026: defenders' own choices) FILL OR STAY OVER THE TOP: on a run, once the runner is within DECLARE yd of the line, a deep defender (8+ yd off) decides once: fill (come straight at the meeting point) or stay deep as the last line (the old way: DEPTH a rank + SAFE_DEPTH). W = yards filling saves, a straight line in what he can see (how far/10, how far across/10, the runner past the line/5, his speed/5, unblocked team-mates near the runner, blockers in front of the runner, (his rating-5)/2), fitted on 22,082 runs each played both ways with the AI back steering (tools/realism/filldata.js); he fills when it says yes, misjudging by NOISE yd. Filling won almost everywhere (92%); about .1 yd a run */
      DEEP_X: 8, SAFE_DEPTH: 3, SAFE_NEAR: 6,           /* a defender 8+ yd off the ball is a deep man: he stays 3 yd deeper until the runner is within 6 yd */
      YAC_FIT: 0.8,                                     /* v1.22: after a catch a defender in front of the receiver fits him at the meeting point, .8 yd on the goal-line side (judgment) */
      CONT_X: 2, CONT_OUT: 1.0, CONT_AHEAD: 1.2, CONT_HIT: 1.6,      /* contain on a run: until the runner is 2 yd past the line, stay 1 yd outside him and 1.2 yd in front; within 1.6 yd, tackle */
    },                                       /* a pursuer aims at the meeting point with the runner, at most 2.5 s ahead */
    ARRIVE: 0.25,                                       /* within .25 yd of his spot he just steps onto it */
  },
  TE_IN: 5.0,                                           /* an inline TE lines up 5 yd from the ball: 1.5 yd outside the tackle (ARCADE: wherever the play puts him) */
  LOOK: { H: 2.0, W: 0.34, HELM: 0.12 },                /* a figure 2.0 yd tall, 0.68 yd wide, helmet 0.24 yd across (ARCADE 2.15 / .42 / .17) */
};
SIM_OVR.RUN = Object.assign({}, CFG.RUN, { BLK_SPD: 7.5 });   /* blockers 7.5 yd/s (ARCADE 9.0) */
SIM_OVR.RUNPLAYS = Object.assign({}, CFG.RUNPLAYS, {      /* v0.87: run plays that exist in SIM only (ARCADE has the four) */
  counter: { name: 'COUNTER', mesh: [-4.4, -2.5], hole: [3, -4.3], hand: 0.85, kick: true, pull: ['OL4', 'OL5'], blkAdd: 0, wrAdd: 0, noise: 1.25, push: 1.0,
    blk: [['OL1', 'DL2'], ['OL2', 'LB3'], ['OL3', 'DL3'], ['OL4', 'DL1'], ['OL5', 'LB2'], ['TE', 'LB1'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],      /* the backside end is left: the counter step and the back going away from him are what hold him */
    how: ['GT counter: the back steps away, then comes back. The backside guard pulls and kicks out the end; the backside tackle pulls through the hole onto the linebacker; the playside blocks down.', 'Slow to hit, so a fast backside chase or a penetrating lineman kills it; against a defense flowing to the first step, a big hole.'] },
});
Object.assign(SIM_OVR.RUNPLAYS, {      /* v1.35: needs BODY.MOTION (without it the sim runs it as OUTSIDE) */
  jet: { name: 'JET SWEEP', jet: true, jetX: -3.6, mesh: [-3.3, -1.6], hole: [2.5, -16], hand: 0.2, blkAdd: -0.9, wrAdd: 0, noise: 3.0, push: 0.6,
    blk: [['TE', 'LB1'], ['OL1', 'DL1'], ['OL2', 'DL2'], ['OL3', 'DL3'], ['OL4', 'DL4'], ['OL5', 'LB2'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['RB', 'LB3']],      /* JUDGMENT: the line reaches like OUTSIDE, the back leads on the backer */
    how: ['The slot comes across at full speed in jet motion and takes it as he passes the QB: he is already flying to the edge.', 'Beats a slow edge and a defense that is late sliding over; the man covering him chases from behind. A fast end or a backer who sees it first stops it.'] },
});
Object.assign(SIM_OVR.RUNPLAYS, {      /* v0.88 */
  trap: { name: 'TRAP', mesh: null, hole: [2.5, -0.8], hand: 0.45, kick: true, pull: ['OL4'], blkAdd: 0, wrAdd: 0, noise: 1.0, push: 1.0,
    blk: [['TE', 'DL1'], ['OL1', 'LB1'], ['OL2', 'LB2'], ['OL3', 'DL3'], ['OL4', 'DL2'], ['OL5', 'DL4'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],      /* the man over the playside guard is left on purpose and trapped by the backside guard; the guard and tackle go straight up to the backers; the center blocks back; the backside backer is left */
    how: ['Quick up the middle: the defensive tackle is let through and kicked out by the pulling backside guard.', 'Beats a hard-charging lineman; a lineman who sits and reads it closes the hole.'] },
  ozone: { name: 'OUTSIDE ZONE', mesh: [-4.4, -3.0], hole: [3.5, -9], read: true, blkAdd: -0.9, wrAdd: 0, noise: 1.5, push: 0.8,
    blk: [['TE', 'DL1'], ['OL1', 'LB1'], ['OL2', 'DL2'], ['OL3', 'LB2'], ['OL4', 'DL3'], ['OL5', 'DL4'], ['WR1', 'DB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],      /* each man reaches the man playside of him (REACH_K gives the defender outside him the start); the uncovered guard climbs to the middle backer; the backside backer is left */
    how: ['The line steps playside together (reach blocks on the move: -0.9, as OUTSIDE); the back reads the edge: bounce it, cut it up, or cut it back.', 'Takes what the defense gives; few losses when the back reads it right.'] },
  toss: { name: 'TOSS', mesh: [-4.6, -5.0], hole: [4, -14], hand: 0.35, pull: ['OL1', 'OL2'], blkAdd: -0.5, wrAdd: 0.3, noise: 2.5, push: 0.7,
    blk: [['TE', 'DL1'], ['OL3', 'DL2'], ['OL4', 'DL3'], ['OL5', 'DL4'], ['OL1', 'DB1'], ['OL2', 'LB2'], ['WR1', 'LB1'], ['WR2', 'DB2'], ['WR3', 'DB3']],      /* a quick pitch wide; the playside guard and tackle pull out in front (the tackle to the corner, the guard to the middle backer); the wideout cracks back on the outside backer */
    how: ['A pitch to the edge with the guard and tackle out in front; the wideout cracks the outside backer.', 'Fast to the edge; if the end beats the reach or the corner comes up, a big loss.'] },
});
Object.assign(SIM_OVR.RUNPLAYS, {      /* v1.04: the QB keeps it (sim.js: runPl.qb; the back becomes a blocker) */
  qbsneak: { name: 'QB SNEAK', mesh: null, hole: [1, 0], hand: 0.15, qb: 'sneak', blkAdd: 0, wrAdd: 0, noise: 0.8, push: 1.0,
    how: ['From under center the QB follows the center straight ahead (the A gap).', 'For a yard: hard to stop on 3rd or 4th and inches, little more.'] },
  qbdraw: { name: 'QB DRAW', mesh: null, hole: [3, -1], hand: 0.75, drop: true, dropMax: 1.0, qb: 'draw', blkAdd: 0, wrAdd: 0, noise: 1.0, push: 0.4,
    blk: [['OL1', 'DL1'], ['OL2', 'DL2'], ['OL3', 'DL3'], ['OL4', 'DL4'], ['OL5', 'LB3']],
    how: ['The QB drops as on a pass, the line pass sets and lets the rush run upfield, then he takes it himself up the middle.', 'Beats a pass rush and dropping linebackers; a spy or a sitting lineman kills it.'] },
});
const RUNPLAYS_ALL = SIM_OVR.RUNPLAYS;      /* every run play there is (for names and drawings): ARCADE's four plus the SIM-only ones */
CFG.LOOK = { H: 2.15, W: 0.42, HELM: 0.17 };                  /* ARCADE figure (as before v0.28) */
const REALISM = ['SIM', 'ARCADE'];
function cfgFor(mode) { return mode === 'ARCADE' ? CFG : Object.assign({}, CFG, SIM_OVR); }
let PC_ACTIVE = CFG;                                    /* the config in use; the lab sets it from SETTINGS > REALISM. Node tests leave it at CFG (ARCADE), so their hashes do not move. */
function activeCfg() { return PC_ACTIVE; }
DEFAULT_SETTINGS.realism = 'SIM';
DEFAULT_SETTINGS.startIn = 'PLAYS'; DEFAULT_SETTINGS.snapZoom = 1.25; DEFAULT_SETTINGS.lobBy = 'RT'; DEFAULT_SETTINGS.holdPower = true; DEFAULT_SETTINGS.qbEyes = true; DEFAULT_SETTINGS.aiStyle = 'POCKET'; DEFAULT_SETTINGS.mig37 = false;      /* v0.35: HOLD TO POWER */      /* v0.28: SNAP ZOOM */      /* v0.28: the page opens in the training room (plays only); GAME = the full game with downs and CPU drives */

/* v0.45 BODY SIZE BY POSITION (views only: the 3D page and the 2D figures may read it; the sim's collision and spacing do NOT use it).
   Height and width in yards (1 yd = 36 in): QB 6'3" 225, RB 5'11" 215, WR 6'1" 200, TE 6'5" 250, OL 6'5" 315, DL 6'4" 290, LB 6'2" 240, DB 6'0" 195. */
const PC_BODY_SIZE = {
  QB: { h: 2.08, w: 0.62 }, RB: { h: 1.97, w: 0.64 }, WR: { h: 2.03, w: 0.58 }, TE: { h: 2.14, w: 0.68 },
  OL: { h: 2.14, w: 0.80 }, DL: { h: 2.11, w: 0.76 }, LB: { h: 2.06, w: 0.68 }, DB: { h: 2.00, w: 0.58 },
};

/* v0.46 the AI QB's feet and eyes (brain-adapter qbSense; SIM only). */
const PC_AIQB = {
  AUD: { ON: 1, MIN: 1.0, BUMP_P: 0.3, MAN: ['c1', 'c0', 'b1', 'six', 'bear'], SHELL_ON: 0,
    SHELL: {"c2":[0.181,0.067,0.391,0.542],"c6":[0.097,0.07,0.387,0.543],"c2m":[0.329,0.065,0.352,0.583],"c1":[0.053,0.075,0.648,0.277],"t2":[0.1,0.061,0.397,0.542],"sb":[0.071,0.126,0.873,0.001],"c0":[0.019,0.523,0.026,0.451],"pv":[0.022,0.025,0.415,0.56],"b1":[0.016,0.115,0.729,0.156],"c3":[0.042,0.111,0.474,0.415],"six":[0.016,0.218,0.429,0.354],"c4":[0.048,0.062,0.389,0.549],"bear":[0.004,0.983,0.008,0.008],"fz":[0.003,0.157,0.446,0.398]} },      /* v1.40: SHELL[defense] = [how often the coordinator calls it on a pass, then the share showing 0 / 1 / 2 deep safeties before the snap] (measured: 300 AI games, 13,408 dropbacks, tools/realism/aiqb.js AQ="AUD.DUMP=[]"; looks that disguise included). SHELL_ON 0: reading the shell this way made the AI WORSE (200 unseen games: net/dropback 7.01 off, 6.89 on with MIN 1.0 or 1.6, 6.80 with 2.5), so it is kept for later but not used */      /* v1.39 the AI QB's audible off the motion tell (brain-adapter audibleFor): MIN = yards gained by the switch (JUDGMENT); MAN = the defenses whose man runs with the slot (measured: tell MAN 100% of the time; the rest 0%) */
  EYE_T: 0.5, PUMP_P: 0.15,      /* first read from .5 s; a pump fake on 15% of OPEN throws */
  NEAR: 4.0, FRONT: 2.0, UP_MIN: 3.5, UP_SPD: 0.8, SLIDE_SPD: 0.7, SLIDE_MAX: 2.5,      /* pocket: a rusher within 3.2 yd: step up (front clear within 2 yd, at least 3.5 yd behind the line) or slide (at most 2.5 yd) */
  ESC: 2.8, ESC_LANE: 4,      /* scramble: a rusher within 1.8 yd and no defender within 3.5 yd of a spot 4 yd to one side */
  PARAMS: { MINWAIT: 1.0, B_MINWAIT: 0.45, MAXWAIT: 3.0, ST_SPACE: 3 },      /* v0.50: the brain's own settings in SIM (merged over its skill preset) */
  S_SEP: 2.0, S_OPEN: 3.0, S_HOLD_MAX: 2.8, S_ESC: 3.8, S_RUN_AFTER: 0.4, S_HABIT: 0.35, S_BREAK_T: 1.3,      /* v0.51 SCRAMBLER: needs 2 yd of room to throw the brain's man, throws to any man with 2.6+, holds to 2.8 s, escapes a rusher within 3.8 yd, runs after .4 s out with daylight; on 35% of plays he breaks the pocket at 1.3 s when his read is not there */
  AUTOLEAD: true, AUTOLEAD_R: 6, BULLET_D: 20,      /* ...; a throw of 20 yd or less goes as a bullet */
       /* v0.50: a throw within 6 yd of a receiver's lead spot is thrown to him with the sim's own lead and scatter */
  TYPES: {      /* v0.70 each QB type's own settings over these (qbStyle 'TYPE'): POCKET stays in (escapes only a rusher within 1.8 yd, rarely scrambles a forced throw);
                 HYBRID is the old POCKET style but (v0.71) escapes only a rusher within 2 yd (he steps up first); SCRAMBLER the old SCRAMBLER style; DUAL THREAT holds less, breaks the pocket sooner and runs sooner */
    POCKET: { ESC: 1.8, SCR_P: 0.2 }, HYBRID: { ESC: 2.0 }, SCRAMBLER: {}, DUAL: { S_HOLD_MAX: 2.2, S_BREAK_T: 1.0, S_HABIT: 0.5, S_RUN_AFTER: 0.15, S_ESC: 4.2 },
  },
  STEP: { ON: 0, R: 6.0, OUT: 1.5, EDGE_X: 1.5 },      /* v1.06 (SIM): the AI QB climbs the pocket when an outside rusher (OUT+ yd to his side) gets to his depth (EDGE_X yd in front of him or behind) within R yd, if the middle in front of him is clear (FRONT) and he is UP_MIN+ yd behind the line */
  TUCK: { ON: 1, GAIN: 0, REACT: 0.3, TURN: 0.3, REACH: 1.2, SHED: 0.4, LANE: 1.5, OUTSIDE: 1, HELD: 1, BEHIND: 1.0, OUT_GAP: 4.0, CLIMB: 0, CLIMB_T: 0.5, CREASE: 1.0, TYPES: { SCRAMBLER: 0.9, DUAL: 0.9, HYBRID: 0.5, POCKET: 0.15 } },      /* v1.04 (SIM): on the move he tucks it and runs when the first defender would meet him GAIN+ yd past the line (straight upfield on his side); TYPES = on how many plays each QB type sees it (a pocket passer rarely looks to run) */
  SET: { ON: 1, R: 3.0, V: 1.2, MAX: 0.45, ABORT_R: 1.8, IMPROV_P: 0.3 },      /* v1.00 (SIM): after a scramble or a move out of the pocket, with no rusher within 3 yd he stops and sets his feet before he throws (set: under 1.2 yd/s, or .45 s at most; a rusher within 1.8 yd: he throws as he is). A set throw has no on-the-move error (the sim goes by his speed at release). An IMPROVISER sets only 30% of the time */
  EV: { W: {"C":[0.1654,0.4184,-0.2109,-0.3913,0.0192,0.206,0.183,-0.2052,-0.3136,2.0835,0.2253,0.0713,-0.0495,-0.6701,-0.1592,-0.1476,0.0354,0.1877,0.3305,0.446,0.0804,0.2984],"I":[-2.8456,-0.5887,0.2941,0.6958,-0.3835,-0.4077,0.2622,0.486,0.1358,-1.1042,-0.4182,-0.0731,0.0923,1.0376,0.343,0.0213,-0.6684,-0.1238,-0.3036,-1.5103,0.081,0.1913],"Y":[-1.9857,0.5845,-0.384,0.1365,-0.0794,-0.6986,0.3577,5.7893,1.608,-7.019,1.8697,0.1139,0.2933,-2.9821,-0.2042,0.0711,0.827,0.1257,0.2797,-0.8552,8.4567,0.8023]},      /* v1.27: the fitted catch / pick / yards model (tools/realism/evlogit.js, 62,000 forced throws; features: room coming, room now, depth, distance, accuracy); with W the table TAB is not used */
    ON: 1, INT_COST: 55, INC_COST: 7, FD: 4, SHORT3: 0.3, AGGR_K: 0.6, NOISE: 1.0, NOISE_K: 0.15, LAST: 0, HB: 0.25, HOLD: [4.41,4.17,4.35,3.83,3.45,3.17,3.21,2.88,3.12,3.58,3.85,4.4,6.02,6.89] },      /* v1.27 THE EXPECTED-YARDS CHOOSER (owner, Dec 20 2026: step 1 of the decision plan): ON 1 = he decides whether to throw to the man he is reading by what the throw is worth (W: the fitted catch, pick and yards model); HOLD[by .25 s since he was set]: what holding on is worth = what dropbacks still going at that moment really ended up with when he plays this way (tools/realism/aiqb.js HOLDFIT, settled over 3 rounds of play-and-refit). Judgment, from the expected-points rule of thumb (a yard is worth about .07 points): INT_COST 55 yd (a pick costs about 4 points), INC_COST 7 yd (an incompletion costs about half a point: a down gone), FD 4 yd for a throw that moves the sticks, SHORT3 (3rd/4th down: a catch short of the sticks counts 30%), AGGR_K (a gunslinger fears the pick less), NOISE yd of misjudgment (more for a less accurate QB) */
  CALL: { ON: 1, STYLE: 'PASS', LEAN: { BALANCED: 1.0, PASS: 0.72, AIR: 0.45 },      /* v1.29 run or pass by the situation (brain-adapter.js runChance). Run chance by down: [[up to this many yards to go, chance], ...], about what NFL teams do (1st-and-10 about half; 3rd-and-1 about 6 in 10; 3rd-and-long almost never); judgment from the league's usual numbers, not fitted. STYLE (lab setting AI OFFENSE STYLE): BALANCED about the NFL average (about 42% runs over a game), PASS (default: a pass-first team; this is a passing game) about 30%, AIR about 20% */
    RUN: { 1: [[3, 0.6], [99, 0.48]], 2: [[2, 0.62], [6, 0.45], [10, 0.32], [99, 0.18]], 3: [[1, 0.62], [2, 0.45], [4, 0.22], [7, 0.08], [99, 0.04]], 4: [[1, 0.6], [3, 0.2], [99, 0.05]] },
    FIRST_LONG: 0.3, GOAL_R: 5, GOAL_ADD: 0.1, LEAD_PTS: 8, LEAD_K: 1.5, TRAIL_PTS: 9, HURRY_K: 0.25, TWO_MIN: 120,      /* 1st-and-more-than-10; inside the 5 a bit more running; 4th quarter ahead by 8+: x1.5 (run the clock); behind by 9+ in the 4th, or the last 2 minutes of a half not ahead: x.25 */
    MIX: { BASE: { outside: 0.14, tackle: 0.14, inside: 0.14, ozone: 0.14, counter: 0.12, toss: 0.1, trap: 0.08, draw: 0.05, jet: 0.09 }, SHORT: { inside: 0.45, tackle: 0.25, trap: 0.15, ozone: 0.15 }, LONG: { draw: 0.35, trap: 0.2, counter: 0.2, outside: 0.15, jet: 0.1 } } },      /* v1.38: the jet sweep joins the mix (JUDGMENT share; without BODY.MOTION the sim runs it as OUTSIDE) */      /* which run: 2 yd or less to go, 2nd/3rd-and-7+, else */
  RUNEV: { ON: 1, RUN_X: 99, EVERY: 0.1, ANG: [-45, -30, -15, 0, 15, 30, 45], DT: 0.1, T: 1.5, REACT: 0.2, REACH: 1.0, ENG_R: 1.5, OPEN: 3, POST: 2.5, OOB: 1, TURN: 0.8, HYST: 0.5, JUKE_T: 0.35 },      /* v1.28 the AI ball carrier's expected-yards chooser (brain-adapter.js runChoose; judgment numbers, see there). ON after a catch: YAC a catch 4.9 -> 5.3 in 80 AI games (before, the AI's catcher ran on the sim's automatic runner). RUN_X 99 = not on run plays: there the brain's own steering and jukes did better (4.65 yd a carry against 4.3-4.4 for every version of the chooser tried, brainruns.js 1200 carries) */
  READS: { DEEP_GAP: 3.4, DEEP_AT: 20, CLOCK2_SET: 1.2, CLOCK2: 2.9, CLOCK2_K: 0.5, FEET: 1, FEET_R: 25, FEET_SHORT: 4, AWAY_HOLD: 0.8, QUICK_MIN: 3, PRESS_ORDER: 1, ON: 1, READ_DT: 0.45, MAX_READS: 3, MID_D: 12, FLIGHT_K: 0.8, OPEN: 1.8, OPEN_AGGR: 0.8, PRESS_R: 2.2, PRESS_K: 0.6, PRESS_K0: 0.6, AWAY_P: 0.5, GROUND: 1, GROUND_BOX: 4, PRESS_RE: 0.4, DEEP: 15, SHOT0: 0.05, SHOT_K: 0.2, CHECK_OPEN: 1.2, BULLET_D: 20, EYE_UP: 0.6, RT_LEAD: 0.35, HELD: 2.5, SPOT_K: 0.4, SPOT_V: 20, SPOT_T: 0.2, BULLET_MAX: 32, ALL_EYE: 1, CHECK_K: 0.5, OWN_ALL: 1, DUMP_R: 1.8, DUMP_BOX: 4, DUMP_P: 0.7, DURESS_MAX: 26, ANT: { ON: 1, R: 0.5, K: 0.7, TW: 0, GROW: 0, MAN: 1, NEED: 0.8 } },      /* v0.73: EYE_UP: a defender over the top counts double only while the man is still running upfield (his speed downfield over .6 of his speed); on a break across or back the ball goes in front of him and a man over the top is beaten. RT_LEAD: how long before the break the QB starts looking at him (v0.74: .15 -> .35 s; with anticipation the ball comes out on the break). HELD: a rusher still held by his block (engaged, not winning) counts 2.5 x farther away when he decides to leave the pocket. SPOT_K/V/T: he also checks the spot where the ball meets his man: room there = each cover man's distance to it less .4 x his speed x the flight (distance / 20 + .2 s). BULLET_MAX: past BULLET_D (20 yd) he still throws it on a line, up to 32 yd, unless his man is going deep. v0.77: ALL_EYE: under pressure, on the run and in the scramble drill he picks, among the men with the room he wanted before (PRESS_K0 / SCR_OPEN, by the room now), the one with the most room coming; DURESS_MAX (v0.80): under pressure, on the run, in the scramble drill and on the checkdown he only throws a ball that travels 18 yd or less (the quick, safe throw; before, a third of his scramble throws and half his checkdowns went 20+ yd downfield); CHECK_K: with every read gone he takes anyone with half the room he wanted (the checkdown), else hangs in; OWN_ALL: the brain's own forced throws are off (he decides). ANT (v0.74; v0.75 settings R .5, K .7, no TW, NEED .8 from tools/realism/calib.js, which forces throws at set moments and scores what the QB could see against what really happened): anticipation: room = each cover man's distance to the catch spot when the ball gets there, carrying on his way for .3 s (his reaction) and then closing; at most 2.5 yd more than the room now */      /* v0.71 THE READ PROGRESSION (SIM): the AI QB reads one man at a time from the top of his drop: a deep play high to low (deepest route first), a middle or sideline play from its intermediate route (nearest 12 yd), a quick play by the earliest break; the back is the check-down. He reads at most 3 men, then the back; each read gets .45 s, starting no earlier than .15 s before that route breaks. He throws when his read has OPEN yd of room from the nearest defender (a defender over the top counts double) (1.8, less .8 x his aggressiveness: a gunslinger throws into 1.0; a longer route needs .8 yd more per 10 yd past 10, since the defender closes while the ball is in the air). Pressure (a rusher within 2.2 yd): his best man with 60% of that room, else a SCRAMBLER or DUAL runs out of it and a POCKET or HYBRID throws it away (half the time; else he hangs in). A shot: 5% + 20% x aggressiveness of plays he looks at his deepest route (15+ yd) first whatever the play. Nothing open: the check-down with 1.2 yd; then POCKET and HYBRID hold (the brain's forced throw at 3 s), SCRAMBLER and DUAL escape */
  SCR_UP: 0.25, LANE: 6, RUN_AFTER: 0.6, EDGE: 6, SCR_P: 0.6, SCR_LOOK: 0.5, SCR_OPEN: 3.5, SCR_MAX: 1.8,      /* a forced throw (the brain's MAXWAIT / PRESS) becomes a scramble 60% of the time when there is room; from .5 s out he throws to a man 3.5+ yd open, after 1.8 s he runs */      /* out of the pocket: after .6 s with no defender in the 6 yd ahead, or within 6 yd of the sideline, he runs */
};
