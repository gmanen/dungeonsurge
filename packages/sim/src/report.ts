/**
 * The fight report behind `pnpm sim`: how to print what the fights came to,
 * as tables for a person or as JSON for a script. No I/O here, so that it can
 * be tested; `cli.ts` does the reading and the printing.
 */
import type { Content } from "@dungeonsurge/content";
import {
  DEFAULT_MAX_ROUNDS,
  DEFAULT_MAX_TURN_COMMANDS,
  SETUP_BY,
  type ActionPointSummary,
  type IdleRule,
  type MatchupPayoff,
  type MatchupSummary,
  type MonsterTuning,
  type RuleNeed,
  type SetupBy,
  type UnitSummary,
  type WorkShare,
} from "@dungeonsurge/core";
import { balanceLines, pointsLeftCell, type BalanceLine, type Band } from "./balance.ts";
import type { PartyLineup, ReportOptions } from "./options.ts";
import {
  columnWidths,
  legend,
  oneDecimal,
  percent,
  percentOrDash,
  tableHeader,
  tableRow,
  type Column,
} from "./table.ts";

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A list in words: "a", "a or b", "a, b or c". */
const either = (ids: readonly string[]): string =>
  ids.length <= 1 ? (ids[0] ?? "") : `${ids.slice(0, -1).join(", ")} or ${ids.at(-1)}`;

/**
 * A what-if in a sentence: what was changed on every monster for this run
 * (`--monster-ap`, `--monster-hp`, `--monster-damage`).
 */
export function whatIfText(tuning: MonsterTuning): string {
  const parts: string[] = [];
  const points = tuning.actionPoints ?? 0;
  if (points > 0) parts.push(`gets ${plural(points, "more action point")} per turn`);
  if (points < 0) {
    parts.push(
      `gets ${plural(-points, "fewer action point")} per turn ` +
        "(never fewer than its attack and its skills cost)",
    );
  }
  if (tuning.hp !== undefined && tuning.hp !== 1) parts.push(`has ${percent(tuning.hp)} of its HP`);
  if (tuning.damage !== undefined && tuning.damage !== 1) {
    parts.push(`hits with its weapon at ${percent(tuning.damage)} of its damage`);
  }
  const all =
    parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `What if: every monster ${all}.`;
}

/**
 * The lines above the tables: what is being played, who is in a party the
 * data does not have, and the what-if tried on the monsters, if any.
 */
export function reportHeader(
  content: Content,
  options: Pick<ReportOptions, "seeds"> & Partial<Pick<ReportOptions, "monsters">>,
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
  if (options.monsters) lines.push(whatIfText(options.monsters));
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
    {
      title: "AP left",
      right: true,
      width: "100/100/100".length,
      help: "action points left unspent when turns ended, in percent: leader / companions / monsters",
    },
    {
      title: "Payoffs",
      right: true,
      width: "10.0/10.0".length,
      help: "payoffs of the party per fight: those on a status somebody else in the party had applied / all",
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
    pointsLeftCell(s.actionPoints),
    `${oneDecimal(s.combos.payoffsSetUpByAllies)}/${oneDecimal(s.combos.payoffs)}`,
    String(s.timeouts),
  ];
}

/**
 * What to say under the tables when the simulator had to end turns itself:
 * which pairings, how many turns, and what it means. Nothing when no turn stalled.
 */
