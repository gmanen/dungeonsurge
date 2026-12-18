import { describe, expect, it } from "vitest";
import { createRun, partyBuilds, roomKnown } from "../../src/index.ts";
import { contentWith } from "../helpers.ts";
import {
  bossTemplate,
  content,
  distances,
  newRun,
  roomTemplate,
  territory,
  TERRITORY,
} from "./helpers.ts";

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const forcedOf = (place: string) => territory.forced.find((f) => f.place === place)!.room;

describe("a run's rooms", () => {
  it.each(seeds)("seed %i: between the territory's min and max rooms", (seed) => {
    const count = Object.keys(newRun(seed).rooms).length;
    expect(count).toBeGreaterThanOrEqual(territory.rooms.min);
    expect(count).toBeLessThanOrEqual(territory.rooms.max);
  });

  it.each(seeds)("seed %i: every room is reachable and every door goes both ways", (seed) => {
    const state = newRun(seed);
    const rooms = Object.values(state.rooms);
    expect(distances(state).size).toBe(rooms.length);
    const cells = new Set(rooms.map((r) => `${r.cell.x},${r.cell.y}`));
    expect(cells.size).toBe(rooms.length);
    for (const room of rooms) {
      for (const other of room.links) {
        expect(state.rooms[other]!.links).toContain(room.id);
        const o = state.rooms[other]!.cell;
        expect(Math.abs(o.x - room.cell.x) + Math.abs(o.y - room.cell.y)).toBe(1);
      }
    }
  });

  it.each(seeds)(
    "seed %i: the boss room is the farthest by doors, the camp about halfway",
    (seed) => {
      const state = newRun(seed);
      const d = distances(state);
      const max = Math.max(...d.values());
      const rooms = Object.values(state.rooms);
      const boss = rooms.filter((r) => r.template === bossTemplate.id);
      expect(boss).toHaveLength(1);
      expect(boss[0]!.forced).toBe(true);
      expect(d.get(boss[0]!.id)).toBe(max);
      const camp = rooms.filter((r) => r.template === forcedOf("middle"));
      expect(camp).toHaveLength(1);
      expect(Math.abs(d.get(camp[0]!.id)! - max / 2)).toBeLessThanOrEqual(1);
    },
  );

  it("the party starts at the entrance, which is visited; the rooms next to it are seen, the rest not", () => {
    const state = newRun(3);
    const entrance = state.rooms[state.entrance]!;
    expect(state.at).toBe(state.entrance);
    expect(entrance.template).toBe(territory.entrance);
    expect(entrance.visited && entrance.seen).toBe(true);
    for (const room of Object.values(state.rooms)) {
      if (room.id === entrance.id) continue;
      expect(room.visited).toBe(false);
      expect(room.seen).toBe(entrance.links.includes(room.id));
      expect(roomKnown(state, room.id)).toBe(false);
    }
  });

  it("a monster room holds an encounter of its pool; a room without one is clear", () => {
    for (const seed of seeds) {
      for (const room of Object.values(newRun(seed).rooms)) {
        const t = roomTemplate(room.template);
        if (t.encounters) {
          expect(t.encounters).toContain(room.encounter);
          expect(room.cleared).toBe(false);
        } else {
          expect(room.encounter).toBeUndefined();
          expect(room.cleared).toBe(true);
        }
        if (!t.chest) expect(room.chest).toBeUndefined();
        if (t.chest?.chance === 1) expect(room.chest).toEqual({ opened: false });
      }
    }
  });

  it("the party starts with full HP and the territory's supplies", () => {
    const state = newRun(1);
    expect(state.supplies).toEqual(territory.supplies);
    for (const member of state.party) expect(member.downed).toBe(false);
    expect(state.minutes).toBe(0);
  });

  it("the same seed gives the same run; other seeds give other layouts", () => {
    expect(newRun(7)).toEqual(newRun(7));
    const layout = (seed: number) =>
      JSON.stringify(Object.values(newRun(seed).rooms).map((r) => [r.cell, r.template]));
    const others = seeds.filter((s) => s !== 7).map(layout);
    expect(new Set(others).size).toBeGreaterThan(30);
    expect(others).not.toContain(layout(7));
  });

  it("a forced room placed `near` sits next to the entrance", () => {
    const near = contentWith((c) => {
      c.territories[0]!.forced = [
        ...c.territories[0]!.forced,
        { room: "treasure-nook", place: "near" },
      ];
    }, content);
    for (const seed of seeds.slice(0, 10)) {
      const state = createRun(near, {
        territory: TERRITORY,
        party: partyBuilds(content, "starter"),
        seed,
      });
      const nook = Object.values(state.rooms).find(
        (r) => r.forced && r.template === "treasure-nook",
      )!;
      expect(distances(state).get(nook.id)).toBe(1);
    }
  });

  it("an unknown territory or an empty party is a programming error", () => {
    expect(() =>
      createRun(content, { territory: "nowhere", party: partyBuilds(content, "starter"), seed: 1 }),
    ).toThrow();
    expect(() => createRun(content, { territory: TERRITORY, party: [], seed: 1 })).toThrow();
  });
});
