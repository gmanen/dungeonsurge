/**
 * How somebody looks who was just struck: two drawings, a pale edge round a
 * figure wholly in its light tone, then a thinner edge round the figure as it
 * always is. It keeps its own colours. The player's own character shows it
 * longer and thicker: that is the hit not to miss.
 */
export interface Hit {
  /** The edge: 0xrrggbb. */
  color: number;
  heavy: boolean;
  /** The player's own character. */
  own: boolean;
}

/** The edge of a plain blow; magic edges in its own pale colour. */
export const PALE = 0xfff1d0;

const DRAWING = 0.08;
const HELD = 0.17;
/** Figures turn flat this many seconds apart at the least: no more than three flashes a second. */
export const FLAT_APART = 0.34;

/** `age` seconds after the hit: is it all in its light tone, and how thick is the edge (1: as the outline)? Null once it is over. */
export function struckLook(age: number, hit: Hit): { flat: boolean; edge: number } | null {
  const first = hit.heavy ? HELD : DRAWING;
  const end = hit.own || hit.heavy ? HELD + DRAWING : 2 * DRAWING;
  if (age >= end) return null;
  return { flat: age < first, edge: hit.own ? 4 : age < first ? 2 : 1 };
}
