import { describe, expect, it, vi } from "vitest";
import { hexToWorld, worldToHex } from "../../src/space.ts";
import type { Unit } from "../../src/combat/types.ts";
import { hex, hexDistance, hexKey } from "../../src/hex.ts";
import { runSummary } from "../../src/run/summary.ts";
import { memberMaxHp, monsterXp } from "../../src/run/party.ts";
import { stepRun } from "../../src/run/step.ts";
import type { RunEvent, RunState } from "../../src/run/types.ts";
import { asciiMap, content, item, play, runOn } from "./helpers.ts";
import { isWalkable } from "./fake-map.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const explore = content.rules.run.explore;

/**
 * West: the entrance. A corridor east to a rat den (two rats, r), with a
 * spider (s) just behind them, a goblin (g) round the corner far away,
 * and the crypt's skeleton (k) behind a wall at the far end.
 */
const dungeon = () =>
  asciiMap(
    [
      "###################################",
      "#.....##########...........########",
      "#..@.................r..s.........#",
      "#.....##########.......r...######.#",
      "###########################.....#.#",
      "###########################..g..#.#",
      "################################k.#",
      "###################################",
    ],
    {
      rooms: [
        { id: "start", template: "warren-entrance", at: "@", radius: 2, links: ["den"] },
        { id: "den", template: "rat-nest", at: "r", radius: 3, links: ["nook"] },
        { id: "nook", template: "spider-hollow", at: "s", radius: 1 },
        { id: "far", template: "goblin-den", at: "g", radius: 2 },
        { id: "crypt", template: "crypt-gate", at: "k", radius: 1 },
      ],
      groups: [
        {
          id: "rats",
          room: "den",
          monsters: [
            { monster: "giant-rat", at: "r" },
            { monster: "giant-rat", at: "r" },
          ],
        },
        { id: "spider", room: "nook", monsters: [{ monster: "cave-spider", at: "s" }] },
        { id: "goblin", room: "far", monsters: [{ monster: "goblin-scout", at: "g" }] },
        { id: "skeleton", room: "crypt", monsters: [{ monster: "skeleton-warrior", at: "k" }] },
      ],
      end: "crypt",
    },
  );

/** Fixes the two rats' homes: the second "r" marks the second rat. */
function made() {
  const m = dungeon();
  const rats = m.all("r");
  m.groups[0]!.monsters[1]!.home = rats[1]!;
  return m;
}

/** Walks the party east until the rats notice it. */
function untilSpotted(): { state: RunState; events: RunEvent[]; made: ReturnType<typeof made> } {
  const m = made();
  const s = stepRun(content, runOn(m), { goTo: m.at("r") }).state;
  const { state, events } = play(s, 40, {}, { until: (st) => st.fight !== null });
  return { state, events, made: m };
}

/** The fight in progress, changed by hand (a test shortcut to an outcome). */
function rigFight(state: RunState, change: (units: Record<string, Unit>, s: RunState) => void) {
  const s = JSON.parse(JSON.stringify(state)) as RunState;
  change(s.fight!.combat.units, s);
  return s;
}

const memberUnit = (s: RunState, member: number): string =>
  Object.entries(s.fight!.units).find(([, w]) => "member" in w && w.member === member)![0];

const monsterUnits = (s: RunState): string[] =>
  Object.entries(s.fight!.units).flatMap(([id, w]) => ("group" in w ? [id] : []));

function allMonstersDown(s: RunState, units: Record<string, Unit>) {
  for (const id of monsterUnits(s)) {
    units[id]!.downed = true;
    units[id]!.hp = 0;
  }
  s.fight!.combat.winner = "players";
}

describe("sprinting into a fight", () => {
  it("ends the sprint: the leader is in the fight at its usual speed, and has not dodged", () => {
    const m = made();
    const { state } = play(
      runOn(m),
      40,
      { goTo: m.at("r"), sprint: true },
      { until: (s) => s.fight !== null },
    );
    expect(state.fight).not.toBeNull();
    expect(state.sprinting).toBe(false);
    const { events } = play(state, 0.5, { sprint: true });
    const inFight = events.flatMap((e) => (e.type === "fight" ? e.events : []));
    expect(inFight.some((e) => e.type === "dodged")).toBe(false);
  });
});

