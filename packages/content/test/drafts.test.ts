import { describe, expect, it } from "vitest";
import {
  applyDrafts,
  collections,
  ContentSchema,
  draftState,
  entriesOf,
  parseDrafts,
  rawContent,
  sameData,
  writeDraft,
  type Draft,
} from "../src/index.ts";

const jobs = collections().find((c) => c.id === "jobs")!;
const [id, job] = [...entriesOf(rawContent, jobs)][0]!;
const draft = (value: unknown, entry = id, base: unknown = job): Draft => ({
  collection: "jobs",
  entry,
  value,
  base,
});

describe("collections", () => {
  it("cover every field of every data file, once", () => {
    for (const file of Object.keys(ContentSchema.shape)) {
      const mine = collections().filter((c) => c.file === file);
      expect(mine.length, file).toBeGreaterThan(0);
      const data: unknown = (rawContent as Record<string, unknown>)[file];
      if (Array.isArray(data)) continue;
      const covered = mine.flatMap((c) => c.list ?? c.shape.fields.map((f) => f.name));
      expect([...covered].sort()).toEqual([...new Set(covered)].sort());
      expect(covered).toEqual(expect.arrayContaining(Object.keys(data as object)));
    }
  });
});

describe("drafts", () => {
  it("change, add and remove entries, and leave the rest and the original alone", () => {
    const before = structuredClone(rawContent);
    const fresh = { ...job, id: "fresh" };
    const after = applyDrafts(rawContent, [
      draft({ ...job, name: "Renamed" }),
      draft(fresh, "fresh", null),
    ]);
    const list = [...entriesOf(after, jobs)];
    expect(list[0]).toEqual([id, { ...job, name: "Renamed" }]);
    expect(list.at(-1)).toEqual(["fresh", fresh]);
    expect(after.items).toBe(rawContent.items);
    expect(rawContent).toEqual(before);
    expect(entriesOf(applyDrafts(rawContent, [draft(null)]), jobs).has(id)).toBe(false);
  });

  it("reach entries and settings inside a one-object file without touching each other", () => {
    for (const c of collections().filter((x) => x.list !== undefined || x.key === undefined)) {
      const [entry, value] = [...entriesOf(rawContent, c)][0]!;
      const same = applyDrafts(rawContent, [{ collection: c.id, entry, value, base: value }]);
      expect(sameData(same, rawContent), c.id).toBe(true);
    }
  });

  it("are done once the game says the same, and outdated once it says something else", () => {
    expect(draftState(rawContent, draft({ ...job, name: "Renamed" }))).toBe("ready");
    expect(draftState(rawContent, draft(job, id, { ...job, name: "Old" }))).toBe("done");
    const old = { ...job, name: "Old" };
    expect(draftState(rawContent, draft({ ...job, name: "Mine" }, id, old))).toBe("outdated");
    expect(draftState(rawContent, { ...draft(null), collection: "gone" })).toBe("lost");
  });

  it("are read as copied from the editor and as stored by the page", () => {
    const mine = [draft({ ...job, name: "A" }), draft(null, "b", { id: "b" })];
    const docs = mine.map(writeDraft);
    expect(parseDrafts(JSON.stringify(docs, null, 1))).toEqual(mine);
    const lines = docs.map((data, i) => JSON.stringify({ id: `d${i}`, version: 1, data }));
    expect(parseDrafts(lines.join("\n"))).toEqual(mine);
    expect(() => parseDrafts('[{"entry":"x"}]')).toThrow("Not a draft");
  });
});
