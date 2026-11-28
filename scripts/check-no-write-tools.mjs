#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Mechanically enforces this repo's safety rule: read-only everywhere
// except a small, explicit write surface. Scans src/**/*.ts (excluding
// tests) for imports from @advocatra/crypto, @advocatra/vault or
// @advocatra/sync and fails if anything outside an allowlist is
// imported. There are two allowlists, chosen by path: files under
// src/write/ (the only place a vault mutation may happen — see
// CLAUDE.md) may import a wider set, including encryptVaultSnapshot and
// the lease schema; every other file — tools.ts and server.ts included —
// is held to the original, strictly read-only list. Adding a new import
// anywhere, or widening either list, must be a deliberate, reviewed
// change, not an accident.
//
// Handles both `import type { X } from "pkg"` (whole-statement type-only)
// and `import { type X } from "pkg"` (per-name modifier) — allowlist
// membership is checked against the bare name either way, since whether a
// symbol is imported as a type or a value doesn't change whether it's
// safe to expose.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const STRICT_ALLOWED = {
  "@advocatra/crypto": new Set([
    "base64ToBytes",
    "EncryptedEnvelopeSchema",
    "EncryptedEnvelope",
  ]),
  "@advocatra/vault": new Set([
    "decryptVaultSnapshot",
    "decryptDocumentObject",
    "emptyVaultRecords",
    "VaultRecords",
    // Widened deliberately: unlocking (unwrapping) an existing manifest's
    // key envelope with a passphrase/recovery code the operator already
    // holds is a read, the same trust tier as decryptVaultSnapshot above —
    // it never creates a vault or wraps/re-wraps a key. createVault itself
    // stays off this list; this server never creates a vault.
    "VaultManifest",
    "VaultManifestSchema",
    "unlockVaultWithPassphrase",
    "unlockVaultWithRecoveryCode",
    "VaultUnlockError",
  ]),
  "@advocatra/sync": new Set([]),
};

// Only src/write/ may import these: the primitives behind
// create_task/update_task_status/add_activity_log_entry's mutate→
// encrypt→upload path. Nothing here creates a vault, touches a
// taxpayer/matter/correspondence/document write, or bypasses the
// lease/revision checks — see CLAUDE.md's scope decision.
const WRITE_ALLOWED = {
  "@advocatra/crypto": STRICT_ALLOWED["@advocatra/crypto"],
  "@advocatra/vault": new Set([
    ...STRICT_ALLOWED["@advocatra/vault"],
    "encryptVaultSnapshot",
    "VaultRecordsSchema",
  ]),
  "@advocatra/sync": new Set(["EditingLeaseSchema", "EditingLease"]),
};

function allowlistFor(file) {
  return file.startsWith("src/write/") ? WRITE_ALLOWED : STRICT_ALLOWED;
}

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "src"],
  {
    encoding: "utf8",
  },
)
  .split("\0")
  .filter(Boolean)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

const violations = [];

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const allowlist = allowlistFor(file);
  const importRegex =
    /import\s+(type\s+)?\{([^}]*)\}\s+from\s+["'](@advocatra\/(?:crypto|vault|sync))["']/g;
  for (const match of text.matchAll(importRegex)) {
    const names = match[2];
    const pkg = match[3];
    const allowed = allowlist[pkg] ?? new Set();
    for (const rawName of names
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean)) {
      const name = rawName.replace(/^type\s+/, "");
      if (!allowed.has(name)) {
        violations.push(`${file}: imports "${name}" from ${pkg}, not on the allowlist`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error("Read-only boundary violated:");
  for (const violation of violations) console.error(`  ${violation}`);
  process.exit(1);
}

console.log(`check-no-write-tools: ${files.length} src file(s) clean.`);
