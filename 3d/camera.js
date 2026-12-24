/* camera.js - a camera is an object { name, project(x,y,z) -> {x,y,s,k}, facing(angle), update(state,dt), resize(w,h) }.
   x,y,z are WORLD yards (z = height). Result: screen x,y plus s = pixels per yard along the field and k = vertical squeeze of the ground plane.
   Render code uses ONLY this; a BEHIND camera can replace SIDE without touching the sim or the render logic. */
/* v0.28: SNAP ZOOM. Before the snap every camera (SIDE, BEHIND, ISO) is closer by PC_SNAPZ.pre; at the snap it eases back out to 1 over about half a second.
   The lab sets PC_SNAPZ.pre from SETTINGS > SNAP ZOOM (1 = off). Drawing only: the sim never sees it. */
const PC_SNAPZ = { pre: 1.25, yac: 1.55, wide: 0.55, out: false, rate: 4 };      /* wide: RT held before the snap (v0.37) */
function snapZoomStep(cam, state, dt) { const t = state.phase === 'pre' ? (PC_SNAPZ.out ? PC_SNAPZ.wide : PC_SNAPZ.pre) : (state.yac && !state.run && state.ball.state === 'carried' ? PC_SNAPZ.yac : 1);      /* v0.34: after a catch it zooms in on the receiver */ if (cam.zm === undefined) cam.zm = t; cam.zm += (t - cam.zm) * Math.min(1, PC_SNAPZ.rate * dt); }
function snapZoomSet(cam, state) { cam.zm = state.phase === 'pre' ? PC_SNAPZ.pre : 1; }
const PC_SIDECAM = { QB_EDGE: 6 };      /* v1.69: how far inside the left edge the SIDE view keeps a QB who holds the ball */
function makeSideCamera(W, H) {
  const cam = { name: 'SIDE', W: W, H: H, ppy: 17, K: 0.403, camX: 45, cy: 288, zK: 0.95 }; /* K = the phone game's sideways squeeze */
  cam.project = function (x, y, z) {
    const s = cam.ppy * (cam.zm || 1);
    return { x: cam.W / 2 + (x - cam.camX) * s, y: cam.cy + (y - CFG.FIELD_W / 2) * s * cam.K - (z || 0) * s * cam.zK, s: s, k: cam.K };
  };
  /* sprite facing label for this camera: left, right, toward (the camera) or away */
  cam.facing = function (angle) { return Math.cos(angle) >= 0 ? 'right' : 'left'; };
  cam.depthKey = function (pl) { return pl.y; };
  cam.update = function (state, dt) {      /* v1.69 (#372): WHAT to follow comes from director.js (one director for every view); the lens stays here */
    const f = playDirector(state, cam.dm || (cam.dm = {}), { lastThrow: cam.land || null });
    snapZoomStep(cam, state, dt);
    const vis = cam.W / (cam.ppy * (cam.zm || 1)), lo = vis / 2 - 8, hi = CFG.FIELD_LEN - vis / 2 + 8;
    let tx = state.los + 8;
    if (f.mode !== 'pre') {
      const b = state.ball; tx = (b.state === 'air' || b.state === 'carried') ? (f.lead ? Math.max(f.ball.x + 4, f.lead.x) : f.ball.x + 4) : state.los + 6;      /* in the air: lead toward the landing (never behind ball + 4) */
      if (f.mode === 'drop' && f.qb) tx = Math.min(tx, f.qb.x + vis / 2 - PC_SIDECAM.QB_EDGE);      /* the QB holding the ball stays in the picture, QB_EDGE yd inside the left edge (a deep drop, a scramble back) */
    }
    tx = Math.max(lo, Math.min(hi, tx));
    cam.camX += (tx - cam.camX) * Math.min(1, 3.5 * dt);
  };
  cam.snapTo = function (state) { cam.camX = state.los + 8; cam.dm = {}; snapZoomSet(cam, state); };
  /* a stick direction on the screen (right and down positive) -> a direction in the world (x downfield, y across). Side view: the map as drawn, so unchanged. */
  cam.aimDir = function (sx, sy) { return { x: sx, y: sy }; };
  cam.resize = function (w, h) { cam.W = w; cam.H = h; };
  return cam;
}
/* BEHIND (v0.7): a perspective camera behind the QB, looking downfield (+x), tilted down. Screen right = world +y (the side view turned a quarter turn, not mirrored).
   Camera position = QB x minus params.dist, height params.height, laterally on the QB; params = { dist, height, zoom } are set by the lab from the settings.
   project(x, y, z) -> { x, y, s, k, sz, hide }: s = pixels per yard across at that depth, sz = pixels per yard of height, k = squeeze of a circle on the ground (its height / its width),
   hide = the point is behind or too close to the lens. Pure maths, no drawing. */
