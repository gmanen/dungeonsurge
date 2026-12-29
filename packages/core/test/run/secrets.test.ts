import { indexContent } from "@dungeonsurge/content";
import { describe, expect, it, vi } from "vitest";
import { hex, hexDistance, hexKey, type Hex } from "../../src/hex.ts";
import { hexToWorld } from "../../src/space.ts";
import { applyRunCommand } from "../../src/run/commands.ts";
import { memberMaxHp, shareOf } from "../../src/run/party.ts";
import { dialsOf, riddle } from "../../src/run/puzzles.ts";
import { runSummary } from "../../src/run/summary.ts";
import type { RunCommand, RunEvent, RunState } from "../../src/run/types.ts";
import {
  asciiMap,
  content,
  deepFreeze,
  hexOf,
  placed,
  play,
  runOn,
  starterParty,
} from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const index = indexContent(content);
const wall = content.territories.find((t) => t.secrets)!.secrets!.hidden.doors[0]!.door;
const crafts = new Set(starterParty().flatMap((b) => b.craft ?? []));
/** The door that nobody notices, whatever their craft. */
const wellHidden = content.props.find(
  (p) => p.hidden && p.blocksSight && !index.hiding.get(p.hidden.level)!.eye,
)!.id;
/** A door that a companion of the party may notice. */
const wallFor = content.props.find(
  (p) => p.hidden && p.blocksSight && crafts.has(p.hidden.eye ?? ""),
)!.id;
const crack = index.props.get(wall)!.hidden!.becomes;
const doorFor = (theirs: boolean) =>
  content.props.find((p) => p.door?.craft && crafts.has(p.door.craft) === theirs)!;
const trapFor = (theirs: boolean) => content.traps.find((t) => crafts.has(t.craft) === theirs)!;
const seenAs = (trap: { prop: string }) => index.props.get(trap.prop)!.hidden!.becomes;

/** A long hall with `T` in its floor and `E` by its wall; behind `D`, up in the wall, a small room with a chest. */
const made = (props: Record<string, string>) => {
  const m = asciiMap(
    [
      "####################",
      "#######..X.#########",
      "#######.v..#########",
      "########.###########",
      "########D###########",
      "#..................#",
      "#.@......h...T.....#",
      "#...............E..#",
      "#.................g#",
      "####################",
    ],
    {
      rooms: [
        { id: "hall", template: "quiet-hall", at: "h", radius: 30 },
        { id: "vault", template: "hidden-cache", at: "v", radius: 2 },
      ],
      props: { X: "chest", ...props },
      groups: props.E
        ? [{ id: "waiting", room: "hall", monsters: [{ monster: "giant-rat", at: "g" }] }]
        : [],
      end: "hall",
    },
  );
  const behind = new Set(m.map.floor.filter((k) => Number(k.split(",")[1]) <= 4));
  const { hall, vault } = m.map.rooms;
  vault!.hexes = [...behind].filter((k) => Number(k.split(",")[1]) <= 2);
  hall!.hexes = m.map.floor.filter((k) => !behind.has(k));
  if (props.D) vault!.behind = { door: propOf(m.map, props.D), from: "hall" };
  if (props.E)
    m.groups.forEach((g) => {
      g.state = "hidden";
      g.event = propOf(m.map, props.E!);
    });
  return m;
};
const propOf = (map: RunState["map"], prop: string) => map.props.find((p) => p.prop === prop)!.id;
const nowAt = (s: RunState, id: string) => s.map.props.find((p) => p.id === id)!.prop;
const of = <T extends RunEvent["type"]>(events: readonly RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);
const apply = (state: RunState, command: RunCommand) => {
  const result = applyRunCommand(content, deepFreeze(state), command);
  if (!result.ok) throw new Error(`refused: ${result.error}`);
  return result;
};
const refusal = (state: RunState, command: RunCommand): string => {
  const result = applyRunCommand(content, state, command);
  if (result.ok) throw new Error("not refused");
  return result.error;
};
/** Everybody stands on `at`, the leader first. */
const all = (state: RunState, at: Hex): RunState =>
  state.party.reduce((s, _, i) => placed(s, i, at), state);
