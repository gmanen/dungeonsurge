/**
 * Out-of-combat actions (GDD 6.7): props, supplies, gear, leaving.
 * `applyRunCommand` works on a copy of the state with the run's own
 * generator and returns the new state and its events, or a sentence and no
 * change.
 */
import {
  indexContent,
  isGameplay,
  type CharacterBuild,
  type Content,
  type ItemInstance,
} from "@dungeonsurge/content";
import { worldToHex } from "../space.ts";
import { validateBuild } from "../character/build.ts";
import { withItem, withoutItem, type BuildEdit } from "../character/edit.ts";
import { hexDistance, hexKey, hexNeighbors } from "../hex.ts";
import { createRng } from "../rng.ts";
import { addCounts, salvageOf } from "./loot.ts";
import { isWithThem, welcome } from "./meeting.ts";
import { memberMaxHp, shareOf } from "./party.ts";
import { inReach } from "./reach.ts";
import { touch, turnDial } from "./puzzles.ts";
import { answer as answerEvent, beginSearch, disarm, open, searchRoom } from "./secrets.ts";
import {
  addExplored,
  addMinutes,
  capitalise,
  copyOf,
  endRun,
  giveLoot,
  heal,
  itemName,
  memberName,
  needsHealing,
  patchProp,
  patchRoom,
  propName,
  roomAt,
  roomName,
  seeRooms,
  setMember,
  type Ctx,
} from "./shared.ts";
import type { HexKey } from "../grid.ts";
import type { RoomId, RunCommand, RunMember, RunResult, RunState } from "./types.ts";

type Handler<C extends RunCommand["type"]> = (
  ctx: Ctx,
  command: Extract<RunCommand, { type: C }>,
) => string | null;

export function applyRunCommand(content: Content, state: RunState, command: RunCommand): RunResult {
  if (state.outcome !== null) return { ok: false, error: "The run is over." };
  const s = copyOf(state);
  const ctx: Ctx = { content, s, rng: createRng({ state: s.rngState }), events: [] };
  const error = dispatch(ctx, command);
  if (error !== null) return { ok: false, error };
  s.rngState = ctx.rng.state;
  return { ok: true, state: s, events: ctx.events };
}

function dispatch(ctx: Ctx, command: RunCommand): string | null {
  switch (command.type) {
    case "useProp":
      return useProp(ctx, command);
    case "answer":
      return answer(ctx, command);
    case "turnDial":
      return turn(ctx, command);
    case "search":
      return inFight(ctx, "search") ?? beginSearch(ctx);
    case "useSupply":
      return useSupply(ctx, command);
    case "equip":
      return equip(ctx, command);
    case "unequip":
      return unequip(ctx, command);
    case "disassemble":
      return disassemble(ctx, command);
    case "welcome":
      return meet(ctx, command);
    case "extract":
      return extract(ctx, command);
    default:
      return "That is not something the party can do.";
  }
}

const inFight = (ctx: Ctx, what: string): string | null =>
  ctx.s.fight ? `You can't ${what} during a fight.` : null;

const memberAt = (ctx: Ctx, index: number | undefined): RunMember | undefined =>
  index === undefined || !Number.isInteger(index) ? undefined : ctx.s.party[index];

/** A rest: every standing member gets back `share` of max HP; the clock runs `minutes.rest`. */
function rest(ctx: Ctx, share: number): void {
  ctx.s.party.forEach((member, i) => {
    if (!member.downed) heal(ctx, i, shareOf(memberMaxHp(ctx.content, member.build), share));
  });
  const minutes = ctx.content.rules.run.minutes.rest;
  addMinutes(ctx, minutes);
  ctx.events.push({ type: "rested", minutes });
}

