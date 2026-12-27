import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Files = typeof import("../src/files.ts");
let files: Files;
/** What was asked of the network, in order, and what lets each answer come. */
let asked: string[];
let stopped: string[];
let answer: Map<string, (ok?: boolean) => void>;

const settle = () => new Promise((done) => setTimeout(done, 5));
const text = async (file: Promise<ArrayBuffer>) => new TextDecoder().decode(await file);

beforeEach(async () => {
  asked = [];
  answer = new Map();
  stopped = [];
  vi.stubGlobal("fetch", (url: string, { signal }: { signal: AbortSignal }) => {
    asked.push(url);
    return new Promise((done, fail) => {
      signal.addEventListener("abort", () => {
        stopped.push(url);
        fail(signal.reason as Error);
      });
      answer.set(url, (ok = true) => done(new Response(url, { status: ok ? 200 : 404 })));
    });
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

  it("a quiet file is held while somebody waits for another, and goes on after it", async () => {
    files.fetchAhead(["x", "y", "z"]);
    const now = files.fetchFile("now");
    answer.get("x")!();
    await settle();
    // It has not been read, so it is not done, and the next one does not begin.
    expect(asked).toEqual(["x", "y", "now"]);
    answer.get("now")!();
    expect(await text(now)).toBe("now");
    await settle();
    expect(asked).toEqual(["x", "y", "now", "z"]);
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

  it("on the start screen files come by rank, whenever they were named", async () => {
    files.inNoHurry(true);
    void files.fetchFile("fire");
    void files.fetchFile("stone");
    files.fetchAhead(["city"], files.LATER);
    files.fetchAhead(["friend"], 1.5);
    void files.fetchFile("wall");
    files.fetchAhead(["desk"]);
    for (const url of ["fire", "stone", "desk", "wall", "friend", "city"]) {
      answer.get(url)!();
      await settle();
    }
    expect(asked).toEqual(["fire", "stone", "desk", "wall", "friend", "city"]);
  });

  it("who leaves the start screen waits for nothing that was only seen there", async () => {
    files.inNoHurry(true);
    const friend = files.fetchFile("friend");
    void files.fetchFile("other");
    void files.fetchFile("third");
    files.inNoHurry(false);
    const desk = files.fetchFile("desk");
    await settle();
    expect(stopped).toEqual(["friend", "other"]);
    answer.get("desk")!();
    await desk;
    await settle();
    expect(asked).toEqual(["friend", "other", "desk"]);
    // Met again further on, one of them is fetched after all, for whoever asked first too.
    files.hurry("friend");
    await settle();
    answer.get("friend")!();
    expect(await text(friend)).toBe("friend");
    expect(asked).toEqual(["friend", "other", "desk", "friend"]);
    // And back on the start screen the others go on.
    files.inNoHurry(true);
    expect(asked.slice(4)).toEqual(["other", "third"]);
  });

  it("what the next place needs is not stopped, only passed", async () => {
    files.fetchAhead(["city"]);
    void files.fetchFile("now");
    await settle();
    expect(stopped).toEqual([]);
  });

  it("what is called off does not come, unless somebody needs it after all", async () => {
    files.inNoHurry(true);
    const friend = files.fetchFile("friend");
    files.fetchAhead(["x", "y", "z"], files.LATER);
    files.callOff(["friend", "x", "z"]);
    await settle();
    expect(stopped).toEqual(["friend", "x"]);
    expect(asked).toEqual(["friend", "x", "y"]);
    answer.get("y")!();
    await settle();
    expect(asked).toEqual(["friend", "x", "y"]);
    files.hurry("friend");
    expect(asked).toEqual(["friend", "x", "y", "friend"]);
    answer.get("friend")!();
    expect(await text(friend)).toBe("friend");
  });

  it("a place does not wait for the props of the one before", async () => {
    const worn = await import("../src/scene/models/worn.ts");
    worn.wornParts("well");
    expect(worn.wornLoaded()).toBe(false);
    worn.newPlace();
    expect(worn.wornLoaded()).toBe(true);
    let there = false;
    void worn.loadWorn(["chest"]).then(() => (there = true));
    expect(worn.wornLoaded()).toBe(false);
    answer.get("./props/worn.glb")!(false);
    await settle();
    expect([there, worn.wornLoaded()]).toEqual([true, true]);
  });

  it("whoever spares their data gets nothing that they did not ask for", () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    files.fetchAhead(["x"]);
    expect(asked).toEqual([]);
    void files.fetchFile("x");
    expect(asked).toEqual(["x"]);
  });
});
