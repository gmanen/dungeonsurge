/**
 * One step of exploring: the leader walks, the companions follow, sight
 * updates the auto-map, companions toy with the props they like, and a
 * monster group that sees the party starts a fight.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { hexToWorld, worldToHex } from "../space.ts";
import type { Vec } from "../space.ts";
import { buildUnitSpec } from "../character/build.ts";
import { walkSpeed } from "../combat/formulas.ts";
import { isOpen, nearestOpen, nextStep, walkSteps, type WalkGrid } from "../grid.ts";
import { hexDistance, hexEquals, hexFromKey, hexKey, hexNeighbors, type Hex } from "../hex.ts";
import { notices, startFight } from "./fight.ts";
import { isBarred } from "./meeting.ts";
import { carefulGrid, walkGrid } from "./paths.ts";
import { isInDanger, leanOnWalls, noticeThings, springTraps, stepOnTraps } from "./secrets.ts";
import { memberName, propName, roomAt, type Ctx } from "./shared.ts";
import { seen, sightKey, updateSight } from "./sight.ts";
import type { PlacedProp, Roam, RunEvent, RunInput, RunMember, RunState } from "./types.ts";

/** Longest stretch a body moves in one go, so it never jumps over a hex (as in fights). */
const SUBSTEP = 0.1;
const EPS = 1e-6;
/** How much faster than usual a companion goes who is left behind. */
const HURRY = 1.5;

/** `dt`: the seconds that pass. */
export function stepExplore(ctx: Ctx, input: RunInput, dt: number): void {
  const { content } = ctx;
  const before = sightKey(ctx.s);
  const grid = walkGrid(content, ctx.s.map);
  const from = ctx.s.party[0] as RunMember;
  const goal = input.goTo === undefined ? ctx.s.goal : input.goTo;
  const pace = input.sprint ? sprintingSpeed : walkingSpeed;
  walkLeader(ctx, grid, input, pace(content, from.build) * dt);
  holdBack(ctx, from);
  leanOnWalls(ctx, input, goal);
  ctx.s.sprinting = input.sprint === true && ctx.s.party[0]?.pos !== from.pos;
  stepOnTraps(ctx, worldToHex(from.pos));
  follow(ctx, grid, dt);
  if (sightKey(ctx.s) !== before) updateSight(ctx);
  if (!ctx.s.sprinting) noticeThings(ctx, dt);
  springTraps(ctx);
  detect(ctx);
}

/** People who wait to be spoken to stand in the way: the leader stays on their side. */
function holdBack(ctx: Ctx, from: RunMember): void {
  const { s } = ctx;
  const leader = s.party[0] as RunMember;
  if (!s.meeting || !isBarred(s, worldToHex(leader.pos))) return;
  s.party[0] = from;
  s.goal = null;
  ctx.events.push({ type: "heldBack", room: s.meeting.room });
}

// ---------------------------------------------------------------------------
// Walking

const speeds = new WeakMap<CharacterBuild, number>();

/** Hexes a second a character walks at while exploring: its speed in fights times `explore.walkFactor`. */
export function walkingSpeed(content: Content, build: CharacterBuild): number {
  let speed = speeds.get(build);
  if (speed === undefined) {
    speed =
      walkSpeed(content, buildUnitSpec(content, build).stats) *
      content.rules.run.explore.walkFactor;
    speeds.set(build, speed);
  }
  return speed;
}

/** Hexes a second a character sprints at while exploring. */
export function sprintingSpeed(content: Content, build: CharacterBuild): number {
  const { walkFactor, sprintFactor } = content.rules.run.explore;
  return (walkingSpeed(content, build) / walkFactor) * sprintFactor;
}

/** Moves a point by `length` along `dir` without entering rock or blocking props, sliding along walls. */
export function walkBody(grid: WalkGrid, pos: Vec, dir: Vec, length: number): Vec {
  const len = Math.hypot(dir.x, dir.y);
  if (len <= EPS || length <= EPS) return pos;
  const ux = dir.x / len;
  const uy = dir.y / len;
  let p = pos;
  let left = length;
  while (left > EPS) {
    const d = Math.min(SUBSTEP, left);
    left -= d;
    const tries = [
      { x: ux * d, y: uy * d },
      ...[
        { x: ux * d, y: 0 },
        { x: 0, y: uy * d },
      ].sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y)),
    ];
    const here = worldToHex(p);
    const next = tries
      .filter((t) => Math.hypot(t.x, t.y) > EPS)
      .map((t) => ({ x: p.x + t.x, y: p.y + t.y }))
      .find((q) => {
        const h = worldToHex(q);
        return hexEquals(h, here) || (hexDistance(h, here) === 1 && isOpen(grid, h));
      });
    if (!next) break;
    p = next;
  }
  return p;
}

