/**
 * How monsters fight: each picks somebody, and they take turns striking, so
 * only a few blows are ever on their way. The others circle and wait.
 */
import { distance } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { tauntedBy } from "../combat/query.ts";
import type { Unit } from "../combat/types.ts";
import {
  bodyOf,
  brawlMove,
  characters,
  isBusy,
  isReady,
  longCast,
  monsterRules,
  monsters,
  type BrawlCtx,
} from "./context.ts";
import { startMove } from "./moves.ts";
import { angleTo, add, fromAngle, reachOf, scale, wallBetween } from "./space.ts";

/** Decides, and returns where the monster wants to walk (null: stay). */
export function playMonster(ctx: BrawlCtx, unit: Unit): Vec | null {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const rules = monsterRules(content, unit);
  if (!rules) return null;
  const current = body.target ? s.combat.units[body.target] : undefined;
  if (s.time >= body.thinkAt || !current || current.downed) {
    body.thinkAt = s.time + content.brawl.minds.thinkSeconds;
    body.target = pickTarget(ctx, unit)?.id ?? null;
  }
  const target = body.target ? s.combat.units[body.target] : undefined;
  if (!target || isBusy(s, unit, body)) return null;
  const { pos } = bodyOf(s, target.id);
  const away = distance(body.pos, pos);
  const attack = brawlMove(content, rules.attack);

  if (rules.special && isReady(s, body, rules.special)) {
    const special = brawlMove(content, rules.special);
    if (away <= reachOf(special) * 0.6) {
      startMove(ctx, unit, special.id, { target });
      return null;
    }
  }

  const melee = !attack.shot;
  const clear = !wallBetween(s.combat.arena, body.pos, pos);
  const mine = melee ? hasTurn(ctx, unit, target) : true;
  if (
    mine &&
    clear &&
    s.time >= body.nextAt &&
    away <= reachOf(attack) * (melee ? 0.92 : 1) &&
    mayStrike(ctx, target)
  ) {
    startMove(ctx, unit, attack.id, { target });
    // A little unevenness, so that monsters do not fall into step.
    body.nextAt = s.time + rules.every * (0.85 + ctx.rng.next() * 0.3) + attack.windup;
    return null;
  }

  body.angle = angleTo(body.pos, pos);
  if (!clear) return pos;
  if (!melee) {
    if (away > rules.distance + 0.8) return pos;
    if (away < rules.distance - 1.5) return add(body.pos, scale(fromAngle(body.angle), -1));
    return null;
  }
  if (mine) return away > rules.distance ? pos : null;
  return circle(ctx, unit, pos, away);
}

/** Waiting for a turn: keep a distance, and drift round. */
function circle(ctx: BrawlCtx, unit: Unit, around: Vec, away: number): Vec | null {
  const { waitDistance } = ctx.content.brawl.attackers;
  if (away > waitDistance + 1) return around;
  const side = bodyOf(ctx.s, unit.id).temper > 0.5 ? 1 : -1;
  const angle = angleTo(around, bodyOf(ctx.s, unit.id).pos) + side * 0.35;
  return add(around, scale(fromAngle(angle), waitDistance));
}

/** Whether it is among the few that may close in on `target`: the nearest ones. */
function hasTurn(ctx: BrawlCtx, unit: Unit, target: Unit): boolean {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, target.id);
  const near = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
  const mine = near(unit);
  const before = monsters(s).filter((m) => {
    if (m.id === unit.id || bodyOf(s, m.id).target !== target.id) return false;
    const rules = monsterRules(content, m);
    if (!rules || brawlMove(content, rules.attack).shot) return false;
    const gap = near(m) - mine;
    return gap < 0 || (gap === 0 && m.id < unit.id);
  });
  return before.length < content.brawl.attackers.onOne;
}

/** Only so many blows are on their way at a time, in all and at one character. */
function mayStrike(ctx: BrawlCtx, target: Unit): boolean {
  const { s, content } = ctx;
  const { onOne, total } = content.brawl.attackers;
  const coming = monsters(s).filter((m) => {
    const { move } = bodyOf(s, m.id);
    return move && !move.struck;
  });
  const atTarget = coming.filter((m) => bodyOf(s, m.id).target === target.id);
  return coming.length < total && atTarget.length < onOne;
}

/**
 * Whom it goes for: somebody near, somebody who just struck it, somebody in
 * the middle of a long spell; rather not somebody others already crowd.
 */
function pickTarget(ctx: BrawlCtx, unit: Unit): Unit | undefined {
  const { s, content } = ctx;
  const taunted = tauntedBy(s.combat, unit);
  if (taunted && !taunted.downed) return taunted;
  const body = bodyOf(s, unit.id);
  const { attackers } = content.brawl;
  let best: { unit: Unit; score: number } | undefined;
  for (const c of characters(s)) {
    const crowd = monsters(s).filter(
      (m) => m.id !== unit.id && bodyOf(s, m.id).target === c.id,
    ).length;
    let score = 1 - distance(body.pos, bodyOf(s, c.id).pos) / 8;
    if (body.anger && body.anger.at === c.id && body.anger.until > s.time) score += 0.9;
    if (longCast(content, s, c.id)) score += attackers.noticeCasting * body.temper;
    if (body.target === c.id) score += 0.25;
    score -= Math.max(0, crowd - attackers.onOne + 1) * 0.3;
    if (!best || score > best.score) best = { unit: c, score };
  }
  return best?.unit;
}
