import type { ExpenseCategory, ISODate, Transaction } from "@/lib/types";
import { addDays } from "./dates";
import { median, quantile } from "./stats";

export interface Anomaly {
  tx: Transaction;
  category: ExpenseCategory;
  typical: number;
  /** 90% of the other purchases are at or below this. */
  usualMax: number;
  multiple: number;
  sampleSize: number;
}

const LOOKBACK_DAYS = 120;
const MIN_SAMPLE = 6;

/**
 * A purchase is unusual when it is at least 3× the category's typical (median)
 * purchase and at least 2× the level that 90% of the other purchases stay under.
 * The second test matters for mixed categories: with many small coffees the
 * median is low, and an ordinary grocery run must not count as unusual.
 */
export function detectAnomalies(
  txs: Transaction[],
  recurringIds: ReadonlySet<string>,
  today: ISODate,
): Anomaly[] {
  const since = addDays(today, -LOOKBACK_DAYS);
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.type !== "expense" || recurringIds.has(t.id) || t.date < since || t.date > today) continue;
    const g = groups.get(t.category);
    if (g) g.push(t);
    else groups.set(t.category, [t]);
  }
  const out: Anomaly[] = [];
  for (const [category, group] of groups) {
    if (group.length < MIN_SAMPLE + 1) continue;
    for (const tx of group) {
      const others = group.filter((t) => t !== tx).map((t) => t.amount);
      const typical = median(others);
      const usualMax = quantile(others, 0.9);
      if (tx.amount >= typical * 3 && tx.amount >= usualMax * 2)
        out.push({
          tx,
          category: category as ExpenseCategory,
          typical,
          usualMax,
          multiple: tx.amount / typical,
          sampleSize: others.length,
        });
    }
  }
  return out.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
}
