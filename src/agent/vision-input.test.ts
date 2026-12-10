import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Agent } from "./agent";
import { buildVisionUserMessages } from "./vision-input";

vi.mock("../storage/index", () => ({}));

describe("buildVisionUserMessages", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "grok-vision-"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("rejects images for a text-only MiniMax model without adding a turn to history", async () => {
    const imagePath = path.join(tempDir, "screenshot.png");
    fs.writeFileSync(imagePath, Buffer.from([137, 80, 78, 71]));
    const agent = new Agent("test-key", "https://api.minimax.io/v1", "MiniMax-M2.7", undefined, {
      persistSession: false,
      provider: "minimax",
    });
    const before = agent.getContextStats(100_000);
    const events = [];
    for await (const event of agent.processMessage(`Read ${imagePath}`)) events.push(event);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "error", content: expect.stringContaining("does not support image input") }),
    );
    expect(agent.getContextStats(100_000)).toEqual(before);
  });

  it("builds a multimodal user message when the prompt contains a local image path", async () => {
    const imagePath = path.join(tempDir, "screen.png");
    fs.writeFileSync(imagePath, Buffer.from([1, 2, 3, 4]));

    const messages = await buildVisionUserMessages(`Validate the image at ${imagePath}`, tempDir);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.role).toBe("user");
    expect(Array.isArray(messages[0]?.content)).toBe(true);

    const content = messages[0]?.content as Array<Record<string, unknown>>;
    expect(content[0]).toMatchObject({
      type: "file",
      mediaType: "image/png",
    });
    expect(content[0]?.data).toBeInstanceOf(Uint8Array);
    expect(content[1]).toMatchObject({
      type: "text",
      text: `Validate the image at ${imagePath}`,
    });
  });

  it("recognizes shell-escaped screenshot paths", async () => {
    const imageName = "Screenshot 2026-05-06 at 10.02.18.png";
    const imagePath = path.join(tempDir, imageName);
    fs.writeFileSync(imagePath, Buffer.from([1, 2, 3, 4]));
    const escapedPath = path.join(tempDir, "Screenshot\\ 2026-05-06\\ at\\ 10.02.18.png");

    const messages = await buildVisionUserMessages(`${escapedPath}\nExplain this image`, tempDir);

    const content = messages[0]?.content as Array<Record<string, unknown>>;
    expect(content[0]).toMatchObject({
      type: "file",
      mediaType: "image/png",
    });
    expect(content[0]?.data).toBeInstanceOf(Uint8Array);
    expect(content[1]).toMatchObject({
      type: "text",
      text: `${escapedPath}\nExplain this image`,
    });
  });
});
