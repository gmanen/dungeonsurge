/** `window.__ds`: what a scripted browser test (or a curious person in the console) can use. */
import type { Content } from "@dungeonsurge/content";
import type { CombatEvent, CombatState, Command, CommandResult, Hex } from "@dungeonsurge/core";
import type { Point } from "./layout.ts";
import type { LinkParams } from "./params.ts";

export interface TestHook {
  /** Which screen is showing. */
  readonly screen: "loading" | "setup" | "fight";
  readonly content: Content;
  /** The real fight state, as the rules core has it; null outside a fight. */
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
