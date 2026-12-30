/**
 * Turns to strike: which monsters may close in on somebody, and when the next
 * blow may start. It holds for everything meant to harm, plain blows and
 * skills, near and far, so that each one can be seen and dodged.
 */
import type { Combat, Move } from "@dungeonsurge/content";
import { angleTo, distance } from "../space.ts";
import { wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  isBusy,
  isHeap,
  monsters,
  moveOf,
  standing,
  type Ctx,
  type View,
} from "./context.ts";
import { leavesWayOut, spoiltAround, type Threat } from "./escape.ts";
import { harms, reaches, reachOf } from "./reach.ts";
import { hasStatusFlag } from "./statuses.ts";
import type { Unit } from "./types.ts";

type Limits = Combat["attackers"]["party"];

/** What monsters keep to now: less against somebody who stands alone, who must be able to dodge each blow; more in a hard run. */
export function limitsOf({ s, content }: View): Limits {
  const { alone, party } = content.combat.attackers;
  if (characters(s).length <= 1) return alone;
  const { more, apart } = s.pressure;
  return {
    ...party,
    total: party.total + more,
    apart: party.apart * apart,
  };
}

/** Within this share of its reach, a monster swings: a step back should not be enough to spoil it. */
export const swingReach = (move: Move): number => reachOf(move) * (move.shot ? 1 : 0.92);

/** Whom a move would strike if it fell now: the one it is meant for, and whoever stands in its way. */
function caughtBy(ctx: View, unit: Unit, move: Move, target: Unit): Unit[] {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const at = bodyOf(s, target.id).pos;
  const from = { pos, angle: angleTo(pos, at) };
  // One that falls on several places may strike anywhere among them.
  const { shape } = move;
  if (shape.type === "spot" && shape.scatter) {
    const { radius, scatter } = shape;
    move = { ...move, shape: { ...shape, radius: radius + scatter.within } };
  }
  return characters(s).filter(
    (c) => c.id === target.id || reaches(content, move, from, bodyOf(s, c.id).pos, at),
  );
}

/** Takes a stretch of floor that everybody near has to keep clear of, not just whoever stands at arm's length. */
export const sweeps = ({ shape }: Pick<Move, "shape">): boolean =>
  shape.type !== "arc" && shape.type !== "single";

/** The blows on their way: who strikes, when it falls, and on whom. */
function comingBlows(ctx: View) {
  const { s, content } = ctx;
  return standing(s, "monsters").flatMap((by) => {
    const { move: state } = bodyOf(s, by.id);
    if (!state || state.struck) return [];
    const move = moveOf(content, by, state.id);
    if (!harms(move)) return [];
    const target = s.units[state.target ?? ""];
    const on = target && !target.downed ? caughtBy(ctx, by, move, target) : [];
    const threat: Threat = {
      move,
      from: bodyOf(s, by.id),
      at: state.at,
      around: state.around,
      left: state.hitsAt - s.time,
    };
    return [{ id: state.id, hitsAt: state.hitsAt, on, threat }];
  });
}

/**
 * Whether `unit` may start `move` on `target` now. For everybody it would
 * strike: few blows are on their way, it falls well apart from the others,
 * and the same skill has not just been used on them. Few of them all sweep
 * the floor at once, none spoils ground where much of it is spoilt already,
 * and nobody is left without a way out.
 */
export function mayStrike(
  ctx: View,
  unit: Unit,
  move: Move,
  target: Unit,
  /** It follows another of its blows by itself. */
  chained = false,
): boolean {
  const { s, content } = ctx;
  const { onOne, total, sweeping, ...limits } = limitsOf(ctx);
  const { sameSkill, chained: close, react, spoilt } = content.combat.attackers;
  const apart = chained ? Math.min(limits.apart, close) : limits.apart;
  const coming = comingBlows(ctx);
  if (coming.length >= total) return false;
  if (sweeps(move) && coming.filter((b) => sweeps(b.threat.move)).length >= sweeping) return false;
  const falls = s.time + move.windup;
  const inTurn = caughtBy(ctx, unit, move, target).every((c) => {
    const theirs = coming.filter((b) => b.on.some((u) => u.id === c.id));
    if (theirs.length >= onOne) return false;
    if (theirs.some((b) => Math.abs(b.hitsAt - falls) < apart)) return false;
    const { blows } = bodyOf(s, c.id);
    if (Object.values(blows).some((at) => falls - at < apart)) return false;
    if (!move.cooldown) return true;
    const last = blows[move.id];
    return !theirs.some((b) => b.id === move.id) && !(last && s.time - last < sameSkill);
  });
  if (!inTurn) return false;
  const { pos } = bodyOf(s, unit.id);
  const at = bodyOf(s, target.id).pos;
  if (move.leaves && spoiltAround(ctx, at) > spoilt) return false;
  const next = { move, from: { pos, angle: angleTo(pos, at) }, at, left: move.windup };
  // While it still turns with them, walking away is no use yet.
  const turns = move.windup * (move.follow ?? content.combat.attackers.follow);
  return leavesWayOut(
    ctx,
    next,
    coming.map((b) => b.threat),
    Math.max(react, turns),
  );
}

/** Whether nobody else who could strike `target` now has waited longer. */
export function isNext(ctx: View, unit: Unit, target: Unit): boolean {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, target.id);
  const { nextAt } = bodyOf(s, unit.id);
  return !monsters(s).some((m) => {
    const body = bodyOf(s, m.id);
    return (
      m.id !== unit.id &&
      body.target === target.id &&
      body.nextAt < nextAt &&
      !isBusy(s, m, body) &&
      distance(body.pos, pos) <= swingReach(moveOf(content, m, m.strike)) &&
      !wallBetween(s.arena, body.pos, pos)
    );
  });
}

/** Having waited longer than this counts for no more: one that cannot get through must not hold up the rest. */
const PATIENCE = 8;

/** Whether it is among the few that may close in on `target`: those who could strike soonest. The others circle. */
export function hasTurn(ctx: Ctx, unit: Unit, target: Unit): boolean {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, target.id);
  const { onOne, waitDistance } = limitsOf(ctx);
  const soon = (m: Unit): number => {
    const further = m.manner?.waits?.further ?? 0;
    const body = bodyOf(s, m.id);
    const strike = moveOf(content, m, m.strike);
    const gap = distance(body.pos, pos) - swingReach(strike);
    if (body.target !== target.id || strike.shot || gap > waitDistance + Math.max(0, further))
      return Infinity;
    if (isHeap(body) || body.backUntil > s.time || (body.flight?.until ?? 0) > s.time)
      return Infinity;
    if (hasStatusFlag(m, "stun") || hasStatusFlag(m, "root")) return Infinity;
    if (wallBetween(s.arena, body.pos, pos)) return Infinity;
    return Math.max(body.nextAt - s.time, -PATIENCE) + Math.max(0, gap) / m.speed;
  };
  const mine = soon(unit);
  if (mine === Infinity) return false;
  const before = monsters(s).filter((m) => {
    if (m.id === unit.id) return false;
    const theirs = soon(m);
    return theirs < mine || (theirs === mine && m.id < unit.id);
  });
  return before.length < onOne;
}

/** Remembers that a monster's blow fell on somebody, whether it wounded them or not. */
export function noteBlow(ctx: Ctx, target: Unit, move: Move): void {
  bodyOf(ctx.s, target.id).blows[move.id] = ctx.s.time;
}
