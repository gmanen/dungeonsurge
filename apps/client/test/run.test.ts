/**
 * The run screens' pure parts (M2): the auto-map, the run log, item labels,
 * keeping the party, the session. The run rules are not called: the states
 * here are built by hand, from the real game data.
 */
import { describe, expect, it } from "vitest";
import { indexContent, type ItemInstance } from "@dungeonsurge/content";
import {
  partyBuilds,
  type CombatState,
  type Room,
  type RunEvent,
  type RunResult,
  type RunState,
  type RunSummary,
} from "@dungeonsurge/core";
import { runEndTitle } from "../src/run/end.ts";
import { keepParty, keptBuilds } from "../src/run/keep.ts";
import { describeRunEvent, memberName, roomName } from "../src/run/log.ts";
import { CELL, mapLayout, moveBlocker, roomHolds } from "../src/run/map.ts";
import { createRunSession } from "../src/run/session.ts";
import {
  clockText,
  fleeTitle,
  itemLabel,
  materialsText,
  turnFightSeconds,
} from "../src/run/text.ts";
import { createLibrary } from "../src/setup/library.ts";
import { content } from "./helpers.ts";

const index = indexContent(content);

function template(pick: (t: (typeof content.rooms)[number]) => boolean): string {
  const found = content.rooms.find(pick);
  if (!found) throw new Error("the data has no such room template");
  return found.id;
}

const territory = content.territories[0];
if (!territory) throw new Error("the data has no territory");
const ENTRANCE = territory.entrance;
const MONSTERS = template((t) => (t.encounters?.length ?? 0) > 0 && !t.boss);
const BOSS = template((t) => t.boss === true);
const CHEST = template((t) => t.chest !== undefined && !t.encounters);

function room(
  id: string,
  tpl: string,
  x: number,
  y: number,
  links: string[],
  more: Partial<Room> = {},
): Room {
  const t = index.rooms.get(tpl);
  return {
    id,
    template: tpl,
    cell: { x, y },
    links,
    ...(t?.encounters ? { encounter: t.encounters[0] } : {}),
    cleared: !t?.encounters,
    ...(t?.chest ? { chest: { opened: false } } : {}),
    seen: false,
    visited: false,
    surveyed: false,
    forced: false,
    ...more,
  };
}

/**
 * A small run: the entrance (visited, the party is here), a monster room east
 * of it and a chest room south of it (both seen), the boss room behind the
 * monster room (not seen).
 */
function fixture(): RunState {
  const party = partyBuilds(
    content,
    content.parties.find((p) => p.companions.length > 0)?.id ?? "",
  );
  return {
    version: 1,
    territory: territory?.id ?? "",
    seed: 1,
    rngState: 1,
    rooms: {
      r0: room("r0", ENTRANCE, 0, 0, ["r1", "r2"], { seen: true, visited: true }),
      r1: room("r1", MONSTERS, 1, 0, ["r0", "r3"], { seen: true }),
      r2: room("r2", CHEST, 0, 1, ["r0"], { seen: true }),
      r3: room("r3", BOSS, 2, 0, ["r1"]),
    },
    entrance: "r0",
    at: "r0",
    from: null,
    party: party.map((build) => ({ build, hp: 50, downed: false, injuries: [], xp: 0 })),
    pack: { items: [], materials: {}, surveys: 0 },
    supplies: { ...territory?.supplies },
    minutes: 0,
    fight: null,
    complete: false,
    outcome: null,
  };
}

const nobodyKnows = (): boolean => false;

const anItem = (): ItemInstance => {
  const affix = content.affixes[0];
  const rarity = content.rarities.find((r) => r.affixCount === 1) ?? content.rarities[0];
  const item = content.items[0];
  if (!affix || !rarity || !item) throw new Error("the data has no item, rarity or affix");
  return { item: item.id, rarity: rarity.id, affixes: [affix.id] };
};

describe("the dungeon clock", () => {
  it("shows dungeon minutes as h:mm", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(9)).toBe("0:09");
    expect(clockText(75)).toBe("1:15");
    expect(clockText(600)).toBe("10:00");
  });

  it("a turn-based fight lasts its rounds times the seconds of a turn", () => {
    const combat = { round: 4 } as CombatState;
    expect(turnFightSeconds(content, combat)).toBe(4 * content.rules.action.secondsPerTurn);
  });
});

