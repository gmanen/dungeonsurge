/** `pnpm sim`: plays encounters x parties x seeds on autoplay and prints a report. */
import { loadContent, type Content } from "@dungeonsurge/content";
import { simulateMatchup, type MatchupSummary } from "@dungeonsurge/core";
import {
  actionColumns,
  actionRow,
  playActionMatchup,
  type ActionMatchupSummary,
} from "./action.ts";
import { balanceColumns, balanceLine, balanceRow, bandText } from "./balance.ts";
import {
  parseOptions,
  partyChoice,
  selectPairings,
  USAGE,
  type PartyLineup,
  type ReportOptions,
} from "./options.ts";
import {
  detailLegends,
  jsonReport,
  matchupDetails,
  reportHeader,
  stallWarnings,
  summaryColumns,
  summaryRow,
} from "./report.ts";
import { playPartyRuns, runColumns, runRow, type RunsSummary } from "./run.ts";
import { columnWidths, legend, tableHeader, tableRow } from "./table.ts";

function main(argv: string[]): number {
  const options = parseOptions(argv);
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const content = loadContent();
  const { encounters, parties } = selectPairings(content, options);
  // With --json the numbers are the whole output, so that a script can read it.
  const say = (line = ""): void => {
    if (!options.json) console.log(line);
  };

  if (options.run) return runReport(content, options, parties, say);
  if (options.mode === "action") return actionReport(content, options, encounters, parties, say);

  for (const line of reportHeader(content, options, encounters, parties)) say(line);
  if (options.balance) say(`Target: every party wins ${bandText(options.target)} of its fights.`);
  say();

  const columns = options.balance
    ? balanceColumns(content, options.target)
    : summaryColumns(
        content,
        parties.map((p) => p.id),
      );
  const widths = columnWidths(columns, []);
  for (const line of tableHeader(columns, widths)) say(line);

  // Rows are printed as they come: a full report takes a while.
  const summaries: MatchupSummary[] = [];
  for (const encounter of encounters) {
    for (const party of parties) {
      const summary = simulateMatchup(content, {
        encounter,
        party: partyChoice(content, party),
        seeds: options.seeds,
        ...(options.maxRounds === null ? {} : { maxRounds: options.maxRounds }),
        ...(options.monsters === null ? {} : { monsters: options.monsters }),
      });
      summaries.push(summary);
      if (!options.balance) say(tableRow(columns, widths, summaryRow(content, summary)));
    }
    if (options.balance) {
      const line = balanceLine(content, encounter, summaries, options.target);
      say(tableRow(columns, widths, balanceRow(line)));
    }
  }

  if (options.json) {
    console.log(JSON.stringify(jsonReport(content, options, parties, summaries), null, 2));
    return 0;
  }

  const warnings = stallWarnings(summaries);
  if (warnings.length > 0) say();
  for (const line of warnings) say(line);

  say();
  for (const line of legend(columns)) say(line);

  if (options.units || options.ap || options.combos) {
    for (const summary of summaries) {
      say();
      for (const line of matchupDetails(summary, options)) say(line);
    }
    say();
    for (const line of detailLegends(options)) say(line);
  }
  return 0;
}

/** `--mode action`: the same pairings, played in real time. */
function actionReport(
  content: Content,
  options: ReportOptions,
  encounters: readonly string[],
  parties: readonly PartyLineup[],
  say: (line?: string) => void,
): number {
  const [title, played, ...rest] = reportHeader(content, options, encounters, parties);
  say(title);
  say(`${played} Played in real time (action combat).`);
  for (const line of rest) say(line);
  say();
  const columns = actionColumns(
    content,
    parties.map((p) => p.id),
  );
  const widths = columnWidths(columns, []);
  for (const line of tableHeader(columns, widths)) say(line);
  const summaries: ActionMatchupSummary[] = [];
  for (const encounter of encounters) {
    for (const party of parties) {
      const summary = playActionMatchup(content, {
        encounter,
        party: partyChoice(content, party),
        seeds: options.seeds,
        ...(options.maxSeconds === null ? {} : { maxSeconds: options.maxSeconds }),
        ...(options.monsters === null ? {} : { monsters: options.monsters }),
      });
      summaries.push(summary);
      say(tableRow(columns, widths, actionRow(content, summary)));
    }
  }
  if (options.json) {
    console.log(
      JSON.stringify({ mode: "action", seeds: options.seeds, pairings: summaries }, null, 2),
    );
    return 0;
  }
  say();
  for (const line of legend(columns)) say(line);
  return 0;
}

/** `--run`: whole dungeon runs, one line per party. */
function runReport(
  content: Content,
  options: ReportOptions,
  parties: readonly PartyLineup[],
  say: (line?: string) => void,
): number {
  const territory = content.territories[0];
  say(
    `Whole runs in ${territory?.name ?? "the first territory"}, seeds 1 to ${options.seeds}, ${options.mode === "action" ? "fights in real time" : "turn-based fights"}, everyone on autoplay.`,
  );
  say();
  const columns = runColumns(parties.map((p) => p.id));
  const widths = columnWidths(columns, []);
  for (const line of tableHeader(columns, widths)) say(line);
  const summaries: RunsSummary[] = [];
  for (const party of parties) {
    const summary = playPartyRuns(content, {
      party: partyChoice(content, party),
      seeds: options.seeds,
      mode: options.mode,
    });
    summaries.push(summary);
    say(tableRow(columns, widths, runRow(summary)));
  }
  if (options.json) {
    console.log(
      JSON.stringify(
        { run: true, mode: options.mode, seeds: options.seeds, parties: summaries },
        null,
        2,
      ),
    );
    return 0;
  }
  say();
  for (const line of legend(columns)) say(line);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error("Run `pnpm sim --help` for the options.");
  process.exitCode = 1;
}
