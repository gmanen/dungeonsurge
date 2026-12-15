/**
 * Headless fights: both sides played by the AI. Used by tests and balance
 * checks (GDD 11.1, "simulation and balance bots").
 *
 * - `simulateFight` plays one fight and says what every unit did, and how the
 *   party shared the work between its leader and its companions (D21).
 * - `simulateBatch` plays encounters x parties x seeds and summarises each
 *   pairing: win rate, length, survivors, the leader's part, and averages per
 *   unit.
 *
 * Everything here is computed from the fight's events, so the same numbers
 * can be shown after a fight a person played.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { chooseCommand } from "../ai/index.ts";
import { applyCommand, createCombat } from "../combat/engine.ts";
import { skillsInEffect } from "../combat/passives.ts";
import type {
  CombatEvent,
  CombatSetup,
  CombatState,
  Command,
  TeamId,
  UnitId,
  UnitSpec,
} from "../combat/types.ts";
import { ELITE_TAG } from "../encounter/monster.ts";
import { encounterSetup, partyBuilds } from "../encounter/setup.ts";

/** A character's part in its party (D21): the player's own character, or a companion the AI plays. */
export type UnitRole = NonNullable<UnitSpec["role"]>;

/** A fight still going after this many rounds is stopped, unless `maxRounds` says otherwise. */
export const DEFAULT_MAX_ROUNDS = 40;

/** What one unit did in one fight. */
export interface UnitReport {
  id: UnitId;
  name: string;
  team: TeamId;
  kind: "character" | "monster";
  /** "leader" or "companion" (D21); null for monsters and for characters made without a role. */
  role: UnitRole | null;
  /** Preset id or monster id. */
  sourceId: string;
  elite: boolean;
  /** Its active skills in loadout order. For a companion these are its rules, first one first (D23). */
  loadout: string[];
  /** Damage its attacks, skills and effects dealt, to anyone. */
  damageDealt: number;
  /** The part of `damageDealt` that went to the other side: its work in the fight. */
  damageToEnemies: number;
  damageTaken: number;
  /** HP it restored, to anyone, itself included. */
  healingDone: number;
  healingReceived: number;
  /** Weapon strikes (basic attacks and weapon skills) and how many landed. */
  attacks: number;
  hits: number;
  /** Enemies it downed: it dealt the damage that took them out. */
  kills: number;
  /** Times it used each active skill, by skill id. Every skill of its loadout is listed, with 0 if never used. */
  skillsUsed: Record<string, number>;
  /**
   * Times each of its reaction skills fired, for itself or for an ally. Given
   * the game data, `fightReport` also lists its reactions that never fired,
   * with 0.
   */
  reactions: Record<string, number>;
  /** How many of those reactions were for someone else (a companion stepping in for its leader). */
  protections: number;
  downed: boolean;
  /** Round in which it went down, or null if it was still standing at the end. */
  downedInRound: number | null;
  hp: number;
  maxHp: number;
}

/** What some units of one side did in a fight. */
export interface Work {
  /** Damage dealt to the other side. */
  damageToEnemies: number;
  /** Enemies downed. */
  kills: number;
  /** Damage taken, from anyone. */
  damageTaken: number;
}

/**
 * The work of some units and their part of what their whole side did. Each
 * share goes from 0 to 1 and is null when the side did none of that at all.
 */
export interface WorkShare extends Work {
  damageShare: number | null;
  killShare: number | null;
  /** Who is soaking: their part of the damage their side took. */
  damageTakenShare: number | null;
}

/**
 * The player's own character in one fight (D21). The data gives a party one
 * leader; when a side has several, these numbers are all of them together.
 */
export interface LeaderReport extends WorkShare {
  ids: UnitId[];
  /** No leader was left standing: the party is beaten, whatever its companions still do (D25). */
  downed: boolean;
  /** Round in which the last leader went down, or null if one still stood at the end. */
  downedInRound: number | null;
  /** Share of its max HP left at the end, 0 to 1. */
  hpLeft: number;
}

/** A party's companions in one fight, all of them together. */
export interface CompanionsReport extends WorkShare {
  ids: UnitId[];
  /** Companions still standing at the end. */
  standing: number;
  /** Times a companion's reaction fired for someone else. */
  protections: number;
}

/** The players' side in one fight: how it ended up, and who did the work. */
export interface PartyReport extends Work {
  /** Characters on the players' side. */
  size: number;
  /** How many of them still stood at the end. */
  standing: number;
  /** Share of the party's total max HP left at the end, 0 to 1. */
  hpLeft: number;
  /** Null for a party without a leader (a test squad made without roles). */
  leader: LeaderReport | null;
  companions: CompanionsReport;
}

