/** Starting a move, landing it, and what a blow does to whoever it strikes. */
import type { Move } from "@dungeonsurge/content";
import {
  add,
  angleTo,
  distance,
  fromAngle,
  offSegment,
  scale,
  towards,
  turnBetween,
  type Vec,
} from "../space.ts";
import { untilWall, wallBetween } from "./arena.ts";
import { callIn } from "./arrivals.ts";
import { answer, lay } from "./combos.ts";
import {
  bodyOf,
  foesOf,
  isHeap,
  monsterRules,
  moveOf,
  passivesOfType,
  standing,
  type Ctx,
  type View,
} from "./context.ts";
import { applyStatus, dealDamage, heal, removeFlagged, removeStatus } from "./effects.ts";
import { attackDamage, healAmount, sideOf } from "./formulas.ts";
import { layGround, onGround } from "./ground.ts";
import { behindShield, harms, placesOf, reaches, shotAngles, wallEnds } from "./reach.ts";
import { hasStatusFlag, statusFactor, statusRules } from "./statuses.ts";
import { linesOf, say } from "./talk.ts";
import { noteBlow } from "./turns.ts";
import type { MoveState, Unit } from "./types.ts";

export function startMove(
  ctx: Ctx,
  unit: Unit,
  id: string,
  /** `ahead`: seconds of its windup that have gone by already. `force`: this many times as hard. */
  aim: { target?: Unit; at?: Vec; angle?: number; ahead?: number; force?: number | undefined } = {},
  /** What follows it by itself. */
  then?: readonly string[],
): void {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  const move = moveOf(ctx.content, unit, id);
  const windup = Math.max(0, move.windup - (aim.ahead ?? 0));
  const at = aim.at ?? (aim.target ? bodyOf(s, aim.target.id).pos : undefined);
  if (aim.angle !== undefined) body.angle = aim.angle;
  else if (at && distance(at, body.pos) > 0.05) body.angle = angleTo(body.pos, at);
  if (move.shape.type === "arc" && move.lunge) shove(ctx, unit, body.angle, move.lunge, windup);
  const towards = {
    ...(aim.target ? { target: aim.target.id } : {}),
    ...(at ? { at: { ...at } } : {}),
  };
  body.next = null;
  const after = then ?? move.then ?? [];
  body.move = {
    id,
    startedAt: s.time,
    hitsAt: s.time + windup,
    endsAt: s.time + windup + move.recover,
    struck: false,
    ...towards,
    ...(move.long ? { setbacks: 0 } : {}),
    ...(aim.force ? { force: aim.force } : {}),
    ...(after.length > 0 ? { then: [...after] } : {}),
    ...(move.shape.type === "spot" && move.shape.scatter
      ? { around: scattered(ctx, move.shape.scatter) }
      : {}),
  };
  ctx.out.push({ type: "moveStarted", unit: unit.id, move: id, seconds: windup, ...towards });
  if (move.long) {
    body.chanted = 0;
    say(ctx, unit, "ask", linesOf(ctx, unit, "ask"));
  }
}

/** How long a move that follows another by itself waits for its turn. */
const HOLDS = 1.2;

/** A move is over. What follows it starts at once for the player, the same way; the others look for their moment. */
function followUp(ctx: Ctx, unit: Unit, { then, target }: MoveState): void {
  const body = bodyOf(ctx.s, unit.id);
  body.move = null;
  const [next, ...rest] = then ?? [];
  if (!next) return;
  if (unit.role === "leader") startMove(ctx, unit, next, { angle: body.angle }, rest);
  else if (target) body.next = { moves: [next, ...rest], target, until: ctx.s.time + HOLDS };
}

/** Where else a spell falls, from the first place: all round it, no two quite alike. */
function scattered(ctx: Ctx, { places, within }: { places: number; within: number }): Vec[] {
  const turn = ctx.rng.next() * Math.PI * 2;
  return Array.from({ length: places }, (_, i) => {
    const angle = turn + ((i + ctx.rng.next() * 0.5) / places) * Math.PI * 2;
    return scale(fromAngle(angle), within * (0.65 + 0.35 * ctx.rng.next()));
  });
}

