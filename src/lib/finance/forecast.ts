import type { ExpenseCategory, ISODate, MonthKey, Transaction } from "@/lib/types";
import {
  addDays,
  dayOf,
  daysInMonth,
  diffDays,
  eachDay,
  monthEnd,
  monthOf,
  monthStart,
} from "./dates";
import { scheduledCharges, type RecurringItem, type ScheduledCharge } from "./recurring";
import { stdDev } from "./stats";

/** Days of history before this month that inform the everyday-spending rate. */
export const HISTORY_WINDOW = 42;
/** Below this, there is not enough history to blend in. */
export const MIN_HISTORY = 14;
/** Days at which this month's own pace and history carry equal weight. */
const BLEND_DAYS = 10;
/** z-score for a central 80% range. */
const Z80 = 1.28;

export interface CategoryForecast {
  category: ExpenseCategory;
  spent: number;
  scheduled: number;
  /** Blended everyday spending per day, in minor units (not rounded). */
  dailyRate: number;
  monthRate: number;
  historyRate: number | null;
  variable: number;
  expected: number;
  low: number;
  high: number;
}

export interface Forecast {
  month: MonthKey;
  today: ISODate;
  daysElapsed: number;
  daysInMonth: number;
  daysRemaining: number;
  spent: number;
  scheduled: number;
  variable: number;
  expected: number;
  low: number;
  high: number;
  dailyRate: number;
  scheduledItems: ScheduledCharge[];
  byCategory: CategoryForecast[];
  /** Days of data available before the current month. */
  historyDays: number;
  /** Share of the rate that comes from this month rather than history. */
  monthWeight: number;
  excluded: { count: number; total: number };
  confidence: "low" | "medium" | "high";
  limitation: string | null;
}

export interface ForecastContext {
  recurring: RecurringItem[];
  anomalyIds: ReadonlySet<string>;
}

/**
 * End-of-month forecast =
 *     spent so far
 *   + known charges still to come
 *   + everyday spending rate × days remaining
 *
 * Recurring charges and one-off outliers are removed from the everyday rate, so
 * a bill is never counted both as a scheduled charge and as part of the pace.
 */
