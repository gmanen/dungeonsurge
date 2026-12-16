/**
 * The planner behind `chooseCommand`. One procedure for every unit; the
 * profile only changes the weights.
 *
 * A plan is "end this move on hex P, and there do X" (X may be nothing).
 * Each plan gets a score in hit points: what X is worth (`value.ts`), plus
 * how good P is to stand on, minus what the walk there would cost (burning
 * ground, a trap). The best plan's first step is the command: walk to P, or
 * do X if the unit already stands on P. The next call plans again from the
 * new state, so nothing has to be remembered between commands.
 *
 * What a unit can do from where it stands comes from the engine's own
 * queries. What it could do from another hex is estimated from range, line
 * of sight and who it may aim at, then confirmed with the engine before
 * walking there.
 *
 * `planCommands` is the general planner: monsters and characters on
 * autoplay. Companions (`companion.ts`) choose among the same plans, with
 * the same worths, by their rules.
 */
import type { Content } from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexKey, type Hex } from "../hex.ts";
import { attackBlocker, attackTargets } from "../combat/engine.ts";
import { UNREACHABLE, type Reach } from "../combat/query.ts";
import { skillArea, skillTargets } from "../combat/skills.ts";
import { triggerHolds } from "../combat/triggers.ts";
import type { CombatState, Command } from "../combat/types.ts";
import { FAR, mobility, standingAt, stepsIn, survey, type Situation } from "./situation.ts";
import { isHelpful, type SkillRead } from "./skills.ts";
import { attackValue, enterHarm, skillValue, stayHarm, type Standpoint } from "./value.ts";

/**
 * When the unit can get at an enemy this turn, acting beats standing anywhere.
 * When it cannot, helping an ally is weighed against the walk it would cost.
 */
export const ACT = 50;
/** Cost of ending a move on temporary ground of any kind, on top of what that ground does. */
const TERRAIN = 0.5;
/** Cost of each hex walked, so that equal plans prefer the shorter walk. */
const STEP = 0.02;
/** A move with nothing to do at the end must be worth at least this much. */
export const STAY = 0.5;
/** How many plans whose second step the engine refuses are tried before giving up on moving. */
const MAX_REFUSALS = 12;

export const END: Command = { type: "endTurn" };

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
  value: number;
  /** True when the action is aimed at the enemy, false when it only helps the unit's own side. */
  engages: boolean;
  /** Where the unit ends up when the action moves it (a dash). */
  endsAt: Hex | null;
}

/** "From this position, do that." */
export interface Acting {
  position: Position;
  option: Option;
}

/** "End the move on this position and do that" (or nothing), with its score. */
export interface Plan {
  score: number;
  position: Position;
  action: Command | null;
}

/**
 * The commands the general planner would take for the unit whose turn it is,
 * best first: at most `limit` of them, then `endTurn`.
 */
export function planCommands(content: Content, state: CombatState, limit = 6): Command[] {
  const sit = survey(content, state);
  if (!sit) return [END];

  const positions = reachablePositions(sit);
  const acting = actingOptions(sit, positions);

  // No way to get at an enemy this turn: close in all the way. Otherwise the
  // unit may hang back as far as it can step in from next turn.
  // "Could act": it can still pay for its attack or for a skill (D29). A unit
  // that has spent its action points is done, not out of reach.
  const couldAct = attackBlocker(sit.state) === null || sit.usable.length > 0;
  const closingIn = couldAct && !acting.some((a) => a.option.engages);
  const standOff = closingIn ? 0 : (sit.profile.standOff ?? Math.max(0, mobility(sit, sit.me) - 1));

  // A position is scored twice: as a place to get at the enemy from, and as a
  // place to end a move without doing so, where running ahead of the others costs.
  const ground = new Map<number, { engaged: number; idle: number }>();
  for (const p of positions) {
    const engaged = standing(sit, p, standOff);
    ground.set(p.cell, { engaged, idle: engaged - runningAhead(sit, p) });
  }
  const groundOf = (p: Position, engages: boolean): number => {
    const scores = ground.get(p.cell);
    return scores ? (engages ? scores.engaged : scores.idle) : 0;
  };

  // Movement can be split: a unit that cares where it stands may act from one
  // hex and end its move on a better one. An acting plan is worth the best
  // ground the unit could still walk to afterwards (as the crow flies).
  const p = sit.profile;
  const scoots = p.caution > 0 || p.avoidMelee > 0 || p.spacing > 0 || p.staysBehind > 0;
  const elsewhere = bestElsewhere(sit, positions, (to) => groundOf(to, false));
  const groundAfter = (from: Position, engages: boolean): number => {
    const here = groundOf(from, engages);
    return scoots ? Math.max(here, elsewhere(from)) : here;
  };

  // A skill that runs the unit to its target (a dash) leaves it somewhere else.
  const landing = (from: Position, to: Hex): Position => {
    const position = landingOf(sit, from, to);
    if (!ground.has(position.cell)) {
      const engaged = standing(sit, position, standOff);
      ground.set(position.cell, { engaged, idle: engaged - runningAhead(sit, position) });
    }
    return position;
  };

  const bonus = closingIn ? 0 : ACT;
  const plans: Plan[] = [];
  for (const { position, option } of acting) {
    const after = option.endsAt ? landing(position, option.endsAt) : position;
    plans.push({
      score: bonus + option.value + groundAfter(after, option.engages) - position.harm,
      position,
      action: option.action,
    });
  }
  for (const position of positions) {
    plans.push({
      score: groundOf(position, false) + (position.cost === 0 ? STAY : 0) - position.harm,
      position,
      action: null,
    });
  }
  return [...firstSteps(sit, plans, limit), END];
}

