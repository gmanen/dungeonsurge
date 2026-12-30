import type { Quest, QuestLog } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyRunCommand,
  broughtHome,
  countIn,
  createRun,
  dropQuest,
  emptyStore,
  gain,
  handIn,
  lentFor,
  newQuests,
  pinBoards,
  questProgress,
  questsAfter,
  questsFor,
  questWords,
  takeQuest,
  withFirst,
  xpToNext,
  type RunState,
} from "../../src/index.ts";
import { copyOf } from "../../src/run/shared.ts";
import { content, contentWith } from "../helpers.ts";
import { starterParty } from "../run/helpers.ts";

const FIRST = { territory: content.registration.territory, level: 1 };
const CELLARS = { territory: "market-cellars", level: 2 };
const all = (log: QuestLog): Quest[] => Object.values(log.boards).flat();
const begun = (seed: number, place = CELLARS): QuestLog => questsFor(content, seed, place);
const template = (id: string) => content.quests.templates.find((t) => t.id === id)!;

/** A quest of a template, taken. */
const having = (id: string, target = "", count = 1, done = 0): QuestLog => ({
  ...begun(1),
  taken: [
    {
      id: "mine",
      template: id,
      target,
      count,
      title: 0,
      text: 0,
      reward: { gold: 50, xp: 30 },
      done,
    },
  ],
});
const run = (change: (state: RunState) => void = () => {}): RunState => {
  const state = copyOf(
    createRun(content, { territory: "market-cellars", party: starterParty(), seed: 3 }),
  );
  state.outcome = "extracted";
  change(state);
  return state;
};
const mine = (log: QuestLog): Quest => log.taken[0]!;

describe("the guilds' boards", () => {
  it("show somebody new one quest only: to locate Hask", () => {
    const log = newQuests(content, 1, FIRST);
    expect(all(log).map((q) => q.template)).toEqual([content.quests.first]);
    expect(questWords(content, all(log)[0]!)).toMatchObject({
      guild: "adventurers",
      title: "Locate Hask",
    });
  });

  it("have work at every guild after that, never twice the same, and never the first quest again", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const log = begun(seed);
      for (const guild of content.guilds) {
        const board = log.boards[guild.id]!;
        expect(board.length).toBeGreaterThan(0);
        expect(board.length).toBeLessThanOrEqual(content.quests.perBoard);
        expect(new Set(board.map((q) => q.template)).size).toBe(board.length);
        for (const q of board) expect(template(q.template).guild).toBe(guild.id);
      }
      expect(all(log).map((q) => q.template)).not.toContain(content.quests.first);
      expect(new Set(all(log).map((q) => q.id)).size).toBe(all(log).length);
    }
  });

  it("only ask for what can be where the door leads", () => {
    const asked = (territory: string) =>
      new Set(
        Array.from({ length: 60 }, (_, seed) => all(begun(seed, { territory, level: 2 })))
          .flat()
          .map((q) => q.target),
      );
    // Skeletons and spiders live in the cellars; nothing there wants a room of the first run.
    expect(asked("market-cellars")).toContain("spiders");
    expect(asked("market-cellars")).not.toContain("hask-hall");
  });

  it("are the same for the same seed, and change after every run", () => {
    expect(begun(7)).toEqual(begun(7));
    const next = pinBoards(content, begun(7), CELLARS);
    expect(all(next).map((q) => q.id)).not.toEqual(all(begun(7)).map((q) => q.id));
  });

  it("pay more to a character of a higher level", () => {
    const gold = (level: number) =>
      all(begun(3, { ...CELLARS, level })).reduce((sum, q) => sum + q.reward.gold, 0);
    expect(gold(10)).toBeGreaterThan(gold(1));
    for (const q of all(begun(3))) expect(q.reward.gold % content.quests.goldStep).toBe(0);
  });

  it("offer a template with levels only to characters of these levels", () => {
    const only = contentWith((c) => {
      for (const t of c.quests.templates) if (t.guild === "tailors") t.levels = { min: 5 };
    });
    expect(questsFor(only, 1, { ...CELLARS, level: 4 }).boards.tailors).toEqual([]);
    expect(questsFor(only, 1, { ...CELLARS, level: 5 }).boards.tailors).not.toEqual([]);
  });

  it("say every quest in full sentences: no blank is left open", () => {
    for (let seed = 1; seed <= 60; seed++)
      for (const q of all(begun(seed))) {
        const words = questWords(content, q)!;
        expect(`${words.title} ${words.text} ${words.task}`).not.toMatch(/[{}]|undefined/);
      }
  });
});

