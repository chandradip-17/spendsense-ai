import type { ISODate, MonthKey, Workspace } from "@/lib/types";
import { detectAnomalies, type Anomaly } from "./anomalies";
import { budgetStatus, type BudgetStatus } from "./budgets";
import { monthOf } from "./dates";
import { forecastMonth, type Forecast } from "./forecast";
import { healthScore, type HealthScore } from "./health";
import { buildInsights, type Insight } from "./insights";
import { detectRecurring, recurringTotals, type RecurringItem, type RecurringTotals } from "./recurring";
import { baselineInputs } from "./simulator";
import type { ScenarioInputs } from "@/lib/types";
import { buildWarnings, type Warning } from "./warnings";

export interface Analysis {
  today: ISODate;
  month: MonthKey;
  recurring: RecurringItem[];
  recurringTotals: RecurringTotals;
  recurringIds: ReadonlySet<string>;
  anomalies: Anomaly[];
  forecast: Forecast;
  budgets: BudgetStatus[];
  warnings: Warning[];
  insights: Insight[];
  health: HealthScore;
  baseline: ScenarioInputs;
}

/** Runs the whole deterministic pipeline once. Every screen reads from this. */
export function analyze(ws: Workspace, today: ISODate): Analysis {
  const currency = ws.settings.baseCurrency;
  const recurring = detectRecurring(ws.transactions, ws.subscriptions, today);
  const recurringIds = new Set(
    recurring.filter((r) => r.status !== "dismissed").flatMap((r) => r.txIds),
  );
  const anomalies = detectAnomalies(ws.transactions, recurringIds, today);
  const anomalyIds = new Set(anomalies.map((a) => a.tx.id));
  const forecast = forecastMonth(ws.transactions, { recurring, anomalyIds }, today);
  const month = monthOf(today);
  const budgets = ws.budgets.map((b) => budgetStatus(b, ws.transactions, month, today, forecast));
  const shared = { txs: ws.transactions, budgets, recurring, today, currency };
  return {
    today,
    month,
    recurring,
    recurringTotals: recurringTotals(recurring),
    recurringIds,
    anomalies,
    forecast,
    budgets,
    warnings: buildWarnings({ ...shared, settings: ws.settings, forecast, anomalyIds }),
    insights: buildInsights({ ...shared, anomalies, goals: ws.goals, recurringIds }),
    health: healthScore({ ...shared, goals: ws.goals, recurringIds }),
    baseline: baselineInputs(ws.transactions, forecast, recurring, today),
  };
}
