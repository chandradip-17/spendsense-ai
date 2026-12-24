import { describe, expect, it } from "vitest";
import { analyze } from "@/lib/finance/analysis";
import { buildReport } from "@/lib/finance/reports";
import { addDays, diffDays, monthStart } from "@/lib/finance/dates";
import { createDemoWorkspace } from "@/lib/demo/seed";
import { CURRENCIES } from "@/lib/types";

// The demo has to work on whichever day it is shown, so sample two years,
// always including the first and last days of a month.
const days = Array.from({ length: 105 }, (_, i) => addDays("2026-01-01", i * 7)).concat(
  ["2026-02-28", "2026-03-01", "2026-03-31", "2026-12-24", "2027-01-01", "2028-02-29"],
);

describe("demo story", () => {
  it.each(days)("holds on %s", (today) => {
    const ws = createDemoWorkspace(today);
    const a = analyze(ws, today);
    const first = ws.transactions.map((t) => t.date).sort()[0];
    expect(diffDays(first, today)).toBeGreaterThanOrEqual(90);
    expect(ws.transactions.every((t) => t.date <= today && t.amount > 0 && Number.isInteger(t.amount))).toBe(true);
    expect(new Set(ws.transactions.map((t) => t.id)).size).toBe(ws.transactions.length);

    // One budget at risk, and it is dining.
    const risky = a.budgets.filter((b) => b.state === "risk" || b.state === "over").map((b) => b.budget.scope);
    expect(risky).toEqual(["Food and Dining"]);
    expect(a.warnings[0].category).toBe("Food and Dining");

    // Every seeded subscription is found, and everyday merchants are not.
    const keys = a.recurring.map((r) => r.key);
    for (const k of ["netflix", "spotify", "hulu", "adobe creative cloud", "parkside apartments"]) expect(keys).toContain(k);
    for (const k of ["starbucks", "trader joe's", "uber", "amazon"]) expect(keys).not.toContain(k);
    expect(a.recurring).toHaveLength(11);

    expect(a.anomalies.some((x) => x.tx.merchant === "Best Buy")).toBe(true);
    expect(a.insights.length).toBeGreaterThanOrEqual(4);
    expect(a.health.complete).toBe(true);
    expect(a.health.score!).toBeGreaterThan(55);
    expect(a.health.score!).toBeLessThan(90);
    expect(a.baseline.income).toBeGreaterThan(a.baseline.food + a.baseline.other);
    const f = a.forecast;
    expect(f.expected).toBe(f.spent + f.scheduled + f.variable);
    expect(f.low).toBeLessThanOrEqual(f.expected);
    expect(f.high).toBeGreaterThanOrEqual(f.expected);
  });

  it("is reproducible and works in every currency", () => {
    expect(createDemoWorkspace("2026-05-05")).toEqual(createDemoWorkspace("2026-05-05"));
    for (const c of CURRENCIES) {
      const a = analyze(createDemoWorkspace("2026-05-19", c), "2026-05-19");
      expect(a.warnings[0].category).toBe("Food and Dining");
    }
  });

  it("reports totals that match the transactions", () => {
    const today = "2026-05-19";
    const ws = createDemoWorkspace(today);
    const r = buildReport(ws, analyze(ws, today), { start: monthStart("2026-05"), end: today });
    const sum = ws.transactions.filter((t) => t.date >= "2026-05-01" && t.type === "expense").reduce((s, t) => s + t.amount, 0);
    expect(r.expenses).toBe(sum);
    expect(r.categories.reduce((s, c) => s + c.total, 0)).toBe(sum);
    expect(r.actions).toHaveLength(3);
  });
});
