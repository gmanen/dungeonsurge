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
 * A state put on an enemy is also worth what it sets up: the rules of the
 * unit's allies whose trigger waits for it (D23).
 */
import {
  indexContent,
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
import { damageEstimate, type EffectSummary } from "../combat/skill-effects.ts";
import { statusDamageMultiplier, statusRules } from "../combat/statuses.ts";
import type { Unit } from "../combat/types.ts";
import { FAR, mobility, standingAt, type AllyRule, type Situation } from "./situation.ts";
import { loadoutShapes, readSkill, type SkillRead } from "./skills.ts";

/** Finishing an enemy: a flat bonus plus this many of the hits it would have dealt. */
const KILL = 3;
const KILL_HITS = 1.5;
/** An area skill that would catch a single enemy while others are still up is mostly wasted. */
const SAVE_AREA = 0.6;
/** Worth of a status whose data says nothing of what it does, as a share of its bearer's basic attack. */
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
/** Worth of taking a hex of movement from a unit for a turn, as a share of its basic attack. */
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
/** Worth of pushing an enemy one hex, as a share of its basic attack. */
const PUSHED = 0.1;
/** Walking into something that would down the unit. */
const DEADLY = 1000;
/**
 * A state that sets an ally's rule off is worth this share of what the rule
 * then adds: the ally may miss, be kept busy or come too late.
 */
const SET_UP = 0.6;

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

// ---------------------------------------------------------------------------
// Units

/** Raw damage of a unit's basic attack: how much it matters in the fight. */
export function power(sit: Situation, unit: Unit): number {
  let raw = sit.memo.powers.get(unit.id);
  if (raw === undefined) {
    sit.memo.powers.set(unit.id, (raw = attackDamage(sit.content, unit.attack, unit.stats)));
  }
  return raw;
}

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
    total += damageAfterArmor(sit.content, power(sit, o), unit.armor, "physical");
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
  let worth = 1 + p.focus * (1 - target.hp / target.maxHp);
  if (p.flanked > 0 && sit.engaged.has(target.id)) worth += p.flanked;
  if (p.isolated > 0 && sit.isolated.has(target.id)) worth += p.isolated;
  if (weapon && p.rear > 0) worth += p.rear * REAR[attackArc(sit.content, from, target)];
  let value = Math.min(hit.amount, left) * worth;
  if (hit.amount >= left) value += KILL + KILL_HITS * power(sit, target);
  return value * hit.chance;
}

/**
 * What a weapon hit on `target` brings besides its damage: the coating on
 * the unit's weapon and the on-hit effects of its gear.
 */
function riderValue(sit: Situation, target: Unit): number {
  const { content, me } = sit;
  let value = sit.memo.riders.get(target.id);
  if (value !== undefined) return value;
  value = 0;
  const { statuses } = indexContent(content);
  const applied = (apply: OnHitApply): number => {
    if (apply.type !== "status") return 0;
    const status = statuses.get(apply.status);
    if (!status) return 0;
    return (
      statusWorth(sit, me.position, status, target, apply.turns, apply.potency) +
      setUpWorth(sit, target, opensWithStatus(status.id, target))
    );
  };
  for (const { instance, rule } of statusRules(content, me, "coating")) {
    value += applied({
      type: "status",
      status: rule.status,
      turns: rule.turns,
      potency: instance.potency,
    });
  }
  for (const effect of me.onHit) value += effect.chance * applied(effect.apply);
  sit.memo.riders.set(target.id, value);
  return value;
}

/** What a basic attack on `target` from a standpoint is worth. */
export function attackValue(sit: Situation, at: Standpoint, target: Unit): number {
  const hit = expectedStrike(sit, at, target, {});
  const value = targetValue(sit, target, hit, at.hex, true) + hit.chance * riderValue(sit, target);
  return value * sit.profile.aggression;
}

// ---------------------------------------------------------------------------
// Statuses, terrain, resources

