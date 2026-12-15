import type { Checker } from "./context.ts";

/**
 * Preset builds and parties: references only. Whether a build is LEGAL
 * (points, prerequisites, slots...) is a game rule, checked by the rules core
 * (`validateBuild`) and by a test that runs it on every preset.
 */
export const checkBuilds: Checker = ({ c, err, ids }) => {
  for (const b of c.presets) {
    const where = `presets.${b.id}`;
    for (const j of b.jobs) if (!ids.jobs.has(j)) err(`${where}: unknown job "${j}"`);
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
  for (const p of c.parties) {
    for (const m of p.members) {
      if (!ids.presets.has(m)) err(`parties.${p.id}: unknown preset "${m}"`);
    }
    if (p.members.length > c.rules.party.size) {
      err(`parties.${p.id}: ${p.members.length} members, but a party holds ${c.rules.party.size}`);
    }
  }
};