describe("the auto-map", () => {
  it("puts each room drawn on its grid cell, one cell apart", () => {
    const layout = mapLayout(content, fixture(), nobodyKnows);
    const at = new Map(layout.rooms.map((r) => [r.id, r]));
    expect([...at.keys()].sort()).toEqual(["r0", "r1", "r2"]);
    const [r0, r1, r2] = ["r0", "r1", "r2"].map((id) => at.get(id));
    expect((r1?.x ?? 0) - (r0?.x ?? 0)).toBe(CELL);
    expect(r1?.y).toBe(r0?.y);
    expect((r2?.y ?? 0) - (r0?.y ?? 0)).toBe(CELL);
    expect(layout.width).toBeGreaterThan(CELL);
    expect(layout.height).toBeGreaterThan(CELL);
  });

  it("shows the visited room by name with what it holds, and a seen room as ?", () => {
    const layout = mapLayout(content, fixture(), nobodyKnows);
    const here = layout.rooms.find((r) => r.id === "r0");
    const seen = layout.rooms.find((r) => r.id === "r1");
    expect(here).toMatchObject({
      status: "here",
      known: true,
      name: index.rooms.get(ENTRANCE)?.name,
    });
    expect(here?.holds.length).toBeGreaterThan(0);
    expect(seen).toMatchObject({ status: "seen", known: false, name: "?", holds: [] });
  });

  it("shows a seen room's contents when the core says they are known (surveyed)", () => {
    const layout = mapLayout(content, fixture(), (id) => id === "r1");
    const r1 = layout.rooms.find((r) => r.id === "r1");
    const encounter = index.encounters.get(fixture().rooms.r1?.encounter ?? "");
    expect(r1?.name).toBe(index.rooms.get(MONSTERS)?.name);
    expect(r1?.holds).toContain(`Monsters: ${encounter?.name}`);
  });

  it("draws the doors between rooms it shows, once each", () => {
    const layout = mapLayout(content, fixture(), nobodyKnows);
    expect(layout.doors.map((d) => [d.from, d.to].sort().join("-")).sort()).toEqual([
      "r0-r1",
      "r0-r2",
    ]);
  });

  it("offers a click on the rooms the current room has a door to, and says why not elsewhere", () => {
    const state = fixture();
    const layout = mapLayout(content, state, nobodyKnows);
    const walkable = layout.rooms.filter((r) => r.blocked === null).map((r) => r.id);
    expect(walkable.sort()).toEqual(["r1", "r2"]);
    expect(moveBlocker(content, state, "r0")).toBe("The party is here.");
    expect(moveBlocker(content, state, "r3")).toBe(
      `No door leads there from ${index.rooms.get(ENTRANCE)?.name}.`,
    );
  });

  it("offers no walk during a fight or once the run is over", () => {
    const fighting = { ...fixture(), fight: { room: "r0", seed: 3 } };
    expect(moveBlocker(content, fighting, "r1")).toBe(
      "The party is fighting: win the fight or flee first.",
    );
    expect(moveBlocker(content, { ...fixture(), outcome: "extracted" }, "r1")).toBe(
      "The run is over.",
    );
  });

  it("says what a room holds: monsters or cleared, chest or opened, camp, boss", () => {
    const state = fixture();
    const r1 = state.rooms.r1 as Room;
    const name = index.encounters.get(r1.encounter ?? "")?.name;
    expect(roomHolds(content, r1)).toEqual([`Monsters: ${name}`]);
    expect(roomHolds(content, { ...r1, cleared: true })).toEqual(["Cleared"]);
    const r2 = state.rooms.r2 as Room;
    expect(roomHolds(content, r2)).toContain("Chest");
    expect(roomHolds(content, { ...r2, chest: { opened: true } })).toContain("Chest (opened)");
    expect(roomHolds(content, state.rooms.r3 as Room)[0]).toBe("Boss");
    if (index.rooms.get(ENTRANCE)?.camp) {
      expect(roomHolds(content, state.rooms.r0 as Room)).toEqual(["Camp"]);
      expect(roomHolds(content, { ...(state.rooms.r0 as Room), campUsed: true })).toEqual([
        "Camp (used)",
      ]);
    }
  });
});

describe("item labels", () => {
  it("names an item with its rarity's name and colour and its affixes, from the data", () => {
    const item = anItem();
    const label = itemLabel(content, item);
    const rarity = index.rarities.get(item.rarity);
    const affix = index.affixes.get(item.affixes[0] ?? "");
    expect(label.name).toBe(index.items.get(item.item)?.name);
    expect(label.rarity).toBe(rarity?.name);
    expect(label.color).toBe(rarity?.color);
    expect(label.affixes).toEqual([affix?.name]);
    expect(label.text).toBe(`${label.name} (${rarity?.name}: ${affix?.name})`);
    expect(label.details[0]).toMatch(new RegExp(`^${affix?.name}: .+`));
  });

  it("lists materials by their names in data order, and leaves zero counts out", () => {
    const [a, b] = content.materials;
    if (!a || !b) throw new Error("the data has fewer than two materials");
    expect(materialsText(content, { [b.id]: 1, [a.id]: 3, gone: 0 })).toBe(
      `3 ${a.name} and 1 ${b.name}`,
    );
    expect(materialsText(content, {})).toBe("");
  });

  it("says in the Flee button's title that fleeing costs part of the pack (D16)", () => {
    expect(fleeTitle(content)).toMatch(/of the items in your pack behind/);
  });
});

