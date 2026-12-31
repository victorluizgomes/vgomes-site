import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { PIECES } from "../fixtures";
import { createPiece, Piece } from "../settings";
import { Composer, Section } from "./composer";
import { FieldReader } from "./field";
import { slotAt } from "./slots";
import { STYLES } from "./styles";
import { Synth, TAIL_SECONDS } from "./synth";
import { SCALES } from "./theory";

const write = (piece: Piece, count: number) => { const c = new Composer(piece); return Array.from({ length: count }, () => c.next()); };
const notesIn = (s: Section, ids: string[]) => s.score.layers.filter((l) => ids.includes(l.id)).reduce((n, l) => n + l.notes.length, 0);
const DRUMS = ["kick", "snare", "hat"];
const perBar = (sections: Section[], ids: string[]) => sections.reduce((n, s) => n + notesIn(s, ids), 0) / sections.reduce((n, s) => n + s.bars, 0);

test("the same piece gives the same scores and cues", () => {
  for (const p of Object.values(PIECES)) {
    const again = createPiece(p.seed, p.aspect, p.overrides);
    expect(JSON.stringify(write(again, 4))).toBe(JSON.stringify(write(p, 4)));
  }
});

test("melody keeps to the scale, onsets to the grid, and cues are the melody", () => {
  for (const p of [...Object.values(PIECES), ...Array.from({ length: 25 }, (_, i) => createPiece(900 + i, "wide"))]) {
    const swing = STYLES[p.settings.style].swing / 4, beat = 60 / p.settings.bpm;
    write(p, 5).forEach((s, i) => {
      expect({ start: s.start, duration: s.duration }).toEqual({ start: slotAt(p, i).start, duration: slotAt(p, i).duration });
      for (const layer of s.score.layers) for (const n of layer.notes) {
        const step = Math.floor(n.beat * 4 + 1e-3);
        expect(Math.abs(n.beat - step / 4 - (step % 2 ? swing : 0))).toBeLessThan(1e-4);
        expect(n.len).toBeGreaterThan(0.05);
        expect(n.beat + n.len).toBeLessThanOrEqual(s.score.beats + 1e-6);
      }
      const melody = s.score.layers.find((l) => l.id === "melody")?.notes ?? [];
      for (const n of melody) expect(SCALES[p.settings.scale]).toContain((n.key - p.settings.root + 120) % 12);
      expect(s.cues.length).toBe(melody.length);
      s.cues.forEach((c, j) => {
        expect(c.time).toBeCloseTo(s.start + melody[j].beat * beat, 6);
        expect([c.key, c.velocity]).toEqual([melody[j].key, melody[j].vel]);
        expect(c.particle >= 0 && c.particle < p.settings.voices).toBe(true);
        if (j) expect(c.time).toBeGreaterThanOrEqual(s.cues[j - 1].time);
      });
      if (p.settings.melody > 0) expect(melody.length).toBeGreaterThan(0);
    });
  }
});

test("a turbulent piece is busier than a frozen one", () => {
  const wild = write(PIECES.turbulent, 6), still = write(PIECES.frozen, 6);
  expect(perBar(wild, DRUMS)).toBeGreaterThan(3 * perBar(still, DRUMS));
  expect(perBar(wild, ["melody"])).toBeGreaterThan(1.5 * perBar(still, ["melody"]));
});

test("with energy fixed, more turbulence means more notes", () => {
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i < 30; i++) {
    const p = createPiece(4000 + i * 37, "wide", { energy: 0.5 });
    const reader = new FieldReader(p);
    let sum = 0;
    for (let k = 0; k < 6; k++) { const s = slotAt(p, k); sum += reader.read(s.start, s.bars, s.duration / s.bars).bars.reduce((a, b) => a + b.turbulence, 0) / s.bars; }
    xs.push(sum / 6);
    ys.push(perBar(write(p, 6), [...DRUMS, "bass", "chords", "arp", "melody"]));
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
    const density = write(p, 11).slice(1).map((s) => s.score.layers.reduce((n, l) => n + l.notes.length, 0) / s.bars);
    const turns = density.filter((d, i) => i > 0 && i < density.length - 1 && (d - density[i - 1]) * (density[i + 1] - d) < 0).length;
    console.log(p.seed, "notes per bar:", density.map((d) => d.toFixed(0)).join(" "));
    expect(Math.max(...density)).toBeGreaterThan(1.4 * Math.min(...density));
    expect(turns).toBeGreaterThanOrEqual(2);
  }
}, 30000);

