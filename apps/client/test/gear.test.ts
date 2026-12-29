import { loadContent, type ItemInstance } from "@dungeonsurge/content";
import { blankForm, register } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { gearPlaces, handRows, makesRoom } from "../src/guild/gear.ts";

const content = loadContent();
const plain = (item: string): ItemInstance => ({ item, rarity: "common", affixes: [] });
const fine = (item: string, affix: string): ItemInstance => ({
  item,
  rarity: "uncommon",
  affixes: [affix],
});
const mina = {
  ...register(
    content,
    { ...blankForm(content), name: "Mina", skill: content.registration.skills[0]!.skill },
    "mina",
  ),
  equipment: [plain("short-sword"), plain("leather-boots")],
};
const place = (id: string, build = mina) => gearPlaces(content, build).find((p) => p.id === id)!;

describe("the equipment page", () => {
  it("has every place of the body, two for rings, with what is worn there", () => {
    const places = gearPlaces(content, mina);
    expect(places).toHaveLength(content.slots.reduce((all, slot) => all + slot.count, 0));
    expect(place("main-hand-0").worn).toEqual({ item: plain("short-sword"), at: 0 });
    expect(place("head-0").worn).toBeNull();
    expect(places.filter((p) => p.slot === "ring")).toHaveLength(2);
  });

  it("shows a two-handed weapon in one hand, and says that the other is taken by it", () => {
    const build = { ...mina, equipment: [plain("shortbow")] };
    expect(place("main-hand-0", build).partOf).toBeNull();
    expect(place("off-hand-0", build)).toMatchObject({ partOf: "Main hand", worn: { at: 0 } });
  });

  it("offers for a place only what goes there, with what it would change", () => {
    const items = [plain("leather-cap"), plain("shortbow"), plain("iron-helm")];
    expect(handRows(content, mina, items, null)).toHaveLength(3);
    const rows = handRows(content, mina, items, place("main-hand-0"));
    expect(rows).toMatchObject([{ at: 1, many: 1, refused: false }]);
    expect(rows[0]!.text).toMatch(/^instead of Short Sword: .*attack/);
  });

  it("puts things that are alike in one line, and what can't be worn last", () => {
    const broken = { ...plain("leather-cap"), affixes: ["of-the-bear"] };
    const items = [broken, plain("copper-ring"), plain("iron-helm"), plain("copper-ring")];
    const rows = handRows(content, mina, items, null);
    expect(rows.map(({ at, many }) => [at, many])).toEqual([
      [2, 1],
      [1, 2],
      [0, 1],
    ]);
    expect(rows.at(-1)).toMatchObject({ refused: true });
    expect(rows.at(-1)!.text).toMatch(/\.$/);
  });

  it("says of a weapon that their job does not use why it stays on hand", () => {
    const [row] = handRows(content, mina, [plain("greatsword")], null);
    expect(row).toMatchObject({ refused: true });
    expect(row!.text).toContain("Warrior");
  });

  it("a ring goes where the player tapped", () => {
    const [one, two] = content.affixes.filter((a) => a.slots.includes("ring"));
    const build = {
      ...mina,
      equipment: [fine("copper-ring", one!.id), fine("copper-ring", two!.id)],
    };
    const ring = plain("copper-ring");
    expect(makesRoom(content, place("ring-1", build), ring)).toBe(1);
    expect(makesRoom(content, place("ring-0", build), ring)).toBe(0);
    expect(makesRoom(content, null, ring)).toBeUndefined();
    expect(makesRoom(content, place("ring-1", build), plain("dagger"))).toBeUndefined();
  });
});
