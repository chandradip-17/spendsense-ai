"use client";

import type { useRouter } from "next/navigation";
import { useStore } from "@/lib/store/store";
import { useUi, type DemoCommand } from "@/lib/store/ui";

export interface JudgeStep {
  href: string;
  /** `data-demo` value of the area to highlight. */
  target: string;
  title: string;
  body: string;
  action?: { label: string; command: DemoCommand; then?: { label: string; command: DemoCommand } };
}

export const JUDGE_STEPS: JudgeStep[] = [
  {
    href: "/dashboard",
    target: "budget-risk",
    title: "A budget is about to break",
    body: "The solid line is real spending. The dashed line is where the month is heading, with an honest range around it. Food is still under budget today, but not at this pace.",
  },
  {
    href: "/insights",
    target: "early-warning",
    title: "The warning shows its working",
    body: "Each early warning lists its evidence and the exact calculation behind it. It then suggests a realistic next step.",
  },
  {
    href: "/scanner",
    target: "scanner",
    title: "A receipt becomes an expense",
    body: "Text recognition runs in the browser, so the image never leaves the device. Scan the sample, check the values, then choose Confirm and save.",
    action: { label: "Scan sample receipt", command: "scan-sample" },
  },
  {
    href: "/subscriptions",
    target: "leaks",
    title: "Small charges, seen as a yearly cost",
    body: "Repeating charges are found by their timing and amount. The yearly total, overlapping services and price rises show where money leaks.",
  },
  {
    href: "/simulator",
    target: "twin",
    title: "Test a decision before making it",
    body: "The Financial Digital Twin copies a typical month. Cut dining by 25%, watch the 12-month effect, then save the scenario.",
    action: { label: "Cut dining by 25%", command: "simulate-dining", then: { label: "Save this scenario", command: "save-scenario" } },
  },
  {
    href: "/insights",
    target: "assistant",
    title: "Ask in plain language",
    body: "Sense AI answers from calculated facts, never guesses. It works without any AI key, and labels which engine wrote each answer.",
    action: { label: "Ask about the riskiest budget", command: "ask-assistant" },
  },
];

/** Fresh synthetic data every time, so the numbers match the script. Personal data is untouched. */
export function startJudgeDemo(router: ReturnType<typeof useRouter>) {
  useStore.getState().resetDemo();
  const ui = useUi.getState();
  ui.setAssistantOpen(false);
  ui.closeEditor();
  ui.setJudgeStep(0);
  router.push(JUDGE_STEPS[0].href);
}
