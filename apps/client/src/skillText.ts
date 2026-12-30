/**
 * Skills in words: what a move strikes, when it lands, what it leaves and what
 * it pays off on, with the numbers at the level somebody knows it. Everything
 * is read from the data, so what the tooltip says is what the fight does.
 */
import {
  indexContent,
  skillMastery,
  skillMove,
  skillPassives,
  type Content,
  type Mastery,
  type Move,
  type Passive,
  type Skill,
} from "@dungeonsurge/content";
import { damageAfterArmor, moveOf, passivesOf, type UnitSpec } from "@dungeonsurge/core";
import { hexes, seconds, statName, statusName, terrainName } from "./describe.ts";
import { andList, count, orList, percent, signed, withArticle } from "./text.ts";

/** Whoever knows the skill: a `UnitSpec`, or a unit in a fight. */
export type SkillUser = Pick<UnitSpec, "skills">;

/** Shorter than this, a windup or a stagger is not worth a sentence (seconds). */
const NOTICEABLE = 0.3;

/** 0.25 and "damage" -> "25% more damage"; -0.25 -> "25% less damage". */
const moreOrLess = (change: number, what: string): string =>
  `${percent(Math.abs(change))} ${change < 0 ? "less" : "more"} ${what}`;

const inside = (parts: readonly string[]): string =>
  parts.length > 0 ? ` (${parts.join(", ")})` : "";

const names = (content: Content, statuses: readonly string[]): string[] =>
  statuses.map((id) => statusName(content, id));

// --- statuses ---------------------------------------------------------------------

/** The statuses these texts name, each once, with what it means: for whoever reads the words for the first time. */
export function wordsIn(
  content: Content,
  texts: readonly string[],
): Array<{ name: string; means: string }> {
  const said = texts.join(" ");
  return content.statuses
    .filter(({ name }) => new RegExp(`\\b${name}\\b`).test(said))
    .map(({ name, description }) => ({ name, means: description }));
}

/** What a status does to its bearer at a potency, from its rules: "deals 25% less damage". */
export function describeStatusRules(content: Content, statusId: string, potency: number): string[] {
  const status = indexContent(content).statuses.get(statusId);
  return (status?.rules ?? []).map((rule) => {
    switch (rule.type) {
      case "damageOverTime": {
        const lost = damageAfterArmor(content, potency, 0, rule.kind);
        return `loses ${lost} health every ${seconds(content.combat.damageOverTimeEvery)}`;
      }
      case "speed": {
        const change = potency * rule.perPotency;
        return `walks ${percent(Math.abs(change))} ${change < 0 ? "slower" : "faster"}`;
      }
      case "damageDealt":
        return `deals ${moreOrLess(potency * rule.perPotency, "damage")}`;
      case "damageTaken":
        return `takes ${moreOrLess(potency * rule.perPotency, "damage")}`;
      case "cooldowns": {
        const change = potency * rule.perPotency;
        return `skills come back ${percent(Math.abs(change))} ${change < 0 ? "slower" : "faster"}`;
      }
      case "coating": {
        const left = describeStatusRules(content, rule.status, potency);
        return `weapon hits leave ${statusName(content, rule.status)} for ${seconds(rule.seconds)}${inside(left)}`;
      }
    }
  });
}

/** "Leaves Weak for 6 seconds: deals 25% less damage." One without numbers says what the data says of it. */
function leavesStatus(
  content: Content,
  verb: "Leaves" | "Gives",
  { status, seconds: lasts, potency, charges }: NonNullable<Move["applies"]>[number],
): string {
  const blows = charges === undefined ? "" : ` or ${count(charges, "weapon hit")}`;
  const does = describeStatusRules(content, status, potency);
  const about = indexContent(content).statuses.get(status)?.description ?? "";
  return `${verb} ${statusName(content, status)} for ${seconds(lasts)}${blows}${does.length > 0 ? `: ${does.join(", ")}.` : `. ${about}`}`;
}

/** Ground left behind, as strong as the user's passives make it. */
function leavesGround(
  content: Content,
  user: SkillUser,
  { ground, radius, seconds: lasts, potency }: NonNullable<Move["leaves"]>,
): string {
  const terrain = indexContent(content).terrains.get(ground);
  if (!terrain) return "";
  const stronger = passivesOf(content, user.skills).reduce(
    (sum, p) => sum + (p.type === "groundPotency" ? p.bonus : 0),
    1,
  );
  const does = inside(describeStatusRules(content, terrain.status, potency * stronger));
  const status = statusName(content, terrain.status);
  const who = terrain.consumed
    ? `the first enemy to step on it is ${status} for ${seconds(terrain.seconds)}`
    : `enemies on it are ${status}`;
  return `Leaves ${terrainName(content, ground)} for ${seconds(lasts)}, ${hexes(radius)} around: ${who}${does}.`;
}