function makeBehindCamera(W, H) {
  const cam = { name: 'BEHIND', persp: true, W: W, H: H, params: { dist: PC_CAM.DIST, height: PC_CAM.HEIGHT, zoom: 1 }, px: 30, py: CFG.FIELD_W / 2, phi: 0.3, f: 600, sinP: 0, cosP: 1, hy: 0, nearX: 0, ready: false };
  cam.pz = function () { return cam.params.height; };
  cam.refresh = function () {
    const P = cam.params;
    cam.f = (cam.W / 2) / Math.tan(PC_CAM.HFOV * Math.PI / 360) * P.zoom * (cam.zm || 1);
    cam.phi = Math.atan2(P.height, P.dist + PC_CAM.LOOK_AHEAD); cam.sinP = Math.sin(cam.phi); cam.cosP = Math.cos(cam.phi);
    cam.hy = cam.H * PC_CAM.HORIZON;
    cam.nearX = cam.px + (PC_CAM.NEAR - P.height * cam.sinP) / cam.cosP;   /* the ground nearer than this is behind the lens */
  };
  cam.project = function (x, y, z) {
    const zz = z || 0, rx = x - cam.px, ry = y - cam.py, h = cam.params.height - zz;
    let d = rx * cam.cosP + h * cam.sinP; const u = rx * cam.sinP - h * cam.cosP, hide = d < PC_CAM.NEAR; if (hide) d = PC_CAM.NEAR;
    const len = Math.sqrt(rx * rx + ry * ry + h * h) || 1, s = cam.f / d;
    return { x: cam.W / 2 + s * ry, y: cam.hy - s * u, s: s, k: Math.max(0.05, Math.min(1, h / len)), sz: s * rx / d > 0 ? s * Math.max(0.4, rx / d) : s, hide: hide };
  };
  /* sprite facing label: away (showing his back), toward (showing his face), left or right on the screen */
  cam.facing = function (angle) { const c = Math.cos(angle), n = Math.sin(angle); if (c > 0.55) return 'away'; if (c < -0.55) return 'toward'; return n >= 0 ? 'right' : 'left'; };
  /* stick up = downfield (+x), stick right = screen right (+y), stick down = back toward the camera */
  cam.aimDir = function (sx, sy) { return { x: -sy, y: sx }; };
  cam.depthKey = function (pl) { return -pl.x; };   /* drawn small to large: far (large x) first */
  cam.update = function (state, dt) {
    const f = playDirector(state, cam.dm || (cam.dm = {}), { lastThrow: cam.land || null }), qb = f.qb || cam.qbOf(state); if (!qb) return;      /* v1.69 (#372): what to follow from director.js */
    let tx = qb.x, ty = qb.y;
    if (f.mode === 'run' || f.mode === 'yac') { tx = f.focus.x; ty = f.focus.y; }      /* v0.9: on a run the camera follows the runner; v0.40: after a catch it follows the receiver the same way */
    else if (state.phase !== 'pre') { const b = state.ball; if (b.state === 'air' || b.state === 'carried') { tx += (b.x - qb.x) * PC_CAM.BALL_PULL; ty += (b.y - qb.y) * PC_CAM.BALL_PULL; } }
    tx -= cam.params.dist; ty = Math.max(PC_CAM.LAT_MIN, Math.min(CFG.FIELD_W - PC_CAM.LAT_MIN, ty));
    if (!cam.ready) { cam.px = tx; cam.py = ty; cam.ready = true; }
    cam.px += (tx - cam.px) * Math.min(1, PC_CAM.FOLLOW_X * dt); cam.py += (ty - cam.py) * Math.min(1, PC_CAM.FOLLOW_Y * dt);
    snapZoomStep(cam, state, dt); cam.refresh();
  };
  cam.qbOf = function (state) { for (let i = 0; i < state.players.length; i++) if (state.players[i].side === 'off' && state.players[i].pos === 'QB') return state.players[i]; return null; };
  cam.snapTo = function (state) { cam.dm = {}; const qb = cam.qbOf(state); if (qb) { cam.px = qb.x - cam.params.dist; cam.py = Math.max(PC_CAM.LAT_MIN, Math.min(CFG.FIELD_W - PC_CAM.LAT_MIN, qb.y)); cam.ready = true; } snapZoomSet(cam, state); cam.refresh(); };
  cam.resize = function (w, h) { cam.W = w; cam.H = h; cam.refresh(); };
  cam.refresh();
  return cam;
}

