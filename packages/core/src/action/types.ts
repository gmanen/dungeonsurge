/**
 * The action-combat contract (GDD 6.8, "Action combat (A/B prototype)"):
 * the same fight as the turn engine, in real time.
 *
 * - The rules are the turn engine's. An `ActionState` wraps a `CombatState`
 *   (`combat`): units, statuses, terrain, cooldowns and hexes mean what they
 *   mean there, and attacks and skills resolve through the same code
 *   (`weaponStrike`, `useSkill`), so jobs, skills, gear, monsters, setups and
 *   payoffs (D28) are shared with no copy.
 * - What real time adds lives beside it in `bodies`: where a unit stands
 *   between hex centres, its action points refilling, the blow it is winding
 *   up, its dodge.
 * - Time is counted in turns of `rules.action.secondsPerTurn`: a cooldown of 2
 *   turns lasts 2 * secondsPerTurn seconds, a turn's action points come back
 *   over secondsPerTurn, and a unit's "start of turn" (damage over time, mana,
 *   the ground it stands on) comes once every secondsPerTurn, on its own clock.
 * - Units walk freely but one unit stands on a hex at a time: `Unit.position`
 *   is always the hex its body is on, so reach, areas, pushes, guards and
 *   terrain work as they do in turns.
 * - Pure and deterministic like the turn engine (rule 3): the fight advances
 *   only through `stepAction`, one fixed step (`rules.action.tickSeconds`) per
 *   call, with the player's input for that step. Same state and input, same
 *   result. `ActionState` is plain JSON.
 */
import type { CombatEvent, CombatState, UnitId } from "../combat/types.ts";
import type { Hex } from "../hex.ts";

/**
 * A point in the arena, in hex units: the centre of hex (q, r) is at
 * `hexToWorld`, and neighbouring hex centres are 1 apart. Pointy-top layout,
 * the same orientation as the client (y grows downwards on screen).
 */
export interface Vec {
  x: number;
  y: number;
}

/** A blow being wound up: an attack or a skill that lands when `resolvesAt` comes. */
export interface Cast {
  kind: "attack" | "skill";
  /** The skill id, for `kind: "skill"`. */
  skill?: string;
  /**
   * Who it was aimed at, for blows aimed at a unit (attacks, skills that
   * target an enemy or an ally): it follows them, and misses if they got out
   * of reach or were dodging when it lands.
   */
  targetUnit?: UnitId;
  /** The hex aimed at (for ground skills, where it lands whatever happens). */
  target: Hex;
  /** Hexes it would affect if it landed now: what the client paints as a warning. */
  area: Hex[];
  startedAt: number;
  resolvesAt: number;
}

/** What real time adds to a unit. */
export interface Body {
  /** Where the unit stands. Always inside the hex `Unit.position`. */
  pos: Vec;
  /** Direction it looks in, in radians (screen angle). `Unit.facing` is this rounded to a hex direction. */
  angle: number;
  /** Action points held now; they come back one whole point at a time, up to the cap (`apCap`). */
  ap: number;
  /** Progress towards the next action point, 0 to 1 (absent = 0). */
  apCharge?: number;
  /** Seconds until this unit's next "start of turn" (damage over time, mana, the ground under it). */
  nextTurnIn: number;
  /** The blow it is winding up, if any. A unit winding up does not walk. */
  cast: Cast | null;
  /** Until when it is dodging (aimed blows miss it), and where the dodge carries it. */
  dodge: { until: number; from: Vec; to: Vec } | null;
  /** When it can dodge again. */
  dodgeReadyAt: number;
  /**
   * For units the AI plays: what it is busy with, kept between steps so it
   * does not rethink every step. Opaque to the client.
   */
  intent?: unknown;
  /** When the AI may reconsider. */
  thinkAt?: number;
}

/** The player's input for one step. Everything optional: an empty object means "do nothing". */
export interface ActionInput {
  /** Walking direction, any length (normalised by the engine); omitted or zero = stand. */
  move?: Vec;
  /** Where the mouse points, in world units: the leader faces it. */
  aim?: Vec;
  /** Start one of these this step, if allowed. Refused ones come back as `refused` events. */
  act?:
    | { type: "attack"; target: UnitId }
    | { type: "skill"; skill: string; target: Hex }
    | { type: "dodge"; direction?: Vec };
}

export interface ActionState {
  version: 1;
  /** Seconds since the fight began. */
  time: number;
  /** The fight as the turn engine sees it. Its `turn` is null between steps. */
  combat: CombatState;
  bodies: Record<UnitId, Body>;
  /** True while the game is paused by the player. A paused step changes nothing but this. */
  paused?: boolean;
}

/** What real time adds to the turn engine's events. */
export type ActionEvent =
  | CombatEvent
  /** A blow started winding up: the client paints `cast.area` until it lands. */
  | { type: "castStarted"; unit: UnitId; cast: Cast }
  /** It missed: its target got out of reach, dodged, or was gone. `reason` is a sentence. */
  | { type: "whiffed"; unit: UnitId; cast: Cast; reason: string }
  /** It was broken before it landed (the caster was stunned or downed). */
  | { type: "castCancelled"; unit: UnitId; cast: Cast }
  | { type: "dodged"; unit: UnitId; from: Vec; to: Vec }
  /** The player's input was refused. `error` is a sentence for the player. */
  | { type: "refused"; unit: UnitId; error: string };

export interface ActionStep {
  state: ActionState;
  events: ActionEvent[];
}

/**
 * What the AI wants a unit to do (`aiOrder` in ai.ts). The engine carries it
 * out like the player's input: it walks the unit towards `walkTo` (along the
 * shortest way, hex by hex, stopping when blocked) and starts `act` as soon
 * as it is allowed (enough action points, in reach). The engine asks again
 * every `rules.action.aiThinkSeconds`, or sooner when the unit has nothing to do.
 */
export interface AiOrder {
  /** Where to walk; omitted = stand. */
  walkTo?: Hex;
  /** What to do once allowed: started as soon as the engine accepts it. */
  act?: Exclude<ActionInput["act"], undefined>;
  /** Where to look while doing nothing else (world point). */
  faceTo?: Vec;
}
