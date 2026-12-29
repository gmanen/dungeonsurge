import type { Content } from "../schemas/index.ts";

/** Shared lookups handed to every checker. */
export interface CheckContext {
  readonly c: Content;
  /** Records one problem, written for a person editing the data. */
  readonly err: (message: string) => void;
  readonly ids: {
    readonly stats: ReadonlySet<string>;
    readonly rarities: ReadonlySet<string>;
    readonly slots: ReadonlySet<string>;
    readonly jobs: ReadonlySet<string>;
    readonly skills: ReadonlySet<string>;
    readonly statuses: ReadonlySet<string>;
    readonly terrains: ReadonlySet<string>;
    readonly looks: ReadonlySet<string>;
    readonly affixes: ReadonlySet<string>;
    readonly items: ReadonlySet<string>;
    readonly weapons: ReadonlySet<string>;
    readonly monsters: ReadonlySet<string>;
    readonly arenas: ReadonlySet<string>;
    readonly encounters: ReadonlySet<string>;
    readonly presets: ReadonlySet<string>;
    readonly companions: ReadonlySet<string>;
    readonly parties: ReadonlySet<string>;
    readonly crafts: ReadonlySet<string>;
    readonly materials: ReadonlySet<string>;
    readonly supplies: ReadonlySet<string>;
    readonly recipes: ReadonlySet<string>;
    readonly guilds: ReadonlySet<string>;
    readonly loot: ReadonlySet<string>;
    readonly interests: ReadonlySet<string>;
    readonly idles: ReadonlySet<string>;
    readonly props: ReadonlySet<string>;
    readonly shapes: ReadonlySet<string>;
    readonly scenes: ReadonlySet<string>;
    readonly biomes: ReadonlySet<string>;
    readonly rooms: ReadonlySet<string>;
    readonly finds: ReadonlySet<string>;
    readonly traps: ReadonlySet<string>;
    readonly hiding: ReadonlySet<string>;
    readonly puzzles: ReadonlySet<string>;
    readonly events: ReadonlySet<string>;
    readonly territories: ReadonlySet<string>;
  };
  /** Reports unknown stat ids used as keys of a stat map. */
  readonly checkStatMap: (where: string, map: Record<string, number> | undefined) => void;
}

/** A checker looks at one area of the data and reports problems through `ctx.err`. */
export type Checker = (ctx: CheckContext) => void;

export function createContext(c: Content, err: (message: string) => void): CheckContext {
  const set = (list: readonly { id: string }[]) => new Set(list.map((x) => x.id));
  const ids = {
    stats: set(c.stats),
    rarities: set(c.rarities),
    slots: set(c.slots),
    jobs: set(c.jobs),
    skills: set(c.skills),
    statuses: set(c.statuses),
    terrains: set(c.terrains),
    looks: set(c.looks),
    affixes: set(c.affixes),
    items: set(c.items),
    weapons: set(c.weapons),
    monsters: set(c.monsters),
    arenas: set(c.arenas),
    encounters: set(c.encounters),
    presets: set(c.presets),
    companions: set(c.companions),
    parties: set(c.parties),
    crafts: set(c.crafts),
    materials: set(c.materials),
    supplies: set(c.supplies),
    recipes: set(c.recipes),
    guilds: set(c.guilds),
    loot: set(c.loot),
    interests: set(c.interests),
    idles: set(c.idles),
    props: set(c.props),
    shapes: set(c.shapes),
    scenes: set(c.scenes),
    biomes: set(c.biomes),
    rooms: set(c.rooms),
    finds: set(c.finds),
    traps: set(c.traps),
    hiding: set(c.hiding),
    puzzles: set(c.puzzles),
    events: set(c.events),
    territories: set(c.territories),
  };
  return {
    c,
    err,
    ids,
    checkStatMap: (where, map) => {
      for (const key of Object.keys(map ?? {})) {
        if (!ids.stats.has(key)) err(`${where}: unknown stat "${key}"`);
      }
    },
  };
}
