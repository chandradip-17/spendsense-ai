import { describe, expect, it } from "vitest";
import { detectRecurring, findOverlaps, recurringTotals, scheduledCharges } from "@/lib/finance/recurring";
import { forecastMonth, trajectory } from "@/lib/finance/forecast";
import { detectAnomalies } from "@/lib/finance/anomalies";
import { eachDay } from "@/lib/finance/dates";
import type { SubscriptionRecord } from "@/lib/types";
import { tx } from "./helpers";

const none = new Set<string>();
const monthly = (merchant: string, amounts: number[], day = "10") =>
  amounts.map((amount, i) => tx({ merchant, amount, date: `2025-0${i + 1}-${day}`, category: "Subscriptions" }));

describe("recurring payment detection", () => {
  it("finds a monthly subscription and estimates the next charge", () => {
    const [item] = detectRecurring(monthly("Netflix", [1599, 1599, 1599, 1599]), [], "2025-04-20");
    expect(item).toMatchObject({ frequency: "monthly", amount: 1599, monthlyCost: 1599, annualCost: 19188, nextDate: "2025-05-10", status: "detected" });
    expect(item.confidence).toBeGreaterThan(0.9);
  });
  it("requires a minimum number of charges", () => {
    expect(detectRecurring(monthly("Netflix", [1599, 1599]), [], "2025-02-20")).toEqual([]);
  });
  it("detects a price increase", () => {
    const [item] = detectRecurring(monthly("Netflix", [1549, 1549, 1799, 1799]), [], "2025-04-20");
    expect(item.priceChange).toMatchObject({ from: 1549, to: 1799, date: "2025-03-10", annualImpact: 3000 });
  });
  it("finds yearly and weekly patterns", () => {
    const yearly = [tx({ merchant: "Domain", amount: 1200, date: "2024-03-01" }), tx({ merchant: "Domain", amount: 1200, date: "2025-03-01" })];
    expect(detectRecurring(yearly, [], "2025-04-01")[0]).toMatchObject({ frequency: "yearly", monthlyCost: 100, annualCost: 1200 });
    const weekly = ["01", "08", "15", "22"].map((d) => tx({ merchant: "Yoga", amount: 1000, date: `2025-04-${d}` }));
    expect(detectRecurring(weekly, [], "2025-04-23")[0].frequency).toBe("weekly");
  });
  it("ignores irregular shopping at the same merchant", () => {
    const list = [["2025-01-03", 4200], ["2025-01-19", 1300], ["2025-02-28", 8800], ["2025-03-02", 2500]] as const;
    expect(detectRecurring(list.map(([date, amount]) => tx({ merchant: "Amazon", amount, date })), [], "2025-03-20")).toEqual([]);
  });
  it("respects dismissals and cancellations", () => {
    const list = monthly("Netflix", [1599, 1599, 1599, 1599]);
    const record = (status: SubscriptionRecord["status"], statusDate: string): SubscriptionRecord =>
      ({ id: "r", merchantKey: "netflix", status, statusDate, manual: null });
    for (const status of ["dismissed", "canceled"] as const) {
      const items = detectRecurring(list, [record(status, "2025-04-15")], "2025-04-20");
      expect(recurringTotals(items).monthly).toBe(0);
      expect(scheduledCharges(items, "2025-04-20", "2025-06-30")).toEqual([]);
      expect(items[0].chargedAfterCancel).toBe(false);
    }
    expect(detectRecurring(list, [record("canceled", "2025-04-01")], "2025-04-20")[0].chargedAfterCancel).toBe(true);
  });
  it("includes manual subscriptions and rolls the next date forward", () => {
    const items = detectRecurring([], [{ id: "m", merchantKey: "gym", status: "confirmed", statusDate: "2025-01-01",
      manual: { name: "Gym", amount: 3000, frequency: "monthly", nextDate: "2025-01-31", category: "Health" } }], "2025-04-05");
    expect(items[0].nextDate).toBe("2025-04-30");
    expect(recurringTotals(items).annual).toBe(36000);
  });
  it("stops expecting a charge that has lapsed", () => {
    const [item] = detectRecurring(monthly("Netflix", [1599, 1599, 1599]), [], "2025-06-20");
    expect(item.lapsed).toBe(true);
    expect(recurringTotals([item]).count).toBe(0);
  });
  it("flags services that may overlap", () => {
    const items = detectRecurring([...monthly("Netflix", [1500, 1500, 1500]), ...monthly("Hulu", [900, 900, 900], "12")], [], "2025-03-20");
    expect(findOverlaps(items)[0]).toMatchObject({ label: "Video streaming", monthlyCost: 2400, potentialSaving: 900 });
  });
});