export function stallWarnings(summaries: readonly MatchupSummary[]): string[] {
  const stalled = summaries.filter((s) => s.stalls > 0);
  if (stalled.length === 0) return [];
  return [
    `Stalled turns: ${stalled.map((s) => `${s.encounter} x ${s.party} ${s.stalls}`).join(", ")}.`,
    `  A unit gave ${DEFAULT_MAX_TURN_COMMANDS} commands in one turn, so the simulator ended the turn for it:` +
      " its AI keeps choosing",
    "  commands that lead nowhere. The numbers of these pairings are not to be trusted; --ap says which unit.",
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

// ---------------------------------------------------------------------------
// One table per pairing: action points (D29)

export const POINT_COLUMNS: Column[] = [
  {
    title: "Who",
    help: "the leader, the companions together, the monsters together, then every unit",
  },
  { title: "Turns", right: true, help: "turns it played per fight" },
  {
    title: "AP",
    right: true,
    help:
      "action points it had to spend in a turn, on average: spent or left. " +
      "Points a status took, or left when a fight ended in its turn, are not counted",
  },
  { title: "Spent", right: true, help: "points it paid for attacks and skills in a turn" },
  {
    title: "Left %",
    right: true,
    help: "part of its points left unspent when its turns ended: lost",
  },
  { title: "Attacks", right: true, help: "basic attacks per turn" },
  { title: "Skills", right: true, help: "skills used per turn" },
  {
    title: "Idle %",
    right: true,
    help: "turns it ended with points left and nothing paid for",
  },
  {
    title: "Passed %",
    right: true,
    help: "turns it ended with enough points for a basic attack and a target in reach",
  },
  { title: "Refunds", right: true, help: "points its payoffs gave back, per fight" },
  {
    title: "Stalls",
    right: true,
    help: "turns the simulator ended for it because it kept giving commands, over all the fights",
  },
];

const numberOrDash = (n: number | null): string => (n === null ? "-" : oneDecimal(n));

function pointCells(who: string, fights: number, points: ActionPointSummary): string[] {
  const perFight = (total: number): string => oneDecimal(fights === 0 ? 0 : total / fights);
  return [
    who,
    perFight(points.turns),
    numberOrDash(points.availablePerTurn),
    numberOrDash(points.spentPerTurn),
    percentOrDash(points.unspentShare),
    numberOrDash(points.attacksPerTurn),
    numberOrDash(points.skillsPerTurn),
    percentOrDash(points.idleTurnShare),
    percentOrDash(points.attacksPassedShare),
    perFight(points.refunded),
    String(points.stalls),
  ];
}

/** A unit as the tables name it: its id in the fight, its name, and whether it is an elite. */
function unitNames(s: MatchupSummary): Map<string, string> {
  const idWidth = Math.max(0, ...s.units.map((u) => u.id.length));
  return new Map(
    s.units.map((u) => [u.id, `${u.id.padEnd(idWidth)}  ${u.name}${u.elite ? " (elite)" : ""}`]),
  );
}

/**
 * The action points of a pairing: one line for the leader, one for the
 * companions together, one for the monsters together, then one per unit.
 */
export function pointRows(s: MatchupSummary): string[][] {
  const names = unitNames(s);
  const monsters = s.units.filter((u) => u.team === "monsters").length;
  const parts: Array<[string, ActionPointSummary | null]> = [
    ["Leader", s.actionPoints.leader],
    [`Companions (${s.companions.ids.length})`, s.actionPoints.companions],
    [`Monsters (${monsters})`, s.actionPoints.monsters],
  ];
  return [
    ...parts.flatMap(([who, points]) => (points ? [pointCells(who, s.fights, points)] : [])),
    ...s.units.map((u) => pointCells(names.get(u.id) ?? u.id, s.fights, u.actionPoints)),
  ];
}

/** The action points of a pairing as a table, under its title. */
export function pointsSection(s: MatchupSummary): string[] {
  const rows = pointRows(s);
  const widths = columnWidths(POINT_COLUMNS, rows);
  return [
    "Action points",
    ...tableHeader(POINT_COLUMNS, widths),
    ...rows.map((row) => tableRow(POINT_COLUMNS, widths, row)),
  ];
}

// ---------------------------------------------------------------------------
// Per pairing: setups and payoffs (D28), and the rules that never fired (D30)

/** Who had applied a status a payoff held on, seen from the unit that paid off. */
const SETTER: Record<SetupBy, string> = {
  self: "itself",
  leader: "the leader",
  companion: "a companion",
  ally: "an ally",
  enemy: "an enemy",
  unknown: "unknown",
};

export const PAYOFF_COLUMNS: Column[] = [
  { title: "Unit" },
  { title: "Skill", help: "the skill whose payoff held" },
  { title: "Held", right: true, help: "times per fight its payoff held" },
  {
    title: "Set up",
    right: true,
    help: "of those, the times it held on a status somebody else on its side had applied",
  },
  {
    title: "On",
    help:
      "the statuses it held on and who had last applied each, per fight. " +
      "unknown: applied by no unit (ground that was there before the fight)",
  },
];

/** "marked: a companion 1.5, itself 0.9; bleeding: itself 0.4", the most frequent first. */
function heldOn(payoff: MatchupPayoff): string {
  const total = (status: string): number =>
    SETUP_BY.reduce((n, by) => n + (payoff.statuses[status]?.[by] ?? 0), 0);
  return Object.keys(payoff.statuses)
    .sort((a, b) => total(b) - total(a) || (a < b ? -1 : 1))
    .map((status) => {
      const split = payoff.statuses[status]!;
      const who = SETUP_BY.filter((by) => split[by] > 0)
        .sort((a, b) => split[b] - split[a])
        .map((by) => `${SETTER[by]} ${oneDecimal(split[by])}`);
      return `${status}: ${who.join(", ")}`;
    })
    .join("; ");
}

/** One line per unit and skill whose payoff held, the party's first, then the most frequent. */
export function payoffRows(s: MatchupSummary): string[][] {
  const names = unitNames(s);
  const side = (p: MatchupPayoff): number => (p.team === "players" ? 0 : 1);
  return [...s.combos.byUnit]
    .sort((a, b) => side(a) - side(b) || b.times - a.times)
    .map((p) => [
      names.get(p.unit) ?? p.unit,
      p.skill,
      oneDecimal(p.times),
      oneDecimal(p.setUpByAllies),
      heldOn(p),
    ]);
}

export const SETUP_COLUMNS: Column[] = [
  { title: "Unit" },
  {
    title: "Rule",
    help: "a companion's rule that waits for a leader who exploits what it applies",
  },
  { title: "Laid", right: true, help: "times per fight the rule was used" },
  {
    title: "Used %",
    right: true,
    help: "part of those uses a payoff of the party then held on",
  },
];

export function setupRows(s: MatchupSummary): string[][] {
  const names = unitNames(s);
  return s.combos.setups.map((setup) => [
    names.get(setup.unit) ?? setup.unit,
    setup.skill,
    oneDecimal(setup.laid),
    percentOrDash(setup.usedShare),
  ]);
}

/** What keeps a rule idle with this party, in words. */
function needText(need: RuleNeed): string {
  switch (need.kind) {
    case "status":
      return `nothing else in the party applies ${either(need.ids)}`;
    case "terrain":
      return `nothing else in the party leaves ${either(need.ids)}`;
    case "leaderPayoff":
      return `the leader has no payoff on ${either(need.ids)}`;
    case "rangedLeader":
      return "the leader does not fight at range";
  }
}

/** Why a rule never fired: the party cannot trigger it, or it could have and never did. */
export function idleReason(rule: IdleRule): string {
  if (rule.unmet === null) return "never used";
  if (rule.unmet.length === 0) return "could trigger, never did";
  return `cannot trigger: ${rule.unmet.map(needText).join("; ")}`;
}

export const IDLE_COLUMNS: Column[] = [
  { title: "Unit" },
  { title: "Rule" },
  {
    title: "Why",
    help:
      "cannot trigger: the rule waits for something this party does not bring. " +
      "could trigger, never did: nothing in the party stands in its way",
  },
];

export function idleRows(s: MatchupSummary): string[][] {
  const names = unitNames(s);
  return s.combos.idleRules.map((rule) => [
    names.get(rule.unit) ?? rule.unit,
    rule.skill,
    idleReason(rule),
  ]);
}

const table = (columns: readonly Column[], rows: readonly string[][]): string[] => {
  const widths = columnWidths(columns, rows);
  return [...tableHeader(columns, widths), ...rows.map((row) => tableRow(columns, widths, row))];
};

/**
 * The setups and payoffs of a pairing: the payoffs that held and who had set
 * them up, the setups companions laid for their leader and how many were
 * used, and the companion rules that never fired.
 */
export function combosSection(s: MatchupSummary): string[] {
  const { combos } = s;
  const lines = ["Setups and payoffs"];

  if (combos.byUnit.length === 0) {
    lines.push("No payoff held in these fights.");
  } else {
    lines.push(
      `Payoffs of the party: ${oneDecimal(combos.payoffs)} per fight, ` +
        `${oneDecimal(combos.payoffsSetUpByAllies)} of them on a status somebody else in the party had applied.`,
      ...table(PAYOFF_COLUMNS, payoffRows(s)),
    );
  }

  if (s.companions.ids.length > 0) {
    lines.push("");
    if (combos.setups.length === 0) {
      lines.push("No companion has a rule that sets its leader up.");
    } else {
      lines.push(
        `Setups the companions laid for their leader: ${oneDecimal(combos.setupsLaid)} per fight` +
          (combos.setupsUsedShare === null
            ? "."
            : `, ${percent(combos.setupsUsedShare)} of them then used by a payoff.`),
        ...table(SETUP_COLUMNS, setupRows(s)),
      );
    }
    lines.push("");
    if (combos.idleRules.length === 0) {
      lines.push("Every companion rule fired at least once.");
    } else {
      lines.push("Companion rules that never fired:", ...table(IDLE_COLUMNS, idleRows(s)));
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------
// One pairing in full

/** The notes on a pairing, then the table of its units. */
export function unitsSection(s: MatchupSummary): string[] {
  return [...matchupNotes(s), "", ...table(UNIT_COLUMNS, unitRows(s))];
}

/**
 * One pairing in detail, ready to print: its name, then what was asked for,
 * in this order: its units (`--units`), its action points (`--ap`), its
 * setups and payoffs (`--combos`).
 */
export function matchupDetails(
  s: MatchupSummary,
  show: Pick<ReportOptions, "units" | "ap" | "combos">,
): string[] {
  const sections = [
    ...(show.units ? [unitsSection(s)] : []),
    ...(show.ap ? [pointsSection(s)] : []),
    ...(show.combos ? [combosSection(s)] : []),
  ];
  return [
    `${s.encounter} x ${s.party}`,
    ...sections.flatMap((section, i) => [
      ...(i === 0 ? [] : [""]),
      ...section.map((line) => (line === "" ? "" : `  ${line}`)),
    ]),
  ];
}

/** One pairing in full, ready to print: its notes, then the table of its units. */
export const unitTable = (s: MatchupSummary): string[] =>
  matchupDetails(s, { units: true, ap: false, combos: false });

/** What explains the detailed tables asked for, to print once under them. */
export function detailLegends(show: Pick<ReportOptions, "units" | "ap" | "combos">): string[] {
  const lines: string[] = [];
  const add = (title: string, columns: readonly Column[]): void => {
    if (lines.length > 0) lines.push("");
    lines.push(title, ...legend(columns));
  };
  if (show.units) add("Per unit, every amount is an average per fight.", UNIT_COLUMNS);
  if (show.ap) {
    add("Action points: a turn's worth, averaged over every turn of every fight.", POINT_COLUMNS);
  }
  if (show.combos) {
    add("Setups and payoffs: averages per fight.", [
      ...PAYOFF_COLUMNS,
      ...SETUP_COLUMNS,
      ...IDLE_COLUMNS,
    ]);
  }
  return lines;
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
  /** The what-if tried on every monster, or null for the data as it is. */
  monsters: MonsterTuning | null;
  /** The parties played, as preset ids. */
  parties: PartyLineup[];
  /** One entry per encounter: the range of win rates and the verdict. */
  balance: BalanceLine[];
  /** One entry per encounter and party, in the order played. */
  matchups: MatchupSummary[];
}

export function jsonReport(
  content: Content,
  options: Pick<ReportOptions, "seeds" | "maxRounds" | "target"> &
    Partial<Pick<ReportOptions, "monsters">>,
  parties: readonly PartyLineup[],
  summaries: readonly MatchupSummary[],
): JsonReport {
  return {
    seeds: options.seeds,
    maxRounds: options.maxRounds ?? DEFAULT_MAX_ROUNDS,
    target: options.target,
    monsters: options.monsters ?? null,
    parties: [...parties],
    balance: balanceLines(content, summaries, options.target),
    matchups: [...summaries],
  };
}
