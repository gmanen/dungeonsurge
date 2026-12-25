import { loadContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "../src/scene/idles.ts";
import { pastimesAt, SEATS } from "../src/setup/hearth.ts";

const content = loadContent();
const builds = [...content.presets, ...content.companions];

describe("the party by the fire on the start screen", () => {
  it("has a seat for everybody", () => {
    expect(SEATS.length).toBeGreaterThanOrEqual(content.rules.party.size);
  });

  it("everybody has something to do in every seat, with the weapon put away", () => {
    for (const build of builds)
      for (const seat of SEATS) {
        const pastimes = pastimesAt(content, build, seat);
        expect(pastimes.length, build.id).toBeGreaterThan(0);
        for (const { doing, seconds } of pastimes) {
          expect(ACTIVITIES[doing].drawn, `${build.id}: ${doing}`).toBeFalsy();
          expect(ACTIVITIES[doing].low ?? false, `${build.id}: ${doing}`).toBe(seat.low);
          expect(seconds).toBeGreaterThan(0);
        }
      }
  });

  it("a companion does what is in its habits, and nobody else's", () => {
    const of = (id: string) =>
      SEATS.flatMap((seat) => pastimesAt(content, { id }, seat).map((p) => p.doing));
    const reader = content.companions.find((c) => c.personality.habits?.includes("sit-read"))!;
    const other = content.companions.find((c) => !c.personality.habits?.includes("sit-read"))!;
    expect(of(reader.id)).toContain("sit-read");
    expect(of(other.id)).not.toContain("sit-read");
  });
});
