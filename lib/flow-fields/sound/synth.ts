/** PHYZOME in WebAssembly: a song in, stereo samples out. Runs in the worker, and in tests. */
import type { Song } from "./score";

export const SAMPLE_RATE = 48_000;
/** Every render rings on for this long after its last beat. */
export const TAIL_SECONDS = 4;
/** Its memory never shrinks. Past this we start afresh. */
const HEAP_LIMIT = 220e6;
/** Room for its answers, in bytes. */
const ANSWER = 1 << 16;
/** Frames worked out in one call. */
const BLOCK = 4096;

interface Exports {
  memory: WebAssembly.Memory;
  __wasm_call_ctors?(): void;
  sound_alloc(bytes: number, align: number): number;
  sound_free(pointer: number, bytes: number, align: number): void;
  /** Handle of a song that is ready to play, or 0 and the reason in `out`. */
  web_open(text: number, length: number, out: number, room: number): bigint;
  web_close(song: bigint): number;
  web_play(song: bigint, left: number, frames: number, right: number, sameFrames: number): number;
}
interface Desk { exports: Exports; answer: number; left: number; right: number }

export class Synth {
  private desk: Desk | null = null;
  constructor(private readonly module: WebAssembly.Module) {}

  get heapBytes() { return this.desk?.exports.memory.buffer.byteLength ?? 0; }

  render(song: Song): { left: Float32Array; right: Float32Array } {
    try {
      const { exports: e, answer, left, right } = (this.desk ??= this.open());
      const text = new TextEncoder().encode(JSON.stringify(song));
      const at = e.sound_alloc(text.length, 16) >>> 0;
      new Uint8Array(e.memory.buffer).set(text, at);
      const handle = e.web_open(at, text.length, answer, ANSWER);
      e.sound_free(at, text.length, 16);
      if (!handle) throw new Error(new TextDecoder().decode(new Uint8Array(e.memory.buffer, answer, 600)).split("\0")[0]);

      const frames = Math.round(((song.beats * 60) / song.bpm + TAIL_SECONDS) * SAMPLE_RATE);
      const out = { left: new Float32Array(frames), right: new Float32Array(frames) };
      for (let done = 0; done < frames; done += BLOCK) {
        const n = Math.min(BLOCK, frames - done);
        if (!e.web_play(handle, left, n, right, n)) throw new Error("the synth stopped in the middle of a section");
        // Read memory.buffer again each time: growing the heap replaces it.
        out.left.set(new Float32Array(e.memory.buffer, left, n), done);
        out.right.set(new Float32Array(e.memory.buffer, right, n), done);
      }
      e.web_close(handle);
      if (this.heapBytes > HEAP_LIMIT) this.desk = null;
      return out;
    } catch (error) {
      // After a trap the instance cannot be trusted.
      this.desk = null;
      throw error;
    }
  }

  private open(): Desk {
    const exports = new WebAssembly.Instance(this.module, {}).exports as unknown as Exports;
    exports.__wasm_call_ctors?.();
    const room = (bytes: number) => exports.sound_alloc(bytes, 16) >>> 0;
    return { exports, answer: room(ANSWER), left: room(BLOCK * 4), right: room(BLOCK * 4) };
  }
}