/** Gives a move up, and whatever was to follow it. One that has not landed costs no cooldown. */
export function stopMove(ctx: Ctx, unit: Unit): void {
  const body = bodyOf(ctx.s, unit.id);
  body.next = null;
  if (!body.move) return;
  if (!body.move.struck) ctx.out.push({ type: "moveStopped", unit: unit.id, move: body.move.id });
  body.move = null;
}

/** Slides somebody along: a knock back, or a step into a blow. */
function shove(ctx: Ctx, unit: Unit, angle: number, length: number, seconds: number): void {
  const dir = fromAngle(angle);
  const k = length / Math.max(seconds, ctx.content.combat.tickSeconds);
  bodyOf(ctx.s, unit.id).push = { x: dir.x * k, y: dir.y * k, until: ctx.s.time + seconds };
}

/** Moves a move along: a long spell follows its target, chants and falls; a blow lands; a rush runs. */
export function advanceMove(ctx: Ctx, unit: Unit): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const state = body.move;
  if (!state) return;
  const move = moveOf(content, unit, state.id);

  if (!state.struck) {
    aimMove(ctx, unit, state, move);
    if (s.time < state.hitsAt) return;
    state.struck = true;
    if (body.aloft) {
      body.aloft = null;
      ctx.out.push({ type: "cameDown", unit: unit.id });
    }
    if (move.cooldown) body.ready[move.id] = s.time + move.cooldown;
    if (move.long) say(ctx, unit, "release", linesOf(ctx, unit, "release"));
    if (move.side === "allies") help(ctx, unit, state, move);
    else land(ctx, unit, state, move);
    const called = move.calls ? callIn(ctx, unit, move.calls) : [];
    if (move.climbs) {
      const { seconds, lands } = move.climbs;
      body.aloft = { since: s.time, until: s.time + seconds, lands, called };
      body.push = null;
      ctx.out.push({ type: "climbed", unit: unit.id });
    }
    return;
  }
  if (state.hit) runDash(ctx, unit, state, move);
  if (s.time >= state.endsAt) followUp(ctx, unit, state);
}

/** A companion's blow follows its target until it strikes, a monster's only at first. */
function aimMove(ctx: Ctx, unit: Unit, state: MoveState, move: Move): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const left = state.hitsAt - s.time;
  if (move.long) {
    const lines = linesOf(ctx, unit, "chant") ?? [];
    const due = Math.floor(((s.time - state.startedAt) / move.windup) * (lines.length + 1));
    const line = lines[body.chanted];
    if (due > body.chanted && line && left > move.long.lockBefore) {
      ctx.out.push({ type: "said", unit: unit.id, kind: "chant", text: line });
      body.chanted++;
    }
    if (left > move.long.lockBefore)
      state.at = bestSpot(ctx, unit, move)?.at ?? state.at ?? body.pos;
    if (state.at) body.angle = angleTo(body.pos, state.at);
    return;
  }
  if (unit.role === "leader" || !state.target) return;
  const follow = move.follow ?? (unit.team === "monsters" ? content.combat.attackers.follow : 1);
  const target = s.units[state.target];
  if (left <= move.windup * (1 - follow) || !target || target.downed) return;
  const { pos } = bodyOf(s, target.id);
  body.angle = angleTo(body.pos, pos);
  state.at = { ...pos };
}

/** The place where a spell catches the most enemies, and how many. */
export function bestSpot(ctx: View, unit: Unit, move: Move): { at: Vec; count: number } | null {
  if (move.shape.type !== "spot") return null;
  const { range, radius } = move.shape;
  const from = bodyOf(ctx.s, unit.id).pos;
  const foes = foesOf(ctx.s, unit).map((f) => bodyOf(ctx.s, f.id).pos);
  const spots = foes.flatMap((a, i) => [a, ...foes.slice(i + 1).map((b) => scale(add(a, b), 0.5))]);
  let best: { at: Vec; count: number; spread: number } | null = null;
  for (const at of spots) {
    if (distance(from, at) > range || wallBetween(ctx.s.arena, from, at)) continue;
    const near = foes.map((f) => distance(f, at)).filter((d) => d <= radius);
    const spread = near.reduce((a, b) => a + b, 0);
    if (!best || near.length > best.count || (near.length === best.count && spread < best.spread))
      best = { at: { ...at }, count: near.length, spread };
  }
  return best;
}

