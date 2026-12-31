/**
 * The styles as data: which instruments they may use, and the rhythms their
 * players start from. The composer never loops these. It draws its own bars
 * from them, for every piece and again while a piece goes on.
 *
 * Gains were set by measuring each instrument alone, then need ears.
 */
import type { MusicStyle, ScaleName } from "../settings";
import library from "./library.json";
import type { Sound } from "./score";

/** What can turn a knob. `light` moves with the field, the others hold still for a piece. */
export type Macro = "light" | "grit" | "space" | "movement" | "roll";
/** A fixed value, or two ends and what moves the knob between them. "roll" is a dice throw for each piece. */
export type Turn = number | readonly [Macro, number, number];

export interface Instrument {
  sound: SoundName;
  gain: number;
  pan?: number;
  width?: number;
  knobs?: Record<string, Turn>;
  /** Decibels it steps back for each kick. */
  duck?: number;
  /** For a sound without a room of its own: how much room `space` adds, at most. */
  room?: number;
}
/** A drum of a kit. */
export interface Drum extends Instrument { key: number }

/**
 * Rhythms are written as one bar of sixteenths. In `cores` a digit is a hit, 9
 * the loudest. In `color` a digit is how likely an extra, softer hit is there.
 */
export interface Lane {
  cores: readonly string[];
  color: string;
  /** Heat (0..1) from which the core plays. Its first hit on the first beat always does. */
  need: number;
}
export type Fill = "roll" | "toms" | "drop" | "stutter" | "open" | "hush";

/**
 * Bass lines, as one or two bars of sixteenths. 0 root, 5 fifth, 8 octave,
 * c another chord note, s a step along the scale, g a ghost of the note before,
 * a a note that leads into the next bar. "-" holds, "." rests.
 */
export type Riff = string;

export interface StyleSpec {
  /** Bars that a chord lasts. One is chosen for each piece. */
  barsPerChord: readonly number[];
  /** Order in which a chord's notes are used: third, fifth, seventh, colour. */
  voicing: readonly ("3" | "5" | "7" | "9")[];
  progressions?: Partial<Record<ScaleName, readonly (readonly number[])[]>>;
  kits: readonly { kick: Drum; snare: Drum; hat: Drum; open: Drum; perc: Drum; tom?: Drum }[];
  kick: Lane; snare: Lane; hat: Lane; open: Lane; perc: Lane;
  fills: readonly Fill[];
  /** Hats may hurry: chance of a short roll in a busy bar. */
  hatRolls: number;
  bass: {
    /** "riff" plays the riffs. "talk" also moves a mouth. "acid" makes up sixteen steps and lets them slide. */
    kind: "riff" | "talk" | "acid";
    players: readonly Instrument[];
    riffs: readonly Riff[];
    /** Lowest place for the root. */
    from: number;
    sub?: Instrument;
  };
  chords: {
    players: readonly Instrument[];
    /** Digits are hits as in a lane. A hit lasts until the next one, or `short` sixteenths. */
    rhythms: readonly string[];
    short?: number;
    notes: number;
    range: readonly [number, number];
    /** Heat from which it plays. */
    need?: number;
  };
  /** Second chord instrument, held softly underneath. */
  pad?: Instrument;
  arp: {
    players: readonly Instrument[];
    range: readonly [number, number];
    /** Heat from which it plays, and its notes in a bar when calm and when full. */
    need: number; least: number; most: number; length: number;
  };
  melody: {
    /** Lowest place for the home note. The melody spans an octave and a half up from it. */
    from: number;
    /** Notes in a bar, all voices together, when calm and when full. */
    least: number; most: number;
    /** Longest note, in sixteenths. */
    longest: number;
  };
  /** One is chosen for each piece. */
  leads: readonly Instrument[];
  /** A bed of filtered noise under everything: gain. */
  air?: number;
  boom?: Instrument;
  rise?: Instrument;
}

/** Our own: filtered noise that breathes in and out. */
const AIR: Sound = {
  title: "Air", rules: 2,
  knobs: { colour: { name: "Colour", low: 200, high: 8000, start: 1500, scale: "log" } },
  voice: [
    { as: "amp", do: "gate", attack: 900, release: 1200 },
    { as: "wind", do: "noise" },
    { as: "soft", do: "low", in: "wind", cutoff: "colour", resonance: 0.1 },
    { as: "thin", do: "high", in: "soft", cutoff: 250 },
  ],
  out: "thin * amp * vel", ends: "amp",
};

export type SoundName = keyof typeof library | "air";
export const SOUNDS = { ...library, air: AIR } as unknown as Record<SoundName, Sound>;

const punch = (key: number, gain: number, more: Partial<Drum> = {}): Drum => ({ sound: "punch_kit", key, gain, ...more,
  knobs: { slam: ["grit", 0.2, 0.9], tune: ["roll", -2, 3], length: ["roll", 0.2, 0.6], bright: ["light", 0.25, 0.75], room: ["space", 0.02, 0.35], ...more.knobs } });
