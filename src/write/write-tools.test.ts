// SPDX-License-Identifier: AGPL-3.0-only
import { emptyVaultRecords, type VaultRecords } from "@advocatra/vault";
import { describe, expect, it } from "vitest";
import type { Mutator } from "./write-tools.ts";
import { createWriteTools } from "./write-tools.ts";

class FakeMutator implements Mutator {
  records: VaultRecords = emptyVaultRecords();

  async mutate(
    mutator: (records: VaultRecords) => VaultRecords,
  ): Promise<VaultRecords> {
    this.records = mutator(this.records);
    return this.records;
  }
}

describe("createWriteTools", () => {
  it("create_task appends a task with the given fields and an open status", async () => {
    const session = new FakeMutator();
    const tools = createWriteTools(session);

    const { id } = await tools.create_task({ matterId: "m1", title: "Call client" });

    expect(session.records.tasks).toEqual([
      { id, matterId: "m1", title: "Call client", status: "open" },
    ]);
  });

  it("update_task_status flips an existing task's status", async () => {
    const session = new FakeMutator();
    const tools = createWriteTools(session);
    const { id } = await tools.create_task({ matterId: "m1", title: "Call client" });

    await tools.update_task_status({ taskId: id, status: "done" });

    expect(session.records.tasks[0]?.status).toBe("done");
  });

  it("update_task_status throws for an unknown task id", async () => {
    const session = new FakeMutator();
    const tools = createWriteTools(session);

    await expect(
      tools.update_task_status({ taskId: "missing", status: "done" }),
    ).rejects.toThrow("task not found");
  });

  it("add_activity_log_entry appends an entry defaulting actor to 'mcp'", async () => {
    const session = new FakeMutator();
    const tools = createWriteTools(session);

    const { id } = await tools.add_activity_log_entry({
      matterId: "m1",
      type: "call",
      description: "Called the client about the notice.",
    });

    expect(session.records.activity).toEqual([
      expect.objectContaining({
        id,
        matterId: "m1",
        actor: "mcp",
        type: "call",
        description: "Called the client about the notice.",
      }),
    ]);
  });
});
