/**
 * Run commands (GDD 6.7, M2 proposal). `applyRunCommand` works on a private
 * copy of the state with the run's own generator, collects the events, and
 * returns the new state, or a sentence for the player and no change.
 */
import { indexContent, type Content, type ItemInstance } from "@dungeonsurge/content";
import { validateBuild } from "../character/build.ts";
import { withItem, withoutItem } from "../character/edit.ts";
import { createRng, type Rng } from "../rng.ts";
import { fighters } from "./fight.ts";
import { addCounts, rollLoot, salvageOf } from "./loot.ts";
import { memberMaxHp, monsterXp, shareOf } from "./party.ts";
import type {
  FightReport,
  Injury,
  Room,
  RoomId,
  RunCommand,
  RunEvent,
  RunMember,
  RunResult,
  RunState,
} from "./types.ts";

interface Ctx {
  content: Content;
  s: RunState;
  rng: Rng;
  events: RunEvent[];
}

type Handler<C extends RunCommand["type"]> = (
  ctx: Ctx,
  command: Extract<RunCommand, { type: C }>,
) => string | null;

/** The only way a run advances. Pure; an illegal command changes nothing and says why in a sentence. */
export function applyRunCommand(content: Content, state: RunState, command: RunCommand): RunResult {
  if (state.outcome !== null) return { ok: false, error: "The run is over." };
  const s = JSON.parse(JSON.stringify(state)) as RunState;
  const ctx: Ctx = { content, s, rng: createRng({ state: s.rngState }), events: [] };
  const error = dispatch(ctx, command);
  if (error !== null) return { ok: false, error };
  s.rngState = ctx.rng.state;
  return { ok: true, state: s, events: ctx.events };
}

function dispatch(ctx: Ctx, command: RunCommand): string | null {
  switch (command.type) {
    case "move":
      return move(ctx, command);
    case "endFight":
      return endFight(ctx, command);
    case "flee":
      return flee(ctx, command);
    case "openChest":
      return openChest(ctx, command);
    case "useSupply":
      return useSupply(ctx, command);
    case "camp":
      return camp(ctx, command);
    case "equip":
      return equip(ctx, command);
    case "unequip":
      return unequip(ctx, command);
    case "disassemble":
      return disassemble(ctx, command);
    case "extract":
      return extract(ctx, command);
  }
}

// ---------------------------------------------------------------------------
// Helpers

const roomOf = (ctx: Ctx, id: RoomId): Room => ctx.s.rooms[id] as Room;
const templateOf = (ctx: Ctx, room: Room) => indexContent(ctx.content).rooms.get(room.template);
/** "the Rat nest", "The Crypt Gate" as is. */
const roomName = (ctx: Ctx, id: RoomId): string => {
  const name = templateOf(ctx, roomOf(ctx, id))?.name ?? id;
  return name.startsWith("The ") ? name : `the ${name}`;
};
const nameOf = (member: RunMember): string => member.build.name;
const itemName = (ctx: Ctx, instance: ItemInstance): string =>
  indexContent(ctx.content).items.get(instance.item)?.name ?? instance.item;
const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Refusal when a fight is going on, for commands that need peace. */
const inFight = (ctx: Ctx, what: string): string | null =>
  ctx.s.fight ? `You can't ${what} during a fight.` : null;

const memberAt = (ctx: Ctx, index: number | undefined): RunMember | undefined =>
  index === undefined || !Number.isInteger(index) ? undefined : ctx.s.party[index];

function addMinutes(ctx: Ctx, minutes: number): void {
  ctx.s.minutes += minutes;
}

/** Marks rooms as drawn on the auto-map; emits `roomsSeen` for the new ones. */
function see(ctx: Ctx, ids: readonly RoomId[]): void {
  const fresh = ids.filter((id) => !roomOf(ctx, id).seen);
  for (const id of fresh) roomOf(ctx, id).seen = true;
  if (fresh.length > 0) ctx.events.push({ type: "roomsSeen", rooms: fresh });
}

/** HP back for one member, capped at max HP. Emits `healed` when it gave any. */
function heal(ctx: Ctx, index: number, amount: number): void {
  const member = ctx.s.party[index] as RunMember;
  const max = memberMaxHp(ctx.content, member.build);
  const hp = Math.min(max, member.hp + amount);
  const gained = hp - member.hp;
  if (gained <= 0) return;
  member.hp = hp;
  ctx.events.push({ type: "healed", member: index, amount: gained, hp });
}

const needsHealing = (ctx: Ctx, member: RunMember): boolean =>
  !member.downed && member.hp < memberMaxHp(ctx.content, member.build);

