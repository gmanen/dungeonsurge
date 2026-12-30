/** A fight: how it starts, and what happens in each tick of it. */
import type { Content } from "@dungeonsurge/content";
import { createRng, type Rng } from "../rng.ts";
import { add, angleTo, distance, fromAngle, scale, type Vec } from "../space.ts";
import { heading, slide, standable } from "./arena.ts";
import { offerOpening } from "./combos.ts";
import { bodyOf, isHeap, leader, monsters, moveOf, standing, type Ctx } from "./context.ts";
import { enter, newUnit, nextNumber } from "./arrivals.ts";
import { dealDamage, removeStatus } from "./effects.ts";
import { runGrounds } from "./ground.ts";
import { playLeader } from "./leader.ts";
import { playCompanion } from "./minds.ts";
import { runHeaps } from "./heaps.ts";
import { loseHeart, playMonster } from "./monsters.ts";
import { advanceMove, runFalling, stopMove } from "./moves.ts";
import { hasStatusFlag, statusFactor, statusRules } from "./statuses.ts";
import { cryOut } from "./talk.ts";
import type {
  Body,
  CombatEvent,
  CombatInput,
  CombatSetup,
  CombatState,
  Placement,
  Unit,
  UnitId,
  Wave,
  WavePlacement,
} from "./types.ts";

/** Units get the ids p1, p2... and m1, m2... in the order given per team. */
export function createCombat(content: Content, setup: CombatSetup): CombatState {
  const { combat } = content;
  const rng = createRng(setup.seed);
  const s: CombatState = {
    version: 2,
    rngState: 0,
    time: 0,
    arena: { floor: setup.floor },
    units: {},
    bodies: {},
    grounds: [],
    falling: [],
    reserve: [],
    opening: null,
    answerReadyAt: 0,
    togetherReadyAt: 0,
    openingReadyAt: combat.openings.first,
    talkAt: 0,
    dotAt: combat.damageOverTimeEvery,
    winner: null,
    pressure: setup.pressure ?? { more: 0, apart: 1 },
  };
  const count = { players: 0, monsters: 0 };
  const make = (p: Placement): { unit: Unit; at: Vec } => ({
    unit: newUnit(p, `${p.team === "players" ? "p" : "m"}${++count[p.team]}`),
    at: p.at,
  });
  enter(content, s, rng, setup.units.map(make));
  s.reserve = waitingWaves(setup.waves ?? [], monsters(s), make);
  s.rngState = rng.state;
  return s;
}

/** Waves with their units made; whom they wait for is one of `first`, the monsters that came before them. */
const waitingWaves = (
  waves: readonly WavePlacement[],
  first: readonly Unit[],
  make: (p: Placement) => { unit: Unit; at: Vec },
): Wave[] =>
  waves.map(({ when, units }) => ({
    when: "hurt" in when ? { hurt: when.hurt, who: first[when.who]?.id ?? "" } : when,
    units: units.map(make),
  }));

/** More units come into a fight that is going on, with the waves that follow them. Returns the new state and the ids of all of them, in order. */
export function joinCombat(
  content: Content,
  state: CombatState,
  units: readonly Placement[],
  waves: readonly WavePlacement[] = [],
): { state: CombatState; ids: UnitId[] } {
  const s = copy(state);
  const rng = createRng({ state: s.rngState });
  const next = { players: nextNumber(s, "players"), monsters: nextNumber(s, "monsters") };
  const make = (p: Placement): { unit: Unit; at: Vec } => ({
    unit: newUnit(p, `${p.team === "players" ? "p" : "m"}${next[p.team]++}`),
    at: p.at,
  });
  const arrivals = units.map(make);
  enter(content, s, rng, arrivals);
  const later = waitingWaves(
    waves,
    arrivals.map((a) => a.unit).filter((u) => u.team === "monsters"),
    make,
  );
  s.reserve.push(...later);
  s.rngState = rng.state;
  return {
    state: s,
    ids: [...arrivals, ...later.flatMap((w) => w.units)].map((a) => a.unit.id),
  };
}

