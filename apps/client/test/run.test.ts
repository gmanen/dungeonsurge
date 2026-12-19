/**
 * The world screen's pure parts (M2, one continuous dungeon): the camera,
 * fog and light, the exploring keys and clicks, the run log, the panels'
 * text, the legs of the run, the session and the fight link, keeping the
 * party. The run rules are not called: the states here are built by hand
 * from the real game data, and the core is a fake where one is needed.
 */
import { describe, expect, it } from "vitest";
import { indexContent, type ItemInstance } from "@dungeonsurge/content";
import {
  createActionFight,
  encounterSetup,
  hex,
  hexAdd,
  hexesWithin,
  hexKey,
  hexToWorld,
  hexSubtract,
  memberMaxHp,
  partyBuilds,
  type ActionEvent,
  type CombatState,
  type Hex,
  type HexKey,
  type LocalFight,
  type Room,
  type RunEvent,
  type RunInput,
  type RunResult,
  type RunState,
  type RunSummary,
} from "@dungeonsurge/core";
import { WALK_KEYS } from "../src/action/input.ts";
import {
  clampZoom,
  followCamera,
  overlaps,
  screenToWorld,
  SNAP_DISTANCE,
  viewBounds,
  worldToScreen,
  zoomCamera,
  ZOOM_MAX,
  ZOOM_MIN,
} from "../src/run/camera.ts";
import type { RunCore } from "../src/run/core.ts";
import { runEndTitle } from "../src/run/end.ts";
import { clickRefusal, exploreInput } from "../src/run/explore.ts";
import { fightFromRun, hiddenUnits } from "../src/run/fightLink.ts";
import {
  darkness,
  EDGE_LEVEL,
  fogOf,
  lightLevel,
  lightSources,
  UNLIT_LEVEL,
} from "../src/run/fog.ts";
import { keepParty, keptBuilds } from "../src/run/keep.ts";
import {
  describeRunEvent,
  groupName,
  memberName,
  roomAt,
  roomName,
  spottedText,
} from "../src/run/log.ts";
import { createRunSession } from "../src/run/session.ts";
import { hpText, packLocked, propOffers, whereText } from "../src/run/status.ts";
import {
  clockText,
  escapeHint,
  itemLabel,
  legsPolyline,
  legsText,
  turnFightSeconds,
} from "../src/run/text.ts";
import { chunkKey, CHUNK, memberPoint, toPixels, UNIT } from "../src/run/world.ts";
import { createLibrary } from "../src/setup/library.ts";
import { content, firstChoice } from "./helpers.ts";

const index = indexContent(content);

const territory = content.territories[0];
if (!territory) throw new Error("the data has no territory");
const propOf = (pick: (p: (typeof content.props)[number]) => boolean): string => {
  const found = content.props.find(pick);
  if (!found) throw new Error("the data has no such prop");
  return found.id;
};
const CHEST = propOf((p) => p.chest !== undefined);
const CAMP = propOf((p) => p.camp === true);
const LIGHT = propOf((p) => p.light !== undefined && !p.camp);
const PLAIN = propOf((p) => !p.chest && !p.camp && !p.light);
const MONSTER_ROOM = content.rooms.find((r) => (r.encounters?.length ?? 0) > 0 && !r.boss);
const BOSS_ROOM = content.rooms.find((r) => r.boss === true);
if (!MONSTER_ROOM?.encounters || !BOSS_ROOM) throw new Error("the data lacks rooms");
const ENCOUNTER = MONSTER_ROOM.encounters[0] as string;
const MONSTER = index.encounters.get(ENCOUNTER)?.monsters[0]?.monster ?? content.monsters[0]?.id;

const keys = (hexes: readonly Hex[]): HexKey[] => hexes.map(hexKey);

function room(id: string, template: string, centre: Hex, radius: number, links: string[]): Room {
  return {
    id,
    template,
    centre,
    hexes: keys(hexesWithin(centre, radius)),
    links,
    path: { main: true, leg: 0 },
    forced: false,
    seen: false,
    visited: false,
    surveyed: false,
  };
}

/**
 * A small dungeon: the entrance (radius 3 around (0,0)) with a chest east of
 * the start, a campfire west and a light; a corridor east to a monster room
 * at (10,0) with a group asleep; the boss room beyond.
 */
