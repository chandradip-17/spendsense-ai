"use client";

import { ArrowRight, CircleCheck, ImageUp, PencilLine, ReceiptText, RotateCcw, ScanLine, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/bits";
import { emptyForm, TransactionFields, validateForm, type FormErrors, type FormValues } from "@/components/transactions/transaction-form";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/controls";
import { Badge } from "@/components/ui/feedback";
import { readReceiptWithAi, useAiStatus } from "@/lib/ai/client";
import { receiptUrl, uploadReceipt } from "@/lib/cloud";
import { suggestCategory } from "@/lib/categorize";
import { normalizeMerchant, totalExpenses } from "@/lib/finance/calculations";
import { formatDate, monthOf } from "@/lib/finance/dates";
import { formatMoney, toInputText } from "@/lib/finance/money";
import { recognize } from "@/lib/receipts/ocr";
import { parseReceiptText, validateReceiptFile, type ReceiptFields } from "@/lib/receipts/parse";
import { drawSampleReceipt, sampleReceipt } from "@/lib/receipts/sample";
import { getAnalysis, useDemoCommand, useMoney, useToday, useWorkspace } from "@/lib/store/hooks";
import { useStore } from "@/lib/store/store";
import type { Receipt, Workspace } from "@/lib/types";
import { cn, newId, plural } from "@/lib/utils";

type Extraction = Receipt["extraction"];
type Stage =
  | { step: "idle"; error?: string }
  | { step: "reading"; progress: number }
  | { step: "failed"; message: string }
  | { step: "review"; extraction: Extraction; confidence: number | null; text: string; missing: string[]; tax: number | null }
  | { step: "saved"; changes: { label: string; from: string; to: string }[]; merchant: string };

const SOURCE: Record<Extraction, string> = {
  ocr: "Read on this device with text recognition (OCR)",
  vision: "Read by an AI vision model",
  sample: "Prepared sample values. Text recognition could not run, so nothing was read from the image.",
  manual: "Entered by hand",
};

async function makeThumbnail(file: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const url = canvas.toDataURL("image/jpeg", 0.7);
    return url.length < 200_000 ? url : null;
  } catch {
    return null;
  }
}

function snapshot(ws: Workspace, today: string) {
  const a = getAnalysis(ws, today);
  return { spent: totalExpenses(ws.transactions.filter((t) => monthOf(t.date) === a.month)), forecast: a.forecast.expected, budgets: a.budgets };
}

async function openOriginal(path: string) {
  // Opened before the request so the browser does not treat it as a pop-up.
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  const url = await receiptUrl(path).catch(() => null);
  if (url && tab) tab.location.href = url;
  else {
    tab?.close();
    toast.error("The image could not be opened. Try again.");
  }
}

