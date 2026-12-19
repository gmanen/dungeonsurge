/**
 * Runs on generated dungeons, with the map work's real generator, sight and
 * light. Skipped while those are still the contract's stubs.
 */
import { describe, expect, it } from "vitest";
import { worldToHex } from "../../src/action/space.ts";
import { hexKey } from "../../src/hex.ts";
import { playRun } from "../../src/run/auto.ts";
import { createRun } from "../../src/run/create.ts";
import { memberMaxHp } from "../../src/run/party.ts";
import { runSummary } from "../../src/run/summary.ts";
import { content, starterParty, TERRITORY } from "./helpers.ts";

const mapIsStub = (() => {
  try {
    createRun(content, { territory: TERRITORY, party: starterParty(), seed: 1 });
    return false;
  } catch (error) {
    return /not built yet/.test(String(error));
  }
})();

describe.skipIf(mapIsStub)("runs on generated dungeons", () => {
  it("a new run: the party at the start in formation, full HP, the territory's supplies", () => {
    const s = createRun(content, { territory: TERRITORY, party: starterParty(), seed: 1 });
    const territory = content.territories.find((t) => t.id === TERRITORY)!;
    expect(worldToHex(s.party[0]!.pos)).toEqual(s.map.start);
    const spots = new Set(s.party.map((m) => hexKey(worldToHex(m.pos))));
    expect(spots.size).toBe(s.party.length);
    for (const m of s.party) {
      expect(m.hp).toBe(memberMaxHp(content, m.build));
      expect(s.map.floor).toContain(hexKey(worldToHex(m.pos)));
    }
    expect(s.supplies).toEqual(territory.supplies);
    expect(s.map.rooms[s.map.entrance]).toMatchObject({ seen: true, visited: true });
    expect(s.explored.length).toBeGreaterThan(0);
    expect(s.fight).toBeNull();
    expect(createRun(content, { territory: TERRITORY, party: starterParty(), seed: 1 })).toEqual(s);
  });

  it("a whole run on autoplay ends, extracted or wiped, in a few seconds of computing", () => {
    const started = Date.now();
    const played = playRun(content, { territory: TERRITORY, party: starterParty(), seed: 1 });
    expect(Date.now() - started).toBeLessThan(30_000);
    expect(played.state.outcome === "extracted" || played.state.outcome === "wiped").toBe(true);
    expect(played.fights).toBeGreaterThan(0);
    expect(runSummary(content, played.state).legs.length).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
