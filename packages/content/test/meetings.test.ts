import { describe, expect, it } from "vitest";
import { indexContent, loadContent, meetingBuilds } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const content = loadContent();
const refused = (mutate: (meeting: any, data: Record<string, any>) => void, why: string): void =>
  expect(issuesFor((d) => mutate(d.meetings[0], d))).toContainEqual(expect.stringContaining(why));

describe("people met in the dungeon (meetings.json)", () => {
  it("they wait at a camp of a room there is, on their territory's main path", () => {
    refused((m) => (m.room = "nowhere"), 'unknown room "nowhere"');
    refused((m) => (m.room = "guard-post"), "has no camp for them");
    refused(
      (_, d) => (d.territories.find((t: any) => t.meeting).meeting = "nobody"),
      'unknown meeting "nobody"',
    );
    refused((_, d) => {
      const path = d.territories.find((t: any) => t.meeting).path;
      path.rooms = path.rooms.filter((r: string) => r !== "last-camp");
    }, "is not on its main path");
  });

  it("what somebody picks up while they talk is a prop, and small enough", () => {
    refused((m) => (m.after[0].takes = "crown"), 'takes unknown prop "crown"');
    refused((m) => (m.after[0].takes = "chief-seat"), "is too big to pick up");
  });

  it("what the view goes to while they talk is there to be seen", () => {
    refused((m) => (m.talk[0].shows = "crown"), 'shows "crown", which is not in the room');
    refused((m) => (m.after[0].shows = "cloaked-friend"), "but is said later");
  });

  it("they are companions of the data, each once, and fit into a party with the player", () => {
    refused((m) => (m.members[0].companion = "nobody"), 'unknown companion "nobody"');
    refused((m) => (m.members[1].companion = m.members[0].companion), "lists a companion twice");
    refused((m) => m.members.push({ ...m.members[0], companion: "brakk" }), "but a party holds");
  });

  it("each has a place of their own by the fire", () => {
    refused((m) => (m.members[0].at = m.members[1].at), "stand in the same place");
    refused((m) => (m.members[0].at = { q: 0, r: 0 }), "stands in the fire");
    refused((m) => (m.members[0].at = { q: 2, r: -2 }), "or in the furniture");
  });

  it("what they can do and wear is in the data", () => {
    refused((m) => (m.members[0].loadout = ["nothing"]), 'dorn: unknown skill "nothing"');
    refused((m) => (m.members[0].equipment[0].item = "nothing"), 'unknown item "nothing"');
  });

  it("their gift is an item there is", () => {
    refused((m) => (m.gift.item = "excalibur"), 'unknown gift "excalibur"');
  });

  it("their talk only goes on, to lines there are, said by one of them", () => {
    refused((m) => (m.talk[0].who = "brakk"), '"brakk" is not one of them');
    refused((m) => (m.again.who = "brakk"), '"brakk" is not one of them');
    refused((m) => (m.talk[0].to = "nowhere"), 'leads to unknown line "nowhere"');
    refused((m) => (m.talk[3].to = m.talk[0].id), "talk only goes on");
    refused((m) => (m.talk[1].id = m.talk[0].id), "two lines have the same id");
    refused(
      (m) => (m.talk.find((l: any) => l.replies).to = m.talk[4].id),
      "has answers, so they say what follows",
    );
    refused((m) => (m.resume = "nowhere"), 'goes on from unknown line "nowhere"');
    refused((m) => (m.talk[0].text = "Hello {you}."), 'nothing is known to put in for "{you}"');
  });

  it("the player can ask for a moment before they join, not at the very end", () => {
    refused(
      (m) => (m.after.find((l: any) => l.replies).replies[0].leaves = true),
      "nobody breaks off the last talk",
    );
  });

  it("whatever is answered, the dead friend's name and the boss's hammer come up", () => {
    const [meeting] = content.meetings;
    const { talk } = meeting!;
    const ways = (at: number): string[] => {
      const line = talk[at];
      if (!line) return [""];
      const next = (to?: string) => ways(to ? talk.findIndex((l) => l.id === to) : at + 1);
      const on = line.replies ? line.replies.flatMap((r) => next(r.to)) : next(line.to);
      return on.map((rest) => `${line.text} ${rest}`);
    };
    const all = ways(0);
    expect(all.length).toBeGreaterThan(3);
    for (const said of all)
      for (const word of ["Jorun", "Hask", "hammer"]) expect(said).toContain(word);
  });

  it("they are who they are everywhere else, at the level they are met at", () => {
    const [meeting] = content.meetings;
    const known = indexContent(content).builds;
    for (const build of meetingBuilds(content, meeting!)) {
      expect(build.name).toBe(known.get(build.id)?.name);
      expect(build.level).toBe(meeting!.members.find((m) => m.companion === build.id)?.level);
    }
  });
});

describe("a dungeon for newcomers (territories.json)", () => {
  const first = (d: Record<string, any>) => d.territories.find((t: any) => t.newcomers);
  const wrong = (mutate: (t: any, d: Record<string, any>) => void, why: string): void =>
    expect(issuesFor((d) => mutate(first(d), d))).toContainEqual(expect.stringContaining(why));

  it("whoever has just signed up is sent to a territory there is", () => {
    wrong((_, d) => (d.registration.territory = "nowhere"), 'unknown territory "nowhere"');
  });

  it("a path that names its rooms ends with the boss, and only there", () => {
    wrong((t) => t.path.rooms.pop(), "does not end in a boss room");
    wrong((t) => t.path.rooms.unshift("hask-hall"), "before the end of its path");
    wrong((t) => t.path.rooms.unshift("nowhere"), 'unknown room "nowhere" on its path');
    wrong((t) => t.path.rooms.unshift(t.entrance), "is also a room of its path");
    wrong((t) => (t.path.legs = { min: 1, max: 20 }), "20 legs for a path of");
    wrong(
      (t) => t.forced.push({ room: "guard-post", place: "middle" }),
      "only place rooms on side",
    );
  });

  it("rooms that nobody names need something to be filled with", () => {
    wrong((t) => {
      t.filler = [];
      t.branches.count = { min: 1, max: 4 };
    }, "has no filler");
  });

  it("whoever falls wakes at a camp, so there is one at the entrance", () => {
    wrong((_, d) => {
      const { entrance } = first(d);
      delete d.rooms.find((r: any) => r.id === entrance).camp;
    }, "its entrance has none");
  });

  it("it leads to another territory there is", () => {
    wrong((t) => (t.next = "nowhere"), 'leads to unknown territory "nowhere"');
    wrong((t) => (t.next = t.id), "leads to itself");
  });

  it("what a chest always holds exists, with as many affixes as its rarity has", () => {
    const sure = (d: Record<string, any>) => d.loot.find((l: any) => l.always).always;
    wrong(
      (_, d) => sure(d).push({ supply: "nothing", count: 1 }),
      'always holds unknown supply "nothing"',
    );
    wrong(
      (_, d) => sure(d).push({ item: "nothing", rarity: "common", affixes: [] }),
      'always holds unknown item "nothing"',
    );
    wrong(
      (_, d) => sure(d).push({ item: "short-sword", rarity: "uncommon", affixes: [] }),
      "wrong number of affixes",
    );
  });
});
