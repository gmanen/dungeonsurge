/** What a move reaches. Bodies are circles on a plane. */
import type { Content, Move } from "@dungeonsurge/content";
import {
  add,
  angleTo,
  distance,
  fromAngle,
  offSegment,
  scale,
  turnBetween,
  type Vec,
} from "../space.ts";
import { wallBetween } from "./arena.ts";
import type { Arena } from "./types.ts";

/** Whether `move`, struck from `pos` looking along `angle`, reaches a body at `p`. `at`: where a spell falls. */
export function reaches(
  content: Content,
  move: Move,
  from: { pos: Vec; angle: number },
  p: Vec,
  at: Vec = from.pos,
): boolean {
  const { shape } = move;
  const { bodyRadius } = content.combat;
  const half = bodyRadius / 2;
  const away = distance(from.pos, p);
  switch (shape.type) {
    case "arc":
      return (
        away <= shape.reach + half &&
        (away < bodyRadius ||
          turnBetween(angleTo(from.pos, p), from.angle) <=
            (shape.degrees * Math.PI) / 360 + Math.atan2(half, away))
      );
    case "circle":
      return away <= shape.radius + half;
    case "spot":
      return distance(at, p) <= shape.radius + half;
    case "wall": {
      const [a, b] = wallEnds(shape.length, from, at);
      return offSegment(p, a, b) <= shape.width / 2 + half;
    }
    case "single":
      return away <= shape.range + half;
    case "line":
    case "dash":
      return shotAngles(move, from.angle).some((angle) => {
        const end = add(from.pos, scale(fromAngle(angle), shape.length));
        return offSegment(p, from.pos, end) <= shape.width / 2 + half;
      });
  }
}

/** Which ways a move goes from somebody who looks along `angle`: one, but for several shots at once. */
export function shotAngles({ shape }: Pick<Move, "shape">, angle: number): number[] {
  if (shape.type !== "line" || !shape.fan) return [angle];
  const { shots, degrees } = shape.fan;
  const wide = (degrees * Math.PI) / 180;
  return Array.from({ length: shots }, (_, i) => angle + wide * (i / (shots - 1) - 0.5));
}

/** Whether a move does anything to an enemy. What does not needs no turn and no warning. */
export const harms = (move: Move): boolean =>
  move.side !== "allies" && (move.power > 0 || !!move.applies || !!move.leaves);

/** Every place a spell falls on: `at`, and those round it that no wall cuts off from there. */
export const placesOf = (arena: Arena, at: Vec, around: readonly Vec[] = []): Vec[] => [
  at,
  ...around.map((off) => add(at, off)).filter((p) => !wallBetween(arena, at, p)),
];

/** How far a move reaches from the one who does it. */
export function reachOf({ shape }: Pick<Move, "shape">): number {
  switch (shape.type) {
    case "arc":
      return shape.reach;
    case "circle":
      return shape.radius;
    case "single":
    case "spot":
    case "wall":
      return shape.range;
    case "line":
    case "dash":
      return shape.length;
  }
}

/** The two ends of a wall raised at `at`, across the way there. */
export function wallEnds(length: number, from: { pos: Vec; angle: number }, at: Vec): [Vec, Vec] {
  const way = distance(from.pos, at) > 0.05 ? angleTo(from.pos, at) : from.angle;
  const half = scale(fromAngle(way + Math.PI / 2), length / 2);
  return [add(at, half), add(at, scale(half, -1))];
}

/** How near somebody has to be to a shield held overhead. */
const OVERHEAD = 1.3;

/** Whether `p` is behind the shield of `bearer`, seen from where the blow comes. */
export function behindShield(
  shield: NonNullable<Move["brace"]>,
  bearer: Vec,
  origin: Vec,
  p: Vec,
  /** The blow comes down on a place: held overhead, the shield covers whoever is close. */
  above = false,
): boolean {
  const gap = distance(bearer, p);
  if (gap > shield.reach) return false;
  if (above && gap <= OVERHEAD) return true;
  return (
    gap < 0.3 ||
    turnBetween(angleTo(origin, bearer), angleTo(bearer, p)) <= (shield.degrees * Math.PI) / 360
  );
}
