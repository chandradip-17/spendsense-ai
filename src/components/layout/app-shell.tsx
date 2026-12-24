"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { loadCharts } from "@/components/charts";
import { CloudSync } from "@/components/shared/cloud-sync";
import { OfflineSupport } from "@/components/shared/offline";
import { PageSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { diffDays } from "@/lib/finance/dates";
import { useHydrated, useToday } from "@/lib/store/hooks";
import { loadOcr } from "@/lib/receipts/ocr";
import { setStorageErrorHandler, useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import { MobileNav, Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

const loadEditor = () => import("@/components/transactions/editor").then((m) => m.TransactionEditor);
const loadAssistant = () => import("@/components/assistant/assistant").then((m) => m.Assistant);
const loadJudgeBar = () => import("@/components/judge/judge-bar").then((m) => m.JudgeBar);
const TransactionEditor = dynamic(loadEditor, { ssr: false });
const Assistant = dynamic(loadAssistant, { ssr: false });
const JudgeBar = dynamic(loadJudgeBar, { ssr: false });
// The bundler builds separate files per importer, so offline support must use these same loaders.
const ON_DEMAND = [loadEditor, loadAssistant, loadJudgeBar, loadCharts, loadOcr];

const COLLAPSE_KEY = "spendsense-sidebar";

function StaleDemoNotice() {
  const today = useToday();
  const { active, demoDate, demoEdited, resetDemo } = useStore();
  const age = diffDays(demoDate, today);
  if (active !== "demo" || !demoEdited || age < 4) return null;
  return (
    <div data-print="hide" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/35 bg-warning/8 px-4 py-3 text-sm">
      <span>This demo data was created {age} days ago, so the current month is incomplete.</span>
      <Button size="sm" variant="secondary" onClick={() => resetDemo()}>
        Refresh demo data
      </Button>
    </div>
  );
}

function ReadyShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const editor = useUi((s) => s.editor);
  const judging = useUi((s) => s.judgeStep !== null);

  useEffect(() => {
    setStorageErrorHandler(() =>
      toast.error("Your browser could not save the latest change.", { id: "storage", description: "Storage may be full or blocked. Export your data to keep it." }),
    );
    return () => setStorageErrorHandler(null);
  }, []);

  return (
    <div className="app-backdrop flex min-h-dvh">
      <a href="#main" className="sr-only z-[80] rounded-lg bg-primary-solid px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Sidebar
        collapsed={collapsed}
        onToggle={() => {
          setCollapsed(!collapsed);
          try {
            localStorage.setItem(COLLAPSE_KEY, collapsed ? "0" : "1");
          } catch {}
        }}
      />
      <MobileNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className={`print-page mx-auto w-full max-w-[1440px] flex-1 px-4 pt-7 sm:px-6 lg:px-8 ${judging ? "pb-64 sm:pb-52" : "pb-28"}`}>
          <StaleDemoNotice />
          {children}
        </main>
      </div>
      {editor && <TransactionEditor key={editor.mode === "edit" ? editor.tx.id : `add-${editor.type}`} editor={editor} />}
      <Assistant />
      {judging && <JudgeBar />}
      <CloudSync />
      <OfflineSupport loaders={ON_DEMAND} />
    </div>
  );
}

/** Data lives in the browser, so the server sends a skeleton and the client fills it. */
export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  if (hydrated) return <ReadyShell>{children}</ReadyShell>;
  return (
    <div className="app-backdrop flex min-h-dvh">
      <div className="hidden w-64 shrink-0 border-r bg-sunken/60 lg:block" />
      <div className="flex-1">
        <div className="h-16 border-b" />
        <div className="mx-auto max-w-[1440px] px-4 pt-7 sm:px-6 lg:px-8">
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}
