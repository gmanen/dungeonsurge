/**
 * What the player writes about something in the game, for Claude to read. The
 * notes live in the page's own store (`feedback`), so there are none unless
 * the game is opened from Claude. Claude answers in the same document: it
 * sets `status` to "done" and says in `answer` what became of it.
 */
import { pageCapability, type PageAssets, type PageDb } from "../page.ts";

/**
 * What a note is about. `kind` and `id` name an entry of the game's data, as
 * the data editor does ("props", "barrel"), so they mean the same in every
 * build. What is no entry has a kind of its own: "wall", "floor", "corridor",
 * "scenery", "build", "other".
 */
export interface Subject {
  kind: string;
  id: string;
  /** As the player saw it when writing. */
  name: string;
  /** Which one of its kind: a prop's or a room's id on that dungeon's map. */
  which?: string;
}

/** Where the player was: enough to go back there. */
export interface Where {
  screen: "run" | "fight" | "editor";
  /** A run's territory or a single fight's encounter, and its seed. */
  territory?: string;
  encounter?: string;
  seed?: number;
  /** The hex clicked, and the room ("id template") or none in a corridor. */
  hex?: string;
  room?: string | null;
  /** The hex the player's character stood on, and seconds since the run or the fight began. */
  leader?: string;
  time?: number;
  fighting?: boolean;
  party?: string[];
  /** The view: size in CSS pixels, and zoom. */
  view?: { width: number; height: number; zoom: number };
}

export interface Note {
  id: string;
  text: string;
  about: Subject;
  where: Where;
  /** The build it was written in, and the data edits that were in play ("props barrel"). */
  build: string;
  edits: string[];
  /** ISO time. */
  written: string;
  status: "open" | "done";
  /** What Claude did about it. */
  answer?: string;
  /** Asset id of the picture of the view, the place clicked marked on it. */
  picture?: string;
}

export type StoredNote = Omit<Note, "id">;

