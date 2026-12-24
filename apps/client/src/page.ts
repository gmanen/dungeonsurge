/**
 * What the page that shows the game lends it: storage and the like, when the
 * game is opened from Claude. Anywhere else (`pnpm dev`, a plain file server)
 * there is nothing.
 */
export async function pageCapability<T>(name: string): Promise<T | null> {
  const host = (globalThis as { claude?: { use?(name: string): Promise<unknown> } }).claude;
  if (!host?.use) return null;
  return (await host.use(name).catch(() => null)) as T | null;
}

/** The parts of the page's `db` capability used here. */
export interface PageDb {
  collection(path: string): {
    doc(id: string): {
      set(data: object): Promise<void>;
      update(data: object): Promise<void>;
      delete(): Promise<void>;
    };
    onSnapshot(
      next: (snap: {
        docs: { id: string; data(): unknown }[];
        metadata: { fromCache: boolean };
      }) => void,
      error: (e: unknown) => void,
    ): () => void;
  };
}

/** The parts of its `assets` capability used here: files. */
export interface PageAssets {
  upload(blob: Blob): Promise<{ id: string }>;
  delete(id: string): Promise<unknown>;
}
