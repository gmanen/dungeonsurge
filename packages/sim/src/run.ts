/**
 * `pnpm sim --run`: whole dungeon runs (M2) on autoplay, per party: how many
 * were completed (the boss down), extracted and wiped, and per run the
 * fights, the dungeon minutes and the items found.
 *
 * Playing is `playPartyRuns`; everything else is pure, so it can be tested.
 */
import type { Content } from "@dungeonsurge/content";
import { playRun, type PartyChoice, type RunEvent, type RunState } from "@dungeonsurge/core";
import { oneDecimal, percent, type Column } from "./table.ts";

/** What one run came to. */
export interface RunResult {
  complete: boolean;
  outcome: RunState["outcome"];
  fights: number;
  minutes: number;
  /** Items that dropped during the run, whether or not they were carried out. */
  itemsFound: number;
}

/** One party's runs, summed up. */
export interface RunsSummary {
  party: string;
  runs: number;
  completeRate: number;
  extractedRate: number;
  wipedRate: number;
  avgFights: number;
  avgMinutes: number;
  avgItems: number;
}

/** What a finished run's state and events say. */
export function runResult(state: RunState, events: readonly RunEvent[], fights: number): RunResult {
  return {
    complete: state.complete,
    outcome: state.outcome,
    fights,
    minutes: state.minutes,
    itemsFound: events.reduce((n, e) => n + (e.type === "lootFound" ? e.items.length : 0), 0),
  };
}

export function summarizeRuns(party: string, results: readonly RunResult[]): RunsSummary {
  const n = results.length;
  const per = (f: (r: RunResult) => number) =>
    n === 0 ? 0 : results.reduce((total, r) => total + f(r), 0) / n;
  return {
    party,
    runs: n,
    completeRate: per((r) => (r.complete ? 1 : 0)),
    extractedRate: per((r) => (r.outcome === "extracted" ? 1 : 0)),
    wipedRate: per((r) => (r.outcome === "wiped" ? 1 : 0)),
    avgFights: per((r) => r.fights),
    avgMinutes: per((r) => r.minutes),
    avgItems: per((r) => r.itemsFound),
  };
}

/**
 * Plays one party's runs in the first territory of the data, once per seed
 * (1 to `seeds`), in real time (the dungeon is one place, explored and
 * fought in real time).
 */
export function playPartyRuns(
  content: Content,
  options: { party: Exclude<PartyChoice, string>; seeds: number; maxSeconds?: number },
): RunsSummary {
  const territory = content.territories[0];
  if (!territory) throw new Error("The data has no territory to run in.");
  const results: RunResult[] = [];
  for (let seed = 1; seed <= options.seeds; seed++) {
    const played = playRun(content, {
      territory: territory.id,
      party: options.party.builds,
      seed,
      ...(options.maxSeconds !== undefined ? { maxSeconds: options.maxSeconds } : {}),
    });
    results.push(runResult(played.state, played.events, played.fights));
  }
  return summarizeRuns(options.party.id, results);
}

export function runColumns(parties: readonly string[]): Column[] {
  return [
    { title: "Party", width: Math.max(0, ...parties.map((id) => id.length)) },
    { title: "Complete", right: true, help: "runs where the boss room's fight was won" },
    { title: "Extracted", right: true, help: "runs that left the dungeon with their pack" },
    { title: "Wiped", right: true, help: "runs that ended with the leader down" },
    { title: "Fights", right: true, help: "fights per run, escaped ones included" },
    { title: "Minutes", right: true, help: "dungeon minutes per run (the run clock, D3)" },
    { title: "Items", right: true, help: "items found per run, carried out or not" },
  ];
}

export function runRow(s: RunsSummary): string[] {
  return [
    s.party,
    percent(s.completeRate),
    percent(s.extractedRate),
    percent(s.wipedRate),
    oneDecimal(s.avgFights),
    oneDecimal(s.avgMinutes),
    oneDecimal(s.avgItems),
  ];
}
