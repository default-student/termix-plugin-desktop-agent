// Entry of dist/workers/engine.js: one desktop session per worker, with no
// browser attached. It runs the official Remote Desktop plugin's engine core
// (vendored under ./vendor) and adds a screenshot message.
import { parentPort, workerData } from "node:worker_threads";
import type { FromWorker, Port } from "./vendor/engine/messages.js";
import { EngineCore, type ClientFactory } from "./vendor/engine/worker/core.js";
import { RdpClient } from "./vendor/engine/worker/rdp/client.js";
import { VncClient } from "./vendor/engine/worker/vnc/client.js";
import { loadWasm } from "./vendor/engine/worker/wasm.js";
import { pixelSource, syncTimestamps } from "./worker-util.js";
import {
  AGENT_USER,
  type AgentFromWorker,
  type AgentToWorker,
} from "./worker-messages.js";

const CLIENTS: Record<string, ClientFactory> = {
  rdp: (host) => new RdpClient(host),
  vnc: (host) => new VncClient(host),
};

const port = parentPort;
if (port) {
  const send = (message: AgentFromWorker, transfer: ArrayBuffer[] = []) =>
    port.postMessage(message, transfer);
  const wasm = loadWasm((workerData as { wasm: WebAssembly.Module }).wasm);
  let core: EngineCore;
  const enginePort: Port = {
    post(message: FromWorker) {
      if (message.t === "out") {
        // No browser draws this; acknowledge frames so pacing never stalls.
        for (const timestamp of syncTimestamps(message.data)) {
          queueMicrotask(() =>
            core.handle({
              t: "input",
              user: AGENT_USER,
              opcode: "sync",
              args: [timestamp],
            }),
          );
        }
        return;
      }
      if (message.t === "snapshot") return;
      send(message);
    },
  };
  core = new EngineCore(enginePort, wasm, CLIENTS);
  core.handle({ t: "join", user: AGENT_USER, owner: true, readOnly: false });

  port.on("message", (message: AgentToWorker) => {
    switch (message.t) {
      case "start":
        core.handle({ t: "start", config: message.config });
        break;
      case "input":
        core.handle({
          t: "input",
          user: AGENT_USER,
          opcode: message.opcode,
          args: message.args,
        });
        break;
      case "screenshot": {
        const source = pixelSource(core);
        if (!source || source.width === 0 || source.height === 0) {
          send({
            t: "screenshot",
            id: message.id,
            error: "The desktop is not drawing yet",
          });
          break;
        }
        try {
          const bytes =
            message.format === "jpeg"
              ? source.jpeg(0, 0, source.width, source.height, message.quality)
              : source.png(0, 0, source.width, source.height);
          const copy = new Uint8Array(bytes);
          send(
            {
              t: "screenshot",
              id: message.id,
              width: source.width,
              height: source.height,
              bytes: copy,
            },
            [copy.buffer],
          );
        } catch (error) {
          send({
            t: "screenshot",
            id: message.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        break;
      }
      case "stop":
        // The main thread terminates the worker after this.
        core.handle({ t: "stop" });
        break;
    }
  });
}
