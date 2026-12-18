import { describe, expect, it } from "vitest";
import { downscaleRgba, targetSize } from "../../src/backend/scale";

describe("scaling", () => {
  it("never upscales and keeps the aspect ratio", () => {
    expect(targetSize(1600, 900, 1280)).toEqual({
      width: 1280,
      height: 720,
      scale: 0.8,
    });
    expect(targetSize(800, 600, 1280)).toEqual({
      width: 800,
      height: 600,
      scale: 1,
    });
    expect(targetSize(1600, 900, 10).width).toBe(320);
  });

  it("averages the pixels each target pixel covers", () => {
    // 2x2 -> 1x1: black, white, black, white averages to mid grey.
    const src = new Uint8Array([
      0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255,
    ]);
    expect([...downscaleRgba(src, 2, 2, 1, 1)]).toEqual([128, 128, 128, 255]);
  });
});
