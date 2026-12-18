import { describe, expect, it, vi } from "vitest";
import { hexToWorld, worldToHex } from "../../src/action/space.ts";
import type { Unit } from "../../src/combat/types.ts";
import { hex, hexAdd, hexDistance, hexesWithin, hexKey, type Hex } from "../../src/hex.ts";
import { runSummary } from "../../src/run/summary.ts";
import { toFight, toWorld } from "../../src/run/fight.ts";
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
  change(s.fight!.action.combat.units, s);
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
  s.fight!.action.combat.winner = "players";
}

describe("monsters notice the party", () => {
  it("a group that sees a standing member within monsterSight starts a fight where it is", () => {
    const { state, events, made: m } = untilSpotted();
    const started = events.find((e) => e.type === "fightStarted");
    expect(started).toMatchObject({ type: "fightStarted", spottedBy: "rats" });
    const fight = state.fight!;
    const spotted = state.party.some(
      (p) => hexDistance(worldToHex(p.pos), m.at("r")) <= explore.monsterSight,
    );
    expect(spotted).toBe(true);
    // The centre lies between the rats and the party, on the floor.
    expect(isWalkable(content, state.map, fight.centre)).toBe(true);
    expect(fight.centre.q).toBeLessThan(m.at("r").q);
    expect(fight.radius).toBe(explore.fightRadius);
    expect(state.goal).toBeNull();
  });

  it("asleep groups at home within the fight's radius join it; others sleep on", () => {
    const { state } = untilSpotted();
    const fight = state.fight!;
    expect(fight.groups.sort()).toEqual(["rats", "spider"]);
    const by = Object.fromEntries(state.groups.map((g) => [g.id, g.state]));
    expect(by).toEqual({
      rats: "fighting",
      spider: "fighting",
      goblin: "asleep",
      skeleton: "asleep",
    });
    // Units: the four members (p1..p4) and the three monsters (m1..m3).
    expect(Object.keys(fight.action.combat.units).sort()).toEqual([
      "m1",
      "m2",
      "m3",
      "p1",
      "p2",
      "p3",
      "p4",
    ]);
    expect(fight.units.p1).toEqual({ member: 0 });
    expect(fight.units.m3).toEqual({ group: "spider", monster: 0 });
  });

  it("the fight's arena walls are the dungeon's: every hex of it that cannot be walked on", () => {
    const { state } = untilSpotted();
    const fight = state.fight!;
    const blocked = new Set(fight.action.combat.arena.blocked);
    for (const h of hexesWithin(hex(0, 0), fight.radius)) {
      const world = hexAdd(h, fight.centre);
      expect(blocked.has(hexKey(h))).toBe(!isWalkable(content, state.map, world));
    }
  });

  it("units start where they stood, translated into the fight; wounds carry in", () => {
    const m = made();
    let s = runOn(m);
    s = { ...s, party: s.party.map((p, i) => (i === 1 ? { ...p, hp: 9 } : p)) };
    s = stepRun(content, s, { goTo: m.at("r") }).state;
    s = play(s, 40, {}, { until: (st) => st.fight !== null }).state;
    const units = s.fight!.action.combat.units;
    expect(units.p2!.hp).toBe(9);
    expect(toWorld(s, units.m1!.position)).toEqual(m.all("r")[0]);
    expect(toFight(s, toWorld(s, hex(2, -1)))).toEqual(hex(2, -1));
  });

  it("the leader's input is in fight coordinates: walking west moves its body west", () => {
    const { state } = untilSpotted();
    const id = memberUnit(state, 0);
    const before = state.fight!.action.bodies[id]!.pos;
    const after = stepRun(content, state, { fight: { move: { x: -1, y: 0 } } }).state;
    expect(after.fight!.action.bodies[id]!.pos.x).toBeLessThan(before.x);
  });

  it("a paused fight comes back unchanged but for the pause", () => {
    const { state } = untilSpotted();
    const paused = stepRun(content, state, { pause: true }).state;
    expect(paused.fight!.action.paused).toBe(true);
    expect(paused.fight!.action.time).toBe(state.fight!.action.time);
    expect(stepRun(content, paused, {}).state).toBe(paused);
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
    expect(after.groups.find((g) => g.id === "spider")!.state).toBe("dead");
    // Loot: the rat nest's fightLoot (the spider hollow's too).
    expect(events.filter((e) => e.type === "lootFound" && e.source === "fight")).toHaveLength(2);
    // XP: two rats and a spider, shared among the four who fought.
    const total = 2 * monsterXp(content, 6, false) + monsterXp(content, 8, false);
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
    // Everyone stands where their body was, back in world coordinates.
    const body = rigged.fight!.action.bodies[memberUnit(rigged, 0)]!.pos;
    const c = hexToWorld(rigged.fight!.centre);
    expect(after.party[0]!.pos.x).toBeCloseTo(body.x + c.x);
    expect(after.party[0]!.pos.y).toBeCloseTo(body.y + c.y);
  });

  it("a real fight against two rats and a spider is won on autoplay", () => {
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
      // The leader slips out to the fight's edge.
      const edge = hex(-s.fight!.radius, 0);
      const free = !s.fight!.action.combat.arena.blocked.includes(hexKey(edge));
      expect(free).toBe(true);
      units[leader]!.position = edge;
      s.fight!.action.bodies[leader]!.pos = hexToWorld(edge);
    });
    const { state: after, events } = play(rigged, 0.05);
    expect(after.fight).toBeNull();
    const escaped = events.find((e) => e.type === "escaped");
    expect(escaped).toMatchObject({ groups: ["rats", "spider"] });
    expect(escaped && escaped.type === "escaped" && escaped.lost).toHaveLength(2);
    expect(after.pack.items).toHaveLength(1);
    expect(after.party[3]).toMatchObject({ downed: false, hp: 1 });
    expect(after.party[3]!.injuries).toHaveLength(1);
    const rats = after.groups.find((g) => g.id === "rats")!;
    expect(rats.state).toBe("asleep");
    expect(rats.monsters.map((m) => m.down)).toEqual([true, false]);
    expect(rats.calmUntil).toBeGreaterThan(after.time);
    expect(after.groups.find((g) => g.id === "spider")!.state).toBe("asleep");
    // Not straight back into it: the group stays calm a moment.
    expect(play(after, 0.5).state.fight).toBeNull();
  });

  it("the party also gets away when no monster has seen it for escapeSeconds", () => {
    const { state } = untilSpotted();
    const dt = content.rules.action.tickSeconds;
    const spots = [hex(-1, 0), hex(-2, 0), hex(-3, 0), hex(-4, 0)];
    const far = [hex(7, 0), hex(8, 0), hex(7, -1)];
    const rigged = rigFight(state, (units, s) => {
      const put = (id: string, h: Hex) => {
        units[id]!.position = h;
        s.fight!.action.bodies[id]!.pos = hexToWorld(h);
      };
      [0, 1, 2, 3].forEach((m, i) => put(memberUnit(s, m), spots[i]!));
      monsterUnits(s).forEach((id, i) => put(id, far[i]!));
      s.fight!.unseenFor = explore.escapeSeconds - dt / 2;
    });
    // Eight hexes apart: out of the monsters' sight.
    const { state: after, events } = play(rigged, dt);
    expect(after.fight).toBeNull();
    expect(events.some((e) => e.type === "escaped")).toBe(true);
    // Seen, the clock starts again.
    const seen = rigFight(rigged, (_, s) => {
      s.fight!.unseenFor = 1;
    });
    const close = rigFight(seen, (units, s) => {
      const id = monsterUnits(s)[0]!;
      units[id]!.position = hex(1, 0);
      s.fight!.action.bodies[id]!.pos = hexToWorld(hex(1, 0));
    });
    expect(play(close, dt).state.fight!.unseenFor).toBe(0);
  });

  it("a wipe ends the run: the downed are injured, the pack is lost, the XP kept", () => {
    const { state } = untilSpotted();
    const leader = memberUnit(state, 0);
    const rigged = rigFight(state, (units, s) => {
      s.pack.items = [item("leather-cap")];
      units[leader]!.downed = true;
      units[leader]!.hp = 0;
      s.fight!.action.combat.winner = "monsters";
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
