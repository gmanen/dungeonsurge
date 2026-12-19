/**
 * One step of exploring: the leader walks, the companions follow, sight
 * updates the auto-map, companions toy with the props they like, and a
 * monster group that sees the party starts a fight.
 */
import { indexContent, type CharacterBuild, type Content } from "@dungeonsurge/content";
import { hexToWorld, worldToHex } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { buildUnitSpec } from "../character/build.ts";
import { movement } from "../combat/formulas.ts";
import { hexDistance, hexEquals, hexKey, type Hex } from "../hex.ts";
import { startFight } from "./fight.ts";
import { seesHex } from "./geometry.ts";
import { nextStep, walkGrid, walkSteps, type WalkGrid } from "./paths.ts";
import { memberName, propName, type Ctx } from "./shared.ts";
import { seen, sightKey, updateSight } from "./sight.ts";
import type { RunInput, RunMember } from "./types.ts";

/** Longest stretch a body moves in one go, so it never jumps over a hex (as in fights). */
const SUBSTEP = 0.1;
const EPS = 1e-6;

export function stepExplore(ctx: Ctx, input: RunInput): void {
  const { content } = ctx;
  const before = sightKey(ctx.s);
  const grid = walkGrid(content, ctx.s.map);
  walkLeader(ctx, grid, input);
  follow(ctx, grid);
  if (sightKey(ctx.s) !== before) updateSight(ctx);
  ambient(ctx);
  detect(ctx);
}

// ---------------------------------------------------------------------------
// Walking

const speeds = new WeakMap<CharacterBuild, number>();

/** Hexes per second a character walks at: its movement, as in a fight (action/view.ts `walkSpeed`). */
export function walkingSpeed(content: Content, build: CharacterBuild): number {
  let speed = speeds.get(build);
  if (speed === undefined) {
    speed =
      movement(content, buildUnitSpec(content, build).stats) *
      content.rules.action.speed.perMovement;
    speeds.set(build, speed);
  }
  return speed;
}

const open = (grid: WalkGrid, h: Hex): boolean => {
  const c = grid.cell(h);
  return c >= 0 && grid.open[c] === 1;
};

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
        return hexEquals(h, here) || (hexDistance(h, here) === 1 && open(grid, h));
      });
    if (!next) break;
    p = next;
  }
  return p;
}

function moveMember(ctx: Ctx, grid: WalkGrid, index: number, dir: Vec, speed: number): void {
  const member = ctx.s.party[index] as RunMember;
  const dt = ctx.content.rules.action.tickSeconds;
  const pos = walkBody(grid, member.pos, dir, speed * dt);
  if (pos === member.pos) return;
  ctx.s.party[index] = { ...member, pos, angle: Math.atan2(dir.y, dir.x) };
}

/** Which way to walk to get into the middle of `to` from `pos`. */
const towards = (pos: Vec, to: Hex): Vec => {
  const c = hexToWorld(to);
  return { x: c.x - pos.x, y: c.y - pos.y };
};

function walkLeader(ctx: Ctx, grid: WalkGrid, input: RunInput): void {
  const s = ctx.s;
  const leader = s.party[0] as RunMember;
  if (input.goTo !== undefined) s.goal = input.goTo === null ? null : { ...input.goTo };
  const speed = walkingSpeed(ctx.content, leader.build);
  const move = input.move;
  if (move && Math.hypot(move.x, move.y) > EPS) {
    s.goal = null;
    moveMember(ctx, grid, 0, move, speed);
    return;
  }
  const goal = s.goal;
  if (!goal) return;
  const here = worldToHex(leader.pos);
  if (hexEquals(here, goal) || (!open(grid, goal) && hexDistance(here, goal) <= 1)) {
    // There: settle in the middle of the hex (or stop next to a chest), then stop.
    const at = hexEquals(here, goal) ? goal : here;
    const way = towards(leader.pos, at);
    const left = Math.hypot(way.x, way.y);
    const dt = ctx.content.rules.action.tickSeconds;
    if (left <= speed * dt + EPS) {
      s.party[0] = { ...leader, pos: hexToWorld(at) };
      s.goal = null;
    } else {
      moveMember(ctx, grid, 0, way, speed);
    }
    return;
  }
  const next = nextStep(grid, here, goal);
  if (!next || (!open(grid, next) && !hexEquals(next, goal))) {
    s.goal = null;
    return;
  }
  moveMember(ctx, grid, 0, towards(leader.pos, next), speed);
}

