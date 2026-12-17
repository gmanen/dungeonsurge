/**
 * The planner behind `chooseCommand`. One procedure for every unit; the
 * profile only changes the weights.
 *
 * A turn is movement plus action points (D29), so a plan is "end this move
 * on hex P, there do X, and then make the best of what is left" (X may be
 * nothing). Each plan gets a score in hit points: what X is worth
 * (`value.ts`), plus what the best rest of the turn is worth after it
 * (`turn.ts`: the actions that can still be paid for, in the best order, and
 * the hex the unit can end its move on), minus what the walk to P would cost
 * (burning ground, a trap). The best plan's first step is the command: walk
 * to P, or do X if the unit already stands on P. The next call plans again
 * from the new state, so nothing has to be remembered between commands.
 *
 * What a unit can do from where it stands comes from the engine's own
 * queries. What it could do from another hex is estimated from range, line
 * of sight and who it may aim at (`options.ts`), then confirmed with the
 * engine before walking there.
 *
 * `planCommands` is the general planner: monsters and characters on
 * autoplay. Companions (`companion.ts`) choose among the same plans, with
 * the same worths, by their rules.
 */
import type { Content } from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexKey } from "../hex.ts";
import { attackTargets } from "../combat/engine.ts";
import { UNREACHABLE } from "../combat/query.ts";
import { skillTargets } from "../combat/skills.ts";
import type { CombatState, Command } from "../combat/types.ts";
import {
  actingOptions,
  landingOf,
  OPENER,
  reachablePositions,
  type Acting,
  type Position,
} from "./options.ts";
import { FAR, mobility, standingAt, stepsIn, survey, type Situation } from "./situation.ts";
import { lookAhead } from "./turn.ts";
import { stayHarm } from "./value.ts";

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
/** Scores are compared to this precision: the order of two plans that close is decided otherwise. */
const SAME = 1e-6;

export const END: Command = { type: "endTurn" };

/** "End the move on this position and do that" (or nothing), with its score. */
export interface Plan {
  score: number;
  position: Position;
  action: Command | null;
  /** What the action is worth by itself: of two plans with the same score, the surer one goes first. */
  own?: number;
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
  // that has spent action points this turn is done, not out of reach.
  const couldAct = sit.strikes || sit.usable.length > 0;
  const closingIn =
    sit.fresh && couldAct && !acting.some((a) => a.option.engages && a.option.value > 0);
  const standOff = closingIn ? 0 : (sit.profile.standOff ?? Math.max(0, mobility(sit, sit.me) - 1));

  // A position is scored twice: as a place to get at the enemy from, and as a
  // place to end a move without doing so, where running ahead of the others costs.
  const ground = new Map<number, { engaged: number; idle: number }>();
  const groundOf = (p: Position, engages: boolean): number => {
    let scores = ground.get(p.cell);
    if (!scores) {
      // Worked out for a walk of no length: the same hex may be reached by more than one walk.
      const engaged = standing(sit, p, standOff) + STEP * p.cost;
      ground.set(p.cell, (scores = { engaged, idle: engaged - runningAhead(sit, p) }));
    }
    return (engages ? scores.engaged : scores.idle) - STEP * p.cost;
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

  const bonus = closingIn ? 0 : ACT;
  const plans: Plan[] = [];
  for (const { acting: a, total } of weighed(sit, acting, groundAfter)) {
    plans.push({
      score: bonus + total,
      position: a.position,
      action: a.option.action,
      own: a.option.value,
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

/**
 * What each thing the unit could do right now is worth as the start of the
 * rest of its turn: the action, what can follow it, the ground the unit then
 * ends its move on (`ground`), less what the walk to it costs.
 *
 * The turns that follow are looked at in the order that finds the best one
 * soonest: each action from the best place to make it from, then from the
 * second best..., and first the actions that leave the most to follow them
 * (a cheap setup before a heavy blow). An action that could not beat the
 * best turn found so far, whatever followed it, is weighed as the last
 * action of the turn.
 *
 * An opener (an action worth nothing by itself) is kept only when what
 * follows it earns it: nobody spends action points on a setup it then does
 * nothing with.
 */
export function weighed(
  sit: Situation,
  acting: readonly Acting[],
  ground: (position: Position, engaged: boolean) => number,
): Array<{ acting: Acting; total: number }> {
  const alone = (a: Acting): number => {
    const after = a.option.endsAt ? landingOf(sit, a.position, a.option.endsAt) : a.position;
    return a.option.value + ground(after, a.option.engages) - a.position.harm;
  };
  const entries = acting.map((a) => {
    const total = alone(a);
    return { acting: a, total, alone: total, place: 0, most: 0 };
  });
  const earned = () =>
    entries.filter((e) => e.acting.option.value > 0 || e.total > e.alone + OPENER);
  const ahead = lookAhead(sit, acting, ground);
  if (!ahead) return earned();

  entries.sort((a, b) => b.total - a.total || a.acting.position.cell - b.acting.position.cell);
  const places = new Map<string, number>();
  for (const entry of entries) {
    entry.place = places.get(entry.acting.option.key) ?? 0;
    places.set(entry.acting.option.key, entry.place + 1);
    // The most the turn could be worth with this action in it.
    entry.most = entry.total + ahead.atMost(entry.acting.option);
  }
  // A stable sort: each action from its best place first, the most promising first.
  const order = [...entries].sort((a, b) => a.place - b.place || b.most - a.most);

  let best = -Infinity;
  for (const entry of order) {
    const { position, option } = entry.acting;
    if (entry.most > best) {
      const total = option.value + ahead.after(position, option) - position.harm;
      if (total > entry.total) entry.total = total;
    }
    if (entry.total > best) best = entry.total;
  }
  return earned();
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
    // The same hex may be reached with more or less movement spent.
    const key = from.cell + from.cost * 65536;
    let best = known.get(key);
    if (best === undefined) {
      const left = sit.turn.movementLeft - from.cost;
      best = -Infinity;
      for (const to of positions) {
        if (to.cell !== from.cell && hexDistance(from.hex, to.hex) <= left) {
          best = Math.max(best, worth(to));
        }
      }
      known.set(key, best);
    }
    return best;
  };
}

/**
 * The first command of each plan, best plan first: at most `limit` of them.
 * A plan that walks somewhere to act there is only kept once the engine
 * agrees the action is possible from that hex. The list stops where the
 * best thing left is to stand still and do nothing: the caller ends the turn.
 */
export function firstSteps(sit: Situation, plans: Plan[], limit: number): Command[] {
  plans.sort(
    (a, b) =>
      Math.round(b.score / SAME) - Math.round(a.score / SAME) ||
      a.position.cost - b.position.cost ||
      a.position.cell - b.position.cell ||
      (b.own ?? 0) - (a.own ?? 0) ||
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
