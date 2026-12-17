/**
 * When the fight pauses by itself, and why, in a sentence for the banner
 * ("Paused: Goblin Shaman is casting Fire Wave."). Read from one step's
 * events and the fight before and after it. Pure.
 *
 * An enemy's area skill pauses only when it can hurt the party: a war cry
 * that strengthens the enemy's own side shows, but does not stop the fight.
 */
import { allEffects, indexContent, type Content } from "@dungeonsurge/content";
import type { ActionEvent, ActionState, Unit, UnitId } from "@dungeonsurge/core";
import { unitPart } from "../rules.ts";
import { LOW_HEALTH, type AutoPause } from "./settings.ts";

export interface StepSeen {
  events: readonly ActionEvent[];
  before: ActionState;
  after: ActionState;
  /** The last order of the action queue started this step. */
  queueDone: boolean;
}

/** True for a skill that covers more than one hex: what gets a cast time and a painted area. */
export function isAreaSkill(content: Content, skillId: string | undefined): boolean {
  const shape = indexContent(content).skills.get(skillId ?? "")?.targeting?.area.shape;
  return shape !== undefined && shape !== "single";
}

/**
 * True for an area skill that reaches the caster's foes: some effect lands on
 * enemies or on the target, not only on the caster and its allies (a war cry
 * is an area skill, but no threat). Read from the skill's effects (D17).
 */
export function isHarmfulArea(content: Content, skillId: string | undefined): boolean {
  if (!isAreaSkill(content, skillId)) return false;
  const skill = indexContent(content).skills.get(skillId ?? "");
  if (!skill) return false;
  return allEffects(skill).some((effect) => {
    const to = (effect as { to?: string }).to;
    return to !== "self" && to !== "allies";
  });
}

const low = (unit: Unit | undefined): boolean =>
  unit !== undefined && unit.maxHp > 0 && unit.hp / unit.maxHp < LOW_HEALTH;

/** Why the fight should pause after this step, or null. */
export function autoPauseReason(
  content: Content,
  seen: StepSeen,
  on: AutoPause,
  leaderId: UnitId | null,
  name: (id: UnitId) => string,
): string | null {
  const { before, after } = seen;
  if (after.combat.winner !== null) return null;
  const leader = leaderId ? after.combat.units[leaderId] : undefined;

  if (on.leaderLow && leader && !leader.downed) {
    if (low(leader) && !low(before.combat.units[leader.id])) {
      return `Paused: ${name(leader.id)} (you) is below ${LOW_HEALTH * 100}% health.`;
    }
  }
  if (on.allyLow && leader) {
    for (const unit of Object.values(after.combat.units)) {
      if (unit.team !== leader.team || unitPart(unit) !== "companion") continue;
      const was = before.combat.units[unit.id];
      if (unit.downed && was && !was.downed) return `Paused: ${name(unit.id)} is down.`;
      if (!unit.downed && low(unit) && !low(was)) {
        return `Paused: ${name(unit.id)} is below ${LOW_HEALTH * 100}% health.`;
      }
    }
  }
  if (on.enemyArea) {
    for (const event of seen.events) {
      if (event.type !== "castStarted" || event.cast.kind !== "skill") continue;
      const caster = after.combat.units[event.unit];
      if (!caster || (leader && caster.team === leader.team)) continue;
      if (!isHarmfulArea(content, event.cast.skill)) continue;
      const skill = indexContent(content).skills.get(event.cast.skill ?? "");
      return `Paused: ${name(caster.id)} is casting ${skill?.name ?? "a skill"}.`;
    }
  }
  if (on.queueEmpty && seen.queueDone) return "Paused: the action queue has run out.";
  return null;
}
