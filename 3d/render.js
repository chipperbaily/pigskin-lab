/* render.js - draws the world. Everything goes through camera.project(x, y, z); no world x/y is used as a screen position here. */
function shadeHex(h, k) {
  const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join('');
}
function uniformOf(team) { return { jersey: team.lk.c, trim: team.lk.d, helmet: shadeHex(team.lk.c, 0.75), pants: team.lk.d === '#ffffff' ? '#e8e8e8' : team.lk.d, skin: '#d9a066' }; }

/* ONE sprite function: (uniform, pose, facing) -> placeholder shapes. facing = left | right | toward | away.
   (sx, sy) = feet; h = body height in pixels. pose = stand | ready | run | down. phase animates the run. */
let PC_LOOK = { H: 2.15, W: 0.42, HELM: 0.17 };      /* v0.28: the figure size in yards (the lab sets it from SETTINGS > REALISM) */
function sprite(ctx, uni, pose, facing, sx, sy, h, phase) {
  /* v0.16: a diagonal label (awayL awayR towardL towardR, from the ISO and FREE cameras) is the back or the face turned a little toward that side of the screen */
  let d3 = 0; if (facing.length > 5) { d3 = facing.charAt(facing.length - 1) === 'L' ? -1 : 1; facing = facing.slice(0, -1); }
  const w = h * PC_LOOK.W, dir = facing === 'left' ? -1 : facing === 'right' ? 1 : d3 * 0.5, lean = pose === 'ready' ? 0.12 : pose === 'run' ? 0.1 : 0;
  ctx.save(); ctx.translate(sx, sy);
  if (pose === 'down') { ctx.rotate(-Math.PI / 2 * (dir || d3 || 1)); }
  const bob = pose === 'run' ? Math.abs(Math.sin(phase * 2)) * h * 0.05 : 0;
  ctx.translate(0, -bob);
  /* legs */
  const sw = pose === 'run' ? Math.sin(phase * 2) * w * 0.45 : 0;
  ctx.fillStyle = uni.pants; ctx.fillRect(-w * 0.32 + sw, -h * 0.42, w * 0.3, h * 0.42); ctx.fillRect(w * 0.02 - sw, -h * 0.42, w * 0.3, h * 0.42);
  /* body */
  ctx.fillStyle = uni.jersey; ctx.fillRect(-w * 0.5 + lean * h * dir * 0.3, -h * 0.78, w, h * 0.38);
  ctx.fillStyle = uni.trim; ctx.fillRect(-w * 0.5 + lean * h * dir * 0.3, -h * 0.78, w, h * 0.06);
  /* helmet */
  const hx = lean * h * dir * 0.45 + d3 * h * 0.07;
  ctx.fillStyle = uni.helmet; ctx.beginPath(); ctx.arc(hx, -h * 0.88, h * PC_LOOK.HELM, 0, 7); ctx.fill();
  /* facing mark */
  ctx.fillStyle = '#111';
  if (facing === 'left' || facing === 'right') ctx.fillRect(hx + dir * h * 0.08, -h * 0.9, dir * h * 0.1, h * 0.07);
  else if (facing === 'toward') { ctx.fillRect(hx - h * 0.08, -h * 0.9, h * 0.05, h * 0.05); ctx.fillRect(hx + h * 0.03, -h * 0.9, h * 0.05, h * 0.05); }
  else { ctx.fillStyle = uni.trim; ctx.fillRect(hx - h * 0.05, -h * 1.02, h * 0.1, h * 0.06); }
  ctx.restore();
}

const GLYPH_COL = { X: '#3a7bff', Y: '#ffd400', B: '#ff4d4d', A: '#37c46a', RB: '#9aa4b2' };

