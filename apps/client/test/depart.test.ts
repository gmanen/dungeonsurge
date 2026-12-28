import { loadContent, type CharacterBuild } from "@dungeonsurge/content";
import { blankForm, register } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { everybody, loadStory, newStory, saveStory, withCompanions } from "../src/story.ts";
import { companyText, toggled } from "../src/town/depart.ts";

const content = loadContent();
const me = register(content, { ...blankForm(content), name: "Mina" }, "mina");
const most = content.rules.party.size - 1;
const companions = content.companions
  .slice(0, most + 1)
  .map((p) => content.presets.find((b) => b.id === p.id) ?? { ...me, id: p.id, name: p.name })
  .map((b) => b as CharacterBuild);
const ids = companions.map((b) => b.id);
const story = { ...newStory(content, me, 1), party: [me, ...companions] };

describe("who comes along", () => {
  it("whoever is not chosen stays in the city, and nobody is lost", () => {
    const going = withCompanions(story, [ids[1]!]);
    expect(going.party.map((b) => b.id)).toEqual(["mina", ids[1]]);
    expect(
      everybody(going)
        .map((b) => b.id)
        .sort(),
    ).toEqual(["mina", ...ids].sort());
    const other = withCompanions(going, [ids[0]!, ids[2]!]);
    expect(other.party.map((b) => b.id).sort()).toEqual(["mina", ids[0], ids[2]].sort());
    expect(everybody(other)).toHaveLength(ids.length + 1);
  });

  it("the player can go alone", () => {
    expect(withCompanions(story, []).party).toEqual([me]);
  });

  it("nobody more once the party is full", () => {
    const full = ids.slice(0, most);
    expect(toggled(content, full, ids[most]!)).toEqual(full);
    expect(toggled(content, full, ids[0]!)).toEqual(full.slice(1));
    expect(toggled(content, [], ids[0]!)).toEqual([ids[0]]);
  });

  it("says what the size of the party makes of the dungeon", () => {
    expect(companyText(content, most)).toContain("full party");
    expect(companyText(content, 0)).toContain("You go alone");
    expect(companyText(content, 1)).toContain("1 companion:");
  });

  it("who stayed and how hard it was are remembered until the next visit", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    };
    const { id } = content.difficulties.at(-1)!;
    const saved = { ...withCompanions(story, [ids[0]!]), difficulty: id };
    saveStory(storage, saved);
    const back = loadStory(content, storage)!;
    expect(back.difficulty).toBe(id);
    expect(everybody(back).map((b) => b.id)).toEqual(everybody(saved).map((b) => b.id));
    saveStory(storage, { ...saved, difficulty: "gone" });
    expect(loadStory(content, storage)!.difficulty).toBeUndefined();
  });
});
