import { describe, expect, it } from "vitest";
import { createPool } from "../src/scene/pool.ts";

describe("figures kept ready", () => {
  it("gives back one that looks the same, once", () => {
    const pool = createPool<number>();
    pool.put("rat", 1);
    expect(pool.take("goblin")).toBeUndefined();
    expect(pool.take("rat")).toBe(1);
    expect(pool.take("rat")).toBeUndefined();
  });

  it("knows who is missing, as often as they are", () => {
    const pool = createPool<number>();
    pool.put("rat", 1);
    expect(pool.missing(["rat", "goblin", "rat", "rat"])).toEqual(["rat", "rat", "goblin"]);
    pool.put("rat", 2);
    pool.put("rat", 3);
    pool.put("goblin", 4);
    expect(pool.missing(["rat", "goblin", "rat", "rat"])).toEqual([]);
  });

  it("lets go of those nobody wants any more", () => {
    const pool = createPool<number>();
    pool.put("rat", 1);
    pool.put("rat", 2);
    pool.put("goblin", 3);
    expect(pool.spare(["rat"]).sort()).toEqual([2, 3]);
    expect(pool.all()).toEqual([1]);
  });
});
