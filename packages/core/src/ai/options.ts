/**
 * What the unit whose turn it is could do: where it can walk to this turn
 * (`Position`) and, from each of those hexes, the attacks and skills it could
 * pay for and what each is worth (`Option`).
 *
 * What it can do from where it stands comes from the engine's own queries.
 * What it could do from another hex is estimated from range, line of sight
 * and who it may aim at; the planner confirms it with the engine before
 * walking there.
 */
import { statusesCaused } from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexKey, type Hex } from "../hex.ts";
import { attackTargets } from "../combat/engine.ts";
import type { Reach } from "../combat/query.ts";
import { skillArea, skillTargets } from "../combat/skills.ts";
import { triggerHolds } from "../combat/triggers.ts";
import type { CombatState, Command, Unit } from "../combat/types.ts";
import { standingAt, type Situation } from "./situation.ts";
import { isHelpful, type SkillRead } from "./skills.ts";
import {
  attackValue,
  carriesAny,
  emptyOutcome,
  enterHarm,
  skillValue,
  type Outcome,
  type SkillWorth,
  type Standpoint,
} from "./value.ts";

/**
 * What an opener costs a turn: a skill worth nothing by itself that puts in
 * place what one of the unit's own skills pays off on (D28). What follows it
 * in the same turn has to earn it back.
 */
export const OPENER = 0.05;

/** A hex the unit could end a move on this turn. */
export interface Position {
  hex: Hex;
  cell: number;
  /** Movement spent to get there; 0 = where the unit stands. */
  cost: number;
  /** Hexes walked to get there. */
  steps: number;
  /** What the ground crossed on the way would do to the unit. */
  harm: number;
  /** True when the walk would end here whatever the unit wanted: a trap that stuns or roots. */
  stuck: boolean;
}

/** One thing the unit could do from a position, and what it is worth. */
export interface Option {
  action: Command;
  /** The action in a word: the same attack or the same skill on the same hex has the same key from any position. */
  key: string;
  /** What it is worth by itself; below 0 for an opener (`OPENER`), which only what follows it can justify. */
  value: number;
  /** Action points it costs (D29). */
  ap: number;
  /** True when the action is aimed at the enemy, false when it only helps the unit's own side. */
  engages: boolean;
  /** Where the unit ends up when the action moves it (a dash). */
  endsAt: Hex | null;
  /** The skill, as the unit reads it; null for a basic attack. */
  read: SkillRead | null;
  /** The enemy a basic attack is made on; null for a skill. */
  unit: Unit | null;
  /** The hexes a skill covers. */
  area: readonly Hex[];
}

/** "From this position, do that." */
export interface Acting {
  position: Position;
  option: Option;
}

// ---------------------------------------------------------------------------
// Where the unit can go

/**
 * Where the unit stands and every hex it can walk to this turn, with what the
 * walk there costs. Hexes behind a trap that would stop the walk are left out:
 * the unit would never get there.
 */
export function reachablePositions(sit: Situation): Position[] {
  const here: Position = {
    hex: sit.me.position,
    cell: sit.grid.cell(sit.me.position),
    cost: 0,
    steps: 0,
    harm: 0,
    stuck: false,
  };
  const known = new Map<string, Position | null>([[hexKey(here.hex), here]]);
  const along = (reach: Reach): Position | null => {
    const before = reach.from === null ? null : positionOf(reach.from);
    const cell = sit.grid.cell(reach.hex);
    if (!before || before.stuck || cell < 0) return null;
    const { harm, stops } = enterHarm(sit, reach.hex);
    return {
      hex: reach.hex,
      cell,
      cost: reach.cost,
      steps: before.steps + 1,
      harm: before.harm + harm,
      stuck: stops,
    };
  };
  const positionOf = (key: string): Position | null => {
    let position = known.get(key);
    if (position === undefined) {
      const reach = sit.walk.get(key);
      position = reach ? along(reach) : null;
      known.set(key, position);
    }
    return position;
  };

  const out: Position[] = [here];
  for (const [key, reach] of sit.walk) {
    if (reach.cost === 0) continue;
    const position = positionOf(key);
    if (position) out.push(position);
  }
  return out;
}

/**
 * Where the unit would act from, with the job resources it would hold there:
 * what its passives give per hex walked (momentum). Counted for the first
 * walk of a turn only, so a unit goes where it strikes hardest in one move
 * instead of shuffling about for one more point.
 */
