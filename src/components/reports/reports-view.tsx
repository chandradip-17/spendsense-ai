"use client";

import { ChartColumn, Download, Printer } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CashFlowChart, Legend, SavingsChart } from "@/components/charts";
import { CategoryIcon, PageHeader } from "@/components/shared/bits";
import { BUDGET_TONE } from "@/components/shared/severity";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { EmptyState, Meter } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { toCsv } from "@/lib/csv";
import type { DateRange } from "@/lib/finance/calculations";
import { addMonthKey, formatDate, formatMonth, isValidISODate, monthEnd, monthOf, monthStart } from "@/lib/finance/dates";
import { toMajor } from "@/lib/finance/money";
import { buildReport, type Report } from "@/lib/finance/reports";
import { useAnalysis, useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { cn, downloadFile, plural } from "@/lib/utils";

type Preset = "month" | "last" | "quarter" | "year" | "custom";

function presetRange(preset: Exclude<Preset, "custom">, today: string): DateRange {
  const month = monthOf(today);
  switch (preset) {
    case "month":
      return { start: monthStart(month), end: today };
    case "last": {
      const last = addMonthKey(month, -1);
      return { start: monthStart(last), end: monthEnd(last) };
    }
    case "quarter":
      return { start: monthStart(addMonthKey(month, -2)), end: today };
    case "year":
      return { start: `${today.slice(0, 4)}-01-01`, end: today };
  }
}

const full = { day: "numeric", month: "short", year: "numeric" } as const;
const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

function Table({ head, children, caption }: { head: string[]; children: ReactNode; caption: string }) {
  return (
    <div className="scrollbar-slim -mx-1 overflow-x-auto px-1">
      <table className="w-full text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-xs text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={cn("pb-2 font-medium whitespace-nowrap", i ? "pl-4 text-right" : "text-left")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y border-t">{children}</tbody>
      </table>
    </div>
  );
}
const Td = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cn("py-2.5 pl-4 text-right whitespace-nowrap tabular-nums", className)}>{children}</td>;

function Summary({ report: r }: { report: Report }) {
  const money = useMoney();
  const whole = (v: number) => money(v, { style: "whole" });
  const c = r.biggestChange;
  return (
    <Card>
      <CardHeader title="Summary" description="Written automatically from the figures in this report." />
      <div className="max-w-3xl space-y-3 text-[15px] leading-7">
        <p>
          You received <strong className="font-semibold">{whole(r.income)}</strong> and spent <strong className="font-semibold">{whole(r.expenses)}</strong>,{" "}
          {r.net >= 0 ? <>keeping <strong className="font-semibold">{whole(r.net)}</strong></> : <>which is <strong className="font-semibold">{whole(-r.net)}</strong> more than came in</>}
          {r.savingsRate !== null && r.net >= 0 && ` (${pct(r.savingsRate)} of income)`}.
          {r.largest && ` ${r.largest.category} was the largest category at ${whole(r.largest.total)}, or ${pct(r.largest.share)} of spending.`}
          {c && c.delta !== 0 && ` The biggest change was ${c.category}, ${c.delta > 0 ? "up" : "down"} ${whole(Math.abs(c.delta))} on the period before.`}
        </p>
      </div>
      {r.actions.length > 0 && (
        <>
          <h3 className="mt-6 text-[13px] font-medium">Suggested next steps</h3>
          <ol className="mt-2 max-w-3xl list-decimal space-y-2 pl-5 text-sm leading-6 marker:text-muted">
            {r.actions.map((a) => <li key={a}>{a}</li>)}
          </ol>
        </>
      )}
    </Card>
  );
}

function reportCsv(r: Report, currency: Parameters<typeof toMajor>[1]): string {
  const n = (v: number) => toMajor(v, currency);
  return toCsv([
    ["SpendSense AI report", r.range.start, r.range.end, currency],
    [],
    ["Summary", "This period", "Previous period"],
    ["Income", n(r.income), n(r.previous.income)],
    ["Expenses", n(r.expenses), n(r.previous.expenses)],
    ["Net", n(r.net), n(r.previous.net)],
    [],
    ["Category", "This period", "Previous period", "Change"],
    ...r.changes.map((c) => [c.category, n(c.current), n(c.previous), n(c.delta)]),
    [],
    ["Merchant", "Total", "Purchases"],
    ...r.merchants.map((m) => [m.merchant, n(m.total), m.count]),
    [],
    ["Month", "Income", "Expenses", "Net"],
    ...r.monthly.map((m) => [m.month, n(m.income), n(m.expenses), n(m.net)]),
  ]);
}

