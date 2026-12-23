import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { distance, hexToWorld, worldToHex } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { buildUnitSpec } from "../character/build.ts";
import { dealDamage, removeStatus } from "../combat/effects.ts";
import { createCombat } from "../combat/engine.ts";
import { hasStatusFlag, isBlocked, livingUnits } from "../combat/query.ts";
import { statusRules } from "../combat/statuses.ts";
import type { TeamId, Unit } from "../combat/types.ts";
import { monsterUnitSpec } from "../encounter/monster.ts";
import type { Hex } from "../hex.ts";
import { createRng } from "../rng.ts";
import {
  bodyOf,
  brawlMove,
  characters,
  companionRules,
  isReady,
  leader,
  longCast,
  maySay,
  monsterRules,
  monsters,
  say,
  type BrawlCtx,
} from "./context.ts";
import { offerOpening, playCompanion } from "./minds.ts";
import { playMonster } from "./monsters.ts";
import { advanceMove, startMove, stopMove } from "./moves.ts";
import {
  add,
  angleTo,
  fromAngle,
  heading,
  scale,
  standable,
  turnBetween,
  unit as unitVec,
} from "./space.ts";
import type { BrawlBody, BrawlEvent, BrawlInput, BrawlState } from "./types.ts";

export interface BrawlSetup {
  /** Id in `brawl.fights`. */
  fight: string;
  leader: CharacterBuild;
  companions: readonly CharacterBuild[];
  seed: number;
}

export function createBrawl(content: Content, setup: BrawlSetup): BrawlState {
  const { brawl } = content;
  const fight = brawl.fights.find((f) => f.id === setup.fight);
  if (!fight) throw new Error(`unknown fight "${setup.fight}"`);
  const party = [setup.leader, ...setup.companions];
  if (party.length > fight.starts.length)
    throw new Error(`"${fight.id}" has room for ${fight.starts.length} characters`);

  const rng = createRng(setup.seed);
  const field = { arenaRadius: fight.arenaRadius, blocked: fight.blocked, seed: setup.seed };
  const wave = (i: number) =>
    (fight.waves[i]?.monsters ?? []).map((m) => ({
      spec: monsterUnitSpec(content, m.monster),
      team: "monsters" as TeamId,
      position: m.position as Hex,
    }));
  const first = createCombat(content, {
    ...field,
    units: [
      ...party.map((build, i) => ({
        spec: {
          ...buildUnitSpec(content, build),
          role: i === 0 ? ("leader" as const) : ("companion" as const),
        },
        team: "players" as TeamId,
        position: fight.starts[i] as Hex,
      })),
      ...wave(0),
    ],
  }).state;

  // Later waves are made now, so that the whole fight is in the state from the start.
  let count = wave(0).length;
  const reserve = fight.waves.slice(1).map((_, i) => {
    const { units } = createCombat(content, { ...field, units: wave(i + 1) }).state;
    return Object.values(units).map((u) => ({ ...u, id: `m${++count}` }));
  });
  for (const u of [...Object.values(first.units), ...reserve.flat()]) {
    const rules = u.team === "monsters" ? monsterRules(content, u) : undefined;
    if (rules) u.hp = u.maxHp = Math.round(u.maxHp * rules.hp);
  }

  const state: BrawlState = {
    version: 1,
    fight: fight.id,
    time: 0,
    combat: { ...first, turn: null, winner: null },
    bodies: {},
    reserve,
    opening: null,
    answerReadyAt: 0,
    openingReadyAt: brawl.openings.first,
    talkAt: 0,
    dotAt: brawl.damageOverTimeEvery,
  };
  for (const u of Object.values(state.combat.units))
    state.bodies[u.id] = newBody(content, u, 0, rng.next(), rng.next());
  state.combat.rngState = rng.state;
  return state;
}

