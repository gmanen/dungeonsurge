import type { Content } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  buildUnitSpec,
  effectiveMovement,
  maxHp,
  monsterUnitSpec,
  partyBuilds,
  skillSummary,
  strikeEstimate,
  unitResources,
} from "../src/index.ts";
import {
  act,
  at,
  content,
  contentWith,
  damageTo,
  eventsOf,
  knows,
  spec,
  startFight,
  stats,
  sureContent,
  turnOf,
  type Placement,
} from "./helpers.ts";

const skillOf = (c: Content, id: string) => c.skills.find((s) => s.id === id)!;

describe("effect primitives no shipped skill uses yet", () => {
  it("a skill with a push effect knocks its target away from the user", () => {
    const c = contentWith((d) => {
      const spit = skillOf(d, "web-spit");
      spit.attributes.knockback = { base: 2, perLevel: 0 };
      spit.effects = [{ type: "push", distance: "knockback" }];
    });
    const state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: knows({ "web-spit": 1 }) },
          { team: "monsters", at: [1, 0] },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    const { state: after, events } = act(
      state,
      { type: "skill", skill: "web-spit", target: at(1, 0) },
      c,
    );
    expect(eventsOf(events, "pushed")).toEqual([
      { type: "pushed", unit: "m1", from: at(1, 0), to: at(3, 0) },
    ]);
    expect(after.units.m1!.position).toEqual(at(3, 0));
  });

  it("a skill with a gain effect fills a job resource, up to its cap", () => {
    const c = contentWith((d) => {
      const cry = skillOf(d, "war-cry");
      cry.attributes.zeal = { base: 3, perLevel: 0 };
      cry.effects = [{ type: "gainResource", resource: "devotion", amount: "zeal" }];
    });
    let state = turnOf(
      startFight(
        [
          { team: "players", at: [0, 0], spec: knows({ "war-cry": 1, devotion: 1 }) },
          { team: "monsters", at: [4, 0] },
        ],
        { content: c },
      ),
      "p1",
      c,
    ).state;
    state = act(state, { type: "skill", skill: "war-cry", target: at(0, 0) }, c).state;
    expect(state.units.p1!.resources.devotion).toBe(3);
    state.units.p1!.cooldowns = {};
    state.turn!.actionsLeft = 1;
    state = act(state, { type: "skill", skill: "war-cry", target: at(0, 0) }, c).state;
    expect(state.units.p1!.resources.devotion).toBe(5);
  });
});

describe("the engine's promises hold for skills", () => {
  const fight = () =>
    turnOf(
      startFight(
        [
          {
            team: "players",
            at: [-2, 0],
            spec: knows({ charge: 1, swipe: 2, momentum: 1, firebolt: 1, "frost-nova": 1 }),
          },
          { team: "monsters", at: [1, 0], spec: knows({ guard: 1, "shield-block": 1 }) },
          { team: "monsters", at: [1, 1] },
        ],
        { content },
      ),
      "p1",
      content,
    ).state;

  it("using a skill never modifies the state it is given, and replays exactly", () => {
    const state = fight();
    const before = JSON.stringify(state);
    for (const [skill, target] of [
      ["charge", at(1, 0)],
      ["firebolt", at(1, 1)],
      ["frost-nova", at(-2, 0)],
    ] as const) {
      const first = applyCommand(content, state, { type: "skill", skill, target });
      expect(first.ok, skill).toBe(true);
      expect(applyCommand(content, state, { type: "skill", skill, target })).toEqual(first);
      expect(JSON.stringify(state)).toBe(before);
      // The result is plain data: it survives a save and a load.
      expect(JSON.parse(JSON.stringify(first))).toEqual(first);
    }
  });
});