const useProp: Handler<"useProp"> = (ctx, command) => {
  const s = ctx.s;
  const placed = s.map.props.find((p) => p.id === command.prop);
  if (!placed) return "There is no such thing here.";
  const prop = indexContent(ctx.content).props.get(placed.prop);
  const name = propName(ctx.content, placed);
  if (!prop || !isGameplay(prop)) return `There is nothing to do with ${name}.`;
  const refused = inFight(ctx, prop.chest ? "open a chest" : prop.camp ? "rest" : "do that");
  if (refused) return refused;
  const leader = s.party[0] as RunMember;
  if (hexDistance(worldToHex(leader.pos), placed.hex) > 1) return `Walk up to ${name} first.`;

  if (prop.chest) {
    if (placed.used) return `${capitalise(name)} is already open.`;
    patchProp(ctx, placed.id, { used: true });
    ctx.events.push({ type: "propUsed", prop: placed.id });
    giveLoot(ctx, prop.chest.loot, "chest");
    return null;
  }
  if (prop.puzzle) return touch(ctx, placed, prop);
  if (prop.door) return open(ctx, placed, prop.door);
  const trap = indexContent(ctx.content).traps.get(prop.trap ?? "");
  if (trap) return disarm(ctx, placed, trap);
  if (prop.event) return "Choose what to do here first.";
  if (placed.used) return `The party has already rested at ${name}.`;
  if (!s.party.some((m) => needsHealing(ctx.content, m))) {
    return "Everyone standing is already at full health.";
  }
  // A camp's rest is worth a rest supply's (the first one in supplies.json).
  const restSupply = ctx.content.supplies.find((sup) => sup.use.kind === "rest");
  const share = restSupply?.use.kind === "rest" ? restSupply.use.hpShare : 1;
  patchProp(ctx, placed.id, { used: true });
  ctx.events.push({ type: "propUsed", prop: placed.id });
  rest(ctx, share);
  return null;
};

const turn: Handler<"turnDial"> = (ctx, command) => {
  const refused = inFight(ctx, "do that");
  if (refused) return refused;
  const placed = ctx.s.map.props.find((p) => p.id === command.prop);
  if (!placed) return "There is no such thing here.";
  if (!inReach(ctx.s, placed)) return `Walk up to ${propName(ctx.content, placed)} first.`;
  return turnDial(ctx, placed, command.dial);
};

const answer: Handler<"answer"> = (ctx, command) => {
  const refused = inFight(ctx, "do that");
  if (refused) return refused;
  const { s } = ctx;
  const placed = s.map.props.find((p) => p.id === command.prop);
  const index = indexContent(ctx.content);
  const event = index.events.get(index.props.get(placed?.prop ?? "")?.event ?? "");
  if (!placed || !event) return "There is no such thing here.";
  if (!inReach(s, placed)) return `Walk up to ${propName(ctx.content, placed)} first.`;
  return answerEvent(ctx, placed, event, command.choice);
};

