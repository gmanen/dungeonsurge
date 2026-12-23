/** Starting a move, landing it, and what a blow does to whoever it strikes. */
import type { BrawlMove } from "@dungeonsurge/content";
import { distance } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { applyStatus, dealDamage, heal } from "../combat/effects.ts";
import { attackDamage } from "../combat/formulas.ts";
import { statusDamageMultiplier } from "../combat/statuses.ts";
import type { Unit } from "../combat/types.ts";
import {
  bodyOf,
  brawlMove,
  characters,
  companionRules,
  foesOf,
  leader,
  leaderPayoffs,
  maySay,
  monsterRules,
  say,
  statusLines,
  type BrawlCtx,
} from "./context.ts";
import {
  add,
  angleTo,
  behindShield,
  fromAngle,
  offSegment,
  reaches,
  scale,
  sub,
  unit as unitVec,
  wallBetween,
} from "./space.ts";
import type { BrawlMoveState } from "./types.ts";

export function startMove(
  ctx: BrawlCtx,
  unit: Unit,
  id: string,
  aim: { target?: Unit; at?: Vec; angle?: number } = {},
): void {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  const move = brawlMove(ctx.content, id);
  const at = aim.at ?? (aim.target ? bodyOf(s, aim.target.id).pos : undefined);
  if (aim.angle !== undefined) body.angle = aim.angle;
  else if (at && distance(at, body.pos) > 0.05) body.angle = angleTo(body.pos, at);
  if (move.shape.type === "arc" && move.lunge)
    shove(ctx, unit, body.angle, move.lunge, move.windup);
  body.move = {
    id,
    startedAt: s.time,
    hitsAt: s.time + move.windup,
    endsAt: s.time + move.windup + move.recover,
    struck: false,
    ...(aim.target ? { target: aim.target.id } : {}),
    ...(at ? { at: { ...at } } : {}),
    ...(move.long ? { setbacks: 0 } : {}),
  };
  ctx.out.push({
    type: "moveStarted",
    unit: unit.id,
    move: id,
    seconds: move.windup,
    ...(aim.target ? { target: aim.target.id } : {}),
    ...(at ? { at: { ...at } } : {}),
  });
  if (move.long) {
    body.said["chant-line"] = 0;
    say(ctx, unit, "ask", move.long.ask);
  }
}

/** Gives a move up. One that has not landed costs no cooldown. */
export function stopMove(ctx: BrawlCtx, unit: Unit): void {
  const body = bodyOf(ctx.s, unit.id);
  if (!body.move) return;
  if (!body.move.struck) ctx.out.push({ type: "moveStopped", unit: unit.id, move: body.move.id });
  body.move = null;
}

/** Slides somebody along: a knock back, or a step into a blow. */
export function shove(
  ctx: BrawlCtx,
  unit: Unit,
  angle: number,
  length: number,
  seconds: number,
): void {
  const dir = fromAngle(angle);
  const k = length / Math.max(seconds, ctx.content.brawl.tickSeconds);
  bodyOf(ctx.s, unit.id).push = { x: dir.x * k, y: dir.y * k, until: ctx.s.time + seconds };
}

/** Moves a move along: a long spell follows its target, chants and falls; a blow lands; a rush runs. */
export function advanceMove(ctx: BrawlCtx, unit: Unit): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const state = body.move;
  if (!state) return;
  const move = brawlMove(content, state.id);

  if (!state.struck) {
    aimMove(ctx, unit, state, move);
    if (s.time < state.hitsAt) return;
    state.struck = true;
    if (move.cooldown) body.ready[move.id] = s.time + move.cooldown;
    if (move.long) say(ctx, unit, "release", move.long.release);
    land(ctx, unit, state, move);
    return;
  }
  if (state.hit) runDash(ctx, unit, state, move);
  if (s.time >= state.endsAt) body.move = null;
}

