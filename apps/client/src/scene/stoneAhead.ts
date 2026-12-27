/**
 * The stone of the next place, laid on a second thread while the player is
 * still in this one: a slow phone needs seconds for it, and they pass
 * unnoticed. It is only ever a head start. Where the page may have no second
 * thread, where it is not done in time, or where another place comes than was
 * thought, the stone is laid when the place is built, as if nothing had been.
 */
import { layStone, groundOf, type Ground, type PlaceLook, type LaidStone } from "./stonework.ts";
import type { HexKey } from "@dungeonsurge/core";

/** What a place is built from: its floor, the rock round it, its look, and the walls that something hangs on. */
export type Site = readonly [
  floor: ReadonlySet<HexKey>,
  rock: ReadonlySet<HexKey>,
  look: PlaceLook,
  whole: ReadonlySet<HexKey>,
];

/** The part of a `Worker` that is used. */
export interface Mason {
  postMessage(site: Site): void;
  onmessage: ((event: MessageEvent<LaidStone[]>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  terminate(): void;
}

/** Two sites with the same name have the same stone, down to the last point. */
const nameOf = (site: Site): string =>
  JSON.stringify(site, (_, value: unknown) => (value instanceof Set ? [...value] : value));

/** One place at a time: its stone is some 40 MB. */
let ahead: { name: string; mason: Mason | null; stone: LaidStone[] | null } | null = null;

function drop(): void {
  ahead?.mason?.terminate();
  ahead = null;
}

const hire = (): Mason =>
  new Worker(new URL("./stone.worker.ts", import.meta.url), { type: "module" });

/** Has the stone of this place laid on a second thread, if there is one. */
export function layAhead(site: Site, make: () => Mason = hire): void {
  const name = nameOf(site);
  if (ahead?.name === name) return;
  drop();
  try {
    const mason = make();
    const work: NonNullable<typeof ahead> = { name, mason, stone: null };
    mason.onmessage = ({ data }) => {
      work.stone = data;
      work.mason = null;
      mason.terminate();
    };
    // It is laid when the place is built.
    mason.onerror = () => {
      if (ahead === work) drop();
    };
    ahead = work;
    mason.postMessage(site);
  } catch {
    // No second thread here.
    drop();
  }
}

/** The stone of a place: what was laid ahead if it is this one's, else it is laid now. */
export function stoneFor(site: Site, ground: Ground = groundOf(...site)): LaidStone[] {
  const stone = ahead?.stone && ahead.name === nameOf(site) ? ahead.stone : null;
  drop();
  return stone ?? layStone(site[0], site[2], ground);
}
