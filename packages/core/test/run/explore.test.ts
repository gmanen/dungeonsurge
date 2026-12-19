import { indexContent } from "@dungeonsurge/content";
import { describe, expect, it, vi } from "vitest";
import { hexToWorld, worldToHex } from "../../src/action/space.ts";
import { hexKey } from "../../src/hex.ts";
import { walkGrid, walkSteps } from "../../src/run/paths.ts";
import { stepRun } from "../../src/run/step.ts";
import { asciiMap, content, hexOf, placed, play, runOn } from "./helpers.ts";

vi.mock("../../src/run/geometry.ts", () => import("./fake-map.ts"));

const explore = content.rules.run.explore;

/** A corridor three hexes tall, from the start westwards to a wall in the east; a table in the middle row further on. */
const corridor = () =>
  asciiMap(
    [
      "################",
      "#..............#",
      "#.@.........T..#",
      "#..............#",
      "################",
    ],
    { rooms: [{ id: "hall", template: "quiet-hall", at: "@", radius: 1 }], props: { T: "table" } },
  );

describe("walking", () => {
  it("the leader walks the way the keys say, and stops at the wall", () => {
    const made = corridor();
    let s = runOn(made, {
      party: runOn(made)
        .party.slice(0, 1)
        .map((m) => m.build),
    });
    s = play(s, 30, { move: { x: 0, y: -1 } }).state;
    const h = hexOf(s, 0);
    expect(made.map.floor).toContain(hexKey(h));
    expect(h.r).toBe(1);
  });

  it("nobody walks through a blocking prop: the leader stops in front of the table", () => {
    const made = corridor();
    const table = made.at("T");
    let s = runOn(made, {
      party: runOn(made)
        .party.slice(0, 1)
        .map((m) => m.build),
    });
    // Walk straight east along the table's row: blocked by it, the leader slides no further.
    s = placed(s, 0, { q: table.q - 3, r: table.r });
    const ys: number[] = [];
    s = play(s, 10, (st) => {
      ys.push(st.party[0]!.pos.y);
      return { move: { x: 1, y: 0 } };
    }).state;
    const h = hexOf(s, 0);
    expect(hexKey(h)).not.toBe(hexKey(table));
    expect(h.q).toBeLessThan(table.q);
    expect(new Set(ys).size).toBe(1);
  });

  it("walks at the leader's own pace: its movement, as in a fight", () => {
    const made = corridor();
    let s = runOn(made, {
      party: runOn(made)
        .party.slice(0, 1)
        .map((m) => m.build),
    });
    s = placed(s, 0, { q: 1, r: 1 });
    const from = s.party[0]!.pos;
    s = play(s, 2, { move: { x: 1, y: 0 } }).state;
    const walked = s.party[0]!.pos.x - from.x;
    expect(walked).toBeGreaterThan(0.5);
    expect(walked).toBeLessThan(4);
  });

  it("a click walks the leader there along the shortest way, round walls", () => {
    const made = asciiMap(
      ["###########", "#@...#...g#", "#....#....#", "#....#....#", "#.........#", "###########"],
      { rooms: [{ id: "a", template: "quiet-hall", at: "@", radius: 1 }] },
    );
    let s = runOn(made);
    s = stepRun(content, s, { goTo: made.at("g") }).state;
    expect(s.goal).toEqual(made.at("g"));
    s = play(s, 40, {}).state;
    expect(hexOf(s, 0)).toEqual(made.at("g"));
    expect(s.goal).toBeNull();
  });

  it("companions keep up with the leader, within the follow distance once it stops", () => {
    const made = asciiMap(
      [
        "##############",
        "#@...........#",
        "#...########.#",
        "#...#......#.#",
        "#...#.g....#.#",
        "#...#......#.#",
        "#...###.####.#",
        "#............#",
        "##############",
      ],
      { rooms: [{ id: "a", template: "quiet-hall", at: "@", radius: 1 }] },
    );
    const grid = walkGrid(content, made.map);
    let s = stepRun(content, runOn(made), { goTo: made.at("g") }).state;
    let worst = 0;
    for (let t = 0; t < 60 && s.goal; t += 0.5) {
      s = play(s, 0.5).state;
      for (let i = 1; i < s.party.length; i++) {
        worst = Math.max(worst, walkSteps(grid, hexOf(s, i), hexOf(s, 0)));
      }
    }
    expect(hexOf(s, 0)).toEqual(made.at("g"));
    expect(worst).toBeLessThanOrEqual(explore.followDistance + 2);
    s = play(s, 3).state;
    for (let i = 1; i < s.party.length; i++) {
      expect(walkSteps(grid, hexOf(s, i), hexOf(s, 0))).toBeLessThanOrEqual(explore.followDistance);
      expect(made.map.floor).toContain(hexKey(hexOf(s, i)));
    }
  });

  it("the run clock runs at minutesPerSecond while exploring", () => {
    const s = play(runOn(corridor()), 4).state;
    expect(s.time).toBeCloseTo(4);
    expect(s.minutes).toBeCloseTo(4 * explore.minutesPerSecond);
  });

  it("a paused run changes nothing until it goes on", () => {
    let s = runOn(corridor());
    s = stepRun(content, s, { pause: true }).state;
    const paused = play(s, 2, { move: { x: 1, y: 0 } }).state;
    expect(paused).toBe(s);
    const on = stepRun(content, s, { pause: false, move: { x: 1, y: 0 } }).state;
    expect(on.time).toBeGreaterThan(0);
    expect(on.paused).toBe(false);
  });
});

