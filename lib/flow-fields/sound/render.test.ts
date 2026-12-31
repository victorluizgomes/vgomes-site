/** Renders real sound, so it is slow. Runs next to composer.test.ts. */
import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { PIECES } from "../fixtures";
import { createPiece, MUSIC_STYLES, Piece } from "../settings";
import { Composer, Section } from "./composer";
import { Synth, TAIL_SECONDS } from "./synth";

const write = (piece: Piece, count: number) => { const c = new Composer(piece); return Array.from({ length: count }, () => c.next()); };
const synth = new Synth(new WebAssembly.Module(readFileSync(join(import.meta.dir, "../../../public/flow-fields/phyzome.wasm"))));
const check = (s: Section) => {
  const { left, right } = synth.render(s.song);
  let peak = 0, energy = 0, broken = 0;
  for (const side of [left, right]) for (let i = 0; i < side.length; i++) { const v = side[i]; if (v !== v) broken++; const a = Math.abs(v); if (a > peak) peak = a; energy += v * v; }
  expect(broken).toBe(0);
  expect(Math.abs(left.length / 48000 - s.duration - TAIL_SECONDS)).toBeLessThan(0.001);
  return { peak, rms: 10 * Math.log10(energy / (2 * left.length) + 1e-12) };
};

test("made-up pieces render cleanly", () => {
  for (const name of ["ordinary", "turbulent", "frozen", "heaviest", "lightest", "silentParts"] as const) {
    const [, s] = write(PIECES[name], 2);
    const { peak, rms } = check(s);
    expect(peak).toBeLessThan(0.98);
    if (name === "silentParts") expect(peak).toBe(0); else expect([name, rms > -40]).toEqual([name, true]);
  }
}, 120000);

test("no style clips, even with every control up", () => {
  for (const { value: style } of MUSIC_STYLES) {
    const p = createPiece(71, "wide", { style, energy: 1, brightness: 1, grit: 1, space: 1, movement: 1, variation: 1, drums: 1, bass: 1, chords: 1, melody: 1, voices: 6, particleCount: 100 });
    const { peak, rms } = check(write(p, 3)[2]);
    console.log(style.padEnd(10), "everything up: peak", peak.toFixed(2), "level", rms.toFixed(1));
    expect(peak).toBeLessThan(0.98);
  }
}, 120000);

test("every style is heard within its first beat", () => {
  for (const { value: style } of MUSIC_STYLES) for (const seed of [4, 5]) {
    const [first] = write(createPiece(seed, "wide", { style, particleCount: 60 }), 1);
    const { left, right } = synth.render({ ...first.song, beats: 1, lines: Object.fromEntries(Object.entries(first.song.lines).map(([id, line]) => [id, line.filter((n) => n[0] < 1).map((n) => [n[0], Math.min(n[1], 1 - n[0]), n[2], n[3]] as typeof n)])), parts: Object.fromEntries(Object.entries(first.song.parts).map(([id, { drawn: _, ...part }]) => [id, part])) });
    let peak = 0;
    for (let i = 0; i < 48000 * 60 / first.song.bpm; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    expect([style, seed, peak > 0.004]).toEqual([style, seed, true]);
  }
}, 60000);

test("the synth says what is wrong with a song", () => {
  const { song } = write(createPiece(1, "wide"), 1)[0];
  expect(() => synth.render({ ...song, bpm: -1 })).toThrow("bpm");
  expect(synth.render(song).left.length).toBeGreaterThan(0);
});

test("any part can be left out, alone or with others", () => {
  for (const off of [["drums"], ["bass"], ["chords"], ["melody"], ["drums", "bass"], ["bass", "chords", "melody"]]) for (const style of ["house", "robot"] as const) {
    const [a, b] = write(createPiece(48213, "wide", { style, particleCount: 100, energy: 0.7, ...Object.fromEntries(off.map((k) => [k, 0])) }), 2);
    if (style === "robot" || off.length > 1) check(b);
    const ids = new Set([a, b].flatMap((s) => Object.keys(s.song.parts)));
    if (off.includes("drums")) for (const id of ["kick", "snare", "hat", "open", "perc", "tom", "boom", "rise"]) expect(ids.has(id)).toBe(false);
    if (off.includes("melody")) expect(a.cues.length + b.cues.length).toBe(0);
    expect(ids.has("bass")).toBe(!off.includes("bass"));
    if (off.includes("chords")) for (const id of ["chords", "pad", "arp", "air"]) expect(ids.has(id)).toBe(false);
  }
}, 120000);
