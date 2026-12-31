/**
 * The drummer and the bass player. Both keep a few bars of their own in mind,
 * drawn from the style, and go on changing them while a piece plays. How much
 * is the `variation` setting. Times are in sixteenths ("cells") from the start
 * of a section.
 */
import { pick, randFloat, randInt, Rng } from "../random";
import type { Fill, Lane, StyleSpec } from "./styles";
import type { Chord } from "./theory";

export interface Beat { cell: number; vel: number }
interface Hit { step: number; vel: number; /** Heat from which it is heard. */ need: number; extra: boolean }
export type LaneName = "kick" | "snare" | "hat" | "open" | "perc" | "tom";
const LANES = ["kick", "snare", "hat", "open", "perc"] as const;
type Plays = (part: "kick" | "snare" | "hat" | "bass", bar: number) => boolean;

/** Which of three bars comes when. Later ones wander more. */
const FORMS = [[0, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 0], [0, 1, 0, 2], [0, 1, 2, 1], [0, 2, 1, 2]];
const formFor = (rng: Rng, variation: number) => FORMS[Math.min(FORMS.length - 1, Math.floor(rng() * (2 + variation * 5)))];
/** Bars that belong together change together. */
const PLAYED_BY = { kick: 0, snare: 0, hat: 1, open: 1, perc: 2 } as const;

function drawBar(lane: Lane, rng: Rng, variation: number): Hit[] {
  const core = pick(rng, lane.cores);
  const hits: Hit[] = [];
  for (let step = 0; step < 16; step++) {
    const strength = Number(core[step]) || 0, odds = Number(lane.color[step]) || 0;
    if (strength) hits.push({ step, vel: 40 + strength * 8, need: step ? lane.need + (strength < 6 ? 0.12 : 0) : 0, extra: false });
    else if (rng() * 9 < odds * (0.6 + variation)) hits.push({ step, vel: randInt(rng, 34, 60), need: randFloat(rng, 0.35, 0.9), extra: true });
  }
  return hits;
}

export class Drummer {
  private readonly bars: Record<(typeof LANES)[number], Hit[][]>;

  constructor(private readonly style: StyleSpec, private readonly variation: number, rng: Rng) {
    const three = (lane: Lane) => [0, 1, 2].map(() => drawBar(lane, rng, variation));
    this.bars = { kick: three(style.kick), snare: three(style.snare), hat: three(style.hat), open: three(style.open), perc: three(style.perc) };
  }

  play(heat: readonly number[], plays: Plays, rng: Rng, first: boolean): Record<LaneName, Beat[]> {
    const { style, variation } = this;
    if (!first) for (const lane of LANES) {
      if (rng() < 0.15 + 0.7 * variation) this.bars[lane][randInt(rng, 1, 2)] = drawBar(style[lane], rng, variation);
      if (rng() < 0.4 * variation) this.bars[lane][0] = drawBar(style[lane], rng, variation);
    }
    const forms = [0, 1, 2].map(() => formFor(rng, variation));
    const out: Record<LaneName, Beat[]> = { kick: [], snare: [], hat: [], open: [], perc: [], tom: [] };

    heat.forEach((h, bar) => {
      for (const lane of LANES) {
        if (!plays(lane === "kick" || lane === "snare" ? lane : "hat", bar)) continue;
        const spec = style[lane];
        const skip = rng() < 0.5 * variation, add = rng() < 0.45 * variation;
        const hits = this.bars[lane][forms[PLAYED_BY[lane]][bar % 4]].filter((hit) => h >= hit.need && !(hit.extra && skip && rng() < 0.6));
        if (add && h > 0.35) {
          const step = randInt(rng, 1, 15);
          if (Number(spec.color[step]) && !hits.some((hit) => Math.abs(hit.step - step) < 1)) hits.push({ step, vel: randInt(rng, 34, 56), need: 0, extra: true });
        }
        for (const hit of hits) out[lane].push({ cell: bar * 16 + hit.step, vel: hit.vel + randInt(rng, -5, 5) });
      }
      if (plays("hat", bar) && h > 0.45 && rng() < style.hatRolls * (0.4 + variation)) this.roll(out, bar, rng);
      const end = bar === heat.length - 1;
      if (h > 0.3 && plays("snare", bar) && rng() < (end ? 0.88 : bar % 4 === 3 ? 0.2 + 0.6 * variation : 0)) this.fill(out, bar, end, rng);
    });
    for (const lane of Object.keys(out) as LaneName[]) out[lane].sort((a, b) => a.cell - b.cell);
    return out;
  }