describe("sight and the auto-map", () => {
  const twoRooms = () =>
    asciiMap(
      [
        "##################",
        "#.....#####......#",
        "#..@...........b.#",
        "#.....#####......#",
        "##################",
      ],
      {
        rooms: [
          { id: "start", template: "warren-entrance", at: "@", radius: 2, links: ["far"] },
          { id: "far", template: "quiet-hall", at: "b", radius: 3 },
        ],
      },
    );

  it("the run starts with the entrance seen and visited, and what the party sees on the map", () => {
    const made = twoRooms();
    const s = runOn(made);
    expect(s.map.rooms.start).toMatchObject({ seen: true, visited: true });
    expect(s.explored).toContain(hexKey(made.at("@")));
    expect(s.explored).toEqual([...s.explored].sort());
    // Torches light 3 hexes: the far room, 12 hexes away and unlit, is not seen.
    expect(s.map.rooms.far!.seen).toBe(false);
  });

  it("walking into a room sees it, visits it and says so once", () => {
    const made = twoRooms();
    let s = stepRun(content, runOn(made), { goTo: made.at("b") }).state;
    const { state, events } = play(s, 30);
    s = state;
    expect(s.map.rooms.far).toMatchObject({ seen: true, visited: true });
    expect(events.filter((e) => e.type === "roomEntered")).toEqual([
      { type: "roomEntered", room: "far" },
    ]);
    expect(s.explored.length).toBeGreaterThan(runOn(made).explored.length);
  });

  it("the auto-map keeps what was seen once the party has walked on", () => {
    const made = twoRooms();
    const first = runOn(made).explored;
    let s = stepRun(content, runOn(made), { goTo: made.at("b") }).state;
    s = play(s, 30).state;
    for (const key of first) expect(s.explored).toContain(key);
    expect(worldToHex(hexToWorld(made.at("b")))).toEqual(made.at("b"));
  });
});

describe("companions and props (flavour)", () => {
  // Odo likes books and curios, Dorn stones and crates, Finch shiny things and curios.
  const library = () =>
    asciiMap(["###########", "#.........#", "#..B.@.C..#", "#.........#", "###########"], {
      rooms: [{ id: "lib", template: "old-library", at: "@", radius: 4 }],
      props: { B: "bookcase", C: "crate" },
    });

  /** Brakk with Dorn (stones, containers) and Odo (books, curios). */
  const dornAndOdo = () => {
    const index = indexContent(content);
    return ["warrior-sword-and-board", "shieldbearer-recruit", "chaplain-recruit"].map((id) =>
      index.presets.get(id)!,
    );
  };

  it("each companion toys only with props of its own interests, in a line of those interests", () => {
    const made = library();
    const { events } = play(runOn(made, { party: dornAndOdo() }), 60);
    const ambient = events.flatMap((e) => (e.type === "ambient" ? [e] : []));
    const lines = Object.fromEntries(content.interests.map((i) => [i.id, i.lines]));
    const said = (member: number) => ambient.filter((e) => e.member === member);
    const fits = (line: string, name: string, prop: string, interest: string) =>
      lines[interest]!.some((l) => l.replace("{name}", name).replace("{prop}", prop) === line);

    // Odo (2): the bookcase only.
    expect(said(2).length).toBeGreaterThan(0);
    for (const e of said(2)) {
      expect(e.prop).toMatch(/^bookcase/);
      expect(fits(e.line, "Odo", "the bookcase", "books")).toBe(true);
    }
    // Dorn (1): the crate only.
    expect(said(1).length).toBeGreaterThan(0);
    for (const e of said(1)) {
      expect(e.prop).toMatch(/^crate/);
      expect(fits(e.line, "Dorn", "the crate", "containers")).toBe(true);
    }
    // The leader never does this.
    expect(said(0)).toEqual([]);
  });

  it("a companion does it at most every ambientSeconds", () => {
    const made = library();
    let s = runOn(made, { party: dornAndOdo() });
    const times: Record<number, number[]> = {};
    for (let t = 0; t < 90; t += 0.05) {
      const step = stepRun(content, s, {});
      s = step.state;
      for (const e of step.events) {
        if (e.type === "ambient") (times[e.member] ??= []).push(s.time);
      }
    }
    for (const list of Object.values(times)) {
      for (let i = 1; i < list.length; i++) {
        expect(list[i]! - list[i - 1]!).toBeGreaterThanOrEqual(explore.ambientSeconds - 0.1);
      }
    }
    expect(times[2]!.length).toBeGreaterThan(2);
  });
});
