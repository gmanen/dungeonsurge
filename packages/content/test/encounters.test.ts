import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const content = loadContent();
const byId = (list: any[], id: string) => list.find((x) => x.id === id);

type Hex = { q: number; r: number };
/** The six hexes around one. */
const ring = (h: Hex): Hex[] =>
  [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ].map(([dq, dr]) => ({ q: h.q + dq!, r: h.r + dr! }));

/** First encounter in the data that has an elite, and the index of that elite among its monsters. */
const withElite = (d: Record<string, any>) => {
  for (const encounter of d.encounters) {
    const index = encounter.monsters.findIndex((m: any) => m.elite);
    if (index >= 0) return { encounter, elite: encounter.monsters[index] };
  }
  throw new Error("no encounter with an elite");
};

describe("monsters and their AI profile", () => {
  it("a kiter needs an attack that reaches further than the next hex", () => {
    const kiter = content.monsters.find((m) => m.ai === "kiter")!;
    expect(issuesFor((d) => (byId(d.monsters, kiter.id).attack.range = 1))).toContainEqual(
      expect.stringContaining("a kiter needs an attack that reaches at least 2 hexes"),
    );
  });

  it("a support needs a skill it can use on its allies", () => {
    const support = content.monsters.find((m) => m.ai === "support")!;
    expect(issuesFor((d) => (byId(d.monsters, support.id).skills = []))).toContainEqual(
      expect.stringContaining("a support needs a skill it can use on its allies"),
    );
  });
});

describe("encounter maps", () => {
  it("rejects a wall listed twice", () => {
    expect(
      issuesFor((d) => d.encounters[0].blocked.push({ ...d.encounters[0].blocked[0] })),
    ).toContainEqual(expect.stringContaining("is listed twice"));
  });

  it("rejects a monster the party cannot walk to", () => {
    const sealed = issuesFor((d) => {
      const e = d.encounters[0];
      e.monsters = [e.monsters[0]];
      for (const h of ring(e.monsters[0].position)) {
        if (!e.blocked.some((b: Hex) => b.q === h.q && b.r === h.r)) e.blocked.push(h);
      }
    });
    expect(sealed).toContainEqual(expect.stringContaining("is walled off from the party"));
  });

  it("rejects a player start cut off from the others", () => {
    const cutOff = issuesFor((d) => {
      const e = d.encounters[0];
      // Second character in the south corner, behind a wall across the corner.
      e.playerStarts[1] = { q: 0, r: e.arenaRadius };
      e.blocked.push(...ring(e.playerStarts[1]));
    });
    expect(cutOff).toContainEqual(expect.stringContaining("player start 2 is walled off"));
  });

  it("wants a recommended level on every encounter once one has it", () => {
    expect(issuesFor((d) => delete d.encounters[0].recommendedLevel)).toContainEqual(
      expect.stringContaining("missing recommendedLevel"),
    );
  });
});

describe("elites (D14)", () => {
  it("need at least one extra skill", () => {
    expect(issuesFor((d) => (withElite(d).elite.elite.extraSkills = []))).toContainEqual(
      expect.stringContaining("needs an extra skill"),
    );
  });

  it("cannot gain a skill their kind already has", () => {
    const mutated = issuesFor((d) => {
      const { elite } = withElite(d);
      const own = byId(d.monsters, elite.monster).skills;
      // Give the monster type the elite's extra skill, so that it is no longer extra.
      own.push(elite.elite.extraSkills[0]);
    });
    expect(mutated).toContainEqual(expect.stringContaining("already has"));
  });

  it("have a name of their own within a fight", () => {
    const mutated = issuesFor((d) => {
      const { encounter, elite } = withElite(d);
      const other = encounter.monsters.find((m: any) => m !== elite);
      other.elite = { name: elite.elite.name, extraSkills: [...elite.elite.extraSkills] };
    });
    expect(mutated).toContainEqual(expect.stringContaining("two elites are called"));
  });
});

describe("the encounters in the data", () => {
  it("are six to eight fights in two tiers of difficulty", () => {
    expect(content.encounters.length).toBeGreaterThanOrEqual(6);
    expect(content.encounters.length).toBeLessThanOrEqual(8);
    const tiers = new Set(content.encounters.map((e) => e.recommendedLevel));
    expect(tiers.size).toBe(2);
    for (const tier of tiers) {
      expect(content.encounters.filter((e) => e.recommendedLevel === tier).length).toBeGreaterThan(
        1,
      );
    }
  });

  it("keep the two first encounters and use every AI profile", () => {
    expect(content.encounters.map((e) => e.id)).toEqual(
      expect.arrayContaining(["rat-cellar", "goblin-camp"]),
    );
    const monsters = new Map(content.monsters.map((m) => [m.id, m]));
    const profiles = new Set(
      content.encounters.flatMap((e) => e.monsters.map((m) => monsters.get(m.monster)!.ai)),
    );
    expect([...profiles].sort()).toEqual(["ambusher", "kiter", "rusher", "support"]);
  });

  it("include at least one named elite with an extra skill", () => {
    const elites = content.encounters.flatMap((e) => e.monsters.flatMap((m) => m.elite ?? []));
    expect(elites.length).toBeGreaterThan(0);
    for (const elite of elites) expect(elite.extraSkills.length).toBeGreaterThan(0);
  });

  it("use walls in most fights", () => {
    const walled = content.encounters.filter((e) => e.blocked.length >= 3);
    expect(walled.length).toBeGreaterThanOrEqual(content.encounters.length - 2);
  });
});
