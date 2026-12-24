import type {
  BillingFrequency,
  Category,
  ExpenseCategory,
  ISODate,
  SubscriptionRecord,
  Transaction,
} from "@/lib/types";
import { normalizeMerchant } from "./calculations";
import { addDays, addMonths, dayOf, daysInMonth, diffDays, monthOf } from "./dates";
import { clamp, median, variation } from "./stats";

export type RecurringStatus = "detected" | "confirmed" | "dismissed" | "canceled";

export interface PriceChange {
  from: number;
  to: number;
  date: ISODate;
  annualImpact: number;
}

export interface RecurringItem {
  key: string;
  name: string;
  category: Category;
  /** Rent and utilities are bills; everything else is treated as a subscription. */
  kind: "subscription" | "bill";
  frequency: BillingFrequency;
  amount: number;
  monthlyCost: number;
  annualCost: number;
  lastDate: ISODate | null;
  nextDate: ISODate;
  occurrences: number;
  /** 0–1. See `confidenceReasons` for what it is made of. */
  confidence: number;
  confidenceReasons: string[];
  status: RecurringStatus;
  source: "detected" | "manual";
  priceChange: PriceChange | null;
  txIds: string[];
  /** No charge has arrived for well over one billing interval. */
  lapsed: boolean;
  /** A charge appeared after the user marked this as canceled. */
  chargedAfterCancel: boolean;
}

interface Cadence {
  frequency: BillingFrequency;
  min: number;
  max: number;
  days: number;
  minCount: number;
  perYear: number;
}

const CADENCES: Cadence[] = [
  { frequency: "weekly", min: 6, max: 8, days: 7, minCount: 4, perYear: 52 },
  { frequency: "biweekly", min: 13, max: 15, days: 14, minCount: 4, perYear: 26 },
  { frequency: "monthly", min: 26, max: 34, days: 30, minCount: 3, perYear: 12 },
  { frequency: "quarterly", min: 85, max: 97, days: 91, minCount: 3, perYear: 4 },
  { frequency: "yearly", min: 350, max: 380, days: 365, minCount: 2, perYear: 1 },
];

export function cadenceOf(frequency: BillingFrequency): Cadence {
  return CADENCES.find((c) => c.frequency === frequency)!;
}

export function monthlyEquivalent(amount: number, frequency: BillingFrequency): number {
  return Math.round((amount * cadenceOf(frequency).perYear) / 12);
}

export function annualEquivalent(amount: number, frequency: BillingFrequency): number {
  return amount * cadenceOf(frequency).perYear;
}

export function advance(
  date: ISODate,
  frequency: BillingFrequency,
  anchorDay = dayOf(date),
): ISODate {
  switch (frequency) {
    case "weekly":
      return addDays(date, 7);
    case "biweekly":
      return addDays(date, 14);
    case "monthly":
      return addMonths(date, 1, anchorDay);
    case "quarterly":
      return addMonths(date, 3, anchorDay);
    case "yearly":
      return addMonths(date, 12, anchorDay);
  }
}

const KNOWN_SERVICES =
  /\b(netflix|spotify|hulu|disney|prime video|amazon prime|youtube|apple music|icloud|google one|dropbox|adobe|chatgpt|openai|claude|notion|github|figma|canva|gym|fitness|audible|hbo|max|paramount|nytimes|medium|linkedin|microsoft 365|office 365|playstation|xbox|nintendo|duolingo|headspace|calm)\b/;

const BILL_CATEGORIES: Category[] = ["Rent", "Utilities"];

function classifyAmounts(amounts: number[]) {
  const latest = amounts[amounts.length - 1];
  const spread = (list: number[]) => {
    const m = median(list);
    return m > 0 ? Math.max(...list.map((a) => Math.abs(a - m))) / m : 0;
  };
  if (spread(amounts) <= 0.03) return { score: 1, changeIndex: -1, label: "Same amount each time" };
  // One clean step from an old price to a new one is a price change, not noise.
  for (let i = 1; i < amounts.length; i++) {
    const before = amounts.slice(0, i);
    const after = amounts.slice(i);
    const ratio = latest / before[before.length - 1];
    if (spread(before) <= 0.03 && spread(after) <= 0.03 && ratio > 0.5 && ratio < 1.8)
      return { score: 0.9, changeIndex: i, label: "Same amount apart from one price change" };
  }
  const cv = variation(amounts);
  return { score: clamp(1 - cv * 2, 0, 1), changeIndex: -1, label: "Amount varies between charges" };
}

interface Pattern {
  cadence: Cadence;
  confidence: number;
  reasons: string[];
  nextDate: ISODate;
  changeIndex: number;
}

