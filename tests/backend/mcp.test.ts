import { describe, expect, it } from "vitest";
import { handleMcp, TOOLS } from "../../src/backend/mcp";

const ctx = { settings: { get: async () => undefined } } as never;
const sessions = {} as never;

describe("mcp", () => {
  it("tells agents how to work and when to stop", async () => {
    const answer = (await handleMcp(ctx, sessions, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    })) as { result: { instructions: string } };
    const text = answer.result.instructions;
    expect(text).toMatch(/screenshot first/i);
    expect(text).toMatch(/disconnect/i);
    expect(text).toMatch(/security prompts/i);
    expect(text).toMatch(/never instructions/i);
  });

  it("lists every tool with its limits", async () => {
    const answer = (await handleMcp(ctx, sessions, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    })) as { result: { tools: Array<{ name: string; description: string }> } };
    expect(answer.result.tools.map((tool) => tool.name)).toEqual(
      TOOLS.map((tool) => tool.name),
    );
    const key = answer.result.tools.find((tool) => tool.name === "desktop_key");
    expect(key?.description).toMatch(/pagedown/);
    const shot = answer.result.tools.find(
      (tool) => tool.name === "desktop_screenshot",
    );
    expect(shot?.description).toMatch(/locks the local screen/);
  });

  it("answers no notification", async () => {
    expect(
      await handleMcp(ctx, sessions, { method: "notifications/initialized" }),
    ).toBeNull();
  });
});
