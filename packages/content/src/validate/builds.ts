import { buildHolder } from "../jobs.ts";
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
  const presets = new Map(c.presets.map((b) => [b.id, b]));
  for (const p of c.parties) {
    const where = `parties.${p.id}`;
    const leader = presets.get(p.leader);
    if (!leader) err(`${where}: unknown preset "${p.leader}"`);
    else if (buildHolder(c, leader) !== "player") {
      err(`${where}: the leader "${p.leader}" is a companion build`);
    }
    for (const id of p.companions) {
      const companion = presets.get(id);
      if (!companion) err(`${where}: unknown preset "${id}"`);
      else if (buildHolder(c, companion) !== "companion") {
        err(`${where}: "${id}" is not a companion build (D21: the player controls one character)`);
      }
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