function fixture(): RunState {
  const builds = partyBuilds(
    content,
    content.parties.find((p) => p.companions.length > 0)?.id ?? "",
  );
  const r0 = room("r0", territory?.entrance ?? "", hex(0, 0), 3, ["r1"]);
  const r1 = room("r1", MONSTER_ROOM?.id ?? "", hex(10, 0), 2, ["r0", "r2"]);
  const r2 = room("r2", BOSS_ROOM?.id ?? "", hex(18, 0), 2, ["r1"]);
  const corridor = keys([4, 5, 6, 7].map((q) => hex(q, 0)));
  const corridor2 = keys([13, 14, 15].map((q) => hex(q, 0)));
  return {
    version: 2,
    territory: territory?.id ?? "",
    seed: 1,
    rngState: 1,
    map: {
      biome: territory?.biome ?? "",
      floor: [...r0.hexes, ...corridor, ...r1.hexes, ...corridor2, ...r2.hexes],
      rooms: { r0, r1, r2 },
      entrance: "r0",
      start: hex(0, 0),
      props: [
        { id: "p-chest", prop: CHEST, hex: hex(1, 0) },
        { id: "p-camp", prop: CAMP, hex: hex(-1, 0) },
        { id: "p-light", prop: LIGHT, hex: hex(0, -3) },
        { id: "p-plain", prop: PLAIN, hex: hex(0, 1) },
      ],
      legs: [
        { heading: "north", rooms: 3 },
        { heading: "east", rooms: 2 },
      ],
      end: "r2",
    },
    groups: [
      {
        id: "g1",
        room: "r1",
        encounter: ENCOUNTER,
        monsters: [{ monster: MONSTER ?? "", home: hex(10, 0), down: false }],
        state: "asleep",
      },
    ],
    party: builds.map((build, i) => ({
      build,
      hp: memberMaxHp(content, build),
      downed: false,
      injuries: [],
      xp: 0,
      pos: hexToWorld(hex(0, i)),
      angle: 0,
    })),
    pack: { items: [], materials: {}, surveys: 0 },
    supplies: { ...territory?.supplies },
    time: 0,
    minutes: 0,
    explored: [...r0.hexes].sort(),
    goal: null,
    fight: null,
    ambientAt: {},
    complete: false,
    outcome: null,
  };
}

const anItem = (): ItemInstance => {
  const affix = content.affixes[0];
  const rarity = content.rarities.find((r) => r.affixCount === 1) ?? content.rarities[0];
  const item = content.items[0];
  if (!affix || !rarity || !item) throw new Error("the data has no item, rarity or affix");
  return { item: item.id, rarity: rarity.id, affixes: [affix.id] };
};

/** A core that fails loudly, with the few calls a test needs filled in. */
function fakeCore(parts: Partial<RunCore>): RunCore {
  const no = (name: string) => () => {
    throw new Error(`${name} is not built yet`);
  };
  return {
    createRun: no("createRun"),
    stepRun: no("stepRun"),
    applyRunCommand: no("applyRunCommand"),
    visibleHexes: no("visibleHexes"),
    litHexes: no("litHexes"),
    isWalkable: no("isWalkable"),
    toWorld: (state, h) => (state.fight ? hexAdd(h, state.fight.centre) : h),
    toFight: (state, h) => (state.fight ? hexSubtract(h, state.fight.centre) : h),
    runSummary: no("runSummary"),
    ...parts,
  };
}

// ---------------------------------------------------------------------------

describe("the dungeon clock and the run's shape", () => {
  it("shows dungeon minutes as h:mm", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(9)).toBe("0:09");
    expect(clockText(75)).toBe("1:15");
  });

  it("a turn-based fight lasts its rounds times the seconds of a turn", () => {
    const combat = { round: 4 } as CombatState;
    expect(turnFightSeconds(content, combat)).toBe(4 * content.rules.action.secondsPerTurn);
  });

  it("says the legs of the main path as they go on the global map", () => {
    expect(
      legsText([
        { heading: "north", rooms: 3 },
        { heading: "east", rooms: 2 },
      ]),
    ).toBe("North 3 rooms, then East 2");
    expect(legsText([{ heading: "west", rooms: 1 }])).toBe("West 1 room");
    expect(legsText([])).toBe("No path");
  });

  it("draws the legs as a polyline from the entrance, north up", () => {
    expect(
      legsPolyline([
        { heading: "north", rooms: 3 },
        { heading: "east", rooms: 2 },
        { heading: "south", rooms: 1 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: -3 },
      { x: 2, y: -3 },
      { x: 2, y: -2 },
    ]);
  });

  it("says how to get away from a fight with the data's seconds", () => {
    expect(escapeHint(content)).toContain(String(content.rules.run.explore.escapeSeconds));
  });
});

