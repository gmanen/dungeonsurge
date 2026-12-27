/**
 * The large files of the scene all come through here, so that what somebody
 * waits for does not share the line with what may come later. A file is
 * fetched at once, or quietly: in the order of its rank, a few at a time, and
 * only while nothing is fetched at once.
 *
 * On the start screen nobody waits for the scene (`inNoHurry`), and files of
 * every rank come quietly. Everywhere else only those for the next place do;
 * the others stop until somebody needs them.
 */

/** For the place the player most likely goes to next. */
export const NEXT = 0;
/** For what is on the screen while nobody waits for it, unless `fetchAhead` gave it another rank before. */
export const SEEN = 1;
/** For when nothing else is left to fetch. */
export const LATER = 2;
/** Called off. */
const NEVER = Infinity;

interface Wish {
  readonly url: string;
  readonly file: Promise<ArrayBuffer>;
  readonly settle: (file: ArrayBuffer | Promise<never>) => void;
  state: "waiting" | "coming" | "here";
  /** Among the quiet ones the lowest comes first. */
  rank: number;
  /** Somebody waits for it now. */
  urgent: boolean;
  /** Somebody asked for it. Else it was only brought ahead, and is kept until they do. */
  asked: boolean;
  /** Stops it while it is coming, unless most of it is here. */
  stop?: (() => void) | undefined;
}

/** Quiet files on their way at the same time. */
const QUIET = 2;

/** All that are not with whoever asked for them, in the order in which they were wished for. */
const wishes = new Map<string, Wish>();
/** Those that whoever asked for them has got, and keeps. */
const given = new Set<string>();
/** Quiet ones that let the urgent ones pass. */
let held: Array<() => void> = [];
let unhurried = false;
let arrived = -Infinity;

const coming = (urgent: boolean): Wish[] =>
  [...wishes.values()].filter((w) => w.state === "coming" && w.urgent === urgent);

/** The file, or null when it was stopped. */
async function read(wish: Wish): Promise<ArrayBuffer | null> {
  const control = new AbortController();
  let stopped = false;
  let size = 0;
  let whole = Infinity;
  wish.stop = () => {
    if (size > whole / 2) return;
    stopped = true;
    control.abort();
    release();
  };
  try {
    const answer = await fetch(wish.url, {
      priority: wish.urgent ? "auto" : "low",
      signal: control.signal,
    });
    if (!answer.ok) throw new Error(`no file at ${wish.url} (${answer.status})`);
    if (!answer.body) return await answer.arrayBuffer();
    whole = Number(answer.headers.get("content-length")) || Infinity;
    const reader = answer.body.getReader();
    const parts: Uint8Array<ArrayBuffer>[] = [];
    for (;;) {
      // What the page does not read, the browser soon no longer asks for.
      while (!stopped && !wish.urgent && coming(true).length > 0)
        await new Promise<void>((go) => held.push(go));
      const { done, value } = await reader.read();
      if (done) return await new Blob(parts).arrayBuffer();
      parts.push(value);
      size += value.length;
      if (wish.asked) arrived = performance.now();
    }
  } catch (error) {
    if (stopped) return null;
    throw error;
  } finally {
    wish.stop = undefined;
  }
}

/** Those that let others pass look again whether they may go on. */
function release(): void {
  const waiting = held;
  held = [];
  for (const go of waiting) go();
}

function give({ url }: Wish): void {
  wishes.delete(url);
  given.add(url);
}

async function begin(wish: Wish): Promise<void> {
  wish.state = "coming";
  // Only what the next place needs may share the line, and even that hardly takes any of it.
  if (wish.urgent) for (const other of coming(false)) if (other.rank > NEXT) other.stop?.();
  try {
    const file = await read(wish);
    if (file) {
      wish.state = "here";
      wish.settle(file);
      if (wish.asked) give(wish);
    } else {
      wish.state = "waiting";
      // Somebody may have come to need it just when it was stopped.
      if (wish.urgent) return void begin(wish);
    }
  } catch (error) {
    // It may be asked for again.
    wishes.delete(wish.url);
    wish.settle(Promise.reject(error));
  }
  next();
}

/** Goes on with the quiet ones, if nothing else is on its way. */
function next(): void {
  if (coming(true).length > 0) return;
  release();
  const waiting = [...wishes.values()]
    .filter((w) => w.state === "waiting" && w.rank < NEVER && (unhurried || w.rank <= NEXT))
    .sort((a, b) => a.rank - b.rank);
  for (const wish of waiting.slice(0, Math.max(0, QUIET - coming(false).length))) void begin(wish);
}

function wishFor(url: string, rank: number): Wish {
  const known = wishes.get(url);
  if (known) return known;
  let settle!: Wish["settle"];
  const file = new Promise<ArrayBuffer>((done) => (settle = done));
  // Nobody may be there to hear that one brought ahead did not come.
  file.catch(() => {});
  const wish: Wish = { url, file, settle, state: "waiting", rank, urgent: false, asked: false };
  wishes.set(url, wish);
  return wish;
}

/** Asked for on the start screen: in its turn, also when it had been called off. */
function again(wish: Wish): void {
  if (wish.rank === NEVER) wish.rank = SEEN;
  next();
}

/** A file that somebody asked for quietly is needed at once now. Does nothing for one that is not on its way. */
export function hurry(url: string): void {
  const wish = wishes.get(url);
  if (!wish || wish.urgent || wish.state === "here") return;
  if (unhurried) return again(wish);
  wish.urgent = true;
  if (wish.state === "waiting") void begin(wish);
  // It may be one of those that let others pass.
  else release();
}

/** Fetches a file: at once, or in its turn while the page is in no hurry. Whoever asks keeps it, it is not kept here. */
export function fetchFile(url: string): Promise<ArrayBuffer> {
  const wish = wishFor(url, SEEN);
  wish.asked = true;
  if (wish.state === "here") give(wish);
  else hurry(url);
  return wish.file;
}

/** Whether the person has told the browser to spare their data. */
const spares = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * Brings files before anybody asks for them, and keeps them until somebody does. Those with the
 * lowest `rank` come first, whenever they were named; naming a file again gives it another rank. What the page has already is
 * not fetched again.
 */
export function fetchAhead(urls: readonly string[], rank = NEXT): void {
  if (spares()) return;
  for (const url of urls) if (!given.has(url)) wishFor(url, rank).rank = rank;
  next();
}

/**
 * Calls off quiet files that are no longer wanted: those that have not begun do not, those that have
 * stop unless most of them is here. One that somebody still holds on to comes when it is needed after all.
 */
export function callOff(urls: readonly string[]): void {
  for (const url of urls) {
    const wish = wishes.get(url);
    if (!wish || wish.urgent || wish.state === "here") continue;
    wish.rank = NEVER;
    wish.stop?.();
    if (wish.state === "waiting" && !wish.asked) wishes.delete(url);
  }
  next();
}

/** While nobody waits for the scene, as on the start screen, everything is fetched quietly. */
export function inNoHurry(on: boolean): void {
  unhurried = on;
  if (on) next();
  else for (const wish of coming(false)) if (wish.rank > NEXT) wish.stop?.();
}

/** When something last came of a file that was asked for (`performance.now()`). */
export const lastArrival = (): number => arrived;
