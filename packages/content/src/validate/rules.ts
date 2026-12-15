import type { Checker } from "./context.ts";

export const checkRules: Checker = ({ c, err, ids }) => {
  const { elite, combat } = c.rules;
  if (!(
    elite.winsToElite < elite.winsForExtraSkill && elite.winsForExtraSkill < elite.winsToBoss
  )) {
    err("rules.elite: thresholds must increase (elite < extra skill < boss)");
  }
  if (!ids.stats.has(combat.unarmed.stat)) {
    err(`rules.combat.unarmed: unknown attack stat "${combat.unarmed.stat}"`);
  }
  if (combat.hit.min > combat.hit.max) err("rules.combat.hit: min is above max");
  if (combat.facing.flankFrom > combat.facing.rearFrom) {
    err("rules.combat.facing: the flank starts after the rear");
  }
};
