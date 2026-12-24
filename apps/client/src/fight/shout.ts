/**
 * The shout of a long spell: its name, called out when the place it falls on
 * is settled, before it hits. The rules only say it at the hit; what is shown
 * and heard comes earlier, and changes nothing in the fight.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { moveOf, type CombatEvent, type CombatState, type UnitId } from "@dungeonsurge/core";

export type Said = Extract<CombatEvent, { type: "said" }>;

export interface Shouts {
  /** Who begins to shout now. */
  due(state: CombatState): Said[];
  /** Whether the spell somebody shouted for is still on its way. */
  going(state: CombatState, unit: UnitId): boolean;
}

/** The rules' own shout, which comes too late to be shown. */
export const late = (e: CombatEvent): boolean => e.type === "said" && e.kind === "release";

export function createShouts(content: Content): Shouts {
  const { companions } = indexContent(content);
  /** When the spell started that each one last shouted for. */
  const shouted = new Map<UnitId, number>();
  return {
    due: (state) =>
      Object.values(state.units).flatMap((unit): Said[] => {
        const move = state.bodies[unit.id]?.move;
        if (!move || move.struck || unit.downed) return [];
        const { long } = moveOf(content, unit, move.id);
        if (!long || move.hitsAt - state.time > long.lockBefore) return [];
        // Set back after the shout, it does not shout again.
        if (shouted.get(unit.id) === move.startedAt) return [];
        shouted.set(unit.id, move.startedAt);
        const lines = companions.get(unit.sourceId)?.lines.release ?? [];
        const text = lines[Math.floor(move.startedAt * 10) % Math.max(1, lines.length)];
        return text ? [{ type: "said", unit: unit.id, kind: "release", text }] : [];
      }),
    going(state, unit) {
      const move = state.bodies[unit]?.move;
      return !!move && !move.struck && shouted.get(unit) === move.startedAt;
    },
  };
}
