import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/lib/demo/seed";
import { workspaceSchema } from "@/lib/schemas";
import { changesSchema, diffWorkspace, withFreshIds } from "@/lib/sync";
import type { Workspace } from "@/lib/types";
import { createDatabase } from "../neon/database.mjs";

/** Runs the real migration in an in-process Postgres. See tests/neon/database.mjs. */
const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const TABLES = ["user_preferences", "merchant_rules", "receipts", "receipt_images", "transactions", "budgets", "subscriptions", "savings_goals", "scenarios", "insights"];

let db: PGlite;

/** Runs as a signed-in user (or a visitor), the way Neon's Data API does. */
async function as<T>(user: string | null, run: (tx: { query: PGlite["query"] }) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user ?? "anonymous" })]);
    await tx.exec(`set local role ${user ? "authenticated" : "anonymous"}`);
    return run(tx as unknown as { query: PGlite["query"] });
  }) as Promise<T>;
}
const save = (user: string | null, from: Workspace, to: Workspace) =>
  as(user, (tx) => tx.query("select public.apply_changes($1::jsonb)", [JSON.stringify(changesSchema.parse(diffWorkspace(from, to)))]));
const load = (user: string) =>
  as(user, async (tx) => (await tx.query<{ r: { isNew: boolean; workspace: unknown } }>("select public.load_workspace() as r")).rows[0].r);

const empty = createEmptyWorkspace("USD");
const full: Workspace = { ...withFreshIds(createDemoWorkspace("2026-06-18"), () => crypto.randomUUID()), kind: "personal" };
full.receipts = [{ id: crypto.randomUUID(), fileName: "lunch.jpg", thumbnail: null, storagePath: null, extraction: "ocr", createdAt: "2026-06-01T10:00:00.000Z" }];
full.transactions = full.transactions.map((t, i) =>
  i === 3 ? { ...t, receiptId: full.receipts[0].id, original: { amount: 5000, currency: "EUR", rate: 1.0825 }, tags: ["trip", "a \"quoted\" tag"] } : t,
);
full.merchantRules = { "corner shop": "Food and Dining" };
full.seenAlerts = ["b", "a"];
const sorted = <T extends { id: string }>(list: T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));

beforeAll(async () => {
  db = await createDatabase();
  for (const id of [ALICE, BOB]) await db.query('insert into neon_auth."user" (id) values ($1)', [id]);
}, 60_000);
afterAll(() => db.close());

describe("workspace sync", () => {
  it("reports a new account as empty", async () => {
    const r = await load(BOB);
    expect(r.isNew).toBe(true);
    expect(workspaceSchema.parse(r.workspace).transactions).toEqual([]);
  });

  it("returns exactly what was saved", async () => {
    await save(ALICE, empty, full);
    const r = await load(ALICE);
    const got = workspaceSchema.parse(r.workspace) as Workspace;
    expect(r.isNew).toBe(false);
    expect(got.settings).toEqual(full.settings);
    for (const key of ["transactions", "budgets", "subscriptions", "goals", "scenarios", "receipts"] as const)
      expect(sorted<{ id: string }>(got[key])).toEqual(sorted<{ id: string }>(full[key]));
    expect(got.merchantRules).toEqual(full.merchantRules);
    expect(got.seenAlerts).toEqual(full.seenAlerts);
  });

  it("applies edits and deletions", async () => {
    const [first, second, ...rest] = full.transactions;
    const next = { ...full, transactions: [{ ...second, amount: 123 }, ...rest] };
    await save(ALICE, full, next);
    const got = (await load(ALICE)).workspace as Workspace;
    expect(got.transactions.some((t) => t.id === first.id)).toBe(false);
    expect(got.transactions.find((t) => t.id === second.id)?.amount).toBe(123);
    expect(got.transactions).toHaveLength(rest.length + 1);
    await save(ALICE, next, full);
  });

  it("saves nothing when any part of a batch is invalid", async () => {
    const bad = { ...full.transactions[0], id: crypto.randomUUID(), currency: "INR" as const };
    const good = { ...full.transactions[0], id: crypto.randomUUID() };
    await expect(save(ALICE, full, { ...full, transactions: [...full.transactions, good, bad] })).rejects.toThrow(/base currency/);
    expect(((await load(ALICE)).workspace as Workspace).transactions).toHaveLength(full.transactions.length);
  });
});

