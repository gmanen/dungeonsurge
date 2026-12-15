import { DEFAULT_MAX_ROUNDS, simulateMatchup, type MatchupSummary } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { balanceLines } from "../src/balance.ts";
import { customParty, selectPairings } from "../src/options.ts";
import {
  jsonReport,
  matchupNotes,
  reportHeader,
  summaryColumns,
  summaryRow,
  UNIT_COLUMNS,
  unitRows,
  unitTable,
} from "../src/report.ts";
import { columnWidths, legend, tableHeader, tableRow } from "../src/table.ts";
import {
  content,
  encounterIds,
  partyIds,
  presetIds,
  sample,
  summaryWith,
  unitWith,
} from "./helpers.ts";

describe("tables", () => {
  const columns = [{ title: "Name" }, { title: "Win %", right: true }];

  it("are as wide as their widest cell, title or declared width", () => {
    expect(columnWidths(columns, [["goblin-camp", "5%"]])).toEqual([11, 5]);
    expect(columnWidths([{ title: "Id", width: 8 }], [["abc"]])).toEqual([8]);
  });

  it("align text left and numbers right, with no spaces left at the end of a line", () => {
    const rows = [
      ["goblin-camp", "100%"],
      ["ossuary", "5%"],
    ];
    const widths = columnWidths(columns, rows);
    expect([
      ...tableHeader(columns, widths),
      ...rows.map((r) => tableRow(columns, widths, r)),
    ]).toEqual([
      "Name         Win %",
      "-----------  -----",
      "goblin-camp   100%",
      "ossuary         5%",
    ]);
    expect(tableRow([{ title: "A" }, { title: "B" }], [4, 4], ["x", ""])).toBe("x");
    expect(tableHeader([{ title: "A" }, { title: "B" }], [4, 4])[0]).toBe("A     B");
  });

  it("come with a legend: one line per column that has something to explain", () => {
    expect(
      legend([
        { title: "Encounter" },
        { title: "Win %", help: "fights the party won" },
        { title: "Rounds", help: "length of a fight" },
      ]),
    ).toEqual(["Win %   fights the party won", "Rounds  length of a fight"]);
  });
});

describe("the header of the report", () => {
  const { parties } = selectPairings(content, {
    encounters: null,
    parties: null,
    level: null,
    custom: null,
  });

  it("says how much is played, and that the leader is on autoplay too", () => {
    expect(reportHeader(content, { seeds: 20 }, encounterIds, parties)).toEqual([
      "Dungeon Surge fight report",
      `${encounterIds.length} encounters x ${partyIds.length} parties, 20 fights each ` +
        "(seeds 1 to 20). Both sides on autoplay, the leader too.",
    ]);
    expect(reportHeader(content, { seeds: 1 }, ["a"], parties.slice(0, 1))[1]).toMatch(
      /^1 encounter x 1 party, 1 fight each \(seeds 1 to 1\)/,
    );
  });

  it("says who is in a party made on the command line", () => {
    const leader = presetIds("player")[0]!;
    const followers = presetIds("companion").slice(0, 2);
    const mine = customParty(content, { leader, companions: followers });
    expect(reportHeader(content, { seeds: 5 }, ["a"], [parties[0]!, mine])[2]).toBe(
      `custom: ${leader} leads, with ${followers.join(", ")}.`,
    );
    const alone = customParty(content, { leader, companions: [] });
    expect(reportHeader(content, { seeds: 5 }, ["a"], [alone])[2]).toBe(
      `custom: ${leader} leads, alone.`,
    );
  });
});

