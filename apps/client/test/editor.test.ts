import { describe, expect, it } from "vitest";
import { indexContent, type CharacterBuild } from "@dungeonsurge/content";
import {
  affixOptions,
  buildUnitSpec,
  createCombat,
  encounterSetup,
  itemOptions,
  skillOptions,
  unitResources,
  validateBuild,
  withItem,
  withLevel,
  withSkillPoint,
} from "@dungeonsurge/core";
import {
  blankBuild,
  buildResult,
  draftFor,
  fitDraft,
  sameBuild,
  slotForBuild,
  withDraftAffix,
} from "../src/setup/editor.ts";
import {
  createLibrary,
  freshBuildId,
  LIBRARY_KEY,
  type StorageLike,
} from "../src/setup/library.ts";
import { content } from "./helpers.ts";

const index = indexContent(content);

function preset(id: string): CharacterBuild {
  const build = index.presets.get(id);
  if (!build) throw new Error(`no preset "${id}" in the data`);
  return build;
}

/** A `localStorage` that lives in a Map. */
function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

/** Storage that refuses everything, as in a sandboxed frame. */
const brokenStorage: StorageLike = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("SecurityError");
  },
};

describe("what a build is worth, as the editor shows it", () => {
  it("every preset: the HP, mana and stats of the unit that actually enters the fight", () => {
    const encounter = content.encounters[0];
    if (!encounter) throw new Error("the data has no encounter");
    for (const build of content.presets) {
      const result = buildResult(content, build);
      const { state } = createCombat(
        content,
        encounterSetup(content, { encounter: encounter.id, party: [build], seed: 1 }),
      );
      const unit = Object.values(state.units).find((u) => u.team === "players");
      if (!unit) throw new Error("the character is not in the fight");

      expect(result.problems, build.id).toEqual([]);
      expect(result.spec, build.id).toEqual(buildUnitSpec(content, build));
      expect(result.hp, build.id).toBe(unit.maxHp);
      expect(result.mana, build.id).toBe(unit.maxMana);
      expect(result.movement, build.id).toBe(unit.movement);
      expect(result.resources, build.id).toEqual(unitResources(content, unit));
    }
  });

  it("a passive that adds max HP counts: more Toughness, more HP", () => {
    const base = withLevel(content, preset("warrior-greatsword"), 30);
    if (!base.ok) throw new Error(base.error);
    const tougher = withSkillPoint(content, base.build, "toughness", 1);
    if (!tougher.ok) throw new Error(tougher.error);
    expect(buildResult(content, tougher.build).hp).toBeGreaterThan(
      buildResult(content, base.build).hp,
    );
  });

  it("an illegal build still shows its numbers, with the rules core's problems", () => {
    const build = preset("mage-fire");
    const overspent: CharacterBuild = { ...build, level: 1 };
    const result = buildResult(content, overspent);
    expect(result.problems).toEqual(validateBuild(content, overspent));
    expect(result.problems.length).toBeGreaterThan(0);
    expect(result.spec).not.toBeNull();
    expect(result.hp).toBeGreaterThan(0);
  });

  it("a build too broken to derive a unit from shows its problems and no numbers", () => {
    const broken: CharacterBuild = {
      ...preset("mage-fire"),
      equipment: [{ item: "not-an-item", rarity: "common", affixes: [] }],
    };
    const result = buildResult(content, broken);
    expect(result.problems.length).toBeGreaterThan(0);
    if (result.spec === null) expect(result.hp).toBe(0);
  });

  it("a new character has the starting job, its level's points to spend, and is legal", () => {
    const build = blankBuild(content, 12);
    expect(build).toMatchObject({ level: 12, skills: {}, loadout: [], equipment: [] });
    expect(build.jobs).toHaveLength(1);
    expect(buildResult(content, build).problems).toEqual([]);
    expect(blankBuild(content, 0).level).toBe(1);
    // It can take its first skill point at once.
    const first = skillOptions(content, build).find((option) => option.canAdd);
    expect(first).toBeDefined();
  });
});

describe("the item picker", () => {
  const slotWithItems = content.slots.find((slot) => itemOptions(content, slot.id).length > 0);
  if (!slotWithItems) throw new Error("no slot has an item");
  const base = itemOptions(content, slotWithItems.id)[0];
  if (!base) throw new Error("no item");
  const options = affixOptions(content, base.id).map((affix) => affix.id);

  it("proposes the slot's first item at the lowest rarity, or the item already there", () => {
    const lowest = content.rarities[0];
    if (!lowest) throw new Error("the data has no rarity");
    expect(draftFor(content, slotWithItems.id)).toEqual({
      item: base.id,
      rarity: lowest.id,
      affixes: options.slice(0, lowest.affixCount),
    });
    const worn = { item: base.id, rarity: "rare", affixes: options.slice(0, 2) };
    expect(draftFor(content, slotWithItems.id, worn)).toEqual(worn);
    expect(draftFor(content, "not-a-slot")).toBeNull();
  });

  it("gives every rarity its number of affixes, each one allowed on the item and none twice", () => {
    for (const rarity of content.rarities) {
      const draft = fitDraft(content, { item: base.id, rarity: rarity.id, affixes: [] });
      expect(draft.affixes, rarity.id).toHaveLength(Math.min(rarity.affixCount, options.length));
      expect(new Set(draft.affixes).size).toBe(draft.affixes.length);
      expect(draft.affixes.every((id) => options.includes(id))).toBe(true);
      // What the picker proposes is what the rules core accepts.
      if (draft.affixes.length === rarity.affixCount) {
        expect(withItem(content, blankBuild(content, 20), draft).ok, rarity.id).toBe(true);
      }
    }
  });

  it("keeps the affixes already chosen when the rarity changes, and drops what does not fit", () => {
    const chosen = options.slice(1, 3);
    expect(chosen).toHaveLength(2);
    const up = fitDraft(content, { item: base.id, rarity: "epic", affixes: chosen });
    expect(up.affixes.slice(0, 2)).toEqual(chosen);
    const down = fitDraft(content, { item: base.id, rarity: "uncommon", affixes: chosen });
    expect(down.affixes).toEqual(chosen.slice(0, 1));
    const junk = fitDraft(content, { item: base.id, rarity: "uncommon", affixes: ["nope"] });
    expect(junk.affixes).toEqual(options.slice(0, 1));
  });

  it("picking an affix the item already has swaps the two, so none is ever twice", () => {
    const [a, b, c] = options;
    if (!a || !b || !c) throw new Error("the item needs three affix options");
    const draft = { item: base.id, rarity: "rare", affixes: [a, b] };
    expect(withDraftAffix(draft, 0, c).affixes).toEqual([c, b]);
    expect(withDraftAffix(draft, 0, b).affixes).toEqual([b, a]);
    expect(withDraftAffix(draft, 1, b).affixes).toEqual([a, b]);
    expect(draft.affixes).toEqual([a, b]);
  });
});