const dusty = (key: number, gain: number, more: Partial<Drum> = {}): Drum => ({ sound: "dusty_kit", key, gain, ...more,
  knobs: { dust: ["grit", 0.15, 0.8], tune: ["roll", -3, 2], loose: ["roll", 0.15, 0.6], cloth: ["light", 0.6, 0.1], room: ["space", 0.05, 0.4], ...more.knobs } });
const deep = (key: number, gain: number, more: Partial<Drum> = {}): Drum => ({ sound: "deep_kit", key, gain, ...more,
  knobs: { boom: ["roll", 0.2, 0.6], tune: ["roll", -2, 3], snap: ["grit", 0.2, 0.7], shine: ["light", 0.2, 0.75], room: ["space", 0.05, 0.45], ...more.knobs } });

const sunrise = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "sunrise_pad", gain, ...more,
  knobs: { colour: ["light", 500, 5200], wide: 0.5, motion: ["movement", 0.1, 0.9], air: ["roll", 0.1, 0.4], room: ["space", 0.15, 0.65], ...more.knobs } });
const keys = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "evening_keys", gain, ...more,
  knobs: { bark: ["grit", 0.15, 0.8], bell: ["roll", 0.2, 0.6], tone: ["light", 900, 5000], tremolo: ["movement", 0, 0.8], speed: ["roll", 2.5, 6], room: ["space", 0.08, 0.5], ...more.knobs } });
const harp = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "paper_harp", gain, ...more,
  knobs: { bright: ["light", 0.15, 0.85], metal: ["roll", 0, 0.35], nail: ["grit", 0.1, 0.6], ring: ["movement", 700, 2200], room: ["space", 0.1, 0.6], ...more.knobs } });
const silver = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "silver_voice", gain, ...more,
  knobs: { tone: ["light", 900, 5500], glide: ["roll", 20, 110], vibrato: ["movement", 0.1, 0.65], breath: ["roll", 0.05, 0.35], edge: ["grit", 0, 0.6], echo: ["space", 0.1, 0.6], ...more.knobs } });
const glass = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "glass_steps", gain, ...more,
  knobs: { bright: ["light", 900, 6000], length: ["roll", 110, 320], glass: ["roll", 0.2, 0.7], answer: ["space", 0.15, 0.7], wide: ["movement", 0.2, 0.7], snap: ["grit", 0.2, 0.75], ...more.knobs } });
const stab = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "hall_stab", gain, ...more,
  knobs: { colour: ["light", 450, 3200], opens: ["movement", 0.2, 0.8], length: ["roll", 110, 260], rich: 0.4, dirt: ["grit", 0.05, 0.7], room: ["space", 0.15, 0.65], ...more.knobs } });
const choir = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "small_choir", gain, ...more,
  knobs: { vowel: ["light", 0.1, 0.8], singers: 0.5, breath: ["roll", 0.1, 0.4], vibrato: ["movement", 0.1, 0.6], room: ["space", 0.25, 0.75], ...more.knobs } });
const bell = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "bronze_bell", gain, ...more,
  knobs: { ring: ["roll", 1200, 3200], mallet: ["light", 0.15, 0.75], shimmer: ["movement", 0.1, 0.6], room: ["space", 0.2, 0.7], ...more.knobs } });
const blushing = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "blushing_bells", gain, ...more,
  knobs: { shy: ["light", 0.75, 0.2], crowd: 0.45, glint: ["roll", 0.2, 0.6], ring: ["movement", 500, 1200], chapel: ["space", 0.15, 0.7], ...more.knobs } });
const thaw = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "thaw_box", gain, ...more,
  knobs: { thaw: ["movement", 0.1, 0.7], ring: ["roll", 0.3, 0.7], nail: ["light", 0.15, 0.7], cracks: ["grit", 0.05, 0.6], cave: ["space", 0.1, 0.65], ...more.knobs } });
const round = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "round_bass", gain, ...more,
  knobs: { tone: ["light", 280, 1700], finger: ["roll", 0.25, 0.7], growl: ["grit", 0.05, 0.65], weight: ["roll", 0.25, 0.5], ...more.knobs } });
const sub = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "sub", gain, ...more,
  knobs: { cutoff: ["light", 110, 320], drive: ["grit", 0.15, 0.7], octave: ["roll", 0.25, 0.6], ...more.knobs } });
const growl = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "growl", gain, room: 0.12, ...more,
  knobs: { cutoff: ["light", 180, 900], fm: 0, resonance: ["movement", 0.1, 0.5], drive: ["grit", 0.2, 0.85], thick: 0.7, detune: ["roll", 8, 22], ...more.knobs } });
const boom = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "long_boom", gain, ...more,
  knobs: { length: ["space", 700, 1900], knock: ["roll", 0.2, 0.6], fall: ["roll", 0.2, 0.6], dirt: ["grit", 0.05, 0.6], ...more.knobs } });
const rise = (gain: number, more: Partial<Instrument> = {}): Instrument => ({ sound: "lift_off", gain, ...more,
  knobs: { climb_in: 16, climb: ["roll", 5, 12], wind: ["roll", 0.4, 0.8], flutter: ["movement", 0.1, 0.8], landing: 0.3, room: ["space", 0.2, 0.7], ...more.knobs } });

