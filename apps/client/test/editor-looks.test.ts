import { entriesOf, collections, rawContent, validateContent } from "@dungeonsurge/content";
import { expect, test } from "vitest";
import { bodyIn, figureOf, withBody, withSetting, type Value } from "../src/editor/looks.ts";

const all = (id: string) => [
  ...entriesOf(
    rawContent,
    collections().find((c) => c.id === id)!,
  ),
];

test("whoever has a look gets a picture in the data editor, and nothing else does", () => {
  for (const id of ["companions", "presets", "receptionists", "bodies"])
    for (const [name, value] of all(id))
      expect(figureOf(rawContent, id, value), name).not.toBeNull();
  for (const [name, value] of all("items"))
    expect(figureOf(rawContent, "items", value), name).toBeNull();
});

test("a companion given a body and settings in the editor is valid data, and is drawn that way", () => {
  const [id, was] = all("companions")[0]!;
  const tall = withSetting(withBody(rawContent, was, "male"), "height", 190, 178);
  const next = withSetting(tall, "weight", 0.6, 0);
  expect(bodyIn(next)).toEqual({ base: "male", height: 190, weight: 0.6 });
  const list = (rawContent.companions as Value[]).map((c) => (c.id === id ? next : c));
  expect(validateContent({ ...rawContent, companions: list }).ok).toBe(true);
  // Somebody of 190 cm stands that much taller than the usual 178 cm.
  const usual = figureOf(rawContent, "companions", withBody(rawContent, was, "male"))!.scale;
  expect(figureOf(rawContent, "companions", next)!.scale / usual).toBeCloseTo(190 / 178);
  // As usual again: nothing of it stays in the file.
  expect(bodyIn(withSetting(next, "weight", 0, 0))).toEqual({ base: "male", height: 190 });
});

test("another sex brings a head of that sex, but whoever is drawn on their own keeps theirs", () => {
  const made = {
    appearance: { hair: "short", hairColor: "#000000", skin: "#ffffff", eyes: "#000000" },
  };
  const face = (v: Value) => (v.appearance as any).parts.face;
  const woman = withBody(rawContent, made, "female");
  const man = withBody(rawContent, woman, "male");
  expect(face(man)).not.toBe(face(woman));
  const [, own] = all("companions")[0]!;
  expect((withBody(rawContent, own, "male").appearance as any).parts.who).toBe((own.appearance as any).parts.who); // prettier-ignore
});
