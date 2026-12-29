/**
 * Fights in place (Guillaume, 18 Dec 2026): when monsters notice the party,
 * the combat engine plays a fight right there, on the dungeon's own floor.
 * Wounds carry in and out; the fight ends won, wiped (D25) or escaped (D16).
 */
import { indexContent, type Content } from "@dungeonsurge/content";
import { buildUnitSpec } from "../character/build.ts";
import { autoInput, type Hands } from "../combat/auto.ts";
import { leader, standing } from "../combat/context.ts";
import { createCombat, joinCombat, stepCombat } from "../combat/engine.ts";
import { countHabits } from "../combat/habits.ts";
import type { CombatState, Placement, Unit, WavePlacement } from "../combat/types.ts";
import { ELITE_TAG, monsterUnitSpec } from "../encounter/monster.ts";
import type { HexKey, WalkGrid } from "../grid.ts";
import { hexDistance, hexKey, type Hex } from "../hex.ts";
import { distance, hexToWorld, worldToHex } from "../space.ts";
import { searchForCraft } from "./craft.ts";
import { seesHex } from "./geometry.ts";
import { aroundFire, hearthOf, isBarred } from "./meeting.ts";
import { walkGrid } from "./paths.ts";
import { memberMaxHp, monsterXp, shareOf } from "./party.ts";
import { scaledSpec } from "./scale.ts";
import { endRun, giveLoot, injure, roomName, round, setMember, type Ctx } from "./shared.ts";
import { settleTraps } from "./secrets.ts";
import { updateSight } from "./sight.ts";
import type { GroupMonster, LocalFight, MonsterGroup, Room, RunInput, RunMember } from "./types.ts";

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
 * within `monsterSight`. Those behind people who have yet to join wait for them. One that has just gone home after the party escaped
 * it stays calm until `calmUntil`.
 */
export function notices(ctx: Ctx, group: MonsterGroup, party: readonly Hex[]): boolean {
  if (group.state !== "asleep" || (group.calmUntil ?? 0) > ctx.s.time) return false;
  return group.monsters.some(
    (m) =>
      !m.down &&
      !isBarred(ctx.s, m.home) &&
      m.wave === undefined &&
      party.some((h) => sees(ctx, m.home, h)),
  );
}

const sees = ({ content, s }: Ctx, monster: Hex, member: Hex): boolean =>
  hexDistance(monster, member) <= content.rules.run.explore.monsterSight &&
  seesHex(content, s.map, monster, member);

/** A group's standing monsters, where they wait: those who fight at once, and the waves that follow. */
function placements({ content, s }: Ctx, group: MonsterGroup) {
  const level = s.scale?.level ?? indexContent(content).territories.get(s.territory)?.level;
  const standing = group.monsters.flatMap((m, i) => (m.down ? [] : [{ m, i }]));
  const cues = indexContent(content).encounters.get(group.encounter)?.waves ?? [];
  const unit = (m: GroupMonster): Placement => {
    const spec = scaledSpec(monsterUnitSpec(content, m.monster, m.elite, level), s.scale);
    return {
      spec,
      team: "monsters",
      at: hexToWorld(m.home),
      ...(m.wounds && { hp: Math.max(1, spec.maxHp - m.wounds) }),
    };
  };
  const now = standing.filter(({ m }) => m.wave === undefined);
  const waves = cues.flatMap((cue, wave) => {
    const units = standing.filter(({ m }) => m.wave === wave);
    if (units.length === 0) return [];
    // The first of them may be down since an earlier fight: then nothing is waited for.
    const who = now.findIndex(({ i }) => i === 0);
    return [{ units, when: "hurt" in cue ? { hurt: cue.hurt, who } : { standing: cue.standing } }];
  });
  return {
    units: now.map(({ m }) => unit(m)),
    waves: waves.map((w): WavePlacement => ({
      when: w.when,
      units: w.units.map(({ m }) => unit(m)),
    })),
    /** Which of the group's each one is, in the order they get their ids. */
    who: [...now, ...waves.flatMap((w) => w.units)].map(({ i }) => ({
      group: group.id,
      monster: i,
    })),
  };
}

