/**
 * Drafts: changes to the game data made outside the repository, in the data
 * editor. The game can be played with them at once, and `pnpm content:apply`
 * writes them into `data/`.
 *
 * The data is cut into collections of entries. A file that is a list is a
 * collection ("skills"); in a file that is one object, each list of named
 * entries is a collection ("brawl.moves") and the rest is a single entry
 * ("brawl", entry ""). All of it is read from the schemas.
 */
import { contentShape, type Shape } from "./shape.ts";

export interface Collection {
  /** "skills", "brawl.moves" or, for the rest of a one-object file, "brawl". */
  id: string;
  file: string;
  /** The list inside the file, when the file is not a list itself. */
  list?: string;
  /** The field that names an entry. Absent: the collection is one single entry. */
  key?: string;
  /** The shape of one entry. */
  shape: Extract<Shape, { kind: "object" }>;
}

/** One entry changed, added or (null) removed. */
export interface Draft {
  collection: string;
  /** The entry's key; "" for a single entry. */
  entry: string;
  value: unknown;
  /** The entry as the game had it when it was first changed; null when it is new. */
  base: unknown;
}

export type RawContent = Readonly<Record<string, unknown>>;
type Entry = Record<string, unknown>;

/** The key of a list of named entries: its first field, when that is an id. */
function keyOf(shape: Shape): string | undefined {
  if (shape.kind !== "list" || shape.item.kind !== "object") return undefined;
  const first = shape.item.fields[0];
  return first && !first.optional && first.shape.kind === "text" && first.shape.format === "id"
    ? first.name
    : undefined;
}

let known: Collection[] | null = null;

export function collections(): readonly Collection[] {
  if (known) return known;
  known = [];
  for (const { name: file, shape } of contentShape().fields) {
    const key = keyOf(shape);
    if (key !== undefined && shape.kind === "list" && shape.item.kind === "object") {
      known.push({ id: file, file, key, shape: shape.item });
    } else if (shape.kind === "object") {
      const lists = shape.fields.filter((f) => keyOf(f.shape) !== undefined);
      const rest = shape.fields.filter((f) => !lists.includes(f));
      for (const { name: list, shape: inner } of lists) {
        if (inner.kind !== "list" || inner.item.kind !== "object") continue;
        known.push({
          id: `${file}.${list}`,
          file,
          list,
          key: keyOf(inner)!,
          shape: inner.item,
        });
      }
      if (rest.length > 0) known.push({ id: file, file, shape: { ...shape, fields: rest } });
    }
  }
  return known;
}

const listOf = (raw: RawContent, c: Collection): Entry[] => {
  const file = raw[c.file] as Entry | Entry[] | undefined;
  const list = c.list === undefined ? file : (file as Entry | undefined)?.[c.list];
  return Array.isArray(list) ? (list as Entry[]) : [];
};

const singleOf = (raw: RawContent, c: Collection): Entry => {
  const file = (raw[c.file] ?? {}) as Entry;
  const mine = new Set(c.shape.fields.map((f) => f.name));
  return Object.fromEntries(Object.entries(file).filter(([name]) => mine.has(name)));
};

/** The entries of a collection, by key, in the order of the data. */
export function entriesOf(raw: RawContent, c: Collection): Map<string, Entry> {
  const { key } = c;
  if (key === undefined) return new Map([["", singleOf(raw, c)]]);
  return new Map(listOf(raw, c).map((entry) => [String(entry[key]), entry]));
}

/** Whether two values say the same, whatever the order of their fields. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameData((a as Entry)[k], (b as Entry)[k]))
  );
}

/**
 * The data with the drafts in it. The original is left alone. Changed entries
 * keep their place, new ones go last. A draft of a collection the game no
 * longer has is ignored.
 */
export function applyDrafts(raw: RawContent, drafts: readonly Draft[]): RawContent {
  const out: Record<string, unknown> = { ...raw };
  for (const c of collections()) {
    const mine = drafts.filter((d) => d.collection === c.id);
    if (mine.length === 0) continue;
    if (c.key === undefined) {
      const value = mine[0]!.value;
      if (value === null) continue;
      const file = { ...(out[c.file] as Entry) };
      for (const { name } of c.shape.fields) if (!(name in (value as Entry))) delete file[name];
      out[c.file] = Object.assign(file, value);
      continue;
    }
    const entries = entriesOf(out, c);
    for (const { entry, value } of mine) {
      if (value === null) entries.delete(entry);
      else entries.set(entry, value as Entry);
    }
    const list = [...entries.values()];
    out[c.file] = c.list === undefined ? list : { ...(out[c.file] as Entry), [c.list]: list };
  }
  return out;
}

/** What became of a draft now that the game's own data may have changed. */
export type DraftState =
  /** The game's data already says the same: the draft has done its work. */
  | "done"
  /** The entry is as it was when the draft was begun. */
  | "ready"
  /** The game's data changed since: applying the draft would undo that change. */
  | "outdated"
  /** The game no longer has this kind of data. */
  | "lost";

export function draftState(raw: RawContent, draft: Draft): DraftState {
  const c = collections().find((x) => x.id === draft.collection);
  if (!c) return "lost";
  const now = entriesOf(raw, c).get(draft.entry) ?? null;
  if (sameData(now, draft.value)) return "done";
  return sameData(now, draft.base) ? "ready" : "outdated";
}

/**
 * Reads drafts as the editor writes them: a list, or one document per line,
 * each bare or under `data`. `value` and `base` are JSON strings there, since
 * the page's store does not take every shape of data.
 */
export function parseDrafts(text: string): Draft[] {
  const trimmed = text.trim();
  if (trimmed === "") return [];
  const docs: unknown[] = trimmed.startsWith("[")
    ? (JSON.parse(trimmed) as unknown[])
    : trimmed.split("\n").map((line) => JSON.parse(line) as unknown);
  return docs.map((doc) => {
    const draft = readDraft((doc as { data?: unknown }).data ?? doc);
    if (!draft) throw new Error(`Not a draft: ${JSON.stringify(doc)}`);
    return draft;
  });
}

export interface StoredDraft {
  collection: string;
  entry: string;
  value: string;
  base: string;
}

export const writeDraft = (draft: Draft): StoredDraft => ({
  collection: draft.collection,
  entry: draft.entry,
  value: JSON.stringify(draft.value),
  base: JSON.stringify(draft.base),
});

/** Null when it is not a draft: what is stored may be damaged or older than this version. */
export function readDraft(doc: unknown): Draft | null {
  const d = doc as Partial<StoredDraft> | null;
  if (typeof d?.collection !== "string" || typeof d.entry !== "string") return null;
  if (typeof d.value !== "string" || typeof d.base !== "string") return null;
  try {
    return {
      collection: d.collection,
      entry: d.entry,
      value: JSON.parse(d.value) as unknown,
      base: JSON.parse(d.base) as unknown,
    };
  } catch {
    return null;
  }
}
