/**
 * Every variable a visitor can change, and the odds each one is rolled with.
 * The control panel is drawn from CONTROLS, share links are checked against it.
 */
import { chance, createRng, deriveSeed, pick, randFloat, randInt, Rng } from "./random";

/** Raise when the same seed would no longer give the same piece. Share links carry it. */
export const ENGINE_VERSION = 2;

/** The size of the drawing in its own units: one unit is one pixel of the 400x400 originals. */
export const WORLDS = {
  wide: { width: 1200, height: 675 },
  tall: { width: 720, height: 960 },
} as const;
export type Aspect = keyof typeof WORLDS;
const ORIGINAL_AREA = 400 * 400;

export type ColorMode = "free" | "family" | "shift" | "solid";
export type FlowMode = "field" | "straight" | "circling";
export type OverlayShape = "none" | "circle" | "triangle" | "square";
export type MusicStyle =
  | "house" | "downtempo" | "ambient" | "robot" | "roundbass" | "sunrise"
  | "acid" | "cathedral" | "breaks" | "musicbox";
export type ScaleName = "minor" | "dorian" | "major" | "lydian" | "pentatonic" | "phrygian";

/** The values that make a piece. All are fixed while it plays. */
export interface Settings {
  particleCount: number;
  /** Diameter of a particle, in world units. The original calls it radiusSize. */
  size: number;
  /** World units per original frame, 30 of which make a second. */
  speed: number;
  /** 0 = knotted paths, 1 = long sweeping ones. */
  smoothness: number;
  colorMode: ColorMode;
  flow: FlowMode;
  /** How quickly the field itself changes: 0 = every particle keeps to the same paths. */
  drift: number;
  /** The whole field slowly turns. */
  rotate: boolean;
  /** Particles grow and shrink. */
  breathe: boolean;
  blackBackground: boolean;
  /** Percent of background painted over each original frame. 0 = trails never fade. */
  fade: number;
  shape: OverlayShape;
  /** How much a particle swells while its note sounds. 0 = off. */
  notePulse: number;

  style: MusicStyle;
  /** 0 = sparse and calm, 1 = full drums and busy arps. The flow moves around this. */
  energy: number;
  /** 0 = dark and muffled, 1 = open and bright. The flow moves around this. */
  brightness: number;
  /** 0 = a groove keeps to its patterns, 1 = drums, bass and arps change all the time. */
  variation: number;
  bpm: number;
  /** How late every second sixteenth comes. 0 = straight. */
  swing: number;
  /** 0 = clean, 1 = driven and torn. */
  grit: number;
  /** 0 = close and dry, 1 = far away in a large room. */
  space: number;
  /** How much the synths sway and open by themselves. */
  movement: number;
  /** 0 = C ... 11 = B. */
  root: number;
  scale: ScaleName;
  /** How many particles play the melody. They are particles 0 to voices - 1. */
  voices: number;
  drums: number;
  bass: number;
  chords: number;
  melody: number;
}
export type SettingKey = keyof Settings;

/** Rolled from the seed only, never shown in the panel. Names follow the original code. */
export interface HiddenTraits {
  angMult: number;
  angTurn: number;
  colorScheme: number;
  sat: number;
  brt: number;
  huSpeed: number;
  huMin: number;
  huMax: number;
  backgroundShifts: boolean;
  sameBreathing: boolean;
  sameBreathingRate: boolean;
  shapeColorShifts: boolean;
  shapeIsWhite: boolean;
}

/** Everything needed to draw and play one generation again, on any device. */
export interface Piece {
  seed: number;
  aspect: Aspect;
  /** Only what the visitor chose. The rest of `settings` was rolled. */
  overrides: Partial<Settings>;
  settings: Settings;
  hidden: HiddenTraits;
}

interface Base { key: SettingKey; label: string; hint: string; group: "visual" | "sound"; advanced: boolean }
export interface RangeControl extends Base {
  kind: "range"; min: number; max: number; step: number;
  /** "percent" shows 0..1 as 0-100%. */
  show?: "percent" | "bpm";
}
export interface ChoiceControl extends Base { kind: "choice"; options: { value: string | number; label: string }[] }
export interface ToggleControl extends Base { kind: "toggle" }
export type Control = RangeControl | ChoiceControl | ToggleControl;

/**
 * How often each style is rolled, out of 100, and what belongs to it. The last
 * four are the rare ones. New styles go last, so the others keep their place.
 */
