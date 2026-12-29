import { describe, expect, it } from "vitest";
import { findsIn, isGameplay, loadContent, rawContent, validateContent } from "../src/index.ts";
import { buildHolder } from "../src/jobs.ts";
import { issuesFor } from "./helpers.ts";

const byId = (list: any[], id: string) => list.find((x) => x.id === id);
const fires = (mutate: (d: Record<string, any>) => void, text: string) =>
  expect(issuesFor(mutate)).toContainEqual(expect.stringContaining(text));

/** First loot entry of a kind, across all tables. */
const entry = (d: Record<string, any>, kind: string) => {
  for (const t of d.loot) {
    const e = t.entries.find((x: any) => x.kind === kind);
    if (e) return e;
  }
  throw new Error(`no ${kind} loot entry`);
};
const room = (d: Record<string, any>, pick: (r: any) => boolean) => d.rooms.find(pick);
const territory = (d: Record<string, any>) => d.territories[0];
const bossOf = (d: Record<string, any>) =>
  territory(d).forced.find((f: any) => byId(d.rooms, f.room).boss);

describe("the run data in the repo", () => {
  it("passes every check", () => {
    expect(validateContent(rawContent).issues).toEqual([]);
  });
});

describe("materials and salvage", () => {
  it("a material of an unknown rarity is refused", () => {
    fires((d) => (d.materials[0].rarity = "mythic"), 'unknown rarity "mythic"');
  });

  it("a rarity whose salvage names an unknown material is refused", () => {
    fires(
      (d) => (d.rarities.find((r: any) => r.salvage).salvage[0].material = "stardust"),
      'salvage names unknown material "stardust"',
    );
  });

  it("a rarity's extra salvage must be a material of that rarity", () => {
    fires(
      (d) => (d.rarities.find((r: any) => r.salvage).salvage[0].material = "iron-scrap"),
      "a rarity's extra salvage is a material of that rarity",
    );
  });

  it("an item whose salvage names an unknown material is refused", () => {
    fires(
      (d) => (d.items[0].salvage[0].material = "stardust"),
      'salvage names unknown material "stardust"',
    );
  });

  it("a salvage list cannot name a material twice", () => {
    fires((d) => d.items[0].salvage.push({ ...d.items[0].salvage[0] }), "twice");
  });

  it("every item can be disassembled", () => {
    fires((d) => delete d.items[0].salvage, "has no salvage");
    fires((d) => (d.items[0].salvage = []), "has no salvage");
  });

  it("what is one of a kind is not taken apart, and never found by chance", () => {
    fires((d) => (d.items[0].unique = true), "so it gives no salvage");
    fires((d) => {
      const id = d.items.find((i: any) => i.unique).id;
      d.loot[0].entries.push({ kind: "item", weight: 1, items: [id] });
    }, "so it is never found by chance");
  });

  it("at least one rarity can drop", () => {
    fires(
      (d) => d.rarities.forEach((r: any) => (r.dropWeight = 0)),
      "no rarity has a dropWeight above 0",
    );
  });
});

describe("loot tables", () => {
  it("a loot table that names an unknown material is refused", () => {
    fires((d) => (entry(d, "material").material = "stardust"), 'unknown material "stardust"');
  });

  it("a material entry with min above max is refused", () => {
    fires((d) => Object.assign(entry(d, "material"), { min: 4, max: 2 }), "min 4 is above max 2");
  });

  it("a loot table that names an unknown supply is refused", () => {
    fires((d) => (entry(d, "supply").supply = "elixir"), 'unknown supply "elixir"');
  });

  it("a loot table that names an unknown item is refused", () => {
    fires((d) => (entry(d, "item").items = ["excalibur"]), 'unknown item "excalibur"');
  });

  it("a table of nothing but nothing is refused", () => {
    fires((d) => (d.loot[0].entries = [{ kind: "nothing", weight: 1 }]), "never gives anything");
  });
});

