/** What the data editor needs to know about a value and its shape. Pure: no page here. */
import type { Shape } from "@dungeonsurge/content";

export type Path = readonly (string | number)[];
type Dict = Record<string, unknown>;

/** "damageOverTimeEvery" -> "Damage over time every", "brawl.moves" -> "Brawl moves". */
export function label(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[.\-_]+/g, " ")
    .toLowerCase()
    .replace(/^(\w+) \1$/, "$1");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The id a new entry gets from its name: "Dorn's Oath" -> "dorns-oath". */
export function idFrom(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "");
}

/** The smallest value of a shape: required fields only, for the person to fill in. */
export function blank(shape: Shape): unknown {
  switch (shape.kind) {
    case "object":
      return Object.fromEntries(
        shape.fields.filter((f) => !f.optional).map((f) => [f.name, blank(f.shape)]),
      );
    case "list":
      return Array.from({ length: shape.min }, () => blank(shape.item));
    case "choice":
      return blank(shape.options[0]!.shape);
    case "record":
      return {};
    case "enum":
      return shape.values[0];
    case "number":
      return shape.min ?? (shape.above === undefined ? 0 : Math.floor(shape.above) + 1);
    case "text":
      return shape.format === "color" ? "#808080" : "";
    case "flag":
      return true;
    case "constant":
      return shape.value;
    case "nullable":
      return null;
  }
}

/** Whether a value has the outline of a shape, to tell the options of an untagged choice apart. */
export function fits(shape: Shape, value: unknown): boolean {
  switch (shape.kind) {
    case "object":
      return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value) &&
        shape.fields.every((f) => f.optional || f.name in value)
      );
    case "list":
      return Array.isArray(value);
    case "choice":
      return shape.options.some((o) => fits(o.shape, value));
    case "record":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    case "enum":
      return shape.values.includes(value as string);
    case "number":
      return typeof value === "number";
    case "text":
      return typeof value === "string";
    case "flag":
      return typeof value === "boolean";
    case "constant":
      return value === shape.value;
    case "nullable":
      return value === null || fits(shape.shape, value);
  }
}

/** Which option of a choice a value is; the first when it is none of them. */
export function optionOf(shape: Extract<Shape, { kind: "choice" }>, value: unknown): number {
  const { tag } = shape;
  const found =
    tag === undefined
      ? shape.options.findIndex((o) => fits(o.shape, value))
      : shape.options.findIndex((o) => o.value === String((value as Dict | null)?.[tag]));
  return Math.max(found, 0);
}

/** A value turned into another option, keeping the fields both have. */
export function switchOption(
  shape: Extract<Shape, { kind: "choice" }>,
  value: unknown,
  to: number,
): unknown {
  const next = shape.options[to]!.shape;
  const fresh = blank(next);
  if (next.kind !== "object" || typeof value !== "object" || value === null) return fresh;
  const kept = next.fields
    .filter((f) => f.shape.kind !== "constant" && fits(f.shape, (value as Dict)[f.name]))
    .map((f) => [f.name, (value as Dict)[f.name]]);
  return { ...(fresh as Dict), ...(Object.fromEntries(kept) as Dict) };
}

export function getAt(value: unknown, path: Path): unknown {
  let at = value;
  for (const step of path) at = (at as Dict | undefined | null)?.[step as string];
  return at;
}

/**
 * A copy of `value` with `next` at `path`; `undefined` removes the field.
 * `order` gives the usual order of the fields, so a field added goes where a
 * person reading the file expects it.
 */
export function setAt(
  value: unknown,
  path: Path,
  next: unknown,
  order?: readonly string[],
): unknown {
  const [step, ...rest] = path;
  if (step === undefined) return next;
  if (Array.isArray(value)) {
    const list: unknown[] = [...(value as unknown[])];
    if (rest.length === 0 && next === undefined) list.splice(Number(step), 1);
    else list[Number(step)] = setAt(list[Number(step)], rest, next, order);
    return list;
  }
  const from = (value ?? {}) as Dict;
  const name = String(step);
  const inner = setAt(from[name], rest, next, order);
  if (inner === undefined)
    return Object.fromEntries(Object.entries(from).filter(([k]) => k !== name));
  if (name in from || !order || rest.length > 0) return { ...from, [name]: inner };
  const later = new Set(order.slice(order.indexOf(name) + 1));
  const entries = Object.entries(from);
  const before = entries.findIndex(([k]) => later.has(k));
  entries.splice(before < 0 ? entries.length : before, 0, [name, inner]);
  return Object.fromEntries(entries);
}

export interface Difference {
  path: Path;
  from: unknown;
  to: unknown;
}

/** What changed between two values, as deep as it can be told; lists of another length as a whole. */
export function differences(from: unknown, to: unknown, path: Path = []): Difference[] {
  if (Object.is(from, to)) return [];
  const nested = (v: unknown): v is Dict => typeof v === "object" && v !== null;
  if (nested(from) && nested(to) && Array.isArray(from) === Array.isArray(to)) {
    if (!Array.isArray(from) || from.length === (to as unknown as unknown[]).length) {
      return [...new Set([...Object.keys(from), ...Object.keys(to)])].flatMap((key) =>
        differences(from[key], to[key], [...path, Array.isArray(from) ? Number(key) : key]),
      );
    }
  }
  return [{ path, from, to }];
}

/** A value in a few words, for the list of changes. */
export function brief(value: unknown): string {
  if (value === undefined || value === null) return "nothing";
  if (typeof value === "string") return value;
  if (typeof value !== "object") return String(value);
  const text = JSON.stringify(value);
  return text.length > 90 ? `${text.slice(0, 88)}…` : text;
}
