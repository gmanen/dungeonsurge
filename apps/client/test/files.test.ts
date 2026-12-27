import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Files = typeof import("../src/files.ts");
let files: Files;
/** What was asked of the network, in order, and what lets each answer come. */
let asked: string[];
let answer: Map<string, (ok?: boolean) => void>;

const settle = () => new Promise((done) => setTimeout(done, 5));
const text = async (file: Promise<ArrayBuffer>) => new TextDecoder().decode(await file);

beforeEach(async () => {
  asked = [];
  answer = new Map();
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return new Promise((done) =>
      answer.set(url, (ok = true) => done(new Response(url, { status: ok ? 200 : 404 }))),
    );
  });
  vi.resetModules();
  files = await import("../src/files.ts");
});
afterEach(() => vi.unstubAllGlobals());

describe("files of the scene", () => {
  it("what somebody waits for is fetched at once, all of it", async () => {
    const all = ["a", "b", "c", "d"].map(files.fetchFile);
    expect(asked).toEqual(["a", "b", "c", "d"]);
    for (const go of answer.values()) go();
    expect(await Promise.all(all.map(text))).toEqual(["a", "b", "c", "d"]);
  });

  it("the next place waits until nothing else is on its way, then comes a little at a time", async () => {
    const now = files.fetchFile("now");
    files.fetchAhead(["x", "y", "z"]);
    expect(asked).toEqual(["now"]);
    answer.get("now")!();
    await now;
    await settle();
    expect(asked).toEqual(["now", "x", "y"]);
    answer.get("x")!();
    await settle();
    expect(asked).toEqual(["now", "x", "y", "z"]);
  });

  it("what was brought ahead is not fetched twice, and is not kept once somebody has it", async () => {
    files.fetchAhead(["x"]);
    answer.get("x")!();
    await settle();
    expect(await text(files.fetchFile("x"))).toBe("x");
    expect(asked).toEqual(["x"]);
    void files.fetchFile("x");
    expect(asked).toEqual(["x", "x"]);
  });

  it("one brought ahead passes the others when it is needed", async () => {
    files.fetchAhead(["x", "y", "z"]);
    const z = files.fetchFile("z");
    expect(asked).toEqual(["x", "y", "z"]);
    answer.get("z")!();
    expect(await text(z)).toBe("z");
  });

  it("a quiet file lets one pass that somebody waits for, and goes on after it", async () => {
    files.fetchAhead(["x"]);
    const now = files.fetchFile("now");
    answer.get("x")!();
    await settle();
    let here = false;
    const x = files.fetchFile("x").then(() => (here = true));
    await x;
    expect(here).toBe(true);
    answer.get("now")!();
    expect(await text(now)).toBe("now");
  });

  it("nothing waits forever behind a file that does not come", async () => {
    const lost = files.fetchFile("lost");
    files.fetchAhead(["x"]);
    answer.get("lost")!(false);
    await expect(lost).rejects.toThrow("lost");
    await settle();
    expect(asked).toEqual(["lost", "x"]);
    // It may be asked for again.
    void files.fetchFile("lost");
    expect(asked).toEqual(["lost", "x", "lost"]);
  });

  it("while nobody is in a hurry, the next place comes before what is only looked at", async () => {
    files.inNoHurry(true);
    void files.fetchFile("a");
    void files.fetchFile("b");
    const c = files.fetchFile("c");
    files.fetchAhead(["desk"]);
    expect(asked).toEqual(["a", "b"]);
    answer.get("a")!();
    await settle();
    expect(asked).toEqual(["a", "b", "desk"]);
    // Somebody opens a place that needs one of them.
    files.inNoHurry(false);
    files.hurry("c");
    expect(asked).toEqual(["a", "b", "desk", "c"]);
    answer.get("c")!();
    expect(await text(c)).toBe("c");
  });

  it("what may come last does", async () => {
    files.inNoHurry(true);
    files.fetchAhead(["x", "y", "z"], { after: true });
    void files.fetchFile("a");
    answer.get("x")!();
    await settle();
    expect(asked).toEqual(["x", "y", "a"]);
  });

  it("whoever spares their data gets nothing that they did not ask for", () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    files.fetchAhead(["x"]);
    expect(asked).toEqual([]);
    void files.fetchFile("x");
    expect(asked).toEqual(["x"]);
  });
});
