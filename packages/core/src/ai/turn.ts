/**
 * Looking ahead within a turn (D29).
 *
 * A turn is movement plus action points, so what an action is worth depends
 * on what the unit can still do after it: a cheap setup and the blow that
 * pays off on it, two blows instead of one heavy skill, a kill and then the
 * next enemy. The planner asks, for an action from a position, what the best
 * rest of the turn is worth (`Ahead.after`): the actions that follow, in
 * the best order, and where the unit then ends its move.
 *
 * The rest of the turn is found by search. After each action the fight is
 * read as that action is expected to leave it (`project`: hit points,
 * statuses, action points, mana, cooldowns, job resources, ground), and the
 * options that are then open are weighed in that fight with the same worths
 * as any single action (`value.ts`). So a payoff counts once its setup is
 * expected to be in place, a status is not laid twice, and what was laid on
 * an enemy counts for nothing once that enemy is expected to be down.
 *
 * Nothing is remembered between commands: the unit takes the first command
 * of the best turn, the engine rolls the dice, and the next command is
 * planned again from what really happened. The search is bounded so that a
 * command never costs more than a fixed amount of work.
 */
import { indexContent } from "@dungeonsurge/content";
import { hexDistance, hexKey } from "../hex.ts";
import { actionPointsPerTurn } from "../combat/statuses.ts";
import type { CombatState, StatusInstance, Unit } from "../combat/types.ts";
import {
  landingOf,
  optionsFrom,
  outcomeOf,
  type Acting,
  type Option,
  type Position,
} from "./options.ts";
import { canStrike, usableSkills, type Situation } from "./situation.ts";
import { enterHarm, LIKELY } from "./value.ts";

/** How many times a command may read the fight ahead: past that, what follows an action counts for nothing. */
const READS = 120;
/** How many places elsewhere are tried for the rest of a turn after an action. */
const DETOURS = 3;
/** No turn holds more actions than this, whatever the action points say. */
const DEPTH = 8;

/**
 * What the best rest of a turn adds, by how the turn ends: on the hex the
 * search started from after an action aimed at the enemy (`engaged`) or
 * without one (`idle`), where the ground the unit then stands on is still to
 * be added; or somewhere else (`moved`, a dash or a walk), ground included.
 * `-Infinity` where a turn cannot end that way.
 */
interface Rest {
  engaged: number;
  idle: number;
  moved: number;
}

const NEVER = -Infinity;
const stop = (engaged: boolean): Rest =>
  engaged ? { engaged: 0, idle: NEVER, moved: NEVER } : { engaged: NEVER, idle: 0, moved: NEVER };

export interface Ahead {
  /**
   * What the best rest of the turn is worth after `option` from `position`,
   * on top of the option's own value: the actions that follow and the ground
   * the unit ends its move on.
   */
  after(position: Position, option: Option): number;
  /**
   * The most the rest of the turn could add to an option's own value, the
   * ground left out: nothing when the option leaves too few action points
   * for anything else.
   */
  atMost(option: Option): number;
}

/**
 * Prepares the search for one command. `acting` is everything the unit could
 * do right now, and `ground(position, engaged)` how good a hex is to be on
 * once the unit is done acting. Null when no option leaves the action points
 * for another: there is nothing to look ahead to.
 */