describe("room templates", () => {
  it("a room with an unknown encounter is refused", () => {
    fires(
      (d) => (room(d, (r) => r.encounters).encounters = ["dragon-lair"]),
      'unknown encounter "dragon-lair"',
    );
  });

  it("a room with an unknown fight loot table is refused", () => {
    fires(
      (d) => (room(d, (r) => r.fightLoot).fightLoot = "dragon-hoard"),
      'unknown fightLoot table "dragon-hoard"',
    );
  });

  it("a room's size cannot have a minimum above its maximum", () => {
    fires((d) => (d.rooms[0].radius = { min: 5, max: 3 }), "radius.min 5 is above radius.max 3");
  });

  it("a room's monsters must fit in the room", () => {
    fires((d) => {
      const r = room(d, (x) => x.encounters);
      r.radius = { min: 1, max: 1 };
      const e = byId(d.encounters, r.encounters[0]);
      while (e.monsters.length <= 7) e.monsters.push({ ...e.monsters[0] });
    }, "more than the 7 hexes of a room of radius 1");
  });

  it("a room's chest must be a prop that can be opened", () => {
    fires((d) => (room(d, (r) => r.chest).chest.prop = "anvil"), 'unknown chest prop "anvil"');
    fires(
      (d) => (room(d, (r) => r.chest).chest.prop = "barrel"),
      'chest prop "barrel" cannot be opened',
    );
  });

  it("a room's camp must be a prop the party can rest at", () => {
    fires((d) => (room(d, (r) => r.camp).camp = "bedroll"), 'unknown camp prop "bedroll"');
    fires(
      (d) => (room(d, (r) => r.camp).camp = "crate"),
      'camp prop "crate" is not a place to rest',
    );
  });

  it("furniture set out by hand is of known props, each on its own hex, in the room or its wall", () => {
    const set = (d: Record<string, any>) => room(d, (r) => r.furniture);
    fires((d) => (set(d).furniture[0].prop = "sofa"), 'unknown furniture prop "sofa"');
    fires((d) => (set(d).furniture[0].prop = "chest"), "is a chest or a camp");
    fires((d) => (set(d).furniture[0].at = { q: 6, r: 0 }), "outside the room and its walls");
    fires(
      (d) => (set(d).furniture[0].at = { ...set(d).furniture[1].at }),
      "two pieces of furniture at",
    );
    fires((d) => (set(d).radius.min = 1), "radius.min and radius.max must be the same");
  });

  it("a chest that can never appear is refused", () => {
    fires((d) => (room(d, (r) => r.chest).chest.chance = 0), "never appears");
  });

  it("a chest's own place is in its room", () => {
    fires(
      (d) => (room(d, (r) => r.chest?.at).chest.at = { q: 4, r: 0 }),
      "its chest at 4,0 is outside the room",
    );
  });

  it("a room that comes up again gives way to another room, and not to the boss's", () => {
    const twice = (d: Record<string, any>) => room(d, (r) => r.again);
    fires(
      (d) => (twice(d).again = "ballroom"),
      'unknown room "ballroom" for when it comes up again',
    );
    fires((d) => (twice(d).again = twice(d).id), "comes up again as itself");
    fires((d) => (twice(d).again = room(d, (r) => r.boss).id), "comes up again as the boss room");
  });

  it("fight loot needs a fight", () => {
    fires(
      (d) => (room(d, (r) => !r.encounters).fightLoot = d.loot[0].id),
      "has fightLoot but no encounters",
    );
  });

  it("a boss room needs a fight", () => {
    fires((d) => {
      const boss = room(d, (r) => r.boss);
      delete boss.encounters;
      delete boss.fightLoot;
    }, "a boss room needs encounters");
  });
});

