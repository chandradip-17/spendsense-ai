import type { ISODate, MonthKey } from "@/lib/types";

/**
 * Calendar arithmetic on plain `YYYY-MM-DD` strings. Everything runs through
 * UTC so daylight-saving changes can never add or drop a day.
 */

const DAY = 86_400_000;

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayISO(): ISODate {
  return toISO(new Date());
}

function utc(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = utc(value);
  if (Number.isNaN(ms) || fromUtc(ms) !== value) return false;
  const year = Number(value.slice(0, 4));
  return year >= 1970 && year <= 2100;
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(utc(date) + days * DAY);
}

/** Whole days from `a` to `b`; positive when b is later. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((utc(b) - utc(a)) / DAY);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(date: ISODate): number {
  return new Date(utc(date)).getUTCDay();
}

export function isWeekend(date: ISODate): boolean {
  const d = weekday(date);
  return d === 0 || d === 6;
}

export function monthOf(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function dayOf(date: ISODate): number {
  return Number(date.slice(8, 10));
}

export function daysInMonth(month: MonthKey): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthStart(month: MonthKey): ISODate {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): ISODate {
  return `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
}

export function addMonthKey(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Add months, clamping the day (31 Jan + 1 month → 28/29 Feb). */
export function addMonths(date: ISODate, delta: number, anchorDay = dayOf(date)): ISODate {
  const month = addMonthKey(monthOf(date), delta);
  const day = Math.min(anchorDay, daysInMonth(month));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The same day range one month earlier, clamped to that month's length. */
export function comparableRange(start: ISODate, end: ISODate): { start: ISODate; end: ISODate } {
  const isFullMonth = end === monthEnd(monthOf(end)) && start === monthStart(monthOf(start));
  const prevStart = addMonths(start, -1);
  const prevEnd = isFullMonth ? monthEnd(addMonthKey(monthOf(end), -1)) : addMonths(end, -1);
  return { start: prevStart, end: prevEnd };
}

export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let ms = utc(start), last = utc(end); ms <= last; ms += DAY) out.push(fromUtc(ms));
  return out;
}

export function formatDate(
  date: ISODate,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(utc(date)));
}

export function formatMonth(month: MonthKey, style: "long" | "short" = "long"): string {
  return formatDate(monthStart(month), { month: style, year: "numeric" });
}

/** Up to `max` most recent complete months that `firstDate` fully covers, newest first. */
export function completeMonths(firstDate: ISODate, today: ISODate, max = 3): MonthKey[] {
  const out: MonthKey[] = [];
  for (let i = 1; i <= max; i++) {
    const month = addMonthKey(monthOf(today), -i);
    // Allow a few quiet days at the start before calling the month partial.
    if (firstDate > `${month}-05`) break;
    out.push(month);
  }
  return out;
}

export function relativeDay(date: ISODate, today: ISODate): string {
  const d = diffDays(date, today);
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d === -1) return "Tomorrow";
  if (date.slice(0, 4) !== today.slice(0, 4))
    return formatDate(date, { day: "numeric", month: "short", year: "numeric" });
  return formatDate(date);
}
