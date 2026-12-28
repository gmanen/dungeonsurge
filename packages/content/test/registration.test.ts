import { describe, expect, it } from "vitest";
import { loadCity, loadContent } from "../src/index.ts";
import { issuesFor } from "./helpers.ts";

const has = (text: string) => expect.arrayContaining([expect.stringContaining(text)]);
const line = (d: Record<string, any>, id: string) =>
  d.registration.talk.find((l: { id: string }) => l.id === id);

describe("receptionists (receptionists.json)", () => {
  const first = (change: Record<string, unknown>) =>
    issuesFor((d) => Object.assign(d.receptionists[0], change));
  it("are at least one, each with an id of their own", () => {
    expect(issuesFor((d) => (d.receptionists = []))).not.toEqual([]);
    expect(issuesFor((d) => d.receptionists.push(d.receptionists[0]))).toEqual(
      has('receptionists: duplicate id "mirelle"'),
    );
  });
  it("say in their own way only lines that belong to the talk, with blanks that can be filled in", () => {
    expect(first({ lines: { farewell: { text: "Off you go, {name}." } } })).toEqual([]);
    expect(first({ lines: { gossip: { text: "Psst." } } })).toEqual(has('unknown line "gossip"'));
    expect(first({ lines: { farewell: { text: "Bye, {title}." } } })).toEqual(has('"{title}"'));
  });
  it("have a word only on skills one can begin with", () => {
    expect(first({ remarks: { "stone-throw": "Good arm." } })).toEqual([]);
    expect(first({ remarks: { swipe: "Ouch." } })).toEqual(has("not a skill to begin with"));
  });
});

describe("signing up at the guild", () => {
  it("goes through the whole form: a question left out or asked twice is refused", () => {
    expect(issuesFor((d) => delete line(d, "your-name").asks)).toEqual(has("has to go through"));
    expect(issuesFor((d) => (line(d, "sword").asks = "name"))).toEqual(has("has to go through"));
    expect(issuesFor((d) => delete line(d, "your-card").does)).toEqual(has("has to go through"));
  });
  it("only goes on: an answer leads to a later line that is there, and never past the papers", () => {
    const answer = (to: string) => issuesFor((d) => (line(d, "signing-up").replies[0].to = to));
    expect(answer("nowhere")).toEqual(has('unknown line "nowhere"'));
    expect(answer("welcome")).toEqual(has("talk only goes on"));
    expect(answer("farewell")).toEqual(has("skips the papers"));
  });
  it("happens in a building that stands in the city", () => {
    const halls = loadCity().buildings.map((b) => b.id);
    expect(halls).toContain(loadContent().registration.hall);
  });
  it("asks either for a part of the form or for an answer", () => {
    expect(issuesFor((d) => (line(d, "your-name").replies = [{ text: "No." }]))).toEqual(
      has("can't do both"),
    );
  });
  it("has different names for its lines, and only blanks that can be filled in", () => {
    expect(issuesFor((d) => (d.registration.talk[1].id = "welcome"))).toEqual(has("the same id"));
    expect(issuesFor((d) => (line(d, "welcome").text = "Hello, {title}."))).toEqual(
      has('"{title}"'),
    );
  });
  it("offers skills one can begin with: active ones of the first job that need no other", () => {
    const first = (skill: string) => issuesFor((d) => (d.registration.skills[0].skill = skill));
    expect(first("juggling")).toEqual(has('unknown skill "juggling"'));
    expect(first("swipe")).toEqual(has("not a skill of the job everybody starts with"));
    expect(first("keen-eye")).toEqual(has("always at work"));
    expect(first("stone-throw")).toEqual(has("lists a skill twice"));
    expect(
      issuesFor((d) => {
        const skill = d.skills.find((s: { id: string }) => s.id === "stone-throw");
        skill.prerequisites = [{ skill: "first-aid", level: 1 }];
      }),
    ).toEqual(has("needs another skill first"));
  });
  it("gives every face eyes that can be chosen", () => {
    expect(issuesFor((d) => (d.registration.sexes[0].faces[0].gaze = "glass"))).toEqual(
      has('unknown eyes "glass"'),
    );
  });
  it("knows everybody by the fire of the start screen, and gives away nobody met later", () => {
    const fire = (ids: string[]) => issuesFor((d) => (d.registration.hearth = ids));
    const [met] = loadContent().meetings.flatMap((m) => m.members.map((x) => x.companion));
    expect(fire(["nobody"])).toEqual(has('unknown build "nobody"'));
    expect(fire(["quill", "quill"])).toEqual(has("lists somebody twice"));
    expect(fire(["quill", "maren", "rhosyn", "hale", "thessaly"])).toEqual(has("5 by the fire"));
    expect(fire([met!])).toEqual(has("is only met later"));
  });
  it("gives a new member things that exist", () => {
    expect(issuesFor((d) => (d.registration.equipment[0].item = "spoon"))).toEqual(
      has('unknown item "spoon"'),
    );
    expect(issuesFor((d) => (d.registration.equipment[0].rarity = "shiny"))).toEqual(
      has('unknown rarity "shiny"'),
    );
  });
});
