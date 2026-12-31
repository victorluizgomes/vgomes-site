/** Draws one piece on a canvas and keeps it in time. No React here: FlowStage and FlowPreview wrap it. */
import { FlowSim, Hsb, STEPS_PER_SECOND } from "../../lib/flow-fields/sim";
import { Piece, WORLDS } from "../../lib/flow-fields/settings";
import type { FlowSound, NoteCue } from "../../lib/flow-fields/types";

/** Catching up may use this much of a frame, so the page stays usable. */
const FRAME_BUDGET_MS = 10;
/** While frames arrive late, the browser is still painting the last ones: hand it less. */
const LATE_FRAME_MS = 40;
const LATE_BUDGET_MS = 4;
/** An audio clock may step back a little when it is corrected. More than this is a restart. */
const CLOCK_SLACK_STEPS = 15;
/** A silent stage waits for a slow device instead of piling up work. */
const MAX_SILENT_LAG_S = 0.25;
const MAX_PIXELS = 6_500_000;
/** The seconds a picture that never moves is drawn ahead. */
export const STILL_SECONDS = 10;

export interface StageOptions {
  /** Canvas pixels per world unit, at least and at most. The displayed size decides between them. */
  minScale: number;
  maxScale: number;
  /** Seconds drawn, unseen, before the picture is shown. */
  lead?: number;
  /** The canvas fills its box and is cropped (object-cover) instead of fitted inside it. */
  cover?: boolean;
  /** Wait until this many steps are due, to save power. */
  stepsPerFrame?: number;
  budgetMs?: number;
}

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

/** The same colour as hsbToCss, several times quicker to write and to parse. This runs 100,000 times a second. */
function hsbToHex([h, s, b]: Hsb): string {
  const v = b * 2.55, drop = s / 100;
  const channel = (n: number) => {
    const k = (n + h / 60 + 6) % 6;
    return HEX[Math.round(v * (1 - drop * Math.max(0, Math.min(k, 4 - k, 1))))];
  };
  return "#" + channel(5) + channel(3) + channel(1);
}

/** 0..1 over a note: a quick swell, then a soft fall that ends with the note. */
function noteShape(cue: NoteCue, time: number): number {
  const t = time - cue.time;
  if (t <= 0 || t >= cue.duration) return 0;
  const attack = Math.min(0.09, cue.duration * 0.3);
  const x = t < attack ? 1 - t / attack : (t - attack) / (cue.duration - attack);
  return ((1 + Math.cos(Math.PI * x)) / 2) * (0.7 + 0.3 * (cue.velocity / 127));
}

export class StageEngine {
  sound?: FlowSound;
  private sim!: FlowSim;
  private readonly g: CanvasRenderingContext2D;
  private scale = 0;
  /** Seconds, when there is no sound to follow. */
  private own = 0;
  private soundWasOn = false;
  private paused = false;
  /** Steps to draw before anything is shown. Reached at once when 0. */
  private ahead = 0;
  private hidden = false;
  private frame = 0;
  private last = 0;
  private displayedWidth = 0;
  private readonly observer: ResizeObserver;
  private glow = 0;
  private glowContext: CanvasRenderingContext2D | null = null;
  /** How far each melody particle is into its note, 0..1, at the last step drawn. */
  private readonly swell: number[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly piece: Piece, private readonly options: StageOptions) {
    this.g = canvas.getContext("2d", { alpha: false })!;
    this.observer = new ResizeObserver(([entry]) => {
      this.measure(entry.contentRect.width, entry.contentRect.height);
      this.wake();
    });
    this.measure(canvas.clientWidth, canvas.clientHeight);
    this.restart();
    this.observer.observe(canvas);
    canvas.addEventListener("contextrestored", this.restart);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.observer.disconnect();
    this.canvas.removeEventListener("contextrestored", this.restart);
  }

  /** The steps drawn so far, for tests and for the preview's change of piece. */
  get step() { return this.sim.step; }

