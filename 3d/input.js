/* input.js - the ONLY file that knows what a button or key is. Turns them into ACTIONS (for the sim) and UI intents (for the lab).
   poll(ctx) -> { actions:[{t:"SNAP"}|{t:"THROW",target,kind}], ui:[{t:"CONCEPT",d}|{t:"DEFENSE",d}|{t:"RESET"}|{t:"SETTINGS"}|{t:"ANY"}|{t:"NAV",dx,dy}|{t:"PICK",i}|{t:"OK"}|{t:"KICK"}|{t:"PRACTICE"}|{t:"PBACK"}|{t:"LOADFILE"}|{t:"DEFTEAMS"}] }
   v0.8 (the game): ctx.screen is set (and ctx.phase = 'screen') while a game screen is up (the 4th-down box, the drive banner, halftime, final). On a screen PICK i = X / Y / B (keys 1 / 2 / 3) and OK = A (Enter / Space);
   before the snap KICK = Y (key F: the late field goal); on the start screen PRACTICE = Y (key P).
   v0.9 (the run): before the snap RUN = pad X / key X (A / Space is still the pass snap). ctx.run is set while a run play is live: then the left stick (aimStick setting) or the ARROW keys STEER (a field direction,
   through ctx.aimDir so it follows the camera) and JUKE = pad A or RT / key Space or J; the throw schemes are not used on a run.
   v0.12 (the call sheet): ctx.sheet is set while it is up; pad / keys then give NAV{dx,dy,ok}, STAB{d} (LB / RB, Q / E) and SBACK (B / Escape / C). Before the snap pad B / key C = CALLSHEET.
   v0.11 (the pick screen): ctx.pick is set while it is up; keys / pad then give NAV{dx,dy,ok} (pad A = ok), PBACK (Backspace / pad B), LOADFILE (L / pad X), DEFTEAMS (D / pad Y).
   v0.16 / v0.17 (the cameras): the ISO view flips corner with key Z or a press of the right stick (R3) (UI CORNER). In the FREE view (ctx.freeView) poll() also returns out.cam = { orbX, orbY, panX, panY, wheel (canvas pixels / wheel units),
   yawRate, pitchRate (degrees per second), zoomRate (-1 in .. +1 out), mod (the pad camera modifier LT is held) } and UI CAM {c:'reset'|'follow'|'follow_on'|'preset', i}. Mouse: left-drag orbits, wheel zooms, right-drag pans, double click = FOLLOW.
   Keys: I J K L orbit, U O zoom, H FOLLOW / FIXED, R reset (Shift+R is still RESET PLAY), 7 8 9 presets. Pad: HOLD LT = camera mode: the RIGHT stick orbits, D-pad up / down zoom, no other button starts anything (a button already held still finishes),
   and the right stick is NOT the aim stick while LT is held; R3 resets. Everything in the cameras is "the picture follows the input": right = the scene turns right, down = the camera rises, up / U / wheel up = closer.
   ctx = { phase: 'pre'|'live'|'dead'|'start', settingsOpen: bool, settings: {...}, now: seconds } */

/* throw schemes are pluggable objects: onPress / onRelease / onStick / onFire return actions (arrays).
   ctx given to them: { phase, settings, now, dt, rt (right trigger 0..1), world } where world is a read-only view of the play the lab builds from sim.info:
   world.los, world.qb() -> {x,y}, world.lead(target, kind) -> auto-lead spot, world.clamp(x, y, kind, margin) -> spot inside field and QB range,
   world.ring(kind) -> catch ring radius, world.flight(x, y, kind) -> seconds.  view(now, ctx) -> what the renderer should draw for this scheme (or null).
   Scheme 1 = face buttons (tap bullet, hold lob). Scheme 2 = free aim (stick moves a ring). Scheme 3 = hybrid (button locks, stick adjusts, release throws). */
/* v0.28: scheme 1, lob or bullet. LOB BY = RT: hold RT when you let go of the receiver's button = lob, no RT = bullet. LOB BY = HOLD: the old rule (hold the button the lob hold time = lob). */
function s1Lob(ctx, dur) { return ctx.settings.lobBy === 'HOLD' ? dur >= ctx.settings.holdTime : (ctx.rt || 0) > PC_AIM.TRIGGER_LOB; }
/* v0.35 HOLD TO POWER: how long the receiver's button was held, 0..1 (CFG.QBM.POW_T); only when SETTINGS > HOLD TO POWER is ON */
function holdPow(ctx, dur) { if (!ctx.settings.holdPower) return undefined; const T = CFG.QBM.POW_T; return Math.max(0, Math.min(1, (dur - T[0]) / T[1])); }
function makeScheme1() {
  const held = {}, pump = {}; let pend = null; /* held: target -> press time; pend: a quick tap that waits for a second tap (v0.33 pump fake) */
  function fire(p) { return [{ t: 'THROW', target: p.target, kind: p.kind, power: p.power }]; }
  return {
    num: 1,
    name: '1: face buttons pick the receiver: button = bullet, RT + button = lob, double-tap = pump fake (LOB BY = HOLD: tap = bullet, hold = lob)',
    onPress: function (target, now, ctx) {
      if (ctx.phase !== 'live') return [];
      if (pend && pend.target === target && now - pend.t < PC_AIM.DBL_TAP) { pend = null; pump[target] = true; return [{ t: 'PUMP', target: target }]; }      /* v0.33: the second tap = pump fake */
      const out = pend ? fire(pend) : []; pend = null;      /* another receiver pressed: the waiting tap throws now */
      held[target] = now; out.push({ t: 'LOOK', target: target }); return out;
    },
    onRelease: function (target, now, ctx) {
      if (pump[target]) { delete pump[target]; delete held[target]; return []; }      /* the pump's own release: nothing (his eyes stay on that receiver) */
      if (held[target] === undefined) return [];       /* press began outside live play (e.g. the A that snapped) */
      const dur = now - held[target]; delete held[target];
      if (ctx.phase !== 'live') return [];
      const kind = s1Lob(ctx, dur) ? 'lob' : 'bullet';      /* v0.28: LOB BY = RT (default): RT held = lob, else a bullet; LOB BY = HOLD: the old tap = bullet, hold = lob */
      if (dur < PC_AIM.TAP_MAX) { pend = { target: target, t: now, kind: kind, power: holdPow(ctx, dur) }; return []; }      /* v0.33: a quick tap waits DBL_TAP for a second tap */
      return [{ t: 'THROW', target: target, kind: kind, power: holdPow(ctx, dur) }];
    },
    tick: function (now, ctx) { if (pend && (now - pend.t >= PC_AIM.DBL_TAP || ctx.phase !== 'live')) { const p = pend; pend = null; return ctx.phase === 'live' ? fire(p) : []; } return []; },
    onStick: function () { return []; },
    onFire: function () { return []; },
    view: function () { return null; },
    holding: function (now, ctx) { /* for drawing: which target is held and whether it has become a lob */
      for (const k in held) { const lob = s1Lob(ctx, now - held[k]); return { target: +k, lob: lob, bullet: !lob, t: now - held[k], power: holdPow(ctx, now - held[k]) }; }      /* v0.28: the tag shows LOB or BULLET */
      return null;
    },
    reset: function () { for (const k in held) delete held[k]; for (const k in pump) delete pump[k]; pend = null; },
  };
}