/** A rest: every standing member gets back `share` of max HP; the clock runs. */
function rest(ctx: Ctx, share: number): void {
  ctx.s.party.forEach((member, i) => {
    if (!member.downed) heal(ctx, i, shareOf(memberMaxHp(ctx.content, member.build), share));
  });
  const minutes = ctx.content.rules.run.minutes.rest;
  addMinutes(ctx, minutes);
  ctx.events.push({ type: "rested", minutes });
}

function injure(ctx: Ctx, index: number, cause: string): void {
  const { min, max } = ctx.content.rules.run.injuryRuns;
  const injury: Injury = { runs: ctx.rng.int(min, Math.max(min, max)), cause };
  (ctx.s.party[index] as RunMember).injuries.push(injury);
  ctx.events.push({ type: "injured", member: index, injury: { ...injury } });
}

const fightMinutes = (ctx: Ctx, seconds: number): number => {
  const { fight, fightSecondsPerMinute } = ctx.content.rules.run.minutes;
  return fight + Math.floor(Math.max(0, seconds) / fightSecondsPerMinute);
};

/** Problems with a fight report, as a sentence; null when it fits the party. */
function reportProblem(ctx: Ctx, report: FightReport): string | null {
  if (report.party.length !== ctx.s.party.length) {
    return `The fight report lists ${report.party.length} characters, but the party has ${ctx.s.party.length}.`;
  }
  return null;
}

/** Copies the fighters' HP from a report; returns who was downed in this fight. */
function takeWounds(ctx: Ctx, report: FightReport, took: readonly number[]): number[] {
  const downed: number[] = [];
  for (const i of took) {
    const member = ctx.s.party[i] as RunMember;
    const after = report.party[i] as { hp: number; downed: boolean };
    const max = memberMaxHp(ctx.content, member.build);
    member.downed = after.downed;
    member.hp = after.downed ? 0 : Math.max(1, Math.min(max, Math.round(after.hp)));
    if (after.downed) downed.push(i);
  }
  return downed;
}

/** XP of the monsters defeated, shared among the fighters (each gets its share, rounded up). */
function shareXp(ctx: Ctx, report: FightReport, took: readonly number[]): void {
  const total = report.defeated.reduce(
    (sum, m) => sum + monsterXp(ctx.content, m.level, m.elite),
    0,
  );
  if (total <= 0 || took.length === 0) return;
  const each = Math.ceil(total / took.length);
  for (const i of took) {
    (ctx.s.party[i] as RunMember).xp += each;
    ctx.events.push({ type: "xpGained", member: i, xp: each });
  }
}

function giveLoot(ctx: Ctx, table: string, source: "fight" | "chest"): void {
  const loot = rollLoot(ctx.content, table, ctx.rng);
  ctx.s.pack.items.push(...loot.items);
  ctx.s.pack.materials = addCounts(ctx.s.pack.materials, loot.materials);
  ctx.s.supplies = addCounts(ctx.s.supplies, loot.supplies);
  ctx.events.push({ type: "lootFound", source, ...JSON.parse(JSON.stringify(loot)) });
}

function endRun(ctx: Ctx, outcome: "extracted" | "wiped"): void {
  ctx.s.outcome = outcome;
  ctx.s.fight = null;
  ctx.events.push({ type: "runEnded", outcome });
}

// ---------------------------------------------------------------------------
// Commands

const move: Handler<"move"> = (ctx, { to }) => {
  const s = ctx.s;
  if (s.fight) {
    return `The party is fighting in ${roomName(ctx, s.fight.room)}: win the fight or flee first.`;
  }
  const here = roomOf(ctx, s.at);
  if (!(to in s.rooms) || !here.links.includes(to)) {
    return `There is no door from ${roomName(ctx, s.at)} to that room.`;
  }
  const minutes = ctx.content.rules.run.minutes.move;
  addMinutes(ctx, minutes);
  s.from = s.at;
  s.at = to;
  ctx.events.push({ type: "moved", from: s.from, to, minutes });
  const room = roomOf(ctx, to);
  room.visited = true;
  see(ctx, [to, ...room.links]);
  if (room.encounter !== undefined && !room.cleared) {
    const seed = ctx.rng.int(0, 0x7fffffff);
    s.fight = { room: to, seed };
    ctx.events.push({ type: "fightStarted", room: to, encounter: room.encounter, seed });
  }
  return null;
};