export function ReportsView() {
  const ws = useWorkspace();
  const analysis = useAnalysis();
  const today = useToday();
  const money = useMoney();
  const whole = (v: number) => money(v, { style: "whole" });
  const signed = (v: number) => money(v, { style: "whole", signed: true });
  const [preset, setPreset] = useState<Preset>("month");
  const [custom, setCustom] = useState<DateRange>(() => presetRange("quarter", today));
  const customOk = isValidISODate(custom.start) && isValidISODate(custom.end) && custom.start <= custom.end;
  const chosen = preset === "custom" ? (customOk ? custom : presetRange("month", today)) : presetRange(preset, today);
  const { start, end } = chosen;
  const report = useMemo(() => buildReport(ws, analysis, { start, end }), [ws, analysis, start, end]);
  // A single month has no trend, so the charts always cover six months.
  const trend = useMemo(() => {
    if (report.monthly.length >= 3) return report.monthly;
    return buildReport(ws, analysis, { start: monthStart(addMonthKey(monthOf(end), -5)), end }).monthly;
  }, [report, ws, analysis, end]);
  const r = report;
  const title = `${formatDate(r.range.start, full)} to ${formatDate(r.range.end, full)}`;
  const before = `${formatDate(r.prevRange.start)} to ${formatDate(r.prevRange.end)}`;
  const budgetMonth = formatMonth(monthOf(r.range.end));
  const tiles: [string, string, string][] = [
    ["Income", whole(r.income), whole(r.previous.income)],
    ["Expenses", whole(r.expenses), whole(r.previous.expenses)],
    ["Net", signed(r.net), signed(r.previous.net)],
    ["Savings rate", pct(r.savingsRate), pct(r.previous.savingsRate)],
  ];

  return (
    <>
      <PageHeader
        title="Reports"
        description={title}
        actions={
          <>
            <Button variant="secondary" disabled={!r.count} onClick={() => { downloadFile(`spendsense-report-${r.range.start}-to-${r.range.end}.csv`, `\uFEFF${reportCsv(r, ws.settings.baseCurrency)}`); toast.success("Report exported"); }}>
              <Download /> Export CSV
            </Button>
            <Button variant="secondary" disabled={!r.count} onClick={() => window.print()}><Printer /> Print or save as PDF</Button>
          </>
        }
      />
      <div data-print="hide" className="mb-5 flex flex-wrap items-end gap-4">
        <div className="scrollbar-slim max-w-full overflow-x-auto">
          <Segmented
            label="Period"
            value={preset}
            onChange={setPreset}
            options={[
              { value: "month", label: "This month" },
              { value: "last", label: "Last month" },
              { value: "quarter", label: "3 months" },
              { value: "year", label: "This year" },
              { value: "custom", label: "Custom" },
            ]}
          />
        </div>
        {preset === "custom" && (
          <div className="flex gap-3">
            <Field label="From">{(p) => <Input {...p} type="date" max={today} value={custom.start} onChange={(e) => setCustom({ ...custom, start: e.target.value })} />}</Field>
            <Field label="To" error={customOk ? null : "Choose an end date after the start."}>{(p) => <Input {...p} type="date" max={today} value={custom.end} onChange={(e) => setCustom({ ...custom, end: e.target.value })} />}</Field>
          </div>
        )}
      </div>

      {!r.count ? (
        <Card><EmptyState icon={ChartColumn} heading="h2" title="No transactions in this period">Choose another period, or add some transactions first.</EmptyState></Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <dl className="grid grid-cols-2 gap-6 lg:grid-cols-4">
              {tiles.map(([label, now, prev]) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{now}</dd>
                  <dd className="mt-1 text-xs text-muted tabular-nums">{r.previous.hasData ? `${prev} before` : "No earlier data"}</dd>
                </div>
              ))}
            </dl>
            {r.previous.hasData && <p className="mt-5 border-t pt-4 text-xs text-muted">Compared with {before}.</p>}
          </Card>
          <Summary report={r} />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Income and expenses by month" />
              <div className="h-60" role="img" aria-label="Income and expenses by month">
                <CashFlowChart granularity="monthly" data={trend.map((m) => ({ key: m.month, start: `${m.month}-01`, income: m.income, expenses: m.expenses, net: m.net }))} />
              </div>
              <div className="mt-3"><Legend items={[{ label: "Income", color: "var(--chart-income)" }, { label: "Expenses", color: "var(--chart-expense)" }]} /></div>
            </Card>
            <Card>
              <CardHeader title="Savings by month" />
              <div className="h-60" role="img" aria-label="Net savings by month"><SavingsChart data={trend} /></div>
              <p className="mt-3 text-xs text-muted">Income minus expenses. The latest month may be incomplete.</p>
            </Card>
          </div>
          <Card>
            <CardHeader title="Monthly figures" />
            <Table caption="Monthly income, expenses and savings" head={["Month", "Income", "Expenses", "Net", "Savings rate"]}>
              {trend.map((m) => (
                <tr key={m.month}>
                  <th scope="row" className="py-2.5 text-left font-normal">{formatMonth(m.month)}</th>
                  <Td>{whole(m.income)}</Td><Td>{whole(m.expenses)}</Td><Td>{signed(m.net)}</Td><Td>{pct(m.savingsRate)}</Td>
                </tr>
              ))}
            </Table>
          </Card>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Categories" description={r.previous.hasData ? `Change against ${before}` : undefined} />
              <Table caption="Spending by category" head={["Category", "Spent", "Before", "Change"]}>
                {r.changes.map((c) => (
                  <tr key={c.category}>
                    <th scope="row" className="py-2 text-left font-normal"><span className="flex items-center gap-2.5"><CategoryIcon category={c.category} className="size-7 rounded-lg" />{c.category}</span></th>
                    <Td>{whole(c.current)}</Td>
                    <Td className="text-muted">{whole(c.previous)}</Td>
                    <Td className={cn(c.delta > 0 && "text-negative", c.delta < 0 && "text-positive")}>{signed(c.delta)}{c.growth !== null && c.delta !== 0 && ` (${c.delta > 0 ? "+" : ""}${pct(c.growth)})`}</Td>
                  </tr>
                ))}
              </Table>
            </Card>
            <Card>
              <CardHeader title="Top merchants" />
              <Table caption="Merchants by total spent" head={["Merchant", "Purchases", "Spent", "Share"]}>
                {r.merchants.map((m) => (
                  <tr key={m.key}><th scope="row" className="max-w-48 truncate py-2.5 text-left font-normal">{m.merchant}</th><Td>{m.count}</Td><Td>{whole(m.total)}</Td><Td>{pct(m.share)}</Td></tr>
                ))}
              </Table>
            </Card>
            <Card>
              <CardHeader title="Recurring payments" description={`${whole(r.recurringSpend)} of this period's spending (${pct(r.expenses ? r.recurringSpend / r.expenses : 0)}) was recurring.`} />
              <Table caption="Active recurring payments" head={["Payment", "Monthly", "Yearly"]}>
                {analysis.recurring.filter((i) => i.status !== "dismissed" && i.status !== "canceled").sort((a, b) => b.annualCost - a.annualCost).map((i) => (
                  <tr key={i.key}><th scope="row" className="py-2.5 text-left font-normal">{i.name}</th><Td>{money(i.monthlyCost)}</Td><Td>{whole(i.annualCost)}</Td></tr>
                ))}
              </Table>
            </Card>
            <Card>
              <CardHeader title="Budget performance" description={`${budgetMonth}, up to ${formatDate(r.range.end)}`} />
              {r.budgets.length ? (
                <ul className="space-y-4">
                  {r.budgets.map((b) => (
                    <li key={b.budget.id}>
                      <div className="flex justify-between gap-3 text-[13px]">
                        <span>{b.budget.scope === "Total" ? "All spending" : b.budget.scope}</span>
                        <span className="text-muted tabular-nums">{whole(b.spent)} of {whole(b.limit)} ({pct(b.used)})</span>
                      </div>
                      <Meter className="mt-2" label={`${b.budget.scope} budget`} value={b.used} tone={BUDGET_TONE[b.state]} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">No budgets set. {plural(r.categories.length, "category", "categories")} had spending.</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
