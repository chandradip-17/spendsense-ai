import { z } from "zod";
import { budgetSchema, goalSchema, receiptSchema, scenarioSchema, settingsSchema, subscriptionSchema, transactionSchema, categorySchema } from "@/lib/schemas";
import type { Workspace } from "@/lib/types";

/** Collections synced row by row. Each row has a client-generated UUID. */
export const COLLECTIONS = ["receipts", "transactions", "budgets", "subscriptions", "goals", "scenarios"] as const;
type Collection = (typeof COLLECTIONS)[number];

const uuid = z.uuid();
const rows = <T extends z.ZodType>(schema: T, max: number) => z.array(z.intersection(schema, z.object({ id: uuid }))).max(max);
const ids = z.array(uuid).max(20_000);

export const changesSchema = z.object({
  settings: settingsSchema.nullable(),
  merchantRules: z.record(z.string().min(1).max(120), categorySchema).nullable(),
  seenAlerts: z.array(z.string().max(200)).max(500).nullable(),
  upserts: z.object({
    receipts: rows(receiptSchema, 5_000),
    transactions: rows(transactionSchema, 20_000),
    budgets: rows(budgetSchema, 50),
    subscriptions: rows(subscriptionSchema, 500),
    goals: rows(goalSchema, 20),
    scenarios: rows(scenarioSchema, 100),
  }),
  deletes: z.object({ receipts: ids, transactions: ids, budgets: ids, subscriptions: ids, goals: ids, scenarios: ids }),
});
export type Changes = z.infer<typeof changesSchema>;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** What must be sent so a server holding `base` ends up with `next`. */
export function diffWorkspace(base: Workspace, next: Workspace): Changes {
  const upserts = {} as Record<Collection, unknown[]>;
  const deletes = {} as Record<Collection, string[]>;
  for (const name of COLLECTIONS) {
    const before = new Map(base[name].map((x) => [x.id, x]));
    const after = new Set(next[name].map((x) => x.id));
    upserts[name] = next[name].filter((x) => !same(before.get(x.id), x));
    deletes[name] = base[name].filter((x) => !after.has(x.id)).map((x) => x.id);
  }
  return {
    settings: same(base.settings, next.settings) ? null : next.settings,
    merchantRules: same(base.merchantRules, next.merchantRules) ? null : next.merchantRules,
    seenAlerts: same(base.seenAlerts, next.seenAlerts) ? null : next.seenAlerts,
    upserts: upserts as Changes["upserts"],
    deletes,
  };
}

export function hasChanges(c: Changes): boolean {
  return !!(c.settings || c.merchantRules || c.seenAlerts) || COLLECTIONS.some((n) => c.upserts[n].length || c.deletes[n].length);
}

/** Entries made before signing in are added to the account. The account's own settings win. */
export function mergeIntoAccount(account: Workspace, isNew: boolean, local: Workspace): Workspace {
  if (isNew) return { ...local, kind: "personal" };
  const merged = { ...account, merchantRules: { ...local.merchantRules, ...account.merchantRules } };
  const add = <T extends { id: string }>(mine: T[], theirs: T[], key: (x: T) => string = (x) => x.id) => {
    const have = new Set(mine.map(key));
    return [...mine, ...theirs.filter((x) => !have.has(key(x)))];
  };
  merged.receipts = add(account.receipts, local.receipts);
  merged.transactions = add(account.transactions, local.transactions);
  merged.budgets = add(account.budgets, local.budgets, (b) => b.scope);
  merged.subscriptions = add(account.subscriptions, local.subscriptions, (s) => s.merchantKey);
  merged.goals = add(account.goals, local.goals);
  merged.scenarios = add(account.scenarios, local.scenarios);
  return merged;
}

/** New ids for a restored backup, so it can be loaded into any account. */
export function withFreshIds(ws: Workspace, newId: () => string): Workspace {
  const receipts = new Map(ws.receipts.map((r) => [r.id, newId()]));
  const fresh = <T extends { id: string }>(list: T[]) => list.map((x) => ({ ...x, id: newId() }));
  return {
    ...ws,
    receipts: ws.receipts.map((r) => ({ ...r, id: receipts.get(r.id)!, storagePath: null })),
    transactions: fresh(ws.transactions).map((t) => ({ ...t, receiptId: (t.receiptId && receipts.get(t.receiptId)) || null })),
    budgets: fresh(ws.budgets),
    subscriptions: fresh(ws.subscriptions),
    goals: fresh(ws.goals),
    scenarios: fresh(ws.scenarios),
  };
}
