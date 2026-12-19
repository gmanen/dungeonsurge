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
  type Content,
  type Party,
} from "@dungeonsurge/content";
import {
  DEFAULT_MAX_ROUNDS,
  tunes,
  type MonsterTuning,
  type PartyChoice,
} from "@dungeonsurge/core";
import { DEFAULT_MAX_SECONDS } from "./action.ts";
import { DEFAULT_TARGET, type Band } from "./balance.ts";

export interface ReportOptions {
  /** "turn": the turn-based fights. "action": the same fights in real time (GDD 6.8). */
  mode: "turn" | "action";
  /** Action mode: stop a fight after this many seconds. Null: the default. */
  maxSeconds: number | null;
  /** Fights per pairing, with seeds 1 to n. */
  seeds: number;
  /** Encounter and party ids to keep; null = all. */
  encounters: string[] | null;
  parties: string[] | null;
  /** Keep only encounters recommended for this party level. */
  level: number | null;
  /** A party made on the command line: the preset that leads it and those of its companions. */
  custom: { leader: string; companions: string[] } | null;
  /**
   * A what-if (`--monster-ap`, `--monster-hp`, `--monster-damage`): the fights
   * are played with every monster changed this way. Null: the data as it is.
   */
  monsters: MonsterTuning | null;
  /** Also print what every unit did. */
  units: boolean;
  /** Also print, per pairing, the action points by part and by unit. */
  ap: boolean;
  /** Also print, per pairing, the setups and payoffs and the rules that never fired. */
  combos: boolean;
  /** Print one line per encounter, against `target`, instead of one per pairing. */
  balance: boolean;
  /** The win rates wanted, in percent. */
  target: Band;
  /** Print the numbers as JSON instead of tables. */
  json: boolean;
  maxRounds: number | null;
  /** Play whole dungeon runs (M2) instead of single fights: one line per party. */
  run: boolean;
  help: boolean;
}