describe("the camera", () => {
  const screen = { width: 800, height: 600 };

  it("follows the leader smoothly: part of the way each frame, all of it in time", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    const once = followCamera(camera, { x: 100, y: 0 }, 1 / 60);
    expect(once.x).toBeGreaterThan(0);
    expect(once.x).toBeLessThan(20);
    let c = camera;
    for (let i = 0; i < 180; i++) c = followCamera(c, { x: 100, y: 50 }, 1 / 60);
    expect(c.x).toBeCloseTo(100, 1);
    expect(c.y).toBeCloseTo(50, 1);
  });

  it("jumps rather than slides across the whole dungeon", () => {
    const c = followCamera({ x: 0, y: 0, zoom: 1 }, { x: SNAP_DISTANCE * 2, y: 0 }, 1 / 60);
    expect(c.x).toBe(SNAP_DISTANCE * 2);
  });

  it("zooms in on a wheel turn up, out on a turn down, within its limits", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    expect(zoomCamera(camera, -100).zoom).toBeGreaterThan(1);
    expect(zoomCamera(camera, 100).zoom).toBeLessThan(1);
    expect(zoomCamera(camera, -100_000).zoom).toBe(ZOOM_MAX);
    expect(zoomCamera(camera, 100_000).zoom).toBe(ZOOM_MIN);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it("turns view points into world pixels and back", () => {
    const camera = { x: 300, y: -40, zoom: 2 };
    expect(screenToWorld(camera, screen, { x: 400, y: 300 })).toEqual({ x: 300, y: -40 });
    const world = screenToWorld(camera, screen, { x: 600, y: 100 });
    expect(world).toEqual({ x: 400, y: -140 });
    expect(worldToScreen(camera, screen, world)).toEqual({ x: 600, y: 100 });
  });

  it("knows what the view shows, to leave off-screen chunks undrawn", () => {
    const view = viewBounds({ x: 0, y: 0, zoom: 2 }, screen);
    expect(view).toEqual({ minX: -200, minY: -150, maxX: 200, maxY: 150 });
    expect(overlaps(view, { minX: 190, minY: 0, maxX: 300, maxY: 10 })).toBe(true);
    expect(overlaps(view, { minX: 210, minY: 0, maxX: 300, maxY: 10 })).toBe(false);
  });
});

