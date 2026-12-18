import { describe, expect, it } from "vitest";
import * as plugin from "../../src/frontend";

describe("frontend", () => {
  it("activates without registering anything", () => {
    expect(() => plugin.activate({} as never)).not.toThrow();
  });
});
