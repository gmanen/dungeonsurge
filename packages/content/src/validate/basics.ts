import type { Checker } from "./context.ts";

/** Unique ids in every list, and rarity ordering. */
export const checkBasics: Checker = ({ c, err }) => {
  const lists = {
    stats: c.stats,
    rarities: c.rarities,
    slots: c.slots,
    jobs: c.jobs,
    skills: c.skills,
    statuses: c.statuses,
    terrains: c.terrains,
    looks: c.looks,
    bodies: c.bodies,
    affixes: c.affixes,
    items: c.items,
    monsters: c.monsters,
    families: c.families,
    elites: c.elites,
    encounters: c.encounters,
    presets: c.presets,
    companions: c.companions,
    parties: c.parties,
    crafts: c.crafts,
    materials: c.materials,
    supplies: c.supplies,
    recipes: c.recipes,
    guilds: c.guilds,
    loot: c.loot,
    interests: c.interests,
    idles: c.idles,
    props: c.props,
    shapes: c.shapes,
    scenes: c.scenes,
    biomes: c.biomes,
    rooms: c.rooms,
    receptionists: c.receptionists,
    finds: c.finds,
    traps: c.traps,
    hiding: c.hiding,
    puzzles: c.puzzles,
    events: c.events,
    territories: c.territories,
  };
  for (const [name, list] of Object.entries(lists)) {
    const seen = new Set<string>();
    for (const { id } of list) {
      if (seen.has(id)) err(`${name}: duplicate id "${id}"`);
      seen.add(id);
    }
  }

  // Affix counts never decrease as rarity goes up (D12, D19).
  c.rarities.forEach((r, i) => {
    const prev = c.rarities[i - 1];
    if (prev && r.affixCount < prev.affixCount) {
      err(`rarities: "${r.id}" has fewer affixes than "${prev.id}" (list is ordered low to high)`);
    }
  });
};
