import type { Move } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { standable, wallBetween } from "../../src/combat/arena.ts";
import { reaches } from "../../src/combat/reach.ts";
import { dangerOf, distance, inDanger, type Vec } from "../../src/index.ts";
import { content, dungeon } from "../map/helpers.ts";
import { hexToWorld } from "../../src/space.ts";

const base = content.skills.flatMap((s) => (s.move ? [s.move as Move] : []))[0]!;
const SHAPES: Array<Move["shape"]> = [
  { type: "circle", radius: 6 },
  { type: "arc", reach: 2.2, degrees: 120 },
  { type: "arc", reach: 1.85, degrees: 300 },
  { type: "line", length: 8, width: 0.5 },
  { type: "line", length: 6.5, width: 0.5, fan: { shots: 3, degrees: 50 } },
  { type: "spot", range: 7, radius: 1.7 },
];

describe("the ground a warning shows", () => {
  it("is where the rules strike, round corners and all", () => {
    let points = 0;
    let wrong = 0;
    let careful = 0;
    // Two dungeons, for more corners: a ray may brush past one wall and end at another.
    const places = [5, 27].flatMap((seed) => {
      const { map } = dungeon(seed);
      const rooms = Object.values(map.rooms).slice(0, 6);
      return rooms.map((room, n) => ({ arena: { floor: map.floor }, room, n }));
    });
    for (const { arena, room, n } of places)
      for (const shape of SHAPES) {
        const move = { ...base, shape };
        const middle = hexToWorld(room.centre);
        // Near the room's edge, where the walls matter.
        const pos = standable(
          arena,
          { x: middle.x + Math.cos(n) * 2.4, y: middle.y + Math.sin(n) * 2.4 },
          0.4,
        );
        const body = { pos, angle: n * 1.3 };
        const at: Vec = shape.type === "spot" ? standable(arena, middle, 0.4) : pos;
        const danger = dangerOf(content, arena, move, body, at)!;
        for (let x = -7; x <= 7; x += 0.23)
          for (let y = -7; y <= 7; y += 0.23) {
            const p = { x: at.x + x, y: at.y + y };
            if (distance(standable(arena, p, 0.4), p) > 0.001) continue;
            const struck = reaches(content, move, body, p, at) && !wallBetween(arena, at, p);
            const shown = inDanger(danger, p);
            points++;
            if (struck === shown) continue;
            // Off by no more than a hair: all is as shown a step to one side.
            const near = Array.from({ length: 12 }, (_, i) => ({
              x: p.x + Math.cos((i * Math.PI) / 6) * 0.08,
              y: p.y + Math.sin((i * Math.PI) / 6) * 0.08,
            })).some((q) => inDanger(danger, q) === struck);
            if (near) continue;
            if (struck) wrong++;
            // Shown as dangerous though a corner just covers it: a mistake on the safe side.
            else careful++;
          }
      }
    expect(points).toBeGreaterThan(10_000);
    expect(wrong).toBe(0);
    expect(careful / points).toBeLessThan(0.005);
  });

  it("is nowhere in particular for a blow meant for one", () => {
    const { map } = dungeon(5);
    const move = { ...base, shape: { type: "single", range: 6 } } as Move;
    expect(
      dangerOf(content, { floor: map.floor }, move, { pos: { x: 0, y: 0 }, angle: 0 }),
    ).toBeNull();
  });
});
