import { indexContent, loadContent } from "@dungeonsurge/content";
import { hexToWorld } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { hides, shapeOf } from "../src/run/aside.ts";
import { toPixels, UNIT } from "../src/scene/iso.ts";

const content = loadContent();
const { monsters } = indexContent(content);
const TALL = 1.8 * UNIT;

describe("a boss who comes in", () => {
  it.each(content.encounters.map((e) => [e.name, e.monsters] as const))(
    "nobody stands in front of the boss: %s",
    (_, all) => {
      const at = all.map((m) => ({
        boss: Boolean(m.elite?.boss ?? monsters.get(m.monster)?.boss),
        shape: shapeOf(
          toPixels(hexToWorld(m.position)),
          TALL * (monsters.get(m.monster)?.figure.scale ?? 1),
        ),
      }));
      for (const boss of at.filter((m) => m.boss))
        for (const other of at)
          if (other !== boss) expect(hides(other.shape, boss.shape)).toBeLessThan(0.1);
    },
  );
});
