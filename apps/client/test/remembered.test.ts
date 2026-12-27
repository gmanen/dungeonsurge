import { describe, expect, it } from "vitest";
import { createPace } from "../src/scene/pace.ts";
import { QUALITY_KEY, rememberQuality } from "../src/scene/remembered.ts";

const DAY = 24 * 60 * 60 * 1000;

function shelf(first: string | null = null) {
  let kept = first;
  return {
    getItem: () => kept,
    setItem: (key: string, value: string) => {
      expect(key).toBe(QUALITY_KEY);
      kept = value;
    },
  };
}
const kept = (level: number, floors = {}, since = 0, days = 1): string =>
  JSON.stringify({ level, floors, since, days });

describe("the quality remembered between visits", () => {
  it("begins with the best, then with what was found", () => {
    const storage = shelf();
    const first = rememberQuality(storage, 3, () => 0);
    expect(first.level).toBe(0);
    first.learn(2, { dungeon: 2 });
    const next = rememberQuality(storage, 3, () => DAY / 2);
    expect(next).toMatchObject({ level: 2, floors: { dungeon: 2 } });
  });

  it("tries one better a day later, with nothing ruled out", () => {
    expect(rememberQuality(shelf(kept(2, { dungeon: 2 })), 3, () => DAY)).toMatchObject({
      level: 1,
      floors: {},
    });
    // At the best already, but with a simpler one ruled out: that is what gets another chance.
    expect(rememberQuality(shelf(kept(0, { town: 0 })), 3, () => DAY)).toMatchObject({
      level: 0,
      floors: {},
    });
  });

  it("climbs a step a day while that holds", () => {
    const storage = shelf(kept(2));
    rememberQuality(storage, 3, () => DAY).learn(1, {});
    expect(rememberQuality(storage, 3, () => 1.5 * DAY).level).toBe(1);
    rememberQuality(storage, 3, () => 2 * DAY).learn(0, {});
    expect(rememberQuality(storage, 3, () => 9 * DAY).level).toBe(0);
  });

  it("waits twice as long after each try that failed, but never more than sixteen days", () => {
    const storage = shelf(kept(2));
    let now = 0;
    for (const days of [1, 2, 4, 8, 16, 16]) {
      expect(rememberQuality(storage, 3, () => now + (days - 0.1) * DAY).level).toBe(2);
      now += days * DAY;
      const visit = rememberQuality(storage, 3, () => now);
      expect(visit.level).toBe(1);
      visit.learn(2, {});
      // More that the same visit shows is not another try.
      visit.learn(2, { dungeon: 2 });
    }
  });

  it("is not put off by a clock that was set back", () => {
    expect(rememberQuality(shelf(kept(2, {}, 900 * DAY)), 3, () => 0).level).toBe(1);
  });

  it("takes damaged data, and storage that refuses, for no memory", () => {
    for (const bad of ["{", "7", "null", kept(9), kept(1.5), '{"level":2}'])
      expect(rememberQuality(shelf(bad), 3, () => 0).level).toBe(0);
    expect(rememberQuality(shelf(kept(1, { town: 77 })), 3, () => 0).floors).toEqual({});
    const refuses = {
      getItem: () => {
        throw new Error("no");
      },
      setItem: () => {
        throw new Error("no");
      },
    };
    const visit = rememberQuality(refuses, 3);
    expect(visit.level).toBe(0);
    visit.learn(1, {});
    rememberQuality(null, 3).learn(1, {});
  });
});

describe("what a visit teaches", () => {
  /** Plays for so many seconds; returns how often the picture changed. */
  function visit(storage: ReturnType<typeof shelf>, now: number, page: number[], seconds = 150) {
    const known = rememberQuality(storage, 3, () => now);
    let { level } = known;
    const pace = createPace(level, 2, 3, { floors: known.floors, learned: known.learn });
    pace.arrive("dungeon");
    const went = [level];
    for (let clock = 0; clock < seconds * 1000; clock += page[level]! + 1) {
      pace.frame(page[level]! + 1, page[level]!, false);
      if (pace.wanted === null || !pace.fits) continue;
      level = pace.wanted;
      pace.changed();
      went.push(level);
    }
    return went;
  }

  it("lets a slow machine begin where it ended, without searching again", () => {
    const storage = shelf();
    const slow = [60, 58, 40, 39];
    expect(visit(storage, 0, slow)).toEqual([0, 2, 3, 2]);
    expect(visit(storage, 0.5 * DAY, slow)).toEqual([2]);
    expect(visit(storage, DAY, slow)).toEqual([1, 2, 3, 2]);
    expect(visit(storage, 2.5 * DAY, slow)).toEqual([2]);
  });

  it("brings a quick machine back to the best after a bad day", () => {
    const storage = shelf();
    const quick = [16, 14, 12, 10];
    visit(storage, 0, [60, 50, 34, 30]);
    expect(visit(storage, DAY, quick)).toEqual([1]);
    expect(visit(storage, 2 * DAY, quick)).toEqual([0]);
    expect(visit(storage, 30 * DAY, quick)).toEqual([0]);
  });
});