describe("the main table", () => {
  const columns = summaryColumns(content);
  const cell = (row: string[], title: string) => row[columns.findIndex((c) => c.title === title)];

  it("has one line per pairing: win rate, length, and how the leader and its companions did", () => {
    const row = summaryRow(
      content,
      summaryWith({
        encounter: encounterIds[0]!,
        party: "starter",
        winRate: 0.6,
        avgRounds: 7.4,
        timeouts: 1,
        leader: {
          downRate: 0.35,
          damageShare: 0.52,
          damageTakenShare: 0.7,
          avgHpLeftInWins: 0.38,
        },
        companions: { ids: ["p2", "p3", "p4"], avgStanding: 2.5 },
      }),
    );
    expect(row).toEqual([
      encounterIds[0],
      String(content.encounters[0]!.recommendedLevel ?? "-"),
      "starter",
      "60%",
      "7.4",
      "35%",
      "52%",
      "70%",
      "2.5 / 3",
      "38%",
      "1",
    ]);
    expect(columns.map((c) => c.title)).toEqual([
      "Encounter",
      "Level",
      "Party",
      "Win %",
      "Rounds",
      "Ldr down",
      "Ldr dmg",
      "Ldr soak",
      "Comp. up",
      "Ldr HP",
      "Timeouts",
    ]);
  });

  it("shows a dash for what a party does not have", () => {
    // No fight won: no HP left to speak of. No damage dealt: no share of it.
    const beaten = summaryRow(
      content,
      summaryWith({ leader: { avgHpLeftInWins: null, damageShare: null } }),
    );
    expect(cell(beaten, "Ldr HP")).toBe("-");
    expect(cell(beaten, "Ldr dmg")).toBe("-");

    const alone = summaryRow(content, summaryWith({ companions: { ids: [], avgStanding: 0 } }));
    expect(cell(alone, "Comp. up")).toBe("-");

    const leaderless = summaryRow(content, summaryWith({ leader: null }));
    for (const title of ["Ldr down", "Ldr dmg", "Ldr soak", "Ldr HP"]) {
      expect(cell(leaderless, title)).toBe("-");
    }
  });

  it("shows the numbers of a real pairing", () => {
    const row = summaryRow(content, sample);
    expect(row).toHaveLength(columns.length);
    expect(cell(row, "Encounter")).toBe(sample.encounter);
    expect(cell(row, "Party")).toBe(sample.party);
    expect(cell(row, "Win %")).toBe(`${Math.round(sample.winRate * 100)}%`);
    expect(cell(row, "Ldr down")).toBe(`${Math.round(sample.leader!.downRate * 100)}%`);
    expect(cell(row, "Comp. up")).toBe(
      `${sample.companions.avgStanding.toFixed(1)} / ${sample.companions.ids.length}`,
    );
    expect(cell(row, "Timeouts")).toBe(String(sample.timeouts));
  });

  it("fits every id of the data, so rows can be printed as they come", () => {
    const widths = columnWidths(columns, []);
    expect(widths[0]).toBe(Math.max(...encounterIds.map((id) => id.length), "Encounter".length));
    const rows = encounterIds.flatMap((encounter) =>
      partyIds.map((party) => summaryRow(content, summaryWith({ encounter, party, winRate: 1 }))),
    );
    expect(columnWidths(columns, rows)).toEqual(widths);
    // The whole table stays within a wide terminal.
    expect(tableHeader(columns, widths)[0]!.length).toBeLessThanOrEqual(120);
  });

  it("is as wide as the parties played, a custom one included", () => {
    const widthOf = (parties: string[]) =>
      columnWidths(summaryColumns(content, parties), [])[
        columns.findIndex((c) => c.title === "Party")
      ];
    expect(widthOf(["custom"])).toBe("custom".length);
    expect(widthOf(["a-party-with-quite-a-long-name"])).toBe(30);
  });

  it("explains every number column in its legend", () => {
    const text = legend(columns);
    for (const column of columns) {
      if (column.right) expect(text.some((l) => l.startsWith(column.title))).toBe(true);
    }
    expect(text.find((l) => l.startsWith("Ldr dmg"))).toContain("about half");
  });
});

