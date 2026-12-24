import type { ISODate, SavingsGoal, Transaction } from "@/lib/types";
import type { BudgetStatus } from "./budgets";
import { savingsRate, totalExpenses, totalIncome } from "./calculations";
import { completeMonths, diffDays, monthOf } from "./dates";
import { recurringTotals, type RecurringItem } from "./recurring";
import { clamp, variation } from "./stats";

/**
 * App-specific financial wellness indicator (0–100). Not a credit score.
 *
 *   Budget adherence   30  full when every budget is projected on or under its
 *                          limit; falls to 0 at 50% over. Weighted by size.
 *   Savings rate       25  up to three complete months; full at 20% of income, 0 at or below 0%.
 *   Spending stability 20  week-to-week variation of everyday spending over
 *                          eight weeks; full at ≤ 0.20, 0 at ≥ 0.90.
 *   Recurring burden   15  recurring cost ÷ income; full at ≤ 35%, 0 at ≥ 75%.
 *   Goal progress      10  saved ÷ the amount expected by today on a straight
 *                          line from start to target date.
 *
 * A component without enough data is left out and the score is reported as
 * incomplete instead of being estimated.
 */
export type HealthKey = "budget" | "savings" | "stability" | "recurring" | "goal";

export interface HealthComponent {
  key: HealthKey;
  label: string;
  max: number;
  points: number | null;
  detail: string;
  action: string;
  href: string;
}

export interface HealthScore {
  /** Null unless every component could be measured. */
  score: number | null;
  earned: number;
  available: number;
  complete: boolean;
  band: "Strong" | "Steady" | "Needs attention" | "At risk" | "Incomplete";
  components: HealthComponent[];
  improvements: HealthComponent[];
}

const linear = (value: number, zeroAt: number, fullAt: number) =>
  clamp((value - zeroAt) / (fullAt - zeroAt), 0, 1);

