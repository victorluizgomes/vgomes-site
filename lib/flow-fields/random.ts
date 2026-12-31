/** Seeded randomness. Nothing under lib/flow-fields may call Math.random() to make art or music. */

export type Rng = () => number;

/** mulberry32: small, fast, and the same on every device. Returns 0 <= n < 1. */
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An independent stream for one purpose, so adding a roll in one place never changes another. */
export function deriveSeed(seed: number, stream: string): number {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < stream.length; i++) h = Math.imul(h ^ stream.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Whole number, both ends included. */
export const randInt = (rng: Rng, min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;

export const randFloat = (rng: Rng, min: number, max: number) => rng() * (max - min) + min;

/** The original's odds: `percent` 10 comes true 11 times in 101. Kept so rarities match 2021. */
export const chance = (rng: Rng, percent: number) => randInt(rng, 0, 100) <= percent;

export const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

export type Noise3 = (x: number, y: number, z: number) => number;

const SIZE = 4096;
const MASK = SIZE - 1;

/**
 * Smooth 3D value noise, four octaves, each half as strong as the last. Like the
 * p5.js noise() the original used, values gather around the middle of 0..1.
 */
export function createNoise(seed: number): Noise3 {
  const rng = createRng(seed);
  const values = new Float64Array(SIZE);
  for (let i = 0; i < SIZE; i++) values[i] = rng();
  const at = (x: number, y: number, z: number) =>
    values[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & MASK];
  const ease = (t: number) => (1 - Math.cos(t * Math.PI)) / 2;

  return (x, y, z) => {
    let total = 0;
    let strength = 0.5;
    for (let octave = 0; octave < 4; octave++) {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      const u = ease(x - xi), v = ease(y - yi), w = ease(z - zi);
      const near =
        (at(xi, yi, zi) * (1 - u) + at(xi + 1, yi, zi) * u) * (1 - v) +
        (at(xi, yi + 1, zi) * (1 - u) + at(xi + 1, yi + 1, zi) * u) * v;
      const far =
        (at(xi, yi, zi + 1) * (1 - u) + at(xi + 1, yi, zi + 1) * u) * (1 - v) +
        (at(xi, yi + 1, zi + 1) * (1 - u) + at(xi + 1, yi + 1, zi + 1) * u) * v;
      total += (near * (1 - w) + far * w) * strength;
      strength /= 2;
      x *= 2; y *= 2; z *= 2;
    }
    return total;
  };
}
