"use client";

import { Download, RotateCcw, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AccountCard } from "@/components/settings/account-card";
import { PageHeader } from "@/components/shared/bits";
import { setTheme, useTheme } from "@/components/shared/theme";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/controls";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Badge, Meter } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { useAiStatus } from "@/lib/ai/client";
import { deleteCloudData } from "@/lib/cloud";
import { transactionsToCsv } from "@/lib/csv";
import { addMonths, formatDate, isValidISODate } from "@/lib/finance/dates";
import { formatMoney, parseAmount, toInputText, toMajor } from "@/lib/finance/money";
import { workspaceSchema } from "@/lib/schemas";
import { useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { withFreshIds } from "@/lib/sync";
import { CURRENCIES, type Currency, type SavingsGoal, type Settings } from "@/lib/types";
import { downloadFile, newId, plural } from "@/lib/utils";

/** Like parseAmount, but zero and (for balances) negative values are fine. */
function parseBalance(text: string, currency: Currency, allowNegative: boolean): number | null {
  const s = text.trim();
  if (/^0*(\.0*)?$/.test(s) && s) return 0;
  if (s.startsWith("-")) {
    const v = allowNegative ? parseAmount(s.slice(1), currency) : null;
    return v === null ? null : -v;
  }
  return parseAmount(s, currency);
}

function ProfileCard({ settings }: { settings: Settings }) {
  const update = useStore((s) => s.updateSettings);
  const c = settings.baseCurrency;
  const [name, setName] = useState(settings.displayName);
  const [opening, setOpening] = useState(toInputText(settings.openingBalance, c));
  const [low, setLow] = useState(toInputText(settings.lowBalanceThreshold, c));
  const [errors, setErrors] = useState<{ opening?: string; low?: string }>({});
  return (
    <Card>
      <CardHeader title="Profile and balance" />
      <form
        noValidate
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const o = parseBalance(opening, c, true);
          const l = parseBalance(low, c, false);
          setErrors({ ...(o === null && { opening: "Enter a valid amount." }), ...(l === null && { low: "Enter zero or more." }) });
          if (o === null || l === null) return;
          update({ displayName: name.trim(), openingBalance: o, lowBalanceThreshold: l });
          toast.success("Settings saved");
        }}
      >
        <Field label="Your name" hint="Used only in the greeting" className="sm:col-span-2">{(p) => <Input {...p} maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={`Opening balance (${c})`} hint="Your balance before the first transaction here" error={errors.opening}>{(p) => <Input {...p} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} />}</Field>
        <Field label={`Low balance alert (${c})`} hint="Warn me if bills would leave less than this" error={errors.low}>{(p) => <Input {...p} inputMode="decimal" value={low} onChange={(e) => setLow(e.target.value)} />}</Field>
        <Button type="submit" className="justify-self-start">Save</Button>
      </form>
    </Card>
  );
}

function CurrencyCard({ settings }: { settings: Settings }) {
  const { transactions } = useWorkspace();
  const convert = useStore((s) => s.convertCurrency);
  const money = useMoney();
  const from = settings.baseCurrency;
  const [to, setTo] = useState<Currency>(CURRENCIES.find((c) => c !== from)!);
  const [rate, setRate] = useState("");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const value = Number(rate);
  const ok = Number.isFinite(value) && value > 0 && value < 1e6;
  const sample = 100 * 10 ** (from === "JPY" ? 0 : 2);
  return (
    <Card>
      <CardHeader title="Currency" description={`Everything is reported in ${from}. Purchases in another currency are converted with a rate you enter.`} />
      <form noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!ok) return setError("Enter a rate greater than zero."); setConfirming(true); }}>
        <Field label="Change to">
          {(p) => <Select {...p} value={to} onChange={(e) => setTo(e.target.value as Currency)}>{CURRENCIES.filter((c) => c !== from).map((c) => <option key={c}>{c}</option>)}</Select>}
        </Field>
        <Field label={`Rate (1 ${from} in ${to})`} error={error} hint={ok ? `${money(sample)} becomes ${formatMoney(Math.round((toMajor(sample, from) * value) * 10 ** (to === "JPY" ? 0 : 2)), to)}` : "Live rates are not looked up"}>
          {(p) => <Input {...p} inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); setError(""); }} />}
        </Field>
        <Button type="submit" variant="secondary" className="justify-self-start">Convert everything</Button>
      </form>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        danger={false}
        title={`Convert to ${to}?`}
        description={`${plural(transactions.length, "transaction")}, your budgets, goals and scenarios will be converted at 1 ${from} = ${rate} ${to}. Each transaction keeps its original amount, currency and rate.`}
        confirmLabel="Convert"
        onConfirm={() => { convert(to, value); toast.success(`Now reporting in ${to}`); }}
      />
    </Card>
  );
}

