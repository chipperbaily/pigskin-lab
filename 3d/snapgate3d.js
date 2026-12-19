/* L3D 1.6 snap gate (3D page only; the lab's own files are not touched).
   Owner: "if they are not lined up yet, hitting A gets them lined up. don't just snap it if they are not lined up yet."
   While the players are still walking into the formation (V3D.walking()), a snap press does not reach the lab:
   - keyboard: Space (pass snap), X (run snap) and F (kick) are stopped here;
   - controller: every button reads as up for the lab, so A / X / Y can't snap;
   and the press hurries everyone to their spots (V3D.hurry(), about 0.35 s). The next press snaps as usual.
   A controller button pressed during the walk stays hidden from the lab until it is let go, so holding A doesn't snap the moment they arrive.
   During an instant replay, any controller button skips it and that press is used up (keys: replay3d.js does the same).
   Loaded before input.js so its listener runs first. */
(function () {
  const KEYS = { ' ': 1, x: 1, X: 1, f: 1, F: 1 };
  function replaying() { return typeof RP3D !== 'undefined' && RP3D.state && RP3D.state.on && RP3D.state.auto; }
  function busy() { return !replaying() && typeof V3D !== 'undefined' && V3D.walking && V3D.walking(); }
  function gate(e) {
    if (!KEYS[e.key] || !busy()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) V3D.hurry();
  }
  window.addEventListener('keydown', gate, true);

  /* controller: hide buttons from the lab while they walk in */
  if (!navigator.getGamepads) return;
  const real = navigator.getGamepads.bind(navigator), hidden = {};      /* hidden[pad index] = { button index: true } until released */
  const UP = { pressed: false, touched: false, value: 0 };
  navigator.getGamepads = function () {
    const l = real(), out = [], rp = replaying(), walk = rp || busy();
    for (let i = 0; i < l.length; i++) {
      const p = l[i]; if (!p) { out.push(p); continue; }
      const h = hidden[p.index] || (hidden[p.index] = {});
      let any = false;
      for (let b = 0; b < p.buttons.length; b++) {
        const down = p.buttons[b].pressed || p.buttons[b].value > 0.6;
        if (!down) { delete h[b]; continue; }
        if (walk && !h[b]) { h[b] = true; any = true; }
      }
      if (any) { if (rp) RP3D.close(true); else V3D.hurry(); }      /* a button pressed during an instant replay skips it (and is used up) */
      if (!Object.keys(h).length) { out.push(p); continue; }
      out.push({ id: p.id, index: p.index, connected: p.connected, mapping: p.mapping, timestamp: p.timestamp, axes: p.axes,
        buttons: Array.prototype.map.call(p.buttons, function (bt, b) { return h[b] ? UP : bt; }) });
    }
    return out;
  };
})();
