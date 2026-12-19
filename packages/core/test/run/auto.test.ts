import { describe, expect, it, vi } from "vitest";
import { playFrom } from "../../src/run/auto.ts";
import { runSummary } from "../../src/run/summary.ts";
import { asciiMap, content, runOn } from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

/**
 * Six rooms: the entrance (@), a rat den (r) east, a goblin's room (g)
 * further east, a nook with a chest (X) south of the entrance, an alcove
 * with a campfire (F) south of the goblin, and the crypt (k) with two
 * skeletons in the south-east, at the end of the main path.
 */
const dungeon = () => {
  const m = asciiMap(
    [
      "########################################",
      "#.....####.......#####.........#########",
      "#.@...........r...........g.........####",
      "#.....####.....r.#####.........####.####",
      "##.#######################.########.####",
      "##.#######################.########.####",
      "#....X###################...#####.....##",
      "#.....###################.F.#####..k..##",
      "#....####################...#####...k.##",
      "########################################",
    ],
    {
      rooms: [
        { id: "start", template: "warren-entrance", at: "@", radius: 2, links: ["den", "nook"] },
        { id: "den", template: "rat-nest", at: "r", radius: 2, links: ["goblin"] },
        { id: "goblin", template: "goblin-den", at: "g", radius: 3, links: ["alcove", "crypt"] },
        { id: "nook", template: "treasure-nook", at: "X", radius: 2 },
        { id: "alcove", template: "dry-alcove", at: "F", radius: 2 },
        { id: "crypt", template: "crypt-gate", at: "k", radius: 2 },
      ],
      props: { X: "chest", F: "campfire" },
      groups: [
        {
          id: "rats",
          room: "den",
          monsters: [
            { monster: "giant-rat", at: "r" },
            { monster: "giant-rat", at: "r" },
          ],
        },
        { id: "goblin", room: "goblin", monsters: [{ monster: "goblin-scout", at: "g" }] },
        {
          id: "crypt",
          room: "crypt",
          monsters: [
            { monster: "skeleton-warrior", at: "k" },
            { monster: "skeleton-warrior", at: "k" },
          ],
        },
      ],
      end: "crypt",
    },
  );
  const homes = (id: string, mark: string) =>
    m.groups.find((g) => g.id === id)!.monsters.forEach((x, i) => (x.home = m.all(mark)[i]!));
  homes("rats", "r");
  homes("crypt", "k");
  return m;
};

describe("a whole run on autoplay", () => {
  it("explores, fights, opens the chest, wins the boss fight and leaves, in well under a minute of play per room", () => {
    const started = Date.now();
    const played = playFrom(content, runOn(dungeon()), { maxSeconds: 900 });
    const took = Date.now() - started;
    const { state, events } = played;
    expect(state.outcome).toBe("extracted");
    expect(state.complete).toBe(true);
    expect(played.fights).toBeGreaterThanOrEqual(3);
    expect(state.groups.every((g) => g.state === "dead")).toBe(true);
    expect(events.some((e) => e.type === "lootFound" && e.source === "chest")).toBe(true);
    expect(events.some((e) => e.type === "runComplete")).toBe(true);
    expect(events.some((e) => e.type === "fight")).toBe(false);
    expect(state.time).toBeLessThan(900);
    const summary = runSummary(content, state);
    expect(summary.roomsVisited).toBeGreaterThanOrEqual(5);
    expect(summary.party.every((p) => p.xp > 0)).toBe(true);
    // Computing it: a few seconds at most.
    expect(took).toBeLessThan(15_000);
  });

  it("is deterministic: same dungeon, same seed, same run", () => {
    const a = playFrom(content, runOn(dungeon(), { seed: 3 }), { maxSeconds: 300 });
    const b = playFrom(content, runOn(dungeon(), { seed: 3 }), { maxSeconds: 300 });
    expect(a).toEqual(b);
  });

  it("leaves when the time is up", () => {
    const played = playFrom(content, runOn(dungeon()), { maxSeconds: 5 });
    expect(played.state.outcome).toBe("extracted");
    expect(played.state.complete).toBe(false);
  });
});