export interface FightResult {
  /** "draw" also covers fights stopped at `maxRounds`. */
  winner: TeamId | "draw";
  timedOut: boolean;
  rounds: number;
  /** Commands applied, across both sides. */
  commands: number;
  state: CombatState;
  events: CombatEvent[];
  /** One report per unit, players first, in id order. */
  units: UnitReport[];
  /** The leader's and the companions' parts, worked out from `units`. */
  party: PartyReport;
}

export interface SimOptions {
  /** A fight still going after this many rounds is stopped as a draw. Default `DEFAULT_MAX_ROUNDS`. */
  maxRounds?: number;
  /** Who picks the commands. Default: the AI, for both sides. */
  choose?: (content: Content, state: CombatState) => Command;
}

/** Plays a whole fight. Throws if the chooser picks a command the engine refuses. */
export function simulateFight(
  content: Content,
  setup: CombatSetup,
  options: SimOptions = {},
): FightResult {
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const choose = options.choose ?? chooseCommand;
  // No unit needs more than a handful of commands per turn: a fight that goes
  // past this is stuck in a turn that never ends.
  const maxCommands = maxRounds * setup.units.length * 50;
  const started = createCombat(content, setup);
  let state = started.state;
  const events = started.events;
  let commands = 0;

  while (state.winner === null && state.round <= maxRounds && commands < maxCommands) {
    const command = choose(content, state);
    const result = applyCommand(content, state, command);
    if (!result.ok) {
      throw new Error(`AI chose an illegal command ${JSON.stringify(command)}: ${result.error}`);
    }
    state = result.state;
    for (const event of result.events) events.push(event);
    commands++;
  }

  const units = fightReport(state, events, content);
  return {
    winner: state.winner ?? "draw",
    timedOut: state.winner === null,
    rounds: Math.min(state.round, maxRounds),
    commands,
    state,
    events,
    units,
    party: partyReport(units),
  };
}

/**
 * What every unit did, read from a fight's events and the state they led to.
 * With the game data, a unit's reactions that never fired are listed too,
 * with 0: `simulateFight` reports its fights that way.
 */
export function fightReport(
  state: CombatState,
  events: readonly CombatEvent[],
  content?: Content,
): UnitReport[] {
  const reports = new Map<UnitId, UnitReport>();
  for (const unit of Object.values(state.units)) {
    reports.set(unit.id, {
      id: unit.id,
      name: unit.name,
      team: unit.team,
      kind: unit.kind,
      role: unit.role ?? null,
      sourceId: unit.sourceId,
      elite: unit.tags.includes(ELITE_TAG),
      loadout: [...unit.loadout],
      damageDealt: 0,
      damageToEnemies: 0,
      damageTaken: 0,
      healingDone: 0,
      healingReceived: 0,
      attacks: 0,
      hits: 0,
      kills: 0,
      skillsUsed: Object.fromEntries(unit.loadout.map((skill) => [skill, 0])),
      reactions: content
        ? Object.fromEntries(skillsInEffect(content, unit, "reaction").map((s) => [s.id, 0]))
        : {},
      protections: 0,
      downed: unit.downed,
      downedInRound: null,
      hp: unit.hp,
      maxHp: unit.maxHp,
    });
  }
  const of = (id: UnitId | undefined) => (id === undefined ? undefined : reports.get(id));
  const count = (tally: Record<string, number>, key: string) => {
    tally[key] = (tally[key] ?? 0) + 1;
  };

  let round = 0;
  const lastHitBy = new Map<UnitId, UnitId | undefined>();
  for (const event of events) {
    switch (event.type) {
      case "roundStarted":
        round = event.round;
        break;
      case "attacked": {
        const attacker = of(event.unit);
        if (attacker) {
          attacker.attacks++;
          if (event.hit) attacker.hits++;
        }
        break;
      }
      case "damaged": {
        const target = of(event.unit);
        if (target) target.damageTaken += event.amount;
        const source = of(event.source);
        if (source) {
          source.damageDealt += event.amount;
          if (target && target.team !== source.team) source.damageToEnemies += event.amount;
        }
        lastHitBy.set(event.unit, event.source);
        break;
      }
      case "healed": {
        const target = of(event.unit);
        if (target) target.healingReceived += event.amount;
        const source = of(event.source);
        if (source) source.healingDone += event.amount;
        break;
      }
      case "skillUsed": {
        const user = of(event.unit);
        if (user) count(user.skillsUsed, event.skill);
        break;
      }
      case "reacted": {
        const user = of(event.unit);
        if (user) {
          count(user.reactions, event.skill);
          if (event.protects !== undefined && event.protects !== event.unit) user.protections++;
        }
        break;
      }
      case "downed": {
        const target = of(event.unit);
        if (target) target.downedInRound = round;
        const killer = of(lastHitBy.get(event.unit));
        if (killer && target && killer.team !== target.team) killer.kills++;
        break;
      }
      default:
        break;
    }
  }

  return [...reports.values()].sort(
    (a, b) =>
      (a.team === b.team ? 0 : a.team === "players" ? -1 : 1) ||
      a.id.length - b.id.length ||
      (a.id < b.id ? -1 : 1),
  );
}