// --- moves ------------------------------------------------------------------------

/** Whom a move is for and where: "Strikes everyone up to 3 hexes around". */
function describeReach({ shape, side, power }: Move): string {
  const helps = side === "allies";
  const verb = power > 0 ? "Strikes" : "Reaches";
  const all = helps ? "every ally" : "every enemy";
  switch (shape.type) {
    case "arc":
      return `${verb} ${all} in front, up to ${hexes(shape.reach)} away and ${shape.degrees} degrees wide`;
    case "circle":
      return `${verb} ${all} up to ${hexes(shape.radius)} around`;
    case "line":
      return shape.through
        ? `${verb} ${all} in a line of ${hexes(shape.length)}`
        : `${verb} the first enemy in its way, up to ${hexes(shape.length)} away${shape.fan ? `, with ${shape.fan.shots} shots at once` : ""}`;
    case "single":
      if (shape.range === 0) return "For the user alone";
      return `${verb} one ${helps ? "ally" : "enemy"} up to ${hexes(shape.range)} away`;
    case "spot":
      return `${verb} ${all} within ${hexes(shape.radius)} of a place up to ${hexes(shape.range)} away`;
    case "wall":
      return `${verb} ${all} on a strip ${hexes(shape.length)} wide, up to ${hexes(shape.range)} away`;
    case "dash":
      return `Rushes up to ${hexes(shape.length)} and strikes ${all} in the way`;
  }
}

/** What a payoff gives, as short phrases: "50% more damage", "ready again at once". */
export function payoffGains(content: Content, payoff: NonNullable<Move["payoff"]>): string[] {
  return [
    ...(payoff.power === undefined ? [] : [moreOrLess(payoff.power - 1, "damage")]),
    ...(payoff.applies ?? []).map(
      (a) => `leaves ${statusName(content, a.status)} for ${seconds(a.seconds)}`,
    ),
    ...(payoff.readies ? ["ready again at once"] : []),
  ];
}

/** "Payoff: on a Marked or Slowed enemy, 50% more damage. Uses it up." */
function describePayoff(content: Content, payoff: NonNullable<Move["payoff"]>): string {
  const on = withArticle(orList(names(content, payoff.statuses)));
  const gains = andList(payoffGains(content, payoff));
  return `Payoff: on ${on} enemy, ${gains}.${payoff.consumes ? " Uses it up." : ""}`;
}

/** What a move does, a sentence or two per line. */
function describeMove(content: Content, user: SkillUser, move: Move): string[] {
  const out: string[] = [];
  const say = (line: string | false | 0 | undefined): void => {
    if (line) out.push(line);
  };
  const { power, stat, behind, brace, long, heals, cooldown, parry, bursts, repeats } = move;

  if (parry) {
    const { status, seconds: lasts, strong } = parry.leaves;
    say(
      `For ${seconds(parry.seconds)} a blow or a shot at you does nothing. Whoever struck from close by is ${statusName(content, status)} for ${seconds(lasts)}, elites and bosses for ${seconds(strong)}. What falls on the ground or bursts all round cannot be parried.`,
    );
  } else if (brace)
    say(
      `Whoever stands behind the shield, up to ${hexes(brace.reach)} away, takes only ${percent(brace.damageTaken)} of the blow.`,
    );
  else if (power > 0) {
    const magic = move.magic || move.shot === "magic";
    say(
      `${describeReach(move)}: ${percent(power)} of a weapon hit${magic ? " as magic, which armor does not reduce" : ""}${stat ? `, scaling with ${statName(content, stat)}` : ""}.`,
    );
  } else say(`${describeReach(move)}.`);
  say(bursts && `Goes off where it lands and strikes everyone within ${hexes(bursts.radius)}.`);
  say(
    repeats &&
      `Falls ${count(repeats.times, "more time")} on the same place, every ${seconds(repeats.every)}.`,
  );
  say(
    behind && `${moreOrLess(behind - 1, "damage")} from the flank, from behind or out of hiding.`,
  );
  say(
    heals &&
      `Heals ${percent(heals)} of max health${stat ? `, and ${percent(content.rules.combat.healPerStat)} more of that per point of ${statName(content, stat)}` : ""}.`,
  );
  say(move.cleanses && `Takes away ${andList(names(content, move.cleanses))}.`);

  const thrown = [
    ...((move.stagger ?? 0) >= NOTICEABLE ? [`off balance for ${seconds(move.stagger ?? 0)}`] : []),
    ...(move.push ? [`back ${hexes(move.push)}`] : []),
  ];
  say(thrown.length > 0 && `Throws them ${andList(thrown)}.`);
  const verb = move.side === "allies" ? "Gives" : "Leaves";
  for (const status of move.applies ?? []) say(leavesStatus(content, verb, status));
  say(move.leaves && leavesGround(content, user, move.leaves));
  say(move.payoff && describePayoff(content, move.payoff));

  if (long)
    say(
      `Takes ${seconds(move.windup)} to cast. Each blow the caster takes sets it back ${seconds(long.setback)}, and ${count(long.breaksAfter, "blow")} break it.`,
    );
  else say(move.windup >= NOTICEABLE && `Lands after ${seconds(move.windup)}.`);
  say(cooldown && `Ready again after ${seconds(cooldown)}.`);
  return out;
}

