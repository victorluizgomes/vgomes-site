/** The drawing of one piece, in time with its sound, and nothing around it. */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { WORLDS } from "../../lib/flow-fields/settings";
import type { FlowStageHandle, FlowStageProps } from "../../lib/flow-fields/types";
import { StageEngine } from "./stageEngine";

/** Never below 2, so a saved picture is at least twice the world's size. */
const STAGE = { minScale: 2, maxScale: 3 };

export const FlowStage = forwardRef<FlowStageHandle, FlowStageProps>(function FlowStage(
  { piece, sound, paused = false, glow = 0, className = "" },
  ref,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const engine = useRef<StageEngine | null>(null);

  // Order matters: a new piece makes a new engine, then the effects below set it up again.
  useEffect(() => {
    engine.current = new StageEngine(canvas.current!, piece, STAGE);
    return () => {
      engine.current?.destroy();
      engine.current = null;
    };
  }, [piece]);
  useEffect(() => { engine.current!.sound = sound; }, [piece, sound]);
  useEffect(() => { engine.current!.setPaused(paused); }, [piece, paused]);
  useEffect(() => { engine.current!.setGlow(light.current, glow); }, [piece, glow]);

  useImperativeHandle(ref, () => ({
    toPng: () =>
      new Promise((resolve, reject) => {
        if (!canvas.current) return reject(new Error("The drawing is no longer on the page."));
        canvas.current.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png");
      }),
  }), []);

  const { width, height } = WORLDS[piece.aspect];
  return (
    // Full width at the world's shape, unless className places it otherwise. A
    // container with a height of its own, such as a full screen, caps the box, and
    // object-contain then fits the picture in it. `contain` makes this the box the
    // canvases fill without setting `position`, which className may want to set.
    // Hidden from screen readers: whoever places the drawing names it.
    <div
      aria-hidden="true"
      className={`w-full max-h-full ${className}`}
      style={{ aspectRatio: `${width} / ${height}`, contain: "layout" }}
    >
      <canvas ref={canvas} className="absolute inset-0 w-full h-full object-contain" />
      {glow > 0 && <canvas ref={light} className="absolute inset-0 w-full h-full object-contain mix-blend-screen pointer-events-none" />}
    </div>
  );
});
