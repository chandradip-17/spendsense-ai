"use client";

import { ArrowRight, ChevronDown, Lightbulb, MessageCircle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EvidenceList, PageHeader } from "@/components/shared/bits";
import { SEVERITY_UI } from "@/components/shared/severity";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { Badge, EmptyState, type Tone } from "@/components/ui/feedback";
import type { Insight } from "@/lib/finance/insights";
import type { Warning } from "@/lib/finance/warnings";
import { useAnalysis, useMoney } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import { cn, plural } from "@/lib/utils";

function WarningCard({ w, open, onToggle }: { w: Warning; open: boolean; onToggle: () => void }) {
  const { icon: Icon, text, tone, label } = SEVERITY_UI[w.severity];
  const bodyId = `body-${w.id}`;
  return (
    <Card id={w.id} className="scroll-mt-24 p-0 sm:p-0">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={onToggle} className="flex w-full items-start gap-4 rounded-2xl p-5 text-left sm:px-6">
          <Icon className={cn("mt-0.5 size-5 shrink-0", text)} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="font-semibold tracking-tight">{w.title}</span>
              <Badge tone={tone}>{label}</Badge>
            </span>
            <span className="mt-1.5 block text-sm leading-6 font-normal text-muted">{w.message}</span>
          </span>
          <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </h3>
      {open && (
        <div id={bodyId} className="animate-fade-in border-t px-5 py-5 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h4 className="mb-2 text-[13px] font-medium">Evidence</h4>
              <EvidenceList items={w.evidence} />
            </div>
            <div>
              <h4 className="mb-2 text-[13px] font-medium">How this was calculated</h4>
              <ol className="space-y-1.5 text-[13px] leading-5 text-muted tabular-nums">
                {w.calculation.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ol>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/25 bg-primary/7 px-4 py-3.5">
            <div className="min-w-0 flex-1 basis-72">
              <p className="text-sm font-medium">{w.action}</p>
              <p className="mt-0.5 text-[13px] text-muted">{w.impactLabel}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {w.category === "Food and Dining" && w.kind !== "threshold" && (
                <Button asChild size="sm">
                  <Link href="/simulator?preset=dining">Test a cut</Link>
                </Button>
              )}
              <Button asChild size="sm" variant="secondary">
                <Link href={w.href}>{w.hrefLabel}</Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

const PRIORITY: Record<Insight["priority"], { label: string; tone: Tone }> = {
  high: { label: "High priority", tone: "negative" },
  medium: { label: "Medium priority", tone: "warning" },
  low: { label: "Good to know", tone: "neutral" },
};

function InsightCard({ insight: i }: { insight: Insight }) {
  const money = useMoney();
  const p = i.tone === "positive" ? { label: "Good news", tone: "positive" as const } : PRIORITY[i.priority];
  return (
    <Card id={i.id} className="flex scroll-mt-24 flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={p.tone}>{p.label}</Badge>
        {i.category && <Badge>{i.category}</Badge>}
      </div>
      <h3 className="mt-4 text-[17px] leading-snug font-semibold tracking-tight">{i.title}</h3>
      <p className="mt-2 mb-4 text-sm leading-6 text-muted">{i.explanation}</p>
      <EvidenceList items={i.evidence} />
      <p className="mt-4 text-sm leading-6">{i.action}</p>
      {i.saving !== null && i.saving > 0 && (
        <p className="mt-3 rounded-xl bg-positive/9 px-3.5 py-2.5 text-[13px] leading-5">
          <span className="font-semibold text-positive">Could save {money(i.saving, { style: "whole" })} a month.</span> {i.savingBasis}
        </p>
      )}
      <Link href={i.href} className="group mt-auto inline-flex items-center gap-1 self-start pt-5 text-[13px] font-medium text-primary-text hover:underline">
        {i.hrefLabel} <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </Card>
  );
}

const readHash = () => {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return "";
  }
};

export function InsightsView() {
  const { warnings, insights, forecast } = useAnalysis();
  const ask = useUi((s) => s.ask);
  const markSeen = useStore((s) => s.markAlertsSeen);
  const [filter, setFilter] = useState<"all" | "save" | "good">("all");
  // The warning named in the link opens; otherwise the most urgent one does.
  const [opened, setOpened] = useState<string | null>(() => {
    const target = readHash();
    return warnings.some((w) => w.id === target) ? target : (warnings[0]?.id ?? null);
  });

  useEffect(() => {
    const go = () => {
      const id = readHash();
      if (!id) return;
      setOpened(id);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  const toggle = (w: Warning) => {
    setOpened(opened === w.id ? null : w.id);
    markSeen([w.id]);
  };
  const shown = insights.filter((i) => (filter === "save" ? (i.saving ?? 0) > 0 : filter === "good" ? i.tone === "positive" : true));
  const urgent = warnings.filter((w) => w.severity === "critical" || w.severity === "high").length;

  return (
    <>
      <PageHeader
        title="AI Insights"
        description="Every finding is calculated from your transactions and shows its working. An AI model is never the source of a number."
        actions={
          <Button variant="secondary" onClick={() => ask("Why is my spending higher this month?")}>
            <MessageCircle /> Ask Sense AI
          </Button>
        }
      />

      <section aria-labelledby="early-warnings" data-demo="early-warning">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="early-warnings" className="text-lg font-semibold tracking-tight">Early warnings</h2>
          {warnings.length > 0 && (
            <p className="text-[13px] text-muted">
              {urgent ? `${plural(urgent, "needs", "need")} attention now` : "Nothing urgent"}. Based on day {forecast.daysElapsed} of {forecast.daysInMonth}.
            </p>
          )}
        </div>
        {warnings.length ? (
          <div className="space-y-3">
            {warnings.map((w) => (
              <WarningCard key={w.id} w={w} open={opened === w.id} onToggle={() => toggle(w)} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={ShieldCheck} title="No warnings right now">
              {forecast.limitation ?? "Your budgets and upcoming bills are on track. Set a budget for each main category to widen the coverage."}
            </EmptyState>
          </Card>
        )}
        {warnings.length > 0 && forecast.limitation && <p className="mt-3 text-[13px] text-muted">{forecast.limitation}</p>}
      </section>

      <section aria-labelledby="patterns" className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="patterns" className="text-lg font-semibold tracking-tight">Patterns in your spending</h2>
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "save", label: "Ways to save" },
              { value: "good", label: "Good news" },
            ]}
          />
        </div>
        {shown.length ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {shown.map((i) => (
              <InsightCard key={i.id} insight={i} />
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState icon={Lightbulb} title={insights.length ? "Nothing in this group" : "Not enough data yet"}>
              {insights.length ? "Choose All to see every pattern." : "Patterns need a few weeks of spending to compare. Import a CSV to get there faster."}
            </EmptyState>
          </Card>
        )}
      </section>
    </>
  );
}
