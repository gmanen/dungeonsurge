import { describe, expect, it, vi } from "vitest";
import { hex } from "../../src/hex.ts";
import { applyRunCommand } from "../../src/run/commands.ts";
import { memberMaxHp } from "../../src/run/party.ts";
import { stepRun } from "../../src/run/step.ts";
import { runSummary } from "../../src/run/summary.ts";
import type { RunCommand, RunEvent, RunState } from "../../src/run/types.ts";
import { asciiMap, content, deepFreeze, item, placed, play, runOn } from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const minutes = content.rules.run.minutes;
const supplyOf = (kind: string) => content.supplies.find((s) => s.use.kind === kind)!;
const heal = supplyOf("heal");
const ration = supplyOf("rest");
const survey = supplyOf("survey");
const share = (s: { use: object }) => (s.use as { hpShare: number }).hpShare;

/** West, the entrance (@) with a campfire (F); a corridor to a nook with a chest (X); a store room (s) beyond, a hall (h) past it. */
const made = () =>
  asciiMap(
    [
      "##############################",
      "#.....#####.....#####....#####",
      "#.@.F...........X.....s....h.#",
      "#.....#####.....#####....#####",
      "##############################",
    ],
    {
      rooms: [
        { id: "start", template: "warren-entrance", at: "@", radius: 2, links: ["nook"] },
        { id: "nook", template: "treasure-nook", at: "X", radius: 2, links: ["store"] },
        { id: "store", template: "store-room", at: "s", radius: 2, links: ["hall"] },
        { id: "hall", template: "quiet-hall", at: "h", radius: 1 },
      ],
      props: { F: "campfire", X: "chest" },
    },
  );

const newRun = () => runOn(made());
const chestId = (s: RunState) => s.map.props.find((p) => p.prop === "chest")!.id;
const campId = (s: RunState) => s.map.props.find((p) => p.prop === "campfire")!.id;

function apply(state: RunState, command: RunCommand): { state: RunState; events: RunEvent[] } {
  const result = applyRunCommand(content, state, command);
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return result;
}
function refusal(state: RunState, command: RunCommand): string {
  const result = applyRunCommand(content, state, command);
  if (result.ok) throw new Error("not refused");
  return result.error;
}
const eventsOf = <T extends RunEvent["type"]>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);
const maxHpOf = (s: RunState, i: number) => memberMaxHp(content, s.party[i]!.build);

/** The party with these HP (0 = downed). */
function hurt(state: RunState, hp: number[]): RunState {
  return {
    ...state,
    party: state.party.map((m, i) =>
      hp[i] === undefined ? m : { ...m, hp: hp[i]!, downed: hp[i]! <= 0 },
    ),
  };
}
const withPack = (state: RunState, items: RunState["pack"]["items"]): RunState => ({
  ...state,
  pack: { ...state.pack, items },
});
const nextTo = (state: RunState, at: { q: number; r: number }) =>
  placed(state, 0, hex(at.q - 1, at.r));

/** A fight going on: a rat sees the party. */
function inFight(): RunState {
  const m = made();
  m.groups.push({
    id: "rat",
    room: "store",
    encounter: "test",
    state: "asleep",
    monsters: [{ monster: "giant-rat", home: m.at("s"), down: false }],
  });
  const s = placed(runOn(m), 0, hex(m.at("X").q, m.at("X").r));
  const fought = play(s, 5, {}, { until: (st) => st.fight !== null }).state;
  expect(fought.fight).not.toBeNull();
  return fought;
}

describe("chests and camps", () => {
  it("a chest opens once, standing next to it, and gives its loot", () => {
    const m = made();
    const far = newRun();
    expect(refusal(far, { type: "useProp", prop: chestId(far) })).toBe(
      "Walk up to the chest first.",
    );
    const state = nextTo(far, m.at("X"));
    const { state: after, events } = apply(state, { type: "useProp", prop: chestId(state) });
    expect(after.map.props.find((p) => p.prop === "chest")!.used).toBe(true);
    expect(eventsOf(events, "propUsed")).toEqual([{ type: "propUsed", prop: chestId(state) }]);
    expect(eventsOf(events, "lootFound")[0]?.source).toBe("chest");
    expect(refusal(after, { type: "useProp", prop: chestId(state) })).toBe(
      "The chest is already open.",
    );
  });

  it("a camp gives one free rest, next to it", () => {
    const m = made();
    const state = hurt(nextTo(newRun(), m.at("F")), [10]);
    const { state: after, events } = apply(state, { type: "useProp", prop: campId(state) });
    expect(after.party[0]!.hp).toBe(10 + Math.ceil(maxHpOf(state, 0) * share(ration)));
    expect(after.supplies).toEqual(state.supplies);
    expect(after.minutes).toBe(state.minutes + minutes.rest);
    expect(eventsOf(events, "rested")).toEqual([{ type: "rested", minutes: minutes.rest }]);
    expect(refusal(hurt(after, [10]), { type: "useProp", prop: campId(state) })).toBe(
      "The party has already rested at the old campfire.",
    );
    expect(refusal(nextTo(newRun(), m.at("F")), { type: "useProp", prop: campId(state) })).toBe(
      "Everyone standing is already at full health.",
    );
  });

  it("not during a fight, and not with what does nothing", () => {
    const s = inFight();
    expect(refusal(s, { type: "useProp", prop: chestId(s) })).toBe(
      "You can't open a chest during a fight.",
    );
    expect(refusal(s, { type: "useProp", prop: campId(s) })).toBe("You can't rest during a fight.");
    expect(refusal(newRun(), { type: "useProp", prop: "nothing" })).toBe(
      "There is no such thing here.",
    );
  });
});

