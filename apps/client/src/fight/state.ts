/** What a fight screen knows at any moment: the value held by the fight's store. */
import { unitAt, type CombatState, type Hex, type UnitId } from "@dungeonsurge/core";
import type { UiMode } from "../highlights.ts";
import type { AnyEvent, LogLine } from "../log.ts";
import type { FightChoice } from "../setup/model.ts";

export interface LogEntry extends LogLine {
  id: number;
}

export interface Notice {
  id: number;
  text: string;
  kind: "error" | "info";
}

export interface FightSnapshot {
  choice: FightChoice;
  /** The real fight, as the rules core has it. Queries and commands use this. */
  state: CombatState;
  /** The fight as drawn. Lags behind `state` while events play back. */
  view: CombatState;
  /**
   * The scale of the action point display (D29): the most points the unit
   * whose turn is shown has had this turn. Follows the playback like `view`.
   */
  turnPoints: number;
  /** Events are playing back; input waits. */
  busy: boolean;
  /** What a click on the arena means. */
  mode: UiMode;
  hoverHex: Hex | null;
  /** Unit hovered outside the arena (the turn order strip). */
  hoverUnit: UnitId | null;
  /** Unit pinned in the inspect panel. */
  selected: UnitId | null;
  /** The AI also plays the player's own character. */
  auto: boolean;
  /** Debug switch: the player commands the companions too (see `playerCommands`). */
  controlCompanions: boolean;
  speed: number;
  log: LogEntry[];
  /** The latest refusal or hint for the player. */
  notice: Notice | null;
}

/** The unit the panels should describe: hovered first, then pinned. */
export function inspectedUnit(snapshot: FightSnapshot): UnitId | null {
  if (snapshot.hoverUnit !== null && snapshot.view.units[snapshot.hoverUnit]) {
    return snapshot.hoverUnit;
  }
  const hovered = snapshot.hoverHex ? unitAt(snapshot.view, snapshot.hoverHex) : undefined;
  if (hovered) return hovered.id;
  return snapshot.selected !== null && snapshot.view.units[snapshot.selected]
    ? snapshot.selected
    : null;
}

/** Draws events as they play. The Pixi renderer is one; tests use none. */
export interface Animator {
  /** Starts animating one event. `before` and `after` are the view around it. */
  animate(event: AnyEvent, before: CombatState, after: CombatState, durationMs: number): void;
  /** Drops running animations: playback was skipped. */
  reset(): void;
}
