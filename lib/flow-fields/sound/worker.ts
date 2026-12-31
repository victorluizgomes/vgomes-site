/** Composes and renders off the main thread, one section for each request. */
import type { Piece } from "../settings";
import type { NoteCue } from "../types";
import { Composer } from "./composer";
import { Synth } from "./synth";

export type ToWorker =
  /** `module`: the compiled synth from an earlier worker, to skip the download. */
  | { type: "start"; piece: Piece; url: string; module?: WebAssembly.Module }
  /** Sections before `index` that were never asked for are composed and not rendered. */
  | { type: "make"; index: number };

export type FromWorker =
  | { type: "ready"; module: WebAssembly.Module }
  | { type: "section"; index: number; left: Float32Array; right: Float32Array; cues: NoteCue[]; /** Milliseconds it took. */ took: number }
  /** `reason` is for the player to put into words; `detail` is for the console. */
  | { type: "failed"; reason: "download" | "unsupported" | "render"; detail: string };

/** The little of a worker's global scope used here. The site is type checked for pages, not workers. */
interface Scope {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
}
const scope = self as unknown as Scope;
const send = (message: FromWorker, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

let composer: Composer;
let synth: Synth;
let started: Promise<boolean> | null = null;
let composed = 0;

async function start({ piece, url, module }: Extract<ToWorker, { type: "start" }>): Promise<boolean> {
  if (typeof WebAssembly === "undefined") { send({ type: "failed", reason: "unsupported", detail: "no WebAssembly" }); return false; }
  if (!module) {
    let bytes: ArrayBuffer;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      bytes = await response.arrayBuffer();
    } catch (error) {
      send({ type: "failed", reason: "download", detail: String(error) });
      return false;
    }
    try {
      module = await WebAssembly.compile(bytes);
    } catch (error) {
      // A cut-off download lands here too, but so does a browser that is too old for the file.
      send({ type: "failed", reason: "unsupported", detail: String(error) });
      return false;
    }
    try { send({ type: "ready", module }); } catch { /* Then the next worker downloads it again. */ }
  }
  synth = new Synth(module);
  composer = new Composer(piece);
  return true;
}

scope.onmessage = async ({ data }) => {
  if (data.type === "start") { started = start(data); return; }
  if (!(await started)) return;
  try {
    const before = performance.now();
    // Only one request is out at a time, and indexes only go up.
    let section = composer.next();
    for (composed++; composed <= data.index; composed++) section = composer.next();
    const { left, right } = synth.render(section.score);
    send({ type: "section", index: data.index, left, right, cues: section.cues, took: performance.now() - before },
      [left.buffer, right.buffer]);
  } catch (error) {
    send({ type: "failed", reason: "render", detail: String(error) });
  }
};
