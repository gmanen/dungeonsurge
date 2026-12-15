/**
 * How a companion plays (D21, D23, D26): by its rules, in order, and near
 * its leader. The player gives it no orders during a fight, so everything it
 * does has to be readable from its loadout and from what the leader does.
 *
 * On each of its turns, a companion:
 *
 * 1. applies the first rule of its loadout that it can apply this turn. A
 *    rule is a loadout skill; its trigger, cooldown, mana, reach and line of
 *    sight are the engine's business (`skillTargets`). It can be applied when
 *    there is a hex the companion can walk to this turn from which the skill
 *    has a target, the use is worth something (a heal on somebody unhurt is
 *    not) and the walk does not cost more than the use brings. A skill
 *    without a trigger is a rule that always holds.
 * 2. otherwise makes a basic attack: on the leader's focus if it can get at
 *    it this turn; failing that on an enemy whose attack reaches the leader,
 *    failing that on any enemy, both without giving up its place near the
 *    leader (`rules.companions.followDistance`, or the range of its own
 *    intercept reaction when that is shorter).
 * 3. otherwise walks: back to its leader, towards the leader's enemy within
 *    that distance, and out of the leader's way.
 *
 * Which of several ways to do one of these is best is the general planner's
 * arithmetic (`plan.ts`, `value.ts`): the worth of the action, plus how good
 * the hex it can still end its move on is, minus what the walk costs. The
 * profile of its build gives the weights: a bow keeps its distance, a healer
 * stays behind the leader. A companion whose weapon is not how it fights (a
 * healer, a caster with a staff) only makes its basic attack when that
 * leaves it standing as well as not attacking would.
 *
 * Never in the way: ending a move where the leader would have to walk round
 * the companion to get at its enemy costs, cutting the leader off costs more
 * than any attack is worth, and so does the hex line between the two.
 *
 * Nothing here names a skill, a status or a job, and nothing is random.
 */
import { skillAttributes, type Content } from "@dungeonsurge/content";
import { hexDistance, hexLine, type Hex } from "../hex.ts";
import { canAttack } from "../combat/engine.ts";
import { attribute, skillsInEffect } from "../combat/passives.ts";
import {
  currentUnit,
  leaderFocus,
  leaderOf,
  livingUnits,
  UNREACHABLE,
  walkField,
} from "../combat/query.ts";
import type { CombatState, Command, Unit } from "../combat/types.ts";
import {
  ACT,
  actingOptions,
  bestElsewhere,
  END,
  firstSteps,
  landingOf,
  reachablePositions,
  standing,
  STAY,
  type Acting,
  type Plan,
  type Position,
} from "./plan.ts";
import { preferredReach } from "./profiles.ts";
import { survey, type Situation } from "./situation.ts";
import { loadoutShapes } from "./skills.ts";

/**
 * Cost of each hex further from its leader than a companion keeps to. More
 * than anything else about where it stands, so that with nothing better to do
 * it comes back first.
 */
const LEASH = 30;
/** Cost of each hex its standing somewhere adds to the leader's walk to its enemy... */
const DETOUR = 6;
/** ...counted up to this many hexes. */
const DETOUR_LIMIT = 4;
/** Cost of leaving the leader no way to its enemy at all: more than an attack is worth. */
const CUT_OFF = 100;
/** Cost of standing on the hex line between the leader and its enemy, where a charge would run. */
const ON_THE_LINE = 6;

/**
 * The commands a companion would take on its turn, best first, then
 * `endTurn`. Null when the unit whose turn it is is not a companion, or has
 * no standing leader to follow: the general planner plays it.
 */