function drawField(ctx, cam) {
  const L = CFG.FIELD_LEN, W = CFG.FIELD_W;
  const a = cam.project(0, 0, 0), b = cam.project(L, W, 0);
  ctx.fillStyle = '#0e1424'; ctx.fillRect(0, 0, cam.W, cam.H);
  /* mow stripes, end zones */
  for (let x = 0; x < L; x += 5) {
    const p = cam.project(x, 0, 0), q = cam.project(x + 5, W, 0);
    if (q.x < 0 || p.x > cam.W) continue;
    ctx.fillStyle = (x < 10 || x >= 110) ? '#2f7f3a' : (x / 5) % 2 ? '#3fa03d' : '#47ab43';
    ctx.fillRect(p.x, p.y, q.x - p.x + 1, q.y - p.y);
  }
  ctx.strokeStyle = '#f4f7f2'; ctx.lineWidth = 2;
  for (let x = 0; x <= L; x += 5) {
    if (x < 10 && x > 0 || x > 110 && x < L) continue;
    const p = cam.project(x, 0, 0), q = cam.project(x, W, 0);
    if (p.x < -4 || p.x > cam.W + 4) continue;
    ctx.globalAlpha = x % 10 === 0 ? 1 : 0.55; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, a.y); ctx.moveTo(a.x, b.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  /* hash marks every yard */
  for (let x = 11; x < 110; x++) {
    if (x % 5 === 0) continue;
    const p = cam.project(x, 23.6, 0), q = cam.project(x, 29.7, 0);
    if (p.x < 0 || p.x > cam.W) continue;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 2); ctx.lineTo(p.x, p.y + 2); ctx.moveTo(q.x, q.y - 2); ctx.lineTo(q.x, q.y + 2); ctx.stroke();
  }
  /* yard numbers (squeezed like the ground) */
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let j = 1; j <= 9; j++) {
    const x = 10 + j * 10, n = String(Math.min(j * 10, 100 - j * 10));
    for (const yy of [6.5, 46.8]) {
      const p = cam.project(x, yy, 0); if (p.x < -30 || p.x > cam.W + 30) continue;
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, cam.K * 1.6); ctx.font = 'bold ' + Math.round(p.s * 2.4) + 'px sans-serif'; ctx.fillText(n, 0, 0); ctx.restore();
    }
  }
}

/* BEHIND view field: the same field drawn as quads through cam.project (perspective). Only used when cam.persp. */
function drawFieldPersp(ctx, cam) {
  const L = CFG.FIELD_LEN, W = CFG.FIELD_W, nx = cam.nearX, rv = !!cam.rev;      /* v1.05: rv = a camera looking back toward x = 0 (PLAY DEFENSE): the lens is on the high-x side */
  const gone = function (x) { return rv ? x > nx : x < nx; };
  ctx.fillStyle = '#0e1424'; ctx.fillRect(0, 0, cam.W, cam.H);
  const poly = function (pts, fill) { ctx.fillStyle = fill; ctx.beginPath(); pts.forEach(function (q, i) { const p = cam.project(q[0], q[1], 0); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.fill(); };
  for (let x = 0; x < L; x += 5) {
    const a = rv ? x : Math.max(x, nx), b = rv ? Math.min(x + 5, nx) : x + 5; if (b <= a) continue;
    poly([[a, 0], [b, 0], [b, W], [a, W]], (x < 10 || x >= 110) ? '#2f7f3a' : (x / 5) % 2 ? '#3fa03d' : '#47ab43');
  }
  const seg = function (x0, y0, x1, y1) { const p = cam.project(x0, y0, 0), q = cam.project(x1, y1, 0); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); };
  ctx.strokeStyle = '#f4f7f2';
  for (let x = 0; x <= L; x += 5) {
    if (x < 10 && x > 0 || x > 110 && x < L || gone(x)) continue;
    ctx.globalAlpha = x % 10 === 0 ? 1 : 0.55; ctx.lineWidth = x % 10 === 0 ? 2.5 : 1.5; seg(x, 0, x, W);
  }
  ctx.globalAlpha = 1; ctx.lineWidth = 2.5; if (rv) { seg(0, 0, Math.min(L, nx), 0); seg(0, W, Math.min(L, nx), W); } else { seg(Math.max(0, nx), 0, L, 0); seg(Math.max(0, nx), W, L, W); }
  ctx.lineWidth = 1.2;
  for (let x = 11; x < 110; x++) { if (x % 5 === 0 || gone(x)) continue; seg(x, 23.6, x, 24.5); seg(x, 29.7, x, 30.6); }
  /* yard numbers, lying on the grass: text runs along the field, drawn through three projected points (a local affine fit) */
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let j = 1; j <= 9; j++) {
    const x = 10 + j * 10, n = String(Math.min(j * 10, 100 - j * 10)); if (rv ? x > nx - 1 : x < nx + 1) continue;
    for (const yy of [6.5, 46.8]) {
      const o = cam.project(x, yy, 0), ex = cam.project(x + 1, yy, 0), ey = cam.project(x, yy + 1, 0); if (o.hide) continue;
      ctx.save(); const u = 0.026;   /* a 100 px font = 2.6 yd */
      ctx.transform((ey.x - o.x) * u, (ey.y - o.y) * u, (ex.x - o.x) * u, (ex.y - o.y) * u, o.x, o.y);
      ctx.font = 'bold 100px sans-serif'; ctx.fillText(n, 0, 0); ctx.restore();
    }
  }
}

