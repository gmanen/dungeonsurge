/**
 * The fight report behind `pnpm sim`: how to print what the fights came to,
 * as tables for a person or as JSON for a script. No I/O here, so that it can
 * be tested; `cli.ts` does the reading and the printing.
 */
import type { Content } from "@dungeonsurge/content";
import {
  DEFAULT_MAX_ROUNDS,
  type MatchupSummary,
  type UnitSummary,
  type WorkShare,
} from "@dungeonsurge/core";
import { balanceLines, type BalanceLine, type Band } from "./balance.ts";
import type { PartyLineup, ReportOptions } from "./options.ts";
import {
  columnWidths,
  oneDecimal,
  percent,
  percentOrDash,
  tableHeader,
  tableRow,
  type Column,
} from "./table.ts";

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The lines above the tables: what is being played, and who is in a party the data does not have. */
export function reportHeader(
  content: Content,
  options: Pick<ReportOptions, "seeds">,
  encounters: readonly string[],
  parties: readonly PartyLineup[],
): string[] {
  const lines = [
    "Dungeon Surge fight report",
    `${plural(encounters.length, "encounter")} x ${plural(parties.length, "party", "parties")}, ` +
      `${plural(options.seeds, "fight")} each (seeds 1 to ${options.seeds}). ` +
      "Both sides on autoplay, the leader too.",
  ];
  for (const party of parties) {
    if (content.parties.some((p) => p.id === party.id)) continue;
    lines.push(
      `${party.id}: ${party.leader} leads` +
        (party.companions.length === 0 ? ", alone." : `, with ${party.companions.join(", ")}.`),
    );
  }
  return lines;
}

// ---------------------------------------------------------------------------
// One line per pairing

/** Columns of the main table, wide enough for every encounter in the data and every party played. */
export function summaryColumns(
  content: Content,
  parties: readonly string[] = content.parties.map((p) => p.id),
): Column[] {
  const widest = (ids: readonly string[]) => Math.max(0, ...ids.map((id) => id.length));
  return [
    { title: "Encounter", width: widest(content.encounters.map((e) => e.id)) },
    { title: "Level", right: true, help: "party level the encounter is recommended for" },
    { title: "Party", width: widest(parties) },
    { title: "Win %", right: true, help: "fights the party won" },
    { title: "Rounds", right: true, help: "length of a fight, on average" },
    {
      title: "Ldr down",
      right: true,
      help: "fights that ended with the leader down, which is how a party loses",
    },
    {
      title: "Ldr dmg",
      right: true,
      help: "the leader's part of the damage the party dealt (the design aims at about half)",
    },
    {
      title: "Ldr soak",
      right: true,
      help: "the leader's part of the damage the party took",
    },
    {
      title: "Comp. up",
      right: true,
      help: "companions standing at the end, on average, out of those in the party",
    },
    {
      title: "Ldr HP",
      right: true,
      help: "the leader's HP left at the end of the fights the party won, on average",
    },
    { title: "Timeouts", right: true, help: "fights stopped at the round limit" },
  ];
}

/** One line of the main table: how one party did in one encounter. */
export function summaryRow(content: Content, s: MatchupSummary): string[] {
  const level = content.encounters.find((e) => e.id === s.encounter)?.recommendedLevel;
  const companions = s.companions.ids.length;
  return [
    s.encounter,
    level === undefined ? "-" : String(level),
    s.party,
    percent(s.winRate),
    oneDecimal(s.avgRounds),
    percentOrDash(s.leader?.downRate),
    percentOrDash(s.leader?.damageShare),
    percentOrDash(s.leader?.damageTakenShare),
    companions === 0 ? "-" : `${oneDecimal(s.companions.avgStanding)} / ${companions}`,
    percentOrDash(s.leader?.avgHpLeftInWins),
    String(s.timeouts),
  ];
}

// ---------------------------------------------------------------------------
// One table per pairing: what every unit did

export const UNIT_COLUMNS: Column[] = [
  { title: "Unit", help: "its id in the fight (p: the party, m: the monsters) and its name" },
  { title: "Role", help: "leader: the player's own character. companion: played on its rules" },
  { title: "Dealt", right: true, help: "damage it dealt to the other side" },
  { title: "Share", right: true, help: "its part of the damage its whole side dealt" },
  { title: "Taken", right: true, help: "damage it took" },
  { title: "Healed", right: true, help: "HP it restored, to anyone" },
  { title: "Kills", right: true, help: "enemies it downed" },
  { title: "Down %", right: true, help: "fights in which it went down" },
  {
    title: "Skills",
    help: "uses of each active skill, unused ones too. A companion's are its rules, in the order it tries them",
  },
  {
    title: "Reactions",
    help: "times each of its reactions fired (a block, a guard, stepping in for the leader)",
  },
];

