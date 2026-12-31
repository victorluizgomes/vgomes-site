/** The parts of PHYZOME's song format that the composer writes. */

/** Beat, length in beats, key, strength 1..127. */
export type SongNote = [beat: number, length: number, key: number, strength: number];
/** Beat, value, and how to go on from there. Beats only go up. */
export type DrawnPoint = [beat: number, value: number, to?: "hold" | "even" | "smooth"];

export interface Knob { name?: string; low: number; high: number; start: number; scale?: string }
/** An instrument as text: knobs, and blocks that play one note or a drum for each key. */
export interface Sound {
  title?: string;
  rules?: number;
  knobs: Record<string, Knob>;
  voice?: unknown[];
  kit?: Record<string, { voice: unknown[]; out?: string; ends?: string; after?: unknown[]; cuts?: number[] }>;
  /** What comes out of `voice`, and the block that says when a note is over. */
  out?: string;
  ends?: string;
  after?: unknown[];
  glide?: number | string;
}

export interface Part {
  /** The one part that everything runs through. */
  sum?: true;
  sound?: string;
  line?: string;
  set?: Record<string, number>;
  mix?: { gain?: number; pan?: number; width?: number };
  drawn?: Record<string, DrawnPoint[]>;
  /** Plays through this part, which only has effects. */
  into?: string;
  duck?: { by: string; down: number; attack?: number; release?: number };
}

export interface Song {
  one: 1;
  title: string;
  bpm: number;
  beats: number;
  sounds: Record<string, Sound>;
  lines: Record<string, SongNote[]>;
  parts: Record<string, Part>;
}
