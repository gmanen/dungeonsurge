import { loadCity, loadContent } from "@dungeonsurge/content";
import { createRng } from "@dungeonsurge/core";
import { describe, expect, it } from "vitest";
import { activityOf } from "../src/scene/idles.ts";
import { Company } from "../src/town/company.ts";
import { gatherFolk, peopled, settled } from "../src/town/folk.ts";
import { clear, gather, walk, type Spot, type Walker } from "../src/town/walk.ts";
import { Ground, route } from "../src/town/way.ts";

const content = loadContent();
const city = loadCity();
const all = new Set(
  [...city.buildings, ...city.stalls].map((b) => b.id).concat(city.background.map((b) => b.model)),
);
const ground = new Ground(settled(city), all);
ground.work();
const folk = gatherFolk(city);
const people = peopled(city, folk);
const STEP = 1 / 20;
const far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const likes = ["quill", "dorn", "finch"].map(
  (id) => content.companions.find((c) => c.id === id)!.personality,
);

/** A party in the city; `go` leads the first there, or lets it stand, and calls `look` at every moment. */
function visit(at: Spot, seed = 1) {
  const party = gather(city, all, at, 4);
  let leader: Walker[] = party.slice(0, 1);
  const company = new Company(settled(city), all, ground, content, party, likes, createRng(seed));
  const go = (to: Spot | null, seconds: number, look: () => void = () => {}): void => {
    let way = to ? route(ground, leader[0]!.at, to) : [];
    for (let t = 0; t < seconds && (!to || way[0]); t += STEP) {
      const was = leader[0]!.at;
      leader = walk(people, all, leader, null, way[0] ?? null, STEP);
      const first = leader[0]!;
      if (way[0] && far(way[0], first.at) < 0.4) way = way.slice(1);
      company.step(people, first, far(was, first.at) > STEP, folk, STEP);
      look();
    }
  };
  return {
    company,
    go,
    first: () => leader[0]!.at,
    behind: () => Math.max(...company.walkers.map((m) => far(m.at, leader[0]!.at))),
  };
}
/** Between the stalls and the board. */
const MARKET: Spot = [5, -22.5];

