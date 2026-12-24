"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Legend, TrajectoryChart } from "@/components/charts";
import { Card, CardHeader } from "@/components/ui/card";
import { Tooltip } from "@/components/ui/controls";
import { Badge } from "@/components/ui/feedback";
import { Select } from "@/components/ui/field";
import { trajectory } from "@/lib/finance/forecast";
import { useAnalysis, useMoney, useWorkspace } from "@/lib/store/hooks";
import type { BudgetScope } from "@/lib/types";
import { cn, plural } from "@/lib/utils";

/** Month-end projection for all spending or a single category. */
export function ForecastCard({ className }: { className?: string }) {
  const { transactions } = useWorkspace();
  const { forecast: f, budgets } = useAnalysis();
  const money = useMoney();
  const whole = (v: number) => money(v, { style: "whole" });
  const atRisk = budgets
    .filter((b) => b.state === "over" || b.state === "risk")
    .sort((a, b) => b.projected! - b.limit - (a.projected! - a.limit))[0];
  const [chosen, setChosen] = useState<BudgetScope | null>(null);
  const scope = chosen ?? atRisk?.budget.scope ?? "Total";
  const part = scope === "Total" ? f : f.byCategory.find((c) => c.category === scope);
  const budget = budgets.find((b) => b.budget.scope === scope);

  const points = useMemo(() => {
    const c = scope === "Total" ? f : f.byCategory.find((x) => x.category === scope);
    if (!c) return [];
    return scope === "Total"
      ? trajectory(transactions, f)
      : trajectory(
          transactions.filter((t) => t.category === scope),
          { ...f, ...c, scheduledItems: f.scheduledItems.filter((s) => s.category === scope) },
        );
  }, [scope, f, transactions]);

  const over = budget && part ? part.expected - budget.limit : null;
  return (
    <Card className={className} data-demo="budget-risk">
      <CardHeader
        title="Where this month is heading"
        description={`Day ${f.daysElapsed} of ${f.daysInMonth}. ${plural(f.daysRemaining, "day")} left.`}
        action={
          <Select aria-label="Forecast for" className="w-48" value={scope} onChange={(e) => setChosen(e.target.value as BudgetScope)}>
            <option value="Total">All spending</option>
            {f.byCategory.map((c) => (
              <option key={c.category}>{c.category}</option>
            ))}
          </Select>
        }
      />
      {!part || !points.length ? (
        <p className="py-16 text-center text-sm text-muted">Add a few expenses to see where this month is heading.</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-end gap-x-8 gap-y-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs text-muted">
                Expected by month end
                <Tooltip content="Spent so far, plus known charges still due, plus your everyday pace for the days left.">
                  <button type="button" aria-label="How this is calculated" className="rounded-full">
                    <Info className="size-3.5" />
                  </button>
                </Tooltip>
              </p>
              <p className="mt-0.5 text-3xl font-semibold tracking-tight tabular-nums">{whole(part.expected)}</p>
            </div>
            <div className="pb-1 text-[13px] text-muted">
              Likely between <span className="font-medium text-foreground tabular-nums">{whole(part.low)}</span> and{" "}
              <span className="font-medium text-foreground tabular-nums">{whole(part.high)}</span>
              <br />
              {whole(part.spent)} spent so far
            </div>
            {over !== null && (
              <Badge tone={over > 0 ? "negative" : "positive"} className="mb-1.5">
                {over > 0 ? `${whole(over)} over budget` : `${whole(-over)} under budget`}
              </Badge>
            )}
          </div>
          <div className="h-64" role="img" aria-label={`Projected ${scope === "Total" ? "total" : scope} spending: ${whole(part.spent)} so far, ${whole(part.expected)} expected by month end${budget ? `, against a budget of ${whole(budget.limit)}` : ""}.`}>
            <TrajectoryChart points={points} limit={budget?.limit ?? null} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Legend
              items={[
                { label: "Actual", color: "var(--chart-expense)" },
                { label: "Projected", color: "var(--chart-expense)", dashed: true },
                { label: "Likely range (80%)", color: "var(--chart-expense)", band: true },
                ...(budget ? [{ label: "Budget", color: "var(--warning)" }] : []),
              ]}
            />
            {!budget && (
              <Link href="/budgets" className="text-xs font-medium text-primary-text hover:underline">
                Set a budget for this
              </Link>
            )}
          </div>
          {f.limitation && <p className={cn("mt-4 rounded-xl border bg-sunken px-3.5 py-2.5 text-xs leading-5 text-muted")}>{f.limitation}</p>}
        </>
      )}
    </Card>
  );
}