/** Four on the floor, rolling offbeat bass, wide pads and glassy arps. */
const HOUSE: StyleSpec = {
  barsPerChord: [1, 1, 2],
  voicing: ["3", "5", "7", "9"],
  kits: [
    { kick: punch(36, 0.66), snare: punch(39, 0.98), hat: punch(42, 0.83, { pan: 0.12 }), open: punch(46, 0.66, { pan: 0.12 }), perc: deep(37, 0.72, { pan: -0.35 }), tom: punch(45, 0.54) },
    { kick: punch(36, 0.66), snare: deep(39, 0.86), hat: deep(42, 1.1, { pan: 0.1 }), open: deep(46, 0.9, { pan: 0.1 }), perc: dusty(70, 1.2, { pan: -0.3 }), tom: deep(45, 0.66) },
  ],
  kick: { cores: ["9...8...9...8...", "9...8...9...8..5", "9...8...9..58...", "9...8...9...8.4."], color: "...2..1...2...33", need: 0.16 },
  snare: { cores: ["....8.......9...", "....8.......9...", "............9..."], color: ".1....13.1....23", need: 0.28 },
  hat: { cores: ["5.4.5.4.5.4.5.4.", "4.434.434.434.43", "..4...4...4...4.", "5434543454345434"], color: "1111111111111111", need: 0.38 },
  open: { cores: ["..8...8...8...8.", "..8...7...8...7.", "......8.......8.", "..8.......8....."], color: "...............1", need: 0.12 },
  perc: { cores: ["...6..5.....6...", "..5..5....5..5..", "6..6..6...6..6..", ".....5.....5...5", "................"], color: ".1.2.1.2.1.2.1.2", need: 0.45 },
  fills: ["roll", "toms", "drop", "open", "hush"],
  hatRolls: 0.1,
  bass: {
    kind: "riff", from: 31,
    players: [round(0.78, { duck: 6, knobs: { ring: 420 } }), growl(0.4, { duck: 6 }), sub(0.3, { duck: 5, knobs: { cutoff: ["light", 200, 700] } })],
    riffs: ["..0-..0-..0-..0-", "..00..0...00..8.", ".00..00..00..05.", "..0-.00-..0-.50-", "0..0..0.0..0..8.", "..0.8.0...0.8.5."],
  },
  chords: { players: [sunrise(0.6, { duck: 7, knobs: { fade: 450 } }), sunrise(0.54, { duck: 8, knobs: { rise: 90, fade: 350 } }), stab(0.35, { duck: 4 })], rhythms: ["9...............", "9..7..7.........", "9.....7...7....."], notes: 3, range: [52, 74] },
  arp: { players: [glass(0.37, { duck: 3, pan: -0.15 }), harp(0.52, { duck: 3, pan: -0.15 }), keys(0.68, { duck: 3, pan: -0.15 })], range: [60, 84], need: 0.3, least: 5, most: 13, length: 0.9 },
  melody: { from: 57, least: 1.4, most: 5.5, longest: 6 },
  leads: [silver(0.59), harp(0.98), keys(1.1)],
  boom: boom(0.47),
  rise: rise(0.2),
};

/** Dusty, behind the beat: broken kicks, electric piano, and room to breathe. */
const DOWNTEMPO: StyleSpec = {
  barsPerChord: [1, 2],
  voicing: ["3", "7", "9", "5"],
  kits: [
    { kick: dusty(36, 0.84), snare: dusty(38, 0.84), hat: dusty(42, 0.89, { pan: 0.18 }), open: dusty(46, 0.9, { pan: 0.18 }), perc: dusty(70, 1.2, { pan: -0.3 }), tom: dusty(45, 0.6) },
    { kick: deep(36, 0.86), snare: dusty(38, 0.84), hat: dusty(42, 0.89, { pan: -0.15 }), open: dusty(46, 0.9, { pan: -0.15 }), perc: deep(37, 0.9, { pan: 0.3 }), tom: dusty(45, 0.6) },
  ],
  kick: { cores: ["9.........8.....", "9......5..8.....", "9.....6...8....5", "9..5......8.....", "9.......5.7.....", "9.....7.......6."], color: "...2..23..2..2.3", need: 0.1 },
  snare: { cores: ["....8.......9...", "....8.......8...", "....8........8.."], color: ".2.1..23.3.1..23", need: 0.16 },
  hat: { cores: ["5.5.6.5.5.5.6.5.", "6...5...6...5...", "5.535.5.5.535.53", "..6...6...6...6.", "5..55..55..5.5.5"], color: ".1.2.2.3.1.2.2.3", need: 0.2 },
  open: { cores: ["......6.........", "..............6.", "................", "......5.......5."], color: "......2.......2.", need: 0.4 },
  perc: { cores: ["..4..4....4..4..", "4.4.4.4.4.4.4.4.", "................", "...5......5....."], color: ".1.1.1.1.1.1.1.1", need: 0.55 },
  fills: ["stutter", "drop", "roll", "hush", "open"],
  hatRolls: 0.12,
  bass: {
    kind: "riff", from: 31,
    players: [round(0.63, { duck: 4 }), sub(0.24, { duck: 4 })],
    riffs: ["0-----..0-0---..", "0----.g0--0---5.", "0---..5---0-..8.", "0-------..0---a-", "0--.0-....5--.0.", "0-....0---....a-"],
  },
  chords: { players: [keys(0.58, { duck: 3 }), keys(0.58, { duck: 3, pan: -0.08 }), { sound: "soaked_reel", gain: 0.29, duck: 4, knobs: { soak: ["grit", 0.1, 0.7], glow: ["light", 0.15, 0.8], chime: ["roll", 0.1, 0.6], dust: ["grit", 0.1, 0.5], linger: 1200 } }], rhythms: ["9......6........", "9.........6.....", "9.....6...5.....", "8..6............", "..8.......7....."], notes: 3, range: [50, 72] },
  arp: { players: [harp(0.83, { duck: 2, pan: 0.2 }), glass(0.61, { duck: 2, pan: 0.2 })], range: [60, 82], need: 0.5, least: 3, most: 8, length: 0.9 },
  melody: { from: 54, least: 0.9, most: 4, longest: 8 },
  leads: [silver(0.55, { knobs: { below: 0.4 } }), harp(0.93), thaw(0.37)],
  air: 0.05,
  boom: boom(0.47),
};

