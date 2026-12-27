import { describe, expect, it } from "vitest";
import { createPace } from "../src/scene/pace.ts";

/** What a frame takes on a machine: for its processor and for its graphics chip, the slower of the two counts. */
type Machine = (level: number, tense: boolean) => { page: number; chip: number };

function play(machine: Machine) {
  let level = 0;
  const pace = createPace(0, 2, 3);
  const went: number[] = [];
  let clock = 0;
  let changedAt = 0;
  return {
    pace,
    went,
    at: () => changedAt,
    level: () => level,
    /** Plays for so many seconds. `making`: shaders are not ready. */
    go(seconds: number, tense = false, making = false): void {
      const end = clock + seconds * 1000;
      while (clock < end) {
        const { page, chip } = machine(level, tense);
        const took = Math.max(page + 1, chip);
        clock += took;
        if (making && pace.wanted !== null) pace.pass(took, tense);
        else pace.frame(took, page, tense);
        if (making || pace.wanted === null || !pace.fits) continue;
        level = pace.wanted;
        pace.changed();
        went.push(level);
        changedAt = clock;
      }
    },
  };
}

const fast: Machine = () => ({ page: 5, chip: 16 });
/** The first quality without shadows spares it a third, the last one nothing more. */
const slowPage: Machine = (level) => ({ page: [60, 58, 40, 39][level]!, chip: 8 });
/** Its frames are as long whatever is drawn. */
const stubborn: Machine = () => ({ page: 50, chip: 8 });
const slowChip: Machine = (level) => ({ page: 6, chip: [80, 60, 42, 30][level]! });
const crawling: Machine = (level) => ({ page: 6, chip: [480, 330, 200, 90][level]! });

describe("the quality a machine can keep up with", () => {
  it("stays the best where frames are quick", () => {
    const game = play(fast);
    game.go(60);
    game.go(60, true);
    expect(game.went).toEqual([]);
  });

  it("goes down step by step for a slow graphics chip, as long as each step helps", () => {
    const game = play(slowChip);
    game.go(30);
    expect(game.went).toEqual([1, 2, 3]);
    expect(game.at()).toBeLessThan(15_000);
  });

  it("takes two steps at once where frames crawl, even as a fight breaks out", () => {
    const game = play(crawling);
    game.go(12, true);
    expect(game.went).toEqual([2, 3]);
  });

  it("goes straight to a picture without shadows for a slow processor, and tries the coarse one once", () => {
    const game = play(slowPage);
    game.go(120);
    expect(game.went).toEqual([2, 3, 2]);
  });

  it("keeps the coarsest picture only where it helps a good deal", () => {
    const tenth = play((level) => ({ page: [70, 65, 50, 44][level]!, chip: 8 }));
    tenth.go(120);
    expect(tenth.went).toEqual([2, 3, 2]);
    const third = play((level) => ({ page: [70, 65, 50, 33][level]!, chip: 8 }));
    third.go(120);
    expect(third.went).toEqual([2, 3]);
  });

  it("goes back to the better picture where a simpler one does not help, and does not try again", () => {
    const game = play(stubborn);
    game.go(300);
    expect(game.went).toEqual([2, 0]);
    game.pace.arrive("another kind of place");
    game.go(60);
    expect(game.went).toEqual([2, 0, 2, 0]);
  });

  it("remembers for each kind of place what did not help", () => {
    const game = play(stubborn);
    for (const kind of ["dungeon", "town", "dungeon", "town"]) {
      game.pace.arrive(kind);
      game.go(60);
    }
    expect(game.went).toEqual([2, 0, 2, 0]);
  });

  it("does not change as a fight breaks out, but a little later", () => {
    const game = play((_, tense) => (tense ? slowPage(_, tense) : fast(_, tense)));
    game.go(10);
    game.go(4.5, true);
    expect(game.went).toEqual([]);
    game.go(4, true);
    expect(game.went[0]).toBe(2);
  });

  it("does not hold a fight against a walk", () => {
    // Only fights are slow; the change comes in one, and right after it there is a quiet stretch.
    const game = play((level, tense) => (tense ? stubborn(level, tense) : slowPage(3, tense)));
    game.go(7, true);
    expect(game.level()).toBe(2);
    game.go(4);
    expect(game.level()).toBe(2);
    game.go(7, true);
    expect(game.level()).toBe(0);
  });

  it("waits for the shaders", () => {
    const game = play(slowChip);
    game.go(20, false, true);
    expect(game.pace.wanted).toBe(1);
    expect(game.went).toEqual([]);
    game.go(3);
    expect(game.went).toEqual([1]);
  });

  it("does not mind a halt of two seconds on a quick machine", () => {
    const pace = createPace(0, 2, 3);
    for (let i = 0; i < 1000; i++) {
      pace.frame(i % 250 >= 245 ? 420 : 16, 5, false);
      expect(pace.wanted).toBeNull();
    }
  });

  it("does not mind one long frame, nor somebody who was away", () => {
    const pace = createPace(0, 2, 3);
    for (let i = 0; i < 500; i++)
      pace.frame(i % 100 === 50 ? 1200 : i % 100 === 70 ? 60_000 : 16, 5, false);
    expect(pace.wanted).toBeNull();
  });
});
