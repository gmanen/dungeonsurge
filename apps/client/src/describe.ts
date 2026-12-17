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
  type Item,
  type OnHitApply,
  type Skill,
  type Targeting,
} from "@dungeonsurge/content";
import { actionPoints, count, formatNumber, humanize, percent, signed, titleCase } from "./text.ts";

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

export interface ResourceInfo {
  name: string;
  /** "#rrggbb", or null when the data gives none. */
  color: string | null;
  description: string;
}

/**
 * A job resource (momentum, devotion...) as shown to the player. The name and
 * colour come from `content.resources` when the data has that list; it is read
 * without assuming its shape, and the capitalised id is the fallback.
 */
export function resourceInfo(content: Content, id: string): ResourceInfo {
  const list: unknown = (content as unknown as { resources?: unknown }).resources;
  if (Array.isArray(list)) {
    for (const entry of list as unknown[]) {
      if (typeof entry !== "object" || entry === null) continue;
      const found = entry as Loose;
      if (found.id !== id) continue;
      return {
        name: typeof found.name === "string" && found.name !== "" ? found.name : titleCase(id),
        color:
          typeof found.color === "string" && /^#[0-9a-f]{6}$/i.test(found.color)
            ? found.color
            : null,
        description: typeof found.description === "string" ? found.description : "",
      };
    }
  }
  return { name: titleCase(id), color: null, description: "" };
}

export const resourceName = (content: Content, id: string): string =>
  resourceInfo(content, id).name;

/** "key value, key value" for a shape this client does not know yet. */
export function describeLoose(value: Loose, skip: readonly string[] = []): string {
  return Object.entries(value)
    .filter(([key]) => !skip.includes(key))
    .map(([key, v]) => `${humanize(key)} ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(", ");
}

/**
 * What one basic attack costs when that is not the usual price (D29): a light
 * weapon's 2 action points, a heavy one's 4. Null for a weapon that sets no
 * cost of its own, or the same as `rules.combat.actionPoints.attack`.
 */
export function unusualAttackCost(content: Content, attack: Attack): number | null {
  return attack.ap !== undefined && attack.ap !== content.rules.combat.actionPoints.attack
    ? attack.ap
    : null;
}

export function describeAttack(content: Content, attack: Attack): string {
  const cost = unusualAttackCost(content, attack);
  const price =
    cost === null
      ? ""
      : `, ${actionPoints(cost)} per attack instead of ${content.rules.combat.actionPoints.attack}`;
  return `${attack.damage} damage, range ${attack.range}, scales with ${statName(content, attack.stat)}${price}`;
}

/** A basic attack in a few characters, for a line of facts: "4 (DEX), range 1, 2 AP". */
export function attackFact(content: Content, attack: Attack): string {
  const cost = unusualAttackCost(content, attack);
  return `${attack.damage} (${attack.stat.toUpperCase()}), range ${attack.range}${cost === null ? "" : `, ${cost} AP`}`;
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

export const slotName = (content: Content, id: string): string =>
  indexContent(content).slots.get(id)?.name ?? titleCase(id);

/** What an item base gives, one fact each: its attack, armor, stats and the skills it grants. */
export function itemFacts(content: Content, item: Item): string[] {
  return [
    ...(item.attack ? [describeAttack(content, item.attack)] : []),
    ...(item.armor ? [`${item.armor} armor`] : []),
    ...Object.entries(item.stats ?? {}).map(
      ([stat, value]) => `${signed(value)} ${statName(content, stat)}`,
    ),
    ...(item.grantsSkills ?? []).map((id) => `grants ${skillName(content, id)}`),
  ];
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

/** Action points (D29), mana and cooldown as short facts; empty when the skill has none of them. */
export function describeCost(skill: Skill): string[] {
  const out: string[] = [];
  if (skill.cost?.ap) out.push(actionPoints(skill.cost.ap));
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
