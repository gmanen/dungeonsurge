/**
 * A whole run on autoplay, for tests and the simulator: explore the nearest
 * unvisited room, fight with everyone on the AI, mend when someone is low,
 * survey now and then, equip nothing, and leave once the boss is down (or
 * nothing is left to explore, or the party is spent). Deterministic.
 */
import type { CharacterBuild, Content } from "@dungeonsurge/content";
import { runActionFight } from "../action/engine.ts";
import type { CombatState } from "../combat/types.ts";
import { simulateFight } from "../sim/index.ts";
import { createRun, roomKnown } from "./api.ts";
import { applyRunCommand } from "./commands.ts";
import { roomFightSetup, runFightReport } from "./fight.ts";
import { memberMaxHp } from "./party.ts";
import type { RoomId, RunCommand, RunEvent, RunState } from "./types.ts";

export interface PlayRunOptions {
  territory: string;
  party: readonly CharacterBuild[];
  seed: number;
  /** Real time with pause (D32) or turn-based. */
  mode: "action" | "turn";
  /** Leave the dungeon after this many fights (default: no limit). */
  maxFights?: number;
}

export interface PlayedRun {
  state: RunState;
  events: RunEvent[];
  /** Fights played, fled ones included. */
  fights: number;
}

/** Times the party may flee one room before it gives up on it. */
const GIVE_UP_AFTER = 2;
/** Safety bound on commands; a run normally needs far fewer. */
const MAX_COMMANDS = 400;

export function playRun(content: Content, options: PlayRunOptions): PlayedRun {
  let state = createRun(content, options);
  const events: RunEvent[] = [];
  const fled: Record<RoomId, number> = {};
  let fights = 0;

  const send = (command: RunCommand): void => {
    const result = applyRunCommand(content, state, command);
    if (!result.ok) throw new Error(`autoplay sent a refused command: ${result.error}`);
    state = result.state;
    events.push(...result.events);
  };

  for (let n = 0; state.outcome === null && n < MAX_COMMANDS; n++) {
    if (state.fight) {
      fights++;
      const { combat, seconds } = playFight(content, state, options.mode);
      const report = runFightReport(content, state, combat, seconds);
      if (combat.winner === "players" || combat.winner === "monsters") {
        send({ type: "endFight", report });
      } else {
        // Nobody won in time: run for it.
        fled[state.fight.room] = (fled[state.fight.room] ?? 0) + 1;
        send({ type: "flee", report });
      }
      continue;
    }
    const command = nextCommand(content, state, fled, fights, options.maxFights);
    send(command);
  }
  if (state.outcome === null && !state.fight) send({ type: "extract" });
  return { state, events, fights };
}

function playFight(
  content: Content,
  state: RunState,
  mode: "action" | "turn",
): { combat: CombatState; seconds: number } {
  const setup = roomFightSetup(content, state);
  if (mode === "action") {
    const played = runActionFight(content, setup);
    return { combat: played.state.combat, seconds: played.state.time };
  }
  const played = simulateFight(content, setup);
  return {
    combat: played.state,
    seconds: played.rounds * content.rules.action.secondsPerTurn,
  };
}

/** What the party does next, out of combat. */
function nextCommand(
  content: Content,
  state: RunState,
  fled: Readonly<Record<RoomId, number>>,
  fights: number,
  maxFights: number | undefined,
): RunCommand {
  const has = (supply: string) => (state.supplies[supply] ?? 0) > 0;
  const supplyOf = (kind: string) =>
    content.supplies.find((s) => s.use.kind === kind && has(s.id))?.id;
  const share = state.party.map((m) => (m.downed ? 0 : m.hp / memberMaxHp(content, m.build)));
  const standing = state.party.filter((m) => !m.downed).length;
  const average = share.reduce((a, b) => a + b, 0) / Math.max(1, standing);
  const room = state.rooms[state.at];
  const template = content.rooms.find((t) => t.id === room?.template);

  // Mend: the downed and the badly hurt first, then the whole party.
  const heal = supplyOf("heal");
  const worst = share.indexOf(Math.min(...share));
  if (heal && worst >= 0 && (state.party[worst]?.downed || (share[worst] ?? 1) < 0.35)) {
    return { type: "useSupply", supply: heal, member: worst };
  }
  if (average < 0.6) {
    if (template?.camp && !room?.campUsed) return { type: "camp" };
    const ration = supplyOf("rest");
    if (ration) return { type: "useSupply", supply: ration };
  }
  if (room?.chest && !room.chest.opened) return { type: "openChest" };

  if (state.complete) return { type: "extract" };
  if (maxFights !== undefined && fights >= maxFights) return { type: "extract" };
  // Spent: the leader is low and nothing is left to mend with.
  if ((share[0] ?? 0) < 0.3 && !heal) return { type: "extract" };

  // Survey where several doors lead to rooms the map knows nothing of.
  const survey = supplyOf("survey");
  const unknown = room?.links.filter((id) => !roomKnown(state, id)).length ?? 0;
  if (survey && room && !room.surveyed && unknown >= 2) {
    return { type: "useSupply", supply: survey };
  }

  const step = stepToward(state, (id) => {
    const r = state.rooms[id];
    return r !== undefined && !r.visited && (fled[id] ?? 0) < GIVE_UP_AFTER;
  });
  return step === null ? { type: "extract" } : { type: "move", to: step };
}

/**
 * The first door on the shortest way to the nearest room that `wanted`
 * accepts, walking only through cleared rooms (and the target). Ties go to
 * the lowest room id. Null when no such room is reachable.
 */
function stepToward(state: RunState, wanted: (id: RoomId) => boolean): RoomId | null {
  const firstStep = new Map<RoomId, RoomId | null>([[state.at, null]]);
  const queue: RoomId[] = [state.at];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i] as RoomId;
    const links = [...(state.rooms[id]?.links ?? [])].sort();
    for (const next of links) {
      if (firstStep.has(next)) continue;
      const step = firstStep.get(id) ?? next;
      firstStep.set(next, step);
      if (wanted(next)) return step;
      if (state.rooms[next]?.cleared) queue.push(next);
    }
  }
  return null;
}
