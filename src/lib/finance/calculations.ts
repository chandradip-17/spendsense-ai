import type {
  Category,
  ExpenseCategory,
  ISODate,
  MonthKey,
  Settings,
  Transaction,
} from "@/lib/types";
import {
  addMonthKey,
  comparableRange,
  eachDay,
  monthEnd,
  monthOf,
  monthStart,
  weekday,
  addDays,
} from "./dates";

export interface DateRange {
  start: ISODate;
  end: ISODate;
}

export function inRange(tx: Transaction, range: DateRange): boolean {
  return tx.date >= range.start && tx.date <= range.end;
}

export function filterRange(txs: Transaction[], range: DateRange): Transaction[] {
  return txs.filter((t) => inRange(t, range));
}

export function totalIncome(txs: Transaction[]): number {
  let total = 0;
  for (const t of txs) if (t.type === "income") total += t.amount;
  return total;
}

export function totalExpenses(txs: Transaction[]): number {
  let total = 0;
  for (const t of txs) if (t.type === "expense") total += t.amount;
  return total;
}

/** Net share of income kept. Null when there is no income to divide by. */
export function savingsRate(income: number, expenses: number): number | null {
  return income > 0 ? (income - expenses) / income : null;
}

export function balanceAt(txs: Transaction[], settings: Settings, date: ISODate): number {
  let balance = settings.openingBalance;
  for (const t of txs) {
    if (t.date <= date) balance += t.type === "income" ? t.amount : -t.amount;
  }
  return balance;
}

export interface CategoryTotal {
  category: ExpenseCategory;
  total: number;
  count: number;
  share: number;
}

