import { describe, expect, it } from "vitest";
import { issuesFor } from "./helpers.ts";

const fires = (mutate: (b: any) => void, text: string) =>
  expect(issuesFor((d) => mutate(d.brawl))).toContainEqual(expect.stringContaining(text));
const byPreset = (b: any, id: string) => b.companions.find((c: any) => c.preset === id);

describe("the fully action fight's data", () => {
  it("two moves with the same id are refused", () => {
    fires((b) => (b.moves[1].id = b.moves[0].id), "two moves have the same id");
  });
  it("a chain with an unknown move is refused", () => {
    fires((b) => (b.player.chain[0] = "moonwalk"), 'unknown move "moonwalk"');
  });
  it("a move that leaves an unknown status is refused", () => {
    fires((b) => {
      b.moves.find((m: any) => m.applies).applies.status = "sleepy";
    }, 'unknown status "sleepy"');
  });
  it("an unknown companion or monster is refused", () => {
    fires((b) => (b.companions[0].preset = "nobody"), "brawl.companions.nobody: unknown preset");
    fires((b) => (b.monsters[0].monster = "yeti"), "brawl.monsters.yeti: unknown monster");
  });
  it("a long spell and a shield have what makes them so", () => {
    fires(
      (b) => (b.companions.find((c: any) => c.big).big = b.player.chain[0]),
      "has no `long` part",
    );
    fires(
      (b) => (b.companions.find((c: any) => c.brace).brace = b.player.chain[0]),
      "has no `brace` part",
    );
  });
  it("a companion opens with a move that leaves the status, and has words for it", () => {
    fires(
      (b) => (b.companions.find((c: any) => c.opens.length).opens[0].status = "weak"),
      'does not leave "weak"',
    );
    expect(
      issuesFor((d) => {
        const { status } = d.brawl.companions.find((c: any) => c.opens.length).opens[0];
        delete d.statuses.find((s: any) => s.id === status).callouts;
      }),
    ).toContainEqual(expect.stringContaining("which has no callouts"));
  });
  it("the leader's skills all have a move", () => {
    fires((b) => {
      b.moves = b.moves.filter((m: any) => m.id !== "swipe");
    }, 'the leader\'s skill "swipe" has no move');
  });
  it("a fight has known people, room for them, and nobody in a wall or outside", () => {
    fires((b) => (b.fights[0].leader = "nobody"), 'unknown preset "nobody"');
    fires((b) => {
      const [first] = b.fights[0].companions;
      b.companions = b.companions.filter((c: any) => c !== byPreset(b, first));
    }, "is not in brawl.companions");
    fires((b) => (b.fights[0].starts.length = 1), "fewer starts than characters");
    fires((b) => (b.fights[0].starts[0] = { q: 40, r: 0 }), "is outside the arena");
    fires((b) => (b.fights[0].starts[0] = b.fights[0].blocked[0]), "starts in the wall");
    fires((b) => (b.fights[0].waves[0].monsters[0].monster = "yeti"), 'monster "yeti" is not in');
  });
});
