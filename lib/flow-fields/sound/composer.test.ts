import { expect, test } from "bun:test";
import { PIECES } from "../fixtures";
import { createPiece, MUSIC_STYLES, Piece } from "../settings";
import { Composer, MOST_SWING, Section } from "./composer";
import { slotAt } from "./slots";
import { SOUNDS, STYLES } from "./styles";
import { SCALES } from "./theory";

const write = (piece: Piece, count: number) => { const c = new Composer(piece); return Array.from({ length: count }, () => c.next()); };
const parts = (s: Section) => Object.entries(s.song.parts).map(([id, p]) => ({ id, notes: s.song.lines[p.line!] ?? [] }));
const notesIn = (s: Section, ids: string[]) => parts(s).filter((p) => ids.includes(p.id)).reduce((n, p) => n + p.notes.length, 0);
const DRUMS = ["kick", "snare", "hat", "open", "perc", "tom"];
const ALL = MUSIC_STYLES.map((s) => s.value);
const perBar = (sections: Section[], ids: string[]) => sections.reduce((n, s) => n + notesIn(s, ids), 0) / sections.reduce((n, s) => n + s.bars, 0);

test("the same piece gives the same scores and cues", () => {
  for (const p of Object.values(PIECES)) {
    const again = createPiece(p.seed, p.aspect, p.overrides);
    expect(JSON.stringify(write(again, 2))).toBe(JSON.stringify(write(p, 2)));
  }
});

test("melody keeps to the scale, onsets to the grid, and cues are the melody", () => {
  for (const p of [...Object.values(PIECES), ...ALL.map((style, i) => createPiece(900 + i, "wide", { style, energy: 0.8 }))]) {
    const late = (p.settings.swing * MOST_SWING) / 4, beat = 60 / p.settings.bpm;
    write(p, 4).forEach((s, i) => {
      expect({ start: s.start, duration: s.duration }).toEqual({ start: slotAt(p, i).start, duration: slotAt(p, i).duration });
      for (const { id, notes } of parts(s)) for (const [at, length, key, strength] of notes) {
        // Hats may hurry, fills may roll and the snarl comes in triplets. Everything else is on a sixteenth.
        const step = Math.floor(at * 4 + 1e-3);
        if (!["hat", "snare", "snarl"].includes(id)) expect(Math.abs(at - step / 4 - (step % 2 ? late : 0))).toBeLessThan(1e-4);
        expect(at >= 0 && length > 0 && at + length <= s.song.beats + 1e-4).toBe(true);
        expect(Number.isInteger(key) && Number.isInteger(strength) && strength >= 1 && strength <= 127).toBe(true);
      }
      const melody = parts(s).find((l) => l.id === "melody")?.notes ?? [];
      for (const [, , key] of melody) expect(SCALES[p.settings.scale]).toContain((key - p.settings.root + 120) % 12);
      expect(s.cues.length).toBe(melody.length);
      s.cues.forEach((c, j) => {
        expect(c.time).toBeCloseTo(s.start + melody[j][0] * beat, 6);
        expect([c.key, c.velocity]).toEqual([melody[j][2], melody[j][3]]);
        expect(c.particle >= 0 && c.particle < p.settings.voices).toBe(true);
        if (j) expect(c.time).toBeGreaterThanOrEqual(s.cues[j - 1].time);
      });
    });
  }
}, 30000);

test("a turbulent piece is busier than a frozen one", () => {
  const wild = write(PIECES.turbulent, 6), still = write(PIECES.frozen, 6);
  expect(perBar(wild, DRUMS)).toBeGreaterThan(3 * perBar(still, DRUMS));
  expect(perBar(wild, ["melody"])).toBeGreaterThan(1.5 * perBar(still, ["melody"]));
});

test("with energy fixed, more turbulence means more notes", () => {
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < 30; i++) {
    const p = createPiece(4000 + i * 37, "wide", { energy: 0.5, style: "house" });
    const sections = write(p, 5), read = sections.flatMap((s) => s.turbulence);
    xs.push(read.reduce((a, b) => a + b, 0) / read.length);
    ys.push(perBar(sections, [...DRUMS, "bass", "chords", "arp", "melody"]));
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const mx = mean(xs), my = mean(ys);
  const cov = mean(xs.map((x, i) => (x - mx) * (ys[i] - my)));
  const r = cov / Math.sqrt(mean(xs.map((x) => (x - mx) ** 2)) * mean(ys.map((y) => (y - my) ** 2)));
  console.log("turbulence and notes per bar: r =", r.toFixed(2));
  expect(r).toBeGreaterThan(0.3);
}, 60000);

