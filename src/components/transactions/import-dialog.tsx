"use client";

import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/feedback";
import { Switch } from "@/components/ui/controls";
import { MAX_IMPORT_BYTES, previewImport, type ImportPreview } from "@/lib/csv";
import { formatDate } from "@/lib/finance/dates";
import { useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import { downloadFile, plural } from "@/lib/utils";

const TEMPLATE =
  "date,type,merchant,amount,category,description\r\n2025-01-15,expense,Trader Joe's,48.20,Food and Dining,Groceries\r\n2025-01-31,income,Acme Studio,2400.00,Income,Salary\r\n";

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const { addTransactions, deleteTransactions } = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [withDuplicates, setWithDuplicates] = useState(false);

  const reset = () => {
    setPreview(null);
    setName("");
    setWithDuplicates(false);
  };
  const read = async (f: File | undefined) => {
    if (!f) return;
    setName(f.name);
    if (f.size > MAX_IMPORT_BYTES) {
      setPreview({ rows: [], ready: 0, duplicates: 0, errors: 0, fatal: "The file is larger than 2 MB. Split it and import each part." });
      return;
    }
    setPreview(previewImport(await f.text(), ws.transactions, ws.settings.baseCurrency, ws.merchantRules, today));
  };
  const chosen = preview?.rows.filter((r) => r.tx && (r.status === "ready" || (withDuplicates && r.status === "duplicate"))) ?? [];
  const commit = () => {
    const created = addTransactions(chosen.map((r) => ({ ...r.tx!, receiptId: null, original: null })));
    toast.success(`${plural(created.length, "transaction")} imported`, {
      action: { label: "Undo", onClick: () => deleteTransactions(created.map((t) => t.id)) },
    });
    reset();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
      title="Import transactions"
      description={`Upload a CSV with date, merchant and amount columns. Amounts are read as ${ws.settings.baseCurrency}.`}
      className="sm:w-[min(94vw,44rem)]"
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={() => downloadFile("spendsense-template.csv", TEMPLATE)}>
            Download template
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!chosen.length} onClick={commit}>
            Import {chosen.length ? plural(chosen.length, "transaction") : ""}
          </Button>
        </>
      }
    >
      <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file" tabIndex={-1} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      <button
        type="button"
        onClick={() => file.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void read(e.dataTransfer.files[0]);
        }}
        className="flex w-full items-center justify-center gap-3 rounded-2xl border border-dashed border-line-strong bg-sunken px-4 py-6 text-sm text-muted transition-colors hover:border-primary hover:text-foreground"
      >
        <FileUp className="size-5" aria-hidden />
        {name || "Choose a CSV file or drop it here"}
      </button>
      {preview?.fatal && (
        <p role="alert" className="mt-4 rounded-xl border border-negative/35 bg-negative/10 px-4 py-3 text-sm">
          {preview.fatal}
        </p>
      )}
      {preview && !preview.fatal && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="positive">{preview.ready} ready</Badge>
            {preview.duplicates > 0 && <Badge tone="warning">{preview.duplicates} already recorded</Badge>}
            {preview.errors > 0 && <Badge tone="negative">{plural(preview.errors, "row")} with problems</Badge>}
            {preview.duplicates > 0 && (
              <label className="ml-auto flex items-center gap-2 text-[13px] text-muted">
                Import duplicates too <Switch checked={withDuplicates} onCheckedChange={setWithDuplicates} />
              </label>
            )}
          </div>
          <div className="scrollbar-slim mt-3 max-h-72 overflow-auto rounded-xl border">
            <table className="w-full text-left text-[13px]">
              <thead className="sticky top-0 bg-elevated text-xs text-muted">
                <tr>
                  {["Row", "Date", "Merchant", "Category", "Amount", "Status"].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.rows.slice(0, 200).map((r) => (
                  <tr key={r.line}>
                    <td className="px-3 py-2 text-muted tabular-nums">{r.line}</td>
                    {r.tx ? (
                      <>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.tx.date, { day: "numeric", month: "short", year: "numeric" })}</td>
                        <td className="max-w-40 truncate px-3 py-2">{r.tx.merchant}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-muted">{r.tx.category}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(r.tx.type === "income" ? r.tx.amount : -r.tx.amount, { signed: true })}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{r.status === "duplicate" ? <span className="text-warning">Duplicate</span> : <span className="text-positive">Ready</span>}</td>
                      </>
                    ) : (
                      <td colSpan={5} className="px-3 py-2">
                        <span className="text-negative">{r.errors.join(" ")}</span>
                        <span className="block truncate text-xs text-muted">{r.raw}</span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 200 && <p className="mt-2 text-xs text-muted">Showing the first 200 of {preview.rows.length} rows.</p>}
        </div>
      )}
    </Dialog>
  );
}
