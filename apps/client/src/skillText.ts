/**
 * Skills in words, from the numbers the rules core works out (`skillSummary`):
 * what the tooltip says is what the engine does. Like `describe.ts`, this reads
 * the data generically; an effect or rule added later still gets a line.
 */
import {
  indexContent,
  skillAttributes,
  statusesCaused,
  type Content,
  type PassiveRule,
  type ReactionRule,
  type TriggerCondition,
} from "@dungeonsurge/content";
import {
  skillSummary,
  type EffectSummary,
  type PayoffSummary,
  type SkillUser,
} from "@dungeonsurge/core";
import {
  describeAttributes,
  describeCost,
  describeLoose,
  describeTargeting,
  resourceName,
  statusName,
  terrainName,
} from "./describe.ts";
import {
  actionPoints,
  andList,
  count,
  formatNumber,
  humanize,
  orList,
  percent,
  possessive,
  withArticle,
} from "./text.ts";

type Loose = Record<string, unknown>;
type Attributes = Readonly<Record<string, number>>;

/** Who an effect applies to, in words. */
const WHO: Record<string, string> = {
  target: "the target",
  self: "the user",
  enemies: "enemies in the area",
  allies: "allies in the area",
  otherEnemies: "the other enemies in the area",
};
const who = (to: string): string => WHO[to] ?? humanize(to);

const signedPercent = (ratio: number): string =>
  `${ratio < 0 ? "-" : "+"}${formatNumber(Math.abs(ratio) * 100)}%`;
const signedNumber = (n: number): string => `${n < 0 ? "-" : "+"}${formatNumber(Math.abs(n))}`;
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** What a status does at a potency, from its rules in the data: "+16% damage dealt". */
export function describeStatusRules(content: Content, statusId: string, potency: number): string[] {
  const status = indexContent(content).statuses.get(statusId);
  return (status?.rules ?? []).map((rule) => {
    switch (rule.type) {
      case "damageOverTime":
        return `${formatNumber(potency)} ${rule.kind} damage per turn`;
      case "movement":
        return `${signedNumber(potency * rule.perPotency)} movement`;
      case "damageDealt":
        return `${signedPercent(potency * rule.perPotency)} damage dealt`;
      case "damageTaken":
        return `${signedPercent(potency * rule.perPotency)} damage taken`;
      case "hitChance":
        return `${signedPercent(potency * rule.perPotency)} hit chance`;
      case "actionPoints": {
        const change = Math.round(potency * rule.perPotency);
        return `${signedNumber(change)} action ${Math.abs(change) === 1 ? "point" : "points"} per turn`;
      }
      case "coating": {
        const inner = describeStatusRules(content, rule.status, potency);
        const detail = inner.length > 0 ? `: ${inner.join(", ")}` : "";
        return `weapon hits apply ${statusName(content, rule.status)} for ${count(rule.turns, "turn")}${detail}`;
      }
      default: {
        const other = rule as Loose;
        return `${humanize(String(other.type))} ${describeLoose(other, ["type"])}`.trim();
      }
    }
  });
}

/** What standing on a terrain does at a potency: "3 magic damage". */
function describeTerrainRules(content: Content, terrainId: string, potency: number): string[] {
  const terrain = indexContent(content).terrains.get(terrainId);
  const out: string[] = [];
  for (const rule of terrain?.rules ?? []) {
    if (rule.type === "damage") out.push(`${formatNumber(potency)} ${rule.kind} damage`);
    else if (rule.type === "status") {
      out.push(`${statusName(content, rule.status)} for ${count(rule.turns, "turn")}`);
    }
  }
  if (terrain?.moveCost !== undefined && terrain.moveCost !== 1) {
    out.push(`${terrain.moveCost} movement to enter`);
  }
  return out;
}

const bracket = (parts: readonly string[]): string =>
  parts.length > 0 ? ` (${parts.join(", ")})` : "";

