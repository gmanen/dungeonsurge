/**
 * How monsters fight: each picks somebody, and they take turns striking, so
 * only a few blows are ever on their way. The others circle and wait.
 */
import type { Move } from "@dungeonsurge/content";
import { add, angleTo, distance, fromAngle, scale, type Vec } from "../space.ts";
import { wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  isBusy,
  isReady,
  longCast,
  monsterRules,
  monsters,
  moveOf,
  skillsFor,
  standing,
  type Ctx,
} from "./context.ts";
import { applyStatus } from "./effects.ts";
import { startMove, stopMove } from "./moves.ts";
import { harms, reachOf } from "./reach.ts";
import { hasStatusFlag } from "./statuses.ts";
import { hasTurn, isNext, limitsOf, mayStrike, swingReach } from "./turns.ts";
import type { Body, CombatEvent, Unit } from "./types.ts";

/** Decides, and returns where the monster wants to walk (null: stay). */
export function playMonster(ctx: Ctx, unit: Unit): Vec | null {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const rules = monsterRules(content, unit);
  if (!rules) return null;
  const current = body.target ? s.units[body.target] : undefined;
  if (s.time >= body.thinkAt || !current || current.downed || hasStatusFlag(current, "hidden")) {
    body.thinkAt = s.time + content.combat.minds.thinkSeconds;
    body.target = pickTarget(ctx, unit)?.id ?? null;
  }
  if (isBusy(s, unit, body)) return null;
  if (body.aloft) return hover(ctx, unit, body.aloft);
  if (body.next) return goOn(ctx, unit);
  const target = body.target ? s.units[body.target] : undefined;
  if (!target) return null;
  const { pos } = bodyOf(s, target.id);
  const away = distance(body.pos, pos);
  const clear = !wallBetween(s.arena, body.pos, pos);
  const attack = moveOf(content, unit, unit.strike);

  const retreat = getsAway(ctx, unit, pos, away);
  if (retreat) return retreat;

  if (useSkill(ctx, unit, target, clear ? away : Infinity)) return null;

  const melee = !attack.shot;
  const mine = !melee || hasTurn(ctx, unit, target);
  if (
    mine &&
    clear &&
    s.time >= body.nextAt &&
    away <= swingReach(attack) &&
    isNext(ctx, unit, target) &&
    mayStrike(ctx, unit, attack, target)
  ) {
    startMove(ctx, unit, attack.id, { target });
    // A little unevenness, so that monsters do not fall into step.
    body.nextAt = s.time + rules.every * (0.85 + ctx.rng.next() * 0.3) + attack.windup;
    if (unit.manner?.fallsBack && melee)
      body.backUntil = s.time + attack.windup + attack.recover + unit.manner.fallsBack.seconds;
    return null;
  }

  body.angle = angleTo(body.pos, pos);
  if (!clear) return pos;
  if (!melee) {
    const cover = behindFriends(ctx, unit, pos);
    if (cover) return distance(body.pos, cover) > 0.7 ? cover : null;
    if (away > rules.distance + 0.8) return pos;
    if (away < rules.distance - 1.5) return add(body.pos, scale(fromAngle(body.angle), -1));
    return null;
  }
  if (mine) return away > rules.distance ? pos : null;
  return wait(ctx, unit, target, away);
}

/** The next blow of several that follow one another, as soon as it may fall; none when its target has got away. */
function goOn(ctx: Ctx, unit: Unit): null {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const { moves, target: id, until } = body.next!;
  const [first, ...rest] = moves;
  const target = s.units[id];
  const move = first && moveOf(content, unit, first);
  const at = target && !target.downed ? bodyOf(s, id).pos : null;
  // One step too far to be struck is no reason to stop: then it strikes the air.
  const near = move && at && distance(body.pos, at) <= reachOf(move) + FALLS_SHORT;
  if (!near || s.time > until || wallBetween(s.arena, body.pos, at)) body.next = null;
  else if (target && mayStrike(ctx, unit, move, target, true))
    startMove(ctx, unit, first, { target }, rest);
  return null;
}
const FALLS_SHORT = 1.2;

/** Seconds somebody stays out of reach at least, however soon those it called are down. */
const LEAST_ALOFT = 1.5;
/** It comes down once its shadow is this near its target, or after so many seconds wherever it is. */
const OVERHEAD = 0.7;
const GIVES_UP = 3;

