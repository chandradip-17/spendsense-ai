"use client";

import { ArrowRight, Banknote, ChevronLeft, ChevronRight, PiggyBank, Plus, Presentation, ReceiptText, ScanLine, ShieldCheck, Target, TrendingDown, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { CashFlowChart, CategoryDonut, Legend } from "@/components/charts";
import { startJudgeDemo } from "@/components/judge/steps";
import { AnimatedMoney, CategoryIcon, Delta, EvidenceList, PageHeader, Sparkline } from "@/components/shared/bits";
import { BUDGET_TONE, SEVERITY_UI } from "@/components/shared/severity";
import { TransactionList } from "@/components/transactions/transaction-list";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { Badge, EmptyState, Meter } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/field";
import { budgetStatus } from "@/lib/finance/budgets";
import { cashFlow, categoryTotals, change, filterRange, monthOverview, monthRange, queryTransactions, totalExpenses, type Granularity } from "@/lib/finance/calculations";
import { addMonthKey, formatMonth, monthOf } from "@/lib/finance/dates";
import { useAnalysis, useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useUi } from "@/lib/store/ui";
import { CATEGORIES, type Category, type MonthKey } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ForecastCard } from "./forecast-card";
import { HealthCard } from "./health-card";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 rounded text-[13px] font-medium text-primary-text hover:underline">
      {children} <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}

function Kpi({ icon: Icon, label, children, delta, spark, color }: { icon: LucideIcon; label: string; children: ReactNode; delta: ReactNode; spark: number[]; color: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        <Icon className="size-4" aria-hidden />
        <h2>{label}</h2>
      </div>
      <p className="mt-2.5 truncate text-[1.65rem] leading-tight font-semibold tracking-tight tabular-nums">{children}</p>
      <div className="mt-1.5 min-h-4">{delta}</div>
      <Sparkline values={spark} color={color} className="mt-3 h-8" />
    </Card>
  );
}

