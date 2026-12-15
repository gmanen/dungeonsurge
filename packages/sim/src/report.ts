/**
 * The fight report behind `pnpm sim`: which pairings to play, and how to
 * print what came out. No I/O here, so that it can be tested; `cli.ts` does
 * the reading and the printing.
 */
import { parseArgs } from "node:util";
import type { Content } from "@dungeonsurge/content";
import type { MatchupSummary } from "@dungeonsurge/core";

export interface ReportOptions {
  /** Fights per pairing, with seeds 1 to n. */
  seeds: number;
  /** Encounter and party ids to keep; null = all. */
  encounters: string[] | null;
  parties: string[] | null;
  /** Keep only encounters recommended for this party level. */
  level: number | null;
  /** Also print what every unit did. */
  units: boolean;
  maxRounds: number | null;
  help: boolean;
}

export const USAGE = `Usage: pnpm sim [options]

Plays every encounter with every party, both sides on autoplay, and prints
how it went.

  --seeds <n>           fights per pairing, seeds 1 to n (default 20)
  --encounter <ids>     only these encounters (comma-separated ids)
  --party <ids>         only these parties (comma-separated ids)
  --level <n>           only encounters recommended for party level n
  --units               also print what every unit did, per pairing
  --max-rounds <n>      stop a fight after n rounds (default 40)
  --help                this text`;

const list = (value: string | undefined): string[] | null =>
  value === undefined
    ? null
    : value
        .split(",")
        .map((id) => id.trim())
        .filter((id) => id !== "");

function wholeNumber(name: string, value: string | undefined, fallback: number | null) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} wants a whole number above 0.`);
  return n;
}

/** Reads the command line. Throws with a sentence for the person typing when it makes no sense. */
export function parseOptions(argv: readonly string[]): ReportOptions {
  const { values } = parseArgs({
    // pnpm hands over a leading "--" as it is.
    args: argv[0] === "--" ? argv.slice(1) : [...argv],
    options: {
      seeds: { type: "string" },
      encounter: { type: "string" },
      party: { type: "string" },
      level: { type: "string" },
      units: { type: "boolean", default: false },
      "max-rounds": { type: "string" },
      help: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  return {
    seeds: wholeNumber("seeds", values.seeds, 20) as number,
    encounters: list(values.encounter),
    parties: list(values.party),
    level: wholeNumber("level", values.level, null),
    units: values.units,
    maxRounds: wholeNumber("max-rounds", values["max-rounds"], null),
    help: values.help,
  };
}

/** The encounter and party ids the options ask for, in data order. Throws on an id the data does not have. */
export function selectPairings(
  content: Content,
  options: Pick<ReportOptions, "encounters" | "parties" | "level">,
): { encounters: string[]; parties: string[] } {
  const known = (what: string, wanted: string[] | null, ids: string[]) => {
    for (const id of wanted ?? []) {
      if (!ids.includes(id)) {
        throw new Error(`There is no ${what} "${id}". Known: ${ids.join(", ")}.`);
      }
    }
    return wanted === null ? ids : ids.filter((id) => wanted.includes(id));
  };
  const encounters = known(
    "encounter",
    options.encounters,
    content.encounters.map((e) => e.id),
  ).filter(
    (id) =>
      options.level === null ||
      content.encounters.find((e) => e.id === id)?.recommendedLevel === options.level,
  );
  const parties = known(
    "party",
    options.parties,
    content.parties.map((p) => p.id),
  );
  if (encounters.length === 0) throw new Error("No encounter matches these options.");
  if (parties.length === 0) throw new Error("No party matches these options.");
  return { encounters, parties };
}

// ---------------------------------------------------------------------------
// Tables

export interface Column {
  title: string;
  /** Numbers read better aligned right. */
  right?: boolean;
  /** Widest value the column will ever hold, when rows are printed as they come. */
  width?: number;
}

const pad = (text: string, width: number, right: boolean | undefined) =>
  right ? text.padStart(width) : text.padEnd(width);

/** Width of each column: its title, its declared width or its widest cell. */
export function columnWidths(
  columns: readonly Column[],
  rows: readonly (readonly string[])[],
): number[] {
  return columns.map((column, i) =>
    Math.max(column.title.length, column.width ?? 0, ...rows.map((row) => (row[i] ?? "").length)),
  );
}

export const tableHeader = (columns: readonly Column[], widths: readonly number[]): string[] => [
  columns
    .map((c, i) => pad(c.title, widths[i] ?? 0, c.right))
    .join("  ")
    .trimEnd(),
  widths.map((w) => "-".repeat(w)).join("  "),
];

export const tableRow = (
  columns: readonly Column[],
  widths: readonly number[],
  row: readonly string[],
): string =>
  columns
    .map((c, i) => pad(row[i] ?? "", widths[i] ?? 0, c.right))
    .join("  ")
    .trimEnd();

const percent = (share: number): string => `${Math.round(share * 100)}%`;
const oneDecimal = (n: number): string => n.toFixed(1);

/** Columns of the main table, wide enough for every id in the data. */
export function summaryColumns(content: Content): Column[] {
  const widest = (ids: string[]) => Math.max(0, ...ids.map((id) => id.length));
  return [
    { title: "Encounter", width: widest(content.encounters.map((e) => e.id)) },
    { title: "Level", right: true },
    { title: "Party", width: widest(content.parties.map((p) => p.id)) },
    { title: "Win %", right: true },
    { title: "Rounds", right: true },
    { title: "Standing", right: true },
    { title: "HP left", right: true },
    { title: "Timeouts", right: true },
  ];
}

/** One line of the main table: how one party did in one encounter. */
export function summaryRow(content: Content, s: MatchupSummary): string[] {
  const level = content.encounters.find((e) => e.id === s.encounter)?.recommendedLevel;
  return [
    s.encounter,
    level === undefined ? "-" : String(level),
    s.party,
    percent(s.winRate),
    oneDecimal(s.avgRounds),
    `${oneDecimal(s.avgSurvivors)} / ${s.partySize}`,
    percent(s.avgHpLeft),
    String(s.timeouts),
  ];
}

export const UNIT_COLUMNS: Column[] = [
  { title: "Unit" },
  { title: "Dealt", right: true },
  { title: "Taken", right: true },
  { title: "Healed", right: true },
  { title: "Kills", right: true },
  { title: "Down %", right: true },
  { title: "Skills (uses per fight)" },
];

/** One line per unit of a pairing: averages per fight. Units go by their id in the fight and their name. */
export function unitRows(s: MatchupSummary): string[][] {
  const idWidth = Math.max(0, ...s.units.map((u) => u.id.length));
  return s.units.map((u) => [
    `${u.id.padEnd(idWidth)}  ${u.name}${u.elite ? " (elite)" : ""}`,
    oneDecimal(u.damageDealt),
    oneDecimal(u.damageTaken),
    oneDecimal(u.healingDone),
    oneDecimal(u.kills),
    percent(u.downRate),
    Object.entries(u.skillsUsed)
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .map(([skill, uses]) => `${skill} ${oneDecimal(uses)}`)
      .join(", "),
  ]);
}

/** The per-unit table of one pairing, ready to print. */
export function unitTable(s: MatchupSummary): string[] {
  const rows = unitRows(s);
  const widths = columnWidths(UNIT_COLUMNS, rows);
  return [
    `${s.encounter} x ${s.party}`,
    ...tableHeader(UNIT_COLUMNS, widths).map((line) => `  ${line}`),
    ...rows.map((row) => `  ${tableRow(UNIT_COLUMNS, widths, row)}`),
  ];
}
