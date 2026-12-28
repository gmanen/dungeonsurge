import { describe, expect, it, vi } from "vitest";
import { isGameplay } from "@dungeonsurge/content";
import { hex, hexNeighbors } from "../../src/hex.ts";
import { applyRunCommand } from "../../src/run/commands.ts";
import { besideProp, inReach } from "../../src/run/reach.ts";
import { hexToWorld } from "../../src/space.ts";
import { asciiMap, content, placed, play, runOn } from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const CHEST = content.props.find((p) => p.chest)!;
const FLUFF = content.props.filter((p) => !isGameplay(p));

const withProp = (id: string) =>
  runOn(
    asciiMap(["#######", "#.....#", "#...B.#", "#@....#", "#######"], {
      rooms: [{ id: "start", template: "warren-entrance", at: "B", radius: 6 }],
      props: { B: id },
    }),
  );

describe("what the player's character uses in a dungeon", () => {
  it("walks to the nearest free place beside a chest, and then has it in reach", () => {
    const s = withProp(CHEST.id);
    const chest = s.map.props[0]!;
    expect(inReach(s, chest)).toBe(false);
    const to = besideProp(content, s, chest)!;
    expect(hexNeighbors(chest.hex)).toContainEqual(to);
    const there = play(s, 6, (now) => (now.time === 0 ? { goTo: to } : {})).state;
    expect(there.party[0]?.pos).toEqual(hexToWorld(to));
    expect(inReach(there, chest)).toBe(true);
  });

  it("can do nothing with a thing that is only there to be seen", () => {
    expect(FLUFF.length).toBeGreaterThan(0);
    for (const prop of FLUFF) {
      const s = withProp(prop.id);
      const thing = s.map.props[0]!;
      const beside = placed(s, 0, hex(thing.hex.q - 1, thing.hex.r));
      const result = applyRunCommand(content, beside, { type: "useProp", prop: thing.id });
      expect(result.ok ? null : result.error, prop.id).toMatch(/^There is nothing to do with /);
    }
  });
});
