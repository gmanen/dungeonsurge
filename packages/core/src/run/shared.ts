/**
 * What the run's steps and commands share: a working copy of the state, and
 * the changes they all make (healing, injuries, loot, the map's rooms and
 * props, the auto-map). Every change copies what it touches first, so the
 * state given to `stepRun` or `applyRunCommand` is never modified and the
 * parts nobody touched stay shared with it (the map's floor, for one).
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import type { HexKey } from "../grid.ts";
import { hexEquals, hexKey, type Hex } from "../hex.ts";
import type { Rng } from "../rng.ts";
import { addCounts, rollLoot } from "./loot.ts";
import { memberMaxHp } from "./party.ts";
import type {
  DungeonMap,
  Injury,
  PlacedProp,
  Room,
  RoomId,
  RunEvent,
  RunMember,
  RunOutcome,
  RunState,
} from "./types.ts";

export interface Ctx {
  content: Content;
  /** The working copy: its top level and `party` array are already copies. */
  s: RunState;
  rng: Rng;
  events: RunEvent[];
}

/** A working copy of a state whose top level, party, members, `ambientAt`, `roam` and `touched` may be changed freely (replace entries, never edit them). */
export function draft(state: RunState): RunState {
  return {
    ...state,
    party: state.party.map((m) => ({ ...m })),
    ambientAt: { ...state.ambientAt },
    roam: { ...state.roam },
    touched: { ...state.touched },
  };
}

export const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// ---------------------------------------------------------------------------
// Names, in sentences

export const memberName = (member: RunMember): string => member.build.name;

export const itemName = (content: Content, instance: ItemInstance): string =>
  indexContent(content).items.get(instance.item)?.name ?? instance.item;

/** In a sentence: "the Rat nest", "the Crypt Gate" with its own article, and "Hask's hall" without one. */
export function roomName(content: Content, map: DungeonMap, id: RoomId): string {
  const room = map.rooms[id];
  const name = (room && indexContent(content).rooms.get(room.template)?.name) ?? id;
  if (name.startsWith("The ")) return `t${name.slice(1)}`;
  return /^\p{Lu}\S*'s /u.test(name) ? name : `the ${name}`;
}

/** "the chest", "the wooden table". */
export function propName(content: Content, placed: PlacedProp): string {
  const name = indexContent(content).props.get(placed.prop)?.name ?? placed.prop;
  return `the ${name}`;
}

export const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// ---------------------------------------------------------------------------
// Rooms

const roomIndex = new WeakMap<readonly HexKey[], Map<HexKey, RoomId>>();

/** The room a hex belongs to, if any (corridors are in none). */
export function roomAt(map: DungeonMap, h: Hex): RoomId | undefined {
  let index = roomIndex.get(map.floor);
  if (!index) {
    index = new Map();
    for (const room of Object.values(map.rooms)) {
      for (const key of room.hexes) if (!index.has(key)) index.set(key, room.id);
    }
    roomIndex.set(map.floor, index);
  }
  return index.get(hexKey(h));
}

/** Changes a room of the working copy. */
export function patchRoom(ctx: Ctx, id: RoomId, patch: Partial<Room>): void {
  const room = ctx.s.map.rooms[id];
  if (!room) return;
  ctx.s.map = { ...ctx.s.map, rooms: { ...ctx.s.map.rooms, [id]: { ...room, ...patch } } };
}

/** Changes a prop of the working copy. */
export function patchProp(ctx: Ctx, id: string, patch: Partial<PlacedProp>): void {
  ctx.s.map = {
    ...ctx.s.map,
    props: ctx.s.map.props.map((p) => (p.id === id ? { ...p, ...patch } : p)),
  };
}

/** Rooms of the map marked seen; `roomEntered` is for visits, so seeing emits nothing. */
export function seeRooms(ctx: Ctx, ids: Iterable<RoomId>): void {
  for (const id of ids) {
    if (ctx.s.map.rooms[id] && !ctx.s.map.rooms[id].seen) patchRoom(ctx, id, { seen: true });
  }
}

/** Notes down what the party has found, once for each thing. */
export function find(ctx: Ctx, kind: string | undefined, at: Hex): void {
  if (kind === undefined) return;
  if (ctx.s.finds.some((f) => f.kind === kind && hexEquals(f.at, at))) return;
  ctx.s.finds = [...ctx.s.finds, { kind, at: { ...at } }];
  ctx.events.push({ type: "found", kind, at: { ...at } });
}

/** Adds hexes to the auto-map (kept sorted). */
export function addExplored(ctx: Ctx, keys: Iterable<HexKey>): void {
  const known = new Set(ctx.s.explored);
  const fresh: HexKey[] = [];
  for (const key of keys) {
    if (known.has(key)) continue;
    known.add(key);
    fresh.push(key);
  }
  if (fresh.length > 0) ctx.s.explored = [...ctx.s.explored, ...fresh].sort();
}

// ---------------------------------------------------------------------------
// The party

export function setMember(ctx: Ctx, index: number, patch: Partial<RunMember>): void {
  const member = ctx.s.party[index];
  if (member) ctx.s.party[index] = { ...member, ...patch };
}

/** HP back for one member, capped at max HP. Emits `healed` when it gave any. */
export function heal(ctx: Ctx, index: number, amount: number): void {
  const member = ctx.s.party[index] as RunMember;
  const max = memberMaxHp(ctx.content, member.build);
  const hp = Math.min(max, member.hp + amount);
  const gained = hp - member.hp;
  if (gained <= 0) return;
  setMember(ctx, index, { hp });
  ctx.events.push({ type: "healed", member: index, amount: gained, hp });
}

export const needsHealing = (content: Content, member: RunMember): boolean =>
  !member.downed && member.hp < memberMaxHp(content, member.build);

/** An injury of `injuryRuns` runs (D16). */
export function injure(ctx: Ctx, index: number, cause: string): void {
  const { min, max } = ctx.content.rules.run.injuryRuns;
  const injury: Injury = { runs: ctx.rng.int(min, Math.max(min, max)), cause };
  const member = ctx.s.party[index] as RunMember;
  setMember(ctx, index, { injuries: [...member.injuries, injury] });
  ctx.events.push({ type: "injured", member: index, injury: { ...injury } });
}

/** Rolls a loot table into the pack and the supplies. */
export function giveLoot(
  ctx: Ctx,
  table: string,
  source: "fight" | "chest" | "trap" | "event",
): void {
  const loot = rollLoot(ctx.content, table, ctx.rng, ctx.s.scale);
  ctx.s.pack = {
    ...ctx.s.pack,
    items: [...ctx.s.pack.items, ...loot.items],
    materials: addCounts(ctx.s.pack.materials, loot.materials),
  };
  ctx.s.supplies = addCounts(ctx.s.supplies, loot.supplies);
  ctx.events.push({ type: "lootFound", source, ...copyOf(loot) });
}

export function addMinutes(ctx: Ctx, minutes: number): void {
  ctx.s.minutes = round(ctx.s.minutes + minutes);
}

export function endRun(ctx: Ctx, outcome: RunOutcome): void {
  ctx.s.outcome = outcome;
  ctx.s.fight = null;
  ctx.s.goal = null;
  ctx.events.push({ type: "runEnded", outcome });
}

/** Sums of fixed steps, kept free of floating-point dust. */
export const round = (x: number): number => Math.round(x * 1e9) / 1e9;
