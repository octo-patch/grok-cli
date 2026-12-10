import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("os");
  vi.resetModules();
  vi.unstubAllEnvs();
});

it.each([
  "xai",
  "minimax",
] as const)("keeps a saved %s key bound to its provider across keyless switches", async (provider) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "grok-provider-key-"));
  try {
    vi.stubEnv("MINIMAX_API_KEY", "");
    vi.stubEnv("GROK_API_KEY", "");
    vi.resetModules();
    vi.doMock("os", async () => ({ ...(await vi.importActual<typeof os>("os")), homedir: () => home }));
    const { getApiKey, saveUserSettings } = await import("./settings");
    const dir = path.join(home, ".grok");
    fs.mkdirSync(dir);
    const legacy = provider === "xai" ? {} : { provider };
    fs.writeFileSync(path.join(dir, "user-settings.json"), JSON.stringify({ ...legacy, apiKey: "old-key" }));
    const other = provider === "xai" ? "minimax" : "xai";
    saveUserSettings({ provider: other });
    expect(getApiKey(other)).toBeUndefined();
    expect(getApiKey(provider)).toBe("old-key");
    saveUserSettings({ provider: other, apiKey: "replacement" });
    expect(getApiKey(other)).toBe("replacement");
    expect(getApiKey(provider)).toBeUndefined();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
