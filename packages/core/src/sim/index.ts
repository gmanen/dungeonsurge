/**
 * Headless fights: both sides played by the AI. Used by tests and balance
 * checks (GDD 11.1, "simulation and balance bots").
 */
import type { Content } from "@dungeonsurge/content";
import { chooseCommand } from "../ai/index.ts";
import { applyCommand, createCombat } from "../combat/engine.ts";
import type { CombatEvent, CombatSetup, CombatState, TeamId } from "../combat/types.ts";

export interface FightResult {
  /** "draw" also covers fights stopped at `maxRounds`. */
  winner: TeamId | "draw";
  timedOut: boolean;
  rounds: number;
  /** Commands applied, across both sides. */
  commands: number;
  state: CombatState;
  events: CombatEvent[];
}

export function simulateFight(
  content: Content,
  setup: CombatSetup,
  options: { maxRounds?: number } = {},
): FightResult {
  const maxRounds = options.maxRounds ?? 40;
  let { state, events } = createCombat(content, setup);
  let commands = 0;

  while (state.winner === null && state.round <= maxRounds) {
    const command = chooseCommand(content, state);
    const result = applyCommand(content, state, command);
    if (!result.ok) {
      throw new Error(`AI chose an illegal command ${JSON.stringify(command)}: ${result.error}`);
    }
    state = result.state;
    events = events.concat(result.events);
    commands++;
  }

  return {
    winner: state.winner ?? "draw",
    timedOut: state.winner === null,
    rounds: state.round,
    commands,
    state,
    events,
  };
}