/** A pulse that never quite stops: long chords, a filter that opens for minutes. */
const AMBIENT: StyleSpec = {
  barsPerChord: [2, 4],
  voicing: ["5", "9", "7", "3"],
  progressions: { minor: [[0, 0, 5, 6], [0, 2, 0, 6], [0, 3, 5, 0]] },
  kits: [
    { kick: deep(36, 0.84), snare: deep(37, 1.2, { pan: 0.2 }), hat: deep(42, 0.99, { pan: -0.14 }), open: deep(46, 0.9, { pan: -0.14 }), perc: dusty(70, 1.2, { pan: 0.3 }), tom: deep(45, 0.55) },
    { kick: dusty(36, 0.81), snare: deep(37, 1.2, { pan: -0.2 }), hat: dusty(42, 0.77, { pan: 0.14 }), open: deep(46, 0.9), perc: deep(45, 0.37, { pan: 0.25 }) },
  ],
  kick: { cores: ["9...8...9...8...", "9.......9.......", "9...8...9...8..."], color: "......1...1...12", need: 0.24 },
  snare: { cores: ["..........6.....", "......6.........", "...6.........6..", ".......5......5.", "..6..5.....6...."], color: ".1.2.1.2.2.1.2.1", need: 0.36 },
  hat: { cores: ["..5...5...5...5.", "...4..5....4..5.", "4.434.434.434.43", "3333333333333333"], color: "1.1.1.1.1.1.1.1.", need: 0.2 },
  open: { cores: ["......5.......5.", "................", "..............5."], color: "................", need: 0.55 },
  perc: { cores: ["3.3.3.3.3.3.3.3.", "..4....4....4...", "................", "4..4..4..4..4..4"], color: "1111111111111111", need: 0.5 },
  fills: ["drop", "hush"],
  hatRolls: 0.02,
  bass: {
    kind: "riff", from: 31,
    players: [sub(0.24, { duck: 7 }), growl(0.33, { duck: 7, knobs: { cutoff: ["light", 120, 600] } })],
    riffs: ["0-------0-------", "..0-..0-..0-..0-", "0-----0-----0---", ".000.000.000.000", "0---------------"],
  },
  chords: { players: [sunrise(0.74, { duck: 6, knobs: { rise: 700, fade: 1800 } }), { sound: "swarm", gain: 0.51, duck: 6, knobs: { cloud: ["light", 0.05, 0.6], wings: ["movement", 1, 9], flutter: ["movement", 0.1, 0.6], sting: ["grit", 0.05, 0.5], shadow: 0.3, rise: 700, room: ["space", 0.25, 0.7] } }], rhythms: ["9..............."], notes: 3, range: [53, 76] },
  arp: { players: [glass(0.53, { duck: 4, pan: 0.12 }), { sound: "sour_line", gain: 0.59, duck: 4, pan: 0.12, room: 0.25, knobs: { colour: ["light", 200, 900], squelch: ["movement", 0.2, 0.6], opens: 0.3, snap: 120, slide: 0, dirt: ["grit", 0, 0.4] } }], range: [57, 81], need: 0.12, least: 6, most: 15, length: 0.8 },
  melody: { from: 58, least: 0.6, most: 2.8, longest: 12 },
  leads: [bell(0.69), blushing(0.32), silver(0.56, { knobs: { glide: 160 } })],
  air: 0.05,
  boom: boom(0.47),
  rise: rise(0.2),
};

