/** `window.__ds`: what a scripted browser test (or a curious person in the console) can use. */
import type { BrawlScreen } from "./brawl/screen.ts";
import type { WardrobeScreen } from "./wardrobe/screen.ts";
import type { Content } from "@dungeonsurge/content";
import type {
  ActionEvent,
  ActionInput,
  ActionState,
  CombatEvent,
  CombatState,
  Command,
  CommandResult,
  Hex,
  RunCommand,
  RunEvent,
  RunInput,
  RunResult,
  RunState,
  Vec,
} from "@dungeonsurge/core";
import type { Point } from "./layout.ts";
import type { CombatMode, LinkParams } from "./params.ts";

/** `window.__ds.action`: the action fight on screen (GDD 6.8, A/B prototype). */
export interface ActionHook {
  /** The fight as the engine has it now. */
  readonly state: ActionState;
  /** Seconds of fight time so far. */
  readonly time: number;
  /** Every event since the fight began. */
  readonly events: readonly ActionEvent[];
  /** Every act the screen sent to the engine (attacks, skills, dodges), oldest first. */
  readonly acts: readonly Exclude<ActionInput["act"], undefined>[];
  /** The combat log, oldest line first. */
  readonly log: readonly string[];
  /** The sentence shown near the skill bar, "" when none. */
  readonly notice: string;
  readonly paused: boolean;
  /** Why the fight paused by itself ("Paused: Grik is casting Fire Wave."); null otherwise. */
  readonly pauseReason: string | null;
  readonly auto: boolean;
  /** Game speed: fight seconds per real second. */
  readonly speed: number;
  /** The action queue: the names of the orders waiting, the next first. */
  readonly queue: readonly string[];
  /** What characters said (callouts): "Dorn: ...", oldest first. */
  readonly callouts: readonly string[];
  /** The player's character. */
  readonly leader: string | null;
  /** Runs `count` engine steps at once with this input (headless; the act goes with the first). */
  steps(count: number, input?: ActionInput): ActionState;
  setPaused(on: boolean): void;
  setAuto(on: boolean): void;
  setSpeed(speed: number): void;
  /** Page coordinates of a world point, for scripted mouse moves. */
  pagePoint(at: Vec): Point | null;
}

/** `window.__ds.run`: the dungeon run in progress or just ended (M2, one continuous dungeon). */
export interface RunHook {
  /** The run as the rules core has it now. */
  readonly state: RunState;
  /** Every run event since the run began. */
  readonly events: readonly RunEvent[];
  /** The run log, oldest line first. */
  readonly log: readonly string[];
  /** The last refusal's sentence, null when the last command went through. */
  readonly refusal: string | null;
  /** Exploring is paused (a fight's pause is `__ds.action.paused`). */
  readonly paused: boolean;
  /** A fight is going on, in place: `__ds.action` is its HUD's fight. */
  readonly fighting: boolean;
  /** The sentence on the world screen's notice line, "" when none. */
  readonly notice: string;
  /** Sends a command as the panels would. */
  send(command: RunCommand): RunResult;
  /**
   * Runs `count` run steps at once with this input (headless): exploring
   * input (`move`, `goTo`) or a fight's (`fight`, in fight coordinates).
   */
  step(count: number, input?: RunInput, options?: { autoLeader?: boolean }): RunState;
  /** The hexes the party sees now, as sorted keys. */
  visible(): string[];
  setPaused(on: boolean): void;
  /** Page coordinates of a world hex, for scripted clicks; null off the world screen. */
  hexPage(hex: Hex): Point | null;
}

export interface TestHook {
  /** Which screen is showing: "run" is the world screen of a run (fights in place), "runEnd" its end. */
  readonly screen:
    "loading" | "setup" | "fight" | "action" | "run" | "runEnd" | "wardrobe" | "brawl" | "editor";
  /** The character test, while it is open. */
  readonly wardrobe: WardrobeScreen | null;
  /** The action combat test, while it is open. */
  readonly brawl: BrawlScreen | null;
  /** The dungeon run, from its start until the next one or the setup; null when none. */
  readonly run: RunHook | null;
  /** The combat mode chosen on the setup screen. */
  readonly mode: CombatMode;
  /** The action fight on screen; null in any other screen. */
  readonly action: ActionHook | null;
  readonly content: Content;
  /** The real fight state, as the rules core has it; null outside a turn-based fight. */
  readonly state: CombatState | null;
  /** The fight as currently drawn: lags behind `state` while events play. */
  readonly view: CombatState | null;
  /** True while events are playing back. */
  readonly busy: boolean;
  /** Every event since the fight began. */
  readonly events: readonly CombatEvent[];
  /** Every command applied since the fight began. */
  readonly commands: readonly Command[];
  /** The combat log, oldest line first. */
  readonly log: readonly string[];
  /** Starts a fight like a deep link would. Throws with the reasons when it cannot. */
  start(params: LinkParams): void;
  /** Applies a command for the unit whose turn it is, without animation. */
  command(command: Command): CommandResult;
  /** The AI picks and applies one command for the unit whose turn it is, without animation. Null once the fight is over. */
  step(): Command | null;
  /** Steps until the fight is over; returns the final state. */
  runToEnd(maxCommands?: number): CombatState | null;
  /** Resolves when nothing is playing and the fight waits for the player, or is over. */
  whenIdle(): Promise<void>;
  /** Auto: the AI plays the player's own character too. */
  setAuto(on: boolean): void;
  /** The debug switch: true lets the player command the companions. */
  setControl(companions: boolean): void;
  setSpeed(speed: number): void;
  /** Page coordinates of the centre of a hex, for scripted clicks. */
  hexCenter(hex: Hex): Point | null;
  /** Back to the setup screen. */
  setup(): void;
}

declare global {
  interface Window {
    __ds?: TestHook;
  }
}
