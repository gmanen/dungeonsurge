/**
 * Whether somebody can still walk out of the blows on their way. Monsters
 * strike only while everybody they threaten together has somewhere to go:
 * one blow is a thing to dodge, several that shut every way are not.
 */
import type { Move } from "@dungeonsurge/content";
import { add, distance, fromAngle, scale, type Vec } from "../space.ts";
import { standable, wallBetween } from "./arena.ts";
import { bodyOf, characters, type View } from "./context.ts";
import { placesOf, reaches } from "./reach.ts";
import type { Unit } from "./types.ts";

/** A blow as it will fall, as far as anybody can tell now. */
export interface Threat {
  move: Move;
  from: { pos: Vec; angle: number };
  /** Where it falls, for one that falls on a place, and round it. */
  at?: Vec | undefined;
  around?: readonly Vec[] | undefined;
  /** Seconds until it lands. */
  left: number;
}

const WAYS = Array.from({ length: 16 }, (_, i) => fromAngle((i * Math.PI) / 8));
/** How far off it looks for somewhere safe, in steps this long. */
const STEP = 0.8;

function catches({ s, content }: View, threat: Threat, p: Vec): boolean {
  const { move, from, at, around } = threat;
  const places = move.shape.type === "spot" && at ? placesOf(s.arena, at, around) : [from.pos];
  return places.some(
    (place) => reaches(content, move, from, p, place) && !wallBetween(s.arena, place, p),
  );
}

/** Whether `unit`, walking straight on after `react` seconds, can be out of each blow as it lands, and off bad ground in the end. */
function canGetAway(ctx: View, unit: Unit, threats: readonly Threat[], react: number): boolean {
  const { s, content } = ctx;
  const { bodyRadius } = content.combat;
  const { pos } = bodyOf(s, unit.id);
  const bad = s.grounds.filter((g) => g.team !== unit.team);
  const walked = threats.map((t) => Math.max(0, t.left - react) * unit.speed);
  const farthest = Math.max(...walked);
  const safeAt = (dir: Vec, far: number): boolean => {
    const end = add(pos, scale(dir, far));
    return (
      !bad.some((g) => distance(g.at, end) <= g.radius) &&
      threats.every((t, i) => !catches(ctx, t, add(pos, scale(dir, Math.min(far, walked[i]!)))))
    );
  };
  if (safeAt({ x: 0, y: 0 }, 0)) return true;
  return WAYS.some((dir) => {
    for (let far = STEP; far <= farthest + STEP; far += STEP) {
      const end = add(pos, scale(dir, far));
      if (wallBetween(s.arena, pos, end)) return false;
      if (distance(standable(s.arena, end, bodyRadius), end) > 0.05) return false;
      if (safeAt(dir, far)) return true;
    }
    return false;
  });
}

/**
 * Whether everybody still has a way out once `next` is on its way too. A blow
 * alone always may: whoever has a wall at their back can still dodge or parry.
 */
export function leavesWayOut(
  ctx: View,
  next: Threat,
  coming: readonly Threat[],
  react: number,
): boolean {
  if (coming.length === 0) return true;
  const all = [...coming, next];
  return characters(ctx.s).every((c) => {
    const { pos } = bodyOf(ctx.s, c.id);
    const near = all.filter((t) => distance(t.at ?? t.from.pos, pos) < NEAR);
    // Nothing that concerns them comes together.
    if (near.length < 2 || !near.includes(next)) return true;
    if (!near.some((t) => catches(ctx, t, pos))) return true;
    return canGetAway(ctx, c, near, react);
  });
}
/** Farther off than this no blow falls on anybody, however long. */
const NEAR = 11;

/** The share of the floor round a place that is ground monsters have spoilt. */
export function spoiltAround({ s }: View, p: Vec): number {
  const bad = s.grounds.filter((g) => g.team === "monsters");
  if (bad.length === 0) return 0;
  const floor = [0.8, 1.6, 2.4, 3.2]
    .flatMap((far) => WAYS.map((dir) => add(p, scale(dir, far))))
    .filter((spot) => !wallBetween(s.arena, p, spot));
  const spoilt = floor.filter((spot) => bad.some((g) => distance(g.at, spot) <= g.radius));
  return floor.length === 0 ? 0 : spoilt.length / floor.length;
}
