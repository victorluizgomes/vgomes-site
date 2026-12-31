/** The state of the Flow Fields page: which piece runs, what the visitor chose, and the sound. */
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Aspect, cleanSetting, createPiece, newSeed, Piece, SettingKey, Settings } from "../../lib/flow-fields/settings";
import { FLOW_FIELDS_PATH, pieceFromQuery } from "../../lib/flow-fields/share";
import { createFlowSound } from "../../lib/flow-fields/sound";
import type { FlowSound, SoundSnapshot } from "../../lib/flow-fields/types";

const SILENT: SoundSnapshot = { state: "idle" };

const screenAspect = (): Aspect =>
  window.matchMedia("(max-width: 767px) and (orientation: portrait)").matches ? "tall" : "wide";

/** What the visitor chose that the running piece does not have yet, or no longer should. */
function countChanges(piece: Piece | null, chosen: Partial<Settings>): number {
  if (!piece) return 0;
  const changed = (Object.keys(chosen) as SettingKey[]).filter((key) => chosen[key] !== piece.settings[key]);
  const released = (Object.keys(piece.overrides) as SettingKey[]).filter((key) => !(key in chosen));
  return changed.length + released.length;
}

export function useFlowFields() {
  const router = useRouter();
  const [piece, setPiece] = useState<Piece | null>(null);
  const [chosen, setChosen] = useState<Partial<Settings>>({});
  const [outdated, setOutdated] = useState(false);
  const [sound, setSound] = useState<FlowSound | null>(null);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [glow, setGlow] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [drawing, setDrawing] = useState(true);
  const [audible, setAudible] = useState(false);

  useEffect(() => {
    const created = createFlowSound();
    setSound(created);
    return () => created.dispose();
  }, []);

  const { state, error } = useSyncExternalStore(
    useCallback((listener: () => void) => (sound ? sound.subscribe(listener) : () => {}), [sound]),
    () => (sound ? sound.getSnapshot() : SILENT),
    () => SILENT
  );

  // The sound says "playing" a moment before it reaches the ear, and the drawing
  // starts over only then. Until that moment the page goes on showing "loading".
  useEffect(() => {
    if (state !== "playing" && state !== "paused") setAudible(false);
    if (state !== "playing" || !sound) return;
    let frame = 0;
    const check = () => {
      if (sound.time() === null) frame = requestAnimationFrame(check);
      else setAudible(true);
    };
    check();
    return () => cancelAnimationFrame(frame);
  }, [state, sound]);

  // Out of sight the browser stops drawing but not the music, and the drawing would
  // race to catch up afterwards. So both wait, and go on unless the visitor paused.
  const wanted = useRef(false);
  useEffect(() => {
    if (!sound) return;
    const follow = () => {
      const now = sound.getSnapshot().state;
      if (document.hidden && now === "playing") sound.pause().catch(() => {});
      else if (!document.hidden && now === "paused" && wanted.current) sound.resume().catch(() => {});
    };
    // Also when the music gets ready while nobody is looking.
    if (document.hidden) follow();
    document.addEventListener("visibilitychange", follow);
    return () => document.removeEventListener("visibilitychange", follow);
  }, [sound, state]);

  useEffect(() => { sound?.setVolume(muted ? 0 : volume); }, [sound, volume, muted]);

  // The first piece is made in the browser, because the server cannot know the
  // seed or the screen. isReady: Next must be done with the query before we clear it.
  const started = useRef(false);
  useEffect(() => {
    if (!router.isReady || started.current) return;
    started.current = true;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReducedMotion(calm);
    setDrawing(!calm);
    const shared = pieceFromQuery(window.location.search);
    if (!shared) {
      setPiece(createPiece(newSeed(), screenAspect()));
      return;
    }
    setPiece(shared.piece);
    setChosen(shared.piece.overrides);
    setOutdated(shared.outdated);
    router.replace(FLOW_FIELDS_PATH, undefined, { shallow: true, scroll: false });
  }, [router]);

  /** Must run inside the click, with nothing awaited before it. Failures arrive as the error state. */
  const startSound = (next: Piece) => {
    if (!sound) return;
    setDrawing(true);
    wanted.current = true;
    sound.play(next).catch(() => {});
  };

  const roll = (choices: Partial<Settings>) => {
    const next = createPiece(newSeed(), screenAspect(), choices);
    setChosen(next.overrides);
    setPiece(next);
    setOutdated(false);
    if (state === "playing" || state === "loading") startSound(next);
    else sound?.stop();
  };

  const togglePlay = () => {
    if (!sound || !piece) return;
    wanted.current = state === "paused";
    if (state === "playing") sound.pause().catch(() => {});
    else if (state === "paused") sound.resume().catch(() => {});
    else if (state === "loading") sound.stop();
    else startSound(piece);
  };

  const choose = (key: SettingKey, value: unknown) => {
    const clean = cleanSetting(key, value);
    if (clean !== undefined) setChosen((before) => ({ ...before, [key]: clean }));
  };

  const release = (key: SettingKey) =>
    setChosen(({ [key]: _released, ...rest }) => rest as Partial<Settings>);

  return {
    piece, outdated, chosen, choose, release, changes: countChanges(piece, chosen),
    generate: () => roll(chosen),
    surprise: () => roll({}),
    sound, soundState: state === "playing" && !audible ? ("loading" as const) : state, soundError: error, togglePlay,
    volume, setVolume: (next: number) => { setVolume(next); setMuted(false); },
    muted, toggleMuted: () => setMuted((m) => !m),
    glow, setGlow,
    reducedMotion, drawing, setDrawing,
  };
}

export type FlowFieldsState = ReturnType<typeof useFlowFields>;
