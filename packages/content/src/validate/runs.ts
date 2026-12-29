import type { MaterialCount } from "../schemas/index.ts";
import { FRONT_BITE, frontBite, holdsFurniture, shapeHexes } from "../outline.ts";
import type { Checker } from "./context.ts";

/**
 * M2 runs: materials, salvage, supplies, loot tables, interests, props,
 * biomes, room templates, territories, companion personalities and
 * `rules.run`. Every check here keeps a generated run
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
    if (item.unique) {
      if (item.salvage) err(`${where}: is one of a kind, so it gives no salvage`);
    } else if (!item.salvage || item.salvage.length === 0) {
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
        for (const id of e.items ?? []) {
          if (!ids.items.has(id)) err(`${at}: unknown item "${id}"`);
          if (c.items.some((item) => item.id === id && item.unique))
            err(`${at}: "${id}" is one of a kind, so it is never found by chance`);
        }
        if (!e.items && c.items.length === 0) err(`${at}: drops any item, but items.json is empty`);
      }
    });
    for (const sure of t.always ?? []) {
      if ("supply" in sure) {
        if (!ids.supplies.has(sure.supply))
          err(`${where}: always holds unknown supply "${sure.supply}"`);
      } else if (!ids.items.has(sure.item)) {
        err(`${where}: always holds unknown item "${sure.item}"`);
      } else if (c.rarities.find((r) => r.id === sure.rarity)?.affixCount !== sure.affixes.length) {
        err(`${where}: its ${sure.item} has the wrong number of affixes for its rarity`);
      }
    }
    if (t.entries.every((e) => e.kind === "nothing")) {
      err(`${where}: every entry is "nothing", so the table never gives anything`);
    }
  }

  // Interests: lines companions say. {name} is the companion, {prop} the prop.
  for (const i of c.interests) {
    i.lines.forEach((line, n) => {
      const at = `interests.${i.id}, line ${n + 1}`;
      if (!line.includes("{name}")) {
        err(`${at}: never says {name}, so nobody would know which companion did it`);
      }
      for (const [, key] of line.matchAll(/\{([^}]*)\}/g)) {
        if (key !== "name" && key !== "prop") {
          err(`${at}: unknown placeholder {${key}}; a line can use {name} and {prop}`);
        }
      }
    });
  }

  // What companions do at rest.
  for (const i of c.idles) {
    const { min, max } = i.seconds;
    if (min > max) err(`idles.${i.id}: seconds.min ${min} is above seconds.max ${max}`);
  }
  if (c.idles.some((i) => i.warmth) && !c.props.some((p) => p.warm)) {
    err("idles: one is done beside a warm prop, but no prop is warm");
  }

  // Props.
  const props = new Map(c.props.map((p) => [p.id, p]));
  const { explore } = c.rules.run;
  for (const p of c.props) {
    const where = `props.${p.id}`;
    if (p.chest && !ids.loot.has(p.chest.loot)) {
      err(`${where}: unknown chest loot table "${p.chest.loot}"`);
    }
    if (p.chest && p.camp) {
      err(`${where}: is both a chest and a camp; a prop is opened or rested at, not both`);
    }
    for (const i of p.interests ?? []) {
      if (!ids.interests.has(i)) err(`${where}: unknown interest "${i}"`);
    }
    if (p.light && p.light.radius > explore.sightRange) {
      err(
        `${where}: lights ${p.light.radius} hexes, beyond the party's sight range of ${explore.sightRange}`,
      );
    }
  }

  // Biomes.
  for (const b of c.biomes) {
    const where = `biomes.${b.id}`;
    const camp = c.arenas.find((a) => a.id === b.camp);
    if (!camp) err(`${where}: unknown camp "${b.camp}"`);
    else if (camp.biome !== b.id)
      err(`${where}: its camp "${b.camp}" is a place of the biome "${camp.biome}"`);
    for (const { prop } of b.props) {
      if (!ids.props.has(prop)) err(`${where}: unknown prop "${prop}"`);
    }
    for (const id of b.lights) {
      const prop = props.get(id);
      if (!prop) err(`${where}: unknown light prop "${id}"`);
      else if (!prop.light) err(`${where}: light prop "${id}" gives no light`);
    }
    if (b.propsPerRoom.min > b.propsPerRoom.max) {
      err(
        `${where}: propsPerRoom.min ${b.propsPerRoom.min} is above propsPerRoom.max ${b.propsPerRoom.max}`,
      );
    }
    const { collapse, ...layout } = b.layout;
    for (const [name, range] of [
      ["corridorLength", layout.corridorLength],
      ["wear", layout.wear],
      ["wearBroken", layout.wearBroken],
      ["collapse.ways", collapse.ways],
      ["collapse.deadEnds", collapse.deadEnds],
    ] as const) {
      if (range.min > range.max)
        err(`${where}: layout.${name}.min ${range.min} is above its max ${range.max}`);
    }
    const heap = props.get(collapse.prop);
    if (!heap) err(`${where}: unknown collapse prop "${collapse.prop}"`);
    else if (!heap.blocksMove || !heap.blocksSight)
      err(`${where}: collapse prop "${collapse.prop}" must block both the way and the view`);
    const lamp = props.get(collapse.light);
    if (!lamp?.light || lamp.blocksMove)
      err(`${where}: collapse light "${collapse.light}" must give light and leave the way free`);
    for (const { prop } of collapse.around) {
      const loose = props.get(prop);
      if (!loose) err(`${where}: unknown prop "${prop}" around a collapse`);
      else if (loose.blocksMove)
        err(`${where}: "${prop}" around a collapse must leave the way free`);
    }
  }

  // Outlines of rooms.
  for (const s of c.shapes) {
    for (const part of [...s.floor, ...(s.rock ?? [])]) {
      for (const axis of ["q", "r", "s"] as const) {
        if (part[axis].from > part[axis].to)
          err(`shapes.${s.id}: ${axis} runs from ${part[axis].from} down to ${part[axis].to}`);
      }
    }
    const hexes = shapeHexes(s, 0);
    if (hexes.length === 0) err(`shapes.${s.id}: has no floor`);
    else if (frontBite(hexes) > FRONT_BITE)
      err(
        `shapes.${s.id}: rock takes a bite ${frontBite(hexes)} hexes deep out of its front, where only the dark would show; put it at the back`,
      );
  }

  // Scenes.
  for (const s of c.scenes) {
    const where = `scenes.${s.id}`;
    const taken = new Set<string>();
    for (const { prop: id, at, wall } of s.pieces) {
      const prop = props.get(id);
      if (!prop) err(`${where}: unknown prop "${id}"`);
      else if (prop.chest || prop.camp)
        err(`${where}: "${id}" is a chest or a camp, which only a room places`);
      const spot = `${at.q},${at.r}`;
      if (taken.has(spot)) err(`${where}: two pieces at ${spot}`);
      taken.add(spot);
      if (wall && s.place === "open")
        err(`${where}: "${id}" needs a wall, but the scene stands in the open`);
      if (wall && s.place === "wall" && at.r !== 0)
        err(`${where}: "${id}" needs the wall, so it must be in the row along it (r 0)`);
    }
  }

  // Exploring.
  const { rest } = c.rules.run.explore.roam;
  if (rest.min > rest.max) {
    err(`rules.run.explore.roam: rest.min ${rest.min} is above rest.max ${rest.max}`);
  }

  // Room templates.
  const encounters = new Map(c.encounters.map((e) => [e.id, e]));
  /** Hexes in a room of this radius: the centre and its rings. */
  const hexesWithin = (r: number) => 1 + 3 * r * (r + 1);
  for (const room of c.rooms) {
    const where = `rooms.${room.id}`;
    if (room.radius.min > room.radius.max) {
      err(`${where}: radius.min ${room.radius.min} is above radius.max ${room.radius.max}`);
    }
    for (const e of room.encounters ?? []) {
      const encounter = encounters.get(e);
      if (!encounter) err(`${where}: unknown encounter "${e}"`);
      else if (encounter.monsters.length > hexesWithin(room.radius.max)) {
        err(
          `${where}: encounter "${e}" has ${encounter.monsters.length} monsters, more than the ${hexesWithin(room.radius.max)} hexes of a room of radius ${room.radius.max}`,
        );
      }
    }
    if (room.fightLoot !== undefined) {
      if (!ids.loot.has(room.fightLoot))
        err(`${where}: unknown fightLoot table "${room.fightLoot}"`);
      if (!room.encounters)
        err(`${where}: has fightLoot but no encounters, so there is no fight to win it from`);
    }
    if (room.chest) {
      const prop = props.get(room.chest.prop);
      if (!prop) err(`${where}: unknown chest prop "${room.chest.prop}"`);
      else if (!prop.chest) err(`${where}: chest prop "${room.chest.prop}" cannot be opened`);
      if (room.chest.chance === 0)
        err(`${where}: its chest has chance 0 and never appears; remove it`);
      const at = room.chest.at;
      if (at && Math.max(Math.abs(at.q), Math.abs(at.r), Math.abs(at.q + at.r)) > room.radius.min)
        err(`${where}: its chest at ${at.q},${at.r} is outside the room`);
    }
    if (room.again !== undefined) {
      const other = c.rooms.find((r) => r.id === room.again);
      if (!other) err(`${where}: unknown room "${room.again}" for when it comes up again`);
      else if (other === room) err(`${where}: comes up again as itself`);
      else if (other.boss) err(`${where}: comes up again as the boss room "${room.again}"`);
    }
    if (room.camp !== undefined) {
      const prop = props.get(room.camp);
      if (!prop) err(`${where}: unknown camp prop "${room.camp}"`);
      else if (!prop.camp) err(`${where}: camp prop "${room.camp}" is not a place to rest`);
    }
    if (room.furniture) {
      if (room.radius.min !== room.radius.max)
        err(`${where}: has furniture, so its radius.min and radius.max must be the same`);
      const taken = new Set<string>();
      for (const { prop: id, at } of room.furniture) {
        const prop = props.get(id);
        const spot = `${at.q},${at.r}`;
        if (!prop) err(`${where}: unknown furniture prop "${id}"`);
        else if (prop.chest || prop.camp)
          err(`${where}: furniture prop "${id}" is a chest or a camp; use the room's own field`);
        if (taken.has(spot)) err(`${where}: two pieces of furniture at ${spot}`);
        taken.add(spot);
        const far = Math.max(Math.abs(at.q), Math.abs(at.r), Math.abs(at.q + at.r));
        if (far > room.radius.max + 1)
          err(`${where}: furniture "${id}" at ${spot} is outside the room and its walls`);
      }
    }
    if (room.landmark && !room.furniture)
      err(`${where}: a landmark needs furniture, or its back corner is not always there`);
    for (const id of room.scenes ?? [])
      if (!ids.scenes.has(id)) err(`${where}: unknown scene "${id}"`);
    for (const id of room.shapes ?? []) {
      const shape = c.shapes.find((s) => s.id === id);
      if (!shape) err(`${where}: unknown shape "${id}"`);
      else if (
        ![false, true].some((m) => holdsFurniture(shapeHexes(shape, room.radius.max, m), room))
      )
        err(`${where}: shape "${id}" has no place for all of its own furniture, either way round`);
    }
    if (room.find !== undefined && !ids.finds.has(room.find))
      err(`${where}: unknown find "${room.find}"`);
    if (room.boss && !room.encounters) {
      err(`${where}: a boss room needs encounters; the run is completed by winning its fight`);
    }
  }

  // Territories.
  const rooms = new Map(c.rooms.map((r) => [r.id, r]));
  if (c.territories.length === 0) err("territories: a run needs at least one territory");
  for (const t of c.territories) {
    const where = `territories.${t.id}`;
    if (!ids.biomes.has(t.biome)) err(`${where}: unknown biome "${t.biome}"`);
    const range = (name: string, r: { min: number; max: number }) => {
      if (r.min > r.max) err(`${where}: ${name}.min ${r.min} is above ${name}.max ${r.max}`);
    };
    range("path.legs", t.path.legs);
    if ("roomsPerLeg" in t.path) range("path.roomsPerLeg", t.path.roomsPerLeg);
    range("branches.count", t.branches.count);
    range("branches.rooms", t.branches.rooms);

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

    // Where forced rooms go: the end of the main path, along it, or at the end of side paths.
    const placed = (place: string) => t.forced.filter((f) => f.place === place);
    const onPath = t.forced.length - placed("branch").length;
    if ("rooms" in t.path) {
      const order = t.path.rooms;
      for (const id of order) {
        if (!rooms.has(id)) err(`${where}: unknown room "${id}" on its path`);
        if (id === t.entrance) err(`${where}: the entrance "${id}" is also a room of its path`);
      }
      if (!rooms.get(order.at(-1) ?? "")?.boss)
        err(`${where}: its path does not end in a boss room, so a run could never be completed`);
      if (order.slice(0, -1).some((id) => rooms.get(id)?.boss))
        err(`${where}: a boss room stands before the end of its path`);
      if (onPath > 0)
        err(`${where}: its path names every room, so "forced" can only place rooms on side paths`);
      if (t.path.legs.max > order.length)
        err(`${where}: ${t.path.legs.max} legs for a path of ${order.length} rooms`);
    } else if (!placed("farthest").some((f) => rooms.get(f.room)?.boss)) {
      err(
        `${where}: no boss room is placed "farthest", so a run here could never be completed at the end of its path`,
      );
    }
    if (placed("farthest").length > 1) {
      err(
        `${where}: ${placed("farthest").length} rooms are placed "farthest"; the main path has one end`,
      );
    }
    if ("roomsPerLeg" in t.path) {
      const pathRooms = t.path.legs.min * t.path.roomsPerLeg.min;
      if (onPath > pathRooms) {
        err(
          `${where}: ${onPath} forced rooms go on the main path, but the shortest main path has ${pathRooms} rooms`,
        );
      }
    }
    const branchRooms = placed("branch").length;
    if (branchRooms > t.branches.count.min) {
      err(
        `${where}: ${branchRooms} forced rooms are placed "branch", but a run may have only ${t.branches.count.min} side paths (branches.count.min)`,
      );
    }
    const allNamed =
      "rooms" in t.path &&
      (t.branches.count.max === 0 ||
        (t.branches.rooms.max === 1 && t.branches.count.max <= branchRooms));
    if (t.filler.length === 0 && !allNamed)
      err(`${where}: has no filler, but some of its rooms are not named`);
    if (!t.newcomers && !(t.endings.lost && t.endings.lostLate))
      err(`${where}: a run can be lost here, but no ending says so (lost, lostLate)`);
    if (t.newcomers && !t.endings.caught)
      err(`${where}: newcomers fall here and wake again, but no ending says how (caught)`);
    if (t.next !== undefined && !c.territories.some((o) => o.id === t.next))
      err(`${where}: leads to unknown territory "${t.next}"`);
    if (t.next === t.id) err(`${where}: leads to itself`);
    if (t.newcomers && !rooms.get(t.entrance)?.camp)
      err(`${where}: newcomers who fall wake at a camp, and its entrance has none`);
    for (const s of Object.keys(t.supplies)) {
      if (!ids.supplies.has(s)) err(`${where}: starts with unknown supply "${s}"`);
    }
  }

  // Difficulties, and how a run fits its party.
  const usual = c.difficulties.filter((d) => d.usual);
  if (usual.length !== 1)
    err(`difficulties: ${usual.length} are marked "usual"; exactly one is chosen to begin with`);
  for (const d of c.difficulties) {
    if ((d.elites ?? 0) > c.elites.flatMap((e) => e.names).length)
      err(`difficulties.${d.id}: ${d.elites} elites, but elites.json has fewer names`);
    if (!d.longer?.camps) continue;
    for (const t of c.territories)
      if ("roomsPerLeg" in t.path && !t.forced.some((f) => rooms.get(f.room)?.camp))
        err(`territories.${t.id}: "${d.id}" adds rests, and it has no camp of its own to repeat`);
  }
  const { parties } = c.rules.run.scaling;
  for (let n = 0; n < c.rules.party.size; n++) {
    const found = parties.filter((p) => p.companions === n).length;
    if (found !== 1)
      err(`rules.run.scaling.parties: ${found} entries for ${n} companions; there must be one`);
  }
  for (const { companions } of parties) {
    if (companions >= c.rules.party.size)
      err(
        `rules.run.scaling.parties: has an entry for ${companions} companions, but only ${c.rules.party.size - 1} can come along`,
      );
  }

  const { count } = c.rules.run.craftFinds;
  if (count.min > count.max)
    err(`rules.run.craftFinds.count: min ${count.min} is above max ${count.max}`);
  const drops = new Set(c.rarities.filter((r) => (r.dropWeight ?? 0) > 0).map((r) => r.id));
  for (const craft of new Set(c.companions.map((p) => p.craft)))
    if (!c.materials.some((m) => m.crafts.includes(craft) && drops.has(m.rarity)))
      err(`crafts.${craft}: companions of this craft have no material they could ever find`);

  // Run rules.
  const { injuryRuns } = c.rules.run;
  if (injuryRuns.min > injuryRuns.max) {
    err(`rules.run.injuryRuns: min ${injuryRuns.min} is above max ${injuryRuns.max}`);
  }
  if (explore.torchRadius > explore.sightRange) {
    err(
      `rules.run.explore: torchRadius ${explore.torchRadius} is above sightRange ${explore.sightRange}; the party would light hexes it cannot see`,
    );
  }
  if (explore.monsterSight >= explore.escapeDistance) {
    err(
      `rules.run.explore: monsterSight ${explore.monsterSight} is not below escapeDistance ${explore.escapeDistance}; a fight would be escaped as it starts`,
    );
  }
};
