/**
 * The turn engine: creates fights and applies commands.
 *
 * Turn structure (GDD 6.8, D17): each round, standing units act once in
 * initiative order. On its turn a unit may move up to its movement, split as
 * it likes, and spend its action points on basic attacks and skills, as many
 * as they pay for (D29). Movement costs no action points.
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { hex, hexDirection, hexDistance, hexKey, type Hex } from "../hex.ts";
import { createRng } from "../rng.ts";
import { weaponStrike } from "./attack.ts";
import { beginCtx, finishCtx, type Ctx } from "./context.ts";
import {
  changeActionPoints,
  changeMana,
  dealDamage,
  gainResource,
  triggerTerrain,
} from "./effects.ts";
import { initiativeBase, manaRegen, maxHp, maxMana, movement } from "./formulas.ts";
import { travel } from "./movement.ts";
import { attribute, passiveMaxHp, passiveRules } from "./passives.ts";
import {
  actionPointsBlocker,
  canTarget,
  currentUnit,
  enemiesOf,
  getUnit,
  hasLineOfSight,
  hasStatusFlag,
  inArena,
  isBlocked,
  isHidden,
  livingUnits,
  tauntedBy,
  unitAt,
  walkDistances,
  type Reach,
} from "./query.ts";
import { useSkill } from "./skills.ts";
import { actionPointsPerTurn, attackCost, effectiveMovement, statusRules } from "./statuses.ts";
import type {
  CombatEvent,
  CombatSetup,
  CombatState,
  Command,
  CommandResult,
  TeamId,
  Unit,
  UnitId,
} from "./types.ts";

const ORIGIN = hex(0, 0);

/** Starts a fight. Throws if the setup is impossible (a unit on a wall, two on one hex...). */
export function createCombat(
  content: Content,
  setup: CombatSetup,
): { state: CombatState; events: CombatEvent[] } {
  const state: CombatState = {
    version: 1,
    rngState: 0,
    round: 0,
    arena: { radius: setup.arenaRadius, blocked: setup.blocked.map(hexKey), terrain: {} },
    units: {},
    order: [],
    turnIndex: -1,
    turn: null,
    winner: null,
  };

  const counters: Record<TeamId, number> = { players: 0, monsters: 0 };
  const taken = new Set<string>();
  for (const { spec, team, position, hp: startHp } of setup.units) {
    const key = hexKey(position);
    if (!inArena(state, position)) throw new Error(`${spec.name} starts outside the arena`);
    if (isBlocked(state, position)) throw new Error(`${spec.name} starts on a blocked hex`);
    if (taken.has(key)) throw new Error(`${spec.name} starts on an occupied hex`);
    taken.add(key);

    const id: UnitId = `${team === "players" ? "p" : "m"}${++counters[team]}`;
    const hp = maxHp(content, spec.stats, spec.level) + passiveMaxHp(content, spec);
    const mana = maxMana(content, spec.stats);
    const { perTurn, attack: attackPoints } = content.rules.combat.actionPoints;
    state.units[id] = {
      ...structuredSpec(spec),
      // D29: what a turn gives and what an attack costs are settled here, so
      // that the state alone says what a unit can still do.
      attack: { ...spec.attack, ap: spec.attack.ap ?? attackPoints },
      actionPoints: spec.actionPoints ?? perTurn,
      id,
      team,
      position,
      facing: hexDirection(position, ORIGIN),
      maxHp: hp,
      hp: startHp === undefined ? hp : Math.max(1, Math.min(hp, Math.round(startHp))),
      maxMana: mana,
      mana,
      movement: movement(content, spec.stats),
      cooldowns: {},
      statuses: [],
      // Job resources the unit has a pool for start empty.
      resources: Object.fromEntries(
        passiveRules(content, spec, "resource").map((p) => [p.rule.resource, 0]),
      ),
      downed: false,
    };
  }

  const ctx = beginCtx(content, { ...state, rngState: createRng(setup.seed).state });
  nextTurn(ctx);
  return finishCtx(ctx);
}

