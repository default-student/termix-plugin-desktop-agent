import crypto from "node:crypto";
import { Worker } from "node:worker_threads";
import type { PluginContext } from "@termix-ssh/plugin-sdk/backend";
import { resolveTarget } from "@termix-ssh/plugin-sdk/net-guard";
import wasmBytes from "./vendor/engine/wasm/engine_bg.wasm";
import type { EngineConfig } from "./vendor/engine/messages.js";
import type { InputEvent } from "./input.js";
import type { AgentFromWorker, AgentToWorker } from "./worker-messages.js";

const CONNECT_TIMEOUT_MS = 45_000;
const SCREENSHOT_TIMEOUT_MS = 20_000;
const IMAGE_TTL_MS = 5 * 60_000;
const MAX_IMAGES = 20;

export interface HostConfig {
  enabled: boolean;
  protocol: "rdp" | "vnc";
  port: number;
  credentialId: number | null;
  domain: string;
  security: string;
  ignoreCert: boolean;
  width: number;
  height: number;
  keyboardLayout: string;
}

export function readHostConfig(values: Record<string, unknown>): HostConfig {
  const num = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
  };
  const protocol = values.protocol === "vnc" ? "vnc" : "rdp";
  return {
    enabled: values.enabled === true,
    protocol,
    port: num(values.port, protocol === "vnc" ? 5900 : 3389),
    credentialId:
      Number.isInteger(Number(values.credentialId)) &&
      Number(values.credentialId) > 0
        ? Number(values.credentialId)
        : null,
    domain: typeof values.domain === "string" ? values.domain : "",
    security: typeof values.security === "string" ? values.security : "nla",
    ignoreCert: values.ignoreCert === true,
    width: num(values.width, 1600),
    height: num(values.height, 900),
    keyboardLayout:
      typeof values.keyboardLayout === "string" && values.keyboardLayout
        ? values.keyboardLayout
        : "de-de-qwertz",
  };
}

/** guacd style parameters for the engine. Never logged: it holds the password. */
export function engineConfig(
  config: HostConfig,
  address: string,
  login: { username: string; password: string },
): EngineConfig {
  const common = {
    hostname: address,
    port: String(config.port),
    password: login.password,
    width: String(config.width),
    height: String(config.height),
  };
  if (config.protocol === "vnc") {
    return {
      protocol: "vnc",
      settings: { ...common, username: login.username, "color-depth": "24" },
    };
  }
  return {
    protocol: "rdp",
    settings: {
      ...common,
      username: login.username,
      domain: config.domain,
      security: config.security,
      "ignore-cert": String(config.ignoreCert),
      dpi: "96",
      "color-depth": "24",
      "server-layout": config.keyboardLayout,
      "client-name": "termix-agent",
      "disable-audio": "true",
      "enable-wallpaper": "false",
      "force-lossless": "true",
    },
  };
}

export interface Screenshot {
  id: string;
  hostId: number;
  owner: string;
  mimeType: "image/png" | "image/jpeg";
  bytes: Buffer;
  width: number;
  height: number;
  screenWidth: number;
  screenHeight: number;
  scale: number;
  takenAt: number;
}

interface Session {
  hostId: number;
  owner: string;
  worker: Worker;
  ready: Promise<void>;
  lastUsed: number;
  /** Scale of the last screenshot, for click coordinates. */
  scale: number;
  width: number;
  height: number;
  pending: Map<
    number,
    (message: Extract<AgentFromWorker, { t: "screenshot" }>) => void
  >;
  nextId: number;
  closed: boolean;
  error: string | null;
}

export class DesktopSessions {
  private readonly sessions = new Map<number, Session>();
  private readonly images = new Map<string, Screenshot>();
  private module: Promise<WebAssembly.Module> | null = null;
  private sweeper: ReturnType<typeof setInterval>;

  constructor(
    private readonly ctx: PluginContext,
    private readonly sharp: (input: Buffer) => SharpLike,
  ) {
    this.sweeper = setInterval(() => void this.sweep(), 30_000);
    this.sweeper.unref?.();
  }

