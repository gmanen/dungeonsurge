/**
 * The ground a blow will strike, as seen from where it starts: for drawing
 * it. Whoever stands with their middle in it when the blow lands is hit; the
 * rules themselves ask `reaches` and `wallBetween`, and so does this.
 */
import type { Content, Move } from "@dungeonsurge/content";
import { isOpen } from "../grid.ts";
import { hex, hexNeighbors } from "../hex.ts";
import { add, distance, fromAngle, hexToWorld, scale, worldToHex, type Vec } from "../space.ts";
import { arenaGrid, standable } from "./arena.ts";
import { reaches, reachOf, shotAngles } from "./reach.ts";
import type { Arena } from "./types.ts";

export interface DangerRay {
  angle: number;
  /** How far the blow would reach this way were there no walls. */
  limit: number;
  /** How far it does reach. Less than `limit` where a wall is in the way. */
  reach: number;
  /**
   * Where to draw its edge: at `reach`, but along a wall just before it, in
   * one smooth line where the wall's hexes go in and out. Nobody fits between.
   */
  edge: number;
}

export interface Danger {
  from: Vec;
  /** All round, by angle. */
  rays: DangerRay[];
  /** Where cover begins: beside these lines, whoever stands behind a corner is safe. */
  covers: Array<[Vec, Vec]>;
}

/** A line of sight shorter than this through a wall's corner may still count as open. */
const GRAZE = 0.2;
const TINY = 1e-3;
const FULL = Math.PI * 2;