/** `luck` spreads the first blows out, so that nobody starts in step. */
function newBody(
  content: Content,
  unit: Unit,
  now: number,
  temper: number,
  luck: number,
): BrawlBody {
  const pos = hexToWorld(unit.position);
  return {
    pos,
    angle: angleTo(pos, { x: 0, y: 0 }),
    walking: { x: 0, y: 0 },
    push: null,
    move: null,
    staggerUntil: 0,
    dodge: null,
    dodgeReadyAt: 0,
    ready: firstUses(content, unit, now, temper),
    nextAt: now + 0.4 + luck * 1.2,
    thinkAt: now + luck * content.brawl.minds.thinkSeconds,
    target: null,
    chain: 0,
    chainUntil: 0,
    buffer: null,
    plan: null,
    order: null,
    said: {},
    anger: null,
    temper,
  };
}

/** Big moves are not there from the first second, nor always at the same one. */
function firstUses(
  content: Content,
  unit: Unit,
  now: number,
  luck: number,
): Record<string, number> {
  const monster = unit.team === "monsters" ? monsterRules(content, unit) : undefined;
  if (monster?.special) return { [monster.special]: now + (monster.specialAfter ?? 0) };
  const companion = companionRules(content, unit);
  if (companion?.big)
    return { [companion.big]: now + (companion.bigAfter ?? 0) * (0.4 + luck * 1.2) };
  return {};
}

/** Plays one tick (`brawl.tickSeconds`), or `ticks` of them with the same input held. Pure. */
export function stepBrawl(
  content: Content,
  state: BrawlState,
  input: BrawlInput = {},
  ticks = 1,
): { state: BrawlState; events: BrawlEvent[] } {
  const s = JSON.parse(JSON.stringify(state)) as BrawlState;
  const out: BrawlEvent[] = [];
  const ctx: BrawlCtx = {
    content,
    s,
    out,
    state: s.combat,
    rng: createRng({ state: s.combat.rngState }),
    // The shared rules only ever add to the list.
    events: out as BrawlCtx["events"],
    acting: null,
  };
  // A key press counts once, what is held counts throughout.
  const { skill: _skill, dodge: _dodge, ...held } = input;
  for (let i = 0; i < ticks && s.combat.winner === null; i++) {
    tick(ctx, i === 0 ? input : held);
  }
  s.combat.rngState = ctx.rng.state;
  return { state: s, events: out };
}

function tick(ctx: BrawlCtx, input: BrawlInput): void {
  const { s, content } = ctx;
  const before = ctx.out.length;
  s.time += content.brawl.tickSeconds;
  runStatuses(ctx);
  if (settle(ctx)) return;
  bringWave(ctx);
  if (s.opening && (s.time > s.opening.until || s.combat.units[s.opening.on]?.downed))
    s.opening = null;
  offerOpening(ctx);

  for (const unit of livingUnits(s.combat)) {
    // Somebody before this one may have downed it in this very tick.
    if (unit.downed) continue;
    const body = bodyOf(s, unit.id);
    if (hasStatusFlag(unit, "stun")) stopMove(ctx, unit);
    advanceMove(ctx, unit);
    if (unit.role === "leader") playLeader(ctx, unit, input);
    else {
      const to = unit.team === "monsters" ? playMonster(ctx, unit) : playCompanion(ctx, unit);
      const speed = walkSpeed(ctx, unit);
      const away = to ? distance(body.pos, to) : 0;
      body.walking =
        to && away > 0.05
          ? scale(
              heading(s.combat.arena, body.pos, to, content.brawl.bodyRadius),
              Math.min(speed, away / content.brawl.tickSeconds),
            )
          : { x: 0, y: 0 };
      const { plan } = body;
      if (to && !body.move && (plan?.kind === "evade" || plan?.kind === "regroup"))
        body.angle = Math.atan2(body.walking.y, body.walking.x);
    }
  }
  moveBodies(ctx);
  if (!settle(ctx)) cryOut(ctx, before);
}

