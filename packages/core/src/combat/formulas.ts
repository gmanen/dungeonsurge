/**
 * Every combat formula in one place. Coefficients come from `rules.combat`
 * (packages/content/data/rules.json), never from constants here.
 *
 * Stat ids (agi, con...) are read from the rules' point of view: the formulas
 * below are what gives each stat its meaning (GDD 6.1, D18).
 */
import type { Attack, Content } from "@dungeonsurge/content";
import { hexDirection, type Hex } from "../hex.ts";

type Stats = Readonly<Record<string, number>>;
type Rules = Pick<Content, "rules">;

const stat = (stats: Stats, id: string): number => stats[id] ?? 0;

export function maxHp(content: Rules, stats: Stats, level: number): number {
  const { hp } = content.rules.combat;
  return Math.max(1, Math.round(hp.base + stat(stats, "con") * hp.perCon + level * hp.perLevel));
}

export function maxMana(content: Rules, stats: Stats): number {
  const { mana } = content.rules.combat;
  return Math.max(
    0,
    Math.round(mana.base + stat(stats, "int") * mana.perInt + stat(stats, "spi") * mana.perSpi),
  );
}

export function manaRegen(content: Rules, stats: Stats): number {
  const { mana } = content.rules.combat;
  return Math.max(0, Math.floor(mana.regenBase + stat(stats, "spi") * mana.regenPerSpi));
}

export function movement(content: Rules, stats: Stats): number {
  const m = content.rules.combat.movement;
  return Math.max(1, Math.min(m.max, Math.floor(m.base + stat(stats, "agi") * m.perAgi)));
}

/** Initiative before the per-round roll. */
export function initiativeBase(content: Rules, stats: Stats): number {
  return stat(stats, "agi") * content.rules.combat.initiative.perAgi;
}

export function hitChance(content: Rules, attacker: Stats, defender: Stats): number {
  const h = content.rules.combat.hit;
  const raw = h.base + (stat(attacker, "dex") - stat(defender, "agi")) * h.perPoint;
  return Math.max(h.min, Math.min(h.max, raw));
}

export function critChance(content: Rules, attacker: Stats): number {
  const c = content.rules.combat.crit;
  return Math.max(0, Math.min(1, c.base + stat(attacker, "dex") * c.perDex));
}

/** Damage of an attack before the target's armor: (attack damage + stat * statScale) * multiplier. */
export function attackDamage(
  content: Rules,
  attack: Attack,
  attacker: Stats,
  multiplier = 1,
): number {
  const { statScale } = content.rules.combat.damage;
  return (attack.damage + stat(attacker, attack.stat) * statScale) * multiplier;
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

/** Where a hit lands on its target: in front, on a flank or in the back. */
export type Arc = "front" | "flank" | "rear";

/**
 * The side of `target` that an attack from the hex `from` comes at, given
 * where the target faces. The thresholds are in `rules.combat.facing`.
 */
export function attackArc(
  content: Rules,
  from: Hex,
  target: { readonly position: Hex; readonly facing: number },
): Arc {
  const { flankFrom, rearFrom } = content.rules.combat.facing;
  const turn = Math.abs(hexDirection(target.position, from) - target.facing) % 6;
  const sixths = Math.min(turn, 6 - turn);
  return sixths >= rearFrom ? "rear" : sixths >= flankFrom ? "flank" : "front";
}
