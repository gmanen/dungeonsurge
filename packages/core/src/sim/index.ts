/**
 * Headless fights: both sides played by the AI. Used by tests and balance
 * checks (GDD 11.1, "simulation and balance bots").
 *
 * - `simulateFight` plays one fight and says what every unit did.
 * - `simulateBatch` plays encounters x parties x seeds and summarises each
 *   pairing: win rate, length, survivors, and averages per unit.
 *
 * Everything here is computed from the fight's events, so the same numbers
 * can be shown after a fight a person played.
 */
import type { Content } from "@dungeonsurge/content";
import { chooseCommand } from "../ai/index.ts";
import { applyCommand, createCombat } from "../combat/engine.ts";
import type {
  CombatEvent,
  CombatSetup,
  CombatState,
  Command,
  TeamId,
  UnitId,
} from "../combat/types.ts";
import { ELITE_TAG } from "../encounter/monster.ts";
import { encounterSetup, partyBuilds } from "../encounter/setup.ts";

/** What one unit did in one fight. */
export interface UnitReport {
  id: UnitId;
  name: string;
  team: TeamId;
  kind: "character" | "monster";
  /** Preset id or monster id. */
  sourceId: string;
  elite: boolean;
  /** Damage its attacks, skills and effects dealt, to anyone. */
  damageDealt: number;
  damageTaken: number;
  /** HP it restored, to anyone, itself included. */
  healingDone: number;
  healingReceived: number;
  /** Weapon strikes (basic attacks and weapon skills) and how many landed. */
  attacks: number;
  hits: number;
  /** Units it downed. */
  kills: number;
  /** Times it used each active skill, by skill id. */
  skillsUsed: Record<string, number>;
  /** Times each of its reaction skills fired. */
  reactions: Record<string, number>;
  downed: boolean;
  /** Round in which it went down, or null if it was still standing at the end. */
  downedInRound: number | null;
  hp: number;
  maxHp: number;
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
}

export interface SimOptions {
  /** A fight still going after this many rounds is stopped as a draw. Default 40. */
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
  const maxRounds = options.maxRounds ?? 40;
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

  return {
    winner: state.winner ?? "draw",
    timedOut: state.winner === null,
    rounds: Math.min(state.round, maxRounds),
    commands,
    state,
    events,
    units: fightReport(state, events),
  };
}

/** What every unit did, read from a fight's events and the state they led to. */
export function fightReport(state: CombatState, events: readonly CombatEvent[]): UnitReport[] {
  const reports = new Map<UnitId, UnitReport>();
  for (const unit of Object.values(state.units)) {
    reports.set(unit.id, {
      id: unit.id,
      name: unit.name,
      team: unit.team,
      kind: unit.kind,
      sourceId: unit.sourceId,
      elite: unit.tags.includes(ELITE_TAG),
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      healingReceived: 0,
      attacks: 0,
      hits: 0,
      kills: 0,
      skillsUsed: {},
      reactions: {},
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
        if (source) source.damageDealt += event.amount;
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
        if (user) count(user.reactions, event.skill);
        break;
      }
      case "downed": {
        const target = of(event.unit);
        if (target) target.downedInRound = round;
        const killer = of(lastHitBy.get(event.unit));
        if (killer && killer.id !== event.unit) killer.kills++;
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

// ---------------------------------------------------------------------------
// Batches

/** One unit across every fight of a pairing. Amounts are averages per fight. */
export interface UnitSummary {
  id: UnitId;
  name: string;
  team: TeamId;
  kind: "character" | "monster";
  sourceId: string;
  elite: boolean;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  /** Share of fights in which it went down, 0 to 1. */
  downRate: number;
  /** Average uses per fight of each active skill it used at least once. */
  skillsUsed: Record<string, number>;
}

/** One encounter played by one party over several seeds. */
export interface MatchupSummary {
  encounter: string;
  party: string;
  fights: number;
  /** Fights the party won, lost, that ended with nobody standing, and that hit the round limit. */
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
  units: UnitSummary[];
}

export interface BatchOptions {
  /** Encounter ids. Default: every encounter in the data. */
  encounters?: readonly string[];
  /** Party ids. Default: every party in the data. */
  parties?: readonly string[];
  /** How many seeds to play (1 to n), or the exact seeds. Default 20. */
  seeds?: number | readonly number[];
  maxRounds?: number;
}

const seedList = (seeds: number | readonly number[] = 20): number[] =>
  typeof seeds === "number"
    ? Array.from({ length: Math.max(0, Math.floor(seeds)) }, (_, i) => i + 1)
    : [...seeds];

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
  const players = (result: FightResult) => result.units.filter((u) => u.team === "players");

  const units = new Map<UnitId, UnitSummary & { downs: number }>();
  for (const result of results) {
    for (const u of result.units) {
      let s = units.get(u.id);
      if (!s) {
        s = {
          id: u.id,
          name: u.name,
          team: u.team,
          kind: u.kind,
          sourceId: u.sourceId,
          elite: u.elite,
          damageDealt: 0,
          damageTaken: 0,
          healingDone: 0,
          kills: 0,
          downRate: 0,
          skillsUsed: {},
          downs: 0,
        };
        units.set(u.id, s);
      }
      s.damageDealt += u.damageDealt;
      s.damageTaken += u.damageTaken;
      s.healingDone += u.healingDone;
      s.kills += u.kills;
      if (u.downed) s.downs++;
      for (const [skill, uses] of Object.entries(u.skillsUsed)) {
        s.skillsUsed[skill] = (s.skillsUsed[skill] ?? 0) + uses;
      }
    }
  }

  const wins = results.filter((r) => r.winner === "players").length;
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
    partySize: results[0] ? players(results[0]).length : 0,
    avgSurvivors: per(sum((r) => players(r).filter((u) => !u.downed).length)),
    avgHpLeft: per(
      sum((r) => {
        const max = players(r).reduce((total, u) => total + u.maxHp, 0);
        return max === 0 ? 0 : players(r).reduce((total, u) => total + u.hp, 0) / max;
      }),
    ),
    units: [...units.values()].map(({ downs, ...s }) => ({
      ...s,
      damageDealt: per(s.damageDealt),
      damageTaken: per(s.damageTaken),
      healingDone: per(s.healingDone),
      kills: per(s.kills),
      downRate: per(downs),
      skillsUsed: Object.fromEntries(
        Object.entries(s.skillsUsed).map(([skill, uses]) => [skill, per(uses)]),
      ),
    })),
  };
}

/** Plays one encounter with one party from the data, once per seed. */
export function simulateMatchup(
  content: Content,
  options: {
    encounter: string;
    party: string;
    seeds?: number | readonly number[];
    maxRounds?: number;
  },
): MatchupSummary {
  const party = partyBuilds(content, options.party);
  const sim: SimOptions = options.maxRounds === undefined ? {} : { maxRounds: options.maxRounds };
  const results = seedList(options.seeds).map((seed) =>
    simulateFight(
      content,
      encounterSetup(content, { encounter: options.encounter, party, seed }),
      sim,
    ),
  );
  return summarizeFights(options.encounter, options.party, results);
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
