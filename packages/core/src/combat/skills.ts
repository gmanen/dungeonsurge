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
import { changeActionPoints, changeMana, removeFlagged } from "./effects.ts";
import { dashPath } from "./movement.ts";
import {
  actionPointsBlocker,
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
import { triggerHolds } from "./triggers.ts";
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
  if ((unit.cooldowns[skillId] ?? 0) > 0) {
    return `${skill.name} is ready in ${unit.cooldowns[skillId]} turn(s).`;
  }
  const points = actionPointsBlocker(
    unit,
    state.turn.actionPoints,
    skill.cost?.ap ?? 0,
    `use ${skill.name}`,
  );
  if (points !== null) return points;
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

/** What the player calls a job resource, inside a sentence. */
function resourceName(content: Content, resource: string): string {
  return indexContent(content).resources.get(resource)?.name.toLowerCase() ?? resource;
}

/**
 * Hexes the current unit may aim a skill at right now. Empty when the skill
 * cannot be used. A skill with a trigger (D23) can only be aimed where its
 * conditions hold.
 */
export function skillTargets(content: Content, state: CombatState, skillId: string): Hex[] {
  return targetsOf(content, state, skillId, true);
}

/** `skillTargets`, with or without the skill's trigger taken into account. */
function targetsOf(
  content: Content,
  state: CombatState,
  skillId: string,
  withTrigger: boolean,
): Hex[] {
  if (skillBlocker(content, state, skillId) !== null) return [];
  const unit = currentUnit(state) as Unit;
  const skill = indexContent(content).skills.get(skillId);
  const targeting = skill?.targeting;
  if (!skill || !targeting) return [];

  const inReach = (h: Hex) =>
    hexDistance(unit.position, h) <= targeting.range && hasLineOfSight(state, unit.position, h);
  const tagged = (u: Unit) => targeting.tag === undefined || u.tags.includes(targeting.tag);
  const dashes = skill.effects?.some((e) => e.type === "dash") === true;

  // A trigger is part of the skill: only the hexes where it holds can be aimed at.
  const triggered = (h: Hex) => !withTrigger || triggerHolds(content, state, unit, skill, h);

  switch (targeting.target) {
    case "self":
      return [unit.position].filter(triggered);
    case "enemy":
      return enemiesOf(state, unit)
        .filter((u) => tagged(u) && canTarget(state, unit, u))
        .map((u) => u.position)
        .filter((h) => inReach(h) && (!dashes || dashPath(state, unit, h) !== null))
        .filter(triggered);
    case "ally":
      return alliesOf(state, unit)
        .filter(tagged)
        .map((u) => u.position)
        .filter(inReach)
        .filter(triggered);
    case "ground":
      return arenaHexes(state)
        .filter((h) => !isBlocked(state, h) && inReach(h))
        .filter(triggered);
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

/**
 * Why the current unit cannot aim `skillId` at `target` right now, in words
 * for the player; null if it can. Assumes `skillBlocker` let the skill through.
 */
export function skillTargetRefusal(
  content: Content,
  state: CombatState,
  skillId: string,
  target: Hex,
): string | null {
  if (skillTargets(content, state, skillId).some((h) => hexEquals(h, target))) return null;
  const skill = indexContent(content).skills.get(skillId) as Skill;
  // In reach, but the skill's trigger does not hold there: its description says when it does.
  const untriggered = targetsOf(content, state, skillId, false);
  if (skill.trigger && untriggered.some((h) => hexEquals(h, target)))
    return `${skill.name} cannot be used on that target now. ${skill.description}`;
  const unit = currentUnit(state);
  const range = skill.targeting?.range;
  if (
    unit &&
    range !== undefined &&
    hexDistance(unit.position, target) <= range &&
    !hasLineOfSight(state, unit.position, target)
  )
    return `${skill.name} needs a clear line: a wall blocks the way to that hex.`;
  return `${skill.name} cannot target that hex.`;
}

/** Uses a skill for the current unit. Returns an error for the player, or null on success. */
export function useSkill(ctx: Ctx, unit: Unit, skillId: string, target: Hex): string | null {
  const blocker = skillBlocker(ctx.content, ctx.state, skillId);
  if (blocker !== null) return blocker;
  const skill = indexContent(ctx.content).skills.get(skillId) as Skill;
  const refusal = skillTargetRefusal(ctx.content, ctx.state, skillId, target);
  if (refusal !== null) return refusal;

  castSkill(ctx, unit, skill, target, skillArea(ctx.content, ctx.state, skillId, target));
  return null;
}

/**
 * Pays for a skill and resolves it on `area`, with no check of its target:
 * for callers that checked already, or that lock an area in advance (the
 * real-time mode's area skills land on the pattern shown, whoever stands there).
 */
export function castSkill(ctx: Ctx, unit: Unit, skill: Skill, target: Hex, area: Hex[]): void {
  const skillId = skill.id;
  if (skill.cost?.ap) changeActionPoints(ctx, unit, -skill.cost.ap);
  if (skill.cost?.mana) changeMana(ctx, unit, -skill.cost.mana);
  if (skill.cooldown) unit.cooldowns[skillId] = skill.cooldown;
  if (!hexEquals(target, unit.position)) unit.facing = hexDirection(unit.position, target);
  ctx.events.push({ type: "skillUsed", unit: unit.id, skill: skillId, target, area });
  // Acting gives a hidden unit away, before the skill resolves (Hide itself hides again).
  removeFlagged(ctx, unit, "hidden");

  resolveEffects(ctx, unit, skill, target, area);
}
