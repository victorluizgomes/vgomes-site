/**
 * The three styles: their instruments, their drum and bass patterns, and how
 * much of everything they like. The numbers were set by measuring renders
 * (level, band balance, brightness), then need ears.
 */
import type { MusicStyle } from "../settings";
import type { Drum, Patch, Synth } from "./score";

/** A hit: sixteenth of the bar, the heat (0..1) from which it plays, velocity, length in sixteenths. */
export type Hit = readonly [step: number, need: number, vel: number, len?: number];
/** For bass: which chord note. 0 root, 1 fifth, 2 root an octave up. */
export type BassHit = readonly [step: number, need: number, vel: number, len: number, note: 0 | 1 | 2];

export interface StyleSpec {
  /** Share of a sixteenth by which every second sixteenth is late. */
  swing: number;
  barsPerChord: number;
  kicks: readonly (readonly Hit[])[];
  snares: readonly (readonly Hit[])[];
  hats: readonly (readonly Hit[])[];
  basses: readonly (readonly BassHit[])[];
  /** Chord rhythm: hits that last until the next one. */
  chords: readonly (readonly Hit[])[];
  chordNotes: number;
  chordRange: readonly [number, number];
  arpRange: readonly [number, number];
  /** Heat from which the arp plays, and its notes in a bar when calm and when full. */
  arp: { need: number; least: number; most: number; len: number };
  melody: {
    /** Lowest place for the home note. The melody spans an octave and a half up from it. */
    from: number;
    /** Notes in a bar, all voices together, when calm and when full. */
    least: number; most: number;
    /** Longest note, in sixteenths. */
    longest: number;
  };
  patches: { kick: Patch; snare: Patch; hat: Patch; bass: Patch; chords: Patch; arp: Patch };
  /** One is chosen for each piece. */
  leads: readonly Patch[];
  /** A quiet bed of filtered noise under the chords: gain. */
  air: number;
}

const synth = (s: Partial<Synth>): Synth => ({
  lfo_hz: 0.12, lfo_depth: 0, lfo_target: "filter", lfo_wave: "sine", detune_cents: 4, drive: 0.3, attack_ms: 10, release_ms: 200, ...s,
});
const drum = (d: Partial<Drum>): Drum => ({ noise: 0, strike: 0.5, damping: 0.6, decay_ms: 200, tune_semitones: 0, body: 0.8, ...d });