const useSupply: Handler<"useSupply"> = (ctx, command) => {
  const refused = inFight(ctx, "use supplies");
  if (refused) return refused;
  const s = ctx.s;
  const supply = indexContent(ctx.content).supplies.get(command.supply);
  if (!supply) return "The party carries no such supply.";
  const left = s.supplies[supply.id] ?? 0;
  if (left <= 0) return `The party has no ${supply.name} left.`;

  const use = supply.use;
  if (use.kind === "heal") {
    if (command.member === undefined) return `Choose who drinks the ${supply.name}.`;
    const member = memberAt(ctx, command.member);
    if (!member) return "There is no such member in the party.";
    const max = memberMaxHp(ctx.content, member.build);
    if (!member.downed && member.hp >= max) {
      return `${memberName(member)} is already at full health.`;
    }
    const amount = shareOf(max, use.hpShare);
    if (member.downed) {
      setMember(ctx, command.member, { downed: false, hp: 0 });
      heal(ctx, command.member, amount);
      ctx.events.push({
        type: "stoodUp",
        member: command.member,
        hp: (s.party[command.member] as RunMember).hp,
      });
    } else {
      heal(ctx, command.member, amount);
    }
  } else if (use.kind === "rest") {
    if (!s.party.some((m) => needsHealing(ctx.content, m))) {
      return "Everyone standing is already at full health.";
    }
    rest(ctx, use.hpShare);
  } else if (use.kind === "chart") {
    const known = new Set(s.explored);
    const rooms = chartedRooms(ctx, use.shows).filter((id) =>
      s.map.rooms[id]?.hexes.some((key) => !known.has(key)),
    );
    if (rooms.length === 0) return `The ${supply.name} shows nothing the party has not seen yet.`;
    seeRooms(ctx, rooms);
    addExplored(ctx, withWalls(s, rooms));
    ctx.events.push({ type: "charted", rooms });
  } else {
    const leader = s.party[0] as RunMember;
    const id = roomAt(s.map, worldToHex(leader.pos));
    const room = id === undefined ? undefined : s.map.rooms[id];
    if (!room) return `${memberName(leader)} must stand in a room to survey it.`;
    if (room.surveyed) {
      return `${capitalise(roomName(ctx.content, s.map, room.id))} has already been surveyed.`;
    }
    const linked = room.links.filter((l) => s.map.rooms[l]);
    patchRoom(ctx, room.id, { surveyed: true, seen: true });
    seeRooms(ctx, linked);
    addExplored(ctx, withWalls(s, [room.id, ...linked]));
    s.pack = { ...s.pack, surveys: s.pack.surveys + 1 };
    addMinutes(ctx, ctx.content.rules.run.minutes.survey);
    ctx.events.push({ type: "surveyed", room: room.id, rooms: linked });
    searchRoom(ctx, room.id);
  }
  s.supplies = { ...s.supplies, [supply.id]: left - 1 };
  s.lent = { ...s.lent, [supply.id]: Math.max(0, (s.lent[supply.id] ?? 0) - 1) };
  ctx.events.push({ type: "supplyUsed", supply: supply.id, left: left - 1 });
  return null;
};

/** The rooms a map of this kind shows: those on the way to the boss, or those with a chest nobody has opened. No map knows of a room behind a shut or hidden way. */
function chartedRooms({ s, content }: Ctx, shows: "way" | "chests"): RoomId[] {
  const rooms = Object.values(s.map.rooms);
  if (shows === "way") return rooms.filter((r) => r.path.main).map((r) => r.id);
  const { props } = indexContent(content);
  const chests = new Set(
    s.map.props.filter((p) => !p.used && props.get(p.prop)?.chest).map((p) => roomAt(s.map, p.hex)),
  );
  return rooms.filter((r) => chests.has(r.id) && !r.behind).map((r) => r.id);
}

/** The hexes of some rooms and the rock around them: what a survey draws on the auto-map. */
function withWalls(s: RunState, rooms: readonly string[]): HexKey[] {
  const floor = new Set(s.map.floor);
  const out = new Set<HexKey>();
  for (const id of rooms) {
    for (const key of s.map.rooms[id]?.hexes ?? []) {
      out.add(key);
      const [q, r] = key.split(",").map(Number);
      for (const n of hexNeighbors({ q: q ?? 0, r: r ?? 0 })) {
        if (!floor.has(hexKey(n))) out.add(hexKey(n));
      }
    }
  }
  return [...out];
}

/** Sets a member's new build; HP never stays above the new max HP. */
function rebuild(ctx: Ctx, index: number, build: CharacterBuild): void {
  const member = ctx.s.party[index] as RunMember;
  setMember(ctx, index, { build, hp: Math.min(member.hp, memberMaxHp(ctx.content, build)) });
}

/** Build problems the change introduced, from the build rules. */
const newProblems = (content: Content, before: CharacterBuild, after: CharacterBuild): string[] => {
  const old = new Set(validateBuild(content, before));
  return validateBuild(content, after).filter((p) => !old.has(p));
};

/** What a member's build becomes with an item of the pack put on, or why it can't wear it. */
export function wearing(
  content: Content,
  build: CharacterBuild,
  instance: ItemInstance,
): BuildEdit {
  const edit = withItem(content, build, instance);
  const problem = edit.ok ? newProblems(content, build, edit.build)[0] : undefined;
  return problem === undefined ? edit : { ok: false, error: problem };
}

