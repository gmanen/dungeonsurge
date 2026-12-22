/**
 * Fights in place (Guillaume, 18 Dec 2026): when monsters notice the party,
 * the real-time engine plays a fight on the dungeon's own hexes within
 * `explore.fightRadius` of where it starts, translated so that the fight's
 * (0, 0) is `fight.centre`. Wounds carry in and out; the fight ends won,
 * wiped (D25) or escaped (D16).
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { createActionFight, stepAction } from "../action/engine.ts";
import { hexToWorld, worldToHex } from "../action/space.ts";
import type { Vec } from "../action/types.ts";
import { buildUnitSpec } from "../character/build.ts";
import type { CombatSetup, Unit, UnitId } from "../combat/types.ts";
import { ELITE_TAG, monsterUnitSpec } from "../encounter/monster.ts";
import {
  hex,
  hexAdd,
  hexDistance,
  hexesWithin,
  hexKey,
  hexRound,
  hexSubtract,
  type Hex,
} from "../hex.ts";
import { seesHex } from "./geometry.ts";
import { nearestOpen, walkGrid } from "./paths.ts";
import { memberMaxHp, monsterXp, shareOf } from "./party.ts";
import { addVec, endRun, giveLoot, injure, roomName, setMember, type Ctx } from "./shared.ts";
import type { LocalFight, MonsterGroup, RunInput, RunMember, RunState } from "./types.ts";

const ORIGIN = hex(0, 0);

/** A fight hex as a world hex (unchanged when no fight is going on). */
export const toWorld = (state: RunState, fightHex: Hex): Hex =>
  state.fight ? hexAdd(fightHex, state.fight.centre) : fightHex;

/** A world hex as a fight hex (unchanged when no fight is going on). */
export const toFight = (state: RunState, worldHex: Hex): Hex =>
  state.fight ? hexSubtract(worldHex, state.fight.centre) : worldHex;

/** A fight point (a body's `pos`) as a world point. */
export const toWorldPoint = (state: RunState, fightPoint: Vec): Vec =>
  state.fight ? addVec(fightPoint, hexToWorld(state.fight.centre)) : fightPoint;

/**
 * Starts the fight `spotter` set off by seeing the party member on `seen`
 * from `from`. The centre is the floor hex nearest halfway between them.
 * Every asleep group with a monster at home within the radius joins. Units:
 * the standing members in party order (p1, p2...) with their HP, then the
 * groups' standing monsters (m1, m2...), each on the free arena hex nearest
 * where it stands. The arena's walls are the dungeon's: every hex of it that
 * cannot be walked on.
 */
export function startFight(ctx: Ctx, spotter: string, from: Hex, seen: Hex): void {
  const { content, s } = ctx;
  // Whatever a companion was doing, it drops it.
  for (const [i, roam] of Object.entries(s.roam))
    s.roam[Number(i)] = { ...roam, to: null, prop: null, idle: null, restUntil: 0 };
  const radius = content.rules.run.explore.fightRadius;
  const grid = walkGrid(content, s.map);
  const mid = hexRound((from.q + seen.q) / 2, (from.r + seen.r) / 2);
  const centre = nearestOpen(grid, mid) ?? seen;
  const joining = s.groups.filter(
    (g) =>
      g.id === spotter ||
      (g.state === "asleep" &&
        g.monsters.some((m) => !m.down && hexDistance(m.home, centre) <= radius)),
  );

  const arena = hexesWithin(ORIGIN, radius);
  const blocked = arena.filter((h) => {
    const c = grid.cell(hexAdd(h, centre));
    return c < 0 || grid.open[c] !== 1;
  });
  const free = new Set(arena.map(hexKey));
  for (const h of blocked) free.delete(hexKey(h));
  const place = (world: Hex): Hex => {
    const want = hexSubtract(world, centre);
    let best: Hex | null = null;
    let bestDistance = Infinity;
    for (const h of arena) {
      if (!free.has(hexKey(h))) continue;
      const d = hexDistance(h, want);
      if (d < bestDistance) {
        best = h;
        bestDistance = d;
      }
    }
    if (!best) throw new Error("the fight's arena has no room left");
    free.delete(hexKey(best));
    return best;
  };

  const units: CombatSetup["units"] = [];
  const map: LocalFight["units"] = {};
  s.party.forEach((member, i) => {
    if (member.downed) return;
    units.push({
      spec: buildUnitSpec(content, member.build),
      team: "players",
      position: place(worldHexOf(member)),
      hp: member.hp,
    });
    map[`p${units.length}`] = { member: i };
  });
  let monsters = 0;
  for (const group of joining) {
    group.monsters.forEach((m, i) => {
      if (m.down) return;
      units.push({
        spec: monsterUnitSpec(content, m.monster, m.elite),
        team: "monsters",
        position: place(m.home),
      });
      map[`m${++monsters}`] = { group: group.id, monster: i };
    });
  }

  const seed = ctx.rng.int(0, 0x7fffffff);
  const created = createActionFight(content, { seed, arenaRadius: radius, blocked, units });
  const ids = new Set(joining.map((g) => g.id));
  s.groups = s.groups.map((g) => (ids.has(g.id) ? { ...g, state: "fighting" } : g));
  s.goal = null;
  s.fight = {
    centre,
    radius,
    action: created.state,
    units: map,
    groups: joining.map((g) => g.id),
    unseenFor: 0,
  };
  ctx.events.push({ type: "fightStarted", groups: [...ids], centre, spottedBy: spotter });
  if (created.events.length > 0) ctx.events.push({ type: "fight", events: created.events });
}