export const MUSIC_STYLES: readonly {
  value: MusicStyle; label: string; odds: number; bpm: readonly [number, number]; swing: readonly [number, number]; scales: readonly ScaleName[];
}[] = [
  { value: "house", label: "Melodic house", odds: 15, bpm: [114, 122], swing: [0.1, 0.35], scales: ["minor", "minor", "dorian", "major"] },
  { value: "downtempo", label: "Downtempo", odds: 15, bpm: [82, 94], swing: [0.35, 0.65], scales: ["dorian", "minor", "major", "pentatonic"] },
  { value: "ambient", label: "Ambient techno", odds: 15, bpm: [104, 112], swing: [0, 0.1], scales: ["minor", "lydian", "pentatonic", "dorian"] },
  { value: "robot", label: "Robot throat", odds: 15, bpm: [136, 144], swing: [0, 0.12], scales: ["minor", "phrygian", "phrygian", "minor"] },
  { value: "roundbass", label: "Round bass", odds: 15, bpm: [94, 108], swing: [0.4, 0.8], scales: ["dorian", "dorian", "minor", "major"] },
  { value: "sunrise", label: "Sunrise", odds: 15, bpm: [72, 86], swing: [0, 0.2], scales: ["lydian", "major", "major", "pentatonic"] },
  { value: "acid", label: "Acid rain", odds: 2.5, bpm: [124, 132], swing: [0.05, 0.3], scales: ["phrygian", "minor"] },
  { value: "cathedral", label: "Cathedral", odds: 2.5, bpm: [62, 72], swing: [0, 0], scales: ["dorian", "minor", "lydian"] },
  { value: "breaks", label: "Liquid breaks", odds: 2.5, bpm: [162, 172], swing: [0, 0.2], scales: ["minor", "dorian", "major"] },
  { value: "musicbox", label: "Music box", odds: 2.5, bpm: [84, 98], swing: [0.2, 0.5], scales: ["major", "lydian", "pentatonic"] },
];
export const musicStyle = (style: MusicStyle) => MUSIC_STYLES.find((s) => s.value === style)!;

/** `at` is 0..1. */
function styleAt(at: number): MusicStyle {
  let left = at * MUSIC_STYLES.reduce((sum, s) => sum + s.odds, 0);
  for (const { value, odds } of MUSIC_STYLES) if ((left -= odds) < 0) return value;
  return "house";
}

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const percent = { kind: "range", min: 0, max: 1, step: 0.01, show: "percent" } as const;
const visual = { group: "visual", advanced: false } as const;
const visualMore = { group: "visual", advanced: true } as const;
const sound = { group: "sound", advanced: false } as const;
const soundMore = { group: "sound", advanced: true } as const;

export const CONTROLS: readonly Control[] = [
  { ...visual, key: "particleCount", kind: "range", min: 40, max: 2000, step: 10, label: "Particles", hint: "How many paths are drawn at once" },
  { ...visual, key: "size", kind: "range", min: 1, max: 28, step: 1, label: "Size", hint: "How thick each path is" },
  { ...visual, key: "speed", kind: "range", min: 0.5, max: 4, step: 0.05, label: "Speed", hint: "How fast particles travel" },
  { ...visual, ...percent, key: "smoothness", label: "Smoothness", hint: "Knotted paths or long sweeping ones" },
  { ...visual, key: "colorMode", kind: "choice", label: "Colour", hint: "How particles pick their colours", options: [
    { value: "free", label: "Every colour" }, { value: "family", label: "One hue" },
    { value: "shift", label: "Shifting hue" }, { value: "solid", label: "Shifting solid" } ] },
  { ...visualMore, key: "flow", kind: "choice", label: "Flow", hint: "Straight and circling were rare traits", options: [
    { value: "field", label: "Flow field" }, { value: "straight", label: "Straight" }, { value: "circling", label: "Circling" } ] },
  { ...visualMore, ...percent, key: "drift", label: "Drift", hint: "How quickly the field itself changes" },
  { ...visualMore, key: "rotate", kind: "toggle", label: "Rotating field", hint: "The whole field slowly turns" },
  { ...visualMore, key: "breathe", kind: "toggle", label: "Breathing size", hint: "Particles grow and shrink" },
  { ...visualMore, key: "blackBackground", kind: "toggle", label: "Black background", hint: "Near-black behind the paths" },
  { ...visualMore, key: "fade", kind: "range", min: 0, max: 10, step: 0.1, label: "Trail fade", hint: "0 keeps every trail" },
  { ...visualMore, key: "shape", kind: "choice", label: "Overlay shape", hint: "The rarest trait of the originals", options: [
    { value: "none", label: "None" }, { value: "circle", label: "Circle" },
    { value: "triangle", label: "Triangle" }, { value: "square", label: "Square" } ] },
  { ...visualMore, ...percent, key: "notePulse", label: "Note pulse", hint: "How much a particle swells while its note plays" },
  { ...sound, key: "style", kind: "choice", label: "Style", hint: "Sets the tempo, drums and synths. The rare ones turn up once in ten",
    options: MUSIC_STYLES.map(({ value, label, odds }) => ({ value, label: odds < 5 ? `${label} (rare)` : label })) },
  { ...sound, ...percent, key: "energy", label: "Energy", hint: "Sparse and calm, or full and busy" },
  { ...sound, ...percent, key: "brightness", label: "Brightness", hint: "Dark and muffled, or open and bright" },
  { ...sound, ...percent, key: "variation", label: "Variation", hint: "A steady groove, or patterns that keep changing" },
  { ...soundMore, key: "bpm", kind: "range", min: 60, max: 175, step: 1, show: "bpm", label: "Tempo", hint: "Beats per minute" },
  { ...soundMore, ...percent, key: "swing", label: "Swing", hint: "Straight and even, or loose and shuffled" },
  { ...soundMore, ...percent, key: "grit", label: "Grit", hint: "Clean, or driven and torn" },
  { ...soundMore, ...percent, key: "space", label: "Space", hint: "Close and dry, or far away in a large room" },
  { ...soundMore, ...percent, key: "movement", label: "Movement", hint: "How much the synths sway and open by themselves" },
  { ...soundMore, key: "root", kind: "choice", label: "Key", hint: "The home note", options: NOTE_NAMES.map((label, value) => ({ value, label })) },
  { ...soundMore, key: "scale", kind: "choice", label: "Scale", hint: "The notes particles may play", options: [
    { value: "minor", label: "Minor" }, { value: "dorian", label: "Dorian" }, { value: "major", label: "Major" },
    { value: "lydian", label: "Lydian" }, { value: "pentatonic", label: "Pentatonic" }, { value: "phrygian", label: "Phrygian" } ] },
  { ...soundMore, key: "voices", kind: "range", min: 1, max: 6, step: 1, label: "Melody particles", hint: "How many particles play the melody" },
  { ...soundMore, ...percent, key: "drums", label: "Drums", hint: "Level of the drums" },
  { ...soundMore, ...percent, key: "bass", label: "Bass", hint: "Level of the bass" },
  { ...soundMore, ...percent, key: "chords", label: "Chords", hint: "Level of the pads and chords" },
  { ...soundMore, ...percent, key: "melody", label: "Melody", hint: "Level of the particles' notes" },
];