export function companionCommands(
  content: Content,
  state: CombatState,
  limit = 6,
): Command[] | null {
  const unit = currentUnit(state);
  if (!unit || unit.role !== "companion") return null;
  const leader = leaderOf(state, unit);
  if (!leader || leader.id === unit.id) return null;
  const sit = survey(content, state, leader);
  if (!sit) return null;

  const positions = reachablePositions(sit);
  const acting = actingOptions(sit, positions);

  // Where it is good to end a move: the general planner's reading of the hex,
  // less what standing there costs the leader; and, apart, how far it is
  // beyond the distance the companion keeps to its leader.
  const leash = leashOf(content, sit.me);
  const hindrance = inTheWay(sit, leader);
  const ground = new Map<number, { free: number; excess: number }>();
  const groundOf = (p: Position) => {
    let known = ground.get(p.cell);
    if (!known) {
      known = {
        free: standing(sit, p, 0) - hindrance(p),
        excess: Math.max(0, hexDistance(p.hex, leader.position) - leash),
      };
      ground.set(p.cell, known);
    }
    return known;
  };
  const free = (p: Position): number => groundOf(p).free;
  const leashed = (p: Position): number => groundOf(p).free - LEASH * groundOf(p).excess;
  const excess = (p: Position): number => groundOf(p).excess;

  // Movement can be split: after acting somewhere, a companion may still walk
  // on. What counts is the best place it could end its move on afterwards.
  const elsewhere = {
    free: bestElsewhere(sit, positions, free),
    leashed: bestElsewhere(sit, positions, leashed),
    near: bestElsewhere(sit, positions, (p) => -excess(p)),
  };
  const endOf = (a: Acting): Position =>
    a.option.endsAt ? landingOf(sit, a.position, a.option.endsAt) : a.position;
  const restFree = (at: Position): number => Math.max(free(at), elsewhere.free(at));
  const restLeashed = (at: Position): number => Math.max(leashed(at), elsewhere.leashed(at));
  const restExcess = (at: Position): number => Math.min(excess(at), -elsewhere.near(at));

  const plan = (a: Acting): Plan => ({
    score: a.option.value + restLeashed(endOf(a)) - a.position.harm,
    position: a.position,
    action: a.option.action,
  });
  // A walk that costs as much as the action brings is not worth making.
  const worthIt = (a: Acting): boolean => a.option.value > a.position.harm;
  const best = (plans: Plan[]): Command[] | null => {
    const steps = plans.length > 0 ? firstSteps(sit, plans, limit) : [];
    return steps.length > 0 ? [...steps, END] : null;
  };

  // 1. The first rule of the loadout that can be applied this turn.
  for (const rule of sit.skills) {
    const uses = acting.filter(
      (a) => a.option.action.type === "skill" && a.option.action.skill === rule.id && worthIt(a),
    );
    const commands = best(uses.map(plan));
    if (commands) return commands;
  }

  // What it would settle for without acting, with and without its leash.
  const idle = (worth: (p: Position) => number): number =>
    positions.reduce(
      (most, p) => Math.max(most, worth(p) + (p.cost === 0 ? STAY : 0) - p.harm),
      -Infinity,
    );
  const idleFree = idle(free);
  const idleLeashed = idle(leashed);
  // The nearest to its leash it can get this turn without crossing anything harmful.
  const nearest = positions.reduce(
    (least, p) => (p.harm > 0 || p.stuck ? least : Math.min(least, excess(p))),
    Infinity,
  );

  // 2. The basic attack: on the leader's focus wherever that takes it; on
  // another enemy only if it can still end its move as near to its leader as
  // it could have without attacking. A unit that fights with its weapon
  // always prefers a blow to none; one that does not weighs it against where
  // the blow would leave it.
  const eager = sit.profile.staysBehind > 0 || sit.me.attack.range < sit.reach ? 0 : ACT;
  const focus = leaderFocus(state);
  const onFocus: Plan[] = [];
  const onThreat: Plan[] = [];
  const onOther: Plan[] = [];
  for (const a of acting) {
    if (a.option.action.type !== "attack" || !worthIt(a)) continue;
    const target = state.units[a.option.action.target];
    if (!target) continue;
    const at = endOf(a);
    const gain = eager + a.option.value - a.position.harm;
    if (target.id === focus?.id) {
      if (gain + restFree(at) > idleFree) onFocus.push(plan(a));
    } else if (restExcess(at) <= nearest && gain + restLeashed(at) > idleLeashed) {
      (canAttack(state, target, leader) ? onThreat : onOther).push(plan(a));
    }
  }
  for (const plans of [onFocus, onThreat, onOther]) {
    const commands = best(plans);
    if (commands) return commands;
  }

  // 3. Nothing to do, or done: the best place to end the move on.
  const resting: Plan[] = positions.map((p) => ({
    score: leashed(p) + (p.cost === 0 ? STAY : 0) - p.harm,
    position: p,
    action: null,
  }));
  return [...firstSteps(sit, resting, limit), END];
}

