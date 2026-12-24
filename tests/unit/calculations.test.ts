import { describe, expect, it } from "vitest";
import {
  balanceAt, cashFlow, categoryTotals, change, filterRange, monthOverview, normalizeMerchant,
  queryTransactions, savingsRate, totalExpenses, totalIncome,
} from "@/lib/finance/calculations";
import { budgetStatus, suggestBudgets, thresholdFor } from "@/lib/finance/budgets";
import { tx, workspace } from "./helpers";

const { settings } = workspace();
const txs = [
  tx({ date: "2025-05-01", amount: 300000, type: "income" }),
  tx({ date: "2025-05-03", amount: 120000, category: "Rent", merchant: "Landlord" }),
  tx({ date: "2025-05-10", amount: 4500, category: "Food and Dining", merchant: "Starbucks", description: "team lunch" }),
  tx({ date: "2025-05-12", amount: 5500, category: "Food and Dining", merchant: "Chipotle", tags: ["dining"] }),
  tx({ date: "2025-04-10", amount: 2000, category: "Food and Dining", merchant: "Starbucks" }),
];
const may = { start: "2025-05-01", end: "2025-05-31" };

describe("totals", () => {
  it("adds income and expenses separately", () => {
    const m = filterRange(txs, may);
    expect(totalIncome(m)).toBe(300000);
    expect(totalExpenses(m)).toBe(130000);
  });
  it("computes the available balance from the opening balance", () => {
    expect(balanceAt(txs, { ...settings, openingBalance: 10000 }, "2025-05-31")).toBe(10000 + 300000 - 132000);
    expect(balanceAt(txs, settings, "2025-04-30")).toBe(-2000);
  });
  it("computes the savings rate, including zero income and overspending", () => {
    expect(savingsRate(300000, 130000)).toBeCloseTo(0.5667, 3);
    expect(savingsRate(0, 5000)).toBeNull();
    expect(savingsRate(100, 150)).toBe(-0.5);
    expect(savingsRate(100, 0)).toBe(1);
  });
  it("aggregates categories with shares that add to one", () => {
    const c = categoryTotals(filterRange(txs, may));
    expect(c.map((x) => [x.category, x.total, x.count])).toEqual([["Rent", 120000, 1], ["Food and Dining", 10000, 2]]);
    expect(c.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
  });
  it("handles an empty dataset", () => {
    const o = monthOverview([], settings, "2025-05", "2025-05-10");
    expect(o.current).toMatchObject({ income: 0, expenses: 0, net: 0, savingsRate: null, balance: 0 });
    expect(o.hasPrevious).toBe(false);
    expect(categoryTotals([])).toEqual([]);
    expect(change(5, 0)).toBeNull();
  });
  it("compares the month so far with the same days last month", () => {
    const o = monthOverview(txs, settings, "2025-05", "2025-05-12");
    expect(o.current.range.end).toBe("2025-05-12");
    expect(o.previous.range).toEqual({ start: "2025-04-01", end: "2025-04-12" });
    expect(o.previous.expenses).toBe(2000);
    expect(o.spark.expenses.at(-1)).toBe(o.current.expenses);
    expect(o.spark.balance.at(-1)).toBe(o.current.balance);
  });
  it("buckets cash flow without losing transactions", () => {
    for (const g of ["daily", "weekly", "monthly"] as const) {
      const points = cashFlow(txs, g, "2025-05-31");
      const start = points[0].start;
      const expected = totalExpenses(txs.filter((t) => t.date >= start));
      expect(points.reduce((s, p) => s + p.expenses, 0)).toBe(expected);
    }
  });
});

describe("transaction queries", () => {
  it("filters by date range, inclusive on both ends", () => {
    expect(queryTransactions(txs, { start: "2025-05-03", end: "2025-05-10" })).toHaveLength(2);
  });
  it("searches merchant, description and tags", () => {
    expect(queryTransactions(txs, { search: "starbucks" })).toHaveLength(2);
    expect(queryTransactions(txs, { search: "LUNCH" })).toHaveLength(1);
    expect(queryTransactions(txs, { search: "dining" })).toHaveLength(1);
  });
  it("filters by type and category, and sorts", () => {
    expect(queryTransactions(txs, { type: "income" })).toHaveLength(1);
    expect(queryTransactions(txs, { category: "Rent" })).toHaveLength(1);
    expect(queryTransactions(txs, { sort: "amount-asc" })[0].amount).toBe(2000);
    expect(queryTransactions(txs, { sort: "date-asc" })[0].date).toBe("2025-04-10");
  });
  it("normalizes merchant names", () => {
    expect(normalizeMerchant("NETFLIX.COM")).toBe("netflix");
    expect(normalizeMerchant("Starbucks #1234")).toBe("starbucks");
    expect(normalizeMerchant("Café  Zoë, Inc.")).toBe("cafe zoe");
    expect(normalizeMerchant("Disney+")).toBe("disney+");
  });
});

describe("budgets", () => {
  const budget = { id: "b", scope: "Food and Dining" as const, amount: 20000, rollover: false, createdAt: "2025-01-01T00:00:00Z" };
  it("measures utilization and remaining amount", () => {
    const s = budgetStatus(budget, txs, "2025-05", "2025-05-31", null);
    expect(s).toMatchObject({ spent: 10000, remaining: 10000, used: 0.5, threshold: 50 });
  });
  it("carries over one month of unused budget when rollover is on", () => {
    const s = budgetStatus({ ...budget, rollover: true }, txs, "2025-05", "2025-05-31", null);
    expect(s.rolledOver).toBe(18000);
    expect(s.limit).toBe(38000);
    const fresh = budgetStatus({ ...budget, rollover: true, createdAt: "2025-05-02T00:00:00Z" }, txs, "2025-05", "2025-05-31", null);
    expect(fresh.rolledOver).toBe(0);
  });
  it("reports thresholds and overspending", () => {
    expect([0.49, 0.5, 0.8, 1, 1.4].map(thresholdFor)).toEqual([null, 50, 80, 100, 100]);
    expect(budgetStatus({ ...budget, amount: 9000 }, txs, "2025-05", "2025-05-31", null).state).toBe("over");
  });
  it("suggests budgets from history and never cuts fixed costs", () => {
    const s = suggestBudgets(txs, "2025-06-05", 100, 0.1);
    const rent = s.find((x) => x.scope === "Rent")!;
    expect(rent.amount).toBeGreaterThanOrEqual(rent.average);
    expect(s.find((x) => x.scope === "Food and Dining")!.reason).toContain("10% below");
    expect(suggestBudgets([], "2025-06-05", 100, 0)).toEqual([]);
  });
});