/* v1.08 PHONE TEST (bulletin #293): the camera for a phone-size box. Every number the owner may want changed is here.
   MARGIN: yards kept round what it frames; PPY_MIN / PPY_MAX: the zoom limits in pixels per yard (phone CSS px); EASE: how fast it moves (per s);
   CARRY_X / CARRY_Y: the box round a ball carrier; AIR_EXTRA: yards added round the ball and its landing spot; K: the side view's squeeze (as SIDE). */
const PC_PHONECAM = { HEAD_Y: 5, MARGIN: 2, PPY_MIN: 7, PPY_MAX: 26, EASE: 2.5, CARRY_X: 9, CARRY_Y: 6, AIR_EXTRA: 3, K: 0.403, ZK: 0.95, BANNER: 31, ARROW: 13, TAG_MIN: 22 };
function makePhoneSideCamera(W, H) {
  const P = PC_PHONECAM, cam = { name: 'PHONE SIDE', phone: true, W: W, H: H, K: P.K, zK: P.ZK, s: 10, camX: 40, camY: CFG.FIELD_W / 2, ready: false, zm: 1 };
  cam.ppy = 10;
  cam.project = function (x, y, z) { const s = cam.s; return { x: cam.W / 2 + (x - cam.camX) * s, y: cam.H / 2 + (y - cam.camY) * s * cam.K - (z || 0) * s * cam.zK, s: s, k: cam.K }; };
  cam.facing = function (angle) { return Math.cos(angle) >= 0 ? 'right' : 'left'; };
  cam.depthKey = function (pl) { return pl.y; };
  cam.aimDir = function (sx, sy) { return { x: sx, y: sy }; };
  cam.box = function (state) {      /* the world rectangle it wants in view, for this moment of the play */
    const pl = state.players, el = function (p) { return p.side === 'off' && p.pos !== 'OL'; }, b = state.ball;
    const f = playDirector(state, cam.dm || (cam.dm = {}), { lastThrow: cam.land || null }), car = f.keep.filter(function (k) { return k.who === 'carrier'; })[0];      /* v1.69 (#372): who stays in the picture comes from director.js (f.keep) */
    let pts = [], m = P.MARGIN;
    if (state.phase === 'pre' || state.phase === 'dead') pts = pl.filter(function (p) { return p.side === 'off'; });      /* the formation (and after the whistle, ease back out to the offense) */
    else if (car) { pts = [{ x: car.x - P.CARRY_X * 0.4, y: car.y - P.CARRY_Y }, { x: car.x + P.CARRY_X, y: car.y + P.CARRY_Y }]; m = 0; }
    else if (f.mode === 'air') { pts = f.keep.filter(function (k) { return k.who === 'ball' || k.who === 'land'; }); if (pts.length < 2) pts.push(b); m = P.AIR_EXTRA; }      /* cam.land: the throw's spot (the lab sets it) */
    else { pts = f.keep.filter(function (k) { return k.who === 'qb' || k.who === 'rec'; }); if (!pts.length) pts = pl.filter(el); }      /* the dropback: the QB and every eligible, so the routes stay in view as long as they can */
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pts.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    return { x0: x0 - m, x1: x1 + m, y0: y0 - m - P.HEAD_Y, y1: y1 + m };      /* HEAD_Y: a figure stands up the screen from his feet, so the top man needs his height (in field yards of this squeezed view) above him */
  };
  cam.target = function (state) {
    const bx = cam.box(state), w = Math.max(4, bx.x1 - bx.x0), h = Math.max(3, bx.y1 - bx.y0);
    const s = Math.max(P.PPY_MIN, Math.min(P.PPY_MAX, Math.min(cam.W / w, cam.H / (h * cam.K + 2.2 * cam.zK))));
    return { s: s, x: (bx.x0 + bx.x1) / 2, y: Math.max(cam.H / 2 / (s * cam.K) - 4, Math.min(CFG.FIELD_W - cam.H / 2 / (s * cam.K) + 4, (bx.y0 + bx.y1) / 2)) };
  };
  cam.update = function (state, dt) { const t = cam.target(state); if (!cam.ready) { cam.s = t.s; cam.camX = t.x; cam.camY = t.y; cam.ready = true; } const k = Math.min(1, P.EASE * dt); cam.s += (t.s - cam.s) * k; cam.camX += (t.x - cam.camX) * k; cam.camY += (t.y - cam.camY) * k; cam.ppy = cam.s; };
  cam.snapTo = function (state) { cam.ready = false; cam.dm = {}; cam.update(state, 0); };
  cam.resize = function (w, h) { cam.W = w; cam.H = h; };
  return cam;
}

