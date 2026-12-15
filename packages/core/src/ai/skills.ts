/**
 * How the AI reads a skill. It never looks at skill ids: it only knows what
 * the data says about a skill, the same way a different combat client would
 * (D17): who it is aimed at, how far, which area, its cooldown and cost, and
 * its level-scaled attributes.
 *
 * Attribute names are read by convention, not one by one:
 *
 * - `heal`                     restores HP
 * - `damage`                   a flat hit that ignores armor
 * - `damageMultiplier`         a weapon strike with that multiplier
 * - `damagePer<Resource>`      flat damage per point of a job resource the user
 *   `healPer<Resource>`        holds (`...PerTurn` is an amount over time instead)
 * - any other `...Multiplier`  a weapon strike that is stronger when a
 *                              condition is met; the AI assumes "not from the front"
 * - `...Ratio`                 the share that targets other than the first one take
 * - `...Bonus`                 makes whoever receives it better: a buff
 *
 * Anything else is an effect the AI cannot name: it is treated as bad for
 * enemies (control) or good for allies (a buff), depending on the target.
 */
import {
  indexContent,
  skillAttributes,
  type Content,
  type Skill,
  type Targeting,
} from "@dungeonsurge/content";
import type { Unit } from "../combat/types.ts";

export type SkillUse =
  /** Hurts the enemies in its area. */
  | "damage"
  /** Does something else to enemies: roots, taunts, slows... */
  | "control"
  /** Restores HP to the allies in its area. */
  | "heal"
  /** Makes the allies in its area better for a while. */
  | "buff"
  /** Only affects its user: a stance, a coating, hiding... */
  | "prepare";

export interface SkillRead {
  readonly id: string;
  readonly skill: Skill;
  readonly targeting: Targeting;
  readonly use: SkillUse;
  readonly cooldown: number;
  readonly mana: number;
  /** True when the area can cover more than one hex. */
  readonly wide: boolean;
  /** How far from the aimed hex the area can stretch, in hexes. */
  readonly spread: number;
  /** HP restored per target, before the user's stats. 0 when it does not heal. */
  readonly heal: number;
  /** Flat damage per target, before the user's stats. */
  readonly flatDamage: number;
  /** Weapon damage multiplier, or null when the skill is not a weapon strike. */
  readonly strike: number | null;
  /** Extra multiplier of a strike when its condition is met. 1 when there is none. */
  readonly conditional: number;
  /** Share of the damage that targets other than the aimed one take. */
  readonly share: number;
}

/** `damagePerDevotion` with prefix "damage" names the resource "devotion". */
const resourceOf = (attribute: string, prefix: string): string | null => {
  if (!attribute.startsWith(`${prefix}Per`) || attribute.length <= prefix.length + 3) return null;
  const name = attribute.slice(prefix.length + 3);
  return name.charAt(0).toLowerCase() + name.slice(1);
};

/** What one point of the named thing is worth to this unit right now. */
const held = (unit: Unit, resource: string): number =>
  resource === "turn" ? 1 : (unit.resources[resource] ?? 0);

/** Attributes by content, then by skill and the levels they depend on: they never change during a fight. */
const attributeCache = new WeakMap<Content, Map<string, Record<string, number>>>();

function attributesOf(content: Content, skill: Skill, unit: Unit): Record<string, number> {
  let byKey = attributeCache.get(content);
  if (!byKey) attributeCache.set(content, (byKey = new Map()));
  // A skill's attributes depend on its own level and on the levels of what it evolves (D10).
  const skills = indexContent(content).skills;
  let key = "";
  for (let s: Skill | undefined = skill, depth = 0; s && depth < 8; depth++) {
    key += `${s.id}:${unit.skills[s.id] ?? 0};`;
    s = s.evolves === undefined ? undefined : skills.get(s.evolves);
  }
  let attrs = byKey.get(key);
  if (!attrs) byKey.set(key, (attrs = skillAttributes(content, skill, unit.skills)));
  return attrs;
}

/** The skill as the AI understands it for this unit, or null if it is not an active skill the unit knows. */
export function readSkill(content: Content, unit: Unit, skillId: string): SkillRead | null {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill || skill.kind !== "active" || !skill.targeting) return null;
  if ((unit.skills[skillId] ?? 0) <= 0) return null;
  const attrs = attributesOf(content, skill, unit);
  const targeting = skill.targeting;

  let heal = 0;
  let flatDamage = 0;
  let strike: number | null = null;
  let conditional = 1;
  let share = 1;
  let helps = false;
  for (const [name, value] of Object.entries(attrs)) {
    const healResource = resourceOf(name, "heal");
    const damageResource = resourceOf(name, "damage");
    if (healResource !== null) heal += value * held(unit, healResource);
    else if (damageResource !== null) flatDamage += value * held(unit, damageResource);
    else if (name === "heal") heal += value;
    else if (name === "damage") flatDamage += value;
    else if (name === "damageMultiplier") strike = value;
    else if (name.endsWith("Multiplier")) conditional = Math.max(conditional, value);
    else if (name.endsWith("Ratio")) share = Math.min(share, value);
    else if (name.endsWith("Bonus")) helps = true;
  }
  if (strike === null && conditional > 1) strike = 1;
  const hurts = flatDamage > 0 || strike !== null;
  const names = Object.keys(attrs);
  // A skill that could hurt but would do nothing right now (no resource to spend) still counts as damage.
  const couldHurt = hurts || names.some((n) => resourceOf(n, "damage") !== null);
  const couldHeal = heal > 0 || names.some((n) => n === "heal" || resourceOf(n, "heal") !== null);

  const wide = targeting.area.shape !== "single";
  const spread = !wide ? 0 : Math.max(1, targeting.area.size);

  let use: SkillUse;
  switch (targeting.target) {
    case "enemy":
      use = couldHurt ? "damage" : "control";
      break;
    case "ally":
      use = couldHeal ? "heal" : "buff";
      break;
    case "ground":
      use = couldHurt ? "damage" : couldHeal ? "heal" : helps ? "buff" : "control";
      break;
    case "self":
      if (!wide) use = couldHeal ? "heal" : "prepare";
      else use = couldHurt ? "damage" : couldHeal ? "heal" : helps ? "buff" : "control";
      break;
  }

  return {
    id: skill.id,
    skill,
    targeting,
    use,
    cooldown: skill.cooldown ?? 0,
    mana: skill.cost?.mana ?? 0,
    wide,
    spread,
    heal,
    flatDamage,
    strike,
    conditional,
    share,
  };
}

/** Every active skill in the unit's loadout, in loadout order. */
export function readLoadout(content: Content, unit: Unit): SkillRead[] {
  const out: SkillRead[] = [];
  for (const id of unit.loadout) {
    const read = readSkill(content, unit, id);
    if (read) out.push(read);
  }
  return out;
}

/** True when the skill is aimed at the user's own side. */
export const isHelpful = (read: SkillRead): boolean =>
  read.use === "heal" || read.use === "buff" || read.use === "prepare";