/* the ring spot after the gentle pull toward the nearest receiver's predicted catch spot (AIM ASSIST, scheme 2) */
function assistSpot(spot, kind, ctx) {
  const A = ctx.settings.aimAssist, w = ctx.world; let x = spot.x, y = spot.y;
  if (A > 0) {
    let bd = 1e9, bs = null;
    for (let i = 0; i < 5; i++) { const q = w.lead(i, kind); if (!q) continue; const d = Math.hypot(q.x - spot.x, q.y - spot.y); if (d < bd) { bd = d; bs = q; } }
    if (bs && bd < A) { const k = PC_AIM.ASSIST_PULL * (1 - bd / A); x += (bs.x - spot.x) * k; y += (bs.y - spot.y) * k; }
  }
  return w.clamp(x, y, kind, true);
}
function ringPair(world, kind, x, y, active) { const p = world.clamp(x, y, kind, true); return { x: p.x, y: p.y, r: world.ring(kind), kind: kind, active: active }; }

/* SCHEME 2: FREE AIM. CURSOR model: the left stick sets the SPEED of the aim ring (PC_AIM.CURSOR_SPEED x settings.aimSens yd/s at full stick), it stays where you leave it.
   Throw with RT or A: tap = bullet, hold longer than the lob hold time and release = lob. */
function makeScheme2() {
  let cur = null, fire = null;   /* cur = {x,y} raw ring spot; fire = {src, t0} while a throw button is down */
  function kindNow(now, ctx) { return fire && now - fire.t0 >= ctx.settings.holdTime ? 'lob' : 'bullet'; }
  function assisted(kind, ctx) { return assistSpot(cur, kind, ctx); }
  return {
    num: 2,
    name: '2: free aim - left stick moves the ring, RT or A throws (tap = bullet, hold = lob)',
    onPress: function () { return []; },
    onRelease: function () { return []; },
    onStick: function (sx, sy, ctx) {
      if (ctx.phase !== 'live') return [];
      const w = ctx.world;
      if (!cur) { const q = w.qb(); cur = { x: w.los - PC_AIM.START_BACK, y: q.y }; }
      const p = w.clamp(cur.x + sx * PC_AIM.CURSOR_SPEED * ctx.settings.aimSens * ctx.dt, cur.y + sy * PC_AIM.CURSOR_SPEED * ctx.settings.aimSens * ctx.dt, 'lob', true);
      cur.x = p.x; cur.y = p.y; return [];
    },
    onFire: function (src, down, now, ctx) {
      if (ctx.phase !== 'live' || !cur) { if (!down && fire && fire.src === src) fire = null; return []; }
      if (down) { if (!fire) fire = { src: src, t0: now }; return []; }
      if (!fire || fire.src !== src) return [];
      const kind = kindNow(now, ctx), p = assisted(kind, ctx); fire = null;
      return [{ t: 'THROW_AT', x: p.x, y: p.y, kind: kind, scheme: 2 }];
    },
    view: function (now, ctx) {
      if (!cur || ctx.phase !== 'live') return null;
      const w = ctx.world, kn = kindNow(now, ctx), q = w.qb(), pb = assisted('bullet', ctx), pl = assisted('lob', ctx);
      const act = kn === 'bullet' ? pb : pl;
      return { rings: [{ x: pl.x, y: pl.y, r: w.ring('lob'), kind: 'lob', active: kn === 'lob' }, { x: pb.x, y: pb.y, r: w.ring('bullet'), kind: 'bullet', active: kn === 'bullet' }],
        from: q, to: act, label: 'BULLET ' + w.flight(pb.x, pb.y, 'bullet').toFixed(2) + 's   LOB ' + w.flight(pl.x, pl.y, 'lob').toFixed(2) + 's' };
    },
    holding: function () { return null; },
    reset: function () { cur = null; fire = null; },
  };
}

/* SCHEME 3: HYBRID. A face button LOCKS the receiver (ring on his auto-lead spot); while it is held the left stick shifts the aim point
   (stick position = offset from the auto-lead, full stick = settings.hybridMax yards); RELEASE throws THROW_AT to that spot.
   RT pulled past half at release = LOB, otherwise BULLET. Stick untouched = exactly the spot scheme 1 would throw to. */