const puzzleOfKind = <K extends "order" | "lights" | "dials">(kind: K) => {
  const { rule, ...puzzle } = content.puzzles.find((p) => p.rule.kind === kind)!;
  return { ...puzzle, ...(rule as Extract<typeof rule, { kind: K }>) };
};
const alone = (m: ReturnType<typeof made>) => runOn(m, { party: starterParty().slice(0, 1) });

describe("a hidden way", () => {
  it("may be noticed by a companion of the right craft who stays near it, and that is a find", () => {
    const m = made({ D: wallFor });
    const door = m.at("D");
    const start = all(runOn(m), hex(door.q - 1, door.r + 1));
    const { state, events } = play(start, 60);
    const becomes = index.props.get(wallFor)!.hidden!.becomes;
    expect(nowAt(state, propOf(m.map, wallFor))).toBe(becomes);
    const [noticed, ...more] = of(events, "noticed");
    expect(more).toEqual([]);
    expect(state.party[noticed!.member]!.build.craft).toBe(index.props.get(wallFor)!.hidden!.eye);
    expect(of(events, "found").map((e) => e.kind)).toContain(index.props.get(becomes)!.find);
  });

  it("is not noticed, nor felt, by whoever sprints past it, however often", () => {
    // A trap, which anybody may see.
    const m = made({ D: content.traps[0]!.prop });
    const door = m.at("D");
    const start = all(runOn(m), hex(door.q - 1, door.r + 1));
    const toAndFro = (sprint: boolean) =>
      play(start, 60, (s) => ({ move: { x: Math.floor(s.time) % 2 ? -1 : 1, y: 0 }, sprint }));
    expect(of(toAndFro(false).events, "noticed")).toHaveLength(1);
    const { events } = toAndFro(true);
    expect(of(events, "noticed")).toEqual([]);
    expect(of(events, "hunch")).toEqual([]);
  });

  it("is seen sooner by somebody with a keen eye", () => {
    const m = made({ D: content.traps[0]!.prop });
    const door = m.at("D");
    const [leader] = starterParty();
    const seconds = (level: number): number => {
      const sharp = { ...leader!, skills: { ...leader!.skills, "keen-eye": level } };
      let sum = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const start = runOn(m, { party: [sharp], seed });
        const { state } = play(
          all(start, hex(door.q - 1, door.r + 1)),
          60,
          {},
          {
            until: (_, events) => events.some((e) => e.type === "noticed"),
          },
        );
        sum += state.time - start.time;
      }
      return sum;
    };
    expect(seconds(3)).toBeLessThan(seconds(0) * 0.6);
  });

  it("is not noticed from far away, however long the party waits", () => {
    const { state, events } = play(alone(made({ D: wall })), 30);
    expect(of(events, "noticed")).toEqual([]);
    expect(state.map.props.some((p) => p.prop === wall)).toBe(true);
  });

  it("offers nothing and gives nothing away until then", () => {
    const m = made({ D: wall });
    const door = m.at("D");
    const state = all(alone(m), hex(door.q - 1, door.r + 1));
    expect(refusal(state, { type: "useProp", prop: propOf(m.map, wall) })).toBe(
      "There is nothing to do with the wall.",
    );
    expect(runSummary(content, state).roomsTotal).toBe(1);
  });

  const sign = index.props.get(wellHidden)!.hidden!.signs.props[0]!.prop;

  it("makes a companion stop, once, at what gives it away, and wonder, without a word of what or where", () => {
    const m = made({ D: wellHidden, T: sign });
    const door = m.at("D");
    // One of the signs lies right in front of it.
    const lies = hex(door.q, door.r + 1);
    m.map.props = m.map.props.map((p) => (p.prop === sign ? { ...p, hex: lies } : p));
    const { state, events } = play(all(runOn(m), hex(door.q - 1, door.r + 1)), 120);
    expect(of(events, "noticed")).toEqual([]);
    const [hunch, ...more] = of(events, "hunch");
    expect(more).toEqual([]);
    expect(hunch!.member).toBeGreaterThan(0);
    expect(hunch!.line).toContain(state.party[hunch!.member]!.build.name);
    expect(Object.keys(hunch!).sort()).toEqual(["line", "member", "type"]);
    expect(state.map.props.some((p) => p.prop === wellHidden)).toBe(true);
  });

  it("leaves the player's own character without a word: that is for the player to think", () => {
    const m = made({ D: wellHidden });
    const door = m.at("D");
    const { events } = play(all(alone(m), hex(door.q - 1, door.r + 1)), 60);
    expect(of(events, "hunch")).toEqual([]);
  });

  /** The leader in front of the door, and the way from there to it. */
  const before = (door: string) => {
    const m = made({ D: door });
    const at = m.at("D");
    const from = hex(at.q, at.r + 1);
    const [a, b] = [hexToWorld(from), hexToWorld(at)];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    return {
      m,
      at,
      id: propOf(m.map, door),
      start: placed(alone(m), 0, from),
      to: { x: (b.x - a.x) / long, y: (b.y - a.y) / long },
    };
  };

  it("is found by walking straight against it for a moment, however well it is hidden", () => {
    const { seconds } = content.rules.run.explore.lean;
    for (const door of content.props.filter((p) => p.hidden && p.blocksSight)) {
      const { start, to, id } = before(door.id);
      const bumped = play(start, seconds / 2, { move: to });
      expect(nowAt(bumped.state, id), door.id).toBe(door.id);
      const { state, events } = play(start, seconds + 0.3, { move: to });
      expect(nowAt(state, id), door.id).toBe(door.hidden!.becomes);
      expect(of(events, "noticed"), door.id).toEqual([{ type: "noticed", member: 0, prop: id }]);
      expect(state.leaning).toBe(null);
    }
  });

  it("is not found by walking past it along the wall", () => {
    const { m, at, id } = before(wellHidden);
    const start = placed(alone(m), 0, hex(at.q - 3, at.r + 1));
    const { state } = play(start, 4, { move: { x: 1, y: 0 } });
    expect(hexOf(state, 0).q).toBeGreaterThan(at.q);
    expect(nowAt(state, id)).toBe(wellHidden);
  });

  it("is found by whoever is sent up to that very wall, and by nobody sent somewhere near it", () => {
    const { m, at, id } = before(wellHidden);
    const start = alone(m);
    expect(nowAt(play(start, 8, { goTo: hex(at.q, at.r + 1) }).state, id)).toBe(wellHidden);
    const sent = play(start, 8, (s) => (s.time === start.time ? { goTo: at } : {}));
    expect(nowAt(sent.state, id)).toBe(index.props.get(wellHidden)!.hidden!.becomes);
  });

  it("is found by a tap on the wall right beside it too: fingers are wide", () => {
    const { m, at, id } = before(wellHidden);
    for (const [beside, found] of [
      [hex(at.q - 1, at.r), true],
      [hex(at.q + 1, at.r), true],
      [hex(at.q + 4, at.r), false],
    ] as const) {
      const sent = play(alone(m), 8, (s) => (s.time === 0 ? { goTo: beside } : {}));
      expect(nowAt(sent.state, id) !== wellHidden, hexKey(beside)).toBe(found);
    }
  });

  it("can't be walked through before it is opened", () => {
    const { m, start, to } = before(wellHidden);
    const { state } = play(start, 6, { move: to });
    expect(hexOf(state, 0).r).toBeGreaterThan(m.at("D").r);
  });

  it("counts among what the party found of what there was", () => {
    const m = made({ D: wellHidden, T: content.traps[0]!.prop });
    const start = all(alone(m), hex(m.at("D").q, m.at("D").r + 1));
    expect(runSummary(content, start).secrets).toEqual({ found: 0, of: 2 });
    const kit = content.supplies.find((s) => s.use.kind === "survey")!.id;
    const leant = play(start, 2, { move: before(wellHidden).to });
    expect(runSummary(content, leant.state).secrets).toEqual({ found: 1, of: 2 });
    const surveyed = apply(
      { ...leant.state, supplies: { [kit]: 1 } },
      { type: "useSupply", supply: kit },
    );
    expect(runSummary(content, surveyed.state).secrets).toEqual({ found: 2, of: 2 });
  });

  it("shows on a survey of the room it starts from", () => {
    const kit = content.supplies.find((s) => s.use.kind === "survey")!.id;
    const start = { ...alone(made({ D: wall })), supplies: { [kit]: 1 } };
    const { state, events } = apply(start, { type: "useSupply", supply: kit });
    expect(of(events, "revealed")).toHaveLength(1);
    expect(state.map.props.some((p) => p.prop === crack)).toBe(true);
    expect(state.map.rooms.vault!.seen).toBe(false);
  });

  it("once opened leads to its room, which counts from the first visit", () => {
    const m = made({ D: crack });
    const door = m.at("D");
    const start = all(alone(m), hex(door.q - 1, door.r + 1));
    const opened = apply(start, { type: "useProp", prop: propOf(m.map, crack) });
    expect(of(opened.events, "opened")[0]).toMatchObject({ member: 0, rooms: ["hall", "vault"] });
    expect(opened.state.map.rooms.vault!.links).toEqual(["hall"]);
    expect(opened.state.map.rooms.hall!.links).toEqual(["vault"]);
    const { state, events } = play(opened.state, 8, { goTo: m.at("v") });
    expect(of(events, "roomEntered").map((e) => e.room)).toContain("vault");
    expect(runSummary(content, state).roomsTotal).toBe(2);
  });
});

