import { describe, expect, it } from "vitest";
import { compareUnitIds, unitLabels } from "../src/labels.ts";
import { colorNumber, count, formatNumber, percent, signed, titleCase } from "../src/text.ts";

describe("text helpers", () => {
  it("turns ids into display names", () => {
    expect(titleCase("burning-ground")).toBe("Burning ground");
    expect(titleCase("momentum")).toBe("Momentum");
  });

  it("reads data colours and falls back on nonsense", () => {
    expect(colorNumber("#e67e22", 0)).toBe(0xe67e22);
    expect(colorNumber("orange", 0x123456)).toBe(0x123456);
    expect(colorNumber(undefined, 7)).toBe(7);
  });

  it("formats numbers the way the HUD prints them", () => {
    expect(formatNumber(2)).toBe("2");
    expect(formatNumber(1.25)).toBe("1.25");
    expect(formatNumber(0.1 + 0.2)).toBe("0.3");
    expect(signed(2)).toBe("+2");
    expect(signed(-1.5)).toBe("-1.5");
    expect(percent(0.3)).toBe("30%");
    expect(count(1, "turn")).toBe("1 turn");
    expect(count(3, "hex", "hexes")).toBe("3 hexes");
  });
});

describe("unit labels", () => {
  it("leaves unique names alone", () => {
    const labels = unitLabels([{ id: "p1", name: "Brakk" }]);
    expect(labels.get("p1")).toEqual({ name: "Brakk", tag: "" });
  });

  it("letters units that share a name, in id order", () => {
    const labels = unitLabels([
      { id: "m10", name: "Giant Rat" },
      { id: "m2", name: "Giant Rat" },
      { id: "m1", name: "Giant Rat" },
      { id: "p1", name: "Pim" },
    ]);
    expect(labels.get("m1")?.name).toBe("Giant Rat A");
    expect(labels.get("m2")?.name).toBe("Giant Rat B");
    expect(labels.get("m10")).toEqual({ name: "Giant Rat C", tag: "C" });
    expect(labels.get("p1")?.tag).toBe("");
  });

  it("orders unit ids by their number, not as text", () => {
    expect(["m10", "m2", "p1", "m1"].sort(compareUnitIds)).toEqual(["m1", "m2", "m10", "p1"]);
  });
});
