import { describe, expect, it } from "vitest";
import {
  applyDrafts,
  collections,
  entriesOf,
  rawContent,
  validateContent,
  type Shape,
} from "@dungeonsurge/content";
import { fieldHelp, readFieldHelp } from "../fieldHelp.ts";
import {
  blank,
  differences,
  fits,
  idFrom,
  label,
  optionOf,
  setAt,
  switchOption,
} from "../src/editor/data.ts";
import { linksOf } from "../src/editor/links.ts";
import { findProblems } from "../src/editor/problems.ts";
import { layoutTree } from "../src/editor/tree.ts";
import { isLine, recordingOf } from "../src/editor/voices.ts";

const collection = (id: string) => collections().find((c) => c.id === id)!;

describe("words", () => {
  it("names fields and entries for a person", () => {
    expect(label("damageOverTimeEvery")).toBe("Damage over time every");
    expect(label("combat.moves")).toBe("Combat moves");
  });

  it("makes a valid id out of any name", () => {
    expect(idFrom("Dorn's Oath")).toBe("dorns-oath");
    expect(idFrom("Épée longue !")).toBe("epee-longue");
    expect(idFrom("3 Arrows")).toBe("arrows");
  });
});

describe("values", () => {
  it("fits every entry of the game with the shape it is edited with", () => {
    for (const c of collections())
      for (const [id, entry] of entriesOf(rawContent, c))
        expect(fits(c.shape, entry), `${c.id} ${id}`).toBe(true);
  });

  it("starts a new entry with everything the shape requires", () => {
    for (const c of collections()) expect(fits(c.shape, blank(c.shape)), c.id).toBe(true);
  });

  it("puts a new field where the file usually has it, and leaves the original alone", () => {
    const before = { id: "a", kind: "x" };
    const after = setAt(before, ["name"], "A", ["id", "name", "kind"]) as object;
    expect(Object.keys(after)).toEqual(["id", "name", "kind"]);
    expect(before).toEqual({ id: "a", kind: "x" });
    expect(setAt(after, ["name"], undefined)).toEqual(before);
    expect(setAt({ list: [1, 2, 3] }, ["list", 1], undefined)).toEqual({ list: [1, 3] });
  });

  it("keeps what two options have in common when switching from one to the other", () => {
    const text: Shape = { kind: "text" };
    const option = (value: string, extra: string) => ({
      value,
      shape: {
        kind: "object" as const,
        fields: [
          { name: "type", optional: false, shape: { kind: "constant" as const, value } },
          { name: "to", optional: false, shape: text },
          { name: extra, optional: false, shape: text },
        ],
      },
    });
    const shape = {
      kind: "choice" as const,
      tag: "type",
      options: [option("a", "x"), option("b", "y")],
    };
    const value = { type: "a", to: "self", x: "1" };
    expect(optionOf(shape, value)).toBe(0);
    expect(switchOption(shape, value, 1)).toEqual({ type: "b", to: "self", y: "" });
  });

  it("tells what changed, field by field", () => {
    expect(differences({ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [1, 3] }, d: 4 })).toEqual([
      { path: ["b", "c", 1], from: 2, to: 3 },
      { path: ["d"], from: undefined, to: 4 },
    ]);
  });
});

describe("links between entries", () => {
  it("finds which collection a field chooses from", () => {
    const skills = linksOf(rawContent, collection("skills"));
    expect(skills.get("job")).toBe("jobs");
    expect(skills.get("evolves")).toBe("skills");
    expect(skills.get("prerequisites.skill")).toBe("skills");
    const jobs = linksOf(rawContent, collection("jobs"));
    expect(jobs.get("parents")).toBe("jobs");
    expect(jobs.get("statBonuses.stats.{}")).toBe("stats");
    expect(linksOf(rawContent, collection("items")).get("occupies")).toBe("slots");
  });

  it("offers companions for a bond, and skills for what is special about somebody", () => {
    const links = linksOf(rawContent, collection("companions"));
    expect(links.get("bonds.companion")).toBe("companions");
    expect(links.get("special.skill")).toBe("skills");
    expect(links.get("job")).toBe("jobs");
    expect(links.get("personality.habits")).toBe("idles");
  });

  it("does not take an entry's own id for a link", () => {
    for (const c of collections()) expect(linksOf(rawContent, c).has("id"), c.id).toBe(false);
  });
});