describe("territories", () => {
  it("a place where a run can be lost says how that ends", () => {
    fires((d) => delete territory(d).endings.lost, "a run can be lost here, but no ending says so");
    fires((d) => delete territory(d).endings.lostLate, "no ending says so");
    fires((d) => {
      delete d.territories.find((t: { newcomers?: boolean }) => t.newcomers)!.endings.caught;
    }, "no ending says how (caught)");
  });

  it("an unknown entrance, forced or filler room is refused", () => {
    fires((d) => (territory(d).entrance = "nowhere"), 'unknown entrance room "nowhere"');
    fires(
      (d) => territory(d).forced.push({ room: "nowhere", place: "near" }),
      'unknown forced room "nowhere"',
    );
    fires(
      (d) => territory(d).filler.push({ room: "nowhere", weight: 1 }),
      'unknown filler room "nowhere"',
    );
  });

  it("the party arrives in a room without a fight", () => {
    fires(
      (d) => (territory(d).entrance = room(d, (r) => r.encounters && !r.boss).id),
      "the party must arrive in a room without a fight",
    );
  });

  it("the entrance is not also a forced or filler room", () => {
    fires(
      (d) => territory(d).forced.push({ room: territory(d).entrance, place: "near" }),
      "is also a forced room",
    );
    fires(
      (d) => territory(d).filler.push({ room: territory(d).entrance, weight: 1 }),
      "is also a filler room",
    );
  });

  it("a territory starts with known supplies only", () => {
    fires((d) => (territory(d).supplies.elixir = 1), 'unknown supply "elixir"');
  });

  it("a territory's biome must exist", () => {
    fires((d) => (territory(d).biome = "lava-caves"), 'unknown biome "lava-caves"');
  });

  it("the main path and side paths cannot have a minimum above their maximum", () => {
    fires(
      (d) => (territory(d).path.legs = { min: 4, max: 2 }),
      "path.legs.min 4 is above path.legs.max 2",
    );
    fires(
      (d) => (territory(d).path.roomsPerLeg = { min: 5, max: 3 }),
      "path.roomsPerLeg.min 5 is above path.roomsPerLeg.max 3",
    );
    fires(
      (d) => (territory(d).branches.count = { min: 3, max: 1 }),
      "branches.count.min 3 is above branches.count.max 1",
    );
    fires(
      (d) => (territory(d).branches.rooms = { min: 3, max: 2 }),
      "branches.rooms.min 3 is above branches.rooms.max 2",
    );
  });

  it("a territory without a boss at the end of its path could never be completed", () => {
    fires((d) => {
      const t = territory(d);
      t.forced = t.forced.filter((f: any) => f !== bossOf(d));
    }, "could never be completed");
    fires((d) => (bossOf(d).place = "middle"), 'no boss room is placed "farthest"');
  });

  it("the main path has only one end", () => {
    fires(
      (d) => territory(d).forced.push({ room: "quiet-hall", place: "farthest" }),
      'rooms are placed "farthest"; the main path has one end',
    );
  });

  it("the forced rooms of the main path fit on the shortest main path", () => {
    fires((d) => {
      const t = territory(d);
      t.path.legs.min = 1;
      t.path.roomsPerLeg.min = 1;
    }, "but the shortest main path has 1 rooms");
  });

  it("a side-path room needs a side path to stand at the end of", () => {
    fires(
      (d) => (territory(d).branches.count = { min: 0, max: 3 }),
      'forced rooms are placed "branch", but a run may have only 0 side paths',
    );
  });

  it("the entrance's camp is a place to rest", () => {
    fires(
      (d) => (byId(d.rooms, territory(d).entrance).camp = "brazier"),
      'camp prop "brazier" is not a place to rest',
    );
  });

  it("a boss room cannot be a filler room", () => {
    fires(
      (d) => territory(d).filler.push({ room: bossOf(d).room, weight: 1 }),
      "is a boss room; place boss rooms",
    );
  });

  it("there is at least one territory", () => {
    fires((d) => (d.territories = []), "a run needs at least one territory");
  });
});

describe("interests", () => {
  it("a companion's line names the companion", () => {
    fires((d) => (d.interests[0].lines[0] = "Someone leafs through {prop}."), "never says {name}");
  });

  it("a line uses only {name} and {prop}", () => {
    fires(
      (d) => (d.interests[0].lines[0] = "{name} leafs through {book}."),
      "unknown placeholder {book}",
    );
  });
});

