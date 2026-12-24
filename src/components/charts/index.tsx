"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/feedback";

/** Recharts is only downloaded by the pages that draw a chart. */
export const loadCharts = () => import("./charts");
const loading = () => <Skeleton className="size-full" />;
export const TrajectoryChart = dynamic(() => loadCharts().then((m) => m.TrajectoryChart), { ssr: false, loading });
export const CashFlowChart = dynamic(() => loadCharts().then((m) => m.CashFlowChart), { ssr: false, loading });
export const CategoryDonut = dynamic(() => loadCharts().then((m) => m.CategoryDonut), { ssr: false, loading });
export const ScenarioChart = dynamic(() => loadCharts().then((m) => m.ScenarioChart), { ssr: false, loading });
export const SavingsChart = dynamic(() => loadCharts().then((m) => m.SavingsChart), { ssr: false, loading });

export { Legend } from "./legend";