describe("the first's company in the city", () => {
  it("each thing to do has its movement, and room before it", () => {
    const { offers } = visit(MARKET).company;
    expect(new Set(offers.map((o) => o.idle.id)).size).toBe(5);
    for (const { idle, at, approach } of offers) {
      expect(activityOf(idle.action), idle.id).not.toBeNull();
      // One steps up to most things, and sits down in the middle of a bench.
      const near = idle.id === "sit-bench" ? 1.3 : 0.75;
      expect(far(at, approach), `${idle.id} at ${at.join()}`).toBeLessThan(near);
      expect(far(clear(settled(city), all, approach), approach), at.join()).toBeLessThan(0.05);
    }
  });

  it("offers something in every guild's ground, and nothing in a gate", () => {
    const { offers } = visit(MARKET).company;
    for (const { id, at } of city.buildings.filter((b) => b.id.endsWith("-board")))
      expect(
        offers.filter((o) => o.idle.id === "read-notices" && far(o.at, at) < 2).length,
        id,
      ).toBe(2);
    for (const { model, at } of city.background)
      if (model.endsWith("-gate"))
        expect(
          offers.every((o) => far(o.at, at) > 4),
          `${model} at ${at.join()}`,
        ).toBe(true);
  });

  it("does something else before long while the first stands about", () => {
    const done = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const { company, go } = visit(MARKET, seed);
      go(null, 90, () => company.walkers.forEach(({ doing }) => doing && done.add(doing)));
    }
    expect([...done]).toEqual(expect.arrayContaining(["browse", "read-notices"]));
    expect(done.size).toBeGreaterThan(6);
    // No blades in the market.
    expect(done.has("practise")).toBe(false);
  });

  it("whoever loves books reads the board more than the others do", () => {
    const read = [0, 0, 0];
    for (let seed = 1; seed <= 12; seed++) {
      const { company, go } = visit([11, -23.5], seed);
      go(null, 60, () =>
        company.walkers.forEach(
          ({ doing }, i) => (read[i]! += doing === "read-notices" ? STEP : 0),
        ),
      );
    }
    expect(read[0]).toBeGreaterThan(read[1]! * 1.3);
    expect(read[0]).toBeGreaterThan(read[2]! * 1.3);
  });

  it("only one speaks at a time, seldom, and is answered", () => {
    let [spoken, silent] = [0, 0];
    for (let seed = 1; seed <= 6; seed++) {
      const { company, go } = visit([2, -14], seed);
      let before: string | null = null;
      const texts: string[] = [];
      go(null, 60, () => {
        const text = company.words?.text ?? null;
        if (text !== before && text) texts.push(text);
        before = text;
        if (text) spoken++;
        else silent++;
      });
      texts.forEach((text, i) => {
        if (i % 2) return;
        const greeting = city.greetings.find((g) => g.say === text);
        expect(texts[i + 1] ?? greeting?.reply).toBe(greeting?.reply);
      });
    }
    expect(spoken).toBeGreaterThan(0);
    expect(spoken / silent).toBeLessThan(0.25);
  });

  it("nobody stands about in a gate or before a door, or inside somebody else", () => {
    for (const gate of city.background.filter((b) => b.model === "guild-gate").slice(0, 6)) {
      const { company, go } = visit(clear(city, all, [gate.at[0], gate.at[1]]), 5);
      go(null, 15);
      go(null, 40, () => {
        for (const mate of company.walkers) {
          if (mate.doing) expect(far(mate.at, gate.at), gate.at.join()).toBeGreaterThan(2.5);
          for (const other of company.walkers)
            if (other !== mate) expect(far(mate.at, other.at)).toBeGreaterThan(0.75);
        }
      });
    }
  });

  it("rests where it is seen, not behind the forges", () => {
    // The forges stand between this place and the camera, a few steps on.
    const forges = city.buildings.find((b) => b.id === "smiths-forges")!;
    let rested = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { company, go } = visit([-67, -21], seed);
      go(null, 60, () => {
        for (const { at, doing } of company.walkers) {
          if (doing !== "sit" && doing !== "stretch" && doing !== "scan") continue;
          rested++;
          const hidden = Math.abs(at[0] - forges.at[0]) < 4 && at[1] > forges.at[1];
          expect(hidden && at[1] < forges.at[1] + 6, at.join()).toBe(false);
        }
      });
    }
    expect(rested).toBeGreaterThan(0);
  });

  it("keeps up with a first who does not stop, and comes to rest beside them", () => {
    const from = city.start;
    for (const [i, to] of (
      [
        [-66, -20],
        [58, -36],
        [-20, -71],
        [30, -72],
        [-66, -45],
      ] as Spot[]
    ).entries()) {
      const { go, behind } = visit(from, i + 1);
      // They were busy when the first set out.
      go(null, 25);
      let worst = 0;
      let t = 0;
      go(clear(city, all, to), 60, () => (worst = (t += STEP) > 4 ? Math.max(worst, behind()) : 0));
      expect(worst, to.join()).toBeLessThan(13);
      go(null, 4);
      // As far off as the rules let anybody roam: one may be looking at something there already.
      const roams = content.rules.run.explore.roam.radius * Math.sqrt(3) * 1.25;
      expect(behind(), to.join()).toBeLessThan(roams + 0.2);
    }
  });

  it("walks spread out, not one behind the other", () => {
    const { go, company, first } = visit([0, -14], 4);
    const aside: number[] = [];
    let t = 0;
    go([0, -26], 20);
    go([-30, -20], 20, () => {
      if ((t += STEP) < 1.5) return;
      aside.push(Math.max(...company.walkers.map((m) => Math.abs(m.at[1] - first()[1]))));
    });
    expect(Math.max(...aside)).toBeGreaterThan(0.8);
  });
});
