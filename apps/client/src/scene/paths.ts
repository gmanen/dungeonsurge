/**
 * Where feet have worn a floor: from each opening of a room to the others, by the
 * way somebody would walk. Only drawn (dungeon.ts), it changes nothing in the game.
 */
import { hexFromKey, hexKey, hexNeighbors, type Hex, type HexKey } from "@dungeonsurge/core";
import { hexToPixel, pixelToHex, type Point } from "../layout.ts";

/** A line on the floor between two points. */
export type Track = [ax: number, az: number, bx: number, bz: number];

/** The shortest way over a room's floor, along its walls only where it must. */
function way(
  room: ReadonlySet<HexKey>,
  stands: ReadonlySet<HexKey>,
  from: HexKey,
  to: HexKey,
): Hex[] {
  const cost = new Map<HexKey, number>([[from, 0]]);
  const before = new Map<HexKey, HexKey>();
  const waiting = new Set<HexKey>([from]);
  while (waiting.size > 0) {
    const next = [...waiting].reduce((a, b) => (cost.get(b)! < cost.get(a)! ? b : a));
    waiting.delete(next);
    if (next === to) break;
    for (const n of hexNeighbors(hexFromKey(next))) {
      const key = hexKey(n);
      if (!room.has(key)) continue;
      const walls = hexNeighbors(n).filter((w) => !room.has(hexKey(w))).length;
      const total = cost.get(next)! + 1 + walls * 0.35 + (stands.has(key) ? 6 : 0);
      if (total >= (cost.get(key) ?? Infinity)) continue;
      cost.set(key, total);
      before.set(key, next);
      waiting.add(key);
    }
  }
  if (!before.has(to)) return [];
  const steps = [to];
  while (steps[0] !== from) steps.unshift(before.get(steps[0]!)!);
  return steps.map(hexFromKey);
}

/** Cuts the corners of a line, as whoever walks does. */
function rounded(line: readonly Point[]): Point[] {
  const mix = (a: Point, b: Point, k: number) => ({
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
  });
  const inner = line.slice(1).flatMap((b, i) => [mix(line[i]!, b, 0.25), mix(line[i]!, b, 0.75)]);
  return [line[0]!, ...inner, line.at(-1)!];
}

/** `gates`: the middles of a room's openings, in scene units. `stands`: hexes that one walks round. */
export function tracks(
  hexes: readonly HexKey[],
  gates: readonly Point[],
  stands: ReadonlySet<HexKey> = new Set(),
): Track[] {
  const room = new Set(hexes);
  const inside = (p: Point): HexKey | undefined => {
    const at = hexKey(pixelToHex(p.x, p.y, 1));
    if (room.has(at)) return at;
    return hexNeighbors(hexFromKey(at))
      .map(hexKey)
      .find((n) => room.has(n));
  };
  const ends = gates.flatMap((gate) => {
    const key = inside(gate);
    return key === undefined ? [] : [{ gate, key }];
  });
  const found: Track[] = [];
  // Each to the nearest of those before it: one net, and no floor worn all over.
  const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  ends.forEach((end, i) => {
    const other = ends.slice(0, i).sort((a, b) => far(a.gate, end.gate) - far(b.gate, end.gate))[0];
    if (!other || other.key === end.key) return;
    const steps = way(room, stands, other.key, end.key);
    if (steps.length < 2) return;
    const middle = steps.map((h) => hexToPixel(h, 1));
    // Pairs of steps even out the zigzag of the hexes.
    const even = middle
      .slice(1)
      .map((b, k) => ({ x: (b.x + middle[k]!.x) / 2, y: (b.y + middle[k]!.y) / 2 }));
    const line = rounded(rounded([other.gate, ...even, end.gate]));
    line.slice(1).forEach((b, k) => found.push([line[k]!.x, line[k]!.y, b.x, b.y]));
  });
  return found;
}