const wakes = (ctx: Ctx, id: string): void => {
  ctx.s.groups = ctx.s.groups.map((g) => (g.id === id ? { ...g, state: "fighting" } : g));
};

/** Starts the fight a group set off by seeing the party: the standing members with their wounds, and the group. */
export function startFight(ctx: Ctx, spotter: string): void {
  const { content, s } = ctx;
  const group = s.groups.find((g) => g.id === spotter);
  if (!group) throw new Error(`no monster group "${spotter}"`);
  s.sprinting = false;
  // Whatever a companion was doing, it drops it.
  for (const [i, roam] of Object.entries(s.roam))
    s.roam[Number(i)] = { ...roam, to: null, prop: null, idle: null, restUntil: 0 };

  const party = s.party.flatMap((m, member) => (m.downed ? [] : [{ m, member }]));
  const foes = placements(ctx, group);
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
      ...foes.units,
    ],
    waves: foes.waves,
    pressure: s.scale?.pressure,
  });
  s.goal = null;
  s.fight = {
    combat,
    units: Object.fromEntries([
      ...party.map(({ member }, i) => [`p${i + 1}`, { member }]),
      ...foes.who.map((who, i) => [`m${i + 1}`, who]),
    ]),
    groups: [spotter],
    unseenFor: 0,
    awayFor: 0,
  };
  wakes(ctx, spotter);
  settleTraps(ctx);
  ctx.events.push({ type: "fightStarted", groups: [spotter], spottedBy: spotter });
}

/** Some time of the fight in progress, then its end if it came. */
export function stepFight(
  ctx: Ctx,
  input: RunInput,
  options: { ticks: number; autoLeader: boolean | Hands },
): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const { autoLeader } = options;
  const hands = autoLeader === true ? {} : autoLeader;
  const played = hands ? autoInput(content, fight.combat, ctx.rng, hands) : input.fight;
  const step = stepCombat(content, fight.combat, played ?? {}, options.ticks);
  if (step.events.length > 0) {
    ctx.events.push({ type: "fight", events: step.events });
    s.habits = countHabits(content, s.habits, step.state, step.events);
  }
  const combat = step.state;
  carryWounds(ctx, fight, combat);

  const seconds = content.combat.tickSeconds * options.ticks;
  const { escapeSeconds, escapeAwaySeconds } = content.rules.run.explore;
  const unseenFor = anyoneSeen(ctx, combat) ? 0 : round(fight.unseenFor + seconds);
  // For a moment, not at once: when the last one near falls and an archer is left far off, nobody has run away.
  const awayFor = isFarAway(content, combat) ? round(fight.awayFor + seconds) : 0;
  s.fight = { ...fight, combat, unseenFor, awayFor };

  if (combat.winner === "players") endFight(ctx, "won");
  else if (combat.winner === "monsters") endFight(ctx, "wiped");
  else if (unseenFor >= escapeSeconds - 1e-9 || awayFor >= escapeAwaySeconds - 1e-9)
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
    const foes = placements(ctx, group);
    const { state, ids } = joinCombat(content, fight.combat, foes.units, foes.waves);
    const units = { ...fight.units };
    foes.who.forEach((who, i) => (units[ids[i] as string] = who));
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
 *   dropped (nothing in a territory for `newcomers`); members downed are injured and come along at 1 HP; the groups'
 *   other monsters go home, asleep, at full health, calm for `escapeSeconds`.
 * - wiped (D25): everyone downed is injured, the run ends; the XP is kept.
 *   In a territory for `newcomers` the run goes on instead: see `wakeUp`.
 */
