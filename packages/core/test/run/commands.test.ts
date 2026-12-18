import { describe, expect, it } from "vitest";
import { roomFightSetup, roomKnown, runSummary, type RunState } from "../../src/index.ts";
import {
  apply,
  bossTemplate,
  content,
  eventsOf,
  fillerFight,
  inFight,
  item,
  maxHpOf,
  newRun,
  refusal,
  report,
  withNextRoom,
  withPack,
} from "./helpers.ts";

const minutes = content.rules.run.minutes;
const supplyOf = (kind: string) => content.supplies.find((s) => s.use.kind === kind)!;
const heal = supplyOf("heal");
const ration = supplyOf("rest");
const survey = supplyOf("survey");
const share = (s: { use: object }) => (s.use as { hpShare: number }).hpShare;

/** The party with these HP (0 = downed). */
function hurt(state: RunState, hp: number[]): RunState {
  const s = JSON.parse(JSON.stringify(state)) as RunState;
  hp.forEach((h, i) => {
    s.party[i]!.hp = h;
    s.party[i]!.downed = h <= 0;
  });
  return s;
}

describe("walking through doors", () => {
  it("a door leads to the next room in 3 dungeon minutes; the room is visited and its doors seen", () => {
    const { state, room } = withNextRoom(newRun(1), "quiet-passage");
    const { state: after, events } = apply(state, { type: "move", to: room });
    expect(after.at).toBe(room);
    expect(after.from).toBe(state.entrance);
    expect(after.minutes).toBe(minutes.move);
    expect(after.rooms[room]!.visited).toBe(true);
    for (const id of after.rooms[room]!.links) expect(after.rooms[id]!.seen).toBe(true);
    expect(events[0]).toEqual({
      type: "moved",
      from: state.entrance,
      to: room,
      minutes: minutes.move,
    });
    expect(after.fight).toBeNull();
  });

  it("there must be a door", () => {
    const state = newRun(1);
    const far = Object.keys(state.rooms).find(
      (id) => id !== state.at && !state.rooms[state.at]!.links.includes(id),
    )!;
    expect(refusal(state, { type: "move", to: far })).toBe(
      "There is no door from the Collapsed stair to that room.",
    );
    expect(refusal(state, { type: "move", to: "nowhere" })).toBe(
      "There is no door from the Collapsed stair to that room.",
    );
  });

  it("entering a room with monsters starts its fight at once, with a seed of its own", () => {
    const { state, room } = withNextRoom(newRun(1), fillerFight.id);
    const { state: after, events } = apply(state, { type: "move", to: room });
    expect(after.fight).toEqual({ room, seed: expect.any(Number) });
    expect(eventsOf(events, "fightStarted")).toEqual([
      {
        type: "fightStarted",
        room,
        encounter: after.rooms[room]!.encounter,
        seed: after.fight!.seed,
      },
    ]);
  });

  it("nothing but the fight during a fight", () => {
    const { state } = inFight();
    const name = "the Rat nest";
    expect(refusal(state, { type: "move", to: state.entrance })).toBe(
      `The party is fighting in ${name}: win the fight or flee first.`,
    );
    expect(refusal(state, { type: "extract" })).toBe("You can't leave during a fight.");
    expect(refusal(state, { type: "openChest" })).toBe("You can't open a chest during a fight.");
    expect(refusal(state, { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      "You can't use supplies during a fight.",
    );
    expect(refusal(state, { type: "camp" })).toBe("You can't rest during a fight.");
    expect(
      refusal(withPack(state, [item("leather-cap")]), { type: "equip", item: 0, member: 0 }),
    ).toBe("You can't change gear during a fight.");
    expect(refusal(state, { type: "unequip", item: 0, member: 0 })).toBe(
      "You can't change gear during a fight.",
    );
    expect(refusal(withPack(state, [item("leather-cap")]), { type: "disassemble", item: 0 })).toBe(
      "You can't break gear down during a fight.",
    );
  });

  it("there is no fight to end or flee outside a fight", () => {
    const state = newRun(1);
    expect(refusal(state, { type: "endFight", report: report(state, []) })).toBe(
      "There is no fight to end.",
    );
    expect(refusal(state, { type: "flee", report: report(state, []) })).toBe(
      "There is no fight to flee.",
    );
  });
});

describe("winning a fight", () => {
  it("clears the room, runs the clock 5 minutes plus 1 per 20 seconds, and rolls the room's loot", () => {
    const { state, room } = inFight();
    const { state: after, events } = apply(state, {
      type: "endFight",
      report: report(state, [], { seconds: 65 }),
    });
    expect(after.fight).toBeNull();
    expect(after.rooms[room]!.cleared).toBe(true);
    expect(after.minutes - state.minutes).toBe(
      minutes.fight + Math.floor(65 / minutes.fightSecondsPerMinute),
    );
    expect(eventsOf(events, "fightWon")).toHaveLength(1);
    expect(eventsOf(events, "lootFound")[0]?.source).toBe("fight");
  });

  it("everyone who fought shares the XP: 4 per monster level, 3 times that for an elite", () => {
    const { state } = inFight();
    const defeated = [
      { monster: "giant-rat", level: 10, elite: false },
      { monster: "giant-rat", level: 12, elite: true },
    ];
    const total = 10 * 4 + 12 * 4 * 3;
    const { state: after, events } = apply(state, {
      type: "endFight",
      report: report(state, [], { defeated }),
    });
    const each = Math.ceil(total / state.party.length);
    expect(after.party.map((m) => m.xp)).toEqual(state.party.map(() => each));
    expect(eventsOf(events, "xpGained")).toHaveLength(state.party.length);
  });

  it("wounds carry into the next fight, and the downed stand up at 25% HP after a win", () => {
    const { state } = inFight();
    const { state: after, events } = apply(state, {
      type: "endFight",
      report: report(state, [30, 0, "same", 12]),
    });
    expect(after.party[0]!.hp).toBe(30);
    expect(after.party[1]!.downed).toBe(false);
    const quarter = Math.ceil(maxHpOf(after, 1) * content.rules.run.downedHpAfterWin);
    expect(after.party[1]!.hp).toBe(quarter);
    expect(eventsOf(events, "stoodUp")).toEqual([{ type: "stoodUp", member: 1, hp: quarter }]);
    expect(eventsOf(events, "injured")).toEqual([]);

    // The next fight starts with those wounds.
    const { state: next, room } = withNextRoom(after, fillerFight.id);
    const moved = apply({ ...next, at: next.entrance }, { type: "move", to: room }).state;
    const setup = roomFightSetup(content, moved);
    const players = setup.units.filter((u) => u.team === "players");
    expect(players.map((u) => u.hp)).toEqual([30, quarter, after.party[2]!.hp, 12]);
    expect(players.map((u) => u.spec.name)).toEqual(after.party.map((m) => m.build.name));
  });

  it("a member downed before the fight stays out of it, and the others keep party order", () => {
    const { state } = inFight();
    const s = hurt(state, [50, 0, 40, 30]);
    const players = roomFightSetup(content, s).units.filter((u) => u.team === "players");
    expect(players.map((u) => [u.spec.name, u.hp])).toEqual([
      [s.party[0]!.build.name, 50],
      [s.party[2]!.build.name, 40],
      [s.party[3]!.build.name, 30],
    ]);
  });

  it("winning the boss room completes the run, which still ends only by leaving", () => {
    const { state, room } = inFight(bossTemplate.id);
    const { state: after, events } = apply(state, { type: "endFight", report: report(state, []) });
    expect(after.complete).toBe(true);
    expect(eventsOf(events, "runComplete")).toEqual([{ type: "runComplete", room }]);
    expect(after.outcome).toBeNull();
  });

  it("a fight is not lost while the leader stands", () => {
    const { state } = inFight();
    expect(
      refusal(state, { type: "endFight", report: report(state, [], { winner: "monsters" }) }),
    ).toBe("The fight is not lost while Brakk stands: win it or flee.");
  });

  it("the report must list the whole party", () => {
    const { state } = inFight();
    const short = { ...report(state, []), party: [] };
    expect(refusal(state, { type: "endFight", report: short })).toBe(
      "The fight report lists 0 characters, but the party has 4.",
    );
  });
});

describe("fleeing", () => {
  it("goes back to the previous room, leaves half the items behind (rounded up) and injures the downed", () => {
    const { state, room } = inFight();
    const packed = withPack(state, [item("leather-cap"), item("dagger"), item("mace")]);
    const { state: after, events } = apply(packed, {
      type: "flee",
      report: report(packed, ["same", 0, "same", "same"], { winner: "monsters", seconds: 10 }),
    });
    expect(after.at).toBe(state.entrance);
    expect(after.fight).toBeNull();
    expect(after.pack.items).toHaveLength(1);
    const fled = eventsOf(events, "fled")[0]!;
    expect(fled.lost).toHaveLength(2);
    expect(fled).toMatchObject({ room, to: state.entrance });
    const injuries = eventsOf(events, "injured");
    expect(injuries.map((e) => e.member)).toEqual([1]);
    const runs = injuries[0]!.injury.runs;
    expect(runs).toBeGreaterThanOrEqual(content.rules.run.injuryRuns.min);
    expect(runs).toBeLessThanOrEqual(content.rules.run.injuryRuns.max);
    expect(injuries[0]!.injury.cause).toBe("Downed while fleeing the Rat nest.");
    expect(after.party[1]!.downed).toBe(true);
    expect(after.minutes).toBe(state.minutes + minutes.fight + minutes.move);
  });

  it("the monsters stay: going back in starts the fight again", () => {
    const { state, room } = inFight();
    const back = apply(state, { type: "flee", report: report(state, []) }).state;
    expect(back.rooms[room]!.cleared).toBe(false);
    const again = apply(back, { type: "move", to: room });
    expect(again.state.fight?.room).toBe(room);
  });

  it("there is no fleeing once the leader is down", () => {
    const { state } = inFight();
    expect(refusal(state, { type: "flee", report: report(state, [0]) })).toBe(
      "Brakk is down: the fight is lost.",
    );
  });
});

describe("a wipe", () => {
  it("ends the run: the pack is lost, XP is kept, the downed are injured", () => {
    const { state } = inFight();
    const packed = withPack(state, [item("leather-cap")]);
    packed.pack.materials = { bone: 2 };
    const { state: after, events } = apply(packed, {
      type: "endFight",
      report: report(packed, [0, 0, 20, 0], {
        winner: "monsters",
        defeated: [{ monster: "giant-rat", level: 10, elite: false }],
      }),
    });
    expect(after.outcome).toBe("wiped");
    expect(eventsOf(events, "runEnded")).toEqual([{ type: "runEnded", outcome: "wiped" }]);
    expect(eventsOf(events, "injured").map((e) => e.member)).toEqual([0, 1, 3]);
    const summary = runSummary(content, after);
    expect(summary.items).toEqual([]);
    expect(summary.materials).toEqual({});
    expect(summary.party[0]!.xp).toBe(10);
    expect(summary.party[0]!.injuries[0]!.cause).toBe(
      "Downed when the party fell in the Rat nest.",
    );
    expect(refusal(after, { type: "extract" })).toBe("The run is over.");
  });
});

describe("chests", () => {
  it("a chest opens once and gives its loot", () => {
    const { state, room } = withNextRoom(newRun(1), "treasure-nook");
    const there = apply(state, { type: "move", to: room }).state;
    const { state: after, events } = apply(there, { type: "openChest" });
    expect(after.rooms[room]!.chest).toEqual({ opened: true });
    expect(eventsOf(events, "chestOpened")).toEqual([{ type: "chestOpened", room }]);
    expect(eventsOf(events, "lootFound")[0]?.source).toBe("chest");
    expect(refusal(after, { type: "openChest" })).toBe(
      "The chest in the Forgotten nook is already open.",
    );
  });

  it("no chest, nothing to open", () => {
    expect(refusal(newRun(1), { type: "openChest" })).toBe(
      "There is no chest in the Collapsed stair.",
    );
  });
});

describe("supplies", () => {
  it("a healing draught gives one character back half their max HP, never above it", () => {
    const state = hurt(newRun(1), [10]);
    const { state: after, events } = apply(state, {
      type: "useSupply",
      supply: heal.id,
      member: 0,
    });
    const max = maxHpOf(state, 0);
    expect(after.party[0]!.hp).toBe(Math.min(max, 10 + Math.ceil(max * share(heal))));
    expect(after.supplies[heal.id]).toBe(state.supplies[heal.id]! - 1);
    expect(eventsOf(events, "supplyUsed")).toEqual([
      { type: "supplyUsed", supply: heal.id, left: state.supplies[heal.id]! - 1 },
    ]);
    const nearlyFull = hurt(newRun(1), [max - 1]);
    expect(
      apply(nearlyFull, { type: "useSupply", supply: heal.id, member: 0 }).state.party[0]!.hp,
    ).toBe(max);
  });

  it("a healing draught stands a downed character up", () => {
    const state = hurt(newRun(1), [50, 0]);
    const { state: after, events } = apply(state, {
      type: "useSupply",
      supply: heal.id,
      member: 1,
    });
    expect(after.party[1]!.downed).toBe(false);
    expect(after.party[1]!.hp).toBe(Math.ceil(maxHpOf(state, 1) * share(heal)));
    expect(eventsOf(events, "stoodUp")).toHaveLength(1);
  });

  it("refusals: who drinks, full health, none left, unknown supply", () => {
    const state = newRun(1);
    expect(refusal(state, { type: "useSupply", supply: heal.id })).toBe(
      `Choose who drinks the ${heal.name}.`,
    );
    expect(refusal(state, { type: "useSupply", supply: heal.id, member: 9 })).toBe(
      "There is no such member in the party.",
    );
    expect(refusal(state, { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      "Brakk is already at full health.",
    );
    const none = hurt(newRun(1), [10]);
    none.supplies[heal.id] = 0;
    expect(refusal(none, { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      `The party has no ${heal.name} left.`,
    );
    expect(refusal(state, { type: "useSupply", supply: "elixir" })).toBe(
      "The party carries no such supply.",
    );
  });

  it("a ration: everyone standing gets back 40% of max HP, in 30 minutes", () => {
    const state = hurt(newRun(1), [10, 0, 10, 10]);
    const { state: after, events } = apply(state, { type: "useSupply", supply: ration.id });
    expect(after.party[0]!.hp).toBe(10 + Math.ceil(maxHpOf(state, 0) * share(ration)));
    expect(after.party[1]).toMatchObject({ hp: 0, downed: true });
    expect(after.minutes).toBe(minutes.rest);
    expect(eventsOf(events, "rested")).toEqual([{ type: "rested", minutes: minutes.rest }]);
    expect(refusal(newRun(1), { type: "useSupply", supply: ration.id })).toBe(
      "Everyone standing is already at full health.",
    );
  });

  it("a survey kit records the room and reveals what the rooms next to it hold", () => {
    const state = newRun(1);
    const { state: after, events } = apply(state, { type: "useSupply", supply: survey.id });
    const here = after.rooms[after.at]!;
    expect(here.surveyed).toBe(true);
    expect(after.pack.surveys).toBe(1);
    expect(after.minutes).toBe(minutes.survey);
    for (const id of here.links) expect(roomKnown(after, id)).toBe(true);
    expect(eventsOf(events, "surveyed")).toEqual([
      { type: "surveyed", room: here.id, rooms: here.links },
    ]);
    expect(refusal(after, { type: "useSupply", supply: survey.id })).toBe(
      "The Collapsed stair has already been surveyed.",
    );
  });
});

describe("camps", () => {
  it("a camp gives one free rest", () => {
    const state = hurt(newRun(1), [10]);
    const { state: after } = apply(state, { type: "camp" });
    expect(after.party[0]!.hp).toBe(10 + Math.ceil(maxHpOf(state, 0) * share(ration)));
    expect(after.supplies).toEqual(state.supplies);
    expect(after.minutes).toBe(minutes.rest);
    expect(refusal(hurt(after, [10]), { type: "camp" })).toBe(
      "The party has already rested at this camp.",
    );
  });

  it("no camp, no free rest; no need, no rest", () => {
    const { state, room } = withNextRoom(newRun(1), "quiet-passage");
    const there = hurt(apply(state, { type: "move", to: room }).state, [10]);
    expect(refusal(there, { type: "camp" })).toBe("There is no camp in the Quiet passage.");
    expect(refusal(newRun(1), { type: "camp" })).toBe(
      "Everyone standing is already at full health.",
    );
  });
});

describe("gear from the pack", () => {
  const bearCap = item("leather-cap", "uncommon", ["of-the-bear"]);

  it("an item equips on a member; what it replaces goes to the pack; HP drops with max HP", () => {
    const state = withPack(newRun(1), [bearCap]);
    const worn = apply(state, { type: "equip", item: 0, member: 0 }).state;
    expect(worn.party[0]!.build.equipment).toContainEqual(bearCap);
    expect(worn.pack.items).toEqual([item("leather-cap")]);
    const bigger = maxHpOf(worn, 0);
    expect(bigger).toBeGreaterThan(maxHpOf(state, 0));

    const full = JSON.parse(JSON.stringify(worn)) as RunState;
    full.party[0]!.hp = bigger;
    const { state: back, events } = apply(full, { type: "equip", item: 0, member: 0 });
    expect(back.pack.items).toEqual([bearCap]);
    expect(back.party[0]!.hp).toBe(maxHpOf(back, 0));
    expect(eventsOf(events, "equipped")[0]).toEqual({
      type: "equipped",
      member: 0,
      item: item("leather-cap"),
      replaced: [bearCap],
    });
  });

  it("the build rules decide what can be worn, and say why", () => {
    const state = withPack(newRun(1), [item("leather-cap", "common", ["of-the-bear"])]);
    expect(refusal(state, { type: "equip", item: 0, member: 0 })).toBe(
      "Brakk can't wear the Leather Cap: Leather Cap is Common, so it carries no affix, not 1.",
    );
    expect(refusal(state, { type: "equip", item: 5, member: 0 })).toBe(
      "There is no such item in the pack.",
    );
    expect(refusal(state, { type: "equip", item: 0, member: 7 })).toBe(
      "There is no such member in the party.",
    );
  });

  it("an equipped item comes off into the pack", () => {
    const state = newRun(1);
    const first = state.party[0]!.build.equipment[0]!;
    const { state: after, events } = apply(state, { type: "unequip", member: 0, item: 0 });
    expect(after.pack.items).toEqual([first]);
    expect(after.party[0]!.build.equipment).toHaveLength(
      state.party[0]!.build.equipment.length - 1,
    );
    expect(eventsOf(events, "unequipped")).toEqual([
      { type: "unequipped", member: 0, item: first },
    ]);
    expect(refusal(state, { type: "unequip", member: 0, item: 40 })).toBe(
      "Brakk wears no such item.",
    );
  });

  it("disassembling gives the base's materials, plus an essence for green and above", () => {
    const state = withPack(newRun(1), [item("spear"), bearCap]);
    const { state: after, events } = apply(state, { type: "disassemble", item: 0 });
    expect(after.pack.materials).toEqual({ timber: 2, "iron-scrap": 1 });
    expect(eventsOf(events, "disassembled")[0]!.materials).toEqual({ timber: 2, "iron-scrap": 1 });
    const again = apply(after, { type: "disassemble", item: 0 }).state;
    expect(again.pack.items).toEqual([]);
    expect(again.pack.materials).toEqual({
      timber: 2,
      "iron-scrap": 1,
      "leather-scrap": 1,
      "green-essence": 1,
    });
    expect(refusal(again, { type: "disassemble", item: 0 })).toBe(
      "There is no such item in the pack.",
    );
  });
});

describe("leaving", () => {
  it("extraction banks the pack, the XP and the levels it makes", () => {
    const state = withPack(newRun(1), [item("dagger")]);
    state.pack.materials = { bone: 3 };
    state.pack.surveys = 1;
    state.party[0]!.xp = 500;
    const { state: after, events } = apply(state, { type: "extract" });
    expect(after.outcome).toBe("extracted");
    expect(eventsOf(events, "runEnded")).toEqual([{ type: "runEnded", outcome: "extracted" }]);
    const summary = runSummary(content, after);
    expect(summary.items).toEqual([item("dagger")]);
    expect(summary.materials).toEqual({ bone: 3 });
    expect(summary.surveys).toBe(1);
    const level = state.party[0]!.build.level;
    // 500 XP from level L: L -> L+1 costs 100 + 10L, then 100 + 10(L+1)...
    let xp = 500;
    let at = level;
    while (xp >= 100 + 10 * at) xp -= 100 + 10 * at++;
    expect(summary.party[0]).toMatchObject({ xp: 500, level: at, levelsGained: at - level });
    expect(after.party[0]!.build.level).toBe(level);
    expect(summary.roomsVisited).toBe(1);
    expect(summary.roomsTotal).toBe(Object.keys(state.rooms).length);
  });
});

describe("purity", () => {
  it("no command changes the state it is given", () => {
    const { state } = inFight();
    const packed = withPack(hurt(newRun(1), [10, 0]), [
      item("leather-cap", "uncommon", ["of-the-bear"]),
      item("dagger"),
    ]);
    const cases: Array<[RunState, Parameters<typeof apply>[1]]> = [
      [state, { type: "endFight", report: report(state, [20, 0]) }],
      [
        withPack(state, [item("dagger"), item("mace")]),
        { type: "flee", report: report(state, [20, 0]) },
      ],
      [packed, { type: "useSupply", supply: heal.id, member: 1 }],
      [packed, { type: "useSupply", supply: ration.id }],
      [packed, { type: "useSupply", supply: survey.id }],
      [packed, { type: "camp" }],
      [packed, { type: "equip", item: 0, member: 0 }],
      [packed, { type: "unequip", item: 0, member: 0 }],
      [packed, { type: "disassemble", item: 1 }],
      [packed, { type: "move", to: packed.rooms[packed.at]!.links[0]! }],
      [packed, { type: "extract" }],
    ];
    for (const [input, command] of cases) {
      const before = JSON.stringify(input);
      apply(input, command);
      expect(JSON.stringify(input)).toBe(before);
    }
  });

  it("the same commands from the same state give the same run", () => {
    const { state } = inFight();
    const command = { type: "endFight" as const, report: report(state, []) };
    expect(apply(state, command)).toEqual(apply(state, command));
  });
});
