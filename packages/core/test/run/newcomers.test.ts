import { indexContent, type CharacterBuild } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyRunCommand,
  blankForm,
  createRng,
  createRun,
  hearthOf,
  hexAdd,
  hexToWorld,
  isWithThem,
  memberMaxHp,
  playFrom,
  playRun,
  register,
  rollLoot,
  runSummary,
  stepRun,
  validateBuild,
  type RunEvent,
  type RunState,
} from "../../src/index.ts";
import { copyOf } from "../../src/run/shared.ts";
import { content, hexOf, play, starterParty } from "./helpers.ts";

const { territory } = content.registration;
const [meeting] = content.meetings;
const skills = content.registration.skills.map((s) => s.skill);

/** Somebody who has just signed up at the guild. */
const newcomer = (skill = skills[0]!): CharacterBuild =>
  register(content, { ...blankForm(content), name: "Mina", skill }, "mina");
const begin = (seed = 1, party = [newcomer()]): RunState =>
  createRun(content, { territory, party, seed });
const fire = (s: RunState) => hearthOf(content, s.map, s.map.rooms[s.meeting!.room]!);
/** The run up to the moment the newcomer walks in on the people by the fire. */
const found = playFrom(content, begin(), { until: isWithThem }).state;
const joined = () => {
  const result = applyRunCommand(content, found, { type: "welcome" });
  if (!result.ok) throw new Error(result.error);
  return result;
};

/** The run up to a fight against the boss with everybody there; `hurt`: once it has lost so much. */
function atTheBoss(when: (s: RunState) => boolean = () => true): RunState {
  const played = playFrom(content, joined().state, {
    until: (s) => s.fight !== null && s.fight.groups.some((g) => isBoss(s, g)) && when(s),
  });
  expect(played.state.fight).not.toBeNull();
  return played.state;
}
const isBoss = (s: RunState, group: string): boolean => {
  const room = s.groups.find((g) => g.id === group)?.room ?? "";
  return indexContent(content).rooms.get(s.map.rooms[room]?.template ?? "")?.boss === true;
};
/** Everybody in the party is struck down. */
const fall = (s: RunState): { state: RunState; events: RunEvent[] } => {
  const units = copyOf(s.fight!.combat.units);
  for (const [id, who] of Object.entries(s.fight!.units))
    if ("member" in who) Object.assign(units[id]!, { hp: 0, downed: true });
  return play(
    { ...s, fight: { ...s.fight!, combat: { ...s.fight!.combat, units } } },
    5,
    {},
    {
      until: (now) => now.fight === null,
    },
  );
};

describe("the first run of somebody new", () => {
  it("goes through its rooms in the order they are named, whatever the seed", () => {
    const { path } = indexContent(content).territories.get(territory)!;
    const names = "rooms" in path ? path.rooms : [];
    for (let seed = 1; seed <= 20; seed++) {
      const { map } = begin(seed);
      let at = map.rooms[map.entrance]!;
      const met: string[] = [];
      const been = new Set([at.id]);
      for (;;) {
        const next = at.links
          .map((id) => map.rooms[id]!)
          .find((r) => r.path.main && !been.has(r.id));
        if (!next) break;
        been.add(next.id);
        met.push(next.template);
        at = next;
      }
      expect(met).toEqual(names);
    }
  });

  it("can be finished with every first skill, also by somebody who never dodges", () => {
    for (const skill of skills)
      for (const notices of [1, 0]) {
        const { state } = playRun(content, {
          territory,
          party: [newcomer(skill)],
          seed: 7,
          hands: { notices },
        });
        expect([skill, notices, state.complete, state.outcome]).toEqual([
          skill,
          notices,
          true,
          "extracted",
        ]);
        expect(state.party).toHaveLength(4);
        // And has learned something on the way.
        expect(runSummary(content, state).party[0]!.level).toBeGreaterThanOrEqual(2);
      }
  }, 60_000);
});

/** Somebody new to it all: stands still half of the time, walks past where they mean to go, never dodges. */
const CLUMSY = { notices: 0, idles: 0.5, strays: 45 };

