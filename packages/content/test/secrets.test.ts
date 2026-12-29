import { describe, expect, it } from "vitest";
import { findsIn, loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

type Raw = Record<string, any>;
const fires = (mutate: (d: Raw) => void, text: string) =>
  expect(issuesFor(mutate)).toContainEqual(expect.stringContaining(text));
const prop = (d: Raw, is: (p: any) => unknown) => d.props.find(is);
const secrets = (d: Raw) => d.territories.find((t: any) => t.secrets).secrets;

describe("hidden things and doors", () => {
  it("turn out to be something that is there", () => {
    fires((d) => (prop(d, (p) => p.hidden).hidden.becomes = "unicorn"), 'unknown prop "unicorn"');
    fires((d) => {
      const p = prop(d, (x) => x.hidden);
      p.hidden.becomes = p.id;
    }, "which is hidden as well");
    fires((d) => (prop(d, (p) => p.hidden).hidden.becomes = "chest"), "must block the way and");
    fires((d) => (prop(d, (p) => p.hidden).hidden.eye = "baker"), 'unknown craft "baker"');
    fires((d) => (prop(d, (p) => p.hidden).interests = ["shiny"]), "it can be nothing else");
    fires((d) => (prop(d, (p) => p.find).find = "unicorn"), 'unknown find "unicorn"');
  });

  it("open for somebody, and are out of the way then", () => {
    fires((d) => (prop(d, (p) => p.door).door.opens = "bookcase"), "still blocks the way");
    fires((d) => (prop(d, (p) => p.door).blocksSight = false), "while it is shut");
    fires((d) => (prop(d, (p) => p.door?.craft).door.craft = "baker"), 'unknown craft "baker"');
    // The player's own craft: no companion has it.
    fires(
      (d) => (prop(d, (p) => p.door?.craft).door.craft = "cartographer"),
      'no companion has the craft "cartographer"',
    );
  });
});

describe("how well things are hidden", () => {
  const level = (d: Raw, id: string) => d.hiding.find((h: any) => h.id === id);

  it("always leaves a clue", () => {
    fires((d) => (prop(d, (p) => p.hidden).hidden.level = "thin-air"), 'unknown level "thin-air"');
    fires((d) => delete prop(d, (p) => p.hidden).hidden.hunch, "there are no words for it");
    const flat = (p: any) => p.hidden && !p.blocksMove;
    fires(
      (d) => delete level(d, prop(d, flat).hidden.level).notice,
      "nobody could see what is hidden",
    );
    fires((d) => {
      const p = prop(d, (x) => x.hidden && !level(d, x.hidden.level).eye);
      p.hidden.eye = "tailor";
    }, "nobody has an eye for");
  });
});

describe("the signs of hidden things", () => {
  const signs = (d: Raw) => prop(d, (p) => p.hidden).hidden.signs;

  it("are flat things of no other use", () => {
    fires((d) => (signs(d).props[0].prop = "unicorn"), 'unknown prop "unicorn"');
    fires((d) => (signs(d).props[0].prop = "bookcase"), "must lie flat");
    fires((d) => {
      signs(d).props[0].prop = prop(d, (p) => p.hidden && !p.blocksMove).id;
    }, "already has another use");
    fires((d) => (signs(d).count = { min: 3, max: 2 }), "is above count.max");
    fires((d) => (secrets(d).traps.harmless = { min: 3, max: 2 }), "is above harmless.max");
  });
});

describe("doors with a puzzle", () => {
  const of = (d: Raw, kind: string) => d.puzzles.find((p: any) => p.rule.kind === kind).rule;

  it("have a door anybody may open, and pieces that belong to them", () => {
    fires((d) => (d.puzzles[0].door = "cracked-wall"), "a part of this puzzle");
    fires((d) => (prop(d, (p) => p.puzzle && p.door).door.craft = "tailor"), "anybody may open");
    fires((d) => (prop(d, (p) => p.puzzle).puzzle = "chess"), 'unknown puzzle "chess"');
    fires((d) => (of(d, "dials").clue = "unicorn"), 'unknown prop "unicorn"');
    fires((d) => (prop(d, (p) => p.puzzle && !p.door).interests = ["shiny"]), "another use");
    fires((d) => (prop(d, (p) => p.puzzle && !p.door).blocksMove = false), "must block the way");
  });

  it("can be solved by whoever reads what they say", () => {
    fires(
      (d) => (d.puzzles.find((p: any) => p.rule.kind === "order").text = "Good luck."),
      "nobody could know it",
    );
    fires((d) => (of(d, "order").count.max = 9), "up to 9 pieces");
    fires((d) => (of(d, "lights").count = { min: 1, max: 3 }), "at least 2");
    fires((d) => (of(d, "lights").count = { min: 4, max: 3 }), "is above count.max");
    fires((d) => {
      const { piece } = of(d, "lights");
      piece.lit = piece.prop;
    }, "looks the same");
  });
});

describe("traps", () => {
  it("lie in the floor unseen, and are known for what they are once noticed", () => {
    fires((d) => (d.traps[0].prop = "unicorn"), 'unknown prop "unicorn"');
    fires((d) => (d.traps[0].prop = "rubble"), "is not hidden");
    fires((d) => (d.traps[0].prop = d.traps[1].prop), "does not say that it is this trap");
    fires((d) => (d.traps[0].prop = prop(d, (p) => p.hidden && p.blocksMove).id), "can step on");
    fires((d) => (prop(d, (p) => p.trap).trap = "pit"), 'unknown trap "pit"');
  });

  it("leave something one can walk over, and give what there is", () => {
    fires((d) => (d.traps[0].leaves.sprung = "bookcase"), "which blocks the way");
    fires((d) => (d.traps[0].salvage = "gold"), 'unknown loot table "gold"');
    fires((d) => (d.traps[0].craft = "baker"), 'unknown craft "baker"');
  });
});

describe("odd encounters", () => {
  const choice = (d: Raw, need: string) =>
    d.events.flatMap((e: any) => e.choices).find((c: any) => c.needs?.[need]);

  it("are about a prop that says so and has no other use", () => {
    fires((d) => (d.events[0].prop = d.events[1].prop), "does not say that it is this event");
    fires((d) => (d.events[0].prop = "unicorn"), 'unknown prop "unicorn"');
    fires((d) => (prop(d, (p) => p.event).interests = ["shiny"]), "already has another use");
    fires((d) => (prop(d, (p) => p.event).blocksMove = false), "must block the way");
    fires((d) => (prop(d, (p) => p.event).event = "party"), 'unknown event "party"');
    fires((d) => (d.events[0].find = "unicorn"), 'unknown find "unicorn"');
  });

  it("offer what somebody can do, and give what there is", () => {
    fires((d) => (choice(d, "supply").needs.supply = "cake"), 'unknown supply "cake"');
    fires((d) => (choice(d, "craft").needs.craft = "baker"), 'unknown craft "baker"');
    fires(
      (d) => d.events[0].choices.forEach((c: any) => (c.needs = { supply: d.supplies[0].id })),
      "every choice needs something",
    );
    fires((d) => {
      const effects = d.events.flatMap((e: any) =>
        e.choices.flatMap((c: any) => c.outcomes.flatMap((o: any) => o.effects)),
      );
      effects.find((e: any) => e.kind === "loot").loot = "gold";
    }, 'unknown loot table "gold"');
  });
});

describe("what a territory hides", () => {
  it("names real things, enough of them, and counts upwards", () => {
    fires((d) => (secrets(d).traps.count = { min: 3, max: 1 }), "count.min 3 is above");
    fires((d) => (secrets(d).hidden.rooms[0].room = "attic"), 'unknown room "attic"');
    fires((d) => (secrets(d).hidden.doors[0].door = "bookcase"), "is no hidden door");
    fires((d) => (secrets(d).locked.rooms[0].door = "bookcase"), "is no door for a craft to open");
    fires((d) => (secrets(d).locked.count = { min: 1, max: 9 }), "up to 9 rooms, but only");
    fires((d) => (secrets(d).traps.kinds[0].trap = "pit"), 'unknown trap "pit"');
    fires((d) => (secrets(d).events.count = { min: 1, max: 9 }), "up to 9, but only");
    fires((d) => (secrets(d).events.kinds[0].event = "party"), 'unknown event "party"');
  });

  it("never puts a fight or a camp where nobody has to go", () => {
    fires(
      (d) => (secrets(d).hidden.rooms[0].room = d.rooms.find((r: any) => r.encounters).id),
      "has monsters or a camp",
    );
  });

  it("names who waits where an encounter can end in an ambush, and only there", () => {
    const kind = (d: Raw, ambush: boolean) =>
      secrets(d).events.kinds.find((k: any) => !!k.ambush === ambush);
    fires((d) => delete kind(d, true).ambush, "but nobody is named for it");
    fires((d) => (kind(d, false).ambush = d.encounters[0].id), "never ends in an ambush");
    fires((d) => (kind(d, true).ambush = "bandits"), 'unknown encounter "bandits"');
  });

  it("can be asked for by a quest where every run has some", () => {
    const content = loadContent();
    const upper = content.territories.find((t) => t.id === "upper-warrens")!;
    expect(findsIn(content, upper.id)).toEqual(content.finds.map((f) => f.id));
    const { secrets: own } = upper;
    const none = { min: 0, max: 2 };
    const rare = {
      ...content,
      territories: [{ ...upper, secrets: { ...own!, traps: { ...own!.traps, count: none } } }],
    };
    expect(findsIn(rare, upper.id)).not.toContain("trap");
  });
});
