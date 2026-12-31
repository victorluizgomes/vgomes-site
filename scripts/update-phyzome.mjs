/**
 * Fetches PHYZOME, the synth behind /art/flow-fields: the ready-built engine,
 * its licences, and the instruments our styles use. Not part of the site build:
 * the results are committed. To update, change VERSION to a newer commit of
 * https://github.com/phyzome/phyzome, run `node scripts/update-phyzome.mjs`,
 * then the tests in lib/flow-fields, and listen.
 */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

const VERSION = "5a26188";
const FROM = `https://raw.githubusercontent.com/phyzome/phyzome/${VERSION}`;
const site = (path) => new URL(`../${path}`, import.meta.url);

/** Whole sounds from PHYZOME's library, all CC0 1.0. */
const SOUNDS = [
  "punch_kit", "dusty_kit", "deep_kit", "round_bass", "sunrise_pad", "evening_keys", "paper_harp", "silver_voice", "small_choir",
  "glass_steps", "hall_stab", "bronze_bell", "blushing_bells", "thaw_box", "soaked_reel", "sour_line", "sunday_organ", "swarm",
  "long_boom", "lift_off",
];
/** Instruments of its song "The Floor Answers", also CC0 1.0. */
const FROM_SONG = ["throat", "talk1", "growl", "sub", "mouth"];

async function get(path) {
  const response = await fetch(`${FROM}/${path}`);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const [engine, licences, song, ...files] = await Promise.all([
  get("sdk/phyzome.wasm"), get("sdk/phyzome-licences.txt"), get("sdk/songs/floor-answers.json"),
  ...SOUNDS.map((name) => get(`sounds/${name}.json`)),
]);
const library = {};
SOUNDS.forEach((name, i) => {
  const { sound, licence } = JSON.parse(files[i]);
  if (licence !== "CC0-1.0") throw new Error(`${name} is under ${licence}, not CC0`);
  library[name] = sound;
});
const { sounds } = JSON.parse(song);
for (const name of FROM_SONG) library[name] = sounds[name];

await writeFile(site("public/flow-fields/phyzome.wasm"), engine);
await writeFile(site("public/flow-fields/PHYZOME-LICENSES.txt"), licences);
await writeFile(site("lib/flow-fields/sound/library.json"),
  `{\n${Object.entries(library).map(([name, sound]) => `${JSON.stringify(name)}: ${JSON.stringify(sound)}`).join(",\n")}\n}\n`);
console.log(`PHYZOME ${VERSION}: engine ${engine.length} bytes, sha256 ${createHash("sha256").update(engine).digest("hex").slice(0, 16)}, ${Object.keys(library).length} instruments`);
