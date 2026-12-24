"use client";

import { animate, useReducedMotion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { CATEGORY_META } from "@/lib/category-meta";
import type { Category } from "@/lib/types";
import { useMoney } from "@/lib/store/hooks";
import { cn } from "@/lib/utils";
import type { FormatOptions } from "@/lib/finance/money";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{description}</p>}
      </div>
      {actions && <div data-print="hide" className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function CategoryIcon({ category, className }: { category: Category; className?: string }) {
  const { icon: Icon, color } = CATEGORY_META[category];
  return (
    <span
      aria-hidden
      className={cn("grid size-10 shrink-0 place-items-center rounded-xl", className)}
      style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color: `color-mix(in srgb, ${color} 72%, var(--foreground))` }}
    >
      <Icon className="size-[45%]" />
    </span>
  );
}

/** Counts from the previous value to the new one, writing straight to the DOM. */
export function AnimatedMoney({ value, options, className }: { value: number; options?: FormatOptions; className?: string }) {
  const money = useMoney();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(0);
  const style = options?.style;
  const signed = options?.signed;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const write = (v: number) => {
      node.textContent = money(Math.round(v), { style, signed });
    };
    if (reduce) {
      previous.current = value;
      write(value);
      return;
    }
    const controls = animate(previous.current, value, {
      duration: 0.7,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        previous.current = v;
        write(v);
      },
    });
    return () => controls.stop();
  }, [value, money, reduce, style, signed]);
  return (
    <>
      <span ref={ref} aria-hidden className={className} />
      <span className="sr-only">{money(value, options)}</span>
    </>
  );
}

/** Change against a named period. `goodWhen` decides the colour, the arrow shows direction. */
export function Delta({ value, goodWhen, suffix, points }: { value: number | null; goodWhen: "up" | "down"; suffix: string; points?: boolean }) {
  if (value === null || !Number.isFinite(value))
    return <span className="text-xs text-muted">No earlier period to compare</span>;
  const rounded = Math.round(value * 100);
  const good = rounded === 0 ? null : (rounded > 0) === (goodWhen === "up");
  const Icon = rounded === 0 ? Minus : rounded > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="flex items-center gap-1 text-xs text-muted">
      <span className={cn("inline-flex items-center gap-0.5 font-medium", good === true && "text-positive", good === false && "text-negative")}>
        <Icon className="size-3.5" aria-hidden />
        {rounded > 0 ? "+" : ""}
        {rounded}
        {points ? " pts" : "%"}
      </span>
      {suffix}
    </span>
  );
}

export function Sparkline({ values, color, className }: { values: number[]; color: string; className?: string }) {
  if (values.length < 2) return <span className={cn("block h-9", className)} aria-hidden />;
  const w = 100;
  const h = 32;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => [(i / (values.length - 1)) * w, max === min ? h / 2 : h - 3 - ((v - min) / span) * (h - 6)]);
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("h-9 w-full overflow-visible", className)} aria-hidden>
      <path d={`${line}L${w} ${h}L0 ${h}Z`} fill={color} opacity=".12" />
      <path d={line} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

export function EvidenceList({ items }: { items: { label: string; value: string }[] }) {
  return (
    <dl className="divide-y rounded-xl border bg-sunken text-[13px]">
      {items.map((e) => (
        <div key={e.label} className="flex items-baseline justify-between gap-4 px-3.5 py-2">
          <dt className="min-w-0 text-muted">{e.label}</dt>
          <dd className="text-right font-medium tabular-nums">{e.value}</dd>
        </div>
      ))}
    </dl>
  );
}
