import type {
  PluginContext,
  PluginOperationContext,
} from "@termix-ssh/plugin-sdk/backend";
import {
  clickEvents,
  keyEvents,
  scrollEvents,
  toDesktop,
  typeEvents,
} from "./input.js";
import type { DesktopSessions } from "./sessions.js";

function requireHost(context: PluginOperationContext): number {
  if (context.hostId === undefined) throw new Error("This needs a host");
  return context.hostId;
}

function owner(ctx: PluginContext): string {
  const userId = ctx.currentActor();
  if (!userId) throw new Error("This needs a user");
  return userId;
}

function number(value: unknown, name: string): number {
  const n = Number(value);
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    !Number.isFinite(n)
  ) {
    throw new Error(`${name} must be a number`);
  }
  return n;
}

export function registerOperations(
  ctx: PluginContext,
  sessions: DesktopSessions,
): void {
  if (typeof ctx.operations?.register !== "function") return;

  ctx.operations.register("desktop-agent.screenshot", {
    run: async (input, context) => {
      const hostId = requireHost(context);
      const shot = await sessions.screenshot(hostId, owner(ctx), {
        maxWidth:
          input.maxWidth === undefined ? undefined : Number(input.maxWidth),
        format: input.format === "jpeg" ? "jpeg" : "png",
      });
      // The picture stays in memory for the MCP answer; run history keeps
      // only what it shows, never the pixels.
      return {
        summary: `Screenshot ${shot.width} x ${shot.height}`,
        data: {
          imageId: shot.id,
          mimeType: shot.mimeType,
          width: shot.width,
          height: shot.height,
          screenWidth: shot.screenWidth,
          screenHeight: shot.screenHeight,
          bytes: shot.bytes.length,
        },
      };
    },
  });

  ctx.operations.register("desktop-agent.click", {
    run: async (input, context) => {
      const hostId = requireHost(context);
      const x = number(input.x, "x");
      const y = number(input.y, "y");
      const button = typeof input.button === "string" ? input.button : "left";
      const clicks =
        input.clicks === undefined
          ? 1
          : Math.min(3, Math.max(1, Number(input.clicks)));
      await sessions.input(
        hostId,
        owner(ctx),
        (map) => {
          const point = map(x, y);
          return clickEvents(point.x, point.y, button, clicks);
        },
        toDesktop,
      );
      return {
        summary:
          button === "none"
            ? `Moved to ${x}, ${y}`
            : `${button} click at ${x}, ${y}`,
        changed: true,
      };
    },
  });

  ctx.operations.register("desktop-agent.type", {
    run: async (input, context) => {
      const hostId = requireHost(context);
      const text = String(input.text ?? "");
      if (!text) throw new Error("text is required");
      await sessions.input(
        hostId,
        owner(ctx),
        () => typeEvents(text),
        toDesktop,
      );
      return { summary: `Typed ${[...text].length} characters`, changed: true };
    },
  });

  ctx.operations.register("desktop-agent.key", {
    run: async (input, context) => {
      const hostId = requireHost(context);
      const keys = String(input.keys ?? "");
      const events = keyEvents(keys);
      await sessions.input(hostId, owner(ctx), () => events, toDesktop);
      return { summary: `Pressed ${keys.trim()}`, changed: true };
    },
  });

  ctx.operations.register("desktop-agent.scroll", {
    run: async (input, context) => {
      const hostId = requireHost(context);
      const x = number(input.x, "x");
      const y = number(input.y, "y");
      const amount = Math.max(
        -50,
        Math.min(50, Math.trunc(number(input.amount, "amount"))),
      );
      await sessions.input(
        hostId,
        owner(ctx),
        (map) => {
          const point = map(x, y);
          return scrollEvents(point.x, point.y, amount);
        },
        toDesktop,
      );
      return { summary: `Scrolled ${amount} at ${x}, ${y}`, changed: true };
    },
  });

  ctx.operations.register("desktop-agent.status", {
    run: async (_input, context) => {
      const hostId = requireHost(context);
      const status = sessions.status(hostId);
      return {
        summary: status.connected ? "Connected" : "Not connected",
        data: status,
      };
    },
  });

  ctx.operations.register("desktop-agent.disconnect", {
    run: async (_input, context) => {
      const hostId = requireHost(context);
      const closed = sessions.close(hostId);
      return {
        summary: closed ? "Closed the session" : "No session was open",
        changed: closed,
      };
    },
  });
}
