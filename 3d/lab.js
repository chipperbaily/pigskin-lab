Object.assign(DEFAULT_SETTINGS, { host: 'LAB', packPlay: 'RANDOM', packDef: 'RANDOM', packPocket: 'NORMAL' });      /* v1.72 (#385): PLAYS RUN ON (LAB / PACK) and the pack's play, defense and pocket (kept in the lab, so the pack's config stays as built) */
/* lab.js - glue: the loop, stages, settings panel, HUD, debug strip. Owns the real-time clock; the sim only gets fixed steps. */
(function () {
  const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const sideCam = makeSideCamera(W, H), behindCam = makeBehindCamera(W, H), defCam = makeDefBehindCamera(W, H), isoCam = makeGenCamera(W, H, 'ISO'), freeCam = makeGenCamera(W, H, 'FREE');   /* v0.7: both cameras are real; the camView setting picks one. v0.16: ISO is the third, v0.17: FREE the fourth. */
  const input = createInput();
  const q = new URLSearchParams(location.search);
  const seed = q.get('seed') !== null && !isNaN(+q.get('seed')) ? (+q.get('seed') | 0) : 1;
  const teams = [TEAM_A, TEAM_B];
  /* ---------- v1.14 PHONE (?phone=1): the lab as a phone page. The link sets the settings (touch on, SIM, PLAYS, ADVANCED calls, no debug text;
     &view=side|behind, &side=O|D), the play fills the screen at the phone's own sharpness, a thin strip on top carries the play, the call, your job
     and the VIEW and O / D buttons, and the browser doesn't scroll or zoom on a drag. ---------- */
  const PHONE_FULL = q.get('phone') === '1', PH = { BANNER: 34, BTN_W: 64, PASS_W: 104, D3_W: 44 };
  cv.style.touchAction = 'none';      /* a drag on the field is ours, not the page's (scroll, zoom) */
  if (PHONE_FULL) { document.body.style.overscrollBehavior = 'none'; cv.style.width = '100vw'; cv.style.height = '100vh'; cv.style.height = '100dvh'; cv.style.maxWidth = '100vw'; cv.style.maxHeight = '100vh'; cv.style.maxHeight = '100dvh';      /* v1.18 (#306): dvh = the visible height, so the bottom buttons aren't under the address bar on first load */ cv.style.aspectRatio = 'auto'; }
  let phoneFullCams = null;
  function phoneFullCam() {
    const w = window.innerWidth, h = window.innerHeight, key = w + 'x' + h;
    if (!phoneFullCams || phoneFullCams.key !== key) phoneFullCams = { key: key, side: makePhoneSideCamera(w, h - PH.BANNER), behind: makeBehindCamera(w, h - PH.BANNER), def: makeDefBehindCamera(w, h - PH.BANNER) };
    const c = phoneFullCams;
    if (settings.camView === 'behind') { const b = defMode() ? c.def : c.behind; b.params.dist = settings.camDist; b.params.height = settings.camHeight; b.params.zoom = settings.camZoom; return b; }
    return c.side;
  }
  /* ---------- v1.08 PHONE TEST (bulletin #293): the play drawn in a phone-size box (CSS px of a landscape phone), on the real field with real-size players.
     The box is drawn at its true size on this screen (its CSS px are the phone's), from its own canvas at this screen's pixel density; a 31 px strip at its top
     stands in for the phone's score banner. Drawing only: the sim, the input and the other views don't change. ---------- */
  /* ---------- v1.11 TOUCH (SETTINGS > CONTROLS > TOUCH): phone-style controls with a finger, or the mouse on a PC (pointer events: both).
     Before the snap: SNAP and PLAY < > buttons (PLAY DEFENSE: tap a defender to make him yours, drag him to move him; SPY button).
     A pass: tap a receiver's tag = bullet, hold it TOUCH_K.HOLD s or more = lob; drag anywhere else on the left 60% = move the QB (a thumb stick).
     A run or after a catch: drag on the left = steer, tap the right = juke. PLAY DEFENSE after the snap: drag = move your man, tap the right = jump to the man nearest the ball. ---------- */
  const TOUCH_K = { STICK_R: 45, TAG_R: 20, DEF_R: 22, LEFT: 0.6, TAP_S: 0.3, BTN_W: 92, BTN_H: 40,
    PULL_R: 70, PULL_MAX: 180, PULL_DOWN: 3.4 / 12, PULL_ACROSS: 1.5 / 6.45, PULL_BACK: 3, PULL_MIN: 30, PULL_BULLET: 15, PULL_SNAP: 8, PULL_WAIT: 1.5,      /* v1.20 (#308): the phone game's own numbers (D:\Pigskin p4-play.js aimLanding, p2.js aimPoint, cancelR): they are in its GAME units, so on the phone page they are multiplied by its canvas scale pullK() (about 1.4-1.5 on a phone); per game unit of pull the ball goes 3.4/12 yd downfield (PPY 12) and 1.5/6.45 yd across (UNIT 258/40); at most 3 yd behind the QB; press within 70 units; letting go within 30 CSS px of the press throws nothing (cancel); PULL_MAX 180 units (about 51 yd) is the lab's own cap; like the phone game the landing follows the QB as he drops */
    PAD_R: 23, PAD_GAP: 44, PAD_EDGE: 14 };      /* v1.16 BUTTONS: the controller diamond at the bottom right (button radius, centre to button, edge margin) */
  /* v1.16 PASS STYLE (SETTINGS > CONTROLS, the phone page's PASS button, or &pass= in the link): TAGS = tap a receiver's tag (hold = lob); PULL = the phone game's pull-back: press the QB, drag away from where
     the ball should go, let go to throw (it lands where the ring is); BUTTONS = a controller face-button diamond (Y top, X left, B right, A bottom, RB above), tap = bullet, hold = lob. */
  const tch = { ptrs: {}, stick: null, tagHold: null, pull: null, q: [] };
  /* v1.72 (#385): with PLAYS RUN ON = PACK the touches go to the pack's own touch controls (PPNEW.touch, the phone's set and numbers); the lab keeps only its buttons and the pad's drawing */
  function packTouchOn() { return !!(lab.sim && lab.sim.pack && window.PPNEW && PPNEW.touch) && !defMode(); }
  function packTouch() {
    if (lab.packT && lab.packTcv === cv) return lab.packT;
    const view = { project: function (x, y, z) { const cm = lab.drawCam || camNow(), p0 = cm.project(x, y, z || 0); if (p0.hide || !lab.v2s) return { hide: true }; const p = lab.v2s(p0.x, p0.y), kk = cv.width / TW(); return { x: p.x * kk, y: p.y * kk, hide: false }; },
      aimDir: function (sx, sy) { const cm = lab.drawCam || camNow(); return cm.aimDir ? cm.aimDir(sx, sy) : { x: sx, y: sy }; } };
    lab.packT = PPNEW.touch({ view: view, canvas: cv }); lab.packTcv = cv; return lab.packT;
  }
  function packCtx() { const st = lab.sim.state, ps = pStyle(); return { state: st, pre: st.phase === 'pre', live: st.phase === 'live', pass: ps === 'TAGS' ? 'TAGS' : ps, camera: settings.camView === 'behind' ? 'behind' : 'side', t: performance.now() }; }
  function packEv(e) { return { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() }; }
  function pStyle() { return PASS_STYLES.indexOf(settings.passStyle) >= 0 ? settings.passStyle : 'TAGS'; }
  function TW() { return PHONE_FULL ? window.innerWidth : W; } function TH() { return PHONE_FULL ? window.innerHeight : H; }      /* v1.14: the touch space (the phone page works in CSS px) */
  function cvPt(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * TW() / r.width, y: (e.clientY - r.top) * TH() / r.height }; }
  function touchOn() { return settings.touch === 'ON' && (lab.mode === 'practice' || lab.mode === 'game') && (lab.stage === 'play' || (PHONE_FULL && lab.stage === 'result')) && !lab.settingsOpen && !lab.sheet; }
  function touchBtns() {      /* the on-screen buttons for this moment (canvas coords) */
    const st = lab.sim && lab.sim.state; if (!st) return []; const W2 = TW(), H2 = TH(), B = [], bw = TOUCH_K.BTN_W, bh = TOUCH_K.BTN_H, y = H2 - (settings.debug && !PHONE_FULL ? 66 : 12) - bh - 6;
    if (st.phase === 'pre') { B.push({ id: 'SNAP', x: W2 - bw - 12, y: y, w: bw, h: bh }); if (defMode()) B.push({ id: 'SPY', x: W2 - 2 * bw - 22, y: y, w: bw, h: bh, label: 'SPY ' + (lab.dSpy ? 'ON' : 'OFF') }); else { B.push({ id: 'PLAY+', x: W2 - 2 * bw - 22, y: y, w: bw * 0.8, h: bh, label: 'PLAY >', small: true }); B.push({ id: 'PLAY-', x: W2 - 2 * bw - 32 - bw * 0.8, y: y, w: bw * 0.8, h: bh, label: '< PLAY', small: true }); } }
    if (PHONE_FULL) { B.push({ id: 'VIEW', x: W2 - 2 * PH.BTN_W - 10, y: 2, w: PH.BTN_W, h: PH.BANNER - 4, label: settings.camView === 'behind' ? 'BEHIND' : 'SIDE', small: true }); if (st.phase === 'pre') { B.push({ id: 'SIDE', x: W2 - PH.BTN_W - 4, y: 2, w: PH.BTN_W, h: PH.BANNER - 4, label: defMode() ? 'D > O' : 'O > D', small: true }); if (!defMode()) B.push({ id: 'PASS', x: W2 - 2 * PH.BTN_W - 16 - PH.PASS_W, y: 2, w: PH.PASS_W, h: PH.BANNER - 4, label: 'PASS: ' + pStyle(), small: true }); } let mx = W2; B.forEach(function (b) { if (b.y === 2) mx = Math.min(mx, b.x); }); B.push({ id: '3D', x: mx - 6 - PH.D3_W, y: 2, w: PH.D3_W, h: PH.BANNER - 4, label: '3D', small: true }); }      /* v1.14: the phone strip's buttons; v1.18 (#306): 3D opens the 3D page with the same options */
    return B;
  }
  function tagAt(pt) {      /* the receiver tag under a point (glyph circles are drawn 2.9 yd up, 4 px higher), within TAG_R */
    const st = lab.sim.state, cm = lab.drawCam; if (!cm || !lab.v2s || st.run) return -1; let best = -1, bd = TOUCH_K.TAG_R;
    (st.targets || []).forEach(function (id, i) { const r = st.players.find(function (q) { return q.id === id; }); if (!r) return; const p0 = cm.project(r.x, r.y, 2.9); if (p0.hide) return; const p = lab.v2s(p0.x, p0.y - 4), d = Math.hypot(p.x - pt.x, p.y - pt.y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function defAt(pt) {      /* the defender nearest a point (his body, about 1 yd up), within DEF_R */
    const st = lab.sim.state, cm = lab.drawCam; if (!cm || !lab.v2s) return null; let best = null, bd = TOUCH_K.DEF_R;
    st.players.forEach(function (d) { if (d.side !== 'def') return; const p0 = cm.project(d.x, d.y, 1); if (p0.hide) return; const p = lab.v2s(p0.x, p0.y), q = Math.hypot(p.x - pt.x, p.y - pt.y); if (q < bd) { bd = q; best = d; } });
    return best;
  }
  function passLive() { const st = lab.sim && lab.sim.state; return !!st && !defMode() && st.phase === 'live' && st.ball.state === 'held' && !st.run; }
  function padBtns() {      /* v1.16 BUTTONS: the diamond, one button per receiver slot (slot 0..4 = X, Y, B, A, RB, as on the pad) */
    if (pStyle() !== 'BUTTONS' || !passLive()) return []; const st = lab.sim.state, n = (st.targets || []).length, R = TOUCH_K.PAD_R, G = TOUCH_K.PAD_GAP, cx = TW() - TOUCH_K.PAD_EDGE - G - R, cy = TH() - TOUCH_K.PAD_EDGE - G - R;
    const at = [[cx - G, cy], [cx, cy - G], [cx + G, cy], [cx, cy + G], [cx + G * 0.9, cy - G * 1.9]], B = [];
    for (let i = 0; i < Math.min(n, 5); i++) B.push({ i: i, x: at[i][0], y: at[i][1], r: R, g: INPUT_MAP.padGlyphs[i], pill: i === 4 });
    return B;
  }
  function padAt(pt) { return padBtns().find(function (b) { return b.pill ? Math.abs(pt.x - b.x) <= b.r * 1.35 && Math.abs(pt.y - b.y) <= b.r * 0.85 : Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r + 4; }) || null; }
  function qbScreen() { const st = lab.sim.state, cm = lab.drawCam, qb = st.players.find(function (q) { return q.pos === 'QB' && q.side === 'off'; }); if (!qb || !cm || !lab.v2s) return null; const p0 = cm.project(qb.x, qb.y, 1); return p0.hide ? null : { qb: qb, p: lab.v2s(p0.x, p0.y) }; }
  function pullK() { return PHONE_FULL ? Math.max(0.5, Math.min((window.innerHeight - PH.BANNER) / 258, window.innerWidth / 600)) : 1; }      /* v1.20 (#308): the phone game's canvas scale (ui-rules doc, v2.07) */
  function pullLand(p) {      /* v1.16 PULL: where a pull lands (field yards), or null if too short */
    const q = qbScreen(), cm = lab.drawCam; if (!q || !cm) return null; const K = pullK(); let dx = (p.x0 - p.x) / K, dy = (p.y0 - p.y) / K; if (Math.hypot(p.x0 - p.x, p.y0 - p.y) < TOUCH_K.PULL_MIN) return null; const m = Math.hypot(dx, dy); if (m > TOUCH_K.PULL_MAX) { dx *= TOUCH_K.PULL_MAX / m; dy *= TOUCH_K.PULL_MAX / m; }
    const v = cm.aimDir ? cm.aimDir(dx, dy) : { x: dx, y: dy }, qb = q.qb;
    const x = qb.x + Math.max(-TOUCH_K.PULL_BACK, v.x * TOUCH_K.PULL_DOWN), y = Math.max(0.5, Math.min(CFG.FIELD_W - 0.5, qb.y + v.y * TOUCH_K.PULL_ACROSS));
    return { x: x, y: y, kind: Math.hypot(x - qb.x, y - qb.y) <= TOUCH_K.PULL_BULLET ? 'bullet' : 'lob' };
  }
  function inBtn(pt) { return touchBtns().find(function (b) { return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h; }) || null; }
  cv.addEventListener('pointerdown', function (e) {
    if (!touchOn()) return; const pt = cvPt(e), st = lab.sim.state, now = performance.now() / 1000; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    const b = inBtn(pt); if (b) { tch.q.push({ k: 'btn', id: b.id }); return; }
    if (packTouchOn()) { const T = packTouch();      /* v1.72: the pack's touch controls; the pad's buttons are the lab's drawing, their press is the pack's */
      if (pStyle() === 'BUTTONS' && passLive()) { const pb = padAt(pt); if (pb) { T.padDown(pb.i, performance.now()); tch.tagHold = { i: pb.i, t0: now, btn: true }; tch.ptrs[e.pointerId] = { k: 'ppad', i: pb.i }; return; } }
      if (T.down(packEv(e), packCtx())) tch.ptrs[e.pointerId] = { k: 'pack' }; return; }
    if (defMode() && st.phase === 'pre') { const d = defAt(pt); if (d) { tch.q.push({ k: 'pick', id: d.id }); tch.ptrs[e.pointerId] = { k: 'drag', id: d.id, x: pt.x, y: pt.y }; return; } }
    if (pStyle() === 'PULL' && !defMode() && st.phase === 'pre') { const q = qbScreen(); if ((q && Math.hypot(pt.x - q.p.x, pt.y - q.p.y) <= TOUCH_K.PULL_R * pullK()) || pt.x >= TW() * TOUCH_K.LEFT) { tch.ptrs[e.pointerId] = { k: 'pull', pre: true, snapped: false, x0: pt.x, y0: pt.y, x: pt.x, y: pt.y }; tch.pull = tch.ptrs[e.pointerId]; return; } }      /* v1.17: in PULL, dragging the QB (or the right side) before the snap snaps the ball, and the same drag aims, as in the phone game */
    if (passLive()) { const ps = pStyle();
      if (ps === 'BUTTONS') { const pb = padAt(pt); if (pb) { tch.ptrs[e.pointerId] = { k: 'tag', i: pb.i, t0: now }; tch.tagHold = { i: pb.i, t0: now, btn: true }; return; } }
      else if (ps === 'PULL') { const q = qbScreen(); if ((q && Math.hypot(pt.x - q.p.x, pt.y - q.p.y) <= TOUCH_K.PULL_R * pullK()) || pt.x >= TW() * TOUCH_K.LEFT) {      /* on the QB, or anywhere on the right side (room to pull when the QB is low on the screen) */ tch.ptrs[e.pointerId] = { k: 'pull', x0: pt.x, y0: pt.y, x: pt.x, y: pt.y }; tch.pull = tch.ptrs[e.pointerId]; return; } }
      else { const i = tagAt(pt); if (i >= 0) { tch.ptrs[e.pointerId] = { k: 'tag', i: i, t0: now }; tch.tagHold = { i: i, t0: now }; return; } } }
    if (pt.x < TW() * TOUCH_K.LEFT || st.phase === 'pre') { tch.ptrs[e.pointerId] = { k: 'stick', x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, t0: now }; tch.stick = tch.ptrs[e.pointerId]; return; }
    tch.ptrs[e.pointerId] = { k: 'tap', t0: now };
  }, { passive: false });
  cv.addEventListener('pointermove', function (e) { const p = tch.ptrs[e.pointerId]; if (!p) return; if (p.k === 'pack') { packTouch().move(packEv(e), packCtx()); return; } const pt = cvPt(e); if (p.k === 'pull') { p.x = pt.x; p.y = pt.y; if (p.pre && !p.snapped && Math.hypot(p.x - p.x0, p.y - p.y0) >= TOUCH_K.PULL_SNAP * pullK()) { p.snapped = true; tch.q.push({ k: 'btn', id: 'SNAP' }); } return; } if (p.k === 'stick' || p.k === 'drag') { p.dx = pt.x - p.x; p.dy = pt.y - p.y; p.x = pt.x; p.y = pt.y; if (p.k === 'drag') tch.q.push({ k: 'dragmv', id: p.id, dx: p.dx, dy: p.dy }); } });
  function ptrEnd(e) {
    const p = tch.ptrs[e.pointerId]; if (!p) return; delete tch.ptrs[e.pointerId]; const now = performance.now() / 1000;
    if (p.k === 'pack') { if (packTouchOn()) packTouch().up(packEv(e), packCtx()); return; }
    if (p.k === 'ppad') { tch.tagHold = null; if (packTouchOn()) packTouch().padUp(p.i, performance.now(), packCtx()); return; }
    if (p.k === 'pull') { if (p.pre && !p.snapped) { tch.q.push({ k: 'btn', id: 'SNAP' }); if (tch.pull === p) tch.pull = null; return; }      /* a press with no drag just snaps (then press again to aim), as in the phone game */
      const L = pullLand(p); if (L) tch.q.push({ k: 'throwat', x: L.x, y: L.y, kind: L.kind, t0: now }); if (tch.pull === p) tch.pull = null; return; }
    if (p.k === 'tag') { tch.q.push({ k: 'throw', i: p.i, lob: now - p.t0 >= (settings.holdTime || 0.25) }); tch.tagHold = null; }
    else if (p.k === 'tap' && now - p.t0 <= TOUCH_K.TAP_S) tch.q.push({ k: 'tap' });
    else if (p.k === 'stick') { if (now - p.t0 <= TOUCH_K.TAP_S && Math.hypot(p.x - p.x0, p.y - p.y0) < 8) tch.q.push({ k: 'tap' }); if (tch.stick === p) tch.stick = null; }
  }
  cv.addEventListener('pointerup', ptrEnd); cv.addEventListener('pointercancel', ptrEnd);
  function stickDir() {      /* the thumb stick: screen offset from where the thumb went down, 0..1 at STICK_R px, turned into a field direction by the camera */
    const s = tch.stick; if (!s) return null; let dx = (s.x - s.x0) / TOUCH_K.STICK_R, dy = (s.y - s.y0) / TOUCH_K.STICK_R; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } if (m < 0.15) return { x: 0, y: 0 };
    const cm = lab.drawCam || camNow(); return cm.aimDir ? cm.aimDir(dx, dy) : { x: dx, y: dy };
  }
  function touchApply(out, now) {
    if (!touchOn()) { tch.q = []; return; } const st = lab.sim.state, keep = [];
    tch.q.forEach(function (a) {
      if (a.k === 'btn') { if (a.id === 'VIEW') { settings.camView = settings.camView === 'behind' ? 'side' : 'behind'; saveSettings(); if (phoneFullCams) { phoneFullCams.side.ready = false; } const c2 = PHONE_FULL ? phoneFullCam() : camNow(); if (c2.snapTo) c2.snapTo(st); return; } if (a.id === '3D') { const u = new URLSearchParams(location.search); u.set('phone', '1'); u.set('side', defMode() ? 'D' : 'O'); u.set('view', settings.camView === 'behind' ? 'behind' : 'side'); u.set('pass', pStyle().toLowerCase()); location.href = '3d.html?' + u.toString(); return; } if (a.id === 'PASS') { settings.passStyle = PASS_STYLES[(PASS_STYLES.indexOf(pStyle()) + 1) % PASS_STYLES.length]; saveSettings(); return; } if (a.id === 'SIDE') { settings.youPlay = settings.youPlay === 'DEFENSE' ? 'OFFENSE' : 'DEFENSE'; saveSettings(); newPlay(); return; }
        if (a.id === 'SNAP') out.actions.push({ t: 'SNAP' }); else if (a.id === 'PLAY+') out.ui.push({ t: 'CONCEPT', d: 1 }); else if (a.id === 'PLAY-') out.ui.push({ t: 'CONCEPT', d: -1 }); else if (a.id === 'SPY') out.ui.push({ t: 'SPY' }); }
      else if (a.k === 'pick' && defMode() && st.phase === 'pre') { lab.dctl = a.id; const d = st.players.find(function (q) { return q.id === a.id; }); if (d) lab.dPos = { pos: d.pos, y: d.y }; }
      else if (a.k === 'dragmv' && defMode() && st.phase === 'pre') { const d = st.players.find(function (q) { return q.id === a.id; }), cm = lab.drawCam; if (d && cm) { const sc = lab.viewBox.w / (cm.W || W), v = cm.aimDir ? cm.aimDir(a.dx, a.dy) : { x: a.dx, y: a.dy }, ppy = (cm.project(d.x, d.y, 0).s || 10) * sc; lab.sim.step(CFG.DT, [{ t: 'DSPOT', id: d.id, x: d.x + v.x / ppy, y: d.y + v.y / ppy / (cm.K || 1) }]); } }
      else if (a.k === 'throwat') { if (st.phase === 'live' && st.ball.state === 'held') out.actions.push({ t: 'THROW_AT', x: a.x, y: a.y, kind: a.kind, scheme: 2 }); else if ((st.phase === 'pre' || st.phase === 'live') && performance.now() / 1000 - (a.t0 || 0) < TOUCH_K.PULL_WAIT) keep.push(a); }      /* a release right after the snap waits for the QB to have the ball */
      else if (a.k === 'throw' && st.phase === 'live' && st.ball.state === 'held') out.actions.push({ t: 'THROW', target: a.i, kind: a.lob ? 'lob' : 'bullet' });
      else if (a.k === 'tap' && st.phase === 'live') { if (defMode()) out.actions.push({ t: 'DSWITCH' }); else if (st.run || st.yac) out.actions.push({ t: 'JUKE' }); }
    });
    tch.q = keep;
    if (packTouchOn()) { const o = packTouch().poll(packCtx()); lab.packMarks = o.marks;      /* v1.72: the pack's touch actions (its stick only while a thumb is on it, so the pad and keys still move him) */
      o.actions.forEach(function (a) { if ((a.t === 'QBMOVE' || a.t === 'STEER') && !o.stick) return; out.actions.push(a); }); if (o.snap) out.actions.push({ t: 'SNAP' }); return; }
    lab.packMarks = null;
    const v = stickDir(); if (v && st.phase === 'live') { if (defMode()) out.actions.push({ t: 'DMOVE', x: v.x, y: v.y }); else if (st.run || st.yac) out.actions.push({ t: 'STEER', x: v.x, y: v.y }); else out.actions.push({ t: 'QBMOVE', x: v.x, y: v.y }); }
  }
  function defCallName(st) { const lv = (lab.dShadow && lab.dShadow.live) || st.live, sc = lv && lv.scheme; return (sc && LIVE_BY_ID[sc] ? LIVE_BY_ID[sc].name : (DEFENSE_NAMES[lab.di] || '?')) + (isFull() && !lab.liveSel ? ' (RANDOM)' : '') + (lab.dSpy ? ' + SPY' : ''); }
  function drawPhoneFull(pc) {      /* v1.14: the phone page: the play fills the screen, a strip on top, the result after the play, the touch buttons */
    const w = window.innerWidth, h = window.innerHeight, R = window.devicePixelRatio || 1, B = PH.BANNER;
    if (cv.style.height !== h + 'px' || cv.style.width !== w + 'px') { cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.style.maxHeight = 'none'; }      /* v1.20 (#307): the box is exactly the window (100dvh was taller than the installed app's window while the status bar showed) */
    if (cv.width !== Math.round(w * R) || cv.height !== Math.round(h * R)) { cv.width = Math.round(w * R); cv.height = Math.round(h * R); }
    ctx.setTransform(R, 0, 0, R, 0, 0);
    const st = lab.sim.state, qb = startersOf(meT(), 'QB')[0];
    const ring = lab.lastThrow ? { x: lab.lastThrow.x, y: lab.lastThrow.y, r: Math.max(CFG.RING_MIN, Math.min(CFG.RING_MAX, CFG.RING_BASE + CFG.RING_ACC * qb.rt.acc)) * (lab.lastThrow.bullet ? CFG.RING_BULLET_FIX || CFG.BULLET_RING : 1) } : null;
    ctx.fillStyle = '#0e1424'; ctx.fillRect(0, 0, w, h);
    lab.v2s = function (x, y) { return { x: x, y: y + B }; }; lab.drawCam = pc; lab.viewBox = { x: 0, y: B, w: w, h: h - B };      /* v1.20 (#307): set before the world is drawn, so a page that answers lab.drawCam itself (3d.html) is asked for the arrows below */
    ctx.save(); ctx.translate(0, B); ctx.beginPath(); ctx.rect(0, 0, w, h - B); ctx.clip();
    drawWorld(ctx, pc, st, { why: false, qbEyes: settings.qbEyes !== false, eyes: st.phase === 'pre' ? lab.eyes0 : (st.qb ? st.qb.look : null), showRoutes: settings.routes && !(defMode() && st.phase === 'pre'), glyphs: tGlyphs(), holding: null, aim: null, ring: ring, uniOff: uniOff, uniDef: uniDef, fdX: lab.fdX });
    phoneArrows(ctx, lab.drawCam || pc, st, w, h - B);
    if (defMode() && st.phase !== 'dead') drawDefYou(pc, st, true);
    ctx.restore();
    lab.v2s = function (x, y) { return { x: x, y: y + B }; }; lab.drawCam = pc; lab.viewBox = { x: 0, y: B, w: w, h: h - B };
    ctx.fillStyle = 'rgba(10,16,34,.94)'; ctx.fillRect(0, 0, w, B); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = 'bold 12px monospace'; ctx.fillStyle = '#ffd400';
    let txt; if (defMode()) { const id = st.phase === 'pre' ? lab.dctl : (st.ctl || lab.dctl), jb = defJob(st, id); txt = 'CALL: ' + defCallName(st) + '   YOU: ' + defName(id) + (jb.text ? ' · ' + jb.text : ''); } else txt = lab.sim && lab.sim.pack ? playLabel() : playLabel().replace('PLAY: ', '') + '  vs  ' + defLabel();
    let mxB = w; touchBtns().forEach(function (b) { if (b.y === 2) mxB = Math.min(mxB, b.x); }); const maxW = mxB - 18; while (txt.length > 4 && ctx.measureText(txt).width > maxW) txt = txt.slice(0, -2); ctx.fillText(txt, 8, B / 2);
    if (lab.stage === 'result' && lab.last) {
      const pn = playNote(), lines = [resultText(lab.last)].concat(pn && pn.line ? [pn.line] : []);
      ctx.font = 'bold 18px monospace'; ctx.textAlign = 'center'; const bw2 = Math.min(w - 20, 560), by2 = B + 8;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect((w - bw2) / 2, by2, bw2, lines.length > 1 ? 52 : 30);
      ctx.fillStyle = '#fff'; ctx.fillText(lines[0], w / 2, by2 + 15);
      if (lines[1]) { ctx.font = '11px monospace'; let l2 = lines[1]; while (l2.length > 4 && ctx.measureText(l2).width > bw2 - 12) l2 = l2.slice(0, -2); ctx.fillStyle = '#cfe0ff'; ctx.fillText(l2, w / 2, by2 + 38); }
    }
    drawTouch();
  }
  function tGlyphs() { return settings.touch === 'ON' && pStyle() === 'BUTTONS' ? INPUT_MAP.padGlyphs : input.glyphs(); }      /* v1.16: with BUTTONS the tags show the button letters */
  function drawTouch() {      /* the buttons, the thumb stick and a held tag's lob ring */
    if (!touchOn()) return; ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 15px monospace';
    touchBtns().forEach(function (b) { ctx.font = b.small ? 'bold 12px monospace' : 'bold 15px monospace'; ctx.fillStyle = b.id === 'SNAP' ? 'rgba(46,160,90,.85)' : 'rgba(40,60,110,.85)'; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeStyle = '#dfe8ff'; ctx.lineWidth = 1.5; ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.fillStyle = '#fff'; ctx.fillText(b.label || b.id, b.x + b.w / 2, b.y + b.h / 2); });
    const s = tch.stick; if (s) { ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x0, s.y0, TOUCH_K.STICK_R, 0, 7); ctx.stroke(); const dx = s.x - s.x0, dy = s.y - s.y0, m = Math.hypot(dx, dy), k = m > TOUCH_K.STICK_R ? TOUCH_K.STICK_R / m : 1; ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(s.x0 + dx * k, s.y0 + dy * k, 14, 0, 7); ctx.fill(); }
    padBtns().forEach(function (b) { const col = GLYPH_COL[b.g] || '#ccc', hd = tch.tagHold && tch.tagHold.btn && tch.tagHold.i === b.i; ctx.globalAlpha = hd ? 1 : 0.72; ctx.fillStyle = col; ctx.beginPath(); if (b.pill) { const w2 = b.r * 1.35, h2 = b.r * 0.75; ctx.moveTo(b.x - w2 + h2, b.y - h2); ctx.arc(b.x + w2 - h2, b.y, h2, -Math.PI / 2, Math.PI / 2); ctx.arc(b.x - w2 + h2, b.y, h2, Math.PI / 2, Math.PI * 1.5); } else ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(16,24,40,.9)'; ctx.stroke(); ctx.fillStyle = b.g === 'Y' ? '#111' : '#fff'; ctx.font = 'bold ' + (b.pill ? 13 : 18) + 'px sans-serif'; ctx.fillText(b.g, b.x, b.y + 1);
      if (hd) { const f = Math.min(1, (performance.now() / 1000 - tch.tagHold.t0) / (settings.holdTime || 0.25)); ctx.strokeStyle = f >= 1 ? '#ffffff' : '#ffd400'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 5, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); if (f >= 1) { ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.fillText('LOB', b.x, b.y - b.r - 14); } } });
    if (pStyle() === 'PULL' && !defMode() && lab.sim.state.phase !== 'over' && (passLive() || lab.sim.state.phase === 'pre' || tch.pull)) { const q = qbScreen(); if (q) { const pl = tch.pull; ctx.strokeStyle = 'rgba(255,255,255,' + (pl ? 0.9 : 0.45) + ')'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(q.p.x, q.p.y, TOUCH_K.PULL_R * pullK() * 0.6, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      if (!pl) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = 'bold 10px monospace'; ctx.fillText('PULL', q.p.x, q.p.y + TOUCH_K.PULL_R * pullK() * 0.6 + 9); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillText('OR PULL BACK HERE', TW() * (1 + TOUCH_K.LEFT) / 2, TH() - 16); }
      else { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(pl.x0, pl.y0); ctx.lineTo(pl.x, pl.y); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(pl.x0, pl.y0, 5, 0, 7); ctx.fill(); const L = pullLand(pl), cm = lab.drawCam; if (!L && !(pl.pre && !pl.snapped)) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(pl.x0, pl.y0, TOUCH_K.PULL_MIN, 0, 7); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace'; ctx.fillText('LET GO HERE TO CANCEL', pl.x0, pl.y0 - TOUCH_K.PULL_MIN - 8); }      /* v1.20: the phone game's cancel ring */
        if (L && cm) { const t0 = cm.project(L.x, L.y, 0); if (!t0.hide) { const t = lab.v2s(t0.x, t0.y), c = L.kind === 'bullet' ? '#ffd400' : '#ffffff', rr = Math.max(8, (t0.s || 10) * 1.2); ctx.setLineDash([5, 5]); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(q.p.x, q.p.y); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(t.x, t.y, rr, rr * (t0.k || 1), 0, 0, 7); ctx.stroke(); ctx.fillStyle = c; ctx.font = 'bold 11px monospace'; ctx.fillText((L.kind === 'bullet' ? 'BULLET ' : 'LOB ') + Math.round(L.x - q.qb.x) + ' YD', t.x, t.y - rr - 10); } } if (L) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(pl.x - 44, pl.y + 14, 88, 18); ctx.fillStyle = L.kind === 'bullet' ? '#ffd400' : '#fff'; ctx.font = 'bold 11px monospace'; ctx.fillText((L.kind === 'bullet' ? 'BULLET ' : 'LOB ') + Math.round(L.x - q.qb.x) + ' YD', pl.x, pl.y + 23); } } } }
    const pm = packTouchOn() ? lab.packMarks : null;      /* v1.72: the pack's aim mark and held tag */
    if (pm && pm.aim && lab.drawCam && lab.v2s) { const cm = lab.drawCam, a0 = cm.project(pm.aim.from.x, pm.aim.from.y, 0), b0 = cm.project(pm.aim.to.x, pm.aim.to.y, 0); if (!a0.hide && !b0.hide) { const a = lab.v2s(a0.x, a0.y), b = lab.v2s(b0.x, b0.y), yd = Math.round(Math.hypot(pm.aim.to.x - pm.aim.from.x, pm.aim.to.y - pm.aim.from.y)), bl = yd <= PPNEW.touchTune.bullet, c = bl ? '#ffd400' : '#ffffff', rr = Math.max(8, (b0.s || 10) * 1.2); ctx.setLineDash([5, 5]); ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(b.x, b.y, rr, rr * (b0.k || 1), 0, 0, 7); ctx.stroke(); ctx.fillStyle = c; ctx.font = 'bold 11px monospace'; ctx.fillText((bl ? 'BULLET ' : 'LOB ') + yd + ' YD', b.x, b.y - rr - 10); } }
    if (pm && pm.holding && !(tch.tagHold && tch.tagHold.btn) && lab.drawCam && lab.v2s) { const st = lab.sim.state, id = (st.targets || [])[pm.holding.target], r = st.players.find(function (q) { return q.id === (id && id.id || id); }); if (r) { const p0 = lab.drawCam.project(r.x, r.y, 2.9), p = lab.v2s(p0.x, p0.y - 4); ctx.strokeStyle = pm.holding.lob ? '#ffffff' : '#ffd400'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, 7); ctx.stroke(); if (pm.holding.lob) { ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.fillText('LOB', p.x, p.y - 24); } } }
    const h = tch.tagHold && !tch.tagHold.btn ? tch.tagHold : null; if (h && lab.drawCam && lab.v2s) { const st = lab.sim.state, r = st.players.find(function (q) { return q.id === (st.targets || [])[h.i]; }); if (r) { const p0 = lab.drawCam.project(r.x, r.y, 2.9), p = lab.v2s(p0.x, p0.y - 4), f = Math.min(1, (performance.now() / 1000 - h.t0) / (settings.holdTime || 0.25)); ctx.strokeStyle = f >= 1 ? '#ffffff' : '#ffd400'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 16, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); if (f >= 1) { ctx.fillStyle = '#fff'; ctx.font = 'bold 11px monospace'; ctx.fillText('LOB', p.x, p.y - 24); } } }
    ctx.restore();
  }
  const PHONE_SIZES = { '844x390': [844, 390], '667x375': [667, 375] };
  let phone = null;
  function phoneOn() { return !!PHONE_SIZES[settings.phoneTest]; }
  function phoneGet() {
    if (!phone || phone.key !== settings.phoneTest) { const d = PHONE_SIZES[settings.phoneTest], fh = d[1] - PC_PHONECAM.BANNER, c = document.createElement('canvas'); phone = { key: settings.phoneTest, w: d[0], h: d[1], fh: fh, side: makePhoneSideCamera(d[0], fh), behind: makeBehindCamera(d[0], fh), cv: c, cx: c.getContext('2d') }; }
    return phone;
  }
  function phoneCam() { const p = phoneGet(); if (settings.camView === 'behind' && !defMode()) { p.behind.params.dist = settings.camDist; p.behind.params.height = settings.camHeight; p.behind.params.zoom = settings.camZoom; return p.behind; } return p.side; }
  function phoneCanvas() {      /* the main canvas at this screen's pixel density while PHONE TEST is on (so the box is sharp), back to 960 x 540 when off */
    const want = phoneOn() ? Math.max(1, Math.round(cv.getBoundingClientRect().width * (window.devicePixelRatio || 1) / W * 100) / 100) : 1;
    if (Math.round(cv.width) !== Math.round(W * want)) { cv.width = Math.round(W * want); cv.height = Math.round(H * want); }
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  }
  function phoneArrows(c, cam, st, w, h) {      /* an eligible out of the box: an arrow at the edge pointing at him, with his number in his color */
    const P = PC_PHONECAM; (st.targets || []).forEach(function (id, i) {
      const r = st.players.find(function (q) { return q.id === id; }); if (!r) return; const p = cam.project(r.x, r.y, 1);
      if (!p.hide && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) return;
      const cx = w / 2, cy = h / 2; let dx = p.x - cx, dy = p.y - cy; if (p.hide) { dx = -dx; dy = -dy; } const k = Math.min((w / 2 - P.ARROW) / Math.max(1e-3, Math.abs(dx)), (h / 2 - P.ARROW) / Math.max(1e-3, Math.abs(dy)));
      const ax = cx + dx * k, ay = cy + dy * k, an = Math.atan2(dy, dx), col = GLYPH_COL[INPUT_MAP.padGlyphs[i]] || '#ccc';
      c.save(); c.translate(ax, ay); c.rotate(an); c.fillStyle = col; c.beginPath(); c.moveTo(P.ARROW, 0); c.lineTo(-4, -8); c.lineTo(-4, 8); c.closePath(); c.fill(); c.restore();
      c.save(); c.fillStyle = '#000'; c.font = 'bold 12px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), ax - Math.cos(an) * 2, ay - Math.sin(an) * 2); c.restore();
    });
  }
  function drawPhone(st, opts) {
    const p = phoneGet(), pc = phoneCam(), rect = cv.getBoundingClientRect(), kCss = rect.width / W || 1, R = window.devicePixelRatio || 1, P = PC_PHONECAM;
    if (p.cv.width !== Math.round(p.w * R)) { p.cv.width = Math.round(p.w * R); p.cv.height = Math.round(p.h * R); }
    const c = p.cx; c.setTransform(R, 0, 0, R, 0, 0); c.fillStyle = '#0e1424'; c.fillRect(0, 0, p.w, p.h);
    c.save(); c.translate(0, P.BANNER); c.beginPath(); c.rect(0, 0, p.w, p.fh); c.clip(); drawWorld(c, pc, st, opts); phoneArrows(c, pc, st, p.w, p.fh); c.restore();
    c.fillStyle = '#16213f'; c.fillRect(0, 0, p.w, P.BANNER); c.fillStyle = '#8fa3d6'; c.font = 'bold 12px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('PHONE TEST ' + p.w + ' x ' + p.h + '   (the score banner goes here)', p.w / 2, P.BANNER / 2);
    const lw = p.w / kCss, lh = p.h / kCss, bx = (W - lw) / 2, by = Math.max(84, Math.min(H - lh - 70, (H - lh) / 2 + 30));
    ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingEnabled = true; ctx.drawImage(p.cv, bx, by, lw, lh);
    ctx.strokeStyle = '#5b6b94'; ctx.lineWidth = 1; ctx.strokeRect(bx - 0.5, by - 0.5, lw + 1, lh + 1);
    const s = pc.phone ? pc.s : pc.project(st.los, CFG.FIELD_W / 2, 0).s, hz = pc.phone ? s * pc.zK : (pc.project(st.los, CFG.FIELD_W / 2, 0).sz || s);
    lab.v2s = function (x, y) { return { x: bx + x * lw / p.w, y: by + (P.BANNER + y) * lh / p.h }; }; lab.drawCam = pc; lab.viewBox = { x: bx, y: by + P.BANNER * lh / p.h, w: lw, h: lh - P.BANNER * lh / p.h };      /* v1.11: for touch, where the phone box's points land on the canvas */
    lab.phoneStat = { ppy: +s.toFixed(1), playerPx: +(((activeCfg().LOOK && activeCfg().LOOK.H) || 2.15) * hz).toFixed(1) };      /* how tall a player is, in phone px, right now (for the report) */
  }
  let uniOff = uniformOf(TEAM_A), uniDef = uniformOf(TEAM_B);      /* v0.11: set again for the chosen teams when a game starts */
  function meT() { return lab.mode === 'game' && lab.game ? lab.game.teams.me : TEAM_A; }
  function cpuT() { return lab.mode === 'game' && lab.game ? lab.game.teams.cpu : TEAM_B; }
  const VIEWS = ['side', 'behind', 'iso', 'free'];       /* the order RB / V cycles through */
  let settings = loadSettings();
  function camNow() {
    if (settings.camView === 'iso') { isoCam.yaw = (settings.isoCorner === 'right' ? -1 : 1) * Math.PI / 4; isoCam.pitch = settings.isoAngle * Math.PI / 180; isoCam.zoom = settings.isoZoom; isoCam.aim = settings.isoAim; isoCam.refresh(); return isoCam; }
    if (settings.camView === 'free') { freeCam.fov = settings.freeFov; freeCam.aim = settings.isoAim; return freeCam; }
    if (settings.camView === 'behind' && defMode()) { defCam.params.dist = settings.camDist; defCam.params.height = settings.camHeight; defCam.params.zoom = settings.camZoom; return defCam; }      /* v1.05: PLAY DEFENSE's BEHIND is behind the defense */
    const c = settings.camView === 'behind' ? behindCam : sideCam; behindCam.params.dist = settings.camDist; behindCam.params.height = settings.camHeight; behindCam.params.zoom = settings.camZoom; return c; }
  const lab = { eyes0: null, mode: 'game', game: null, snapId: -1, queue: [], banner: null, bannerT: 0, driveT: 0, copyMsg: '', startMode: 'game', hits: [], fdX: null, stage: 'start', playNo: 0, ci: 0, di: 0, sim: null, settingsOpen: false, view: null, viewBack: null, remapStart: false, remapAsked: false, row: 0, resultT: 0, last: null, lastThrow: null, events: [], pending: [], acc: 0, errors: [] };
  window.__lab = lab; lab.dk = function () { return driveK(); }; lab.input = input; lab.cam = function () { return camNow(); }; lab.settings = function () { return settings; }; lab.ui = function (u) { handleUi([u]); }; lab.settingRows = function () { return ROWS; };
  lab.aiStatusText = function () { const s = aiStatus(); return s ? s.text : null; };      /* v0.20: for the smoke test */

  function loadSettings() {
    const s = {}; for (const k in DEFAULT_SETTINGS) s[k] = DEFAULT_SETTINGS[k];
    try { const raw = localStorage.getItem(SETTINGS_KEY); if (raw) { const o = JSON.parse(raw); for (const k in s) if (o[k] !== undefined && typeof o[k] === typeof s[k]) s[k] = o[k]; } } catch (e) {}
    if (VIEWS.indexOf(s.camView) < 0) s.camView = 'side';      /* v0.16: an unknown view reads as the side view */
    s.isoAngle = Math.max(25, Math.min(45, s.isoAngle)); if (s.isoCorner !== 'right') s.isoCorner = 'left'; if (s.isoAim !== 'FIELD') s.isoAim = 'SCREEN'; if (!(s.isoZoom > 0.3 && s.isoZoom < 4)) s.isoZoom = 1;
    if (!(s.freeFov >= 30 && s.freeFov <= 100)) s.freeFov = 60; if (!s.freeCam || typeof s.freeCam !== 'object') s.freeCam = DEFAULT_SETTINGS.freeCam;
    if (PC_AI.MODES.indexOf(s.aiOff) < 0) s.aiOff = 'OFF'; if (PC_AI.SKILLS.indexOf(s.aiSkill) < 0) s.aiSkill = DEFAULT_SETTINGS.aiSkill; if (s.aiStyle !== 'SCRAMBLER' && s.aiStyle !== 'TYPE') s.aiStyle = 'POCKET'; if (['BALANCED', 'PASS', 'AIR'].indexOf(s.aiOffStyle) < 0) s.aiOffStyle = 'PASS'; if (['BALANCED', 'AGGRESSIVE', 'SOFT'].indexOf(s.cpuDefStyle) < 0) s.cpuDefStyle = 'BALANCED'; if (['OFF', 'ACROSS', 'SHORT', 'JET', 'ORBIT', 'STACK', 'MIX', 'AUTO'].indexOf(s.motion) < 0) s.motion = 'OFF'; if (['LEFT', 'MIDDLE', 'RIGHT', 'RANDOM'].indexOf(s.hash) < 0) s.hash = 'MIDDLE'; if (['AUTO', 'POCKET', 'HYBRID', 'SCRAMBLER', 'DUAL'].indexOf(s.qbType) < 0) s.qbType = 'AUTO'; if (PC_AI.RUNPLAYS.indexOf(s.aiRunPlay) < 0) s.aiRunPlay = DEFAULT_SETTINGS.aiRunPlay; if (PC_AI.SPEEDS.indexOf(s.aiSpeed) < 0) s.aiSpeed = 1; if (!(s.aiSeed >= 0 && s.aiSeed <= 1e9)) s.aiSeed = 1; s.aiSeed = Math.floor(s.aiSeed);      /* v0.19 */
    if (REALISM.indexOf(s.realism) < 0) s.realism = 'SIM'; if (s.startIn !== 'GAME') s.startIn = 'PLAYS'; if (s.youPlay !== 'DEFENSE') s.youPlay = 'OFFENSE'; if (!PHONE_SIZES[s.phoneTest]) s.phoneTest = 'OFF'; if (s.touch !== 'ON') s.touch = 'OFF';
    if (new URLSearchParams(location.search).get('phone') === '1') { const u = new URLSearchParams(location.search); s.touch = 'ON'; s.realism = 'SIM'; s.startIn = 'PLAYS'; s.liveDefense = 'ADVANCED'; s.debug = false; s.phoneTest = 'OFF'; if (u.get('view') === 'behind' || u.get('view') === 'side') s.camView = u.get('view'); else if (s.camView !== 'behind') s.camView = 'side'; if (u.get('side') === 'D') s.youPlay = 'DEFENSE'; else if (u.get('side') === 'O') s.youPlay = 'OFFENSE'; const ps = (u.get('pass') || '').toUpperCase(); if (PASS_STYLES.indexOf(ps) >= 0) s.passStyle = ps; }      /* v1.14: ?phone=1 presets */ if (PASS_STYLES.indexOf(s.passStyle) < 0) s.passStyle = 'TAGS'; if (!(s.snapZoom >= 1 && s.snapZoom <= 2)) s.snapZoom = 1.25; if (s.lobBy !== 'HOLD') s.lobBy = 'RT'; if (typeof s.holdPower !== 'boolean') s.holdPower = true; if (typeof s.qbEyes !== 'boolean') s.qbEyes = true; if (!s.mig37) { s.mig37 = true; s.hybridMax = 2.5; s.liveDefense = 'FULL'; }      /* v0.37 (once): a smaller throw adjustment (owner) and the real coverages (FULL) */      /* v0.28 */
    if (s.liveDefense !== 'FULL' && s.liveDefense !== 'ADVANCED') s.liveDefense = 'BASIC';      /* v0.15: an old save has no such key (BASIC); anything else is read as BASIC */
    if (s.scheme !== 1 && s.scheme !== 2 && s.scheme !== 3) s.scheme = 1;      /* v0.11.1: a saved scheme 4 (removed) falls back to 1; saved pull settings are not read at all */
    return s;
  }
  /* v0.28: the REALISM setting picks the config (SIM or ARCADE); the play numbers change from the next snap, the pace and the figure size at once */
  /* v0.62 RULES (SETTINGS > RULES): each of the v0.53-v0.60 SIM rules can be put back to its old version to feel what it changed (SIM only; from the next snap). */
  const RULE_SET = [
    { k: 'ruleCatch', s: 'CATCH BY POSITION (v0.53)', off: function (B) { delete B.CATCH; } },
    { k: 'ruleThrow', s: 'THROWS ON THE RUN, HITS, BATS (v0.60)', off: function (B) { if (B.CATCH) { B.CATCH = Object.assign({}, B.CATCH); delete B.CATCH.MOVE_BACK; B.CATCH.BAT_R = 0; } } },
    { k: 'ruleMan', s: 'MAN COVERAGE CHASE (v0.54)', off: function (B) { delete B.MAN; } },
    { k: 'ruleSpd', s: 'OWN SPEEDS, LB MIRRORS A BACK (v0.55)', off: function (B) { B.DSPD = 0; if (B.MAN) B.MAN = Object.assign({}, B.MAN, { MIRROR: 0 }); } },
    { k: 'ruleRead', s: 'DEEP MIDDLE AND HOOK READS (v0.56)', off: function (B) { B.COVER.READ = 0; } },
    { k: 'ruleSafe', s: 'NO FREE MOMENT AFTER A CATCH (v0.57)', off: function (B) { B.NO_SAFE = 0; } },
    { k: 'ruleRot', s: 'ROTATION, SLOTS, ZONE SPACING (v0.58-0.59)', off: function (B) { B.COVER.ROTATE = 0; B.COVER.SLOTS = 0; B.COVER.SPACE = 0; B.COVER.NO_PEEK = 0; } },
    { k: 'ruleChase', s: 'SCRAMBLE CHASE (v0.60)', off: function (B) { delete B.CHASE; } },
    { k: 'ruleHgt', s: 'BALL HEIGHT, REACH, THE LANE (v0.64)', off: function (B) { if (B.CATCH) { B.CATCH = Object.assign({}, B.CATCH, { HGT: 0, HANDS: 0.93 }); } } },
    { k: 'ruleDepth', s: 'REAL DBS IN NICKEL AND DIME (v0.64)', off: function (B) { delete B.DEPTH; } },
    { k: 'ruleContact', s: 'TACKLES BY CONTACT (v0.65)', off: function (B) { delete B.CONTACT; } },
    { k: 'ruleLine', s: 'LINE PLAY AS A CONTEST (v0.66)', off: function (B) { delete B.LINE; if (B.CATCH) B.CATCH = Object.assign({}, B.CATCH, { BAT_LANE: 0.8 }); } },
  ];
  let realMode = null; function syncRealism() {
    const key = settings.realism + '|' + RULE_SET.map(function (r) { return settings[r.k] === 'OLD' ? 1 : 0; }).join('') + '|' + (settings.qbType || 'AUTO');
    if (realMode !== key || !lab.cfgNow) {
      realMode = key; let c = cfgFor(settings.realism);
      if (settings.realism !== 'ARCADE' && c.BODY && c.BODY.QBT && settings.qbType && settings.qbType !== 'AUTO') { c = Object.assign({}, c); c.BODY = Object.assign({}, c.BODY); c.BODY.QBT = Object.assign({}, c.BODY.QBT, { FORCE: settings.qbType }); }      /* v0.70: the QB type you chose */
      if (settings.realism !== 'ARCADE' && c.BODY && RULE_SET.some(function (r) { return settings[r.k] === 'OLD'; })) {
        c = Object.assign({}, c); c.BODY = Object.assign({}, c.BODY); if (c.BODY.COVER) c.BODY.COVER = Object.assign({}, c.BODY.COVER);
        RULE_SET.forEach(function (r) { if (settings[r.k] === 'OLD') r.off(c.BODY); });
      }
      lab.cfgNow = c; PC_ACTIVE = lab.cfgNow; PC_LOOK = lab.cfgNow.LOOK;
    }
    return lab.cfgNow;
  }
  syncRealism();
  function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} }
  freeCam.load(settings.freeCam);      /* v0.17: the last FREE camera is restored (also again every time FREE is chosen) */
  function saveFreeCam() { settings.freeCam = freeCam.json(); saveSettings(); lab.freeDirty = 0; }      /* v0.17: the FREE camera goes into the saved settings when it has been still for half a second, and when the view is left */
  window.addEventListener('beforeunload', function () { if (lab.freeDirty) saveFreeCam(); });

  /* ---------- v0.12: the play call (the call sheet) ---------- */
  const CALLS = ['RANDOM'].concat(PLAY_IDS, RUN_IDS, RUN_IDS_SIM, PLAY_IDS_QP);      /* v1.02: then the rollouts (SPRINT OUT, ROLL SMASH, BOOTLEG; SIM moves the QB) */      /* v0.87: then the SIM-only runs (COUNTER) */       /* lab.ci indexes this list: 0 = RANDOM (the default), then the library in order, then the four run plays (v0.14) */
  function callNow() { return CALLS[lab.ci]; }
  function drawnId() { return callNow() === 'RANDOM' ? (lab.mode === 'game' && lab.game ? lab.game.callId() : randomPlayId(seed, lab.playNo, !!settings.runsInRandom)) : callNow(); }
  function nameOf(id) { return PLAY_BY_ID[id] ? PLAY_BY_ID[id].name : RUN_NAMES[id]; }
  function playNow() { return PLAY_BY_ID[drawnId()]; }
  function playLabel() { if (lab.sim && lab.sim.pack) return 'PACK ' + PPNEW.pack + ': ' + lab.sim.pack.setup.call.name + (settings.packPlay === 'RANDOM' ? ' (RANDOM)' : '') + '  vs  ' + lab.sim.pack.setup.def.id; if (defMode()) return 'AI OFFENSE: ' + (lab.sim && lab.sim.state.phase === 'pre' ? '?' : (lab.dCall ? nameOf(lab.dCall) : '?')); return 'PLAY: ' + nameOf(drawnId()) + (callNow() === 'RANDOM' ? ' (RANDOM)' : ''); }
  /* ---------- v0.15 (E4): LIVE DEFENSE. BASIC = the lab's MAN / ZONE exactly as before; FULL = the phone's 14 schemes with their looks (passes only) ---------- */
  lab.liveSel = liveOf(q.get('live'));            /* practice: a forced scheme id (null = the weighted pick); ?live=c3 forces one and turns FULL on for this page */
  if (lab.liveSel && !(settings.liveDefense === 'ADVANCED' || LIVE_IDS.indexOf(lab.liveSel) >= 0)) settings.liveDefense = 'ADVANCED'; else if (lab.liveSel && settings.liveDefense === 'BASIC') settings.liveDefense = 'FULL';      /* v0.27: ?live= with an ADVANCED id turns ADVANCED on */
  function isFull() { return settings.liveDefense === 'FULL' || settings.liveDefense === 'ADVANCED'; }
  function liveList() { return settings.liveDefense === 'ADVANCED' ? LIVE_ADV_IDS : LIVE_IDS; }
  lab.dcm = dcNew(); lab.dcHot = null;      /* v1.21: practice has a coordinator memory too (pass concepts only) */
  function labHash(run) { const h = labHash0(); if (run && h.bd < 0) h.flip = true; return h; }      /* v1.45: from the left (top) hash a run goes the other way, to the wide side */
  function labHash0() {      /* v1.44 (SIM, BODY.HASH): the Training Room's ball spot: LEFT / MIDDLE / RIGHT hash, or RANDOM (its own stream: seed + play number). LEFT is the top of the screen (the offense's left going right) */
    const HS = activeCfg().BODY && activeCfg().BODY.HASH, h = settings.hash; if (!HS || !h || h === 'MIDDLE') return {};
    if (h === 'LEFT') return { bd: -HS.BD }; if (h === 'RIGHT') return { bd: HS.BD };
    const u = mulberry32((seed ^ Math.imul(lab.playNo + 1, 0x2545F491) ^ 0x4A53) >>> 0)(); return u < 1 / 3 ? { bd: -HS.BD } : u < 2 / 3 ? {} : { bd: HS.BD };
  }
  function labMotion() {      /* v1.35: the MOTION setting on a drill play (MIX draws from its own stream: seed + play number) */
    const m = settings.motion; if (!m || m === 'OFF' || m === 'AUTO') return {};
    let k = m; if (k === 'MIX') { const u = mulberry32((seed ^ Math.imul(lab.playNo + 1, 0x2545F491) ^ 0x4D07) >>> 0)(); k = u < 0.5 ? null : u < 0.65 ? 'ACROSS' : u < 0.75 ? 'SHORT' : u < 0.85 ? 'JET' : u < 0.92 ? 'ORBIT' : 'STACK'; }
    return k ? { motion: { kind: k, r: 2 } } : {};
  }
  function liveNow() {
    if (!isFull()) return undefined; let force = lab.liveSel; lab.dcHot = null;
    const H = activeCfg().BODY && activeCfg().BODY.DC && activeCfg().BODY.DC.HOT_PASS;
    if (!force && H && H.ON && !defMode()) { const g2 = mulberry32((seed ^ Math.imul(lab.playNo + 1, 0x3C6EF372) ^ 0x9E37) >>> 0), pool = (settings.liveDefense === 'ADVANCED' ? LIVE_ADV : LIVE_SCHEMES).filter(function (s) { return !s.sy && LIVE_FAM[s.id] !== 'V'; }), cx = dcPassCounter(lab.dcm, H, pool, g2()); if (cx) { force = cx.id; lab.dcHot = cx; } }      /* v1.21 (SIM, DC.HOT_PASS): a pass concept that keeps hurting the RANDOM defense makes it call what has stopped it */
    return pickLive(seed, lab.playNo, settings.diff - 5, force, undefined, settings.liveDefense);
  }
  function defLabel() { return isFull() && lab.mode !== 'game' ? (lab.liveSel ? LIVE_BY_ID[lab.liveSel].name : 'RANDOM DEFENSE') : DEFENSE_NAMES[lab.di]; }
  function liveLine(res) { const p = res && res.play; if (!p || !p.scheme) return ''; return 'DEFENSE ' + LIVE_BY_ID[p.scheme].name + (p.look ? ' (SHOWED ' + LIVE_SHELLS[p.look].name + ')' : '') + '  ' + p.rush + ' RUSH'; }
  lab.lastRun = 'inside';       /* v0.14: the RUN button (X / x) runs the last run play you called from the sheet, INSIDE RUN until you have called one */
  function setCall(i) { lab.ci = (i + CALLS.length) % CALLS.length; if (RUN_NAMES[CALLS[lab.ci]]) lab.lastRun = CALLS[lab.ci]; if (lab.mode === 'game' && lab.game) lab.game.act({ t: !RUN_NAMES[CALLS[lab.ci]] && CALLS[lab.ci] !== 'RANDOM' && activeCfg().BODY && activeCfg().BODY.AUD && activeCfg().BODY.AUD.ON ? 'AUDIBLE' : 'CALL', play: CALLS[lab.ci] });      /* v1.39 (SIM): a pass call keeps the defense already lined up (an audible); a run is a new call */ if (lab.stage === 'play' || lab.stage === 'choice') newPlay(); }
  (function () { const p = playOf(q.get('call')), rid = runPlayOf(q.get('call')); if (p) lab.ci = CALLS.indexOf(p.id); else if (rid) { lab.ci = CALLS.indexOf(rid); lab.lastRun = rid; } })();      /* ?call=SMASH starts with that play called (the old browser tests use it) */
  lab.call = callNow; lab.drawn = drawnId; lab.calls = CALLS;      /* hooks for the tests */
  const SHEET_TABS = ['RANDOM', 'ALL', 'QUICK', 'MIDDLE', 'DEEP', 'SIDELINE', 'SCREEN', 'MAX', 'RUN'], SH_COLS = 7, SH_ROWS = 4;      /* v0.26: the phone's 64 plays do not fit on one page: 4 rows show, sh.top is the first row, the cursor drags it along */
  function sheetScroll(sh) { const r = Math.floor(sh.i / SH_COLS), n = Math.ceil(sheetList(sh.tab).length / SH_COLS); if (r < sh.top) sh.top = r; if (r > sh.top + SH_ROWS - 1) sh.top = r - SH_ROWS + 1; sh.top = Math.max(0, Math.min(Math.max(0, n - SH_ROWS), sh.top)); }
  function sheetList(tab) { return tab === 0 ? ['RANDOM'] : tab === 1 ? PLAY_IDS.slice() : SHEET_TABS[tab] === 'RUN' ? RUN_IDS.concat(RUN_IDS_SIM) : SHEET_TABS[tab] === 'MAX' ? PLAY_IDS.filter(function (id) { return PLAY_BY_ID[id].max; }) : PLAY_IDS.filter(function (id) { return PLAY_BY_ID[id].cat === SHEET_TABS[tab]; }); }
  function openSheet() {
    if (lab.stage !== 'play' || lab.sim.state.phase !== 'pre' || lab.sheet) return;
    const c = callNow(), tab = c === 'RANDOM' ? 0 : RUN_NAMES[c] ? SHEET_TABS.indexOf('RUN') : 1, list = sheetList(tab);
    lab.sheet = { tab: tab, r: 0, i: Math.max(0, list.indexOf(c)), top: 0 }; sheetScroll(lab.sheet);         /* it opens on the current call; the clock is not running before the snap */
  }
  function sheetPick() { const sh = lab.sheet, id = sheetList(sh.tab)[sh.i]; if (!id) return; lab.sheet = null; setCall(CALLS.indexOf(id)); }
  function sheetTab(d) { const sh = lab.sheet; sh.tab = (sh.tab + d + SHEET_TABS.length) % SHEET_TABS.length; sh.i = 0; sh.top = 0; }
  function sheetUi(u) {
    const sh = lab.sheet;
    if (u.t === 'SBACK' || u.t === 'CALLSHEET') { lab.sheet = null; return; }       /* B closes without changing the call */
    if (u.t === 'STAB') { sheetTab(u.d); return; }
    if (u.t !== 'NAV') return;
    const n = sheetList(sh.tab).length;
    if (sh.r === -1) {         /* the tab row: left / right change the tab, down goes into the grid */
      if (u.dx) sheetTab(u.dx); else if (u.dy > 0 || u.ok) sh.r = 0;
      return;
    }
    if (u.ok) { sheetPick(); return; }
    if (u.dx) sh.i = Math.max(0, Math.min(n - 1, sh.i + u.dx));
    if (u.dy) { const j = sh.i + u.dy * SH_COLS; if (j < 0) sh.r = -1; else if (j <= n - 1) sh.i = j; else if (u.dy > 0 && Math.floor(sh.i / SH_COLS) < Math.floor((n - 1) / SH_COLS)) sh.i = n - 1; }
    sheetScroll(sh);
  }
  /* a small diagram of a play from its data: line of scrimmage, receivers as dots (1 2 3 R T), route lines with an arrowhead where the route keeps going and a bar where it stops, a block mark for BLOCK */
  function drawPlayThumb(pl, x, y, w, h) {
    const k = Math.min(w / 44, h / 33), cx = x + w / 2, top = y + 3, X0 = 26;      /* depth -6..+26 up the card, 40 yd across */
    const gx = function (yy) { return cx + (yy - 20) * k; }, gy = function (xx) { return top + (X0 - xx) * k; };
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 2, gy(0)); ctx.lineTo(x + w - 2, gy(0)); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; for (let i = -3; i <= 3; i++) ctx.fillRect(gx(20 + i * 2.2) - 2, gy(-1) - 2, 4, 4);      /* the line */
    const G = playGeom(pl), lab1 = ['1', '2', '3', 'R', 'T'];
    G.forEach(function (g, i) {
      const col = i === 3 ? '#ffb020' : '#7fd0ff', px = gx(g.y), py = gy(g.x);
      if (g.t === 'BLOCK') { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - 4, py - 7); ctx.lineTo(px + 4, py - 7); ctx.stroke(); }
      else {
        const pts = [{ x: g.x, y: g.y }].concat(g.pts.filter(function (q, j) { return j > 0 || Math.hypot(q.x - g.x, q.y - g.y) > 0.01; }));
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); pts.forEach(function (q, j) { if (j) ctx.lineTo(gx(q.y), gy(q.x)); else ctx.moveTo(gx(q.y), gy(q.x)); }); ctx.stroke();
        const e = pts[pts.length - 1], b = pts[Math.max(0, pts.length - 2)];
        if (pts.length > 1) {
          const ex = gx(e.y), ey = gy(e.x), a = Math.atan2(ey - gy(b.x), ex - gx(b.y));
          if (g.cont) { ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - 6 * Math.cos(a - .5), ey - 6 * Math.sin(a - .5)); ctx.lineTo(ex - 6 * Math.cos(a + .5), ey - 6 * Math.sin(a + .5)); ctx.closePath(); ctx.fill(); }
          else { ctx.beginPath(); ctx.moveTo(ex - 4 * Math.sin(a), ey + 4 * Math.cos(a)); ctx.lineTo(ex + 4 * Math.sin(a), ey - 4 * Math.cos(a)); ctx.stroke(); }
        }
      }
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, py, 4.5, 0, 7); ctx.fill(); ctx.fillStyle = '#0a1020'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab1[i], px, py + .5);
    });
    ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.arc(gx(20), gy(-5), 4, 0, 7); ctx.fill();      /* the QB */
  }
  /* v0.14: a run card: the line, the blocking arrows (blocker -> the defender he takes), the RB's path (gold; dashed fake-pass routes on the draw). Positions are the lab's formation in the phone's 0..40 units. */
  function drawRunThumb(id, x, y, w, h) {
    const rp = RUNPLAYS_ALL[id], k = Math.min(w / 34, h / 21.5), cx = x + w / 2, top = y + 3, X0 = 14.5;
    const gx = function (yy) { return cx + (yy - 20) * k; }, gy = function (xx) { return top + (X0 - xx) * k; };
    const POS = { QB: [-5, 20], TE: [-1, 11], WR1: [-1, 5], WR2: [-1, 35], WR3: [-1, 28], RB: [-5, 15.5] }; CFG.OL_Y.forEach(function (o, i) { POS['OL' + (i + 1)] = [-1, 20 + o]; });
    CFG.DL_Y.forEach(function (o, i) { POS['DL' + (i + 1)] = [CFG.DL_X, 20 + o]; }); CFG.LB_Y.forEach(function (o, i) { POS['LB' + (i + 1)] = [CFG.LB_X, 20 + o]; });
    POS.DB1 = [7, 6]; POS.DB2 = [7, 34]; POS.DB3 = [7, 29]; POS.DB4 = [14, 20];
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 2, gy(0)); ctx.lineTo(x + w - 2, gy(0)); ctx.stroke();
    const P = function (n) { return { x: gx(POS[n][1]), y: gy(POS[n][0]) }; };
    ctx.lineWidth = 1.3;
    runBlocks(id).forEach(function (pr) {         /* blocking arrow: a line with a T at the defender */
      const a = P(pr[0]), b = P(pr[1]), ang = Math.atan2(b.y - a.y, b.x - a.x), s = pr[0].indexOf('WR') === 0 ? '#7fd0ff' : '#9fb4e8';
      ctx.strokeStyle = s; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - 4 * Math.cos(ang), b.y - 4 * Math.sin(ang)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b.x - 4 * Math.cos(ang) - 3.5 * Math.sin(ang), b.y - 4 * Math.sin(ang) + 3.5 * Math.cos(ang)); ctx.lineTo(b.x - 4 * Math.cos(ang) + 3.5 * Math.sin(ang), b.y - 4 * Math.sin(ang) - 3.5 * Math.cos(ang)); ctx.stroke();
    });
    ['DL1', 'DL2', 'DL3', 'DL4', 'LB1', 'LB2', 'LB3', 'DB1', 'DB2', 'DB3', 'DB4'].forEach(function (n) { const p = P(n); ctx.strokeStyle = '#e06b6b'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(p.x - 2.5, p.y - 2.5); ctx.lineTo(p.x + 2.5, p.y + 2.5); ctx.moveTo(p.x + 2.5, p.y - 2.5); ctx.lineTo(p.x - 2.5, p.y + 2.5); ctx.stroke(); });
    if (rp.drop) { ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(127,208,255,.7)'; ctx.lineWidth = 1.2; ['WR1', 'WR2', 'WR3', 'TE'].forEach(function (n) { const a = P(n); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x, a.y - 22 * k); ctx.stroke(); }); ctx.setLineDash([]); }
    ['OL1', 'OL2', 'OL3', 'OL4', 'OL5'].forEach(function (n) { const p = P(n); ctx.fillStyle = '#9fb4e8'; ctx.fillRect(p.x - 3, p.y - 3, 6, 6); });
    ['WR1', 'WR2', 'WR3', 'TE'].forEach(function (n) { const p = P(n); ctx.fillStyle = '#7fd0ff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 7); ctx.fill(); });
    const m = rp.mesh || CFG.RUN.MESH, ho = rp.hole, rb0 = P('RB'), mp = { x: gx(20 + m[1]), y: gy(m[0]) }, hp = { x: gx(20 + ho[1]), y: gy(ho[0]) }, up = { x: gx(20 + ho[1] * 1.04), y: gy(ho[0] + 9) };
    const qb = P('QB'), qb2 = rp.drop ? { x: qb.x, y: qb.y + 1.8 * k } : qb;
    ctx.strokeStyle = '#ffd400'; ctx.fillStyle = '#ffd400'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(rb0.x, rb0.y); ctx.quadraticCurveTo(mp.x, mp.y, mp.x, mp.y); ctx.quadraticCurveTo((mp.x + hp.x) / 2 + (hp.x - mp.x) * .15, (mp.y + hp.y) / 2 + 3, hp.x, hp.y); ctx.lineTo(up.x, up.y); ctx.stroke();
    const a = Math.atan2(up.y - hp.y, up.x - hp.x); ctx.beginPath(); ctx.moveTo(up.x, up.y); ctx.lineTo(up.x - 7 * Math.cos(a - .5), up.y - 7 * Math.sin(a - .5)); ctx.lineTo(up.x - 7 * Math.cos(a + .5), up.y - 7 * Math.sin(a + .5)); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(rb0.x, rb0.y, 4.2, 0, 7); ctx.fill(); ctx.fillStyle = '#0a1020'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('R', rb0.x, rb0.y + .5);
    ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.arc(qb2.x, qb2.y, 3.8, 0, 7); ctx.fill();      /* the QB (further back on the draw) */
  }
  function drawSheet() {
    const sh = lab.sheet, list = sheetList(sh.tab), cur = callNow(), pad = input.mode() === 'pad';
    ctx.fillStyle = 'rgba(5,7,13,.97)'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd400'; ctx.font = 'bold 20px monospace'; ctx.fillText('CALL SHEET', 14, 18);
    ctx.fillStyle = '#9ad0ee'; ctx.font = '12px monospace'; ctx.fillText('CALLED NOW: ' + (cur === 'RANDOM' ? 'RANDOM' : nameOf(cur)) + '   (STAYS UNTIL YOU CHANGE IT)', 160, 18);
    SHEET_TABS.forEach(function (t, i) {
      const x = 14 + i * 100, on = i === sh.tab, foc = on && sh.r === -1;
      ctx.fillStyle = on ? '#26386f' : '#141c38'; ctx.fillRect(x, 40, 94, 28); ctx.strokeStyle = foc ? '#ffd400' : on ? '#9ad0ee' : '#4a5578'; ctx.lineWidth = foc ? 3 : 1; ctx.strokeRect(x + .5, 40.5, 94, 28);
      ctx.fillStyle = on ? '#ffd400' : '#a9b9e6'; ctx.font = (on ? 'bold ' : '') + '13px monospace'; ctx.textAlign = 'center'; ctx.fillText(t, x + 47, 54);
      lab.hits.push({ x: x, y: 40, w: 94, h: 28, fn: function () { sh.tab = i; sh.i = 0; sh.r = -1; sh.top = 0; } });
    });
    const cw = 128, ch = 96, gap = 6, x0 = 11, y0 = 78;
    list.forEach(function (id, i) {
      const row = Math.floor(i / SH_COLS) - (sh.top || 0); if (row < 0 || row >= SH_ROWS) return;
      const cx = x0 + (i % SH_COLS) * (cw + gap), cy = y0 + row * (ch + gap), isRand = id === 'RANDOM', sel = sh.r !== -1 && i === sh.i, isCur = cur === id;
      ctx.fillStyle = sel ? '#26386f' : '#141c38'; ctx.fillRect(cx, cy, cw, ch); ctx.strokeStyle = sel ? '#ffd400' : isCur ? '#4ee08a' : '#4a5578'; ctx.lineWidth = sel ? 3 : isCur ? 2 : 1; ctx.strokeRect(cx + .5, cy + .5, cw, ch);
      if (isRand) { ctx.fillStyle = '#a9b9e6'; ctx.font = 'bold 40px monospace'; ctx.textAlign = 'center'; ctx.fillText('?', cx + cw / 2, cy + 36); ctx.font = '10px monospace'; ctx.fillText('A NEW PLAY EVERY SNAP', cx + cw / 2, cy + 62); ctx.fillText(settings.runsInRandom ? '(RUN PLAYS TOO: 30%)' : '(NOT THE HAIL MARY)', cx + cw / 2, cy + 74); }
      else if (RUN_NAMES[id]) drawRunThumb(id, cx, cy, cw, ch - 16);
      else drawPlayThumb(PLAY_BY_ID[id], cx, cy, cw, ch - 16);
      ctx.fillStyle = isCur ? '#4ee08a' : '#eef2ff'; ctx.font = (isCur ? 'bold ' : '') + '11px monospace'; ctx.textAlign = 'center'; ctx.fillText(isRand ? 'RANDOM' : nameOf(id), cx + cw / 2, cy + ch - 8);
      lab.hits.push({ x: cx, y: cy, w: cw, h: ch, fn: function () { sh.i = i; sh.r = 0; sheetPick(); } });
    });
    if (list.length > SH_COLS * SH_ROWS) { const t0 = (sh.top || 0) * SH_COLS; ctx.textAlign = 'right'; ctx.fillStyle = '#9ad0ee'; ctx.font = '12px monospace'; ctx.fillText('PLAYS ' + (t0 + 1) + '-' + Math.min(list.length, t0 + SH_COLS * SH_ROWS) + ' OF ' + list.length + '   (UP / DOWN SCROLLS)', W - 14, 18); ctx.textAlign = 'left'; }
    if (SHEET_TABS[sh.tab] === 'RUN' && sh.r !== -1 && list[sh.i]) {         /* v0.14: two lines on how the highlighted run play differs */
      const rp = RUNPLAYS_ALL[list[sh.i]]; ctx.textAlign = 'left'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 14px monospace'; ctx.fillText(rp.name, 14, 206);
      ctx.fillStyle = '#eef2ff'; ctx.font = '13px monospace'; ctx.fillText(rp.how[0], 14, 228); ctx.fillText(rp.how[1], 14, 248);
      ctx.fillStyle = '#9ad0ee'; ctx.font = '11px monospace'; ctx.fillText('CALL IT, THEN SNAP: THE QB HANDS OFF AND YOU STEER THE RB (A OR RT = JUKE). THE RUN BUTTON (X / x) REPEATS THE LAST RUN YOU CALLED.', 14, 276);
    }
    ctx.textAlign = 'left'; ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace';
    ctx.fillText(pad ? 'D-PAD / LEFT STICK = MOVE   A = CALL IT   B = CLOSE (NO CHANGE)   LB / RB = TAB' : 'ARROWS = MOVE   ENTER = CALL IT   ESC or C = CLOSE (NO CHANGE)   Q / E = TAB', 14, 524);
    ctx.fillStyle = '#7fd0ff'; ctx.fillText('1 2 3 = WIDE LEFT, WIDE RIGHT, SLOT   R = BACK   T = TIGHT END   BAR = ROUTE STOPS   ARROW = KEEPS GOING', 14, 510);
  }

  /* ---------- v0.13: CALL YOUR DEFENSE (the pick screen before each CPU drive) ---------- */
  const DC_ROWS = [['AUTO'], ['c3', 'c2', 't2', 'c4', 'c6'], ['c1', 'c2m'], ['c0', 'b1', 'fz', 'six', 'sb'], ['bear', 'pv']], DC_LABELS = ['', 'ZONE', 'MAN', 'PRESSURE', 'SPECIAL'];
  function dcOpen() {
    const last = lab.game.state.dcLast || 'AUTO'; let r = 0, c = 0;
    DC_ROWS.forEach(function (row, i) { const j = row.indexOf(last); if (j >= 0) { r = i; c = j; } });
    lab.dc = { r: r, c: c, sel: last, last: lab.game.state.dcLast };      /* the scheme called last drive is the one highlighted instead of AUTO */
  }
  function dcConfirm(id) { lab.game.act({ t: 'DCALL', id: id }); lab.dc = null; after(); }
  function dcUi(u) {
    const d = lab.dc; if (!d) return;
    if (u.t === 'SBACK') { dcConfirm('AUTO'); return; }         /* Escape or B = AUTO */
    if (u.t !== 'NAV') return;
    if (u.ok) { if (d.r < DC_ROWS.length) { d.sel = DC_ROWS[d.r][d.c]; d.r = DC_ROWS.length; d.c = 0; } else dcConfirm(d.sel); return; }       /* A on a card picks it and moves to CALL IT; A on CALL IT confirms */
    if (u.dx && d.r < DC_ROWS.length) d.c = Math.max(0, Math.min(DC_ROWS[d.r].length - 1, d.c + u.dx));
    if (u.dy) { d.r = Math.max(0, Math.min(DC_ROWS.length, d.r + u.dy)); if (d.r < DC_ROWS.length) d.c = Math.min(d.c, DC_ROWS[d.r].length - 1); else d.c = 0; }
  }
  function spotOf(sp) { return sp <= 50 ? 'OWN ' + Math.round(sp) : 'YOUR ' + Math.round(100 - sp); }
  function drawDcall() {
    const g = lab.game, G = g.state, d = lab.dc; if (!d || !G.dc) return;
    const pad = input.mode() === 'pad', h = g.hud();
    ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd400'; ctx.font = 'bold 20px monospace'; ctx.fillText('CALL YOUR DEFENSE', 14, 18);
    ctx.fillStyle = '#eef2ff'; ctx.font = '13px monospace';
    ctx.fillText((h.q > 4 ? 'OT' : 'Q' + h.q) + ' ' + mmss(h.sec) + '    ' + meT().nm + ' ' + G.score[0] + ' (YOU)   ' + cpuT().nm + ' ' + G.score[1] + ' (CPU)    THEIR BALL AT ' + spotOf(G.dc.start), 14, 44);
    ctx.fillStyle = '#9ad0ee'; ctx.font = '12px monospace'; ctx.fillText('LAST DRIVES: ' + (G.dcStyles.length ? G.dcStyles.slice().reverse().join('  ') + '   (NEWEST FIRST)' : 'NONE YET') + '        THEIR NEXT DRIVE STYLE IS HIDDEN: PASS OR RUN', 14, 64);
    const cw = 172, ch = 50, gx = 14, gap = 8; let y = 84;
    DC_ROWS.forEach(function (row, r) {
      if (DC_LABELS[r]) { ctx.fillStyle = '#a9b9e6'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left'; ctx.fillText(DC_LABELS[r], gx, y + 6); y += 14; }
      row.forEach(function (id, c) {
        const x = gx + c * (cw + gap), sc = id === 'AUTO' ? null : PC_DC.SCHEMES.filter(function (q) { return q.id === id; })[0], on = d.r === r && d.c === c, sel = d.sel === id;
        ctx.fillStyle = on ? '#26386f' : '#141c38'; ctx.fillRect(x, y, cw, ch); ctx.strokeStyle = on ? '#ffd400' : sel ? '#4ee08a' : '#4a5578'; ctx.lineWidth = on ? 3 : sel ? 2 : 1; ctx.strokeRect(x + .5, y + .5, cw, ch);
        ctx.textAlign = 'left'; ctx.fillStyle = sel ? '#4ee08a' : '#eef2ff'; ctx.font = 'bold 13px monospace'; ctx.fillText(sc ? sc.name : 'AUTO', x + 8, y + 16);
        ctx.fillStyle = '#a9b9e6'; ctx.font = '10px monospace';
        if (sc) { ctx.fillText('BEST VS ' + sc.best, x + 8, y + 31); ctx.fillText('WEAK VS ' + sc.weak, x + 8, y + 42); } else ctx.fillText('THE GAME PICKS - NO TILT', x + 8, y + 33);
        if (d.last === id || (!d.last && id === 'AUTO' && false)) { ctx.fillStyle = '#ffb020'; ctx.textAlign = 'right'; ctx.fillText('LAST CALL', x + cw - 6, y + 16); }
        lab.hits.push({ x: x, y: y, w: cw, h: ch, fn: function () { d.sel = id; d.r = DC_ROWS.length; d.c = 0; } });
      });
      y += ch + 8;
    });
    const bx = W / 2 - 120, on = d.r === DC_ROWS.length;
    ctx.fillStyle = on ? '#26386f' : '#1b2a55'; ctx.fillRect(bx, 478, 240, 34); ctx.strokeStyle = on ? '#ffd400' : '#4ee08a'; ctx.lineWidth = on ? 3 : 1; ctx.strokeRect(bx + .5, 478.5, 240, 34);
    ctx.fillStyle = '#eef2ff'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; const nm = d.sel === 'AUTO' ? 'AUTO' : PC_DC.SCHEMES.filter(function (q) { return q.id === d.sel; })[0].name; ctx.fillText('CALL IT: ' + nm, W / 2, 495);
    lab.hits.push({ x: bx, y: 478, w: 240, h: 34, fn: function () { dcConfirm(d.sel); } });
    ctx.textAlign = 'left'; ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace';
    ctx.fillText(pad ? 'D-PAD / STICK = MOVE   A = PICK, THEN A ON CALL IT   B = AUTO' : 'ARROWS = MOVE   ENTER = PICK, THEN ENTER ON CALL IT   ESC = AUTO', 14, 528);
  }


  /* ---------- v0.19: AI OFFENSE (WATCH / ASSIST). The brain (src/brain.js) plays through the adapter (src/brain-adapter.js): the very actions a human's controller makes. ---------- */
  lab.ai = null; lab.aiCtl = 'ai'; lab.aiPlayed = false; lab.aiT = 0; lab.aiPause = 0; lab.aiNote = null; lab.aiBack = false; lab.aiSeenMode = settings.aiOff;
  function aiOn() { return lab.mode === 'game' && !!lab.game && settings.aiOff !== 'OFF'; }
  function aiHas() { return aiOn() && lab.aiCtl === 'ai'; }
  function aiGet() {      /* one brain per game (a new skill or seed starts a fresh brain) */
    const key = settings.aiSkill + '|' + settings.aiSeed + '|' + settings.aiBrake + '|' + settings.aiRunPlay + '|' + settings.aiStyle + '|' + settings.aiOffStyle;
    if (!lab.ai || lab.aiGame !== lab.game || lab.aiKey !== key) {
      lab.aiGame = lab.game; lab.aiKey = key;
      lab.ai = createBrainPlayer({ host: { game: lab.game, sim: function () { return lab.sim; }, rebuild: function () { newPlay(); return lab.sim; } }, skill: settings.aiSkill, seed: settings.aiSeed, brake: !!settings.aiBrake, runPlay: settings.aiRunPlay, qbStyle: settings.aiStyle, callStyle: settings.aiOffStyle });      /* v0.20: the field and the run hole are always sent (adapter defaults); v0.21: field.oob too, and the brake is a setting, now ON by default */
    }
    return lab.ai;
  }
  function aiGive() { lab.aiCtl = 'ai'; lab.aiBack = false; lab.aiT = 0; lab.aiPause = PC_AI.PAUSE; lab.aiNote = { t: PC_AI.NOTE_S, text: 'THE AI HAS IT' }; lab.pending = []; input.resetSchemes(); }
  function aiTake() { lab.aiCtl = 'human'; lab.aiBack = false; lab.aiPause = PC_AI.PAUSE; lab.aiNote = { t: PC_AI.NOTE_S, text: 'YOU HAVE IT' }; lab.pending = []; input.resetSchemes(); }
  function aiToggle() {      /* the G key, a pad BACK press, the on-screen button */
    if (!aiOn() || lab.stage === 'start' || lab.stage === 'pick') return;
    if (lab.aiCtl === 'ai') aiTake();
    else if (lab.stage === 'play' && lab.sim.state.phase === 'live') { lab.aiBack = true; lab.aiNote = { t: PC_AI.NOTE_S, text: 'THE AI TAKES OVER AFTER THIS PLAY' }; }      /* never in the middle of a play: the brain has not seen this snap */
    else aiGive();
  }
  const AI_KEEP = ['SETTINGS', 'TEST', 'REMAP_END', 'VIEW', 'CORNER', 'CAM', 'TAKEOVER', 'ANY'], AI_TOUCH = ['CALLSHEET', 'RUN', 'KICK', 'CONCEPT', 'DEFENSE', 'SCHEME', 'PICK', 'OK'];
  function aiFilter(out) {      /* what the controller may do while the AI has the offense */
    if (!aiOn()) return;
    out.ui = out.ui.map(function (u) { return u.t === 'RESET' ? { t: 'TAKEOVER' } : u; });      /* with the AI on, BACK / Shift+R is the hand-over key (a play reset has no use) */
    if (lab.aiCtl !== 'ai' || lab.stage === 'final' || lab.stage === 'start' || lab.stage === 'pick') return;
    const keep = function (u) { return AI_KEEP.indexOf(u.t) >= 0 || (u.t === 'NAV' && lab.settingsOpen); };
    if (settings.aiOff === 'ASSIST' && !lab.settingsOpen && !lab.view) {
      const touch = out.actions.some(function (a) { return (a.t !== 'STEER' && a.t !== 'QBMOVE') || Math.hypot(a.x || 0, a.y || 0) > 0.25; }) || out.ui.some(function (u) { return AI_TOUCH.indexOf(u.t) >= 0; });
      if (touch) aiTake();
    }
    out.actions = []; out.ui = out.ui.filter(keep);
  }
  let aiVerS = null;
  function aiVer() { if (!aiVerS) aiVerS = String(makeBrain({ skill: 'tester', seed: 1 }).version).split(' (')[0].toUpperCase(); return aiVerS; }      /* v0.20: 'BRAIN 1.1' (brain.version, up to the first bracket) */
  function aiStatus() {
    if (!aiOn()) return null;
    const sk = settings.aiSkill.toUpperCase();
    if (lab.aiCtl === 'ai') return { who: 'AI', text: 'AI OFFENSE: ' + settings.aiOff + '   THE BRAIN (' + sk + ', SEED ' + settings.aiSeed + ') IS PLAYING   ' + aiVer() + (settings.aiSpeed > 1 ? '   ' + settings.aiSpeed + 'X' : ''), btn: 'TAKE OVER  (G)' };
    return { who: 'YOU', text: 'AI OFFENSE: ' + settings.aiOff + '   YOU ARE PLAYING' + (lab.aiBack ? '   (THE AI TAKES OVER AFTER THIS PLAY)' : ''), btn: 'GIVE BACK  (G)' };
  }
  function drawAi() {
    const stt = aiStatus(); if (!stt || lab.stage === 'start' || lab.stage === 'pick') return;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(8,12,24,.82)'; ctx.fillRect(0, 36, 700, 20);
    ctx.fillStyle = stt.who === 'AI' ? '#7fd0ff' : '#4ee08a'; ctx.font = 'bold 12px monospace'; ctx.fillText(stt.text, 8, 46);
    btn(W - 168, 37, 160, 22, stt.btn, aiToggle);
    if (lab.aiNote) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(W / 2 - 230, 150, 460, 46); ctx.fillStyle = '#ffd400'; ctx.font = 'bold 26px monospace'; ctx.fillText(lab.aiNote.text, W / 2, 173); ctx.textAlign = 'left'; }
    if (settings.aiRead && lab.ai) {
      const rd = lab.ai.brain.lastRead(), tr = lab.ai.lastTruth, y0 = H - (settings.debug ? 64 : 4) - 52;
      ctx.fillStyle = 'rgba(8,12,24,.85)'; ctx.fillRect(0, y0, 620, 50); ctx.font = '12px monospace'; ctx.textAlign = 'left';
      ctx.fillStyle = '#7fd0ff'; ctx.fillText('THE BRAIN SAW:   ' + (rd ? 'RUSH ' + rd.rush + '   MAN ' + (rd.man === undefined ? '-' : rd.man ? 'YES' : 'NO') + '   COVER ' + (rd.cov === undefined ? '-' : rd.cov) + '   MIRROR ' + (rd.mir === undefined ? '-' : rd.mir) + '   ROTATION ' + (rd.rot === undefined ? '-' : rd.rot) : '(NOTHING YET)'), 8, y0 + 14);
      ctx.fillStyle = '#ffb020'; ctx.fillText('THE TRUTH:       ' + (tr ? (tr.scheme && LIVE_BY_ID[tr.scheme] ? LIVE_BY_ID[tr.scheme].name + (tr.tech === 'press' ? ' PRESS' : tr.tech === 'off' ? ' OFF' : '') + (tr.look ? ' (SHOWED ' + LIVE_SHELLS[tr.look].name + ')' : '') : String(tr.defense)) + '   RUSH ' + tr.rush + '   MAN ' + tr.man + '   ZONE ' + tr.zone : '(NOTHING YET)'), 8, y0 + 32);
    }
  }

  /* ---------- v1.72 (#385, owner: "yes"): THE LAB RUNS ON THE PACK. SETTINGS > GAME > PLAYS RUN ON = PACK: each snap in PLAYS (offense) is played by the game's
     play pack (pack\engine.js, loaded once), with the setup the game sends (penew's shape: a phone play, a phone defense, the level, NEW's POCKET), stepped with
     play.step as the game steps it (so THROW_AT gets PULL help, slots map the same way). The lab's cameras, marks, play note and tools draw the pack's state.
     SAVE PLAY (M / L3) writes the pack's own film (PPNEW.replay and tools\pack\film_look.js read it). ---------- */
  function packHostOn() { return settings.host === 'PACK' && lab.mode === 'practice' && settings.youPlay !== 'DEFENSE'; }
  function packLoad() {
    if (window.PPNEW || lab.packLoading) return; lab.packLoading = true;
    const sc = document.createElement('script'); sc.src = 'pack/engine.js?' + Date.now();
    sc.onload = function () { lab.packLoading = false; filmToast(window.PPNEW ? 'PLAY PACK ' + PPNEW.pack + ' LOADED (ENGINE v' + PPNEW.version + ')' : 'PLAY PACK DID NOT LOAD'); };
    sc.onerror = function () { lab.packLoading = false; filmToast('NO PLAY PACK AT pack\\engine.js'); };
    document.head.appendChild(sc);
  }
  function packSetup() {
    const L = PPNEW.list(), rg = mulberry32((seed * 31 + lab.playNo * 7919 + 17) >>> 0);
    const q = settings.packPlay && settings.packPlay !== 'RANDOM' ? L.plays.find(function (x) { return x.name === settings.packPlay; }) : L.plays[Math.floor(rg() * L.plays.length)];
    const dId = settings.packDef && settings.packDef !== 'RANDOM' && L.defs.indexOf(settings.packDef) >= 0 ? settings.packDef : L.defs[Math.floor(rg() * L.defs.length)];
    const h = settings.hash === 'LEFT' ? -1 : settings.hash === 'RIGHT' ? 1 : settings.hash === 'RANDOM' ? [-1, 0, 1][Math.floor(rg() * 3)] : 0;
    return { v: 1, type: q.run ? 'run' : 'pass', teams: { me: { name: 'LAB', off: 5, def: 5 }, them: { name: 'CPU', off: 5, def: 5 } }, call: { name: q.name, run: q.run || null, flip: false, spots: { recs: [] } },
      def: { id: dId, slant: 0 }, spot: { los: 35, down: 1, togo: 10, fd: 45, pat: false, hash: h }, moment: { level: settings.diff || 5, seed: (seed + lab.playNo) >>> 0, pocket: settings.packPocket || 'NORMAL' } };
  }
  function packHost(pl) {      /* the lab's sim interface over a pack play: step goes through play.step (the game's path) */
    let ev = [];
    return { pack: pl, state: pl.state, info: pl.sim.info, setup: function () {}, step: function (dt, a) { const e = pl.step(dt, a); if (e && e.length) ev = ev.concat(e); },
      drainEvents: function () { const e = ev; ev = []; return e; }, result: function () { return pl.sim.result(); }, film: function () { return JSON.parse(pl.film()); } };
  }
  function packPlay() {
    if (!window.PPNEW) { packLoad(); filmToast('LOADING THE PLAY PACK: THIS SNAP RUNS IN THE LAB'); return false; }
    let pl = null; try { pl = PPNEW.play(packSetup()); } catch (e) { filmToast('PACK ERROR: ' + e.message); return false; }
    if (!pl || !pl.supported) { filmToast('THE PACK CAN\'T PLAY THIS: ' + ((pl && pl.reason) || '?')); return false; }
    lab.sim = packHost(pl); lab.fdX = 10 + 45; lab.packNote = pl.setup.call.name + ' vs ' + pl.setup.def.id; lab.packN = (lab.packN || 0) + 1; window.__labPack = { n: lab.packN, note: lab.packNote, pack: PPNEW.pack, phase: function () { return lab.sim && lab.sim.pack ? lab.sim.state.phase : null; }, result: function () { return lab.sim && lab.sim.pack ? lab.sim.pack.result() : null; } };      /* for the page checks */
    return true;
  }
  function newPlay() {
    if (lab.mode === 'game' && lab.game) { lab.sim = lab.game.newSim(); lab.fdX = lab.game.state.phase === 'two' || lab.game.state.phase === 'xp' ? null : 10 + lab.game.state.fd; }   /* v0.8: the game builds the play at the right yard line, with its own seed */
    else if (defMode()) { defPlay(); return; }
    else if (packHostOn() && packPlay()) { /* v1.72 (#385): the snap runs in the game's play pack */ }
    else {
      lab.sim = createSim({ teams: teams, rng: mulberry32(seed + lab.playNo), config: syncRealism() });
      const d0 = drawnId(), rid0 = runPlayOf(d0); lab.sim.setup(rid0 ? Object.assign({ concept: 'SMASH', run: true, runPlay: rid0, defense: DEFENSE_NAMES[lab.di], diffK: settings.diff - 5 }, labHash(true)) : Object.assign({ concept: d0, defense: DEFENSE_NAMES[lab.di], live: liveNow() }, labMotion(), labHash())); lab.fdX = null;
    }
    lab.pending = []; lab.acc = 0; lab.lastThrow = null; lab.stage = 'play'; input.resetSchemes();
    const I = lab.sim.info; lab.world = { los: lab.sim.state.los, qb: I.qb, lead: I.lead, clamp: I.clamp, ring: I.ring, flight: I.flight };  /* read-only view of the play for the input schemes */
    camNow().snapTo(lab.sim.state);
  }
  /* ---------- v1.03 PLAY DEFENSE (SETTINGS > YOU PLAY = DEFENSE, in PLAYS with SIM). The AI offense (the brain: its own play call, the QB's type and personality,
     the run reads) plays against the defense you call; you are one defender (state.ctl in the sim). Before the snap: Q / E (pad X / Y) change your man,
     UP / DOWN the call, SPACE (pad A) snaps. After it: the arrows or the left stick move him, SPACE (pad A) jumps to the defender nearest the ball. ---------- */
  const DEF_RUN_P = 0.42, DEF_SPOT_V = 4;      /* v1.05: DEF_SPOT_V = yd/s your man walks before the snap */      /* v1.03: the AI offense's run share in PLAY DEFENSE (NFL about 42%) */
  function defMode() { return settings.youPlay === 'DEFENSE' && lab.mode === 'practice' && settings.realism === 'SIM'; }
  function defBuild() {      /* the brain's call, against the defense you called */
    const id = lab.dCall, rid = id && runPlayOf(id) ? runPlayOf(id) : (id && RUNPLAYS_ALL[id] ? id : null);
    {      /* v1.05: the picture of your call and your man's job come from a copy of the play, set up as a pass and snapped one step (nobody plays it): the jobs after the snap's rotation, not the disguise, and on a run the pass jobs (a run sets none), so before the snap you can't tell run from pass */
      const sh = createSim({ teams: teams, rng: mulberry32(seed + lab.playNo), config: syncRealism() }); sh.setup({ concept: rid ? 'SMASH' : (id && id !== 'RANDOM' ? id : randomPlayId(seed, lab.playNo, false)), defense: DEFENSE_NAMES[lab.di], live: liveNow() });
      sh.step(CFG.DT, [{ t: 'SNAP' }]); sh.step(CFG.DT, []); lab.dShadow = sh.state;
    }
    lab.sim = createSim({ teams: teams, rng: mulberry32(seed + lab.playNo), config: syncRealism() });
    lab.sim.setup(rid ? Object.assign({ concept: 'SMASH', run: true, runPlay: rid, defense: DEFENSE_NAMES[lab.di], live: liveNow(), diffK: settings.diff - 5 }, labHash(true)) : Object.assign({ concept: id && id !== 'RANDOM' ? id : randomPlayId(seed, lab.playNo, false), defense: DEFENSE_NAMES[lab.di], live: liveNow() }, lab.dSpy ? { spy: 'ALWAYS' } : {}));      /* v1.04: P (pad B) = a QB spy */
    return lab.sim;
  }
  function defPlay() {
    if (!lab.dCamSet) { lab.dCamSet = true; if (settings.camView === 'side') settings.camView = 'behind'; }      /* v1.05: PLAY DEFENSE starts behind the defense (V still cycles) */
    const stub = { state: { phase: 'presnap', down: 1, clock: 600, qLen: 900, score: [0, 0], los: 35, fd: 45 }, act: function (a) { if (a.t === 'CALL') lab.dCall = a.play; }, fgDist: function () { return 30; } };
    const rg = mulberry32((seed * 977 + lab.playNo * 131 + 7) >>> 0), runIds = RUN_IDS.concat(RUN_IDS_SIM).filter(function (id) { return !(RUNPLAYS_ALL[id] && RUNPLAYS_ALL[id].qb); });      /* v1.04: not the QB runs yet (still being worked on) */
    if (rg() < DEF_RUN_P) {      /* a run: the brain alone calls runs on about 1 snap in 9, so the lab calls the run share (DEF_RUN_P, about the NFL's) and picks the run; the brain's back runs it */
      lab.dCall = runIds[Math.floor(rg() * runIds.length)]; defBuild();
      lab.dP = createBrainPlayer({ host: { game: stub, sim: function () { return lab.sim; }, rebuild: function () { return lab.sim; } }, skill: 'real', seed: seed + lab.playNo, runPlay: lab.dCall, runHole: true, brake: true });
      const pre0 = lab.dP.buildPre(lab.sim, 'presnap'); lab.dP.type = 'run'; lab.dP.snap = pre0.defenders.map(function (d) { return { x: d.x, y: d.y, k: d.k }; }); lab.dP.brain.offense(pre0); lab.dSnap = [{ t: 'SNAP' }];
    } else {
      lab.dCall = null; defBuild();
      lab.dP = createBrainPlayer({ host: { game: stub, sim: function () { return lab.sim; }, rebuild: defBuild }, skill: 'real', seed: seed + lab.playNo, qbStyle: 'TYPE', brake: true, runHole: true });
      const r = lab.dP.presnap(); lab.dSnap = r.did === 'snap' ? r.actions.slice() : [{ t: 'SNAP' }];
    }
    const st = lab.sim.state, ds = st.players.filter(function (p) { return p.side === 'def'; });
    const keep = lab.dPos ? ds.filter(function (p) { return p.pos === lab.dPos.pos; }).sort(function (a, b) { return Math.abs(a.y - lab.dPos.y) - Math.abs(b.y - lab.dPos.y); })[0] : null;      /* the same spot as last play, if the call has one */
    const lbs = ds.filter(function (p) { return p.pos === 'LB'; }).sort(function (a, b) { return Math.abs(a.y - CFG.FIELD_W / 2) - Math.abs(b.y - CFG.FIELD_W / 2); });
    lab.dctl = (keep || lbs[0] || ds[0]).id; lab.dSwitch = 0;
    lab.pending = []; lab.acc = 0; lab.lastThrow = null; lab.stage = 'play'; input.resetSchemes(); lab.fdX = null;
    const I = lab.sim.info; lab.world = { los: st.los, qb: I.qb, lead: I.lead, clamp: I.clamp, ring: I.ring, flight: I.flight };
    camNow().snapTo(st);
  }
  function defPick(d) {      /* before the snap: the next defender left or right */
    const ds = lab.sim.state.players.filter(function (p) { return p.side === 'def'; }).sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    const i = ds.findIndex(function (p) { return p.id === lab.dctl; }), n = ds[(i + d + ds.length) % ds.length]; lab.dctl = n.id; lab.dPos = { pos: n.pos, y: n.y };
  }
  function defName(id) { const p = lab.sim.state.players.find(function (q) { return q.id === id; }); if (!p) return '?'; const ds = lab.sim.state.players.filter(function (q) { return q.side === 'def' && q.pos === p.pos; }).sort(function (a, b) { return a.y - b.y; }); return p.pos + (ds.length > 1 ? ds.indexOf(p) + 1 : ''); }
  function defJob(st, id) {      /* v1.05: your man's job, in words, and what to draw for it; before the snap on a run, from the pass copy (lab.dShadow) */
    const sh = st.phase === 'pre' && lab.dShadow ? lab.dShadow : st, d = sh.players.find(function (q) { return q.id === id; }); if (!d) return { text: '' };
    const c = d.cov, MID2 = CFG.FIELD_W / 2;
    if (d.spy || st.spy === id) return { text: 'QB SPY', kind: 'qb' };
    if (d.mode === 'rush' || d.mode === 'qbchase') return { text: d.blitz ? 'BLITZ THE QB' : 'RUSH THE QB', kind: 'qb' };
    if (d.mode === 'pursue' || d.mode === 'ball') return { text: d.mode === 'ball' ? 'GO FOR THE BALL' : 'GET TO THE BALL', kind: null };
    if (c && c.type === 'man') { const rid = sh.targets && sh.targets[c.r]; return { text: 'MAN ON ' + (rid ? whyName(sh, rid) : 'HIS MAN'), kind: 'man', rid: rid }; }
    if (c && c.type === 'zone') {
      let nm = d.pmRole && WHY_ROLE[d.pmRole] ? (c.deep ? 'DEEP ' : '') + WHY_ROLE[d.pmRole] : null;
      if (!nm) nm = c.deep ? (c.hw >= 14 ? (Math.abs(c.zy - MID2) < 4 ? 'DEEP MIDDLE' : 'DEEP HALF') : c.hw >= 8 ? 'DEEP THIRD' : 'DEEP QUARTER') : (Math.abs(c.zy - MID2) > 12 ? 'FLAT' : Math.abs(c.zy - MID2) > 6 ? 'CURL' : 'HOOK');
      return { text: nm.replace('DEEP DEEP', 'DEEP') + ' ZONE', kind: 'zone', c: c };
    }
    return { text: st.run && st.phase !== 'pre' ? 'PLAY THE RUN' : '', kind: null };
  }
  function drawDefYou(cam, st, noPanel) {      /* your man: a yellow ring, YOU and his spot (LB2), his job drawn in yellow; before the snap the whole call is drawn */
    const id = st.phase === 'pre' ? lab.dctl : (st.ctl || lab.dctl), p = st.players.find(function (q) { return q.id === id; }); if (!p) return;
    if (st.phase === 'pre') drawWhy(ctx, cam, lab.dShadow || st, true);      /* v1.05: the call on the field */
    const jb = defJob(st, id), Y = '#ffd400', seg = function (a, b, w, dash) { const u = cam.project(a.x, a.y, 0.1), v = cam.project(b.x, b.y, 0.1); if (u.hide || v.hide) return; ctx.save(); ctx.strokeStyle = Y; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(u.x, u.y); ctx.lineTo(v.x, v.y); ctx.stroke(); ctx.restore(); };
    const qb = st.players.find(function (q) { return q.side === 'off' && q.pos === 'QB'; });
    if (jb.kind === 'zone') { const c = jb.c, zx = st.los + c.depth, ce = cam.project(zx, c.zy, 0), ex = cam.project(zx, c.zy + c.hw, 0), ey = cam.project(zx + (c.deep ? 4 : 2.5), c.zy, 0);
      if (!ce.hide) { ctx.save(); ctx.strokeStyle = Y; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(ce.x, ce.y, Math.max(6, Math.hypot(ex.x - ce.x, ex.y - ce.y)), Math.max(4, Math.hypot(ey.x - ce.x, ey.y - ce.y)), Math.atan2(ex.y - ce.y, ex.x - ce.x), 0, 7); ctx.stroke(); ctx.restore(); }
      seg(p, { x: zx, y: c.zy }, 2.5, [6, 4]); }
    else if (jb.kind === 'man') { const r = st.players.find(function (q) { return q.id === jb.rid; }); if (r) seg(p, r, 3, [6, 4]); }
    else if (jb.kind === 'qb' && qb) seg(p, qb, 2.5, [6, 4]);
    const c = cam.project(p.x, p.y, 0), e = cam.project(p.x + 1, p.y, 0), r = Math.max(8, Math.hypot(e.x - c.x, e.y - c.y) * 0.9);
    ctx.save(); ctx.strokeStyle = Y; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 0.55, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (noPanel) return;      /* v1.14: the phone page puts it in its top strip */
    /* v1.07: the panel, bottom left, off the play: the call and your man's job */
    const lv = (lab.dShadow && lab.dShadow.live) || st.live, sc = lv && lv.scheme, callNm = sc && LIVE_BY_ID[sc] ? LIVE_BY_ID[sc].name : (DEFENSE_NAMES[lab.di] || '?');
    const rows = [['YOUR CALL', callNm + (isFull() && !lab.liveSel ? ' (RANDOM)' : '') + (lab.dSpy ? ' + SPY' : '')], ['YOU', defName(id)], ['YOUR JOB', jb.text || '-']];
    const py0 = H - (settings.debug ? 64 : 4) - 12 - rows.length * 20; ctx.save(); ctx.font = 'bold 14px monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    let pw = 0; rows.forEach(function (r) { pw = Math.max(pw, ctx.measureText(r[0] + '  ' + r[1]).width); });
    ctx.fillStyle = 'rgba(0,0,0,.72)'; ctx.fillRect(8, py0 - 6, pw + 24, rows.length * 20 + 8);
    rows.forEach(function (r, i) { const y = py0 + 6 + i * 20; ctx.fillStyle = '#9fb0d0'; ctx.fillText(r[0], 18, y); ctx.fillStyle = Y; ctx.fillText(r[1], 18 + ctx.measureText(r[0] + '  ').width, y); });
    ctx.restore();
  }
  /* v0.9: the RUN call. The pass play that was set up is thrown away (it was never snapped) and the same play is rebuilt as a handoff to the RB, then snapped. */
  function startRun() {
    if (lab.stage !== 'play' || lab.sim.state.phase !== 'pre') return;
    if (lab.mode === 'game' && lab.game) lab.sim = lab.game.newSim(undefined, lab.lastRun);
    else { lab.sim = createSim({ teams: teams, rng: mulberry32(seed + lab.playNo), config: syncRealism() }); lab.sim.setup(Object.assign({ concept: 'SMASH', defense: DEFENSE_NAMES[lab.di], run: true, runPlay: lab.lastRun, diffK: settings.diff - 5 }, labHash(true))); }
    lab.pending = [{ t: 'SNAP' }]; lab.acc = 0; lab.lastThrow = null; input.resetSchemes();
    const I = lab.sim.info; lab.world = { los: lab.sim.state.los, qb: I.qb, lead: I.lead, clamp: I.clamp, ring: I.ring, flight: I.flight };
    camNow().snapTo(lab.sim.state);
  }
  newPlay(); lab.stage = 'start';

  const ROWS = [
    { k: 'startIn', pg: 'GAME', s: 'START IN', label: 'START IN (PLAYS = training room: one play again and again; GAME = full game)', vals: ['PLAYS', 'GAME'] },
    { k: 'phoneTest', pg: 'CAMERA', s: 'PHONE TEST', label: 'PHONE TEST (draw the play in a phone-size box at its real size: 844 x 390 or 667 x 375; the real field and players; SIDE or BEHIND)', vals: ['OFF', '844x390', '667x375'] },
    { k: 'youPlay', pg: 'GAME', s: 'YOU PLAY', label: 'YOU PLAY (OFFENSE = you are the QB; DEFENSE = in PLAYS with SIM: you call the defense and play one defender, the AI offense calls and runs the play)', vals: ['OFFENSE', 'DEFENSE'] },
    { k: 'host', pg: 'GAME', s: 'PLAYS RUN ON', label: 'PLAYS RUN ON (LAB = the lab\'s own sim and plays; PACK = the game\'s play pack, pack\\engine.js: the phone\'s plays and defenses, played and controlled exactly as NEW plays them; PLAYS only, offense; from the next snap)', vals: ['LAB', 'PACK'] },
    { k: 'packPlay', pg: 'GAME', s: 'PACK PLAY', label: 'PACK PLAY (with PLAYS RUN ON = PACK: the phone play to run; RANDOM = a new one each snap)', vals: ['RANDOM'].concat(PHONE_PLAYS.map(function (q) { return q.name; })) },
    { k: 'packDef', pg: 'GAME', s: 'PACK DEFENSE', label: 'PACK DEFENSE (with PLAYS RUN ON = PACK: the defense the pack plays; RANDOM = a new one each snap)', vals: ['RANDOM'].concat(Object.keys(LIVE_BY_ID)) },
    { k: 'packPocket', pg: 'GAME', s: 'PACK POCKET', label: 'PACK POCKET (with PLAYS RUN ON = PACK: NEW\'s POCKET setting; NORMAL = by level)', vals: ['NORMAL', 'EASY', 'NFL'] },
    { k: 'realism', pg: 'GAME', s: 'REALISM', label: 'REALISM (SIM = real speeds and sizes, ARCADE = the old numbers; from the next snap)', vals: REALISM },
    { k: 'speed', pg: 'GAME', s: 'GAME SPEED', label: 'GAME SPEED', vals: [1, 0.8, 0.6, 0.5, 0.25] },
    { k: 'touch', pg: 'CONTROLS', s: 'TOUCH', label: 'TOUCH (phone-style controls with a finger, or the mouse on a PC: tap a tag to throw, hold for a lob, drag on the left to move, tap the right to juke; SNAP and PLAY buttons)', vals: ['OFF', 'ON'] },
    { k: 'scheme', pg: 'CONTROLS', s: 'THROW SCHEME', label: 'THROW SCHEME (1 2 3; LB too)', vals: [1, 2, 3] },
    { k: 'qLen', pg: 'GAME', s: 'QUARTER LENGTH', label: 'QUARTER LENGTH (s, next game)', vals: [60, 90, 150] },
    { k: 'diff', pg: 'GAME', s: 'DIFFICULTY', label: 'DIFFICULTY 1-10 (next game)', vals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    { k: 'hash', pg: 'GAME', s: 'HASH', label: 'HASH (SIM, v1.44): where the ball is spotted across the field in the Training Room: LEFT or RIGHT hash (3 yd off the middle, the NFL hashes), MIDDLE, or RANDOM. In games the ball starts where the last play ended (held to the hashes); new drives start in the middle', vals: ['MIDDLE', 'LEFT', 'RIGHT', 'RANDOM'] },
    { k: 'motion', pg: 'GAME', s: 'MOTION', label: 'MOTION (SIM, v1.35): the slot receiver (WR3) goes in motion before the snap on pass plays. ACROSS = to the other side, set; SHORT = a few yards in, set; JET = across at full speed, snapped as he passes the QB (he runs to the flat); ORBIT = a loop behind the QB, snapped as he heads back out (a swing to the flat); STACK = in behind the next receiver out (nobody can jam him); MIX = about half the plays, a mix; AUTO = games only: picked by the call (orbit or jet on short passes, stack on middle ones, now and then on deep ones). Man defenses sometimes BUMP (switch instead of running across): then the tell says ZONE even though it is man. Watch who goes with him: a defender running across with him = MAN; the defense sliding over = ZONE. Drills: now; games: next game', vals: ['OFF', 'ACROSS', 'SHORT', 'JET', 'ORBIT', 'STACK', 'MIX', 'AUTO'] },
    { k: 'cpuDefStyle', pg: 'GAME', s: 'CPU DEFENSE STYLE', label: 'CPU DEFENSE STYLE (SIM, v1.31; next game): how the CPU coordinator leans. BALANCED = whatever gives up least; AGGRESSIVE = more press and blitz; SOFT = more off coverage and two deep. Whatever the style, he mixes it up and moves off a call he has been leaning on', vals: ['BALANCED', 'AGGRESSIVE', 'SOFT'] },
    { k: 'callDefense', pg: 'GAME', s: 'CALL YOUR DEFENSE', label: 'CALL YOUR DEFENSE (next game)', vals: [true, false] },
    { k: 'liveDefense', pg: 'GAME', s: 'LIVE DEFENSE', label: 'LIVE DEFENSE (BASIC / FULL 14 / ADVANCED 41, next game)', vals: ['BASIC', 'FULL', 'ADVANCED'] },
    { k: 'runsInRandom', pg: 'GAME', s: 'RUNS IN RANDOM', label: 'RUN PLAYS IN RANDOM (next game)', vals: [false, true] },
    { k: 'leagueShift', pg: 'GAME', s: 'LEAGUE SHIFT', label: 'LEAGUE SHIFT (next game, a file)', vals: [true, false] },
    { k: 'passStyle', pg: 'CONTROLS', s: 'PASS STYLE', label: 'PASS STYLE with TOUCH (TAGS = tap a receiver\'s tag, hold for a lob; PULL = press the QB and pull back away from where the ball should go; BUTTONS = a controller diamond: X Y B A and RB, tap = bullet, hold = lob)', vals: PASS_STYLES },
    { k: 'holdTime', pg: 'CONTROLS', s: 'LOB HOLD TIME', label: 'LOB HOLD TIME (s)', vals: [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6] },
    { k: 'deadzone', pg: 'CONTROLS', s: 'STICK DEAD ZONE', label: 'STICK DEAD ZONE', vals: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5] },
    { k: 'aimSens', pg: 'CONTROLS', s: 'AIM SENSITIVITY', label: 'AIM SENSITIVITY (x, scheme 2)', vals: [0.5, 0.75, 1, 1.25, 1.5, 2, 3] },
    { k: 'stickCurve', pg: 'CONTROLS', s: 'STICK CURVE', label: 'STICK CURVE', vals: ['squared', 'linear'] },
    { k: 'aimAssist', pg: 'CONTROLS', s: 'AIM ASSIST', label: 'AIM ASSIST (yd, scheme 2)', vals: [0, 0.5, 1, 1.5, 2, 2.5, 3] },
    { k: 'hybridMax', pg: 'CONTROLS', s: 'HYBRID MAX LEAD', label: 'HYBRID MAX LEAD (yd, scheme 3: how far LT + stick moves the throw)', vals: [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8] },
    { k: 'camView', pg: 'CAMERA', s: 'VIEW', label: 'VIEW (RB or V key)', vals: VIEWS },
    { k: 'isoCorner', pg: 'CAMERA', s: 'ISO CORNER', label: 'ISO CORNER (Z key flips)', vals: ['left', 'right'] },
    { k: 'isoAngle', pg: 'CAMERA', s: 'ISO ANGLE', label: 'ISO ANGLE (deg down, 25-45)', vals: [25, 28, 30, 32, 35, 38, 40, 45] },
    { k: 'isoZoom', pg: 'CAMERA', s: 'ISO ZOOM', label: 'ISO ZOOM (x, 1 = LOS + 25 yd)', vals: [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] },
    { k: 'isoAim', pg: 'CAMERA', s: 'ISO / FREE AIM', label: 'ISO / FREE AIM (SCREEN or FIELD)', vals: ['SCREEN', 'FIELD'] },
    { k: 'freeFov', pg: 'CAMERA', s: 'FREE FIELD OF VIEW', label: 'FREE FIELD OF VIEW (deg across)', vals: [40, 50, 60, 70, 80, 90] },
    { k: 'camDist', pg: 'CAMERA', s: 'BEHIND: DISTANCE', label: 'CAMERA DISTANCE (yd, behind view)', vals: [8, 10, 12, 14, 16, 18, 20, 25] },
    { k: 'camHeight', pg: 'CAMERA', s: 'BEHIND: HEIGHT', label: 'CAMERA HEIGHT (yd, behind view)', vals: [6, 8, 10, 12, 14, 16, 20] },
    { k: 'camZoom', pg: 'CAMERA', s: 'BEHIND: ZOOM', label: 'CAMERA ZOOM (x, behind view)', vals: [0.7, 0.85, 1, 1.15, 1.3, 1.5] },
    { k: 'aimStick', pg: 'CONTROLS', s: 'AIM / RUN STICK', label: 'AIM / RUN STICK (schemes 2 3, runs)', vals: ['left', 'right'] },
    { k: 'qbEyes', pg: 'DISPLAY', s: 'QB EYES CONE', label: 'QB EYES (a faint cone on the grass toward the receiver the QB is staring at or pumping to)', vals: [true, false] },
    { k: 'holdPower', pg: 'CONTROLS', s: 'HOLD TO POWER', label: 'HOLD TO POWER (hold the receiver button longer = a harder, longer throw)', vals: [true, false] },
    { k: 'lobBy', pg: 'CONTROLS', s: 'LOB BY', label: 'LOB BY (scheme 1): RT = hold RT for a lob; HOLD = hold the button for a lob', vals: ['RT', 'HOLD'] },
    { k: 'snapZoom', pg: 'CAMERA', s: 'SNAP ZOOM', label: 'SNAP ZOOM (closer before the snap, zooms out at the snap; 1 = off)', vals: [1.25, 1.4, 1.6, 1.1, 1] },
    { k: 'routes', pg: 'DISPLAY', s: 'SHOW ROUTES', label: 'SHOW ROUTES', vals: [true, false] },
    { k: 'debug', pg: 'DISPLAY', s: 'DEBUG STRIP', label: 'SHOW DEBUG STRIP', vals: [true, false] },
    { k: 'lockSnap', pg: 'GAME', s: 'REPEAT SNAP', label: 'REPEAT SNAP (training room: ON = the same play, the same defense and the same snap again and again, for drills and A/B checks)', vals: ['OFF', 'ON'] },
  ].concat(RULE_SET.map(function (r) { return { k: r.k, pg: 'RULES', s: r.s, label: 'RULE: ' + r.s + ' (NEW = now, OLD = the phone\'s version; SIM only, from the next snap)', vals: ['NEW', 'OLD'] }; })).concat([
    { k: '_film', pg: 'DISPLAY', s: 'FILM FOLDER', label: 'FILM FOLDER: where SAVE PLAY (L3 / M) writes. Press ENTER on the keyboard (or click it) and pick D:\\PigskinPC\\film. A browser opens a folder picker only for a key or a click, not a pad button.', action: 'film' },
    { k: 'why', pg: 'DISPLAY', s: 'WHY OVERLAY', label: 'WHY OVERLAY (key W): each defender\'s job, who is winning each block, and what just happened (v0.62)', vals: [false, true] },
    { k: 'aiOff', pg: 'AI', s: 'AI OFFENSE', label: 'AI OFFENSE (OFF / WATCH / ASSIST)', vals: PC_AI.MODES },
    { k: 'aiStyle', pg: 'AI', s: 'AI QB STYLE', label: 'AI QB STYLE (SIM): POCKET = gets the ball out fast; SCRAMBLER = waits for a real window, breaks the pocket, throws on the run or takes off; TYPE = plays the QB type he is (v0.70)', vals: ['POCKET', 'SCRAMBLER', 'TYPE'] },
    { k: 'qbType', pg: 'AI', s: 'QB TYPE', label: 'QB TYPE (SIM, v0.70): AUTO = from the QB (his id); POCKET slow 6.4 yd/s, best accuracy, poor on the move; HYBRID 7.0; SCRAMBLER 7.8, good on the move; DUAL 8.4, runs', vals: ['AUTO', 'POCKET', 'HYBRID', 'SCRAMBLER', 'DUAL'] },
    { k: 'aiOffStyle', pg: 'AI', s: 'AI OFFENSE STYLE', label: 'AI OFFENSE STYLE (SIM, v1.29): how often the AI offense runs. BALANCED = about the NFL average (about 4 runs in 10), PASS = a pass-first team (about 3 in 10), AIR = an air-raid team (about 2 in 10); always more on 3rd-and-1 and near the goal line, almost never when behind late', vals: ['BALANCED', 'PASS', 'AIR'] },
    { k: 'aiSkill', pg: 'AI', s: 'AI SKILL', label: 'AI SKILL (the brain\'s preset)', vals: PC_AI.SKILLS },
    { k: 'aiSeed', pg: 'AI', s: 'AI SEED', label: 'AI SEED (the brain\'s own dice)', vals: PC_AI.SEEDS },
    { k: 'aiSpeed', pg: 'AI', s: 'AI SPEED', label: 'AI SPEED (x, only the clock; WATCH)', vals: PC_AI.SPEEDS },
    { k: 'aiBrake', pg: 'AI', s: 'AI RUN BRAKE', label: 'AI RUN BRAKE (steer x 1 on runs; default ON from v0.21)', vals: [false, true] },
    { k: 'aiRunPlay', pg: 'AI', s: 'AI RUN PLAY', label: 'AI RUN PLAY (the run for brains that do not choose; default OUTSIDE from v0.22)', vals: PC_AI.RUNPLAYS },
    { k: 'aiRead', pg: 'AI', s: 'SHOW AI READ', label: 'SHOW THE AI\'S READ OF THE DEFENSE', vals: [false, true] },
    { k: '_remap', pg: 'CONTROLS', s: 'REMAP CONTROLLER', label: 'REMAP CONTROLLER', action: true },
  ]);

  /* ---------- v0.11: the pick screen (teams, kind of game) and the league file ---------- */
  /* Nothing here writes: a loaded league file is parsed, checked and deep-frozen (lgParse); the game only READS teams and the schedule. */
  lab.sets = { file: null };                       /* { name, L, teams } when a league file is loaded */
  lab.pk = { src: 'def', me: 0, opp: 1, kind: 'ex', meHome: true, pair: 0, side: 'h', row: 999, msg: '' };
  function curSet() { return lab.pk.src === 'file' && lab.sets.file ? lab.sets.file : { name: 'DEFAULT TEAMS', L: null, teams: [TEAM_A, TEAM_B] }; }
  function lgPairs(S) { return S.L ? lgNext(S.L).pairs : []; }
  function pickReset() {                           /* after the source changes: first team, second team, a league game when the file has one to play */
    const S = curSet(), pk = lab.pk; pk.me = 0; pk.opp = 1; pk.pair = 0; pk.side = 'h'; pk.meHome = true; pk.kind = S.L && lgPairs(S).length ? 'lg' : 'ex'; pk.row = 999;      /* the cursor starts on START GAME: any button, then ENTER / A again = a game */
  }
  function pickRows() {
    const S = curSet(), pk = lab.pk, r = ['src'];
    if (S.L) r.push('kind');
    if (pk.kind === 'lg' && S.L) r.push('pair', 'side'); else r.push('me', 'opp', 'home');
    if (S.L) r.push('shift');
    r.push('start'); return r;
  }
  function pickSetup() {
    const S = curSet(), pk = lab.pk, on = settings.leagueShift;
    if (S.L) return lgSetup(S.L, pk.kind === 'lg' && lgPairs(S).length ? { kind: 'lg', pair: pk.pair, side: pk.side, shiftOn: on } : { kind: 'ex', me: pk.me, opp: pk.opp, meHome: pk.meHome, shiftOn: on });
    const me = S.teams[pk.me], cpu = S.teams[pk.opp], h = pk.meHome ? pk.me : pk.opp, a = pk.meHome ? pk.opp : pk.me;
    return { me: me, cpu: cpu, meHome: pk.meHome, shift: 0, ctx: { kind: 'ex', lid: null, ssn: null, rs: null, wk: null, rd: null, playoff: false, h: h, a: a, hid: S.teams[h].id, aid: S.teams[a].id, ix: { me: pk.me, cpu: pk.opp } } };
  }
  function loadLeagueText(name, text) {
    try {
      const L = lgParse(text); lab.sets.file = { name: name, L: L, teams: L.teams }; lab.pk.src = 'file'; pickReset(); lab.pk.msg = 'LOADED ' + name;
    } catch (e) { lab.pk.msg = 'CANNOT USE ' + name + ': ' + String(e && e.message || e); }
  }
  let fileEl = null;
  function openFile() {
    try {
      if (!fileEl) { fileEl = document.createElement('input'); fileEl.type = 'file'; fileEl.accept = '.json,application/json'; fileEl.style.display = 'none'; document.body.appendChild(fileEl);
        fileEl.addEventListener('change', function () { const f = fileEl.files && fileEl.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = function () { loadLeagueText(f.name, String(rd.result)); }; rd.onerror = function () { lab.pk.msg = 'COULD NOT READ ' + f.name; }; rd.readAsText(f); fileEl.value = ''; }); }
      fileEl.click();
    } catch (e) { lab.pk.msg = 'FILE DIALOG FAILED'; }
  }
  lab.loadLeagueText = loadLeagueText; lab.pickSetup = pickSetup;
  if (typeof PC_EMBED !== 'undefined' && PC_EMBED.length) loadLeagueText(PC_EMBED[0].name + ' (BUILT IN)', PC_EMBED[0].text);
  if (q.get('teams') === 'default') { lab.pk.src = 'def'; pickReset(); }      /* ?teams=default = start with the hand-made teams (the old browser tests use it) */
  function pickStep(k, d) {
    const S = curSet(), pk = lab.pk, n = S.teams.length;
    if (k === 'src') { if (lab.sets.file) { pk.src = pk.src === 'file' ? 'def' : 'file'; pickReset(); } else openFile(); }
    else if (k === 'kind') { if (lgPairs(S).length) pk.kind = pk.kind === 'lg' ? 'ex' : 'lg'; else pk.msg = 'NO LEAGUE GAME LEFT IN THIS FILE'; }
    else if (k === 'me') { pk.me = (pk.me + d + n) % n; if (pk.me === pk.opp) pk.me = (pk.me + d + n) % n; }
    else if (k === 'opp') { pk.opp = (pk.opp + d + n) % n; if (pk.opp === pk.me) pk.opp = (pk.opp + d + n) % n; }
    else if (k === 'home') pk.meHome = !pk.meHome;
    else if (k === 'pair') { const m = lgPairs(S).length; pk.pair = (pk.pair + d + m) % m; }
    else if (k === 'side') pk.side = pk.side === 'h' ? 'a' : 'h';
    else if (k === 'shift') { settings.leagueShift = !settings.leagueShift; saveSettings(); }
  }
  function pickUi(u) {
    const pk = lab.pk, rows = pickRows();
    if (pk.row >= rows.length) pk.row = rows.length - 1;
    if (u.t === 'LOADFILE') openFile();
    else if (u.t === 'DEFTEAMS') { pk.src = 'def'; pickReset(); pk.msg = ''; }
    else if (u.t === 'PBACK') { lab.stage = 'start'; }
    else if (u.t === 'NAV') {
      pk.msg = '';
      if (u.dy) pk.row = (pk.row + u.dy + rows.length) % rows.length;
      const k = rows[pk.row];
      if (u.dx) { if (k !== 'start') pickStep(k, u.dx); }
      else if (u.ok) { if (k === 'start') newGame(); else pickStep(k, 1); }
    }
  }
  lab.pickUi = pickUi;
  function pickRowText(k) {
    const S = curSet(), pk = lab.pk, T = S.teams;
    if (k === 'src') return ['SOURCE', S.L ? 'FILE  ' + S.name : 'DEFAULT TEAMS (HAND-MADE)' + (lab.sets.file ? '' : '   (ENTER = LOAD A FILE)')];
    if (k === 'kind') return ['GAME', pk.kind === 'lg' ? 'LEAGUE GAME' : 'EXHIBITION'];
    if (k === 'me') return ['MY TEAM', T[pk.me].nm];
    if (k === 'opp') return ['OPPONENT', T[pk.opp].nm];
    if (k === 'home') return ['I AM', pk.meHome ? 'HOME' : 'AWAY'];
    if (k === 'pair') { const P = lgPairs(S), pr = P[pk.pair]; return ['GAME', (pk.pair + 1) + '/' + P.length + '  ' + T[pr[0]].nm + ' (H) v ' + T[pr[1]].nm + ' (A)']; }
    if (k === 'side') { const pr = lgPairs(S)[pk.pair]; return ['I PLAY', pk.side === 'h' ? 'HOME: ' + T[pr[0]].nm : 'AWAY: ' + T[pr[1]].nm]; }
    if (k === 'shift') return ['LEAGUE SHIFT', settings.leagueShift ? 'ON' : 'OFF'];
    return ['', 'START GAME'];
  }
  function drawPick() {
    const S = curSet(), pk = lab.pk, T = S.teams, rows = pickRows(); if (pk.row >= rows.length) pk.row = rows.length - 1;
    ctx.fillStyle = 'rgba(5,7,13,.97)'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 24px monospace'; ctx.fillText('PICK YOUR GAME', 30, 28);
    ctx.fillStyle = '#9ad0ee'; ctx.font = '13px monospace';
    ctx.fillText(S.L ? 'FILE ' + S.name + '    LEAGUE ' + S.L.id + '    ' + lgStateText(S.L) : 'DEFAULT TEAMS (HAND-MADE): 2 TEAMS, NO LEAGUE FILE', 30, 56);
    const su = (function () { try { return pickSetup(); } catch (e) { return null; } })();
    /* the teams */
    ctx.fillStyle = '#a9b9e6'; ctx.font = '11px monospace'; ctx.fillText('TEAM', 52, 84); ctx.textAlign = 'right'; ctx.fillText('OFF', 360, 84); ctx.fillText('DEF', 410, 84); ctx.textAlign = 'left';
    T.forEach(function (t, i) {
      const y = 106 + i * 28, st = strength(t), isMe = su && su.ctx.ix.me === i, isOp = su && su.ctx.ix.cpu === i;
      ctx.fillStyle = t.lk.c; ctx.fillRect(30, y - 8, 14, 16); ctx.fillStyle = t.lk.d; ctx.fillRect(44, y - 8, 5, 16);
      ctx.fillStyle = isMe ? '#4ee08a' : isOp ? '#ff9a5a' : '#eef2ff'; ctx.font = (isMe || isOp ? 'bold ' : '') + '14px monospace'; ctx.textAlign = 'left'; ctx.fillText(t.nm, 58, y);
      ctx.textAlign = 'right'; ctx.fillText(st.off.toFixed(2), 360, y); ctx.fillText(st.def.toFixed(2), 410, y);
      ctx.textAlign = 'left'; ctx.font = '11px monospace'; ctx.fillText(isMe ? 'YOU' : isOp ? 'CPU' : '', 424, y);
    });
    ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; ctx.fillText('OFF / DEF: THE GAME\'S OWN FORMULA ON THE STARTERS (OL AND DEFENSE AS UNITS)', 30, 106 + T.length * 28 + 6);
    ctx.fillText('THE EDGE RATING (ed) IS NOT USED IN PC GAMES', 30, 106 + T.length * 28 + 22);
    /* the rows */
    const x0 = 480, w = 450;
    rows.forEach(function (k, i) {
      const y = 84 + i * 46, tx = pickRowText(k), cur = i === pk.row;
      ctx.fillStyle = cur ? '#26386f' : '#1b2a55'; ctx.fillRect(x0, y, w, 38); ctx.strokeStyle = cur ? '#ffd400' : '#4a5578'; ctx.lineWidth = cur ? 2 : 1; ctx.strokeRect(x0 + .5, y + .5, w, 38);
      ctx.textAlign = 'left'; ctx.fillStyle = '#a9b9e6'; ctx.font = '11px monospace'; ctx.fillText(tx[0], x0 + 10, y + 19);
      ctx.fillStyle = k === 'start' ? '#4ee08a' : '#eef2ff'; ctx.font = (k === 'start' ? 'bold ' : '') + '13px monospace'; ctx.textAlign = k === 'start' ? 'center' : 'left'; ctx.fillText(tx[1].slice(0, 42), k === 'start' ? x0 + w / 2 : x0 + 110, y + 19);
      lab.hits.push({ x: x0, y: y, w: w, h: 38, fn: function () { pk.row = i; pickUi({ t: 'NAV', dx: 0, dy: 0, ok: true }); } });
    });
    const yb = 84 + rows.length * 46 + 4;
    if (su) {
      const kind = su.ctx.kind === 'lg' ? (su.ctx.playoff ? 'LEAGUE PLAYOFF GAME (NO TIES: SUDDEN DEATH GOES ON)' : 'LEAGUE GAME  SEASON ' + su.ctx.ssn + '  WK ' + su.ctx.wk) : 'EXHIBITION (NEVER A LEAGUE GAME)';
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffd400'; ctx.font = '12px monospace'; ctx.fillText(kind + '   YOU ARE ' + (su.meHome ? 'HOME' : 'AWAY'), x0, yb);
      if (S.L) { ctx.fillStyle = '#9ad0ee'; ctx.fillText('CPU SHIFT ' + (su.shift >= 0 ? '+' : '') + su.shift.toFixed(2) + (settings.leagueShift ? '' : '  (SHIFT OFF)') + '   (TEAM POWER ' + lgPower(S.L, su.ctx.ix.me).toFixed(1) + ' CREDITS OVER THE LEAGUE)', x0, yb + 16); }
    }
    if (pk.msg) { ctx.textAlign = 'left'; ctx.fillStyle = /^LOADED/.test(pk.msg) ? '#4ee08a' : '#ff6b6b'; ctx.font = '12px monospace'; wrap(pk.msg, 30, 106 + T.length * 28 + 44, 100, 15); }
    btn(30, 470, 220, 36, 'LOAD LEAGUE FILE  (L)', openFile); btn(262, 470, 220, 36, 'DEFAULT TEAMS  (D)', function () { pickUi({ t: 'DEFTEAMS' }); });
    btn(494, 470, 200, 36, 'BACK  (BACKSPACE)', function () { lab.stage = 'start'; });
    ctx.textAlign = 'left'; ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; ctx.fillText('UP/DOWN pick a row, LEFT/RIGHT change it, ENTER / A = go.  Pad: X = load file, Y = default teams, B = back.  Esc / START = settings.', 30, 520);
  }
  /* ---------- v0.8: the game flow (the lab only shows what the game module says; the game module owns every rule) ---------- */
  function newGame(sd) {
    const gs = sd !== undefined ? sd : (q.get('seed') !== null && !isNaN(+q.get('seed')) && !lab.usedUrlSeed ? (lab.usedUrlSeed = true, +q.get('seed') | 0) : ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0));
    const su = pickSetup(); uniOff = uniformOf(su.me); uniDef = uniformOf(su.cpu);
    lab.mode = 'game'; lab.gseed = gs; lab.game = createGame({ seed: gs, me: su.me, cpu: su.cpu, meHome: su.meHome, shift: su.shift, ctx: su.ctx, dcStyle: settings.cpuDefStyle, motion: settings.motion, qLen: settings.qLen, diff: settings.diff, dc: !!settings.callDefense && q.get('dc') !== '0', runsInRandom: !!settings.runsInRandom, liveDefense: isFull() ? settings.liveDefense : 'BASIC', forceLive: lab.liveSel || undefined, call: callNow(), toss: q.get('toss') === 'me' || q.get('toss') === 'cpu' ? q.get('toss') : undefined });      /* ?toss=me|cpu forces the coin toss */
    lab.ai = null; lab.aiGame = null; lab.aiCtl = 'ai'; lab.aiPlayed = false; lab.aiT = 0; lab.aiPause = 0; lab.aiNote = null; lab.aiBack = false; lab.aiSeenMode = settings.aiOff;      /* v0.19: one brain per game */
    lab.snapId = -1; lab.queue = []; lab.banner = null; lab.copyMsg = ''; lab.last = null; after();      /* the coin toss message comes first as a banner */
  }
  function enter() {
    const g = lab.game, st = g.state;
    if (st.phase === 'presnap' || st.phase === 'two') { if (lab.snapId !== st.snapId) { lab.snapId = st.snapId; newPlay(); } lab.stage = 'play'; }
    else if (st.phase === 'choice' || st.phase === 'xp') { lab.snapId = st.snapId; newPlay(); lab.stage = 'choice'; }    /* a fresh play behind the box, so the field shows the new spot */
    else if (st.phase === 'dcall') { lab.stage = 'dcall'; dcOpen(); }
    else { lab.stage = st.phase; lab.driveT = 0; lab.copyMsg = ''; lab.padClear = false; lab.padHold = 0; }
  }
  function nextBanner() {
    if (lab.queue.length) { lab.banner = lab.queue.shift(); lab.bannerT = 1.5; lab.stage = 'banner'; } else { lab.banner = null; enter(); }
  }
  function after() { lab.queue = lab.game.takeMsgs(); nextBanner(); }
  function begin() { if (lab.startMode === 'practice') { lab.mode = 'practice'; lab.game = null; uniOff = uniformOf(TEAM_A); uniDef = uniformOf(TEAM_B); newPlay(); lab.stage = 'play'; } else if (q.get('nopick')) newGame(); else { lab.mode = 'game'; lab.game = null; lab.stage = 'pick'; } }      /* ?nopick=1 = the old flow: any button starts a game with the pick as it is (the old browser tests use it) */
  function toStart() { lab.mode = 'game'; lab.game = null; lab.stage = 'start'; lab.startMode = 'game'; newPlay(); lab.stage = 'start'; }
  function copyFallback(txt) { try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta); lab.copyMsg = ok ? 'RESULT COPIED' : 'COPY FAILED - USE DOWNLOAD'; } catch (e) { lab.copyMsg = 'COPY FAILED - USE DOWNLOAD'; } }
  function doCopy() {
    const txt = JSON.stringify(lab.game.result());
    try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(function () { lab.copyMsg = 'RESULT COPIED'; }, function () { copyFallback(txt); }); return; } } catch (e) {}
    copyFallback(txt);
  }
  /* result-<league id>-s<season>-w<week>-<home>-<away>.json ; an exhibition has no week: result-<id or default>-s<season or 0>-wex-<home>-<away>-<game seed>.json */
  function resultName(R) { return 'result-' + (R.lid || 'default') + '-s' + (R.ssn || 0) + '-w' + (R.wk === null ? 'ex' : R.wk) + '-' + R.h + '-' + R.a + (R.wk === null ? '-' + R.gs : '') + '.json'; }
  lab.resultName = resultName;
  function doDownload() {
    try {
      const R = lab.game.result(), name = resultName(R), blob = new Blob([JSON.stringify(R, null, 1)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); lab.copyMsg = 'SAVED ' + name;
    } catch (e) { lab.copyMsg = 'DOWNLOAD FAILED'; }
  }
  lab.newGame = newGame; lab.doCopy = doCopy; lab.enter = enter; lab.after = after; lab.toStart = toStart;
  function startRemap(fromStart, back) {
    if (!input.beginRemap()) return false;
    lab.view = 'remap'; lab.remapStart = !!fromStart; lab.viewBack = back || null; return true;
  }
  /* v0.47: the settings are on pages (LB / RB, keyboard Q / E or PAGE UP / DOWN); UP / DOWN move inside the page */
  const SET_PAGES = ['GAME', 'CONTROLS', 'CAMERA', 'DISPLAY', 'AI', 'RULES'];      /* v0.62: RULES */
  function pageRows(pg) { const o = []; ROWS.forEach(function (r, i) { if (r.pg === pg) o.push(i); }); return o; }
  function curPage() { return (ROWS[lab.row] && ROWS[lab.row].pg) || SET_PAGES[0]; }
  function nav(dx, dy, ok, tab) {
    if (tab) { const pi = (SET_PAGES.indexOf(curPage()) + tab + SET_PAGES.length) % SET_PAGES.length; lab.row = pageRows(SET_PAGES[pi])[0]; return; }
    if (dy) { const pr = pageRows(curPage()), j = pr.indexOf(lab.row); lab.row = pr[(j + dy + pr.length) % pr.length]; }
    if (ROWS[lab.row].action === 'film') { if (dx > 0 || ok) pickFilmFolder(); return; }      /* v0.62.1 */
    if (ROWS[lab.row].action) { if (dx < 0) input.clearMap(); else if (dx > 0 || ok) startRemap(false, null); return; }
    if (dx) { const r = ROWS[lab.row]; let i = r.vals.findIndex(v => v === settings[r.k] || (typeof v === 'number' && typeof settings[r.k] === 'number' && Math.abs(v - settings[r.k]) < 1e-9)); if (i < 0) i = 0; i = (i + dx + r.vals.length) % r.vals.length; settings[r.k] = r.vals[i]; saveSettings(); }
  }

  /* v0.10: the CPU drive screen is a replay of a drive the game already played (game.driveView). SKIP (or any pad button held a moment) jumps to the end of the plays; once they are all up it goes on.
     Watching or skipping changes nothing: the score and the clock were settled when the drive was played. */
  function driveN() { const d = lab.game.state.drive; return d ? d.log.length : 0; }
  function driveK() { return Math.min(driveN(), Math.floor(lab.driveT / PC_GAME.PBP_MS)); }
  function driveSkip() {
    if (lab.stage !== 'drive') return;
    const total = driveN() * PC_GAME.PBP_MS;
    if (lab.driveT < total) lab.driveT = total + PC_GAME.DRIVE_END_MS - 900; else driveGo();
  }
  function driveGo() { lab.game.act({ t: 'CONTINUE' }); after(); }
  function gameUi(u) {
    const g = lab.game, st = g.state, pre = lab.stage === 'play' && lab.sim.state.phase === 'pre';
    if (u.t === 'SCHEME' && pre) { settings.scheme = settings.scheme % 3 + 1; saveSettings(); }
    else if (u.t === 'CONCEPT' && pre) setCall(lab.ci + u.d);
    else if (u.t === 'KICK' && pre && g.lateFG()) { g.act({ t: 'KICK_LATE' }); after(); }
    else if (u.t === 'RESET' && pre) newPlay();
    else if (lab.stage === 'choice' && u.t === 'PICK') { g.act({ t: 'PICK', i: u.i }); if (st.phase !== 'choice' && st.phase !== 'xp') after(); }
    else if (lab.stage === 'drive' && (u.t === 'OK' || u.t === 'PICK')) driveSkip();
    else if (lab.stage === 'half' && u.t === 'OK') { g.act({ t: 'CONTINUE' }); after(); }
    else if (lab.stage === 'final') { if (u.t === 'PICK' && u.i === 0) doCopy(); else if (u.t === 'PICK' && u.i === 1) doDownload(); else if (u.t === 'PICK' && u.i === 2) toStart(); else if (u.t === 'OK') newGame(); }
  }
  /* ---------- v0.62 SAVE PLAY (film) ----------
     Pad L3 (left stick press) or key M saves the last snapped play: its seed, config, teams, setup and every step's actions (sim.film()), the
     result, the lab version and settings, and (key M) a one-line note. tools\realism\film.js replays it exactly. Files go to the folder picked
     once with M (D:\PigskinPC\film; the browser remembers it), else to Downloads. A browser lets a page pick a folder only on a key or a click,
     not a pad press, so the first pick is made with M. */
  const FILM_DB = 'pcLab.film';
  function idb(mode, fn) { return new Promise(function (res, rej) { try { const rq = indexedDB.open(FILM_DB, 1); rq.onupgradeneeded = function () { rq.result.createObjectStore('kv'); }; rq.onerror = function () { rej(rq.error); };
    rq.onsuccess = function () { let tx, st, r; try { tx = rq.result.transaction('kv', mode); st = tx.objectStore('kv'); r = fn(st); } catch (e) { rej(e); return; } tx.oncomplete = function () { res(r && r.result); }; tx.onerror = function () { rej(tx.error); }; }; } catch (e) { rej(e); } }); }
  /* v0.62.1: the folder handle is kept in memory (loaded from the browser's store at start), so a key press can open the picker at once,
     before any wait or the note box; a refusal says why instead of quietly going to Downloads. */
  lab.filmDir = null; lab.filmPerm = 'none';
  idb('readonly', function (st) { return st.get('dir'); }).then(function (h) { if (h) { lab.filmDir = h; if (h.queryPermission) h.queryPermission({ mode: 'readwrite' }).then(function (p) { lab.filmPerm = p; }); } }).catch(function () {});
  function pickFilmFolder() {      /* call straight from a key press or a click */
    if (!window.showDirectoryPicker) { filmToast('THIS BROWSER CAN\'T SAVE TO A FOLDER (USE CHROME OR EDGE): SAVES GO TO DOWNLOADS'); return Promise.resolve(null); }
    let pr;
    try { pr = window.showDirectoryPicker({ id: 'pigskin-film', mode: 'readwrite' }); } catch (e) { filmToast('FOLDER PICK REFUSED: ' + (e.name || '') + ' ' + (e.message || '')); return Promise.resolve(null); }
    return pr.then(function (h) { lab.filmDir = h; lab.filmPerm = 'granted'; idb('readwrite', function (st) { return st.put(h, 'dir'); }).catch(function () {}); filmToast('FILM FOLDER: ' + h.name + '  (L3 / M now save there)'); return h; })
      .catch(function (e) { filmToast(e && e.name === 'AbortError' ? 'NO FOLDER PICKED' : 'FOLDER PICK FAILED: ' + (e && (e.name + ' ' + e.message))); return null; });
  }
  function filmReady(fromKey) {      /* the folder, if it may be written now; from a key press it may ask (the first time, or again after a restart) */
    const h = lab.filmDir;
    if (h && lab.filmPerm === 'granted') return Promise.resolve(h);
    if (h && fromKey && h.requestPermission) { let pr; try { pr = h.requestPermission({ mode: 'readwrite' }); } catch (e) { return Promise.resolve(null); } return pr.then(function (p) { lab.filmPerm = p; return p === 'granted' ? h : null; }).catch(function () { return null; }); }
    if (!h && fromKey) return pickFilmFolder();
    return Promise.resolve(null);
  }
  function filmToast(m) { lab.toast = m; lab.toastT = 4; }
  /* v0.62 WHY strip: the last few things that happened on this play, in words */
  function whyName(st, id) {
    const p = st.players.find(function (q) { return q.id === id; }); if (!p) return id;
    const same = st.players.filter(function (q) { return q.side === p.side && q.pos === p.pos; }), k = same.indexOf(p) + 1;
    return (p.side === 'def' ? 'D-' : '') + p.pos + (same.length > 1 ? k : '');
  }
  function whyText(st, e) {
    const n = function (id) { return whyName(st, id); };
    switch (e.type) {
      case 'SNAP': return 'SNAP: ' + (e.concept || '') + ' vs ' + (e.defense || '') + (e.look ? ' (showed ' + e.look + ')' : '') + (e.rushers ? ', ' + e.rushers + ' rush' : '');
      case 'PRESSURE': return n(e.rusher) + ' is free: pressure';
      case 'THROW': return 'THROW to ' + n(e.target) + (e.kind ? ' (' + e.kind + ')' : '') + (e.qbv !== undefined ? (e.qbv >= 1.5 ? ', on the run' : ', feet set') + (e.press <= 2.5 ? ', under pressure' : '') + (e.room !== null && e.room !== undefined ? ', ' + e.room.toFixed(1) + ' yd of room' : '') : '');
      case 'QB_HIT': return 'QB HIT as he threw: a wobbler';
      case 'BATTED': return n(e.defender) + ' BATS it at the line';
      case 'CATCH': return n(e.receiver) + ' CATCHES it' + (e.air !== undefined ? ' (' + Math.round(e.air) + ' yd in the air)' : '');
      case 'INCOMPLETE': return 'INCOMPLETE' + (e.why ? ': ' + String(e.why).replace(/_/g, ' ').toLowerCase() : '') + (e.by ? ' by ' + n(e.by) : '') + (e.room !== undefined ? ' (' + e.room.toFixed(1) + ' yd of room at the catch)' : '');
      case 'INTERCEPTION': return 'PICKED by ' + n(e.defender || e.by || e.id);
      case 'SACK': return 'SACK' + (e.by ? ' by ' + n(e.by) : '');
      case 'SCRAMBLE': return 'QB leaves the pocket';
      case 'SCRAMBLE_DRILL': return 'scramble drill: receivers break off';
      case 'PLASTER': return 'defense plasters (' + e.n + ' in coverage)';
      case 'MISSED_TACKLE': return n(e.defender) + (e.broken ? ': tackle BROKEN' : ' MISSES the tackle');
      case 'CONTACT': return n(e.defender) + ' wraps ' + n(e.runner) + (e.angle ? ' (' + e.angle + ')' : '');
      case 'COUNTER': return n(e.rusher) + ' counters: ' + (e.move === 'power' ? 'bull rush' : 'speed move');
      case 'FUMBLE_KEPT': return 'FUMBLE: the offense falls on it';
      case 'JUKE': return 'JUKE';
      case 'HANDOFF': return 'handoff';
      case 'FUMBLE': return 'FUMBLE, LOST' + (e.defender ? ' (' + n(e.defender) + ' forced it)' : '');
      case 'WHISTLE': return 'WHISTLE: ' + (e.outcome || '') + (e.yds !== undefined ? ' ' + (Math.round(e.yds * 10) / 10) + ' yd' : '') + (e.who ? ', ' + n(e.who) : '');
      default: return null;
    }
  }
  function whyStrip(st) {
    const L = []; for (let i = lab.events.length - 1; i >= 0 && L.length < 6; i--) { const e = lab.events[i]; if (e.type === 'SNAP' && L.length) { const t = whyText(st, e); if (t) L.push(t); break; } const t = whyText(st, e); if (t) L.push(t); }
    if (!L.length) return; L.reverse();
    ctx.save(); ctx.font = '12px monospace'; ctx.textAlign = 'left';
    const w = Math.max.apply(null, L.map(function (t) { return ctx.measureText(t).width; })) + 18;
    const y0 = H - (settings.debug ? 66 : 8) - (L.length * 16 + 10);      /* bottom left, above the debug strip */
    ctx.fillStyle = 'rgba(8,12,24,.78)'; ctx.fillRect(10, y0, w, L.length * 16 + 10);
    L.forEach(function (t, i) { ctx.fillStyle = /PICKED|SACK|BATS|HIT|MISSES|BROKEN|INCOMPLETE|FUMBLE/.test(t) ? '#ffb4a0' : /CATCHES|free/.test(t) ? '#b8f0c8' : '#dde6ff'; ctx.fillText(t, 18, y0 + 16 + i * 16); });
    ctx.restore();
  }
  async function saveFilm(withNote) {
    const s = lab.sim && lab.sim.state.phase !== 'pre' && lab.sim.film ? lab.sim : lab.filmSim;
    if (!s || !s.film) { filmToast('NO PLAY TO SAVE YET'); return; }
    const dir0 = await filmReady(withNote);      /* v0.62.1: the folder first, straight from the key press */
    let note = ''; if (withNote) { note = window.prompt('SAVE PLAY: a note for this play (optional)', '') || ''; }
    const res = s.result(), d = new Date(), p2 = function (n) { return String(n).padStart(2, '0'); };
    const name = 'film-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + '-' + ((res && res.play && res.play.outcome) || s.state.phase).toLowerCase() + '.json';
    const F = s.pack ? Object.assign(s.film(), { saved: d.toISOString(), note: note, host: 'PACK', result: s.pack.result() }) : { ver: PC_VERSION, saved: d.toISOString(), note: note, mode: lab.mode, realism: settings.realism, playNo: lab.playNo, game: lab.game ? { seed: lab.gseed, playNo: lab.game.state.playNo } : null, settings: settings, film: s.film(), result: res };      /* v1.72: a pack play saves the pack's own film (PPNEW.replay, tools\\pack\\film_look.js) */
    const text = JSON.stringify(F);
    try { const dir = dir0; if (dir) { const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(text); await w.close(); filmToast('SAVED ' + name + '  (' + dir.name + ')'); return; } } catch (e) {}
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); filmToast('SAVED ' + name + ' TO DOWNLOADS' + (!window.showDirectoryPicker ? '  (this browser can\'t save to a folder: use Chrome or Edge)' : lab.filmDir ? '  (folder not allowed yet: press M)' : '  (pick D:\\PigskinPC\\film: SETTINGS > DISPLAY > FILM FOLDER, or press M)')); }
    catch (e) { filmToast('SAVE FAILED: ' + e.message); }
  }
  lab.saveFilm = saveFilm;
  function handleUi(list) {
    const prac = list.some(function (u) { return u.t === 'PRACTICE'; });
    list.forEach(function (u) {
      if (u.t === 'TEST') { if (lab.view === 'test') lab.view = null; else if (!lab.view) lab.view = 'test'; return; }
      if (u.t === 'REMAP_END') { lab.view = lab.viewBack; lab.viewBack = null; if (lab.remapStart) { lab.remapStart = false; begin(); } return; }
      if (lab.view) return;
      if (u.t === 'FILM') { saveFilm(!!u.note); return; }
      if (u.t === 'WHY') { settings.why = !settings.why; saveSettings(); filmToast('WHY OVERLAY ' + (settings.why ? 'ON' : 'OFF')); return; }      /* v0.62 SAVE PLAY: pad L3 / key M */
      if (u.t === 'TAKEOVER') { aiToggle(); return; }
      if (u.t === 'EYES0') { lab.eyes0 = lab.eyes0 === u.target ? null : u.target; return; }
      if (u.t === 'EYESDIR' && lab.sim && lab.sim.state.phase === 'pre') {      /* v0.35: the right stick before the snap points the eyes at a receiver (back toward the QB = straight ahead) */
        const S = lab.sim.state, qb = S.players.find(function (p) { return p.pos === 'QB' && p.side === 'off'; }); let best = null, bc = 0.5;
        if (qb) S.targets.forEach(function (id, i) { const r = S.players.find(function (p) { return p.id === id; }); if (!r) return; const dx = r.x - qb.x, dy = r.y - qb.y, dd = Math.hypot(dx, dy) || 1, c = (dx * u.x + dy * u.y) / dd; if (c > bc) { bc = c; best = i; } });
        lab.eyes0 = best; return;
      }      /* v0.34: LT + a receiver's button before the snap: where the QB's eyes start (the same button again = straight ahead) */
      if (lab.stage === 'start') {
        if (prac) { if (u.t === 'PRACTICE') { lab.startMode = 'practice'; if (input.needsRemap() && !lab.remapAsked) { lab.remapAsked = true; if (startRemap(true)) return; } begin(); } return; }
        if (u.t === 'ANY') {
          lab.startMode = q.get('practice') || (settings.startIn === 'PLAYS' && !q.get('nopick')) ? 'practice' : 'game';      /* ?practice=1 = the old one-play lab (the old browser tests use it); v0.28: START IN = PLAYS (default) goes straight to the training-room plays: no downs, no CPU drives, no defense call */
          if (u.src === 'pad' && input.needsRemap() && !lab.remapAsked) { lab.remapAsked = true; if (startRemap(true)) return; }
          begin();
        }
        return;
      }
      if (u.t === 'SETTINGS') lab.settingsOpen = !lab.settingsOpen;
      else if (u.t === 'NAV' && lab.settingsOpen) nav(u.dx, u.dy, u.ok, u.tab);
      else if (lab.settingsOpen) return;
      else if (lab.stage === 'pick') pickUi(u);
      else if (lab.stage === 'dcall') dcUi(u);
      else if (lab.sheet) sheetUi(u);
      else if (u.t === 'CALLSHEET') openSheet();
      else if (u.t === 'RUN') { if (!defMode()) startRun(); }
      else if (u.t === 'SPY') { if (defMode() && lab.sim.state.phase === 'pre') { lab.dSpy = !lab.dSpy; defPlay(); } }
      else if (u.t === 'DPICK') { if (defMode() && lab.sim.state.phase === 'pre') defPick(u.d); }
      else if (u.t === 'VIEW') {
        if (settings.camView === 'free' && lab.freeDirty) saveFreeCam();
        settings.camView = VIEWS[(VIEWS.indexOf(settings.camView) + 1) % VIEWS.length]; if (settings.camView === 'free') freeCam.load(settings.freeCam); saveSettings(); camNow().snapTo(lab.sim.state);
      }
      else if (u.t === 'CAM') {      /* v0.17: the FREE camera commands (keys H R 7 8 9, double click, R3) */
        if (settings.camView !== 'free') return;
        if (u.c === 'reset') freeCam.reset(); else if (u.c === 'follow') freeCam.toggleFollow(); else if (u.c === 'follow_on') freeCam.follow = 'FOLLOW'; else if (u.c === 'preset') freeCam.preset(u.i, settings.isoCorner);
        freeCam.refresh(); lab.freeDirty = performance.now();
      }
      else if (u.t === 'CORNER') { if (settings.camView === 'iso') { settings.isoCorner = settings.isoCorner === 'left' ? 'right' : 'left'; saveSettings(); camNow().snapTo(lab.sim.state); } }
      else if (lab.mode === 'game' && lab.game) gameUi(u);
      else if (u.t === 'RESET') { newPlay(); }
      else if (u.t === 'SCHEME' && lab.sim.state.phase === 'pre') { settings.scheme = settings.scheme % 3 + 1; saveSettings(); }
      else if (u.t === 'CONCEPT' && lab.sim.state.phase === 'pre') setCall(lab.ci + u.d);
      else if (u.t === 'DEFENSE' && lab.sim.state.phase === 'pre') {
        if (isFull()) { const L2 = [null].concat(liveList()), k = L2.indexOf(lab.liveSel); lab.liveSel = L2[(k + u.d + L2.length) % L2.length]; }      /* v0.15: FULL: U/D walks RANDOM, then the 14 schemes */
        else lab.di = (lab.di + u.d + DEFENSE_NAMES.length) % DEFENSE_NAMES.length;
        newPlay();
      }
    });
  }

  function absorbEvents() {
    lab.sim.drainEvents().forEach(function (e) {
      lab.events.push(e); if (lab.events.length > 60) lab.events.shift();
      if (e.type === 'THROW') lab.lastThrow = { x: e.x, y: e.y, bullet: e.kind === 'bullet' };
    });
  }
  /* v1.00 PLAY NOTE (owner: "just want the results of plays to make sense"): from this play's events, a short line under the result banner on every play,
     and a quick FLASH in the middle of the field for the one thing that decided it. Pass: on the run or feet set, under pressure, QB hit, batted, how open
     the target was at the throw and at the catch (OPEN 3+ yd, A STEP 1.5-3, COVERED under 1.5), who broke it up (his man, safety help, a zone defender).
     Sack: when, who, a blitz or a lineman, the blocker he beat or unblocked, how many rushed. Run: where he hit it against the called hole, the first man
     to touch him (unblocked, shed his block, a blitzer) and how far downfield. */
  function playNote() { const n0 = playNote0(); return lab.dcHot && n0 !== null && n0 !== undefined ? n0 + '  ·  THEY HAD SEEN ' + String(lab.dcHot.hot).toUpperCase() + ' TOO OFTEN: ' + (LIVE_BY_ID[lab.dcHot.id] ? LIVE_BY_ID[lab.dcHot.id].name : lab.dcHot.id) : lab.dcHot ? 'THEY HAD SEEN ' + String(lab.dcHot.hot).toUpperCase() + ' TOO OFTEN: ' + (LIVE_BY_ID[lab.dcHot.id] ? LIVE_BY_ID[lab.dcHot.id].name : lab.dcHot.id) : n0; }      /* v1.21 */
  function playNote0() {
    if (!lab.sim) return null;
    let i = lab.events.length - 1; while (i > 0 && lab.events[i].type !== 'SNAP') i--;
    const ev = lab.events.slice(i), st = lab.sim.state, nm = function (id) { return whyName(st, id); }, has = function (t) { return ev.some(function (e) { return e.type === t; }); }, one = function (t) { return ev.filter(function (e) { return e.type === t; })[0]; };
    const room = function (v) { return v === null || v === undefined ? '' : v >= 3 ? 'OPEN' : v >= 1.5 ? 'A STEP' : 'COVERED'; };
    const HELP = { MAN: 'HIS MAN', SAFETY: 'SAFETY HELP', ZONE: 'A ZONE DEFENDER', LINEMAN: 'A LINEMAN' };
    const snap = one('SNAP'), MOVE = { speed: 'SPEED RUSH', power: 'BULL RUSH', counter: 'COUNTER MOVE' };
    const pre = [];
    if (st.ctl) {      /* v1.03 PLAY DEFENSE: what your man did */
      const me = function (id) { return id === st.ctl; }, sw = ev.filter(function (e) { return e.type === 'DSWITCH'; }).length;
      const yt = ev.find(function (e) { return e.type === 'CONTACT' && me(e.defender); }), yi = ev.find(function (e) { return e.type === 'INTERCEPTION' && me(e.defender); }), ys = ev.find(function (e) { return e.type === 'SACK' && me(e.rusher); }), yb = ev.find(function (e) { return e.type === 'DBLITZ'; });
      const yMiss = ev.filter(function (e) { return e.type === 'MISSED_TACKLE' && me(e.defender); }).length;
      pre.push('YOU (' + nm(st.ctl) + '): ' + (yi ? 'INTERCEPTION!' : ys ? 'SACK!' : yt ? 'IN ON THE TACKLE' : yMiss ? 'MISSED THE TACKLE' : 'NO TACKLE') + (yb ? ' · YOU BLITZED' : '') + (sw ? ' · SWITCHED ' + sw + 'X' : ''));
    }
    if (!st.run && lab.lastQm && lab.lastQm.stepUp) pre.push('QB STEPPED UP IN THE POCKET');      /* v1.06 */
    if (!st.run && lab.lastQm && lab.lastQm.tucked) pre.push('QB GOT OUTSIDE THE RUSH, TUCKED IT AND RAN');      /* v1.09 */
    if (st.spy) pre.push('SPY ON THE QB: ' + nm(st.spy) + (has('SPY_GO') ? ', HE CAME AFTER HIM' : ''));      /* v1.04 */
    /* v1.01: the disguise (when the banner's defense line doesn't already show it) and the coordinator's thinking, on every play */
    if (!(lab.last && liveLine(lab.last)) && snap && snap.look && LIVE_BY_ID[snap.look] && snap.look !== (st.live && st.live.scheme)) pre.push('SHOWED ' + LIVE_BY_ID[snap.look].name + ', PLAYED ' + (snap.defense || st.defense));
    const dcL = lab.mode === 'game' && lab.game && lab.game.state.dcLast; if (dcL && dcL.note) pre.push('DC: ' + dcL.note);
    const rush = ev.filter(function (e) { return e.type === 'PRESSURE' && e.blocker !== undefined; })[0];
    const rushTxt = rush ? nm(rush.rusher) + (rush.blocker ? ' BEAT ' + nm(rush.blocker) + (rush.move ? ' WITH A ' + MOVE[rush.move] : '') + (rush.dbl ? ' THROUGH A DOUBLE TEAM' : '') : ' CAME FREE') + (rush.blitz ? ' ON A BLITZ' : '') + ' AT ' + rush.t.toFixed(1) + ' S' : null;      /* v1.01: who beat whom, and how */
    const after = function () {      /* v1.01: missed tackles and yards after contact (the ball carrier after the catch or the handoff) */
      const mt = ev.filter(function (e) { return e.type === 'MISSED_TACKLE'; }).length, c = ev.filter(function (e) { return e.type === 'CONTACT' && e.x !== undefined; })[0], w = ev.filter(function (e) { return e.type === 'WHISTLE'; }).pop();
      const o = []; if (mt) o.push(mt + ' MISSED TACKLE' + (mt > 1 ? 'S' : '')); if (c && w && w.yds !== undefined && w.yds - c.x >= 1) o.push(Math.round(w.yds - c.x) + ' YD AFTER CONTACT'); return { txt: o, mt: mt };
    };
    const fin = function (r) { if (!r) return r; const all = pre.concat([r.line]); r.line = all.filter(Boolean).join(' · '); return r; };
    const sk = one('SACK');
    if (sk && sk.t !== undefined) {
      const L = ['SACK AT ' + sk.t.toFixed(1) + ' S BY ' + nm(sk.rusher)], who = st.players.find(function (q) { return q.id === sk.rusher; });
      L.push(sk.blitz ? 'BLITZ (' + sk.rush + ' RUSHED)' : sk.rush + ' RUSHED'); L.push(sk.beat ? 'BEAT ' + nm(sk.beat) : 'UNBLOCKED');
      if (sk.held) L.push('QB HAD LEFT HIS SPOT'); if (rush && rush.rusher === sk.rusher && rush.move) L.push(MOVE[rush.move] + (rush.dbl ? ' THROUGH A DOUBLE TEAM' : '')); if (lab.aiPlayed && lab.ai && lab.ai.qm && lab.ai.qm.why) L.push('AI QB WAS ON: ' + lab.ai.qm.why);
      const fl = !sk.beat ? (sk.blitz ? 'FREE BLITZER' : 'UNBLOCKED RUSHER') : sk.t >= 3.5 ? 'COVERAGE SACK' : (who && who.pos === 'DL' ? 'BLOCKER BEATEN' : 'BLITZ GOT HOME');
      return fin({ line: L.join(' · '), flash: fl, bad: true });
    }
    const th = one('THROW');
    if (th && th.qbv !== undefined) {
      const L = [th.qbv >= 1.5 ? 'ON THE RUN' : 'FEET SET'], hit = has('QB_HIT'), bat = has('BATTED');
      if (th.press <= 2.5) L.push('UNDER PRESSURE'); if (hit) L.push('QB HIT AS HE THREW'); if (bat) L.push('BATTED');
      if (th.room !== null && th.room !== undefined) L.push('THROWN ' + room(th.room) + ' (' + th.room.toFixed(1) + ' YD)');
      const inc = one('INCOMPLETE'), pk = one('INTERCEPTION'), ct = one('CATCH'), end = ct || inc;
      if (end && end.room !== undefined) L.push('AT THE CATCH ' + room(end.room));
      if (inc && inc.by && inc.help) L.push('BROKEN UP BY ' + HELP[inc.help] + ' (' + nm(inc.by) + ')');
      else if (inc && inc.why) L.push(String(inc.why).replace(/_/g, ' '));
      if (pk) L.push('PICKED BY ' + (HELP[pk.help] || 'THE DEFENSE') + ' (' + nm(pk.defender) + ')');
      L.unshift((lab.aiPlayed && lab.ai && lab.ai.qm && lab.ai.qm.why ? 'AI QB: ' + lab.ai.qm.why + ', ' : '') + 'THREW AT ' + (th.t !== undefined ? th.t.toFixed(1) : '?') + ' S');      /* v1.01: the read and the time to throw */
      if (rushTxt) L.push(rushTxt);
      const bit = one('BITE'); if (bit) L.push(bit.ids.map(nm).join(', ') + ' BIT ON THE PUMP');
      if (th.bust && ct) L.push(th.bust === 'MAN' ? 'BUSTED: HIS MAN LOST HIM' : 'BUSTED: THE ZONE LET HIM GO');
      if (th.edge !== undefined && th.edge >= 0.6) L.push(nm(th.target) + ' FASTER THAN HIS MAN (+' + th.edge.toFixed(1) + ' YD/S)');
      const af = ct ? after() : { txt: [], mt: 0 }; af.txt.forEach(function (x) { L.push(x); });
      let fl = null;
      if (hit && !ct) fl = 'QB HIT!'; else if (bat) fl = 'BATTED!'; else if (pk && pk.help === 'SAFETY') fl = 'SAFETY HELP: PICKED'; else if (inc && inc.help === 'SAFETY') fl = 'SAFETY HELP!';
      else if (!ct && th.room !== null && th.room < 1.5) fl = 'THROWN INTO COVERAGE'; else if (!ct && th.qbv >= 1.5) fl = 'THROWN ON THE RUN';
      else if (ct && th.bust) fl = 'BUSTED COVERAGE!'; else if (ct && bit && bit.deep) fl = 'BIT ON THE PUMP!'; else if (ct && af.mt >= 2) fl = 'BROKE ' + af.mt + ' TACKLES!';
      return fin({ line: L.join(' · '), flash: fl, bad: !ct });
    }
    const wh = ev.filter(function (e) { return e.type === 'WHISTLE'; }).pop();
    if (wh && wh.hole !== undefined && (wh.outcome === 'RUSH' || wh.outcome === 'FUMBLE')) {
      const MIDY = CFG.FIELD_W / 2, L = [], fc = wh.first;
      if (wh.hole !== null && wh.ry !== null) L.push(Math.abs(wh.ry - wh.hole) <= 2.5 ? 'HIT THE CALLED HOLE' : Math.abs(wh.ry - MIDY) > Math.abs(wh.hole - MIDY) ? 'BOUNCED OUTSIDE' : 'CUT BACK');
      if (fc) L.push('FIRST HIT ' + (fc.x >= 0 ? fc.x.toFixed(0) + ' YD DOWNFIELD' : Math.abs(fc.x).toFixed(0) + ' YD IN THE BACKFIELD') + ' BY A' + (fc.pos === 'LB' ? 'N ' : ' ') + ({ DL: 'LINEMAN', LB: 'LINEBACKER', DB: 'DEFENSIVE BACK' }[fc.pos] || fc.pos) + (fc.blitz ? ' ON A BLITZ' : fc.free ? ' NOBODY BLOCKED' : ' WHO SHED HIS BLOCK'));
      else L.push('UNTOUCHED');
      if (st.runFront) L.push('FRONT: ' + (String(st.runFront).indexOf('call:') === 0 ? st.defense : String(st.runFront).toUpperCase()));
      const af = after(); af.txt.forEach(function (x) { L.push(x); });
      let fl = null; const y = wh.yds || 0;
      if (af.mt >= 2 && y >= 5) fl = 'BROKE ' + af.mt + ' TACKLES!'; else if (y >= 10 && (!fc || fc.x >= 5)) fl = 'BIG HOLE!'; else if (fc && fc.x < 0.5) fl = fc.blitz ? 'BLITZ GOT HIM' : fc.free ? (fc.pos === 'LB' ? 'LINEBACKER FILLED THE GAP' : 'UNBLOCKED DEFENDER') : 'BLOCK BEATEN';
      return fin({ line: L.join(' · '), flash: fl, bad: y <= 0 });
    }
    return null;
  }
  function resultText(res) {
    const p = res.play;
    if (lab.mode === 'game' && lab.game && lab.game.state.lastPlay && lab.game.state.lastPlay.td) return 'TOUCHDOWN';
    if (p.outcome === 'FUMBLE') return 'FUMBLE - LOST';
    if (p.outcome === 'RUSH') return 'RUN ' + (Math.round(p.yds) > 0 ? '+' : '') + Math.round(p.yds) + ' YDS';
    if (p.outcome === 'COMPLETE') return 'COMPLETE ' + Math.round(p.yds) + ' YDS';
    if (p.outcome === 'SACKED') return 'SACKED ' + Math.round(p.yds) + ' YDS';
    return p.outcome;
  }

  /* v0.17: the FREE camera inputs (poll() gives them only in the FREE view). Real time, not game speed: the camera never changes the game. */
  function applyCam(cm, dt) {
    if (!cm || settings.camView !== 'free') return;
    const N = PC_CAM2; let moved = false;
    if (cm.orbX || cm.orbY) { freeCam.orbit(cm.orbX * N.ORBIT_DEG_PX, cm.orbY * N.ORBIT_DEG_PX); moved = true; }
    if (cm.yawRate || cm.pitchRate) { freeCam.orbit(cm.yawRate * dt, cm.pitchRate * dt); moved = true; }
    if (cm.zoomRate) { freeCam.zoomBy(Math.exp(cm.zoomRate * N.ZOOM_RATE * dt)); moved = true; }
    if (cm.wheel) { freeCam.zoomBy(Math.exp(cm.wheel * N.WHEEL_K)); moved = true; }
    if (cm.panX || cm.panY) { freeCam.pan(cm.panX, cm.panY); moved = true; }
    if (moved) lab.freeDirty = performance.now();
    if (lab.freeDirty && performance.now() - lab.freeDirty > 500) saveFreeCam();
  }
  let lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    PC_SNAPZ.out = !!(lab.sim && lab.sim.state.phase === 'pre' && lab.stage === 'play' && input.rt() > 0.5);      /* v0.37: RT held before the snap = zoom out to see the whole field */
    PC_SNAPZ.pre = settings.snapZoom; PC_SNAPZ.yac = settings.snapZoom > 1 ? 1.05 + settings.snapZoom * 0.2 : 1;      /* v0.34: the catch zoom follows SNAP ZOOM (1.3 at the default 1.25; off when SNAP ZOOM is off) */
    { const was = realMode; syncRealism(); if (was !== realMode && lab.stage === 'play' && lab.sim && lab.sim.state.phase === 'pre') newPlay(); }      /* v0.28: REALISM takes effect at once: the figure size, and a play still before the snap is set up again on the new numbers */
    try {
      if (PHONE_FULL && lab.stage === 'start') { lab.startMode = 'practice'; begin(); }      /* v1.14: the phone page starts straight in the plays */
      const dtReal = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0); lastTs = ts;
      const sim = lab.sim, st = sim.state, game = lab.mode === 'game' && lab.game;
      const screen = game && ['choice', 'drive', 'half', 'final', 'banner'].indexOf(lab.stage) >= 0 ? lab.stage : null;
      const out = input.poll({ phase: lab.stage === 'start' ? 'start' : lab.stage === 'pick' ? 'pickscreen' : screen ? 'screen' : st.phase, screen: screen, settingsOpen: lab.settingsOpen, pick: lab.stage === 'pick', sheet: !!lab.sheet, dcall: lab.stage === 'dcall', view: lab.view, defense: defMode(), settings: settings, now: ts / 1000, dt: dtReal * settings.speed, world: lab.world, aimDir: camNow().aimDir, run: !!(st.run || st.yac), qbBall: st.phase === 'live' && st.ball.state === 'held' && !st.run, freeView: settings.camView === 'free' && !lab.view && !lab.settingsOpen && !lab.sheet && (lab.stage === 'play' || lab.stage === 'result') });
      if (lab.aiSeenMode !== settings.aiOff) { lab.aiSeenMode = settings.aiOff; lab.aiCtl = 'ai'; lab.aiBack = false; lab.aiT = 0; }      /* v0.19: a new AI OFFENSE setting starts with the AI */
      aiFilter(out);
      touchApply(out, ts / 1000);      /* v1.11: TOUCH controls add their actions after the pad's and keys' */
      handleUi(out.ui);
      applyCam(out.cam, dtReal);
      if (lab.aiPause > 0) lab.aiPause -= dtReal; if (lab.aiNote) { lab.aiNote.t -= dtReal; if (lab.aiNote.t <= 0) lab.aiNote = null; }
      if (lab.aiBack && !(lab.stage === 'play' && lab.sim.state.phase === 'live')) aiGive();
      const aiK = aiHas() ? settings.aiSpeed : 1;      /* WATCH / ASSIST speed: only the real-time clock runs faster, the sim still takes the same fixed steps */
      if (lab.stage === 'play' && !lab.settingsOpen && !lab.view && !lab.sheet) {
        if (!(lab.aiPause > 0)) {
          out.actions.forEach(function (a) { lab.pending.push(a); if (a.t === 'SNAP' && lab.eyes0 !== null && lab.eyes0 !== undefined) lab.pending.push({ t: 'LOOK', target: lab.eyes0 }); });      /* v0.34: the eyes start where LT + a button put them before the snap */
          if (aiHas() && lab.sim.state.phase === 'pre' && !lab.pending.length) {      /* the brain calls the play and snaps (after a short real-time wait so the formation can be seen) */
            lab.aiT += dtReal * aiK;
            if (lab.aiT >= PC_AI.WAIT) { lab.aiT = 0; const r = aiGet().presnap(); if (r.did === 'snap') { lab.aiPlayed = true; lab.pending = r.actions.slice(); } }
          }
          const s2 = lab.sim.state;
          if (defMode() && lab.dP && s2.phase === 'pre') {
            const sn = lab.pending.some(function (a) { return a.t === 'SNAP'; }), mv = lab.pending.filter(function (a) { return a.t === 'DMOVE'; }).pop();
            if (!sn && mv && Math.hypot(mv.x, mv.y) > 0.15) { const d = s2.players.find(function (p) { return p.id === lab.dctl; }); if (d) { lab.sim.step(CFG.DT, [{ t: 'DSPOT', id: d.id, x: d.x + mv.x * DEF_SPOT_V * dtReal, y: d.y + mv.y * DEF_SPOT_V * dtReal }]); lab.dPos = { pos: d.pos, y: d.y }; } }      /* v1.05: your man walks to a new spot before the snap */
            lab.pending = sn ? [{ t: 'DCTL', id: lab.dctl }].concat(lab.dSnap) : [];
          }      /* v1.03: your SNAP is the AI offense's snap, with your man in the sim */
          if (s2.phase === 'pre') { if (lab.pending.length) { lab.sim.step(CFG.DT, lab.pending); lab.pending = []; absorbEvents(); } }
          else if (s2.phase === 'live') {
            lab.acc += dtReal * syncRealism().GAME_SPEED * settings.speed * aiK;      /* v0.28: SIM runs at real time (1.0), ARCADE at .61 */
            let n = 0; const lim = 12 * aiK;
            while (lab.acc >= CFG.DT && lab.sim.state.phase === 'live' && n++ < lim) { const acts = lab.dP && defMode() ? lab.dP.step().concat(lab.pending.filter(function (a) { return a.t === 'DMOVE' || a.t === 'DSWITCH'; })) : aiHas() && lab.aiPlayed ? lab.ai.step() : lab.pending; lab.sim.step(CFG.DT, acts); lab.pending = []; lab.acc -= CFG.DT; absorbEvents(); }
          }
          if (lab.sim.state.phase === 'dead') {
            lab.stage = 'result'; lab.resultT = 1.5; lab.resBanT = 0; lab.last = lab.sim.result(); lab.filmSim = lab.sim;
            if (!game && !defMode() && isFull() && lab.last && lab.last.play && lab.sim.state.live && !lab.sim.state.run) { const o = lab.last.play.outcome; if (o !== 'RUSH' && o !== 'FUMBLE') dcPassLog(lab.dcm, lab.sim.state.concept, lab.sim.state.live.scheme, o === 'INTERCEPTED' ? -15 : (lab.last.play.yds || 0)); }      /* v1.21 */      /* v0.62: SAVE PLAY saves this one until the next snap */
            lab.lastQm = (lab.dP && lab.dP.qm) || (lab.aiPlayed && lab.ai && lab.ai.qm) || null;      /* v1.06: the AI QB's last play, for the play note */
            if (game && lab.aiPlayed && lab.ai) { lab.ai.endPlay(lab.sim); } lab.aiPlayed = false; if (lab.dP) { lab.dP.endPlay(lab.sim); lab.dP = null; }
            if (game) { lab.game.endPlay(lab.sim); lab.queue = lab.game.takeMsgs(); }       /* the game takes the finished play; the lab shows the result, then the game's messages, then what comes next */
          }
        }
      } else if (aiHas() && !lab.settingsOpen && !lab.view && !(lab.aiPause > 0) && (lab.stage === 'choice' || lab.stage === 'half' || lab.stage === 'dcall')) {      /* the boxes the brain answers: 4th down / extra point, halftime, the defense pick (AUTO) */
        lab.aiT += dtReal * aiK;
        if (lab.aiT >= PC_AI.WAIT) {
          lab.aiT = 0;
          if (lab.stage === 'dcall') dcConfirm('AUTO');
          else if (lab.stage === 'half') { lab.game.act({ t: 'CONTINUE' }); after(); }
          else { aiGet().presnap(); const gs = lab.game.state; if (gs.phase !== 'choice' && gs.phase !== 'xp') after(); }
        }
      } else if (lab.stage === 'result' && !lab.settingsOpen && !lab.view) {
        lab.resultT -= dtReal * aiK;
        if (lab.resultT <= 0) { if (game) nextBanner(); else { if (settings.lockSnap !== 'ON') lab.playNo++; newPlay(); } }      /* v0.62: REPEAT SNAP keeps the same play number = the same seed */
      } else if (lab.stage === 'banner' && !lab.settingsOpen && !lab.view) {
        lab.bannerT -= dtReal * aiK; if (lab.bannerT <= 0) nextBanner();
      } else if (lab.stage === 'drive' && !lab.settingsOpen && !lab.view) {
        lab.driveT += dtReal * 1000 * aiK;
        const pad = input.snapshot(), ap = pad.pads.filter(function (p) { return p.index === pad.active; })[0], down = !!(ap && ap.pressed.length);
        if (!down) { lab.padClear = true; lab.padHold = 0; } else if (lab.padClear) { lab.padHold += dtReal; if (lab.padHold >= PC_GAME.SKIP_HOLD_S) { lab.padHold = 0; lab.padClear = false; driveSkip(); } }   /* a button that was already down when the screen came up does not count until it was let go */
        if (lab.stage === 'drive' && lab.driveT >= driveN() * PC_GAME.PBP_MS + PC_GAME.DRIVE_END_MS) driveGo();
      }
      const cam = camNow(); cam.land = lab.lastThrow; cam.update(lab.sim.state, dtReal);      /* v1.69: every camera gets the throw's spot (director.js leads toward it) */
      if (phoneOn()) { const pc = phoneCam(); pc.land = lab.lastThrow; pc.update(lab.sim.state, dtReal); }      /* v1.08 */
      if (PHONE_FULL && (lab.stage === 'play' || lab.stage === 'result')) { const pf = phoneFullCam(); pf.land = lab.lastThrow; pf.update(lab.sim.state, dtReal); drawPhoneFull(pf); }      /* v1.14 */
      else { phoneCanvas(); draw(cam); }
    } catch (e) { lab.errors.push(String(e && e.stack || e)); console.error(e); }
  }

  function camInfo() { const c = freeCam, j = c.json(); return 'YAW ' + Math.round(j.yaw) + '  PITCH ' + Math.round(j.pitch) + '  DIST ' + Math.round(j.dist) + '  ' + c.follow + '  FOV ' + settings.freeFov; }
  /* v1.35 MOTION, drawing only. motionPose: in the pre phase, slide the motion man and the defenders who moved from where they were (state.motion.pre)
     to where they are at the snap, on a 2.6 s loop; returns the undo. motionTell: one line saying what the motion showed. */
  function motionPose(st) {
    const m = st.motion; if (!m || st.phase !== 'pre') return null;
    if (lab.motOf !== st) { lab.motOf = st; lab.motT0 = performance.now(); }
    const c = ((performance.now() - lab.motT0) / 1000) % 2.6, p = c < 0.4 ? 0 : c > 2.0 ? 1 : (c - 0.4) / 1.6, e = p * p * (3 - 2 * p), keep = [];
    m.pre.forEach(function (q) { const pl = st.players.find(function (z) { return z.role === q.role && z.side === (q.role === m.role ? 'off' : 'def'); }); if (!pl) return; keep.push([pl, pl.x, pl.y]);
      if (m.path && q.role === m.role) { const P = m.path, L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y)); const want = e * L[L.length - 1]; let i = 1; while (i < P.length - 1 && L[i] < want) i++; const f = (want - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1]); pl.x = P[i - 1].x + (P[i].x - P[i - 1].x) * f; pl.y = P[i - 1].y + (P[i].y - P[i - 1].y) * f; return; }      /* v1.36: an ORBIT loops behind the QB */
      pl.x = q.x + (pl.x - q.x) * e; pl.y = q.y + (pl.y - q.y) * e; });
    return function () { keep.forEach(function (k) { k[0].x = k[1]; k[0].y = k[2]; }); };
  }
  function motionTell(st) {
    const m = st.motion, nm = { ACROSS: 'ACROSS', SHORT: 'SHORT MOTION', JET: 'JET MOTION', ORBIT: 'ORBIT MOTION', STACK: 'MOTION TO A STACK' }[m.kind] || m.kind;
    const t = 'MOTION: ' + nm + ' (' + m.role + ')   TELL: ' + (m.tell === 'MAN' ? 'MAN - ' + m.traveler + ' WENT WITH HIM' + (m.bust ? ', A STEP LATE' : '') : 'ZONE - NOBODY WENT WITH HIM, THEY SLID OVER');
    ctx.save(); ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(t).width + 20;
    ctx.fillStyle = 'rgba(8,12,24,.8)'; ctx.fillRect(W / 2 - w / 2, 84, w, 20); ctx.fillStyle = m.tell === 'MAN' ? '#ff9a6b' : '#7fe3ff'; ctx.fillText(t, W / 2, 94); ctx.restore();
  }
  function draw(cam) {
    const st = lab.sim.state;
    const qb = startersOf(meT(), 'QB')[0];
    const ring = lab.lastThrow ? { x: lab.lastThrow.x, y: lab.lastThrow.y, r: Math.max(CFG.RING_MIN, Math.min(CFG.RING_MAX, CFG.RING_BASE + CFG.RING_ACC * qb.rt.acc)) * (lab.lastThrow.bullet ? CFG.RING_BULLET_FIX || CFG.BULLET_RING : 1) } : null;
    const sctx = { phase: st.phase, settings: settings, world: lab.world, rt: input.rt(), dt: 0 };
    if (!phoneOn()) { lab.v2s = function (x, y) { return { x: x, y: y }; }; lab.drawCam = cam; lab.viewBox = { x: 0, y: 0, w: W, h: H }; }      /* v1.11 */
    const motRestore = motionPose(st);      /* v1.35: before the snap, the motion plays over and over (drawing only: the positions are put back right after) */
    (phoneOn() ? function (c2, cm, s2, o) { drawPhone(s2, o); } : drawWorld)(ctx, cam, st, { why: !!settings.why, qbEyes: settings.qbEyes !== false, eyes: st.phase === 'pre' ? lab.eyes0 : (st.qb ? st.qb.look : null), showRoutes: settings.routes && !(defMode() && st.phase === 'pre'), glyphs: tGlyphs(), holding: defMode() ? null : input.scheme.holding(performance.now() / 1000, sctx), aim: defMode() ? null : input.scheme.view(performance.now() / 1000, sctx), ring: ring, uniOff: uniOff, uniDef: uniDef, fdX: lab.fdX });
    if (motRestore) motRestore();
    if (st.motion && st.phase !== 'dead') motionTell(st);
    if (st.hot && st.phase === 'pre' && Object.keys(st.hot).length) { const t = 'HOT: ' + Object.keys(st.hot).map(function (k) { return k + ' ' + st.hot[k]; }).join('   ') + '   (a receiver\'s number changes his route again)';
      ctx.save(); ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(t).width + 20; ctx.fillStyle = 'rgba(8,12,24,.8)'; ctx.fillRect(W / 2 - w / 2, 106, w, 20); ctx.fillStyle = '#ffe066'; ctx.fillText(t, W / 2, 116); ctx.restore(); }      /* v1.39 */
    if (defMode() && st.phase !== 'dead' && !phoneOn()) drawDefYou(cam, st);      /* v1.03 (not in PHONE TEST yet) */
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    /* top bar */
    const game = lab.mode === 'game' && lab.game;
    if (game) drawGameBar(st); else {
      ctx.fillStyle = 'rgba(8,12,24,.85)'; ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = '#ffd400'; ctx.font = 'bold 15px monospace';
      ctx.fillText('PC LAB  ' + playLabel() + (lab.sim && lab.sim.pack ? '' : '  vs  ' + defLabel()), 12, 17);
      ctx.textAlign = 'right'; ctx.fillStyle = '#a9b9e6'; ctx.font = '13px monospace';
      ctx.fillText(meT().nm + ' (O)  vs  ' + cpuT().nm + ' (D)', W - 12, 17);
    }
    /* scheme name and a one-line hint of its controls */
    const stk = settings.aimStick.toUpperCase(), pad = input.mode() === 'pad', sn = input.scheme.num, ht = settings.holdTime.toFixed(2) + 's';
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 13px monospace';
    if (defMode()) ctx.fillText(st.phase === 'pre' ? 'PLAY DEFENSE: THE AI OFFENSE HAS CALLED ITS PLAY' : st.run ? 'A RUN: ' + (RUN_NAMES[st.playId] || st.concept || '') : 'A PASS', W / 2, 52); else
    ctx.fillText(st.run ? (st.concept && st.concept !== 'RUN' ? st.concept + ': ' + (st.concept === 'DRAW' ? 'FAKE PASS, THEN HANDOFF TO THE RB' : 'HANDOFF TO THE RB') : 'RUN PLAY: HANDOFF TO THE RB') : 'THROW SCHEME ' + sn + ': ' + SCHEME_NAMES[sn] + (!st.run && !pad && settings.scheme !== 1 ? '   (schemes 2 and 3 need a controller - using 1)' : ''), W / 2, 52);
    ctx.fillStyle = '#eef2ff'; ctx.font = '14px monospace';
    let hint = '';
    if (st.phase === 'pre' && game) hint = pad ? 'A = SNAP   X = RUN   B = CALL SHEET   LB = SCHEME   RB = VIEW   R STICK = START THE EYES   RT = WIDE VIEW   D-PAD L/R = PLAY' : 'SPACE = SNAP   X = RUN   C = CALL SHEET   LEFT / RIGHT = AUDIBLE   1-5 = HOT ROUTE   V = VIEW   ESC = SETTINGS';
    else if (st.phase === 'pre') hint = pad ? 'A = SNAP   X = RUN   B = CALL SHEET   LB = SCHEME   RB = VIEW   R STICK = START THE EYES   RT = WIDE VIEW   D-PAD: L/R PLAY, U/D DEFENSE' : 'SPACE = SNAP   X = RUN   C = CALL SHEET   ARROWS: PLAY / DEFENSE   1-5 = HOT ROUTE   V = VIEW   ESC = SETTINGS';
    else if (st.phase === 'live' && (st.run || st.yac)) hint = pad ? stk + ' STICK = STEER (FOLLOWS THE VIEW)   A or RT = JUKE' : 'ARROW KEYS = STEER (FOLLOW THE VIEW)   SPACE or J = JUKE';
    else if (st.phase === 'live') {
      if (!pad) hint = 'ARROWS = MOVE QB   1-5 = BULLET   SHIFT+1-5 = LOB   (keyboard: scheme 1 only)';
      else if (sn === 1) hint = (settings.lobBy === 'HOLD' ? 'X Y B A RB: TAP = BULLET   HOLD ' + ht + ' + RELEASE = LOB' : 'X Y B A RB = BULLET   RT + BUTTON = LOB') + '   DOUBLE-TAP = PUMP   L STICK = MOVE QB';
      else if (sn === 2) hint = stk + ' STICK = MOVE RING   RT or A: TAP = BULLET, HOLD ' + ht + ' + RELEASE = LOB';
      else hint = 'L STICK = MOVE QB   R STICK = EYES   HOLD X Y B A RB = LOCK, LT + L STICK = ADJUST, RELEASE = THROW   RT = LOB   DOUBLE-TAP = PUMP';
    }
    if (game && aiHas() && lab.stage !== 'final') hint = settings.aiOff === 'WATCH' ? (pad ? 'WATCHING THE AI   RB = VIEW   BACK = TAKE OVER   START = SETTINGS (PAUSE)' : 'WATCHING THE AI   V = VIEW   G = TAKE OVER   ESC = SETTINGS (PAUSE)') : (pad ? 'THE AI PLAYS UNTIL YOU TOUCH THE CONTROLLER   BACK = TAKE OVER   RB = VIEW' : 'THE AI PLAYS UNTIL YOU TOUCH THE KEYS   G = TAKE OVER   V = VIEW');
    else if (game && aiOn()) hint += '   (' + (pad ? 'BACK' : 'G') + ' = GIVE BACK TO THE AI)';
    if (defMode() && lab.dP !== undefined) hint = st.phase === 'pre' ? 'YOU ARE ' + defName(lab.dctl) + (pad ? '   X / Y = CHANGE MAN   D-PAD U/D = YOUR CALL   B = SPY ' + (lab.dSpy ? 'ON' : 'OFF') + '   A = SNAP' : '   Q / E = CHANGE MAN   UP / DOWN = YOUR CALL   P = SPY ' + (lab.dSpy ? 'ON' : 'OFF') + '   SPACE = SNAP') : st.phase === 'live' ? 'YOU ARE ' + defName(st.ctl || lab.dctl) + (pad ? '   L STICK = MOVE   A = JUMP TO THE MAN NEAREST THE BALL' : '   ARROWS = MOVE   SPACE = JUMP TO THE MAN NEAREST THE BALL') : hint;      /* v1.03 PLAY DEFENSE */
    ctx.fillText(hint, W / 2, 72);
    /* v0.16 / v0.17: the ISO and FREE views list their own keys at the bottom (the side and behind views are drawn as they always were) */
    const vl = settings.camView === 'iso' ? ['ISO VIEW, ' + settings.isoCorner.toUpperCase() + ' CORNER   ' + (pad ? 'RIGHT STICK PRESS (R3)' : 'Z') + ' = FLIP CORNER   AIM = ' + settings.isoAim + ' (' + (settings.isoAim === 'SCREEN' ? 'STICK UP = UP THE SCREEN' : 'STICK UP = DOWNFIELD') + ')   ' + (pad ? 'RB' : 'V') + ' = NEXT VIEW']
      : settings.camView === 'free' ? ['FREE VIEW (' + camInfo() + ')   PAD: HOLD LT + RIGHT STICK = ORBIT, D-PAD UP / DOWN = ZOOM, R3 = RESET   ' + (pad ? 'RB' : 'V') + ' = NEXT VIEW',
        'MOUSE: DRAG = ORBIT, WHEEL = ZOOM, RIGHT-DRAG = PAN, DOUBLE CLICK = FOLLOW   KEYS: I J K L = ORBIT, U O = ZOOM, H = FOLLOW / FIXED, R = RESET, 7 8 9 = PRESETS'] : null;
    if (vl) {
      const y1 = H - (settings.debug ? 66 : 12) - vl.length * 13 - 4;
      ctx.fillStyle = 'rgba(8,12,24,.7)'; ctx.fillRect(0, y1 - 8, W, vl.length * 13 + 8); ctx.fillStyle = '#9ad0ee'; ctx.font = '11px monospace'; ctx.textAlign = 'left';
      vl.forEach(function (t, i) { ctx.fillText(t, 8, y1 + 4 + i * 13); });
    }
    if (game && lab.stage === 'play' && st.phase === 'pre' && lab.game.lateFG()) { ctx.fillStyle = '#ffb020'; ctx.font = 'bold 14px monospace'; ctx.fillText('LATE FIELD GOAL: ' + (pad ? 'Y' : 'F') + ' = KICK FG ' + lab.game.fgDist() + ' YDS (ENDS THE ' + (lab.game.state.halfShown ? 'GAME' : 'HALF') + ')', W / 2, 92); }
    ctx.textAlign = 'right'; ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; ctx.fillText('PC_VERSION ' + PC_VERSION, W - 8, H - (settings.debug ? 66 : 10));
    drawTouch();      /* v1.11 */
    /* result banner */
    if (lab.stage === 'result' && lab.last && (lab.resBanT = (lab.resBanT || 0) + 1 / 60) >= 0.6) {      /* v0.64 (#244): 0.6 s after the whistle, so the tackle finishes in view, and at the top of the screen, off the field's middle */
      const by = game ? 80 : 44; ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(W / 2 - 230, by, 460, 62);      /* under the game bar and its hint line */
      ctx.fillStyle = lab.last.play.outcome === 'COMPLETE' || (lab.last.play.outcome === 'RUSH' && lab.last.play.yds > 0) ? '#4ee08a' : lab.last.play.outcome === 'RUSH' ? '#ffd400' : lab.last.play.outcome === 'INCOMPLETE' ? '#ffd400' : '#ff6b6b';
      ctx.font = 'bold 30px monospace'; ctx.textAlign = 'center'; ctx.fillText(resultText(lab.last), W / 2, by + 31);
      const ll = liveLine(lab.last); if (ll) { ctx.fillStyle = '#a9b9e6'; ctx.font = 'bold 13px monospace'; ctx.fillText(ll, W / 2, by + 54); }
      if (lab.noteFor !== lab.last) { lab.noteFor = lab.last; lab.note = playNote(); }      /* v1.00: the play note, once per play */
      const pn = lab.note;
      if (pn && pn.line) { ctx.font = 'bold 12px monospace'; const maxW = W - 60, parts = pn.line.split(' · '), rows = []; let cur = '';      /* v1.01: wrapped onto as many rows as it needs */
        parts.forEach(function (q) { const t2 = cur ? cur + ' · ' + q : q; if (cur && ctx.measureText(t2).width > maxW) { rows.push(cur); cur = q; } else cur = t2; }); if (cur) rows.push(cur);
        const pw = Math.min(W - 20, Math.max(460, Math.max.apply(null, rows.map(function (q) { return ctx.measureText(q).width; })) + 24)); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(W / 2 - pw / 2, by + 62, pw, 6 + rows.length * 16);
        ctx.fillStyle = pn.bad ? '#ffb4a0' : '#cfe0ff'; rows.forEach(function (q, i) { ctx.fillText(q, W / 2, by + 77 + i * 16); }); }
      if (pn && pn.flash && lab.resBanT < 2.0) { const a = Math.min(1, (2.0 - lab.resBanT) / 0.4); ctx.globalAlpha = a; ctx.font = 'bold 40px monospace'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(pn.flash, W / 2, H / 2); ctx.fillStyle = pn.bad ? '#ff8a6b' : '#7dffb0'; ctx.fillText(pn.flash, W / 2, H / 2); ctx.globalAlpha = 1; }      /* v1.00: the quick flash: what decided the play, for about 1.4 s */
    }
    if (settings.why && lab.sim) whyStrip(st);      /* v0.62: the WHY overlay's event strip */
    if (lab.toastT > 0) { lab.toastT -= 1 / 60; ctx.fillStyle = 'rgba(8,12,24,.9)'; ctx.font = 'bold 14px monospace'; const tw = ctx.measureText(lab.toast).width + 24; ctx.fillRect(W / 2 - tw / 2, 12, tw, 28); ctx.fillStyle = '#ffd36a'; ctx.textAlign = 'center'; ctx.fillText(lab.toast, W / 2, 31); }      /* v0.62: SAVE PLAY message */
    /* debug strip */
    if (settings.debug) {
      ctx.fillStyle = 'rgba(8,12,24,.92)'; ctx.fillRect(0, H - 60, W, 60);
      ctx.fillStyle = '#9ad0ee'; ctx.font = '11px monospace'; ctx.textAlign = 'left';
      ctx.fillText('v' + PC_VERSION + '  seed ' + seed + '  play ' + lab.playNo + ' (rng ' + (seed + lab.playNo) + ')  pad: ' + (input.padName() || 'none (' + input.mode() + ')') + '  t ' + st.t.toFixed(2) + '  ' + st.phase + '  view ' + settings.camView + (settings.camView === 'iso' ? ' ' + settings.isoCorner + ' ' + settings.isoAngle + 'deg zoom ' + settings.isoZoom + ' aim ' + settings.isoAim : settings.camView === 'free' ? ' ' + camInfo().toLowerCase() + ' aim ' + settings.isoAim : '') + '  scheme ' + input.scheme.num + (input.scheme.num === 2 ? ' sens ' + settings.aimSens + ' assist ' + settings.aimAssist : input.scheme.num === 3 ? ' max lead ' + settings.hybridMax : ''), 8, H - 50);
      const js = (game ? (lab.game.state.meHome ? 'HOME' : 'AWAY') + ' SHIFT ' + lab.game.state.shift.toFixed(2) + ' (' + (lab.game.ctx.kind === 'lg' ? 'LEAGUE' : 'EXH') + ')  ' : '') + (lab.last ? 'RESULT ' + JSON.stringify(lab.last) : 'RESULT (after the play)');
      ctx.fillStyle = '#c9d6ff';
      for (let i = 0; i < 3; i++) ctx.fillText(js.slice(i * 175, (i + 1) * 175), 8, H - 36 + i * 12);
    }
    lab.hits = []; if (game) drawGameOverlays();
    if (game) drawAi();
    if (lab.stage === 'pick') drawPick();
    if (lab.sheet) drawSheet();
    if (lab.stage === 'dcall' && lab.game) drawDcall();
    if (lab.settingsOpen) drawSettings();
    if (lab.stage === 'start') drawStart();
    if (lab.view === 'test') drawTest();
    if (lab.view === 'remap') drawRemap();
  }
  const BTN = { test: { x: 380, y: 400, w: 200, h: 34 }, close: { x: 700, y: 468, w: 200, h: 34 }, remap: { x: 60, y: 468, w: 240, h: 34 } };
  function drawBtn(b, label) {
    ctx.fillStyle = '#1b2a55'; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeStyle = '#ffd400'; ctx.lineWidth = 1; ctx.strokeRect(b.x + .5, b.y + .5, b.w, b.h);
    ctx.fillStyle = '#eef2ff'; ctx.font = '13px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
  }
  function hit(b, e) { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }
  cv.addEventListener('mousedown', function (e) {
    if (lab.view === 'test') { if (hit(BTN.close, e)) lab.view = null; else if (hit(BTN.remap, e)) startRemap(false, 'test'); }
    else if (!lab.view && lab.stage === 'start' && hit(BTN.test, e)) lab.view = 'test';
    else if (!lab.view && lab.settingsOpen && ROWS[lab.row] && ROWS[lab.row].action === 'film') pickFilmFolder();      /* v0.62.1: a click picks the film folder */
    else if (!lab.view && !lab.settingsOpen) { for (let i = 0; i < lab.hits.length; i++) if (hit(lab.hits[i], e)) { lab.hits[i].fn(); break; } }
  });
  function seesText(stt) {
    if (!stt.all.length) return 'BROWSER SEES NO CONTROLLER AT ALL - wireless / driver / browser problem, not the lab. Press a button on it and look again.';
    if (!stt.real) return 'BROWSER SEES ONLY: ' + stt.all.map(function (p) { return '[' + p.index + '] ' + p.id; }).join('  ') + '  - your controller is not listed (wireless / driver problem, not the lab).';
    return '';
  }
  function wrap(text, x, y, max, lh) { for (let i = 0; i * max < text.length; i++) ctx.fillText(text.slice(i * max, (i + 1) * max), x, y + i * lh); }
  function drawTest() {
    const snap = input.snapshot(), stt = input.status(), act = snap.pads.filter(function (p) { return p.index === snap.active; })[0];
    ctx.fillStyle = 'rgba(5,7,13,.97)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 20px monospace'; ctx.fillText('CONTROLLER TEST', 30, 24);
    ctx.font = '12px monospace'; const warn = seesText(stt);
    ctx.fillStyle = warn ? '#ff6b6b' : '#4ee08a'; if (warn) wrap(warn, 30, 46, 128, 14); else ctx.fillText('browser sees ' + stt.all.length + ' pad(s). ' + (stt.pin ? 'PINNED to: ' + stt.pin : 'AUTO: the pad with the most recent press is used.'), 30, 46);
    snap.pads.slice(0, 4).forEach(function (p, i) {
      const y = 78 + i * 38, on = p.index === snap.active;
      ctx.fillStyle = on ? '#ffd400' : '#a9b9e6';
      ctx.fillText((on ? '>> ACTIVE ' : '   ') + '[' + p.index + '] ' + p.id.slice(0, 74) + (p.junk ? '   (KEYBOARD-LIKE - ignored)' : '') + (p.pinned ? '   (PINNED)' : ''), 30, y);
      ctx.fillStyle = on ? '#eef2ff' : '#6d7aa0';
      ctx.fillText('      mapping ' + JSON.stringify(p.mapping) + (p.mapping === 'standard' ? '' : ' (not standard)') + '   buttons ' + p.nButtons + '   axes ' + p.axes.length + '   pressed: ' + (p.pressed.length ? p.pressed.join(',') : '-') + '   ax: ' + p.axes.slice(0, 10).map(function (v) { return v.toFixed(2); }).join(' '), 30, y + 15);
    });
    if (snap.pads.length > 4) { ctx.fillStyle = '#6d7aa0'; ctx.fillText('   +' + (snap.pads.length - 4) + ' more pad(s) not drawn', 30, 232); }
    if (act) {
      ctx.fillStyle = '#eef2ff'; ctx.font = '13px monospace'; ctx.fillText('ACTIVE PAD - PRESSED BUTTONS: ' + (act.pressed.length ? act.pressed.join(', ') : '-'), 30, 252);
      for (let i = 0; i < Math.min(act.nButtons, 36); i++) {
        const x = 30 + (i % 18) * 50, y = 262 + Math.floor(i / 18) * 34, on = act.pressed.indexOf(i) >= 0;
        ctx.fillStyle = on ? '#ffd400' : '#1b2a55'; ctx.fillRect(x, y, 44, 28); ctx.fillStyle = on ? '#000' : '#a9b9e6'; ctx.textAlign = 'center'; ctx.font = 'bold 13px monospace'; ctx.fillText(String(i), x + 22, y + 14);
      }
      ctx.textAlign = 'left'; ctx.fillStyle = '#eef2ff'; ctx.font = '12px monospace'; ctx.fillText('AXES:', 30, 345);
      act.axes.slice(0, 12).forEach(function (v, i) {
        const x = 30 + (i % 6) * 155, y = 366 + Math.floor(i / 6) * 22;
        ctx.fillStyle = '#a9b9e6'; ctx.fillText('a' + i + ' ' + (v >= 0 ? '+' : '') + v.toFixed(2), x, y);
        ctx.fillStyle = '#1b2a55'; ctx.fillRect(x + 78, y - 6, 60, 12); ctx.fillStyle = Math.abs(v) > 0.5 ? '#ffd400' : '#4ee08a';
        const c = Math.max(-1, Math.min(1, v)); ctx.fillRect(x + 108 + (c < 0 ? c * 30 : 0), y - 6, Math.abs(c) * 30, 12);
      });
    }
    ctx.fillStyle = '#9ad0ee'; ctx.font = '12px monospace'; ctx.textAlign = 'left';
    ctx.fillText('Press a button on a pad = use that pad (remembered by its id).  Keys 0-9 = use the pad with that index.  U = back to AUTO.', 30, 424);
    ctx.fillStyle = '#6d7aa0'; ctx.fillText('T or ESC (keyboard) closes.', 30, 442);
    ctx.fillStyle = '#ffd400'; ctx.font = '11px monospace';
    ctx.fillText('BEFORE THE SNAP:  A = SNAP   X = RUN   B = CALL SHEET   Y = LATE FIELD GOAL   LB = THROW SCHEME   RB = VIEW   D-PAD = PLAY / DEFENSE', 30, 508);
    ctx.fillText('ON A RUN:  STICK = STEER (FOLLOWS THE VIEW)   A or RT = JUKE      4TH DOWN / EXTRA POINT BOX:  X Y B = 1 2 3   A = CONTINUE', 30, 521);
    ctx.fillText('KEYBOARD:  C = CALL SHEET   X = RUN   ARROWS = STEER   SPACE or J = JUKE   1 2 3 = BOX   ENTER = CONTINUE   F = LATE FG   V = VIEW   T = THIS', 30, 534);
    ctx.fillStyle = '#9ad0ee'; ctx.font = '10px monospace'; ctx.textAlign = 'left';      /* v0.16 / v0.17: the views and their keys, between the two buttons */
    ['VIEW NOW: ' + settings.camView.toUpperCase() + '  (RB / V: SIDE, BEHIND, ISO, FREE)', 'ISO: Z or R3 (RIGHT STICK PRESS) = FLIP CORNER', 'FREE: DRAG ORBIT, WHEEL ZOOM, RIGHT-DRAG PAN, IJKL, U O, H, R, 7-9', 'PAD: HOLD LT + RIGHT STICK ORBIT, D-PAD U/D ZOOM, R3 RESET'].forEach(function (t, i) { ctx.fillText(t, 308, 458 + i * 13); });
    drawBtn(BTN.remap, 'REMAP CONTROLLER'); drawBtn(BTN.close, 'CLOSE (T / ESC)');
  }
  function drawRemap() {
    const R = input.remapState(); if (!R) return;
    ctx.fillStyle = 'rgba(5,7,13,.97)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 22px monospace'; ctx.fillText('REMAP CONTROLLER', W / 2, 50);
    ctx.fillStyle = '#a9b9e6'; ctx.font = '12px monospace'; ctx.fillText(R.padId, W / 2, 76);
    ctx.fillStyle = '#eef2ff'; ctx.font = '16px monospace'; ctx.fillText('PRESS THE BUTTON YOU WANT FOR:  (' + (R.i + 1) + ' of ' + R.total + ')', W / 2, 130);
    ctx.fillStyle = '#4ee08a'; ctx.font = 'bold 30px monospace'; ctx.fillText(R.step.label, W / 2, 180);
    ctx.fillStyle = '#ff6b6b'; ctx.font = '14px monospace'; ctx.fillText(R.msg || (R.wait ? 'let go of everything first...' : ''), W / 2, 214);
    ctx.fillStyle = '#a9b9e6'; ctx.font = '12px monospace'; ctx.fillText('SPACE (keyboard) = skip this one and keep the default      ESC = cancel', W / 2, 250);
    ctx.textAlign = 'left'; ctx.fillStyle = '#9ad0ee'; ctx.font = '12px monospace';
    R.done.forEach(function (t, i) { ctx.fillText(t, 300 + Math.floor(i / 6) * 200 - 140, 290 + (i % 6) * 18); });
  }
  function drawSettings() {
    /* v0.47: a solid panel, one page at a time (tabs on top), short names, values in their own column, the full explanation of the chosen row at the bottom */
    const x0 = 120, x1 = W - 120, y0 = 36, y1 = H - 36, pg = curPage(), rows = pageRows(pg);
    ctx.fillStyle = '#070b16'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0d1426'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeStyle = '#ffd400'; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 18px monospace'; ctx.fillText('SETTINGS', x0 + 20, y0 + 24);
    let tx = x0 + 150; SET_PAGES.forEach(function (p) {
      const on = p === pg, w = ctx.measureText(p).width; ctx.font = 'bold 15px monospace'; const tw = ctx.measureText(p).width + 20;
      ctx.fillStyle = on ? '#ffd400' : '#1c2742'; ctx.fillRect(tx, y0 + 12, tw, 24); ctx.fillStyle = on ? '#0a0f1e' : '#c9d4f0'; ctx.fillText(p, tx + 10, y0 + 24); tx += tw + 8; });
    ctx.fillStyle = '#7f8fb8'; ctx.font = '12px monospace'; ctx.textAlign = 'right'; ctx.fillText('LB / RB  (Q / E)  page', x1 - 16, y0 + 24); ctx.textAlign = 'left';
    const ry = y0 + 66, step = 27, vx = x1 - 24;
    rows.forEach(function (i, n) {
      const r = ROWS[i], y = ry + n * step, v = settings[r.k], sel = i === lab.row;
      if (sel) { ctx.fillStyle = '#26345c'; ctx.fillRect(x0 + 10, y - 12, x1 - x0 - 20, 24); }
      ctx.fillStyle = sel ? '#ffd400' : '#eef2ff'; ctx.font = (sel ? 'bold ' : '') + '16px monospace'; ctx.textAlign = 'left'; ctx.fillText((sel ? '> ' : '  ') + (r.s || r.label), x0 + 20, y);
      const val = r.action === 'film' ? (lab.filmDir ? lab.filmDir.name.toUpperCase() + (lab.filmPerm === 'granted' ? '' : ' (PRESS ENTER)') : 'PICK: PRESS ENTER') : r.action ? (input.hasCustomMap() ? 'CUSTOM' : 'PRESS A') : typeof v === 'boolean' ? (v ? 'ON' : 'OFF') : r.k === 'scheme' ? v + '  ' + SCHEME_NAMES[v] : String(v).toUpperCase();
      ctx.textAlign = 'right'; ctx.fillStyle = sel ? '#ffd400' : '#9fe3b5'; ctx.fillText((sel && !r.action ? '< ' : '') + val + (sel && !r.action ? ' >' : ''), vx, y);
    });
    const hr = ROWS[lab.row], hy = y1 - 62; ctx.fillStyle = '#1c2742'; ctx.fillRect(x0 + 10, hy - 16, x1 - x0 - 20, 44);
    ctx.textAlign = 'left'; ctx.fillStyle = '#c9d4f0'; ctx.font = '13px monospace';
    const help = hr.action === 'film' ? hr.label : hr.action ? 'REMAP CONTROLLER: A / ENTER to redo the button map, LEFT to clear it' : hr.label, maxW = x1 - x0 - 40, words = help.split(' '), lines = ['']; words.forEach(function (wd) { const tl = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + wd : wd; if (ctx.measureText(tl).width > maxW && lines[lines.length - 1]) lines.push(wd); else lines[lines.length - 1] = tl; });
    lines.slice(0, 2).forEach(function (l, k) { ctx.fillText(l, x0 + 20, hy - 4 + k * 17); });
    ctx.fillStyle = '#7f8fb8'; ctx.font = '12px monospace'; ctx.fillText('UP / DOWN pick    LEFT / RIGHT change    START / B / ESC close (the play is paused)', x0 + 20, y1 - 14);
    ctx.textBaseline = 'alphabetic';
  }
  /* ---------- v0.8: the game bar and the game screens ---------- */
  function spotText(los) { return los <= 50 ? 'OWN ' + los : 'OPP ' + (100 - los); }
  function ord(n) { return ['', '1ST', '2ND', '3RD', '4TH'][n] || n + 'TH'; }
  function mmss(sec) { const t = Math.max(0, Math.ceil(sec - 1e-6)); return Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60); }
  function drawGameBar(st) {
    const g = lab.game, G = g.state, live = lab.stage === 'play' && st.phase === 'live', h0 = live ? g.hud(g.clockAt(st.t)) : g.hud();
    const dv = lab.stage === 'drive' && G.drive ? g.driveView(G.drive, driveK()) : null, sc = dv && !dv.done ? G.drive.before : G.score;
    const h = dv ? dv.hud : h0;
    ctx.fillStyle = 'rgba(8,12,24,.88)'; ctx.fillRect(0, 0, W, 34); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd400'; ctx.font = 'bold 16px monospace'; ctx.fillText((h.q > 4 ? 'OT' : 'Q' + h.q) + '  ' + mmss(h.sec), 12, 17);
    ctx.fillStyle = meT().lk.c; ctx.fillRect(124, 9, 14, 16); ctx.fillStyle = '#eef2ff'; ctx.font = 'bold 13px monospace'; ctx.fillText(meT().nm + ' ' + sc[0] + ' (YOU)', 144, 17); ctx.fillStyle = '#a9b9e6'; ctx.font = '9px monospace'; ctx.fillText(G.meHome ? 'HOME' : 'AWAY', 144, 30); ctx.fillStyle = '#eef2ff'; ctx.font = 'bold 13px monospace';
    ctx.fillStyle = cpuT().lk.c; ctx.fillRect(340, 9, 14, 16); ctx.fillStyle = '#eef2ff'; ctx.fillText(cpuT().nm + ' ' + sc[1] + ' (CPU)', 360, 17); ctx.fillStyle = '#a9b9e6'; ctx.font = '9px monospace'; ctx.fillText(G.meHome ? 'AWAY' : 'HOME', 360, 30);
    ctx.fillStyle = '#ffd400'; ctx.font = 'bold 14px monospace';
    const cpuBall = G.phase === 'drive' || G.phase === 'half' || G.phase === 'final' || G.phase === 'dcall';
    ctx.fillText(G.phase === 'final' ? 'FINAL' + (G.ot ? ' / OT' : '') : G.phase === 'half' ? 'HALFTIME' : G.phase === 'drive' || G.phase === 'dcall' ? 'CPU BALL' : G.phase === 'xp' ? 'TOUCHDOWN' : G.phase === 'two' ? 'TWO-POINT TRY' : ord(G.down) + ' & ' + (G.goal ? 'GOAL' : G.dist) + '   ' + spotText(G.los), 560, 17);
    ctx.textAlign = 'right'; ctx.fillStyle = '#a9b9e6'; ctx.font = '13px monospace';
    ctx.fillText(cpuBall ? '' : playLabel() + (settings.debug ? ' vs ' + (lab.sim && lab.sim.state.live ? lab.sim.state.defense : DEFENSE_NAMES[G.defIdx]) : ''), W - 12, 17);
  }
  function boxLines(b) {
    const r = b.rush;
    return ['PASSING     ' + b.cmp + '/' + b.att + '   ' + b.yds + ' YDS   ' + b.td + ' TD   ' + b.int + ' INT   ' + b.sacks + ' SACKED',
      'RUSHING     ' + r.att + ' CAR   ' + r.yds + ' YDS' + (r.att ? ' (AVG ' + (r.yds / r.att).toFixed(1) + ')' : '') + '   ' + r.td + ' TD   ' + r.fum + ' FUM LOST   LONG ' + r.long,
      '3RD DOWN    ' + b.third[0] + '/' + b.third[1] + '      4TH DOWN  ' + b.fourth[0] + '/' + b.fourth[1] + '      1ST DOWNS  ' + b.firsts,
      'PUNTS       ' + b.punts + (b.punts ? ' (AVG ' + Math.round(b.puntYds / b.punts) + ')' : '') + '      FIELD GOALS  ' + b.fg[0] + '/' + b.fg[1] + '      EXTRA POINTS  ' + b.xp[0] + '/' + b.xp[1],
      'PLAYS       ' + b.plays + '      2-POINT TRIES  ' + b.two[0] + '/' + b.two[1]];
  }
  function panel(x, y, w, h, title) {
    ctx.fillStyle = 'rgba(8,12,24,.96)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#ffd400'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 22px monospace'; ctx.fillText(title, x + w / 2, y + 28);
  }
  function btn(x, y, w, h, label, fn, on) {
    ctx.fillStyle = on === false ? '#121a33' : '#1b2a55'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = on === false ? '#4a5578' : '#ffd400'; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, w, h);
    ctx.fillStyle = on === false ? '#6d7aa0' : '#eef2ff'; ctx.font = '14px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w / 2, y + h / 2);
    if (on !== false) lab.hits.push({ x: x, y: y, w: w, h: h, fn: fn });
  }
  function drawGameOverlays() {
    const g = lab.game, G = g.state, pad = input.mode() === 'pad';
    if (lab.stage === 'banner' && lab.banner) {
      ctx.fillStyle = 'rgba(0,0,0,.62)'; ctx.fillRect(W / 2 - 250, 190, 500, 76);
      ctx.fillStyle = lab.banner.kind === 'good' ? '#4ee08a' : lab.banner.kind === 'bad' ? '#ff6b6b' : '#ffd400'; ctx.font = 'bold 30px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(lab.banner.text, W / 2, 228);
    } else if (lab.stage === 'drive' && G.drive) {
      const d = G.drive, v = g.driveView(d, driveK()), x0 = 80, y0 = 44, w = 800, h = 440;
      panel(x0, y0, w, h, 'OPPONENT DRIVE  -  ' + cpuT().nm + ' (CPU)');
      /* the field strip: their end zone on the right (they drive toward mine on the left), the ball marker at the spot */
      const fx = x0 + 40, fw = w - 80, fy = y0 + 56, fh = 34, ez = fw * 0.06, px = function (sp) { return fx + fw - ez - (fw - 2 * ez) * (Math.max(0, Math.min(100, sp)) / 100); };
      ctx.fillStyle = '#1f6b3a'; ctx.fillRect(fx, fy, fw, fh); ctx.fillStyle = meT().lk.c; ctx.fillRect(fx, fy, ez, fh); ctx.fillStyle = cpuT().lk.c; ctx.fillRect(fx + fw - ez, fy, ez, fh);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; for (let y = 10; y < 100; y += 10) { ctx.beginPath(); ctx.moveTo(px(y), fy); ctx.lineTo(px(y), fy + fh); ctx.stroke(); }
      ctx.strokeStyle = '#fff'; ctx.strokeRect(fx + .5, fy + .5, fw, fh);
      ctx.fillStyle = '#ffd400'; ctx.beginPath(); ctx.arc(px(v.spot), fy + fh / 2, 8, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.stroke();
      ctx.fillStyle = '#9ad0ee'; ctx.font = '11px monospace'; ctx.textAlign = 'left'; ctx.fillText('YOUR GOAL', fx + 2, fy + fh + 10); ctx.textAlign = 'right'; ctx.fillText('THEIR GOAL', fx + fw - 2, fy + fh + 10); ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd400'; ctx.font = 'bold 16px monospace'; ctx.fillText((v.hud.q > 4 ? 'OT' : 'Q' + v.hud.q) + '  ' + mmss(v.hud.sec) + '     ' + meT().nm + ' ' + (v.done ? G.score[0] : d.before[0]) + '   ' + cpuT().nm + ' ' + (v.done ? G.score[1] : d.before[1]), W / 2, fy + fh + 34);
      ctx.textAlign = 'left'; ctx.font = '14px monospace'; const L = v.lines.slice(-8);
      L.forEach(function (l, i) { ctx.fillStyle = i === L.length - 1 && !v.done ? '#ffffff' : '#a9b9e6'; ctx.fillText((v.k - L.length + i + 1 < 10 ? ' ' : '') + (v.k - L.length + i + 1) + '.  ' + l, x0 + 40, fy + fh + 66 + i * 22); });
      ctx.textAlign = 'center';
      if (d.dcLine) { ctx.fillStyle = '#ffd400'; ctx.font = 'bold 13px monospace'; ctx.fillText(d.dcLine, W / 2, fy + fh + 50); ctx.textAlign = 'left'; ctx.fillStyle = '#9ad0ee'; ctx.font = '11px monospace'; ctx.textAlign = 'center'; }
      if (v.done) {
        ctx.fillStyle = d.sub === 'td' || d.sub === 'fg' ? '#ff9b9b' : d.sub === 'cut' ? '#ffb020' : '#4ee08a'; ctx.font = 'bold 22px monospace'; ctx.fillText(d.banner.replace('OPPONENT DRIVE: ', ''), W / 2, y0 + h - 100);
        ctx.fillStyle = '#a9b9e6'; ctx.font = '14px monospace'; ctx.fillText(d.sub === 'td' ? 'THEY SCORE ' + d.pts + (d.pts === 7 ? ' (EXTRA POINT GOOD)' : d.pts === 6 && !G.ot ? ' (EXTRA POINT MISSED)' : '') : d.sub === 'fg' ? 'THEY SCORE 3' : d.sub === 'cut' ? (G.clock <= 0 ? 'THE GAME IS OVER' : 'THE HALF IS OVER') : 'YOUR BALL AT YOUR ' + d.next, W / 2, y0 + h - 76);
      } else { ctx.fillStyle = '#6d7aa0'; ctx.font = '13px monospace'; ctx.fillText('PLAY ' + v.k + ' OF ' + v.n, W / 2, y0 + h - 72); }
      btn(W / 2 - 130, y0 + h - 52, 260, 32, (pad ? '[A]' : '[ENTER]') + '  ' + (v.done ? 'CONTINUE' : 'SKIP'), driveSkip);
      ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; ctx.fillText('HOLD ANY CONTROLLER BUTTON TO SKIP', W / 2, y0 + h - 6);
    } else if (lab.stage === 'choice') {
      const ch = g.choices(), x0 = 190, y0 = 130, w = 580, h = 270, xp = G.phase === 'xp';
      panel(x0, y0, w, h, xp ? 'TOUCHDOWN!  AFTER THE TD' : ord(G.down) + ' & ' + (G.goal ? 'GOAL' : G.dist) + '   ' + spotText(G.los));
      const keys = pad ? ['X', 'Y', 'B'] : ['1', '2', '3'];
      ch.forEach(function (c, i) {
        const label = '[' + keys[i] + ']  ' + c.label + (c.k === 'fg' && !c.on ? '  (OUT OF RANGE)' : '');
        btn(x0 + 50, y0 + 62 + i * 62, w - 100, 48, label, function () { lab.game.act({ t: 'PICK', i: i }); if (lab.game.state.phase !== 'choice' && lab.game.state.phase !== 'xp') after(); }, c.on);
      });
      ctx.fillStyle = '#a9b9e6'; ctx.font = '12px monospace'; ctx.textAlign = 'center'; ctx.fillText(xp ? 'KICK = 1 POINT.   GO FOR 2 = ONE LIVE PLAY FROM THE 2.' : 'FIELD GOAL RANGE ' + PC_GAME.FG_MAX + ' YDS  (DISTANCE = 117 - YARD LINE)', x0 + w / 2, y0 + h - 14);
    } else if (lab.stage === 'half') {
      panel(110, 60, 740, 420, 'HALFTIME');
      ctx.fillStyle = '#eef2ff'; ctx.font = 'bold 22px monospace'; ctx.fillText(meT().nm + ' ' + G.score[0] + '   ' + cpuT().nm + ' ' + G.score[1], W / 2, 124);
      ctx.fillStyle = '#9ad0ee'; ctx.font = '14px monospace'; ctx.fillText('YOUR BOX SCORE', W / 2, 164);
      ctx.textAlign = 'left'; ctx.fillStyle = '#eef2ff'; boxLines(g.box).forEach(function (l, i) { ctx.fillText(l, 170, 198 + i * 26); });
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 16px monospace'; ctx.fillText('SECOND HALF KICKOFF: ' + (G.kick2 === 'me' ? meT().nm + ' (YOU)' : cpuT().nm + ' (CPU)'), W / 2, 330);
      btn(W / 2 - 150, 380, 300, 44, (pad ? '[A]' : '[ENTER]') + '  CONTINUE', function () { lab.game.act({ t: 'CONTINUE' }); after(); });
    } else if (lab.stage === 'final') {
      const w = G.score[0] > G.score[1] ? 'YOU WIN' : G.score[0] < G.score[1] ? 'YOU LOSE' : 'TIE GAME', wOt = G.ot ? w + '  (OVERTIME' + (G.otN > 1 ? ', ' + G.otN + ' PERIODS' : '') + (G.score[0] === G.score[1] ? ': NOBODY SCORED)' : ')') : w;
      panel(110, 40, 740, 470, 'FINAL');
      ctx.font = '12px monospace'; ctx.fillStyle = meT().lk.c; ctx.fillRect(250, 80, 12, 12); ctx.fillStyle = '#eef2ff'; ctx.textAlign = 'left'; ctx.fillText('YOU: ' + meT().nm, 268, 86); ctx.fillStyle = cpuT().lk.c; ctx.fillRect(520, 80, 12, 12); ctx.fillStyle = '#eef2ff'; ctx.fillText('CPU: ' + cpuT().nm, 538, 86); ctx.textAlign = 'center';
      ctx.fillStyle = '#eef2ff'; ctx.font = 'bold 30px monospace'; ctx.fillText(meT().nm + ' ' + G.score[0] + '   ' + cpuT().nm + ' ' + G.score[1], W / 2, 108);
      ctx.fillStyle = G.score[0] > G.score[1] ? '#4ee08a' : G.score[0] < G.score[1] ? '#ff6b6b' : '#ffd400'; ctx.font = 'bold 20px monospace'; ctx.fillText(wOt, W / 2, 142);
      ctx.fillStyle = '#9ad0ee'; ctx.font = '14px monospace'; ctx.fillText('YOUR BOX SCORE', W / 2, 176);
      ctx.textAlign = 'left'; ctx.fillStyle = '#eef2ff'; boxLines(g.box).forEach(function (l, i) { ctx.fillText(l, 170, 208 + i * 24); });
      ctx.textAlign = 'center'; ctx.fillStyle = '#a9b9e6'; ctx.font = '12px monospace'; ctx.fillText(G.playoff ? 'PLAYOFF GAME: NO TIES - SUDDEN DEATH GOES ON UNTIL SOMEONE SCORES' : G.score[0] === G.score[1] ? 'A TIE STANDS IN THE REGULAR SEASON AND IN AN EXHIBITION' : (g.ctx.kind === 'lg' ? 'LEAGUE GAME  SEASON ' + g.ctx.ssn + '  WK ' + g.ctx.wk : 'EXHIBITION - NOT A LEAGUE GAME'), W / 2, 300); ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; const js = JSON.stringify(g.result()); ctx.fillText('RESULT ' + js.slice(0, 120) + (js.length > 120 ? ' ...' : ''), W / 2, 322);
      ctx.fillStyle = '#4ee08a'; ctx.font = '13px monospace'; ctx.fillText(lab.copyMsg, W / 2, 344);
      const k = pad ? ['X', 'Y', 'A', 'B'] : ['1', '2', 'ENTER', '3'];
      btn(150, 362, 320, 40, '[' + k[0] + ']  COPY RESULT', doCopy); btn(490, 362, 320, 40, '[' + k[1] + ']  DOWNLOAD .json', doDownload);
      btn(150, 414, 320, 40, '[' + k[2] + ']  PLAY AGAIN (NEW SEED)', function () { newGame(); }); btn(490, 414, 320, 40, '[' + k[3] + ']  START SCREEN', toStart);
      ctx.fillStyle = '#6d7aa0'; ctx.font = '11px monospace'; ctx.textAlign = 'center'; ctx.fillText('seed ' + G.seed + '  difficulty ' + G.diff + '  quarter ' + G.qLen + ' s', W / 2, 482);
    }
  }
  function drawStart() {
    ctx.fillStyle = 'rgba(5,7,13,.96)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd400'; ctx.font = 'bold 40px monospace'; ctx.fillText('PIXEL PIGSKIN PC LAB', W / 2, 170);
    ctx.fillStyle = '#eef2ff'; ctx.font = '22px monospace'; ctx.fillText(settings.startIn === 'PLAYS' ? 'PRESS ANY BUTTON: TRAINING ROOM (PLAYS ONLY)' : 'PRESS ANY BUTTON: PICK TEAMS AND PLAY', W / 2, 250);
    ctx.fillStyle = '#a9b9e6'; ctx.font = '15px monospace';
    ctx.fillText('(browsers only see a controller after a button press)', W / 2, 282);
    ctx.fillText('or press any key to use the keyboard      ' + (settings.startIn === 'PLAYS' ? 'FULL GAME: SETTINGS > START IN' : 'P / Y = PRACTICE (one play, again and again)'), W / 2, 308);
    const stt = input.status(), warn = seesText(stt);
    ctx.fillStyle = input.padName() && stt.real ? '#4ee08a' : '#6d7aa0'; ctx.fillText(stt.real ? 'CONTROLLER: ' + input.padName() : 'no real controller seen yet', W / 2, 340);
    if (warn) { ctx.fillStyle = '#ff6b6b'; ctx.font = '12px monospace'; ctx.textAlign = 'left'; wrap(warn, 70, 362, 118, 15); ctx.textAlign = 'center'; }
    drawBtn(BTN.test, 'CONTROLLER TEST  (T)');
    ctx.fillStyle = '#6d7aa0'; ctx.font = '12px monospace'; ctx.textAlign = 'center'; ctx.fillText('v' + PC_VERSION + ' - a full game against the CPU: real league teams in, a league-shaped result out', W / 2, 500);
  }
  requestAnimationFrame(frame);
})();
