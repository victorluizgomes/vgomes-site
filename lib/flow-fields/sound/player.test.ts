/** The player on a made-up audio device and worker, with a clock the test moves. */
import { afterEach, beforeEach, expect, test } from "bun:test";
import { PIECES } from "../fixtures";
import type { Piece } from "../settings";
import { Host, Player } from "./player";
import { slotAt } from "./slots";
import type { FromWorker, ToWorker } from "./worker";

const piece = PIECES.ordinary, other = PIECES.breathing;

class Param {
  value = 1;
  cancelScheduledValues() {}
  setValueAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; }
}
class Node {
  gain = new Param(); threshold = new Param(); ratio = new Param(); knee = new Param(); attack = new Param(); release = new Param();
  to: Node | null = null;
  connect(n: Node) { this.to = n; return n; }
  disconnect() { this.to = null; }
}
interface Buffer { length: number; duration: number; tag: number; copyToChannel(d: Float32Array): void }
class Source extends Node {
  buffer!: Buffer; onended: (() => void) | null = null;
  at = NaN; offset = 0; stopped = false;
  constructor(private ctx: Audio) { super(); }
  start(when = 0, offset = 0) { this.at = Math.max(when, this.ctx.currentTime); this.offset = offset; }
  stop() { this.stopped = true; }
  get end() { return this.at + this.buffer.duration - this.offset; }
}
class Audio {
  currentTime = 0; state = "suspended"; outputLatency = 0; destination = new Node();
  onstatechange: (() => void) | null = null;
  sources: Source[] = [];
  blocked = false; closed = false;
  createGain() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createBufferSource() { const s = new Source(this); this.sources.push(s); return s; }
  createBuffer(_: number, length: number, rate: number): Buffer {
    const b: Buffer = { length, duration: length / rate, tag: -1, copyToChannel(d) { b.tag = d[0]; } };
    return b;
  }
  async resume() { if (this.blocked) return new Promise<void>(() => {}); this.change("running"); }
  async suspend() { this.change("suspended"); }
  async close() { this.closed = true; this.change("closed"); }
  change(state: string) { if (this.state !== state) { this.state = state; this.onstatechange?.(); } }
}

class FakeWorker {
  onmessage: ((e: { data: FromWorker }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false; piece!: Piece; asked: number[] = []; pending: number | null = null; hadModule = false;
  postMessage(m: ToWorker) {
    if (m.type === "start") { this.piece = m.piece; this.hadModule = !!m.module; return; }
    this.asked.push(m.index); this.pending = m.index;
  }
  terminate() { this.terminated = true; }
  say(data: FromWorker) { this.onmessage?.({ data }); }
  /** Hands in the section asked for. Its first sample carries its number. */
  finish(took = 50) {
    const index = this.pending!;
    this.pending = null;
    const { start, duration } = slotAt(this.piece, index);
    const left = new Float32Array(Math.round((duration + 4) * 48000));
    left[0] = index;
    this.say({ type: "section", index, left, right: left, took, cues: [{ time: start + 1, duration: 0.5, particle: 0, key: 60 + index, velocity: 80 }] });
  }
}

/** Timers that wake only when the test moves the clock. */
const real = { setTimeout, clearTimeout, setInterval, clearInterval, error: console.error };
let timers = new Map<number, { at: number; every: number; run: () => void }>(), nextTimer = 1;
function fakeTimers() {
  timers = new Map();
  const add = (repeat: boolean) => (run: () => void, ms = 0) => { timers.set(nextTimer, { at: clock + ms, every: repeat ? ms : 0, run }); return nextTimer++; };
  const drop = (id: number) => { timers.delete(id); };
  Object.assign(globalThis, { setTimeout: add(false), setInterval: add(true), clearTimeout: drop, clearInterval: drop });
}
function wake() {
  for (const [id, t] of [...timers]) if (timers.has(id) && t.at <= clock) { if (t.every) t.at += t.every; else timers.delete(id); t.run(); }
}

let audio: Audio, workers: FakeWorker[], opened: number, clock: number, player: Player;
const worker = () => workers[workers.length - 1];
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
/** Moves both clocks on, waking timers and ending sources as a browser would. */
async function pass(seconds: number, each: () => void = () => {}) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) {
    clock += 50;
    if (audio.state === "running") audio.currentTime += 0.05;
    for (const s of audio.sources) if (s.onended && s.end <= audio.currentTime) { const f = s.onended; s.onended = null; f(); }
    wake();
    each();
    await settle();
  }
}
/** What sounded: section number and seconds of the piece, by start. */
const heard = () => audio.sources.filter((s) => !s.stopped).map((s) => ({ tag: s.buffer.tag, at: s.at })).sort((a, b) => a.at - b.at);
const start = async (p = piece) => { const done = player.play(p); worker().finish(); await settle(); await done; };

