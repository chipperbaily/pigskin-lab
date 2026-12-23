/* refvid3d.js - L3D 1.24 (owner, Dec 19: the film study's "side-by-side review page"): a reference video beside a 3D replay.
   In a replay (O opens a film):
     V            open a video (any mp4, e.g. film\two minute drive.mp4), or drop one on the page
     K            play / pause the video on its own (before it is synced)
     , and .      step the video back / forward 1/15 s (Shift: 1 s), to find the snap
     S            sync: the video's current moment = the replay's current moment (put both on the snap first)
     U            unsync
     H            hide / show the video;  B  bigger / smaller
   Once synced the video follows the replay: its pause, its speed (UP / DOWN), its steps (LEFT / RIGHT) and R.
   Loaded before input.js, so its keys come first (the lab's own V = view is untouched outside a replay).
   The video stays on this computer; nothing is copied or saved. */
(function () {
  const RV = { el: null, box: null, lab: null, name: '', sync: null, big: false, hidden: false };
  function ui() {
    if (RV.box) return;
    RV.box = document.createElement('div');
    RV.box.style.cssText = 'position:fixed;right:8px;top:8px;width:38vw;z-index:20;background:#000;border:2px solid #9ab;display:none';
    RV.el = document.createElement('video'); RV.el.muted = true; RV.el.playsInline = true; RV.el.style.cssText = 'width:100%;display:block';
    RV.lab = document.createElement('div'); RV.lab.style.cssText = 'font:bold 11px monospace;color:#ffd400;background:rgba(5,7,13,.9);padding:2px 6px';
    RV.box.appendChild(RV.el); RV.box.appendChild(RV.lab); document.body.appendChild(RV.box);
  }
  function label() {
    if (!RV.lab) return; const t = RV.el.currentTime || 0;
    RV.lab.textContent = 'REF ' + RV.name + '  ' + t.toFixed(2) + ' s  ' + (RV.sync ? 'SYNCED (U unsync)' : 'S = sync here (both on the snap)  K play  , . step');
  }
  function load(file) {
    ui(); if (RV.el.src) URL.revokeObjectURL(RV.el.src);
    RV.el.src = URL.createObjectURL(file); RV.name = file.name.replace(/\.[^.]+$/, ''); RV.sync = null; RV.hidden = false; RV.box.style.display = 'block'; RV.el.pause(); label();
  }
  function pickVideo() { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'video/*'; inp.onchange = function () { if (inp.files && inp.files[0]) load(inp.files[0]); }; inp.click(); }
  window.addEventListener('drop', function (e) { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && /^video\//.test(f.type)) { e.preventDefault(); e.stopImmediatePropagation(); load(f); } }, true);
  function simT() { const R = typeof RP3D !== 'undefined' && RP3D.state; return R && R.sim ? R.sim.state.t : 0; }
  window.addEventListener('keydown', function (e) {
    if (typeof RP3D === 'undefined') return; const R = RP3D.state; if (!R || !R.on || R.auto) return; const k = e.key; let used = true;
    if (k === 'v' || k === 'V') pickVideo();
    else if (!RV.el || !RV.el.src) used = false;
    else if (k === 'k' || k === 'K') { if (!RV.sync) { if (RV.el.paused) RV.el.play(); else RV.el.pause(); } }
    else if (k === ',' || k === '<') { if (!RV.sync) { RV.el.pause(); RV.el.currentTime = Math.max(0, RV.el.currentTime - (e.shiftKey ? 1 : 1 / 15)); } }
    else if (k === '.' || k === '>') { if (!RV.sync) { RV.el.pause(); RV.el.currentTime = RV.el.currentTime + (e.shiftKey ? 1 : 1 / 15); } }
    else if (k === 's' || k === 'S') { RV.sync = { v: RV.el.currentTime, t: simT() }; }
    else if (k === 'u' || k === 'U') { RV.sync = null; RV.el.pause(); }
    else if (k === 'h' || k === 'H') { RV.hidden = !RV.hidden; RV.box.style.display = RV.hidden ? 'none' : 'block'; }
    else if (k === 'b' || k === 'B') { RV.big = !RV.big; RV.box.style.width = RV.big ? '58vw' : '38vw'; }
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); label(); }
  }, true);
  setInterval(function () {      /* the video follows the replay */
    if (typeof RP3D === 'undefined') return; const R = RP3D.state; if (!RV.el || !RV.el.src) return;
    if (!R || !R.on) { if (RV.box) RV.box.style.display = 'none'; RV.el.pause(); return; }
    if (!RV.hidden) RV.box.style.display = 'block';
    if (RV.sync) {
      const want = Math.max(0, RV.sync.v + (simT() - RV.sync.t));
      if (R.paused) { if (!RV.el.paused) RV.el.pause(); if (Math.abs(RV.el.currentTime - want) > 0.02) RV.el.currentTime = want; }
      else { RV.el.playbackRate = R.speed || 1; if (RV.el.paused) RV.el.play().catch(function () {}); if (Math.abs(RV.el.currentTime - want) > 0.15) RV.el.currentTime = want; }
    }
    label();
  }, 100);
  RV.load = load; window.REFV3D = RV;      /* load(file): for tests (a detached file input does not open a chooser headless) */
})();