const HOUSE: StyleSpec = {
  swing: 0.12,
  barsPerChord: 1,
  kicks: [[[0, 0, 108], [4, 0.2, 100], [8, 0, 104], [12, 0.2, 100], [15, 0.82, 62]], [[0, 0, 108], [4, 0.2, 100], [8, 0, 104], [12, 0.2, 100], [10, 0.85, 58]]],
  snares: [
    [[4, 0.3, 92], [12, 0.3, 96], [15, 0.72, 44], [7, 0.84, 40]],
    [[4, 0.3, 92], [12, 0.3, 96], [9, 0.74, 42], [14, 0.86, 40]],
  ],
  hats: [
    [[2, 0.12, 78, 1.6], [6, 0.12, 74, 1.6], [10, 0.12, 80, 1.6], [14, 0.12, 74, 1.6], [0, 0.42, 48], [4, 0.46, 46], [8, 0.42, 48], [12, 0.46, 46],
      [3, 0.58, 40], [7, 0.66, 42], [11, 0.58, 40], [15, 0.62, 44], [1, 0.8, 34], [5, 0.84, 34], [9, 0.8, 34], [13, 0.84, 34]],
    [[2, 0.12, 80, 1.8], [6, 0.12, 72, 1], [10, 0.12, 80, 1.8], [14, 0.12, 72, 1], [3, 0.4, 44], [11, 0.44, 44], [7, 0.55, 40], [15, 0.52, 46],
      [0, 0.64, 44], [8, 0.64, 44], [4, 0.72, 42], [12, 0.72, 42], [1, 0.86, 34], [5, 0.86, 34], [9, 0.86, 34], [13, 0.86, 34]],
  ],
  basses: [
    [[2, 0, 98, 1.7, 0], [6, 0.1, 94, 1.7, 0], [10, 0, 98, 1.7, 0], [14, 0.1, 94, 1.7, 0], [3, 0.55, 80, 0.8, 0], [7, 0.45, 82, 0.8, 2], [11, 0.55, 80, 0.8, 0], [15, 0.5, 84, 0.8, 1]],
    [[2, 0, 98, 1.5, 0], [5, 0.3, 86, 0.9, 0], [6, 0.1, 94, 1.5, 0], [10, 0, 98, 1.5, 0], [13, 0.42, 86, 0.9, 1], [14, 0.1, 94, 1.5, 0], [3, 0.65, 78, 0.8, 2], [11, 0.65, 78, 0.8, 2]],
  ],
  chords: [[[0, 0, 74]]],
  chordNotes: 4,
  chordRange: [52, 74],
  arpRange: [60, 84],
  arp: { need: 0.3, least: 5, most: 14, len: 0.9 },
  melody: { from: 57, least: 1.4, most: 6, longest: 6 },
  patches: {
    kick: { voice: "thump", gain: 0.72, pan: 0, tone: 0.36, space: 0, drum: drum({ strike: 0.42, damping: 0.6, decay_ms: 300, body: 0.95 }) },
    snare: { voice: "rim", gain: 0.95, pan: 0.03, tone: 0.36, space: 0.06, drum: drum({ noise: 0.3, strike: 0.4, damping: 0.62, decay_ms: 170, body: 0.6 }), fixed: { low_pass_hz: 7500 } },
    hat: { voice: "tick", gain: 1.5, pan: 0.12, tone: 0.3, space: 0.04, drum: drum({ noise: 0.2, strike: 0.4, damping: 0.6, decay_ms: 150, body: 0.45 }), fixed: { low_pass_hz: 9500 } },
    bass: { voice: "round", gain: 0.36, pan: 0, tone: 0.36, space: 0, duck: 5, synth: synth({ detune_cents: 1.2, drive: 0.4, attack_ms: 5, release_ms: 70, lfo_depth: 0.06, lfo_hz: 0.2 }), performance: { decay_ms: 260, sustain: 0.7 } },
    chords: { voice: "velvet", gain: 0.22, pan: 0, tone: 0.34, space: 0.34, width: 1.1, duck: 7, synth: synth({ detune_cents: 5.5, drive: 0.3, attack_ms: 140, release_ms: 700, lfo_depth: 0.12, lfo_hz: 0.08, thickness: 0.6, pwm: 0.5 }), fixed: { high_pass_hz: 150 } },
    arp: { voice: "poly", gain: 0.5, pan: -0.16, tone: 0.3, space: 0, width: 0.9, duck: 3, synth: synth({ detune_cents: 3.5, drive: 0.25, attack_ms: 3, release_ms: 130 }), performance: { decay_ms: 190, sustain: 0.2 }, fixed: { delay_send: 0.28, delay_sync_beats: 0.75, delay_feedback: 0.35, delay_hz: 2800, room_send: 0.12, high_pass_hz: 200 } },
  },
  leads: [
    { voice: "pluck", gain: 0.85, pan: 0, tone: 0.24, space: 0, fixed: { delay_send: 0.34, delay_sync_beats: 0.75, delay_feedback: 0.4, delay_hz: 3200, room_send: 0.3, room_decay: 2.2 } },
    { voice: "poly", gain: 0.55, pan: 0, tone: 0.34, space: 0.1, synth: synth({ detune_cents: 4, drive: 0.25, attack_ms: 5, release_ms: 320 }), performance: { decay_ms: 420, sustain: 0.3 }, fixed: { delay_send: 0.32, delay_sync_beats: 0.75, delay_feedback: 0.4, delay_hz: 3000, room_send: 0.25, room_decay: 2 } },
  ],
  air: 0,
};

