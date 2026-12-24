/* replay3d.js - L3D 0.98: the 3D REPLAY VIEWER for the lab's saved plays (film\*.json, lab v0.62+ SAVE PLAY).
   A film is a recipe: { film: { seed, config, teams, setup, n, acts }, result, note, ver, saved }. The viewer rebuilds the play the way
   tools\realism\film.js does (same seed, config, teams, setup; n steps with the saved actions) on its own sim, and the 3D page draws that
   sim instead of the lab's. Drawing only: the lab's own sim waits underneath, untouched.
   Keys (only while a replay is open; the lab doesn't see them):
     O = open a film (also: drag a film file onto the page)      SPACE = pause / play      LEFT / RIGHT = step back / forward (paused)
     UP / DOWN = speed (0.1x to 2x)      R = restart      C = camera: BEHIND, TV, ORBIT (ORBIT: drag the mouse to turn, wheel to zoom)
     ESC = close the replay and go back to the lab
   Loaded after view3d.js and before lab.js. */
const RP3D = (function () {
  const RP = { on: false, F: null, sim: null, i: 0, k: 0, acc: 0, speed: 0.5, paused: false, events: [], lastThrow: null, cam: 'BEHIND', orb: { yaw: -2.4, pitch: 0.42, dist: 22 }, name: '', endT: 0, lastOpt: null };
  const SPEEDS = [0.1, 0.25, 0.5, 1, 2];
  const src = { get events() { return RP.events; }, get lastThrow() { return RP.lastThrow; }, mode: 'practice', settings: function () { return window.__lab ? window.__lab.settings() : {}; } };

  function build() {
    const f = RP.F.film;
    RP.sim = createSim({ teams: f.teams, rng: mulberry32(f.seed), config: f.config });
    RP.sim.setup(f.setup); RP.i = 0; RP.k = 0; RP.acc = 0; RP.events = []; RP.lastThrow = null; RP.endT = 0;
  }
  function stepOne() {
    const f = RP.F.film; if (RP.i >= f.n) return false;
    RP.i++;
    const acts = RP.k < f.acts.length && f.acts[RP.k][0] === RP.i ? f.acts[RP.k++][1] : [];
    RP.sim.step(f.config.DT, acts);
    RP.sim.drainEvents().forEach(function (e) {
      RP.events.push(e); if (RP.events.length > 60) RP.events.shift();
      if (e.type === 'THROW') RP.lastThrow = { x: e.x, y: e.y, bullet: e.kind === 'bullet' };
    });
    return true;
  }
  function stepTo(n) { build(); while (RP.i < n && stepOne()) {} }      /* stepping back = rebuild and run forward (a play is under 1,500 steps) */

  function open(F, name) {
    if (F && F.setup && F.steps && window.__l3dPack) { if (__l3dPack.watch(F, name)) toast('PACK FILM: ' + (F.note || name || '')); return; }      /* L3D 1.39 (#385): a film from the lab's PACK mode plays back through the pack (labdoor3d.js) */
    if (!F || !F.film || !F.film.config || typeof createSim === 'undefined') { toast('NOT A FILM FILE: ' + (name || '')); return; }
    const S = window.__lab && window.__lab.settings && window.__lab.settings(); if (!RP.on && S) RP.view0 = S.camView;      /* put the lab's view back on close */
    RP.F = F; RP.name = name || ''; RP.on = true; RP.paused = false; build();
    if (typeof V3D !== 'undefined') V3D.setEvents(src);      /* 1.2: V3D is a top-level const, not on window (this never ran before) */
    if (name === 'INSTANT REPLAY') toast(F.note || name); else toast('REPLAY: ' + (name || '') + (F.note ? '   "' + (F.note.length > 60 ? F.note.slice(0, 58) + '…' : F.note) + '"' : ''));
  }
  function close(quiet) { const wasAuto = RP.auto; if (wasAuto && typeof V3D !== 'undefined' && V3D.noWalk) V3D.noWalk();      /* 1.6: after an instant replay the next play starts lined up */ RP.auto = false; RP.cf = null; RP.on = false; RP.sim = null; const S = window.__lab && window.__lab.settings && window.__lab.settings(); if (S && RP.view0) S.camView = RP.view0; if (typeof V3D !== 'undefined') { V3D.setEvents(null); V3D.camAt(null); } (quiet || wasAuto) ? 0 : toast('REPLAY CLOSED'); }
  /* 1.9 (owner: "can i watch it and then hit M while watching too"): M pauses, asks for a short note, and writes the moment into the film (marks: time, note, the
     players nearest the ball) with the page's recent slow frames; it saves over the same file in the lab's film folder, or to Downloads if there is no folder */
  async function mark() {
    RP.paused = true; const st = RP.sim.state, B = st.ball, bp = B.carrier !== null && B.carrier !== undefined ? st.players.find(function (p) { return p.id === B.carrier; }) || B : B;
    const near = st.players.map(function (p) { return { p: p, d: Math.hypot(p.x - bp.x, p.y - bp.y) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 3)
      .map(function (q) { return { id: q.p.id, no: typeof V3D !== 'undefined' && V3D.jersey ? V3D.jersey(q.p) : null, nm: q.p.nm || '', pos: q.p.pos, side: q.p.side, act: q.p.act, yd: +q.d.toFixed(1) }; });
    const note = window.prompt('MARK at t ' + st.t.toFixed(2) + ': what looks wrong? (optional)', '') ;
    if (note === null) return;
    RP.F.marks = RP.F.marks || []; RP.F.marks.push({ t: +st.t.toFixed(2), i: RP.i, note: note, near: near, cam: RP.cam });
    if (typeof V3D !== 'undefined' && V3D.perf) RP.F.perf = V3D.perf();
    const name = /\.json$/i.test(RP.name || '') ? RP.name : 'film-marked-' + Date.now() + '.json', text = JSON.stringify(RP.F), lab = window.__lab;
    try { const dir = lab && lab.filmDir; if (dir && (!dir.queryPermission || (await dir.queryPermission({ mode: 'readwrite' })) === 'granted' || (await dir.requestPermission({ mode: 'readwrite' })) === 'granted')) { const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(text); await w.close(); toast('MARKED t ' + st.t.toFixed(2) + ' (' + RP.F.marks.length + ' marks)  SAVED ' + name); return; } } catch (e) {}
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); toast('MARKED t ' + st.t.toFixed(2) + '  SAVED ' + name + ' TO DOWNLOADS'); } catch (e) { toast('MARK NOT SAVED: ' + e.message); }
  }
  function toast(m) { const lab = window.__lab; if (lab) { lab.toast = m; lab.toastT = 4; } }

  function readFile(file) {
    const r = new FileReader();
    r.onload = function () { try { open(JSON.parse(r.result), file.name); } catch (e) { toast('COULD NOT READ ' + file.name + ': ' + e.message); } };
    r.readAsText(file);
  }
  function pick() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = function () { if (inp.files && inp.files[0]) readFile(inp.files[0]); };
    inp.click();
  }
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) readFile(f); });

  /* keys: O opens any time; the rest only while a replay is open, and the lab never sees them */
  window.addEventListener('keydown', function (e) {
    const k = e.key;
    if (RP.on && RP.auto) { close(true); e.preventDefault(); e.stopImmediatePropagation(); return; }      /* 1.6: any key ends an instant replay, and that press is used up (it used to reach the lab, so Space also snapped the next play before anyone lined up) */
    if (k === 'F3' && !RP.on) { IR.on = !IR.on; try { localStorage.setItem('l3d.irp', IR.on ? '1' : '0'); } catch (e2) {} toast('INSTANT REPLAYS ' + (IR.on ? 'ON' : 'OFF')); e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!RP.on) { if (k === 'o' || k === 'O') { pick(); const lab = window.__lab; if (!(lab && lab.stage === 'start')) { e.preventDefault(); e.stopImmediatePropagation(); } } return; }      /* on the title screen the key also lets the lab leave it */
    let used = true;
    if (k === ' ') RP.paused = !RP.paused;
    else if (k === 'ArrowRight') { RP.paused = true; for (let i = 0; i < (e.shiftKey ? 15 : 1); i++) stepOne(); }
    else if (k === 'ArrowLeft') { RP.paused = true; stepTo(Math.max(0, RP.i - (e.shiftKey ? 15 : 1))); }
    else if (k === 'ArrowUp') { const j = SPEEDS.indexOf(RP.speed); RP.speed = SPEEDS[Math.min(SPEEDS.length - 1, j + 1)]; }
    else if (k === 'ArrowDown') { const j = SPEEDS.indexOf(RP.speed); RP.speed = SPEEDS[Math.max(0, j - 1)]; }
    else if (k === 'r' || k === 'R') { build(); RP.paused = false; }
    else if (k === 'c' || k === 'C') { RP.cam = RP.cam === 'BEHIND' ? 'TV' : RP.cam === 'TV' ? 'ORBIT' : 'BEHIND'; }
    else if (k === 'o' || k === 'O') pick();
    else if ((k === 'm' || k === 'M') && !RP.auto) mark();      /* 1.9 (owner): M while watching a replay marks this moment in the film */
    else if (k === 'Escape') close();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('keyup', function (e) { if (RP.on && !RP.auto && [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'r', 'R', 'c', 'C', 'o', 'O', 'm', 'M', 'Escape'].indexOf(e.key) >= 0) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  /* ORBIT camera: drag to turn, wheel to zoom */
  let drag = null;
  window.addEventListener('mousedown', function (e) { if (RP.on && RP.cam === 'ORBIT') { drag = { x: e.clientX, y: e.clientY }; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener('mousemove', function (e) { if (drag) { RP.orb.yaw -= (e.clientX - drag.x) * 0.008; RP.orb.pitch = Math.max(0.08, Math.min(1.45, RP.orb.pitch + (e.clientY - drag.y) * 0.006)); drag = { x: e.clientX, y: e.clientY }; } }, true);
  window.addEventListener('mouseup', function () { drag = null; }, true);
  window.addEventListener('wheel', function (e) { if (RP.on && RP.cam === 'ORBIT') { RP.orb.dist = Math.max(4, Math.min(70, RP.orb.dist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); } }, { passive: false, capture: true });

  let lastNow = 0;
  function advance() {
    const now = performance.now(), dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0; lastNow = now;
    if (RP.paused) return;
    const f = RP.F.film;
    if (RP.i >= f.n) { RP.endT += dt; if (RP.auto) { if (RP.endT > 1.2) close(true); return; } if (RP.endT > 3) build(); return; }      /* the end: hold 3 s, then play it again (an instant replay just ends) */
    RP.acc += dt * RP.speed;
    while (RP.acc >= f.config.DT && RP.i < f.n) { RP.acc -= f.config.DT; stepOne(); }
  }
  function camFor(st) {
    if (RP.cam !== 'ORBIT') { V3D.camAt(null); return; }
    const b = st.ball, c = b.state === 'carried' || b.state === 'held' ? (st.players.find(function (p) { return p.id === b.carrier; }) || b) : b;
    let fx = c.x, fy = c.y; const o = RP.orb, d = o.dist;
    if (RP.auto) { const now = performance.now(), dt = RP.cfT ? Math.min(0.1, (now - RP.cfT) / 1000) : 0; RP.cfT = now; if (!RP.cf) RP.cf = { x: fx, y: fy }; const k = Math.min(1, 3 * dt); RP.cf.x += (fx - RP.cf.x) * k; RP.cf.y += (fy - RP.cf.y) * k; fx = RP.cf.x; fy = RP.cf.y; o.yaw += dt * 0.14; }      /* 1.5: the instant replay's camera glides after the ball and drifts slowly round it */
    V3D.camAt({ x: fx + Math.cos(o.yaw) * Math.cos(o.pitch) * d, y: fy + Math.sin(o.yaw) * Math.cos(o.pitch) * d, z: Math.sin(o.pitch) * d + 1, lx: fx, ly: fy, lz: 1 });
  }
  function hud(ctx) {      /* 1.3: a small strip top left, under the lab's key line (at the bottom it covered the QB and the runner); the key help shows only while paused */
    const st = RP.sim.state, y = 104, res = RP.F.result && RP.F.result.play;
    const t1 = 'REPLAY ' + (RP.F.note ? '"' + (RP.F.note.length > 48 ? RP.F.note.slice(0, 46) + '…' : RP.F.note) + '"  ' : '') + (res ? res.concept + ' vs ' + res.defense + '  ' + res.outcome + (res.yds !== undefined ? ' ' + Math.round(res.yds) + ' YD' : '') : RP.name) + '   t ' + st.t.toFixed(2) + '  ' + (RP.paused ? 'PAUSED' : RP.speed + 'x') + '  ' + RP.cam;
    ctx.save(); ctx.font = 'bold 12px monospace'; const w = Math.max(ctx.measureText(t1).width, RP.paused ? 470 : 0) + 16;
    ctx.fillStyle = 'rgba(8,12,24,.62)'; ctx.fillRect(8, y - 10, w, RP.paused ? 34 : 20);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd36a'; ctx.fillText(t1, 16, y);
    if (RP.paused) { ctx.fillStyle = '#c9d6ff'; ctx.font = '11px monospace'; ctx.fillText('SPACE play  ←/→ step  ↑/↓ speed  M mark  R restart  C camera  O open  V ref video  ESC close', 16, y + 15); }
    ctx.restore();
  }

  /* draw the replay in place of the lab's play (the lab's HUD still draws over it) */
  const base = drawWorld;
  drawWorld = function (ctx, cam, state, opt) {
    RP.lastOpt = opt;
    if (!RP.on || !RP.sim) return base(ctx, cam, state, opt);
    advance();
    const st = RP.sim.state;
    camFor(st);
    const o = Object.assign({}, opt, { holding: null, aim: null, eyes: st.qb ? st.qb.look : null, showRoutes: st.phase === 'pre' ? opt.showRoutes : false,
      ring: RP.lastThrow ? { x: RP.lastThrow.x, y: RP.lastThrow.y, r: 1.2 } : null, fdX: st.los + 10 });
    base(ctx, cam, st, o);
    hud(ctx);
  };
  /* the camera choice for BEHIND / TV goes through the lab's own view setting, which the 3D page already follows */
  setInterval(function () { if (!RP.on || RP.cam === 'ORBIT') return; const S = window.__lab && window.__lab.settings && window.__lab.settings(); if (S) { const want = RP.cam === 'TV' ? 'side' : 'behind'; if (S.camView !== want) S.camView = want; } }, 100);
  /* 1.3: jump to a time (rebuild, run up to half a second before it, then play that half second so the poses settle) */
  function goto(t) { if (!RP.on) return; const f = RP.F.film, n = Math.max(0, Math.round((t - 0.5) / f.config.DT)); build(); while (RP.i < n && stepOne()) {} RP.speed = 1; RP.paused = false; setTimeout(function () { RP.paused = true; }, 500); }
  /* 1.5: INSTANT REPLAY. After a big play (a touchdown, a pick, a sack, a fumble lost, or 20+ yards) the last few seconds play again in slow
     motion from a camera that circles the ball, like TV. Any key ends it (Space still snaps the next play). F3 turns them off / on. */
  const IR = { on: true, stage: null, due: 0, F: null };
  try { IR.on = localStorage.getItem('l3d.irp') !== '0'; } catch (e) {}
  if (/[?&]phone=1/.test(location.search)) IR.on = /[?&]replays=1/.test(location.search);      /* L3D 1.16: no instant replays on the phone page (no key to skip them; &replays=1 turns them on) */
  function bigPlay(r) { if (!r) return null; const o = r.outcome || ''; if (/TOUCHDOWN/.test(o)) return 'TOUCHDOWN'; if (/INTERCEPT/.test(o)) return 'INTERCEPTION'; if (/SACK/.test(o)) return 'SACK'; if (/FUMBLE/.test(o) && !/KEPT/.test(o)) return 'FUMBLE'; if (typeof r.yds === 'number' && r.yds >= 20) return Math.round(r.yds) + ' YARDS'; return null; }
  setInterval(function () {
    const lab = window.__lab; if (!lab) return;
    if (lab.stage !== IR.stage) { IR.stage = lab.stage;
      if (lab.stage === 'result' && IR.on && !RP.on && lab.filmSim && lab.filmSim.pack && window.__l3dPack) { try { const r = lab.last && lab.last.play, why = bigPlay(r); if (why) { IR.F = { pack: lab.filmSim.film(), note: 'INSTANT REPLAY: ' + why }; IR.due = performance.now() + 1700; } } catch (e) {} }      /* 1.39: a pack play's instant replay goes through the pack */
      else if (lab.stage === 'result' && IR.on && !RP.on && lab.filmSim && lab.filmSim.film) { try { const r = lab.last && lab.last.play, why = bigPlay(r); if (why) { IR.F = { ver: typeof PC_VERSION !== 'undefined' ? PC_VERSION : '', note: 'INSTANT REPLAY: ' + why, film: JSON.parse(JSON.stringify(lab.filmSim.film())), result: lab.last }; IR.due = performance.now() + 1700; } } catch (e) {} } }
    if (IR.F && IR.due && performance.now() > IR.due) { const F = IR.F; IR.F = null; IR.due = 0;
      if (RP.on || !(lab.sim && (lab.sim.state.phase === 'pre' || lab.sim.state.phase === 'dead'))) return;      /* he already snapped the next one: skip it */
      if (F.pack) { __l3dPack.watch(F.pack, F.note.replace('INSTANT REPLAY: ', 'INSTANT REPLAY: '), { from: 3.6, speed: 0.5 }); return; }
      open(F, 'INSTANT REPLAY'); RP.auto = true; RP.cam = 'ORBIT'; RP.speed = 0.5; RP.orb = { yaw: (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 0.8), pitch: 0.32, dist: 15 };
      const f = F.film, start = Math.max(0, f.n - Math.round(3.6 / f.config.DT)); while (RP.i < start && stepOne()) {} }      /* the last 3.6 s of the play */
  }, 100);
  return { open: open, close: close, goto: goto, state: RP, ir: IR };
})();
