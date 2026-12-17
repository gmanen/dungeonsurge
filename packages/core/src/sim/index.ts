/**
 * Headless fights: both sides played by the AI. Used by tests and balance
 * checks (GDD 11.1, "simulation and balance bots").
 *
 * - `simulateFight` plays one fight and says what every unit did, how the
 *   party shared the work between its leader and its companions (D21), how
 *   action points were used (D29, `points.ts`) and which setups and payoffs
 *   happened (D28, `payoffs.ts`).
 * - `simulateBatch` plays encounters x parties x seeds and summarises each
 *   pairing: win rate, length, survivors, the leader's part, action points
 *   per role, combos, and averages per unit.
 * - A `MonsterTuning` plays the same fights with the monsters changed, to try
 *   a retune before editing the data (`tuning.ts`).
 *
 * Everything here is computed from the fight's events, so the same numbers
 * can be shown after a fight a person played. The little the events do not
 * say is written down while the fight is played (`FightNotes`).
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { chooseCommand } from "../ai/index.ts";
import { ruleNeeds, type RuleNeed } from "../combat/combos.ts";
import { applyCommand, attackTargets, createCombat } from "../combat/engine.ts";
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
import { comboReport, noSetups, SETUP_BY, type ComboReport, type SetupSplit } from "./payoffs.ts";
import {
  actionPointUse,
  noPoints,
  summarizePoints,
  sumPoints,
  type ActionPointSummary,
  type ActionPointUse,
} from "./points.ts";
import { tuneCombat, tuneSetup, tunes, type MonsterTuning } from "./tuning.ts";

export {
  comboReport,
  noSetups,
  SETUP_BY,
  type ComboReport,
  type PayoffReport,
  type SetupBy,
  type SetupReport,
  type SetupSplit,
} from "./payoffs.ts";
export {
  actionPointUse,
  noPoints,
  pointRates,
  summarizePoints,
  sumPoints,
  type ActionPointSummary,
  type ActionPointUse,
  type PointRates,
} from "./points.ts";
export { tuneCombat, tuneSetup, tunes, type MonsterTuning } from "./tuning.ts";

/** A character's part in its party (D21): the player's own character, or a companion the AI plays. */
export type UnitRole = NonNullable<UnitSpec["role"]>;

/** A fight still going after this many rounds is stopped, unless `maxRounds` says otherwise. */
export const DEFAULT_MAX_ROUNDS = 40;

/**
 * A unit that has given this many commands in one turn has its turn ended
 * for it, unless `maxTurnCommands` says otherwise. A turn of action points
 * holds several commands (walk, strike, walk, skill...), never this many.
 */
export const DEFAULT_MAX_TURN_COMMANDS = 40;

/**
 * What the events of a fight do not say. Whoever plays the fight writes
 * these down, command by command, as `simulateFight` does.
 */
export interface FightNotes {
  /**
   * Who applied the status of each `statusApplied` event, by the event's
   * place in the fight's events: the status's `source` in the state after
   * the command. No entry: not known.
   */
  statusSources: Record<number, UnitId>;
  /**
   * Per unit, the turns it ended although a basic attack was still paid for
   * and had a target in reach (`attackTargets`).
   */
  attacksPassed: Record<UnitId, number>;
  /** Per unit, the turns that were ended for it because it kept giving commands. */
  stalls: Record<UnitId, number>;
}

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
  /** What it did with its action points (D29). */
  actionPoints: ActionPointUse;
  /**
   * For a companion, given the game data: what its rules wait for from the
   * rest of the party (`ruleNeeds`), by skill id. A rule that depends on
   * nobody is left out. Null for anyone else, and without the data.
   */
  ruleNeeds: Record<string, RuleNeed[]> | null;
  downed: boolean;
  /** Round in which it went down, or null if it was still standing at the end. */
  downedInRound: number | null;
  hp: number;
  maxHp: number;
}

/**
 * Action points by part in the fight: the leader, its companions together,
 * the monsters together. Null for a part nobody plays.
 */
export interface RolePoints<T = ActionPointUse> {
  leader: T | null;
  companions: T | null;
  monsters: T | null;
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
  /**
   * Turns the simulator had to end because a unit kept giving commands
   * (`maxTurnCommands`). Anything above 0 is a fault of whoever chose them.
   */
  stalls: number;
  state: CombatState;
  events: CombatEvent[];
  /** What the events do not say, written down while the fight was played. */
  notes: FightNotes;
  /** One report per unit, players first, in id order. */
  units: UnitReport[];
  /** The leader's and the companions' parts, worked out from `units`. */
  party: PartyReport;
  /** Action points by part in the fight, worked out from `units`. */
  actionPoints: RolePoints;
  /** The payoffs that held and the setups companions laid for their leader (D28). */
  combos: ComboReport;
}