/** What helps allies: one of them, or everyone around. */
function help(ctx: Ctx, unit: Unit, state: MoveState, move: Move): void {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const one = (state.target && s.units[state.target]) || unit;
  const helped =
    move.shape.type === "circle"
      ? standing(s, unit.team).filter((a) =>
          reaches(content, move, { pos, angle: 0 }, bodyOf(s, a.id).pos),
        )
      : one.downed
        ? []
        : [one];
  for (const ally of helped) {
    if (move.heals)
      heal(ctx, ally, healAmount(content, ally.maxHp, move.heals, unit.stats, move.stat), unit);
    for (const status of move.cleanses ?? []) removeStatus(ctx, ally, status);
    for (const status of move.applies ?? []) applyStatus(ctx, ally, status, unit);
  }
  ctx.out.push({
    type: "moveStruck",
    unit: unit.id,
    move: move.id,
    hit: helped.map((h) => h.id),
  });
}

function land(ctx: Ctx, unit: Unit, state: MoveState, move: Move): void {
  const { s } = ctx;
  const body = bodyOf(s, unit.id);
  const { at } = state;
  const meant = s.units[state.target ?? ""];
  if (unit.team === "monsters" && meant && harms(move)) noteBlow(ctx, meant, move);

  if (move.shape.type === "dash") {
    const length = Math.min(
      move.shape.length,
      // A companion stops at its target, the player's rush where it was aimed. A monster runs right through.
      at && unit.team === "players" ? Math.max(0.6, distance(body.pos, at)) : move.shape.length,
    );
    const seconds = length / ctx.content.combat.dashSpeed;
    shove(ctx, unit, body.angle, length, seconds);
    state.at = add(body.pos, scale(fromAngle(body.angle), length));
    state.hit = [];
    state.endsAt = s.time + seconds + move.recover;
    ctx.out.push({ type: "moveStruck", unit: unit.id, move: move.id, hit: [], at: state.at });
    return;
  }

  const burst = burstOf(ctx, unit, state, move);
  const hit = burst?.hit ?? struckBy(ctx, unit, state, move);
  const place = burst?.at ?? at;
  ctx.out.push({
    type: "moveStruck",
    unit: unit.id,
    move: move.id,
    hit: hit.map((h) => h.id),
    ...(place ? { at: place } : {}),
    ...(at && state.around ? { also: placesOf(s.arena, at, state.around).slice(1) } : {}),
  });
  if (move.repeats && at)
    s.falling.push({
      by: unit.id,
      move: move.id,
      at: { ...at },
      left: move.repeats.times,
      nextAt: s.time + move.repeats.every,
    });
  // Who stands behind a shield is settled before anybody falls: it holds for the whole blow.
  const origin = burst?.at ?? (fallsOnGround(move) && at ? at : body.pos);
  const above = fallsOnGround(move);
  const shields = hit.map((target) => shieldFor(ctx, target, origin, above));
  const places = !move.leaves ? [] : burst ? [burst.at] : groundPlaces(ctx, unit, state, move, hit);
  hit.forEach((target, i) => strike(ctx, unit, target, move, origin, shields[i] ?? null));
  const [first] = hit;
  if (first && unit.role === "leader" && [unit.heavy, unit.special].includes(move.id))
    answer(ctx, first);
  for (const place of places) if (move.leaves) layGround(ctx, unit, move.leaves, place);
}

/** What comes down somewhere, rather than from the hand of whoever does it. */
const fallsOnGround = ({ shape }: Pick<Move, "shape">): boolean =>
  shape.type === "spot" || shape.type === "wall";