  setPaused(paused: boolean) {
    // Paused before there is anything to see: draw ahead, unseen, and show that.
    if (paused && !this.soundWasOn && this.sim.step < STEPS_PER_SECOND / 2) this.drawAhead(STILL_SECONDS);
    this.paused = paused;
    this.last = 0;
    this.wake();
  }

  setGlow(canvas: HTMLCanvasElement | null, amount: number) {
    this.glow = canvas ? amount : 0;
    this.glowContext = canvas && canvas.getContext("2d");
    if (canvas) {
      // Light has no fine detail, so world size is enough.
      canvas.width = this.sim.width;
      canvas.height = this.sim.height;
      this.drawGlow();
    }
  }

  private wake() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private restart = () => {
    this.sim = new FlowSim(this.piece);
    this.own = 0;
    this.swell.length = 0;
    this.resize(this.wantedScale(), false);
    this.fillBackground(1);
    this.ahead = 0;
    this.show(true);
    this.drawAhead(this.paused ? STILL_SECONDS : this.options.lead ?? 0);
    this.wake();
  };

  private drawAhead(seconds: number) {
    this.ahead = Math.max(this.ahead, seconds * STEPS_PER_SECOND);
    if (this.sim.step < this.ahead) this.show(false);
  }

  private show(visible: boolean) {
    this.hidden = !visible;
    this.canvas.style.opacity = visible ? "" : "0";
  }

  private measure(width: number, height: number) {
    const world = WORLDS[this.piece.aspect];
    const fit = this.options.cover ? Math.max : Math.min;
    this.displayedWidth = fit(width, (height * world.width) / world.height);
  }

  private wantedScale() {
    const { minScale, maxScale } = this.options;
    const { width, height } = WORLDS[this.piece.aspect];
    const most = Math.min(maxScale, Math.sqrt(MAX_PIXELS / (width * height)));
    const shown = (this.displayedWidth * window.devicePixelRatio) / width;
    // Quarter steps, so dragging a window edge does not redraw at every pixel.
    return Math.min(most, Math.max(minScale, Math.ceil(shown * 4) / 4));
  }

  /** Changes the canvas's own size, which empties it unless the picture is kept. */
  private resize(scale: number, keep: boolean) {
    const { canvas, g } = this;
    let kept: HTMLCanvasElement | null = null;
    if (keep) {
      kept = document.createElement("canvas");
      kept.width = canvas.width;
      kept.height = canvas.height;
      kept.getContext("2d", { alpha: false })!.drawImage(canvas, 0, 0);
    }
    this.scale = scale;
    canvas.width = Math.round(this.sim.width * scale);
    canvas.height = Math.round(this.sim.height * scale);
    if (kept) {
      g.imageSmoothingQuality = "high";
      g.drawImage(kept, 0, 0, canvas.width, canvas.height);
      kept.width = 0;
    }
    g.setTransform(canvas.width / this.sim.width, 0, 0, canvas.height / this.sim.height, 0, 0);
  }

  /** The step the picture should be at now. */
  private target(now: number): number {
    const passed = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    if (this.paused) return this.hidden ? this.ahead : this.sim.step;

    const heard = this.sound ? this.sound.time() : null;
    if (heard !== null) {
      const target = Math.floor(heard * STEPS_PER_SECOND);
      if (!this.soundWasOn || target < this.sim.step - CLOCK_SLACK_STEPS) this.restart();
      this.soundWasOn = true;
      return target;
    }
    this.soundWasOn = false;
    if (this.hidden) return this.ahead;
    // Silent: go on from wherever the drawing is, also after sound or a still picture.
    const drawn = this.sim.step / STEPS_PER_SECOND;
    this.own = Math.min(Math.max(this.own, drawn) + passed, drawn + MAX_SILENT_LAG_S);
    return Math.floor(this.own * STEPS_PER_SECOND);
  }

