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
    readonly resources: ReadonlySet<string>;
    readonly statuses: ReadonlySet<string>;
    readonly terrains: ReadonlySet<string>;
    readonly affixes: ReadonlySet<string>;
    readonly items: ReadonlySet<string>;
    readonly monsters: ReadonlySet<string>;
    readonly encounters: ReadonlySet<string>;
    readonly presets: ReadonlySet<string>;
    readonly parties: ReadonlySet<string>;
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
    resources: set(c.resources),
    statuses: set(c.statuses),
    terrains: set(c.terrains),
    affixes: set(c.affixes),
    items: set(c.items),
    monsters: set(c.monsters),
    encounters: set(c.encounters),
    presets: set(c.presets),
    parties: set(c.parties),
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
