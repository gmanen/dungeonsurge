/**
 * What companions find for their own craft (Guillaume, 28 Dec 2026): the reward for taking them along into a
 * dungeon that is fuller for it. The numbers are in `rules.run.craftFinds`.
 */
import { indexContent } from "@dungeonsurge/content";
import { addCounts, rarityWeight } from "./loot.ts";
import type { Ctx } from "./shared.ts";
import type { RunEvent } from "./types.ts";
import { pickWeighted } from "./weighted.ts";

type Find = Extract<RunEvent, { type: "craftFound" }>["finds"][number];

/**
 * Every companion on their feet looks around once, and may find materials their craft works with: the rarer ones
 * more often the harder the run. Only in a run fitted to its party, so never where newcomers go in.
 */
export function searchForCraft(ctx: Ctx): void {
  const { content, s, rng } = ctx;
  const { scale } = s;
  if (!scale) return;
  const { chance, count } = content.rules.run.craftFinds;
  const rarities = indexContent(content).rarities;
  const finds: Find[] = [];
  s.party.forEach(({ build, downed }, member) => {
    const { craft } = build;
    if (member === 0 || downed || craft === undefined) return;
    const useful = content.materials.filter((m) => m.crafts.includes(craft));
    if (useful.length === 0 || !rng.chance(chance)) return;
    let materials: Record<string, number> = {};
    for (let n = rng.int(count.min, Math.max(count.min, count.max)); n > 0; n--) {
      const found = pickWeighted(rng, useful, (m) => {
        const rarity = rarities.get(m.rarity);
        return rarity ? rarityWeight(rarity, scale.rarity) : 0;
      });
      materials = addCounts(materials, { [found.id]: 1 });
    }
    finds.push({ member, materials });
  });
  if (finds.length === 0) return;
  s.pack = {
    ...s.pack,
    materials: finds.reduce((all, { materials }) => addCounts(all, materials), s.pack.materials),
  };
  ctx.events.push({ type: "craftFound", finds });
}
