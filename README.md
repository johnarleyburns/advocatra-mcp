<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# Advocatra MCP

A local MCP server for [Advocatra](https://github.com/johnarleyburns/advocatra),
so Claude/opencode running on your own machine can answer questions about
clients, matters, tasks and deadlines — without ever sending real names,
SSNs/EINs, addresses, phone numbers or emails to the model — and now log a
small set of case-management actions directly: creating a task, marking one
done, and adding an activity-log entry. Everything else (taxpayers,
matters, correspondence, documents) stays read-only; see
[`CLAUDE.md`](CLAUDE.md) for why that line was drawn there specifically.

## Architecture in one sentence

This server runs **locally, next to your own Claude/opencode**, logs into
your Advocatra tenant the same way a browser would, downloads the
encrypted snapshot, and decrypts it **in this process, on your machine**.
The cloud never holds a decryption key and never sees plaintext — this
server doesn't change that, it just adds one more local, decrypting client
to the list (alongside the native apps and the web browser).

## Status

Working end-to-end against a vault built with `@advocatra/vault`'s
`createVault`, with 9 read-only tools (`list_taxpayers`, `get_taxpayer`,
`list_matters`, `list_tasks`, `get_upcoming_deadlines`,
`list_correspondence`, `list_documents`, `list_activity`, `search`), all
PII-redacted per the policy in [`CLAUDE.md`](CLAUDE.md), plus 3 write
tools (`create_task`, `update_task_status`, `add_activity_log_entry`)
that acquire the single-editing lease and upload a new encrypted
snapshot the same way a native app would — never taxpayers, matters,
correspondence, or documents, and never a tool that requires real PII as
input. See [`CLAUDE.md`](CLAUDE.md) for the scope decision.

Unlocks with your real vault passphrase or recovery code, the same way a
browser or native app would — never a raw key file. See `CLAUDE.md`'s
"Status" section for the exact sequence.

## Setup

```sh
git clone --recurse-submodules https://github.com/johnarleyburns/advocatra-mcp.git
cd advocatra-mcp
pnpm install
```

Configure via environment variables (set these in your MCP host's config,
e.g. Claude Desktop's `mcpServers` entry — never in a committed file):

| Variable                                 | Purpose                                                     |
| ---------------------------------------- | ----------------------------------------------------------- |
| `ADVOCATRA_TENANT_HOST`                  | e.g. `janedoe.advocatra.com`                                |
| `ADVOCATRA_EMAIL` / `ADVOCATRA_PASSWORD` | your Advocatra login                                        |
| `ADVOCATRA_TOTP_CODE`                    | if your account has 2FA enabled                             |
| `ADVOCATRA_VAULT_ID`                     | your tenant id                                              |
| `ADVOCATRA_VAULT_PASSPHRASE`             | your vault passphrase (set this or the recovery code below) |
| `ADVOCATRA_VAULT_RECOVERY_CODE`          | your vault recovery code, if you'd rather use that instead  |

```sh
pnpm start
```

## Local development

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm check:no-write-tools   # fails if a file outside src/write/ imports a write/encrypt/upload-capable function
```
