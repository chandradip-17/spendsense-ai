import {
  CATEGORIES,
  PAYMENT_METHODS,
  type Category,
  type Currency,
  type ISODate,
  type PaymentMethod,
  type Transaction,
  type TransactionType,
} from "./types";
import { suggestCategory } from "./categorize";
import { normalizeMerchant } from "./finance/calculations";
import { isValidISODate } from "./finance/dates";
import { parseAmount, toMajor } from "./finance/money";

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const COLUMNS = [
  "date",
  "type",
  "merchant",
  "amount",
  "currency",
  "category",
  "payment_method",
  "description",
  "tags",
  "recurring",
] as const;

/** Quote when needed, and neutralise values a spreadsheet would run as a formula. */
export function csvCell(value: string | number | boolean): string {
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | boolean)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function transactionsToCsv(txs: Transaction[]): string {
  return toCsv([
    [...COLUMNS],
    ...txs.map((t) => [
      t.date,
      t.type,
      t.merchant,
      toMajor(t.amount, t.currency),
      t.currency,
      t.category,
      t.paymentMethod,
      t.description,
      t.tags.join("|"),
      t.recurring,
    ]),
  ]);
}

/** RFC 4180 parser: quoted fields, escaped quotes, embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/[\r\n]|$/));
  const delimiter = !firstLine.includes(",") && firstLine.includes(";") ? ";" : ",";
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Identity used for duplicate detection: same day, type, amount and merchant. */
export function fingerprint(t: Pick<Transaction, "date" | "type" | "amount" | "merchant">): string {
  return `${t.date}|${t.type}|${t.amount}|${normalizeMerchant(t.merchant)}`;
}

export type ImportedFields = Pick<
  Transaction,
  | "merchant"
  | "amount"
  | "type"
  | "category"
  | "date"
  | "paymentMethod"
  | "description"
  | "tags"
  | "recurring"
>;

export interface ImportRow {
  line: number;
  status: "ready" | "duplicate" | "error";
  errors: string[];
  raw: string;
  tx: ImportedFields | null;
}

export interface ImportPreview {
  rows: ImportRow[];
  ready: number;
  duplicates: number;
  errors: number;
  /** A problem with the file as a whole; no rows are usable. */
  fatal: string | null;
}

const ALIASES: Record<string, string[]> = {
  date: ["date", "transaction date", "posted date", "posting date", "value date"],
  merchant: ["merchant", "payee", "name", "narration", "details", "vendor"],
  amount: ["amount", "value", "transaction amount"],
  debit: ["debit", "withdrawal", "withdrawal amt", "money out"],
  credit: ["credit", "deposit", "deposit amt", "money in"],
  type: ["type", "transaction type"],
  currency: ["currency", "ccy"],
  category: ["category"],
  payment_method: ["payment_method", "payment method", "method"],
  description: ["description", "memo", "notes", "note", "reference"],
  tags: ["tags", "labels"],
  recurring: ["recurring"],
};

