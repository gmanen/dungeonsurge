import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const contains = (text: string) => expect.stringContaining(text);

describe("the action-combat variant's tuning (GDD 6.8)", () => {
  it("is in the data and valid", () => {
    const { action } = loadContent().rules;
    expect(action.secondsPerTurn).toBeGreaterThan(action.tickSeconds);
    expect(action.dodge.seconds).toBeLessThan(action.dodge.cooldown);
  });

  it("a turn lasts several simulation steps", () => {
    expect(issuesFor((d) => (d.rules.action.secondsPerTurn = 0.1))).toContainEqual(
      contains("rules.action: a turn must last at least four simulation steps"),
    );
  });

  it("a dodge cannot last longer than its cooldown", () => {
    expect(issuesFor((d) => (d.rules.action.dodge.seconds = 5))).toContainEqual(
      contains("rules.action.dodge: the dodge lasts longer than its cooldown"),
    );
  });
});
