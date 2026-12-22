import type { Content } from "./schemas/index.ts";

type ById<T> = ReadonlyMap<string, T>;

/** Every list of the game data as a map by id. */
export interface ContentIndex {
  readonly stats: ById<Content["stats"][number]>;
  readonly rarities: ById<Content["rarities"][number]>;
  readonly slots: ById<Content["slots"][number]>;
  readonly jobs: ById<Content["jobs"][number]>;
  readonly skills: ById<Content["skills"][number]>;
  readonly resources: ById<Content["resources"][number]>;
  readonly statuses: ById<Content["statuses"][number]>;
  readonly terrains: ById<Content["terrains"][number]>;
  readonly affixes: ById<Content["affixes"][number]>;
  readonly items: ById<Content["items"][number]>;
  readonly monsters: ById<Content["monsters"][number]>;
  readonly encounters: ById<Content["encounters"][number]>;
  readonly presets: ById<Content["presets"][number]>;
  readonly parties: ById<Content["parties"][number]>;
  readonly materials: ById<Content["materials"][number]>;
  readonly supplies: ById<Content["supplies"][number]>;
  readonly loot: ById<Content["loot"][number]>;
  readonly interests: ById<Content["interests"][number]>;
  readonly idles: ById<Content["idles"][number]>;
  readonly props: ById<Content["props"][number]>;
  readonly biomes: ById<Content["biomes"][number]>;
  readonly rooms: ById<Content["rooms"][number]>;
  readonly territories: ById<Content["territories"][number]>;
  /** Skill id -> the skill that evolves (replaces) it, if any (D7). */
  readonly evolvedBy: ById<Content["skills"][number]>;
}

const cache = new WeakMap<Content, ContentIndex>();

/** Lookup maps for a content object, built once per object. */
export function indexContent(content: Content): ContentIndex {
  let index = cache.get(content);
  if (!index) {
    const byId = <T extends { id: string }>(list: readonly T[]) =>
      new Map(list.map((x) => [x.id, x]));
    index = {
      stats: byId(content.stats),
      rarities: byId(content.rarities),
      slots: byId(content.slots),
      jobs: byId(content.jobs),
      skills: byId(content.skills),
      resources: byId(content.resources),
      statuses: byId(content.statuses),
      terrains: byId(content.terrains),
      affixes: byId(content.affixes),
      items: byId(content.items),
      monsters: byId(content.monsters),
      encounters: byId(content.encounters),
      presets: byId(content.presets),
      parties: byId(content.parties),
      materials: byId(content.materials),
      supplies: byId(content.supplies),
      loot: byId(content.loot),
      interests: byId(content.interests),
      idles: byId(content.idles),
      props: byId(content.props),
      biomes: byId(content.biomes),
      rooms: byId(content.rooms),
      territories: byId(content.territories),
      evolvedBy: new Map(
        content.skills.flatMap((s) => (s.evolves ? [[s.evolves, s] as const] : [])),
      ),
    };
    cache.set(content, index);
  }
  return index;
}