/** Where a shot that bursts goes off, on the first body or wall in its way, and whom it catches there. */
function burstOf(
  ctx: Ctx,
  unit: Unit,
  state: MoveState,
  move: Move,
): { at: Vec; hit: Unit[] } | null {
  const { s, content } = ctx;
  const { shape, bursts } = move;
  if (!bursts || shape.type !== "line") return null;
  const { pos, angle } = bodyOf(s, unit.id);
  const [first] = struckBy(ctx, unit, state, move);
  const at = first
    ? { ...bodyOf(s, first.id).pos }
    : untilWall(s.arena, pos, add(pos, scale(fromAngle(angle), shape.length)));
  return { at, hit: around(content, s, unit, at, bursts.radius) };
}

/** The enemies of somebody within `radius` of a place, with no wall between. */
const around = (
  content: Ctx["content"],
  s: Ctx["s"],
  unit: Unit,
  at: Vec,
  radius: number,
): Unit[] =>
  foesOf(s, unit).filter((foe) => {
    const p = bodyOf(s, foe.id).pos;
    return (
      distance(p, at) <= radius + content.combat.bodyRadius / 2 && !wallBetween(s.arena, at, p)
    );
  });

/** What keeps falling on a place falls again, whatever has become of the one who called it. */
export function runFalling(ctx: Ctx): void {
  const { s, content } = ctx;
  for (const falling of s.falling) {
    const unit = s.units[falling.by];
    if (!unit || falling.nextAt > s.time) continue;
    const move = moveOf(content, unit, falling.move);
    const { at } = falling;
    falling.left--;
    falling.nextAt += move.repeats?.every ?? 0;
    const hit = move.shape.type === "spot" ? around(content, s, unit, at, move.shape.radius) : [];
    ctx.out.push({
      type: "fell",
      unit: unit.id,
      move: move.id,
      hit: hit.map((h) => h.id),
      at: { ...at },
    });
    const shields = hit.map((target) => shieldFor(ctx, target, at, true));
    hit.forEach((target, i) => strike(ctx, unit, target, move, at, shields[i] ?? null));
  }
  s.falling = s.falling.filter((f) => f.left > 0);
}

/** Where a move leaves its ground: all along a line that goes through, else where it landed. */
function groundPlaces(ctx: Ctx, unit: Unit, state: MoveState, move: Move, hit: Unit[]): Vec[] {
  const { pos, angle } = bodyOf(ctx.s, unit.id);
  const { shape } = move;
  const radius = move.leaves?.radius ?? 1;
  if (shape.type === "circle") return [pos];
  if (shape.type === "spot") return placesOf(ctx.s.arena, state.at ?? pos, state.around);
  if (shape.type === "wall") {
    // Patches side by side from its middle to both ends, as far as there is floor.
    const at = state.at ?? pos;
    const sides = wallEnds(shape.length, { pos, angle }, at).flatMap((end) => {
      const far = distance(at, untilWall(ctx.s.arena, at, end));
      return Array.from({ length: Math.floor(far / radius) }, (_, i) =>
        towards(at, end, (i + 1) * radius),
      );
    });
    return [at, ...sides];
  }
  if (shape.type !== "line" || !shape.through) {
    const [first] = hit;
    if (first) return [bodyOf(ctx.s, first.id).pos];
  }
  const reach = shape.type === "line" ? shape.length : 1;
  return shotAngles(move, angle).flatMap((way) => {
    const end = untilWall(ctx.s.arena, pos, add(pos, scale(fromAngle(way), reach)));
    if (shape.type !== "line" || !shape.through) return [end];
    const patches = Math.max(1, Math.floor(distance(pos, end) / (radius * 1.6)));
    return Array.from({ length: patches }, (_, i) =>
      add(pos, scale(fromAngle(way), ((i + 1) * distance(pos, end)) / patches)),
    );
  });
}

