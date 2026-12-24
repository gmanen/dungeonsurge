import { describe, expect, it, vi } from "vitest";
import { indexContent, loadContent } from "@dungeonsurge/content";
import { hexKey, type HexKey } from "@dungeonsurge/core";
import {
  about,
  createNotes,
  noteId,
  readNote,
  type RemoteNotes,
  type StoredNote,
} from "../src/feedback/notes.ts";
import { fightSubjects, OTHER, runSubjects } from "../src/feedback/subjects.ts";
import { realRunCore } from "../src/run/core.ts";
import { fightChoice, modelFromParams, runChoice } from "../src/setup/model.ts";
import { createCombat, encounterSetup } from "@dungeonsurge/core";

function fakeRemote() {
  const docs = new Map<string, unknown>();
  let next: ((docs: ReadonlyMap<string, unknown>) => void) | undefined;
  let lost: (() => void) | undefined;
  const tell = () => next?.(new Map(docs));
  const remote: RemoteNotes = {
    watch(listener, gone) {
      next = listener;
      lost = gone;
      tell();
    },
    set: async (id, note) => (docs.set(id, note), tell()),
    update: async (id, fields) => (
      docs.set(id, { ...(docs.get(id) as object), ...fields }),
      tell()
    ),
    remove: async (id) => (docs.delete(id), tell()),
    keep: vi.fn(async () => "picture-1"),
    discard: vi.fn(async () => undefined),
  };
  return { docs, remote, tell, lose: () => lost!() };
}

const barrel = { kind: "props", id: "barrel", name: "Barrel" };
const note = { text: "Too shiny.", about: barrel, where: { screen: "run" as const, seed: 71 } };
const stamp = () => ({ build: "abc1234", edits: ["items cap"] });

describe("feedback for Claude", () => {
  it("cannot be written unless the game is opened from Claude", async () => {
    const notes = createNotes(stamp);
    expect(notes.available).toBe(false);
    await expect(notes.add(noteId(), note)).rejects.toThrow("no longer connected");
  });

  it("keeps what it is about, where it was written, the build and the picture", async () => {
    const { docs, remote } = fakeRemote();
    const notes = createNotes(stamp);
    notes.connect(remote);
    const saved = await notes.add("n1", note, new Blob(["x"]));
    expect(saved).toEqual({ picture: true });
    expect(docs.get("n1")).toMatchObject({
      ...note,
      ...stamp(),
      status: "open",
      picture: "picture-1",
    });
    expect(about(notes.list(), barrel)).toHaveLength(1);
  });

  it("saves the words even when the picture cannot be kept", async () => {
    const { docs, remote } = fakeRemote();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    remote.keep = () => Promise.reject(new Error("full"));
    const notes = createNotes(stamp);
    notes.connect(remote);
    expect(await notes.add("n1", note, new Blob(["x"]))).toEqual({ picture: false });
    expect(docs.get("n1")).toMatchObject({ text: "Too shiny." });
  });

  it("sent again after a failure is one note with one picture", async () => {
    const { docs, remote } = fakeRemote();
    const { set } = remote;
    remote.set = () => Promise.reject(new Error("no network"));
    const notes = createNotes(stamp);
    notes.connect(remote);
    const picture = new Blob(["x"]);
    await expect(notes.add("n1", note, picture)).rejects.toThrow("no network");
    remote.set = set;
    await notes.add("n1", note, picture);
    expect(docs.size).toBe(1);
    expect(remote.keep).toHaveBeenCalledTimes(1);
  });

  it("says so when the store never answers", async () => {
    const { remote } = fakeRemote();
    remote.set = () => new Promise(() => undefined);
    const notes = createNotes(stamp, 5);
    notes.connect(remote);
    await expect(notes.add("n1", note)).rejects.toThrow("does not answer");
  });

  it("shows what Claude answered, and can be opened again", async () => {
    const { remote } = fakeRemote();
    const notes = createNotes(stamp);
    notes.connect(remote);
    await notes.add("n1", note);
    await remote.update("n1", { status: "done", answer: "Duller now." } as Partial<StoredNote>);
    expect(notes.list()[0]).toMatchObject({ status: "done", answer: "Duller now." });
    await notes.change("n1", { status: "open" });
    expect(notes.list()[0]?.status).toBe("open");
  });

  it("takes its picture along when it is deleted", async () => {
    const { remote } = fakeRemote();
    const notes = createNotes(stamp);
    notes.connect(remote);
    await notes.add("n1", note, new Blob(["x"]));
    await notes.remove("n1");
    expect(notes.list()).toEqual([]);
    expect(remote.discard).toHaveBeenCalledWith("picture-1");
  });

  it("leaves out documents that are no notes, and is gone when the page loses its store", () => {
    const { docs, remote, tell, lose } = fakeRemote();
    const notes = createNotes(stamp);
    notes.connect(remote);
    docs.set("odd", { hello: 1 });
    docs.set("n1", { text: "Hm.", about: { kind: "wall" } });
    tell();
    expect(notes.list().map((n) => n.id)).toEqual(["n1"]);
    expect(readNote("n1", docs.get("n1"))).toMatchObject({
      about: { name: "wall" },
      status: "open",
    });
    lose();
    expect(notes.available).toBe(false);
  });
});