function findPattern(group: Transaction[], known: boolean): Pattern | null {
  const isBill = BILL_CATEGORIES.includes(group[0].category);
  const gaps: number[] = [];
  for (let i = 1; i < group.length; i++) gaps.push(diffDays(group[i - 1].date, group[i].date));
  if (!gaps.length) return null;
  const typical = median(gaps);
  const cadence = CADENCES.find((c) => typical >= c.min && typical <= c.max);
  if (!cadence || group.length < cadence.minCount) return null;

  const regular = gaps.filter((g) => g >= cadence.min && g <= cadence.max).length / gaps.length;
  const amounts = classifyAmounts(group.map((t) => t.amount));
  if (regular < 0.7 || amounts.score < (isBill ? 0.3 : 0.7)) return null;

  const countScore = Math.min(1, group.length / (cadence.minCount + 1));
  const confidence = clamp(
    0.45 * regular + 0.35 * amounts.score + 0.2 * countScore + (known ? 0.05 : 0),
    0,
    0.99,
  );
  const last = group[group.length - 1].date;
  const atMonthEnd = dayOf(last) === daysInMonth(monthOf(last));
  const anchor = atMonthEnd ? Math.max(...group.map((t) => dayOf(t.date))) : dayOf(last);
  return {
    cadence,
    confidence,
    reasons: [
      `${group.length} charges found`,
      `${Math.round(regular * 100)}% arrived on a ${cadence.frequency} rhythm`,
      amounts.label,
      ...(known ? ["Merchant is a known subscription service"] : []),
    ],
    nextDate: advance(last, cadence.frequency, anchor),
    changeIndex: amounts.changeIndex,
  };
}

function groupByMerchant(txs: Transaction[], type: Transaction["type"], today: ISODate) {
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.type !== type || t.date > today) continue;
    const key = normalizeMerchant(t.merchant);
    const g = groups.get(key);
    if (g) g.push(t);
    else groups.set(key, [t]);
  }
  for (const g of groups.values()) g.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

export function detectRecurring(
  txs: Transaction[],
  records: SubscriptionRecord[],
  today: ISODate,
): RecurringItem[] {
  const groups = groupByMerchant(txs, "expense", today);
  const recordByKey = new Map(records.map((r) => [r.merchantKey, r]));
  const items: RecurringItem[] = [];

  for (const [key, group] of groups) {
    const record = recordByKey.get(key);
    const known = KNOWN_SERVICES.test(key);
    let pattern = findPattern(group, known);
    const flagged = group[group.length - 1].recurring;
    const last = group[group.length - 1];
    if (!pattern && flagged) {
      // The user told us this repeats; assume monthly until history says otherwise.
      pattern = {
        cadence: cadenceOf("monthly"),
        confidence: 0.5,
        reasons: ["You marked this as recurring", "Monthly billing assumed until more charges arrive"],
        nextDate: addMonths(last.date, 1),
        changeIndex: -1,
      };
    }
    if (!pattern) continue;

    const { cadence, changeIndex } = pattern;
    const amount = last.amount;
    const status: RecurringStatus = record?.status ?? "detected";
    const before = changeIndex > 0 ? group[changeIndex - 1].amount : 0;
    items.push({
      key,
      name: last.merchant,
      category: last.category,
      kind: BILL_CATEGORIES.includes(last.category) ? "bill" : "subscription",
      frequency: cadence.frequency,
      amount,
      monthlyCost: monthlyEquivalent(amount, cadence.frequency),
      annualCost: annualEquivalent(amount, cadence.frequency),
      lastDate: last.date,
      nextDate: pattern.nextDate,
      occurrences: group.length,
      confidence: status === "confirmed" ? Math.max(pattern.confidence, 0.95) : pattern.confidence,
      confidenceReasons:
        status === "confirmed" ? ["Confirmed by you", ...pattern.reasons] : pattern.reasons,
      status,
      source: "detected",
      priceChange:
        changeIndex > 0
          ? {
              from: before,
              to: amount,
              date: group[changeIndex].date,
              annualImpact: (amount - before) * cadence.perYear,
            }
          : null,
      txIds: group.map((t) => t.id),
      lapsed: diffDays(pattern.nextDate, today) > cadence.days / 2,
      chargedAfterCancel: status === "canceled" && last.date > record!.statusDate,
    });
  }

  const seen = new Set(items.map((i) => i.key));
  for (const record of records) {
    if (!record.manual || seen.has(record.merchantKey)) continue;
    const { name, amount, frequency, category } = record.manual;
    const anchor = dayOf(record.manual.nextDate);
    let nextDate = record.manual.nextDate;
    while (nextDate < today) nextDate = advance(nextDate, frequency, anchor);
    const group = groups.get(record.merchantKey) ?? [];
    items.push({
      key: record.merchantKey,
      name,
      category,
      kind: BILL_CATEGORIES.includes(category) ? "bill" : "subscription",
      frequency,
      amount,
      monthlyCost: monthlyEquivalent(amount, frequency),
      annualCost: annualEquivalent(amount, frequency),
      lastDate: group.at(-1)?.date ?? null,
      nextDate,
      occurrences: group.length,
      confidence: 1,
      confidenceReasons: ["Added by you"],
      status: record.status,
      source: "manual",
      priceChange: null,
      txIds: group.map((t) => t.id),
      lapsed: false,
      chargedAfterCancel: false,
    });
  }
  return items.sort((a, b) => b.monthlyCost - a.monthlyCost);
}

