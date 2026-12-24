/* sound3d.js - L3D 1.5: sound for the 3D page (lab3d.html).
   The recorded clips are the phone app's own (src/snd-data.js -> sound3d-data.js: crowd loops, cheer, groan, roar, whistle, 3 pad cracks, 3 thuds, catch slap; all CC0).
   Everything else is made here in Web Audio. Sound only: it reads the play's events and state, never changes them.
   The snap: the game can't know when you'll press it, so nothing counts down to it. Before the snap the QB calls out things that lead nowhere
   (the browser's own speech voice, if it has one), and "HUT" plus the line's pads fire on the press itself.
   F4: sound 100 / 60 / 30 / OFF (saved). */
const SND3D = (function () {
  'use strict';
  const K = { VOL_KEY: 'l3d.sound', STEPS: [100, 60, 30, 0],
    MASTER: 0.9, CROWD_BASE: 0.05, CROWD_SWELL: 0.13, CROWD_PRE: 0.035, CHEER: 0.2, GROAN: 0.18, ROAR: 0.28, WHISTLE: 0.1, WHISTLE_DELAY: 0.18,
    BIG: 0.34, THUD: 0.26, SLAP: 0.3, WHOOSH: 0.05, HUT: 0.16, ECHO: 0.16, PAN: 0.55,
    CALL_FIRST: 1.1, CALL_GAP: [2.4, 4.2], CALL_MAX: 3, VOICE_VOL: 0.55 };
  let AC = null, out = null, fx = null, crowd = null, echoIn = null, ready = false, decoded = false, nb = null, ns = 2463534242;
  const buf = {};
  let vol = 100; try { const v = localStorage.getItem(K.VOL_KEY); if (v !== null && !isNaN(+v)) vol = +v; } catch (e) {}
  const rnd = function () { let x = ns; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; ns = x >>> 0; return ns / 4294967296; };      /* its own noise: never the game's numbers */

  function wake() {
    try {
      if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = new C(); build(); }
      if (AC.state === 'suspended' && AC.resume) AC.resume();
    } catch (e) {}
  }
  function build() {
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 4; comp.connect(AC.destination);
    out = AC.createGain(); out.gain.value = K.MASTER * vol / 100; out.connect(comp);
    fx = AC.createGain(); fx.connect(out); crowd = AC.createGain(); crowd.connect(out);
    const cv = AC.createConvolver(), n = Math.floor(AC.sampleRate * 0.7), ir = AC.createBuffer(2, n, AC.sampleRate);      /* a short stadium echo, made in code */
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3); }
    cv.buffer = ir; echoIn = AC.createGain(); echoIn.gain.value = K.ECHO; echoIn.connect(cv); cv.connect(out);
    ready = true; decode();
  }
  function decode() {
    if (decoded || typeof SND3D_DATA === 'undefined') return; decoded = true;
    Object.keys(SND3D_DATA).forEach(function (k) {
      try { const bin = atob(SND3D_DATA[k]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        AC.decodeAudioData(u.buffer, function (b) { buf[k] = b; }, function () {}); } catch (e) {}
    });
  }
  const on = function () { return ready && vol > 0 && AC && AC.state === 'running'; };
  function dest(pan, echo, bus) {
    let d = bus === 'c' ? crowd : fx;
    if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(d); d = p; }
    if (echo) { const g = AC.createGain(); g.connect(d); g.connect(echoIn); d = g; }
    return d;
  }
  function clip(k, v, o) {
    o = o || {}; const b = buf[k]; if (!b || !on()) return false;
    try { const s = AC.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.rate || 1) * (1 + (rnd() - 0.5) * 0.08);
      const g = AC.createGain(), t = AC.currentTime + (o.at || 0); g.gain.value = v * (1 + (rnd() - 0.5) * 0.16);
      if (o.dur) { g.gain.setValueAtTime(g.gain.value, t + o.dur - 0.06); g.gain.linearRampToValueAtTime(0, t + o.dur); }
      s.connect(g); g.connect(dest(o.pan, o.echo, o.bus)); s.start(t); if (o.dur) s.stop(t + o.dur + 0.02); return true; } catch (e) { return false; }
  }
  function noiseBuf() { if (nb) return nb; const n = AC.sampleRate * 2; nb = AC.createBuffer(1, n, AC.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1; return nb; }
  function noise(v, dur, type, f0, f1, o) {
    o = o || {}; if (!on()) return;
    try { const s = AC.createBufferSource(); s.buffer = noiseBuf(); s.loop = true; const f = AC.createBiquadFilter(); f.type = type; f.Q.value = o.q || 1.2;
      const t = AC.currentTime + (o.at || 0); f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + Math.min(0.03, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest(o.pan, o.echo, o.bus)); s.start(t, rnd()); s.stop(t + dur + 0.05); } catch (e) {}
  }
  /* the HUT: a short barked syllable (a voiced buzz through two vowel formants plus a breath), on the snap itself */
  function hut(at) {
    if (!on()) return;
    try { const t = AC.currentTime + (at || 0), o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(132 + rnd() * 14, t); o.frequency.exponentialRampToValueAtTime(96, t + 0.16);
      const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(K.HUT, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      const d = dest(0, 1); [[640, 6], [1190, 8]].forEach(function (fq) { const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq[0]; f.Q.value = fq[1]; o.connect(f); f.connect(g); });
      g.connect(d); o.start(t); o.stop(t + 0.2);
      noise(K.HUT * 0.6, 0.05, 'highpass', 2200, 0, { at: at, echo: 1 }); } catch (e) {}
  }
  /* before the snap: the QB's calls, in the browser's own voice (nothing if it has none). They lead nowhere, so the snap can come at any time. */
  const CALLS = ['Blue forty-two', 'Set', 'Red eighty', 'Omaha', 'Check, check', 'Blue fourteen', 'Kill, kill', 'Green nineteen', 'Mike is fifty-four'];
  function call() {
    try { if (!on() || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(CALLS[Math.floor(rnd() * CALLS.length)]);
      u.rate = 1.25; u.pitch = 0.7; u.volume = K.VOICE_VOL * vol / 100; window.speechSynthesis.speak(u); } catch (e) {}
  }
  function hush() { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {} }

  /* the crowd bed: the phone app's loops, layered, its level following the play */
  let bed = null, bedG = null, lvl = 0;
  function bedStart() {
    if (bed || !on() || !buf.crowd) return;
    try { bedG = AC.createGain(); bedG.gain.value = 0.0001; bedG.connect(dest(0, 0, 'c'));
      bed = []; ['crowd', 'crowd2'].forEach(function (k, i) { if (!buf[k]) return; const s = AC.createBufferSource(); s.buffer = buf[k]; s.loop = true; const g = AC.createGain(); g.gain.value = i ? 0.72 : 1; s.connect(g); g.connect(bedG); s.start(0, rnd() * buf[k].duration); bed.push(s); }); } catch (e) {}
  }
  function bedLevel(v) { if (!bedG) return; lvl = v; try { bedG.gain.setTargetAtTime(Math.max(0.0001, v), AC.currentTime, 0.35); } catch (e) {} }

  /* where the sound is: left / right on screen */
  function panAt(x, y) {
    try { if (typeof V3D === 'undefined' || !window.THREE) return 0; const c = V3D.camera(); if (!c) return 0; const v = new THREE.Vector3(x, -y, 1).project(c); return Math.max(-1, Math.min(1, v.x)) * K.PAN; } catch (e) { return 0; }
  }
  /* ---- watching the play ---- */
  let lastState = null, seen = 0, preT = 0, calls = 0, nextCall = 0, outDone = false, lastT = performance.now(), deadAt = 0;
  function src() {
    try { if (typeof RP3D !== 'undefined' && RP3D.state && RP3D.state.on && RP3D.state.sim) return { st: RP3D.state.sim.state, ev: RP3D.state.events || [], rp: true, speed: RP3D.state.speed || 1, paused: RP3D.state.paused }; } catch (e) {}
    const L = window.__lab; if (!L || !L.sim) return null; return { st: L.sim.state, ev: L.events || [], rp: false, speed: 1, paused: false, lab: L };
  }
  function byId(st, id) { for (let i = 0; i < st.players.length; i++) if (st.players[i].id === id) return st.players[i]; return null; }
  function onEvent(e, s) {
    const st = s.st, p = function (id) { const q = id !== undefined && id !== null ? byId(st, id) : null; return q ? panAt(q.x, q.y) : panAt(st.ball.x, st.ball.y); };
    switch (e.type) {
      case 'SNAP': hush(); hut(0); for (let i = 0; i < 3; i++) clip('thud' + i, K.THUD * 0.35, { at: 0.12 + i * 0.05 + rnd() * 0.05, pan: (i - 1) * 0.25, rate: 1.15 }); break;      /* HUT on the press, then the line's pads */
      case 'THROW': { const d = Math.hypot((e.x || st.ball.x) - st.ball.x, (e.y || st.ball.y) - st.ball.y); noise(K.WHOOSH * (d > 25 ? 1.4 : 1), 0.45, 'bandpass', 900, 2600, { at: 0.18, q: 2, pan: p(null) }); break; }
      case 'CATCH': clip('slap', K.SLAP, { pan: p(e.by || e.target || e.receiver) }); break;
      case 'INTERCEPTION': clip('slap', K.SLAP, { pan: p(null) }); clip('groan', K.GROAN, { bus: 'c', echo: 1, at: 0.15 }); break;
      case 'CONTACT': { const a = e.angle, pan = p(e.runner); if (a === 'head-on') clip('big' + Math.floor(rnd() * 3), K.BIG, { pan: pan }); else clip('thud' + Math.floor(rnd() * 3), K.THUD * (a === 'side' ? 1 : 0.8), { pan: pan }); break; }
      case 'SACK': case 'QB_HIT': clip('big' + Math.floor(rnd() * 3), K.BIG, { pan: p(null) }); if (e.type === 'SACK') clip('groan', K.GROAN, { bus: 'c', echo: 1, at: 0.2 }); break;
      case 'TRIPPED': clip('thud' + Math.floor(rnd() * 3), K.THUD, { pan: p(e.runner) }); break;
      case 'MISSED_TACKLE': clip('cheer', K.CHEER * 0.55, { bus: 'c', echo: 1, dur: 1.1, rate: 1.05 }); break;      /* the crowd's 'ooh' as he slips it */
      case 'BATTED': clip('thud' + Math.floor(rnd() * 3), K.THUD * 0.5, { rate: 1.4 }); break;
      case 'INCOMPLETE': if (e.why === 'BROKEN_UP' || e.why === 'TIPPED') clip('thud' + Math.floor(rnd() * 3), K.THUD * 0.55, { rate: 1.3, pan: p(e.by) }); clip('groan', K.GROAN * 0.45, { bus: 'c', echo: 1, at: 0.25, dur: 1.2 }); break;
      case 'FUMBLE': case 'FUMBLE_KEPT': clip('big' + Math.floor(rnd() * 3), K.BIG, { pan: p(e.runner) }); clip('cheer', K.CHEER * 0.7, { bus: 'c', echo: 1, at: 0.2, dur: 1.4 }); break;
      case 'WHISTLE': clip('whistle', K.WHISTLE, { at: K.WHISTLE_DELAY, echo: 1, dur: 0.42 }); break;
    }
  }
  function onEnd(s) {      /* how the crowd takes the result */
    const st = s.st, o = st.outcome || '', b = st.ball, car = b.carrier !== null && b.carrier !== undefined ? byId(st, b.carrier) : null;
    const td = /TOUCHDOWN/.test(o) || (car && typeof CFG !== 'undefined' && car.x >= CFG.GOAL_X) || (car && car.x >= 110);
    const p6 = car && car.side === 'def' && /INTERCEPT/.test(o) && car.x <= (typeof CFG !== 'undefined' && CFG.GOAL_X && CFG.FIELD_LEN ? CFG.FIELD_LEN - CFG.GOAL_X : 10) + 0.05;      /* L3D 1.33 (lab v1.53): a pick-six gets the touchdown roar */
    if (p6) { clip('roar', K.ROAR, { bus: 'c', echo: 1, at: 0.2 }); return; }
    let yds = 0; try { const r = s.rp ? RP3D.state.F.result && RP3D.state.F.result.play : (s.lab && s.lab.last && s.lab.last.play); if (r && typeof r.yds === 'number') yds = r.yds; } catch (e) {}
    if (td) { clip('roar', K.ROAR, { bus: 'c', echo: 1, at: 0.2 }); return; }
    if (/INTERCEPT|FUMBLE/.test(o) && !/KEPT/.test(o)) return;      /* its own event groaned already */
    if (yds >= 10) clip('cheer', K.CHEER * (yds >= 20 ? 1.2 : 0.85), { bus: 'c', echo: 1, at: 0.25 });
  }
  function tick() {
    requestAnimationFrame(tick);
    const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (!ready || vol <= 0) return; bedStart();
    const s = src(); if (!s) return; const st = s.st;
    if (st !== lastState) { lastState = st; seen = s.ev.length;      /* anything stepped before the first frame (an instant replay starts late in the play) stays quiet */ preT = 0; calls = 0; nextCall = K.CALL_FIRST; outDone = false; deadAt = 0; }
    if (seen > s.ev.length) seen = 0;
    while (seen < s.ev.length) { const e = s.ev[seen++]; if (!s.paused) onEvent(e, s); }
    if (st.phase === 'dead') { if (!deadAt) deadAt = now; if (!outDone && now - deadAt > 250) { outDone = true; onEnd(s); } }
    /* the QB's calls before the snap (not in replays) */
    if (st.phase === 'pre' && !s.rp && s.lab && s.lab.stage === 'play') { preT += dt; if (preT > nextCall && calls < K.CALL_MAX) { calls++; call(); nextCall = preT + K.CALL_GAP[0] + rnd() * (K.CALL_GAP[1] - K.CALL_GAP[0]); } }
    /* the crowd: up when the ball is in the air deep or a runner has room, quieter before the snap */
    let v = K.CROWD_BASE;
    if (st.phase === 'pre') v = K.CROWD_PRE;
    else if (st.phase === 'live') {
      if (st.ball.state === 'air') { const L = s.rp ? null : (s.lab && s.lab.lastThrow); v = L && L.x - st.ball.x > 12 ? K.CROWD_SWELL : K.CROWD_BASE * 1.4; }
      else if (st.ball.state === 'carried') { const c = byId(st, st.ball.carrier); if (c) { let open = true; st.players.forEach(function (q) { if (q.side !== c.side && q.x > c.x - 1 && q.x - c.x < 6 && Math.abs(q.y - c.y) < 5) open = false; }); if (open && c.x - st.los > 4) v = K.CROWD_SWELL; } }
    }
    if (s.paused) v *= 0.5;
    if (Math.abs(v - lvl) > 0.002) bedLevel(v);
  }
  function setVol(v) { vol = v; try { localStorage.setItem(K.VOL_KEY, String(v)); } catch (e) {} if (out) out.gain.setTargetAtTime(K.MASTER * vol / 100, AC.currentTime, 0.05); if (!v) hush(); }
  window.addEventListener('keydown', function (e) {
    wake();
    if (e.key === 'F4') { const i = K.STEPS.indexOf(vol); setVol(K.STEPS[(i + 1) % K.STEPS.length]); e.preventDefault(); }
  }, true);
  window.addEventListener('pointerdown', wake, true);
  requestAnimationFrame(tick);
  return { label: function () { return 'F4 SOUND ' + (vol ? vol : 'OFF') + (AC && AC.state !== 'running' && vol ? ' (PRESS A KEY)' : ''); }, setVol: setVol, wake: wake, K: K, state: function () { return { ready: ready, ac: AC && AC.state, clips: Object.keys(buf), vol: vol, lvl: lvl }; } };
})();
