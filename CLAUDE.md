<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# CLAUDE.md — Advocatra MCP (`johnarleyburns/advocatra-mcp`)

A local MCP server so Claude/opencode, running on the owner's own machine,
can answer questions about Advocatra clients, matters, tasks and
deadlines — and now perform a small, explicit set of write actions. Two
non-negotiable rules, by explicit owner requirement, both enforced
mechanically, not just documented:

1. **Write capability is deliberately narrow and file-scoped.** Only
   `src/write/**` may create or mutate vault data, and only via
   `create_task`, `update_task_status`, and `add_activity_log_entry` —
   never taxpayers, matters, correspondence, or documents. Every other
   file stays strictly read-only. This was a considered scope decision,
   not a first cut: a `create_taxpayer` tool was explicitly ruled out
   because it would be the one tool structurally requiring real PII (a
   required `name` field) as tool-call _input_, a fundamentally different
   exposure than every read tool's redacted-_output_ model. Widening this
   list is a decision for the owner to make again explicitly, not a
   natural next PR.
2. **No real PII reaches the LLM from a read.** Names, SSNs/EINs (beyond
   last-4), addresses, phones and emails are redacted or omitted before
   any read tool returns a value; free-text fields get a best-effort
   local regex scrub. This does **not** apply to the write tools' own
   inputs (a task title, an activity description) — that text is the
   operator/LLM composing something new together live in the
   conversation, the same trust tier as typing into the web app's own
   textarea, not a stored real record being shown back. Don't "fix" this
   by routing write-tool input through `scrub.ts`; that would scrub text
   the operator is actively writing, which is a UX bug, not a safety
   feature.

## Source of truth

1. This file.
2. `vendor/advocatra/docs/architecture/TECHNICAL-DESIGN.md` (the submodule)
   — the canonical case/billing schema and encryption model this server
   consumes. Never invent a field or redaction rule not derived from the
   real schema there.
3. The GitHub issue being worked.

## Architecture

- **This server is a local decrypting client — the same trust tier as a
  native app or a browser tab, not a cloud service.** It logs into the
  tenant's Vault DO exactly like a browser would (`cloud-client.ts`),
  downloads the encrypted snapshot (`GET /vault/snapshot` — the only
  network call this server ever makes besides login), and decrypts it in
  this process (`vault-session.ts`), using `@advocatra/vault`'s
  `decryptVaultSnapshot`. The cloud never holds a key; this server doesn't
  change that.
- **Dependency wiring**: `vendor/advocatra` is a **git submodule** pinned
  to a commit of the `advocatra` repo (its `packages/*` aren't published
  to a registry yet). `pnpm-workspace.yaml` lists
  `vendor/advocatra/packages/*` as ordinary workspace members, so
  `@advocatra/case`/`billing`/`crypto`/`vault` resolve via the normal
  `workspace:*` protocol — verified to actually work, not assumed.
- **`src/write/`** holds the entire write path: `cloud-write-client.ts`
  (`CloudWriteClient extends CloudClient`, adding `acquireLease`/
  `uploadSnapshot` against the same `POST /vault/lease`/`POST
  /vault/snapshot` routes the iOS/Android native clients use),
  `vault-write-session.ts` (`VaultWriteSession.mutate()`: acquire lease →
  fetch+decrypt the true current snapshot → apply the mutation → validate
  via `VaultRecordsSchema` → `encryptVaultSnapshot` → upload against the
  revision just read), `device-id.ts` (a local, non-secret id persisted
  at `~/.advocatra-mcp/<tenant>/device-id.txt`, same role as the native
  clients' own device ids), and `write-tools.ts` (the 3 tool
  implementations). A conflict — another device holding the lease, or a
  stale revision — throws `VaultWriteConflictError` and is never silently
  retried or merged, per `TECHNICAL-DESIGN.md` §7.
