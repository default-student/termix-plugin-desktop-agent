import { describe, expect, it } from "vitest";
import {
  Display,
  type PixelSource,
} from "../../src/backend/vendor/engine/worker/display";
import { syncTimestamps } from "../../src/backend/worker-util";
import { encode } from "../../src/backend/vendor/engine/protocol";
import upstream from "../../src/backend/vendor/UPSTREAM.json";

// These fail when an upstream engine update changes something this plugin
// relies on. The upstream sync then stops until someone ports it.
describe("vendored engine contract", () => {
  it("records where the engine came from", () => {
    expect(upstream.tag).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(upstream.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("keeps the pixel source on Display as source", () => {
    const out = { send() {}, to() {}, except() {}, flush() {} };
    const display = new Display(out as never, {
      rgbaPng: () => new Uint8Array(),
    });
    const source: PixelSource = {
      width: 2,
      height: 2,
      png: () => new Uint8Array([1]),
      jpeg: () => new Uint8Array([2]),
    };
    display.setSource(source);
    expect((display as unknown as { source: PixelSource }).source).toBe(source);
  });

  it("finds frame timestamps in drawing output", () => {
    const data =
      encode("size", 0, 10, 10) + encode("sync", 12345) + encode("sync", 7);
    expect(syncTimestamps(data)).toEqual(["12345", "7"]);
  });
});
