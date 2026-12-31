/** What the sound, the stage and the page promise each other. */
import type { Piece } from "./settings";

/** A note as it is heard. Written by the composer, read by the stage. */
export interface NoteCue {
  /** Seconds from the start of the piece. */
  time: number;
  /** Seconds the note is held. */
  duration: number;
  /** The particle that played it (0 .. settings.voices - 1). */
  particle: number;
  /** MIDI key, 60 = middle C. */
  key: number;
  /** 1..127. */
  velocity: number;
}

export type SoundState =
  /** Nothing asked for yet, or stopped. */
  | "idle"
  /** Fetching the synth or writing the first section. The stage keeps drawing silently. */
  | "loading"
  | "playing"
  | "paused"
  /** Could not start. `error` says why, in words for a visitor. */
  | "error";

export interface SoundSnapshot { state: SoundState; error?: string }

/**
 * The music of one piece. Implemented by lib/flow-fields/sound (createFlowSound).
 * Endless: it writes section after section until stopped.
 */
export interface FlowSound {
  /** Call straight from a click: browsers allow sound only then. Replaces any piece that is playing. */
  play(piece: Piece): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  /** Back to idle. */
  stop(): void;
  /** 0..1, at once. */
  setVolume(volume: number): void;
  /**
   * Seconds of the piece heard right now. Null unless playing or paused. Goes
   * back to 0 when a piece starts, and the stage starts its drawing again then.
   */
  time(): number | null;
  /** Melody notes sounding at this moment of the piece. Called every frame: keep it cheap. */
  sounding(time: number): readonly NoteCue[];
  /** For useSyncExternalStore: the same object until something changes. */
  getSnapshot(): SoundSnapshot;
  subscribe(listener: () => void): () => void;
  /** Frees the worker and the audio device. The object is of no use after. */
  dispose(): void;
}

/** Props of components/flowFields/flowStage.tsx, the drawing and nothing around it. */
export interface FlowStageProps {
  piece: Piece;
  /** Leave out for a silent stage that keeps its own time. When sound.time() is null it does so too. */
  sound?: FlowSound;
  /** Freeze the drawing. Used when silent; with sound, pausing the sound is enough. */
  paused?: boolean;
  /** 0..1. A soft light on particles whose note is sounding. Not part of the piece; acts at once. */
  glow?: number;
  className?: string;
}

/** What a ref to FlowStage gives. */
export interface FlowStageHandle {
  /** The drawing as it is now, without glow, at least 2x world size. */
  toPng(): Promise<Blob>;
}

/** A small silent stage for the /art banner and the home call-out. Pauses off screen. */
export interface FlowPreviewProps {
  className?: string;
  /** Default 220: light enough for a page that is about something else. */
  particleCount?: number;
}
