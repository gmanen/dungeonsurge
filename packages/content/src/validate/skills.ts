import { statusesApplied, terrainsCreated } from "../combos.ts";
import { jobAncestors } from "../jobs.ts";
import { skillAttributeNames } from "../scaling.ts";
import type { FollowUpEffect, Skill, SkillEffect } from "../schemas/index.ts";
import type { CheckContext, Checker } from "./context.ts";

/** Skill trees: jobs, prerequisites (D10), evolutions (D7); then what skills, resources, statuses and terrains do. */
export const checkSkills: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  const skills = new Map(c.skills.map((s) => [s.id, s]));

  for (const skill of c.skills) {
    const where = `skills.${skill.id}`;
    if (skill.job !== undefined && !ids.jobs.has(skill.job)) {
      err(`${where}: unknown job "${skill.job}"`);
    }
    if (skill.kind === "active" && !skill.targeting) err(`${where}: active skills need targeting`);
    if (skill.kind !== "active" && skill.targeting) {
      err(`${where}: only active skills have targeting`);
    }

    if (skill.innate) {
      if (skill.job === undefined) err(`${where}: innate skills belong to a job`);
      if (skill.kind === "active") err(`${where}: innate skills are passives or reactions`);
      if (skill.maxLevel !== 1) err(`${where}: innate skills have a max level of 1`);
    }

    for (const pre of skill.prerequisites) {
      const req = skills.get(pre.skill);
      if (!req) {
        err(`${where}: unknown prerequisite "${pre.skill}"`);
        continue;
      }
      if (pre.skill === skill.id) err(`${where}: requires itself`);
      if (req.job !== skill.job) {
        err(`${where}: prerequisite "${pre.skill}" is in another job tree (D10)`);
      }
      if (pre.level > req.maxLevel) {
        err(`${where}: requires "${pre.skill}" level ${pre.level} above its max ${req.maxLevel}`);
      }
    }

    if (skill.evolves !== undefined) {
      const base = skills.get(skill.evolves);
      if (!base) {
        err(`${where}: evolves unknown skill "${skill.evolves}"`);
      } else if (skill.job === undefined || base.job === undefined) {
        err(`${where}: evolutions link two job skills`);
      } else if (!jobAncestors(c, skill.job).has(base.job)) {
        err(
          `${where}: evolves "${base.id}" from "${base.job}", which is not an earlier job of "${skill.job}" (D7)`,
        );
      } else if (base.kind !== skill.kind) {
        err(`${where}: an evolution keeps the kind of its base skill`);
      }
    }
  }

  // Prerequisite loops.
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      err(`skills.${id}: prerequisite loop`);
      return;
    }
    visiting.add(id);
    for (const p of skills.get(id)?.prerequisites ?? []) visit(p.skill);
    visiting.delete(id);
    done.add(id);
  };
  for (const s of c.skills) visit(s.id);

  // A skill is evolved at most once (one skill replaces it, D7).
  const evolvedBy = new Map<string, string>();
  for (const s of c.skills) {
    if (!s.evolves) continue;
    const other = evolvedBy.get(s.evolves);
    if (other) err(`skills: "${s.evolves}" is evolved by both "${other}" and "${s.id}"`);
    evolvedBy.set(s.evolves, s.id);
  }

  for (const skill of c.skills) checkSkillRules(ctx, skill);
  checkResources(ctx);
  checkStatuses(ctx);
  checkTerrains(ctx);
};

/** Effect types that apply to units chosen with `to` ("target" when omitted). */
const UNIT_EFFECTS: ReadonlySet<string> = new Set(["strike", "damage", "heal", "status", "push"]);
const unitsOf = (effect: SkillEffect | FollowUpEffect): string | undefined =>
  "to" in effect ? effect.to : undefined;

/** Job resources exist once a passive gives units a pool for them. */
const resourcePools = (c: CheckContext["c"]): Set<string> =>
  new Set(
    c.skills.flatMap((s) =>
      (s.passive ?? []).flatMap((rule) => (rule.type === "resource" ? [rule.resource] : [])),
    ),
  );