/**
 * What a status is worth on its bearer, whichever side that is good for:
 * the sum of what its rules and flags do over its duration.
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
        worth += HEX_OF_MOVEMENT * power(sit, bearer) * hexes * lasting * matters;
        break;
      }
      case "damageDealt":
      case "hitChance":
        worth +=
          Math.abs(potency * rule.perPotency) *
          power(sit, bearer) *
          lasting *
          closeness(sit, bearer, at);
        break;
      case "damageTaken":
        worth += Math.abs(potency * rule.perPotency) * pressure(sit, bearer, at) * lasting;
        break;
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
        worth += power(sit, bearer) * turns;
        break;
      case "root":
        worth +=
          power(sit, bearer) * turns * (mustWalk(sit, bearer, at) ? ROOTED : ROOTED_IN_REACH);
        break;
      case "taunt":
        // Pointless when there is nobody else it could have gone for.
        if (opponentsOf(sit, bearer).length > 1) worth += PROVOKED * power(sit, bearer) * lasting;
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

  if (!status.rules && !status.flags) worth = UNKNOWN_EFFECT * power(sit, bearer);

  // Statuses refresh, they do not stack: only the turns it adds count. The
  // turn in progress does not count for the unit whose turn it is.
  const carried = bearer.statuses.find((s) => s.status === status.id);
  if (carried) {
    const left = carried.turnsLeft - (bearer.id === me.id ? 1 : 0);
    worth *= clamp((turns - left) / turns, 0, 1);
  }
  return worth;
}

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
// Setting up an ally's rule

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

/**
 * What an ally's rule would add if it were used on `target`: the damage it
 * deals beyond the basic attack the ally would have made anyway. A rule that
 * deals none counts like an effect the data says nothing about.
 */
function ruleGain(sit: Situation, rule: AllyRule, target: Unit): number {
  const { content, state } = sit;
  const { ally, read } = rule;
  const chance = strikeHitChance(content, ally, target);
  let dealt = 0;
  for (const effect of read.effects) {
    if (effect.type === "strike" && effect.to !== "self") {
      dealt +=
        chance *
        strikeEstimate(content, state, ally, target, {
          multiplier: effect.multiplier,
          ...(effect.flankMultiplier !== undefined
            ? { flankMultiplier: effect.flankMultiplier }
            : {}),
          withBlock: true,
        });
    } else if (effect.type === "damage" && effect.to !== "self") {
      dealt += damageEstimate(content, state, ally, target, effect.amount, effect.kind);
    }
  }
  if (dealt <= 0) return UNKNOWN_EFFECT * power(sit, target);
  const anyway = chance * strikeEstimate(content, state, ally, target, { withBlock: true });
  return Math.max(0, Math.min(dealt, target.hp) - anyway);
}

/**
 * What putting an enemy in a new state is worth besides the state itself:
 * the rules of the unit's allies that wait for it ("when an enemy is Weak,
 * strike it for heavy damage") and that those allies could apply on their
 * next turn. `opens` picks the trigger conditions the new state meets. Each
 * ally counts once, for its best rule.
 */