/**
 * How far from its leader a companion keeps, in hexes: the distance in the
 * rules, or the range of its own intercept reaction when that is shorter, so
 * that a guard stays where it can step in.
 */
function leashOf(content: Content, me: Unit): number {
  let leash = content.rules.companions.followDistance;
  for (const skill of skillsInEffect(content, me, "reaction")) {
    if (skill.reaction?.type !== "intercept") continue;
    const range = attribute(skillAttributes(content, skill, me.skills), skill.reaction.range);
    leash = Math.min(leash, range);
  }
  return Math.max(1, leash);
}

/**
 * What ending a move on a hex would cost the leader: the extra movement it
 * would need to get at its enemy (`sit.goal`) with the companion standing
 * there, and whether the hex lies on the straight line between the two.
 * Nothing once the leader is where it can fight from.
 */
function inTheWay(sit: Situation, leader: Unit): (p: Position) => number {
  const { content, state, grid, me, goal } = sit;
  const nothing = () => 0;
  if (!goal) return nothing;

  // Everybody but the companion itself is where they are; it is the one choosing a hex.
  const others = livingUnits(state)
    .filter((u) => u.id !== me.id && u.id !== leader.id)
    .map((u) => u.position);
  const taken = new Set(others.map((h) => grid.cell(h)));
  const reach = preferredReach(leader, loadoutShapes(content, leader));
  const goalCell = grid.cell(goal.position);
  const fightFrom: Hex[] = [];
  for (const cell of grid.open) {
    const h = grid.hexes[cell] as Hex;
    if (taken.has(cell) || hexDistance(h, goal.position) > reach) continue;
    if (grid.sees(cell, goalCell)) fightFrom.push(h);
  }
  if (fightFrom.length === 0) return nothing;

  const walkTo = (field: Int16Array): number => {
    let least = Infinity;
    for (const h of fightFrom) {
      const steps = field[grid.cell(h)] as number;
      if (steps !== UNREACHABLE && steps < least) least = steps;
    }
    return least;
  };
  const fromLeader = walkField(state, [leader.position], others);
  const walk = walkTo(fromLeader);
  if (walk === 0 || walk === Infinity) return nothing;

  // A hex is on a shortest way when the walk to it and the walk on from it
  // add up to the whole walk. Each way crosses every distance from the leader
  // once, so a hex with company at its distance can always be walked round.
  const toFight = walkField(state, fightFrom, others);
  const onWay = (cell: number): boolean => {
    const before = fromLeader[cell] as number;
    const after = toFight[cell] as number;
    return before > 0 && after !== UNREACHABLE && before + after === walk;
  };
  const company = new Map<number, number>();
  for (const cell of grid.open) {
    if (!onWay(cell)) continue;
    const before = fromLeader[cell] as number;
    company.set(before, (company.get(before) ?? 0) + 1);
  }

  const line = new Set(
    hexLine(leader.position, goal.position)
      .slice(1, -1)
      .map((h) => grid.cell(h)),
  );
  const known = new Map<number, number>();
  return (p) => {
    let cost = known.get(p.cell);
    if (cost === undefined) {
      cost = line.has(p.cell) ? ON_THE_LINE : 0;
      if (onWay(p.cell) && (company.get(fromLeader[p.cell] as number) ?? 0) <= 1) {
        // The only hex at its distance: see how far round the leader would have to go.
        const round = walkTo(walkField(state, [leader.position], [...others, p.hex]));
        cost += round === Infinity ? CUT_OFF : DETOUR * Math.min(round - walk, DETOUR_LIMIT);
      }
      known.set(p.cell, cost);
    }
    return cost;
  };
}
