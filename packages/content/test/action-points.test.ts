import { describe, expect, it } from "vitest";
import {
  loadContent,
  payoffStatuses,
  setsUp,
  statusesApplied,
  statusesCaused,
  terrainsCreated,
} from "../src/index.ts";
import { cloneRaw, issuesFor } from "./helpers.ts";
import { validateContent } from "../src/index.ts";

const skill = (d: Record<string, any>, id: string) => d.skills.find((s: any) => s.id === id);
const monster = (d: Record<string, any>, id: string) => d.monsters.find((m: any) => m.id === id);
const item = (d: Record<string, any>, id: string) => d.items.find((i: any) => i.id === id);
const contains = (text: string) => expect.stringContaining(text);

/** A payoff on Smite, for the checks below: +50% against a Weak target. */
const withPayoff = (d: Record<string, any>, payoff: Record<string, unknown>): void => {
  const smite = skill(d, "smite");
  smite.attributes.bonus = { base: 1.5, perLevel: 0 };
  smite.payoff = { on: "target", statuses: ["weak"], ...payoff };
};

describe("action points in the data (D29)", () => {
  const c = loadContent();

  it("every active skill costs action points, and nothing else has a cost", () => {
    for (const s of c.skills) {
      if (s.kind === "active") expect(s.cost?.ap, s.id).toBeGreaterThan(0);
      else expect(s.cost, s.id).toBeUndefined();
    }
    expect(issuesFor((d) => delete skill(d, "swipe").cost)).toContainEqual(
      contains("skills.swipe: active skills need a cost in action points"),
    );
    expect(issuesFor((d) => (skill(d, "toughness").cost = { ap: 1 }))).toContainEqual(
      contains("skills.toughness: only active skills have a cost"),
    );
  });

  it("no job skill costs more than a character has per turn", () => {
    const perTurn = c.rules.combat.actionPoints.perTurn;
    for (const s of c.skills) {
      if (s.job !== undefined) expect(s.cost?.ap ?? 0, s.id).toBeLessThanOrEqual(perTurn);
    }
    expect(issuesFor((d) => (skill(d, "swipe").cost.ap = perTurn + 1))).toContainEqual(
      contains(`skills.swipe: costs ${perTurn + 1} action points, more than the ${perTurn}`),
    );
  });

  it("the cost says what a skill is: one that only lays statuses, a pure setup, costs 1 or 2 action points", () => {
    const pureSetups = c.skills.filter(
      (s) => s.kind === "active" && (s.effects ?? []).every((effect) => effect.type === "status"),
    );
    expect(pureSetups.length).toBeGreaterThan(0);
    for (const s of pureSetups) expect(s.cost?.ap, s.id).toBeLessThanOrEqual(2);
  });

  it("a basic attack never costs more than a turn gives", () => {
    expect(c.rules.combat.actionPoints.attack).toBeLessThanOrEqual(
      c.rules.combat.actionPoints.perTurn,
    );
    expect(issuesFor((d) => (d.rules.combat.actionPoints.attack = 7))).toContainEqual(
      contains("rules.combat.actionPoints: a basic attack costs more than a turn gives"),
    );
    expect(issuesFor((d) => (item(d, "dagger").attack.ap = 7))).toContainEqual(
      contains("items.dagger: its attack costs more action points than a turn gives"),
    );
  });

  it("a monster can pay for its attack and for each of its skills", () => {
    const { perTurn, attack } = c.rules.combat.actionPoints;
    for (const m of c.monsters) {
      const points = m.actionPoints ?? perTurn;
      expect(m.attack.ap ?? attack, m.id).toBeLessThanOrEqual(points);
      for (const id of m.skills) {
        const cost = c.skills.find((s) => s.id === id)?.cost?.ap ?? 0;
        expect(cost, `${m.id}: ${id}`).toBeLessThanOrEqual(points);
      }
    }
    expect(issuesFor((d) => (monster(d, "giant-rat").actionPoints = 2))).toContainEqual(
      contains("monsters.giant-rat: its attack costs 3 action points and it has 2 per turn"),
    );
    expect(issuesFor((d) => (monster(d, "cave-spider").actionPoints = 1))).toContainEqual(
      contains('monsters.cave-spider: "web-spit" costs 2 action points and it has 1 per turn'),
    );
  });

  it("an elite can pay for its extra skill", () => {
    const issues = issuesFor((d) => {
      monster(d, "giant-rat").attack.ap = 1;
      monster(d, "giant-rat").actionPoints = 1;
      const encounter = d.encounters.find((e: any) =>
        e.monsters.some((m: any) => m.monster === "giant-rat"),
      );
      const rat = encounter.monsters.find((m: any) => m.monster === "giant-rat");
      rat.elite = { name: "Old Gnawer", extraSkills: ["war-cry"] };
    });
    expect(issues).toContainEqual(
      contains('elite "Old Gnawer" cannot pay for "war-cry" with 1 action points per turn'),
    );
  });
});