export function ScannerView() {
  const ws = useWorkspace();
  const today = useToday();
  const money = useMoney();
  const ai = useAiStatus();
  const cloudUser = useStore((s) => s.cloudUser);
  const base = ws.settings.baseCurrency;
  const [stage, setStage] = useState<Stage>({ step: "idle" });
  const [file, setFile] = useState<{ blob: File; url: string; sample: boolean } | null>(null);
  const [values, setValues] = useState<FormValues>(() => emptyForm(base, today));
  const [errors, setErrors] = useState<FormErrors>({});
  const [useVision, setUseVision] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const review = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => {
    if (file) URL.revokeObjectURL(file.url);
  }, [file]);
  useEffect(() => {
    if (stage.step === "review") review.current?.focus({ preventScroll: true });
  }, [stage.step]);

  const reset = () => {
    run.current += 1;
    setFile(null);
    setErrors({});
    setStage({ step: "idle" });
  };

  const showReview = (fields: ReceiptFields, extraction: Extraction, confidence: number | null, text: string) => {
    const currency = fields.currency ?? base;
    setValues({
      ...emptyForm(base, today),
      merchant: fields.merchant ?? "",
      amount: fields.total === null ? "" : toInputText(fields.total, currency),
      currency,
      date: fields.date ?? today,
      category: fields.category,
      description: fields.tax ? `Includes ${formatMoney(fields.tax, currency)} tax` : "",
    });
    setErrors({});
    const missing = [!fields.merchant && "merchant", fields.total === null && "total", !fields.date && "date"].filter((m): m is string => !!m);
    setStage({ step: "review", extraction, confidence, text, missing, tax: fields.tax });
  };

  const read = async (blob: File, sample: boolean) => {
    const id = ++run.current;
    const live = () => run.current === id;
    setStage({ step: "reading", progress: 0.03 });
    if (!sample && ai.llm && useVision) {
      try {
        const fields = await readReceiptWithAi(blob, base);
        if (live()) showReview(fields, "vision", null, "");
        return;
      } catch {
        if (!live()) return;
        toast("The AI service could not read this receipt.", { description: "Trying on-device text recognition instead." });
      }
    }
    try {
      const { text, confidence } = await recognize(blob, (progress) => live() && setStage({ step: "reading", progress }));
      if (!live()) return;
      const fields = parseReceiptText(text, base, today, ws.merchantRules);
      if (!fields.merchant && fields.total === null) {
        if (sample) return showReview(sampleReceipt(today, base).fields, "sample", null, "");
        return setStage({ step: "failed", message: "No merchant or total could be found. A sharper, straight-on photo with good light usually helps." });
      }
      showReview(fields, "ocr", confidence, text);
    } catch {
      if (!live()) return;
      if (sample) return showReview(sampleReceipt(today, base).fields, "sample", null, "");
      setStage({ step: "failed", message: "Text recognition could not finish on this device." });
    }
  };

  const choose = async (blob: File | undefined, sample = false) => {
    if (!blob) return;
    const problem = await validateReceiptFile(blob);
    if (problem) {
      setFile(null);
      return setStage({ step: "idle", error: problem });
    }
    setFile({ blob, url: URL.createObjectURL(blob), sample });
    void read(blob, sample);
  };
  const scanSample = async () => choose(await drawSampleReceipt(today, base), true);
  useDemoCommand("scan-sample", () => void scanSample());

  const manual = () => {
    run.current += 1;
    setValues(emptyForm(base, today));
    setErrors({});
    setStage({ step: "review", extraction: "manual", confidence: null, text: "", missing: [], tax: null });
  };

  const { tx: draft } = validateForm(values, base, today, ws.merchantRules);
  const duplicate = draft && ws.transactions.find((t) => t.type === "expense" && t.date === draft.date && t.amount === draft.amount && normalizeMerchant(t.merchant) === normalizeMerchant(draft.merchant));

  const save = async () => {
    if (stage.step !== "review") return;
    const { errors: found, tx } = validateForm(values, base, today, ws.merchantRules);
    setErrors(found);
    if (!tx) return;
    const { extraction } = stage;
    const receiptId = file ? newId() : null;
    setSaving(true);
    const [thumbnail, storagePath] = file ? await Promise.all([makeThumbnail(file.blob), uploadReceipt(receiptId!, file.blob)]) : [null, null];
    setSaving(false);
    const store = useStore.getState();
    const before = snapshot(store.workspaces[store.active], today);
    if (file && receiptId) store.addReceipt({ id: receiptId, fileName: file.blob.name.slice(0, 200), thumbnail, storagePath, extraction });
    if (values.categoryTouched && values.remember && suggestCategory(tx.merchant, tx.description, ws.merchantRules).category !== tx.category)
      store.rememberMerchant(tx.merchant, tx.category);
    const [created] = store.addTransactions([{ ...tx, receiptId }]);
    const next = useStore.getState();
    const after = snapshot(next.workspaces[next.active], today);
    const whole = (v: number) => money(v, { style: "whole" });
    const b0 = before.budgets.find((b) => b.budget.scope === tx.category);
    const b1 = after.budgets.find((b) => b.budget.scope === tx.category);
    const changes = [
      { label: "Spent this month", from: whole(before.spent), to: whole(after.spent) },
      { label: "Month-end forecast", from: whole(before.forecast), to: whole(after.forecast) },
      ...(b0 && b1 ? [{ label: `${tx.category} budget used`, from: `${Math.round(b0.used * 100)}%`, to: `${Math.round(b1.used * 100)}%` }] : []),
    ].filter((c) => c.from !== c.to);
    setFile(null);
    setStage({ step: "saved", changes, merchant: tx.merchant });
    toast.success(`${money(tx.amount)} at ${tx.merchant} added`, {
      action: { label: "Undo", onClick: () => { useStore.getState().deleteTransactions([created.id]); reset(); } },
    });
  };

  const receipts = new Map(ws.receipts.map((r) => [r.id, r]));
  const history = ws.transactions.filter((t) => t.receiptId && receipts.has(t.receiptId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);

  return (
    <>
      <PageHeader title="Receipt Scanner" description="Turn a photo into an expense. You check every value before anything is saved." />
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Receipt image" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />

      <div data-demo="scanner">
        {stage.step === "idle" && (
          <Card>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); void choose(e.dataTransfer.files[0]); }}
              className={cn("flex flex-col items-center rounded-2xl border border-dashed px-4 py-14 text-center transition-colors", dragging ? "border-primary bg-primary/10" : "border-line-strong bg-sunken")}
            >
              <span className="grid size-14 place-items-center rounded-2xl bg-primary/14 text-primary-text"><ScanLine className="size-6" aria-hidden /></span>
              <h2 className="mt-5 text-lg font-semibold tracking-tight">Drop a receipt here</h2>
              <p className="mt-1.5 text-sm text-muted">JPG, PNG or WebP, up to 8 MB</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button onClick={() => picker.current?.click()}><ImageUp /> Choose an image</Button>
                <Button variant="secondary" onClick={() => void scanSample()}><ReceiptText /> Try sample receipt</Button>
              </div>
              {stage.error && <p role="alert" className="mt-5 flex items-center gap-2 text-sm text-negative"><TriangleAlert className="size-4" aria-hidden /> {stage.error}</p>}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-[13px] text-muted">
              <p>Images are read on this device{ai.llm && useVision ? " only if AI vision fails" : " and are not sent to any AI service"}.{ws.kind === "personal" && cloudUser ? " The original is kept privately in your account." : ""}</p>
              {ai.llm && (
                <label className="flex items-center gap-3 text-foreground">
                  Use AI vision (sends the image to {ai.provider}) <Switch checked={useVision} onCheckedChange={setUseVision} />
                </label>
              )}
            </div>
          </Card>
        )}

        {stage.step === "saved" && (
          <Card>
            <div className="flex flex-col items-center py-6 text-center">
              <CircleCheck className="size-10 text-positive" aria-hidden />
              <h2 className="mt-4 text-lg font-semibold tracking-tight">{stage.merchant} is in your records</h2>
              <p className="mt-1 text-sm text-muted">Everything that depends on it has been recalculated.</p>
              {stage.changes.length > 0 && (
                <dl className="mt-6 w-full max-w-md divide-y rounded-xl border bg-sunken text-sm">
                  {stage.changes.map((c) => (
                    <div key={c.label} className="flex items-center justify-between gap-4 px-4 py-3">
                      <dt className="text-muted">{c.label}</dt>
                      <dd className="flex items-center gap-2 tabular-nums"><span className="text-muted">{c.from}</span><ArrowRight className="size-3.5 text-muted" aria-label="to" /><span className="font-semibold">{c.to}</span></dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button asChild><Link href="/dashboard">See the overview</Link></Button>
                <Button variant="secondary" onClick={reset}>Scan another</Button>
              </div>
            </div>
          </Card>
        )}

        {(stage.step === "reading" || stage.step === "failed" || stage.step === "review") && (
          <div className={cn("grid items-start gap-4", file && "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
            {file && (
              <Card className="p-4 sm:p-4">
                <div className="relative overflow-hidden rounded-xl bg-sunken">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL */}
                  <img src={file.url} alt={file.sample ? "Sample receipt" : "Your receipt"} className="mx-auto max-h-[34rem] w-auto max-w-full" />
                  {stage.step === "reading" && <span aria-hidden className="absolute inset-x-0 h-0.5 animate-scan bg-primary shadow-[0_0_18px_4px_var(--primary)]" />}
                </div>
                {file.sample && <p className="mt-3 text-xs text-muted">Bundled sample. The restaurant is fictional.</p>}
              </Card>
            )}
            <Card>
              {stage.step === "reading" && (
                <div role="status" className="py-14 text-center">
                  <p className="font-semibold">Reading your receipt</p>
                  <div className="mx-auto mt-5 h-1.5 max-w-xs overflow-hidden rounded-full bg-foreground/10">
                    <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round(stage.progress * 100)}%` }} />
                  </div>
                  <p className="mt-3 text-[13px] text-muted">{stage.progress < 0.2 ? "Loading text recognition" : `${Math.round(stage.progress * 100)}%`}</p>
                  <Button variant="ghost" size="sm" className="mt-4" onClick={reset}><X /> Cancel</Button>
                </div>
              )}
              {stage.step === "failed" && (
                <div role="alert" className="flex flex-col items-center py-10 text-center">
                  <TriangleAlert className="size-8 text-warning" aria-hidden />
                  <h2 className="mt-4 font-semibold">This receipt could not be read</h2>
                  <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted">{stage.message}</p>
                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    <Button onClick={() => file && void read(file.blob, file.sample)}><RotateCcw /> Try again</Button>
                    <Button variant="secondary" onClick={manual}><PencilLine /> Enter it by hand</Button>
                    <Button variant="ghost" onClick={reset}>Choose another image</Button>
                  </div>
                </div>
              )}
              {stage.step === "review" && (
                <>
                  <div className="mb-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 ref={review} tabIndex={-1} className="text-[15px] font-semibold outline-none">Check before saving</h2>
                      {stage.confidence !== null && (
                        <Badge tone={stage.confidence >= 0.8 ? "positive" : "warning"}>{Math.round(stage.confidence * 100)}% text confidence</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-[13px] leading-5 text-muted">{SOURCE[stage.extraction]}</p>
                  </div>
                  {stage.missing.length > 0 && (
                    <p className="mb-5 rounded-xl border border-warning/35 bg-warning/8 px-4 py-3 text-[13px] leading-5">
                      Could not find the {stage.missing.join(" or ")}. {stage.missing.includes("date") && "Today's date is filled in. "}Please check against the image.
                    </p>
                  )}
                  <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
                    <TransactionFields values={values} onChange={(p) => { setValues((v) => ({ ...v, ...p })); setErrors({}); }} errors={errors} base={base} today={today} rules={ws.merchantRules} showType={false} />
                    {duplicate && (
                      <p className="mt-5 rounded-xl border border-warning/35 bg-warning/8 px-4 py-3 text-[13px] leading-5">
                        You already have {money(duplicate.amount)} at {duplicate.merchant} on {formatDate(duplicate.date)}. Save again only if this is a separate purchase.
                      </p>
                    )}
                    <div className="mt-6 flex flex-wrap justify-end gap-2 border-t pt-5">
                      <Button variant="ghost" className="mr-auto" onClick={reset}>Discard</Button>
                      <Button type="submit" loading={saving}>{!saving && <CircleCheck />} Confirm and save</Button>
                    </div>
                  </form>
                  {stage.text && (
                    <details className="mt-4 text-[13px] text-muted">
                      <summary className="cursor-pointer">Show the recognised text</summary>
                      <pre className="scrollbar-slim mt-2 max-h-52 overflow-auto rounded-xl bg-sunken p-3 font-mono text-xs leading-5 whitespace-pre-wrap">{stage.text}</pre>
                    </details>
                  )}
                </>
              )}
            </Card>
          </div>
        )}
      </div>

      <Card className="mt-4">
        <CardHeader title="Saved receipts" description={history.length ? plural(ws.receipts.length, "receipt") : undefined} />
        {history.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {history.map((t) => {
              const r = receipts.get(t.receiptId!)!;
              return (
                <li key={t.id}>
                  <Link href={`/transactions?ids=${t.id}`} className="flex items-center gap-3 rounded-xl border bg-sunken p-3 hover:border-line-strong">
                    {r.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a stored data URL
                      <img src={r.thumbnail} alt="" className="h-14 w-11 rounded-md object-cover object-top" />
                    ) : (
                      <span className="grid h-14 w-11 place-items-center rounded-md bg-foreground/6"><ReceiptText className="size-4 text-muted" aria-hidden /></span>
                    )}
                    <span className="min-w-0 text-[13px]">
                      <span className="block truncate font-medium">{t.merchant}</span>
                      <span className="block text-muted tabular-nums">{money(t.amount)}, {formatDate(t.date)}</span>
                    </span>
                  </Link>
                  {r.storagePath && (
                    <Button variant="ghost" size="sm" className="mt-1" onClick={() => void openOriginal(r.storagePath!)}>Open original image</Button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Receipts you save are listed here with their transaction.</p>
        )}
      </Card>
    </>
  );
}
