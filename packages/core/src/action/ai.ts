/**
 * The AI in real time: what a unit nobody controls wants to do now.
 *
 * STUB, to be replaced (see AiOrder in types.ts and GDD 6.8): it walks to the
 * nearest enemy and attacks it.
 */
import type { Content } from "@dungeonsurge/content";
import { enemiesOf } from "../combat/query.ts";
import { hexDistance } from "../hex.ts";
import type { ActionState, AiOrder } from "./types.ts";
import type { UnitId } from "../combat/types.ts";

export function aiOrder(_content: Content, state: ActionState, unitId: UnitId): AiOrder {
  const unit = state.combat.units[unitId];
  if (!unit || unit.downed) return {};
  const enemies = enemiesOf(state.combat, unit).sort(
    (a, b) => hexDistance(a.position, unit.position) - hexDistance(b.position, unit.position),
  );
  const target = enemies[0];
  if (!target) return {};
  return { walkTo: target.position, act: { type: "attack", target: target.id } };
}
