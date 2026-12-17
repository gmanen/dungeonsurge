import type { Checker } from "./context.ts";

export const checkRules: Checker = ({ c, err, ids }) => {
  const { elite, combat, action } = c.rules;
  if (!(
    elite.winsToElite < elite.winsForExtraSkill && elite.winsForExtraSkill < elite.winsToBoss
  )) {
    err("rules.elite: thresholds must increase (elite < extra skill < boss)");
  }
  if (!ids.stats.has(combat.unarmed.stat)) {
    err(`rules.combat.unarmed: unknown attack stat "${combat.unarmed.stat}"`);
  }
  if (combat.hit.min > combat.hit.max) err("rules.combat.hit: min is above max");
  if (combat.actionPoints.attack > combat.actionPoints.perTurn) {
    err("rules.combat.actionPoints: a basic attack costs more than a turn gives");
  }
  if ((combat.unarmed.ap ?? 0) > combat.actionPoints.perTurn) {
    err("rules.combat.unarmed: costs more action points than a turn gives");
  }
  if (combat.facing.flankFrom > combat.facing.rearFrom) {
    err("rules.combat.facing: the flank starts after the rear");
  }
  if (action.secondsPerTurn < action.tickSeconds * 4) {
    err("rules.action: a turn must last at least four simulation steps");
  }
  if (action.dodge.seconds >= action.dodge.cooldown) {
    err("rules.action.dodge: the dodge lasts longer than its cooldown");
  }
};
