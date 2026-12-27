import { loadContent } from "@dungeonsurge/content";
import { describe, expect, it } from "vitest";
import { strangers, whoText } from "../src/setup/title.ts";

const content = loadContent();

describe("the start screen", () => {
  it("shows a full party by the fire before anybody has signed up", () => {
    expect(strangers(content)).toHaveLength(content.registration.hearth.length);
  });

  it("gives nobody away who is only met in the dungeon", () => {
    const met = content.meetings.flatMap(({ members }) =>
      members.map(({ companion }) => companion),
    );
    expect(strangers(content).filter(({ id }) => met.includes(id))).toEqual([]);
  });

  it("says whose story it is", () => {
    expect(whoText({ name: "Mina", level: 2 })).toBe("Mina, level 2");
  });
});