describe("taking a quest", () => {
  it("takes the notice down, and nobody is offered the like of it meanwhile", () => {
    const log = begun(5);
    const quest = log.boards.adventurers![0]!;
    const took = takeQuest(content, log, quest.id);
    if (!took.ok) throw new Error(took.error);
    expect(took.log.taken).toEqual([quest]);
    expect(all(took.log)).not.toContainEqual(quest);
    expect(takeQuest(content, took.log, quest.id)).toEqual({
      ok: false,
      error: "That notice is gone.",
    });
    let later = took.log;
    for (let i = 0; i < 20; i++) {
      later = pinBoards(content, later, CELLARS);
      expect(all(later).map((q) => q.template)).not.toContain(quest.template);
    }
  });

  it("has a limit, and says so", () => {
    let log = begun(5);
    for (const q of all(log).slice(0, content.quests.most)) {
      const took = takeQuest(content, log, q.id);
      if (took.ok) log = took.log;
    }
    expect(log.taken).toHaveLength(content.quests.most);
    expect(takeQuest(content, log, all(log)[0]!.id)).toEqual({
      ok: false,
      error: "You have 4 quests already. Finish one, or give one up.",
    });
  });

  it("can be undone; the first quest goes back to its board", () => {
    const dropped = dropQuest(content, having("walk-the-halls", "", 8), "mine");
    expect(dropped.ok && dropped.log.taken).toEqual([]);
    const first = withFirst(content, newQuests(content, 1, FIRST));
    expect(all(first)).toEqual([]);
    const back = dropQuest(content, first, mine(first).id);
    expect(back.ok && all(back.log).map((q) => q.template)).toEqual([content.quests.first]);
  });

  it("happens by itself for the first quest when somebody goes down without a look at the board", () => {
    const first = withFirst(content, newQuests(content, 1, FIRST));
    expect(mine(first).template).toBe(content.quests.first);
    expect(withFirst(content, first)).toBe(first);
    expect(withFirst(content, begun(1)).taken).toEqual([]);
  });
});

describe("what a run counts for a quest", () => {
  const counted = (log: QuestLog, change?: (state: RunState) => void) =>
    countIn(content, mine(log), run(change));

  it("things located, of the kind asked for", () => {
    expect(
      counted(having("locate-treasure-rooms", "treasure-room", 2), (s) => {
        const at = { q: 0, r: 0 };
        s.finds = [
          { kind: "treasure-room", at },
          { kind: "trap", at },
        ];
      }),
    ).toBe(1);
  });
  it("the room one was sent to, once somebody has been in it", () => {
    const loft = having("locate-hask", "weavers-loft");
    const room = (s: RunState) =>
      Object.values(s.map.rooms).find((r) => r.template === "weavers-loft")!;
    expect(counted(loft, (s) => (room(s).seen = true))).toBe(0);
    expect(counted(loft, (s) => (room(s).visited = true))).toBe(1);
  });
  it("rooms are surveyed with kits the guild lends, one for each that is missing, and none comes home", () => {
    const asked = having("survey-rooms", "", 3, 1);
    const kit = template("survey-rooms").lends!;
    expect(lentFor(content, asked)).toEqual({ [kit]: 2 });
    expect(lentFor(content, having("survey-rooms", "", 3, 3))).toEqual({});
    const given = { territory: "market-cellars", party: starterParty(), seed: 3 };
    const before = createRun(content, given).supplies[kit] ?? 0;
    const state = createRun(content, {
      ...given,
      supplies: { [kit]: 1 },
      lent: lentFor(content, asked),
    });
    expect(state.supplies[kit]).toBe(before + 3);
    // The party's own is still theirs after it.
    expect(broughtHome(state).supplies).toEqual({ [kit]: 1 });
    const used = applyRunCommand(content, state, { type: "useSupply", supply: kit });
    expect(used.ok && countIn(content, mine(asked), used.state)).toBe(1);
  });

  it("rooms walked through, rooms surveyed and chests opened", () => {
    const rooms = (s: RunState) => Object.values(s.map.rooms);
    const two = (field: "visited" | "surveyed") => (s: RunState) =>
      rooms(s).forEach((r, i) => (r[field] = i < 2));
    expect(counted(having("walk-the-halls", "", 9), two("visited"))).toBe(2);
    expect(counted(having("survey-rooms", "", 3), two("surveyed"))).toBe(2);
    expect(counted(having("jewelers-chests", "", 3))).toBe(0);
    expect(
      counted(having("jewelers-chests", "", 3), (s) => {
        s.map.props.find((p) => p.prop === "chest")!.used = true;
      }),
    ).toBe(1);
  });
  it("monsters that are down, of the kind asked for", () => {
    const spiders = having("leather-spiders", "spiders", 5);
    expect(counted(spiders)).toBe(0);
    const down = (s: RunState) => {
      for (const g of s.groups) for (const m of g.monsters) m.down = true;
    };
    const asked = content.quests.templates
      .flatMap(({ goal }) => (goal.kind === "defeat" ? (goal.prey ?? []) : []))
      .find((p) => p.id === "spiders")!.monsters;
    const there = run()
      .groups.flatMap((g) => g.monsters)
      .filter((m) => asked.includes(m.monster)).length;
    expect(there).toBeGreaterThan(0);
    expect(counted(spiders, down)).toBe(there);
  });
  it("the boss, once it is beaten", () => {
    expect(counted(having("to-the-far-end"))).toBe(0);
    expect(counted(having("to-the-far-end"), (s) => (s.complete = true))).toBe(1);
  });

  it("adds up over several runs, but never beyond what was asked", () => {
    const visited = run((s) => Object.values(s.map.rooms).forEach((r) => (r.visited = true)));
    const rooms = Object.keys(visited.map.rooms).length;
    const once = questsAfter(content, having("walk-the-halls", "", rooms + 1), visited);
    expect(mine(once).done).toBe(rooms);
    expect(mine(questsAfter(content, once, visited)).done).toBe(rooms + 1);
  });

  it("counts for nothing when nobody comes back to tell, but for a first run that is won", () => {
    const boss = having("to-the-far-end");
    const lost = run((s) => Object.assign(s, { complete: true, outcome: "wiped" }));
    expect(mine(questsAfter(content, boss, lost)).done).toBe(0);
    const first = { ...lost, territory: FIRST.territory, outcome: null };
    expect(mine(questsAfter(content, boss, first)).done).toBe(1);
  });
});

