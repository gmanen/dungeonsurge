/**
 * Monsters that look the same share their pictures and shapes: a nest of spiders is painted once for each look, not once
 * for each spider. Bones, materials, and so colour, fading and blows, stay each one's own.
 */
import type { BufferGeometry, Texture } from "three";

/** What a surface of the file became for the first of a look, in the order of the file. */
export interface Dressed {
  geometry: BufferGeometry;
  map: Texture | null;
  aoMap: Texture | null;
}

/** What the solid parts became when they were joined. */
export interface SharedJoin {
  map: Texture;
  relief: Texture | null;
  outline: BufferGeometry;
  /** Which surfaces carry the joined ones. */
  lenders: number[];
}

/** The clothes of one look. */
export interface Wardrobe {
  surfaces: Dressed[];
  joined: SharedJoin | null;
}

export interface Share {
  readonly first: boolean;
  /** What the first of this look left for the others; null for the first itself, and for all when it failed. */
  readonly ready: Promise<Wardrobe | null>;
  /** Only the first says so, once: with its clothes, or null when they came to nothing. */
  settle(wardrobe: Wardrobe | null): void;
  /** One fewer wears it. True for the last, who puts it all away. */
  leave(): boolean;
}

interface Look {
  wearers: number;
  clothes: Promise<Wardrobe | null>;
}

/** One for each stage: what the graphics chip holds of a look goes with it. */
export type Looks = Map<string, Look>;

/** Counts one more who wears this look, from before its file is read: so nobody puts away what another waits for. */
export function wear(looks: Looks, name: string): Share {
  let look = looks.get(name);
  const first = !look;
  let settle: Share["settle"] = () => {};
  if (!look) {
    look = { wearers: 0, clothes: new Promise((done) => (settle = done)) };
    looks.set(name, look);
  }
  const own = look;
  own.wearers++;
  let here = true;
  return {
    first,
    ready: first ? Promise.resolve(null) : own.clothes,
    settle(wardrobe) {
      // The next one to come tries anew.
      if (!wardrobe && looks.get(name) === own) looks.delete(name);
      settle(wardrobe);
    },
    leave() {
      if (!here) return false;
      here = false;
      own.wearers--;
      if (own.wearers > 0) return false;
      if (looks.get(name) === own) looks.delete(name);
      return true;
    },
  };
}
