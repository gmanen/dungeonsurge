/**
 * What the dungeon keeps to itself, while the party explores: noticing what is
 * hidden, traps underfoot, doors that open, and odd encounters. What there is,
 * and what it does, is data (props, traps and events.json); where it lies is
 * the generator's business (map/secrets.ts).
 */
import {
  indexContent,
  type Content,
  type DungeonEvent,
  type EventEffect,
  type Prop,
  type Trap,
} from "@dungeonsurge/content";
import { hexDistance, hexEquals, hexKey, hexNeighbors, type Hex } from "../hex.ts";
import { worldToHex } from "../space.ts";
import { startFight } from "./fight.ts";
import { seesHex } from "./geometry.ts";
import { addCounts } from "./loot.ts";
import { memberMaxHp, shareOf } from "./party.ts";
import {
  addExplored,
  find,
  giveLoot,
  heal,
  memberName,
  patchProp,
  patchRoom,
  round,
  setMember,
  type Ctx,
} from "./shared.ts";
import { pickWeighted } from "./weighted.ts";
import type { DungeonMap, PlacedProp, RunMember, RunState } from "./types.ts";

const propOf = (content: Content, placed: PlacedProp): Prop | undefined =>
  indexContent(content).props.get(placed.prop);

const placedAt = (ctx: Ctx, id: string): PlacedProp | undefined =>
  ctx.s.map.props.find((p) => p.id === id);

const hexOf = (member: RunMember): Hex => worldToHex(member.pos);

/** What the props of a map are to these rules, looked up once for as long as none of them changes. */
interface Known {
  hidden: PlacedProp[];
  /** Traps nobody has set off or taken apart, noticed or not. */
  traps: PlacedProp[];
  /** What is found as soon as it is seen. */
  finds: PlacedProp[];
}
const known = new WeakMap<DungeonMap["props"], Known>();

function look(content: Content, map: DungeonMap): Known {
  let found = known.get(map.props);
  if (!found) {
    const of = (is: (p: Prop) => unknown) =>
      map.props.filter((placed) => {
        const prop = propOf(content, placed);
        return prop && is(prop);
      });
    found = {
      hidden: of((p) => p.hidden),
      traps: map.props.filter((placed) => trapAt(content, placed)),
      finds: of((p) => p.find),
    };
    known.set(map.props, found);
  }
  return found;
}

/** The trap a prop is, noticed or not. */
function trapAt(content: Content, placed: PlacedProp): Trap | undefined {
  const index = indexContent(content);
  const prop = index.props.get(placed.prop);
  const seen = prop?.hidden ? index.props.get(prop.hidden.becomes) : prop;
  return index.traps.get(seen?.trap ?? "");
}

/** The first standing member of a craft, as its place in the party; -1 when there is none. */
export const crafterOf = (state: RunState, craft: string): number =>
  state.party.findIndex((m) => !m.downed && m.build.craft === craft);

// ---------------------------------------------------------------------------
// Noticing

/** A hidden prop turns out to be what it is. Returns whether it was hidden. */
function uncover(ctx: Ctx, placed: PlacedProp): boolean {
  const becomes = propOf(ctx.content, placed)?.hidden?.becomes;
  if (becomes === undefined) return false;
  patchProp(ctx, placed.id, { prop: becomes });
  find(ctx, indexContent(ctx.content).props.get(becomes)?.find, placed.hex);
  return true;
}

/**
 * Whoever has something hidden in sight close by may notice it (`explore.notice`): each member has a chance every
 * second, and somebody with an eye for it a better one from farther off. `dt`: the seconds that pass.
 */
export function noticeThings(ctx: Ctx, dt: number): void {
  const { content } = ctx;
  const { notice } = content.rules.run.explore;
  for (const placed of look(content, ctx.s.map).hidden) {
    const eye = propOf(content, placed)?.hidden?.eye;
    const member = ctx.s.party.findIndex((m) => {
      if (m.downed) return false;
      const { radius, chance } = eye && m.build.craft === eye ? notice.eye : notice;
      const at = hexOf(m);
      if (hexDistance(at, placed.hex) > radius) return false;
      if (!seesHex(content, ctx.s.map, at, placed.hex)) return false;
      return ctx.rng.chance(1 - (1 - chance) ** dt);
    });
    if (member < 0 || !uncover(ctx, placed)) continue;
    ctx.events.push({ type: "noticed", member, prop: placed.id });
  }
}

/** What is worth telling is found once the party sees it. `visible`: the hexes in its sight. */
export function findInSight(ctx: Ctx, visible: ReadonlySet<string>): void {
  for (const placed of look(ctx.content, ctx.s.map).finds)
    if (visible.has(hexKey(placed.hex))) find(ctx, propOf(ctx.content, placed)?.find, placed.hex);
}