  private wasm(): Promise<WebAssembly.Module> {
    this.module ??= WebAssembly.compile(wasmBytes as BufferSource);
    return this.module;
  }

  async hostConfig(hostId: number): Promise<HostConfig> {
    const values = (await this.ctx.settings.getAll("host", hostId)) as Record<
      string,
      unknown
    >;
    const config = readHostConfig(values);
    if (!config.enabled) {
      throw new Error(
        "Desktop Agent is off for this host. Turn it on in the host's settings.",
      );
    }
    return config;
  }

  status(hostId: number) {
    const session = this.sessions.get(hostId);
    if (!session || session.closed) return { connected: false };
    return {
      connected: true,
      width: session.width,
      height: session.height,
      idleSeconds: Math.round((Date.now() - session.lastUsed) / 1000),
    };
  }

  /** The open session for the host, connecting first when there is none. */
  async open(hostId: number, owner: string): Promise<Session> {
    const existing = this.sessions.get(hostId);
    if (existing && !existing.closed) {
      if (existing.owner !== owner) {
        throw new Error("Another user has a desktop session open on this host");
      }
      await existing.ready;
      existing.lastUsed = Date.now();
      return existing;
    }
    const config = await this.hostConfig(hostId);
    if (config.credentialId === null) {
      throw new Error(
        "Set a saved credential id in the host's Desktop Agent settings",
      );
    }
    const host = await this.ctx.hosts.get(hostId);
    if (!host) throw new Error("Host not found");
    const login = await this.ctx.credentials.resolveLogin(config.credentialId);
    if (!login) throw new Error("The saved credential is missing or not yours");
    const target = await resolveTarget(host.ip, {
      allowPrivateHosts: [host.ip],
    });
    const worker = new Worker(new URL("./workers/engine.js", import.meta.url), {
      workerData: { wasm: await this.wasm() },
    });
    const session: Session = {
      hostId,
      owner,
      worker,
      ready: Promise.resolve(),
      lastUsed: Date.now(),
      scale: 1,
      width: config.width,
      height: config.height,
      pending: new Map(),
      nextId: 1,
      closed: false,
      error: null,
    };
    session.ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("The desktop did not answer in time"));
        this.close(hostId);
      }, CONNECT_TIMEOUT_MS);
      worker.on("message", (message: AgentFromWorker) => {
        switch (message.t) {
          case "ready":
            clearTimeout(timer);
            resolve();
            break;
          case "error":
            clearTimeout(timer);
            session.error = message.message;
            reject(new Error(`Desktop connection failed: ${message.message}`));
            this.close(hostId);
            break;
          case "closed":
            clearTimeout(timer);
            reject(new Error("The desktop closed the connection"));
            this.close(hostId);
            break;
          case "log":
            if (message.level !== "debug") {
              this.ctx.log[message.level](`Host ${hostId}: ${message.message}`);
            }
            break;
          case "screenshot":
            session.pending.get(message.id)?.(message);
            session.pending.delete(message.id);
            break;
        }
      });
      worker.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
        this.close(hostId);
      });
      worker.on("exit", () => {
        session.closed = true;
        if (this.sessions.get(hostId) === session) this.sessions.delete(hostId);
      });
    });
    this.sessions.set(hostId, session);
    this.post(session, {
      t: "start",
      config: engineConfig(config, target.address, login),
    });
    await session.ready;
    return session;
  }

  private post(session: Session, message: AgentToWorker): void {
    session.worker.postMessage(message);
  }

  async screenshot(
    hostId: number,
    owner: string,
    options: { maxWidth?: number; format?: "png" | "jpeg" },
  ): Promise<Screenshot> {
    const session = await this.open(hostId, owner);
    const id = session.nextId++;
    const answer = await new Promise<
      Extract<AgentFromWorker, { t: "screenshot" }>
    >((resolve, reject) => {
      const timer = setTimeout(() => {
        session.pending.delete(id);
        reject(new Error("No screenshot in time"));
      }, SCREENSHOT_TIMEOUT_MS);
      session.pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      this.post(session, { t: "screenshot", id, format: "png", quality: 90 });
    });
    if (answer.error || !answer.bytes || !answer.width || !answer.height) {
      throw new Error(answer.error ?? "Empty screenshot");
    }
    session.width = answer.width;
    session.height = answer.height;
    const maxWidth = Math.min(
      3840,
      Math.max(320, Math.trunc(options.maxWidth ?? 1280)),
    );
    const scale = Math.min(1, maxWidth / answer.width);
    const width = Math.round(answer.width * scale);
    const height = Math.round(answer.height * scale);
    const format = options.format === "jpeg" ? "jpeg" : "png";
    let image = this.sharp(Buffer.from(answer.bytes));
    if (scale < 1) image = image.resize(width, height);
    const bytes =
      format === "jpeg"
        ? await image.jpeg({ quality: 75 }).toBuffer()
        : await image.png({ compressionLevel: 9 }).toBuffer();
    session.scale = scale;
    session.lastUsed = Date.now();
    const shot: Screenshot = {
      id: crypto.randomUUID(),
      hostId,
      owner,
      mimeType: format === "jpeg" ? "image/jpeg" : "image/png",
      bytes,
      width,
      height,
      screenWidth: answer.width,
      screenHeight: answer.height,
      scale,
      takenAt: Date.now(),
    };
    this.keepImage(shot);
    return shot;
  }

  /** Sends events, mapping x, y from the last screenshot's pixels. */
  async input(
    hostId: number,
    owner: string,
    build: (
      map: (x: number, y: number) => { x: number; y: number },
    ) => InputEvent[],
    toDesktop: (
      x: number,
      y: number,
      scale: number,
      w: number,
      h: number,
    ) => { x: number; y: number },
  ): Promise<number> {
    const session = await this.open(hostId, owner);
    const events = build((x, y) =>
      toDesktop(x, y, session.scale, session.width, session.height),
    );
    for (const event of events) {
      this.post(session, {
        t: "input",
        opcode: event.opcode,
        args: event.args,
      });
      // A little room between events, as a person's hand would leave.
      await new Promise((resolve) =>
        setTimeout(resolve, event.opcode === "key" ? 8 : 15),
      );
    }
    session.lastUsed = Date.now();
    return events.length;
  }

  image(id: string, owner: string): Screenshot | null {
    const shot = this.images.get(id);
    return shot && shot.owner === owner ? shot : null;
  }

  private keepImage(shot: Screenshot): void {
    this.images.set(shot.id, shot);
    while (this.images.size > MAX_IMAGES) {
      const oldest = this.images.keys().next().value;
      if (oldest === undefined) break;
      this.images.delete(oldest);
    }
  }

  close(hostId: number): boolean {
    const session = this.sessions.get(hostId);
    if (!session) return false;
    this.sessions.delete(hostId);
    session.closed = true;
    for (const resolve of session.pending.values()) {
      resolve({ t: "screenshot", id: 0, error: "The session closed" });
    }
    session.pending.clear();
    try {
      this.post(session, { t: "stop" });
    } catch {
      // Already gone.
    }
    setTimeout(() => void session.worker.terminate(), 500).unref?.();
    return true;
  }

  private async sweep(): Promise<void> {
    const now = Date.now();
    for (const [id, shot] of this.images) {
      if (now - shot.takenAt > IMAGE_TTL_MS) this.images.delete(id);
    }
    const minutes = Number(
      (await this.ctx.settings.get<number>("idleMinutes")) ?? 10,
    );
    const idleMs =
      (Number.isFinite(minutes) && minutes > 0 ? minutes : 10) * 60_000;
    for (const [hostId, session] of this.sessions) {
      if (now - session.lastUsed > idleMs) this.close(hostId);
    }
  }

  dispose(): void {
    clearInterval(this.sweeper);
    for (const hostId of [...this.sessions.keys()]) this.close(hostId);
    this.images.clear();
  }
}

/** The parts of sharp this plugin uses. Termix provides sharp. */
export interface SharpLike {
  resize(width: number, height: number): SharpLike;
  png(options?: { compressionLevel?: number }): SharpLike;
  jpeg(options?: { quality?: number }): SharpLike;
  toBuffer(): Promise<Buffer>;
}
