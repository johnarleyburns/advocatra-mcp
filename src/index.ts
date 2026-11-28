// SPDX-License-Identifier: AGPL-3.0-only
import { homedir } from "node:os";
import { join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.ts";
import { FileLabelMapStore } from "./label-map.ts";
import { buildServer } from "./server.ts";
import { createTools } from "./tools.ts";
import { unlockMasterKey } from "./unlock.ts";
import { VaultSession } from "./vault-session.ts";
import { CloudWriteClient } from "./write/cloud-write-client.ts";
import { deviceId } from "./write/device-id.ts";
import { VaultWriteSession } from "./write/vault-write-session.ts";
import { createWriteTools } from "./write/write-tools.ts";

async function main(): Promise<void> {
  const config = loadConfig();
  // A CloudWriteClient is a strict superset of CloudClient (same
  // login/session behaviour, plus acquireLease/uploadSnapshot), so it's
  // used everywhere a CloudClient would have been, read paths included.
  const cloud = new CloudWriteClient(config);
  const masterKeyMaterial = await unlockMasterKey(cloud, config);
  const session = new VaultSession(cloud, masterKeyMaterial, config.vaultId);
  const labelStore = new FileLabelMapStore(
    join(homedir(), ".advocatra-mcp", config.tenantHost, "labels.json"),
  );
  const thisDeviceId = deviceId(
    join(homedir(), ".advocatra-mcp", config.tenantHost, "device-id.txt"),
  );
  const writeSession = new VaultWriteSession(
    cloud,
    masterKeyMaterial,
    config.vaultId,
    thisDeviceId,
  );
  const tools = createTools(session, labelStore);
  const writeTools = createWriteTools(writeSession);
  const server = buildServer(tools, writeTools);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("advocatra-mcp failed to start:", error);
  process.exit(1);
});
