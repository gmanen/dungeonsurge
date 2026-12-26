import { loadContent } from "@dungeonsurge/content";
import { blankForm, playRun, register, runSummary } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { nextLine } from "../src/guild/talk.ts";
import { the } from "../src/run/log.ts";
import { exploreHint, fightHint } from "../src/run/text.ts";
import type { StorageLike } from "../src/setup/library.ts";
import { loadStory, newStory, saveStory, STORY_KEY, storyAfter } from "../src/story.ts";

const content = loadContent();
const mina = register(content, { ...blankForm(content), name: "Mina" }, "mina");
const box = (): StorageLike & { kept: Map<string, string> } => {
  const kept = new Map<string, string>();
  return { kept, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
};

describe("the story from the guild's desk on", () => {
  const begun = newStory(content, mina);
  const { state } = playRun(content, { territory: begun.territory, party: begun.party, seed: 4 });
  const after = storyAfter(content, state, runSummary(content, state));

  it("begins alone, with the door leading to the dungeon for newcomers", () => {
    expect(begun.party).toEqual([mina]);
    expect(content.territories.find((t) => t.id === begun.territory)?.newcomers).toBe(true);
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
    expect(storyAfter(further, state, summary).territory).toBe("upper-warrens");
    expect(storyAfter(further, state, { ...summary, complete: false }).territory).toBe(
      begun.territory,
    );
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
    saveStory(storage, { party: [old, ...others], territory: "old-cellar" });
    expect(loadStory(content, storage)).toEqual({
      party: after.party,
      territory: content.registration.territory,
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
  it("one thing in each of the first fights, in words for the hand they play with", () => {
    expect(fightHint(2, false)).toContain("Space");
    expect(fightHint(2, true)).not.toContain("Space");
    expect(fightHint(9, true)).toBe("");
  });

  it("to drink when hurt, and to wear what was found", () => {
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
    const sword = { item: "short-sword", rarity: "common", affixes: [] };
    expect(exploreHint(content, { ...on, pack: { ...on.pack, items: [sword] } })).toContain("worn");
  });
});

describe("rooms in sentences", () => {
  it("one that belongs to somebody needs no article", () => {
    expect(the("Hask's hall")).toBe("Hask's hall");
    expect(the("Rat nest")).toBe("the Rat nest");
  });
});
