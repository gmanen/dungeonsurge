/**
 * Ways through the town, round walls and houses. What stands in the way is
 * `clear`'s business alone: a place is free when it leaves one where one is.
 * That is asked once for every square of the town, a little in every frame,
 * and kept: a tap then only reads it.
 */
import type { Town } from "@dungeonsurge/content";
import { clear, type Spot } from "./walk.ts";

/** How far `clear` may push somebody aside on a line that still counts as open: they slide past. */
const SLIDE = 0.25;
/** Places on a line are tried this far apart. Every wall is thicker, with the room a body needs. */
const STEP = 0.25;
/** How wide a piece of the town is, and how far from its middle a thing may still be in the way: more than any does. */
const PIECE = 12;
const REACH = 12;

const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pushed = (town: Town, built: ReadonlySet<string>, at: Spot): number =>
  apart(clear(town, built, at), at);

/**
 * Whether one gets from one place to the other in a straight line.
 * With `ground`, what it knows to be free is not asked again.
 */
export function openLine(
  town: Town,
  built: ReadonlySet<string>,
  from: Spot,
  to: Spot,
  ground?: Ground,
): boolean {
  const steps = Math.ceil(apart(from, to) / STEP);
  for (let i = 1; i < steps; i++) {
    const at: Spot = [
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    ];
    if (ground?.freeAt(at)) continue;
    if ((ground ? ground.pushed(at) : pushed(town, built, at)) > SLIDE) return false;
  }
  return true;
}

/** Squares of 1 to a side, by their middles: which are free, and which hang together. */
export class Ground {
  readonly town: Town;
  readonly built: ReadonlySet<string>;
  private readonly left: number;
  private readonly near: number;
  readonly wide: number;
  private readonly deep: number;
  /** 0: something stands there; else the number of the area it belongs to, once `ready`. */
  private readonly areas: Uint16Array;
  private asked = 0;
  ready = false;
  /** The town in pieces, each with only what may stand in the way there. */
  private readonly pieces = new Map<number, Town>();

  constructor(town: Town, built: ReadonlySet<string>) {
    [this.town, this.built] = [town, built];
    const { edge, entrance } = town;
    const [x, y] = entrance.at;
    // A round edge is a half circle before the entrance.
    const [left, right, near, far] =
      "round" in edge
        ? [
            Math.min(x - edge.round, ...(edge.beyond ?? []).map(([u, , wide]) => u - wide)),
            Math.max(x + edge.round, ...(edge.beyond ?? []).map(([u, , wide]) => u + wide)),
            Math.min(y - edge.round, ...(edge.beyond ?? []).map(([, v, wide]) => v - wide)),
            y,
          ]
        : [-edge.side, edge.side, edge.near, edge.far];
    [this.left, this.near] = [Math.floor(left), Math.floor(near)];
    this.wide = Math.ceil(right) - this.left + 1;
    this.deep = Math.ceil(far) - this.near + 1;
    this.areas = new Uint16Array(this.wide * this.deep);
  }

  /** The town as far as it matters to somebody who stands here. */
  private around([x, y]: Spot): Town {
    const [i, j] = [Math.floor(x / PIECE), Math.floor(y / PIECE)];
    const key = i * 1000 + j;
    let piece = this.pieces.get(key);
    if (!piece) {
      const reach = PIECE / 2 + REACH;
      const [mx, my] = [(i + 0.5) * PIECE, (j + 0.5) * PIECE];
      const near = ({ at }: { at: readonly [number, number] }): boolean =>
        Math.abs(at[0] - mx) < reach && Math.abs(at[1] - my) < reach;
      const { town } = this;
      piece = {
        ...town,
        buildings: town.buildings.filter(near),
        stalls: town.stalls.filter(near),
        background: town.background.filter(near),
        props: town.props.filter(near),
      };
      this.pieces.set(key, piece);
    }
    return piece;
  }
  /** How far `clear` pushes somebody here. */
  pushed(at: Spot): number {
    return pushed(this.around(at), this.built, at);
  }

  /** Goes on asking for so many milliseconds. True once all is known. */
  work(milliseconds = Infinity): boolean {
    if (this.ready) return true;
    const until = performance.now() + milliseconds;
    while (this.asked < this.areas.length) {
      const at = this.middle(this.asked);
      this.areas[this.asked++] = this.pushed(at) < 0.05 ? 1 : 0;
      if (this.asked % 32 === 0 && performance.now() > until) return false;
    }
    this.number();
    return (this.ready = true);
  }

  /** Gives every area its number. */
  private number(): void {
    const { areas } = this;
    const NEW = 0xffff;
    for (let i = 0; i < areas.length; i++) if (areas[i]) areas[i] = NEW;
    let area = 0;
    for (let i = 0; i < areas.length; i++) {
      if (areas[i] !== NEW) continue;
      areas[i] = ++area;
      const open = [i];
      for (let square = open.pop(); square !== undefined; square = open.pop())
        this.beside(square, (next) => {
          if (areas[next] !== NEW) return;
          areas[next] = area;
          open.push(next);
        });
    }
  }

  get squares(): number {
    return this.areas.length;
  }
  middle(square: number): Spot {
    return [this.left + (square % this.wide), this.near + Math.floor(square / this.wide)];
  }
  area(square: number): number {
    return this.areas[square]!;
  }
  /** Whether the square this place lies in is known to be free. */
  freeAt([x, y]: Spot): boolean {
    const [i, j] = [Math.round(x) - this.left, Math.round(y) - this.near];
    return (
      this.ready &&
      i >= 0 &&
      j >= 0 &&
      i < this.wide &&
      j < this.deep &&
      this.areas[j * this.wide + i]! > 0
    );
  }

