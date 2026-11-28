// SPDX-License-Identifier: AGPL-3.0-only
//
// The only place this server mutates vault data. Always re-fetches and
// re-decrypts the latest snapshot immediately before mutating — never
// trusts VaultSession's read-side cache — because correctness here
// depends on uploading against the true current revision. After a
// successful mutate, VaultSession.records() naturally re-decrypts on its
// own next call, since its cache check compares revision numbers and this
// upload just changed one.

import type { EncryptedEnvelope } from "@advocatra/crypto";
import {
  decryptVaultSnapshot,
  emptyVaultRecords,
  encryptVaultSnapshot,
  type VaultRecords,
  VaultRecordsSchema,
} from "@advocatra/vault";

export interface WriteCloudClient {
  acquireLease(deviceId: string): Promise<unknown>;
  fetchSnapshot(): Promise<{ revision: number; snapshot: EncryptedEnvelope | null }>;
  uploadSnapshot(
    deviceId: string,
    baseRevision: number,
    snapshot: EncryptedEnvelope,
  ): Promise<number>;
}

export class VaultWriteSession {
  constructor(
    private readonly cloud: WriteCloudClient,
    private readonly masterKeyMaterial: Uint8Array,
    private readonly vaultId: string,
    private readonly deviceId: string,
  ) {}

  async mutate(
    mutator: (records: VaultRecords) => VaultRecords,
  ): Promise<VaultRecords> {
    await this.cloud.acquireLease(this.deviceId);
    const { revision, snapshot } = await this.cloud.fetchSnapshot();
    const current = snapshot
      ? await decryptVaultSnapshot(snapshot, this.masterKeyMaterial, this.vaultId)
      : emptyVaultRecords();
    const mutated = VaultRecordsSchema.parse(mutator(current));
    const envelope = await encryptVaultSnapshot(
      mutated,
      this.masterKeyMaterial,
      this.vaultId,
    );
    await this.cloud.uploadSnapshot(this.deviceId, revision, envelope);
    return mutated;
  }
}
