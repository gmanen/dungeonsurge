import { indexContent, loadContent, readyBuilds } from "@dungeonsurge/content";
import {
  createRun,
  hexesWithin,
  hexFromKey,
  hexKey,
  hexNeighbors,
  type HexKey,
} from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { landmarkAt, LANDMARKS, landmarksIn } from "../src/scene/landmarks.ts";
import { LANDMARK_MODELS } from "../src/scene/models/landmarks.ts";

const content = loadContent();

describe.each(LANDMARKS)("the landmark %s", (kind) => {
  // The back corner at 0,0 of a room with straight walls.
  const room = new Set(
    hexesWithin({ q: -4, r: 4 }, 4)
      .filter((h) => h.q <= 0 && h.r >= 0)
      .map(hexKey),
  );
  const corner = { q: 0, r: 0 };
  const none = new Set<HexKey>();

  it("stands in the rock behind the corner, and is in sight when the corner is", () => {
    const made = landmarkAt(room, none, room, kind, corner)!;
    expect(made.front).toBe("0,0");
    for (const h of made.hexes) expect(room.has(hexKey(h))).toBe(false);
    for (const { model } of made.props) expect(LANDMARK_MODELS[model], model).toBeDefined();
    // All of one piece, open to the corner.
    const open = new Set(made.hexes.map(hexKey));
    const reached = [corner];
    for (const h of reached)
      for (const n of hexNeighbors(h)) if (open.delete(hexKey(n))) reached.push(n);
    expect(open.size).toBe(0);
  });

  it("is not there when it would be in the way, hide a floor or take what hangs there", () => {
    const at = (floor: HexKey[], taken: HexKey[] = []) =>
      landmarkAt(new Set([...room, ...floor]), new Set(taken), room, kind, corner);
    expect(at([])).not.toBeNull();
    // A corridor through it, one right beside it, one behind it, and one far behind.
    expect(at(["1,-1"])).toBeNull();
    expect(at(["2,0"])).toBeNull();
    expect(at(["4,-4"])).toBeNull();
    expect(at(["9,-9"])).not.toBeNull();
    expect(at([], ["1,-1"])).toBeNull();
    expect(landmarkAt(none, none, room, kind, corner)).toBeNull();
    expect(landmarkAt(room, none, room, "none", corner)).toBeNull();
  });

  it("stands in one room only, the first where it fits", () => {
    // The same room again, far away, and one whose corner has a corridor behind it.
    const moved = (by: number) =>
      [...room].map((k) => hexFromKey(k)).map((h) => ({ q: h.q + by, r: h.r }));
    const rooms = [0, 40, 80].map((by) => ({
      hexes: moved(by).map(hexKey),
      landmark: kind,
      corner: { q: by, r: 0 },
    }));
    const floor = new Set([...rooms.flatMap((r) => r.hexes), "1,-1"]);
    expect(landmarksIn(floor, none, rooms).map((l) => l.front)).toEqual(["40,0"]);
  });
});

describe("landmarks", () => {
  it("the ones that rooms ask for exist, and most dungeons with such a room have theirs", () => {
    const index = indexContent(content);
    for (const { id, landmark } of content.rooms)
      if (landmark) expect(LANDMARKS, id).toContain(landmark);
    const party = readyBuilds(content).slice(0, 1);
    const there = new Map<string, number>();
    const rooms = new Map<string, number>();
    const seeds = 40;
    for (let seed = 1; seed <= seeds; seed++) {
      const { map } = createRun(content, { seed, territory: content.territories[0]!.id, party });
      const floor = new Set(map.floor);
      const taken = new Set(map.props.map((p) => hexKey(p.hex)).filter((k) => !floor.has(k)));
      for (const kind of LANDMARKS) {
        const theirs = Object.values(map.rooms).filter(
          (r) => index.rooms.get(r.template)!.landmark === kind,
        );
        if (theirs.length > 0) rooms.set(kind, (rooms.get(kind) ?? 0) + 1);
        const found = theirs.some((r) => {
          const { landmark, radius } = index.rooms.get(r.template)!;
          const back = { q: r.centre.q + radius.max, r: r.centre.r - radius.max };
          return landmarkAt(floor, taken, new Set(r.hexes), landmark!, back) !== null;
        });
        if (found) there.set(kind, (there.get(kind) ?? 0) + 1);
      }
    }
    for (const kind of LANDMARKS) {
      const share = (there.get(kind) ?? 0) / (rooms.get(kind) ?? 0);
      expect(share, kind).toBeGreaterThan(0.55);
    }
  });
});