- **Redaction** (`redact.ts`, `scrub.ts`, `label-map.ts`) is the _only_
  place real field values are read. Every tool in `tools.ts` must return
  redacted objects, never a raw record from `@advocatra/case`/`billing`.
  - Name → a stable "Client N" label, assigned once per taxpayerId and
    persisted **locally only** (`~/.advocatra-mcp/<tenant>/labels.json`,
    gitignored, never transmitted) — so a label means the same person
    across restarts.
  - SSN/EIN → omitted by default; last-4 only (type-aware format) when a
    tool call explicitly passes `includeSsn: true`.
  - Address, phone, email → omitted entirely, never partially redacted.
  - Free-text fields (`Matter.notes`, `Correspondence.summary`,
    `ActivityLogEntry.description`/`.actor`, `Task.title`) → passed
    through `scrubFreeText`, which replaces SSN/EIN/phone/email-_shaped_
    substrings. **This does not catch a plain name or address written in
    prose** — an explicitly accepted gap (owner's call), not a bug. Don't
    "fix" this by trying to catch names; that was deliberately rejected in
    favor of a smaller, auditable regex surface.

## Hard limits for agents

1. **Never add a tool, or an import, that writes, uploads, encrypts, wraps
   a key, or acquires the editing lease outside `src/write/`.**
   Mechanically enforced by `scripts/check-no-write-tools.mjs`
   (CI-gated), which now applies two allowlists chosen by path: a wider
   one for `src/write/**`, and the original strict one for every other
   file. Widening either allowlist, or adding a new write tool beyond the
   three that exist, must say so explicitly in the PR description, not
   slip in quietly — and adding any tool that touches taxpayers, matters,
   correspondence or documents needs an explicit owner decision first
   (see the PII-input reasoning above), not just a passing guard script.
2. **Never bypass `redact.ts` in a tool handler.** If a new tool needs a
   new field, add a redaction rule for it in `redact.ts` first, with a
   test proving the real value doesn't leak, the same way every existing
   field was done.
3. Never commit the vault master key file, a session token, real
   credentials, or any real taxpayer/client data. Synthetic fixtures only.
4. Never guess a missing decision; stop and ask, or record it here.
5. Never invent `advocatra` behaviour: schema/endpoint changes come from
   that repo; this one only consumes them via the submodule.
6. One task, one small branch, one PR, squash merge. Never push to `main`.

## Commands

| Command                     | Purpose                                                             |
| --------------------------- | ------------------------------------------------------------------- |
| `pnpm install`              | install, including the submodule's workspace packages               |
| `pnpm typecheck`            | `tsc --noEmit`                                                      |
| `pnpm lint`                 | Biome check                                                         |
| `pnpm test`                 | Vitest unit tests                                                   |
| `pnpm check:spdx`           | every tracked source file has an SPDX header                        |
| `pnpm check:licenses`       | dependency license scan                                             |
| `pnpm check:no-write-tools` | fails if a file outside `src/write/` imports a write-capable export |
| `pnpm start`                | run the server (stdio transport) against real config                |

## Definition of done (every PR)

- A test failed first and passes now; typecheck, lint, tests, and both
  guard scripts are green.
- If a new tool was added: it has a redaction test proving no raw PII
  field reaches its JSON output.

## Status

Working end-to-end: login → `GET /vault/manifest` → unlock (passphrase or
recovery code, via `unlock.ts`'s `unlockMasterKey`) → `GET /vault/snapshot`
→ local decrypt → 9 redacted read-only tools, verified against a real
`createVault`-built vault in tests (not just mocked). `check:no-write-tools`
verified to actually catch a planted violation before being trusted.

The previously-missing server endpoint now exists (`advocatra`'s
`GET`/`PUT /vault/manifest`, ported from Saldima's `/app/vault/keys`), so
this server does a real passphrase/recovery-code unlock like any other
client — `config.ts` no longer accepts a raw master key from a local
file. `check-no-write-tools.mjs`'s allowlist was widened to admit
`VaultManifestSchema`/`unlockVaultWithPassphrase`/`unlockVaultWithRecoveryCode`
(unwrapping an existing envelope the operator already holds a secret
for — the same trust tier as `decryptVaultSnapshot`, already allowed);
`createVault` itself stays off the list, since this server never creates
a vault.

Write capability now exists, by explicit owner request, scoped to the
narrowest option offered: `create_task`, `update_task_status`, and
`add_activity_log_entry` — 12 tools total now. Implemented as a
file-scoped exception to the read-only rule rather than a weakened one:
`src/write/` (`cloud-write-client.ts`'s `CloudWriteClient extends
CloudClient`, `vault-write-session.ts`'s `VaultWriteSession.mutate()`,
`device-id.ts`, `write-tools.ts`) is the only place
`check-no-write-tools.mjs` permits an encrypt/lease/upload-capable
import; every other file, `tools.ts` and `server.ts` included, is still
held to the exact original strict allowlist. `mutate()` always
re-fetches and re-decrypts the true current snapshot immediately before
uploading (never trusts `VaultSession`'s read-side cache), and surfaces a
lease or revision conflict as `VaultWriteConflictError` — never retried
or silently merged, same discipline as the iOS/Android native clients'
own `acquireLease`/`uploadSnapshot`. Verified against both a fake cloud
seam (conflict paths) and a real `createVault`-built vault (round-trip
through real encrypt/decrypt), and `check:no-write-tools`'s two-tier
allowlist was verified the same way as before: by planting a violation
_outside_ `src/write/` and confirming it's still caught.

Explicitly out of scope, considered and deferred rather than
overlooked: `create_taxpayer`, `create_matter`, `create_correspondence`,
document upload, and any delete. In particular, `create_taxpayer` would
be the one tool structurally requiring real PII (a required `name`
field) as tool-call _input_ — a materially different exposure than
every read tool's redacted-_output_ model, and one the owner has not
signed off on. Widening scope needs that decision raised again
explicitly, not inferred from this PR.

Not yet done: attachment/document _content_ (only metadata is exposed —
decrypting and summarizing actual notice/pleading PDFs is separate,
larger, higher-risk work), and multi-tenant support (one server instance
assumes one tenant login).