/** One effect of an active skill as sentences, with the numbers worked out for the unit. */
export function describeEffect(content: Content, effect: EffectSummary): string[] {
  switch (effect.type) {
    case "strike": {
      const parts = [
        `${percent(effect.multiplier)} weapon damage (${formatNumber(effect.damage)} before armor)`,
      ];
      if (effect.flankMultiplier !== undefined) {
        parts.push(`×${formatNumber(effect.flankMultiplier)} from a flank or from behind`);
      }
      if (effect.limit !== undefined) parts.push(`at most ${count(effect.limit, "target")}`);
      if (effect.splash) parts.push("cannot miss or crit");
      return [
        `Strikes ${who(effect.to)}: ${parts.join(", ")}.`,
        ...effect.onHit.flatMap((follow) =>
          describeEffect(content, follow).map((line) => `On a hit: ${lowerFirst(line)}`),
        ),
      ];
    }
    case "damage": {
      const to = who(effect.to);
      if (effect.perResource) {
        const resource = resourceName(content, effect.perResource.resource).toLowerCase();
        return [
          `${formatNumber(effect.perResource.perPoint)} ${effect.kind} damage to ${to} per point of ${resource} held (${formatNumber(effect.amount)} right now).`,
        ];
      }
      return [`${formatNumber(effect.amount)} ${effect.kind} damage to ${to}.`];
    }
    case "heal":
      return [`Heals ${who(effect.to)} for ${formatNumber(effect.amount)}.`];
    case "status": {
      const rules = bracket(describeStatusRules(content, effect.status, effect.potency));
      const charges = effect.charges !== undefined ? `, ${count(effect.charges, "charge")}` : "";
      return [
        `${statusName(content, effect.status)}${rules} on ${who(effect.to)} for ${count(effect.turns, "turn")}${charges}.`,
      ];
    }
    case "terrain": {
      const rules = bracket(describeTerrainRules(content, effect.terrain, effect.potency));
      const where = effect.at === "area" ? "the whole area" : "the targeted hex";
      return [
        `${terrainName(content, effect.terrain)}${rules} on ${where} for ${count(effect.turns, "round")}.`,
      ];
    }
    case "push":
      return [`Pushes ${who(effect.to)} ${count(effect.distance, "hex", "hexes")} away.`];
    case "cleanse":
      return [
        `Removes ${effect.statuses.map((id) => statusName(content, id)).join(", ")} from ${who(effect.to)}.`,
      ];
    case "gainResource":
      return [
        `Gains ${formatNumber(effect.amount)} ${resourceName(content, effect.resource).toLowerCase()}.`,
      ];
    case "spendResource":
      return [`Spends all ${resourceName(content, effect.resource).toLowerCase()}.`];
    case "dash": {
      const gain = effect.gain
        ? `, gaining ${formatNumber(effect.gain.perHex)} ${resourceName(content, effect.gain.resource).toLowerCase()} per hex`
        : "";
      return [`Runs in a straight line to the target${gain}.`];
    }
    default: {
      const other = effect as Loose;
      return [`${humanize(String(other.type))} ${describeLoose(other, ["type"])}`.trim()];
    }
  }
}

/** What a passive rule does at the unit's levels. */
export function describePassiveRule(
  content: Content,
  rule: PassiveRule,
  attributes: Attributes,
): string {
  const value = (name: string): number => attributes[name] ?? 0;
  const resource = (id: string): string => resourceName(content, id).toLowerCase();
  switch (rule.type) {
    case "maxHp":
      return `${signedNumber(value(rule.amount))} max HP.`;
    case "resource":
      return `Holds up to ${formatNumber(value(rule.max))} ${resource(rule.resource)}.`;
    case "gainOnMove":
      return `${signedNumber(value(rule.perHex))} ${resource(rule.resource)} per hex walked.`;
    case "gainOnHeal":
      return `${signedNumber(value(rule.amount))} ${resource(rule.resource)} per heal that restores HP.`;
    case "strikeBonus":
      return `A weapon hit spends all ${resource(rule.resource)}: ${signedPercent(value(rule.perPoint))} damage per point.`;
    case "flanking":
      return `Weapon strikes: ${signedPercent(value(rule.flank))} damage from a flank, ${signedPercent(value(rule.rear))} from behind.`;
    case "guardZone":
      return `Allies within ${count(value(rule.radius), "hex", "hexes")} take ${percent(value(rule.reduction))} less damage from weapon strikes.`;
    case "terrainPotency":
      return `Terrain this unit creates is ${percent(value(rule.bonus))} stronger.`;
    case "damageOnTerrain":
      return `${signedPercent(value(rule.bonus))} skill damage against units on temporary terrain.`;
    default: {
      const other = rule as Loose;
      return `${humanize(String(other.type))} ${describeLoose(other, ["type"])}`.trim();
    }
  }
}

/**
 * When and how a reaction fires at the unit's levels. `leader` is how to name
 * the player's own character: "the leader", or its name in a fight.
 */
