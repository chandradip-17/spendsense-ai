import type { ExpenseCategory, ISODate, ScenarioInputs, Transaction } from "@/lib/types";
import { totalIncome } from "./calculations";
import { completeMonths, monthOf } from "./dates";
import type { Forecast } from "./forecast";
import { activeRecurring, type RecurringItem } from "./recurring";

export const SPEND_KEYS = [
  "food",
  "transport",
  "shopping",
  "subscriptions",
  "entertainment",
  "other",
] as const;
export type SpendKey = (typeof SPEND_KEYS)[number];

export const SPEND_LABELS: Record<SpendKey, string> = {
  food: "Food",
  transport: "Transport",
  shopping: "Shopping",
  subscriptions: "Subscriptions",
  entertainment: "Entertainment",
  other: "Everything else",
};

/** Budget category for each slider. "Everything else" spans several. */
export const SPEND_CATEGORY: Record<Exclude<SpendKey, "other">, ExpenseCategory> = {
  food: "Food and Dining",
  transport: "Transport",
  shopping: "Shopping",
  subscriptions: "Subscriptions",
  entertainment: "Entertainment",
};

export function spendKeyFor(category: string): SpendKey {
  for (const [key, c] of Object.entries(SPEND_CATEGORY)) if (c === category) return key as SpendKey;
  return "other";
}

const AVERAGE_MONTH = 365 / 12;

/**
 * A typical month at the current pace: the blended everyday rate from the
 * forecast over an average month, plus the monthly cost of recurring charges.
 * One-off outliers are left out because they are not expected to repeat.
 */
export function baselineInputs(
  txs: Transaction[],
  forecast: Forecast,
  recurring: RecurringItem[],
  today: ISODate,
): ScenarioInputs {
  const current = monthOf(today);
  const first = txs.reduce((min, t) => (t.date < min ? t.date : min), today);
  const complete = completeMonths(first, today).map((m) => txs.filter((t) => monthOf(t.date) === m));
  const income = complete.length
    ? Math.round(complete.reduce((s, list) => s + totalIncome(list), 0) / complete.length)
    : totalIncome(txs.filter((t) => monthOf(t.date) === current));

  const spend: Record<SpendKey, number> = {
    food: 0,
    transport: 0,
    shopping: 0,
    subscriptions: 0,
    entertainment: 0,
    other: 0,
  };
  for (const c of forecast.byCategory) spend[spendKeyFor(c.category)] += c.dailyRate * AVERAGE_MONTH;
  for (const r of activeRecurring(recurring)) spend[spendKeyFor(r.category)] += r.monthlyCost;
  for (const key of SPEND_KEYS) spend[key] = Math.round(spend[key]);
  const expenses = SPEND_KEYS.reduce((s, k) => s + spend[k], 0);
  return { income, ...spend, savingsTarget: Math.max(0, income - expenses) };
}

export interface Projection {
  expenses: number;
  savings: number;
  savingsRate: number | null;
  after3: number;
  after6: number;
  after12: number;
}

/** Assumes every month repeats the same income and spending. No interest or inflation. */
export function project(i: ScenarioInputs): Projection {
  const expenses = SPEND_KEYS.reduce((s, k) => s + i[k], 0);
  const savings = i.income - expenses;
  return {
    expenses,
    savings,
    savingsRate: i.income > 0 ? savings / i.income : null,
    after3: savings * 3,
    after6: savings * 6,
    after12: savings * 12,
  };
}

export interface Comparison {
  baseline: Projection;
  simulated: Projection;
  monthlyGain: number;
  yearlyGain: number;
  meetsTarget: boolean;
  targetGap: number;
  series: { month: number; baseline: number; simulated: number }[];
  changes: { key: SpendKey | "income"; label: string; from: number; to: number; delta: number }[];
}

export function compare(baseline: ScenarioInputs, simulated: ScenarioInputs): Comparison {
  const b = project(baseline);
  const s = project(simulated);
  const changes: Comparison["changes"] = [];
  if (baseline.income !== simulated.income)
    changes.push({
      key: "income",
      label: "Income",
      from: baseline.income,
      to: simulated.income,
      delta: simulated.income - baseline.income,
    });
  for (const key of SPEND_KEYS)
    if (baseline[key] !== simulated[key])
      changes.push({
        key,
        label: SPEND_LABELS[key],
        from: baseline[key],
        to: simulated[key],
        delta: simulated[key] - baseline[key],
      });
  return {
    baseline: b,
    simulated: s,
    monthlyGain: s.savings - b.savings,
    yearlyGain: s.after12 - b.after12,
    meetsTarget: s.savings >= simulated.savingsTarget,
    targetGap: Math.max(0, simulated.savingsTarget - s.savings),
    series: Array.from({ length: 13 }, (_, month) => ({
      month,
      baseline: b.savings * month,
      simulated: s.savings * month,
    })),
    changes,
  };
}

export type PresetId = "save10" | "subscriptions" | "dining" | "income";

export const PRESETS: { id: PresetId; label: string; description: string }[] = [
  { id: "save10", label: "Save 10% more", description: "Trims flexible spending evenly until savings rise by 10%" },
  { id: "subscriptions", label: "Reduce subscriptions", description: "Cuts subscription spending by 40%" },
  { id: "dining", label: "Cut dining expenses", description: "Cuts food spending by 25%" },
  { id: "income", label: "Increase monthly income", description: "Raises income by 10%" },
];

const FLEXIBLE: SpendKey[] = ["food", "transport", "shopping", "subscriptions", "entertainment"];

export function applyPreset(id: PresetId, b: ScenarioInputs): ScenarioInputs {
  switch (id) {
    case "dining":
      return { ...b, food: Math.round(b.food * 0.75) };
    case "subscriptions":
      return { ...b, subscriptions: Math.round(b.subscriptions * 0.6) };
    case "income":
      return { ...b, income: Math.round(b.income * 1.1) };
    case "save10": {
      const { savings } = project(b);
      // With no positive savings to grow, aim for 10% of income instead.
      const needed = savings > 0 ? savings * 0.1 : b.income * 0.1 - savings;
      const flexible = FLEXIBLE.reduce((s, k) => s + b[k], 0);
      const cut = flexible > 0 ? Math.min(1, needed / flexible) : 0;
      const next = { ...b };
      for (const k of FLEXIBLE) next[k] = Math.round(b[k] * (1 - cut));
      next.savingsTarget = Math.max(0, Math.round(savings + needed));
      return next;
    }
  }
}
