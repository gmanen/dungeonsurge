import { describe, expect, it } from "vitest";
import { wear, type Looks, type Wardrobe } from "../src/scene/models/alike.ts";

const clothes: Wardrobe = { surfaces: [], joined: null };

describe("monsters that look alike", () => {
  it("the first dresses, the others wait for its clothes", async () => {
    const looks: Looks = new Map();
    const [one, two] = [wear(looks, "spider"), wear(looks, "spider")];
    expect([one.first, two.first, wear(looks, "rat").first]).toEqual([true, false, true]);
    expect(await one.ready).toBeNull();
    one.settle(clothes);
    expect(await two.ready).toBe(clothes);
  });

  it("only the last one puts the clothes away, whoever goes first", () => {
    const looks: Looks = new Map();
    const [one, two, three] = [1, 2, 3].map(() => wear(looks, "spider"));
    one!.settle(clothes);
    expect(one!.leave()).toBe(false);
    expect(one!.leave()).toBe(false);
    expect(three!.leave()).toBe(false);
    expect(two!.leave()).toBe(true);
    // Whoever comes now is the first again.
    expect(wear(looks, "spider").first).toBe(true);
  });

  it("somebody still waiting keeps them", async () => {
    const looks: Looks = new Map();
    const [one, two] = [wear(looks, "spider"), wear(looks, "spider")];
    one.settle(clothes);
    expect(one.leave()).toBe(false);
    expect(await two.ready).toBe(clothes);
    expect(two.leave()).toBe(true);
  });

  it("when the first comes to nothing the others hear it, and the next one tries anew", async () => {
    const looks: Looks = new Map();
    const [one, two] = [wear(looks, "spider"), wear(looks, "spider")];
    one.settle(null);
    one.leave();
    expect(await two.ready).toBeNull();
    const next = wear(looks, "spider");
    expect(next.first).toBe(true);
    // The old ones going does not take the new look away.
    two.leave();
    expect(wear(looks, "spider").first).toBe(false);
  });
});
