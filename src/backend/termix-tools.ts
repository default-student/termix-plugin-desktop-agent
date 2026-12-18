import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";

/**
 * Every Termix action that is offered to MCP, next to the desktop tools, so
 * one MCP server is enough. Off unless an admin turns on "allActions".
 *
 * Adapted from the Operations Center MCP bridge
 * (https://github.com/Termix-SSH/Plugin-Operations-Center, src/backend/mcp.ts,
 * Apache-2.0), tracked tag in .github/operations-center-tag. Tool names,
 * schemas and list_hosts match it, so clients see the same tools. One
 * difference: destructive actions offer `confirmed`, which Operations Center
 * does not pass on, so those actions could never run from MCP.
 *
 * Every call goes through ctx.operations.invoke with via "mcp", as the key's
 * owner and within the key's host limits, so approval rules for MCP apply.
 */

export const LIST_HOSTS = "list_hosts";
export const ALL_ACTIONS_SETTING = "allActions";

export interface CatalogAction {
  id: string;
  pluginId?: string;
  title: string;
  description?: string;
  scope: "host" | "resource" | "server";
  risk: string;
  inputSchema: Record<string, unknown>;
  available: boolean;
}

export async function allActionsEnabled(ctx: PluginContext): Promise<boolean> {
  return (await ctx.settings.get<boolean>(ALL_ACTIONS_SETTING)) === true;
}

/** MCP tool names allow letters, digits, "_" and "-", so dots become "__". */
export function toolName(actionId: string): string {
  return actionId.replace(/\./g, "__");
}

export function actionIdOf(name: string): string {
  return name.replace(/__/g, ".");
}

export function toolFor(action: CatalogAction) {
  const properties: Record<string, unknown> = {
    input: action.inputSchema,
    dryRun: {
      type: "boolean",
      description: "Report what would happen without changing anything",
    },
  };
  const required: string[] = [];
  if (action.scope !== "server") {
    properties.hostId = {
      type: "integer",
      description: `The host to run on. Use ${LIST_HOSTS} to find ids.`,
    };
    required.push("hostId");
  }
  if (action.scope === "resource") {
    properties.resourceKey = {
      type: "string",
      description:
        "Which item on the host, such as a container or service name",
    };
    required.push("resourceKey");
  }
  if (action.risk === "destructive") {
    properties.confirmed = {
      type: "boolean",
      description:
        "Set true only after the user has explicitly authorized this exact action. Termix approval rules may still apply.",
    };
  }
  return {
    name: toolName(action.id),
    title: action.title,
    description: [
      action.description ?? action.title,
      action.risk === "read"
        ? "Read only."
        : action.risk === "destructive"
          ? "Changes the host. Pass confirmed=true only after the user explicitly authorizes this action; Termix approval rules may still apply."
          : "Changes the host. May wait for a person to approve it.",
    ].join(" "),
    inputSchema: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: action.risk === "read",
      destructiveHint: action.risk === "destructive",
    },
  };
}

export const LIST_HOSTS_TOOL = {
  name: LIST_HOSTS,
  title: "List hosts",
  description: "Hosts you can reach, with their ids and tags. Read only.",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false },
};

/**
 * Actions on the MCP surface. Core leaves out actions of plugins not signed as
 * official, which includes this plugin's own: those are the desktop tools.
 */
export async function catalog(ctx: PluginContext): Promise<CatalogAction[]> {
  const { actions } = (await ctx.operations.list({ surface: "mcp" })) as {
    actions: CatalogAction[];
  };
  return actions.filter(
    (action) => action.available && !action.id.startsWith("desktop-agent."),
  );
}

export async function listHosts(ctx: PluginContext) {
  return (await ctx.hosts.list()).map((host) => ({
    id: host.id,
    name: host.name,
    address: host.ip,
    tags: host.tags,
    folder: host.folder,
  }));
}

/** Runs one catalog action. Null when the tool is not in the catalog. */
export async function callAction(
  ctx: PluginContext,
  name: string,
  args: Record<string, unknown>,
): Promise<{ value: unknown; isError: boolean } | null> {
  const actionId = actionIdOf(name);
  const action = (await catalog(ctx)).find(
    (candidate) => candidate.id === actionId,
  );
  if (!action) return null;
  const outcome = await ctx.operations.invoke(actionId, {
    hostId: typeof args.hostId === "number" ? args.hostId : undefined,
    resourceKey:
      typeof args.resourceKey === "string" ? args.resourceKey : undefined,
    input: (args.input ?? {}) as Record<string, unknown>,
    dryRun: args.dryRun === true,
    confirmed: action.risk === "destructive" && args.confirmed === true,
    via: "mcp",
  });
  if (outcome.status === "pending_approval") {
    return {
      value: `Waiting for a person to approve this in Termix (run ${outcome.runId}). It has not run yet.`,
      isError: false,
    };
  }
  return {
    value: {
      status: outcome.status,
      summary: outcome.summary,
      error: outcome.error,
      data: outcome.data,
    },
    isError: outcome.status !== "success",
  };
}
