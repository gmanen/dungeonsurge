/**
 * The builds a player made in the editor, kept between visits in
 * `localStorage`. Storage may be missing or refuse to work (a sandboxed frame,
 * private browsing, a full quota): the library then lives in memory for the
 * page's lifetime, and nothing throws.
 */
import {
  CharacterBuildSchema,
  indexContent,
  type CharacterBuild,
  type Content,
} from "@dungeonsurge/content";

/** The part of `Storage` the library uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface BuildLibrary {
  /** The saved builds, oldest first. Do not modify them. */
  list(): readonly CharacterBuild[];
  get(id: string): CharacterBuild | undefined;
  /** Adds a build, or replaces the one with the same id. */
  save(build: CharacterBuild): void;
  remove(id: string): void;
  /** False when the builds could not be written: they will be gone when the page closes. */
  readonly persistent: boolean;
}

export const LIBRARY_KEY = "dungeonsurge.builds.v1";
const CUSTOM_PREFIX = "custom-";

/** `window.localStorage`, or null where reading it is not allowed. */
export function browserStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Reads what a previous visit saved. Anything that is not a build (old or damaged data) is dropped. */
function load(storage: StorageLike | null): CharacterBuild[] {
  if (!storage) return [];
  try {
    const raw: unknown = JSON.parse(storage.getItem(LIBRARY_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    const builds: CharacterBuild[] = [];
    for (const entry of raw as unknown[]) {
      const parsed = CharacterBuildSchema.safeParse(entry);
      if (parsed.success && !builds.some((b) => b.id === parsed.data.id)) builds.push(parsed.data);
    }
    return builds;
  } catch {
    return [];
  }
}

export function createLibrary(storage: StorageLike | null): BuildLibrary {
  let builds = load(storage);
  let persistent = storage !== null;

  function write(): void {
    if (!storage) return;
    try {
      storage.setItem(LIBRARY_KEY, JSON.stringify(builds));
      persistent = true;
    } catch {
      persistent = false;
    }
  }

  return {
    list: () => builds,
    get: (id) => builds.find((b) => b.id === id),
    save(build) {
      const known = builds.some((b) => b.id === build.id);
      builds = known ? builds.map((b) => (b.id === build.id ? build : b)) : [...builds, build];
      write();
    },
    remove(id) {
      builds = builds.filter((b) => b.id !== id);
      write();
    },
    get persistent() {
      return persistent;
    },
  };
}

/** An id for a new custom build: not a preset's, not one already in the library. */
export function freshBuildId(content: Content, library: BuildLibrary): string {
  const taken = new Set([
    ...indexContent(content).builds.keys(),
    ...library.list().map((b) => b.id),
  ]);
  for (let n = 1; ; n++) {
    const id = `${CUSTOM_PREFIX}${n}`;
    if (!taken.has(id)) return id;
  }
}