/** Companions keep within `followDistance` walking steps of the leader, around each other where there is room. */
function follow(ctx: Ctx, grid: WalkGrid): void {
  const s = ctx.s;
  const { followDistance } = ctx.content.rules.run.explore;
  const leader = s.party[0] as RunMember;
  const leaderHex = worldToHex(leader.pos);
  const leaderSpeed = walkingSpeed(ctx.content, leader.build);
  for (let i = 1; i < s.party.length; i++) {
    const member = s.party[i] as RunMember;
    const here = worldToHex(member.pos);
    const steps = walkSteps(grid, here, leaderHex);
    if (steps <= followDistance) continue;
    const others = new Set(s.party.filter((_, j) => j !== i).map((m) => hexKey(worldToHex(m.pos))));
    const next = nextStep(grid, here, leaderHex, others);
    if (!next) continue;
    const own = walkingSpeed(ctx.content, member.build);
    // Never slower than the leader; quicker when left behind.
    const speed = Math.max(own, leaderSpeed) * (steps > followDistance + 2 ? 1.5 : 1);
    moveMember(ctx, grid, i, towards(member.pos, next), speed);
  }
}

// ---------------------------------------------------------------------------
// Companions and props (flavour)

/**
 * A standing companion whose time has come (`ambientAt`) picks a prop in
 * sight within its own torchlight whose interests meet its personality's,
 * and says a line of one of those interests ("Odo leafs through the
 * bookcase."). Next time: `ambientSeconds` to twice that later.
 */
function ambient(ctx: Ctx): void {
  const s = ctx.s;
  const index = indexContent(ctx.content);
  const { ambientSeconds, torchRadius } = ctx.content.rules.run.explore;
  for (let i = 1; i < s.party.length; i++) {
    const member = s.party[i] as RunMember;
    const likes = member.build.personality?.interests ?? [];
    if (member.downed || likes.length === 0 || s.time < (s.ambientAt[i] ?? 0)) continue;
    const here = worldToHex(member.pos);
    const visible = seen(ctx.content, s);
    const candidates = s.map.props.flatMap((placed) => {
      if (hexDistance(placed.hex, here) > torchRadius || !visible.has(hexKey(placed.hex)))
        return [];
      const shared = (index.props.get(placed.prop)?.interests ?? []).filter((id) =>
        likes.includes(id),
      );
      return shared.length > 0 ? [{ placed, shared }] : [];
    });
    if (candidates.length === 0) continue;
    const { placed, shared } = ctx.rng.pick(candidates);
    const interest = index.interests.get(ctx.rng.pick(shared));
    if (!interest) continue;
    const line = ctx.rng
      .pick(interest.lines)
      .replaceAll("{name}", memberName(member))
      .replaceAll("{prop}", propName(ctx.content, placed));
    s.ambientAt[i] = Math.round((s.time + ambientSeconds * (1 + ctx.rng.next())) * 100) / 100;
    const look = towards(member.pos, placed.hex);
    s.party[i] = { ...member, angle: Math.atan2(look.y, look.x) };
    ctx.events.push({ type: "ambient", member: i, prop: placed.id, line });
  }
}

// ---------------------------------------------------------------------------
// Monsters noticing the party

/**
 * The first asleep group (in map order) with a monster that sees a standing
 * member within `monsterSight` starts a fight there. A group that has just
 * gone home after the party escaped it stays calm until `calmUntil`.
 */
function detect(ctx: Ctx): void {
  const s = ctx.s;
  const { monsterSight } = ctx.content.rules.run.explore;
  const standing = s.party.flatMap((m) => (m.downed ? [] : [worldToHex(m.pos)]));
  for (const group of s.groups) {
    if (group.state !== "asleep" || (group.calmUntil ?? 0) > s.time) continue;
    for (const monster of group.monsters) {
      if (monster.down) continue;
      const spotted = standing.find(
        (h) =>
          hexDistance(h, monster.home) <= monsterSight &&
          seesHex(ctx.content, s.map, monster.home, h),
      );
      if (spotted) {
        startFight(ctx, group.id, monster.home, spotted);
        return;
      }
    }
  }
}