/** `part` of `whole`, 0 to 1; null when there is nothing to have a part of. */
const share = (part: number, whole: number): number | null => (whole > 0 ? part / whole : null);

const workOf = (units: readonly Work[]): Work => ({
  damageToEnemies: units.reduce((total, u) => total + u.damageToEnemies, 0),
  kills: units.reduce((total, u) => total + u.kills, 0),
  damageTaken: units.reduce((total, u) => total + u.damageTaken, 0),
});

const shareOf = (part: Work, whole: Work): WorkShare => ({
  ...part,
  damageShare: share(part.damageToEnemies, whole.damageToEnemies),
  killShare: share(part.kills, whole.kills),
  damageTakenShare: share(part.damageTaken, whole.damageTaken),
});

const hpShare = (units: readonly UnitReport[]): number =>
  share(
    units.reduce((total, u) => total + u.hp, 0),
    units.reduce((total, u) => total + u.maxHp, 0),
  ) ?? 0;

/**
 * The players' side of a fight, from its unit reports: how many still stand,
 * and what its leader and its companions each did of the party's work. The
 * design aims at a leader doing about half of it (GDD 6.2).
 */
export function partyReport(units: readonly UnitReport[]): PartyReport {
  const party = units.filter((u) => u.team === "players");
  const leaders = party.filter((u) => u.role === "leader");
  const companions = party.filter((u) => u.role === "companion");
  const whole = workOf(party);
  const leaderDown = leaders.every((u) => u.downed);
  return {
    ...whole,
    size: party.length,
    standing: party.filter((u) => !u.downed).length,
    hpLeft: hpShare(party),
    leader:
      leaders.length === 0
        ? null
        : {
            ids: leaders.map((u) => u.id),
            ...shareOf(workOf(leaders), whole),
            downed: leaderDown,
            downedInRound: leaderDown
              ? Math.max(...leaders.map((u) => u.downedInRound ?? 0))
              : null,
            hpLeft: hpShare(leaders),
          },
    companions: {
      ids: companions.map((u) => u.id),
      ...shareOf(workOf(companions), whole),
      standing: companions.filter((u) => !u.downed).length,
      protections: companions.reduce((total, u) => total + u.protections, 0),
    },
  };
}

// ---------------------------------------------------------------------------
// Batches

/** One unit across every fight of a pairing. Amounts are averages per fight. */
export interface UnitSummary {
  id: UnitId;
  name: string;
  team: TeamId;
  kind: "character" | "monster";
  /** "leader" or "companion" (D21); null for monsters and for characters made without a role. */
  role: UnitRole | null;
  sourceId: string;
  elite: boolean;
  /** Its active skills in loadout order. For a companion these are its rules, first one first (D23). */
  loadout: string[];
  damageDealt: number;
  /** The part of `damageDealt` that went to the other side. */
  damageToEnemies: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  /**
   * Its part of what its whole side did over all these fights, 0 to 1: damage
   * to the other side, kills, and damage taken. Null when its side did none.
   */
  damageShare: number | null;
  killShare: number | null;
  damageTakenShare: number | null;
  /** Share of fights in which it went down, 0 to 1. */
  downRate: number;
  /** Average uses per fight of each active skill: every skill of its loadout, 0 for one it never used. */
  skillsUsed: Record<string, number>;
  /** Average times per fight each of its reactions fired; 0 for one it has that never did. */
  reactions: Record<string, number>;
  /** How many of those reactions per fight were for someone else. */
  protections: number;
}

/**
 * The player's own character over the fights of a pairing. Amounts are
 * averages per fight; the shares are its part of everything the party did
 * over all the fights, 0 to 1.
 */
