/**
 * Writes the music of a piece, one section at a time, for ever.
 *
 * Particles play: the first few particles are the melody. The field conducts:
 * its turbulence and order set how full and how bright each bar is, and which
 * kind of section comes next. Same piece in, same music out; no clock, no DOM.
 */
import { createRng, deriveSeed, pick, Rng } from "../random";
import type { Piece } from "../settings";
import type { NoteCue } from "../types";
import { Cell, FieldReader, SectionReading } from "./field";
import { BassNote, Bassist, Drummer, LaneName } from "./rhythm";
import type { DrawnPoint, Part, Song, SongNote, Sound } from "./score";
import { BARS, Slot, slotAt } from "./slots";
import { Drum, Instrument, SOUNDS, StyleSpec, STYLES, Turn } from "./styles";
import { Chord, SCALES, scaleKeys, voiceChord, writeProgressions } from "./theory";

export interface Section extends Slot {
  song: Song;
  /** Sorted by time. */
  cues: NoteCue[];
  scene: SceneName;
  /** 0..1 per bar: how full the music is. For tests and tuning. */
  heat: number[];
  /** 0..1 per bar: the field's turbulence, as read. Likewise. */
  turbulence: number[];
}

type SceneName = "intro" | "groove" | "drift" | "strip" | "lift" | "peak" | "break";
type Player = "kick" | "snare" | "hat" | "bass" | "chords" | "arp" | "melody";
interface Scene {
  /** Added to the heat of every bar. */
  arc: number;
  /** First and last bar (not included) of parts that do not play throughout. Negative counts from the end. */
  only: Partial<Record<Player, readonly [from: number, to: number]>>;
}

const NEVER = [0, 0] as const;
const SCENES: Record<SceneName, Scene> = {
  intro: { arc: -0.06, only: { kick: [2, 99], snare: [3, 99], hat: [1, 99], bass: [2, 99] } },
  groove: { arc: 0, only: {} },
  // Drums and bass alone, then the rest comes back.
  strip: { arc: -0.04, only: { chords: [4, 99], arp: [6, 99], melody: [2, 99] } },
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

/** At the most every second sixteenth is half a sixteenth late. */
export const MOST_SWING = 0.5;

/** Less than this change of heading, in radians, is a curve and not a corner. */
const CORNER = 0.35;

/**
 * Keeps even the fullest bar with every level at 1 away from clipping. The
 * player makes up for it. Gains were balanced with the levels at their usual 0.8.
 */
const HEADROOM = 0.9 / 0.8;

/** Where a mouth's two resonances sit for each vowel, in Hz. */
const VOWELS = { o: [440, 820], a: [780, 1250], e: [500, 1850], i: [275, 2300], u: [285, 640], y: [360, 1450] } as const;
type Vowel = keyof typeof VOWELS;
const MOUTHS: readonly (readonly [from: Vowel, through: Vowel, to: Vowel])[] = [
  ["o", "a", "o"], ["i", "a", "a"], ["u", "e", "u"], ["o", "e", "i"], ["a", "o", "u"], ["y", "a", "y"], ["u", "a", "i"], ["e", "o", "e"],
];

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
const velocity = (v: number) => Math.round(clamp(v, 1, 127));
const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** One key does not sound twice at once: the later note wins. */
function untangle(notes: SongNote[]): SongNote[] {
  const next = new Map<number, SongNote>();
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i], later = next.get(n[2]);
    if (later) n[1] = round(Math.max(0.02, Math.min(n[1], later[0] - n[0])));
    next.set(n[2], n);
  }
  return notes;
}

/** A sound as this part needs it: only the drums it plays, and a room if it has none. */
function fit(instrument: Instrument, space: number): Sound {
  let sound = SOUNDS[instrument.sound];
  const { key } = instrument as Drum;
  if (sound.kit) {
    const { cuts: _, ...drum } = sound.kit[key];
    sound = { ...sound, kit: { [key]: drum } };
  }
  if (instrument.room) {
    sound = { ...sound, after: [...(sound.after ?? []), { as: "far", do: "room", add: round(instrument.room * (0.2 + 1.2 * space)), time: round(0.8 + 2 * space), damp: 0.5 }] };
  }
  return sound;
}