/** Companions call out when one of them goes down, and when they are in trouble themselves. */
function cryOut(ctx: BrawlCtx, before: number): void {
  const { s, content } = ctx;
  const companions = () => characters(s).filter((u) => u.role === "companion");
  for (const e of ctx.out.slice(before)) {
    const ally = e.type === "downed" ? s.combat.units[e.unit] : undefined;
    if (ally?.team !== "players") continue;
    const { pos } = bodyOf(s, ally.id);
    const away = (u: Unit) => distance(bodyOf(s, u.id).pos, pos);
    // Whoever is nearest saw it best, unless they are in the middle of a spell.
    const [witness] = companions()
      .filter((u) => !longCast(content, s, u.id))
      .sort((a, b) => away(a) - away(b));
    if (witness)
      say(ctx, witness, "fallen", companionRules(content, witness)?.lines.fallen, { ally });
  }
  const { hurtBelow } = content.brawl.minds;
  for (const unit of companions()) {
    const { said } = bodyOf(s, unit.id);
    const share = unit.hp / unit.maxHp;
    if (share > (1 + hurtBelow) / 2) delete said.hurt;
    else if (share < hurtBelow && said.hurt === undefined && !longCast(content, s, unit.id))
      if (maySay(ctx, unit, "hurt"))
        say(ctx, unit, "hurt", companionRules(content, unit)?.lines.hurt);
  }
}

/** Statuses run out by the second, and those that hurt do so every so often. */
function runStatuses(ctx: BrawlCtx): void {
  const { s, content } = ctx;
  const { tickSeconds, damageOverTimeEvery, statusSecondsPerTurn } = content.brawl;
  const hurts = s.time >= s.dotAt;
  if (hurts) s.dotAt += damageOverTimeEvery;
  for (const unit of livingUnits(s.combat)) {
    if (hurts) {
      for (const { instance, rule } of statusRules(content, unit, "damageOverTime")) {
        const source = instance.source ? s.combat.units[instance.source] : undefined;
        const amount = (instance.potency * damageOverTimeEvery) / statusSecondsPerTurn;
        dealDamage(ctx, unit, amount, rule.kind, source);
      }
    }
    for (const status of [...unit.statuses]) {
      status.turnsLeft -= tickSeconds;
      if (status.turnsLeft <= 0) removeStatus(ctx, unit, status.status);
    }
  }
}

/** The player's character down, or nobody left to fight: the fight is over. */
function settle(ctx: BrawlCtx): boolean {
  const { s } = ctx;
  if (s.combat.winner !== null) return true;
  const player = leader(s);
  const winner =
    !player || player.downed
      ? "monsters"
      : s.reserve.length === 0 && monsters(s).length === 0
        ? "players"
        : null;
  if (!winner) return false;
  s.combat.winner = winner;
  ctx.out.push({ type: "combatEnded", winner });
  return true;
}

function bringWave(ctx: BrawlCtx): void {
  const { s, content } = ctx;
  if (s.reserve.length === 0) return;
  const { waves } = content.brawl.fights.find((f) => f.id === s.fight) ?? { waves: [] };
  const next = waves[waves.length - s.reserve.length];
  if (!next || monsters(s).length > next.standing) return;
  const units = s.reserve.shift() ?? [];
  for (const unit of units) {
    s.combat.units[unit.id] = unit;
    s.bodies[unit.id] = newBody(content, unit, s.time, ctx.rng.next(), ctx.rng.next());
  }
  ctx.out.push({ type: "waveArrived", units: units.map((u) => u.id) });
}