/** What a passive does, all the time. */
function describePassive(rule: Passive): string {
  switch (rule.type) {
    case "maxHp":
      return `${signed(rule.amount)} max health.`;
    case "flanking":
      return `${moreOrLess(rule.flank, "damage")} on an enemy's flank, ${moreOrLess(rule.rear, "damage")} on its back.`;
    case "guardZone":
      return `Allies up to ${hexes(rule.radius)} away take ${percent(rule.reduction)} less damage.`;
    case "block":
      return `Stops ${percent(rule.share)} of a blow from the front, once every ${seconds(rule.every)}.`;
    case "groundPotency":
      return `The ground it leaves is ${percent(rule.bonus)} stronger.`;
    case "damageOnGround":
      return `${moreOrLess(rule.bonus, "damage")} to enemies on burning, frozen or other changed ground.`;
    case "dodge":
      return `The next dodge is ready ${seconds(rule.sooner)} sooner.`;
    case "notice":
      return `Notices hidden things ${percent(rule.bonus)} more often.`;
  }
}

/** Which attack of its weapon a mastery changes. */
const MASTERED: Record<Mastery["of"], string> = {
  basic: "Basic attacks",
  last: "Last blow of a combo",
  heavy: "Heavy attack",
  special: "Special attack",
};

/** What a mastery changes: "Heavy attack: 8% more damage, statuses last 1 second longer." */
function describeMastery(content: Content, user: SkillUser, rule: Mastery): string[] {
  const { shots, times, push, bursts } = rule;
  const changes = [
    rule.power && moreOrLess(rule.power, "damage"),
    rule.behind && `${moreOrLess(rule.behind, "damage")} from the flank or from behind`,
    rule.heals && `heals ${percent(rule.heals)} more of max health`,
    rule.reach && `reaches ${percent(rule.reach)} further`,
    rule.quicker && `lands ${percent(rule.quicker)} sooner`,
    rule.sooner && `ready again ${seconds(rule.sooner)} sooner`,
    rule.parries && `holds ${seconds(rule.parries)} longer`,
    rule.lasts && `what it leaves on enemies lasts ${seconds(rule.lasts)} longer`,
    rule.ground && `the ground it leaves lasts ${seconds(rule.ground)} longer`,
    bursts && `bursts ${hexes(bursts)} wider`,
    push && `throws back ${hexes(push)} further`,
    shots && `${count(shots, "more shot")} at once`,
    times && `falls ${count(times, "more time")}`,
  ].filter((x) => typeof x === "string");
  const verb = rule.of === "special" && rule.applies?.some((a) => helps(content, a.status));
  return [
    ...(changes.length > 0 ? [`${MASTERED[rule.of]}: ${changes.join(", ")}.`] : []),
    ...(rule.applies ?? []).map(
      (a) => `${MASTERED[rule.of]}: ${lower(leavesStatus(content, verb ? "Gives" : "Leaves", a))}`,
    ),
    ...(rule.leaves
      ? [`${MASTERED[rule.of]}: ${lower(leavesGround(content, user, rule.leaves))}`]
      : []),
  ];
}
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
const helps = (content: Content, status: string): boolean =>
  indexContent(content).statuses.get(status)?.polarity === "buff";

