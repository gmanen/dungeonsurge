/**
 * The combat contract: everything the client, the AI and simulations may rely on.
 *
 * - `CombatState` is plain JSON: it can be saved, sent to a server and replayed.
 * - The fight advances only through `applyCommand(content, state, command)`,
 *   which returns a NEW state plus the `CombatEvent`s that happened.
 * - Everything random comes from `state.rngState`, so the same state and
 *   command always give the same result.
 */
import type { Attack, OnHitEffect, StatusFlag } from "@dungeonsurge/content";
import type { Hex } from "../hex.ts";

export type UnitId = string;
export type TeamId = "players" | "monsters";

/**
 * A fight-ready unit before it is placed in a fight. Characters get theirs
 * from a build (`buildUnitSpec`), monsters from data (`monsterUnitSpec`).
 * The engine never looks at jobs or gear: everything they do is already in here.
 */
export interface UnitSpec {
  name: string;
  kind: "character" | "monster";
  /** Preset id or monster id this unit was made from. */
  sourceId: string;
  level: number;
  /** Final stats keyed by stat id; every stat in stats.json is present. */
  stats: Record<string, number>;
  armor: number;
  /** Basic attack, set by the weapon (or the monster's data). */
  attack: Attack;
  /** Level of every learned or granted skill, keyed by skill id. Includes the base of an evolved skill. */
  skills: Record<string, number>;
  /** Active skills usable in this fight (D20). Passives and reactions are always on when learned. */
  loadout: string[];
  /** On-hit effects from gear affixes, applied by basic attacks and weapon skills. */
  onHit: OnHitEffect[];
  /** AI profile id, for units the AI controls. */
  ai?: string;
  /**
   * Action points per turn before statuses (D29). Absent:
   * `rules.combat.actionPoints.perTurn`. Monsters set their own in the data.
   */
  actionPoints?: number;
  /**
   * Characters only (D21). "leader": the player's own character, the one unit
   * the player controls; the fight is lost when every leader is down (D25).
   * "companion": played by the AI on its rules (D23). Absent on monsters, and
   * on characters made without a role, which the player controls as before.
   */
  role?: "leader" | "companion";
  tags: string[];
}

export interface StatusInstance {
  /** Status id from statuses.json. */
  status: string;
  /**
   * Counts down at the END of each of the bearer's turns; removed at 0. A
   * status gained during the bearer's own turn does not count that turn.
   */
  turnsLeft: number;
  /** How strong it is; what that means is set per status in statuses.json (HP per turn, hexes, a share...). */
  potency: number;
  /** Who applied it. A taunted unit must aim at this unit. */
  source?: UnitId;
  /** Weapon hits left, for statuses that are used up by striking (a coated blade). */
  charges?: number;
  /**
   * The status's yes-or-no rules (root, stun, taunt, hidden), copied from
   * statuses.json when it is applied so that questions like "who can be
   * targeted" need only the state.
   */
  flags?: StatusFlag[];
}

export interface TerrainInstance {
  /** Terrain id from terrains.json. */
  terrain: string;
  /** Counts down at the start of each round; removed at 0. */
  turnsLeft: number;
  /** How strong it is; what that means is set per terrain in terrains.json (damage per trigger...). */
  potency: number;
  source?: UnitId;
  /** Movement spent to step onto this hex when it is not 1, copied from terrains.json. */
  moveCost?: number;
}

/** A unit in a fight. */
export interface Unit extends UnitSpec {
  /** The basic attack, with its cost in action points settled (D29). */
  attack: Attack & { ap: number };
  /** Action points per turn before statuses, settled when the fight starts (D29). */
  actionPoints: number;
  id: UnitId;
  team: TeamId;
  position: Hex;
  /** Index into HEX_DIRECTIONS: where the unit looks. Set by moving and attacking. */
  facing: number;
  maxHp: number;
  hp: number;
  maxMana: number;
  mana: number;
  /** Hexes per turn before statuses. */
  movement: number;
  /** Own turns left before each skill can be used again. Absent or 0 = ready. */
  cooldowns: Record<string, number>;
  statuses: StatusInstance[];
  /** Job resources such as momentum or devotion. */
  resources: Record<string, number>;
  /** Out of the fight. Downed units stay in `units` (injuries, D16) but occupy no hex. */
  downed: boolean;
}

export interface Arena {
  /** The arena is every hex within this distance of (0, 0). */
  radius: number;
  /** Hex keys ("q,r") of impassable hexes. They also block line of sight. */
  blocked: string[];
  /** Temporary terrain by hex key. */
  terrain: Record<string, TerrainInstance>;
}

