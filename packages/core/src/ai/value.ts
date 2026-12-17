/**
 * What an action is worth, in hit points. The planner asks for every attack
 * and every skill it could use, from every hex it could use it from.
 *
 * Nothing here knows a skill, a status or a terrain by name. A skill is
 * weighed effect by effect, in the order the engine applies them, with the
 * engine's own estimates for what a strike or a spell would do
 * (`strikeEstimate`, `strikeHitChance`, `damageEstimate`, `dashPath`). A
 * status is worth what its `rules` and `flags` in statuses.json do to its
 * bearer, and its `polarity` says for which side that is good; terrain is
 * worth what terrains.json says it does to whoever stands on it or walks in.
 *
 * Setups and payoffs (D28) are read from the data too. A skill used where its
 * payoff holds (`payoff.statuses` on its target or on its user) is weighed
 * with what the payoff adds: more damage, its extra effects, the action
 * points it gives back, less the setup it uses up. A state put on a unit is
 * also worth what it sets up: the rules of the unit's allies whose trigger
 * waits for it (D23) and the payoffs its side could cash in on it.
 *
 * Every worth can also say what it expects to leave behind (`Outcome`): the
 * planner reads the fight as it would be after an action to weigh the next
 * one of the same turn (`turn.ts`).
 */
import {
  indexContent,
  payoffStatuses,
  type Content,
  type EffectWho,
  type OnHitApply,
  type Status,
  type Terrain,
  type TerrainRule,
  type TriggerCondition,
} from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexKey, type Hex } from "../hex.ts";
import { strikeEstimate, strikeHitChance } from "../combat/attack.ts";
import { attackArc, attackDamage, damageAfterArmor } from "../combat/formulas.ts";
import { dashPath } from "../combat/movement.ts";
import { attribute, passiveRules, resourceMax } from "../combat/passives.ts";
import { hasStatusFlag } from "../combat/query.ts";
import { damageEstimate, type EffectSummary, type PayoffSummary } from "../combat/skill-effects.ts";
import { statusDamageMultiplier, statusRules } from "../combat/statuses.ts";
import type { StatusInstance, Unit } from "../combat/types.ts";
import {
  blowsPerTurn,
  FAR,
  mobility,
  standingAt,
  type AllyRule,
  type Exploit,
  type Situation,
} from "./situation.ts";
import { loadoutShapes, readSkill, type SkillRead } from "./skills.ts";

/** Finishing an enemy: a flat bonus plus this many turns of the attacks it would have made. */
const KILL = 3;
const KILL_HITS = 1.5;
/** An area skill that would catch a single enemy while others are still up is mostly wasted. */
const SAVE_AREA = 0.6;
/** Worth of a status whose data says nothing of what it does, as a share of what its bearer's attacks deal in a turn. */
const UNKNOWN_EFFECT = 0.4;
/** A heal is wasted when less than this share of it would land on someone above `SAFE` health. */
const WASTE = 0.5;
const SAFE = 0.5;
/** Extra value of a weapon strike by the side it comes from (see `Profile.rear`). */
const REAR = { front: 0, flank: 0.5, rear: 1 } as const;
/** Damage over the coming turns counts less than damage now: the target may die or be healed first. */
const LINGERING = 0.7;
/** Buffs and debuffs are weighed over at most this many turns. */
const LOOKAHEAD = 3;
/** Worth of taking a hex of movement from a unit for a turn, as a share of what its attacks deal in a turn. */
const HEX_OF_MOVEMENT = 0.12;
/** Share of its attacks a rooted unit loses when it still has to walk to somebody; almost none otherwise. */
const ROOTED = 0.6;
const ROOTED_IN_REACH = 0.1;
/** Share of a taunted enemy's attack that is saved by drawing it away from an ally. */
const PROVOKED = 0.3;
/** Share of the damage coming its way that a hidden unit avoids. */
const HIDDEN = 0.5;
/** Each further charge of a coating is worth this share of the first: statuses refresh, they do not stack. */
const NEXT_CHARGE = 0.25;
/** A point of a job resource is worth this share of what it will add once spent. */
const LATER = 0.5;
/** Hurting an ally costs this many times what hurting an enemy the same way is worth. */
const FRIENDLY = 1.5;
/** An empty hex turned into a trap or difficult ground: share of its effect that is counted. */
const TRAP = 0.2;
/** Worth of pushing an enemy one hex, as a share of what its attacks deal in a turn. */
const PUSHED = 0.1;
/** Walking into something that would down the unit. */
const DEADLY = 1000;
/**
 * A state that sets an ally's rule or payoff off is worth this share of what
 * that then adds: the ally may miss, be kept busy or come too late.
 */
const SET_UP = 0.6;
/**
 * A setup the unit could cash in itself on a later turn is worth this share
 * of what its own payoff then adds. What it cashes in this same turn is
 * weighed in full, as the next action of the turn (`turn.ts`).
 */
const OWN_SET_UP = 0.3;
/** What each action point of a skill costs: next to nothing, so that of two equal turns the shorter one is taken. */
const AP_COST = 0.02;
/** An effect is expected to have happened, when the turn is planned ahead, from this chance on. */
export const LIKELY = 0.5;

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

/** Where the unit would act from, with the job resources it would hold there. */
export interface Standpoint {
  hex: Hex;
  resources: Readonly<Record<string, number>>;
}

/** A hit that may miss: `amount` if it lands, with probability `chance`. */
interface Hit {
  amount: number;
  chance: number;
}

/**
 * What an action is expected to leave behind, for weighing what the unit
 * would do next in the same turn. Filled in on request while the action is
 * weighed; chances are kept so that the planner can decide what to count on.
 */
export interface Outcome {
  /** Damage expected on each unit, by id. */
  hurt: Map<string, number>;
  /** Chance that it downs each unit. */
  downs: Map<string, number>;
  /** HP it would restore to each unit, before the unit's maximum. */
  healed: Map<string, number>;
  /** Statuses it puts on units, each with the chance that it does. */
  applied: Array<{
    unit: string;
    status: string;
    turns: number;
    potency: number;
    charges?: number;
    chance: number;
  }>;
  /** Statuses it takes off units: a cleanse, a payoff that uses its setup up. */
  removed: Array<{ unit: string; status: string }>;
  /** Statuses on the user that lose a charge: a coated blade that hit. */
  charges: string[];
  /** Ground it leaves. */
  terrain: Array<{ hex: Hex; terrain: string; turns: number; potency: number }>;
  /** The job resources the user holds afterwards. */
  pool: Record<string, number>;
  /** Action points it gives back (a payoff's refund). */
  refund: number;
  /** Worth it was credited for what lingers on each enemy: lost if the unit then downs that enemy. */
  lingering: Map<string, number>;
}

export const emptyOutcome = (): Outcome => ({
  hurt: new Map(),
  downs: new Map(),
  healed: new Map(),
  applied: [],
  removed: [],
  charges: [],
  terrain: [],
  pool: {},
  refund: 0,
  lingering: new Map(),
});

const tally = (totals: Map<string, number>, id: string, amount: number): void => {
  totals.set(id, (totals.get(id) ?? 0) + amount);
};

// ---------------------------------------------------------------------------
// Units

