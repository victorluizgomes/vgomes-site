/**
 * Writes the music of a piece, one section at a time, for ever.
 *
 * Particles play: the first few particles are the melody. The field conducts:
 * its turbulence and order set how full and how bright each bar is, and which
 * kind of section comes next. Same piece in, same music out; no clock, no DOM.
 */
import { createRng, deriveSeed, pick, randInt, Rng } from "../random";
import type { Piece } from "../settings";
import type { NoteCue } from "../types";
import { Cell, FieldReader, SectionReading } from "./field";
import { BARS, Slot, slotAt } from "./slots";
import type { Layer, Patch, Score, ScoreNote } from "./score";
import { StyleSpec, STYLES } from "./styles";
import { Chord, scaleKeys, voiceChord, writeProgressions } from "./theory";

export interface Section extends Slot {
  score: Score;
  /** Sorted by time. */
  cues: NoteCue[];
  scene: SceneName;
  /** 0..1 per bar: how full the music is. For tests and tuning. */
  heat: number[];
  /** 0..1 per bar: the field's turbulence, as read. Likewise. */
  turbulence: number[];
}

type SceneName = "intro" | "groove" | "drift" | "lift" | "peak" | "break";
type Part = "kick" | "snare" | "hat" | "bass" | "chords" | "arp" | "melody";
interface Scene {
  /** Added to the heat of every bar. */
  arc: number;
  /** First and last bar (not included) of parts that do not play throughout. Negative counts from the end. */
  only: Partial<Record<Part, readonly [from: number, to: number]>>;
}

const NEVER = [0, 0] as const;
const SCENES: Record<SceneName, Scene> = {
  intro: { arc: -0.06, only: { kick: [2, 99], snare: [3, 99], hat: [1, 99], bass: [2, 99] } },
  groove: { arc: 0, only: {} },
  drift: { arc: -0.15, only: { chords: [4, 99], snare: [2, 99] } },
  lift: { arc: 0.13, only: {} },
  peak: { arc: 0.24, only: {} },
  break: { arc: -0.3, only: { kick: NEVER, snare: [-2, 99], hat: [-4, 99], bass: [4, 99] } },
};

/** Sixteenths in the order an arp fills them: a few leave a 3-3-2 pulse, more close the gaps. */
const ARP_FILLS = [
  [0, 6, 12, 3, 10, 14, 8, 4, 2, 11, 7, 15, 5, 9, 13, 1],
  [0, 3, 6, 10, 12, 14, 8, 2, 4, 11, 7, 5, 15, 9, 13, 1],
  [2, 6, 10, 14, 0, 8, 12, 4, 3, 11, 7, 15, 5, 13, 1, 9],
];
/** Which chord note each step takes, low to high. Uneven lengths drift against the bar. */
const ARP_SHAPES = [
  [0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4], [0, 2, 4, 1, 3, 5, 2, 4], [4, 2, 3, 1, 2, 0], [0, 3, 1, 4, 2, 5, 3, 1],
];
/** Rhythms of two bars for when the paths are too straight to trigger anything. */
const SPARSE_RHYTHMS = [
  [0, 6, 14, 20, 28], [4, 10, 16, 26], [0, 10, 12, 22, 30], [6, 8, 18, 24], [2, 8, 14, 24, 26],
];
/** How much of its melody each bar of four gets. The low ones are where it breathes. */
const PHRASES = [[1.15, 1, 1.15, 0.4], [1.2, 0.5, 1.2, 0.8], [0.6, 1.2, 1.2, 0.5], [1.2, 1.1, 0.5, 0.9]];

/** Less than this change of heading, in radians, is a curve and not a corner. */
const CORNER = 0.35;

/**
 * Keeps even the fullest bar with every level at 1 under the peak (0.94) where
 * PHYZOME would turn a whole section down. The player makes up for it. Patch
 * gains were balanced with the levels at their usual 0.8.
 */