/** What a member's build becomes without something it wears, or why it can't take it off. */
export function takingOff(content: Content, build: CharacterBuild, item: number): BuildEdit {
  const edit = withoutItem(content, build, item);
  const problem = edit.ok ? newProblems(content, build, edit.build)[0] : undefined;
  return problem === undefined ? edit : { ok: false, error: problem };
}

const equip: Handler<"equip"> = (ctx, command) => {
  const refused = inFight(ctx, "change gear");
  if (refused) return refused;
  const s = ctx.s;
  const instance = Number.isInteger(command.item) ? s.pack.items[command.item] : undefined;
  if (!instance) return "There is no such item in the pack.";
  const member = memberAt(ctx, command.member);
  if (!member) return "There is no such member in the party.";
  const edit = wearing(ctx.content, member.build, instance);
  if (!edit.ok) {
    return `${memberName(member)} can't wear the ${itemName(ctx.content, instance)}: ${edit.error}`;
  }

  const replaced = member.build.equipment.filter((e) => !edit.build.equipment.includes(e));
  const items = [...s.pack.items];
  items.splice(command.item, 1);
  s.pack = { ...s.pack, items: [...items, ...replaced] };
  rebuild(ctx, command.member, edit.build);
  ctx.events.push({
    type: "equipped",
    member: command.member,
    item: copyOf(instance),
    replaced: copyOf(replaced),
  });
  return null;
};

const unequip: Handler<"unequip"> = (ctx, command) => {
  const refused = inFight(ctx, "change gear");
  if (refused) return refused;
  const member = memberAt(ctx, command.member);
  if (!member) return "There is no such member in the party.";
  const instance = Number.isInteger(command.item)
    ? member.build.equipment[command.item]
    : undefined;
  if (!instance) return `${memberName(member)} wears no such item.`;
  const edit = takingOff(ctx.content, member.build, command.item);
  if (!edit.ok)
    return `${memberName(member)} can't take off the ${itemName(ctx.content, instance)}: ${edit.error}`;
  ctx.s.pack = { ...ctx.s.pack, items: [...ctx.s.pack.items, instance] };
  rebuild(ctx, command.member, edit.build);
  ctx.events.push({ type: "unequipped", member: command.member, item: copyOf(instance) });
  return null;
};

const disassemble: Handler<"disassemble"> = (ctx, command) => {
  const refused = inFight(ctx, "break gear down");
  if (refused) return refused;
  const s = ctx.s;
  const instance = Number.isInteger(command.item) ? s.pack.items[command.item] : undefined;
  if (!instance) return "There is no such item in the pack.";
  const base = indexContent(ctx.content).items.get(instance.item);
  if (base?.unique) return `${base.name} is the only one there is: nobody takes it apart.`;
  const materials = salvageOf(ctx.content, instance);
  const items = [...s.pack.items];
  items.splice(command.item, 1);
  s.pack = { ...s.pack, items, materials: addCounts(s.pack.materials, materials) };
  ctx.events.push({ type: "disassembled", item: copyOf(instance), materials: { ...materials } });
  return null;
};

const meet: Handler<"welcome"> = (ctx) => {
  const { s, content } = ctx;
  if (!s.meeting || s.meeting.people.length === 0) return "There is nobody here to come along.";
  const refused = inFight(ctx, "talk");
  if (refused) return refused;
  if (!isWithThem(s)) return "Walk up to them first.";
  const { gift } = indexContent(content).meetings.get(s.meeting.id) ?? {};
  welcome(ctx);
  if (!gift) return null;
  const item = s.pack.items.length;
  s.pack = { ...s.pack, items: [...s.pack.items, copyOf(gift)] };
  ctx.events.push({
    type: "lootFound",
    source: "gift",
    items: [copyOf(gift)],
    materials: {},
    supplies: {},
  });
  // In hand at once. Where it cannot be, it stays in the pack.
  equip(ctx, { type: "equip", item, member: 0 });
  return null;
};

const extract: Handler<"extract"> = (ctx) => {
  const refused = inFight(ctx, "leave");
  if (refused) return refused;
  endRun(ctx, "extracted");
  return null;
};
