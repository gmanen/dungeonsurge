/**
 * Picks commands for units nobody is controlling.
 *
 * BASELINE: every unit plays the same way, whatever its AI profile: attack
 * the weakest enemy in reach, otherwise walk towards the nearest one. No
 * skills. Still to do: the profiles in monsters.json (rusher, kiter,
 * ambusher, support), skill use, and a sensible autoplay for characters.
 *
 * Contract: `chooseCommand` is deterministic for a given state, always
 * returns a command `applyCommand` accepts, and always ends its turn
 * eventually (so a loop of chooseCommand + applyCommand cannot hang).
 */
import type { Content } from "@dungeonsurge/content";
import { hexDistance, hexKey } from "../hex.ts";
import { attackTargets, reachableHexes } from "../combat/engine.ts";
import { currentUnit, enemiesOf, getUnit, walkDistances } from "../combat/query.ts";
import type { CombatState, Command } from "../combat/types.ts";

const FAR = 1_000;

export function chooseCommand(_content: Content, state: CombatState): Command {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return { type: "endTurn" };

  // 1. Attack the weakest enemy in reach.
  const targets = attackTargets(state)
    .map((id) => getUnit(state, id))
    .sort((a, b) => a.hp - b.hp || (a.id < b.id ? -1 : 1));
  if (targets[0]) return { type: "attack", target: targets[0].id };

  // 2. Still able to act: walk to the reachable hex closest (by walking
  //    distance around walls) to the nearest enemy, if that gets us closer.
  if (state.turn.actionsLeft > 0 && state.turn.movementLeft > 0) {
    const enemies = enemiesOf(state, unit);
    const fields = enemies.map((e) => walkDistances(state, e.position, FAR, { ignoreUnits: true }));
    const toNearestEnemy = (key: string) =>
      Math.min(FAR, ...fields.map((f) => f.get(key)?.cost ?? FAR));

    const here = toNearestEnemy(hexKey(unit.position));
    const best = reachableHexes(state)
      .map((r) => ({ ...r, left: toNearestEnemy(hexKey(r.hex)) }))
      // Stop as soon as the weapon reaches; do not walk into melee with a bow.
      .map((r) => ({ ...r, score: Math.max(r.left, unit.attack.range) }))
      .sort(
        (a, b) =>
          a.score - b.score ||
          a.cost - b.cost ||
          hexDistance(unit.position, a.hex) - hexDistance(unit.position, b.hex) ||
          (hexKey(a.hex) < hexKey(b.hex) ? -1 : 1),
      )[0];
    if (best && best.left < here) return { type: "move", to: best.hex };
  }

  return { type: "endTurn" };
}