describe("fog of war and light", () => {
  const explored = new Set(["0,0", "1,0"]);
  const visible = new Set(["0,0"]);

  it("a hex is unseen, remembered or in sight", () => {
    expect(fogOf("0,0", explored, visible)).toBe("visible");
    expect(fogOf("1,0", explored, visible)).toBe("remembered");
    expect(fogOf("5,5", explored, visible)).toBe("unseen");
  });

  it("unseen is black, remembered is dark, in sight is lighter the brighter it is", () => {
    expect(darkness("unseen", 0)).toBe(1);
    expect(darkness("remembered", 0)).toBeGreaterThan(darkness("visible", UNLIT_LEVEL));
    expect(darkness("visible", 1)).toBe(0);
    expect(darkness("visible", 0.5)).toBeLessThan(darkness("visible", 0.2));
  });

  it("a lit hex is brightest at the light and falls off softly to its edge", () => {
    const torch = [{ hex: hex(0, 0), radius: 3 }];
    const at = (q: number) => lightLevel(hex(q, 0), true, torch);
    expect(at(0)).toBe(1);
    expect(at(1)).toBeLessThan(at(0));
    expect(at(2)).toBeLessThan(at(1));
    expect(at(3)).toBe(EDGE_LEVEL);
    expect(lightLevel(hex(0, 0), false, torch)).toBe(UNLIT_LEVEL);
  });

  it("the light comes from the standing members' torches and the light props", () => {
    const state = fixture();
    const sources = lightSources(content, state);
    const torch = content.rules.run.explore.torchRadius;
    expect(sources.filter((s) => s.radius === torch).length).toBeGreaterThanOrEqual(
      state.party.length,
    );
    expect(sources).toContainEqual({
      hex: hex(0, -3),
      radius: index.props.get(LIGHT)?.light?.radius,
    });
    const downed = fixture();
    downed.party = downed.party.map((m) => ({ ...m, downed: true }));
    expect(lightSources(content, downed).length).toBe(sources.length - state.party.length);
  });

  it("cuts the map into chunks by axial position", () => {
    expect(chunkKey(hex(0, 0))).toBe("0,0");
    expect(chunkKey(hex(CHUNK - 1, 0))).toBe("0,0");
    expect(chunkKey(hex(CHUNK, -1))).toBe("1,-1");
  });

  it("draws world points at the fight's scale, and a jump where it ends", () => {
    expect(toPixels(hexToWorld(hex(1, 0)))).toEqual({ x: UNIT, y: 0 });
    expect(memberPoint({ x: 0, y: 0 }, { x: 1, y: 0 }, 0.5)).toEqual({ x: UNIT / 2, y: 0 });
    expect(memberPoint({ x: 0, y: 0 }, { x: 5, y: 0 }, 0.5)).toEqual({ x: 5 * UNIT, y: 0 });
  });
});

describe("exploring input", () => {
  it("the walking keys go by their place on the keyboard: ZQSD on AZERTY are the WASD codes", () => {
    expect(exploreInput(["KeyW"], undefined).move).toEqual(WALK_KEYS.KeyW);
    expect(exploreInput(["KeyW"], undefined).move).toEqual({ x: 0, y: -1 });
    expect(exploreInput(["KeyA"], undefined).move).toEqual({ x: -1, y: 0 });
    const diagonal = exploreInput(["KeyS", "KeyD"], undefined).move;
    expect(Math.hypot(diagonal?.x ?? 0, diagonal?.y ?? 0)).toBeCloseTo(1);
  });

  it("walking keys drop the click's goal; a click goes once; nothing held keeps the goal", () => {
    expect(exploreInput(["KeyD"], hex(3, 0))).toEqual({ move: { x: 1, y: 0 }, goTo: null });
    expect(exploreInput([], hex(3, 0))).toEqual({ goTo: hex(3, 0) });
    expect(exploreInput([], undefined)).toEqual({});
    expect(exploreInput(["KeyW", "KeyS"], undefined)).toEqual({});
  });

  it("a click walks only to a seen place the party can stand on, else says why", () => {
    const state = fixture();
    const explored = new Set(state.explored);
    const walkable = (h: Hex) => hexKey(h) !== "0,1";
    expect(clickRefusal(state.map, explored, walkable, hex(2, 0))).toBeNull();
    expect(clickRefusal(state.map, explored, walkable, hex(10, 0))).toBe(
      "The party has not seen that place yet.",
    );
    expect(clickRefusal(state.map, explored, walkable, hex(0, 1))).toBe("Nobody can stand there.");
    expect(clickRefusal(state.map, new Set(["40,40"]), walkable, hex(40, 40))).toBe(
      "Nobody can stand there.",
    );
  });
});

// ---------------------------------------------------------------------------