export const controlFor = (key: SettingKey) => CONTROLS.find((c) => c.key === key)!;

/** A value the control allows, or undefined when it makes no sense. */
export function cleanSetting(key: SettingKey, value: unknown): Settings[SettingKey] | undefined {
  const c = CONTROLS.find((x) => x.key === key);
  if (!c) return undefined;
  if (c.kind === "toggle") return typeof value === "boolean" ? value : undefined;
  if (c.kind === "choice") return c.options.find((o) => o.value === value)?.value as Settings[SettingKey] | undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const steps = Math.round((Math.min(c.max, Math.max(c.min, value)) - c.min) / c.step);
  return +(c.min + steps * c.step).toFixed(4);
}

export function cleanOverrides(input: Record<string, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {};
  for (const { key } of CONTROLS) {
    if (!(key in input)) continue;
    const value = cleanSetting(key, input[key]);
    if (value !== undefined) out[key] = value;
  }
  return out as Partial<Settings>;
}

// `inc` (noise distance between neighbouring cells) and `zOffInc` (field change
// per row) span decades, so the panel shows them on curves.
const INC_ROUGH = 0.7;
const INC_SMOOTH = 0.005;
const DRIFT_MAX = 0.007;
export const smoothnessToInc = (s: number) => INC_ROUGH * Math.pow(INC_SMOOTH / INC_ROUGH, s);
export const incToSmoothness = (inc: number) => Math.log(inc / INC_ROUGH) / Math.log(INC_SMOOTH / INC_ROUGH);
export const driftToZOffInc = (d: number) => DRIFT_MAX * d * d;
export const zOffIncToDrift = (z: number) => Math.sqrt(z / DRIFT_MAX);

/** The original's particle odds. Its counts were for 400x400, so they grow with the area. */
function rollParticles(rng: Rng, aspect: Aspect) {
  let count = randInt(rng, 50, 200);
  let speed = randInt(rng, 1, 3);
  let size: number;
  const odds = randInt(rng, 1, 100);
  if (odds <= 15) {
    size = randInt(rng, 1, 3);
    speed = 1.25;
    count = randInt(rng, 100, 230);
  } else if (odds <= 85) {
    size = randInt(rng, 4, 12);
  } else {
    size = randInt(rng, 13, 28);
    count = randInt(rng, 30, 55);
  }
  const { width, height } = WORLDS[aspect];
  return { size, speed, particleCount: (count * width * height) / ORIGINAL_AREA };
}