function setUpWorth(
  sit: Situation,
  target: Unit,
  opens: (condition: TriggerCondition) => boolean,
): number {
  if (target.team === sit.me.team) return 0;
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

// ---------------------------------------------------------------------------
// Skills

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

/** What a terrain effect is worth on one hex. */
function terrainWorth(cast: Cast, terrain: Terrain, potency: number, h: Hex): number {
  const { sit } = cast;
  const me = sit.me;
  // Laid over ground it reacts with, the two cancel or change: not weighed.
  const under = sit.state.arena.terrain[hexKey(h)];
  if (under && terrain.reactions?.some((r) => r.with === under.terrain)) return 0;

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
    if (occupant.team === me.team) return -FRIENDLY * harm;
    // An enemy left standing on it: what the ground does, and what it sets up for an ally.
    return harm + setUpWorth(sit, occupant, opensWithTerrain(terrain.id, under?.terrain));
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
  harm += HEX_OF_MOVEMENT * power(sit, nearest) * ((terrain.moveCost ?? 1) - 1);
  const nearness = distance <= 1 ? 1 : distance <= 2 ? 0.6 : distance <= 4 ? 0.3 : 0.1;
  return TRAP * harm * nearness;
}

/**
 * Weighs one effect. `struck` and `weight` are set inside `onHit`: the unit
 * the strike hit, and the chance that it did. Returns false when the rest of
 * the skill would not happen.
 */
function weigh(cast: Cast, effect: EffectSummary, struck?: Unit, weight = 1): boolean {
  const { sit } = cast;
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
        const hit = expectedStrike(sit, { hex: cast.from, resources: cast.pool }, unit, effect);
        if (unit.team === me.team) {
          cast.sum.friends -= FRIENDLY * hit.amount * hit.chance * weight;
        } else {
          const already = cast.hurt.get(unit.id) ?? 0;
          let worth = targetValue(sit, unit, hit, cast.from, true, already);
          if (!effect.splash) worth += hit.chance * riderValue(sit, unit);
          cast.sum.foes += worth * weight;
          cast.hurt.set(unit.id, already + hit.amount * hit.chance);
        }
        // A strike that hits spends what the unit had built up for it.
        for (const resource of sit.strikeResources) cast.pool[resource] = 0;
        for (const next of effect.onHit) weigh(cast, next, unit, weight * hit.chance);
      }
      return true;
    }

    case "damage": {
      let amount = effect.amount;
      if (effect.perResource) {
        const { resource, perPoint } = effect.perResource;
        amount += perPoint * ((cast.pool[resource] ?? 0) - (me.resources[resource] ?? 0));
      }
      if (amount <= 0) return true;
      for (const unit of chosen(cast, effect.to, struck)) {
        if (unit.id === me.id) continue;
        const key = `${unit.id}|${amount}|${effect.kind}`;
        let dealt = sit.memo.damages.get(key);
        if (dealt === undefined) {
          dealt = damageEstimate(content, sit.state, me, unit, amount, effect.kind);
          sit.memo.damages.set(key, dealt);
        }
        if (unit.team === me.team) {
          cast.sum.friends -= FRIENDLY * dealt * weight;
        } else {
          const already = cast.hurt.get(unit.id) ?? 0;
          const hit = { amount: dealt, chance: 1 };
          cast.sum.foes += targetValue(sit, unit, hit, cast.from, false, already) * weight;
          cast.hurt.set(unit.id, already + dealt);
        }
      }
      return true;
    }

    case "heal":
      for (const unit of chosen(cast, effect.to, struck)) {
        const worth = healWorth(unit, effect.amount);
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
        credit(cast, effect.to, unit, (good ? worth : -worth) * weight);
        // On an enemy it may also be what an ally's rule waits for.
        cast.sum.foes += setUpWorth(sit, unit, opensWithStatus(status.id, unit)) * weight;
      }
      return true;
    }

    case "terrain": {
      const terrain = indexContent(content).terrains.get(effect.terrain);
      if (!terrain) return true;
      for (const h of effect.at === "area" ? cast.area : [cast.target]) {
        const worth = terrainWorth(cast, terrain, effect.potency, h);
        if (worth < 0) cast.sum.friends += worth * weight;
        else cast.sum.foes += worth * weight;
      }
      return true;
    }

    case "push":
      for (const unit of chosen(cast, effect.to, struck)) {
        if (unit.id === me.id) continue;
        const worth = PUSHED * power(sit, unit) * Math.min(effect.distance, 2);
        credit(cast, effect.to, unit, (unit.team === me.team ? -worth : worth) * weight);
      }
      return true;

    case "cleanse":
      // Worth something for each status it would actually take off a friend.
      for (const unit of chosen(cast, effect.to, struck)) {
        if (unit.team !== me.team) continue;
        const removed = unit.statuses.filter((s) => effect.statuses.includes(s.status)).length;
        credit(cast, effect.to, unit, PUSHED * power(sit, unit) * removed * weight);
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
  /** Where the user ends up when the skill moves it (a dash); null when it stays put. */
  endsAt: Hex | null;
}

/** What using a skill from a standpoint, aimed at `target`, is worth. A value of 0 or less = do not. */
export function skillValue(
  sit: Situation,
  read: SkillRead,
  at: Standpoint,
  target: Hex,
  area: readonly Hex[],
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
  };
  for (const effect of read.effects) if (!weigh(cast, effect)) break;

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
    // A small cost for the cooldown and the mana, so that equal options prefer the cheaper one.
    value: value > 0 ? value - (0.05 * read.cooldown + 0.02 * read.mana) : 0,
    endsAt: hexEquals(cast.from, at.hex) ? null : cast.from,
  };
}