/**
 * Every run event type of the contract. A type added to the rules core fails
 * the type check here until the log has words for it.
 */
const CONTRACT: Record<RunEvent["type"], true> = {
  moved: true,
  roomsSeen: true,
  fightStarted: true,
  fightWon: true,
  fled: true,
  stoodUp: true,
  injured: true,
  xpGained: true,
  lootFound: true,
  chestOpened: true,
  supplyUsed: true,
  healed: true,
  rested: true,
  surveyed: true,
  equipped: true,
  unequipped: true,
  disassembled: true,
  runComplete: true,
  runEnded: true,
};

describe("run log sentences", () => {
  const state = fixture();
  const item = anItem();
  const material = content.materials[0]?.id ?? "";
  const supply = content.supplies[0]?.id ?? "";
  const encounter = state.rooms.r1?.encounter ?? "";
  const injury = { runs: 2, cause: "Downed while fleeing." };
  const events: RunEvent[] = [
    { type: "moved", from: "r0", to: "r1", minutes: 3 },
    { type: "roomsSeen", rooms: ["r3"] },
    { type: "fightStarted", room: "r1", encounter, seed: 4 },
    { type: "fightWon", room: "r1", minutes: 7 },
    { type: "fled", room: "r1", to: "r0", lost: [item] },
    { type: "stoodUp", member: 1, hp: 12 },
    { type: "injured", member: 0, injury },
    { type: "xpGained", member: 0, xp: 48 },
    {
      type: "lootFound",
      source: "fight",
      items: [item],
      materials: { [material]: 2 },
      supplies: { [supply]: 1 },
    },
    { type: "chestOpened", room: "r2" },
    { type: "supplyUsed", supply, left: 2 },
    { type: "healed", member: 0, amount: 30, hp: 80 },
    { type: "rested", minutes: 30 },
    { type: "surveyed", room: "r0", rooms: ["r1", "r2"] },
    { type: "equipped", member: 0, item, replaced: [item] },
    { type: "unequipped", member: 0, item },
    { type: "disassembled", item, materials: { [material]: 2 } },
    { type: "runComplete", room: "r3" },
    { type: "runEnded", outcome: "extracted" },
  ];

  it("has a sentence for every event in the contract", () => {
    expect([...new Set(events.map((e) => e.type))].sort()).toEqual(Object.keys(CONTRACT).sort());
    for (const event of events) {
      const text = describeRunEvent(content, state, event);
      expect(text, event.type).toMatch(/^[A-Z].*[.!]$/);
      expect(text, event.type).not.toMatch(/undefined|\[object/);
    }
  });

  it("names rooms, members, encounters, items and materials from the data", () => {
    const say = (event: RunEvent): string => describeRunEvent(content, state, event);
    const r1 = roomName(content, state, "r1");
    const leader = memberName(state, 0);
    const label = itemLabel(content, item);
    const materialName = index.materials.get(material)?.name;
    expect(say({ type: "moved", from: "r0", to: "r1", minutes: 3 })).toBe(
      `The party walks into the ${r1} (3 minutes).`,
    );
    expect(say({ type: "fightStarted", room: "r1", encounter, seed: 4 })).toContain(
      index.encounters.get(encounter)?.name ?? "?",
    );
    expect(say({ type: "xpGained", member: 0, xp: 48 })).toBe(`${leader} gains 48 XP.`);
    expect(say({ type: "injured", member: 0, injury })).toBe(
      `${leader} is injured for 2 runs: Downed while fleeing.`,
    );
    expect(
      say({
        type: "lootFound",
        source: "chest",
        items: [item],
        materials: { [material]: 2 },
        supplies: {},
      }),
    ).toBe(`In the chest: ${label.text}; 2 ${materialName}.`);
    expect(
      say({ type: "lootFound", source: "fight", items: [], materials: {}, supplies: {} }),
    ).toBe("Left by the monsters: nothing worth taking.");
    expect(say({ type: "fled", room: "r1", to: "r0", lost: [] })).toMatch(
      /without losing anything from the pack\.$/,
    );
    expect(say({ type: "runEnded", outcome: "wiped" })).toBe(
      "Your character is down: the run is over, and the pack is lost.",
    );
  });

  it("keeps the article of a room named with one (The Crypt Gate)", () => {
    const boss = roomName(content, state, "r3");
    const text = describeRunEvent(content, state, { type: "runComplete", room: "r3" });
    expect(text.startsWith(/^the /i.test(boss) ? boss : `The ${boss}`)).toBe(true);
  });
});

describe("the run session", () => {
  it("changes the state only when the core accepts, and keeps the refusal's sentence", () => {
    const start = fixture();
    const moved: RunState = { ...start, at: "r1", minutes: 3 };
    let answer: RunResult = { ok: false, error: "Brakk cannot carry more." };
    const session = createRunSession(content, start, () => answer);
    expect(session.send({ type: "extract" })).toEqual(answer);
    expect(session.state).toBe(start);
    expect(session.refusal).toBe("Brakk cannot carry more.");
    expect(session.events).toEqual([]);

    const event: RunEvent = { type: "moved", from: "r0", to: "r1", minutes: 3 };
    answer = { ok: true, state: moved, events: [event] };
    session.send({ type: "move", to: "r1" });
    expect(session.state).toBe(moved);
    expect(session.refusal).toBeNull();
    expect(session.events).toEqual([event]);
    expect(session.last).toEqual([event]);
    expect(session.commands).toEqual([{ type: "move", to: "r1" }]);
    expect(session.log.map((l) => l.text)).toEqual([describeRunEvent(content, moved, event)]);
  });

  it("turns a thrown error into a sentence instead of breaking the screen", () => {
    const session = createRunSession(content, fixture(), () => {
      throw new Error("not built yet");
    });
    expect(session.send({ type: "extract" })).toEqual({
      ok: false,
      error: "That did not work: not built yet",
    });
  });
});

describe("keeping the party after a run", () => {
  const summaryOf = (state: RunState, levels: number[]): RunSummary => ({
    outcome: "extracted",
    complete: true,
    minutes: 40,
    items: [],
    materials: {},
    surveys: 0,
    party: state.party.map((m, i) => ({
      name: m.build.name,
      xp: 120,
      levelsGained: (levels[i] ?? m.build.level) - m.build.level,
      level: levels[i] ?? m.build.level,
      injuries: [],
    })),
    roomsVisited: 2,
    roomsTotal: 4,
  });

  it("keeps each member's build as the run left it, at its new level", () => {
    const state = fixture();
    const item = anItem();
    const leader = state.party[0];
    if (!leader) throw new Error("no leader");
    state.party[0] = { ...leader, build: { ...leader.build, equipment: [item] } };
    const kept = keptBuilds(state, summaryOf(state, [leader.build.level + 1]));
    expect(kept[0]?.level).toBe(leader.build.level + 1);
    expect(kept[0]?.equipment).toEqual([item]);
    expect(kept[1]?.level).toBe(state.party[1]?.build.level);
  });

  it("saves presets as new builds of the player's own and loads them in the slots", () => {
    const state = fixture();
    const library = createLibrary(null);
    const slots = keepParty(content, library, state, summaryOf(state, []));
    expect(slots).toHaveLength(content.rules.party.size);
    const presets = new Set(content.presets.map((p) => p.id));
    const kept = slots.flatMap((s) => (s.kind === "custom" ? [s.build] : []));
    expect(kept.map((b) => b.name)).toEqual(state.party.map((m) => m.build.name));
    expect(kept.every((b) => !presets.has(b.id))).toBe(true);
    expect(new Set(kept.map((b) => b.id)).size).toBe(kept.length);
    expect(library.list()).toEqual(kept);
    expect(slots.slice(kept.length).every((s) => s.kind === "empty")).toBe(true);
  });

  it("updates a build that is already the player's own instead of copying it", () => {
    const state = fixture();
    const library = createLibrary(null);
    const leader = state.party[0];
    if (!leader) throw new Error("no leader");
    const own = { ...leader.build, id: "custom-7" };
    library.save(own);
    state.party[0] = { ...leader, build: own };
    const slots = keepParty(content, library, state, summaryOf(state, [own.level + 2]));
    expect(slots[0]).toEqual({ kind: "custom", build: { ...own, level: own.level + 2 } });
    expect(library.get("custom-7")?.level).toBe(own.level + 2);
  });

  it("titles the end of the run by its outcome", () => {
    const state = fixture();
    expect(runEndTitle(summaryOf(state, [])).title).toBe("Run complete");
    expect(runEndTitle({ ...summaryOf(state, []), complete: false }).title).toBe(
      "Out of the dungeon",
    );
    expect(runEndTitle({ ...summaryOf(state, []), outcome: "wiped" }).sentence).toMatch(
      /the pack is lost/,
    );
  });
});
