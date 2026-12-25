/**
 * The floor that is reached from a spot: a burst and what it leaves behind
 * stop at walls, like the warnings do, and nothing shows behind them.
 */
import type { Content, Move } from "@dungeonsurge/content";
import {
  dangerOf,
  hexKey,
  hexNeighbors,
  inDanger,
  worldToHex,
  type Arena,
  type Danger,
  type Hex,
} from "@dungeonsurge/core";
import type { Point } from "../layout.ts";
import { UNIT } from "../scene/iso.ts";

/** Kept for this many spots. */
const MOST = 40;

/** How far the floor of the same room goes along each of `ROUND` rays, `most` at the farthest. */
const ROUND = 144;
function floorAround(arena: Arena, at: { x: number; y: number }, most: number, near: Danger) {
  const floor = new Set(arena.floor);
  const start = worldToHex(at);
  const room = new Set([hexKey(start)]);
  const queue: Hex[] = [start];
  for (const h of queue)
    for (const n of hexNeighbors(h)) {
      const key = hexKey(n);
      if (room.has(key) || !floor.has(key)) continue;
      if (Math.max(Math.abs(n.q - start.q), Math.abs(n.r - start.r)) > most * 1.3 + 2) continue;
      room.add(key);
      queue.push(n);
    }
  return Array.from({ length: ROUND }, (_, i) => {
    const angle = (i / ROUND) * Math.PI * 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // From outside in: a pillar or a well on the way does not stop it, it stands on it.
    let far = most;
    while (far > 0 && !room.has(hexKey(worldToHex({ x: at.x + cos * far, y: at.y + sin * far }))))
      far -= 0.05;
    // Where it is the first wall that stops it, the smooth line at that wall's foot.
    const first = near.rays.reduce((a, b) =>
      Math.abs(b.angle - angle) < Math.abs(a.angle - angle) ? b : a,
    ).edge;
    return { angle, edge: far < most && Math.abs(first - far) < 0.7 ? Math.min(first, most) : far };
  });
}

export function createReached() {
  const known = new Map<string, Danger & { arena: Arena }>();
  const floors = new WeakMap<Danger, ReturnType<typeof floorAround>>();

  /** Seen from `at`, all round and as far as `radius` (both in world pixels). */
  function around(content: Content, arena: Arena, at: Point, radius: number) {
    const key = [at.x, at.y, radius].map((v) => v.toFixed(1)).join();
    let danger = known.get(key);
    if (!danger || danger.arena !== arena) {
      const spot = { x: at.x / UNIT, y: at.y / UNIT };
      const move = { shape: { type: "spot", range: 0, radius: radius / UNIT } } as Move;
      const found = dangerOf(content, arena, move, { pos: spot, angle: 0 }, spot)!;
      danger = { ...found, arena };
      if (known.size >= MOST) known.delete(known.keys().next().value!);
      known.set(key, danger);
    }
    return danger;
  }

  return {
    /** Whether a burst at `at` reaches a point. */
    from(content: Content, arena: Arena, at: Point, radius: number): (p: Point) => boolean {
      // What stands at its edge asks a little beyond it.
      const danger = around(content, arena, at, radius * 1.3);
      return (p) => inDanger(danger, { x: p.x / UNIT, y: p.y / UNIT });
    },

    /** How far ground on fire, frozen... goes from `at` along each ray, in hexes. */
    rays(
      content: Content,
      arena: Arena,
      at: Point,
      radius: number,
    ): ReturnType<typeof floorAround> {
      // It works on whoever stands in it, behind a pillar too: only the room's walls end it.
      const near = around(content, arena, at, radius);
      let rays = floors.get(near);
      if (!rays) {
        rays = floorAround(arena, { x: at.x / UNIT, y: at.y / UNIT }, radius / UNIT, near);
        floors.set(near, rays);
      }
      return rays;
    },
  };
}
