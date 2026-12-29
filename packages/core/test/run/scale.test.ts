import type { CharacterBuild } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  createRng,
  createRun,
  fitRun,
  rollLoot,
  usualDifficulty,
  type RunState,
} from "../../src/index.ts";
import { crowd, scaledSpec } from "../../src/run/scale.ts";
import { searchForCraft } from "../../src/run/craft.ts";
import { draft, type Ctx } from "../../src/run/shared.ts";
import { monsterUnitSpec } from "../../src/encounter/monster.ts";
import { contentWith } from "../helpers.ts";
import { asciiMap, content, play, runOn, starterParty, TERRITORY } from "./helpers.ts";

const usual = usualDifficulty(content).id;
/** From the easiest to the hardest. */
const byLevels = [...content.difficulties].sort((a, b) => a.levels - b.levels);
const easiest = byLevels[0]!.id;
const hardest = byLevels.at(-1)!.id;
const newcomers = content.territories.find((t) => t.newcomers)!.id;

/** The player's character at `level`, with so many companions. */
const partyOf = (level: number, companions = 3): CharacterBuild[] =>
  starterParty()
    .slice(0, companions + 1)
    .map((b, i) => (i === 0 ? { ...b, level } : b));
const fit = (level: number, companions = 3, difficulty = usual) =>
  fitRun(content, { territory: TERRITORY, party: partyOf(level, companions), difficulty })!;
const run = (companions: number, difficulty: string, seed: number): RunState =>
  createRun(content, { territory: TERRITORY, party: partyOf(12, companions), difficulty, seed });
const monstersIn = (s: RunState): number => s.groups.reduce((n, g) => n + g.monsters.length, 0);
/** Over several dungeons, as the numbers of a single one are rounded by chance. */
const crowdOf = (companions: number, difficulty: string): number =>
  [1, 2, 3, 4, 5].reduce((n, seed) => n + monstersIn(run(companions, difficulty, seed)), 0);

