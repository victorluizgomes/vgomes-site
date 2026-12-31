/** The timetable: a piece starts with a short section, then goes on in long ones. */
import type { Piece } from "../settings";

export const BARS = 8;
/** Few enough bars that the first section is made quickly, also in a slow piece. */
export const firstBars = (piece: Piece) => (piece.settings.bpm < 80 ? 2 : 4);

/** Where a section sits. Known without composing anything. */
export interface Slot { index: number; bars: number; /** Seconds from the start of the piece. */ start: number; duration: number }

export function slotAt(piece: Piece, index: number): Slot {
  const bar = 240 / piece.settings.bpm;
  const first = firstBars(piece);
  const before = index === 0 ? 0 : first + (index - 1) * BARS;
  const bars = index === 0 ? first : BARS;
  return { index, bars, start: before * bar, duration: bars * bar };
}
