import { describe, expect, it } from "vitest";
import { fightColumns, fightRow, playPairing, summarize, type FightReport } from "../src/fight.ts";
import { partyChoice } from "../src/options.ts";
import { content, encounterIds } from "./helpers.ts";

const report = (changes: Partial<FightReport>): FightReport => ({
  won: true,
  seconds: 60,
  downed: 0,
  playerMoves: 60,
  otherMoves: 120,
  answers: 0,
  openings: 0,
  paidOff: 0,
  lines: 0,
  spells: 0,
  guarded: 0,
  released: 0,
  fronts: 0,
  bigBlows: 0,
  huddles: 0,
  ...changes,
});

describe("pnpm sim", () => {
  it("sums fights up as means", () => {
    expect(summarize([report({}), report({ won: false, downed: 3 })])).toMatchObject({
      winRate: 0.5,
      downed: 1.5,
      seconds: 60,
    });
  });

  it("prints a cell per column", () => {
    const summary = { encounter: "e", party: "p", fights: 1, ...summarize([report({})]) };
    const row = fightRow(summary);
    expect(row).toHaveLength(fightColumns(["e"], ["p"]).length);
    expect(row.slice(0, 7)).toEqual(["e", "p", "100%", "60", "0.0", "60", "120"]);
  });

  it("plays a party's fights to their end", () => {
    const party = partyChoice(content, content.parties[0]!);
    const s = playPairing(content, { encounter: encounterIds[0]!, party, seeds: 1 });
    expect(s.playerMoves).toBeGreaterThan(5);
    expect(s.seconds).toBeGreaterThan(3);
  }, 60_000);
});
