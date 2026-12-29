import { describe, expect, it } from "vitest";
import { foesOf } from "../../src/combat/context.ts";
import { content } from "../helpers.ts";
import { begin, body, of, play, scene, suffer, unit } from "./helpers.ts";

const weaver = content.skills.find((s) => s.id === "to-the-roof")!.move!;
const lands = content.combat.moves.find((m) => m.id === weaver.climbs!.lands)!;

/** The Weaver goes up to the roof, over somebody who can take it. */
const roof = (at: [number, number] = [4, 0]) => {
  const sc = scene({ brakk: at, monsters: [["weaver", [0, 0]]] }, { awake: true });
  unit(sc, "brakk").hp = unit(sc, "brakk").maxHp = 999;
  begin(sc, "m1", "to-the-roof", "brakk");
  play(sc, weaver.windup + 0.1);
  return sc;
};
const young = (sc: ReturnType<typeof roof>) =>
  Object.values(sc.state.units).filter((u) => u.sourceId === weaver.calls!.monster);

describe("a monster that climbs out of reach", () => {
  it("calls its young as it goes, and nothing strikes it up there", () => {
    const sc = roof();
    expect(body(sc, "m1").aloft).not.toBeNull();
    expect(young(sc)).toHaveLength(weaver.calls!.count);
    expect(foesOf(sc.state, unit(sc, "brakk")).map((u) => u.id)).not.toContain("m1");
    const { hp } = unit(sc, "m1");
    body(sc, "brakk").pos = { x: body(sc, "m1").pos.x + 1, y: body(sc, "m1").pos.y };
    suffer(sc, "m1", "burning", 3);
    play(sc, 1.2, { attack: true, aim: body(sc, "m1").pos });
    expect(unit(sc, "m1").hp).toBe(hp);
  });

  it("nobody has it open for the player any more", () => {
    const sc = scene({ brakk: [4, 0], monsters: [["weaver", [0, 0]]] }, { awake: true });
    begin(sc, "m1", "to-the-roof", "brakk");
    sc.state.opening = { by: "p1", on: "m1", skill: "crushing-blow", status: "exposed", until: 60 };
    play(sc, weaver.windup - 0.1);
    expect(sc.state.opening).not.toBeNull();
    play(sc, 0.2);
    expect(sc.state.opening).toBeNull();
  });

  it("the fight is not won while it is up there, though everybody else is down", () => {
    const sc = roof();
    for (const u of young(sc)) Object.assign(u, { hp: 0, downed: true });
    play(sc, 0.2);
    expect(sc.state.winner).toBeNull();
  });

  it("comes down once its young are down, long before its time", () => {
    const sc = roof();
    for (const u of young(sc)) Object.assign(u, { hp: 0, downed: true });
    const events = play(sc, 5);
    expect(of(events, "cameDown")).toHaveLength(1);
    expect(sc.state.time).toBeLessThan(weaver.climbs!.seconds);
    expect(body(sc, "m1").aloft).toBeNull();
  });

  it("comes down by itself when they are left alone", () => {
    const sc = roof();
    for (const u of young(sc)) u.speed = 0;
    expect(of(play(sc, weaver.climbs!.seconds - 1), "cameDown")).toHaveLength(0);
    expect(of(play(sc, 6), "cameDown")).toHaveLength(1);
  });

  it("its shadow comes after somebody, but stands still while it falls: they can walk out of it", () => {
    const sc = roof();
    for (const u of young(sc)) Object.assign(u, { hp: 0, downed: true });
    while (body(sc, "m1").move?.id !== lands.id) {
      play(sc, 0.05);
      expect(sc.state.time).toBeLessThan(10);
    }
    const over = { ...body(sc, "m1").pos };
    const events = play(sc, lands.windup + 0.1, { move: { x: 1, y: 0 } });
    const [fell] = of(events, "moveStruck").filter((e) => e.move === lands.id);
    expect(fell?.hit).toEqual([]);
    expect(body(sc, "m1").pos.x).toBeCloseTo(over.x, 1);
  });

  it("strikes whoever stays under it", () => {
    const sc = roof();
    for (const u of young(sc)) Object.assign(u, { hp: 0, downed: true });
    const struck = of(play(sc, 5), "moveStruck").filter((e) => e.move === lands.id);
    expect(struck[0]?.hit).toEqual(["p1"]);
  });
});

describe("a call for help", () => {
  it("never brings more than the most there may be", () => {
    const sc = roof();
    body(sc, "m1").aloft = null;
    body(sc, "m1").move = null;
    begin(sc, "m1", "to-the-roof", "brakk");
    play(sc, weaver.windup + 0.1);
    expect(young(sc)).toHaveLength(weaver.calls!.most);
  });
});

describe("a spell that falls on several places", () => {
  const rain = content.skills.find((s) => s.id === "web-rain")!.move!;
  const cast = () => {
    const sc = scene({ brakk: [5, 0], monsters: [["weaver", [0, 0]]] }, { awake: true });
    body(sc, "m1").ready["web-rain"] = 0;
    while (body(sc, "m1").move?.id !== "web-rain") {
      play(sc, content.combat.tickSeconds);
      expect(sc.state.time).toBeLessThan(5);
    }
    return sc;
  };

  it("shows all of them from the start, and strikes whoever stands on any", () => {
    const sc = cast();
    play(sc, rain.windup - 0.1);
    const { at, around } = body(sc, "m1").move!;
    if (rain.shape.type !== "spot") throw new Error("not a spot");
    expect(around).toHaveLength(rain.shape.scatter!.places);
    body(sc, "brakk").pos = { x: at!.x + around![0]!.x, y: at!.y + around![0]!.y };
    const [struck] = of(play(sc, 0.2), "moveStruck");
    expect(struck?.also).toHaveLength(around!.length);
    expect(struck?.hit).toEqual(["p1"]);
  });

  it("leaves whoever stands beside them alone", () => {
    const sc = cast();
    play(sc, rain.windup - 0.1);
    body(sc, "brakk").pos = { x: 5, y: 7 };
    expect(of(play(sc, 0.2), "moveStruck")[0]?.hit).toEqual([]);
  });
});

describe("a monster's last resort", () => {
  it("is not used before it is hurt", () => {
    const sc = scene({ brakk: [2, 0], monsters: [["goblin-chief", [0, 0]]] }, { awake: true });
    unit(sc, "brakk").hp = unit(sc, "brakk").maxHp = 999;
    const ready = () =>
      (body(sc, "m1").ready = Object.fromEntries(
        unit(sc, "m1").loadout.map((id) => [id, id === "bull-rush" ? 0 : 1e6]),
      ));
    ready();
    const started = () => of(play(sc, 5), "moveStarted").map((e) => e.move);
    expect(started()).not.toContain("bull-rush");
    unit(sc, "m1").hp = Math.floor(unit(sc, "m1").maxHp / 2);
    ready();
    expect(started()).toContain("bull-rush");
  });
});