  private tick = (now: number) => {
    this.frame = 0;
    const late = this.last > 0 && now - this.last > LATE_FRAME_MS;
    const target = this.target(now);
    // Only ever sharper: going back down would soften the picture for nothing.
    const wanted = this.wantedScale();
    if (wanted > this.scale) this.resize(wanted, true);

    const due = target - this.sim.step;
    if (due >= (this.options.stepsPerFrame ?? 1) || (due > 0 && this.hidden)) {
      const budget = this.options.budgetMs ?? (late ? LATE_BUDGET_MS : FRAME_BUDGET_MS);
      const start = performance.now();
      do this.drawStep(); while (this.sim.step < target && performance.now() - start < budget);
    }
    if (this.hidden && this.sim.step >= this.ahead) this.show(true);
    if (this.glow > 0) this.drawGlow();
    if (!this.paused || this.hidden) this.wake();
  };

  private fillBackground(alpha: number) {
    const { g, sim } = this;
    g.globalAlpha = alpha;
    g.fillStyle = hsbToHex(sim.backgroundColor());
    g.fillRect(0, 0, sim.width, sim.height);
    g.globalAlpha = 1;
  }

  private drawStep() {
    const { g, sim, swell } = this;
    const { fade, notePulse, shape } = this.piece.settings;
    sim.advance();
    // Once per original frame, which is two steps.
    if (fade > 0 && sim.step % 2 === 1) this.fillBackground(fade / 100);

    swell.length = 0;
    if (this.soundWasOn) {
      // The time of this step, not of the clock: a late drawing swells in the same places.
      const time = sim.step / STEPS_PER_SECOND;
      for (const cue of this.sound!.sounding(time)) swell[cue.particle] = Math.max(swell[cue.particle] ?? 0, noteShape(cue, time));
    }
    for (let i = 0; i < sim.count; i++) if (!swell[i]) this.drawParticle(i, 1);
    // Sounding particles go last, or the crowd would cover the melody's beads as they form.
    for (let i = 0; i < swell.length; i++) if (swell[i]) this.drawParticle(i, 1 + 1.6 * notePulse * swell[i]);
    if (shape !== "none") this.drawShape(shape);
  }

  private drawParticle(i: number, grown: number) {
    const { g, sim } = this;
    g.fillStyle = hsbToHex(sim.colorOf(i));
    g.beginPath();
    g.arc(sim.x[i], sim.y[i], (sim.sizeOf(i) / 2) * grown, 0, Math.PI * 2);
    g.fill();
  }

  /** An outline an eighth inside the largest centred square, as on the 400x400 originals. */
  private drawShape(shape: "circle" | "triangle" | "square") {
    const { g, sim } = this;
    const square = Math.min(sim.width, sim.height);
    const side = square * 0.75;
    const left = (sim.width - side) / 2, top = (sim.height - side) / 2;
    g.beginPath();
    if (shape === "circle") g.arc(sim.width / 2, sim.height / 2, side / 2, 0, Math.PI * 2);
    else if (shape === "square") g.rect(left, top, side, side);
    else {
      g.moveTo(left + side / 2, top);
      g.lineTo(left + side, top + side);
      g.lineTo(left, top + side);
      g.closePath();
    }
    g.lineWidth = square / 40;
    g.strokeStyle = hsbToHex(sim.shapeStroke());
    g.stroke();
  }

  private drawGlow() {
    const { glowContext: g, sim, swell } = this;
    if (!g) return;
    g.clearRect(0, 0, sim.width, sim.height);
    for (let i = 0; i < swell.length; i++) {
      if (!swell[i]) continue;
      const [hue, saturation, brightness] = sim.colorOf(i);
      // A dark particle still gives light: its own hue, lit.
      const color = hsbToHex([hue, saturation, Math.max(brightness, 75)]);
      const radius = sim.sizeOf(i) * 1.2 + 14;
      const light = g.createRadialGradient(sim.x[i], sim.y[i], 0, sim.x[i], sim.y[i], radius);
      light.addColorStop(0, color + "a0");
      light.addColorStop(0.4, color + "48");
      light.addColorStop(1, color + "00");
      g.globalAlpha = this.glow * swell[i];
      g.fillStyle = light;
      g.fillRect(sim.x[i] - radius, sim.y[i] - radius, radius * 2, radius * 2);
    }
    g.globalAlpha = 1;
  }
}
