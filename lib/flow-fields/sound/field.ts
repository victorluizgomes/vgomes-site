/**
 * Listens to the flow field: steps a simulation through one section and writes
 * down what the composer needs. Bars tell how the whole field moves, cells
 * (sixteenths) tell what each melody particle did.
 */
import type { Piece } from "../settings";
import { FlowSim, STEPS_PER_SECOND } from "../sim";

export interface BarReading {
  /** 0..1 on a fixed scale: how much the particles turn, compared with all pieces. */
  turbulence: number;
  /** -1..1: livelier (+) or calmer (-) than this piece has lately been. */
  change: number;
  /** 0..1: length of the mean heading vector. */
  alignment: number;
  /** 0..1: 1 = particles evenly spread over the canvas. */
  spread: number;
}

/** What one particle did around one sixteenth. */
export interface Cell {
  /** The largest change of heading inside the window, in radians. */
  bend: number;
  /** It left one edge and came back at another. */
  crossed: boolean;
  /** Where it was then: 0..1, x to the right, height upwards. */
  x: number;
  height: number;
}

export interface SectionReading { bars: BarReading[]; /** [particle][cell] */ cells: Cell[][] }

/** Headings are compared over 0.15 s: long enough to hear as one gesture. */
const WINDOW = 9;
/** Mean turn per step, in radians, of the most knotted fields. */
const FULL_TURN = 0.06;
const COLUMNS = 8, ROWS = 6;

/** A running mean and typical distance from it, for judging change within one piece. */
class Baseline {
  private mean = 0;
  private spread = 0;
  private seen = 0;
  constructor(private readonly least: (mean: number) => number) {}

  /** How unusual a value is (about -2..2), before it joins the past. */
  judge(value: number): number {
    if (!this.seen) this.mean = value;
    const off = value - this.mean;
    const score = off / Math.max(this.spread * 1.25, this.least(this.mean));
    const rate = Math.max(1 / 14, 1 / ++this.seen);
    this.mean += off * rate;
    this.spread += (Math.abs(off) - this.spread) * rate;
    return Math.max(-2, Math.min(2, score));
  }
}

const emptyCell = (): Cell => ({ bend: 0, crossed: false, x: 0.5, height: 0.5 });

export class FieldReader {
  private readonly sim: FlowSim;
  private readonly voices: number;
  private readonly recent: Float64Array[];
  private readonly sums: Float64Array;
  /** Movement just before a section's end belongs to the first cell of the next. */
  private early: (Cell | null)[];
  private readonly turning = new Baseline((m) => 0.03 * m + 0.0003);
  private readonly aligning = new Baseline(() => 0.01);
  private readonly spreading = new Baseline(() => 0.008);

  constructor(piece: Piece) {
    this.sim = new FlowSim(piece);
    this.voices = Math.min(piece.settings.voices, this.sim.count);
    this.recent = Array.from({ length: this.voices }, () => new Float64Array(WINDOW));
    this.sums = new Float64Array(this.voices);
    this.early = Array(this.voices).fill(null);
  }

  /** Steps the field to `start + bars` and reports on the way. Times in seconds of the piece. */
  read(start: number, bars: number, barSeconds: number): SectionReading {
    const { sim, voices } = this;
    const cellCount = bars * 16, cellSeconds = barSeconds / 16;
    const cells = Array.from({ length: voices }, (_, p) => {
      const row = Array.from({ length: cellCount }, emptyCell);
      if (this.early[p]) row[0] = this.early[p]!;
      return row;
    });
    this.early = Array(voices).fill(null);
    const out: BarReading[] = [];

    for (let bar = 0; bar < bars; bar++) {
      const until = Math.floor((start + (bar + 1) * barSeconds) * STEPS_PER_SECOND);
      let turned = 0, aligned = 0, steps = 0;
      while (sim.step < until) {
        sim.advance();
        steps++;
        let hx = 0, hy = 0;
        for (let i = 0; i < sim.count; i++) {
          turned += Math.abs(sim.turn[i]);
          const speed = Math.hypot(sim.vx[i], sim.vy[i]) || 1;
          hx += sim.vx[i] / speed; hy += sim.vy[i] / speed;
        }
        aligned += Math.hypot(hx, hy) / sim.count;
        const at = Math.round((sim.step / STEPS_PER_SECOND - start) / cellSeconds);
        for (let p = 0; p < voices; p++) this.follow(p, at < cellCount ? cells[p][Math.max(0, at)] : (this.early[p] ??= emptyCell()));
      }
      steps = Math.max(1, steps);
      const turn = turned / steps / sim.count, alignment = aligned / steps, spread = this.spread();
      const change = 0.6 * this.turning.judge(turn) - 0.25 * this.aligning.judge(alignment) + 0.3 * this.spreading.judge(spread);
      out.push({ turbulence: Math.min(1, Math.sqrt(turn / FULL_TURN)), change: Math.tanh(change), alignment, spread });
    }
    return { bars: out, cells };
  }

  private follow(p: number, cell: Cell) {
    const { sim } = this;
    const slot = sim.step % WINDOW;
    this.sums[p] += sim.turn[p] - this.recent[p][slot];
    this.recent[p][slot] = sim.turn[p];
    const bend = Math.abs(this.sums[p]);
    const crossed = sim.wrapped[p] === 1;
    if (bend < cell.bend && !crossed) return;
    cell.bend = Math.max(bend, cell.bend);
    cell.crossed ||= crossed;
    cell.x = sim.x[p] / sim.width;
    cell.height = 1 - sim.y[p] / sim.height;
  }

  /** How evenly particles cover a coarse grid (entropy, 1 = perfectly even). */
  private spread(): number {
    const { sim } = this;
    const boxes = new Float64Array(COLUMNS * ROWS);
    for (let i = 0; i < sim.count; i++) {
      const c = Math.min(COLUMNS - 1, Math.floor((sim.x[i] / sim.width) * COLUMNS));
      const r = Math.min(ROWS - 1, Math.floor((sim.y[i] / sim.height) * ROWS));
      boxes[r * COLUMNS + c]++;
    }
    let sum = 0;
    boxes.forEach((n) => { if (n) sum -= (n / sim.count) * Math.log(n / sim.count); });
    return sum / Math.log(COLUMNS * ROWS);
  }
}
