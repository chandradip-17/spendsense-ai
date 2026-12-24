"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Segmented, Switch } from "@/components/ui/controls";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { categorizeWithAi, useAiStatus } from "@/lib/ai/client";
import { suggestCategory, type Suggestion } from "@/lib/categorize";
import { isValidISODate } from "@/lib/finance/dates";
import { convertMinor, formatMoney, parseAmount, toInputText } from "@/lib/finance/money";
import type { NewTransaction } from "@/lib/store/store";
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type Category,
  type Currency,
  type ISODate,
  type PaymentMethod,
  type TransactionType,
} from "@/lib/types";

export interface FormValues {
  type: TransactionType;
  amount: string;
  currency: Currency;
  rate: string;
  merchant: string;
  /** Empty until chosen by the user or filled by a suggestion. */
  category: Category | "";
  categoryTouched: boolean;
  date: ISODate;
  paymentMethod: PaymentMethod;
  description: string;
  tags: string;
  recurring: boolean;
  remember: boolean;
}

export function emptyForm(base: Currency, today: ISODate, type: TransactionType = "expense"): FormValues {
  return {
    type,
    amount: "",
    currency: base,
    rate: "",
    merchant: "",
    category: "",
    categoryTouched: false,
    date: today,
    paymentMethod: type === "income" ? "Bank transfer" : "Credit card",
    description: "",
    tags: "",
    recurring: false,
    remember: true,
  };
}

export type FormErrors = Partial<Record<"amount" | "rate" | "merchant" | "date", string>>;

export function resolveCategory(v: FormValues, rules: Record<string, Category>): Category {
  if (v.type === "income") return "Income";
  if (v.category && v.category !== "Income") return v.category;
  const { category } = suggestCategory(v.merchant, v.description, rules);
  return category === "Income" ? "Other" : category;
}

