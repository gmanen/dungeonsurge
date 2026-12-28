/**
 * The only door from the run screens to the run rules of the core. Every
 * call the world screen makes goes through a `RunCore`, so tests (and a
 * client running before the core lands) can hand in a fake.
 *
 * Pausing is the client's: a paused run is simply not stepped.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import {
  applyRunCommand,
  createRun,
  isWalkable,
  litHexes,
  runSummary,
  stepRun,
  visibleHexes,
  type DungeonMap,
  type Hex,
  type HexKey,
  type RunCommand,
  type RunInput,
  type RunResult,
  type RunState,
  type RunStep,
  type RunSummary,
  type StepOptions,
} from "@dungeonsurge/core";

export interface RunCore {
  createRun(
    content: Content,
    options: {
      territory: string;
      party: readonly CharacterBuild[];
      seed: number;
      difficulty?: string | undefined;
    },
  ): RunState;
  stepRun(content: Content, state: RunState, input: RunInput, options?: StepOptions): RunStep;
  applyRunCommand(content: Content, state: RunState, command: RunCommand): RunResult;
  visibleHexes(content: Content, state: RunState): Set<HexKey>;
  litHexes(content: Content, state: RunState): Set<HexKey>;
  isWalkable(content: Content, map: DungeonMap, hex: Hex): boolean;
  runSummary(content: Content, state: RunState): RunSummary;
}

export const realRunCore: RunCore = {
  createRun,
  stepRun,
  applyRunCommand,
  visibleHexes,
  litHexes,
  isWalkable,
  runSummary,
};