export function describeReactionRule(
  rule: ReactionRule,
  attributes: Attributes,
  leader = "the leader",
): string {
  const value = (name: string): number => attributes[name] ?? 0;
  switch (rule.type) {
    case "block":
      return `Blocks ${percent(value(rule.ratio))} of a weapon hit that comes from the front.`;
    case "guard":
      return `When an ally within ${count(value(rule.range), "hex", "hexes")} is hit by a weapon: takes ${percent(value(rule.share))} of the damage, then strikes back at ${percent(value(rule.counter))} weapon damage.`;
    case "intercept":
      return `When an enemy aims a weapon strike at ${leader}, ${leader} has no block ready and this unit is within ${count(value(rule.range), "hex", "hexes")}: rushes to ${leader}'s side and takes the strike instead.`;
    default: {
      const other = rule as Loose;
      return `${humanize(String(other.type))} ${describeLoose(other, ["type"])}`.trim();
    }
  }
}

// --- triggers (D23) ---------------------------------------------------------------

/** How a trigger names who it is about. */
export interface TriggerWords {
  /** The unit the skill is aimed at: "an enemy" in a rule, "it" in the log of a fight. */
  target: string;
  /** The player's own character: "the leader" in a rule, its name in a fight. */
  leader: string;
  /** Leave out what a number in brackets would add: for the log, where the rule was read before. */
  brief?: boolean;
  /**
   * What the target is seen to carry or stand on, in a fight: of several
   * statuses or terrains a condition accepts, only those are named.
   */
  seen?: { statuses?: readonly string[]; terrain?: string | undefined };
  /**
   * The statuses the skill leads to (`statusesCaused`): what the leader has
   * to have a payoff on for `leaderExploits` to hold (D28).
   */
  setup?: readonly string[];
  /** In a fight: the names of the leader's loadout skills that pay off on them. */
  exploiters?: readonly string[];
}

/** Who a skill is aimed at, as the subject of its trigger. */
const TARGET_NOUNS: Record<string, string> = {
  enemy: "an enemy",
  ally: "an ally",
  self: "the user",
  ground: "the unit on the targeted hex",
};

/**
 * A trigger as one clause, from its conditions in the data: "an enemy is Weak
 * and stands next to the leader". Every condition has to hold, hence "and".
 * A condition of a type added later still gets words, from its name.
 */
export function describeTrigger(
  content: Content,
  conditions: readonly TriggerCondition[],
  attributes: Attributes,
  words: TriggerWords,
): string {
  const value = (name: string): number => attributes[name] ?? 0;
  const { leader } = words;
  /** Of the ids a condition accepts, the ones seen on the target; all of them when none is known. */
  const among = (
    ids: readonly string[],
    seen: readonly string[] | undefined,
  ): readonly string[] => {
    const held = seen ? ids.filter((id) => seen.includes(id)) : [];
    return held.length > 0 ? held : ids;
  };

  // The conditions about the target share one subject; the others are clauses of their own.
  const aimedAtLeader = conditions.some((c) => c.type === "targetIsLeader");
  const about: string[] = [];
  const besides: string[] = [];
  /** "Is not already Marked": goes without saying in the log, unless it is all there is to say. */
  const lacks: string[] = [];
  for (const condition of conditions) {
    switch (condition.type) {
      case "targetIsLeader":
        break;
      case "targetHasStatus": {
        const ids = among(condition.statuses, words.seen?.statuses);
        about.push(`is ${orList(ids.map((id) => statusName(content, id)))}`);
        break;
      }
      case "targetHpBelow":
        about.push(`is below ${percent(value(condition.ratio))} HP`);
        break;
      case "targetAdjacentToLeader":
        about.push(`stands next to ${leader}`);
        break;
      case "targetThreatensLeader": {
        const reach = condition.minReach ?? 1;
        const ranged = reach > 1 && !words.brief ? ` (a reach of ${reach} or more)` : "";
        about.push(`has ${leader} in reach of its basic attack${ranged}`);
        break;
      }
      case "targetIsLeaderFocus":
        about.push(`is the one ${leader} attacked last`);
        break;
      case "targetOnTerrain": {
        const seen = words.seen?.terrain === undefined ? undefined : [words.seen.terrain];
        const ids = among(condition.terrains, seen);
        about.push(`stands on ${orList(ids.map((id) => terrainName(content, id)))}`);
        break;
      }
      case "leaderIsRanged": {
        const reach = content.rules.companions.rangedReach;
        const how = words.brief ? "" : ` (a basic attack that reaches ${reach} hexes or more)`;
        besides.push(`${leader} fights at range${how}`);
        break;
      }
      case "targetLacksStatus": {
        const clause = `is not already ${orList(condition.statuses.map((id) => statusName(content, id)))}`;
        (words.brief ? lacks : about).push(clause);
        break;
      }
      case "leaderExploits": {
        // D28: a setup the leader's loadout has a payoff on. Named when the skill is known.
        const setup = words.setup ?? [];
        const on = setup.length > 0 ? orList(setup.map((id) => statusName(content, id))) : "it";
        const skills = words.exploiters ?? [];
        besides.push(
          skills.length > 0
            ? `${possessive(leader)} ${andList(skills)} ${skills.length === 1 ? "pays" : "pay"} off on ${on}`
            : setup.length > 0
              ? `${leader} has a skill that pays off on ${on}`
              : `${leader} can exploit it`,
        );
        break;
      }
      default: {
        const other = condition as Loose;
        const details = Object.entries(other)
          .filter(([key]) => key !== "type")
          .map(([key, v]) => {
            const shown =
              typeof v === "string" && v in attributes
                ? formatNumber(value(v))
                : Array.isArray(v)
                  ? v.join(", ")
                  : typeof v === "object"
                    ? JSON.stringify(v)
                    : String(v);
            return `${humanize(key)} ${shown}`;
          });
        besides.push(`${humanize(String(other.type))}${bracket(details)}`);
      }
    }
  }

  if (about.length === 0 && besides.length === 0) about.push(...lacks);
  const subject = aimedAtLeader ? leader : words.target;
  const clauses = [
    ...(about.length > 0
      ? [`${subject} ${about.join(" and ")}`]
      : aimedAtLeader
        ? [`the target is ${leader}`]
        : []),
    ...besides,
  ];
  return clauses.join(" and ");
}

