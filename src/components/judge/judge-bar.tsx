"use client";

import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDemoCommand } from "@/lib/store/hooks";
import { useUi } from "@/lib/store/ui";
import { cn } from "@/lib/utils";
import { JUDGE_STEPS } from "./steps";

export function JudgeBar() {
  const router = useRouter();
  const pathname = usePathname();
  const index = useUi((s) => s.judgeStep) ?? 0;
  const setStep = useUi((s) => s.setJudgeStep);
  const run = useUi((s) => s.run);
  const ask = useUi((s) => s.ask);
  const step = JUDGE_STEPS[index];
  /** How many of this step's actions have run. */
  const [done, setDone] = useState({ index: 0, count: 0 });
  const count = done.index === index ? done.count : 0;
  const action = count === 0 ? step.action : count === 1 ? step.action?.then : undefined;
  const onPage = pathname === step.href;

  useDemoCommand("ask-assistant", () => ask("Which category is most likely to exceed its budget?"));

  const go = (next: number) => {
    setStep(next);
    const ui = useUi.getState();
    ui.setAssistantOpen(next === JUDGE_STEPS.length - 1);
    router.push(JUDGE_STEPS[next].href);
  };
  const exit = () => setStep(null);

  // Highlight the step's area once its page has rendered.
  useEffect(() => {
    if (!onPage) return;
    let node: HTMLElement | null = null;
    const find = () => {
      const found = document.querySelector<HTMLElement>(`[data-demo="${step.target}"]`);
      if (!found || found === node) return;
      node?.removeAttribute("data-demo-active");
      node = found;
      node.setAttribute("data-demo-active", "true");
      if (step.target !== "assistant") node.scrollIntoView({ block: "start", behavior: "smooth" });
    };
    find();
    const timer = setInterval(find, 200);
    return () => {
      clearInterval(timer);
      node?.removeAttribute("data-demo-active");
    };
  }, [onPage, step.target]);

  return (
    <section aria-label="Judge demo" data-print="hide" className="fixed inset-x-0 bottom-0 z-[45] border-t border-line-strong bg-elevated shadow-[0_-18px_40px_-20px_rgb(0_0_0/0.6)]">
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted tabular-nums">
            Step {index + 1} of {JUDGE_STEPS.length}
          </p>
          <ol className="flex flex-1 gap-1.5" aria-hidden>
            {JUDGE_STEPS.map((s, i) => (
              <li key={s.title} className={cn("h-1 flex-1 rounded-full transition-colors", i <= index ? "bg-primary" : "bg-foreground/12")} />
            ))}
          </ol>
          <Button variant="ghost" size="sm" onClick={exit}>
            <X /> Exit demo
          </Button>
        </div>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
          <div aria-live="polite" className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight">{step.title}</h2>
            <p className="mt-1 max-w-3xl text-[13px] leading-5 text-muted">{step.body}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button variant="ghost" size="icon" aria-label="Previous step" disabled={index === 0} onClick={() => go(index - 1)}>
              <ArrowLeft />
            </Button>
            {!onPage ? (
              <Button variant="secondary" onClick={() => router.push(step.href)}>
                Back to this step
              </Button>
            ) : (
              action && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    run(action.command);
                    setDone({ index, count: count + 1 });
                  }}
                >
                  <Play /> {action.label}
                </Button>
              )
            )}
            {index < JUDGE_STEPS.length - 1 ? (
              <Button onClick={() => go(index + 1)}>
                Next <ArrowRight />
              </Button>
            ) : (
              <Button onClick={exit}>Finish</Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
