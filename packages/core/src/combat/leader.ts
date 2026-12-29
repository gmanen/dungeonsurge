/** The player's character: whatever is asked happens now, or as soon as the last blow has landed. */
import type { Content, Move } from "@dungeonsurge/content";
import {
  add,
  angleTo,
  direction,
  distance,
  fromAngle,
  scale,
  towards,
  turnBetween,
  type Vec,
} from "../space.ts";
import { untilWall, wallBetween } from "./arena.ts";
import {
  bodyOf,
  characters,
  isReady,
  monsters,
  moveOf,
  passivesOfType,
  type Ctx,
} from "./context.ts";
import { startMove, stopMove } from "./moves.ts";
import { reachOf } from "./reach.ts";
import { hasStatusFlag } from "./statuses.ts";
import type { CombatInput, CombatState, Unit } from "./types.ts";

/** Seconds from the start of a dodge until the next one. */
export function dodgeWait(content: Content, unit: Pick<Unit, "passives">): number {
  const { seconds, cooldown } = content.combat.player.dodge;
  const sooner = passivesOfType(unit, "dodge").reduce((sum, p) => sum + p.sooner, 0);
  return seconds + Math.max(0, cooldown - sooner);
}

/** Plays the input, and returns the direction it walks in. */
export function playLeader(ctx: Ctx, unit: Unit, input: CombatInput): Vec {
  const { s, content } = ctx;
  const { player } = content.combat;
  const body = bodyOf(s, unit.id);
  const wanted = direction(input.move ?? { x: 0, y: 0 });
  const moving = wanted.x !== 0 || wanted.y !== 0;
  const aim = input.aim ?? add(body.pos, fromAngle(body.angle));
  const stunned = hasStatusFlag(unit, "stun");

  if (input.skill) {
    const reason = skillRefusal(content, s, unit, input.skill);
    if (reason) ctx.out.push({ type: "refused", unit: unit.id, skill: input.skill, reason });
    else body.buffer = { skill: input.skill, aim, until: s.time + player.buffer };
  }
  if (body.dodge && s.time >= body.dodge.until) body.dodge = null;

  // Dodging gets out of anything.
  if (input.dodge && !body.dodge && s.time >= body.dodgeReadyAt && !stunned) {
    const dir = moving ? wanted : scale(fromAngle(angleTo(body.pos, aim)), -1);
    const v = scale(dir, player.dodge.distance / player.dodge.seconds);
    stopMove(ctx, unit);
    body.dodge = { ...v, until: s.time + player.dodge.seconds };
    body.dodgeReadyAt = s.time + dodgeWait(content, unit);
    body.staggerUntil = 0;
    body.push = null;
    ctx.out.push({ type: "dodged", unit: unit.id });
  }

  const held = body.dodge !== null || body.staggerUntil > s.time || stunned;
  const { buffer } = body;
  if (buffer && s.time > buffer.until && !body.move) body.buffer = null;
  else if (buffer && !held) {
    // A skill cuts short a plain blow, and the end of any blow that has landed.
    const free = !body.move || body.move.struck || unit.chain.includes(body.move.id);
    if (free) {
      body.buffer = null;
      stopMove(ctx, unit);
      useAt(ctx, unit, buffer.skill, input.aim ?? buffer.aim);
    }
  }
  if (input.attack && !held && !body.move && !body.buffer) {
    if (s.time > body.chainUntil) body.chain = 0;
    const id = unit.chain[body.chain % unit.chain.length] as string;
    useAt(ctx, unit, id, aim);
    const { windup, recover } = moveOf(content, unit, id);
    body.chain = (body.chain + 1) % unit.chain.length;
    body.chainUntil = s.time + windup + recover + player.chainWindow;
  }

  if (!body.move && !body.dodge) {
    if (input.aim && input.attack) body.angle = angleTo(body.pos, input.aim);
    else if (moving) body.angle = Math.atan2(wanted.y, wanted.x);
  }
  return held ? { x: 0, y: 0 } : wanted;
}