/* v1.05 DEF BEHIND: PLAY DEFENSE's camera, behind the defense looking back at the offense (-x): the BEHIND camera turned round. Screen right = world -y.
   It sits params.dist behind a spot SPOT yd past the ball (the middle of the defense) before the snap, then follows the ball the same way. */
function makeDefBehindCamera(W, H) {
  const cam = { name: 'DEF BEHIND', persp: true, W: W, H: H, params: { dist: PC_CAM.DIST, height: PC_CAM.HEIGHT, zoom: 1, spot: 14 }, px: 60, py: CFG.FIELD_W / 2, phi: 0.3, f: 600, sinP: 0, cosP: 1, hy: 0, ready: false };
  cam.pz = function () { return cam.params.height; };
  cam.refresh = function () {
    const P = cam.params;
    cam.f = (cam.W / 2) / Math.tan(PC_CAM.HFOV * Math.PI / 360) * P.zoom * (cam.zm || 1);
    cam.phi = Math.atan2(P.height, P.dist + PC_CAM.LOOK_AHEAD); cam.sinP = Math.sin(cam.phi); cam.cosP = Math.cos(cam.phi); cam.hy = cam.H * PC_CAM.HORIZON;
    cam.nearX = cam.px - (PC_CAM.NEAR - P.height * cam.sinP) / cam.cosP; cam.rev = true;      /* the ground beyond this x is behind the lens (render.js drawFieldPersp reads rev) */
  };
  cam.project = function (x, y, z) {
    const zz = z || 0, rx = cam.px - x, ry = cam.py - y, h = cam.params.height - zz;
    let d = rx * cam.cosP + h * cam.sinP; const u = rx * cam.sinP - h * cam.cosP, hide = d < PC_CAM.NEAR; if (hide) d = PC_CAM.NEAR;
    const len = Math.sqrt(rx * rx + ry * ry + h * h) || 1, s = cam.f / d;
    return { x: cam.W / 2 + s * ry, y: cam.hy - s * u, s: s, k: Math.max(0.05, Math.min(1, h / len)), sz: s * rx / d > 0 ? s * Math.max(0.4, rx / d) : s, hide: hide };
  };
  cam.facing = function (angle) { const c = Math.cos(angle), n = Math.sin(angle); if (c < -0.55) return 'away'; if (c > 0.55) return 'toward'; return n >= 0 ? 'left' : 'right'; };
  cam.aimDir = function (sx, sy) { return { x: sy, y: -sx }; };      /* stick up = toward the offense (-x), stick right = screen right (-y) */
  cam.depthKey = function (pl) { return pl.x; };      /* far (small x) first */
  cam.target = function (state) {
    const b = state.ball, f = playDirector(state, cam.dm || (cam.dm = {}), { lastThrow: cam.land || null }); let tx = state.los + cam.params.spot, ty = b && b.y !== undefined ? b.y : CFG.FIELD_W / 2;      /* v1.69 (#372): director.js */
    if (f.mode !== 'pre' && b && (b.state === 'air' || b.state === 'carried')) { tx = Math.max(f.ball.x + 3, tx - 4); ty = f.ball.y; }
    return { x: tx + cam.params.dist, y: Math.max(PC_CAM.LAT_MIN, Math.min(CFG.FIELD_W - PC_CAM.LAT_MIN, ty)) };
  };
  cam.update = function (state, dt) {
    const t = cam.target(state); if (!cam.ready) { cam.px = t.x; cam.py = t.y; cam.ready = true; }
    cam.px += (t.x - cam.px) * Math.min(1, PC_CAM.FOLLOW_X * dt); cam.py += (t.y - cam.py) * Math.min(1, PC_CAM.FOLLOW_Y * dt);
    snapZoomStep(cam, state, dt); cam.refresh();
  };
  cam.snapTo = function (state) { const t = cam.target(state); cam.px = t.x; cam.py = t.y; cam.ready = true; snapZoomSet(cam, state); cam.refresh(); };
  cam.resize = function (w, h) { cam.W = w; cam.H = h; cam.refresh(); };
  cam.refresh();
  return cam;
}

