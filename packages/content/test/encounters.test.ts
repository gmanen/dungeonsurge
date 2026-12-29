import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const content = loadContent();
const byId = (list: any[], id: string) => list.find((x) => x.id === id);

type Hex = { q: number; r: number };
/** The six hexes around one. */
const ring = (h: Hex): Hex[] =>
  [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ].map(([dq, dr]) => ({ q: h.q + dq!, r: h.r + dr! }));

/** First encounter in the data that has an elite, and the index of that elite among its monsters. */
const withElite = (d: Record<string, any>) => {
  for (const encounter of d.encounters) {
    const index = encounter.monsters.findIndex((m: any) => m.elite);
    if (index >= 0) return { encounter, elite: encounter.monsters[index] };
  }
  throw new Error("no encounter with an elite");
};

describe("monsters and their skills", () => {
  it("a monster's skill says when it is used, in a way monsters know", () => {
    const own = (d: any) => byId(d.skills, "war-cry");
    expect(issuesFor((d) => delete own(d).use)).toContainEqual(
      expect.stringContaining('"war-cry" does not say when it is used'),
    );
    expect(issuesFor((d) => (own(d).use = { when: "ailing" }))).toContainEqual(
      expect.stringContaining("which monsters do not do"),
    );
  });
});

describe("the words for a fight's monsters", () => {
  it("fit into a sentence: with an article, or somebody's own name", () => {
    expect(issuesFor((d) => (d.encounters[0].who = "lone rat"))).toContainEqual(
      expect.stringContaining('starts with "a", "an" or "the"'),
    );
    expect(issuesFor((d) => (d.encounters[0].who = "Hask"))).toEqual([]);
  });
});

describe("bosses", () => {
  it("a boss comes in with something it does in the fight as well", () => {
    expect(issuesFor((d) => (byId(d.monsters, "hask").boss.entrance = "pounce"))).toContainEqual(
      expect.stringContaining('comes in with "pounce", which is not one of its skills'),
    );
  });

  it("so does an elite who is one", () => {
    const gatekeeper = (d: any) =>
      byId(d.encounters, "crypt-gate").monsters.find((m: any) => m.elite);
    expect(issuesFor((d) => (gatekeeper(d).elite.boss.entrance = "pounce"))).toContainEqual(
      expect.stringContaining('"The Gatekeeper" comes in with "pounce"'),
    );
  });

  it("every fight that wins a run is against a boss", () => {
    const bosses = new Set(content.monsters.filter((m) => m.boss).map((m) => m.id));
    for (const room of content.rooms.filter((r) => r.boss))
      for (const id of room.encounters ?? []) {
        const encounter = content.encounters.find((e) => e.id === id)!;
        const all = [encounter.monsters, ...(encounter.waves ?? []).map((w) => w.monsters)].flat();
        expect(
          all.some((m) => bosses.has(m.monster) || m.elite?.boss),
          id,
        ).toBe(true);
      }
  });
});

describe("waves", () => {
  it("a monster of a later wave stands on free floor too", () => {
    const wave = (d: any) => d.encounters.find((e: any) => e.waves);
    expect(
      issuesFor((d) => (wave(d).waves[0].monsters[0].position = wave(d).blocked[0])),
    ).toContainEqual(expect.stringContaining("blocked hex"));
    expect(issuesFor((d) => (wave(d).waves[0].monsters[0].monster = "yeti"))).toContainEqual(
      expect.stringContaining('unknown monster "yeti"'),
    );
  });
});

describe("arenas", () => {
  const fires = (mutate: (d: any) => void, message: string) =>
    expect(issuesFor(mutate)).toContainEqual(expect.stringContaining(message));

  it("a fight takes place in a known arena, made of known props", () => {
    fires((d) => (d.encounters[0].arena = "beach"), 'unknown arena "beach"');
    fires((d) => (d.arenas[0].corners.front = "sofa"), 'unknown prop "sofa"');
    fires((d) => (d.arenas[0].biome = "moon"), 'unknown biome "moon"');
  });

  it("what blocks the way looks like it, and its fire gives light", () => {
    fires((d) => (d.arenas[0].blocks[0] = "rug"), "one can walk through that prop");
    fires((d) => (d.arenas[0].fire = "crate"), "gives no light");
  });
});

describe("encounter maps", () => {
  it("rejects a wall listed twice", () => {
    expect(
      issuesFor((d) => d.encounters[0].blocked.push({ ...d.encounters[0].blocked[0] })),
    ).toContainEqual(expect.stringContaining("is listed twice"));
  });

  it("rejects a monster the party cannot walk to", () => {
    const sealed = issuesFor((d) => {
      const e = d.encounters[0];
      e.monsters = [e.monsters[0]];
      for (const h of ring(e.monsters[0].position)) {
        if (!e.blocked.some((b: Hex) => b.q === h.q && b.r === h.r)) e.blocked.push(h);
      }
    });
    expect(sealed).toContainEqual(expect.stringContaining("is walled off from the party"));
  });

  it("rejects a player start cut off from the others", () => {
    const cutOff = issuesFor((d) => {
      const e = d.encounters[0];
      // Second character in the south corner, behind a wall across the corner.
      e.playerStarts[1] = { q: 0, r: e.arenaRadius };
      e.blocked.push(...ring(e.playerStarts[1]));
    });
    expect(cutOff).toContainEqual(expect.stringContaining("player start 2 is walled off"));
  });

  it("wants a recommended level on every encounter once one has it", () => {
    expect(issuesFor((d) => delete d.encounters[0].recommendedLevel)).toContainEqual(
      expect.stringContaining("missing recommendedLevel"),
    );
  });
});