/** Everything the unit could do this turn: each option from each hex it can walk to. */
export function actingOptions(sit: Situation, positions: readonly Position[]): Acting[] {
  const acting: Acting[] = [];
  if (sit.turn.actionPoints <= 0) return acting;
  for (const position of positions) {
    if (position.stuck) continue;
    const options = position.cost === 0 ? optionsHere(sit) : optionsFrom(sit, position);
    for (const option of options) acting.push({ position, option });
  }
  return acting;
}

/**
 * The best of `worth` among the hexes the unit could still walk to after
 * acting on a position (as the crow flies), that position left out;
 * `-Infinity` when it could go nowhere else.
 */
export function bestElsewhere(
  sit: Situation,
  positions: readonly Position[],
  worth: (to: Position) => number,
): (from: Position) => number {
  const known = new Map<number, number>();
  return (from) => {
    let best = known.get(from.cell);
    if (best === undefined) {
      const left = sit.turn.movementLeft - from.cost;
      best = -Infinity;
      for (const to of positions) {
        if (to.cell !== from.cell && hexDistance(from.hex, to.hex) <= left) {
          best = Math.max(best, worth(to));
        }
      }
      known.set(from.cell, best);
    }
    return best;
  };
}

/** Where a skill that moves its user (a dash) leaves it: `to`, for the movement spent to reach `from`. */
export const landingOf = (sit: Situation, from: Position, to: Hex): Position => ({
  ...from,
  hex: to,
  cell: sit.grid.cell(to),
});

/**
 * The first command of each plan, best plan first: at most `limit` of them.
 * A plan that walks somewhere to act there is only kept once the engine
 * agrees the action is possible from that hex. The list stops where the
 * best thing left is to stand still and do nothing: the caller ends the turn.
 */
