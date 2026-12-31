/** STAND-IN until the real stage lands: draws the particles, nothing more. */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { FlowSim, hsbToCss, STEPS_PER_SECOND } from "../../lib/flow-fields/sim";
import type { FlowStageHandle, FlowStageProps } from "../../lib/flow-fields/types";

export const FlowStage = forwardRef<FlowStageHandle, FlowStageProps>(function FlowStage({ piece, sound, paused, className }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(ref, () => ({ toPng: () => new Promise((r) => canvas.current!.toBlob((b) => r(b!))) }));
  useEffect(() => {
    const g = canvas.current!.getContext("2d")!;
    let sim: FlowSim, frame = 0, own = 0, last = performance.now();
    const reset = () => { sim = new FlowSim(piece); own = 0; g.fillStyle = hsbToCss(sim.backgroundColor()); g.fillRect(0, 0, sim.width, sim.height); };
    reset();
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!paused) own += (now - last) / 1000;
      last = now;
      const target = Math.floor((sound?.time() ?? own) * STEPS_PER_SECOND);
      if (target < sim.step - 1) reset();
      for (let n = 0; sim.step < target && n < 8; n++) {
        sim.advance();
        for (let i = 0; i < sim.count; i++) { g.fillStyle = hsbToCss(sim.colorOf(i)); g.beginPath(); g.arc(sim.x[i], sim.y[i], sim.sizeOf(i) / 2, 0, 7); g.fill(); }
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [piece, sound, paused]);
  const wide = piece.aspect === "wide";
  return <canvas ref={canvas} width={wide ? 1200 : 720} height={wide ? 675 : 960} className={className} />;
});
