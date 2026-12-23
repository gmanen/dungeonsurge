import { buildHolder } from "../jobs.ts";
import type { CharacterBuild } from "../schemas/index.ts";
import type { CheckContext, Checker } from "./context.ts";

/** What a build names exists. */
export function checkBuild({ err, ids }: CheckContext, where: string, b: CharacterBuild): void {
  for (const s of Object.keys(b.skills)) {
    if (!ids.skills.has(s)) err(`${where}: unknown skill "${s}"`);
  }
  for (const s of b.loadout) if (!ids.skills.has(s)) err(`${where}: unknown skill "${s}"`);
  for (const e of b.equipment) {
    if (!ids.items.has(e.item)) err(`${where}: unknown item "${e.item}"`);
    if (!ids.rarities.has(e.rarity)) err(`${where}: unknown rarity "${e.rarity}"`);
    for (const a of e.affixes) if (!ids.affixes.has(a)) err(`${where}: unknown affix "${a}"`);
  }
}

/**
 * Preset builds and parties: references only. Whether a build is LEGAL
 * (points, prerequisites, slots...) is a game rule, checked by the rules core
 * (`validateBuild`) and by a test that runs it on every preset.
 */
export const checkBuilds: Checker = (ctx) => {
  const { c, err, ids } = ctx;
  for (const b of c.presets) {
    const where = `presets.${b.id}`;
    for (const j of b.jobs) if (!ids.jobs.has(j)) err(`${where}: unknown job "${j}"`);
    checkBuild(ctx, where, b);
    if (buildHolder(c, b) === "companion")
      err(`${where}: holds a companion job; companions go in companions.json`);
    if (b.personality || b.special !== undefined)
      err(`${where}: only companions have a personality or a special skill`);
  }
  for (const p of c.parties) {
    const where = `parties.${p.id}`;
    if (ids.companions.has(p.leader)) err(`${where}: the leader "${p.leader}" is a companion`);
    else if (!ids.presets.has(p.leader)) err(`${where}: unknown preset "${p.leader}"`);
    for (const id of p.companions) {
      if (ids.presets.has(id))
        err(`${where}: "${id}" is not a companion (D21: the player controls one character)`);
      else if (!ids.companions.has(id)) err(`${where}: unknown companion "${id}"`);
    }
    if (new Set(p.companions).size !== p.companions.length) {
      err(`${where}: lists a companion twice`);
    }
    const size = 1 + p.companions.length;
    if (size > c.rules.party.size) {
      err(`${where}: ${size} members, but a party holds ${c.rules.party.size}`);
    }
  }
};
