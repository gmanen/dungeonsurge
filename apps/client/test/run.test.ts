/**
 * The world screen's pure parts (M2, one continuous dungeon): the camera,
 * fog and light, the exploring keys and clicks, the run log, the panels'
 * text, the legs of the run, the session and its fight, keeping the party. The run rules are not called: the states here are built by hand
 * from the real game data, and the core is a fake where one is needed.
 */
import { describe, expect, it } from "vitest";
import {
  readyBuilds,
  indexContent,
  isGameplay,
  loadContent,
  type ItemInstance,
} from "@dungeonsurge/content";
import {
  applyRunCommand,
  createCombat,
  encounterSetup,
  hex,
  hexesWithin,
  hexKey,
  hexToWorld,
  memberMaxHp,
  partyBuilds,
  type CombatEvent,
  worldToHex,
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
import { runFight, startFight } from "../src/fight/fight.ts";
import { WALK_KEYS } from "../src/fight/input.ts";
import {
  clampZoom,
  easeLean,
  followCamera,
  KEEP_ROOM,
  keepNear,
  LEAN_REACH,
  LEAN_ROOM,
  leanTowards,
  SNAP_DISTANCE,
  zoomCamera,
  ZOOM_MAX,
  ZOOM_MIN,
} from "../src/run/camera.ts";
import type { RunCore } from "../src/run/core.ts";
import { newGear, nextSteps, runEndTitle } from "../src/run/end.ts";
import { bestFirst } from "../src/things.ts";
import { clickRefusal, exploreInput, wallTapped } from "../src/run/explore.ts";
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
import {
  hiddenUnits,
  hpText,
  inRoom,
  inTheWay,
  packLocked,
  propOffers,
  surveyOffer,
  puzzlePage,
  tapped,
  whereText,
} from "../src/run/status.ts";
import { clockText, escapeHint, itemLabel, legsPolyline, legsText } from "../src/run/text.ts";
import { hexToPixel } from "../src/layout.ts";
import { AWAY, screenToGround, toPixels, UNIT, worldToView, WORLD_HEX } from "../src/scene/iso.ts";
import {
  figureKeys,
  figureTurns,
  groupTurns,
  memberPoint,
  monsterShown,
} from "../src/run/world.ts";
import { createLibrary } from "../src/setup/library.ts";

const content = loadContent();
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
    scale: null,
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
    lent: { ...territory?.supplies },
    time: 0,
    minutes: 0,
    explored: [...r0.hexes].sort(),
    goal: null,
    refuge: "r0",
    meeting: null,
    fight: null,
    ambientAt: {},
    roam: {},
    touched: {},
    finds: [],
    puzzles: [],
    clouds: [],
    leaning: null,
    sprinting: false,
    habits: {},
    hidden: 0,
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

  describe("leaning towards a fight", () => {
    const view = { ...screen, zoom: 1.8 };
    const leader = { x: 300, y: 200 };
    const beside = (x: number, y: number) => ({ x: leader.x + x, y: leader.y + y });
    /** Where the leader ends up on screen, from the middle, as shares of the view. */
    const leaderIn = (lean: { x: number; y: number }) => {
      const at = worldToView({ ...view, x: leader.x + lean.x, y: leader.y + lean.y }, leader);
      return { across: at.x / view.width - 0.5, up: at.y / view.height - 0.5 };
    };

    it("looks past the leader to where the others are, and nowhere when there is nobody", () => {
      const lean = leanTowards(leader, [beside(60, 0), beside(60, 10)], view);
      expect(lean.x).toBeGreaterThan(0);
      expect(lean.x).toBeLessThan(60);
      const none = leanTowards(leader, [], view);
      expect(Math.hypot(none.x, none.y)).toBeCloseTo(0);
      const off = leanTowards(leader, [beside(60, 0)], view, 0);
      expect(Math.hypot(off.x, off.y)).toBeCloseTo(0);
    });

    it("keeps the leader near the middle, however far the fight", () => {
      for (let turn = 0; turn < 12; turn++) {
        const a = (turn * Math.PI) / 6;
        const crowd = [4, 6, 8].map((far) =>
          beside(Math.cos(a) * far * 52, Math.sin(a) * far * 52),
        );
        const { across, up } = leaderIn(leanTowards(leader, crowd, view));
        expect(Math.abs(across)).toBeLessThanOrEqual(LEAN_ROOM.across + 1e-9);
        expect(Math.abs(up)).toBeLessThanOrEqual(LEAN_ROOM.up + 1e-9);
      }
    });

    it("goes along with a leader who runs away from the fight, and leaves the view alone while they are near the middle", () => {
      const from = { x: leader.x, y: leader.y, zoom: view.zoom };
      expect(keepNear(from, beside(10, 0), view)).toBe(from);
      for (let turn = 0; turn < 12; turn++) {
        const a = (turn * Math.PI) / 6;
        const gone = beside(Math.cos(a) * 900, Math.sin(a) * 900);
        const seen = keepNear(from, gone, view);
        const at = worldToView({ ...view, x: seen.x, y: seen.y }, gone);
        expect(Math.abs(at.x / view.width - 0.5)).toBeLessThanOrEqual(KEEP_ROOM.across + 1e-9);
        expect(Math.abs(at.y / view.height - 0.5)).toBeLessThanOrEqual(KEEP_ROOM.up + 1e-9);
      }
    });

    it("does not jump when somebody comes into reach", () => {
      const out = leanTowards(leader, [beside(LEAN_REACH + 1, 0)], view);
      const just = leanTowards(leader, [beside(LEAN_REACH - 1, 0)], view);
      expect(Math.hypot(out.x - just.x, out.y - just.y)).toBeLessThan(2);
    });

    it("goes there slowly, and arrives", () => {
      let lean = { x: 0, y: 0 };
      const first = easeLean(lean, { x: 200, y: 0 }, 1 / 60);
      expect(first.x).toBeGreaterThan(0);
      expect(first.x).toBeLessThan(2);
      for (let i = 0; i < 600; i++) lean = easeLean(lean, { x: 200, y: 0 }, 1 / 60);
      expect(lean.x).toBeCloseTo(200, 0);
    });
  });

  it("zooms in on a wheel turn up, out on a turn down, within its limits", () => {
    const camera = { x: 0, y: 0, zoom: 1 };
    expect(zoomCamera(camera, -100).zoom).toBeGreaterThan(1);
    expect(zoomCamera(camera, 100).zoom).toBeLessThan(1);
    expect(zoomCamera(camera, -100_000).zoom).toBe(ZOOM_MAX);
    expect(zoomCamera(camera, 100_000).zoom).toBe(ZOOM_MIN);
    expect(clampZoom(Number.NaN)).toBe(1);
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

  it("draws world points at the fight's scale, and a jump where it ends", () => {
    expect(toPixels(hexToWorld(hex(1, 0)))).toEqual({ x: UNIT, y: 0 });
    expect(memberPoint({ x: 0, y: 0 }, { x: 1, y: 0 }, 0.5)).toEqual({ x: UNIT / 2, y: 0 });
    expect(memberPoint({ x: 0, y: 0 }, { x: 5, y: 0 }, 0.5)).toEqual({ x: 5 * UNIT, y: 0 });
  });
});

describe("figures in the dungeon", () => {
  it("a fight's units keep the figures they had while exploring", () => {
    const state = fixture();
    const fight = {
      units: { u1: { member: 0 }, u2: { group: "g1", monster: 2 } },
    } as unknown as NonNullable<RunState["fight"]>;
    expect([...figureKeys({ ...state, fight })]).toEqual([
      ["u1", "member:0"],
      ["u2", "monster:g1:2"],
    ]);
    expect(figureKeys({ ...state, fight: null }).size).toBe(0);
  });

  it("a monster fights with the look it had asleep, also when others of its pack are down", () => {
    const state = fixture();
    const group = {
      id: "g1",
      monsters: ["a", "b", "a", "a"].map((monster, i) => ({ monster, down: i === 0 })),
    } as unknown as RunState["groups"][number];
    const fight = {
      units: {
        p1: { member: 0 },
        m1: { group: "g1", monster: 2 },
        m2: { group: "g1", monster: 3 },
      },
    } as unknown as NonNullable<RunState["fight"]>;
    const asleep = groupTurns(state, group);
    expect([...figureTurns({ ...state, groups: [group], fight })]).toEqual([
      ["m1", asleep[2]],
      ["m2", asleep[3]],
    ]);
    expect(asleep[3]).toBe(asleep[0]! + 2);
  });

  it("a monster that fell in a corridor stays there when its own room is out of sight", () => {
    const corridor = toPixels(hexToWorld(hex(5, 0)));
    const known = (visible: string[], explored: string[]) => ({
      visible: new Set(visible),
      explored: new Set(explored),
    });
    expect(monsterShown(true, corridor, known(["5,0"], ["5,0", "10,0"]))).toBe(true);
    // Out of sight too, as the party remembers the place.
    expect(monsterShown(true, corridor, known(["0,0"], ["0,0", "5,0"]))).toBe(true);
    // Never where the party has not been, whatever is seen of its home.
    expect(monsterShown(true, corridor, known(["10,0"], ["10,0"]))).toBe(false);
  });

  it("a monster asleep shows only while it is in sight", () => {
    const home = toPixels(hexToWorld(hex(10, 0)));
    const explored = new Set(["10,0"]);
    expect(monsterShown(false, home, { visible: new Set(["10,0"]), explored })).toBe(true);
    expect(monsterShown(false, home, { visible: new Set(["0,0"]), explored })).toBe(false);
  });
});

describe("exploring input", () => {
  it("the walking keys go by their place on the keyboard: ZQSD on AZERTY are the WASD codes", () => {
    expect(exploreInput(["KeyW"], undefined).move).toEqual(
      screenToGround(WALK_KEYS.KeyW ?? { x: 0, y: 0 }),
    );
    // "Up" walks away from the camera, whichever way the camera is turned.
    expect(exploreInput(["KeyW"], undefined).move).toEqual(AWAY);
    expect(exploreInput(["KeyA"], undefined).move).toEqual(screenToGround({ x: -1, y: 0 }));
    const diagonal = exploreInput(["KeyS", "KeyD"], undefined).move;
    expect(Math.hypot(diagonal?.x ?? 0, diagonal?.y ?? 0)).toBeCloseTo(1);
  });

  it("walking keys drop the click's goal; a click goes once; nothing held keeps the goal", () => {
    expect(exploreInput(["KeyD"], hex(3, 0))).toEqual({
      move: screenToGround({ x: 1, y: 0 }),
      goTo: null,
    });
    expect(exploreInput([], hex(3, 0))).toEqual({ goTo: hex(3, 0) });
    expect(exploreInput([], undefined)).toEqual({});
    // The stick walks like the keys do.
    expect(exploreInput([], hex(3, 0), { x: 0, y: -1 })).toEqual({ move: AWAY, goTo: null });
    expect(exploreInput(["KeyW", "KeyS"], undefined)).toEqual({});
  });

  it("a tap on a wall means the wall in front of that ground, hidden way or not", () => {
    // Floor for r of 0 and more, a wall behind it.
    const walkable = (h: Hex) => h.r >= 0;
    const explored = new Set(["0,0", "-1,0", "1,0"]);
    const spot = (h: Hex) => hexToPixel(h, WORLD_HEX);
    expect(wallTapped(explored, walkable, spot(hex(1, -1)))).toEqual(hex(1, -1));
    expect(wallTapped(explored, walkable, spot(hex(2, -2)))).toEqual(hex(1, -1));
    // Too far behind it, or nobody has been there.
    expect(wallTapped(explored, walkable, spot(hex(5, -5)))).toBeNull();
    expect(wallTapped(new Set(), walkable, spot(hex(1, -1)))).toBeNull();
  });

  it("Space held, or the button, sprints whichever way one goes; alone it goes nowhere", () => {
    expect(exploreInput(["KeyW", "Space"], undefined)).toEqual({
      move: AWAY,
      goTo: null,
      sprint: true,
    });
    expect(exploreInput(["Space"], hex(3, 0))).toEqual({ goTo: hex(3, 0), sprint: true });
    expect(exploreInput([], undefined, { x: 0, y: -1 }, true)).toEqual({
      move: AWAY,
      goTo: null,
      sprint: true,
    });
    expect(exploreInput(["Space"], undefined)).toEqual({ sprint: true });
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
  rescued: true,
  joined: true,
  heldBack: true,
  found: true,
  noticed: true,
  hunch: true,
  puzzleTouched: true,
  trapStepped: true,
  trapSprung: true,
  trapDisarmed: true,
  hurt: true,
  opened: true,
  answered: true,
  revealed: true,
  trapsDead: true,
  fightStarted: true,
  fightJoined: true,
  fight: true,
  fightWon: true,
  escaped: true,
  stoodUp: true,
  injured: true,
  xpGained: true,
  ambient: true,
  lootFound: true,
  craftFound: true,
  propUsed: true,
  supplyUsed: true,
  healed: true,
  rested: true,
  surveyed: true,
  charted: true,
  equipped: true,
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
    { type: "fightStarted", groups: ["g1"], spottedBy: "g1" },
    { type: "fightJoined", group: "g1" },
    { type: "fight", events: [] },
    { type: "fightWon", groups: ["g1"] },
    { type: "escaped", groups: ["g1"], lost: [item] },
    { type: "stoodUp", member: 1, hp: 5 },
    { type: "injured", member: 0, injury },
    { type: "xpGained", member: 0, xp: 48 },
    { type: "ambient", member: 1, prop: "p-plain", action: "kick", line: "Odo kicks a stone." },
    { type: "craftFound", finds: [{ member: 1, materials: { [material]: 2 } }] },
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
    { type: "rescued", room: "r0" },
    { type: "joined", members: [1, 2] },
    { type: "heldBack", room: "r1" },
    { type: "found", kind: content.finds[0]!.id, at: hex(1, 0) },
    { type: "noticed", member: 1, prop: "p-plain" },
    { type: "hunch", member: 1, line: "Odo stops." },
    { type: "puzzleTouched", prop: "p-plain", line: "Its eyes light up.", back: false },
    { type: "trapStepped", prop: "p-plain", trap: content.traps[0]!.id, seconds: 1, radius: 1 },
    { type: "trapSprung", prop: "p-plain", trap: content.traps[0]!.id },
    { type: "trapDisarmed", prop: "p-plain", trap: "any", member: 1, line: "Odo cuts a wire." },
    { type: "hurt", member: 1, amount: 4, hp: 20 },
    { type: "opened", prop: "p-plain", member: 0, line: "The door gives.", rooms: ["r0", "r1"] },
    { type: "answered", prop: "p-plain", event: "any", choice: 0, member: 0, text: "Nothing." },
    { type: "revealed", props: ["p-plain", "p-chest"] },
    { type: "revealed", props: ["p-plain"] },
    { type: "trapsDead" },
    { type: "rested", minutes: 10 },
    { type: "surveyed", room: "r0", rooms: ["r1"] },
    { type: "charted", rooms: ["r1"] },
    { type: "equipped", member: 0, item, replaced: [] },
    { type: "disassembled", item, materials: { [material]: 1 } },
    { type: "runComplete", room: "r2" },
    { type: "runEnded", outcome: "extracted" },
  ];

  it("has a sentence for every event in the contract, but the blows of a fight", () => {
    expect([...new Set(events.map((e) => e.type))].sort()).toEqual(Object.keys(CONTRACT).sort());
    for (const event of events) {
      const text = describeRunEvent(content, state, state, event);
      if (event.type === "fight" || event.type === "heldBack") {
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
    const who = index.encounters.get(ENCOUNTER)?.who ?? "?";
    expect(spottedText(content, state, "g1")).toBe(`Spotted by ${who}!`);
    expect(say({ type: "fightStarted", groups: ["g1"], spottedBy: "g1" })).toBe(
      `Spotted by ${who}! The fight begins.`,
    );
    expect(say({ type: "fightWon", groups: ["g1"] })).toBe(
      `The ${who.replace(/^an? /, "")} is beaten.`,
    );
    expect(say({ type: "escaped", groups: ["g1"], lost: [] })).toMatch(
      /without losing anything from the pack\./,
    );
    expect(say({ type: "xpGained", member: 0, xp: 48 })).toBe(`${leader} gains 48 XP.`);
    expect(
      say({
        type: "ambient",
        member: 1,
        prop: "p-plain",
        action: "kick",
        line: "Odo kicks a stone.",
      }),
    ).toBe("Odo kicks a stone.");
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

  it("calls somebody by their name, without an article", () => {
    const met = (encounter: string): RunState => ({
      ...state,
      groups: state.groups.map((g) => (g.id === "g1" ? { ...g, encounter } : g)),
    });
    const say = (at: RunState, event: RunEvent) => describeRunEvent(content, at, at, event);
    const hask = met("hask");
    expect(spottedText(content, hask, "g1")).toBe("Spotted by Hask!");
    expect(say(hask, { type: "fightJoined", group: "g1" })).toBe("Hask joins the fight.");
    expect(say(hask, { type: "fightWon", groups: ["g1"] })).toBe("Hask is beaten.");
    expect(spottedText(content, met("weaver"), "g1")).toBe("Spotted by the Weaver!");
  });

  it("meets a lone rat, and beats the lone rat", () => {
    const rat = { ...state, groups: state.groups.map((g) => ({ ...g, encounter: "lone-rat" })) };
    expect(spottedText(content, rat, "g1")).toBe("Spotted by a lone rat!");
    expect(describeRunEvent(content, rat, rat, { type: "fightWon", groups: ["g1"] })).toBe(
      "The lone rat is beaten.",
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
    expect(inRoom(state)).toBe(true);
    const leader = state.party[0];
    if (!leader) throw new Error("no leader");
    state.party[0] = { ...leader, pos: hexToWorld(hex(5, 0)) };
    expect(whereText(content, state)).toBe("A corridor");
    expect(inRoom(state)).toBe(false);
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
    // Nobody needs a rest yet.
    expect(propOffers(content, state).map((o) => o.label)).toEqual([`Open the ${chest}`]);
    state.party[1] = { ...state.party[1]!, hp: 1 };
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

  it("offers to survey the room while there is a kit for it, once, and not in a fight", () => {
    const kit = content.supplies.find((s) => s.use.kind === "survey")!.id;
    const with1 = { ...fixture(), supplies: { [kit]: 1 } };
    expect(surveyOffer(content, with1)?.command).toEqual({ type: "useSupply", supply: kit });
    expect(surveyOffer(content, { ...with1, supplies: { [kit]: 0 } })).toBeNull();
    expect(surveyOffer(content, { ...with1, fight: {} as LocalFight })).toBeNull();
    const rooms = Object.fromEntries(
      Object.entries(with1.map.rooms).map(([id, r]) => [id, { ...r, surveyed: true }]),
    );
    expect(surveyOffer(content, { ...with1, map: { ...with1.map, rooms } })).toBeNull();
  });

  /** A thing beside the leader, whose companion has this craft. */
  const beside = (prop: string, craft?: string): RunState => {
    const state = fixture();
    state.map.props = [{ id: "it", prop, hex: hex(1, 0) }];
    state.party = state.party.map((m, i) => {
      const { craft: _, ...build } = m.build;
      return { ...m, hp: 1, build: i === 1 && craft ? { ...build, craft } : build };
    });
    return state;
  };
  const labels = (state: RunState) => propOffers(content, state).map((o) => o.label);
  const tap = (state: RunState) => tapped(content, state, state.map.props[0]!);
  const useIt = { type: "useProp", prop: "it" };

  it("a tap opens a chest, only walks up to a camp, and passes over what is there to be seen", () => {
    expect(tap(beside(CHEST))).toEqual({ command: useIt });
    expect(tap(beside(CAMP))).toEqual({ command: null });
    const used = beside(CHEST);
    used.map.props[0]!.used = true;
    expect(tap(used)).toBeNull();
    for (const prop of content.props.filter((p) => !isGameplay(p))) {
      expect(tap(beside(prop.id)), prop.id).toBeNull();
      expect(labels(beside(prop.id)), prop.id).toEqual([]);
    }
  });

  it("nothing hidden can be used or tapped, so nobody finds it that way", () => {
    for (const prop of content.props.filter((p) => p.hidden)) {
      expect(tap(beside(prop.id)), prop.id).toBeNull();
      expect(labels(beside(prop.id)), prop.id).toEqual([]);
    }
  });

  it("a door for a craft is offered to its companion; without one it can only be tried", () => {
    const prop = content.props.find((p) => p.door?.craft)!;
    expect(labels(beside(prop.id, prop.door!.craft))).toEqual([prop.door!.label]);
    expect(labels(beside(prop.id))).toEqual([`Try the ${prop.name}`]);
    expect(tap(beside(prop.id))).toEqual({ command: useIt });
  });

  it("a trap is taken apart by whoever knows how, and is ground to keep off for everybody else", () => {
    const prop = content.props.find((p) => p.trap)!;
    const { craft } = index.traps.get(prop.trap!)!;
    expect(labels(beside(prop.id, craft))).toEqual([`Take the ${prop.name} apart`]);
    expect(tap(beside(prop.id, craft))).toEqual({ command: useIt });
    expect(labels(beside(prop.id))).toEqual([]);
    expect(tap(beside(prop.id))).toBeNull();
    const late = beside(prop.id, craft);
    late.map.props[0]!.goesOffAt = 1;
    expect(labels(late)).toEqual([]);
  });

  it("an odd encounter is looked at first: nothing happens before the player has chosen", () => {
    const prop = content.props.find((p) => p.event)!;
    const look = { type: "consider", prop: "it" };
    expect(propOffers(content, beside(prop.id))).toMatchObject([
      { label: `Look at the ${prop.name}`, command: look },
    ]);
    expect(tap(beside(prop.id))).toEqual({ command: look });
  });

  it("a door with a puzzle is read, its pieces are touched, and once it is open they rest", () => {
    const look = { type: "consider", prop: "it" };
    for (const { id, door, rule } of content.puzzles) {
      const state = beside(door);
      const run = { puzzle: id, door: "it", pieces: ["a", "b"], solved: false };
      state.puzzles = [{ ...run, answer: [1, 0], at: rule.kind === "dials" ? [0, 0] : [] }];
      expect(propOffers(content, state)).toMatchObject([{ command: look }]);
      expect(tap(state)).toEqual({ command: look });
      const page = puzzlePage(content, state, "it")!;
      expect(page.text).not.toMatch(/[{}]/);
      expect(page.answers?.length).toBe(rule.kind === "dials" ? 2 : undefined);
      const piece =
        rule.kind === "dials"
          ? rule.clue
          : rule.kind === "order"
            ? rule.pieces[0]!.prop
            : rule.piece.prop;
      const by = beside(piece);
      by.puzzles = [{ ...run, door: "door", pieces: ["it"], answer: [0], at: [] }];
      expect(tap(by)).toEqual({ command: useIt });
      expect(labels(by)).toHaveLength(1);
      expect(labels(by)[0]).not.toMatch(/[{}]/);
      by.puzzles[0]!.solved = true;
      expect(tap(by)).toBeNull();
      expect(labels(by)).toEqual([]);
    }
  });

  it("a tap on ground that something stands on walks up to it, for nobody can stand there", () => {
    for (const { id, blocksMove, hidden } of content.props) {
      const state = fixture();
      const placed = { id: "it", prop: id, hex: hex(1, 0) };
      state.map.props = [placed];
      expect(inTheWay(content, state, hex(1, 0)), id).toBe(blocksMove && !hidden ? placed : null);
      expect(inTheWay(content, state, hex(2, 0)), id).toBeNull();
    }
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

  it("steps through stepRun, logs the step's events and leaves out the blows of a fight", () => {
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

describe("a fight in place", () => {
  const TICK = content.combat.tickSeconds;

  /** The run with a fight going on round the leader: the fixture's party against the first encounter. */
  function fighting(): RunState & { fight: LocalFight } {
    const state = fixture();
    const party = state.party.map((m) => m.build);
    const combat = createCombat(
      content,
      encounterSetup(content, { encounter: ENCOUNTER, party, seed: 1 }),
    );
    const units: LocalFight["units"] = {};
    let member = 0;
    for (const unit of Object.values(combat.units))
      units[unit.id] = unit.team === "players" ? { member: member++ } : { group: "g1", monster: 0 };
    return {
      ...state,
      groups: state.groups.map((g) => ({ ...g, state: "fighting" })),
      fight: { combat, units, groups: ["g1"], unseenFor: 0, awayFor: 0 },
    };
  }

  it("hides the monsters on hexes out of the party's sight, never the party", () => {
    const state = fighting();
    const placeOf = (id: string) => hexKey(worldToHex(state.fight.combat.bodies[id]!.pos));
    const monsters = Object.entries(state.fight.units).flatMap(([id, who]) =>
      "group" in who ? [id] : [],
    );
    const seen = placeOf(monsters[0]!);
    const hidden = hiddenUnits(state, new Set([seen]), new Set());
    expect([...hidden].sort()).toEqual(monsters.filter((id) => placeOf(id) !== seen).sort());
    expect(hiddenUnits(state, new Set(monsters.map(placeOf)), new Set()).size).toBe(0);
  });

  it("a monster killed in the fight stays where the party has been, a standing one hides", () => {
    const state = fighting();
    const { units, combat } = state.fight as LocalFight;
    const monsters = Object.entries(units).flatMap(([id, who]) => ("group" in who ? [id] : []));
    const been = new Set(monsters.map((id) => hexKey(worldToHex(combat.bodies[id]!.pos))));
    expect(hiddenUnits(state, new Set(), been).size).toBe(monsters.length);
    for (const id of monsters) combat.units[id]!.downed = true;
    expect(hiddenUnits(state, new Set(), been).size).toBe(0);
    expect(hiddenUnits(state, new Set(), new Set()).size).toBe(monsters.length);
  });

  it("each tick of the fight is a step of the run, with what the player does", () => {
    const seen: RunInput[] = [];
    const refused: CombatEvent = {
      type: "refused",
      unit: "p1",
      skill: "charge",
      reason: "Not yet.",
    };
    const session = createRunSession(
      content,
      fighting(),
      fakeCore({
        stepRun: (_c, run, input) => {
          seen.push(input);
          const fight = run.fight as LocalFight;
          const combat = { ...fight.combat, time: fight.combat.time + TICK };
          return {
            state: { ...run, fight: { ...fight, combat } },
            events: [{ type: "fight", events: [refused] }],
          };
        },
      }),
    );
    const fight = startFight(content, runFight(session));
    expect(fight.advance(TICK, { move: { x: 1, y: 0 } })).toEqual([refused]);
    expect(seen).toEqual([{ fight: { move: { x: 1, y: 0 } } }]);
    expect(fight.state.time).toBeCloseTo(TICK);
    fight.paused = true;
    fight.advance(TICK, {});
    expect(seen).toHaveLength(1);
  });

  it("stays as it last was once the run's fight is over", () => {
    const session = createRunSession(
      content,
      fighting(),
      fakeCore({
        stepRun: (_c, run) => ({
          state: { ...run, fight: null },
          events: [{ type: "fightWon", groups: ["g1"] }],
        }),
      }),
    );
    const fight = startFight(content, runFight(session));
    const before = fight.state;
    fight.advance(TICK, {});
    expect(session.state.fight).toBeNull();
    expect(fight.over).toBe(true);
    expect(fight.state).toBe(before);
    expect(fight.advance(TICK, {})).toEqual([]);
    expect(() => runFight(session)).toThrow();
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
      towardsNext: { xp: 5, of: 130 },
      levelsGained: (levels[i] ?? m.build.level) - m.build.level,
      level: levels[i] ?? m.build.level,
      injuries: [],
    })),
    roomsVisited: 2,
    finds: [],
    secrets: { found: 0, of: 0 },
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
    const presets = new Set(readyBuilds(content).map((p) => p.id));
    const kept = slots.flatMap((s) => (s.kind === "custom" ? [s.build] : []));
    expect(kept.map((b) => b.name)).toEqual(state.party.map((m) => m.build.name));
    expect(kept.every((b) => !presets.has(b.id))).toBe(true);
    expect(library.list()).toEqual(kept);
  });

  it("titles the end of the run by its outcome", () => {
    for (const { id, endings, newcomers } of content.territories) {
      const said = (outcome: "extracted" | "wiped", complete: boolean) =>
        runEndTitle(content, id, { outcome, complete });
      expect(said("extracted", true)).toBe(endings.won);
      expect(said("extracted", false)).toBe(endings.left);
      if (newcomers) continue;
      expect(said("wiped", false)).toBe(endings.lost);
      expect(said("wiped", true)).toBe(endings.lostLate);
    }
  });

  it("tells the gear somebody put on during the run from what they brought", () => {
    const state = fixture();
    const [me, friend] = state.party.map((m) => m.build);
    if (!me || !friend) throw new Error("no party");
    const [a, b] = content.items.map(({ id }) => ({ item: id, rarity: "common", affixes: [] }));
    const before = [{ ...me, equipment: [a!] }];
    const after = [
      { ...me, equipment: [a!, b!] },
      // Joined on the way: their gear is no find.
      { ...friend, equipment: [a!] },
    ];
    expect(newGear(before, after)).toEqual([{ item: b, who: me.name }]);
  });

  it("says after a run who has points to spend, and where the door leads now", () => {
    const state = fixture();
    const names = state.party.map((m) => m.build.name);
    const same = nextSteps(summaryOf(state, []));
    expect(same).toEqual([]);
    const up = nextSteps(summaryOf(state, [state.party[0]!.build.level + 1]), "Market cellars");
    expect(up[0]).toContain(names[0]);
    expect(up[0]).not.toContain(names[1]);
    expect(up[1]).toContain("Market cellars");
  });

  it("shows the rarest finds of a run first, and the rest in the order they were found", () => {
    const rarities = content.rarities.toSorted((a, b) => a.affixCount - b.affixCount);
    const plain = rarities[0]!.id;
    const rare = rarities.at(-1)!.id;
    const [a, b, c] = content.items;
    const found = [
      { item: a!.id, rarity: plain, affixes: [] },
      { item: b!.id, rarity: plain, affixes: [] },
      { item: c!.id, rarity: rare, affixes: [] },
    ];
    expect(bestFirst(content, found).map((one) => one.item)).toEqual([c!.id, a!.id, b!.id]);
  });
});