/** Half-time and heavy: a pulse wave through two sharp bands that open like a mouth. */
const ROBOT: StyleSpec = {
  barsPerChord: [1, 2, 2],
  voicing: ["5", "3", "9", "7"],
  progressions: {
    minor: [[0, 2, 6, 0], [0, 0, 5, 6], [0, 6, 0, 2], [0, 5, 0, 6]],
    phrygian: [[0, 1, 0, 6], [0, 0, 1, 0], [0, 2, 1, 0], [0, 5, 1, 0]],
  },
  kits: [
    { kick: punch(36, 0.72, { knobs: { slam: ["grit", 0.4, 1] } }), snare: punch(38, 0.77, { knobs: { slam: ["grit", 0.4, 1] } }), hat: punch(42, 0.6, { pan: 0.15 }), open: punch(46, 0.78, { pan: 0.15 }), perc: punch(56, 0.85, { pan: -0.3 }), tom: punch(45, 0.5) },
    { kick: punch(36, 0.73), snare: punch(39, 0.97), hat: deep(42, 0.84, { pan: -0.15 }), open: punch(46, 0.78, { pan: -0.15 }), perc: deep(37, 1.1, { pan: 0.3 }), tom: punch(45, 0.5) },
  ],
  kick: { cores: ["9.........7.....", "9.....8.........", "9..7..........7.", "9.....7...7.....", "9..8..8.........", "9.............8."], color: "...2..2...3..2.3", need: 0.08 },
  snare: { cores: ["........9.......", "........9.......", "........9......."], color: ".1...1.1...2.2.2", need: 0.12 },
  hat: { cores: ["6.5.6.5.6.5.6.5.", "6..6..6.6..6..6.", "6...6...6...6...", "6.556.556.556.55"], color: ".1.2.1.3.1.2.1.3", need: 0.18 },
  open: { cores: ["......6.........", "................", "..............7.", "..........6....."], color: "..1...1...1...1.", need: 0.4 },
  perc: { cores: ["...5......5.....", "................", ".....5.....5....", "..5....5....5..."], color: ".1.1.1.1.1.1.1.1", need: 0.5 },
  fills: ["stutter", "hush", "roll", "toms", "drop"],
  hatRolls: 0.45,
  bass: {
    kind: "talk", from: 33,
    players: [{ sound: "throat", gain: 0.18, knobs: { cutoff: ["light", 300, 800], resonance: 0.3, drive: ["grit", 0.45, 1], pulse: ["roll", 0.3, 0.6] } }],
    riffs: [
      "0-----0-....0---", "0-----0-0-----..", "0---..0-..5-0-..", "0-------0-..8-..", "0--0--0-..0-0---", "0-..0---..0-5---",
      "0-----0-......0-0-------....5---", "0---0---0-----..0---0---8-..5-..", "0-----------0-0-0-----..0-0-c-..",
    ],
    sub: sub(0.22, { knobs: { cutoff: 150 } }),
  },
  chords: { players: [stab(0.35, { knobs: { colour: ["light", 350, 2200] } }), choir(0.63, { duck: 4, knobs: { rise: 90 } })], rhythms: ["................", "............8...", "8...............", "..8.......7....."], short: 3, notes: 3, range: [52, 74], need: 0.35 },
  pad: { sound: "swarm", gain: 0.24, duck: 5, knobs: { cloud: ["light", 0.05, 0.4], wings: ["movement", 1, 12], flutter: ["movement", 0.2, 0.8], sting: ["grit", 0.1, 0.6], shadow: 0.4, rise: 400, room: ["space", 0.25, 0.7] } },
  arp: { players: [glass(0.48, { pan: -0.25 }), { sound: "sour_line", gain: 0.48, pan: -0.25, room: 0.2, knobs: { colour: ["light", 220, 1200], squelch: ["movement", 0.3, 0.8], snap: 110, slide: 0, dirt: ["grit", 0.1, 0.7] } }], range: [57, 81], need: 0.6, least: 4, most: 10, length: 0.7 },
  melody: { from: 57, least: 0.4, most: 2.4, longest: 8 },
  leads: [thaw(0.3), silver(0.42, { knobs: { edge: ["grit", 0.3, 0.9] } }), bell(0.54)],
  air: 0.03,
  boom: boom(0.47),
  rise: rise(0.2),
};