  /** Hats that hurry: triplets or thirty-seconds in place of one or two sixteenths. */
  private roll(out: Record<LaneName, Beat[]>, bar: number, rng: Rng) {
    const from = bar * 16 + pick(rng, [2, 6, 7, 10, 11, 14]);
    const [cells, count] = pick(rng, [[2, 3], [2, 4], [1, 2], [2, 6]] as const);
    const falls = rng() < 0.5;
    out.hat = out.hat.filter((b) => b.cell < from || b.cell >= from + cells);
    for (let i = 0; i < count; i++) out.hat.push({ cell: from + (i * cells) / count, vel: 48 + (24 * (falls ? count - i : i + 1)) / count });
  }

  private fill(out: Record<LaneName, Beat[]>, bar: number, end: boolean, rng: Rng) {
    const kind: Fill = pick(rng, this.style.fills);
    const start = bar * 16, long = end && rng() < 0.4;
    const clear = (lanes: readonly LaneName[], from: number) => {
      for (const lane of lanes) out[lane] = out[lane].filter((b) => b.cell < start + from || b.cell >= start + 16);
    };
    const hits = (lane: LaneName, steps: readonly number[], low: number, high: number) =>
      steps.forEach((step, i) => out[lane].push({ cell: start + step, vel: low + ((high - low) * i) / Math.max(1, steps.length - 1) }));
    if (kind === "roll") {
      const steps = long ? pick(rng, [[8, 10, 12, 13, 14, 14.5, 15, 15.5], [8, 9, 11, 12, 14, 15]]) : pick(rng, [[12, 13, 14, 15], [13, 14, 15], [12, 14, 15, 15.5], [13, 15]]);
      clear(["snare"], steps[0]);
      hits("snare", steps, 44, 98);
    } else if (kind === "toms" && this.style.kits.every((kit) => kit.tom)) {
      const steps = pick(rng, [[8, 10, 11, 13, 14], [10, 12, 14, 15], [12, 13, 14], [11, 13, 15], [8, 11, 14]]);
      clear(["snare", "kick"], steps[0]);
      hits("tom", steps, 96, 74);
    } else if (kind === "stutter") {
      const steps = pick(rng, [[8, 11, 14], [10, 13], [9, 12, 15], [12, 13, 14]]);
      clear(["kick"], steps[0]);
      hits("kick", steps, 88, 104);
    } else if (kind === "open") {
      clear(["hat", "open"], 13);
      hits("open", [14], 96, 96);
    } else if (kind === "drop") clear(["kick"], long ? 8 : 12);
    else clear(["kick", "snare", "hat", "open", "perc"], long ? 10 : pick(rng, [12, 13, 14]));
  }
}

export interface BassNote { cell: number; length: number; key: number; vel: number }

/** The odd bar gets a letter changed. The first note stays: it carries the chord. */
function reword(riff: string, rng: Rng, variation: number): string {
  const letters = riff.split("");
  for (let i = 1; i < letters.length; i++) {
    if (letters[i] === "." && rng() < 0.1 * variation) letters[i] = "g";
    else if (/[058]/.test(letters[i]) && rng() < 0.16 * variation) letters[i] = pick(rng, ["8", "5", "0", "c", "."]);
  }
  return letters.join("");
}

/** Sixteen steps of an acid line. Capitals slide into the next step. */
function drawAcid(rng: Rng): string {
  let line = "0";
  for (let i = 1; i < 16; i++) {
    const letter = rng() < 0.26 ? "." : pick(rng, ["0", "0", "0", "8", "c", "5", "s"]);
    line += letter !== "." && rng() < 0.28 ? "/" : letter;
  }
  return line;
}

