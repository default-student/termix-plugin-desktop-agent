import type { Request, Response, Router } from "express";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { handleMcp } from "./mcp.js";
import type { DesktopSessions } from "./sessions.js";

export function registerRoutes(
  router: Router,
  ctx: PluginContext,
  sessions: DesktopSessions,
): void {
  /**
   * @openapi
   * /plugin-api/desktop-agent/mcp:
   *   post:
   *     summary: MCP server
   *     description: Model Context Protocol over HTTP for AI tools. Screenshots come back as images. Use an API key limited to operations and, ideally, to the desktop hosts. Every tool runs a Desktop Agent action under the Termix approval rules.
   *     tags:
   *       - Desktop Agent
   *     responses:
   *       200:
   *         description: A JSON-RPC answer.
   *       202:
   *         description: A notification was received.
   */
  router.post(
    "/mcp",
    ctx.rbac.require("use") as never,
    async (req: Request, res: Response) => {
      if (!ctx.currentActor()) {
        res.status(401).json({ error: "Not signed in" });
        return;
      }
      const body = req.body;
      const messages = Array.isArray(body) ? body : [body];
      const answers = [];
      for (const message of messages) {
        const answer = await handleMcp(ctx, sessions, message ?? {}).catch(
          (error) => ({
            jsonrpc: "2.0",
            id: message?.id ?? null,
            error: {
              code: -32603,
              message: error instanceof Error ? error.message : String(error),
            },
          }),
        );
        if (answer) answers.push(answer);
      }
      if (answers.length === 0) {
        res.status(202).end();
        return;
      }
      res.json(Array.isArray(body) ? answers : answers[0]);
    },
  );

  /**
   * @openapi
   * /plugin-api/desktop-agent/mcp:
   *   get:
   *     summary: MCP event stream
   *     description: Not offered. Answers 405 as the protocol expects.
   *     tags:
   *       - Desktop Agent
   *     responses:
   *       405:
   *         description: No stream.
   */
  router.get("/mcp", (_req: Request, res: Response) => {
    res.status(405).set("Allow", "POST").end();
  });
}
