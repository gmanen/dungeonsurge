/**
 * Game data in words, for tooltips and panels. Everything here reads the data
 * generically: a new stat, status, affix effect or skill attribute shows up
 * without a change in this file.
 */
import {
  indexContent,
  skillAttributes,
  type AffixEffect,
  type Attack,
  type Content,
  type OnHitApply,
  type Skill,
  type Targeting,
} from "@dungeonsurge/content";
import { count, formatNumber, humanize, percent, signed, titleCase } from "./text.ts";

type Loose = Record<string, unknown>;

export const statName = (content: Content, id: string): string =>
  indexContent(content).stats.get(id)?.name ?? titleCase(id);

export const statusName = (content: Content, id: string): string =>
  indexContent(content).statuses.get(id)?.name ?? titleCase(id);

export const terrainName = (content: Content, id: string): string =>
  indexContent(content).terrains.get(id)?.name ?? titleCase(id);

export const skillName = (content: Content, id: string): string =>
  indexContent(content).skills.get(id)?.name ?? titleCase(id);

export const jobName = (content: Content, id: string): string =>
  indexContent(content).jobs.get(id)?.name ?? titleCase(id);

/** Resources (momentum, devotion...) have no entry in the data yet: show the id. */
export const resourceName = (id: string): string => titleCase(id);

/** "key value, key value" for a shape this client does not know yet. */
export function describeLoose(value: Loose, skip: readonly string[] = []): string {
  return Object.entries(value)
    .filter(([key]) => !skip.includes(key))
    .map(([key, v]) => `${humanize(key)} ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(", ");
}

export function describeAttack(content: Content, attack: Attack): string {
  return `${attack.damage} damage, range ${attack.range}, scales with ${statName(content, attack.stat)}`;
}

/** What an on-hit effect does to its target: "Bleeding for 2 turns", "push 1 hex". */
export function describeOnHit(content: Content, apply: OnHitApply): string {
  switch (apply.type) {
    case "status":
      return `${statusName(content, apply.status)} for ${count(apply.turns, "turn")}`;
    case "push":
      return `push ${count(apply.distance, "hex", "hexes")}`;
    case "terrain":
      return `${terrainName(content, apply.terrain)} for ${count(apply.turns, "turn")}`;
    default: {
      const other = apply as Loose;
      return `${humanize(String(other.type))} ${describeLoose(other, ["type"])}`.trim();
    }
  }
}

/** One effect of an affix: "+2 Constitution", "30% on hit: Bleeding for 2 turns", "+1 reach". */
export function describeAffixEffect(content: Content, effect: AffixEffect): string {
  switch (effect.kind) {
    case "stat":
      return `${signed(effect.value)} ${statName(content, effect.stat)}`;
    case "on-hit":
      return `${percent(effect.chance)} on hit: ${describeOnHit(content, effect.apply)}`;
    case "reach":
      return `${signed(effect.value)} reach`;
    default: {
      const other = effect as Loose;
      return `${humanize(String(other.kind))} ${describeLoose(other, ["kind"])}`.trim();
    }
  }
}

/** Who a skill aims at and what it covers: "Enemy, range 4", "Self, radius 2". */
export function describeTargeting(targeting: Targeting): string {
  const parts = [titleCase(targeting.target)];
  if (targeting.range > 0) parts.push(`range ${targeting.range}`);
  if (targeting.area.shape !== "single") {
    const size = targeting.area.size > 0 ? ` ${targeting.area.size}` : "";
    parts.push(`${targeting.area.shape}${size}`);
  }
  return parts.join(", ");
}

/** Mana cost and cooldown as short facts; empty when the skill has neither. */
export function describeCost(skill: Skill): string[] {
  const out: string[] = [];
  if (skill.cost?.mana) out.push(`${skill.cost.mana} mana`);
  if (skill.cooldown) out.push(`cooldown ${count(skill.cooldown, "turn")}`);
  return out;
}

/** A skill's level-scaled numbers at the levels a unit knows: "Damage 20 · Burning turns 2". */
export function describeAttributes(
  content: Content,
  skill: Skill,
  levels: Readonly<Record<string, number>>,
): string {
  return Object.entries(skillAttributes(content, skill, levels))
    .map(([key, value]) => `${titleCase(humanize(key))} ${formatNumber(value)}`)
    .join(" · ");
}