/** Raw damage of one basic attack of a unit. */
export function power(sit: Situation, unit: Unit): number {
  let raw = sit.memo.powers.get(unit.id);
  if (raw === undefined) {
    sit.memo.powers.set(unit.id, (raw = attackDamage(sit.content, unit.attack, unit.stats)));
  }
  return raw;
}

/** Basic attacks a unit can pay for in one turn (D29). */
function blows(sit: Situation, unit: Unit): number {
  let count = sit.memo.blows.get(unit.id);
  if (count === undefined) {
    sit.memo.blows.set(unit.id, (count = blowsPerTurn(sit.content, unit)));
  }
  return count;
}

/**
 * Raw damage of the basic attacks a unit makes in a turn: how much it
 * matters in the fight. What takes a turn from a unit, or a share of what it
 * deals, is weighed against this.
 */
const output = (sit: Situation, unit: Unit): number => power(sit, unit) * blows(sit, unit);

/** What an action point is worth to a unit, later: a share of the basic attack it helps pay for. */
const actionPointWorth = (sit: Situation, unit: Unit): number =>
  (LATER * power(sit, unit)) / Math.max(1, unit.attack.ap);

/**
 * Share of what is done to a unit that still counts: while a turn is planned
 * ahead, an earlier action of the plan may have downed it already.
 */
const standingShare = (sit: Situation, unit: Unit): number =>
  sit.down.size === 0 ? 1 : 1 - (sit.down.get(unit.id) ?? 0);

/** Where a unit stands while a plan is weighed: `at` for the unit that is planning. */
const where = (sit: Situation, unit: Unit, at: Hex): Hex =>
  unit.id === sit.me.id ? at : unit.position;

const opponentsOf = (sit: Situation, unit: Unit): Unit[] =>
  unit.team === sit.me.team ? sit.enemies : [sit.me, ...sit.allies];

function nearestOpponent(sit: Situation, unit: Unit, at: Hex): { unit: Unit; distance: number } {
  let best: Unit | null = null;
  let distance = FAR;
  const from = where(sit, unit, at);
  for (const o of opponentsOf(sit, unit)) {
    const d = hexDistance(from, where(sit, o, at));
    if (d < distance) [best, distance] = [o, d];
  }
  return { unit: best ?? unit, distance };
}

/**
 * 1 when the unit can hit somebody on its next turn, 0 when it cannot yet.
 * What only lasts a few turns (a blessing, a coating) is kept for when the
 * fight is a turn away, so that it is not spent on the walk.
 */
function closeness(sit: Situation, unit: Unit, at: Hex): number {
  const stride = mobility(sit, unit) + unit.attack.range;
  return nearestOpponent(sit, unit, at).distance <= stride ? 1 : 0;
}

/** True when the unit cannot hit anybody from where it stands. */
const mustWalk = (sit: Situation, unit: Unit, at: Hex): boolean =>
  nearestOpponent(sit, unit, at).distance > unit.attack.range;

/** Damage a unit can expect per turn from the enemies that can get at it on their next turn. */
function pressure(sit: Situation, unit: Unit, at: Hex): number {
  const from = where(sit, unit, at);
  let total = 0;
  for (const o of opponentsOf(sit, unit)) {
    if (hasStatusFlag(o, "stun")) continue;
    const stride = mobility(sit, o) + o.attack.range;
    if (hexDistance(from, where(sit, o, at)) > stride) continue;
    total += damageAfterArmor(sit.content, power(sit, o), unit.armor, "physical") * blows(sit, o);
  }
  return total;
}

// ---------------------------------------------------------------------------
// Strikes and targets

function hitChanceOn(sit: Situation, target: Unit): number {
  let chance = sit.memo.hitChances.get(target.id);
  if (chance === undefined) {
    chance = strikeHitChance(sit.content, sit.me, target);
    sit.memo.hitChances.set(target.id, chance);
  }
  return chance;
}

/**
 * What a weapon strike on `target` is expected to do from a standpoint: the
 * engine's estimate (side it comes from, momentum held there, statuses,
 * guard zones, a ready block), then crits and the chance to hit.
 */
function expectedStrike(
  sit: Situation,
  at: Standpoint,
  target: Unit,
  options: { multiplier?: number; flankMultiplier?: number; splash?: boolean },
): Hit {
  const { content, me, memo } = sit;
  const arc = attackArc(content, at.hex, target);
  let key = `${target.id}|${arc}|${options.multiplier ?? 1}|${options.flankMultiplier ?? 1}`;
  for (const resource of sit.strikeResources) key += `|${at.resources[resource] ?? 0}`;
  let amount = memo.strikes.get(key);
  if (amount === undefined) {
    const attacker: Unit = { ...me, position: at.hex, resources: { ...at.resources } };
    amount = strikeEstimate(content, sit.state, attacker, target, {
      ...(options.multiplier !== undefined ? { multiplier: options.multiplier } : {}),
      ...(options.flankMultiplier !== undefined
        ? { flankMultiplier: options.flankMultiplier }
        : {}),
      withBlock: true,
    });
    memo.strikes.set(key, amount);
  }
  // A follow-through cannot miss or crit.
  return options.splash
    ? { amount, chance: 1 }
    : { amount: amount * sit.critBonus, chance: hitChanceOn(sit, target) };
}

/**
 * What hurting `target` is worth: damage dealt, weighted by how good a target
 * it is. `already` is what the same action is expected to have dealt to it
 * before this hit.
 */
function targetValue(
  sit: Situation,
  target: Unit,
  hit: Hit,
  from: Hex,
  weapon: boolean,
  already = 0,
): number {
  const left = target.hp - already;
  if (hit.amount <= 0 || hit.chance <= 0 || left <= 0) return 0;
  const p = sit.profile;
  const dealt = Math.min(hit.amount, left);
  // How wounded the target is, taken halfway through the blow: the same
  // damage is then worth the same in one blow or in several (D29).
  let worth = 1 + p.focus * (1 - (left - dealt / 2) / target.maxHp);
  if (p.flanked > 0 && sit.engaged.has(target.id)) worth += p.flanked;
  if (p.isolated > 0 && sit.isolated.has(target.id)) worth += p.isolated;
  if (weapon && p.rear > 0) worth += p.rear * REAR[attackArc(sit.content, from, target)];
  let value = dealt * worth;
  if (hit.amount >= left) {
    value += KILL + KILL_HITS * output(sit, target);
    // What the plan laid on it earlier this turn dies with it.
    if (sit.credit.size > 0) value -= sit.credit.get(target.id) ?? 0;
  }
  return value * hit.chance;
}

/** Notes what a hit is expected to do to `target`; `already` as for `targetValue`. */
function recordHit(
  out: Outcome | null,
  target: Unit,
  hit: Hit,
  already: number,
  share: number,
): void {
  if (!out || hit.amount <= 0) return;
  tally(out.hurt, target.id, hit.amount * hit.chance * share);
  if (hit.amount >= target.hp - already) {
    const standing = (1 - (out.downs.get(target.id) ?? 0)) * (1 - hit.chance * share);
    out.downs.set(target.id, 1 - standing);
  }
}

/** A status a weapon hit would put on its target, as the on-hit effects of gear describe one. */
type StatusOnHit = Extract<OnHitApply, { type: "status" }>;