/** Uses a move where the player points, turned a little towards an enemy who is nearly there. */
function useAt(ctx: Ctx, unit: Unit, id: string, aim: Vec): void {
  const { s, content } = ctx;
  const body = bodyOf(s, unit.id);
  const move = moveOf(content, unit, id);
  const { shape } = move;
  if (move.side === "allies") {
    const ally = shape.type === "single" ? allyAt(ctx, unit, move, aim) : undefined;
    startMove(ctx, unit, id, {
      ...(ally && ally.id !== unit.id ? { target: ally } : { angle: body.angle }),
    });
    return;
  }
  if (shape.type === "spot") {
    const far = Math.min(shape.range, distance(body.pos, aim));
    const at = untilWall(s.arena, body.pos, towards(body.pos, aim, far));
    body.target = foeNear(ctx, at, shape.radius)?.id ?? body.target;
    startMove(ctx, unit, id, { at });
    return;
  }
  const angle = shape.type === "circle" ? body.angle : helpAim(ctx, unit, move, aim);
  startMove(ctx, unit, id, { angle, ...(shape.type === "dash" ? { at: aim } : {}) });
}

/** The direction of a blow aimed at `aim`: at an enemy who is nearly there, whom the player is now fighting. */
function helpAim(ctx: Ctx, unit: Unit, move: Move, aim: Vec): number {
  const { s, content } = ctx;
  const { reach, degrees } = content.combat.player.aimHelp;
  const body = bodyOf(s, unit.id);
  const wanted = angleTo(body.pos, aim);
  const shot = move.shape.type === "line";
  const far = move.shape.type === "arc" ? Math.max(reach, reachOf(move)) : reachOf(move);
  // From afar a few degrees are a long way: a shot gets less help.
  let best = ((shot ? degrees / 4 : degrees) * Math.PI) / 180;
  let angle = wanted;
  for (const foe of monsters(s)) {
    const { pos } = bodyOf(s, foe.id);
    const off = turnBetween(angleTo(body.pos, pos), wanted);
    if (distance(body.pos, pos) > far || off > best || wallBetween(s.arena, body.pos, pos))
      continue;
    best = off;
    angle = angleTo(body.pos, pos);
    body.target = foe.id;
  }
  return angle;
}

function foeNear(ctx: Ctx, at: Vec, within: number): Unit | undefined {
  const away = (u: Unit) => distance(bodyOf(ctx.s, u.id).pos, at);
  return monsters(ctx.s)
    .filter((u) => away(u) <= within)
    .sort((a, b) => away(a) - away(b))[0];
}

/** How near an ally the player has to point to mean them. */
const POINTS_AT = 1.2;

/** Whom a skill for one ally is for: the one pointed at, else whoever in reach is worst off. */
function allyAt(ctx: Ctx, unit: Unit, move: Move, aim: Vec): Unit {
  const { s } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const place = (u: Unit) => bodyOf(s, u.id).pos;
  const inReach = characters(s).filter(
    (u) =>
      u.id === unit.id ||
      (distance(place(u), pos) <= reachOf(move) && !wallBetween(s.arena, pos, place(u))),
  );
  const [pointed] = inReach
    .filter((u) => u.id !== unit.id && distance(place(u), aim) <= POINTS_AT)
    .sort((a, b) => distance(place(a), aim) - distance(place(b), aim));
  if (pointed) return pointed;
  const [worst] = inReach.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  return move.heals !== undefined && worst ? worst : unit;
}

/** Why the player's character cannot use a skill now, as a sentence; null when it can. */
export function skillRefusal(
  content: Content,
  s: CombatState,
  unit: Unit,
  skill: string,
): string | null {
  if (!unit.loadout.includes(skill)) return `${unit.name} does not have this skill ready.`;
  const body = bodyOf(s, unit.id);
  if (isReady(s, body, skill)) return null;
  const left = Math.ceil((body.ready[skill] ?? 0) - s.time);
  const { name } = moveOf(content, unit, skill);
  return `${name} is ready in ${left} ${left === 1 ? "second" : "seconds"}.`;
}