/* v0.16 / v0.17: the field for the general camera (ISO, FREE): quads and lines through cam.clipPoly / cam.clipSeg, so it is right from any side and nothing folds over at the lens.
   Below the horizon is a plain apron, above it plain sky; the field is the only thing with detail. */
function drawFieldGen(ctx, cam) {
  const L = CFG.FIELD_LEN, W = CFG.FIELD_W;
  ctx.fillStyle = '#0e1424'; ctx.fillRect(0, 0, cam.W, cam.H);                       /* sky (and, in ISO, everything outside the field) */
  if (!cam.ortho) {                                                                  /* the apron: the ground plane out to the horizon, no holes at any angle */
    const hy = cam.cy - cam.f * Math.tan(cam.pitch);                                 /* the horizon on the screen (the camera always looks down, so it is above the middle) */
    ctx.fillStyle = '#16213a'; ctx.fillRect(0, Math.max(0, hy), cam.W, cam.H - Math.max(0, hy));
  }
  const poly = function (pts, fill) { const q = cam.clipPoly(pts); if (q.length < 3) return; ctx.fillStyle = fill; ctx.beginPath(); q.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.fill(); };
  poly([[-12, -12], [L + 12, -12], [L + 12, W + 12], [-12, W + 12]], '#1b2a47');   /* a plain border around the field, so its edge is a line and not a cliff */
  for (let x = 0; x < L; x += 5) poly([[x, 0], [x + 5, 0], [x + 5, W], [x, W]], (x < 10 || x >= 110) ? '#2f7f3a' : (x / 5) % 2 ? '#3fa03d' : '#47ab43');
  const lowK = Math.min(1, cam.sp / 0.35);                                           /* at a low angle the lines are drawn thicker so they still read */
  const seg = function (x0, y0, x1, y1) { const q = cam.clipSeg(x0, y0, 0, x1, y1, 0); if (!q) return; ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); ctx.stroke(); };
  ctx.strokeStyle = '#f4f7f2';
  for (let x = 0; x <= L; x += 5) {
    if (x < 10 && x > 0 || x > 110 && x < L) continue;
    ctx.globalAlpha = x % 10 === 0 ? 1 : 0.6; ctx.lineWidth = (x % 10 === 0 ? 2.5 : 1.6) * (1 + 0.8 * (1 - lowK)); seg(x, 0, x, W);
  }
  ctx.globalAlpha = 1; ctx.lineWidth = 2.5 * (1 + 0.6 * (1 - lowK)); seg(0, 0, L, 0); seg(0, W, L, W);
  ctx.lineWidth = 1.3;
  for (let x = 11; x < 110; x++) { if (x % 5 === 0) continue; seg(x, 23.6, x, 24.5); seg(x, 29.7, x, 30.6); }
  /* yard numbers lying on the grass: the text runs across the field, drawn through a local fit of the ground (an exact map in ISO). Turned half a turn when the camera looks from the far end, so they are never upside down. */
  ctx.fillStyle = 'rgba(255,255,255,.88)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let j = 1; j <= 9; j++) {
    const x = 10 + j * 10, n = String(Math.min(j * 10, 100 - j * 10));
    for (const yy of [6.5, 46.8]) {
      const o = cam.project(x, yy, 0), ex = cam.project(x + 1, yy, 0), ey = cam.project(x, yy + 1, 0); if (o.hide || ex.hide || ey.hide) continue;
      if (o.x < -60 || o.x > cam.W + 60 || o.y < -60 || o.y > cam.H + 60) continue;
      let ax = ey.x - o.x, ay = ey.y - o.y, bx = ex.x - o.x, by = ex.y - o.y;         /* (ax, ay): text right = +y; (bx, by): text down = +x */
      if (ax + by < 0) { ax = -ax; ay = -ay; bx = -bx; by = -by; }                    /* the half turn: the score is how upright it is */
      ctx.save(); const u = 0.026;                                                       /* a 100 px font = 2.6 yd */
      ctx.transform(ax * u, ay * u, bx * u, by * u, o.x, o.y);
      ctx.font = 'bold 100px sans-serif'; ctx.fillText(n, 0, 0); ctx.restore();
    }
  }
  /* a low camera cannot read numbers lying flat: upright yard boards on both sidelines (every 10 yd) take over below about 20 degrees */
  if (!cam.ortho && cam.pitch < 0.35) {
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let j = 1; j <= 9; j++) {
      const x = 10 + j * 10, n = String(Math.min(j * 10, 100 - j * 10));
      [-1.2, W + 1.2].forEach(function (yy) { const p = cam.project(x, yy, 1.6); if (p.hide || p.x < -30 || p.x > cam.W + 30) return; ctx.fillStyle = 'rgba(8,12,24,.75)'; ctx.fillRect(p.x - 13, p.y - 8, 26, 16); ctx.fillStyle = '#f4f7f2'; ctx.fillText(n, p.x, p.y); });
    }
  }
}

