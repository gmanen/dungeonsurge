/**
 * Everything the planner knows about the fight when it picks a command,
 * gathered once per command from the state and the engine's queries.
 */
import type { Content, TriggerCondition } from "@dungeonsurge/content";
import { hexDistance, type Hex } from "../hex.ts";
import { strikeEstimate, strikeHitChance } from "../combat/attack.ts";
import { critChance } from "../combat/formulas.ts";
import { attribute, passiveRules, resourceMax } from "../combat/passives.ts";
import {
  arenaGrid,
  canTarget,
  currentUnit,
  hasStatusFlag,
  leaderFocus,
  livingUnits,
  UNREACHABLE,
  walkDistances,
  walkField,
  type ArenaGrid,
  type Reach,
} from "../combat/query.ts";
import { skillBlocker } from "../combat/skills.ts";
import { actionPointsPerTurn, attackCost, effectiveMovement } from "../combat/statuses.ts";
import type { CombatState, TurnState, Unit } from "../combat/types.ts";
import {
  asCompanion,
  atRound,
  isFrontLiner,
  preferredReach,
  profileOf,
  withoutFrontLine,
  type Profile,
} from "./profiles.ts";
import { isHelpful, readLoadout, type SkillRead } from "./skills.ts";

/** Hexes that stand in for "cannot get there". */
export const FAR = 30;

/** A job resource the unit gains from something it does, up to its pool. */
export interface ResourceGain {
  resource: string;
  amount: number;
  max: number;
}

/** A rule one of the unit's allies carries: a loadout skill that waits for its trigger (D23). */
export interface AllyRule {
  ally: Unit;
  read: SkillRead;
  trigger: readonly TriggerCondition[];
}

/** A skill with a payoff (D28) that somebody on the unit's side, itself included, could use on its next turn. */
export interface Exploit {
  user: Unit;
  read: SkillRead;
}

/** Answers worked out once per command and reused while plans are weighed. */
export interface Memo {
  /** The rules its allies could apply on their next turn; null until somebody asks. */
  allyRules: AllyRule[] | null;
  /** The payoffs its side could cash in on its next turns; null until somebody asks. */
  exploits: Exploit[] | null;
  /** Whether a skill's trigger holds on a unit other than the user: it does not depend on where the user stands. */
  triggers: Map<string, boolean>;
  /** Cells worth aiming each ground skill at. */
  aims: Map<string, Set<number>>;
  /** For each of the unit's skills, its skills with a payoff (D28) that it could open and still pay for this turn. */
  openers: Map<string, SkillRead[]>;
  strikes: Map<string, number>;
  hitChances: Map<string, number>;
  damages: Map<string, number>;
  powers: Map<string, number>;
  mobility: Map<string, number>;
  blows: Map<string, number>;
  riders: Map<string, number>;
  resourceWorth: Map<string, number>;
  enterHarm: Map<number, { harm: number; stops: boolean }>;
  pools: Map<number, Readonly<Record<string, number>>>;
}

