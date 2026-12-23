/**
 * The drafts of the data editor and where they are kept: at once in this
 * browser, and in the page's own store when it has one, so that they follow
 * the person to another device and Claude can read them.
 */
import {
  draftState,
  readDraft,
  rawContent,
  sameData,
  writeDraft,
  type Draft,
  type DraftState,
  type RawContent,
  type StoredDraft,
} from "@dungeonsurge/content";
import type { StorageLike } from "../setup/library.ts";

export const DRAFTS_KEY = "dungeonsurge.drafts.v1";

/** The page's own store, reduced to what is needed here. */
export interface RemoteDrafts {
  /** Calls back with every document, now and after each change. `final`: the store itself has answered. */
  watch(next: (docs: ReadonlyMap<string, unknown>, final: boolean) => void, lost: () => void): void;
  set(id: string, doc: StoredDraft): Promise<void>;
  remove(id: string): Promise<void>;
}

/** `browser`: only here. `saving`, `saved`: in the page's store. `failed`: that did not work. */
export type SaveState = "browser" | "saving" | "saved" | "failed" | "memory";

export interface DraftStore {
  list(): readonly Draft[];
  get(collection: string, entry: string): Draft | undefined;
  state(draft: Draft): DraftState;
  /** Changes, adds or (null) removes an entry. Back to what the game has: the draft goes away. */
  put(collection: string, entry: string, value: unknown, base: unknown, step?: string): void;
  drop(collection: string, entry: string): void;
  readonly canUndo: boolean;
  undo(): void;
  readonly saving: SaveState;
  connect(remote: RemoteDrafts): void;
  /** Called after every change: `outside` when it came from another tab, device or Claude. */
  subscribe(listener: (outside: boolean) => void): () => void;
}

interface Kept {
  draft: Draft;
  /** The page's store has had it: if it is missing there now, somebody removed it. */
  synced: boolean;
}

export const draftId = (collection: string, entry: string): string =>
  entry === "" ? collection : `${collection}~${entry}`;

const UNDO_STEPS = 100;

