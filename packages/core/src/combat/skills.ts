/**
 * Using active skills: who can be targeted, which hexes are affected, and
 * what happens.
 *
 * BASELINE: `resolveSkill` below is a generic placeholder that reads a few
 * well-known attribute names (damageMultiplier, damage, heal). It makes every
 * skill usable end to end, but ignores what makes each skill special. Replace
 * it with data-driven effects per skill; keep the exported signatures, which
 * the client and the AI call.
 */
import { indexContent, skillAttributes, type Content, type Skill } from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexLine, hexNeighbors, hexesWithin, type Hex } from "../hex.ts";
import { weaponStrike } from "./attack.ts";
import type { Ctx } from "./context.ts";
import { changeMana, dealDamage, heal } from "./effects.ts";
import {
  alliesOf,
  arenaHexes,
  currentUnit,
  enemiesOf,
  hasLineOfSight,
  inArena,
  isBlocked,
  unitAt,
} from "./query.ts";
import type { CombatState, Unit } from "./types.ts";

/** Why the current unit cannot use a skill right now, in words for the player; null if it can. */
export function skillBlocker(content: Content, state: CombatState, skillId: string): string | null {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return "The fight is over.";
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return `Unknown skill "${skillId}".`;
  if (skill.kind !== "active" || !skill.targeting) return `${skill.name} is not an active skill.`;
  if (!unit.loadout.includes(skillId) || (unit.skills[skillId] ?? 0) <= 0) {
    return `${unit.name} has not equipped ${skill.name}.`;
  }
  if (state.turn.actionsLeft <= 0) return `${unit.name} has already acted this turn.`;
  if ((unit.cooldowns[skillId] ?? 0) > 0) {
    return `${skill.name} is ready in ${unit.cooldowns[skillId]} turn(s).`;
  }
  if ((skill.cost?.mana ?? 0) > unit.mana) return `Not enough mana for ${skill.name}.`;
  return null;
}

/** Hexes the current unit may aim a skill at right now. Empty when the skill cannot be used. */
export function skillTargets(content: Content, state: CombatState, skillId: string): Hex[] {
  if (skillBlocker(content, state, skillId) !== null) return [];
  const unit = currentUnit(state) as Unit;
  const targeting = indexContent(content).skills.get(skillId)?.targeting;
  if (!targeting) return [];

  const inReach = (h: Hex) =>
    hexDistance(unit.position, h) <= targeting.range && hasLineOfSight(state, unit.position, h);

  switch (targeting.target) {
    case "self":
      return [unit.position];
    case "enemy":
      return enemiesOf(state, unit)
        .map((u) => u.position)
        .filter(inReach);
    case "ally":
      return alliesOf(state, unit)
        .map((u) => u.position)
        .filter(inReach);
    case "ground":
      return arenaHexes(state).filter((h) => !isBlocked(state, h) && inReach(h));
  }
}

/** Hexes a skill would affect if the current unit aimed it at `target`. For previews and resolution. */
export function skillArea(
  content: Content,
  state: CombatState,
  skillId: string,
  target: Hex,
): Hex[] {
  const unit = currentUnit(state);
  const targeting = indexContent(content).skills.get(skillId)?.targeting;
  if (!unit || !targeting) return [];
  const { shape, size } = targeting.area;
  const valid = (h: Hex) => inArena(state, h) && !isBlocked(state, h);

  switch (shape) {
    case "single":
      return [target];
    case "adjacent":
      return [target, ...hexNeighbors(target).filter(valid)];
    case "radius":
      return hexesWithin(target, size).filter(valid);
    case "line":
    case "cone": // BASELINE: cones are treated as lines until a skill needs one.
      return hexLine(unit.position, target)
        .slice(1, size + 1)
        .filter(valid);
  }
}

/** Uses a skill for the current unit. Returns an error for the player, or null on success. */
export function useSkill(ctx: Ctx, unit: Unit, skillId: string, target: Hex): string | null {
  const blocker = skillBlocker(ctx.content, ctx.state, skillId);
  if (blocker !== null) return blocker;
  const skill = indexContent(ctx.content).skills.get(skillId) as Skill;
  if (!skillTargets(ctx.content, ctx.state, skillId).some((h) => hexEquals(h, target))) {
    return `${skill.name} cannot target that hex.`;
  }

  const area = skillArea(ctx.content, ctx.state, skillId, target);
  if (skill.cost?.mana) changeMana(ctx, unit, -skill.cost.mana);
  if (skill.cooldown) unit.cooldowns[skillId] = skill.cooldown;
  ctx.events.push({ type: "skillUsed", unit: unit.id, skill: skillId, target, area });

  resolveSkill(ctx, unit, skill, target, area);
  return null;
}

/** BASELINE placeholder, see the file comment. */
function resolveSkill(ctx: Ctx, unit: Unit, skill: Skill, target: Hex, area: Hex[]): void {
  const attrs = skillAttributes(ctx.content, skill, unit.skills);
  const { statScale } = ctx.content.rules.combat.damage;

  for (const h of area) {
    const other = unitAt(ctx.state, h);
    if (!other) continue;
    const primary = hexEquals(h, target);

    if (other.team !== unit.team) {
      if (attrs.damageMultiplier !== undefined) {
        const share = primary ? 1 : (attrs.splashRatio ?? 1);
        weaponStrike(ctx, unit, other, { multiplier: attrs.damageMultiplier * share });
      } else if (attrs.damage !== undefined) {
        dealDamage(ctx, other, attrs.damage + (unit.stats.int ?? 0) * statScale, "magic", unit);
      }
    } else if (attrs.heal !== undefined) {
      heal(ctx, other, attrs.heal + (unit.stats.spi ?? 0) * statScale, unit);
    }
  }
}
