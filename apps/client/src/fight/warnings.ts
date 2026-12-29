/**
 * Where a blow will land, drawn on the floor before it does. The edge says
 * where the danger ends: whoever has their feet inside it is struck. A second
 * line grows out to meet it; when they meet, the blow lands.
 */
import type { Content, Move } from "@dungeonsurge/content";
import {
  dangerOf,
  shotAngles,
  type Arena,
  type Danger,
  type DangerRay,
  type UnitId,
} from "@dungeonsurge/core";
import type { Point } from "../layout.ts";
import { UNIT } from "../scene/iso.ts";
import type { GroundPen } from "../scene/pen.ts";
import { scatter } from "../scene/shapes.ts";
import type { Placed } from "./renderer.ts";

/** The edge's width, in world pixels: of a small blow, and of a big one. */
const EDGE = [3.8, 6] as const;
/** The width of the ring of a move that harms nobody. */
const HELP = 2.5;
const SHADE = 0x1a0806;
/** The whole inside lights up this long before the blow lands (seconds). */
const LAST = 0.25;

export interface Warning {
  content: Content;
  arena: Arena;
  move: Move;
  at: Placed;
  /** Where or on whom it falls, if not around whoever does it. */
  spot: Point | null;
  /** 0 to 1: how soon it lands. */
  t: number;
  /** Seconds until it does, and from start to end. */
  left: number;
  whole: number;
  color: number;
  hostile: boolean;
  /** A monster's move for its own side: no danger to anybody. */
  help: boolean;
  big: boolean;
}

/** Between 0.75 and 1.25, changing slowly along `d` (world units), as a hand presses more or less. */
function press(d: number, salt: number): number {
  const i = Math.floor(d);
  const f = d - i;
  const k = f * f * (3 - 2 * f);
  return 0.75 + (scatter(i, salt, 71) * (1 - k) + scatter(i + 1, salt, 71) * k) * 0.5;
}

/** A dash of the growing line and the gap after it (hexes). */
const DASH = 0.5;
/** How far a drawn edge may stray from the real one (hexes): a fifth of a pixel or so. */
const STRAY = 0.004;

/** Leaves out the rays whose ends lie on a line between those kept: the shape stays, with far fewer corners. */
function fewer(rays: readonly DangerRay[]): DangerRay[] {
  const ends = rays.map((r) => {
    const [c, s] = [Math.cos(r.angle), Math.sin(r.angle)];
    return [c * r.edge, s * r.edge, c * r.limit, s * r.limit] as const;
  });
  /** Whether ray `r` ends on the lines from the ends of `a` to those of `b`: its edge's (0) or its limit's (2). */
  const straight = (a: number, b: number, r: number, k: 0 | 2): boolean => {
    const [first, last, mid] = [ends[a]!, ends[b]!, ends[r]!];
    const [dx, dy] = [last[k] - first[k], last[k + 1]! - first[k + 1]!];
    const [x, y] = [mid[k] - first[k], mid[k + 1]! - first[k + 1]!];
    const long = Math.hypot(dx, dy);
    if (long < 1e-6) return Math.hypot(x, y) < STRAY;
    return Math.abs(x * dy - y * dx) < STRAY * long;
  };
  const passes = (a: number, b: number): boolean => {
    if (rays[b]!.angle - rays[a]!.angle >= 0.5) return false;
    // The last ones first: where a line begins to bend, they stray most.
    for (let r = b - 1; r > a; r--)
      if (!straight(a, b, r, 0) || !straight(a, b, r, 2)) return false;
    return true;
  };
  const kept: DangerRay[] = [];
  for (let i = 0; i < rays.length;) {
    kept.push(rays[i]!);
    let j = i + 1;
    while (j + 1 < rays.length && passes(i, j + 1)) j++;
    i = j;
  }
  return kept;
}

type Pair = readonly [number, number];

/** A straight piece of an edge, with the way inwards; `joined` when it goes on from the one before. */
interface Piece {
  a: Pair;
  b: Pair;
  long: number;
  n: Pair;
  joined: boolean;
}

/** The way inwards at a corner between two pieces, so long that both keep their width; very sharp ones are cut. */
function corner(n: Pair, m: Pair): Pair {
  const [x, y] = [n[0] + m[0], n[1] + m[1]];
  const k = 1 / Math.max(0.7, (x * x + y * y) / 2);
  return [x * k, y * k];
}

