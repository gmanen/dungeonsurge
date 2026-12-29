/** Data checks for skills, statuses and ground: each test breaks the real data and expects a complaint. */
import { describe, expect, it } from "vitest";
import { loadContent, skillMove, skillPassives, statusesCaused } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const content = loadContent();
const find = (list: any[], id: string) => list.find((x) => x.id === id);
const skill = (id: string) => content.skills.find((s) => s.id === id)!;
/** Breaks one entry of a list and expects a complaint that has `text`. */
const fires = (list: string, id: string, mutate: (x: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(find(d[list], id)))).toContainEqual(expect.stringContaining(text));

describe("weapon masteries", () => {
  const id = "mastery-sword-guard";
  it("change what there is to change in the attacks of one type of weapon", () => {
    fires("skills", id, (s) => (s.weapon = "banjo"), 'unknown type of weapon "banjo"');
    fires("skills", id, (s) => delete s.weapon, "a mastery has both");
    fires("skills", id, (s) => (s.job = "warrior"), "belongs to no job");
    fires("skills", id, (s) => (s.mastery[0].bursts = 1), 'changes "bursts"');
    fires("skills", id, (s) => (s.weapon = "hammer"), "has no special attack");
    fires("weapons", "hammer", (w) => (w.special = "parry"), "would be mastered with it");
    const opening = "mastery-sword-opening";
    fires("skills", opening, (s) => (s.mastery[0].applies[0].status = "dizzy"), '"dizzy"');
    fires("skills", opening, (s) => (s.prerequisites[0].skill = "mastery-bow-hand"), "another job");
  });
});

describe("skills at their level", () => {
  it("a Swipe hits harder with each level", () => {
    expect(skillMove(content, skill("swipe"), { swipe: 1 })?.power).toBeCloseTo(1);
    expect(skillMove(content, skill("swipe"), { swipe: 4 })?.power).toBeCloseTo(1.3);
  });

  it("the levels of a skill keep counting in the one it evolves into (D10: Swipe into Cleave)", () => {
    const cleave = skillMove(content, skill("cleave"), { swipe: 5, cleave: 3 });
    // 1.2 and two levels of Cleave, then four levels of Swipe.
    expect(cleave?.power).toBeCloseTo(1.2 + 0.2 + 0.4);
    expect(cleave?.name).toBe("Cleave");
  });

  it("a passive grows too, and a skill without a move has none", () => {
    expect(skillPassives(content, skill("toughness"), { toughness: 3 })).toEqual([
      { type: "maxHp", amount: 15 },
    ]);
    expect(skillMove(content, skill("toughness"), { toughness: 3 })).toBeUndefined();
  });

  it("numbers inside what a skill leaves grow as well", () => {
    const chill = skillMove(content, skill("chill"), { chill: 2 });
    expect(chill?.applies?.[0]).toEqual({ status: "slow", seconds: 6, potency: 1.4 });
  });
});

describe("what a skill brings about", () => {
  it("counts the ground it leaves and the poison on a blade", () => {
    expect(statusesCaused(content, skill("firebolt"))).toContain("burning");
    expect(statusesCaused(content, skill("poison-blade"))).toEqual(["poisoned-blade", "poison"]);
  });
});

describe("skills in the data", () => {
  it("an active skill has a move, a passive one has none", () => {
    fires("skills", "heal", (s) => delete s.move, "active skills need a move");
    fires(
      "skills",
      "swipe",
      (s) => (s.passive = [{ type: "maxHp", amount: 5 }]),
      "active skills have no passive rules",
    );
    fires("skills", "toughness", (s) => (s.after = 3), "passive skills have no move, use or after");
  });

  it("a skill that heals is for its own side", () => {
    fires(
      "skills",
      "first-aid",
      (s) => delete s.move.side,
      'heals, so it needs `"side": "allies"`',
    );
  });

  it("a companion's skill says when it is used, the player's does not", () => {
    fires("skills", "mend", (s) => delete s.use, "a companion's skill needs a use");
    fires("skills", "swipe", (s) => (s.use = { when: "attack" }), "the player decides when");
  });

  it("a use needs a move that can serve it", () => {
    const use = (id: string, value: any, text: string) =>
      fires("skills", id, (s) => (s.use = value), text);
    use("arcane-bolt", { when: "open" }, "it must leave a status on it");
    use("arcane-bolt", { when: "hurt", below: 0.5 }, "is for the hurt, so it must heal");
    use("arcane-bolt", { when: "ailing" }, "is for the ailing, so it must cleanse");
    use("arcane-bolt", { when: "fighting" }, "must leave a status on allies");
    use("arcane-bolt", { when: "shelter" }, "it needs a brace");
    use("arcane-bolt", { when: "crowd" }, "it must be a long spell");
    use("mend", { when: "attack" }, "an attack strikes enemies");
    use("mend", { when: "answer", statuses: ["weak"] }, "an answer strikes an enemy");
    use("condemn", { when: "answer", statuses: ["sleepy"] }, 'answers unknown status "sleepy"');
  });

  it("everything a move names exists", () => {
    fires("skills", "charge", (s) => (s.move.applies[0].status = "sad"), 'unknown status "sad"');
    fires(
      "skills",
      "purify",
      (s) => s.move.cleanses.push("sad"),
      'cleanses names unknown status "sad"',
    );
    fires(
      "skills",
      "swipe",
      (s) => (s.move.payoff.statuses = ["sad"]),
      'payoff names unknown status "sad"',
    );
    fires("skills", "heal", (s) => (s.move.stat = "luk"), 'unknown stat "luk"');
    fires(
      "skills",
      "firebolt",
      (s) => (s.move.leaves.ground = "lava"),
      'leaves unknown ground "lava"',
    );
  });

  it("a payoff gives something, and a long spell falls on a spot", () => {
    fires("skills", "swipe", (s) => delete s.move.payoff.power, "payoff gives nothing");
    fires(
      "skills",
      "cinderfall",
      (s) => (s.move.shape = { type: "circle", radius: 3 }),
      "a long spell falls on a spot",
    );
  });
});

describe("statuses and ground in the data", () => {
  it("a buff does something, and a coated blade leaves a known status", () => {
    fires("statuses", "blessed", (s) => delete s.rules, "does nothing");
    fires(
      "statuses",
      "poisoned-blade",
      (s) => (s.rules[0].status = "sad"),
      'coats with unknown status "sad"',
    );
  });

  it("ground gives a known status and puts out known ground", () => {
    fires("terrains", "burning-ground", (t) => (t.look = "lava"), 'unknown look "lava"');
    fires("terrains", "burning-ground", (t) => (t.status = "sad"), 'gives unknown status "sad"');
    fires(
      "terrains",
      "burning-ground",
      (t) => (t.cancels = ["lava"]),
      'cancels unknown ground "lava"',
    );
  });

  it("a status somebody pays off on has callouts, which only name the target", () => {
    fires("statuses", "weak", (s) => delete s.callouts, "statuses.weak: skills pay off on it");
    fires(
      "statuses",
      "weak",
      (s) => (s.callouts.setup = ["Get {victim}!"]),
      'statuses.weak.callouts.setup: unknown placeholder "{victim}"',
    );
  });
});

describe("job signature mechanics", () => {
  it("the Knight, the Mage, the Thief and the Evoker know theirs without spending a point", () => {
    const innate = content.skills.filter((s) => s.innate);
    expect(innate.map((s) => [s.job, s.id])).toEqual([
      ["knight", "guard-zone"],
      ["mage", "elemental-attunement"],
      ["thief", "flanking"],
      ["evoker", "cinderfall"],
    ]);
  });
});
