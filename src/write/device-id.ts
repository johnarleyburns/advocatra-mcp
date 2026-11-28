// SPDX-License-Identifier: AGPL-3.0-only
//
// A random id generated once per local MCP install and reused across
// writes, so the server's single-editing-lease can tell "this process
// renewing its own lease" from "a different device" — same role as the
// iOS/Android clients' own device-id files. Not a secret.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function deviceId(filePath: string): string {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    const generated = crypto.randomUUID();
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, generated, { mode: 0o600 });
    return generated;
  }
}