// --- when companions and monsters use a skill (D23) ----------------------------------

/**
 * When a companion or a monster uses a skill, as sentences: "When you leave an
 * enemy Weak, as a follow-up...". Null for a skill the player uses. "You" is the player.
 */
export function useText(content: Content, skill: Skill): string | null {
  const { use, move, after } = skill;
  if (!use) return null;
  const { answers, openings } = content.combat;
  const when = (): string => {
    switch (use.when) {
      case "answer":
        return `When you leave an enemy ${orList(names(content, use.statuses))}. One companion follows up on you at a time, at most every ${seconds(answers.every)}.`;
      case "open":
        return `When one of your skills or your heavy attack pays off on ${orList(
          names(
            content,
            (move?.applies ?? []).map((a) => a.status),
          ),
        )}: on the enemy you fight, at most every ${seconds(openings.every)}. A skill is then ready at once.`;
      case "hurt":
        return `When somebody on its side has less than ${percent(use.below)} of their health.`;
      case "ailing":
        return `When somebody on its side is ${orList(names(content, move?.cleanses ?? []))}.`;
      case "fighting":
        return `When somebody on its side has enemies on them and is not ${orList(
          names(
            content,
            (move?.applies ?? []).map((a) => a.status),
          ),
        )}.`;
      case "shelter":
        return "When a hard blow is about to strike an ally, or a big one is coming and others would have trouble getting out of its way.";
      case "crowd":
        return `When at least ${count(move?.long?.targets ?? 1, "enemy", "enemies")} stand together and somebody is near to cover it.`;
      case "attack": {
        if (content.companions.some((c) => c.attack === skill.id)) return "As its plain attack.";
        const foe = [
          ...(use.below === undefined ? [] : [`has less than ${percent(use.below)} of its health`]),
          ...(use.crowding ? ["crowds an ally"] : []),
        ];
        return foe.length > 0
          ? `When an enemy ${foe.join(" and ")}, in place of a plain attack.`
          : "When it is ready, in place of a plain attack.";
      }
    }
  };
  return `${when()}${after ? ` Not in the first ${seconds(after)} of a fight.` : ""}`;
}

// --- skills -----------------------------------------------------------------------

/** What a skill does for somebody, one fact a line, without its description. */
export function skillFacts(content: Content, user: SkillUser, skillId: string): string[] {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return [];
  // One that is not learned yet reads as it would at its first level.
  const levels = { ...user.skills, [skillId]: Math.max(1, user.skills[skillId] ?? 0) };
  const move = skillMove(content, skill, levels);
  return [
    ...(move ? describeMove(content, { skills: levels }, move) : []),
    ...skillPassives(content, skill, levels).map(describePassive),
    ...skillMastery(skill, levels).flatMap((rule) =>
      describeMastery(content, { skills: levels }, rule),
    ),
  ];
}

/** How long an active skill takes to be ready again: "every 4 seconds". Undefined without a cooldown. */
export function cooldownText(
  content: Content,
  user: SkillUser,
  skillId: string,
): string | undefined {
  const skill = indexContent(content).skills.get(skillId);
  const cooldown = skill && skillMove(content, skill, user.skills)?.cooldown;
  return cooldown ? `every ${seconds(cooldown)}` : undefined;
}

/** Tooltip for a skill: its description, when a companion uses it, then `skillFacts`. */
export function skillTooltip(content: Content, user: SkillUser, skillId: string): string[] {
  const skill = indexContent(content).skills.get(skillId);
  if (!skill) return ["Not in the game data."];
  const use = useText(content, skill);
  return [skill.description, ...(use ? [use] : []), ...skillFacts(content, user, skillId)];
}

/** What a move of a weapon does, for whoever fights with it and as they have mastered it: its name first. */
export function weaponMoveText(content: Content, user: SkillUser, id: string): string[] {
  const move = content.combat.moves.find((m) => m.id === id);
  if (!move) return ["Not in the game data."];
  const attack = { damage: 0, stat: "", reach: 0 };
  const told = describeMove(content, user, moveOf(content, { ...user, attack }, id));
  const after = move.then?.length ?? 0;
  return [
    move.name,
    ...told,
    ...(after > 0 ? [`${count(after, "more blow")} right after it.`] : []),
  ];
}