/** A copy to work on. The floor never changes, so it is shared (and what is known about it with it). */
function copy(state: CombatState): CombatState {
  const { arena, ...rest } = state;
  return { ...(JSON.parse(JSON.stringify(rest)) as Omit<CombatState, "arena">), arena };
}

/** Plays one tick (`combat.tickSeconds`), or `ticks` of them with the same input held. Pure. */
export function stepCombat(
  content: Content,
  state: CombatState,
  input: CombatInput = {},
  ticks = 1,
): { state: CombatState; events: CombatEvent[] } {
  const s = copy(state);
  const ctx: Ctx = { content, s, out: [], rng: createRng({ state: s.rngState }) };
  // A key press counts once, what is held counts throughout.
  const { skill: _skill, dodge: _dodge, special: _special, ...held } = input;
  for (let i = 0; i < ticks && s.winner === null; i++) tick(ctx, i === 0 ? input : held);
  s.rngState = ctx.rng.state;
  return { state: s, events: ctx.out };
}

function tick(ctx: Ctx, input: CombatInput): void {
  const { s, content } = ctx;
  const before = ctx.out.length;
  s.time += content.combat.tickSeconds;
  runStatuses(ctx);
  runGrounds(ctx);
  runFalling(ctx);
  runHeaps(ctx);
  if (settle(ctx)) return;
  bringWave(ctx);
  const { opening } = s;
  if (opening && (s.time > opening.until || !monsters(s).some((u) => u.id === opening.on)))
    s.opening = null;
  offerOpening(ctx);

  for (const unit of standing(s)) {
    // Somebody before this one may have downed it in this very tick.
    if (unit.downed) continue;
    if (hasStatusFlag(unit, "stun")) stopMove(ctx, unit);
    advanceMove(ctx, unit);
    const body = bodyOf(s, unit.id);
    if (unit.role === "leader")
      body.walking = scale(playLeader(ctx, unit, input), walkSpeed(ctx, unit));
    else
      walk(ctx, unit, unit.team === "monsters" ? playMonster(ctx, unit) : playCompanion(ctx, unit));
  }
  moveBodies(ctx);
  loseHeart(ctx, ctx.out.slice(before));
  if (!settle(ctx)) cryOut(ctx, ctx.out.slice(before));
}

/** Sets somebody walking to where they want to be. */
function walk(ctx: Ctx, unit: Unit, to: Vec | null): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const away = to ? distance(body.pos, to) : 0;
  const speed = Math.min(walkSpeed(ctx, unit), away / content.combat.tickSeconds);
  body.walking =
    to && away > 0.05 && speed > 0
      ? scale(heading(s.arena, body.pos, to, content.combat.bodyRadius), speed)
      : { x: 0, y: 0 };
  const running = ["evade", "regroup", "follow", "withdraw"].includes(body.plan?.kind ?? "");
  if (to && !body.move && running) body.angle = Math.atan2(body.walking.y, body.walking.x);
}

/** Statuses run out by the second, and those that hurt do so every so often. */
function runStatuses(ctx: Ctx): void {
  const { s, content } = ctx;
  const { tickSeconds, damageOverTimeEvery } = content.combat;
  const hurts = s.time >= s.dotAt;
  if (hurts) s.dotAt += damageOverTimeEvery;
  for (const unit of standing(s)) {
    if (hurts && !bodyOf(s, unit.id).aloft)
      for (const { instance, rule } of statusRules(content, unit, "damageOverTime"))
        dealDamage(ctx, unit, instance.potency, rule.kind, s.units[instance.source ?? ""]);
    for (const status of [...unit.statuses]) {
      status.secondsLeft -= tickSeconds;
      if (status.secondsLeft <= 0) removeStatus(ctx, unit, status.status);
    }
    // Skills that come back faster, and blows with them.
    const sooner = (statusFactor(content, unit, "cooldowns") - 1) * tickSeconds;
    if (sooner === 0) continue;
    const body = bodyOf(s, unit.id);
    body.nextAt -= sooner;
    for (const [id, at] of Object.entries(body.ready))
      if (at > s.time) body.ready[id] = at - sooner;
  }
}

