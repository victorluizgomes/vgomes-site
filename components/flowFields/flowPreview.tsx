/** A small silent stage for pages that are about something else. Fills its box; give the box a size. */
import { useEffect, useRef, useState } from "react";
import { createRng, deriveSeed, randFloat, randInt } from "../../lib/flow-fields/random";
import { createPiece, newSeed, Piece } from "../../lib/flow-fields/settings";
import { STEPS_PER_SECOND } from "../../lib/flow-fields/sim";
import type { FlowPreviewProps } from "../../lib/flow-fields/types";
import { StageEngine } from "./stageEngine";

/** Drawn unseen before a piece is shown, so it never opens on an empty colour. */
const LEAD_SECONDS = 6;
/** By then the canvas is full. */
const PIECE_SECONDS = 40;
const FADE_MS = 2000;
const PREVIEW = { minScale: 0.5, maxScale: 1.5, cover: true, stepsPerFrame: 2, budgetMs: 3, lead: LEAD_SECONDS };

/** Any seed, held to thin and gentle paths. */
function previewPiece(particleCount: number): Piece {
  const seed = newSeed();
  const rng = createRng(deriveSeed(seed, "preview"));
  return createPiece(seed, "wide", {
    particleCount,
    size: randInt(rng, 2, 6),
    speed: randFloat(rng, 0.9, 1.4),
    smoothness: Math.max(0.5, createPiece(seed, "wide").settings.smoothness),
    shape: "none",
    breathe: false,
  });
}

export function FlowPreview({ className = "", particleCount = 220 }: FlowPreviewProps) {
  const box = useRef<HTMLDivElement>(null);
  const engines = useRef(new Map<Piece, StageEngine>());
  const [near, setNear] = useState(false);
  const [still, setStill] = useState(false);
  /** The piece on show, and during a change the next one above it. */
  const [pieces, setPieces] = useState<Piece[]>([]);
  const started = pieces.length > 0;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "100px" });
    observer.observe(box.current!);
    return () => {
      query.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (near && !started) setPieces([previewPiece(particleCount)]);
  }, [near, started, particleCount]);

  const running = near && !still;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setPieces((now) => {
        const top = engines.current.get(now[now.length - 1]);
        const seconds = top ? top.step / STEPS_PER_SECOND : 0;
        if (now.length > 1) return seconds > LEAD_SECONDS + FADE_MS / 1000 + 0.5 ? now.slice(-1) : now;
        return seconds > LEAD_SECONDS + PIECE_SECONDS ? [...now, previewPiece(particleCount)] : now;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running, particleCount]);

  return (
    <div ref={box} aria-hidden="true" className={`overflow-hidden ${className}`}>
      {pieces.map((piece) => (
        <Layer key={piece.seed} piece={piece} paused={!running} engines={engines.current} />
      ))}
    </div>
  );
}

function Layer({ piece, paused, engines }: { piece: Piece; paused: boolean; engines: Map<Piece, StageEngine> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const engine = new StageEngine(canvas.current!, piece, PREVIEW);
    engines.set(piece, engine);
    return () => {
      engine.destroy();
      engines.delete(piece);
    };
  }, [piece, engines]);
  useEffect(() => { engines.get(piece)!.setPaused(paused); }, [piece, engines, paused]);
  // The engine clears this opacity once the lead is drawn, and the change fades in.
  return (
    <canvas
      ref={canvas}
      className="absolute inset-0 w-full h-full object-cover transition-opacity motion-reduce:transition-none"
      style={{ opacity: 0, transitionDuration: `${FADE_MS}ms` }}
    />
  );
}