/** Up out of reach: its shadow goes after its target, and when its time has come it falls. */
function hover(ctx: Ctx, unit: Unit, aloft: NonNullable<Body["aloft"]>): Vec | null {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const target = body.target ? s.units[body.target] : undefined;
  if (!target) return null;
  const { pos } = bodyOf(s, target.id);
  const alone = aloft.called.length > 0 && aloft.called.every((id) => s.units[id]?.downed);
  const due = s.time >= aloft.until || (alone && s.time >= aloft.since + LEAST_ALOFT);
  const over = distance(body.pos, pos) <= OVERHEAD || s.time >= aloft.until + GIVES_UP;
  const lands = moveOf(content, unit, aloft.lands);
  if (!due || !over || !mayStrike(ctx, unit, lands, target, true)) return pos;
  startMove(ctx, unit, aloft.lands, { target });
  return null;
}

/** Whether a skill may be thrown from here: well within its reach, so that stepping aside takes some doing. */
const inReach = (move: Move, away: number): boolean =>
  away <= reachOf(move) * (move.shape.type === "circle" ? 0.6 : 0.9);

/** Uses a skill whose moment it is: on its target, or for its own side. True when it did. */
function useSkill(ctx: Ctx, unit: Unit, target: Unit, away: number): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  for (const { id, move, use } of skillsFor(content, unit, "attack"))
    if (
      isReady(s, body, id) &&
      (use.wounded === undefined || unit.hp < unit.maxHp * use.wounded) &&
      inReach(move, away) &&
      // One of them at a time up there: the others have to be somewhere.
      !(move.climbs && someoneClimbs(ctx, unit)) &&
      (!harms(move) || mayStrike(ctx, unit, move, target))
    ) {
      startMove(ctx, unit, id, { target });
      return true;
    }
  const near = (move: Move, ally: Unit) =>
    ally.id === unit.id || distance(bodyOf(s, ally.id).pos, body.pos) <= reachOf(move);
  for (const { id, use, move } of skillsFor(content, unit, "hurt")) {
    const [worst] = monsters(s)
      .filter((m) => m.hp < m.maxHp * use.below && near(move, m))
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    if (!worst || !isReady(s, body, id)) continue;
    startMove(ctx, unit, id, { target: worst });
    return true;
  }
  for (const { id, move } of skillsFor(content, unit, "fighting")) {
    if (!isReady(s, body, id) || away > JOINED) continue;
    if (move.side !== "allies" && !mayStrike(ctx, unit, move, target)) continue;
    startMove(ctx, unit, id, move.shape.type === "circle" ? {} : { target: unit });
    return true;
  }
  return false;
}

/** Whether one of its side is up there, or on its way. */
const someoneClimbs = ({ s, content }: Ctx, unit: Unit): boolean =>
  standing(s, unit.team).some((u) => {
    const { aloft, move } = bodyOf(s, u.id);
    return aloft !== null || (move !== null && moveOf(content, u, move.id).climbs !== undefined);
  });

/** This near its target, a monster is in the fight. */
const JOINED = 5;

/** How much rather it goes for somebody its family preys on. */
const PREY = 0.7;
const isPrey = (unit: Unit, target: Unit): boolean =>
  target.statuses.some((x) => unit.manner?.preysOn?.includes(x.status));

/** A step, for those who only need to know which way. */
const STEP = 1.5;

/** Running for it, or getting out of reach after a blow: where to. Null when it does neither. */
function getsAway(ctx: Ctx, unit: Unit, from: Vec, away: number): Vec | null {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  const flees = body.flight !== null && body.flight.until > s.time;
  const back = body.backUntil > s.time && away < (unit.manner?.fallsBack?.to ?? 0);
  if (!flees && !back) return null;
  const angle = angleTo(from, body.pos);
  if (!flees) body.angle = angle + Math.PI;
  return add(body.pos, scale(fromAngle(angle), STEP));
}

/** This near whoever they are after, those who fight hand to hand are somebody to stand behind. */
const HOLDS_FRONT = 4.5;

/** For those who shoot from behind their own: the place there. Null without anybody in front. */
function behindFriends(ctx: Ctx, unit: Unit, from: Vec): Vec | null {
  const { s, content } = ctx;
  const { ranks } = unit.manner ?? {};
  if (!ranks) return null;
  const { pos } = bodyOf(s, unit.id);
  const [front] = monsters(s)
    .filter((m) => m.family === unit.family && !moveOf(content, m, m.strike).shot)
    .map((m) => bodyOf(s, m.id).pos)
    .filter((p) => distance(p, from) <= HOLDS_FRONT)
    .sort((a, b) => distance(a, pos) - distance(b, pos));
  if (!front) return null;
  const spot = add(front, scale(fromAngle(angleTo(from, front)), ranks.behind));
  return wallBetween(s.arena, spot, from) || wallBetween(s.arena, pos, spot) ? null : spot;
}