describe("the table of units", () => {
  const cell = (row: string[], title: string) =>
    row[UNIT_COLUMNS.findIndex((c) => c.title === title)];
  const rowsOf = (...units: MatchupSummary["units"]) => unitRows(summaryWith({ units }));

  it("shows each unit's role: leader, companion, or a dash for a monster", () => {
    const rows = rowsOf(
      unitWith({ id: "p1", name: "Brakk", role: "leader" }),
      unitWith({ id: "p2", name: "Dorn", role: "companion" }),
      unitWith({ id: "m10", name: "Rat", role: null, team: "monsters", kind: "monster" }),
    );
    expect(rows.map((row) => [cell(row, "Unit"), cell(row, "Role")])).toEqual([
      ["p1   Brakk", "leader"],
      ["p2   Dorn", "companion"],
      ["m10  Rat", "-"],
    ]);
  });

  it("shows what a unit did per fight, and its share of its side's damage", () => {
    const [row] = rowsOf(
      unitWith({
        damageDealt: 50,
        damageToEnemies: 41.2,
        damageShare: 0.64,
        damageTaken: 30.5,
        healingDone: 4,
        kills: 1.5,
        downRate: 0.25,
      }),
    );
    expect(row!.slice(2, 8)).toEqual(["41.2", "64%", "30.5", "4.0", "1.5", "25%"]);
    expect(cell(rowsOf(unitWith({ damageShare: null }))[0]!, "Share")).toBe("-");
  });

  it("lists a companion's rules in the order it tries them, the ones it never used too", () => {
    const [row] = rowsOf(
      unitWith({
        role: "companion",
        loadout: ["cover", "finish", "jab"],
        skillsUsed: { finish: 1.5, cover: 0, jab: 0.4 },
      }),
    );
    expect(cell(row!, "Skills")).toBe("cover 0.0, finish 1.5, jab 0.4");
  });

  it("lists anyone else's skills the most used first", () => {
    const [row] = rowsOf(
      unitWith({
        role: "leader",
        loadout: ["cover", "finish", "jab"],
        skillsUsed: { finish: 1.5, cover: 0, jab: 0.4, bash: 1.5 },
      }),
    );
    expect(cell(row!, "Skills")).toBe("bash 1.5, finish 1.5, jab 0.4, cover 0.0");
  });

  it("lists how often each reaction fired per fight, the ones that never did too", () => {
    const [row, none] = rowsOf(
      unitWith({ reactions: { "step-in": 0, block: 2.2, guard: 0.3 } }),
      unitWith({ reactions: {} }),
    );
    expect(cell(row!, "Reactions")).toBe("block 2.2, guard 0.3, step-in 0.0");
    expect(cell(none!, "Reactions")).toBe("");
  });

  it("explains every column in its legend", () => {
    const text = legend(UNIT_COLUMNS);
    expect(text).toHaveLength(UNIT_COLUMNS.length);
    for (const [i, column] of UNIT_COLUMNS.entries()) {
      expect(text[i]!.startsWith(`${column.title} `)).toBe(true);
    }
  });
});

describe("the notes on a pairing", () => {
  it("say how the fights ended and what the leader and its companions each did", () => {
    const notes = matchupNotes(
      summaryWith({
        fights: 20,
        wins: 12,
        losses: 7,
        draws: 0,
        timeouts: 1,
        leader: {
          downs: 7,
          avgDownRound: 5.5,
          avgHpLeftInWins: 0.41,
          damageShare: 0.52,
          killShare: 0.6,
          damageTakenShare: 0.3,
        },
        companions: {
          ids: ["p2", "p3", "p4"],
          avgStanding: 2.5,
          protections: 1.3,
          damageShare: 0.48,
          killShare: 0.4,
          damageTakenShare: 0.7,
        },
      }),
    );
    expect(notes).toEqual([
      "20 fights: 12 won, 7 lost, 0 drawn, 1 stopped at the round limit.",
      "Leader      52% of the party's damage, 60% of its kills, 30% of the damage it took.",
      "            Down in 7 fights, in round 5.5 on average; 41% of its HP left in the fights won.",
      "Companions  48% of the party's damage, 40% of its kills, 70% of the damage it took.",
      "            2.5 of 3 standing at the end; stepped in for an ally 1.3 times per fight.",
    ]);
  });

  it("say so when the leader never went down, and nothing of HP left without a win", () => {
    const safe = matchupNotes(
      summaryWith({ leader: { downs: 0, avgDownRound: null, avgHpLeftInWins: 0.9 } }),
    );
    expect(safe[2]).toBe("            Never down; 90% of its HP left in the fights won.");
    const beaten = matchupNotes(
      summaryWith({ leader: { downs: 1, avgDownRound: 3, avgHpLeftInWins: null } }),
    );
    expect(beaten[2]).toBe("            Down in 1 fight, in round 3.0 on average.");
  });

  it("leave out what a party does not have: no leader, or no companions", () => {
    const notes = matchupNotes(summaryWith({ leader: null, companions: { ids: [] } }));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/^1 fight: /);
  });
});