/** A fat fingered bass out in front, walking, with brushes and an electric piano behind it. */
const ROUND_BASS: StyleSpec = {
  barsPerChord: [1],
  voicing: ["3", "7", "9", "5"],
  progressions: {
    dorian: [[0, 3, 0, 3], [0, 1, 0, 3], [1, 3, 0, 0], [0, 2, 1, 3]],
    minor: [[3, 6, 2, 5], [0, 5, 3, 6], [0, 3, 6, 2], [5, 3, 0, 0]],
    major: [[1, 4, 0, 5], [1, 4, 2, 5], [0, 5, 1, 4], [3, 2, 1, 4]],
  },
  kits: [
    { kick: dusty(36, 0.66), snare: dusty(38, 0.57), hat: dusty(42, 0.66, { pan: 0.2 }), open: dusty(46, 0.9, { pan: 0.2 }), perc: dusty(70, 1.2, { pan: -0.25 }), tom: dusty(45, 0.65) },
    { kick: dusty(36, 0.66), snare: deep(37, 1.2), hat: deep(42, 0.86, { pan: -0.2 }), open: deep(46, 0.9, { pan: -0.2 }), perc: dusty(39, 0.53, { pan: 0.2 }), tom: dusty(45, 0.65) },
  ],
  kick: { cores: ["8.........6.....", "8......5........", "8.........6..5..", "8.....5...5.....", "8..............5"], color: "...1..12..2..1.2", need: 0.14 },
  snare: { cores: ["....7.......8...", "....7.......7...", "....7..3.3..8...", "....7.......8..3"], color: ".2.2..34.4.2..34", need: 0.2 },
  hat: { cores: ["6...6.4.6...6.4.", "6..46..46..46..4", "6.4.6.4.6.4.6.4.", "....6.......6...", "6...6..46...6..4"], color: ".1.3.1.3.1.3.1.3", need: 0.14 },
  open: { cores: ["................", "......5.........", "..............5."], color: "......1.......2.", need: 0.5 },
  perc: { cores: ["................", "....4.......4...", "4.3.4.3.4.3.4.3."], color: ".1.1.1.1.1.1.1.1", need: 0.55 },
  fills: ["roll", "stutter", "hush", "toms"],
  hatRolls: 0.08,
  bass: {
    kind: "riff", from: 28,
    players: [round(0.99, { knobs: { ring: ["movement", 600, 1500], wide: 0.15 } })],
    riffs: [
      "0--g..s-s-c..cc.", "0--g..c-g-s--.a-", "0---s---c---a---", "0-.0..c-..s-c-a-", "0--0-gc-.gs-c-a-", "0-..5-g0..c-s-a-",
      "0--g..8-g-c-.sa-", "0---..g0s-c-..a-", "0--5..8---c.g.a-", "0-g0--c---s-g-aa",
    ],
  },
  chords: { players: [keys(0.5, { pan: -0.12 }), keys(0.5, { pan: 0.12, knobs: { bell: 0.15, bark: ["grit", 0.05, 0.5] } })], rhythms: ["9......7........", "..8....7........", "9.....7...6.....", "....7......7....", "...7......7.....", "8..............7"], short: 5, notes: 4, range: [51, 72] },
  arp: { players: [harp(0.72, { pan: 0.25 }), keys(0.92, { pan: 0.25 })], range: [62, 84], need: 0.68, least: 2, most: 6, length: 0.9 },
  melody: { from: 57, least: 0.8, most: 4.2, longest: 7 },
  leads: [silver(0.54, { knobs: { breath: 0.3, vibrato: ["movement", 0.2, 0.7] } }), keys(1.1, { pan: 0.1 }), harp(1.1)],
  air: 0.04,
};

/** Slow wide chords that open like morning, and little that hurries them. */
const SUNRISE: StyleSpec = {
  barsPerChord: [1, 1, 2],
  voicing: ["3", "7", "9", "5"],
  progressions: { major: [[3, 5, 0, 4], [3, 2, 5, 0], [0, 2, 3, 3], [3, 0, 4, 5]], lydian: [[0, 1, 0, 1], [0, 4, 1, 1], [5, 1, 0, 0], [0, 2, 1, 4]] },
  kits: [
    { kick: deep(36, 0.54), snare: deep(37, 1.1, { pan: 0.2 }), hat: dusty(42, 0.71, { pan: -0.2 }), open: deep(46, 0.9), perc: dusty(70, 0.96, { pan: 0.3 }) },
    { kick: dusty(36, 0.5), snare: deep(39, 0.47), hat: deep(42, 0.88, { pan: 0.2 }), open: deep(46, 0.9), perc: deep(37, 0.54, { pan: -0.3 }) },
  ],
  kick: { cores: ["8...............", "8.........6.....", "8.......7......."], color: "......1...1...1.", need: 0.4 },
  snare: { cores: ["........6.......", "............6...", "................"], color: "...1...1..1....1", need: 0.5 },
  hat: { cores: ["..4...4...4...4.", "4...4...4...4...", "...4..4....4..4."], color: "1.1.1.1.1.1.1.1.", need: 0.46 },
  open: { cores: ["................"], color: "..............1.", need: 0.7 },
  perc: { cores: ["4.3.4.3.4.3.4.3.", "................", "..4.......4....."], color: "1.1.1.1.1.1.1.1.", need: 0.55 },
  fills: ["hush", "drop"],
  hatRolls: 0,
  bass: {
    kind: "riff", from: 31,
    players: [sub(0.19, { duck: 2, knobs: { attack: 60, release: 400 } }), round(0.57, { duck: 2, knobs: { tone: ["light", 220, 900], finger: 0.2, ring: 2200 } })],
    riffs: ["0---------------", "0---------0-----", "0-------5-------", "0-----------a---"],
  },
  chords: { players: [sunrise(0.82, { knobs: { rise: ["roll", 260, 700], fade: 1500 } })], rhythms: ["9..............."], notes: 4, range: [52, 76] },
  arp: { players: [harp(0.64, { pan: 0.2 }), glass(0.55, { pan: 0.2, knobs: { snap: 0.1 } }), blushing(0.21, { pan: 0.2 })], range: [64, 88], need: 0.34, least: 3, most: 9, length: 1.5 },
  melody: { from: 60, least: 0.7, most: 3, longest: 12 },
  leads: [silver(0.47, { knobs: { glide: 140, below: 0.4 } }), harp(0.88), blushing(0.28), choir(0.96)],
  air: 0.05,
  boom: boom(0.47),
};