describe("forecast", () => {
  const daily = (from: string, to: string, amount: number) =>
    eachDay(from, to).map((date) => tx({ date, amount, category: "Food and Dining", merchant: `Cafe ${date}` }));

  it("projects a steady pace exactly", () => {
    const f = forecastMonth(daily("2025-02-01", "2025-04-10", 1000), { recurring: [], anomalyIds: none }, "2025-04-10");
    expect(f).toMatchObject({ spent: 10000, scheduled: 0, variable: 20000, expected: 30000, daysRemaining: 20, limitation: null, confidence: "high" });
    expect(f.low).toBe(30000);
    expect(f.high).toBe(30000);
  });
  it("does not count recurring charges twice", () => {
    const everyday = daily("2025-01-01", "2025-04-10", 1000);
    const rent = ["01", "02", "03"].map((m) => tx({ merchant: "Landlord", category: "Rent", amount: 100000, date: `2025-${m}-15` }));
    const txs = [...everyday, ...rent];
    const recurring = detectRecurring(txs, [], "2025-04-10");
    const f = forecastMonth(txs, { recurring, anomalyIds: none }, "2025-04-10");
    expect(f.scheduledItems.map((s) => [s.name, s.date])).toEqual([["Landlord", "2025-04-15"]]);
    expect(f.expected).toBe(10000 + 100000 + 20000);
    expect(f.dailyRate).toBeCloseTo(1000);
  });
  it("keeps one-off outliers in the total but out of the pace", () => {
    const txs = daily("2025-02-01", "2025-04-10", 1000);
    const big = tx({ date: "2025-04-05", amount: 50000, category: "Food and Dining", merchant: "Banquet" });
    const anomalies = detectAnomalies([...txs, big], none, "2025-04-10");
    expect(anomalies.map((a) => a.tx.id)).toEqual([big.id]);
    const f = forecastMonth([...txs, big], { recurring: [], anomalyIds: new Set([big.id]) }, "2025-04-10");
    expect(f.expected).toBe(30000 + 50000);
    expect(f.excluded).toEqual({ count: 1, total: 50000 });
  });
  it("does not flag groceries among many small coffees", () => {
    const coffees = eachDay("2025-03-01", "2025-04-10").map((date) => tx({ date, amount: 600, category: "Food and Dining", merchant: "Cafe" }));
    const groceries = ["2025-03-05", "2025-03-12", "2025-03-19", "2025-03-26", "2025-04-02", "2025-04-09"].map((date) =>
      tx({ date, amount: 5200, category: "Food and Dining", merchant: "Market" }));
    expect(detectAnomalies([...coffees, ...groceries], none, "2025-04-10")).toEqual([]);
  });
  it("blends history early in the month", () => {
    const f = forecastMonth(daily("2025-02-01", "2025-03-31", 1000), { recurring: [], anomalyIds: none }, "2025-04-01");
    expect(f.byCategory[0].dailyRate).toBeGreaterThan(850);
    expect(f.monthWeight).toBeLessThan(0.1);
  });
  it("explains limits when data is missing", () => {
    const empty = forecastMonth([], { recurring: [], anomalyIds: none }, "2025-04-10");
    expect(empty).toMatchObject({ expected: 0, confidence: "low" });
    expect(empty.limitation).toContain("no expenses");
    expect(forecastMonth(daily("2025-04-08", "2025-04-10", 500), { recurring: [], anomalyIds: none }, "2025-04-10").limitation).toContain("Only 3 days");
  });
  it("has nothing left to project on the last day", () => {
    const f = forecastMonth(daily("2025-03-01", "2025-04-30", 1000), { recurring: [], anomalyIds: none }, "2025-04-30");
    expect([f.low, f.expected, f.high]).toEqual([30000, 30000, 30000]);
  });
  it("draws a trajectory that ends on the forecast", () => {
    const txs = daily("2025-02-01", "2025-04-10", 1000).map((t, i) => ({ ...t, amount: 600 + (i % 5) * 200 }));
    const f = forecastMonth(txs, { recurring: [], anomalyIds: none }, "2025-04-10");
    const path = trajectory(txs, f);
    expect(path).toHaveLength(30);
    expect(path.at(-1)!.expected).toBe(f.expected);
    expect(path.at(-1)!.high).toBe(f.high);
    expect(path[9].actual).toBe(f.spent);
  });
});
