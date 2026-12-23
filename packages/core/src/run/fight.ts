/**
 * Fights in place (Guillaume, 18 Dec 2026): when monsters notice the party,
 * the combat engine plays a fight right there, on the dungeon's own floor.
 * Wounds carry in and out; the fight ends won, wiped (D25) or escaped (D16).
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { buildUnitSpec } from "../character/build.ts";
import { autoInput } from "../combat/auto.ts";
import { leader, standing } from "../combat/context.ts";
import { createCombat, joinCombat, stepCombat } from "../combat/engine.ts";
import type { CombatState, Placement, Unit } from "../combat/types.ts";
import { ELITE_TAG, monsterUnitSpec } from "../encounter/monster.ts";
import type { HexKey, WalkGrid } from "../grid.ts";
import { hexDistance, hexKey, type Hex } from "../hex.ts";
import { distance, hexToWorld, worldToHex } from "../space.ts";
import { seesHex } from "./geometry.ts";
import { walkGrid } from "./paths.ts";
import { memberMaxHp, monsterXp, shareOf } from "./party.ts";
import { endRun, giveLoot, injure, roomName, round, setMember, type Ctx } from "./shared.ts";
import type { LocalFight, MonsterGroup, RunInput, RunMember } from "./types.ts";

const floors = new WeakMap<WalkGrid, HexKey[]>();

/** Where one can fight: every hex that can be walked on. */
function fightFloor(grid: WalkGrid): HexKey[] {
  let floor = floors.get(grid);
  if (!floor) {
    floor = grid.hexes.filter((_, c) => grid.open[c] === 1).map(hexKey);
    floors.set(grid, floor);
  }
  return floor;
}

/**
 * Whether an asleep group sees somebody standing on one of these hexes,
 * within `monsterSight`. One that has just gone home after the party escaped
 * it stays calm until `calmUntil`.
 */
export function notices(ctx: Ctx, group: MonsterGroup, party: readonly Hex[]): boolean {
  if (group.state !== "asleep" || (group.calmUntil ?? 0) > ctx.s.time) return false;
  return group.monsters.some((m) => !m.down && party.some((h) => sees(ctx, m.home, h)));
}

const sees = ({ content, s }: Ctx, monster: Hex, member: Hex): boolean =>
  hexDistance(monster, member) <= content.rules.run.explore.monsterSight &&
  seesHex(content, s.map, monster, member);

/** A group's standing monsters, where they wait, and which of the group's each is. */
const placements = (content: Content, group: MonsterGroup) =>
  group.monsters.flatMap((m, monster) =>
    m.down
      ? []
      : [
          {
            who: { group: group.id, monster },
            at: {
              spec: monsterUnitSpec(content, m.monster, m.elite),
              team: "monsters",
              at: hexToWorld(m.home),
            } satisfies Placement,
          },
        ],
  );

const wakes = (ctx: Ctx, id: string): void => {
  ctx.s.groups = ctx.s.groups.map((g) => (g.id === id ? { ...g, state: "fighting" } : g));
};

/** Starts the fight a group set off by seeing the party: the standing members with their wounds, and the group. */
export function startFight(ctx: Ctx, spotter: string): void {
  const { content, s } = ctx;
  const group = s.groups.find((g) => g.id === spotter);
  if (!group) throw new Error(`no monster group "${spotter}"`);
  // Whatever a companion was doing, it drops it.
  for (const [i, roam] of Object.entries(s.roam))
    s.roam[Number(i)] = { ...roam, to: null, prop: null, idle: null, restUntil: 0 };

  const party = s.party.flatMap((m, member) => (m.downed ? [] : [{ m, member }]));
  const foes = placements(content, group);
  const combat = createCombat(content, {
    seed: ctx.rng.int(0, 0x7fffffff),
    floor: fightFloor(walkGrid(content, s.map)),
    units: [
      ...party.map(({ m }) => ({
        spec: buildUnitSpec(content, m.build),
        team: "players" as const,
        at: m.pos,
        hp: m.hp,
      })),
      ...foes.map((f) => f.at),
    ],
  });
  s.goal = null;
  s.fight = {
    combat,
    units: Object.fromEntries([
      ...party.map(({ member }, i) => [`p${i + 1}`, { member }]),
      ...foes.map(({ who }, i) => [`m${i + 1}`, who]),
    ]),
    groups: [spotter],
    unseenFor: 0,
  };
  wakes(ctx, spotter);
  ctx.events.push({ type: "fightStarted", groups: [spotter], spottedBy: spotter });
}