describe("the report on real fights", () => {
  const eliteEncounter = content.encounters.find((e) => e.monsters.some((m) => m.elite))!;
  const summary: MatchupSummary = simulateMatchup(content, {
    encounter: eliteEncounter.id,
    party: "starter",
    seeds: 2,
  });

  it("can list what every unit did, elites marked, the leader first", () => {
    const rows = unitRows(summary);
    expect(rows).toHaveLength(summary.units.length);
    const elite = eliteEncounter.monsters.find((m) => m.elite)!.elite!;
    const eliteRows = rows.filter((row) => row[0]!.endsWith("(elite)"));
    expect(eliteRows.map((row) => row[0])).toEqual(
      summary.units.filter((u) => u.elite).map((u) => expect.stringContaining(u.name)),
    );
    expect(eliteRows.some((row) => row[0]!.includes(elite.name))).toBe(true);
    expect(rows[0]![0]).toMatch(/^p1 +\S/);
    expect(rows[0]![1]).toBe("leader");
    expect(rows.filter((row) => row[1] === "companion")).toHaveLength(
      content.parties.find((p) => p.id === "starter")!.companions.length,
    );
  });

  it("prints a pairing in full: its name, its notes, then its units", () => {
    const rows = unitRows(summary);
    const notes = matchupNotes(summary);
    const table = unitTable(summary);
    expect(table[0]).toBe(`${eliteEncounter.id} x starter`);
    expect(table.slice(1, 1 + notes.length)).toEqual(notes.map((line) => `  ${line}`));
    expect(table).toHaveLength(1 + notes.length + 1 + 2 + rows.length);
    expect(table.every((line) => line === line.trimEnd())).toBe(true);
  });
});

describe("the report as JSON", () => {
  const { parties } = selectPairings(content, {
    encounters: null,
    parties: [partyIds[0]!],
    level: null,
    custom: { leader: presetIds("player")[0]!, companions: [] },
  });
  const summaries = [
    summaryWith({ party: parties[0]!.id, winRate: 0.7 }),
    summaryWith({ party: parties[1]!.id, winRate: 0.2 }),
  ];
  const target = { min: 55, max: 85 };
  const report = jsonReport(content, { seeds: 7, maxRounds: null, target }, parties, summaries);

  it("holds every matchup summary as it is, in the order played", () => {
    expect(report.matchups).toEqual(summaries);
  });

  it("says what was played: seeds, round limit, target, and who is in each party", () => {
    expect(report).toMatchObject({ seeds: 7, maxRounds: DEFAULT_MAX_ROUNDS, target });
    expect(report.parties).toEqual(parties);
    expect(report.parties[1]).toMatchObject({ id: "custom", companions: [] });
    expect(jsonReport(content, { seeds: 7, maxRounds: 12, target }, [], []).maxRounds).toBe(12);
  });

  it("holds the balance view: one line per encounter against the target", () => {
    expect(report.balance).toEqual(balanceLines(content, summaries, target));
    expect(report.balance[0]).toMatchObject({
      verdict: "hardForSome",
      below: ["custom"],
      inBand: [partyIds[0]],
    });
  });

  it("survives being written and read back, so two runs can be compared by a script", () => {
    const real = jsonReport(content, { seeds: 1, maxRounds: null, target }, parties, [sample]);
    expect(JSON.parse(JSON.stringify(real))).toEqual(real);
    // Shares that do not exist are null, not a missing key.
    const text = JSON.stringify(
      jsonReport(
        content,
        { seeds: 1, maxRounds: null, target },
        [],
        [summaryWith({ leader: { damageShare: null } })],
      ),
    );
    expect(text).toContain('"damageShare":null');
  });
});
