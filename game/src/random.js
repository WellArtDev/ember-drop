// Ember Drop — seeded random numbers and value noise. Every random thing in
// the world (terrain, trees, rocks, smoke) comes from one seed, so the same
// seed always builds the same valley and the screenshots are reproducible.

/** mulberry32: a small, fast, seedable PRNG with a full 32-bit period. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 2D value-noise field built from a seeded hash grid, with smooth steps. */
export function createNoise2D(seed) {
  const rand = createRandom(seed);
  const SIZE = 256;
  const grid = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < grid.length; i += 1) grid[i] = rand();

  const hash = (x, y) => grid[((y & 255) << 8) | (x & 255)];
  const smooth = (t) => t * t * (3 - 2 * t);

  return function noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    const u = smooth(xf);
    const v = smooth(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
  };
}

/** Fractal (layered) noise: several octaves of value noise summed. */
export function createFractalNoise(seed, octaves = 4) {
  const layers = [];
  for (let i = 0; i < octaves; i += 1) layers.push(createNoise2D(seed + i * 1013));
  return function fractal(x, y) {
    let sum = 0;
    let amp = 1;
    let total = 0;
    let freq = 1;
    for (let i = 0; i < octaves; i += 1) {
      sum += layers[i](x * freq, y * freq) * amp;
      total += amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return sum / total; // 0..1
  };
}