describe("skill numbers for tooltips", () => {
  it("gives a skill's resolved numbers for a unit: level scaling, stats and weapon", () => {
    const unit = { ...spec(), stats: { int: 6 }, skills: { firebolt: 3 } };
    const summary = skillSummary(content, unit, "firebolt")!;
    expect(summary).toMatchObject({
      skill: "firebolt",
      name: "Firebolt",
      level: 3,
      cooldown: 1,
      manaCost: 5,
    });
    expect(summary.attributes.damage).toBe(14);
    expect(summary.effects).toEqual([
      { type: "damage", to: "target", kind: "magic", amount: 17 }, // 8 + 2 x 3, + half of INT 6
      { type: "terrain", at: "target", terrain: "burning-ground", turns: 2, potency: 3 },
    ]);
  });

  it("stacks an evolved skill on its base (D10): Cleave reads Swipe's levels", () => {
    const knight = {
      stats: { str: 8 },
      attack: { range: 1, damage: 6, stat: "str" },
      skills: { swipe: 5, cleave: 3 },
    };
    const [strike] = skillSummary(content, knight, "cleave")!.effects;
    expect(strike).toMatchObject({
      type: "strike",
      to: "target",
      damage: 14,
      onHit: [{ limit: 2 }],
    });
    const chain = strike?.type === "strike" ? strike.onHit[0] : undefined;
    expect(chain).toMatchObject({ type: "strike", to: "otherEnemies", splash: true });
    expect(chain?.type === "strike" && chain.multiplier).toBeCloseTo(0.84);
    expect(chain?.type === "strike" && chain.damage).toBeCloseTo(8.4);
  });

  it("works for every skill of every preset and monster, and returns null for an unknown skill", () => {
    const units = [
      ...content.presets.map((p) => buildUnitSpec(content, p)),
      ...content.monsters.map((m) => monsterUnitSpec(content, m.id)),
    ];
    for (const unit of units) {
      for (const id of Object.keys(unit.skills)) {
        const summary = skillSummary(content, unit, id);
        expect(summary?.level, `${unit.name} / ${id}`).toBeGreaterThan(0);
        expect(JSON.stringify(summary)).not.toContain("null"); // no NaN anywhere
      }
    }
    expect(skillSummary(content, units[0]!, "fly")).toBeNull();
  });

  it("counts the devotion held in Smite's damage", () => {
    const acolyte = { ...spec(), stats: { spi: 6 }, skills: { smite: 1 } };
    const smite = (devotion: number) =>
      skillSummary(content, { ...acolyte, resources: { devotion } }, "smite")!.effects[0];
    expect(smite(0)).toMatchObject({
      amount: 3,
      perResource: { resource: "devotion", perPoint: 4 },
    });
    expect(smite(4)).toMatchObject({ amount: 19 });
  });
});

describe("questions the UI and the AI can ask", () => {
  it("strikeEstimate predicts the damage of a hit: flank, momentum, armor and all", () => {
    let state = turnOf(
      startFight([
        {
          team: "players",
          at: [-3, 0],
          spec: knows({ momentum: 1, flanking: 1 }, stats({ str: 8, agi: 40 })),
        },
        { team: "monsters", at: [0, 0], spec: { ...stats({ agi: 1, con: 50 }), armor: 4 } },
      ]),
      "p1",
    ).state;
    state.units.m1!.facing = 0; // its back to the attacker
    state = act(state, { type: "move", to: at(-1, 0) }).state;
    const estimate = strikeEstimate(sureContent, state, state.units.p1!, state.units.m1!);
    // 10 x 1.3 (rear) x 1.2 (2 momentum) = 15.6, less half of 4 armor.
    expect(estimate).toBe(14);
    expect(damageTo(act(state, { type: "attack", target: "m1" }).events, "m1")).toEqual([estimate]);
  });

  it("unitResources lists a unit's job resources with their caps", () => {
    const state = startFight([
      { team: "players", at: [0, 0], spec: knows({ momentum: 1, devotion: 1 }) },
      { team: "monsters", at: [3, 0] },
    ]);
    state.units.p1!.resources.devotion = 2;
    expect(unitResources(sureContent, state.units.p1!)).toEqual([
      { resource: "momentum", value: 0, max: 4, skill: "momentum" },
      { resource: "devotion", value: 2, max: 5, skill: "devotion" },
    ]);
    expect(unitResources(sureContent, state.units.m1!)).toEqual([]);
  });

  it("effectiveMovement is a unit's movement with its statuses", () => {
    const state = startFight([
      { team: "players", at: [0, 0] },
      { team: "monsters", at: [3, 0] },
    ]);
    const unit = state.units.p1!;
    expect(effectiveMovement(sureContent, unit)).toBe(unit.movement);
    unit.statuses.push({ status: "slow", turnsLeft: 1, potency: 1 });
    expect(effectiveMovement(sureContent, unit)).toBe(unit.movement - 1);
    unit.statuses.push({ status: "root", turnsLeft: 1, potency: 1, flags: ["root"] });
    expect(effectiveMovement(sureContent, unit)).toBe(0);
  });
});

describe("the starter party", () => {
  it("brings its jobs' signature mechanics into the fight", () => {
    const party: Placement[] = partyBuilds(content, "starter").map((build, i) => ({
      team: "players",
      at: [-2, i],
      spec: buildUnitSpec(content, build),
    }));
    const state = startFight([...party, { team: "monsters", at: [3, 0] }]);
    const players = Object.values(state.units).filter((u) => u.team === "players");

    expect(players.map((u) => unitResources(sureContent, u).map((r) => r.resource))).toEqual([
      ["momentum"], // Brakk, Warrior
      ["devotion"], // Sister Elin, Acolyte
      [], // Orwen, Mage
      [], // Pim, Thief
    ]);
    expect(
      players.map((u) => Object.keys(u.skills).filter((id) => skillOf(content, id).innate)),
    ).toEqual([["momentum"], ["devotion"], ["elemental-attunement"], ["flanking"]]);
    // Brakk's Toughness 3 is in his max HP: 15 more than his stats alone give.
    const brakk = players[0]!;
    expect(brakk.maxHp).toBe(maxHp(sureContent, brakk.stats, brakk.level) + 15);
  });
});