export function firstSteps(sit: Situation, plans: Plan[], limit: number): Command[] {
  plans.sort(
    (a, b) =>
      b.score - a.score ||
      a.position.cost - b.position.cost ||
      a.position.cell - b.position.cell ||
      compareText(commandKey(a.action), commandKey(b.action)),
  );

  const out: Command[] = [];
  const seen = new Set<string>();
  const push = (command: Command) => {
    const key = commandKey(command);
    if (!seen.has(key)) out.push(command);
    seen.add(key);
  };
  let refusals = 0;
  for (const plan of plans) {
    if (out.length >= limit) break;
    if (plan.position.cost === 0) {
      // Standing still with nothing to do: anything ranked lower is worse than ending the turn.
      if (plan.action === null) break;
      push(plan.action);
    } else if (plan.action === null) {
      push({ type: "move", to: plan.position.hex });
    } else if (refusals < MAX_REFUSALS) {
      if (confirmed(sit, plan.position, plan.action)) push({ type: "move", to: plan.position.hex });
      else refusals++;
    }
  }
  return out;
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
 * The job resources the unit would hold after walking to a position: what
 * its passives give per hex walked (momentum). Counted for the first walk of
 * a turn only, so a unit goes where it strikes hardest in one move instead
 * of shuffling about for one more point.
 */
function standpoint(sit: Situation, position: Position): Standpoint {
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

// ---------------------------------------------------------------------------
// How good a hex is to end a move on

/**
 * How good a hex is to end a move on, by the unit's profile: the ground
 * there, the enemies around, how far it still is from a place to fight from
 * and from the ally it hides behind.
 */
export function standing(sit: Situation, position: Position, standOff: number): number {
  const p = sit.profile;
  let score = -STEP * position.cost;
  if (sit.state.arena.terrain[hexKey(position.hex)] !== undefined) {
    score -= TERRAIN + stayHarm(sit, position.hex);
  }

  let nearest = FAR;
  let adjacent = 0;
  let danger = 0;
  for (const e of sit.enemies) {
    const d = hexDistance(position.hex, e.position);
    if (d < nearest) nearest = d;
    if (d <= 1) adjacent++;
    const field = sit.enemyFields.get(e.id);
    if (field) {
      const walk = field[position.cell] as number;
      const reached =
        d <= e.attack.range || (walk !== UNREACHABLE && walk - e.attack.range <= mobility(sit, e));
      if (reached) danger += sit.threat.get(e.id) ?? 0;
    }
  }
  score -= p.caution * danger + p.avoidMelee * adjacent;
  score += p.spacing * Math.min(nearest, sit.reach);

  if (sit.toFight) {
    score -= p.approach * Math.max(0, stepsIn(sit.toFight, position.cell) - standOff);
  }

  if (sit.frontLine) {
    const exposure = sit.frontLine.toEnemy - nearest + 1;
    if (exposure > 0) score -= p.staysBehind * exposure;
    const apart = hexDistance(position.hex, sit.frontLine.unit.position) - sit.helpRange;
    if (apart > 0) score -= p.approach * apart;
  }
  return score;
}

/**
 * Cost of ending a move further ahead of the fellow front-liners than the
 * profile likes. The leash grows with the rounds, so a front-liner who cannot
 * follow never holds the others back for good.
 */
function runningAhead(sit: Situation, position: Position): number {
  if (sit.packLead === null || !sit.toFight) return 0;
  const leash = sit.profile.vanguard + Math.floor((sit.state.round - 1) / 3);
  const lead = sit.packLead - stepsIn(sit.toFight, position.cell);
  return lead > leash ? sit.profile.cohesion * (lead - leash) : 0;
}

// ---------------------------------------------------------------------------
// What the unit can do

/** From where the unit stands: exactly what the engine allows. */
function optionsHere(sit: Situation): Option[] {
  const { content, state, me } = sit;
  const at: Standpoint = { hex: me.position, resources: me.resources };
  const out: Option[] = [];
  for (const id of attackTargets(state)) {
    const target = state.units[id];
    if (!target) continue;
    const value = attackValue(sit, at, target);
    if (value > 0) out.push(attackOption(id, value));
  }
  for (const read of sit.usable) {
    const aim = read.targeting.target === "ground" ? aimCells(sit, read) : null;
    for (const target of skillTargets(content, state, read.id)) {
      if (aim && !aim.has(sit.grid.cell(target))) continue;
      const area = read.wide ? skillArea(content, state, read.id, target) : [target];
      const worth = skillValue(sit, read, at, target, area);
      if (worth.value > 0) out.push(skillOption(read, target, worth));
    }
  }
  return out;
}

/** From another hex: an estimate from range, line of sight and who may be aimed at, confirmed later by `confirmed`. */
function optionsFrom(sit: Situation, position: Position): Option[] {
  const { content, me, grid } = sit;
  const from = position.hex;
  const at = standpoint(sit, position);
  const out: Option[] = [];
  const inReach = (target: Hex, range: number) =>
    hexDistance(from, target) <= range && grid.sees(position.cell, grid.cell(target));

  // Only when the unit can still pay for a basic attack (D29).
  const strikes = attackBlocker(sit.state) === null;
  for (const e of strikes ? sit.targets : []) {
    if (!inReach(e.position, me.attack.range)) continue;
    const value = attackValue(sit, at, e);
    if (value > 0) out.push(attackOption(e.id, value));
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
      if (read.skill.trigger) {
        moved ??= standingAt(sit, from);
        const user = moved.units[me.id] ?? me;
        if (!triggerHolds(content, moved, user, read.skill, target)) return;
      }
      const area = read.wide
        ? skillArea(content, (moved ??= standingAt(sit, from)), read.id, target)
        : [target];
      const worth = skillValue(sit, read, at, target, area);
      if (worth.value > 0) out.push(skillOption(read, target, worth));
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

const attackOption = (target: string, value: number): Option => ({
  action: { type: "attack", target },
  value,
  engages: true,
  endsAt: null,
});

const skillOption = (
  read: SkillRead,
  target: Hex,
  worth: { value: number; endsAt: Hex | null },
): Option => ({
  action: { type: "skill", skill: read.id, target },
  value: worth.value,
  engages: !isHelpful(read),
  endsAt: worth.endsAt,
});

/**
 * Hexes worth aiming a ground skill at: where its targets stand, plus, for
 * areas that spread around the aimed hex, hexes that would catch two of them.
 */
function aimCells(sit: Situation, read: SkillRead): Set<number> {
  const { grid } = sit;
  const targets = isHelpful(read) ? [sit.me, ...sit.allies] : sit.enemies;
  const cells = new Set<number>();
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

/** Asks the engine whether `action` would be allowed once the unit stands on `position`. */
function confirmed(sit: Situation, position: Position, action: Command): boolean {
  const moved = standingAt(sit, position.hex);
  if (action.type === "attack") return attackTargets(moved).includes(action.target);
  if (action.type === "skill") {
    return skillTargets(sit.content, moved, action.skill).some((h) => hexEquals(h, action.target));
  }
  return true;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function commandKey(command: Command | null): string {
  if (command === null) return "";
  switch (command.type) {
    case "move":
      return `move ${hexKey(command.to)}`;
    case "attack":
      return `attack ${command.target}`;
    case "skill":
      return `skill ${command.skill} ${hexKey(command.target)}`;
    case "endTurn":
      return "end";
  }
}