export function createWarnings(pen: GroundPen) {
  /** The ground of each blow, worked out again only when it changes: a monster turns with its target for a while. */
  const known = new Map<UnitId, { key: string; danger: Danger | null; used: boolean }>();

  function groundOf(id: UnitId, w: Warning): Danger | null {
    const world = (p: Point) => ({ x: p.x / UNIT, y: p.y / UNIT });
    const falls = w.move.shape.type === "spot" ? w.spot : null;
    // One that strikes all round, or falls on a spot, is the same however its user turns.
    const round = w.move.shape.type === "circle" || w.move.shape.type === "spot";
    const key = [w.move.id, w.at.x, w.at.y, round ? 0 : w.at.angle, falls?.x, falls?.y]
      .map((v) => (typeof v === "number" ? v.toFixed(2) : v))
      .join();
    let entry = known.get(id);
    if (entry?.key !== key) {
      const body = { pos: world(w.at), angle: w.at.angle };
      const found = dangerOf(w.content, w.arena, w.move, body, falls ? world(falls) : undefined);
      const danger = found && { ...found, rays: fewer(found.rays) };
      known.set(id, (entry = { key, danger, used: true }));
    }
    entry.used = true;
    return entry.danger;
  }

  /** What a monster does for its own side strikes nobody: one thin ring that spreads, up to the walls. */
  function drawHelp(danger: Danger | null, w: Warning): void {
    const ink = { color: w.color, alpha: 0.85 * Math.min(1, (1 - w.t) * 4) };
    if (!danger) return pen.ring(w.at, (0.4 + 0.8 * w.t) * UNIT, HELP, ink);
    const { rays, from } = danger;
    rays.forEach((a, i) => {
      const b = rays[(i + 1) % rays.length]!;
      const [da, db] = [a.limit * w.t, b.limit * w.t];
      if (da > a.edge || db > b.edge) return;
      const at = (angle: number, d: number) => ({
        x: (from.x + Math.cos(angle) * d) * UNIT,
        y: (from.y + Math.sin(angle) * d) * UNIT,
      });
      pen.line(at(a.angle, da), at(b.angle, db), HELP, ink);
    });
  }

  function drawGround(danger: Danger, w: Warning): void {
    const { rays } = danger;
    const { color } = w;
    const from = { x: danger.from.x * UNIT, y: danger.from.y * UNIT };
    const dirs = rays.map((r) => [Math.cos(r.angle), Math.sin(r.angle)] as const);
    const p = (i: number, d: number): [number, number] => {
      const [x, y] = dirs[i]!;
      return [from.x + x * d * UNIT, from.y + y * d * UNIT];
    };
    const sides = rays.map((r, i) => [i, (i + 1) % rays.length] as const);
    const width = EDGE[w.big ? 1 : 0] * (w.hostile ? 1 : 0.5);

    if (w.hostile) {
      const last = Math.min(LAST, w.whole * 0.3);
      const alpha = w.left < last ? 0.4 : w.big ? 0.12 : 0.09;
      for (const [i, j] of sides)
        pen.fill([from.x, from.y, ...p(i, rays[i]!.edge), ...p(j, rays[j]!.edge)], {
          color,
          alpha,
        });
      strokes(danger, w);
    }

    // The line that grows: the shape itself, small at first. Broken and thin, so that nobody
    // takes it for the edge; what it has passed is a little redder.
    const thin = (width * 0.55) / UNIT;
    let run = 0;
    for (const [i, j] of sides) {
      const [a, b] = [rays[i]!, rays[j]!];
      const [da, db] = [a.limit * w.t, b.limit * w.t];
      if (w.hostile)
        pen.fill([from.x, from.y, ...p(i, Math.min(da, a.edge)), ...p(j, Math.min(db, b.edge))], {
          color,
          alpha: 0.07,
        });
      const [pa, pb] = [p(i, da), p(j, db)];
      const long = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) / UNIT;
      const start = run;
      run += long;
      if (da > a.edge || db > b.edge || long < 1e-4) continue;
      const [ia, ib] = [p(i, Math.max(0, da - thin)), p(j, Math.max(0, db - thin))];
      const mix = (u: [number, number], v: [number, number], k: number) => [
        u[0] + (v[0] - u[0]) * k,
        u[1] + (v[1] - u[1]) * k,
      ];
      for (let d = Math.floor(start / DASH) * DASH; d < run; d += DASH) {
        const k0 = Math.max(0, (d - start) / long);
        const k1 = Math.min(1, (d + DASH * 0.6 - start) / long);
        if (k1 <= k0) continue;
        pen.fill([...mix(pa, pb, k0), ...mix(pa, pb, k1), ...mix(ia, ib, k1), ...mix(ia, ib, k0)], {
          color,
          alpha: 0.7,
        });
      }
    }

    // The edge, its outer side exactly where the danger ends, or at the foot of the wall.
    const pieces: Piece[] = [];
    let joined = false;
    for (const [i, j] of sides) {
      const [ra, rb] = [rays[i]!, rays[j]!];
      const [a, b] = [p(i, ra.edge), p(j, rb.edge)];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.01) continue;
      // A leap from a corner to what lies behind it is cover, drawn below.
      if (Math.abs(rb.angle - ra.angle) < 0.004 && Math.abs(ra.edge - rb.edge) > 0.3) {
        joined = false;
        continue;
      }
      pieces.push({ a, b, long, n: [-(b[1] - a[1]) / long, (b[0] - a[0]) / long], joined });
      joined = true;
    }
    if (joined && pieces[0]) pieces[0].joined = true;
    run = 0;
    const edge = pieces.map((piece, i) => {
      const before = piece.joined ? pieces.at(i - 1)! : piece;
      const after = pieces[(i + 1) % pieces.length]!;
      const start = run;
      run += piece.long / UNIT;
      return {
        ...piece,
        // Neighbours share their corners, inside and out.
        ma: corner(before.n, piece.n),
        mb: corner(piece.n, after.joined ? after.n : piece.n),
        wa: width * press(start * 1.6, 1),
        wb: width * press((i + 1 === pieces.length && after.joined ? 0 : run) * 1.6, 1),
      };
    });
    /** A band along the edge, from `from` to `to` of its width inwards, and as much again as `more`. */
    const band = (
      from: number,
      to: number,
      more: number,
      ink: { color: number; alpha: number },
    ) => {
      for (const { a, b, ma, mb, wa, wb } of edge) {
        const [a0, a1] = [wa * from, wa * to + more];
        const [b0, b1] = [wb * from, wb * to + more];
        pen.fill(
          [
            ...[a[0] + ma[0] * a0, a[1] + ma[1] * a0, b[0] + mb[0] * b0, b[1] + mb[1] * b0],
            ...[b[0] + mb[0] * b1, b[1] + mb[1] * b1, a[0] + ma[0] * a1, a[1] + ma[1] * a1],
          ],
          ink,
        );
      }
    };
    // A dark line on either side, to tell it from a floor lit as brightly.
    band(0, 0, -width * 0.3, { color: SHADE, alpha: 0.6 });
    band(1, 1, width * 0.4, { color: SHADE, alpha: 0.6 });
    band(0, 1, 0, { color, alpha: 0.95 });
    for (const [a, b] of danger.covers) {
      const [start, end] = [
        { x: a.x * UNIT, y: a.y * UNIT },
        { x: b.x * UNIT, y: b.y * UNIT },
      ];
      pen.line(start, end, width * 1.4, { color: SHADE, alpha: 0.6 });
      pen.line(start, end, width * 0.7, { color, alpha: 0.95 });
    }
  }

  /** A few broad strokes away from whoever strikes: which way the blow goes. */
  function strokes(danger: Danger, w: Warning): void {
    const { rays, from } = danger;
    const far = Math.max(...rays.map((r) => r.limit));
    if (far < 1.2) return;
    const narrow = w.move.shape.type === "line" || w.move.shape.type === "dash";
    const ways = shotAngles(w.move, w.at.angle);
    const count = narrow ? ways.length : Math.round(far * 1.6);
    for (let n = 0; n < count; n++) {
      const angle = narrow ? ways[n]! : ((n + 0.2 + scatter(n, 72) * 0.6) / count) * Math.PI * 2;
      const turn = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const ray = rays.find((r) => r.angle >= turn) ?? rays[0]!;
      if (ray.limit < far * 0.8) continue;
      const start = far * (0.3 + scatter(n, 73) * 0.2);
      const end = Math.min(far * (0.72 + scatter(n, 74) * 0.16), ray.edge - 0.15);
      if (end - start < 0.4) continue;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const wide = (0.09 + scatter(n, 75) * 0.07) * Math.min(1.4, far / 3);
      const at = (d: number, side: number) => [
        (from.x + c * d - s * side) * UNIT,
        (from.y + s * d + c * side) * UNIT,
      ];
      // Thin where it starts, broad, and lifted off to a point.
      const belly = start + (end - start) * 0.7;
      pen.fill([...at(start, 0), ...at(belly, wide), ...at(end, wide * 0.4), ...at(belly, -wide)], {
        color: w.color,
        alpha: 0.13,
      });
    }
  }

  return {
    draw(id: UnitId, w: Warning): void {
      const danger = groundOf(id, w);
      if (w.help) drawHelp(danger, w);
      else if (danger) drawGround(danger, w);
      // Meant for one, wherever they go: a ring closing on them.
      else if (w.spot)
        pen.ring(w.spot, (0.5 + 0.5 * (1 - w.t)) * UNIT, EDGE[0], { color: w.color, alpha: 0.95 });
    },
    /** Call once all of a frame's warnings are drawn: forgets those that are over. */
    sweep(): void {
      for (const [id, entry] of known) {
        if (!entry.used) known.delete(id);
        entry.used = false;
      }
    },
  };
}