describe("monsters notice the party", () => {
  it("a group that sees a standing member within monsterSight starts a fight where it is", () => {
    const { state, events, made: m } = untilSpotted();
    const started = events.find((e) => e.type === "fightStarted");
    expect(started).toMatchObject({ type: "fightStarted", spottedBy: "rats" });
    const spotted = state.party.some(
      (p) => hexDistance(worldToHex(p.pos), m.at("r")) <= explore.monsterSight,
    );
    expect(spotted).toBe(true);
    expect(state.goal).toBeNull();
  });

  it("the fight is between the party and the group that saw it; the others sleep on", () => {
    const { state } = untilSpotted();
    const fight = state.fight!;
    expect(fight.groups).toEqual(["rats"]);
    expect(Object.fromEntries(state.groups.map((g) => [g.id, g.state]))).toEqual({
      rats: "fighting",
      spider: "asleep",
      goblin: "asleep",
      skeleton: "asleep",
    });
    // Units: the four members (p1..p4) and the two rats (m1, m2).
    expect(Object.keys(fight.combat.units).sort()).toEqual(["m1", "m2", "p1", "p2", "p3", "p4"]);
    expect(fight.units.p1).toEqual({ member: 0 });
    expect(fight.units.m2).toEqual({ group: "rats", monster: 1 });
  });

  it("another group that sees somebody of the party fight comes in as well", () => {
    const { state, made: m } = untilSpotted();
    const close = rigFight(state, (_, s) => {
      s.fight!.combat.bodies.p1!.pos = hexToWorld({ q: m.at("s").q - 3, r: m.at("s").r });
    });
    const { state: after, events } = play(close, 0.05);
    expect(events).toContainEqual({ type: "fightJoined", group: "spider" });
    expect(after.fight!.groups).toEqual(["rats", "spider"]);
    expect(after.fight!.units.m3).toEqual({ group: "spider", monster: 0 });
    expect(after.fight!.combat.units.m3!.sourceId).toBe("cave-spider");
    expect(after.groups.find((g) => g.id === "spider")!.state).toBe("fighting");
  });

  it("the fight is on the dungeon's own floor: every hex of it that can be walked on", () => {
    const { state } = untilSpotted();
    const { floor } = state.fight!.combat.arena;
    const walkable = state.map.floor.filter((key) => {
      const [q, r] = key.split(",").map(Number);
      return isWalkable(content, state.map, hex(q!, r!));
    });
    expect([...floor].sort()).toEqual(walkable.sort());
  });

  it("units start where they stood; wounds carry in", () => {
    const m = made();
    let s = runOn(m);
    s = { ...s, party: s.party.map((p, i) => (i === 1 ? { ...p, hp: 9 } : p)) };
    s = stepRun(content, s, { goTo: m.at("r") }).state;
    s = play(s, 40, {}, { until: (st) => st.fight !== null }).state;
    const { units, bodies } = s.fight!.combat;
    expect(units.p2!.hp).toBe(9);
    expect(hexKey(worldToHex(bodies.m1!.pos))).toBe(hexKey(m.all("r")[0]!));
    expect(worldToHex(bodies.p1!.pos)).toEqual(worldToHex(s.party[0]!.pos));
  });

  it("the party's places and health follow the fight's while it lasts", () => {
    const { state } = untilSpotted();
    const before = state.party[0]!.pos;
    const after = play(state, 0.5, { fight: { move: { x: -1, y: 0 } } }).state;
    expect(after.party[0]!.pos.x).toBeLessThan(before.x);
    expect(after.party[0]!.pos).toEqual(after.fight!.combat.bodies.p1!.pos);
  });
});