function struckBy(ctx: Ctx, unit: Unit, state: MoveState, move: Move): Unit[] {
  const { s, content } = ctx;
  // Whoever parries touches nobody.
  if (move.parry) return [];
  const body = bodyOf(s, unit.id);
  const pos = (u: Unit) => bodyOf(s, u.id).pos;
  const from = fallsOnGround(move) ? (state.at ?? body.pos) : body.pos;
  if (state.around) {
    const places = placesOf(s.arena, from, state.around);
    return foesOf(s, unit).filter((f) =>
      places.some(
        (p) => !wallBetween(s.arena, p, pos(f)) && reaches(content, move, body, pos(f), p),
      ),
    );
  }
  const open = foesOf(s, unit).filter((f) => !wallBetween(s.arena, from, pos(f)));
  if (move.shape.type === "single") return open.filter((f) => f.id === state.target);
  const inReach = open.filter((f) => reaches(content, move, body, pos(f), state.at));
  if (move.shape.type !== "line" || move.shape.through) return inReach;
  // A shot stops at the first body in its way, each of several by itself.
  inReach.sort((a, b) => distance(body.pos, pos(a)) - distance(body.pos, pos(b)));
  const { fan: _, ...one } = move.shape;
  const firsts = shotAngles(move, body.angle).map((angle) =>
    inReach.find((f) => reaches(content, { ...move, shape: one }, { ...body, angle }, pos(f))),
  );
  return inReach.filter((f) => firsts.includes(f));
}

function runDash(ctx: Ctx, unit: Unit, state: MoveState, move: Move): void {
  const { s, content } = ctx;
  if (move.shape.type !== "dash" || !state.hit) return;
  const body = bodyOf(s, unit.id);
  const reach = move.shape.width / 2 + content.combat.bodyRadius;
  const ahead = add(body.pos, scale(fromAngle(body.angle), 0.4));
  // Nobody is caught once the rush is over.
  if (s.time > state.endsAt - move.recover + 0.06) return;
  for (const foe of foesOf(s, unit)) {
    if (state.hit.includes(foe.id)) continue;
    const { pos } = bodyOf(s, foe.id);
    if (offSegment(pos, body.pos, ahead) > reach || wallBetween(s.arena, body.pos, pos)) continue;
    state.hit.push(foe.id);
    const shield = shieldFor(ctx, foe, body.pos);
    strike(ctx, unit, foe, move, body.pos, shield);
    if (shield?.by.id !== foe.id) continue;
    // Against a raised shield a rush is over.
    body.push = null;
    state.endsAt = s.time + move.recover;
    return;
  }
}

/** One blow on one target: dodged, softened by a shield, or taken, with all that comes with it. */
function strike(
  ctx: Ctx,
  unit: Unit,
  target: Unit,
  move: Move,
  origin: Vec,
  shield: Shield | null,
): void {
  const { s, content } = ctx;
  const struck = bodyOf(s, target.id);
  if (unit.team === "monsters") noteBlow(ctx, target, move);
  if (struck.dodge) {
    ctx.out.push({ type: "evaded", unit: target.id, source: unit.id });
    return;
  }
  if (parry(ctx, target, unit, move)) return;
  const softened = shield ?? block(ctx, target, move, origin);
  let power = move.power * factorOf(ctx, unit, target, move, origin);
  if (bodyOf(s, unit.id).move?.id === move.id) power *= bodyOf(s, unit.id).move?.force ?? 1;
  removeFlagged(ctx, unit, "hidden");

  const { payoff } = move;
  const held = payoff ? target.statuses.filter((x) => payoff.statuses.includes(x.status)) : [];
  const pays = payoff && held.length > 0;
  if (pays) {
    power *= payoff.power ?? 1;
    const statuses = held.map((x) => x.status);
    const others = held.flatMap((x) => (x.source && x.source !== unit.id ? [x.source] : []));
    ctx.out.push({
      type: "paidOff",
      unit: unit.id,
      skill: move.id,
      on: target.id,
      statuses,
      ...(others.length > 0 ? { with: [...new Set(others)] } : {}),
    });
    if (payoff.readies) bodyOf(s, unit.id).ready[move.id] = 0;
    if (payoff.consumes) for (const status of statuses) removeStatus(ctx, target, status);
    if (unit.role === "leader" && s.opening?.on === target.id) s.opening = null;
  }
  if (softened) {
    power *= softened.damageTaken;
    ctx.out.push({ type: "shielded", unit: target.id, by: softened.by.id });
  }
  if (power > 0) {
    const spell = move.shot === "magic" || move.magic;
    const attack = { ...unit.attack, ...(move.stat ? { stat: move.stat } : {}) };
    const damage = attackDamage(content, attack, unit.stats, power);
    dealDamage(ctx, target, damage, spell ? "magic" : "physical", unit);
    if (!spell) onHit(ctx, unit, target);
  }
  if (target.downed) {
    struck.move = null;
    return;
  }
  removeFlagged(ctx, target, "hidden");
  anger(ctx, unit, target, move);
  if (!softened) throwOff(ctx, target, move, origin);
  for (const status of [...(move.applies ?? []), ...(pays ? (payoff.applies ?? []) : [])])
    lay(ctx, unit, target, status);
}