  /** The free squares one gets to from here in one step. Not between two that touch at their corners. */
  beside(square: number, visit: (next: number, far: number) => void): void {
    const { areas, wide, deep } = this;
    const [i, j] = [square % wide, Math.floor(square / wide)];
    const [west, east] = [i > 0 && areas[square - 1]! > 0, i + 1 < wide && areas[square + 1]! > 0];
    if (west) visit(square - 1, 1);
    if (east) visit(square + 1, 1);
    for (const [there, by] of [
      [j > 0, -wide],
      [j + 1 < deep, wide],
    ] as const) {
      if (!there) continue;
      const straight = areas[square + by]! > 0;
      if (straight) visit(square + by, 1);
      if (i > 0 && (straight || west) && areas[square + by - 1]) visit(square + by - 1, Math.SQRT2);
      if (i + 1 < wide && (straight || east) && areas[square + by + 1])
        visit(square + by + 1, Math.SQRT2);
    }
  }

  /** The nearest free square one gets to from a place in a straight line, of one area or of any; -1: none. */
  from(at: Spot, area = 0): number {
    const near: { square: number; far: number }[] = [];
    const [ci, cj] = [Math.round(at[0]) - this.left, Math.round(at[1]) - this.near];
    for (let j = Math.max(0, cj - 2); j <= Math.min(this.deep - 1, cj + 2); j++)
      for (let i = Math.max(0, ci - 2); i <= Math.min(this.wide - 1, ci + 2); i++) {
        const square = j * this.wide + i;
        const its = this.areas[square]!;
        if (its && (!area || its === area))
          near.push({ square, far: apart(this.middle(square), at) });
      }
    near.sort((a, b) => a.far - b.far);
    return (
      near.find(({ square }) => openLine(this.town, this.built, at, this.middle(square), this))
        ?.square ?? -1
    );
  }

  /** The square of an area that is nearest to a place. */
  nearest(at: Spot, area: number): number {
    let [best, least] = [-1, Infinity];
    for (let square = 0; square < this.areas.length; square++) {
      if (this.areas[square] !== area) continue;
      const far = apart(this.middle(square), at);
      if (far < least) [best, least] = [square, far];
    }
    return best;
  }
}

/** Never longer than the way from one square to another: straight and slanting steps. */
const atLeast = (dx: number, dy: number): number => {
  const [x, y] = [Math.abs(dx), Math.abs(dy)];
  return Math.max(x, y) + (Math.SQRT2 - 1) * Math.min(x, y);
};

/** The squares from one to another of the same area, both with them. */
function squaresBetween(ground: Ground, start: number, end: number): number[] {
  const { wide } = ground;
  const [ei, ej] = [end % wide, Math.floor(end / wide)];
  const walked = new Float64Array(ground.squares).fill(Infinity);
  const before = new Int32Array(ground.squares).fill(-1);
  const done = new Uint8Array(ground.squares);
  // A heap of squares, the most promising first.
  const heap: number[] = [];
  const hopes: number[] = [];
  const push = (square: number, hope: number): void => {
    let n = heap.length;
    while (n > 0) {
      const up = (n - 1) >> 1;
      if (hopes[up]! <= hope) break;
      [heap[n], hopes[n]] = [heap[up]!, hopes[up]!];
      n = up;
    }
    [heap[n], hopes[n]] = [square, hope];
  };
  const pop = (): number => {
    const first = heap[0]!;
    const [square, hope] = [heap.pop()!, hopes.pop()!];
    const many = heap.length;
    if (many === 0) return first;
    let n = 0;
    for (;;) {
      let next = 2 * n + 1;
      if (next + 1 < many && hopes[next + 1]! < hopes[next]!) next++;
      if (next >= many || hopes[next]! >= hope) break;
      [heap[n], hopes[n]] = [heap[next]!, hopes[next]!];
      n = next;
    }
    [heap[n], hopes[n]] = [square, hope];
    return first;
  };
  walked[start] = 0;
  push(start, 0);
  while (heap.length > 0) {
    const square = pop();
    if (square === end) break;
    if (done[square]) continue;
    done[square] = 1;
    const far = walked[square]!;
    ground.beside(square, (next, step) => {
      if (far + step >= walked[next]!) return;
      walked[next] = far + step;
      before[next] = square;
      push(next, far + step + atLeast((next % wide) - ei, Math.floor(next / wide) - ej));
    });
  }
  const way: number[] = [];
  for (let square = end; square >= 0; square = before[square]!) way.push(square);
  return way.reverse();
}

/**
 * The places to walk to, one after the other, to get to `goal`; the last is the goal.
 * Where no way leads there: to the nearest place one gets to.
 */
export function route(ground: Ground, from: Spot, goal: Spot): Spot[] {
  ground.work();
  const open = (a: Spot, b: Spot): boolean => openLine(ground.town, ground.built, a, b, ground);
  if (open(from, goal)) return [goal];
  const start = ground.from(from);
  if (start < 0) return [goal];
  const area = ground.area(start);
  let end = ground.from(goal, area);
  const there = end >= 0;
  if (!there) end = ground.nearest(goal, area);
  const places = squaresBetween(ground, start, end).map((square) => ground.middle(square));
  if (there) places.push(goal);

  // Straight on wherever nothing stands between.
  const way: Spot[] = [];
  let here = from;
  for (let i = 0; i < places.length;) {
    let far = i;
    while (far + 1 < places.length && open(here, places[far + 1]!)) far++;
    here = places[far]!;
    way.push(here);
    i = far + 1;
  }
  return way;
}