export function healthScore(input: {
  txs: Transaction[];
  budgets: BudgetStatus[];
  recurring: RecurringItem[];
  goals: SavingsGoal[];
  recurringIds: ReadonlySet<string>;
  today: ISODate;
}): HealthScore {
  const { txs, budgets, recurring, goals, recurringIds, today } = input;
  const components: HealthComponent[] = [];
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const past = txs.filter((t) => t.date <= today);
  const first = past.reduce((min, t) => (t.date < min ? t.date : min), today);
  const historyDays = diffDays(first, today) + 1;

  // Budget adherence
  {
    const scoped = budgets.some((b) => b.budget.scope !== "Total")
      ? budgets.filter((b) => b.budget.scope !== "Total")
      : budgets;
    const weight = scoped.reduce((s, b) => s + b.limit, 0);
    let points: number | null = null;
    let detail = "Create a budget to measure this.";
    if (weight > 0) {
      const ratio =
        scoped.reduce((s, b) => {
          const use = (b.projected ?? b.spent) / b.limit;
          return s + linear(use, 1.5, 1) * b.limit;
        }, 0) / weight;
      points = 30 * ratio;
      const over = scoped.filter((b) => (b.projected ?? b.spent) > b.limit);
      detail = over.length
        ? `${over.length} of ${scoped.length} budgets are over or projected to go over: ${over.map((b) => b.budget.scope).join(", ")}.`
        : `All ${scoped.length} budgets are projected to stay within their limits.`;
    }
    components.push({
      key: "budget",
      label: "Budget adherence",
      max: 30,
      points,
      detail,
      action: points === null ? "Create your first budget" : "Bring at-risk budgets back under their limit",
      href: "/budgets",
    });
  }

  // Whole months only: a rolling window can hold three rents but two salaries.
  const months = completeMonths(first, today);
  const recent = months.length ? past.filter((t) => months.includes(monthOf(t.date))) : past;
  const income = totalIncome(recent);
  const span = months.length
    ? `your last ${months.length === 1 ? "complete month" : `${months.length} complete months`}`
    : `the last ${historyDays} days`;

  // Savings rate
  {
    const rate = historyDays >= 28 ? savingsRate(income, totalExpenses(recent)) : null;
    components.push({
      key: "savings",
      label: "Savings rate",
      max: 25,
      points: rate === null ? null : 25 * linear(rate, 0, 0.2),
      detail:
        rate === null
          ? "Needs at least 28 days of history with income."
          : `You kept ${pct(rate)} of your income over ${span}. Full points start at 20%.`,
      action: "Test a change in the simulator to raise your savings rate",
      href: "/simulator",
    });
  }

  // Spending stability
  {
    const weeks = Math.min(8, Math.floor(historyDays / 7));
    let points: number | null = null;
    let detail = "Needs at least four weeks of spending.";
    if (weeks >= 4) {
      const totals = Array.from({ length: weeks }, () => 0);
      for (const t of past) {
        if (t.type !== "expense" || recurringIds.has(t.id)) continue;
        const week = Math.floor(diffDays(t.date, today) / 7);
        if (week < weeks) totals[week] += t.amount;
      }
      if (totals.some((v) => v > 0)) {
        const cv = variation(totals);
        points = 20 * linear(cv, 0.9, 0.2);
        detail = `Everyday spending varied by ${pct(cv)} from week to week over ${weeks} weeks. Bills are not counted.`;
      }
    }
    components.push({
      key: "stability",
      label: "Spending stability",
      max: 20,
      points,
      detail,
      action: "Review unusual purchases that caused spikes",
      href: "/insights",
    });
  }

  // Recurring burden
  {
    const monthlyIncome = income / (months.length || historyDays / (365 / 12));
    const totals = recurringTotals(recurring);
    const ok = historyDays >= 28 && income > 0;
    const burden = ok ? totals.monthly / monthlyIncome : 0;
    components.push({
      key: "recurring",
      label: "Recurring expense burden",
      max: 15,
      points: ok ? 15 * linear(burden, 0.75, 0.35) : null,
      detail: ok
        ? `Bills and subscriptions take ${pct(burden)} of your income.`
        : "Needs at least 28 days of history with income.",
      action: "Look for overlapping or unneeded subscriptions",
      href: "/subscriptions",
    });
  }

  // Savings goal
  {
    const goal = goals.find((g) => g.target > 0 && diffDays(g.startDate, g.targetDate) > 0);
    let points: number | null = null;
    let detail = "Set a savings goal to measure this.";
    if (goal) {
      const share = clamp(diffDays(goal.startDate, today) / diffDays(goal.startDate, goal.targetDate), 0, 1);
      const progress = goal.saved / goal.target;
      points = 10 * (share <= 0 ? 1 : Math.min(1, progress / share));
      detail = `${goal.name} is ${pct(progress)} funded with ${pct(share)} of the time used.`;
    }
    components.push({
      key: "goal",
      label: "Savings goal progress",
      max: 10,
      points,
      detail,
      action: goal ? "Add to your savings goal" : "Set a savings goal",
      href: "/settings#goal",
    });
  }

  const measured = components.filter((c) => c.points !== null);
  const earned = Math.round(measured.reduce((s, c) => s + c.points!, 0));
  const available = measured.reduce((s, c) => s + c.max, 0);
  const complete = measured.length === components.length;
  return {
    score: complete ? earned : null,
    earned,
    available,
    complete,
    band: !complete
      ? "Incomplete"
      : earned >= 85
        ? "Strong"
        : earned >= 65
          ? "Steady"
          : earned >= 45
            ? "Needs attention"
            : "At risk",
    components,
    improvements: components
      .filter((c) => c.points === null || c.max - c.points >= 1)
      .sort((a, b) => b.max - (b.points ?? 0) - (a.max - (a.points ?? 0)))
      .slice(0, 3),
  };
}