describe("ownership", () => {
  it("shows each user only their own rows", async () => {
    for (const table of TABLES) {
      const count = (user: string) => as(user, async (tx) => (await tx.query<{ n: number }>(`select count(*)::int n from public.${table}`)).rows[0].n);
      expect(await count(BOB), table).toBe(0);
    }
    expect(((await load(BOB)).workspace as Workspace).transactions).toEqual([]);
  });

  it("stops one user changing or deleting another's rows", async () => {
    const id = full.transactions[0].id;
    await as(BOB, async (tx) => {
      expect((await tx.query("update public.transactions set amount = 1 where id = $1", [id])).affectedRows).toBe(0);
      expect((await tx.query("delete from public.transactions")).affectedRows).toBe(0);
    });
    // Naming someone else's row in a sync request does nothing to it either.
    await save(BOB, { ...empty, transactions: [full.transactions[0]] }, empty);
    expect(((await load(ALICE)).workspace as Workspace).transactions.some((t) => t.id === id)).toBe(true);
  });

  it("stops a user writing rows that belong to someone else", async () => {
    await expect(
      as(BOB, (tx) => tx.query("insert into public.budgets (user_id, scope, amount) values ($1, 'Travel', 100)", [ALICE])),
    ).rejects.toThrow(/row-level security/);
  });

  it("gives visitors no access at all", async () => {
    for (const table of [...TABLES, "profiles"])
      await expect(as(null, (tx) => tx.query(`select * from public.${table}`)), table).rejects.toThrow(/permission denied/);
    await expect(as(null, (tx) => tx.query("select public.load_workspace()"))).rejects.toThrow(/permission denied/);
    await expect(save(null, empty, full)).rejects.toThrow(/permission denied/);
  });

  it("protects every table with row-level security", async () => {
    const { rows } = await db.query<{ relname: string }>(
      "select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity",
    );
    expect(rows).toEqual([]);
  });
});

describe("receipt images", () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
  const add = (user: string | null, id: string, data = JPEG, mime = "image/jpeg") =>
    as(user, (tx) => tx.query("select public.save_receipt_image($1, $2, $3)", [id, mime, data]));
  const read = (user: string, id: string) =>
    as(user, async (tx) => (await tx.query<{ r: unknown }>("select public.load_receipt_image($1) as r", [id])).rows[0].r);
  const id = full.receipts[0].id;

  it("returns the image to its owner and nobody else", async () => {
    await add(ALICE, id);
    expect(await read(ALICE, id)).toEqual({ mime: "image/jpeg", data: JPEG });
    expect(await read(BOB, id)).toBeNull();
    expect((await as(BOB, (tx) => tx.query("delete from public.receipt_images"))).affectedRows).toBe(0);
    await expect(add(null, id)).rejects.toThrow(/permission denied/);
    // Bob may use the same id for his own image. It stays separate from Alice's.
    await add(BOB, id, Buffer.from("other").toString("base64"));
    expect(await read(ALICE, id)).toEqual({ mime: "image/jpeg", data: JPEG });
  });

  it("marks receipts that have an image", async () => {
    expect(((await load(ALICE)).workspace as Workspace).receipts[0].storagePath).toBe(id);
  });

  it("refuses other file types, oversized files and overwriting", async () => {
    await expect(add(ALICE, crypto.randomUUID(), JPEG, "image/svg+xml")).rejects.toThrow(/check constraint/);
    await expect(add(ALICE, crypto.randomUUID(), Buffer.alloc(1_000_001).toString("base64"))).rejects.toThrow(/check constraint/);
    await expect(add(ALICE, id)).rejects.toThrow(/duplicate key/);
  });

  it("removes the image with its receipt, and forgotten images after a day", async () => {
    const lost = crypto.randomUUID();
    const fresh = crypto.randomUUID();
    await add(ALICE, lost);
    await add(ALICE, fresh);
    await db.query("update public.receipt_images set created_at = now() - interval '2 days' where id = any($1)", [[lost, id]]);
    await save(ALICE, full, full);
    expect(await read(ALICE, lost)).toBeNull();
    expect(await read(ALICE, fresh)).not.toBeNull();
    expect(await read(ALICE, id)).not.toBeNull();
    await save(ALICE, full, { ...full, receipts: [] });
    expect(await read(ALICE, id)).toBeNull();
    expect(await read(BOB, id)).not.toBeNull();
  });

  it("stops one account from filling the database", async () => {
    await expect(
      as(BOB, (tx) => tx.query("insert into public.receipt_images (id, user_id, mime, data) select gen_random_uuid(), $1, 'image/jpeg', 'x' from generate_series(1, 201)", [BOB])),
    ).rejects.toThrow(/limit reached/);
  });
});

it("deletes everything a user stored, and only theirs", async () => {
  await save(BOB, empty, { ...empty, merchantRules: { shop: "Shopping" } });
  await as(ALICE, (tx) => tx.query("select public.delete_my_data()"));
  const left = await load(ALICE);
  expect(left.isNew).toBe(true);
  expect((left.workspace as Workspace).transactions).toEqual([]);
  expect(((await load(BOB)).workspace as Workspace).merchantRules).toEqual({ shop: "Shopping" });
});

it("removes a user's rows when their account is deleted", async () => {
  await db.query('delete from neon_auth."user" where id = $1', [BOB]);
  for (const table of TABLES)
    expect((await db.query<{ n: number }>(`select count(*)::int n from public.${table} where user_id = $1`, [BOB])).rows[0].n, table).toBe(0);
});