/* v0.62 WHY OVERLAY (on the grass, under the players): each coverage man's job (a zone's area as drawn and a line to it; a man defender's
   dashed line to his receiver), each block (green = holding, red = beaten), and a short label over each defender (his role or what he is doing). */
const WHY_ROLE = { flat: 'FLAT', cflat: 'CB FLAT', hook: 'HOOK', third: '1/3', mof: 'MIDDLE', quarter: '1/4', half: '1/2' };
function drawWhy(ctx, cam, state, defOnly) {      /* v1.05: defOnly = the defense's jobs alone (PLAY DEFENSE's picture of the call) */
  if (state.phase === 'dead') return;
  const byId = {}; state.players.forEach(function (p) { byId[p.id] = p; });
  const seg = function (a, b, z, col, w, dash) { const p = cam.project(a.x, a.y, z), q = cam.project(b.x, b.y, z); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]); };
  ctx.save();
  state.players.forEach(function (d) {
    if (!defOnly && d.side === 'off' && d.pos === 'OL' && (d.act === 'block' || d.act === 'beaten') && byId[d.look]) seg(d, byId[d.look], 0.6, d.act === 'beaten' ? 'rgba(255,80,60,.95)' : 'rgba(80,230,120,.9)', 3);
    if (d.side !== 'def') return;
    if (!defOnly && (d.mode === 'rush' || d.mode === 'qbchase')) {      /* v1.07: not in PLAY DEFENSE's picture (who is blocked shows the offense's protection) */      /* a rusher: green ring = blocked, red = beat his blocker, orange = nobody on him */
      const bl = state.players.find(function (o) { return o.side === 'off' && o.look === d.id && (o.act === 'block' || o.act === 'beaten'); });
      const col = d.mode === 'qbchase' || (bl && bl.act === 'beaten') ? 'rgba(255,70,50,.95)' : bl ? 'rgba(70,230,110,.95)' : 'rgba(255,170,40,.95)', f = cam.project(d.x, d.y, 0);
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(f.x, f.y, 0.9 * f.s, 0.9 * f.s * f.k, 0, 0, 7); ctx.stroke();
    }
    const c = d.cov, live = d.mode === 'cover';
    if (c && c.type === 'zone' && live) {
      const zx = state.los + c.depth, hw = c.hw0 !== undefined ? c.hw0 : c.hw, dr = c.deep ? 4 : 2.5, ce = cam.project(zx, c.zy, 0), ex = cam.project(zx, c.zy + hw, 0), ey = cam.project(zx + dr, c.zy, 0);
      ctx.strokeStyle = c.deep ? 'rgba(120,170,255,.55)' : 'rgba(110,230,240,.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(ce.x, ce.y, Math.max(4, Math.hypot(ex.x - ce.x, ex.y - ce.y)), Math.max(3, Math.hypot(ey.x - ce.x, ey.y - ce.y)), Math.atan2(ex.y - ce.y, ex.x - ce.x), 0, 7); ctx.stroke();
      seg(d, { x: zx, y: c.zy }, 0.1, c.deep ? 'rgba(120,170,255,.5)' : 'rgba(110,230,240,.5)', 1);
    } else if (c && c.type === 'man' && live && state.targets[c.r] && byId[state.targets[c.r]]) seg(d, byId[state.targets[c.r]], 0.3, 'rgba(255,215,90,.8)', 1.5, [5, 4]);
    const lab = d.plast ? (d.plast.spy ? 'SPY' : 'PLASTER') : d.mode === 'cover' ? (c && c.type === 'man' ? 'MAN' : (WHY_ROLE[d.pmRole] || 'ZONE')) : d.mode === 'rush' ? 'RUSH' : d.mode === 'qbchase' ? 'CHASE' : d.mode === 'ball' ? 'BALL!' : d.mode === 'pursue' ? 'PURSUE' : null;
    if (lab) { const p = cam.project(d.x, d.y, 3.4); ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.55)'; const w = ctx.measureText(lab).width + 6; ctx.fillRect(p.x - w / 2, p.y - 10, w, 12); ctx.fillStyle = d.mode === 'ball' ? '#ffd36a' : '#eaf2ff'; ctx.fillText(lab, p.x, p.y); }
  });
  ctx.restore();
}
function drawWorld(ctx, cam, state, opt) {
  if (cam.gen) drawFieldGen(ctx, cam); else if (cam.persp) drawFieldPersp(ctx, cam); else drawField(ctx, cam);
  const hi = cam.persp || cam.gen;                       /* v0.16: the behind, ISO and FREE views draw routes brighter and put a ring on the grass under each receiver */
  const line3 = function (x0, y0, x1, y1) { if (cam.gen) { const q = cam.clipSeg(x0, y0, 0, x1, y1, 0); if (q) { ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); ctx.stroke(); } } else { const a = cam.project(x0, y0, 0), b = cam.project(x1, y1, 0); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } };
  /* line of scrimmage */
  ctx.strokeStyle = 'rgba(80,140,255,.8)'; ctx.lineWidth = 2; line3(state.los, 0, state.los, CFG.FIELD_W);
  /* v0.8: the line to gain (opt.fdX = x on the field; none when the first down is the goal line itself) */
  if (opt.fdX !== undefined && opt.fdX !== null && opt.fdX < 109.5) { ctx.strokeStyle = 'rgba(255,212,0,.9)'; ctx.lineWidth = 2; line3(opt.fdX, 0, opt.fdX, CFG.FIELD_W); }
  const byId = {}; state.players.forEach(p => { byId[p.id] = p; });
  const targets = state.targets.map(id => byId[id]);
  /* routes */
  if (opt.showRoutes && state.phase !== 'dead') {
    targets.forEach(function (r, i) {
      if (!r.route) return;
      const col = GLYPH_COL[INPUT_MAP.padGlyphs[i]];
      ctx.strokeStyle = col; ctx.globalAlpha = state.phase === 'pre' ? 0.95 : (hi ? 0.75 : 0.4); ctx.lineWidth = hi ? 3 : 2; ctx.setLineDash([5, 4]); ctx.beginPath();
      if (cam.gen) {      /* a general camera: each leg is clipped at the lens, so a route under the camera is cut and not folded */
        const pts = r.route.map(function (pt) { return [pt.x, pt.y]; });
        if (r.cont) { const a = r.route[r.route.length - 2], b = r.route[r.route.length - 1]; pts.push([b.x + (b.x - a.x) * 0.8, b.y + (b.y - a.y) * 0.8]); }
        for (let k = 1; k < pts.length; k++) { const q = cam.clipSeg(pts[k - 1][0], pts[k - 1][1], 0, pts[k][0], pts[k][1], 0); if (q) { ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); } }
      } else {
        r.route.forEach(function (pt, k) { const p = cam.project(pt.x, pt.y, 0); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
        if (r.cont) { const a = r.route[r.route.length - 2], b = r.route[r.route.length - 1]; const p = cam.project(b.x + (b.x - a.x) * 0.8, b.y + (b.y - a.y) * 0.8, 0); ctx.lineTo(p.x, p.y); }
      }
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    });
  }
  /* v0.76: a run play: the runner's planned path (his spot, the mesh, the hole, on up the field), dashed in white (the pass routes use the receivers' button colours); it fades once he has the ball */
  if (opt.showRoutes && state.runPath && state.phase !== 'dead') {
    const rp = state.runPath, col = '#ffffff', car = state.ball.state === 'carried';
    ctx.strokeStyle = col; ctx.globalAlpha = state.phase === 'pre' ? 0.95 : (car ? 0.35 : 0.8); ctx.lineWidth = hi ? 4 : 3; ctx.setLineDash([7, 5]); ctx.beginPath();
    for (let k = 1; k < rp.length; k++) { if (cam.gen) { const q = cam.clipSeg(rp[k - 1].x, rp[k - 1].y, 0, rp[k].x, rp[k].y, 0); if (q) { ctx.moveTo(q[0].x, q[0].y); ctx.lineTo(q[1].x, q[1].y); } } else { const a = cam.project(rp[k - 1].x, rp[k - 1].y, 0), b = cam.project(rp[k].x, rp[k].y, 0); if (k === 1) ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } }
    ctx.stroke(); ctx.setLineDash([]);
    const e = rp[rp.length - 1], f = rp[rp.length - 2], an = Math.atan2(e.y - f.y, e.x - f.x), pe = cam.project(e.x, e.y, 0), pa = cam.project(e.x - Math.cos(an - 0.5) * 1.2, e.y - Math.sin(an - 0.5) * 1.2, 0), pb = cam.project(e.x - Math.cos(an + 0.5) * 1.2, e.y - Math.sin(an + 0.5) * 1.2, 0);
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pe.x, pe.y); ctx.lineTo(pb.x, pb.y); ctx.stroke(); ctx.globalAlpha = 1;      /* an arrowhead at the end */
  }
  /* catch ring while the ball is in the air */
  if (opt.ring && state.ball.state === 'air') {
    const p = cam.project(opt.ring.x, opt.ring.y, 0), pulse = 1 + 0.1 * Math.sin(state.t * 14);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, opt.ring.r * p.s * pulse, opt.ring.r * p.s * p.k * pulse, 0, 0, 7); ctx.stroke();
  }
  /* v0.45: the QB's look cone on the grass, while he is looking at someone (a held button = stare, or a pump). Drawing only (SETTINGS > QB EYES). */
  if (opt.qbEyes !== false && state.phase === 'live') {
    const q = state.players.find(function (p) { return p.side === 'off' && p.pos === 'QB'; });
    const tg = q && typeof q.look === 'string' && (q.act === 'pump' || (state.qb && state.qb.look !== null && state.qb.look !== undefined)) ? byId[q.look] : null;
    if (tg) {
      const dx = tg.x - q.x, dy = tg.y - q.y, L = Math.min(45, Math.hypot(dx, dy) + 1.5), a0 = Math.atan2(dy, dx), half = 0.16, N = 8, pts = [cam.project(q.x, q.y, 0)];
      for (let i = 0; i <= N; i++) { const a = a0 - half + 2 * half * i / N; pts.push(cam.project(q.x + Math.cos(a) * L, q.y + Math.sin(a) * L, 0)); }
      ctx.save(); ctx.globalAlpha = q.act === 'pump' ? 0.30 : 0.20; ctx.fillStyle = q.act === 'pump' ? '#ffd54a' : '#ffffff';
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
  if (opt.why) drawWhy(ctx, cam, state);      /* v0.62 */
  /* players, far to near (larger y is nearer the bottom of the screen) */
  const order = state.players.slice().sort((a, b) => (cam.depthKey ? cam.depthKey(a) - cam.depthKey(b) : a.y - b.y));
  order.forEach(function (pl) {
    const p = cam.project(pl.x, pl.y, 0);
    if (p.hide || p.x < -40 || p.x > cam.W + 40) return;
    ctx.fillStyle = 'rgba(0,0,0,' + (p.k > 0.8 ? 0.16 : 0.3) + ')'; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s * 0.7, p.s * 0.7 * p.k, 0, 0, 7); ctx.fill();
    const speed = Math.hypot(pl.vx, pl.vy);
    let pose = speed > 1.5 ? 'run' : (state.phase === 'pre' || pl.pos === 'OL' || pl.pos === 'DL' ? 'ready' : 'stand');
    if (state.phase === 'dead' && ((state.outcome === 'SACKED' && pl.pos === 'QB') || (state.outcome === 'COMPLETE' && pl.id === state.ball.carrier && false))) pose = 'down';
    sprite(ctx, pl.side === 'off' ? opt.uniOff : opt.uniDef, pose, cam.facing(pl.facing), p.x, p.y, (p.sz || p.s) * PC_LOOK.H, state.t * 9 + pl.x);
  });
  /* v0.9: a run play: a ring under the runner, no receiver glyphs */
  if (state.run) {
    const rb = state.players.filter(function (q) { return q.pos === 'RB' && q.side === 'off'; })[0];
    if (rb) { const f = cam.project(rb.x, rb.y, 0); ctx.save(); ctx.strokeStyle = '#ffd400'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(f.x, f.y, 1.2 * f.s, 1.2 * f.s * f.k, 0, 0, 7); ctx.stroke(); ctx.restore(); }
  }
  /* button glyphs over the eligible receivers' heads */
  if (!state.run) {
    targets.forEach(function (r, i) {
      const p = cam.project(r.x, r.y, 2.9), g = opt.glyphs[i];
      if (p.hide) return;
      const col = GLYPH_COL[INPUT_MAP.padGlyphs[i]] || '#ccc';
      const held = opt.holding && opt.holding.target === i;
      if (hi) { const f = cam.project(r.x, r.y, 0); ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = held ? 3.5 : 2.5; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(f.x, f.y, 1.1 * f.s, 1.1 * f.s * f.k, 0, 0, 7); ctx.stroke(); ctx.restore(); }   /* behind view: a ring on the grass in his button colour, so he can be found when a defender stands in front of him */
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y - 4, 11, 0, 7); ctx.fill();
      ctx.lineWidth = held ? 3 : 1.5; ctx.strokeStyle = held ? (opt.holding.lob ? '#fff' : '#000') : '#101828'; ctx.stroke();
      ctx.fillStyle = (INPUT_MAP.padGlyphs[i] === 'Y') ? '#111' : '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(g, p.x, p.y - 3.5);
      if (held && opt.holding.power !== undefined) { const pw = opt.holding.power; ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(p.x - 16, p.y + 10, 32, 5); ctx.fillStyle = pw >= 1 ? '#ff5a3c' : '#ffd400'; ctx.fillRect(p.x - 16, p.y + 10, 32 * pw, 5); ctx.restore(); }      /* v0.35: the power meter under his tag */
      if (held && (opt.holding.lob || opt.holding.bullet)) { ctx.fillStyle = opt.holding.bullet ? '#ffd400' : '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.fillText(opt.holding.bullet ? 'BULLET' : 'LOB', p.x, p.y - 22); }      /* v0.28: RT held shows BULLET */
    });
  }
  /* v0.3 aim overlay (schemes 2 and 3): thin line QB -> ring, the ring(s), flight time next to the ring. Drawing only; the scheme decides where it is. */
  if (opt.aim && state.phase === 'live' && state.ball.state === 'held') {
    const A = opt.aim, f = cam.project(A.from.x, A.from.y, 1), t = cam.project(A.to.x, A.to.y, 0);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(t.x, t.y); ctx.stroke();
    A.rings.forEach(function (g) {
      const p = cam.project(g.x, g.y, 0);
      ctx.save(); ctx.strokeStyle = g.active ? '#ffd400' : 'rgba(255,255,255,.45)'; ctx.lineWidth = g.active ? 2.5 : 1.5; ctx.setLineDash(g.active ? [] : [4, 3]);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, g.r * p.s, g.r * p.s * p.k, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      if (g.active) { ctx.beginPath(); ctx.moveTo(p.x - 5, p.y); ctx.lineTo(p.x + 5, p.y); ctx.moveTo(p.x, p.y - 3); ctx.lineTo(p.x, p.y + 3); ctx.stroke(); }
      ctx.restore();
    });
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const cw = ctx.canvas.width, left = t.x + 14 + 190 > cw; ctx.textAlign = left ? 'right' : 'left'; ctx.fillText(A.label, left ? t.x - 14 : t.x + 14, t.y - 14);
  }
  /* v0.34: an eye over the receiver the QB is looking at (before the snap: where his eyes will start) */
  if (opt.eyes !== null && opt.eyes !== undefined && state.targets && state.targets[opt.eyes]) { const er = state.players.find(function (p) { return p.id === state.targets[opt.eyes]; }); if (er) { const a = cam.project(er.x, er.y, 3.0); ctx.save(); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(a.x, a.y, 8, 4.5, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#1b5fd6'; ctx.beginPath(); ctx.arc(a.x, a.y, 2.6, 0, 7); ctx.fill(); ctx.restore(); } }
  /* v0.33: PUMP over the QB while he fakes */
  if (state.qb && state.t < state.qb.pump) { const qb = state.players.find(function (p) { return p.pos === 'QB' && p.side === 'off'; }); if (qb) { const a = cam.project(qb.x, qb.y, 2.9); ctx.save(); ctx.fillStyle = '#ffd400'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('PUMP', a.x, a.y); ctx.restore(); } }
  /* ball: shadow on the ground, ball lifted by its height */
  const b = state.ball;
  if (b.state !== 'picked') {
    const g = cam.project(b.x, b.y, 0), a = cam.project(b.x, b.y, b.height);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, g.s * 0.35, g.s * 0.35 * g.k, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8b4513'; ctx.beginPath(); ctx.ellipse(a.x, a.y, a.s * 0.42, a.s * 0.26, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
  }
}