describe("a door for one craft", () => {
  const beside = (door: string, party = starterParty()) => {
    const m = made({ D: door });
    const at = m.at("D");
    return {
      state: all(runOn(m, { party }), hex(at.q - 1, at.r + 1)),
      command: { type: "useProp", prop: propOf(m.map, door) } as const,
    };
  };

  it("opens for a companion of that craft, whose work it is", () => {
    const door = doorFor(true);
    const { state, command } = beside(door.id);
    const { events, ...after } = apply(state, command);
    const [opened] = of(events, "opened");
    expect(state.party[opened!.member]!.build.craft).toBe(door.door!.craft);
    expect(opened!.line).toContain(state.party[opened!.member]!.build.name);
    expect(nowAt(after.state, command.prop)).toBe(door.door!.opens);
  });

  it("stays shut for everybody else, and says who it takes", () => {
    const door = doorFor(false);
    const { state, command } = beside(door.id);
    const craft = index.crafts.get(door.door!.craft!)!.name.toLowerCase();
    expect(refusal(state, command)).toBe(
      `Only a ${craft} gets this open, and there is none in the party.`,
    );
  });

  it("stays shut while the one who could open it is down", () => {
    const door = doorFor(true);
    const { state, command } = beside(door.id);
    const down = {
      ...state,
      party: state.party.map((m) =>
        m.build.craft === door.door!.craft ? { ...m, downed: true } : m,
      ),
    };
    expect(refusal(down, command)).toMatch(/^Only an? /);
  });

  it("is found as soon as it is seen", () => {
    const door = doorFor(false);
    const m = made({ D: door.id });
    const at = m.at("D");
    const { state } = play(alone(m), 6, { goTo: hex(at.q - 1, at.r + 1) });
    expect(state.finds).toContainEqual({ kind: door.find, at });
  });
});

