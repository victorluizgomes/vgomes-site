/** Made-up pieces and sound for working on one part without the others. Not used by the site. */
import { createPiece } from "./settings";
import type { FlowSound, NoteCue, SoundSnapshot, SoundState } from "./types";

export const PIECES = {
  ordinary: createPiece(48213, "wide"),
  phone: createPiece(48213, "tall"),
  fine: createPiece(7, "wide", { size: 1, particleCount: 1100, smoothness: 0.8 }),
  bold: createPiece(12, "wide", { size: 28, particleCount: 200 }),
  black: createPiece(21, "wide", { blackBackground: true, colorMode: "solid" }),
  fading: createPiece(33, "wide", { fade: 1 }),
  straight: createPiece(5, "wide", { flow: "straight" }),
  circling: createPiece(5, "wide", { flow: "circling" }),
  turbulent: createPiece(90, "wide", { smoothness: 0, drift: 1, energy: 1 }),
  frozen: createPiece(91, "wide", { drift: 0, smoothness: 1, energy: 0 }),
  breathing: createPiece(14, "wide", { breathe: true, rotate: true }),
  framed: createPiece(39, "wide", { shape: "square" }),
  heaviest: createPiece(1, "wide", { particleCount: 2000, voices: 6, energy: 1, brightness: 1 }),
  lightest: createPiece(2, "wide", { particleCount: 40, voices: 1, energy: 0, brightness: 0 }),
  silentParts: createPiece(3, "wide", { drums: 0, bass: 0, chords: 0, melody: 0 }),
} as const;

/** A FlowSound that makes no sound: it keeps time and has a note every half second. */
export function createFakeSound(loadingMs = 600, fail = false): FlowSound {
  let snapshot: SoundSnapshot = { state: "idle" };
  let startedAt = 0, held = 0, voices = 1, run = 0;
  const listeners = new Set<() => void>();
  const set = (state: SoundState, error?: string) => { snapshot = { state, error }; listeners.forEach((l) => l()); };
  const now = () => performance.now() / 1000;
  return {
    async play(piece) {
      const mine = ++run;
      set("loading");
      await new Promise((r) => setTimeout(r, loadingMs));
      if (mine !== run) return;
      if (fail) return set("error", "The sound could not start in this browser.");
      voices = piece.settings.voices; startedAt = now(); set("playing");
    },
    async pause() { if (snapshot.state === "playing") { held = now() - startedAt; set("paused"); } },
    async resume() { if (snapshot.state === "paused") { startedAt = now() - held; set("playing"); } },
    stop() { run++; set("idle"); },
    setVolume() {},
    time: () => (snapshot.state === "playing" ? now() - startedAt : snapshot.state === "paused" ? held : null),
    sounding(time) {
      const n = Math.floor(time * 2);
      const cue: NoteCue = { time: n / 2, duration: 0.3, particle: n % voices, key: 60 + (n % 12), velocity: 90 };
      return time - cue.time < cue.duration ? [cue] : [];
    },
    getSnapshot: () => snapshot,
    subscribe(l) { listeners.add(l); return () => { listeners.delete(l); }; },
    dispose() { run++; listeners.clear(); },
  };
}