export class Composer {
  private readonly style: StyleSpec;
  private readonly field: FieldReader;
  private readonly seed: number;
  private readonly keys: number[];
  private readonly progressions: Chord[][];
  private readonly drummer: Drummer;
  private readonly bassist: Bassist;
  /** The instruments chosen for this piece. */
  private readonly band: {
    kit: StyleSpec["kits"][number]; bass: Instrument; chords: Instrument; arp: Instrument; leads: [usual: Instrument, breaks: Instrument];
  };
  private readonly plan: {
    barsPerChord: number;
    /** How much this piece likes a melody note on each sixteenth. */
    accents: number[];
    wavePeriod: number; wavePhase: number;
    /** What the robot says, one mouth for each note. */
    words: number[];
  };
  /** These change now and then while the piece plays. */
  private habits: { rhythm: string; arpFill: number[]; arpShape: number[]; sparse: number[]; phrase: number[] };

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
    const style = (this.style = STYLES[s.style]);
    this.field = new FieldReader(piece);
    this.seed = deriveSeed(piece.seed, "composer");
    const rng = createRng(this.seed);
    this.progressions = writeProgressions(rng, s.root, s.scale, style);
    // An octave and a half: wide enough to follow the particles, narrow enough for one tune.
    const twoOctaves = scaleKeys(s.root, s.scale, style.melody.from, 2);
    this.keys = twoOctaves.slice(0, Math.ceil(twoOctaves.length * 0.75) + 1);
    this.drummer = new Drummer(style, s.variation, rng);
    this.bassist = new Bassist(style, SCALES[s.scale].map((n) => (n + s.root) % 12), s.variation, rng);
    const lead = pick(rng, style.leads);
    const others = style.leads.filter((l) => l !== lead);
    this.band = {
      kit: pick(rng, style.kits), bass: pick(rng, style.bass.players), chords: pick(rng, style.chords.players),
      arp: pick(rng, style.arp.players), leads: [lead, others.length ? pick(rng, others) : lead],
    };
    this.plan = {
      barsPerChord: pick(rng, style.barsPerChord),
      accents: Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 0.25 : i % 2 === 0 ? 0.2 : 0) + rng() * 0.45),
      wavePeriod: 5 + rng() * 3, wavePhase: rng(),
      words: Array.from({ length: 6 }, () => Math.floor(rng() * MOUTHS.length)),
    };
    this.habits = this.newHabits(rng);
    // The first bar has to be heard: it opens with a chord if the style has one.
    const openers = style.chords.rhythms.filter((r) => r[0] !== ".");
    if (openers.length) this.habits.rhythm = pick(rng, openers);
  }

  private newHabits(rng: Rng) {
    return {
      rhythm: pick(rng, this.style.chords.rhythms), arpFill: pick(rng, ARP_FILLS), arpShape: pick(rng, ARP_SHAPES),
      sparse: pick(rng, SPARSE_RHYTHMS), phrase: pick(rng, PHRASES),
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
    const { style } = this;
    const plays = (part: Player, bar: number) => {
      const range = scene.only[part];
      // An acid line opens its piece alone.
      if (!range || (part === "bass" && sceneName === "intro" && style.bass.kind === "acid")) return true;
      const [from, to] = range.map((v) => (v < 0 ? slot.bars + v : v));
      return bar >= from && bar < to;
    };
    const first = this.index === 0;
    if (!first) {
      const fresh = this.newHabits(rng);
      for (const habit of Object.keys(fresh) as (keyof typeof fresh)[]) if (rng() < 0.1 + 0.55 * s.variation) Object.assign(this.habits, { [habit]: fresh[habit] });
    }

    const { band } = this;
    const beats = slot.bars * 4;
    const chords = this.chordsFor(slot, sceneName);
    const song: Song = { one: 1, title: "Flow Fields", bpm: s.bpm, beats, sounds: {}, lines: {}, parts: {} };
    const lightLine = this.lightLine(light, slot);
    const add = (id: string, instrument: Instrument, level: number, notes: SongNote[], more: Partial<Part> = {}) => {
      if (level <= 0 || !notes.length) return;
      const { set, drawn } = this.turnKnobs(id, instrument, lightLine);
      const { gain, pan = 0, width = 1, duck } = instrument;
      song.sounds[`${id}_sound`] = fit(instrument, s.space);
      song.lines[`${id}_line`] = untangle(notes);
      song.parts[id] = {
        sound: `${id}_sound`, line: `${id}_line`, set,
        mix: { gain: round(Math.min(4, gain * level * HEADROOM)), pan, width },
        ...(duck && song.parts.kick ? { duck: { by: "kick", down: duck, attack: 6, release: 180 } } : {}),
        ...more, drawn: { ...drawn, ...more.drawn },
      };
    };

    const drums = this.drummer.play(heat, plays, rng, first);
    for (const lane of ["kick", "snare", "hat", "open", "perc", "tom"] as LaneName[]) {
      const drum = band.kit[lane];
      if (drum) add(lane, drum, s.drums, drums[lane].map(({ cell, vel }) => this.note(cell, 0.9, drum.key, vel, beats)));
    }
    const after = this.scenes[this.scenes.length - 1];
    if (style.boom && !first && (sceneName === "peak" || after === "break")) add("boom", style.boom, s.drums, [this.note(0, 32, 24 + s.root, 104, beats)]);
    if (style.rise && slot.bars === BARS && (sceneName === "break" || (sceneName === "lift" && rng() < 0.4))) {
      add("rise", style.rise, s.drums, [this.note(slot.bars * 16 - 64, 64, 48 + s.root, 92, beats)]);
    }

    const line = this.bassist.play(chords, heat, plays, rng, first);
    if (style.bass.kind === "talk") this.talk(line, heat, rng, song, add, beats);
    else add("bass", band.bass, s.bass, line.map((n) => this.note(n.cell, n.length, n.key, n.vel, beats)));

    if (style.chords.rhythms.some((r) => /\d/.test(r))) add("chords", band.chords, s.chords, this.chordNotes(chords, heat, plays, beats));
    if (style.pad) add("pad", style.pad, s.chords, this.padNotes(chords, plays, beats));
    // Now and then the arp sits a section out, unless the style is built on it.
    if (style.arp.need < 0.15 || first || rng() > 0.22) add("arp", band.arp, s.chords, this.arpNotes(chords, heat, plays, beats));
    if (style.air) add("air", { sound: "air", gain: style.air, knobs: { colour: ["light", 500, 4500] } }, s.chords, [[0, beats, 60, 100]]);

    const played = this.melody(reading, chords, heat, plays);
    const cues: NoteCue[] = [];
    if (s.melody > 0 && played.length) {
      const notes = untangle(played.map((n) => this.note(n.cell, n.length, n.key, n.velocity, beats)));
      add("melody", band.leads[sceneName === "break" ? 1 : 0], s.melody, notes, { drawn: { "mix.pan": this.panPoints(played, notes) } });
      const beat = 60 / s.bpm;
      notes.forEach(([at, length, key, velocity], i) => cues.push({ time: slot.start + at * beat, duration: length * beat, particle: played[i].particle, key, velocity }));
    }

    // The synth wants at least one part, also when every level is at zero.
    if (!Object.keys(song.parts).length) { song.sounds.air_sound = SOUNDS.air; song.lines.air_line = []; song.parts.air = { sound: "air_sound", line: "air_line", mix: { gain: 0 } }; }

    this.index++;
    this.scenes.push(sceneName);
    if (this.scenes.length > 16) this.scenes.shift();
    return { ...slot, cues, heat, turbulence: reading.bars.map((b) => b.turbulence), scene: sceneName, song };
  }

  /** How open the synths are, twice in a bar: the field's light, and a slow sway of its own. Goes on from the section before. */
  private lightLine(light: number[], slot: Slot): { beat: number; value: number }[] {
    const { movement } = this.piece.settings;
    const { wavePhase } = this.plan;
    const from = this.light ?? light[0];
    this.light = light[light.length - 1];
    const firstBar = Math.round((slot.start / slot.duration) * slot.bars);
    return Array.from({ length: slot.bars * 2 + 1 }, (_, i) => {
      const bar = i / 2, at = Math.floor(bar);
      const before = at === 0 ? from : light[at - 1];
      const now = before + ((light[Math.min(at, light.length - 1)] - before) * (bar - at));
      const sway = Math.sin(2 * Math.PI * ((firstBar + bar) / 5.3 + wavePhase)) + 0.6 * Math.sin(2 * Math.PI * ((firstBar + bar) / 1.9 + wavePhase * 3));
      return { beat: i * 2, value: clamp(now + 0.11 * movement * sway) };
    });
  }

  /** The panel's sound controls, as positions of an instrument's knobs. */
  private turnKnobs(id: string, instrument: Instrument, light: { beat: number; value: number }[]) {
    const { settings: s } = this.piece;
    const { knobs } = SOUNDS[instrument.sound];
    const set: Record<string, number> = {}, drawn: Record<string, DrawnPoint[]> = {};
    for (const [name, turn] of Object.entries(instrument.knobs ?? {}) as [string, Turn][]) {
      if (typeof turn === "number") { set[name] = turn; continue; }
      const [macro, low, high] = turn;
      const { scale } = knobs[name];
      const at = (t: number) => round(scale === "log" ? low * (high / low) ** t : low + (high - low) * t);
      if (macro === "light") drawn[name] = light.map(({ beat, value }) => [beat, at(value), "even"]);
      else set[name] = at(macro === "roll" ? createRng(deriveSeed(this.seed, `${instrument.sound} ${name}`))() : s[macro]);
    }
    return { set, drawn };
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
    const open = (["groove", "strip", "drift", "lift", "peak", "break"] as const).filter((name) => {
      if (name === last) return false;
      if (name === "break") return this.index > 3 && sinceBreak >= 3;
      if (name === "peak") return last !== "drift";
      if (name === "drift" || name === "strip") return last !== "break";
      return true;
    });
    return open.reduce((best, name) => (Math.abs(SCENES[name].arc - want) < Math.abs(SCENES[best].arc - want) ? name : best));
  }

  /** The robot: its line three times over, as a throat and the two resonances of a mouth, with a deep tone under it. */
  private talk(line: BassNote[], heat: number[], rng: Rng, song: Song, add: (id: string, i: Instrument, level: number, notes: SongNote[], more?: Partial<Part>) => void, beats: number) {
    const { settings: s } = this.piece;
    const { sub } = this.style.bass;
    if (!line.length || s.bass <= 0) return;
    const { words } = this.plan;
    if (rng() < s.variation) words[Math.floor(rng() * words.length)] = Math.floor(rng() * MOUTHS.length);
    // Darker pieces speak lower, livelier ones open wider.
    const bright = 0.8 + 0.45 * s.brightness, wide = 0.55 + 0.6 * s.movement;
    const formants: [DrawnPoint[], DrawnPoint[]] = [[], []];
    line.forEach((note, i) => {
      const [beat, length] = this.note(note.cell, note.length, note.key, note.vel, beats);
      const mouth = MOUTHS[words[i % words.length]];
      // Long notes chew: the mouth opens and shuts in eighths or triplets.
      const chews = note.length > 5 && rng() < 0.25 + 0.5 * heat[note.cell >> 4] ? pick(rng, [2, 3, 4]) : 1;
      for (const which of [0, 1] as const) for (let chew = 0; chew < chews; chew++) {
        const start = beat + (length * chew) / chews, span = length / chews;
        [0, 0.35, 0.92].forEach((at, j) => {
          const middle = which ? 1300 : 480;
          const hz = middle * (VOWELS[mouth[j]][which] / middle) ** wide * bright;
          const point: DrawnPoint = [round(start + span * at), Math.round(hz), "smooth"];
          const points = formants[which];
          if (!points.length || point[0] > points[points.length - 1][0]) points.push(point);
        });
      }
    });
    const notes = (up: number) => line.map((n) => this.note(n.cell, n.length, n.key + up, n.vel, beats));
    song.sounds.mouth_sound = SOUNDS.mouth;
    // The three together drive its press and clip, so its own level is set after them.
    const { gain } = this.band.bass;
    song.parts.mouth = { sound: "mouth_sound", mix: { gain: round(gain * HEADROOM * s.bass) } };
    const grit: Turn = ["grit", 0.35, 0.95];
    const into = "mouth", full = 0.8;
    add("bass", { ...this.band.bass, gain: 0.34 }, full, notes(12), { into });
    add("low_lip", { sound: "talk1", gain: 0.64, knobs: { drive: grit } }, full, notes(12), { into, drawn: { cutoff: formants[0] } });
    add("high_lip", { sound: "talk1", gain: 1, knobs: { drive: grit, resonance: 0.92 } }, full, notes(12), { into, drawn: { cutoff: formants[1] } });
    if (sub) add("sub", sub, s.bass, notes(0));
    this.answer(line, heat, rng, add, beats);
  }

  /** In busy bars a second machine snarls into the gaps of the first. */
  private answer(line: BassNote[], heat: number[], rng: Rng, add: (id: string, i: Instrument, level: number, notes: SongNote[], more?: Partial<Part>) => void, beats: number) {
    const { settings: s } = this.piece;
    const notes: SongNote[] = [], cutoff: DrawnPoint[] = [], metal: DrawnPoint[] = [];
    line.forEach((note, i) => {
      const from = Math.ceil(note.cell + note.length), gap = (line[i + 1]?.cell ?? beats * 4) - from;
      const bar = note.cell >> 4;
      if (gap < 3 || heat[bar] < 0.5 || rng() > 0.35 + 0.5 * s.variation) return;
      const size = pick(rng, gap >= 6 ? [2, 1.5, 3] : [1, 1.5]);
      for (let cell = from; cell + size <= from + Math.min(gap, 8) + 0.01; cell += size) {
        const n = this.note(cell, size * 0.9, note.key + pick(rng, [12, 12, 24]), 96, beats);
        notes.push(n);
        const top = 1500 + 5000 * rng() * (0.4 + s.brightness);
        cutoff.push([n[0], 240, "smooth"], [round(n[0] + n[1] * 0.4), Math.round(Math.min(8500, top)), "smooth"], [round(n[0] + n[1] * 0.96), 240, "smooth"]);
        metal.push([n[0], 0.3, "smooth"], [round(n[0] + n[1] * 0.4), 1.7, "smooth"], [round(n[0] + n[1] * 0.96), 0.3, "smooth"]);
      }
    });
    add("snarl", { sound: "growl", gain: 0.3, pan: 0, knobs: { drive: ["grit", 0.4, 0.95] } }, s.bass, notes, { drawn: { cutoff, fm: metal } });
  }

  /** One chord per bar of the section. */
  private chordsFor(slot: Slot, scene: SceneName): Chord[] {
    const every = this.plan.barsPerChord;
    const progression = this.progressions[scene === "break" ? 1 : scene === "peak" ? 2 : 0];
    // With long chords eight of them last several sections.
    const offset = every > 1 && scene !== "break" ? Math.max(0, slot.index - 1) * (BARS / every) : 0;
    return Array.from({ length: slot.bars }, (_, bar) => progression[(offset + Math.floor(bar / every)) % progression.length]);
  }

  /** A note on the grid, swung, cut off at the end of the section. Times in sixteenths. */
  private note(cell: number, length: number, key: number, vel: number, beats: number): SongNote {
    // Swing stretches the first of every two sixteenths, and whatever is inside it.
    const late = this.piece.settings.swing * MOST_SWING;
    const within = cell % 2;
    const beat = round((cell - within + (within < 1 ? within * (1 + late) : 1 + late + (within - 1) * (1 - late))) / 4);
    return [beat, round(Math.max(0.02, Math.min(length / 4, beats - beat))), key, velocity(vel)];
  }

  private chordNotes(chords: Chord[], heat: number[], plays: (p: Player, bar: number) => boolean, beats: number): SongNote[] {
    const { notes: count, range: [low, high], short, need = 0 } = this.style.chords;
    const { rhythm } = this.habits;
    const onsets: { cell: number; vel: number; keys: number[] }[] = [];
    chords.forEach((chord, bar) => {
      const fresh = bar === 0 || bar % this.plan.barsPerChord === 0;
      if (fresh) this.voicing = voiceChord(chord.tones, count, this.voicing, low, high);
      if (!plays("chords", bar) || heat[bar] < need) return;
      for (let step = 0; step < 16; step++) {
        const strength = Number(rhythm[step]) || 0;
        // A held chord is struck again only by its later hits, and those need some life in the field.
        if (!strength || (step > 0 && heat[bar] < 0.26) || (step === 0 && !short && !fresh && plays("chords", bar - 1))) continue;
        // Calm bars belong to the pads.
        onsets.push({ cell: bar * 16 + step, vel: 28 + strength * 6 + 12 * (0.5 - heat[bar]), keys: this.voicing! });
      }
    });
    return onsets.flatMap((o, i) => {
      const until = Math.min(onsets[i + 1]?.cell ?? beats * 4, short ? o.cell + short : Infinity);
      return o.keys.map((key, j) => this.note(o.cell, until - o.cell, key, o.vel - j * 2, beats));
    });
  }

  private padNotes(chords: Chord[], plays: (p: Player, bar: number) => boolean, beats: number): SongNote[] {
    const { barsPerChord } = this.plan;
    return chords.flatMap((chord, bar) => {
      if (bar % barsPerChord || !plays("chords", bar)) return [];
      const root = 45 + ((chord.root - 45 + 120) % 12), fifth = root + ((chord.fifth - chord.root + 12) % 12);
      return [root, fifth].map((key) => this.note(bar * 16, barsPerChord * 16, key, 74, beats));
    });
  }

  private arpNotes(chords: Chord[], heat: number[], plays: (p: Player, bar: number) => boolean, beats: number): SongNote[] {
    const { arp } = this.style, [low, high] = arp.range;
    const { arpFill, arpShape } = this.habits;
    const notes: SongNote[] = [];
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
        notes.push(this.note(cell, arp.length, key, 58 + accent + 10 * heat[bar], beats));
      }
    });
    return notes;
  }

  /** The melody: which corners and crossings of the melody particles are heard, and as what. */
  private melody({ cells }: SectionReading, chords: Chord[], heat: number[], plays: (p: Player, bar: number) => boolean) {
    const { melody } = this.style;
    const { accents } = this.plan, { phrase, sparse } = this.habits;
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
  private panPoints(played: { at: Cell }[], notes: SongNote[]): DrawnPoint[] {
    const points: DrawnPoint[] = [[0, round(this.pan), "even"]];
    notes.forEach(([beat], i) => {
      const pan = round((played[i].at.x - 0.5) * 0.9);
      const last = points[points.length - 1];
      const slide = round(Math.max(last[0], beat - 0.06));
      if (slide > last[0]) points.push([slide, round(this.pan), "even"]);
      if (beat > slide) points.push([beat, pan, "even"]);
      else points[points.length - 1][1] = pan;
      this.pan = pan;
    });
    return points;
  }
}