describe("payoffs in the data (D28)", () => {
  it("a well-formed payoff is accepted", () => {
    const data = cloneRaw();
    withPayoff(data, { damage: "bonus", consumes: true });
    expect(validateContent(data).issues).toEqual([]);
  });

  it("names statuses and attributes that exist", () => {
    expect(
      issuesFor((d) => withPayoff(d, { statuses: ["soggy"], damage: "bonus" })),
    ).toContainEqual(contains('skills.smite: payoff names unknown status "soggy"'));
    expect(issuesFor((d) => withPayoff(d, { damage: "oops" }))).toContainEqual(
      contains('skills.smite: payoff reads unknown attribute "oops"'),
    );
    expect(
      issuesFor((d) =>
        withPayoff(d, { effects: [{ type: "status", status: "soggy", turns: "bonus" }] }),
      ),
    ).toContainEqual(contains('payoff.effects[0] applies unknown status "soggy"'));
  });

  it("gives something: damage, effects or action points back", () => {
    expect(issuesFor((d) => withPayoff(d, {}))).toContainEqual(
      contains("skills.smite: payoff gives nothing"),
    );
  });

  it("only gives action points back on a skill with a cooldown, so it cannot be used without end", () => {
    expect(
      issuesFor((d) => {
        withPayoff(d, { refund: "bonus" });
        delete skill(d, "smite").cooldown;
      }),
    ).toContainEqual(contains("a payoff that gives action points back needs a cooldown"));
    const data = cloneRaw();
    withPayoff(data, { refund: "bonus" });
    expect(validateContent(data).issues).toEqual([]);
  });

  it("belongs to an active skill that touches somebody", () => {
    expect(
      issuesFor((d) => {
        skill(d, "toughness").payoff = {
          on: "self",
          statuses: ["blessed"],
          damage: "maxHpBonus",
        };
      }),
    ).toContainEqual(contains("skills.toughness: only active skills have a payoff"));
    expect(
      issuesFor((d) => {
        const hide = skill(d, "hide");
        hide.attributes.bonus = { base: 1.5, perLevel: 0 };
        hide.payoff = { on: "target", statuses: ["weak"], damage: "bonus" };
      }),
    ).toContainEqual(
      contains(
        "skills.hide: payoff is on the target, but the skill touches nobody except its user",
      ),
    );
  });
});

describe("the new trigger conditions (D28)", () => {
  it("leaderExploits needs a skill that applies a status to exploit", () => {
    // Challenge applies a status: the condition can hold.
    const data = cloneRaw();
    skill(data, "challenge").trigger.push({ type: "leaderExploits" });
    expect(validateContent(data).issues).toEqual([]);
    // Exploit Weakness only strikes: it never can.
    expect(
      issuesFor((d) => skill(d, "exploit-weakness").trigger.push({ type: "leaderExploits" })),
    ).toContainEqual(
      contains("skills.exploit-weakness: trigger[1] can never hold, the skill applies no status"),
    );
  });

  it("targetLacksStatus names statuses that exist", () => {
    expect(
      issuesFor((d) =>
        skill(d, "challenge").trigger.push({ type: "targetLacksStatus", statuses: ["soggy"] }),
      ),
    ).toContainEqual(contains('trigger[1] names unknown status "soggy"'));
  });
});

describe("reading combos from the data (D28)", () => {
  const c = loadContent();
  const byId = (id: string) => c.skills.find((s) => s.id === id)!;

  it("lists the statuses a skill applies, also after a hit", () => {
    expect(statusesApplied(byId("charge"))).toEqual(["weak"]);
    expect(statusesApplied(byId("smite")).sort()).toEqual(["slow", "weak"]);
    expect(statusesApplied(byId("swipe"))).toEqual([]);
  });

  it("follows a coated blade and the ground a skill leaves to the statuses they cause", () => {
    // Poison Blade coats the blade; the coating poisons whoever is struck.
    expect(statusesCaused(c, byId("poison-blade")).sort()).toEqual(["poison", "poisoned-blade"]);
    for (const s of c.skills) {
      const fromGround = terrainsCreated(s).flatMap((id) =>
        (c.terrains.find((t) => t.id === id)?.rules ?? []).flatMap((r) =>
          r.type === "status" ? [r.status] : [],
        ),
      );
      expect(statusesCaused(c, s), s.id).toEqual(expect.arrayContaining(fromGround));
    }
  });

  it("a skill sets up a loadout that has a payoff on a status it applies", () => {
    const data = cloneRaw();
    withPayoff(data, { damage: "bonus" });
    const result = validateContent(data);
    if (!result.ok) throw new Error(result.issues.join("\n"));
    const withIt = result.content;
    const charge = withIt.skills.find((s) => s.id === "charge")!;
    expect(payoffStatuses(withIt.skills.find((s) => s.id === "smite")!)).toEqual(["weak"]);
    expect(setsUp(withIt, charge, ["heal", "smite"])).toBe(true); // Charge leaves Weak, Smite pays off on it
    expect(setsUp(withIt, charge, ["heal", "blessing"])).toBe(false);
    // The real Heal and Smite pay off on other statuses than the Weak that Charge leaves.
    expect(setsUp(c, byId("charge"), ["heal", "smite"])).toBe(false);
  });
});