describe("where an edited build goes", () => {
  it("an untouched preset stays that preset, and nothing is saved", () => {
    const library = createLibrary(memoryStorage());
    const build = preset("mage-fire");
    expect(slotForBuild(content, library, { ...build, skills: { ...build.skills } })).toEqual({
      kind: "preset",
      id: "mage-fire",
    });
    expect(library.list()).toEqual([]);
  });

  it("a changed preset becomes a custom build with its own id, kept in the library", () => {
    const library = createLibrary(memoryStorage());
    const edited = withLevel(content, preset("mage-fire"), 14);
    if (!edited.ok) throw new Error(edited.error);
    expect(sameBuild(edited.build, preset("mage-fire"))).toBe(false);

    const slot = slotForBuild(content, library, edited.build);
    if (slot.kind !== "custom") throw new Error("expected a custom build");
    expect(slot.build.id).toBe("custom-1");
    expect(slot.build.level).toBe(14);
    expect(slot.build.description).toBeUndefined();
    expect(index.presets.has(slot.build.id)).toBe(false);
    expect(library.list()).toEqual([slot.build]);

    // Editing it again keeps its id; another changed preset gets the next one.
    const again = slotForBuild(content, library, { ...slot.build, name: "Vexa the Second" });
    expect(again).toMatchObject({ kind: "custom", build: { id: "custom-1" } });
    expect(library.list()).toHaveLength(1);
    expect(library.get("custom-1")?.name).toBe("Vexa the Second");
    const other = slotForBuild(content, library, { ...preset("thief-daggers"), name: "Other" });
    expect(other).toMatchObject({ kind: "custom", build: { id: "custom-2" } });
  });

  it("two builds are the same character whatever the order their skills were bought in", () => {
    const build = preset("warrior-sword-and-board");
    const reordered = {
      ...build,
      skills: Object.fromEntries(Object.entries(build.skills).reverse()),
    };
    expect(sameBuild(build, reordered)).toBe(true);
    expect(sameBuild(build, { ...build, loadout: [...build.loadout].reverse() })).toBe(false);
    expect(sameBuild(build, { ...build, name: "Somebody else" })).toBe(false);
  });
});

describe("the library of custom builds", () => {
  const build: CharacterBuild = { ...blankBuild(content, 5), id: "custom-1", name: "Mine" };

  it("keeps builds between visits", () => {
    const storage = memoryStorage();
    const library = createLibrary(storage);
    expect(library.persistent).toBe(true);
    library.save(build);
    library.save({ ...build, id: "custom-2" });
    library.save({ ...build, name: "Mine, renamed" });

    const next = createLibrary(storage);
    expect(next.list().map((b) => [b.id, b.name])).toEqual([
      ["custom-1", "Mine, renamed"],
      ["custom-2", "Mine"],
    ]);
    next.remove("custom-1");
    expect(
      createLibrary(storage)
        .list()
        .map((b) => b.id),
    ).toEqual(["custom-2"]);
    expect(next.get("custom-1")).toBeUndefined();
  });

  it("works in memory when storage is missing or refuses, and says it will not last", () => {
    for (const storage of [null, brokenStorage]) {
      const library = createLibrary(storage);
      expect(library.list()).toEqual([]);
      library.save(build);
      expect(library.get("custom-1")).toEqual(build);
      expect(library.persistent).toBe(false);
      library.remove("custom-1");
      expect(library.list()).toEqual([]);
    }
  });

  it("drops what a previous visit left that is not a build", () => {
    const saved = JSON.stringify([build, { id: "half" }, "junk", null, { ...build, name: "twin" }]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: saved })).list()).toEqual([build]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: "{not json" })).list()).toEqual([]);
    expect(createLibrary(memoryStorage({ [LIBRARY_KEY]: '{"a":1}' })).list()).toEqual([]);
  });

  it("numbers new builds past the ones it has, never with a preset's id", () => {
    const library = createLibrary(null);
    expect(freshBuildId(content, library)).toBe("custom-1");
    library.save(build);
    library.save({ ...build, id: "custom-3" });
    expect(freshBuildId(content, library)).toBe("custom-2");
    const crowded = { ...content, presets: [{ ...build, id: "custom-2" }] };
    expect(freshBuildId(crowded, library)).toBe("custom-4");
  });
});