describe("a trap", () => {
  const trap = trapFor(true);
  const walkOver = (state: RunState, at: Hex) =>
    play(placed(state, 0, hex(at.q - 1, at.r)), 5, (s) =>
      hexOf(s, 0).q < at.q ? { move: { x: 1, y: 0 } } : {},
    );

  it("goes off a moment after the leader steps on it, and hurts whoever is still close", () => {
    const m = made({ T: trap.prop });
    const start = alone(m);
    const { state, events } = walkOver(start, m.at("T"));
    expect(of(events, "trapStepped")).toHaveLength(1);
    expect(of(events, "trapSprung")).toHaveLength(1);
    const max = memberMaxHp(content, start.party[0]!.build);
    expect(of(events, "hurt")).toEqual([
      { type: "hurt", member: 0, amount: shareOf(max, trap.harm), hp: state.party[0]!.hp },
    ]);
    expect(nowAt(state, propOf(m.map, trap.prop))).toBe(trap.leaves.sprung);
    expect(state.finds.map((f) => f.kind)).toContain(index.props.get(seenAs(trap))!.find);
  });

  it("misses a leader who walks on in time", () => {
    for (const t of content.traps) {
      const m = made({ T: t.prop });
      const at = m.at("T");
      const start = placed(alone(m), 0, hex(at.q - 1, at.r));
      const { events } = play(start, 4, { move: { x: 1, y: 0 } });
      expect(of(events, "trapSprung"), t.id).toHaveLength(1);
      expect(of(events, "hurt"), t.id).toEqual([]);
    }
  });

  it("sends companions running before it goes off", () => {
    for (const t of content.traps) {
      const m = made({ T: t.prop });
      const at = m.at("T");
      let start = runOn(m);
      for (let i = 1; i < start.party.length; i++) start = placed(start, i, hex(at.q - 1, at.r));
      const { events } = walkOver(start, at);
      expect(of(events, "trapSprung"), t.id).toHaveLength(1);
      expect(
        of(events, "hurt").filter((e) => e.member > 0),
        t.id,
      ).toEqual([]);
    }
  });

  it("never fells anybody", () => {
    const m = made({ T: trap.prop });
    const start = alone(m);
    start.party[0] = { ...start.party[0]!, hp: 2 };
    const { state } = walkOver(start, m.at("T"));
    expect(state.party[0]).toMatchObject({ hp: 1, downed: false });
  });

  it("is walked around once it is known, by the leader and by companions", () => {
    const m = made({ T: seenAs(trap) });
    const at = m.at("T");
    const { state, events } = play(placed(runOn(m), 0, hex(at.q - 2, at.r)), 8, {
      goTo: hex(at.q + 2, at.r),
    });
    expect(hexKey(hexOf(state, 0))).toBe(hexKey(hex(at.q + 2, at.r)));
    expect(of(events, "trapStepped")).toEqual([]);
  });

  it("is taken apart by a companion of the right craft, for what it is made of", () => {
    const m = made({ T: seenAs(trap) });
    const at = m.at("T");
    const id = propOf(m.map, seenAs(trap));
    const start = placed(runOn(m), 0, hex(at.q - 1, at.r));
    const { state, events } = apply(start, { type: "useProp", prop: id });
    expect(nowAt(state, id)).toBe(trap.leaves.disarmed);
    expect(state.party[of(events, "trapDisarmed")[0]!.member]!.build.craft).toBe(trap.craft);
    expect(of(events, "lootFound")[0]!.source).toBe("trap");
    expect(of(play(state, 3, { goTo: at }).events, "trapStepped")).toEqual([]);
  });

  it("is left alone by everybody else", () => {
    const other = trapFor(false);
    const m = made({ T: seenAs(other) });
    const at = m.at("T");
    const start = placed(runOn(m), 0, hex(at.q - 1, at.r));
    expect(refusal(start, { type: "useProp", prop: propOf(m.map, seenAs(other)) })).toMatch(
      /^Only an? .* could take this apart\. Walk around it\.$/,
    );
  });
});