const endFight: Handler<"endFight"> = (ctx, { report }) => {
  const s = ctx.s;
  if (!s.fight) return "There is no fight to end.";
  const problem = reportProblem(ctx, report);
  if (problem) return problem;
  const leader = report.party[0] as { downed: boolean };
  if (report.winner === "monsters" && !leader.downed) {
    return `The fight is not lost while ${nameOf(s.party[0] as RunMember)} stands: win it or flee.`;
  }
  const roomId = s.fight.room;
  const room = roomOf(ctx, roomId);
  const took = fighters(s);
  const downed = takeWounds(ctx, report, took);
  const minutes = fightMinutes(ctx, report.seconds);
  addMinutes(ctx, minutes);
  shareXp(ctx, report, took);

  if (report.winner === "monsters") {
    // D25: the leader is down. D2: the pack is lost; the XP is kept.
    for (const i of s.party.flatMap((m, j) => (m.downed ? [j] : []))) {
      injure(ctx, i, `Downed when the party fell in ${roomName(ctx, roomId)}.`);
    }
    endRun(ctx, "wiped");
    return null;
  }

  s.fight = null;
  room.cleared = true;
  ctx.events.push({ type: "fightWon", room: roomId, minutes });
  for (const i of downed) {
    const member = s.party[i] as RunMember;
    member.downed = false;
    member.hp = shareOf(
      memberMaxHp(ctx.content, member.build),
      ctx.content.rules.run.downedHpAfterWin,
    );
    ctx.events.push({ type: "stoodUp", member: i, hp: member.hp });
  }
  const template = templateOf(ctx, room);
  if (template?.fightLoot) giveLoot(ctx, template.fightLoot, "fight");
  if (template?.boss && !s.complete) {
    s.complete = true;
    ctx.events.push({ type: "runComplete", room: roomId });
  }
  return null;
};

const flee: Handler<"flee"> = (ctx, { report }) => {
  const s = ctx.s;
  if (!s.fight) return "There is no fight to flee.";
  const problem = reportProblem(ctx, report);
  if (problem) return problem;
  const leader = s.party[0] as RunMember;
  if ((report.party[0] as { downed: boolean }).downed) {
    return `${nameOf(leader)} is down: the fight is lost.`;
  }
  const roomId = s.fight.room;
  const took = fighters(s);
  const downed = takeWounds(ctx, report, took);
  addMinutes(ctx, fightMinutes(ctx, report.seconds));

  // D16: a share of the pack's items (rounded up) is left behind, chosen at random.
  const lose = Math.ceil(s.pack.items.length * ctx.content.rules.run.fleeLootLost);
  const order = ctx.rng.shuffle(s.pack.items.map((_, i) => i));
  const dropped = new Set(order.slice(0, lose));
  const lost = s.pack.items.filter((_, i) => dropped.has(i));
  s.pack.items = s.pack.items.filter((_, i) => !dropped.has(i));

  const back = s.from ?? s.entrance;
  s.fight = null;
  s.at = back;
  s.from = roomId;
  const minutes = ctx.content.rules.run.minutes.move;
  addMinutes(ctx, minutes);
  ctx.events.push({ type: "fled", room: roomId, to: back, lost });
  ctx.events.push({ type: "moved", from: roomId, to: back, minutes });
  for (const i of downed) injure(ctx, i, `Downed while fleeing ${roomName(ctx, roomId)}.`);
  return null;
};

const openChest: Handler<"openChest"> = (ctx) => {
  const refused = inFight(ctx, "open a chest");
  if (refused) return refused;
  const room = roomOf(ctx, ctx.s.at);
  const template = templateOf(ctx, room);
  if (!room.chest || !template?.chest) return `There is no chest in ${roomName(ctx, room.id)}.`;
  if (room.chest.opened) {
    return `The chest in ${roomName(ctx, room.id)} is already open.`;
  }
  room.chest.opened = true;
  ctx.events.push({ type: "chestOpened", room: room.id });
  giveLoot(ctx, template.chest.loot, "chest");
  return null;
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
    if (!member.downed && member.hp >= max) return `${nameOf(member)} is already at full health.`;
    const amount = shareOf(max, use.hpShare);
    if (member.downed) {
      member.downed = false;
      member.hp = 0;
      heal(ctx, command.member, amount);
      ctx.events.push({ type: "stoodUp", member: command.member, hp: member.hp });
    } else {
      heal(ctx, command.member, amount);
    }
  } else if (use.kind === "rest") {
    if (!s.party.some((m) => needsHealing(ctx, m))) {
      return "Everyone standing is already at full health.";
    }
    rest(ctx, use.hpShare);
  } else {
    const room = roomOf(ctx, s.at);
    if (room.surveyed) return `${capitalise(roomName(ctx, room.id))} has already been surveyed.`;
    room.surveyed = true;
    s.pack.surveys++;
    addMinutes(ctx, ctx.content.rules.run.minutes.survey);
    see(ctx, room.links);
    ctx.events.push({ type: "surveyed", room: room.id, rooms: [...room.links] });
  }
  s.supplies[supply.id] = left - 1;
  ctx.events.push({ type: "supplyUsed", supply: supply.id, left: left - 1 });
  return null;
};