function moveMember(ctx: Ctx, grid: WalkGrid, index: number, dir: Vec, length: number): void {
  const member = ctx.s.party[index] as RunMember;
  const pos = walkBody(grid, member.pos, dir, length);
  if (pos === member.pos) return;
  ctx.s.party[index] = { ...member, pos, angle: Math.atan2(dir.y, dir.x) };
}

/** Which way to walk to get into the middle of `to` from `pos`. */
const towards = (pos: Vec, to: Hex): Vec => {
  const c = hexToWorld(to);
  return { x: c.x - pos.x, y: c.y - pos.y };
};

/** `length`: how far the leader gets in this step. */
/** Where to walk to get to a place: up to the foot of a wall, to the place itself otherwise. */
function footOf(grid: WalkGrid, from: Hex, to: Hex): Hex | null {
  if (grid.cell(to) >= 0) return to;
  const steps = (h: Hex) => walkSteps(grid, from, h);
  const feet = hexNeighbors(to).filter((h) => isOpen(grid, h) && steps(h) >= 0);
  return feet.sort((a, b) => steps(a) - steps(b))[0] ?? null;
}

function walkLeader(ctx: Ctx, grid: WalkGrid, input: RunInput, length: number): void {
  const s = ctx.s;
  const leader = s.party[0] as RunMember;
  if (input.goTo !== undefined) s.goal = input.goTo === null ? null : { ...input.goTo };
  const move = input.move && Math.hypot(input.move.x, input.move.y) > EPS ? input.move : null;
  if (move) {
    s.goal = null;
    moveMember(ctx, grid, 0, move, length);
    return;
  }
  const goal = s.goal;
  if (!goal) return;
  const here = worldToHex(leader.pos);
  if (hexEquals(here, goal) || (!isOpen(grid, goal) && hexDistance(here, goal) <= 1)) {
    // There: settle in the middle of the hex (or stop next to a chest), then stop.
    const at = hexEquals(here, goal) ? goal : here;
    const way = towards(leader.pos, at);
    const left = Math.hypot(way.x, way.y);
    if (left <= length + EPS) {
      s.party[0] = { ...leader, pos: hexToWorld(at) };
      s.goal = null;
    } else {
      moveMember(ctx, grid, 0, way, length);
    }
    return;
  }
  const to = footOf(grid, here, goal);
  const next = to && nextStep(carefulGrid(ctx.content, s.map, here, to), here, to);
  if (!next || (!isOpen(grid, next) && !hexEquals(next, goal))) {
    s.goal = null;
    return;
  }
  moveMember(ctx, grid, 0, towards(leader.pos, next), length);
}

/**
 * Where the companions go. In a corridor, or when a companion is left
 * behind, it trails the leader within `followDistance` steps. In the room
 * the leader stands in, each wanders on its own (`roam`): it walks at an
 * easy pace to a spot within `roam.radius` of the leader, away from where
 * the others stand or head, rests there a while, then moves on; now and then
 * the spot is a prop it likes, which it toys with once (`ambient`). Many
 * rests are spent on something to do (idles.json): it sits down, stretches,
 * warms its hands at a fire; it gets up at once when the leader leaves.
 * While the leader sprints nobody wanders: they run along behind.
 */
