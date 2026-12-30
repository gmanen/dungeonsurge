import type { MaterialCount } from "../schemas/index.ts";
import type { Checker } from "./context.ts";

/** Crafts, guilds, prices and recipes: everything named exists, and nobody gets rich by walking to and fro. */
export const checkTrade: Checker = ({ c, err, ids }) => {
  // Crafts.
  for (const { id, player } of c.crafts)
    if (
      !player &&
      !c.companions.some((p) => p.craft === id) &&
      !c.guilds.some((g) => g.craft === id)
    )
      err(`crafts.${id}: no guild and no companion has this craft`);
  if (c.crafts.filter((k) => k.player).length !== 1)
    err("crafts: exactly one of them is the player's own (D4)");
  const own = new Set(c.crafts.filter((k) => k.player).map((k) => k.id));

  // Who and what belongs to a craft.
  for (const m of c.materials) {
    for (const id of m.crafts)
      if (!ids.crafts.has(id)) err(`materials.${m.id}: unknown craft "${id}"`);
    if (new Set(m.crafts).size < m.crafts.length) err(`materials.${m.id}: lists a craft twice`);
  }
  for (const { id } of c.crafts)
    if (!c.materials.some((m) => m.crafts.includes(id)))
      err(`crafts.${id}: no material is of any use to it`);
  for (const p of c.companions) {
    if (!ids.crafts.has(p.craft)) err(`companions.${p.id}.craft: unknown craft "${p.craft}"`);
    else if (own.has(p.craft))
      err(
        `companions.${p.id}.craft: "${p.craft}" is the player's own craft, not a companion's (D4)`,
      );
  }

  for (const p of c.presets)
    if (p.craft) err(`presets.${p.id}: has a craft, but only companions have one (D4)`);

  // Guilds.
  /** The least anybody asks for a material, and the most anybody pays. */
  const asked = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const g of c.guilds) {
    const where = `guilds.${g.id}`;
    if (!ids.crafts.has(g.craft)) err(`${where}: unknown craft "${g.craft}"`);
    const seen = new Set<string>();
    for (const ware of g.quartermaster.sells) {
      const id =
        ware.kind === "item" ? ware.item : ware.kind === "supply" ? ware.supply : ware.material;
      const list = { item: ids.items, supply: ids.supplies, material: ids.materials }[ware.kind];
      if (!list.has(id)) err(`${where}: sells unknown ${ware.kind} "${id}"`);
      if (seen.has(`${ware.kind} ${id}`)) err(`${where}: sells ${ware.kind} "${id}" twice`);
      seen.add(`${ware.kind} ${id}`);
      if (ware.kind === "item" && c.items.some((i) => i.id === id && i.unique))
        err(`${where}: "${id}" is one of a kind, so it is not for sale`);
      if (ware.kind === "material") asked.set(id, Math.min(ware.price, asked.get(id) ?? Infinity));
    }
    const bought = new Set<string>();
    for (const { material, price } of g.quartermaster.buys) {
      if (!ids.materials.has(material)) err(`${where}: buys unknown material "${material}"`);
      if (bought.has(material)) err(`${where}: buys material "${material}" twice`);
      bought.add(material);
      paid.set(material, Math.max(price, paid.get(material) ?? 0));
    }
  }
  for (const [material, price] of paid)
    if (price >= (asked.get(material) ?? Infinity))
      err(
        `guilds: "${material}" is bought for ${price} and sold for ${asked.get(material)}, so money could be made by walking to and fro`,
      );
  const worth = (parts: readonly MaterialCount[]): number =>
    parts.reduce((sum, { material, count }) => sum + count * (paid.get(material) ?? 0), 0);
  for (const g of c.guilds)
    for (const ware of g.quartermaster.sells) {
      if (ware.kind !== "item") continue;
      const parts = worth(c.items.find((i) => i.id === ware.item)?.salvage ?? []);
      if (parts >= ware.price)
        err(
          `guilds.${g.id}: "${ware.item}" costs ${ware.price}, but taken apart its materials are bought for ${parts}`,
        );
    }

  // Recipes.
  for (const r of c.recipes) {
    const where = `recipes.${r.id}`;
    if (!ids.crafts.has(r.craft)) err(`${where}: unknown craft "${r.craft}"`);
    else if (!own.has(r.craft) && !c.guilds.some((g) => g.craft === r.craft))
      err(`${where}: no guild keeps this craft, so nobody could make it`);
    else if (!c.crafts.some((k) => k.id === r.craft && k.page))
      err(`crafts.${r.craft}: has recipes, but no title for their page (\`page\`)`);
    const seen = new Set<string>();
    for (const { material } of r.needs) {
      if (!ids.materials.has(material)) err(`${where}: needs unknown material "${material}"`);
      if (seen.has(material)) err(`${where}: needs material "${material}" twice`);
      seen.add(material);
    }
    const { makes } = r;
    if (makes.kind === "supply") {
      if (!ids.supplies.has(makes.supply)) err(`${where}: makes unknown supply "${makes.supply}"`);
      continue;
    }
    const item = c.items.find((i) => i.id === makes.item);
    if (!item) err(`${where}: makes unknown item "${makes.item}"`);
    if (item?.unique) err(`${where}: "${item.id}" is one of a kind, so nobody can make another`);
    for (const { material, count } of item?.salvage ?? [])
      if (count > (r.needs.find((n) => n.material === material)?.count ?? 0))
        err(`${where}: taken apart, "${makes.item}" gives more ${material} than it takes to make`);
  }
};
