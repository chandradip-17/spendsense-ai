"use client";

import { Download, FileUp, Plus, ReceiptText, Search, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { queryTransactions, totalExpenses, totalIncome, type TransactionQuery } from "@/lib/finance/calculations";
import { transactionsToCsv } from "@/lib/csv";
import { useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useUi } from "@/lib/store/ui";
import { CATEGORIES, type Category } from "@/lib/types";
import { downloadFile, plural } from "@/lib/utils";
import { ImportDialog } from "./import-dialog";
import { TransactionList } from "./transaction-list";

const PAGE = 50;

/** Filters live in the URL, so every filtered view can be linked to. */
export function TransactionsView() {
  const params = useSearchParams();
  const router = useRouter();
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const openAdd = useUi((s) => s.openAdd);
  const [importing, setImporting] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const raw = params.toString();
  const query = useMemo<TransactionQuery>(() => {
    const p = new URLSearchParams(raw);
    const type = p.get("type");
    const category = p.get("category") as Category | null;
    const sort = p.get("sort") as TransactionQuery["sort"];
    return {
      search: p.get("search") ?? "",
      type: type === "income" || type === "expense" ? type : "all",
      category: category && CATEGORIES.includes(category) ? category : "all",
      start: p.get("start") ?? "",
      end: p.get("end") ?? "",
      sort: sort && ["date-desc", "date-asc", "amount-desc", "amount-asc"].includes(sort) ? sort : "date-desc",
      ids: p.get("ids")?.split(",") ?? null,
    };
  }, [raw]);

  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(raw);
    for (const [k, v] of Object.entries(patch)) {
      if (v && v !== "all" && v !== "date-desc") p.set(k, v);
      else p.delete(k);
    }
    setLimit(PAGE);
    router.replace(`/transactions${p.size ? `?${p}` : ""}`, { scroll: false });
  };

  const items = useMemo(() => queryTransactions(ws.transactions, query), [ws.transactions, query]);
  const income = totalIncome(items);
  const expenses = totalExpenses(items);
  const filtered = [...params.keys()].some((k) => k !== "sort");

  return (
    <>
      <PageHeader
        title="Transactions"
        description="Search, filter and correct everything that feeds your forecast."
        actions={
          <>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <FileUp /> Import CSV
            </Button>
            <Button
              variant="secondary"
              disabled={!items.length}
              onClick={() => {
                downloadFile(`spendsense-transactions-${today}.csv`, `\uFEFF${transactionsToCsv(items)}`);
                toast.success(`${plural(items.length, "transaction")} exported`);
              }}
            >
              <Download /> Export CSV
            </Button>
            <Button variant="secondary" onClick={() => openAdd("income")}>
              <Plus /> Add income
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1.6fr_1fr_1.2fr_1fr_1fr_1.2fr]">
          <Field label="Search" className="col-span-2 lg:col-span-1">
            {(p) => (
              <span className="relative block">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <Input {...p} type="search" className="pl-9" placeholder="Merchant, note or tag" value={query.search} onChange={(e) => set({ search: e.target.value })} />
              </span>
            )}
          </Field>
          <Field label="Type">
            {(p) => (
              <Select {...p} value={query.type} onChange={(e) => set({ type: e.target.value })}>
                <option value="all">All types</option>
                <option value="expense">Expenses</option>
                <option value="income">Income</option>
              </Select>
            )}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select {...p} value={query.category} onChange={(e) => set({ category: e.target.value })}>
                <option value="all">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="From">{(p) => <Input {...p} type="date" max={query.end || today} value={query.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
          <Field label="To">{(p) => <Input {...p} type="date" min={query.start || undefined} max={today} value={query.end} onChange={(e) => set({ end: e.target.value })} />}</Field>
          <Field label="Sort by" className="col-span-2 lg:col-span-1">
            {(p) => (
              <Select {...p} value={query.sort} onChange={(e) => set({ sort: e.target.value })}>
                <option value="date-desc">Newest first</option>
                <option value="date-asc">Oldest first</option>
                <option value="amount-desc">Largest amount</option>
                <option value="amount-asc">Smallest amount</option>
              </Select>
            )}
          </Field>
        </div>
      </Card>

      <Card className="py-3 sm:py-4">
        <div className="flex min-h-10 flex-wrap items-center gap-x-5 gap-y-1 border-b pb-3 text-[13px] text-muted">
          <span aria-live="polite" className="font-medium text-foreground">{plural(items.length, "transaction")}</span>
          <span>Income <span className="font-medium text-foreground tabular-nums">{money(income)}</span></span>
          <span>Expenses <span className="font-medium text-foreground tabular-nums">{money(expenses)}</span></span>
          {filtered && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => router.replace("/transactions", { scroll: false })}>
              <X /> Clear filters
            </Button>
          )}
        </div>
        {items.length ? (
          <>
            <TransactionList items={items.slice(0, limit)} />
            {items.length > limit && (
              <div className="border-t pt-4 text-center">
                <Button variant="secondary" onClick={() => setLimit(limit + PAGE)}>
                  Show {Math.min(PAGE, items.length - limit)} more
                </Button>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            icon={ReceiptText}
            heading="h2"
            title={filtered ? "No transactions match these filters" : "No transactions yet"}
            action={
              filtered ? (
                <Button variant="secondary" onClick={() => router.replace("/transactions")}>Clear filters</Button>
              ) : (
                <>
                  <Button onClick={() => openAdd()}><Plus /> Add expense</Button>
                  <Button variant="secondary" onClick={() => setImporting(true)}><FileUp /> Import CSV</Button>
                </>
              )
            }
          >
            {filtered ? "Widen the date range or remove a filter." : "Add your first expense or import a bank export to start seeing patterns."}
          </EmptyState>
        )}
      </Card>
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  );
}
