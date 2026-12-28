/**
 * The figures that are not on screen but ready to be: made ahead of a fight,
 * or put back after one. Making a figure takes a moment (a model file to
 * read, textures to send to the graphics card), so one that looks the same is
 * always taken from here first, whoever it stood for before.
 */
import type { FigureSpec } from "./appearance.ts";

export const signatureOf = (spec: FigureSpec): string => JSON.stringify(spec);

/** Whether both are the same person, who only carries or wears something else. */
export function sameOne(a: FigureSpec, b: FigureSpec): boolean {
  const bare = ({ gear: _, parts, ...rest }: FigureSpec): string =>
    JSON.stringify([
      rest,
      parts && "armor" in parts ? { ...parts, armor: null, fine: null, strap: null } : parts,
    ]);
  return bare(a) === bare(b);
}

export interface Pool<T> {
  put(signature: string, item: T): void;
  /** Takes one out, or undefined when none looks like this. */
  take(signature: string): T | undefined;
  /** Which of these are not here, as often as they are missing. */
  missing(wanted: readonly string[]): string[];
  /** Takes out everything beyond what is wanted. */
  spare(wanted: readonly string[]): T[];
  all(): T[];
}

export function createPool<T>(): Pool<T> {
  const items = new Map<string, T[]>();
  const count = (wanted: readonly string[]): Map<string, number> => {
    const counts = new Map<string, number>();
    for (const s of wanted) counts.set(s, (counts.get(s) ?? 0) + 1);
    return counts;
  };
  return {
    put(signature, item) {
      const same = items.get(signature);
      if (same) same.push(item);
      else items.set(signature, [item]);
    },
    take: (signature) => items.get(signature)?.pop(),
    missing(wanted) {
      return [...count(wanted)].flatMap(([signature, n]) =>
        Array<string>(Math.max(0, n - (items.get(signature)?.length ?? 0))).fill(signature),
      );
    },
    spare(wanted) {
      const counts = count(wanted);
      return [...items].flatMap(([signature, same]) => same.splice(counts.get(signature) ?? 0));
    },
    all: () => [...items.values()].flat(),
  };
}