/** Every event type of the contract: a new one fails to compile until it has a sentence. */
const CONTRACT: Record<RunEvent["type"], true> = {
  roomEntered: true,
  fightStarted: true,
  fight: true,
  fightWon: true,
  escaped: true,
  stoodUp: true,
  injured: true,
  xpGained: true,
  ambient: true,
  lootFound: true,
  propUsed: true,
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

describe("the run log", () => {
  const state = fixture();
  const item = anItem();
  const material = content.materials[0]?.id ?? "";
  const supply = content.supplies[0]?.id ?? "";
  const injury = { runs: 2, cause: "Downed while getting away." };
  const events: RunEvent[] = [
    { type: "roomEntered", room: "r1" },
    { type: "fightStarted", groups: ["g1"], centre: hex(8, 0), spottedBy: "g1" },
    { type: "fight", events: [] },
    { type: "fightWon", groups: ["g1"] },
    { type: "escaped", groups: ["g1"], lost: [item] },
    { type: "stoodUp", member: 1, hp: 5 },
    { type: "injured", member: 0, injury },
    { type: "xpGained", member: 0, xp: 48 },
    { type: "ambient", member: 1, prop: "p-plain", line: "Odo kicks a stone." },
    {
      type: "lootFound",
      source: "chest",
      items: [item],
      materials: { [material]: 2 },
      supplies: {},
    },
    { type: "propUsed", prop: "p-chest" },
    { type: "supplyUsed", supply, left: 1 },
    { type: "healed", member: 0, amount: 10, hp: 30 },
    { type: "rested", minutes: 10 },
    { type: "surveyed", room: "r0", rooms: ["r1"] },
    { type: "equipped", member: 0, item, replaced: [] },
    { type: "unequipped", member: 0, item },
    { type: "disassembled", item, materials: { [material]: 1 } },
    { type: "runComplete", room: "r2" },
    { type: "runEnded", outcome: "extracted" },
  ];

  it("has a sentence for every event in the contract, but the fight's own (the fight log)", () => {
    expect([...new Set(events.map((e) => e.type))].sort()).toEqual(Object.keys(CONTRACT).sort());
    for (const event of events) {
      const text = describeRunEvent(content, state, state, event);
      if (event.type === "fight") {
        expect(text).toBeNull();
        continue;
      }
      expect(text, event.type).toMatch(/^[A-Z].*[.!]$/);
      expect(text, event.type).not.toMatch(/undefined|\[object|null/);
    }
  });

  it("names rooms, members, monster groups, props and items from the data", () => {
    const say = (event: RunEvent) => describeRunEvent(content, state, state, event);
    const group = index.encounters.get(ENCOUNTER)?.name ?? "?";
    const leader = memberName(state, 0);
    expect(say({ type: "roomEntered", room: "r1" })).toBe(
      `The party enters the ${roomName(content, state, "r1")}.`,
    );
    expect(groupName(content, state, "g1")).toBe(group);
    expect(spottedText(content, state, "g1")).toBe(`Spotted by the ${group}!`);
    expect(say({ type: "fightStarted", groups: ["g1"], centre: hex(8, 0), spottedBy: "g1" })).toBe(
      `Spotted by the ${group}! The fight begins.`,
    );
    expect(say({ type: "fightWon", groups: ["g1"] })).toBe(`The ${group} is beaten.`);
    expect(say({ type: "escaped", groups: ["g1"], lost: [] })).toMatch(
      /without losing anything from the pack\./,
    );
    expect(say({ type: "xpGained", member: 0, xp: 48 })).toBe(`${leader} gains 48 XP.`);
    expect(say({ type: "ambient", member: 1, prop: "p-plain", line: "Odo kicks a stone." })).toBe(
      "Odo kicks a stone.",
    );
    expect(say({ type: "propUsed", prop: "p-chest" })).toBe(
      `The party opens the ${index.props.get(CHEST)?.name}.`,
    );
    expect(say({ type: "propUsed", prop: "p-camp" })).toBe(
      `The party settles by the ${index.props.get(CAMP)?.name}.`,
    );
    expect(
      say({ type: "lootFound", source: "fight", items: [], materials: {}, supplies: {} }),
    ).toBe("Left by the monsters: nothing worth taking.");
    expect(say({ type: "equipped", member: 0, item, replaced: [] })).toBe(
      `${leader} equips ${itemLabel(content, item).text}.`,
    );
  });

  it("finds the room a hex is in, or none in a corridor", () => {
    const state = fixture();
    expect(roomAt(state, hex(1, 1))).toBe("r0");
    expect(roomAt(state, hex(5, 0))).toBeNull();
  });
});

describe("the panels' text", () => {
  it("says a member's health, and Down when downed", () => {
    const state = fixture();
    const member = state.party[0];
    if (!member) throw new Error("no leader");
    const max = memberMaxHp(content, member.build);
    expect(hpText(content, member)).toBe(`${max} / ${max} HP`);
    expect(hpText(content, { ...member, hp: 0, downed: true })).toBe(`Down · 0 / ${max} HP`);
  });

  it("names the room the leader stands in, or a corridor", () => {
    const state = fixture();
    expect(whereText(content, state)).toBe(roomName(content, state, "r0"));
    const leader = state.party[0];
    if (!leader) throw new Error("no leader");
    state.party[0] = { ...leader, pos: hexToWorld(hex(5, 0)) };
    expect(whereText(content, state)).toBe("A corridor");
  });

  it("locks the pack in a fight and once the run is over, with a sentence", () => {
    const state = fixture();
    expect(packLocked(state)).toBeNull();
    expect(packLocked({ ...state, fight: {} as LocalFight })).toBe(
      "Not during a fight: win it or get away first.",
    );
    expect(packLocked({ ...state, outcome: "extracted" })).toBe("The run is over.");
  });

  it("offers the chest and the camp next to the leader, not used ones nor in a fight", () => {
    const state = fixture();
    const chest = index.props.get(CHEST)?.name;
    const camp = index.props.get(CAMP)?.name;
    expect(propOffers(content, state).map((o) => o.label)).toEqual([
      `Rest at the ${camp}`,
      `Open the ${chest}`,
    ]);
    state.map.props = state.map.props.map((p) => (p.id === "p-chest" ? { ...p, used: true } : p));
    expect(propOffers(content, state).map((o) => o.prop)).toEqual(["p-camp"]);
    expect(propOffers(content, { ...state, fight: {} as LocalFight })).toEqual([]);
    const far = fixture();
    const leader = far.party[0];
    if (!leader) throw new Error("no leader");
    far.party[0] = { ...leader, pos: hexToWorld(hex(5, 0)) };
    expect(propOffers(content, far)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------

describe("the run session", () => {
  it("changes the state only when the core accepts, and keeps the refusal's sentence", () => {
    const start = fixture();
    const after: RunState = { ...start, minutes: 10 };
    let answer: RunResult = { ok: false, error: "Brakk cannot carry more." };
    const session = createRunSession(content, start, fakeCore({ applyRunCommand: () => answer }));
    expect(session.send({ type: "extract" })).toEqual(answer);
    expect(session.state).toBe(start);
    expect(session.refusal).toBe("Brakk cannot carry more.");

    const event: RunEvent = { type: "rested", minutes: 10 };
    answer = { ok: true, state: after, events: [event] };
    session.send({ type: "useProp", prop: "p-camp" });
    expect(session.state).toBe(after);
    expect(session.refusal).toBeNull();
    expect(session.events).toEqual([event]);
    expect(session.log.map((l) => l.text)).toEqual(["The party rests for 10 minutes."]);
  });

  it("steps through stepRun, logs the step's events and leaves the fight's to the fight log", () => {
    const start = fixture();
    const inputs: RunInput[] = [];
    const session = createRunSession(
      content,
      start,
      fakeCore({
        stepRun: (_c, state, input) => {
          inputs.push(input);
          return {
            state: { ...state, time: state.time + 0.05 },
            events: [
              { type: "roomEntered", room: "r1" },
              { type: "fight", events: [] },
            ],
          };
        },
      }),
    );
    let heard = 0;
    session.subscribe(() => heard++);
    session.step({ move: { x: 1, y: 0 } });
    expect(inputs).toEqual([{ move: { x: 1, y: 0 } }]);
    expect(session.state.time).toBeCloseTo(0.05);
    expect(session.events.map((e) => e.type)).toEqual(["roomEntered", "fight"]);
    expect(session.log.map((l) => l.type)).toEqual(["roomEntered"]);
    expect(heard).toBe(1);
  });

  it("does not step a finished run", () => {
    const session = createRunSession(content, { ...fixture(), outcome: "wiped" }, fakeCore({}));
    expect(session.step({}).events).toEqual([]);
  });

  it("asks the core what is seen once per state", () => {
    let asked = 0;
    const session = createRunSession(
      content,
      fixture(),
      fakeCore({
        visibleHexes: () => {
          asked++;
          return new Set(["0,0"]);
        },
      }),
    );
    expect([...session.visible()]).toEqual(["0,0"]);
    session.visible();
    expect(asked).toBe(1);
    expect(session.explored().has("0,0")).toBe(true);
  });

  it("turns a thrown error into a sentence instead of breaking the screen", () => {
    const session = createRunSession(content, fixture(), fakeCore({}));
    expect(session.send({ type: "extract" })).toEqual({
      ok: false,
      error: "That did not work: applyRunCommand is not built yet",
    });
  });
});

describe("a fight in place, as the HUD sees it", () => {
  /** The run with a fight going on around (8, 0): the fixture's party against the first encounter. */
  function fighting(): RunState {
    const state = fixture();
    const opening = createActionFight(content, encounterSetup(content, firstChoice()));
    const units: LocalFight["units"] = {};
    let member = 0;
    for (const unit of Object.values(opening.state.combat.units)) {
      units[unit.id] = unit.team === "players" ? { member: member++ } : { group: "g1", monster: 0 };
    }
    return {
      ...state,
      groups: state.groups.map((g) => ({ ...g, state: "fighting" })),
      fight: {
        centre: hex(8, 0),
        radius: content.rules.run.explore.fightRadius,
        action: opening.state,
        units,
        groups: ["g1"],
        unseenFor: 0,
      },
    };
  }

  it("hides the monsters on hexes out of the party's sight, never the party", () => {
    const state = fighting();
    const fight = state.fight as LocalFight;
    const monsters = Object.entries(fight.units).filter(([, who]) => "group" in who);
    const [seenId] = monsters[0] ?? [];
    const seen = fight.action.combat.units[seenId ?? ""];
    if (!seen) throw new Error("no monster");
    const seenHex = hexKey(hexAdd(seen.position, fight.centre));
    const session = createRunSession(
      content,
      state,
      fakeCore({ visibleHexes: () => new Set([seenHex]) }),
    );
    const hidden = hiddenUnits(session);
    expect(hidden.has(seen.id)).toBe(false);
    for (const [id, who] of Object.entries(fight.units)) {
      if ("member" in who) expect(hidden.has(id)).toBe(false);
    }
    expect(hidden.size).toBe(
      monsters.filter(([id]) => {
        const u = fight.action.combat.units[id];
        return u && hexKey(hexAdd(u.position, fight.centre)) !== seenHex;
      }).length,
    );
  });

  it("each step of the HUD's fight is a stepRun with the leader's input in fight coordinates", () => {
    const state = fighting();
    const seen: RunInput[] = [];
    const struck: ActionEvent = { type: "roundStarted", round: 1 } as ActionEvent;
    const session = createRunSession(
      content,
      state,
      fakeCore({
        stepRun: (_c, run, input) => {
          seen.push(input);
          const fight = run.fight as LocalFight;
          const action = { ...fight.action, time: fight.action.time + 0.05 };
          return {
            state: { ...run, fight: { ...fight, action } },
            events: [{ type: "fight", events: [struck] }],
          };
        },
      }),
    );
    const link = fightFromRun(session, { auto: false, speed: 1 });
    if (!link) throw new Error("no fight");
    const events = link.fight.step({ move: { x: 1, y: 0 } });
    expect(seen).toEqual([{ fight: { move: { x: 1, y: 0 } } }]);
    expect(events).toEqual([struck]);
    expect(link.fight.state.time).toBeCloseTo(0.05);
    expect(link.inSync()).toBe(true);
    // Paused: nothing is stepped.
    link.fight.setPaused(true);
    link.fight.step({});
    expect(seen).toHaveLength(1);
  });

  it("stays as it last was once the run's fight is over", () => {
    const state = fighting();
    const session = createRunSession(
      content,
      state,
      fakeCore({
        stepRun: (_c, run) => ({
          state: { ...run, fight: null },
          events: [{ type: "fightWon", groups: ["g1"] }],
        }),
      }),
    );
    const link = fightFromRun(session, { auto: false, speed: 1 });
    if (!link) throw new Error("no fight");
    const before = link.fight.state;
    link.fight.step({});
    expect(session.state.fight).toBeNull();
    expect(link.fight.state).toBe(before);
    expect(link.fight.step({})).toEqual([]);
    expect(fightFromRun(session, { auto: false, speed: 1 })).toBeNull();
  });
});

// ---------------------------------------------------------------------------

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
    roomsTotal: 3,
    legs: state.map.legs,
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
    expect(library.list()).toEqual(kept);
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
