import { expect, test } from "bun:test";
import { CONTROLS, cleanSetting, createPiece, MUSIC_STYLES, Piece } from "./settings";
import { pieceFromQuery, pieceToQuery } from "./share";
import { FlowSim } from "./sim";
import { PIECES } from "./fixtures";

const run = (piece: Piece, steps: number) => { const s = new FlowSim(piece); while (s.step < steps) s.advance(); return s; };

test("two simulations of one piece agree exactly", () => {
  for (const [name, piece] of Object.entries(PIECES)) {
    const a = run(piece, 600), b = run(createPiece(piece.seed, piece.aspect, piece.overrides), 600);
    expect([name, Array.from(a.x), Array.from(a.y)]).toEqual([name, Array.from(b.x), Array.from(b.y)]);
    expect(a.colorOf(0)).toEqual(b.colorOf(0));
  }
});

test("particles stay in the world and keep to the speed limit", () => {
  for (const piece of Object.values(PIECES)) {
    const s = run(piece, 900);
    for (let i = 0; i < s.count; i++) {
      expect(s.x[i] >= 0 && s.x[i] <= s.width && s.y[i] >= 0 && s.y[i] <= s.height).toBe(true);
      expect(Math.hypot(s.vx[i], s.vy[i])).toBeLessThanOrEqual(piece.settings.speed + 1e-9);
      const [h, sat, bri] = s.colorOf(i);
      expect(h >= -2 && h <= 361 && sat >= 0 && sat <= 100 && bri >= 0 && bri <= 100).toBe(true);
    }
  }
});

test("every rolled value is one its control allows", () => {
  for (let seed = 0; seed < 3000; seed++) {
    const { settings } = createPiece(seed, seed % 2 ? "wide" : "tall");
    for (const { key } of CONTROLS) expect([seed, key, settings[key]]).toEqual([seed, key, cleanSetting(key, settings[key])]);
  }
});

test("a choice changes only itself, except that style brings its tempo, swing and scale", () => {
  const plain = createPiece(48213, "wide").settings;
  expect(createPiece(48213, "wide", { energy: 1 }).settings).toEqual({ ...plain, energy: 1 });
  const other = plain.style === "house" ? "downtempo" : "house";
  const { bpm, scale, swing, style, ...rest } = createPiece(48213, "wide", { style: other }).settings;
  const { bpm: _b, scale: _s, swing: _w, style: _t, ...plainRest } = plain;
  expect(style).toBe(other);
  expect(rest).toEqual(plainRest);
});

test("rarities match the original odds", () => {
  const N = 20000, count = (f: (p: Piece) => boolean) => { let n = 0; for (let i = 0; i < N; i++) if (f(createPiece(i, "wide"))) n++; return (n / N) * 100; };
  const near = (got: number, want: number, by: number) => expect(Math.abs(got - want)).toBeLessThan(by);
  near(count((p) => p.settings.shape !== "none"), (5 / 101) * 100, 0.8);
  near(count((p) => p.settings.flow === "circling"), (2 / 101) * 100, 0.5);
  near(count((p) => p.settings.fade > 0), (19 / 101) * 100, 1.2);
  near(count((p) => p.settings.colorMode === "shift" || p.settings.colorMode === "solid"), (11 / 101) * 100, 1);
  near(count((p) => p.settings.size >= 13), 15, 1);
});

test("rare styles turn up about once in ten, and the others equally often", () => {
  const N = 20000, seen: Record<string, number> = {};
  for (let i = 0; i < N; i++) { const { style } = createPiece(i, "wide").settings; seen[style] = (seen[style] ?? 0) + 100 / N; }
  for (const { value, odds } of MUSIC_STYLES) expect(Math.abs(seen[value] - odds)).toBeLessThan(1.2);
});

test("a share link gives the same piece back", () => {
  for (const piece of Object.values(PIECES)) expect(pieceFromQuery("?" + pieceToQuery(piece))).toEqual({ piece, outdated: false });
});

test("a damaged link is ignored or cleaned", () => {
  for (const bad of ["", "?seed=", "?seed=abc", "?seed=-4", "?seed=99999999999"]) expect(pieceFromQuery(bad)).toBeNull();
  const p = pieceFromQuery("?seed=5&energy=99&style=polka&rotate=maybe&size=NaN&view=round&nope=1")!;
  expect(p.piece.overrides).toEqual({ energy: 1 });
  expect(p.piece.aspect).toBe("wide");
  expect(p.outdated).toBe(true);
});
