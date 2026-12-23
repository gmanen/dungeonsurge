/** Names and gear from the game data in words, for tooltips and panels. */
import {
  indexContent,
  type AffixEffect,
  type Attack,
  type Content,
  type Item,
  type OnHitApply,
} from "@dungeonsurge/content";
import { count, percent, signed, titleCase } from "./text.ts";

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

export const slotName = (content: Content, id: string): string =>
  indexContent(content).slots.get(id)?.name ?? titleCase(id);

export const seconds = (n: number): string => count(n, "second");
export const hexes = (n: number): string => count(n, "hex", "hexes");

/** A weapon in the data, or what a unit strikes with. */
type PlainAttack = Pick<Attack, "damage" | "stat" | "reach">;

/** "6 damage, scales with Strength", and how much further than usual it reaches. */
export function describeAttack(content: Content, attack: PlainAttack): string {
  const further = attack.reach ? `, ${signed(attack.reach)} reach` : "";
  return `${attack.damage} damage, scales with ${statName(content, attack.stat)}${further}`;
}

/** A plain attack in a few characters, for a line of facts: "6 (Strength)". */
export const attackFact = (content: Content, attack: PlainAttack): string =>
  `${attack.damage} (${statName(content, attack.stat)})`;

/** What an on-hit effect does to its target: "Bleeding for 6 seconds", "push 1 hex". */
export function describeOnHit(content: Content, apply: OnHitApply): string {
  switch (apply.type) {
    case "status":
      return `${statusName(content, apply.status)} for ${seconds(apply.seconds)}`;
    case "push":
      return `push ${hexes(apply.distance)}`;
    case "ground":
      return `${terrainName(content, apply.ground)} for ${seconds(apply.seconds)}`;
  }
}

/** One effect of an affix: "+2 Constitution", "30% on hit: Bleeding for 6 seconds", "+0.6 reach". */
export function describeAffixEffect(content: Content, effect: AffixEffect): string {
  switch (effect.kind) {
    case "stat":
      return `${signed(effect.value)} ${statName(content, effect.stat)}`;
    case "on-hit":
      return `${percent(effect.chance)} on hit: ${describeOnHit(content, effect.apply)}`;
    case "reach":
      return `${signed(effect.value)} reach`;
  }
}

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