/** Rare: one squelching line that never says the same thing twice. */
const ACID: StyleSpec = {
  barsPerChord: [4, 2],
  voicing: ["5", "3", "7", "9"],
  progressions: { minor: [[0, 0, 5, 6], [0, 2, 0, 6]], phrygian: [[0, 0, 1, 0], [0, 1, 0, 6]] },
  kits: [{ kick: punch(36, 0.59), snare: punch(39, 0.89), hat: punch(42, 0.69, { pan: 0.1 }), open: punch(46, 0.48, { pan: 0.1 }), perc: punch(56, 0.58, { pan: -0.35 }), tom: punch(45, 0.51) }],
  kick: { cores: ["9...8...9...8...", "9...8...9...8.6.", "9...8..69...8..."], color: "..1...2...1...22", need: 0.12 },
  snare: { cores: ["....8.......8...", "................", "....8.......8..4"], color: ".......2.1....22", need: 0.4 },
  hat: { cores: ["5.4.5.4.5.4.5.4.", "5434543454345434", "4..44..44..44..4"], color: ".1.1.1.1.1.1.1.1", need: 0.3 },
  open: { cores: ["..8...8...8...8.", "..8...8...8...88"], color: "................", need: 0.16 },
  perc: { cores: ["...6..6....6..6.", "................", "6..6....6..6...."], color: "1.1.1.1.1.1.1.1.", need: 0.5 },
  fills: ["roll", "drop", "toms", "hush", "open"],
  hatRolls: 0.15,
  bass: {
    kind: "acid", from: 33, riffs: [],
    players: [{ sound: "sour_line", gain: 0.96, room: 0.14, duck: 3, knobs: { colour: ["light", 150, 1300], squelch: ["movement", 0.55, 0.95], opens: ["light", 0.3, 0.85], snap: ["roll", 90, 260], slide: ["roll", 50, 110], dirt: ["grit", 0.15, 0.95] } }],
  },
  chords: { players: [stab(0.35, { duck: 4 }), choir(0.83, { duck: 6 })], rhythms: ["................", "..8.....7.......", "9...............", "...8..8........."], short: 2, notes: 3, range: [53, 74], need: 0.4 },
  arp: { players: [glass(0.46, { pan: -0.2, duck: 3 })], range: [62, 86], need: 0.65, least: 3, most: 8, length: 0.6 },
  melody: { from: 60, least: 0.4, most: 2.2, longest: 6 },
  leads: [glass(0.79, { knobs: { length: 500 } }), bell(0.64)],
  boom: boom(0.53),
  rise: rise(0.2),
};

/** Rare: choir, organ and bells in a very large room. Hardly any drums. */
const CATHEDRAL: StyleSpec = {
  barsPerChord: [1, 1, 2],
  voicing: ["5", "3", "9", "7"],
  kits: [{ kick: deep(36, 0.54), snare: deep(45, 0.75), hat: deep(42, 0.75, { pan: 0.2 }), open: deep(46, 0.25), perc: deep(37, 0.88, { pan: -0.3 }), tom: deep(45, 0.74) }],
  kick: { cores: ["8...............", "8.........5....."], color: "..............1.", need: 0.5 },
  snare: { cores: ["............6...", "................"], color: "..............2.", need: 0.6 },
  hat: { cores: ["................", "....4.......4..."], color: "................", need: 0.7 },
  open: { cores: ["................"], color: "................", need: 0.9 },
  perc: { cores: ["................", "......4........."], color: "................", need: 0.7 },
  fills: ["toms", "hush"],
  hatRolls: 0,
  bass: {
    kind: "riff", from: 33,
    players: [sub(0.13, { knobs: { attack: 120, release: 700 } })],
    riffs: ["0---------------", "0-------5-------"],
  },
  chords: { players: [choir(0.85, { knobs: { rise: 420, fade: 1400 } }), { sound: "sunday_organ", gain: 0.79, room: 0.3, knobs: { body: 0.6, shine: ["light", 0.1, 0.6], click: 0.1, turn: ["movement", 0.7, 4], deep: 0.4, growl: ["grit", 0, 0.5] } }], rhythms: ["9..............."], notes: 4, range: [50, 74] },
  arp: { players: [blushing(0.19, { pan: 0.2 }), harp(0.65, { pan: 0.2 })], range: [64, 88], need: 0.4, least: 2, most: 6, length: 2 },
  melody: { from: 57, least: 0.6, most: 2.2, longest: 14 },
  leads: [bell(0.69), silver(0.54, { knobs: { glide: 180 } })],
  air: 0.05,
  boom: boom(0.47),
};

