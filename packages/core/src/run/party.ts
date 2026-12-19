/** The party during a run: max HP, healing, XP and levels. */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { buildUnitSpec } from "../character/build.ts";
import { maxHp } from "../combat/formulas.ts";
import { passiveMaxHp } from "../combat/passives.ts";
import type { Vec } from "../action/types.ts";
import type { RunMember } from "./types.ts";

/** A party member's max HP with its current build: the same number the fight starts it with. */
export function memberMaxHp(content: Content, build: CharacterBuild): number {
  const spec = buildUnitSpec(content, build);
  return maxHp(content, spec.stats, spec.level) + passiveMaxHp(content, spec);
}

/** HP a share of max HP gives back (at least 1). */
export const shareOf = (max: number, share: number): number => Math.max(1, Math.ceil(max * share));

/** A new member of the party: full HP, nothing earned yet. */
export function newMember(
  content: Content,
  build: CharacterBuild,
  pos: Vec = { x: 0, y: 0 },
): RunMember {
  return {
    build,
    hp: memberMaxHp(content, build),
    downed: false,
    injuries: [],
    xp: 0,
    pos,
    angle: 0,
  };
}

/** XP needed to go from `level` to the next (rules.run.xpToLevel). */
export const xpToNext = (content: Content, level: number): number =>
  content.rules.run.xpToLevel.base + content.rules.run.xpToLevel.perLevel * level;

/** The level a character reaches from `level` with `xp` earned, and the XP left over. */
export function levelWith(
  content: Content,
  level: number,
  xp: number,
): { level: number; rest: number } {
  let rest = xp;
  let at = level;
  while (rest >= xpToNext(content, at)) {
    rest -= xpToNext(content, at);
    at++;
  }
  return { level: at, rest };
}

/** XP a defeated monster gives: its level times `xpPerMonsterLevel`, an elite `eliteXpFactor` times more. */
export const monsterXp = (content: Content, level: number, elite: boolean): number =>
  level * content.rules.run.xpPerMonsterLevel * (elite ? content.rules.run.eliteXpFactor : 1);
