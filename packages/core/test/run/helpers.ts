/** Helpers for run tests: a run of the real data, rooms rewritten for a test, commands that must pass. */
import type { ItemInstance } from "@dungeonsurge/content";
import { expect } from "vitest";
import {
  applyRunCommand,
  createRun,
  doorDistances,
  memberMaxHp,
  partyBuilds,
  type FightReport,
  type RoomId,
  type RunCommand,
  type RunEvent,
  type RunState,
} from "../../src/index.ts";
import { content } from "../helpers.ts";

export const TERRITORY = "upper-warrens";
export const territory = content.territories.find((t) => t.id === TERRITORY)!;
export const roomTemplate = (id: string) => content.rooms.find((r) => r.id === id)!;
export const bossTemplate = content.rooms.find((r) => r.boss)!;
export const fillerFight = content.rooms.find((r) => r.encounters && !r.boss && r.fightLoot)!;

/** A run of the starter party in the Upper warrens. */
export function newRun(seed = 1): RunState {
  return createRun(content, { territory: TERRITORY, party: partyBuilds(content, "starter"), seed });
}

/** The entrance's first door, rewritten to hold `template` (its first encounter, a chest if it has one). */
export function withNextRoom(state: RunState, template: string): { state: RunState; room: RoomId } {
  const s = JSON.parse(JSON.stringify(state)) as RunState;
  const room = s.rooms[s.entrance]!.links[0]!;
  const data = roomTemplate(template);
  const r = s.rooms[room]!;
  r.template = template;
  delete r.encounter;
  delete r.chest;
  if (data.encounters) r.encounter = data.encounters[0]!;
  if (data.chest) r.chest = { opened: false };
  r.cleared = data.encounters === undefined;
  return { state: s, room };
}

/** Applies a command that must be accepted. */
export function apply(
  state: RunState,
  command: RunCommand,
): { state: RunState; events: RunEvent[] } {
  const result = applyRunCommand(content, state, command);
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return { state: result.state, events: result.events };
}

/** The sentence a refused command gives (and the state is untouched). */
export function refusal(state: RunState, command: RunCommand): string {
  const before = JSON.stringify(state);
  const result = applyRunCommand(content, state, command);
  expect(result.ok).toBe(false);
  expect(JSON.stringify(state)).toBe(before);
  return result.ok ? "" : result.error;
}

/** The party walked into a room with a fight: the state with the fight in progress. */
export function inFight(template = fillerFight.id, seed = 1): { state: RunState; room: RoomId } {
  const { state, room } = withNextRoom(newRun(seed), template);
  return { state: apply(state, { type: "move", to: room }).state, room };
}

/** A report where everyone ends with these HP (0 = downed), the given monsters defeated. */
export function report(
  state: RunState,
  hp: Array<number | "same">,
  options: Partial<Omit<FightReport, "party">> = {},
): FightReport {
  return {
    winner: "players",
    defeated: [],
    seconds: 0,
    ...options,
    party: state.party.map((m, i) => {
      const h = hp[i] ?? "same";
      const value = h === "same" ? m.hp : h;
      return { hp: value, downed: value <= 0 };
    }),
  };
}

export const maxHpOf = (state: RunState, member: number): number =>
  memberMaxHp(content, state.party[member]!.build);

export const eventsOf = <T extends RunEvent["type"]>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);

export const distances = (state: RunState) => doorDistances(state.rooms, state.entrance);

export const item = (id: string, rarity = "common", affixes: string[] = []): ItemInstance => ({
  item: id,
  rarity,
  affixes,
});

/** The state with these items put in the pack. */
export function withPack(state: RunState, items: ItemInstance[]): RunState {
  const s = JSON.parse(JSON.stringify(state)) as RunState;
  s.pack.items.push(...items);
  return s;
}

export { content };
