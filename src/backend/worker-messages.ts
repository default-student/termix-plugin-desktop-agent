import type { EngineConfig, FromWorker } from "./vendor/engine/messages.js";

/** The one user every agent session has. It owns the session. */
export const AGENT_USER = "desktop-agent";

export type AgentToWorker =
  | { t: "start"; config: EngineConfig }
  | { t: "input"; opcode: "mouse" | "key"; args: string[] }
  | { t: "screenshot"; id: number; format: "png" | "jpeg"; maxWidth: number }
  | { t: "stop" };

export type AgentFromWorker =
  | Exclude<FromWorker, { t: "out" } | { t: "snapshot" }>
  | {
      t: "screenshot";
      id: number;
      width?: number;
      height?: number;
      screenWidth?: number;
      screenHeight?: number;
      scale?: number;
      bytes?: Uint8Array;
      error?: string;
    };