const DOWNTEMPO: StyleSpec = {
  swing: 0.3,
  barsPerChord: 1,
  kicks: [
    [[0, 0, 106], [10, 0.12, 96], [7, 0.5, 74], [3, 0.8, 58]],
    [[0, 0, 106], [6, 0.35, 78], [10, 0.12, 98], [15, 0.76, 60]],
    [[0, 0, 106], [3, 0.4, 72], [8, 0.62, 82], [10, 0.12, 94]],
  ],
  snares: [
    [[4, 0.18, 92], [12, 0.18, 96], [15, 0.55, 42], [9, 0.68, 40], [7, 0.82, 38]],
    [[4, 0.18, 90], [12, 0.18, 96], [6, 0.6, 38], [11, 0.66, 40], [14, 0.82, 42]],
  ],
  hats: [
    [[2, 0.15, 66], [6, 0.15, 72, 1.7], [10, 0.15, 66], [14, 0.15, 72], [0, 0.32, 58], [4, 0.36, 50], [8, 0.32, 56], [12, 0.36, 50],
      [7, 0.52, 38], [3, 0.6, 36], [15, 0.56, 42], [11, 0.66, 36], [1, 0.84, 30], [9, 0.84, 30]],
    [[0, 0.15, 62], [4, 0.15, 54], [8, 0.15, 62], [12, 0.15, 54], [3, 0.4, 44], [6, 0.32, 60, 1.7], [10, 0.36, 56], [14, 0.32, 60],
      [11, 0.55, 40], [2, 0.6, 46], [15, 0.64, 42], [7, 0.72, 36], [5, 0.86, 30], [13, 0.86, 30]],
  ],
  basses: [
    [[0, 0, 100, 5, 0], [10, 0.1, 94, 3.5, 0], [7, 0.45, 80, 1.6, 0], [14, 0.6, 82, 1.6, 1]],
    [[0, 0, 100, 3.4, 0], [6, 0.3, 84, 2.6, 0], [10, 0.1, 92, 3, 1], [15, 0.62, 78, 0.9, 2]],
  ],
  chords: [
    [[0, 0, 78], [7, 0.42, 62], [10, 0.7, 58]],
    [[0, 0, 78], [10, 0.4, 64], [6, 0.72, 54]],
  ],
  chordNotes: 4,
  chordRange: [50, 72],
  arpRange: [60, 82],
  arp: { need: 0.48, least: 3, most: 9, len: 0.9 },
  melody: { from: 54, least: 0.9, most: 4.2, longest: 8 },
  patches: {
    kick: { voice: "thump", gain: 0.75, pan: 0, tone: 0.3, space: 0, drum: drum({ strike: 0.36, damping: 0.58, decay_ms: 330, body: 0.95 }) },
    snare: { voice: "rim", gain: 1.05, pan: -0.03, tone: 0.33, space: 0.1, drum: drum({ noise: 0.34, strike: 0.36, damping: 0.66, decay_ms: 190, body: 0.7, tune_semitones: -1 }), fixed: { low_pass_hz: 6500 } },
    hat: { voice: "tick", gain: 1.9, pan: 0.16, tone: 0.24, space: 0.03, drum: drum({ noise: 0.24, strike: 0.36, damping: 0.68, decay_ms: 120, body: 0.4 }), fixed: { low_pass_hz: 8000 } },
    bass: { voice: "round", gain: 0.38, pan: 0, tone: 0.3, space: 0, duck: 4, synth: synth({ detune_cents: 1, drive: 0.35, attack_ms: 9, release_ms: 110, lfo_depth: 0.05, lfo_hz: 0.13 }), performance: { decay_ms: 700, sustain: 0.75 } },
    chords: { voice: "poly", gain: 0.36, pan: -0.06, tone: 0.3, space: 0.3, width: 0.95, duck: 3.5, synth: synth({ detune_cents: 4.5, drive: 0.35, attack_ms: 14, release_ms: 480, lfo2_target: "level", lfo2_hz: 3.1, lfo2_depth: 0.12, lfo_depth: 0.08, lfo_hz: 0.11 }), performance: { decay_ms: 1300, sustain: 0.42 }, fixed: { high_pass_hz: 140 } },
    arp: { voice: "pluck", gain: 0.5, pan: 0.2, tone: 0.16, space: 0, duck: 2, fixed: { delay_send: 0.3, delay_sync_beats: 0.75, delay_feedback: 0.38, delay_hz: 2400, room_send: 0.25 } },
  },
  leads: [
    { voice: "velvet", gain: 0.4, pan: 0, tone: 0.33, space: 0.12, synth: synth({ detune_cents: 4.5, drive: 0.25, attack_ms: 26, release_ms: 380, thickness: 0.4, pwm: 0.35 }), performance: { decay_ms: 900, sustain: 0.5 }, fixed: { delay_send: 0.26, delay_sync_beats: 0.75, delay_feedback: 0.38, delay_hz: 2600, room_send: 0.3, room_decay: 2.4 } },
    { voice: "pluck", gain: 0.9, pan: 0, tone: 0.14, space: 0, fixed: { delay_send: 0.3, delay_sync_beats: 0.75, delay_feedback: 0.4, delay_hz: 2600, room_send: 0.35, room_decay: 2.6 } },
  ],
  air: 0.05,
};