/** The statuses the unit's weapon hits put on their target: its coating and its gear, each with its chance. */
function riders(sit: Situation): Array<{ apply: StatusOnHit; chance: number; coating?: string }> {
  const { content, me } = sit;
  const out: Array<{ apply: StatusOnHit; chance: number; coating?: string }> = [];
  for (const { instance, rule } of statusRules(content, me, "coating")) {
    out.push({
      apply: { type: "status", status: rule.status, turns: rule.turns, potency: instance.potency },
      chance: 1,
      ...(instance.charges !== undefined ? { coating: instance.status } : {}),
    });
  }
  for (const effect of me.onHit) {
    if (effect.apply.type === "status") out.push({ apply: effect.apply, chance: effect.chance });
  }
  return out;
}

/**
 * What a weapon hit on `target` brings besides its damage: the coating on
 * the unit's weapon and the on-hit effects of its gear.
 */
function riderValue(sit: Situation, target: Unit): number {
  let value = sit.memo.riders.get(target.id);
  if (value !== undefined) return value;
  value = 0;
  const { statuses } = indexContent(sit.content);
  for (const { apply, chance } of riders(sit)) {
    const status = statuses.get(apply.status);
    if (!status) continue;
    value +=
      chance *
      (statusWorth(sit, sit.me.position, status, target, apply.turns, apply.potency) +
        setUpWorth(sit, sit.me.position, target, status.id, apply.turns));
  }
  sit.memo.riders.set(target.id, value);
  return value;
}

/** Notes what a weapon hit that lands with `chance` leaves on `target` besides its damage. */
function recordRiders(sit: Situation, out: Outcome | null, target: Unit, chance: number): void {
  if (!out) return;
  for (const rider of riders(sit)) {
    out.applied.push({
      unit: target.id,
      status: rider.apply.status,
      turns: rider.apply.turns,
      potency: rider.apply.potency,
      chance: chance * rider.chance,
    });
    const used = rider.coating !== undefined && chance >= LIKELY;
    if (used && !out.charges.includes(rider.coating as string)) {
      out.charges.push(rider.coating as string);
    }
  }
  tally(out.lingering, target.id, chance * riderValue(sit, target));
}

/** What a basic attack on `target` from a standpoint is worth. `out` is told what it leaves behind. */
export function attackValue(
  sit: Situation,
  at: Standpoint,
  target: Unit,
  out: Outcome | null = null,
): number {
  const hit = expectedStrike(sit, at, target, {});
  const share = standingShare(sit, target);
  const value = targetValue(sit, target, hit, at.hex, true) + hit.chance * riderValue(sit, target);
  if (out) {
    recordHit(out, target, hit, 0, share);
    recordRiders(sit, out, target, hit.chance * share);
    // A strike that hits spends what the unit had built up for it.
    out.pool = { ...at.resources };
    for (const resource of sit.strikeResources) out.pool[resource] = 0;
  }
  return value * share * sit.profile.aggression;
}

// ---------------------------------------------------------------------------
// Statuses, terrain, resources

/**
 * What a status is worth on its bearer, whichever side that is good for:
 * the sum of what its rules and flags do over its duration, whether or not
 * the bearer carries it already.
 */
function statusEffect(
  sit: Situation,
  at: Hex,
  status: Status,
  bearer: Unit,
  turns: number,
  potency: number,
  charges?: number,
): number {
  const { content, me } = sit;
  const lasting = Math.min(turns, LOOKAHEAD);
  let worth = 0;

  for (const rule of status.rules ?? []) {
    switch (rule.type) {
      case "damageOverTime": {
        const taken = potency * statusDamageMultiplier(content, bearer, "damageTaken");
        const tick = damageAfterArmor(content, taken, bearer.armor, rule.kind);
        worth += Math.min(tick * turns, bearer.hp) * LINGERING;
        break;
      }
      case "movement": {
        const hexes = Math.min(
          Math.abs(potency * rule.perPotency),
          Math.max(0, mobility(sit, bearer) - 1),
        );
        const matters = mustWalk(sit, bearer, at) ? 1 : 0.4;
        worth += HEX_OF_MOVEMENT * output(sit, bearer) * hexes * lasting * matters;
        break;
      }
      case "damageDealt":
      case "hitChance":
        worth +=
          Math.abs(potency * rule.perPotency) *
          output(sit, bearer) *
          lasting *
          closeness(sit, bearer, at);
        break;
      case "damageTaken":
        worth += Math.abs(potency * rule.perPotency) * pressure(sit, bearer, at) * lasting;
        break;
      case "actionPoints": {
        // Each point is a share of a basic attack it gains or loses, turn after turn.
        const points = Math.abs(Math.round(potency * rule.perPotency));
        const attacks = Math.min(points, bearer.actionPoints) / Math.max(1, bearer.attack.ap);
        worth += attacks * power(sit, bearer) * lasting * closeness(sit, bearer, at);
        break;
      }
      case "coating": {
        // Worth what it will put on the unit's next targets.
        const coated = indexContent(content).statuses.get(rule.status);
        const victim = nearestOpponent(sit, bearer, at).unit;
        if (!coated || victim.id === bearer.id) break;
        const hits = Math.max(1, charges ?? turns);
        worth +=
          statusWorth(sit, at, coated, victim, rule.turns, potency) *
          (1 + NEXT_CHARGE * (hits - 1)) *
          closeness(sit, bearer, at);
        break;
      }
    }
  }

  for (const flag of status.flags ?? []) {
    switch (flag) {
      case "stun":
        worth += output(sit, bearer) * turns;
        break;
      case "root":
        worth +=
          output(sit, bearer) * turns * (mustWalk(sit, bearer, at) ? ROOTED : ROOTED_IN_REACH);
        break;
      case "taunt":
        // Pointless when there is nobody else it could have gone for.
        if (opponentsOf(sit, bearer).length > 1) worth += PROVOKED * output(sit, bearer) * lasting;
        break;
      case "hidden": {
        // Enemies leave a hidden unit alone as long as they have somebody else to go for.
        const others = opponentsOf(sit, nearestOpponent(sit, bearer, at).unit).length > 1;
        const hurt = 1 + Math.max(0, SAFE - bearer.hp / bearer.maxHp) / SAFE;
        worth +=
          HIDDEN * pressure(sit, bearer, at) * Math.min(turns, 2) * hurt * (others ? 1 : 0.3);
        break;
      }
    }
  }

  // A status the data says nothing about is taken to do something, unless the
  // data names what it is for: a state a payoff or a rule waits for is worth
  // what the unit's side can do with it (`setUpWorth`), and nothing else.
  if (!status.rules && !status.flags && !isAwaited(content, status.id)) {
    worth = UNKNOWN_EFFECT * output(sit, bearer);
  }

  // A debuff on an enemy that will not live to feel it is worth that much
  // less: what the unit's side can deal it before its next turn against the
  // hit points it has left.
  if (worth > 0 && bearer.team !== me.team && status.polarity !== "buff") {
    const coming = pressure(sit, bearer, at);
    if (coming > bearer.hp) worth *= Math.max(0, bearer.hp) / coming;
  }
  return worth;
}

const awaited = new WeakMap<Content, Set<string>>();

