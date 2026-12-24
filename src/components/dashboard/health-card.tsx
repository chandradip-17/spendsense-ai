"use client";

import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Meter, type Tone } from "@/components/ui/feedback";
import type { HealthComponent, HealthScore } from "@/lib/finance/health";
import { useAnalysis } from "@/lib/store/hooks";

const toneFor = (share: number): Tone => (share >= 0.8 ? "positive" : share >= 0.5 ? "warning" : "negative");
const ARC = "M 16 92 A 64 64 0 0 1 144 92";

function Gauge({ health }: { health: HealthScore }) {
  const share = health.complete ? health.earned / 100 : 0;
  const color = `var(--${toneFor(health.earned / 100)})`;
  return (
    <div className="relative mx-auto w-52" role="img" aria-label={health.complete ? `Financial health ${health.score} out of 100, ${health.band}` : "Financial health score incomplete"}>
      <svg viewBox="0 0 160 100" aria-hidden>
        <path d={ARC} fill="none" stroke="var(--line-strong)" strokeWidth="10" strokeLinecap="round" />
        {health.complete && (
          <motion.path d={ARC} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" pathLength={100} initial={{ strokeDasharray: "0 200" }} animate={{ strokeDasharray: `${share * 100} 200` }} transition={{ duration: 0.9, ease: "easeOut" }} />
        )}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-4xl font-semibold tracking-tight tabular-nums">{health.score ?? "–"}</p>
        <p className="mt-0.5 text-[13px] text-muted">{health.band}</p>
      </div>
    </div>
  );
}

function Row({ c, detail }: { c: HealthComponent; detail?: boolean }) {
  return (
    <li>
      <div className="flex justify-between gap-3 text-[13px]">
        <span>{c.label}</span>
        <span className="text-muted tabular-nums">{c.points === null ? "Not measured" : `${Math.round(c.points)} / ${c.max}`}</span>
      </div>
      <Meter className="mt-1.5 h-1.5" label={c.label} value={(c.points ?? 0) / c.max} tone={toneFor((c.points ?? 0) / c.max)} />
      {detail && <p className="mt-2 text-xs leading-5 text-muted">{c.detail}</p>}
    </li>
  );
}

export function HealthCard() {
  const { health } = useAnalysis();
  const [open, setOpen] = useState(false);
  const next = health.improvements[0];
  return (
    <Card>
      <CardHeader
        title="Financial health"
        action={
          <Button variant="ghost" size="sm" className="-mt-1 -mr-2" onClick={() => setOpen(true)}>
            How it works
          </Button>
        }
      />
      <Gauge health={health} />
      {!health.complete && (
        <p className="mt-3 text-center text-xs leading-5 text-muted">
          {health.earned} of {health.available} measurable points. The rest needs more data.
        </p>
      )}
      <ul className="mt-6 space-y-3.5">
        {health.components.map((c) => (
          <Row key={c.key} c={c} />
        ))}
      </ul>
      {next && (
        <Link href={next.href} className="group mt-6 flex items-center justify-between gap-3 rounded-xl border bg-sunken px-3.5 py-3 text-[13px] hover:border-line-strong">
          <span>
            <span className="block text-xs text-muted">Biggest opportunity</span>
            {next.action}
          </span>
          <ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      )}
      <Dialog open={open} onOpenChange={setOpen} title="How your score is calculated" description="A wellness indicator made by this app. It is not a credit score and lenders do not use it.">
        <ul className="space-y-6">
          {health.components.map((c) => (
            <Row key={c.key} c={c} detail />
          ))}
        </ul>
      </Dialog>
    </Card>
  );
}
