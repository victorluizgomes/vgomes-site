/** PHYZOME in WebAssembly: a score in, stereo samples out. Runs in the worker, and in tests. */
import type { Score } from "./score";

export const SAMPLE_RATE = 48_000;
/** PHYZOME lets every render ring on for this long after its last beat. */
export const TAIL_SECONDS = 4;
/** Renders reuse their memory, but it never shrinks. Past this we start afresh. */
const HEAP_LIMIT = 220e6;

interface Exports {
  memory: WebAssembly.Memory;
  alloc(length: number): number;
  render(pointer: number, length: number): number;
  samples_ptr(): number; error_ptr(): number; error_len(): number;
}

export class Synth {
  private exports: Exports | null = null;
  constructor(private readonly module: WebAssembly.Module) {}

  get heapBytes() { return this.exports?.memory.buffer.byteLength ?? 0; }

  render(score: Score): { left: Float32Array; right: Float32Array } {
    const e = (this.exports ??= new WebAssembly.Instance(this.module, {}).exports as unknown as Exports);
    try {
      const json = new TextEncoder().encode(JSON.stringify(score));
      const at = e.alloc(json.length);
      new Uint8Array(e.memory.buffer).set(json, at);
      const frames = e.render(at, json.length);
      // Read memory.buffer again: growing the heap replaces it.
      if (frames < 0) throw new Error(new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.error_ptr(), e.error_len()).slice()));
      const samples = new Float32Array(e.memory.buffer, e.samples_ptr(), frames * 2);
      const out = { left: samples.slice(0, frames), right: samples.slice(frames) };
      if (this.heapBytes > HEAP_LIMIT) this.exports = null;
      return out;
    } catch (error) {
      // After a trap the instance cannot be trusted.
      this.exports = null;
      throw error;
    }
  }
}
