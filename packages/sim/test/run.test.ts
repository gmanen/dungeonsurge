import { describe, expect, it } from "vitest";
import { parseOptions, partyChoice } from "../src/options.ts";
import { playPartyRuns, runColumns, runRow, summarizeRuns } from "../src/run.ts";
import { createRun } from "@dungeonsurge/core";
import { content } from "./helpers.ts";

const mapIsStub = (() => {
  try {
    const party = content.parties[0]!;
    const builds = [party.leader, ...party.companions].map((id) =>
      content.presets.find((p) => p.id === id)!,
    );
    createRun(content, { territory: content.territories[0]!.id, party: builds, seed: 1 });
    return false;
  } catch (error) {
    return /not built yet/.test(String(error));
  }
})();

describe("pnpm sim --run", () => {
  it("is asked for with --run, and plays in real time", () => {
    expect(parseOptions(["--run"])).toMatchObject({ run: true, mode: "action" });
    expect(parseOptions(["--run", "--mode", "action", "--seeds", "3"])).toMatchObject({
      run: true,
      mode: "action",
      seeds: 3,
    });
    expect(() => parseOptions(["--run", "--mode", "turn"])).toThrow(
      "--run plays whole runs in real time: leave out --mode turn.",
    );
  });

  it("refuses what only single fights have, in a sentence", () => {
    expect(() => parseOptions(["--run", "--encounter", "rat-cellar"])).toThrow(
      "--encounter is for single fights only",
    );
  });

  it("sums up runs: completed, extracted, wiped, fights, minutes and items", () => {
    const s = summarizeRuns("starter", [
      { complete: true, outcome: "extracted", fights: 6, minutes: 90, itemsFound: 5 },
      { complete: false, outcome: "wiped", fights: 2, minutes: 30, itemsFound: 1 },
    ]);
    expect(s).toEqual({
      party: "starter",
      runs: 2,
      completeRate: 0.5,
      extractedRate: 0.5,
      wipedRate: 0.5,
      avgFights: 4,
      avgMinutes: 60,
      avgItems: 3,
    });
    expect(runRow(s)).toEqual(["starter", "50%", "50%", "50%", "4.0", "60.0", "3.0"]);
    expect(runColumns(["starter"])).toHaveLength(7);
  });

  // Needs the map work's generator, sight and light: skipped while they are stubs.
  it.skipIf(mapIsStub)(
    "plays a party's runs to their end",
    () => {
      const party = content.parties[0]!;
      const s = playPartyRuns(content, { party: partyChoice(content, party), seeds: 1 });
      expect(s.runs).toBe(1);
      expect(s.extractedRate + s.wipedRate).toBe(1);
    },
    60_000,
  );
});
