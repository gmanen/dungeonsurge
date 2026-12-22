/**
 * The fully action fight ("Openings"). Everybody moves freely; the player's
 * character answers at once and the others act seldom, so the fight stays
 * readable. The numbers are in `brawl.json`.
 *
 * - `BrawlState` is plain JSON and advances only through `stepBrawl`.
 * - It wraps a `CombatState` (health, statuses, who is down), so whatever
 *   shows a fight can show this one. There, `position` follows the body and a
 *   status's `turnsLeft` counts seconds.
 */
import type { BrawlLine } from "@dungeonsurge/content";
import type { Vec } from "../action/types.ts";
import type { CombatEvent, CombatState, Unit, UnitId } from "../combat/types.ts";

/** A move in progress. */
export interface BrawlMoveState {
  /** Id in `brawl.moves`. */
  id: string;
  startedAt: number;
  /** When it strikes (or struck), and when its user is free again. */
  hitsAt: number;
  endsAt: number;
  struck: boolean;
  /** The one it is meant for, when it has one. */
  target?: UnitId;
  /** Where a spell falls, or where a rush ends. */
  at?: Vec;
  /** Whom a rush has struck so far. */
  hit?: UnitId[];
  /** Blows taken during a long spell. */
  setbacks?: number;
}

/** What a companion has made up its mind to do. */
export interface BrawlPlan {
  kind: "fight" | "support" | "cover" | "shelter" | "regroup" | "evade" | "heal" | "big";
  /** Whom it is about: the enemy fought, or the ally covered, healed or sheltered behind. */
  on: UnitId;
  /** The enemy it strikes when it can. */
  foe?: UnitId;
  /** Where it wants to stand. */
  spot?: Vec;
}

/** A single blow a companion has promised, before going back to its plan. */
export interface BrawlOrder {
  kind: "answer" | "opening";
  move: string;
  target: UnitId;
  /** Not before, and forgotten after. */
  from: number;
  until: number;
}

export interface BrawlBody {
  pos: Vec;
  /** Where it looks, in radians. */
  angle: number;
  /** How it is walking now, in hexes a second (for the walk animation). */
  walking: Vec;
  /** Being knocked back: this fast, until then. */
  push: { x: number; y: number; until: number } | null;
  move: BrawlMoveState | null;
  staggerUntil: number;
  dodge: { x: number; y: number; until: number } | null;
  dodgeReadyAt: number;
  /** When each move with a cooldown can be used again. */
  ready: Record<string, number>;
  /** When the next plain attack may start (companions and monsters). */
  nextAt: number;
  thinkAt: number;
  /** The enemy it is after. */
  target: UnitId | null;
  /** Player's character: how far into the chain of blows it is, and the skill it pressed early. */
  chain: number;
  chainUntil: number;
  buffer: { skill: string; aim: Vec; until: number } | null;
  /** Companions. */
  plan: BrawlPlan | null;
  order: BrawlOrder | null;
  /** When it last said each kind of line. */
  said: Record<string, number>;
  /** Monsters: whom it is angry at, and how readily it is drawn to spellcasters (0 to 1). */
  anger: { at: UnitId; until: number } | null;
  temper: number;
}

/** A companion has opened an enemy for the player: `skill` pays off on it and is ready. */
export interface BrawlOpening {
  by: UnitId;
  on: UnitId;
  skill: string;
  status: string;
  until: number;
}

export interface BrawlState {
  version: 1;
  fight: string;
  /** Seconds since the fight began. */
  time: number;
  combat: CombatState;
  bodies: Record<UnitId, BrawlBody>;
  /** Waves still to come, first first. */
  reserve: Unit[][];
  opening: BrawlOpening | null;
  answerReadyAt: number;
  openingReadyAt: number;
  /** When somebody may speak again. */
  talkAt: number;
  dotAt: number;
}

/** What the player holds and presses during a step. Directions and places are in world units. */
export interface BrawlInput {
  move?: Vec;
  aim?: Vec;
  /** The attack button is held. */
  attack?: boolean;
  skill?: string;
  dodge?: boolean;
}

export type BrawlEvent =
  | CombatEvent
  | { type: "waveArrived"; units: UnitId[] }
  | { type: "moveStarted"; unit: UnitId; move: string; seconds: number; target?: UnitId; at?: Vec }
  /** The move landed (or fell short, with nobody in `hit`). */
  | { type: "moveStruck"; unit: UnitId; move: string; hit: UnitId[]; at?: Vec }
  /** The move was given up or knocked away before it landed. */
  | { type: "moveStopped"; unit: UnitId; move: string }
  /** A long spell was set back by a blow. */
  | { type: "setBack"; unit: UnitId; move: string }
  | { type: "dodged"; unit: UnitId }
  /** A blow passed through somebody dodging. */
  | { type: "evaded"; unit: UnitId; source: UnitId }
  /** A blow on `unit` came through `by`'s shield, or landed on it. */
  | { type: "shielded"; unit: UnitId; by: UnitId }
  /** A companion follows up on something the player did. */
  | { type: "answered"; unit: UnitId; target: UnitId; move: string; status: string }
  /** A companion opened an enemy: the player's `skill` is ready and pays off on it. */
  | { type: "opened"; unit: UnitId; target: UnitId; skill: string; status: string }
  /** `kind`: a companion's line, or "ask", "chant", "release", "broken", "setup", "payoff". */
  | { type: "said"; unit: UnitId; kind: BrawlLine | BrawlTalk; text: string }
  /** The player asked for something that cannot be done now; `reason` is a sentence. */
  | { type: "refused"; unit: UnitId; skill: string; reason: string };

export type BrawlTalk = "ask" | "chant" | "release" | "broken" | "setup" | "payoff";
