import { loadContent } from "@dungeonsurge/content";
import {
  blankForm,
  createRun,
  emptyStore,
  isTogether,
  packedFor,
  playRun,
  register,
  questsFor,
  runSummary,
  validateBuild,
  withFirst,
  type RunState,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { howFar, lineText, questLines } from "../src/quests/lines.ts";
import { nextLine } from "../src/guild/talk.ts";
import { the } from "../src/run/log.ts";
import { createLessons, lessonText } from "../src/run/lessons.ts";
import { nextSteps } from "../src/run/end.ts";
import { exploreHint } from "../src/run/text.ts";
import type { StorageLike } from "../src/setup/library.ts";
import { atBoard } from "../src/quests/desk.ts";
import {
  callingOf,
  loadStory,
  newStory,
  saveStory,
  signFor,
  STORY_KEY,
  storyAfter,
} from "../src/story.ts";

const content = loadContent();
const mina = register(content, { ...blankForm(content), name: "Mina" }, "mina");
const summaryOf = (state: RunState) => runSummary(content, state);
const box = (): StorageLike & { kept: Map<string, string> } => {
  const kept = new Map<string, string>();
  return { kept, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
};

describe("the story from the guild's desk on", () => {
  const begun = newStory(content, mina, 1);
  const { state } = playRun(content, { territory: begun.territory, party: begun.party, seed: 4 });
  const after = storyAfter(content, begun, state, runSummary(content, state));

  it("begins alone, with the door leading to the dungeon for newcomers", () => {
    expect(begun.party).toEqual([mina]);
    expect(content.territories.find((t) => t.id === begun.territory)?.newcomers).toBe(true);
  });

  it("a sign leads to the first quest, to the dungeon until that is done, and back to the board", () => {
    expect(signFor(content, begun)).toEqual({ text: "Quest board", board: "adventurers" });
    const first = begun.quests.boards["adventurers"]![0]!;
    const took = atBoard(content, begun, "take", first.id).story;
    expect(signFor(content, took)).toEqual({ text: "The dungeon" });
    const done = storyAfter(content, took, state, summaryOf(state));
    expect(signFor(content, done)).toEqual({ text: "Hand in your quest", board: "adventurers" });
    const paid = atBoard(content, done, "handIn", first.id).story;
    expect(signFor(content, paid)).toEqual({ text: "Market cellars" });
  });

  it("a sign leads whoever went down without a quest to the door, and once when it leads on", () => {
    const fell = storyAfter(content, begun, state, {
      ...runSummary(content, state),
      complete: false,
    });
    expect(signFor(content, fell)).toEqual({ text: "The dungeon" });
    expect(signFor(content, after)).toEqual({ text: "Market cellars" });
    const storage = box();
    saveStory(storage, { ...after, entered: true });
    expect(signFor(content, loadStory(content, storage)!)).toBeNull();
  });

  it("at level 10 a sign leads to the quest for a job, and whoever has done it becomes what they choose", () => {
    const paidFor = atBoard(
      content,
      storyAfter(content, atBoard(content, begun, "take", "q1").story, state, summaryOf(state)),
      "handIn",
      "q1",
    ).story;
    const [me, ...others] = paidFor.party;
    expect(callingOf(content, paidFor)).toBeUndefined();
    // Somebody whose story is older than the quest finds it when they come back.
    const storage = box();
    saveStory(storage, { ...paidFor, party: [{ ...me!, level: 10 }, ...others] });
    const grown = loadStory(content, storage)!;
    const calling = callingOf(content, grown)!;
    expect(signFor(content, grown)).toEqual({ text: "A new job", board: "adventurers" });
    const took = atBoard(content, grown, "take", calling.id).story;
    expect(callingOf(content, took)).toBeUndefined();
    const done = {
      ...took,
      quests: { ...took.quests, taken: took.quests.taken.map((q) => ({ ...q, done: q.count })) },
    };
    expect(atBoard(content, done, "handIn", calling.id)).toMatchObject({ ok: false, story: done });
    const { story, text } = atBoard(content, done, "handIn", calling.id, "acolyte");
    expect(text).toContain("Mina is an Acolyte from today");
    expect(story.party[0]).toMatchObject({ jobs: ["adventurer", "acolyte"], skills: me!.skills });
    expect(story.party.slice(1).map((b) => b.jobs)).toEqual(others.map((b) => b.jobs));
    expect(nextSteps(summaryOf(state), undefined, [], true)).toContain(
      "You can learn a new job: the guild's quest board says how.",
    );
  });

  it("how the player fought is kept with the story", () => {
    expect(after.party[0]!.habits?.close).toBeGreaterThan(0);
    expect(after.party[1]!.habits).toBeUndefined();
  });

  it("goes on with the companions met on the way, who stay who they are", () => {
    const met = content.meetings[0]!.members.map((m) => m.companion);
    expect(after.party.map((b) => b.id)).toEqual(["mina", ...met]);
    expect(after.party[0]!.level).toBeGreaterThan(mina.level);
  });

  it("the door leads on once the boss is beaten, and not before", () => {
    const further = {
      ...content,
      territories: content.territories.map((t) =>
        t.id === begun.territory ? { ...t, next: "upper-warrens" } : t,
      ),
    };
    const summary = runSummary(content, state);
    expect(storyAfter(further, begun, state, summary).territory).toBe("upper-warrens");
    expect(storyAfter(further, begun, state, { ...summary, complete: false }).territory).toBe(
      begun.territory,
    );
  });

  it("until the boss is beaten, the next try begins alone again, with their own sword", () => {
    const tried = playRun(content, {
      territory: begun.territory,
      party: begun.party,
      seed: 4,
      until: isTogether,
    }).state;
    expect(tried.party.length).toBeGreaterThan(1);
    const left = storyAfter(content, begun, tried, runSummary(content, tried));
    expect(left.party.map((b) => b.id)).toEqual(["mina"]);
    expect(left.territory).toBe(begun.territory);
    const worn = left.party[0]!.equipment.map((e) => e.item);
    expect(worn).toEqual(expect.arrayContaining(mina.equipment.map((e) => e.item)));
    expect(worn).not.toContain(content.meetings[0]!.gift!.item);
    const again = createRun(content, { ...left, seed: 5 });
    expect(again.party).toHaveLength(1);
    expect(again.meeting?.people).toHaveLength(content.meetings[0]!.members.length);
  });

  it("the boss beaten, it is done, even before they are out again", () => {
    const won = playRun(content, {
      territory: begun.territory,
      party: begun.party,
      seed: 4,
      until: (s) => s.complete,
    }).state;
    expect(won.outcome).toBeNull();
    expect(storyAfter(content, begun, won, runSummary(content, won)).party).toHaveLength(4);
  });

  it("is there again on the next visit", () => {
    const storage = box();
    expect(loadStory(content, storage)).toBeNull();
    saveStory(storage, after);
    expect(loadStory(content, storage)).toEqual(after);
  });

  it("one from an older version opens too, without what the game no longer knows", () => {
    const storage = box();
    const [me, ...others] = after.party;
    const gone = { item: "old-hat", rarity: "common", affixes: [] };
    const old = {
      ...me!,
      skills: { ...me!.skills, "old-trick": 1 },
      loadout: [...me!.loadout, "old-trick"],
      equipment: [...me!.equipment, gone],
    };
    // Before there was a store in town, and before companions had a craft.
    const { craft: _, ...odd } = others[0]!;
    storage.setItem(
      STORY_KEY,
      JSON.stringify({ party: [old, odd, ...others.slice(1)], territory: "old-cellar" }),
    );
    expect(loadStory(content, storage)).toEqual({
      party: after.party,
      territory: content.registration.territory,
      store: emptyStore(content),
      issued: begun.issued,
      quests: questsFor(content, 1, {
        territory: content.registration.territory,
        level: after.party[0]!.level,
      }),
    });
  });

  it("what the party brings out stays in town, run after run", () => {
    const item = { item: "dagger", rarity: "common", affixes: [] };
    const full = { ...state, pack: { items: [item], materials: { bone: 2 }, surveys: 1 } };
    const first = storyAfter(content, begun, full, runSummary(content, full));
    expect(first.store).toMatchObject({ gold: 30, items: [item], materials: { bone: 2 } });
    const second = storyAfter(content, first, full, runSummary(content, full));
    expect(second.store).toMatchObject({ items: [item, item], materials: { bone: 4 }, surveys: 2 });
    const storage = box();
    saveStory(storage, second);
    expect(loadStory(content, storage)).toEqual(second);
  });

  it("a pack that is lost brings nothing, and what is in town is safe", () => {
    const store = { ...emptyStore(content), materials: { cloth: 3 } };
    const lost = {
      ...state,
      territory: "market-cellars",
      complete: false,
      outcome: "wiped" as const,
      meeting: null,
      pack: { items: [], materials: { bone: 9 }, surveys: 0 },
    };
    const before = { ...after, store };
    expect(storyAfter(content, before, lost, runSummary(content, lost)).store).toEqual(store);
  });

  it("the gift of people who are still to be met is not kept in town", () => {
    const gift = content.meetings[0]!.gift!;
    const tried = playRun(content, {
      territory: begun.territory,
      party: begun.party,
      seed: 4,
      until: isTogether,
    }).state;
    const left = {
      ...tried,
      outcome: "extracted" as const,
      pack: { ...tried.pack, items: [gift] },
    };
    expect(storyAfter(content, begun, left, runSummary(content, left)).store.items).toEqual([]);
  });

  describe("quests", () => {
    const first = withFirst(content, begun.quests);
    const adventurers = content.guilds.find((g) => g.id === "adventurers")!.name;

    it("begin with Hask, and the first run finds him", () => {
      expect(questLines(content, first, {})).toEqual([
        {
          id: first.taken[0]!.id,
          task: "Find where Hask has settled",
          guild: adventurers,
          have: 0,
          of: 1,
          done: false,
          surveys: false,
        },
      ]);
      const back = storyAfter(content, { ...begun, quests: first }, state, summaryOf(state));
      expect(questLines(content, back.quests, {})).toMatchObject([{ have: 1, done: true }]);
    });

    it("say how far they are, with what the run under way has found", () => {
      const [quest] = first.taken;
      const log = {
        ...first,
        taken: [
          { ...quest!, template: "smiths-iron", target: "iron-scrap", count: 5 },
          { ...quest!, template: "gone" },
        ],
      };
      const store = { ...emptyStore(content), materials: { "iron-scrap": 1 } };
      const run = { ...state, pack: { ...state.pack, materials: { "iron-scrap": 2 } } };
      const [line, ...rest] = questLines(content, log, { store, run });
      expect(rest).toEqual([]);
      expect(lineText(line!)).toBe("Bring 5 pieces of iron scrap · 3 of 5");
      expect(howFar({ ...line!, done: true })).toBe("done");
    });

    it("that the game no longer knows are left out of an earlier story", () => {
      const storage = box();
      const [quest] = first.taken;
      const taken = [{ ...quest!, template: "gone" }, quest!];
      saveStory(storage, { ...begun, quests: { ...first, taken } });
      expect(loadStory(content, storage)?.quests.taken).toEqual([quest]);
    });

    it("are pinned up anew after a run, and not on the way through the city", () => {
      const done = {
        ...after,
        quests: questsFor(content, 1, { territory: "market-cellars", level: 4 }),
      };
      const ids = (story: typeof done) =>
        Object.values(story.quests.boards)
          .flat()
          .map((q) => q.id);
      const storage = box();
      saveStory(storage, done);
      expect(ids(loadStory(content, storage)!)).toEqual(ids(done));
      expect(ids(storyAfter(content, done, state, summaryOf(state)))).not.toEqual(ids(done));
    });
  });

  describe("a weapon that no job of theirs allows, from an earlier visit,", () => {
    const thing = (item: string) => ({ item, rarity: "common", affixes: [] });
    const opened = (worn: string[], stored: string[]) => {
      const storage = box();
      const me = { ...mina, equipment: worn.map(thing) };
      const store = { ...begun.store, items: stored.map(thing) };
      saveStory(storage, { ...begun, party: [me], store });
      const { party, store: now } = loadStory(content, storage)!;
      // They can go into the dungeon again.
      expect(validateBuild(content, party[0]!)).toEqual([]);
      return { worn: party[0]!.equipment.map((i) => i.item), stored: now.items.map((i) => i.item) };
    };

    it("waits in the store, and they take one from there that they can fight with", () => {
      expect(opened(["greatsword", "leather-boots"], ["dagger", "shortbow"])).toEqual({
        worn: ["leather-boots", "shortbow"],
        stored: ["dagger", "greatsword"],
      });
    });

    it("gives way to the one they began with when the store has none for them", () => {
      expect(opened(["mace", "wooden-shield"], ["shortbow"])).toEqual({
        worn: ["wooden-shield", "short-sword"],
        stored: ["shortbow", "mace"],
      });
    });

    it("is the only thing that changes hands", () => {
      expect(opened(["short-sword", "leather-boots"], ["spear"])).toEqual({
        worn: ["short-sword", "leather-boots"],
        stored: ["spear"],
      });
    });
  });

  describe("what the guild hands out since somebody signed up", () => {
    const thing = (item: string) => ({ item, rarity: "common", affixes: [] });
    /** Who signed up when the guild gave a sword and boots, and what they have in the store by now. */
    const visit = (worn: string[], stored: string[], issued?: string[]) => {
      const storage = box();
      const me = { ...mina, equipment: worn.map(thing) };
      const { issued: _, ...old } = begun;
      const story = { ...old, party: [me], store: { ...begun.store, items: stored.map(thing) } };
      saveStory(storage, issued ? { ...story, issued } : story);
      return { story: loadStory(content, storage)!, storage };
    };
    const has = (story: typeof begun) => ({
      worn: story.party[0]!.equipment.map((i) => i.item),
      stored: story.store.items.map((i) => i.item),
    });

    it("waits in the store: the shield that goes with the sword", () => {
      const { story } = visit(["short-sword", "leather-boots"], []);
      expect(has(story)).toEqual({
        worn: ["short-sword", "leather-boots"],
        stored: ["wooden-shield"],
      });
    });

    it("is not given to somebody who has a shield, worn or in the store", () => {
      const full = ["short-sword", "leather-boots"];
      expect(has(visit([...full, "tower-shield"], []).story).stored).toEqual([]);
      expect(has(visit(full, ["tower-shield"]).story).stored).toEqual(["tower-shield"]);
    });

    it("is given once: what they sold afterwards does not come back", () => {
      const { story, storage } = visit(["short-sword", "leather-boots"], []);
      saveStory(storage, { ...story, store: { ...story.store, items: [] } });
      expect(has(loadStory(content, storage)!).stored).toEqual([]);
    });

    it("nobody new needs it: they wear the whole set from the start", () => {
      const storage = box();
      const fresh = newStory(content, mina, 1);
      expect(fresh.party[0]!.equipment.map((i) => i.item)).toContain("wooden-shield");
      saveStory(storage, fresh);
      expect(loadStory(content, storage)!.store.items).toEqual([]);
    });
  });

  it("damaged, it counts as none", () => {
    const storage = box();
    for (const raw of ["{", '{"party":[]}', '{"party":[{"name":"Mina"}]}']) {
      storage.kept.set(STORY_KEY, raw);
      expect(loadStory(content, storage)).toBeNull();
    }
    expect(() => saveStory(null, after)).not.toThrow();
  });
});

describe("a talk that parts and comes together again", () => {
  const talk = [
    { id: "a", replies: [{ to: "b" }, { to: "c" }] },
    { id: "b", to: "d" },
    { id: "c" },
    { id: "d" },
  ];
  it("follows the answer, then what the line itself leads to, then the next line", () => {
    expect(nextLine(talk, 0, 1)).toBe(2);
    expect(nextLine(talk, 1)).toBe(3);
    expect(nextLine(talk, 2)).toBe(3);
    expect(nextLine(talk, 3)).toBeNull();
  });
});

describe("what newcomers are told", () => {
  const hero = {
    id: "mina",
    chain: ["cut", "back-cut", "follow-through"],
    heavy: "cross",
    special: "parry",
    loadout: ["first-aid"],
  };
  const struck = (move: string, unit = hero.id) => ({
    type: "moveStruck" as const,
    unit,
    move,
    hit: [],
  });

  it("in words for the hand they play with", () => {
    const aid = { name: "First Aid", heals: true };
    expect(lessonText("dodge", false, aid)).toContain("Space");
    expect(lessonText("dodge", true, aid)).not.toContain("Space");
    expect(lessonText("skill", true, aid)).toContain("Tap First Aid now that you are hurt.");
    expect(lessonText("skill", false, { name: "Stone Throw", heals: false })).toContain(
      "Press 1 for Stone Throw.",
    );
  });

  it("one thing in each fight, gone once it is done", () => {
    const lessons = createLessons();
    lessons.begin();
    expect(lessons.now).toBe("strike");
    lessons.watch([struck("cut"), struck("follow-through", "goblin")], hero);
    expect(lessons.now).toBe("strike");
    lessons.watch([struck("follow-through")], hero);
    expect(lessons.now).toBeNull();
    lessons.begin();
    expect(lessons.now).toBe("dodge");
  });

  it("what was not done comes again, and what they found out by themselves never does", () => {
    const lessons = createLessons();
    lessons.begin();
    lessons.watch([{ type: "dodged", unit: hero.id }], hero);
    lessons.end();
    expect(lessons.now).toBeNull();
    lessons.begin();
    expect(lessons.now).toBe("strike");
    lessons.watch([struck("follow-through")], hero);
    lessons.begin();
    expect(lessons.now).toBe("skill");
    lessons.watch([struck("first-aid")], hero);
    lessons.begin();
    expect(lessons.now).toBeNull();
  });

  it("the heavy attack and the trick of their weapon, if it has them", () => {
    const lessons = createLessons();
    lessons.watch([struck("follow-through"), { type: "dodged", unit: hero.id }], hero);
    lessons.begin(hero);
    expect(lessons.now).toBe("heavy");
    lessons.watch([struck("cross"), struck("first-aid")], hero);
    lessons.begin(hero);
    expect(lessons.now).toBe("special");
    const parry = { name: "", heals: false, special: { name: "Parry", parries: true } };
    expect(lessonText("special", false, parry)).toMatch(
      /^Right click or press F for Parry just before/,
    );
    lessons.watch([struck("parry")], hero);
    lessons.begin(hero);
    expect(lessons.now).toBeNull();
  });

  it("to drink when hurt", () => {
    const { state } = playRun(content, {
      territory: content.registration.territory,
      party: [mina],
      seed: 4,
      maxSeconds: 0,
    });
    const on = { ...state, outcome: null, complete: false };
    expect(exploreHint(content, on)).toBe("");
    const hurt = { ...on, party: [{ ...on.party[0]!, hp: 1 }] };
    expect(exploreHint(content, hurt)).toContain("draught");
  });
});

describe("rooms in sentences", () => {
  it("one that belongs to somebody needs no article", () => {
    expect(the("Hask's hall")).toBe("Hask's hall");
    expect(the("Rat nest")).toBe("the Rat nest");
    expect(the("The Crypt Gate")).toBe("the Crypt Gate");
    expect(the("smith's chest")).toBe("the smith's chest");
  });
});

describe("supplies of one's own, taken along", () => {
  const begun = newStory(content, mina, 1);
  const { carry } = content.rules.run;
  const owner = {
    ...begun,
    store: { ...begun.store, supplies: { "route-map": carry + 1 } },
  };
  const state = createRun(content, {
    ...owner,
    supplies: packedFor(content, owner.store),
    seed: 4,
  });
  const back = (outcome: "extracted" | "wiped") => {
    const ended = { ...state, supplies: { "route-map": carry - 1 }, lent: {}, outcome };
    return storyAfter(content, owner, ended, runSummary(content, ended)).store.supplies[
      "route-map"
    ];
  };

  it("what was not used comes home, to what had stayed there", () => {
    expect(back("extracted")).toBe(carry);
  });

  it("a lost run costs what was taken along, and only that", () => {
    expect(back("wiped")).toBe(1);
  });
});
