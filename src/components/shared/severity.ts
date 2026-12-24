import { CircleAlert, Info, OctagonAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Tone } from "@/components/ui/feedback";
import type { BudgetStatus } from "@/lib/finance/budgets";
import type { Severity } from "@/lib/finance/warnings";

export const SEVERITY_UI: Record<Severity, { label: string; icon: LucideIcon; tone: Tone; text: string }> = {
  critical: { label: "Critical", icon: OctagonAlert, tone: "negative", text: "text-negative" },
  high: { label: "High", icon: TriangleAlert, tone: "negative", text: "text-negative" },
  medium: { label: "Medium", icon: CircleAlert, tone: "warning", text: "text-warning" },
  info: { label: "For information", icon: Info, tone: "neutral", text: "text-muted" },
};

export const BUDGET_TONE: Record<BudgetStatus["state"], Tone> = { ok: "positive", watch: "warning", risk: "warning", over: "negative" };
