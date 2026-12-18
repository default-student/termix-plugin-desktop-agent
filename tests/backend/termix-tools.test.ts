import { describe, expect, it, vi } from "vitest";
import { handleMcp, TOOLS } from "../../src/backend/mcp";
import { toolFor, type CatalogAction } from "../../src/backend/termix-tools";

const exec: CatalogAction = {
  id: "fleets.exec",
  pluginId: "fleets",
  title: "Run a command",
  scope: "host",
  risk: "destructive",
  inputSchema: { type: "object", properties: { command: { type: "string" } } },
  available: true,
};
const restart: CatalogAction = {
  id: "docker.restart-container",
  pluginId: "docker",
  title: "Restart container",
  scope: "resource",
  risk: "change",
  inputSchema: { type: "object", properties: {} },
  available: true,
};
const offline: CatalogAction = { ...restart, id: "x.gone", available: false };
const own: CatalogAction = { ...restart, id: "desktop-agent.click" };

function fakeCtx(allActions: boolean) {
  const invoke = vi.fn(
    async (_id: string, _options: Record<string, unknown>) => ({
      runId: "r1",
      status: "success",
      summary: "ok",
      data: { exitCode: 0 },
    }),
  );
  const ctx = {
    settings: {
      get: async (key: string) =>
        key === "allActions" ? allActions : undefined,
    },
    operations: {
      list: vi.fn(async () => ({ actions: [exec, restart, offline, own] })),
      invoke,
    },
    hosts: {
      list: async () => [
        { id: 3, name: "cloud", ip: "10.0.0.3", tags: ["mcp"], folder: "" },
      ],
    },
  };
  return { ctx: ctx as never, invoke, list: ctx.operations.list };
}

const sessions = {} as never;
const call = (ctx: never, name: string, args: Record<string, unknown>) =>
  handleMcp(ctx, sessions, {
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: { name, arguments: args },
  }) as Promise<{
    result?: { content: Array<{ text: string }>; isError: boolean };
    error?: { code: number };
  }>;

describe("all Termix actions over MCP", () => {
  it("offers only desktop tools while the setting is off", async () => {
    const { ctx, list } = fakeCtx(false);
    const answer = (await handleMcp(ctx, sessions, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    })) as { result: { tools: Array<{ name: string }> } };
    expect(answer.result.tools.map((t) => t.name)).toEqual(
      TOOLS.map((t) => t.name),
    );
    expect(list).not.toHaveBeenCalled();
    const refused = await call(ctx, "fleets__exec", { hostId: 3 });
    expect(refused.error?.code).toBe(-32602);
  });

  it("lists list_hosts, catalog actions and desktop tools when on", async () => {
    const { ctx, list } = fakeCtx(true);
    const answer = (await handleMcp(ctx, sessions, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    })) as { result: { tools: Array<{ name: string }> } };
    expect(answer.result.tools.map((t) => t.name)).toEqual([
      "list_hosts",
      "fleets__exec",
      "docker__restart-container",
      ...TOOLS.map((t) => t.name),
    ]);
    expect(list).toHaveBeenCalledWith({ surface: "mcp" });
    const init = (await handleMcp(ctx, sessions, {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
    })) as { result: { serverInfo: { name: string }; instructions: string } };
    expect(init.result.serverInfo.name).toBe("termix");
    expect(init.result.instructions).toMatch(/list_hosts first/);
    expect(init.result.instructions).toMatch(/screenshot first/i);
  });

  it("offers confirmed only on destructive actions", () => {
    const destructive = toolFor(exec);
    expect(destructive.inputSchema.properties).toHaveProperty("confirmed");
    expect(destructive.inputSchema.required).toEqual(["hostId"]);
    expect(destructive.annotations.destructiveHint).toBe(true);
    const change = toolFor(restart);
    expect(change.inputSchema.properties).not.toHaveProperty("confirmed");
    expect(change.inputSchema.required).toEqual(["hostId", "resourceKey"]);
  });

  it("passes confirmed and via mcp to the gate", async () => {
    const { ctx, invoke } = fakeCtx(true);
    const answer = await call(ctx, "fleets__exec", {
      hostId: 3,
      input: { command: "uptime" },
      confirmed: true,
    });
    expect(invoke).toHaveBeenCalledWith("fleets.exec", {
      hostId: 3,
      resourceKey: undefined,
      input: { command: "uptime" },
      dryRun: false,
      confirmed: true,
      via: "mcp",
    });
    expect(answer.result?.isError).toBe(false);
    expect(JSON.parse(answer.result!.content[0].text).status).toBe("success");
  });

  it("never confirms an action that is not destructive", async () => {
    const { ctx, invoke } = fakeCtx(true);
    await call(ctx, "docker__restart-container", {
      hostId: 3,
      resourceKey: "web",
      confirmed: true,
    });
    expect(invoke.mock.calls[0][1]).toMatchObject({ confirmed: false });
  });

  it("refuses actions outside the catalog", async () => {
    const { ctx, invoke } = fakeCtx(true);
    expect((await call(ctx, "x__gone", { hostId: 3 })).error?.code).toBe(
      -32602,
    );
    expect(
      (await call(ctx, "desktop-agent__click", { hostId: 3 })).error?.code,
    ).toBe(-32602);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("lists hosts with tags", async () => {
    const { ctx } = fakeCtx(true);
    const answer = await call(ctx, "list_hosts", {});
    expect(JSON.parse(answer.result!.content[0].text)).toEqual([
      { id: 3, name: "cloud", address: "10.0.0.3", tags: ["mcp"], folder: "" },
    ]);
  });
});
