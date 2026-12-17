import { describe, expect, it } from "vitest";
import {
  balanceColumns,
  balanceLine,
  balanceLines,
  balanceRow,
  caveats,
  DEFAULT_TARGET,
  verdictText,
  type Band,
} from "../src/balance.ts";
import { columnWidths, legend, tableHeader, tableRow } from "../src/table.ts";
import { content, encounterIds, pointsOf, summaryWith } from "./helpers.ts";

const target: Band = { min: 55, max: 85 };
const [first, second] = encounterIds as [string, string];

/** One encounter played by parties a, b, c... that won these shares of their fights. */
const played = (encounter: string, winRates: number[]) =>
  winRates.map((winRate, i) =>
    summaryWith({ encounter, party: String.fromCharCode(97 + i), winRate }),
  );
const line = (winRates: number[], band: Band = target) =>
  balanceLine(content, first, played(first, winRates), band);

describe("the balance view", () => {
  it("aims at 55% to 85% of fights won unless told otherwise", () => {
    expect(DEFAULT_TARGET).toEqual({ min: 55, max: 85 });
  });

  it("gives the lowest and the highest win rate among the parties", () => {
    expect(line([0.6, 0.2, 0.9])).toMatchObject({
      encounter: first,
      minWinRate: 0.2,
      maxWinRate: 0.9,
    });
  });

  it("says which parties win too rarely, as wanted, and too often", () => {
    expect(line([0.6, 0.2, 0.9, 0.7])).toMatchObject({
      below: ["b"],
      inBand: ["a", "d"],
      above: ["c"],
    });
  });

  it("an encounter every party wins inside the target is ok", () => {
    expect(line([0.6, 0.7, 0.8]).verdict).toBe("ok");
    expect(verdictText(line([0.6, 0.7, 0.8]))).toBe("ok");
  });

  it("the ends of the target are inside it: 11 and 17 wins out of 20 are fine for 55-85", () => {
    expect(line([11 / 20, 17 / 20]).verdict).toBe("ok");
    expect(line([10 / 20, 17 / 20]).below).toEqual(["a"]);
    expect(line([11 / 20, 18 / 20]).above).toEqual(["b"]);
  });

  it("an encounter every party loses too often is too hard", () => {
    expect(line([0, 0.3, 0.5]).verdict).toBe("tooHard");
    expect(verdictText(line([0, 0.3, 0.5]))).toBe("too hard");
  });

  it("an encounter every party wins too often is too easy", () => {
    expect(line([0.9, 1]).verdict).toBe("tooEasy");
    expect(verdictText(line([0.9, 1]))).toBe("too easy");
  });

  it("an encounter too hard for some parties only says for how many", () => {
    expect(line([0.2, 0.6, 0.3, 0.7]).verdict).toBe("hardForSome");
    expect(verdictText(line([0.2, 0.6, 0.3, 0.7]))).toBe("too hard for 2 of 4");
  });

  it("an encounter too easy for some parties only says for how many", () => {
    expect(line([0.95, 0.6, 0.7]).verdict).toBe("easyForSome");
    expect(verdictText(line([0.95, 0.6, 0.7]))).toBe("too easy for 1 of 3");
  });

  it("an encounter too hard for some and too easy for others is uneven", () => {
    expect(line([0.2, 0.6, 1, 0.9]).verdict).toBe("uneven");
    expect(verdictText(line([0.2, 0.6, 1, 0.9]))).toBe(
      "uneven: too hard for 1, too easy for 2 of 4",
    );
    expect(line([0, 1]).verdict).toBe("uneven");
  });

  it("judges against the target it is given", () => {
    expect(line([0.4, 0.5], { min: 40, max: 50 }).verdict).toBe("ok");
    expect(line([0.6, 0.7], { min: 90, max: 100 }).verdict).toBe("tooHard");
    expect(line([0.6, 0.7], { min: 0, max: 10 }).verdict).toBe("tooEasy");
  });

  it("gives the range of the leader's share of the damage across the parties", () => {
    const summaries = [
      summaryWith({ encounter: first, party: "a", leader: { damageShare: 0.62 } }),
      summaryWith({ encounter: first, party: "b", leader: { damageShare: 0.45 } }),
      summaryWith({ encounter: first, party: "c", leader: { damageShare: null } }),
      summaryWith({ encounter: first, party: "d", leader: null }),
    ];
    expect(balanceLine(content, first, summaries, target)).toMatchObject({
      minLeaderDamageShare: 0.45,
      maxLeaderDamageShare: 0.62,
    });
    expect(balanceLine(content, first, summaries.slice(2), target)).toMatchObject({
      minLeaderDamageShare: null,
      maxLeaderDamageShare: null,
    });
  });

  it("gives the length of the fights: the party with the shortest to the one with the longest", () => {
    const summaries = [
      summaryWith({ encounter: first, party: "a", avgRounds: 9.25 }),
      summaryWith({ encounter: first, party: "b", avgRounds: 4.5 }),
      summaryWith({ encounter: first, party: "c", avgRounds: 6 }),
    ];
    expect(balanceLine(content, first, summaries, target)).toMatchObject({
      minRounds: 4.5,
      maxRounds: 9.25,
    });
  });

  it("gives the action points left by leaders, companions and monsters, all the parties together", () => {
    const summaries = [
      summaryWith({
        encounter: first,
        party: "a",
        actionPoints: {
          leader: pointsOf({ turns: 10, available: 60, spent: 50, unspent: 10 }),
          companions: pointsOf({ turns: 20, available: 120, spent: 60, unspent: 60 }),
          monsters: pointsOf({ turns: 30, available: 120, spent: 90, unspent: 30 }),
        },
      }),
      summaryWith({
        encounter: first,
        party: "b",
        actionPoints: {
          // A leader who goes alone, in a fight three times as long.
          leader: pointsOf({ turns: 30, available: 180, spent: 110, unspent: 70 }),
          companions: null,
          monsters: pointsOf({ turns: 10, available: 40, spent: 40 }),
        },
      }),
    ];
    const { actionPoints } = balanceLine(content, first, summaries, target);
    // 80 points left of 240: the turns of both parties count, not the mean of 17% and 39%.
    expect(actionPoints.leader).toMatchObject({ turns: 40, available: 240, unspent: 80 });
    expect(actionPoints.leader!.unspentShare).toBeCloseTo(1 / 3);
    expect(actionPoints.companions!.unspentShare).toBeCloseTo(0.5);
    expect(actionPoints.monsters!.unspentShare).toBeCloseTo(30 / 160);
    expect(balanceLine(content, first, summaries.slice(1), target).actionPoints.companions).toBe(
      null,
    );
  });

  it("counts the fights stopped at the round limit and the stalled turns of all the parties", () => {
    const summaries = [
      summaryWith({ encounter: first, party: "a", timeouts: 2, stalls: 0 }),
      summaryWith({ encounter: first, party: "b", timeouts: 1, stalls: 4 }),
      summaryWith({ encounter: second, party: "a", timeouts: 7, stalls: 7 }),
    ];
    expect(balanceLine(content, first, summaries, target)).toMatchObject({
      timeouts: 3,
      stalls: 4,
    });
  });

  it("says what makes the win rates doubtful: fights that never ended, turns it had to end", () => {
    const doubt = (timeouts: number, stalls: number) =>
      caveats(
        balanceLine(
          content,
          first,
          [summaryWith({ encounter: first, party: "a", timeouts, stalls })],
          target,
        ),
      );
    expect(doubt(0, 0)).toEqual([]);
    expect(doubt(3, 0)).toEqual(["3 fights stopped at the round limit"]);
    expect(doubt(1, 0)).toEqual(["1 fight stopped at the round limit"]);
    expect(doubt(0, 1)).toEqual(["1 stalled turn"]);
    expect(doubt(2, 5)).toEqual(["2 fights stopped at the round limit", "5 stalled turns"]);
  });

  it("has one line per encounter, in the order played, each from its own fights", () => {
    const lines = balanceLines(
      content,
      [...played(first, [0.6, 0.7]), ...played(second, [0.1, 0.9])],
      target,
    );
    expect(lines.map((l) => [l.encounter, l.verdict])).toEqual([
      [first, "ok"],
      [second, "uneven"],
    ]);
    expect(lines[0]!.level).toBe(content.encounters[0]!.recommendedLevel ?? null);
    expect(balanceLines(content, [], target)).toEqual([]);
  });
});