function GoalDialog({ goal, onClose }: { goal: SavingsGoal | null; onClose: () => void }) {
  const { settings } = useWorkspace();
  const today = useToday();
  const save = useStore((s) => s.saveGoal);
  const c = settings.baseCurrency;
  const [v, setV] = useState({
    name: goal?.name ?? "",
    target: goal ? toInputText(goal.target, c) : "",
    saved: goal ? toInputText(goal.saved, c) : "0",
    startDate: goal?.startDate ?? today,
    targetDate: goal?.targetDate ?? addMonths(today, 12),
  });
  const [errors, setErrors] = useState<Partial<Record<keyof typeof v, string>>>({});
  const bind = (key: keyof typeof v) => ({ value: v[key], onChange: (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value }) });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={goal ? "Edit savings goal" : "Set a savings goal"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="goal-form">Save goal</Button></>}
    >
      <form
        id="goal-form"
        noValidate
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const target = parseAmount(v.target, c);
          const saved = parseBalance(v.saved, c, false);
          const found: typeof errors = {};
          if (!v.name.trim()) found.name = "Give it a name.";
          if (target === null) found.target = "Enter an amount greater than zero.";
          if (saved === null) found.saved = "Enter zero or more.";
          if (!isValidISODate(v.startDate)) found.startDate = "Enter a valid date.";
          if (!isValidISODate(v.targetDate) || v.targetDate <= v.startDate) found.targetDate = "Choose a date after the start.";
          setErrors(found);
          if (Object.keys(found).length || target === null || saved === null) return;
          save({ name: v.name.trim(), target, saved, startDate: v.startDate, targetDate: v.targetDate }, goal?.id);
          toast.success("Goal saved");
          onClose();
        }}
      >
        <Field label="Name" error={errors.name} className="col-span-2">{(p) => <Input {...p} autoFocus maxLength={60} placeholder="Emergency fund" {...bind("name")} />}</Field>
        <Field label={`Target (${c})`} error={errors.target}>{(p) => <Input {...p} inputMode="decimal" {...bind("target")} />}</Field>
        <Field label={`Saved so far (${c})`} error={errors.saved}>{(p) => <Input {...p} inputMode="decimal" {...bind("saved")} />}</Field>
        <Field label="Start" error={errors.startDate}>{(p) => <Input {...p} type="date" {...bind("startDate")} />}</Field>
        <Field label="Target date" error={errors.targetDate}>{(p) => <Input {...p} type="date" {...bind("targetDate")} />}</Field>
      </form>
    </Dialog>
  );
}