const camp: Handler<"camp"> = (ctx) => {
  const refused = inFight(ctx, "rest");
  if (refused) return refused;
  const room = roomOf(ctx, ctx.s.at);
  if (!templateOf(ctx, room)?.camp) return `There is no camp in ${roomName(ctx, room.id)}.`;
  if (room.campUsed) return "The party has already rested at this camp.";
  if (!ctx.s.party.some((m) => needsHealing(ctx, m))) {
    return "Everyone standing is already at full health.";
  }
  // A camp's rest is worth a rest supply's (the first one in supplies.json).
  const restSupply = ctx.content.supplies.find((sup) => sup.use.kind === "rest");
  const share = restSupply?.use.kind === "rest" ? restSupply.use.hpShare : 1;
  room.campUsed = true;
  rest(ctx, share);
  return null;
};

/** Sets a member's new build; HP never stays above the new max HP. */
function rebuild(ctx: Ctx, index: number, build: RunMember["build"]): void {
  const member = ctx.s.party[index] as RunMember;
  member.build = build;
  member.hp = Math.min(member.hp, memberMaxHp(ctx.content, build));
}

/** Build problems the change introduced, from the build rules. */
const newProblems = (ctx: Ctx, before: RunMember["build"], after: RunMember["build"]): string[] => {
  const old = new Set(validateBuild(ctx.content, before));
  return validateBuild(ctx.content, after).filter((p) => !old.has(p));
};

const equip: Handler<"equip"> = (ctx, command) => {
  const refused = inFight(ctx, "change gear");
  if (refused) return refused;
  const s = ctx.s;
  const instance = Number.isInteger(command.item) ? s.pack.items[command.item] : undefined;
  if (!instance) return "There is no such item in the pack.";
  const member = memberAt(ctx, command.member);
  if (!member) return "There is no such member in the party.";
  const cant = (why: string) =>
    `${nameOf(member)} can't wear the ${itemName(ctx, instance)}: ${why}`;
  const edit = withItem(ctx.content, member.build, instance);
  if (!edit.ok) return cant(edit.error);
  const problem = newProblems(ctx, member.build, edit.build)[0];
  if (problem) return cant(problem);

  const replaced = member.build.equipment.filter((e) => !edit.build.equipment.includes(e));
  s.pack.items.splice(command.item, 1);
  s.pack.items.push(...replaced);
  rebuild(ctx, command.member, edit.build);
  ctx.events.push({
    type: "equipped",
    member: command.member,
    item: { ...instance, affixes: [...instance.affixes] },
    replaced: JSON.parse(JSON.stringify(replaced)),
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
  if (!instance) return `${nameOf(member)} wears no such item.`;
  const cant = (why: string) =>
    `${nameOf(member)} can't take off the ${itemName(ctx, instance)}: ${why}`;
  const edit = withoutItem(ctx.content, member.build, command.item);
  if (!edit.ok) return cant(edit.error);
  const problem = newProblems(ctx, member.build, edit.build)[0];
  if (problem) return cant(problem);
  ctx.s.pack.items.push(instance);
  rebuild(ctx, command.member, edit.build);
  ctx.events.push({
    type: "unequipped",
    member: command.member,
    item: { ...instance, affixes: [...instance.affixes] },
  });
  return null;
};

const disassemble: Handler<"disassemble"> = (ctx, command) => {
  const refused = inFight(ctx, "break gear down");
  if (refused) return refused;
  const s = ctx.s;
  const instance = Number.isInteger(command.item) ? s.pack.items[command.item] : undefined;
  if (!instance) return "There is no such item in the pack.";
  const materials = salvageOf(ctx.content, instance);
  s.pack.items.splice(command.item, 1);
  s.pack.materials = addCounts(s.pack.materials, materials);
  ctx.events.push({ type: "disassembled", item: instance, materials: { ...materials } });
  return null;
};

const extract: Handler<"extract"> = (ctx) => {
  const refused = inFight(ctx, "leave");
  if (refused) return refused;
  endRun(ctx, "extracted");
  return null;
};
