"use client";

import { WandSparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/field";
import { normalizeMerchant } from "@/lib/finance/calculations";
import { suggestCategory } from "@/lib/categorize";
import { parseExpense } from "@/lib/parse-expense";
import { useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import type { Transaction, TransactionType } from "@/lib/types";
import { amountText, emptyForm, TransactionFields, validateForm, type FormErrors, type FormValues } from "./transaction-form";

type Editor = { mode: "add"; type: TransactionType } | { mode: "edit"; tx: Transaction };

function fromTransaction(t: Transaction): FormValues {
  return {
    type: t.type,
    amount: amountText(t.original?.amount ?? t.amount, t.original?.currency ?? t.currency),
    currency: t.original?.currency ?? t.currency,
    rate: t.original ? String(Number(t.original.rate.toFixed(6))) : "",
    merchant: t.merchant,
    category: t.category,
    categoryTouched: true,
    date: t.date,
    paymentMethod: t.paymentMethod,
    description: t.description,
    tags: t.tags.join(", "),
    recurring: t.recurring,
    remember: true,
  };
}

export function TransactionEditor({ editor }: { editor: Editor }) {
  const today = useToday();
  const { settings, merchantRules } = useWorkspace();
  const base = settings.baseCurrency;
  const money = useMoney();
  const close = useUi((s) => s.closeEditor);
  const store = useStore();
  const [values, setValues] = useState<FormValues>(() =>
    editor.mode === "edit" ? fromTransaction(editor.tx) : emptyForm(base, today, editor.type),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [quick, setQuick] = useState("");
  const [notes, setNotes] = useState<string[] | null>(null);
  const change = (patch: Partial<FormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };

  const parse = () => {
    if (!quick.trim()) return;
    const p = parseExpense(quick, today, base, merchantRules);
    const currency = p.currency ?? base;
    change({
      type: p.type,
      merchant: p.merchant,
      amount: p.amount === null ? "" : amountText(p.amount, currency),
      currency,
      date: p.date,
      description: p.description,
      category: p.category,
      categoryTouched: false,
    });
    setNotes(p.notes);
  };

  const save = () => {
    const { errors: found, tx } = validateForm(values, base, today, merchantRules);
    setErrors(found);
    if (!tx) return;
    const learned =
      tx.type === "expense" &&
      values.categoryTouched &&
      values.remember &&
      suggestCategory(tx.merchant, tx.description, merchantRules).category !== tx.category;
    if (learned) store.rememberMerchant(tx.merchant, tx.category);
    if (editor.mode === "edit") {
      store.updateTransaction(editor.tx.id, { ...tx, receiptId: editor.tx.receiptId });
      toast.success("Changes saved");
    } else {
      const twin = store.workspaces[store.active].transactions.some(
        (t) => t.date === tx.date && t.amount === tx.amount && t.type === tx.type && normalizeMerchant(t.merchant) === normalizeMerchant(tx.merchant),
      );
      const [created] = store.addTransactions([tx]);
      toast.success(`${money(tx.amount)} ${tx.type === "income" ? "from" : "at"} ${tx.merchant} added`, {
        description: twin ? "A matching transaction already exists on this date. Undo if this is a duplicate." : undefined,
        action: { label: "Undo", onClick: () => useStore.getState().deleteTransactions([created.id]) },
      });
    }
    close();
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && close()}
      title={editor.mode === "edit" ? "Edit transaction" : values.type === "income" ? "Add income" : "Add expense"}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="transaction-form">
            {editor.mode === "edit" ? "Save changes" : values.type === "income" ? "Add income" : "Add expense"}
          </Button>
        </>
      }
    >
      {editor.mode === "add" && (
        <div className="mb-5 rounded-2xl border border-primary/25 bg-primary/6 p-3.5">
          <label htmlFor="quick-add" className="flex items-center gap-2 text-[13px] font-medium">
            <WandSparkles className="size-4 text-primary-text" aria-hidden /> Describe it in a sentence
          </label>
          <div className="mt-2 flex gap-2">
            <Input
              id="quick-add"
              autoFocus
              value={quick}
              maxLength={200}
              placeholder="Spent 45 on lunch at Starbucks yesterday"
              onChange={(e) => setQuick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  parse();
                }
              }}
            />
            <Button variant="secondary" onClick={parse} disabled={!quick.trim()}>
              Fill in
            </Button>
          </div>
          <div aria-live="polite">
            {notes && (
              <p className="mt-2 text-xs leading-5 text-muted">
                Filled in below. Check it, then save. {notes.join(" ")}
              </p>
            )}
          </div>
        </div>
      )}
      <form
        id="transaction-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <TransactionFields values={values} onChange={change} errors={errors} base={base} today={today} rules={merchantRules} />
      </form>
    </Dialog>
  );
}
