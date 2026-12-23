/**
 * Every combat formula in one place. Coefficients come from `rules.combat`
 * (packages/content/data/rules.json), never from constants here.
 *
 * Stat ids (agi, con...) are read from the rules' point of view: the formulas
 * below are what gives each stat its meaning (GDD 6.1, D18).
 */
import type { Content, Passive } from "@dungeonsurge/content";

type Stats = Readonly<Record<string, number>>;
type Rules = Pick<Content, "rules">;

const stat = (stats: Stats, id: string): number => stats[id] ?? 0;

export function maxHp(
  content: Rules,
  stats: Stats,
  level: number,
  passives: readonly Passive[] = [],
): number {
  const { hp } = content.rules.combat;
  const more = passives.reduce((sum, p) => sum + (p.type === "maxHp" ? p.amount : 0), 0);
  return Math.max(
    1,
    Math.round(hp.base + stat(stats, "con") * hp.perCon + level * hp.perLevel + more),
  );
}

/** Hexes a second the player's character walks. */
export function walkSpeed(content: Rules, stats: Stats): number {
  const { base, perAgi, max } = content.rules.combat.speed;
  return Math.min(max, base + stat(stats, "agi") * perAgi);
}

/** Damage of a blow before the target's armor: (weapon damage + stat * statScale) * power. */
export function attackDamage(
  content: Rules,
  attack: { damage: number; stat: string },
  attacker: Stats,
  power: number,
): number {
  const { statScale } = content.rules.combat.damage;
  return (attack.damage + stat(attacker, attack.stat) * statScale) * power;
}

/** Final damage taken. Armor only reduces "physical" damage. */
export function damageAfterArmor(
  content: Rules,
  amount: number,
  armor: number,
  kind: string,
): number {
  const d = content.rules.combat.damage;
  const reduced = kind === "physical" ? amount - armor * d.armorReduction : amount;
  return Math.max(d.minimum, Math.round(reduced));
}

/** HP a heal of this share of max HP gives; `by`: the stat behind it, if any. */
export const healAmount = (
  content: Rules,
  maxHp: number,
  share: number,
  healer: Stats,
  by?: string,
): number =>
  maxHp *
  share *
  (1 + (by === undefined ? 0 : stat(healer, by) * content.rules.combat.healPerStat));

/** Where a blow lands on its target: in front, on a flank or in the back. */
export type Side = "front" | "flank" | "rear";

/** `turn`: radians between the way the target looks and where the blow comes from. */
export function sideOf(content: Rules, turn: number): Side {
  const { flank, rear } = content.rules.combat.facing;
  const degrees = (turn * 180) / Math.PI;
  return degrees >= rear ? "rear" : degrees >= flank ? "flank" : "front";
}