describe("a trap of its own kind", () => {
  const begun = (t: (typeof content.traps)[number]) => {
    const m = made({ T: t.prop });
    const at = m.at("T");
    // It lies across the hall from upper right to lower left.
    const state = placed(alone(m), 0, hex(at.q - 1, at.r));
    return { at, start: play(state, 1, (s) => (hexOf(s, 0).q < at.q ? { goTo: at } : {})).state };
  };

  it("strikes along a line: a step aside is enough, a step along it is not", () => {
    const t = content.traps.find((x) => x.line)!;
    const { at, start } = begun(t);
    expect(start.map.props.some((p) => p.goesOffAt !== undefined)).toBe(true);
    const hurtAt = (spot: Hex) => of(play(placed(start, 0, spot), 2).events, "hurt").length;
    expect(hurtAt(hex(at.q, at.r + 1))).toBe(1);
    expect(hurtAt(hex(at.q, at.r - 1))).toBe(1);
    expect(hurtAt(hex(at.q + 1, at.r))).toBe(0);
    expect(hurtAt(hex(at.q - 1, at.r))).toBe(0);
  });

  it("leaves a cloud that hurts again and again for as long as it hangs there", () => {
    const t = content.traps.find((x) => x.cloud)!;
    const { at, start } = begun(t);
    const cloud = t.cloud!;
    const stays = play(start, t.delay + cloud.seconds + 2);
    expect(of(stays.events, "hurt").length).toBeGreaterThanOrEqual(cloud.seconds / cloud.every - 1);
    expect(stays.state.clouds).toEqual([]);
    const gone = play(placed(start, 0, hex(at.q - cloud.radius - 1, at.r)), 6);
    expect(of(gone.events, "hurt")).toEqual([]);
  });
});

