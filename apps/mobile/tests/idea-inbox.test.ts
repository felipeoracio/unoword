import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Repository } from "../src/core/repository";
import { inboxFor } from "../src/core/idea-inbox";
test("offline thoughts survive restart, replays preserve IDs and reject account swaps", async () => {
  const data = new Map(),
    ids = new Set();
  let mode = "drop";
  const repo = () =>
    new Repository(
      "owner",
      {
        get: async (k) => data.get(k),
        set: async (k, v) => {
          data.set(k, v);
        },
        remove: async (k) => {
          data.delete(k);
        },
      },
      async (method, path, payload: any) => {
        assert.equal(method, "POST");
        assert.equal(path, "/workspace/ideas/batch");
        assert.equal(payload.expected_user_id, "owner");
        ids.add(payload.cards[0].id);
        if (mode === "drop") throw Error("lost");
        return { user_id: mode, count: 1 } as any;
      },
      randomUUID,
    );
  const box = inboxFor(repo());
  await Promise.all([box.run(false, "First"), box.run(false, "Second")]);
  assert.equal(ids.size, 0);
  const next = inboxFor(repo());
  await next.run(true);
  assert.equal(next.snapshot().pending.length, 2);
  mode = "other";
  await next.run(true);
  assert.equal(next.snapshot().confirmed, 0);
  mode = "owner";
  await next.run(true);
  assert.equal(next.snapshot().confirmed, 2);
  assert.equal(ids.size, 2);
  assert.equal(next.snapshot().pending.length, 0);
});
