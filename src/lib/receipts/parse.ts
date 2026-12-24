import type { Category, Currency, ISODate } from "@/lib/types";
import { suggestCategory } from "@/lib/categorize";
import { isValidISODate } from "@/lib/finance/dates";
import { parseAmount } from "@/lib/finance/money";

export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
/** The database refuses anything larger. The app shrinks photos before storing them. */
export const MAX_STORED_IMAGE_BYTES = 1_000_000;

export interface ReceiptFields {
  merchant: string | null;
  date: ISODate | null;
  total: number | null;
  tax: number | null;
  category: Category;
  currency: Currency | null;
}

/** The image type according to the file's own signature, not its declared type. */
export function receiptMediaType(b: Uint8Array): (typeof RECEIPT_TYPES)[number] | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function validateReceiptFile(file: Blob): Promise<string | null> {
  if (file.size === 0) return "This file is empty. Choose another image.";
  if (file.size > MAX_RECEIPT_BYTES) return "This image is larger than 8 MB. Choose a smaller one.";
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return receiptMediaType(head) ? null : "Only JPG, PNG and WebP images can be scanned.";
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): ISODate | null {
  const year = y < 100 ? 2000 + y : y;
  const s = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidISODate(s) ? s : null;
}

export function findReceiptDate(text: string, today: ISODate): ISODate | null {
  const candidates: (ISODate | null)[] = [];
  for (const m of text.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g))
    candidates.push(iso(+m[1], +m[2], +m[3]));
  for (const m of text.matchAll(/\b(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s,-]+(20\d{2}|\d{2})\b/g))
    candidates.push(iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]));
  for (const m of text.matchAll(/\b([A-Za-z]{3})[a-z]*\.?\s(\d{1,2}),?\s(20\d{2})\b/g))
    candidates.push(iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]));
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2}|\d{2})\b/g)) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    const monthFirst = iso(y, a, b);
    const dayFirst = iso(y, b, a);
    // Prefer month-first unless it is impossible or in the future.
    candidates.push(monthFirst && monthFirst <= today ? monthFirst : dayFirst);
  }
  return candidates.find((c): c is ISODate => c !== null && c <= today) ?? null;
}

const AMOUNT = /(\d{1,3}(?:[,\s]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*$/;

function lineAmount(line: string, currency: Currency): number | null {
  // OCR often adds a space inside "64 .80" and reads a trailing mark.
  const clean = line.replace(/(\d)\s+([.,])\s*(\d)/g, "$1$2$3").replace(/[^\d.,\s]+$/g, "").trim();
  const m = clean.match(AMOUNT);
  return m ? parseAmount(m[1].replace(/\s/g, ""), currency) : null;
}

/** Turn raw OCR text into fields. Anything not found stays null for the user to fill in. */
export function parseReceiptText(
  text: string,
  baseCurrency: Currency,
  today: ISODate,
  rules: Record<string, Category> = {},
): ReceiptFields {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const currency: Currency | null = /₹|\bINR\b|\bRs\.?\s?\d/i.test(text)
    ? "INR"
    : /€|\bEUR\b/.test(text)
      ? "EUR"
      : /£|\bGBP\b/.test(text)
        ? "GBP"
        : /¥|\bJPY\b/.test(text)
          ? "JPY"
          : /\$|\bUSD\b/.test(text)
            ? "USD"
            : null;
  const unit = currency ?? baseCurrency;

  const merchant =
    lines
      .slice(0, 6)
      .map((l) => l.replace(/[^\p{L}\p{N}&'’.+\- ]/gu, "").replace(/\s+/g, " ").trim())
      .find(
        (l) =>
          (l.match(/\p{L}/gu)?.length ?? 0) >= 3 &&
          !/^(receipt|invoice|tax invoice|welcome|thank|date|time|order|table|server|tel|phone|www|bill)\b/i.test(l) &&
          !/\d{3,}/.test(l),
      ) ?? null;

  const find = (re: RegExp, not?: RegExp) => {
    const hits = lines
      .filter((l) => re.test(l) && !not?.test(l))
      .map((l) => lineAmount(l, unit))
      .filter((v): v is number => v !== null);
    return hits.length ? Math.max(...hits) : null;
  };
  const total =
    find(/\b(grand\s*total|total\s*(due|paid|amount)|amount\s*(due|paid)|balance\s*due)\b/i) ??
    find(/\btotal\b/i, /sub\s*-?\s*total|total\s*(items?|qty|savings|tax)/i);
  const tax = find(/\b(sales\s*tax|tax|vat|gst|cgst|sgst)\b/i, /tax\s*(invoice|id)|\btotal\b|(vat|gst)\s*(no|reg|in)/i);

  const title = merchant && merchant === merchant.toUpperCase()
    ? merchant.toLowerCase().replace(/(^|[\s&-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    : merchant;
  const suggested = suggestCategory(title ?? "", lines.join(" ").slice(0, 600), rules).category;
  return {
    merchant: title?.slice(0, 80) ?? null,
    date: findReceiptDate(text, today),
    total,
    tax: tax !== null && total !== null && tax < total ? tax : null,
    category: suggested === "Income" ? "Other" : suggested,
    currency,
  };
}