describe("problems", () => {
  const broken = (change: (skill: Record<string, unknown>) => Record<string, unknown>) => {
    const skills = collection("skills");
    const [id, skill] = [...entriesOf(rawContent, skills)][0]!;
    const value = change(skill);
    return {
      id,
      raw: applyDrafts(rawContent, [{ collection: "skills", entry: id, value, base: skill }]),
    };
  };

  it("finds none in the game as it is", () => {
    expect(findProblems(rawContent)).toEqual([]);
  });

  it("puts a wrong value under its field", () => {
    const { id, raw } = broken((s) => ({ ...s, name: "" }));
    expect(findProblems(raw)).toEqual([
      { collection: "skills", entry: id, field: "name", text: "This is empty." },
    ]);
  });

  it("puts a broken link under its entry", () => {
    const { id, raw } = broken((s) => ({ ...s, job: "nobody" }));
    expect(validateContent(raw).ok).toBe(false);
    expect(findProblems(raw)).toContainEqual(
      expect.objectContaining({ collection: "skills", entry: id }),
    );
  });
});

describe("companions", () => {
  const companions = entriesOf(rawContent, collection("companions"));

  it("says who has spent more skill points than their level gives", () => {
    const [id, first] = [...companions][0]!;
    const value = { ...first, level: 1 };
    const problems = findProblems(
      applyDrafts(rawContent, [{ collection: "companions", entry: id, value, base: first }]),
    );
    expect(problems.length).toBeGreaterThan(0);
    for (const p of problems)
      expect(p).toMatchObject({ collection: "companions", entry: id, playable: true });
  });

  it("knows which lines have a voice", () => {
    const [id, first] = [...companions][0]!;
    const { join } = first.lines as { join: string[] };
    expect(recordingOf(id, join[0]!)).toMatch(/^voices\/.+\.mp3$/);
    expect(recordingOf(id, "Nobody ever said this.")).toBeNull();
    expect(["lines.help.0", "bonds.1.lines.fallen.0"].every(isLine)).toBe(true);
    expect(["lines.help", "about", "bonds.0.about"].some(isLine)).toBe(false);
  });
});

describe("tree", () => {
  it("puts what is needed to the left and gives each branch its own row", () => {
    const { nodes, columns, rows } = layoutTree([
      { id: "root", parents: [] },
      { id: "a", parents: ["root"] },
      { id: "b", parents: ["root"] },
      { id: "c", parents: ["b", "a"] },
    ]);
    expect([columns, rows]).toEqual([3, 2]);
    expect(nodes.map((n) => [n.id, n.column, n.row])).toEqual([
      ["root", 0, 0.5],
      ["a", 1, 0],
      ["b", 1, 1],
      ["c", 2, 1],
    ]);
  });

  it("still shows a tree with a loop or a missing parent", () => {
    const { nodes } = layoutTree([
      { id: "a", parents: ["b"] },
      { id: "b", parents: ["a"] },
      { id: "c", parents: ["gone"] },
    ]);
    expect(nodes.map((n) => n.id).sort()).toEqual(["a", "b", "c"]);
    expect(nodes.every((n) => Number.isFinite(n.row) && Number.isFinite(n.column))).toBe(true);
    expect(new Set(nodes.map((n) => `${n.column} ${n.row}`)).size).toBe(3);
  });
});

describe("help", () => {
  it("reads a field's comment from its schema", () => {
    const help = fieldHelp([
      "export const ASchema = z.strictObject({\n  /** How far. */\n  range: Id,\n  plain: Id,\n  /**\n   * Two\n   * lines.\n   */\n  area: Id,\n});",
      'export const BSchema = z.strictObject({\n  /** How long. */\n  range: Id,\n  /** Hits. */\n  z.strictObject({ type: z.literal("hit") }),\n});',
    ]);
    expect(help).toEqual({
      "ASchema.range": "How far.",
      "ASchema.area": "Two lines.",
      "BSchema.range": "How long.",
      "BSchema.type=hit": "Hits.",
      "type=hit": "Hits.",
    });
  });

  it("finds help in the real schemas", () => {
    expect(Object.keys(readFieldHelp()).length).toBeGreaterThan(50);
  });
});
