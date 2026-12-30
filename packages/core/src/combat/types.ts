/**
 * The combat contract: everything the client, runs and simulations may rely on.
 *
 * Everybody moves freely over the floor; the player's character answers at
 * once and the others act seldom, so the fight stays readable ("Openings").
 *
 * - `CombatState` is plain JSON and advances only through `stepCombat`, which
 *   returns a NEW state plus the `CombatEvent`s that happened.
 * - Everything random comes from `state.rngState`: the same state and inputs
 *   always give the same fight.
 * - Places are world points (space.ts), times are seconds, distances hexes.
 */
import type {
  Boss,
  CompanionLine,
  Manner,
  OnHitEffect,
  Passive,
  StatusFlag,
} from "@dungeonsurge/content";
import type { HexKey } from "../grid.ts";
import type { Vec } from "../space.ts";

export type UnitId = string;
export type TeamId = "players" | "monsters";

/**
 * A fight-ready unit before it is placed in a fight. Characters get theirs
 * from a build (`buildUnitSpec`), monsters from data (`monsterUnitSpec`).
 * The engine never looks at jobs or gear: everything they do is already here.
 */
export interface UnitSpec {
  name: string;
  kind: "character" | "monster";
  /** Preset id or monster id this unit was made from. */
  sourceId: string;
  level: number;
  /** Final stats keyed by stat id; every stat in stats.json is present. */
  stats: Record<string, number>;
  maxHp: number;
  armor: number;
  /** Hexes a second. */
  speed: number;
  /** The weapon (or the claws): its damage, the stat behind it, and reach on top of its moves'. */
  attack: { damage: number; stat: string; reach: number };
  /** The player's character: its blows, one after the other. Moves in combat.json. */
  chain: string[];
  /** The player's character: what its weapon does when the button is held, and its own trick. Moves in combat.json. */
  heavy?: string;
  special?: string;
  /** Everybody else's single blow. */
  strike: string;
  /** Level of every learned or granted skill, keyed by skill id. Includes the base of an evolved skill. */
  skills: Record<string, number>;
  /** Active skills usable in this fight (D20). */
  loadout: string[];
  /** What its passive skills do. */
  passives: Passive[];
  /** On-hit effects from gear affixes, applied by weapon hits. */
  onHit: OnHitEffect[];
  /** Monsters it can call to its side in a fight (`calls`), ready to come, by monster id. */
  brood?: Record<string, UnitSpec>;
  /**
   * Characters only (D21). "leader": the player's own character; the fight is
   * lost when it goes down (D25). "companion": plays by itself.
   */
  role?: "leader" | "companion";
  /** The one the dungeon leads up to (monsters.json): for the display alone. */
  boss?: Boss;
  /** Monsters: their family (families.json), and how it fights in a dungeon of this level. */
  family?: string;
  manner?: Manner;
  tags: string[];
}

export interface StatusInstance {
  /** Status id from statuses.json. */
  status: string;
  secondsLeft: number;
  /** How strong it is; what that means is set per status in statuses.json. */
  potency: number;
  /** Who applied it. A taunted unit goes for this one. */
  source?: UnitId;
  /** Weapon hits left, for statuses that are used up by striking (a coated blade). */
  charges?: number;
  /** The status's yes-or-no rules, copied from statuses.json. */
  flags?: StatusFlag[];
}

/** A unit in a fight. */
export interface Unit extends UnitSpec {
  id: UnitId;
  team: TeamId;
  hp: number;
  statuses: StatusInstance[];
  /** Out of the fight. Downed units stay in `units` (injuries, D16). */
  downed: boolean;
}

/** Where a fight takes place. Whatever is not floor is wall: it stops bodies, shots and sight. */
export interface Arena {
  floor: HexKey[];
}

/** Ground set on fire, frozen...: enemies of `team` who stand on it get its status. */
export interface Ground {
  /** Id in terrains.json. */
  ground: string;
  at: Vec;
  radius: number;
  until: number;
  potency: number;
  team: TeamId;
  source: UnitId;
}

/** What keeps falling on a place after the one who called it is free again (`repeats`). */
export interface Falling {
  by: UnitId;
  move: string;
  at: Vec;
  left: number;
  nextAt: number;
}

/** A move in progress. */
export interface MoveState {
  /** Id of a skill, or of a plain attack in combat.json. See `moveOf`. */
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
  /** A spell that falls on several places: where the others are, from `at`. */
  around?: Vec[];
  /** Whom a rush has struck so far. */
  hit?: UnitId[];
  /** Blows taken during a long spell. */
  setbacks?: number;
  /** The moves that still follow it by themselves. */
  then?: string[];
  /** A companion joining in with the player strikes this many times as hard. */
  force?: number;
}