/** Until shortly before it strikes, a companion's or monster's blow follows its target. */
function aimMove(ctx: BrawlCtx, unit: Unit, state: BrawlMoveState, move: BrawlMove): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const left = state.hitsAt - s.time;
  if (move.long) {
    const lines = move.long.chant;
    const said = Math.floor(((s.time - state.startedAt) / move.windup) * (lines.length + 1));
    const last = Number(body.said["chant-line"] ?? 0);
    if (said > last && said <= lines.length && left > move.long.lockBefore) {
      ctx.out.push({
        type: "said",
        unit: unit.id,
        kind: "chant",
        text: lines[said - 1] as string,
      });
      body.said["chant-line"] = said;
    }
    if (left > move.long.lockBefore && move.shape.type === "spot") {
      const best = bestSpot(ctx, unit, move);
      if (best) state.at = best.at;
    }
    if (state.at) body.angle = angleTo(body.pos, state.at);
    return;
  }
  if (unit.role === "leader" || !state.target) return;
  const lock = unit.team === "monsters" ? content.brawl.attackers.aimLock : 0;
  const target = s.combat.units[state.target];
  if (left <= lock || !target || target.downed) return;
  const pos = bodyOf(s, target.id).pos;
  body.angle = angleTo(body.pos, pos);
  state.at = { ...pos };
}

/** The place where a spell catches the most enemies, and how many. */
export function bestSpot(
  ctx: Pick<BrawlCtx, "s" | "content">,
  unit: Unit,
  move: BrawlMove,
): { at: Vec; count: number } | null {
  if (move.shape.type !== "spot") return null;
  const { range, radius } = move.shape;
  const from = bodyOf(ctx.s, unit.id).pos;
  const foes = foesOf(ctx.s, unit).map((f) => bodyOf(ctx.s, f.id).pos);
  const spots = foes.flatMap((a, i) => [a, ...foes.slice(i + 1).map((b) => scale(add(a, b), 0.5))]);
  let best: { at: Vec; count: number; spread: number } | null = null;
  for (const at of spots) {
    if (distance(from, at) > range) continue;
    const near = foes.map((f) => distance(f, at)).filter((d) => d <= radius);
    const spread = near.reduce((a, b) => a + b, 0);
    if (!best || near.length > best.count || (near.length === best.count && spread < best.spread))
      best = { at: { ...at }, count: near.length, spread };
  }
  return best;
}

function land(ctx: BrawlCtx, unit: Unit, state: BrawlMoveState, move: BrawlMove): void {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  const at = state.at;

  if (move.heals) {
    const patient = (state.target && s.combat.units[state.target]) || unit;
    heal(ctx, patient, patient.maxHp * move.heals, unit);
    ctx.out.push({ type: "moveStruck", unit: unit.id, move: move.id, hit: [patient.id] });
    return;
  }
  if (move.shape.type === "dash") {
    const length = Math.min(
      move.shape.length,
      // Somebody with a target stops at it; the player's rush stops where it was aimed.
      at ? Math.max(0.6, distance(body.pos, at)) : move.shape.length,
    );
    const seconds = length / ctx.content.brawl.dashSpeed;
    shove(ctx, unit, body.angle, length, seconds);
    state.at = add(body.pos, scale(fromAngle(body.angle), length));
    state.hit = [];
    state.endsAt = s.time + seconds + move.recover;
    ctx.out.push({ type: "moveStruck", unit: unit.id, move: move.id, hit: [], at: state.at });
    return;
  }

  const hit = struckBy(ctx, unit, state, move);
  ctx.out.push({
    type: "moveStruck",
    unit: unit.id,
    move: move.id,
    hit: hit.map((h) => h.id),
    ...(at ? { at } : {}),
  });
  // Who stands behind a shield is settled before anybody falls: it holds for the whole blow.
  const origin = move.shape.type === "spot" && at ? at : body.pos;
  const shields = hit.map((target) => shieldFor(ctx, target, origin));
  hit.forEach((target, i) => strike(ctx, unit, target, move, origin, shields[i] ?? null));
}

function struckBy(ctx: BrawlCtx, unit: Unit, state: BrawlMoveState, move: BrawlMove): Unit[] {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const foes = foesOf(s, unit);
  const pos = (u: Unit) => bodyOf(s, u.id).pos;
  const { arena } = s.combat;
  if (move.shape.type === "single") {
    return foes.filter((f) => f.id === state.target && !wallBetween(arena, body.pos, pos(f)));
  }
  const inReach = foes.filter(
    (f) =>
      reaches(content.brawl, move, body, pos(f), state.at) &&
      (move.shape.type === "spot" || !wallBetween(arena, body.pos, pos(f))),
  );
  if (move.shape.type !== "line") return inReach;
  // A shot stops at the first body in its way.
  inReach.sort((a, b) => distance(body.pos, pos(a)) - distance(body.pos, pos(b)));
  return inReach.slice(0, 1);
}

