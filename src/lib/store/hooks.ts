"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { analyze, type Analysis } from "@/lib/finance/analysis";
import { todayISO } from "@/lib/finance/dates";
import { formatMoney, type FormatOptions } from "@/lib/finance/money";
import type { ISODate, Workspace } from "@/lib/types";
import { useStore } from "./store";
import { useUi, type DemoCommand } from "./ui";

const noop = () => () => {};

/** False during server rendering and hydration, true afterwards. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}

function subscribeToDay(notify: () => void) {
  const timer = setInterval(notify, 60_000);
  document.addEventListener("visibilitychange", notify);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", notify);
  };
}

/** Today's local date. Re-renders when the day changes. */
export function useToday(): ISODate {
  return useSyncExternalStore(subscribeToDay, todayISO, todayISO);
}

export function useWorkspace(): Workspace {
  return useStore((s) => s.workspaces[s.active]);
}

let cached: { ws: Workspace; today: ISODate; result: Analysis } | null = null;

/** One analysis per workspace version, shared by every component. */
export function getAnalysis(ws: Workspace, today: ISODate): Analysis {
  if (cached?.ws !== ws || cached.today !== today) cached = { ws, today, result: analyze(ws, today) };
  return cached.result;
}

export function useAnalysis(): Analysis {
  return getAnalysis(useWorkspace(), useToday());
}

export function useMoney() {
  const currency = useStore((s) => s.workspaces[s.active].settings.baseCurrency);
  return useCallback(
    (minor: number, options?: FormatOptions) => formatMoney(minor, currency, options),
    [currency],
  );
}

/** Run a presentation-mode command on the page that knows how to do it. */
export function useDemoCommand(id: DemoCommand, handler: () => void) {
  const command = useUi((s) => s.command);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    if (command?.id !== id) return;
    useUi.getState().clearCommand();
    latest.current();
  }, [command, id]);
}