export function forecastMonth(
  txs: Transaction[],
  { recurring, anomalyIds }: ForecastContext,
  today: ISODate,
): Forecast {
  const month = monthOf(today);
  const start = monthStart(month);
  const end = monthEnd(month);
  const elapsed = dayOf(today);
  const total = daysInMonth(month);
  const remaining = total - elapsed;

  const recurringIds = new Set(
    recurring.filter((r) => r.status !== "dismissed").flatMap((r) => r.txIds),
  );
  const expenses = txs.filter((t) => t.type === "expense" && t.date <= today);
  const first = expenses.reduce((min, t) => (t.date < min ? t.date : min), today);
  const historyDays = Math.max(0, diffDays(first, start));
  const sampleDays = expenses.length ? diffDays(first, today) + 1 : 0;
  // Someone who started mid-month should not have empty days dilute their pace,
  // but fewer than a week of data must not be extrapolated at full strength.
  const paceDays = Math.min(elapsed, Math.max(7, sampleDays));
  const useHistory = historyDays >= MIN_HISTORY;
  const window = Math.min(historyDays, HISTORY_WINDOW);
  const historyStart = addDays(start, -window);
  const monthWeight = useHistory ? elapsed / (elapsed + BLEND_DAYS) : 1;

  const scheduledItems = scheduledCharges(recurring, today, end);
  const categories = new Map<
    ExpenseCategory,
    { spent: number; month: number; history: number; scheduled: number; daily: Map<ISODate, number> }
  >();
  const bucket = (c: ExpenseCategory) => {
    let b = categories.get(c);
    if (!b) {
      b = { spent: 0, month: 0, history: 0, scheduled: 0, daily: new Map() };
      categories.set(c, b);
    }
    return b;
  };

  const excluded = { count: 0, total: 0 };
  const totalDaily = new Map<ISODate, number>();
  for (const t of expenses) {
    if (t.date < historyStart) continue;
    const b = bucket(t.category as ExpenseCategory);
    const inMonth = t.date >= start;
    if (inMonth) b.spent += t.amount;
    if (recurringIds.has(t.id)) continue;
    if (anomalyIds.has(t.id)) {
      if (inMonth) {
        excluded.count += 1;
        excluded.total += t.amount;
      }
      continue;
    }
    if (inMonth) b.month += t.amount;
    else b.history += t.amount;
    b.daily.set(t.date, (b.daily.get(t.date) ?? 0) + t.amount);
    totalDaily.set(t.date, (totalDaily.get(t.date) ?? 0) + t.amount);
  }
  for (const s of scheduledItems) bucket(s.category).scheduled += s.amount;

  const observed = eachDay(useHistory ? historyStart : first > start ? first : start, today);
  const margin = (daily: Map<ISODate, number>) =>
    Z80 * stdDev(observed.map((d) => daily.get(d) ?? 0)) * Math.sqrt(remaining);

  const byCategory: CategoryForecast[] = [];
  for (const [category, b] of categories) {
    const monthRate = b.month / paceDays;
    const historyRate = useHistory ? b.history / window : null;
    const dailyRate =
      historyRate === null ? monthRate : monthWeight * monthRate + (1 - monthWeight) * historyRate;
    const variable = Math.round(dailyRate * remaining);
    const base = b.spent + b.scheduled;
    if (base + variable === 0) continue;
    const m = Math.round(margin(b.daily));
    byCategory.push({
      category,
      spent: b.spent,
      scheduled: b.scheduled,
      dailyRate,
      monthRate,
      historyRate,
      variable,
      expected: base + variable,
      low: base + Math.max(0, variable - m),
      high: base + variable + m,
    });
  }
  byCategory.sort((a, b) => b.expected - a.expected);

  const add = (k: "spent" | "scheduled" | "variable" | "dailyRate") =>
    byCategory.reduce((s, c) => s + c[k], 0);
  const spent = add("spent");
  const scheduled = add("scheduled");
  const variable = add("variable");
  const totalMargin = Math.round(margin(totalDaily));

  return {
    month,
    today,
    daysElapsed: elapsed,
    daysInMonth: total,
    daysRemaining: remaining,
    spent,
    scheduled,
    variable,
    expected: spent + scheduled + variable,
    low: spent + scheduled + Math.max(0, variable - totalMargin),
    high: spent + scheduled + variable + totalMargin,
    dailyRate: add("dailyRate"),
    scheduledItems,
    byCategory,
    historyDays,
    monthWeight,
    excluded,
    confidence: sampleDays >= 60 ? "high" : sampleDays >= 21 ? "medium" : "low",
    limitation:
      expenses.length === 0
        ? "There are no expenses yet, so there is nothing to project."
        : sampleDays < MIN_HISTORY
          ? `Only ${sampleDays} day${sampleDays === 1 ? "" : "s"} of data so far. This projection will settle as you record more spending.`
          : !useHistory
            ? "There is not enough history before this month, so the projection uses this month's pace alone."
            : null,
  };
}

export interface TrajectoryPoint {
  date: ISODate;
  day: number;
  actual: number | null;
  expected: number | null;
  low: number | null;
  high: number | null;
}

/** Cumulative spending so far, then the projected path with its range. */
export function trajectory(txs: Transaction[], f: Forecast): TrajectoryPoint[] {
  const start = monthStart(f.month);
  const daily = new Map<ISODate, number>();
  for (const t of txs)
    if (t.type === "expense" && t.date >= start && t.date <= f.today)
      daily.set(t.date, (daily.get(t.date) ?? 0) + t.amount);
  const planned = new Map<ISODate, number>();
  for (const s of f.scheduledItems) planned.set(s.date, (planned.get(s.date) ?? 0) + s.amount);

  let run = 0;
  let sched = 0;
  return eachDay(start, monthEnd(f.month)).map((date) => {
    const day = dayOf(date);
    if (date <= f.today) {
      run += daily.get(date) ?? 0;
      const isToday = date === f.today;
      return {
        date,
        day,
        actual: run,
        expected: isToday ? run : null,
        low: isToday ? run : null,
        high: isToday ? run : null,
      };
    }
    sched += planned.get(date) ?? 0;
    const ahead = day - f.daysElapsed;
    const share = ahead / f.daysRemaining;
    const spread = Math.sqrt(share);
    const mid = run + sched + f.variable * share;
    return {
      date,
      day,
      actual: null,
      expected: Math.round(mid),
      low: Math.round(Math.max(run + sched, mid - (f.expected - f.low) * spread)),
      high: Math.round(mid + (f.high - f.expected) * spread),
    };
  });
}
