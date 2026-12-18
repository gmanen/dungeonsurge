import type { MaterialCount } from "../schemas/index.ts";
import type { Checker } from "./context.ts";

/**
 * M2 runs: materials, salvage, supplies, loot tables, room templates,
 * territories and `rules.run`. Every check here keeps a generated run
 * playable: rooms point at real fights and loot, loot points at real things,
 * and a territory always has a boss to beat.
 */
export const checkRuns: Checker = ({ c, err, ids }) => {
  const materialRarity = new Map(c.materials.map((m) => [m.id, m.rarity]));

  /** A salvage list: known materials, each listed once. */
  const checkSalvage = (where: string, salvage: readonly MaterialCount[]) => {
    const seen = new Set<string>();
    for (const { material } of salvage) {
      if (!ids.materials.has(material))
        err(`${where}: salvage names unknown material "${material}"`);
      if (seen.has(material)) err(`${where}: salvage lists material "${material}" twice`);
      seen.add(material);
    }
  };

  // Materials.
  for (const m of c.materials) {
    if (!ids.rarities.has(m.rarity)) err(`materials.${m.id}: unknown rarity "${m.rarity}"`);
  }

  // Rarities: what they drop at and what they add when disassembled.
  for (const r of c.rarities) {
    const where = `rarities.${r.id}`;
    checkSalvage(where, r.salvage ?? []);
    for (const { material } of r.salvage ?? []) {
      const rarity = materialRarity.get(material);
      if (rarity !== undefined && rarity !== r.id) {
        err(
          `${where}: salvage material "${material}" is ${rarity}; a rarity's extra salvage is a material of that rarity`,
        );
      }
    }
  }
  if (!c.rarities.some((r) => (r.dropWeight ?? 0) > 0)) {
    err("rarities: no rarity has a dropWeight above 0, so looted gear could never get a rarity");
  }

  // Items: anything looted can be disassembled.
  for (const item of c.items) {
    const where = `items.${item.id}`;
    if (!item.salvage || item.salvage.length === 0) {
      err(`${where}: has no salvage; every item must give materials when disassembled`);
    } else checkSalvage(where, item.salvage);
  }

  // Loot tables.
  for (const t of c.loot) {
    const where = `loot.${t.id}`;
    t.entries.forEach((e, i) => {
      const at = `${where}, entry ${i + 1}`;
      if (e.kind === "material") {
        if (!ids.materials.has(e.material)) err(`${at}: unknown material "${e.material}"`);
        if (e.min > e.max) err(`${at}: min ${e.min} is above max ${e.max}`);
      }
      if (e.kind === "supply" && !ids.supplies.has(e.supply)) {
        err(`${at}: unknown supply "${e.supply}"`);
      }
      if (e.kind === "item") {
        for (const id of e.items ?? []) if (!ids.items.has(id)) err(`${at}: unknown item "${id}"`);
        if (!e.items && c.items.length === 0) err(`${at}: drops any item, but items.json is empty`);
      }
    });
    if (t.entries.every((e) => e.kind === "nothing")) {
      err(`${where}: every entry is "nothing", so the table never gives anything`);
    }
  }

  // Room templates.
  for (const room of c.rooms) {
    const where = `rooms.${room.id}`;
    for (const e of room.encounters ?? []) {
      if (!ids.encounters.has(e)) err(`${where}: unknown encounter "${e}"`);
    }
    if (room.fightLoot !== undefined) {
      if (!ids.loot.has(room.fightLoot))
        err(`${where}: unknown fightLoot table "${room.fightLoot}"`);
      if (!room.encounters)
        err(`${where}: has fightLoot but no encounters, so there is no fight to win it from`);
    }
    if (room.chest) {
      if (!ids.loot.has(room.chest.loot))
        err(`${where}: unknown chest loot table "${room.chest.loot}"`);
      if (room.chest.chance === 0)
        err(`${where}: its chest has chance 0 and never appears; remove it`);
    }
    if (room.boss && !room.encounters) {
      err(`${where}: a boss room needs encounters; the run is completed by winning its fight`);
    }
  }

  // Territories.
  const rooms = new Map(c.rooms.map((r) => [r.id, r]));
  if (c.territories.length === 0) err("territories: a run needs at least one territory");
  for (const t of c.territories) {
    const where = `territories.${t.id}`;
    const entrance = rooms.get(t.entrance);
    if (!entrance) err(`${where}: unknown entrance room "${t.entrance}"`);
    else if (entrance.encounters) {
      err(
        `${where}: the entrance "${t.entrance}" has encounters; the party must arrive in a room without a fight`,
      );
    }
    for (const f of t.forced) {
      if (!ids.rooms.has(f.room)) err(`${where}: unknown forced room "${f.room}"`);
      if (f.room === t.entrance) err(`${where}: the entrance "${f.room}" is also a forced room`);
    }
    for (const f of t.filler) {
      const room = rooms.get(f.room);
      if (!room) err(`${where}: unknown filler room "${f.room}"`);
      else if (room.boss) {
        err(`${where}: filler room "${f.room}" is a boss room; place boss rooms with "forced"`);
      }
      if (f.room === t.entrance) err(`${where}: the entrance "${f.room}" is also a filler room`);
    }
    if (!t.forced.some((f) => rooms.get(f.room)?.boss)) {
      err(`${where}: no forced room is a boss room, so a run here could never be completed`);
    }
    if (t.rooms.min > t.rooms.max)
      err(`${where}: rooms.min ${t.rooms.min} is above rooms.max ${t.rooms.max}`);
    const needed = 1 + t.forced.length + 1;
    if (t.rooms.min < needed) {
      err(
        `${where}: rooms.min is ${t.rooms.min}, but the entrance, ${t.forced.length} forced room(s) and at least one filler room need ${needed}`,
      );
    }
    for (const s of Object.keys(t.supplies)) {
      if (!ids.supplies.has(s)) err(`${where}: starts with unknown supply "${s}"`);
    }
  }

  // Run rules.
  const { injuryRuns } = c.rules.run;
  if (injuryRuns.min > injuryRuns.max) {
    err(`rules.run.injuryRuns: min ${injuryRuns.min} is above max ${injuryRuns.max}`);
  }
};
