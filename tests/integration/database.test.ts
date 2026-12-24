import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDemoWorkspace, createEmptyWorkspace } from "@/lib/demo/seed";
import { workspaceSchema } from "@/lib/schemas";
import { changesSchema, diffWorkspace, withFreshIds } from "@/lib/sync";
import type { Workspace } from "@/lib/types";

/**
 * Runs the real migration in an in-process Postgres. Supabase's own auth and
 * storage schemas are replaced by the small stand-ins below.
 */
const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const STAND_INS = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated;
  create table auth.users (id uuid primary key);
  insert into auth.users values ('${ALICE}'), ('${BOB}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
`;
const TABLES = ["user_preferences", "merchant_rules", "receipts", "transactions", "budgets", "subscriptions", "savings_goals", "scenarios", "insights"];

let db: PGlite;

/** Runs as a signed-in user (or a visitor), the way Supabase's API does. */
async function as<T>(user: string | null, run: (tx: { query: PGlite["query"] }) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? ""]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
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
  db = new PGlite();
  await db.exec(STAND_INS);
  for (const file of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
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
  const add = (user: string, name: string) => as(user, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('receipts', $1)", [name]));

  it("uses a private bucket", async () => {
    expect((await db.query<{ public: boolean }>("select public from storage.buckets where id = 'receipts'")).rows).toEqual([{ public: false }]);
  });

  it("limits each user to their own folder", async () => {
    await add(ALICE, `${ALICE}/one`);
    await expect(add(BOB, `${ALICE}/two`)).rejects.toThrow(/row-level security/);
    expect((await as(BOB, (tx) => tx.query("select * from storage.objects"))).rows).toEqual([]);
    expect((await as(BOB, (tx) => tx.query("delete from storage.objects"))).affectedRows).toBe(0);
    expect((await as(ALICE, (tx) => tx.query("select * from storage.objects"))).rows).toHaveLength(1);
  });

  it("refuses a receipt row that points into another user's folder", async () => {
    await expect(
      as(BOB, (tx) => tx.query("insert into public.receipts (user_id, file_name, storage_path, extraction) values ($1, 'x', $2, 'ocr')", [BOB, `${ALICE}/one`])),
    ).rejects.toThrow(/check constraint/);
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
