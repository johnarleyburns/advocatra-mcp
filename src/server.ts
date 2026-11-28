// SPDX-License-Identifier: AGPL-3.0-only
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { createTools } from "./tools.ts";
import type { createWriteTools } from "./write/write-tools.ts";

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

/**
 * Registers every tool: the 9 redacted read-only tools, plus the 3
 * narrow write tools (create_task, update_task_status,
 * add_activity_log_entry — see CLAUDE.md for the scope decision). This
 * file itself never imports anything write-capable; it only calls
 * methods on the objects passed in, which `index.ts` builds from
 * `src/write/`, the one directory `check-no-write-tools.mjs` allows to
 * import encrypt/lease/upload-capable symbols.
 */
export function buildServer(
  tools: ReturnType<typeof createTools>,
  writeTools: ReturnType<typeof createWriteTools>,
): McpServer {
  const server = new McpServer({ name: "advocatra-mcp", version: "0.0.0" });

  server.registerTool(
    "list_taxpayers",
    {
      description:
        "List all taxpayers (clients), redacted — no real names, SSNs, or addresses.",
      inputSchema: {
        includeSsn: z
          .boolean()
          .optional()
          .describe("Include last-4 SSN/EIN. Default false."),
      },
    },
    async (args) => jsonResult(await tools.list_taxpayers(args)),
  );

  server.registerTool(
    "get_taxpayer",
    {
      description: "Get one taxpayer by id, redacted.",
      inputSchema: { taxpayerId: z.string(), includeSsn: z.boolean().optional() },
    },
    async (args) => jsonResult(await tools.get_taxpayer(args)),
  );

  server.registerTool(
    "list_matters",
    {
      description:
        "List matters, optionally filtered by taxpayer, category, or status.",
      inputSchema: {
        taxpayerId: z.string().optional(),
        category: z.string().optional(),
        status: z.string().optional(),
      },
    },
    async (args) => jsonResult(await tools.list_matters(args)),
  );

  server.registerTool(
    "list_tasks",
    {
      description: "List tasks, optionally filtered by matter or status.",
      inputSchema: { matterId: z.string().optional(), status: z.string().optional() },
    },
    async (args) => jsonResult(await tools.list_tasks(args)),
  );

  server.registerTool(
    "get_upcoming_deadlines",
    {
      description:
        "Upcoming and overdue deadlines across tasks and Tax Court petition dates.",
      inputSchema: { withinDays: z.number().int().positive().optional() },
    },
    async (args) => jsonResult(await tools.get_upcoming_deadlines(args)),
  );

  server.registerTool(
    "list_correspondence",
    {
      description: "List correspondence for a matter, redacted.",
      inputSchema: { matterId: z.string() },
    },
    async (args) => jsonResult(await tools.list_correspondence(args)),
  );

  server.registerTool(
    "list_documents",
    {
      description:
        "List document metadata for a matter (never the document bytes/content).",
      inputSchema: { matterId: z.string() },
    },
    async (args) => jsonResult(await tools.list_documents(args)),
  );

  server.registerTool(
    "list_activity",
    {
      description: "List the activity log for a matter, redacted.",
      inputSchema: { matterId: z.string() },
    },
    async (args) => jsonResult(await tools.list_activity(args)),
  );

  server.registerTool(
    "search",
    {
      description: "Search matter types and task titles for a query string.",
      inputSchema: { query: z.string().min(1) },
    },
    async (args) => jsonResult(await tools.search(args)),
  );

  server.registerTool(
    "create_task",
    {
      description: "Create a new task on a matter.",
      inputSchema: {
        matterId: z.string(),
        title: z.string().min(1),
        dueDate: z.iso.date().optional(),
        assignedTo: z.string().optional(),
        reminderDate: z.iso.date().optional(),
      },
    },
    async (args) => jsonResult(await writeTools.create_task(args)),
  );

  server.registerTool(
    "update_task_status",
    {
      description: "Mark a task open or done.",
      inputSchema: { taskId: z.string(), status: z.enum(["open", "done"]) },
    },
    async (args) => jsonResult(await writeTools.update_task_status(args)),
  );

  server.registerTool(
    "add_activity_log_entry",
    {
      description:
        "Append an activity-log entry to a matter (e.g. a call or filing you just made).",
      inputSchema: {
        matterId: z.string(),
        type: z.string().min(1),
        description: z.string().min(1),
        actor: z.string().optional(),
      },
    },
    async (args) => jsonResult(await writeTools.add_activity_log_entry(args)),
  );

  return server;
}
