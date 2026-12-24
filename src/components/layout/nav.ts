import {
  ChartColumn,
  LayoutDashboard,
  Lightbulb,
  ReceiptText,
  Repeat,
  ScanLine,
  Settings,
  SlidersHorizontal,
  Target,
  type LucideIcon,
} from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ReceiptText },
  { href: "/insights", label: "AI Insights", icon: Lightbulb },
  { href: "/scanner", label: "Receipt Scanner", icon: ScanLine },
  { href: "/budgets", label: "Budgets", icon: Target },
  { href: "/subscriptions", label: "Subscriptions", icon: Repeat },
  { href: "/simulator", label: "Financial Simulator", icon: SlidersHorizontal },
  { href: "/reports", label: "Reports", icon: ChartColumn },
  { href: "/settings", label: "Settings", icon: Settings },
];