/** What a companion has made up its mind to do. */
export interface Plan {
  kind:
    | "fight"
    | "support"
    | "cover"
    | "shelter"
    | "regroup"
    | "evade"
    | "help"
    | "cast"
    /** Keep up with the player's character, who has gone far. */
    | "follow"
    /** Badly hurt: back to the player's character, away from whoever is after it. */
    | "withdraw";
  /** Whom it is about: the enemy fought, or the ally covered, helped or sheltered behind. */
  on: UnitId;
  /** The enemy it strikes when it can. */
  foe?: UnitId;
  /** Where it wants to stand, or where a long spell should fall. */
  spot?: Vec;
  /** The skill it is for ("shelter", "help", "cast"). */
  skill?: string;
}

/** A single blow a companion has promised, before going back to its plan. */
export interface Order {
  kind: "answer" | "opening";
  move: string;
  target: UnitId;
  /** Not before, and forgotten after. */
  from: number;
  until: number;
  /** Joining in with a plain blow: this many times as hard. */
  force?: number;
}

export interface Body {
  pos: Vec;
  /** Where it looks, in radians. */
  angle: number;
  /** How it is walking now, in hexes a second (for the walk animation). */
  walking: Vec;
  /** Being knocked back: this fast, until then. */
  push: { x: number; y: number; until: number } | null;
  move: MoveState | null;
  /** The moves that follow the one that is over, as soon as it is their turn, and until when they may. */
  next: { moves: string[]; target: UnitId; until: number } | null;
  /** Up out of reach since then: nothing strikes it, and `pos` is its shadow. It comes down with the move `lands`. */
  aloft: { since: number; until: number; lands: string; called: UnitId[] } | null;
  /** Monsters that get up again: a heap on the floor since then, until it is time. Broken, it is gone for good. */
  fallen: { since: number; until: number } | null;
  /** It got up once already. */
  rose: boolean;
  /** Monsters: getting out of reach after a blow, until then; and running for it, once in a fight. */
  backUntil: number;
  flight: { until: number } | null;
  staggerUntil: number;
  dodge: { x: number; y: number; until: number } | null;
  dodgeReadyAt: number;
  /** When each skill with a cooldown can be used again. */
  ready: Record<string, number>;
  /** When a passive block works again. */
  blockAt: number;
  /** When the next plain attack may start (companions and monsters). */
  nextAt: number;
  thinkAt: number;
  /** The enemy it is after. */
  target: UnitId | null;
  /** Player's character: how far into the chain of blows it is, and the skill it pressed early. */
  chain: number;
  chainUntil: number;
  /** Player's character: the attack button, while it is down (`used`: something came of it already), and a press let go that waits for its turn. */
  press: { at: number; used: boolean } | null;
  pressed: { lasted: number; until: number } | null;
  buffer: { skill: string; aim: Vec; until: number } | null;
  /** Companions. */
  plan: Plan | null;
  order: Order | null;
  /** When it last followed up on something the player did. */
  answeredAt: number;
  /** When a companion last set an enemy up for the player: they take turns. */
  openedAt: number;
  /** When it last said each kind of line. */
  said: Record<string, number>;
  /** Lines of its long spell spoken so far. */
  chanted: number;
  /** When each of the monsters' moves last fell on it, struck or dodged (see turns.ts). */
  blows: Record<string, number>;
  /** Monsters: whom it is angry at, and how readily it is drawn to spellcasters (0 to 1). */
  anger: { at: UnitId; until: number } | null;
  temper: number;
}

/** A companion has opened an enemy for the player: `skill` pays off on it and is ready. */
export interface Opening {
  by: UnitId;
  on: UnitId;
  skill: string;
  status: string;
  until: number;
}

/** Monsters still to come. */
export interface Wave {
  when: WaveCue<UnitId>;
  units: Array<{ unit: Unit; at: Vec }>;
}

/** When a wave comes: once so few monsters are left, or once one of them is down to a share of its health. */
export type WaveCue<Who> = { standing: number } | { hurt: number; who: Who };

/** How monsters' blows on a party differ from combat.json (difficulties.json): so many more at once, and the time between them, as a share. */
export interface Pressure {
  more: number;
  apart: number;
}

