import { describe, expect, it } from "vitest";
import { encounterSetup, partyBuilds, simulateFight } from "../src/index.ts";
import { content } from "./helpers.ts";

const starter = partyBuilds(content, "starter");

describe("auto-played fights", () => {
  it("play every encounter to the end without an illegal command", () => {
    for (const encounter of content.encounters) {
      for (let seed = 1; seed <= 10; seed++) {
        const result = simulateFight(
          content,
          encounterSetup(content, { encounter: encounter.id, party: starter, seed }),
        );
        expect(result.timedOut, `${encounter.id} seed ${seed} never ended`).toBe(false);
        expect(["players", "monsters"]).toContain(result.winner);
      }
    }
  });

  it("replay exactly from the same seed", () => {
    const run = (seed: number) =>
      simulateFight(
        content,
        encounterSetup(content, { encounter: "goblin-camp", party: starter, seed }),
      );
    expect(run(7).events).toEqual(run(7).events);
    expect(run(7).events).not.toEqual(run(8).events);
  });
});
