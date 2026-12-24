import type { Currency, ExpenseCategory, ISODate, Settings, Transaction } from "@/lib/types";
import type { BudgetStatus } from "./budgets";
import { balanceAt, categoryTotals, filterRange } from "./calculations";
import { addDays, comparableRange, formatDate, monthOf, monthStart } from "./dates";
import type { Forecast } from "./forecast";
import { formatMoney } from "./money";
import { expectedIncome, scheduledCharges, type RecurringItem } from "./recurring";

export type Severity = "critical" | "high" | "medium" | "info";

export interface Evidence {
  label: string;
  value: string;
}

export interface Warning {
  id: string;
  kind: "budget" | "surge" | "cash" | "threshold" | "charge";
  severity: Severity;
  title: string;
  message: string;
  evidence: Evidence[];
  /** Plain-language steps that reproduce the number. */
  calculation: string[];
  impact: number;
  impactLabel: string;
  action: string;
  href: string;
  hrefLabel: string;
  category: ExpenseCategory | null;
  txIds: string[];
}

export const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, info: 3 };

export function buildWarnings(input: {
  txs: Transaction[];
  settings: Settings;
  budgets: BudgetStatus[];
  forecast: Forecast;
  recurring: RecurringItem[];
  /** One-off purchases, left out of the like-for-like comparison. */
  anomalyIds: ReadonlySet<string>;
  today: ISODate;
  currency: Currency;
}): Warning[] {
  const { txs, settings, budgets, forecast: f, recurring, anomalyIds, today, currency } = input;
  const money = (v: number) => formatMoney(v, currency, { style: "whole" });
  const month = monthOf(today);
  const start = monthStart(month);
  const monthTxs = filterRange(txs, { start, end: today });
  const out: Warning[] = [];
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

  for (const b of budgets) {
    const { scope } = b.budget;
    const name = scope === "Total" ? "monthly" : scope;
    const part = scope === "Total" ? null : f.byCategory.find((c) => c.category === scope);
    const parts =
      scope === "Total"
        ? { scheduled: f.scheduled, variable: f.variable, dailyRate: f.dailyRate }
        : { scheduled: part?.scheduled ?? 0, variable: part?.variable ?? 0, dailyRate: part?.dailyRate ?? 0 };
    const txIds = monthTxs
      .filter((t) => t.type === "expense" && (scope === "Total" || t.category === scope))
      .map((t) => t.id);
    const href =
      scope === "Total" ? "/budgets" : `/transactions?category=${encodeURIComponent(scope)}&start=${start}&end=${today}`;
    const projected = b.projected ?? b.spent;
    const calculation = [
      `${money(b.spent)} spent in ${days(f.daysElapsed)}`,
      `+ ${money(parts.scheduled)} in known charges still due this month`,
      `+ ${money(parts.variable)} everyday spending (${money(parts.dailyRate)} a day × ${days(f.daysRemaining)})`,
      `= ${money(projected)} expected, against a ${money(b.limit)} limit`,
    ];
    const evidence: Evidence[] = [
      { label: "Spent so far", value: money(b.spent) },
      { label: "Budget", value: money(b.limit) },
      { label: "Projected", value: money(projected) },
      { label: "Likely range", value: `${money(b.projectedLow ?? projected)} to ${money(b.projectedHigh ?? projected)}` },
    ];
    const over = projected - b.limit;
    const perDay = f.daysRemaining > 0 ? Math.max(0, b.remaining - parts.scheduled) / f.daysRemaining : 0;
    const left = b.remaining - parts.scheduled;
    const keepUnder =
      f.daysRemaining > 0 && left > 0 && perDay < parts.dailyRate * 0.4
        ? // A daily limit far below the usual pace is not advice anyone can follow.
          `Only ${money(left)} is left for ${days(f.daysRemaining)}, and your usual pace is ${money(parts.dailyRate)} a day. Cut back where you can, or move room from another budget.`
        : f.daysRemaining > 0 && left > 0
        ? `Keep ${name === "monthly" ? "everyday" : name} spending under ${money(perDay)} a day for the remaining ${days(f.daysRemaining)}.`
        : `The budget is already committed. Pause non-essential ${name === "monthly" ? "" : `${name} `}purchases or adjust the limit.`;

    if (b.spent > b.limit) {
      out.push({
        id: `budget-over:${scope}:${month}`,
        kind: "budget",
        severity: "critical",
        title: `${scope === "Total" ? "Monthly" : scope} budget exceeded`,
        message: `You have spent ${money(b.spent - b.limit)} more than your ${name} budget, and could finish the month ${money(over)} over.`,
        evidence,
        calculation,
        impact: over,
        impactLabel: `${money(over)} projected over budget`,
        action: keepUnder,
        href,
        hrefLabel: "See the transactions",
        category: scope === "Total" ? null : scope,
        txIds,
      });
    } else if (over > 0) {
      out.push({
        id: `budget-risk:${scope}:${month}`,
        kind: "budget",
        severity: over / b.limit > 0.1 ? "high" : "medium",
        title: `${scope === "Total" ? "Monthly" : scope} budget at risk`,
        message: `At your current spending pace, you may exceed your ${name} budget by ${money(over)}.`,
        evidence,
        calculation,
        impact: over,
        impactLabel: `${money(over)} projected over budget`,
        action: keepUnder,
        href,
        hrefLabel: "See the transactions",
        category: scope === "Total" ? null : scope,
        txIds,
      });
    } else if (b.threshold && b.threshold >= 80) {
      out.push({
        id: `budget-threshold:${scope}:${month}:${b.threshold}`,
        kind: "threshold",
        severity: "info",
        title: `${Math.floor(b.used * 100)}% of your ${name} budget used`,
        message: `${money(b.remaining)} remains and the projection still ends within the limit.`,
        evidence,
        calculation,
        impact: 0,
        impactLabel: "On track",
        action: "No change needed at this pace.",
        href,
        hrefLabel: "See the transactions",
        category: scope === "Total" ? null : scope,
        txIds,
      });
    } else if (b.threshold === 50) {
      out.push({
        id: `budget-threshold:${scope}:${month}:50`,
        kind: "threshold",
        severity: "info",
        title: `Half of your ${name} budget used`,
        message: `${money(b.remaining)} remains with ${days(f.daysRemaining)} to go. The projection stays within the limit.`,
        evidence,
        calculation,
        impact: 0,
        impactLabel: "On track",
        action: "No change needed at this pace.",
        href,
        hrefLabel: "See the transactions",
        category: scope === "Total" ? null : scope,
        txIds,
      });
    }
  }

  // Category surges against the same days last month.
  const prev = comparableRange(start, today);
  const usual = (list: Transaction[]) => list.filter((t) => !anomalyIds.has(t.id));
  const skipped = new Set(
    [...monthTxs, ...filterRange(txs, prev)].filter((t) => anomalyIds.has(t.id)).map((t) => t.category),
  );
  const prevTotals = new Map(categoryTotals(usual(filterRange(txs, prev))).map((c) => [c.category, c]));
  const floor = Math.max(1, f.expected * 0.015);
  for (const now of categoryTotals(usual(monthTxs))) {
    const before = prevTotals.get(now.category);
    if (!before || before.count < 2 || now.count < 2) continue;
    const delta = now.total - before.total;
    const growth = delta / before.total;
    if (growth < 0.25 || delta < floor) continue;
    out.push({
      id: `surge:${now.category}:${month}`,
      kind: "surge",
      severity: growth >= 0.6 ? "high" : "medium",
      title: `${now.category} spending is up`,
      message: `Your ${now.category} expenses are ${Math.round(growth * 100)}% higher than the comparable period last month.`,
      evidence: [
        { label: `${formatDate(start)} to ${formatDate(today)}`, value: money(now.total) },
        { label: `${formatDate(prev.start)} to ${formatDate(prev.end)}`, value: money(before.total) },
        { label: "Purchases", value: `${now.count} vs ${before.count}` },
        { label: "Average purchase", value: `${money(now.total / now.count)} vs ${money(before.total / before.count)}` },
      ],
      calculation: [
        `(${money(now.total)} − ${money(before.total)}) ÷ ${money(before.total)} = ${Math.round(growth * 100)}%`,
        "Both periods cover the same days of the month.",
        ...(skipped.has(now.category) ? ["Unusual one-off purchases are left out of both sides."] : []),
      ],
      impact: delta,
      impactLabel: `${money(delta)} more than last month`,
      action:
        now.count > before.count
          ? `You made ${now.count - before.count} more ${now.category} purchase${now.count - before.count === 1 ? "" : "s"}. Skipping two would save about ${money((2 * now.total) / now.count)}.`
          : `Purchases got larger, not more frequent. Check the biggest ones first.`,
      href: `/transactions?category=${encodeURIComponent(now.category)}&start=${start}&end=${today}`,
      hrefLabel: "See the transactions",
      category: now.category,
      txIds: usual(monthTxs).filter((t) => t.category === now.category).map((t) => t.id),
    });
  }

  // Upcoming charges against the balance, over the next 30 days.
  if (txs.length) {
    const until = addDays(today, 30);
    const upcoming = scheduledCharges(recurring, today, until);
    const incomes = expectedIncome(txs, today, until);
    const balance = balanceAt(txs, settings, today);
    const events = [
      ...upcoming.map((u) => ({ date: u.date, delta: -u.amount })),
      ...incomes.map((i) => ({ date: i.date, delta: i.amount })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.delta - b.delta);
    let run = balance;
    let low = balance;
    let lowDate = today;
    for (const e of events) {
      run += e.delta;
      if (run < low) {
        low = run;
        lowDate = e.date;
      }
    }
    if (upcoming.length && low < settings.lowBalanceThreshold) {
      const due = upcoming.filter((u) => u.date <= lowDate);
      const dueTotal = due.reduce((s, u) => s + u.amount, 0);
      out.push({
        id: `cash:${month}`,
        kind: "cash",
        severity: low < 0 ? "critical" : "high",
        title: low < 0 ? "Upcoming bills may exceed your balance" : "Upcoming bills will leave little room",
        message:
          low < 0
            ? `Your upcoming recurring payments may take your balance ${money(-low)} below zero around ${formatDate(lowDate)}.`
            : `Your upcoming recurring payments may leave less than ${money(settings.lowBalanceThreshold)} available around ${formatDate(lowDate)}.`,
        evidence: [
          { label: "Balance today", value: money(balance) },
          { label: "Charges due by then", value: money(dueTotal) },
          { label: "Lowest point", value: money(low) },
          ...due.slice(0, 3).map((u) => ({ label: `${u.name}, ${formatDate(u.date)}`, value: money(u.amount) })),
        ],
        calculation: [
          `${money(balance)} balance − ${money(dueTotal)} in recurring charges due by ${formatDate(lowDate)}`,
          "Regular income expected before then is included. Everyday spending is not.",
        ],
        impact: settings.lowBalanceThreshold - low,
        impactLabel: `${money(low)} lowest balance`,
        action: "Move a payment date or hold off on flexible spending until your next income arrives.",
        href: "/subscriptions",
        hrefLabel: "See upcoming charges",
        category: null,
        txIds: [],
      });
    }
  }

  for (const r of recurring) {
    if (!r.chargedAfterCancel) continue;
    out.push({
      id: `charge:${r.key}:${r.lastDate}`,
      kind: "charge",
      severity: "high",
      title: `${r.name} charged again`,
      message: `${r.name} charged ${formatMoney(r.amount, currency)} on ${formatDate(r.lastDate!)}, after you marked it as canceled.`,
      evidence: [
        { label: "Charge", value: formatMoney(r.amount, currency) },
        { label: "Yearly cost if it continues", value: money(r.annualCost) },
      ],
      calculation: ["The latest charge is dated after your cancellation."],
      impact: r.annualCost,
      impactLabel: `${money(r.annualCost)} a year`,
      action: "Check with the provider that the cancellation went through.",
      href: "/subscriptions",
      hrefLabel: "Review subscriptions",
      category: null,
      txIds: r.txIds,
    });
  }

  // At equal severity, a limit about to break matters more than a trend.
  const rank = (w: Warning) =>
    SEVERITY_RANK[w.severity] - (w.severity !== "info" && (w.kind === "budget" || w.kind === "cash") ? 1.5 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || b.impact - a.impact);
}