describe("what the player may use", () => {
  const prop = (id: string) => byId((rawContent as any).props, id);

  it("is what does something for the party, not what companions toy with", () => {
    for (const id of ["chest", "campfire"]) expect(isGameplay(prop(id)), id).toBe(true);
    for (const id of ["crate", "bookcase", "brazier", "pillar"])
      expect(isGameplay(prop(id)), id).toBe(false);
  });
});

describe("props", () => {
  it("a chest prop rolls a loot table that exists", () => {
    fires(
      (d) => (byId(d.props, "chest").chest.loot = "dragon-hoard"),
      'unknown chest loot table "dragon-hoard"',
    );
  });

  it("a prop is a chest or a camp, not both", () => {
    fires((d) => (byId(d.props, "chest").camp = true), "is both a chest and a camp");
  });

  it("a prop only catches the eye of interests that exist", () => {
    fires((d) => (d.props[0].interests = ["gossip"]), 'unknown interest "gossip"');
  });

  it("a light does not reach beyond what the party can see", () => {
    fires(
      (d) => (byId(d.props, "brazier").light.radius = d.rules.run.explore.sightRange + 1),
      "beyond the party's sight range",
    );
  });
});

describe("biomes", () => {
  it("the party waits by a fire that is in the same biome", () => {
    fires((d) => (d.biomes[0].camp = "beach"), 'unknown camp "beach"');
    fires(
      (d) => d.biomes.push({ ...d.biomes[0], id: "cave" }),
      'its camp "rest" is a place of the biome "dungeon"',
    );
  });

  it("a biome scatters props that exist", () => {
    fires((d) => d.biomes[0].props.push({ prop: "anvil", weight: 1 }), 'unknown prop "anvil"');
  });

  it("a biome's lights exist and give light", () => {
    fires((d) => d.biomes[0].lights.push("lantern"), 'unknown light prop "lantern"');
    fires((d) => d.biomes[0].lights.push("crate"), 'light prop "crate" gives no light');
  });

  it("a biome's props per room cannot have a minimum above its maximum", () => {
    fires(
      (d) => (d.biomes[0].propsPerRoom = { min: 6, max: 2 }),
      "propsPerRoom.min 6 is above propsPerRoom.max 2",
    );
  });
  it("a biome's corridors are one or two hexes wide", () => {
    expect(issuesFor((d) => (d.biomes[0].corridorWidth = 3)).length).toBeGreaterThan(0);
    expect(issuesFor((d) => delete d.biomes[0].corridorWidth).join(" ")).toContain("corridorWidth");
  });
  it("a biome says what it looks like: its light, its stone, what stands and lies about", () => {
    const look = (change: (look: any) => void, where: string) =>
      expect(issuesFor((d) => change(d.biomes[0].look)).join(" ")).toContain(where);
    expect(issuesFor((d) => delete d.biomes[0].look).join(" ")).toContain("look");
    look((l) => delete l.light.lamp.blue, "light.lamp");
    look((l) => (l.dark.up.red = -1), "dark.up");
    look((l) => delete l.dark.haze, "dark.haze");
    look((l) => (l.wall.stone = "cheese"), "wall.stone");
    look((l) => (l.wall.course = 0), "wall.course");
    look((l) => (l.wall.tints = []), "wall.tints");
    look((l) => (l.floor = "lava"), "look.floor");
    look((l) => (l.corridors = []), "corridors");
    look((l) => (l.dressing.webs = 2), "dressing.webs");
    look((l) => (l.dressing.middles = 2), "dressing.middles");
    look((l) => delete l.dressing.middle, "dressing.middle");
    look((l) => delete l.dressing.foot, "dressing.foot");
    look((l) => (l.dust = "brown"), "look.dust");
    look((l) => (l.gate.sills = []), "gate.sills");
    look((l) => (l.bays.apart = 0), "bays.apart");
    look((l) => (l.bays.arched = 2), "bays.arched");
    look((l) => delete l.bays.lamp, "bays.lamp");
    look((l) => delete l.bays.great, "bays.great");
    look((l) => (l.bays.lamps = -1), "bays.lamps");
    look((l) => delete l.bays.pillars.tall, "bays.pillars");
  });
});

