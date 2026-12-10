import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDatabase } from "./db";
import { SessionStore } from "./sessions";
import { listSessionUsage, recordUsageEvent } from "./usage";

const originalHome = process.env.HOME;

describe("session persistence", () => {
  const tempRoot = path.join(process.cwd(), ".tmp-session-tests");
  let tempHome = "";
  let tempCwd = "";

  beforeEach(() => {
    fs.mkdirSync(tempRoot, { recursive: true });
    tempHome = fs.mkdtempSync(path.join(tempRoot, "grok-session-home-"));
    tempCwd = fs.mkdtempSync(path.join(tempRoot, "grok-session-cwd-"));
    process.env.HOME = tempHome;
    vi.spyOn(os, "homedir").mockReturnValue(tempHome);
    closeDatabase();
  });

  afterEach(() => {
    closeDatabase();
    vi.restoreAllMocks();
    process.env.HOME = originalHome;
    fs.rmSync(tempHome, { recursive: true, force: true });
    fs.rmSync(tempCwd, { recursive: true, force: true });
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it.each([
    { model: "MiniMax-M4", details: { cacheReadTokens: 600 }, expectedCost: 381 },
    { model: "MiniMax-M4", details: { cacheReadTokens: 1000 }, expectedCost: 81 },
    { model: "MiniMax-M4", details: undefined, expectedCost: 831 },
    { model: "MiniMax-M4", details: { cacheReadTokens: -1 }, expectedCost: 831 },
    { model: "MiniMax-M4", details: { cacheReadTokens: 1001 }, expectedCost: 831 },
    { model: "MiniMax-M4", details: { cacheReadTokens: 600, cacheWriteTokens: 401 }, expectedCost: 831 },
    { model: "MiniMax-M4", details: { cacheWriteTokens: 300 }, expectedCost: 831 },
    { model: "MiniMax-M2.7", details: { cacheReadTokens: 100, cacheWriteTokens: 300 }, expectedCost: 311 },
  ])("records $expectedCost microdollars for $model with cache usage $details", ({ model, details, expectedCost }) => {
    const session = new SessionStore(tempCwd).createSession(model, "agent", tempCwd);
    recordUsageEvent(session.id, "message", model, { inputTokens: 1000, outputTokens: 10, inputTokenDetails: details });
    expect(listSessionUsage(session.id)).toMatchObject([
      { model, inputTokens: 1000, outputTokens: 10, totalTokens: 1010, costMicros: expectedCost },
    ]);
  });

  it("stores and reloads the latest recap metadata with the session", () => {
    const store = new SessionStore(tempCwd);
    const session = store.createSession("grok-4.3", "agent", tempCwd);
    const updatedAt = new Date("2026-04-22T15:00:00.000Z");

    store.setRecap(session.id, {
      text: "Migrated billing sessions to the new schema. Next step is wiring the prompt banner.",
      model: "grok-4.20-non-reasoning",
      updatedAt,
    });

    expect(store.getRequiredSession(session.id).recap).toEqual({
      text: "Migrated billing sessions to the new schema. Next step is wiring the prompt banner.",
      model: "grok-4.20-non-reasoning",
      updatedAt,
    });
  });

  it("clears recap metadata when the recap is removed", () => {
    const store = new SessionStore(tempCwd);
    const session = store.createSession("grok-4.3", "agent", tempCwd);

    store.setRecap(session.id, {
      text: "Temporary recap",
      model: "grok-4.20-non-reasoning",
      updatedAt: new Date("2026-04-22T15:00:00.000Z"),
    });
    store.setRecap(session.id, null);

    expect(store.getRequiredSession(session.id).recap).toBeNull();
  });
});