/** Some time of the fight in progress, then its end if it came. */
export function stepFight(
  ctx: Ctx,
  input: RunInput,
  options: { ticks: number; autoLeader: boolean },
): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const played = options.autoLeader ? autoInput(content, fight.combat, ctx.rng) : input.fight;
  const step = stepCombat(content, fight.combat, played ?? {}, options.ticks);
  if (step.events.length > 0) ctx.events.push({ type: "fight", events: step.events });
  const combat = step.state;
  carryWounds(ctx, fight, combat);

  const seconds = content.combat.tickSeconds * options.ticks;
  const { escapeSeconds } = content.rules.run.explore;
  const unseenFor = anyoneSeen(ctx, combat) ? 0 : round(fight.unseenFor + seconds);
  s.fight = { ...fight, combat, unseenFor };

  if (combat.winner === "players") endFight(ctx, "won");
  else if (combat.winner === "monsters") endFight(ctx, "wiped");
  else if (unseenFor >= escapeSeconds - 1e-9 || isFarAway(content, combat))
    endFight(ctx, "escaped");
  else othersJoin(ctx);
}

/** The party's health follows the fight's, and so does where everyone stands. */
function carryWounds(ctx: Ctx, fight: LocalFight, combat: CombatState): void {
  for (const [id, who] of Object.entries(fight.units)) {
    if (!("member" in who)) continue;
    const { hp, downed } = combat.units[id] as Unit;
    const body = combat.bodies[id];
    setMember(ctx, who.member, {
      hp: downed ? 0 : hp,
      downed,
      ...(body ? { pos: body.pos, angle: body.angle } : {}),
    });
  }
}

const hexesOf = (combat: CombatState, team: Unit["team"]): Hex[] =>
  standing(combat, team).flatMap((u) => {
    const body = combat.bodies[u.id];
    return body ? [worldToHex(body.pos)] : [];
  });

/** Whether a monster of the fight sees somebody of the party. */
function anyoneSeen(ctx: Ctx, combat: CombatState): boolean {
  const party = hexesOf(combat, "players");
  return hexesOf(combat, "monsters").some((m) => party.some((p) => sees(ctx, m, p)));
}

/** Whether the leader is far from every monster of the fight. */
function isFarAway(content: Content, combat: CombatState): boolean {
  const me = combat.bodies[leader(combat)?.id ?? ""];
  if (!me) return false;
  return standing(combat, "monsters").every(({ id }) => {
    const body = combat.bodies[id];
    return !body || distance(body.pos, me.pos) >= content.rules.run.explore.escapeDistance;
  });
}

/** Monsters who see the party fight come in as well. */
function othersJoin(ctx: Ctx): void {
  const { content, s } = ctx;
  const party = hexesOf((s.fight as LocalFight).combat, "players");
  for (const group of s.groups) {
    if (!notices(ctx, group, party)) continue;
    const fight = s.fight as LocalFight;
    const foes = placements(content, group);
    const { state, ids } = joinCombat(
      content,
      fight.combat,
      foes.map((f) => f.at),
    );
    const units = { ...fight.units };
    foes.forEach(({ who }, i) => (units[ids[i] as string] = who));
    s.fight = { ...fight, combat: state, units, groups: [...fight.groups, group.id] };
    wakes(ctx, group.id);
    ctx.events.push({ type: "fightJoined", group: group.id });
  }
}

/**
 * The end of the fight in progress. Always: the XP of the monsters downed is
 * shared among those who fought (each its share rounded up), groups with
 * every monster down are dead and roll their room's `fightLoot`.
 * - won: members downed stand up with `downedHpAfterWin` of max HP; the
 *   boss room's fight completes the run.
 * - escaped (D16): `fleeLootLost` of the pack's items (rounded up) are
 *   dropped; members downed are injured and come along at 1 HP; the groups'
 *   other monsters go home, asleep, at full health, calm for `escapeSeconds`.
 * - wiped (D25): everyone downed is injured, the run ends; the XP is kept.
 */
function endFight(ctx: Ctx, outcome: "won" | "escaped" | "wiped"): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const index = indexContent(content);

  const fought: number[] = [];
  const downedHere: number[] = [];
  let xp = 0;
  const downMonsters = new Map<string, Set<number>>();
  for (const [id, who] of Object.entries(fight.units)) {
    const unit = fight.combat.units[id] as Unit;
    if ("member" in who) {
      fought.push(who.member);
      if (unit.downed) downedHere.push(who.member);
    } else if (unit.downed) {
      xp += monsterXp(content, unit.level, unit.tags.includes(ELITE_TAG));
      const set = downMonsters.get(who.group) ?? new Set<number>();
      set.add(who.monster);
      downMonsters.set(who.group, set);
    }
  }

  // Groups: monsters down stay down; the dead are dead, the others go home.
  const calmUntil = round(s.time + content.rules.run.explore.escapeSeconds);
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