export function validateForm(
  v: FormValues,
  base: Currency,
  today: ISODate,
  rules: Record<string, Category>,
): { errors: FormErrors; tx: NewTransaction | null } {
  const errors: FormErrors = {};
  const amount = parseAmount(v.amount, v.currency);
  if (amount === null) errors.amount = "Enter an amount greater than zero.";
  if (!v.merchant.trim()) errors.merchant = v.type === "income" ? "Enter who paid you." : "Enter a merchant.";
  if (!isValidISODate(v.date)) errors.date = "Enter a valid date.";
  else if (v.date > today) errors.date = "The date cannot be in the future.";
  const foreign = v.currency !== base;
  const rate = Number(v.rate);
  if (foreign && !(Number.isFinite(rate) && rate > 0 && rate < 1e6)) errors.rate = "Enter the conversion rate you were charged.";
  if (Object.keys(errors).length || amount === null) return { errors, tx: null };
  const converted = foreign ? convertMinor(amount, v.currency, base, rate) : amount;
  if (converted < 1) return { errors: { rate: "This rate makes the amount zero." }, tx: null };
  return {
    errors,
    tx: {
      type: v.type,
      merchant: v.merchant.trim(),
      amount: converted,
      category: resolveCategory(v, rules),
      date: v.date,
      paymentMethod: v.paymentMethod,
      description: v.description.trim(),
      tags: [...new Set(v.tags.split(",").map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 10),
      recurring: v.recurring,
      receiptId: null,
      original: foreign ? { amount, currency: v.currency, rate } : null,
    },
  };
}

const SOURCE_NOTE: Record<Suggestion["source"], string> = {
  "your rule": "Suggested from your earlier choice for this merchant",
  merchant: "Suggested from the merchant name",
  keyword: "Suggested from the wording",
  none: "No match found. Choose the closest category.",
};

export function TransactionFields({
  values: v,
  onChange,
  errors,
  base,
  today,
  rules,
  showType = true,
  extra,
}: {
  values: FormValues;
  onChange: (patch: Partial<FormValues>) => void;
  errors: FormErrors;
  base: Currency;
  today: ISODate;
  rules: Record<string, Category>;
  showType?: boolean;
  extra?: ReactNode;
}) {
  const ai = useAiStatus();
  const [aiPick, setAiPick] = useState<{ merchant: string; category: Category } | null>(null);
  const suggestion = suggestCategory(v.merchant, v.description, rules);
  const expense = v.type === "expense";
  const unknown = expense && !v.categoryTouched && suggestion.source === "none" && v.merchant.trim().length >= 3;
  const needsAi = ai.llm && unknown;
  const { merchant } = v;

  // Ask the model only when the local rules have no answer.
  useEffect(() => {
    if (!needsAi) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      const category = await categorizeWithAi(merchant, abort.signal);
      if (category && category !== "Income" && !abort.signal.aborted) {
        setAiPick({ merchant, category });
        onChange({ category });
      }
    }, 700);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange is recreated on each render
  }, [needsAi, merchant]);

  const category = resolveCategory(v, rules);
  const foreign = v.currency !== base;
  const amount = parseAmount(v.amount, v.currency);
  const rate = Number(v.rate);
  const changed = expense && v.categoryTouched && v.merchant.trim() !== "" && category !== suggestion.category;

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4">
      {showType && (
        <Segmented
          label="Transaction type"
          className="col-span-2 flex [&>button]:flex-1"
          value={v.type}
          onChange={(type) => onChange({ type, category: "", categoryTouched: false, paymentMethod: type === "income" ? "Bank transfer" : "Credit card" })}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
          ]}
        />
      )}
      <Field label="Amount" error={errors.amount} className="col-span-2 sm:col-span-1">
        {(p) => (
          <span className="flex gap-2">
            <Select aria-label="Currency" className="w-[5.5rem] shrink-0" value={v.currency} onChange={(e) => onChange({ currency: e.target.value as Currency })}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Input {...p} inputMode="decimal" autoComplete="off" placeholder="0.00" value={v.amount} onChange={(e) => onChange({ amount: e.target.value })} className="text-base font-semibold" />
          </span>
        )}
      </Field>
      <Field label="Date" error={errors.date} className="col-span-2 sm:col-span-1">
        {(p) => <Input {...p} type="date" max={today} value={v.date} onChange={(e) => onChange({ date: e.target.value })} />}
      </Field>
      {foreign && (
        <Field
          label={`Conversion rate (1 ${v.currency} in ${base})`}
          error={errors.rate}
          hint={
            amount && rate > 0
              ? `Saved as ${formatMoney(convertMinor(amount, v.currency, base, rate), base)}. The original ${formatMoney(amount, v.currency)} is kept too.`
              : "SpendSense does not look up live rates. Use the one on your statement."
          }
          className="col-span-2"
        >
          {(p) => <Input {...p} inputMode="decimal" placeholder="For example 1.08" value={v.rate} onChange={(e) => onChange({ rate: e.target.value })} />}
        </Field>
      )}
      <Field label={expense ? "Merchant" : "Received from"} error={errors.merchant} className="col-span-2 sm:col-span-1">
        {(p) => <Input {...p} maxLength={80} autoComplete="off" placeholder={expense ? "Starbucks" : "Employer or client"} value={v.merchant} onChange={(e) => onChange({ merchant: e.target.value, ...(v.categoryTouched ? {} : { category: "" }) })} />}
      </Field>
      {expense ? (
        <Field
          label="Category"
          hint={
            v.categoryTouched || !v.merchant.trim()
              ? undefined
              : aiPick?.merchant === v.merchant && v.category === aiPick.category
                ? `Suggested by ${ai.provider ?? "AI"}`
                : SOURCE_NOTE[suggestion.source]
          }
          className="col-span-2 sm:col-span-1"
        >
          {(p) => (
            <Select {...p} value={category} onChange={(e) => onChange({ category: e.target.value as Category, categoryTouched: true })}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <div className="hidden sm:block" />
      )}
      {changed && (
        <label className="col-span-2 flex items-center justify-between gap-4 rounded-xl border bg-sunken px-3.5 py-2.5 text-[13px]">
          <span>
            Use {category} for {v.merchant.trim()} from now on
          </span>
          <Switch checked={v.remember} onCheckedChange={(remember) => onChange({ remember })} />
        </label>
      )}
      <Field label="Payment method" className="col-span-2 sm:col-span-1">
        {(p) => (
          <Select {...p} value={v.paymentMethod} onChange={(e) => onChange({ paymentMethod: e.target.value as PaymentMethod })}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Tags" hint="Separate with commas" className="col-span-2 sm:col-span-1">
        {(p) => <Input {...p} value={v.tags} placeholder="work, travel" onChange={(e) => onChange({ tags: e.target.value })} />}
      </Field>
      <Field label="Notes" className="col-span-2">
        {(p) => <Textarea {...p} maxLength={300} value={v.description} onChange={(e) => onChange({ description: e.target.value })} />}
      </Field>
      <label className="col-span-2 flex items-center justify-between gap-4 text-sm">
        <span>
          Repeats regularly
          <span className="block text-xs text-muted">Counts as a scheduled charge in forecasts</span>
        </span>
        <Switch checked={v.recurring} onCheckedChange={(recurring) => onChange({ recurring })} />
      </label>
      {extra}
    </div>
  );
}

export function amountText(minor: number, currency: Currency): string {
  return toInputText(minor, currency);
}