function follow(ctx: Ctx, grid: WalkGrid, dt: number): void {
  const s = ctx.s;
  const { followDistance, roam: rules } = ctx.content.rules.run.explore;
  const leader = s.party[0] as RunMember;
  const leaderHex = worldToHex(leader.pos);
  const leaderRoom = roomAt(s.map, leaderHex);
  const pace = s.sprinting ? sprintingSpeed : walkingSpeed;
  const leaderSpeed = pace(ctx.content, leader.build);
  for (let i = 1; i < s.party.length; i++) {
    const member = s.party[i] as RunMember;
    if (member.downed) continue;
    const here = worldToHex(member.pos);
    const steps = walkSteps(grid, here, leaderHex);
    const roam = s.roam[i] ?? idle();
    const others = new Set(s.party.filter((_, j) => j !== i).map((m) => hexKey(worldToHex(m.pos))));
    if (isInDanger(ctx.content, s, here)) {
      // Somebody stepped on a trap: away from it, whatever they were at.
      const out = nearestOpen(grid, here, (h) => !isInDanger(ctx.content, s, h));
      const next = out && nextStep(grid, here, out);
      s.roam[i] = { ...roam, to: null, prop: null, idle: null, restUntil: 0, busyUntil: 0 };
      if (next) {
        const speed = Math.max(sprintingSpeed(ctx.content, member.build), leaderSpeed);
        moveMember(ctx, grid, i, towards(member.pos, next), speed * dt);
      }
      continue;
    }
    if (s.time < roam.busyUntil) continue;

    const inRoom = leaderRoom !== undefined && roomAt(s.map, here) === leaderRoom;
    if (!inRoom || s.sprinting || steps < 0 || steps > rules.radius + 1) {
      // Trail the leader.
      if (roam.to || roam.idle)
        s.roam[i] = { ...roam, to: null, prop: null, idle: null, restUntil: 0 };
      if (steps <= followDistance) continue;
      const next = nextStep(
        carefulGrid(ctx.content, s.map, here, leaderHex),
        here,
        leaderHex,
        others,
      );
      if (!next || isInDanger(ctx.content, s, next)) continue;
      const own = pace(ctx.content, member.build);
      // Never slower than the leader; quicker when left behind.
      const speed = Math.max(own, leaderSpeed) * (steps > followDistance + 2 ? HURRY : 1);
      moveMember(ctx, grid, i, towards(member.pos, next), speed * dt);
      continue;
    }

    // Wander about the room.
    let target = roam.to;
    if (target && walkSteps(grid, target, leaderHex) > rules.radius) target = null;
    if (!target) {
      if (s.time < roam.restUntil) continue;
      const picked = pickSpot(ctx, grid, i, leaderHex, leaderRoom);
      s.roam[i] = { ...roam, ...picked };
      target = picked.to;
      if (!target) {
        s.roam[i] = { ...(s.roam[i] as Roam), restUntil: s.time + rest(ctx) };
        continue;
      }
    }
    if (hexEquals(here, target)) {
      const now = s.roam[i] as Roam;
      s.roam[i] = { ...now, to: null, restUntil: s.time + rest(ctx) };
      if (now.idle) settle(ctx, i, now.idle, now.prop);
      else if (now.prop) toyWith(ctx, i, now.prop);
      else {
        const own = pickIdle(ctx, i);
        if (own) settle(ctx, i, own, null);
      }
      continue;
    }
    const next = nextStep(carefulGrid(ctx.content, s.map, here, target), here, target, others);
    if (!next || (others.has(hexKey(next)) && hexEquals(next, target))) {
      // Someone stands there now: look for another spot.
      s.roam[i] = { ...(s.roam[i] as Roam), to: null, prop: null, idle: null };
      continue;
    }
    if (isInDanger(ctx.content, s, next)) continue;
    moveMember(
      ctx,
      grid,
      i,
      towards(member.pos, next),
      walkingSpeed(ctx.content, member.build) * rules.pace * dt,
    );
  }
}

const idle = (): Roam => ({
  to: null,
  prop: null,
  idle: null,
  last: null,
  restUntil: 0,
  busyUntil: 0,
});

/**
 * What party member `i` is doing at rest (idles.json), or null: it walks, fights or just stands.
 */
export function idleOf(state: RunState, i: number): string | null {
  const roam = state.roam[i];
  if (!roam?.idle || roam.to || state.fight || state.party[i]?.downed) return null;
  return state.time < roam.restUntil ? roam.idle : null;
}

/** Whoever was met beside their dead has no eyes for urns and no mind to stretch, this run. */
const mourns = (s: RunState): boolean => s.meeting !== null;

/** Something for companion `i` to do where it stands, not the same twice in a row; null: nothing this time. */
function pickIdle(ctx: Ctx, i: number): string | null {
  const s = ctx.s;
  const { idleChance, habitWeight } = ctx.content.rules.run.explore.roam;
  if (mourns(s)) return null;
  if (ctx.rng.next() >= idleChance) return null;
  const habits = (s.party[i] as RunMember).build.personality?.habits ?? [];
  const choices = ctx.content.idles
    .filter((d) => !d.warmth && !d.offered && d.id !== s.roam[i]?.last)
    .map((d) => ({ id: d.id, weight: habits.includes(d.id) ? habitWeight : d.everyone ? 1 : 0 }))
    .filter((d) => d.weight > 0);
  let roll = ctx.rng.next() * choices.reduce((sum, d) => sum + d.weight, 0);
  for (const d of choices) if ((roll -= d.weight) < 0) return d.id;
  return null;
}