export interface SimOptions {
  /** A fight still going after this many rounds is stopped as a draw. Default `DEFAULT_MAX_ROUNDS`. */
  maxRounds?: number;
  /**
   * A unit that has given this many commands in one turn has its turn ended
   * for it, and the fight counts a stall. Default `DEFAULT_MAX_TURN_COMMANDS`.
   */
  maxTurnCommands?: number;
  /** A what-if: the monsters of the setup with a change applied. */
  monsters?: MonsterTuning;
  /** Who picks the commands. Default: the AI, for both sides. */
  choose?: (content: Content, state: CombatState) => Command;
}

/**
 * Plays a whole fight. Throws if the chooser picks a command the engine
 * refuses. A fight always ends: at the round limit, and a turn that goes on
 * for `maxTurnCommands` commands is ended for its unit (a stall).
 */
export function simulateFight(
  content: Content,
  setup: CombatSetup,
  options: SimOptions = {},
): FightResult {
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const maxTurnCommands = Math.max(1, options.maxTurnCommands ?? DEFAULT_MAX_TURN_COMMANDS);
  const choose = options.choose ?? chooseCommand;
  const tuning = tunes(options.monsters) ? options.monsters : undefined;
  const started = createCombat(content, tuning ? tuneSetup(content, setup, tuning) : setup);
  let state = tuning ? tuneCombat(started.state, tuning) : started.state;
  const events = started.events;
  const notes: FightNotes = { statusSources: {}, attacksPassed: {}, stalls: {} };
  const count = (tally: Record<UnitId, number>, unit: UnitId) => {
    tally[unit] = (tally[unit] ?? 0) + 1;
  };
  let commands = 0;
  let stalls = 0;
  // The turn in progress, and the commands its unit has given in it.
  let turn = "";
  let turnCommands = 0;

  while (state.winner === null && state.turn && state.round <= maxRounds) {
    const unit = state.turn.unit;
    const now = `${state.round}:${state.turnIndex}`;
    if (now !== turn) {
      turn = now;
      turnCommands = 0;
    }

    let command: Command;
    if (turnCommands >= maxTurnCommands) {
      // Whoever chooses keeps giving commands that lead nowhere: the turn is over.
      command = { type: "endTurn" };
      count(notes.stalls, unit);
      stalls++;
    } else {
      command = choose(content, state);
      if (command.type === "endTurn" && attackTargets(state).length > 0) {
        count(notes.attacksPassed, unit);
      }
    }
    const result = applyCommand(content, state, command);
    if (!result.ok) {
      throw new Error(`AI chose an illegal command ${JSON.stringify(command)}: ${result.error}`);
    }
    for (const [i, event] of result.events.entries()) {
      if (event.type !== "statusApplied") continue;
      const source = result.state.units[event.unit]?.statuses.find(
        (s) => s.status === event.status,
      )?.source;
      if (source !== undefined) notes.statusSources[events.length + i] = source;
    }
    state = result.state;
    for (const event of result.events) events.push(event);
    commands++;
    turnCommands++;
  }

  const units = fightReport(state, events, content, notes);
  return {
    winner: state.winner ?? "draw",
    timedOut: state.winner === null,
    rounds: Math.min(state.round, maxRounds),
    commands,
    stalls,
    state,
    events,
    notes,
    units,
    party: partyReport(units),
    actionPoints: pointsByRole(units),
    combos: comboReport(content, state, events, notes.statusSources),
  };
}

/**
 * What every unit did, read from a fight's events and the state they led to.
 * With the game data, a unit's reactions that never fired are listed too,
 * with 0, and a companion's rules come with what they wait for from the
 * party. With the notes of whoever played the fight, the attacks a unit
 * passed up and its stalled turns are counted. `simulateFight` reports its
 * fights with both.
 */
