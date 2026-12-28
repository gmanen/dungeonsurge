import { loadContent } from "@dungeonsurge/content";
import { blankForm, questsFor, register, takeQuest, withFirst, xpToNext } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { atBoard } from "../src/quests/desk.ts";
import { newStory, type Story } from "../src/story.ts";

const content = loadContent();
const mina = register(content, { ...blankForm(content), name: "Mina" }, "mina");
const begun = newStory(content, mina, 1);
const pinned = (story: Story) => Object.values(story.quests.boards).flat();
/** Hask has been found, and the notice is in hand. */
const found = (): Story => {
  const quests = withFirst(content, begun.quests);
  return { ...begun, quests: { ...quests, taken: quests.taken.map((q) => ({ ...q, done: 1 })) } };
};

describe("at a guild's board", () => {
  it("a notice is taken, and given up again", () => {
    const [notice] = pinned(begun);
    const took = atBoard(content, begun, "take", notice!.id);
    expect(took).toMatchObject({ ok: true, text: 'You take "Locate Hask" with you.' });
    expect(took.story.quests.taken).toEqual([notice]);
    const back = atBoard(content, took.story, "drop", notice!.id);
    expect(back.text).toBe('You give "Locate Hask" up.');
    expect(pinned(back.story)).toEqual([notice]);
  });

  it("a finished quest pays into the store, teaches the party and opens the other boards", () => {
    const story = found();
    const near = { ...mina, xp: xpToNext(content, mina.level) - 1 };
    const paid = atBoard(content, { ...story, party: [near] }, "handIn", story.quests.taken[0]!.id);
    expect(paid.text).toBe(
      "The guild pays 40 gold, and everybody learns 20 XP. Mina reaches level 2. Every guild has work for you now.",
    );
    expect(paid.story.store.gold).toBe(begun.store.gold + 40);
    expect(paid.story.party[0]!.level).toBe(2);
    expect(paid.story.quests.begun).toBe(true);
  });

  it("whoever stays in the city this time learns as much, and still stays", () => {
    const story = { ...found(), others: [{ ...mina, id: "tess", name: "Tess" }] };
    const paid = atBoard(content, story, "handIn", story.quests.taken[0]!.id).story;
    expect(paid.party.map((b) => b.id)).toEqual(["mina"]);
    expect(paid.others!.map((b) => [b.id, b.xp])).toEqual([["tess", 20]]);
  });

  it("what is refused changes nothing, and is explained", () => {
    const quests = withFirst(content, begun.quests);
    const story = { ...begun, quests };
    const early = atBoard(content, story, "handIn", quests.taken[0]!.id);
    expect(early).toEqual({ story, ok: false, text: "That isn't done yet." });
    let full = questsFor(content, 2, { territory: "market-cellars", level: 2 });
    for (const q of Object.values(full.boards).flat().slice(0, content.quests.most)) {
      const took = takeQuest(content, full, q.id);
      if (took.ok) full = took.log;
    }
    const more = atBoard(
      content,
      { ...begun, quests: full },
      "take",
      Object.values(full.boards).flat()[0]!.id,
    );
    expect(more.ok).toBe(false);
    expect(more.text).toMatch(/Finish one, or give one up/);
  });
});
