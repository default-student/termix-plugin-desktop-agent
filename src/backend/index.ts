import type { Router } from "express";
import sharp from "sharp";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { registerOperations } from "./operations.js";
import { registerRoutes } from "./routes.js";
import { DesktopSessions, type SharpLike } from "./sessions.js";

export async function activate(ctx: PluginContext) {
  const sessions = new DesktopSessions(
    ctx,
    (input) => sharp(input) as unknown as SharpLike,
  );
  ctx.disposables.add(() => sessions.dispose());
  registerRoutes(ctx.http.router<Router>(), ctx, sessions);
  registerOperations(ctx, sessions);
}

export async function deactivate() {
  // Sessions close through the disposable registered in activate.
}