test("different seeds, different melodies", () => {
  const tunes = Array.from({ length: 20 }, (_, i) => write(createPiece(i, "wide"), 3).flatMap((s) => s.cues.map((c) => `${c.key}@${c.time.toFixed(2)}`)).join(" "));
  expect(new Set(tunes).size).toBe(20);
  // Not only shifted in time or key.
  const shapes = Array.from({ length: 20 }, (_, i) => write(createPiece(i, "wide"), 3).flatMap((s) => s.cues.map((c) => c.key)).map((k, j, a) => (j ? k - a[j - 1] : 0)).join(" "));
  expect(new Set(shapes).size).toBe(20);
}, 30000);

const synth = new Synth(new WebAssembly.Module(readFileSync(join(import.meta.dir, "../../../public/flow-fields/phyzome.wasm"))));
const check = (s: Section) => {
  const { left, right } = synth.render(s.score);
  let peak = 0, energy = 0, broken = 0;
  for (const side of [left, right]) for (let i = 0; i < side.length; i++) { const v = side[i]; if (v !== v) broken++; const a = Math.abs(v); if (a > peak) peak = a; energy += v * v; }
  expect(broken).toBe(0);
  expect(Math.abs(left.length / 48000 - s.duration - TAIL_SECONDS)).toBeLessThan(0.001);
  return { peak, rms: 10 * Math.log10(energy / (2 * left.length) + 1e-12) };
};

test("every made-up piece renders cleanly", () => {
  for (const [name, p] of Object.entries(PIECES)) {
    // Two sections of each keep this under a minute. Raise it after changing a patch.
    for (const s of write(p, 2)) {
      const { peak, rms } = check(s);
      expect(peak).toBeLessThan(0.92);
      if (name === "silentParts") expect(peak).toBe(0); else expect(rms).toBeGreaterThan(-36);
    }
  }
}, 180000);

test("even with every level up, no section reaches the peak where the synth turns itself down", () => {
  let top = 0;
  for (const style of ["house", "downtempo", "ambient"] as const) for (let i = 0; i < 3; i++) {
    const p = createPiece(70 + i, "wide", { style, energy: 1, brightness: 1, drums: 1, bass: 1, chords: 1, melody: 1, voices: 6, bpm: i % 2 ? 130 : 70 });
    const c = new Composer(p);
    c.next(); c.next();
    top = Math.max(top, check(c.next()).peak);
  }
  console.log("highest peak with everything up:", top.toFixed(2));
  expect(top).toBeLessThan(0.92);
}, 180000);

test("any part can be left out, alone or with others", () => {
  for (const off of [["drums"], ["bass"], ["chords"], ["melody"], ["drums", "bass"], ["bass", "chords", "melody"], ["drums", "chords", "bass"]]) {
    const p = createPiece(48213, "wide", Object.fromEntries(off.map((k) => [k, 0])));
    const [a, b] = write(p, 2);
    check(a); check(b);
    const ids = new Set([...a.score.layers, ...b.score.layers].map((l) => l.id));
    if (off.includes("drums")) for (const id of DRUMS) expect(ids.has(id)).toBe(false);
    if (off.includes("melody")) expect(a.cues.length + b.cues.length).toBe(0);
    for (const id of ["bass", "chords"]) expect(ids.has(id)).toBe(!off.includes(id));
  }
}, 60000);
