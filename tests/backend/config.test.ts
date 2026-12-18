import { describe, expect, it } from "vitest";
import { engineConfig, readHostConfig } from "../../src/backend/sessions";

describe("host config", () => {
  it("reads defaults", () => {
    const config = readHostConfig({ enabled: true, credentialId: 3 });
    expect(config).toMatchObject({
      enabled: true,
      protocol: "rdp",
      port: 3389,
      credentialId: 3,
      security: "nla",
      ignoreCert: false,
      keyboardLayout: "de-de-qwertz",
    });
    expect(readHostConfig({ protocol: "vnc" }).port).toBe(5900);
    expect(readHostConfig({ credentialId: "x" }).credentialId).toBeNull();
  });

  it("builds RDP parameters by guacd's names", () => {
    const config = readHostConfig({
      enabled: true,
      domain: "PC",
      ignoreCert: true,
    });
    const engine = engineConfig(config, "100.1.2.3", {
      username: "u",
      password: "p",
    });
    expect(engine.protocol).toBe("rdp");
    expect(engine.settings).toMatchObject({
      hostname: "100.1.2.3",
      port: "3389",
      username: "u",
      password: "p",
      domain: "PC",
      security: "nla",
      "ignore-cert": "true",
      "server-layout": "de-de-qwertz",
    });
  });
});
