import { readFileSync } from "node:fs";
import { loadContent, readyBuilds } from "@dungeonsurge/content";
import { describe, expect, it, vi } from "vitest";
import { clothesFor } from "../src/ahead.ts";
import { characterFigure } from "../src/scene/appearance.ts";
import { partNames, type KitLook } from "../src/scene/models/kit.ts";
import { unsqueeze } from "../src/scene/models/squeezed.ts";
import { wardrobeOf } from "../src/scene/models/wardrobe.ts";
import { sameOne } from "../src/scene/pool.ts";
import { FIRST_LOOK } from "../src/wardrobe/looks.ts";

const content = loadContent();
const get = async (name: string): Promise<ArrayBuffer> => {
  const file = readFileSync(new URL(`../public/clothes/${name}.glb`, import.meta.url));
  return unsqueeze(new Uint8Array(file).buffer);
};
const lost = () => Promise.reject(new Error("gone"));
const item = (id: string, rarity = "common") => ({ item: id, rarity, affixes: [] });
const ready = readyBuilds(content).find((b) => b.appearance)!;
const player = { ...ready, appearance: { ...ready.appearance!, parts: { ...FIRST_LOOK } } };
const dressed = (...ids: string[]) =>
  characterFigure(content, { ...player, equipment: ids.map((id) => item(id)) });

describe("clothes in files of their own", () => {
  it("only what is worn is fetched, and the plain clothes come with the body", async () => {
    const got: string[] = [];
    const fetched = (name: string) => (got.push(name), get(name));
    const plain = await wardrobeOf({ ...FIRST_LOOK, armor: "plain", fine: false }, fetched);
    expect([plain.file, got]).toEqual([null, []]);
    const look: KitLook = { ...FIRST_LOOK, armor: "leather", fine: false, strap: true };
    const { file, lacking } = await wardrobeOf(look, fetched);
    expect(got).toEqual(["leather-common"]);
    expect(partNames(file!).sort()).toEqual([
      "outfit:leather:common",
      "outfit:strap:leather:common",
    ]);
    expect(lacking).toBe(false);
  });

  it("when a file can't be had the clothes stay as they are, and it is tried again", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const look: KitLook = {
      ...FIRST_LOOK,
      hair: "of one who changes",
      armor: "leather",
      fine: false,
    };
    const plate = { ...look, armor: "plate" as const };
    const first = await wardrobeOf(look, lost);
    expect([first.look.armor, first.file, first.lacking]).toEqual(["plain", null, true]);
    await wardrobeOf(look, get);
    const kept = await wardrobeOf(plate, (name) => (name === "plate-common" ? lost() : get(name)));
    expect([kept.look.armor, kept.lacking]).toEqual(["leather", true]);
    expect(partNames(kept.file!)).toEqual(["outfit:leather:common"]);
    const later = await wardrobeOf(plate, get);
    expect([later.look.armor, later.lacking]).toEqual(["plate", false]);
    warned.mockRestore();
  });

  it("clothes are fetched when they are found, each file once, and nothing for other finds", () => {
    const found = [
      item("leather-vest"),
      item("leather-vest"),
      item("plate-armor", "rare"),
      item("leather-boots"),
    ];
    expect(clothesFor(content, [player, player], found)).toEqual([
      "./clothes/leather-common.glb",
      "./clothes/plate-rare.glb",
    ]);
    const companion = readyBuilds(content).find((b) => b.appearance?.parts?.who)!;
    expect(clothesFor(content, [companion], found)).toEqual([]);
  });

  it("somebody in other clothes is still the same person, and somebody else is not", () => {
    const vest = dressed("leather-vest");
    expect(sameOne(vest, dressed("plate-armor"))).toBe(true);
    expect(sameOne(vest, dressed())).toBe(true);
    const other = { ...vest, parts: { ...(vest.parts as KitLook), hair: "another" } };
    expect(sameOne(vest, other as typeof vest)).toBe(false);
  });
});
