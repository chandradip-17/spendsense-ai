"use client";

import { Check, CircleHelp, Ellipsis, Layers, Plus, Repeat, RotateCcw, SlidersHorizontal, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AnimatedMoney, CategoryIcon, PageHeader } from "@/components/shared/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Popover, Segmented } from "@/components/ui/controls";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState, type Tone } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { isValidISODate, relativeDay } from "@/lib/finance/dates";
import { parseAmount } from "@/lib/finance/money";
import { findOverlaps, scheduledCharges, type RecurringItem, type RecurringStatus } from "@/lib/finance/recurring";
import { addDays, diffDays, formatDate } from "@/lib/finance/dates";
import { useAnalysis, useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { EXPENSE_CATEGORIES, type BillingFrequency, type ExpenseCategory } from "@/lib/types";
import { cn, plural } from "@/lib/utils";

const FREQ: Record<BillingFrequency, string> = { weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly", quarterly: "Every 3 months", yearly: "Yearly" };
const STATUS: Record<RecurringStatus, { label: string; tone: Tone }> = {
  detected: { label: "Detected", tone: "primary" },
  confirmed: { label: "Confirmed", tone: "positive" },
  canceled: { label: "Marked canceled", tone: "neutral" },
  dismissed: { label: "Not recurring", tone: "neutral" },
};

function AddDialog({ onClose }: { onClose: () => void }) {
  const { settings } = useWorkspace();
  const today = useToday();
  const add = useStore((s) => s.addManualSubscription);
  const [v, setV] = useState({ name: "", amount: "", frequency: "monthly" as BillingFrequency, nextDate: today, category: "Subscriptions" as ExpenseCategory });
  const [errors, setErrors] = useState<{ name?: string; amount?: string; nextDate?: string }>({});
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add a recurring payment"
      description="For charges SpendSense has not seen yet. It counts in your forecast from the next charge date."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="sub-form">Add payment</Button>
        </>
      }
    >
      <form
        id="sub-form"
        noValidate
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const amount = parseAmount(v.amount, settings.baseCurrency);
          const found = {
            ...(v.name.trim() ? {} : { name: "Enter a name." }),
            ...(amount === null ? { amount: "Enter an amount greater than zero." } : {}),
            ...(isValidISODate(v.nextDate) && v.nextDate >= today ? {} : { nextDate: "Choose today or a later date." }),
          };
          setErrors(found);
          if (Object.keys(found).length || amount === null) return;
          add({ name: v.name.trim(), amount, frequency: v.frequency, nextDate: v.nextDate, category: v.category });
          toast.success(`${v.name.trim()} added`);
          onClose();
        }}
      >
        <Field label="Name" error={errors.name} className="col-span-2">{(p) => <Input {...p} autoFocus maxLength={80} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
        <Field label={`Amount (${settings.baseCurrency})`} error={errors.amount}>{(p) => <Input {...p} inputMode="decimal" placeholder="0.00" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} />}</Field>
        <Field label="Billed">
          {(p) => (
            <Select {...p} value={v.frequency} onChange={(e) => setV({ ...v, frequency: e.target.value as BillingFrequency })}>
              {Object.entries(FREQ).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Next charge" error={errors.nextDate}>{(p) => <Input {...p} type="date" min={today} value={v.nextDate} onChange={(e) => setV({ ...v, nextDate: e.target.value })} />}</Field>
        <Field label="Category">
          {(p) => (
            <Select {...p} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as ExpenseCategory })}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          )}
        </Field>
      </form>
    </Dialog>
  );
}

function CancelHelp({ item, onClose }: { item: RecurringItem; onClose: () => void }) {
  const setStatus = useStore((s) => s.setSubscriptionStatus);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`How to cancel ${item.name}`}
      description="SpendSense has no connection to this provider, so only you can cancel it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={() => { setStatus(item, "canceled"); toast.success(`${item.name} marked as canceled`, { description: "You will be warned if it charges again." }); onClose(); }}>
            I have canceled it
          </Button>
        </>
      }
    >
      <ol className="list-decimal space-y-3 pl-5 text-sm leading-6 marker:text-muted">
        <li>Sign in on the provider&apos;s own website or app and open its billing or membership settings.</li>
        <li>If you subscribed through an app store, cancel from your app store subscriptions instead.</li>
        <li>Check whether you keep access until {formatDate(item.nextDate, { day: "numeric", month: "long" })}, when the next charge is expected.</li>
        <li>Save the confirmation email, then mark it as canceled here.</li>
      </ol>
      <p className="mt-5 rounded-xl border bg-sunken px-4 py-3 text-[13px] leading-5 text-muted">If a new charge from {item.name} appears after that, you will get a warning.</p>
    </Dialog>
  );
}

