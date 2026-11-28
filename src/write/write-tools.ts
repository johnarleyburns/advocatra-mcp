// SPDX-License-Identifier: AGPL-3.0-only
//
// The only three write tools this server has: create_task,
// update_task_status, add_activity_log_entry. Deliberately narrow — see
// CLAUDE.md for the scope decision and why taxpayers/matters/
// correspondence/documents stay read-only. Unlike every read tool, these
// don't run their free-text inputs (title, description) through
// scrub.ts/redact.ts: that machinery protects what's shown back to the
// LLM from real stored data, not what the operator/LLM is already
// composing together live in the conversation as a write's input — the
// same trust tier as typing into the web app's own textarea.

import { ActivityLogEntrySchema, createId, TaskSchema } from "@advocatra/case";
import type { VaultRecords } from "@advocatra/vault";

export interface Mutator {
  mutate(mutator: (records: VaultRecords) => VaultRecords): Promise<VaultRecords>;
}

export function createWriteTools(writeSession: Mutator) {
  return {
    async create_task(args: {
      matterId: string;
      title: string;
      dueDate?: string | undefined;
      assignedTo?: string | undefined;
      reminderDate?: string | undefined;
    }) {
      const id = createId();
      const task = TaskSchema.parse({ ...args, id, status: "open" });
      await writeSession.mutate((records) => ({
        ...records,
        tasks: [...records.tasks, task],
      }));
      return { id };
    },

    async update_task_status(args: { taskId: string; status: "open" | "done" }) {
      await writeSession.mutate((records) => {
        const index = records.tasks.findIndex((t) => t.id === args.taskId);
        if (index === -1) throw new Error(`task not found: ${args.taskId}`);
        const tasks = [...records.tasks];
        tasks[index] = TaskSchema.parse({ ...tasks[index], status: args.status });
        return { ...records, tasks };
      });
      return { ok: true };
    },

    async add_activity_log_entry(args: {
      matterId: string;
      type: string;
      description: string;
      actor?: string | undefined;
    }) {
      const entry = ActivityLogEntrySchema.parse({
        id: createId(),
        matterId: args.matterId,
        timestamp: new Date().toISOString(),
        actor: args.actor ?? "mcp",
        type: args.type,
        description: args.description,
      });
      await writeSession.mutate((records) => ({
        ...records,
        activity: [...records.activity, entry],
      }));
      return { id: entry.id };
    },
  };
}
