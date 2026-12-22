/** Geometry of the action fight: bodies are circles on a plane, walls are the blocked hexes. */
import type { Brawl, BrawlMove } from "@dungeonsurge/content";
import { distance, hexToWorld } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import type { Arena } from "../combat/types.ts";
import { hexFromKey } from "../hex.ts";
import type { BrawlBody } from "./types.ts";

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const fromAngle = (angle: number): Vec => ({ x: Math.cos(angle), y: Math.sin(angle) });
export const angleTo = (from: Vec, to: Vec): number => Math.atan2(to.y - from.y, to.x - from.x);

/** The direction of `v`, or nothing when it has none. */
export function unit(v: Vec): Vec {
  const length = Math.hypot(v.x, v.y);
  return length < 1e-6 ? { x: 0, y: 0 } : { x: v.x / length, y: v.y / length };
}

/** The point `length` away from `from` towards `to`. */
export const towards = (from: Vec, to: Vec, length: number): Vec =>
  add(from, scale(unit(sub(to, from)), length));

/** The angle between two directions, 0 to PI. */
export function turnBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
}

/** How far `p` is from the segment `a`-`b`, and how far along it (0 to 1) it is nearest. */
export function offSegment(p: Vec, a: Vec, b: Vec): { off: number; along: number } {
  const ab = sub(b, a);
  const square = ab.x * ab.x + ab.y * ab.y;
  const t = square < 1e-9 ? 0 : ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / square;
  const along = Math.max(0, Math.min(1, t));
  return { off: distance(p, add(a, scale(ab, along))), along };
}

/** Half a hex: a wall fills its hex. */
const WALL = 0.5;
const HALF_SQRT3 = Math.sqrt(3) / 2;

export const walls = (arena: Arena): Vec[] =>
  arena.blocked.map((key) => hexToWorld(hexFromKey(key)));

/** Whether a wall stands between two points. */
export const wallBetween = (arena: Arena, a: Vec, b: Vec): boolean =>
  walls(arena).some((w) => offSegment(w, a, b).off < WALL);

/** The nearest point to `p` where a body can stand: inside the arena and out of its walls. */
export function standable(arena: Arena, p: Vec, radius: number): Vec {
  let out = p;
  for (const w of walls(arena)) {
    const gap = distance(out, w);
    const min = WALL + radius * 0.8;
    if (gap < min) out = gap < 1e-6 ? add(w, { x: min, y: 0 }) : towards(w, out, min);
  }
  // The arena is a hexagon; its six sides are this far from the middle.
  const side = arena.radius * HALF_SQRT3 + 0.2;
  for (let i = 0; i < 6; i++) {
    const normal = fromAngle(Math.PI / 6 + (i * Math.PI) / 3);
    const over = out.x * normal.x + out.y * normal.y - side;
    if (over > 0) out = sub(out, scale(normal, over));
  }
  return out;
}

/** The way to walk from `from` to `to`, bending round a wall that stands close ahead. */
export function heading(arena: Arena, from: Vec, to: Vec, radius: number): Vec {
  const straight = unit(sub(to, from));
  const far = distance(from, to);
  const clear = WALL + radius;
  for (const w of walls(arena)) {
    const toWall = sub(w, from);
    const ahead = toWall.x * straight.x + toWall.y * straight.y;
    if (ahead <= 0 || ahead > Math.min(2, far + clear)) continue;
    const aside = straight.x * toWall.y - straight.y * toWall.x;
    if (Math.abs(aside) >= clear) continue;
    // Pass on the side the wall leaves open: walk along the tangent.
    const side = aside > 0 ? -1 : 1;
    const out = unit(toWall);
    return unit(add(scale({ x: -out.y * side, y: out.x * side }, 1), scale(straight, 0.35)));
  }
  return straight;
}

/** Whether the blow of `move`, struck from `pos` looking along `angle`, reaches a body at `p`. */
export function reaches(
  brawl: Brawl,
  move: BrawlMove,
  from: { pos: Vec; angle: number },
  p: Vec,
  at: Vec = from.pos,
): boolean {
  const { shape } = move;
  const half = brawl.bodyRadius / 2;
  const away = distance(from.pos, p);
  switch (shape.type) {
    case "arc":
      return (
        away <= shape.reach + half &&
        (away < brawl.bodyRadius ||
          turnBetween(angleTo(from.pos, p), from.angle) <=
            (shape.degrees * Math.PI) / 360 + Math.atan2(half, away))
      );
    case "circle":
      return away <= shape.radius + half;
    case "spot":
      return distance(at, p) <= shape.radius + half;
    case "single":
      return away <= shape.range + half;
    case "line":
    case "dash": {
      const end = add(from.pos, scale(fromAngle(from.angle), shape.length));
      return offSegment(p, from.pos, end).off <= shape.width / 2 + half;
    }
  }
}

/** How far a move reaches from the one who does it. */
export function reachOf(move: BrawlMove): number {
  const { shape } = move;
  switch (shape.type) {
    case "arc":
      return shape.reach;
    case "circle":
      return shape.radius;
    case "single":
    case "spot":
      return shape.range;
    case "line":
    case "dash":
      return shape.length;
  }
}

/** Whether `p` is behind the shield of `bearer`, seen from where the blow comes. */
export function behindShield(
  shield: NonNullable<BrawlMove["brace"]>,
  bearer: Vec,
  origin: Vec,
  p: Vec,
): boolean {
  const gap = distance(bearer, p);
  if (gap > shield.reach) return false;
  return (
    gap < 0.3 ||
    turnBetween(angleTo(origin, bearer), angleTo(bearer, p)) <= (shield.degrees * Math.PI) / 360
  );
}

export const speedOf = (body: BrawlBody): number => Math.hypot(body.walking.x, body.walking.y);
