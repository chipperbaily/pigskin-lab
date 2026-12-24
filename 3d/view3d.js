/* view3d.js - L3D 0.2: the lab drawn in real 3D (Three.js): behind the QB, or the TV sideline view (0.2). DRAWING ONLY.
   lab3d.html loads the lab's own src files exactly as index.html joins them, then this file, then lab.js. This file replaces the one
   drawing call (drawWorld) with the 3D view; the sim, ratings, timings, controller and throw schemes are the lab's own and untouched.
   World (sim) coordinates: x downfield 0..120, y across 0..53.3, z up (yards). Three.js space: (x, -y, z) with Z up, so +y is screen right
   when looking downfield, as in the lab's BEHIND view. Everything here reads the sim state; nothing is written back. */

/* ---- camera (behind and above the QB; same feel as the lab's BEHIND view, src/camera.js) ---- */
const CAM3D = {
  BACK: 20,          /* 1.14 (owner's Madden clip: higher and farther back, the whole formation and most of the defense): 20 (was 16). yards behind the QB */
  HEIGHT: 15,        /* 1.14: 15 (was 12). yards above the grass */
  LOOK_AHEAD: 12, LOOK_AHEAD_PHONE: 5,     /* the camera looks at the grass this far ahead of the QB: sets the pitch (0.6: 14 -> 9, so the QB sits higher on the screen) */
  HFOV: 70,          /* degrees across at zoom 1 */
  FOLLOW_X: 2.5, FOLLOW_Y: 2.0,   /* follow speed (per second) */
  BALL_PULL: 0.35,   /* with the ball carried, the camera drifts this share of the way toward it */
  LEAD: 0.7, LEAD_FOLLOW: 2.2, SPRING: 1.4, TGT_EASE: 7, LOOK_UP_MAX: 5, RUN_SIDE: 3.5, LEAD_MAX: 11, LEAD_MAX_Y: 6, DEEP_ZOOM: 0.82,   /* 1.3: a deep ball: lead at most 11 yd ahead of the ball, and widen to 0.85x */
  YAC_BACK: 4, YAC_ZOOM: 1.2,
  RUN_BACK: 4.5, RUN_ZOOM: 1.3, RUN_UP: 5,   /* 1.3: on a run it frames from 4.5 yd behind the runner and zooms 1.3x, so he sits mid-screen and bigger */   /* 1.0: after the catch: this far further back, and no tighter than this zoom */
  DROP_BACK: 2.5, HOLD: true, HOLD_QB: 3,   /* 1.14 (Madden clip): through the drop the camera holds where it was at the snap; it backs up only once the QB drops more than HOLD_QB yd past that spot (so he stays in the frame) */    /* 1.0: yards the camera eases back while the QB holds the ball */   /* 0.95: with the ball in the air it frames the point 70% of the way from the ball to where it comes down, and follows 2.2x faster */
  LAT_MIN: 10, LAT_LEAD: 3,       /* the camera stays this far in from the sidelines */
};
/* ---- L3D 0.2: the TV sideline camera (high on the far sideline, offense going left to right, like a broadcast). RB / V switches BEHIND and TV. ---- */
const L3D_BETWEEN = { UP_HURRY: 2.5 };      /* 1.41 (#396): between plays the pack's engine (PPNEW.between) moves the men; a downed man's get-up runs UP_HURRY x faster once the engine has him walking */
const L3D_LINEUP = { ON: true, TOTAL: 3.15, MIN: 0.9, MAX_SPEED: 9 };      /* 1.38b (#384): in the game (play pack) the men are set TOTAL s after the whistle (CLASSIC's whistle-to-ready 3.1-3.2 s), at least MIN s of walking; no huddle. The lab page keeps its huddles */
const L3D_ROUTES = { ON: true, HELD: 0.85, AIR: 0.35, Q: 1.5 };      /* 1.38: routes after the snap as CLASSIC draws them: the rest of each route while the QB holds it, faded in the air, gone after the catch */
const L3D_QBFRAME = { ON: true, KEEP: 0.6, EDGE: 0.8, KEEP_V: 0.7 };      /* 1.36: while the QB holds the ball, he stays within KEEP of the half-width of the picture from its middle (BEHIND across, SIDE along), whatever the zoom */
const L3D_RET = { ON: true, AHEAD: 8, TURN_T: 1.1, TURN_DELAY: 0.25, TV_AHEAD: 0.6 };      /* 1.33 (bulletin #333, lab v1.53 interception returns): the camera frames AHEAD yd in front of the returner and swings round behind him (TURN_T s, from TURN_DELAY s after the pick), so he runs up the screen as an offense does; the side camera leads his way */
const CAM_TV = {
  SIDE: 24,          /* 1.10: 24 (was 28) and HEIGHT 34 (was 26): higher and steeper, like the broadcast's press-box camera (owner's clip 'two minute drive'). yards beyond the far sideline (the +y side, the same side as the lab's SIDE view, so the stick works the same) */
  HEIGHT: 34,        /* yards above the grass */
  VFOV_PRE: 31, VFOV_LIVE: 26,      /* 1.10: wide enough before the snap for all 22 and the field beyond, easing in over about a second and a half once the ball is live */
  VFOV: 27,          /* degrees, top to bottom */
  AIM_Y: 0.57,       /* 1.10: 0.57 (was 0.52) so the receiver on the camera's sideline isn't cut off by the bottom strip from the higher camera. it looks at this share of the field's width from the y = 0 sideline (0.5 = the middle) */
  AHEAD: 6,          /* it frames this far past the ball / the line */
  FOLLOW: 2.2,       /* follow speed (per second) */
};
const L3D_RUNCATCH = { ON: true, SP: 4, DEEP: 18, T: 0.3, YD: 3 };      /* 1.14 (owner's NFL deep-ball clip): a receiver still running at the catch keeps his running legs (the crouched catch pose at speed slid him); on a deep ball (thrown over DEEP yd past the line) his hands go up only for the last T s or YD yd (was 0.55 s / 6 yd), tracking it at full speed until then */
const L3D_DRIFT = { ON: true, CELL: 4, LIN0: 0.1, LIN1: 1.1, LIN_ME: 0.4, PACE0: 0.9, PACE1: 1.25, BEND0: 0.12, BEND1: 0.3, BEND_MAX: 3, HIPS: 0.3, HIP_UP: 0.1, HIP_FW: 0.02, HIP_W: 0.2, JOG: 5, FAR_T: 7 };      /* JOG: yd/s a far man jogs back at; FAR_T: at most s */      /* 1.29 between plays: linger LIN0-LIN1 s (shared by men who ended within a CELL-yd square, plus up to LIN_ME of their own), walk at PACE x the old time, on a path bowed BEND x its length (at most BEND_MAX yd); HIPS share walk with hands on hips */
const L3D_TKLAND = { ON: true, DOWN: 0.75, REACH: 0.55, V: 2.5, MAX: 1.6, T_AFTER: 0.25 };      /* 1.28: the tackler goes down with the runner 3 times in 4 (was half), and lands with his chest across the runner's hips: his hips REACH yd from the runner's, eased at V yd/s, not if over MAX yd away */
const L3D_STRIDE = { ON: true, FWD: 0.2, BACK: 0.3, FROM: 1.2, RAMP: 1.0, IN: 6, MAXLEN: 0.985 };      /* 1.27: share of the knee bend taken out while running (FWD) or backpedaling (BACK), from FROM yd/s, full RAMP later */
const L3D_QBTURN = { ON: true, DEG: 60, T0: 0.3, T1: 1.5 };      /* 1.38: 32 -> 60 deg (lab v1.69: the sim now keeps the QB facing downfield through his longer drop, so this turn is all of it; NFL 9/31/60/64 deg at 0.5/1/1.5/2 s) */
const L3D_QBCARRY = { ON: true, OUT: 0.26, DN: 0.12, SIDE: 0.05, W: 0.085, MAX_SP: 4.5 };      /* 1.25: the ball OUT yd in front of his chest bone, DN below it, SIDE toward his throwing side, hands W either side; off over MAX_SP yd/s (a scramble: one hand) */
const L3D_WALK = { MAX: 14, SPEED: 2.8, TIME: 4.2, HURRY: 0.35 };      /* 1.12 (owner: yes to calmer walks; a snap press still hurries them): walk back at about 2.8 yd/s (was 4.5), at most 4.2 s */      /* 1.6: HURRY: a snap press while they walk in hurries them to their spots in 0.35 s instead of snapping */      /* 1.5: between plays: start at most 14 yd out, jog in at about 5.5 yd/s, at most 2.6 s */
const L3D_LOOK = {
  BODY_H: 2.05,      /* a standing man in yards (about 6'2"); multiplied by the position's height factor */
  TURN: 7,           /* how fast a body turns to face its way (rad / s); 0.5: a touch calmer */
  POSE_RATE: 12,     /* how fast joints blend to a new pose (per second) */
  CONE_LEN: 24, CONE_HALF: 0.2,   /* the eye cone: yards long, half angle (rad) */
  CROWD: 6600, CROWD_LOW: 1600,   /* crowd cutouts at QUALITY HIGH / LOW */
  SHADOW_MAP: 2048, SHADOW_BOX: 46, /* one sun shadow map and the half size (yards) of the area it covers around the action */
};
const L3D_SET_KEY = 'pcLab3d.settings';
const L3D_WINDUP = 0.26;      /* 0.92: seconds of windup drawn before the ball leaves his hand (the sim's throw is instant) */
const L3D_SNAP_T = 0.3;
const L3D_BALL_AIR = 1.6;
const L3D_MOCAP_UP = true;
const L3D_SIGNALS = true;      /* 1.8 (owner: "refs act like refs", "coaches react"): officials signal (touchdown, incomplete, first down, whistle); coaches fold their arms and react to big plays */
const L3D_RUSHMV = { T: 0.55 };      /* 1.8 (#248): how long a rusher's counter move takes with his hands (s) */
const L3D_LUNGE = { FALL: 1.6, UP_FROM: 1.0, UP: 1.9, CATCH: 3.5 };      /* 1.8: a missed tackle's lunge: fall pace, where the get-up starts and its pace, and how fast (yd/s) he gains back on the sim once he is up */
const L3D_BLKFACE = { KEEP: 2.6, SWITCH: 0.5, RATE: 3.5, LIM_PASS: 1.45, LIM_RUN: 1.3 };      /* 1.9: a blocker's squared-up facing: keep his man within KEEP yd, switch only for one SWITCH yd closer, turn at most RATE rad/s */
const L3D_COVER = { ON: true, RUN: true, OPEN_SP: 3.8, OPEN: 1.75 };      /* 1.8: coverage facing before the throw: past OPEN_SP yd/s he opens his hips, at most OPEN rad from facing the QB */
const L3D_DIVE_LUNGE = true;      /* 1.9 (owner's film 12:17:32, 'defender tackler floating'): a dive at the ball (a breakup, an overthrow, a loose ball) is the capture lunge onto the grass too; the goalkeeper dive held him flat in the air at hip height after the whistle */
const L3D_TACKLE_CLIP = false;      /* 1.9 (owner's film 13:33, "still with the push tackle. cannot freeze on that"): the Mixamo tackle clip (a shove that ends in a held pose) no longer plays after the whistle; he walks, stands or goes down by how he moves, arms wrapped */
const L3D_CATCHZ = { ON: false,      /* off at 14:46 (owner: "pass at helmet is good") */ R: 5, CHEST: 1.32, SIM_MID: 1.55, K: 0.8, JIT: 0.22, MIN: 0.62, MAX: 2.25, LOW: 1.05 };      /* 1.9: the drawn catch height (yd): CHEST + (sim height - SIM_MID) x K + up to +-JIT a throw. The sim's arrivals sat around 1.1-1.8 yd, near the top of the helmet */
const L3D_BALLRING = true;      /* 1.9: the yellow ring under the ball carrier */
const L3D_POP = { ON: true, T: 0.9 };      /* 0.9 s (was 1.6) so it is gone as the lab's own flash (#296 play note) comes up */      /* 1.9: INCOMPLETE / INTERCEPTED / FUMBLE in big letters for T s */
const L3D_PUMP = { ELBOW: 1.45 };      /* 1.9: the ball carrier's free arm: elbow bend (rad) while he runs */
const L3D_JUMPCATCH = false;
const L3D_DECAL = true, L3D_DECAL_OUT = 0.02;      /* 1.9: jersey numbers and names as skinned decals on the cloth (model units out from the surface) */
const L3D_GROUND_HAND = 0.04;      /* 1.9: pre-snap, linemen's down hand to this height (yd); 0 turns it off */
const L3D_PILE_PUSH = false;
const L3D_CUT = { V: 1.6, ANG: 1.6, TURN: 12 };
const L3D_FLAGS = { ON: true, JUMP: 0.25 };      /* 1.10: in-page motion flags (see flagCheck) */
const L3D_TURNCAP = { ON: true, SLOW: 3.5, RATE: 4.4, BY_SPEED: [[1, 3.5], [3, 4.4], [5, 5.2], [7, 4.6], [99, 3.3]], DEAD: true };      /* 1.32 (NFL tracking, #327: p99 turn speed 150-300 deg/s slow, 200-420 at 3-5 yd/s, 130-200 over 7; ours ran p90 200-250, p99 up to 460): every man but the QB, at every speed, live and after the whistle: at most the rad/s of the first speed band he is under */      /* 1.22 (report card: the last 8 spins were 3.3-4 rad in 0.6 s, at the 5.2 cap): 4.4 rad/s up to 3.5 yd/s */
const L3D_HEADSLIP = { ON: true, ROLL: 0.36, NECK: 0.14, IN: 14, PITCH: 0.18 };      /* 1.23: IN 14 (was 6) and not waiting on the hands' reach, so the heads are aside at first contact; PITCH: each of the two spine bones turns this far back (rad), so a lineman in the push leans about 0.2 yd less (he leaned 0.5-0.6 yd, nearly flat) */      /* 1.22 (report card, 22 films: helmets 6.9 s, all OL against DL/LB in the push, each leaning 0.5-0.6 yd forward, heads only 0.12 yd apart sideways): a bigger slip, and the neck takes the head further to the same side */      /* 1.10: engaged linemen slip their heads to one side (each to his own left or right, the pair the same way, so the helmets pass beside each other), as on the broadcast */
const L3D_KEEPNOTE = { ON: true, T: 7, TOP: 0.16 };      /* 1.15: TOP: drawn at this share of the screen height from the top (0 = at the bottom, as before) */
const L3D_CONT = { ON: true, V: 13, TAU: 0.12, MAX: 6 };      /* 1.9: continuity: no drawn body moves faster than V yd/s; a bigger jump glides out with time constant TAU s (over MAX yd it is a new scene and cuts) */
const L3D_LOW = { ON: true, IN_BLOCK: 0.3, LINE: 0.3, BACK7: 0.32, SKILL: 0.14, CARRIER: 0.16, QB: 0.1, RUN_FROM: 1.5, RUN_SPAN: 4, RUN_MIN: 0.2, BACKPEDAL: 0.5 };      /* 1.8 (owner: "they stay lower"): hip bend (rad) by job once the ball is snapped; the knees bend twice as much */
const L3D_HUDDLE = { ON: true, OFF_BACK: 7, DEF_OUT: 9.5, DEF_CALL: 8, DEF_R0: 1.8, DEF_R1: 2.8, R: 1.9, IN: 3.6, HOLD: 1.4, BREAK_SPEED: 3.2, BREAK_MAX: 2.8 };      /* 1.12: IN 3.6 (was 2.4), BREAK_SPEED 3.2 (was 4.2): a calmer walk to the huddle and up to the line */      /* 1.7 (owner: "do ... 4"): huddles between plays: where, how big, how long the walk to it may take and how long they stay in it once all are there (s), how fast they break to the line */
const L3D_MOVES = { PLANT_A: 0.27, PLANT_B: 0.45, CUT_T: 0.25, CUT_B: 0.72, SPIN_T: 0.55, SPIN_A: 0.18, SPIN_B: 0.82, STIFF_T: 0.55 };      /* 1.7-1.8 (lab v0.88, v0.90): the spin plays the Soccer Spin clip from 18% to 82% of its length over 0.55 s; the stiff arm lasts 0.55 s */
const L3D_CAP = { UP: 0.118, R: 0.148 };      /* 1.7: the officials' cap: how far above the head bone it sits, and its radius (yd) */
const REF_BODY = { CHEST: 0.84, SHOULDER: 0.7 };
const PEOPLE = { STRIPE_K: 0.11 };
const CAP = { BAND: 0.68, FIT: 1.05, FIT_Z: 1.13, TOP: 1.1, TILT: 0.2, BILL: 0.34, BILL_DIP: 0.1 };      /* 1.7: the ball cap, in shares of his own head: band height (from the chin), crown fit, crown height over the skull, back tilt, bill length, bill droop */      /* 1.7: officials' shirt stripes per model unit (cm) across the body */      /* 1.7: officials' chest/shoulder bones shrunk to take the pads out of the shirt (1 = as the player model) */
const L3D_LINES = { los: 0x29d4cf, fd: 0xff7a1a };      /* 1.7 (owner: the line of scrimmage and first-down line were the blue and yellow of the X and Y routes): teal and orange, no route uses either */      /* 1.7: false = the old Mixamo get-up */      /* 1.0: how much bigger the ball is drawn in flight */      /* seconds the drawn shotgun snap takes */

const V3D = (function () {
  const T = THREE;      /* 1.39: the THREE in scope: the page's on the lab page, the pack's own inside pack\view.js */
  let SRC = null, PACK = null;      /* 1.34 (bulletin #341): ONE door for what the view reads. SRC returns the lab-like source (today's lab page: labdoor3d.js hands in LAB();
                                       the play pack: PPNEW.view hands in the game's play). PACK = the pack's mount options (canvas, teams), null on the lab page */
  const LAB = function () { return SRC ? SRC() : null; };
  const FW = CFG.FIELD_W, FL = CFG.FIELD_LEN;
  const set = { shadows: true, cone: true, quality: 'HIGH', bodies: 'PLAYER', physics: false };      /* 0.8: PLAYER = the football player model; MODELS = the 0.6 padded mannequin (shown as PADDED) */      /* physics falls: off by default (owner: 'way too loose and raggedy') */
  try { const o = JSON.parse(localStorage.getItem(L3D_SET_KEY) || '{}'); if (typeof o.shadows === 'boolean') set.shadows = o.shadows; if (typeof o.cone === 'boolean') set.cone = o.cone; if (o.quality === 'LOW') set.quality = 'LOW'; if (o.bodies === 'SHAPES') set.bodies = 'SHAPES'; if (o.bodies === 'PADDED') set.bodies = 'MODELS'; if (o.bodies === 'FIGURE') set.bodies = 'FIGURE'; if (o.physics === true) set.physics = true; if (o.flip === true) set.flip = true; } catch (e) {}
  if (/[?&]flip=1/.test(location.search)) set.flip = true; else if (/[?&]flip=0/.test(location.search)) set.flip = false;
  const PHONE = /[?&]phone=1/.test(location.search);      /* 1.16: the phone page (lab3d.html?phone=1, online pc/3d.html?phone=1): the lab's phone layout with the 3D view in it */
  if (PHONE && !/[?&]q=high/i.test(location.search)) { set.quality = 'LOW'; set.shadows = false; }
  if (PHONE) set.cone = false;
  if (PHONE) window.addEventListener('pointerdown', function (e) {      /* 1.18 (owner: "if click snap before they are set, it just gets them set"): like a snap key (snapgate3d.js), a tap on the right side
                                                                      (SNAP, or the PULL drag-to-snap) while the players still walk in lines them up instead of snapping; the next tap snaps */
    const lab = LAB(), st = lab && lab.sim && lab.sim.state; if (!st || st.phase !== 'pre' || !walking() || e.clientY < 34 || e.clientX < window.innerWidth * 0.55) return;
    hurry(); e.stopPropagation(); e.preventDefault(); }, true);      /* 1.18 (owner: "turn off the qb eyes cone for the phone app") */      /* lighter on a phone (&q=high for the full look) */
  if (set.bodies === 'FIGURE' && typeof L3D_FIGURE === 'undefined') set.bodies = 'PLAYER';
  function saveSet() { try { localStorage.setItem(L3D_SET_KEY, JSON.stringify(Object.assign({}, set, { bodies: set.bodies === 'MODELS' ? 'PADDED' : set.bodies }))); } catch (e) {} }
  const nextBodies = function (b) { let n = b; for (let i = 0; i < 4; i++) { n = n === 'PLAYER' ? 'FIGURE' : n === 'FIGURE' ? 'MODELS' : n === 'MODELS' ? 'SHAPES' : 'PLAYER'; if (!(n === 'FIGURE' && typeof L3D_FIGURE === 'undefined') && !(n === 'MODELS' && MOD.noMesh)) break; } return n; };      /* 1.16: skips a body the page doesn't have (the online copy has no FIGURE and no X Bot skin) */      /* 0.9: F9 / R3 cycle PLAYER, FIGURE, PADDED, SHAPES */
  const V = (x, y, z) => new T.Vector3(x, -y, z || 0);
  let R = null, scene, camera, sun, failed = false, glCanvas = null;
  const fps = { n: 0, t0: performance.now(), val: 0 };
  /* 1.10 (owner: "some kind of feedback loop"): while he plays, cheap checks flag moments that look wrong (a body jumping, sliding with still legs, a spin in place);
     the flags of the play are written into the film he saves with M, as l3dFlags, so every saved film says where to look. V3D.flags() lists them */
  const FLAGS = { cur: [], prev: [], st: null };
  function flagAdd(pl, state, kind, v) { const L = FLAGS.cur; if (L.length > 60) return; const t = +(state.t || 0).toFixed(2); if (L.some(function (f) { return f.id === pl.id && f.kind === kind && Math.abs(f.t - t) < 0.5; })) return; L.push({ t: t, ph: state.phase, id: pl.id, no: jerseyNo(pl), pos: pl.pos, side: pl.side, kind: kind, v: +v.toFixed(2) }); }
  function flagCheck(pl, d, state, mv, dt, live) {
    if (FLAGS.st !== state) { if (FLAGS.cur.length || FLAGS.st) FLAGS.prev = FLAGS.cur; FLAGS.cur = []; FLAGS.st = state; }
    if (mv > L3D_FLAGS.JUMP + 14 * dt) flagAdd(pl, state, 'jump', mv);      /* faster than 14 yd/s plus a margin (the continuity guard allows 13) */
    const rs = d.rsF || 0, slid = rs > 1.5 && (d.pSp || 0) < 0.45 * rs && (d.oneW || 0) < 0.5 && !d.pin;
    d.flSl = slid ? (d.flSl || 0) + dt : 0; if (d.flSl > 0.15) { flagAdd(pl, state, 'slide', rs); d.flSl = -1; }
    if (live) { if (d.flS !== state) { d.flY = []; d.flS = state; } d.flY = d.flY || []; d.flY.push([state.t, d.yaw || 0]); while (d.flY.length && state.t - d.flY[0][0] > 0.6) d.flY.shift(); if (d.flY.length > 3 && Math.abs((d.yaw || 0) - d.flY[0][1]) > 2.6 && rs < 3) { flagAdd(pl, state, 'twirl', Math.abs((d.yaw || 0) - d.flY[0][1])); d.flY = []; } }
  }
  function filmHook() { if (window.FileSystemWritableFileStream && !FileSystemWritableFileStream.prototype.__l3d) {      /* the lab saves films through a folder handle: add the flags to the film text on its way out */
    const w0 = FileSystemWritableFileStream.prototype.write; FileSystemWritableFileStream.prototype.__l3d = true;
    FileSystemWritableFileStream.prototype.write = function (x) { try { if (L3D_FLAGS.ON && typeof x === 'string' && x.slice(0, 7) === '{"ver":' && x.indexOf('"film":') > 0) { const o = JSON.parse(x); if (!o.l3dFlags) { const st = LAB() && LAB().sim && LAB().sim.state; o.l3dFlags = (st && st.phase !== 'pre' && FLAGS.st === st) ? FLAGS.cur.slice() : FLAGS.prev.slice(); o.l3dVer = L3D_VERSION; x = JSON.stringify(o); } } } catch (e) {} return w0.call(this, x); };
  } } const brV = new THREE.Vector3();
  const PERF_LOG = { MS: 22, N: 120, list: [] }; let lastNowP = 0;
  /* 1.9 (owner 15:23: "i need a way to zoom in and the camera still follow the play"): in the BEHIND and SIDE views the mouse wheel or + / - zooms in and out (0 resets),
     and the camera keeps following as before. It is remembered between visits. Not in FREE (its own wheel zoom) or the replay's ORBIT */
  const UZOOM = { k: 1, MIN: 0.7, MAX: 3.0 }; try { const z0 = parseFloat(localStorage.getItem('l3d.zoom')); if (z0 > 0) UZOOM.k = Math.max(UZOOM.MIN, Math.min(UZOOM.MAX, z0)); } catch (e) {}
  const uzSet = function (k) { UZOOM.k = Math.max(UZOOM.MIN, Math.min(UZOOM.MAX, k)); try { localStorage.setItem('l3d.zoom', String(UZOOM.k)); } catch (e) {} const lab = LAB(); if (lab) { lab.toast = 'ZOOM ' + UZOOM.k.toFixed(2) + 'x   (WHEEL or + / -, 0 = RESET)'; lab.toastT = 1.2; } };
  const uzOk = function () { return !PACK && view !== 'free' && !(window.RP3D && RP3D.state.on && RP3D.state.cam === 'ORBIT'); };
  window.addEventListener('wheel', function (e) { if (!uzOk()) return; uzSet(UZOOM.k * Math.pow(1.0015, -e.deltaY * (e.deltaMode === 1 ? 33 : 1))); }, { passive: true });
  window.addEventListener('keydown', function (e) { if (!uzOk()) return; if (e.key === '=' || e.key === '+') uzSet(UZOOM.k * 1.12); else if (e.key === '-' || e.key === '_') uzSet(UZOOM.k / 1.12); else if (e.key === '0') uzSet(1); }, true);
  let lastNow = 0, lastState = null, camS = null, dtR = 0, view = 'behind', viewSeen = null, labCam = null;

  /* ---------------- set up ---------------- */
  function init() {
    glCanvas = PACK && PACK.canvas ? PACK.canvas : document.getElementById('gl');
    try { R = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { failed = true; console.error('L3D: no WebGL', e); return; }
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
    applied = ''; if (scene) return;      /* 1.34: mounted again after dispose(): a new renderer, the same scene (its GPU copies are made again on the first draw) */
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(40, 16 / 9, 0.5, 900); camera.up.set(0, 0, 1);
    scene.background = skyTex();
    scene.fog = new T.Fog(0x8fa9c9, 220, 520);
    scene.add(new T.HemisphereLight(0xcfe0ff, 0x3d5a2a, 1.25));
    sun = new T.DirectionalLight(0xfff1d8, 2.2);
    sun.castShadow = true; sun.shadow.mapSize.set(L3D_LOOK.SHADOW_MAP, L3D_LOOK.SHADOW_MAP);
    const sc = sun.shadow.camera, B = L3D_LOOK.SHADOW_BOX; sc.left = -B; sc.right = B; sc.top = B; sc.bottom = -B; sc.near = 1; sc.far = 200; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun); scene.add(sun.target);
    buildField(); buildStadium(); buildMarks(); loadModels();
    if (!PACK) window.addEventListener('keydown', function (e) {
      if (e.key === 'F6') { set.shadows = !set.shadows; saveSet(); e.preventDefault(); }
      else if (e.key === 'F7') { set.cone = !set.cone; saveSet(); e.preventDefault(); }
      else if (e.key === 'F8') { set.quality = set.quality === 'HIGH' ? 'LOW' : 'HIGH'; saveSet(); e.preventDefault(); }
      else if (e.key === 'F10') { set.physics = !set.physics; saveSet(); e.preventDefault(); }
      else if (e.key === 'F2') { set.flip = !set.flip; saveSet(); e.preventDefault(); }      /* 1.20: F2 flips the SIDE view */
      else if (e.key === 'F9') { set.bodies = nextBodies(set.bodies); saveSet(); e.preventDefault(); }
    });
  }
  function skyTex() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#2f5f9e'); gr.addColorStop(0.55, '#7ea6d6'); gr.addColorStop(1, '#d9e4ee'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  /* ---------------- the field: one canvas texture (stripes, noise, lines, hashes, numbers, end zones) ---------------- */
  let fieldMat = null, fieldKey = '';
  function buildField() {
    const apron = new T.Mesh(new T.PlaneGeometry(FL + 60, FW + 44), new T.MeshLambertMaterial({ color: 0x2e6b31 }));
    apron.position.copy(V(FL / 2, FW / 2, -0.02)); apron.receiveShadow = true; scene.add(apron);
    const track = new T.Mesh(new T.PlaneGeometry(FL + 60, 6), new T.MeshLambertMaterial({ color: 0x8a6a4a }));   /* a running track strip in front of each stand */
    [-19, FW + 19].forEach(function (y) { const m = track.clone(); m.position.copy(V(FL / 2, y, -0.015)); m.receiveShadow = true; scene.add(m); });
    fieldMat = new T.MeshLambertMaterial({ color: 0xffffff });
    const f = new T.Mesh(new T.PlaneGeometry(FL, FW), fieldMat); f.position.copy(V(FL / 2, FW / 2, 0)); f.receiveShadow = true; scene.add(f);
  }
  function teamsNow() {
    if (PACK && PACK.teams) return PACK.teams;      /* 1.34: the game's teams (nm, lk.c, lk.d) */
    const lab = LAB(), g = lab && lab.mode === 'game' && lab.game;
    return g ? { off: g.teams.me, def: g.teams.cpu } : { off: TEAM_A, def: TEAM_B };
  }
  function paintField(off, def) {
    const SX = 34, SY = 38, c = document.createElement('canvas'); c.width = Math.round(FL * SX); c.height = Math.round(FW * SY);
    const g = c.getContext('2d'); g.setTransform(SX, 0, 0, SY, 0, 0);
    for (let x = 0; x < FL; x += 5) { g.fillStyle = (x < 10 || x >= 110) ? '#2f7f3a' : (x / 5) % 2 ? '#3f9b3b' : '#47a843'; g.fillRect(x, 0, 5, FW); }
    g.fillStyle = off.lk.c; g.fillRect(0, 0, 10, FW); g.fillStyle = def.lk.c; g.fillRect(110, 0, 10, FW);
    /* grass noise: a small random tile laid over everything */
    const n = document.createElement('canvas'); n.width = n.height = 128; const ng = n.getContext('2d'), id = ng.createImageData(128, 128);
    for (let i = 0; i < id.data.length; i += 4) { const v = Math.random(); id.data[i] = id.data[i + 1] = id.data[i + 2] = v < 0.5 ? 0 : 255; id.data[i + 3] = Math.floor(Math.abs(v - 0.5) * 60); }
    ng.putImageData(id, 0, 0);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, c.width, c.height); g.restore();
    g.fillStyle = 'rgba(0,0,0,.06)'; for (let x = 10; x < 110; x += 10) g.fillRect(x, 0, 5, FW);   /* the mowing direction shows as a soft darker band */
    g.fillStyle = '#f4f7f2';
    const line = (x, w) => g.fillRect(x - w / 2, 0, w, FW);
    for (let x = 10; x <= 110; x += 5) line(x, x === 10 || x === 110 ? 0.22 : 0.13);
    g.fillRect(0, 0, FL, 0.3); g.fillRect(0, FW - 0.3, FL, 0.3); g.fillRect(0, 0, 0.3, FW); g.fillRect(FL - 0.3, 0, 0.3, FW);
    for (let x = 11; x < 110; x++) { if (x % 5 === 0) continue; [[0.4, 0.7], [23.6, 0.7], [29.0, 0.7], [FW - 1.1, 0.7]].forEach(function (h) { g.fillRect(x - 0.05, h[0], 0.1, h[1]); }); }
    /* yard numbers lying on the grass, read from their own sideline (as painted on a real field) */
    const txt = function (str, x, y, rot, size, fill, stroke) { g.save(); g.setTransform(SX, 0, 0, SY, 0, 0); g.translate(x, y); g.rotate(rot); g.scale(1 / 40, 1 / 40); g.font = 'bold ' + Math.round(size * 40) + 'px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (stroke) { g.lineWidth = 8; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(str, 0, 0); } g.fillStyle = fill; g.fillText(str, 0, 0); g.restore(); };
    g.fillStyle = 'rgba(255,255,255,.92)';
    for (let j = 1; j <= 9; j++) {
      const x = 10 + j * 10, t = String(Math.min(j * 10, 100 - j * 10));
      txt(t, x, FW - 8.0, 0, 2.2, 'rgba(255,255,255,.92)'); txt(t, x, 8.0, Math.PI, 2.2, 'rgba(255,255,255,.92)');
      /* direction arrows next to the numbers (point toward the nearer goal) */
      if (j !== 5) { const d = j < 5 ? -1 : 1; [FW - 8.0, 8.0].forEach(function (yy) { g.beginPath(); g.moveTo(x + d * 2.7, yy); g.lineTo(x + d * 2.1, yy - 0.35); g.lineTo(x + d * 2.1, yy + 0.35); g.closePath(); g.fill(); }); }
    }
    /* end zone lettering (each reads from the field of play) */
    const ez = function (x0, rot, team) { g.save(); g.setTransform(SX, 0, 0, SY, 0, 0); g.translate(x0 + 5, FW / 2); g.rotate(rot); g.scale(1 / 40, 1 / 40); g.font = '900 240px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const nm = team.nm.split(' ').slice(-1)[0], w = g.measureText(nm).width, k = Math.min(1, (FW - 8) * 40 / w); g.scale(k, 1);
      g.lineWidth = 14; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(nm, 0, 0); g.fillStyle = team.lk.d === team.lk.c ? '#ffffff' : team.lk.d; g.fillText(nm, 0, 0); g.restore(); };
    ez(110, Math.PI / 2, def); ez(0, -Math.PI / 2, off);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = R.capabilities.getMaxAnisotropy(); tx.generateMipmaps = true; tx.minFilter = T.LinearMipmapLinearFilter;
    if (fieldMat.map) fieldMat.map.dispose(); fieldMat.map = tx; fieldMat.needsUpdate = true;
  }

  /* ---------------- stadium: stands, crowd cutouts, light towers ---------------- */
  let crowd = null;
  function buildStadium() {
    const concrete = new T.MeshLambertMaterial({ color: 0x8b8f99 }), wall = new T.MeshLambertMaterial({ color: 0x1f2b44 });
    const seats = [];       /* rows the crowd sits on: {x0,x1,y,z,dir} (dir: which way across is "back") */
    const parts = new Map();      /* boxes are merged per material: a few draw calls for the whole stadium */
    const box = function (cx, cy, cz, sx, sy, sz, m) { const g = new T.BoxGeometry(sx, sy, sz); g.translate(cx, -cy, cz); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g); };
    /* side stands (both sidelines), 3 tiers stepping back and up */
    [-1, 1].forEach(function (s) {
      const yb = s < 0 ? -22 : FW + 22;
      box(FL / 2, yb, 1.2, FL + 50, 0.6, 2.4, wall);   /* the wall in front of the stand (with team-colored trim later) */
      for (let k = 0; k < 24; k++) { const y = yb + s * (1 + k * 1.3), z = 2.4 + k * 0.85; box(FL / 2, y, z / 2, FL + 50, 1.3, z, concrete); seats.push({ x0: -20, x1: FL + 20, y: y, z: z, along: 'x' }); }
    });
    /* end zone stands (behind both goal posts) */
    [-1, 1].forEach(function (s) {
      const xb = s < 0 ? -16 : FL + 16;
      box(xb, FW / 2, 1.2, 0.6, FW + 40, 2.4, wall);
      for (let k = 0; k < 18; k++) { const x = xb + s * (1 + k * 1.3), z = 2.4 + k * 0.95; box(x, FW / 2, z / 2, 1.3, FW + 40, z, concrete); seats.push({ x0: -16, x1: FW + 16, y: x, z: z, along: 'y' }); }
    });
    parts.forEach(function (gs, m) { const mesh = new T.Mesh(T.BufferGeometryUtils.mergeGeometries(gs), m); scene.add(mesh); gs.forEach(function (g) { g.dispose(); }); });
    /* goal posts */
    const gp = new T.MeshLambertMaterial({ color: 0xffd400 });
    [0, FL].forEach(function (x) {
      const post = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 3.3, 8), gp); post.rotation.x = Math.PI / 2; post.position.copy(V(x + (x ? 1 : -1), FW / 2, 1.65)); scene.add(post);
      const bar = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 6.2, 8), gp); bar.position.copy(V(x + (x ? 1 : -1), FW / 2, 3.3)); scene.add(bar);
      [-3.08, 3.08].forEach(function (dy) { const u = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 10, 8), gp); u.rotation.x = Math.PI / 2; u.position.copy(V(x + (x ? 1 : -1), FW / 2 + dy, 8.3)); scene.add(u); });
    });
    /* crowd: instanced little boxes in random shirt colours (mostly the two teams), shuffled so a lower count thins every stand evenly */
    const pts = [];
    seats.forEach(function (r, ri) {
      const step = 1.25, n = Math.floor((r.x1 - r.x0) / step);
      for (let i = 0; i < n; i++) if (Math.random() < 0.9) pts.push(r.along === 'x' ? [r.x0 + i * step + Math.random() * 0.4, r.y, r.z] : [r.y, r.x0 + i * step + Math.random() * 0.4, r.z]);
    });
    for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = pts[i]; pts[i] = pts[j]; pts[j] = t; }
    const N = Math.min(L3D_LOOK.CROWD, pts.length);
    crowd = new T.InstancedMesh(new T.BoxGeometry(0.62, 0.5, 0.95), new T.MeshLambertMaterial({ color: 0xffffff }), N);
    const m = new T.Matrix4(), col = new T.Color(), cols = [];
    crowd.userData.recolor = function (a, b) {
      for (let i = 0; i < N; i++) { const r = Math.random(); col.set(r < 0.3 ? a : r < 0.5 ? b : ['#e8e2d6', '#30343c', '#9a3b2f', '#4a5f8a', '#c9b37a', '#6b6b6b', '#d9d9d9'][Math.floor(Math.random() * 7)]); col.multiplyScalar(0.7 + Math.random() * 0.4); crowd.setColorAt(i, col); }
      crowd.instanceColor.needsUpdate = true;
    };
    for (let i = 0; i < N; i++) { const p = pts[i]; m.makeTranslation(p[0], -p[1], p[2] + 0.48); crowd.setMatrixAt(i, m); cols.push(0); }
    crowd.userData.recolor('#2b66ff', '#d23a3a');
    scene.add(crowd);
    /* light towers at the four corners */
    const pole = new T.MeshLambertMaterial({ color: 0x5a606c }), lamp = new T.MeshBasicMaterial({ color: 0xfffbe6 });
    [[-24, -30], [FL + 24, -30], [-24, FW + 30], [FL + 24, FW + 30]].forEach(function (q) {
      const p = new T.Mesh(new T.CylinderGeometry(0.5, 0.8, 46, 8), pole); p.rotation.x = Math.PI / 2; p.position.copy(V(q[0], q[1], 23)); scene.add(p);
      const h = new T.Mesh(new T.BoxGeometry(6, 1, 4), pole); h.position.copy(V(q[0], q[1], 47)); scene.add(h);
      const l = new T.Mesh(new T.BoxGeometry(5.6, 1.1, 3.6), lamp); l.position.copy(V(q[0] + (q[0] < 0 ? 0.3 : -0.3), q[1] + (q[1] < 0 ? 0.3 : -0.3), 47)); scene.add(l);
    });
  }

  /* ---------------- marks on the grass ---------------- */
  const M = {};
  function flatMat(color, op) { return new T.MeshBasicMaterial({ color: color, transparent: true, opacity: op === undefined ? 1 : op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); }
  function buildMarks() {
    M.los = new T.Mesh(new T.PlaneGeometry(0.28, FW), flatMat(L3D_LINES.los, 0.9)); M.los.renderOrder = 2; scene.add(M.los);
    M.fd = new T.Mesh(new T.PlaneGeometry(0.28, FW), flatMat(L3D_LINES.fd, 0.95)); M.fd.renderOrder = 2; scene.add(M.fd);
    M.ringGeo = new T.RingGeometry(0.86, 1, 40);
    M.rings = [];            /* receiver rings (button colours) */
    M.landing = new T.Mesh(new T.RingGeometry(0.9, 1, 48), flatMat(0xffffff, 0.95)); M.landing.renderOrder = 3; scene.add(M.landing);
    M.runRing = new T.Mesh(new T.RingGeometry(1.0, 1.2, 40), flatMat(0xffd400, 0.95)); M.runRing.renderOrder = 3; scene.add(M.runRing);
    M.ballRing = new T.Mesh(new T.RingGeometry(0.62, 0.78, 40), flatMat(0xffd400, 0.95)); M.ballRing.renderOrder = 3; M.ballRing.visible = false; scene.add(M.ballRing);      /* 1.9 (owner: "need some indicator of who has the ball. maybe a circle"): under whoever has the ball, and on the man who had it after the whistle */
    M.aimRings = [];
    M.routes = {};           /* key -> mesh */
    /* eye cone: a flat sector with a fading texture */
    const cc = document.createElement('canvas'); cc.width = 128; cc.height = 4; const g = cc.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 0);
    gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 4);
    const ct = new T.CanvasTexture(cc);
    const geo = new T.BufferGeometry(), seg = 16, pos = [], uv = [], idx = [];
    pos.push(0, 0, 0); uv.push(0, 0.5);
    for (let i = 0; i <= seg; i++) { const a = -L3D_LOOK.CONE_HALF + 2 * L3D_LOOK.CONE_HALF * i / seg; pos.push(Math.cos(a) * L3D_LOOK.CONE_LEN, Math.sin(a) * L3D_LOOK.CONE_LEN, 0); uv.push(1, 0.5); }
    for (let i = 1; i <= seg; i++) idx.push(0, i, i + 1);
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const cm = flatMat(0xfff3a0, 1); cm.map = ct; cm.side = T.DoubleSide;
    M.cone = new T.Mesh(geo, cm); M.cone.renderOrder = 1; scene.add(M.cone);
    M.aimLine = null;
    /* the ball and its ground blob */
    const bg = new T.SphereGeometry(0.095, 16, 10); bg.scale(1.62, 1, 1);      /* 1.6: real size, 11 in long and 6.7 in thick (it was 20 in long, almost twice too big) */
    M.ball = new T.Group(); const bm = new T.Mesh(bg, new T.MeshLambertMaterial({ color: 0x7a3d14 })); bm.castShadow = true; M.ball.add(bm);
    const lace = new T.Mesh(new T.BoxGeometry(0.09, 0.014, 0.01), new T.MeshBasicMaterial({ color: 0xffffff })); lace.position.z = 0.093; M.ball.add(lace);      /* 1.7 (owner: "the white lines on the ball are over sized"): laces and stripes sized for the real-size ball (they were left at the old ball's size, the stripes standing out past its skin) */
    [-0.095, 0.095].forEach(function (x) { const s = new T.Mesh(new T.TorusGeometry(0.075, 0.0055, 4, 20), new T.MeshBasicMaterial({ color: 0xf2f2f2 })); s.rotation.y = Math.PI / 2; s.position.x = x; M.ball.add(s); });
    M.ballSpin = bm; M.ball.userData.lace = lace; scene.add(M.ball);
    { const tg = new T.BufferGeometry(), N = 26; tg.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); tg.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 3), 3)); tg.setDrawRange(0, 0);
      M.trail = new T.Line(tg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false })); M.trail.frustumCulled = false; M.trail.userData.pts = []; scene.add(M.trail); }      /* 1.0: a faint trail behind a ball in the air */
    const sh = document.createElement('canvas'); sh.width = sh.height = 64; const sg = sh.getContext('2d'), rg = sg.createRadialGradient(32, 32, 2, 32, 32, 32); rg.addColorStop(0, 'rgba(0,0,0,.55)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = rg; sg.fillRect(0, 0, 64, 64);
    const bsm = flatMat(0x000000, 1); bsm.map = new T.CanvasTexture(sh); bsm.color.set(0xffffff);
    M.ballBlob = new T.Mesh(new T.PlaneGeometry(0.9, 0.6), bsm); M.ballBlob.renderOrder = 4; scene.add(M.ballBlob);
  }
  function ringMesh(list, i, color, op) {
    if (!list[i]) { list[i] = new T.Mesh(M.ringGeo, flatMat(color, op)); list[i].renderOrder = 3; scene.add(list[i]); }
    const m = list[i]; m.material.color.set(color); m.material.opacity = op; m.visible = true; return m;
  }
  /* a dashed route as flat quads on the grass */
  function routeMesh(pts, color) {
    const pos = [], idx = []; let carry = 0; const DASH = 0.9, GAP = 0.55, Wd = 0.17;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.01) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, nx = -uy * Wd, ny = ux * Wd;
      let s = carry;
      while (s < len) {
        const e = Math.min(len, s + DASH); if (e > s) { const n = pos.length / 3, x0 = a[0] + ux * s, y0 = a[1] + uy * s, x1 = a[0] + ux * e, y1 = a[1] + uy * e;
          pos.push(x0 + nx, -(y0 + ny), 0.03, x0 - nx, -(y0 - ny), 0.03, x1 - nx, -(y1 - ny), 0.03, x1 + nx, -(y1 + ny), 0.03); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
        s += DASH + GAP;
      }
      carry = s - len;
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const m = new T.Mesh(geo, flatMat(color, 0.95)); m.material.side = T.DoubleSide; m.renderOrder = 2; scene.add(m); return m;
  }

  /* ---------------- players: bodies built from simple shapes ---------------- */
  const SIZE = { OL: [1.34, 1.02, 1.3], DL: [1.28, 1.01, 1.22], LB: [1.13, 1.0, 1.08], TE: [1.14, 1.02, 1.08], RB: [1.08, 0.93, 1.05], WR: [0.9, 1.0, 0.9], DB: [0.9, 0.98, 0.9], QB: [1.0, 1.01, 0.97], K: [0.9, 0.96, 0.9] };   /* [width, height, depth] factors */
  const SKIN = ['#8d5a3b', '#6b4226', '#c68a5e', '#e0b08a', '#a86f48', '#f0c9a4', '#5a3720'];
  function hashOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function jerseyNo(pl) {
    const h = hashOf(String(pl.id)), R0 = { QB: [1, 19], RB: [20, 39], WR: [10, 19], TE: [80, 89], OL: [60, 79], DL: [90, 99], LB: [50, 59], DB: [20, 39], K: [1, 9] }[pl.pos] || [1, 99];
    if (pl.pos === 'WR' && h % 3 === 0) return 80 + h % 10;
    return R0[0] + h % (R0[1] - R0[0] + 1);
  }
  const matCache = {}, numCache = {};
  function lam(c) { if (!matCache[c]) matCache[c] = new T.MeshLambertMaterial({ color: c }); return matCache[c]; }
  const nameCache = {};
  function nameMat(t, fill, edge) {
    const k = t + fill + edge; if (nameCache[k]) return nameCache[k];
    const c = document.createElement('canvas'); c.width = 512; c.height = 112; const g = c.getContext('2d'); let fs = 84;
    g.font = 'bold ' + fs + 'px Arial Black, Arial, sans-serif'; while (g.measureText(t).width > 480 && fs > 30) { fs -= 4; g.font = 'bold ' + fs + 'px Arial Black, Arial, sans-serif'; }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = edge; g.strokeText(t, 256, 60); g.fillStyle = fill; g.fillText(t, 256, 60);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    const m = new T.MeshLambertMaterial({ map: tx, transparent: true, alphaTest: 0.2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    return (nameCache[k] = m);
  }
  function numMat(n, fill, edge) {
    const k = n + fill + edge; if (numCache[k]) return numCache[k];
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.font = 'bold 92px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 10; g.strokeStyle = edge; g.strokeText(String(n), 64, 70); g.fillStyle = fill; g.fillText(String(n), 64, 70);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return (numCache[k] = new T.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.2 }));
  }
  function contrast(a, b) { const l = h => { const n = parseInt(h.slice(1), 16); return 0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); }; return Math.abs(l(a) - l(b)); }
  const pivot = function (parent, x, y, z) { const o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const cap = function (parent, r, len, mat) { const g = new T.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 10); g.rotateX(Math.PI / 2); g.translate(0, 0, -len / 2); const m = new T.Mesh(g, mat); m.castShadow = true; parent.add(m); return m; };
  function buildBody(pl, uni) {
    const sz = SIZE[pl.pos] || SIZE.QB, bs = typeof PC_BODY_SIZE !== 'undefined' && PC_BODY_SIZE[pl.pos];      /* the lab's own body sizes (config.js, v0.45) when it has them */
    const ps = pl.size && pl.size.h ? pl.size : bs;      /* 0.97 (lab v0.64): the man's own height and width when the sim gives them */
    const H = ps ? ps.h : L3D_LOOK.BODY_H * sz[1], wk = ps ? ps.w / 0.62 : sz[0], dk = ps ? Math.max(0.85, Math.min(1.35, ps.w / 0.62)) : sz[2];
    const sk = SKIN[hashOf(String(pl.id) + 's') % SKIN.length];
    const jersey = lam(uni.jersey), pants = lam(uni.pants), trim = lam(uni.trim), helmet = new T.MeshPhongMaterial({ color: uni.helmet, shininess: 70, specular: 0x666666 }), skin = lam(sk), shoe = lam('#151515'), mask = lam('#c8c8c8');
    const sock = lam(contrast(uni.pants, uni.trim) > 40 ? uni.trim : (contrast(uni.pants, uni.jersey) > 40 ? uni.jersey : '#f2f2f2'));
    const root = new T.Group(), body = pivot(root, 0, 0, 0), hips = pivot(body, 0, 0, H * 0.5);
    const thigh = H * 0.25, shin = H * 0.25, legR = 0.075 * wk, hipW = 0.11 * wk;
    const legs = [hipW, -hipW].map(function (y) {
      const hp = pivot(hips, 0, y, 0); cap(hp, legR * 1.12, thigh + 0.04, pants);
      const kn = pivot(hp, 0, 0, -thigh); const s = cap(kn, legR * 0.92, shin * 0.92, sock);
      const sh = new T.Mesh(new T.BoxGeometry(0.28, 0.13, 0.1), shoe); sh.position.set(0.06, 0, -shin + 0.03); kn.add(sh);
      return { hip: hp, knee: kn };
    });
    const torsoLen = H * 0.3, tw = 0.5 * wk, td = 0.3 * dk;
    const torso = pivot(hips, 0, 0, 0);
    const tg = new T.CylinderGeometry(0.5, 0.4, 1, 16, 1); tg.rotateX(Math.PI / 2); const tm = new T.Mesh(tg, jersey); tm.scale.set(td, tw, torsoLen); tm.position.z = torsoLen / 2; tm.castShadow = true; torso.add(tm);      /* L3D 0.2: a rounded, tapered torso (chest wider than the waist) */
    const hipG = new T.SphereGeometry(0.5, 14, 8); const hipM = new T.Mesh(hipG, pants); hipM.scale.set(td * 0.88, tw * 0.86, 0.26); hipM.position.z = -0.02; hipM.castShadow = true; torso.add(hipM);
    const belt = new T.Mesh(new T.CylinderGeometry(0.42, 0.41, 0.07, 16), lam('#1a1a1a')); belt.rotation.x = Math.PI / 2; belt.scale.set(td, tw, 1); belt.position.z = 0.04; torso.add(belt);
    const padG = new T.SphereGeometry(0.5, 14, 10); const pad = new T.Mesh(padG, jersey); pad.scale.set(td * 1.25, tw * 1.42, 0.34); pad.position.z = torsoLen - 0.04; pad.castShadow = true; torso.add(pad);
    const sleeveG = new T.SphereGeometry(0.5, 10, 8); [1, -1].forEach(function (sd) { const sl = new T.Mesh(sleeveG, trim); sl.scale.set(0.2 * dk, 0.2 * wk, 0.1); sl.position.set(0, sd * tw * 0.66, torsoLen - 0.2); torso.add(sl); });      /* trim on the sleeves */   /* a band of trim across the chest */
    /* numbers front and back */
    const n = jerseyNo(pl), nm = numMat(n, uni.trim === uni.jersey ? '#ffffff' : uni.trim, contrast(uni.trim, '#000000') > 120 ? '#111111' : '#ffffff');
    const ng = new T.PlaneGeometry(tw * 0.85, tw * 0.85);
    const back = new T.Mesh(ng, nm); back.rotation.order = 'ZYX'; back.rotation.set(Math.PI / 2, 0, -Math.PI / 2); back.position.set(-td / 2 - 0.006, 0, torsoLen * 0.48); torso.add(back);
    const front = new T.Mesh(ng, nm); front.rotation.order = 'ZYX'; front.rotation.set(Math.PI / 2, 0, Math.PI / 2); front.position.set(td / 2 + 0.006, 0, torsoLen * 0.42); front.scale.set(0.7, 0.7, 1); torso.add(front);
    /* head */
    const neck = pivot(torso, 0, 0, torsoLen + 0.05);
    const nk = new T.Mesh(new T.CylinderGeometry(0.06 * wk, 0.07 * wk, 0.12, 8), skin); nk.rotation.x = Math.PI / 2; nk.position.z = 0.02; neck.add(nk);
    const head = pivot(neck, 0, 0, 0.08);
    const hr = 0.165; const hg = new T.SphereGeometry(hr, 18, 14); const hm = new T.Mesh(hg, helmet); hm.scale.set(1.12, 0.98, 1.0); hm.position.z = hr * 0.85; hm.castShadow = true; head.add(hm);
    const face = new T.Mesh(new T.SphereGeometry(hr * 0.62, 10, 8), skin); face.position.set(hr * 0.62, 0, hr * 0.62); head.add(face);
    const st = new T.Mesh(hg, trim); st.scale.set(1.14, 0.2, 1.02); st.position.z = hr * 0.85; head.add(st);   /* the helmet stripe: a thin slice of a slightly bigger helmet, front to back over the top */
    [0.55, 0.8].forEach(function (zz) { const b = new T.Mesh(new T.TorusGeometry(hr * 1.16, 0.014, 4, 14, Math.PI * 0.9), mask); b.rotation.set(0, 0, -Math.PI * 0.45); b.position.set(0.02, 0, hr * zz); head.add(b); });
    const bar = new T.Mesh(new T.BoxGeometry(0.02, 0.02, hr * 0.7), mask); bar.position.set(hr * 1.12, 0, hr * 0.55); head.add(bar);
    /* arms */
    const ua = H * 0.17, fa = H * 0.16, ar = 0.055 * wk;
    const arms = [tw * 0.62, -tw * 0.62].map(function (y) {
      const sh = pivot(torso, 0, y, torsoLen - 0.08); cap(sh, ar * 1.15, ua, jersey);
      const el = pivot(sh, 0, 0, -ua); cap(el, ar * 0.9, fa, skin).castShadow = false;
      const gl = lam(pl.pos === 'OL' || pl.pos === 'DL' || pl.pos === 'WR' || pl.pos === 'DB' || pl.pos === 'TE' ? (pl.pos === 'WR' || pl.pos === 'DB' ? uni.trim : '#f2f2f2') : sk);
      const hand = new T.Mesh(new T.SphereGeometry(ar * 1.15, 10, 8), gl); hand.scale.set(0.9, 0.6, 1.45); hand.position.z = -fa - ar * 0.7; el.add(hand);      /* L3D 0.2: a flat glove with a thumb */
      const th = new T.Mesh(new T.SphereGeometry(ar * 0.45, 6, 5), gl); th.scale.set(0.8, 0.8, 1.6); th.position.set(ar * 0.7, y > 0 ? -ar * 0.5 : ar * 0.5, -fa - ar * 0.2); el.add(th);
      return { sh: sh, el: el, hand: hand };
    });
    root.userData = { H: H, hips: hips, torso: torso, head: head, neck: neck, legs: legs, arms: arms, body: body, torsoLen: torsoLen,
      j: { c: 1, lean: 0, thL: 0, knL: 0, thR: 0, knR: 0, shL: 0, elL: 0, shR: 0, elR: 0, rlL: 0.15, rlR: -0.15, hp: 0, tw: 0 }, yaw: 0, ph: 0, fall: 0, headYaw: 0, uni: uni };
    return root;
  }
  /* ---------------- L3D 0.3: rigged models (Mixamo "X Bot", motion-captured idle / walk / run) ---------------- */
  const MOD = { trav: {}, ready: false, gltf: null, clips: {}, ref: {}, mats: {} };
  if (/[?&]bake=1/.test(location.search)) MOD.bakeOut = {};      /* 1.16: lab3d.html?bake=1 keeps each football clip as the X Bot's own tracks, for the online copy (tools\3d-online) */
  function loadModels() {
    if (typeof L3D_MODELS === 'undefined' || !T.GLTFLoader) return;
    try {
      const bin = atob(L3D_MODELS.xbot), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new T.GLTFLoader().parse(buf.buffer, '', function (g) {
        MOD.gltf = g; g.animations.forEach(function (c) { MOD.clips[c.name] = c; }); MOD.noMesh = true; g.scene.traverse(function (o) { if (o.isMesh) MOD.noMesh = false; });      /* 1.16: the online copy's X Bot is the skeleton alone */
        MOD.ref.run = clipSpeed(MOD.clips.run); MOD.ref.walk = clipSpeed(MOD.clips.walk);
        loadClips(); try { mocapClips(); } catch (e) { console.error('L3D: mocap clips failed', e); }
        MOD.ready = true;
        loadPlayer(); loadPeople();
      }, function (e) { console.error('L3D: model load failed', e); });
    } catch (e) { console.error('L3D: model load failed', e); }
  }
  /* L3D 0.8: the football player model ("American Football Player" by Hikky, Blend Swap, CC-BY 4.0), src/player3d.js. It has its own skeleton; each frame
     its bones copy the hidden X Bot's pose (which every clip, the tuck, the head turn and the falls still drive), so nothing else had to change. */
  /* 0.9: two dressed models, each described here: its base64 (a src file), where its numbers go (model units: Y up, front +Z; x, y, z, size, tilt),
     the finger bone the hand points at, and how wide it starts */
  const PP_KINDS = {
    PLAYER: { data: typeof L3D_PLAYER !== 'undefined' ? L3D_PLAYER : null, front: [0, 1.33, 0.19, 0.25, 0], back: [0, 1.40, -0.178, 0.31, 0], sh: [0.165, 1.582, 0.02, 0.11], mid: 'f_middle_01_', wide: 0.9 },
    FIGURE: { data: typeof L3D_FIGURE !== 'undefined' ? L3D_FIGURE : null, front: [0, 10.8, 0.93, 1.05, 0], back: [0, 11.6, -1.76, 1.05, 0], sh: [1.6, 12.62, -0.45, 0.55], mid: 'HandMiddle1', wide: 0.95 } };
  MOD.pp = {};
  function loadPlayer() {
    if (!PP_KINDS.PLAYER.data && typeof L3D_PLAYER !== 'undefined') PP_KINDS.PLAYER.data = L3D_PLAYER;      /* 1.39: in the play pack the player model arrives at mount (PPNEW.viewData), after this file ran:
                                                                                                       read it now, or the pack drew the padded mannequins instead of the football player */
    Object.keys(PP_KINDS).forEach(function (k) {
      const K = PP_KINDS[k]; if (!K.data) return;
      try {
        const bin = atob(K.data), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        new T.GLTFLoader().parse(buf.buffer, '', function (g) {
          const drop = []; g.scene.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh) drop.push(o); }); drop.forEach(function (o) { o.parent.remove(o); });      /* the figure's stand and ball */
          g.scene.updateMatrixWorld(true); K.foot = new T.Box3().setFromObject(g.scene).min.y;      /* 0.94: where his soles are (the figure's origin was under its stand, so it floated and came out small) */
          MOD.pp[k] = g.scene; if (k === 'PLAYER') MOD.player = g.scene;
        }, function (e) { K.data = null; console.error('L3D: ' + k + ' model failed', e); });
      } catch (e) { K.data = null; console.error('L3D: ' + k + ' model failed', e); }
    });
  }
  /* L3D 0.3: football clips from Mixamo (FBX, "Without Skin"), packed by name into src\clips3d.js. A name word picks the job:
     pass / throw = the QB's throw, hike / snap = the center, catch = the catch, tackle = the tackler, stance = linemen before the snap, block = blockers. */
  MOD.foot = {}; MOD.mark = {};
  const CLIP_FILES = {      /* 'defender' = the DB who just gave up a catch (owner); the second batch (Dec 17, 1:26 AM): ready crouch, shuffle, backpedal, knocked down, the hike (from Picking Up), drive block (Pushing), juke (Soccer Spin) */
    'goalkeeper idle': 'dready', 'goalkeeper sidestep': 'side', 'jog backward': 'back', 'walking backwards': 'backwalk', 'picking up': 'snap', 'pushing': 'block', 'falling to roll': 'roll', 'soccer spin': 'spin', 'knocked down': 'down', 'getting up': 'getup',      /* owner: players roll and pop back up quickly */
    'goalkeeper sidestep mirror': 'sideL', 'football stance (1) mirror': 'stanceM', 'pushing mirror': 'blockM',      /* the owner's mirrored downloads (1:44 AM): a real left shuffle, and a left-handed stance and block for variety */
    'quarterback pass': 'pass', 'football stance': 'stance', 'football catch (1)': 'catch',
    /* L3D 1.0: the owner's second batch (Dec 17, 2:23 PM), his use notes in the names */
    'qb drop - walking backwards': 'backwalk', 'db backpedal - running backward': 'back', 'db - run backward': 'backF', 'qb - throw': 'qthrow', 'db - change direction': 'plant',
    'oline kick step - short right side step': 'kick', 'goalkeeper diving save': 'dive', 'first down - pointing gesture': 'point', 'victory idle': 'cheer', 'victory idle (1)': 'cheer1', 'victory idle (2)': 'cheer2', 'running slide': 'slide' };      /* CALM PASS (owner, Dec 17, 1:36 AM): the big one-off clips (diving tackle, knocked down, spin, interception lunge, beaten defender) are left out: the same dramatic move every time looked silly. Contact is a varied wrap-and-fall instead. */      /* the owner's Mixamo downloads (Dec 17) by file name; other names go by a word in them */
  const LOCO = { back: 2.0, backF: 3.2, backwalk: 0.6, side: 2.8, sideL: 2.8 };      /* 1.0: re-measured from each file's own hips travel when it loads */      /* clips used as movement, with their ground speed in metres a second (from the hips' travel in the files) */
  function clipRole(n) { n = n.toLowerCase(); if (CLIP_FILES[n]) return CLIP_FILES[n]; return null; return /pass|throw/.test(n) ? 'pass' : /hike|snap|center/.test(n) ? 'snap' : /catch|receiv/.test(n) ? 'catch' : /tackl/.test(n) ? 'tackle' : /stance|crouch|three/.test(n) ? 'stance' : /block/.test(n) ? 'block' : null; }
  function unClips(Q) {      /* 1.38: the baked clips come packed as whole-number deltas (build: tools/3d-online/pack_clips.py; quaternions x10000, hips x100, exact for the stored
                                 decimals; times as a start and a frame rate): back to three.js clip JSON. A plain (old) bake passes through */
    if (!Q || !Q.__q) return Q; const out = {};
    Object.keys(Q.clips).forEach(function (f) { const c = Q.clips[f];
      out[f] = { name: c[0], duration: c[1], blendMode: c[2], tracks: c[3].map(function (k) {
        const q = k[1] === 'q', st = q ? 4 : 3, n = k[2], tt = k[3], sc = k[4], dl = k[6], iv = new Array(dl.length);
        let times = tt; if (tt.length === 2 && tt[1] < 0) { times = new Array(n); for (let i = 0; i < n; i++) times[i] = Math.round((tt[0] + i / -tt[1]) * 1000) / 1000; }
        for (let j = 0; j < dl.length; j++) iv[j] = dl[j] + (j >= st ? iv[j - st] : 0);
        const values = new Array(k[5] ? n * st : iv.length); for (let j = 0; j < values.length; j++) values[j] = iv[k[5] ? j % st : j] / sc;
        return { name: k[0].replace('~', 'mixamorig'), times: times, values: values, type: q ? 'quaternion' : 'vector' }; }) }; });
    return out;
  }
  function loadClips() {
    const BK = typeof L3D_CLIPS_BAKED !== 'undefined' ? unClips(L3D_CLIPS_BAKED) : null;      /* 1.16 (online copy): the clips already turned into the X Bot's own tracks (V3D.bakeClips), so no FBX files ship */
    if (!BK && (typeof L3D_CLIPS === 'undefined' || !T.FBXLoader)) return;
    const names = {}; MOD.gltf.scene.traverse(function (o) { names[o.name] = 1; });
    if (BK) { MOD.baked = {}; Object.keys(BK).forEach(function (file) { MOD.baked[file] = 1; }); }
    const ALL = BK ? Object.assign({}, BK) : {}; if (!BK) { if (typeof L3D_CLIPS3 !== 'undefined') Object.keys(L3D_CLIPS3).forEach(function (f) { ALL[f] = L3D_CLIPS3[f]; }); if (typeof L3D_CLIPS2 !== 'undefined') Object.keys(L3D_CLIPS2).forEach(function (f) { ALL[f] = L3D_CLIPS2[f]; }); Object.keys(L3D_CLIPS).forEach(function (f) { if (!ALL[f]) ALL[f] = L3D_CLIPS[f]; }); }      /* 1.0: the second batch first, so its roles win */
    Object.keys(ALL).forEach(function (file) {
      const role = clipRole(file); if (!role || MOD.foot[role]) return;
      try {
        let c;
        if (BK) { c = T.AnimationClip.parse(BK[file]); if (!c.uuid) c.uuid = T.MathUtils.generateUUID(); }      /* 1.39: the packed clips (1.38) carry no uuid, and three.js keys a mixer's actions by it: every football clip became ONE action, so stances, the ready crouch and the push clip all played the backpedal at weight 0 (the T pose before the snap, in the pack and the online copy) */
        else { const bin = atob(ALL[file]), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
          const o = new T.FBXLoader().parse(buf.buffer, ''), c0 = o.animations && o.animations[0]; if (!c0) return;
          c = retarget(o, c0); if (!c) return;
          c.tracks = c.tracks.filter(function (tr) { const nd = tr.name.split('.')[0]; return names[nd]; }); }
        if (MOD.bakeOut) MOD.bakeOut[file] = T.AnimationClip.toJSON(c.clone());
        c.tracks.forEach(function (tr) {      /* the sim moves the players: the hips keep their height but not their travel */
          if (/Hips\.position$/.test(tr.name)) { const v = tr.values, x0 = v[0], z0 = v[2], n3 = v.length - 3; if (role === 'dive') MOD.diveDir = v[n3] - x0;      /* which way the dive goes (+x = his left) */
            if (c.duration > 0.2) MOD.trav[role] = Math.hypot(v[n3] - x0, v[n3 + 2] - z0) / c.duration / 100;      /* 1.4: every clip's own ground speed */
            if (LOCO[role] && c.duration > 0.2) { const tv = Math.hypot(v[n3] - x0, v[n3 + 2] - z0) / c.duration / 100; if (tv > 0.2) LOCO[role] = tv; } for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; } }      /* 1.0: its ground speed, from the travel we strip */
        });
        c.name = role; groundClip(c, role); MOD.foot[role] = c; MOD.mark[role] = clipMarks(c, role);
        if (role === 'kick' || role === 'dive' || role === 'plant') { const mc = mirrorClip(c); mc.name = role + 'M'; MOD.foot[role + 'M'] = mc; MOD.mark[role + 'M'] = MOD.mark[role]; }      /* 1.0: the other side, flipped in code (no mirrored download needed) */
        if (role === 'catch') {      /* the catch clip is a jumping high catch: its arms and chest alone (over the run) are the everyday 'hands out' catch */
          const up = c.clone(); up.name = 'catchUp'; up.tracks = up.tracks.filter(function (tr) { return /Spine|Neck|Head|Shoulder|Arm|Hand/.test(tr.name) && !/position$/.test(tr.name); }); MOD.up = up;
        }
      } catch (e) { console.error('L3D: clip ' + file + ' failed', e); }
    });
  }
  /* 1.7: real motion capture (src/mocap3d.js, CMU) put on the X Bot. Same idea as retarget() below: each bone takes the capture's turn away from its rest (T) pose,
     in world terms, plus a fixed turn (C) that lines the X Bot's bone up with the captured bone's rest direction, since the two skeletons are built a little differently:
     Qt(t) = Qs(t) * C * Qt(rest). Bones with no captured partner (fingers, the head top) keep their rest turn. The hips keep the capture's height, scaled to the X Bot. */
  const MC_CHILD = { Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End', LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: 'LeftHandMiddle1', RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: 'RightHandMiddle1',
    LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', LeftToeBase: 'LeftToe_End', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase', RightToeBase: 'RightToe_End' };
  function mocapClips() {
    if (typeof MOCAP3D === 'undefined') return;
    const tgt = T.SkeletonUtils.clone(MOD.gltf.scene); tgt.updateMatrixWorld(true);
    const tb = [], byN = {}; tgt.traverse(function (x) { if (x.isBone) { tb.push(x); byN[x.name.replace(/^mixamorig:?/, '')] = x; } });
    const hips = byN.Hips; if (!hips) return;
    const headYaw = function (clip, t) { const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m); mx.clipAction(clip).play(); mx.setTime(t); m.updateMatrixWorld(true); const h = bone(m, 'Hips').getWorldPosition(new T.Vector3()), hd = bone(m, 'Head').getWorldPosition(new T.Vector3()); return Math.atan2(hd.x - h.x, hd.z - h.z); };
    /* the get-up must start lying the way the fall before it ends (head the same way), or the blend between them swings the body round through a half turn: the checker's 70-80 yd/s snap at the fall-to-get-up */
    const ALIGN = { upB: ['down', 1.65], upF: ['fallF', -1] };
    const build = function (role, yaw) {
      const qY = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw || 0), S = MOCAP3D[role], N = S.n, fps = S.fps, times = new Float32Array(N), vals = {}, world = {}, qs = new T.Quaternion(), C = {}, Qr = {};
      Object.keys(S.bones).forEach(function (n) { const x = byN[n]; if (!x) return; Qr[n] = x.getWorldQuaternion(new T.Quaternion()); C[n] = new T.Quaternion();
        const ch = MC_CHILD[n] && byN[MC_CHILD[n]], ds = S.rest[n]; if (ch && ds) { const dT = ch.getWorldPosition(new T.Vector3()).sub(x.getWorldPosition(new T.Vector3())).normalize(); C[n].setFromUnitVectors(dT, new T.Vector3(ds[0], ds[1], ds[2]).normalize()); } });
      tb.forEach(function (x) { vals[x.name] = new Float32Array(N * 4); });
      const pq = hips.parent.getWorldQuaternion(new T.Quaternion()), up = new T.Vector3(0, 1, 0).applyQuaternion(pq.clone().invert()), p0 = hips.position.clone(), h0 = p0.dot(up), hy = S.hipsY, hEnd = S.norm ? 1 : (hy[N - 1] || 1), pv = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        times[i] = i / fps;
        tb.forEach(function (x) {
          const nm = x.name.replace(/^mixamorig:?/, ''), pw = x.parent && x.parent.isBone ? world[x.parent.name] : x.parent.getWorldQuaternion(new T.Quaternion());
          let w; const B = S.bones[nm];
          if (B && Qr[nm]) { qs.set(B[i * 4], B[i * 4 + 1], B[i * 4 + 2], B[i * 4 + 3]); if (yaw) qs.premultiply(qY); w = qs.clone().multiply(C[nm]).multiply(Qr[nm]); }
          else w = pw.clone().multiply(x.quaternion);
          world[x.name] = w; pw.clone().invert().multiply(w).toArray(vals[x.name], i * 4);
        });
        const p = p0.clone().add(up.clone().multiplyScalar(h0 * (hy[i] / hEnd) - h0)); p.toArray(pv, i * 3);
      }
      const tracks = tb.filter(function (x) { return S.bones[x.name.replace(/^mixamorig:?/, '')]; }).map(function (x) { return new T.QuaternionKeyframeTrack(x.name + '.quaternion', times, vals[x.name]); });
      tracks.push(new T.VectorKeyframeTrack(hips.name + '.position', times, pv));
      const UPN = { stum: 'stumU', jkL: 'jkLU', jkR: 'jkRU' };      /* overlays: arms and chest only, over the legs' own run */
      if (UPN[role]) { const cu = new T.AnimationClip(UPN[role], (N - 1) / fps, tracks.filter(function (tr) { return /Spine|Neck|Head|Shoulder|Arm|Hand/.test(tr.name) && !/position$/.test(tr.name); })); MOD[UPN[role]] = cu; if (role === 'stum') return null; }      /* 1.8: the juke keeps its full-body clip too (legs: the plant and cut, lab v0.90 plantT) */      /* the stumble: arms and chest only, layered over the run (the legs keep running, so the feet don't slide) */
      let c = new T.AnimationClip(role, (N - 1) / fps, tracks);
      { /* on the grass, every frame: the capture's floor and ours differ, so each frame is moved down (or up) until his lowest point (a toe, a knee, a hand, the hips or the head) rests on the grass, as a toe does when he stands */
        const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m), act = mx.clipAction(c); act.play();
        const pts = ['LeftToeBase', 'RightToeBase', 'LeftLeg', 'RightLeg', 'LeftHand', 'RightHand', 'Hips', 'Head', 'LeftForeArm', 'RightForeArm'].map(function (n) { return bone(m, n); }).filter(Boolean), v = new T.Vector3();
        const hp2 = bone(m, 'Hips'), ws = hp2.parent.getWorldScale(new T.Vector3()).y || 1, rest = MOD.footRef !== undefined ? MOD.footRef : 0;
        const pad = function (n) { return /Toe/.test(n) ? 0 : /Hand|Head/.test(n) ? 0.02 : 0.05; };      /* how far each joint's centre sits above the ground when it touches (metres): the toe bone as standing, a hand or the head a little, a knee or the hips more */
        for (let i = 0; i < N; i++) { mx.setTime(i / fps); m.updateMatrixWorld(true); let lo = 1e9; pts.forEach(function (b2) { b2.getWorldPosition(v); lo = Math.min(lo, v.y - pad(b2.name)); });
          const dy = (lo - rest) / ws; for (let k = 0; k < 3; k++) pv[i * 3 + k] -= up.getComponent(k) * dy; }
        tracks[tracks.length - 1] = new T.VectorKeyframeTrack(hips.name + '.position', times, pv); c = new T.AnimationClip(role, (N - 1) / fps, tracks); }
      return c; };
    ['fallF', 'stum', 'upB', 'upF'].concat(Object.keys(MOCAP3D)).filter(function (r, i, a) { return MOCAP3D[r] && a.indexOf(r) === i; }).forEach(function (role) {
      let c = build(role, 0); if (!c) return;
      const al = ALIGN[role], src = al && (MOD.foot[al[0]] || MOD.clips[al[0]]);
      if (src) { const t = al[1] < 0 ? src.duration - 0.01 : Math.min(al[1], src.duration - 0.01); const d0 = headYaw(src, t) - headYaw(c, 0); if (Math.abs(Math.atan2(Math.sin(d0), Math.cos(d0))) > 0.15) c = build(role, d0); }      /* turn the whole capture about the vertical */
      MOD.foot[role] = c; MOD.mark[role] = clipMarks(c, role);
    });
  }
  /* the FBX bones are not oriented like the X Bot's (it went through Blender), so raw rotations twist the body: retarget by world pose, bone by bone (same Mixamo names) */
  function retarget(src, clip) {
    /* each bone takes the SOURCE's turn away from its own rest pose, in world terms: Qt = Qs(t) * Qs(rest)^-1 * Qt(rest). Both rests are Mixamo T-poses. */
    const tgt = T.SkeletonUtils.clone(MOD.gltf.scene); tgt.updateMatrixWorld(true); src.updateMatrixWorld(true);
    const sb = {}; src.traverse(function (x) { if (x.isBone) sb[x.name] = x; });
    const tb = []; tgt.traverse(function (x) { if (x.isBone) tb.push(x); });
    const q0s = {}, q0t = {}; tb.forEach(function (x) { q0t[x.name] = x.getWorldQuaternion(new T.Quaternion()); if (sb[x.name]) q0s[x.name] = sb[x.name].getWorldQuaternion(new T.Quaternion()).invert(); });
    const mx = new T.AnimationMixer(src), a = mx.clipAction(clip); a.play();
    const fps = 30, N = Math.max(2, Math.round(clip.duration * fps) + 1), times = new Float32Array(N), vals = {}, world = {}, qs = new T.Quaternion(), qp = new T.Quaternion(), ql = new T.Quaternion();
    tb.forEach(function (x) { vals[x.name] = new Float32Array(N * 4); });
    for (let i = 0; i < N; i++) {
      const t = Math.min(clip.duration, i / fps); times[i] = t; mx.setTime(t); src.updateMatrixWorld(true);
      tb.forEach(function (x) {
        const pw = x.parent && x.parent.isBone ? world[x.parent.name] : x.parent.getWorldQuaternion(qp.clone());
        let w;
        if (sb[x.name]) { sb[x.name].getWorldQuaternion(qs); w = qs.clone().multiply(q0s[x.name]).multiply(q0t[x.name]); }
        else w = pw.clone().multiply(x.quaternion);
        world[x.name] = w;
        ql.copy(pw).invert().multiply(w); ql.toArray(vals[x.name], i * 4);
      });
    }
    const tracks = tb.filter(function (x) { return sb[x.name]; }).map(function (x) { return new T.QuaternionKeyframeTrack(x.name + '.quaternion', times, vals[x.name]); });
    const hp = clip.tracks.filter(function (tr) { return /Hips\.position$/.test(tr.name); })[0];      /* the hips' height: the FBX's own track (the same centimetres as the X Bot's bones) */
    if (hp) { const h2 = hp.clone(); h2.name = 'mixamorigHips.position'; tracks.push(h2); }
    return new T.AnimationClip(clip.name, clip.duration, tracks);
  }
  /* key moments of a clip: the release of a pass (the hand fastest forward), the catch (the hands highest) */
  /* 1.0: a clip flipped left to right: Left and Right bones swap tracks, and each rotation is reflected across the body's middle (x to -x) */
  function mirrorClip(c) {
    const out = c.clone();
    out.tracks = c.tracks.map(function (tr) {
      const t2 = tr.clone(); t2.name = tr.name.indexOf('Left') >= 0 ? tr.name.replace('Left', 'Right') : tr.name.replace('Right', 'Left');
      const v = t2.values;
      if (/quaternion$/.test(tr.name)) for (let i = 0; i < v.length; i += 4) { v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2]; }
      else if (/position$/.test(tr.name)) for (let i = 0; i < v.length; i += 3) v[i] = -v[i];
      return t2;
    });
    return out;
  }
  function clipMarks(clip, role) {
    const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m), a = mx.clipAction(clip); a.play();
    const hand = m.getObjectByName('mixamorigRightHand'), N = Math.max(30, Math.round(clip.duration * 30)), dt = clip.duration / N, v = new T.Vector3(); let prev = null, best = -1e9, bt = clip.duration / 2, hiY = -1e9, hiT = clip.duration / 2, fz = -1e9, fT = clip.duration / 2;
    for (let i = 0; i < N; i++) { mx.setTime(i * dt); m.updateMatrixWorld(true); hand.getWorldPosition(v); if (prev) { const f = (v.z - prev.z) / dt; if (f > best) { best = f; bt = i * dt; } } if (v.y > hiY) { hiY = v.y; hiT = i * dt; } if (v.z > fz) { fz = v.z; fT = i * dt; } prev = v.clone(); }
    return { rel: bt, cock: Math.max(0, bt - 0.3), catchT: hiT, reach: fT, dur: clip.duration };
  }
  /* how fast the feet move backward on the ground in a clip (model units / s): the run is played at the player's real speed divided by this, so the feet do not slide */
  function clipSpeed(clip) {
    if (!clip) return 1;
    const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m), a = mx.clipAction(clip); a.play();
    const foot = m.getObjectByName('mixamorigLeftFoot') || m.getObjectByName('mixamorig:LeftFoot'), N = 90, dt = clip.duration / N, zs = [], hs = [], v = new T.Vector3();
    for (let i = 0; i <= N; i++) { mx.setTime(i * dt); m.updateMatrixWorld(true); foot.getWorldPosition(v); zs.push(v.z); hs.push(v.y); }
    const hmin = Math.min.apply(null, hs); let sum = 0, n = 0;
    for (let i = 1; i <= N; i++) if (hs[i] < hmin + 0.03 && hs[i - 1] < hmin + 0.03) { sum += Math.abs(zs[i] - zs[i - 1]) / dt; n++; }
    return n ? sum / n : 1;
  }
  /* 1.4: some downloaded clips carry the hips lower than the X Bot's own clips, so the whole man sank into the grass (a pass set, the QB's drop and throw, a dive:
     toes 0.7-0.9 yd under). Sample the clip, find its lowest toe, and shift its hips track so the lowest toe sits where the X Bot's idle puts it. */
  function footMinOf(clip) {
    const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m), a = mx.clipAction(clip); a.play();
    const ft = ['LeftToeBase', 'RightToeBase'].map(function (n) { return m.getObjectByName('mixamorig' + n) || m.getObjectByName('mixamorig:' + n); }).filter(Boolean), v = new T.Vector3(), N = 60;
    let mn = 1e9; for (let i = 0; i <= N; i++) { mx.setTime(clip.duration * i / N); m.updateMatrixWorld(true); ft.forEach(function (f) { f.getWorldPosition(v); if (v.y < mn) mn = v.y; }); }
    return mn;
  }
  function groundClip(c, role) {
    try {
      if (MOD.footRef === undefined) MOD.footRef = MOD.clips.idle ? footMinOf(MOD.clips.idle) : 0;
      const hp = c.tracks.filter(function (tr) { return /Hips\.position$/.test(tr.name); })[0]; if (!hp) return;
      const mn = footMinOf(c), dl = MOD.footRef - mn; MOD.gfix = MOD.gfix || {}; MOD.gfix[role] = +dl.toFixed(3);
      if (Math.abs(dl) < 0.02) return;
      const v = hp.values; for (let i = 1; i < v.length; i += 3) v[i] += dl * 100;      /* the hips track is in centimetres under the X Bot's 0.01 armature */
      const chk = footMinOf(c); if (Math.abs(MOD.footRef - chk) > Math.abs(dl) * 0.5) { for (let i = 1; i < v.length; i += 3) v[i] -= dl * 100; MOD.gfix[role] = 'undone ' + MOD.gfix[role]; }      /* units not as thought: leave it */
      else MOD.gfix[role] = [+dl.toFixed(3), +(MOD.footRef - chk).toFixed(3)];
    } catch (e) { (MOD.gfix = MOD.gfix || {})[role] = 'err ' + e.message; }
  }
  function modelMat(src, color) {
    const k = src.uuid + color; if (MOD.mats[k]) return MOD.mats[k];
    const m = src.clone(); m.color = new T.Color(color); if (m.roughness !== undefined) { m.roughness = 0.65; m.metalness = 0.05; }
    return (MOD.mats[k] = m);
  }
  /* the mannequin painted as a football player: a colour for each vertex by where it sits in the bind (T) pose, in metres: Y up, X across */
  const geoCache = {};
  function paintedGeo(g, uni, skinC, glove, sockC) {
    const k = g.uuid + uni.jersey + uni.pants + uni.trim + skinC + glove + sockC; if (geoCache[k]) return geoCache[k];
    const out = g.clone(), P = out.attributes.position, n = P.count, col = new Float32Array(n * 3), C = function (h) { return new T.Color(h); };
    const cJ = C(uni.jersey), cP = C(uni.pants), cS = C(sockC), cK = C(skinC), cG = C(glove), cB = C('#141414'), cT = C(uni.trim);
    for (let i = 0; i < n; i++) {
      const x = Math.abs(P.getX(i)), y = P.getY(i); let c;
      if (y < 0.09) c = cB;                                   /* cleats */
      else if (y < 0.47) c = cS;                              /* socks */
      else if (y < 0.98) c = cP;                              /* pants */
      else if (x > 0.2 && y > 1.15 && y < 1.6) c = x < 0.42 ? (x > 0.39 ? cT : cJ) : x < 0.7 ? cK : cG;      /* sleeve, a trim band, forearm, glove */
      else if (y < 1.04) c = cT;                              /* a belt line of trim */
      else if (y < 1.52) c = cJ;                              /* jersey */
      else c = cK;                                            /* neck (the helmet covers the head) */
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    out.setAttribute('color', new T.BufferAttribute(col, 3));
    /* 0.6 (owner: 'still don't look like football players through the body'): bulk, pushed out along the surface by region, in metres:
       padded thighs and hips, a thick chest and back, thick neck, bigger arms; the mannequin's thin build was the giveaway */
    const N = out.attributes.normal;
    if (N && !out.userData.bulk) {
      for (let i = 0; i < n; i++) {
        const x = Math.abs(P.getX(i)), y = P.getY(i); let a = 0;
        if (y > 0.5 && y < 0.98) a = 0.075 * Math.sin(Math.min(1, (y - 0.5) / 0.48) * Math.PI * 0.85 + 0.25);       /* thigh pads, fullest mid-thigh */
        else if (y >= 0.98 && y < 1.08 && x < 0.22) a = 0.065;                                                     /* hip pads */
        else if (y > 0.13 && y <= 0.5) a = 0.022;                                                                  /* calves and socks */
        else if (x <= 0.21 && y >= 1.08 && y < 1.26) a = 0.06;                                                    /* the waist filled out: the jersey hangs straight */
        else if (x <= 0.21 && y >= 1.26 && y < 1.52) a = N.getZ(i) > 0.3 ? -0.008 : 0.05;                         /* chest: sides and back only (the front stays flat under the pad shell) */
        else if (x > 0.2 && x < 0.42 && y > 1.2 && y < 1.6) a = 0.038;                                             /* upper arms */
        else if (x >= 0.42 && x < 0.7 && y > 1.2 && y < 1.6) a = 0.018;                                            /* forearms */
        else if (y >= 1.52 && y < 1.62 && x < 0.12) a = 0.035;                                                     /* neck */
        if (a) { P.setXYZ(i, P.getX(i) + N.getX(i) * a, P.getY(i) + N.getY(i) * a, P.getZ(i) + N.getZ(i) * a); }
      }
      P.needsUpdate = true; out.userData.bulk = true; out.computeBoundingSphere();
    }
    return (geoCache[k] = out);
  }
  const paintCache = {};
  function paintMat(src) { if (paintCache[src.uuid]) return paintCache[src.uuid]; const m = src.clone(); m.vertexColors = true; m.color = new T.Color('#ffffff'); if (m.roughness !== undefined) { m.roughness = 0.7; m.metalness = 0; } return (paintCache[src.uuid] = m); }
  function bone(root, n) { return root.getObjectByName('mixamorig' + n) || root.getObjectByName('mixamorig:' + n); }
  function buildModel(pl, uni) {
    const sz = SIZE[pl.pos] || SIZE.QB, bs = typeof PC_BODY_SIZE !== 'undefined' && PC_BODY_SIZE[pl.pos];
    const big = pl.pos === 'OL' || pl.pos === 'DL' || pl.pos === 'LB';      /* 0.7: big positions never come out small (owner: MLB and D tackle too tiny) */
    const hh = hashOf(String(pl.id) + 'hw'), htF = (big ? 1.0 : 0.95) + (hh % (big ? 6 : 11)) / 100 + (pl.pos === 'LB' ? 0.03 : pl.pos === 'DL' ? 0.04 : 0), wf = (big ? 1.02 : 0.92) + ((hh >> 5) % (big ? 12 : 19)) / 100 + (pl.pos === 'LB' ? 0.06 : pl.pos === 'DL' ? 0.08 : 0);      /* 0.6: every man his own height (±5%) and weight (-8% to +10%) */
    const own = pl.size && pl.size.h ? pl.size : null;      /* 0.97 (lab v0.64): his own height and width from the sim (the same man is the same size every game); else the old made-up spread */
    const H = own ? own.h : (bs ? bs.h : L3D_LOOK.BODY_H * sz[1]) * htF, wk = own ? Math.max(1.0, own.w / 0.62) * (big ? 1.02 : 0.96) : Math.max(1.0, bs ? bs.w / 0.62 : sz[0]) * wf;
    const root = new T.Group(), body = new T.Object3D(); root.add(body);
    const turn = new T.Object3D(); turn.rotation.z = Math.PI / 2; body.add(turn);       /* the model faces +Z, Y up; our player faces +X, Z up */
    const up = new T.Object3D(); up.rotation.x = Math.PI / 2; turn.add(up);
    const m = T.SkeletonUtils.clone(MOD.gltf.scene), sc = H / 1.806;
    m.scale.setScalar(sc);      /* 0.6: uniform (a stretched skeleton shears the padded parts as limbs turn); width now lives in the parts */      /* 0.5: linemen a little less wide (they overlapped at the line) */ up.add(m);
    const skinC = SKIN[hashOf(String(pl.id) + 's') % SKIN.length], glove = pl.pos === 'OL' || pl.pos === 'DL' || pl.pos === 'TE' ? '#f2f2f2' : (pl.pos === 'WR' || pl.pos === 'DB' ? uni.trim : skinC);
    const sockC = contrast(uni.pants, uni.trim) > 40 ? uni.trim : (contrast(uni.pants, uni.jersey) > 40 ? uni.jersey : '#f2f2f2');
    /* 0.6 (owner: 'still don't look like football players through the body... too much silhouette'): the mannequin's skin is hidden; the player is
       built from padded parts riding on its animated bones (thick thighs in pants, a jersey torso over big shoulder pads, sleeves, socks, cleats, helmet) */
    m.traverse(function (o) { if (o.isMesh) { o.visible = false; o.castShadow = false; } });
    root.updateMatrixWorld(true);
    const usePP = (set.bodies === 'PLAYER' || set.bodies === 'FIGURE') && !!MOD.pp[set.bodies];
    let pp = null;
    if (usePP) pp = wearPlayer(set.bodies, root, up, m, pl, uni, wk, skinC, glove, sockC); else dressPlayer(m, pl, uni, sc, Math.min(1.25, wk), wf, skinC, glove, sockC);
    const mixer = new T.AnimationMixer(m), act = {};
    ['idle', 'walk', 'run'].forEach(function (n) { if (MOD.clips[n]) { act[n] = mixer.clipAction(MOD.clips[n]); act[n].play(); act[n].setEffectiveWeight(n === 'idle' ? 1 : 0); } });
    /* the helmet follows the head bone itself: its forward and up axes, read once in the bind pose (the body faces +X, up +Z) */
    root.updateMatrixWorld(true); const hb0 = bone(m, 'Head'), ht0 = bone(m, 'HeadTop_End'); let hf = null, hu = null, hL = 0.2;
    if (hb0) { const q0 = hb0.getWorldQuaternion(new T.Quaternion()).invert(); hf = new T.Vector3(1, 0, 0).applyQuaternion(q0); hu = new T.Vector3(0, 0, 1).applyQuaternion(q0); if (ht0) hL = hb0.getWorldPosition(new T.Vector3()).distanceTo(ht0.getWorldPosition(new T.Vector3())); }
    const upA = MOD.up ? mixer.clipAction(MOD.up) : null; if (upA) { upA.play(); upA.setEffectiveWeight(0); upA.timeScale = 0; }
    const ovA = {}; ['stumU', 'jkLU', 'jkRU'].forEach(function (n) { if (MOD[n]) { const a = mixer.clipAction(MOD[n]); a.play(); a.setEffectiveWeight(0); a.timeScale = 0; ovA[n] = a; } }); const stA = ovA.stumU || null;      /* 1.7: upper-body overlays (stumble, juke) */
    for (const r in LOCO) if (MOD.foot[r]) { act[r] = mixer.clipAction(MOD.foot[r]); act[r].play(); act[r].setEffectiveWeight(0); }
    const one = {}; for (const r in MOD.foot) { if (LOCO[r]) continue; one[r] = mixer.clipAction(MOD.foot[r]); one[r].play(); one[r].setEffectiveWeight(0); one[r].timeScale = 0; }      /* the football clips: placed by time each frame, not played free */
    mixer.update(Math.random() * 2);      /* players do not all breathe in step */
    root.userData = { mroot: m, wk: wk, jit: 0.92 + (hashOf(String(pl.id) + 'j') % 17) / 100, hf: null, hu: hu, hL: hL, model: true, H: H, body: body, mixer: mixer, act: act, one: one, oneW: 0, oneRole: null, upA: upA, upW: 0, stA: stA, stW: 0, ovA: ovA, ovW: {}, w: { idle: 1, walk: 0, run: 0, back: 0, backwalk: 0, side: 0, sideL: 0 }, sc: sc, head: bone(m, 'Head'), top: bone(m, 'HeadTop_End'), neck: bone(m, 'Neck'), spine: null, handR: pp ? pp.bones.RightHand : bone(m, 'RightHand'), foreR: pp ? pp.bones.RightForeArm : bone(m, 'RightForeArm'), pp: pp, helm: null, num: null,
      yaw: 0, ph: 0, fall: 0, headYaw: 0, uni: uni, j: {} };
    root.userData.dispose = function () { mixer.stopAllAction(); };
    return root;
  }
  /* L3D 0.8: put on the football player model. Its bones are paired with the X Bot's by name; each pair keeps the turn that lines the player's bone up
     with the X Bot's in the rest pose (the model rests with its arms half down, the X Bot in a T), so the clips land the same on both */
  const PP_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
  const PP_CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: ['LeftHandMiddle1', 'f_middle_01_L'], RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: ['RightHandMiddle1', 'f_middle_01_R'], LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase' };
  const ppMatCache = {};
  function wearPlayer(kind, root, up, m, pl, uni, wk, skinC, glove, sockC) {
    const KD = PP_KINDS[kind], p = T.SkeletonUtils.clone(MOD.pp[kind]); up.add(p);
    const pb = function (n) { return p.getObjectByName('pp_' + n); };
    root.updateMatrixWorld(true);
    const xh = bone(m, 'Hips'), ph = pb('Hips'), wa = new T.Vector3(), wb = new T.Vector3();
    const foot = KD.foot || 0, s = xh.getWorldPosition(wa).z / Math.max(0.1, ph.getWorldPosition(wb).z - foot);      /* the same hip height above the soles as the X Bot it follows (0.94: measured from the soles) */
    const wx = KD.wide + (Math.min(1.3, wk) - 1) * 0.9;      /* build: wider for the big men (the model's own build is a strong skill player) */
    p.scale.set(s * wx, s, s * (0.94 + (wx - 0.9) * 0.6)); p.position.y = -foot * s; root.updateMatrixWorld(true);      /* soles on the grass */
    /* team colours, shared by everyone in the same uniform and skin */
    const mk = kind + uni.jersey + uni.trim + uni.pants + uni.helmet + sockC + skinC + glove;
    if (!ppMatCache[mk]) {
      const st = function (c, r, mt) { return new T.MeshStandardMaterial({ color: c, roughness: r, metalness: mt || 0 }); };
      ppMatCache[mk] = { JERSEY: st(uni.jersey, 0.75), TRIM: st(uni.trim === uni.jersey ? '#ffffff' : uni.trim, 0.75), PANTS: st(uni.pants, 0.7), SOCK: st(sockC, 0.85), SKIN: st(skinC, 0.7), GLOVE: st(glove, 0.6), CLEAT: st('#141414', 0.5), EYE: st('#2a2220', 0.6),
        HELMET: st(uni.helmet, 0.28, 0.15), MASK: st('#d0d0d0', 0.4, 0.4), HPAD: st('#161616', 0.8) };
    }
    const mats = ppMatCache[mk];
    p.traverse(function (o) { if (o.isMesh) { const k = (o.material.name || '').replace('pp_', ''); o.material = mats[k] || mats.JERSEY; o.castShadow = k === 'JERSEY' || k === 'PANTS' || k === 'SKIN' || k === 'SOCK' || k === 'HELMET';      /* 0.93: only the big parts cast shadows (the shadow pass was drawing every skinned part again) */ o.frustumCulled = false; } });
    /* numbers: front, back (bigger, a little higher) and on top of each shoulder, put on in the rest pose (model units: Y up, front +Z) and carried by the bones */
    const n = jerseyNo(pl), nm = numMat(n, uni.trim === uni.jersey ? '#ffffff' : uni.trim, contrast(uni.trim, '#000000') > 120 ? '#111111' : '#ffffff').clone();
    nm.polygonOffset = true; nm.polygonOffsetFactor = -4; nm.polygonOffsetUnits = -4;
    /* 1.9 (owner's recording 15:03, "the letters and numbers are not right on the jerseys"): they were flat cards fixed to one bone, so when he bent over (a lineman's
       stance, the stay-low crouch) they stood off his back and shoulders like signs. Now each one is a skinned decal: a fine grid laid onto the jersey's surface, every
       point taking the skin weights of the nearest jersey point, so it bends with the cloth. The shoulder numbers are gone (simpler, and they stuck up most) */
    const jerV = []; p.traverse(function (o) { if (o.isSkinnedMesh && (o.material === mats.JERSEY || o.material === mats.TRIM)) jerV.push(o); });
    let jerW = null;      /* the jersey's points in world space, worked out once per player */
    const decal = function (q, gx) { if (!L3D_DECAL || !jerV.length) return false; p.updateMatrixWorld(true);
      if (!jerW) { jerW = []; const v = new T.Vector3(); jerV.forEach(function (m) { const P2 = m.geometry.attributes.position; for (let k = 0; k < P2.count; k++) { v.fromBufferAttribute(P2, k); m.applyBoneTransform(k, v); v.applyMatrix4(m.matrixWorld); jerW.push(v.x, v.y, v.z, k); } jerW.push(NaN, 0, 0, jerV.indexOf(m)); }); }
      const g = new T.PlaneGeometry(q.geometry.parameters.width, q.geometry.parameters.height, gx, gx), pos = g.attributes.position, nrm = new T.Vector3(0, 0, 1).transformDirection(q.matrixWorld), wv = new T.Vector3();
      const meshAt = []; { let mi = 0, start = 0; for (let j = 0; j < jerW.length; j += 4) if (Number.isNaN(jerW[j])) { meshAt.push([start, j, jerV[jerW[j + 3]]]); start = j + 4; mi++; } }
      const pts = [];
      const K = 8;      /* the K nearest jersey points (across the surface) give each grid point its depth and its blended skin weights, so the decal stays smooth */
      for (let i = 0; i < pos.count; i++) { wv.fromBufferAttribute(pos, i).applyMatrix4(q.matrixWorld); const nb = [];
        meshAt.forEach(function (ma) { for (let j = ma[0]; j < ma[1]; j += 4) { const dx = jerW[j] - wv.x, dy = jerW[j + 1] - wv.y, dz = jerW[j + 2] - wv.z, al = dx * nrm.x + dy * nrm.y + dz * nrm.z, d2 = dx * dx + dy * dy + dz * dz - al * al * 0.9;
          if (Math.abs(al) > 0.25 && nb.length >= K) continue;
          if (nb.length < K || d2 < nb[nb.length - 1].d) { nb.push({ d: d2, al: al, m: ma[2], i: jerW[j + 3] }); nb.sort(function (x, y) { return x.d - y.d; }); if (nb.length > K) nb.pop(); } } });
        if (!nb.length) return false; let ws = 0, alS = 0; const bw = {}; nb.forEach(function (n) { const w = 1 / (Math.sqrt(n.d) + 0.004); ws += w; alS += n.al * w; const SI = n.m.geometry.attributes.skinIndex, SW = n.m.geometry.attributes.skinWeight; for (let c = 0; c < 4; c++) { const bi2 = SI.getComponent(n.i, c), bw2 = SW.getComponent(n.i, c); if (bw2 > 0) bw[bi2] = (bw[bi2] || 0) + bw2 * w; } });
        wv.addScaledVector(nrm, alS / ws + L3D_DECAL_OUT);
        const top = Object.keys(bw).map(function (k) { return [+k, bw[k]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 4), tw = top.reduce(function (a2, x) { return a2 + x[1]; }, 0) || 1;
        pts.push({ w: wv.clone(), m: nb[0].m, sk: top.map(function (x) { return [x[0], x[1] / tw]; }) }); }
      const host = pts[Math.floor(pts.length / 2)].m, inv = new T.Matrix4().copy(host.matrixWorld).invert(), si = new Float32Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
      pts.forEach(function (pt, i) { const l = pt.w.applyMatrix4(inv); pos.setXYZ(i, l.x, l.y, l.z); pt.sk.forEach(function (x, c) { si[i * 4 + c] = x[0]; sw[i * 4 + c] = x[1]; }); });
      g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); g.computeVertexNormals();
      const sm = new T.SkinnedMesh(g, q.material); sm.position.copy(host.position); sm.quaternion.copy(host.quaternion); sm.scale.copy(host.scale); sm.frustumCulled = false; sm.renderOrder = 2;
      host.parent.add(sm); sm.bind(host.skeleton, host.bindMatrix); if (q.parent) q.parent.remove(q); return true; };
    const num = function (bn, sz, x, y, z, rx, ry) { const q = new T.Mesh(new T.PlaneGeometry(sz, sz), nm); q.rotation.order = 'YXZ'; q.position.set(x, y, z); q.rotation.set(rx, ry, 0); p.add(q); p.updateMatrixWorld(true); if (!decal(q, 8)) pb(bn).attach(q); };
    const F = KD.front, Bk = KD.back, S = KD.sh;
    num('Spine2', F[3], F[0], F[1], F[2], F[4], 0);
    num('Spine2', Bk[3], Bk[0], Bk[1], Bk[2], Bk[4], Math.PI);
    { const last = String(pl.nm || '').split(/[. ]+/).filter(Boolean).pop();      /* 1.5: his name across the shoulders, above the number on his back */
      if (last && last.length > 1) { const nmM = nameMat(last.toUpperCase(), uni.trim === uni.jersey ? '#ffffff' : uni.trim, contrast(uni.trim, '#000000') > 120 ? '#111111' : '#ffffff'), w = Bk[3] * 1.35, h = w * 0.22;
        const q = new T.Mesh(new T.PlaneGeometry(w, h), nmM); q.rotation.order = 'YXZ'; q.position.set(Bk[0], Bk[1] + Bk[3] * 0.4, Bk[2] - Bk[3] * 0.01); q.rotation.set(Bk[4] - 0.08, Math.PI, 0); p.add(q); p.updateMatrixWorld(true); if (!decal(q, 10)) pb('Spine2').attach(q); } }
    if (!L3D_DECAL) { num('LeftShoulder', S[3], S[0], S[1], S[2], -Math.PI / 2, 0); num('RightShoulder', S[3], -S[0], S[1], S[2], -Math.PI / 2, 0); }
    /* the bone pairs and their rest turns, in the player root's own frame */
    root.updateMatrixWorld(true);
    const rI = root.getWorldQuaternion(new T.Quaternion()).invert(), pairs = [], bones = {};
    const dirOf = function (a, b) { return b.getWorldPosition(new T.Vector3()).sub(a.getWorldPosition(new T.Vector3())).applyQuaternion(rI).normalize(); };
    PP_BONES.forEach(function (nm2) {
      const xb = bone(m, nm2), pbn = pb(nm2); if (!xb || !pbn) return; bones[nm2] = pbn;
      const xr = rI.clone().multiply(xb.getWorldQuaternion(new T.Quaternion())), pr = rI.clone().multiply(pbn.getWorldQuaternion(new T.Quaternion()));
      let C = new T.Quaternion(); const ch = PP_CHILD[nm2];
      if (ch) { const xc = bone(m, Array.isArray(ch) ? ch[0] : ch), pc = p.getObjectByName('pp_' + (Array.isArray(ch) ? (KD.mid === 'HandMiddle1' ? ch[0] : KD.mid + ch[1].slice(-1)) : ch)); if (xc && pc) C.setFromUnitVectors(dirOf(pbn, pc), dirOf(xb, xc)); }
      else { const par = pairs.filter(function (q) { return q.p === pbn.parent; })[0]; if (par) C.copy(par.C); }
      pairs.push({ x: xb, p: pbn, C: C, K: xr.clone().invert().multiply(C).multiply(pr) });      /* player bone (root frame) = X Bot bone now * X Bot rest^-1 * C * player rest */
    });
    return { obj: p, pairs: pairs, bones: bones, xh: xh, ph: ph };
  }
  function blockTime(d, dt, dur, off, minR) {      /* 1.4: the push clip steps as fast as he really moves, and backward when he is driven back (it marched in place, or stepped forward while sliding back) */
    const tr = MOD.trav.block || 0.8, f = (d.rvx || 0) * Math.cos(d.yaw || 0) + (d.rvy || 0) * Math.sin(d.yaw || 0), r = (f / (d.sc || 1)) / tr;
    const mn = minR || 0.12, rate = Math.abs(r) < mn ? mn * (r < 0 ? -1 : 1) : Math.max(-1.4, Math.min(1.4, r));
    d.blkT = (d.blkT || 0) + dt * rate; return (((d.blkT + off) % dur) + dur) % dur;
  }
  const GL_B = ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg', 'Hips', 'Head', 'LeftHand', 'RightHand'], glV = new T.Vector3();
  function groundLock(b, dt) {      /* 1.4: the lowest of the feet, knees, hips and head may not go under the grass: lift the whole body by what it lacks (at most 0.15 yd) */
    const d = b.userData, P = d.pp; if (!P) return;
    if (!d.glB) d.glB = GL_B.map(function (n) { return P.obj.getObjectByName('pp_' + n); }).filter(Boolean);
    b.position.z = 0; const upO = P.obj.parent; upO.updateWorldMatrix(true, false); P.obj.updateMatrixWorld(true);      /* only the visible model's bones (the whole body tree twice a frame cost frames) */
    let mn = 9; for (let i = 0; i < d.glB.length; i++) { d.glB[i].getWorldPosition(glV); if (glV.z < mn) mn = glV.z; }
    const want = Math.min((d.fall || 0) > 0.3 ? 0.7 : 0.35, Math.max(0, GL_FLOOR - mn));      /* a tackler down on the runner may rest up on his arms */ d.gl = d.gl === undefined ? want : d.gl + (want - d.gl) * Math.min(1, (want > d.gl ? 30 : 10) * dt);
    if (d.gl > 0.001) { b.position.z = d.gl; upO.updateWorldMatrix(true, false); P.obj.updateMatrixWorld(true); }
    const hb = d.glB.filter(function (o) { return /Hips$/.test(o.name); })[0]; if (hb) { hb.getWorldPosition(glV); d.hipOff = { x: glV.x - b.position.x, y: -(glV.y - b.position.y) }; }
    const hd2 = d.glB.filter(function (o) { return /Head$/.test(o.name); })[0]; if (hd2) { hd2.getWorldPosition(glV); d.headOff = { x: glV.x - b.position.x, y: -(glV.y - b.position.y), z: glV.z }; }      /* and his head (two pushing linemen lean in until their helmets met) */      /* 1.4: where his hips really are (a man diving or down lies well away from his feet): spacing uses it next frame */
  }
  const GL_FLOOR = 0.0;
  /* 1.4: foot lock. A foot that comes down on the grass stays where it landed until it lifts again: the hip and knee bend to reach it (two-bone IK on the
     visible model), so a man turning on the spot, or a run cycle a touch off his speed, no longer skates. Let go if it would have to reach more than 0.3 yd. */
  const FLK = { ON: 0.07, MAX: 0.3, V: 2.2 }, flA = new T.Vector3(), flH = new T.Vector3(), flK = new T.Vector3(), flT = new T.Vector3(), flQ = new T.Quaternion(), flQ2 = new T.Quaternion(), flPQ = new T.Quaternion(), flFQ = new T.Quaternion(), flAx = new T.Vector3(), flV1 = new T.Vector3(), flV2 = new T.Vector3();
  function rotWorld(bn, q) { bn.getWorldQuaternion(flPQ); const par = bn.parent; par.getWorldQuaternion(flQ2); bn.quaternion.copy(flQ2.invert().multiply(q.clone().multiply(flPQ))); bn.updateMatrixWorld(true); }
  function footLock(b, dt) {
    const d = b.userData, P = d.pp; if (!P) return;
    if (!d.flB) { const g = function (n) { return P.obj.getObjectByName('pp_' + n); }; d.flB = { L: [g('LeftUpLeg'), g('LeftLeg'), g('LeftFoot'), g('LeftToeBase')], R: [g('RightUpLeg'), g('RightLeg'), g('RightFoot'), g('RightToeBase')] }; d.fl = { L: null, R: null }; }
    const ok = !d.rag && (d.fall || 0) < 0.1 && !(d.oneRole && d.oneW > 0.5 && /dive|down|getup|upB|upF|fallF|spin|catch|intercept|slide|roll|cheer/.test(d.oneRole)) && set.footLock !== false;
    ['L', 'R'].forEach(function (s2) {
      const B = d.flB[s2]; if (!B[0] || !B[1] || !B[2] || !B[3]) return;
      B[3].getWorldPosition(flT);
      const pv = d.flP && d.flP[s2], av = pv && dt > 0 ? Math.hypot(flT.x - pv.x, flT.y - pv.y) / dt : 0; d.flP = d.flP || {}; d.flP[s2] = { x: flT.x, y: flT.y };      /* how fast the animated toe moves over the grass (a stance foot: slow; a swinging foot skimming low: fast) */
      if (!ok || flT.z > FLK.ON || av > FLK.V) { d.fl[s2] = null; return; }
      if (!d.fl[s2]) { d.fl[s2] = { x: flT.x, y: flT.y }; return; }      /* just landed: this is where it stays */
      const e0 = Math.hypot(d.fl[s2].x - flT.x, d.fl[s2].y - flT.y);
      if (e0 > FLK.MAX) { d.fl[s2] = { x: flT.x, y: flT.y }; return; }      /* too far to reach: re-plant here */
      B[2].getWorldQuaternion(flFQ);      /* the foot keeps its own angle to the ground */
      for (let it = 0; it < 2; it++) {      /* two passes: the second takes up what the foot's own turn left */
      if (it) B[3].getWorldPosition(flT);
      const ex = d.fl[s2].x - flT.x, ey = d.fl[s2].y - flT.y, e = Math.hypot(ex, ey);
      if (e < 0.004) break;
      B[0].getWorldPosition(flH); B[1].getWorldPosition(flK); B[2].getWorldPosition(flA);
      const tgt = flA.clone().add(flV1.set(ex, ey, 0));
      const l1 = flH.distanceTo(flK), l2 = flK.distanceTo(flA), d0 = flH.distanceTo(flA), d1 = Math.min(l1 + l2 - 1e-3, flH.distanceTo(tgt));
      const cosA = function (dd) { return Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - dd * dd) / (2 * l1 * l2))); };
      const th0 = Math.acos(cosA(d0)), th1 = Math.acos(cosA(d1));
      flV1.copy(flK).sub(flH); flV2.copy(flA).sub(flK); flAx.crossVectors(flV1, flV2);
      if (flAx.lengthSq() > 1e-8 && Math.abs(th1 - th0) > 1e-4) { flAx.normalize(); flQ.setFromAxisAngle(flAx, th0 - th1); rotWorld(B[1], flQ); B[2].getWorldPosition(flA); }      /* the knee opens or closes for the new hip-to-ankle length */
      flV1.copy(flA).sub(flH).normalize(); flV2.copy(tgt).sub(flH).normalize(); flQ.setFromUnitVectors(flV1, flV2); rotWorld(B[0], flQ);      /* the thigh swings the ankle onto the spot */
      B[2].parent.getWorldQuaternion(flQ2); B[2].quaternion.copy(flQ2.invert().multiply(flFQ)); B[2].updateMatrixWorld(true);
      }
    });
  }      /* the toe bone sits just above the sole */
  /* 1.6: the wrap (owner: "the db animation for tackle looks like a push"). The tackle used the drive block's Pushing clip: arms straight out, palms on his chest.
     Now, while a man holds the runner, his arms reach around him: each hand goes behind the runner's far side at the belt-to-chest line (two-bone IK on the
     arm, eased in over 0.15 s), and his head comes up and to the side, across the runner's body. The legs still drive with the clip. */
  const WRAP = { IN: 7, BEHIND: 0.16, SIDE: 0.17, UP: 0.5, HEAD: 0.45 }, wrT = new T.Vector3(), wrS = new T.Vector3(), wrE = new T.Vector3(), wrH = new T.Vector3(), wrA = new T.Vector3(), wrB = new T.Vector3(), wrQ = new T.Quaternion(), wrX = new T.Vector3();
  function armWrap(b, dt) {
    const d = b.userData, P = d.pp; if (!P) return;
    const want = d.wrapR && bodies[d.wrapR] && !d.rag ? 1 : 0; d.wrapW = (d.wrapW || 0) + (want - (d.wrapW || 0)) * Math.min(1, WRAP.IN * dt); if (d.wrapW < 0.02) return;
    const rb = want ? bodies[d.wrapR] : (d.wrapLast && bodies[d.wrapLast]); if (!rb || !rb.userData.pp) return; if (want) d.wrapLast = d.wrapR;
    const RB = rb.userData.pp.bones, hip = RB.Hips, sp = RB.Spine2 || RB.Spine1; if (!hip || !sp) return;
    if (!d.wrB) { const g = function (n) { return P.obj.getObjectByName('pp_' + n); }; d.wrB = { L: [g('LeftArm'), g('LeftForeArm'), g('LeftHand')], R: [g('RightArm'), g('RightForeArm'), g('RightHand')], head: g('Head') }; }
    hip.getWorldPosition(wrA); sp.getWorldPosition(wrB); const mid = wrA.clone().lerp(wrB, WRAP.UP);
    P.bones.Hips.getWorldPosition(wrX); let ux = mid.x - wrX.x, uy = mid.y - wrX.y; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const W = d.wrapW;
    ['L', 'R'].forEach(function (s2) {
      const B = d.wrB[s2]; if (!B[0] || !B[1] || !B[2]) return;
      const sg = s2 === 'L' ? 1 : -1;      /* his left hand goes round the runner's side on his left */
      wrT.set(mid.x + ux * WRAP.BEHIND - uy * sg * WRAP.SIDE, mid.y + uy * WRAP.BEHIND + ux * sg * WRAP.SIDE, mid.z);
      B[0].getWorldPosition(wrS); B[1].getWorldPosition(wrE); B[2].getWorldPosition(wrH);
      const tgt = wrH.clone().lerp(wrT, W);
      const l1 = wrS.distanceTo(wrE), l2 = wrE.distanceTo(wrH), d0 = wrS.distanceTo(wrH), d1 = Math.max(0.3 * (l1 + l2), Math.min(l1 + l2 - 1e-3, wrS.distanceTo(tgt)));
      const cosA = function (dd) { return Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - dd * dd) / (2 * l1 * l2))); };
      const th0 = Math.acos(cosA(d0)), th1 = Math.acos(cosA(d1));
      flV1.copy(wrE).sub(wrS); flV2.copy(wrH).sub(wrE); flAx.crossVectors(flV1, flV2);
      if (flAx.lengthSq() < 1e-8) flAx.set(0, 0, sg);      /* a straight arm (the push): bend the elbow outward and round */
      flAx.normalize(); if (Math.abs(th1 - th0) > 1e-4) { wrQ.setFromAxisAngle(flAx, th0 - th1); rotWorld(B[1], wrQ); B[2].getWorldPosition(wrH); }
      flV1.copy(wrH).sub(wrS).normalize(); flV2.copy(tgt).sub(wrS).normalize(); wrQ.setFromUnitVectors(flV1, flV2); rotWorld(B[0], wrQ);
    });
    if (d.wrB.head) { wrQ.setFromAxisAngle(wrX.set(0, 0, 1), WRAP.HEAD * W * (d.wrapSg || 1)); rotWorld(d.wrB.head, wrQ); }      /* head up and to one side: across the runner, not into him */
  }
  /* 1.6: LIFE (owner: "no freezing ... more human like motions"). Real people standing still still move: CMU motion capture of people standing (77_02, 111_28,
     113_21) shows, in any one second, the head moving 3-7 cm against the hips and the hips 5-10 cm over the feet. Our idle and held stance frames moved under 3 cm
     half the time. So, on the visible model, a man who is slow (under 2 yd/s) and not falling, diving, catching or throwing gets:
     breathing (chest pitch, 3.4-4.4 s a breath, deeper after he has been running), a slow weight shift (side lean, 6-9 s), and a slight head bob against it.
     Each man has his own rhythm (from his id), so a line of players never moves in step. Down on the grass: heavier breathing only. */
  const lfU = new T.Vector3(), L3D_QBLIFE = { ON: true, FROM: 1.0, RAMP: 0.6, PERIOD: 1.9, SCAN: 0.55 };      /* 1.38: the QB's pocket life: from FROM s of holding it, a scan of +-SCAN rad (head, neck, chest) */
  const LIFE = { BR: 0.05, BR_HARD: 0.1, SW: 0.1, HEAD: 0.05, NK: 0.1, NO: /dive|catch|pass|qthrow|snap|tackle|roll|spin|getup|upB|upF|fallF|intercept|slide|cheer|point/ }, lfQ = new T.Quaternion(), lfA = new T.Vector3(), lfF = new T.Vector3(), lfB = new T.Quaternion();
  const lfPI = { s1: new T.Quaternion(), s2: new T.Quaternion(), neck: new T.Quaternion(), head: new T.Quaternion() }, lfAx = new T.Vector3(), lfQ2 = new T.Quaternion();
  function lfRot(bn, pinv, ax, ang) { if (!bn || Math.abs(ang) < 1e-5) return; lfAx.copy(ax).applyQuaternion(pinv); lfQ2.setFromAxisAngle(lfAx, ang); bn.quaternion.premultiply(lfQ2); }      /* a turn about a world axis, done in the parent's frame (no matrix updates per turn: this runs for every man every frame) */
  function life(b, dt, idSeed) {
    const d = b.userData, P = d.pp; if (!P || d.rag) return;
    if (!d.lfB) { const g = function (n) { return P.obj.getObjectByName('pp_' + n); }; d.lfB = { s1: g('Spine1'), s2: g('Spine2'), neck: g('Neck'), head: g('Head') }; d.lfPh = (idSeed % 97) / 97 * 6.28; d.lfBr = 3.4 + (idSeed % 11) / 10; d.lfSw = 4 + (idSeed % 7) / 3; d.lfHard = 0; }
    const sp = d.rs || 0, role = d.oneW > 0.5 ? d.oneRole || '' : '', downClip = /down/.test(role) || (d.fall || 0) > 0.5;
    d.lfHard = Math.max(0, Math.min(1, d.lfHard + (sp > 4 ? 0.25 : -0.05) * dt));      /* winded after a run: deeper breaths for a while */
    const qbH = L3D_QBLIFE.ON && (d.qbHoldT || 0) > 0 && (role === 'pass' || role === ''), want = downClip ? 1 : qbH ? Math.max(0, Math.min(1, (3 - sp) / 1.5)) : LIFE.NO.test(role) || (d.fall || 0) > 0.1 ? 0 : Math.max(0, Math.min(1, (2 - sp) / 1.5));      /* 1.38: a QB holding the ball breathes and shifts too (he stood like a statue on a long hold) */
    d.lfW = (d.lfW || 0) + (want - (d.lfW || 0)) * Math.min(1, 4 * dt); if (d.lfW < 0.02) return;
    const L = d.lfB; if (!L.s1) return;
    const t = realNow() / 1000, W = d.lfW, br = Math.sin(t * 6.283 / d.lfBr + d.lfPh), sw = Math.sin(t * 6.283 / d.lfSw + d.lfPh * 1.7), amp = LIFE.BR + (LIFE.BR_HARD - LIFE.BR) * d.lfHard;
    b.getWorldQuaternion(lfB); lfA.set(0, 1, 0).applyQuaternion(lfB); lfF.set(1, 0, 0).applyQuaternion(lfB);      /* his left and his forward, in the world */
    ['s1', 's2', 'neck', 'head'].forEach(function (k) { if (L[k]) L[k].parent.getWorldQuaternion(lfPI[k]).invert(); });      /* (the parents' turns as synced this frame; the small turns below barely change them) */
    lfRot(L.s1, lfPI.s1, lfA, br * amp * 0.6 * W); lfRot(L.s2, lfPI.s2, lfA, br * amp * 0.7 * W);      /* the chest rises and falls with the breath */
    if (!downClip) {
      lfRot(L.s1, lfPI.s1, lfF, sw * LIFE.SW * W);      /* weight onto one leg, then the other */
      const n1 = Math.sin(t * 4.1 + d.lfPh) * 0.5 + Math.sin(t * 2.3 + d.lfPh * 2.1) * 0.35 + Math.sin(t * 6.7 + d.lfPh * 0.7) * 0.15, n2 = Math.sin(t * 3.3 + d.lfPh * 1.3) * 0.6 + Math.sin(t * 5.9 + d.lfPh) * 0.4;      /* small restless neck movement (a few overlapping rhythms, never repeating exactly) */
      lfRot(L.neck, lfPI.neck, lfA, n1 * LIFE.NK * W); lfRot(L.neck, lfPI.neck, lfF, n2 * LIFE.NK * 0.6 * W);
      lfRot(L.head, lfPI.head, lfF, -sw * LIFE.SW * 0.7 * W); lfRot(L.head, lfPI.head, lfA, br * LIFE.HEAD * W * 0.5);      /* the head stays level against the lean, and nods a little with the breath */
      if (qbH) { const Q = L3D_QBLIFE, ramp = Math.max(0, Math.min(1, (d.qbHoldT - Q.FROM) / Q.RAMP)), sc = (Math.sin(t * 6.283 / Q.PERIOD + d.lfPh) * 0.75 + Math.sin(t * 6.283 / (Q.PERIOD * 0.53) + d.lfPh * 2.3) * 0.25) * Q.SCAN * ramp * W;
        lfU.set(0, 0, 1).applyQuaternion(lfB); lfRot(L.s2, lfPI.s2, lfU, sc * 0.25); lfRot(L.neck, lfPI.neck, lfU, sc * 0.35); lfRot(L.head, lfPI.head, lfU, sc * 0.4); }      /* 1.38: his eyes go across the field, the shoulders a little with them, while he waits */
    }
    L.s1.updateMatrixWorld(true);      /* once, for the whole upper body */
  }
  /* 1.7: leaning with the body's motion (owner: "more human like motions"). Speeding up, a runner's chest tips forward; braking, it comes back; turning at speed he
     banks into the turn, as a cyclist does. From the drawn body's own speed along his facing and his turn rate. Upper body only, so the planted feet stay put. */
  const LEAN = { ACC: 0.022, ACC_MAX: 0.2, BRAKE_MAX: 0.14, BANK: 0.028, BANK_MAX: 0.22 };
  /* 1.8 (owner: "everyone stands up straight after the snap. in reality, they stay lower"): bent knees and hips under the clip. Each thigh turns forward, the shin back twice as far
     and the foot forward again (the foot stays under the hip and flat), the lower back tips forward over the knees, and the hips come down by what the feet rose */
  const CRB = { IN: 5, SPINE: 0.55 }, crQ = new T.Quaternion(), crV = new T.Vector3(), crA = new T.Vector3();
  function legStraight(b, dt, can) {      /* 1.27 (NFL clips, tracker against tracker: our runners' knees ~10-15 deg more bent, backpedals ~17-20): each leg is stretched toward straight along its own hip-to-ankle line, the foot keeps its angle, and the body rises so the lowest foot stays where it was (no added bob) */
    const d = b.userData, P = d.pp; if (!P || d.rag) return;
    const S = L3D_STRIDE, sp = d.rsF !== undefined ? d.rsF : (d.rs || 0), back = (d.lnV || 0) < -0.8;
    const tgt = can ? Math.max(0, Math.min(1, (sp - S.FROM) / S.RAMP)) * (back ? S.BACK : S.FWD) : 0;
    d.lsW = (d.lsW || 0) + (tgt - (d.lsW || 0)) * Math.min(1, S.IN * dt); const k = d.lsW; if (k < 0.005) return;
    const B = P.bones; if (!B.LeftUpLeg || !B.LeftLeg || !B.LeftFoot || !B.RightUpLeg || !B.RightLeg || !B.RightFoot || !B.Hips) return;
    const lowZ = function () { let z = 1e9; ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].forEach(function (n) { if (B[n]) { B[n].getWorldPosition(crV); z = Math.min(z, crV.z); } }); return z; };
    const z0 = lowZ();
    ['Left', 'Right'].forEach(function (sd) {
      const H = B[sd + 'UpLeg'], K = B[sd + 'Leg'], A = B[sd + 'Foot'];
      H.getWorldPosition(flH); K.getWorldPosition(flK); A.getWorldPosition(flA); A.getWorldQuaternion(flFQ);
      const l1 = flH.distanceTo(flK), l2 = flK.distanceTo(flA), d0 = flH.distanceTo(flA);
      const cosA = function (dd) { return Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - dd * dd) / (2 * l1 * l2))); };
      const in0 = Math.acos(cosA(d0)), flex = Math.PI - in0; if (flex < 0.05) return;      /* in0: the knee's inside angle (pi = straight) */
      const in1 = Math.PI - flex * (1 - k), d1 = Math.min(S.MAXLEN * (l1 + l2), Math.sqrt(Math.max(0, l1 * l1 + l2 * l2 - 2 * l1 * l2 * Math.cos(in1))));
      if (d1 <= d0 + 1e-4) return;
      const th0 = Math.acos(cosA(d0)), th1 = Math.acos(cosA(d1));
      crV.copy(flA).sub(flH).normalize();      /* the leg's line, kept */
      flV1.copy(flK).sub(flH); flV2.copy(flA).sub(flK); flAx.crossVectors(flV1, flV2); if (flAx.lengthSq() < 1e-8) return; flAx.normalize();
      flQ.setFromAxisAngle(flAx, th0 - th1); rotWorld(K, flQ); A.getWorldPosition(flA);
      flV1.copy(flA).sub(flH).normalize(); flQ.setFromUnitVectors(flV1, crV); rotWorld(H, flQ);
      A.parent.getWorldQuaternion(flQ2); A.quaternion.copy(flQ2.invert().multiply(flFQ)); A.updateMatrixWorld(true);
    });
    const dz = lowZ() - z0; if (dz < 0) { B.Hips.getWorldPosition(crV); crV.z -= dz; B.Hips.parent.worldToLocal(crV); B.Hips.position.copy(crV); B.Hips.updateMatrixWorld(true); }
  }
  function crouch(b, dt, tgt) {
    const d = b.userData, P = d.pp; if (!P || d.rag) return;
    d.crW = (d.crW || 0) + ((tgt || 0) - (d.crW || 0)) * Math.min(1, CRB.IN * dt); const a = d.crW; if (a < 0.01) return;
    const B = P.bones; if (!B.LeftUpLeg || !B.RightUpLeg || !B.LeftLeg || !B.RightLeg || !B.Hips) return;
    b.getWorldQuaternion(lfB); crA.set(0, 1, 0).applyQuaternion(lfB);      /* his left: a turn about it by -a swings the knee forward */
    const lowZ = function () { let z = 1e9; ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].forEach(function (n) { if (B[n]) { B[n].getWorldPosition(crV); z = Math.min(z, crV.z); } }); return z; };
    const z0 = lowZ();
    ['Left', 'Right'].forEach(function (sd) { crQ.setFromAxisAngle(crA, -a); rotWorld(B[sd + 'UpLeg'], crQ); crQ.setFromAxisAngle(crA, 2 * a); rotWorld(B[sd + 'Leg'], crQ); if (B[sd + 'Foot']) { crQ.setFromAxisAngle(crA, -a); rotWorld(B[sd + 'Foot'], crQ); } });
    if (B.Spine) { crQ.setFromAxisAngle(crA, a * CRB.SPINE); rotWorld(B.Spine, crQ); }
    const dz = lowZ() - z0; if (dz > 0) { B.Hips.getWorldPosition(crV); crV.z -= dz; B.Hips.parent.worldToLocal(crV); B.Hips.position.copy(crV); B.Hips.updateMatrixWorld(true); }
  }
  function lowFor(pl, d, want, live, carrierId, blocking, state) {      /* how low he plays (radians of hip bend): blockers lowest, the back seven a little less, receivers and the carrier only a touch; less at full speed */
    if (!live || pl.act === 'down' || pl.act === 'hit' || d.dv || (d.fall || 0) > 0.1) return 0;
    if (want && !/^block/.test(want.role)) return 0;      /* his own clip (a stance, a dive, a catch, a throw, a get-up...) already has its shape */
    if (want && /^block/.test(want.role)) return L3D_LOW.LINE * L3D_LOW.IN_BLOCK;
    if (d.reachK === 'ball' && ev.catchZ !== undefined && ev.catchZ < L3D_CATCHZ.LOW) return Math.min(0.75, (L3D_CATCHZ.LOW - ev.catchZ) * 1.4 + 0.15);      /* 1.9: a low ball: he sinks for it (knees and hips) */      /* 1.9 (owner's film 12:18:03): the push clip is already a low drive; the full bend on top put linemen down on a knee, merged into the man across */
    const L = L3D_LOW, sp = Math.hypot(d.rvx || 0, d.rvy || 0), var2 = 0.85 + (hashOf(String(pl.id) + 'lo') % 31) / 100;
    let a = pl.id === carrierId ? L.CARRIER : pl.pos === 'QB' ? L.QB : blocking || pl.pos === 'OL' || pl.pos === 'DL' ? L.LINE : pl.pos === 'LB' || pl.pos === 'DB' ? L.BACK7 : L.SKILL;
    if (!blocking && (d.lnV || 0) < -0.8) a *= L3D_LOW.BACKPEDAL;      /* 1.25: a backpedal is taller than our full crouch (NFL clips: knees about 15 deg straighter than ours) */
    if (!blocking) a *= Math.max(L3D_LOW.RUN_MIN, Math.min(1, 1 - (sp - L3D_LOW.RUN_FROM) / L3D_LOW.RUN_SPAN));      /* sprinting men run taller; 1.25 (measured against NFL broadcast clips): moving men stand taller sooner. Real runners' hips stay near standing height; ours sat lower, with knees about 10 deg more bent at 2.5-6 yd/s */
    return a * var2;
  }
  function lean(b, dt) {
    const d = b.userData, P = d.pp; if (!P || d.rag || !d.lfB || !d.lfB.s1 || dt <= 0) return;
    const role = d.oneW > 0.5 ? d.oneRole || '' : '', off = LIFE.NO.test(role) || /down|block|stance|dready|snap/.test(role) || (d.fall || 0) > 0.1;
    b.getWorldQuaternion(lfB); lfF.set(1, 0, 0).applyQuaternion(lfB); lfA.set(0, 1, 0).applyQuaternion(lfB);
    const vf = (d.rvx || 0) * lfF.x + (d.rvy || 0) * lfF.y, acc = d.lnV === undefined ? 0 : (vf - d.lnV) / dt; d.lnV = vf;
    d.lnA = (d.lnA || 0) + (acc - (d.lnA || 0)) * Math.min(1, 5 * dt);      /* smoothed: a lean comes on over a few steps */
    const pitch = off ? 0 : Math.max(-LEAN.BRAKE_MAX, Math.min(LEAN.ACC_MAX, d.lnA * LEAN.ACC)), bank = off ? 0 : Math.max(-LEAN.BANK_MAX, Math.min(LEAN.BANK_MAX, -(d.yawR || 0) * (d.rs || 0) * LEAN.BANK));
    d.lnP = (d.lnP || 0) + (pitch - (d.lnP || 0)) * Math.min(1, 6 * dt); d.lnB = (d.lnB || 0) + (bank - (d.lnB || 0)) * Math.min(1, 6 * dt);
    if (Math.abs(d.lnP) < 0.004 && Math.abs(d.lnB) < 0.004) return;
    d.lfB.s1.parent.getWorldQuaternion(lfPI.s1).invert();
    lfRot(d.lfB.s1, lfPI.s1, lfA, d.lnP); lfRot(d.lfB.s1, lfPI.s1, lfF, d.lnB); d.lfB.s1.updateMatrixWorld(true);
  }
  /* 1.7: hands to a point (two-bone IK on each arm, eased in): to the ball for a catch (both hands, a little apart), or to the chest of the man he is blocking
     (palms on the front of his pads, inside his shoulders) instead of the push clip's straight arms going into the other man's body */
  const rcN2 = new T.Vector3(), rcN3 = new T.Vector3();      /* 1.23: the push lean */
  const RCH = { IN: 12, BALL_W: 0.075, CHEST_OUT: 0.17, CHEST_W: 0.12, CHEST_DN: 0.06, IN_W: 0.08, IN_DN: 0.12, OUT_W: 0.24, OUT_UP: 0.1 }, rcT = [new T.Vector3(), new T.Vector3()], rcC = new T.Vector3(), rcM = new T.Vector3(), rcU = new T.Vector3();
  function ik2(B, tgt, W, sg) {
    if (!B[0] || !B[1] || !B[2]) return;
    B[0].getWorldPosition(wrS); B[1].getWorldPosition(wrE); B[2].getWorldPosition(wrH);
    const t2 = wrH.clone().lerp(tgt, W), l1 = wrS.distanceTo(wrE), l2 = wrE.distanceTo(wrH), d0 = wrS.distanceTo(wrH), d1 = Math.max(0.3 * (l1 + l2), Math.min(l1 + l2 - 1e-3, wrS.distanceTo(t2)));
    const cosA = function (dd) { return Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - dd * dd) / (2 * l1 * l2))); };
    const th0 = Math.acos(cosA(d0)), th1 = Math.acos(cosA(d1));
    flV1.copy(wrE).sub(wrS); flV2.copy(wrH).sub(wrE); flAx.crossVectors(flV1, flV2); if (flAx.lengthSq() < 1e-8) flAx.set(0, 0, sg); flAx.normalize();
    if (Math.abs(th1 - th0) > 1e-4) { wrQ.setFromAxisAngle(flAx, th0 - th1); rotWorld(B[1], wrQ); B[2].getWorldPosition(wrH); }
    flV1.copy(wrH).sub(wrS).normalize(); flV2.copy(t2).sub(wrS).normalize(); wrQ.setFromUnitVectors(flV1, flV2); rotWorld(B[0], wrQ);
  }
  function handReach(b, dt) {
    const d = b.userData, P = d.pp; if (!P || d.rag) return;
    const k = d.reachK; d.rcW = (d.rcW || 0) + ((k ? 1 : 0) - (d.rcW || 0)) * Math.min(1, RCH.IN * dt); if (d.rcW < 0.02) return;
    const kind = k || d.rcLast; if (k) d.rcLast = k; if (!kind) return;
    if (!d.wrB) { const g = function (n) { return P.obj.getObjectByName('pp_' + n); }; d.wrB = { L: [g('LeftArm'), g('LeftForeArm'), g('LeftHand')], R: [g('RightArm'), g('RightForeArm'), g('RightHand')], head: g('Head') }; }
    b.getWorldQuaternion(lfB); lfA.set(0, 1, 0).applyQuaternion(lfB);      /* his left */
    if (kind === 'hips') { const hp = P.bones.Hips; if (!hp) return; hp.getWorldPosition(rcC); const fw = rcM.set(1, 0, 0).applyQuaternion(lfB); fw.z = 0; if (fw.lengthSq() < 1e-6) return; fw.normalize();      /* 1.29: hands on the hips, elbows out */
      rcC.z += L3D_DRIFT.HIP_UP; rcC.addScaledVector(fw, L3D_DRIFT.HIP_FW); rcT[0].copy(rcC).addScaledVector(lfA, L3D_DRIFT.HIP_W); rcT[1].copy(rcC).addScaledVector(lfA, -L3D_DRIFT.HIP_W); ik2(d.wrB.L, rcT[0], d.rcW, 1); ik2(d.wrB.R, rcT[1], d.rcW, -1); return; }
    if (kind === 'carry') { const sp = P.bones.Spine2 || P.bones.Spine1; if (!sp) return; sp.getWorldPosition(rcC); const fw = rcM.set(1, 0, 0).applyQuaternion(lfB); fw.z = 0; if (fw.lengthSq() < 1e-6) return; fw.normalize();      /* 1.25: the QB's two-hand carry, high at the chest */
      rcC.addScaledVector(fw, L3D_QBCARRY.OUT); rcC.z -= L3D_QBCARRY.DN; rcC.addScaledVector(lfA, -L3D_QBCARRY.SIDE); rcT[0].copy(rcC).addScaledVector(lfA, L3D_QBCARRY.W); rcT[1].copy(rcC).addScaledVector(lfA, -L3D_QBCARRY.W); }
    else if (kind === 'ball') { if (!M.ball || !M.ball.visible) return; rcC.copy(M.ball.position); rcT[0].copy(rcC).addScaledVector(lfA, RCH.BALL_W); rcT[1].copy(rcC).addScaledVector(lfA, -RCH.BALL_W); }
    else if (kind === 'chest') { const ob = bodies[d.reachOpp], OP = ob && ob.userData.pp; if (!OP) return; const sp2 = OP.bones.Spine2 || OP.bones.Spine1; if (!sp2) return; sp2.getWorldPosition(rcC);
      (P.bones.Spine2 || P.bones.Hips).getWorldPosition(rcM); rcU.set(rcM.x - rcC.x, rcM.y - rcC.y, 0); if (rcU.lengthSq() < 1e-6) return; rcU.normalize();
      if (L3D_HEADSLIP.ON) { const sp1 = P.bones.Spine1 || P.bones.Spine, sp2b = P.bones.Spine2; if (sp1 && sp2b) { const pr = [String(d.pid || ''), String(d.reachOpp || '')].sort().join('|'), sg = (hashOf(pr) % 2 ? 1 : -1) * (d.rcDef ? -1 : 1);      /* 1.22: opposite turns for the two men of a pair (the report card showed the same turn sent both heads to the same side) */
          d.slipW = (d.slipW || 0) + (1 - (d.slipW || 0)) * Math.min(1, L3D_HEADSLIP.IN * (d.dtL || 0.016)); const fw = rcM.set(1, 0, 0).applyQuaternion(lfB); wrQ.setFromAxisAngle(fw, sg * L3D_HEADSLIP.ROLL * 0.5 * d.slipW); rotWorld(sp1, wrQ); rotWorld(sp2b, wrQ); const nk = P.bones.Neck; if (nk && L3D_HEADSLIP.NECK) { wrQ.setFromAxisAngle(fw, sg * L3D_HEADSLIP.NECK * d.slipW); rotWorld(nk, wrQ); }
          if (L3D_HEADSLIP.PITCH) { const fw2 = rcN2.set(1, 0, 0).applyQuaternion(lfB); fw2.z = 0; if (fw2.lengthSq() > 1e-6) { fw2.normalize(); const ax = rcN3.set(fw2.y, -fw2.x, 0); wrQ.setFromAxisAngle(ax, L3D_HEADSLIP.PITCH * d.slipW); rotWorld(sp1, wrQ); rotWorld(sp2b, wrQ); } } } }
      const cw = d.rcDef ? RCH.OUT_W : RCH.IN_W, cz = d.rcDef ? -RCH.OUT_UP : RCH.IN_DN;      /* 1.9 (owner's film 13:37, "don't let their arms go through each other"): both men's hands went to the same spot on each other's chests, so the forearms crossed through. The blocker's hands go inside and low (on the numbers), the defender's outside and high (on the shoulder pads) */
      rcC.addScaledVector(rcU, RCH.CHEST_OUT); rcC.z -= cz; rcT[0].copy(rcC).addScaledVector(lfA, cw); rcT[1].copy(rcC).addScaledVector(lfA, -cw); }
    if (kind === 'swim' || kind === 'rip' || kind === 'punch') { const ob = bodies[d.reachOpp], OP = ob && ob.userData.pp; if (!OP) return; const u = Math.min(1, d.ctrU || 0), sp2 = OP.bones.Spine2 || OP.bones.Spine1, hb = OP.bones.Head || sp2; if (!sp2) return;
      sp2.getWorldPosition(rcC); (P.bones.Spine2 || P.bones.Hips).getWorldPosition(rcM); rcU.set(rcM.x - rcC.x, rcM.y - rcC.y, 0); if (rcU.lengthSq() < 1e-6) return; rcU.normalize();      /* rcU: from him toward me */
      const toward = (rcC.x - rcM.x) * lfA.x + (rcC.y - rcM.y) * lfA.y, out = toward > 0 ? 'R' : 'L', inn = out === 'L' ? 'R' : 'L', sgO = out === 'L' ? 1 : -1, sgI = -sgO;      /* the blocker sits a little to one side: the near (inside) arm and the far (outside) arm */
      const sideV = rcT[1].copy(lfA).multiplyScalar(out === 'L' ? 1 : -1);      /* toward my outside arm */
      if (kind === 'punch') { const k = Math.sin(Math.min(1, u / 0.35) * Math.PI / 2) * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3);      /* a hard two-hand punch into the chest, then the hands stay on */
        rcC.addScaledVector(rcU, RCH.CHEST_OUT - 0.14 * k); rcC.z -= RCH.CHEST_DN; rcT[0].copy(rcC).addScaledVector(lfA, RCH.CHEST_W); rcT[1].copy(rcC).addScaledVector(lfA, -RCH.CHEST_W); ik2(d.wrB.L, rcT[0], d.rcW, 1); ik2(d.wrB.R, rcT[1], d.rcW, -1); return; }
      if (kind === 'swim') {      /* he beats him to the outside: the inside hand clubs the blocker's shoulder down; the outside arm goes up and over the blocker's shoulder on that side and comes down behind it */
        hb.getWorldPosition(rcT[0]); const sw = rcT[0].addScaledVector(sideV, 0.2).addScaledVector(rcU, 0.1 - 0.55 * u); sw.z += 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.2)) - 0.1;
        ik2(d.wrB[out], sw, d.rcW, sgO);
        rcC.addScaledVector(rcU, RCH.CHEST_OUT); rcC.z += 0.12 - 0.3 * u; rcC.addScaledVector(sideV, -0.16); ik2(d.wrB[inn], rcC, d.rcW, sgI); return; }
      /* rip, also to the outside: the outside arm swings up from the blocker's hip, under his armpit on that side, to above my own shoulder; the inside hand keeps his chest */
      const rp = rcT[0].copy(rcC).addScaledVector(sideV, 0.22).addScaledVector(rcU, 0.12 - 0.5 * u); rp.z += -0.38 + 0.85 * u;
      ik2(d.wrB[out], rp, d.rcW, sgO);
      rcC.addScaledVector(rcU, RCH.CHEST_OUT); rcC.z -= RCH.CHEST_DN; rcC.addScaledVector(sideV, -RCH.CHEST_W); ik2(d.wrB[inn], rcC, d.rcW * (1 - 0.5 * u), sgI); return; }
    if (kind === 'ground') {      /* 1.9 (owner: "oline hands and ball are not on the ground pre snap"): the lower hand down on the grass (the center's on the ball) */
      d.wrB.L[2].getWorldPosition(rcT[0]); d.wrB.R[2].getWorldPosition(rcT[1]); const side = rcT[0].z < rcT[1].z ? 'L' : 'R', t3 = side === 'L' ? rcT[0] : rcT[1];
      if (d.gndBall && M.ball) { t3.x = M.ball.position.x; t3.y = M.ball.position.y; t3.z = M.ball.position.z + 0.07; } else t3.z = L3D_GROUND_HAND;
      ik2(d.wrB[side], t3, d.rcW, side === 'L' ? 1 : -1); return; }
    if (kind === 'stiff') { const ob = bodies[d.reachOpp], OP = ob && ob.userData.pp; if (!OP) return; const hd2 = OP.bones.Head || OP.bones.Spine2; hd2.getWorldPosition(rcC); rcC.z -= 0.08;      /* the stiff arm: the hand on the near side to the tackler's facemask / shoulder pad */
      (P.bones.Spine2 || P.bones.Hips).getWorldPosition(rcM); const side = (rcC.x - rcM.x) * lfA.x + (rcC.y - rcM.y) * lfA.y > 0 ? 'L' : 'R'; ik2(d.wrB[side], rcC, d.rcW, side === 'L' ? 1 : -1); return; }
    ik2(d.wrB.L, rcT[0], d.rcW, 1); ik2(d.wrB.R, rcT[1], d.rcW, -1);
  }
  const ppW = new Map(), ppQ = new T.Quaternion(), ppR = new T.Quaternion(), ppV = new T.Vector3();
  function syncPlayer(b) {
    const d = b.userData, P = d.pp; if (!P) return;
    b.updateMatrixWorld(true);
    b.getWorldQuaternion(ppR); const rI = ppR.clone().invert(); ppW.clear();
    for (let i = 0; i < P.pairs.length; i++) {
      const q = P.pairs[i], w = rI.clone().multiply(q.x.getWorldQuaternion(ppQ)).multiply(q.K);      /* root frame */
      const wp = ppR.clone().multiply(w);      /* world */
      const par = ppW.get(q.p.parent) || q.p.parent.getWorldQuaternion(new T.Quaternion());
      q.p.quaternion.copy(par.clone().invert().multiply(wp)); ppW.set(q.p, wp);
    }
    P.xh.getWorldPosition(ppV); P.ph.parent.updateWorldMatrix(true, false); P.ph.position.copy(P.ph.parent.worldToLocal(ppV));      /* the hips go where the X Bot's go */
    P.obj.updateMatrixWorld(true);
  }
  /* L3D 0.6: the player's padded parts, built in the bind (T) pose in world terms (the body faces +X, left +Y, up +Z) and attached to the bones, so they move with the clips */
  function dressPlayer(m, pl, uni, sc, wk, wf, skinC, glove, sockC) {
    const P = function (n) { const b0 = bone(m, n); return b0 ? b0.getWorldPosition(new T.Vector3()) : null; };
    const R = function (r) { return r * sc * wf * Math.pow(wk, 0.75); };      /* metres on the mannequin to yards, times his weight and a little of his position's width */
    const yUp = new T.Vector3(0, 1, 0);
    const put = function (boneName, mesh, small) { const b0 = bone(m, boneName); if (!b0) return; mesh.castShadow = !small; b0.attach(mesh); };      /* small parts cast no shadow (fewer draw calls) */
    const limb = function (a, bn, r1, mat, cap) {      /* a padded limb from bone a to bone bn */
      const pa = P(a), pb = P(bn); if (!pa || !pb) return;
      const len = pa.distanceTo(pb), dir = pb.clone().sub(pa).normalize(), r = R(r1);
      const g = new T.CapsuleGeometry(r, Math.max(0.01, len - (cap === false ? 0 : r)), 4, 12);
      const mesh = new T.Mesh(g, mat); mesh.quaternion.setFromUnitVectors(yUp, dir); mesh.position.copy(pa).add(pb).multiplyScalar(0.5); put(a, mesh);
    };
    const blob = function (boneName, at, rx, ry, rz, mat, small) { const mesh = new T.Mesh(new T.SphereGeometry(1, 16, 12), mat); mesh.scale.set(rx, ry, rz); mesh.position.copy(at); put(boneName, mesh, small); return mesh; };
    const J = lam(uni.jersey), Pn = lam(uni.pants), Tr = lam(uni.trim), S = lam(sockC), K = lam(skinC), G = lam(glove), B = lam('#141414');
    ['Left', 'Right'].forEach(function (sd) {
      limb(sd + 'UpLeg', sd + 'Leg', 0.1, Pn);                 /* padded thigh in the pants */
      const kn = P(sd + 'Leg'); if (kn) blob(sd + 'Leg', kn, R(0.085), R(0.085), R(0.085), Pn, true);      /* knee pad, the pants end just below */
      limb(sd + 'Leg', sd + 'Foot', 0.064, S);                 /* sock */
      const ft = P(sd + 'Foot'), te = P(sd + 'ToeBase'); if (ft && te) {      /* cleat */
        const toe = te.clone().add(te.clone().sub(ft).multiplyScalar(0.5)), mid = ft.clone().add(toe).multiplyScalar(0.5), dir = toe.clone().sub(ft); const L = dir.length(); dir.normalize();
        const mesh = new T.Mesh(new T.BoxGeometry(R(0.1), L + R(0.08), R(0.085)), B); mesh.quaternion.setFromUnitVectors(yUp, dir); mesh.position.copy(mid); mesh.position.z -= R(0.02); put(sd + 'Foot', mesh, true);
      }
      limb(sd + 'Arm', sd + 'ForeArm', 0.066, J);              /* sleeve over the arm */
      const el = P(sd + 'ForeArm'); if (el) blob(sd + 'ForeArm', el, R(0.06), R(0.06), R(0.06), Tr, true);      /* trim band at the elbow */
      limb(sd + 'ForeArm', sd + 'Hand', 0.05, K);              /* forearm */
      const hd = P(sd + 'Hand'), md = P(sd + 'HandMiddle1'); if (hd) { const at = md ? hd.clone().lerp(md, 0.6) : hd; blob(sd + 'Hand', at, R(0.06), R(0.07), R(0.045), G, true); }      /* glove */
    });
    const hip = P('Hips'), sp = P('Spine'), s2 = P('Spine2'), nk = P('Neck'), hd = P('Head'), top = P('HeadTop_End');
    if (hip) blob('Hips', hip.clone().add(new T.Vector3(0, 0, R(0.03))), R(0.16), R(0.2), R(0.15), Pn);      /* 0.7: smaller on linemen (it looked like a big white seat from behind) */      /* the seat of the pants, with hip pads */
    if (sp && nk) {      /* the jersey: a torso wider at the chest than the waist, a little flatter front to back */
      const len = sp.distanceTo(nk), g = new T.CylinderGeometry(R(0.23) * wk, R(0.175) * wk, len, 18, 1); g.scale(0.75, 1, 1);
      const mesh = new T.Mesh(g, J); mesh.quaternion.setFromUnitVectors(yUp, nk.clone().sub(sp).normalize()); mesh.position.copy(sp).add(nk).multiplyScalar(0.5); put('Spine', mesh);
    }
    if (s2 && nk) {      /* 0.7: the shoulder pads sit under the jersey: a flattened yoke over the top of the torso, and caps over each shoulder joint that ride on the arms */
      const yoke = s2.clone().lerp(nk, 0.8);
      blob('Spine2', yoke, R(0.16), R(0.235) * wk, R(0.075), J);
      const n = jerseyNo(pl), nm = numMat(n, uni.trim === uni.jersey ? '#ffffff' : uni.trim, contrast(uni.trim, '#000000') > 120 ? '#111111' : '#ffffff');
      ['Left', 'Right'].forEach(function (sd) {
        const sh = P(sd + 'Arm'); if (!sh) return; const out = sd === 'Left' ? 1 : -1;
        const capAt = sh.clone().add(new T.Vector3(0, -out * R(0.015), R(0.045)));
        blob(sd + 'Arm', capAt, R(0.115), R(0.1), R(0.085), J);
        const sn = new T.Mesh(new T.PlaneGeometry(R(0.13), R(0.13)), nm); sn.position.copy(capAt).add(new T.Vector3(0, 0, R(0.087))); sn.rotation.set(0, 0, -Math.PI / 2); put(sd + 'Arm', sn, true);      /* the shoulder number, facing up (TV numbers) */
      });
      /* the number, back (big, high on the back: readable on linemen from behind) and front */
      const at = s2.clone().lerp(sp, 0.25), bsz = R(0.40) * wk, ng = new T.PlaneGeometry(bsz, bsz), dep = R(0.23) * wk * 0.75 + R(0.03);      /* out past the pad yoke, so it shows on a lineman's back in his stance */
      const nmB = nm.clone(); nmB.polygonOffset = true; nmB.polygonOffsetFactor = -4; nmB.polygonOffsetUnits = -4; const bk = new T.Mesh(ng, nmB); bk.rotation.order = 'ZYX'; bk.rotation.set(Math.PI / 2, 0, -Math.PI / 2); bk.position.copy(at).add(new T.Vector3(-dep, 0, 0)); put('Spine2', bk, true);
      const fr = new T.Mesh(ng, nm); fr.rotation.order = 'ZYX'; fr.rotation.set(Math.PI / 2, 0, Math.PI / 2); fr.scale.set(0.7, 0.7, 1); fr.position.copy(at).add(new T.Vector3(dep, 0, -R(0.03))); put('Spine2', fr, true);
    }
    if (nk && hd) limb('Neck', 'Head', 0.07, K);
    if (hd && top) {      /* the helmet: shell with a stripe, a face mask and a chin bar */
      const L = hd.distanceTo(top), c = hd.clone().lerp(top, 0.5), hr = L * 0.72;
      const shell = new T.MeshPhongMaterial({ color: uni.helmet, shininess: 70, specular: 0x666666 });
      const hg = new T.SphereGeometry(1, 20, 16), h = new T.Mesh(hg, shell); h.scale.set(hr * 1.12, hr, hr * 1.02); h.position.copy(c); put('Head', h);
      const st = new T.Mesh(hg, Tr); st.scale.set(hr * 1.14, hr * 0.2, hr * 1.04); st.position.copy(c); put('Head', st, true);
      const mk = lam('#c8c8c8'); [-0.3, 0.0].forEach(function (zz) { const bar = new T.Mesh(new T.TorusGeometry(hr * 1.1, 0.012, 4, 14, Math.PI * 0.9), mk); bar.rotation.set(0, 0, -Math.PI * 0.45); bar.position.copy(c).add(new T.Vector3(0.02, 0, hr * zz)); put('Head', bar, true); });
    }
  }
  /* each frame: blend idle / walk / run by speed, play the run at the player's own speed, then turn the head and place the helmet and number */
  const tq = new T.Quaternion(), tv2 = new T.Vector3(), tv3 = new T.Vector3(), hx = new T.Vector3(), hy = new T.Vector3(), hz = new T.Vector3(), tm4 = new T.Matrix4(), realNow = function () { return performance.now(); };
  function modelStep(b, sp, dt, back, want, wantUp, mv) {
    const d = b.userData, w = { idle: 0, walk: 0, run: 0, back: 0, backF: 0, backwalk: 0, side: 0, sideL: 0 }; d.pSp = sp; d.pLoco = null;
    if (d.ovA) { let mx = 0; for (const n in d.ovA) { const a = d.ovA[n], on = d.ovRole === n && d.ovT !== undefined && d.ovT !== null; d.ovW[n] = (d.ovW[n] || 0) + ((on ? 3 : 0) - (d.ovW[n] || 0)) * Math.min(1, (on ? 14 : 9) * dt); if (on) a.time = Math.max(0, Math.min(a.getClip().duration - 0.001, d.ovT)); a.setEffectiveWeight(d.ovW[n]); mx = Math.max(mx, d.ovW[n]); } d.stW = mx; }      /* 1.7: the stumble (91_59) or the juke (78_20/21), arms and chest over the run */      /* 1.7: the stumble (capture 91_59), arms and chest over the run */
    if (d.upA) { d.upW += ((wantUp ? 6 : 0) - d.upW) * Math.min(1, 12 * dt); if (wantUp) d.upA.time = Math.max(0, Math.min(d.upA.getClip().duration - 0.001, wantUp.time)); d.upA.setEffectiveWeight(d.upW); }      /* weight 6 against the run's 1: the arms and chest mostly follow the catch */
    /* a football clip (want = { role, time }) takes over from idle / walk / run while it is wanted */
    const has = want && d.one[want.role];
    if (has && d.oneRole !== want.role) {      /* 1.7: one football clip to another (a block into the ready crouch, a fall into a get-up) cross-fades: the old one eases out while the new one eases in. It used to cut over in one frame: the checker's worst pose snaps (up to 77 yd/s) */
      const old = d.oneRole && d.one[d.oneRole], nw = d.one[want.role];
      if (d.oneOut && d.oneOut.a === nw) { d.oneOut.a.setEffectiveWeight(0); const w0 = d.oneOut.w; d.oneOut = null; if (old) { d.oneOut = { a: old, w: d.oneW }; } d.oneW = w0; }      /* switching back to the clip that was fading out: pick it up where it is */
      else { if (d.oneOut) d.oneOut.a.setEffectiveWeight(0); d.oneOut = old && d.oneW > 0.02 ? { a: old, w: d.oneW } : null; if (old && !d.oneOut) old.setEffectiveWeight(0); d.oneW = 0; }
      d.oneRole = want.role; }
    if (d.oneOut) { d.oneOut.w *= 1 - Math.min(1, (/^up[BF]$/.test(d.oneRole || '') ? 3.5 : 10) * dt); if (d.oneOut.w < 0.01) { d.oneOut.a.setEffectiveWeight(0); d.oneOut = null; } else d.oneOut.a.setEffectiveWeight(d.oneOut.w); }
    const oneK = /^up[BF]$/.test(d.oneRole || '') && (d.oneOut || !has) ? 4 : 10;      /* lying in one pose to lying in another (the fall into a get-up): a slower blend, so arms and legs don't sweep across in a blink */
    d.oneW += ((has ? 1 : 0) - d.oneW) * Math.min(1, oneK * dt);
    if (d.oneRole && d.one[d.oneRole]) { const a = d.one[d.oneRole]; if (has) a.time = Math.max(0, Math.min(a.getClip().duration - 0.001, want.time)); a.setEffectiveWeight(d.oneW); if (d.oneW < 0.01 && !has) d.oneRole = null; }
    const unitM = sp / d.sc;      /* metres a second in the model's own size */
    let loco = null;
    if (mv && sp >= 0.3) {
      if ((mv.def || mv.scr) && d.act.side && Math.abs(mv.lat) > Math.abs(mv.fwd) * 1.2 && sp < 4.5) loco = mv.lat > 0 && d.act.sideL ? 'sideL' : 'side';      /* a defender shuffling across (to his left: the mirrored clip) */
      else if (mv.fwd < -0.3 && (d.act.back || d.act.backwalk)) loco = (sp < 1.5 || mv.qb) && d.act.backwalk ? 'backwalk' : (sp > 4.2 && d.act.backF ? 'backF' : d.act.back ? 'back' : 'backwalk');      /* backpedal (a fast one past 4.2 yd/s) / the QB's drop (1.0: his own clip) */
    }
    d.pLoco = loco; if (loco) { w[loco] = 1; d.act[loco].timeScale = (loco === 'side' && !d.act.sideL ? (mv.lat < 0 ? 1 : -1) : 1) * Math.max(0.4, unitM / LOCO[loco]); }
    else if (mv && mv.scr && sp >= 0.22) { const k = Math.min(1, Math.max(0, (sp - 0.6) / 1.0)); w.run = k; w.idle = 1 - k; }      /* 1.9 (owner 15:23: "when the qb scrambles forward ... he's just walking. either run, or be shuffling, like a pocket climb"): with the ball, he never walks: short quick steps of the run, or the shuffle going sideways */
    else if (sp < 0.22) w.idle = 1; else if (sp < 2.6) { const k = (sp - 0.22) / 2.38; w.walk = 1 - Math.max(0, k - 0.6) / 0.4; w.idle = Math.max(0, 1 - k * 2.5); w.run = Math.max(0, k - 0.6) / 0.4; } else w.run = 1;
    const kk = Math.min(1, 8 * dt);
    for (const n in w) { d.w[n] += (w[n] - d.w[n]) * kk; if (d.act[n]) d.act[n].setEffectiveWeight(d.w[n] * Math.max(0, 1 - d.oneW - (d.oneOut ? d.oneOut.w : 0))); }
    const unit = sp / d.sc;      /* yards a second in model units */
    if (d.act.run) d.act.run.timeScale = (back && !loco ? -1 : 1) * Math.max(0.5, unit / (MOD.ref.run || 300));
    if (d.act.idle) d.act.idle.timeScale = d.jit;      /* idles breathe at slightly different paces (the run stays matched to the ground, so feet don't slide) */
    if (d.act.walk) d.act.walk.timeScale = (back && !loco ? -1 : 1) * Math.max(0.5, unit / (MOD.ref.walk || 120));
    /* the head turn is added on top of the clip. three.js only rewrites a bone when the clip's value changes, so with a frozen pose (a lineman in his stance)
       last frame's turn would still be there and pile up into a spin: take it back off before the update, then add this frame's. */
    if (d.rag) { ragApply(d); d.addH = 0; }
    else {
    if (d.head && d.addH) { d.head.rotation.y -= d.addH; if (d.neck) d.neck.rotation.y -= d.addH * 0.5; }
    if (d.tuckSave) { d.tuckSave.forEach(function (s2) { s2[0].quaternion.copy(s2[1]); }); d.tuckSave = null; }      /* undo last frame's tuck before the clip (same reason as the head) */
    d.mixer.update(dt);
    d.addH = d.headYaw * 0.6; if (d.head) { d.head.rotation.y += d.addH; if (d.neck) d.neck.rotation.y += d.addH * 0.5; }
    d.tuckW = (d.tuckW || 0) + (((mv && mv.tuck) ? 1 : 0) - (d.tuckW || 0)) * Math.min(1, 14 * dt);
    if (d.tuckW > 0.02) tuckArm(b, d, d.tuckW);
    }
    b.updateMatrixWorld(true);
    if (d.head && d.hf) {      /* the helmet: on the head bone, turned exactly as the head is (an earlier version built it from the body's heading, and spun when a lineman's head pointed forward in his stance) */
      d.head.getWorldPosition(tv2); d.head.getWorldQuaternion(tq);
      hz.copy(d.hu).applyQuaternion(tq).normalize(); hx.copy(d.hf).applyQuaternion(tq); hx.addScaledVector(hz, -hx.dot(hz)).normalize(); hy.crossVectors(hz, hx);
      tm4.makeBasis(hx, hy, hz); d.helm.quaternion.setFromRotationMatrix(tm4);
      const L = d.hL; d.helm.position.copy(tv2).addScaledVector(hz, L * 0.5); d.helm.scale.setScalar(L * 0.82 / 0.16); d.helm.visible = true;
    }
    if (d.spine) { d.spine.getWorldPosition(tv2); d.num.position.copy(tv2); d.num.rotation.set(d.fall * Math.PI / 2 * 0.97, 0, 0); d.num.rotation.order = 'ZYX'; d.num.rotation.set(0, d.fall * Math.PI / 2 * 0.97, d.yaw); d.num.visible = d.fall < 0.4 && !d.rag; }
  }
  /* ---------------- L3D 0.4: physics-driven falls (cannon-es ragdolls) ----------------
     At the whistle the runner (and the tackler, when he goes down) stop playing clips and become 11 linked boxes: pelvis, chest, head, upper arms, forearms,
     thighs, shins. They start from the exact pose and speed he had, get a push in the direction of the hit, and fall under gravity; the bones copy the boxes.
     Drawing only: the sim has already decided the play. New snap = back to animation. First pass (owner, Dec 17 1:47 AM): numbers below are first guesses. */
  const RAG_CFG = {
    G: 10.7,                 /* gravity, yards / s^2 */
    HIT: 2.6, HIT_TK: 2.0,   /* the push in yards / s at the chest: the runner away from the tackler, the tackler toward the runner */
    KEEP_V: 0.8,             /* share of his running speed the body keeps */
    CONE: 0.75, TWIST: 0.35, /* joint limits (radians) */
    LIN_DAMP: 0.08, ANG_DAMP: 0.45, FRICTION: 0.7,
  };
  const RAG_SEG = [      /* body part: its bone, where the box ends, parent part, box half-width (model metres), mass */
    { n: 'pelvis', b: 'Hips', e: 'Spine1', p: null, r: 0.15, m: 12 },
    { n: 'chest', b: 'Spine2', e: 'Neck', p: 'pelvis', r: 0.17, m: 16 },
    { n: 'head', b: 'Head', e: 'HeadTop_End', p: 'chest', r: 0.1, m: 5 },
    { n: 'armL', b: 'LeftArm', e: 'LeftForeArm', p: 'chest', r: 0.055, m: 2.5 }, { n: 'foreL', b: 'LeftForeArm', e: 'LeftHand', p: 'armL', r: 0.045, m: 1.6 },
    { n: 'armR', b: 'RightArm', e: 'RightForeArm', p: 'chest', r: 0.055, m: 2.5 }, { n: 'foreR', b: 'RightForeArm', e: 'RightHand', p: 'armR', r: 0.045, m: 1.6 },
    { n: 'thighL', b: 'LeftUpLeg', e: 'LeftLeg', p: 'pelvis', r: 0.075, m: 8 }, { n: 'shinL', b: 'LeftLeg', e: 'LeftFoot', p: 'thighL', r: 0.055, m: 4 },
    { n: 'thighR', b: 'RightUpLeg', e: 'RightLeg', p: 'pelvis', r: 0.075, m: 8 }, { n: 'shinR', b: 'RightLeg', e: 'RightFoot', p: 'thighR', r: 0.055, m: 4 },
  ];
  const RAG = { world: null, n: 0 };
  function ragWorld() {
    if (RAG.world || typeof CANNON === 'undefined') return RAG.world;
    const C = CANNON, w = new C.World({ gravity: new C.Vec3(0, 0, -RAG_CFG.G) });
    w.allowSleep = true; w.defaultContactMaterial.friction = RAG_CFG.FRICTION; w.defaultContactMaterial.restitution = 0.05;
    const g = new C.Body({ mass: 0, shape: new C.Plane() }); g.collisionFilterGroup = 1; g.collisionFilterMask = -1; w.addBody(g);
    RAG.world = w; return w;
  }
  const rv1 = new T.Vector3(), rv2 = new T.Vector3(), rq1 = new T.Quaternion(), rq2 = new T.Quaternion(), zAxis = new T.Vector3(0, 0, 1), rm4 = new T.Matrix4();
  function startRag(b, pl, push) {
    const w = ragWorld(); if (!w) return null; const C = CANNON, d = b.userData, root = d.mroot;
    d.body.quaternion.identity(); d.body.position.set(0, 0, 0); d.fall = 0; b.updateMatrixWorld(true);
    const grp = 2 << (RAG.n++ % 12), parts = {}, bl = [];
    const sc = d.sc;
    RAG_SEG.forEach(function (sg) {
      const bn = bone(root, sg.b), en = bone(root, sg.e); if (!bn || !en) return;
      bn.getWorldPosition(rv1); en.getWorldPosition(rv2);
      const len = Math.max(0.05, rv1.distanceTo(rv2)), mid = rv1.clone().add(rv2).multiplyScalar(0.5), dir = rv2.clone().sub(rv1).normalize();
      const hw = sg.r * sc * (sg.n === 'pelvis' || sg.n === 'chest' ? Math.min(1.3, d.wk || 1) : 1);
      const qB = new T.Quaternion().setFromUnitVectors(zAxis, dir);
      const body = new C.Body({ mass: sg.m, shape: new C.Box(new C.Vec3(hw, hw * (sg.n === 'chest' || sg.n === 'pelvis' ? 1.5 : 1), len / 2)), linearDamping: RAG_CFG.LIN_DAMP, angularDamping: RAG_CFG.ANG_DAMP });
      body.position.set(mid.x, mid.y, Math.max(hw + 0.02, mid.z)); body.quaternion.set(qB.x, qB.y, qB.z, qB.w);
      body.collisionFilterGroup = grp; body.collisionFilterMask = -1 ^ grp;
      body.velocity.set(push.vx, push.vy, 0);
      w.addBody(body);
      const qb = bn.getWorldQuaternion(new T.Quaternion());
      const part = { sg: sg, bone: bn, body: body, off: qB.clone().invert().multiply(qb), len: len,
        poff: sg.n === 'pelvis' ? rv1.clone().sub(mid).applyQuaternion(qB.clone().invert()) : null };
      parts[sg.n] = part; bl.push(part);
    });
    /* joints: a ball joint with limits where each part meets its parent (at the child bone's start) */
    const cons = [];
    bl.forEach(function (pt) {
      if (!pt.sg.p || !parts[pt.sg.p]) return; const pa = parts[pt.sg.p];
      pt.bone.getWorldPosition(rv1);
      const toLocal = function (body, v) { const q = new T.Quaternion(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).invert(); return v.clone().sub(new T.Vector3(body.position.x, body.position.y, body.position.z)).applyQuaternion(q); };
      const pA = toLocal(pa.body, rv1), pB = toLocal(pt.body, rv1);
      const axW = new T.Vector3(0, 0, 1).applyQuaternion(new T.Quaternion(pt.body.quaternion.x, pt.body.quaternion.y, pt.body.quaternion.z, pt.body.quaternion.w));
      const axA = axW.clone().applyQuaternion(new T.Quaternion(pa.body.quaternion.x, pa.body.quaternion.y, pa.body.quaternion.z, pa.body.quaternion.w).invert());
      const c = new C.ConeTwistConstraint(pa.body, pt.body, { pivotA: new C.Vec3(pA.x, pA.y, pA.z), pivotB: new C.Vec3(pB.x, pB.y, pB.z), axisA: new C.Vec3(axA.x, axA.y, axA.z), axisB: new C.Vec3(0, 0, 1),
        angle: pt.sg.n === 'head' ? 0.5 : RAG_CFG.CONE, twistAngle: RAG_CFG.TWIST, collideConnected: false });
      w.addConstraint(c); cons.push(c);
    });
    /* the push of the hit, at the chest */
    if (parts.chest) { const ch = parts.chest.body; ch.applyImpulse(new C.Vec3(push.hx * ch.mass, push.hy * ch.mass, 0.6 * ch.mass)); }
    if (parts.head) { const hd = parts.head.body; hd.applyImpulse(new C.Vec3(push.hx * hd.mass * 0.8, push.hy * hd.mass * 0.8, 0)); }
    d.mixer.stopAllAction();      /* the clips let go of the bones */
    return { parts: bl, cons: cons, t: 0 };
  }
  function ragApply(d) {
    const r = d.rag; if (!r) return;
    r.parts.forEach(function (pt) {      /* parents come first in RAG_SEG, so each bone's parent is already placed */
      const B = pt.body, qB = rq1.set(B.quaternion.x, B.quaternion.y, B.quaternion.z, B.quaternion.w), want = qB.clone().multiply(pt.off);
      const par = pt.bone.parent; par.updateWorldMatrix(true, false); par.getWorldQuaternion(rq2);
      pt.bone.quaternion.copy(rq2.invert().multiply(want));
      if (pt.poff) { const wp = new T.Vector3(B.position.x, B.position.y, B.position.z).add(pt.poff.clone().applyQuaternion(qB)); rm4.copy(par.matrixWorld).invert(); pt.bone.position.copy(wp.applyMatrix4(rm4)); }
      pt.bone.updateWorldMatrix(false, true);
    });
  }
  function endRag(d) {
    const r = d.rag; if (!r) return; const w = RAG.world;
    r.cons.forEach(function (c) { w.removeConstraint(c); }); r.parts.forEach(function (pt) { w.removeBody(pt.body); });
    d.rag = null; d.ragDone = false;
    for (const n in d.act) { d.act[n].reset(); d.act[n].play(); } for (const n in d.one) { d.one[n].reset(); d.one[n].play(); d.one[n].setEffectiveWeight(0); d.one[n].timeScale = 0; } d.oneOut = null; d.pin = null; d.pinOff = null; d.jmp = null; if (d.ovA) { for (const n in d.ovA) { d.ovA[n].reset(); d.ovA[n].play(); d.ovA[n].setEffectiveWeight(0); d.ovA[n].timeScale = 0; } d.ovW = {}; d.stW = 0; d.st0 = undefined; d.ovRole = null; } if (d.upA) { d.upA.reset(); d.upA.play(); d.upA.setEffectiveWeight(0); d.upA.timeScale = 0; }
    d.oneRole = null; d.oneW = 0;
  }
  let ragAcc = 0;
  function ragStep(dt) { if (!RAG.world) return; RAG.world.step(1 / 60, dt, 4); }
  /* L3D 0.5: the ball tucked to the chest: the right upper arm turned down along the side, the forearm across the body (aimed in world terms, so it works for any clip) */
  const ta0 = new T.Vector3(), ta1 = new T.Vector3(), taQ = new T.Quaternion(), taQ2 = new T.Quaternion(), taI = new T.Quaternion();
  function aimBone(bn, child, dir, w, save) {
    bn.updateWorldMatrix(true, false); bn.getWorldPosition(ta0); child.getWorldPosition(ta1);
    const cur = ta1.sub(ta0).normalize(); taQ.setFromUnitVectors(cur, dir); taQ2.copy(taI).slerp(taQ, w);
    save.push([bn, bn.quaternion.clone()]);
    const world = bn.getWorldQuaternion(new T.Quaternion()), want = taQ2.clone().multiply(world), par = bn.parent.getWorldQuaternion(new T.Quaternion());
    bn.quaternion.copy(par.invert().multiply(want)); bn.updateWorldMatrix(false, true);
  }
  const tkA = new T.Vector3(), tkB = new T.Vector3(), tkC = new T.Vector3(), tkD = new T.Vector3();
  function tuckArm(b, d, w) {
    const root = d.mroot, ua = bone(root, 'RightArm'), fa = bone(root, 'RightForeArm'), hd = bone(root, 'RightHand'); if (!ua || !fa || !hd) return;
    b.updateMatrixWorld(true);
    /* L3D 0.7: aimed from the chest's own axes (not the field), so the ball stays locked to the body through a tackle, a fall and the get-up */
    const sp = bone(root, 'Spine'), nk = bone(root, 'Neck'), sl = bone(root, 'LeftShoulder'), sr = bone(root, 'RightShoulder');
    let fwd, left, up;
    if (sp && nk && sl && sr) {
      sp.getWorldPosition(tkA); nk.getWorldPosition(tkB); sl.getWorldPosition(tkC); sr.getWorldPosition(tkD);
      up = tkB.clone().sub(tkA).normalize(); left = tkC.clone().sub(tkD); left.addScaledVector(up, -left.dot(up)).normalize(); fwd = left.clone().cross(up).normalize();
    } else { const y = d.yaw; fwd = new T.Vector3(Math.cos(y), Math.sin(y), 0); left = new T.Vector3(-Math.sin(y), Math.cos(y), 0); up = new T.Vector3(0, 0, 1); }
    const save = [];
    aimBone(ua, fa, up.clone().multiplyScalar(-0.9).addScaledVector(fwd, 0.12).addScaledVector(left, -0.12).normalize(), w, save);      /* 1.9: elbow tight to the side (was out in front) */
    aimBone(fa, hd, fwd.clone().multiplyScalar(0.55).addScaledVector(left, 0.6).addScaledVector(up, 0.6).normalize(), w, save);      /* ... and the forearm up across the chest, so the ball rides high and tight */
    /* 1.9 (owner's film 13:36, "the running with the ball is unnatural. other arm should bend and pump"): the free arm keeps the run clip's swing at the shoulder but bends
       at the elbow (about 90 degrees, forearm forward and up), so it pumps instead of hanging straight. Only while he is really running */
    const la = bone(root, 'LeftArm'), lf = bone(root, 'LeftForeArm'), lh = bone(root, 'LeftHand'), rk = Math.min(1, Math.max(0, ((d.rs || 0) - 1.5) / 2.5)) * w;
    if (la && lf && lh && rk > 0.02) { la.updateWorldMatrix(true, false); la.getWorldPosition(tkA); lf.getWorldPosition(tkB); const u = tkB.sub(tkA).normalize();
      const f2 = fwd.clone().addScaledVector(u, -fwd.dot(u)); if (f2.lengthSq() > 1e-4) { f2.normalize(); const th = L3D_PUMP.ELBOW; aimBone(lf, lh, u.clone().multiplyScalar(Math.cos(th)).addScaledVector(f2, Math.sin(th)).addScaledVector(left, -0.15).normalize(), rk, save); } }
    d.tuckSave = save;
  }
  const bodies = {};
  /* 1.5: the officials. Five men in stripes (referee behind the offense, umpire behind the defensive line, a judge on each sideline at the line,
     a back judge deep) on the same body as the players, helmets off. They follow the play at their own pace and walk to the spot after the whistle.
     On the screen only; the sim knows nothing of them. Drawn at quality HIGH. */
  const REF_UNI = { jersey: '#f4f4f4', trim: '#151515', pants: '#1c1c1c', helmet: '#f4f4f4' };
  const OFFICIALS = [{ id: 'ref_R', at: 'R' }, { id: 'ref_U', at: 'U' }, { id: 'ref_H', at: 'H' }, { id: 'ref_L', at: 'L' }, { id: 'ref_B', at: 'B' }];
  let refTex = null;
  function refStripes() { if (refTex) return refTex; const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#141414' : '#f4f4f4'; g.fillRect(i * 8, 0, 8, 8); } refTex = new T.CanvasTexture(c); refTex.colorSpace = T.SRGBColorSpace; refTex.wrapS = refTex.wrapT = T.RepeatWrapping; refTex.repeat.set(3, 1); return refTex; }
  /* 1.7 PEOPLE (owner: "the refs ... need to look like normal people", "can you just use a model that's not a football player", "maybe you could also use them for coaches on the sidelines").
     Two Mixamo men (people3d.js). Each official or coach still has the hidden X Bot that plays the clips; the man's bones copy the X Bot's every frame, bone for bone
     (the same Mixamo skeleton): his turn away from the T-pose is the X Bot's turn away from its T-pose (Qman = Qx * Qx_rest^-1 * Qman_rest, in each model's own frame),
     and his hips sit where the X Bot's are, scaled to his height. */
  const MIXN = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase'];
  const mixNm = function (n) { return n.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, ''); };      /* the converter split the skeleton per mesh (Spine1, Spine1_1, Spine1_2 ...): all copies are the same bone */
  function relQ(root, bn, out) { root.updateMatrixWorld(true); const rq = root.getWorldQuaternion(new T.Quaternion()).invert(); return out.copy(rq).multiply(bn.getWorldQuaternion(new T.Quaternion())); }
  function loadPeople() {
    if (typeof L3D_PEOPLE === 'undefined') return; MOD.mix = {};
    const xr = T.SkeletonUtils.clone(MOD.gltf.scene); xr.updateMatrixWorld(true); MOD.xRest = {}; MIXN.forEach(function (n) { const x = bone(xr, n); if (x) MOD.xRest[n] = relQ(xr, x, new T.Quaternion()); });
    const xh = bone(xr, 'Hips'), xs = new T.Vector3(); xr.worldToLocal(xh.getWorldPosition(xs)); MOD.xHipH = xs.y;
    Object.keys(L3D_PEOPLE).forEach(function (k) { try {
      const bin = atob(L3D_PEOPLE[k]), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new T.GLTFLoader().parse(buf.buffer, '', function (g) { const sc0 = g.scene; sc0.updateMatrixWorld(true); const bs = {}; sc0.traverse(function (o) { if (o.isBone && !bs[mixNm(o.name)]) bs[mixNm(o.name)] = o; });
        const rest = {}; MIXN.forEach(function (n) { if (bs[n]) rest[n] = relQ(sc0, bs[n], new T.Quaternion()); }); const hv = new T.Vector3(); sc0.worldToLocal(bs.Hips.getWorldPosition(hv));
        MOD.mix[k] = { scene: sc0, rest: rest, hipH: hv.y, head: headDims(sc0, bs.Head) }; }, function (e) { console.error('L3D: people model failed', k, e); });
    } catch (e) { console.error('L3D: people model failed', k, e); } });
  }
  function headDims(sc0, hb) {      /* the head's size in the head bone's own frame (Y up the neck, Z forward), from the skin vertices that follow the head bone */
    if (!hb) return null; sc0.updateMatrixWorld(true); const inv = hb.matrixWorld.clone().invert(), v = new T.Vector3(), D = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, n: 0 };
    sc0.traverse(function (o) { if (!o.isSkinnedMesh) return; const P = o.geometry.attributes.position, SI = o.geometry.attributes.skinIndex, SW = o.geometry.attributes.skinWeight; if (!SI) return; const his = []; o.skeleton.bones.forEach(function (bb, ix) { if (mixNm(bb.name) === 'Head') his.push(ix); }); if (!his.length) return;
      for (let i = 0; i < P.count; i++) { let w = 0; for (let c = 0; c < 4; c++) if (his.indexOf(SI.getComponent(i, c)) >= 0) w += SW.getComponent(i, c); if (w < 0.6) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); D.x0 = Math.min(D.x0, v.x); D.x1 = Math.max(D.x1, v.x); D.y0 = Math.min(D.y0, v.y); D.y1 = Math.max(D.y1, v.y); D.z0 = Math.min(D.z0, v.z); D.z1 = Math.max(D.z1, v.z); D.n++; } });
    return D.n > 50 ? D : null;
  }
  function capMesh(D, col) {      /* 1.7 (owner: "the hats are just too big. reference the looks of a real baseball hat"): a ball cap built to his own head: a snug six-panel crown that comes down to the forehead in front and over the tops of the ears, a stiff curved bill about a third of the head's height long, and the button on top */
    const H = D.y1 - D.y0, W = (D.x1 - D.x0) / 2, Dp = (D.z1 - D.z0) / 2, zc = (D.z1 + D.z0) / 2, band = D.y0 + H * CAP.BAND, g = new T.Group(), mat = lam(col), dark = lam(col === '#f4f4f4' ? '#dcdcdc' : '#0a0a0a');
    mat.side = T.DoubleSide; const crown = new T.Mesh(new T.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    crown.scale.set(W * CAP.FIT, (D.y1 - band) * CAP.TOP, Dp * CAP.FIT_Z); crown.position.set(0, band, zc - Dp * 0.1); crown.rotation.x = -CAP.TILT; g.add(crown);
    const bill = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 24, 1, false, -Math.PI * 0.5, Math.PI), mat);      /* half a disc: the bill */
    bill.scale.set(W * 0.92, H * 0.012, H * CAP.BILL); bill.position.set(0, band - H * 0.01, zc + Dp * CAP.FIT * 0.82); bill.rotation.x = CAP.BILL_DIP; g.add(bill);
    const btn = new T.Mesh(new T.SphereGeometry(H * 0.022, 8, 6), dark); btn.position.set(0, band + (D.y1 - band) * CAP.TOP * 0.99, zc); g.add(btn);
    g.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); return g;
  }
  function stripeMat() {      /* black and white vertical stripes, from the model's own left-right position, so they run straight whatever the shirt's texture layout */
    const m = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    m.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vStrX;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvStrX = position.x;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vStrX;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= step(0.5, fract(vStrX * ' + PEOPLE.STRIPE_K.toFixed(4) + ')) * 0.94 + 0.05;'); };
    m.customProgramCacheKey = function () { return 'l3dStripes' + PEOPLE.STRIPE_K; }; return m;
  }
  function mixAttach(b, kind, style) {      /* a man on body b: style { shirt: 'stripes' | colour, pants, shoes } */
    const d = b.userData, M0 = MOD.mix && MOD.mix[kind], m = d.mroot; if (!M0 || !m) return null;
    const o = T.SkeletonUtils.clone(M0.scene), bs = {}, all = {}; o.traverse(function (x) { if (x.isBone) { const n = mixNm(x.name); if (!bs[n]) bs[n] = x; (all[n] = all[n] || []).push(x); } if (x.isMesh) { x.castShadow = true; x.frustumCulled = false;
        const nm = (x.name || '').toLowerCase();
        if (/shirt/.test(nm) && style.shirt) x.material = style.shirt === 'stripes' ? stripeMat() : (function () { const q = x.material.clone(); q.color.set(style.shirt); return q; })();
        else if (/pants/.test(nm) && style.pants) { const q = x.material.clone(); q.color.set(style.pants); q.map = style.pantsMap ? q.map : null; x.material = q; }
        else if (/sneaker|shoe/.test(nm) && style.shoes) { const q = x.material.clone(); q.color.set(style.shoes); q.map = null; x.material = q; } } });
    m.parent.add(o); o.position.copy(m.position); o.quaternion.copy(m.quaternion); o.scale.copy(m.scale).multiplyScalar(MOD.xHipH / M0.hipH * (style.size || 1));
    if (style.cap && M0.head && bs.Head) bs.Head.add(capMesh(M0.head, style.cap));
    return { o: o, bones: bs, all: all, M0: M0, k: MOD.xHipH / M0.hipH };
  }
  const mxQ = new T.Quaternion(), mxQ2 = new T.Quaternion(), mxV = new T.Vector3();
  function mixSync(d) {
    const X = d.mix, m = d.mroot; if (!X || !m) return; m.updateMatrixWorld(true); X.o.updateMatrixWorld(true);
    const rx = m.getWorldQuaternion(new T.Quaternion()).invert(), ro = X.o.getWorldQuaternion(new T.Quaternion()), roI = ro.clone().invert();
    MIXN.forEach(function (n) { const xb = bone(m, n), mb = X.bones[n], xr = MOD.xRest[n], mr = X.M0.rest[n]; if (!xb || !mb || !xr || !mr) return;
      mxQ.copy(rx).multiply(xb.getWorldQuaternion(mxQ2)).multiply(xr.clone().invert()).multiply(mr);      /* his turn, in his model's frame */
      const wq = ro.clone().multiply(mxQ); (X.all[n] || [mb]).forEach(function (cb) { const pw = cb.parent.getWorldQuaternion(new T.Quaternion()); cb.quaternion.copy(pw.invert().multiply(wq)); cb.updateMatrixWorld(true); }); });
    const xh = bone(m, 'Hips'); if (xh) (X.all.Hips || []).forEach(function (mh) { xh.getWorldPosition(mxV); mh.parent.worldToLocal(mxV); mh.position.copy(mxV); mh.updateMatrixWorld(true); });      /* hips where the X Bot's are (his root is scaled to the same hip height) */
  }
  /* 1.8 (owner: "refs act like refs", "coaches react"): arm signals on the hidden X Bot's bones, before the visible man copies them (mixSync / syncPlayer).
     td: both arms straight up · inc: arms waved across in front · fd: one arm pointing the way the offense goes · wh: a hand to the mouth with the whistle
     clap: hands meeting in front · head: hands on top of the head · cross: arms folded · hips: hands on the hips */
  const GEST = { IN: 6, LEN: 1.04 };
  let fdNow = { st: null, x: null };
  const gsV = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()], gsT = [new T.Vector3(), new T.Vector3()];
  function gesture(b, d, g, face, dt) {
    const m = d.mroot; if (!m) return;
    if (!d.gsB) { const q = function (n) { return bone(m, n); }; d.gsB = { L: [q('LeftArm'), q('LeftForeArm'), q('LeftHand')], R: [q('RightArm'), q('RightForeArm'), q('RightHand')], head: q('Head') }; }
    const G = d.gsB; if (!G.L[0] || !G.R[0] || !G.L[2] || !G.R[2]) return;
    d.gsW = (d.gsW || 0) + ((g ? 1 : 0) - (d.gsW || 0)) * Math.min(1, GEST.IN * dt); if (g) d.gsLast = g; else g = d.gsLast;
    if (!g || d.gsW < 0.02) return;
    m.updateMatrixWorld(true);
    const sL = G.L[0].getWorldPosition(gsV[0]), sR = G.R[0].getWorldPosition(gsV[1]), mid = gsV[2].copy(sL).add(sR).multiplyScalar(0.5), up = gsV[3].set(0, 0, 1);
    const left = gsV[4].copy(sL).sub(sR); left.z = 0; left.normalize(); const fwd = gsV[5].set(Math.cos(face), -Math.sin(face), 0);
    if (fwd.dot(gsV[6].crossVectors(left, up)) < 0) { /* keep fwd as given */ }
    const len = (G.L[0].getWorldPosition(gsV[6]).distanceTo(G.L[1].getWorldPosition(gsT[0])) + gsT[0].distanceTo(G.L[2].getWorldPosition(gsT[1]))) * GEST.LEN;
    const tL = gsT[0], tR = gsT[1], t = g.t || 0, W = d.gsW, kd = g.kind;
    let one = null;      /* 'L' or 'R' when only one arm moves */
    if (kd === 'td') { tL.copy(sL).addScaledVector(up, len).addScaledVector(left, 0.06); tR.copy(sR).addScaledVector(up, len).addScaledVector(left, -0.06); }
    else if (kd === 'inc') { const w = Math.sin(t * 7.5), o2 = 0.1 - 0.42 * w; tL.copy(mid).addScaledVector(fwd, 0.42).addScaledVector(up, -0.06).addScaledVector(left, o2); tR.copy(mid).addScaledVector(fwd, 0.4).addScaledVector(up, 0.02).addScaledVector(left, -o2); }
    else if (kd === 'fd') { one = sL.x > sR.x ? 'L' : 'R'; const s0 = one === 'L' ? sL : sR, tt = one === 'L' ? tL : tR; tt.copy(s0).add(gsV[6].set(len * 1.1, 0, 0.04)); }
    else if (kd === 'wh') { one = 'R'; G.head.getWorldPosition(tR); tR.addScaledVector(fwd, 0.13).addScaledVector(up, -0.08); }
    else if (kd === 'clap') { const c = Math.max(0, Math.sin(t * 13)); tL.copy(mid).addScaledVector(fwd, 0.36).addScaledVector(up, -0.1).addScaledVector(left, 0.035 + 0.13 * c); tR.copy(mid).addScaledVector(fwd, 0.36).addScaledVector(up, -0.1).addScaledVector(left, -0.035 - 0.13 * c); }
    else if (kd === 'head') { G.head.getWorldPosition(tL); tL.addScaledVector(up, 0.15).addScaledVector(left, 0.08).addScaledVector(fwd, -0.05); tR.copy(tL).addScaledVector(left, -0.14); }
    else if (kd === 'cross') { tL.copy(mid).addScaledVector(fwd, 0.17).addScaledVector(up, -0.23).addScaledVector(left, -0.13); tR.copy(mid).addScaledVector(fwd, 0.21).addScaledVector(up, -0.2).addScaledVector(left, 0.13); }
    else if (kd === 'hips') { tL.copy(sL).addScaledVector(up, -0.47).addScaledVector(left, 0.07).addScaledVector(fwd, 0.02); tR.copy(sR).addScaledVector(up, -0.47).addScaledVector(left, -0.07).addScaledVector(fwd, 0.02); }
    else return;
    if (one !== 'R') { if (one === 'L' || !one) ik2(G.L, tL, W, 1); }
    if (one !== 'L') ik2(G.R, tR, W, -1);
    m.updateMatrixWorld(true);
  }
  function refSignal(o, d, state, near) {      /* what this official is signalling now, if anything */
    const now = realNow();
    if (ev.whistle && d.whE !== ev.whistle) { d.whE = ev.whistle; d.whT = near && o.at !== 'B' ? now + (hashOf(o.id) % 5) * 60 : 0; }
    if (d.whT && now >= d.whT && now - d.whT < 900) return { kind: 'wh', t: (now - d.whT) / 1000 };
    if (state.phase !== 'dead' || !ev.deadAt) return null;
    const t = (now - ev.deadAt) / 1000 - 0.35 - (hashOf(o.id + 's') % 7) * 0.06, out = state.outcome;
    if (ev.cheer && o.at !== 'U' && t > 0.5 && t < 5) return { kind: 'td', t: t };
    if (out === 'INCOMPLETE' && o.at !== 'U' && t > 0.5 && t < 2.8) return { kind: 'inc', t: t - 0.5 };
    if ((o.at === 'H' || o.at === 'L') && !ev.cheer && (out === 'RUSH' || out === 'COMPLETE') && fdNow.st === state && fdNow.x !== null && state.ball.x >= fdNow.x && t > 0.9 && t < 3.6) return { kind: 'fd', t: t };
    return null;
  }
  function coachSignal(o, d, state) {      /* coaches: folded arms or hands on hips while they watch; a big play gets a reaction */
    const now = realNow(), h = hashOf(o.id + 'k'), idle = o.pl ? (h % 3 === 0 ? { kind: 'hips', t: 0 } : null) : { kind: h % 2 ? 'cross' : 'hips', t: 0 };      /* players on the bench side: some with hands on hips, the rest just standing */
    if (state.phase !== 'dead' || !ev.deadAt) return state.phase === 'live' && h % 3 === 0 ? null : idle;
    const t = (now - ev.deadAt) / 1000 - 0.2 - (h % 5) * 0.08, out = state.outcome, mine = o.side;
    if (t < 0) return idle;
    const good = ev.cheer || out === 'COMPLETE' && state.ball.x - state.los >= 15 || (fdNow.st === state && fdNow.x !== null && state.ball.x >= fdNow.x && (out === 'RUSH' || out === 'COMPLETE'));
    const bad = (out === 'INTERCEPTED' && !ev.cheer) || out === 'SACKED' || out === 'FUMBLE';
    if (t > 4) return idle;
    const rx = hashOf(o.id + 'r' + (ev.seed || 0)) % 10;      /* 1.8 (owner: "don't overdo it. they get repetitive"): not everyone reacts every time, and it changes from play to play */
    if (o.pl ? rx < (ev.cheer ? 2 : 5) : !ev.cheer && rx < 4) return idle;
    if (ev.cheer) return mine === (ev.cheerSide || 'off') ? (t < (o.pl ? 3 : 1.8) ? { kind: 'td', t: t } : { kind: 'clap', t: t }) : (t < 2.6 && h % 3 ? { kind: 'head', t: t } : idle);
    if (good) return mine === 'off' ? (t < 2.2 ? { kind: 'clap', t: t } : idle) : (t < 1.6 && h % 2 ? { kind: 'head', t: t } : idle);
    if (bad) return mine === 'def' ? (t < 2.2 ? { kind: 'clap', t: t } : idle) : (t < 2 ? { kind: 'head', t: t } : idle);
    return idle;
  }
  const SIDELINE = { N: 0,      /* 1.9 (owner: 'simple motion ... not a distraction or slow anything down'): off; they cost about 14% of the page's script time and 130 draw calls. N: 4 brings them back */ OLD_N: 4, Y: 9.2, POS: ['WR', 'LB', 'DB', 'OL', 'RB', 'DL'] };      /* 1.8 (owner: "coaches react, and sideline players"): a few players in uniform on each team's sideline, behind the coaches */
  function drawSideline(state, dt, seen, opt) {
    if (!SIDELINE.N || !opt || !opt.uniOff || !opt.uniDef) return;
    ['off', 'def'].forEach(function (side) { for (let i = 0; i < SIDELINE.N; i++) {
      const o = { id: 'bench_' + side + i, at: 'C', side: side, dx: (i - (SIDELINE.N - 1) / 2) * 2.6 + (hashOf(side + i) % 7) * 0.15, yy: SIDELINE.Y + (i % 2) * 0.9, pl: true };
      const pl = { id: o.id, nm: '', pos: SIDELINE.POS[(i + (side === 'def' ? 1 : 0)) % SIDELINE.POS.length], side: side, facing: side === 'off' ? Math.PI / 2 : -Math.PI / 2, x: 0, y: 0, vx: 0, vy: 0, size: { h: 1.88, w: 0.5 }, act: 'stand' };
      const b = bodyFor(pl, side === 'off' ? opt.uniOff : opt.uniDef), d = b.userData; seen[o.id] = 1;
      const tg = refSpot(o, state, FW); if (!d.ref || Math.hypot(tg.x - d.ref.x, tg.y - d.ref.y) > 30) d.ref = { x: tg.x, y: tg.y, vx: 0, vy: 0 };
      const dx = tg.x - d.ref.x, dy = tg.y - d.ref.y, dd = Math.hypot(dx, dy), want = dd > 0.4 ? Math.min(2.6, dd * 1.2) : 0, k = Math.min(1, 4 * dt);
      d.ref.vx += ((dd > 1e-3 ? dx / dd * want : 0) - d.ref.vx) * k; d.ref.vy += ((dd > 1e-3 ? dy / dd * want : 0) - d.ref.vy) * k; d.ref.x += d.ref.vx * dt; d.ref.y += d.ref.vy * dt;
      b.position.copy(V(d.ref.x, d.ref.y, 0));
      const sp = Math.hypot(d.ref.vx, d.ref.vy), B = state.ball, face = sp > 0.6 ? Math.atan2(d.ref.vy, d.ref.vx) : Math.atan2(B.y - d.ref.y, B.x - d.ref.x);
      d.yaw = (d.yaw === undefined ? -face : d.yaw + angDiff(-face, d.yaw) * Math.min(1, 5 * dt)); b.rotation.z = d.yaw;
      modelStep(b, sp, dt, false, null, null, { fwd: sp, lat: 0, def: false });
      if (L3D_SIGNALS) gesture(b, d, dbgGest && (!dbgGest.id || dbgGest.id === o.id) ? { kind: dbgGest.kind, t: realNow() / 1000 } : coachSignal(o, d, state), face, dt);
      if (d.pp) { syncPlayer(b); life(b, dt, hashOf(o.id)); groundLock(b, dt); footLock(b, dt); }
    } });
  }
  const COACH_ON = true, COACH_PER_TEAM = 1;
  function coachList(state) {      /* two coaches for each team on its own sideline: the offense on the near side, the defense across the field behind the chains */
    if (!COACH_ON) return []; const tm = teamsNow();
    return [{ id: 'coach_o1', at: 'C', side: 'off', dx: -4, kind: 'man2', look: { } }, { id: 'coach_o2', at: 'C', side: 'off', dx: 3, kind: 'man1', look: { shirt: tm.off.lk.c, pants: '#b9a77c', shoes: '#f2f2f2' } },
      { id: 'coach_d1', at: 'C', side: 'def', dx: 3, kind: 'man2', look: { } }, { id: 'coach_d2', at: 'C', side: 'def', dx: -3.5, kind: 'man1', look: { shirt: tm.def.lk.c, pants: '#2a2a2a', shoes: '#151515' } }].filter(function (c) { return COACH_PER_TEAM > 1 || c.id === 'coach_o2' || c.id === 'coach_d2'; });      /* 1.9: one coach a team (in the team-colour shirt), for frame rate */
  }
  const UMP_SPOT = { GAP: 2.2, NEAR: 1.4, C: [[6, -0.8], [6, 1.6], [6, -3.2], [7.2, 0.4], [5.4, 3.2], [5.4, -4.6], [8.4, 2.2], [8.4, -2.4], [9.5, 0]] };      /* 1.9: the umpire's spots behind the defensive line, yd past the line and across from the ball, in order of preference */
  function refSpot(o, state, FWv) {
    if (o.at === 'C') { const B = state.ball, x0 = state.phase === 'live' ? Math.max(state.los - 6, Math.min(B.x, state.los + 18)) : state.phase === 'dead' ? B.x : state.los; return { x: Math.max(12, Math.min(88, x0 + o.dx)), y: o.yy !== undefined ? (o.side === 'off' ? -o.yy : FWv + o.yy) : o.side === 'off' ? -6.2 : FWv + 6.2 }; }      /* along their sideline with the ball */
    const los = state.los, B = state.ball, bx = B.x, by = Math.max(4, Math.min(FWv - 4, B.y)), live = state.phase === 'live', dead = state.phase === 'dead';
    if (dead) { if (o.at === 'H') return { x: bx, y: -2.4 }; if (o.at === 'L') return { x: bx, y: FWv + 2.4 }; if (o.at === 'R') return { x: bx - 3.5, y: by + 2.5 }; if (o.at === 'U') return { x: bx + 1.3, y: by - 0.9 };      /* 1.8: the umpire goes to the ball to spot it */ return { x: bx + 7, y: by }; }
    if (o.at === 'H') return { x: live ? Math.max(los - 2, Math.min(bx, los + 25)) : los, y: -2.4 };
    if (o.at === 'L') return { x: live ? Math.max(los - 2, Math.min(bx, los + 25)) : los, y: FWv + 2.4 };
    if (o.at === 'R') return { x: los - 11.5, y: (state.phase === 'pre' ? by : by) + 3.2 };
    if (o.at === 'U') { if (live && bx > los + 4) return { x: bx - 4, y: by - 0.8 };
      /* 1.9 (bulletin #285): with the run fronts (a backer 4.5 yd off, a safety down at 7.5) his old spot, 6 yd off the ball, could be a defender's: he takes the
         nearest free spot behind the line (at least UMP_GAP yd from every defender) and keeps it until someone comes within UMP_NEAR yd */
      const dfs = state.players.filter(function (q) { return q.side === 'def'; }), gap = function (c) { let m = 99; dfs.forEach(function (q) { m = Math.min(m, Math.hypot(q.x - (los + c[0]), q.y - (by + c[1]))); }); return m; };
      let c = o.uSpot && o.uLos === los && gap(o.uSpot) >= UMP_SPOT.NEAR ? o.uSpot : null;
      if (!c) { let bst = null, bg = -1; for (const k of UMP_SPOT.C) { const g = gap(k); if (g >= UMP_SPOT.GAP) { bst = k; break; } if (g > bg) { bg = g; bst = k; } } c = bst; o.uSpot = c; o.uLos = los; }
      return { x: los + c[0], y: by + c[1] }; }
    return { x: Math.max(los + 20, live ? bx + 9 : 0), y: FWv / 2 + 3 };
  }
  function drawChains(state, opt) {      /* 1.5: the chain crew's markers on the far sideline: a pole at the line of scrimmage, one at the line to gain, the down box at the ball, chain between */
    if (!M.chains) { const g = new T.Group(), pole = new T.CylinderGeometry(0.035, 0.035, 2.4, 8), top = new T.BoxGeometry(0.06, 0.45, 0.5), om = lam('#ff7a1a'), bm = lam('#111111');
      const mk = function () { const q = new T.Group(); const pp2 = new T.Mesh(pole, bm); pp2.rotation.x = Math.PI / 2; pp2.position.z = 1.2; q.add(pp2); const t2 = new T.Mesh(top, om); t2.position.z = 2.45; q.add(t2); g.add(q); return q; };
      M.chains = { g: g, a: mk(), b: mk(), box: mk(), chain: new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 1, 4), lam('#c9c9c9')) }; g.add(M.chains.chain); scene.add(g); }
    const C3 = M.chains, y = FW + 3.2, los = state.los, fd = opt && opt.fdX ? opt.fdX : los + 10;
    C3.a.position.copy(V(los, y, 0)); C3.b.position.copy(V(fd, y, 0)); C3.box.position.copy(V(state.phase === 'pre' ? los : los, y + 1.2, 0));
    C3.chain.position.copy(V((los + fd) / 2, y, 0.25)); C3.chain.rotation.set(0, 0, Math.PI / 2); C3.chain.scale.set(1, Math.max(0.1, fd - los), 1);
    C3.g.visible = set.quality === 'HIGH';
  }
  function drawOfficials(state, dt, seen) {
    if (!MOD.ready || !MOD.pp[set.bodies]) return;
    const B = state.ball;
    OFFICIALS.concat(coachList(state)).forEach(function (o) {
      const pl = { id: o.id, nm: '', pos: o.at === 'C' ? 'COACH' : 'REF', side: 'ref', facing: o.at === 'H' ? -Math.PI / 2 : o.at === 'L' ? Math.PI / 2 : o.at === 'B' || o.at === 'U' ? Math.PI : 0, x: 0, y: 0, vx: 0, vy: 0, size: { h: 1.97, w: 0.38 }, act: 'stand' };      /* 1.7: a slim build (no shoulder pads under the shirt) */
      const b = bodyFor(pl, REF_UNI), d = b.userData; seen[o.id] = 1;
      if (!d.mixDone && d.pp && MOD.mix && MOD.mix[o.kind || 'man1']) { d.mixDone = true;      /* 1.7: an ordinary man, not the football player */
        d.mix = mixAttach(b, o.kind || 'man1', o.at === 'C' ? o.look : { shirt: 'stripes', pants: '#121212', shoes: '#0c0c0c', cap: o.at === 'R' ? '#f4f4f4' : '#141414' });
        if (d.mix) { d.pp.obj.visible = false; if (d.refFlag) d.refFlag.visible = true; } }
      if (o.at === 'C') { /* coaches: no ref styling */ }
      else if (!d.refDone && d.pp) { d.refDone = true;
        /* 1.7 (owner: "the refs on the defensive side dont' look like refs"): every official's material set (one per skin tone) gets the ref look; it was only the first set found, so only one official had stripes */
        Object.keys(ppMatCache).filter(function (k) { return k.indexOf(REF_UNI.jersey + REF_UNI.trim + REF_UNI.pants + REF_UNI.helmet) >= 0; }).forEach(function (key) { const mats = ppMatCache[key];
        if (mats) { mats.JERSEY.map = refStripes(); mats.JERSEY.needsUpdate = true; mats.SOCK.color.set('#111111'); mats.CLEAT.color.set('#0c0c0c'); mats.GLOVE.color.copy(mats.SKIN.color);      /* 1.7 (owner: "make the referees look like refs instead of football players"): black socks and shoes, bare hands */ d.pp.obj.traverse(function (m) { if (m.isMesh && (m.material === mats.HELMET || m.material === mats.MASK || m.material === mats.HPAD)) m.visible = false; }); } });
        const hd = d.pp.bones && d.pp.bones.Head; if (hd) { const capC = o.at === 'R' ? '#f4f4f4' : '#141414';      /* the referee (R) wears a white cap, the other officials black (owner) */
          const cap = new T.Mesh(new T.SphereGeometry(0.128, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(capC)); cap.scale.set(1.0, 0.85, 1.08);      /* 1.7 (owner's picture: the cap sat on top and didn't cover the head): the size of his head, pulled down to the ears */ d.refCap = cap; b.add(cap);
          const brim = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), lam(capC)); brim.position.set(0, 0.004, 0.085); brim.scale.set(0.85, 1, 0.75); cap.add(brim); }      /* a white cap with a short brim, where the helmet was */
        { const P2 = d.pp.obj; P2.scale.x *= 0.92; P2.scale.z *= 0.94;      /* narrower and flatter */
          /* 1.7 (owner: "the refs look like they are wearing shoulder pads. they need to look like normal people"): the model's shirt is built over pads, so the chest and
             shoulder bones are shrunk (uniformly, so nothing skews) and the neck and arms scaled back up by the same amount: a man's shoulders and chest, his own arms and head */
          const g = function (n) { return P2.getObjectByName('pp_' + n); }, S2 = REF_BODY.CHEST, SH = REF_BODY.SHOULDER;
          const sp2 = g('Spine2'); if (sp2) { sp2.scale.setScalar(S2); ['Neck', 'LeftShoulder', 'RightShoulder'].forEach(function (n) { const c = g(n); if (c) c.scale.setScalar(1 / S2); }); }
          ['LeftShoulder', 'RightShoulder'].forEach(function (n) { const c = g(n); if (!c) return; c.scale.multiplyScalar(SH); const a = g(n.replace('Shoulder', 'Arm')); if (a) a.scale.setScalar(1 / SH); }); }
        { const fl = new T.Mesh(new T.BoxGeometry(0.02, 0.07, 0.11), lam('#ffd000')); d.refFlag = fl; b.add(fl); }      /* the yellow flag tucked in his belt */
      }
      if (!d.ref) { const sp0 = refSpot(o, state, FW); d.ref = { x: sp0.x, y: sp0.y, vx: 0, vy: 0 }; }
      if (d.refState !== state) { d.refState = state; if (state.phase === 'pre') { const sp0 = refSpot(o, state, FW); if (!d.ref || Math.hypot(sp0.x - d.ref.x, sp0.y - d.ref.y) > 30) { d.ref = { x: sp0.x, y: sp0.y, vx: 0, vy: 0 }; } } }
      const tg = refSpot(o, state, FW), dx = tg.x - d.ref.x, dy = tg.y - d.ref.y, dd = Math.hypot(dx, dy), vmax = state.phase === 'live' ? 6.5 : 3.2;
      const want = dd > 0.25 ? Math.min(vmax, dd * 1.6) : 0, vx = dd > 1e-3 ? dx / dd * want : 0, vy = dd > 1e-3 ? dy / dd * want : 0, k = Math.min(1, 4 * dt);
      d.ref.vx += (vx - d.ref.vx) * k; d.ref.vy += (vy - d.ref.vy) * k; d.ref.x += d.ref.vx * dt; d.ref.y += d.ref.vy * dt;
      b.position.copy(V(d.ref.x, d.ref.y, 0));
      const sp = Math.hypot(d.ref.vx, d.ref.vy), face = sp > 0.6 ? Math.atan2(d.ref.vy, d.ref.vx) : Math.atan2(B.y - d.ref.y, B.x - d.ref.x);
      d.yaw = (d.yaw === undefined ? -face : d.yaw + angDiff(-face, d.yaw) * Math.min(1, 6 * dt)); b.rotation.z = d.yaw;
      modelStep(b, sp, dt, false, null, null, { fwd: sp, lat: 0, def: false });
      if (d.pp) { syncPlayer(b); life(b, dt, hashOf(String(o.id))); groundLock(b, dt); footLock(b, dt); }
      if (d.mix && L3D_SIGNALS) gesture(b, d, dbgGest && (!dbgGest.id || dbgGest.id === o.id) ? { kind: dbgGest.kind, t: realNow() / 1000 } : o.at === 'C' ? coachSignal(o, d, state) : refSignal(o, d, state, Math.hypot(B.x - d.ref.x, B.y - d.ref.y) < 25), face, dt);      /* 1.8: signals and reactions */
      if (d.mix) mixSync(d);
      if (d.refFlag && (d.mix ? d.mix.bones.Hips : d.pp.bones.Hips)) { (d.mix ? d.mix.bones.Hips : d.pp.bones.Hips).getWorldPosition(tv2); b.updateMatrixWorld(true); const lp = b.worldToLocal(tv2.clone()); d.refFlag.position.set(lp.x - 0.13, lp.y - 0.1, lp.z - 0.06); }      /* at the back of his belt, right side */
    if (d.refCap) d.refCap.visible = !d.mix;      /* the man wears his own fitted cap */
    if (d.refCap && !d.mix && d.pp.bones.Head) { const hb = d.mix ? d.mix.bones.Head : d.pp.bones.Head; hb.getWorldPosition(tv2); hb.getWorldQuaternion(tq); b.updateMatrixWorld(true); const wp = tv2.clone().add(new T.Vector3(0, L3D_CAP.UP, 0.012).applyQuaternion(tq)); d.refCap.position.copy(b.worldToLocal(wp)); d.refCap.quaternion.copy(b.getWorldQuaternion(new T.Quaternion()).invert().multiply(tq)); const ck = L3D_CAP.R / 0.128; d.refCap.scale.set(ck, 0.85 * ck, 1.08 * ck); }      /* the cap rides on his head */
    });
  }
  function bodyFor(pl, uni) {
    let b = bodies[pl.id];
    const useM = set.bodies !== 'SHAPES' && MOD.ready, useP = useM && !!MOD.pp[set.bodies], key = pl.pos + uni.jersey + uni.trim + uni.pants + uni.helmet + (useP ? set.bodies : useM ? 'M' : 'S');
    if (b && b.userData.key !== key) { scene.remove(b); if (b.userData.dispose) b.userData.dispose(); b = null; }
    if (!b) { b = useM ? buildModel(pl, uni) : buildBody(pl, uni); b.userData.key = key; bodies[pl.id] = b; scene.add(b); b.userData.yaw = -pl.facing; }
    return b;
  }

  /* ---------------- poses ---------------- */
  function crouchLegs(J, c, stagger) { const t = Math.acos(Math.max(0.3, Math.min(1, c))); J.thL = -t - stagger; J.knL = 2 * t + stagger * 0.6; J.thR = -t + stagger; J.knR = 2 * t - stagger * 0.6; }
  function poseOf(kind, sp, ph) {
    const J = { c: 1, lean: 0, thL: 0, knL: 0, thR: 0, knR: 0, shL: 0.1, elL: -0.25, shR: 0.1, elR: -0.25, rlL: 0.14, rlR: -0.14, hp: 0, tw: 0 };
    if (kind === 'three') { J.c = 0.56; crouchLegs(J, 0.56, 0.22); J.lean = 1.15; J.shR = -1.15; J.elR = 0; J.shL = -0.75; J.elL = -0.9; J.hp = -0.9; }
    else if (kind === 'ready') { J.c = 0.84; crouchLegs(J, 0.84, 0.08); J.lean = 0.42; J.shL = J.shR = -0.75; J.elL = J.elR = -0.35; J.hp = -0.3; }
    else if (kind === 'qb') { J.c = 0.93; crouchLegs(J, 0.93, 0.05); J.lean = 0.12; J.shR = -0.35; J.elR = -1.75; J.shL = -0.45; J.elL = -1.65; J.rlL = 0.05; J.rlR = -0.05; }
    else if (kind === 'stand') { J.c = 0.98; crouchLegs(J, 0.98, 0); J.lean = 0.04; }
    else if (kind === 'block') { J.c = 0.78; crouchLegs(J, 0.78, 0.18); J.lean = 0.55; J.shL = J.shR = -1.95; J.elL = J.elR = -0.35; J.rlL = 0.02; J.rlR = -0.02; J.hp = -0.4; }
    else if (kind === 'catch') { J.c = 0.94; crouchLegs(J, 0.94, 0.1); J.lean = 0.05; J.shL = J.shR = -2.75; J.elL = J.elR = -0.25; J.rlL = 0.22; J.rlR = -0.22; J.hp = -0.35; }
    else if (kind === 'run') {
      const k = Math.min(1, sp / 8.5), A = 0.25 + 0.75 * k, s = Math.sin(ph), cph = Math.cos(ph);
      J.c = 0.96 - 0.05 * k - 0.03 * Math.abs(Math.cos(ph));
      J.thL = -A * s; J.thR = A * s; J.knL = 0.25 + (0.6 + 0.9 * k) * Math.max(0, cph); J.knR = 0.25 + (0.6 + 0.9 * k) * Math.max(0, -cph);
      J.lean = 0.08 + 0.22 * k; J.shL = 0.8 * A * s; J.shR = -0.8 * A * s; J.elL = -1.35 - 0.25 * Math.max(0, s); J.elR = -1.35 - 0.25 * Math.max(0, -s); J.rlL = 0.12; J.rlR = -0.12; J.tw = 0.14 * k * s;      /* L3D 0.2: shoulders turn against the hips with each stride */
    }
    return J;
  }
  function setJoints(b, J, dt, rate) {
    const d = b.userData, j = d.j, k = Math.min(1, (rate || L3D_LOOK.POSE_RATE) * dt);
    for (const n in J) j[n] += (J[n] - j[n]) * k;
    d.hips.position.z = d.H * 0.5 * j.c;
    d.legs[0].hip.rotation.y = j.thL; d.legs[0].knee.rotation.y = j.knL; d.legs[1].hip.rotation.y = j.thR; d.legs[1].knee.rotation.y = j.knR;
    d.torso.rotation.y = j.lean; d.torso.rotation.z = j.tw;
    d.arms[0].sh.rotation.y = j.shL; d.arms[0].sh.rotation.x = j.rlL; d.arms[0].el.rotation.y = j.elL;
    d.arms[1].sh.rotation.y = j.shR; d.arms[1].sh.rotation.x = j.rlR; d.arms[1].el.rotation.y = j.elR;
    d.neck.rotation.y = -j.lean * 0.85 + j.hp;
  }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

  /* ---------------- per frame ---------------- */
  let evSrc = null; const evLab = function () { return evSrc || LAB(); };      /* 0.98: the replay viewer hands in its own events and throw spot */
  const ev = { snapState: null, throwT: null, throwTo: null, catchT: null, whistle: null, oob: false, seen: 0 };
  function setDive(id, at, stay, kind) { if (id === null || id === undefined) return; ev.dives[id] = { t: realNow() / 1000, at: at, stay: !!stay, kind: kind || (L3D_DIVE_LUNGE ? 'lunge' : 'ball') }; }      /* 1.3: one dive per man (it was one slot for the play, so a later dive wiped an earlier one) */
  function readEvents(state) {
    const lab = evLab(); if (!lab) return;
    if (state.phase === 'dead' && !ev.deadAt) ev.deadAt = performance.now();
    if (ev.snapState !== state) { ev.snapState = state; ev.catchZ = undefined; ev.pop = null; ev.deadAt = 0; ev.ctr = null; ev.lastCarrier = null; ev.pile = undefined; ev.seed = Math.random(); ev.beaten = null; ev.catchAt = null; ev.throwT = null; ev.throwTo = null; ev.throwD = undefined; ev.thrRole = null; ev.tipBy = null; ev.diveId = null; ev.dives = {}; ev.cheer = null; ev.cheerSide = null; ev.pointer = null; ev.endDone = false; ev.catchT = null; ev.whistle = null; ev.oob = false; ev.cont = {}; ev.mt = {}; ev.jk = {}; ev.fum = null; ev.batT = null; ev.wob = 0; ev.pressT = -9; ev.seen = lab.events.length; ev.base = evSrc ? null : lab.events.length ? lab.events[lab.events.length - 1] : null;      /* 1.2: in a replay every event of the play counts, even ones stepped past before the first frame was drawn */ }
    const E = lab.events; let i = E.length - 1;
    /* new events since the last frame (the list is capped at 60, so walk back to the last one we saw) */
    const fresh = []; while (i >= 0 && E[i] !== ev.last && E[i] !== ev.base) { fresh.unshift(E[i]); i--; }
    if (E.length) ev.last = E[E.length - 1];
    fresh.forEach(function (e) {
      if (e.type === 'THROW') { ev.throwT = e.t; ev.throwTo = e.target; ev.throwFl = e.flight || null; }
      if (L3D_POP.ON && (e.type === 'INCOMPLETE' || e.type === 'INTERCEPTION' || (e.type === 'FUMBLE' && !e.kept))) ev.pop = { txt: e.type === 'INCOMPLETE' ? 'INCOMPLETE' : e.type === 'INTERCEPTION' ? 'INTERCEPTED' : 'FUMBLE', col: e.type === 'INCOMPLETE' ? '#ffffff' : '#ff8a6a', t0: realNow() };      /* 1.9 (owner's film 13:33, "if incomplete, show that ... somekind of immediate popup"): a big word in the middle of the screen for 1.6 s */
      if (e.type === 'INCOMPLETE' && e.by && (e.why === 'TIPPED' || e.why === 'BATTED')) { ev.tipBy = e.by; ev.tipT = realNow(); }      /* 0.97: who got a hand on it */
      if (e.type === 'INCOMPLETE' && (((e.why === 'OVERTHROWN' || e.why === 'LOW') && e.target) || (e.by && e.why !== 'TIPPED' && e.why !== 'BATTED'))) { const L = lab.lastThrow; setDive((e.why === 'OVERTHROWN' || e.why === 'LOW') ? e.target : e.by, L ? { x: L.x, y: L.y } : null); }      /* 1.0: who dives */
      else if (e.type === 'CATCH' || e.type === 'INTERCEPTION') { ev.catchT = e.t; if (e.type === 'CATCH') ev.catchAt = { x: e.x, y: e.y }; }
      else if (e.type === 'WHISTLE') ev.whistle = e;
      else if (e.type === 'OUT_OF_BOUNDS') ev.oob = true;
      if (e.type === 'BATTED') ev.batT = e.t;
      if (e.type === 'COUNTER' && e.rusher !== undefined) { ev.ctr = ev.ctr || {}; ev.ctr[e.rusher] = { t: e.t !== undefined ? e.t : state.t, move: e.move || 'speed' }; }      /* lab v0.66 (#248): a rusher switches moves */
      if (e.type === 'PRESSURE' || e.type === 'QB_HIT') ev.pressT = e.t;
      if (e.type === 'THROW') { const qq = state.players.find(function (o) { return o.side === 'off' && o.pos === 'QB'; }); ev.wob = (qq && qq.act === 'hit') || e.t - ev.pressT < 0.45 ? 0.38 : (qq && Math.hypot(qq.vx || 0, qq.vy || 0) > 4 ? 0.12 : 0); }      /* hit or under pressure as he lets it go: a duck; on the run: a little wobble */
      if (e.type === 'TRIPPED' && e.runner !== undefined) { const rr = state.players.find(function (o) { return o.id === e.runner; }), dd = state.players.find(function (o) { return o.id === e.defender; }); if (rr) { const hd = Math.hypot(rr.vx || 0, rr.vy || 0) > 0.3 ? Math.atan2(rr.vy, rr.vx) : 0; setDive(e.runner, { x: rr.x + Math.cos(hd) * 2, y: rr.y + Math.sin(hd) * 2 }, true, 'lunge'); if (dd) setDive(e.defender, { x: rr.x, y: rr.y }, true, 'lunge'); } }      /* 1.3: tripped up at speed (lab v0.69): he sprawls forward and the man who caught his legs goes down with him */
      if (e.type === 'JUKE' && state.ball.carrier !== null && state.ball.carrier !== undefined) { ev.jk = ev.jk || {}; ev.jk[state.ball.carrier] = { t: e.t !== undefined ? e.t : state.t, dir: e.dir || 1, move: e.move || 'juke', at: e.at !== undefined ? e.at : null, plantT: e.plantT || 0 }; }      /* lab v0.88: juke | spin | stiff, and the man it's aimed at */
      if (e.type === 'MISSED_TACKLE' && e.defender !== undefined) { if (state.ball.carrier !== null && state.ball.carrier !== undefined) { ev.mt = ev.mt || {}; ev.mt[state.ball.carrier] = e.t !== undefined ? e.t : state.t; } const rr = state.ball.carrier !== null && state.ball.carrier !== undefined ? state.players.find(function (o) { return o.id === state.ball.carrier; }) : null; if (rr) { setDive(e.defender, { x: rr.x + (rr.vx || 0) * 0.25, y: rr.y + (rr.vy || 0) * 0.25 }, false, 'lunge'); } }      /* 1.3: the man who missed lunges at the runner and ends up on the grass */
      if (e.type === 'CONTACT' && e.runner !== undefined) ev.cont[e.runner] = { by: e.defender, ang: e.angle, t: e.t };      /* 1.3: how the hit landed: head-on rocks him back, from the side knocks him off line, from behind pitches him forward */
      if ((e.type === 'FUMBLE' || e.type === 'FUMBLE_KEPT') && !ev.fum) ev.fum = { runner: e.runner, by: e.defender, lost: e.type === 'FUMBLE', t0: realNow() / 1000 };      /* 1.3: the ball pops out, bounces, and someone falls on it */
    });
  }
  function smoothDamp(cur, tgt, vel, st, dt) {      /* 1.4: critically damped spring (no overshoot): st = about how long it takes to arrive */
    st = Math.max(0.05, st); const w = 2 / st, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = cur - tgt, tmp = (vel + w * ch) * dt;
    return [tgt + (ch + tmp) * e, (vel - w * tmp) * e];
  }
  function lookAhead() { return (PHONE ? CAM3D.LOOK_AHEAD_PHONE : CAM3D.LOOK_AHEAD) / Math.max(1, L3D_QBFRAME.ON ? UZOOM.k : 1); }      /* 1.36: zoomed in, BEHIND looks nearer the QB (at 3x it looked 12 yd past him and he sat below the picture) */
  function camUpdate(state, dt) {
    const qb = state.players.find(function (p) { return p.side === 'off' && p.pos === 'QB'; }); if (!qb) return;
    let tx = qb.x, ty = qb.y;
    /* 1.37: WHAT to follow comes from the one camera director (director.js), shared with the 2D cameras; HOW (this lens: back, height, look-ahead, the springs) stays here */
    const wound = ev.throwT === null || ev.throwT === undefined || state.t - ev.throwT >= (ev.throwD || 0) * 0.6;      /* 1.3: start the lead as the ball leaves his hand on screen (it left the QB mid-windup, with the ball still in his hand off the edge) */
    const batted = ev.batT !== null && ev.batT !== undefined && ev.throwT !== null && Math.abs(ev.batT - ev.throwT) < 0.1;      /* 1.3: a ball batted at the line goes nowhere: no lead downfield */
    if (!camS) camS = { px: qb.x - CAM3D.BACK, py: qb.y };
    camS.dm = camS.dm || {}; const F = playDirector(state, camS.dm, { lastThrow: evLab() && evLab().lastThrow, thrown: wound, batted: batted }); camS.dir = F;
    const retOn = L3D_RET.ON && F.mode === 'ret';      /* 1.33: a pick being run back (the carrier is a defender, heading for x = 10) */
    if (retOn) { tx = F.focus.x - L3D_RET.AHEAD - lookAhead(); ty = F.focus.y; }
    else if (F.mode === 'run' || F.mode === 'yac') { tx = F.focus.x - (F.mode === 'run' ? CAM3D.RUN_BACK : CAM3D.YAC_BACK); ty = F.focus.y; }      /* 1.0: a little further back after the catch, so the tacklers coming in are in the picture */
    else if (F.mode === 'drop') { if (CAM3D.HOLD && F.q0 !== undefined) tx = Math.min(F.q0, qb.x + CAM3D.HOLD_QB); else tx -= CAM3D.DROP_BACK; if (L3D_QBFRAME.ON) tx = Math.max(tx, qb.x - lookAhead()); }      /* 1.14: holds at his snap spot through the drop; 1.36: never looks short of a QB running up the field */
    else if (F.mode === 'pull') { tx += (F.ball.x - qb.x) * CAM3D.BALL_PULL; ty += (F.ball.y - qb.y) * CAM3D.BALL_PULL; }
    else if (F.mode === 'ball') { tx = F.focus.x - CAM3D.YAC_BACK; ty = F.focus.y; }      /* 1.3: an interception or incompletion: stay on the ball (it swung back to the QB) */
    let lead = false;
    if (F.mode === 'air' && F.lead) { tx = Math.max(qb.x, F.lead.x - CAM3D.LOOK_AHEAD * 0.55); ty = F.lead.y; lead = true; }      /* 0.95 (owner: 'the camera needs to lead the way'): it heads for where the ball will come down, ahead of the ball */
    const lm = lead || (state.phase !== 'pre' && (state.ball.state === 'carried' || state.ball.state === 'picked')) ? CAM3D.LAT_LEAD : CAM3D.LAT_MIN;      /* 1.3: a runner down the sideline gets the same room */ tx -= CAM3D.BACK; ty = Math.max(lm, Math.min(FW - lm, ty));      /* 1.2: a throw to the sideline may pull it closer to the edge */
    if (state !== lastState) { camS.px = tx; camS.py = ty; camS.vx = 0; camS.vy = 0; camS.ftx = tx; camS.fty = ty; snapZoomSet(camS, state); camS.zo = undefined; }
    if (camS.ftx === undefined) { camS.ftx = tx; camS.fty = ty; } { const kf = Math.min(1, CAM3D.TGT_EASE * dt); camS.ftx += (tx - camS.ftx) * kf; camS.fty += (ty - camS.fty) * kf; tx = camS.ftx; ty = camS.fty; }      /* 1.4: the aim point itself glides, so a new target (the throw, the handoff, the catch) never kicks the camera */
    const fk = lead ? CAM3D.LEAD_FOLLOW : 1;      /* 1.4: a spring, not a straight ease: the camera's speed changes smoothly too (an ease jumps to full speed the instant its target moves: the throw, the catch, the lead starting were jolts) */
    let r = smoothDamp(camS.px, tx, camS.vx || 0, CAM3D.SPRING / (CAM3D.FOLLOW_X * fk), dt); camS.px = r[0]; camS.vx = r[1];
    r = smoothDamp(camS.py, ty, camS.vy || 0, CAM3D.SPRING / (CAM3D.FOLLOW_Y * fk), dt); camS.py = r[0]; camS.vy = r[1];
    snapZoomStep(camS, state, dt);
    const qbHold = L3D_QBFRAME.ON && state.phase === 'live' && state.ball.state === 'held' && !state.run && !retOn;      /* 1.36 (owner, Dec 24: "camera doesn't follow if qb goes off screen") */
    if (qbHold && view === 'behind') {      /* the QB stays inside the middle of the picture across the field, zoomed in or not */
      const d = Math.hypot(qb.x - camS.px, camS.h || CAM3D.HEIGHT), hw = d * Math.tan(camera.fov * Math.PI / 360) * (camera.aspect || 1.78) / Math.max(0.3, camera.zoom || 1), lim = hw * L3D_QBFRAME.KEEP, off = qb.y - camS.py;
      if (Math.abs(off) > lim) { camS.py += off - Math.sign(off) * lim; camS.vy = qb.vy || 0; }
      const h = camS.h || CAM3D.HEIGHT, la = CAM3D.BACK + lookAhead(), halfV = Math.atan(Math.tan(camera.fov * Math.PI / 360) / Math.max(0.3, camera.zoom || 1)),
        dmin = h / Math.tan(Math.min(1.45, Math.atan2(h, la) + halfV * L3D_QBFRAME.KEEP_V));      /* and not too near the bottom edge: the camera backs up with a QB who drops deep or retreats */
      if (qb.x - camS.px < dmin) { camS.px = qb.x - dmin; camS.vx = Math.min(camS.vx || 0, qb.vx || 0); } }
    if (lead) { if (F.deep) camS.zm += (Math.min(camS.zm, CAM3D.DEEP_ZOOM) - camS.zm) * Math.min(1, 3 * dt); }
    if ((state.yac || retOn) && state.ball.state === 'carried') camS.zm = Math.min(camS.zm, CAM3D.YAC_ZOOM);
    if (state.run && state.phase !== 'pre' && (state.ball.state === 'carried' || state.phase === 'dead')) camS.zm += (CAM3D.RUN_ZOOM - camS.zm) * Math.min(1, 2 * dt);      /* 1.3: closer on a run, so the runner and the hole read */      /* 1.0: the lab's catch zoom (1.55) was too tight in 3D */
    /* L3D 0.2: the TV camera follows the ball along the field from high on the far sideline */
    let tvx = state.los + CAM_TV.AHEAD + 2;
    if (state.phase !== 'pre') { const b = state.ball; const L = evLab() && evLab().lastThrow; tvx = b.state === 'air' && L ? b.x + (L.x - b.x) * 0.6 + CAM_TV.AHEAD * 0.6 : (b.state === 'air' || b.state === 'carried') ? b.x + CAM_TV.AHEAD * (retOn ? -L3D_RET.TV_AHEAD : 0.6) : state.los + CAM_TV.AHEAD; }      /* 0.95: leads to the landing spot */
    if (qbHold) { const d = Math.hypot(CAM_TV.SIDE + FW / 2, CAM_TV.HEIGHT), hw = d * Math.tan(camera.fov * Math.PI / 360) * (camera.aspect || 1.78) / Math.max(0.3, camera.zoom || 1), lim = hw * L3D_QBFRAME.KEEP;
      tvx = Math.max(qb.x - lim, Math.min(qb.x + lim, tvx)); }      /* 1.36: the side camera moves along the field with a QB who drops deep or scrambles, instead of staying parked by the line */
    tvx = Math.max(qbHold ? Math.min(18, qb.x) : 18, Math.min(FL - 18, tvx));      /* 1.36: a QB dropping into his own end zone is followed there */
    if (camS.tx === undefined || state !== lastState) { camS.tx = tvx; camS.tvv = 0; } { const rt = smoothDamp(camS.tx, tvx, camS.tvv || 0, CAM3D.SPRING / CAM_TV.FOLLOW, dt); camS.tx = rt[0]; camS.tvv = rt[1]; }
    if (qbHold) { const d = Math.hypot(CAM_TV.SIDE + FW / 2, CAM_TV.HEIGHT), hw = d * Math.tan(camera.fov * Math.PI / 360) * (camera.aspect || 1.78) / Math.max(0.3, camera.zoom || 1), lim = hw * L3D_QBFRAME.EDGE, off = qb.x - camS.tx;
      if (Math.abs(off) > lim) { camS.tx += off - Math.sign(off) * lim; camS.tvv = qb.vx || 0; } }      /* 1.36: and the spring can't fall so far behind that he leaves the picture */
    if (camS.zo === undefined) { camS.zo = camS.zm || 1; camS.zv = 0; } { const rz = smoothDamp(camS.zo, camS.zm || 1, camS.zv || 0, 0.45, dt); camS.zo = rz[0]; camS.zv = rz[1]; }      /* 1.4: zoom changes ease in and out too (the catch's zoom was a snap) */
    const aspect = PHONE && glCanvas.clientHeight > 0 ? glCanvas.clientWidth / glCanvas.clientHeight : 16 / 9; camera.aspect = aspect;      /* 1.16: the phone page's own shape */ camera.zoom = camS.zo * UZOOM.k;      /* 1.9: times the owner's own zoom (wheel, + / -) */
    let aim;
    if (view === 'tv') {
      const by2 = state.phase === 'pre' ? FW * CAM_TV.AIM_Y : Math.max(6, Math.min(FW - 6, state.ball.y)), ayT = FW * CAM_TV.AIM_Y + (by2 - FW * CAM_TV.AIM_Y) * (L3D_QBFRAME.ON ? Math.min(1, 0.6 + 0.4 * (UZOOM.k - 1)) : 0.6);      /* 1.36: zoomed in, it turns all the way to the ball across the field */      /* 1.5: it turns toward the ball across the field (plays on the far sideline sat at the top, under the text) */
      if (camS.tay === undefined || state !== lastState) { camS.tay = ayT; camS.tayv = 0; } { const ra = smoothDamp(camS.tay, ayT, camS.tayv || 0, 0.7, dt); camS.tay = ra[0]; camS.tayv = ra[1]; }
      const flp = !!set.flip; camera.position.copy(V(camS.tx, flp ? -CAM_TV.SIDE : FW + CAM_TV.SIDE, CAM_TV.HEIGHT)); camera.lookAt(V(camS.tx, flp ? FW - camS.tay : camS.tay, 0));      /* 1.20 (owner: "for side view, give option to flip the field"): FLIP puts the camera on the other sideline, so the offense goes right to left */ { const fT = state.phase === 'live' ? CAM_TV.VFOV_LIVE : state.phase === 'dead' ? (CAM_TV.VFOV_LIVE + CAM_TV.VFOV_PRE) / 2 : CAM_TV.VFOV_PRE; if (camS.tvF === undefined) { camS.tvF = fT; camS.tvFv = 0; } const rf = smoothDamp(camS.tvF, fT, camS.tvFv, 0.9, dt); camS.tvF = rf[0]; camS.tvFv = rf[1]; camera.fov = camS.tvF; }
      aim = V(camS.tx, FW / 2, 0);
    } else {
      const hT = CAM3D.HEIGHT + (state.run && state.phase !== 'pre' && state.ball.state !== 'held' ? CAM3D.RUN_UP : 0); if (camS.h === undefined || state !== lastState) { camS.h = CAM3D.HEIGHT; camS.hv = 0; } { const rh = smoothDamp(camS.h, hT, camS.hv || 0, 1.0, dt); camS.h = rh[0]; camS.hv = rh[1]; }      /* 1.4: a spring here too (the rise at the handoff was a jolt) */      /* 1.3: rises on a run, to see the runner over his own line */
      const B3 = state.ball, lzT = state.phase === 'live' && B3.state === 'air' ? Math.min(CAM3D.LOOK_UP_MAX, Math.max(0, (B3.height - 3) * 0.45)) : 0;      /* 1.5: tilts up with a high lob (it sat at the top edge) */
      if (camS.lz === undefined || state !== lastState) { camS.lz = 0; camS.lzv = 0; } { const rl = smoothDamp(camS.lz, lzT, camS.lzv || 0, 0.45, dt); camS.lz = rl[0]; camS.lzv = rl[1]; }
      let sdT = 0; if (state.run && state.phase !== 'pre' && state.ball.state === 'carried') { const c3 = state.players.find(function (q) { return q.id === state.ball.carrier; }); if (c3) sdT = (c3.y < FW / 2 ? 1 : -1) * CAM3D.RUN_SIDE; }      /* 1.5: on a run the camera steps a few yards to the open side, so the runner isn't hidden behind his own line at contact */
      if (camS.sd === undefined || state !== lastState) { camS.sd = 0; camS.sdv = 0; } { const rs2 = smoothDamp(camS.sd, sdT, camS.sdv || 0, 0.8, dt); camS.sd = rs2[0]; camS.sdv = rs2[1]; }
      if (camS.rk === undefined || state !== lastState) { camS.rk = 0; camS.rkv = 0; camS.r0 = null; }
      { if (retOn && camS.r0 === null) camS.r0 = state.t; const rkT = camS.r0 !== null && state.t - camS.r0 >= L3D_RET.TURN_DELAY ? 1 : 0; const rr = smoothDamp(camS.rk, rkT, camS.rkv || 0, L3D_RET.TURN_T * 0.5, dt); camS.rk = Math.max(0, Math.min(1, rr[0])); camS.rkv = rr[1]; }      /* 1.33: 0 = behind the offense, 1 = behind the returner; it stays round until the next play */
      { const lkx = camS.px + CAM3D.BACK + lookAhead(), ph = camS.rk * Math.PI, cs = Math.cos(ph), sn = Math.sin(ph), ox = camS.px - lkx, oy = camS.sd;
        camera.position.copy(V(lkx + ox * cs - oy * sn, camS.py + ox * sn + oy * cs, camS.h));      /* swings round the point it looks at (through the open side), so the field stays in the picture all the way */
        camera.lookAt(V(lkx, camS.py, camS.lz)); }      /* 1.19: on the phone it looks closer, so the QB sits higher, with room under him to pull back for a PULL pass */
      camera.fov = 2 * Math.atan(Math.tan(CAM3D.HFOV * Math.PI / 360) / aspect) * 180 / Math.PI;
      if (PHONE) camera.fov = Math.max(camera.fov, 0.9 * 2 * Math.atan(Math.tan(CAM3D.HFOV * Math.PI / 360) / (16 / 9)) * 180 / Math.PI);      /* 1.16: a wide phone keeps most of the 16:9 view's height (else the field beyond is cut off) */
      aim = V(camS.px + CAM3D.BACK + 12, camS.py, 0);
    }
    if (view === 'free' && labCam && labCam.gen && !labCam.ortho && !(typeof RP3D !== 'undefined' && RP3D.state && RP3D.state.on)) {      /* 1.7 (owner: "can you give a free camera view option"): the lab's FREE camera, as the lab already moves it, so steering follows it too */
      camera.position.copy(V(labCam.ex, labCam.ey, Math.max(0.6, labCam.ez))); camera.lookAt(V(labCam.lx, labCam.ly, labCam.lz + 0.8)); camera.zoom = 1; camera.fov = 2 * Math.atan(Math.tan((labCam.fov || 60) * Math.PI / 360) / Math.max(0.5, camera.aspect)) * 180 / Math.PI; }
    { const co = camTest || camOverride; if (co) { camera.position.copy(V(co.x, co.y, co.z)); camera.lookAt(V(co.lx, co.ly, co.lz)); camera.zoom = 1; camera.fov = 40; } }      /* camTest: the motion report's pictures (a replay can't clear it) */      /* test hook (V3D.camAt) */
    camera.updateProjectionMatrix();
    sun.target.position.copy(aim); sun.position.copy(aim).add(new T.Vector3(-30, 38, 70)); sun.target.updateMatrixWorld();
  }
  function lookPoint(state, opt, byId, qb) {
    let i = null;
    if (opt.holding && opt.holding.target !== undefined && opt.holding.target !== null) i = opt.holding.target;
    else if (opt.eyes !== null && opt.eyes !== undefined) i = opt.eyes;
    if (i !== null && state.targets[i] && byId[state.targets[i]]) { const r = byId[state.targets[i]]; return { x: r.x, y: r.y, who: r }; }
    if (opt.aim && opt.aim.to && state.phase === 'live') return { x: opt.aim.to.x, y: opt.aim.to.y };
    return { x: qb.x + 20, y: qb.y };
  }
  /* L3D 0.5: bodies that would sink into each other are nudged apart, on screen only. Blockers and their man meet chest to chest;
     the runner and his tackler at the whistle are left alone (they are meant to touch). */
  const SEP = { SAME: 1.2, OPP: 1.12, ENGAGED: 1.0, WRAP: 0.85, HEAD: 0.42, CHEST: 0.5, CHEST_K: 0.6, MAX: 1.0, IT: 5 };      /* 1.9 (owner's film 12:18:03, 'oline dline overlapping into each other'): engaged linemen 1.0 (was 0.88) of their width apart, and their chests (CHEST_K of the way from hips to helmet) at least CHEST yd apart, since two men leaning into each other met chest-deep with their hips still apart */      /* 1.4 (owner: 'two bodies shouldn't be able to go through each other'): times the pair's average width */
  const sepMem = {};
  function fallOf(pl) { const b = bodies[pl.id]; return b && b.userData && b.userData.fall || 0; }
  function separation(state, downed) {
    const P = state.players, n = P.length, ox = new Float32Array(n), oy = new Float32Array(n), bx = new Float32Array(n), by = new Float32Array(n), wd = new Float32Array(n), out = {};
    for (let i = 0; i < n; i++) { const pl = P[i], ud = bodies[pl.id] && bodies[pl.id].userData, dr = ud && ud.drift, st = ud && ud.step; const ho = ud && ud.hipOff && Math.hypot(ud.hipOff.x, ud.hipOff.y) < 2 ? ud.hipOff : null; const wo2 = ud && ud.wOff; bx[i] = pl.x + (dr ? dr.x : 0) + (st ? st.x : 0) + (ho ? ho.x : 0) + (wo2 ? wo2.x : 0); by[i] = pl.y + (dr ? dr.y : 0) + (st ? st.y : 0) + (ho ? ho.y : 0) + (wo2 ? wo2.y : 0);
      const bs = typeof PC_BODY_SIZE !== 'undefined' && PC_BODY_SIZE[pl.pos]; wd[i] = pl.size && pl.size.w ? pl.size.w : bs && bs.w ? bs.w : 0.62; }      /* where he is drawn (the after-whistle drift and the QB's step included), and how wide he is */
    const carrier = state.ball.carrier, hx = new Float32Array(n), hy = new Float32Array(n), hz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const ud = bodies[P[i].id] && bodies[P[i].id].userData, h = ud && ud.headOff, ho = ud && ud.hipOff; hx[i] = h && ho ? h.x - ho.x : 0; hy[i] = h && ho ? h.y - ho.y : 0; hz[i] = h ? h.z : 1.9; }      /* the head relative to the hips */
    for (let it = 0; it < SEP.IT; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = P[i], c = P[j];
      if (state.phase === 'dead' && (a.act === 'tackle' || a.act === 'down') && (c.act === 'tackle' || c.act === 'down') && (fallOf(a) > 0.25 || fallOf(c) > 0.25)) continue;      /* the pile: wrapped up on purpose while they are down (the wrap code places them); once up they keep apart */
      const dx = (bx[j] + ox[j]) - (bx[i] + ox[i]), dy = (by[j] + oy[j]) - (by[i] + oy[i]), dd = Math.hypot(dx, dy);
      const eng = a.side !== c.side && (a.act === 'block' || c.act === 'block' || a.act === 'beaten' || c.act === 'beaten');
      const wrap = a.side !== c.side && (a.id === carrier || c.id === carrier) && (a.act === 'tackle' || c.act === 'tackle');      /* a tackler on the ball carrier: chest to chest, not through him */
      const min = (wd[i] + wd[j]) / 2 * (a.side === c.side ? SEP.SAME : wrap ? SEP.WRAP : eng ? SEP.ENGAGED : SEP.OPP);
      let need = min - dd;
      if (Math.abs(hz[i] - hz[j]) < 0.35) { const ex = dx + hx[j] - hx[i], ey = dy + hy[j] - hy[i], eh = Math.hypot(ex, ey); if (eh < SEP.HEAD) need = Math.max(need, SEP.HEAD - eh); }      /* 1.4: helmets keep apart too. 1.10 (report card): checked even when the hips are already being pushed (it was only checked once the hips were far enough apart, so at the moment of engagement the hips moved a little and the helmets met) */
      if (a.side !== c.side && !wrap) { const k = SEP.CHEST_K, ex = dx + (hx[j] - hx[i]) * k, ey = dy + (hy[j] - hy[i]) * k, eh = Math.hypot(ex, ey); if (eh < SEP.CHEST) need = Math.max(need, SEP.CHEST - eh); }      /* 1.9: and chests */
      if (need <= 0) continue;
      let ux = dx / (dd || 1), uy = dy / (dd || 1); if (dd < 1e-4) { const h = (hashOf(String(a.id) + c.id) % 628) / 100; ux = Math.cos(h); uy = Math.sin(h); }
      { const key = a.id + '|' + c.id, m = sepMem[key]; if (m && state.t - m.t < 0.4 && m.s === state && ux * m.ux + uy * m.uy < 0.3) { ux = m.ux; uy = m.uy; } sepMem[key] = { ux: ux, uy: uy, t: state.t, s: state }; }      /* 1.23 (report card: a LB the sim ran straight through a TE): keep pushing a pair apart the way they were last pushed, so one goes round the other instead of the push flipping as they cross */
      const push = need / 2;
      ox[i] -= ux * push; oy[i] -= uy * push; ox[j] += ux * push; oy[j] += uy * push;
    }
    for (let i = 0; i < n; i++) { const m = Math.hypot(ox[i], oy[i]), k = m > SEP.MAX ? SEP.MAX / m : 1; out[P[i].id] = { x: ox[i] * k, y: oy[i] * k }; }
    return out;
  }
  function isDown(pl, state) {
    if (state.phase !== 'dead' || ev.oob) return false;
    const o = state.outcome;
    if (o === 'SACKED') return pl.pos === 'QB' && pl.side === 'off';
    if (o === 'INCOMPLETE' || o === 'TOUCHDOWN') return false;
    const c = state.ball.carrier;
    if (c !== null && c !== undefined) { if (pl.id === c) return true; }
    else { if (Math.hypot(pl.x - state.ball.x, pl.y - state.ball.y) < 0.8 && pl.side === (o === 'INTERCEPTION' ? 'def' : 'off')) return true; }
    if (ev.whistle && ev.whistle.who === pl.id) return true;    /* the tackler goes down with him */
    return false;
  }
  function updatePlayers(state, opt, dt) {
    const byId = {}; state.players.forEach(function (p) { byId[p.id] = p; });
    const seen = {};
    const qb = state.players.find(function (p) { return p.side === 'off' && p.pos === 'QB'; });
    const look = qb ? lookPoint(state, opt, byId, qb) : null;
    const t = state.t, ballAir = state.ball.state === 'air';
    const sinceThrow = ev.throwT !== null ? t - ev.throwT + (state.phase === 'dead' && ev.deadAt ? (performance.now() - ev.deadAt) / 1000 : 0) : -1;      /* 0.91: keeps counting after the whistle (the sim clock stops there, and the follow-through froze) */
    if (state.phase === 'dead' && !ev.endDone && ev.deadAt) {      /* 1.0: decided once at the whistle: who celebrates a touchdown, who points for a first down */
      ev.endDone = true;
      const car = byId[ev.lastCarrier], out = state.outcome;
      if (L3D_RET.ON && car && car.side === 'def' && out === 'INTERCEPTED' && car.x <= (CFG.GOAL_X ? FL - CFG.GOAL_X : 10) + 0.05) {      /* 1.33: a pick-six: the returner and the two defenders nearest him celebrate, and the defense's sideline takes the touchdown */
        const nd = state.players.filter(function (p) { return p.side === 'def' && p !== car && p.act !== 'down'; }).sort(function (a, b2) { return Math.hypot(a.x - car.x, a.y - car.y) - Math.hypot(b2.x - car.x, b2.y - car.y); });
        ev.cheer = {}; ev.cheerSide = 'def'; [car].concat(nd.slice(0, 2)).forEach(function (p) { ev.cheer[p.id] = hashOf(String(p.id) + 'c') % 3; }); }
      else if (car && car.side === 'off' && out !== 'INCOMPLETE' && out !== 'INTERCEPTION' && out !== 'FUMBLE' && out !== 'SACKED') {
        const near = state.players.filter(function (p) { return p.side === 'off' && p !== car && p.pos !== 'OL' && p.act !== 'down'; }).sort(function (a, b2) { return Math.hypot(a.x - car.x, a.y - car.y) - Math.hypot(b2.x - car.x, b2.y - car.y); });
        const fd = opt.fdX !== undefined && opt.fdX !== null ? opt.fdX : state.los + 10;
        if (car.x >= (CFG.GOAL_X || 110)) { ev.cheer = {}; ev.cheerSide = 'off'; [car].concat(near.slice(0, 2)).forEach(function (p) { ev.cheer[p.id] = hashOf(String(p.id) + 'c') % 3; }); }
        else if (car.x >= fd && near[0] && Math.hypot(near[0].x - car.x, near[0].y - car.y) < 15) ev.pointer = near[0].id;
      }
    }
    const tgt = ev.throwTo !== null && ev.throwTo !== undefined ? byId[ev.throwTo] : null;
    const carrierId = state.ball.state === 'carried' ? state.ball.carrier : null;
    if (state !== lastState || !ev.centerId) { let bc = null, bd = 1e9; if (qb) state.players.forEach(function (o) { if (o.side === 'off' && o.pos === 'OL') { const dd = Math.abs(o.y - qb.y); if (dd < bd) { bd = dd; bc = o; } } }); ev.centerId = bc ? bc.id : null; }
    const snapK = state.phase === 'live' && t < L3D_SNAP_T ? t / L3D_SNAP_T : -1;      /* L3D 0.2: the shotgun snap, drawn over the first 0.3 s (the sim hands the QB the ball at once) */
    const rbHand = state.run && state.ball.state === 'held' ? state.players.find(function (o) { return o.side === 'off' && o.pos === 'RB' && o.mode === 'hand'; }) : null;
    const handK = rbHand && qb ? Math.max(0, Math.min(1, 1 - (Math.hypot(rbHand.x - qb.x, rbHand.y - qb.y) - 0.8) / 2.6)) : 0;      /* the handoff: 0 = RB far, 1 = at the mesh */
    const downed = state.phase === 'dead' ? state.players.find(function (o) { return o.act === 'down'; }) : null;
    if (downed && ev.pile === undefined) { let n = 0; state.players.forEach(function (o) { if (o.side !== downed.side && Math.hypot(o.x - downed.x, o.y - downed.y) < 1.8) n++; }); ev.pile = n >= 2; }      /* two or more defenders on him: a pile, he stays down a while */
    if (ev.catchAt && !ev.beaten) { let bd = 6; state.players.forEach(function (o) { if (o.side === 'def' && (o.pos === 'DB' || o.pos === 'LB')) { const dd = Math.hypot(o.x - ev.catchAt.x, o.y - ev.catchAt.y); if (dd < bd) { bd = dd; ev.beaten = o.id; } } }); if (!ev.beaten) ev.beaten = -1; }      /* the defender who gave it up */
    const sepT = separation(state, downed);
    state.players.forEach(function (pl) {
      const uni = pl.side === 'off' ? opt.uniOff : opt.uniDef, b = bodyFor(pl, uni), d = b.userData; seen[pl.id] = 1;
      const st0 = sepT[pl.id] || { x: 0, y: 0 }; if (!d.sep || state !== lastState) d.sep = { x: st0.x, y: st0.y };
      const sk = Math.min(1, (Math.hypot(st0.x, st0.y) > Math.hypot(d.sep.x, d.sep.y) ? 45 : 8) * dt); d.sep.x += (st0.x - d.sep.x) * sk; d.sep.y += (st0.y - d.sep.y) * sk;      /* 1.4: quicker (at 8 a second two men crossing at speed went through each other before the nudge caught up) */
      const live = state.phase === 'live'; let sp = live ? Math.hypot(pl.vx, pl.vy) : 0;
      /* 0.6: after the whistle (a tackle or an incompletion) the sim stops everyone; on screen they carry on: each man eases off from his running speed
         and drifts into a walk toward the ball. Not the runner and his tackler (they go down). */
      let dvF = null;
      const qbAfter = live && pl === qb && !state.run && ev.throwT !== null && sinceThrow > 1.3 + (ev.throwD || 0) && sp < 0.3;      /* 0.91 (owner: 'the qb freezes after a throw'): once the follow-through is done the sim leaves him standing; on screen he walks after the play */
      if (qbAfter || (state.phase === 'dead' && !engineMoves() && pl.act !== 'down' && !(pl.act === 'tackle' && (d.wrapTo || d.fall > 0.05)))) {
        if (d.deadState !== state) { d.deadState = state; const v0 = d.lastV || { x: 0, y: 0 }; d.dv = { x: v0.x, y: v0.y }; d.drift = { x: 0, y: 0 }; }
        const bx = state.ball.x - (pl.x + d.drift.x), by = state.ball.y - (pl.y + d.drift.y), bd = Math.hypot(bx, by) || 1, wk2 = bd > 3.5 ? 1.0 + (hashOf(String(pl.id)) % 5) / 10 : 0;
        const k = Math.min(1, 1.3 * dt); d.dv.x += (bx / bd * wk2 - d.dv.x) * k; d.dv.y += (by / bd * wk2 - d.dv.y) * k;
        d.drift.x += d.dv.x * dt; d.drift.y += d.dv.y * dt; const dm = Math.hypot(d.drift.x, d.drift.y); if (dm > 6) { d.drift.x *= 6 / dm; d.drift.y *= 6 / dm; }
        state.players.forEach(function (o) { if (o === pl) return; const ob = bodies[o.id], od = ob && ob.userData && ob.userData.drift, ex = pl.x + d.drift.x - (o.x + (od ? od.x : 0)), ey = pl.y + d.drift.y - (o.y + (od ? od.y : 0)), e = Math.hypot(ex, ey); if (e < 0.95 && e > 1e-4) { const k2 = (0.95 - e) * Math.min(1, 6 * dt); d.drift.x += ex / e * k2; d.drift.y += ey / e * k2; } });      /* 1.4: men walking up after the whistle keep a body's width apart (they walked into each other) */
        sp = Math.hypot(d.dv.x, d.dv.y); if (sp > 0.5) dvF = Math.atan2(d.dv.y, d.dv.x);
      } else if (state.phase !== 'dead') { d.deadState = null; d.drift = null; d.dv = null; }
      const dr = d.drift || { x: 0, y: 0 };
      if (pl === qb && !state.run) {      /* 0.91: the passer's step through the throw (the clip's hips travel is stripped), eased back out once he moves again */
        const lt = evLab() && evLab().lastThrow, e = sinceThrow - (ev.throwD || 0);
        let want2 = { x: 0, y: 0 };
        if (lt && e >= 0 && e < 4 && sp < 1.5) { const dx = lt.x - pl.x, dy = lt.y - pl.y, L = Math.hypot(dx, dy) || 1, k = 0.55 * Math.min(1, Math.max(0, (e - 0.05) / 0.45)); want2 = { x: dx / L * k, y: dy / L * k }; }
        d.step = d.step || { x: 0, y: 0 }; if (state !== lastState) d.step = { x: 0, y: 0 };
        const r2 = Math.min(1, 6 * dt); d.step.x += (want2.x - d.step.x) * r2; d.step.y += (want2.y - d.step.y) * r2;
      } else d.step = null;
      const st2 = d.step || { x: 0, y: 0 };
      /* 1.5: between plays: everyone walks from where the last play left him into the new formation, instead of popping there. The snap ends it at once. */
      if (d.wState !== state) { d.wState = state; d.walk = null;
        if (!evSrc && state.phase === 'pre' && d.lastDrawn && d.lastDrawn.st !== state && !noWalk && PACK && L3D_LINEUP.ON) {      /* 1.38b (#384, owner: the view owns the line-up rhythm): in the game, straight to his spot,
                                                                                                              set about TOTAL s after the whistle as CLASSIC is; the game only shows the next play */
          const LU = L3D_LINEUP, rem = Math.max(LU.MIN, Math.min(LU.TOTAL, LU.TOTAL - (whistleRT ? (realNow() - whistleRT) / 1000 : 0)));
          let fx = d.lastDrawn.x - pl.x, fy = d.lastDrawn.y - pl.y; const L5 = Math.hypot(fx, fy), mx = LU.MAX_SPEED * rem; if (L5 > mx) { fx *= mx / L5; fy *= mx / L5; }      /* a man far downfield jogs in from where he can make it (off the picture, mostly) */
          if (L5 > 0.3) d.walk = { x: fx, y: fy, t0: realNow(), dur: rem };
        } else if (!evSrc && state.phase === 'pre' && d.lastDrawn && d.lastDrawn.st !== state && !noWalk) { let fx = d.lastDrawn.x - pl.x, fy = d.lastDrawn.y - pl.y; const L4 = Math.hypot(fx, fy); if (L4 > L3D_WALK.MAX) { fx *= L3D_WALK.MAX / L4; fy *= L3D_WALK.MAX / L4; }
          if (L4 > 0.3) d.walk = { x: fx, y: fy, t0: realNow(), dur: Math.max(0.7, Math.min(L3D_WALK.TIME, Math.hypot(fx, fy) / L3D_WALK.SPEED)) };
          const hs = L3D_HUDDLE.ON ? huddleSlot(state, pl) : null;      /* 1.8 (owner: huddles): to the huddle, a moment in it, then break and walk up to the line */
          if (hs) { const hx = hs.x - pl.x, hy = hs.y - pl.y, d1 = Math.max(0.8, Math.min(L3D_HUDDLE.IN, Math.hypot(hx - fx, hy - fy) / L3D_WALK.SPEED)), d2 = Math.max(0.7, Math.min(L3D_HUDDLE.BREAK_MAX, Math.hypot(hx, hy) / L3D_HUDDLE.BREAK_SPEED)), hold = L3D_HUDDLE.IN - d1 + L3D_HUDDLE.HOLD + (hs.late || 0);      /* the whole huddle breaks together */
            d.walk = { pts: [{ x: fx, y: fy }, { x: hx, y: hy }, { x: hx, y: hy }, { x: 0, y: 0 }], seg: [d1, hold, d2], face: hs.face, loose: !!hs.loose, t0: realNow() }; d.walk.dur = d1 + hold + d2;
            if (L3D_DRIFT.ON) { const DR = L3D_DRIFT, sx = d.lastDrawn.x, sy = d.lastDrawn.y, hc = hashOf(Math.round(sx / DR.CELL) + ':' + Math.round(sy / DR.CELL) + pl.side + state.los), hm = hashOf(String(pl.id) + 'dr' + state.los);      /* 1.29 (NFL clips: after the whistle men linger, then drift back in loose groups, at their own pace, not on straight lines): men who ended near each other share a linger time */
              const pace = DR.PACE0 + (hm % 100) / 100 * (DR.PACE1 - DR.PACE0), d1b = Math.min(L3D_HUDDLE.IN, d1 * pace), slack = Math.max(0, L3D_HUDDLE.IN - d1b);
              const lin = Math.max(0.02, Math.min(slack, DR.LIN0 + ((hc % 100) / 100) * (DR.LIN1 - DR.LIN0) + (hashOf(String(pl.id) + 'lm' + state.los) % 100) / 100 * DR.LIN_ME));
              const L1 = Math.hypot(hx - fx, hy - fy), bend = (hm % 2 ? 1 : -1) * Math.min(DR.BEND_MAX, L1 * (DR.BEND0 + (hashOf(String(pl.id) + 'bd' + state.los) % 100) / 100 * (DR.BEND1 - DR.BEND0)));
              const ctl = L1 > 1 ? { x: (fx + hx) / 2 - (hy - fy) / L1 * bend, y: (fy + hy) / 2 + (hx - fx) / L1 * bend } : null;
              d.walk = { pts: [{ x: fx, y: fy }, { x: fx, y: fy }, { x: hx, y: hy }, { x: hx, y: hy }, { x: 0, y: 0 }], ctl: [null, ctl, null, null], seg: [lin, d1b, Math.max(0.05, hold - lin - (d1b - d1)), d2], face: hs.face, loose: !!hs.loose, t0: realNow(), hip: hashOf(String(pl.id) + 'hip' + state.los) % 1000 < DR.HIPS * 1000, hud: 2 };
              d.walk.dur = d.walk.seg[0] + d.walk.seg[1] + d.walk.seg[2] + d.walk.seg[3];
              const gx = d.lastDrawn.x - pl.x, gy = d.lastDrawn.y - pl.y, G = Math.hypot(gx, gy);      /* 1.29: a man far downfield (past MAX yd) used to pop to MAX yd from his spot. Now he jogs back from where he is, straight to the line (he misses the huddle), bowed a little */
              if (G > L3D_WALK.MAX) { const dj = Math.min(DR.FAR_T, G / DR.JOG), b2 = (hm % 2 ? 1 : -1) * Math.min(DR.BEND_MAX, G * 0.08), c2 = { x: gx / 2 - gy / G * b2, y: gy / 2 + gx / G * b2 };
                d.walk = { pts: [{ x: gx, y: gy }, { x: gx, y: gy }, { x: 0, y: 0 }], ctl: [null, c2], seg: [Math.min(lin, 0.5), dj], loose: true, t0: realNow(), hip: false, hud: 9 }; d.walk.dur = d.walk.seg[0] + d.walk.seg[1]; } } } } }
      d.wOff = null;
      if (d.walk) { if (state.phase !== 'pre') d.walk = null; else { let k = Math.min(1, (realNow() - d.walk.t0) / 1000 / d.walk.dur); if (d.walk.h0) k = Math.min(1, d.walk.kh + (1 - d.walk.kh) * (realNow() - d.walk.h0) / 1000 / L3D_WALK.HURRY);
        if (k >= 1) d.walk = null;
        else if (d.walk.pts) { BAT.busyT = performance.now(); const W = d.walk, tau = k * W.dur, HI = W.hud !== undefined ? W.hud : 1; let i = 0, t0s = 0; while (i < W.seg.length - 1 && tau > t0s + W.seg[i]) { t0s += W.seg[i]; i++; }      /* along the path: (linger,) to the huddle, hold, to the line */
          const sg = Math.max(1e-3, W.seg[i]), u = Math.max(0, Math.min(1, (tau - t0s) / sg)), e = u * u * (3 - 2 * u), A = W.pts[i], B2 = W.pts[i + 1], sp2 = 6 * u * (1 - u) / sg, C = W.ctl && W.ctl[i];      /* a zero-length segment (no linger) must not divide by 0 */
          if (C) { const a0 = (1 - e) * (1 - e), a1 = 2 * (1 - e) * e, a2 = e * e; d.wOff = { x: a0 * A.x + a1 * C.x + a2 * B2.x, y: a0 * A.y + a1 * C.y + a2 * B2.y, vx: (2 * (1 - e) * (C.x - A.x) + 2 * e * (B2.x - C.x)) * sp2, vy: (2 * (1 - e) * (C.y - A.y) + 2 * e * (B2.y - C.y)) * sp2 }; }
          else d.wOff = { x: A.x + (B2.x - A.x) * e, y: A.y + (B2.y - A.y) * e, vx: (B2.x - A.x) * sp2, vy: (B2.y - A.y) * sp2 };
          d.wOff.hud = i === HI && !W.loose; d.wOff.face = i === HI ? W.face : undefined; d.wOff.hip = !!W.hip && i < HI + (W.loose ? 1 : 0); d.wOff.lin = HI === 2 && i === 0; }
        else { const e2 = 1 - (k * k * (3 - 2 * k)); d.wOff = { x: d.walk.x * e2, y: d.walk.y * e2, vx: -d.walk.x * 6 * k * (1 - k) / d.walk.dur, vy: -d.walk.y * 6 * k * (1 - k) / d.walk.dur }; } } }
      let wo = d.wOff || { x: 0, y: 0 }; if (!isFinite(wo.x) || !isFinite(wo.y)) { wo = { x: 0, y: 0 }; d.wOff = null; d.walk = null; }      /* 1.29: never let a bad walk number lose a body */
      { /* 1.7 (lab v0.83): at the whistle the sim can move a man in one step (the tackled runner falls forward up to 0.6 yd). Glide there over 0.35 s instead of popping */
        if (d.lpS === state && d.lpx !== undefined && state.phase === 'dead') { const jx = pl.x - d.lpx, jy = pl.y - d.lpy, jl = Math.hypot(jx, jy); if (jl > 0.2 && jl < 2.5) { const o2 = d.jmp ? jmpOff(d.jmp) : { x: 0, y: 0 }; d.jmp = { x: o2.x - jx, y: o2.y - jy, dx: jx, dy: jy, t0: realNow() }; } }
        d.lpx = pl.x; d.lpy = pl.y; d.lpS = state;
        if (d.pin) { let px = d.pin.x - pl.x - (d.pinOff ? 0 : dr.x + st2.x), py = d.pin.y - pl.y - (d.pinOff ? 0 : dr.y + st2.y);      /* 1.9: while he is down the after-whistle drift doesn't move him either */      /* 1.7: a man on the ground stays where he fell while the sim (still chasing) moves on; once he is up, he catches up over 0.8 s */
          if (d.pinOff) {      /* 1.8 (owner's film 10:53: "...and then reappearing downfield"): once up he RUNS to catch up with where the sim has him, closing the gap at CATCH yd/s on top of the sim's own speed; he no longer jumps there when the gap passes 12 yd */
            const tN = realNow(), dtc = Math.min(0.1, (tN - (d.pinOff.tl || tN)) / 1000); d.pinOff.tl = tN; const L0 = Math.hypot(px, py), keep = L0 > 1e-3 ? Math.max(0, L0 - L3D_LUNGE.CATCH * dtc) / L0 : 0;
            d.pin = { x: pl.x + px * keep, y: pl.y + py * keep }; px *= keep; py *= keep; if (keep === 0) { d.pin = null; d.pinOff = null; } }
          wo = { x: wo.x + px, y: wo.y + py }; }
        if (d.jmp) { const o3 = jmpOff(d.jmp); if (realNow() - d.jmp.t0 > 400) d.jmp = null; else wo = { x: wo.x + o3.x, y: wo.y + o3.y }; } }
      b.position.copy(V(pl.x + d.sep.x + dr.x + st2.x + wo.x, pl.y + d.sep.y + dr.y + st2.y + wo.y, 0)); d.lastDrawn = { x: pl.x + dr.x + st2.x + wo.x, y: pl.y + dr.y + st2.y + wo.y, st: state };      /* drawn a touch apart where bodies would overlap, plus the after-whistle drift */
      { let rs = 0; if (d.rp && d.rpState === state && dt > 0) { const dd = Math.hypot(b.position.x - d.rp.x, b.position.y - d.rp.y); if (dd < 1.5) rs = dd / dt; } const rvx = d.rp && dt > 0 && d.rpState === state ? (b.position.x - d.rp.x) / dt : 0, rvy = d.rp && dt > 0 && d.rpState === state ? (b.position.y - d.rp.y) / dt : 0; if (dt > 0 && d.yawP !== undefined) d.yawR = (d.yawR || 0) + (angDiff(d.yaw || 0, d.yawP) / dt - (d.yawR || 0)) * Math.min(1, 10 * dt); d.yawP = d.yaw || 0; d.rp = { x: b.position.x, y: b.position.y }; if (d.rpState !== state) { d.rs = 0; d.rvx = 0; d.rvy = 0; } if (Math.abs(rvx) < 90 && Math.abs(rvy) < 90) { d.rvx = (d.rvx || 0) + (rvx - (d.rvx || 0)) * Math.min(1, 8 * dt); d.rvy = (d.rvy || 0) + (rvy - (d.rvy || 0)) * Math.min(1, 8 * dt); } d.rpState = state; d.rs = (d.rs || 0) + (rs - (d.rs || 0)) * Math.min(1, 8 * dt); }      /* 1.4: how fast the body really moves on screen (sim speed + the spacing nudge + the after-whistle drift): the legs are matched to this, so feet don't skate or run in place */
      /* facing: the sim's own facing (defenders face the offense before the snap); smooth, never snaps around */
      const fc = typeof pl.face === 'number' ? pl.face : pl.facing;      /* v0.45 view field p.face when there */
      let want = -fc;
      if (dvF !== null) want = -dvF;      /* after the whistle: face the way he drifts */
      if (d.wOff && Math.hypot(d.wOff.vx, d.wOff.vy) > 0.6) want = -Math.atan2(d.wOff.vy, d.wOff.vx);
      else if (d.wOff && d.wOff.face !== undefined) want = -d.wOff.face;      /* in the huddle: facing its middle */      /* 1.5: walking into the formation: face the way he walks (he turns to the line as he arrives) */
      if (d.wOff && d.wOff.lin && d.yaw !== undefined) want = d.yaw;      /* 1.29: lingering where the play ended: he keeps facing the way he was */
      if (live && sp > 2 && typeof fc !== 'number') want = -Math.atan2(pl.vy, pl.vx);
      let fcB = fc;
      if (L3D_COVER.ON && live && pl.side === 'def' && (pl.pos === 'LB' || pl.pos === 'DB') && pl.mode === 'cover' && (state.ball.state === 'held' || state.ball.state === 'snap') && ev.throwT === null && !state.run
          || (L3D_COVER.RUN && live && state.run && pl.side === 'def' && (pl.pos === 'LB' || pl.pos === 'DB') && (pl.mode === 'wait' || (pl.mode === 'pursue' && sp > 0.3 && Math.cos(Math.atan2(pl.vy, pl.vx) - Math.atan2(state.ball.y - pl.y, state.ball.x - pl.x)) < 0)))) {      /* ...and while he brakes out of it to chase (still moving away from the ball) he keeps facing it: plant and drive, not a loop round */      /* 1.9 (bulletin #285): on a run, a backer or DB still reading it (mode 'wait') backs off facing the ball instead of turning his back and running away, then turning round */
        /* 1.8 (owner: "when defenders start a play, they should not do a twirl. they backpedal, side step. maybe flip their hips"): the sim's facing can swing all the way round
           as his man crosses behind him. In coverage, before the throw, he keeps his eyes on the QB: slow, he backpedals or shuffles facing him; fast, he opens his hips
           toward where he runs, but never turns his back (at most L3D_COVER.OPEN from facing the QB). The side he opens to sticks until he really changes direction. */
        const base = Math.atan2(state.ball.y - pl.y, state.ball.x - pl.x); let f2 = base;
        if (sp > L3D_COVER.OPEN_SP) { const va = Math.atan2(pl.vy, pl.vx); let df = Math.atan2(Math.sin(va - base), Math.cos(va - base));
          if (Math.abs(df) > Math.PI - 0.5 && d.openSg) df = d.openSg * Math.abs(df); else d.openSg = df >= 0 ? 1 : -1;
          f2 = base + Math.max(-L3D_COVER.OPEN, Math.min(L3D_COVER.OPEN, df * Math.min(1, (sp - L3D_COVER.OPEN_SP) / 1.5))); }
        want = -f2; fcB = f2; }
      const back = live && sp > 0.8 && Math.cos(Math.atan2(pl.vy, pl.vx) - fcB) < -0.3;     /* moving against his facing: backpedal / QB drop */
      /* 0.9 (owner: 'the QB doesn't turn his body... he at least has to turn his hips and shoulders'): the passer squares his hips and shoulders to where the
         ball is going: toward his read while he holds it, fully at the target as he cocks, pumps and throws, until the follow-through is done */
      let turnK = L3D_LOOK.TURN;
      if (pl === qb && (live || state.phase === 'dead') && !state.run) {
        let aim = null, full = false;
        if (ev.throwT !== null && (sinceThrow < 0.9 || (sp < 0.5 && sinceThrow < 4))) { const lt = evLab() && evLab().lastThrow; if (lt) aim = { x: lt.x, y: lt.y }; else if (tgt) aim = tgt; full = true; }      /* 0.91: and stays squared to it while he watches it (no swing back downfield) */
        else if (state.ball.state === 'held' && live) {
          const holding = opt.holding && opt.holding.target !== undefined && opt.holding.target !== null, pid = pl.pump && pl.pump.target !== undefined && pl.pump.target !== null ? pl.pump.target : null;
          if (pid !== null && byId[pid]) { aim = byId[pid]; full = true; }
          else if (look && typeof look.x === 'number') { aim = look; full = holding; }      /* cocked on a receiver (the button held): all the way round */
        }
        if (aim && Math.hypot(aim.x - pl.x, aim.y - pl.y) > 1) {
          const wa = -Math.atan2(aim.y - pl.y, aim.x - pl.x);
          want = full ? wa : want + angDiff(wa, want) * 0.55;      /* eyes on a read: most of the way round; a throw: all the way */
          turnK = full ? 9 : 5;
        }
      }
      if (live && pl.side === 'off' && !state.run && (pl.pos === 'OL' || pl.mode === 'pblock') && (state.ball.state === 'held' || state.ball.state === 'snap')) { const o3 = angDiff(want, 0); if (Math.abs(o3) > L3D_BLKFACE.LIM_PASS) want = Math.sign(o3) * L3D_BLKFACE.LIM_PASS; }      /* 1.12 (owner's film 18:23, "spinning olineman"): in pass protection he sets back facing the rush; he never turns to face the way he retreats */
      if (d.tkFace && !live && realNow() - d.tkFace.t < 150) { want = d.tkFace.a; turnK = 10; }
      if (pl === qb) { const hold = live && pl.side === 'off' && state.ball.state === 'held' && !state.run && (ev.throwT === null || ev.throwT === undefined) && pl.act !== 'throw' && pl.act !== 'pump';
        d.qbHoldT = hold ? (d.qbHoldT || 0) + dt : 0; }      /* 1.38: how long the QB has held it without throwing (his pocket life) */
      if (L3D_QBTURN.ON && live && pl === qb && pl.side === 'off' && state.ball.state === 'held' && !state.run && (ev.throwT === null || ev.throwT === undefined) && pl.act !== 'throw' && pl.act !== 'pump' && sp < 4.5) {      /* 1.32 (NFL tracking, #327 C: a dropping QB turns his shoulders to his throwing side, 9 deg at 0.5 s, 31 at 1 s, 60 at 1.5-2 s; ours reached 26 / 38 / 34): extra turn to his right, easing in */
        const u = Math.max(0, Math.min(1, (state.t - L3D_QBTURN.T0) / (L3D_QBTURN.T1 - L3D_QBTURN.T0))); want -= L3D_QBTURN.DEG * Math.PI / 180 * u * u * (3 - 2 * u); }
      if (state !== lastState) d.yaw = want; else { let st = angDiff(want, d.yaw) * Math.min(1, turnK * dt); if ((live || (L3D_TURNCAP.DEAD && state.phase === 'dead')) && pl !== qb && L3D_TURNCAP.ON) { let rt = L3D_TURNCAP.RATE; for (let bi = 0; bi < L3D_TURNCAP.BY_SPEED.length; bi++) if (sp < L3D_TURNCAP.BY_SPEED[bi][0]) { rt = L3D_TURNCAP.BY_SPEED[bi][1]; break; } const mx = rt * dt; st = Math.max(-mx, Math.min(mx, st)); } d.yaw += st; }      /* 1.10 (report card: 20 spins of more than 190 degrees in 0.6 s): a slow man turns at most TURNCAP.RATE rad/s, so turning round to chase reads as a turn, not a spin */
      b.rotation.z = d.yaw;
      /* run cycle: the phase moves with the ground covered, so feet do not slide */
      const steps = 2.0 + 0.27 * sp; d.ph += (back ? -1 : 1) * Math.PI * steps * dt * Math.min(1, sp / 1.2);
      /* which pose */
      let kind = sp > 1.2 ? 'run' : (state.phase === 'pre' ? ((pl.pos === 'OL' || pl.pos === 'DL') ? 'three' : pl.pos === 'QB' ? 'qb' : 'ready') : state.phase === 'dead' ? 'stand' : (pl.pos === 'QB' ? 'qb' : 'ready'));
      const blocking = live && (pl.mode === 'pblock' || pl.mode === 'block' || pl.mode === 'engaged' || pl.mode === 'blocked' || (pl.mode === 'rush' && pl.eng) || (pl.side === 'off' && pl.mode === 'seek' && sp < 2.5));
      if (blocking) kind = 'block';
      const ballNear = ballAir && Math.hypot(state.ball.x - pl.x, state.ball.y - pl.y) < 4.5 && state.ball.height < 4;
      if (ballNear && (pl === tgt || pl.side === 'def' || (opt.ring && Math.hypot(opt.ring.x - pl.x, opt.ring.y - pl.y) < 2.5))) kind = 'catch';
      if (ev.catchT !== null && t - ev.catchT < 0.25 && pl.id === carrierId) kind = 'catch';
      if (typeof pl.act === 'string') {      /* v0.45: the sim says what each player is doing (p.act); the guesses above are only the fallback */
        const A = pl.act, mov = sp > 1.2;
        kind = A === 'stance' ? 'three' : A === 'block' ? 'block' : A === 'beaten' ? (mov ? 'run' : 'block') : A === 'catch' ? (L3D_RUNCATCH.ON && sp > L3D_RUNCATCH.SP && pl.id !== carrierId ? 'run' : 'catch')
          : (A === 'run' || A === 'carry' || A === 'juke' || A === 'drop' || A === 'rush' || A === 'cover') ? (mov ? 'run' : (pl.pos === 'QB' ? 'qb' : 'ready'))
          : A === 'ready' ? (mov ? 'run' : pl.pos === 'QB' && state.phase !== 'pre' ? 'qb' : pl.pos === 'QB' ? 'qb' : 'ready')
          : A === 'pump' || A === 'throw' ? 'qb' : (A === 'idle' && state.phase === 'dead') ? 'stand' : mov ? 'run' : kind;
        if (A === 'beaten') d.beaten = true;
      }
      const J = poseOf(kind, sp, d.ph); if (back && kind === 'run') J.lean = 0.05;
      if (pl.act === 'beaten' && kind === 'block') { J.lean = 0.2; J.c = 0.9; }      /* beaten: straightened up, arms reaching */
      if (kind === 'block' && live) {      /* squared up: turn to the nearest opponent */
        let best = null, bd = 2.2; state.players.forEach(function (o) { if (o.side !== pl.side) { const dd = Math.hypot(o.x - pl.x, o.y - pl.y); if (dd < bd) { bd = dd; best = o; } } });
        /* 1.9 (bulletin #285): he stays squared to the man he is on. A new man takes over only when clearly closer (L3D_BLKFACE.SWITCH yd) or the old one is gone,
           and he turns at most L3D_BLKFACE.RATE rad a second (blocked linemen swung 1-1.5 rad in a tenth of a second as the nearest man changed) */
        const cur = d.blkO !== undefined ? byId[d.blkO] : null;
        if (cur && cur.side !== pl.side) { const cd = Math.hypot(cur.x - pl.x, cur.y - pl.y); if (cd < L3D_BLKFACE.KEEP && !(best && best !== cur && bd < cd - L3D_BLKFACE.SWITCH)) best = cur; }
        d.blkO = best ? best.id : undefined;
        if (best) { let w = -Math.atan2(best.y - pl.y, best.x - pl.x); const base = pl.side === 'off' ? 0 : Math.PI, lim = state.run ? L3D_BLKFACE.LIM_RUN : L3D_BLKFACE.LIM_PASS, off2 = angDiff(w, base); if (Math.abs(off2) > lim) w = base + Math.sign(off2) * lim;      /* 1.12 (owner's film 18:23, "spinning olineman"): a blocker squares to his man but never turns more than LIM from facing upfield (an OL turned 2.5 rad, nearly backwards, to a rusher who had looped round him) */
          const st = angDiff(w, d.yaw) * Math.min(1, 8 * dt), mx = L3D_BLKFACE.RATE * dt; d.yaw += Math.max(-mx, Math.min(mx, st)); b.rotation.z = d.yaw; }
      }
      if (pl.id === carrierId && kind === 'run' && !(pl.pos === 'QB' && !state.run && !state.yac && state.ball.state !== 'carried')) { J.shR = -0.25; J.elR = -2.1; J.rlR = -0.05; }   /* ball tucked */
      /* L3D 0.2: the snap, the handoff, the tackle wrap */
      if (pl.id === ev.centerId && state.phase === 'pre') { J.shR = -1.05; J.elR = 0; }
      if (pl.id === ev.centerId && snapK >= 0) { const q = Math.min(1, snapK * 2); J.shR = -1.05 + 2.0 * q; J.elR = -0.2 * q; }
      if (pl.pos === 'QB' && pl.side === 'off' && (state.phase === 'pre' || snapK >= 0) && !(snapK > 0.9)) { J.shL = J.shR = -1.05; J.elL = J.elR = -0.75; J.rlL = 0.02; J.rlR = -0.02; }      /* hands out for the snap */
      if (rbHand && pl === qb && handK > 0) { const w = -Math.atan2(rbHand.y - qb.y, rbHand.x - qb.x); d.yaw += angDiff(w, d.yaw) * Math.min(1, 6 * dt * handK); b.rotation.z = d.yaw; J.shR = -1.35 * handK - 0.35 * (1 - handK); J.elR = -0.35 - 1.2 * (1 - handK); J.rlR = -0.1; J.lean = 0.25; }
      if (rbHand && pl === rbHand && handK > 0.15) { J.shL = -1.45; J.elL = -1.7; J.shR = -0.55; J.elR = -1.25; J.rlL = 0.0; J.rlR = -0.1; }      /* the RB's pocket */
      const eW = ev.deadAt ? (performance.now() - ev.deadAt) / 1000 : 0;      /* seconds since the whistle */
      if (state.phase === 'dead' && pl.act === 'tackle' && downed && downed !== pl && (eW < 0.5 || d.fall > 0.05)) {      /* 0.7: the wrap lasts a moment (unless he goes down with him); then he moves on */
        const w = -Math.atan2(downed.y - pl.y, downed.x - pl.x) - (d.model && MOD.mark.tackle ? Math.PI / 2 : 0); d.yaw += angDiff(w, d.yaw) * Math.min(1, 10 * dt); b.rotation.z = d.yaw;      /* the Mixamo tackle dives to his left: turn him so it goes at the runner */
        J.shL = J.shR = -1.55; J.elL = J.elR = -1.25; J.rlL = -0.28; J.rlR = 0.28; J.lean = 0.7; d.wrapTo = downed;
        d.wrapK = Math.min(1, (d.wrapK || 0) + dt * 3);
      } else { d.wrapTo = null; d.wrapK = 0; }
      /* the QB: arm cocked while a throw is being held, the throw at release, a pump fake */
      if (pl.pos === 'QB' && pl.side === 'off' && !state.run) {
        const holding = opt.holding && opt.holding.target !== undefined && opt.holding.target !== null && state.ball.state === 'held';
        const pump = state.qb && t < state.qb.pump;
        if (holding) { J.shR = -2.6; J.elR = -1.9; J.rlR = -0.55; J.shL = -1.0; J.elL = -0.4; }
        if (pump) { const p = pl.pump && typeof pl.pump.k === 'number' ? pl.pump.k : 1 - (state.qb.pump - t) / 0.3; const s = Math.sin(Math.max(0, Math.min(1, p)) * Math.PI); J.shR = -2.6 + 1.1 * s; J.elR = -1.9 + 1.3 * s; J.rlR = -0.5; }
        if (ev.throwT !== null && t - ev.throwT < 0.45) { const p = Math.min(1, (t - ev.throwT) / 0.25); J.shR = -2.7 + 2.2 * p; J.elR = -1.9 + 1.7 * p; J.rlR = -0.5 + 0.35 * p; J.lean = 0.15 + 0.35 * p; J.tw = -0.35 * (1 - p) + 0.3 * p; if (!d.model) setJoints(b, J, dt, 40); }
      }
      /* falling: tackled players go down and lie there */
      /* the wrap-and-fall, different every time: the runner goes down the way he was hit, the tackler goes down with him about half the time, a beat later; speed, angle and twist vary */
      const rnd = function (k) { const x = Math.sin((hashOf(String(pl.id)) % 997) * 12.9898 + ev.seed * 78.233 + k * 37.7) * 43758.5453; return x - Math.floor(x); };
      let down = typeof pl.act === 'string' && state.phase === 'dead' ? (pl.act === 'down' || (pl.act === 'tackle' && (rnd(1) < L3D_TKLAND.DOWN || ev.pile))) : isDown(pl, state);
      if (down && pl.act === 'tackle') { if (d.tkDown === undefined) d.tkDown = realNow(); if (!ev.pile && (realNow() - d.tkDown) / 1000 > 1.3 + rnd(9) * 0.7) down = false; } else if (state.phase !== 'dead') d.tkDown = undefined;      /* the tackler pops back up, unless he is in the pile */
      if (d.model && !set.physics && pl.act === 'down' && (MOD.mark.roll || (MOD.mark.down && MOD.mark.getup))) down = false;      /* the clips do the fall and the get-up */
      if (down && pl.act === 'tackle') { if (d.dly === undefined) d.dly = 0.1 + rnd(2) * 0.25; d.dly -= dt; if (d.dly > 0) down = false; } else if (!down) d.dly = undefined;
      if (down && pl.act === 'tackle' && d.model && !set.physics && L3D_MOCAP_UP && MOD.mark.fallF && MOD.mark.upF) {      /* 1.8 (owner's film 10:54, "the push freeze tackle"): the tackler going down with the runner played the old whole-body tip-over, which left him lying stiff in the air beside the runner. Now he lunges down onto his hands and chest (capture) and gets up */
        if (!ev.dives[pl.id]) { const r0 = downed || byId[state.ball.carrier]; setDive(pl.id, r0 ? { x: r0.x, y: r0.y } : null, !!ev.pile, 'lunge'); if (r0 && L3D_TKLAND.ON) ev.dives[pl.id].rid = r0.id; }
        down = false; }
      if (live) d.lastV = { x: pl.vx || 0, y: pl.vy || 0 };
      if (state !== lastState && d.rag) endRag(d);
      if (down && d.model && set.physics && !d.rag && !d.ragDone && typeof CANNON !== 'undefined') {      /* physics fall: start the ragdoll */
        const other = pl.act === 'tackle' ? downed : state.players.find(function (o) { return o.act === 'tackle'; });
        let hx = Math.cos(-d.yaw), hy = Math.sin(-d.yaw);      /* field direction of the push */
        if (other) { const dx = pl.act === 'tackle' ? other.x - pl.x : pl.x - other.x, dy = pl.act === 'tackle' ? other.y - pl.y : pl.y - other.y, dd = Math.hypot(dx, dy) || 1; hx = dx / dd; hy = dy / dd; }
        const k = (pl.act === 'tackle' ? RAG_CFG.HIT_TK : RAG_CFG.HIT) * (0.8 + rnd(7) * 0.5), lv = d.lastV || { x: 0, y: 0 };
        const tw = (rnd(8) - 0.5) * 0.7, c = Math.cos(tw), sn = Math.sin(tw), hx2 = hx * c - hy * sn, hy2 = hx * sn + hy * c;
        d.rag = startRag(b, pl, { vx: lv.x * RAG_CFG.KEEP_V, vy: -lv.y * RAG_CFG.KEEP_V, hx: hx2 * k, hy: -hy2 * k }); d.ragDone = !d.rag;
      }
      if (d.rag) { d.fall = 0; d.fallDir = undefined; d.body.quaternion.identity(); d.body.position.set(0, 0, 0); down = false; }
      if (down && d.fallDir === undefined) {      /* which way: away from the tackler for the runner, toward the runner for the tackler; else the way he faced */
        const other = pl.act === 'tackle' ? downed : state.players.find(function (o) { return o.act === 'tackle'; });
        let ang = -d.yaw; if (other) ang = pl.act === 'tackle' ? Math.atan2(other.y - pl.y, other.x - pl.x) : Math.atan2(pl.y - other.y, pl.x - other.x);
        d.fallDir = -ang - d.yaw + (rnd(3) - 0.5) * 0.6; d.fallK = 3.5 + rnd(4) * 3; d.fallMax = Math.PI / 2 * (0.86 + rnd(5) * 0.1); d.fallTw = (rnd(6) - 0.5) * 0.5;
      }
      if (!down && d.fall < 0.02) d.fallDir = undefined;
      d.fall += ((down ? 1 : 0) - d.fall) * Math.min(1, (down ? (d.fallK || 5) : (state.phase === 'dead' ? 1.6 : 8)) * dt);      /* getting up after the whistle: unhurried */
      if (d.fallDir !== undefined) { const a = d.fallDir; fq.setFromAxisAngle(fAx.set(-Math.sin(a), Math.cos(a), 0), d.fall * d.fallMax); fq2.setFromAxisAngle(fAx.set(0, 0, 1), d.fall * d.fallTw); d.body.quaternion.copy(fq2).multiply(fq); }
      else d.body.rotation.y = d.fall * Math.PI / 2 * 0.97;
      if (!d.rag) d.body.position.z = d.fall * 0.15;
      if (d.wrapTo && !d.rag && !d.pin) { const ox = d.lastDrawn ? d.lastDrawn.x + d.sep.x : pl.x, oy = d.lastDrawn ? d.lastDrawn.y + d.sep.y : pl.y, dx = d.wrapTo.x - ox, dy = d.wrapTo.y - oy, dd = Math.hypot(dx, dy) || 1, k2 = Math.min(1.4, Math.max(0, dd - 0.55)) * Math.max(d.fall, d.wrapK || 0); b.position.copy(V(ox + dx / dd * k2, oy + dy / dd * k2, 0)); }      /* 1.9 (owner's film 12:18:47, "defenders still teleporting"): the lean onto the runner starts from where he is DRAWN (spacing, glides, a man still on the grass where he lunged), not the sim's spot: a pinned lunger popped 3 yd to the sim's spot at the whistle and back 0.5 s later. A man on the grass doesn't wrap at all */      /* the tackler lands on the runner (0.5: all the way, not short) */
      /* lean into a cut (more on a juke) */
      const lat = live ? (-pl.vx * Math.sin(d.yaw) - pl.vy * Math.cos(d.yaw)) : 0, rmax = pl.act === 'juke' ? 0.45 : 0.22;
      d.roll = (d.roll || 0) + (Math.max(-rmax, Math.min(rmax, lat * (pl.act === 'juke' ? 0.09 : 0.035))) - (d.roll || 0)) * Math.min(1, 10 * dt); if (d.fallDir === undefined && !d.rag) { d.body.rotation.set(d.roll * (1 - d.fall), d.fall * Math.PI / 2 * 0.97, 0); }
      /* 0.96 (lab v0.62 act 'hit'): the QB hit as he throws: knocked back and off line, away from the man who hit him; it eases off after */
      const cH = ev.cont && ev.cont[pl.id], cOn = !!(cH && live && state.t - cH.t < 0.32 && byId[cH.by]), cK = cOn ? (cH.ang === 'head-on' ? 0.85 : cH.ang === 'side' ? 0.7 : 0.55) : 0;      /* 1.3: the runner's jolt at contact (lab v0.65 CONTACT angle) */
      if (cOn && !(pl.act === 'hit') && d.hitDirT !== cH.t) { const h = byId[cH.by], hx = pl.x - h.x, hy = pl.y - h.y, hl = Math.hypot(hx, hy) || 1; d.hitTgt = { x: hx / hl, y: hy / hl }; d.hitDirT = cH.t; if (!d.hitDir || (d.hitK || 0) < 0.05) d.hitDir = { x: d.hitTgt.x, y: d.hitTgt.y }; }
      if (d.hitTgt && d.hitDir && pl.act !== 'hit') { const k = Math.min(1, 5 * dt), nx = d.hitDir.x + (d.hitTgt.x - d.hitDir.x) * k, ny = d.hitDir.y + (d.hitTgt.y - d.hitDir.y) * k, nl = Math.hypot(nx, ny); if (nl > 0.2) d.hitDir = { x: nx / nl, y: ny / nl }; else d.hitDir = { x: d.hitTgt.x, y: d.hitTgt.y }; }      /* 1.23: a second hit from the other side turns the jolt round over a fraction of a second (it flipped in one frame: a 0.5 yd hip pop) */      /* 1.23 (report card: 3 runners' hips jumped 0.5 yd in a frame): the jolt's direction is taken once, at the contact (it was re-aimed every frame, and flipped as the tackler went by) */
      { const mt = ev.mt && ev.mt[pl.id], cue = cH && cH.t !== d.stCt ? cH.t : mt !== undefined && mt !== d.stMt ? mt : null; if (cH) d.stCt = cH.t; if (mt !== undefined) d.stMt = mt;      /* 1.7: a runner hit (CONTACT) or slipping a tackle (MISSED_TACKLE) stumbles: arms out, chest pitched, then catches himself */
        if (cue !== null && pl.id === carrierId && (d.st0 === undefined || state.t - d.st0 > 1.2)) d.st0 = cue;
        d.stT = d.st0 !== undefined && live && pl.id === carrierId && pl.act !== 'down' && state.t - d.st0 < 0.95 ? 0.25 + (state.t - d.st0) * 1.05 : null;
        d.ovRole = d.stT !== null ? 'stumU' : null; d.ovT = d.stT;
        const jk = ev.jk && ev.jk[pl.id];      /* 1.7 (owner: a real juke step): sell the fake with the shoulders and arms, then cut (capture 78_20 / 78_21, the side from the juke's direction against his facing) */
        d.spinT = null; d.stiff = null; d.jkFull = null;
        if (jk && live && pl.id === carrierId && pl.act !== 'down') { const ej = state.t - jk.t;
          if (jk.move === 'spin' && MOD.mark.spin && ej < L3D_MOVES.SPIN_T) d.spinT = MOD.mark.spin.dur * L3D_MOVES.SPIN_A + ej * (MOD.mark.spin.dur * (L3D_MOVES.SPIN_B - L3D_MOVES.SPIN_A) / L3D_MOVES.SPIN_T);      /* lab v0.88 SPIN: the spin clip's turn, squeezed into the sim's 0.35 s plus a little */
          else if (jk.move === 'stiff' && ej < L3D_MOVES.STIFF_T && jk.at !== null && bodies[jk.at]) d.stiff = { at: jk.at };      /* STIFF ARM: his free arm shoots out at the man (handReach) */
          else if (jk.move !== 'spin' && jk.move !== 'stiff' && ej < 0.7) { const th = -d.yaw, left = jk.dir * Math.cos(th) > 0, pT = jk.plantT;
            if (pT && ej < pT + L3D_MOVES.CUT_T) d.jkFull = { role: left ? 'jkL' : 'jkR', time: ej < pT ? L3D_MOVES.PLANT_A + ej / pT * (L3D_MOVES.PLANT_B - L3D_MOVES.PLANT_A) : L3D_MOVES.PLANT_B + (ej - pT) / L3D_MOVES.CUT_T * (L3D_MOVES.CUT_B - L3D_MOVES.PLANT_B) };      /* lab v0.90 (#280): the whole body, legs too: the plant foot goes down over the sim's plant beat, then the push off and the cut */
            else { d.ovRole = left ? 'jkLU' : 'jkRU'; d.ovT = 0.2 + ej * 1.7; } } } }
      const hT2 = pl.act === 'hit' ? 1 : cK; d.hitK = (d.hitK || 0) + (hT2 - (d.hitK || 0)) * Math.min(1, (hT2 > 0 ? 14 : 2.5) * dt);
      if (pl.act === 'hit' && pl.hitBy !== undefined && byId[pl.hitBy]) { const h = byId[pl.hitBy], hx = pl.x - h.x, hy = pl.y - h.y, hl = Math.hypot(hx, hy) || 1, o = d.hitDir, k = o && d.hitK > 0.05 ? Math.min(1, 4 * dt) : 1, nx = o ? o.x + (hx / hl - o.x) * k : hx / hl, ny = o ? o.y + (hy / hl - o.y) * k : hy / hl, nl = Math.hypot(nx, ny) || 1; d.hitDir = { x: nx / nl, y: ny / nl }; }      /* 1.23: and turns slowly while he is being hit */
      if (d.hitK > 0.02 && d.hitDir && d.fallDir === undefined && !d.rag) {
        const wx = d.hitDir.x, wy = -d.hitDir.y, c = Math.cos(-d.yaw), s2 = Math.sin(-d.yaw), lx2 = wx * c - wy * s2, ly2 = wx * s2 + wy * c;      /* the push, in his own frame (x forward, y to his left) */
        d.body.rotation.y += lx2 * 0.38 * d.hitK; d.body.rotation.x += -ly2 * 0.32 * d.hitK;
        d.hitOff = 0.45 * d.hitK;
      } else d.hitOff = 0;
      if (d.fall > 0.3) { J.shL = J.shR = -2.4; J.elL = J.elR = -0.3; J.c = 0.95; J.thL = J.thR = 0.1; J.knL = J.knR = 0.2; }
      if (!d.model && !(pl.pos === 'QB' && ev.throwT !== null && t - ev.throwT < 0.45)) setJoints(b, J, dt);
      /* where he looks */
      let lx = null, ly = null;
      if (pl.pos === 'QB' && pl.side === 'off' && look && state.ball.state === 'held' && state.phase !== 'dead') { lx = look.x; ly = look.y; }
      else if (pl.side === 'def' && pl.cov && state.phase !== 'dead') {
        if (pl.cov.type === 'man' && state.targets[pl.cov.r] && byId[state.targets[pl.cov.r]] && !ballAir) { const m = byId[state.targets[pl.cov.r]]; lx = m.x; ly = m.y; }
        else if (pl.cov.type !== 'rush') { if (ballAir || state.ball.state === 'carried') { lx = state.ball.x; ly = state.ball.y; } else if (qb) { lx = qb.x; ly = qb.y; } }
      }
      if (ballAir && pl === tgt) { lx = state.ball.x; ly = state.ball.y; }
      if (ballAir && pl === qb) { lx = state.ball.x; ly = state.ball.y; }      /* 0.91: the passer watches his throw */
      const qbOwn = pl.pos === 'QB' && pl.side === 'off' && state.ball.state === 'held' && ((opt.holding && opt.holding.target !== undefined && opt.holding.target !== null) || (state.phase === 'pre' && opt.eyes !== null && opt.eyes !== undefined));
      if (pl.look !== undefined && !qbOwn) {      /* v0.45: p.look from the sim (an id, a spot, or null = straight ahead); a scheme 3 lock the sim has not seen yet still wins for the QB */
        const L = pl.look; if (L === null) { lx = null; } else if (typeof L === 'string') { const o = byId[L]; if (o) { lx = o.x; ly = o.y; } } else if (typeof L === 'object') { lx = L.x; ly = L.y; }
      }
      if (ballAir && pl === qb) { lx = state.ball.x; ly = state.ball.y; }      /* (after the sim's look, which goes blank at the release) */
      if (lx === null && pl.look === undefined && pl.id !== carrierId && !(pl.pos === 'QB' && pl.side === 'off' && state.ball.state === 'held' && state.phase === 'live')) {      /* 1.6: nobody stares at nothing: with no other target he watches the ball (or the man carrying it) */
        const cr = carrierId && byId[carrierId]; if (cr) { lx = cr.x; ly = cr.y; } else { lx = state.ball.x; ly = state.ball.y; } if (Math.hypot(lx - pl.x, ly - pl.y) < 1.2) lx = null; }
      if (!d.sac || realNow() > d.sac.t) d.sac = { t: realNow() + 900 + Math.random() * 2200, y: (Math.random() - 0.5) * (state.phase === 'live' ? 0.2 : 0.45) };      /* 1.6: small glances: a new eye offset every 1-3 s (more between plays), as people never hold their head dead still */
      let hy = 0; if (lx !== null) hy = Math.max(-1.35, Math.min(1.35, angDiff(-Math.atan2(ly - pl.y, lx - pl.x), d.yaw) + d.sac.y));
      d.headYaw += (hy - d.headYaw) * Math.min(1, 14 * dt);
      if (d.model) {
        let want = null; const M2 = MOD.mark, T0 = state.t, rt = realNow() / 1000, slow = sp < 1.2;
        if (pl.pos === 'QB' && pl.side === 'off' && M2.pass) {
          if (state.ball.state === 'held') { d.cocked = (d.cockT || 0) > 0.2; if (!(opt.holding && opt.holding.target !== undefined && opt.holding.target !== null)) d.cockT = 0; }      /* 0.92: cocked = the arm has been back long enough to be seen */
          if (ev.throwT !== null && ev.throwD === undefined) { ev.throwD = ev.batT !== null && ev.batT !== undefined && Math.abs(ev.batT - ev.throwT) < 0.1 ? 0.04 : d.cocked ? 0.12 : L3D_WINDUP;      /* 1.3: batted at the line as it leaves: no windup on screen, or the ball sat in his hand while the rusher went up for it */
            ev.thrRole = !d.cocked && M2.qthrow ? 'qthrow' : 'pass'; }      /* 1.0: the owner's quick 'qb - Throw' unless the arm is already cocked in the long clip */      /* 0.92: the sim lets go the instant the button goes; on screen he winds up first and the ball leaves his hand at the end of it */
          if (ev.throwT !== null && sinceThrow < 1.5 + ev.throwD && (sinceThrow < 0.7 || slow)) want = { role: ev.thrRole || 'pass', time: M2[ev.thrRole || 'pass'].rel - ev.throwD + (sinceThrow < 0.7 ? sinceThrow : 0.7 + (sinceThrow - 0.7) * 0.8) };      /* the throw: windup, release, then the whole follow-through (0.91: it stopped short and he froze) */
          else if (pl.pump && typeof pl.pump.k === 'number') want = { role: 'pass', time: M2.pass.cock + Math.sin(pl.pump.k * Math.PI) * 0.22 };
          else if (opt.holding && opt.holding.target !== undefined && opt.holding.target !== null && state.ball.state === 'held') { want = { role: 'pass', time: M2.pass.cock }; d.cockT = (d.cockT || 0) + dt; }      /* cocked while you hold the button */
          else if (state.ball.state === 'held' && slow && !state.run) want = { role: 'pass', time: 0.6 };      /* ball up at the chest, ready */
        }
        if (state.phase === 'pre' && d.wOff && d.wOff.hud && M2.dready && hashOf(String(pl.id) + 'hk') % 2 && Math.hypot(d.wOff.vx, d.wOff.vy) < 0.5) want = { role: 'dready', time: pl.side === 'off' ? 0.22 : 0.5 };      /* in the huddle, most lean in, hands on knees */
        if ((state.phase === 'pre' && !d.wOff) && (pl.pos === 'OL' || pl.pos === 'DL' || pl.pos === 'TE') && M2.stance) want = { role: M2.stanceM && hashOf(String(pl.id) + 'h') % 2 ? 'stanceM' : 'stance', time: 2.15 };      /* either hand down */      /* down in the stance (the clip's last held frame) */
        if (pl.id === ev.centerId && M2.snap) { if ((state.phase === 'pre' && !d.wOff)) want = M2.stance ? { role: 'stance', time: 2.15 } : { role: 'snap', time: 2.0 }; else      /* 0.7: the center in the wide three-point stance, his hand on the ball */ if (live && T0 < 0.35) want = { role: 'snap', time: 2.0 + T0 * 3 }; }      /* the center bent over the ball; at the snap he comes up out of it ('Picking Up', played fast) */
        if ((state.phase === 'pre' && !d.wOff) && pl.side === 'off' && pl.pos === 'WR' && M2.stance) want = { role: M2.stanceM && hashOf(String(pl.id) + 'h') % 2 ? 'stanceM' : 'stance', time: 1.12 };      /* 0.7: receivers leaning forward, ready to go */
        if ((state.phase === 'pre' && !d.wOff) && pl.side === 'off' && pl.pos === 'RB' && M2.dready) want = { role: 'dready', time: 0.05 };      /* 0.7: the RB in a two-point stance */
        if ((state.phase === 'pre' && !d.wOff) && pl.side === 'off' && pl.pos === 'QB' && M2.dready) want = { role: 'dready', time: 0.4 };      /* the QB in the shotgun: knees bent, hands out for the snap */
        if (pl.side === 'def' && (pl.pos === 'LB' || pl.pos === 'DB') && M2.dready && ((state.phase === 'pre' && !d.wOff) || (live && sp < 0.4 && Math.abs(d.yawR || 0) < 1.8))) want = { role: 'dready', time: 0.3 + (hashOf(String(pl.id)) % 5) * 0.05 };      /* the defender's ready crouch, held still (owner: the looping clip danced around too much) */
        if (M2.juke && pl.act === 'juke') { if (d.jk0 === undefined) d.jk0 = T0; want = { role: 'juke', time: 0.1 + (T0 - d.jk0) * 1.6 }; } else d.jk0 = undefined;
        /* ---- L3D 1.0: the owner's second batch of clips ---- */
        if (live && !state.run && pl.side === 'off' && pl.pos === 'OL' && pl.id !== ev.centerId && M2.kick && T0 < 0.75 && qb) want = { role: pl.y < qb.y ? 'kick' : 'kickM', time: T0 * 1.1 };      /* pass set: the kick step out to his side (the left side flipped) */
        if (live && pl.side === 'def' && (pl.pos === 'DB' || pl.pos === 'LB') && M2.plant && sp > 2.2 && pl.vx !== undefined) {      /* a defender planting and breaking on a cut */
          const h = Math.atan2(pl.vy, pl.vx); if (d.ph === undefined) d.ph = h;
          const turn = angDiff(h, d.ph); if (Math.abs(turn) > 1.1 && !(d.plant0 && rt - d.plant0 < 1.2)) { d.plant0 = rt; d.plantM = turn > 0; }
          d.ph += angDiff(h, d.ph) * Math.min(1, 5 * dt);
        } else d.ph = undefined;
        if (d.plant0 && rt - d.plant0 < 0.55 && M2.plant && live) want = { role: d.plantM ? 'plantM' : 'plant', time: 0.15 + (rt - d.plant0) * 1.2 };
        const dv = ev.dives && ev.dives[pl.id];
        if (dv && dv.stay && !live && pl.btw && pl.btw !== 'down' && rt - dv.t > (M2.fallF ? (M2.fallF.dur - 0.05) / L3D_LUNGE.FALL : 0)) { dv.stay = false; dv.t = rt - (M2.fallF ? (M2.fallF.dur - 0.05) / L3D_LUNGE.FALL : 0); }      /* 1.41 (#396): the engine has him walking to the next play: a man who stayed down after a lunge gets up now, at the usual pace */
        const LG = dv && dv.kind === 'lunge' && M2.fallF && M2.upF && L3D_MOCAP_UP, lgF = LG ? (M2.fallF.dur - 0.05) / L3D_LUNGE.FALL : 0, lgU = LG ? (M2.upF.dur - L3D_LUNGE.UP_FROM) / L3D_LUNGE.UP : 0;      /* 1.8 (owner's film 10:53: "falling down and then freezing"): down and back up in about 2.6 s, not 4.4 */
        if (LG && (rt - dv.t < lgF + lgU || (dv.stay && !live))) {      /* 1.7 (owner's film 08:20: "the pursuing defenders slide along the ground ... and they are in the air when they fall"): a missed tackle or a trip is a lunge onto the hands and chest (capture 90_16), not the goalkeeper's dive, which kept the hips at standing height; then the face-down get-up (77_16). He stays where he landed: see the pin below */
          const e2 = rt - dv.t;
          if (e2 < lgF) want = { role: 'fallF', time: e2 * L3D_LUNGE.FALL };
          else if (dv.stay && !live) want = { role: 'upF', time: Math.min(M2.upF.dur - 0.05, (e2 - lgF) * 0.3) };      /* down on the ground after the whistle: stirs and slowly gets up */
          else want = { role: 'upF', time: Math.min(M2.upF.dur - 0.05, L3D_LUNGE.UP_FROM + (e2 - lgF) * L3D_LUNGE.UP) };
          if (e2 > (live ? 0.3 : 0.08) && !d.pin) d.pin = d.lastDrawn && d.lastDrawn.st === state ? { x: d.lastDrawn.x, y: d.lastDrawn.y } : { x: pl.x, y: pl.y };
          if (dv.rid !== undefined && bodies[dv.rid] && e2 < lgF + L3D_TKLAND.T_AFTER) {      /* 1.28 (NFL clips: the tackler lands on the runner, the two in a tangle): he faces the runner's hips, and while he falls his spot eases to where his chest lands across them */
            const rd = bodies[dv.rid].userData, rp = rd.lastDrawn, ho = rd.hipOff || { x: 0, y: 0 };
            if (rp) { const hx = rp.x + ho.x, hy = rp.y + ho.y, me = d.lastDrawn || { x: pl.x, y: pl.y }; let ux = me.x - hx, uy = me.y - hy; const ul = Math.hypot(ux, uy);
              if (ul > 0.05) { ux /= ul; uy /= ul; if (dv.tkU === undefined) dv.tkU = { x: ux, y: uy }; ux = dv.tkU.x; uy = dv.tkU.y;
                d.tkFace = { a: -Math.atan2(-uy, -ux), t: realNow() };
                if (d.pin) { const gx = hx + ux * L3D_TKLAND.REACH - d.pin.x, gy = hy + uy * L3D_TKLAND.REACH - d.pin.y, gl = Math.hypot(gx, gy), mv = Math.min(gl, L3D_TKLAND.V * dt); if (gl > 1e-3 && gl < L3D_TKLAND.MAX) d.pin = { x: d.pin.x + gx / gl * mv, y: d.pin.y + gy / gl * mv }; } } } }
                /* where he hit the grass. 1.9 (owner's film 13:32:23, "defender sliding on ground after tackle"): after the whistle he is pinned almost at once, at the spot where he is DRAWN, so the drift and the wrap pull can't slide him along the grass */
        } else if (dv && M2.dive && !LG && (rt - dv.t < 2.2 || (dv.stay && !live))) {      /* 1.3: on a loose ball he stays down on it */      /* a dive at a ball just out of reach (overthrown or low), or the defender breaking it up */
          if (d.dvM === undefined) { const B2 = dv.at || state.ball, a = Math.atan2(B2.y - pl.y, B2.x - pl.x) - Math.atan2(Math.sin(-d.yaw), Math.cos(-d.yaw)); d.dvM = (Math.sin(a) > 0) !== (MOD.diveDir > 0); }
          want = { role: d.dvM ? 'diveM' : 'dive', time: Math.min(MOD.mark.dive.dur - 0.05, 0.45 + (rt - dv.t) * 1.0) };
          if (!live && dv.stay && dv.at) { const w4 = -Math.atan2(dv.at.y - pl.y, dv.at.x - pl.x); d.yaw += angDiff(w4, d.yaw) * Math.min(1, 12 * dt); b.rotation.z = d.yaw; }      /* 1.3: after the whistle, a man going after a loose ball turns to it */
        } else if (dv && M2.dive && !LG && M2.upB && L3D_MOCAP_UP && !(dv.stay && !live) && rt - dv.t < 2.2 + (M2.upB.dur - 1.35) / 1.15) {      /* 1.7: after a dive or a sprawl he gets up off the grass (motion capture) instead of blending straight from lying to standing */
          want = { role: 'upB', time: Math.min(M2.upB.dur - 0.05, 1.35 + (rt - dv.t - 2.2) * 1.15) };
        } else { d.dvM = undefined; if (d.pin && !d.pinOff) d.pinOff = { t0: realNow() }; }
        if (state.phase === 'dead' && ev.cheer && ev.cheer[pl.id] !== undefined && M2.cheer && eW > 0.5) { const r3 = ['cheer', 'cheer1', 'cheer2'][ev.cheer[pl.id]], C2 = M2[r3] || M2.cheer; want = { role: M2[r3] ? r3 : 'cheer', time: (eW - 0.5) % Math.max(0.5, C2.dur - 0.05) }; }      /* a touchdown: the scorer and the men near him celebrate */
        else if (state.phase === 'dead' && ev.pointer === pl.id && M2.point && eW > 0.9 && eW < 0.9 + M2.point.dur) want = { role: 'point', time: eW - 0.9 };      /* moving the chains: a teammate points downfield */
        let wantUp = null;
        { /* 1.7 (owner: "make receivers catch with 2 hands instead of 1, usually" / "make blockers arms not go through each other"): where the hands go, set here, drawn by handReach() */
          d.reachK = null; d.gndBall = false;
          if (window.__forceHips === pl.id) d.reachK = 'hips';      /* test hook (pictures) */
          if (L3D_DRIFT.ON && state.phase === 'pre' && d.wOff && d.wOff.hip && !d.wOff.hud) d.reachK = 'hips';      /* 1.29: some walk back (or stand in a loose huddle) with hands on hips */
          const LT = evLab() && evLab().lastThrow, deepB = L3D_RUNCATCH.ON && LT && LT.x - state.los > L3D_RUNCATCH.DEEP;      /* 1.14: a deep ball */
          if (L3D_GROUND_HAND && state.phase === 'pre' && !d.wOff && pl.side === 'off' && (pl.pos === 'OL' || pl.pos === 'TE') || (L3D_GROUND_HAND && state.phase === 'pre' && !d.wOff && pl.pos === 'DL')) { d.reachK = 'ground'; d.gndBall = pl.id === ev.centerId; }
          if (live && ballAir && (ev.throwTo === pl.id || pl.act === 'catch') && (Math.hypot(state.ball.x - pl.x, state.ball.y - pl.y) < (deepB ? L3D_RUNCATCH.YD : 6) || (ev.throwFl && state.t - ev.throwT > ev.throwFl - (deepB ? L3D_RUNCATCH.T : 0.55))) && (!L3D_JUMPCATCH || hashOf(String(pl.id) + (ev.throwT || 0)) % 12)) d.reachK = 'ball';      /* both hands to the ball for its last half second, or its last 6 yd (about 1 in 12 keeps the clip's one-hand reach) */
          if (d.catch0 !== undefined && T0 - d.catch0 < 0.22 && pl.id === carrierId && d.reachK0 === 'ball') d.reachK = 'ball';      /* and on it as it arrives */
          if (L3D_QBCARRY.ON && !d.reachK && live && pl.pos === 'QB' && pl.side === 'off' && state.ball.state === 'held' && !state.run && (ev.throwT === null || ev.throwT === undefined) && pl.act !== 'pump' && pl.act !== 'throw' && !(state.qb && state.t < state.qb.pump) && (d.rsF !== undefined ? d.rsF : sp) < L3D_QBCARRY.MAX_SP) d.reachK = 'carry';      /* 1.25 (film study: the QB carried the ball low at his hip in one hand on every drop): both hands on it, high at the chest, until the throw starts or he runs */
          d.rcDef = pl.side === 'def'; d.pid = pl.id;      /* 1.9: which hands go inside (see handReach 'chest') */
          if (blocking) { let ob = null, bd2 = 1.6; state.players.forEach(function (o) { if (o.side !== pl.side) { const dd = Math.hypot(o.x - pl.x, o.y - pl.y); if (dd < bd2 && Math.cos(Math.atan2(o.y - pl.y, o.x - pl.x) + d.yaw) > 0.3) { bd2 = dd; ob = o; } } }); if (ob && bodies[ob.id]) { d.reachK = 'chest'; d.reachOpp = ob.id; } }      /* hands on the chest of the man in front of him */
          if (d.stiff) { d.reachK = 'stiff'; d.reachOpp = d.stiff.at; }
          { const c = live && ev.ctr && ev.ctr[pl.id], u = c ? (state.t - c.t) / L3D_RUSHMV.T : 9;      /* 1.8 (#248): the counter move with his hands: swim or rip (speed), a two-hand punch (power) */
            if (c && u >= 0 && u < 1) { let ob = d.reachK === 'chest' ? state.players.find(function (o) { return o.id === d.reachOpp; }) : null;
              if (!ob) { let bd3 = 2.2; state.players.forEach(function (o) { if (o.side !== pl.side) { const dd = Math.hypot(o.x - pl.x, o.y - pl.y); if (dd < bd3) { bd3 = dd; ob = o; } } }); }
              if (ob && bodies[ob.id]) { d.reachK = c.move === 'power' ? 'punch' : hashOf(String(pl.id) + c.t) % 2 ? 'swim' : 'rip'; d.reachOpp = ob.id; d.ctrU = u; } } }
          if (d.reachK) d.reachK0 = d.reachK; }
        if (pl.act === 'catch') {
          if (d.catch0 === undefined) { d.catch0 = T0; d.catchHi = L3D_JUMPCATCH && state.ball.height > 2.9 && ballAir; }      /* 1.9 (owner 14:46: "pass at helmet is good. just raise his hands to catch. not jump and reach up"): no jumping catch clip; his hands go up to the ball (handReach) with the hands-out layer. (catch0 was often set while the ball was still high in its arc, so most catches jumped) */      /* only a ball arriving above his head gets the jumping catch */
          if (pl.side === 'off' && M2.catch && d.catchHi) want = { role: 'catch', time: M2.catch.catchT - 0.4 + (T0 - d.catch0) };
          else if (pl.side === 'off' && MOD.up) wantUp = { time: 0.62 };      /* hands out in front, still running */
          else if (pl.side === 'def' && M2.intercept) want = { role: 'intercept', time: M2.intercept.reach - 0.4 + (T0 - d.catch0) };
          else if (MOD.up) wantUp = { time: 0.62 };      /* a defender playing the ball: hands out too */
        } else if (d.catch0 !== undefined && T0 - d.catch0 < 0.75 && live && pl.side === 'off' && pl.id === carrierId) { if (d.catchHi && M2.catch) want = { role: 'catch', time: M2.catch.catchT - 0.4 + (T0 - d.catch0) }; else if (MOD.up && T0 - d.catch0 < 0.3) wantUp = { time: 0.62 }; }      /* finish the catch, then tuck */
        else d.catch0 = undefined;
        /* the beaten defender: after a completion, the man nearest the catch throws up his hands (the 'Defender' clip) */
        if (M2.cover && state.phase === 'dead' && state.outcome === 'COMPLETE' && pl.side === 'def' && ev.beaten === pl.id) { if (d.bt0 === undefined) d.bt0 = realNow(); want = { role: 'cover', time: 0.3 + (realNow() - d.bt0) / 1000 }; } else d.bt0 = undefined;
        if (L3D_TACKLE_CLIP && M2.tackle && state.phase === 'dead' && pl.act === 'tackle') { if (d.tk0 === undefined) d.tk0 = realNow(); want = { role: 'tackle', time: 0.7 + (realNow() - d.tk0) / 1000 }; } else d.tk0 = undefined;
        /* 1.8 (owner: "still the push motion and then freeze at the tackle. just take out the push motion"): no push clip at the tackle; his legs walk or stand by how he really moves, his arms wrap */
        if (state.phase === 'dead' && ev.pile && downed && pl.side !== downed.side && pl.act !== 'tackle' && !d.pin && eW < 0.9 && Math.hypot(downed.x - pl.x, downed.y - pl.y) < 2.2 && M2.block) {      /* the rest of the pile: close in and lean on it */
          if (L3D_PILE_PUSH) want = { role: hashOf(String(pl.id) + 'b') % 2 && M2.blockM ? 'blockM' : 'block', time: 0.7 + (hashOf(String(pl.id)) % 6) / 10 };      /* 1.9 (owner 15:23: "3 defenders doing the push animation after the tackle"): off; they close in on foot */
          const w2 = -Math.atan2(downed.y - pl.y, downed.x - pl.x); d.yaw += angDiff(w2, d.yaw) * Math.min(1, 6 * dt); b.rotation.z = d.yaw;
          d.pileK = Math.min(1, (d.pileK || 0) + dt * 2.5); const ox = d.lastDrawn ? d.lastDrawn.x + d.sep.x : pl.x, oy = d.lastDrawn ? d.lastDrawn.y + d.sep.y : pl.y, dx = downed.x - ox, dy = downed.y - oy, dd = Math.hypot(dx, dy) || 1, k3 = Math.max(0, dd - 0.9) * 0.6 * d.pileK;
          b.position.copy(V(ox + dx / dd * k3, oy + dy / dd * k3, 0));      /* 1.9: from where he is drawn, as above */
        } else d.pileK = 0;      /* the tackler's arms wrap forward */
        let touching = false; if (live && kind === 'block') state.players.forEach(function (o) { if (o.side !== pl.side && Math.hypot(o.x - pl.x, o.y - pl.y) < 1.15) touching = true; });      /* owner: no pushing until he is actually on his man */
        if (M2.block && live && kind === 'block' && touching && !want) want = { role: M2.blockM && hashOf(String(pl.id) + 'b') % 2 ? 'blockM' : 'block', time: blockTime(d, dt, M2.block.dur, (hashOf(String(pl.id)) % 20) / 10) };      /* 1.4: the push steps as fast as he actually moves (a stalemate strains with small steps; it was marching in place) */      /* the drive block ('Pushing') */
        if (state.phase === 'dead' && pl.act === 'down' && !d.rag && (M2.roll || (M2.down && M2.getup))) {      /* the tackled runner goes down and pops back up: a forward roll, or knocked back and getting up (picked at random each play) */
          if (d.dn0 === undefined) { d.dn0 = realNow(); d.dnKind = ev.pile && M2.down ? 'pile' : 'back'; d.dnHold = 0.9 + rnd(11) * 0.7;
            if (d.dnKind === 'back' && M2.fallF && M2.upF && L3D_MOCAP_UP) {      /* 1.7: brought down from behind: he goes down forward, onto his hands and chest (capture 90_16), and gets up from there (77_16) */
              let tk = null, bd = 3; state.players.forEach(function (o) { if (o.side !== pl.side && o.act === 'tackle') { const dd = Math.hypot(o.x - pl.x, o.y - pl.y); if (dd < bd) { bd = dd; tk = o; } } });
              if (tk) { const ux = pl.x - tk.x, uy = pl.y - tk.y, ul = Math.hypot(ux, uy) || 1; if ((ux * Math.cos(-d.yaw) + uy * Math.sin(-d.yaw)) / ul > 0.35) d.dnKind = 'front'; }
              if (d.jmp && realNow() - d.jmp.t0 < 300 && (d.jmp.dx * Math.cos(-d.yaw) + d.jmp.dy * Math.sin(-d.yaw)) > 0.2) d.dnKind = 'front'; } }      /* lab v0.83: the sim had him fall forward at the whistle: go down forward */      /* 0.6 (owner: 'too hurried... usually just get up'): no roll; down, a moment on the ground, then an ordinary get-up */
          if (pl.btw && pl.btw !== 'down') d.dnX = (d.dnX || 0) + dt * L3D_BETWEEN.UP_HURRY;      /* 1.41 (#396): the engine has him up and walking: his get-up runs faster, so he isn't dragged along the grass */
          const e = (realNow() - d.dn0) / 1000 + (d.dnX || 0);
          if (d.dnKind === 'pile' && M2.upB && L3D_MOCAP_UP) want = e < 0.95 ? { role: 'down', time: 0.6 + e * 1.15 } : { role: 'upB', time: Math.min(M2.upB.dur - 0.05, (e - 0.95) * 0.8) };      /* 1.7: under the pile: lying there moving (capture), up after about 2 s */
          else if (d.dnKind === 'pile') want = e < 2.4 || !M2.getup ? { role: 'down', time: Math.min(1.75, 0.6 + e * 1.15) + Math.sin(e * 2.3) * 0.03 } : { role: 'getup', time: Math.min(M2.getup.dur - 0.05, 0.35 + (e - 2.4) * 0.9) };      /* under the pile: down, still working (a small stir), up only after 1.6 s */
          else if (d.dnKind === 'front') { const F0 = 1.15, fall = M2.fallF.dur;      /* the fall plays at 1.15x, then he lies a moment (the get-up's own lying part, still breathing) and pushes up */
            want = e * F0 < fall - 0.05 ? { role: 'fallF', time: e * F0 } : { role: 'upF', time: Math.min(M2.upF.dur - 0.05, Math.max(0, 1.4 - d.dnHold) + (e - (fall - 0.05) / F0) * 1.1) }; }
          else if (d.dnKind === 'roll') want = { role: 'roll', time: Math.min(M2.roll.dur - 0.05, 0.1 + e * 1.3) };
          else if (M2.upB && L3D_MOCAP_UP) { const UP0 = 1.4, up = M2.upB.dur;      /* 1.7: the fall (the 'Knocked Down' clip) until he lands, then real motion capture: lying there (small movements, a breath, the head lifts), then getting up the way a person does */
            want = e < 1.05 ? { role: 'down', time: 0.6 + e } : { role: 'upB', time: Math.min(up - 0.05, Math.max(0, UP0 - d.dnHold) + (e - 1.05) * 1.15) }; }
          else want = e < 0.7 + d.dnHold ? { role: 'down', time: Math.min(1.75, 0.6 + e) + (e > 1.15 ? Math.sin(e * 2.1) * 0.02 : 0) } : { role: 'getup', time: Math.min(M2.getup.dur - 0.05, 0.35 + (e - 0.7 - d.dnHold) * 0.9) };
          d.clipFallDn = true;
        } else { d.dn0 = undefined; d.dnX = 0; d.clipFallDn = false; }
        d.clipFall = !!(want && want.role === 'tackle');
        const fwdV = live ? pl.vx * Math.cos(-d.yaw) + pl.vy * Math.sin(-d.yaw) : 0;      /* 1.8: along the way he is drawn facing (his coverage facing can differ from the sim's) */
        const holdsIt = (live && pl.id === carrierId) || (!live && state.phase === 'dead' && ev.lastCarrier === pl.id && state.outcome !== 'INCOMPLETE' && state.outcome !== 'FUMBLE');
        const tuck = holdsIt && !(pl.pos === 'QB' && state.ball.state === 'held' && live && pl.act !== 'down') &&      /* 1.3: a sacked QB tucks it as he goes down (it lay out on the grass at arm's length, like a fumble) */
                    !wantUp && !(want && want.role === 'catch') && !(d.catch0 !== undefined && T0 - d.catch0 < (d.catchHi ? 0.75 : 0.4));      /* 1.9: a chest or low catch is tucked after 0.4 s (it ran 0.75 s holding it out like a lunch box) */      /* 0.7: the carrier keeps it tucked through the tackle, the fall and the get-up */
        /* 0.96 (lab v0.62): a rusher who bats the ball goes up with both hands; the tackler from the moment of contact (state.contact), not only at the whistle */
        if ((pl.act === 'bat' || (ev.tipBy === pl.id && realNow() - ev.tipT < 600)) && MOD.up) { wantUp = { time: 0.62 }; if (d.bat0 === undefined) d.bat0 = realNow(); const e3 = (realNow() - d.bat0) / 1000;      /* real time: a tip ends the play and stops the sim clock */ b.position.z += Math.max(0, Math.sin(Math.min(1, e3 / 0.45) * Math.PI)) * 0.35; } else d.bat0 = undefined;
        const CT = state.contact;
        d.wrapR = state.phase === 'dead' && pl.act === 'tackle' && d.wrapTo && !want && ev.deadAt && realNow() - ev.deadAt < 1100 ? d.wrapTo.id : null;      /* he lets go a moment after the whistle */ d.wrapSg = hashOf(String(pl.id) + 'w') % 2 ? 1 : -1;
        const holdR = live && pl.act === 'tackle' && pl.side !== (byId[carrierId] || {}).side ? byId[carrierId] : null;      /* 0.99 (lab v0.65): a tackle is a hold now; every man holding the runner stays wrapped on him */
        if (live && ((CT && CT.by === pl.id && byId[CT.runner] && T0 - CT.t < 0.6) || holdR) && !want) {
          const r = holdR || byId[CT.runner], w3 = -Math.atan2(r.y - pl.y, r.x - pl.x); d.yaw += angDiff(w3, d.yaw) * Math.min(1, 12 * dt); b.rotation.z = d.yaw;
          /* 1.8: no push clip: his legs run, walk or stand with his real motion (and stay low), the arms wrap (armWrap) */
          d.wrapR = r.id;
        }
        if (pl === qb && live && !state.run) {      /* 1.1: the hitch at the top of the drop (lab v0.67: 'drop' ends, he sets): a short step up into the pocket */
          if (state !== lastState) d.hitch0 = undefined;
          if (d.lastAct === 'drop' && pl.act !== 'drop') d.hitch0 = T0;
          if (d.hitch0 !== undefined && T0 - d.hitch0 < 0.4) { const e4 = (T0 - d.hitch0) / 0.4, k4 = Math.sin(e4 * Math.PI), f4 = pl.face !== undefined ? pl.face : 0; b.position.x += Math.cos(f4) * 0.28 * k4; b.position.y += -Math.sin(f4) * 0.28 * k4; if (d.body && !d.rag && d.fallDir === undefined) d.body.rotation.y += 0.12 * k4; }
        }
        d.lastAct = pl.act;
        if (d.hitOff && d.hitDir) { b.position.x += d.hitDir.x * d.hitOff; b.position.y += -d.hitDir.y * d.hitOff; }
        { const P = b.position, C = L3D_CONT;      /* 1.9 (owner's film 12:18:47, "defenders still teleporting to new locations. insure continuity"): whatever moved him this frame (the sim, the spacing, a glide, the pile), his drawn body never moves faster than C.V yd/s; the rest is made up over the next frames (C.TAU) */
          if (C.ON && d.cgS === state && d.cgP && dt > 0 && dt < 0.2) { const dec = Math.exp(-dt / C.TAU); let nx = P.x + (d.cg ? d.cg.x * dec : 0), ny = P.y + (d.cg ? d.cg.y * dec : 0); const mx = nx - d.cgP.x, my = ny - d.cgP.y, ml = Math.hypot(mx, my), lim = C.V * dt;
            if (ml > lim) { const k = lim / ml; nx = d.cgP.x + mx * k; ny = d.cgP.y + my * k; }
            d.cg = { x: nx - P.x, y: ny - P.y }; if (Math.hypot(d.cg.x, d.cg.y) > C.MAX) d.cg = null; else { P.x = nx; P.y = ny; } } else d.cg = null;
          if (d.cgP && d.cgS === state && dt > 0 && dt < 0.2) { const mvx = P.x - d.cgP.x, mvy = P.y - d.cgP.y, vf = Math.hypot(mvx, mvy) / dt; d.rsF = (d.rsF || 0) + (vf - (d.rsF || 0)) * Math.min(1, 8 * dt);
            if (d.rsF > (d.rs || 0)) d.rs = d.rsF;
            if (L3D_FLAGS.ON && state.phase !== 'pre') flagCheck(pl, d, state, Math.hypot(mvx, mvy), dt, live);      /* 1.9 (owner 15:23: "people have to stop just sliding around"): the legs go by how fast he really moves on screen, glides included */
            if (!live && d.rsF > L3D_CUT.V && !d.pin && !(d.fall > 0.05)) { const my = Math.atan2(mvy, mvx); if (Math.abs(angDiff(my, d.yaw || 0)) > L3D_CUT.ANG) { d.yaw += angDiff(my, d.yaw) * Math.min(1, L3D_CUT.TURN * dt); b.rotation.z = d.yaw; } } }      /* moving fast with his back to where he goes (after the whistle, walking in): he turns and goes, no backward slide */
          d.cgP = { x: P.x, y: P.y }; d.cgS = state; }
        if (d.spinT !== null && d.spinT !== undefined && M2.spin) want = { role: 'spin', time: d.spinT };
        if (d.jkFull && M2[d.jkFull.role]) want = d.jkFull;
        if (dbgPose && (!dbgPose.id || dbgPose.id === pl.id)) { if (dbgPose.ov) { d.ovRole = dbgPose.ov; d.ovT = dbgPose.time; } else want = { role: dbgPose.role, time: dbgPose.time }; }      /* test hook: V3D.pose({role, time, id}) shows one clip frame */
        modelStep(b, Math.max(live || d.dv || d.wOff ? d.rs : 0, Math.abs(d.yawR || 0) > 1.8 && !want ? 0.7 : 0), dt, back, want, wantUp, { fwd: fwdV, lat: lat, def: pl.side === 'def' && (pl.pos === 'DB' || pl.pos === 'LB'), tuck: tuck, qb: pl === qb, scr: pl === qb && live && state.ball.state === 'held' });
        if (b.userData.pp) { syncPlayer(b); life(b, dt, hashOf(String(pl.id))); lean(b, dt); if (L3D_LOW.ON) crouch(b, dt, lowFor(pl, d, want, live, carrierId, blocking, state)); if (L3D_STRIDE.ON) legStraight(b, dt, !want && !blocking && !d.wrapR && !d.dv && !d.pin && !(d.fall > 0.1)); groundLock(b, dt); footLock(b, dt); armWrap(b, dt); if (!d.wrapR) handReach(b, dt); }      /* 0.8: the player model takes the pose; 1.4: never through the grass */
      }
      else { d.head.rotation.z = d.headYaw * 0.75; d.torso.rotation.z = (pl.pos === 'QB' ? d.headYaw * 0.3 : 0) + d.j.tw; }
      d.qbLook = pl.pos === 'QB' && pl.side === 'off' ? { x: lx, y: ly } : null;
    });
    if (set.quality === 'HIGH' && set.refs !== false) { drawOfficials(state, dt, seen); drawSideline(state, dt, seen, opt); }
    drawChains(state, opt);
    if (noWalk && !evSrc && state.phase === 'pre') noWalk = false;      /* the new play has been drawn once on its spots */
    for (const id in bodies) if (!seen[id]) { scene.remove(bodies[id]); if (bodies[id].userData.dispose) bodies[id].userData.dispose(); delete bodies[id]; }
    return { byId: byId, qb: qb, look: look };
  }
  const tmpV = new T.Vector3(), fq = new T.Quaternion(), fq2 = new T.Quaternion(), fAx = new T.Vector3();
  function updateMarks(state, opt, info) {
    const byId = info.byId, qb = info.qb;
    M.los.position.copy(V(state.los, FW / 2, 0.02));
    const lab = LAB(), fdX = opt.fdX !== undefined && opt.fdX !== null ? opt.fdX : (lab && lab.mode !== 'game' ? state.los + 10 : null);      /* the Training Room has no down and distance: it shows the line 10 yards on, TV style */
    const fd = fdX !== null && fdX < 109.5; M.fd.visible = fd; if (state.phase !== 'dead') fdNow = { st: state, x: fd ? fdX : null }; if (fd) M.fd.position.copy(V(fdX, FW / 2, 0.02));
    /* routes: dashed before the snap, fading during the play */
    const keep = {};
    if (opt.showRoutes && state.phase !== 'dead') state.targets.forEach(function (id, i) {
      const r = byId[id]; if (!r || !r.route) return;
      const bs = state.ball.state, live = state.phase === 'live';
      if (L3D_ROUTES.ON && live && bs !== 'held' && bs !== 'snap' && bs !== 'air') return;      /* 1.38 (as CLASSIC and the lab do): gone after the catch */
      let pts = r.route.map(function (p) { return [p.x, p.y]; });
      if (r.cont) { const a = r.route[r.route.length - 2], b = r.route[r.route.length - 1]; pts.push([b.x + (b.x - a.x) * 0.8, b.y + (b.y - a.y) * 0.8]); }
      if (L3D_ROUTES.ON && live && pts.length > 1) {      /* 1.38: after the snap only what he still has to run: from where he is (to the nearest yard and a half) through the rest of the breaks */
        let bi = 0, bd = 1e9; for (let k = 0; k + 1 < pts.length; k++) { const ax = pts[k][0], ay = pts[k][1], ex = pts[k + 1][0] - ax, ey = pts[k + 1][1] - ay, L2 = ex * ex + ey * ey || 1,
          u = Math.max(0, Math.min(1, ((r.x - ax) * ex + (r.y - ay) * ey) / L2)), dd = Math.hypot(ax + ex * u - r.x, ay + ey * u - r.y); if (dd < bd) { bd = dd; bi = k; } }
        const q = L3D_ROUTES.Q; pts = [[Math.round(r.x / q) * q, Math.round(r.y / q) * q]].concat(pts.slice(bi + 1));
        if (pts.length < 2) return; }
      const col = GLYPH_COL[INPUT_MAP.padGlyphs[i]] || '#cccccc', key = id + '|' + col + '|' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(';');
      if (!M.routes[key]) M.routes[key] = routeMesh(pts, col);
      const m = M.routes[key]; m.visible = true; m.material.opacity = state.phase === 'pre' ? 0.95 : L3D_ROUTES.ON ? (state.ball.state === 'air' ? L3D_ROUTES.AIR : L3D_ROUTES.HELD) : Math.max(0.22, 0.7 - 0.12 * state.t); keep[key] = 1;
    });
    /* 1.6 (owner: "on a run play, show the planned route for the runner"): the back's path, dashed like a route: from his spot to the mesh (the handoff), through the hole, and 7 yd on.
       From the run play's own numbers (CFG.RUNPLAYS: mesh, hole), so it is what the play is drawn up to do; after the handoff the runner goes where you steer. */
    if (opt.showRoutes && state.run && state.phase !== 'dead' && typeof CFG !== 'undefined' && CFG.RUNPLAYS) {
      const rp = CFG.RUNPLAYS[state.playId] || CFG.RUNPLAYS.inside, rb = state.players.filter(function (p) { return p.side === 'off' && p.pos === 'RB'; })[0];
      if (rp && rb) { const MIDY = FW / 2, ms = rp.mesh || (CFG.RUN && CFG.RUN.MESH) || [-4.2, -1.2], h = rp.hole || [3, -2], x0 = rb.x0 !== undefined ? rb.x0 : rb.x, y0 = rb.y0 !== undefined ? rb.y0 : rb.y;
        const hx = state.los + h[0], hy = MIDY + h[1], mx = state.los + ms[0], my = MIDY + ms[1], dx = hx - mx, dy = hy - my, dl = Math.hypot(dx, dy) || 1;
        const pts = Array.isArray(state.runPath) && state.runPath.length > 1 ? state.runPath.map(function (q) { return [q.x, q.y]; }) : [[x0, y0], [mx, my], [hx, hy], [hx + 7, hy + (dy / dl) * 2]];      /* lab v0.76: the engine's own path (state.runPath); before that, the same from the play's numbers */
        const ti = state.targets.indexOf(rb.id), col = ti >= 0 ? (GLYPH_COL[INPUT_MAP.padGlyphs[ti]] || '#ffffff') : '#ffffff', key = 'run|' + col + '|' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(';');
        if (!M.routes[key]) M.routes[key] = routeMesh(pts, col);
        const m = M.routes[key]; m.visible = true; m.material.opacity = state.phase === 'pre' ? 0.95 : state.ball.state === 'carried' && state.ball.carrier === rb.id ? 0.18 : 0.55; keep[key] = 1; } }      /* bright before the snap, dimmer once live, faint once he has the ball (as the 2D lab) */
    for (const k in M.routes) if (!keep[k]) { scene.remove(M.routes[k]); M.routes[k].geometry.dispose(); M.routes[k].material.dispose(); delete M.routes[k]; }
    /* receiver rings in their button colours */
    M.rings.forEach(function (m) { m.visible = false; });
    if (!state.run && state.phase !== 'dead') state.targets.forEach(function (id, i) {
      const r = byId[id]; if (!r) return; const held = opt.holding && opt.holding.target === i;
      const m = ringMesh(M.rings, i, GLYPH_COL[INPUT_MAP.padGlyphs[i]] || '#cccccc', 0.9); m.position.copy(V(r.x, r.y, 0.035)); m.scale.setScalar(held ? 1.25 : 1.05);
    });
    const rb = state.run ? state.players.find(function (q) { return q.pos === 'RB' && q.side === 'off'; }) : null;
    M.runRing.visible = !!rb && state.phase !== 'dead'; if (rb) M.runRing.position.copy(V(rb.x, rb.y, 0.035));
    { const B = state.ball; let cid = (B.state === 'carried' || B.state === 'held' || B.state === 'picked') && B.carrier !== null && B.carrier !== undefined ? B.carrier : null;
      if (cid === null && state.phase === 'dead' && ev.lastCarrier && state.outcome !== 'INCOMPLETE') cid = ev.lastCarrier;
      const bb = L3D_BALLRING && cid !== null && bodies[cid], hp = bb && bb.userData.pp && bb.userData.pp.bones && bb.userData.pp.bones.Hips;
      M.ballRing.visible = !!bb && !(B.state === 'held' && state.phase === 'pre');
      if (bb) { if (hp) { hp.getWorldPosition(brV); M.ballRing.position.set(brV.x, brV.y, 0.04); } else M.ballRing.position.set(bb.position.x, bb.position.y, 0.04); if (rb && cid === rb.id) M.runRing.visible = false; } }
    /* landing ring while the ball is in the air */
    const air = opt.ring && state.ball.state === 'air';
    M.landing.visible = !!air; if (air) { const pulse = 1 + 0.1 * Math.sin(state.t * 14); M.landing.position.copy(V(opt.ring.x, opt.ring.y, 0.04)); M.landing.scale.setScalar(opt.ring.r * pulse); }
    /* aim: the arc from the QB to the aim point and the target ring(s) */
    M.aimRings.forEach(function (m) { m.visible = false; });
    if (M.aimLine) { scene.remove(M.aimLine); M.aimLine.geometry.dispose(); M.aimLine = null; }
    if (opt.aim && state.phase === 'live' && state.ball.state === 'held') {
      const A = opt.aim, dd = Math.hypot(A.to.x - A.from.x, A.to.y - A.from.y), peak = Math.min(9, 1 + dd * 0.12), pts = [];
      for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(V(A.from.x + (A.to.x - A.from.x) * u, A.from.y + (A.to.y - A.from.y) * u, 1.9 * (1 - u) + 4 * peak * u * (1 - u))); }
      M.aimLine = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, 0.05, 5, false), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false })); scene.add(M.aimLine);
      A.rings.forEach(function (g, i) { const m = ringMesh(M.aimRings, i, g.active ? '#ffd400' : '#ffffff', g.active ? 0.95 : 0.5); m.position.copy(V(g.x, g.y, 0.045)); m.scale.setScalar(g.r); });
    }
    /* eye cone from the QB toward his read */
    const qbB = qb && bodies[qb.id], ql = qbB && qbB.userData.qbLook;
    M.cone.visible = !!(set.cone && qb && ql && ql.x !== null && state.phase !== 'dead' && state.ball.state === 'held' && !state.run);
    if (M.cone.visible) { M.cone.position.copy(V(qb.x, qb.y, 0.025)); M.cone.rotation.z = -Math.atan2(ql.y - qb.y, ql.x - qb.x); M.cone.material.opacity = state.qb && state.t < state.qb.pump ? 1 : 0.8; }
    /* the ball: in a hand, or in the air with a spiral */
    const B = state.ball; const pickBy = B.state === 'picked' && B.carrier !== null && B.carrier !== undefined ? byId[B.carrier] : null; M.ball.visible = B.state !== 'picked' || !!pickBy;      /* 1.3: an interception: the ball is in the defender's arms (it vanished) */
    if (!M.ball.visible && M.trail.userData.pts.length) { M.trail.userData.pts.length = 0; M.trail.visible = false; } M.ballBlob.visible = M.ball.visible;
    if (M.ball.visible) {
      let p = null, yawB = 0;
      const handPos = function (pl) { const hb = bodies[pl.id] && bodies[pl.id].userData; if (!hb) return null; (hb.handR || hb.arms[1].hand).getWorldPosition(tmpV); yawB = hb.yaw; return tmpV.clone(); };
      const ctr = ev.centerId && byId[ev.centerId];
      const snapK = state.phase === 'live' && state.t < L3D_SNAP_T && B.state === 'held' ? state.t / L3D_SNAP_T : -1;
      if (state.phase === 'pre' && ctr) { p = handPos(ctr); if (p) { const cb2 = bodies[ctr.id]; if (cb2) { p.x = cb2.position.x + Math.cos(cb2.userData.yaw || 0) * 0.55; p.y = cb2.position.y + Math.sin(cb2.userData.yaw || 0) * 0.55; } p.z = 0.1; yawB = 0; ev.snapFrom = p.clone(); } }      /* 1.9: on the grass in front of the center (his hand goes down to it); it hung at his hand's height */      /* on the ground under the center's hand */
      else if (snapK >= 0 && qb && ev.snapFrom) { const to = handPos(qb) || V(qb.x, qb.y, 1.2); p = ev.snapFrom.clone().lerp(to, snapK); p.z += Math.sin(snapK * Math.PI) * 0.45; yawB = Math.PI; M.ballSpin.rotation.x = state.t * 30; }      /* the snap: back through the center's legs to the QB's hands */
      else if (B.state === 'held' && qb) p = handPos(qb);
      else if (B.state === 'carried' && B.carrier !== null && B.carrier !== undefined && byId[B.carrier]) p = handPos(byId[B.carrier]);
      else if (pickBy) { p = handPos(pickBy); ev.lastCarrier = pickBy.id; }
      if (B.state === 'carried' && B.carrier !== null && B.carrier !== undefined) ev.lastCarrier = B.carrier;
      if (B.state === 'held' && qb) ev.lastCarrier = qb.id;
      if (!p) p = V(B.x, B.y, Math.max(0.16, B.height));
      const keep = state.phase === 'dead' && ev.lastCarrier && byId[ev.lastCarrier] && state.outcome !== 'INCOMPLETE' && state.outcome !== 'FUMBLE';      /* the play is over with the ball in his arms: it stays there (it was drawn on the grass, which looked like a fumble) */
      if (keep) p = handPos(byId[ev.lastCarrier]) || p;
      else if (B.state === 'air' || state.phase === 'dead' && B.state !== 'carried' && B.state !== 'held') {
        p = V(B.x, B.y, Math.max(0.16, B.height));
        if (L3D_CATCHZ.ON && B.state === 'air' && ev.throwTo !== null && ev.throwTo !== undefined && byId[ev.throwTo]) {      /* 1.9 (owner's film 13:30, "all catches seem to be above the head ... many should be at chest. sometime low"): over the last CATCHZ.R yd of the flight the drawn ball eases to a catch height: the sim's height pulled toward the chest, plus a little per throw, so most are chest high, some high, some low */
          const rc = byId[ev.throwTo], dd = Math.hypot(B.x - rc.x, B.y - rc.y), k = Math.max(0, Math.min(1, 1 - dd / L3D_CATCHZ.R)), ke = k * k * (3 - 2 * k);
          const j = ((hashOf(String(ev.throwT) + 'cz') % 100) / 100 - 0.5) * 2 * L3D_CATCHZ.JIT, hz = Math.max(L3D_CATCHZ.MIN, Math.min(L3D_CATCHZ.MAX, L3D_CATCHZ.CHEST + (B.height - L3D_CATCHZ.SIM_MID) * L3D_CATCHZ.K + j));
          p.z = Math.max(0.16, B.height + (hz - B.height) * ke); ev.catchZ = hz; }
        const eT = ev.throwT !== null && B.state === 'air' ? state.t - ev.throwT : 9, D = ev.throwD || 0;
        if (qb && eT < D + 0.24) { const h = handPos(qb); if (h) { const k = Math.max(0, Math.min(1, (eT - D) / 0.24)); p = h.lerp(p, k * k * (3 - 2 * k)); } }      /* 1.4: eased at both ends over 0.24 s (it hit the real flight with a kink) */      /* 0.92: in his hand until the windup lets it go, then it catches up with the real ball */
      }
      if (ev.fum && byId[ev.fum.runner]) {      /* 1.3: a fumble: out of his hands, a bounce, and a man dives on it (kept: the runner, beside him; lost: the nearest free defender, so it rolls his way) */
        const F = ev.fum, rn = byId[F.runner], e = realNow() / 1000 - F.t0;
        if (!F.from) {
          const h0 = handPos(rn) || V(rn.x, rn.y, 1.1), sd = ev.seed > 0.5 ? 1 : -1; F.from = h0.clone();
          let rec = rn; if (F.lost) { let bd2 = 1e9; state.players.forEach(function (o) { if (o.side === rn.side || o.id === F.by) return; const q = Math.hypot(o.x - rn.x, o.y - rn.y); if (q < bd2 && q < 9) { bd2 = q; rec = o; } }); if (rec === rn) rec = byId[F.by] || rn; }
          F.rec = rec.id; let tx2, ty2;
          if (rec === rn) { tx2 = rn.x + 0.9; ty2 = rn.y + sd * 0.9; F.to = V(rn.x + 1.3, rn.y + sd * 1.2, 0.16); }
          else { const dx = rec.x - rn.x, dy = rec.y - rn.y, dd = Math.hypot(dx, dy) || 1, k = Math.max(0.6, dd - 0.9); tx2 = rn.x + dx / dd * k; ty2 = rn.y + dy / dd * k; F.to = V(rn.x + dx / dd * k * 0.6, rn.y + dy / dd * k * 0.6, 0.16); }
          F.to2 = V(tx2, ty2, 0.16); F.at = { x: tx2, y: ty2 };
        }
        if (e < 0.38) { const k = e / 0.38; p = F.from.clone().lerp(F.to, k); p.z += Math.sin(k * Math.PI) * 0.7 * (1 - k * 0.3); M.ballSpin.rotation.x = e * 25; }
        else if (e < 0.62) { const k = (e - 0.38) / 0.24; p = F.to.clone().lerp(F.to2, k); p.z = 0.16 + Math.sin(k * Math.PI) * 0.3; M.ballSpin.rotation.x = e * 18; }
        else p = F.to2.clone();
        if (e > 0.25 && !F.dove && byId[F.rec]) { F.dove = true; setDive(F.rec, F.at, true); }
      }
      { const U = M.ball.userData; if (state !== U.bState) { U.bState = state; U.blend = null; U.shown = null; }      /* 1.4: no teleports: a jump of more than 0.45 yd in one frame (the handoff, a catch snapping into the hands) glides over 0.16 s */
        const slowF = U.lt !== undefined && realNow() - U.lt > 100; U.lt = realNow();      /* 1.7: at a low frame rate (a covered window, a test browser) no glide: a new glide each slow frame restarted from the old spot and the ball never moved */
        if (slowF) U.blend = null; else if (U.shown && B.state !== 'air' && p.distanceTo(U.shown) > 0.45 && !U.blend) U.blend = { from: U.shown.clone(), t0: realNow() };
        if (U.blend) { const k = Math.min(1, (realNow() - U.blend.t0) / 160); if (k >= 1) U.blend = null; else { const e = k * k * (3 - 2 * k); p = U.blend.from.clone().lerp(p, e); } }
        U.shown = p.clone(); }
      const prev = M.ball.userData.prev || p.clone(); M.ball.position.copy(p);
      const bd = camera.position.distanceTo(p), bk = 1 + (L3D_BALL_AIR - 1) * Math.max(0, Math.min(1, (bd - 16) / 18));      /* 1.2: full size near the camera (it looked huge leaving the QB's hand), bigger only far away */
      M.ballK = (M.ballK || 1) + ((B.state === 'air' ? bk : 1) - (M.ballK || 1)) * 0.25; M.ball.scale.setScalar(M.ballK);      /* 1.0: bigger in flight, so a throw reads from behind the QB */
      { const pts = M.trail.userData.pts; if (state !== lastState) pts.length = 0;      /* 1.3: a new play (or a replay jump) starts a fresh trail; a paused or dead ball adds nothing (a stale trail hung across the field) */
        if (B.state === 'air' && state.phase === 'live') { if (!pts.length || pts[pts.length - 1].distanceTo(p) > 0.05) { pts.push(p.clone()); if (pts.length > 26) pts.shift(); } } else if (pts.length) pts.splice(0, 2);
        const pa = M.trail.geometry.attributes.position, ca = M.trail.geometry.attributes.color;
        for (let i = 0; i < pts.length; i++) { pa.setXYZ(i, pts[i].x, pts[i].y, pts[i].z); const k = (i + 1) / pts.length; ca.setXYZ(i, k, k, k * 0.9); }
        pa.needsUpdate = true; ca.needsUpdate = true; M.trail.geometry.setDrawRange(0, pts.length); M.trail.visible = pts.length > 1; }
      if (B.state === 'air') { const dv = p.clone().sub(prev); if (dv.lengthSq() > 1e-6) { M.ball.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), dv.normalize());
          if (ev.wob) { const w = ev.wob * Math.sin(state.t * 11), w2 = ev.wob * 0.6 * Math.cos(state.t * 7); M.ball.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(0, w2, w))); }      /* 1.5: a hurried throw wobbles (nose swinging off line) instead of a tight spiral */
        } M.ballSpin.rotation.x = state.t * (ev.wob ? 11 : 32); }
      else if (snapK < 0) {
        const cid = keep ? ev.lastCarrier : (B.state === 'carried' ? B.carrier : null), cb = cid !== null && cid !== undefined && bodies[cid] && bodies[cid].userData;
        const fa = cb && cb.mroot && (cb.tuckW || 0) > 0.3 ? (cb.foreR || bone(cb.mroot, 'RightForeArm')) : null;
        if (fa) { fa.getWorldPosition(tkA); cb.handR.getWorldPosition(tkB); const ax = tkB.sub(tkA); if (ax.lengthSq() > 1e-6) M.ball.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), ax.normalize()); }      /* 0.7: tucked along the forearm, nose forward: it moves with him, it doesn't flop */
        else M.ball.rotation.set(0, 0, yawB);
      }
      else M.ball.rotation.set(0, 0, 0);
      M.ball.userData.prev = p.clone();
      M.ballBlob.position.set(p.x, p.y, 0.05); const h = Math.max(0, p.z); M.ballBlob.scale.setScalar(Math.max(0.5, 1.2 - h * 0.04)); M.ballBlob.material.opacity = Math.max(0.25, 0.9 - h * 0.05); M.ballBlob.visible = (B.state === 'air' || B.state === 'dead' || B.state === 'loose' || snapK >= 0) && !keep;
    }
  }
  /* screen position of a world point on the 960 x 540 HUD canvas */
  function scr(x, y, z, W, H) { tmpV.copy(V(x, y, z)).project(camera); return { x: (tmpV.x + 1) / 2 * W, y: (1 - tmpV.y) / 2 * H, hide: tmpV.z > 1 || tmpV.z < -1 }; }
  function drawHud(ctx, state, opt, info) {
    const W = PHONE ? glCanvas.clientWidth : ctx.canvas.width, H = PHONE ? glCanvas.clientHeight : ctx.canvas.height, byId = info.byId; hudW = W; hudH = H;      /* 1.16: the phone page draws in CSS px under the lab's top strip */
    { const lab = LAB(); if (L3D_KEEPNOTE.ON && lab && state.phase === 'pre' && lab.stage !== 'result' && lab.last && lab.last.play && !(window.RP3D && RP3D.state.on)) {      /* 1.12 (owner: "the new text on the banner after the play disappears too quickly"): the lab's banner shows for about 1 s; the 3D page keeps the result and its play note on screen while the players walk back, until the snap (at most KEEPNOTE.T s) */
      if (ev.keepFor !== lab.last) { ev.keepFor = lab.last; ev.keep0 = realNow(); }
      const a2 = (realNow() - ev.keep0) / 1000; if (a2 < L3D_KEEPNOTE.T) { const p3 = lab.last.play, y3 = Math.round(p3.yds || 0), o = p3.outcome;
        const t1 = o === 'RUSH' ? 'RUN ' + (y3 > 0 ? '+' : '') + y3 + ' YDS' : o === 'COMPLETE' ? 'COMPLETE ' + y3 + ' YDS' : o === 'SACKED' ? 'SACKED ' + y3 + ' YDS' : o === 'FUMBLE' ? 'FUMBLE - LOST' : o === 'INTERCEPTED' ? 'INTERCEPTED' : String(o || '');
        const al = Math.min(1, (L3D_KEEPNOTE.T - a2) / 0.6), line = (lab.noteFor === lab.last && lab.note && lab.note.line) || ''; ctx.save(); ctx.globalAlpha = al; ctx.textAlign = 'center';
        ctx.font = 'bold 22px monospace'; ctx.font = 'bold 12px monospace'; const parts = line.split(' · '), rows = []; let cur = ''; parts.forEach(function (q) { const t2 = cur ? cur + ' · ' + q : q; if (cur && ctx.measureText(t2).width > W - 80) { rows.push(cur); cur = q; } else cur = t2; }); if (cur) rows.push(cur);
        const pw = Math.min(W - 20, Math.max(360, Math.max.apply(null, rows.map(function (q) { return ctx.measureText(q).width; }).concat([0])) + 24)), y0 = L3D_KEEPNOTE.TOP ? Math.round(Math.max(80, H * L3D_KEEPNOTE.TOP)) : H - 150 - rows.length * 16;      /* 1.15 (owner: "put the results banner toward the top of the screen. it's blocking the view of the lineup"): just under the lab's top lines */
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W / 2 - pw / 2, y0, pw, 30 + rows.length * 16);
        ctx.font = 'bold 18px monospace'; ctx.fillStyle = o === 'COMPLETE' || (o === 'RUSH' && y3 > 0) ? '#4ee08a' : o === 'RUSH' || o === 'INCOMPLETE' ? '#ffd400' : '#ff6b6b'; ctx.fillText(t1, W / 2, y0 + 20);
        ctx.font = 'bold 12px monospace'; ctx.fillStyle = lab.note && lab.note.bad ? '#ffb4a0' : '#cfe0ff'; if (line) rows.forEach(function (q, i) { ctx.fillText(q, W / 2, y0 + 38 + i * 16); }); ctx.restore(); } } }
    if (ev.pop && !PACK) { const a2 = (realNow() - ev.pop.t0) / 1000; if (a2 > L3D_POP.T) ev.pop = null; else { const al = Math.min(1, a2 / 0.08) * Math.min(1, (L3D_POP.T - a2) / 0.35), sc = 1 + 0.12 * Math.max(0, 1 - a2 / 0.15);
      ctx.save(); ctx.globalAlpha = al; ctx.font = 'bold ' + Math.round(H * 0.075 * sc) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = Math.max(4, H * 0.012); ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(ev.pop.txt, W / 2, H * 0.36); ctx.fillStyle = ev.pop.col; ctx.fillText(ev.pop.txt, W / 2, H * 0.36); ctx.restore(); } }
    /* tags over the receivers' heads: bigger than the 2D ones so they read far away */
    tagScr = [];      /* 1.38b (#384): where each tag is drawn this frame, for touch (V3D.tagsScr, PPNEW.view tagAt) */
    if (!state.run && !(L3D_RET.ON && state.ret)) state.targets.forEach(function (id, i) {      /* 1.33: not over the offense while a pick is run back */
      const r = byId[id]; if (!r) return; const b = bodies[id], top = b ? b.userData.H + 0.55 : 2.6;
      const ld = b && b.userData.lastDrawn && b.userData.lastDrawn.st === state ? b.userData.lastDrawn : null, sp2 = ld && b.userData.sep ? b.userData.sep : { x: 0, y: 0 };      /* 1.38: over the man as he's drawn (while they walk in, his new spot was ahead of him) */
      const p = scr(ld ? ld.x + sp2.x : r.x, ld ? ld.y + sp2.y : r.y, top, W, H); if (p.hide) return;
      tagScr[i] = { i: i, id: id, x: p.x, y: p.y, r: 13 };
      const col = GLYPH_COL[INPUT_MAP.padGlyphs[i]] || '#ccc', held = opt.holding && opt.holding.target === i, g = opt.glyphs[i];
      ctx.save(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, 7); ctx.fill();
      ctx.lineWidth = held ? 3.5 : 2; ctx.strokeStyle = held ? (opt.holding.lob ? '#fff' : '#000') : '#101828'; ctx.stroke();
      ctx.fillStyle = (INPUT_MAP.padGlyphs[i] === 'Y') ? '#111' : '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g, p.x, p.y + 0.5);
      ctx.beginPath(); ctx.moveTo(p.x - 5, p.y + 12); ctx.lineTo(p.x + 5, p.y + 12); ctx.lineTo(p.x, p.y + 18); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
      if (held && opt.holding.power !== undefined) { const pw = opt.holding.power; ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(p.x - 18, p.y + 20, 36, 6); ctx.fillStyle = pw >= 1 ? '#ff5a3c' : '#ffd400'; ctx.fillRect(p.x - 18, p.y + 20, 36 * pw, 6); }
      if (held && (opt.holding.lob || opt.holding.bullet)) { ctx.fillStyle = opt.holding.bullet ? '#ffd400' : '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(opt.holding.bullet ? 'BULLET' : 'LOB', p.x, p.y - 22); }
      ctx.restore();
    });
    /* the eye over the receiver the QB is reading */
    if (opt.eyes !== null && opt.eyes !== undefined && state.targets[opt.eyes] && byId[state.targets[opt.eyes]]) {
      const er = byId[state.targets[opt.eyes]], b = bodies[er.id], p = scr(er.x, er.y, (b ? b.userData.H : 2) + 1.45, W, H);
      if (!p.hide) { ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(p.x, p.y - 12, 9, 5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1b5fd6'; ctx.beginPath(); ctx.arc(p.x, p.y - 12, 2.8, 0, 7); ctx.fill(); ctx.restore(); }
    }
    if (state.qb && state.t < state.qb.pump && info.qb) { const p = scr(info.qb.x, info.qb.y, 2.9, W, H); ctx.save(); ctx.fillStyle = '#ffd400'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('PUMP', p.x, p.y); ctx.restore(); }
    if (opt.aim && state.phase === 'live' && state.ball.state === 'held') { const t = scr(opt.aim.to.x, opt.aim.to.y, 0, W, H); ctx.save(); ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; const left = t.x + 14 + 190 > W; ctx.textAlign = left ? 'right' : 'left'; ctx.textBaseline = 'middle'; ctx.fillText(opt.aim.label, left ? t.x - 14 : t.x + 14, t.y - 14); ctx.restore(); }
    /* the 3D settings line */
    if (PHONE || PACK) return;      /* 1.16: no key-help line on the phone; 1.34: nor in the play pack */
    const S = LAB() ? LAB().settings() : {}, y = H - (S.debug ? 80 : 24);
    const txt = '3D ' + L3D_VERSION + (typeof SND3D !== 'undefined' ? '   ' + SND3D.label() : '') + (typeof RP3D !== 'undefined' && RP3D.ir ? '   F3 REPLAYS ' + (RP3D.ir.on ? 'ON' : 'OFF') : '') + '   VIEW ' + (view === 'tv' ? 'TV' : 'BEHIND') + ' (RB / V)   F6 SHADOWS ' + (set.shadows && set.quality === 'HIGH' ? 'ON' : 'OFF') + '   F7 EYE CONE ' + (set.cone ? 'ON' : 'OFF') + '   F8 QUALITY ' + set.quality + '   F9 BODIES ' + (set.bodies === 'SHAPES' ? 'SHAPES' : !MOD.ready ? 'LOADING' : set.bodies === 'MODELS' ? 'PADDED' : set.bodies + (MOD.pp[set.bodies] ? '' : ' (LOADING)')) + '   F10 PHYSICS FALLS ' + (set.physics ? 'ON' : 'OFF') + '   (PAD: R3 BODIES)   ' + fps.val + ' FPS';
    ctx.save(); ctx.font = '11px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const w = ctx.measureText(txt).width; ctx.fillStyle = 'rgba(8,12,24,.65)'; ctx.fillRect(4, y - 8, w + 8, 16); ctx.fillStyle = '#9ad0ee'; ctx.fillText(txt, 8, y); ctx.restore();
  }
  /* pad: L3 (button 10) steps through HIGH + cone, HIGH no cone, LOW + cone, LOW no cone */
  let l3prev = false, r3prev = false;
  function padSettings() {
    if (PACK) return;      /* 1.34: the game owns the pad */
    let pressed = false; try { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < ps.length; i++) if (ps[i] && ps[i].buttons[10] && ps[i].buttons[10].pressed) pressed = true; } catch (e) {}
    if (false && pressed && !l3prev) {      /* 0.93: L3 is the lab's SAVE PLAY since v0.62; the 3D settings stay on F6-F8 */ const k = (set.quality === 'HIGH' ? 0 : 2) + (set.cone ? 0 : 1), n = (k + 1) % 4; set.quality = n < 2 ? 'HIGH' : 'LOW'; set.cone = n % 2 === 0; set.shadows = true; saveSet(); }
    l3prev = pressed;
    let r3 = false; try { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (let i = 0; i < ps.length; i++) if (ps[i] && ps[i].buttons[11] && ps[i].buttons[11].pressed) r3 = true; } catch (e) {}
    if (r3 && !r3prev) { set.bodies = nextBodies(set.bodies); saveSet(); }
    r3prev = r3;
  }
  let applied = '';
  function applyQuality() {
    const hi = set.quality === 'HIGH', k = set.quality + set.shadows;
    sun.castShadow = hi && set.shadows;
    if (crowd) crowd.count = hi ? crowd.instanceMatrix.count : Math.min(L3D_LOOK.CROWD_LOW, crowd.instanceMatrix.count);
    const pr = hi ? Math.min(window.devicePixelRatio || 1, PHONE ? 2 : 1.5) : PHONE ? 1 : 0.75;      /* 1.16: a phone at LOW still draws at 1 pixel per CSS pixel (0.75 was blurry on its small screen) */
    if (R.getPixelRatio() !== pr) R.setPixelRatio(pr);
    applied = k;
  }
  function resize() {
    const w = glCanvas.clientWidth | 0, h = glCanvas.clientHeight | 0;
    if (w && h && (glCanvas.width !== Math.round(w * R.getPixelRatio()) || glCanvas.height !== Math.round(h * R.getPixelRatio()))) R.setSize(w, h, false);
  }

  /* 1.16: taps and drags find players where the 3D view draws them. The lab's touch code asks lab.drawCam where a player is on screen (project) and which way
     a stick or drag points (aimDir); the 3D page answers 'project' from its own camera and passes 'aimDir' to the lab's camera of the same view. */
  let hudW = 960, hudH = 540;
  function engineMoves() { const l = LAB(); return !!(l && l.enginePost); }      /* 1.41: the host's engine moves the men after the whistle (pack 15 coast, pack 16 between): no drift of the view's own */
  function camHook(lab) {
    if (lab.__l3dCam) return; lab.__l3dCam = true; let inner = lab.drawCam;
    const ad = { K: 1, get W() { return hudW; }, aimDir: function (sx, sy) {      /* 1.18: a screen direction turned into a field direction by the 3D camera itself (at the QB), same length: the PULL pass and the drags go where the finger points on this view */
        const st = lab.sim && lab.sim.state, qb = st && st.players.find(function (q) { return q.pos === 'QB' && q.side === 'off'; }), x0 = qb ? qb.x : (st ? st.los : 50), y0 = qb ? qb.y : FW / 2;
        const o = scr(x0, y0, 0, hudW, hudH), a = scr(x0 + 1, y0, 0, hudW, hudH), b = scr(x0, y0 + 1, 0, hudW, hudH);
        const ax = a.x - o.x, ay = a.y - o.y, bx = b.x - o.x, by = b.y - o.y, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, ux = ax / la, uy = ay / la, vx = bx / lb, vy = by / lb, det = ux * vy - vx * uy;
        if (Math.abs(det) < 1e-3) return inner && inner.aimDir ? inner.aimDir(sx, sy) : { x: sx, y: sy };
        let fx = (sx * vy - vx * sy) / det, fy = (ux * sy - sx * uy) / det; const m = Math.hypot(sx, sy), f = Math.hypot(fx, fy); if (f > 0) { fx *= m / f; fy *= m / f; }
        return { x: fx, y: fy }; },
      project: function (x, y, z) { const p = scr(x, y, z || 0, hudW, hudH), a = scr(x + 1, y, z || 0, hudW, hudH), b = scr(x, y + 1, z || 0, hudW, hudH); p.s = Math.max(Math.hypot(a.x - p.x, a.y - p.y), Math.hypot(b.x - p.x, b.y - p.y)); return p; } };
    Object.defineProperty(lab, 'drawCam', { configurable: true, get: function () { const ov = camOv && camOv(); if (ov) return ov;      /* 1.39: the game's pack view, when the lab's PACK mode draws with it */
      return R && !failed && view !== 'free' && !(window.RP3D && RP3D.state.on) ? ad : inner; }, set: function (v) { inner = v; } });
  }
  let wrapEl = null;
  function phoneFit() {      /* 1.19 (owner's screenshot 23:50: the strip drawn too big and the bottom buttons cut off in the installed app): the page box is sized to the window the lab draws to
                                (innerWidth x innerHeight, in px, every frame), not 100dvh, which in the full-screen app can be taller than the window when the status bar shows */
    if (!wrapEl) wrapEl = document.getElementById('wrap'); if (!wrapEl) return; const w = window.innerWidth + 'px', h = window.innerHeight + 'px';
    if (wrapEl.style.width !== w) wrapEl.style.width = w; if (wrapEl.style.height !== h) wrapEl.style.height = h;
  }
  let phoneA = null, phoneS = null, phoneF = null;
  function phoneLink(state) {      /* 1.16: the 2D | 3D switch in the top strip. 1.18: the lab (v1.18) draws its own '3D' button there; on this page a 2D link sits right over it,
                                      with the same options (side, view, pass style), and the SOUND / MUTED button (1.17, owner: "give a way to mute") just left of it */
    const S = LAB() && LAB().settings && LAB().settings(); if (!S) return;
    if (!phoneA) {
      phoneA = document.createElement('a'); phoneA.textContent = '2D'; phoneA.href = '#';
      phoneA.style.cssText = 'position:fixed;top:2px;width:44px;height:30px;line-height:27px;text-align:center;font:bold 12px monospace;color:#fff;background:rgb(40,60,110);border:1.5px solid #dfe8ff;text-decoration:none;z-index:5;box-sizing:border-box';
      phoneA.addEventListener('click', function (e) { e.preventDefault(); const S2 = LAB().settings(), u = new URLSearchParams(location.search); u.set('phone', '1'); u.set('side', S2.youPlay === 'DEFENSE' ? 'D' : 'O'); u.set('view', S2.camView === 'behind' ? 'behind' : 'side'); if (S2.passStyle) u.set('pass', String(S2.passStyle).toLowerCase()); location.href = (/3d\.html$/.test(location.pathname) ? './pclab.html?' : './index.html?') + u.toString(); });      /* 1.18: in the pigskin-lab repo ./ is the launcher; the 2D page is pclab.html */
      document.body.appendChild(phoneA);
      if (typeof SND3D !== 'undefined') {
        phoneS = document.createElement('a'); phoneS.href = '#'; phoneS.style.cssText = phoneA.style.cssText; phoneS.style.width = '60px';
        const lbl = function () { const off = /OFF/.test(SND3D.label()); phoneS.textContent = off ? 'MUTED' : 'SOUND'; phoneS.style.color = off ? '#ff9a9a' : '#fff'; };
        phoneS.addEventListener('click', function (e) { e.preventDefault(); SND3D.setVol(/OFF/.test(SND3D.label()) ? 100 : 0); lbl(); });
        lbl(); document.body.appendChild(phoneS);
      }
    }
    if (!phoneF) { phoneF = document.createElement('a'); phoneF.href = '#'; phoneF.style.cssText = phoneA.style.cssText; phoneF.style.width = '50px';
      phoneF.addEventListener('click', function (e) { e.preventDefault(); set.flip = !set.flip; saveSet(); phoneF.style.color = set.flip ? '#ffd400' : '#fff'; });
      phoneF.textContent = 'FLIP'; phoneF.style.color = set.flip ? '#ffd400' : '#fff'; document.body.appendChild(phoneF); }      /* 1.20: FLIP the SIDE view (shown in SIDE only), remembered */
    const W2 = window.innerWidth, pre = state.phase === 'pre', def = S.youPlay === 'DEFENSE', mx = pre && !def ? W2 - 2 * 64 - 16 - 104 : W2 - 2 * 64 - 10, x3 = mx - 6 - 44;      /* where lab.js (v1.18 PH) puts its 3D button */
    phoneA.style.left = x3 + 'px'; if (phoneS) phoneS.style.left = (x3 - 6 - 60) + 'px';
    phoneF.style.display = S.camView === 'side' ? 'block' : 'none'; phoneF.style.left = (x3 - 6 - (phoneS ? 66 : 0) - 50) + 'px';
  }

  /* 1.31 (bulletin #323, battery): the 3D picture is drawn at most 60 times a second, about 30 when calm (set before the snap, the play long over, a banner, a menu),
     and once then not again while paused (the lab's settings open, or the RESULTS panel). A touch, a key, a snap or any walk brings full speed back at once.
     The game's own clock is real time, so nothing moves faster or slower. Phone page only by default (L3D_BATT.ON). */
  const L3D_BATT = { ON: PHONE, CAP_MS: 15.5, CALM_MS: 31, WAKE_MS: 1500, DEAD_BUSY_S: 4.5 };
  const BAT = { raw: 16.7, rawT: 0, lastDraw: 0, input: 0, deadAt: 0, deadSt: null, busyT: 0, paused: false, pausedDrawn: false, capped: false };
  ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'].forEach(function (k) { window.addEventListener(k, function () { BAT.input = performance.now(); }, { passive: true, capture: true }); });
  function battSkip(state) {
    const t = performance.now(), lab = LAB();
    if (BAT.rawT && t - BAT.rawT < 100) BAT.raw += (t - BAT.rawT - BAT.raw) * 0.05; BAT.rawT = t;      /* the screen's own refresh gap: the 60 cap only on screens over about 105 Hz (120 Hz: every 2nd refresh, even). A 90 Hz screen keeps 90 while busy, since every-other would be 45 and uneven */
    const paused = !!(lab && lab.settingsOpen) || !!(typeof FB !== 'undefined' && FB.panel);
    if (state.phase === 'dead') { if (BAT.deadSt !== state) { BAT.deadSt = state; BAT.deadAt = t; } } else BAT.deadSt = null;
    const busy = t - BAT.input < L3D_BATT.WAKE_MS || state.phase === 'live' || (state.phase === 'dead' && t - BAT.deadAt < L3D_BATT.DEAD_BUSY_S * 1000) || t - BAT.busyT < 600 || (window.RP3D && RP3D.state && RP3D.state.on);
    if (paused && !busy) { if (BAT.pausedDrawn) return true; BAT.pausedDrawn = true; BAT.lastDraw = t; BAT.capped = true; return false; }
    BAT.pausedDrawn = false;
    const need = busy ? (BAT.raw < 9.5 ? L3D_BATT.CAP_MS : 0) : L3D_BATT.CALM_MS;
    if (BAT.lastDraw && t - BAT.lastDraw < need) return true;
    BAT.capped = !busy; BAT.lastDraw = t; return false;
  }

  /* 1.30 (bulletin #316, phone speed test): a small frame-rate box on the phone page. Tap it for RESULTS: one row per minute, the setup, a LOW / HIGH switch, COPY, RESET, HIDE, CLOSE.
     Counts only visible frames, from FPSBOX.WARM s after the first drawn frame. The text updates at most twice a second. */
  const FPSBOX = { ON: true, WARM: 5, SLOW_MS: 33, GAP_MS: 1000 };
  const FB = { el: null, panel: null, first: 0, last: 0, hidden: false, txtT: 0, blocks: [], cur: null, loadS: 0, gpu: '' };
  function fbNewBlock() { FB.cur = { mode: set.quality, view: '', start: new Date().toISOString().slice(11, 19), frames: 0, time: 0, slow: 0, rows: [] }; FB.blocks.push(FB.cur); }
  function fbRow(B) { const m = Math.floor(B.time / 60); while (B.rows.length <= m) B.rows.push({ frames: 0, time: 0, slow: 0, max: 0, side: 0, behind: 0 }); return B.rows[m]; }
  function fbView() { const S = LAB() && LAB().settings && LAB().settings(); return S && S.camView === 'side' ? 'SIDE' : 'BEHIND'; }
  function fbText() {
    const L = []; const lab = typeof PC_VERSION !== 'undefined' ? PC_VERSION : '?';
    L.push('PIXEL PIGSKIN 3D PHONE SPEED TEST' + (L3D_BATT.ON ? '  (battery cap ON: 60 max, about 30 when calm)' : '  (no frame cap)')); L.push('L3D ' + L3D_VERSION + '  lab ' + lab + '  ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
    L.push('screen ' + window.innerWidth + 'x' + window.innerHeight + '  pixel ratio ' + (window.devicePixelRatio || 1) + '  drawn at ' + (R ? R.getPixelRatio() : '?') + '  gpu ' + (FB.gpu || 'not given'));
    L.push('load to first frame with players ' + FB.loadS.toFixed(1) + ' s (from opening the page)  ' + navigator.userAgent);
    FB.blocks.forEach(function (B, i) { if (!B.frames) return;
      L.push(''); L.push('SET ' + (i + 1) + ': ' + B.mode + '  started ' + B.start + ' UTC  avg ' + (B.frames / B.time).toFixed(1) + ' FPS  over ' + FPSBOX.SLOW_MS + ' ms ' + (100 * B.slow / B.frames).toFixed(1) + '%  ' + (B.time / 60).toFixed(1) + ' min');
      L.push('min  avgFPS  slowest_ms  over33%  side/behind_s');
      B.rows.forEach(function (r, m) { if (!r.frames) return; L.push(String(m + 1).padStart(3) + '  ' + (r.frames / r.time).toFixed(1).padStart(6) + '  ' + String(Math.round(r.max)).padStart(10) + '  ' + (100 * r.slow / r.frames).toFixed(1).padStart(7) + '  ' + Math.round(r.side) + '/' + Math.round(r.behind)); }); });
    return L.join('\n');
  }
  function fbBtn(t, f) { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'font:bold 12px monospace;margin:4px 4px 0 0;padding:6px 9px;background:#28406e;color:#fff;border:1px solid #dfe8ff;border-radius:3px'; b.addEventListener('click', function (e) { e.stopPropagation(); f(b); }); return b; }
  function fbStop(el) { ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'].forEach(function (k) { el.addEventListener(k, function (e) { e.stopPropagation(); }); }); }
  function fbPanel() {
    if (FB.panel) { FB.panel.remove(); FB.panel = null; return; }
    const P = document.createElement('div'); P.style.cssText = 'position:fixed;left:6px;right:6px;top:38px;bottom:8px;z-index:60;background:rgba(10,16,32,0.94);color:#e8eefc;font:11px monospace;padding:8px;overflow:auto;border:1px solid #7f95c8;border-radius:4px'; fbStop(P);
    const pre = document.createElement('pre'); pre.style.cssText = 'margin:0 0 4px 0;white-space:pre-wrap;font:11px monospace'; pre.textContent = fbText();
    const bar = document.createElement('div');
    bar.appendChild(fbBtn(set.quality === 'HIGH' ? 'SWITCH TO LOW' : 'SWITCH TO HIGH', function (b) { set.quality = set.quality === 'HIGH' ? 'LOW' : 'HIGH'; set.shadows = set.quality === 'HIGH'; fbNewBlock(); b.textContent = set.quality === 'HIGH' ? 'SWITCH TO LOW' : 'SWITCH TO HIGH'; pre.textContent = fbText(); }));
    bar.appendChild(fbBtn('COPY', function (b) { const t = fbText(); window.__fbCopied = t; const ok = function () { b.textContent = 'COPIED'; setTimeout(function () { b.textContent = 'COPY'; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { fbCopyOld(t); ok(); }); else { fbCopyOld(t); ok(); } }));
    bar.appendChild(fbBtn('RESET', function () { FB.blocks = []; fbNewBlock(); pre.textContent = fbText(); }));
    bar.appendChild(fbBtn('HIDE', function () { FB.hidden = true; if (FB.el) FB.el.style.display = 'none'; fbPanel(); }));
    bar.appendChild(fbBtn('CLOSE', function () { fbPanel(); }));
    P.appendChild(bar); P.appendChild(pre); document.body.appendChild(P); FB.panel = P;
  }
  function fbCopyOld(t) { try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } catch (e) {} }
  function fpsBox(now) {
    if (!FB.first) { if (!MOD.ready) return; FB.first = now; FB.loadS = now / 1000; fbNewBlock();      /* the first frame with the players' models loaded */
      try { const gl = R.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); FB.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) {}
      const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:4px;bottom:14px;z-index:50;padding:1px 4px;background:rgba(10,16,32,0.72);color:#fff;font:bold 10px/13px monospace;border:1px solid rgba(223,232,255,0.6);border-radius:3px;cursor:pointer;white-space:pre';
      fbStop(d); d.addEventListener('click', function (e) { e.stopPropagation(); fbPanel(); }); d.textContent = '-- FPS'; document.body.appendChild(d); FB.el = d; }
    const dt = FB.last ? now - FB.last : 0; FB.last = now;
    if (FB.cur && FB.cur.mode !== set.quality) fbNewBlock();
    if (!document.hidden && dt > 0 && dt < FPSBOX.GAP_MS && now - FB.first > FPSBOX.WARM * 1000) {
      const B = FB.cur, r = fbRow(B); B.frames++; B.time += dt / 1000; r.frames++; r.time += dt / 1000; if (dt > FPSBOX.SLOW_MS && !(L3D_BATT.ON && BAT.capped && dt < 2 * L3D_BATT.CALM_MS)) { B.slow++; r.slow++; } if (dt > r.max) r.max = dt;
      if (fbView() === 'SIDE') r.side += dt / 1000; else r.behind += dt / 1000; }
    if (FB.el && !FB.hidden && now - FB.txtT > 500) { FB.txtT = now; const B = FB.cur;
      FB.el.textContent = fps.val + ' FPS  ' + set.quality + '\n' + (B && B.frames ? 'avg ' + (B.frames / B.time).toFixed(0) + ' slow ' + (100 * B.slow / B.frames).toFixed(0) + '% ' + (B.time / 60).toFixed(1) + 'm' : 'warming up');
      if (FB.panel) { const pre = FB.panel.querySelector('pre'); if (pre) pre.textContent = fbText(); } }
  }
  if (typeof L3D_PACKED === 'undefined') { window.L3D_FPS = { text: fbText, open: fbPanel }; window.L3D_BATTERY = { skip: battSkip, st: BAT, cfg: L3D_BATT }; }      /* test hooks (lab page only; 1.34: the play pack leaves no globals but PPNEW and three.js's own) */

  /* ---------------- the replacement for drawWorld ---------------- */
  const orig = typeof drawWorld === 'function' ? drawWorld : null;
  let camOv = null, tagScr = [], hudInfo = null, whistleRT = 0, whistleSt = null;      /* 1.38b: when this play's whistle was first drawn (real time), for the game's line-up rhythm */      /* 1.35: the last frame's mark info, for a battery-skipped frame */
  function draw(ctx, cam, state, opt) {
    if (!R && !failed) init();
    if (failed) { if (orig) orig(ctx, cam, state, opt); ctx.fillStyle = '#ff6b6b'; ctx.font = 'bold 14px monospace'; ctx.fillText('NO WEBGL HERE: SHOWING THE 2D VIEW', 12, 110); return; }
    if (state.phase === 'dead' && whistleSt !== state) { whistleSt = state; whistleRT = realNow(); }
    if (L3D_BATT.ON && R && battSkip(state)) { if (PHONE) { phoneLink(state); phoneFit(); }      /* 1.31 battery: this screen refresh is skipped; the last 3D picture stays on screen */
      if (hudInfo) { ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); drawHud(ctx, state, opt, hudInfo); }      /* 1.35 (owner, Dec 24: "screen is going dark and sometimes flickering before the snap"): the lab paints its
                                                                                                                          whole 2D layer dark every frame, so a skipped frame must still clear it over the field (and redraw the tags), or the dark layer covers the 3D */
      return; }
    const now = performance.now(); dtR = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016; lastNow = now;
    fps.n++; if (now - fps.t0 >= 500) { fps.val = Math.round(fps.n * 1000 / (now - fps.t0)); fps.n = 0; fps.t0 = now; }
    if (lastNowP && now - lastNowP > PERF_LOG.MS && !document.hidden) { PERF_LOG.list.push({ at: new Date().toISOString().slice(11, 19), ms: Math.round(now - lastNowP), ph: state.phase, t: +(state.t || 0).toFixed(2), calls: R ? R.info.render.calls : 0, bodies: Object.keys(bodies).length, replay: !!(window.RP3D && RP3D.state.on) }); if (PERF_LOG.list.length > PERF_LOG.N) PERF_LOG.list.shift(); }
    lastNowP = now;      /* 1.9 (owner: frame rate into the 40s): the slow frames (over PERF_LOG.MS ms) are kept, and a replay mark (M) saves them with the film */
    const lab = LAB(), S = lab && lab.settings(); labCam = cam; if (lab) camHook(lab); if (PHONE) { phoneLink(state); phoneFit(); if (FPSBOX.ON) fpsBox(now); }
    /* L3D 0.2: two 3D views. The lab's own view setting picks them, so its stick directions follow: SIDE = the TV sideline view, BEHIND = behind the QB.
       RB / V steps through the lab's list (SIDE, BEHIND, ISO, FREE); ISO and FREE have no 3D view, so they jump on to the other 3D view. The page opens BEHIND. */
    if (S) {
      if (viewSeen === null) { if (!PHONE && !PACK) S.camView = 'behind'; viewSeen = S.camView; }      /* 1.16: the phone page keeps the view its link asked for */
      if (S.camView === 'iso') S.camView = viewSeen === 'behind' ? 'free' : 'behind';      /* 1.7: ISO has no 3D view; FREE does (the lab's own free camera: mouse / I J K L orbit, U O zoom, its follow and presets) */
      viewSeen = S.camView; view = S.camView === 'side' ? 'tv' : S.camView === 'free' ? 'free' : 'behind';
    }
    padSettings(); applyQuality(); resize();
    const tm = teamsNow(), fk = tm.off.nm + tm.off.lk.c + tm.def.nm + tm.def.lk.c;
    if (fk !== fieldKey) { fieldKey = fk; paintField(tm.off, tm.def); crowd.userData.recolor(tm.off.lk.c, tm.def.lk.c); }
    readEvents(state);
    camUpdate(state, dtR);
    ragStep(dtR);
    const info = updatePlayers(state, opt, dtR);
    updateMarks(state, opt, info);
    lastState = state;
    if (camTest) { camera.position.copy(V(camTest.x, camTest.y, camTest.z)); camera.up.set(0, 0, 1); camera.lookAt(V(camTest.lx, camTest.ly, camTest.lz)); camera.zoom = 1; camera.fov = 40; camera.updateProjectionMatrix(); }
    R.render(scene, camera);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    drawHud(ctx, state, opt, info); hudInfo = info;
  }
  /* called once after lab.js: puts the frame rate into the lab's debug strip (it is drawn after the world, so this runs after the lab's frame) */
  function post() {
    filmHook();      /* 1.34: the film-flags writer is the lab page's only */
    const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
    (function tick() {
      requestAnimationFrame(tick);
      const lab = LAB(), S = lab && lab.settings(); if (!S || !S.debug || failed) return;
      const W = cv.width, H = cv.height, s = 'L3D ' + L3D_VERSION + '  ' + fps.val + ' FPS  ' + set.quality + (sun && sun.castShadow ? ' SHADOWS' : '') + '  ' + (R ? R.info.render.calls + ' calls' : '');
      ctx.save(); ctx.font = 'bold 11px monospace'; const w = ctx.measureText(s).width; ctx.fillStyle = 'rgba(8,12,24,.95)'; ctx.fillRect(W - w - 16, H - 58, w + 12, 14); ctx.fillStyle = '#4ee08a'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(s, W - 8, H - 51); ctx.restore();
    })();
  }
  const PROBE_B = ['LeftFoot', 'LeftToeBase', 'RightFoot', 'RightToeBase', 'Hips', 'Head', 'LeftHand', 'RightHand', 'LeftLeg', 'RightLeg'];
  function probe() {      /* 1.4: for Claude's animation checks: every visible body's key bones in world yards (z up), its speed and what it plays */
    const out = [], v = new T.Vector3();
    for (const id in bodies) { const b = bodies[id], d = b.userData; if (!b.visible) continue; const P = d.pp; const o = { id: id, rk: d.reachK || null, rw: d.rcW ? +d.rcW.toFixed(2) : 0, st: d.stW ? +d.stW.toFixed(2) : 0, lf: d.lfW === undefined ? null : +d.lfW.toFixed(2), lfB: d.lfB ? Object.keys(d.lfB).filter(function (k) { return !!d.lfB[k]; }).join(',') : null, fl: d.fl ? { L: d.fl.L ? [d.fl.L.x, d.fl.L.y] : null, R: d.fl.R ? [d.fl.R.x, d.fl.R.y] : null } : null, sep: d.sep ? [+d.sep.x.toFixed(2), +d.sep.y.toFixed(2)] : null, sp: d.pSp, loco: d.pLoco, one: d.oneRole, oneW: d.oneW, rag: !!d.rag, w: d.w ? { idle: +d.w.idle.toFixed(2), walk: +d.w.walk.toFixed(2), run: +d.w.run.toFixed(2) } : null, root: [b.position.x, b.position.y], bn: {} };
      PROBE_B.forEach(function (n) { const bo = P ? P.obj.getObjectByName('pp_' + n) : (d.mx ? bone(d.mx, n) : null); if (bo) { bo.getWorldPosition(v); o.bn[n] = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; } });
      out.push(o); }
    return out;
  }
  function dbg(id) { const b = bodies[id]; if (!b) return null; const d = b.userData; const hp = d.helm ? d.helm.position.toArray().map(function (v) { return +v.toFixed(2); }) : null; let hd = null; if (d.head) { d.head.getWorldPosition(tv2); hd = tv2.toArray().map(function (v) { return +v.toFixed(2); }); } return { yaw: d.yaw, helmQ: d.helm ? d.helm.quaternion.toArray().map(function (v) { return +v.toFixed(2); }) : null, helm: hp, helmVis: d.helm && d.helm.visible, helmParent: d.helm && d.helm.parent && d.helm.parent.type, helmScale: d.helm && d.helm.scale.x, head: hd, top: !!d.top, root: b.position.toArray(), model: d.model, oneRole: d.oneRole, oneW: d.oneW, w: d.w, acts: Object.keys(d.one || {}).map(function (k) { return [k, d.one[k].getEffectiveWeight(), d.one[k].time, d.one[k].enabled, d.one[k].isRunning()]; }) }; }
  let camOverride = null, camTest = null;
  function walkers() { return Object.keys(bodies).map(function (k) { return bodies[k].userData; }).filter(function (d) { return d && d.walk; }); }
  function walking() { return walkers().length > 0; }
  function dbgWalk() { const w = walkers(); const d = w[0]; return { n: w.length, now: realNow(), w: d ? { t0: d.walk.t0, dur: d.walk.dur, h0: d.walk.h0 || 0, pts: !!d.walk.pts, wo: d.wOff } : null }; }
  function hurry() { const now = realNow(); walkers().forEach(function (d) { const w = d.walk; if (w.h0) return; w.kh = Math.min(1, (now - w.t0) / 1000 / w.dur); w.h0 = now; }); }
  let noWalk = false, dbgPose = null, dbgGest = null;
  function huddleSlot(state, pl) {      /* his place in his team's huddle: a ring of 11 a couple of yards across, 7 yd behind the ball (offense) or 9.5 yd past it (defense, behind the umpire), the QB / the middle linebacker at the top */
    const side = pl.side; if (side !== 'off' && side !== 'def') return null;
    const team = state.players.filter(function (q) { return q.side === side; }).sort(function (a, b) { const ka = (side === 'off' ? a.pos === 'QB' : a.pos === 'LB') ? 0 : 1, kb = (side === 'off' ? b.pos === 'QB' : b.pos === 'LB') ? 0 : 1; return ka - kb || (a.id < b.id ? -1 : 1); });
    const i = team.indexOf(pl), n = team.length; if (i < 0) return null;
    if (side === 'def') {      /* 1.8 (owner: "the defense should not huddle in the same way. they gather kind of loosely, and some are still spread out"): the signal caller, and the rest standing around him at different distances, looking his way; some DBs stay out at their spots */
      const h = hashOf(String(pl.id) + 'dh'), cyD = Math.max(9, Math.min(FW - 9, state.ball.y)), cxD = state.los + L3D_HUDDLE.DEF_CALL;
      if (i === 0) return { x: cxD, y: cyD, face: Math.PI, loose: true };      /* the caller faces the line and his men */
      if (pl.pos === 'DB' && h % 3 !== 0) return null;      /* two in three DBs don't come in */
      const ang = Math.PI + ((h % 200) / 100 - 1) * 1.75, r2 = L3D_HUDDLE.DEF_R0 + (h % 97) / 97 * L3D_HUDDLE.DEF_R1, x = cxD + Math.cos(ang) * r2, y = cyD + Math.sin(ang) * r2 * 1.3;
      return { x: x, y: y, face: Math.atan2(cyD - y, cxD - x) + ((h % 50) / 50 - 0.5) * 0.7, loose: true, late: (h % 9) / 10 };
    }
    const cy = Math.max(9, Math.min(FW - 9, state.ball.y)), cx = side === 'off' ? state.los - L3D_HUDDLE.OFF_BACK : state.los + L3D_HUDDLE.DEF_OUT, dir = side === 'off' ? 1 : -1;      /* the top of the ring faces the line */
    const a = Math.PI * (dir > 0 ? 0 : 1) + (i / n) * Math.PI * 2, R2 = L3D_HUDDLE.R, x = cx + Math.cos(a) * R2, y = cy + Math.sin(a) * R2;
    return { x: x, y: y, face: Math.atan2(cy - y, cx - x) };
  }
  /* 1.34 (bulletin #341): the view mounted by the play pack (PPNEW.view), and freed again */
  function mount(o) {      /* o: { canvas, teams: { off, def } (nm, lk.c, lk.d), quality 'HIGH'|'LOW', shadows, flip, cam 'behind'|'side' } */
    PACK = o; if (o.quality === 'LOW' || o.quality === 'HIGH') set.quality = o.quality; if (typeof o.shadows === 'boolean') set.shadows = o.shadows; if (typeof o.flip === 'boolean') set.flip = o.flip;
    set.cone = false; viewSeen = null; lastState = null; camS = null; fieldKey = ''; lastNow = 0; if (!R) { failed = false; init(); } return !failed;
  }
  function dispose() {      /* frees every graphics-card copy (geometry, material, texture, skeleton, shadow map) and the WebGL context. The scene stays in memory, so mounting again re-uses it */
    if (!R) return; const tex = new Set();
    scene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.skeleton) o.skeleton.dispose(); const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      ms.forEach(function (m) { for (const k in m) { const v = m[k]; if (v && v.isTexture) tex.add(v); } if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) tex.add(v); } m.dispose(); }); });
    if (scene.background && scene.background.isTexture) tex.add(scene.background); tex.forEach(function (t) { t.dispose(); });
    if (sun && sun.shadow && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    R.renderLists.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) {} R = null; glCanvas = null; lastState = null; camS = null; lastNow = 0;
  }
  function memory() { return R ? { geometries: R.info.memory.geometries, textures: R.info.memory.textures, programs: R.info.programs ? R.info.programs.length : 0, calls: R.info.render.calls } : null; }
  function jmpOff(j) { const k = Math.min(1, (realNow() - j.t0) / 350), e = 1 - k * k * (3 - 2 * k); return { x: j.x * e, y: j.y * e }; }      /* 1.6 (owner: "they should already be back on the line after a replay"): set when an instant replay closes; the next play's players start on their spots */
  return { camOverride: function (fn) { camOv = fn; }, isPhone: function () { return PHONE; }, look: function () { return { quality: set.quality, shadows: set.shadows, flip: !!set.flip }; }, camPos: function () { return camera ? [+camera.position.x.toFixed(4), +camera.position.y.toFixed(4), +camera.position.z.toFixed(4), +camera.zoom.toFixed(4)] : null; }, source: function (fn) { SRC = fn; }, mount: mount, dispose: dispose, memory: memory, ready: function () { return !!MOD.ready && (!PP_KINDS.PLAYER.data || set.bodies !== 'PLAYER' || !!MOD.pp.PLAYER); }      /* 1.39: and the football player model, so the first play isn't drawn with stand-ins */, failed: function () { return failed; }, setView: function (v) { view = v === 'side' ? 'tv' : 'behind'; }, setFlip: function (on) { set.flip = !!on; }, tagsScr: function () { return tagScr.filter(Boolean).map(function (t) { return { i: t.i, id: t.id, x: t.x, y: t.y, r: t.r }; }); }, flipped: function () { return !!set.flip; }, project: function (x, y, z) { return scr(x, y, z || 0, hudW, hudH); }, clipFeet: function (role) { const c = MOD.foot[role]; if (!c) return null; const m = T.SkeletonUtils.clone(MOD.gltf.scene), mx = new T.AnimationMixer(m); mx.clipAction(c).play(); const L = bone(m, 'LeftToeBase'), Rb = bone(m, 'RightToeBase'), H = bone(m, 'Hips'), v = new T.Vector3(), out = [];
      for (let t = 0; t <= c.duration; t += 1 / 30) { mx.setTime(t); m.updateMatrixWorld(true); const l = L.getWorldPosition(new T.Vector3()), r = Rb.getWorldPosition(new T.Vector3()), h = H.getWorldPosition(new T.Vector3()); out.push([+t.toFixed(2), +l.x.toFixed(2), +l.y.toFixed(2), +l.z.toFixed(2), +r.x.toFixed(2), +r.y.toFixed(2), +r.z.toFixed(2), +h.x.toFixed(2), +h.y.toFixed(2), +h.z.toFixed(2)]); } return out; },
    pose: function (o) { dbgPose = o; }, gest: function (o) { dbgGest = o; }, roles: function (ids) { const r = {}; (ids || Object.keys(bodies)).forEach(function (id) { const d = bodies[id] && bodies[id].userData; if (d) r[id] = { one: d.oneRole, w: +(d.oneW || 0).toFixed(2), tk: +(d.tuckW || 0).toFixed(2), rs: +(d.rs || 0).toFixed(1), wrap: d.wrapR || null, pin: !!d.pin, fall: d.fall || 0, rag: !!d.rag, z: +bodies[id].position.z.toFixed(2), hk: +(d.hitK || 0).toFixed(2), hoff: +(d.hitOff || 0).toFixed(2), brx: d.body ? +d.body.rotation.x.toFixed(2) : null, bry: d.body ? +d.body.rotation.y.toFixed(2) : null, jmp: d.jmp ? 1 : 0, ov: d.ovRole || null }; }); return r; }, yaws: function () { const r = {}; for (const id in bodies) { const d = bodies[id].userData; if (d && d.yaw !== undefined) r[id] = +d.yaw.toFixed(3); } return r; }, ctr: function (id, move) { ev.ctr = ev.ctr || {}; const st = LAB() && LAB().sim.state; ev.ctr[id] = { t: st ? st.t : 0, move: move || 'speed' }; }, sig: function () { const r = {}; for (const id in bodies) { const d = bodies[id].userData; if (d && d.gsW > 0.3 && d.gsLast) r[id] = d.gsLast.kind; } return r; }, noWalk: function () { noWalk = true; Object.keys(bodies).forEach(function (k) { const d = bodies[k].userData; if (d) { d.walk = null; d.wOff = null; } }); }, walking: walking, dbgWalk: dbgWalk, hurry: hurry, setEvents: function (o) { evSrc = o; }, camera: function () { return camera; }, geoCache: geoCache, camAt: function (o) { camOverride = o; }, perf: function () { return PERF_LOG.list.slice(); }, camTest: function (o) { camTest = o; }, flags: function () { return { cur: FLAGS.cur.slice(), prev: FLAGS.prev.slice() }; }, kp: function () {      /* 1.25 test hook (video measuring): per body the drawn joints in world yards, z up: head, L/R shoulder, elbow, wrist, hip, knee, ankle */
      const r = {}, v = new THREE.Vector3(), N = ['Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'];
      for (const id in bodies) { const bd = bodies[id], P = bd.userData && bd.userData.pp; if (!P || !bd.visible) continue; bd.updateMatrixWorld(true); const o = [];
        for (let i = 0; i < N.length; i++) { const bn = P.bones[N[i]]; if (!bn) { o.push(null); continue; } bn.getWorldPosition(v); o.push([+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]); }
        r[id] = o; } return r; }, qa: function () {      /* 1.10: the motion report's sample: per body [id, root x, root y, yaw, hips x,y,z, head x,y,z, lowest foot z, clip, clip weight, loco, leg speed, on-screen speed, pinned] */
      const out = [], v = new T.Vector3();
      for (const id in bodies) { const b = bodies[id], d = b.userData; if (!b.visible || !d.pp) continue; const B = d.pp.bones; if (!B || !B.Hips) continue;
        B.Hips.getWorldPosition(v); const h = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; let hd = h; if (B.Head) { B.Head.getWorldPosition(v); hd = [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; }
        let fz = 9; ['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].forEach(function (n) { if (B[n]) { B[n].getWorldPosition(v); fz = Math.min(fz, v.z); } });
        out.push([id, +b.position.x.toFixed(3), +b.position.y.toFixed(3), +(d.yaw || 0).toFixed(3), h[0], h[1], h[2], hd[0], hd[1], hd[2], +fz.toFixed(3), d.oneRole || '', +(d.oneW || 0).toFixed(2), d.pLoco || '', +(d.pSp || 0).toFixed(2), +(d.rsF || d.rs || 0).toFixed(2), d.pin ? 1 : 0]); }
      return out; }, jersey: function (pl) { return jerseyNo(pl); }, ragSteps: function (n) { for (let i = 0; i < n; i++) ragStep(1 / 60); }, mod: MOD, dbg: dbg, probe: probe, body: function (id) { return bodies[id] || null; }, draw: draw, post: post, settings: set, info: function () { return { fps: fps.val, calls: R ? R.info.render.calls : 0, tris: R ? R.info.render.triangles : 0, bodies: Object.keys(bodies).length, failed: failed, view: view, rags: Object.keys(bodies).filter(function (k) { return bodies[k].userData.rag; }).length, models: MOD.ready, ref: MOD.ref, clips: Object.keys(MOD.foot), marks: MOD.mark, mode: set.bodies, cam: camS ? { px: camS.px, py: camS.py, zm: camS.zm } : null, ball: M.ball ? { vis: M.ball.visible, p: M.ball.position.toArray().map(function (v) { return +v.toFixed(2); }), k: M.ballK, trail: M.trail ? M.trail.userData.pts.length : 0 } : null }; } };
})();
/* the one drawing call the lab makes for the world, now in 3D */

