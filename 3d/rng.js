/* rng.js - seeded random generator (mulberry32). Created OUTSIDE the sim and passed in. */
function mulberry32(seed) {
  let a = seed >>> 0;
  const f = function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.seed = seed >>> 0;      /* v0.62: the starting seed, so a saved play (film) can be rebuilt; drawing nothing, it changes no result */
  return f;
}
/* standard normal from two uniform draws (Box-Muller); always consumes exactly two draws */
function gauss(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
