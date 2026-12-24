"use client";

import { useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CATEGORY_META, CATEGORY_ORDER } from "@/lib/category-meta";
import type { CategoryTotal, FlowPoint, Granularity } from "@/lib/finance/calculations";
import { formatDate } from "@/lib/finance/dates";
import type { TrajectoryPoint } from "@/lib/finance/forecast";
import { useMoney } from "@/lib/store/hooks";
import type { ExpenseCategory } from "@/lib/types";

const axis = {
  stroke: "var(--muted)",
  tick: { fill: "var(--muted)", fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const;
const grid = <CartesianGrid vertical={false} stroke="var(--chart-grid)" />;
const crosshair = { stroke: "var(--line-strong)", strokeWidth: 1 };

function Tip({ title, rows }: { title: ReactNode; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-40 rounded-xl border border-line-strong bg-elevated px-3 py-2.5 text-xs shadow-xl">
      <p className="mb-1.5 font-medium">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-1.5 text-muted">
            {r.color && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="font-semibold tabular-nums">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Spending so far, then the projected path with its likely range. */
/** The first round number above `max` that splits into four even steps. */
function niceTop(max: number): number {
  const step = Math.max(1, max / 4);
  const unit = 10 ** Math.floor(Math.log10(step));
  return 4 * unit * [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find((n) => n * unit >= step)!;
}

export function TrajectoryChart({ points, limit, limitLabel }: { points: TrajectoryPoint[]; limit: number | null; limitLabel?: string }) {
  const money = useMoney();
  const animate = !useReducedMotion();
  const data = points.map((p) => ({ ...p, range: p.low === null ? null : [p.low, p.high] }));
  const top = Math.max(limit ?? 0, ...points.map((p) => Math.max(p.actual ?? 0, p.high ?? 0)));
  const whole = (v: number) => money(v, { style: "whole" });
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="day" {...axis} minTickGap={24} tickMargin={8} />
        <YAxis {...axis} width={52} domain={[0, niceTop(top)]} tickCount={5} tickFormatter={(v: number) => money(v, { style: "compact" })} />
        <Tooltip
          cursor={crosshair}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as TrajectoryPoint | undefined) : undefined;
            if (!p) return null;
            return (
              <Tip
                title={formatDate(p.date)}
                rows={
                  p.actual !== null
                    ? [{ label: "Spent", value: whole(p.actual), color: "var(--chart-expense)" }]
                    : [
                        { label: "Expected", value: whole(p.expected!), color: "var(--chart-expense)" },
                        { label: "Likely range", value: `${whole(p.low!)} to ${whole(p.high!)}` },
                      ]
                }
              />
            );
          }}
        />
        <Area dataKey="range" stroke="none" fill="var(--chart-expense)" fillOpacity={0.18} isAnimationActive={animate} activeDot={false} />
        {limit !== null && (
          <ReferenceLine
            y={limit}
            stroke="var(--warning)"
            strokeWidth={1.5}
            label={{ value: `${limitLabel ?? "Budget"} ${whole(limit)}`, position: "insideTopLeft", fill: "var(--foreground)", fontSize: 12, dy: -20 }}
          />
        )}
        <Line dataKey="expected" stroke="var(--chart-expense)" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={animate} />
        <Line dataKey="actual" stroke="var(--chart-expense)" strokeWidth={2.5} dot={false} isAnimationActive={animate} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

const flowLabel = (start: string, g: Granularity) =>
  g === "monthly" ? formatDate(start, { month: "short" }) : formatDate(start);

export function CashFlowChart({ data, granularity }: { data: FlowPoint[]; granularity: Granularity }) {
  const money = useMoney();
  const animate = !useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap={granularity === "daily" ? "18%" : "28%"}>
        {grid}
        <XAxis dataKey="start" {...axis} minTickGap={16} tickMargin={8} tickFormatter={(v: string) => flowLabel(v, granularity)} />
        <YAxis {...axis} width={52} tickFormatter={(v: number) => money(v, { style: "compact" })} />
        <Tooltip
          cursor={{ fill: "var(--chart-grid)" }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as FlowPoint | undefined) : undefined;
            if (!p) return null;
            const name = flowLabel(p.start, granularity);
            return (
              <Tip
                title={granularity === "weekly" ? `Week of ${name}` : name}
                rows={[
                  { label: "Income", value: money(p.income), color: "var(--chart-income)" },
                  { label: "Expenses", value: money(p.expenses), color: "var(--chart-expense)" },
                  { label: "Net", value: money(p.net, { signed: true }) },
                ]}
              />
            );
          }}
        />
        <Bar dataKey="income" fill="var(--chart-income)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={animate} />
        <Bar dataKey="expenses" fill="var(--chart-expense)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={animate} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ totals, onSelect }: { totals: CategoryTotal[]; onSelect: (c: ExpenseCategory) => void }) {
  const money = useMoney();
  const animate = !useReducedMotion();
  const data = [...totals].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart accessibilityLayer={false}>
        <Tooltip
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as CategoryTotal | undefined) : undefined;
            return p ? (
              <Tip
                title={p.category}
                rows={[
                  { label: "Spent", value: money(p.total), color: CATEGORY_META[p.category].color },
                  { label: "Share", value: `${Math.round(p.share * 100)}%` },
                  { label: "Purchases", value: String(p.count) },
                ]}
              />
            ) : null;
          }}
        />
        <Pie
          data={data}
          dataKey="total"
          nameKey="category"
          innerRadius="70%"
          outerRadius="98%"
          startAngle={90}
          endAngle={-270}
          stroke="var(--surface)"
          strokeWidth={2}
          isAnimationActive={animate}
          rootTabIndex={-1}
          onClick={(_, i) => onSelect(data[i].category)}
          className="cursor-pointer"
        >
          {data.map((d) => (
            <Cell key={d.category} fill={CATEGORY_META[d.category].color} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

/** Cumulative savings: today's path against the simulated one. */
export function ScenarioChart({ data }: { data: { month: number; baseline: number; simulated: number }[] }) {
  const money = useMoney();
  const animate = !useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" {...axis} ticks={[0, 3, 6, 9, 12]} tickMargin={8} tickFormatter={(m: number) => (m === 0 ? "Now" : `${m} mo`)} />
        <YAxis {...axis} width={56} tickFormatter={(v: number) => money(v, { style: "compact" })} />
        <ReferenceLine y={0} stroke="var(--line-strong)" />
        <Tooltip
          cursor={crosshair}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as { month: number; baseline: number; simulated: number } | undefined) : undefined;
            return p ? (
              <Tip
                title={p.month === 0 ? "Now" : `After ${p.month} month${p.month === 1 ? "" : "s"}`}
                rows={[
                  { label: "Simulated", value: money(p.simulated, { style: "whole" }), color: "var(--chart-income)" },
                  { label: "Current pace", value: money(p.baseline, { style: "whole" }), color: "var(--muted)" },
                  { label: "Difference", value: money(p.simulated - p.baseline, { style: "whole", signed: true }) },
                ]}
              />
            ) : null;
          }}
        />
        <Line dataKey="baseline" stroke="var(--muted)" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={animate} animationDuration={450} />
        <Line dataKey="simulated" stroke="var(--chart-income)" strokeWidth={2.5} dot={false} isAnimationActive={animate} animationDuration={450} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SavingsChart({ data }: { data: { month: string; net: number; savingsRate: number | null }[] }) {
  const money = useMoney();
  const animate = !useReducedMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        {grid}
        <XAxis dataKey="month" {...axis} tickMargin={8} tickFormatter={(m: string) => formatDate(`${m}-01`, { month: "short" })} />
        <YAxis {...axis} width={56} tickFormatter={(v: number) => money(v, { style: "compact" })} />
        <ReferenceLine y={0} stroke="var(--line-strong)" />
        <Tooltip
          cursor={{ fill: "var(--chart-grid)" }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as { month: string; net: number; savingsRate: number | null } | undefined) : undefined;
            return p ? (
              <Tip
                title={formatDate(`${p.month}-01`, { month: "long", year: "numeric" })}
                rows={[
                  { label: "Saved", value: money(p.net), color: "var(--chart-income)" },
                  { label: "Savings rate", value: p.savingsRate === null ? "No income" : `${Math.round(p.savingsRate * 100)}%` },
                ]}
              />
            ) : null;
          }}
        />
        <Bar dataKey="net" fill="var(--chart-income)" radius={4} maxBarSize={36} isAnimationActive={animate} />
      </BarChart>
    </ResponsiveContainer>
  );
}
