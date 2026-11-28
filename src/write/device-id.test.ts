// SPDX-License-Identifier: AGPL-3.0-only
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deviceId } from "./device-id.ts";

describe("deviceId", () => {
  it("is stable across calls for the same file", () => {
    const dir = mkdtempSync(join(tmpdir(), "advocatra-mcp-device-id-"));
    const file = join(dir, "device-id.txt");
    const first = deviceId(file);
    const second = deviceId(file);
    expect(second).toBe(first);
    expect(first.length).toBeGreaterThan(0);
  });

  it("differs between two different files", () => {
    const dirA = mkdtempSync(join(tmpdir(), "advocatra-mcp-device-id-a-"));
    const dirB = mkdtempSync(join(tmpdir(), "advocatra-mcp-device-id-b-"));
    const a = deviceId(join(dirA, "device-id.txt"));
    const b = deviceId(join(dirB, "device-id.txt"));
    expect(a).not.toBe(b);
  });
});
