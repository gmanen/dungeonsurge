/**
 * The large files of the scene all come through here, so that what somebody
 * waits for does not share the line with what may come later. A file is
 * fetched at once, or quietly: a few at a time, and only while nothing is
 * fetched at once.
 */

interface Wish {
  readonly url: string;
  readonly file: Promise<ArrayBuffer>;
  readonly settle: (file: Promise<ArrayBuffer>) => void;
  state: "queued" | "coming" | "here";
  /** Somebody waits for it now. */
  urgent: boolean;
  /** Somebody asked for it. Else it was only brought ahead, and is kept until they do. */
  asked: boolean;
}

/** Quiet files on their way at the same time. */
const QUIET = 2;

/** Those on their way or in the queue, and those brought ahead that nobody has asked for yet. */
const wishes = new Map<string, Wish>();
/** The quiet ones whose turn has not come, the next one first, and those that come after all others. */
let queue: Wish[] = [];
let last: Wish[] = [];
/** Quiet ones that let the urgent ones pass. */
let held: Array<() => void> = [];
let unhurried = false;
let arrived = -Infinity;

const coming = (urgent: boolean): number =>
  [...wishes.values()].filter((w) => w.state === "coming" && w.urgent === urgent).length;

async function read(wish: Wish): Promise<ArrayBuffer> {
  const answer = await fetch(wish.url, { priority: wish.urgent ? "auto" : "low" });
  if (!answer.ok) throw new Error(`no file at ${wish.url} (${answer.status})`);
  if (!answer.body) return answer.arrayBuffer();
  const reader = answer.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    // What the page does not read, the browser soon no longer asks for.
    while (!wish.urgent && coming(true) > 0) await new Promise<void>((go) => held.push(go));
    const { done, value } = await reader.read();
    if (done) return new Blob(parts).arrayBuffer();
    parts.push(value);
    if (wish.asked) arrived = performance.now();
  }
}

function begin(wish: Wish): void {
  wish.state = "coming";
  const file = read(wish);
  wish.settle(file);
  const over = (failed: boolean): void => {
    wish.state = "here";
    // Whoever asked for it has it now. One that did not come may be asked for again.
    if (wish.asked || failed) wishes.delete(wish.url);
    next();
  };
  file.then(
    () => over(false),
    () => over(true),
  );
}

/** Goes on with the quiet ones, if nothing else is on its way. */
function next(): void {
  if (coming(true) > 0) return;
  const waiting = held;
  held = [];
  for (const go of waiting) go();
  while (coming(false) < QUIET) {
    const wish = queue.shift() ?? last.shift();
    if (!wish) return;
    begin(wish);
  }
}

function unqueue(wishes: readonly Wish[]): void {
  queue = queue.filter((wish) => !wishes.includes(wish));
  last = last.filter((wish) => !wishes.includes(wish));
}

function wishFor(url: string): Wish {
  const known = wishes.get(url);
  if (known) return known;
  let settle!: Wish["settle"];
  const file = new Promise<ArrayBuffer>((done) => (settle = done));
  // Nobody may be there to hear that one brought ahead did not come.
  file.catch(() => {});
  const wish: Wish = { url, file, settle, state: "queued", urgent: false, asked: false };
  wishes.set(url, wish);
  return wish;
}

/** A file that somebody asked for quietly is needed at once now. Does nothing for one that is not on its way. */
export function hurry(url: string): void {
  const wish = wishes.get(url);
  if (!wish || wish.urgent || wish.state === "here" || unhurried) return;
  wish.urgent = true;
  if (wish.state === "queued") {
    unqueue([wish]);
    begin(wish);
  } else {
    // It may be one of those that let others pass.
    const waiting = held;
    held = [];
    for (const go of waiting) go();
  }
}

/** Fetches a file: at once, or in its turn while the page is in no hurry. Whoever asks keeps it, it is not kept here. */
export function fetchFile(url: string): Promise<ArrayBuffer> {
  const wish = wishFor(url);
  wish.asked = true;
  if (wish.state === "here") wishes.delete(url);
  else if (!unhurried) hurry(url);
  else if (wish.state === "queued" && !queue.includes(wish)) {
    unqueue([wish]);
    queue.push(wish);
    next();
  }
  return wish.file;
}

/** Whether the person has told the browser to spare their data. */
const spares = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** Brings files for the next place, before all other quiet ones or `after` them, and keeps them until it asks for them. */
export function fetchAhead(urls: readonly string[], { after = false } = {}): void {
  if (spares()) return;
  const these = [...new Set(urls)].map(wishFor).filter((wish) => wish.state === "queued");
  unqueue(these);
  if (after) last.push(...these);
  else queue.unshift(...these);
  next();
}

/** While nobody waits for the scene, as on the start screen, everything is fetched quietly. */
export function inNoHurry(on: boolean): void {
  unhurried = on;
}

/** When something last came of a file that was asked for (`performance.now()`). */
export const lastArrival = (): number => arrived;
