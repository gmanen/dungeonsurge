/** A minimal observable store: one value, replaced on every change. */
export interface Store<T> {
  get(): T;
  /** Shallow-merges `patch` and tells every subscriber. */
  set(patch: Partial<T>): void;
  /** Calls `listener` after each change. Returns the function that unsubscribes. */
  subscribe(listener: (value: T, previous: T) => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<(value: T, previous: T) => void>();
  return {
    get: () => value,
    set(patch) {
      const previous = value;
      value = { ...value, ...patch };
      for (const listener of [...listeners]) listener(value, previous);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
