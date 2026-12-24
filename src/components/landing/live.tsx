"use client";

import { motion, useReducedMotion } from "framer-motion";
import { TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Slider } from "@/components/ui/controls";
import { Skeleton } from "@/components/ui/feedback";
import { createDemoWorkspace } from "@/lib/demo/seed";
import { analyze } from "@/lib/finance/analysis";
import { formatMonth, todayISO } from "@/lib/finance/dates";
import { trajectory } from "@/lib/finance/forecast";
import { formatMoney } from "@/lib/finance/money";
import { compare } from "@/lib/finance/simulator";
import { useHydrated } from "@/lib/store/hooks";

const FOOD = "Food and Dining";
const usd = (v: number, signed = false) => formatMoney(v, "USD", { style: "whole", signed });

let cache: { today: string; ws: ReturnType<typeof createDemoWorkspace>; a: ReturnType<typeof analyze> } | null = null;
function demo() {
  const today = todayISO();
  if (cache?.today !== today) {
    const ws = createDemoWorkspace(today);
    cache = { today, ws, a: analyze(ws, today) };
  }
  return cache;
}

/** The product's core idea, drawn from the same engine and demo data as the app. */
function Forecast() {
  const reduce = useReducedMotion();
  const view = useMemo(() => {
    const { ws, a } = demo();
    const f = a.forecast;
    const c = f.byCategory.find((x) => x.category === FOOD)!;
    const budget = a.budgets.find((b) => b.budget.scope === FOOD)!;
    const points = trajectory(ws.transactions.filter((t) => t.category === FOOD), { ...f, ...c, scheduledItems: [] });
    const max = Math.max(c.high, budget.limit) * 1.08;
    const x = (day: number) => ((day - 1) / (f.daysInMonth - 1)) * 600;
    const y = (v: number) => 260 - (v / max) * 240;
    const path = (list: { day: number; v: number }[]) => list.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)} ${y(p.v).toFixed(1)}`).join("");
    const past = points.filter((p) => p.actual !== null).map((p) => ({ day: p.day, v: p.actual! }));
    const next = points.filter((p) => p.expected !== null);
    return {
      month: formatMonth(f.month).split(" ")[0],
      day: f.daysElapsed,
      actual: path(past),
      expected: path(next.map((p) => ({ day: p.day, v: p.expected! }))),
      band: `${path(next.map((p) => ({ day: p.day, v: p.high! })))}${[...next].reverse().map((p) => `L${x(p.day).toFixed(1)} ${y(p.low!).toFixed(1)}`).join("")}Z`,
      limitY: y(budget.limit),
      now: { x: x(f.daysElapsed), y: y(c.spent) },
      budget,
      c,
      over: c.expected - budget.limit,
      warning: a.warnings.find((w) => w.category === FOOD && w.kind === "budget"),
    };
  }, []);
  const draw = (delay: number, duration: number) => (reduce ? {} : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { delay, duration, ease: "easeInOut" as const } });
  const fade = (delay: number) => (reduce ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay, duration: 0.5 } });
  return (
    <figure className="rounded-3xl border border-line-strong bg-surface p-5 shadow-[0_40px_90px_-45px_rgb(0_0_0/0.9)] light:shadow-card sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">Dining, day {view.day} of {view.month}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{usd(view.c.spent)}</p>
        </div>
        <div className="text-right">
          <p className="text-[13px] text-muted">Heading for</p>
          <motion.p {...fade(1.9)} className="mt-1 text-3xl font-semibold tracking-tight text-negative tabular-nums">{usd(view.c.expected)}</motion.p>
        </div>
      </div>
      <svg viewBox="0 0 600 270" className="mt-5 w-full overflow-visible" role="img" aria-label={`Demo forecast: ${usd(view.c.spent)} spent on dining so far, heading for ${usd(view.c.expected)} against a ${usd(view.budget.limit)} budget.`}>
        <line x1="0" x2="600" y1="260" y2="260" stroke="var(--line-strong)" />
        <line x1="0" x2="600" y1={view.limitY} y2={view.limitY} stroke="var(--warning)" strokeWidth="1.5" />
        <text x="0" y={view.limitY - 10} fill="var(--foreground)" fontSize="15">Budget {usd(view.budget.limit)}</text>
        <motion.path d={view.band} fill="var(--chart-expense)" fillOpacity=".18" {...fade(1.6)} />
        <motion.path d={view.actual} fill="none" stroke="var(--chart-expense)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...draw(0.2, 1.2)} />
        <motion.path d={view.expected} fill="none" stroke="var(--chart-expense)" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 9" {...fade(1.6)} />
        <motion.circle cx={view.now.x} cy={view.now.y} r="6" fill="var(--surface)" stroke="var(--chart-expense)" strokeWidth="3" {...fade(1.3)} />
      </svg>
      {view.warning && (
        <motion.div {...(reduce ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { delay: 2.2, duration: 0.4 } })} className="mt-5 flex gap-3 rounded-2xl border border-warning/35 bg-warning/8 p-4">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <p className="text-sm leading-6">{view.warning.message}</p>
        </motion.div>
      )}
      <figcaption className="mt-4 text-xs text-muted">Calculated live in your browser from synthetic demo data.</figcaption>
    </figure>
  );
}

export function HeroPreview() {
  return useHydrated() ? <Forecast /> : <Skeleton className="h-[30rem] rounded-3xl" />;
}

function Twin() {
  const { baseline } = demo().a;
  const [cut, setCut] = useState(25);
  const r = compare(baseline, { ...baseline, food: Math.round(baseline.food * (1 - cut / 100)) });
  const max = r.simulated.after12;
  return (
    <div className="rounded-3xl border border-line-strong bg-surface p-5 sm:p-8">
      <p className="text-sm text-muted">Cut dining by <span className="font-semibold text-foreground tabular-nums">{cut}%</span></p>
      <Slider className="mt-3" thumbLabel="Cut dining by" valueText={`${cut} percent`} min={0} max={50} step={5} value={[cut]} onValueChange={([v]) => setCut(v)} />
      <p className="mt-8 text-sm text-muted">Difference after 12 months</p>
      <p className="mt-1 text-5xl font-semibold tracking-tight text-positive tabular-nums sm:text-6xl">{usd(r.yearlyGain, true)}</p>
      <dl className="mt-8 space-y-4 text-[13px]">
        {([["Saved at the current pace", r.baseline.after12, "bg-muted/60"], ["Saved in this scenario", r.simulated.after12, "bg-positive"]] as const).map(([label, value, color]) => (
          <div key={label} className="flex flex-wrap justify-between">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium tabular-nums">{usd(value)}</dd>
            <dd aria-hidden className="mt-2 h-2.5 w-full rounded-full bg-foreground/8"><div className={`h-full rounded-full transition-[width] duration-300 ${color}`} style={{ width: `${Math.max(2, (Math.max(0, value) / max) * 100)}%` }} /></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function TwinPreview() {
  return useHydrated() ? <Twin /> : <Skeleton className="h-96 rounded-3xl" />;
}
