import { DEFAULT_MAX_ROUNDS, simulateMatchup, type MatchupSummary } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { balanceLines } from "../src/balance.ts";
import { customParty, selectPairings } from "../src/options.ts";
import {
  combosSection,
  detailLegends,
  IDLE_COLUMNS,
  idleReason,
  idleRows,
  jsonReport,
  matchupDetails,
  matchupNotes,
  PAYOFF_COLUMNS,
  payoffRows,
  POINT_COLUMNS,
  pointRows,
  pointsSection,
  reportHeader,
  SETUP_COLUMNS,
  setupRows,
  stallWarnings,
  summaryColumns,
  summaryRow,
  UNIT_COLUMNS,
  unitRows,
  unitTable,
  whatIfText,
} from "../src/report.ts";
import { columnWidths, legend, tableHeader, tableRow } from "../src/table.ts";
import {
  combosWith,
  content,
  encounterIds,
  partyIds,
  pointsOf,
  presetIds,
  sample,
  setUpBy,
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

describe("a what-if on the monsters", () => {
  it("is said in a sentence above the tables", () => {
    expect(whatIfText({ actionPoints: 1 })).toBe(
      "What if: every monster gets 1 more action point per turn.",
    );
    expect(whatIfText({ hp: 1.2 })).toBe("What if: every monster has 120% of its HP.");
    expect(whatIfText({ damage: 0.8 })).toBe(
      "What if: every monster hits with its weapon at 80% of its damage.",
    );
  });

  it("says that points taken away never leave a monster unable to act", () => {
    expect(whatIfText({ actionPoints: -2 })).toBe(
      "What if: every monster gets 2 fewer action points per turn " +
        "(never fewer than its attack and its skills cost).",
    );
  });

  it("lists every change tried at once", () => {
    expect(whatIfText({ actionPoints: 2, hp: 0.5, damage: 1.5 })).toBe(
      "What if: every monster gets 2 more action points per turn, has 50% of its HP " +
        "and hits with its weapon at 150% of its damage.",
    );
  });

  it("is the last line of the header, and is not there for the data as it is", () => {
    const { parties } = selectPairings(content, {
      encounters: null,
      parties: null,
      level: null,
      custom: null,
    });
    const plain = reportHeader(content, { seeds: 5 }, encounterIds, parties);
    expect(reportHeader(content, { seeds: 5, monsters: null }, encounterIds, parties)).toEqual(
      plain,
    );
    expect(reportHeader(content, { seeds: 5, monsters: { hp: 2 } }, encounterIds, parties)).toEqual(
      [...plain, "What if: every monster has 200% of its HP."],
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
        actionPoints: {
          leader: pointsOf({ turns: 10, available: 60, spent: 40, unspent: 20 }),
          companions: pointsOf({ turns: 30, available: 180, spent: 135, unspent: 45 }),
          monsters: pointsOf({ turns: 40, available: 160, spent: 120, unspent: 40 }),
        },
        combos: combosWith({ payoffs: 2.4, payoffsSetUpByAllies: 1.5 }),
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
      "33/25/25",
      "1.5/2.4",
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
      "AP left",
      "Payoffs",
      "Timeouts",
    ]);
  });

  it("a leader that wastes a third of its points shows as 33 at the head of AP left", () => {
    const wasteful = summaryRow(
      content,
      summaryWith({
        actionPoints: {
          leader: pointsOf({ turns: 5, available: 30, spent: 20, unspent: 10 }),
          companions: pointsOf({ turns: 5, available: 30, spent: 30 }),
          monsters: pointsOf({ turns: 5, available: 20, spent: 15, unspent: 5 }),
        },
      }),
    );
    expect(cell(wasteful, "AP left")).toBe("33/0/25");
  });

  it("monsters that never spend their points show as 100 at the end of AP left", () => {
    const asleep = summaryRow(
      content,
      summaryWith({
        actionPoints: {
          leader: pointsOf({ turns: 5, available: 30, spent: 30 }),
          companions: pointsOf({ turns: 5, available: 30, spent: 24, unspent: 6 }),
          monsters: pointsOf({ turns: 5, available: 20, unspent: 20, idleTurns: 5 }),
        },
      }),
    );
    expect(cell(asleep, "AP left")).toBe("0/20/100");
  });

  it("shows the party's payoffs per fight: those somebody else had set up, then all of them", () => {
    const none = summaryRow(content, summaryWith({ combos: combosWith() }));
    expect(cell(none, "Payoffs")).toBe("0.0/0.0");
    const some = summaryRow(
      content,
      summaryWith({ combos: combosWith({ payoffs: 3, payoffsSetUpByAllies: 0.25 }) }),
    );
    expect(cell(some, "Payoffs")).toBe("0.3/3.0");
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

    // A part nobody plays, or that never had a point to spend, has no share left.
    const monstersOnly = summaryRow(
      content,
      summaryWith({
        actionPoints: {
          leader: null,
          companions: pointsOf({ turns: 2 }),
          monsters: pointsOf({ turns: 4, available: 16, spent: 12, unspent: 4 }),
        },
      }),
    );
    expect(cell(monstersOnly, "AP left")).toBe("-/-/25");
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
    expect(cell(row, "AP left")).toMatch(/^\d+\/\d+\/\d+$/);
    expect(cell(row, "Payoffs")).toBe(
      `${sample.combos.payoffsSetUpByAllies.toFixed(1)}/${sample.combos.payoffs.toFixed(1)}`,
    );
  });

  it("fits every id of the data, so rows can be printed as they come", () => {
    const widths = columnWidths(columns, []);
    expect(widths[0]).toBe(Math.max(...encounterIds.map((id) => id.length), "Encounter".length));
    const idle = pointsOf({ turns: 1, available: 6, unspent: 6 });
    const rows = encounterIds.flatMap((encounter) =>
      partyIds.map((party) =>
        summaryRow(
          content,
          summaryWith({
            encounter,
            party,
            winRate: 1,
            // The widest the new cells get: nobody spends a point, ten payoffs a fight.
            actionPoints: { leader: idle, companions: idle, monsters: idle },
            combos: combosWith({ payoffs: 10, payoffsSetUpByAllies: 10 }),
          }),
        ),
      ),
    );
    expect(columnWidths(columns, rows)).toEqual(widths);
    // The whole table stays within a wide terminal, the win rates well to the left.
    expect(tableHeader(columns, widths)[0]!.length).toBeLessThanOrEqual(140);
    expect(tableHeader(columns, widths)[0]!.indexOf("Win %")).toBeLessThan(50);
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

describe("stalled turns", () => {
  it("are not mentioned when the simulator had to end no turn", () => {
    expect(stallWarnings([summaryWith({ stalls: 0 }), summaryWith({ stalls: 0 })])).toEqual([]);
  });

  it("are named under the table, pairing by pairing, with what they mean", () => {
    const warnings = stallWarnings([
      summaryWith({ encounter: "ossuary", party: "starter", stalls: 3 }),
      summaryWith({ encounter: "ossuary", party: "shield-wall", stalls: 0 }),
      summaryWith({ encounter: "rat-cellar", party: "starter", stalls: 1 }),
    ]);
    expect(warnings[0]).toBe("Stalled turns: ossuary x starter 3, rat-cellar x starter 1.");
    expect(warnings.join(" ")).toContain("not to be trusted");
    expect(warnings.join(" ")).toContain("--ap");
  });
});

describe("the table of action points", () => {
  const cell = (row: string[], title: string) =>
    row[POINT_COLUMNS.findIndex((c) => c.title === title)];
  const leader = unitWith({
    id: "p1",
    name: "Brakk",
    role: "leader",
    // Ten turns of 6 points over two fights: 4 spent each turn, on 5 attacks and 10 skills.
    actionPoints: pointsOf({
      turns: 10,
      available: 60,
      spent: 40,
      unspent: 20,
      basicAttacks: 5,
      skillUses: 10,
      idleTurns: 1,
      attacksPassed: 2,
      refunded: 3,
    }),
  });
  const rat = unitWith({
    id: "m1",
    name: "Rat",
    role: null,
    team: "monsters",
    kind: "monster",
    elite: true,
    actionPoints: pointsOf({ turns: 8, available: 32, unspent: 32, idleTurns: 8, stalls: 2 }),
  });
  const summary = summaryWith({
    fights: 2,
    units: [leader, rat],
    companions: { ids: [] },
    actionPoints: { leader: leader.actionPoints, companions: null, monsters: rat.actionPoints },
  });

  it("a leader that spent 4 of its 6 points a turn left a third of them", () => {
    const row = pointRows(summary).find((r) => r[0] === "p1  Brakk")!;
    expect(row).toEqual([
      "p1  Brakk",
      "5.0", // turns per fight
      "6.0", // points to spend in a turn
      "4.0", // spent in a turn
      "33%", // left unspent
      "0.5", // basic attacks per turn
      "1.0", // skills per turn
      "10%", // idle turns
      "20%", // turns with an attack passed up
      "1.5", // points refunded per fight
      "0",
    ]);
  });

  it("a monster that never spends its points shows 100% left, every turn idle, and its stalls", () => {
    const row = pointRows(summary).find((r) => r[0]!.startsWith("m1"))!;
    expect(row[0]).toBe("m1  Rat (elite)");
    expect(cell(row, "Spent")).toBe("0.0");
    expect(cell(row, "Left %")).toBe("100%");
    expect(cell(row, "Idle %")).toBe("100%");
    expect(cell(row, "Stalls")).toBe("2");
  });

  it("starts with the leader, the companions together and the monsters together, then every unit", () => {
    const companion = unitWith({ id: "p2", name: "Dorn", role: "companion" });
    const full = summaryWith({
      units: [leader, companion, rat, { ...rat, id: "m2" }],
      companions: { ids: ["p2"] },
      actionPoints: {
        leader: leader.actionPoints,
        companions: companion.actionPoints,
        monsters: pointsOf({ turns: 16, available: 64, unspent: 64 }),
      },
    });
    expect(pointRows(full).map((r) => r[0])).toEqual([
      "Leader",
      "Companions (1)",
      "Monsters (2)",
      "p1  Brakk",
      "p2  Dorn",
      "m1  Rat (elite)",
      "m2  Rat (elite)",
    ]);
    // The line of a part holds the same numbers as its one unit.
    expect(pointRows(full)[0]!.slice(1)).toEqual(pointRows(full)[3]!.slice(1));
  });

  it("leaves out a part nobody plays", () => {
    expect(pointRows(summary).map((r) => r[0])).toEqual([
      "Leader",
      "Monsters (1)",
      "p1  Brakk",
      "m1  Rat (elite)",
    ]);
  });

  it("shows a dash where there is nothing to divide by: a unit that never had a turn", () => {
    const [row] = pointRows(
      summaryWith({
        units: [unitWith({ actionPoints: pointsOf({}) })],
        actionPoints: { leader: null, companions: null, monsters: null },
      }),
    );
    expect(row!.slice(1)).toEqual(["0.0", "-", "-", "-", "-", "-", "-", "-", "0.0", "0"]);
  });

  it("shows a dash for attacks passed up when nobody wrote them down", () => {
    const [row] = pointRows(
      summaryWith({
        units: [
          unitWith({ actionPoints: pointsOf({ turns: 2, available: 12, attacksPassed: null }) }),
        ],
        actionPoints: { leader: null, companions: null, monsters: null },
      }),
    );
    expect(cell(row!, "Passed %")).toBe("-");
  });

  it("is printed under its title, lined up, one line per part and per unit", () => {
    const lines = pointsSection(summary);
    expect(lines[0]).toBe("Action points");
    expect(lines[1]).toMatch(
      /^Who +Turns +AP +Spent +Left % +Attacks +Skills +Idle % +Passed % +Refunds +Stalls$/,
    );
    expect(lines).toHaveLength(3 + pointRows(summary).length);
    expect(new Set(lines.slice(1).map((line) => line.length)).size).toBe(1);
  });

  it("explains every column in its legend", () => {
    expect(legend(POINT_COLUMNS)).toHaveLength(POINT_COLUMNS.length);
  });
});

describe("setups and payoffs of a pairing", () => {
  const units = [
    unitWith({ id: "p1", name: "Brakk", role: "leader" }),
    unitWith({ id: "p2", name: "Dorn", role: "companion" }),
    unitWith({ id: "m1", name: "Shaman", role: null, team: "monsters", kind: "monster" }),
  ];
  const blow = {
    unit: "p1",
    name: "Brakk",
    team: "players" as const,
    role: "leader" as const,
    skill: "telling-blow",
    times: 2.4,
    setUpByAllies: 1.5,
    statuses: {
      bleeding: setUpBy({ self: 0.4 }),
      marked: setUpBy({ self: 0.9, companion: 1.5 }),
    },
  };
  const hex = {
    unit: "m1",
    name: "Shaman",
    team: "monsters" as const,
    role: null,
    skill: "hex-bolt",
    times: 3,
    setUpByAllies: 0,
    statuses: { cursed: setUpBy({ self: 2.5, unknown: 0.5 }) },
  };
  const summary = summaryWith({
    units,
    companions: { ids: ["p2"] },
    combos: combosWith({
      payoffs: 2.4,
      payoffsSetUpByAllies: 1.5,
      byUnit: [hex, blow],
      setupsLaid: 2,
      setupsUsedShare: 0.6,
      setups: [
        { unit: "p2", name: "Dorn", skill: "mark", laid: 2, usedShare: 0.6 },
        { unit: "p2", name: "Dorn", skill: "anoint", laid: 0, usedShare: null },
      ],
      idleRules: [
        { unit: "p2", name: "Dorn", skill: "anoint", unmet: [] },
        {
          unit: "p2",
          name: "Dorn",
          skill: "shield-bash",
          unmet: [{ kind: "status", ids: ["slow", "root", "stunned"], met: false }],
        },
      ],
    }),
  });

  it("lists each payoff that held: how often per fight, how often set up by somebody else, on what", () => {
    expect(payoffRows(summary)).toEqual([
      // The party's payoffs first, whatever the monsters' count.
      [
        "p1  Brakk",
        "telling-blow",
        "2.4",
        "1.5",
        // The status it held on most first, and for each who had applied it, the most frequent first.
        "marked: a companion 1.5, itself 0.9; bleeding: itself 0.4",
      ],
      ["m1  Shaman", "hex-bolt", "3.0", "0.0", "cursed: itself 2.5, unknown 0.5"],
    ]);
  });

  it("says who set a payoff up in words: itself, the leader, a companion, an ally, an enemy", () => {
    const rows = payoffRows(
      summaryWith({
        units,
        combos: combosWith({
          byUnit: [
            {
              ...blow,
              unit: "p2",
              statuses: { weak: setUpBy({ leader: 4, ally: 3, enemy: 2, self: 1 }) },
            },
          ],
        }),
      }),
    );
    expect(rows[0]!.at(-1)).toBe("weak: the leader 4.0, an ally 3.0, an enemy 2.0, itself 1.0");
  });

  it("lists the setups companions laid for their leader, and the part a payoff used", () => {
    expect(setupRows(summary)).toEqual([
      ["p2  Dorn", "mark", "2.0", "60%"],
      ["p2  Dorn", "anoint", "0.0", "-"],
    ]);
  });

  it("a rule that never fired says whether the party could trigger it at all", () => {
    expect(idleRows(summary)).toEqual([
      ["p2  Dorn", "anoint", "could trigger, never did"],
      [
        "p2  Dorn",
        "shield-bash",
        "cannot trigger: nothing else in the party applies slow, root or stunned",
      ],
    ]);
  });

  it("names what an idle rule waits for: a status, a terrain, a leader's payoff, a ranged leader", () => {
    const rule = (unmet: Parameters<typeof idleReason>[0]["unmet"]) =>
      idleReason({ unit: "p2", name: "Dorn", skill: "x", unmet });
    expect(rule([{ kind: "status", ids: ["slow"], met: false }])).toBe(
      "cannot trigger: nothing else in the party applies slow",
    );
    expect(rule([{ kind: "terrain", ids: ["burning-ground", "oil"], met: false }])).toBe(
      "cannot trigger: nothing else in the party leaves burning-ground or oil",
    );
    expect(rule([{ kind: "leaderPayoff", ids: ["marked"], met: false }])).toBe(
      "cannot trigger: the leader has no payoff on marked",
    );
    expect(rule([{ kind: "rangedLeader", ids: [], met: false }])).toBe(
      "cannot trigger: the leader does not fight at range",
    );
    expect(
      rule([
        { kind: "leaderPayoff", ids: ["marked"], met: false },
        { kind: "rangedLeader", ids: [], met: false },
      ]),
    ).toBe(
      "cannot trigger: the leader has no payoff on marked; the leader does not fight at range",
    );
    expect(rule([])).toBe("could trigger, never did");
    // Fights reported without the game data: nobody can say what the rule waits for.
    expect(rule(null)).toBe("never used");
  });

  it("is printed as three parts: the payoffs, the setups, the rules that never fired", () => {
    const lines = combosSection(summary);
    expect(lines[0]).toBe("Setups and payoffs");
    expect(lines[1]).toBe(
      "Payoffs of the party: 2.4 per fight, " +
        "1.5 of them on a status somebody else in the party had applied.",
    );
    expect(lines[2]).toMatch(/^Unit +Skill +Held +Set up +On$/);
    expect(lines).toContain(
      "Setups the companions laid for their leader: 2.0 per fight, 60% of them then used by a payoff.",
    );
    expect(lines.find((l) => l.startsWith("Unit") && l.includes("Laid"))).toMatch(
      /^Unit +Rule +Laid +Used %$/,
    );
    expect(lines).toContain("Companion rules that never fired:");
    expect(lines.at(-1)).toMatch(/^p2 {2}Dorn +shield-bash +cannot trigger: /);
    expect(lines.every((line) => line === line.trimEnd())).toBe(true);
  });

  it("says so when there is nothing to list", () => {
    const quiet = combosSection(
      summaryWith({ units, companions: { ids: ["p2"] }, combos: combosWith() }),
    );
    expect(quiet).toEqual([
      "Setups and payoffs",
      "No payoff held in these fights.",
      "",
      "No companion has a rule that sets its leader up.",
      "",
      "Every companion rule fired at least once.",
    ]);
  });

  it("says that setups were laid for nothing when none was", () => {
    const lines = combosSection(
      summaryWith({
        units,
        companions: { ids: ["p2"] },
        combos: combosWith({
          setupsLaid: 0,
          setupsUsedShare: null,
          setups: [{ unit: "p2", name: "Dorn", skill: "mark", laid: 0, usedShare: null }],
        }),
      }),
    );
    expect(lines).toContain("Setups the companions laid for their leader: 0.0 per fight.");
  });

  it("a leader who goes alone has payoffs to list and no companion to speak of", () => {
    const alone = combosSection(
      summaryWith({ units, companions: { ids: [] }, combos: combosWith() }),
    );
    expect(alone).toEqual(["Setups and payoffs", "No payoff held in these fights."]);
  });

  it("explains its columns in the legends", () => {
    for (const columns of [PAYOFF_COLUMNS, SETUP_COLUMNS, IDLE_COLUMNS]) {
      expect(legend(columns).length).toBeGreaterThan(0);
    }
    expect(legend(PAYOFF_COLUMNS).join(" ")).toContain("unknown");
    expect(legend(IDLE_COLUMNS).join(" ")).toContain("cannot trigger");
  });
});

describe("the details of a pairing", () => {
  it("come under its name, in this order: units, action points, setups and payoffs", () => {
    const all = matchupDetails(sample, { units: true, ap: true, combos: true });
    expect(all[0]).toBe(`${sample.encounter} x ${sample.party}`);
    const at = (text: string) => all.indexOf(`  ${text}`);
    expect(at(matchupNotes(sample)[0]!)).toBe(1);
    expect(at("Action points")).toBeGreaterThan(1);
    expect(at("Setups and payoffs")).toBeGreaterThan(at("Action points"));
    // A blank line before each part but the first, and nothing left hanging at the end of a line.
    expect(all[at("Action points") - 1]).toBe("");
    expect(all[at("Setups and payoffs") - 1]).toBe("");
    expect(all.every((line) => line === line.trimEnd())).toBe(true);
  });

  it("hold only what was asked for", () => {
    const points = matchupDetails(sample, { units: false, ap: true, combos: false });
    expect(points).toEqual([
      `${sample.encounter} x ${sample.party}`,
      ...pointsSection(sample).map((line) => `  ${line}`),
    ]);
    const combos = matchupDetails(sample, { units: false, ap: false, combos: true });
    expect(combos[1]).toBe("  Setups and payoffs");
    expect(combos).not.toContain("  Action points");
  });

  it("with --units alone are the notes and the table of units, as before", () => {
    expect(matchupDetails(sample, { units: true, ap: false, combos: false })).toEqual(
      unitTable(sample),
    );
  });

  it("come with the legends of the tables printed, and of those only", () => {
    const text = (show: { units: boolean; ap: boolean; combos: boolean }) =>
      detailLegends(show).join("\n");
    expect(text({ units: true, ap: false, combos: false })).toContain("Reactions");
    expect(text({ units: true, ap: false, combos: false })).not.toContain("Passed %");
    expect(text({ units: false, ap: true, combos: false })).toContain("Passed %");
    expect(text({ units: false, ap: false, combos: true })).toContain("Used %");
    expect(detailLegends({ units: false, ap: false, combos: false })).toEqual([]);
    const all = detailLegends({ units: true, ap: true, combos: true });
    for (const line of [...legend(UNIT_COLUMNS), ...legend(POINT_COLUMNS)]) {
      expect(all).toContain(line);
    }
    for (const title of ["Held", "Set up", "On", "Laid", "Used %", "Why"]) {
      expect(all.some((line) => line.startsWith(`${title} `))).toBe(true);
    }
    // One blank line between the legends of two tables.
    expect(all.filter((line) => line === "")).toHaveLength(2);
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

  it("gives the action points of every part and every unit", () => {
    const rows = pointRows(summary);
    expect(rows.slice(0, 3).map((row) => row[0])).toEqual([
      "Leader",
      `Companions (${summary.companions.ids.length})`,
      `Monsters (${summary.units.filter((u) => u.team === "monsters").length})`,
    ]);
    expect(rows).toHaveLength(3 + summary.units.length);
    expect(rows.every((row) => row.length === POINT_COLUMNS.length)).toBe(true);
    // Everybody played turns and had points to spend in them.
    const share = POINT_COLUMNS.findIndex((c) => c.title === "Left %");
    expect(rows.slice(0, 3).every((row) => /^\d+%$/.test(row[share]!))).toBe(true);
  });

  it("lists the rules of the companions that never fired, each with a reason", () => {
    const rows = idleRows(summary);
    expect(rows).toHaveLength(summary.combos.idleRules.length);
    for (const row of rows) {
      expect(row[2]).toMatch(/^(cannot trigger: \S|could trigger, never did$)/);
    }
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

  it("holds the new figures of every pairing: action points, setups and payoffs, stalls", () => {
    const [matchup] = JSON.parse(JSON.stringify(report)).matchups as [MatchupSummary];
    expect(matchup.stalls).toBe(sample.stalls);
    expect(matchup.actionPoints).toEqual(sample.actionPoints);
    expect(Object.keys(matchup.actionPoints.leader!)).toEqual(
      expect.arrayContaining(["turns", "available", "spent", "unspent", "unspentShare"]),
    );
    expect(matchup.combos).toEqual(sample.combos);
    expect(Object.keys(matchup.combos)).toEqual(
      expect.arrayContaining(["payoffs", "payoffsSetUpByAllies", "byUnit", "setups", "idleRules"]),
    );
    expect(matchup.units[0]!.actionPoints).toEqual(sample.units[0]!.actionPoints);
  });

  it("says which what-if was tried on the monsters, or null for the data as it is", () => {
    expect(report.monsters).toBeNull();
    const tried = jsonReport(
      content,
      { seeds: 7, maxRounds: null, target, monsters: { actionPoints: -1, hp: 1.2 } },
      parties,
      summaries,
    );
    expect(tried.monsters).toEqual({ actionPoints: -1, hp: 1.2 });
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
