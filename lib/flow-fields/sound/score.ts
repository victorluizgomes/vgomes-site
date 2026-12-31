/** The parts of PHYZOME's score format that the composer writes. */
export interface ScoreNote { beat: number; len: number; key: number; vel: number }
export interface LanePoint { beat: number; value: number; curve?: "linear" | "hold" | "smooth" }
export interface Lane { param: string; points: LanePoint[] }

export interface Synth {
  lfo_hz: number; lfo_depth: number; lfo_target: "filter" | "pitch" | "level" | "pan"; lfo_wave: "sine" | "smooth_random";
  detune_cents: number; drive: number; attack_ms: number; release_ms: number;
  /** velvet needs both, the others refuse them. */
  thickness?: number; pwm?: number;
  cutoff_hz?: number; resonance?: number; osc_wave?: "saw" | "pulse" | "triangle" | "sine";
  lfo2_hz?: number; lfo2_depth?: number; lfo2_target?: "filter" | "pitch" | "level" | "pan";
}
export interface Drum {
  noise: number; strike: number; damping: number; decay_ms: number; tune_semitones: number; body: number;
}

/** Everything about a part that does not change from section to section. */
export interface Patch {
  voice: "thump" | "rim" | "tick" | "round" | "poly" | "velvet" | "pad" | "pluck";
  gain: number; pan: number; tone: number; space: number; width?: number;
  synth?: Synth; drum?: Drum;
  performance?: Record<string, number | boolean>;
  /** Mix controls held at one value. */
  fixed?: Record<string, number>;
  /** Decibels taken off by each kick. */
  duck?: number;
}

export interface Layer extends Omit<Patch, "fixed" | "duck"> {
  id: string; mute: false;
  lanes?: Lane[];
  duck?: { layer: string; drop_db: number; attack_ms: number; release_ms: number; length_ms: number };
  continuous?: { color: "pink" | "brown"; seed: number };
  notes: ScoreNote[];
  automation: { beat: number; value: number }[];
}

export interface Score { version: 1; title: string; bpm: number; beats: number; seed: number; layers: Layer[] }