/**
 * True for a status some skill in the data waits for: a payoff holds on it
 * (D28) or a rule's trigger asks for it (D23).
 */
function isAwaited(content: Content, status: string): boolean {
  let known = awaited.get(content);
  if (!known) {
    known = new Set();
    for (const skill of content.skills) {
      for (const id of payoffStatuses(skill)) known.add(id);
      for (const condition of skill.trigger ?? []) {
        if (condition.type === "targetHasStatus")
          for (const id of condition.statuses) known.add(id);
      }
    }
    awaited.set(content, known);
  }
  return known.has(status);
}

/**
 * What putting a status on a unit is worth, whichever side that is good for.
 * Statuses refresh, they do not stack: on a unit that carries it already,
 * only the turns it adds count.
 */
export function statusWorth(
  sit: Situation,
  at: Hex,
  status: Status,
  bearer: Unit,
  turns: number,
  potency: number,
  charges?: number,
): number {
  let worth = statusEffect(sit, at, status, bearer, turns, potency, charges);
  const carried = bearer.statuses.find((s) => s.status === status.id);
  if (carried) worth *= clamp((turns - turnsAhead(sit, bearer, carried)) / turns, 0, 1);
  return worth;
}

/** Turns a status its bearer carries still has to run after the turn in progress. */
const turnsAhead = (sit: Situation, bearer: Unit, carried: StatusInstance): number =>
  carried.turnsLeft - (bearer.id === sit.me.id ? 1 : 0);

/** What a terrain rule does to a unit when it triggers, as a worth: damage, or the status it gives. */
function terrainRuleWorth(
  sit: Situation,
  at: Hex,
  rule: TerrainRule,
  potency: number,
  unit: Unit,
): number {
  const { content } = sit;
  if (rule.type === "damage") {
    const taken = potency * statusDamageMultiplier(content, unit, "damageTaken");
    return Math.min(damageAfterArmor(content, taken, unit.armor, rule.kind), unit.hp);
  }
  const status = indexContent(content).statuses.get(rule.status);
  if (!status || status.polarity === "buff") return 0;
  return statusWorth(sit, at, status, unit, rule.turns, rule.potency ?? potency);
}

/**
 * What stepping onto a hex would cost the unit that is planning: the damage
 * and statuses of the terrain there, and whether it would stop the walk (a
 * trap that stuns or roots).
 */
export function enterHarm(sit: Situation, h: Hex): { harm: number; stops: boolean } {
  const cell = sit.grid.cell(h);
  let known = sit.memo.enterHarm.get(cell);
  if (known) return known;
  known = { harm: 0, stops: false };
  const instance = sit.state.arena.terrain[hexKey(h)];
  const { terrains, statuses } = indexContent(sit.content);
  const definition = instance ? terrains.get(instance.terrain) : undefined;
  for (const rule of definition?.rules ?? []) {
    if (!instance || !rule.on.includes("enter")) continue;
    if (rule.type === "damage") {
      const taken = terrainRuleWorth(sit, h, rule, instance.potency, sit.me);
      known.harm += taken >= sit.me.hp ? DEADLY : taken;
    } else {
      const flags = statuses.get(rule.status)?.flags ?? [];
      if (flags.includes("stun") || flags.includes("root")) known.stops = true;
      // A status gained on the unit's own turn lasts that turn and `turns` more.
      known.harm += terrainRuleWorth(
        sit,
        h,
        { ...rule, turns: rule.turns + 1 },
        instance.potency,
        sit.me,
      );
    }
  }
  sit.memo.enterHarm.set(cell, known);
  return known;
}

/** What ending the turn on a hex would cost the unit that is planning, at the start of its next turn. */
export function stayHarm(sit: Situation, h: Hex): number {
  const instance = sit.state.arena.terrain[hexKey(h)];
  if (!instance) return 0;
  const definition = indexContent(sit.content).terrains.get(instance.terrain);
  let harm = 0;
  for (const rule of definition?.rules ?? []) {
    if (rule.on.includes("turnStart")) {
      harm += terrainRuleWorth(sit, h, rule, instance.potency, sit.me);
    }
  }
  return harm;
}

/** What one more point of a job resource is worth to the unit: what its best use of it adds, later. */
function resourceWorth(sit: Situation, resource: string): number {
  const { content, me, memo } = sit;
  let worth = memo.resourceWorth.get(resource);
  if (worth !== undefined) return worth;
  let best = 0;
  for (const p of passiveRules(content, me, "strikeBonus")) {
    if (p.rule.resource !== resource) continue;
    best = Math.max(best, attribute(p.attributes, p.rule.perPoint) * power(sit, me));
  }
  const spends = (effects: readonly EffectSummary[]): void => {
    for (const effect of effects) {
      if (effect.type === "damage" && effect.perResource?.resource === resource) {
        best = Math.max(best, effect.perResource.perPoint);
      }
      if (effect.type === "strike") spends(effect.onHit);
    }
  };
  for (const read of sit.skills) spends(read.effects);
  worth = best * LATER;
  memo.resourceWorth.set(resource, worth);
  return worth;
}

// ---------------------------------------------------------------------------
// Setting up an ally's rule, or a payoff

/**
 * The rules the unit's allies could apply on their next turn: loadout skills
 * with a trigger (D23) that are ready, or will be by then.
 */
function allyRules(sit: Situation): AllyRule[] {
  const { content, memo } = sit;
  if (memo.allyRules) return memo.allyRules;
  const rules: AllyRule[] = [];
  for (const ally of sit.allies) {
    if (hasStatusFlag(ally, "stun")) continue;
    for (const shape of loadoutShapes(content, ally)) {
      const trigger = shape.skill.trigger;
      if (!trigger || (ally.cooldowns[shape.id] ?? 0) > 1 || shape.mana > ally.mana) continue;
      const read = readSkill(content, ally, shape.id);
      if (read) rules.push({ ally, read, trigger });
    }
  }
  memo.allyRules = rules;
  return rules;
}

/**
 * The payoffs (D28) the unit's side could cash in on its next turns: loadout
 * skills with a payoff that are ready, or will be by then; the unit's own
 * included, for the turns after this one.
 */
function exploits(sit: Situation): Exploit[] {
  const { content, memo } = sit;
  if (memo.exploits) return memo.exploits;
  const list: Exploit[] = [];
  for (const user of [sit.me, ...sit.allies]) {
    if (user.id !== sit.me.id && hasStatusFlag(user, "stun")) continue;
    for (const shape of loadoutShapes(content, user)) {
      if (!shape.skill.payoff || (user.cooldowns[shape.id] ?? 0) > 1) continue;
      if (shape.mana > user.maxMana) continue;
      const read = readSkill(content, user, shape.id);
      if (read?.payoff) list.push({ user, read });
    }
  }
  memo.exploits = list;
  return list;
}

/** True for the trigger conditions a status newly put on `bearer` would meet. */
const opensWithStatus =
  (status: string, bearer: Unit) =>
  (condition: TriggerCondition): boolean =>
    condition.type === "targetHasStatus" &&
    condition.statuses.includes(status) &&
    !bearer.statuses.some((s) => condition.statuses.includes(s.status));