test("a long piece rises and falls", () => {
  for (const p of [PIECES.ordinary, PIECES.straight, PIECES.turbulent, PIECES.frozen, createPiece(17, "wide")]) {
    const density = write(p, 11).slice(1).map((s) => parts(s).reduce((n, l) => n + l.notes.length, 0) / s.bars);
    const turns = density.filter((d, i) => i > 0 && i < density.length - 1 && (d - density[i - 1]) * (density[i + 1] - d) < 0).length;
    console.log(p.seed, "notes per bar:", density.map((d) => d.toFixed(0)).join(" "));
    expect(Math.max(...density)).toBeGreaterThan(1.4 * Math.min(...density));
    expect(turns).toBeGreaterThanOrEqual(2);
  }
}, 30000);

test("different seeds, different melodies", () => {
  const tunes = Array.from({ length: 20 }, (_, i) => write(createPiece(i, "wide"), 2).flatMap((s) => s.cues.map((c) => `${c.key}@${c.time.toFixed(2)}`)).join(" "));
  expect(new Set(tunes).size).toBe(20);
  // Not only shifted in time or key.
  const shapes = Array.from({ length: 20 }, (_, i) => write(createPiece(i, "wide"), 2).flatMap((s) => s.cues.map((c) => c.key)).map((k, j, a) => (j ? k - a[j - 1] : 0)).join(" "));
  expect(new Set(shapes).size).toBe(20);
}, 30000);

/** Every bar of drums, written out. */
const drumBars = (sections: Section[]) => sections.flatMap((s) => Array.from({ length: s.bars }, (_, bar) =>
  parts(s).filter((p) => ["kick", "snare", "hat", "open", "perc"].includes(p.id))
    .map((p) => `${p.id}:${p.notes.filter((n) => Math.floor(n[0] / 4) === bar).map((n) => ((n[0] % 4) * 4).toFixed(1)).join(",")}`).join(" ")));

test("drums do not loop, and Variation says how much they change", () => {
  for (const style of ["house", "downtempo", "ambient", "robot", "roundbass"] as const) {
    const share = (variation: number) => {
      let different = 0, all = 0;
      for (let seed = 0; seed < 4; seed++) {
        const bars = drumBars(write(createPiece(60 + seed, "wide", { style, energy: 0.7, variation, particleCount: 100 }), 5).slice(1));
        different += new Set(bars).size; all += bars.length;
      }
      return different / all;
    };
    const steady = share(0), usual = share(0.6), wild = share(1);
    console.log(style.padEnd(10), "different drum bars: steady", steady.toFixed(2), "usual", usual.toFixed(2), "wild", wild.toFixed(2));
    expect(usual).toBeGreaterThan(0.6);
    expect(wild).toBeGreaterThan(steady);
  }
}, 30000);

test("every knob a style turns exists and stays in its range", () => {
  for (const style of ALL) for (const extreme of [0, 1]) {
    const p = createPiece(31, "wide", { style, energy: 1, brightness: extreme, grit: extreme, space: extreme, movement: extreme, particleCount: 100 });
    for (const s of write(p, 3)) for (const part of Object.values(s.song.parts)) {
      const { knobs } = s.song.sounds[part.sound!];
      const values = [...Object.entries(part.set ?? {}).map(([k, v]) => [k, v] as const),
        ...Object.entries(part.drawn ?? {}).filter(([k]) => !k.includes(".")).flatMap(([k, points]) => points.map((point) => [k, point[1]] as const))];
      for (const [name, value] of values) {
        if (!knobs[name]) throw new Error(`${style}: ${part.sound} has no ${name}`);
        if (value < knobs[name].low || value > knobs[name].high) throw new Error(`${style}: ${part.sound} ${name} ${value}`);
      }
    }
  }
  for (const spec of Object.values(STYLES)) {
    for (const lane of [spec.kick, spec.snare, spec.hat, spec.open, spec.perc]) for (const bar of [...lane.cores, lane.color]) expect(bar.length).toBe(16);
    for (const riff of spec.bass.riffs) expect(riff).toMatch(/^(?:[058csga.-]{16}){1,2}$/);
    for (const rhythm of spec.chords.rhythms) expect(rhythm.length).toBe(16);
  }
  expect(Object.keys(SOUNDS).length).toBeGreaterThan(20);
}, 30000);

test("each sound control changes the music", () => {
  const base = { style: "house", particleCount: 100 } as const;
  const plain = JSON.stringify(write(createPiece(8, "wide", { ...base, variation: 0.5, swing: 0.2, grit: 0.5, space: 0.5, movement: 0.5 }), 2));
  for (const key of ["variation", "swing", "grit", "space", "movement", "brightness", "energy"] as const) {
    const other = write(createPiece(8, "wide", { ...base, variation: 0.5, swing: 0.2, grit: 0.5, space: 0.5, movement: 0.5, [key]: 0.95 }), 2);
    expect(JSON.stringify(other)).not.toBe(plain);
  }
});
