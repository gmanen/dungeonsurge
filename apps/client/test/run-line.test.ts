import { describe, expect, it } from "vitest";
import { createLine, LINE_MS, READ_MS } from "../src/run/line.ts";

describe("the line at the bottom of the dungeon", () => {
  it("stays for a moment, then goes", () => {
    const line = createLine();
    line.hear("puzzleTouched", "Its eyes light up.", 0);
    expect(line.at(LINE_MS - 1)).toBe("Its eyes light up.");
    expect(line.at(LINE_MS)).toBe("");
  });

  it("a trap noticed in the same moment waits until the puzzle's answer is read", () => {
    const line = createLine();
    line.hear("puzzleTouched", "That was not the order.", 0);
    line.hear("noticed", "Odo notices a fire grate.", 100);
    expect(line.at(READ_MS - 1)).toBe("That was not the order.");
    expect(line.at(READ_MS)).toBe("Odo notices a fire grate.");
    expect(line.at(READ_MS + LINE_MS)).toBe("");
  });

  it("a trap underfoot does not wait", () => {
    const line = createLine();
    line.hear("noticed", "Odo notices a fire grate.", 0);
    line.hear("noticed", "Dorn notices a loose slab.", 10);
    line.hear("trapStepped", "Get away from there!", 20);
    expect(line.at(20)).toBe("Get away from there!");
    expect(line.at(READ_MS + 20)).toBe("Get away from there!");
  });

  it("when a lot happens at once, only the newest wait", () => {
    const line = createLine();
    for (const n of [1, 2, 3, 4]) line.hear("noticed", `line ${n}`, 0);
    expect([0, READ_MS, 2 * READ_MS].map((now) => line.at(now))).toEqual([
      "line 1",
      "line 3",
      "line 4",
    ]);
  });
});
