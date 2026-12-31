/**
 * The Lucid Paths flow field, without any drawing.
 *
 * Two copies run for each piece: the stage steps one to draw it, the composer
 * steps another a few bars ahead to write the music. They must agree exactly, so
 * this file uses no clock, no DOM and no Math.random, and moves only in steps.
 */
import { createNoise, createRng, deriveSeed, Noise3, randFloat, randInt, Rng } from "./random";
import { driftToZOffInc, Piece, smoothnessToInc, WORLDS } from "./settings";

export const STEPS_PER_SECOND = 60;
/** The minted pieces were captured at 30 frames a second. We take two half-size steps for each. */
const FRAMES_PER_STEP = 30 / STEPS_PER_SECOND;

/** Side of a field cell, in world units. */
const CELL = 10;
/** Rows of the original canvas: the field changed by zOffInc once per row, 40 times a frame. */
const ORIGINAL_ROWS = 40;

/** Three numbers that wander up and down. With p5's HSB mode they are hue, saturation, brightness. */
class ColorChanger {
  private count = 0;
  constructor(readonly value: [number, number, number], private up: boolean[], private rate: number[], private fixed0 = false) {}

  static roll(rng: Rng, hue?: number) {
    const values = [0, 0, 0].map(() => randInt(rng, 0, 255)) as [number, number, number];
    const up = values.map(() => rng() < 0.5);
    const rates = values.map(() => randInt(rng, 1, 20));
    if (hue !== undefined) values[0] = hue;
    return new ColorChanger(values, up, rates, hue !== undefined);
  }

  change() {
    this.count++;
    for (let i = this.fixed0 ? 1 : 0; i < 3; i++) {
      if (this.count % this.rate[i] !== 0) continue;
      this.value[i] += this.up[i] ? 1 : -1;
      if (this.value[i] >= 255 || this.value[i] <= 0) this.up[i] = this.value[i] <= 0;
    }
  }
}

export type Hsb = [hue: number, saturation: number, brightness: number];

/** p5 clips saturation and brightness to 100 while they run to 255. Much of the look comes from that. */
const clip = (c: Hsb): Hsb => [c[0], Math.min(100, c[1]), Math.min(100, c[2])];

/** hue 0..359, saturation and brightness 0..100, as p5's HSB mode has them. */
export function hsbToCss([h, s, b]: Hsb, alpha = 1): string {
  const v = b / 100;
  const l = v * (1 - s / 200);
  const sl = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
  return `hsla(${h.toFixed(1)}, ${(sl * 100).toFixed(1)}%, ${(l * 100).toFixed(1)}%, ${alpha})`;
}

export class FlowSim {
  readonly width: number;
  readonly height: number;
  readonly count: number;
  /** Steps taken so far. Seconds into the piece = step / STEPS_PER_SECOND. */
  step = 0;

  // One entry per particle. Positions are in world units with y pointing down.
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  /** How far the heading turned in the last step, in radians, clockwise positive. */
  readonly turn: Float64Array;
  /** 1 if the particle left one edge and came back at the opposite one in the last step. */
  readonly wrapped: Uint8Array;

  private readonly colors: ColorChanger[] = [];
  private readonly breath: Float64Array;
  private readonly breathMin: Float64Array;
  private readonly breathRate: Float64Array;
  private readonly breathUp: Uint8Array;
  private readonly background: ColorChanger;
  private readonly shapeColor: ColorChanger;
  private readonly noise: Noise3;
  private readonly rng: Rng;
  private readonly inc: number;
  private readonly zOffInc: number;
  private hu: number;
  private huUp: boolean;
  private angle: number;
  private angleUp = true;

  constructor(readonly piece: Piece) {
    const { settings: s, hidden } = piece;
    ({ width: this.width, height: this.height } = WORLDS[piece.aspect]);
    const n = (this.count = s.particleCount);
    this.x = new Float64Array(n); this.y = new Float64Array(n);
    this.vx = new Float64Array(n); this.vy = new Float64Array(n);
    this.turn = new Float64Array(n); this.wrapped = new Uint8Array(n);
    this.breath = new Float64Array(n); this.breathMin = new Float64Array(n);
    this.breathRate = new Float64Array(n); this.breathUp = new Uint8Array(n).fill(1);
    this.noise = createNoise(deriveSeed(piece.seed, "noise"));
    this.inc = smoothnessToInc(s.smoothness);
    this.zOffInc = driftToZOffInc(s.drift);
    this.angle = hidden.angMult;

    const world = createRng(deriveSeed(piece.seed, "world"));
    this.background = ColorChanger.roll(world);
    this.shapeColor = ColorChanger.roll(world);
    this.hu = randInt(world, hidden.huMin, hidden.huMax);
    this.huUp = world() < 0.5;

    const rng = (this.rng = createRng(deriveSeed(piece.seed, "particles")));
    for (let i = 0; i < n; i++) {
      this.colors.push(ColorChanger.roll(rng, s.colorMode === "family" ? hidden.colorScheme : undefined));
      const own = randInt(rng, 1, 20);
      this.breath[i] = this.breathMin[i] = hidden.sameBreathing ? s.size : own;
      const rate = randFloat(rng, 0.1, 0.5);
      this.breathRate[i] = hidden.sameBreathingRate ? 0.25 : rate;
      this.x[i] = rng() * this.width;
      this.y[i] = rng() * this.height;
    }
  }

