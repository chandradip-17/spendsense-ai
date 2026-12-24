"use client";

import { Pencil, Plus, RotateCw, Sparkles, Target, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { BUDGET_TONE } from "@/components/shared/severity";
import { CategoryIcon, PageHeader } from "@/components/shared/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented, Switch } from "@/components/ui/controls";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState, Meter } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { suggestBudgets, type BudgetStatus } from "@/lib/finance/budgets";
import { minorFactor, parseAmount, toInputText } from "@/lib/finance/money";
import { useAnalysis, useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { EXPENSE_CATEGORIES, type Budget, type BudgetScope } from "@/lib/types";
import { plural } from "@/lib/utils";

const scopeName = (s: BudgetScope) => (s === "Total" ? "All spending" : s);
const STATE_LABEL: Record<BudgetStatus["state"], string> = { ok: "On track", watch: "Close to the limit", risk: "At risk", over: "Over the limit" };

function BudgetForm({ budget, initialScope, onClose }: { budget: Budget | null; initialScope?: BudgetScope; onClose: () => void }) {
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const saveBudget = useStore((s) => s.saveBudget);
  const currency = ws.settings.baseCurrency;
  const free = (["Total", ...EXPENSE_CATEGORIES] as BudgetScope[]).filter((s) => s === budget?.scope || !ws.budgets.some((b) => b.scope === s));
  const [scope, setScope] = useState<BudgetScope>(budget?.scope ?? (initialScope && free.includes(initialScope) ? initialScope : (free.find((s) => s !== "Total") ?? free[0])));
  const suggestion = suggestBudgets(ws.transactions, today, minorFactor(currency), 0).find((s) => s.scope === scope);
  const [amount, setAmount] = useState(budget ? toInputText(budget.amount, currency) : "");
  const [rollover, setRollover] = useState(budget?.rollover ?? false);
  const [error, setError] = useState("");
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={budget ? "Edit budget" : "Create budget"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="budget-form">{budget ? "Save changes" : "Create budget"}</Button>
        </>
      }
    >
      <form
        id="budget-form"
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const value = parseAmount(amount, currency);
          if (value === null) return setError("Enter an amount greater than zero.");
          saveBudget({ scope, amount: value, rollover }, budget?.id);
          toast.success(`${scopeName(scope)} budget ${budget ? "updated" : "created"}`);
          onClose();
        }}
      >
        <Field label="Applies to">
          {(p) => (
            <Select {...p} value={scope} disabled={!!budget} onChange={(e) => setScope(e.target.value as BudgetScope)}>
              {free.map((s) => (
                <option key={s} value={s}>{scopeName(s)}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={`Monthly limit (${currency})`} error={error}>
          {(p) => (
            <Input {...p} autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} className="text-base font-semibold" />
          )}
        </Field>
        {suggestion && (
          <button type="button" onClick={() => { setAmount(toInputText(suggestion.amount, currency)); setError(""); }} className="flex w-full items-center justify-between gap-3 rounded-xl border bg-sunken px-3.5 py-3 text-left text-[13px] hover:border-primary/50">
            <span>
              You usually spend {money(suggestion.average, { style: "whole" })} a month
              <span className="block text-xs text-muted">{suggestion.reason}</span>
            </span>
            <span className="shrink-0 font-medium text-primary-text">Use {money(suggestion.amount, { style: "whole" })}</span>
          </button>
        )}
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>
            Roll over what I do not use
            <span className="block text-xs text-muted">Adds last month&apos;s unused amount to this month&apos;s limit</span>
          </span>
          <Switch checked={rollover} onCheckedChange={setRollover} />
        </label>
      </form>
    </Dialog>
  );
}

type Draft = { scope: BudgetScope; amount: string; include: boolean; reason: string; average: number };

function SuggestDialog({ onClose }: { onClose: () => void }) {
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const saveBudget = useStore((s) => s.saveBudget);
  const currency = ws.settings.baseCurrency;
  const build = (cut: string): Draft[] =>
    suggestBudgets(ws.transactions, today, minorFactor(currency), Number(cut)).map((s) => ({
      scope: s.scope,
      amount: toInputText(s.amount, currency),
      include: !ws.budgets.some((b) => b.scope === s.scope),
      reason: s.reason,
      average: s.average,
    }));
  const [cut, setCut] = useState("0");
  const [rows, setRows] = useState<Draft[]>(() => build("0"));
  const patch = (scope: BudgetScope, p: Partial<Draft>) => setRows((r) => r.map((x) => (x.scope === scope ? { ...x, ...p } : x)));
  const chosen = rows.filter((r) => r.include);
  const invalid = chosen.some((r) => parseAmount(r.amount, currency) === null);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Suggested budgets"
      description="Calculated from your own spending. Edit any amount, then choose which to save."
      className="sm:w-[min(94vw,42rem)]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!chosen.length || invalid}
            onClick={() => {
              for (const r of chosen) {
                const existing = ws.budgets.find((b) => b.scope === r.scope);
                saveBudget({ scope: r.scope, amount: parseAmount(r.amount, currency)!, rollover: existing?.rollover ?? false }, existing?.id);
              }
              toast.success(`${plural(chosen.length, "budget")} saved`);
              onClose();
            }}
          >
            Save {chosen.length ? plural(chosen.length, "budget") : "budgets"}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm">Aim for</span>
        <Segmented
          label="Savings aim"
          value={cut}
          onChange={(v) => { setCut(v); setRows(build(v)); }}
          options={[{ value: "0", label: "My usual level" }, { value: "0.1", label: "10% less" }, { value: "0.2", label: "20% less" }]}
        />
      </div>
      <ul className="divide-y">
        {rows.map((r) => {
          const existing = ws.budgets.find((b) => b.scope === r.scope);
          return (
            <li key={r.scope} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <Switch aria-label={`Include ${r.scope}`} checked={r.include} onCheckedChange={(include) => patch(r.scope, { include })} />
              <div className="min-w-40 flex-1">
                <p className="text-sm font-medium">{r.scope}</p>
                <p className="text-xs leading-5 text-muted">
                  Average {money(r.average, { style: "whole" })}. {r.reason}
                  {existing && ` Replaces your ${money(existing.amount, { style: "whole" })} budget.`}
                </p>
              </div>
              <Input aria-label={`${r.scope} amount in ${currency}`} aria-invalid={parseAmount(r.amount, currency) === null || undefined} inputMode="decimal" className="w-28 text-right" value={r.amount} onChange={(e) => patch(r.scope, { amount: e.target.value })} />
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

function BudgetCard({ status: b, onEdit, onDelete }: { status: BudgetStatus; onEdit: () => void; onDelete: () => void }) {
  const { month, today, forecast } = useAnalysis();
  const money = useMoney();
  const whole = (v: number) => money(v, { style: "whole" });
  const { scope } = b.budget;
  const paceGap = b.spent - b.paceTarget;
  const perDay = forecast.daysRemaining > 0 ? Math.max(0, b.remaining) / forecast.daysRemaining : 0;
  return (
    <Card>
      <div className="flex items-start gap-3">
        {scope === "Total" ? (
          <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-primary/14 text-primary-text"><Target className="size-4.5" /></span>
        ) : (
          <CategoryIcon category={scope} />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{scopeName(scope)}</h2>
          <p className="text-[13px] text-muted">
            {whole(b.budget.amount)} a month
            {b.rolledOver > 0 && ` plus ${whole(b.rolledOver)} rolled over`}
          </p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${scopeName(scope)} budget`} onClick={onEdit}><Pencil /></Button>
        <Button variant="ghost" size="icon-sm" className="-ml-2 hover:text-negative" aria-label={`Delete ${scopeName(scope)} budget`} onClick={onDelete}><Trash2 /></Button>
      </div>
      <div className="mt-5 flex items-end justify-between gap-3">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">
          {whole(Math.abs(b.remaining))}
          <span className="ml-1.5 text-sm font-normal tracking-normal text-muted">{b.remaining >= 0 ? "left" : "over"}</span>
        </p>
        <Badge tone={BUDGET_TONE[b.state]}>{STATE_LABEL[b.state]}</Badge>
      </div>
      <Meter className="mt-4" label={`${scopeName(scope)} budget`} value={b.used} tone={BUDGET_TONE[b.state]} marker={b.paceTarget / b.limit} projected={b.projected === null ? undefined : b.projected / b.limit} />
      <dl className="mt-4 grid grid-cols-3 gap-3 text-[13px]">
        {[
          ["Spent", `${whole(b.spent)} (${Math.round(b.used * 100)}%)`],
          ["Against pace", paceGap === 0 ? "Even" : `${whole(Math.abs(paceGap))} ${paceGap > 0 ? "ahead" : "behind"}`],
          ["Projected", b.projected === null ? "–" : whole(b.projected)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted">{k}</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-xs text-muted">
        <span>
          {b.remaining <= 0
            ? "No room left this month."
            : forecast.daysRemaining > 0
              ? `${money(perDay)} a day keeps you within the limit.`
              : "Last day of the month."}
          {b.budget.rollover && <RotateCw className="ml-1.5 inline size-3" aria-label="Rollover on" />}
        </span>
        <Link className="font-medium text-primary-text hover:underline" href={scope === "Total" ? `/transactions?type=expense&start=${month}-01&end=${today}` : `/transactions?category=${encodeURIComponent(scope)}&start=${month}-01&end=${today}`}>
          Transactions
        </Link>
      </div>
    </Card>
  );
}

export function BudgetsView() {
  const { budgets, forecast } = useAnalysis();
  const { transactions } = useWorkspace();
  const money = useMoney();
  const store = useStore();
  const [form, setForm] = useState<{ budget: Budget | null; scope?: BudgetScope } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [removing, setRemoving] = useState<Budget | null>(null);
  const covered = new Set(budgets.map((b) => b.budget.scope));
  const uncovered = forecast.byCategory.filter((c) => !covered.has(c.category) && c.spent > 0).slice(0, 4);
  const sorted = [...budgets].sort((a, b) => (b.projected ?? b.spent) / b.limit - (a.projected ?? a.spent) / a.limit);
  const canSuggest = transactions.some((t) => t.type === "expense");
  return (
    <>
      <PageHeader
        title="Budgets"
        description="Set a limit, then see where each category is likely to finish. The tick on each bar marks an even pace."
        actions={
          <>
            <Button variant="secondary" disabled={!canSuggest} onClick={() => setSuggesting(true)}><Sparkles /> Suggest budgets</Button>
            <Button onClick={() => setForm({ budget: null })}><Plus /> Create budget</Button>
          </>
        }
      />
      {sorted.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {sorted.map((b) => (
            <BudgetCard key={b.budget.id} status={b} onEdit={() => setForm({ budget: b.budget })} onDelete={() => setRemoving(b.budget)} />
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={Target}
            heading="h2"
            title="Set your first budget"
            action={
              <>
                <Button onClick={() => setForm({ budget: null })}><Plus /> Create budget</Button>
                {canSuggest && <Button variant="secondary" onClick={() => setSuggesting(true)}><Sparkles /> Suggest budgets</Button>}
              </>
            }
          >
            A budget lets SpendSense warn you before you overspend, not after.
          </EmptyState>
        </Card>
      )}
      {uncovered.length > 0 && sorted.length > 0 && (
        <Card className="mt-4">
          <h2 className="text-[15px] font-semibold">Spending without a budget</h2>
          <ul className="mt-3 divide-y">
            {uncovered.map((c) => (
              <li key={c.category} className="flex items-center gap-3 py-3">
                <CategoryIcon category={c.category} className="size-9" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{c.category}</p>
                  <p className="text-xs text-muted">{money(c.spent, { style: "whole" })} so far, {money(c.expected, { style: "whole" })} expected</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setForm({ budget: null, scope: c.category })}>Add budget</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {form && <BudgetForm budget={form.budget} initialScope={form.scope} onClose={() => setForm(null)} />}
      {suggesting && <SuggestDialog onClose={() => setSuggesting(false)} />}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Delete this budget?"
        description={removing && `Warnings for ${scopeName(removing.scope)} will stop. Your transactions are not affected.`}
        confirmLabel="Delete"
        onConfirm={() => {
          if (!removing) return;
          store.deleteBudget(removing.id);
          toast("Budget deleted");
        }}
      />
    </>
  );
}