/** What changes a blow's damage, besides payoffs and shields: statuses, where it comes from, the ground, guards. */
function factorOf(ctx: Ctx, unit: Unit, target: Unit, move: Move, origin: Vec): number {
  const { s, content } = ctx;
  const struck = bodyOf(s, target.id);
  let factor = statusFactor(content, unit, "damageDealt");
  const side = sideOf(content, turnBetween(struck.angle, angleTo(struck.pos, origin)));
  if (side !== "front") for (const p of passivesOfType(unit, "flanking")) factor *= 1 + p[side];
  if (move.behind && (side !== "front" || hasStatusFlag(unit, "hidden"))) factor *= move.behind;
  if (onGround(s, struck.pos))
    for (const p of passivesOfType(unit, "damageOnGround")) factor *= 1 + p.bonus;
  // Of several guards, the best one counts.
  const guard = standing(s, target.team)
    .filter((ally) => ally.id !== target.id)
    .flatMap((ally) =>
      passivesOfType(ally, "guardZone")
        .filter((p) => distance(bodyOf(s, ally.id).pos, struck.pos) <= p.radius)
        .map((p) => p.reduction),
    );
  factor *= 1 - Math.max(0, ...guard);
  return target.role === "leader" ? factor * content.combat.player.damageTaken : factor;
}

/** Whether a blow can be parried: what falls on the ground or bursts all round cannot. */
export const canParry = ({ shape }: Move): boolean =>
  shape.type !== "circle" && !fallsOnGround({ shape });

/** Whether a blow comes to nothing on somebody who holds a parry. Whoever struck it from close by reels. */
function parry(ctx: Ctx, target: Unit, by: Unit, move: Move): boolean {
  const { s, content } = ctx;
  const body = bodyOf(s, target.id);
  if (!body.move?.struck) return false;
  const { id, parry: held } = moveOf(content, target, body.move.id);
  const { type } = move.shape;
  if (!held || s.time > body.move.hitsAt + held.seconds) return false;
  if (!canParry(move)) return false;
  ctx.out.push({ type: "parried", unit: target.id, source: by.id });
  body.angle = angleTo(body.pos, bodyOf(s, by.id).pos);
  // Ready to strike back, or to parry the next one, at once.
  body.ready[id] = 0;
  body.move.endsAt = Math.min(body.move.endsAt, body.move.hitsAt + held.seconds);
  if (type !== "arc" && type !== "dash") return true;
  const strong = by.boss !== undefined || by.tags.includes("elite");
  bodyOf(s, by.id).push = null;
  stopMove(ctx, by);
  const { status, seconds, strong: less } = held.leaves;
  lay(ctx, target, by, { status, seconds: strong ? less : seconds, potency: 1 });
  return true;
}

interface Shield {
  by: Unit;
  damageTaken: number;
}

/** The raised shield a blow from `origin` has to go through to reach `target`. */
function shieldFor(ctx: View, target: Unit, origin: Vec, above = false): Shield | null {
  const { pos } = bodyOf(ctx.s, target.id);
  for (const by of standing(ctx.s, target.team)) {
    const { move, pos: bearer } = bodyOf(ctx.s, by.id);
    const brace = move?.struck ? moveOf(ctx.content, by, move.id).brace : undefined;
    if (brace && (by.id === target.id || behindShield(brace, bearer, origin, pos, above)))
      return { by, damageTaken: brace.damageTaken };
  }
  return null;
}