export function standpoint(sit: Situation, position: Position): Standpoint {
  const { me, memo } = sit;
  if (position.steps === 0 || sit.moved || sit.gainsOnMove.length === 0) {
    return { hex: position.hex, resources: me.resources };
  }
  let resources = memo.pools.get(position.steps);
  if (!resources) {
    const pool = { ...me.resources };
    for (const g of sit.gainsOnMove) {
      const held = pool[g.resource] ?? 0;
      pool[g.resource] = Math.max(held, Math.min(g.max, held + position.steps * g.amount));
    }
    memo.pools.set(position.steps, (resources = pool));
  }
  return { hex: position.hex, resources };
}

/** Where a skill that moves its user (a dash) leaves it: `to`, for the movement spent to reach `from`. */
export const landingOf = (sit: Situation, from: Position, to: Hex): Position => ({
  ...from,
  hex: to,
  cell: sit.grid.cell(to),
});

// ---------------------------------------------------------------------------
// What the unit can do

/** Everything the unit could do right now: each option from each hex it can walk to. */
export function actingOptions(sit: Situation, positions: readonly Position[]): Acting[] {
  const acting: Acting[] = [];
  if (sit.turn.actionPoints <= 0) return acting;
  for (const position of positions) {
    if (position.stuck) continue;
    for (const option of optionsAt(sit, position)) acting.push({ position, option });
  }
  return acting;
}

/**
 * What the unit could do from a position: exactly what the engine allows
 * where it stands, an estimate anywhere else.
 */
export const optionsAt = (sit: Situation, position: Position): Option[] =>
  position.cost === 0 && hexEquals(position.hex, sit.me.position)
    ? optionsHere(sit)
    : optionsFrom(sit, position);

/** What an option is expected to leave behind when it is used from `position`. */
export function outcomeOf(sit: Situation, position: Position, option: Option): Outcome {
  const out = emptyOutcome();
  const at = standpoint(sit, position);
  if (option.read && option.action.type === "skill") {
    skillValue(sit, option.read, at, option.action.target, option.area, out);
  } else if (option.unit) {
    attackValue(sit, at, option.unit, out);
  }
  return out;
}

/** From where the unit stands: exactly what the engine allows. */
function optionsHere(sit: Situation): Option[] {
  const { content, state, me } = sit;
  const at: Standpoint = { hex: me.position, resources: me.resources };
  const out: Option[] = [];
  for (const id of attackTargets(state)) {
    const target = state.units[id];
    if (!target) continue;
    const value = attackValue(sit, at, target);
    if (value > 0) out.push(attackOption(sit, target, value));
  }
  for (const read of sit.usable) {
    const aim = read.targeting.target === "ground" ? aimCells(sit, read) : null;
    for (const target of skillTargets(content, state, read.id)) {
      if (aim && !aim.has(sit.grid.cell(target))) continue;
      const area = read.wide ? skillArea(content, state, read.id, target) : [target];
      const worth = skillValue(sit, read, at, target, area);
      if (worth.value > 0 || opens(sit, read, worth, area)) {
        out.push(skillOption(read, target, area, worth, hexEquals(target, me.position)));
      }
    }
  }
  return out;
}

/** From another hex: an estimate from range, line of sight and who may be aimed at. */
export function optionsFrom(sit: Situation, position: Position): Option[] {
  const { content, me, grid } = sit;
  const from = position.hex;
  const at = standpoint(sit, position);
  const out: Option[] = [];
  const inReach = (target: Hex, range: number) =>
    hexDistance(from, target) <= range && grid.sees(position.cell, grid.cell(target));

  // Only when the unit can still pay for a basic attack (D29).
  for (const e of sit.strikes ? sit.targets : []) {
    if (!inReach(e.position, me.attack.range)) continue;
    const value = attackValue(sit, at, e);
    if (value > 0) out.push(attackOption(sit, e, value));
  }

  let moved: CombatState | null = null;
  let inMelee: boolean | null = null;
  for (const read of sit.usable) {
    if (!read.worksInMelee) {
      inMelee ??= sit.enemies.some((e) => hexDistance(from, e.position) === 1);
      if (inMelee) continue;
    }
    const { target: kind, range } = read.targeting;
    const consider = (target: Hex) => {
      // A skill with a trigger (D23) can only be aimed where its conditions hold.
      if (read.skill.trigger && !triggered(sit, read, from, target)) return;
      const area = read.wide
        ? skillArea(content, (moved ??= standingAt(sit, from)), read.id, target)
        : [target];
      const worth = skillValue(sit, read, at, target, area);
      if (worth.value > 0 || opens(sit, read, worth, area)) {
        out.push(skillOption(read, target, area, worth, hexEquals(target, from)));
      }
    };
    switch (kind) {
      case "self": {
        // A wide skill around the unit needs somebody else within its area.
        const company =
          !read.wide ||
          [...sit.enemies, ...sit.allies].some((u) => hexDistance(from, u.position) <= read.spread);
        if (company) consider(from);
        break;
      }
      case "enemy":
        for (const e of sit.targets) if (inReach(e.position, range)) consider(e.position);
        break;
      case "ally":
        consider(from);
        for (const a of sit.allies) if (inReach(a.position, range)) consider(a.position);
        break;
      case "ground":
        for (const cell of aimCells(sit, read)) {
          const target = grid.hexes[cell];
          if (target && inReach(target, range)) consider(target);
        }
        break;
    }
  }
  return out;
}