describe("supplies", () => {
  it("a healing draught gives one character back half their max HP, never above it", () => {
    const state = hurt(newRun(), [10]);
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
    const nearlyFull = hurt(newRun(), [max - 1]);
    expect(
      apply(nearlyFull, { type: "useSupply", supply: heal.id, member: 0 }).state.party[0]!.hp,
    ).toBe(max);
  });

  it("a healing draught stands a downed character up", () => {
    const state = hurt(newRun(), [50, 0]);
    const { state: after, events } = apply(state, {
      type: "useSupply",
      supply: heal.id,
      member: 1,
    });
    expect(after.party[1]!.downed).toBe(false);
    expect(after.party[1]!.hp).toBe(Math.ceil(maxHpOf(state, 1) * share(heal)));
    expect(eventsOf(events, "stoodUp")).toHaveLength(1);
  });

  it("refusals: who drinks, full health, none left, unknown supply, in a fight", () => {
    const state = newRun();
    expect(refusal(state, { type: "useSupply", supply: heal.id })).toBe(
      `Choose who drinks the ${heal.name}.`,
    );
    expect(refusal(state, { type: "useSupply", supply: heal.id, member: 9 })).toBe(
      "There is no such member in the party.",
    );
    expect(refusal(state, { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      "Brakk is already at full health.",
    );
    const none = { ...hurt(newRun(), [10]), supplies: { [heal.id]: 0 } };
    expect(refusal(none, { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      `The party has no ${heal.name} left.`,
    );
    expect(refusal(state, { type: "useSupply", supply: "elixir" })).toBe(
      "The party carries no such supply.",
    );
    expect(refusal(inFight(), { type: "useSupply", supply: heal.id, member: 0 })).toBe(
      "You can't use supplies during a fight.",
    );
  });

  it("a ration: everyone standing gets back 40% of max HP, in 30 minutes", () => {
    const state = hurt(newRun(), [10, 0, 10, 10]);
    const { state: after, events } = apply(state, { type: "useSupply", supply: ration.id });
    expect(after.party[0]!.hp).toBe(10 + Math.ceil(maxHpOf(state, 0) * share(ration)));
    expect(after.party[1]).toMatchObject({ hp: 0, downed: true });
    expect(after.minutes).toBe(minutes.rest);
    expect(eventsOf(events, "rested")).toEqual([{ type: "rested", minutes: minutes.rest }]);
    expect(refusal(newRun(), { type: "useSupply", supply: ration.id })).toBe(
      "Everyone standing is already at full health.",
    );
  });

  it("a survey kit draws the room the leader stands in and the rooms it leads to", () => {
    const m = made();
    const state = placed(newRun(), 0, m.at("X"));
    expect(state.map.rooms.store!.seen).toBe(false);
    const { state: after, events } = apply(state, { type: "useSupply", supply: survey.id });
    expect(after.map.rooms.nook!.surveyed).toBe(true);
    expect(after.map.rooms.store!).toMatchObject({ seen: true, surveyed: false });
    expect(after.map.rooms.hall!.seen).toBe(false);
    for (const key of [...after.map.rooms.nook!.hexes, ...after.map.rooms.store!.hexes]) {
      expect(after.explored).toContain(key);
    }
    expect(after.explored).toEqual([...after.explored].sort());
    expect(after.pack.surveys).toBe(1);
    expect(after.minutes).toBe(minutes.survey);
    expect(eventsOf(events, "surveyed")).toEqual([
      { type: "surveyed", room: "nook", rooms: ["store", "start"] },
    ]);
    expect(refusal(after, { type: "useSupply", supply: survey.id })).toBe(
      "The Forgotten nook has already been surveyed.",
    );
    const corridor = placed(newRun(), 0, hex(m.at("@").q + 6, m.at("@").r));
    expect(refusal(corridor, { type: "useSupply", supply: survey.id })).toBe(
      "Brakk must stand in a room to survey it.",
    );
  });
});

describe("gear from the pack", () => {
  const bearCap = item("leather-cap", "uncommon", ["of-the-bear"]);

  it("an item equips on a member; what it replaces goes to the pack; HP drops with max HP", () => {
    const state = withPack(newRun(), [bearCap]);
    const worn = apply(state, { type: "equip", item: 0, member: 0 }).state;
    expect(worn.party[0]!.build.equipment).toContainEqual(bearCap);
    expect(worn.pack.items).toEqual([item("leather-cap")]);
    const bigger = maxHpOf(worn, 0);
    expect(bigger).toBeGreaterThan(maxHpOf(state, 0));

    const full = { ...worn, party: worn.party.map((m, i) => (i === 0 ? { ...m, hp: bigger } : m)) };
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
    const state = withPack(newRun(), [item("leather-cap", "common", ["of-the-bear"])]);
    expect(refusal(state, { type: "equip", item: 0, member: 0 })).toBe(
      "Brakk can't wear the Leather Cap: Leather Cap is Common, so it carries no affix, not 1.",
    );
    expect(refusal(state, { type: "equip", item: 5, member: 0 })).toBe(
      "There is no such item in the pack.",
    );
    expect(refusal(state, { type: "equip", item: 0, member: 7 })).toBe(
      "There is no such member in the party.",
    );
    expect(refusal(inFight(), { type: "equip", item: 0, member: 0 })).toBe(
      "You can't change gear during a fight.",
    );
  });

  it("an equipped item comes off into the pack", () => {
    const state = newRun();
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
    const state = withPack(newRun(), [item("spear"), bearCap]);
    const { state: after, events } = apply(state, { type: "disassemble", item: 0 });
    expect(after.pack.materials).toEqual({ timber: 2, "iron-scrap": 1 });
    expect(eventsOf(events, "disassembled")[0]!.materials).toEqual({
      timber: 2,
      "iron-scrap": 1,
    });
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
  it("extraction, any time out of a fight, banks the pack, the XP and the levels it makes", () => {
    const base = withPack(newRun(), [item("dagger")]);
    const state: RunState = {
      ...base,
      pack: { ...base.pack, materials: { bone: 3 }, surveys: 1 },
      party: base.party.map((m, i) => (i === 0 ? { ...m, xp: 500 } : m)),
    };
    const { state: after, events } = apply(state, { type: "extract" });
    expect(after.outcome).toBe("extracted");
    expect(eventsOf(events, "runEnded")).toEqual([{ type: "runEnded", outcome: "extracted" }]);
    const summary = runSummary(content, after);
    expect(summary.items).toEqual([item("dagger")]);
    expect(summary.materials).toEqual({ bone: 3 });
    expect(summary.surveys).toBe(1);
    const level = state.party[0]!.build.level;
    let xp = 500;
    let at = level;
    while (xp >= 100 + 10 * at) xp -= 100 + 10 * at++;
    expect(summary.party[0]).toMatchObject({ xp: 500, level: at, levelsGained: at - level });
    expect(summary.roomsVisited).toBe(1);
    expect(summary.roomsTotal).toBe(4);
    expect(summary.legs).toEqual(state.map.legs);
    expect(refusal(after, { type: "extract" })).toBe("The run is over.");
    expect(refusal(inFight(), { type: "extract" })).toBe("You can't leave during a fight.");
  });
});

describe("purity and determinism", () => {
  it("no command and no step changes the state it is given", () => {
    const m = made();
    const packed = deepFreeze(
      withPack(hurt(nextTo(newRun(), m.at("X")), [10, 0]), [
        item("leather-cap", "uncommon", ["of-the-bear"]),
        item("dagger"),
      ]),
    );
    const commands: RunCommand[] = [
      { type: "useProp", prop: chestId(packed) },
      { type: "useSupply", supply: heal.id, member: 1 },
      { type: "useSupply", supply: ration.id },
      { type: "useSupply", supply: survey.id },
      { type: "equip", item: 0, member: 0 },
      { type: "unequip", item: 0, member: 0 },
      { type: "disassemble", item: 1 },
      { type: "extract" },
    ];
    for (const command of commands) expect(applyRunCommand(content, packed, command).ok).toBe(true);
    // Steps: walking, sight, ambient lines, a fight starting and going on.
    let s: RunState = deepFreeze(stepRun(content, packed, { goTo: m.at("h") }).state);
    for (let i = 0; i < 200; i++) s = deepFreeze(stepRun(content, s, {}).state);
    let f = deepFreeze(inFight());
    for (let i = 0; i < 100 && f.outcome === null; i++) {
      f = deepFreeze(stepRun(content, f, {}, { autoLeader: true }).state);
    }
    expect(f.time).toBeGreaterThan(0);
  });

  it("the same inputs from the same state give the same run", () => {
    const go = () => {
      const s = stepRun(content, inFight(), {}).state;
      return play(s, 20, {}, { autoLeader: true });
    };
    expect(go()).toEqual(go());
  });
});