  /** The direction of the field where a particle stands. */
  private fieldAngle(x: number, y: number): number {
    const { settings: s, hidden } = this.piece;
    if (s.flow === "straight") return hidden.angTurn;
    const base = this.angle + hidden.angTurn;
    if (s.flow === "circling") return base;
    const row = Math.floor(y / CELL);
    const z = (this.step * FRAMES_PER_STEP * ORIGINAL_ROWS + row) * this.zOffInc;
    return this.noise(Math.floor(x / CELL) * this.inc, row * this.inc, z) * Math.PI * 2 + base;
  }

  /** Moves everything on by 1/60 s. */
  advance() {
    const { settings: s, hidden } = this.piece;
    const dt = FRAMES_PER_STEP;
    if (s.rotate || s.flow === "circling") {
      this.angle += (this.angleUp ? 0.01 : -0.01) * dt;
      if (this.angle >= 100) this.angleUp = false;
      else if (this.angle <= 0) this.angleUp = true;
    }
    if (hidden.backgroundShifts && this.step % 2 === 0) this.background.change();
    if (hidden.shapeColorShifts && this.step % 2 === 0) this.shapeColor.change();
    this.hu += (this.huUp ? 1 : -1) * hidden.huSpeed * dt;
    if (this.hu >= hidden.huMax) this.huUp = false;
    else if (this.hu <= hidden.huMin) this.huUp = true;

    for (let i = 0; i < this.count; i++) {
      const angle = this.fieldAngle(this.x[i], this.y[i]);
      const oldX = this.vx[i], oldY = this.vy[i];
      let vx = oldX + Math.cos(angle) * dt;
      let vy = oldY + Math.sin(angle) * dt;
      const speed = Math.hypot(vx, vy);
      if (speed > s.speed) { vx *= s.speed / speed; vy *= s.speed / speed; }
      this.vx[i] = vx; this.vy[i] = vy;
      this.turn[i] = Math.atan2(oldX * vy - oldY * vx, oldX * vx + oldY * vy);
      let x = this.x[i] + vx * dt;
      let y = this.y[i] + vy * dt;
      let wrapped = 0;
      if (x > this.width || x < 0) { x = x < 0 ? this.width : 0; y = this.rng() * this.height; wrapped = 1; }
      if (y > this.height || y < 0) { y = y < 0 ? this.height : 0; x = this.rng() * this.width; wrapped = 1; }
      this.x[i] = x; this.y[i] = y; this.wrapped[i] = wrapped;
      this.colors[i].change();

      this.breath[i] += (this.breathUp[i] ? 1 : -1) * this.breathRate[i] * dt;
      if (this.breath[i] >= this.breathMin[i] + 20) this.breathUp[i] = 0;
      else if (this.breath[i] <= this.breathMin[i]) this.breathUp[i] = 1;
    }
    this.step++;
  }

  /** Diameter of particle i, before any note pulse. */
  sizeOf(i: number): number {
    return this.piece.settings.breathe ? this.breath[i] : this.piece.settings.size;
  }

  colorOf(i: number): Hsb {
    const { settings: s, hidden } = this.piece;
    if (s.colorMode === "solid") return [this.hu, hidden.sat, hidden.brt];
    const [h, sat, bri] = this.colors[i].value;
    return clip([s.colorMode === "shift" ? this.hu : h, sat, bri]);
  }

  backgroundColor(): Hsb {
    return this.piece.settings.blackBackground ? [0, 0, 5] : clip(this.background.value);
  }

  shapeStroke(): Hsb {
    const { hidden } = this.piece;
    if (hidden.shapeColorShifts) return clip(this.shapeColor.value);
    return hidden.shapeIsWhite ? [0, 0, 100] : [0, 0, 0];
  }
}
