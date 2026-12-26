import { describe, expect, it } from "vitest";
import { loadContent, type TalkLine } from "@dungeonsurge/content";
import { blankForm, register } from "@dungeonsurge/core";
import { cardFacts } from "../src/guild/card.ts";
import { nextLine, partBefore, said, skipFrom } from "../src/guild/talk.ts";
import { defaultModel, withParty } from "../src/setup/model.ts";

const content = loadContent();
const { talk, skills, rank } = content.registration;
const form = { ...blankForm(content), name: "Tess", skill: skills[0]!.skill };

describe("the talk at the guild's desk", () => {
  it("leads to its end from everywhere, whatever is answered", () => {
    const ends = (at: number, seen: number[] = []): boolean => {
      if (seen.includes(at)) return true; // back to a question already heard
      const answers = talk[at]!.replies?.map((_, i) => i) ?? [undefined];
      return answers.every((reply) => {
        const next = nextLine(talk, at, reply);
        return next === null || ends(next, [...seen, at]);
      });
    };
    expect(ends(0)).toBe(true);
  });
  it("leaves no blank unfilled", () => {
    for (const line of talk) expect(said(content, line.text, form)).not.toMatch(/[{}]/);
  });
  it("calls the newcomer by the name on the papers", () => {
    expect(said(content, "Welcome, {name}.", form)).toBe("Welcome, Tess.");
    expect(said(content, "Welcome, {name}.", { ...form, name: " " })).toBe("Welcome, stranger.");
  });
  it("skips to the papers, but never past them", () => {
    const papers = skipFrom(talk, 0)!;
    expect(talk[papers]!.asks).toBeDefined();
    expect(skipFrom(talk, papers)).toBeNull();
  });
  it("goes back to the page before, and not before the first", () => {
    const pages = talk.flatMap((line: TalkLine, i) => (line.asks ? [i] : []));
    expect(partBefore(talk, pages[1]!)).toBe(pages[0]);
    expect(partBefore(talk, pages[0]!)).toBeNull();
  });
});

describe("the adventurer card", () => {
  const build = register(content, form, "tess");
  it("tells a newcomer's rank, numbers and first skill", () => {
    const facts = cardFacts(content, build);
    expect(facts.rank).toBe(rank);
    expect(facts.stats).toHaveLength(content.stats.length);
    expect(facts.skills.map((s) => s.id)).toEqual([form.skill]);
  });
  it("gives the lowest rank to those who never had one written down", () => {
    const { rank: _, ...older } = build;
    expect(cardFacts(content, older).rank).toBe(rank);
  });
});

it("sends whoever has just signed up out alone", () => {
  const { slots } = withParty(content, defaultModel(content), [register(content, form, "tess")]);
  expect(slots.filter((s) => s.kind !== "empty")).toHaveLength(1);
});