/**
 * Applies one command for the unit whose turn it is. Pure: the given state
 * is not modified. An illegal command changes nothing and says why.
 */
export function applyCommand(
  content: Content,
  state: CombatState,
  command: Command,
): CommandResult {
  if (state.winner !== null || !state.turn) return { ok: false, error: "The fight is over." };
  const ctx = beginCtx(content, state);
  const unit = getUnit(ctx.state, state.turn.unit);

  const error = run(ctx, unit, command);
  if (error !== null) return { ok: false, error };

  // A command can end the fight, or take the acting unit out of its own turn:
  // downed (a counter, burning ground) or stunned (charged ground).
  if (!updateWinner(ctx) && ctx.acting === unit.id && command.type !== "endTurn") {
    if (unit.downed) {
      ctx.acting = null;
      nextTurn(ctx);
    } else if (hasStatusFlag(unit, "stun")) {
      endTurn(ctx, unit);
      nextTurn(ctx);
    }
  }
  return { ok: true, ...finishCtx(ctx) };
}

/** Hexes the current unit can walk to this turn, with their movement cost. */
export function reachableHexes(state: CombatState): Array<{ hex: Hex; cost: number }> {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return [];
  return [...walkDistances(state, unit.position, state.turn.movementLeft).values()]
    .filter((r) => r.cost > 0)
    .map(({ hex: h, cost }) => ({ hex: h, cost }));
}

/**
 * The hexes the current unit would walk through to reach `to`, from its own
 * hex to `to`: the path the `move` command takes. Empty when `to` is out of
 * reach this turn.
 */
export function pathTo(state: CombatState, to: Hex): Hex[] {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return [];
  const reach = walkDistances(state, unit.position, state.turn.movementLeft);
  const goal = reach.get(hexKey(to));
  return goal && goal.cost > 0 ? pathFrom(reach, goal) : [];
}

/**
 * Why the current unit cannot make a basic attack right now, in words for the
 * player; null if it can. The counterpart of `skillBlocker` for the basic
 * attack. Like `skillBlocker`, it does not look at whether a target is in reach.
 */
export function attackBlocker(state: CombatState): string | null {
  const unit = currentUnit(state);
  if (!unit || !state.turn) return "The fight is over.";
  return actionPointsBlocker(unit, state.turn.actionPoints, attackCost(unit), "attack");
}

/** Enemies the current unit can hit with a basic attack right now. */
export function attackTargets(state: CombatState): UnitId[] {
  const unit = currentUnit(state);
  if (!unit || attackBlocker(state) !== null) return [];
  return enemiesOf(state, unit)
    .filter((e) => canAttack(state, unit, e))
    .map((e) => e.id);
}

/**
 * True when `target` is within the attacker's weapon range with a clear line,
 * and the attacker may aim at it: not a hidden enemy, and the one who taunted
 * the attacker if it is taunted (`canTarget`).
 */
export function canAttack(state: CombatState, attacker: Unit, target: Unit): boolean {
  return (
    canTarget(state, attacker, target) &&
    hexDistance(attacker.position, target.position) <= attacker.attack.range &&
    hasLineOfSight(state, attacker.position, target.position)
  );
}

/**
 * Why the current unit cannot make a basic attack on `targetId` right now, in
 * words for the player; null if it can. The checks of the `attack` command:
 * action points, then the target (standing, an enemy, seen, the taunter if
 * taunted, in reach).
 */
export function attackRefusal(
  content: Content,
  state: CombatState,
  unit: Unit,
  targetId: UnitId,
): string | null {
  const blocker = attackBlocker(state);
  if (blocker !== null) return blocker;
  const target = state.units[targetId];
  if (!target || target.downed) return "There is nothing to attack there.";
  if (target.team === unit.team) return `${unit.name} will not attack an ally.`;
  if (isHidden(target)) return `${unit.name} cannot see ${target.name}.`;
  const taunter = tauntedBy(state, unit);
  if (taunter && taunter.id !== target.id) {
    // Named after the status that holds it (Provoked, Challenged...), as the data calls it.
    const held = unit.statuses.find(
      (st) => st.flags?.includes("taunt") && st.source === taunter.id,
    );
    const how =
      indexContent(content)
        .statuses.get(held?.status ?? "")
        ?.name.toLowerCase() ?? "provoked";
    return `${unit.name} is ${how} and can only attack ${taunter.name}.`;
  }
  if (
    canTarget(state, unit, target) &&
    hexDistance(unit.position, target.position) <= unit.attack.range &&
    !hasLineOfSight(state, unit.position, target.position)
  )
    return `${unit.name} has no line of sight to ${target.name}: a wall is in the way.`;
  if (!canAttack(state, unit, target)) return `${target.name} is out of reach.`;
  return null;
}