/** The player's character down, or nobody left to fight: the fight is over. */
function settle(ctx: Ctx): boolean {
  const { s } = ctx;
  if (s.winner !== null) return true;
  const player = leader(s);
  if (!player || player.downed) s.winner = "monsters";
  else if (s.reserve.length === 0 && standing(s, "monsters").length === 0) s.winner = "players";
  if (s.winner === null) return false;
  ctx.out.push({ type: "combatEnded", winner: s.winner });
  return true;
}

function isDue(s: CombatState, { when }: Wave): boolean {
  if ("standing" in when) return standing(s, "monsters").length <= when.standing;
  const who = s.units[when.who];
  return !who || who.downed || who.hp <= who.maxHp * when.hurt;
}

function bringWave(ctx: Ctx): void {
  const { s } = ctx;
  const [next] = s.reserve;
  if (!next || !isDue(s, next)) return;
  s.reserve.shift();
  enter(ctx.content, s, ctx.rng, next.units);
  ctx.out.push({ type: "waveArrived", units: next.units.map((u) => u.unit.id) });
}

/** A slowed unit still drags itself along at this share of its speed. */
const SLOWEST = 0.3;

function walkSpeed(ctx: Ctx, unit: Unit): number {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  if (hasStatusFlag(unit, "root") || hasStatusFlag(unit, "stun")) return 0;
  if (body.staggerUntil > s.time || isHeap(body)) return 0;
  const during = body.move ? (moveOf(content, unit, body.move.id).walk ?? 0) : 1;
  return unit.speed * Math.max(SLOWEST, statusFactor(content, unit, "speed")) * during;
}

/** Everybody moves, then those who ended up in the same place step apart. */
function moveBodies(ctx: Ctx): void {
  const { s, content } = ctx;
  const { tickSeconds, bodyRadius } = content.combat;
  const units = standing(s);
  const shift = (body: Body, by: Vec) => {
    body.pos = slide(s.arena, body.pos, add(body.pos, by), bodyRadius);
  };
  for (const unit of units) {
    const body = bodyOf(s, unit.id);
    let v: Vec = body.dodge ?? body.walking;
    if (body.push) {
      if (s.time > body.push.until) body.push = null;
      else if (!body.dodge) v = add(v, body.push);
    }
    if (v.x !== 0 || v.y !== 0) shift(body, scale(v, tickSeconds));
  }
  for (const [i, a] of units.entries())
    for (const b of units.slice(i + 1)) {
      const one = bodyOf(s, a.id);
      const two = bodyOf(s, b.id);
      if (one.aloft || two.aloft || isHeap(one) || isHeap(two)) continue;
      // Nobody stands in the way of a dodge or a rush.
      if (one.dodge || two.dodge || isRushing(one, s.time) || isRushing(two, s.time)) continue;
      const gap = distance(one.pos, two.pos);
      const over = bodyRadius * 2 - gap;
      if (over <= 0) continue;
      const apart = fromAngle(gap < 1e-6 ? 0 : angleTo(one.pos, two.pos));
      const share = pushShare(a, one, b, two);
      // Friends let each other through, in a corridor above all.
      const step = Math.min(
        over,
        a.team === b.team && (isWalking(one) || isWalking(two)) ? 0.02 : 0.12,
      );
      shift(one, scale(apart, -step * share));
      shift(two, scale(apart, step * (1 - share)));
    }
}

const isWalking = ({ walking }: Body): boolean => walking.x !== 0 || walking.y !== 0;

const isRushing = (body: Body, now: number): boolean =>
  body.move?.hit !== undefined && body.push !== null && now <= body.push.until;

/** How much of the step apart `a` takes: friends make way for the player, and for whoever stands casting. */
function pushShare(a: Unit, one: Body, b: Unit, two: Body): number {
  if (a.team === b.team) {
    if (a.role === "leader") return 0;
    if (b.role === "leader") return 1;
  }
  if (one.move && !two.move) return 0.1;
  if (two.move && !one.move) return 0.9;
  return 0.5;
}