function GoalCard() {
  const { goals } = useWorkspace();
  const money = useMoney();
  const store = useStore();
  const [editing, setEditing] = useState<SavingsGoal | "new" | null>(null);
  const [removing, setRemoving] = useState<SavingsGoal | null>(null);
  return (
    <Card id="goal" className="scroll-mt-24">
      <CardHeader title="Savings goal" action={<Button size="sm" variant="secondary" onClick={() => setEditing("new")}>Add goal</Button>} />
      {goals.length ? (
        <ul className="space-y-5">
          {goals.map((g) => (
            <li key={g.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{g.name}</p>
                  <p className="text-xs text-muted tabular-nums">{money(g.saved, { style: "whole" })} of {money(g.target, { style: "whole" })} by {formatDate(g.targetDate, { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(g)}>Edit</Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Delete ${g.name}`} onClick={() => setRemoving(g)}><Trash2 /></Button>
                </div>
              </div>
              <Meter className="mt-2.5" label={g.name} value={g.saved / g.target} tone="positive" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">A goal completes your health score and shows whether you are on schedule.</p>
      )}
      {editing && <GoalDialog goal={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Delete this goal?" description={`${removing?.name} will be removed. Your transactions stay as they are.`} confirmLabel="Delete" onConfirm={() => removing && store.deleteGoal(removing.id)} />
    </Card>
  );
}

function RulesCard() {
  const { merchantRules } = useWorkspace();
  const forget = useStore((s) => s.forgetMerchant);
  const rules = Object.entries(merchantRules).sort(([a], [b]) => a.localeCompare(b));
  return (
    <Card>
      <CardHeader title="Learned categories" description="When you correct a category, SpendSense remembers it for that merchant." />
      {rules.length ? (
        <ul className="divide-y">
          {rules.map(([key, category]) => (
            <li key={key} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate capitalize">{key}</span>
              <Badge>{category}</Badge>
              <Button size="sm" variant="ghost" onClick={() => forget(key)}>Forget</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing learned yet.</p>
      )}
    </Card>
  );
}

function DataCard() {
  const ws = useWorkspace();
  const today = useToday();
  const store = useStore();
  const [confirm, setConfirm] = useState<"reset" | "delete" | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<typeof ws | null>(null);
  const demo = ws.kind === "demo";
  const restore = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error();
      setIncoming({ ...withFreshIds(workspaceSchema.parse(JSON.parse(await file.text())), newId), kind: "personal" });
    } catch {
      toast.error("That file is not a SpendSense backup.");
    }
  };
  return (
    <Card>
      <CardHeader title={demo ? "Demo data" : "Your data"} description={demo ? "Synthetic data generated in your browser. Reset it whenever you like." : store.cloudUser ? "Stored on this device and in your account." : "Stored only in this browser. Clearing browser data removes it, so keep a backup."} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!ws.transactions.length} onClick={() => downloadFile(`spendsense-transactions-${today}.csv`, `\uFEFF${transactionsToCsv(ws.transactions)}`)}><Download /> Transactions (CSV)</Button>
        <Button variant="secondary" onClick={() => downloadFile(`spendsense-backup-${today}.json`, JSON.stringify(ws, null, 2), "application/json")}><Download /> Full backup (JSON)</Button>
        {demo ? (
          <Button variant="secondary" onClick={() => setConfirm("reset")}><RotateCcw /> Reset demo data</Button>
        ) : (
          <>
            <input ref={picker} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-label="Backup file" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} />
            <Button variant="secondary" onClick={() => picker.current?.click()}><Upload /> Restore a backup</Button>
            <Button variant="danger" onClick={() => setConfirm("delete")}><Trash2 /> Delete all my data</Button>
          </>
        )}
      </div>
      <ConfirmDialog open={confirm === "reset"} onOpenChange={(o) => !o && setConfirm(null)} title="Reset the demo?" description="Your changes to the demo data will be replaced with a fresh set. Your own data is not affected." confirmLabel="Reset demo data" onConfirm={() => { store.resetDemo(); toast.success("Demo data reset"); }} />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete all your data?"
        description={store.cloudUser ? "Every transaction, budget, goal and receipt will be permanently deleted from this device and from your account." : "Every transaction, budget, goal and receipt will be permanently deleted from this browser. Download a backup first if you might need it."}
        confirmLabel="Delete everything"
        onConfirm={async () => {
          try {
            if (store.cloudUser) await deleteCloudData();
            else store.clearPersonal();
            toast.success("Your data has been deleted");
          } catch {
            toast.error("Your account data could not be deleted.", { description: "Check your connection and try again. Nothing was removed from this device." });
          }
        }}
      />
      <ConfirmDialog open={!!incoming} onOpenChange={(o) => !o && setIncoming(null)} title="Replace your data with this backup?" description={`The backup holds ${plural(incoming?.transactions.length ?? 0, "transaction")}. What you have now will be replaced.`} confirmLabel="Restore" onConfirm={() => { if (incoming) store.replacePersonal(incoming, store.cloudUser); toast.success("Backup restored"); }} />
    </Card>
  );
}

export function SettingsView() {
  const ws = useWorkspace();
  const theme = useTheme();
  const ai = useAiStatus();
  const key = `${ws.kind}-${ws.settings.baseCurrency}`;
  return (
    <>
      <PageHeader title="Settings" description={ws.kind === "demo" ? "These settings apply to the demo data. Switch to My data in the sidebar to set up your own." : undefined} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <ProfileCard key={`p-${key}`} settings={ws.settings} />
          <CurrencyCard key={`c-${key}`} settings={ws.settings} />
          <GoalCard />
        </div>
        <div className="space-y-4">
          <AccountCard />
          <DataCard />
          <RulesCard />
          <Card>
            <CardHeader title="Appearance" action={<Segmented label="Theme" value={theme} onChange={setTheme} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} />} className="mb-0 items-center" />
          </Card>
          <Card>
            <CardHeader title="AI model" action={<Badge tone={ai.llm ? "positive" : "neutral"}>{ai.llm ? "Connected" : "Not configured"}</Badge>} className="mb-2" />
            <p className="text-sm leading-6 text-muted">
              {ai.llm
                ? `${ai.provider} writes assistant answers and suggests categories the built-in rules cannot match. It receives calculated totals and merchant names, not your notes. Receipt images are sent only if you turn on AI vision.`
                : "Every feature works without one. The assistant, categories and receipt scanner use built-in rules on this device. To connect a model, add a server key as described in the README."}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