/** Waiting for a turn, each family in its way: round and round, at somebody's back, in front of their own, or still. */
function wait(ctx: Ctx, unit: Unit, target: Unit, away: number): Vec | null {
  const { s, content } = ctx;
  const { waits, ranks } = unit.manner ?? {};
  const body = bodyOf(s, unit.id);
  const { pos: around, angle: looks } = bodyOf(s, target.id);
  const further = isPrey(unit, target) ? 0 : (waits?.further ?? 0);
  const far = limitsOf(ctx).waitDistance + further;
  if (away > far + 1) return around;
  const { drift = 0.35, behind, bursts } = waits ?? {};
  // They stand their ground, whoever comes at them.
  if (drift === 0) return away > far ? around : null;
  if (bursts) {
    const { run, freeze } = bursts;
    if ((s.time + body.temper * (run + freeze)) % (run + freeze) > run) return null;
  }
  const now = angleTo(around, body.pos);
  const spread = (body.temper - 0.5) * 2;
  const shooters = ranks
    ? monsters(s).filter((m) => m.family === unit.family && moveOf(content, m, m.strike).shot)
    : [];
  const [shooter] = shooters
    .map((m) => bodyOf(s, m.id).pos)
    .sort((a, b) => distance(a, body.pos) - distance(b, body.pos));
  const goal = behind
    ? looks + Math.PI + spread
    : shooter && angleTo(around, shooter) + spread * 0.6;
  const side = spread > 0 ? 1 : -1;
  // The shorter way round to there, if there is somewhere it wants to be.
  const left =
    goal === undefined ? side * drift : Math.atan2(Math.sin(goal - now), Math.cos(goal - now));
  const turn = Math.max(-drift, Math.min(drift, left));
  return add(around, scale(fromAngle(now + turn), far));
}

/** What the fall of one does to the others of its family: they run for it, or it makes them wild. */
export function loseHeart(ctx: Ctx, events: readonly CombatEvent[]): void {
  const { s } = ctx;
  for (const e of events) {
    if (e.type !== "downed") continue;
    const fallen = s.units[e.unit];
    if (!fallen?.family || fallen.team !== "monsters") continue;
    const { pos } = bodyOf(s, fallen.id);
    const others = monsters(s).filter((m) => m.family === fallen.family && !leads(m));
    const led = standing(s, "monsters").some((m) => m.family === fallen.family && leads(m));
    const routed: string[] = [];
    for (const m of others) {
      const body = bodyOf(s, m.id);
      const { avenges, routs } = m.manner ?? {};
      const away = distance(body.pos, pos);
      if (avenges && away <= avenges.within) applyStatus(ctx, m, avenges, fallen);
      if (!routs || led || body.flight || (away > routs.within && !leads(fallen))) continue;
      stopMove(ctx, m);
      body.flight = { until: s.time + routs.seconds };
      routed.push(m.id);
    }
    if (routed.length > 0) ctx.out.push({ type: "routed", units: routed });
  }
}

/** While one of these stands, the others hold. */
const leads = (unit: Unit): boolean => unit.boss !== undefined || unit.tags.includes("elite");

/**
 * Whom it goes for: somebody near, somebody who just struck it, somebody in
 * the middle of a long spell; rather not somebody others already crowd.
 */
function pickTarget(ctx: Ctx, unit: Unit): Unit | undefined {
  const { s, content } = ctx;
  const seen = characters(s).filter((c) => !hasStatusFlag(c, "hidden"));
  const taunt = unit.statuses.find((x) => x.flags?.includes("taunt"));
  const taunter = seen.find((c) => c.id === taunt?.source);
  if (taunter) return taunter;
  const body = bodyOf(s, unit.id);
  const { attackers } = content.combat;
  const { onOne } = limitsOf(ctx);
  let best: { unit: Unit; score: number } | undefined;
  for (const c of seen) {
    const crowd = monsters(s).filter(
      (m) => m.id !== unit.id && bodyOf(s, m.id).target === c.id,
    ).length;
    let score = 1 - distance(body.pos, bodyOf(s, c.id).pos) / 8;
    if (body.anger && body.anger.at === c.id && body.anger.until > s.time) score += 0.9;
    if (longCast(content, s, c.id)) score += attackers.noticeCasting * body.temper;
    if (isPrey(unit, c)) score += PREY;
    if (body.target === c.id) score += 0.25;
    score -= Math.max(0, crowd - onOne + 1) * 0.3;
    if (!best || score > best.score) best = { unit: c, score };
  }
  return best?.unit;
}