/** Effects, requirements, passive rules and reactions: the right ones for the kind, with known references. */
function checkSkillRules({ c, err, ids }: CheckContext, skill: Skill): void {
  const where = `skills.${skill.id}`;
  const attributes = skillAttributeNames(c, skill);
  const pools = resourcePools(c);

  const attr = (what: string, name: string | undefined): void => {
    if (name !== undefined && !attributes.has(name)) {
      err(`${where}: ${what} reads unknown attribute "${name}"`);
    }
  };
  const resource = (what: string, id: string | undefined): void => {
    if (id === undefined) return;
    if (!ids.resources.has(id)) {
      err(`${where}: ${what} uses resource "${id}", which is not in resources.json`);
    } else if (!pools.has(id)) {
      err(`${where}: ${what} uses resource "${id}", which no passive gives a pool to`);
    }
  };
  const stat = (what: string, id: string | undefined): void => {
    if (id !== undefined && !ids.stats.has(id))
      err(`${where}: ${what} scales with unknown stat "${id}"`);
  };

  if (skill.kind === "active" && !skill.effects) err(`${where}: active skills need effects`);
  if (skill.kind !== "active" && skill.effects) err(`${where}: only active skills have effects`);
  if (skill.kind !== "active" && skill.requires) {
    err(`${where}: only active skills have requirements`);
  }
  if (skill.kind !== "passive" && skill.passive) {
    err(`${where}: only passive skills have passive rules`);
  }
  if (skill.kind === "reaction" && !skill.reaction) {
    err(`${where}: reaction skills need a reaction`);
  }
  if (skill.kind !== "reaction" && skill.reaction) {
    err(`${where}: only reaction skills have a reaction`);
  }

  const tag = skill.targeting?.tag;
  if (tag !== undefined && !ids.jobs.has(tag) && !c.monsters.some((m) => m.tags.includes(tag))) {
    err(`${where}: targets the tag "${tag}", which no monster or job carries`);
  }

  const checkEffect = (
    effect: SkillEffect | FollowUpEffect,
    what: string,
    followUp = false,
  ): void => {
    // Inside onHit, "target" is the unit just struck; elsewhere it is whoever stands on the targeted hex.
    const aimsAtTarget =
      UNIT_EFFECTS.has(effect.type) && (unitsOf(effect) ?? "target") === "target";
    if (aimsAtTarget && !followUp && skill.targeting?.target === "ground") {
      err(`${where}: ${what} aims at "target", but the skill targets the ground`);
    }
    switch (effect.type) {
      case "strike":
        for (const name of [effect.multiplier ?? []].flat()) attr(what, name);
        attr(what, effect.flankMultiplier);
        attr(what, effect.limit);
        if ("onHit" in effect) {
          (effect.onHit ?? []).forEach((e, i) => checkEffect(e, `${what}.onHit[${i}]`, true));
        }
        return;
      case "damage":
        attr(what, effect.amount);
        stat(what, effect.scalesWith);
        resource(what, effect.perResource);
        return;
      case "heal":
        attr(what, effect.amount);
        stat(what, effect.scalesWith);
        return;
      case "status":
        if (!ids.statuses.has(effect.status))
          err(`${where}: ${what} applies unknown status "${effect.status}"`);
        attr(what, effect.turns);
        attr(what, effect.potency);
        attr(what, effect.charges);
        return;
      case "terrain":
        if (!ids.terrains.has(effect.terrain))
          err(`${where}: ${what} creates unknown terrain "${effect.terrain}"`);
        attr(what, effect.turns);
        attr(what, effect.potency);
        return;
      case "push":
        attr(what, effect.distance);
        return;
      case "cleanse":
        for (const id of effect.statuses) {
          if (!ids.statuses.has(id)) err(`${where}: ${what} removes unknown status "${id}"`);
        }
        return;
      case "gainResource":
        resource(what, effect.resource);
        attr(what, effect.amount);
        return;
      case "spendResource":
        resource(what, effect.resource);
        return;
      case "dash":
        if (skill.targeting?.target !== "enemy")
          err(`${where}: ${what} needs an enemy target to run to`);
        resource(what, effect.gain?.resource);
        attr(what, effect.gain?.perHex);
        return;
    }
  };
  (skill.effects ?? []).forEach((e, i) => checkEffect(e, `effects[${i}]`));

  for (const requirement of skill.requires ?? []) {
    if (requirement.type === "resource") resource("a requirement", requirement.resource);
  }

  // Costs (D29): every active skill costs action points, and nothing else has a cost.
  if (skill.kind === "active" && !skill.cost) {
    err(`${where}: active skills need a cost in action points`);
  }
  if (skill.kind !== "active" && skill.cost) err(`${where}: only active skills have a cost`);
  const perTurn = c.rules.combat.actionPoints.perTurn;
  if (skill.cost && skill.job !== undefined && skill.cost.ap > perTurn) {
    err(
      `${where}: costs ${skill.cost.ap} action points, more than the ${perTurn} a character has per turn`,
    );
  }

  // Payoffs (D28): what the skill gains when a setup is in place.
  const payoff = skill.payoff;
  if (payoff) {
    if (skill.kind !== "active") err(`${where}: only active skills have a payoff`);
    for (const id of payoff.statuses) {
      if (!ids.statuses.has(id)) err(`${where}: payoff names unknown status "${id}"`);
    }
    attr("payoff", payoff.damage);
    attr("payoff", payoff.refund);
    if (payoff.damage === undefined && !payoff.effects && payoff.refund === undefined) {
      err(`${where}: payoff gives nothing: it needs damage, effects or a refund`);
    }
    // With `on: "target"` the effects land on the unit the payoff held for, like what follows a hit.
    (payoff.effects ?? []).forEach((e, i) =>
      checkEffect(e, `payoff.effects[${i}]`, payoff.on === "target"),
    );
    if (payoff.refund !== undefined && !skill.cooldown) {
      err(
        `${where}: a payoff that gives action points back needs a cooldown, or the skill could be used without end`,
      );
    }
    const targeting = skill.targeting;
    if (
      payoff.on === "target" &&
      targeting?.target === "self" &&
      targeting.area.shape === "single"
    ) {
      err(`${where}: payoff is on the target, but the skill touches nobody except its user`);
    }
  }

  // Triggers (D23): conditions on what an active skill is aimed at.
  if (skill.trigger && skill.kind !== "active") err(`${where}: only active skills have a trigger`);
  const targetKind = skill.targeting?.target;
  (skill.trigger ?? []).forEach((condition, i) => {
    const what = `trigger[${i}]`;
    const aboutTarget = condition.type !== "leaderIsRanged" && condition.type !== "leaderExploits";
    if (aboutTarget && targetKind !== "enemy" && targetKind !== "ally") {
      err(`${where}: ${what} is about the target, but the skill targets no unit`);
    }
    switch (condition.type) {
      case "targetHasStatus":
        for (const id of condition.statuses) {
          if (!ids.statuses.has(id)) err(`${where}: ${what} names unknown status "${id}"`);
        }
        return;
      case "targetHpBelow":
        return attr(what, condition.ratio);
      case "targetOnTerrain":
        for (const id of condition.terrains) {
          if (!ids.terrains.has(id)) err(`${where}: ${what} names unknown terrain "${id}"`);
        }
        return;
      case "targetIsLeader":
        if (targetKind === "enemy") {
          err(`${where}: ${what} can never hold, the skill targets enemies`);
        }
        return;
      case "targetThreatensLeader":
      case "targetIsLeaderFocus":
        if (targetKind === "ally") {
          err(`${where}: ${what} can never hold, the skill targets allies`);
        }
        return;
      case "targetLacksStatus":
        for (const id of condition.statuses) {
          if (!ids.statuses.has(id)) err(`${where}: ${what} names unknown status "${id}"`);
        }
        return;
      case "leaderExploits":
        if (statusesApplied(skill).length === 0 && terrainsCreated(skill).length === 0) {
          err(`${where}: ${what} can never hold, the skill applies no status to exploit`);
        }
        return;
      case "targetAdjacentToLeader":
      case "leaderIsRanged":
        return;
    }
  });

  (skill.passive ?? []).forEach((rule, i) => {
    const what = `passive[${i}]`;
    switch (rule.type) {
      case "maxHp":
        return attr(what, rule.amount);
      case "resource":
        if (!ids.resources.has(rule.resource)) {
          err(
            `${where}: ${what} gives a pool of "${rule.resource}", which is not in resources.json`,
          );
        }
        return attr(what, rule.max);
      case "gainOnMove":
        resource(what, rule.resource);
        return attr(what, rule.perHex);
      case "gainOnHeal":
        resource(what, rule.resource);
        return attr(what, rule.amount);
      case "strikeBonus":
        resource(what, rule.resource);
        return attr(what, rule.perPoint);
      case "flanking":
        attr(what, rule.flank);
        return attr(what, rule.rear);
      case "guardZone":
        attr(what, rule.radius);
        return attr(what, rule.reduction);
      case "terrainPotency":
      case "damageOnTerrain":
        return attr(what, rule.bonus);
    }
  });

  if (skill.reaction?.type === "block") attr("the reaction", skill.reaction.ratio);
  if (skill.reaction?.type === "intercept") attr("the reaction", skill.reaction.range);
  if (skill.reaction?.type === "guard") {
    attr("the reaction", skill.reaction.range);
    attr("the reaction", skill.reaction.share);
    attr("the reaction", skill.reaction.counter);
  }
}