export interface CombatState {
  version: 2;
  /** State of the seeded generator. */
  rngState: number;
  /** Seconds since the fight began. */
  time: number;
  arena: Arena;
  units: Record<UnitId, Unit>;
  bodies: Record<UnitId, Body>;
  grounds: Ground[];
  falling: Falling[];
  /** Waves still to come, first first. */
  reserve: Wave[];
  opening: Opening | null;
  answerReadyAt: number;
  /** When all of them may join in at once again. */
  togetherReadyAt: number;
  openingReadyAt: number;
  /** When somebody may speak again. */
  talkAt: number;
  /** When statuses that hurt next do. */
  dotAt: number;
  winner: TeamId | null;
  pressure: Pressure;
}

/** A unit entering a fight. `hp`: when it is not at full health (wounds carry over in a run). */
export interface Placement {
  spec: UnitSpec;
  team: TeamId;
  at: Vec;
  hp?: number;
}

export interface CombatSetup {
  seed: number;
  floor: HexKey[];
  units: Placement[];
  waves?: WavePlacement[];
  /** Without: as combat.json says. */
  pressure?: Pressure | undefined;
}

/** `who`: which of the monsters that come in with it, counted from 0. */
export interface WavePlacement {
  when: WaveCue<number>;
  units: Placement[];
}

/** What the player holds and presses during a step. Directions and places are in world units. */
export interface CombatInput {
  move?: Vec;
  aim?: Vec;
  /** The attack button is down: let go soon it is a basic attack, held (`player.hold`) a heavy one. */
  attack?: boolean;
  /** The weapon's special attack, pressed. */
  special?: boolean;
  skill?: string;
  dodge?: boolean;
}

/** What happened, in order. The client animates these; logs and tests read them. */
export type CombatEvent =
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
  | { type: "statusApplied"; unit: UnitId; status: string; seconds: number; potency: number }
  /** The status is gone: it ran out, was used up, taken away or broken. */
  | { type: "statusExpired"; unit: UnitId; status: string }
  /** A payoff held (D28): `unit` used `skill` on somebody who had `statuses`. */
  | {
      type: "paidOff";
      unit: UnitId;
      skill: string;
      on: UnitId;
      statuses: string[];
      /** Who had laid them, other than `unit`. */
      with?: UnitId[];
    }
  | { type: "groundLaid"; ground: string; at: Vec; radius: number }
  | { type: "downed"; unit: UnitId }
  /** Struck down for the first time, it is a heap that will get up again, and it did. */
  | { type: "fellApart"; unit: UnitId }
  | { type: "roseAgain"; unit: UnitId }
  /** One of theirs fell, or whoever led them: these run for it. */
  | { type: "routed"; units: UnitId[] }
  | { type: "combatEnded"; winner: TeamId }
  /** `by`: who called them. */
  | { type: "waveArrived"; units: UnitId[]; by?: UnitId }
  | { type: "moveStarted"; unit: UnitId; move: string; seconds: number; target?: UnitId; at?: Vec }
  /** The move landed (or fell short, with nobody in `hit`). */
  /** What a move called down falls again on the same place (`repeats`). */
  | { type: "fell"; unit: UnitId; move: string; hit: UnitId[]; at: Vec }
  /** A blow or a shot of `source` came to nothing: `unit` was ready for it. */
  | { type: "parried"; unit: UnitId; source: UnitId }
  | {
      type: "moveStruck";
      unit: UnitId;
      move: string;
      hit: UnitId[];
      at?: Vec;
      /** Where else it fell, for one that falls on several places. */
      also?: Vec[];
    }
  /** Up out of reach, and down again. */
  | { type: "climbed"; unit: UnitId }
  | { type: "cameDown"; unit: UnitId }
  /** The move was given up or knocked away before it landed. */
  | { type: "moveStopped"; unit: UnitId; move: string }
  /** A long spell was set back by a blow. */
  | { type: "setBack"; unit: UnitId; move: string }
  | { type: "dodged"; unit: UnitId }
  /** A blow passed through somebody dodging. */
  | { type: "evaded"; unit: UnitId; source: UnitId }
  /** A blow on `unit` came through `by`'s shield, or landed on it. */
  | { type: "shielded"; unit: UnitId; by: UnitId }
  /** A companion follows up on a status the player laid, or without one on a heavy or special attack. */
  | { type: "answered"; unit: UnitId; target: UnitId; move: string; status?: string }
  /** A companion opened an enemy: the player's `skill` is ready and pays off on it. */
  | { type: "opened"; unit: UnitId; target: UnitId; skill: string; status: string }
  /** A companion's line. */
  | { type: "said"; unit: UnitId; kind: CompanionLine; text: string }
  /** The player asked for something that cannot be done now; `reason` is a sentence. */
  | { type: "refused"; unit: UnitId; skill: string; reason: string };