/** Items that should be expected to charge again. */
export function activeRecurring(items: RecurringItem[]): RecurringItem[] {
  return items.filter((i) => i.status !== "dismissed" && i.status !== "canceled" && !i.lapsed);
}

export interface ScheduledCharge {
  key: string;
  name: string;
  category: ExpenseCategory;
  amount: number;
  date: ISODate;
}

/** Every expected charge after `after`, up to and including `until`. */
export function scheduledCharges(
  items: RecurringItem[],
  after: ISODate,
  until: ISODate,
): ScheduledCharge[] {
  const out: ScheduledCharge[] = [];
  for (const item of activeRecurring(items)) {
    const anchor = dayOf(item.nextDate);
    let date = item.nextDate;
    // A slightly overdue charge is still expected; schedule it for tomorrow.
    if (date <= after && item.lastDate !== after) {
      const tomorrow = addDays(after, 1);
      if (tomorrow <= until) out.push(toCharge(item, tomorrow));
      date = advance(date, item.frequency, anchor);
    }
    for (; date <= until; date = advance(date, item.frequency, anchor)) {
      if (date > after) out.push(toCharge(item, date));
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function toCharge(item: RecurringItem, date: ISODate): ScheduledCharge {
  return {
    key: item.key,
    name: item.name,
    category: item.category as ExpenseCategory,
    amount: item.amount,
    date,
  };
}

/** Regular income (for example a salary) still expected before `until`. */
export function expectedIncome(
  txs: Transaction[],
  after: ISODate,
  until: ISODate,
): { name: string; amount: number; date: ISODate }[] {
  const out = [];
  for (const group of groupByMerchant(txs, "income", after).values()) {
    const pattern = findPattern(group, false);
    if (!pattern) continue;
    if (pattern.nextDate > after && pattern.nextDate <= until)
      out.push({
        name: group[0].merchant,
        amount: group[group.length - 1].amount,
        date: pattern.nextDate,
      });
  }
  return out;
}

const OVERLAP_GROUPS: { label: string; match: RegExp }[] = [
  {
    label: "Video streaming",
    match: /\b(netflix|hulu|disney|prime video|hbo|max|paramount|peacock|apple tv|hotstar)\b/,
  },
  { label: "Music streaming", match: /\b(spotify|apple music|youtube music|tidal|deezer|gaana|saavn)\b/ },
  { label: "Cloud storage", match: /\b(dropbox|google one|icloud|onedrive|box)\b/ },
  { label: "AI assistants", match: /\b(chatgpt|openai|claude|gemini|copilot|perplexity)\b/ },
  { label: "Fitness", match: /\b(gym|fitness|peloton|strava|classpass|cult)\b/ },
];

export interface Overlap {
  label: string;
  items: RecurringItem[];
  monthlyCost: number;
  /** Monthly cost of everything except the most expensive service in the group. */
  potentialSaving: number;
}

export function findOverlaps(items: RecurringItem[]): Overlap[] {
  const active = activeRecurring(items);
  return OVERLAP_GROUPS.flatMap(({ label, match }) => {
    const hits = active.filter((i) => match.test(i.key));
    if (hits.length < 2) return [];
    const monthlyCost = hits.reduce((s, i) => s + i.monthlyCost, 0);
    return [
      {
        label,
        items: hits,
        monthlyCost,
        potentialSaving: monthlyCost - Math.max(...hits.map((i) => i.monthlyCost)),
      },
    ];
  });
}

export interface RecurringTotals {
  monthly: number;
  annual: number;
  subscriptionsMonthly: number;
  subscriptionsAnnual: number;
  billsMonthly: number;
  count: number;
  subscriptionCount: number;
}

export function recurringTotals(items: RecurringItem[]): RecurringTotals {
  const active = activeRecurring(items);
  const subs = active.filter((i) => i.kind === "subscription");
  const add = (list: RecurringItem[], k: "monthlyCost" | "annualCost") =>
    list.reduce((s, i) => s + i[k], 0);
  return {
    monthly: add(active, "monthlyCost"),
    annual: add(active, "annualCost"),
    subscriptionsMonthly: add(subs, "monthlyCost"),
    subscriptionsAnnual: add(subs, "annualCost"),
    billsMonthly: add(active, "monthlyCost") - add(subs, "monthlyCost"),
    count: active.length,
    subscriptionCount: subs.length,
  };
}
