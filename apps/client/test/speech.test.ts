import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { partNames, SHAPES } from "../src/scene/models/kit.ts";
import { unsqueeze } from "../src/scene/models/squeezed.ts";
import { speech } from "../src/scene/models/speech.ts";

const NEAR = new URL("../public/closeups/", import.meta.url);

test("a mouth that speaks changes with every syllable and closes with the last word", () => {
  let seed = 3;
  const says = speech(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const seen = Array.from({ length: 600 }, () => says(1 / 60, true));
  const turns = seen.filter((shape, i) => i === 0 || shape !== seen[i - 1]);
  // Ten seconds of talk: some eight mouths in each, the lips closed now and then.
  expect(turns.length).toBeGreaterThan(50);
  expect(turns.length).toBeLessThan(110);
  expect(new Set(turns)).toEqual(new Set([...SHAPES, null]));
  expect(says(1 / 60, false)).toBeNull();
});

test("whoever has one mouth for speaking has them all", async () => {
  let speakers = 0;
  for (const file of readdirSync(NEAR)) {
    const bytes = readFileSync(new URL(file, NEAR));
    const names = partNames(await unsqueeze(new Uint8Array(bytes).buffer)).filter((name) =>
      name.startsWith("talk:"),
    );
    if (names.length === 0) continue;
    speakers++;
    const who = file.replace(".glb", "");
    expect(names.sort(), file).toEqual(SHAPES.map((shape) => `talk:${who}:${shape}`).sort());
  }
  expect(speakers).toBeGreaterThan(0);
}, 30_000);
