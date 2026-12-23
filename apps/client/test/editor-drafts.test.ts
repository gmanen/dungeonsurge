import { describe, expect, it } from "vitest";
import {
  collections,
  entriesOf,
  rawContent,
  writeDraft,
  type StoredDraft,
} from "@dungeonsurge/content";
import { createDraftStore, draftId, type RemoteDrafts } from "../src/editor/drafts.ts";

const skills = collections().find((c) => c.id === "skills")!;
const [first, second] = [...entriesOf(rawContent, skills)];
const [id, skill] = first!;
const [otherId, other] = second!;
const renamed = (name: string) => ({ ...skill, name });

function memory() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
}

/** The page's store, answering when told to. */
function fakeRemote(docs = new Map<string, unknown>()) {
  let next: ((docs: ReadonlyMap<string, unknown>, final: boolean) => void) | undefined;
  const remote: RemoteDrafts = {
    watch: (listener) => void (next = listener),
    set: (key, doc: StoredDraft) => Promise.resolve(void docs.set(key, doc)),
    remove: (key) => Promise.resolve(void docs.delete(key)),
  };
  return { docs, remote, answer: (final = true) => next!(new Map(docs), final) };
}

const now = (job: () => void) => job();
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const stored = (value: unknown, entry = id, base: unknown = skill) =>
  writeDraft({ collection: "skills", entry, value, base });

describe("drafts of the game data", () => {
  it("keeps a change for the next visit", () => {
    const storage = memory();
    createDraftStore(storage).put("skills", id, renamed("New"), skill);
    expect(createDraftStore(storage).get("skills", id)?.value).toEqual(renamed("New"));
  });

  it("forgets a change that comes back to what the game has", () => {
    const store = createDraftStore(memory());
    store.put("skills", id, renamed("New"), skill);
    store.put("skills", id, renamed(String(skill.name)), skill);
    expect(store.list()).toEqual([]);
  });

  it("undoes typing in one field in one go, and other changes one by one", () => {
    const store = createDraftStore(memory());
    store.put("skills", id, renamed("N"), skill, "name");
    store.put("skills", id, renamed("Ne"), skill, "name");
    store.put("skills", otherId, null, other);
    store.undo();
    expect(store.list().map((d) => d.value)).toEqual([renamed("Ne")]);
    store.undo();
    expect(store.list()).toEqual([]);
    expect(store.canUndo).toBe(false);
  });

  it("writes to the page's store only once it has said what it holds", async () => {
    const store = createDraftStore(memory(), rawContent, now);
    const { docs, remote, answer } = fakeRemote();
    store.connect(remote);
    store.put("skills", id, renamed("New"), skill);
    answer(false);
    await settled();
    expect(docs.size).toBe(0);
    answer();
    await settled();
    expect(docs.get(draftId("skills", id))).toEqual(stored(renamed("New")));
    expect(store.saving).toBe("saved");
  });

  it("brings in changes made on another device", async () => {
    const store = createDraftStore(memory(), rawContent, now);
    const { docs, remote, answer } = fakeRemote();
    store.connect(remote);
    answer();
    const heard: boolean[] = [];
    store.subscribe((outside) => heard.push(outside));
    docs.set(draftId("skills", id), stored(renamed("Elsewhere")));
    answer();
    await settled();
    expect(store.get("skills", id)?.value).toEqual(renamed("Elsewhere"));
    expect(heard).toContain(true);
  });

  it("drops a change that was taken back on another device", async () => {
    const storage = memory();
    const first = fakeRemote();
    const store = createDraftStore(storage, rawContent, now);
    store.connect(first.remote);
    first.answer();
    store.put("skills", id, renamed("New"), skill);
    await settled();
    const later = createDraftStore(storage, rawContent, now);
    const second = fakeRemote();
    later.connect(second.remote);
    second.answer();
    await settled();
    expect(later.list()).toEqual([]);
    expect(second.docs.size).toBe(0);
  });

  it("clears a draft that has become part of the game", async () => {
    const docs = new Map<string, unknown>([
      [draftId("skills", id), stored(skill, id, renamed("Old"))],
    ]);
    const { remote, answer } = fakeRemote(docs);
    const store = createDraftStore(memory(), rawContent, now);
    store.connect(remote);
    answer();
    await settled();
    expect(store.list()).toEqual([]);
    expect(docs.size).toBe(0);
  });

  it("says so when a change could not be saved, and tries again with the next one", async () => {
    const { docs, remote, answer } = fakeRemote();
    let broken = true;
    const store = createDraftStore(memory(), rawContent, now);
    store.connect({
      ...remote,
      set: (key, doc) => (broken ? Promise.reject(new Error("offline")) : remote.set(key, doc)),
    });
    answer();
    store.put("skills", id, renamed("New"), skill);
    await settled();
    expect(store.saving).toBe("failed");
    broken = false;
    store.put("skills", otherId, null, other);
    await settled();
    expect(store.saving).toBe("saved");
    expect(docs.size).toBe(2);
  });

  it("ignores anything damaged", () => {
    const storage = memory();
    storage.setItem("dungeonsurge.drafts.v1", '[{"collection":"skills"},{"nonsense":1}]');
    expect(createDraftStore(storage).list()).toEqual([]);
  });
});