describe("exploring", () => {
  it("a companion's rest at a spot cannot have a minimum above its maximum", () => {
    fires(
      (d) => (d.rules.run.explore.roam.rest = { min: 9, max: 2 }),
      "rest.min 9 is above rest.max 2",
    );
  });

  it("what a companion does at rest cannot have a minimum above its maximum", () => {
    fires((d) => (d.idles[0].seconds = { min: 9, max: 2 }), "seconds.min 9 is above seconds.max 2");
  });

  it("companions can only warm their hands if something is warm", () => {
    fires((d) => d.props.forEach((p: any) => delete p.warm), "no prop is warm");
  });

  it("an interest names the animation of what a companion does, and what it says to another", () => {
    expect(issuesFor((d) => delete d.interests[0].action).join(" ")).toContain("action");
    expect(issuesFor((d) => (d.interests[0].chatter = [])).join(" ")).toContain("chatter");
  });
});

describe("run rules", () => {
  it("an injury cannot last a minimum above its maximum", () => {
    fires(
      (d) => (d.rules.run.injuryRuns = { min: 4, max: 2 }),
      "rules.run.injuryRuns: min 4 is above max 2",
    );
  });

  it("a torch cannot light farther than the party sees", () => {
    fires(
      (d) => Object.assign(d.rules.run.explore, { torchRadius: 12, sightRange: 10 }),
      "torchRadius 12 is above sightRange 10",
    );
  });

  it("a monster cannot notice the party from where it would count as escaped", () => {
    fires(
      (d) => Object.assign(d.rules.run.explore, { monsterSight: 9, escapeDistance: 9 }),
      "monsterSight 9 is not below escapeDistance 9",
    );
  });
});

describe("data coverage", () => {
  it("every companion has habits, and everything to do at rest is done by somebody", () => {
    const c = rawContent as any;
    const { companions } = c;
    for (const b of companions) expect(b.personality.habits?.length, b.id).toBeGreaterThan(0);
    for (const i of c.idles)
      expect(
        i.everyone || companions.some((b: any) => b.personality.habits.includes(i.id)),
        i.id,
      ).toBe(true);
  });

  it("every interest is found on some prop and held by some companion", () => {
    const c = rawContent as any;
    for (const i of c.interests) {
      expect(
        c.props.some((p: any) => p.interests?.includes(i.id)),
        i.id,
      ).toBe(true);
      expect(
        c.companions.some((b: any) => b.personality.interests.includes(i.id)),
        i.id,
      ).toBe(true);
    }
  });
});

describe("how a biome lays out its places", () => {
  const layout = (d: Record<string, any>) => d.biomes[0].layout;

  it("a collapse blocks the way and the view, so that nobody looks for a way through", () => {
    fires((d) => (layout(d).collapse.prop = "avalanche"), 'unknown collapse prop "avalanche"');
    fires((d) => (layout(d).collapse.prop = "crate"), "must block both the way and the view");
  });

  it("what lies before a collapse gives light or leaves the way free", () => {
    fires((d) => (layout(d).collapse.light = "sack"), "must give light and leave the way free");
    fires(
      (d) => layout(d).collapse.around.push({ prop: "barrel", weight: 1 }),
      '"barrel" around a collapse must leave the way free',
    );
    fires(
      (d) => layout(d).collapse.around.push({ prop: "lava", weight: 1 }),
      'unknown prop "lava" around a collapse',
    );
  });

  it("a range cannot have a minimum above its maximum", () => {
    fires(
      (d) => (layout(d).corridorLength = { min: 9, max: 2 }),
      "layout.corridorLength.min 9 is above its max 2",
    );
  });
});

