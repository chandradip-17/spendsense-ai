import type { Budget, BudgetScope, ExpenseCategory, ISODate, MonthKey, Transaction } from "@/lib/types";
import { addMonthKey, completeMonths, dayOf, daysInMonth, monthEnd, monthOf, monthStart } from "./dates";
import type { Forecast } from "./forecast";

export type Threshold = 50 | 80 | 100;

export interface BudgetStatus {
  budget: Budget;
  /** Limit for this month, including any rollover. */
  limit: number;
  rolledOver: number;
  spent: number;
  remaining: number;
  used: number;
  /** Spending expected by today if the limit were used evenly. */
  paceTarget: number;
  projected: number | null;
  projectedLow: number | null;
  projectedHigh: number | null;
  threshold: Threshold | null;
  state: "ok" | "watch" | "risk" | "over";
}

export function spentInMonth(txs: Transaction[], scope: BudgetScope, month: MonthKey): number {
  const start = monthStart(month);
  const end = monthEnd(month);
  let total = 0;
  for (const t of txs)
    if (
      t.type === "expense" &&
      t.date >= start &&
      t.date <= end &&
      (scope === "Total" || t.category === scope)
    )
      total += t.amount;
  return total;
}

export function thresholdFor(used: number): Threshold | null {
  return used >= 1 ? 100 : used >= 0.8 ? 80 : used >= 0.5 ? 50 : null;
}

export function budgetStatus(
  budget: Budget,
  txs: Transaction[],
  month: MonthKey,
  today: ISODate,
  forecast: Forecast | null,
): BudgetStatus {
  const upToToday = txs.filter((t) => t.date <= today);
  const spent = spentInMonth(upToToday, budget.scope, month);
  const previous = addMonthKey(month, -1);
  // Rollover carries one month of unused budget, and only if the budget existed then.
  const rolledOver =
    budget.rollover && budget.createdAt.slice(0, 7) <= previous
      ? Math.max(0, budget.amount - spentInMonth(txs, budget.scope, previous))
      : 0;
  const limit = budget.amount + rolledOver;
  const used = limit > 0 ? spent / limit : 0;
  const isCurrent = month === monthOf(today) && forecast?.month === month;
  const f = !isCurrent
    ? null
    : budget.scope === "Total"
      ? forecast
      : (forecast.byCategory.find((c) => c.category === budget.scope) ?? {
          expected: spent,
          low: spent,
          high: spent,
        });
  const pace = isCurrent ? dayOf(today) / daysInMonth(month) : 1;
  const projected = f?.expected ?? null;
  return {
    budget,
    limit,
    rolledOver,
    spent,
    remaining: limit - spent,
    used,
    paceTarget: Math.round(limit * pace),
    projected,
    projectedLow: f?.low ?? null,
    projectedHigh: f?.high ?? null,
    threshold: thresholdFor(used),
    state:
      spent > limit
        ? "over"
        : projected !== null && projected > limit
          ? "risk"
          : used >= 0.8 || (f && f.high > limit)
            ? "watch"
            : "ok",
  };
}

export interface BudgetSuggestion {
  scope: ExpenseCategory;
  amount: number;
  average: number;
  months: number;
  reason: string;
}

/** Round up to a tidy step (about 2% of the amount) so suggestions look human. */
export function tidy(amount: number, factor: number): number {
  const major = amount / factor;
  const step = major >= 2000 ? 100 : major >= 500 ? 25 : major >= 100 ? 10 : 5;
  return Math.max(step, Math.ceil(major / step) * step) * factor;
}

const FIXED: ExpenseCategory[] = ["Rent", "Utilities", "Education", "Health"];

/**
 * Suggest a monthly budget per category from up to three complete months, with
 * an optional reduction applied to flexible categories only.
 */
export function suggestBudgets(
  txs: Transaction[],
  today: ISODate,
  factor: number,
  reduction: number,
): BudgetSuggestion[] {
  const current = monthOf(today);
  const first = txs.reduce((min, t) => (t.date < min ? t.date : min), today);
  const months = completeMonths(first, today);
  const source = months.length ? months : [current];
  const totals = new Map<ExpenseCategory, number>();
  for (const t of txs)
    if (t.type === "expense" && source.includes(monthOf(t.date)))
      totals.set(t.category as ExpenseCategory, (totals.get(t.category as ExpenseCategory) ?? 0) + t.amount);
  const label = months.length
    ? `your ${months.length}-month average`
    : "this month so far (no complete month yet)";
  return [...totals.entries()]
    .map(([scope, total]) => {
      const average = Math.round(total / source.length);
      const fixed = FIXED.includes(scope);
      const cut = fixed ? 0 : reduction;
      return {
        scope,
        amount: tidy(average * (1 - cut), factor),
        average,
        months: source.length,
        reason: fixed
          ? `Based on ${label}. Kept level because it is mostly fixed.`
          : cut > 0
            ? `${Math.round(cut * 100)}% below ${label}, matching your goal.`
            : `Based on ${label}.`,
      };
    })
    .sort((a, b) => b.average - a.average);
}