describe("handing a quest in", () => {
  const party = starterParty();
  const store = emptyStore(content);

  it("is refused before it is done", () => {
    expect(
      handIn(content, having("walk-the-halls", "", 8, 7), "mine", store, party, "market-cellars"),
    ).toEqual({ ok: false, error: "That isn't done yet." });
  });

  it("pays gold, and everybody in the party learns from it, up to a new level", () => {
    const log = having("walk-the-halls", "", 8, 8);
    const near = party.map((b) => ({ ...b, xp: xpToNext(content, b.level) - 10 }));
    const paid = handIn(content, log, "mine", store, near, "market-cellars");
    if (!paid.ok) throw new Error(paid.error);
    expect(paid.store.gold).toBe(store.gold + 50);
    expect(paid.party.map((b) => [b.level, b.xp])).toEqual(party.map((b) => [b.level + 1, 20]));
    expect(paid.log.taken).toEqual([]);
    expect(paid.log.boards).toEqual(log.boards);
  });

  it("takes the materials that were asked for out of the store, and no more", () => {
    const log = having("smiths-iron", "iron-scrap", 5);
    const few = gain(store, { materials: { "iron-scrap": 4 } });
    expect(questProgress(content, mine(log), { store: few })).toBe(4);
    expect(handIn(content, log, "mine", few, party, "market-cellars").ok).toBe(false);
    const enough = gain(store, { materials: { "iron-scrap": 7 } });
    const paid = handIn(content, log, "mine", enough, party, "market-cellars");
    expect(paid.ok && paid.store.materials["iron-scrap"]).toBe(2);
  });

  it("opens every board once the first quest is done", () => {
    const first = withFirst(content, newQuests(content, 1, FIRST));
    const found: QuestLog = { ...first, taken: [{ ...mine(first), done: 1 }] };
    const paid = handIn(content, found, mine(found).id, store, party, "market-cellars");
    if (!paid.ok) throw new Error(paid.error);
    expect(paid.log.begun).toBe(true);
    for (const guild of content.guilds) expect(paid.log.boards[guild.id]).not.toEqual([]);
  });
});

describe("how far a quest is during a run", () => {
  it("counts earlier runs and this one, and what is in the pack for things to be brought", () => {
    const state = run((s) => {
      s.pack.materials = { "iron-scrap": 2 };
      Object.values(s.map.rooms).forEach((r, i) => (r.visited = i < 3));
    });
    const halls = mine(having("walk-the-halls", "", 8, 4));
    expect(questProgress(content, halls, { run: state })).toBe(7);
    const iron = mine(having("smiths-iron", "iron-scrap", 5));
    const store = gain(emptyStore(content), { materials: { "iron-scrap": 1 } });
    expect(questProgress(content, iron, { store, run: state })).toBe(3);
  });
});
