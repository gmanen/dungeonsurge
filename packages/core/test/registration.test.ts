/** Signing up at the adventurers' guild makes a character that may go down into the dungeon. */
import { describe, expect, it } from "vitest";
import {
  blankForm,
  createRng,
  nameProblem,
  pickReceptionist,
  register,
  signerOf,
  validateBuild,
  withFace,
  withSex,
} from "../src/index.ts";
import { content } from "./helpers.ts";

const { registration } = content;
const form = { ...blankForm(content), name: "Tess" };

describe("a new adventurer", () => {
  it("is legal whatever they look like and whichever skill they choose", () => {
    for (const { id: sex, hair, faces, gazes } of registration.sexes)
      for (const { skill } of registration.skills)
        for (const face of faces)
          for (const style of hair) {
            const filled = { ...withSex(content, form, sex), skill, face: face.id, hair: style.id };
            for (const { id: gaze } of gazes)
              expect(validateBuild(content, register(content, { ...filled, gaze }, "x"))).toEqual(
                [],
              );
          }
  });
  it("begins at level 1 and the lowest rank, with the chosen skill and the guild's gear", () => {
    const skill = registration.skills[1]!.skill;
    const tess = register(content, { ...form, skill }, "custom-1");
    expect(tess).toMatchObject({ name: "Tess", level: 1, rank: "F", loadout: [skill] });
    expect(tess.skills).toEqual({ [skill]: 1 });
    expect(tess.equipment).toEqual(registration.equipment);
  });
  it("looks as described on the form", () => {
    const eyes = registration.eyes[2]!;
    const male = withSex(content, form, "male");
    const { appearance } = register(content, { ...male, eyes: eyes.id }, "custom-1");
    expect(appearance).toMatchObject({ sex: "male", eyes: eyes.color });
  });
  it("cannot have a choice that is not on the form", () => {
    expect(() => register(content, { ...form, hair: "mohawk" }, "x")).toThrow('"mohawk"');
    expect(() => register(content, { ...form, skill: "fireball" }, "x")).toThrow("fireball");
  });
});

describe("the name on the card", () => {
  it("is written without stray spaces", () => {
    expect(register(content, { ...form, name: "  Tess   of Oak " }, "x").name).toBe("Tess of Oak");
  });
  it("is refused in plain words when it is missing, has no letters or does not fit", () => {
    expect(nameProblem(content, "   ")).toBe("The card needs a name.");
    expect(nameProblem(content, "123")).toBe("A name needs at least one letter.");
    expect(nameProblem(content, "A".repeat(19))).toBe(
      "The card has room for 18 letters, and this name has 19.",
    );
    expect(nameProblem(content, "Éowyn")).toBeNull();
    expect(() => register(content, { ...form, name: "" }, "x")).toThrow("needs a name");
  });
});

describe("changing one's mind about the form", () => {
  it("gives a face its own eyes until others are chosen", () => {
    const [first, second, third] = registration.sexes[0]!.faces;
    const other = withFace(content, form, second!.id);
    expect(other).toMatchObject({ face: second!.id, gaze: second!.gaze });
    const picked = withFace(content, { ...other, gaze: first!.gaze }, third!.id);
    expect(picked).toMatchObject({ face: third!.id, gaze: first!.gaze });
  });
  it("takes hair, face and eyes of the other box where it has not the same", () => {
    const [female, male] = registration.sexes;
    const alone = female!.hair.find((h) => !male!.hair.some((m) => m.id === h.id))!;
    const he = withSex(content, form, "male");
    expect(male!.faces.find((f) => f.id === he.face)?.gaze).toBe(he.gaze);
    expect(withSex(content, he, "male")).toEqual(he);
    expect(withSex(content, { ...form, hair: alone.id }, "male").hair).toBe(male!.hair[0]!.id);
  });
});

describe("who registers a new adventurer", () => {
  const [mirelle] = content.receptionists;
  const other = { ...mirelle!, id: "other", name: "Other" };
  const staffed = { ...content, receptionists: [mirelle!, other] };

  it("is anybody on the list, by chance", () => {
    const rng = createRng(1);
    const seen = new Set(Array.from({ length: 40 }, () => pickReceptionist(staffed, rng).id));
    expect(seen).toEqual(new Set([mirelle!.id, "other"]));
  });
  it("signs the card, and stays on it as the adventurer rises", () => {
    const tess = register(staffed, form, "x", "other");
    expect(validateBuild(staffed, tess)).toEqual([]);
    expect(signerOf(staffed, tess).name).toBe("Other");
    expect(signerOf(staffed, { ...tess, level: 9, rank: "C" }).name).toBe("Other");
  });
  it("is the first on the list for older cards, and for those of somebody who is gone", () => {
    expect(signerOf(staffed, register(staffed, form, "x"))).toBe(mirelle);
    expect(signerOf(content, register(staffed, form, "x", "other"))).toBe(mirelle);
  });
  it("is somebody who serves there", () => {
    expect(() => register(content, form, "x", "hask")).toThrow('Nobody called "hask"');
  });
});