/** The distances along a ray at which it goes into a hex and comes out, if it does. */
function through(from: Vec, dir: Vec, middle: Vec): [number, number] | null {
  let [t0, t1] = [0, Infinity];
  for (let k = 0; k < 3; k++) {
    const n = fromAngle((k * Math.PI) / 3);
    const off = (middle.x - from.x) * n.x + (middle.y - from.y) * n.y;
    const speed = dir.x * n.x + dir.y * n.y;
    if (Math.abs(speed) < 1e-9) {
      if (Math.abs(off) > 0.5) return null;
      continue;
    }
    const [a, b] = [(off - 0.5) / speed, (off + 0.5) / speed];
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t1 > t0 ? [t0, t1] : null;
}

/** The middles of the walls within `far` of a point. */
function wallsWithin(arena: Arena, from: Vec, far: number): Vec[] {
  const grid = arenaGrid(arena);
  const here = worldToHex(from);
  const n = Math.ceil(far / 0.866) + 1;
  const out: Vec[] = [];
  for (let q = -n; q <= n; q++)
    for (let r = Math.max(-n, -n - q); r <= Math.min(n, n - q); r++) {
      const h = hex(here.q + q, here.r + r);
      if (!isOpen(grid, h)) out.push(hexToWorld(h));
    }
  return out;
}

/** How far before the line through its walls' middles an edge is drawn. */
const FOOT = 0.52;

/** Rows of walls as lines between neighbours' middles, a lone one as a point. */
function wallLines(arena: Arena, walls: readonly Vec[]): Array<[Vec, Vec]> {
  const grid = arenaGrid(arena);
  const seen = walls.filter((w) => hexNeighbors(worldToHex(w)).some((h) => isOpen(grid, h)));
  return seen.flatMap((a, i): Array<[Vec, Vec]> => [
    [a, a],
    ...seen
      .slice(i + 1)
      .filter((b) => distance(a, b) < 1.01)
      .map((b): [Vec, Vec] => [a, b]),
  ]);
}

/** The distances along a ray at which it comes within `FOOT` of a line and leaves it again, if it does. */
function footSpan(from: Vec, dir: Vec, [a, b]: [Vec, Vec]): [number, number] | null {
  let [start, end] = [Infinity, -Infinity];
  const meet = (t0: number, t1: number): void => {
    start = Math.min(start, t0);
    end = Math.max(end, t1);
  };
  // Round either end.
  for (const c of [a, b]) {
    const [x, y] = [c.x - from.x, c.y - from.y];
    const along = x * dir.x + y * dir.y;
    const off = x * dir.y - y * dir.x;
    if (Math.abs(off) >= FOOT) continue;
    const half = Math.sqrt(FOOT * FOOT - off * off);
    meet(along - half, along + half);
  }
  // And along its sides.
  const long = distance(a, b);
  if (long > 1e-6) {
    const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
    const off = (from.x - a.x) * -uy + (from.y - a.y) * ux;
    const speed = dir.x * -uy + dir.y * ux;
    if (Math.abs(speed) > 1e-9)
      for (const side of [-FOOT, FOOT]) {
        const t = (side - off) / speed;
        const s = (from.x + dir.x * t - a.x) * ux + (from.y + dir.y * t - a.y) * uy;
        if (s >= 0 && s <= long) meet(t, t);
      }
  }
  return end > 0 && start < Infinity ? [Math.max(0, start), end] : null;
}

/**
 * Where a ray that ends at `reach` is drawn to end: before the foot of the wall
 * it ends at. A wall it only brushed past on its way does not count, for behind
 * that one people are struck.
 */
function edgeBefore(from: Vec, dir: Vec, lines: ReadonlyArray<[Vec, Vec]>, reach: number): number {
  const spans = lines.flatMap((line) => {
    const span = footSpan(from, dir, line);
    return span ? [span] : [];
  });
  let edge = reach;
  for (;;) {
    // From one stretch of the wall to the next, back to where the ray came to it.
    const back = spans.reduce((d, [t0, t1]) => (t1 >= edge - TINY ? Math.min(d, t0) : d), edge);
    if (back >= edge) return edge;
    edge = back;
  }
}

const SECTORS = 48;

/** Sorts things by the sectors they show in, seen from a point: a ray need only look at those of its own. */
function bySector<T>(things: readonly T[], from: Vec, wide: number, ends: (t: T) => Vec[]): T[][] {
  const sectors: T[][] = Array.from({ length: SECTORS }, () => []);
  for (const thing of things) {
    const seen = new Set<number>();
    for (const p of ends(thing)) {
      const d = distance(from, p);
      const half = d <= wide ? Math.PI : Math.asin(wide / d);
      const middle = Math.atan2(p.y - from.y, p.x - from.x);
      const first = Math.floor(((middle - half) / FULL) * SECTORS);
      const last = Math.floor(((middle + half) / FULL) * SECTORS);
      for (let k = first; k <= last; k++) seen.add(((k % SECTORS) + SECTORS) % SECTORS);
    }
    for (const k of seen) sectors[k]!.push(thing);
  }
  return sectors;
}

/** The first distance at which a wall is in the way for certain. */
function wallAhead(walls: readonly Vec[], from: Vec, angle: number, far: number): number {
  const dir = fromAngle(angle);
  const spans = walls
    .flatMap((w) => {
      const span = through(from, dir, w);
      return span && span[0] < far ? [span] : [];
    })
    .sort((a, b) => a[0] - b[0]);
  let [start, end] = [Infinity, -Infinity];
  for (const [a, b] of spans) {
    if (a > end + 1e-6) start = a;
    end = Math.max(end, b);
    if (end - start >= GRAZE) return start;
  }
  return Infinity;
}

/**
 * The ground `move` strikes when done at `body`, or at `at` for a blow that
 * falls on a spot. Null for one that is meant for somebody, wherever they are.
 */
export function dangerOf(
  content: Content,
  arena: Arena,
  move: Move,
  body: { pos: Vec; angle: number },
  at?: Vec,
): Danger | null {
  const { shape } = move;
  // A wall is raised by the player alone: nobody has to be warned of it.
  if (shape.type === "single" || shape.type === "wall") return null;
  const { bodyRadius } = content.combat;
  const from = shape.type === "spot" ? (at ?? body.pos) : body.pos;
  // A rush catches whoever its body touches; the rest reach for half a body.
  const struck: Move =
    shape.type === "dash"
      ? {
          ...move,
          shape: { ...shape, length: shape.length + 0.4, width: shape.width + bodyRadius },
        }
      : move;
  const most = (shape.type === "spot" ? shape.radius : reachOf(struck)) + bodyRadius;
  const half = bodyRadius / 2;

  const ways = shotAngles(move, body.angle);
  // The back of a narrow blow is a small round end: a few rays do.
  const narrow = shape.type === "line" || shape.type === "dash";
  const all = narrow ? 32 : 96;
  const angles = Array.from({ length: all }, (_, i) => body.angle + (i / all) * FULL);
  if (shape.type === "arc" || shape.type === "line" || shape.type === "dash") {
    // Its two sides, closely.
    const side = shape.type === "arc" ? (shape.degrees * Math.PI) / 360 : 0;
    const wide =
      struck.shape.type === "line" || struck.shape.type === "dash"
        ? struck.shape.width / 2 + half
        : half;
    for (const way of ways) {
      for (let i = 0; i <= 30; i++) {
        const turn = Math.atan2(wide, most * (i / 30) ** 1.5);
        if (side + turn < Math.PI) angles.push(way + side + turn, way - side - turn);
      }
      for (const turn of [0.25, 0.5, 0.75])
        angles.push(way + turn * Math.atan2(wide, most), way - turn * Math.atan2(wide, most));
    }
  }
  // A narrow blow meets only the walls beside its way.
  const dirs = ways.map(fromAngle);
  const reached =
    struck.shape.type === "line" || struck.shape.type === "dash"
      ? struck.shape.width / 2 + half
      : Infinity;
  const beside = reached + 0.8;
  const walls = wallsWithin(arena, from, most).filter((w) => {
    const [x, y] = [w.x - from.x, w.y - from.y];
    return dirs.some(
      (way) => Math.abs(x * way.y - y * way.x) < beside && x * way.x + y * way.y > -beside,
    );
  });
  for (const w of walls)
    for (let k = 0; k < 6; k++) {
      const [x, y] = [
        w.x + Math.cos(((k + 0.5) * Math.PI) / 3) * 0.57735 - from.x,
        w.y + Math.sin(((k + 0.5) * Math.PI) / 3) * 0.57735 - from.y,
      ];
      const d = Math.hypot(x, y);
      if (d > most || d < 0.05) continue;
      // Corners the blow does not come near shape nothing.
      if (dirs.every((way) => Math.abs(x * way.y - y * way.x) > reached + 0.15)) continue;
      // Just beside the corner, and where a line through it is long enough to count.
      const a = Math.atan2(y, x);
      for (const off of [0, 0.06, 0.12]) angles.push(a - off / d - TINY, a + off / d + TINY);
    }

  const limitAt = (angle: number): number => {
    const dir = fromAngle(angle);
    const hits = (d: number) => reaches(content, struck, body, add(from, scale(dir, d)), from);
    let [near, far] = [0, most + 0.01];
    for (let i = 0; i < 14; i++) {
      const d = (near + far) / 2;
      if (hits(d)) near = d;
      else far = d;
    }
    return near;
  };
  // The same all round for a circle, wherever it falls.
  const round = shape.type === "circle" || shape.type === "spot" ? limitAt(0) : null;
  const near = bySector(walls, from, 0.6, (w) => [w]);
  // Its middle too: two circles this wide cover all of a line between neighbours.
  const lines = bySector(wallLines(arena, walls), from, 0.75, ([a, b]) => [a, b]);
  const rays = angles
    .map((a) => ((a % FULL) + FULL) % FULL)
    .sort((a, b) => a - b)
    .filter((a, i, all) => i === 0 || a - (all[i - 1] as number) > 4e-4)
    .map((angle) => {
      const limit = round ?? limitAt(angle);
      const sector = Math.min(SECTORS - 1, Math.floor((angle / FULL) * SECTORS));
      const reach = Math.min(limit, wallAhead(near[sector]!, from, angle, limit));
      const dir = fromAngle(angle);
      const edge = edgeBefore(from, dir, lines[sector]!, reach);
      return { angle, limit, reach, edge };
    });

  // Cover starts where the way is open on one side of a line and shut on the other.
  const covers: Danger["covers"] = [];
  const canStand = (p: Vec): boolean => {
    if (!isOpen(arenaGrid(arena), worldToHex(p))) return false;
    const s = standable(arena, p, bodyRadius);
    return Math.hypot(s.x - p.x, s.y - p.y) < 0.02;
  };
  rays.forEach((a, i) => {
    const b = rays[(i + 1) % rays.length] as DangerRay;
    const [short, long] = a.reach < b.reach ? [a, b] : [b, a];
    if (short.reach >= short.limit || long.reach - short.reach < 0.3) return;
    const dir = fromAngle(long.angle);
    let start: number | null = null;
    // Only where somebody could stand: beside a wall there is no cover to show.
    for (let d = short.reach; ; d += 0.1) {
      const on = d < long.reach && canStand(add(from, scale(dir, d)));
      if (on) start ??= d;
      else if (start !== null) {
        const end = Math.min(d, long.reach);
        if (end - start > 0.3)
          covers.push([add(from, scale(dir, start)), add(from, scale(dir, end))]);
        start = null;
      }
      if (d >= long.reach) break;
    }
  });
  return { from, rays, covers };
}

/** Whether a point lies inside the edge drawn for a blow. Nobody outside it is struck; inside, a corner may just cover them. */
export function inDanger(danger: Danger, p: Vec): boolean {
  const [x, y] = [p.x - danger.from.x, p.y - danger.from.y];
  const angle = (Math.atan2(y, x) + FULL) % FULL;
  const { rays } = danger;
  let i = rays.findIndex((r) => r.angle > angle);
  if (i < 0) i = 0;
  const b = rays[i] as DangerRay;
  const a = rays[(i + rays.length - 1) % rays.length] as DangerRay;
  // Inside the triangle between the two rays around it.
  const [ax, ay] = [Math.cos(a.angle) * a.edge, Math.sin(a.angle) * a.edge];
  const [bx, by] = [Math.cos(b.angle) * b.edge, Math.sin(b.angle) * b.edge];
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
}
