import { loadContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyRunCommand,
  broughtHome,
  createRun,
  emptyStore,
  gain,
  partyBuilds,
  pay,
} from "../../src/index.ts";

const content = loadContent();
const territory = content.territories.find((t) => Object.keys(t.supplies).length > 0)!;
const kit = content.supplies.find((s) => s.use.kind === "survey")!.id;
const party = partyBuilds(content, content.parties[0]!.id);

describe("what the player owns in town", () => {
  it("somebody new has a few coins and an empty store", () => {
    const store = emptyStore(content);
    expect(store.gold).toBe(content.rules.money.start);
    expect([store.items, store.materials, store.supplies, store.surveys]).toEqual([[], {}, {}, 0]);
  });

  it("whatever comes in is added to what is there, and the old store stays as it was", () => {
    const item = { item: "dagger", rarity: "common", affixes: [] };
    const before = { ...emptyStore(content), gold: 5, materials: { cloth: 1 } };
    const after = gain(before, { gold: 7, items: [item], materials: { cloth: 2 }, surveys: 1 });
    expect(after).toEqual({
      gold: 12,
      items: [item],
      materials: { cloth: 3 },
      supplies: {},
      surveys: 1,
    });
    expect(before.materials).toEqual({ cloth: 1 });
  });

  it("what one can't pay for costs nothing, and says what is missing", () => {
    const store = { ...emptyStore(content), gold: 10, materials: { cloth: 2 }, surveys: 1 };
    const error = (cost: Parameters<typeof pay>[2]) => {
      const paid = pay(content, store, cost);
      return paid.ok ? null : paid.error;
    };
    expect(error({ gold: 11 })).toBe("That costs 11 gold, and you have 10 gold.");
    expect(error({ materials: { cloth: 3 } })).toBe("That takes 3 Cloth, and you have 2.");
    expect(error({ surveys: 2 })).toBe("That takes 2 surveyed rooms, and you have 1.");
    const paid = pay(content, store, { gold: 10, materials: { cloth: 2 }, surveys: 1 });
    expect(paid).toEqual({
      ok: true,
      store: { gold: 0, items: [], materials: {}, supplies: {}, surveys: 0 },
    });
  });
});

describe("what comes home from a run", () => {
  const begin = (supplies?: Record<string, number>) =>
    createRun(content, { territory: territory.id, party, seed: 3, ...(supplies && { supplies }) });

  it("the pack does, and what the guild lent for the run does not", () => {
    const state = begin();
    expect(broughtHome(state)).toEqual({ items: [], materials: {}, supplies: {}, surveys: 0 });
    const item = { item: "dagger", rarity: "common", affixes: [] };
    const full = { ...state, pack: { items: [item], materials: { bone: 2 }, surveys: 1 } };
    expect(broughtHome(full)).toEqual({ ...full.pack, supplies: {} });
  });

  it("supplies brought from town are there in the dungeon, and go home if they were not needed", () => {
    const lent = territory.supplies[kit] ?? 0;
    let state = begin({ [kit]: 1 });
    expect(state.supplies[kit]).toBe(lent + 1);
    expect(broughtHome(state).supplies).toEqual({ [kit]: 1 });
    // The first one used is a lent one.
    const used = applyRunCommand(content, state, { type: "useSupply", supply: kit });
    expect(used.ok).toBe(true);
    if (used.ok) state = used.state;
    expect(broughtHome(state).supplies).toEqual(lent > 0 ? { [kit]: 1 } : {});
  });
});