/* v0.16: ONE general camera for the views that look at the field from any side: ISO (orthographic, a fixed high corner) and, later, FREE (an orbit camera, perspective).
   World: x downfield, y across, z up. The camera looks at the point (lx, ly, 0) with a horizontal heading `yaw` (0 = looking downfield, +90 = looking toward +y, i.e. from the left sideline)
   and looks down by `pitch`. Unit vectors: F (looking) = (cp fx, cp fy, -sp), R (screen right) = (-fy, fx, 0), U (screen up) = (sp fx, sp fy, cp), with (fx, fy) = (cos yaw, sin yaw).
   project(x, y, z) -> { x, y, s, k, sz, hide, d }: s = pixels per yard across the field at that point, k = squeeze of a circle lying on the grass (its height / its width), sz = pixels per yard of height for a standing figure,
   hide = nearer than the lens (perspective only), d = depth along the line of sight (bigger = further away). Pure maths, no drawing. */
function makeGenCamera(W, H, kind) {
  const iso = kind === 'ISO', N = PC_CAM2;
  const cam = { name: kind, gen: true, ortho: iso, persp: false, W: W, H: H, cy: H * 0.49, yaw: iso ? Math.PI / 4 : 0, pitch: (iso ? 32 : N.FREE_DEF.pitch) * Math.PI / 180, dist: iso ? 200 : N.FREE_DEF.dist, fov: N.FOV_DEF, zoom: 1,
    scale: 12, lx: 40, ly: CFG.FIELD_W / 2, lz: 0, follow: 'FOLLOW', aim: 'SCREEN', ready: false, fx: 1, fy: 0, rx: 0, ry: 1, sp: 0, cp: 1, ex: 0, ey: 0, ez: 0, f: 500 };
  cam.refresh = function () {
    if (!iso && cam.clampFree) cam.clampFree();
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    cam.fx = c; cam.fy = s; cam.rx = -s; cam.ry = c; cam.sp = Math.sin(cam.pitch); cam.cp = Math.cos(cam.pitch);
    cam.ex = cam.lx - cam.cp * c * cam.dist; cam.ey = cam.ly - cam.cp * s * cam.dist; cam.ez = cam.lz + cam.sp * cam.dist;
    cam.f = (cam.W / 2) / Math.tan(cam.fov * Math.PI / 360);
    if (cam.ortho) { cam.scale = cam.fit() * cam.zoom * (cam.zm || 1); cam.cy = N.ISO_TOP_BAR + (cam.H - N.ISO_USABLE_Y) / 2 + cam.fitMid * cam.scale; }
  };
  /* ISO: pixels per yard so that the LOS - 8 yd to the LOS + 25 yd, the whole width and the height of a standing man fit the canvas (zoom 1) */
  cam.fit = function () {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    [-N.ISO_HALF_LEN, N.ISO_HALF_LEN].forEach(function (dx) { [-CFG.FIELD_W / 2, CFG.FIELD_W / 2].forEach(function (dy) { [0, N.ISO_TOP].forEach(function (z) {
      const xr = cam.rx * dx + cam.ry * dy, yu = cam.sp * (cam.fx * dx + cam.fy * dy) + cam.cp * z;
      x0 = Math.min(x0, xr); x1 = Math.max(x1, xr); y0 = Math.min(y0, yu); y1 = Math.max(y1, yu);
    }); }); });
    cam.fitMid = (y0 + y1) / 2;      /* the box is centred between the top bar and the debug strip: the screen row of its middle */
    return Math.min(cam.W * N.ISO_FIT_X / (x1 - x0), (cam.H - N.ISO_USABLE_Y) / (y1 - y0));
  };
  /* a world point in camera terms: xr = to the right, yu = up the screen, d = along the line of sight */
  cam.toCam = function (x, y, z) {
    const dx = x - cam.lx, dy = y - cam.ly, dz = (z || 0) - cam.lz, g = cam.fx * dx + cam.fy * dy;
    return { xr: cam.rx * dx + cam.ry * dy, yu: cam.sp * g + cam.cp * dz, d: cam.dist + cam.cp * g - cam.sp * dz };
  };
  cam.sc = function (q) { if (cam.ortho) return { x: cam.W / 2 + q.xr * cam.scale, y: cam.cy - q.yu * cam.scale }; const s = cam.f / q.d; return { x: cam.W / 2 + s * q.xr, y: cam.cy - s * q.yu }; };
  cam.project = function (x, y, z) {
    const q = cam.toCam(x, y, z);
    if (cam.ortho) { const s = cam.scale; return { x: cam.W / 2 + q.xr * s, y: cam.cy - q.yu * s, s: s, k: cam.sp, sz: s * cam.cp, hide: false, d: q.d }; }
    let d = q.d; const hide = d < N.NEAR; if (hide) d = N.NEAR;
    const s = cam.f / d, hgt = cam.ez - (z || 0), len = Math.sqrt((x - cam.ex) * (x - cam.ex) + (y - cam.ey) * (y - cam.ey) + hgt * hgt) || 1;
    return { x: cam.W / 2 + s * q.xr, y: cam.cy - s * q.yu, s: s, k: Math.max(0.05, Math.min(1, hgt / len)), sz: Math.max(0.2 * s, s * (cam.cp * d + q.yu * cam.sp) / d), hide: hide, d: q.d };
  };
  /* the ground point (z = 0) under a screen point; null when the ray misses the grass (above the horizon) */
  cam.unproject = function (sx, sy) {
    const xr = (sx - cam.W / 2), yu = (cam.cy - sy);
    if (cam.ortho) { const a = (yu / cam.scale) / cam.sp, b = xr / cam.scale; return { x: cam.lx + a * cam.fx + b * cam.rx, y: cam.ly + a * cam.fy + b * cam.ry }; }
    /* ray: direction = F f + R xr + U yu (camera terms), from the eye */
    const dx = cam.cp * cam.fx * cam.f + cam.rx * xr + cam.sp * cam.fx * yu, dy = cam.cp * cam.fy * cam.f + cam.ry * xr + cam.sp * cam.fy * yu, dz = -cam.sp * cam.f + cam.cp * yu;
    if (dz >= -1e-9) return null;
    const t = -cam.ez / dz; return { x: cam.ex + dx * t, y: cam.ey + dy * t };
  };
  cam.depthOf = function (x, y, z) { return cam.toCam(x, y, z).d; };
  cam.depthKey = function (pl) { return -cam.depthOf(pl.x, pl.y, 0); };   /* drawn small to large: the far player first */
  /* sprite facing label by the angle between where he faces and where the camera looks: away (his back), toward (his face), left / right, and the four diagonals (awayL awayR towardL towardR) */
  cam.facing = function (angle) {
    let r = angle - cam.yaw; r = Math.atan2(Math.sin(r), Math.cos(r));
    const a = Math.abs(r) * 180 / Math.PI, sd = r >= 0 ? 'R' : 'L';
    if (a < 22.5) return 'away'; if (a < 67.5) return 'away' + sd; if (a < 112.5) return r >= 0 ? 'right' : 'left'; if (a < 157.5) return 'toward' + sd; return 'toward';
  };
  /* stick -> field. SCREEN: up = the ground direction that is up the screen, right = screen right. FIELD: the nearest field axis (a tie goes to downfield): up = that axis, right = a quarter turn from it */
  cam.axis = function () {
    const C = [[1, 0], [0, 1], [0, -1], [-1, 0]]; let best = C[0], bd = -2;
    C.forEach(function (c) { const d = c[0] * cam.fx + c[1] * cam.fy; if (d > bd + 1e-9) { bd = d; best = c; } });
    return best;
  };
  cam.aimDir = function (sx, sy) {
    let fx = cam.fx, fy = cam.fy;
    if (cam.aim === 'FIELD') { const a = cam.axis(); fx = a[0]; fy = a[1]; }
    return { x: sx * -fy + -sy * fx, y: sx * fx + -sy * fy };
  };
  /* near-plane clipping, so a long strip of grass or a line passing under the lens is cut instead of folded over */
  cam.clipSeg = function (x0, y0, z0, x1, y1, z1) {
    let a = cam.toCam(x0, y0, z0), b = cam.toCam(x1, y1, z1);
    if (!cam.ortho) {
      const n = N.NEAR; if (a.d < n && b.d < n) return null;
      const cut = function (p, q) { const t = (n - p.d) / (q.d - p.d); return { xr: p.xr + (q.xr - p.xr) * t, yu: p.yu + (q.yu - p.yu) * t, d: n }; };
      if (a.d < n) a = cut(a, b); else if (b.d < n) b = cut(b, a);
    }
    return [cam.sc(a), cam.sc(b)];
  };
  cam.clipPoly = function (pts) {
    let L = pts.map(function (p) { return cam.toCam(p[0], p[1], p[2] || 0); });
    if (!cam.ortho) {
      const n = N.NEAR, o = [];
      for (let i = 0; i < L.length; i++) {
        const a = L[i], b = L[(i + 1) % L.length], ain = a.d >= n, bin = b.d >= n;
        if (ain) o.push(a);
        if (ain !== bin) { const t = (n - a.d) / (b.d - a.d); o.push({ xr: a.xr + (b.xr - a.xr) * t, yu: a.yu + (b.yu - a.yu) * t, d: n }); }
      }
      L = o;
    }
    return L.map(cam.sc);
  };
  /* ---- following ---- */
  cam.qbOf = function (state) { for (let i = 0; i < state.players.length; i++) if (state.players[i].side === 'off' && state.players[i].pos === 'QB') return state.players[i]; return null; };
  cam.target = function (state) {
    const b = state.ball;
    if (iso) {
      let tx = state.los + N.ISO_AHEAD;
      if (state.phase !== 'pre' && (b.state === 'air' || b.state === 'carried')) tx = Math.max(tx, b.x + N.ISO_BALL_AHEAD);
      const ty = state.phase !== 'pre' && (state.yac || state.run) && b.state === 'carried' ? CFG.FIELD_W / 2 + (b.y - CFG.FIELD_W / 2) * 0.8 : CFG.FIELD_W / 2;      /* v0.40: after a catch (and on a run) ISO also slides across toward the ball */
      return { x: Math.min(tx, N.ISO_FIELD_MAX), y: ty };
    }
    /* FREE, FOLLOW: the LOS before the snap; then the ball (a little ahead of the QB while he holds it, a little ahead of it in the air or in a runner's hands) */
    if (state.phase === 'pre') return { x: state.los + 3, y: b.y };
    if (b.state === 'air' || b.state === 'carried') return { x: b.x + 2, y: b.y };
    const qb = cam.qbOf(state); return { x: (qb ? qb.x : b.x) + N.FREE_AHEAD, y: b.y };
  };
  cam.update = function (state, dt) {
    if (iso) {
      const t = cam.target(state); if (!cam.ready) { cam.lx = t.x; cam.ly = t.y; cam.ready = true; }
      cam.lx += (t.x - cam.lx) * Math.min(1, N.ISO_FOLLOW * dt); cam.ly += (t.y - cam.ly) * Math.min(1, N.ISO_FOLLOW * dt); snapZoomStep(cam, state, dt);      /* v0.40: ly follows too (it only leaves the middle after a catch or on a run) */
    } else if (cam.follow === 'FOLLOW') {
      const t = cam.target(state), k = cam.ready ? Math.min(1, N.FREE_FOLLOW * dt) : 1; cam.lx += (t.x - cam.lx) * k; cam.ly += (t.y - cam.ly) * k; cam.ready = true;
    } else cam.ready = true;
    cam.refresh();
  };
  cam.snapTo = function (state) {
    if (iso || cam.follow === 'FOLLOW') { const t = cam.target(state); cam.lx = t.x; cam.ly = t.y; }
    if (iso) snapZoomSet(cam, state); cam.ready = true; cam.refresh();
  };
  /* ---- FREE (v0.17): the orbit camera. yaw 0 = behind the offence looking downfield, +yaw = swinging to the left sideline; pitch = degrees looking down; dist = yards from the look-at point to the eye ---- */
  const R2D = Math.PI / 180, clampN = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  cam.clampFree = function () {
    if (!(cam.pitch === cam.pitch)) cam.pitch = N.FREE_DEF.pitch * R2D; if (!(cam.dist === cam.dist)) cam.dist = N.FREE_DEF.dist; if (!(cam.yaw === cam.yaw)) cam.yaw = 0;
    if (!(cam.lx === cam.lx)) cam.lx = 40; if (!(cam.ly === cam.ly)) cam.ly = CFG.FIELD_W / 2;
    cam.pitch = clampN(cam.pitch, N.PITCH_MIN * R2D, N.PITCH_MAX * R2D);
    cam.dist = clampN(cam.dist, Math.max(N.DIST_MIN, N.EYE_MIN / Math.sin(cam.pitch)), N.DIST_MAX);      /* never through the grass (eye at least EYE_MIN above it), never too far to read */
    cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw));
    cam.lx = clampN(cam.lx, -N.LOOK_MARGIN, CFG.FIELD_LEN + N.LOOK_MARGIN); cam.ly = clampN(cam.ly, -N.LOOK_MARGIN, CFG.FIELD_W + N.LOOK_MARGIN);
  };
  cam.orbit = function (dyawDeg, dpitchDeg) { cam.yaw += dyawDeg * R2D; cam.pitch += dpitchDeg * R2D; cam.refresh(); };      /* +yaw: the picture turns to the right (the camera swings toward the left sideline); +pitch: the camera rises */
  cam.zoomBy = function (factor) { cam.dist *= factor; cam.refresh(); };                                                      /* a factor below 1 comes closer */
  cam.pan = function (dxPx, dyPx) {      /* the grass follows the mouse; the look-at point is let go (FIXED) */
    const upp = cam.dist * 2 * Math.tan(cam.fov * Math.PI / 360) / cam.W, vy = upp / Math.max(0.25, cam.sp);
    cam.lx += -cam.rx * dxPx * upp + cam.fx * dyPx * vy; cam.ly += -cam.ry * dxPx * upp + cam.fy * dyPx * vy; cam.follow = 'FIXED'; cam.refresh();
  };
  cam.reset = function () { cam.yaw = N.FREE_DEF.yaw * R2D; cam.pitch = N.FREE_DEF.pitch * R2D; cam.dist = N.FREE_DEF.dist; cam.follow = 'FOLLOW'; cam.refresh(); };
  cam.preset = function (i, corner) {      /* 0 SIDE-LIKE (from the sideline, like the side view), 1 BEHIND-LIKE, 2 ISO-LIKE (a 45 degree corner) */
    const P = [{ yaw: -90, pitch: 24, dist: 48 }, { yaw: 0, pitch: 22, dist: 33 }, { yaw: corner === 'right' ? -45 : 45, pitch: 32, dist: 62 }][i]; if (!P) return;
    cam.yaw = P.yaw * R2D; cam.pitch = P.pitch * R2D; cam.dist = P.dist; cam.refresh();
  };
  cam.toggleFollow = function () { cam.follow = cam.follow === 'FOLLOW' ? 'FIXED' : 'FOLLOW'; };
  cam.json = function () { return { yaw: Math.round(cam.yaw / R2D * 100) / 100, pitch: Math.round(cam.pitch / R2D * 100) / 100, dist: Math.round(cam.dist * 100) / 100, follow: cam.follow, fx: Math.round(cam.lx * 100) / 100, fy: Math.round(cam.ly * 100) / 100 }; };
  cam.load = function (o) {      /* from the saved settings; anything wrong falls back to the default for that field */
    o = o || {}; const num = function (v, d) { return typeof v === 'number' && v === v && Math.abs(v) < 1e6 ? v : d; };
    cam.yaw = num(o.yaw, N.FREE_DEF.yaw) * R2D; cam.pitch = num(o.pitch, N.FREE_DEF.pitch) * R2D; cam.dist = num(o.dist, N.FREE_DEF.dist);
    cam.follow = o.follow === 'FIXED' ? 'FIXED' : 'FOLLOW'; cam.lx = num(o.fx, 60); cam.ly = num(o.fy, CFG.FIELD_W / 2); cam.refresh();
  };
  cam.resize = function (w, h) { cam.W = w; cam.H = h; cam.refresh(); };
  cam.refresh();
  return cam;
}
