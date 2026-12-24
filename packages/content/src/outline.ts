/** The outlines rooms can have (shapes.json), as hexes counted from a room's middle. */
import type { RoomShape, RoomTemplate, ShapePart } from "./schemas/index.ts";

interface At {
  q: number;
  r: number;
}

const inside = (p: ShapePart, q: number, r: number): boolean =>
  q >= p.q.from &&
  q <= p.q.to &&
  r >= p.r.from &&
  r <= p.r.to &&
  q + r >= p.s.from &&
  q + r <= p.s.to;

/**
 * The hexes of a shape, from the middle of a room whose back walls are
 * `radius` hexes away. Mirrored, its two back walls trade places.
 */
export function shapeHexes(shape: RoomShape, radius: number, mirrored = false): At[] {
  const found = new Map<string, At>();
  for (const part of shape.floor) {
    for (let q = part.q.from; q <= part.q.to; q++) {
      for (let r = part.r.from; r <= part.r.to; r++) {
        if (!inside(part, q, r) || shape.rock?.some((p) => inside(p, q, r))) continue;
        const at = mirrored ? { q: radius - r, r: -q - radius } : { q: q + radius, r: r - radius };
        found.set(`${at.q},${at.r}`, at);
      }
    }
  }
  return [...found.values()];
}

/** How deep a bite out of an outline's front may be, in hexes. */
export const FRONT_BITE = 1;

/**
 * How deep the deepest bite is that rock takes out of the front of an outline,
 * in hexes. The camera looks at a room's back corner, so the walls in front are
 * low and nothing stands beyond them: a deep bite there is a hole in the
 * picture. Bites belong at the back, where they make corners that catch light.
 */
export function frontBite(outline: readonly At[]): number {
  // Down the screen is away from the back corner: r - q. Across it: q + r.
  const front = new Map<number, number>();
  for (const { q, r } of outline) front.set(q + r, Math.max(front.get(q + r) ?? -Infinity, r - q));
  const across = [...front].sort(([a], [b]) => a - b).map(([, down]) => down);
  let deepest = 0;
  across.forEach((down, i) => {
    const left = Math.max(...across.slice(0, i + 1));
    const right = Math.max(...across.slice(i));
    deepest = Math.max(deepest, (Math.min(left, right) - down) / 2);
  });
  return deepest;
}

/** Whether an outline leaves a room's middle, its chest and all its own furniture in place: on its floor, or in a wall beside it. */
export function holdsFurniture(outline: readonly At[], room: RoomTemplate): boolean {
  const floor = new Set(outline.map((h) => `${h.q},${h.r}`));
  const has = (q: number, r: number) => floor.has(`${q},${r}`);
  const far = (h: At) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r));
  return (
    has(0, 0) &&
    (!room.chest?.at || has(room.chest.at.q, room.chest.at.r)) &&
    (room.furniture ?? []).every(({ at }) => {
      if (far(at) <= room.radius.max) return has(at.q, at.r);
      const beside = [
        [1, 0],
        [1, -1],
        [0, -1],
        [-1, 0],
        [-1, 1],
        [0, 1],
      ].some(([q, r]) => has(at.q + q!, at.r + r!));
      return beside && !has(at.q, at.r);
    })
  );
}
