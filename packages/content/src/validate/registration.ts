import { rootJob } from "../jobs.ts";
import { FORM_PARTS } from "../schemas/registration.ts";
import type { Checker } from "./context.ts";

const BLANKS = new Set(["name", "skill", "remark", "rank", "clerk"]);

function checkBlanks(text: string, where: string, err: (issue: string) => void): void {
  for (const [, blank = ""] of text.matchAll(/\{(.*?)\}/g))
    if (!BLANKS.has(blank)) err(`${where}: nothing is known to put in for "{${blank}}"`);
}

/** Signing up at the guild: the talk leads through the whole form to its end, and every choice exists. */
export const checkRegistration: Checker = ({ c, err, ids }) => {
  const { talk, skills, equipment, sexes } = c.registration;
  const at = new Map(talk.map((line, i) => [line.id, i]));
  if (at.size < talk.length) err("registration.talk: two lines have the same id");

  talk.forEach((line, i) => {
    const where = `registration.talk.${line.id}`;
    for (const { to } of line.replies ?? []) {
      const next = to === undefined ? i + 1 : at.get(to);
      if (next === undefined) err(`${where}: an answer leads to unknown line "${to}"`);
      else if (next <= i) err(`${where}: an answer leads back to "${to}": talk only goes on`);
    }
    if (line.asks && line.replies)
      err(`${where}: asks for a part of the form and has answers to choose from; it can't do both`);
    checkBlanks(line.text, where, err);
  });

  for (const { id, lines = {}, remarks = {} } of c.receptionists) {
    const where = `receptionists.${id}`;
    for (const [line, { text }] of Object.entries(lines)) {
      if (!at.has(line)) err(`${where}.lines: unknown line "${line}"`);
      checkBlanks(text, `${where}.lines.${line}`, err);
    }
    for (const skill of Object.keys(remarks))
      if (!skills.some((s) => s.skill === skill))
        err(`${where}.remarks: "${skill}" is not a skill to begin with`);
  }

  const { hearth } = c.registration;
  const met = new Set(c.meetings.flatMap((m) => m.members.map((x) => x.companion)));
  if (hearth.length > c.rules.party.size)
    err(
      `registration.hearth: ${hearth.length} by the fire, but a party holds ${c.rules.party.size}`,
    );
  if (new Set(hearth).size < hearth.length) err("registration.hearth: lists somebody twice");
  for (const id of hearth) {
    if (![...c.presets, ...c.companions].some((build) => build.id === id))
      err(`registration.hearth: unknown build "${id}"`);
    if (met.has(id)) err(`registration.hearth: "${id}" is only met later, in the dungeon`);
  }

  // The order of the desk: papers, every part of the form once, papers taken, card.
  const order = talk.flatMap((line) => [line.does ?? [], line.asks ?? []].flat());
  const wanted = ["papers", ...FORM_PARTS, "taken", "card"];
  if (order.join() !== wanted.join())
    err(`registration.talk: has to go through ${wanted.join(", ")}, each once and in this order`);
  // Nobody may talk their way past the form.
  const first = talk.findIndex((line) => line.does);
  for (const line of talk)
    for (const { to } of line.replies ?? [])
      if (to !== undefined && (at.get(to) ?? 0) > first)
        err(`registration.talk.${line.id}: an answer skips the papers`);

  for (const { id, faces, gazes } of sexes)
    for (const face of faces)
      if (!gazes.some((g) => g.id === face.gaze))
        err(`registration.sexes.${id}.${face.id}: comes with unknown eyes "${face.gaze}"`);

  const root = rootJob(c)?.id;
  for (const { skill } of skills) {
    const where = `registration.skills.${skill}`;
    const known = c.skills.find((s) => s.id === skill);
    if (!known) err(`${where}: unknown skill "${skill}"`);
    else if (known.job !== root) err(`${where}: is not a skill of the job everybody starts with`);
    else if (known.kind !== "active") err(`${where}: is always at work, so it can't be the first`);
    else if (known.prerequisites.length > 0) err(`${where}: needs another skill first`);
  }
  if (new Set(skills.map((s) => s.skill)).size < skills.length)
    err("registration.skills: lists a skill twice");
  if (!c.territories.some((t) => t.id === c.registration.territory))
    err(`registration.territory: unknown territory "${c.registration.territory}"`);
  for (const { item, rarity } of equipment) {
    if (!ids.items.has(item)) err(`registration.equipment: unknown item "${item}"`);
    if (!ids.rarities.has(rarity)) err(`registration.equipment: unknown rarity "${rarity}"`);
  }
};
