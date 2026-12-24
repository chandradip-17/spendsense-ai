import { describe, expect, it } from "vitest";
import { applyPreset, compare, project } from "@/lib/finance/simulator";
import { healthScore } from "@/lib/finance/health";
import { analyze } from "@/lib/finance/analysis";
import { eachDay } from "@/lib/finance/dates";
import { tx, workspace } from "./helpers";

const base = { income: 400000, food: 60000, transport: 20000, shopping: 30000, subscriptions: 10000, entertainment: 10000, other: 170000, savingsTarget: 100000 };

describe("scenario simulation", () => {
  it("projects constant months", () => {
    expect(project(base)).toEqual({ expenses: 300000, savings: 100000, savingsRate: 0.25, after3: 300000, after6: 600000, after12: 1200000 });
  });
  it("compares against the baseline without changing it", () => {
    const frozen = Object.freeze({ ...base });
    const c = compare(frozen, { ...base, food: 45000 });
    expect(c.monthlyGain).toBe(15000);
    expect(c.yearlyGain).toBe(180000);
    expect(c.changes).toEqual([{ key: "food", label: "Food", from: 60000, to: 45000, delta: -15000 }]);
    expect(c.series.at(-1)).toEqual({ month: 12, baseline: 1200000, simulated: 1380000 });
  });
  it("applies presets", () => {
    expect(applyPreset("dining", base).food).toBe(45000);
    expect(applyPreset("subscriptions", base).subscriptions).toBe(6000);
    expect(applyPreset("income", base).income).toBe(440000);
    expect(project(applyPreset("save10", base)).savings).toBeCloseTo(110000, -1);
  });
  it("handles zero income and negative savings", () => {
    const poor = { ...base, income: 0 };
    expect(project(poor)).toMatchObject({ savings: -300000, savingsRate: null });
    expect(compare(poor, poor).meetsTarget).toBe(false);
    for (const v of Object.values(applyPreset("save10", poor))) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe("financial wellness score", () => {
  it("is incomplete, not misleading, without enough data", () => {
    const h = analyze(workspace(), "2025-05-10").health;
    expect(h.score).toBeNull();
    expect(h.band).toBe("Incomplete");
    expect(h.available).toBe(0);
  });
  it("gives full marks to a steady, saving, on-budget month", () => {
    const txs = [
      ...["02", "03", "04", "05"].map((m) => tx({ date: `2025-${m}-01`, amount: 300000, type: "income" as const, merchant: "Pay" })),
      ...eachDay("2025-02-01", "2025-05-20").map((date) => tx({ date, amount: 2000, category: "Food and Dining", merchant: `Shop ${date}` })),
    ];
    const ws = workspace({
      transactions: txs,
      budgets: [{ id: "b", scope: "Food and Dining", amount: 100000, rollover: false, createdAt: "2025-01-01T00:00:00Z" }],
      goals: [{ id: "g", name: "Fund", target: 100000, saved: 60000, startDate: "2025-01-01", targetDate: "2025-12-31" }],
    });
    const h = analyze(ws, "2025-05-20").health;
    expect(h.score).toBe(100);
    expect(h.components.reduce((s, c) => s + c.max, 0)).toBe(100);
  });
  it("lowers the score when a budget is blown", () => {
    const status = { budget: { id: "b", scope: "Shopping" as const, amount: 100, rollover: false, createdAt: "" }, limit: 100, rolledOver: 0, spent: 150, remaining: -50, used: 1.5, paceTarget: 0, projected: 150, projectedLow: 150, projectedHigh: 150, threshold: 100 as const, state: "over" as const };
    const h = healthScore({ txs: [], budgets: [status], recurring: [], goals: [], recurringIds: new Set(), today: "2025-05-20" });
    expect(h.components.find((c) => c.key === "budget")!.points).toBe(0);
  });
});