/** Everything hidden of those is known from now on, and on the map. */
function reveal(ctx: Ctx, hidden: readonly PlacedProp[]): void {
  const shown = hidden.filter((placed) => uncover(ctx, placed));
  if (shown.length === 0) return;
  addExplored(
    ctx,
    shown.map((p) => hexKey(p.hex)),
  );
  ctx.events.push({ type: "revealed", props: shown.map((p) => p.id) });
}

/** A survey finds everything hidden in a room, and in the walls around it. */
export function searchRoom(ctx: Ctx, room: string): void {
  const own = new Set(ctx.s.map.rooms[room]?.hexes);
  reveal(
    ctx,
    look(ctx.content, ctx.s.map).hidden.filter((p) =>
      [p.hex, ...hexNeighbors(p.hex)].some((h) => own.has(hexKey(h))),
    ),
  );
}

// ---------------------------------------------------------------------------
// Traps

/** Takes health outside of fights, but never the last of it. */
function hurt(ctx: Ctx, index: number, share: number): void {
  const member = ctx.s.party[index] as RunMember;
  const amount = Math.min(member.hp - 1, shareOf(memberMaxHp(ctx.content, member.build), share));
  if (member.downed || amount <= 0) return;
  setMember(ctx, index, { hp: member.hp - amount });
  ctx.events.push({ type: "hurt", member: index, amount, hp: member.hp - amount });
}

/** The leader has walked from one hex to another: a trap there begins to go off. Companions walk round. */
export function stepOnTraps(ctx: Ctx, from: Hex): void {
  const at = hexOf(ctx.s.party[0] as RunMember);
  if (hexEquals(from, at)) return;
  const placed = look(ctx.content, ctx.s.map).traps.find((p) => hexEquals(p.hex, at));
  const trap = placed && trapAt(ctx.content, placed);
  if (!placed || !trap || placed.goesOffAt !== undefined) return;
  uncover(ctx, placed);
  patchProp(ctx, placed.id, { goesOffAt: round(ctx.s.time + trap.delay) });
  ctx.events.push({
    type: "trapStepped",
    prop: placed.id,
    trap: trap.id,
    seconds: trap.delay,
    radius: trap.radius,
  });
}

const spend = (ctx: Ctx, placed: PlacedProp, prop: string): void => {
  const { goesOffAt: _, ...rest } = placedAt(ctx, placed.id) ?? placed;
  ctx.s.map = {
    ...ctx.s.map,
    props: ctx.s.map.props.map((p) => (p.id === placed.id ? { ...rest, prop } : p)),
  };
};

/** Traps whose moment has come hurt everybody still close to them. */
export function springTraps(ctx: Ctx): void {
  const { content, s } = ctx;
  for (const placed of look(content, s.map).traps) {
    if (placed.goesOffAt === undefined || placed.goesOffAt > s.time) continue;
    const trap = trapAt(content, placed) as Trap;
    spend(ctx, placed, trap.leaves.sprung);
    ctx.events.push({ type: "trapSprung", prop: placed.id, trap: trap.id });
    s.party.forEach((m, i) => {
      if (hexDistance(hexOf(m), placed.hex) <= trap.radius) hurt(ctx, i, trap.harm);
    });
  }
}

/** A fight begins: whatever was about to go off does so in the turmoil, and hits nobody. */
export function settleTraps(ctx: Ctx): void {
  for (const placed of look(ctx.content, ctx.s.map).traps)
    if (placed.goesOffAt !== undefined)
      spend(ctx, placed, (trapAt(ctx.content, placed) as Trap).leaves.sprung);
}

/** Whether a hex is about to be hit by a trap that somebody has stepped on. */
export function isInDanger(content: Content, state: RunState, hex: Hex): boolean {
  return look(content, state.map).traps.some(
    (p) =>
      p.goesOffAt !== undefined && hexDistance(p.hex, hex) <= (trapAt(content, p)?.radius ?? 0),
  );
}

// ---------------------------------------------------------------------------
// Using them

/** "a blacksmith", "an alchemist". */
function aCrafter(content: Content, craft: string): string {
  const name = (indexContent(content).crafts.get(craft)?.name ?? craft).toLowerCase();
  return `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`;
}

const by = (ctx: Ctx, text: string, member: number): string =>
  text.replaceAll("{name}", memberName(ctx.s.party[member] as RunMember));

