import type { Checker } from "./context.ts";

export const checkRules: Checker = ({ c, err }) => {
  const { elite, combat } = c.rules;
  if (!(
    elite.winsToElite < elite.winsForExtraSkill && elite.winsForExtraSkill < elite.winsToBoss
  )) {
    err("rules.elite: thresholds must increase (elite < extra skill < boss)");
  }
  if (combat.speed.base > combat.speed.max) {
    err("rules.combat.speed: base is above max");
  }
  if (combat.facing.flank > combat.facing.rear) {
    err("rules.combat.facing: the flank starts after the rear");
  }
};
