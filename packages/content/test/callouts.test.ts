import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const status = (d: Record<string, any>, id: string) => d.statuses.find((s: any) => s.id === id);
const contains = (text: string) => expect.stringContaining(text);

describe("callouts: what characters say about a setup", () => {
  it("every status a skill pays off on has setup and payoff lines", () => {
    const c = loadContent();
    expect(c.statuses.find((s) => s.id === "exposed")?.callouts?.setup.length).toBeGreaterThan(0);
    expect(issuesFor((d) => delete status(d, "weak").callouts)).toContainEqual(
      contains("statuses.weak: skills pay off on it, so it needs callouts"),
    );
  });

  it("a line may only name the user and the target", () => {
    expect(issuesFor((d) => (status(d, "weak").callouts.setup = ["Get {victim}!"]))).toContainEqual(
      contains('statuses.weak.callouts.setup: unknown placeholder "{victim}"'),
    );
  });
});
