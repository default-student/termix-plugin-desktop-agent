import { describe, expect, it } from "vitest";
import {
  charKeysym,
  clickEvents,
  keyEvents,
  keysymOf,
  scrollEvents,
  toDesktop,
  typeEvents,
} from "../../src/backend/input";

describe("keys", () => {
  it("maps characters the way Guacamole does", () => {
    expect(charKeysym("a")).toBe(0x61);
    expect(charKeysym("ä")).toBe(0xe4);
    expect(charKeysym("€")).toBe(0x01000000 + 0x20ac);
    expect(charKeysym("\n")).toBe(0xff0d);
  });

  it("knows named keys and function keys", () => {
    expect(keysymOf("Enter")).toBe(0xff0d);
    expect(keysymOf("f1")).toBe(0xffbe);
    expect(keysymOf("F12")).toBe(0xffc9);
    expect(() => keysymOf("nope")).toThrow("Unknown key");
  });

  it("presses a combination in order and releases it backwards", () => {
    expect(keyEvents("ctrl+shift+esc").map((e) => e.args)).toEqual([
      ["65507", "1"],
      ["65505", "1"],
      ["65307", "1"],
      ["65307", "0"],
      ["65505", "0"],
      ["65507", "0"],
    ]);
  });

  it("runs combinations separated by spaces in turn", () => {
    expect(keyEvents("win+r enter")).toHaveLength(6);
    expect(() => keyEvents("  ")).toThrow("No keys");
  });

  it("types every character as press and release", () => {
    const events = typeEvents("Hi\r\n");
    expect(events.map((e) => e.args[0])).toEqual([
      "72",
      "72",
      "105",
      "105",
      "65293",
      "65293",
    ]);
  });
});

describe("mouse", () => {
  it("moves first, then presses and releases per click", () => {
    expect(clickEvents(10, 20, "left", 2).map((e) => e.args)).toEqual([
      ["10", "20", "0"],
      ["10", "20", "1"],
      ["10", "20", "0"],
      ["10", "20", "1"],
      ["10", "20", "0"],
    ]);
    expect(clickEvents(1, 1, "none", 1)).toHaveLength(1);
    expect(clickEvents(1, 1, "right", 1)[1].args[2]).toBe("4");
    expect(() => clickEvents(1, 1, "thumb", 1)).toThrow("Unknown button");
  });

  it("scrolls up for negative amounts", () => {
    expect(scrollEvents(5, 5, -2).map((e) => e.args[2])).toEqual([
      "0",
      "8",
      "0",
      "8",
      "0",
    ]);
    expect(scrollEvents(5, 5, 1).map((e) => e.args[2])).toEqual([
      "0",
      "16",
      "0",
    ]);
  });

  it("maps screenshot pixels back to the desktop", () => {
    expect(toDesktop(640, 360, 0.5, 1600, 900)).toEqual({ x: 1280, y: 720 });
    expect(() => toDesktop(900, 10, 0.5, 1600, 900)).toThrow(
      "outside the last screenshot",
    );
    expect(() => toDesktop(Number.NaN, 1, 1, 10, 10)).toThrow(
      "must be numbers",
    );
  });
});
