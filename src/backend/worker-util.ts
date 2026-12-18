import type { EngineCore } from "./vendor/engine/worker/core.js";
import type { PixelSource } from "./vendor/engine/worker/display.js";

const SYNC = /4\.sync,(\d+)\.(\d+)/g;

/** Frame timestamps from drawing output, which a browser would acknowledge. */
export function syncTimestamps(data: string): string[] {
  const out: string[] = [];
  for (const match of data.matchAll(SYNC)) {
    const length = Number(match[1]);
    out.push(match[2].slice(0, length));
  }
  return out;
}

/** The engine's current pixels. Display keeps them private, so read with care. */
export function pixelSource(core: EngineCore): PixelSource | null {
  const display = core.display as unknown as { source?: PixelSource | null };
  return display.source ?? null;
}