beforeEach(() => {
  audio = new Audio(); workers = []; opened = 0; clock = 1000;
  fakeTimers();
  console.error = () => {};
  const host = {
    openAudio: () => { opened++; if (audio.closed) audio = new Audio(); return audio; },
    openWorker: () => { workers.push(new FakeWorker()); return worker(); },
    now: () => clock,
  };
  player = new Player(host as unknown as Host);
});
afterEach(() => { player.dispose(); const { error, ...timing } = real; Object.assign(globalThis, timing); console.error = error; });

test("nothing opens before play, and an early volume is remembered", async () => {
  player.setVolume(0.8);
  expect([opened, workers.length, player.time(), player.getSnapshot().state]).toEqual([0, 0, null, "idle"]);
  await start();
  const chain = audio.sources[0].to!.to!.to!.to!.to!;
  expect(chain.to).toBe(audio.destination);
  const full = Math.pow(10, (0.6 * -4 * (7 / 8)) / 20);
  expect(chain.gain.value).toBeCloseTo(0.8 * full, 5);
});

test("play says loading before it returns, then playing from 0", async () => {
  const done = player.play(piece);
  expect(player.getSnapshot().state).toBe("loading");
  expect(player.time()).toBeNull();
  const same = player.getSnapshot();
  expect(player.getSnapshot()).toBe(same);
  worker().finish();
  await settle(); await done;
  expect(player.getSnapshot().state).toBe("playing");
  // Scheduled, but the first sound is still on its way.
  expect(player.time()).toBeNull();
  await pass(0.15);
  expect(player.time()).toBe(0);
  await pass(0.5);
  expect(player.time()!).toBeGreaterThan(0.35);
});

test("time is null from play() until the new piece reaches the ear, then starts at 0", async () => {
  await start(); await pass(20, () => { player.time(); if (worker().pending) worker().finish(); });
  expect(player.time()!).toBeGreaterThan(19);
  audio.outputLatency = 0.2;
  const done = player.play(other);
  expect(player.time()).toBeNull();
  await pass(0.4, () => expect(player.time()).toBeNull());
  worker().finish(); await settle(); await done;
  const given: (number | null)[] = [];
  await pass(1, () => given.push(player.time()));
  const first = given.findIndex((t) => t !== null);
  expect(first).toBeGreaterThanOrEqual(5); // 0.1 s of lead-in and 0.2 s of latency
  expect(given[first]).toBe(0);
  for (let i = first + 1; i < given.length; i++) expect(given[i]! - given[i - 1]!).toBeGreaterThanOrEqual(0);
});

test("a change of latency, or a resume, never moves time back", async () => {
  await start(); await pass(5, () => player.time());
  let last = player.time()!;
  const forward = () => { const t = player.time()!; expect(t).toBeGreaterThanOrEqual(last); last = t; };
  audio.outputLatency = 0.4; await pass(2, forward);
  audio.outputLatency = 0; await pass(2, forward);
  void player.pause(); await pass(1, forward);
  audio.outputLatency = 0.3; void player.resume(); await pass(3, forward);
});

test("notes of the last minutes are still found after a hidden tab, quickly", async () => {
  await start();
  await pass(330, () => { if (worker().pending !== null) worker().finish(); });
  const count = Math.floor((330 - 20) / slotAt(piece, 1).duration);
  for (let i = 0; i < count; i++) {
    const { start: at } = slotAt(piece, i);
    expect(player.sounding(at + 1.2).map((c) => c.key)).toEqual([60 + i]);
    expect(player.sounding(at + 1.6)).toEqual([]);
  }
  const before = performance.now();
  for (let i = 0; i < 100_000; i++) player.sounding((i * 0.0033) % 330);
  expect(performance.now() - before).toBeLessThan(200);
});

