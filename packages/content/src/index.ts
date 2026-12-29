import stats from "../data/stats.json" with { type: "json" };
import rarities from "../data/rarities.json" with { type: "json" };
import slots from "../data/slots.json" with { type: "json" };
import jobs from "../data/jobs.json" with { type: "json" };
import skills from "../data/skills.json" with { type: "json" };
import affixes from "../data/affixes.json" with { type: "json" };
import items from "../data/items.json" with { type: "json" };
import weapons from "../data/weapons.json" with { type: "json" };
import monsters from "../data/monsters.json" with { type: "json" };
import combat from "../data/combat.json" with { type: "json" };
import sounds from "../data/sounds.json" with { type: "json" };
import receptionists from "../data/receptionists.json" with { type: "json" };
import registration from "../data/registration.json" with { type: "json" };
import quests from "../data/quests.json" with { type: "json" };
import rules from "../data/rules.json" with { type: "json" };
import statuses from "../data/statuses.json" with { type: "json" };
import terrains from "../data/terrains.json" with { type: "json" };
import arenas from "../data/arenas.json" with { type: "json" };
import looks from "../data/looks.json" with { type: "json" };
import families from "../data/families.json" with { type: "json" };
import elites from "../data/elites.json" with { type: "json" };
import encounters from "../data/encounters.json" with { type: "json" };
import presets from "../data/presets.json" with { type: "json" };
import companions from "../data/companions.json" with { type: "json" };
import parties from "../data/parties.json" with { type: "json" };
import crafts from "../data/crafts.json" with { type: "json" };
import recipes from "../data/recipes.json" with { type: "json" };
import guilds from "../data/guilds.json" with { type: "json" };
import materials from "../data/materials.json" with { type: "json" };
import supplies from "../data/supplies.json" with { type: "json" };
import loot from "../data/loot.json" with { type: "json" };
import idles from "../data/idles.json" with { type: "json" };
import interests from "../data/interests.json" with { type: "json" };
import props from "../data/props.json" with { type: "json" };
import bodies from "../data/bodies.json" with { type: "json" };
import biomes from "../data/biomes.json" with { type: "json" };
import scenes from "../data/scenes.json" with { type: "json" };
import shapes from "../data/shapes.json" with { type: "json" };
import rooms from "../data/rooms.json" with { type: "json" };
import finds from "../data/finds.json" with { type: "json" };
import traps from "../data/traps.json" with { type: "json" };
import hiding from "../data/hiding.json" with { type: "json" };
import puzzles from "../data/puzzles.json" with { type: "json" };
import events from "../data/events.json" with { type: "json" };
import meetings from "../data/meetings.json" with { type: "json" };
import territories from "../data/territories.json" with { type: "json" };
import difficulties from "../data/difficulties.json" with { type: "json" };
import type { Content } from "./schemas/index.ts";
import { validateContent } from "./validate/index.ts";

export * from "./schemas/index.ts";
export * from "./validate/index.ts";
export * from "./jobs.ts";
export * from "./companions.ts";
export * from "./parties.ts";
export * from "./scaling.ts";
export * from "./lookup.ts";
export * from "./combos.ts";
export * from "./voices.ts";
export * from "./shape.ts";
export * from "./drafts.ts";
export * from "./outline.ts";
export * from "./town.ts";
export * from "./finds.ts";
export * from "./money.ts";
export * from "./finds.ts";
export * from "./places.ts";
export * from "./families.ts";

/** The raw data files, unvalidated. One key per file in data/. */
export const rawContent = {
  stats,
  rarities,
  slots,
  jobs,
  skills,
  statuses,
  terrains,
  looks,
  bodies,
  affixes,
  items,
  weapons,
  monsters,
  arenas,
  families,
  elites,
  encounters,
  presets,
  companions,
  parties,
  crafts,
  materials,
  supplies,
  recipes,
  guilds,
  loot,
  interests,
  idles,
  props,
  shapes,
  scenes,
  biomes,
  rooms,
  finds,
  hiding,
  traps,
  puzzles,
  events,
  meetings,
  territories,
  difficulties,
  combat,
  sounds,
  receptionists,
  registration,
  quests,
  rules,
};

/** Loads and validates the game data. Throws with every issue listed if it's invalid. */
export function loadContent(): Content {
  const result = validateContent(rawContent);
  if (!result.ok) {
    throw new Error(`Invalid game data:\n- ${result.issues.join("\n- ")}`);
  }
  return result.content;
}