/** True for the trigger conditions terrain newly laid under a unit would meet; `under` is what it stands on now. */
const opensWithTerrain =
  (terrain: string, under: string | undefined) =>
  (condition: TriggerCondition): boolean =>
    condition.type === "targetOnTerrain" &&
    condition.terrains.includes(terrain) &&
    (under === undefined || !condition.terrains.includes(under));

/** Damage one use of a skill by `user` on `target` is expected to deal, before any payoff. */
function plainDamage(sit: Situation, user: Unit, read: SkillRead, target: Unit): number {
  const { content, state } = sit;
  let dealt = 0;
  for (const effect of read.effects) {
    if (effect.type === "strike" && effect.to !== "self") {
      dealt +=
        strikeHitChance(content, user, target) *
        strikeEstimate(content, state, user, target, {
          multiplier: effect.multiplier,
          ...(effect.flankMultiplier !== undefined
            ? { flankMultiplier: effect.flankMultiplier }
            : {}),
          withBlock: true,
        });
    } else if (effect.type === "damage" && effect.to !== "self") {
      dealt += damageEstimate(content, state, user, target, effect.amount, effect.kind);
    }
  }
  return dealt;
}

/**
 * What an ally's rule would add if it were used on `target`: the damage it
 * deals beyond the basic attack the ally would have made anyway. A rule that
 * deals none counts like an effect the data says nothing about.
 */
function ruleGain(sit: Situation, rule: AllyRule, target: Unit): number {
  const { content, state } = sit;
  const { ally, read } = rule;
  const dealt = plainDamage(sit, ally, read, target);
  if (dealt <= 0) return UNKNOWN_EFFECT * output(sit, target);
  const anyway =
    strikeHitChance(content, ally, target) *
    strikeEstimate(content, state, ally, target, { withBlock: true });
  return Math.max(0, Math.min(dealt, target.hp) - anyway);
}

/**
 * What a payoff adds when `user` uses its skill on `target` with the setup in
 * place: the extra damage that is not overkill, its extra effects and the
 * action points it gives back.
 */
function payoffGain(sit: Situation, at: Hex, user: Unit, read: SkillRead, target: Unit): number {
  const payoff = read.payoff;
  if (!payoff) return 0;
  const { content, state } = sit;
  const dealt = plainDamage(sit, user, read, target);
  let gain = Math.min(dealt * payoff.damage, target.hp) - Math.min(dealt, target.hp);
  for (const effect of payoff.effects) {
    if (effect.type === "status") {
      const status = indexContent(content).statuses.get(effect.status);
      const bearer = effect.to === "self" ? user : target;
      if (!status) continue;
      const good = (status.polarity === "buff") === (bearer.team === user.team);
      const worth = statusWorth(sit, at, status, bearer, effect.turns, effect.potency);
      gain += good ? worth : -worth;
    } else if (effect.type === "damage" && effect.to !== "self") {
      const more = damageEstimate(content, state, user, target, effect.amount, effect.kind);
      gain += Math.min(more, target.hp);
    } else if (effect.type === "strike" && effect.to !== "self") {
      gain +=
        strikeHitChance(content, user, target) *
        strikeEstimate(content, state, user, target, { multiplier: effect.multiplier });
    } else {
      gain += UNKNOWN_EFFECT * output(sit, target);
    }
  }
  return Math.max(0, gain) + payoff.refund * actionPointWorth(sit, user);
}

/** True when `user` could aim `read` at `unit` as far as sides go. */
const aimsAt = (read: SkillRead, user: Unit, unit: Unit): boolean => {
  switch (read.targeting.target) {
    case "enemy":
    case "ground":
      return unit.team !== user.team;
    case "ally":
      return unit.team === user.team;
    case "self":
      return read.wide ? unit.team !== user.team : unit.id === user.id;
  }
};

/**
 * What a status newly on `bearer` sets up for the unit's side, besides what
 * the status itself does:
 *
 * - the rules of the unit's allies whose trigger waits for it ("when an enemy
 *   is Weak, strike it for heavy damage", D23);
 * - the payoffs (D28) its side could then cash in: a skill that gains from
 *   the status on its target, by somebody who can get at `bearer` on its next
 *   turn, or a skill that gains from the status on its own user.
 *
 * Each ally counts once, for the most it would gain, and for a share: it may
 * miss, be busy or come too late. The enemy the leader is after counts in
 * full: that is where the leader strikes next. The unit's own payoffs count
 * for less, and only when the status lasts until its next turn.
 */
function setUpWorth(sit: Situation, at: Hex, bearer: Unit, status: string, turns: number): number {
  const { me } = sit;
  const best = new Map<string, number>();
  const count = (user: Unit, gain: number): void => {
    if (gain > (best.get(user.id) ?? 0)) best.set(user.id, gain);
  };

  if (bearer.team !== me.team) {
    const opens = opensWithStatus(status, bearer);
    for (const rule of allyRules(sit)) {
      if (rule.read.targeting.target !== "enemy" || !rule.trigger.some(opens)) continue;
      const stride = mobility(sit, rule.ally) + rule.read.targeting.range;
      if (hexDistance(rule.ally.position, bearer.position) > stride) continue;
      count(rule.ally, ruleGain(sit, rule, bearer) * SET_UP);
    }
  }

  for (const { user, read } of sit.memo.exploits ?? exploits(sit)) {
    const payoff = read.payoff as PayoffSummary;
    if (!payoff.statuses.includes(status)) continue;
    // Carrying any one of its statuses is enough: a second one opens nothing.
    if (bearer.statuses.some((s) => payoff.statuses.includes(s.status))) continue;
    const own = user.id === me.id;
    // Its own payoffs are for its next turn: the status must still be there
    // (on the unit itself, a status gained on its own turn lasts one more).
    if (own && turns < (bearer.id === me.id ? 1 : 2)) continue;
    const from = where(sit, user, at);
    const stride = mobility(sit, user) + read.targeting.range + read.spread;
    let target: Unit;
    if (payoff.on === "target") {
      if (!aimsAt(read, user, bearer) || bearer.id === user.id) continue;
      if (hexDistance(from, where(sit, bearer, at)) > stride) continue;
      target = bearer;
    } else {
      // The status makes its bearer's own skill better, on whoever it then uses it.
      if (bearer.id !== user.id) continue;
      const prey = nearestOpponent(sit, user, at);
      if (prey.unit.id === user.id || prey.distance > stride) continue;
      target = prey.unit;
    }
    const focus = user.role === "leader" && sit.state.focus === target.id;
    const share = own ? OWN_SET_UP : focus ? 1 : SET_UP;
    count(user, payoffGain(sit, at, user, read, target) * share);
  }

  let worth = 0;
  for (const gain of best.values()) worth += gain;
  return worth;
}

/** What terrain newly laid under an enemy sets up: the rules of the unit's allies that wait for it. */
function groundSetUpWorth(sit: Situation, target: Unit, terrain: string, under?: string): number {
  if (target.team === sit.me.team) return 0;
  const opens = opensWithTerrain(terrain, under);
  const best = new Map<string, number>();
  for (const rule of allyRules(sit)) {
    if (rule.read.targeting.target !== "enemy" || !rule.trigger.some(opens)) continue;
    const stride = mobility(sit, rule.ally) + rule.read.targeting.range;
    if (hexDistance(rule.ally.position, target.position) > stride) continue;
    const gain = ruleGain(sit, rule, target);
    if (gain > (best.get(rule.ally.id) ?? 0)) best.set(rule.ally.id, gain);
  }
  let worth = 0;
  for (const gain of best.values()) worth += gain;
  return worth * SET_UP;
}