function rollHueRange(rng: Rng): [number, number] {
  if (chance(rng, 25)) return pick(rng, [[0, 40], [35, 65], [80, 160], [170, 245], [240, 310], [295, 355]] as [number, number][]);
  for (;;) {
    const a = randInt(rng, 0, 329);
    const b = randInt(rng, 30, 359);
    if (b - a >= 30) return [a, b];
  }
}

/** The one place a piece is made. The same arguments always give the same piece. */
export function createPiece(seed: number, aspect: Aspect, chosen: Partial<Settings> = {}): Piece {
  const overrides = cleanOverrides(chosen as Record<string, unknown>);
  const v = createRng(deriveSeed(seed, "visual"));

  // Everything is rolled, in a fixed order, before any choice is applied: a
  // visitor's choice changes that setting and leaves the other rolls alone.
  const { size, speed, particleCount } = rollParticles(v, aspect);
  const useHu = chance(v, 10);
  const useSingleColor = chance(v, 50);
  const useSingleColorScheme = chance(v, 60);
  const breathe = chance(v, 15);
  const rotate = chance(v, 10);
  const backgroundShifts = !chance(v, 25);
  const smooth = chance(v, 35);
  const blackBackground = chance(v, 5);
  const fades = chance(v, 18);
  const fadeAmount = randFloat(v, 0.5, 1);
  const hasShape = chance(v, 4);
  const shapeRoll = randInt(v, 1, 10);
  const goesStraight = chance(v, 3);
  const circling = chance(v, 1);
  const zeroDrift = chance(v, 1);
  const highDrift = chance(v, 1);
  const lowInc = chance(v, 4);
  let zOffInc = randFloat(v, 0.00008, 0.0009);
  if (highDrift) zOffInc = 0.007;
  if (zeroDrift) zOffInc = 0;
  let inc = randFloat(v, 0.07, 0.7);
  if (lowInc) inc = 0.005;
  if (smooth) { zOffInc = 0.00005; inc = 0.05; }
  const [huMin, huMax] = rollHueRange(v);
  const turning = rotate || circling;
  const hidden: HiddenTraits = {
    angMult: turning ? randInt(v, 0, 25) : randInt(v, 0, 10),
    angTurn: randInt(v, 0, 10),
    colorScheme: randInt(v, 0, 359),
    sat: randInt(v, 75, 100),
    brt: randInt(v, 55, 100),
    huSpeed: randFloat(v, 0.5, 2),
    huMin, huMax,
    backgroundShifts,
    sameBreathing: chance(v, 50),
    sameBreathingRate: chance(v, 50),
    shapeColorShifts: chance(v, 35),
    shapeIsWhite: chance(v, 50),
  };

  const m = createRng(deriveSeed(seed, "music"));
  const rolledStyle = styleAt(m());
  const bpmRoll = m();
  const scaleRoll = m();
  // Tempo, swing and scale belong to the style that will be heard, chosen or rolled.
  const style = overrides.style ?? rolledStyle;
  const { bpm: [slow, fast], swing: [straight, loose], scales } = musicStyle(style);

  const rolled: Settings = {
    particleCount, size, speed,
    smoothness: incToSmoothness(inc),
    colorMode: useHu ? (useSingleColor ? "solid" : "shift") : useSingleColorScheme ? "family" : "free",
    flow: circling ? "circling" : goesStraight ? "straight" : "field",
    drift: zOffIncToDrift(zOffInc),
    rotate, breathe, blackBackground,
    fade: fades ? fadeAmount : 0,
    shape: !hasShape ? "none" : shapeRoll <= 2 ? "square" : shapeRoll <= 5 ? "triangle" : "circle",
    notePulse: 0.35,
    style,
    energy: randFloat(m, 0.3, 0.8),
    brightness: randFloat(m, 0.3, 0.7),
    bpm: slow + bpmRoll * (fast - slow),
    root: randInt(m, 0, 11),
    scale: scales[Math.floor(scaleRoll * scales.length)],
    voices: randInt(m, 2, 4),
    drums: 0.8, bass: 0.8, chords: 0.8, melody: 0.8,
    variation: randFloat(m, 0.35, 0.8),
    swing: straight + m() * (loose - straight),
    grit: randFloat(m, 0.3, 0.7),
    space: randFloat(m, 0.3, 0.7),
    movement: randFloat(m, 0.3, 0.7),
  };
  const settings = { ...(cleanOverrides(rolled as unknown as Record<string, unknown>) as Settings), ...overrides };
  return { seed: seed >>> 0, aspect, overrides, settings, hidden };
}

/** A new seed for a new generation. The only unseeded roll. Short enough to read out. */
export const newSeed = () => Math.floor(Math.random() * 1_000_000);
