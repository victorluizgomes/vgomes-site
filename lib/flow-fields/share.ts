/** Share links: /art/flow-fields?v=1&seed=48213&view=wide&energy=0.7 */
import { Aspect, cleanOverrides, createPiece, CONTROLS, ENGINE_VERSION, Piece, WORLDS } from "./settings";

export const FLOW_FIELDS_PATH = "/art/flow-fields";

export function pieceToQuery(piece: Piece): string {
  const q = new URLSearchParams({ v: String(ENGINE_VERSION), seed: String(piece.seed), view: piece.aspect });
  for (const { key } of CONTROLS) {
    const value = piece.overrides[key];
    if (value !== undefined) q.set(key, String(value));
  }
  return q.toString();
}

export type SharedPiece = { piece: Piece; outdated: boolean };

/** Reads location.search. Null when it holds no piece; anything odd in it is ignored. */
export function pieceFromQuery(search: string): SharedPiece | null {
  const q = new URLSearchParams(search);
  const seedText = q.get("seed") ?? "";
  if (!/^\d{1,10}$/.test(seedText) || Number(seedText) > 0xffffffff) return null;
  const view = q.get("view") ?? "";
  const aspect: Aspect = Object.keys(WORLDS).includes(view) ? (view as Aspect) : "wide";
  const raw: Record<string, unknown> = {};
  for (const control of CONTROLS) {
    const text = q.get(control.key);
    if (text === null || text === "") continue;
    if (control.kind === "toggle") raw[control.key] = text === "true" ? true : text === "false" ? false : undefined;
    else if (control.kind === "range") raw[control.key] = Number(text);
    else raw[control.key] = control.options.find((o) => String(o.value) === text)?.value;
  }
  return {
    piece: createPiece(Number(seedText), aspect, cleanOverrides(raw)),
    outdated: q.get("v") !== String(ENGINE_VERSION),
  };
}