/**
 * True when one of the skills in `user`'s loadout has a payoff that one of
 * `statuses` on `target` would let it cash in on its next turn: `target` is
 * the enemy it is after, or one it can get at. For a companion choosing
 * where to lay a setup for its leader.
 */
export function couldExploit(
  sit: Situation,
  user: Unit,
  target: Unit,
  statuses: readonly string[],
): boolean {
  for (const exploit of sit.memo.exploits ?? exploits(sit)) {
    if (exploit.user.id !== user.id) continue;
    const { read } = exploit;
    const payoff = read.payoff as PayoffSummary;
    if (!payoff.statuses.some((id) => statuses.includes(id))) continue;
    const bearer = payoff.on === "self" ? user : target;
    // Carrying any one of its statuses is enough: a second one opens nothing.
    if (carriesAny(bearer, payoff.statuses)) continue;
    if (payoff.on === "self") {
      if (target.id === user.id) return true;
      continue;
    }
    if (!aimsAt(read, user, target)) continue;
    if (user.role === "leader" && sit.state.focus === target.id) return true;
    const stride = mobility(sit, user) + read.targeting.range + read.spread;
    if (hexDistance(user.position, target.position) <= stride) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Skills

/** A payoff while its skill is weighed. */
interface PayoffCast {
  readonly summary: PayoffSummary;
  /** The carriers the skill reaches, by id, with the chance that it does. */
  readonly paid: Map<string, number>;
}

/** One use of a skill while it is weighed: the mirror of the engine's own `Cast`. */
interface Cast {
  readonly sit: Situation;
  readonly read: SkillRead;
  /** Where the user stands; a dash moves it. */
  from: Hex;
  /** The job resources the user holds as the effects go by. */
  readonly pool: Record<string, number>;
  readonly target: Hex;
  readonly area: readonly Hex[];
  /** The unit on the targeted hex. */
  readonly primary: Unit | undefined;
  /** Enemies and allies (other than the user) in the area. */
  readonly foes: Unit[];
  readonly friends: Unit[];
  /** True when the user's own hex is in the area. */
  readonly selfIn: boolean;
  /** Damage the skill is expected to have dealt so far, by unit id. */
  readonly hurt: Map<string, number>;
  /** Worth so far, by whom it comes from: enemies, allies, the user itself. */
  readonly sum: { foes: number; friends: number; self: number };
  /** The skill's payoff while its own effects are weighed (D28); null without one, and for the payoff's own effects. */
  payoff: PayoffCast | null;
  /** Told what the skill leaves behind; null when nobody asks. */
  readonly out: Outcome | null;
}

function chosen(cast: Cast, who: EffectWho, struck?: Unit): Unit[] {
  const me = cast.sit.me;
  switch (who) {
    case "self":
      return [me];
    case "target": {
      const unit = struck ?? cast.primary;
      return unit ? [unit] : [];
    }
    case "enemies":
      return cast.foes;
    case "allies":
      return cast.selfIn ? [me, ...cast.friends] : cast.friends;
    case "otherEnemies":
      return cast.foes.filter((u) => u.id !== cast.primary?.id && u.id !== struck?.id);
  }
}

/**
 * Adds worth to the side of the unit it is about. What a unit does to itself
 * on purpose (`to: "self"`) is its own business; what reaches it as one of
 * the allies counts as help.
 */
function credit(cast: Cast, who: EffectWho, unit: Unit, worth: number): void {
  const me = cast.sit.me;
  if (unit.team !== me.team) cast.sum.foes += worth;
  else if (unit.id === me.id && who === "self") cast.sum.self += worth;
  else cast.sum.friends += worth;
}

function gain(cast: Cast, resource: string, amount: number, max: number): number {
  const held = cast.pool[resource] ?? 0;
  const gained = clamp(amount, 0, Math.max(0, max - held));
  cast.pool[resource] = held + gained;
  return gained;
}

function healWorth(target: Unit, amount: number): number {
  const restored = Math.min(Math.round(amount), target.maxHp - target.hp);
  if (restored <= 0) return 0;
  const health = target.hp / target.maxHp;
  if (restored < amount * WASTE && health > SAFE) return 0;
  return restored * (1 + Math.max(0, SAFE - health) / SAFE);
}

export const carriesAny = (unit: Unit, statuses: readonly string[]): boolean =>
  unit.statuses.some((s) => statuses.includes(s.status));

/**
 * True when the skill's payoff holds as it reaches `unit`: the unit carries
 * one of its statuses, or the user does for a payoff on itself. Read from the
 * fight as it is when the skill is used: what the skill applies on the way
 * does not count.
 */
function payoffHolds(cast: Cast, unit: Unit): boolean {
  const summary = cast.payoff?.summary;
  if (!summary) return false;
  return carriesAny(summary.on === "self" ? cast.sit.me : unit, summary.statuses);
}

/** The payoff's damage multiplier on `unit`: 1 when there is none or it does not hold. */
const payoffDamage = (cast: Cast, unit: Unit): number =>
  cast.payoff && payoffHolds(cast, unit) ? cast.payoff.summary.damage : 1;

/** The skill does something to `unit` with this chance: where the payoff holds, it now counts. */
function reach(cast: Cast, unit: Unit, chance: number): void {
  const payoff = cast.payoff;
  if (!payoff || chance <= 0 || !payoffHolds(cast, unit)) return;
  const bearer = payoff.summary.on === "self" ? cast.sit.me : unit;
  payoff.paid.set(bearer.id, Math.max(payoff.paid.get(bearer.id) ?? 0, chance));
}

/**
 * Once the skill's own effects are weighed: the payoff's extra effects on
 * each carrier the skill reached, the setup it uses up and the action points
 * it gives back.
 */
function settlePayoff(cast: Cast): void {
  const payoff = cast.payoff;
  if (!payoff || payoff.paid.size === 0) return;
  const { sit, out } = cast;
  const { summary, paid } = payoff;
  const { statuses } = indexContent(sit.content);
  // The payoff's own effects never pay off again.
  cast.payoff = null;

  let surest = 0;
  for (const [id, chance] of paid) {
    const bearer = id === sit.me.id ? sit.me : sit.state.units[id];
    if (!bearer) continue;
    surest = Math.max(surest, chance);
    for (const effect of summary.effects) {
      weigh(cast, effect, summary.on === "self" ? undefined : bearer, chance);
    }
    if (!summary.consumes) continue;
    // What is used up is no longer there: for the bearer, and for whoever waited for it.
    for (const carried of bearer.statuses) {
      if (!summary.statuses.includes(carried.status)) continue;
      const status = statuses.get(carried.status);
      if (!status) continue;
      const left = turnsAhead(sit, bearer, carried);
      const without: Unit = { ...bearer, statuses: [] };
      const lost =
        (left > 0
          ? statusEffect(sit, cast.from, status, bearer, left, carried.potency, carried.charges)
          : 0) + setUpWorth(sit, cast.from, without, status.id, left);
      const good = (status.polarity === "buff") === (bearer.team === sit.me.team);
      const share = chance * (bearer.team === sit.me.team ? 1 : standingShare(sit, bearer));
      credit(
        cast,
        bearer.id === sit.me.id ? "self" : "target",
        bearer,
        (good ? -lost : lost) * share,
      );
      if (out && chance >= LIKELY) out.removed.push({ unit: bearer.id, status: carried.status });
    }
  }
  if (summary.refund > 0 && surest > 0) {
    cast.sum.self += summary.refund * actionPointWorth(sit, sit.me) * surest;
    if (out && surest >= LIKELY) out.refund += summary.refund;
  }
}

/** What a terrain effect is worth on one hex. */
function terrainWorth(
  cast: Cast,
  terrain: Terrain,
  potency: number,
  turns: number,
  h: Hex,
): number {
  const { sit } = cast;
  const me = sit.me;
  // Laid over ground it reacts with, the two cancel or change: not weighed.
  const under = sit.state.arena.terrain[hexKey(h)];
  if (under && terrain.reactions?.some((r) => r.with === under.terrain)) return 0;
  // The same ground again: only the turns it adds count.
  const fresh = under?.terrain === terrain.id ? clamp((turns - under.turnsLeft) / turns, 0, 1) : 1;
  if (fresh <= 0) return 0;

  const cell = sit.grid.cell(h);
  const other = cell >= 0 ? sit.unitAt[cell] : undefined;
  const occupant = hexEquals(h, cast.from) ? me : other?.id === me.id ? undefined : other;

  if (occupant) {
    // Whoever stands there starts its next turn on it.
    let harm = 0;
    for (const rule of terrain.rules ?? []) {
      if (rule.on.includes("turnStart")) {
        harm += terrainRuleWorth(sit, cast.from, rule, potency, occupant);
      }
    }
    if (occupant.team === me.team) return -FRIENDLY * harm * fresh;
    // An enemy left standing on it: what the ground does, and what it sets up for an ally.
    const setUp = groundSetUpWorth(sit, occupant, terrain.id, under?.terrain);
    return (harm + setUp) * fresh * standingShare(sit, occupant);
  }

  // An empty hex: a trap or difficult ground for whoever comes through, worth more the closer the enemy.
  let nearest: Unit | null = null;
  let distance = FAR;
  for (const e of sit.enemies) {
    const d = hexDistance(h, e.position);
    if (d < distance) [nearest, distance] = [e, d];
  }
  if (!nearest) return 0;
  let harm = 0;
  for (const rule of terrain.rules ?? []) {
    if (rule.on.includes("enter")) harm += terrainRuleWorth(sit, cast.from, rule, potency, nearest);
  }
  harm += HEX_OF_MOVEMENT * output(sit, nearest) * ((terrain.moveCost ?? 1) - 1);
  const nearness = distance <= 1 ? 1 : distance <= 2 ? 0.6 : distance <= 4 ? 0.3 : 0.1;
  return TRAP * harm * nearness * fresh;
}

/**
 * Weighs one effect. `struck` and `weight` are set inside `onHit` and for a
 * payoff's effects: the unit the strike hit or the payoff held for, and the
 * chance that it did. Returns false when the rest of the skill would not
 * happen.
 */
function weigh(cast: Cast, effect: EffectSummary, struck?: Unit, weight = 1): boolean {
  const { sit, out } = cast;
  const { content, me } = sit;

  switch (effect.type) {
    case "strike": {
      let units = chosen(cast, effect.to, struck).filter((u) => u.id !== me.id);
      if (effect.limit !== undefined) {
        const distance = (u: Unit) => hexDistance(cast.from, u.position);
        units = [...units]
          .sort((a, b) => distance(a) - distance(b) || (a.id < b.id ? -1 : 1))
          .slice(0, effect.limit);
      }
      for (const unit of units) {
        const boost = payoffDamage(cast, unit);
        const hit = expectedStrike(
          sit,
          { hex: cast.from, resources: cast.pool },
          unit,
          boost === 1 ? effect : { ...effect, multiplier: effect.multiplier * boost },
        );
        if (unit.team === me.team) {
          cast.sum.friends -= FRIENDLY * hit.amount * hit.chance * weight;
          if (out) tally(out.hurt, unit.id, hit.amount * hit.chance * weight);
        } else {
          const share = weight * standingShare(sit, unit);
          const already = cast.hurt.get(unit.id) ?? 0;
          let worth = targetValue(sit, unit, hit, cast.from, true, already);
          if (!effect.splash) worth += hit.chance * riderValue(sit, unit);
          cast.sum.foes += worth * share;
          cast.hurt.set(unit.id, already + hit.amount * hit.chance);
          recordHit(out, unit, hit, already, share);
          if (!effect.splash) recordRiders(sit, out, unit, hit.chance * share);
        }
        // A strike that hits spends what the unit had built up for it.
        for (const resource of sit.strikeResources) cast.pool[resource] = 0;
        reach(cast, unit, weight * hit.chance);
        for (const next of effect.onHit) weigh(cast, next, unit, weight * hit.chance);
      }
      return true;
    }

    case "damage": {
      let amount = effect.amount;
      if (effect.perResource) {
        // The skill was read with what the unit held then; it may hold more or less by now.
        const { resource, perPoint } = effect.perResource;
        amount += perPoint * ((cast.pool[resource] ?? 0) - (sit.held[resource] ?? 0));
      }
      if (amount <= 0) return true;
      for (const unit of chosen(cast, effect.to, struck)) {
        if (unit.id === me.id) continue;
        const boosted = amount * payoffDamage(cast, unit);
        const key = `${unit.id}|${boosted}|${effect.kind}`;
        let dealt = sit.memo.damages.get(key);
        if (dealt === undefined) {
          dealt = damageEstimate(content, sit.state, me, unit, boosted, effect.kind);
          sit.memo.damages.set(key, dealt);
        }
        const hit = { amount: dealt, chance: 1 };
        if (unit.team === me.team) {
          cast.sum.friends -= FRIENDLY * dealt * weight;
          if (out) tally(out.hurt, unit.id, dealt * weight);
        } else {
          const share = weight * standingShare(sit, unit);
          const already = cast.hurt.get(unit.id) ?? 0;
          cast.sum.foes += targetValue(sit, unit, hit, cast.from, false, already) * share;
          cast.hurt.set(unit.id, already + dealt);
          recordHit(out, unit, hit, already, share);
        }
        reach(cast, unit, weight);
      }
      return true;
    }

    case "heal":
      for (const unit of chosen(cast, effect.to, struck)) {
        const worth = healWorth(unit, effect.amount);
        if (effect.to !== "self") reach(cast, unit, weight);
        if (out && weight >= LIKELY) tally(out.healed, unit.id, effect.amount);
        if (unit.team !== me.team) {
          cast.sum.foes -= worth * weight;
        } else if (worth > 0) {
          credit(cast, effect.to, unit, worth * weight);
          // A heal that restores HP feeds the healer's passives (devotion).
          for (const g of sit.gainsOnHeal) {
            const gained = gain(cast, g.resource, g.amount, g.max);
            cast.sum.friends += resourceWorth(sit, g.resource) * gained * weight;
          }
        }
      }
      return true;

    case "status": {
      const status = indexContent(content).statuses.get(effect.status);
      if (!status) return true;
      // An aura is kept for when it reaches somebody else, as long as there is somebody else.
      const alone =
        cast.read.wide &&
        effect.to === "allies" &&
        cast.friends.length === 0 &&
        sit.allies.length > 0;
      for (const unit of chosen(cast, effect.to, struck)) {
        if (alone && unit.id === me.id) continue;
        if (effect.to !== "self") reach(cast, unit, weight);
        const foe = unit.team !== me.team;
        const share = weight * (foe ? standingShare(sit, unit) : 1);
        const worth = statusWorth(
          sit,
          cast.from,
          status,
          unit,
          effect.turns,
          effect.potency,
          effect.charges,
        );
        const good = (status.polarity === "buff") === (unit.team === me.team);
        // It may also be what an ally's rule, or somebody's payoff, waits for.
        const setUp = setUpWorth(sit, cast.from, unit, status.id, effect.turns);
        credit(cast, effect.to, unit, ((good ? worth : -worth) + setUp) * share);
        if (out) {
          out.applied.push({
            unit: unit.id,
            status: status.id,
            turns: effect.turns,
            potency: effect.potency,
            ...(effect.charges !== undefined ? { charges: effect.charges } : {}),
            chance: share,
          });
          if (foe) tally(out.lingering, unit.id, ((good ? worth : -worth) + setUp) * share);
        }
      }
      return true;
    }

    case "terrain": {
      const terrain = indexContent(content).terrains.get(effect.terrain);
      if (!terrain) return true;
      for (const h of effect.at === "area" ? cast.area : [cast.target]) {
        const worth = terrainWorth(cast, terrain, effect.potency, effect.turns, h);
        if (worth < 0) cast.sum.friends += worth * weight;
        else cast.sum.foes += worth * weight;
        if (out && weight >= LIKELY) {
          out.terrain.push({
            hex: h,
            terrain: terrain.id,
            turns: effect.turns,
            potency: effect.potency,
          });
        }
      }
      return true;
    }

    case "push":
      for (const unit of chosen(cast, effect.to, struck)) {
        if (unit.id === me.id) continue;
        reach(cast, unit, weight);
        const worth = PUSHED * output(sit, unit) * Math.min(effect.distance, 2);
        const share = weight * (unit.team === me.team ? 1 : standingShare(sit, unit));
        credit(cast, effect.to, unit, (unit.team === me.team ? -worth : worth) * share);
      }
      return true;

    case "cleanse":
      // Worth something for each status it would actually take off a friend.
      for (const unit of chosen(cast, effect.to, struck)) {
        if (effect.to !== "self") reach(cast, unit, weight);
        if (unit.team !== me.team) continue;
        const lifted = unit.statuses.filter((s) => effect.statuses.includes(s.status));
        credit(cast, effect.to, unit, PUSHED * output(sit, unit) * lifted.length * weight);
        if (out && weight >= LIKELY) {
          for (const s of lifted) out.removed.push({ unit: unit.id, status: s.status });
        }
      }
      return true;

    case "gainResource": {
      const max = resourceMax(content, me, effect.resource);
      const gained = gain(cast, effect.resource, effect.amount, max);
      cast.sum.self += resourceWorth(sit, effect.resource) * gained * weight;
      return true;
    }

    case "spendResource":
      // What it bought was counted where it was spent.
      cast.pool[effect.resource] = 0;
      return true;

    case "dash": {
      if (!cast.primary || cast.primary.id === me.id) return false;
      const runner: Unit = { ...me, position: cast.from };
      const path = dashPath(standingAt(sit, cast.from), runner, cast.primary.position);
      if (!path) return false;
      let entered = 0;
      let stopped = false;
      for (const h of path.slice(1)) {
        const { harm, stops } = enterHarm(sit, h);
        cast.sum.self -= harm;
        cast.from = h;
        entered++;
        if (stops) {
          stopped = true;
          break;
        }
      }
      if (effect.gain) {
        const { resource, perHex } = effect.gain;
        gain(cast, resource, entered * perHex, resourceMax(content, me, resource));
      }
      // A run that is cut short ends the skill there.
      return !stopped;
    }
  }
}

export interface SkillWorth {
  value: number;
  /** The same before what the skill costs is taken off, and when it is 0 or less: how much harm it would do. */
  raw: number;
  /** Where the user ends up when the skill moves it (a dash); null when it stays put. */
  endsAt: Hex | null;
}

/**
 * What using a skill from a standpoint, aimed at `target`, is worth. A value
 * of 0 or less = do not. `out` is told what the use leaves behind.
 */
export function skillValue(
  sit: Situation,
  read: SkillRead,
  at: Standpoint,
  target: Hex,
  area: readonly Hex[],
  out: Outcome | null = null,
): SkillWorth {
  const { me, profile } = sit;
  const foes: Unit[] = [];
  const friends: Unit[] = [];
  let selfIn = false;
  for (const h of area) {
    if (hexEquals(h, at.hex)) {
      selfIn = true;
      continue;
    }
    const cell = sit.grid.cell(h);
    const unit = cell >= 0 ? sit.unitAt[cell] : undefined;
    if (!unit || unit.id === me.id) continue;
    (unit.team === me.team ? friends : foes).push(unit);
  }
  const targetCell = sit.grid.cell(target);
  const onTarget = targetCell >= 0 ? sit.unitAt[targetCell] : undefined;
  const cast: Cast = {
    sit,
    read,
    from: at.hex,
    pool: { ...at.resources },
    target,
    area,
    primary: hexEquals(target, at.hex) ? me : onTarget?.id === me.id ? undefined : onTarget,
    foes,
    friends,
    selfIn,
    hurt: new Map(),
    sum: { foes: 0, friends: 0, self: 0 },
    payoff: read.payoff ? { summary: read.payoff, paid: new Map() } : null,
    out,
  };
  let done = true;
  for (const effect of read.effects) {
    done = weigh(cast, effect);
    if (!done) break;
  }
  if (cast.payoff) {
    // A payoff on the user itself counts for any use that went through.
    if (done && cast.payoff.summary.on === "self") reach(cast, me, 1);
    settlePayoff(cast);
  }
  if (out) out.pool = cast.pool;

  // With several enemies still up, an area skill that takes time or mana to
  // get back is kept for when it catches two.
  const scarce = read.cooldown > 1 || read.mana > 0;
  const saved = read.wide && scarce && foes.length < 2 && sit.enemies.length > 1 ? SAVE_AREA : 1;
  const against = cast.sum.foes > 0 ? cast.sum.foes * saved : cast.sum.foes;
  const value =
    against * profile.aggression +
    cast.sum.friends * profile.helpfulness +
    cast.sum.self * profile.aggression;
  return {
    // A small cost for the cooldown, the mana and the action points, so that equal options prefer the cheaper one.
    value: value > 0 ? value - (0.05 * read.cooldown + 0.02 * read.mana + AP_COST * read.ap) : 0,
    raw: value,
    endsAt: hexEquals(cast.from, at.hex) ? null : cast.from,
  };
}
