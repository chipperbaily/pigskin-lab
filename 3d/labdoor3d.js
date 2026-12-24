/* labdoor3d.js - L3D 1.34 (bulletin #341). The lab page's half of the 3D view's one door: view3d.js reads the play only through V3D.source,
   and here the lab page hands in its own window.__lab and gives the lab its 3D drawWorld. The play pack (pack/view.js) hands in the game's play instead. */
V3D.source(function () { return window.__lab; });
drawWorld = function (ctx, cam, state, opt) { V3D.draw(ctx, cam, state, opt); };      /* the one drawing call the lab makes for the world, now in 3D */