describe("what a click may be meant for", () => {
  const content = loadContent();
  const { model } = modelFromParams(content, {});
  const state = realRunCore.createRun(content, runChoice(content, { ...model, seed: 71 }));
  const everything = new Set<HexKey>(state.map.floor);
  const placed = state.map.props.find((p) => state.map.floor.includes(hexKey(p.hex)))!;

  it("a prop first, then its surroundings, the room and something else", () => {
    const found = runSubjects(content, state, everything, {
      figure: null,
      part: "thing",
      prop: true,
      key: "x-0",
      hex: placed.hex,
    });
    expect(found[0]).toMatchObject({ kind: "props", id: placed.prop, which: placed.id });
    expect(found.some((s) => s.kind === "rooms" || s.kind === "corridor")).toBe(true);
    expect(found.at(-1)).toEqual(OTHER);
  });

  it("a character with everything it wears", () => {
    const { build } = state.party[1]!;
    const found = runSubjects(content, state, everything, { figure: "member:1" });
    expect(found[0]).toMatchObject({ id: build.id, name: build.name });
    for (const { item } of build.equipment)
      expect(found).toContainEqual(expect.objectContaining({ kind: "items", id: item }));
  });

  it("a monster of the run, by its kind", () => {
    const group = state.groups[0]!;
    const found = runSubjects(content, state, everything, { figure: `monster:${group.id}:0` });
    expect(found[0]).toMatchObject({ kind: "monsters", id: group.monsters[0]!.monster });
  });

  it("gives away nothing the party has not seen", () => {
    const spot = { figure: null, part: "thing", prop: true, hex: placed.hex } as const;
    expect(runSubjects(content, state, new Set(), spot)).toEqual([OTHER]);
  });

  it("in a single fight, a wall is a wall and the place has a name", () => {
    const encounter = content.encounters[0]!;
    const choice = fightChoice(content, { ...model, kind: "fight", encounter: encounter.id });
    const combat = createCombat(content, encounterSetup(content, choice));
    const spot = { figure: null, part: "wall", hex: { q: 40, r: 0 } } as const;
    const found = fightSubjects(content, combat, choice.party, [], encounter.id, spot);
    expect(found.map((s) => s.kind)).toEqual(["wall", "arenas", "encounters", "other"]);
    const foe = Object.values(combat.units).find((u) => u.kind === "monster")!;
    const [first] = fightSubjects(content, combat, choice.party, [], encounter.id, {
      figure: `unit:${foe.id}`,
    });
    expect(first).toMatchObject({ kind: "monsters", id: foe.sourceId });
    expect(indexContent(content).monsters.has(first!.id)).toBe(true);
  });
});