/** A resource nobody can hold is a leftover or a misspelt id. */
function checkResources({ c, err }: CheckContext): void {
  const pools = resourcePools(c);
  for (const resource of c.resources) {
    if (!pools.has(resource.id)) {
      err(`resources.${resource.id}: no passive gives units a pool of it`);
    }
  }
}

function checkStatuses({ c, err, ids }: CheckContext): void {
  const statuses = new Map(c.statuses.map((s) => [s.id, s]));
  for (const status of c.statuses) {
    const where = `statuses.${status.id}`;
    if (new Set(status.flags).size !== (status.flags ?? []).length) {
      err(`${where}: lists a flag twice`);
    }
    for (const rule of status.rules ?? []) {
      if (rule.type !== "coating") continue;
      if (!ids.statuses.has(rule.status))
        err(`${where}: coats with unknown status "${rule.status}"`);
      if (statuses.get(rule.status)?.rules?.some((r) => r.type === "coating")) {
        err(`${where}: coats with "${rule.status}", which is itself a coating`);
      }
    }
  }
}

function checkTerrains({ c, err, ids }: CheckContext): void {
  for (const terrain of c.terrains) {
    const where = `terrains.${terrain.id}`;
    for (const rule of terrain.rules ?? []) {
      if (rule.type === "status" && !ids.statuses.has(rule.status)) {
        err(`${where}: applies unknown status "${rule.status}"`);
      }
    }
    const seen = new Set<string>();
    for (const reaction of terrain.reactions ?? []) {
      if (!ids.terrains.has(reaction.with))
        err(`${where}: reacts with unknown terrain "${reaction.with}"`);
      if (reaction.with === terrain.id) err(`${where}: reacts with itself`);
      if (seen.has(reaction.with)) err(`${where}: reacts with "${reaction.with}" twice`);
      seen.add(reaction.with);
      if (reaction.becomes !== null && !ids.terrains.has(reaction.becomes)) {
        err(`${where}: becomes unknown terrain "${reaction.becomes}"`);
      }
    }
  }
}
