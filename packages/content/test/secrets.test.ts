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
    fires((d) => (secrets(d).hidden.door = "bookcase"), "is no hidden door");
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
