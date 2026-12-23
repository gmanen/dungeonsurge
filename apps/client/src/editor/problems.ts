/** What the checks of the game data say, sorted by the entry each problem is about. */
import {
  collections,
  entriesOf,
  validateContent,
  type Collection,
  type RawContent,
} from "@dungeonsurge/content";

export interface Problem {
  /** Absent when it is about no entry in particular. */
  collection?: string;
  entry?: string;
  /** The field, inside the entry, when the check names one: "effects.0.status". */
  field: string;
  text: string;
}

/** The schema's own words, made fit for a person filling in a form. */
function plain(message: string): string {
  if (/expected string to have/.test(message)) return "This is empty.";
  if (/kebab-case/.test(message)) return "Nothing is chosen yet.";
  const least = /Too small: expected array to have >=(\d+)/.exec(message);
  if (least) return `Add at least ${least[1]}.`;
  const low = /Too small: expected number to be (>=?)(-?[\d.]+)/.exec(message);
  if (low) return `This must be ${low[1] === ">" ? "above" : "at least"} ${low[2]}.`;
  const high = /Too big: expected number to be (<=?)(-?[\d.]+)/.exec(message);
  if (high) return `This must be ${high[1] === "<" ? "below" : "at most"} ${high[2]}.`;
  if (/expected int/.test(message)) return "This must be a whole number.";
  if (/received undefined|received NaN/.test(message)) return "This is missing.";
  return message;
}

/** "skills.3.name: ..." and "skills.swipe: ..." both lead to an entry of `skills`. */
function locate(raw: RawContent, issue: string): Problem {
  const colon = issue.indexOf(": ");
  const where = colon < 0 ? "" : issue.slice(0, colon);
  const text = colon < 0 ? issue : issue.slice(colon + 2);
  const candidates = collections()
    .filter((c) => where === c.id || where.startsWith(`${c.id}.`) || where.startsWith(`${c.id}[`))
    .sort((a, b) => b.id.length - a.id.length);
  for (const c of candidates) {
    const rest = where.slice(c.id.length + 1).replace(/\[(\w+)\]/g, ".$1");
    if (c.key === undefined) return { collection: c.id, entry: "", field: rest, text: plain(text) };
    const [step = "", ...field] = rest.split(".");
    const keys = [...entriesOf(raw, c).keys()];
    const entry = keys.includes(step) ? step : /^\d+$/.test(step) ? keys[Number(step)] : undefined;
    if (entry !== undefined)
      return { collection: c.id, entry, field: field.join("."), text: plain(text) };
  }
  return { field: "", text: issue };
}

export function findProblems(raw: RawContent): Problem[] {
  return validateContent(raw).issues.map((issue) => locate(raw, issue));
}

export const problemsOf = (
  problems: readonly Problem[],
  c: Collection,
  entry: string,
): readonly Problem[] => problems.filter((p) => p.collection === c.id && p.entry === entry);
