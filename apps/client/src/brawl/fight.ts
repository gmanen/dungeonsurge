/** Runs an action fight on the clock, one tick at a time, and remembers what is being asked. */
import { indexContent, type Content } from "@dungeonsurge/content";
import {
  autoBrawlInput,
  brawlMove,
  createBrawl,
  createRng,
  stepBrawl,
  type BrawlEvent,
  type BrawlInput,
  type BrawlState,
} from "@dungeonsurge/core";

export interface BrawlChoice {
  fight: string;
  /** Preset ids. */
  companions: string[];
  seed: number;
}

/** What is held now; presses go through `press`. */
export type Held = Pick<BrawlInput, "move" | "aim" | "attack">;

export interface BrawlRun {
  readonly choice: BrawlChoice;
  readonly state: BrawlState;
  /** The state one tick before, to draw in between. */
  readonly previous: BrawlState;
  /** How far between the two the clock is, 0 to 1. */
  readonly blend: number;
  readonly events: readonly BrawlEvent[];
  readonly over: boolean;
  paused: boolean;
  /** The game plays the player's character (tests, and watching). */
  auto: boolean;
  press(what: { skill: string } | "dodge"): void;
  /** Moves the clock on; returns what happened. */
  advance(seconds: number, held: Held): BrawlEvent[];
  /** Plays ticks at once, whatever the clock says. */
  steps(ticks: number, input?: BrawlInput): BrawlEvent[];
}

/** A page that was away does not have to catch up. */
const LONGEST = 0.1;
/** Everything stands still this long when the player lands a heavy blow. */
const HIT_STOP = 0.055;

export function startBrawl(content: Content, choice: BrawlChoice): BrawlRun {
  const { presets } = indexContent(content);
  const fight = content.brawl.fights.find((f) => f.id === choice.fight);
  const build = (id: string) => {
    const found = presets.get(id);
    if (!found) throw new Error(`There is no character "${id}".`);
    return found;
  };
  if (!fight) throw new Error(`There is no fight "${choice.fight}".`);
  let state = createBrawl(content, {
    fight: fight.id,
    leader: build(fight.leader),
    companions: choice.companions.map(build),
    seed: choice.seed,
  });
  let previous = state;
  const events: BrawlEvent[] = [];
  const rng = createRng(choice.seed + 1);
  const tick = content.brawl.tickSeconds;
  let clock = 0;
  let frozen = 0;
  let skill: string | null = null;
  let dodge = false;

  function step(input: BrawlInput): BrawlEvent[] {
    const result = stepBrawl(content, state, input);
    previous = state;
    state = result.state;
    events.push(...result.events);
    for (const e of result.events)
      if (
        e.type === "moveStruck" &&
        e.hit.length > 0 &&
        state.combat.units[e.unit]?.role === "leader" &&
        brawlMove(content, e.move).heavy
      )
        frozen = HIT_STOP;
    return result.events;
  }

  const run: BrawlRun = {
    choice,
    get state() {
      return state;
    },
    get previous() {
      return previous;
    },
    get blend() {
      return Math.min(1, clock / tick);
    },
    events,
    get over() {
      return state.combat.winner !== null;
    },
    paused: false,
    auto: false,
    press(what) {
      if (what === "dodge") dodge = true;
      else skill = what.skill;
    },
    advance(seconds, held) {
      if (run.paused || run.over) return [];
      let left = Math.min(seconds, LONGEST);
      const wait = Math.min(frozen, left);
      frozen -= wait;
      left -= wait;
      clock += left;
      const out: BrawlEvent[] = [];
      while (clock >= tick && !run.over) {
        clock -= tick;
        const input: BrawlInput = run.auto
          ? autoBrawlInput(content, state, rng)
          : { ...held, ...(skill ? { skill } : {}), ...(dodge ? { dodge } : {}) };
        skill = null;
        dodge = false;
        out.push(...step(input));
      }
      return out;
    },
    steps(ticks, input) {
      const out: BrawlEvent[] = [];
      for (let i = 0; i < ticks && !run.over; i++) {
        const now = i === 0 || !input ? input : { ...input, dodge: false };
        if (now && i > 0) delete now.skill;
        out.push(...step(now ?? autoBrawlInput(content, state, rng)));
      }
      return out;
    },
  };
  return run;
}
