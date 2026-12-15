import { loadContent } from "@dungeonsurge/content";
import { simulateMatchup, type MatchupSummary } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import {
  columnWidths,
  parseOptions,
  selectPairings,
  summaryColumns,
  summaryRow,
  tableHeader,
  tableRow,
  unitRows,
  unitTable,
  USAGE,
} from "../src/report.ts";

const content = loadContent();
const encounterIds = content.encounters.map((e) => e.id);
const partyIds = content.parties.map((p) => p.id);

describe("pnpm sim options", () => {
  it("default to twenty fights of everything", () => {
    expect(parseOptions([])).toEqual({
      seeds: 20,
      encounters: null,
      parties: null,
      level: null,
      units: false,
      maxRounds: null,
      help: false,
    });
  });

  it("read the seed count, the filters and the switches", () => {
    expect(
      parseOptions([
        "--seeds",
        "5",
        "--encounter",
        "rat-cellar, goblin-camp",
        "--party=starter",
        "--level",
        "12",
        "--max-rounds",
        "30",
        "--units",
      ]),
    ).toEqual({
      seeds: 5,
      encounters: ["rat-cellar", "goblin-camp"],
      parties: ["starter"],
      level: 12,
      units: true,
      maxRounds: 30,
      help: false,
    });
  });

  it('accept the "--" pnpm passes along', () => {
    expect(parseOptions(["--", "--seeds", "3"]).seeds).toBe(3);
  });

  it("refuse a seed count that is not a whole number above zero, in words", () => {
    for (const value of ["0", "-2", "1.5", "many"]) {
      expect(() => parseOptions([`--seeds=${value}`])).toThrow(
        "--seeds wants a whole number above 0.",
      );
    }
  });

  it("refuse an option that does not exist", () => {
    expect(() => parseOptions(["--speed", "9"])).toThrow(/speed/);
  });

  it("describe every option in the usage text", () => {
    for (const option of ["seeds", "encounter", "party", "level", "units", "max-rounds", "help"]) {
      expect(USAGE).toContain(`--${option}`);
    }
  });
});

describe("pairings to play", () => {
  const all = { encounters: null, parties: null, level: null };

  it("are every encounter with every party by default, in data order", () => {
    expect(selectPairings(content, all)).toEqual({ encounters: encounterIds, parties: partyIds });
  });

  it("keep data order whatever the order asked for", () => {
    const wanted = [encounterIds[1]!, encounterIds[0]!];
    expect(selectPairings(content, { ...all, encounters: wanted }).encounters).toEqual([
      encounterIds[0],
      encounterIds[1],
    ]);
  });

  it("can be narrowed to the encounters recommended for a party level", () => {
    const level = content.encounters.find((e) => e.recommendedLevel !== undefined)!
      .recommendedLevel as number;
    const { encounters } = selectPairings(content, { ...all, level });
    expect(encounters.length).toBeGreaterThan(0);
    expect(encounters).toEqual(
      content.encounters.filter((e) => e.recommendedLevel === level).map((e) => e.id),
    );
  });

  it("refuse an id the data does not have and list the ones it has", () => {
    expect(() => selectPairings(content, { ...all, encounters: ["moon"] })).toThrow(
      `There is no encounter "moon". Known: ${encounterIds.join(", ")}.`,
    );
    expect(() => selectPairings(content, { ...all, parties: ["nobody"] })).toThrow(
      `There is no party "nobody". Known: ${partyIds.join(", ")}.`,
    );
  });

  it("refuse filters that leave nothing to play", () => {
    expect(() => selectPairings(content, { ...all, level: 99 })).toThrow(
      "No encounter matches these options.",
    );
  });
});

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
});

describe("the report on real fights", () => {
  const eliteEncounter = content.encounters.find((e) => e.monsters.some((m) => m.elite))!;
  const summary: MatchupSummary = simulateMatchup(content, {
    encounter: eliteEncounter.id,
    party: "starter",
    seeds: 2,
  });

  it("has one line per pairing: win rate, rounds, who is left standing", () => {
    const columns = summaryColumns(content);
    const row = summaryRow(content, summary);
    expect(row).toHaveLength(columns.length);
    expect(row[0]).toBe(eliteEncounter.id);
    expect(row[1]).toBe(String(eliteEncounter.recommendedLevel));
    expect(row[2]).toBe("starter");
    expect(row[3]).toMatch(/^\d+%$/);
    expect(row[4]).toMatch(/^\d+\.\d$/);
    expect(row[5]).toMatch(new RegExp(`^\\d\\.\\d / ${summary.partySize}$`));
    expect(row[6]).toMatch(/^\d+%$/);
    expect(row[7]).toBe(String(summary.timeouts));

    // Every id of the data fits its column, so rows can be printed as they come.
    const widths = columnWidths(columns, []);
    expect(widths[0]).toBe(Math.max(...encounterIds.map((id) => id.length), "Encounter".length));
    for (const line of [...tableHeader(columns, widths), tableRow(columns, widths, row)]) {
      expect(line.length).toBeLessThanOrEqual(widths.reduce((a, b) => a + b + 2, -2));
    }
  });

  it("can list what every unit did, elites marked", () => {
    const rows = unitRows(summary);
    expect(rows).toHaveLength(summary.units.length);
    const elite = eliteEncounter.monsters.find((m) => m.elite)!.elite!;
    const eliteRows = rows.filter((row) => row[0]!.endsWith("(elite)"));
    expect(eliteRows.map((row) => row[0])).toEqual(
      summary.units.filter((u) => u.elite).map((u) => expect.stringContaining(u.name)),
    );
    expect(eliteRows.some((row) => row[0]!.includes(elite.name))).toBe(true);
    expect(rows[0]![0]).toMatch(/^p1 +\S/);

    const table = unitTable(summary);
    expect(table[0]).toBe(`${eliteEncounter.id} x starter`);
    expect(table).toHaveLength(rows.length + 3);
    expect(table.every((line) => line === line.trimEnd())).toBe(true);
  });
});
