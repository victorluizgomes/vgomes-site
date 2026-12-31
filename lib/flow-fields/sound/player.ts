/**
 * Plays a piece: asks the worker for sections and lays them end to end on the
 * audio clock.
 *
 * Every section has a fixed place in time (its slot). One that is not made in
 * time never sounds: the section before it plays again in that slot, and the
 * next one is back in step with the drawing.
 */
import type { Piece } from "../settings";
import type { FlowSound, NoteCue, SoundSnapshot, SoundState } from "../types";
import { BARS, firstBars, Slot, slotAt } from "./slots";
import { SAMPLE_RATE } from "./synth";
import type { FromWorker, ToWorker } from "./worker";

const SYNTH_URL = "/flow-fields/phyzome.wasm";

/** Seconds before a slot when a missing section is given up. Background tabs only wake us once a second. */
const DUE = 1.5;
/** Slots made ahead of the one that is playing. */
const AHEAD = 2;
const TICK_MS = 250;
/** Seconds from the first section being ready to its first sound. */
const LEAD_IN = 0.1;
const FADE_OUT = 0.12;
const PAUSE_FADE = 0.04;
/** Seconds of past notes to remember: a stage that was hidden asks for all it missed. */
const REMEMBER = 600;
/** New workers tried in one piece after crashes. After that the last section just repeats. */
const MAX_CRASHES = 3;

/** Sections are rendered with room to spare. This brings them up to a normal level. */
const LEVEL = 1.8;
const LIMIT_DB = -4;
const LIMIT_RATIO = 8;
/** Browsers add make-up gain to a compressor: 60% of what it takes off a full-scale signal. This undoes it. */
const UNDO_MAKEUP = Math.pow(10, (0.6 * LIMIT_DB * (1 - 1 / LIMIT_RATIO)) / 20);

const MESSAGES = {
  download: "The synth did not download. Check your connection and try again.",
  unsupported: "This browser cannot run the synth. Try a current version of Chrome, Safari or Firefox.",
  blocked: "The browser kept the sound off. Try again.",
  render: "The music could not start. Try again.",
} as const;
type Problem = keyof typeof MESSAGES;

const NONE: readonly NoteCue[] = [];

/** What the player needs from its surroundings. Tests bring their own. */
export interface Host {
  openAudio(): AudioContext;
  openWorker(): Worker;
  /** Milliseconds, steadily rising. */
  now(): number;
}

const browser: Host = {
  openAudio() {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    try { return new Context({ sampleRate: SAMPLE_RATE }); } catch { return new Context(); }
  },
  openWorker: () => new Worker(new URL("./worker.ts", import.meta.url)),
  now: () => performance.now(),
};

/** A finished section, ready to play. */
interface Made { slot: Slot; buffer: AudioBuffer; cues: NoteCue[] }

/** One piece from its click to its end. Whatever arrives late for an ended run is ignored. */
interface Run {
  piece: Piece;
  out: GainNode;
  worker: Worker | null;
  timer: ReturnType<typeof setInterval> | null;
  /** Audio clock time of the start of the piece. Null while loading. */
  zero: number | null;
  ready: Map<number, Made>;
  /** The slot to fill next. All before it are scheduled. */
  slot: number;
  /** The section the worker is busy with, and the first it has not been asked for. */
  asked: number | null;
  askedAt: number;
  unasked: number;
  /** Seconds of work for each bar, lately. */
  pace: number;
  crashes: number;
  last: Made | null;
  sources: Set<AudioBufferSourceNode>;
  /** Cues of the scheduled slots, in order of time, and the longest of them in seconds. */
  cues: NoteCue[];
  longest: number;
  /** The first sound has reached the ear. */
  heard: boolean;
  settle: () => void;
}

export class Player implements FlowSound {
  private snapshot: SoundSnapshot = { state: "idle" };
  private readonly listeners = new Set<() => void>();
  private audio: { context: AudioContext; gate: GainNode; volume: GainNode } | null = null;
  private volume = 1;
  private run: Run | null = null;
  private module: WebAssembly.Module | undefined;
  private rest: ReturnType<typeof setTimeout> | null = null;
  /** The system took the audio device (a phone call, say): go on when it gives it back. */
  private interrupted = false;
  /** Between a click on resume and the device running again, its old news is ignored. */
  private waking = false;
  private disposed = false;
  /** time() as last given out, and the wall clock then. */
  private heard = { time: 0, at: 0 };

