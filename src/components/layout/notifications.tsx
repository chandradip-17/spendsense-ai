"use client";

import { Bell, BellRing } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/controls";
import { SEVERITY_UI } from "@/components/shared/severity";
import { useAnalysis, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { cn } from "@/lib/utils";

export function Notifications() {
  const { warnings } = useAnalysis();
  const seen = useWorkspace().seenAlerts;
  const markSeen = useStore((s) => s.markAlertsSeen);
  const [open, setOpen] = useState(false);
  const unread = warnings.filter((w) => !seen.includes(w.id));
  return (
    <Popover
      label="Notifications"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${unread.length} unread`}>
          {unread.length ? <BellRing /> : <Bell />}
          {unread.length > 0 && (
            <span aria-hidden className="absolute top-1.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-negative px-1 text-[10px] font-bold text-[#2a0a12] light:text-white">
              {unread.length}
            </span>
          )}
        </Button>
      }
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold">Notifications</h2>
        {unread.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => markSeen(unread.map((w) => w.id))}>
            Mark all read
          </Button>
        )}
      </div>
      {warnings.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">Nothing needs your attention.</p>
      ) : (
        <ul className="scrollbar-slim max-h-96 overflow-y-auto p-1.5">
          {warnings.map((w) => {
            const { icon: Icon, text } = SEVERITY_UI[w.severity];
            return (
              <li key={w.id}>
                <Link
                  href={`/insights#${encodeURIComponent(w.id)}`}
                  onClick={() => {
                    markSeen([w.id]);
                    setOpen(false);
                  }}
                  className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-foreground/5"
                >
                  <Icon className={cn("mt-0.5 size-4 shrink-0", text)} aria-hidden />
                  <span className="min-w-0">
                    <span className={cn("block text-[13px] leading-5", seen.includes(w.id) ? "text-muted" : "font-medium")}>{w.title}</span>
                    <span className="block text-xs leading-4 text-muted">{w.impactLabel}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Popover>
  );
}
