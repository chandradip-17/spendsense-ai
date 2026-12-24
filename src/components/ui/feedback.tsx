import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "primary" | "positive" | "warning" | "negative";

const TONES: Record<Tone, string> = {
  neutral: "bg-foreground/7 text-muted",
  primary: "bg-primary/14 text-primary-text",
  positive: "bg-positive/12 text-positive",
  warning: "bg-warning/12 text-warning",
  negative: "bg-negative/12 text-negative",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3.5", TONES[tone], className)}
      {...props}
    />
  );
}

/** Usage meter. The marker shows where spending would be at an even pace. */
export function Meter({
  value,
  tone = "primary",
  marker,
  projected,
  label,
  className,
}: {
  value: number;
  tone?: Tone;
  marker?: number;
  projected?: number;
  label: string;
  className?: string;
}) {
  const fill = { neutral: "bg-muted", primary: "bg-primary", positive: "bg-positive", warning: "bg-warning", negative: "bg-negative" }[tone];
  const pct = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(1, value) * 100)}
      aria-valuetext={`${Math.round(value * 100)}% used`}
      className={cn("relative h-2 rounded-full bg-foreground/10", className)}
    >
      {projected !== undefined && projected > value && (
        <span className={cn("absolute inset-y-0 left-0 rounded-full opacity-30", fill)} style={{ width: pct(projected) }} />
      )}
      <span className={cn("absolute inset-y-0 left-0 rounded-full transition-[width] duration-500", fill)} style={{ width: pct(value) }} />
      {marker !== undefined && marker > 0 && marker < 1 && (
        <span className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground/70" style={{ left: pct(marker) }} />
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-shimmer rounded-xl bg-[linear-gradient(90deg,var(--line)_25%,var(--line-strong)_50%,var(--line)_75%)] bg-[length:200%_100%]",
        className,
      )}
    />
  );
}

export function EmptyState({ icon: Icon, title, heading: Heading = "h3", children, action }: { icon: LucideIcon; title: string; heading?: "h2" | "h3"; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-primary/12 text-primary-text">
        <Icon className="size-5" aria-hidden />
      </span>
      <Heading className="mt-4 font-semibold tracking-tight">{title}</Heading>
      {children && <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted">{children}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