export function lookAhead(
  sit: Situation,
  acting: readonly Acting[],
  ground: (position: Position, engaged: boolean) => number,
): Ahead | null {
  const points = sit.turn.actionPoints;
  if (!acting.some((a) => follows(sit, points, a.option))) return null;

  // Where each action can be made from, best place first, and what can be done from each hex.
  const byKey = new Map<string, Acting[]>();
  const atCell = new Map<number, Option[]>();
  let rate = 0;
  for (const a of acting) {
    let places = byKey.get(a.option.key);
    if (!places) byKey.set(a.option.key, (places = []));
    places.push(a);
    let options = atCell.get(a.position.cell);
    if (!options) atCell.set(a.position.cell, (options = []));
    options.push(a.option);
    rate = Math.max(rate, a.option.value / Math.max(1, a.option.ap));
  }
  const score = (a: Acting): number =>
    a.option.value + ground(a.position, a.option.engages) - a.position.harm;
  const scores = new Map<Acting, number>();
  for (const a of acting) scores.set(a, score(a));
  for (const places of byKey.values()) {
    places.sort(
      (a, b) =>
        (scores.get(b) as number) - (scores.get(a) as number) || a.position.cell - b.position.cell,
    );
  }
  const keys = [...byKey.keys()].sort((a, b) => {
    const best = (key: string) => scores.get((byKey.get(key) as Acting[])[0] as Acting) as number;
    return best(b) - best(a) || (a < b ? -1 : a > b ? 1 : 0);
  });

  // The reaches that tell one hex from another for this unit: its weapon's and its skills'.
  const ranges = [
    ...new Set([1, sit.me.attack.range, ...sit.skills.map((s) => s.targeting.range + s.spread)]),
  ].sort((a, b) => a - b);
  const others = [...sit.enemies, ...sit.allies];
  const otherCells = others.map((u) => sit.grid.cell(u.position));

  let reads = 0;
  const settle = (position: Position, rest: Rest): number =>
    Math.max(
      rest.engaged + ground(position, true),
      rest.idle + ground(position, false),
      rest.moved,
    );

  /**
   * The best rest of a turn from a position in a fight read ahead. `engaged`
   * says whether an action aimed at the enemy came before, `done` which
   * actions did. The same actions in another order leave much the same
   * fight, so what can follow them is worked out once.
   */
  const seen = new Map<string, Rest>();
  const follow = (
    now: Situation,
    position: Position,
    engaged: boolean,
    done: readonly string[],
  ): Rest => {
    const rest = stop(engaged);
    // Nothing it could pay for, cooldowns counted: the turn ends here.
    if (!now.strikes && now.usable.length === 0) return rest;
    const key = `${position.cell}|${position.cost}|${engaged ? 1 : 0}|${done.join(";")}`;
    const known = seen.get(key);
    if (known) return known;
    if (done.length >= DEPTH || reads >= READS) return rest;
    reads++;
    for (const option of optionsFrom(now, position)) {
      const next = afterIn(now, position, option, engaged, done);
      rest.engaged = Math.max(rest.engaged, option.value + next.engaged);
      rest.idle = Math.max(rest.idle, option.value + next.idle);
      rest.moved = Math.max(rest.moved, option.value + next.moved);
    }
    seen.set(key, rest);
    return rest;
  };

  /** The best rest of a turn after one more action. */
  const afterIn = (
    now: Situation,
    position: Position,
    option: Option,
    engaged: boolean,
    done: readonly string[],
  ): Rest => {
    const then = engaged || option.engages;
    const landing = option.endsAt ? landingOf(now, position, option.endsAt) : position;
    const rest = follows(now, now.turn.actionPoints, option)
      ? follow(project(now, position, option), landing, then, alongWith(done, option.key))
      : stop(then);
    // A dash leaves the unit on another hex: whatever follows ends there.
    return option.endsAt ? { engaged: NEVER, idle: NEVER, moved: settle(landing, rest) } : rest;
  };

  /**
   * Two hexes with the same signature offer the same turn: the same options
   * at the same worth, and the same units within each of the unit's reaches.
   */
  const signatures = new Map<number, string>();
  const signature = (position: Position): string => {
    let known = signatures.get(position.cell);
    if (known === undefined) {
      known = "";
      for (const o of atCell.get(position.cell) ?? []) {
        known += `${o.key}=${o.value.toFixed(4)}${o.endsAt ? `>${hexKey(o.endsAt)}` : ""};`;
      }
      known += "#";
      for (let i = 0; i < others.length; i++) {
        const unit = others[i] as Unit;
        const sees = sit.grid.sees(position.cell, otherCells[i] as number);
        const distance = hexDistance(position.hex, unit.position);
        for (const range of ranges) known += sees && distance <= range ? "1" : "0";
      }
      signatures.set(position.cell, known);
    }
    return known;
  };

  /**
   * The best rest of the turn somewhere else: after `option`, the unit walks
   * on to a hex from which it can do what it could not do from here (the
   * next enemy once this one is down, a blow after a spell).
   */
  const detour = (position: Position, option: Option): number => {
    const landing = option.endsAt ? landingOf(sit, position, option.endsAt) : position;
    const left = sit.turn.movementLeft - landing.cost;
    const spare = points - option.ap;
    if (left <= 0 || spare < sit.cheapest) return NEVER;
    const here = atCell.get(landing.cell);
    const places: Position[] = [];
    for (const key of keys) {
      if (places.length >= DETOURS) break;
      const candidates = byKey.get(key) as Acting[];
      const first = (candidates[0] as Acting).option;
      if (first.ap > spare || here?.some((o) => o.key === key)) continue;
      // A skill that is now on cooldown is not used again elsewhere.
      if (first.read && first.read.id === option.read?.id && first.read.cooldown > 0) continue;
      const near = candidates.find(
        (a) =>
          a.position.cell !== landing.cell &&
          hexDistance(landing.hex, a.position.hex) <= left &&
          !places.some((p) => p.cell === a.position.cell),
      );
      if (!near) continue;
      const walked = hexDistance(landing.hex, near.position.hex);
      places.push({ ...near.position, cost: landing.cost + walked, steps: 0, harm: 0 });
    }
    if (places.length === 0 || reads >= READS) return NEVER;
    reads++;
    const next = project(sit, position, option);
    let best = NEVER;
    for (const place of places) {
      const rest = follow(next, place, option.engages, [option.key]);
      best = Math.max(best, settle(place, rest) - enterHarm(sit, place.hex).harm);
    }
    return best;
  };

  const known = new Map<string, Rest>();
  return {
    after(position, option) {
      // What follows on the spot is the same from every hex with the same signature.
      const key = `${option.key}|${signature(position)}`;
      let rest = known.get(key);
      if (!rest) known.set(key, (rest = afterIn(sit, position, option, false, [])));
      return Math.max(settle(position, rest), detour(position, option));
    },
    atMost(option) {
      // Twice the best an action point buys right now: a payoff can double a blow.
      return follows(sit, points, option) ? 2 * rate * (points - option.ap + refund(option)) : 0;
    },
  };
}