function runDash(ctx: BrawlCtx, unit: Unit, state: BrawlMoveState, move: BrawlMove): void {
  const { s, content } = ctx;
  if (move.shape.type !== "dash" || !state.hit) return;
  const body = bodyOf(s, unit.id);
  const reach = move.shape.width / 2 + content.brawl.bodyRadius;
  const ahead = add(body.pos, scale(fromAngle(body.angle), 0.4));
  // Nobody is caught once the rush is over.
  if (s.time > state.endsAt - move.recover + 0.06) return;
  for (const foe of foesOf(s, unit)) {
    if (state.hit.includes(foe.id)) continue;
    if (offSegment(bodyOf(s, foe.id).pos, body.pos, ahead).off > reach) continue;
    state.hit.push(foe.id);
    strike(ctx, unit, foe, move, body.pos, shieldFor(ctx, foe, body.pos));
  }
}

/** One blow on one target: dodged, softened by a shield, or taken, with all that comes with it. */
function strike(
  ctx: BrawlCtx,
  unit: Unit,
  target: Unit,
  move: BrawlMove,
  origin: Vec,
  shield: Shield | null,
): void {
  const { s, content } = ctx;
  const { brawl } = content;
  const struck = bodyOf(s, target.id);
  if (struck.dodge) {
    ctx.out.push({ type: "evaded", unit: target.id, source: unit.id });
    return;
  }
  let power = move.power * statusDamageMultiplier(content, unit, "damageDealt");
  const held = move.payoff
    ? target.statuses.filter((x) => move.payoff?.statuses.includes(x.status))
    : [];
  if (move.payoff && held.length > 0) {
    power *= move.payoff.power;
    ctx.out.push({
      type: "paidOff",
      unit: unit.id,
      skill: move.id,
      on: target.id,
      statuses: held.map((x) => x.status),
    });
    if (unit.role === "leader" && s.opening?.on === target.id) s.opening = null;
  }
  if (target.role === "leader") power *= brawl.player.damageTaken;
  if (shield) {
    power *= shield.damageTaken;
    ctx.out.push({ type: "shielded", unit: target.id, by: shield.by.id });
  }
  if (power > 0) {
    const kind = move.shot === "magic" || move.magic ? "magic" : "physical";
    dealDamage(ctx, target, attackDamage(content, unit.attack, unit.stats, power), kind, unit);
    onHit(ctx, unit, target, move);
  }
  if (target.downed) {
    struck.move = null;
    return;
  }
  anger(ctx, unit, target, move);
  if (!shield) throwOff(ctx, target, move, angleTo(origin, struck.pos));
  if (move.applies) lay(ctx, unit, target, move.applies);
}

interface Shield {
  by: Unit;
  damageTaken: number;
}

/** The raised shield a blow from `origin` has to go through to reach `target`. */
export function shieldFor(
  ctx: Pick<BrawlCtx, "s" | "content">,
  target: Unit,
  origin: Vec,
): Shield | null {
  if (target.team !== "players") return null;
  const pos = bodyOf(ctx.s, target.id).pos;
  for (const by of characters(ctx.s)) {
    const { move, pos: bearer } = bodyOf(ctx.s, by.id);
    const brace = move?.struck ? brawlMove(ctx.content, move.id).brace : undefined;
    if (brace && (by.id === target.id || behindShield(brace, bearer, origin, pos)))
      return { by, damageTaken: brace.damageTaken };
  }
  return null;
}

/** A blow makes a monster turn on whoever stands there striking it. Shots do not. */
function anger(ctx: BrawlCtx, unit: Unit, target: Unit, move: BrawlMove): void {
  if (target.team !== "monsters" || move.shot) return;
  const { angerSeconds } = ctx.content.brawl.attackers;
  bodyOf(ctx.s, target.id).anger = { at: unit.id, until: ctx.s.time + angerSeconds };
}

function throwOff(ctx: BrawlCtx, target: Unit, move: BrawlMove, away: number): void {
  const { s, content } = ctx;
  const body = bodyOf(s, target.id);
  const doing = body.move && brawlMove(content, body.move.id);
  if (body.move && doing?.long && !body.move.struck) {
    // A long spell is set back by blows, and lost after too many.
    body.move.setbacks = (body.move.setbacks ?? 0) + 1;
    if (body.move.setbacks >= doing.long.breaksAfter) {
      stopMove(ctx, target);
      // Half the wait of a spell that went off, before trying again.
      body.ready[doing.id] = s.time + (doing.cooldown ?? 0) / 2;
      say(ctx, target, "broken", doing.long.broken);
    } else {
      body.move.hitsAt += doing.long.setback;
      body.move.endsAt += doing.long.setback;
      ctx.out.push({ type: "setBack", unit: target.id, move: doing.id });
      return;
    }
  }
  if (doing?.brace) return;
  if (monsterRules(content, target)?.steady && (!move.heavy || doing?.heavy)) return;
  // The player's character is only thrown off by heavy blows, so it stays in hand.
  if (target.role === "leader" && !move.heavy) return;
  if (move.stagger) {
    body.staggerUntil = Math.max(body.staggerUntil, s.time + move.stagger);
    // A light blow does not stop a blow that is on its way; a heavy one does.
    if (move.heavy) stopMove(ctx, target);
  }
  if (move.push) shove(ctx, target, away, move.push, 0.12);
}