/** The player's character: whatever is asked happens now, or as soon as the last blow has landed. */
function playLeader(ctx: BrawlCtx, unit: Unit, input: BrawlInput): void {
  const { s, content } = ctx;
  const { player } = content.brawl;
  const body = bodyOf(s, unit.id);
  const wanted = input.move ? unitVec(input.move) : { x: 0, y: 0 };
  const moving = wanted.x !== 0 || wanted.y !== 0;
  const aim = input.aim ?? add(body.pos, fromAngle(body.angle));
  const stunned = hasStatusFlag(unit, "stun");

  if (input.skill) {
    const refusal = skillRefusal(content, s, unit, input.skill);
    if (refusal)
      ctx.out.push({ type: "refused", unit: unit.id, skill: input.skill, reason: refusal });
    else body.buffer = { skill: input.skill, aim, until: s.time + player.buffer };
  }
  if (body.dodge && s.time >= body.dodge.until) body.dodge = null;

  // Dodging gets out of anything.
  if (input.dodge && !body.dodge && s.time >= body.dodgeReadyAt && !stunned) {
    const dir = moving ? wanted : scale(fromAngle(angleTo(body.pos, aim)), -1);
    const k = player.dodge.distance / player.dodge.seconds;
    stopMove(ctx, unit);
    body.dodge = { x: dir.x * k, y: dir.y * k, until: s.time + player.dodge.seconds };
    body.dodgeReadyAt = s.time + player.dodge.seconds + player.dodge.cooldown;
    body.staggerUntil = 0;
    body.push = null;
    ctx.out.push({ type: "dodged", unit: unit.id });
  }

  const held = body.dodge !== null || body.staggerUntil > s.time || stunned;
  const { buffer } = body;
  if (buffer && s.time > buffer.until && !body.move) body.buffer = null;
  else if (buffer && !held) {
    // A skill cuts short a plain blow, and the end of any blow that has landed.
    const free = !body.move || body.move.struck || player.chain.includes(body.move.id);
    if (free) {
      body.buffer = null;
      stopMove(ctx, unit);
      const move = brawlMove(content, buffer.skill);
      strikeAt(ctx, unit, move.id, input.aim ?? buffer.aim);
    }
  }
  if (input.attack && !held && !body.move && !body.buffer) {
    if (s.time > body.chainUntil) body.chain = 0;
    const id = player.chain[body.chain % player.chain.length] as string;
    strikeAt(ctx, unit, id, aim);
    const { windup, recover } = brawlMove(content, id);
    body.chain = (body.chain + 1) % player.chain.length;
    body.chainUntil = s.time + windup + recover + player.chainWindow;
  }

  body.walking = held ? { x: 0, y: 0 } : scale(wanted, walkSpeed(ctx, unit));
  if (!body.move && !body.dodge) {
    if (input.aim && input.attack) body.angle = angleTo(body.pos, input.aim);
    else if (moving) body.angle = Math.atan2(wanted.y, wanted.x);
  }
}

/** Strikes where the player points, turned a little towards an enemy who is nearly there. */
function strikeAt(ctx: BrawlCtx, unit: Unit, id: string, aim: Vec): void {
  const { s, content } = ctx;
  const { reach, degrees } = content.brawl.player.aimHelp;
  const body = bodyOf(s, unit.id);
  const move = brawlMove(content, id);
  let angle = angleTo(body.pos, aim);
  if (move.shape.type === "arc" || move.shape.type === "dash") {
    const far = move.shape.type === "dash" ? move.shape.length : reach;
    let best = (degrees * Math.PI) / 180;
    for (const foe of monsters(s)) {
      const { pos } = bodyOf(s, foe.id);
      const off = turnBetween(angleTo(body.pos, pos), angleTo(body.pos, aim));
      if (distance(body.pos, pos) > far || off > best) continue;
      best = off;
      angle = angleTo(body.pos, pos);
      body.target = foe.id;
    }
  }
  const at = move.shape.type === "dash" ? aim : undefined;
  startMove(ctx, unit, id, { angle, ...(at ? { at } : {}) });
}

