/**
 * What `pnpm sim` is asked to play and to print: the command line read and
 * checked against the data. No I/O here, so that it can be tested; `cli.ts`
 * does the reading and the printing.
 */
import { parseArgs } from "node:util";
import {
  buildHolder,
  indexContent,
  partyMembers,
  type CharacterBuild,
  type Content,
  type Party,
} from "@dungeonsurge/content";
import { MAX_SECONDS } from "./fight.ts";

export interface ReportOptions {
  /** Fights per pairing (or runs per party), with seeds 1 to n. */
  seeds: number;
  /** Encounter and party ids to keep; null = all. */
  encounters: string[] | null;
  parties: string[] | null;
  /** Keep only encounters recommended for this party level. */
  level: number | null;
  /** A party made on the command line: the preset that leads it and those of its companions. */
  custom: { leader: string; companions: string[] } | null;
  /** Print the numbers as JSON instead of tables. */
  json: boolean;
  /** Play whole dungeon runs (M2) instead of single fights: one line per party. */
  run: boolean;
  help: boolean;
}

export const USAGE = `Usage: pnpm sim [options]

Plays encounters with parties, both sides on autoplay (the player's character
too), and prints how it went: one line per encounter and party. A fight still
going on after ${MAX_SECONDS} seconds counts as lost.

What to play
  --seeds <n>           fights per pairing, seeds 1 to n (default 6)
  --encounter <ids>     only these encounters (comma-separated ids)
  --level <n>           only encounters recommended for party level n
  --party <ids>         only these parties from the data (comma-separated ids)
  --leader <preset>     a party of your own, called "custom": the character
                        that leads it. It is played instead of the parties
                        from the data; name some with --party to play them too.
  --companions <ids>    the companions of that party (comma-separated presets,
                        as many as a party has room for). Without it the
                        leader goes alone.
  --run                 whole dungeon runs (M2) instead of single fights: one
                        line per party with the runs completed, extracted and
                        wiped, and per run the fights, minutes and items found

What to print
  --json                everything as JSON instead of tables, to compare two
                        runs with a script: pnpm -s sim --json > run.json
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
    // pnpm hands over the "--" that separates its own options.
    args: argv[0] === "--" ? argv.slice(1) : [...argv],
    options: {
      seeds: { type: "string" },
      encounter: { type: "string" },
      party: { type: "string" },
      level: { type: "string" },
      leader: { type: "string" },
      companions: { type: "string" },
      json: { type: "boolean", default: false },
      run: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  const companions = list(values.companions);
  if (values.leader === undefined && companions !== null) {
    throw new Error(
      "--companions needs --leader: a party is one character of yours and the companions that follow it.",
    );
  }
  const fightOnly = (["encounter", "level"] as const).filter((n) => values[n] !== undefined);
  if (values.run && fightOnly.length > 0) {
    throw new Error(
      `--run plays whole runs in the territory's own rooms: ` +
        `${fightOnly.map((n) => `--${n}`).join(", ")} ${fightOnly.length === 1 ? "is" : "are"} for single fights only.`,
    );
  }
  return {
    seeds: wholeNumber("seeds", values.seeds, 6) as number,
    encounters: list(values.encounter),
    parties: list(values.party),
    level: wholeNumber("level", values.level, null),
    custom:
      values.leader === undefined
        ? null
        : { leader: values.leader.trim(), companions: companions ?? [] },
    json: values.json,
    run: values.run,
    help: values.help,
  };
}

/** A party the report plays, as preset ids: one from the data, or the one made on the command line. */
export type PartyLineup = Pick<Party, "id" | "leader" | "companions">;

/** The name the party of `--leader` is reported under. */
export const CUSTOM_PARTY = "custom";

/**
 * The party of `--leader` and `--companions`, checked like a party in the
 * data: a character of the player's leads it, companions follow, and it fits
 * in `rules.party.size`. Throws with a sentence otherwise.
 */
export function customParty(
  content: Content,
  custom: { leader: string; companions: readonly string[] },
): PartyLineup {
  const presets = indexContent(content).presets;
  const idsOf = (holder: "player" | "companion") =>
    content.presets.filter((b) => buildHolder(content, b) === holder).map((b) => b.id);
  const leaders = `Characters that can lead a party: ${idsOf("player").join(", ")}.`;
  const followers = `Companions: ${idsOf("companion").join(", ")}.`;

  const leader = presets.get(custom.leader);
  if (!leader) throw new Error(`There is no preset "${custom.leader}". ${leaders}`);
  if (buildHolder(content, leader) !== "player") {
    throw new Error(
      `"${leader.id}" is a companion: it follows a leader, it cannot be one. ${leaders}`,
    );
  }
  for (const id of custom.companions) {
    const companion = presets.get(id);
    if (!companion) throw new Error(`There is no preset "${id}". ${followers}`);
    if (buildHolder(content, companion) !== "companion") {
      throw new Error(
        `"${id}" is not a companion: the player plays one character, the leader. ${followers}`,
      );
    }
    if (custom.companions.indexOf(id) !== custom.companions.lastIndexOf(id)) {
      throw new Error(`"${id}" is listed twice: a companion joins a party once.`);
    }
  }
  const room = content.rules.party.size - 1;
  if (custom.companions.length > room) {
    throw new Error(
      `A party holds ${content.rules.party.size} characters, so its leader takes ${room} ` +
        `${room === 1 ? "companion" : "companions"} at most: --companions lists ${custom.companions.length}.`,
    );
  }
  // The data may one day have a party called "custom": the two must not be mistaken.
  const taken = new Set(content.parties.map((p) => p.id));
  let id = CUSTOM_PARTY;
  for (let n = 2; taken.has(id); n++) id = `${CUSTOM_PARTY}-${n}`;
  return { id, leader: leader.id, companions: [...custom.companions] };
}

/** A party ready to play: its builds, leader first. */
export interface PartyChoice {
  id: string;
  builds: CharacterBuild[];
}

export function partyChoice(content: Content, party: PartyLineup): PartyChoice {
  const presets = indexContent(content).presets;
  return {
    id: party.id,
    builds: partyMembers(party).map((id) => {
      const build = presets.get(id);
      if (!build) throw new Error(`There is no preset "${id}".`);
      return build;
    }),
  };
}

/**
 * The encounters and parties the options ask for, in data order. With
 * `--leader`, the custom party is played instead of the parties from the
 * data, and after the ones `--party` names. Throws on an id the data does not
 * have.
 */
export function selectPairings(
  content: Content,
  options: Pick<ReportOptions, "encounters" | "parties" | "level" | "custom">,
): { encounters: string[]; parties: PartyLineup[] } {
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
  const fromData = known(
    "party",
    options.custom && options.parties === null ? [] : options.parties,
    content.parties.map((p) => p.id),
  );
  const parties: PartyLineup[] = content.parties
    .filter((p) => fromData.includes(p.id))
    .map((p) => ({ id: p.id, leader: p.leader, companions: [...p.companions] }));
  if (options.custom) parties.push(customParty(content, options.custom));
  if (encounters.length === 0) throw new Error("No encounter matches these options.");
  if (parties.length === 0) throw new Error("No party matches these options.");
  return { encounters, parties };
}