const worldHexOf = (member: RunMember): Hex => worldToHex(member.pos);

/** One step of the fight in progress, then its end if it came. */
export function stepFight(ctx: Ctx, input: RunInput, options: { autoLeader?: boolean }): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const step = stepAction(content, fight.action, input.fight ?? {}, {
    autoLeader: options.autoLeader ?? false,
  });
  if (step.events.length > 0) ctx.events.push({ type: "fight", events: step.events });
  const combat = step.state.combat;

  // Wounds as they happen.
  for (const [id, who] of Object.entries(fight.units)) {
    if (!("member" in who)) continue;
    const unit = combat.units[id] as Unit;
    const member = s.party[who.member] as RunMember;
    const hp = unit.downed ? 0 : unit.hp;
    if (member.hp !== hp || member.downed !== unit.downed) {
      setMember(ctx, who.member, { hp, downed: unit.downed });
    }
  }

  const unseenFor = anyoneSeen(ctx, fight, step.state.combat.units)
    ? 0
    : Math.round((fight.unseenFor + content.rules.action.tickSeconds) * 1e9) / 1e9;
  s.fight = { ...fight, action: step.state, unseenFor };

  const leaderId = Object.keys(fight.units).find((id) => {
    const who = fight.units[id];
    return who !== undefined && "member" in who && who.member === 0;
  });
  const leader = leaderId === undefined ? undefined : combat.units[leaderId];
  if (combat.winner === "players") return endFight(ctx, "won");
  if (combat.winner !== null || !leader || leader.downed) return endFight(ctx, "wiped");
  if (
    unseenFor >= content.rules.run.explore.escapeSeconds - 1e-9 ||
    hexDistance(leader.position, ORIGIN) >= fight.radius
  ) {
    endFight(ctx, "escaped");
  }
}

/** A standing monster of the fight sees a standing member within `monsterSight` (on the dungeon's own sight rule). */
function anyoneSeen(ctx: Ctx, fight: LocalFight, units: Record<UnitId, Unit>): boolean {
  const { monsterSight } = ctx.content.rules.run.explore;
  const members: Hex[] = [];
  const monsters: Hex[] = [];
  for (const [id, who] of Object.entries(fight.units)) {
    const unit = units[id];
    if (!unit || unit.downed) continue;
    ("member" in who ? members : monsters).push(hexAdd(unit.position, fight.centre));
  }
  return monsters.some((m) =>
    members.some((p) => hexDistance(m, p) <= monsterSight && seesHex(ctx.content, ctx.s.map, m, p)),
  );
}

/**
 * The end of the fight in progress. Always: members take their bodies'
 * places back, the XP of the monsters downed is shared among those who
 * fought (each its share rounded up), groups with every monster down are
 * dead and roll their room's `fightLoot`.
 * - won: members downed stand up with `downedHpAfterWin` of max HP; the
 *   boss room's fight completes the run.
 * - escaped (D16): `fleeLootLost` of the pack's items (rounded up) are
 *   dropped; members downed are injured and come along at 1 HP; the groups'
 *   other monsters go home, asleep, at full health, calm for `escapeSeconds`.
 * - wiped (D25): everyone downed is injured, the run ends; the XP is kept.
 */