  constructor(private readonly host: Host = browser) {}

  play(piece: Piece): Promise<void> {
    if (this.disposed) return Promise.resolve();
    // After a pause the clock stands still, so a fade would sound only on the way back.
    this.end(this.snapshot.state === "paused");
    this.set("loading");
    let resumed: Promise<void>;
    // All of this happens inside the click, before anything is awaited: Safari asks for that.
    try {
      const { context, gate } = this.openAudio();
      this.keepAwake();
      resumed = context.resume().catch(() => {});
      gate.gain.cancelScheduledValues(context.currentTime);
      gate.gain.setValueAtTime(1, context.currentTime);
    } catch (error) {
      console.error("flow sound:", error);
      this.set("error", MESSAGES.unsupported);
      return Promise.resolve();
    }
    const out = this.audio!.context.createGain();
    out.connect(this.audio!.gate);
    return new Promise((settle) => {
      const run: Run = {
        piece, out, settle, worker: null, timer: null, zero: null, ready: new Map(), slot: 0, asked: null, askedAt: 0, unasked: 0,
        pace: 0, crashes: 0, last: null, sources: new Set(), cues: [], longest: 0, heard: false,
      };
      this.run = run;
      if (this.hire(run, resumed)) this.ask(run, 0);
    });
  }

  async pause() {
    const { audio } = this;
    if (this.snapshot.state !== "playing" || !audio) return;
    this.time();
    this.interrupted = false;
    this.set("paused");
    this.ramp(audio.gate.gain, 0, PAUSE_FADE);
    this.restSoon(PAUSE_FADE);
  }

  async resume() {
    const { audio, run } = this;
    if (this.snapshot.state !== "paused" || !audio) return;
    this.keepAwake();
    this.interrupted = false;
    const running = audio.context.resume().catch(() => {});
    this.heard.at = this.host.now();
    this.set("playing");
    this.ramp(audio.gate.gain, 1, PAUSE_FADE);
    this.waking = true;
    await Promise.race([running, wait(2000)]);
    this.waking = false;
    if (this.run === run && this.getSnapshot().state === "playing" && audio.context.state !== "running") this.set("paused");
  }

  stop() {
    if (this.disposed) return;
    this.end(this.snapshot.state === "paused");
    this.set("idle");
    if (this.audio) this.restSoon(FADE_OUT);
  }