/**
 * Whether a skill's trigger (D23) would hold on `target` with the unit
 * standing on `from`. Its conditions are about the target, the leader and
 * the ground: where the user stands only counts when it aims at itself, so
 * the answer for anybody else is worked out once.
 */
function triggered(sit: Situation, read: SkillRead, from: Hex, target: Hex): boolean {
  const { content, me, memo } = sit;
  if (hexEquals(target, from) || hexEquals(target, me.position)) {
    const moved = standingAt(sit, from);
    return triggerHolds(content, moved, moved.units[me.id] ?? me, read.skill, target);
  }
  const key = `${read.id}|${sit.grid.cell(target)}`;
  let holds = memo.triggers.get(key);
  if (holds === undefined) {
    holds = triggerHolds(content, sit.state, me, read.skill, target);
    memo.triggers.set(key, holds);
  }
  return holds;
}

const attackOption = (sit: Situation, target: Unit, value: number): Option => ({
  action: { type: "attack", target: target.id },
  key: `attack ${target.id}`,
  value,
  ap: sit.me.attack.ap,
  engages: true,
  endsAt: null,
  read: null,
  unit: target,
  area: [],
});

/**
 * True when a skill that is worth nothing by itself would open one of the
 * unit's own payoffs (D28) for the rest of this turn: it leads to a status
 * another of its skills pays off on, the unit can pay for both, and that
 * status is not in place yet (on the unit, or on an enemy in the area). Such
 * a skill is offered as an opener; one that would do harm never is.
 */
function opens(sit: Situation, read: SkillRead, worth: SkillWorth, area: readonly Hex[]): boolean {
  if (worth.raw < 0) return false;
  const { me, memo } = sit;
  let waiting = memo.openers.get(read.id);
  if (!waiting) {
    const caused = statusesCaused(sit.content, read.skill);
    waiting = sit.usable.filter(
      (other) =>
        other.payoff !== null &&
        (other.id !== read.id || read.cooldown === 0) &&
        other.ap + read.ap <= sit.turn.actionPoints &&
        other.payoff.statuses.some((id) => caused.includes(id)),
    );
    memo.openers.set(read.id, waiting);
  }
  for (const other of waiting) {
    const payoff = other.payoff;
    if (!payoff) continue;
    if (payoff.on === "self") {
      if (!carriesAny(me, payoff.statuses)) return true;
      continue;
    }
    for (const h of area) {
      const cell = sit.grid.cell(h);
      const unit = cell >= 0 ? sit.unitAt[cell] : undefined;
      if (unit && unit.team !== me.team && !carriesAny(unit, payoff.statuses)) return true;
    }
  }
  return false;
}

const skillOption = (
  read: SkillRead,
  target: Hex,
  area: readonly Hex[],
  worth: SkillWorth,
  /** True when the skill is aimed at the user's own hex. */
  onSelf: boolean,
): Option => ({
  action: { type: "skill", skill: read.id, target },
  // A skill the user aims at itself is the same action wherever it stands.
  key: onSelf ? `skill ${read.id} self` : `skill ${read.id} ${hexKey(target)}`,
  value: worth.value > 0 ? worth.value : -OPENER,
  ap: read.ap,
  engages: !isHelpful(read),
  endsAt: worth.endsAt,
  read,
  unit: null,
  area,
});

/**
 * Hexes worth aiming a ground skill at: where its targets stand, plus, for
 * areas that spread around the aimed hex, hexes that would catch two of them.
 */
function aimCells(sit: Situation, read: SkillRead): Set<number> {
  const known = sit.memo.aims.get(read.id);
  if (known) return known;
  const { grid } = sit;
  const targets = isHelpful(read) ? [sit.me, ...sit.allies] : sit.enemies;
  const cells = new Set<number>();
  sit.memo.aims.set(read.id, cells);
  for (const u of targets) cells.add(grid.cell(u.position));
  const centred =
    read.targeting.area.shape === "radius" || read.targeting.area.shape === "adjacent";
  if (centred && targets.length > 1) {
    for (const cell of grid.open) {
      const h = grid.hexes[cell] as Hex;
      let caught = 0;
      for (const u of targets) if (hexDistance(h, u.position) <= read.spread) caught++;
      if (caught >= 2) cells.add(cell);
    }
  }
  return cells;
}
