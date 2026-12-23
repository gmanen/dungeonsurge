import { describe, expect, it } from "vitest";
import { loadContent, spokenLines, voiceFile } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (s: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(d.sounds))).toContainEqual(expect.stringContaining(text));

describe("the action fight's sounds", () => {
  it("two sounds with the same id are refused", () => {
    fires((s) => s.sounds.push({ ...s.sounds[0] }), "two sounds have the same id");
  });
  it("a move or a moment with an unknown sound is refused", () => {
    fires((s) => (s.moves[0].start = "kazoo"), 'unknown sound "kazoo"');
    fires((s) => (s.moments.won = "kazoo"), 'sounds.moments.won: unknown sound "kazoo"');
  });
  it("sounds for an unknown move, or twice for the same one, are refused", () => {
    fires((s) => (s.moves[0].move = "moonwalk"), "sounds.moves.moonwalk: unknown move");
    fires((s) => s.moves.push({ ...s.moves[0] }), "listed twice");
  });
  it("a sound nothing plays is refused", () => {
    fires((s) => s.sounds.push({ id: "kazoo", takes: 1, volume: 1 }), "nothing plays it");
  });
});

describe("spoken lines", () => {
  const content = loadContent();
  const lines = spokenLines(content);

  it("a line that names somebody, or has a blank to fill in, is refused", () => {
    const help = (line: string) =>
      issuesFor((d) => {
        const [first] = d.brawl.companions;
        if (first) first.lines.help = [line];
      });
    expect(help("Hold on, Brakk!")).toContainEqual(expect.stringContaining("names Brakk"));
    expect(help("Hold on, {ally}!")).toContainEqual(expect.stringContaining("blank to fill in"));
    expect(help("Hold on!")).toEqual([]);
  });
  it("the mage's long spell is part of what the mage says", () => {
    const quill = spokenLines(content, "evoker-recruit").map((l) => l.kind);
    expect(quill).toEqual(expect.arrayContaining(["ask", "chant", "release", "broken"]));
  });
  it("every line has a recording of its own", () => {
    const files = lines.map((l) => voiceFile(content, l.speaker, l.text));
    expect(new Set(files).size).toBe(lines.length);
    expect(voiceFile(content, "shieldbearer-recruit", "Hold on, I'm coming!")).toBe(
      "voices/dorn/hold-on-im-coming.mp3",
    );
  });
});