export interface Situation {
  content: Content;
  state: CombatState;
  turn: TurnState;
  me: Unit;
  grid: ArenaGrid;
  /** Standing enemies, hidden ones included: they still threaten. */
  enemies: Unit[];
  /** Enemies the unit may aim at: not the hidden ones, and only its taunter while it is taunted. */
  targets: Unit[];
  /** Standing allies other than `me`. */
  allies: Unit[];
  /** Standing unit on each cell. */
  unitAt: Array<Unit | undefined>;
  profile: Profile;
  /** The unit's loadout as it reads it, numbers included. */
  skills: SkillRead[];
  /** The job resources the unit held when `skills` was read: what their numbers assume. */
  held: Readonly<Record<string, number>>;
  /** Skills that can be used right now. */
  usable: SkillRead[];
  /** True when the unit can pay for a basic attack right now (D29). */
  strikes: boolean;
  /** True until the unit has spent an action point this turn. */
  fresh: boolean;
  /** Mana kept back for a heal: skills that do not heal leave at least this much. */
  reserve: number;
  /** The cheapest thing the unit could ever spend action points on: with less left, it is done acting. */
  cheapest: number;
  /**
   * While a turn is planned ahead (`turn.ts`): the chance that each unit is
   * already down by what the plan did before, and the worth the plan was
   * credited for what lingers on each enemy (lost if it then downs it). Both
   * are empty when the fight is read as it is.
   */
  down: Map<string, number>;
  credit: Map<string, number>;
  /** How far the unit likes to fight from. */
  reach: number;
  /** Ambushers: true while waiting for a target to come close. */
  holding: boolean;
  /**
   * Movement from each cell to the nearest cell it could fight from; null
   * while holding. A companion reads it for `goal` alone.
   */
  toFight: Int16Array | null;
  /** The ally the unit hides behind, and how far that ally is from its nearest enemy. */
  frontLine: { unit: Unit; toEnemy: number } | null;
  /** Companions (`companion.ts`): the leader the unit follows; null for everybody else. */
  leader: Unit | null;
  /**
   * Companions: the enemy its leader is after, which it closes in on: the
   * leader's focus, or the enemy nearest to the leader before it has one.
   */
  goal: Unit | null;
  /** How far the unit's helpful skills reach. */
  helpRange: number;
  /** Movement to a fighting cell of the fellow front-liner closest to the fight; null when nobody is waited for. */
  packLead: number | null;
  /** Walking distances from each enemy, for profiles that care about being reached. */
  enemyFields: Map<string, Int16Array>;
  /** What each enemy's basic attacks are expected to do to `me` in a turn. */
  threat: Map<string, number>;
  /** Enemies with none of their friends within two hexes. */
  isolated: Set<string>;
  /** Enemies standing next to one of the unit's allies. */
  engaged: Set<string>;
  /** Where the unit can walk this turn, as the `move` command would (the engine's `walkDistances`). */
  walk: Map<string, Reach>;
  /** True once the unit has walked this turn. */
  moved: boolean;
  /** What walking a hex and healing somebody give the unit (momentum, devotion...). */
  gainsOnMove: ResourceGain[];
  gainsOnHeal: ResourceGain[];
  /** Resources the unit's next weapon strike that hits spends for extra damage. */
  strikeResources: string[];
  /** Average share a critical hit adds to the unit's weapon strikes: 1 = none. */
  critBonus: number;
  memo: Memo;
}

const critBonusOf = (content: Content, unit: Unit): number =>
  1 + critChance(content, unit.stats) * (content.rules.combat.crit.multiplier - 1);

/**
 * Reads the fight for the unit whose turn it is. With `leader`, the unit is
 * read as a companion of that leader: it hides behind the leader rather than
 * behind whoever is in front, it keeps no mana back, and the place it makes
 * for is where it can get at the leader's enemy.
 */