// ---------------------------------------------------------------------------

function run(ctx: Ctx, unit: Unit, command: Command): string | null {
  const turn = ctx.state.turn;
  if (!turn) return "The fight is over.";

  switch (command.type) {
    case "move": {
      if (hasStatusFlag(unit, "root")) return `${unit.name} is rooted and cannot move.`;
      const reach = walkDistances(ctx.state, unit.position, turn.movementLeft);
      const goal = reach.get(hexKey(command.to));
      if (!goal || goal.cost === 0) return `${unit.name} cannot reach that hex this turn.`;
      // The walk can be cut short by what the ground does on the way (a trap, a fire).
      const walked = travel(ctx, unit, pathFrom(reach, goal));
      for (const p of passiveRules(ctx.content, unit, "gainOnMove")) {
        gainResource(ctx, unit, p.rule.resource, walked * attribute(p.attributes, p.rule.perHex));
      }
      return null;
    }

    case "attack": {
      const refusal = attackRefusal(ctx.content, ctx.state, unit, command.target);
      if (refusal !== null) return refusal;
      const target = getUnit(ctx.state, command.target);
      changeActionPoints(ctx, unit, -attackCost(unit));
      if (unit.role === "leader") ctx.state.focus = target.id;
      weaponStrike(ctx, unit, target);
      return null;
    }

    case "skill": {
      // Read before the skill resolves: it can move, push or down whoever stands there.
      const aimedAt = unitAt(ctx.state, command.target);
      const error = useSkill(ctx, unit, command.skill, command.target);
      if (error !== null) return error;
      if (unit.role === "leader" && aimedAt && aimedAt.team !== unit.team) {
        ctx.state.focus = aimedAt.id;
      }
      return null;
    }

    case "endTurn":
      endTurn(ctx, unit);
      nextTurn(ctx);
      return null;
  }
}

function pathFrom(reach: Map<string, Reach>, goal: Reach): Hex[] {
  const path: Hex[] = [];
  for (let step: Reach | undefined = goal; step;) {
    path.unshift(step.hex);
    step = step.from === null ? undefined : reach.get(step.from);
  }
  return path;
}

/** Statuses count down at the END of their bearer's turn, so "1 turn" covers one full turn. */
function endTurn(ctx: Ctx, unit: Unit): void {
  for (const status of unit.statuses) status.turnsLeft--;
  for (const status of unit.statuses.filter((s) => s.turnsLeft <= 0)) {
    ctx.events.push({ type: "statusExpired", unit: unit.id, status: status.status });
  }
  unit.statuses = unit.statuses.filter((s) => s.turnsLeft > 0);
  ctx.events.push({ type: "turnEnded", unit: unit.id });
  ctx.acting = null;
}

/** Moves on to the next standing unit, starting new rounds as needed, until someone can act or the fight ends. */
function nextTurn(ctx: Ctx): void {
  const s = ctx.state;
  for (let guard = 0; guard < 10_000; guard++) {
    if (updateWinner(ctx)) return;
    s.turnIndex++;
    if (s.turnIndex >= s.order.length) {
      startRound(ctx);
      continue;
    }
    const unit = s.units[s.order[s.turnIndex] as UnitId];
    if (!unit || unit.downed) continue;
    if (startTurn(ctx, unit)) return;
  }
  throw new Error("the turn order did not settle");
}

