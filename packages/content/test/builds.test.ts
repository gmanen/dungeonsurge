/** Data checks for jobs, gear, presets and parties: each test breaks the real data and expects a complaint. */
import { describe, expect, it } from "vitest";
import { jobStatBonuses, loadContent, rootJob } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const content = loadContent();

describe("job data", () => {
  it("has one starting job, the Adventurer", () => {
    expect(rootJob(content)?.id).toBe("adventurer");
  });

  it("rejects a job that opens at a lower level than its parent", () => {
    expect(
      issuesFor((d) => (d.jobs.find((j: any) => j.id === "knight").requirements.level = 3)),
    ).toContainEqual(expect.stringContaining('below its parent "warrior"'));
  });

  it("every job after the Adventurer raises stats with the points spent in it", () => {
    for (const job of content.jobs.filter((j) => j.tier > 0)) {
      const gained = Object.values(jobStatBonuses(job, 3)).reduce((sum, v) => sum + v, 0);
      expect(gained, job.id).toBeGreaterThan(0);
    }
  });

  it("second jobs give more stats per point than first jobs", () => {
    const perCycle = (tier: number) =>
      content.jobs
        .filter((j) => j.tier === tier)
        .map((j) => Object.values(jobStatBonuses(j, 3)).reduce((sum, v) => sum + v, 0));
    expect(Math.min(...perCycle(2))).toBeGreaterThan(Math.max(...perCycle(1)));
  });
});

describe("gear data", () => {
  it("rejects a reach affix that no weapon can carry", () => {
    expect(
      issuesFor((d) => (d.affixes.find((a: any) => a.id === "long").slots = ["feet"])),
    ).toContainEqual(expect.stringContaining("a reach affix needs an item with an attack"));
  });

  it("rejects an affix that fits no item at all", () => {
    expect(
      issuesFor((d) => {
        d.slots.push({ id: "tail", name: "Tail", count: 1 });
        d.affixes[0].slots = ["tail"];
      }),
    ).toContainEqual(expect.stringContaining("no item occupies any of its slots"));
  });

  it("rejects an item that grants a job skill or sits in a slot twice too often", () => {
    const shield = (d: any) => d.items.find((i: any) => i.id === "tower-shield");
    expect(issuesFor((d) => (shield(d).grantsSkills = ["swipe"]))).toContainEqual(
      expect.stringContaining("grants job skill"),
    );
    expect(issuesFor((d) => (shield(d).occupies = ["off-hand", "off-hand"]))).toContainEqual(
      expect.stringContaining('occupies "off-hand" 2 times'),
    );
  });

  it("every rarity above common can be filled on every weapon: enough affixes fit the main hand", () => {
    const most = Math.max(...content.rarities.map((r) => r.affixCount));
    for (const item of content.items.filter((i) => i.attack)) {
      const fitting = content.affixes.filter((a) => a.slots.some((s) => item.occupies.includes(s)));
      expect(fitting.length, item.id).toBeGreaterThanOrEqual(most);
    }
  });

  it("every piece of gear can carry at least one affix", () => {
    for (const item of content.items) {
      const fitting = content.affixes.filter((a) => a.slots.some((s) => item.occupies.includes(s)));
      expect(fitting.length, item.id).toBeGreaterThan(0);
    }
  });
});

describe("preset and party data", () => {
  it("rejects a preset with an unknown job, rarity or affix", () => {
    expect(issuesFor((d) => d.presets[0].jobs.push("pirate"))).toContainEqual(
      expect.stringContaining('unknown job "pirate"'),
    );
    expect(issuesFor((d) => (d.presets[0].equipment[0].rarity = "mythic"))).toContainEqual(
      expect.stringContaining('unknown rarity "mythic"'),
    );
    expect(issuesFor((d) => (d.presets[0].equipment[0].affixes = ["of-doom"]))).toContainEqual(
      expect.stringContaining('unknown affix "of-doom"'),
    );
  });

  it("rejects a party larger than the party size", () => {
    expect(issuesFor((d) => (d.rules.party.size = 1))).toContainEqual(
      expect.stringContaining("but a party holds 1"),
    );
  });

  it("a party is one character of the player's and its companions (D21)", () => {
    const companion = (d: Record<string, any>) => d.parties[0].companions[0] as string;
    const leader = (d: Record<string, any>) => d.parties[0].leader as string;
    expect(issuesFor((d) => (d.parties[0].leader = "nobody"))).toContainEqual(
      expect.stringContaining('unknown preset "nobody"'),
    );
    expect(issuesFor((d) => (d.parties[0].leader = companion(d)))).toContainEqual(
      expect.stringContaining("is a companion build"),
    );
    expect(issuesFor((d) => d.parties[0].companions.push(leader(d)))).toContainEqual(
      expect.stringContaining("is not a companion build"),
    );
    expect(issuesFor((d) => d.parties[0].companions.push(companion(d)))).toContainEqual(
      expect.stringContaining("lists a companion twice"),
    );
  });

  it("rejects an empty description", () => {
    expect(issuesFor((d) => (d.presets[0].description = ""))).not.toEqual([]);
    expect(issuesFor((d) => (d.parties[0].description = ""))).not.toEqual([]);
  });
});