test("sections follow each other exactly, and time runs evenly", async () => {
  await start();
  await pass(0.15);
  let last = -1, biggest = 0;
  await pass(70, () => {
    if (worker().pending !== null) worker().finish();
    const t = player.time()!;
    expect(t).toBeGreaterThanOrEqual(last);
    if (last > 0.2) biggest = Math.max(biggest, t - last);
    last = t;
  });
  expect(biggest).toBeLessThan(0.08);
  const zero = audio.sources[0].at;
  heard().forEach((h, i) => { expect(h.tag).toBe(i); expect(h.at - zero).toBeCloseTo(slotAt(piece, i).start, 6); });
  expect(heard().length).toBeGreaterThan(5);
  // One playing, two ahead: no pile of buffers.
  expect(audio.sources.filter((s) => s.onended).length).toBeLessThanOrEqual(4);
});

test("notes are found while they sound and only then", async () => {
  await start();
  expect(player.sounding(1.2).map((c) => c.key)).toEqual([60]);
  expect(player.sounding(0.9)).toEqual([]);
  expect(player.sounding(1.6)).toEqual([]);
});

test("a late section is replaced by the one before, with its notes, and the next is in step", async () => {
  await start();
  await pass(0.3);
  worker().finish(); // 1
  await settle();
  await pass(0.3);
  const slot2 = slotAt(piece, 2), slot1 = slotAt(piece, 1);
  expect(worker().pending).toBe(2);
  let last = player.time()!;
  await pass(slot2.start + 1, () => { const t = player.time()!; expect(t).toBeGreaterThanOrEqual(last); expect(t - last).toBeLessThan(0.2); last = t; });
  // 2 never came. 1 plays again in its place.
  const zero = audio.sources[0].at;
  expect(heard().map((h) => h.tag)).toEqual([0, 1, 1]);
  expect(heard()[2].at - zero).toBeCloseTo(slot2.start, 6);
  expect(player.sounding(slot2.start + 1.1).map((c) => [c.key, +(c.time - slot2.start).toFixed(6)])).toEqual([[61, 1]]);
  worker().finish(25_000); // 2 at last, and it is dropped
  await settle();
  await pass(slot1.duration * 2.5, () => { if (worker().pending! > 0) worker().finish(500); });
  const now = heard();
  expect(now.some((h) => h.tag === 2)).toBe(false);
  for (const h of now.slice(3)) if (h.tag > 2 && now.filter((o) => o.tag === h.tag)[0] === h) expect(h.at - zero).toBeCloseTo(slotAt(piece, h.tag).start, 6);
  expect(now.some((h) => h.tag > 2)).toBe(true);
});

test("if the second section is late, the short first one fills its slot by playing twice", async () => {
  await start();
  await pass(slotAt(piece, 2).start - 2);
  expect(heard().map((h) => h.tag)).toEqual([0, 0, 0]);
  const zero = audio.sources[0].at, d = slotAt(piece, 0).duration;
  heard().forEach((h, i) => expect(h.at - zero).toBeCloseTo(i * d, 6));
});

test("a device slower than real time never goes silent", async () => {
  await start();
  let busy = 0;
  await pass(150, () => { if (worker().pending !== null && ++busy >= 24 * 20) { busy = 0; worker().finish(24_000); } }); // 24 s of work for 16 s of music
  const played = heard();
  for (let i = 1; i < played.length; i++) expect(played[i].at).toBeLessThanOrEqual(played[i - 1].at + slotAt(piece, played[i - 1].tag).duration + 1e-6);
  expect(new Set(played.map((h) => h.tag)).size).toBeGreaterThan(3);
});

test("pause holds the time, resume goes on from it", async () => {
  await start();
  await pass(3);
  const at = player.time()!;
  void player.pause();
  expect(player.getSnapshot().state).toBe("paused");
  await pass(5);
  expect(audio.state).toBe("suspended");
  expect(player.time()).toBeCloseTo(at, 2);
  void player.resume();
  await settle();
  expect(player.getSnapshot().state).toBe("playing");
  await pass(1);
  expect(player.time()! - at).toBeGreaterThan(0.9);
  expect(player.time()! - at).toBeLessThan(1.2);
});

test("many quick plays leave one piece playing", async () => {
  await start();
  await pass(1);
  const old = [...audio.sources];
  const all: Promise<void>[] = [];
  for (let i = 0; i < 12; i++) { all.push(player.play(i % 2 ? other : piece)); expect(player.getSnapshot().state).toBe("loading"); if (i % 3 === 0) await settle(); }
  expect(workers.filter((w) => !w.terminated).length).toBe(1);
  expect(worker().piece).toBe(other);
  worker().finish();
  await settle(); await Promise.all(all);
  await pass(0.5);
  expect(old.every((s) => s.stopped)).toBe(true);
  expect(heard().length).toBe(1);
  expect(player.getSnapshot().state).toBe("playing");
});