export function createDraftStore(
  storage: StorageLike | null,
  raw: RawContent = rawContent,
  /** Runs `job` a little later: typing is saved once per pause. */
  later: (job: () => void) => void = (job) => void setTimeout(job, 500),
): DraftStore {
  let kept: ReadonlyMap<string, Kept> = load();
  let past: { drafts: ReadonlyMap<string, Kept>; step: string | undefined }[] = [];
  let remote: RemoteDrafts | null = null;
  let saving: SaveState = storage ? "browser" : "memory";
  const listeners = new Set<(outside: boolean) => void>();
  /** Ids whose document must be written or removed. */
  const dirty = new Set<string>();
  /** The one being written: what the store says of it may be older than this screen. */
  let writing: string | null = null;
  const busy = (id: string) => dirty.has(id) || writing === id;
  let running = false;
  let answered = false;

  function load(): Map<string, Kept> {
    const out = new Map<string, Kept>();
    try {
      const saved: unknown = JSON.parse(storage?.getItem(DRAFTS_KEY) ?? "[]");
      if (!Array.isArray(saved)) return out;
      for (const doc of saved as unknown[]) {
        const draft = readDraft(doc);
        if (!draft || draftState(raw, draft) === "done") continue;
        const synced = (doc as { synced?: unknown }).synced === true;
        out.set(draftId(draft.collection, draft.entry), { draft, synced });
      }
    } catch {
      // Damaged or out of reach: the page's store may still have them.
    }
    return out;
  }

  function keep(): void {
    if (!storage) return;
    try {
      const docs = [...kept.values()].map((k) => ({ ...writeDraft(k.draft), synced: k.synced }));
      storage.setItem(DRAFTS_KEY, JSON.stringify(docs));
    } catch {
      if (!remote) saving = "memory";
    }
  }

  const tell = (outside: boolean) => {
    for (const listener of [...listeners]) listener(outside);
  };

  function change(next: ReadonlyMap<string, Kept>, touched: Iterable<string>): void {
    kept = next;
    keep();
    if (remote) {
      for (const id of touched) dirty.add(id);
      if (dirty.size > 0) saving = "saving";
      later(() => void flush());
    }
    tell(false);
  }

  /** One write at a time, and only once the store has said what it holds. */
  async function flush(): Promise<void> {
    if (running || !remote || !answered) return;
    running = true;
    try {
      for (let id = first(dirty); id !== undefined; id = first(dirty)) {
        dirty.delete(id);
        writing = id;
        const now = kept.get(id);
        try {
          if (now) await remote.set(id, writeDraft(now.draft));
          else await remote.remove(id);
        } catch (error) {
          console.error(error);
          dirty.add(id);
          saving = "failed";
          tell(false);
          return;
        } finally {
          writing = null;
        }
        const after = kept.get(id);
        if (after && now && !after.synced) kept = new Map(kept).set(id, { ...after, synced: true });
      }
      saving = "saved";
      keep();
      tell(false);
    } finally {
      running = false;
    }
  }

  function receive(docs: ReadonlyMap<string, unknown>, final: boolean): void {
    if (!final) return;
    const starting = !answered;
    answered = true;
    const next = new Map(kept);
    for (const [id, doc] of docs) {
      const draft = readDraft(doc);
      if (!draft || id !== draftId(draft.collection, draft.entry) || busy(id)) continue;
      if (draftState(raw, draft) === "done") {
        // Claude brought it into the game: nothing left to keep.
        next.delete(id);
        dirty.add(id);
        continue;
      }
      const mine = next.get(id);
      // Made here before the store answered: the newer work is on this screen.
      if (starting && mine && !mine.synced) dirty.add(id);
      else if (!mine || !mine.synced || !sameData(mine.draft, draft))
        next.set(id, { draft, synced: true });
    }
    for (const [id, mine] of next) {
      if (docs.has(id) || busy(id)) continue;
      if (mine.synced) next.delete(id);
      else dirty.add(id);
    }
    const same =
      next.size === kept.size &&
      [...next].every(([id, k]) => sameData(k.draft, kept.get(id)?.draft));
    kept = next;
    keep();
    if (saving !== "failed" || starting) saving = dirty.size > 0 ? "saving" : "saved";
    if (!same) past = [];
    tell(!same);
    if (dirty.size > 0) void flush();
  }

  function put(
    collection: string,
    entry: string,
    value: unknown,
    base: unknown,
    step?: string,
  ): void {
    const id = draftId(collection, entry);
    const before = kept.get(id);
    const draft: Draft = { collection, entry, value, base: before ? before.draft.base : base };
    remember(step === undefined ? undefined : `${id} ${step}`);
    const next = new Map(kept);
    if (draftState(raw, draft) === "done") next.delete(id);
    else next.set(id, { draft, synced: before?.synced ?? false });
    change(next, [id]);
  }

  /** `step`: changes of the same step in a row (typing in one field) are undone together. */
  function remember(step: string | undefined): void {
    if (step !== undefined && past.at(-1)?.step === step) return;
    past = [...past.slice(-UNDO_STEPS + 1), { drafts: kept, step }];
  }

  return {
    list: () => [...kept.values()].map((k) => k.draft),
    get: (collection, entry) => kept.get(draftId(collection, entry))?.draft,
    state: (draft) => draftState(raw, draft),
    put,
    drop(collection, entry) {
      const id = draftId(collection, entry);
      if (!kept.has(id)) return;
      remember(undefined);
      const next = new Map(kept);
      next.delete(id);
      change(next, [id]);
    },
    get canUndo() {
      return past.length > 0;
    },
    undo() {
      const last = past.at(-1);
      if (!last) return;
      past = past.slice(0, -1);
      const touched = [...new Set([...kept.keys(), ...last.drafts.keys()])].filter(
        (id) => kept.get(id)?.draft !== last.drafts.get(id)?.draft,
      );
      change(last.drafts, touched);
    },
    get saving() {
      return saving;
    },
    connect(store) {
      remote = store;
      saving = "saving";
      store.watch(receive, () => {
        remote = null;
        saving = storage ? "browser" : "memory";
        tell(false);
      });
      tell(false);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const first = (ids: ReadonlySet<string>): string | undefined => ids.values().next().value;

/** The parts of the page's `db` capability used here. */
interface PageDb {
  collection(path: string): {
    doc(id: string): { set(data: object): Promise<void>; delete(): Promise<void> };
    onSnapshot(
      next: (snap: {
        docs: { id: string; data(): unknown }[];
        metadata: { fromCache: boolean };
      }) => void,
      error: (e: unknown) => void,
    ): () => void;
  };
}

/** The store of the published page; null anywhere else (`pnpm dev`, a plain file server). */
export async function pageDrafts(): Promise<RemoteDrafts | null> {
  const host = (globalThis as { claude?: { use?(name: string): Promise<unknown> } }).claude;
  if (!host?.use) return null;
  const db = (await host.use("db").catch(() => null)) as PageDb | null;
  if (!db) return null;
  const drafts = db.collection("drafts");
  return {
    watch(next, lost) {
      drafts.onSnapshot(
        (snap) => next(new Map(snap.docs.map((d) => [d.id, d.data()])), !snap.metadata.fromCache),
        (error) => {
          console.error(error);
          lost();
        },
      );
    },
    set: (id, doc) => drafts.doc(id).set(doc),
    remove: (id) => drafts.doc(id).delete(),
  };
}
