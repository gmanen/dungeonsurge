/** Names that tell units apart, including four rats with the same name, and who is who. */
import type { Unit } from "@dungeonsurge/core";

export type UnitPart = "leader" | "companion" | "enemy";

/** What a unit is to the player: its own character, a companion, or an enemy. */
export const unitPart = (unit: Pick<Unit, "role">): UnitPart => unit.role ?? "enemy";

export interface UnitLabel {
  /** Unique display name: "Giant Rat B", or just "Brakk". */
  name: string;
  /** "A", "B"... when several units share a name; "" otherwise. */
  tag: string;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Unit ids look like "p1", "m12": order them by prefix, then by number. */
export function compareUnitIds(a: string, b: string): number {
  const pa = /^(\D*)(\d+)$/.exec(a);
  const pb = /^(\D*)(\d+)$/.exec(b);
  if (pa && pb && pa[1] === pb[1]) return Number(pa[2]) - Number(pb[2]);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A label per unit id. Units that share a name get a letter, in id order. */
export function unitLabels(units: Iterable<{ id: string; name: string }>): Map<string, UnitLabel> {
  const byName = new Map<string, string[]>();
  for (const unit of units) {
    const ids = byName.get(unit.name) ?? [];
    ids.push(unit.id);
    byName.set(unit.name, ids);
  }
  const out = new Map<string, UnitLabel>();
  for (const [name, ids] of byName) {
    ids.sort(compareUnitIds);
    ids.forEach((id, i) => {
      const tag = ids.length === 1 ? "" : (LETTERS[i] ?? String(i + 1));
      out.set(id, { name: tag ? `${name} ${tag}` : name, tag });
    });
  }
  return out;
}