test("an answer from a replaced worker is ignored", async () => {
  void player.play(piece);
  const first = worker();
  void player.play(other);
  first.finish();
  await settle();
  expect([player.getSnapshot().state, audio.sources.length]).toEqual(["loading", 0]);
});

test("play while paused plays the new piece, and not a trace of the old one", async () => {
  await start();
  await pass(2);
  void player.pause();
  await pass(1);
  const old = [...audio.sources];
  const done = player.play(other);
  expect(old.every((s) => s.stopped)).toBe(true);
  worker().finish(); await settle(); await done;
  expect([player.getSnapshot().state, audio.state, worker().piece]).toEqual(["playing", "running", other]);
  expect(player.time()).toBeNull();
  await pass(0.15);
  expect(player.time()).toBe(0);
});

test("stop is safe in every state", async () => {
  player.stop();
  expect(player.getSnapshot().state).toBe("idle");
  void player.play(piece); player.stop();
  expect([player.getSnapshot().state, worker().terminated]).toEqual(["idle", true]);
  await start(); await pass(1); player.stop(); player.stop();
  expect([player.getSnapshot().state, player.time()]).toEqual(["idle", null]);
  await pass(1);
  expect(audio.sources.every((s) => s.stopped)).toBe(true);
  expect(audio.state).toBe("suspended");
  await start(); void player.pause(); player.stop();
  expect(player.getSnapshot().state).toBe("idle");
  void player.play(piece); worker().say({ type: "failed", reason: "download", detail: "" });
  expect(player.getSnapshot().state).toBe("error");
  player.stop();
  expect(player.getSnapshot()).toEqual({ state: "idle" });
  await start();
  expect(player.getSnapshot().state).toBe("playing");
});

test("a failed start says so in a sentence and can be tried again", async () => {
  for (const reason of ["download", "unsupported", "render"] as const) {
    const done = player.play(piece);
    worker().say({ type: "failed", reason, detail: "TypeError: x" });
    await done;
    const { state, error } = player.getSnapshot();
    expect(state).toBe("error");
    expect(error).toMatch(/^[A-Z][^:]+\.$/);
    expect(player.time()).toBeNull();
  }
  void player.play(piece); worker().onerror!({ message: "404" });
  expect(player.getSnapshot().state).toBe("error");
  await start();
  expect(player.getSnapshot()).toEqual({ state: "playing" });
});

test("a browser that keeps the sound off gives an error, and the next click works", async () => {
  audio.blocked = true;
  void player.play(piece); worker().finish();
  await settle(); await pass(2);
  expect(player.getSnapshot().state).toBe("error");
  audio.blocked = false;
  await start();
  expect(player.getSnapshot().state).toBe("playing");
});

test("a crash in the middle of a piece is covered and repaired", async () => {
  await start();
  await pass(0.3);
  worker().onerror!({ message: "out of memory" });
  expect(workers.length).toBe(2);
  expect(player.getSnapshot().state).toBe("playing");
  await pass(40, () => { if (worker().pending !== null) worker().finish(); });
  const played = heard();
  for (let i = 1; i < played.length; i++) expect(played[i].at - played[i - 1].at).toBeCloseTo(slotAt(piece, played[i - 1].tag).duration, 6);
});

test("the compiled synth is handed to the next worker", async () => {
  void player.play(piece);
  worker().say({ type: "ready", module: {} as WebAssembly.Module });
  void player.play(other);
  expect(worker().hadModule).toBe(true);
});

test("a phone call pauses, and the end of it goes on", async () => {
  await start(); await pass(1);
  audio.change("interrupted");
  expect(player.getSnapshot().state).toBe("paused");
  audio.change("running");
  expect(player.getSnapshot().state).toBe("playing");
});

test("dispose while playing silences at once", async () => {
  await start(); await pass(1);
  const [source] = audio.sources;
  player.dispose();
  expect([source.stopped, audio.closed, worker().terminated, player.getSnapshot().state, player.time()]).toEqual([true, true, true, "idle", null]);
  await player.play(piece);
  expect(workers.length).toBe(1);
  player.stop(); player.setVolume(1); await player.pause(); await player.resume(); player.dispose();
});
