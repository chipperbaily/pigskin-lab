/* labdoor3d.js - the lab page's half of the 3D view's one door (L3D 1.34; 1.39 for #385).
   LAB mode: view3d.js (V3D) reads window.__lab through V3D.source and draws as before.
   PACK mode (SETTINGS > GAME > PLAYS RUN ON = PACK, lab v1.72): the lab's snaps are played by the game's play pack (pack\engine.js). Then this page also loads the game's own
   3D view (pack\view-data.js, pack\view.js: PPNEW.view, the very files the game ships) and draws the pack's plays with it, on a second canvas over the lab's, with the lab's
   events, marks and 2D layer. So what the lab shows in PACK mode is what the game shows. The lab's own V3D draws everything else (LAB mode, replays, the phone page). */
(function () {
  const PK = { v: null, cv: null, on: false, loading: false, ready: false, err: null, plays: 0, lastSt: null, rep: null, engLoading: false };
  window.__l3dPack = PK;      /* test hook */
  V3D.source(function () { return window.__lab; });
  V3D.camOverride(function () { return PK.on && PK.v ? PK.v.cam() : null; });      /* touch and the stick aim through the camera that is drawing */
  /* PACK FILMS (1.39): a pack play's film (SAVE PLAY in PACK mode, or the instant replay of a big pack play) is played back here through the pack itself (the same setup,
     then every step as it was, PPNEW.play + step, as PPNEW.replay does) and drawn by the pack's view. Any key ends it (Space still snaps the next play). */
  PK.watch = function (F, name, o) { o = o || {}; if (!F || !F.setup || !F.steps) return false; PK.rep = { F: F, name: name || 'PACK FILM', from: o.from || 0, speed: o.speed || 1, p: null, list: null, i: 0, clock: 0, ev: [], t0: 0, end: 0, last: 0 }; return true; };
  function repStart(R) {
    const p = PPNEW.play(R.F.setup, R.F.opts || {}); if (!p || !p.supported) return false; R.p = p; R.list = [];
    R.F.steps.forEach(function (st) { for (let i = 0; i < st[0]; i++) R.list.push([st[1], st[2]]); });
    let tot = 0; R.list.forEach(function (x) { tot += x[0]; });
    if (R.from) { let t = 0; while (R.i < R.list.length && t < tot - R.from) { stepRep(R); t += R.list[R.i - 1][0]; } }
    R.last = performance.now(); return true;
  }
  function stepRep(R) { const x = R.list[R.i++]; const e = R.p.step(x[0], x[1] ? JSON.parse(JSON.stringify(x[1])) : []); if (e && e.length) R.ev = R.ev.concat(e); R.clock -= x[0]; }
  function repFrame(ctx) {
    const R = PK.rep, now = performance.now();
    if (!R.p && !repStart(R)) { PK.rep = null; return false; }
    R.clock += Math.min(0.1, (now - R.last) / 1000) * R.speed; R.last = now;
    while (R.i < R.list.length && R.clock >= R.list[R.i][0]) stepRep(R);
    if (R.i >= R.list.length) { if (!R.end) R.end = now + 1500; else if (now > R.end) { PK.rep = null; return false; } }
    PK.v.show(R.p.state, R.ev, {}); PK.v.draw();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.font = 'bold ' + Math.round(ctx.canvas.height / 34) + 'px monospace'; ctx.textAlign = 'center';
    const txt = 'REPLAY: ' + R.name + (R.speed !== 1 ? '  ' + R.speed + 'x' : '') + '   (ANY KEY ENDS IT)', y = ctx.canvas.height * 0.16;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; const w = ctx.measureText(txt).width + 24; ctx.fillRect(ctx.canvas.width / 2 - w / 2, y - ctx.canvas.height / 34, w, ctx.canvas.height / 34 * 1.5);
    ctx.fillStyle = '#ffd24a'; ctx.fillText(txt, ctx.canvas.width / 2, y); ctx.restore(); return true;
  }
  window.addEventListener('keydown', function () { if (PK.rep && PK.rep.p) PK.rep = null; }, true);
  function packPlaying(lab) { return !!(lab && lab.sim && lab.sim.pack && window.PPNEW && PPNEW.play) && !V3D.isPhone() && !(window.RP3D && RP3D.state && RP3D.state.on); }
  function add(src, ok, bad) { const sc = document.createElement('script'); sc.src = src + '?' + Date.now(); sc.onload = ok; sc.onerror = bad; document.head.appendChild(sc); }
  function load() {      /* after the engine pack: engine.js sets PPNEW outright, so the view goes in second */
    PK.loading = true; const fail = function () { PK.loading = false; PK.err = 'no pack\\view.js'; };
    add('pack/view-data.js', function () { add('pack/view.js', function () { PK.loading = false; }, fail); }, fail);
  }
  function make(ctx) {
    const gl = document.getElementById('gl'); if (!gl) { PK.err = 'no #gl'; return; }
    const c = gl.cloneNode(false); c.id = 'gl2'; c.style.visibility = 'hidden'; gl.parentNode.insertBefore(c, gl.nextSibling); PK.cv = c;
    const L = V3D.look(), lab = window.__lab, S = lab && lab.settings ? lab.settings() : {};
    PK.v = PPNEW.view(c, ctx.canvas, { teams: { off: TEAM_A, def: TEAM_B }, quality: L.quality, shadows: L.shadows, flip: L.flip, coast: false, cam: S.camView === 'side' ? 'side' : 'behind' });
    PK.v.prepare().then(function () { PK.ready = true; }, function (e) { PK.err = e.message; });
  }
  function activate(on) {
    if (PK.on === on) return; PK.on = on;
    const gl = document.getElementById('gl'); if (gl) gl.style.visibility = on ? 'hidden' : '';
    if (PK.cv) PK.cv.style.visibility = on ? '' : 'hidden'; if (PK.v) PK.v.pause(!on);
  }
  drawWorld = function (ctx, cam, state, opt) {
    const lab = window.__lab;
    if (PK.rep && !(window.PPNEW && PPNEW.play)) { if (!PK.engLoading) { PK.engLoading = true; add('pack/engine.js', function () { PK.engLoading = false; }, function () { PK.engLoading = false; PK.rep = null; PK.err = 'no pack\\engine.js'; }); } }
    const want = PK.rep ? !!(window.PPNEW && PPNEW.play) && !V3D.isPhone() : packPlaying(lab);
    if (!PK.err && want) {
      if (!PPNEW.view) { if (!PK.loading) load(); }
      else { if (!PK.v) make(ctx);
        if (PK.ready) { activate(true); const S = lab.settings(), L = V3D.look();
          PK.v.camera(S.camView === 'side' ? 'side' : 'behind'); if (PK.v.flipped() !== L.flip) PK.v.flip(L.flip);
          if (PK.rep && repFrame(ctx)) return;
          if (!packPlaying(lab)) { activate(false); V3D.draw(ctx, cam, state, opt); return; }
          if (state !== PK.lastSt) { PK.lastSt = state; PK.plays++; }
          PK.v.show(state, lab.events || [], opt || {}); PK.v.draw(); return; } }
    }
    activate(false); V3D.draw(ctx, cam, state, opt);      /* the one drawing call the lab makes for the world, now in 3D */
  };
})();