export function survey(content: Content, state: CombatState, leader?: Unit): Situation | null {
  const me = currentUnit(state);
  const turn = state.turn;
  if (!me || !turn) return null;

  const grid = arenaGrid(state.arena);
  const living = livingUnits(state);
  const enemies = living.filter((u) => u.team !== me.team);
  const allies = living.filter((u) => u.team === me.team && u.id !== me.id);
  const targets = enemies.filter((e) => canTarget(state, me, e));
  const unitAt: Array<Unit | undefined> = new Array(grid.size).fill(undefined);
  for (const u of living) {
    const cell = grid.cell(u.position);
    if (cell >= 0) unitAt[cell] = u;
  }

  const skills = readLoadout(content, me);
  const reach = preferredReach(me, skills);
  let profile = profileOf(content, me, skills);

  const nearestEnemy = (h: Hex) =>
    enemies.reduce((best, e) => Math.min(best, hexDistance(h, e.position)), FAR);

  let frontLine: Situation["frontLine"] = null;
  if (leader) {
    profile = asCompanion(profile);
    if (profile.staysBehind > 0) {
      frontLine = { unit: leader, toEnemy: nearestEnemy(leader.position) };
    }
  } else if (profile.staysBehind > 0) {
    // The front line: the ally nearest to the enemy among those who do not hide themselves.
    for (const ally of allies) {
      if (profileOf(content, ally).staysBehind > 0) continue;
      const toEnemy = nearestEnemy(ally.position);
      if (!frontLine || toEnemy < frontLine.toEnemy) frontLine = { unit: ally, toEnemy };
    }
    if (!frontLine) profile = withoutFrontLine(profile, reach);
  }
  profile = atRound(profile, state.round);

  // Keep enough mana for a heal before spending it on anything else. A
  // companion keeps none back: the order of its rules says what comes first.
  const healCosts = skills.filter((s) => s.use === "heal" && s.mana > 0).map((s) => s.mana);
  const reserve = healCosts.length > 0 && !leader ? Math.min(...healCosts) : 0;
  const usable = usableSkills(content, state, me, skills, reserve);
  const cheapest = skills.reduce((least, s) => Math.min(least, s.ap), attackCost(me));

  const isolated = new Set<string>();
  const engaged = new Set<string>();
  for (const e of enemies) {
    if (!enemies.some((o) => o.id !== e.id && hexDistance(o.position, e.position) <= 2)) {
      isolated.add(e.id);
    }
    if (allies.some((a) => hexDistance(a.position, e.position) <= 1)) engaged.add(e.id);
  }

  // Ambushers wait, unhurt, until patience runs out or a target wanders off alone.
  const prey = targets.length > 0 ? targets : enemies;
  const waiting = profile.patience > 0 && state.round <= profile.patience && me.hp >= me.maxHp;
  const lonely = waiting ? prey.filter((e) => isolated.has(e.id)) : [];
  const holding = waiting && lonely.length === 0;

  // A companion makes for its leader's enemy: the one the leader attacked
  // last, or the one nearest to the leader before that.
  let goal: Unit | null = null;
  if (leader) {
    goal = leaderFocus(state) ?? null;
    const toLeader = (e: Unit) => hexDistance(e.position, leader.position);
    for (const e of goal ? [] : prey) if (!goal || toLeader(e) < toLeader(goal)) goal = e;
  }
  const quarry = goal ? [goal] : lonely.length > 0 ? lonely : prey;

  let toFight: Int16Array | null = null;
  if (!holding && profile.approach > 0) {
    const quarryCells = quarry.map((e) => grid.cell(e.position));
    const sources: Hex[] = [];
    for (const cell of grid.open) {
      const occupant = unitAt[cell];
      if (occupant && occupant !== me) continue;
      const h = grid.hexes[cell] as Hex;
      for (let i = 0; i < quarry.length; i++) {
        const target = quarry[i] as Unit;
        if (hexDistance(h, target.position) <= reach && grid.sees(cell, quarryCells[i] as number)) {
          sources.push(h);
          break;
        }
      }
    }
    if (sources.length > 0) toFight = walkField(state, sources);
  }

  const enemyFields = new Map<string, Int16Array>();
  const threat = new Map<string, number>();
  for (const e of enemies) {
    // A stunned enemy loses its next turn.
    const blow = hasStatusFlag(e, "stun")
      ? 0
      : strikeEstimate(content, state, e, me, { withBlock: true }) *
        critBonusOf(content, e) *
        strikeHitChance(content, e, me);
    threat.set(e.id, blow * blowsPerTurn(content, e));
    if (profile.caution > 0) enemyFields.set(e.id, walkField(state, [e.position]));
  }

  let packLead: number | null = null;
  if (profile.cohesion > 0 && toFight && !leader) {
    for (const ally of allies) {
      if (!isFrontLiner(profileOf(content, ally))) continue;
      const steps = stepsIn(toFight, grid.cell(ally.position));
      packLead = packLead === null ? steps : Math.min(packLead, steps);
    }
  }

  const helpRange = skills
    .filter((s) => isHelpful(s) && s.targeting.target === "ally")
    .reduce((most, s) => Math.max(most, s.targeting.range), 1);

  const gains = (type: "gainOnMove" | "gainOnHeal"): ResourceGain[] =>
    passiveRules(content, me, type).map((p) => ({
      resource: p.rule.resource,
      amount: attribute(p.attributes, p.rule.type === "gainOnMove" ? p.rule.perHex : p.rule.amount),
      max: resourceMax(content, me, p.rule.resource),
    }));

  return {
    content,
    state,
    turn,
    me,
    grid,
    enemies,
    targets,
    allies,
    unitAt,
    profile,
    skills,
    held: me.resources,
    usable,
    strikes: canStrike(state, me),
    fresh: turn.actionPoints >= actionPointsPerTurn(content, me),
    reserve,
    cheapest,
    down: new Map(),
    credit: new Map(),
    reach,
    holding,
    toFight,
    frontLine,
    leader: leader ?? null,
    goal,
    helpRange,
    packLead,
    enemyFields,
    threat,
    isolated,
    engaged,
    walk: walkDistances(state, me.position, turn.movementLeft),
    moved: turn.movementLeft < effectiveMovement(content, me),
    gainsOnMove: gains("gainOnMove"),
    gainsOnHeal: gains("gainOnHeal"),
    strikeResources: passiveRules(content, me, "strikeBonus").map((p) => p.rule.resource),
    critBonus: critBonusOf(content, me),
    memo: {
      allyRules: null,
      exploits: null,
      triggers: new Map(),
      aims: new Map(),
      openers: new Map(),
      strikes: new Map(),
      hitChances: new Map(),
      damages: new Map(),
      powers: new Map(),
      mobility: new Map(),
      blows: new Map(),
      riders: new Map(),
      resourceWorth: new Map(),
      enterHarm: new Map(),
      pools: new Map(),
    },
  };
}

