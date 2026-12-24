import type { Currency } from "@/lib/types";

const FRACTION_DIGITS: Record<Currency, number> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  INR: 2,
  JPY: 0,
};

const LOCALES: Record<Currency, string> = {
  USD: "en-US",
  EUR: "en-IE",
  GBP: "en-GB",
  INR: "en-IN",
  JPY: "en-US",
};

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  JPY: "¥",
};

/** Largest accepted amount: 1 billion major units. Keeps sums far from 2^53. */
export const MAX_MAJOR = 1_000_000_000;

export function minorFactor(currency: Currency): number {
  return 10 ** FRACTION_DIGITS[currency];
}

export function toMinor(major: number, currency: Currency): number {
  // The epsilon corrects binary artefacts such as 1.005 * 100 = 100.49999.
  return Math.round((major + Number.EPSILON * Math.sign(major)) * minorFactor(currency));
}

export function toMajor(minor: number, currency: Currency): number {
  return minor / minorFactor(currency);
}

/** An amount as someone would type it: "45" or "64.80", never "64.8". */
export function toInputText(minor: number, currency: Currency): string {
  const major = toMajor(minor, currency);
  return Number.isInteger(major) ? String(major) : major.toFixed(2);
}

const cache = new Map<string, Intl.NumberFormat>();
function formatter(currency: Currency, key: string, options: Intl.NumberFormatOptions) {
  const id = `${currency}:${key}`;
  let f = cache.get(id);
  if (!f) {
    f = new Intl.NumberFormat(LOCALES[currency], { style: "currency", currency, ...options });
    cache.set(id, f);
  }
  return f;
}

export interface FormatOptions {
  /** `whole` drops the fraction, `compact` abbreviates (12.9K). */
  style?: "exact" | "whole" | "compact";
  signed?: boolean;
}

export function formatMoney(
  minor: number,
  currency: Currency,
  { style = "exact", signed = false }: FormatOptions = {},
): string {
  const digits = FRACTION_DIGITS[currency];
  const signDisplay = signed ? "exceptZero" : "auto";
  const options: Intl.NumberFormatOptions =
    style === "compact"
      ? { notation: "compact", maximumFractionDigits: 1, minimumFractionDigits: 0, signDisplay }
      : style === "whole"
        ? { maximumFractionDigits: 0, minimumFractionDigits: 0, signDisplay }
        : { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay };
  const value = toMajor(minor, currency);
  // Avoid rendering "-$0".
  return formatter(currency, `${style}:${signed}`, options).format(Object.is(value, -0) ? 0 : value);
}

/**
 * Parse user-entered text into minor units. Returns null for anything that is
 * not a finite, positive amount within range.
 */
export function parseAmount(input: string, currency: Currency): number | null {
  let s = input.trim().replace(/[\s\u00a0$€£₹¥]/g, "");
  if (!s) return null;
  const comma = s.lastIndexOf(",");
  const dot = s.lastIndexOf(".");
  if (comma > dot && /,\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_MAJOR) return null;
  const minor = toMinor(n, currency);
  return minor > 0 ? minor : null;
}

/** Convert between currencies with an explicit, user-supplied rate. */
export function convertMinor(
  amount: number,
  from: Currency,
  to: Currency,
  rate: number,
): number {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("Conversion rate must be positive");
  return toMinor(toMajor(amount, from) * rate, to);
}

export function percent(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}