/** The actions done so far and one more, in an order that does not depend on the order they were done in. */
const alongWith = (done: readonly string[], key: string): string[] => [...done, key].sort();

/** Action points a payoff could give back after an option (D28). */
const refund = (option: Option): number => option.read?.payoff?.refund ?? 0;

/** True when the unit could pay for something else after `option`, with `points` action points now. */
const follows = (sit: Situation, points: number, option: Option): boolean =>
  points - option.ap + refund(option) >= sit.cheapest;

/**
 * The fight as an option used from `position` is expected to leave it, read
 * for the same unit: what it costs is paid, the damage and the healing it is
 * expected to do are done, the statuses it is likely to apply or remove are
 * applied or removed, and so is the ground it leaves. Units stay where they
 * are: the planner says where the unit that is planning stands.
 */
export function project(sit: Situation, position: Position, option: Option): Situation {
  const { content, state, me, turn, grid } = sit;
  const out = outcomeOf(sit, position, option);
  const index = indexContent(content);

  const changed = new Map<string, Unit>();
  const edit = (id: string): Unit | null => {
    let unit = changed.get(id);
    if (!unit) {
      const before = id === me.id ? me : state.units[id];
      if (!before || before.downed) return null;
      changed.set(id, (unit = { ...before }));
    }
    return unit;
  };
  /** True once somebody's statuses or the ground changed: what was worked out about strikes no longer holds. */
  let reshaped = false;

  const mine = edit(me.id) as Unit;
  mine.resources = { ...out.pool };
  if (option.read) {
    mine.mana = Math.max(0, me.mana - option.read.mana);
    if (option.read.cooldown > 0) {
      mine.cooldowns = { ...me.cooldowns, [option.read.id]: option.read.cooldown };
    }
  }

  for (const [id, amount] of out.hurt) {
    const unit = edit(id);
    if (unit) unit.hp = Math.max(0, unit.hp - amount);
  }
  for (const [id, amount] of out.healed) {
    const unit = edit(id);
    if (unit) unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  }
  for (const applied of out.applied) {
    if (applied.chance < LIKELY) continue;
    const unit = edit(applied.unit);
    if (!unit) continue;
    // As the engine applies it: the turn in progress does not count, and a status refreshes.
    const turnsLeft = applied.turns + (unit.id === me.id ? 1 : 0);
    const carried = unit.statuses.find((s) => s.status === applied.status);
    const flags = index.statuses.get(applied.status)?.flags;
    const charges =
      applied.charges === undefined
        ? carried?.charges
        : Math.max(carried?.charges ?? 0, applied.charges);
    const instance: StatusInstance = {
      status: applied.status,
      turnsLeft: Math.max(carried?.turnsLeft ?? 0, turnsLeft),
      potency: Math.max(carried?.potency ?? applied.potency, applied.potency),
      source: me.id,
      ...(charges !== undefined ? { charges } : {}),
      ...(flags ? { flags: [...flags] } : {}),
    };
    unit.statuses = [...unit.statuses.filter((s) => s.status !== applied.status), instance];
    reshaped = true;
  }
  for (const removed of out.removed) {
    const unit = edit(removed.unit);
    if (!unit) continue;
    unit.statuses = unit.statuses.filter((s) => s.status !== removed.status);
    reshaped = true;
  }
  for (const id of out.charges) {
    mine.statuses = mine.statuses.flatMap((s) => {
      if (s.status !== id || s.charges === undefined) return [s];
      return s.charges > 1 ? [{ ...s, charges: s.charges - 1 }] : [];
    });
    reshaped = true;
  }

  let arena = state.arena;
  if (out.terrain.length > 0) {
    const laid = { ...arena.terrain };
    for (const t of out.terrain) {
      const key = hexKey(t.hex);
      const under = laid[key];
      const reaction =
        under && index.terrains.get(t.terrain)?.reactions?.find((r) => r.with === under.terrain);
      const id = reaction ? reaction.becomes : t.terrain;
      if (id === null) {
        delete laid[key];
        continue;
      }
      const moveCost = index.terrains.get(id)?.moveCost ?? 1;
      laid[key] = {
        terrain: id,
        turnsLeft: t.turns,
        potency: t.potency,
        source: me.id,
        ...(moveCost !== 1 ? { moveCost } : {}),
      };
    }
    arena = { ...arena, terrain: laid };
    reshaped = true;
  }

  // Action points: the cost, what a payoff gives back, and what a status the unit gained or lost adds or takes.
  let points = turn.actionPoints - option.ap + out.refund;
  if (mine.statuses !== me.statuses) {
    points += actionPointsPerTurn(content, mine) - actionPointsPerTurn(content, me);
  }

  const units = { ...state.units };
  for (const [id, unit] of changed) units[id] = unit;
  const next: CombatState = {
    ...state,
    units,
    arena,
    turn: { ...turn, actionPoints: Math.max(0, points) },
  };
  const now = (unit: Unit): Unit => changed.get(unit.id) ?? unit;
  const unitAt = sit.unitAt.slice();
  for (const unit of changed.values()) {
    const cell = grid.cell(unit.position);
    if (cell >= 0) unitAt[cell] = unit;
  }

  let down = sit.down;
  if (out.downs.size > 0) {
    down = new Map(sit.down);
    for (const [id, chance] of out.downs) {
      down.set(id, 1 - (1 - (down.get(id) ?? 0)) * (1 - chance));
    }
  }
  let credit = sit.credit;
  if (out.lingering.size > 0) {
    credit = new Map(sit.credit);
    for (const [id, worth] of out.lingering) {
      credit.set(id, Math.max(0, (credit.get(id) ?? 0) + worth));
    }
  }

  return {
    ...sit,
    state: next,
    turn: next.turn as NonNullable<CombatState["turn"]>,
    me: mine,
    enemies: sit.enemies.map(now),
    targets: sit.targets.map(now),
    allies: sit.allies.map(now),
    unitAt,
    usable: usableSkills(content, next, mine, sit.skills, sit.reserve),
    strikes: canStrike(next, mine),
    fresh: false,
    // The walk, if any, is behind the unit: it holds what the action left it.
    moved: true,
    down,
    credit,
    memo: {
      ...sit.memo,
      // A trigger may wait for a state, for ground or for a wound.
      triggers: new Map(),
      // What can still be paid for has changed.
      openers: new Map(),
      ...(reshaped
        ? {
            strikes: new Map(),
            hitChances: new Map(),
            damages: new Map(),
            mobility: new Map(),
            blows: new Map(),
            riders: new Map(),
            enterHarm: arena === state.arena ? sit.memo.enterHarm : new Map(),
          }
        : {}),
    },
  };
}
