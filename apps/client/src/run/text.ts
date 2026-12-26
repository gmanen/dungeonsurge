/**
 * Words for a dungeon run (M2): the clock, items, materials and supplies as
 * the run screens show them. Pure: names, colours and numbers come from the
 * data, nothing here knows an item, a material or a supply by id.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { memberMaxHp, type Heading, type Leg, type RunState } from "@dungeonsurge/core";
import { describeAffixEffect } from "../describe.ts";
import { andList, count, titleCase } from "../text.ts";

/** Dungeon minutes as a clock: 0 -> "0:00", 75 -> "1:15". */
export function clockText(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  const h = Math.floor(whole / 60);
  const m = whole % 60;
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** How a fight in the dungeon can be left (D16), for the fight's hint line. */
export function escapeHint(content: Content): string {
  const { escapeSeconds } = content.rules.run.explore;
  return `To get away, stay out of the monsters' sight for ${count(escapeSeconds, "second")}, or run far away.`;
}

/** What a newcomer's fights teach, one thing each. Later ones say nothing. */
export function fightHint(fight: number, touch: boolean): string {
  const lessons = touch
    ? [
        "Hold a finger on the scene to strike. The third blow in a row is the heaviest.",
        "When the ground lights up, a blow is coming: walk out of it, or tap Dodge.",
        "Tap your skill beside Dodge. It takes a while to be ready again.",
      ]
    : [
        "Hold the left mouse button to strike. The third blow in a row is the heaviest.",
        "When the ground lights up, a blow is coming: walk out of it, or dodge with Space.",
        "Key 1 is your skill. It takes a while to be ready again.",
      ];
  return lessons[fight - 1] ?? "";
}

/** What a newcomer may not think of between two fights: to heal, and to wear what was found. */
export function exploreHint(content: Content, state: RunState): string {
  const leader = state.party[0];
  if (!leader || state.outcome !== null || state.fight) return "";
  const supplies = Object.values(state.supplies).some((left) => left > 0);
  if (supplies && leader.hp < memberMaxHp(content, leader.build) / 2)
    return "You are hurt: there is a draught under Party and pack.";
  return state.pack.items.length > 0 && !state.complete
    ? "What you find can be worn: see Party and pack."
    : "";
}

const HEADINGS: Record<Heading, { name: string; dx: number; dy: number }> = {
  north: { name: "North", dx: 0, dy: -1 },
  east: { name: "East", dx: 1, dy: 0 },
  south: { name: "South", dx: 0, dy: 1 },
  west: { name: "West", dx: -1, dy: 0 },
};

/** The run's shape on the global map (D14): "North 3 rooms, then East 2". */
export function legsText(legs: readonly Leg[]): string {
  if (legs.length === 0) return "No path";
  return legs
    .map((leg, i) => {
      const heading = HEADINGS[leg.heading]?.name ?? titleCase(leg.heading);
      // "North 3 rooms, then East 2": the unit is said once.
      return `${heading} ${i === 0 ? count(leg.rooms, "room") : leg.rooms}`;
    })
    .join(", then ");
}

/**
 * The legs as a polyline on a grid, one unit per room, from the entrance at
 * (0, 0): screen axes (north is -y). For the small drawing on the end screen.
 */
export function legsPolyline(legs: readonly Leg[]): Array<{ x: number; y: number }> {
  const points = [{ x: 0, y: 0 }];
  let x = 0;
  let y = 0;
  for (const leg of legs) {
    const way = HEADINGS[leg.heading];
    if (!way) continue;
    x += way.dx * leg.rooms;
    y += way.dy * leg.rooms;
    points.push({ x, y });
  }
  return points;
}

/** An item of the pack or of a build, as a line says it. */
export interface ItemLabel {
  name: string;
  /** The rarity's name ("Common") and colour, from rarities.json. */
  rarity: string;
  color: string;
  /** The affixes' names, in order. */
  affixes: string[];
  /** One line per affix with what it does: "Sturdy: +2 Constitution". */
  details: string[];
  /** "Iron sword (Common)", "Iron sword (Magic: Sturdy, Keen)". */
  text: string;
}

export function itemLabel(content: Content, instance: ItemInstance): ItemLabel {
  const index = indexContent(content);
  const rarity = index.rarities.get(instance.rarity);
  const rarityName = rarity?.name ?? titleCase(instance.rarity);
  const name = index.items.get(instance.item)?.name ?? titleCase(instance.item);
  const affixes = instance.affixes.map((id) => index.affixes.get(id)?.name ?? titleCase(id));
  const details = instance.affixes.map((id, i) => {
    const affix = index.affixes.get(id);
    const what = affix?.effects.map((e) => describeAffixEffect(content, e)).join(", ") ?? "";
    return what ? `${affixes[i]}: ${what}` : (affixes[i] as string);
  });
  return {
    name,
    rarity: rarityName,
    color: rarity?.color ?? "#ffffff",
    affixes,
    details,
    text:
      affixes.length > 0
        ? `${name} (${rarityName}: ${affixes.join(", ")})`
        : `${name} (${rarityName})`,
  };
}

/** "Iron sword", "Iron sword and Leather cap", "nothing" for none. */
export function itemsText(content: Content, items: readonly ItemInstance[]): string {
  return items.length > 0 ? andList(items.map((item) => itemLabel(content, item).name)) : "nothing";
}

/** Materials by id, as "3 Rat hide and 1 Bone dust" in data order (unknown ids last); "" for none. */
export function materialsText(content: Content, materials: Record<string, number>): string {
  return andList(materialLines(content, materials).map(({ name, count: n }) => `${n} ${name}`));
}

/** Materials as lines for a list, in the order the data lists them. Zero counts are left out. */
export function materialLines(
  content: Content,
  materials: Record<string, number>,
): Array<{ id: string; name: string; count: number }> {
  const order = new Map(content.materials.map((m, i) => [m.id, i]));
  const index = indexContent(content);
  return Object.entries(materials)
    .filter(([, n]) => n > 0)
    .sort(
      ([a], [b]) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || a.localeCompare(b),
    )
    .map(([id, n]) => ({ id, name: index.materials.get(id)?.name ?? titleCase(id), count: n }));
}

/** Supplies by id: "2 Healing draughts"-like lines are awkward with data names, so "Healing draught × 2". */
export function suppliesText(content: Content, supplies: Record<string, number>): string {
  const index = indexContent(content);
  return andList(
    Object.entries(supplies)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => `${index.supplies.get(id)?.name ?? titleCase(id)} × ${n}`),
  );
}

/** "1 room surveyed", "3 rooms surveyed". */
export const surveysText = (n: number): string => `${count(n, "room")} surveyed`;

/** What stands over the party while it rests. */
export function restText(minutes: number): string {
  return `The party rests for ${count(Math.round(minutes), "minute")}`;
}
