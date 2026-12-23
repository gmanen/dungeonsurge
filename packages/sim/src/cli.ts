/** `pnpm sim`: plays encounters x parties x seeds on autoplay and prints a report. */
import { loadContent, type Content } from "@dungeonsurge/content";
import { fightColumns, fightRow, playPairing, type PairingSummary } from "./fight.ts";
import {
  parseOptions,
  partyChoice,
  selectPairings,
  USAGE,
  type PartyLineup,
  type ReportOptions,
} from "./options.ts";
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

  say(`Fights with seeds 1 to ${options.seeds}, everyone on autoplay. Numbers are means.`);
  say();
  const columns = fightColumns(
    encounters,
    parties.map((p) => p.id),
  );
  const widths = columnWidths(columns, []);
  for (const line of tableHeader(columns, widths)) say(line);
  // Rows are printed as they come: a full report takes a while.
  const summaries: PairingSummary[] = [];
  for (const encounter of encounters)
    for (const party of parties) {
      const summary = playPairing(content, {
        encounter,
        party: partyChoice(content, party),
        seeds: options.seeds,
      });
      summaries.push(summary);
      say(tableRow(columns, widths, fightRow(summary)));
    }
  if (options.json) {
    console.log(JSON.stringify({ seeds: options.seeds, pairings: summaries }, null, 2));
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
    `Whole runs in ${territory?.name ?? "the first territory"}, seeds 1 to ${options.seeds}, everyone on autoplay.`,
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
    });
    summaries.push(summary);
    say(tableRow(columns, widths, runRow(summary)));
  }
  if (options.json) {
    console.log(JSON.stringify({ run: true, seeds: options.seeds, parties: summaries }, null, 2));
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
