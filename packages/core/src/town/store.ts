/**
 * What the player owns in town (D2: what was brought out of the dungeon is theirs for good): money, and
 * a store of gear, materials, supplies and surveys. It stays there between runs. Everything that pays
 * the player goes through `gain`, everything that costs them through `pay`.
 */
import { moneyText, indexContent, type Content, type TownStore } from "@dungeonsurge/content";
import { addCounts } from "../run/loot.ts";
import { copyOf } from "../run/shared.ts";
import type { RunState } from "../run/types.ts";

/** What somebody new has: a few coins and an empty store. */
export const emptyStore = (content: Content): TownStore => ({
  gold: content.rules.money.start,
  items: [],
  materials: {},
  supplies: {},
  surveys: 0,
});

/** The store with all of this added. */
export function gain(store: TownStore, what: Partial<TownStore>): TownStore {
  return {
    gold: store.gold + (what.gold ?? 0),
    items: [...store.items, ...copyOf(what.items ?? [])],
    materials: addCounts(store.materials, what.materials ?? {}),
    supplies: addCounts(store.supplies, what.supplies ?? {}),
    surveys: store.surveys + (what.surveys ?? 0),
  };
}

export type StoreEdit = { ok: true; store: TownStore } | { ok: false; error: string };

/** The store without what something costs, or a sentence that says what is missing. */
export function pay(
  content: Content,
  store: TownStore,
  cost: Partial<Pick<TownStore, "gold" | "materials" | "surveys">>,
): StoreEdit {
  const { gold = 0, surveys = 0 } = cost;
  const needed = Object.entries(cost.materials ?? {}).filter(([, n]) => n > 0);
  if (store.gold < gold)
    return {
      ok: false,
      error: `That costs ${moneyText(content, gold)}, and you have ${moneyText(content, store.gold)}.`,
    };
  for (const [id, n] of needed) {
    const has = store.materials[id] ?? 0;
    const name = indexContent(content).materials.get(id)?.name ?? id;
    if (has < n) return { ok: false, error: `That takes ${n} ${name}, and you have ${has}.` };
  }
  if (store.surveys < surveys)
    return {
      ok: false,
      error: `That takes ${surveys} surveyed rooms, and you have ${store.surveys}.`,
    };
  const materials = { ...store.materials };
  for (const [id, n] of needed) {
    materials[id] = (materials[id] ?? 0) - n;
    if (materials[id] === 0) delete materials[id];
  }
  return {
    ok: true,
    store: { ...store, gold: store.gold - gold, materials, surveys: store.surveys - surveys },
  };
}

/** The supplies the party takes along from town: some of each, up to `rules.run.carry`. */
export const packedFor = (content: Content, store: TownStore): Record<string, number> =>
  Object.fromEntries(
    Object.entries(store.supplies)
      .map(([id, n]) => [id, Math.min(n, content.rules.run.carry)] as const)
      .filter(([, n]) => n > 0),
  );

/** The store without the supplies the party has gone down with. */
export function withoutPacked(content: Content, store: TownStore): TownStore {
  const packed = packedFor(content, store);
  const left = Object.entries(store.supplies).map(
    ([id, n]) => [id, n - (packed[id] ?? 0)] as const,
  );
  return { ...store, supplies: Object.fromEntries(left.filter(([, n]) => n > 0)) };
}

/** What the party brings out of a run: the whole pack, and the supplies that were not lent for this run only. */
export function broughtHome(state: RunState): Omit<TownStore, "gold"> {
  const supplies = Object.fromEntries(
    Object.entries(state.supplies)
      .map(([id, n]) => [id, n - (state.lent[id] ?? 0)] as const)
      .filter(([, n]) => n > 0),
  );
  const { items, materials, surveys } = state.pack;
  return { items: copyOf(items), materials: { ...materials }, supplies, surveys };
}
