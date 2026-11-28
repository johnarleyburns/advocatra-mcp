// SPDX-License-Identifier: AGPL-3.0-only
//
// The one place in this repo that uploads anything. Extends CloudClient
// to reuse its login/session plumbing rather than duplicating it — adds
// exactly the two calls a write needs: acquiring the single-editing
// lease, and uploading a new encrypted snapshot. Mirrors the iOS/Android
// native clients' own acquireLease/uploadSnapshot, and the server routes
// in advocatra's vault-do.ts (POST /vault/lease, POST /vault/snapshot).

import type { EncryptedEnvelope } from "@advocatra/crypto";
import { type EditingLease, EditingLeaseSchema } from "@advocatra/sync";
import { CloudClient } from "../cloud-client.ts";

/**
 * Either the lease was held by another device, or the snapshot upload was
 * based on a stale revision. Both are the server's reject-stale/
 * single-writer-lease design working as intended (TECHNICAL-DESIGN.md
 * §7) — never retried or merged automatically here. The caller should
 * surface this to the operator and let them retry.
 */
export class VaultWriteConflictError extends Error {}

export class CloudWriteClient extends CloudClient {
  async acquireLease(deviceId: string): Promise<EditingLease> {
    const response = await this.authedFetch("/vault/lease", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId }),
    });
    if (response.status === 409) {
      throw new VaultWriteConflictError(
        "another device is actively editing this vault right now",
      );
    }
    if (!response.ok) throw new Error(`POST /vault/lease failed: ${response.status}`);
    const body = (await response.json()) as { lease: unknown };
    return EditingLeaseSchema.parse(body.lease);
  }

  async uploadSnapshot(
    deviceId: string,
    baseRevision: number,
    snapshot: EncryptedEnvelope,
  ): Promise<number> {
    const response = await this.authedFetch("/vault/snapshot", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId, baseRevision, snapshot }),
    });
    if (response.status === 409) {
      throw new VaultWriteConflictError(
        "the vault changed since this write started reading it",
      );
    }
    if (!response.ok)
      throw new Error(`POST /vault/snapshot failed: ${response.status}`);
    const body = (await response.json()) as { revision: number };
    return body.revision;
  }
}
