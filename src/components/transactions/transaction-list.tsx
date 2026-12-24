"use client";

import { Paperclip, Pencil, Repeat, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/shared/bits";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/feedback";
import { formatDate, relativeDay } from "@/lib/finance/dates";
import { formatMoney } from "@/lib/finance/money";
import { useMoney, useToday } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { useUi } from "@/lib/store/ui";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TransactionList({ items, compact }: { items: Transaction[]; compact?: boolean }) {
  const money = useMoney();
  const today = useToday();
  const openEdit = useUi((s) => s.openEdit);
  const { deleteTransactions, restoreTransactions } = useStore();
  const [target, setTarget] = useState<Transaction | null>(null);

  return (
    <>
      <ul className="divide-y">
        {items.map((t) => (
          <li key={t.id} className="group relative flex items-center gap-3.5 py-3">
            <CategoryIcon category={t.category} />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => openEdit(t)}
                className="block max-w-full truncate text-left text-sm font-medium after:absolute after:inset-0"
                aria-label={`Edit ${t.merchant}, ${money(t.amount)}, ${formatDate(t.date)}`}
              >
                {t.merchant}
              </button>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
                <span>{relativeDay(t.date, today)}</span>
                <span aria-hidden>·</span>
                <span className="truncate">{t.category}</span>
                {t.description && !compact && (
                  <>
                    <span aria-hidden className="hidden sm:inline">·</span>
                    <span className="hidden truncate sm:inline">{t.description}</span>
                  </>
                )}
                {t.recurring && <Repeat className="size-3 shrink-0" aria-label="Recurring" />}
                {t.receiptId && <Paperclip className="size-3 shrink-0" aria-label="Has a receipt" />}
              </p>
            </div>
            {!compact && t.tags.length > 0 && (
              <span className="hidden gap-1.5 xl:flex">
                {t.tags.slice(0, 2).map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </span>
            )}
            <div className="shrink-0 text-right">
              <p className={cn("text-sm font-semibold tabular-nums", t.type === "income" && "text-positive")}>
                {money(t.type === "income" ? t.amount : -t.amount, { signed: true })}
              </p>
              {t.original && <p className="text-xs text-muted tabular-nums">{formatMoney(t.original.amount, t.original.currency)}</p>}
            </div>
            {!compact && (
              <div className="relative z-10 flex shrink-0 sm:opacity-0 sm:transition-opacity sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                <Button variant="ghost" size="icon-sm" className="hidden sm:inline-flex" aria-label={`Edit ${t.merchant}`} onClick={() => openEdit(t)}>
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon-sm" className="hover:text-negative" aria-label={`Delete ${t.merchant}, ${money(t.amount)}`} onClick={() => setTarget(t)}>
                  <Trash2 />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => !o && setTarget(null)}
        title="Delete this transaction?"
        description={target && `${money(target.amount)} ${target.type === "income" ? "from" : "at"} ${target.merchant} on ${formatDate(target.date)} will be removed, and your totals, budgets and forecast will update.`}
        confirmLabel="Delete"
        onConfirm={() => {
          if (!target) return;
          deleteTransactions([target.id]);
          toast("Transaction deleted", { action: { label: "Undo", onClick: () => restoreTransactions([target]) } });
        }}
      />
    </>
  );
}
