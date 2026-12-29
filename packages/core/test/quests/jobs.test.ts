import type { CharacterBuild, QuestLog } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  dropQuest,
  emptyStore,
  handIn,
  jobsFor,
  newQuests,
  pinBoards,
  questsFor,
  suggestJob,
  takeQuest,
  validateBuild,
  withHabits,
  withJobQuests,
} from "../../src/index.ts";
import { content } from "../helpers.ts";

const CELLARS = "market-cellars";
const FIRST = content.jobs.filter((j) => j.tier === 1);
const QUEST = FIRST[0]!.requirements.quest!;
const LEVEL = FIRST[0]!.requirements.level;

/** An adventurer with a sword, who has put points into these skills. */
const mina = (level: number, change: Partial<CharacterBuild> = {}): CharacterBuild => ({
  id: "mina",
  name: "Mina",
  level,
  jobs: ["adventurer"],
  skills: { "first-aid": 1 },
  loadout: ["first-aid"],
  equipment: [{ item: "short-sword", rarity: "common", affixes: [] }],
  ...change,
});
const boards = (me: CharacterBuild, seed = 1): QuestLog =>
  withJobQuests(
    content,
    questsFor(content, seed, { territory: CELLARS, level: me.level }),
    me,
    CELLARS,
  );
const calls = (log: QuestLog) =>
  Object.values(log.boards)
    .flat()
    .filter((q) => q.template === QUEST);
/** The quest for a job, taken and done. */
const done = (me: CharacterBuild): QuestLog => {
  const log = boards(me);
  const took = takeQuest(content, log, calls(log)[0]!.id);
  if (!took.ok) throw new Error(took.error);
  return { ...took.log, taken: took.log.taken.map((q) => ({ ...q, done: q.count })) };
};

describe("the quest for a first job", () => {
  it("is pinned up at level 10, not before, beside the usual notices", () => {
    expect(LEVEL).toBe(10);
    expect(calls(boards(mina(LEVEL - 1)))).toEqual([]);
    for (let seed = 1; seed <= 20; seed++) {
      const log = boards(mina(LEVEL), seed);
      expect(calls(log)).toHaveLength(1);
      expect(log.boards.adventurers).toHaveLength(content.quests.perBoard + 1);
    }
  });

  it("is offered once: not again while it hangs there or is taken", () => {
    const me = mina(LEVEL);
    const log = boards(me);
    expect(withJobQuests(content, log, me, CELLARS)).toBe(log);
    const took = done(me);
    expect(calls(withJobQuests(content, took, me, CELLARS))).toEqual([]);
  });

  it("is there again after a run, and goes back to the board when it is given up", () => {
    const me = mina(LEVEL);
    const next = pinBoards(content, boards(me), { territory: CELLARS, level: LEVEL });
    expect(calls(next)).toEqual([]);
    expect(calls(withJobQuests(content, next, me, CELLARS))).toHaveLength(1);
    const took = done(me);
    const dropped = dropQuest(content, took, took.taken[0]!.id);
    expect(dropped.ok && calls(dropped.log)[0]).toMatchObject({ done: 0 });
  });

  it("does not get in the way of the first run", () => {
    const { territory } = content.registration;
    const log = newQuests(content, 1, { territory, level: LEVEL });
    expect(withJobQuests(content, log, mina(LEVEL), territory)).toBe(log);
  });

  it("leads to one of the first jobs, whichever the player chooses, and keeps all that was learned", () => {
    expect(jobsFor(content, mina(LEVEL), QUEST)).toEqual(FIRST);
    for (const job of FIRST) {
      const me = mina(LEVEL);
      const log = done(me);
      const store = emptyStore(content);
      const paid = handIn(content, log, log.taken[0]!.id, store, [me], CELLARS, job.id);
      if (!paid.ok) throw new Error(paid.error);
      expect(paid.party[0]).toMatchObject({
        jobs: ["adventurer", job.id],
        skills: me.skills,
        loadout: me.loadout,
      });
      expect(validateBuild(content, paid.party[0]!)).toEqual([]);
      expect(paid.log.taken).toEqual([]);
      // One first job each: nobody is called a second time.
      expect(calls(withJobQuests(content, paid.log, paid.party[0]!, CELLARS))).toEqual([]);
    }
  });

  it("is not handed in without a choice, nor for a job it does not lead to", () => {
    const me = mina(LEVEL);
    const log = done(me);
    const id = log.taken[0]!.id;
    for (const job of [undefined, "knight", "nothing"])
      expect(handIn(content, log, id, emptyStore(content), [me], CELLARS, job)).toEqual({
        ok: false,
        error: "Choose what you want to become first.",
      });
  });
});

describe("the job the guild suggests", () => {
  const suggested = (me: CharacterBuild) => suggestJob(content, me, FIRST)?.job;
  const fought = (habits: Record<string, number>, change: Partial<CharacterBuild> = {}) =>
    suggested(withHabits(mina(LEVEL, change), habits));

  it("follows how somebody has fought", () => {
    expect(fought({ close: 400, dodge: 5 })).toBe("warrior");
    expect(fought({ spell: 400, close: 20 })).toBe("mage");
    expect(fought({ shot: 400, close: 20 })).toBe("thief");
    expect(fought({ close: 300, behind: 200, dodge: 60 })).toBe("thief");
  });

  it("is the Acolyte for whoever has learned to mend, and does it", () => {
    const healer = { skills: { "first-aid": 5, "shoulder-barge": 3 } };
    expect(fought({ close: 400, help: 14 }, healer)).toBe("acolyte");
  });

  it("goes by the weapon while nothing is known of their fights", () => {
    expect(suggested(mina(LEVEL))).toBe("warrior");
    const staff = [{ item: "fire-staff", rarity: "common", affixes: [] }];
    expect(suggested(mina(LEVEL, { equipment: staff }))).toBe("mage");
  });

  it("comes with a reason, and fights add up", () => {
    const me = withHabits(withHabits(mina(LEVEL), { close: 5 }), { close: 2, dodge: 1 });
    expect(me.habits).toEqual({ close: 7, dodge: 1 });
    expect(suggestJob(content, me, FIRST)!.because).toMatch(/^[A-Z].+\.$/);
  });
});
