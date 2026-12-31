/** The timetable: a piece starts with a short section, then goes on in long ones. */
import type { Piece } from "../settings";

export const FIRST_BARS = 4;
export const BARS = 8;

/** Where a section sits. Known without composing anything. */
export interface Slot { index: number; bars: number; /** Seconds from the start of the piece. */ start: number; duration: number }

export function slotAt(piece: Piece, index: number): Slot {
  const bar = 240 / piece.settings.bpm;
  const before = index === 0 ? 0 : FIRST_BARS + (index - 1) * BARS;
  const bars = index === 0 ? FIRST_BARS : BARS;
  return { index, bars, start: before * bar, duration: bars * bar };
}