describe("the end of a fight", () => {
  it("winning gives the room's loot and the XP, and stands the downed up", () => {
    const { state } = untilSpotted();
    const odo = memberUnit(state, 3);
    const rigged = rigFight(state, (units, s) => {
      units[odo]!.downed = true;
      units[odo]!.hp = 0;
      allMonstersDown(s, units);
    });
    const { state: after, events } = play(rigged, 0.05);
    expect(after.fight).toBeNull();
    expect(events.map((e) => e.type)).toContain("fightWon");
    expect(after.groups.find((g) => g.id === "rats")!.state).toBe("dead");
    // Loot: the rat nest's fightLoot.
    expect(events.filter((e) => e.type === "lootFound" && e.source === "fight")).toHaveLength(1);
    // XP: two rats, shared among the four who fought.
    const total = 2 * monsterXp(content, 6, false);
    const xp = events.flatMap((e) => (e.type === "xpGained" ? [e] : []));
    expect(xp.map((e) => e.member)).toEqual([0, 1, 2, 3]);
    for (const e of xp) expect(e.xp).toBe(Math.ceil(total / 4));
    // Odo stands up with a quarter of his health.
    const odoMax = memberMaxHp(content, after.party[3]!.build);
    expect(after.party[3]).toMatchObject({
      downed: false,
      hp: Math.max(1, Math.ceil(odoMax * content.rules.run.downedHpAfterWin)),
    });
    expect(events).toContainEqual({ type: "stoodUp", member: 3, hp: after.party[3]!.hp });
  });

  it("whoever has fought their way into a room knows it before they take another step", () => {
    const { state } = untilSpotted();
    const den = Object.values(state.map.rooms).find((r) => !r.visited)!;
    const rigged = rigFight(state, (units, s) => allMonstersDown(s, units));
    const { combat } = rigged.fight!;
    const p1 = { ...combat.bodies.p1!, pos: hexToWorld(den.centre) };
    const inside = {
      ...rigged,
      fight: { ...rigged.fight!, combat: { ...combat, bodies: { ...combat.bodies, p1 } } },
    };
    const { state: after, events } = play(inside, 1, {}, { until: (s) => s.fight === null });
    expect(after.fight).toBeNull();
    expect(after.explored).toContain(hexKey(den.centre));
    expect(events).toContainEqual({ type: "roomEntered", room: den.id });
  });

  it("a real fight against the den is won on autoplay", () => {
    const { state } = untilSpotted();
    const { state: after, events } = play(
      state,
      120,
      {},
      {
        autoLeader: true,
        until: (s) => s.fight === null,
      },
    );
    expect(after.fight).toBeNull();
    expect(events.some((e) => e.type === "fightWon")).toBe(true);
    // HP carried out of the fight.
    expect(after.party.every((p) => p.hp <= memberMaxHp(content, p.build))).toBe(true);
  });

  it("escaping drops half the pack, injures the downed and sends the monsters home healed", () => {
    const { state } = untilSpotted();
    const leader = memberUnit(state, 0);
    const odo = memberUnit(state, 3);
    const [rat1] = monsterUnits(state);
    const rigged = rigFight(state, (units, s) => {
      s.pack.items = [item("leather-cap"), item("leather-cap"), item("leather-vest")];
      units[odo]!.downed = true;
      units[odo]!.hp = 0;
      units[rat1!]!.downed = true;
      units[rat1!]!.hp = 0;
      // The leader is far from every rat, back at the entrance.
      for (const id of monsterUnits(s)) s.fight!.combat.bodies[id]!.pos = hexToWorld(hex(28, 4));
      s.fight!.combat.bodies[leader]!.pos = hexToWorld(s.map.start);
      s.fight!.awayFor = content.rules.run.explore.escapeAwaySeconds;
    });
    const { state: after, events } = play(rigged, 0.05);
    expect(after.fight).toBeNull();
    const escaped = events.find((e) => e.type === "escaped");
    expect(escaped).toMatchObject({ groups: ["rats"] });
    expect(escaped && escaped.type === "escaped" && escaped.lost).toHaveLength(2);
    expect(after.pack.items).toHaveLength(1);
    expect(after.party[3]).toMatchObject({ downed: false, hp: 1 });
    expect(after.party[3]!.injuries).toHaveLength(1);
    const rats = after.groups.find((g) => g.id === "rats")!;
    expect(rats.state).toBe("asleep");
    expect(rats.monsters.map((m) => m.down)).toEqual([true, false]);
    expect(rats.calmUntil).toBeGreaterThan(after.time);
    // Not straight back into it: the group stays calm a moment.
    expect(play(after, 0.5).state.fight).toBeNull();
  });

  /** Whether the party is away a tick later, `far` from every monster and so for `seconds` already. */
  const awayAt = (far: number, seconds: number) => {
    const { state } = untilSpotted();
    const rigged = rigFight(state, (_, s) => {
      const { bodies } = s.fight!.combat;
      const from = bodies[memberUnit(state, 0)]!.pos;
      for (const id of monsterUnits(s)) bodies[id]!.pos = { x: from.x + far, y: from.y };
      s.fight!.awayFor = seconds;
    });
    const { events } = play(rigged, content.combat.tickSeconds);
    return events.some((e) => e.type === "escaped");
  };
  const { escapeDistance, escapeAwaySeconds } = content.rules.run.explore;

  it("the party gets away once the player is far enough from every monster, and no sooner", () => {
    expect(awayAt(escapeDistance + 0.5, escapeAwaySeconds)).toBe(true);
    expect(awayAt(escapeDistance - 0.5, escapeAwaySeconds)).toBe(false);
  });

  it("nobody has run away when the last monster near by falls and another is still far off", () => {
    expect(awayAt(escapeDistance + 0.5, 0)).toBe(false);
  });

  it("the party also gets away when no monster has seen it for escapeSeconds", () => {
    const { state } = untilSpotted();
    const dt = content.combat.tickSeconds;
    const start = state.map.start;
    const put = (s: RunState, id: string, q: number) =>
      (s.fight!.combat.bodies[id]!.pos = hexToWorld(hex(q, start.r)));
    // Out of the monsters' sight, but not yet far away.
    const rigged = rigFight(state, (_, s) => {
      [0, 1, 2, 3].forEach((m) => put(s, memberUnit(s, m), start.q + m * 0.5));
      for (const id of monsterUnits(s)) put(s, id, start.q + 11);
      s.fight!.unseenFor = explore.escapeSeconds - dt;
    });
    const { state: after, events } = play(rigged, dt);
    expect(after.fight).toBeNull();
    expect(events.some((e) => e.type === "escaped")).toBe(true);
    // Seen, the clock starts again.
    const seen = rigFight(rigged, (_, s) => {
      put(s, monsterUnits(s)[0]!, start.q + 4);
    });
    expect(play(seen, dt).state.fight!.unseenFor).toBe(0);
  });

  it("a wipe ends the run: the downed are injured, the pack is lost, the XP kept", () => {
    const { state } = untilSpotted();
    const leader = memberUnit(state, 0);
    const rigged = rigFight(state, (units, s) => {
      s.pack.items = [item("leather-cap")];
      units[leader]!.downed = true;
      units[leader]!.hp = 0;
      s.fight!.combat.winner = "monsters";
    });
    const { state: after, events } = play(rigged, 0.05);
    expect(after.outcome).toBe("wiped");
    expect(events.at(-1)).toEqual({ type: "runEnded", outcome: "wiped" });
    expect(after.party[0]!.injuries).toHaveLength(1);
    const summary = runSummary(content, after);
    expect(summary.items).toEqual([]);
    expect(summary.outcome).toBe("wiped");
    // A finished run steps no more.
    expect(stepRun(content, after, {}).state).toBe(after);
  });

  it("winning the boss room's fight completes the run", () => {
    const m = made();
    let s = runOn(m);
    // The crypt's skeleton alone: the party is brought next to it.
    s = {
      ...s,
      groups: s.groups.map((g) => (g.id === "skeleton" ? g : { ...g, state: "dead" as const })),
      party: s.party.map((p) => ({ ...p, pos: hexToWorld(hex(30, 6)) })),
    };
    s = play(s, 5, {}, { until: (st) => st.fight !== null }).state;
    expect(s.fight!.groups).toEqual(["skeleton"]);
    const { state: after, events } = play(
      rigFight(s, (units, st) => allMonstersDown(st, units)),
      0.05,
    );
    expect(after.complete).toBe(true);
    expect(events).toContainEqual({ type: "runComplete", room: "crypt" });
    expect(after.outcome).toBeNull();
  });
});