export function parseImportDate(value: string): ISODate | null {
  const s = value.trim();
  if (isValidISODate(s)) return s;
  const iso = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  const pad = (x: string) => x.padStart(2, "0");
  if (iso) {
    const d = `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
    return isValidISODate(d) ? d : null;
  }
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  // Only accept an unambiguous order; guessing 03/04 would corrupt history.
  if (a <= 12 && b <= 12 && a !== b) return null;
  const d = a > 12 ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  return isValidISODate(d) ? d : null;
}

const unguard = (s: string) => s.trim().replace(/^'(?=[=+\-@])/, "");

export function previewImport(
  text: string,
  existing: Transaction[],
  baseCurrency: Currency,
  rules: Record<string, Category>,
  today: ISODate,
): ImportPreview {
  const empty = (fatal: string): ImportPreview => ({ rows: [], ready: 0, duplicates: 0, errors: 0, fatal });
  const table = parseCsv(text);
  if (table.length < 2) return empty("The file needs a header row and at least one transaction.");
  if (table.length - 1 > MAX_IMPORT_ROWS) return empty(`The file has more than ${MAX_IMPORT_ROWS} rows. Split it and import each part.`);

  const header = table[0].map((h) => h.trim().toLowerCase());
  const index: Record<string, number> = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const i = names.map((name) => header.indexOf(name)).find((x) => x >= 0);
    if (i !== undefined) index[field] = i;
  }
  // Many bank exports only have a description column; use it as the merchant.
  if (index.merchant === undefined && index.description !== undefined) index.merchant = index.description;
  const hasAmount = index.amount !== undefined || index.debit !== undefined || index.credit !== undefined;
  const missing = [
    index.date === undefined && "date",
    index.merchant === undefined && "merchant",
    !hasAmount && "amount",
  ].filter(Boolean);
  if (missing.length) return empty(`Missing required column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);

  const seen = new Set(existing.map(fingerprint));
  const rows: ImportRow[] = table.slice(1).map((cells, i) => {
    const get = (f: string) => (index[f] === undefined ? "" : unguard(cells[index[f]] ?? ""));
    const errors: string[] = [];
    const date = parseImportDate(get("date"));
    if (!date) errors.push(`Date "${get("date")}" is missing or ambiguous. Use YYYY-MM-DD.`);
    else if (date > today) errors.push("The date is in the future.");
    const merchant = get("merchant").slice(0, 80);
    if (!merchant) errors.push("Merchant is missing.");

    let type: TransactionType | null = null;
    let rawAmount = "";
    if (index.amount !== undefined && get("amount")) {
      rawAmount = get("amount");
      const negative = /^\s*[-(]/.test(rawAmount) || /-\s*$/.test(rawAmount);
      rawAmount = rawAmount.replace(/[()-]/g, "");
      const declared = get("type").toLowerCase();
      type = /^(income|credit|cr|deposit)$/.test(declared)
        ? "income"
        : /^(expense|debit|dr|withdrawal|payment|sale)$/.test(declared)
          ? "expense"
          : negative || !header.includes("type")
            ? "expense"
            : null;
      if (!type) errors.push(`Type "${get("type")}" is not income or expense.`);
    } else if (get("debit")) {
      rawAmount = get("debit").replace(/-/g, "");
      type = "expense";
    } else if (get("credit")) {
      rawAmount = get("credit").replace(/-/g, "");
      type = "income";
    }
    const amount = parseAmount(rawAmount, baseCurrency);
    if (amount === null) errors.push(`Amount "${rawAmount}" is not a positive number.`);
    const currency = get("currency").toUpperCase();
    if (currency && currency !== baseCurrency)
      errors.push(`Currency is ${currency} but this workspace uses ${baseCurrency}. Convert it first.`);

    const raw = cells.join(", ").slice(0, 160);
    if (errors.length || !date || !type || amount === null)
      return { line: i + 2, status: "error", errors, raw, tx: null };

    const given = CATEGORIES.find((c) => c.toLowerCase() === get("category").toLowerCase());
    const description = index.description === index.merchant ? "" : get("description").slice(0, 300);
    const guess = suggestCategory(merchant, description, rules).category;
    const category: Category =
      type === "income" ? "Income" : given && given !== "Income" ? given : guess === "Income" ? "Other" : guess;
    const method = PAYMENT_METHODS.find((p) => p.toLowerCase() === get("payment_method").toLowerCase());
    const tx: ImportedFields = {
      merchant,
      amount,
      type,
      category,
      date,
      paymentMethod: method ?? ("Debit card" as PaymentMethod),
      description,
      tags: get("tags").split(/[|;]/).map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, 10),
      recurring: /^(true|yes|1)$/i.test(get("recurring")),
    };
    const id = fingerprint(tx);
    const duplicate = seen.has(id);
    seen.add(id);
    return { line: i + 2, status: duplicate ? "duplicate" : "ready", errors: [], raw, tx };
  });
  const count = (s: ImportRow["status"]) => rows.filter((r) => r.status === s).length;
  return { rows, ready: count("ready"), duplicates: count("duplicate"), errors: count("error"), fatal: null };
}
