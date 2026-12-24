import { describe, expect, it } from "vitest";
import { convertMinor, formatMoney, parseAmount, toMinor } from "@/lib/finance/money";
import { addDays, addMonths, comparableRange, diffDays, eachDay, isValidISODate } from "@/lib/finance/dates";

describe("money", () => {
  it("formats each supported currency with its own conventions", () => {
    expect(formatMoney(123456, "USD")).toBe("$1,234.56");
    expect(formatMoney(12345678, "INR")).toBe("₹1,23,456.78");
    expect(formatMoney(123456, "GBP")).toBe("£1,234.56");
    expect(formatMoney(123456, "EUR")).toBe("€1,234.56");
    expect(formatMoney(1234, "JPY")).toBe("¥1,234");
  });
  it("supports signed, whole and compact styles", () => {
    expect(formatMoney(150000, "USD", { signed: true })).toBe("+$1,500.00");
    expect(formatMoney(-150049, "USD", { style: "whole" })).toBe("-$1,500");
    expect(formatMoney(1290000, "USD", { style: "compact" })).toBe("$12.9K");
  });
  it("converts to minor units without float drift", () => {
    expect(toMinor(1.005, "USD")).toBe(101);
    expect(toMinor(19.99, "USD")).toBe(1999);
    expect(toMinor(1500, "JPY")).toBe(1500);
  });
  it("parses user input and rejects invalid amounts", () => {
    expect(parseAmount("$1,234.50", "USD")).toBe(123450);
    expect(parseAmount("1.234,50", "EUR")).toBe(123450);
    expect(parseAmount("12,5", "EUR")).toBe(1250);
    expect(parseAmount("1,234", "USD")).toBe(123400);
    for (const bad of ["", "0", "-5", "abc", "1.2.3", "1e5", "Infinity", "9999999999"])
      expect(parseAmount(bad, "USD")).toBeNull();
  });
  it("converts only with an explicit positive rate", () => {
    expect(convertMinor(1000, "USD", "INR", 83.5)).toBe(83500);
    expect(convertMinor(1000, "USD", "JPY", 150)).toBe(1500);
    expect(() => convertMinor(100, "USD", "EUR", 0)).toThrow();
    expect(() => convertMinor(100, "USD", "EUR", Number.NaN)).toThrow();
  });
});

describe("dates", () => {
  it("validates real calendar dates", () => {
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2025-02-29")).toBe(false);
    expect(isValidISODate("2025-13-01")).toBe(false);
    expect(isValidISODate("1/2/2025")).toBe(false);
  });
  it("clamps month arithmetic", () => {
    expect(addMonths("2025-01-31", 1)).toBe("2025-02-28");
    expect(addMonths("2025-02-28", 1, 31)).toBe("2025-03-31");
    expect(addMonths("2025-01-15", -1)).toBe("2024-12-15");
  });
  it("compares like with like", () => {
    expect(comparableRange("2025-03-01", "2025-03-14")).toEqual({ start: "2025-02-01", end: "2025-02-14" });
    expect(comparableRange("2025-02-01", "2025-02-28")).toEqual({ start: "2025-01-01", end: "2025-01-31" });
    expect(comparableRange("2025-03-01", "2025-03-30")).toEqual({ start: "2025-02-01", end: "2025-02-28" });
  });
  it("counts days across daylight-saving changes", () => {
    expect(diffDays("2025-03-01", "2025-04-01")).toBe(31);
    expect(addDays("2025-10-25", 2)).toBe("2025-10-27");
    expect(eachDay("2025-12-30", "2026-01-02")).toHaveLength(4);
  });
});
