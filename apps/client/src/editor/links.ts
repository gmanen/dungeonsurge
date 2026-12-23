/**
 * Which fields hold the id of another entry ("job" of a skill is one of the
 * jobs), so that the editor offers a list to choose from. Read from the data:
 * a field links to the collection that has every id the field holds today.
 */
import {
  collections,
  entriesOf,
  type Collection,
  type RawContent,
  type Shape,
} from "@dungeonsurge/content";
import { optionOf } from "./data.ts";

/** Path of a field without list positions ("effects.status") -> collection id. Keys of a record: "stats.{}". */
export type Links = ReadonlyMap<string, string>;

export const joinPath = (path: string, step: string): string =>
  path === "" ? step : `${path}.${step}`;

/** Every place an id can stand in a shape, whether or not the data uses it. */
function idPlaces(shape: Shape, path: string, out: Set<string>): void {
  switch (shape.kind) {
    case "object":
      for (const f of shape.fields) idPlaces(f.shape, joinPath(path, f.name), out);
      break;
    case "list":
      idPlaces(shape.item, path, out);
      break;
    case "choice":
      for (const o of shape.options) idPlaces(o.shape, path, out);
      break;
    case "nullable":
      idPlaces(shape.shape, path, out);
      break;
    case "record":
      if (!shape.keys) out.add(joinPath(path, "{}"));
      idPlaces(shape.value, path, out);
      break;
    case "text":
      if (shape.format === "id") out.add(path);
      break;
    default:
  }
}

/** The ids the data holds at each of those places. */
function idsUsed(shape: Shape, value: unknown, path: string, add: (p: string, id: string) => void) {
  if (value === undefined || value === null) return;
  switch (shape.kind) {
    case "object":
      for (const f of shape.fields)
        idsUsed(f.shape, (value as Record<string, unknown>)[f.name], joinPath(path, f.name), add);
      break;
    case "list":
      if (Array.isArray(value)) for (const v of value) idsUsed(shape.item, v, path, add);
      break;
    case "choice":
      idsUsed(shape.options[optionOf(shape, value)]!.shape, value, path, add);
      break;
    case "nullable":
      idsUsed(shape.shape, value, path, add);
      break;
    case "record":
      for (const [key, v] of Object.entries(value)) {
        if (!shape.keys) add(joinPath(path, "{}"), key);
        idsUsed(shape.value, v, path, add);
      }
      break;
    case "text":
      if (shape.format === "id" && typeof value === "string") add(path, value);
      break;
    default:
  }
}

const singular = (word: string): string =>
  word
    .toLowerCase()
    .replace(/ies$/, "y")
    .replace(/(s|x|ch|sh)es$/, "$1")
    .replace(/([^s])s$/, "$1");

export function linksOf(raw: RawContent, c: Collection): Links {
  const all = collections().filter((x) => x.key !== undefined);
  const keys = new Map(all.map((x) => [x.id, new Set(entriesOf(raw, x).keys())]));
  const places = new Set<string>();
  idPlaces(c.shape, "", places);
  if (c.key === "id") places.delete("id");
  const used = new Map<string, Set<string>>();
  for (const entry of entriesOf(raw, c).values())
    idsUsed(c.shape, entry, "", (path, id) => {
      if (places.has(path)) used.set(path, (used.get(path) ?? new Set()).add(id));
    });

  const links = new Map<string, string>();
  for (const path of places) {
    const ids = used.get(path);
    const field = singular(path.split(".").at(-1)!);
    const named = (x: Collection) => singular(x.list ?? x.file) === field;
    const candidates = all.filter((x) =>
      ids ? [...ids].every((id) => keys.get(x.id)!.has(id)) : named(x),
    );
    // Of several, the one named like the field, then the one of the same file.
    const best =
      candidates.find(named) ?? candidates.find((x) => x.file === c.file) ?? candidates[0];
    if (best) links.set(path, best.id);
  }
  return links;
}