const perFight = (entries: Array<[string, number]>): string =>
  entries.map(([skill, times]) => `${skill} ${oneDecimal(times)}`).join(", ");

const mostFirst = (tally: Record<string, number>): Array<[string, number]> =>
  Object.entries(tally).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

/**
 * A unit's active skills with their uses per fight. A companion's come in the
 * order of its loadout, the order its rules are tried in; anyone else's, the
 * most used first.
 */
function skillsCell(u: UnitSummary): string {
  if (u.role !== "companion") return perFight(mostFirst(u.skillsUsed));
  const rules = u.loadout.map((skill): [string, number] => [skill, u.skillsUsed[skill] ?? 0]);
  const others = mostFirst(u.skillsUsed).filter(([skill]) => !u.loadout.includes(skill));
  return perFight([...rules, ...others]);
}

/** One line per unit of a pairing: averages per fight. Units go by their id in the fight and their name. */
export function unitRows(s: MatchupSummary): string[][] {
  const idWidth = Math.max(0, ...s.units.map((u) => u.id.length));
  return s.units.map((u) => [
    `${u.id.padEnd(idWidth)}  ${u.name}${u.elite ? " (elite)" : ""}`,
    u.role ?? "-",
    oneDecimal(u.damageToEnemies),
    percentOrDash(u.damageShare),
    oneDecimal(u.damageTaken),
    oneDecimal(u.healingDone),
    oneDecimal(u.kills),
    percent(u.downRate),
    skillsCell(u),
    perFight(mostFirst(u.reactions)),
  ]);
}

const shares = (work: WorkShare): string =>
  `${percentOrDash(work.damageShare)} of the party's damage, ` +
  `${percentOrDash(work.killShare)} of its kills, ` +
  `${percentOrDash(work.damageTakenShare)} of the damage it took.`;

/**
 * A pairing in a few sentences: how its fights ended, and what the leader and
 * the companions each did of the party's work.
 */
export function matchupNotes(s: MatchupSummary): string[] {
  const lines = [
    `${plural(s.fights, "fight")}: ${s.wins} won, ${s.losses} lost, ${s.draws} drawn, ` +
      `${s.timeouts} stopped at the round limit.`,
  ];
  if (s.leader) {
    const down =
      s.leader.avgDownRound === null
        ? "Never down"
        : `Down in ${plural(s.leader.downs, "fight")}, in round ${oneDecimal(s.leader.avgDownRound)} on average`;
    const hp =
      s.leader.avgHpLeftInWins === null
        ? ""
        : `; ${percent(s.leader.avgHpLeftInWins)} of its HP left in the fights won`;
    lines.push(`Leader      ${shares(s.leader)}`, `            ${down}${hp}.`);
  }
  const companions = s.companions.ids.length;
  if (companions > 0) {
    lines.push(
      `Companions  ${shares(s.companions)}`,
      `            ${oneDecimal(s.companions.avgStanding)} of ${companions} standing at the end; ` +
        `stepped in for an ally ${oneDecimal(s.companions.protections)} times per fight.`,
    );
  }
  return lines;
}

/** One pairing in full, ready to print: its notes, then the table of its units. */
export function unitTable(s: MatchupSummary): string[] {
  const rows = unitRows(s);
  const widths = columnWidths(UNIT_COLUMNS, rows);
  return [
    `${s.encounter} x ${s.party}`,
    ...matchupNotes(s).map((line) => `  ${line}`),
    "",
    ...tableHeader(UNIT_COLUMNS, widths).map((line) => `  ${line}`),
    ...rows.map((row) => `  ${tableRow(UNIT_COLUMNS, widths, row)}`),
  ];
}

// ---------------------------------------------------------------------------
// For scripts

/** Everything a run came to, as plain data: `pnpm sim --json` prints it. */
export interface JsonReport {
  /** Fights per pairing: seeds 1 to this. */
  seeds: number;
  maxRounds: number;
  /** The win rates wanted, in percent: what `balance` is judged against. */
  target: Band;
  /** The parties played, as preset ids. */
  parties: PartyLineup[];
  /** One entry per encounter: the range of win rates and the verdict. */
  balance: BalanceLine[];
  /** One entry per encounter and party, in the order played. */
  matchups: MatchupSummary[];
}

export function jsonReport(
  content: Content,
  options: Pick<ReportOptions, "seeds" | "maxRounds" | "target">,
  parties: readonly PartyLineup[],
  summaries: readonly MatchupSummary[],
): JsonReport {
  return {
    seeds: options.seeds,
    maxRounds: options.maxRounds ?? DEFAULT_MAX_ROUNDS,
    target: options.target,
    parties: [...parties],
    balance: balanceLines(content, summaries, options.target),
    matchups: [...summaries],
  };
}
