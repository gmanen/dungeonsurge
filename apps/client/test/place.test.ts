import { indexContent, loadContent } from "@dungeonsurge/content";
import { hexKey } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { settingOf } from "../src/fight/place.ts";

const content = loadContent();
const index = indexContent(content);

describe("the place of a single fight", () => {
  it("has something solid on every blocked hex, one of them alight, and nothing on the free floor", () => {
    for (const encounter of content.encounters) {
      const { floor, props } = settingOf(encounter, index.arenas.get(encounter.arena)!);
      const at = new Map(props.map(({ prop, hex }) => [hexKey(hex), index.props.get(prop)!]));
      expect(at.size, encounter.id).toBe(props.length);
      for (const key of at.keys()) expect(floor.has(key), encounter.id).toBe(true);
      const blocking = encounter.blocked.map((hex) => at.get(hexKey(hex)));
      expect(
        blocking.every((prop) => prop?.blocksMove),
        encounter.id,
      ).toBe(true);
      expect(
        blocking.some((prop) => prop?.light),
        encounter.id,
      ).toBe(true);
      const blocked = new Set(encounter.blocked.map(hexKey));
      const r = encounter.arenaRadius;
      for (const { hex, prop } of props)
        if (Math.max(Math.abs(hex.q), Math.abs(hex.r), Math.abs(hex.q + hex.r)) <= r)
          expect(blocked.has(hexKey(hex)), `${encounter.id}: ${prop}`).toBe(true);
    }
  });
});
