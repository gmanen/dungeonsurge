import { describe, expect, it } from "vitest";
import { shortcutOf } from "../src/keys.ts";

describe("keyboard shortcuts", () => {
  it("the top-row keys 1 to 5 pick skills on a QWERTY keyboard", () => {
    expect(shortcutOf({ key: "1", code: "Digit1" })).toBe("1");
    expect(shortcutOf({ key: "5", code: "Digit5" })).toBe("5");
  });

  it("the same keys pick skills on an AZERTY keyboard, without Shift", () => {
    // Unshifted, the AZERTY top row types & é " ' ( instead of digits.
    expect(shortcutOf({ key: "&", code: "Digit1" })).toBe("1");
    expect(shortcutOf({ key: "é", code: "Digit2" })).toBe("2");
    expect(shortcutOf({ key: '"', code: "Digit3" })).toBe("3");
    expect(shortcutOf({ key: "'", code: "Digit4" })).toBe("4");
    expect(shortcutOf({ key: "(", code: "Digit5" })).toBe("5");
  });

  it("the number pad picks skills too", () => {
    expect(shortcutOf({ key: "3", code: "Numpad3" })).toBe("3");
  });

  it("a digit typed on a keyboard that reports no physical key still counts", () => {
    expect(shortcutOf({ key: "4", code: "" })).toBe("4");
  });

  it("letters go by the character printed on the key, not its position", () => {
    // The key printed A on an AZERTY keyboard sits where QWERTY has Q.
    expect(shortcutOf({ key: "a", code: "KeyQ" })).toBe("A");
    expect(shortcutOf({ key: "E", code: "KeyE" })).toBe("E");
  });

  it("the space bar, Enter and Escape have their own names", () => {
    expect(shortcutOf({ key: " ", code: "Space" })).toBe("Space");
    expect(shortcutOf({ key: "Enter", code: "Enter" })).toBe("Enter");
    expect(shortcutOf({ key: "Enter", code: "NumpadEnter" })).toBe("Enter");
    expect(shortcutOf({ key: "Escape", code: "Escape" })).toBe("Esc");
  });

  it("any other key means nothing", () => {
    expect(shortcutOf({ key: "Shift", code: "ShiftLeft" })).toBe("");
    expect(shortcutOf({ key: "0", code: "Digit0" })).toBe("");
    expect(shortcutOf({ key: "ArrowLeft", code: "ArrowLeft" })).toBe("");
    expect(shortcutOf({ key: "F5", code: "F5" })).toBe("");
  });
});
