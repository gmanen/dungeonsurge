import { describe, expect, it } from "vitest";
import { holds, loadContent, rawContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const has = (text: string) => expect.arrayContaining([expect.stringContaining(text)]);
type Raw = Record<string, any>;
const quest = (d: Raw, id: string) => d.quests.templates.find((t: { id: string }) => t.id === id);

describe("the quests' templates", () => {
  it("belong to a guild that exists", () => {
    expect(issuesFor((d) => (quest(d, "smiths-iron").guild = "bakers"))).toEqual(
      has('unknown guild "bakers"'),
    );
  });
  it("ask for what there is in the game", () => {
    const goal = (id: string, goal: object) => issuesFor((d) => (quest(d, id).goal = goal));
    expect(goal("locate-traps", { kind: "find", finds: ["dragon"] })).toEqual(
      has('unknown find "dragon"'),
    );
    expect(
      goal("smiths-iron", {
        kind: "bring",
        materials: [{ material: "butter", one: "pat of butter", many: "pats of butter" }],
      }),
    ).toEqual(has('unknown material "butter"'));
    expect(goal("locate-hask", { kind: "room", room: "attic" })).toEqual(
      has('unknown room "attic"'),
    );
    const prey = { id: "cats", one: "cat", many: "cats", monsters: ["cat"] };
    expect(goal("tailors-rats", { kind: "defeat", prey: [prey] })).toEqual(
      has('unknown monster "cat"'),
    );
    expect(goal("tailors-rats", { kind: "defeat", prey: [prey, prey] })).toEqual(
      has("two kinds of prey have the same id"),
    );
  });
  it("lend what rooms are surveyed with", () => {
    const lends = (supply?: string) => issuesFor((d) => (quest(d, "survey-rooms").lends = supply));
    expect(lends()).toEqual(has("must lend a supply that surveys a room"));
    expect(lends("ration")).toEqual(has("must lend a supply that surveys a room"));
    expect(lends("magnet")).toEqual(has('unknown supply "magnet"'));
  });
  it("have words whose blanks can be filled in", () => {
    expect(issuesFor((d) => (quest(d, "locate-traps").task = "Locate {thing}"))).toEqual(
      has('"{thing}"'),
    );
  });
  it("ask for a number that makes sense", () => {
    expect(issuesFor((d) => (quest(d, "locate-traps").count = { min: 3, max: 1 }))).toEqual(
      has("at least more than for at most"),
    );
    expect(issuesFor((d) => (quest(d, "locate-hask").count = { min: 1, max: 2 }))).toEqual(
      has("only one of it"),
    );
    expect(issuesFor((d) => (quest(d, "locate-traps").levels = { min: 5, max: 2 }))).toEqual(
      has("levels end before they begin"),
    );
  });
  it("have ids of their own", () => {
    expect(issuesFor((d) => (quest(d, "tailors-rats").id = "leather-rats"))).toEqual(
      has("two quests have the same id"),
    );
  });
  it("begin with one that can be done on the first run", () => {
    expect(issuesFor((d) => (d.quests.first = "nothing"))).toEqual(has('unknown quest "nothing"'));
    expect(issuesFor((d) => (d.quests.first = "leather-spiders"))).toEqual(
      has("cannot be done where the first run goes"),
    );
  });
  it("leave no guild without work, wherever the door leads", () => {
    expect(
      issuesFor((d) => {
        d.quests.templates = d.quests.templates.filter(
          (t: { guild: string }) => t.guild !== "tailors",
        );
      }),
    ).toEqual(has("tailors has nothing to ask for"));
  });
  it("never speak of a seal or of who lies below: nobody in the city knows", () => {
    expect(JSON.stringify(rawContent.quests)).not.toMatch(/\bseal|dark lord|\bhero\b/i);
  });
});

describe("what a territory holds", () => {
  it("is what lives and lies in the rooms it may have", () => {
    const cellars = holds(loadContent(), "market-cellars");
    expect(cellars.monsters).toContain("weaver");
    expect(cellars.monsters).not.toContain("hask");
    expect(cellars.rooms).toContain("treasure-nook");
    // The room that comes in place of another every second time.
    expect(cellars.rooms).toContain("robbed-tomb");
    expect(cellars.materials).toContain("spider-silk");
  });

  it("a quest that leads to a job can be done anywhere, and leaves its level to the job", () => {
    const changed = (change: (t: Raw) => void) => issuesFor((d) => change(quest(d, "first-job")));
    expect(changed((t) => (t.levels = { min: 3 }))).toEqual(has("its level is that of the jobs"));
    expect(changed((t) => (t.goal = { kind: "room", room: "hask-hall" }))).toEqual(
      has("nobody may be kept from a job"),
    );
    expect(issuesFor((d) => (d.quests.first = "first-job"))).toEqual(has("cannot lead to a job"));
  });

  it("a job can only be suggested for skills there are", () => {
    expect(
      issuesFor((d) => {
        d.jobs.find((j: Raw) => j.id === "warrior").suits = [
          { skill: "juggling", worth: 1, because: "You juggle." },
        ];
      }),
    ).toEqual(has('jobs.warrior.suits: unknown skill "juggling"'));
  });
});
