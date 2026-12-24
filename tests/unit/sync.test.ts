import { describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/lib/demo/seed";
import { workspaceSchema } from "@/lib/schemas";
import { changesSchema, diffWorkspace, hasChanges, mergeIntoAccount, withFreshIds } from "@/lib/sync";
import type { Workspace } from "@/lib/types";

const newId = () => crypto.randomUUID();
const ws: Workspace = { ...withFreshIds(createDemoWorkspace("2026-06-18"), newId), kind: "personal" };
const empty = createEmptyWorkspace("USD");

describe("diffWorkspace", () => {
  it("finds nothing between equal copies", () => {
    expect(hasChanges(diffWorkspace(ws, structuredClone(ws)))).toBe(false);
  });

  it("sends only what was added, edited or removed", () => {
    const [a, b, ...rest] = ws.transactions;
    const added = { ...a, id: newId() };
    const d = diffWorkspace(ws, { ...ws, transactions: [{ ...b, amount: b.amount + 1 }, ...rest, added] });
    expect(d.deletes.transactions).toEqual([a.id]);
    expect(d.upserts.transactions.map((t) => t.id).sort()).toEqual([b.id, added.id].sort());
    expect(d.settings).toBeNull();
    expect(d.upserts.budgets).toEqual([]);
  });

  it("produces a request the server accepts", () => {
    expect(changesSchema.safeParse(diffWorkspace(empty, ws)).success).toBe(true);
  });

  it("rejects ids that are not UUIDs", () => {
    const d = diffWorkspace(empty, { ...ws, transactions: [{ ...ws.transactions[0], id: "1; drop table" }] });
    expect(changesSchema.safeParse(d).success).toBe(false);
  });
});

describe("mergeIntoAccount", () => {
  it("moves local data into a new account unchanged", () => {
    expect(mergeIntoAccount(empty, true, ws)).toEqual(ws);
  });

  it("keeps the account's settings and budgets, and adds local entries once", () => {
    const local: Workspace = { ...ws, budgets: ws.budgets.map((b) => ({ ...b, id: newId(), amount: 1 })), settings: { ...ws.settings, displayName: "Local" } };
    const merged = mergeIntoAccount(ws, false, local);
    expect(merged.settings).toEqual(ws.settings);
    expect(merged.budgets).toEqual(ws.budgets);
    expect(merged.transactions).toHaveLength(ws.transactions.length);
  });
});

it("restores a backup with new ids and intact receipt links", () => {
  const receipt = { id: newId(), fileName: "a.jpg", thumbnail: null, storagePath: "someone/else", extraction: "ocr" as const, createdAt: "2026-01-01T00:00:00.000Z" };
  const source: Workspace = { ...ws, receipts: [receipt], transactions: [{ ...ws.transactions[0], receiptId: receipt.id }] };
  const copy = withFreshIds(source, newId);
  expect(copy.receipts[0].id).not.toBe(receipt.id);
  expect(copy.receipts[0].storagePath).toBeNull();
  expect(copy.transactions[0].receiptId).toBe(copy.receipts[0].id);
  expect(workspaceSchema.safeParse(copy).success).toBe(true);
});
