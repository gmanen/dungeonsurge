import { describe, expect, it } from "vitest";
import { createBrawl, stepBrawl, autoBrawlInput, createRng } from "../../src/index.ts";
import { indexContent } from "@dungeonsurge/content";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, unit, type Scene } from "./helpers.ts";

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

const id = (sc: Scene, name: string): string => sc.ids[name] ?? name;

describe("monsters take turns", () => {
  it("however many there are, only a few blows are on their way at once", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        monsters: Array.from({ length: 7 }, (_, i): [string, [number, number]] => [
          "goblin-shieldbearer",
          [Math.cos(i) * 2, Math.sin(i) * 2],
        ]),
      },
      { awake: true },
    );
    unit(sc, "p1").hp = unit(sc, "p1").maxHp = 9999;
    let most = 0;
    for (let i = 0; i < 60; i++) {
      play(sc, 0.1);
      const coming = Object.values(sc.state.bodies).filter((b) => b.move && !b.move.struck);
      most = Math.max(most, coming.length);
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(content.brawl.attackers.onOne);
  });

  it("Provoke turns those around on the player", () => {
    const sc = scene(
      {
        brakk: [0, 0],
        companions: { quill: [3, 0] },
        monsters: [["goblin-shieldbearer", [2.5, 1]]],
      },
      { awake: true },
    );
    play(sc, 0.1);
    play(sc, 0.6, { skill: "provoke" });
    expect(body(sc, "m1").target).toBe("p1");
  });
});

describe("companions weigh the situation", () => {
  it("a mage in a long spell gets a guard between them and the enemy", () => {
    const sc = scene({
      brakk: [-4, 0],
      companions: { quill: [0, 0], dorn: [0, 3] },
      monsters: [["goblin-shieldbearer", [5, 0]]],
    });
    begin(sc, sc.ids.quill as string, "cinderfall", "m1");
    body(sc, "m1").target = sc.ids.quill as string;
    play(sc, 2.5);
    const dorn = body(sc, sc.ids.dorn as string);
    expect(dorn.plan?.kind).toBe("cover");
    expect(dorn.pos.x).toBeGreaterThan(0.8);
    expect(Math.abs(dorn.pos.y)).toBeLessThan(0.8);
  });

  it("blows set a long spell back, and enough of them break it", () => {
    const sc = scene({
      brakk: [-6, 0],
      companions: { quill: [0, 0] },
      monsters: [["goblin-shieldbearer", [1.2, 0]]],
    });
    const quill = sc.ids.quill as string;
    unit(sc, quill).hp = unit(sc, quill).maxHp = 999;
    begin(sc, quill, "cinderfall", "m1");
    const due = body(sc, quill).move?.hitsAt ?? 0;
    begin(sc, "m1", "goblin-club", quill);
    expect(of(play(sc, 1.1), "setBack")).toHaveLength(1);
    expect(body(sc, quill).move?.hitsAt).toBeGreaterThan(due);
    for (let i = 0; i < 4; i++) {
      begin(sc, "m1", "goblin-club", quill);
      play(sc, 1.1);
    }
    expect(body(sc, quill).move?.id).not.toBe("cinderfall");
  });

  it("when a big blow is coming, those who cannot run gather behind the shield and barely feel it", () => {
    const sc = scene({
      brakk: [9, 0],
      companions: { dorn: [2.4, 0.4], quill: [3.2, 0] },
      monsters: [["goblin-chief", [0, 0]]],
    });
    const quill = sc.ids.quill as string;
    begin(sc, quill, "cinderfall", "m1");
    begin(sc, "m1", "chief-quake", quill);
    const events = play(sc, 3.6);
    expect(of(events, "shielded").map((e) => e.unit)).toEqual(expect.arrayContaining(["p2", "p3"]));
    expect(unit(sc, quill).hp).toBeGreaterThan(unit(sc, quill).maxHp * 0.7);
    // Behind the shield the spell goes on.
    expect(body(sc, quill).move?.id).toBe("cinderfall");
  });

  it("the shield holds for the whole blow, even one that downs its bearer", () => {
    const sc = scene({
      brakk: [9, 0],
      companions: { dorn: [2, 0], finch: [3, 0] },
      monsters: [["goblin-chief", [0, 0]]],
    });
    const now = sc.state.time;
    unit(sc, "p2").hp = 1;
    body(sc, "p2").angle = Math.PI;
    body(sc, "p2").move = {
      id: "shield-brace",
      startedAt: now,
      hitsAt: now,
      endsAt: now + 9,
      struck: true,
    };
    body(sc, "p3").staggerUntil = 99;
    begin(sc, "m1", "chief-quake", "p3");
    play(sc, 3.5);
    expect(unit(sc, "p2").downed).toBe(true);
    expect(unit(sc, "p3").downed).toBe(false);
  });

  it("without a shield to stand behind, they run out of its reach", () => {
    const sc = scene({
      brakk: [9, 0],
      companions: { finch: [3, 0] },
      monsters: [["goblin-chief", [0, 0]]],
    });
    begin(sc, "m1", "chief-quake", sc.ids.finch as string);
    play(sc, 3.6);
    const finch = sc.ids.finch as string;
    expect(gap(body(sc, finch).pos, body(sc, "m1").pos)).toBeGreaterThan(5.8);
    expect(unit(sc, finch).hp).toBe(unit(sc, finch).maxHp);
  });

  it("a frontliner takes the enemies nobody holds, not the one the player is fighting", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [2.5, 0] },
      monsters: [
        ["goblin-shieldbearer", [1.2, 0]],
        ["goblin-shieldbearer", [5.5, 1]],
        ["goblin-shieldbearer", [5.5, -1]],
      ],
    });
    play(sc, 2);
    expect(["m2", "m3"]).toContain(body(sc, sc.ids.dorn as string).target);
  });

  it("a healer goes to whoever is badly hurt", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { odo: [4, 0] },
      monsters: [["goblin-shieldbearer", [8, 0]]],
    });
    unit(sc, "p1").hp = 15;
    const events = play(sc, 3);
    expect(of(events, "healed").filter((e) => e.unit === "p1")).toHaveLength(1);
  });
});