/** The page's store, reduced to what is needed here. */
export interface RemoteNotes {
  watch(next: (docs: ReadonlyMap<string, unknown>) => void, lost: () => void): void;
  set(id: string, note: StoredNote): Promise<void>;
  update(id: string, fields: Partial<StoredNote>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Keeps a picture and gives its id; null where the page cannot. */
  keep(picture: Blob): Promise<string | null>;
  discard(picture: string): Promise<unknown>;
}

export interface Notes {
  /** Notes can be written: the game was opened from Claude. */
  readonly available: boolean;
  /** Newest first. */
  list(): readonly Note[];
  /** `id`: from `noteId`; trying again with the same one never makes two notes. Tells whether the picture was kept. */
  add(
    id: string,
    note: Pick<Note, "text" | "about" | "where">,
    picture?: Blob | null,
  ): Promise<{ picture: boolean }>;
  /** Changes the words or opens it again. */
  change(id: string, fields: Partial<Pick<Note, "text" | "status">>): Promise<void>;
  remove(id: string): Promise<void>;
  connect(remote: RemoteNotes): void;
  subscribe(listener: () => void): () => void;
}

export const about = (list: readonly Note[], { kind, id }: Pick<Subject, "kind" | "id">): Note[] =>
  list.filter((n) => n.about.kind === kind && n.about.id === id);

export const isOpen = (note: Note): boolean => note.status === "open";

/** "20261224-074158-k3f9": in the order they were written. */
export function noteId(now = new Date(), salt = Math.random()): string {
  const time = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  return `${time}-${salt.toString(36).slice(2, 6).padEnd(4, "0")}`;
}

/** A stored document as a note; null when it is not one. Someone may have changed it by hand. */
export function readNote(id: string, doc: unknown): Note | null {
  if (typeof doc !== "object" || doc === null) return null;
  const d = doc as Partial<Record<keyof Note, unknown>>;
  const subject = d.about as Partial<Subject> | undefined;
  if (typeof d.text !== "string" || typeof subject?.kind !== "string") return null;
  const text = (value: unknown): string => (typeof value === "string" ? value : "");
  return {
    id,
    text: d.text,
    about: {
      kind: subject.kind,
      id: text(subject.id),
      name: text(subject.name) || text(subject.id) || subject.kind,
      ...(subject.which !== undefined && { which: text(subject.which) }),
    },
    where: (d.where as Where | undefined) ?? { screen: "editor" },
    build: text(d.build),
    edits: Array.isArray(d.edits) ? d.edits.map(String) : [],
    written: text(d.written),
    status: d.status === "done" ? "done" : "open",
    ...(typeof d.answer === "string" && d.answer !== "" && { answer: d.answer }),
    ...(typeof d.picture === "string" && { picture: d.picture }),
  };
}

/** The store may never answer (no network): after this long it counts as failed. */
const PATIENCE = 20_000;

function inTime<T>(work: Promise<T>, patience: number): Promise<T> {
  return new Promise((done, fail) => {
    const timer = setTimeout(
      () => fail(new Error("The page's storage does not answer.")),
      patience,
    );
    void work.then(done, fail).finally(() => clearTimeout(timer));
  });
}

export function createNotes(
  /** The build, and the data edits in play. */
  stamp: () => Pick<Note, "build" | "edits">,
  patience = PATIENCE,
): Notes {
  let remote: RemoteNotes | null = null;
  let notes: readonly Note[] = [];
  const listeners = new Set<() => void>();
  /** Pictures kept already, for a note that has to be sent again. */
  const kept = new WeakMap<Blob, string>();
  const tell = () => {
    for (const listener of [...listeners]) listener();
  };
  const store = (): RemoteNotes => {
    if (!remote) throw new Error("The game is no longer connected to Claude: reload the page.");
    return remote;
  };

  async function keep(picture: Blob): Promise<string | null> {
    const before = kept.get(picture);
    if (before) return before;
    try {
      const id = await inTime(store().keep(picture), patience);
      if (id) kept.set(picture, id);
      return id;
    } catch (error) {
      // The words matter more: they are saved without it.
      console.warn("The picture could not be kept.", error);
      return null;
    }
  }

  return {
    get available() {
      return remote !== null;
    },
    list: () => notes,
    async add(id, note, picture) {
      const image = picture ? await keep(picture) : null;
      await inTime(
        store().set(id, {
          ...note,
          ...stamp(),
          written: new Date().toISOString(),
          status: "open",
          ...(image && { picture: image }),
        }),
        patience,
      );
      return { picture: image !== null };
    },
    change: (id, fields) => inTime(store().update(id, fields), patience),
    async remove(id) {
      const picture = notes.find((n) => n.id === id)?.picture;
      await inTime(store().remove(id), patience);
      if (picture) await store().discard(picture).catch(console.warn);
    },
    connect(next) {
      remote = next;
      next.watch(
        (docs) => {
          notes = [...docs]
            .flatMap(([id, doc]) => readNote(id, doc) ?? [])
            .sort((a, b) => (a.id < b.id ? 1 : -1));
          tell();
        },
        () => {
          remote = null;
          tell();
        },
      );
      tell();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The store of the published page; null anywhere else. */
export async function pageNotes(): Promise<RemoteNotes | null> {
  const db = await pageCapability<PageDb>("db");
  if (!db) return null;
  const notes = db.collection("feedback");
  const assets = pageCapability<PageAssets>("assets");
  return {
    watch(next, lost) {
      notes.onSnapshot(
        (snap) => next(new Map(snap.docs.map((d) => [d.id, d.data()]))),
        (error) => {
          console.warn(error);
          lost();
        },
      );
    },
    set: (id, note) => notes.doc(id).set(note),
    update: (id, fields) => notes.doc(id).update(fields),
    remove: (id) => notes.doc(id).delete(),
    keep: async (picture) => (await (await assets)?.upload(picture))?.id ?? null,
    discard: async (picture) => (await assets)?.delete(picture),
  };
}

/** Where the page serves a kept picture. */
export const pictureUrl = (id: string): string => `/_blob/${encodeURIComponent(id)}`;