/**
 * The trigger of a skill as a unit knows it, as a clause: "an enemy is below
 * 50% HP". Null for a skill without a trigger. Numbers are the skill's
 * attributes at the unit's levels.
 */
export function triggerText(
  content: Content,
  user: SkillUser,
  skillId: string,
  words: Partial<TriggerWords> = {},
): string | null {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill?.trigger) return null;
  const target = skill.targeting?.target ?? "";
  return describeTrigger(content, skill.trigger, skillAttributes(content, skill, user.skills), {
    target: TARGET_NOUNS[target] ?? "the target",
    leader: "the leader",
    setup: statusesCaused(content, skill),
    ...words,
  });
}

// --- payoffs (D28) ----------------------------------------------------------------

/** What a payoff adds in numbers, as short phrases: "+50% damage", "1 action point back". */
export function payoffGains(payoff: PayoffSummary): string[] {
  return [
    ...(payoff.damage !== 1 ? [`${signedPercent(payoff.damage - 1)} damage`] : []),
    ...(payoff.refund > 0 ? [`${actionPoints(payoff.refund)} back`] : []),
  ];
}

/** The extra effects of a payoff, one sentence each: "Stunned on the target for 1 turn." */
const payoffEffects = (content: Content, payoff: PayoffSummary): string[] =>
  payoff.effects.flatMap((effect) => describeEffect(content, effect));

/**
 * A skill's payoff for a unit as one line, from the data: "Payoff: against a
 * Marked or Weak enemy, +50% damage and 1 action point back. Uses the status
 * up." Null for a skill without a payoff.
 */
export function payoffText(content: Content, user: SkillUser, skillId: string): string | null {
  const skill = indexContent(content).skills.get(skillId);
  const payoff = skillSummary(content, user, skillId)?.payoff;
  if (!skill || !payoff) return null;

  const names = orList(payoff.statuses.map((id) => statusName(content, id)));
  const aim = skill.targeting?.target;
  const where =
    payoff.on === "self"
      ? `while the user is ${names}`
      : aim === "ally"
        ? `on ${withArticle(names)} ally`
        : `against ${withArticle(names)} ${aim === "enemy" ? "enemy" : "target"}`;

  const gains = payoffGains(payoff);
  const parts = gains.length > 0 ? [`Payoff: ${where}, ${andList(gains)}.`] : [];
  for (const line of payoffEffects(content, payoff)) {
    parts.push(
      parts.length === 0 ? `Payoff: ${where}: ${lowerFirst(line)}` : `Also: ${lowerFirst(line)}`,
    );
  }
  if (parts.length === 0) parts.push(`Payoff: ${where}.`);
  if (payoff.consumes) parts.push("Uses the status up.");
  return parts.join(" ");
}

/**
 * What a payoff gives right now, for the prompt while aiming: "Pays off on
 * Weak: +50% damage, 1 action point back, uses it up." `held` are the
 * statuses it holds on (`payoffStatusesHeld`); `where` goes after their
 * names (" (ringed)": how the arena marks who carries them).
 */
