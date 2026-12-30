import { loadContent, type Content, type Skill } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  cooldownText,
  describeStatusRules,
  skillTooltip,
  useText,
  wordsIn,
} from "../src/skillText.ts";

const content = loadContent();

type Move = NonNullable<Skill["move"]>;

const STRIKE: Move = {
  shape: { type: "arc", reach: 2, degrees: 90 },
  power: 1.5,
  windup: 0.1,
  recover: 0.2,
};

/** The game data with one more skill, so that a test says what its numbers are. */
function withSkill(skill: Partial<Skill>): Content {
  const copy = structuredClone(content);
  copy.skills.push({
    id: "test",
    name: "Test",
    kind: "active",
    maxLevel: 5,
    prerequisites: [],
    description: "A test.",
    ...skill,
  });
  return copy;
}

/** What the tooltip says below the description. */
function lines(skill: Partial<Skill>, level = 1): string[] {
  const [description, ...rest] = skillTooltip(
    withSkill(skill),
    { skills: { test: level } },
    "test",
  );
  expect(description).toBe("A test.");
  return rest;
}

const moveLines = (move: Partial<Move>, level = 1): string[] =>
  lines({ move: { ...STRIKE, ...move } }, level);

const use = (skill: Partial<Skill>): string | null => {
  const data = withSkill({ move: STRIKE, ...skill });
  return useText(data, data.skills[data.skills.length - 1] as Skill);
};

