import { describe, expect, it } from "vitest";
import { hex, payoffCallout, setupCallout } from "../src/index.ts";
import { content, knows, startFight } from "./helpers.ts";

describe("callouts: characters announce setups and answer them", () => {
  const fight = () =>
    startFight([
      {
        team: "players",
        at: [0, 0],
        spec: { name: "Brakk", role: "leader", ...knows({ "exploit-weakness": 1 }) },
      },
      {
        team: "players",
        at: [0, 1],
        spec: { name: "Dorn", role: "companion", ...knows({ sunder: 1 }) },
      },
      { team: "monsters", at: [1, 0], spec: { name: "Grik", kind: "monster" } },
    ]);

  it("a companion laying a setup its leader can use says so, naming the target", () => {
    const state = fight();
    state.units.p1!.loadout = ["crushing-blow"];
    state.units.p1!.skills["crushing-blow"] = 1;
    const line = setupCallout(content, state, "p2", "sunder", hex(1, 0), 0);
    expect(line?.kind).toBe("setup");
    expect(line?.unit).toBe("p2");
    expect(line?.text).toContain("Grik");
  });

  it("nobody says anything when no ally can use the setup, and monsters never talk", () => {
    const state = fight();
    state.units.p1!.loadout = [];
    expect(setupCallout(content, state, "p2", "sunder", hex(1, 0), 0)).toBeNull();
    expect(payoffCallout(content, state, { unit: "m1", on: "p1", statuses: ["weak"] })).toBeNull();
  });

  it("the one who cashes in answers", () => {
    const state = fight();
    const line = payoffCallout(content, state, { unit: "p1", on: "m1", statuses: ["exposed"] }, 1);
    expect(line?.unit).toBe("p1");
    expect(content.statuses.find((s) => s.id === "exposed")?.callouts?.payoff).toContain(
      line?.text,
    );
  });
});
