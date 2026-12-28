/**
 * Signing up at the guild: what is written on the form becomes a character.
 * The choices themselves are in registration.json.
 */
import {
  indexContent,
  rootJob,
  type CharacterBuild,
  type Content,
  type Receptionist,
} from "@dungeonsurge/content";
import type { Rng } from "../rng.ts";

/** The form as it was filled in: a name, and ids from registration.json. */
export interface RegistrationForm {
  name: string;
  sex: string;
  hair: string;
  face: string;
  /** The kind of eyes; `eyes` is their colour. */
  gaze: string;
  skin: string;
  hairColor: string;
  eyes: string;
  skill: string;
}

/** The name as it is written into the register: without stray spaces. */
export const tidyName = (name: string): string => name.trim().replace(/\s+/g, " ");

/** What is wrong with a name, in words for the player; null when it is fine. */
export function nameProblem(content: Content, name: string): string | null {
  const written = tidyName(name);
  const longest = content.registration.longestName;
  if (written === "") return "The card needs a name.";
  if (!/\p{L}/u.test(written)) return "A name needs at least one letter.";
  if ([...written].length > longest)
    return `The card has room for ${longest} letters, and this name has ${[...written].length}.`;
  return null;
}

/** The form before anything is written on it: the first of every choice. */
export function blankForm(content: Content): RegistrationForm {
  const { sexes, skins, hairColors, eyes, skills } = content.registration;
  const [sex] = sexes;
  return {
    name: "",
    sex: sex!.id,
    hair: sex!.hair[0]!.id,
    face: sex!.faces[0]!.id,
    gaze: sex!.faces[0]!.gaze,
    skin: skins[0]!.id,
    hairColor: hairColors[0]!.id,
    eyes: eyes[0]!.id,
    skill: skills[0]!.skill,
  };
}

/** The same form with another face. The eyes go with it, unless others than its own were chosen for the face before. */
export function withFace(content: Content, form: RegistrationForm, face: string): RegistrationForm {
  const faces = content.registration.sexes.find((s) => s.id === form.sex)?.faces ?? [];
  const own = (id: string) => faces.find((f) => f.id === id)?.gaze;
  const gaze = form.gaze === own(form.face) ? (own(face) ?? form.gaze) : form.gaze;
  return { ...form, face, gaze };
}

/** The same form for somebody of the other sex: hair, face and eyes stay where there are such. */
export function withSex(content: Content, form: RegistrationForm, sex: string): RegistrationForm {
  const chosen = content.registration.sexes.find((s) => s.id === sex);
  if (!chosen) throw new Error(`The form has no box for "${sex}".`);
  const kept = (list: readonly { id: string }[], id: string): string =>
    list.some((one) => one.id === id) ? id : list[0]!.id;
  const face = kept(chosen.faces, form.face);
  const own = chosen.faces.find((f) => f.id === face)!.gaze;
  const gaze = chosen.gazes.some((g) => g.id === form.gaze) ? form.gaze : own;
  return { ...form, sex, hair: kept(chosen.hair, form.hair), face, gaze };
}

/** Whoever is at the desk today. */
export const pickReceptionist = (content: Content, rng: Rng): Receptionist =>
  rng.pick(content.receptionists);

/**
 * Who signed somebody's card. For cards from before there were several receptionists, and those of
 * one the game no longer has, it is the first on the list.
 */
export const signerOf = (content: Content, build: CharacterBuild): Receptionist =>
  indexContent(content).receptionists.get(build.registeredBy ?? "") ?? content.receptionists[0]!;

/**
 * The new adventurer: at level 1, with the skill they chose and what the guild gives them, registered
 * by the receptionist `by`. Throws when the form can't be read.
 */
export function register(
  content: Content,
  form: RegistrationForm,
  id: string,
  by?: string,
): CharacterBuild {
  const problem = nameProblem(content, form.name);
  if (problem) throw new Error(problem);
  const { registration } = content;
  const of = <T extends { id: string }>(list: readonly T[], chosen: string): T => {
    const found = list.find((one) => one.id === chosen);
    if (!found) throw new Error(`The form has no box for "${chosen}".`);
    return found;
  };
  const sex = of(registration.sexes, form.sex);
  const hair = of(sex.hair, form.hair).part;
  if (!registration.skills.some((s) => s.skill === form.skill))
    throw new Error(`Nobody can begin with "${form.skill}".`);
  if (by !== undefined && !indexContent(content).receptionists.has(by))
    throw new Error(`Nobody called "${by}" serves at the guild's desk.`);
  return {
    id,
    name: tidyName(form.name),
    appearance: {
      sex: sex.id,
      hair,
      hairColor: of(registration.hairColors, form.hairColor).color,
      skin: of(registration.skins, form.skin).color,
      eyes: of(registration.eyes, form.eyes).color,
      parts: {
        hair,
        face: of(sex.faces, form.face).part,
        eyes: of(sex.gazes, form.gaze).part,
        ears: "round",
      },
    },
    rank: registration.rank,
    ...(by !== undefined && { registeredBy: by }),
    level: 1,
    jobs: [rootJob(content)!.id],
    skills: { [form.skill]: 1 },
    loadout: [form.skill],
    equipment: registration.equipment.map((one) => ({ ...one, affixes: [...one.affixes] })),
  };
}
