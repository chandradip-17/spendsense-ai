import { describe, expect, it } from "vitest";
import { answerQuestion, buildFactSheet, isGrounded, SUGGESTED_QUESTIONS } from "@/lib/ai/assistant";
import { createDemoWorkspace, createEmptyWorkspace } from "@/lib/demo/seed";
import { analyze } from "@/lib/finance/analysis";
import { categoryTotals, filterRange } from "@/lib/finance/calculations";
import { formatMoney } from "@/lib/finance/money";

const today = "2026-12-24";
const ws = createDemoWorkspace(today);
const analysis = analyze(ws, today);
const ask = (q: string) => answerQuestion(q, ws, analysis);

describe("built-in assistant", () => {
  it("answers every suggested question with a specific intent and facts", () => {
    const intents = SUGGESTED_QUESTIONS.map((q) => ask(q));
    expect(intents.map((a) => a.intent)).toEqual([
      "top-spending", "budget-risk", "why-change", "subscriptions", "reduce", "what-if", "category",
    ]);
    for (const a of intents) {
      expect(a.facts.length).toBeGreaterThan(0);
      expect(a.links.length).toBeGreaterThan(0);
    }
  });

  it("reports the same food total as the ledger", () => {
    const month = filterRange(ws.transactions, { start: "2026-12-01", end: today });
    const food = categoryTotals(month).find((c) => c.category === "Food and Dining")!;
    expect(ask("How much did I spend on food?").text).toContain(formatMoney(food.total, "USD"));
  });

  it("respects the period in the question", () => {
    expect(ask("How much did I spend on food last month?").text).toContain("November 2026");
    expect(ask("how much on transport in the last 30 days").text).toContain("last 30 days");
  });

  it("works out a 12-month effect from a monthly change", () => {
    const a = ask("What happens if I spend $20 less on transport?");
    expect(a.intent).toBe("what-if");
    expect(a.text).toContain("$240");
    expect(ask("What if I spend $10 less on transport every week?").text).toContain("$520");
  });

  it("caps a cut at what is actually spent", () => {
    expect(ask("What if I spend $99999 less on entertainment?").text).toContain("the most you could cut");
  });

  it("finds merchants by name", () => {
    const name = ws.transactions.find((t) => t.type === "expense")!.merchant;
    expect(ask(`how much did I spend at ${name} this year`).intent).toBe("merchant");
  });

  it("declines regulated advice", () => {
    expect(ask("Which stocks should I invest in?").intent).toBe("off-limits");
  });

  it("admits what it does not understand", () => {
    expect(ask("purple monkey dishwasher").intent).toBe("unknown");
  });

  it("handles an empty workspace", () => {
    const empty = createEmptyWorkspace();
    for (const q of SUGGESTED_QUESTIONS) expect(answerQuestion(q, empty, analyze(empty, today)).text).toContain("no transactions");
  });
});

describe("grounding guard", () => {
  const facts = buildFactSheet("Where did my money go?", ws, analysis);
  it("accepts figures that are in the facts", () => {
    expect(isGrounded(`You spent ${facts.this_month.expenses} so far.`, facts, "")).toBe(true);
    expect(isGrounded("Here are 3 steps to try.", facts, "")).toBe(true);
  });
  it("rejects invented figures", () => {
    expect(isGrounded("You spent $987,654 on food.", facts, "")).toBe(false);
    expect(isGrounded("Save $7 a day.", { a: "$20" }, "")).toBe(false);
    expect(isGrounded("That is 11% higher.", { a: "20%" }, "")).toBe(false);
  });
  it("keeps notes and ids out of the fact sheet", () => {
    const secret = { ...ws, transactions: ws.transactions.map((t) => ({ ...t, description: "SECRET NOTE" })) };
    const text = JSON.stringify(buildFactSheet("Where did my money go?", secret, analyze(secret, today)));
    expect(text).not.toContain("SECRET NOTE");
    expect(text).not.toContain(ws.transactions[0].id);
  });
});