describe("a run fits whoever goes in", () => {
  it("at its own level, with a full party, a territory is as it was made", () => {
    const level = content.territories.find((t) => t.id === TERRITORY)!.level;
    expect(fit(level)).toMatchObject({ monsters: 1, scale: { levels: 0, health: 1, damage: 1 } });
  });

  it("monsters grow with the level of the player's character, and are worth more XP", () => {
    const [low, high] = [fit(2).scale, fit(20).scale];
    expect(high.health).toBeGreaterThan(low.health);
    expect(high.damage).toBeGreaterThan(low.damage);
    const spec = monsterUnitSpec(content, content.monsters[0]!.id);
    const [weak, strong] = [scaledSpec(spec, low), scaledSpec(spec, high)];
    expect(strong.level).toBeGreaterThan(weak.level);
    expect(strong.maxHp).toBeGreaterThan(weak.maxHp);
    expect(strong.attack.damage).toBeGreaterThan(weak.attack.damage);
  });

  it("companions' own levels change nothing: it goes by the player's character", () => {
    const party = partyOf(5).map((b, i) => (i === 0 ? b : { ...b, level: 20 }));
    expect(fitRun(content, { territory: TERRITORY, party, difficulty: usual })).toEqual(fit(5));
  });

  it("fewer companions meet fewer monsters, and weaker ones", () => {
    for (let n = 1; n < content.rules.party.size; n++) {
      expect(fit(12, n - 1).scale.health).toBeLessThanOrEqual(fit(12, n).scale.health);
      expect(crowdOf(n - 1, usual)).toBeLessThan(crowdOf(n, usual));
    }
  });

  it("the player's choice makes the monsters more and stronger", () => {
    expect(fit(12, 3, hardest).scale.level).toBeGreaterThan(fit(12, 3, easiest).scale.level);
    expect(crowdOf(3, hardest)).toBeGreaterThan(crowdOf(3, easiest));
  });

  it("on the hardest more monsters may strike a party at once, on the usual as many as ever", () => {
    expect(fit(12, 3, usual).scale.pressure).toEqual({ more: 0, apart: 1 });
    const { more, apart } = fit(12, 3, hardest).scale.pressure;
    expect(more).toBeGreaterThan(0);
    expect(apart).toBeLessThan(1);
  });

  it("the same seed is the same dungeon wherever the way is as long", () => {
    const [a, b] = [run(3, easiest, 7), run(0, usual, 7)];
    expect(a.map.floor).toEqual(b.map.floor);
    // Who comes along only changes which doors for a craft there are.
    expect(a.map.props).toEqual(run(3, usual, 7).map.props);
    expect(run(3, hardest, 7)).toEqual(run(3, hardest, 7));
  });

  it("the hardest run is a longer way, with several rests spread along it and never two in a row", () => {
    const way = (s: RunState) => Object.values(s.map.rooms).filter((r) => r.path.main);
    const index = new Map(content.rooms.map((r) => [r.id, r]));
    const rests = (s: RunState): number[] =>
      way(s).flatMap((r, i) => (i > 0 && index.get(r.template)?.camp ? [i] : []));
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const [short, long] = [run(3, usual, seed), run(3, hardest, seed)];
      expect(way(long).length).toBeGreaterThan(way(short).length);
      expect(rests(short)).toHaveLength(1);
      const at = rests(long);
      expect(at.length).toBeGreaterThanOrEqual(3);
      expect(at.every((n, i) => i === 0 || n - at[i - 1]! >= 2)).toBe(true);
      // The boss still waits at the end of it.
      expect(index.get(long.map.rooms[long.map.end]!.template)?.boss).toBe(true);
    }
  });

  it("only the hardest run has elites on the way: each in a group of its own, with a name of its own, none in the first", () => {
    const made = (s: RunState) =>
      s.groups.flatMap((g, i) => g.monsters.flatMap((m) => (m.elite?.toughness ? [{ m, i }] : [])));
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      expect(made(run(3, usual, seed))).toEqual([]);
      const elites = made(run(3, hardest, seed));
      expect(elites.length).toBeGreaterThan(0);
      expect(elites.every(({ i }) => i > 0)).toBe(true);
      expect(new Set(elites.map(({ i }) => i)).size).toBe(elites.length);
      expect(new Set(elites.map(({ m }) => m.elite!.name)).size).toBe(elites.length);
    }
  });

  it("an elite can do what its kind can't, and stands longer", () => {
    for (const kind of content.elites) {
      const elite = { name: kind.names[0]!, extraSkills: kind.extraSkills };
      for (const id of kind.monsters) {
        const plain = monsterUnitSpec(content, id);
        const spec = monsterUnitSpec(content, id, { ...elite, toughness: kind.toughness });
        expect(spec.loadout.length).toBeGreaterThan(plain.loadout.length);
        expect(spec.maxHp).toBeGreaterThan(monsterUnitSpec(content, id, elite).maxHp);
      }
    }
  });

  it("the hardest run gives fewer draughts and rations, and as many of the other supplies", () => {
    const heals = new Set(
      content.supplies.filter((s) => ["heal", "rest"].includes(s.use.kind)).map((s) => s.id),
    );
    const count = (s: RunState, healing: boolean) =>
      Object.entries(s.supplies).reduce((n, [id, k]) => n + (heals.has(id) === healing ? k : 0), 0);
    const [as, less] = [run(3, usual, 1), run(3, hardest, 1)];
    expect(count(less, true)).toBeLessThan(count(as, true));
    expect(count(less, false)).toBe(count(as, false));
    // What was lent for the run is what goes back after it.
    expect(less.lent).toEqual(less.supplies);
  });

  it("the boss always comes, once, however few go in, and nobody stands in anybody's place", () => {
    const bosses = (s: RunState): number =>
      s.groups
        .flatMap((g) => g.monsters)
        .filter((m) => m.elite?.boss ?? content.monsters.find(({ id }) => id === m.monster)?.boss)
        .length;
    const made = createRun(content, { territory: TERRITORY, party: partyOf(12), seed: 3 });
    for (const [companions, difficulty] of [
      [0, easiest],
      [3, hardest],
    ] as const) {
      const s = run(companions, difficulty, 3);
      expect(bosses(s)).toBe(bosses(made));
      expect(s.groups.every((g) => g.monsters.length > 0)).toBe(true);
      const homes = s.groups.flatMap((g) => g.monsters.map((m) => `${m.home.q},${m.home.r}`));
      expect(new Set(homes).size).toBe(homes.length);
    }
  });

  it("a group never loses the one the others wait for", () => {
    const { map, groups } = createRun(content, {
      territory: TERRITORY,
      party: partyOf(12),
      seed: 3,
    });
    const few = crowd(content, map, groups, 0.01, createRng(1));
    few.forEach((g, i) => expect(g.monsters[0]).toEqual(groups[i]!.monsters[0]));
  });

  it("the first run stays as it was made, whatever is asked for", () => {
    const party = partyOf(1, 0);
    expect(fitRun(content, { territory: newcomers, party, difficulty: hardest })).toBeNull();
    expect(
      createRun(content, { territory: newcomers, party, difficulty: hardest, seed: 2 }),
    ).toEqual(createRun(content, { territory: newcomers, party, seed: 2 }));
  });
});