describe("the first run of somebody who has never played", () => {
  it("nobody alone has more than two monsters on them, and no room takes them many tries", () => {
    for (const [i, skill] of skills.entries()) {
      const tries: Record<string, number> = {};
      let most = 0;
      let at = "";
      const { state } = playRun(content, {
        territory,
        party: [newcomer(skill)],
        seed: i + 1,
        hands: CLUMSY,
        until: (s) => {
          const group = s.groups.find((g) => g.id === s.fight?.groups[0]);
          const room = s.map.rooms[group?.room ?? ""]?.template ?? "";
          if (room && !at) tries[room] = (tries[room] ?? 0) + 1;
          at = room;
          const foes = Object.values(s.fight?.combat.units ?? {}).filter(
            (u) => u.team === "monsters" && !u.downed,
          );
          if (s.party.length === 1) most = Math.max(most, foes.length);
          return false;
        },
      });
      expect(state.complete).toBe(true);
      expect(most).toBeLessThanOrEqual(2);
      for (const [room, times] of Object.entries(tries))
        expect([skill, room, times <= (room === "hask-hall" ? 6 : 3)]).toEqual([skill, room, true]);
    }
  }, 60_000);
});

describe("falling as a newcomer", () => {
  it("those they hurt are still hurt at the next try", () => {
    const foe = (s: RunState) =>
      Object.values(s.fight!.combat.units).find((u) => u.team === "monsters")!;
    const hurt = playFrom(content, begin(), {
      until: (s) => s.fight !== null && foe(s).hp < foe(s).maxHp,
    }).state;
    const left = foe(hurt).hp;
    expect(left).toBeGreaterThan(0);
    const again = playFrom(content, fall(hurt).state, { until: (s) => s.fight !== null }).state;
    expect(foe(again).hp).toBe(left);
  });

  it("they wake by the last fire, unhurt, with everything they had", () => {
    const start = playFrom(content, begin(), { until: (s) => s.fight !== null }).state;
    const { state, events } = fall(start);
    expect(events).toContainEqual({ type: "rescued", room: state.refuge });
    expect(state.outcome).toBeNull();
    expect(state.pack).toEqual(start.pack);
    const [leader] = state.party;
    expect(leader!.hp).toBe(memberMaxHp(content, leader!.build));
    expect(leader!.injuries).toEqual([]);
    expect(state.map.rooms[state.refuge]!.hexes).toContain(
      `${hexOf(state, 0).q},${hexOf(state, 0).r}`,
    );
  });

  it("the boss is there again, and those he calls wait again for their moment", () => {
    const half = atTheBoss((s) => Object.keys(s.fight!.combat.units).length > 5);
    const { state } = fall(half);
    const boss = state.groups.find((g) => isBoss(state, g.id))!;
    expect(boss.state).toBe("asleep");
    expect(boss.monsters.filter((m) => m.wave !== undefined && !m.down)).toHaveLength(2);
  });

  it("everybody wakes together once they are a party, around the fire they met at", () => {
    const { state } = fall(atTheBoss());
    expect(state.refuge).toBe(state.meeting!.room);
    const places = state.party.map((_, i) => `${hexOf(state, i).q},${hexOf(state, i).r}`);
    expect(new Set(places).size).toBe(4);
    expect(state.party.every((m) => !m.downed && m.injuries.length === 0)).toBe(true);
  });
});

