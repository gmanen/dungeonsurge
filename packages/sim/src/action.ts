/**
 * `pnpm sim --mode action`: the same encounters and parties, played as
 * real-time fights (GDD 6.8, "Action combat"), every unit on the AI, the
 * leader too. One line per pairing: win rate, fight length in seconds, and
 * blows that whiffed (their target stepped out of reach or dodged).
 *
 * Playing is `playActionMatchup`; everything else is pure, so it can be tested.
 */
import type { Content } from "@dungeonsurge/content";
import {
  encounterSetup,
  runActionFight,
  tuneSetup,
  tunes,
  type ActionEvent,
  type ActionState,
  type MonsterTuning,
  type PartyChoice,
} from "@dungeonsurge/core";
import { oneDecimal, percent, type Column } from "./table.ts";

/** Seconds after which an action fight is stopped, unless `--max-seconds` says otherwise. */
export const DEFAULT_MAX_SECONDS = 300;

/** What one real-time fight came to. */
export interface ActionFightResult {
  winner: ActionState["combat"]["winner"];
  /** Seconds it lasted. */
  seconds: number;
  /** Blows that missed because their target got out of reach, dodged or was gone. */
  whiffs: number;
  /** Dodges made. */
  dodges: number;
}

/** One pairing's real-time fights, summed up. */
export interface ActionMatchupSummary {
  encounter: string;
  party: string;
  fights: number;
  winRate: number;
  avgSeconds: number;
  whiffsPerFight: number;
  dodgesPerFight: number;
  /** Fights stopped at the time limit. */
  timeouts: number;
}

/** What a fight's end state and events say. */
export function actionFightResult(
  state: ActionState,
  events: readonly ActionEvent[],
): ActionFightResult {
  return {
    winner: state.combat.winner,
    seconds: state.time,
    whiffs: events.filter((e) => e.type === "whiffed").length,
    dodges: events.filter((e) => e.type === "dodged").length,
  };
}

export function summarizeActionFights(
  encounter: string,
  party: string,
  results: readonly ActionFightResult[],
): ActionMatchupSummary {
  const n = results.length;
  const per = (f: (r: ActionFightResult) => number) =>
    n === 0 ? 0 : results.reduce((total, r) => total + f(r), 0) / n;
  return {
    encounter,
    party,
    fights: n,
    winRate: per((r) => (r.winner === "players" ? 1 : 0)),
    avgSeconds: per((r) => r.seconds),
    whiffsPerFight: per((r) => r.whiffs),
    dodgesPerFight: per((r) => r.dodges),
    timeouts: results.filter((r) => r.winner === null).length,
  };
}

/** Plays one encounter with one party in real time, once per seed (1 to `seeds`). */
export function playActionMatchup(
  content: Content,
  options: {
    encounter: string;
    party: Exclude<PartyChoice, string>;
    seeds: number;
    maxSeconds?: number;
    monsters?: MonsterTuning;
  },
): ActionMatchupSummary {
  const results: ActionFightResult[] = [];
  for (let seed = 1; seed <= options.seeds; seed++) {
    const setup = encounterSetup(content, {
      encounter: options.encounter,
      party: options.party.builds,
      seed,
    });
    const tuned = tunes(options.monsters) ? tuneSetup(content, setup, options.monsters) : setup;
    const { state, events } = runActionFight(content, tuned, {
      maxSeconds: options.maxSeconds ?? DEFAULT_MAX_SECONDS,
    });
    results.push(actionFightResult(state, events));
  }
  return summarizeActionFights(options.encounter, options.party.id, results);
}

/** Columns of the action table. */
export function actionColumns(content: Content, parties: readonly string[]): Column[] {
  const widest = (ids: readonly string[]) => Math.max(0, ...ids.map((id) => id.length));
  return [
    { title: "Encounter", width: widest(content.encounters.map((e) => e.id)) },
    { title: "Level", right: true, help: "party level the encounter is recommended for" },
    { title: "Party", width: widest(parties) },
    { title: "Win %", right: true, help: "fights the party won" },
    { title: "Seconds", right: true, help: "length of a fight, on average" },
    {
      title: "Whiffs",
      right: true,
      help: "blows per fight that missed: their target stepped out of reach, dodged or was gone",
    },
    { title: "Dodges", right: true, help: "dodges per fight" },
    { title: "Timeouts", right: true, help: "fights stopped at the time limit" },
  ];
}

export function actionRow(content: Content, s: ActionMatchupSummary): string[] {
  const level = content.encounters.find((e) => e.id === s.encounter)?.recommendedLevel;
  return [
    s.encounter,
    level === undefined ? "-" : String(level),
    s.party,
    percent(s.winRate),
    oneDecimal(s.avgSeconds),
    oneDecimal(s.whiffsPerFight),
    oneDecimal(s.dodgesPerFight),
    String(s.timeouts),
  ];
}
