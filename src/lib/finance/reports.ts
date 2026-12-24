import type { ExpenseCategory, MonthKey, Workspace } from "@/lib/types";
import type { Analysis } from "./analysis";
import { budgetStatus } from "./budgets";
import {
  categoryTotals,
  filterRange,
  merchantTotals,
  savingsRate,
  totalExpenses,
  totalIncome,
  type DateRange,
} from "./calculations";
import { addDays, addMonthKey, diffDays, monthEnd, monthOf, monthStart, comparableRange } from "./dates";

/** The range of equal length that ends the day before (or the month before). */
export function previousRange(range: DateRange): DateRange {
  if (range.start === monthStart(monthOf(range.start)) && monthOf(range.start) === monthOf(range.end))
    return comparableRange(range.start, range.end);
  const days = diffDays(range.start, range.end) + 1;
  return { start: addDays(range.start, -days), end: addDays(range.start, -1) };
}

export interface CategoryChange {
  category: ExpenseCategory;
  current: number;
  previous: number;
  delta: number;
  growth: number | null;
}

export function buildReport(ws: Workspace, analysis: Analysis, range: DateRange) {
  const txs = filterRange(ws.transactions, range);
  const prevRange = previousRange(range);
  const prevTxs = filterRange(ws.transactions, prevRange);
  const income = totalIncome(txs);
  const expenses = totalExpenses(txs);
  const prevIncome = totalIncome(prevTxs);
  const prevExpenses = totalExpenses(prevTxs);

  const now = categoryTotals(txs);
  const before = new Map(categoryTotals(prevTxs).map((c) => [c.category, c.total]));
  const names = new Set([...now.map((c) => c.category), ...before.keys()]);
  const nowMap = new Map(now.map((c) => [c.category, c.total]));
  const changes: CategoryChange[] = [...names]
    .map((category) => {
      const current = nowMap.get(category) ?? 0;
      const previous = before.get(category) ?? 0;
      return {
        category,
        current,
        previous,
        delta: current - previous,
        growth: previous > 0 ? (current - previous) / previous : null,
      };
    })
    .sort((a, b) => b.current - a.current || b.previous - a.previous);

  const months: MonthKey[] = [];
  for (let m = monthOf(range.start); m <= monthOf(range.end); m = addMonthKey(m, 1)) months.push(m);
  const recurringSpend = txs
    .filter((t) => t.type === "expense" && analysis.recurringIds.has(t.id))
    .reduce((s, t) => s + t.amount, 0);

  const actions = [
    ...analysis.warnings.filter((w) => w.severity !== "info").map((w) => w.action),
    ...analysis.insights.filter((i) => i.priority !== "low").map((i) => i.action),
  ].filter((a, i, all) => all.indexOf(a) === i);

  return {
    range,
    prevRange,
    income,
    expenses,
    net: income - expenses,
    savingsRate: savingsRate(income, expenses),
    previous: {
      income: prevIncome,
      expenses: prevExpenses,
      net: prevIncome - prevExpenses,
      savingsRate: savingsRate(prevIncome, prevExpenses),
      hasData: prevTxs.length > 0,
    },
    count: txs.length,
    categories: now,
    changes,
    largest: now[0] ?? null,
    biggestChange: prevTxs.length
      ? ([...changes].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0] ?? null)
      : null,
    merchants: merchantTotals(txs).slice(0, 10),
    monthly: months.map((month) => {
      const list = txs.filter((t) => monthOf(t.date) === month);
      const inc = totalIncome(list);
      const exp = totalExpenses(list);
      return { month, income: inc, expenses: exp, net: inc - exp, savingsRate: savingsRate(inc, exp) };
    }),
    recurringSpend,
    budgets: ws.budgets.map((b) => {
      const month = monthOf(range.end);
      return budgetStatus(b, ws.transactions, month, range.end < monthEnd(month) ? range.end : monthEnd(month), null);
    }),
    actions: actions.slice(0, 3),
  };
}

export type Report = ReturnType<typeof buildReport>;