const HEADROOM = 0.72 / 0.8;

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
const velocity = (v: number) => Math.round(clamp(v, 1, 127));
const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** One key cannot sound twice at once: the synth refuses it. The later note wins. */
function untangle(notes: ScoreNote[]): ScoreNote[] {
  const next = new Map<number, ScoreNote>();
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i], later = next.get(n.key);
    if (later) n.len = round(Math.min(n.len, later.beat - n.beat));
    next.set(n.key, n);
  }
  return notes;
}

export class Composer {
  private readonly style: StyleSpec;
  private readonly field: FieldReader;
  private readonly seed: number;
  private readonly keys: number[];
  private readonly progressions: Chord[][];
  private readonly kit: Pick<StyleSpec["patches"], "kick" | "snare" | "hat">;
  private readonly lead: Patch;
  private readonly plan: {
    kick: number; snare: number; hat: number; bass: number; chords: number;
    arpFill: number[]; arpShape: number[]; sparse: number[]; phrase: number[];
    /** How much this piece likes a melody note on each sixteenth. */
    accents: number[];
    wavePeriod: number; wavePhase: number;
  };

  private index = 0;
  private scenes: SceneName[] = [];
  private voicing: number[] | null = null;
  private light: number | null = null;
  private pan = 0;
  /** Typical bend of this piece's melody particles, so knotted fields only sing at their sharpest corners. */
  private usualBend = CORNER;
  /** Melody notes earned but not yet played, as a fraction. */
  private owed = 0.5;
  private nextVoice = 0;
  private lastKeys: number[] = [];

