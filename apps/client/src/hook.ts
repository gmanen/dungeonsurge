/** `window.__ds`: what a scripted browser test (or a curious person in the console) can use. */
import type { Content } from "@dungeonsurge/content";
import type { Hex, RunCommand, RunResult, RunState, Vec } from "@dungeonsurge/core";
import type { Fight } from "./fight/fight.ts";
import type { GuildScreen } from "./guild/screen.ts";
import type { Point } from "./layout.ts";
import type { LinkParams } from "./params.ts";
import type { RunSession } from "./run/session.ts";
import type { TownScreen } from "./town/screen.ts";
import type { WardrobeScreen } from "./wardrobe/screen.ts";

/** `window.__ds.run`: the dungeon run in progress or just ended. */
export interface RunHook {
  readonly session: RunSession;
  readonly state: RunState;
  /** The run log, oldest line first. */
  readonly log: readonly string[];
  readonly paused: boolean;
  setPaused(on: boolean): void;
  /** The sentence on the world screen's notice line, "" when none. */
  readonly notice: string;
  /** The id of the line somebody met here says to the player, null when nobody does. */
  readonly saying: string | null;
  /** Sends a command as the panels would. */
  send(command: RunCommand): RunResult;
  /** Page coordinates of a world hex, for scripted clicks; null off the world screen. */
  hexPage(hex: Hex): Point | null;
}

export interface TestHook {
  readonly screen:
    | "loading"
    | "title"
    | "setup"
    | "fight"
    | "run"
    | "runEnd"
    | "wardrobe"
    | "editor"
    | "town"
    | "guild";
  readonly content: Content;
  /** The fight on screen, on its own or in a run; null when there is none. */
  readonly fight: Fight | null;
  /** The dungeon run, from its start until the next one or the setup; null when none. */
  readonly run: RunHook | null;
  /** The character test, while it is open. */
  readonly wardrobe: WardrobeScreen | null;
  /** The town, while the party is there. */
  readonly town: TownScreen | null;
  /** Signing up at the guild, while one does. */
  readonly guild: GuildScreen | null;
  /** The sounds and voices played so far, newest last. */
  readonly played: readonly string[];
  /** Page coordinates of a place in the rules' units, for scripted mouse moves; null before the first fight. */
  pagePoint(at: Vec): Point | null;
  /** Starts a fight like a deep link would. Throws with the reasons when it cannot. */
  start(params: LinkParams): void;
  /** To the workshop, where a practice run or a fight is set up. */
  setup(): void;
}

declare global {
  interface Window {
    __ds?: TestHook;
  }
}