describe("a skill's tooltip", () => {
  it("has full sentences for every skill in the data, at every level", () => {
    for (const skill of content.skills) {
      for (let level = 0; level <= skill.maxLevel; level++) {
        const told = skillTooltip(content, { skills: { [skill.id]: level } }, skill.id);
        expect(told[0], skill.id).toBe(skill.description);
        if (skill.kind === "active") expect(told.length, skill.id).toBeGreaterThan(1);
        for (const line of told) {
          expect(line, skill.id).toMatch(/^[A-Z+\d].*\.$/);
          expect(line, skill.id).not.toMatch(
            /undefined|NaN|\[object|—|\bturns?\b|mana|action point/,
          );
        }
      }
    }
  });

  it("says so when a skill is not in the data", () => {
    expect(skillTooltip(content, { skills: {} }, "gone")).toEqual(["Not in the game data."]);
  });

  it("says whom each shape strikes, and how far", () => {
    const first = (shape: Move["shape"]) => moveLines({ shape })[0];
    expect(first(STRIKE.shape)).toBe(
      "Strikes every enemy in front, up to 2 hexes away and 90 degrees wide: 150% of a weapon hit.",
    );
    expect(first({ type: "circle", radius: 3 })).toBe(
      "Strikes every enemy up to 3 hexes around: 150% of a weapon hit.",
    );
    expect(first({ type: "line", length: 8, width: 0.5 })).toBe(
      "Strikes the first enemy in its way, up to 8 hexes away: 150% of a weapon hit.",
    );
    expect(first({ type: "line", length: 7, width: 0.5, through: true })).toBe(
      "Strikes every enemy in a line of 7 hexes: 150% of a weapon hit.",
    );
    expect(first({ type: "single", range: 6 })).toBe(
      "Strikes one enemy up to 6 hexes away: 150% of a weapon hit.",
    );
    expect(first({ type: "spot", range: 7, radius: 1 })).toBe(
      "Strikes every enemy within 1 hex of a place up to 7 hexes away: 150% of a weapon hit.",
    );
    expect(first({ type: "dash", length: 4, width: 1 })).toBe(
      "Rushes up to 4 hexes and strikes every enemy in the way: 150% of a weapon hit.",
    );
  });

  it("counts with the level the unit knows, and with level 1 before it is learned", () => {
    const move = { power: { base: 1, perLevel: 0.2 }, cooldown: { base: 10, perLevel: -1 } };
    const first = moveLines(move, 1);
    const third = moveLines(move, 3);
    expect(moveLines(move, 0)).toEqual(first);
    expect(third).not.toEqual(first);
    const share = (told: string[]) => Number(/(\d+)% of a weapon hit/.exec(told[0] ?? "")?.[1]);
    expect(share(third) - share(first)).toBe(40);
  });

  it("says how long a blow takes to land only when that is noticeable", () => {
    expect(moveLines({ windup: 0.1 }).join(" ")).not.toContain("Lands after");
    expect(moveLines({ windup: 0.8 })).toContain("Lands after 0.8 seconds.");
  });

  it("gives the cooldown in seconds, and none for a skill without one", () => {
    expect(moveLines({ cooldown: 6 })).toContain("Ready again after 6 seconds.");
    expect(moveLines({}).join(" ")).not.toContain("Ready again");
    const data = withSkill({ move: { ...STRIKE, cooldown: 6 } });
    expect(cooldownText(data, { skills: { test: 1 } }, "test")).toBe("every 6 seconds");
    expect(cooldownText(withSkill({ move: STRIKE }), { skills: { test: 1 } }, "test")).toBe(
      undefined,
    );
  });

  it("says what it leaves on the target and what that does", () => {
    expect(moveLines({ applies: [{ status: "weak", seconds: 6, potency: 1 }] })).toContain(
      "Leaves Weak for 6 seconds: deals 25% less damage.",
    );
  });

  it("says what it pays off on, what that gives and whether it uses the status up", () => {
    const statuses = ["weak", "exposed"];
    expect(moveLines({ payoff: { statuses, power: 1.7 } })).toContain(
      "Payoff: on a Weak or Exposed enemy, 70% more damage.",
    );
    expect(moveLines({ payoff: { statuses, readies: true, consumes: true } })).toContain(
      "Payoff: on a Weak or Exposed enemy, ready again at once. Uses it up.",
    );
  });

  it("a skill for allies heals and gives, and strikes nobody", () => {
    const told = moveLines({
      side: "allies",
      shape: { type: "single", range: 6 },
      power: 0,
      heals: 0.25,
      cleanses: ["poisoned", "burning"],
    });
    expect(told).toEqual([
      "Reaches one ally up to 6 hexes away.",
      "Heals 25% of max health.",
      "Takes away Poisoned and Burning.",
    ]);
  });

  it("says what a passive does all the time, at its level", () => {
    const passive: Skill["passive"] = [{ type: "maxHp", amount: { base: 5, perLevel: 5 } }];
    const amount = (level: number) => parseInt(lines({ kind: "passive", passive }, level)[0] ?? "");
    expect(amount(3) - amount(1)).toBe(10);
    expect(lines({ kind: "passive", passive: [{ type: "block", share: 0.5, every: 6 }] })).toEqual([
      "Stops 50% of a blow from the front, once every 6 seconds.",
    ]);
  });
});

describe("what a status does", () => {
  it("gets stronger with its potency", () => {
    expect(describeStatusRules(content, "weak", 1)).toEqual(["deals 25% less damage"]);
    expect(describeStatusRules(content, "weak", 2)).toEqual(["deals 50% less damage"]);
  });

  it("is nothing to say for a status without numbers, or one the data does not have", () => {
    expect(describeStatusRules(content, "marked", 1)).toEqual([]);
    expect(describeStatusRules(content, "gone", 1)).toEqual([]);
  });
});

describe("when a companion or a monster uses a skill (D23)", () => {
  it("follows up on what the player leaves on an enemy", () => {
    expect(use({ use: { when: "answer", statuses: ["weak", "slowed"] } })).toMatch(
      /^When you leave an enemy Weak or Slowed\./,
    );
  });

  it("opens an enemy for a skill of the player's", () => {
    const applies: Move["applies"] = [{ status: "exposed", seconds: 6, potency: 1 }];
    expect(use({ use: { when: "open" }, move: { ...STRIKE, applies } })).toMatch(
      /^When one of your skills or your heavy attack pays off on Exposed:/,
    );
  });

  it("helps whoever is hurt, and says from when", () => {
    expect(use({ use: { when: "hurt", below: 0.4 } })).toBe(
      "When somebody on its side has less than 40% of their health.",
    );
  });

  it("says when it waits for the first seconds of a fight to pass", () => {
    expect(use({ use: { when: "hurt", below: 0.4 }, after: 5 })).toContain(
      "Not in the first 5 seconds of a fight.",
    );
  });

  it("the player's own skills wait for the player: nothing to say", () => {
    expect(use({})).toBeNull();
  });

  it("every skill of a companion in the data that is used in a fight says when", () => {
    const jobs = new Set(content.jobs.filter((j) => j.holder === "companion").map((j) => j.id));
    const theirs = content.skills.filter((s) => s.kind === "active" && jobs.has(s.job ?? ""));
    expect(theirs.length).toBeGreaterThan(0);
    for (const skill of theirs)
      expect(useText(content, skill), skill.id).toMatch(/^(When|As) .*\.$/);
  });
});

describe("words nobody knows yet", () => {
  it("are explained once each, and only where a text uses them", () => {
    const texts = ["More damage to an Exposed or Marked enemy.", "An Exposed one falls sooner."];
    expect(wordsIn(content, texts).map(({ name }) => name)).toEqual(["Marked", "Exposed"]);
    expect(wordsIn(content, ["A weakness is not a status."])).toEqual([]);
  });
});
