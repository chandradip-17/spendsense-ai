import type { Currency, ExpenseCategory, ISODate, SavingsGoal, Transaction } from "@/lib/types";
import type { Anomaly } from "./anomalies";
import type { BudgetStatus } from "./budgets";
import { categoryTotals, filterRange, merchantTotals, normalizeMerchant } from "./calculations";
import {
  addDays,
  comparableRange,
  diffDays,
  eachDay,
  formatDate,
  isWeekend,
  monthOf,
  monthStart,
} from "./dates";
import { formatMoney } from "./money";
import {
  activeRecurring,
  findOverlaps,
  recurringTotals,
  type RecurringItem,
} from "./recurring";
import type { Evidence } from "./warnings";

export type InsightKind =
  | "trend"
  | "category"
  | "anomaly"
  | "small-purchases"
  | "subscriptions"
  | "price-increase"
  | "weekend"
  | "budget"
  | "goal"
  | "concentration";

export interface Insight {
  id: string;
  kind: InsightKind;
  title: string;
  explanation: string;
  evidence: Evidence[];
  priority: "high" | "medium" | "low";
  tone: "negative" | "warning" | "positive" | "neutral";
  action: string;
  /** Monthly saving in minor units, when it can be calculated. */
  saving: number | null;
  savingBasis: string | null;
  href: string;
  hrefLabel: string;
  category: ExpenseCategory | null;
  txIds: string[];
}

const RANK = { high: 0, medium: 1, low: 2 };
const DISCRETIONARY: ExpenseCategory[] = [
  "Food and Dining",
  "Transport",
  "Shopping",
  "Entertainment",
  "Travel",
  "Personal Care",
  "Other",
];
const WEEKS_PER_MONTH = 52 / 12;
const purchases = (n: number) => `${n} purchase${n === 1 ? "" : "s"}`;