describe("the balance table", () => {
  const columns = balanceColumns(content, target);

  it("marks the encounters to retune and leaves the others unmarked", () => {
    const ok = balanceRow(line([0.6, 0.8]));
    const hard = balanceRow(line([0.1, 0.3]));
    expect(ok).toHaveLength(columns.length);
    expect(ok[0]).toBe("");
    expect(hard[0]).toBe("!");
    expect(ok.at(-1)).toBe("ok");
    expect(hard.at(-1)).toBe("too hard");
  });

  it("shows the win rates as a range, or as one number when all parties agree", () => {
    const cell = (row: string[], title: string) => row[columns.findIndex((c) => c.title === title)];
    expect(cell(balanceRow(line([0.2, 1, 0.6])), "Win %")).toBe("20% to 100%");
    expect(cell(balanceRow(line([0.6, 0.6])), "Win %")).toBe("60%");
    expect(cell(balanceRow(line([0.7])), "Encounter")).toBe(first);
    expect(cell(balanceRow(line([0.7])), "Level")).toBe(
      String(content.encounters[0]!.recommendedLevel ?? "-"),
    );

    const shares = [
      summaryWith({ encounter: first, party: "a", leader: { damageShare: 0.62 } }),
      summaryWith({ encounter: first, party: "b", leader: { damageShare: 0.45 } }),
    ];
    expect(cell(balanceRow(balanceLine(content, first, shares, target)), "Ldr dmg")).toBe(
      "45% to 62%",
    );
    const leaderless = [summaryWith({ encounter: first, party: "a", leader: null })];
    expect(cell(balanceRow(balanceLine(content, first, leaderless, target)), "Ldr dmg")).toBe("-");
  });

  it("shows how long the fights last, as a range across the parties", () => {
    const cell = (row: string[], title: string) => row[columns.findIndex((c) => c.title === title)];
    const rounds = (...avgRounds: number[]) =>
      cell(
        balanceRow(
          balanceLine(
            content,
            first,
            avgRounds.map((n, i) =>
              summaryWith({ encounter: first, party: `p${i}`, avgRounds: n }),
            ),
            target,
          ),
        ),
        "Rounds",
      );
    expect(rounds(4.5, 9.25, 6)).toBe("4.5 to 9.3");
    expect(rounds(7, 7.04)).toBe("7.0");
  });

  it("shows the action points left unspent: leaders / companions / monsters, in percent", () => {
    const cell = (row: string[], title: string) => row[columns.findIndex((c) => c.title === title)];
    const row = balanceRow(
      balanceLine(
        content,
        first,
        [
          summaryWith({
            encounter: first,
            party: "a",
            actionPoints: {
              leader: pointsOf({ turns: 10, available: 60, spent: 40, unspent: 20 }),
              companions: null,
              // Monsters that never spend a point: the thing to see before giving them more.
              monsters: pointsOf({ turns: 10, available: 40, unspent: 40 }),
            },
          }),
        ],
        target,
      ),
    );
    expect(cell(row, "AP left")).toBe("33/-/100");
  });

  it("adds to the verdict what makes it doubtful", () => {
    const row = (timeouts: number, stalls: number) =>
      balanceRow(
        balanceLine(
          content,
          first,
          [summaryWith({ encounter: first, party: "a", winRate: 0.2, timeouts, stalls })],
          target,
        ),
      ).at(-1);
    expect(row(0, 0)).toBe("too hard");
    expect(row(6, 0)).toBe("too hard; 6 fights stopped at the round limit");
    expect(row(6, 2)).toBe("too hard; 6 fights stopped at the round limit; 2 stalled turns");
  });

  it("fits every encounter of the data, so lines can be printed as they come", () => {
    const widths = columnWidths(columns, []);
    // The widest the cells get: the longest fights there can be, and nobody spending a point.
    const idle = pointsOf({ turns: 1, available: 6, unspent: 6 });
    const rows = encounterIds.map((id) =>
      balanceRow(
        balanceLine(
          content,
          id,
          played(id, [0, 1]).map((s, i) => ({
            ...s,
            avgRounds: i === 0 ? 10.5 : 40,
            actionPoints: { leader: idle, companions: idle, monsters: idle },
          })),
          target,
        ),
      ),
    );
    // Only the last column, the verdict, may run past its title.
    expect(columnWidths(columns, rows).slice(0, -1)).toEqual(widths.slice(0, -1));
    expect(tableHeader(columns, widths)[0]).toMatch(
      /^! +Encounter +Level +Win % +Ldr dmg +Rounds +AP left +Verdict$/,
    );
    expect(tableRow(columns, widths, rows[0]!)).toMatch(
      /^! +\S+ +\S+ +0% to 100% +\S+ +10\.5 to 40\.0 +100\/100\/100 +uneven: /,
    );
    expect(tableRow(columns, widths, balanceRow(line([0.7])))).toMatch(/^ +\S+.* ok$/);
  });

  it("explains its columns and names the target", () => {
    const text = legend(balanceColumns(content, { min: 60, max: 80 }));
    expect(text[0]).toMatch(/^! +.*60% to 80%$/);
    for (const title of ["Level", "Win %", "Ldr dmg", "Rounds", "AP left", "Verdict"]) {
      expect(text.some((l) => l.startsWith(title))).toBe(true);
    }
  });
});