describe("a harder run is worth more", () => {
  const found = (difficulty: string) => {
    const rng = createRng(9);
    const { scale } = fit(12, 3, difficulty);
    const items = Array.from({ length: 400 }, () => rollLoot(content, "chest", rng, scale).items);
    const all = items.flat();
    return { all: all.length, fine: all.filter((i) => i.affixes.length > 0).length / all.length };
  };

  it("more is found, and more of it is fine", () => {
    const [easy, hard] = [found(easiest), found(hardest)];
    expect(hard.all).toBeGreaterThan(easy.all);
    expect(hard.fine).toBeGreaterThan(easy.fine);
  });

  it("a higher level finds more too", () => {
    expect(fit(20).scale.loot).toBeGreaterThan(fit(2).scale.loot);
    expect(fit(20).scale.rarity).toBeGreaterThan(fit(2).scale.rarity);
  });
});

describe("companions find materials for their own craft", () => {
  const always = contentWith((c) => {
    c.rules.run.craftFinds.chance = 1;
  });
  /** The entrance, a store room nobody guards and a nest with one rat. */
  const made = asciiMap(["#############", "#@.........a.", "#..........b.", "#############"], {
    rooms: [
      { id: "start", template: "stair", at: "@" },
      { id: "store", template: "store", at: "a", radius: 2 },
    ],
  });
  const crafted = (): CharacterBuild[] =>
    starterParty().map((b) => {
      const craft = content.companions.find((p) => p.id === b.id)?.craft;
      return craft === undefined ? b : { ...b, craft };
    });
  const start = (scaled = true): RunState => ({
    ...runOn(made, { party: crafted() }),
    scale: scaled ? fit(12).scale : null,
  });
  const search = (state: RunState): Ctx => {
    const ctx: Ctx = { content: always, s: draft(state), rng: createRng(4), events: [] };
    searchForCraft(ctx);
    return ctx;
  };

  it("each finds only what their craft works with, and it goes into the pack", () => {
    const { s, events } = search(start());
    const event = events.find((e) => e.type === "craftFound")!;
    expect(event.finds.map((f) => f.member)).toEqual([1, 2, 3]);
    let total = 0;
    for (const { member, materials } of event.finds)
      for (const [id, n] of Object.entries(materials)) {
        total += n;
        expect(content.materials.find((m) => m.id === id)!.crafts).toContain(
          s.party[member]!.build.craft,
        );
      }
    expect(Object.values(s.pack.materials).reduce((a, b) => a + b, 0)).toBe(total);
  });

  it("whoever is down finds nothing, and a player alone finds nothing", () => {
    const state = start();
    const down = { ...state, party: state.party.map((m, i) => ({ ...m, downed: i === 1 })) };
    const event = search(down).events.find((e) => e.type === "craftFound")!;
    expect(event.finds.map((f) => f.member)).toEqual([2, 3]);
    expect(search({ ...state, party: state.party.slice(0, 1) }).events).toEqual([]);
  });

  it("nothing is found where the run does not fit itself to the party", () => {
    expect(search(start(false)).events).toEqual([]);
  });

  it("they look around in a room nobody guards, once", () => {
    // Chance decides who finds something: over a few seeds, somebody does.
    const events = [1, 2, 3, 4, 5, 6].map((seed) => {
      const state = { ...runOn(made, { party: crafted(), seed }), scale: fit(12).scale };
      return play(state, 12, { goTo: made.at("a") }).events;
    });
    for (const one of events)
      expect(one.filter((e) => e.type === "craftFound").length).toBeLessThanOrEqual(1);
    expect(events.flat().some((e) => e.type === "craftFound")).toBe(true);
  });

  it("somebody waiting for a choice at an odd encounter does not keep them from it", () => {
    const events = [1, 2, 3, 4, 5, 6].map((seed) => {
      const run = runOn(made, { party: crafted(), seed });
      const rat = run.groups[0]!;
      const waiting = { ...rat, id: "waiting", room: "store", state: "hidden" as const };
      const state = { ...run, groups: [...run.groups, waiting], scale: fit(12).scale };
      return play(state, 12, { goTo: made.at("a") }).events;
    });
    expect(events.flat().some((e) => e.type === "craftFound")).toBe(true);
  });
});
