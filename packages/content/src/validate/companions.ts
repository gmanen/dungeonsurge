import { isCompanionJob } from "../jobs.ts";
import type { Companion } from "../schemas/index.ts";
import { checkBuild } from "./builds.ts";
import { companionBuild } from "../companions.ts";
import type { CheckContext, Checker } from "./context.ts";

/** The predefined companions: who they are, how they fight, what they say. */
export const checkCompanions: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  const skills = new Map(c.skills.map((s) => [s.id, s]));
  for (const p of c.companions) {
    const where = `companions.${p.id}`;
    if (ids.presets.has(p.id)) err(`${where}: a preset has the same id`);
    const job = c.jobs.find((j) => j.id === p.job);
    if (!job) err(`${where}.job: unknown job "${p.job}"`);
    else if (!isCompanionJob(job))
      err(`${where}.job: "${p.job}" is a job of the player's, not a companion's (D22)`);
    checkBuild(ctx, where, companionBuild(p));

    if (p.attack !== undefined) {
      if (!skills.get(p.attack)?.move)
        err(`${where}.attack: attacks with "${p.attack}", which is not an active skill`);
      else if (!(p.attack in p.skills)) err(`${where}.attack: has not learned "${p.attack}"`);
    }
    for (const i of p.personality.interests)
      if (!ids.interests.has(i)) err(`${where}.personality.interests: unknown interest "${i}"`);
    for (const i of p.personality.habits ?? [])
      if (!ids.idles.has(i)) err(`${where}.personality.habits: unknown habit "${i}"`);
    checkSpecial(ctx, p);
    checkLines(ctx, p);
  }
};

/** What is special about a companion is a skill of nobody else's, that it can use by itself. */
function checkSpecial({ c, err }: CheckContext, p: Companion): void {
  const id = p.special?.skill;
  if (id === undefined) return;
  const where = `companions.${p.id}.special.skill`;
  const skill = c.skills.find((s) => s.id === id);
  if (!skill) return err(`${where}: unknown skill "${id}"`);
  if (skill.job !== undefined)
    err(`${where}: "${id}" belongs to the job "${skill.job}", so others can learn it`);
  if (skill.move && !skill.use) err(`${where}: "${id}" needs a use: when the companion uses it`);
  const other = c.companions.find((x) => x.id !== p.id && x.special?.skill === id);
  if (other) err(`${where}: "${id}" is also what is special about ${other.name}`);
}

/**
 * Lines are recorded, so they have no blank to fill in. They name nobody,
 * since who is in the party depends on the run; only a bond's lines may name
 * the one it is with.
 */
function checkLines({ c, err }: CheckContext, p: Companion): void {
  const people = [...c.presets, ...c.companions];
  const check = (where: string, said: Companion["lines"], friend?: string) => {
    for (const [kind, lines] of Object.entries(said))
      for (const line of lines ?? []) {
        const named = people.find(
          (x) => x.id !== friend && new RegExp(`\\b${x.name}\\b`, "i").test(line),
        );
        if (named)
          err(`${where}.${kind}: "${line}" names ${named.name}, who may not be in the party`);
        if (/[{}]/.test(line))
          err(`${where}.${kind}: "${line}" has a blank to fill in, but it is a recording`);
      }
  };
  check(`companions.${p.id}.lines`, p.lines);
  const bound = new Set<string>();
  for (const [i, bond] of (p.bonds ?? []).entries()) {
    const where = `companions.${p.id}.bonds.${i}`;
    if (!c.companions.some((x) => x.id === bond.companion))
      err(`${where}.companion: unknown companion "${bond.companion}"`);
    if (bond.companion === p.id) err(`${where}.companion: a companion has no bond with itself`);
    if (bound.has(bond.companion)) err(`${where}.companion: "${bond.companion}" is listed twice`);
    bound.add(bond.companion);
    check(`${where}.lines`, bond.lines, bond.companion);
  }
}
