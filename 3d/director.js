/* director.js - ONE camera director for every view (L3D 1.37, Dec 24 2026; owner: "Why different cameras. Isn't that double work", then "director fix").
   Each frame it says WHAT the camera should follow and who must stay in the picture. It never draws, touches the page or reads storage, and it knows nothing about lenses:
   each camera (the 2D SIDE, the 2D BEHIND, the 2D phone camera, the 3D BEHIND and SIDE) keeps its own lens and turns this into its own position, height and zoom.
   A rule fixed here is fixed in every view.

   const f = playDirector(state, mem, o)
     state  the sim's state (phase, t, los, players, ball, run, yac, ret, outcome)
     mem    the caller's own object, kept from frame to frame (one per camera): the director keeps mem.q0 there
     o      { lastThrow: { x, y } | null  the throw's landing spot,
              thrown: true | false        the ball has left the QB's hand as this view draws it (default: the ball is in the air),
              batted: true | false        batted at the line (no lead downfield) }
   f = { mode, qb, q0, focus, lead, land, dir, keep, deep, zoom }
     mode   'pre'  lined up, before the snap            focus = the QB's spot
            'drop' live, the QB holds the ball          focus = the QB; q0 = his spot at the snap (a camera may hold there through the drop)
            'air'  a pass in the air                    focus = the QB until thrown, then lead = where to head: toward the landing, at most LEAD_MAX yd ahead of the ball
                                                        and LEAD_MAX_Y across of it
            'run'  a run play's carrier                 focus = the ball
            'yac'  a catch and run                      focus = the ball
            'ret'  an interception being run back       focus = the returner; dir = -1 (he runs toward x = 10)
            'pull' the ball carried some other way      focus = the QB, pulled toward the ball by a camera's own share (f.ball)
            'ball' after the whistle on a throw that ended loose (incomplete, intercepted at the catch): stay on the ball
            'dead' after the whistle otherwise          focus = the QB (a sack: the ball still in his hands)
     dir    1: the play goes up the field (x rising); -1 on a return
     keep   the points that must stay in the picture, each { x, y, who: 'qb' | 'rec' | 'carrier' | 'ball' | 'land' }: the QB while he holds it (and the eligibles,
            who 'rec', for a camera that fits everyone, like the phone's); the carrier; the ball and its landing spot in the air
     deep   a throw landing more than DEEP yd past the QB (cameras widen)
     zoom   'pre' | 'play' | 'yac' | 'run': the snap zoom's state, for the cameras that zoom by it */
const PP_DIRECTOR = { LEAD: 0.7, LEAD_MAX: 11, LEAD_MAX_Y: 6, DEEP: 25 };
function playDirector(state, mem, o) {
  o = o || {}; mem = mem || {};
  const D = PP_DIRECTOR, pl = state.players || [], b = state.ball || { x: state.los, y: 26.65, state: 'held' };
  const qb = pl.find(function (p) { return p.side === 'off' && p.pos === 'QB'; }) || null;
  const byId = function (id) { return pl.find(function (p) { return p.id === id; }) || null; };
  const f = { mode: 'pre', qb: qb, q0: mem.q0, focus: qb ? { x: qb.x, y: qb.y } : { x: state.los, y: b.y }, lead: null, land: o.lastThrow || null, dir: 1, keep: [], deep: false, ball: { x: b.x, y: b.y },
    zoom: state.phase === 'pre' ? 'pre' : state.run ? 'run' : state.yac ? 'yac' : 'play' };
  const live = state.phase === 'live', pre = state.phase === 'pre';
  if (!pre && state.ret && b.state === 'carried') {      /* a pick run back */
    const rc = byId(b.carrier) || b; f.mode = 'ret'; f.focus = { x: rc.x, y: rc.y }; f.dir = -1; f.keep.push({ x: rc.x, y: rc.y, who: 'carrier' });
  } else if (!pre && (state.run || state.yac) && b.state === 'carried') {
    f.mode = state.run ? 'run' : 'yac'; f.focus = { x: b.x, y: b.y }; const c = byId(b.carrier) || b; f.keep.push({ x: c.x, y: c.y, who: 'carrier' });
  } else if (live && b.state === 'held' && !state.run) {
    f.mode = 'drop'; if (qb) { f.keep.push({ x: qb.x, y: qb.y, who: 'qb' }); pl.forEach(function (p) { if (p.side === 'off' && p !== qb && p.pos !== 'OL') f.keep.push({ x: p.x, y: p.y, who: 'rec' }); }); }
  } else if (!pre && b.state === 'carried') {
    f.mode = 'pull'; const c = byId(b.carrier) || b; f.keep.push({ x: c.x, y: c.y, who: 'carrier' });
  } else if (!pre) f.mode = state.phase === 'dead' ? 'dead' : 'play';
  if (state.phase === 'dead') {
    if (!state.run && b.state !== 'held' && b.state !== 'carried' && o.lastThrow) { f.mode = 'ball'; f.focus = { x: b.x, y: b.y }; } }
  if (live && b.state === 'air' && !state.run) {
    f.mode = 'air'; f.keep.push({ x: b.x, y: b.y, who: 'ball' }); const L = o.lastThrow;
    if (L) { f.keep.push({ x: L.x, y: L.y, who: 'land' }); if (qb) f.deep = L.x - (L.fromX !== undefined ? L.fromX : qb.x) > D.DEEP; }
    const thrown = o.thrown !== undefined ? o.thrown : true;
    if (L && thrown && !o.batted) { const dl = Math.hypot(L.x - b.x, L.y - b.y), kL = dl > 0 ? Math.min(D.LEAD, D.LEAD_MAX / dl) : 0;
      f.lead = { x: b.x + (L.x - b.x) * kL, y: b.y + Math.max(-D.LEAD_MAX_Y, Math.min(D.LEAD_MAX_Y, (L.y - b.y) * kL)) }; }
  }
  if (qb && (pre || mem.q0 === undefined)) mem.q0 = qb.x;      /* the QB's spot at the snap, kept through the play */
  return f;
}
if (typeof module === 'object' && module.exports) module.exports = { playDirector: playDirector, PP_DIRECTOR: PP_DIRECTOR };