export function categoryTotals(txs: Transaction[]): CategoryTotal[] {
  const map = new Map<Category, { total: number; count: number }>();
  let all = 0;
  for (const t of txs) {
    if (t.type !== "expense") continue;
    const entry = map.get(t.category) ?? { total: 0, count: 0 };
    entry.total += t.amount;
    entry.count += 1;
    map.set(t.category, entry);
    all += t.amount;
  }
  return [...map.entries()]
    .map(([category, v]) => ({
      category: category as ExpenseCategory,
      ...v,
      share: all > 0 ? v.total / all : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export function normalizeMerchant(name: string): string {
  const key = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(inc|llc|ltd|pvt|corp|co|gmbh)\b\.?/g, " ")
    .replace(/\.(com|net|org|io|in|co\.uk)\b/g, " ")
    .replace(/[#*]\s*[\w-]*\d[\w-]*/g, " ")
    .replace(/\b\d{3,}\b/g, " ")
    .replace(/[^\p{L}\p{N}+&]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  return key || name.trim().toLowerCase();
}

export interface MerchantTotal {
  key: string;
  merchant: string;
  total: number;
  count: number;
  share: number;
  category: Category;
}

export function merchantTotals(txs: Transaction[]): MerchantTotal[] {
  const map = new Map<string, MerchantTotal>();
  let all = 0;
  for (const t of txs) {
    if (t.type !== "expense") continue;
    const key = normalizeMerchant(t.merchant);
    const e = map.get(key) ?? {
      key,
      merchant: t.merchant,
      total: 0,
      count: 0,
      share: 0,
      category: t.category,
    };
    e.total += t.amount;
    e.count += 1;
    map.set(key, e);
    all += t.amount;
  }
  return [...map.values()]
    .map((e) => ({ ...e, share: all > 0 ? e.total / all : 0 }))
    .sort((a, b) => b.total - a.total);
}

export interface PeriodSummary {
  range: DateRange;
  income: number;
  expenses: number;
  net: number;
  savingsRate: number | null;
  balance: number;
}

export function summarize(
  txs: Transaction[],
  settings: Settings,
  range: DateRange,
): PeriodSummary {
  const scoped = filterRange(txs, range);
  const income = totalIncome(scoped);
  const expenses = totalExpenses(scoped);
  return {
    range,
    income,
    expenses,
    net: income - expenses,
    savingsRate: savingsRate(income, expenses),
    balance: balanceAt(txs, settings, range.end),
  };
}

/** The part of a month that has happened so far (the whole month if past). */
export function monthRange(month: MonthKey, today: ISODate): DateRange {
  const end = monthEnd(month);
  return { start: monthStart(month), end: monthOf(today) === month && today < end ? today : end };
}

/** Relative change, or null when the previous value was zero. */
export function change(current: number, previous: number): number | null {
  return previous !== 0 ? (current - previous) / Math.abs(previous) : null;
}

export interface MonthOverview {
  current: PeriodSummary;
  previous: PeriodSummary;
  hasPrevious: boolean;
  /** Daily running values, for the KPI sparklines. */
  spark: { income: number[]; expenses: number[]; balance: number[]; savings: number[] };
}

export function monthOverview(
  txs: Transaction[],
  settings: Settings,
  month: MonthKey,
  today: ISODate,
): MonthOverview {
  const range = monthRange(month, today);
  const prevRange = comparableRange(range.start, range.end);
  const current = summarize(txs, settings, range);
  const previous = summarize(txs, settings, prevRange);

  const byDay = new Map<ISODate, { income: number; expense: number }>();
  for (const t of txs) {
    if (!inRange(t, range)) continue;
    const e = byDay.get(t.date) ?? { income: 0, expense: 0 };
    e[t.type] += t.amount;
    byDay.set(t.date, e);
  }
  const spark = { income: [], expenses: [], balance: [], savings: [] } as MonthOverview["spark"];
  let inc = 0;
  let exp = 0;
  const opening = current.balance - current.net;
  for (const day of eachDay(range.start, range.end)) {
    const e = byDay.get(day);
    if (e) {
      inc += e.income;
      exp += e.expense;
    }
    spark.income.push(inc);
    spark.expenses.push(exp);
    spark.balance.push(opening + inc - exp);
    spark.savings.push(inc > 0 ? (inc - exp) / inc : 0);
  }
  return {
    current,
    previous,
    hasPrevious: txs.some((t) => inRange(t, prevRange)),
    spark,
  };
}

export type Granularity = "daily" | "weekly" | "monthly";

export interface FlowPoint {
  key: string;
  start: ISODate;
  income: number;
  expenses: number;
  net: number;
}

/** Income and expenses bucketed for the cash-flow chart, ending at `end`. */
export function cashFlow(
  txs: Transaction[],
  granularity: Granularity,
  end: ISODate,
  buckets?: number,
): FlowPoint[] {
  const n = buckets ?? { daily: 30, weekly: 12, monthly: 6 }[granularity];
  const starts: ISODate[] = [];
  if (granularity === "daily") {
    for (let i = n - 1; i >= 0; i--) starts.push(addDays(end, -i));
  } else if (granularity === "weekly") {
    const monday = addDays(end, -((weekday(end) + 6) % 7));
    for (let i = n - 1; i >= 0; i--) starts.push(addDays(monday, -7 * i));
  } else {
    for (let i = n - 1; i >= 0; i--) starts.push(monthStart(addMonthKey(monthOf(end), -i)));
  }
  const points = starts.map((start) => ({ key: start, start, income: 0, expenses: 0, net: 0 }));
  for (const t of txs) {
    if (t.date < starts[0] || t.date > end) continue;
    let i = starts.length - 1;
    while (i > 0 && starts[i] > t.date) i--;
    if (t.type === "income") points[i].income += t.amount;
    else points[i].expenses += t.amount;
  }
  for (const p of points) p.net = p.income - p.expenses;
  return points;
}

export interface TransactionQuery {
  search?: string;
  type?: "all" | "income" | "expense";
  category?: Category | "all";
  start?: ISODate | "";
  end?: ISODate | "";
  sort?: "date-desc" | "date-asc" | "amount-desc" | "amount-asc";
  ids?: string[] | null;
}

export function queryTransactions(txs: Transaction[], q: TransactionQuery): Transaction[] {
  const needle = q.search?.trim().toLowerCase();
  const ids = q.ids?.length ? new Set(q.ids) : null;
  const out = txs.filter((t) => {
    if (ids && !ids.has(t.id)) return false;
    if (q.type && q.type !== "all" && t.type !== q.type) return false;
    if (q.category && q.category !== "all" && t.category !== q.category) return false;
    if (q.start && t.date < q.start) return false;
    if (q.end && t.date > q.end) return false;
    if (
      needle &&
      !t.merchant.toLowerCase().includes(needle) &&
      !t.description.toLowerCase().includes(needle) &&
      !t.tags.some((tag) => tag.toLowerCase().includes(needle))
    )
      return false;
    return true;
  });
  const byRecent = (a: Transaction, b: Transaction) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  switch (q.sort ?? "date-desc") {
    case "date-asc":
      return out.sort((a, b) => byRecent(b, a));
    case "amount-desc":
      return out.sort((a, b) => b.amount - a.amount || byRecent(a, b));
    case "amount-asc":
      return out.sort((a, b) => a.amount - b.amount || byRecent(a, b));
    default:
      return out.sort(byRecent);
  }
}
