import { describe, expect, it } from "vitest";
import { loadContent } from "@dungeonsurge/content";
import { putOn } from "../src/things.ts";

const content = loadContent();
const plain = (item: string) => ({ item, rarity: "common", affixes: [] });
const dorn = content.presets.find((build) => build.id === "warrior-sword-and-board")!;

describe("who puts it on", () => {
  it("says what takes the place of what, and what gets better and worse", () => {
    const bare = { ...dorn, equipment: [] };
    expect(putOn(content, bare, plain("leather-cap"))).toEqual({
      text: "has room for it: +1 armor",
      refused: null,
    });
    const vest = { ...dorn, equipment: [plain("leather-vest")] };
    expect(putOn(content, vest, plain("vestments")).text).toMatch(
      /^instead of Leather Vest: -1 armor/,
    );
  });

  it("the same thing once more changes nothing, and says no more than that", () => {
    const vest = { ...dorn, equipment: [plain("leather-vest")] };
    expect(putOn(content, vest, plain("leather-vest")).text).toBe("instead of Leather Vest");
  });
});