  constructor(readonly piece: Piece) {
    const s = piece.settings;
    this.style = STYLES[s.style];
    this.field = new FieldReader(piece);
    this.seed = deriveSeed(piece.seed, "composer");
    const rng = createRng(this.seed);
    this.progressions = writeProgressions(rng, s.root, s.scale, s.style);
    // An octave and a half: wide enough to follow the particles, narrow enough for one tune.
    const twoOctaves = scaleKeys(s.root, s.scale, this.style.melody.from, 2);
    this.keys = twoOctaves.slice(0, Math.ceil(twoOctaves.length * 0.75) + 1);
    this.kit = this.style.patches;
    this.lead = pick(rng, this.style.leads);
    const any = (list: readonly unknown[]) => Math.floor(rng() * list.length);
    this.plan = {
      kick: any(this.style.kicks), snare: any(this.style.snares), hat: any(this.style.hats),
      bass: any(this.style.basses), chords: any(this.style.chords),
      arpFill: pick(rng, ARP_FILLS), arpShape: pick(rng, ARP_SHAPES),
      sparse: pick(rng, SPARSE_RHYTHMS), phrase: pick(rng, PHRASES),
      accents: Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 0.25 : i % 2 === 0 ? 0.2 : 0) + rng() * 0.45),
      wavePeriod: 5 + rng() * 3, wavePhase: rng(),
    };
  }

  /** The next section. Each call moves the piece on. */
  next(): Section {
    const { settings: s } = this.piece;
    const slot = slotAt(this.piece, this.index);
    const barSeconds = slot.duration / slot.bars;
    const reading = this.field.read(slot.start, slot.bars, barSeconds);
    const rng = createRng(deriveSeed(this.seed, `section ${this.index}`));
    const sceneName = this.chooseScene(reading, rng);
    const scene = SCENES[sceneName];

    const heat = reading.bars.map((b, i) => {
      const climb = scene.arc > 0 ? (0.08 * i) / slot.bars : 0;
      // The middle of the range leaves room to rise and fall at either end of the control.
      return clamp(0.14 + 0.7 * s.energy + 0.38 * (b.turbulence - 0.6) + 0.15 * b.change + scene.arc + climb);
    });
    const light = reading.bars.map((b) =>
      clamp(s.brightness + 0.3 * (b.turbulence - 0.6) + 0.14 * b.change + 0.35 * scene.arc));
    const plays = (part: Part, bar: number) => {
      const range = scene.only[part];
      if (!range) return true;
      const [from, to] = range.map((v) => (v < 0 ? slot.bars + v : v));
      return bar >= from && bar < to;
    };

    const { patches } = this.style;
    const beats = slot.bars * 4;
    const chords = this.chordsFor(slot, sceneName);
    const layers: Layer[] = [];
    // CC1 is brightness on every voice here. It starts where the last section left off.
    const from = this.light ?? light[0];
    const automation = [from, ...light].map((v, bar) => ({ beat: bar * 4, value: round(0.12 + 0.76 * v) }));
    this.light = light[light.length - 1];
    const add = (id: string, patch: Patch, level: number, notes: ScoreNote[], more: Partial<Layer> = {}) => {
      if (level <= 0 || (!notes.length && !more.continuous)) return;
      const { fixed, duck, ...voice } = patch;
      const kick = duck && layers.find((l) => l.id === "kick");
      layers.push({
        ...voice,
        ...(fixed || more.lanes
          ? { lanes: [...Object.entries(fixed ?? {}).map(([param, value]) => ({ param, points: [{ beat: 0, value }] })), ...(more.lanes ?? [])] }
          : {}),
        ...(kick ? { duck: { layer: "kick", drop_db: duck!, attack_ms: 8, release_ms: 190, length_ms: 40 } } : {}),
        ...(more.continuous ? { continuous: more.continuous } : {}),
        id, mute: false, notes: untangle(notes), automation,
        gain: round(patch.gain * level * HEADROOM),
        tone: round(clamp(patch.tone + (s.brightness - 0.5) * 0.2)),
      });
    };

    const hits = (part: "kick" | "snare" | "hat", key: number, scale = 1) => {
      const pattern = { kick: this.style.kicks, snare: this.style.snares, hat: this.style.hats }[part][this.plan[part]];
      const notes: ScoreNote[] = [];
      heat.forEach((h, bar) => {
        if (!plays(part, bar)) return;
        const last = bar === slot.bars - 1;
        for (const [step, need, vel, len = 1] of pattern) {
          if (h < need) continue;
          if (last && part === "kick" && step === 12 && h > 0.35) continue;
          notes.push(this.note(bar * 16 + step, len, key, vel * scale + randInt(rng, -3, 3), beats));
        }
        if (last && part === "snare" && h > 0.4) for (const [step, vel] of [[13, 46], [14, 58]]) {
          if (!pattern.some((p) => p[0] === step && h >= p[1])) notes.push(this.note(bar * 16 + step, 1, key, vel, beats));
        }
      });
      return notes.sort((a, b) => a.beat - b.beat);
    };
    const kickKey = 33 + (s.root % 3);
    add("kick", patches.kick, s.drums, hits("kick", kickKey));
    add("snare", patches.snare, s.drums, hits("snare", 56));
    add("hat", patches.hat, s.drums, hits("hat", 80));
    add("bass", patches.bass, s.bass, this.bassLine(chords, heat, plays, beats));
    add("chords", patches.chords, s.chords, this.chordNotes(chords, heat, plays, beats));
    add("arp", patches.arp, s.chords, this.arpNotes(chords, heat, plays, beats));
    if (this.style.air) {
      add("air", { voice: "round", gain: this.style.air, pan: 0, tone: 0.3, space: 0.4 }, s.chords, [], {
        continuous: { color: "pink", seed: this.seed },
        lanes: [{ param: "noise_lowpass_hz", points: automation.map((p) => ({ beat: p.beat, value: Math.round(500 + 2600 * p.value) })) },
          { param: "noise_highpass_hz", points: [{ beat: 0, value: 250 }] }],
      });
    }
    const played = this.melody(reading, chords, heat, plays);
    const cues: NoteCue[] = [];
    if (s.melody > 0 && played.length) {
      const notes = untangle(played.map((n) => this.note(n.cell, n.length, n.key, n.velocity, beats)));
      add("melody", this.lead, s.melody, notes, { lanes: [{ param: "pan", points: this.panPoints(played, notes) }] });
      const beat = 60 / s.bpm;
      notes.forEach((n, i) => cues.push({ time: slot.start + n.beat * beat, duration: n.len * beat, particle: played[i].particle, key: n.key, velocity: n.vel }));
    }
    // The synth wants at least one part.
    if (!layers.length) layers.push({ id: "rest", voice: "round", gain: 0, pan: 0, tone: 0, space: 0, mute: false, notes: [], automation: [] });

    this.index++;
    this.scenes.push(sceneName);
    if (this.scenes.length > 16) this.scenes.shift();
    return { ...slot, cues, heat, turbulence: reading.bars.map((b) => b.turbulence), scene: sceneName, score: { version: 1, title: "Flow Fields", bpm: s.bpm, beats, seed: this.seed, layers } };
  }

  /** The field's change picks what comes next, on top of a slow wave of the piece's own. */
  private chooseScene(reading: SectionReading, rng: Rng): SceneName {
    if (this.index === 0) return "intro";
    if (this.index === 1) return "groove";
    const change = reading.bars.reduce((sum, b) => sum + b.change, 0) / reading.bars.length;
    const wave = Math.sin(2 * Math.PI * (this.index / this.plan.wavePeriod + this.plan.wavePhase));
    const want = 0.22 * wave + 0.25 * change + (rng() - 0.5) * 0.08;
    const last = this.scenes[this.scenes.length - 1];
    const sinceBreak = this.scenes.length - 1 - this.scenes.lastIndexOf("break");
    if (last !== "break" && sinceBreak >= 7) return "break";
    const open = (["groove", "drift", "lift", "peak", "break"] as const).filter((name) => {
      if (name === last) return false;
      if (name === "break") return this.index > 3 && sinceBreak >= 3;
      if (name === "peak") return last !== "drift";
      if (name === "drift") return last !== "break";
      return true;
    });
    return open.reduce((best, name) => (Math.abs(SCENES[name].arc - want) < Math.abs(SCENES[best].arc - want) ? name : best));
  }

  /** One chord per bar of the section. */
  private chordsFor(slot: Slot, scene: SceneName): Chord[] {
    const every = this.style.barsPerChord;
    const progression = this.progressions[scene === "break" ? 1 : 0];
    // With long chords eight of them last two sections.
    const offset = every > 1 && scene !== "break" && slot.index % 2 === 0 && slot.index > 0 ? BARS / every : 0;
    return Array.from({ length: slot.bars }, (_, bar) => progression[(offset + Math.floor(bar / every)) % progression.length]);
  }

  /** A note on the grid, swung, cut off at the end of the section. Times in sixteenths. */
  private note(cell: number, length: number, key: number, vel: number, beats: number): ScoreNote {
    const beat = cell / 4 + (cell % 2 ? this.style.swing / 4 : 0);
    return { beat: round(beat), len: round(Math.min(length / 4, beats - round(beat))), key, vel: velocity(vel) };
  }

  private bassLine(chords: Chord[], heat: number[], plays: (p: Part, bar: number) => boolean, beats: number): ScoreNote[] {
    const picked: { cell: number; len: number; key: number; vel: number }[] = [];
    chords.forEach((chord, bar) => {
      if (!plays("bass", bar)) return;
      const root = 31 + ((chord.root - 31 + 120) % 12);
      for (const [step, need, vel, len, which] of this.style.basses[this.plan.bass]) {
        if (heat[bar] < need) continue;
        const fifth = root + ((chord.fifth - chord.root + 12) % 12);
        picked.push({ cell: bar * 16 + step, len, vel, key: which === 2 ? root + 12 : which === 1 ? (fifth > 45 ? fifth - 12 : fifth) : root });
      }
    });
    picked.sort((a, b) => a.cell - b.cell);
    return picked.map((n, i) => this.note(n.cell, Math.min(n.len, (picked[i + 1]?.cell ?? Infinity) - n.cell), n.key, n.vel, beats));
  }

  private chordNotes(chords: Chord[], heat: number[], plays: (p: Part, bar: number) => boolean, beats: number): ScoreNote[] {
    const { chordNotes, chordRange: [low, high] } = this.style;
    const onsets: { cell: number; vel: number; keys: number[] }[] = [];
    chords.forEach((chord, bar) => {
      const fresh = bar === 0 || chord !== chords[bar - 1] || bar % this.style.barsPerChord === 0;
      if (fresh) this.voicing = voiceChord(chord.tones, chordNotes, this.voicing, low, high);
      if (!plays("chords", bar)) return;
      for (const [step, need, vel] of this.style.chords[this.plan.chords]) {
        // A held chord is struck again only by its later, optional hits.
        if (heat[bar] < need || (step === 0 && !fresh && plays("chords", bar - 1))) continue;
        // Calm bars belong to the pads.
        onsets.push({ cell: bar * 16 + step, vel: vel + 12 * (0.5 - heat[bar]), keys: this.voicing! });
      }
    });
    onsets.sort((a, b) => a.cell - b.cell);
    return onsets.flatMap((o, i) => {
      const until = onsets[i + 1]?.cell ?? beats * 4;
      return o.keys.map((key, j) => this.note(o.cell, until - o.cell, key, o.vel - j * 2, beats));
    });
  }

  private arpNotes(chords: Chord[], heat: number[], plays: (p: Part, bar: number) => boolean, beats: number): ScoreNote[] {
    const { arp, arpRange: [low, high] } = this.style;
    const { arpFill, arpShape } = this.plan;
    const notes: ScoreNote[] = [];
    chords.forEach((chord, bar) => {
      if (heat[bar] < arp.need || !plays("arp", bar)) return;
      const ladder: number[] = [];
      for (let key = low; key <= high; key++) if (chord.tones.includes(key % 12)) ladder.push(key);
      const amount = Math.round(mix(arp.least, arp.most, (heat[bar] - arp.need) / (1 - arp.need)));
      const steps = arpFill.slice(0, amount).sort((a, b) => a - b);
      for (const step of steps) {
        const cell = bar * 16 + step;
        const key = ladder[Math.min(ladder.length - 1, arpShape[cell % arpShape.length] + 1)];
        const accent = arpFill.indexOf(step) < 5 ? 12 : 0;
        notes.push(this.note(cell, arp.len, key, 58 + accent + 10 * heat[bar], beats));
      }
    });
    return notes;
  }

  /** The melody: which corners and crossings of the melody particles are heard, and as what. */
  private melody({ cells }: SectionReading, chords: Chord[], heat: number[], plays: (p: Part, bar: number) => boolean) {
    const { melody } = this.style;
    const { accents, phrase, sparse } = this.plan;
    interface Candidate { cell: number; particle: number; at: Cell; force: number; score: number }
    const chosen: Candidate[] = [];
    const voices = cells.length;
    const limit = Math.max(CORNER, this.usualBend);
    const free = (cell: number, bar: number) => {
      const gap = heat[bar] > 0.6 ? 1 : 2;
      return chosen.every((c) => Math.abs(c.cell - cell) >= gap);
    };

    chords.forEach((_, bar) => {
      if (!plays("melody", bar)) return;
      const share = phrase[bar % 4];
      const calm = melody.least * share;
      this.owed = Math.min(this.owed + mix(melody.least, melody.most, heat[bar]) * share, melody.most + 1);
      const candidates: Candidate[] = [];
      for (let particle = 0; particle < voices; particle++) for (let step = 0; step < 16; step++) {
        const cell = bar * 16 + step, at = cells[particle][cell];
        const force = at.crossed ? 1.5 : at.bend / limit;
        if (force >= 1) candidates.push({ cell, particle, at, force, score: Math.min(force, 2) * 0.5 + accents[step] });
      }
      candidates.sort((a, b) => b.score - a.score || a.cell - b.cell || a.particle - b.particle);
      let taken = 0;
      for (const c of candidates) {
        if (this.owed < 1) break;
        if (!free(c.cell, bar)) continue;
        chosen.push(c); this.owed--; taken++;
      }
      // Paths too straight to trigger: read heights on a sparse rhythm instead.
      if (taken < calm) for (const at of sparse) {
        const cell = bar * 16 + at - (bar % 2) * 16;
        if (at >> 4 !== bar % 2 || taken >= calm || this.owed < 1 || !free(cell, bar)) continue;
        const particle = this.nextVoice++ % voices;
        chosen.push({ cell, particle, at: cells[particle][cell], force: 0.7, score: 0 });
        this.owed--; taken++;
      }
      // Notes that found no corner are let go, or a calm stretch would end in a flood.
      this.owed = Math.min(this.owed, 1);
    });

    let sum = 0, count = 0;
    for (const row of cells) for (const c of row) { sum += c.bend; count++; }
    // A little above the average corner, following the piece slowly.
    this.usualBend += ((sum / Math.max(1, count)) * 1.25 - this.usualBend) * (this.index === 0 ? 1 : 0.3);

    chosen.sort((a, b) => a.cell - b.cell);
    return chosen.map((c, i) => {
      const bar = c.cell >> 4;
      const gap = (chosen[i + 1]?.cell ?? chords.length * 16) - c.cell;
      const length = Math.max(1, Math.min(gap, mix(melody.longest, 2.5, heat[bar])));
      const key = this.keyFor(c.at.height, chords[bar], c.cell % 4 === 0 || length > 3);
      const loud = 62 + 34 * clamp((c.force - 0.7) / 1.3) + 14 * (accents[c.cell % 16] - 0.3);
      return { ...c, key, length, velocity: velocity(loud) };
    });
  }

  /** Height to key: straight up the scale, then at most two steps aside to sit well on the chord. */
  private keyFor(height: number, chord: Chord, exposed: boolean): number {
    const { keys } = this;
    const at = Math.round(clamp(height) * (keys.length - 1));
    const [last, before] = [this.lastKeys[0], this.lastKeys[1]];
    let best = keys[at], bestCost = Infinity;
    for (const aside of [0, 1, -1, 2, -2]) {
      const key = keys[at + aside];
      if (key === undefined) continue;
      const pitch = key % 12;
      let cost = [0, 0.5, 1.3][Math.abs(aside)];
      if (!chord.tones.includes(pitch) && pitch !== chord.root) {
        cost += exposed ? 0.9 : 0.35;
        if (chord.tones.includes((pitch + 11) % 12) || pitch === (chord.root + 1) % 12) cost += 0.9;
      }
      if (key === last && key === before) cost += 1.6;
      else if (key === last) cost += 0.3;
      if (cost < bestCost) { bestCost = cost; best = key; }
    }
    this.lastKeys = [best, last];
    return best;
  }

  /** The melody follows its particles from side to side, sliding just before each note. */
  private panPoints(played: { at: Cell }[], notes: ScoreNote[]) {
    const points = [{ beat: 0, value: round(this.pan) }];
    notes.forEach((n, i) => {
      const pan = round((played[i].at.x - 0.5) * 0.9);
      const slide = round(Math.max(points[points.length - 1].beat, n.beat - 0.06));
      if (slide > points[points.length - 1].beat) points.push({ beat: slide, value: round(this.pan) });
      if (n.beat > slide) points.push({ beat: n.beat, value: pan });
      else points[points.length - 1].value = pan;
      this.pan = pan;
    });
    return points;
  }
}