export function fightReport(
  state: CombatState,
  events: readonly CombatEvent[],
  content?: Content,
  notes?: FightNotes,
): UnitReport[] {
  const reports = new Map<UnitId, UnitReport>();
  const points = actionPointUse(events, content);
  // The party as `ruleNeeds` reads it: its members in the order they joined the fight.
  const party = Object.values(state.units)
    .filter((u) => u.team === "players")
    .sort((a, b) => a.id.length - b.id.length || (a.id < b.id ? -1 : 1));
  const needsOf = (unit: UnitSpec & { id: UnitId }): Record<string, RuleNeed[]> | null => {
    if (!content || unit.role !== "companion") return null;
    const member = party.findIndex((u) => u.id === unit.id);
    const needs: Record<string, RuleNeed[]> = {};
    for (const skill of unit.loadout) {
      const waitsFor = ruleNeeds(content, party, member, skill);
      if (waitsFor.length > 0) needs[skill] = waitsFor;
    }
    return needs;
  };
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
      actionPoints: {
        ...(points.get(unit.id) ?? noPoints()),
        attacksPassed: notes ? (notes.attacksPassed[unit.id] ?? 0) : null,
        stalls: notes?.stalls[unit.id] ?? 0,
      },
      ruleNeeds: needsOf(unit),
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

/** Action points by part in the fight, from its unit reports. */
export function pointsByRole(units: readonly UnitReport[]): RolePoints {
  const together = (keep: (unit: UnitReport) => boolean): ActionPointUse | null => {
    const part = units.filter(keep);
    return part.length === 0 ? null : sumPoints(part.map((u) => u.actionPoints));
  };
  return {
    leader: together((u) => u.team === "players" && u.role === "leader"),
    companions: together((u) => u.team === "players" && u.role === "companion"),
    monsters: together((u) => u.team === "monsters"),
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
  /** Its action points over all the fights: the totals, and what they come to per turn (D29). */
  actionPoints: ActionPointSummary;
}

/** The payoff of one skill of one unit over the fights of a pairing. Amounts are averages per fight. */
export interface MatchupPayoff {
  unit: UnitId;
  name: string;
  team: TeamId;
  role: UnitRole | null;
  skill: string;
  /** Times per fight the payoff held. */
  times: number;
  /** Of those, the times it held on a status another unit of its side had applied. */
  setUpByAllies: number;
  /** By status it held on, who had last applied it (see `PayoffReport.statuses`). */
  statuses: Record<string, SetupSplit>;
}

/** A companion's rule that sets its leader up (`leaderExploits`) over the fights of a pairing. */
export interface MatchupSetup {
  unit: UnitId;
  name: string;
  skill: string;
  /** Times per fight the rule was used: setups laid. */
  laid: number;
  /** Part of all its uses that a payoff then held on, 0 to 1; null when it was never used. */
  usedShare: number | null;
}

/** A companion's rule that was not used once in all the fights of a pairing (D30). */
export interface IdleRule {
  unit: UnitId;
  name: string;
  skill: string;
  /**
   * What the rule waits for that this party does not bring (`ruleNeeds`): it
   * cannot trigger. Empty: nothing in the party stands in its way, it was
   * simply never used. Null: not known, the fights were reported without the
   * game data.
   */
  unmet: RuleNeed[] | null;
}

/** Setups and payoffs over the fights of a pairing (D28). */
export interface CombosSummary {
  /** Payoffs of the party per fight. */
  payoffs: number;
  /** Of those, the ones that held on a status somebody else in the party had applied. */
  payoffsSetUpByAllies: number;
  /** Every unit and skill whose payoff held at least once, monsters included. */
  byUnit: MatchupPayoff[];
  /** Setups the companions laid for their leader per fight, all their `leaderExploits` rules together. */
  setupsLaid: number;
  /** Part of those setups a payoff then held on, 0 to 1; null when none was laid. */
  setupsUsedShare: number | null;
  /** The same per companion and rule, the rules never used included. */
  setups: MatchupSetup[];
  /** The companions' rules that never fired, with what kept them idle. */
  idleRules: IdleRule[];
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
  /**
   * Turns the simulator had to end because a unit kept giving commands, over
   * all the fights. Above 0, the other numbers of the pairing are not to be trusted.
   */
  stalls: number;
  /** Action points over all the fights, by part: leader, companions, monsters (D29). */
  actionPoints: RolePoints<ActionPointSummary>;
  /** Setups and payoffs (D28). */
  combos: CombosSummary;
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
  /** A what-if: every fight is played with the monsters changed this way. */
  monsters?: MonsterTuning;
}

const seedList = (seeds: number | readonly number[] = 20): number[] =>
  typeof seeds === "number"
    ? Array.from({ length: Math.max(0, Math.floor(seeds)) }, (_, i) => i + 1)
    : [...seeds];

/** Mean of a list, or null when it is empty. */
const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((total, n) => total + n, 0) / values.length;

/** The setups and payoffs of the fights of one pairing, summed up: amounts per fight, shares over all fights. */
function summarizeCombos(
  results: readonly FightResult[],
  units: ReadonlyArray<
    Pick<UnitSummary, "id" | "name" | "team" | "role" | "loadout" | "skillsUsed"> & {
      ruleNeeds: Record<string, RuleNeed[]> | null;
    }
  >,
  per: (total: number) => number,
): CombosSummary {
  const unitOf = new Map(units.map((u) => [u.id, u]));

  const payoffs = new Map<string, MatchupPayoff>();
  for (const result of results) {
    for (const payoff of result.combos.payoffs) {
      const key = `${payoff.unit}|${payoff.skill}`;
      let total = payoffs.get(key);
      if (!total) {
        const unit = unitOf.get(payoff.unit);
        total = {
          unit: payoff.unit,
          name: unit?.name ?? payoff.unit,
          team: unit?.team ?? "players",
          role: unit?.role ?? null,
          skill: payoff.skill,
          times: 0,
          setUpByAllies: 0,
          statuses: {},
        };
        payoffs.set(key, total);
      }
      total.times += payoff.times;
      total.setUpByAllies += payoff.setUpByAllies;
      for (const [status, split] of Object.entries(payoff.statuses)) {
        const into = (total.statuses[status] ??= noSetups());
        for (const by of SETUP_BY) into[by] += split[by];
      }
    }
  }
  const byUnit = [...payoffs.values()].map((p) => ({
    ...p,
    times: per(p.times),
    setUpByAllies: per(p.setUpByAllies),
    statuses: Object.fromEntries(
      Object.entries(p.statuses).map(([status, split]) => [
        status,
        Object.fromEntries(SETUP_BY.map((by) => [by, per(split[by])])) as SetupSplit,
      ]),
    ),
  }));
  const ofParty = byUnit.filter((p) => p.team === "players");

  const laid = new Map<string, { unit: UnitId; skill: string; laid: number; used: number }>();
  for (const result of results) {
    for (const setup of result.combos.setups) {
      const key = `${setup.unit}|${setup.skill}`;
      const total = laid.get(key) ?? { unit: setup.unit, skill: setup.skill, laid: 0, used: 0 };
      total.laid += setup.laid;
      total.used += setup.used;
      laid.set(key, total);
    }
  }
  const allLaid = [...laid.values()].reduce((n, s) => n + s.laid, 0);
  const allUsed = [...laid.values()].reduce((n, s) => n + s.used, 0);

  const idleRules: IdleRule[] = [];
  for (const unit of units) {
    if (unit.role !== "companion") continue;
    for (const skill of unit.loadout) {
      if ((unit.skillsUsed[skill] ?? 0) > 0) continue;
      idleRules.push({
        unit: unit.id,
        name: unit.name,
        skill,
        unmet: unit.ruleNeeds && (unit.ruleNeeds[skill] ?? []).filter((need) => !need.met),
      });
    }
  }

  return {
    payoffs: ofParty.reduce((n, p) => n + p.times, 0),
    payoffsSetUpByAllies: ofParty.reduce((n, p) => n + p.setUpByAllies, 0),
    byUnit,
    setupsLaid: per(allLaid),
    setupsUsedShare: share(allUsed, allLaid),
    setups: [...laid.values()].map((s) => ({
      unit: s.unit,
      name: unitOf.get(s.unit)?.name ?? s.unit,
      skill: s.skill,
      laid: per(s.laid),
      usedShare: share(s.used, s.laid),
    })),
    idleRules,
  };
}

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

  type Tally = Omit<
    UnitSummary,
    "damageShare" | "killShare" | "damageTakenShare" | "actionPoints"
  > & {
    downs: number;
    points: ActionPointUse[];
    ruleNeeds: Record<string, RuleNeed[]> | null;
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
          points: [],
          ruleNeeds: u.ruleNeeds,
        };
        units.set(u.id, s);
      }
      s.points.push(u.actionPoints);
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

  const pointsOf = (pick: (result: FightResult) => ActionPointUse | null) => {
    const uses = results.flatMap((r) => pick(r) ?? []);
    return uses.length === 0 ? null : summarizePoints(uses);
  };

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
    stalls: sum((r) => r.stalls),
    actionPoints: {
      leader: pointsOf((r) => r.actionPoints.leader),
      companions: pointsOf((r) => r.actionPoints.companions),
      monsters: pointsOf((r) => r.actionPoints.monsters),
    },
    combos: summarizeCombos(results, [...units.values()], per),
    units: [...units.values()].map(({ downs: timesDown, points, ruleNeeds: _needs, ...s }) => {
      const side = sides.get(s.team) ?? workOf([]);
      return {
        ...s,
        actionPoints: summarizePoints(points),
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
    monsters?: MonsterTuning;
  },
): MatchupSummary {
  const { id, builds } =
    typeof options.party === "string"
      ? { id: options.party, builds: partyBuilds(content, options.party) }
      : options.party;
  if (builds.length === 0) throw new Error(`the party "${id}" has nobody in it`);
  const sim: SimOptions = {
    ...(options.maxRounds === undefined ? {} : { maxRounds: options.maxRounds }),
    ...(options.monsters === undefined ? {} : { monsters: options.monsters }),
  };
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
          ...(options.monsters === undefined ? {} : { monsters: options.monsters }),
        }),
      );
    }
  }
  return out;
}
