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
  type Signs,
  type Trap,
} from "@dungeonsurge/content";
import {
  HEX_DIRECTIONS,
  hexDistance,
  hexEquals,
  hexesWithin,
  hexKey,
  hexNeighbors,
  type Hex,
} from "../hex.ts";
import { hexToWorld, worldToHex } from "../space.ts";
import { passivesOf } from "../combat/context.ts";
import { startFight } from "./fight.ts";
import { isWalkable, seesHex } from "./geometry.ts";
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
import type { DungeonMap, PlacedProp, RunInput, RunMember, RunState } from "./types.ts";

const propOf = (content: Content, placed: PlacedProp): Prop | undefined =>
  indexContent(content).props.get(placed.prop);

const placedAt = (ctx: Ctx, id: string): PlacedProp | undefined =>
  ctx.s.map.props.find((p) => p.id === id);

/** How straight somebody has to walk at a wall to lean on it, rather than along it (a cosine). */
const STRAIGHT = 0.8;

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

/** How many times as often somebody notices things, by their passive skills. */
const keenness = (content: Content, { build }: RunMember): number =>
  passivesOf(content, build.skills).reduce(
    (sum, p) => sum + (p.type === "notice" ? p.bonus : 0),
    1,
  );

/** How many things of a map nobody has noticed yet. */
export const hiddenIn = (content: Content, map: DungeonMap): number =>
  look(content, map).hidden.length;

/**
 * Whoever has something hidden in sight close by may notice it, as well as it is hidden (hiding.json). A companion may
 * stop at what gives it away, and wonder. `dt`: the seconds that pass.
 */
export function noticeThings(ctx: Ctx, dt: number): void {
  const { content } = ctx;
  const levels = indexContent(content).hiding;
  for (const placed of look(content, ctx.s.map).hidden) {
    const hidden = propOf(content, placed)?.hidden;
    const level = levels.get(hidden?.level ?? "");
    if (!hidden || !level) continue;
    const far = ctx.s.party.map((m) => (m.downed ? Infinity : hexDistance(hexOf(m), placed.hex)));
    /** The first member with whom it happens, by the chance each has. */
    const first = (
      of: (m: RunMember) => { radius: number; chance: number } | undefined,
      times: (m: RunMember) => number = () => 1,
    ) =>
      ctx.s.party.findIndex((m, i) => {
        const may = of(m);
        if (!may || far[i]! > may.radius) return false;
        if (!seesHex(content, ctx.s.map, hexOf(m), placed.hex)) return false;
        return ctx.rng.chance(1 - (1 - Math.min(1, may.chance * times(m))) ** dt);
      });
    const member = first(
      (m) =>
        hidden.eye !== undefined && m.build.craft === hidden.eye
          ? (level.eye ?? level.notice)
          : level.notice,
      (m) => keenness(content, m),
    );
    if (member >= 0) {
      if (uncover(ctx, placed)) ctx.events.push({ type: "noticed", member, prop: placed.id });
      continue;
    }
    if (placed.felt || hidden.hunch === undefined) continue;
    // The player's own character says nothing: that is for the player to think.
    const feels = first((m) => (m === ctx.s.party[0] ? undefined : level.hunch));
    if (feels < 0) continue;
    wonder(ctx, feels, placed, hidden.signs);
    patchProp(ctx, placed.id, { felt: true });
    ctx.events.push({ type: "hunch", member: feels, line: by(ctx, hidden.hunch, feels) });
  }
}

/** Companion `i` stops for a moment and turns to the nearest sign of something hidden, not to the thing itself. */
function wonder(ctx: Ctx, i: number, placed: PlacedProp, { props }: Signs): void {
  const { s } = ctx;
  const member = s.party[i] as RunMember;
  const far = (p: PlacedProp) => hexDistance(p.hex, hexOf(member));
  const sign = s.map.props
    .filter((p) =>
      props.some((o) => o.prop === p.prop && hexDistance(p.hex, placed.hex) <= o.within),
    )
    .sort((a, b) => far(a) - far(b))[0];
  if (!sign) return;
  const at = hexToWorld(sign.hex);
  const [x, y] = [at.x - member.pos.x, at.y - member.pos.y];
  if (Math.hypot(x, y) > 0.1) setMember(ctx, i, { angle: Math.atan2(y, x) });
  const roam = s.roam[i];
  if (roam)
    s.roam[i] = { ...roam, busyUntil: s.time + ctx.content.rules.run.explore.interactSeconds };
}

/**
 * The leader lays a hand on the wall: walking straight against it for a moment (`explore.lean`), or walking up to it
 * after a tap on it or right beside it, finds the hidden door that is there. `goal`: where they were on their way to.
 */