/** The skills of a loadout the unit could use right now: ready, paid for, and leaving the mana a heal needs. */
export function usableSkills(
  content: Content,
  state: CombatState,
  me: Unit,
  skills: readonly SkillRead[],
  reserve: number,
): SkillRead[] {
  if (!state.turn || state.turn.actionPoints <= 0) return [];
  return skills.filter(
    (s) =>
      skillBlocker(content, state, s.id) === null &&
      (s.use === "heal" || s.mana === 0 || me.mana - s.mana >= reserve),
  );
}

/** Basic attacks a unit can pay for in one of its turns (D29): at least one, so that nobody counts for nothing. */
export const blowsPerTurn = (content: Content, unit: Unit): number =>
  Math.max(1, Math.floor(actionPointsPerTurn(content, unit) / Math.max(1, attackCost(unit))));

/** True when the unit whose turn it is can pay for a basic attack (D29). */
export const canStrike = (state: CombatState, me: Unit): boolean =>
  state.turn !== null && state.turn.actionPoints >= attackCost(me);

/** The same fight with the current unit standing somewhere else, to ask the engine "what if". */
export const standingAt = (sit: Situation, h: Hex): CombatState => ({
  ...sit.state,
  units: { ...sit.state.units, [sit.me.id]: { ...sit.me, position: h } },
});

/** Movement from a cell to wherever a walk field leads; `FAR` when no way does. */
export const stepsIn = (field: Int16Array, cell: number): number => {
  const steps = field[cell] as number;
  return steps === UNREACHABLE ? FAR : steps;
};

/** Hexes the unit can walk in a turn with its current statuses. */
export function mobility(sit: Situation, unit: Unit): number {
  let hexes = sit.memo.mobility.get(unit.id);
  if (hexes === undefined) {
    sit.memo.mobility.set(unit.id, (hexes = effectiveMovement(sit.content, unit)));
  }
  return hexes;
}
