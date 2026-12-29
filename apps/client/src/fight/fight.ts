/**
 * Runs a fight on the clock, one tick at a time, and remembers what the
 * player asked for in between. Where the fight comes from is the `Source`'s
 * business: one fight on its own, or the one going on in a dungeon run.
 */
import type { Content } from "@dungeonsurge/content";
import {
  autoInput,
  createCombat,
  createRng,
  encounterSetup,
  moveOf,
  stepCombat,
  type CombatEvent,
  type CombatInput,
  type CombatState,
} from "@dungeonsurge/core";
import type { RunSession } from "../run/session.ts";
import type { FightChoice } from "../setup/model.ts";

export interface Source {
  readonly state: CombatState;
  readonly over: boolean;
  /** One tick. `null`: the game plays the player's character. */
  step(input: CombatInput | null): readonly CombatEvent[];
}

/** One fight on its own. */
export function encounterFight(content: Content, choice: FightChoice): Source {
  let state = createCombat(content, encounterSetup(content, choice));
  const rng = createRng(choice.seed + 1);
  return {
    get state() {
      return state;
    },
    get over() {
      return state.winner !== null;
    },
    step(input) {
      const step = stepCombat(content, state, input ?? autoInput(content, state, rng));
      state = step.state;
      return step.events;
    },
  };
}

/** The fight going on in a run. When it is over it stays as it last was. */
export function runFight(session: RunSession): Source {
  let last = session.state.fight?.combat;
  if (!last) throw new Error("no fight is going on");
  return {
    get state() {
      last = session.state.fight?.combat ?? last;
      return last as CombatState;
    },
    get over() {
      return session.state.fight === null;
    },
    step(input) {
      const step = session.step(input ? { fight: input } : {}, { autoLeader: input === null });
      const events = step.events.flatMap((e) => (e.type === "fight" ? e.events : []));
      // The run lets go of a fight with its last tick: whoever fell in that one lies there as well, and no blow is
      // on its way any more.
      if (!session.state.fight && last) {
        const { units } = last;
        const fell = events.flatMap((e) => (e.type === "downed" ? (units[e.unit] ?? []) : []));
        const lying = fell.map((unit) => [unit.id, { ...unit, hp: 0, downed: true }]);
        const still = Object.entries(last.bodies).map(([id, body]) => [
          id,
          { ...body, move: null },
        ]);
        if (fell.length > 0)
          last = {
            ...last,
            units: { ...units, ...Object.fromEntries(lying) },
            bodies: Object.fromEntries(still),
          };
      }
      return events;
    },
  };
}

/** What is held now; presses go through `press`. */
export type Held = Pick<CombatInput, "move" | "aim" | "attack">;

export interface Fight {
  readonly state: CombatState;
  /** The state one tick before, to draw in between. */
  readonly previous: CombatState;
  /** How far between the two the clock is, 0 to 1. */
  readonly blend: number;
  /** Everything that has happened. */
  readonly events: readonly CombatEvent[];
  readonly over: boolean;
  paused: boolean;
  /** The game plays the player's character (tests, and watching). */
  auto: boolean;
  /** "attack": a tap of the button, however short. "special": what the weapon does by itself. */
  press(what: { skill: string } | "dodge" | "attack" | "special"): void;
  /** Moves the clock on; returns what happened. */
  advance(seconds: number, held: Held): CombatEvent[];
  /** Plays ticks at once, whatever the clock says: the same input held, or the game playing. */
  steps(ticks: number, input?: CombatInput): CombatEvent[];
}

/** A page that was away does not have to catch up. */
const LONGEST = 0.1;
/** Everything stands still this long when the player lands a heavy blow, or parries one. */
const HIT_STOP = 0.055;

export function startFight(content: Content, source: Source, auto = false): Fight {
  let previous = source.state;
  const events: CombatEvent[] = [];
  const tick = content.combat.tickSeconds;
  let clock = 0;
  let frozen = 0;
  let skill: string | null = null;
  let dodge = false;
  let attack = false;
  let special = false;

  function step(input: CombatInput | null): readonly CombatEvent[] {
    previous = source.state;
    const happened = source.step(input);
    events.push(...happened);
    for (const e of happened) {
      if (e.type === "parried" && source.state.units[e.unit]?.role === "leader") frozen = HIT_STOP;
      if (e.type !== "moveStruck" || e.hit.length === 0) continue;
      const unit = source.state.units[e.unit];
      if (unit?.role === "leader" && moveOf(content, unit, e.move).heavy) frozen = HIT_STOP;
    }
    return happened;
  }

  const fight: Fight = {
    get state() {
      return source.state;
    },
    get previous() {
      return previous;
    },
    get blend() {
      return Math.min(1, clock / tick);
    },
    events,
    get over() {
      return source.over;
    },
    paused: false,
    auto,
    press(what) {
      if (what === "dodge") dodge = true;
      else if (what === "attack") attack = true;
      else if (what === "special") special = true;
      else skill = what.skill;
    },
    advance(seconds, held) {
      if (fight.paused || source.over) return [];
      let left = Math.min(seconds, LONGEST);
      const wait = Math.min(frozen, left);
      frozen -= wait;
      left -= wait;
      clock += left;
      const out: CombatEvent[] = [];
      while (clock >= tick && !source.over) {
        clock -= tick;
        const input = {
          ...held,
          ...(skill ? { skill } : {}),
          ...(dodge ? { dodge } : {}),
          ...(attack ? { attack } : {}),
          ...(special ? { special } : {}),
        };
        skill = null;
        dodge = attack = special = false;
        out.push(...step(fight.auto ? null : input));
      }
      return out;
    },
    steps(ticks, input) {
      const out: CombatEvent[] = [];
      const { skill: _pressed, dodge: _dodged, special: _special, ...held } = input ?? {};
      for (let i = 0; i < ticks && !source.over; i++)
        out.push(...step(input ? (i === 0 ? input : held) : null));
      return out;
    },
  };
  return fight;
}
