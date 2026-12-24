import { describe, expect, it } from "vitest";
import { parseExpense } from "@/lib/parse-expense";
import { suggestCategory } from "@/lib/categorize";
import { parseImportDate, previewImport, transactionsToCsv, parseCsv, csvCell } from "@/lib/csv";
import { findReceiptDate, parseReceiptText, validateReceiptFile } from "@/lib/receipts/parse";
import { tx } from "./helpers";

const today = "2025-05-14"; // Wednesday

describe("quick add", () => {
  it("parses the reference phrase", () => {
    expect(parseExpense("Spent 450 on lunch at Starbucks yesterday", today, "USD")).toMatchObject({
      merchant: "Starbucks", amount: 45000, date: "2025-05-13", category: "Food and Dining", type: "expense", description: "Lunch", notes: [],
    });
  });
  it.each([
    ["$12.50 uber to the airport last friday", { amount: 1250, date: "2025-05-09" }],
    ["paid ₹2,300 for groceries at BigBasket on 3 May", { amount: 230000, currency: "INR", date: "2025-05-03", merchant: "BigBasket", category: "Food and Dining" }],
    ["Netflix 15.99", { merchant: "Netflix", amount: 1599, date: today, category: "Subscriptions" }],
    ["received 2k from Acme Studio 2 days ago", { type: "income", category: "Income", amount: 200000, merchant: "Acme Studio", date: "2025-05-12" }],
    ["bought shoes for 80 on December 20", { amount: 8000, date: "2024-12-20", category: "Shopping" }],
  ])("parses %s", (text, expected) => {
    expect(parseExpense(text, today, "USD")).toMatchObject(expected);
  });
  it("never invents missing details", () => {
    const p = parseExpense("coffee", today, "USD");
    expect(p.amount).toBeNull();
    expect(p.notes.join(" ")).toContain("No amount found");
    expect(parseExpense("", today, "USD")).toMatchObject({ merchant: "", amount: null });
  });
});

describe("categorization", () => {
  it.each([
    ["Uber", "Transport"], ["Uber Eats", "Food and Dining"], ["Netflix", "Subscriptions"], ["Spotify", "Subscriptions"],
    ["Amazon", "Shopping"], ["Coursera", "Education"], ["Starbucks", "Food and Dining"], ["AMAZON.COM", "Shopping"],
  ])("%s → %s", (merchant, category) => expect(suggestCategory(merchant).category).toBe(category));
  it("prefers the user's own rule", () => {
    expect(suggestCategory("Amazon", "", { amazon: "Education" })).toEqual({ category: "Education", source: "your rule" });
  });
  it("says when it does not know, and ignores prototype keys", () => {
    expect(suggestCategory("Zxqv")).toEqual({ category: "Other", source: "none" });
    expect(suggestCategory("constructor").category).toBe("Other");
  });
});

describe("CSV", () => {
  const existing = [tx({ date: "2025-05-01", amount: 1250, merchant: "Starbucks" })];
  it("round-trips an export", () => {
    const list = [tx({ date: "2025-05-02", amount: 123456, merchant: 'Joe\'s "Diner", Main St', description: "=SUM(A1)", tags: ["a", "b"], category: "Food and Dining" })];
    const p = previewImport(transactionsToCsv(list), [], "USD", {}, today);
    expect(p).toMatchObject({ ready: 1, errors: 0, fatal: null });
    expect(p.rows[0].tx).toMatchObject({ merchant: 'Joe\'s "Diner", Main St', amount: 123456, tags: ["a", "b"], description: "=SUM(A1)", category: "Food and Dining" });
  });
  it("neutralises spreadsheet formulas but not numbers", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-5)).toBe("-5");
  });
  it("detects duplicates against existing data and within the file", () => {
    const p = previewImport("date,merchant,amount\n2025-05-01,STARBUCKS #221,12.50\n2025-05-02,Target,9\n2025-05-02,Target,9.00", existing, "USD", {}, today);
    expect(p.rows.map((r) => r.status)).toEqual(["duplicate", "ready", "duplicate"]);
  });
  it("rejects bad rows with a reason and keeps good ones", () => {
    const p = previewImport("date,merchant,amount,currency\n2025-02-30,A,5,USD\n2025-05-02,,5,USD\n2025-05-02,B,-,USD\n2025-05-02,C,5,EUR\n2030-01-01,D,5,USD\n2025-05-03,E,5,USD", [], "USD", {}, today);
    expect(p).toMatchObject({ errors: 5, ready: 1 });
    expect(p.rows.slice(0, 5).every((r) => r.errors.length > 0)).toBe(true);
  });
  it("reports missing columns", () => {
    expect(previewImport("foo,bar\n1,2", [], "USD", {}, today).fatal).toContain("date, merchant, amount");
    expect(previewImport("", [], "USD", {}, today).fatal).toBeTruthy();
  });
  it("reads bank-style debit and credit columns", () => {
    const p = previewImport("Date,Description,Debit,Credit\n2025-05-02,Rent payment,900,\n2025-05-03,Payroll,,3000", [], "USD", {}, today);
    expect(p.rows.map((r) => [r.tx?.type, r.tx?.amount])).toEqual([["expense", 90000], ["income", 300000]]);
  });
  it("refuses ambiguous dates instead of guessing", () => {
    expect(parseImportDate("03/04/2025")).toBeNull();
    expect(parseImportDate("25/04/2025")).toBe("2025-04-25");
    expect(parseImportDate("04/25/2025")).toBe("2025-04-25");
  });
  it("parses quoted newlines", () => {
    expect(parseCsv('a,b\n"x\ny","1,2"')).toEqual([["a", "b"], ["x\ny", "1,2"]]);
  });
});

describe("receipt text", () => {
  const text = "HARVEST TABLE KITCHEN\n48 Orchard Lane\nDate 13 May 2025\nCurrency USD\nGrilled salmon 26.00\nSubtotal 60.00\nSales tax 4.80\nTOTAL 64.80\nThank you";
  it("extracts the main fields", () => {
    expect(parseReceiptText(text, "USD", today)).toEqual({ merchant: "Harvest Table Kitchen", date: "2025-05-13", total: 6480, tax: 480, category: "Food and Dining", currency: "USD" });
  });
  it("leaves unknown fields empty", () => {
    expect(parseReceiptText("??\n12", "USD", today)).toMatchObject({ merchant: null, date: null, total: null, tax: null });
  });
  it("reads several date formats and ignores future dates", () => {
    expect(findReceiptDate("05/13/2025 14:22", today)).toBe("2025-05-13");
    expect(findReceiptDate("13/05/2025", today)).toBe("2025-05-13");
    expect(findReceiptDate("May 13, 2025", today)).toBe("2025-05-13");
    expect(findReceiptDate("2031-01-01", today)).toBeNull();
  });
  it("checks file signatures", async () => {
    expect(await validateReceiptFile(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8])]))).toBeNull();
    expect(await validateReceiptFile(new Blob(["<svg onload=alert(1)>"], { type: "image/png" }))).toContain("Only JPG");
    expect(await validateReceiptFile(new Blob([]))).toContain("empty");
  });
});