describe("combos are felt, not constant", () => {
  const charge = { skill: "charge", aim: { x: 3, y: 0 } };
  it("a companion follows up on what the player lays, but not twice in a row", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [2, 2] },
      monsters: [["goblin-chief", [2.5, 0]]],
    });
    const first = play(sc, 1.5, charge);
    expect(of(first, "answered")).toMatchObject([{ unit: "p2", target: "m1" }]);
    body(sc, "p1").ready["charge"] = 0;
    expect(of(play(sc, 1, charge), "answered")).toEqual([]);
  });

  it("an opening makes the player's matching skill ready", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [1.5, 1.5] },
      monsters: [["goblin-chief", [1.4, 0]]],
    });
    sc.state.openingReadyAt = 0;
    body(sc, "p1").ready["crushing-blow"] = 1e6;
    const events = play(sc, 2, { attack: true, aim: { x: 1, y: 0 } });
    expect(of(events, "opened")).toMatchObject([
      { unit: "p2", target: "m1", skill: "crushing-blow", status: "exposed" },
    ]);
    expect(body(sc, "p1").ready["crushing-blow"]).toBe(0);
  });

  it("companions open for the player only now and then", () => {
    const index = indexContent(content);
    const fight = content.brawl.fights[0];
    if (!fight) throw new Error("no fight");
    const build = (id: string) =>
      index.presets.get(id) as NonNullable<ReturnType<typeof index.presets.get>>;
    let state = createBrawl(content, {
      fight: fight.id,
      leader: build(fight.leader),
      companions: fight.companions.map(build),
      seed: 2,
    });
    const rng = createRng(1);
    const opened: number[] = [];
    while (!state.combat.winner && state.time < 120) {
      const step = stepBrawl(content, state, autoBrawlInput(content, state, rng));
      state = step.state;
      if (of(step.events, "opened").length > 0) opened.push(state.time);
    }
    expect(state.combat.winner).not.toBeNull();
    opened.forEach((t, i) => {
      if (i > 0) expect(t - (opened[i - 1] as number)).toBeGreaterThan(12);
    });
  });
});

describe("companions call out", () => {
  it("one in trouble says so, once until it has recovered", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { finch: [3, 0] },
      monsters: [["giant-rat", [8, 0]]],
    });
    const finch = unit(sc, id(sc, "finch"));
    finch.hp = Math.floor(finch.maxHp * 0.3);
    expect(of(play(sc, 1), "said").filter((e) => e.kind === "hurt")).toHaveLength(1);
    expect(of(play(sc, 20), "said").filter((e) => e.kind === "hurt")).toHaveLength(0);
    unit(sc, id(sc, "finch")).hp = finch.maxHp;
    play(sc, 1);
    unit(sc, id(sc, "finch")).hp = 1;
    expect(of(play(sc, 1), "said").filter((e) => e.kind === "hurt")).toHaveLength(1);
  });

  it("when somebody goes down, the nearest companion calls out", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [3, 0], finch: [-5, 0], quill: [2, 0] },
      monsters: [["goblin-shieldbearer", [4, 0]]],
    });
    unit(sc, id(sc, "dorn")).hp = 1;
    begin(sc, "m1", "goblin-club", id(sc, "dorn"));
    const events = play(sc, 1.2);
    expect(of(events, "downed").map((e) => e.unit)).toEqual([id(sc, "dorn")]);
    expect(of(events, "said").filter((e) => e.kind === "fallen")).toEqual([
      expect.objectContaining({ unit: id(sc, "quill"), text: "No! Get up!" }),
    ]);
  });
});