export function leanOnWalls(ctx: Ctx, input: RunInput, goal: Hex | null): void {
  const { s, content } = ctx;
  const { pos } = s.party[0] as RunMember;
  const at = worldToHex(pos);
  const { move } = input;
  const force = move ? Math.hypot(move.x, move.y) : 0;
  /** A tap on a wall, and they have got there. */
  const tapped =
    force === 0 && s.goal === null && goal && hexDistance(goal, at) === 1 ? goal : null;
  const against = (p: PlacedProp): boolean => {
    if (!propOf(content, p)?.blocksMove) return false;
    if (tapped) return hexDistance(p.hex, tapped) <= 1 && !isWalkable(content, s.map, tapped);
    if (!move || force === 0 || hexDistance(p.hex, at) !== 1) return false;
    const wall = hexToWorld(p.hex);
    const [x, y] = [wall.x - pos.x, wall.y - pos.y];
    return (x * move.x + y * move.y) / (Math.hypot(x, y) * force) > STRAIGHT;
  };
  const placed = look(content, s.map).hidden.find(against);
  if (!placed) {
    s.leaning = null;
    return;
  }
  if (force > 0) {
    if (s.leaning?.prop !== placed.id) s.leaning = { prop: placed.id, since: s.time };
    if (s.time - s.leaning.since < content.rules.run.explore.lean.seconds) return;
  }
  s.leaning = null;
  if (uncover(ctx, placed)) ctx.events.push({ type: "noticed", member: 0, prop: placed.id });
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

/** The hexes a trap hits: all around it, or, for one that strikes in a line, its row up to the next wall. */
export function trapReach(content: Content, map: DungeonMap, placed: PlacedProp): Hex[] {
  const trap = trapAt(content, placed);
  if (!trap) return [];
  if (trap.line === undefined) return hexesWithin(placed.hex, trap.radius);
  const out = [placed.hex];
  // `faces` counts clockwise.
  const step = HEX_DIRECTIONS[(6 - (placed.faces ?? 1)) % 6] as Hex;
  for (const way of [1, -1])
    for (let k = 1; k <= trap.line; k++) {
      const next = { q: placed.hex.q + step.q * k * way, r: placed.hex.r + step.r * k * way };
      if (!isWalkable(content, map, next)) break;
      out.push(next);
    }
  return out;
}

/** What traps have left in the air hurts whoever stands in it, until it is gone. */
function driftClouds(ctx: Ctx): void {
  const { s } = ctx;
  if (s.clouds.length === 0) return;
  const traps = indexContent(ctx.content).traps;
  s.clouds = s.clouds.flatMap((c) => {
    const cloud = traps.get(c.trap)?.cloud;
    if (!cloud || s.time >= c.until) return [];
    if (s.time < c.bitesAt) return [c];
    s.party.forEach((m, i) => {
      if (hexDistance(hexOf(m), c.at) <= cloud.radius) hurt(ctx, i, cloud.harm);
    });
    return [{ ...c, bitesAt: round(c.bitesAt + cloud.every) }];
  });
}

/** Traps whose moment has come hurt everybody still close to them. */
export function springTraps(ctx: Ctx): void {
  const { content, s } = ctx;
  driftClouds(ctx);
  for (const placed of look(content, s.map).traps) {
    if (placed.goesOffAt === undefined || placed.goesOffAt > s.time) continue;
    const trap = trapAt(content, placed) as Trap;
    const hit = trapReach(content, s.map, placed);
    spend(ctx, placed, trap.leaves.sprung);
    if (trap.cloud)
      s.clouds = [
        ...s.clouds,
        {
          trap: trap.id,
          at: placed.hex,
          bitesAt: round(s.time + trap.cloud.every),
          until: round(s.time + trap.cloud.seconds),
        },
      ];
    ctx.events.push({ type: "trapSprung", prop: placed.id, trap: trap.id });
    s.party.forEach((m, i) => {
      if (hit.some((h) => hexEquals(h, hexOf(m)))) hurt(ctx, i, trap.harm);
    });
  }
}

/** A fight begins: whatever was about to go off does so in the turmoil, and hits nobody. The air clears. */
export function settleTraps(ctx: Ctx): void {
  ctx.s.leaning = null;
  ctx.s.clouds = [];
  for (const placed of look(ctx.content, ctx.s.map).traps)
    if (placed.goesOffAt !== undefined)
      spend(ctx, placed, (trapAt(ctx.content, placed) as Trap).leaves.sprung);
}

/** Whether a hex is about to be hit by a trap that somebody has stepped on, or lies in what one has left. */
export function isInDanger(content: Content, state: RunState, hex: Hex): boolean {
  const { traps } = indexContent(content);
  return (
    state.clouds.some((c) => hexDistance(c.at, hex) <= (traps.get(c.trap)?.cloud?.radius ?? -1)) ||
    look(content, state.map).traps.some(
      (p) =>
        p.goesOffAt !== undefined &&
        (trapReach(content, state.map, p).some((h) => hexEquals(h, hex)) ||
          hexDistance(p.hex, hex) <= (trapAt(content, p)?.cloud?.radius ?? -1)),
    )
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