export interface LeaderSummary extends WorkShare {
  ids: UnitId[];
  /** Fights that ended with the leader down: how a party with a leader is beaten (D25). */
  downs: number;
  /** `downs` over fights, 0 to 1. */
  downRate: number;
  /** Round in which it went down, on average over those fights; null if it never did. */
  avgDownRound: number | null;
  /** Share of its max HP left at the end of the fights the party won, on average; null without a win. */
  avgHpLeftInWins: number | null;
}

/** A party's companions over the fights of a pairing, all of them together. Same units as `LeaderSummary`. */
export interface CompanionsSummary extends WorkShare {
  ids: UnitId[];
  /** Companions still standing at the end, on average. */
  avgStanding: number;
  /** Times per fight a companion's reaction fired for someone else. */
  protections: number;
}

/** One encounter played by one party over several seeds. */
export interface MatchupSummary {
  encounter: string;
  party: string;
  fights: number;
  /**
   * Fights the party won, lost, that ended with nobody standing, and that hit
   * the round limit. A party with a leader loses when the leader goes down
   * (`leader.downs` counts those fights, the rare draws included).
   */
  wins: number;
  losses: number;
  draws: number;
  timeouts: number;
  /** Wins over fights, 0 to 1. */
  winRate: number;
  avgRounds: number;
  partySize: number;
  /** Party members still standing at the end, on average. */
  avgSurvivors: number;
  /** Share of the party's total max HP left at the end, on average, 0 to 1. */
  avgHpLeft: number;
  /** The player's own character; null for a party without a leader, and without fights. */
  leader: LeaderSummary | null;
  companions: CompanionsSummary;
  units: UnitSummary[];
}

/**
 * A party to play: the id of one in the data, or builds put together for the
 * occasion (leader first, as in `partyBuilds`) and the name to report them under.
 */
export type PartyChoice = string | { id: string; builds: readonly CharacterBuild[] };

export interface BatchOptions {
  /** Encounter ids. Default: every encounter in the data. */
  encounters?: readonly string[];
  /** Parties. Default: every party in the data. */
  parties?: readonly PartyChoice[];
  /** How many seeds to play (1 to n), or the exact seeds. Default 20. */
  seeds?: number | readonly number[];
  maxRounds?: number;
}

const seedList = (seeds: number | readonly number[] = 20): number[] =>
  typeof seeds === "number"
    ? Array.from({ length: Math.max(0, Math.floor(seeds)) }, (_, i) => i + 1)
    : [...seeds];

/** Mean of a list, or null when it is empty. */
const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((total, n) => total + n, 0) / values.length;