function onHit(ctx: BrawlCtx, unit: Unit, target: Unit, move: BrawlMove): void {
  if (move.shot === "magic" || move.magic) return;
  for (const { chance, apply } of unit.onHit) {
    if (target.downed || !ctx.rng.chance(chance)) continue;
    if (apply.type === "status")
      lay(ctx, unit, target, {
        status: apply.status,
        potency: apply.potency,
        seconds: apply.turns * ctx.content.brawl.statusSecondsPerTurn,
      });
    else if (apply.type === "push") {
      const away = sub(bodyOf(ctx.s, target.id).pos, bodyOf(ctx.s, unit.id).pos);
      if (unitVec(away).x || unitVec(away).y)
        shove(ctx, target, Math.atan2(away.y, away.x), apply.distance, 0.15);
    }
  }
}

/** Leaves a status, and lets a companion follow up on the player's, or the player on a companion's. */
function lay(
  ctx: BrawlCtx,
  unit: Unit,
  target: Unit,
  status: { status: string; seconds: number; potency: number },
): void {
  const { s, content } = ctx;
  if (target.downed) return;
  applyStatus(ctx, target, { ...status, turns: status.seconds }, unit);
  if (unit.role === "leader") return answer(ctx, target, status.status);

  const order = bodyOf(s, unit.id).order;
  if (order?.kind !== "opening" || order.target !== target.id) return;
  const pays = leaderPayoffs(content, s).find((p) => p.statuses.includes(status.status));
  const player = leader(s);
  if (!pays || !player || player.downed) return;
  bodyOf(s, player.id).ready[pays.skill] = 0;
  s.opening = {
    by: unit.id,
    on: target.id,
    skill: pays.skill,
    status: status.status,
    until: s.time + content.brawl.openings.seconds,
  };
  ctx.out.push({
    type: "opened",
    unit: unit.id,
    target: target.id,
    skill: pays.skill,
    status: status.status,
  });
  const lines = companionRules(content, unit)?.lines.setup;
  say(ctx, unit, "setup", lines ?? statusLines(content, status.status)?.setup, { target });
}

/** The player has just laid a status: now and then, a companion who can use it does. */
function answer(ctx: BrawlCtx, target: Unit, status: string): void {
  const { s, content } = ctx;
  if (s.time < s.answerReadyAt) return;
  const { every, delay } = content.brawl.answers;
  const from = bodyOf(s, target.id).pos;
  const able = characters(s).flatMap((unit) => {
    const rule = companionRules(content, unit)?.answers.find((a) => a.status === status);
    const body = bodyOf(s, unit.id);
    if (!rule || body.order) return [];
    const doing = body.move && brawlMove(content, body.move.id);
    if (doing?.long || doing?.brace || body.plan?.kind === "shelter") return [];
    const { shape } = brawlMove(content, rule.move);
    const reach = shape.type === "dash" ? shape.length : shape.type === "single" ? shape.range : 2;
    const away = distance(body.pos, from);
    return away <= reach && !wallBetween(s.combat.arena, body.pos, from)
      ? [{ unit, body, rule, away }]
      : [];
  });
  able.sort((a, b) => a.away - b.away);
  const first = able[0];
  if (!first) return;
  first.body.order = {
    kind: "answer",
    move: first.rule.move,
    target: target.id,
    from: s.time + delay,
    until: s.time + 2,
  };
  s.answerReadyAt = s.time + every;
  ctx.out.push({
    type: "answered",
    unit: first.unit.id,
    target: target.id,
    move: first.rule.move,
    status,
  });
  if (maySay(ctx, first.unit, "payoff")) {
    const lines = companionRules(content, first.unit)?.lines.payoff;
    say(ctx, first.unit, "payoff", lines ?? statusLines(content, status)?.payoff, { target });
  }
}
