import { describe, expect, it } from "vitest";
import { partyBuilds, playRun, runSummary } from "../../src/index.ts";
import { content, TERRITORY } from "./helpers.ts";

const party = partyBuilds(content, "starter");

// Whole runs play every fight with the AI: allow up to a minute each.
describe("an autoplayed run", () => {
  it.each(["turn", "action"] as const)(
    "ends in %s mode, by leaving or a wipe",
    (mode) => {
      const { state, events, fights } = playRun(content, {
        territory: TERRITORY,
        party,
        seed: 1,
        mode,
      });
      expect(state.outcome).not.toBeNull();
      expect(fights).toBeGreaterThan(0);
      expect(events.at(-1)?.type).toBe("runEnded");
      const summary = runSummary(content, state);
      expect(summary.roomsVisited).toBeGreaterThan(1);
      expect(summary.minutes).toBeGreaterThan(0);
    },
    60_000,
  );

  it("is the same run for the same seed", () => {
    const a = playRun(content, { territory: TERRITORY, party, seed: 4, mode: "turn" });
    const b = playRun(content, { territory: TERRITORY, party, seed: 4, mode: "turn" });
    expect(b).toEqual(a);
  }, 60_000);

  it("leaves after `maxFights` fights", () => {
    const { state, fights } = playRun(content, {
      territory: TERRITORY,
      party,
      seed: 2,
      mode: "turn",
      maxFights: 1,
    });
    expect(fights).toBe(1);
    expect(state.outcome === "extracted" || state.outcome === "wiped").toBe(true);
  }, 60_000);
});
