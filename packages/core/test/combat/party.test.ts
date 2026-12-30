import { describe, expect, it } from "vitest";
import { indexContent } from "@dungeonsurge/content";
import {
  autoInput,
  createCombat,
  createRng,
  encounterSetup,
  partyBuilds,
  stepCombat,
} from "../../src/index.ts";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, unit } from "./helpers.ts";

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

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
    expect(most).toBeLessThanOrEqual(content.combat.attackers.alone.onOne);
  });

  /** When blows fell on the player, in a real encounter that never ends, and how many were on their way at once. */
  const chained = new Set(
    [...content.combat.moves, ...content.skills.flatMap((s) => s.move ?? [])].flatMap(
      (m) => m.then ?? [],
    ),
  );
  const storm = (encounter: string, party: ReturnType<typeof partyBuilds>, seconds = 20) => {
    let s = createCombat(content, encounterSetup(content, { encounter, party, seed: 3 }));
    for (const u of Object.values(s.units)) if (u.team === "players") u.hp = u.maxHp = 1e6;
    const fell: Array<{ at: number; move: string; by: string }> = [];
    /** Everybody who struck, whether it landed or not: a rush says only later whom it ran into. */
    const strikers = new Set<string>();
    let most = 0;
    while (s.time < seconds) {
      const step = stepCombat(content, s);
      s = step.state;
      for (const e of of(step.events, "moveStruck"))
        if (e.unit.startsWith("m") && e.hit.includes("p1"))
          fell.push({ at: s.time, move: e.move, by: e.unit });
      for (const e of of(step.events, "moveStruck"))
        if (e.unit.startsWith("m")) strikers.add(e.unit);
      const coming = Object.entries(s.bodies).filter(
        ([id, b]) => id.startsWith("m") && b.move?.target === "p1" && !b.move.struck,
      );
      most = Math.max(most, coming.length);
    }
    const gaps = fell.slice(1).map((f, i) => ({ move: f.move, gap: f.at - fell[i]!.at }));
    const least = (of: typeof gaps) => Math.min(...of.map((g) => g.gap));
    return {
      fell,
      strikers,
      most,
      closest: least(gaps),
      /** Without those that belong to a row of blows of one monster. */
      apart: least(gaps.filter((g) => !chained.has(g.move))),
    };
  };
  const [brakk] = partyBuilds(content, "starter");

  it.each(["rat-cellar", "goblin-camp", "spider-nest", "crypt-gate", "ossuary"])(
    "somebody alone meets one blow at a time in %s, webs, arrows and volleys included, with time to dodge each",
    (encounter) => {
      const { alone } = content.combat.attackers;
      const { most, closest, apart, fell } = storm(encounter, [brakk!]);
      expect(most).toBe(alone.onOne);
      expect(apart).toBeGreaterThan(alone.apart - 0.05);
      const { dodge } = content.combat.player;
      expect(closest).toBeGreaterThan(dodge.seconds + dodge.cooldown);
      // They are still a threat.
      expect(fell.length).toBeGreaterThan(5);
    },
  );

  it("the pack takes turns: nobody keeps striking while the others only watch", () => {
    const { strikers } = storm("spider-nest", [brakk!], 30);
    expect(strikers.size).toBeGreaterThanOrEqual(5);
  });

  it("somebody just caught in a web is not caught in the next one at once", () => {
    const webs = storm("spider-nest", [brakk!], 40).fell.filter((f) => f.move === "web-spit");
    expect(webs.length).toBeGreaterThan(1);
    webs.slice(1).forEach((web, i) => {
      expect(web.at - webs[i]!.at).toBeGreaterThan(content.combat.attackers.sameSkill);
    });
  });

  it("a party faces more at once than somebody alone, and never more than its limits", () => {
    const { party, alone } = content.combat.attackers;
    let s = createCombat(
      content,
      encounterSetup(content, {
        encounter: "ossuary",
        party: partyBuilds(content, "starter"),
        seed: 3,
      }),
    );
    for (const u of Object.values(s.units)) if (u.team === "players") u.hp = u.maxHp = 1e6;
    let most = 0;
    while (s.time < 20) {
      s = stepCombat(content, s).state;
      const coming = Object.entries(s.bodies).flatMap(([id, b]) => {
        const at = b.move?.target;
        return id.startsWith("m") && b.move && !b.move.struck && at?.startsWith("p") ? [at] : [];
      });
      most = Math.max(most, coming.length);
      for (const who of new Set(coming))
        expect(coming.filter((x) => x === who).length).toBeLessThanOrEqual(party.onOne);
    }
    expect(most).toBeGreaterThan(alone.total);
    expect(most).toBeLessThanOrEqual(party.total);
  });

  it("in a hard run one more strikes at a party at once, and somebody alone still meets one blow at a time", () => {
    const pressure = { more: 1, apart: 0.5 };
    /** The most blows on their way at once: on one of them, and in all. */
    const most = (party: ReturnType<typeof partyBuilds>, harder: boolean) => {
      const setup = encounterSetup(content, { encounter: "ossuary", party, seed: 3 });
      let s = createCombat(content, harder ? { ...setup, pressure } : setup);
      for (const u of Object.values(s.units)) if (u.team === "players") u.hp = u.maxHp = 1e6;
      const top = { onOne: 0, total: 0 };
      while (s.time < 30) {
        s = stepCombat(content, s).state;
        const on = Object.entries(s.bodies).flatMap(([id, b]) =>
          id.startsWith("m") && b.move && !b.move.struck && b.move.target?.startsWith("p")
            ? [b.move.target]
            : [],
        );
        top.total = Math.max(top.total, on.length);
        for (const who of on) top.onOne = Math.max(top.onOne, on.filter((x) => x === who).length);
      }
      return top;
    };
    const { party, alone } = content.combat.attackers;
    const starter = partyBuilds(content, "starter");
    const hard = most(starter, true);
    expect(hard.total).toBeGreaterThan(most(starter, false).total);
    expect(hard.total).toBeLessThanOrEqual(party.total + 1);
    expect(hard.onOne).toBeLessThanOrEqual(party.onOne + 1);
    expect(most([brakk!], true).total).toBe(alone.total);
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

describe("companions stay with the player", () => {
  const { leash, takeOn } = content.combat.minds;
  /** An archer that backs away from Dorn, and a player who stays where they are. */
  const chase = () => {
    const sc = scene(
      { brakk: [-6, 0], companions: { dorn: [-5, 0] }, monsters: [["skeleton-archer", [0, 0]]] },
      { awake: true },
    );
    for (const u of Object.values(sc.state.units)) u.hp = u.maxHp = 9999;
    return sc;
  };
  const away = (sc: ReturnType<typeof scene>, who: string) =>
    gap(body(sc, who).pos, body(sc, "brakk").pos);

  it("a companion lets an archer that keeps backing away go, and does not set off again and again", () => {
    const sc = chase();
    let farthest = 0;
    for (let i = 0; i < 80; i++) {
      play(sc, 0.1);
      farthest = Math.max(farthest, away(sc, "dorn"));
    }
    expect(farthest).toBeGreaterThan(takeOn);
    expect(farthest).toBeLessThan(leash + 1);
    for (let i = 0; i < 100; i++) {
      play(sc, 0.1);
      expect(away(sc, "dorn")).toBeLessThan(3);
    }
  });

  it("when the player moves up, the companion goes for the archer again", () => {
    const sc = chase();
    play(sc, 10);
    expect(body(sc, "dorn").plan?.kind).toBe("follow");
    play(sc, 1.2, { move: { x: 1, y: 0 } });
    expect(body(sc, "dorn").plan).toMatchObject({ kind: "fight", foe: "m1" });
  });

  it("the way round a wall counts, not the distance through it", () => {
    const wall = Array.from({ length: 24 }, (_, i) => i - 12).flatMap((r) =>
      [2, 3].map((x): [number, number] => [x - Math.ceil(r / 2), r]),
    );
    const at = {
      brakk: [0, 0] as [number, number],
      companions: { dorn: [0, 1] as [number, number] },
      monsters: [["goblin-shieldbearer", [5, 0]]] as Array<[string, [number, number]]>,
    };
    const open = scene(at);
    play(open, 1);
    expect(body(open, "dorn").plan?.kind).toBe("fight");
    const walled = scene(at, { blocked: wall });
    play(walled, 1);
    expect(body(walled, "dorn").plan?.kind).toBe("follow");
  });

  it("a companion does not rush past the leash", () => {
    // Dorn rushes in when the player leaves an enemy Weak.
    const rushes = (dorn: number) => {
      const sc = scene({
        brakk: [-8, 0],
        companions: { dorn: [dorn, 0] },
        monsters: [["goblin-shieldbearer", [dorn + 3, 0]]],
      });
      Object.assign(body(sc, "dorn"), {
        ready: {},
        order: { kind: "answer", move: "exploit-weakness", target: "m1", from: 0, until: 2 },
      });
      return of(play(sc, 0.3), "moveStarted").some((e) => e.move === "exploit-weakness");
    };
    expect(rushes(-6)).toBe(true);
    expect(rushes(-1)).toBe(false);
  });
});

describe("companions weigh the situation", () => {
  it("a mage in a long spell gets a guard between them and the enemy", () => {
    const sc = scene({
      brakk: [-4, 0],
      companions: { quill: [0, 0], dorn: [0, 3] },
      monsters: [["goblin-shieldbearer", [5, 0]]],
    });
    begin(sc, "quill", "cinderfall", "m1");
    body(sc, "m1").target = "p2";
    play(sc, 2.5);
    const dorn = body(sc, "dorn");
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
    const quill = "quill";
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
    const quill = "quill";
    begin(sc, quill, "cinderfall", "m1");
    begin(sc, "m1", "ground-slam", quill);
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
      id: "shield-wall",
      startedAt: now,
      hitsAt: now,
      endsAt: now + 9,
      struck: true,
    };
    body(sc, "p3").staggerUntil = 99;
    begin(sc, "m1", "ground-slam", "p3");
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
    begin(sc, "m1", "ground-slam", "finch");
    play(sc, 3.42);
    const finch = "finch";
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
    expect(["m2", "m3"]).toContain(body(sc, "dorn").target);
  });

  it("a healer goes to whoever is badly hurt", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { odo: [4, 0] },
      monsters: [["goblin-shieldbearer", [8, 0]]],
    });
    unit(sc, "p1").hp = 15;
    body(sc, "odo").ready = {};
    const events = play(sc, 3);
    expect(of(events, "healed")[0]?.unit).toBe("p1");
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
    const { builds, parties } = indexContent(content);
    const party = parties.get("starter");
    if (!party) throw new Error("no starter party");
    let state = createCombat(
      content,
      encounterSetup(content, {
        encounter: "goblin-raid",
        party: [party.leader, ...party.companions].map((id) => builds.get(id) as never),
        seed: 2,
      }),
    );
    const rng = createRng(1);
    const opened: number[] = [];
    while (!state.winner && state.time < 120) {
      const step = stepCombat(content, state, autoInput(content, state, rng));
      state = step.state;
      if (of(step.events, "opened").length > 0) opened.push(state.time);
    }
    expect(state.winner).not.toBeNull();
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
    const finch = unit(sc, "finch");
    finch.hp = Math.floor(finch.maxHp * 0.3);
    expect(of(play(sc, 1), "said").filter((e) => e.kind === "hurt")).toHaveLength(1);
    expect(of(play(sc, 20), "said").filter((e) => e.kind === "hurt")).toHaveLength(0);
    unit(sc, "finch").hp = finch.maxHp;
    play(sc, 1);
    unit(sc, "finch").hp = 1;
    expect(of(play(sc, 1), "said").filter((e) => e.kind === "hurt")).toHaveLength(1);
  });

  it("when somebody goes down, the nearest companion calls out", () => {
    const sc = scene({
      brakk: [0, 0],
      companions: { dorn: [3, 0], finch: [-5, 0], quill: [2, 0] },
      monsters: [["goblin-shieldbearer", [4, 0]]],
    });
    unit(sc, "dorn").hp = 1;
    body(sc, "dorn").staggerUntil = 99;
    begin(sc, "m1", "goblin-club", "dorn");
    const events = play(sc, 1.2);
    expect(of(events, "downed").map((e) => e.unit)).toEqual(["p2"]);
    expect(of(events, "said").filter((e) => e.kind === "fallen")).toEqual([
      expect.objectContaining({ unit: "p4", text: "No! Get up!" }),
    ]);
  });

  it("companions who are related have lines of their own for each other", () => {
    /** What Quill says when Dorn goes down, being friends with `friend`. */
    const lineFor = (friend: string) => {
      const bonds = [
        { companion: friend, about: "Old friends.", lines: { fallen: ["Not you! Get up!"] } },
      ];
      const data = {
        ...content,
        companions: content.companions.map((c) => (c.id === "quill" ? { ...c, bonds } : c)),
      };
      const sc = scene(
        {
          brakk: [0, 0],
          companions: { dorn: [3, 0], quill: [2, 0] },
          monsters: [["goblin-shieldbearer", [4, 0]]],
        },
        { content: data },
      );
      unit(sc, "dorn").hp = 1;
      body(sc, "dorn").staggerUntil = 99;
      begin(sc, "m1", "goblin-club", "dorn");
      return of(play(sc, 1.2), "said").find((e) => e.kind === "fallen")?.text;
    };
    expect(lineFor("dorn")).toBe("Not you! Get up!");
    expect(lineFor("finch")).toBe("No! Get up!");
  });

  it("a mage says the words of a long spell in order, in a voice of its own", () => {
    const sc = scene({
      brakk: [-6, 0],
      companions: { quill: [0, 0] },
      monsters: [["goblin-shieldbearer", [5, 0]]],
    });
    begin(sc, "quill", "cinderfall", "m1");
    const { lines } = content.companions.find((c) => c.id === "quill")!;
    const said = of(play(sc, 9), "said");
    expect(said.filter((e) => e.kind === "chant").map((e) => e.text)).toEqual(lines.chant);
    expect(said.filter((e) => e.kind === "release").map((e) => e.text)).toEqual(lines.release);
  });
});
