/** `pnpm sim`: plays encounters x parties x seeds on autoplay and prints a report. */
import { loadContent } from "@dungeonsurge/content";
import { simulateMatchup, type MatchupSummary } from "@dungeonsurge/core";
import {
  columnWidths,
  parseOptions,
  selectPairings,
  summaryColumns,
  summaryRow,
  tableHeader,
  tableRow,
  unitTable,
  USAGE,
} from "./report.ts";

function main(argv: string[]): number {
  const options = parseOptions(argv);
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const content = loadContent();
  const { encounters, parties } = selectPairings(content, options);

  const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
  console.log("Dungeon Surge fight report");
  console.log(
    `${plural(encounters.length, "encounter")} x ${plural(parties.length, "party", "parties")}, ` +
      `${plural(options.seeds, "fight")} each (seeds 1 to ${options.seeds}). ` +
      "Both sides on autoplay.",
  );
  console.log("");

  const columns = summaryColumns(content);
  const widths = columnWidths(columns, []);
  for (const line of tableHeader(columns, widths)) console.log(line);

  // Rows are printed as they come: a full report takes a while.
  const summaries: MatchupSummary[] = [];
  for (const encounter of encounters) {
    for (const party of parties) {
      const summary = simulateMatchup(content, {
        encounter,
        party,
        seeds: options.seeds,
        ...(options.maxRounds === null ? {} : { maxRounds: options.maxRounds }),
      });
      summaries.push(summary);
      console.log(tableRow(columns, widths, summaryRow(content, summary)));
    }
  }

  console.log("");
  console.log(
    "Win %: fights the party won. Standing: party members up at the end. HP left: share of the",
  );
  console.log("party's HP left at the end. Timeouts: fights stopped at the round limit.");

  if (options.units) {
    for (const summary of summaries) {
      console.log("");
      for (const line of unitTable(summary)) console.log(line);
    }
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error("Run `pnpm sim --help` for the options.");
  process.exitCode = 1;
}