/** Summarises fights that all played the same encounter with the same party. */
export function summarizeFights(
  encounter: string,
  party: string,
  results: readonly FightResult[],
): MatchupSummary {
  const fights = results.length;
  const per = (total: number) => (fights === 0 ? 0 : total / fights);
  const sum = (pick: (result: FightResult) => number) =>
    results.reduce((total, result) => total + pick(result), 0);
  const perFight = (work: Work): Work => ({
    damageToEnemies: per(work.damageToEnemies),
    kills: per(work.kills),
    damageTaken: per(work.damageTaken),
  });

  type Tally = Omit<UnitSummary, "damageShare" | "killShare" | "damageTakenShare"> & {
    downs: number;
  };
  const units = new Map<UnitId, Tally>();
  const add = (into: Record<string, number>, from: Record<string, number>) => {
    for (const [skill, times] of Object.entries(from)) into[skill] = (into[skill] ?? 0) + times;
  };
  for (const result of results) {
    for (const u of result.units) {
      let s = units.get(u.id);
      if (!s) {
        s = {
          id: u.id,
          name: u.name,
          team: u.team,
          kind: u.kind,
          role: u.role,
          sourceId: u.sourceId,
          elite: u.elite,
          loadout: [...u.loadout],
          damageDealt: 0,
          damageToEnemies: 0,
          damageTaken: 0,
          healingDone: 0,
          kills: 0,
          downRate: 0,
          skillsUsed: {},
          reactions: {},
          protections: 0,
          downs: 0,
        };
        units.set(u.id, s);
      }
      s.damageDealt += u.damageDealt;
      s.damageToEnemies += u.damageToEnemies;
      s.damageTaken += u.damageTaken;
      s.healingDone += u.healingDone;
      s.kills += u.kills;
      s.protections += u.protections;
      if (u.downed) s.downs++;
      add(s.skillsUsed, u.skillsUsed);
      add(s.reactions, u.reactions);
    }
  }
  const sides = new Map<TeamId, Work>();
  for (const team of new Set([...units.values()].map((u) => u.team))) {
    sides.set(team, workOf([...units.values()].filter((u) => u.team === team)));
  }
  const perFightEach = (tally: Record<string, number>) =>
    Object.fromEntries(Object.entries(tally).map(([skill, times]) => [skill, per(times)]));

  // The leader's and the companions' parts: of everything the party did over
  // all the fights, so a short fight weighs as little as the work done in it.
  const whole = workOf(results.map((r) => r.party));
  const leaders = results.flatMap((r) => r.party.leader ?? []);
  const downs = leaders.filter((l) => l.downed);
  const won = results.filter((r) => r.winner === "players");
  const companions = results.map((r) => r.party.companions);

  const wins = won.length;
  return {
    encounter,
    party,
    fights,
    wins,
    losses: results.filter((r) => r.winner === "monsters").length,
    draws: results.filter((r) => r.winner === "draw" && !r.timedOut).length,
    timeouts: results.filter((r) => r.timedOut).length,
    winRate: per(wins),
    avgRounds: per(sum((r) => r.rounds)),
    partySize: results[0]?.party.size ?? 0,
    avgSurvivors: per(sum((r) => r.party.standing)),
    avgHpLeft: per(sum((r) => r.party.hpLeft)),
    leader:
      leaders[0] === undefined
        ? null
        : {
            ids: [...leaders[0].ids],
            ...shareOf(perFight(workOf(leaders)), perFight(whole)),
            downs: downs.length,
            downRate: per(downs.length),
            avgDownRound: mean(downs.map((l) => l.downedInRound ?? 0)),
            avgHpLeftInWins: mean(won.flatMap((r) => r.party.leader?.hpLeft ?? [])),
          },
    companions: {
      ids: [...(companions[0]?.ids ?? [])],
      ...shareOf(perFight(workOf(companions)), perFight(whole)),
      avgStanding: per(companions.reduce((total, c) => total + c.standing, 0)),
      protections: per(companions.reduce((total, c) => total + c.protections, 0)),
    },
    units: [...units.values()].map(({ downs: timesDown, ...s }) => {
      const side = sides.get(s.team) ?? workOf([]);
      return {
        ...s,
        damageDealt: per(s.damageDealt),
        damageToEnemies: per(s.damageToEnemies),
        damageTaken: per(s.damageTaken),
        healingDone: per(s.healingDone),
        kills: per(s.kills),
        damageShare: share(s.damageToEnemies, side.damageToEnemies),
        killShare: share(s.kills, side.kills),
        damageTakenShare: share(s.damageTaken, side.damageTaken),
        downRate: per(timesDown),
        skillsUsed: perFightEach(s.skillsUsed),
        reactions: perFightEach(s.reactions),
        protections: per(s.protections),
      };
    }),
  };
}

/** Plays one encounter with one party, once per seed. */
export function simulateMatchup(
  content: Content,
  options: {
    encounter: string;
    party: PartyChoice;
    seeds?: number | readonly number[];
    maxRounds?: number;
  },
): MatchupSummary {
  const { id, builds } =
    typeof options.party === "string"
      ? { id: options.party, builds: partyBuilds(content, options.party) }
      : options.party;
  if (builds.length === 0) throw new Error(`the party "${id}" has nobody in it`);
  const sim: SimOptions = options.maxRounds === undefined ? {} : { maxRounds: options.maxRounds };
  const results = seedList(options.seeds).map((seed) =>
    simulateFight(
      content,
      encounterSetup(content, { encounter: options.encounter, party: builds, seed }),
      sim,
    ),
  );
  return summarizeFights(options.encounter, id, results);
}

/** Plays every chosen encounter with every chosen party; one summary per pairing, in data order. */
export function simulateBatch(content: Content, options: BatchOptions = {}): MatchupSummary[] {
  const encounters = options.encounters ?? content.encounters.map((e) => e.id);
  const parties = options.parties ?? content.parties.map((p) => p.id);
  const out: MatchupSummary[] = [];
  for (const encounter of encounters) {
    for (const party of parties) {
      out.push(
        simulateMatchup(content, {
          encounter,
          party,
          ...(options.seeds === undefined ? {} : { seeds: options.seeds }),
          ...(options.maxRounds === undefined ? {} : { maxRounds: options.maxRounds }),
        }),
      );
    }
  }
  return out;
}
