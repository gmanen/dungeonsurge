import { describe, expect, it } from "vitest";
import { loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (combat: any, d: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(d.combat, d))).toContainEqual(expect.stringContaining(text));

describe("how fights play, in the data", () => {
  it("two moves with the same id are refused, and a move nobody uses", () => {
    fires((c) => c.moves.push({ ...c.moves[0] }), "two moves have the same id");
    fires((c) => (c.moves[0].id = "swipe"), "combat.moves.swipe: a skill has the same id");
    fires((c) => (c.minds.takeOn = c.minds.leash + 1), "combat.minds: takeOn is farther");
    fires((c) => (c.answers.together.statuses = ["dizzy"]), 'together: unknown status "dizzy"');
    fires(
      (c) => c.moves.push({ ...c.moves[0], id: "spare" }),
      "combat.moves.spare: nobody uses it",
    );
  });

  it("somebody alone never faces more monsters at once than a party", () => {
    fires((c) => (c.attackers.party.onOne = c.attackers.party.total + 1), "attackers.party: more");
    fires((c) => (c.attackers.alone.onOne = c.attackers.alone.total + 1), "attackers.alone: more");
    fires((c) => (c.attackers.alone.apart = 0), "somebody alone would face more");
  });

  it("a row of blows that leaves no time to dodge is refused, and one that leads nowhere", () => {
    const cleave = (c: any) => c.moves.find((m: any) => m.id === "chief-cleave");
    fires((c) => (cleave(c).then = ["moonwalk"]), 'then names unknown move "moonwalk"');
    fires((c) => (cleave(c).then = ["blade-1"]), "but a dodge takes");
    fires((c) => {
      cleave(c).then = ["heavy-club"];
      c.moves.find((m: any) => m.id === "heavy-club").then = ["goblin-club"];
    }, "can't have a `then` of its own");
    fires((c) => (c.attackers.chained = 0.5), "chained is shorter");
    fires((c) => (c.attackers.party.apart = 0.7), "difficulties.hard: blows fall closer together");
  });

  it("a weapon's heavy and special attacks exist, and the special one takes a while to come back", () => {
    const move = (c: any, id: string) => c.moves.find((m: any) => m.id === id);
    fires((_, d) => (d.weapons[0].heavy = "moonwalk"), 'unknown move "moonwalk"');
    fires((_, d) => (d.weapons[0].special = "moonwalk"), 'unknown move "moonwalk"');
    fires((_, d) => (d.weapons[0].special = "blade-1"), "needs a cooldown");
    fires((c) => (move(c, "parry").power = 1), "a parry strikes nobody");
    fires((c) => (move(c, "parry").parry.leaves.status = "dizzy"), 'unknown status "dizzy"');
    fires((c) => (move(c, "bow-heavy").bursts = { radius: 1 }), "only a shot that stops");
    fires((c) => (move(c, "fire-wall").repeats = { times: 2, every: 1 }), "only what falls on a");
  });

  it("a call for monsters there are not, one without end, and a climb that lands on nobody are refused", () => {
    const refused = (change: (skill: (id: string) => any) => void, words: string) =>
      expect(
        issuesFor((c: any) => change((id) => c.skills.find((s: any) => s.id === id))).join("\n"),
      ).toContain(words);
    refused(
      (s) => (s("to-the-roof").move.calls.monster = "dragon"),
      'calls unknown monster "dragon"',
    );
    refused((s) => (s("to-the-roof").move.calls.monster = "weaver"), "there would be no end");
    refused((s) => (s("to-the-roof").move.climbs.lands = "moonwalk"), 'unknown move "moonwalk"');
    refused((s) => (s("to-the-roof").move.climbs.lands = "rat-bite"), "must strike all round");
    refused((s) => (s("to-the-roof").job = "warrior"), "only monsters call others or climb");
    fires((c) => (c.moves[0].calls = { monster: "hatchling", count: 1, most: 1 }), "only a skill");
  });

  it("every move of the game says what kind of magic or blow it is drawn as, and only known ones", () => {
    const { skills, combat } = loadContent();
    const without = [
      ...skills.flatMap((s) => (s.move ? [{ id: s.id, ...s.move }] : [])),
      ...combat.moves,
    ]
      .filter((m) => m.look === undefined)
      .map((m) => m.id);
    expect(without).toEqual([]);
    fires((c) => (c.moves[0].look = "glitter"), 'unknown look "glitter"');
  });

  it("no kind is drawn in the red of the enemies' warnings", () => {
    for (const { id, core, color, edge } of loadContent().looks)
      for (const hex of [core, color, edge]) {
        const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
        expect(r! > 200 && g! < 100 && b! < 100, `${id} ${hex}`).toBe(false);
      }
  });

  it("a type of weapon with an unknown move is refused", () => {
    fires((_, d) => (d.weapons[0].basic[0] = "moonwalk"), 'unknown move "moonwalk"');
    fires((_, d) => (d.weapons[0].strike = "moonwalk"), 'unknown move "moonwalk"');
  });

  it("a type of weapon that no job allows is refused", () => {
    fires((_, d) => {
      for (const job of d.jobs) job.weapons = job.weapons.filter((w: string) => w !== "bow");
    }, "weapons.bow: no job lets anybody fight with it");
  });

  it("a job allows types of weapon that exist, and none its earlier jobs allow already", () => {
    const job = (d: any, id: string) => d.jobs.find((j: any) => j.id === id);
    fires((_, d) => job(d, "thief").weapons.push("flail"), "jobs.thief: unknown type of weapon");
    fires(
      (_, d) => job(d, "knight").weapons.push("sword"),
      'jobs.knight: "sword" is already allowed by "adventurer"',
    );
  });

  it("a weapon or bare hands of an unknown type are refused, and a monster with an unknown move", () => {
    fires(
      (_, d) => (d.items.find((i: any) => i.attack).attack.type = "flail"),
      'unknown type of weapon "flail"',
    );
    fires(
      (_, d) => (d.rules.combat.unarmed.type = "flail"),
      "rules.combat.unarmed: unknown type of weapon",
    );
    fires((_, d) => (d.monsters[0].attack.move = "moonwalk"), 'unknown move "moonwalk"');
  });

  it("the flank cannot start behind the rear", () => {
    fires((_, d) => (d.rules.combat.facing = { flank: 150, rear: 90 }), "rules.combat.facing");
  });
});