const AMBIENT: StyleSpec = {
  swing: 0,
  barsPerChord: 2,
  kicks: [[[0, 0, 96], [8, 0.1, 92], [4, 0.26, 90], [12, 0.26, 90], [14, 0.86, 52]], [[0, 0, 96], [8, 0.1, 92], [4, 0.26, 90], [12, 0.26, 90], [7, 0.86, 50]]],
  snares: [
    [[10, 0.38, 62], [4, 0.6, 58], [12, 0.6, 62], [15, 0.8, 38]],
    [[6, 0.38, 58], [14, 0.5, 60], [12, 0.62, 62], [3, 0.8, 38]],
  ],
  hats: [
    [[2, 0.18, 58], [6, 0.18, 62], [10, 0.18, 58], [14, 0.18, 64], [3, 0.4, 38], [7, 0.46, 42], [11, 0.4, 38], [15, 0.46, 44],
      [0, 0.56, 46], [4, 0.6, 42], [8, 0.56, 46], [12, 0.6, 42], [1, 0.74, 32], [5, 0.78, 34], [9, 0.74, 32], [13, 0.78, 34]],
    [[3, 0.18, 52], [6, 0.18, 60], [11, 0.24, 52], [14, 0.18, 60], [2, 0.42, 48], [10, 0.42, 48], [0, 0.52, 44], [8, 0.52, 44],
      [7, 0.6, 38], [15, 0.6, 40], [4, 0.68, 40], [12, 0.68, 40], [1, 0.8, 30], [9, 0.8, 30], [5, 0.84, 30], [13, 0.84, 30]],
  ],
  basses: [
    [[0, 0, 92, 7.5, 0], [8, 0, 88, 7.5, 0], [6, 0.5, 74, 1.5, 0], [14, 0.6, 76, 1.5, 0]],
    [[2, 0, 90, 1.8, 0], [6, 0.2, 86, 1.8, 0], [10, 0, 90, 1.8, 0], [14, 0.2, 86, 1.8, 0], [3, 0.62, 72, 0.9, 2], [11, 0.62, 72, 0.9, 2]],
  ],
  chords: [[[0, 0, 72]]],
  chordNotes: 4,
  chordRange: [53, 76],
  arpRange: [57, 81],
  arp: { need: 0.12, least: 6, most: 16, len: 0.8 },
  melody: { from: 58, least: 0.7, most: 3.4, longest: 12 },
  patches: {
    kick: { voice: "thump", gain: 0.76, pan: 0, tone: 0.24, space: 0, drum: drum({ strike: 0.3, damping: 0.62, decay_ms: 290, body: 0.95 }) },
    snare: { voice: "rim", gain: 1.1, pan: 0.14, tone: 0.3, space: 0.24, drum: drum({ noise: 0.12, strike: 0.42, damping: 0.6, decay_ms: 140, body: 0.6 }), fixed: { low_pass_hz: 6500 } },
    hat: { voice: "tick", gain: 1.7, pan: -0.14, tone: 0.24, space: 0.1, drum: drum({ noise: 0.22, strike: 0.3, damping: 0.66, decay_ms: 100, body: 0.35 }), fixed: { low_pass_hz: 8500 } },
    bass: { voice: "round", gain: 0.38, pan: 0, tone: 0.3, space: 0, duck: 7, synth: synth({ detune_cents: 1, drive: 0.45, attack_ms: 14, release_ms: 120, lfo_depth: 0.1, lfo_hz: 0.09 }), performance: { decay_ms: 500, sustain: 0.8 } },
    chords: { voice: "poly", gain: 0.25, pan: 0, tone: 0.32, space: 0.5, width: 1.1, duck: 6, synth: synth({ detune_cents: 6, drive: 0.3, attack_ms: 420, release_ms: 1400, lfo_depth: 0.2, lfo_hz: 0.07 }), fixed: { high_pass_hz: 160 } },
    arp: { voice: "round", gain: 0.34, pan: 0.12, tone: 0.24, space: 0.16, duck: 4, synth: synth({ detune_cents: 3, drive: 0.3, attack_ms: 3, release_ms: 90, lfo_depth: 0.3, lfo_hz: 0.06 }), performance: { decay_ms: 140, sustain: 0.15 }, fixed: { delay_send: 0.3, delay_sync_beats: 0.75, delay_feedback: 0.45, delay_hz: 2600, ping_pong: 1, high_pass_hz: 220 } },
  },
  leads: [
    { voice: "pluck", gain: 0.75, pan: 0, tone: 0.18, space: 0, fixed: { delay_send: 0.42, delay_sync_beats: 1.5, delay_feedback: 0.45, delay_hz: 2800, room_send: 0.5, room_decay: 3 } },
    { voice: "velvet", gain: 0.38, pan: 0, tone: 0.28, space: 0.15, synth: synth({ detune_cents: 5, drive: 0.22, attack_ms: 70, release_ms: 900, thickness: 0.4, pwm: 0.4 }), performance: { decay_ms: 1500, sustain: 0.5 }, fixed: { delay_send: 0.3, delay_sync_beats: 1.5, delay_feedback: 0.4, delay_hz: 2600, room_send: 0.45, room_decay: 3 } },
  ],
  air: 0.05,
};

export const STYLES: Record<MusicStyle, StyleSpec> = { house: HOUSE, downtempo: DOWNTEMPO, ambient: AMBIENT };
