import { describe, expect, it, vi } from "vitest";
import { hexToWorld, worldToHex } from "../../src/space.ts";
import { hexDistance, hexKey } from "../../src/hex.ts";
import { walkSteps } from "../../src/grid.ts";
import { walkGrid } from "../../src/run/paths.ts";
import { idleOf, sprintingSpeed, walkingSpeed } from "../../src/run/explore.ts";
import { stepRun } from "../../src/run/step.ts";
import { buildUnitSpec } from "../../src/character/build.ts";
import type { RunInput, RunState } from "../../src/run/types.ts";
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

  it("walks at the leader's own pace, walkFactor times its walking speed in a fight", () => {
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
    // The fight's walking speed, times walkFactor.
    const leader = s.party[0]!.build;
    expect(walked).toBeCloseTo(2 * walkingSpeed(content, leader), 1);
    expect(walkingSpeed(content, leader)).toBeCloseTo(
      buildUnitSpec(content, leader).speed * explore.walkFactor,
    );
  });

  it("holding sprint is about twice as fast as walking, by keys and by a click alike", () => {
    const made = corridor();
    const start = placed(runOn(made), 0, { q: 1, r: 1 });
    const leader = start.party[0]!.build;
    const far = (s: RunState) => s.party[0]!.pos.x - start.party[0]!.pos.x;
    const keys = play(start, 1, { move: { x: 1, y: 0 }, sprint: true }).state;
    expect(far(keys)).toBeCloseTo(sprintingSpeed(content, leader), 1);
    const click = play(start, 1, { goTo: { q: 9, r: 1 }, sprint: true }).state;
    expect(far(click)).toBeCloseTo(far(keys), 1);
    expect(sprintingSpeed(content, leader)).toBeGreaterThan(1.5 * walkingSpeed(content, leader));
  });

  it("the leader sprints only while moving: not on the spot, nor against a wall", () => {
    const start = placed(runOn(corridor()), 0, { q: 1, r: 1 });
    const step = (s: RunState, input: RunInput) => stepRun(content, s, input).state;
    const running = step(start, { move: { x: 1, y: 0 }, sprint: true });
    expect(running.sprinting).toBe(true);
    expect(step(running, { sprint: true }).sprinting).toBe(false);
    expect(step(running, { move: { x: 1, y: 0 } }).sprinting).toBe(false);
    const stuck = play(start, 3, { move: { x: -1, y: 0 }, sprint: true }).state;
    expect(stuck.sprinting).toBe(false);
  });

  it("companions keep up with a sprinting leader", () => {
    const made = asciiMap(
      ["#".repeat(40), `#@${".".repeat(36)}g#`, `#${".".repeat(38)}#`, "#".repeat(40)],
      {
        rooms: [{ id: "a", template: "quiet-hall", at: "@", radius: 1 }],
      },
    );
    const grid = walkGrid(content, made.map);
    let s = runOn(made);
    let worst = 0;
    for (let t = 0; t < 7; t += 0.5) {
      s = play(s, 0.5, { goTo: made.at("g"), sprint: true }).state;
      for (let i = 1; i < s.party.length; i++)
        worst = Math.max(worst, walkSteps(grid, hexOf(s, i), hexOf(s, 0)));
    }
    expect(hexOf(s, 0).q).toBeGreaterThan(25);
    expect(worst).toBeLessThanOrEqual(explore.followDistance + 3);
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

  it("a treasure room is found when the party walks in, and counted once", () => {
    const made = asciiMap(["##########", "#@.......b#", "##########"], {
      rooms: [
        { id: "start", template: "warren-entrance", at: "@", radius: 1, links: ["nook"] },
        { id: "nook", template: "treasure-nook", at: "b", radius: 1 },
      ],
    });
    const first = play(stepRun(content, runOn(made), { goTo: made.at("b") }).state, 10);
    const found = { kind: "treasure-room", at: made.at("b") };
    expect(first.events.filter((e) => e.type === "found")).toEqual([{ type: "found", ...found }]);
    let s = play(stepRun(content, first.state, { goTo: made.at("@") }).state, 10).state;
    s = play(stepRun(content, s, { goTo: made.at("b") }).state, 10).state;
    expect(s.finds).toEqual([found]);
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

  it("each companion toys only with props of its own interests, in a line of those interests", () => {
    const made = library();
    const { events } = play(runOn(made), 60);
    const ambient = events.flatMap((e) => (e.type === "ambient" ? [e] : []));
    const lines = Object.fromEntries(content.interests.map((i) => [i.id, i.lines]));
    const said = (member: number) => ambient.filter((e) => e.member === member);
    const fits = (line: string, name: string, prop: string, interest: string) =>
      lines[interest]!.some((l) => l.replace("{name}", name).replace("{prop}", prop) === line);

    // Odo (3): the bookcase only.
    expect(said(3).length).toBeGreaterThan(0);
    for (const e of said(3)) {
      expect(e.prop).toMatch(/^bookcase/);
      expect(fits(e.line, "Odo", "the bookcase", "books")).toBe(true);
    }
    // Dorn (1): the crate only.
    expect(said(1).length).toBeGreaterThan(0);
    for (const e of said(1)) {
      expect(e.prop).toMatch(/^crate/);
      expect(fits(e.line, "Dorn", "the crate", "containers")).toBe(true);
    }
    // Finch (2) likes neither; the leader never does this.
    expect(said(2)).toEqual([]);
    expect(said(0)).toEqual([]);
  });

  it("a companion toys with each prop once, and not again before ambientSeconds", () => {
    // Two bookcases and two crates: enough for a second go, never the same one.
    const made = asciiMap(
      ["#############", "#...........#", "#.B..C@.B.C.#", "#...........#", "#############"],
      {
        rooms: [{ id: "lib", template: "old-library", at: "@", radius: 6 }],
        props: { B: "bookcase", C: "crate" },
      },
    );
    let s = runOn(made);
    const times: Record<number, number[]> = {};
    const pairs = new Set<string>();
    for (let t = 0; t < 120; t += content.combat.tickSeconds) {
      const step = stepRun(content, s, {});
      s = step.state;
      for (const e of step.events) {
        if (e.type !== "ambient") continue;
        (times[e.member] ??= []).push(s.time);
        const pair = `${e.member}:${e.prop}`;
        expect(pairs.has(pair), pair).toBe(false);
        pairs.add(pair);
      }
    }
    for (const list of Object.values(times)) {
      for (let i = 1; i < list.length; i++) {
        expect(list[i]! - list[i - 1]!).toBeGreaterThanOrEqual(explore.ambientSeconds - 0.1);
      }
    }
    // Odo reads both bookcases, Dorn rummages through both crates.
    expect(times[3]).toHaveLength(2);
    expect(times[1]).toHaveLength(2);
  });

  it("it is an animation more than words: it says something only to a companion close by, who answers", () => {
    const made = library();
    const { events } = play(runOn(made), 60);
    const ambient = events.flatMap((e) => (e.type === "ambient" ? [e] : []));
    expect(ambient.length).toBeGreaterThan(0);
    const actions = content.interests.map((i) => i.action);
    for (const e of ambient) {
      expect(actions).toContain(e.action);
      if (e.say === undefined) {
        expect(e.reply).toBeUndefined();
        continue;
      }
      expect(e.reply!.member).not.toBe(e.member);
      expect(e.reply!.member).toBeGreaterThan(0);
      expect(e.reply!.line.length).toBeGreaterThan(0);
    }

    // Alone with the leader, a companion never speaks.
    const odoOnly = runOn(made)
      .party.filter((_, i) => i === 0 || i === 3)
      .map((m) => m.build);
    const alone = play(runOn(made, { party: odoOnly }), 60).events.flatMap((e) =>
      e.type === "ambient" ? [e] : [],
    );
    expect(alone.length).toBeGreaterThan(0);
    for (const e of alone) expect(e.say).toBeUndefined();
  });
});

describe("companions in a room", () => {
  const hall = () =>
    asciiMap(
      [
        "#################",
        "#...............#",
        "#...............#",
        "#...............#",
        "#.......@.......#",
        "#...............#",
        "#...............#",
        "#...............#",
        "#################",
      ],
      { rooms: [{ id: "hall", template: "quiet-hall", at: "@", radius: 8 }] },
    );

  it("spread out and wander about the leader, each on its own, rather than bunching up", () => {
    const made = hall();
    const grid = walkGrid(content, made.map);
    let s = runOn(made);
    const spots: Array<Set<string>> = s.party.map(() => new Set());
    let samples = 0;
    let bunched = 0;
    for (let t = 0; t < 60; t += 0.5) {
      s = play(s, 0.5).state;
      samples++;
      for (let i = 1; i < s.party.length; i++) {
        spots[i]!.add(hexKey(hexOf(s, i)));
        expect(walkSteps(grid, hexOf(s, i), hexOf(s, 0))).toBeLessThanOrEqual(
          explore.roam.radius + 1,
        );
        for (let j = i + 1; j < s.party.length; j++) {
          if (hexDistance(hexOf(s, i), hexOf(s, j)) < explore.roam.spacing) bunched++;
        }
      }
    }
    // Each companion stood in several places over the minute.
    for (let i = 1; i < s.party.length; i++) expect(spots[i]!.size).toBeGreaterThanOrEqual(4);
    // Two companions are rarely closer than the spacing (passing each other).
    expect(bunched / samples).toBeLessThan(0.2);
  });

  it("follow the leader loosely across the room", () => {
    const made = hall();
    const grid = walkGrid(content, made.map);
    let s = runOn(made);
    // The leader crosses to the far west side.
    const west = { q: made.at("@").q - 7, r: made.at("@").r };
    s = stepRun(content, s, { goTo: west }).state;
    s = play(s, 15).state;
    expect(hexOf(s, 0)).toEqual(west);
    for (let i = 1; i < s.party.length; i++) {
      expect(walkSteps(grid, hexOf(s, i), hexOf(s, 0))).toBeLessThanOrEqual(
        explore.roam.radius + 1,
      );
    }
  });
});

describe("companions at rest", () => {
  const camp = (fire = true) =>
    asciiMap(
      [
        "###########",
        "#.........#",
        "#.........#",
        "#...@..F..#",
        "#.........#",
        "###########",
      ].map((row) => (fire ? row : row.replace("F", "."))),
      {
        rooms: [{ id: "camp", template: "quiet-hall", at: "@", radius: 7 }],
        props: { F: "brazier" },
      },
    );
  /** What each companion did, in order, over so many seconds with the leader standing still. */
  function watch(made: ReturnType<typeof camp>, seconds: number) {
    let s = runOn(made);
    const done: string[][] = s.party.map(() => []);
    const doing: Array<string | null> = s.party.map(() => null);
    for (let t = 0; t < seconds; t += 0.1) {
      const before = s;
      s = play(s, 0.1).state;
      for (let i = 0; i < s.party.length; i++) {
        const now = idleOf(s, i);
        // It stays where it is meanwhile.
        if (now && doing[i] === now) expect(s.party[i]!.pos).toEqual(before.party[i]!.pos);
        if (now && doing[i] !== now) done[i]!.push(now);
        doing[i] = now;
      }
    }
    return { s, done };
  }

  it("find something to do, each by its own habits, and never the same twice in a row", () => {
    const { s, done } = watch(camp(false), 300);
    expect(done[0]).toEqual([]);
    for (let i = 1; i < s.party.length; i++) {
      const habits = s.party[i]!.build.personality!.habits!;
      const allowed = content.idles.filter(
        (d) => (d.everyone && !d.offered) || habits.includes(d.id),
      );
      expect(done[i]!.length).toBeGreaterThan(8);
      for (const id of done[i]!) expect(allowed.map((d) => d.id)).toContain(id);
      for (const habit of habits) expect(done[i]).toContain(habit);
      done[i]!.forEach((id, n) => expect(id).not.toBe(done[i]![n - 1]));
      // Nothing is warm here.
      expect(done[i]).not.toContain("warm-hands");
    }
  });

  it("warm their hands at a fire, standing next to it and facing it, once each", () => {
    const made = camp();
    const fire = made.at("F");
    let s = runOn(made);
    const warmed = new Set<number>();
    const { done } = watch(made, 200);
    for (const list of done.slice(1))
      expect(list.filter((id) => id === "warm-hands").length).toBeLessThanOrEqual(1);
    for (let t = 0; t < 200; t += 0.1) {
      s = play(s, 0.1).state;
      for (let i = 1; i < s.party.length; i++) {
        if (idleOf(s, i) !== "warm-hands") continue;
        warmed.add(i);
        expect(hexDistance(hexOf(s, i), fire)).toBe(1);
        const at = hexToWorld(fire);
        const { pos, angle } = s.party[i]!;
        expect(Math.cos(angle - Math.atan2(at.y - pos.y, at.x - pos.x))).toBeGreaterThan(0.99);
      }
    }
    expect(warmed.size).toBeGreaterThan(0);
  });

  it("get up at once and follow when the leader leaves", () => {
    const made = asciiMap(
      [
        "####################",
        "#.....##############",
        "#..@..............G#",
        "#.....##############",
        "####################",
      ],
      { rooms: [{ id: "camp", template: "quiet-hall", at: "@", radius: 2 }], props: {} },
    );
    let s = runOn(made);
    for (let t = 0; t < 120 && idleOf(s, 1) !== "sit"; t += 0.1) s = play(s, 0.1).state;
    expect(idleOf(s, 1)).toBe("sit");
    s = stepRun(content, s, { goTo: { q: made.at("@").q + 12, r: made.at("@").r } }).state;
    s = play(s, 14).state;
    expect(idleOf(s, 1)).toBeNull();
    expect(hexDistance(hexOf(s, 1), hexOf(s, 0))).toBeLessThanOrEqual(explore.followDistance + 1);
  });
});
