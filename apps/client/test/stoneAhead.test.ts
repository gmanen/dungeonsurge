import { loadContent } from "@dungeonsurge/content";
import { hexesWithin, hexKey } from "@dungeonsurge/core";
import { afterEach, describe, expect, it } from "vitest";
import { rockAround } from "../src/scene/dungeon.ts";
import { layAhead, stoneFor, type Mason, type Site } from "../src/scene/stoneAhead.ts";
import { groundOf, layStone } from "../src/scene/stonework.ts";

const biome = loadContent().biomes[0]!;
/** A small room, this many hexes from its middle to its walls. */
const siteOf = (radius: number): Site => {
  const hexes = hexesWithin({ q: 0, r: 0 }, radius).map(hexKey);
  const floor = new Set(hexes);
  const look = { biome, rooms: [{ hexes, floor: "cobbles" as const }], pools: [{ q: 1, r: 0 }] };
  return [floor, rockAround(floor), look, new Set()];
};
const site = siteOf(1);
const other = siteOf(2);
const now = layStone(site[0], site[2], groundOf(...site));

/** A second thread that answers when it is told to. */
function mason() {
  let given: Site | null = null;
  const made = {
    onmessage: null,
    onerror: null,
    ended: false,
    // As between threads: what arrives is a copy.
    postMessage: (sent) => void (given = structuredClone(sent)),
    terminate: () => void (made.ended = true),
  } as Mason & { ended: boolean };
  const answer = () => {
    const [floor, , look] = given!;
    const data = structuredClone(layStone(floor, look, groundOf(...given!)));
    made.onmessage!({ data } as MessageEvent);
    return data;
  };
  return { made, answer };
}

// Nothing stays for the next test.
afterEach(() => void stoneFor(other));

describe("stone laid ahead", () => {
  it("is what would have been laid now, and is given once", () => {
    const { made, answer } = mason();
    layAhead(site, () => made);
    const data = answer();
    expect(made.ended).toBe(true);
    // The same dungeon, thought of anew when it is entered.
    const stone = stoneFor(siteOf(1));
    expect(stone).toBe(data);
    expect(stone).toEqual(now);
    expect(stoneFor(site)).not.toBe(data);
  });

  it("is laid now when it is not done yet, and the second thread stops", () => {
    const { made } = mason();
    layAhead(site, () => made);
    expect(stoneFor(site)).toEqual(now);
    expect(made.ended).toBe(true);
  });

  it("is not taken for another place", () => {
    const { made, answer } = mason();
    layAhead(other, () => made);
    const data = answer();
    expect(stoneFor(site)).not.toBe(data);
  });

  it("is not laid twice for the same place, and stops for another", () => {
    const [first, second] = [mason(), mason()];
    layAhead(site, () => first.made);
    layAhead(siteOf(1), () => {
      throw new Error("one is at it already");
    });
    expect(first.made.ended).toBe(false);
    layAhead(other, () => second.made);
    expect(first.made.ended).toBe(true);
  });

  it("does without a second thread where there is none, or where it fails", () => {
    layAhead(site, () => {
      throw new Error("not allowed");
    });
    expect(stoneFor(site)).toEqual(now);
    const { made } = mason();
    layAhead(site, () => made);
    made.onerror!({} as ErrorEvent);
    expect(made.ended).toBe(true);
    expect(stoneFor(site)).toEqual(now);
  });
});