describe("a door with a puzzle to it", () => {
  /** The door, its pieces in the hall in a row, and how it stands. */
  const set = (
    kind: "order" | "lights" | "dials",
    pieces: string[],
    { answer, at }: { answer: number[]; at: number[] },
  ) => {
    const puzzle = puzzleOfKind(kind);
    const m = made({ D: puzzle.door });
    const spots = pieces.map((prop, i) => ({ id: `piece${i}`, prop, hex: hex(5 + i * 2, 7) }));
    m.map.props.push(...spots);
    const door = propOf(m.map, puzzle.door);
    const state = alone(m);
    state.puzzles = [
      { puzzle: puzzle.id, door, pieces: spots.map((s) => s.id), answer, at, solved: false },
    ];
    /** Walks up to a piece and touches it. */
    const touch = (s: RunState, i: number) =>
      apply(placed(s, 0, hex(spots[i]!.hex.q, 6)), { type: "useProp", prop: spots[i]!.id });
    return { puzzle, m, door, state, spots, touch };
  };

  it("opens once its beasts are woken in the right order, and a wrong one puts them all to sleep", () => {
    const { pieces, door } = puzzleOfKind("order");
    const three = pieces.slice(0, 3);
    const t = set(
      "order",
      three.map((p) => p.prop),
      { answer: [2, 0, 1], at: [] },
    );
    expect(riddle(content, t.state, t.state.puzzles[0]!)).toContain(
      `${three[2]!.hint}, then ${three[0]!.hint}, then ${three[1]!.hint}`,
    );
    const one = t.touch(t.state, 2).state;
    expect(nowAt(one, "piece2")).toBe(three[2]!.lit);
    const wrong = t.touch(one, 1);
    expect(of(wrong.events, "puzzleTouched")[0]!.back).toBe(true);
    expect(nowAt(wrong.state, "piece2")).toBe(three[2]!.prop);
    const last = [2, 0, 1].reduce((s, i) => t.touch(s, i).state, wrong.state);
    expect(nowAt(last, t.door)).toBe(index.props.get(door)!.door!.opens);
    expect(last.map.rooms.vault!.links).toEqual(["hall"]);
  });

  it("keeps how far the party has come when monsters attack, and waits until they are beaten", () => {
    const three = puzzleOfKind("order").pieces.slice(0, 3);
    const t = set(
      "order",
      three.map((p) => p.prop),
      { answer: [2, 0, 1], at: [] },
    );
    const one = t.touch(t.state, 2).state;
    const rat = { monster: "giant-rat", home: hex(12, 7), down: false };
    const visited: RunState = {
      ...one,
      party: runOn(t.m).party.map((m) => ({ ...m, pos: one.party[0]!.pos })),
      groups: [{ id: "rats", room: "hall", encounter: "test", monsters: [rat], state: "asleep" }],
    };
    let s = visited;
    for (let i = 0; i < 40 && !s.fight; i++) s = play(s, 0.25).state;
    expect(s.fight).not.toBeNull();
    expect(refusal(s, { type: "useProp", prop: t.spots[0]!.id })).toMatch(/fight/i);
    for (let i = 0; i < 90 && s.fight; i++) s = play(s, 1).state;
    expect(s.fight).toBeNull();
    expect(s.groups[0]!.monsters[0]!.down).toBe(true);
    expect(s.puzzles[0]!.at).toEqual([2]);
    const last = [0, 1].reduce((state, i) => t.touch(state, i).state, s);
    expect(last.puzzles[0]!.solved).toBe(true);
  });

  it("opens once all its fires burn, each of which stirs its neighbours", () => {
    const { piece, door } = puzzleOfKind("lights");
    const t = set("lights", [piece.prop, piece.prop, piece.lit], { answer: [], at: [0, 0, 1] });
    const first = t.touch(t.state, 1).state;
    expect(first.puzzles[0]!.at).toEqual([1, 1, 0]);
    expect(nowAt(first, "piece2")).toBe(piece.prop);
    const { state, events } = t.touch(t.state, 0);
    expect(of(events, "opened")).toHaveLength(1);
    expect(nowAt(state, t.door)).toBe(index.props.get(door)!.door!.opens);
    expect(refusal(placed(state, 0, hex(5, 6)), { type: "useProp", prop: "piece0" })).toBe(
      "There is nothing more to do here.",
    );
  });

  it("opens once its dials show the signs that are carved near by, which the party remembers", () => {
    const { clue, signs, lines } = puzzleOfKind("dials");
    const t = set("dials", [clue, clue], { answer: [1, 0], at: [0, signs.length - 1] });
    const read = t.touch(t.state, 0);
    expect(of(read.events, "puzzleTouched")[0]!.line).toBe(
      lines.clue.replace("{which}", "first").replace("{sign}", signs[1]!),
    );
    expect(dialsOf(content, read.state, read.state.puzzles[0]!).map((d) => d.carved)).toEqual([
      signs[1],
      null,
    ]);
    const door = t.m.at("D");
    const turn = (s: RunState, dial: number) =>
      apply(placed(s, 0, hex(door.q - 1, door.r + 1)), { type: "turnDial", prop: t.door, dial });
    const half = turn(read.state, 0);
    expect(of(half.events, "opened")).toEqual([]);
    expect(of(turn(half.state, 1).events, "opened")).toHaveLength(1);
    expect(refusal(half.state, { type: "turnDial", prop: t.door, dial: 7 })).toMatch(
      /^There is no such dial|^Walk up to/,
    );
  });

  it("does not open by itself, for anybody", () => {
    const { door } = puzzleOfKind("order");
    const m = made({ D: door });
    const at = m.at("D");
    const state = all(runOn(m), hex(at.q - 1, at.r + 1));
    expect(refusal(state, { type: "useProp", prop: propOf(m.map, door) })).toMatch(
      /^There is nothing to do with the /,
    );
  });
});

