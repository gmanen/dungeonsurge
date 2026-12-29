/**
 * What somebody's body does for a move: the same from the first moment it is drawn back until it is
 * over. It goes by what the move is in the data, never by its name. Pure.
 */
import type { Content } from "@dungeonsurge/content";
import type { moveOf } from "@dungeonsurge/core";
import type { Spell } from "../scene/blows.ts";

type Move = ReturnType<typeof moveOf>;

/** Strikes with what is in hand, casts at an enemy, blesses its own side, or shouts at everybody round. */
export type Bearing = "strike" | Spell;

export function bearingOf(content: Content, id: string, move: Move): Bearing {
  const own = move.side === "allies";
  // Plain attacks are struck, with a wand too, unless they are for one's own side.
  if (!own && content.combat.moves.some((m) => m.id === id)) return "strike";
  if (move.power === 0) {
    const sweeps = content.looks.find((l) => l.id === move.look)?.shape === "sweep";
    // Without any magic in it, what reaches further than one friend is shouted (a war cry, a challenge).
    if (sweeps && move.shape.type !== "arc" && !(own && move.shape.type === "single"))
      return "shout";
    return own ? "bless" : "cast";
  }
  // What is thrown leaves the hand, not the weapon.
  if (move.shot === "thrown") return "cast";
  // Magic that is struck with the weapon is drawn back like any blow.
  if (move.shot === "magic" || (move.magic === true && move.shape.type !== "arc"))
    return own ? "bless" : "cast";
  return "strike";
}
