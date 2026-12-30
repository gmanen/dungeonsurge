/**
 * Where it is dangerous now: blows of every shape on their way, what keeps
 * falling on a place, and ground that harms whoever stands on it. And where
 * the nearest place out of all of it is.
 */
import type { Content, Move } from "@dungeonsurge/content";
import { add, distance, fromAngle, scale, type Vec } from "../space.ts";
import { standable, wallBetween } from "./arena.ts";
import { bodyOf, monsterRules, moveOf, standing, type View } from "./context.ts";
import { goesTooFar } from "./leash.ts";
import { harms, placesOf, reaches } from "./reach.ts";
import type { TeamId, Unit } from "./types.ts";

/** A blow that has yet to fall. */
export interface Peril {
  by: Unit;
  move: Move;
  /** Seconds until it falls. */
  left: number;
  /** For so many seconds it has gone where it goes now: stepping aside works. Below 0 it still follows its target. */
  settled: number;
  /** When it began: tells one blow of somebody from the next. */
  since: number;
  /** The one it is meant for, if any. */
  target?: string;
  /** Where it comes from, as a shield sees it. */
  from: Vec;
  /** It comes down from above, on a place. */
  above: boolean;
  /** Whether it would strike a body at `p`, with `room` to spare. */
  hits: (p: Vec, room?: number) => boolean;
}

/** The same move, reaching `room` farther each way. */
function wider(move: Move, room: number): Move {
  const { shape } = move;
  switch (shape.type) {
    case "arc":
      return { ...move, shape: { ...shape, reach: shape.reach + room } };
    case "circle":
    case "spot":
      return { ...move, shape: { ...shape, radius: shape.radius + room } };
    case "line":
    case "dash":
      return {
        ...move,
        shape: { ...shape, length: shape.length + room, width: shape.width + room * 2 },
      };
    case "single":
    case "wall":
      return move;
  }
}

/** Every blow on its way to `team` that one can get out of the way of. */
export function perils({ s, content }: View, team: TeamId): Peril[] {
  const { arena } = s;
  const out: Peril[] = [];
  for (const by of standing(s, team === "players" ? "monsters" : "players")) {
    const body = bodyOf(s, by.id);
    const { move: state } = body;
    if (!state || state.struck) continue;
    const move = moveOf(content, by, state.id);
    const { shape } = move;
    if (!harms(move) || shape.type === "single" || shape.type === "wall") continue;
    const above = shape.type === "spot";
    const from = above ? (state.at ?? body.pos) : body.pos;
    const places = placesOf(arena, from, state.around);
    // A rush catches whoever its body touches.
    const struck =
      shape.type === "dash"
        ? {
            ...move,
            shape: {
              ...shape,
              length: shape.length + 0.4,
              width: shape.width + content.combat.bodyRadius,
            },
          }
        : move;
    const left = state.hitsAt - s.time;
    const share = move.follow ?? (monsterRules(content, by) ? content.combat.attackers.follow : 1);
    const follows = shape.type === "circle" ? 0 : share;
    out.push({
      by,
      move,
      left,
      settled: move.windup * (1 - follows) - left,
      since: state.startedAt,
      ...(state.target ? { target: state.target } : {}),
      from,
      above,
      hits: (p, room = 0) =>
        places.some(
          (at) => reaches(content, wider(struck, room), body, p, at) && !wallBetween(arena, at, p),
        ),
    });
  }
  for (const { by: id, move: name, at, nextAt } of s.falling) {
    const by = s.units[id];
    if (!by || by.team === team) continue;
    const move = moveOf(content, by, name);
    if (move.shape.type !== "spot") continue;
    const { radius } = move.shape;
    out.push({
      by,
      move,
      left: Math.max(0, nextAt - s.time),
      settled: Infinity,
      since: 0,
      from: at,
      above: true,
      hits: (p, room = 0) => distance(at, p) <= radius + content.combat.bodyRadius / 2 + room,
    });
  }
  return out;
}

/** A big blow that sweeps an area: get out, or get behind a shield, whatever else there is to do. */
export const isBig = (content: Content, { move }: Pick<Peril, "move">): boolean =>
  (move.shape.type === "circle" || move.shape.type === "spot") &&
  move.power >= content.combat.minds.bigBlow;

/** Whether ground that harms `team` lies at `p`, or within `room` of it. */
export const onBadGround = ({ s }: View, team: TeamId, p: Vec, room = 0): boolean =>
  s.grounds.some((g) => g.team !== team && distance(g.at, p) <= g.radius + room);

/** How far it looks for a safe place, nearest first. */
const RINGS = [0.5, 0.9, 1.4, 2, 2.8, 3.8, 5, 6.5, 8];
const WAYS = 16;

/** The nearest place `unit` can go to where none of `from` falls and the ground does no harm. Null when there is none. */
export function safePlace(ctx: View, unit: Unit, from: readonly Peril[]): Vec | null {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const { bodyRadius } = content.combat;
  const foes = standing(s, unit.team === "players" ? "monsters" : "players").map(
    (f) => bodyOf(s, f.id).pos,
  );
  for (const ring of RINGS) {
    let best: { p: Vec; cost: number } | null = null;
    for (let i = 0; i < WAYS; i++) {
      const p = standable(
        s.arena,
        add(pos, scale(fromAngle((i * Math.PI * 2) / WAYS), ring)),
        bodyRadius,
      );
      const way = distance(pos, p);
      if (way < 0.2 || way > ring + 0.5) continue;
      if (from.some((b) => b.hits(p, 0.12)) || onBadGround(ctx, unit.team, p, 0.1)) continue;
      if (wallBetween(s.arena, pos, p)) continue;
      // Rather not into the arms of another, nor out of the player's sight.
      const near = foes.filter((f) => distance(f, p) < 1.4).length;
      const cost = way + near * 0.4 + (goesTooFar(ctx, pos, p) ? 2 : 0);
      if (!best || cost < best.cost) best = { p, cost };
    }
    if (best) return best.p;
  }
  return null;
}

/** Directions tried round something dangerous, the straightest first. */
const TURNS = [0.6, 1.1, 1.6, 2.1].flatMap((a) => [a, -a]);

/** `to`, or a step round what is dangerous on the way there. Null when it is better to wait. */
export function roundPerils(
  ctx: View,
  unit: Unit,
  /** Which way it would walk. */
  way: Vec,
  to: Vec,
  blows: readonly Peril[],
): Vec | null {
  const { s, content } = ctx;
  const { pos } = bodyOf(s, unit.id);
  const step = Math.min(0.4, distance(pos, to));
  const before = blows.filter((b) => !b.hits(pos));
  const clear = !onBadGround(ctx, unit.team, pos);
  const bad = (p: Vec): boolean =>
    before.some((b) => b.hits(p)) || (clear && onBadGround(ctx, unit.team, p, 0.05));
  if (!bad(add(pos, scale(way, step)))) return to;
  // A blow is soon over: only what lasts is worth a way round.
  if (before.some((b) => b.hits(add(pos, scale(way, step))))) return null;
  const angle = Math.atan2(way.y, way.x);
  for (const turn of TURNS) {
    const p = add(pos, scale(fromAngle(angle + turn), 0.5));
    const there = standable(s.arena, p, content.combat.bodyRadius);
    if (distance(there, p) < 0.1 && !bad(there)) return add(pos, scale(fromAngle(angle + turn), 1));
  }
  return null;
}