describe("an odd encounter", () => {
  const event = (kind: string) =>
    content.events.find((e) =>
      e.choices.some((c) => c.outcomes.every((o) => o.effects.some((x) => x.kind === kind))),
    )!;
  const sureOf = (kind: string) => {
    const e = event(kind);
    return {
      e,
      choice: e.choices.findIndex((c) =>
        c.outcomes.every((o) => o.effects.some((x) => x.kind === kind)),
      ),
    };
  };
  /** The leader beside it, with whatever its choices take. */
  const beside = (prop: string, more: Record<string, string> = {}, seed = 1) => {
    const m = made({ E: prop, ...more });
    const at = m.at("E");
    const state = placed(runOn(m, { seed }), 0, hex(at.q - 1, at.r));
    return {
      m,
      id: propOf(m.map, prop),
      state: { ...state, supplies: Object.fromEntries(content.supplies.map((s) => [s.id, 1])) },
    };
  };

  it("can be answered once, and that is a find", () => {
    const e = content.events[0]!;
    const { state, id } = beside(e.prop);
    const answer = { type: "answer", prop: id, choice: 0 } as const;
    const after = apply(state, answer);
    expect(of(after.events, "answered")).toHaveLength(1);
    expect(after.state.finds.map((f) => f.kind)).toContain(e.find);
    const calm = { ...after.state, fight: null };
    expect(refusal(calm, answer)).toBe("There is nothing more to do here.");
  });

  it("asks to be walked up to, and offers only what it offers", () => {
    const e = content.events[0]!;
    const { state, m, id } = beside(e.prop);
    const far = placed(state, 0, m.at("@"));
    expect(refusal(far, { type: "answer", prop: id, choice: 0 })).toMatch(/^Walk up to the /);
    expect(refusal(state, { type: "answer", prop: id, choice: 9 })).toBe(
      "That is not something the party can do here.",
    );
  });

  it("uses up the supply a choice takes, and is refused without it", () => {
    const e = content.events.find((x) => x.choices.some((c) => c.needs && "supply" in c.needs))!;
    const choice = e.choices.findIndex((c) => c.needs && "supply" in c.needs);
    const { supply } = e.choices[choice]!.needs as { supply: string };
    const { state, id } = beside(e.prop);
    const after = apply(state, { type: "answer", prop: id, choice });
    expect(after.state.supplies[supply]).toBe(0);
    expect(refusal({ ...state, supplies: {} }, { type: "answer", prop: id, choice })).toBe(
      `The party has no ${index.supplies.get(supply)!.name} left.`,
    );
  });

  it("may show everything hidden in the dungeon", () => {
    const { e, choice } = sureOf("reveal");
    const { state, id } = beside(e.prop, { D: wall, T: trapFor(true).prop });
    const after = apply(state, { type: "answer", prop: id, choice });
    expect(of(after.events, "revealed")[0]!.props).toHaveLength(2);
    expect(after.state.map.props.some((p) => index.props.get(p.prop)?.hidden)).toBe(false);
  });

  it("may put an end to every trap", () => {
    const { e, choice } = sureOf("disarm");
    const { state, id, m } = beside(e.prop, { T: trapFor(false).prop });
    const after = apply(state, { type: "answer", prop: id, choice });
    expect(nowAt(after.state, propOf(m.map, trapFor(false).prop))).toBe(
      trapFor(false).leaves.disarmed,
    );
  });

  it("may turn out to be an ambush, by monsters that nobody saw and that saw nobody until then", () => {
    const e = content.events.find((x) =>
      x.choices.some((c) => c.outcomes.some((o) => o.effects.some((y) => y.kind === "ambush"))),
    )!;
    const choice = e.choices.findIndex((c) =>
      c.outcomes.some((o) => o.effects.some((y) => y.kind === "ambush")),
    );
    let fights = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const { state, id } = beside(e.prop, {}, seed);
      expect(of(play(state, 2).events, "fightStarted")).toEqual([]);
      const after = apply(state, { type: "answer", prop: id, choice });
      if (!after.state.fight) {
        expect(after.state.groups[0]!.state).toBe("hidden");
        continue;
      }
      fights++;
      expect(after.state.fight.groups).toEqual(["waiting"]);
      expect(after.state.groups[0]!.state).toBe("fighting");
      expect(
        hexDistance(hexOf(after.state, 0), after.state.groups[0]!.monsters[0]!.home),
      ).toBeLessThan(5);
    }
    expect(fights).toBeGreaterThan(0);
    expect(fights).toBeLessThan(24);
  });
});