/** Takes a trap apart that somebody has noticed. Returns why not, if it can't be done. */
export function disarm(ctx: Ctx, placed: PlacedProp, trap: Trap): string | null {
  if (placed.goesOffAt !== undefined) return "It is about to go off. Get away from it!";
  const member = crafterOf(ctx.s, trap.craft);
  if (member < 0)
    return `Only ${aCrafter(ctx.content, trap.craft)} could take this apart. Walk around it.`;
  spend(ctx, placed, trap.leaves.disarmed);
  const line = by(ctx, trap.lines.disarmed, member);
  ctx.events.push({ type: "trapDisarmed", prop: placed.id, trap: trap.id, member, line });
  giveLoot(ctx, trap.salvage, "trap");
  return null;
}

/** Opens a way that was shut. Returns why not, if it can't be done. */
export function open(ctx: Ctx, placed: PlacedProp, door: NonNullable<Prop["door"]>): string | null {
  const member = door.craft === undefined ? 0 : crafterOf(ctx.s, door.craft);
  if (member < 0)
    return `Only ${aCrafter(ctx.content, door.craft as string)} gets this open, and there is none in the party.`;
  patchProp(ctx, placed.id, { prop: door.opens });
  const room = Object.values(ctx.s.map.rooms).find((r) => r.behind?.door === placed.id);
  const from = ctx.s.map.rooms[room?.behind?.from ?? ""];
  if (room && from) {
    patchRoom(ctx, room.id, { links: [...room.links, from.id] });
    patchRoom(ctx, from.id, { links: [...from.links, room.id] });
  }
  ctx.events.push({
    type: "opened",
    prop: placed.id,
    member,
    line: by(ctx, door.line, member),
    rooms: room && from ? [from.id, room.id] : [],
  });
  return null;
}

/** Whether the party has what a choice takes. */
export function canChoose(state: RunState, choice: DungeonEvent["choices"][number]): boolean {
  const { needs } = choice;
  if (!needs) return true;
  return "supply" in needs
    ? (state.supplies[needs.supply] ?? 0) > 0
    : crafterOf(state, needs.craft) >= 0;
}

/** `answer`: the party does one of the things an odd encounter offers, and something comes of it, once. */
export function answer(
  ctx: Ctx,
  placed: PlacedProp,
  event: DungeonEvent,
  at: number,
): string | null {
  const { content, s } = ctx;
  if (placed.used) return "There is nothing more to do here.";
  const choice = event.choices[at];
  if (!choice) return "That is not something the party can do here.";
  const { needs } = choice;
  if (!canChoose(s, choice)) {
    if (needs && "craft" in needs) return `Only ${aCrafter(content, needs.craft)} can do that.`;
    const supply = needs && indexContent(content).supplies.get(needs.supply)?.name;
    return `The party has no ${supply ?? "such thing"} left.`;
  }
  const member = needs && "craft" in needs ? crafterOf(s, needs.craft) : 0;
  if (needs && "supply" in needs) {
    const left = (s.supplies = addCounts(s.supplies, { [needs.supply]: -1 }))[needs.supply] ?? 0;
    ctx.events.push({ type: "supplyUsed", supply: needs.supply, left });
  }
  const outcome = pickWeighted(ctx.rng, choice.outcomes, (o) => o.weight);
  patchProp(ctx, placed.id, { used: true });
  ctx.events.push({
    type: "answered",
    prop: placed.id,
    event: event.id,
    choice: at,
    member,
    text: by(ctx, outcome.text, member),
  });
  find(ctx, event.find, placed.hex);
  // Whoever was waiting comes last: by then the rest is done.
  const late = (e: EventEffect) => Number(e.kind === "ambush");
  for (const effect of [...outcome.effects].sort((a, b) => late(a) - late(b)))
    apply(ctx, placed, effect, member);
  return null;
}

function apply(ctx: Ctx, placed: PlacedProp, effect: EventEffect, member: number): void {
  const { content, s } = ctx;
  switch (effect.kind) {
    case "loot":
      return giveLoot(ctx, effect.loot, "event");
    case "heal":
      return s.party.forEach((m, i) => {
        if (!m.downed) heal(ctx, i, shareOf(memberMaxHp(content, m.build), effect.share));
      });
    case "harm":
      return hurt(ctx, member, effect.share);
    case "reveal":
      return reveal(ctx, look(content, s.map).hidden);
    case "disarm": {
      const { traps } = look(content, s.map);
      for (const p of traps) {
        uncover(ctx, p);
        spend(ctx, p, (trapAt(content, p) as Trap).leaves.disarmed);
      }
      if (traps.length > 0) ctx.events.push({ type: "trapsDead" });
      return;
    }
    case "ambush": {
      const group = s.groups.find((g) => g.state === "hidden" && g.event === placed.id);
      if (group) startFight(ctx, group.id);
      return;
    }
  }
}