function endFight(ctx: Ctx, outcome: "won" | "escaped" | "wiped"): void {
  const { content, s } = ctx;
  const fight = s.fight as LocalFight;
  const index = indexContent(content);

  const fought: number[] = [];
  const downedHere: number[] = [];
  let xp = 0;
  const downMonsters = new Map<string, Set<number>>();
  /** Health the others lost, which stays lost where newcomers fight (`wounds`). */
  const lost = new Map<string, number>();
  const { newcomers = false } = index.territories.get(s.territory) ?? {};
  /** Those of a wave who came, and are no surprise any more. */
  const known = new Set<string>();
  for (const [id, who] of Object.entries(fight.units)) {
    const unit = fight.combat.units[id];
    // It was still waiting for its moment.
    if (!unit) continue;
    if ("group" in who) {
      known.add(`${who.group}:${who.monster}`);
      lost.set(`${who.group}:${who.monster}`, unit.maxHp - unit.hp);
    }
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
    /** Somebody is left who can call the others: those stay hidden. */
    const calls = g.monsters.some((m, i) => m.wave === undefined && !m.down && !down.has(i));
    const monsters = g.monsters.map((m, i) => {
      const { wave: _, ...seen } = m;
      if (down.has(i)) return { ...seen, down: true };
      const wounds = newcomers ? (lost.get(`${g.id}:${i}`) ?? 0) : 0;
      const met = wounds > 0 ? { ...seen, wounds } : seen;
      // Whoever fell and wakes again finds the fight as it was, but for the monsters beaten.
      const hides = calls && (outcome === "wiped" || !known.has(`${g.id}:${i}`));
      return hides ? { ...m, ...(wounds > 0 && { wounds }) } : met;
    });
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
    const each = Math.ceil((xp * (s.scale?.xp ?? 1)) / fought.length);
    for (const i of fought) {
      setMember(ctx, i, { xp: (s.party[i] as RunMember).xp + each });
      ctx.events.push({ type: "xpGained", member: i, xp: each });
    }
  }

  if (outcome === "wiped" && newcomers) {
    wakeUp(ctx);
  } else if (outcome === "wiped") {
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
  } else if (outcome === "escaped") {
    // Running must not cost newcomers more than falling does.
    const share = newcomers ? 0 : content.rules.run.fleeLootLost;
    const lose = Math.ceil(s.pack.items.length * share);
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
    if (outcome === "won") searchForCraft(ctx);
  }
  // The fight has moved them: what they see from here is known without another step.
  updateSight(ctx);
  // Whoever is fleeing has not won, even if the boss fell behind them.
  if (outcome !== "escaped" && !s.complete) {
    const boss = died.find((g) => index.rooms.get(s.map.rooms[g.room]?.template ?? "")?.boss);
    if (boss) {
      s.complete = true;
      ctx.events.push({ type: "runComplete", room: boss.room });
    }
  }
}

/**
 * Newcomers fell: they wake in the last room with a camp,
 * in full health and with everything they had. Monsters already beaten stay beaten, the others keep
 * their wounds, so that whoever tries again gets there in the end.
 */
function wakeUp(ctx: Ctx): void {
  const { content, s } = ctx;
  const grid = walkGrid(content, s.map);
  const room = s.map.rooms[s.refuge] as Room;
  const fire = hearthOf(content, s.map, room);
  const spots = aroundFire(grid, fire, s.party.length, s.map.start);
  s.party.forEach((m, i) => {
    setMember(ctx, i, {
      ...spots[i],
      hp: memberMaxHp(content, m.build),
      downed: false,
    });
  });
  updateSight(ctx);
  ctx.events.push({ type: "rescued", room: room.id });
}

/** Where a fight was, for an injury's cause: the room of its first group. */
const placeName = (ctx: Ctx, fight: LocalFight): string => {
  const group = ctx.s.groups.find((g) => g.id === fight.groups[0]);
  return group ? roomName(ctx.content, ctx.s.map, group.room) : "the dark";
};