/** Companion `i` begins to do `id`: facing `propId` when it is done beside a prop, else the leader. */
function settle(ctx: Ctx, i: number, id: string, propId: string | null): void {
  const s = ctx.s;
  const what = indexContent(ctx.content).idles.get(id);
  const placed = propId ? s.map.props.find((p) => p.id === propId) : undefined;
  if (!what || (propId && !placed)) return;
  const { min, max } = what.seconds;
  const seconds = Math.round((min + (max - min) * ctx.rng.next()) * 100) / 100;
  s.roam[i] = {
    ...(s.roam[i] as Roam),
    prop: null,
    idle: id,
    last: id,
    restUntil: s.time + seconds,
  };
  if (placed) s.touched[placed.id] = [...(s.touched[placed.id] ?? []), i];
  const member = s.party[i] as RunMember;
  const look = towards(member.pos, placed?.hex ?? worldToHex((s.party[0] as RunMember).pos));
  if (Math.hypot(look.x, look.y) > EPS)
    s.party[i] = { ...member, angle: Math.atan2(look.y, look.x) };
}

function rest(ctx: Ctx): number {
  const { min, max } = ctx.content.rules.run.explore.roam.rest;
  return Math.round((min + (max - min) * ctx.rng.next()) * 100) / 100;
}

/**
 * A spot for companion `i` to wander to: next to a prop it likes and has not
 * toyed with yet (when its `ambientAt` has come and one is in sight), or,
 * now and then, next to a fire it has not warmed itself at (`idle`), else a
 * free floor hex of the room within `roam.radius` of the leader, at least
 * `roam.spacing` from everyone else and from where the others head.
 */
function pickSpot(
  ctx: Ctx,
  grid: WalkGrid,
  i: number,
  leaderHex: Hex,
  room: string,
): Pick<Roam, "to" | "prop" | "idle"> {
  const s = ctx.s;
  const { radius, spacing, idleChance } = ctx.content.rules.run.explore.roam;
  const taken = [
    ...s.party.filter((m, j) => j !== i && !m.downed).map((m) => worldToHex(m.pos)),
    ...Object.entries(s.roam).flatMap(([j, r]) => (Number(j) !== i && r.to ? [r.to] : [])),
  ];
  const free = (h: Hex) => taken.every((t) => hexDistance(t, h) >= spacing);
  const near = (h: Hex) => {
    const n = walkSteps(grid, h, leaderHex);
    return n >= 0 && n <= radius;
  };

  const besideOf = (prop: PlacedProp) =>
    hexNeighbors(prop.hex)
      .filter((h) => isOpen(grid, h) && near(h) && taken.every((t) => !hexEquals(t, h)))
      .sort(
        (a, b) =>
          hexDistance(a, worldToHex((s.party[i] as RunMember).pos)) -
          hexDistance(b, worldToHex((s.party[i] as RunMember).pos)),
      )[0];
  const prop = likedProp(ctx, i);
  const beside = prop && besideOf(prop);
  if (prop && beside) return { to: beside, prop: prop.id, idle: null };

  const index = indexContent(ctx.content);
  const fires = s.map.props.filter(
    (p) => index.props.get(p.prop)?.warm && hexDistance(p.hex, leaderHex) <= radius + 1,
  );
  const warming = ctx.content.idles.find((d) => d.warmth);
  const fire = fires.find((p) => !(s.touched[p.id] ?? []).includes(i));
  const warm = fire && besideOf(fire);
  if (warming && warm && !mourns(s) && ctx.rng.next() < idleChance)
    return { to: warm, prop: fire.id, idle: warming.id };

  const roomHexes = s.map.rooms[room]?.hexes ?? [];
  const spots = roomHexes
    .map(hexFromKey)
    .filter((h) => isOpen(grid, h) && near(h) && free(h))
    // Nobody stands in the fire.
    .filter((h) => fires.every((p) => !hexEquals(p.hex, h)));
  return { to: spots.length > 0 ? ctx.rng.pick(spots) : null, prop: null, idle: null };
}