/** Why the player's character cannot use a skill now, as a sentence; null when it can. */
export function skillRefusal(
  content: Content,
  s: BrawlState,
  unit: Unit,
  skill: string,
): string | null {
  if (!unit.loadout.includes(skill)) return `${unit.name} does not have this skill ready.`;
  const { name } = brawlMove(content, skill);
  const body = bodyOf(s, unit.id);
  if (isReady(s, body, skill)) return null;
  const left = Math.ceil((body.ready[skill] ?? 0) - s.time);
  return `${name} is ready in ${left} ${left === 1 ? "second" : "seconds"}.`;
}

function walkSpeed(ctx: BrawlCtx, unit: Unit): number {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  if (hasStatusFlag(unit, "root") || hasStatusFlag(unit, "stun")) return 0;
  if (body.staggerUntil > s.time) return 0;
  const own =
    unit.role === "leader"
      ? content.brawl.player.speed
      : (companionRules(content, unit)?.speed ?? monsterRules(content, unit)?.speed ?? 0);
  // A status that takes hexes from a turn takes the same share of the speed.
  const change = statusRules(content, unit, "movement").reduce(
    (sum, { instance, rule }) => sum + instance.potency * rule.perPotency,
    0,
  );
  const share = Math.max(0.3, 1 + change / Math.max(1, unit.movement));
  return own * share * (body.move ? (brawlMove(content, body.move.id).walk ?? 0) : 1);
}

/** Everybody moves, then those who ended up in the same place step apart. */
function moveBodies(ctx: BrawlCtx): void {
  const { s, content } = ctx;
  const { tickSeconds, bodyRadius } = content.brawl;
  const { arena } = s.combat;
  const units = livingUnits(s.combat);
  for (const unit of units) {
    const body = bodyOf(s, unit.id);
    let v = body.dodge ?? body.walking;
    if (body.push) {
      if (s.time > body.push.until) body.push = null;
      else if (!body.dodge) v = add(v, body.push);
    }
    body.pos = standable(arena, add(body.pos, scale(v, tickSeconds)), bodyRadius);
  }
  for (const [i, a] of units.entries())
    for (const b of units.slice(i + 1)) {
      const one = bodyOf(s, a.id);
      const two = bodyOf(s, b.id);
      // Nobody stands in the way of a dodge or a rush.
      if (one.dodge || two.dodge || isRushing(one, s.time) || isRushing(two, s.time)) continue;
      const gap = distance(one.pos, two.pos);
      const over = bodyRadius * 2 - gap;
      if (over <= 0) continue;
      const angle = gap < 1e-6 ? 0 : angleTo(one.pos, two.pos);
      const share = pushShare(a, one, b, two);
      const step = Math.min(over, 0.12);
      one.pos = standable(arena, add(one.pos, scale(fromAngle(angle), -step * share)), bodyRadius);
      two.pos = standable(
        arena,
        add(two.pos, scale(fromAngle(angle), step * (1 - share))),
        bodyRadius,
      );
    }
  for (const unit of units) unit.position = worldToHexIn(s, bodyOf(s, unit.id).pos, unit);
}

const isRushing = (body: BrawlBody, now: number): boolean =>
  body.move?.hit !== undefined && body.push !== null && now <= body.push.until;

/** How much of the step apart `a` takes: friends make way for the player, and for whoever stands casting. */
function pushShare(a: Unit, one: BrawlBody, b: Unit, two: BrawlBody): number {
  if (a.team === b.team) {
    if (a.role === "leader") return 0;
    if (b.role === "leader") return 1;
  }
  if (one.move && !two.move) return 0.1;
  if (two.move && !one.move) return 0.9;
  return 0.5;
}

/** The hex a body is over, for whatever reads the fight by hexes; the last one when it is over a wall. */
function worldToHexIn(s: BrawlState, pos: Vec, unit: Unit): Hex {
  const h = worldToHex(pos);
  return isBlocked(s.combat, h) ? unit.position : h;
}
