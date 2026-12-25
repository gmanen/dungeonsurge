/**
 * Ways through the town, round walls and houses. What stands in the way is
 * `clear`'s business alone: a place is free when it leaves one where one is.
 */
import type { Town } from "@dungeonsurge/content";
import { clear, type Spot } from "./walk.ts";

/** How far `clear` may push somebody aside on a line that still counts as open: they slide past. */
const SLIDE = 0.25;
/** Places are tried this far apart. Every wall is thicker, with the room a body needs. */
const STEP = 0.25;
/** The width of a square of the grid ways are looked for on. */
const GRID = 1;
/** So many squares are looked at before one gives up: more than a whole city has. */
const MOST = 40_000;

const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Whether one gets from one place to the other in a straight line. */
export function openLine(town: Town, built: ReadonlySet<string>, from: Spot, to: Spot): boolean {
  const steps = Math.ceil(apart(from, to) / STEP);
  for (let i = 1; i < steps; i++) {
    const at: Spot = [
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    ];
    if (apart(clear(town, built, at), at) > SLIDE) return false;
  }
  return true;
}

/** Which squares are free, as far as somebody asked. A plan does not change. */
const known = new WeakMap<Town, Map<string, boolean>>();

/**
 * The places to walk to, one after the other, to get to `goal`; the last is the goal.
 * Where no way leads there: to the nearest place one gets to.
 */
export function route(town: Town, built: ReadonlySet<string>, from: Spot, goal: Spot): Spot[] {
  if (openLine(town, built, from, goal)) return [goal];
  const squares = known.get(town) ?? new Map<string, boolean>();
  known.set(town, squares);
  const free = (i: number, j: number): boolean => {
    const key = `${i},${j}`;
    let is = squares.get(key);
    if (is === undefined) {
      const at: Spot = [i * GRID, j * GRID];
      squares.set(key, (is = apart(clear(town, built, at), at) < 0.05));
    }
    return is;
  };

  interface Step {
    at: Spot;
    i: number;
    j: number;
    walked: number;
    whole: number;
    before: Step | null;
  }
  // A heap: the most promising first.
  const heap: Step[] = [];
  const push = (step: Step): void => {
    let n = heap.push(step) - 1;
    while (n > 0) {
      const up = (n - 1) >> 1;
      if (heap[up]!.whole <= step.whole) break;
      heap[n] = heap[up]!;
      n = up;
    }
    heap[n] = step;
  };
  const pop = (): Step | undefined => {
    const first = heap[0];
    const last = heap.pop();
    if (!first || !last || heap.length === 0) return first;
    let n = 0;
    for (;;) {
      let next = 2 * n + 1;
      if (next + 1 < heap.length && heap[next + 1]!.whole < heap[next]!.whole) next++;
      if (next >= heap.length || heap[next]!.whole >= last.whole) break;
      heap[n] = heap[next]!;
      n = next;
    }
    heap[n] = last;
    return first;
  };

  const best = new Map<string, number>();
  const reach = (i: number, j: number, walked: number, before: Step | null): void => {
    const key = `${i},${j}`;
    if ((best.get(key) ?? Infinity) <= walked || !free(i, j)) return;
    best.set(key, walked);
    const at: Spot = [i * GRID, j * GRID];
    push({ at, i, j, walked, whole: walked + apart(at, goal), before });
  };
  const [ci, cj] = [Math.round(from[0] / GRID), Math.round(from[1] / GRID)];
  for (let i = ci - 2; i <= ci + 2; i++)
    for (let j = cj - 2; j <= cj + 2; j++) {
      const at: Spot = [i * GRID, j * GRID];
      if (free(i, j) && openLine(town, built, from, at)) reach(i, j, apart(from, at), null);
    }

  let nearest: Step | null = null;
  let there = false;
  for (let looked = 0; looked < MOST; looked++) {
    const step = pop();
    if (!step) break;
    if (step.walked > best.get(`${step.i},${step.j}`)!) continue;
    if (!nearest || apart(step.at, goal) < apart(nearest.at, goal)) nearest = step;
    if (apart(step.at, goal) < 2 * GRID && openLine(town, built, step.at, goal)) {
      [nearest, there] = [step, true];
      break;
    }
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        if (di || dj)
          reach(step.i + di, step.j + dj, step.walked + Math.hypot(di, dj) * GRID, step);
  }
  if (!nearest) return [goal];
  const places: Spot[] = there ? [goal] : [];
  for (let step: Step | null = nearest; step; step = step.before) places.unshift(step.at);

  // Straight on wherever nothing stands between.
  const way: Spot[] = [];
  let here = from;
  for (let i = 0; i < places.length;) {
    let far = i;
    while (far + 1 < places.length && openLine(town, built, here, places[far + 1]!)) far++;
    here = places[far]!;
    way.push(here);
    i = far + 1;
  }
  return way;
}