  setVolume(volume: number) {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1));
    // A few milliseconds, so that dragging a slider does not crackle.
    if (this.audio) this.ramp(this.audio.volume.gain, this.volume * UNDO_MAKEUP, 0.02);
  }

  time(): number | null {
    const { state } = this.snapshot;
    const { run, heard } = this;
    if ((state !== "playing" && state !== "paused") || !run || run.zero === null || !this.audio) return null;
    if (state === "paused") return heard.time;
    const { context } = this.audio;
    const at = this.host.now();
    // Bluetooth can add a fifth of a second between the clock and the ear.
    const latency = context.outputLatency || context.baseLatency || 0;
    const clock = context.currentTime - run.zero - latency;
    if (!run.heard) {
      if (clock < 0) return null;
      run.heard = true;
      heard.at = at;
      return (heard.time = clock > 0.12 ? clock : 0);
    }
    // The audio clock moves in small steps. Follow the wall clock and lean towards it.
    const guess = heard.time + Math.min(0.1, (at - heard.at) / 1000);
    const off = clock - guess;
    // Far ahead: catch up. Far behind: wait for it. Never back.
    if (off > 0.12) heard.time = clock;
    else if (off > -0.12) heard.time = Math.max(heard.time, guess + off * 0.1);
    heard.at = at;
    return heard.time;
  }

  sounding(time: number): readonly NoteCue[] {
    if (!this.run) return NONE;
    const { cues, longest } = this.run;
    // The first cue that starts after `time`; those that may still sound lie just before it.
    let low = 0, high = cues.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (cues[middle].time > time) high = middle; else low = middle + 1;
    }
    let found: NoteCue[] | null = null;
    for (let i = low - 1; i >= 0 && cues[i].time > time - longest; i--) {
      if (time < cues[i].time + cues[i].duration) (found ??= []).push(cues[i]);
    }
    return found ? found.reverse() : NONE;
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.end(true);
    this.set("idle");
    this.listeners.clear();
    if (this.rest) clearTimeout(this.rest);
    if (this.audio) {
      this.audio.volume.disconnect();
      this.audio.context.onstatechange = null;
      this.audio.context.close().catch(() => {});
      this.audio = null;
    }
    this.module = undefined;
  }

  private set(state: SoundState, error?: string) {
    if (this.snapshot.state === state && this.snapshot.error === error) return;
    this.snapshot = error === undefined ? { state } : { state, error };
    this.listeners.forEach((listener) => listener());
  }

  // ---- the audio device

  private openAudio() {
    if (this.rest) clearTimeout(this.rest);
    this.rest = null;
    if (this.audio && this.audio.context.state !== "closed") return this.audio;
    const context = this.host.openAudio();
    const gate = context.createGain(), level = context.createGain(), limiter = context.createDynamicsCompressor(), volume = context.createGain();
    level.gain.value = LEVEL;
    limiter.threshold.value = LIMIT_DB;
    limiter.ratio.value = LIMIT_RATIO;
    limiter.knee.value = 0;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    volume.gain.value = this.volume * UNDO_MAKEUP;
    gate.connect(level).connect(limiter).connect(volume).connect(context.destination);
    context.onstatechange = () => this.deviceChanged();
    return (this.audio = { context, gate, volume });
  }

  /** Without this, the silent switch of an iPhone also silences the page. */
  private keepAwake() {
    const session = (globalThis.navigator as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
    if (session) try { session.type = "playback"; } catch { /* Not worth stopping for. */ }
  }

  private deviceChanged() {
    const { audio } = this;
    if (!audio) return;
    const { state } = this.snapshot, running = audio.context.state === "running";
    if (state === "playing" && !running && !this.waking) {
      this.time();
      this.interrupted = true;
      this.set("paused");
    } else if (state === "paused" && running && this.interrupted) {
      this.interrupted = false;
      this.heard.at = this.host.now();
      this.set("playing");
    }
  }

  private ramp(gain: AudioParam, to: number, seconds: number) {
    const now = this.audio!.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(to, now + seconds);
  }

  /** Lets the audio device sleep once a fade is over, unless something plays again by then. */
  private restSoon(seconds: number) {
    if (this.rest) clearTimeout(this.rest);
    this.rest = setTimeout(() => {
      this.rest = null;
      const { state } = this.snapshot;
      if (state === "paused" || state === "idle" || state === "error") this.audio?.context.suspend().catch(() => {});
    }, seconds * 1000 + 40);
  }

  // ---- the worker

  /** Gives the run a worker. */
  private hire(run: Run, resumed: Promise<void> = Promise.resolve()): boolean {
    let worker: Worker;
    try {
      worker = this.host.openWorker();
    } catch (error) {
      this.fail(run, "unsupported", error);
      return false;
    }
    run.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (this.run !== run || run.worker !== worker) return;
      if (data.type === "ready") { this.module = data.module; return; }
      const { asked } = run;
      run.asked = null;
      if (data.type === "failed") {
        if (run.zero === null) { this.fail(run, data.reason, data.detail); return; }
        console.error("flow sound: section", asked, data.detail);
        // A section it could not render is simply missing. No synth at all is a crash.
        if (data.reason === "render") this.pump(run); else this.crashed(run);
        return;
      }
      const slot = slotAt(run.piece, data.index);
      // The first answer includes the download, so only its own work counts.
      const took = run.zero === null ? data.took : Math.max(data.took, this.host.now() - run.askedAt);
      run.pace = Math.max(took / 1000 / slot.bars, run.pace * 0.7);
      const buffer = this.audio!.context.createBuffer(2, data.left.length, SAMPLE_RATE);
      buffer.copyToChannel(data.left, 0);
      buffer.copyToChannel(data.right, 1);
      run.ready.set(data.index, { slot, buffer, cues: data.cues });
      if (run.zero === null) void this.begin(run, resumed); else this.pump(run);
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      if (this.run !== run || run.worker !== worker) return;
      if (run.zero === null) this.fail(run, "render", event.message);
      else this.crashed(run);
    };
    this.tell(run, { type: "start", piece: run.piece, url: SYNTH_URL, module: this.module });
    return true;
  }

  private tell(run: Run, message: ToWorker) { run.worker?.postMessage(message); }

  private ask(run: Run, index: number) {
    run.asked = index;
    run.askedAt = this.host.now();
    run.unasked = index + 1;
    this.tell(run, { type: "make", index });
  }

  /** Mid-piece: the music goes on with what it has while a new worker catches up. */
  private crashed(run: Run) {
    run.worker?.terminate();
    run.worker = null;
    run.asked = null;
    if (++run.crashes <= MAX_CRASHES && this.hire(run)) this.pump(run);
  }

  // ---- the piece

  private async begin(run: Run, resumed: Promise<void>) {
    const { context } = this.audio!;
    if (context.state !== "running") await Promise.race([resumed, wait(1500)]);
    if (this.run !== run) return;
    if (context.state !== "running") { this.fail(run, "blocked", context.state); return; }
    run.zero = context.currentTime + LEAD_IN;
    this.heard = { time: 0, at: this.host.now() };
    run.timer = setInterval(() => this.pump(run), TICK_MS);
    this.pump(run);
    if (this.run !== run) return;
    this.set("playing");
    run.settle();
  }

  /** Fills every slot that can or must be filled now, and keeps the worker busy. */
  private pump(run: Run) {
    if (this.run !== run || run.zero === null) return;
    const now = this.audio!.context.currentTime - run.zero;
    for (;;) {
      const slot = slotAt(run.piece, run.slot);
      const made = run.ready.get(run.slot);
      if (made) {
        run.ready.delete(run.slot);
        this.schedule(run, made, slot.start);
        run.last = made;
      } else if (run.last && slot.start - now < DUE) {
        // Sections are as long as their slot, except the short first one, which then plays twice.
        const { last } = run;
        for (let at = 0; at < slot.duration - 0.01; at += last.slot.duration) this.schedule(run, last, slot.start + at);
      } else break;
      run.slot++;
    }
    // Made after its slot had gone to something else.
    run.ready.forEach((_, index) => { if (index < run.slot) run.ready.delete(index); });
    if (run.asked !== null || !run.worker) return;
    const bar = 240 / run.piece.settings.bpm;
    const playing = Math.max(0, 1 + Math.floor((now / bar - firstBars(run.piece)) / BARS));
    let index = Math.max(run.slot, run.unasked);
    if (index > playing + AHEAD) return;
    // On a slow device, go straight to the first section that can be made in time.
    while (slotAt(run.piece, index).start - now < run.pace * BARS * 1.15 + DUE) index++;
    this.ask(run, index);
  }

  /** Puts a section on the audio clock at `start` seconds of the piece. Its tail rings on over the next one. */
  private schedule(run: Run, { slot, buffer, cues }: Made, start: number) {
    const { context } = this.audio!;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(run.out);
    source.onended = () => {
      source.disconnect();
      run.sources.delete(source);
      // Timers sleep in background tabs. This keeps the music coming all the same.
      this.pump(run);
    };
    const when = run.zero! + start, late = context.currentTime - when;
    if (late > 0) source.start(0, Math.min(late, buffer.duration)); else source.start(when);
    run.sources.add(source);
    const moved = start - slot.start;
    const past = context.currentTime - run.zero! - REMEMBER;
    for (const cue of cues) run.longest = Math.max(run.longest, cue.duration);
    run.cues = run.cues.filter((c) => c.time > past)
      .concat(moved === 0 ? cues : cues.map((c) => ({ ...c, time: c.time + moved })));
  }

  private fail(run: Run, problem: Problem, detail: unknown) {
    if (this.run !== run) return;
    console.error("flow sound:", problem, detail);
    this.end(true);
    this.set("error", MESSAGES[problem]);
    this.restSoon(0);
  }

  /** Ends the piece in hand, if any. Safe at any moment. */
  private end(atOnce: boolean) {
    const { run, audio } = this;
    if (!run) return;
    this.run = null;
    this.interrupted = false;
    if (run.timer) clearInterval(run.timer);
    run.worker?.terminate();
    run.worker = null;
    const { out, sources } = run;
    const silence = () => {
      sources.forEach((source) => { source.onended = null; try { source.stop(); } catch { /* Never started. */ } source.disconnect(); });
      sources.clear();
      out.disconnect();
    };
    if (atOnce || !sources.size || !audio) silence();
    else {
      this.ramp(out.gain, 0, FADE_OUT);
      setTimeout(silence, FADE_OUT * 1000 + 30);
    }
    run.ready.clear();
    run.last = null;
    run.settle();
  }
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
