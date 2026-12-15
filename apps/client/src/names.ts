/** Builds the `Names` the log needs from the game data and the fight as currently shown. */
import type { Content } from "@dungeonsurge/content";
import { unitAt, type CombatState } from "@dungeonsurge/core";
import { resourceName, skillName, statusName, terrainName } from "./describe.ts";
import { unitLabels } from "./labels.ts";
import type { Names } from "./log.ts";

export function createNames(content: Content, view: CombatState): Names {
  const labels = unitLabels(Object.values(view.units));
  const unit = (id: string): string => labels.get(id)?.name ?? id;
  return {
    unit,
    skill: (id) => skillName(content, id),
    status: (id) => statusName(content, id),
    terrain: (id) => terrainName(content, id),
    resource: (id) => resourceName(content, id),
    unitAt: (hex) => {
      const found = unitAt(view, hex);
      return found ? unit(found.id) : undefined;
    },
    isUnit: (id) => id in view.units,
    mana: (id) => view.units[id]?.mana,
    hasFlag: (id, flag) =>
      view.units[id]?.statuses.some((s) => (s.flags as string[] | undefined)?.includes(flag)) ??
      false,
  };
}