/** A shield on the arm stops part of a blow from the front, every so often. */
function block(ctx: Ctx, target: Unit, move: Move, origin: Vec): Shield | null {
  const body = bodyOf(ctx.s, target.id);
  const [rule] = passivesOfType(target, "block");
  if (!rule || move.power === 0 || body.blockAt > ctx.s.time) return null;
  if (hasStatusFlag(target, "stun")) return null;
  const turn = turnBetween(body.angle, angleTo(body.pos, origin));
  if (sideOf(ctx.content, turn) !== "front") return null;
  body.blockAt = ctx.s.time + rule.every;
  return { by: target, damageTaken: 1 - rule.share };
}

/** A blow makes a monster turn on whoever stands there striking it. Shots do not. */
function anger(ctx: Ctx, unit: Unit, target: Unit, move: Move): void {
  if (target.team !== "monsters" || move.shot) return;
  const { angerSeconds } = ctx.content.combat.attackers;
  bodyOf(ctx.s, target.id).anger = { at: unit.id, until: ctx.s.time + angerSeconds };
}

function throwOff(ctx: Ctx, target: Unit, move: Move, from: Vec): void {
  const { s, content } = ctx;
  const body = bodyOf(s, target.id);
  const away = angleTo(from, body.pos);
  const doing = body.move && moveOf(content, target, body.move.id);
  if (body.move && doing?.long && !body.move.struck) {
    // A long spell is set back by blows, and lost after too many.
    body.move.setbacks = (body.move.setbacks ?? 0) + 1;
    if (body.move.setbacks < doing.long.breaksAfter) {
      body.move.hitsAt += doing.long.setback;
      body.move.endsAt += doing.long.setback;
      ctx.out.push({ type: "setBack", unit: target.id, move: doing.id });
      return;
    }
    stopMove(ctx, target);
    // Half the wait of a spell that went off, before trying again.
    body.ready[doing.id] = s.time + (doing.cooldown ?? 0) / 2;
    say(ctx, target, "broken", linesOf(ctx, target, "broken"));
  }
  if (doing?.brace || isHeap(body)) return;
  if (monsterRules(content, target)?.steady && (!move.heavy || doing?.heavy)) return;
  // The player's character is only thrown off by heavy blows, so it stays in hand.
  if (target.role === "leader" && !move.heavy) return;
  if (move.stagger) {
    body.staggerUntil = Math.max(body.staggerUntil, s.time + move.stagger);
    // A light blow does not stop a blow that is on its way; a heavy one does.
    if (move.heavy) stopMove(ctx, target);
  }
  if (move.push) shove(ctx, target, away, move.push, 0.12);
  if (move.pull) {
    const gap = distance(body.pos, from) - content.combat.bodyRadius * 2;
    if (gap > 0) shove(ctx, target, away + Math.PI, Math.min(move.pull, gap), 0.3);
  }
}

/** What a weapon does besides wounding: its affixes, and what its blade is coated with. */
function onHit(ctx: Ctx, unit: Unit, target: Unit): void {
  const { s, content } = ctx;
  for (const { instance, rule } of statusRules(content, unit, "coating")) {
    if (target.downed) break;
    const { status, seconds } = rule;
    lay(ctx, unit, target, { status, seconds, potency: instance.potency });
    if (instance.charges === undefined) continue;
    instance.charges--;
    if (instance.charges <= 0) removeStatus(ctx, unit, instance.status);
  }
  const { pos } = bodyOf(s, target.id);
  for (const { chance, apply } of unit.onHit) {
    if (target.downed || !ctx.rng.chance(chance)) continue;
    if (apply.type === "status") lay(ctx, unit, target, apply);
    else if (apply.type === "ground") layGround(ctx, unit, apply, pos);
    else shove(ctx, target, angleTo(bodyOf(s, unit.id).pos, pos), apply.distance, 0.15);
  }
}
