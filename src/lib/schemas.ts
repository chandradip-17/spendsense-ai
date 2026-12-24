import { z } from "zod";
import { CATEGORIES, CURRENCIES, EXPENSE_CATEGORIES, PAYMENT_METHODS, type Workspace } from "./types";
import { isValidISODate } from "./finance/dates";

/** Validation shared by local storage, API routes and cloud sync. */
const MAX_MINOR = 100_000_000_000;

const id = z.string().min(1).max(64);
const minor = z.number().int().min(0).max(MAX_MINOR);
const positive = z.number().int().min(1).max(MAX_MINOR);
const isoDate = z.string().refine(isValidISODate, "Invalid date");
const timestamp = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)), "Invalid timestamp");
const key = z.string().min(1).max(120);

export const currencySchema = z.enum(CURRENCIES);
export const categorySchema = z.enum(CATEGORIES);
export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);
export const frequencySchema = z.enum(["weekly", "biweekly", "monthly", "quarterly", "yearly"]);

export const transactionSchema = z
  .object({
    id,
    merchant: z.string().trim().min(1).max(80),
    amount: positive,
    currency: currencySchema,
    type: z.enum(["income", "expense"]),
    category: categorySchema,
    date: isoDate,
    paymentMethod: z.enum(PAYMENT_METHODS),
    description: z.string().max(300),
    tags: z.array(z.string().max(30)).max(10),
    recurring: z.boolean(),
    receiptId: id.nullable(),
    original: z
      .object({ amount: positive, currency: currencySchema, rate: z.number().positive().finite() })
      .nullable(),
    createdAt: timestamp,
  })
  .refine((t) => (t.type === "income") === (t.category === "Income"), {
    message: "Income must use the Income category",
    path: ["category"],
  });

export const budgetSchema = z.object({
  id,
  scope: z.enum([...EXPENSE_CATEGORIES, "Total"]),
  amount: positive,
  rollover: z.boolean(),
  createdAt: timestamp,
});

export const subscriptionSchema = z.object({
  id,
  merchantKey: key,
  status: z.enum(["confirmed", "dismissed", "canceled"]),
  statusDate: isoDate,
  manual: z
    .object({
      name: z.string().trim().min(1).max(80),
      amount: positive,
      frequency: frequencySchema,
      nextDate: isoDate,
      category: expenseCategorySchema,
    })
    .nullable(),
});

export const goalSchema = z.object({
  id,
  name: z.string().trim().min(1).max(60),
  target: positive,
  saved: minor,
  startDate: isoDate,
  targetDate: isoDate,
});

const inputsSchema = z.object({
  income: minor,
  food: minor,
  transport: minor,
  shopping: minor,
  subscriptions: minor,
  entertainment: minor,
  other: minor,
  savingsTarget: minor,
});

export const scenarioSchema = z.object({
  id,
  name: z.string().trim().min(1).max(60),
  inputs: inputsSchema,
  baseline: inputsSchema,
  createdAt: timestamp,
});

export const receiptSchema = z.object({
  id,
  fileName: z.string().max(200),
  thumbnail: z.string().max(200_000).startsWith("data:image/").nullable(),
  storagePath: z.string().max(300).nullable(),
  extraction: z.enum(["ocr", "vision", "sample", "manual"]),
  createdAt: timestamp,
});

export const settingsSchema = z.object({
  displayName: z.string().max(60),
  baseCurrency: currencySchema,
  openingBalance: z.number().int().min(-MAX_MINOR).max(MAX_MINOR),
  lowBalanceThreshold: minor,
});

export const workspaceSchema = z.object({
  kind: z.enum(["demo", "personal"]),
  settings: settingsSchema,
  transactions: z.array(transactionSchema).max(20_000),
  budgets: z.array(budgetSchema).max(50),
  subscriptions: z.array(subscriptionSchema).max(500),
  goals: z.array(goalSchema).max(20),
  scenarios: z.array(scenarioSchema).max(100),
  receipts: z.array(receiptSchema).max(5_000),
  merchantRules: z.record(key, categorySchema),
  seenAlerts: z.array(z.string().max(200)).max(500),
}) satisfies z.ZodType<Workspace>;