function makeScheme3() {
  let order = [], sx = 0, sy = 0, tx = 0, ty = 0, fresh = false, lastT = null, pend = null; const pt = {}, pump = {};     /* order = held targets, last = the locked one; v0.33: pt = press times, pend = a quick tap waiting for a second tap, pump = a held second tap */
  function kindOf(ctx) { return ctx.rt > PC_AIM.TRIGGER_LOB ? 'lob' : 'bullet'; }
  function fire(p, ctx) { const osx = sx, osy = sy; sx = p.sx || 0; sy = p.sy || 0; const q = spot(p.target, p.kind, ctx, p.power); sx = osx; sy = osy; return q ? [{ t: 'THROW_AT', x: q.x, y: q.y, kind: p.kind, scheme: 3, power: p.power }] : []; }
  function spot(target, kind, ctx, pw) {
    const s = ctx.world.lead(target, kind, pw); if (!s) return null;
    let ox = sx * ctx.settings.hybridMax, oy = sy * ctx.settings.hybridMax; const m = Math.hypot(ox, oy);
    if (m > ctx.settings.hybridMax) { ox *= ctx.settings.hybridMax / m; oy *= ctx.settings.hybridMax / m; }
    return { x: s.x + ox, y: s.y + oy };
  }
  return {
    num: 3,
    name: '3: hybrid - hold a button to lock the receiver, LT + left stick shifts the aim, release throws (RT held = lob), double-tap = pump fake; left stick moves the QB',
    onPress: function (target, now, ctx) {
      if (ctx.phase !== 'live') return [];
      if (pend && pend.target === target && now - pend.t < PC_AIM.DBL_TAP) { pend = null; pump[target] = true; return [{ t: 'PUMP', target: target }]; }      /* v0.33: the second tap = pump fake */
      const out = pend ? fire(pend, ctx) : []; pend = null;
      order = order.filter(function (t) { return t !== target; }); order.push(target); pt[target] = now; sx = 0; sy = 0; tx = 0; ty = 0;      /* a new lock starts with no adjustment */
      out.push({ t: 'LOOK', target: target }); return out;
    },
    onRelease: function (target, now, ctx) {
      if (pump[target]) { delete pump[target]; order = order.filter(function (t) { return t !== target; }); return []; }      /* the pump's own release: nothing (his eyes stay on that receiver) */
      const i = order.indexOf(target); if (i < 0) return [];
      const was = order[order.length - 1] === target; order.splice(i, 1);
      if (!was || ctx.phase !== 'live') return [];
      const kind = kindOf(ctx);
      const pw = holdPow(ctx, now - (pt[target] || now));
      if (now - (pt[target] || 0) < PC_AIM.TAP_MAX) { pend = { target: target, t: now, kind: kind, sx: sx, sy: sy, power: pw }; return []; }      /* v0.33: a quick tap waits DBL_TAP for a second tap */
      const p = spot(target, kind, ctx, pw); if (!p) return [];
      return [{ t: 'THROW_AT', x: p.x, y: p.y, kind: kind, scheme: 3, power: pw }];
    },
    tick: function (now, ctx) {
      const dt = lastT === null ? 0 : Math.max(0, Math.min(0.1, now - lastT)); lastT = now;      /* v0.39: the aim eases toward where the stick points (PC_AIM.HYB_RATE of full stick a second), so it is not twitchy */
      if (fresh) { const dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy), mv = PC_AIM.HYB_RATE * dt; if (d <= mv) { sx = tx; sy = ty; } else { sx += dx / d * mv; sy += dy / d * mv; } }
      fresh = false;
      if (pend && (now - pend.t >= PC_AIM.DBL_TAP || ctx.phase !== 'live')) { const p = pend; pend = null; return ctx.phase === 'live' ? fire(p, ctx) : []; } return []; },
    onStick: function (x, y) { tx = x; ty = y; fresh = true; return []; },      /* v0.39: eased in tick; v0.33: the input layer only sends the stick here while LT is held */
    onFire: function () { return []; },
    view: function (now, ctx) {
      if (!order.length || ctx.phase !== 'live') return null;
      const w = ctx.world, t = order[order.length - 1], kind = kindOf(ctx), pw = holdPow(ctx, now - (pt[t] || now)), p0 = spot(t, kind, ctx, pw); if (!p0) return null;
      const p = w.clamp(p0.x, p0.y, kind, true, pw), q = w.qb();
      return { rings: [{ x: p.x, y: p.y, r: w.ring(kind), kind: kind, active: true }], from: q, to: p,
        label: (kind === 'lob' ? 'LOB ' : 'BULLET ') + w.flight(p.x, p.y, kind, pw).toFixed(2) + 's' };
    },
    holding: function (now, ctx) { if (!order.length) return null; const t = order[order.length - 1]; return { target: t, lob: kindOf(ctx) === 'lob', bullet: kindOf(ctx) !== 'lob', t: now - (pt[t] || now), power: holdPow(ctx, now - (pt[t] || now)) }; },
    reset: function () { order = []; sx = 0; sy = 0; tx = 0; ty = 0; fresh = false; pend = null; for (const k in pump) delete pump[k]; },
  };
}

/* ---- gamepad mapping: logical control name -> source. source = {k:'b',i} button | {k:'a',i,d,b} axis past neutral b in direction d | {k:'v',i,v} hat axis at value v ---- */

const PAD_LOGICAL = ['A', 'B', 'X', 'Y', 'RB', 'LB', 'RT', 'START', 'BACK', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'LT', 'R3'];   /* v0.16: LT and R3 are the camera buttons (ISO corner flip, later the FREE camera) */
const PAD_TARGET_NAMES = ['X', 'Y', 'B', 'A', 'RB'];   /* target 0..4 = WR1, WR2, WR3, TE, RB */
const PAD_STEPS = [
  { n: 'A', label: 'SNAP / TE  (the A button)' }, { n: 'X', label: 'WR1  (the X button)' }, { n: 'Y', label: 'WR2  (the Y button)' },
  { n: 'B', label: 'WR3  (the B button; before the snap it opens the call sheet)' }, { n: 'RB', label: 'RB TARGET  (the RB button)' }, { n: 'START', label: 'START  (settings)' },
  { n: 'BACK', label: 'BACK  (reset play)' }, { n: 'LB', label: 'LEFT BUMPER  (change throw scheme)' }, { n: 'RT', label: 'RIGHT TRIGGER  (throw, schemes 2 and 3)', dpad: true }, { n: 'LEFT', label: 'D-PAD LEFT', dpad: true }, { n: 'RIGHT', label: 'D-PAD RIGHT', dpad: true },
  { n: 'UP', label: 'D-PAD UP', dpad: true }, { n: 'DOWN', label: 'D-PAD DOWN', dpad: true },
  { n: 'LT', label: 'LEFT TRIGGER  (camera modifier, FREE view)', dpad: true }, { n: 'R3', label: 'RIGHT STICK PRESS  (flip ISO corner / reset FREE camera)' },
];
function standardMap() { const m = {}; PAD_LOGICAL.forEach(function (n) { m[n] = { k: 'b', i: INPUT_MAP.pad[n] }; }); return m; }
function srcDown(pad, s) {
  if (s.k === 'b') { const b = pad.buttons[s.i]; return !!b && (b.pressed || b.value > 0.6); }
  const v = pad.axes[s.i]; if (v === undefined) return false;
  if (s.k === 'a') return (v - s.b) * s.d > 0.6;
  return Math.abs(v - s.v) < 0.12;
}
/* 0..1 how far a mapped control is pushed (a trigger's analogue value); buttons without an analogue value give 0 or 1 */
function srcValue(pad, s) {
  if (s.k === 'b') { const b = pad.buttons[s.i]; return !b ? 0 : (b.value > 0 ? b.value : (b.pressed ? 1 : 0)); }
  const v = pad.axes[s.i]; if (v === undefined) return 0;
  if (s.k === 'a') return Math.max(0, Math.min(1, (v - s.b) * s.d / (Math.abs(1 - s.b * s.d) || 1)));
  return Math.abs(v - s.v) < 0.12 ? 1 : 0;
}
function srcKey(s) { return s.k + s.i + (s.k === 'a' ? (s.d > 0 ? '+' : '-') : s.k === 'v' ? '@' + s.v.toFixed(2) : ''); }
function srcText(s) { return s.k === 'b' ? 'button ' + s.i : s.k === 'a' ? 'axis ' + s.i + (s.d > 0 ? ' +' : ' -') : 'hat axis ' + s.i + ' = ' + s.v.toFixed(2); }
function loadPadMaps() { try { return JSON.parse(localStorage.getItem(PADMAP_KEY)) || {}; } catch (e) { return {}; } }
function savePadMaps(m) { try { localStorage.setItem(PADMAP_KEY, JSON.stringify(m)); } catch (e) {} }