function EarlyWarnings() {
  const { warnings } = useAnalysis();
  const top = warnings.filter((w) => w.severity !== "info").slice(0, 3);
  return (
    <Card className="flex flex-col">
      <CardHeader title="Early warnings" description="Problems to act on before they happen." />
      {top.length ? (
        <ul className="-mx-2 space-y-1">
          {top.map((w) => {
            const { icon: Icon, text, label } = SEVERITY_UI[w.severity];
            return (
              <li key={w.id}>
                <Link href={`/insights#${encodeURIComponent(w.id)}`} className="flex gap-3 rounded-xl px-2 py-2.5 hover:bg-foreground/5">
                  <Icon className={cn("mt-0.5 size-4.5 shrink-0", text)} aria-label={`${label} severity`} />
                  <span>
                    <span className="block text-sm font-medium">{w.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-5 text-muted">{w.message}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <ShieldCheck className="size-7 text-positive" aria-hidden />
          <p className="mt-3 text-sm font-medium">Nothing needs your attention</p>
          <p className="mt-1 max-w-60 text-[13px] leading-5 text-muted">Warnings appear here when a budget or your balance is heading for trouble.</p>
        </div>
      )}
      <div className="mt-auto pt-5">
        <MoreLink href="/insights">See the evidence</MoreLink>
      </div>
    </Card>
  );
}

function FlowCard({ className }: { className?: string }) {
  const { transactions } = useWorkspace();
  const today = useToday();
  const [granularity, setGranularity] = useState<Granularity>("monthly");
  const data = useMemo(() => cashFlow(transactions, granularity, today), [transactions, granularity, today]);
  const span = { daily: "Last 30 days", weekly: "Last 12 weeks", monthly: "Last 6 months" }[granularity];
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title="Income and expenses"
        description={span}
        action={
          <Segmented
            label="Group by"
            value={granularity}
            onChange={setGranularity}
            options={[
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
            ]}
          />
        }
      />
      <div className="min-h-64 flex-1" role="img" aria-label={`Income and expenses, ${span.toLowerCase()}`}>
        <CashFlowChart data={data} granularity={granularity} />
      </div>
      <div className="mt-3">
        <Legend items={[{ label: "Income", color: "var(--chart-income)" }, { label: "Expenses", color: "var(--chart-expense)" }]} />
      </div>
    </Card>
  );
}

function CategoryCard({ month }: { month: MonthKey }) {
  const { transactions } = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const router = useRouter();
  const range = monthRange(month, today);
  const totals = categoryTotals(filterRange(transactions, range));
  const href = (c: Category) => `/transactions?category=${encodeURIComponent(c)}&start=${range.start}&end=${range.end}`;
  return (
    <Card>
      <CardHeader title="Where it went" description="Choose a category to see its transactions." />
      {totals.length ? (
        <>
          <div className="relative mx-auto h-44 w-44">
            <CategoryDonut totals={totals} onSelect={(c) => router.push(href(c))} />
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <span className="text-xs text-muted">Total</span>
              <span className="text-xl font-semibold tracking-tight tabular-nums">{money(totalExpenses(filterRange(transactions, range)), { style: "whole" })}</span>
            </div>
          </div>
          <ul className="-mx-2 mt-4">
            {totals.slice(0, 6).map((t) => (
              <li key={t.category}>
                <Link href={href(t.category)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-foreground/5">
                  <CategoryIcon category={t.category} className="size-7 rounded-lg" />
                  <span className="min-w-0 flex-1 truncate">{t.category}</span>
                  <span className="text-muted tabular-nums">{Math.round(t.share * 100)}%</span>
                  <span className="w-20 text-right font-medium tabular-nums">{money(t.total, { style: "whole" })}</span>
                </Link>
              </li>
            ))}
          </ul>
          {totals.length > 6 && (
            <p className="mt-2 text-xs text-muted">
              And {totals.length - 6} smaller {totals.length === 7 ? "category" : "categories"}. <Link href="/reports" className="text-primary-text underline underline-offset-2">See the full report</Link>
            </p>
          )}
        </>
      ) : (
        <p className="py-16 text-center text-sm text-muted">No expenses in {formatMonth(month)}.</p>
      )}
    </Card>
  );
}

function BudgetCard({ month }: { month: MonthKey }) {
  const ws = useWorkspace();
  const analysis = useAnalysis();
  const today = useToday();
  const money = useMoney();
  const current = month === analysis.month;
  const rows = current ? analysis.budgets : ws.budgets.map((b) => budgetStatus(b, ws.transactions, month, today, null));
  const sorted = [...rows].sort((a, b) => (b.projected ?? b.spent) / b.limit - (a.projected ?? a.spent) / a.limit);
  return (
    <Card className="flex flex-col">
      <CardHeader title="Budgets" description={current ? "The lighter bar shows the month-end projection." : formatMonth(month)} />
      {sorted.length ? (
        <ul className="space-y-5">
          {sorted.slice(0, 5).map((b) => (
            <li key={b.budget.id}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="truncate font-medium">{b.budget.scope === "Total" ? "All spending" : b.budget.scope}</span>
                <span className="shrink-0 text-muted tabular-nums">
                  <span className="text-foreground">{money(b.spent, { style: "whole" })}</span> of {money(b.limit, { style: "whole" })}
                </span>
              </div>
              <Meter className="mt-2" label={`${b.budget.scope} budget`} value={b.used} tone={BUDGET_TONE[b.state]} projected={b.projected === null ? undefined : b.projected / b.limit} />
              {b.projected !== null && b.projected > b.limit && b.spent <= b.limit && (
                <p className="mt-1.5 text-xs text-warning">Heading {money(b.projected - b.limit, { style: "whole" })} over</p>
              )}
              {b.spent > b.limit && <p className="mt-1.5 text-xs text-negative">{money(b.spent - b.limit, { style: "whole" })} over the limit</p>}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Target} title="No budgets yet" action={<Button asChild size="sm"><Link href="/budgets">Create a budget</Link></Button>}>
          Budgets unlock early warnings and your health score.
        </EmptyState>
      )}
      {sorted.length > 0 && (
        <div className="mt-auto pt-5">
          <MoreLink href="/budgets">Manage budgets</MoreLink>
        </div>
      )}
    </Card>
  );
}

function SpotlightCard() {
  const { insights } = useAnalysis();
  const money = useMoney();
  const [index, setIndex] = useState(0);
  const i = insights.length ? index % insights.length : 0;
  const insight = insights[i];
  return (
    <Card className="flex flex-col">
      <CardHeader
        title="Insight spotlight"
        action={
          insights.length > 1 && (
            <div className="-mt-1 -mr-2 flex items-center">
              <Button variant="ghost" size="icon-sm" aria-label="Previous insight" onClick={() => setIndex(i + insights.length - 1)}>
                <ChevronLeft />
              </Button>
              <span className="text-xs text-muted tabular-nums">
                {i + 1} / {insights.length}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Next insight" onClick={() => setIndex(i + 1)}>
                <ChevronRight />
              </Button>
            </div>
          )
        }
      />
      {insight ? (
        <div key={insight.id} className="flex flex-1 animate-fade-in flex-col">
          <h3 className="text-lg leading-snug font-semibold tracking-tight">{insight.title}</h3>
          <p className="mt-2 mb-4 text-sm leading-6 text-muted">{insight.explanation}</p>
          <EvidenceList items={insight.evidence.slice(0, 3)} />
          <p className="mt-4 text-sm leading-6">{insight.action}</p>
          {insight.saving !== null && insight.saving > 0 && (
            <Badge tone="positive" className="mt-3 self-start">
              Could save {money(insight.saving, { style: "whole" })} a month
            </Badge>
          )}
          <div className="mt-auto pt-5">
            <MoreLink href={insight.href}>{insight.hrefLabel}</MoreLink>
          </div>
        </div>
      ) : (
        <p className="py-12 text-center text-sm leading-6 text-muted">Insights appear once there is enough spending to compare. A few weeks is usually enough.</p>
      )}
    </Card>
  );
}

function RecentCard() {
  const { transactions } = useWorkspace();
  const openAdd = useUi((s) => s.openAdd);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const items = useMemo(() => queryTransactions(transactions, { search, category }).slice(0, 7), [transactions, search, category]);
  return (
    <Card>
      <CardHeader
        className="mb-3"
        title="Recent transactions"
        action={
          <div className="flex w-full gap-2 sm:w-auto">
            <Input type="search" aria-label="Search recent transactions" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:w-44" />
            <Select aria-label="Filter by category" className="w-44 shrink-0" value={category} onChange={(e) => setCategory(e.target.value as Category | "all")}>
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </div>
        }
      />
      {items.length ? (
        <TransactionList items={items} />
      ) : (
        <EmptyState icon={ReceiptText} title={transactions.length ? "No matches" : "No transactions yet"} action={!transactions.length && <Button onClick={() => openAdd()}>Add expense</Button>}>
          {transactions.length ? "Try another search or category." : "Your latest activity will show up here."}
        </EmptyState>
      )}
      <div className="mt-3">
        <MoreLink href="/transactions">All transactions</MoreLink>
      </div>
    </Card>
  );
}

export function DashboardView() {
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const router = useRouter();
  const openAdd = useUi((s) => s.openAdd);
  const judging = useUi((s) => s.judgeStep !== null);
  const thisMonth = monthOf(today);
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const month = picked ?? thisMonth;
  const isCurrent = month === thisMonth;

  const months = useMemo(() => {
    const first = ws.transactions.reduce((m, t) => (t.date < m ? t.date : m), today);
    const out: MonthKey[] = [];
    for (let m = thisMonth; m >= monthOf(first) && out.length < 24; m = addMonthKey(m, -1)) out.push(m);
    return out;
  }, [ws.transactions, today, thisMonth]);
  const { current, previous, hasPrevious, spark } = useMemo(() => monthOverview(ws.transactions, ws.settings, month, today), [ws.transactions, ws.settings, month, today]);
  const suffix = isCurrent ? "vs same days last month" : "vs month before";
  const delta = (a: number, b: number) => (hasPrevious ? change(a, b) : null);
  const name = ws.settings.displayName.trim();

  return (
    <>
      <PageHeader
        title={`${greeting()}${name ? `, ${name}` : ""}`}
        description={ws.kind === "demo" ? "You are exploring synthetic demo data. Change anything you like." : "Here is how your money is moving."}
        actions={
          <>
            <Select aria-label="Month" className="w-44" value={month} onChange={(e) => setPicked(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)}
                </option>
              ))}
            </Select>
            {ws.kind === "demo" && !judging && (
              <Button variant="secondary" onClick={() => startJudgeDemo(router)}>
                <Presentation /> Start Judge Demo
              </Button>
            )}
          </>
        }
      />

      {ws.transactions.length === 0 && (
        <Card className="mb-4">
          <EmptyState
            icon={Wallet}
            heading="h2"
            title="Start with a single expense"
            action={
              <>
                <Button onClick={() => openAdd()}><Plus /> Add expense</Button>
                <Button asChild variant="secondary"><Link href="/scanner"><ScanLine /> Scan a receipt</Link></Button>
                <Button asChild variant="secondary"><Link href="/transactions">Import a CSV</Link></Button>
              </>
            }
          >
            Everything on this page is calculated from your own entries. You can switch back to the demo data from the sidebar.
          </EmptyState>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={Banknote} label="Income" spark={spark.income} color="var(--chart-income)" delta={<Delta value={delta(current.income, previous.income)} goodWhen="up" suffix={suffix} />}>
          <AnimatedMoney value={current.income} />
        </Kpi>
        <Kpi icon={TrendingDown} label="Expenses" spark={spark.expenses} color="var(--chart-expense)" delta={<Delta value={delta(current.expenses, previous.expenses)} goodWhen="down" suffix={suffix} />}>
          <AnimatedMoney value={current.expenses} />
        </Kpi>
        <Kpi icon={Wallet} label="Available balance" spark={spark.balance} color="var(--chart-income)" delta={<Delta value={delta(current.balance, previous.balance)} goodWhen="up" suffix={suffix} />}>
          <AnimatedMoney value={current.balance} />
        </Kpi>
        <Kpi
          icon={PiggyBank}
          label="Savings rate"
          spark={spark.savings}
          color="var(--chart-income)"
          delta={
            current.savingsRate === null ? (
              <span className="text-xs text-muted">Needs income this month</span>
            ) : (
              <Delta value={previous.savingsRate === null ? null : current.savingsRate - previous.savingsRate} goodWhen="up" suffix={suffix} points />
            )
          }
        >
          {current.savingsRate === null ? "–" : `${Math.round(current.savingsRate * 100)}%`}
          {current.savingsRate !== null && <span className="ml-2 text-sm font-normal tracking-normal text-muted">{money(current.net, { style: "whole" })} kept</span>}
        </Kpi>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        {isCurrent && (
          <>
            <ForecastCard className="xl:col-span-2" />
            <EarlyWarnings />
          </>
        )}
        <FlowCard className="xl:col-span-2" />
        <CategoryCard month={month} />
        <BudgetCard month={month} />
        <HealthCard />
        <SpotlightCard />
        <div className="xl:col-span-3">
          <RecentCard />
        </div>
      </div>
    </>
  );
}
