import type { Rng } from "../rng.ts";

/** Picks one entry by weight. Entries with no weight are never picked. */
export function pickWeighted<T>(rng: Rng, entries: readonly T[], weight: (entry: T) => number): T {
  const total = entries.reduce((sum, e) => sum + Math.max(0, weight(e)), 0);
  if (total <= 0) throw new RangeError("nothing to pick: every weight is 0");
  let roll = rng.next() * total;
  for (const entry of entries) {
    const w = Math.max(0, weight(entry));
    if (w <= 0) continue;
    if (roll < w) return entry;
    roll -= w;
  }
  // Rounding: the last entry that has a weight.
  return [...entries].reverse().find((e) => weight(e) > 0) as T;
}
