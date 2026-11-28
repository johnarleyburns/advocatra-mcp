// SPDX-License-Identifier: AGPL-3.0-only

import { generateVaultMasterKeyMaterial } from "@advocatra/crypto";
import { emptyVaultRecords, encryptVaultSnapshot } from "@advocatra/vault";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudWriteClient, VaultWriteConflictError } from "./cloud-write-client.ts";

const CONFIG = { tenantHost: "test.example.com", email: "a@b.com", password: "pw" };

function jsonResponse(status: number, body: unknown, withCookie = false) {
  return new Response(JSON.stringify(body), {
    status,
    headers: withCookie ? { "set-cookie": "session=abc; Path=/" } : {},
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CloudWriteClient.acquireLease", () => {
  it("logs in once, then posts the device id and returns the parsed lease", async () => {
    const lease = {
      vaultId: "vault-1",
      deviceId: "device-1",
      acquiredAt: "2027-01-01T00:00:00Z",
      expiresAt: "2027-01-01T00:05:00Z",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {}, true))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, lease }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CloudWriteClient(CONFIG);
    const result = await client.acquireLease("device-1");

    expect(result).toEqual(lease);
    const leaseCall = fetchMock.mock.calls[1] as [string, { body: string }];
    expect(leaseCall[0]).toBe("https://test.example.com/vault/lease");
    expect(JSON.parse(leaseCall[1].body)).toEqual({ deviceId: "device-1" });
  });

  it("throws VaultWriteConflictError, not a generic error, on 409", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {}, true))
      .mockResolvedValueOnce(jsonResponse(409, { ok: false, error: "leased" }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CloudWriteClient(CONFIG);
    await expect(client.acquireLease("device-1")).rejects.toBeInstanceOf(
      VaultWriteConflictError,
    );
  });
});

describe("CloudWriteClient.uploadSnapshot", () => {
  it("posts deviceId/baseRevision/snapshot and returns the new revision", async () => {
    const envelope = await encryptVaultSnapshot(
      emptyVaultRecords(),
      generateVaultMasterKeyMaterial(),
      "vault-1",
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {}, true))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true, revision: 2 }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CloudWriteClient(CONFIG);
    const revision = await client.uploadSnapshot("device-1", 1, envelope);

    expect(revision).toBe(2);
    const uploadCall = fetchMock.mock.calls[1] as [string, { body: string }];
    expect(uploadCall[0]).toBe("https://test.example.com/vault/snapshot");
    expect(JSON.parse(uploadCall[1].body)).toEqual({
      deviceId: "device-1",
      baseRevision: 1,
      snapshot: envelope,
    });
  });

  it("throws VaultWriteConflictError on a stale-revision 409", async () => {
    const envelope = await encryptVaultSnapshot(
      emptyVaultRecords(),
      generateVaultMasterKeyMaterial(),
      "vault-1",
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, {}, true))
      .mockResolvedValueOnce(jsonResponse(409, { ok: false, error: "stale" }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new CloudWriteClient(CONFIG);
    await expect(client.uploadSnapshot("device-1", 1, envelope)).rejects.toBeInstanceOf(
      VaultWriteConflictError,
    );
  });
});
