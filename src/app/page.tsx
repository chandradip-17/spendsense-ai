import { Layers, MessageCircle, Repeat, ScanLine, ShieldAlert, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { LaunchDemo, LaunchJudge } from "@/components/landing/launch";
import { HeroPreview, TwinPreview } from "@/components/landing/live";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme";
import { Button } from "@/components/ui/button";

const STEPS = [
  ["Add your spending", "Type a sentence, scan a receipt or import a CSV. No bank login."],
  ["See what is coming", "Forecasts, repeating charges and unusual purchases are worked out as you go."],
  ["Act before it happens", "Each warning gives its evidence, the calculation and one thing to do next."],
];

const PRIVACY = [
  ["No bank credentials", "SpendSense never asks for your bank password or connects to your bank."],
  ["On your device by default", "Without an account, your entries stay in this browser. Receipts are read on the device too."],
  ["Yours to take or delete", "Export everything as CSV or JSON, or delete it all from Settings."],
];

export default function LandingPage() {
  return (
    <div className="app-backdrop min-h-dvh">
      <header className="mx-auto flex h-20 max-w-7xl items-center gap-2 px-5 sm:px-8">
        <Link href="/" aria-label="SpendSense AI home" className="mr-auto rounded-lg"><Logo /></Link>
        <nav aria-label="Page sections" className="mr-4 hidden items-center gap-7 text-sm text-muted md:flex">
          <a href="#features" className="hover:text-foreground">Features</a>
          <a href="#how" className="hover:text-foreground">How it works</a>
          <a href="#privacy" className="hover:text-foreground">Privacy</a>
        </nav>
        <ThemeToggle />
        <LaunchDemo size="md">Start demo</LaunchDemo>
      </header>

      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pt-10 pb-24 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-16">
          <div>
            <h1 className="text-[clamp(2.6rem,6vw,4.6rem)] leading-[1.02] font-semibold tracking-[-0.035em]">
              Your money has patterns. <span className="text-primary-text">Discover them.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-muted">
              SpendSense AI turns everyday expenses into predictive financial intelligence, helping you spot spending leaks and plan smarter before budget problems happen.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <LaunchDemo />
              <Button asChild variant="secondary" size="lg"><a href="#features">Explore Features</a></Button>
            </div>
            <p className="mt-5 text-sm text-muted">No sign-up. The demo opens with synthetic data.</p>
          </div>
          <HeroPreview />
        </section>

        <section className="border-y bg-sunken/60">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
            <p className="max-w-5xl text-[clamp(1.6rem,3.4vw,2.7rem)] leading-[1.25] font-medium tracking-tight">
            Most expense trackers tell you what you spent. <span className="text-muted">By then, the money is gone. SpendSense tells you where the month is heading while you can still change it.</span>
            </p>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl scroll-mt-10 px-5 py-24 sm:px-8">
          <h2 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Built around what happens next</h2>
          <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-6">
            <article className="rounded-3xl border bg-surface p-7 sm:p-9 lg:col-span-4">
              <ShieldAlert className="size-7 text-primary-text" aria-hidden />
              <h3 className="mt-10 text-2xl font-semibold tracking-tight">Financial Early Warning System</h3>
              <p className="mt-3 max-w-xl leading-7 text-muted">
                Projects each budget to the end of the month from your real pace and known bills. It shows a range, not false precision, and says so when there is too little data.
              </p>
            </article>
            <article className="rounded-3xl border bg-surface p-7 sm:p-9 lg:col-span-2">
              <Repeat className="size-7 text-primary-text" aria-hidden />
              <h3 className="mt-10 text-2xl font-semibold tracking-tight">Subscription Leak Detector</h3>
              <p className="mt-3 leading-7 text-muted">Finds repeating charges, overlapping services and quiet price rises.</p>
            </article>
            <article className="rounded-3xl border bg-surface p-7 sm:p-9 lg:col-span-2">
              <ScanLine className="size-7 text-primary-text" aria-hidden />
              <h3 className="mt-10 text-2xl font-semibold tracking-tight">Smart Receipt Scanner</h3>
              <p className="mt-3 leading-7 text-muted">Reads receipts in the browser. You confirm every value first.</p>
            </article>
            <article className="rounded-3xl border bg-surface p-7 sm:p-9 lg:col-span-2">
              <Layers className="size-7 text-primary-text" aria-hidden />
              <h3 className="mt-10 text-2xl font-semibold tracking-tight">AI Spending Intelligence</h3>
              <p className="mt-3 leading-7 text-muted">Explains trends, spikes and habits, with the figures behind each one.</p>
            </article>
            <article className="rounded-3xl border bg-surface p-7 sm:p-9 lg:col-span-2">
              <MessageCircle className="size-7 text-primary-text" aria-hidden />
              <h3 className="mt-10 text-2xl font-semibold tracking-tight">Sense AI assistant</h3>
              <p className="mt-3 leading-7 text-muted">Answers questions from calculated facts. It never makes up a number.</p>
            </article>
          </div>
        </section>

        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-24 sm:px-8 lg:grid-cols-2 lg:gap-20">
          <div>
            <SlidersHorizontal className="size-7 text-primary-text" aria-hidden />
            <h2 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl">Try the decision before you live it</h2>
            <p className="mt-5 max-w-lg text-lg leading-8 text-muted">
              Your Financial Digital Twin is a safe copy of a typical month. Change a habit, see the next 3, 6 and 12 months, then turn the result into a budget.
            </p>
            <p className="mt-4 max-w-lg text-sm leading-6 text-muted">Go on, drag the slider. It assumes every month repeats, with no interest or inflation.</p>
          </div>
          <TwinPreview />
        </section>

        <section id="how" className="scroll-mt-10 border-y bg-sunken/60">
          <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">How it works</h2>
            <ol className="mt-12 grid gap-10 md:grid-cols-3">
              {STEPS.map(([title, body], i) => (
                <li key={title} className="border-t border-line-strong pt-6">
                  <span className="text-sm text-primary-text tabular-nums">{i + 1}</span>
                  <h3 className="mt-3 text-xl font-semibold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-7 text-muted">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="privacy" className="mx-auto grid max-w-7xl scroll-mt-10 gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Your data stays yours</h2>
            <p className="mt-5 max-w-md leading-7 text-muted">AI models are optional. If one is connected, it gets calculated totals and merchant names, never your notes.</p>
          </div>
          <dl className="divide-y border-y">
            {PRIVACY.map(([title, body]) => (
              <div key={title} className="grid gap-1 py-6 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <dt className="font-semibold">{title}</dt>
                <dd className="leading-7 text-muted">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-8 rounded-3xl border border-primary/30 bg-primary/10 px-7 py-12 sm:px-12 sm:py-16 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-4xl font-semibold tracking-tight">Track less. Understand more. Spend smarter.</h2>
              <p className="mt-3 text-muted">See the whole story in three minutes with the guided judge demo.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3"><LaunchDemo /><LaunchJudge /></div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 py-8 text-sm text-muted sm:px-8">
          <span>SpendSense AI</span>
          <span>Educational insights, not regulated financial advice.</span>
        </div>
      </footer>
    </div>
  );
}
