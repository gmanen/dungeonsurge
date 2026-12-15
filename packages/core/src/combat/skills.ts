/**
 * Using active skills: who can be targeted, which hexes are affected, and
 * the checks before a skill resolves. What a skill then does is data: its
 * `effects` in skills.json, applied by `skill-effects.ts`.
 */
import { indexContent, type Content, type Skill } from "@dungeonsurge/content";
import {
  hexDirection,
  hexDistance,
  hexEquals,
  hexLine,
  hexNeighbors,
  hexesWithin,
  type Hex,
} from "../hex.ts";
import type { Ctx } from "./context.ts";
import { changeMana, removeFlagged } from "./effects.ts";
import { dashPath } from "./movement.ts";
import {
  alliesOf,
  arenaHexes,
  canTarget,
  currentUnit,
  enemiesOf,
  hasLineOfSight,
  hasStatusFlag,
  inArena,
  isBlocked,
} from "./query.ts";
import { resolveEffects } from "./skill-effects.ts";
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
  if (hasStatusFlag(unit, "stun")) return `${unit.name} is stunned.`;
  if (state.turn.actionsLeft <= 0) return `${unit.name} has already acted this turn.`;
  if ((unit.cooldowns[skillId] ?? 0) > 0) {
    return `${skill.name} is ready in ${unit.cooldowns[skillId]} turn(s).`;
  }
  if ((skill.cost?.mana ?? 0) > unit.mana) return `Not enough mana for ${skill.name}.`;

  for (const requirement of skill.requires ?? []) {
    switch (requirement.type) {
      case "resource":
        if ((unit.resources[requirement.resource] ?? 0) < 1) {
          return `${skill.name} needs ${resourceName(content, requirement.resource)}.`;
        }
        break;
      case "noEnemyAdjacent":
        if (enemiesOf(state, unit).some((e) => hexDistance(e.position, unit.position) === 1)) {
          return `${unit.name} cannot use ${skill.name} next to an enemy.`;
        }
        break;
    }
  }
  return null;
}

/** What the player calls a job resource: the name of the passive that gives its pool. */
function resourceName(content: Content, resource: string): string {
  const owner = content.skills.find((s) =>
    s.passive?.some((rule) => rule.type === "resource" && rule.resource === resource),
  );
  return owner ? owner.name.toLowerCase() : resource;
}

/** Hexes the current unit may aim a skill at right now. Empty when the skill cannot be used. */
export function skillTargets(content: Content, state: CombatState, skillId: string): Hex[] {
  if (skillBlocker(content, state, skillId) !== null) return [];
  const unit = currentUnit(state) as Unit;
  const skill = indexContent(content).skills.get(skillId);
  const targeting = skill?.targeting;
  if (!skill || !targeting) return [];

  const inReach = (h: Hex) =>
    hexDistance(unit.position, h) <= targeting.range && hasLineOfSight(state, unit.position, h);
  const tagged = (u: Unit) => targeting.tag === undefined || u.tags.includes(targeting.tag);
  const dashes = skill.effects?.some((e) => e.type === "dash") === true;

  switch (targeting.target) {
    case "self":
      return [unit.position];
    case "enemy":
      return enemiesOf(state, unit)
        .filter((u) => tagged(u) && canTarget(state, unit, u))
        .map((u) => u.position)
        .filter((h) => inReach(h) && (!dashes || dashPath(state, unit, h) !== null));
    case "ally":
      return alliesOf(state, unit)
        .filter(tagged)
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
    case "cone": // Cones are treated as lines until a skill needs one.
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
  if (!hexEquals(target, unit.position)) unit.facing = hexDirection(unit.position, target);
  ctx.events.push({ type: "skillUsed", unit: unit.id, skill: skillId, target, area });
  // Acting gives a hidden unit away, before the skill resolves (Hide itself hides again).
  removeFlagged(ctx, unit, "hidden");

  resolveEffects(ctx, unit, skill, target, area);
  return null;
}