/** Rare: quick broken drums over chords that take their time. */
const BREAKS: StyleSpec = {
  barsPerChord: [2, 4],
  voicing: ["3", "7", "9", "5"],
  kits: [
    { kick: punch(36, 0.58), snare: punch(38, 0.86), hat: punch(42, 0.6, { pan: 0.15 }), open: punch(46, 0.9, { pan: 0.15 }), perc: dusty(70, 1.2, { pan: -0.25 }), tom: punch(45, 0.49) },
    { kick: dusty(36, 0.65), snare: dusty(38, 0.85), hat: dusty(42, 0.64, { pan: 0.15 }), open: dusty(46, 0.9, { pan: 0.15 }), perc: dusty(70, 1.2, { pan: -0.25 }), tom: dusty(45, 0.6) },
  ],
  kick: { cores: ["9.........8.....", "9.8.......8.....", "9.........88....", "9..8......8....."], color: "..1..1.1..1..1.1", need: 0.1 },
  snare: { cores: ["....9.......9...", "....9..4.4..9...", "....9.......9..4", "....9.........8."], color: ".1.....4.4.1..43", need: 0.14 },
  hat: { cores: ["6.5.6.5.6.5.6.5.", "6.5.6.556.5.6.55", "6...6...6...6..."], color: ".2.2.2.2.2.2.2.2", need: 0.2 },
  open: { cores: ["................", "......5.........", "..............5."], color: "......1.......1.", need: 0.5 },
  perc: { cores: ["4.4.4.4.4.4.4.4.", "................"], color: ".1.1.1.1.1.1.1.1", need: 0.55 },
  fills: ["roll", "stutter", "drop", "toms", "hush"],
  hatRolls: 0.1,
  bass: {
    kind: "riff", from: 29,
    players: [growl(0.35, { duck: 4, knobs: { cutoff: ["light", 120, 480], detune: 18 } }), sub(0.25, { duck: 4 })],
    riffs: ["0-----------0---", "0-----0---------", "0-------..0-5---", "0---------0-c---", "0--------------a"],
  },
  chords: { players: [sunrise(0.62, { duck: 3, knobs: { rise: 300, fade: 600 } }), keys(0.51, { duck: 2 })], rhythms: ["9...............", "9.........7....."], notes: 3, range: [52, 74] },
  arp: { players: [glass(0.49, { pan: 0.2 }), harp(0.69, { pan: 0.2 })], range: [62, 86], need: 0.5, least: 3, most: 8, length: 0.9 },
  melody: { from: 58, least: 0.6, most: 2.8, longest: 12 },
  leads: [silver(0.62), keys(1), blushing(0.33)],
  air: 0.04,
  boom: boom(0.47),
  rise: rise(0.2),
};

/** Rare: small, bright and slightly frozen. A toy box in a cold room. */
const MUSIC_BOX: StyleSpec = {
  barsPerChord: [1],
  voicing: ["3", "5", "9", "7"],
  kits: [{ kick: dusty(36, 0.53), snare: deep(37, 0.87, { pan: -0.2 }), hat: dusty(42, 0.66, { pan: 0.25 }), open: dusty(46, 0.3), perc: dusty(70, 0.76, { pan: -0.3 }) }],
  kick: { cores: ["8.......6.......", "8.....6.........", "8..........6...."], color: "...1..1...1...1.", need: 0.3 },
  snare: { cores: ["....6.......6...", "..........6....."], color: ".......2.1.....2", need: 0.35 },
  hat: { cores: ["..4...4...4...4.", "4..4..4.4..4..4."], color: ".1.1.1.1.1.1.1.1", need: 0.4 },
  open: { cores: ["................"], color: "................", need: 0.9 },
  perc: { cores: ["4.4.4.4.4.4.4.4.", "4.3.4.3.4.3.4.3."], color: ".1.1.1.1.1.1.1.1", need: 0.45 },
  fills: ["hush", "stutter"],
  hatRolls: 0,
  bass: { kind: "riff", from: 33, players: [round(0.63, { knobs: { finger: 0.2, tone: ["light", 250, 900] } })], riffs: ["0---....5---....", "0-----..0---5-..", "0---..5-..8-....", "0---....c---a---"] },
  chords: { players: [{ sound: "soaked_reel", gain: 0.27, knobs: { soak: ["grit", 0.1, 0.8], glow: ["light", 0.1, 0.7], chime: 0.4, dust: ["grit", 0.1, 0.6], linger: ["space", 900, 2200] } }], rhythms: ["9...............", "9.......6......."], notes: 3, range: [52, 72] },
  arp: { players: [thaw(0.39, { pan: 0.15 }), blushing(0.33, { pan: 0.15 })], range: [65, 88], need: 0.1, least: 4, most: 9, length: 1 },
  melody: { from: 62, least: 1, most: 3.6, longest: 6 },
  leads: [thaw(0.43), harp(1, { knobs: { metal: 0.6 } })],
  air: 0.04,
};

export const STYLES: Record<MusicStyle, StyleSpec> = {
  house: HOUSE, downtempo: DOWNTEMPO, ambient: AMBIENT, robot: ROBOT, roundbass: ROUND_BASS, sunrise: SUNRISE,
  acid: ACID, cathedral: CATHEDRAL, breaks: BREAKS, musicbox: MUSIC_BOX,
};
