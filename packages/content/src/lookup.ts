import { readyBuilds } from "./companions.ts";
import type { CharacterBuild, Content } from "./schemas/index.ts";

type ById<T> = ReadonlyMap<string, T>;

/** Every list of the game data as a map by id. */
export interface ContentIndex {
  readonly stats: ById<Content["stats"][number]>;
  readonly rarities: ById<Content["rarities"][number]>;
  readonly slots: ById<Content["slots"][number]>;
  readonly jobs: ById<Content["jobs"][number]>;
  readonly skills: ById<Content["skills"][number]>;
  readonly statuses: ById<Content["statuses"][number]>;
  readonly terrains: ById<Content["terrains"][number]>;
  readonly looks: ById<Content["looks"][number]>;
  readonly affixes: ById<Content["affixes"][number]>;
  readonly items: ById<Content["items"][number]>;
  readonly weapons: ById<Content["weapons"][number]>;
  readonly monsters: ById<Content["monsters"][number]>;
  readonly arenas: ById<Content["arenas"][number]>;
  readonly families: ById<Content["families"][number]>;
  readonly elites: ById<Content["elites"][number]>;
  readonly encounters: ById<Content["encounters"][number]>;
  readonly companions: ById<Content["companions"][number]>;
  /** Every ready-made build: the presets of the player's character and the companions. */
  readonly builds: ById<CharacterBuild>;
  readonly parties: ById<Content["parties"][number]>;
  readonly crafts: ById<Content["crafts"][number]>;
  readonly materials: ById<Content["materials"][number]>;
  readonly supplies: ById<Content["supplies"][number]>;
  readonly recipes: ById<Content["recipes"][number]>;
  readonly guilds: ById<Content["guilds"][number]>;
  readonly loot: ById<Content["loot"][number]>;
  readonly interests: ById<Content["interests"][number]>;
  readonly idles: ById<Content["idles"][number]>;
  readonly props: ById<Content["props"][number]>;
  readonly shapes: ById<Content["shapes"][number]>;
  readonly scenes: ById<Content["scenes"][number]>;
  readonly biomes: ById<Content["biomes"][number]>;
  readonly rooms: ById<Content["rooms"][number]>;
  readonly finds: ById<Content["finds"][number]>;
  readonly traps: ById<Content["traps"][number]>;
  readonly hiding: ById<Content["hiding"][number]>;
  readonly puzzles: ById<Content["puzzles"][number]>;
  readonly events: ById<Content["events"][number]>;
  readonly meetings: ById<Content["meetings"][number]>;
  readonly receptionists: ById<Content["receptionists"][number]>;
  readonly territories: ById<Content["territories"][number]>;
  readonly difficulties: ById<Content["difficulties"][number]>;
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
      statuses: byId(content.statuses),
      terrains: byId(content.terrains),
      looks: byId(content.looks),
      affixes: byId(content.affixes),
      items: byId(content.items),
      weapons: byId(content.weapons),
      monsters: byId(content.monsters),
      arenas: byId(content.arenas),
      families: byId(content.families),
      elites: byId(content.elites),
      encounters: byId(content.encounters),
      companions: byId(content.companions),
      builds: byId(readyBuilds(content)),
      parties: byId(content.parties),
      crafts: byId(content.crafts),
      materials: byId(content.materials),
      supplies: byId(content.supplies),
      recipes: byId(content.recipes),
      guilds: byId(content.guilds),
      loot: byId(content.loot),
      interests: byId(content.interests),
      idles: byId(content.idles),
      props: byId(content.props),
      shapes: byId(content.shapes),
      scenes: byId(content.scenes),
      biomes: byId(content.biomes),
      rooms: byId(content.rooms),
      finds: byId(content.finds),
      traps: byId(content.traps),
      hiding: byId(content.hiding),
      puzzles: byId(content.puzzles),
      events: byId(content.events),
      meetings: byId(content.meetings),
      receptionists: byId(content.receptionists),
      territories: byId(content.territories),
      difficulties: byId(content.difficulties),
      evolvedBy: new Map(
        content.skills.flatMap((s) => (s.evolves ? [[s.evolves, s] as const] : [])),
      ),
    };
    cache.set(content, index);
  }
  return index;
}