/** A prop in sight that companion `i` likes and has not toyed with, when its time has come. */
function likedProp(ctx: Ctx, i: number): PlacedProp | null {
  const s = ctx.s;
  if (mourns(s)) return null;
  const member = s.party[i] as RunMember;
  const likes = member.build.personality?.interests ?? [];
  if (likes.length === 0 || s.time < (s.ambientAt[i] ?? 0)) return null;
  const index = indexContent(ctx.content);
  const { roam } = ctx.content.rules.run.explore;
  const here = worldToHex(member.pos);
  const visible = seen(ctx.content, s);
  const leaderHex = worldToHex((s.party[0] as RunMember).pos);
  const candidates = s.map.props.filter((placed) => {
    if ((s.touched[placed.id] ?? []).includes(i)) return false;
    if (!visible.has(hexKey(placed.hex))) return false;
    if (hexDistance(placed.hex, leaderHex) > roam.radius + 1) return false;
    return (index.props.get(placed.prop)?.interests ?? []).some((id) => likes.includes(id));
  });
  if (candidates.length === 0) return null;
  // Props nobody has touched first, then the nearest.
  const fresh = candidates.filter((p) => (s.touched[p.id] ?? []).length === 0);
  const pool = fresh.length > 0 ? fresh : candidates;
  return pool.sort((a, b) => hexDistance(a.hex, here) - hexDistance(b.hex, here))[0] ?? null;
}

// ---------------------------------------------------------------------------
// Companions and props (flavour)

/**
 * Companion `i`, standing beside `propId`, toys with it: it turns to it and
 * plays the interest's `action` for `interactSeconds`, and the log says what
 * it did. It says something aloud only when another standing companion is
 * within `chatRange`, who answers. It never toys with that prop again; next
 * time is `ambientSeconds` to twice that later.
 */
function toyWith(ctx: Ctx, i: number, propId: string): void {
  const s = ctx.s;
  const index = indexContent(ctx.content);
  const { ambientSeconds, interactSeconds, chatRange } = ctx.content.rules.run.explore;
  const member = s.party[i] as RunMember;
  const placed = s.map.props.find((p) => p.id === propId);
  if (!placed) return;
  const likes = member.build.personality?.interests ?? [];
  const shared = (index.props.get(placed.prop)?.interests ?? []).filter((id) => likes.includes(id));
  const interest = shared.length > 0 ? index.interests.get(ctx.rng.pick(shared)) : undefined;
  if (!interest) return;
  const prop = propName(ctx.content, placed);
  const here = worldToHex(member.pos);
  const near = s.party
    .map((m, j) => ({ m, j }))
    .filter(
      ({ m, j }) =>
        j > 0 && j !== i && !m.downed && hexDistance(worldToHex(m.pos), here) <= chatRange,
    )
    .sort(
      (a, b) => hexDistance(worldToHex(a.m.pos), here) - hexDistance(worldToHex(b.m.pos), here),
    )[0];
  const fill = (text: string, other?: RunMember) =>
    text
      .replaceAll("{name}", memberName(member))
      .replaceAll("{prop}", prop)
      .replaceAll("{other}", other ? memberName(other) : "");
  const line = fill(ctx.rng.pick(interest.lines));
  const event: Extract<RunEvent, { type: "ambient" }> = {
    type: "ambient",
    member: i,
    prop: placed.id,
    action: interest.action,
    line,
  };
  if (near) {
    const chat = ctx.rng.pick(interest.chatter);
    event.say = fill(chat.say, near.m);
    event.reply = { member: near.j, line: fill(chat.reply, member) };
    // The other turns to listen, unless it has settled down to something.
    if (!idleOf(s, near.j)) {
      const look = towards(near.m.pos, here);
      s.party[near.j] = { ...near.m, angle: Math.atan2(look.y, look.x) };
    }
  }
  s.touched[placed.id] = [...(s.touched[placed.id] ?? []), i];
  s.ambientAt[i] = Math.round((s.time + ambientSeconds * (1 + ctx.rng.next())) * 100) / 100;
  s.roam[i] = { ...(s.roam[i] ?? idle()), busyUntil: s.time + interactSeconds };
  const look = towards(member.pos, placed.hex);
  s.party[i] = { ...member, angle: Math.atan2(look.y, look.x) };
  ctx.events.push(event);
}

// ---------------------------------------------------------------------------
// Monsters noticing the party

/**
 * The first asleep group (in map order) with a monster that sees a standing
 * member starts a fight there.
 */
function detect(ctx: Ctx): void {
  const standing = ctx.s.party.flatMap((m) => (m.downed ? [] : [worldToHex(m.pos)]));
  const group = ctx.s.groups.find((g) => notices(ctx, g, standing));
  if (group) startFight(ctx, group.id);
}