describe("outlines of rooms", () => {
  it("an outline has some floor, and its blocks run upwards", () => {
    fires((d) => (d.shapes[0].rock = d.shapes[0].floor), "has no floor");
    // A corner on the camera's side: two arms along the back walls.
    fires(
      (d) =>
        (d.shapes[0].floor = [
          { q: { from: -9, to: 0 }, r: { from: 0, to: 3 }, s: { from: -9, to: 9 } },
          { q: { from: -3, to: 0 }, r: { from: 0, to: 9 }, s: { from: -9, to: 9 } },
        ]),
      "out of its front",
    );
    fires((d) => (d.shapes[0].floor[0].q = { from: 3, to: 0 }), "q runs from 3 down to 0");
  });

  it("a landmark is only for rooms with furniture, whose back corner is always there", () => {
    fires((d) => delete room(d, (r) => r.landmark).furniture, "a landmark needs furniture");
  });

  it("a room's outlines exist and leave its own furniture in place", () => {
    const shaped = (d: Record<string, any>) => room(d, (r) => r.shapes);
    fires((d) => shaped(d).shapes.push("star"), 'unknown shape "star"');
    fires(
      (d) => room(d, (r) => r.boss).shapes.push("small-hall"),
      'shape "small-hall" has no place for all of its own furniture',
    );
  });
});

describe("finds", () => {
  it("what is found in a room is of a known kind", () => {
    fires((d) => (room(d, (r) => r.find).find = "unicorn"), 'unknown find "unicorn"');
  });

  it("a quest may ask only for what every run of a place holds", () => {
    const content = loadContent();
    // The nook with the chest is forced in the upper warrens; the first steps have none.
    expect(findsIn(content, "upper-warrens")).toContain("treasure-room");
    expect(findsIn(content, "first-steps")).toEqual([]);
    expect(findsIn(content, "nowhere")).toEqual([]);
  });
});

describe("scenes", () => {
  const scene = (d: Record<string, any>, place: string) =>
    d.scenes.find((s: Record<string, any>) => s.place === place);

  it("a scene is made of known props, each on its own hex", () => {
    fires((d) => (d.scenes[0].pieces[0].prop = "sofa"), 'unknown prop "sofa"');
    fires((d) => (d.scenes[0].pieces[0].prop = "chest"), "is a chest or a camp");
    fires((d) => (d.scenes[0].pieces[0].at = { ...d.scenes[0].pieces[1].at }), "two pieces at");
  });

  it("only what stands along a wall can need one", () => {
    fires((d) => (scene(d, "open").pieces[0].wall = true), "but the scene stands in the open");
    fires((d) => (scene(d, "wall").pieces[0].at.r = 2), "must be in the row along it");
  });

  it("a room's scenes exist", () => {
    fires((d) => room(d, (r) => r.scenes).scenes.push("ballet"), 'unknown scene "ballet"');
  });
});

describe("how hard a run is", () => {
  const parties = (d: Record<string, any>) => d.rules.run.scaling.parties;

  it("exactly one difficulty is chosen to begin with", () => {
    fires((d) => d.difficulties.forEach((x: any) => delete x.usual), '0 are marked "usual"');
    fires((d) => d.difficulties.forEach((x: any) => (x.usual = true)), 'are marked "usual"');
  });

  it("a longer way repeats a rest that the territory has", () => {
    fires((d) => {
      for (const r of d.rooms) delete r.camp;
    }, "it has no camp of its own to repeat");
  });

  it("there are names enough for the elites on the way", () => {
    fires((d) => (d.difficulties[0].elites = 999), "elites.json has fewer names");
  });

  it("a dungeon knows how to fit every number of companions, and none too many", () => {
    fires((d) => parties(d).pop(), "0 entries for 3 companions");
    fires((d) => parties(d).push({ ...parties(d)[0] }), "2 entries for 0 companions");
    fires((d) => parties(d).push({ ...parties(d)[0], companions: 4 }), "only 3 can come along");
  });

  it("a companion cannot find a minimum above its maximum", () => {
    fires((d) => (d.rules.run.craftFinds.count.min = 9), "rules.run.craftFinds.count");
  });

  it("there is something to find for the craft of every companion", () => {
    fires((d) => {
      const { craft } = d.companions[0];
      for (const m of d.materials) if (m.crafts.includes(craft)) m.rarity = "legendary";
    }, "no material they could ever find");
  });
});