export class Bassist {
  /** Two phrases of two bars. */
  private readonly phrases: string[];
  private last: number;
  private up = true;

  constructor(private readonly style: StyleSpec, private readonly scale: readonly number[], private readonly variation: number, rng: Rng) {
    this.phrases = [this.draw(rng), this.draw(rng)];
    this.last = style.bass.from;
  }

  private draw(rng: Rng): string {
    const { kind, riffs } = this.style.bass;
    if (kind === "acid") { const line = drawAcid(rng); return line + (rng() < 0.5 ? line : reword(line, rng, 1)); }
    const riff = pick(rng, riffs);
    if (riff.length === 32) return riff;
    const short = riffs.filter((r) => r.length === 16);
    return riff + (rng() < 0.45 ? riff : pick(rng, short));
  }

  play(chords: readonly Chord[], heat: readonly number[], plays: Plays, rng: Rng, first: boolean): BassNote[] {
    const { variation } = this;
    if (!first) {
      if (rng() < 0.15 + 0.7 * variation) this.phrases[1] = this.draw(rng);
      if (rng() < 0.45 * variation) this.phrases[0] = this.draw(rng);
    }
    const form = formFor(rng, variation).map((n) => Math.min(1, n));
    const cells = chords.length * 16;
    const text = chords.map((_, bar) => {
      const line = this.phrases[form[(bar >> 1) % 4]].slice((bar % 2) * 16, (bar % 2) * 16 + 16);
      return plays("bass", bar) ? (rng() < 0.7 * variation ? reword(line, rng, variation) : line) : ".".repeat(16);
    }).join("");
    const notes: BassNote[] = [];
    for (let cell = 0; cell < cells; cell++) {
      const letter = text[cell], step = cell % 16, bar = cell >> 4;
      if (letter === "." || letter === "-") continue;
      const need = step === 0 ? 0 : letter === "g" ? 0.34 : step % 4 === 0 ? 0.06 : step % 2 === 0 ? 0.12 : 0.24;
      if (heat[bar] < need) continue;
      let length = 1;
      while (cell + length < cells && text[cell + length] === "-") length++;
      const key = this.keyOf(letter, chords[bar], chords[(bar + 1) % chords.length], rng);
      const ghost = letter === "g", slides = letter === "/";
      notes.push({ cell, key, length: slides ? 1.3 : length - (ghost ? 0.45 : length === 1 ? 0.25 : 0.12),
        vel: (ghost ? 62 : step === 0 ? 108 : letter === "0" ? 100 : 93) + randInt(rng, -4, 4) });
      this.last = key;
    }
    return notes;
  }

  private keyOf(letter: string, chord: Chord, next: Chord, rng: Rng): number {
    const { from } = this.style.bass, { last } = this;
    const above = (pitch: number) => from + ((((pitch - from) % 12) + 12) % 12);
    const near = (pitch: number) => [above(pitch), above(pitch) + 12].reduce((a, b) => (Math.abs(b - last) < Math.abs(a - last) ? b : a));
    const root = above(chord.root);
    if (letter === "0") return root;
    if (letter === "8") return root + 12;
    if (letter === "5") { const fifth = above(chord.fifth); return fifth; }
    if (letter === "g") return last;
    if (letter === "c") {
      const tones = chord.tones.map(near).filter((key) => key !== last);
      return tones.length ? pick(rng, tones) : root;
    }
    if (letter === "a") {
      // From a step away, or from a semitone below as jazz players do.
      const goal = near(next.root);
      return pick(rng, [this.step(goal, -1), this.step(goal, 1), goal - 1]);
    }
    if (last > from + 17) this.up = false;
    else if (last < from + 4) this.up = true;
    else if (rng() < 0.2) this.up = !this.up;
    return this.step(last, this.up ? 1 : -1);
  }

  /** The next key of the scale in one direction. */
  private step(key: number, by: 1 | -1): number {
    do key += by; while (!this.scale.includes(key % 12));
    return Math.max(this.style.bass.from - 3, key);
  }
}
