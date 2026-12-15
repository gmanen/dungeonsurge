/**
 * The balance view of `pnpm sim --balance`: one line per encounter with the
 * range of win rates across the parties, marked when a party falls outside
 * the target band. It says what to retune; it changes no data. No I/O here.
 */
import type { Content } from "@dungeonsurge/content";
import type { MatchupSummary } from "@dungeonsurge/core";
import { percent, type Column } from "./table.ts";

/** The win rates wanted, in percent, both ends included. */
export interface Band {
  min: number;
  max: number;
}

/** The target of `--target` when none is given. */
export const DEFAULT_TARGET: Band = { min: 55, max: 85 };

/**
 * Where an encounter stands against the target:
 * - "ok": every party wins as often as wanted;
 * - "tooHard", "tooEasy": every party wins too rarely, or too often;
 * - "hardForSome", "easyForSome": some parties do, the others are fine;
 * - "uneven": some parties win too rarely and others too often.
 */
export type Verdict = "ok" | "tooHard" | "tooEasy" | "hardForSome" | "easyForSome" | "uneven";

/** One encounter across the parties that played it. */
export interface BalanceLine {
  encounter: string;
  /** Party level the encounter is recommended for, if the data says. */
  level: number | null;
  /** Lowest and highest win rate among the parties, 0 to 1. */
  minWinRate: number;
  maxWinRate: number;
  /**
   * Lowest and highest part of a party's damage that its leader dealt, 0 to 1
   * (the design aims at about half). Null when no party has a leader, or none
   * dealt any damage.
   */
  minLeaderDamageShare: number | null;
  maxLeaderDamageShare: number | null;
  /** Party ids by where their win rate falls against the target. */
  below: string[];
  inBand: string[];
  above: string[];
  verdict: Verdict;
}

// A win rate is a fraction of the fights and the band is in percent: this
// keeps 11 wins out of 20 inside "55 and up" whatever the rounding.
const EPSILON = 1e-9;

function verdictOf(below: number, inBand: number, above: number): Verdict {
  if (below === 0 && above === 0) return "ok";
  if (below > 0 && above > 0) return "uneven";
  if (inBand === 0) return below > 0 ? "tooHard" : "tooEasy";
  return below > 0 ? "hardForSome" : "easyForSome";
}

/** Where one encounter stands, from the summaries of the parties that played it. */
export function balanceLine(
  content: Content,
  encounter: string,
  summaries: readonly MatchupSummary[],
  target: Band,
): BalanceLine {
  const played = summaries.filter((s) => s.encounter === encounter);
  const rates = played.map((s) => s.winRate);
  const shares = played.flatMap((s) => s.leader?.damageShare ?? []);
  const ids = (keep: (rate: number) => boolean) =>
    played.filter((s) => keep(s.winRate * 100)).map((s) => s.party);
  const below = ids((rate) => rate < target.min - EPSILON);
  const above = ids((rate) => rate > target.max + EPSILON);
  const inBand = played.map((s) => s.party).filter((id) => ![...below, ...above].includes(id));
  return {
    encounter,
    level: content.encounters.find((e) => e.id === encounter)?.recommendedLevel ?? null,
    minWinRate: Math.min(...rates),
    maxWinRate: Math.max(...rates),
    minLeaderDamageShare: shares.length === 0 ? null : Math.min(...shares),
    maxLeaderDamageShare: shares.length === 0 ? null : Math.max(...shares),
    below,
    inBand,
    above,
    verdict: verdictOf(below.length, inBand.length, above.length),
  };
}

/** One line per encounter, in the order the encounters were played. */
export function balanceLines(
  content: Content,
  summaries: readonly MatchupSummary[],
  target: Band,
): BalanceLine[] {
  return [...new Set(summaries.map((s) => s.encounter))].map((encounter) =>
    balanceLine(content, encounter, summaries, target),
  );
}

/** The verdict in words, with how many parties it is about when it is not all of them. */
export function verdictText(line: BalanceLine): string {
  const parties = line.below.length + line.inBand.length + line.above.length;
  switch (line.verdict) {
    case "ok":
      return "ok";
    case "tooHard":
      return "too hard";
    case "tooEasy":
      return "too easy";
    case "hardForSome":
      return `too hard for ${line.below.length} of ${parties}`;
    case "easyForSome":
      return `too easy for ${line.above.length} of ${parties}`;
    case "uneven":
      return `uneven: too hard for ${line.below.length}, too easy for ${line.above.length} of ${parties}`;
  }
}

export const bandText = (target: Band): string => `${target.min}% to ${target.max}%`;

/** Columns of the balance table, wide enough for every encounter id in the data. */
export function balanceColumns(content: Content, target: Band): Column[] {
  return [
    { title: "!", help: `a party wins this encounter outside the target, ${bandText(target)}` },
    { title: "Encounter", width: Math.max(0, ...content.encounters.map((e) => e.id.length)) },
    { title: "Level", right: true, help: "party level the encounter is recommended for" },
    {
      title: "Win %",
      right: true,
      width: "100% to 100%".length,
      help: "fights won: the party that wins least often to the one that wins most often",
    },
    {
      title: "Ldr dmg",
      right: true,
      width: "100% to 100%".length,
      help: "the leader's part of the damage its party dealt, lowest to highest (the design aims at about half)",
    },
    {
      title: "Verdict",
      help: "ok, too hard (won too rarely) or too easy (won too often), and for how many of the parties",
    },
  ];
}

const range = (min: number | null, max: number | null): string => {
  if (min === null || max === null) return "-";
  const [low, high] = [percent(min), percent(max)];
  return low === high ? low : `${low} to ${high}`;
};

/** One line of the balance table. */
export function balanceRow(line: BalanceLine): string[] {
  return [
    line.verdict === "ok" ? "" : "!",
    line.encounter,
    line.level === null ? "-" : String(line.level),
    range(line.minWinRate, line.maxWinRate),
    range(line.minLeaderDamageShare, line.maxLeaderDamageShare),
    verdictText(line),
  ];
}