describe("the people by the last fire", () => {
  it("wait there from the start, not yet in the party", () => {
    const s = begin();
    expect(s.party).toHaveLength(1);
    expect(s.meeting!.people.map((p) => p.build.id)).toEqual(
      meeting!.members.map((m) => m.companion),
    );
    expect(s.map.rooms[s.meeting!.room]!.template).toBe(meeting!.room);
  });

  it("each have their own place around it, whatever the dungeon looks like", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const state = begin(seed);
      expect(state.meeting!.people.map((p) => p.pos)).toEqual(
        meeting!.members.map((m) => hexToWorld(hexAdd(fire(state), m.at!))),
      );
    }
  });

  it("are as good as their level allows, and no better", () => {
    for (const { build } of begin().meeting!.people)
      expect([build.name, validateBuild(content, build)]).toEqual([build.name, []]);
  });

  it("are not waiting a second time for somebody they already go with", () => {
    expect(begin(1, starterParty()).meeting).toBeNull();
  });

  it("nobody gets past them to the boss alone", () => {
    const end = found.map.rooms[found.map.end]!;
    const { state, events } = play(
      { ...found, explored: [...found.map.floor] },
      20,
      (s) => (s.goal ? {} : { goTo: end.centre }),
      { until: (_, e) => e.some((x) => x.type === "heldBack") },
    );
    expect(events.some((e) => e.type === "heldBack")).toBe(true);
    expect(state.fight).toBeNull();
    expect(state.map.rooms[state.map.end]!.visited).toBe(false);
  });

  it("cannot be asked along from another room", () => {
    const result = applyRunCommand(content, begin(), { type: "welcome" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/^[A-Z].*\.$/);
  });

  it("join where they stand, and hand over their friend's sword", () => {
    const { state, events } = joined();
    expect(events).toContainEqual({ type: "joined", members: [1, 2, 3] });
    expect(state.party.slice(1).map((m) => m.pos)).toEqual(found.meeting!.people.map((p) => p.pos));
    expect(state.meeting!.people).toEqual([]);
    const sword = { item: meeting!.gift!.item, rarity: meeting!.gift!.rarity };
    expect(state.party[0]!.build.equipment).toContainEqual(expect.objectContaining(sword));
    // What was in that hand is not lost.
    const before = found.party[0]!.build.equipment.length + found.pack.items.length;
    expect(state.party[0]!.build.equipment.length + state.pack.items.length).toBe(before + 1);
    expect(hexOf(state, 0)).not.toEqual(fire(state));
  });

  it("nobody breaks down their friend's sword, and nobody finds a second one", () => {
    const { state } = joined();
    const pack = { ...state.pack, items: [{ ...meeting!.gift! }] };
    const result = applyRunCommand(content, { ...state, pack }, { type: "disassemble", item: 0 });
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/^Jorun's Sword is .*\.$/) });
    const rng = createRng(3);
    const any = content.loot.find((t) => t.entries.some((e) => e.kind === "item" && !e.items))!;
    for (let i = 0; i < 400; i++)
      for (const { item } of rollLoot(content, any.id, rng).items)
        expect(item).not.toBe(meeting!.gift!.item);
  });

  it("do not idle, whistle or warm their hands: they mourn", () => {
    const { events } = play(joined().state, 90);
    expect(events.filter((e) => e.type === "ambient")).toEqual([]);
  });

  it("the way to the boss is open once they came along", () => {
    expect(atTheBoss().party).toHaveLength(4);
  });
});

describe("a fight that changes when its first is hurt", () => {
  it("the boss calls two others once half his health is gone, and not before", () => {
    const start = atTheBoss();
    const boss = (s: RunState) =>
      Object.values(s.fight!.combat.units).find((u) => u.level === bossLevel)!;
    const bossLevel = Math.max(...Object.values(start.fight!.combat.units).map((u) => u.level));
    const foes = (s: RunState) =>
      Object.values(s.fight!.combat.units).filter((u) => u.team === "monsters").length;
    let s = start;
    for (let i = 0; i < 6000 && s.fight && foes(s) === 1; i++) {
      expect(boss(s).hp).toBeGreaterThan(0);
      s = stepRun(content, s, {}, { autoLeader: true }).state;
    }
    expect(foes(s)).toBe(3);
    expect(boss(s).hp).toBeLessThanOrEqual(boss(s).maxHp / 2);
  });
});

describe("getting away as a newcomer", () => {
  it("costs nothing of what they carry", () => {
    const start = playFrom(content, begin(), { until: (s) => s.fight !== null }).state;
    const carried = Array.from({ length: 8 }, () => ({
      item: "short-sword",
      rarity: "common",
      affixes: [],
    }));
    const away = { ...start, pack: { ...start.pack, items: carried } };
    // Far out of anybody's sight.
    const id = Object.entries(away.fight!.units).find(([, who]) => "member" in who)![0];
    const combat = copyOf(away.fight!.combat);
    for (const [other, body] of Object.entries(combat.bodies))
      if (other !== id) body.pos = { x: body.pos.x + 400, y: body.pos.y };
    const { state, events } = play(
      { ...away, fight: { ...away.fight!, combat } },
      10,
      {},
      {
        until: (s) => s.fight === null,
      },
    );
    expect(events.some((e) => e.type === "escaped")).toBe(true);
    expect(state.pack.items).toEqual(carried);
  });
});