describe("elites on the way (elites.json)", () => {
  const first = (d: Record<string, any>) => d.elites[0];
  const fires = (change: (d: Record<string, any>) => unknown, text: string) =>
    expect(issuesFor((d) => void change(d))).toContainEqual(expect.stringContaining(text));

  it("are monsters that exist, and no bosses", () => {
    fires((d) => first(d).monsters.push("dragonet"), 'unknown monster "dragonet"');
    fires((d) => first(d).monsters.push("hask"), '"hask" is a boss');
  });

  it("can do something their kind can't", () => {
    fires((d) => (first(d).extraSkills = ["dance"]), 'has unknown skill "dance"');
    fires(
      (d) => byId(d.monsters, first(d).monsters[0]).skills.push(first(d).extraSkills[0]),
      `already has "`,
    );
  });

  it("each have a name of their own", () => {
    fires((d) => d.elites[1].names.push(first(d).names[0]), "another elite is called");
  });
});

describe("families of monsters (families.json)", () => {
  const family = (d: Record<string, any>, id: string) => byId(d.families, id).manner;
  const fires = (change: (d: Record<string, any>) => unknown, text: string) =>
    expect(issuesFor((d) => void change(d))).toContainEqual(expect.stringContaining(text));

  it("every monster is of one, and every one has its monsters", () => {
    fires((d) => (d.monsters[0].family = "moles"), 'unknown family "moles"');
    fires(
      (d) => d.families.push({ id: "moles", name: "Moles", about: "Dig.", manner: {} }),
      "no monster is of this family",
    );
  });

  it("their ways of fighting name what exists", () => {
    fires((d) => (family(d, "spiders").preysOn = ["dizzy"]), 'unknown status "dizzy"');
    fires((d) => (family(d, "rats").avenges.status = "dizzy"), 'unknown status "dizzy"');
    fires((d) => (family(d, "skeletons").rises.blow.move = "wave"), 'unknown move "wave"');
    fires(
      (d) => (family(d, "skeletons").rises.blow.move = "rat-bite"),
      "does not strike all round",
    );
  });

  it("what a monster learns later is new to it, no job's, and in order", () => {
    const rat = (d: Record<string, any>) => byId(d.monsters, "lean-rat").later;
    fires((d) => (rat(d)[0].skills = ["dance"]), 'later: unknown skill "dance"');
    fires((d) => rat(d)[1].skills.push(rat(d)[0].skills[0]), "later: it already has");
    fires((d) => (rat(d)[1].level = 2), "comes after level");
    const jobs = content.skills.find((s) => s.job !== undefined)!.id;
    fires((d) => (rat(d)[0].skills = [jobs]), "later: uses job skill");
  });
});

describe("elites (D14)", () => {
  it("need at least one extra skill", () => {
    expect(issuesFor((d) => (withElite(d).elite.elite.extraSkills = []))).toContainEqual(
      expect.stringContaining("needs an extra skill"),
    );
  });

  it("cannot gain a skill their kind already has", () => {
    const mutated = issuesFor((d) => {
      const { elite } = withElite(d);
      const own = byId(d.monsters, elite.monster).skills;
      // Give the monster type the elite's extra skill, so that it is no longer extra.
      own.push(elite.elite.extraSkills[0]);
    });
    expect(mutated).toContainEqual(expect.stringContaining("already has"));
  });

  it("have a name of their own within a fight", () => {
    const mutated = issuesFor((d) => {
      const { encounter, elite } = withElite(d);
      const other = encounter.monsters.find((m: any) => m !== elite);
      other.elite = { name: elite.elite.name, extraSkills: [...elite.elite.extraSkills] };
    });
    expect(mutated).toContainEqual(expect.stringContaining("two elites are called"));
  });
});

describe("the encounters in the data", () => {
  it("are fights for newcomers, for a young party, and in two tiers of difficulty above", () => {
    const tiers = new Set(content.encounters.map((e) => e.recommendedLevel));
    expect(tiers.size).toBe(4);
  });

  it("include at least one named elite with an extra skill", () => {
    const elites = content.encounters.flatMap((e) => e.monsters.flatMap((m) => m.elite ?? []));
    expect(elites.length).toBeGreaterThan(0);
  });

  it("use every monster", () => {
    const called = content.skills.flatMap((s) => s.move?.calls?.monster ?? []);
    const used = new Set([
      ...called,
      ...content.encounters.flatMap((e) =>
        [e.monsters, ...(e.waves ?? []).map((w) => w.monsters)].flat().map((m) => m.monster),
      ),
    ]);
    for (const m of content.monsters) expect(used.has(m.id), m.id).toBe(true);
  });
});