export const USAGE = `Usage: pnpm sim [options]

Plays encounters with parties, both sides on autoplay (the leader too), and
prints how it went: one line per encounter and party.

What to play
  --seeds <n>           fights per pairing, seeds 1 to n (default 20)
  --encounter <ids>     only these encounters (comma-separated ids)
  --level <n>           only encounters recommended for party level n
  --party <ids>         only these parties from the data (comma-separated ids)
  --leader <preset>     a party of your own, called "custom": the character
                        that leads it. It is played instead of the parties
                        from the data; name some with --party to play them too.
  --companions <ids>    the companions of that party (comma-separated presets,
                        as many as a party has room for). Without it the
                        leader goes alone.
  --max-rounds <n>      stop a fight after n rounds (default ${DEFAULT_MAX_ROUNDS})
  --mode <turn|action>  turn-based fights (default), or the same fights in
                        real time: one line per pairing with the win rate,
                        the length in seconds and the blows that whiffed
  --max-seconds <n>     with --mode action: stop a fight after n seconds
                        (default ${DEFAULT_MAX_SECONDS})

What to try before editing the data (the same seeds, the monsters changed)
  --monster-ap <+n|-n>  every monster gets n more, or fewer, action points
                        per turn; never fewer than its attack and its
                        skills cost
  --monster-hp <pct>    every monster has this much of its HP, in percent:
                        120 for a fifth more, 80 for a fifth less
  --monster-damage <pct>
                        every monster's weapon hits this hard, in percent:
                        its basic attack and the skills that strike with it

Whole runs
  --run                 play whole dungeon runs (M2) instead of single fights,
                        seeds 1 to n, in real time: one line per party
                        with the runs completed, extracted and wiped, and per
                        run the fights, dungeon minutes and items found

What to print
  --units               also, per pairing: how the fights ended, who did the
                        work, and for every unit its role, the rules or
                        skills it used and the reactions it fired per fight
  --ap                  also, per pairing: action points for the leader, the
                        companions, the monsters and every unit: what a turn
                        gave, what was spent and left, attacks and skills per
                        turn, idle turns, attacks passed up
  --combos              also, per pairing: the payoffs that held and who had
                        set them up, the setups companions laid for their
                        leader, and the companion rules that never fired
  --balance             one line per encounter instead: the range of win rates
                        across the parties, marked when outside the target
  --target <min>-<max>  the win rates wanted, in percent (default ${DEFAULT_TARGET.min}-${DEFAULT_TARGET.max}).
                        Turns --balance on.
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

/** `--monster-ap`: a whole number of action points to add (+1, 1) or to take away (-1). */
function pointsChange(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = /^\s*[+-]?\d+\s*$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(n) || Math.abs(n) > 20) {
    throw new Error(
      "--monster-ap wants a whole number of action points to add or to take away, like +1 or -1.",
    );
  }
  return n;
}

/** `--monster-hp`, `--monster-damage`: a percentage above 0 (120, 80%), as a factor. */
function factor(name: string, value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parts = /^\s*(\d+(?:\.\d+)?)\s*%?\s*$/.exec(value);
  const percent = parts ? Number(parts[1]) : NaN;
  if (!(percent > 0 && percent <= 1000)) {
    throw new Error(
      `--${name} wants a percentage above 0, like 120 for a fifth more or 80 for a fifth less.`,
    );
  }
  return percent / 100;
}

/** The what-if of the command line, or null when it asks for none, or for one that changes nothing. */
function monsterTuning(values: {
  "monster-ap"?: string | undefined;
  "monster-hp"?: string | undefined;
  "monster-damage"?: string | undefined;
}): MonsterTuning | null {
  const actionPoints = pointsChange(values["monster-ap"]);
  const hp = factor("monster-hp", values["monster-hp"]);
  const damage = factor("monster-damage", values["monster-damage"]);
  const tuning: MonsterTuning = {
    ...(actionPoints === undefined ? {} : { actionPoints }),
    ...(hp === undefined ? {} : { hp }),
    ...(damage === undefined ? {} : { damage }),
  };
  return tunes(tuning) ? tuning : null;
}

/**
 * The arguments as `parseArgs` wants them: without the "--" pnpm hands over,
 * and with a value that starts with a minus sign glued to its option
 * (`--monster-ap -1` would otherwise read as an option called "-1").
 */
function tidy(argv: readonly string[]): string[] {
  const args = argv[0] === "--" ? argv.slice(1) : [...argv];
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [arg, next] = [args[i] as string, args[i + 1]];
    if (arg === "--monster-ap" && next !== undefined && /^-\d/.test(next)) {
      out.push(`${arg}=${next}`);
      i++;
    } else {
      out.push(arg);
    }
  }
  return out;
}

function band(value: string | undefined): Band {
  if (value === undefined) return DEFAULT_TARGET;
  const parts = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$/.exec(value);
  const [min, max] = parts ? [Number(parts[1]), Number(parts[2])] : [NaN, NaN];
  if (!(min <= max && max <= 100)) {
    throw new Error(
      "--target wants two percentages from 0 to 100, the lower one first, like 55-85.",
    );
  }
  return { min, max };
}

/** Reads the command line. Throws with a sentence for the person typing when it makes no sense. */
export function parseOptions(argv: readonly string[]): ReportOptions {
  const { values } = parseArgs({
    args: tidy(argv),
    options: {
      seeds: { type: "string" },
      encounter: { type: "string" },
      party: { type: "string" },
      level: { type: "string" },
      leader: { type: "string" },
      companions: { type: "string" },
      "monster-ap": { type: "string" },
      "monster-hp": { type: "string" },
      "monster-damage": { type: "string" },
      units: { type: "boolean", default: false },
      ap: { type: "boolean", default: false },
      combos: { type: "boolean", default: false },
      balance: { type: "boolean", default: false },
      target: { type: "string" },
      json: { type: "boolean", default: false },
      "max-rounds": { type: "string" },
      mode: { type: "string" },
      "max-seconds": { type: "string" },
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
  const mode = values.mode === undefined ? (values.run ? "action" : "turn") : values.mode.trim();
  if (mode !== "turn" && mode !== "action") {
    throw new Error(`--mode is "turn" or "action", not "${values.mode}".`);
  }
  if (values.run && mode === "turn") {
    throw new Error("--run plays whole runs in real time: leave out --mode turn.");
  }
  if (mode === "turn" && values["max-seconds"] !== undefined) {
    throw new Error("--max-seconds is for real-time fights: add --mode action.");
  }
  if (mode === "action") {
    const turnOnly: string[] = [
      ...(["units", "ap", "combos", "balance"] as const).filter((name) => values[name]),
      ...(["target", "max-rounds", "monster-hp"] as const).filter(
        (name) => values[name] !== undefined,
      ),
    ];
    if (turnOnly.length > 0) {
      throw new Error(
        `--mode action prints one table, of win rates, seconds and whiffs: ` +
          `${turnOnly.map((n) => `--${n}`).join(", ")} ${turnOnly.length === 1 ? "is" : "are"} for turn-based fights only.`,
      );
    }
  }
  if (values.run) {
    const fightOnly: string[] = [
      ...(["units", "ap", "combos", "balance"] as const).filter((name) => values[name]),
      ...(
        [
          "encounter",
          "level",
          "target",
          "max-rounds",
          "max-seconds",
          "monster-ap",
          "monster-hp",
          "monster-damage",
        ] as const
      ).filter((name) => values[name] !== undefined),
    ];
    if (fightOnly.length > 0) {
      throw new Error(
        `--run plays whole runs in the territory's own rooms: ` +
          `${fightOnly.map((n) => `--${n}`).join(", ")} ${fightOnly.length === 1 ? "is" : "are"} for single fights only.`,
      );
    }
  }
  return {
    mode,
    maxSeconds: wholeNumber("max-seconds", values["max-seconds"], null),
    seeds: wholeNumber("seeds", values.seeds, 20) as number,
    encounters: list(values.encounter),
    parties: list(values.party),
    level: wholeNumber("level", values.level, null),
    custom:
      values.leader === undefined
        ? null
        : { leader: values.leader.trim(), companions: companions ?? [] },
    monsters: monsterTuning(values),
    units: values.units,
    ap: values.ap,
    combos: values.combos,
    balance: values.balance || values.target !== undefined,
    target: band(values.target),
    json: values.json,
    maxRounds: wholeNumber("max-rounds", values["max-rounds"], null),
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

/** A lineup as the simulation takes it: the builds of its presets, leader first. */
export function partyChoice(content: Content, party: PartyLineup): Exclude<PartyChoice, string> {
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