export function endFight(ctx: Ctx, outcome: "won" | "escaped" | "wiped"): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const units = fight.action.combat.units;
  const index = indexContent(content);

  const fought: number[] = [];
  const downedHere: number[] = [];
  let xp = 0;
  const downMonsters = new Map<string, Set<number>>();
  for (const [id, who] of Object.entries(fight.units)) {
    const unit = units[id] as Unit;
    const body = fight.action.bodies[id];
    if ("member" in who) {
      fought.push(who.member);
      if (unit.downed) downedHere.push(who.member);
      setMember(ctx, who.member, {
        hp: unit.downed ? 0 : unit.hp,
        downed: unit.downed,
        ...(body ? { pos: toWorldPoint(s, body.pos), angle: body.angle } : {}),
      });
    } else if (unit.downed) {
      xp += monsterXp(content, unit.level, unit.tags.includes(ELITE_TAG));
      const set = downMonsters.get(who.group) ?? new Set<number>();
      set.add(who.monster);
      downMonsters.set(who.group, set);
    }
  }

  // Groups: monsters down stay down; the dead are dead, the others go home.
  const calmUntil = Math.round((s.time + content.rules.run.explore.escapeSeconds) * 1e9) / 1e9;
  const died: MonsterGroup[] = [];
  s.groups = s.groups.map((g) => {
    if (!fight.groups.includes(g.id)) return g;
    const down = downMonsters.get(g.id) ?? new Set<number>();
    const monsters = g.monsters.map((m, i) => (down.has(i) ? { ...m, down: true } : m));
    const dead = monsters.every((m) => m.down);
    const next: MonsterGroup = dead
      ? { ...g, monsters, state: "dead" }
      : { ...g, monsters, state: "asleep", calmUntil };
    if (dead) died.push(next);
    return next;
  });
  s.fight = null;

  if (outcome === "won") ctx.events.push({ type: "fightWon", groups: [...fight.groups] });

  if (xp > 0 && fought.length > 0) {
    const each = Math.ceil(xp / fought.length);
    for (const i of fought) {
      setMember(ctx, i, { xp: (s.party[i] as RunMember).xp + each });
      ctx.events.push({ type: "xpGained", member: i, xp: each });
    }
  }

  if (outcome === "wiped") {
    s.party.forEach((m, i) => {
      if (m.downed) injure(ctx, i, `Downed when the party fell in ${placeName(ctx, fight)}.`);
    });
    endRun(ctx, "wiped");
    return;
  }

  if (outcome === "won") {
    for (const i of downedHere) {
      const member = s.party[i] as RunMember;
      const hp = shareOf(memberMaxHp(content, member.build), content.rules.run.downedHpAfterWin);
      setMember(ctx, i, { hp, downed: false });
      ctx.events.push({ type: "stoodUp", member: i, hp });
    }
  } else {
    const lose = Math.ceil(s.pack.items.length * content.rules.run.fleeLootLost);
    const order = ctx.rng.shuffle(s.pack.items.map((_, i) => i));
    const dropped = new Set(order.slice(0, lose));
    const lost = s.pack.items.filter((_, i) => dropped.has(i));
    s.pack = { ...s.pack, items: s.pack.items.filter((_, i) => !dropped.has(i)) };
    ctx.events.push({
      type: "escaped",
      groups: [...fight.groups],
      lost: lost.map((x) => ({ ...x })),
    });
    for (const i of downedHere) {
      injure(ctx, i, `Downed while escaping ${placeName(ctx, fight)}.`);
      setMember(ctx, i, { hp: 1, downed: false });
      ctx.events.push({ type: "stoodUp", member: i, hp: 1 });
    }
  }

  for (const group of died) {
    const table = index.rooms.get(s.map.rooms[group.room]?.template ?? "")?.fightLoot;
    if (table) giveLoot(ctx, table, "fight");
  }
  if (outcome === "won" && !s.complete) {
    const boss = died.find((g) => index.rooms.get(s.map.rooms[g.room]?.template ?? "")?.boss);
    if (boss) {
      s.complete = true;
      ctx.events.push({ type: "runComplete", room: boss.room });
    }
  }
}

/** Where a fight was, for an injury's cause: the room of its first group. */
const placeName = (ctx: Ctx, fight: LocalFight): string => {
  const group = ctx.s.groups.find((g) => g.id === fight.groups[0]);
  return group ? roomName(ctx.content, ctx.s.map, group.room) : "the dark";
};