function startRound(ctx: Ctx): void {
  const s = ctx.state;
  s.round++;
  s.turnIndex = -1;

  // Temporary terrain fades at the start of each round (not on the first).
  if (s.round > 1) {
    for (const [key, t] of Object.entries(s.arena.terrain)) {
      if (--t.turnsLeft > 0) continue;
      delete s.arena.terrain[key];
      const [q, r] = key.split(",").map(Number);
      ctx.events.push({ type: "terrainChanged", hex: hex(q ?? 0, r ?? 0), terrain: null });
    }
  }

  const { roll } = ctx.content.rules.combat.initiative;
  const rolled = livingUnits(s).map((u) => ({
    id: u.id,
    initiative: initiativeBase(ctx.content, u.stats) + ctx.rng.int(1, roll),
  }));
  rolled.sort((a, b) => b.initiative - a.initiative || (a.id < b.id ? -1 : 1));
  s.order = rolled.map((r) => r.id);
  ctx.events.push({ type: "roundStarted", round: s.round, order: [...s.order] });
}

/**
 * Starts a unit's turn: cooldowns and mana, then what the ground it stands
 * on and its statuses do to it (burning ground, poison). Returns true when
 * the unit can then act; false when that downed it, or when it is stunned and
 * loses the turn.
 */
function startTurn(ctx: Ctx, unit: Unit): boolean {
  // What the turn gives, by the statuses the unit starts it with. The event
  // comes first, so what the ground and the statuses then do reads as part of the turn.
  const stunnedAtStart = hasStatusFlag(unit, "stun");
  const points = stunnedAtStart ? 0 : actionPointsPerTurn(ctx.content, unit);
  ctx.events.push({ type: "turnStarted", unit: unit.id, actionPoints: points });

  for (const [skill, left] of Object.entries(unit.cooldowns)) {
    if (left <= 1) delete unit.cooldowns[skill];
    else unit.cooldowns[skill] = left - 1;
  }
  if (ctx.state.round > 1) changeMana(ctx, unit, manaRegen(ctx.content, unit.stats));

  // These resolve before the turn is in progress: a status the ground gives
  // here counts this turn (see applyStatus).
  triggerTerrain(ctx, unit, "turnStart");
  for (const { instance, rule } of statusRules(ctx.content, unit, "damageOverTime")) {
    const source = instance.source === undefined ? undefined : ctx.state.units[instance.source];
    dealDamage(ctx, unit, instance.potency, rule.kind, source);
  }
  if (unit.downed) return false;

  // The ground can stun or daze a unit as its turn starts: count again.
  const stunned = hasStatusFlag(unit, "stun");
  const actionPoints = stunned ? 0 : actionPointsPerTurn(ctx.content, unit);
  if (actionPoints !== points) {
    ctx.events.push({ type: "actionPointsChanged", unit: unit.id, actionPoints });
  }
  ctx.state.turn = {
    unit: unit.id,
    movementLeft: effectiveMovement(ctx.content, unit),
    actionPoints,
  };
  ctx.acting = unit.id;
  if (stunned) {
    endTurn(ctx, unit);
    return false;
  }
  return true;
}

/**
 * Ends the fight when a side has nobody standing, or when the players' side
 * has leaders and none of them stands (D25: the fight is lost when the
 * player's own character is downed, whatever its companions still do).
 * Returns true if the fight is over.
 */
export function updateWinner(ctx: Ctx): boolean {
  const s = ctx.state;
  if (s.winner !== null) return true;
  const leaders = Object.values(s.units).filter((u) => u.team === "players" && u.role === "leader");
  const leaderless = leaders.length > 0 && leaders.every((u) => u.downed);
  const players = leaderless ? 0 : livingUnits(s, "players").length;
  const monsters = livingUnits(s, "monsters").length;
  if (players > 0 && monsters > 0) return false;
  s.winner = players > 0 ? "players" : monsters > 0 ? "monsters" : "draw";
  s.turn = null;
  ctx.events.push({ type: "combatEnded", winner: s.winner });
  return true;
}

/** Copies a spec so fights never share arrays or objects with their setup. */
function structuredSpec<T>(spec: T): T {
  return JSON.parse(JSON.stringify(spec)) as T;
}
