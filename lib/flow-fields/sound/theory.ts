/** Scales, chords and voice leading. Pure functions over MIDI keys (60 = middle C). */
import { pick, Rng } from "../random";
import type { MusicStyle, ScaleName } from "../settings";

/** Semitones above the root. These are the only notes the melody may play. */
export const SCALES: Record<ScaleName, readonly number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  pentatonic: [0, 3, 5, 7, 10],
};

/** Chords need seven notes to stack thirds, so pentatonic pieces borrow them from minor. */
const chordScale = (scale: ScaleName) => (scale === "pentatonic" ? SCALES.minor : SCALES[scale]);

/** Degrees of the chord scale, 0 = home. None of them lands on the diminished chord. */
const PROGRESSIONS: Record<ScaleName, readonly (readonly number[])[]> = {
  minor: [
    [0, 5, 2, 6], [5, 6, 0, 0], [0, 3, 5, 6], [0, 6, 5, 6], [5, 2, 6, 0], [0, 2, 5, 3], [3, 0, 5, 6],
  ],
  dorian: [[0, 3, 0, 3], [0, 6, 3, 0], [0, 2, 3, 0], [2, 3, 0, 0], [0, 4, 3, 6], [0, 1, 2, 3]],
  major: [[0, 5, 3, 4], [3, 0, 4, 5], [3, 4, 5, 0], [0, 2, 5, 3], [5, 3, 0, 4], [3, 5, 0, 4]],
  lydian: [[0, 1, 0, 1], [0, 1, 5, 4], [0, 4, 1, 0], [5, 1, 0, 0], [4, 1, 0, 5]],
  pentatonic: [[0, 5, 2, 6], [0, 6, 5, 6], [0, 3, 0, 6], [5, 6, 0, 0], [0, 2, 6, 3]],
};

export interface Chord {
  /** Pitch class of the bass note. */
  root: number;
  /** Pitch class of the fifth, for bass lines. */
  fifth: number;
  /** Pitch classes for the upper parts, most important first. */
  tones: readonly number[];
}

function chordAt(root: number, scale: ScaleName, degree: number, style: MusicStyle): Chord {
  const s = chordScale(scale);
  const above = (steps: number) => s[(degree + steps) % 7] + 12 * Math.floor((degree + steps) / 7) - s[degree];
  const pc = (semitones: number) => (root + s[degree] + semitones) % 12;
  const third = above(2), fifth = above(4), seventh = above(6);
  // A ninth a semitone over the root sounds sour, so those chords keep the root on top instead.
  const color = above(8) === 14 ? 14 : 12;
  const upper = {
    house: [third, fifth, seventh, color],
    downtempo: [third, seventh, color, fifth],
    // Open and undecided: the third comes last and is the first to go.
    ambient: [fifth, color, seventh, third],
  }[style];
  return { root: pc(0), fifth: pc(fifth), tones: upper.map(pc) };
}

/** Two progressions of eight chords each: one for most of the piece, one for its breaks. */
export function writeProgressions(rng: Rng, root: number, scale: ScaleName, style: MusicStyle): Chord[][] {
  const all = PROGRESSIONS[scale];
  const main = pick(rng, all);
  const others = all.filter((p) => p !== main);
  const answer = pick(rng, others);
  const away = pick(rng, others);
  const eight = rng() < 0.5 ? [...main, ...answer] : [...main, ...main];
  return [eight, [...away, ...away]].map((degrees) => degrees.map((d) => chordAt(root, scale, d, style)));
}

/**
 * The upper notes of a chord, placed so that each part moves as little as
 * possible from the chord before it.
 */
export function voiceChord(tones: readonly number[], count: number, previous: readonly number[] | null, low: number, high: number): number[] {
  const wanted = tones.slice(0, count);
  const places = wanted.map((pc) => {
    const keys: number[] = [];
    for (let k = low + ((((pc - low) % 12) + 12) % 12); k <= high; k += 12) keys.push(k);
    return keys;
  });
  let best: number[] = [], bestCost = Infinity;
  const middle = (low + high) / 2;
  const visit = (i: number, keys: number[]) => {
    if (i < places.length) { for (const k of places[i]) visit(i + 1, [...keys, k]); return; }
    const v = keys.sort((a, b) => a - b);
    let cost = 0;
    for (let j = 1; j < v.length; j++) {
      const gap = v[j] - v[j - 1];
      if (gap < 2) cost += 40;
      else if (gap === 2) cost += j === 1 ? 8 : 3;
      else if (gap > 9) cost += 6;
    }
    if (previous) for (let j = 0; j < v.length; j++) cost += Math.abs(v[j] - previous[Math.min(j, previous.length - 1)]);
    cost += Math.abs(v.reduce((a, b) => a + b, 0) / v.length - middle) * 0.6;
    if (cost < bestCost) { bestCost = cost; best = v; }
  };
  visit(0, []);
  return best;
}

/** Every key of the scale from the first root at or above `from`, upwards. */
export function scaleKeys(root: number, scale: ScaleName, from: number, octaves: number): number[] {
  const first = from + ((((root - from) % 12) + 12) % 12);
  const keys: number[] = [];
  for (let o = 0; o < octaves; o++) for (const s of SCALES[scale]) keys.push(first + 12 * o + s);
  keys.push(first + 12 * octaves);
  return keys;
}
