// Entry of dist/workers/engine.js: one desktop session per worker, with no
// browser attached. It runs the official Remote Desktop plugin's engine core
// (vendored under ./vendor) and adds a screenshot message.
import { parentPort, workerData } from "node:worker_threads";
import type { FromWorker, Port } from "./vendor/engine/messages.js";
import { EngineCore, type ClientFactory } from "./vendor/engine/worker/core.js";
import { RdpClient } from "./vendor/engine/worker/rdp/client.js";
import { VncClient } from "./vendor/engine/worker/vnc/client.js";
import {
  loadWasm,
  surfaceView,
  type Wasm,
} from "./vendor/engine/worker/wasm.js";
import type { PixelSource } from "./vendor/engine/worker/display.js";
import { downscaleRgba, targetSize } from "./scale.js";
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

/**
 * The screen as PNG or JPEG, scaled to maxWidth. A scaled picture goes
 * through a full size JPEG (quality 92) decoded into a WASM surface, since
 * the plugin process cannot load native image libraries.
 */
function encodeScreenshot(
  wasm: Wasm,
  source: PixelSource,
  format: "png" | "jpeg",
  maxWidth: number,
) {
  const screenWidth = source.width;
  const screenHeight = source.height;
  const size = targetSize(screenWidth, screenHeight, maxWidth);
  let bytes: Uint8Array;
  if (size.scale === 1) {
    bytes =
      format === "jpeg"
        ? source.jpeg(0, 0, screenWidth, screenHeight, 80)
        : source.png(0, 0, screenWidth, screenHeight);
  } else {
    const full = new wasm.Surface(screenWidth, screenHeight);
    try {
      if (
        !wasm.decode_jpeg_into(
          full,
          0,
          0,
          source.jpeg(0, 0, screenWidth, screenHeight, 92),
        )
      ) {
        throw new Error("Could not read the screen");
      }
      const small = downscaleRgba(
        surfaceView(wasm, full),
        screenWidth,
        screenHeight,
        size.width,
        size.height,
      );
      if (format === "png") {
        bytes = wasm.encode_rgba_png(small, size.width, size.height);
      } else {
        const target = new wasm.Surface(size.width, size.height);
        try {
          surfaceView(wasm, target).set(small);
          bytes = target.encode_jpeg(0, 0, size.width, size.height, 80);
        } finally {
          target.free();
        }
      }
    } finally {
      full.free();
    }
  }
  return {
    width: size.width,
    height: size.height,
    screenWidth,
    screenHeight,
    scale: size.scale,
    bytes: new Uint8Array(bytes),
  };
}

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
          const shot = encodeScreenshot(
            wasm,
            source,
            message.format,
            message.maxWidth,
          );
          send({ t: "screenshot", id: message.id, ...shot }, [
            shot.bytes.buffer as ArrayBuffer,
          ]);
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
