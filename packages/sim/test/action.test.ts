import {
  createActionFight,
  encounterSetup,
  partyBuilds,
  type ActionEvent,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import {
  actionColumns,
  actionFightResult,
  actionRow,
  playActionMatchup,
  summarizeActionFights,
} from "../src/action.ts";
import { parseOptions, partyChoice } from "../src/options.ts";
import { columnWidths } from "../src/table.ts";
import { content, encounterIds, partyIds } from "./helpers.ts";

describe("pnpm sim --mode action", () => {
  it("is asked for with --mode action, with a time limit of its own", () => {
    expect(parseOptions(["--mode", "action"])).toMatchObject({ mode: "action", maxSeconds: null });
    expect(parseOptions(["--mode", "action", "--max-seconds", "60"]).maxSeconds).toBe(60);
    expect(parseOptions(["--mode", "turn"]).mode).toBe("turn");
  });

  it("refuses what only turn-based fights have, in a sentence", () => {
    expect(() => parseOptions(["--mode", "fast"])).toThrow('--mode is "turn" or "action"');
    expect(() => parseOptions(["--max-seconds", "60"])).toThrow("add --mode action");
    expect(() => parseOptions(["--mode", "action", "--units", "--max-rounds", "5"])).toThrow(
      "--units, --max-rounds are for turn-based fights only",
    );
    expect(() => parseOptions(["--mode", "action", "--monster-hp", "120"])).toThrow(
      "--monster-hp is for turn-based fights only",
    );
  });

  it("counts wins, seconds, whiffs and dodges per fight", () => {
    const fights = [
      { winner: "players" as const, seconds: 20, whiffs: 3, dodges: 1 },
      { winner: "monsters" as const, seconds: 10, whiffs: 1, dodges: 0 },
      { winner: null, seconds: 30, whiffs: 2, dodges: 2 },
    ];
    expect(summarizeActionFights("rat-cellar", "starter", fights)).toEqual({
      encounter: "rat-cellar",
      party: "starter",
      fights: 3,
      winRate: 1 / 3,
      avgSeconds: 20,
      whiffsPerFight: 2,
      dodgesPerFight: 1,
      timeouts: 1,
    });
  });

  it("reads a fight's whiffs and dodges from its events", () => {
    const setup = encounterSetup(content, {
      encounter: encounterIds[0]!,
      party: partyBuilds(content, partyIds[0]!),
      seed: 1,
    });
    const { state } = createActionFight(content, setup);
    const cast = {
      kind: "attack" as const,
      target: { q: 0, r: 0 },
      area: [],
      startedAt: 0,
      resolvesAt: 1,
    };
    const events: ActionEvent[] = [
      { type: "whiffed", unit: "m1", cast, reason: "It missed." },
      { type: "whiffed", unit: "m2", cast, reason: "It missed." },
      { type: "dodged", unit: "p1", from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    ];
    expect(actionFightResult({ ...state, time: 12.5 }, events)).toEqual({
      winner: null,
      seconds: 12.5,
      whiffs: 2,
      dodges: 1,
    });
  });

  it("plays real pairings and prints one row each", () => {
    const party = content.parties[0]!;
    const summary = playActionMatchup(content, {
      encounter: encounterIds[0]!,
      party: partyChoice(content, party),
      seeds: 1,
      maxSeconds: 6,
    });
    expect(summary.fights).toBe(1);
    expect(summary.avgSeconds).toBeGreaterThan(0);
    expect(summary.avgSeconds).toBeLessThanOrEqual(6 + 0.1);
    const columns = actionColumns(content, [party.id]);
    const row = actionRow(content, summary);
    expect(row).toHaveLength(columns.length);
    expect(row[0]).toBe(encounterIds[0]);
    expect(columnWidths(columns, [row])).toEqual(columnWidths(columns, []));
  });
});