function ItemRow({ item, onHelp }: { item: RecurringItem; onHelp: () => void }) {
  const money = useMoney();
  const today = useToday();
  const setStatus = useStore((s) => s.setSubscriptionStatus);
  const [menu, setMenu] = useState(false);
  const act = (status: RecurringStatus, message: string) => {
    const before = item.status;
    setStatus(item, status);
    setMenu(false);
    toast(message, { action: { label: "Undo", onClick: () => useStore.getState().setSubscriptionStatus(item, before) } });
  };
  const off = item.status === "canceled" || item.status === "dismissed";
  const s = STATUS[item.status];
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 py-4", off && "opacity-70")}>
      <CategoryIcon category={item.category} />
      <div className="min-w-0 flex-1 basis-44">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-medium">{item.name}</h3>
          <Badge tone={s.tone}>{s.label}</Badge>
          {item.lapsed && !off && <Badge tone="warning">No recent charge</Badge>}
        </div>
        <p className="mt-1 text-xs leading-5 text-muted">
          {FREQ[item.frequency]}
          {item.lastDate && `, last charged ${relativeDay(item.lastDate, today).toLowerCase() === "today" ? "today" : formatDate(item.lastDate)}`}
          {!off && `, next around ${formatDate(item.nextDate)}`}
        </p>
        {item.priceChange && item.priceChange.to > item.priceChange.from && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-warning">
            <TrendingUp className="size-3.5" aria-hidden />
            Went from {money(item.priceChange.from)} to {money(item.priceChange.to)}, or {money(item.priceChange.annualImpact)} more a year
          </p>
        )}
      </div>
      <Popover
        label={`How ${item.name} was found`}
        align="end"
        className="w-72 p-4"
        trigger={
          <button type="button" className="hidden items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-foreground/5 md:inline-flex">
            {item.source === "manual" ? "Added by you" : `${Math.round(item.confidence * 100)}% confidence`} <CircleHelp className="size-3.5" aria-hidden />
          </button>
        }
      >
        <p className="text-sm font-medium">Why this looks recurring</p>
        <ul className="mt-2 space-y-1.5 text-[13px] leading-5 text-muted">
          {(item.confidenceReasons.length ? item.confidenceReasons : ["You added it yourself"]).map((r) => <li key={r}>{r}</li>)}
        </ul>
      </Popover>
      <div className="w-28 text-right">
        <p className="text-sm font-semibold tabular-nums">{money(item.amount)}</p>
        <p className="text-xs text-muted tabular-nums">{money(item.annualCost, { style: "whole" })} a year</p>
      </div>
      <Popover
        label={`Options for ${item.name}`}
        open={menu}
        onOpenChange={setMenu}
        className="w-60 p-1.5"
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Options for ${item.name}`}><Ellipsis /></Button>}
      >
        <div className="flex flex-col [&>*]:justify-start">
          {!off && (
            <Button asChild variant="ghost" size="sm"><Link href={`/simulator?remove=${encodeURIComponent(item.key)}`}><SlidersHorizontal /> Simulate removing it</Link></Button>
          )}
          {item.status === "detected" && <Button variant="ghost" size="sm" onClick={() => act("confirmed", `${item.name} confirmed`)}><Check /> Yes, this is recurring</Button>}
          {!off && <Button variant="ghost" size="sm" onClick={() => { setMenu(false); onHelp(); }}><CircleHelp /> How to cancel</Button>}
          {!off && <Button variant="ghost" size="sm" onClick={() => act("canceled", `${item.name} marked as canceled`)}><X /> Mark as canceled</Button>}
          {!off && <Button variant="ghost" size="sm" onClick={() => act("dismissed", `${item.name} removed from recurring payments`)}><X /> Not a recurring payment</Button>}
          {off && <Button variant="ghost" size="sm" onClick={() => act("confirmed", `${item.name} is active again`)}><RotateCcw /> Mark as active</Button>}
          {item.txIds.length > 0 && <Button asChild variant="ghost" size="sm"><Link href={`/transactions?search=${encodeURIComponent(item.name)}`}><Repeat /> See past charges</Link></Button>}
        </div>
      </Popover>
    </li>
  );
}

export function SubscriptionsView() {
  const { recurring, recurringTotals: totals } = useAnalysis();
  const today = useToday();
  const money = useMoney();
  const [tab, setTab] = useState<"subscription" | "bill" | "off">("subscription");
  const [adding, setAdding] = useState(false);
  const [help, setHelp] = useState<RecurringItem | null>(null);
  const isOff = (i: RecurringItem) => i.status === "canceled" || i.status === "dismissed";
  const shown = recurring.filter((i) => (tab === "off" ? isOff(i) : !isOff(i) && i.kind === tab)).sort((a, b) => b.annualCost - a.annualCost);
  const active = recurring.filter((i) => !isOff(i));
  const overlaps = findOverlaps(recurring);
  const increases = active.filter((i) => i.priceChange && i.priceChange.to > i.priceChange.from);
  const upcoming = scheduledCharges(recurring, today, addDays(today, 30));
  const upcomingTotal = upcoming.reduce((s, u) => s + u.amount, 0);

  return (
    <>
      <PageHeader
        title="Subscriptions"
        description="Repeating charges found in your transactions. SpendSense cannot see whether you use a service, so that call is yours."
        actions={<Button onClick={() => setAdding(true)}><Plus /> Add payment</Button>}
      />
      {recurring.length === 0 ? (
        <Card>
          <EmptyState icon={Repeat} heading="h2" title="No repeating charges found" action={<Button onClick={() => setAdding(true)}><Plus /> Add payment</Button>}>
            Detection needs about three charges from the same merchant at a steady interval. You can add one yourself in the meantime.
          </EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <Card data-demo="leaks">
              <div className="grid gap-6 sm:grid-cols-[1.4fr_1fr_1fr]">
                <div>
                  <p className="text-[13px] text-muted">Subscriptions cost you each year</p>
                  <p className="mt-1.5 text-4xl font-semibold tracking-tight tabular-nums"><AnimatedMoney value={totals.subscriptionsAnnual} options={{ style: "whole" }} /></p>
                  <p className="mt-1 text-[13px] text-muted">{plural(totals.subscriptionCount, "active subscription")}</p>
                </div>
                <div>
                  <p className="text-[13px] text-muted">Each month</p>
                  <p className="mt-2 text-xl font-semibold tabular-nums">{money(totals.subscriptionsMonthly)}</p>
                </div>
                <div>
                  <p className="text-[13px] text-muted">Rent and bills each month</p>
                  <p className="mt-2 text-xl font-semibold tabular-nums">{money(totals.billsMonthly)}</p>
                </div>
              </div>
            </Card>
            <Card className="pb-2 sm:pb-3">
              <CardHeader
                className="mb-1"
                title="Recurring payments"
                action={
                  <Segmented
                    label="Show"
                    value={tab}
                    onChange={setTab}
                    options={[
                      { value: "subscription", label: "Subscriptions" },
                      { value: "bill", label: "Bills" },
                      { value: "off", label: "Inactive" },
                    ]}
                  />
                }
              />
              {shown.length ? (
                <ul className="divide-y">{shown.map((i) => <ItemRow key={i.key} item={i} onHelp={() => setHelp(i)} />)}</ul>
              ) : (
                <p className="py-10 text-center text-sm text-muted">{tab === "off" ? "Payments you cancel or dismiss are listed here." : "Nothing here yet."}</p>
              )}
            </Card>
          </div>
          <div className="space-y-4">
            <Card>
              <CardHeader title="Possible leaks" description="Worth a look. Nothing here is certain to be waste." />
              {overlaps.length + increases.length === 0 ? (
                <p className="text-sm leading-6 text-muted">No overlapping services or price increases found.</p>
              ) : (
                <ul className="space-y-5">
                  {overlaps.map((o) => (
                    <li key={o.label} className="flex gap-3">
                      <Layers className="mt-0.5 size-4.5 shrink-0 text-warning" aria-hidden />
                      <div>
                        <p className="text-sm font-medium">{o.items.length} {o.label.toLowerCase()} services</p>
                        <p className="mt-1 text-[13px] leading-5 text-muted">
                          {o.items.map((i) => i.name).join(" and ")} cost {money(o.monthlyCost)} a month together. Keeping only the largest would save {money(o.potentialSaving * 12, { style: "whole" })} a year.
                        </p>
                      </div>
                    </li>
                  ))}
                  {increases.map((i) => (
                    <li key={i.key} className="flex gap-3">
                      <TrendingUp className="mt-0.5 size-4.5 shrink-0 text-warning" aria-hidden />
                      <div>
                        <p className="text-sm font-medium">{i.name} raised its price</p>
                        <p className="mt-1 text-[13px] leading-5 text-muted">{money(i.priceChange!.from)} to {money(i.priceChange!.to)} from {formatDate(i.priceChange!.date)}. That adds {money(i.priceChange!.annualImpact)} a year.</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Button asChild variant="secondary" size="sm" className="mt-6"><Link href="/simulator?preset=subscriptions"><SlidersHorizontal /> Simulate a cut</Link></Button>
            </Card>
            <Card>
              <CardHeader title="Next 30 days" description={upcoming.length ? `${money(upcomingTotal)} expected` : undefined} />
              {upcoming.length ? (
                <ul className="space-y-3 text-[13px]">
                  {upcoming.slice(0, 8).map((u) => {
                    const days = diffDays(today, u.date);
                    return (
                      <li key={`${u.name}-${u.date}`} className="flex items-center justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{u.name}</span>
                          <span className="text-xs text-muted">{formatDate(u.date)}{days > 0 && `, in ${plural(days, "day")}`}</span>
                        </span>
                        <span className="font-medium tabular-nums">{money(u.amount)}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">No charges expected.</p>
              )}
            </Card>
          </div>
        </div>
      )}
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      {help && <CancelHelp item={help} onClose={() => setHelp(null)} />}
    </>
  );
}
