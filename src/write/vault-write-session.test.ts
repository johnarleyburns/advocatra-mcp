// SPDX-License-Identifier: AGPL-3.0-only
import {
  type EncryptedEnvelope,
  generateVaultMasterKeyMaterial,
} from "@advocatra/crypto";
import {
  decryptVaultSnapshot,
  emptyVaultRecords,
  encryptVaultSnapshot,
} from "@advocatra/vault";
import { describe, expect, it } from "vitest";
import type { WriteCloudClient } from "./vault-write-session.ts";
import { VaultWriteSession } from "./vault-write-session.ts";

const VAULT_ID = "vault-1";

class FakeWriteCloud implements WriteCloudClient {
  revision = 0;
  snapshot: EncryptedEnvelope | null = null;
  leaseFails = false;
  uploadFails = false;
  uploadedBaseRevisions: number[] = [];

  async acquireLease(_deviceId: string): Promise<unknown> {
    if (this.leaseFails) throw new Error("conflict");
    return { vaultId: VAULT_ID, deviceId: _deviceId };
  }

  async fetchSnapshot() {
    return { revision: this.revision, snapshot: this.snapshot };
  }

  async uploadSnapshot(
    _deviceId: string,
    baseRevision: number,
    snapshot: EncryptedEnvelope,
  ) {
    this.uploadedBaseRevisions.push(baseRevision);
    if (this.uploadFails) throw new Error("conflict");
    this.snapshot = snapshot;
    this.revision += 1;
    return this.revision;
  }
}

describe("VaultWriteSession.mutate", () => {
  it("starts from an empty vault and round-trips a mutation", async () => {
    const material = generateVaultMasterKeyMaterial();
    const cloud = new FakeWriteCloud();
    const session = new VaultWriteSession(cloud, material, VAULT_ID, "device-1");

    const result = await session.mutate((records) => ({
      ...records,
      tasks: [
        ...records.tasks,
        { id: "task-1", matterId: "m1", title: "Call client", status: "open" as const },
      ],
    }));

    expect(result.tasks).toHaveLength(1);
    expect(cloud.revision).toBe(1);
    expect(cloud.uploadedBaseRevisions).toEqual([0]);

    const stored = await decryptVaultSnapshot(
      cloud.snapshot as EncryptedEnvelope,
      material,
      VAULT_ID,
    );
    expect(stored).toEqual(result);
  });

  it("mutates on top of an existing snapshot, uploading against the real current revision", async () => {
    const material = generateVaultMasterKeyMaterial();
    const existing = {
      ...emptyVaultRecords(),
      tasks: [
        { id: "task-1", matterId: "m1", title: "First", status: "open" as const },
      ],
    };
    const cloud = new FakeWriteCloud();
    cloud.revision = 5;
    cloud.snapshot = await encryptVaultSnapshot(existing, material, VAULT_ID);

    const session = new VaultWriteSession(cloud, material, VAULT_ID, "device-1");
    const result = await session.mutate((records) => ({
      ...records,
      tasks: records.tasks.map((t) =>
        t.id === "task-1" ? { ...t, status: "done" as const } : t,
      ),
    }));

    expect(result.tasks[0]?.status).toBe("done");
    expect(cloud.uploadedBaseRevisions).toEqual([5]);
  });

  it("propagates a lease conflict without retrying or uploading", async () => {
    const material = generateVaultMasterKeyMaterial();
    const cloud = new FakeWriteCloud();
    cloud.leaseFails = true;
    const session = new VaultWriteSession(cloud, material, VAULT_ID, "device-1");

    await expect(session.mutate((r) => r)).rejects.toThrow("conflict");
    expect(cloud.uploadedBaseRevisions).toEqual([]);
  });

  it("propagates an upload conflict without silently merging", async () => {
    const material = generateVaultMasterKeyMaterial();
    const cloud = new FakeWriteCloud();
    cloud.uploadFails = true;
    const session = new VaultWriteSession(cloud, material, VAULT_ID, "device-1");

    await expect(session.mutate((r) => r)).rejects.toThrow("conflict");
  });
});