export function buildInsights(input: {
  txs: Transaction[];
  budgets: BudgetStatus[];
  recurring: RecurringItem[];
  anomalies: Anomaly[];
  goals: SavingsGoal[];
  recurringIds: ReadonlySet<string>;
  today: ISODate;
  currency: Currency;
}): Insight[] {
  const { txs, budgets, recurring, anomalies, goals, recurringIds, today, currency } = input;
  const money = (v: number) => formatMoney(v, currency, { style: "whole" });
  const exact = (v: number) => formatMoney(v, currency);
  const month = monthOf(today);
  const start = monthStart(month);
  const now = filterRange(txs, { start, end: today }).filter((t) => t.type === "expense");
  const prevRange = comparableRange(start, today);
  const before = filterRange(txs, prevRange).filter((t) => t.type === "expense");
  const oneOff = new Set(anomalies.map((a) => a.tx.id));
  const usual = (list: Transaction[]) => list.filter((t) => !oneOff.has(t.id));
  const totalNow = now.reduce((s, t) => s + t.amount, 0);
  const totalBefore = before.reduce((s, t) => s + t.amount, 0);
  const out: Insight[] = [];

  // Overall trend, attributed to the category that moved the most.
  if (before.length >= 5 && now.length >= 5 && totalBefore > 0) {
    const delta = totalNow - totalBefore;
    const growth = delta / totalBefore;
    const oneOffNow = now.filter((t) => oneOff.has(t.id)).reduce((s, t) => s + t.amount, 0);
    const beforeBy = new Map(categoryTotals(before).map((c) => [c.category, c.total]));
    const moves = categoryTotals(now)
      .map((c) => ({ category: c.category, delta: c.total - (beforeBy.get(c.category) ?? 0) }))
      .sort((a, b) => (delta >= 0 ? b.delta - a.delta : a.delta - b.delta));
    if (Math.abs(growth) >= 0.05 && moves[0]) {
      const up = delta > 0;
      out.push({
        id: `trend:${month}`,
        kind: "trend",
        title: up ? "You are spending more than last month" : "You are spending less than last month",
        explanation: `Spending is ${Math.round(Math.abs(growth) * 100)}% ${up ? "higher" : "lower"} than in the same days last month. ${moves[0].category} moved the most, ${moves[0].delta >= 0 ? "up" : "down"} ${money(Math.abs(moves[0].delta))}.`,
        evidence: [
          { label: "This month so far", value: money(totalNow) },
          { label: "Same days last month", value: money(totalBefore) },
          ...moves.slice(0, 2).map((m) => ({ label: m.category, value: formatMoney(m.delta, currency, { style: "whole", signed: true }) })),
          ...(oneOffNow > 0 ? [{ label: "One-off purchases included", value: money(oneOffNow) }] : []),
        ],
        priority: up && growth > 0.15 ? "high" : "low",
        tone: up ? "warning" : "positive",
        action: up ? `Start with ${moves[0].category}. It explains most of the change.` : "Keep the same habits for the rest of the month.",
        saving: null,
        savingBasis: null,
        href: "/reports",
        hrefLabel: "Compare periods",
        category: null,
        txIds: now.map((t) => t.id),
      });
    }
  }

  // Category changes, with a saving based on the observed average purchase.
  const beforeCat = new Map(categoryTotals(usual(before)).map((c) => [c.category, c]));
  for (const c of categoryTotals(usual(now))) {
    const p = beforeCat.get(c.category);
    if (!p || !DISCRETIONARY.includes(c.category) || c.count < 3 || p.count < 2) continue;
    const growth = (c.total - p.total) / p.total;
    if (growth < 0.2 || c.total - p.total < totalNow * 0.01) continue;
    const average = c.total / c.count;
    const perWeek = c.count / Math.max(1, diffDays(start, today) + 1) * 7;
    const cut = perWeek >= 4 ? 2 : perWeek >= 2 ? 1 : 0;
    const saving = cut ? Math.round(cut * WEEKS_PER_MONTH * average) : null;
    out.push({
      id: `category:${c.category}:${month}`,
      kind: "category",
      title: `${c.category} is up ${Math.round(growth * 100)}%`,
      explanation: `You spent ${money(c.total)} on ${c.category} so far this month, compared with ${money(p.total)} in the same days last month${now.some((t) => t.category === c.category && oneOff.has(t.id)) ? ", leaving out one-off purchases" : ""}.${
        saving ? ` Making ${cut === 1 ? "one fewer purchase" : "two fewer purchases"} a week could save about ${money(saving)} a month.` : ""
      }`,
      evidence: [
        { label: "This month", value: `${money(c.total)} in ${purchases(c.count)}` },
        { label: "Last month, same days", value: `${money(p.total)} in ${purchases(p.count)}` },
        { label: "Average purchase", value: exact(Math.round(average)) },
      ],
      priority: growth >= 0.35 ? "high" : "medium",
      tone: "negative",
      action: saving
        ? `Try ${cut === 1 ? "one fewer purchase" : "two fewer purchases"} a week in ${c.category}.`
        : "Check the largest purchases in this category.",
      saving,
      savingBasis: saving ? `${cut} × ${(WEEKS_PER_MONTH).toFixed(2)} weeks × ${exact(Math.round(average))} average purchase` : null,
      href: `/simulator?preset=${c.category === "Food and Dining" ? "dining" : "save10"}`,
      hrefLabel: "Simulate a change",
      category: c.category,
      txIds: usual(now).filter((t) => t.category === c.category).map((t) => t.id),
    });
  }

  // Unusual purchases in the last 45 days.
  for (const a of anomalies.filter((x) => diffDays(x.tx.date, today) <= 45).slice(0, 2)) {
    out.push({
      id: `anomaly:${a.tx.id}`,
      kind: "anomaly",
      title: `Unusual purchase at ${a.tx.merchant}`,
      explanation: `${exact(a.tx.amount)} on ${formatDate(a.tx.date)} is ${a.multiple.toFixed(1)} times your typical ${a.category} purchase. It is left out of the pace forecast because it looks like a one-off.`,
      evidence: [
        { label: "This purchase", value: exact(a.tx.amount) },
        { label: `Typical ${a.category} purchase`, value: exact(Math.round(a.typical)) },
        { label: "Nine in ten are under", value: exact(Math.round(a.usualMax)) },
        { label: "Compared with", value: `${a.sampleSize} purchases in 120 days` },
      ],
      priority: "medium",
      tone: "warning",
      action: "Confirm you recognise it. If it was planned, nothing else is needed.",
      saving: null,
      savingBasis: null,
      href: `/transactions?ids=${a.tx.id}`,
      hrefLabel: "View the transaction",
      category: a.category,
      txIds: [a.tx.id],
    });
  }

  const last30 = filterRange(txs, { start: addDays(today, -29), end: today }).filter(
    (t) => t.type === "expense" && !recurringIds.has(t.id),
  );

  // Repeated small purchases: at least six at one merchant in 30 days.
  {
    const sorted = last30.map((t) => t.amount).sort((a, b) => a - b);
    const smallLimit = sorted.length ? sorted[Math.floor(sorted.length * 0.5)] : 0;
    const small = merchantTotals(last30.filter((t) => t.amount <= smallLimit)).filter((m) => m.count >= 6);
    const top = small[0];
    if (top) {
      const ids = last30.filter((t) => normalizeMerchant(t.merchant) === top.key && t.amount <= smallLimit).map((t) => t.id);
      const saving = Math.round((top.total / 30) * (365 / 12) * 0.5);
      out.push({
        id: `small:${top.key}`,
        kind: "small-purchases",
        title: `Small ${top.merchant} purchases add up`,
        explanation: `${top.count} purchases averaging ${exact(Math.round(top.total / top.count))} came to ${money(top.total)} in 30 days, or about ${money((top.total / 30) * 365)} a year.`,
        evidence: [
          { label: "Purchases in 30 days", value: String(top.count) },
          { label: "Average", value: exact(Math.round(top.total / top.count)) },
          { label: "Total", value: exact(top.total) },
        ],
        priority: "medium",
        tone: "warning",
        action: `Halving visits to ${top.merchant} would keep the habit and most of the money.`,
        saving,
        savingBasis: "Half of the last 30 days, scaled to an average month",
        href: `/transactions?ids=${ids.join(",")}`,
        hrefLabel: "See the purchases",
        category: top.category as ExpenseCategory,
        txIds: ids,
      });
    }
  }

  // Subscription load and overlap.
  const totals = recurringTotals(recurring);
  if (totals.subscriptionCount >= 2) {
    const overlaps = findOverlaps(recurring);
    const saving = overlaps.reduce((s, o) => s + o.potentialSaving, 0);
    const subs = activeRecurring(recurring).filter((r) => r.kind === "subscription");
    out.push({
      id: "subscriptions",
      kind: "subscriptions",
      title: `${totals.subscriptionCount} subscriptions cost ${money(totals.subscriptionsAnnual)} a year`,
      explanation: overlaps.length
        ? `That is ${money(totals.subscriptionsMonthly)} a month. ${overlaps.map((o) => `${o.items.map((i) => i.name).join(" and ")} may overlap (${o.label.toLowerCase()})`).join(". ")}.`
        : `That is ${money(totals.subscriptionsMonthly)} a month across ${totals.subscriptionCount} services.`,
      evidence: [
        { label: "Monthly", value: exact(totals.subscriptionsMonthly) },
        { label: "Annualized", value: exact(totals.subscriptionsAnnual) },
        ...subs.slice(0, 2).map((s) => ({ label: s.name, value: `${exact(s.amount)} ${s.frequency}` })),
      ],
      priority: overlaps.length ? "high" : "low",
      tone: overlaps.length ? "warning" : "neutral",
      action: overlaps.length
        ? "Decide whether you need every service in each overlapping group."
        : "Review the list once a quarter.",
      saving: saving > 0 ? saving : null,
      savingBasis: saving > 0 ? "Keeping only the most expensive service in each overlapping group" : null,
      href: "/subscriptions",
      hrefLabel: "Review subscriptions",
      category: "Subscriptions",
      txIds: subs.flatMap((s) => s.txIds),
    });
  }
  for (const r of activeRecurring(recurring).filter((r) => r.priceChange && r.priceChange.to > r.priceChange.from && diffDays(r.priceChange.date, today) <= 120)) {
    const p = r.priceChange!;
    out.push({
      id: `price:${r.key}:${p.date}`,
      kind: "price-increase",
      title: `${r.name} raised its price`,
      explanation: `The charge went from ${exact(p.from)} to ${exact(p.to)} on ${formatDate(p.date)}. That adds ${money(p.annualImpact)} a year.`,
      evidence: [
        { label: "Before", value: exact(p.from) },
        { label: "Now", value: exact(p.to) },
        { label: "Yearly impact", value: money(p.annualImpact) },
      ],
      priority: "medium",
      tone: "warning",
      action: "Check whether a cheaper plan still covers what you use.",
      saving: null,
      savingBasis: null,
      href: "/subscriptions",
      hrefLabel: "Review subscriptions",
      category: r.category as ExpenseCategory,
      txIds: r.txIds,
    });
  }

  // Weekend against weekday, per day, over eight full weeks.
  {
    const range = { start: addDays(today, -55), end: today };
    const scope = filterRange(txs, range).filter((t) => t.type === "expense" && !recurringIds.has(t.id));
    const oldest = txs.reduce((m, t) => (t.date < m ? t.date : m), today);
    if (scope.length >= 20 && oldest <= range.start) {
      const allDays = eachDay(range.start, range.end);
      const weekendDays = allDays.filter(isWeekend).length;
      const weekendTxs = scope.filter((t) => isWeekend(t.date));
      const we = weekendTxs.reduce((s, t) => s + t.amount, 0) / weekendDays;
      const wd = scope.filter((t) => !isWeekend(t.date)).reduce((s, t) => s + t.amount, 0) / (allDays.length - weekendDays);
      if (wd > 0 && we / wd >= 1.3) {
        const saving = Math.round((we - wd) * 0.25 * 2 * WEEKS_PER_MONTH);
        out.push({
          id: "weekend",
          kind: "weekend",
          title: `Weekends cost ${(we / wd).toFixed(1)}× a weekday`,
          explanation: `Over eight weeks you spent ${money(we)} per weekend day and ${money(wd)} per weekday, not counting bills.`,
          evidence: [
            { label: "Per weekend day", value: money(we) },
            { label: "Per weekday", value: money(wd) },
            { label: "Period", value: "Last 56 days" },
          ],
          priority: "low",
          tone: "neutral",
          action: "Set a weekend amount before Friday and stop when it is gone.",
          saving,
          savingBasis: "Closing a quarter of the weekend gap",
          href: "/reports",
          hrefLabel: "Open reports",
          category: null,
          txIds: weekendTxs.map((t) => t.id),
        });
      }
    }
  }

  // Merchant concentration.
  {
    const top = merchantTotals(usual(last30))[0];
    if (top && last30.length >= 15 && top.count >= 3 && top.share >= 0.15) {
      out.push({
        id: `concentration:${top.key}`,
        kind: "concentration",
        title: `${Math.round(top.share * 100)}% of everyday spending goes to ${top.merchant}`,
        explanation: `${purchases(top.count)} at ${top.merchant} came to ${money(top.total)} in the last 30 days, not counting bills.`,
        evidence: [
          { label: "Total", value: money(top.total) },
          { label: "Purchases", value: String(top.count) },
          { label: "Share of everyday spending", value: `${Math.round(top.share * 100)}%` },
        ],
        priority: "low",
        tone: "neutral",
        action: "A small price or habit change here has the largest effect.",
        saving: null,
        savingBasis: null,
        href: `/transactions?search=${encodeURIComponent(top.merchant)}`,
        hrefLabel: "See the purchases",
        category: top.category as ExpenseCategory,
        txIds: last30.filter((t) => normalizeMerchant(t.merchant) === top.key).map((t) => t.id),
      });
    }
  }

  // Budgets that are holding.
  const measured = budgets.filter((b) => b.budget.scope !== "Total");
  const onTrack = measured.filter((b) => (b.projected ?? b.spent) <= b.limit);
  if (onTrack.length >= 2) {
    const room = onTrack.reduce((s, b) => s + b.limit - (b.projected ?? b.spent), 0);
    out.push({
      id: `budgets-ok:${month}`,
      kind: "budget",
      title: `${onTrack.length} of ${measured.length} budgets are on track`,
      explanation: `${onTrack.map((b) => b.budget.scope).join(", ")} ${onTrack.length === 1 ? "is" : "are"} projected to finish within the limit, with ${money(room)} to spare in total.`,
      evidence: onTrack.slice(0, 3).map((b) => ({
        label: b.budget.scope,
        value: `${money(b.projected ?? b.spent)} of ${money(b.limit)}`,
      })),
      priority: "low",
      tone: "positive",
      action: "Spare room in one budget can cover a budget at risk.",
      saving: null,
      savingBasis: null,
      href: "/budgets",
      hrefLabel: "Open budgets",
      category: null,
      txIds: [],
    });
  }

  // Savings goal pace.
  for (const g of goals.slice(0, 1)) {
    const span = diffDays(g.startDate, g.targetDate);
    const left = diffDays(today, g.targetDate);
    if (span <= 0 || left <= 0 || g.target <= 0) continue;
    const share = Math.min(1, Math.max(0, diffDays(g.startDate, today) / span));
    const gap = Math.round(g.target * share) - g.saved;
    const need = Math.max(0, g.target - g.saved) / (left / (365 / 12));
    const behind = gap > g.target * 0.02;
    out.push({
      id: `goal:${g.id}`,
      kind: "goal",
      title: g.saved >= g.target ? `${g.name} is fully funded` : behind ? `${g.name} is behind schedule` : `${g.name} is on schedule`,
      explanation:
        g.saved >= g.target
          ? `You have saved ${money(g.saved)} of ${money(g.target)}.`
          : `You have saved ${money(g.saved)} of ${money(g.target)}. Reaching it by ${formatDate(g.targetDate, { month: "long", year: "numeric" })} takes about ${money(need)} a month.`,
      evidence: [
        { label: "Saved", value: `${Math.round((g.saved / g.target) * 100)}%` },
        { label: "Time used", value: `${Math.round(share * 100)}%` },
        { label: "Needed per month", value: money(need) },
      ],
      priority: behind ? "medium" : "low",
      tone: behind ? "warning" : "positive",
      action: behind ? "Use the simulator to find the missing amount." : "Keep the current contribution.",
      saving: null,
      savingBasis: null,
      href: "/simulator",
      hrefLabel: "Open the simulator",
      category: null,
      txIds: [],
    });
  }

  return out.sort((a, b) => RANK[a.priority] - RANK[b.priority] || (b.saving ?? 0) - (a.saving ?? 0));
}
