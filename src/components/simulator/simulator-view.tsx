"use client";

import { ArrowRight, RotateCcw, Save, Target, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";
import { Legend, ScenarioChart } from "@/components/charts";
import { AnimatedMoney, PageHeader } from "@/components/shared/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Slider, Switch } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { suggestBudgets, tidy } from "@/lib/finance/budgets";
import { formatDate } from "@/lib/finance/dates";
import { minorFactor, parseAmount, toMajor } from "@/lib/finance/money";
import { applyPreset, compare, PRESETS, SPEND_CATEGORY, SPEND_KEYS, SPEND_LABELS, spendKeyFor, type Comparison, type PresetId, type SpendKey } from "@/lib/finance/simulator";
import { useAnalysis, useDemoCommand, useMoney, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import type { ExpenseCategory, ScenarioInputs } from "@/lib/types";
import { cn, plural } from "@/lib/utils";

type InputKey = keyof ScenarioInputs;

function AmountControl({ label, value, baseline, max, onChange, invertTone }: { label: string; value: number; baseline: number; max: number; onChange: (v: number) => void; invertTone?: boolean }) {
  const { settings } = useWorkspace();
  const money = useMoney();
  const currency = settings.baseCurrency;
  const factor = minorFactor(currency);
  const [text, setText] = useState<string | null>(null);
  const delta = value - baseline;
  const good = invertTone ? delta > 0 : delta < 0;
  const step = Math.max(factor, Math.round(max / factor / 200) * factor);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">{label}</span>
        <span className="flex items-center gap-2.5">
          {delta !== 0 && <span className={cn("text-xs font-medium tabular-nums", good ? "text-positive" : "text-negative")}>{money(delta, { style: "whole", signed: true })}</span>}
          <Input
            aria-label={`${label}, ${currency} a month`}
            inputMode="decimal"
            className="h-8 w-24 rounded-lg text-right font-medium tabular-nums"
            value={text ?? String(Math.round(toMajor(value, currency)))}
            onChange={(e) => {
              setText(e.target.value);
              const parsed = e.target.value.trim() === "0" ? 0 : parseAmount(e.target.value, currency);
              if (parsed !== null) onChange(parsed);
            }}
            onBlur={() => setText(null)}
          />
        </span>
      </div>
      <Slider
        className="mt-1.5"
        thumbLabel={label}
        valueText={`${money(value, { style: "whole" })} a month`}
        min={0}
        max={Math.max(max, value)}
        step={step}
        marker={baseline / Math.max(max, value, 1)}
        value={[value]}
        onValueChange={([v]) => {
          setText(null);
          onChange(v);
        }}
      />
    </div>
  );
}

function Results({ result: r, target }: { result: Comparison; target: number }) {
  const money = useMoney();
  const whole = { style: "whole" } as const;
  const gain = r.yearlyGain;
  const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
  const rows: [string, string, string][] = [
    ["Monthly expenses", money(r.baseline.expenses, whole), money(r.simulated.expenses, whole)],
    ["Monthly savings", money(r.baseline.savings, whole), money(r.simulated.savings, whole)],
    ["Savings rate", pct(r.baseline.savingsRate), pct(r.simulated.savingsRate)],
    ["After 3 months", money(r.baseline.after3, whole), money(r.simulated.after3, whole)],
    ["After 6 months", money(r.baseline.after6, whole), money(r.simulated.after6, whole)],
    ["After 12 months", money(r.baseline.after12, whole), money(r.simulated.after12, whole)],
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">Difference after 12 months</p>
          <p className={cn("mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl", gain > 0 && "text-positive", gain < 0 && "text-negative")}>
            <AnimatedMoney value={gain} options={{ style: "whole", signed: true }} />
          </p>
          <p className="mt-1.5 text-[13px] text-muted">
            {r.monthlyGain === 0 ? "Move a slider or pick a preset to begin." : `${money(Math.abs(r.monthlyGain), whole)} ${r.monthlyGain > 0 ? "more" : "less"} saved each month`}
          </p>
        </div>
        <Badge tone={r.meetsTarget ? "positive" : "warning"}>
          {r.meetsTarget ? `Meets your ${money(target, whole)} target` : `${money(r.targetGap, whole)} a month short of target`}
        </Badge>
      </div>
      <div className="mt-6 h-60" role="img" aria-label={`Cumulative savings over 12 months: ${money(r.simulated.after12, whole)} simulated against ${money(r.baseline.after12, whole)} at the current pace.`}>
        <ScenarioChart data={r.series} />
      </div>
      <div className="mt-3">
        <Legend items={[{ label: "Simulated", color: "var(--chart-income)" }, { label: "Current pace", color: "var(--muted)", dashed: true }]} />
      </div>
      <table className="mt-6 w-full text-[13px]">
        <thead className="text-xs text-muted">
          <tr>
            <th className="pb-2 text-left font-medium">Projection</th>
            <th className="pb-2 text-right font-medium">Current pace</th>
            <th className="pb-2 text-right font-medium">Simulated</th>
          </tr>
        </thead>
        <tbody className="divide-y border-t">
          {rows.map(([label, a, b]) => (
            <tr key={label}>
              <th scope="row" className="py-2.5 text-left font-normal text-muted">{label}</th>
              <td className="py-2.5 text-right tabular-nums">{a}</td>
              <td className={cn("py-2.5 text-right font-semibold tabular-nums", a !== b && "text-primary-text")}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-xs leading-5 text-muted">
        Assumes every month repeats the same income and spending, with no interest, inflation or one-off costs. It is an estimate, not a promise, and it never changes your transactions.
      </p>
    </Card>
  );
}

function BudgetPreview({ inputs, baseline, onClose }: { inputs: ScenarioInputs; baseline: ScenarioInputs; onClose: () => void }) {
  const ws = useWorkspace();
  const { today } = useAnalysis();
  const money = useMoney();
  const saveBudget = useStore((s) => s.saveBudget);
  const currency = ws.settings.baseCurrency;
  const factor = minorFactor(currency);
  // Sliders that map to one category become its budget. "Everything else"
  // spans several categories, so it is scaled across their usual amounts.
  const [rows, setRows] = useState(() => {
    const out: { scope: ExpenseCategory; amount: string; include: boolean; changed: boolean }[] = [];
    for (const key of SPEND_KEYS) {
      if (key === "other") continue;
      if (inputs[key] > 0)
        out.push({ scope: SPEND_CATEGORY[key], amount: String(toMajor(tidy(inputs[key], factor), currency)), include: inputs[key] !== baseline[key], changed: inputs[key] !== baseline[key] });
    }
    const scale = baseline.other > 0 ? inputs.other / baseline.other : 1;
    for (const s of suggestBudgets(ws.transactions, today, factor, 0))
      if (spendKeyFor(s.scope) === "other" && s.average * scale > 0)
        out.push({ scope: s.scope, amount: String(toMajor(tidy(s.average * scale, factor), currency)), include: false, changed: scale !== 1 });
    return out;
  });
  const chosen = rows.filter((r) => r.include);
  const patch = (scope: ExpenseCategory, p: Partial<(typeof rows)[number]>) => setRows((all) => all.map((r) => (r.scope === scope ? { ...r, ...p } : r)));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Create budgets from this scenario"
      description="Check the limits before saving. Categories you changed are already selected."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!chosen.length || chosen.some((r) => parseAmount(r.amount, currency) === null)}
            onClick={() => {
              for (const r of chosen) {
                const existing = ws.budgets.find((b) => b.scope === r.scope);
                saveBudget({ scope: r.scope, amount: parseAmount(r.amount, currency)!, rollover: existing?.rollover ?? false }, existing?.id);
              }
              toast.success(`${plural(chosen.length, "budget")} saved from this scenario`);
              onClose();
            }}
          >
            Save {chosen.length ? plural(chosen.length, "budget") : "budgets"}
          </Button>
        </>
      }
    >
      <ul className="divide-y">
        {rows.map((r) => {
          const existing = ws.budgets.find((b) => b.scope === r.scope);
          return (
            <li key={r.scope} className="flex items-center gap-4 py-3">
              <Switch aria-label={`Include ${r.scope}`} checked={r.include} onCheckedChange={(include) => patch(r.scope, { include })} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{r.scope}</p>
                <p className="text-xs text-muted">{existing ? `Replaces ${money(existing.amount, { style: "whole" })}` : "New budget"}{r.changed && ", changed in this scenario"}</p>
              </div>
              <Input aria-label={`${r.scope} limit in ${currency}`} inputMode="decimal" className="w-28 text-right" value={r.amount} onChange={(e) => patch(r.scope, { amount: e.target.value })} />
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

export function SimulatorView() {
  const { baseline, recurring } = useAnalysis();
  const ws = useWorkspace();
  const money = useMoney();
  const params = useSearchParams();
  const store = useStore();
  const presetParam = params.get("preset");
  const removeKey = params.get("remove");

  const start = (): { inputs: ScenarioInputs; preset: PresetId | "custom" } => {
    const preset = PRESETS.find((p) => p.id === presetParam);
    if (preset) return { inputs: applyPreset(preset.id, baseline), preset: preset.id };
    const item = recurring.find((r) => r.key === removeKey);
    if (item) {
      const key = spendKeyFor(item.category);
      return { inputs: { ...baseline, [key]: Math.max(0, baseline[key] - item.monthlyCost) }, preset: "custom" };
    }
    return { inputs: baseline, preset: "custom" };
  };
  const [state, setState] = useState(start);
  const [linked, setLinked] = useState(`${presetParam}|${removeKey}|${ws.kind}`);
  // A new link (or workspace) opened while this page is showing starts over.
  const link = `${presetParam}|${removeKey}|${ws.kind}`;
  if (link !== linked) {
    setLinked(link);
    setState(start());
  }
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [budgeting, setBudgeting] = useState(false);
  const { inputs, preset } = state;
  const deferred = useDeferredValue(inputs);
  const result = useMemo(() => compare(baseline, deferred), [baseline, deferred]);
  const removed = recurring.find((r) => r.key === removeKey);
  const set = (key: InputKey, value: number) => setState((s) => ({ inputs: { ...s.inputs, [key]: value }, preset: "custom" }));
  const pick = (id: PresetId) => setState({ inputs: applyPreset(id, baseline), preset: id });
  const reset = () => setState({ inputs: baseline, preset: "custom" });
  const changed = result.changes.length > 0;
  const save = (label: string) => {
    store.saveScenario({ name: label, inputs, baseline });
    toast.success(`"${label}" saved`, { description: `${money(compare(baseline, inputs).yearlyGain, { style: "whole", signed: true })} after 12 months` });
  };

  useDemoCommand("simulate-dining", () => pick("dining"));
  useDemoCommand("save-scenario", () => save("Cut dining by 25%"));

  const cap = (key: SpendKey | "income" | "savingsTarget") => {
    const floor = 100 * minorFactor(ws.settings.baseCurrency);
    const base = key === "savingsTarget" ? Math.max(baseline.income * 0.5, baseline.savingsTarget * 1.5) : baseline[key] * 2;
    return Math.ceil(Math.max(base, floor) / floor) * floor;
  };

  return (
    <>
      <PageHeader
        title="Financial Simulator"
        description="Your Financial Digital Twin: a copy of your typical month that you can change safely to see where it leads."
        actions={
          <>
            <Button variant="ghost" disabled={!changed && inputs.savingsTarget === baseline.savingsTarget} onClick={reset}><RotateCcw /> Reset scenario</Button>
            <Button variant="secondary" disabled={!changed} onClick={() => { setName(PRESETS.find((p) => p.id === preset)?.label ?? ""); setNaming(true); }}><Save /> Save scenario</Button>
            <Button disabled={!changed} onClick={() => setBudgeting(true)}><Target /> Create budget from scenario</Button>
          </>
        }
      />
      <div role="group" aria-label="Presets" className="mb-5 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            title={p.description}
            aria-pressed={preset === p.id}
            onClick={() => pick(p.id)}
            className={cn("h-9 rounded-full border px-4 text-[13px] font-medium transition-colors", preset === p.id ? "border-primary bg-primary/16 text-foreground" : "border-line-strong text-muted hover:text-foreground")}
          >
            {p.label}
          </button>
        ))}
        <span className={cn("inline-flex h-9 items-center rounded-full border border-dashed px-4 text-[13px] font-medium", preset === "custom" ? "border-primary text-foreground" : "border-line-strong text-muted")}>
          Custom scenario
        </span>
      </div>
      {removed && preset === "custom" && result.changes.length === 1 && (
        <p className="mb-5 rounded-xl border border-primary/25 bg-primary/7 px-4 py-3 text-sm">
          Showing your month without {removed.name}, which costs {money(removed.monthlyCost)} a month.
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" data-demo="twin">
        <Card>
          <CardHeader title="A typical month" description="Starts from your recent pace. The tick marks where you are today." />
          <div className="space-y-5">
            <AmountControl label="Monthly income" value={inputs.income} baseline={baseline.income} max={cap("income")} onChange={(v) => set("income", v)} invertTone />
            <div className="border-t" />
            {SPEND_KEYS.map((key) => (
              <AmountControl key={key} label={SPEND_LABELS[key]} value={inputs[key]} baseline={baseline[key]} max={cap(key)} onChange={(v) => set(key, v)} />
            ))}
            <div className="border-t" />
            <AmountControl label="Savings target" value={inputs.savingsTarget} baseline={baseline.savingsTarget} max={cap("savingsTarget")} onChange={(v) => set("savingsTarget", v)} invertTone />
          </div>
        </Card>
        <Results result={result} target={inputs.savingsTarget} />
      </div>

      <Card className="mt-4">
        <CardHeader title="Saved scenarios" />
        {ws.scenarios.length ? (
          <ul className="divide-y">
            {ws.scenarios.map((s) => {
              const c = compare(s.baseline, s.inputs);
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="text-xs leading-5 text-muted">{c.changes.map((x) => `${x.label} ${money(x.delta, { style: "whole", signed: true })}`).join(", ")}. Saved {formatDate(s.createdAt.slice(0, 10))}</p>
                  </div>
                  <span className={cn("text-sm font-semibold tabular-nums", c.yearlyGain >= 0 ? "text-positive" : "text-negative")}>{money(c.yearlyGain, { style: "whole", signed: true })} a year</span>
                  <Button size="sm" variant="secondary" onClick={() => { setState({ inputs: s.inputs, preset: "custom" }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Open <ArrowRight /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => { store.deleteScenario(s.id); toast("Scenario deleted", { action: { label: "Undo", onClick: () => useStore.getState().saveScenario(s) } }); }}><Trash2 /></Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Save a scenario to compare it later.</p>
        )}
      </Card>

      {naming && (
        <Dialog
          open
          onOpenChange={setNaming}
          title="Save scenario"
          footer={
            <>
              <Button variant="secondary" onClick={() => setNaming(false)}>Cancel</Button>
              <Button type="submit" form="scenario-form" disabled={!name.trim()}>Save scenario</Button>
            </>
          }
        >
          <form id="scenario-form" onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; save(name.trim()); setNaming(false); }}>
            <Field label="Name">{(p) => <Input {...p} autoFocus maxLength={60} placeholder="For example, Holiday fund" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          </form>
        </Dialog>
      )}
      {budgeting && <BudgetPreview inputs={inputs} baseline={baseline} onClose={() => setBudgeting(false)} />}
    </>
  );
}
