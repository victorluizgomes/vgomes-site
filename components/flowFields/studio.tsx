/** The working part of the page: canvas, transport and controls. */
import { LoaderCircle, Play, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WORLDS } from "../../lib/flow-fields/settings";
import { FLOW_FIELDS_PATH, pieceToQuery } from "../../lib/flow-fields/share";
import { FlowSim, hsbToCss } from "../../lib/flow-fields/sim";
import type { FlowStageHandle } from "../../lib/flow-fields/types";
import { ControlPanel, FOCUS } from "./controlPanel";
import { FlowStage } from "./flowStage";
import { TransportBar } from "./transportBar";
import { useFlowFields } from "./useFlowFields";
import { useFullscreen } from "./useFullscreen";

const ANNOUNCE = { idle: "", loading: "Preparing the music", playing: "Music playing", paused: "Music paused", error: "" } as const;
const NOTICE_MS = 4000;

/** As wide as the canvas can be with the transport still on screen, but never smaller than a large one. */
export const STUDIO_WIDTH = "clamp(1360px, calc((100vh - 270px) * 1.7778 + 320px), 1800px)";

export function Studio() {
  const flow = useFlowFields();
  const { piece, soundState } = flow;
  const stage = useRef<FlowStageHandle>(null);
  const container = useRef<HTMLDivElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const { full, cover, idle, toggle: toggleFull } = useFullscreen(container);
  const [notice, setNotice] = useState("");
  const [linkToCopy, setLinkToCopy] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => setLinkToCopy(""), [piece]);

  // One listener for the life of the page, always calling the latest handlers.
  const keys = useRef({ togglePlay: flow.togglePlay, generate: flow.generate });
  useEffect(() => { keys.current = { togglePlay: flow.togglePlay, generate: flow.generate }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest?.("a, button, input, select, textarea, summary, video, [contenteditable]")) return;
      if (e.key === " ") { e.preventDefault(); keys.current.togglePlay(); }
      else if (e.key.toLowerCase() === "g") keys.current.generate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const copyLink = async () => {
    if (!piece) return;
    const url = `${window.location.origin}${FLOW_FIELDS_PATH}?${pieceToQuery(piece)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkToCopy("");
      setNotice("Link copied");
    } catch {
      setLinkToCopy(url);
    }
  };

  const saveImage = async () => {
    if (!piece || !stage.current) return;
    setSaving(true);
    try {
      const url = URL.createObjectURL(await stage.current.toPng());
      const link = document.createElement("a");
      link.href = url;
      link.download = `flow-fields-${piece.seed}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setNotice("Image saved");
    } catch {
      setNotice("The image could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const ratio = piece && WORLDS[piece.aspect].width / WORLDS[piece.aspect].height;
  const asleep = full && idle;
  const fade = `transition-opacity duration-500 ${asleep ? "pointer-events-none opacity-0" : "opacity-100"}`;
  const loading = soundState === "loading";
  const covered = loading || soundState === "idle" || soundState === "error";
  /** The empty canvas a piece starts from. */
  const blank = useMemo(() => (piece ? hsbToCss(new FlowSim(piece).backgroundColor()) : undefined), [piece]);

  return (
    <div className="mx-auto w-full" style={{ maxWidth: STUDIO_WIDTH }}>
      <div className="border-y border-[hsl(var(--border))] bg-[hsl(var(--surface))] md:rounded-lg md:border lg:grid lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
        <div
          ref={container}
          className={`min-w-0 lg:border-r lg:border-[hsl(var(--border))] ${full ? "flex h-full w-full items-center justify-center bg-[hsl(var(--background))]" : ""} ${cover ? "fixed inset-0 z-[60]" : "relative"} ${asleep ? "cursor-none" : ""}`}
        >
          {/* Below md the frame has the shape of the piece. From md on it is always wide, so a tall piece never pushes the page down. */}
          <div
            className={full
              ? "relative flex h-full w-full items-center justify-center overflow-hidden"
              : "relative flex aspect-[1200/675] w-full justify-center overflow-hidden bg-[hsl(var(--background))] max-md:aspect-[var(--shape)] md:rounded-t-lg lg:rounded-tr-none"}
            style={{ "--shape": ratio ?? 0.75 } as React.CSSProperties}
          >
            {piece && ratio && (
              <div
                role="img"
                aria-label={`Generative drawing, seed ${piece.seed}: coloured particles following a flow field`}
                className={full ? "relative shrink-0" : "relative h-full max-w-full"}
                style={{ aspectRatio: ratio, width: full ? `min(100vw, calc(100dvh * ${ratio}))` : undefined }}
              >
                <FlowStage
                  ref={stage}
                  piece={piece}
                  sound={flow.sound ?? undefined}
                  paused={!flow.drawing}
                  glow={flow.glow}
                  className="absolute inset-0 block h-full w-full"
                />
              </div>
            )}
            {/* The piece starts over when its music is ready. Until then this hides the drawing, so it is seen to start once. */}
            {piece && ratio && (
              <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={loading ? "" : "opacity-0 transition-opacity duration-300 motion-reduce:transition-none"}
                  style={{ background: blank, aspectRatio: ratio, ...(full ? { width: `min(100vw, calc(100dvh * ${ratio}))` } : { height: "100%", maxWidth: "100%" }) }}
                />
              </div>
            )}
            {piece && covered && (
              <div className={`absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 ${loading ? "" : fade}`}>
                <StartButton flow={flow} next={playButton} />
                {flow.reducedMotion && !flow.drawing && (
                  <button
                    type="button"
                    onClick={() => flow.setDrawing(true)}
                    className={`h-11 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-5 text-sm text-[hsl(var(--foreground))] transition-colors hover:border-[hsl(var(--text-secondary))] ${FOCUS}`}
                  >
                    Draw it without sound
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={full ? `absolute inset-x-0 bottom-0 border-t border-[hsl(var(--border))] bg-[hsl(var(--surface))] ${fade}` : "border-t border-[hsl(var(--border))]"}>
            {linkToCopy && (
              <div className="flex items-center gap-3 border-b border-[hsl(var(--border))] py-2 pl-4 pr-2 text-sm text-[hsl(var(--text-secondary))]">
                <label htmlFor="flow-link" className="shrink-0">Copy this link</label>
                <input
                  id="flow-link"
                  readOnly
                  autoFocus
                  value={linkToCopy}
                  onFocus={(e) => e.target.select()}
                  className={`h-11 min-w-0 flex-1 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 font-mono text-base text-[hsl(var(--foreground))] lg:h-8 lg:text-xs ${FOCUS}`}
                />
                <button type="button" aria-label="Close" onClick={() => setLinkToCopy("")} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded lg:h-8 ${FOCUS}`}>
                  <X size={16} aria-hidden />
                </button>
              </div>
            )}
            <TransportBar ref={playButton} {...flow} full={full} toggleFull={toggleFull} copyLink={copyLink} saveImage={saveImage} saving={saving} />
            {/* Above the bar, so that saying something moves nothing. */}
            <p
              role="status"
              className={`pointer-events-none absolute bottom-full right-3 mb-3 rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-1.5 text-sm text-[hsl(var(--foreground))] transition-opacity duration-200 ${notice ? "opacity-100" : "opacity-0"}`}
            >
              {notice}
            </p>
          </div>
          <p aria-live="polite" className="sr-only">{ANNOUNCE[soundState]}</p>
          <p aria-live="polite" className="sr-only">{piece ? `New piece, seed ${piece.seed}` : ""}</p>
        </div>

        <div className="contents lg:relative lg:block">
          <ControlPanel {...flow} />
        </div>
      </div>
      {flow.outdated && (
        <p className="px-4 pt-3 text-sm text-[hsl(var(--text-secondary))] md:px-0">
          This link was made with an earlier version of the page, so the piece may look and sound different from when it was shared.
        </p>
      )}
    </div>
  );
}

/** The one big button. It covers the canvas until the music plays, and says what went wrong if it cannot. */
function StartButton({ flow, next }: { flow: ReturnType<typeof useFlowFields>; next: React.RefObject<HTMLButtonElement> }) {
  const button = useRef<HTMLButtonElement>(null);
  const loading = flow.soundState === "loading";

  // When it goes, a keyboard visitor lands on the transport's play button instead of nowhere.
  useLayoutEffect(() => {
    const self = button.current;
    const heir = next.current;
    return () => { if (self?.matches(":focus-visible")) heir?.focus(); };
  }, [next]);

  return (
    <>
      <p role="alert" className={flow.soundError ? "max-w-sm rounded border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-4 py-2 text-center text-sm text-[hsl(var(--foreground))]" : "sr-only"}>
        {flow.soundState === "error" ? flow.soundError ?? "The sound could not start." : ""}
      </p>
      <button
        ref={button}
        type="button"
        aria-disabled={loading}
        onClick={() => { if (!loading) flow.togglePlay(); }}
        className={`flex h-14 items-center gap-3 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--background))] pl-5 pr-6 text-base font-medium text-[hsl(var(--foreground))] transition-colors ${loading ? "cursor-default" : "hover:border-[hsl(var(--text-secondary))]"} ${FOCUS}`}
      >
        {loading
          ? <LoaderCircle size={18} aria-hidden className="text-[hsl(var(--accent-tertiary))] motion-safe:animate-spin" />
          : <Play size={18} aria-hidden fill="currentColor" className="text-[hsl(var(--accent-tertiary))]" />}
        {loading ? "Preparing the music" : flow.soundState === "error" ? "Try again" : "Play with sound"}
      </button>
    </>
  );
}
