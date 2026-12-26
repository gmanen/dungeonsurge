import { describe, expect, it } from "vitest";
import { BUBBLE_MS, createTalk, REPLY_DELAY_MS } from "../src/run/talk.ts";

const chat = (n: number) => ({
  member: 1,
  say: `say ${n}`,
  reply: { member: 2, line: `yes ${n}` },
});

describe("companions talking", () => {
  it("one speaks, the other answers a moment later", () => {
    const talk = createTalk();
    talk.hear(chat(1), 1000);
    expect(talk.at(1000)).toEqual([{ member: 1, text: "say 1" }]);
    expect(talk.at(1000 + REPLY_DELAY_MS)).toHaveLength(2);
    expect(talk.at(1000 + REPLY_DELAY_MS + BUBBLE_MS)).toEqual([]);
  });

  it("nobody talks into another conversation", () => {
    const talk = createTalk();
    talk.hear(chat(1), 0);
    talk.hear({ member: 3, say: "me too" }, 500);
    expect(talk.at(600)).toEqual([{ member: 1, text: "say 1" }]);
    talk.hear({ member: 3, say: "me too" }, REPLY_DELAY_MS + BUBBLE_MS);
    expect(talk.at(REPLY_DELAY_MS + BUBBLE_MS)).toEqual([{ member: 3, text: "me too" }]);
  });

  it("a line just said is not said again", () => {
    const talk = createTalk();
    talk.hear(chat(1), 0);
    talk.hear({ ...chat(1), member: 3 }, 10_000);
    expect(talk.at(10_000)).toEqual([]);
  });

  it("waits while something else is being read", () => {
    const talk = createTalk();
    talk.hear(chat(1), 0, 3000);
    expect(talk.at(2999)).toEqual([]);
    expect(talk.at(3000)).toHaveLength(1);
  });

  it("falls silent when a fight begins", () => {
    const talk = createTalk();
    talk.hear(chat(1), 0);
    talk.hush();
    expect(talk.at(100)).toEqual([]);
  });
});