export interface TurnState {
  unit: UnitId;
  movementLeft: number;
  /**
   * Action points left this turn (D29). Basic attacks and skills spend them;
   * moving does not. What is left when the turn ends is lost.
   */
  actionPoints: number;
}

export interface CombatState {
  version: 1;
  /** State of the seeded generator. Restored with createRng({ state }). */
  rngState: number;
  round: number;
  arena: Arena;
  units: Record<UnitId, Unit>;
  /** Turn order of the current round. */
  order: UnitId[];
  /** Index into `order` of the unit whose turn it is. */
  turnIndex: number;
  /** The turn in progress; null once the fight is over. */
  turn: TurnState | null;
  winner: TeamId | "draw" | null;
  /**
   * The enemy a leader last aimed an attack or a skill at. Companions with
   * nothing better to do attack it (GDD 6.2). It may be downed by now.
   */
  focus?: UnitId;
}

export interface CombatSetup {
  seed: number;
  arenaRadius: number;
  blocked: Hex[];
  /**
   * `hp`: what the unit starts the fight with, when it is not its max HP (a
   * dungeon run carries wounds from one fight to the next, M2). Clamped to
   * 1..max HP.
   */
  units: Array<{ spec: UnitSpec; team: TeamId; position: Hex; hp?: number }>;
}

/** What the unit whose turn it is can be told to do. */
export type Command =
  /** Walk to a reachable hex along the shortest path. */
  | { type: "move"; to: Hex }
  /** Basic attack with the equipped weapon. Costs the weapon's action points (`attackCost`). */
  | { type: "attack"; target: UnitId }
  /** Use an active skill on a hex (the unit's own hex for self-targeted skills). Costs the skill's action points. */
  | { type: "skill"; skill: string; target: Hex }
  | { type: "endTurn" };

/** What happened, in order. The client animates these; logs and tests read them. */
export type CombatEvent =
  | { type: "roundStarted"; round: number; order: UnitId[] }
  /** `actionPoints` is what the unit has to spend this turn (0 when it is stunned). */
  | { type: "turnStarted"; unit: UnitId; actionPoints: number }
  | { type: "turnEnded"; unit: UnitId }
  /**
   * `path` starts at the hex the unit left and ends where it stands now. A
   * walk that sets something off on the way (burning ground, a trap) is
   * reported as several of these, with what happened in between.
   */
  | { type: "moved"; unit: UnitId; path: Hex[] }
  | { type: "attacked"; unit: UnitId; target: UnitId; hit: boolean; crit: boolean }
  | { type: "skillUsed"; unit: UnitId; skill: string; target: Hex; area: Hex[] }
  | {
      type: "damaged";
      unit: UnitId;
      amount: number;
      hpAfter: number;
      /** "physical" (reduced by armor), "magic" or "pure". */
      kind: string;
      source?: UnitId;
    }
  | { type: "healed"; unit: UnitId; amount: number; hpAfter: number; source?: UnitId }
  | { type: "manaChanged"; unit: UnitId; mana: number }
  /**
   * The unit whose turn it is spent action points, got some back or lost
   * some to a status; `actionPoints` is what it has left.
   */
  | { type: "actionPointsChanged"; unit: UnitId; actionPoints: number }
  /**
   * A payoff held (D28): `unit` used `skill` while `on` (its target, or
   * itself) carried `statuses`, the setup the skill pays off on.
   */
  | { type: "paidOff"; unit: UnitId; skill: string; on: UnitId; statuses: string[] }
  | {
      type: "statusApplied";
      unit: UnitId;
      status: string;
      turns: number;
      potency: number;
      charges?: number;
    }
  /** A status used one of its charges (a coated blade hit); `charges` is what is left. */
  | { type: "statusChargeUsed"; unit: UnitId; status: string; charges: number }
  /** The status is gone: it ran out, was used up or was broken (a hidden unit found). */
  | { type: "statusExpired"; unit: UnitId; status: string }
  | { type: "resourceChanged"; unit: UnitId; resource: string; value: number }
  /** `terrain` is null when the hex returns to normal. */
  | { type: "terrainChanged"; hex: Hex; terrain: string | null }
  | { type: "pushed"; unit: UnitId; from: Hex; to: Hex }
  /**
   * A reaction skill fired (a shield block, a guard...). `protects` names the
   * ally it was for when that is not the unit itself (a companion stepping in
   * front of its leader).
   */
  | { type: "reacted"; unit: UnitId; skill: string; protects?: UnitId }
  | { type: "downed"; unit: UnitId }
  | { type: "combatEnded"; winner: TeamId | "draw" };

export type CommandResult =
  | { ok: true; state: CombatState; events: CombatEvent[] }
  /** The command was illegal; nothing changed. `error` says why, for the player. */
  | { ok: false; error: string };