function createInput() {
  const schemes = { 1: makeScheme1(), 2: makeScheme2(), 3: makeScheme3() };
  let curScheme = schemes[1];
  const st = { padName: null, mode: 'key', prevName: {}, curName: {}, rawPrev: {}, pin: (function () { try { return localStorage.getItem(PADPICK_KEY) || null; } catch (e) { return null; } })(), axBase: {}, lastPress: {}, keyQ: [], maps: loadPadMaps(), remap: null, pad: null, val: {}, held: {}};
  function pads() {
    const l = (typeof navigator !== 'undefined' && navigator.getGamepads) ? navigator.getGamepads() : [], o = [];
    for (let i = 0; i < l.length; i++) if (l[i] && l[i].connected) o.push(l[i]);
    return o;
  }
  function rawKeys(p) {   /* every raw button / moved axis, whatever the layout */
    const o = {}, base = st.axBase[p.index] || (st.axBase[p.index] = Array.prototype.slice.call(p.axes));
    for (let i = 0; i < p.buttons.length; i++) { const b = p.buttons[i]; if (b.pressed || b.value > 0.6) o['b' + i] = 1; }
    for (let i = 0; i < p.axes.length; i++) if (Math.abs(p.axes[i] - base[i]) > 0.5) o['a' + i] = 1;
    return o;
  }
  function isJunk(id) { return /keychron|keyboard|mouse|trackpad|touchpad|touch pad/i.test(id || ''); }
  function pinPad(id) { st.pin = id; try { if (id) localStorage.setItem(PADPICK_KEY, id); else localStorage.removeItem(PADPICK_KEY); } catch (e) {} }
  function pick(now) {    /* state is tracked PER PAD (by getGamepads index); the pad with the most recent press wins; keyboard-like pads only as a last resort; a pinned pad (by id) beats both */
    const L = pads(); if (!L.length) return null;
    const fresh = {};
    L.forEach(function (p) {
      const k = rawKeys(p), prev = st.rawPrev[p.index] || {}; let nw = false;
      for (const x in k) if (!prev[x]) nw = true;
      st.rawPrev[p.index] = k; fresh[p.index] = nw; if (nw) st.lastPress[p.index] = now;
      const map = mapOf(p), cur = {}; PAD_LOGICAL.forEach(function (n) { cur[n] = srcDown(p, map[n]); }); st.val[p.index] = { RT: srcValue(p, map.RT) };
      st.prevName[p.index] = st.curName[p.index] || {}; st.curName[p.index] = cur;
    });
    let pool = L.filter(function (p) { return !isJunk(p.id); }); if (!pool.length) pool = L;
    let best = null;
    if (st.remap) best = L.filter(function (p) { return p.index === st.remap.index; })[0] || null;
    if (!best && st.pin) { const pp = L.filter(function (p) { return p.id === st.pin; }); if (pp.length) pool = pp; }
    if (!best) { let bt = -1; best = pool[0]; pool.forEach(function (p) { const t = st.lastPress[p.index] === undefined ? -1 : st.lastPress[p.index]; if (t > bt) { bt = t; best = p; } }); }
    return { pad: best, fresh: fresh[best.index], freshAll: L.filter(function (p) { return fresh[p.index]; }) };
  }
  function mapOf(pad) { return st.maps[pad.id] ? Object.assign(standardMap(), st.maps[pad.id]) : standardMap(); }
  function idle(pad, R) {
    for (let i = 0; i < pad.buttons.length; i++) { const b = pad.buttons[i]; if (b.pressed || b.value > 0.6) return false; }
    for (let i = 0; i < pad.axes.length; i++) if (Math.abs(pad.axes[i] - R.base[i]) > 0.3) return false;
    return true;
  }
  function detect(pad, R, dpad) {
    for (let i = 0; i < pad.buttons.length; i++) { const b = pad.buttons[i]; if (b.pressed || b.value > 0.6) return { k: 'b', i: i }; }
    if (dpad) for (let i = 0; i < pad.axes.length; i++) {
      const v = pad.axes[i], nb = R.base[i];
      if (Math.abs(v - nb) > 0.5) return Math.abs(nb) > 1.05 ? { k: 'v', i: i, v: v } : { k: 'a', i: i, d: v > nb ? 1 : -1, b: nb };
    }
    return null;
  }
  function advance(out) {
    const R = st.remap; R.i++; R.wait = true;
    if (R.i >= PAD_STEPS.length) { st.maps[R.padId] = R.map; savePadMaps(st.maps); st.remap = null; out.ui.push({ t: 'REMAP_END', ok: true }); }
  }
  function remapStep(pad, out) {
    const R = st.remap;
    if (R.wait) { if (idle(pad, R)) R.wait = false; return; }
    const step = PAD_STEPS[R.i], s = detect(pad, R, step.dpad); if (!s) return;
    const key = srcKey(s);
    for (const n in R.map) if (srcKey(R.map[n]) === key) { R.msg = 'ALREADY USED FOR ' + n + ' - PRESS ANOTHER'; R.wait = true; return; }
    R.map[step.n] = s; R.msg = ''; advance(out);
  }
  /* v0.17: the mouse for the FREE camera. Events only collect here; poll() hands them over when ctx.freeView is set and drops them otherwise. */
  const mouse = { down: -1, lx: 0, ly: 0, orbX: 0, orbY: 0, panX: 0, panY: 0, wheel: 0, dbl: 0 };
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('cv')) {
    const cvEl = document.getElementById('cv'), k = function () { const r = cvEl.getBoundingClientRect(); return r.width ? cvEl.width / r.width : 1; };
    cvEl.addEventListener('mousedown', function (e) { mouse.down = e.button; mouse.lx = e.clientX; mouse.ly = e.clientY; });
    window.addEventListener('mousemove', function (e) {
      if (mouse.down !== 0 && mouse.down !== 2) return; const kk = k(), dx = (e.clientX - mouse.lx) * kk, dy = (e.clientY - mouse.ly) * kk; mouse.lx = e.clientX; mouse.ly = e.clientY;
      if (mouse.down === 0) { mouse.orbX += dx; mouse.orbY += dy; } else { mouse.panX += dx; mouse.panY += dy; }
    });
    window.addEventListener('mouseup', function () { mouse.down = -1; });
    cvEl.addEventListener('wheel', function (e) { mouse.wheel += e.deltaY * (e.deltaMode === 1 ? 33 : 1); e.preventDefault(); }, { passive: false });
    cvEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cvEl.addEventListener('dblclick', function () { mouse.dbl++; });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', function (e) { st.held[e.key] = true; if (e.repeat) return; st.keyQ.push({ key: e.key, down: true, shift: e.shiftKey }); if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.key) >= 0) e.preventDefault(); });
    window.addEventListener('keyup', function (e) { st.held[e.key] = false; st.keyQ.push({ key: e.key, down: false, shift: e.shiftKey }); });
  }
  function dz(v, z) { return Math.abs(v) < z ? 0 : v; }
  function poll(ctx) {
    const out = { actions: [], ui: [] }, now = ctx.now, cm = { orbX: 0, orbY: 0, panX: 0, panY: 0, wheel: 0, yawRate: 0, pitchRate: 0, zoomRate: 0, mod: false };
    out.cam = cm;
    /* the scheme in use: the saved setting with a controller, scheme 1 with the keyboard (schemes 2 and 3 are controller only) */
    const want = st.mode === 'pad' ? (schemes[ctx.settings.scheme] || schemes[1]) : schemes[1];
    if (want !== curScheme) { curScheme.reset(); curScheme = want; }
    out.scheme = curScheme;
    /* ---- keyboard ---- */
    const q = st.keyQ; st.keyQ = [];
    q.forEach(function (e) {
      if (!e.down) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (st.remap) { if (k === 'Escape') { st.remap = null; out.ui.push({ t: 'REMAP_END', ok: false }); } else if (k === ' ' || k === 'Enter') { st.remap.msg = ''; advance(out); } return; }
      if (k === 't') { out.ui.push({ t: 'TEST' }); return; }
      if (ctx.view === 'test') {
        if (k === 'Escape') out.ui.push({ t: 'TEST' });
        else if (k === 'u') pinPad(null);
        else if (/^[0-9]$/.test(k)) { const pp = pads().filter(function (p) { return p.index === +k; })[0]; if (pp) pinPad(pp.id); }
        return;
      }
      if (ctx.phase === 'start' && k === 'p') { out.ui.push({ t: 'PRACTICE' }); if (st.mode !== 'pad') st.mode = 'key'; return; }
      out.ui.push({ t: 'ANY', src: 'key' });
      if (st.mode !== 'pad') st.mode = 'key';
      if (ctx.settingsOpen) {
        if (k === INPUT_MAP.keySettings) out.ui.push({ t: 'SETTINGS' });
        else out.ui.push({ t: 'NAV', ok: k === 'Enter', dx: k === INPUT_MAP.keyRight ? 1 : k === INPUT_MAP.keyLeft ? -1 : 0, dy: k === INPUT_MAP.keyDown ? 1 : k === INPUT_MAP.keyUp ? -1 : 0, tab: k === 'q' || k === 'Q' || k === 'PageUp' ? -1 : k === 'e' || k === 'E' || k === 'PageDown' ? 1 : 0 });      /* v0.47: Q / E or PAGE UP / DOWN change the settings page */
        return;
      }
      if (ctx.sheet || ctx.dcall) {      /* v0.12: the call sheet (v0.13 also the defense pick screen): arrows move, Enter / Space picks, Q / E (or left / right on the tab row) change the tab, Escape or C closes without changing */
        if (k === 'Escape' || k === 'c' || k === 'Backspace') out.ui.push({ t: 'SBACK' }); else if (k === 'q') out.ui.push({ t: 'STAB', d: -1 }); else if (k === 'e') out.ui.push({ t: 'STAB', d: 1 });
        else out.ui.push({ t: 'NAV', ok: k === 'Enter' || k === ' ', dx: k === INPUT_MAP.keyRight ? 1 : k === INPUT_MAP.keyLeft ? -1 : 0, dy: k === INPUT_MAP.keyDown ? 1 : k === INPUT_MAP.keyUp ? -1 : 0 });
      }
      else if (k === INPUT_MAP.keySettings) out.ui.push({ t: 'SETTINGS' });
      else if (ctx.pick) {      /* v0.11: the team / game pick screen: arrows move and change, Enter or Space = go, L = load a league file, D = default teams, Backspace = back */
        if (k === 'Backspace') out.ui.push({ t: 'PBACK' }); else if (k === 'l') out.ui.push({ t: 'LOADFILE' }); else if (k === 'd') out.ui.push({ t: 'DEFTEAMS' });
        else out.ui.push({ t: 'NAV', ok: k === 'Enter' || k === ' ', dx: k === INPUT_MAP.keyRight ? 1 : k === INPUT_MAP.keyLeft ? -1 : 0, dy: k === INPUT_MAP.keyDown ? 1 : k === INPUT_MAP.keyUp ? -1 : 0 });
      }
      else if (ctx.screen) { if (k === '1' || k === '2' || k === '3') out.ui.push({ t: 'PICK', i: +k - 1 }); else if (k === 'Enter' || k === INPUT_MAP.keySnap) out.ui.push({ t: 'OK' }); else if (k === 'v') out.ui.push({ t: 'VIEW' }); }
      else if (k === 'z' && ctx.settings.camView === 'iso') out.ui.push({ t: 'CORNER' });      /* v0.16: ISO: Z flips the corner */
      else if (ctx.freeView && (k === 'h' || k === '7' || k === '8' || k === '9' || (k === 'r' && !e.shift))) out.ui.push({ t: 'CAM', c: k === 'h' ? 'follow' : k === 'r' ? 'reset' : 'preset', i: k === 'h' || k === 'r' ? 0 : +k - 7 });      /* v0.17: FREE: H, R and 7 8 9 (Shift+R is still RESET PLAY) */
      else if (ctx.freeView && 'ijkluo'.indexOf(k) >= 0) { /* held keys are read after the key queue: I J K L orbit, U O zoom (J no longer jukes in this view; SPACE does) */ }
      else if (k === 'g') out.ui.push({ t: 'TAKEOVER' });      /* v0.19: AI OFFENSE: take over / give back (the lab turns a pad BACK press into the same thing while the AI is on) */
      else if (ctx.defense && ctx.phase === 'pre' && k === 'p') out.ui.push({ t: 'SPY' });      /* v1.04: PLAY DEFENSE: a QB spy on / off */
      else if (ctx.defense && ctx.phase === 'pre' && (k === 'q' || k === 'e')) out.ui.push({ t: 'DPICK', d: k === 'q' ? -1 : 1 });      /* v1.03 PLAY DEFENSE: change your man */
      else if (ctx.defense && ctx.phase === 'live' && k === INPUT_MAP.keySnap) out.actions.push({ t: 'DSWITCH' });      /* v1.03: jump to the man nearest the ball */
      else if (k === INPUT_MAP.keyReset) out.ui.push({ t: 'RESET' });
      else if (k === 'f' && ctx.phase === 'pre') out.ui.push({ t: 'KICK' });
      else if (k === 'x' && ctx.phase === 'pre') out.ui.push({ t: 'RUN' });
      else if (k === 'c' && ctx.phase === 'pre') out.ui.push({ t: 'CALLSHEET' });
      else if ((k === INPUT_MAP.keySnap || k === 'j') && ctx.phase === 'live' && ctx.run) out.actions.push({ t: 'JUKE' });
      else if (k === 'm' || k === 'M') out.ui.push({ t: 'FILM', note: true });
      else if (k === 'w' || k === 'W') out.ui.push({ t: 'WHY' });      /* v0.62: the WHY overlay on / off */      /* v0.62: SAVE PLAY with a note (and the first pick of the film folder) */
      else if (k === 'v') out.ui.push({ t: 'VIEW' });
      else if (k === INPUT_MAP.keySnap) { if (ctx.phase === 'pre') out.actions.push({ t: 'SNAP' }); }
      else if (!ctx.defense && (INPUT_MAP.keyTargets.indexOf(e.key) >= 0 || INPUT_MAP.keyTargets.indexOf(k) >= 0 || (e.shift && '!@#$%'.indexOf(e.key) >= 0))) {
        let i = INPUT_MAP.keyTargets.indexOf(k); if (i < 0) i = '!@#$%'.indexOf(e.key);
        if (ctx.phase === 'live') out.actions.push({ t: 'THROW', target: i, kind: e.shift ? 'lob' : 'bullet' });
        else if (ctx.phase === 'pre' && !e.shift) out.actions.push({ t: 'HOT', i: i });      /* v1.39: before the snap, a receiver's number changes his route (a hot route; SIM) */
      } else if (ctx.phase === 'pre' && !(ctx.defense && e.shift)) {      /* v1.05: in PLAY DEFENSE, SHIFT + arrows move your man instead */
        if (k === INPUT_MAP.keyLeft) out.ui.push({ t: 'CONCEPT', d: -1 });
        else if (k === INPUT_MAP.keyRight) out.ui.push({ t: 'CONCEPT', d: 1 });
        else if (k === INPUT_MAP.keyUp) out.ui.push({ t: 'DEFENSE', d: -1 });
        else if (k === INPUT_MAP.keyDown) out.ui.push({ t: 'DEFENSE', d: 1 });
      }
    });
    /* ---- gamepad ---- */
    let padSteer = null, padMove = null, padDef = null;
    const P = pick(now), pad = P && P.pad; st.pad = pad || null;
    if (pad) {
      st.padName = pad.id;
      const cur = st.curName[pad.index], prev = st.prevName[pad.index] || {};
      if (st.remap) { remapStep(pad, out); return out; }
      if (ctx.view === 'test') { const f = P.freshAll.filter(function (p) { return !isJunk(p.id); })[0]; if (f && f.id !== st.pin) pinPad(f.id); }   /* a button on a pad, in the test view, picks it */
      if (P.fresh) { st.mode = 'pad'; if (ctx.view !== 'test') out.ui.push({ t: 'ANY', src: 'pad' }); }
      if (ctx.view === 'test') return out;
      const modOn = !!(ctx.freeView && cur.LT && !ctx.settingsOpen);      /* v0.17: LT held in the FREE view = camera mode */
      const pressed = n => !modOn && cur[n] && !prev[n], released = n => !cur[n] && prev[n];
      if (ctx.settingsOpen) {
        if (pressed('START') || pressed('B')) out.ui.push({ t: 'SETTINGS' });
        const dx = pressed('RIGHT') ? 1 : pressed('LEFT') ? -1 : 0, dy = pressed('DOWN') ? 1 : pressed('UP') ? -1 : 0;
        if (dx || dy || pressed('A')) out.ui.push({ t: 'NAV', dx: dx, dy: dy, ok: pressed('A') });
        if (pressed('LB')) out.ui.push({ t: 'NAV', dx: 0, dy: 0, ok: false, tab: -1 }); if (pressed('RB')) out.ui.push({ t: 'NAV', dx: 0, dy: 0, ok: false, tab: 1 });      /* v0.47: LB / RB change the settings page */
      } else {
        if (pressed('START')) out.ui.push({ t: 'SETTINGS' });
        if (ctx.sheet || ctx.dcall) {      /* v0.12: the call sheet (v0.13: also the defense pick screen): D-pad or left stick moves (one step per push), A picks, B closes, LB / RB change the tab */
          let dx = pressed('RIGHT') ? 1 : pressed('LEFT') ? -1 : 0, dy = pressed('DOWN') ? 1 : pressed('UP') ? -1 : 0;
          const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0, sd = Math.abs(ax) > 0.6 && Math.abs(ax) >= Math.abs(ay) ? (ax > 0 ? 'r' : 'l') : Math.abs(ay) > 0.6 ? (ay > 0 ? 'd' : 'u') : '';
          if (sd && sd !== st.sheetDir) { if (sd === 'r') dx = 1; else if (sd === 'l') dx = -1; else if (sd === 'd') dy = 1; else dy = -1; }
          st.sheetDir = sd;
          if (dx || dy || pressed('A')) out.ui.push({ t: 'NAV', dx: dx, dy: dy, ok: pressed('A') });
          if (pressed('B')) out.ui.push({ t: 'SBACK' }); if (pressed('LB')) out.ui.push({ t: 'STAB', d: -1 }); if (pressed('RB')) out.ui.push({ t: 'STAB', d: 1 });
          return out;
        }
        if (ctx.pick) {
          const dx = pressed('RIGHT') ? 1 : pressed('LEFT') ? -1 : 0, dy = pressed('DOWN') ? 1 : pressed('UP') ? -1 : 0;
          if (dx || dy || pressed('A')) out.ui.push({ t: 'NAV', dx: dx, dy: dy, ok: pressed('A') });
          if (pressed('B')) out.ui.push({ t: 'PBACK' }); if (pressed('X')) out.ui.push({ t: 'LOADFILE' }); if (pressed('Y')) out.ui.push({ t: 'DEFTEAMS' });
          return out;
        }
        { const l3 = !!(pad.buttons[10] && pad.buttons[10].pressed); if (l3 && !st.l3) out.ui.push({ t: 'FILM' }); st.l3 = l3; }      /* v0.62: the left stick press (button 10) = SAVE PLAY */
        if (pressed('BACK')) out.ui.push({ t: 'RESET' });
        if (cur.R3 && !prev.R3) { if (ctx.settings.camView === 'iso') out.ui.push({ t: 'CORNER' }); else if (ctx.freeView) out.ui.push({ t: 'CAM', c: 'reset', i: 0 }); }      /* v0.16: ISO: the right stick press flips the corner; v0.17: FREE: it resets the camera */
        if (ctx.phase === 'start' && pressed('Y')) out.ui.push({ t: 'PRACTICE' });
        if (ctx.screen) { if (pressed('X')) out.ui.push({ t: 'PICK', i: 0 }); if (pressed('Y')) out.ui.push({ t: 'PICK', i: 1 }); if (pressed('B')) out.ui.push({ t: 'PICK', i: 2 }); if (pressed('A')) out.ui.push({ t: 'OK' }); if (pressed('RB')) out.ui.push({ t: 'VIEW' }); }
        const ltPre = !!cur.LT && !ctx.freeView && ctx.phase === 'pre';      /* v0.34: LT held before the snap: the receiver buttons pick where the eyes start */
        if (ltPre) PAD_TARGET_NAMES.forEach(function (n, target) { if (pressed(n)) out.ui.push({ t: 'EYES0', target: target }); });
        if (ctx.phase === 'pre' && !ctx.freeView) {      /* v0.35: the right stick before the snap points where the eyes start (one pick per push) */
          const rx = pad.axes[2] || 0, ry = pad.axes[3] || 0, rm = Math.hypot(rx, ry);
          if (rm > 0.6 && !st.rflick) { st.rflick = true; const v = ctx.aimDir ? ctx.aimDir(rx / rm, ry / rm) : { x: rx / rm, y: ry / rm }; out.ui.push({ t: 'EYESDIR', x: v.x, y: v.y }); }
          else if (rm < 0.3) st.rflick = false;
        }
        if (ctx.phase === 'pre' && !ltPre) {
          if (pressed('Y')) out.ui.push(ctx.defense ? { t: 'DPICK', d: -1 } : { t: 'KICK' });
          if (pressed('X')) out.ui.push(ctx.defense ? { t: 'DPICK', d: 1 } : { t: 'RUN' });
          if (pressed('B')) out.ui.push(ctx.defense ? { t: 'SPY' } : { t: 'CALLSHEET' });
          if (pressed('A')) out.actions.push({ t: 'SNAP' });
          if (pressed('LB')) out.ui.push({ t: 'SCHEME', d: 1 });
          if (pressed('RB')) out.ui.push({ t: 'VIEW' });
          if (pressed('LEFT')) out.ui.push({ t: 'CONCEPT', d: -1 });
          if (pressed('RIGHT')) out.ui.push({ t: 'CONCEPT', d: 1 });
          if (pressed('UP')) out.ui.push({ t: 'DEFENSE', d: -1 });
          if (pressed('DOWN')) out.ui.push({ t: 'DEFENSE', d: 1 });
        }
        const runLive = ctx.phase === 'live' && ctx.run;
        if (ctx.defense && ctx.phase === 'live' && pressed('A')) out.actions.push({ t: 'DSWITCH' });      /* v1.03 */
        if (runLive && (pressed('A') || pressed('RT'))) out.actions.push({ t: 'JUKE' });
        const sc = out.scheme, lt = !!cur.LT && !ctx.freeView, sctx = { phase: ctx.phase, settings: ctx.settings, now: now, dt: ctx.dt || 0, rt: (st.val[pad.index] || {}).RT || 0, world: ctx.world, lt: lt };
        const push = function (l) { l.forEach(function (a) { out.actions.push(a); }); };
        const noThrow = runLive || ctx.defense;      /* v1.10: in PLAY DEFENSE the face buttons don't load a throw (the AI is the QB) */
        if (!noThrow && (sc.num === 1 || sc.num === 3)) PAD_TARGET_NAMES.forEach(function (n, target) {
          if (pressed(n)) push(sc.onPress(target, now, sctx));
          if (released(n)) push(sc.onRelease(target, now, sctx));
        });
        if (!noThrow && sc.tick) push(sc.tick(now, sctx));      /* v0.33: a quick tap that waited for a pump's second tap throws now */
        if (!noThrow && sc.num === 2) ['RT', 'A'].forEach(function (n) {
          if (pressed(n)) push(sc.onFire(n, true, now, sctx));
          if (released(n)) push(sc.onFire(n, false, now, sctx));
        });
        /* left stick: radial dead zone, the rest of the travel rescaled to 0..1, then the curve */
        const si = ctx.settings.aimStick === 'right' ? 2 : 0, ax = pad.axes[si] || 0, ay = pad.axes[si + 1] || 0, mag = Math.hypot(ax, ay), dzv = Math.min(0.95, ctx.settings.deadzone);
        let sx = 0, sy = 0;
        if (mag > dzv && mag > 0) { let m = Math.min(1, (mag - dzv) / (1 - dzv)); if (ctx.settings.stickCurve !== 'linear') m = m * m; sx = ax / mag * m; sy = ay / mag * m; }
        if (modOn && si === 2) { sx = 0; sy = 0; }      /* v0.17: while LT is held the right stick belongs to the camera: it must not also aim or steer */
        if (ctx.aimDir) { const v = ctx.aimDir(sx, sy); sx = v.x; sy = v.y; }   /* the camera turns a screen direction into a field direction */
        if (ctx.freeView) {      /* v0.17: the camera: right stick orbits and D-pad up / down zoom while LT is held */
          cm.mod = modOn;
          if (modOn) {
            const bx = pad.axes[2] || 0, by = pad.axes[3] || 0, bm = Math.hypot(bx, by), bz = Math.min(0.95, ctx.settings.deadzone);
            if (bm > bz && bm > 0) { let m = Math.min(1, (bm - bz) / (1 - bz)); if (ctx.settings.stickCurve !== 'linear') m = m * m; cm.yawRate = bx / bm * m * PC_CAM2.ORBIT_RATE; cm.pitchRate = by / bm * m * PC_CAM2.PITCH_RATE; }
            cm.zoomRate = (cur.DOWN ? 1 : 0) - (cur.UP ? 1 : 0);
          }
        }
        if (ctx.phase === 'live' && ctx.qbBall && !runLive && si === 0 && !modOn && !(sc.holding && sc.holding(now, sctx))) {      /* v0.34: the right stick points the QB's eyes (when no receiver is locked) */
          const rx = pad.axes[2] || 0, ry = pad.axes[3] || 0, rm = Math.hypot(rx, ry);
          if (rm > 0.5) { const v = ctx.aimDir ? ctx.aimDir(rx / rm, ry / rm) : { x: rx / rm, y: ry / rm }; out.actions.push({ t: 'LOOKDIR', x: v.x, y: v.y }); }
        }
        padDef = { x: sx, y: sy };      /* v1.03: PLAY DEFENSE moves his man with the left stick */
        if (runLive) padSteer = { x: sx, y: sy };
        else if (sc.num === 2) push(sc.onStick(sx, sy, sctx));
        else if (sc.num === 3 && lt) push(sc.onStick(sx, sy, sctx));      /* v0.33: LT + left stick = adjust the throw */
        else padMove = { x: sx, y: sy };      /* v0.33: the left stick moves the QB */
      }
    } else if (st.padName && st.mode === 'pad') { st.padName = null; st.mode = 'key'; }
    if (ctx.freeView && !st.remap && ctx.view !== 'test') {      /* v0.17: held camera keys (read every poll, so a key held is a steady orbit) and the mouse */
      const H = function (c) { return !!(st.held[c] || st.held[c.toUpperCase()]); };
      cm.yawRate += ((H('l') ? 1 : 0) - (H('j') ? 1 : 0)) * PC_CAM2.KEY_ORBIT; cm.pitchRate += ((H('k') ? 1 : 0) - (H('i') ? 1 : 0)) * PC_CAM2.KEY_ORBIT; cm.zoomRate += (H('o') ? 1 : 0) - (H('u') ? 1 : 0);
      cm.orbX = mouse.orbX; cm.orbY = mouse.orbY; cm.panX = mouse.panX; cm.panY = mouse.panY; cm.wheel = mouse.wheel;
      if (mouse.dbl) out.ui.push({ t: 'CAM', c: 'follow_on', i: 0 });
    }
    mouse.orbX = mouse.orbY = mouse.panX = mouse.panY = mouse.wheel = 0; mouse.dbl = 0;
    if (ctx.phase === 'live' && !ctx.run && ctx.qbBall && !st.remap && ctx.view !== 'test' && !ctx.settingsOpen) {      /* v0.33: a pass play: one QBMOVE per poll (the pad stick, otherwise the arrow keys) */
      let v = padMove && (padMove.x || padMove.y) ? padMove : null;
      if (!v) { const kx = (st.held.ArrowRight ? 1 : 0) - (st.held.ArrowLeft ? 1 : 0), ky = (st.held.ArrowDown ? 1 : 0) - (st.held.ArrowUp ? 1 : 0); v = ctx.aimDir ? ctx.aimDir(kx, ky) : { x: kx, y: ky }; }
      out.actions.push({ t: 'QBMOVE', x: v.x, y: v.y });
    }
    if (ctx.defense && (ctx.phase === 'live' || ctx.phase === 'pre') && !st.remap && ctx.view !== 'test' && !ctx.settingsOpen) {      /* v1.03 PLAY DEFENSE: one DMOVE per poll, the pad stick if pushed, otherwise the arrow keys (v1.05: before the snap too, the keys only with SHIFT held: plain UP / DOWN change the call) */
      let v = padDef && (padDef.x || padDef.y) ? padDef : null;
      if (!v && ctx.phase === 'pre' && !(st.held.Shift)) v = { x: 0, y: 0 };
      if (!v) { const kx = (st.held.ArrowRight ? 1 : 0) - (st.held.ArrowLeft ? 1 : 0), ky = (st.held.ArrowDown ? 1 : 0) - (st.held.ArrowUp ? 1 : 0); v = ctx.aimDir ? ctx.aimDir(kx, ky) : { x: kx, y: ky }; }
      out.actions.push({ t: 'DMOVE', x: v.x, y: v.y });
    }
    if (ctx.phase === 'live' && ctx.run && !st.remap && ctx.view !== 'test' && !ctx.settingsOpen) {      /* a run: one STEER per poll, the pad stick if it is pushed, otherwise the arrow keys */
      let v = padSteer && (padSteer.x || padSteer.y) ? padSteer : null;
      if (!v) { const kx = (st.held.ArrowRight ? 1 : 0) - (st.held.ArrowLeft ? 1 : 0), ky = (st.held.ArrowDown ? 1 : 0) - (st.held.ArrowUp ? 1 : 0); v = ctx.aimDir ? ctx.aimDir(kx, ky) : { x: kx, y: ky }; }
      out.actions.push({ t: 'STEER', x: v.x, y: v.y });
    }
    return out;
  }
  return { poll: poll, state: st,
    get scheme() { return curScheme; },
    resetSchemes: function () { for (const k in schemes) schemes[k].reset(); },
    glyphs: function () { return st.mode === 'pad' ? INPUT_MAP.padGlyphs : INPUT_MAP.keyTargets; },
    padName: function () { return st.padName; }, mode: function () { return st.mode; },
    rt: function () { return st.pad ? ((st.val[st.pad.index] || {}).RT || 0) : 0; },
    /* controller test view: what every connected pad really reports right now */
    snapshot: function () {
      const L = pads(), act = st.pad ? st.pad.index : -1;
      return { active: act, pads: L.map(function (p) {
        const pr = []; for (let i = 0; i < p.buttons.length; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.6) pr.push(i);
        return { index: p.index, id: p.id, mapping: p.mapping, nButtons: p.buttons.length, pressed: pr, axes: Array.prototype.slice.call(p.axes), junk: isJunk(p.id), pinned: !!st.pin && p.id === st.pin };
      }) };
    },
    status: function () { const L = pads(); return { all: L.map(function (p) { return { index: p.index, id: p.id, junk: isJunk(p.id) }; }), real: L.filter(function (p) { return !isJunk(p.id); }).length, pin: st.pin }; },
    pin: pinPad,
    needsRemap: function () { return !!(st.pad && st.pad.mapping !== 'standard' && !st.maps[st.pad.id]); },
    hasCustomMap: function () { return !!(st.pad && st.maps[st.pad.id]); },
    clearMap: function () { if (st.pad) { delete st.maps[st.pad.id]; savePadMaps(st.maps); } },
    beginRemap: function () {
      if (!st.pad) return false;
      st.remap = { padId: st.pad.id, index: st.pad.index, i: 0, map: {}, base: Array.prototype.slice.call(st.pad.axes), wait: true, msg: '' }; return true;
    },
    cancelRemap: function () { st.remap = null; },
    remapState: function () { const R = st.remap; return R ? { i: R.i, total: PAD_STEPS.length, step: PAD_STEPS[R.i], msg: R.msg, wait: R.wait, padId: R.padId, done: Object.keys(R.map).map(function (n) { return n + ': ' + srcText(R.map[n]); }) } : null; },
  };
}