export function payoffHint(
  content: Content,
  payoff: PayoffSummary,
  held: readonly string[],
  where = "",
): string {
  const gives = [
    ...payoffGains(payoff),
    ...payoffEffects(content, payoff).map((line) => lowerFirst(line).replace(/\.$/, "")),
    ...(payoff.consumes ? [held.length > 1 ? "uses them up" : "uses it up"] : []),
  ];
  const on = andList(held.map((id) => statusName(content, id)));
  return `Pays off on ${on}${where}${gives.length > 0 ? `: ${gives.join(", ")}` : ""}.`;
}

/** A companion's rule in full (D23): when it applies, and what the companion then does. */
export interface RuleText {
  /** "When an enemy is Weak." For a skill without a trigger: "Whenever it can." */
  when: string;
  /** Targeting and cost, then each effect with its numbers: `skillFacts` without the trigger. */
  then: string[];
}

export function ruleText(
  content: Content,
  user: SkillUser,
  skillId: string,
  words: Partial<TriggerWords> = {},
): RuleText {
  const trigger = triggerText(content, user, skillId, words);
  return {
    when: trigger === null ? "Whenever it can." : `When ${trigger}.`,
    then: actionFacts(content, user, skillId),
  };
}

/**
 * What a companion does when none of its rules applies (GDD 6.2), after the
 * numbers in `rules.companions`. `leader` is how to name the player's character.
 */
export function fallbackRule(content: Content, leader = "the leader"): string {
  const near = count(content.rules.companions.followDistance, "hex", "hexes");
  return `Otherwise: stays within ${near} of ${leader} and attacks the enemy ${leader} attacked last.`;
}

/**
 * A reaction as the rule it is, with the unit's numbers: "When ... : ...".
 * Null for a skill that is not a reaction.
 */
export function reactionText(
  content: Content,
  user: SkillUser,
  skillId: string,
  leader = "the leader",
): string | null {
  const skill = indexContent(content).skills.get(skillId);
  const summary = skillSummary(content, user, skillId);
  if (!skill?.reaction || !summary) return null;
  return describeReactionRule(skill.reaction, summary.attributes, leader);
}

/**
 * What a skill does for a unit, one fact per line, without its description:
 * for a skill with a trigger, when it may be used at all; then targeting and
 * cost (action points, mana, cooldown), each effect (active), rule (passive)
 * or trigger (reaction) with its numbers at the unit's levels, and its payoff.
 */
export function skillFacts(content: Content, user: SkillUser, skillId: string): string[] {
  const trigger = triggerText(content, user, skillId);
  return [
    ...(trigger === null ? [] : [`Only when ${trigger}.`]),
    ...actionFacts(content, user, skillId),
  ];
}

/** `skillFacts` without the trigger. */
function actionFacts(content: Content, user: SkillUser, skillId: string): string[] {
  const skill = indexContent(content).skills.get(skillId);
  const summary = skillSummary(content, user, skillId);
  if (!skill || !summary) return [];

  const lines: string[] = [];
  const header = [
    ...(skill.targeting ? [describeTargeting(skill.targeting)] : []),
    ...(skill.kind === "reaction" && skill.cooldown
      ? [skill.cooldown === 1 ? "once per round" : `once every ${skill.cooldown} rounds`]
      : describeCost(skill)),
  ];
  if (header.length > 0) lines.push(`${header.join(" · ")}.`);
  for (const effect of summary.effects) lines.push(...describeEffect(content, effect));
  const payoff = payoffText(content, user, skillId);
  if (payoff !== null) lines.push(payoff);
  for (const rule of skill.passive ?? []) {
    lines.push(describePassiveRule(content, rule, summary.attributes));
  }
  if (skill.reaction) lines.push(describeReactionRule(skill.reaction, summary.attributes));
  for (const requirement of skill.requires ?? []) {
    if (requirement.type === "resource") {
      lines.push(`Needs ${resourceName(content, requirement.resource).toLowerCase()}.`);
    } else if (requirement.type === "noEnemyAdjacent") {
      lines.push("Cannot be used next to an enemy.");
    }
  }
  // A skill the engine gives no rule yet (a perception bonus): its raw numbers.
  if (summary.effects.length === 0 && !skill.passive && !skill.reaction) {
    const raw = describeAttributes(content, skill, user.skills);
    if (raw !== "") lines.push(`${raw}.`);
  }
  return lines;
}

/** Tooltip for a skill: its description, then `skillFacts`. */
export function skillTooltip(content: Content, user: SkillUser, skillId: string): string[] {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return ["Not in the game data."];
  return [skill.description, ...skillFacts(content, user, skillId)];
}
