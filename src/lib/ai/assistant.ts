import type { Analysis } from "@/lib/finance/analysis";
import {
  balanceAt,
  categoryTotals,
  filterRange,
  merchantTotals,
  monthRange,
  normalizeMerchant,
  savingsRate,
  totalExpenses,
  totalIncome,
  type DateRange,
} from "@/lib/finance/calculations";
import { addDays, addMonthKey, comparableRange, formatDate, formatMonth, monthOf, monthStart } from "@/lib/finance/dates";
import { formatMoney, toMinor } from "@/lib/finance/money";
import { activeRecurring, findOverlaps, scheduledCharges } from "@/lib/finance/recurring";
import { compare, project, SPEND_KEYS, SPEND_LABELS, spendKeyFor, type SpendKey } from "@/lib/finance/simulator";
import type { Evidence } from "@/lib/finance/warnings";
import type { ExpenseCategory, ScenarioInputs, Transaction, Workspace } from "@/lib/types";

/**
 * The built-in assistant. It matches a question to an intent and answers from
 * calculated facts. No language model is involved, so it works offline. When a
 * model is configured, the same facts are what the model is allowed to use.
 */
export type Intent =
  | "help" | "top-spending" | "category" | "merchant" | "subscriptions" | "why-change" | "reduce" | "what-if"
  | "budget-risk" | "savings" | "income" | "forecast" | "balance" | "health" | "unusual" | "largest"
  | "total" | "off-limits" | "unknown";

export interface Answer {
  intent: Intent;
  text: string;
  facts: Evidence[];
  links: { label: string; href: string }[];
}

export const SUGGESTED_QUESTIONS = [
  "Where did most of my money go this month?",
  "Which category is most likely to exceed its budget?",
  "Why is my spending higher this month?",
  "Which subscriptions cost me the most?",
  "Can I reduce my expenses by 10%?",
  "What happens if I spend $100 less on shopping?",
  "How much did I spend on food?",
];

const CATEGORY_WORDS: [ExpenseCategory, RegExp][] = [
  ["Food and Dining", /\b(food|dining|restaurants?|eating( out)?|grocer(y|ies)|coffee|lunch(es)?|dinners?|takeaway|delivery)\b/],
  ["Transport", /\b(transport(ation)?|commut(e|ing)|taxis?|cabs?|rides?|fuel|gas(oline)?|petrol|trains?|bus(es)?)\b/],
  ["Shopping", /\b(shopping|clothes|clothing|online orders)\b/],
  ["Education", /\b(education|courses?|books|tuition)\b/],
  ["Entertainment", /\b(entertainment|movies?|cinema|games?|gaming|concerts?|fun)\b/],
  ["Health", /\b(health(care)?|medical|pharmacy|doctors?|medicine)\b/],
  ["Utilities", /\b(utilit(y|ies)|electricity|water bill|internet|phone bill)\b/],
  ["Rent", /\b(rent|housing|mortgage)\b/],
  ["Subscriptions", /\b(subscriptions?|streaming)\b/],
  ["Travel", /\b(travel(ling)?|flights?|hotels?|trips?|vacations?|holidays?)\b/],
  ["Personal Care", /\b(personal care|haircuts?|salon|beauty)\b/],
];

function findCategory(q: string): ExpenseCategory | null {
  return CATEGORY_WORDS.find(([, re]) => re.test(q))?.[0] ?? null;
}

function findPeriod(q: string, today: string): { range: DateRange; label: string } {
  const month = monthOf(today);
  if (/\blast month\b|\bprevious month\b/.test(q)) {
    const m = addMonthKey(month, -1);
    return { range: monthRange(m, today), label: `in ${formatMonth(m)}` };
  }
  if (/\btoday\b/.test(q)) return { range: { start: today, end: today }, label: "today" };
  if (/\byesterday\b/.test(q)) {
    const d = addDays(today, -1);
    return { range: { start: d, end: d }, label: "yesterday" };
  }
  if (/\b(this|last|past) week\b|\b(last|past) (7|seven) days\b/.test(q))
    return { range: { start: addDays(today, -6), end: today }, label: "in the last 7 days" };
  if (/\b(last|past) (30|thirty) days\b/.test(q))
    return { range: { start: addDays(today, -29), end: today }, label: "in the last 30 days" };
  if (/\b(last|past) (3|three) months\b|\bquarter\b/.test(q))
    return { range: { start: addDays(today, -89), end: today }, label: "in the last 90 days" };
  if (/\bthis year\b|\byear to date\b/.test(q))
    return { range: { start: `${today.slice(0, 4)}-01-01`, end: today }, label: `in ${today.slice(0, 4)} so far` };
  if (/\b(all time|ever|in total|overall)\b/.test(q)) return { range: { start: "1970-01-01", end: today }, label: "across all your records" };
  return { range: monthRange(month, today), label: "so far this month" };
}

function findMerchant(q: string, txs: Transaction[]): string | null {
  const text = ` ${normalizeMerchant(q)} `;
  let best: string | null = null;
  for (const key of new Set(txs.filter((t) => t.type === "expense").map((t) => normalizeMerchant(t.merchant))))
    if (key.length >= 3 && text.includes(` ${key} `) && key.length > (best?.length ?? 0)) best = key;
  return best;
}

const FLEXIBLE: SpendKey[] = ["food", "transport", "shopping", "subscriptions", "entertainment"];

export function answerQuestion(question: string, ws: Workspace, a: Analysis): Answer {
  const q = question.toLowerCase().replace(/[’']/g, "'").trim();
  const currency = ws.settings.baseCurrency;
  const exact = (v: number) => formatMoney(v, currency);
  const whole = (v: number) => formatMoney(v, currency, { style: "whole" });
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const { today, forecast: f } = a;
  const txs = ws.transactions.filter((t) => t.date <= today);
  const period = findPeriod(q, today);
  const scoped = filterRange(txs, period.range);
  const spanQuery = `start=${period.range.start}&end=${period.range.end}`;
  const make = (intent: Intent, text: string, facts: Evidence[] = [], links: Answer["links"] = []): Answer => ({ intent, text, facts, links });
  const list = (names: string[]) =>
    names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

  if (/\b(invest(ing|ment)?|stocks?|crypto|bitcoin|shares|etfs?|mutual funds?|loans?|insurance|pension|tax (advice|return|deduct\w*))\b/.test(q))
    return make(
      "off-limits",
      "I can't advise on investments, loans, insurance or tax. A licensed professional can. I can show how much room your own spending leaves each month.",
      [{ label: "Typical monthly surplus", value: whole(project(a.baseline).savings) }],
      [{ label: "Open the simulator", href: "/simulator" }],
    );

  if (!q || /^(hi|hello|hey|help|thanks|thank you)\b|\bwhat can you do\b/.test(q))
    return make("help", "Ask me about your spending, budgets, subscriptions or what would happen if you changed something. I answer from your recorded transactions.");

  if (!txs.length)
    return make("unknown", "There are no transactions yet, so there is nothing for me to work from. Add an expense or import a CSV first.", [], [
      { label: "Go to transactions", href: "/transactions" },
    ]);

  const category = findCategory(q);

  // What if I spend X less (or more) on a category?
  const money = q.match(/(?:[$€£₹¥]|\brs\.?\s?|\binr\s?|\busd\s?)?\s?(\d[\d,]*(?:\.\d{1,2})?)\s?(%|percent)?/);
  const isChange = /\b(less|fewer|cut|reduce|save|lower|drop|more|extra|stop|cancel)\b/.test(q);
  if (/\b(what (happens )?if|if i|what would|suppose)\b/.test(q) && isChange) {
    const more = /\b(more|extra)\b/.test(q) && !/\bless\b/.test(q);
    const key: SpendKey = category ? spendKeyFor(category) : "other";
    const base = a.baseline[key];
    const stop = /\b(stop|cancel|no more)\b/.test(q) && !money;
    const isPct = !!money?.[2];
    const n = money ? Number(money[1].replace(/,/g, "")) : 0;
    let amount = stop ? base : isPct ? Math.round((base * n) / 100) : toMinor(n, currency);
    if (/\b(a|per|each|every) week\b|\bweekly\b/.test(q) && !isPct) amount = Math.round((amount * 52) / 12);
    if (category && (amount > 0 || stop)) {
      const capped = !more && amount > base;
      if (capped) amount = base;
      const next: ScenarioInputs = { ...a.baseline, [key]: base + (more ? amount : -amount) };
      const r = compare(a.baseline, next);
      const label = key === "other" ? category : SPEND_LABELS[key];
      return make(
        "what-if",
        `${capped ? `You usually spend about ${whole(base)} a month on ${label}, so that is the most you could cut. ` : ""}Spending ${whole(amount)} ${more ? "more" : "less"} on ${label} each month would ${more ? "lower" : "raise"} your savings by ${whole(Math.abs(r.yearlyGain))} over 12 months. That assumes your income and other spending stay the same.`,
        [
          { label: `${label} now`, value: `${whole(base)} a month` },
          { label: "Monthly savings", value: `${whole(r.baseline.savings)} to ${whole(r.simulated.savings)}` },
          { label: "After 6 months", value: formatMoney(r.monthlyGain * 6, currency, { style: "whole", signed: true }) },
          { label: "After 12 months", value: formatMoney(r.yearlyGain, currency, { style: "whole", signed: true }) },
        ],
        [{ label: "Try it in the simulator", href: key === "food" ? "/simulator?preset=dining" : "/simulator" }],
      );
    }
    if (!category)
      return make("what-if", "Tell me which category and how much, for example: What happens if I spend 100 less on shopping?", [], [{ label: "Open the simulator", href: "/simulator" }]);
  }

  // Can I reduce expenses by N%?
  if (/\b(reduce|cut|lower|trim|save more|spend less)\b/.test(q) && !category) {
    const share = money?.[2] ? Math.min(90, Math.max(1, Number(money[1].replace(/,/g, "")))) / 100 : 0.1;
    const base = project(a.baseline);
    const target = Math.round(base.expenses * share);
    const flexible = FLEXIBLE.map((k) => ({ key: k, amount: a.baseline[k] })).filter((x) => x.amount > 0).sort((x, y) => y.amount - x.amount);
    const room = flexible.reduce((s, x) => s + x.amount, 0);
    const cut = room > 0 ? target / room : Infinity;
    const top = flexible.slice(0, 3);
    const verdict =
      cut <= 0.2
        ? `Yes, that looks reachable. A ${pct(share)} reduction means spending ${whole(target)} less each month, which is a ${pct(cut)} trim across your flexible categories.`
        : cut <= 0.45
          ? `It is possible but would take real changes. A ${pct(share)} reduction means ${whole(target)} less each month, or ${pct(cut)} off your flexible categories.`
          : `That would be hard without changing rent or other fixed costs. A ${pct(share)} reduction is ${whole(target)} a month, but your flexible spending is only ${whole(room)}.`;
    return make(
      "reduce",
      `${verdict} The largest places to look are ${list(top.map((t) => SPEND_LABELS[t.key].toLowerCase()))}.`,
      [
        { label: "Typical monthly expenses", value: whole(base.expenses) },
        { label: `Target cut (${pct(share)})`, value: whole(target) },
        ...(cut <= 1 ? top.map((t) => ({ label: `${SPEND_LABELS[t.key]}, ${whole(t.amount)} a month`, value: `cut ${whole(t.amount * cut)}` })) : []),
        { label: "Saved over 12 months", value: whole(target * 12) },
      ],
      [{ label: "Test it in the simulator", href: "/simulator?preset=save10" }, { label: "Ways to save", href: "/insights" }],
    );
  }

  if (/\bbudgets?\b/.test(q) || /\b(exceed|over ?spend(ing)?|over the limit)\b/.test(q)) {
    const pool = a.budgets.filter((b) => !category || b.budget.scope === category);
    const ranked = (pool.length ? pool : a.budgets)
      .map((b) => ({ b, ratio: (b.projected ?? b.spent) / b.limit }))
      .sort((x, y) => y.ratio - x.ratio);
    if (!ranked.length)
      return make("budget-risk", "You have no budgets yet, so I can't tell which one is at risk. Set one and I will track it.", [], [{ label: "Create a budget", href: "/budgets" }]);
    const { b, ratio } = ranked[0];
    const name = b.budget.scope === "Total" ? "Your overall budget" : b.budget.scope;
    const projected = b.projected ?? b.spent;
    const over = projected - b.limit;
    return make(
      "budget-risk",
      over > 0
        ? `${name} is the most likely to go over. You have spent ${whole(b.spent)} of ${whole(b.limit)}, and the month is heading for about ${whole(projected)}, which is ${whole(over)} over.`
        : `None are projected to go over. ${name} is the closest, heading for ${whole(projected)} of ${whole(b.limit)} (${pct(ratio)}).`,
      [
        { label: "Likely range", value: `${whole(b.projectedLow ?? projected)} to ${whole(b.projectedHigh ?? projected)}` },
        { label: "Days left this month", value: String(f.daysRemaining) },
        ...ranked.slice(1, 3).map((r) => ({ label: `${r.b.budget.scope === "Total" ? "All spending" : r.b.budget.scope} projected`, value: `${pct(r.ratio)} of budget` })),
      ],
      [{ label: "See the warning", href: "/insights" }, { label: "Manage budgets", href: "/budgets" }],
    );
  }

  if (/\bsubscriptions?\b|\brecurring\b|\bstreaming\b/.test(q)) {
    const subs = activeRecurring(a.recurring).filter((r) => r.kind === "subscription").sort((x, y) => y.annualCost - x.annualCost);
    if (!subs.length)
      return make("subscriptions", "I have not found any repeating subscriptions. Detection needs about three charges from the same merchant.", [], [{ label: "Add one yourself", href: "/subscriptions" }]);
    const overlap = findOverlaps(a.recurring)[0];
    return make(
      "subscriptions",
      `${subs[0].name} costs you the most at ${exact(subs[0].amount)} per charge, or ${whole(subs[0].annualCost)} a year. All ${subs.length} active subscriptions add up to ${whole(a.recurringTotals.subscriptionsAnnual)} a year.${overlap ? ` You also pay for ${overlap.items.length} ${overlap.label.toLowerCase()} services: ${list(overlap.items.map((i) => i.name))}.` : ""}`,
      subs.slice(0, 5).map((s) => ({ label: s.name, value: `${whole(s.annualCost)} a year` })),
      [{ label: "Review subscriptions", href: "/subscriptions" }],
    );
  }

  if (/\bwhy\b|\b(higher|increase[ds]?|gone up|went up|compared?)\b/.test(q)) {
    const range = monthRange(a.month, today);
    const prevRange = comparableRange(range.start, range.end);
    const now = filterRange(txs, range);
    const before = filterRange(txs, prevRange);
    if (!before.length)
      return make("why-change", "There is no spending recorded for the same days last month, so I can't compare yet.", [{ label: "Spent this month", value: exact(totalExpenses(now)) }]);
    const prev = new Map(categoryTotals(before).map((c) => [c.category, c.total]));
    const cur = new Map(categoryTotals(now).map((c) => [c.category, c.total]));
    const deltas = [...new Set([...prev.keys(), ...cur.keys()])]
      .map((c) => ({ c, d: (cur.get(c) ?? 0) - (prev.get(c) ?? 0) }))
      .sort((x, y) => y.d - x.d);
    const total = totalExpenses(now) - totalExpenses(before);
    const up = deltas.filter((d) => d.d > 0).slice(0, 3);
    const down = deltas[deltas.length - 1];
    const oneOff = a.anomalies.filter((x) => x.tx.date >= range.start).sort((x, y) => y.tx.amount - x.tx.amount)[0];
    const signed = (v: number) => formatMoney(v, currency, { style: "whole", signed: true });
    return make(
      "why-change",
      `${total > 0 ? `You have spent ${whole(total)} more than over the same days last month.` : `It is not higher. You have spent ${whole(-total)} less than over the same days last month.`}${up.length ? ` The biggest increase${up.length > 1 ? "s are" : " is"} in ${list(up.map((x) => `${x.c} (${signed(x.d)})`))}.` : ""}${oneOff ? ` One unusual purchase stands out: ${exact(oneOff.tx.amount)} at ${oneOff.tx.merchant}.` : ""}`,
      [
        { label: `${formatDate(range.start)} to ${formatDate(range.end)}`, value: exact(totalExpenses(now)) },
        { label: `${formatDate(prevRange.start)} to ${formatDate(prevRange.end)}`, value: exact(totalExpenses(before)) },
        ...up.map((x) => ({ label: x.c, value: signed(x.d) })),
        ...(down && down.d < 0 ? [{ label: `${down.c} (lower)`, value: signed(down.d) }] : []),
      ],
      [
        ...(up[0] ? [{ label: `See ${up[0].c}`, href: `/transactions?category=${encodeURIComponent(up[0].c)}&start=${range.start}&end=${range.end}` }] : []),
        { label: "Open insights", href: "/insights" },
      ],
    );
  }

  const merchantKey = findMerchant(q, txs);
  if (merchantKey) {
    const hits = scoped.filter((t) => t.type === "expense" && normalizeMerchant(t.merchant) === merchantKey);
    const name = txs.find((t) => normalizeMerchant(t.merchant) === merchantKey)!.merchant;
    const sum = totalExpenses(hits);
    return make(
      "merchant",
      hits.length ? `You spent ${exact(sum)} at ${name} ${period.label}, over ${hits.length} purchase${hits.length === 1 ? "" : "s"}.` : `I found no spending at ${name} ${period.label}.`,
      hits.length ? [{ label: "Average purchase", value: exact(Math.round(sum / hits.length)) }] : [],
      [{ label: "See the transactions", href: `/transactions?search=${encodeURIComponent(name)}` }],
    );
  }

  if (/\bhealth score\b|\bfinancial health\b|\bmy score\b/.test(q)) {
    const h = a.health;
    return make(
      "health",
      h.complete
        ? `Your financial health score is ${h.score} out of 100 (${h.band}). ${h.improvements[0] ? `Your biggest opportunity is ${h.improvements[0].label.toLowerCase()}. ${h.improvements[0].detail}` : ""} It is this app's own indicator, not a credit score.`
        : `Your score is not complete yet: ${h.earned} of ${h.available} measurable points. ${h.components.find((c) => c.points === null)?.detail ?? ""}`,
      h.components.map((c) => ({ label: c.label, value: c.points === null ? "Not measured" : `${Math.round(c.points)} of ${c.max}` })),
      [{ label: "See the breakdown", href: "/dashboard" }],
    );
  }

  if (/\b(unusual|strange|suspicious|anomal\w+|odd|out of the ordinary)\b/.test(q)) {
    const recent = [...a.anomalies].sort((x, y) => y.tx.date.localeCompare(x.tx.date)).slice(0, 4);
    return make(
      "unusual",
      recent.length
        ? `${recent.length === 1 ? "One purchase stands" : `${recent.length} purchases stand`} out against your usual amounts. That does not mean anything is wrong. Check that you recognise ${recent.length === 1 ? "it" : "them"}.`
        : "Nothing stands out. Your recent purchases are in line with your usual amounts.",
      recent.map((x) => ({ label: `${x.tx.merchant}, ${formatDate(x.tx.date)}`, value: exact(x.tx.amount) })),
      recent.length ? [{ label: "See them", href: `/transactions?ids=${recent.map((x) => x.tx.id).join(",")}` }] : [],
    );
  }

  if (/\b(balance|upcoming|bills?|due|enough money)\b/.test(q) && !category) {
    const due = scheduledCharges(a.recurring, today, addDays(today, 30));
    const sum = due.reduce((s, d) => s + d.amount, 0);
    const balance = balanceAt(txs, ws.settings, today);
    return make(
      "balance",
      `Your recorded balance is ${exact(balance)}. ${due.length ? `I expect ${due.length} recurring charge${due.length === 1 ? "" : "s"} in the next 30 days, adding up to ${exact(sum)}.` : "I do not expect any recurring charges in the next 30 days."}`,
      due.slice(0, 5).map((d) => ({ label: `${d.name}, ${formatDate(d.date)}`, value: exact(d.amount) })),
      [{ label: "See upcoming charges", href: "/subscriptions" }],
    );
  }

  if (/\b(forecast|predict\w*|project(ed|ion)|end of (the )?month|month[- ]end|will i spend|on track)\b/.test(q)) {
    const c = category ? f.byCategory.find((x) => x.category === category) : null;
    const p = c ?? f;
    return make(
      "forecast",
      `At your current pace, ${c ? `${c.category} spending` : "your spending"} should finish the month around ${whole(p.expected)}, most likely between ${whole(p.low)} and ${whole(p.high)}.${f.limitation ? ` ${f.limitation}` : ""}`,
      [
        { label: "Spent so far", value: whole(p.spent) },
        { label: "Known charges still due", value: whole(p.scheduled) },
        { label: "Everyday spending expected", value: `${whole(p.dailyRate)} a day for ${f.daysRemaining} days` },
      ],
      [{ label: "See the forecast", href: "/dashboard" }],
    );
  }

  if (/\b(largest|biggest|most expensive|highest)\b.*\b(purchase|expense|transaction|payment)s?\b/.test(q)) {
    const top = scoped.filter((t) => t.type === "expense").sort((x, y) => y.amount - x.amount).slice(0, 5);
    return make(
      "largest",
      top.length ? `Your largest expense ${period.label} was ${exact(top[0].amount)} at ${top[0].merchant} on ${formatDate(top[0].date)}.` : `There are no expenses ${period.label}.`,
      top.slice(1).map((t) => ({ label: `${t.merchant}, ${formatDate(t.date)}`, value: exact(t.amount) })),
      [{ label: "Sort by amount", href: `/transactions?type=expense&sort=amount-desc&${spanQuery}` }],
    );
  }

  if (/\b(sav(e|ed|ing|ings))\b/.test(q)) {
    const income = totalIncome(scoped);
    const expenses = totalExpenses(scoped);
    const rate = savingsRate(income, expenses);
    return make(
      "savings",
      rate === null
        ? `There is no income recorded ${period.label}, so I can't work out a savings rate.`
        : income >= expenses
          ? `You kept ${exact(income - expenses)} ${period.label}, which is ${pct(rate)} of your income.`
          : `You spent ${exact(expenses - income)} more than you earned ${period.label}.`,
      [{ label: "Income", value: exact(income) }, { label: "Expenses", value: exact(expenses) }],
      [{ label: "Grow it in the simulator", href: "/simulator?preset=save10" }],
    );
  }

  if (category) {
    const hits = scoped.filter((t) => t.type === "expense" && t.category === category);
    const sum = totalExpenses(hits);
    const all = totalExpenses(scoped);
    const budget = period.range.start === monthStart(a.month) ? a.budgets.find((b) => b.budget.scope === category) : undefined;
    const top = merchantTotals(hits).slice(0, 3);
    return make(
      "category",
      hits.length
        ? `You spent ${exact(sum)} on ${category} ${period.label}, which is ${pct(all ? sum / all : 0)} of your spending.${budget ? ` Your budget is ${whole(budget.limit)}, so ${budget.remaining >= 0 ? `${whole(budget.remaining)} is left` : `you are ${whole(-budget.remaining)} over`}.` : ""}`
        : `I found no ${category} spending ${period.label}.`,
      [...(hits.length ? [{ label: "Purchases", value: String(hits.length) }] : []), ...top.map((m) => ({ label: m.merchant, value: exact(m.total) }))],
      [{ label: "See the transactions", href: `/transactions?category=${encodeURIComponent(category)}&${spanQuery}` }],
    );
  }

  if (/\b(income|earn(ed)?|salary|paid)\b/.test(q)) {
    const hits = scoped.filter((t) => t.type === "income");
    return make(
      "income",
      `You recorded ${exact(totalIncome(hits))} of income ${period.label}.`,
      hits.slice(-4).map((t) => ({ label: `${t.merchant}, ${formatDate(t.date)}`, value: exact(t.amount) })),
      [{ label: "See income", href: `/transactions?type=income&${spanQuery}` }],
    );
  }

  if (/\b(where|most|top|biggest|largest|breakdown|categor(y|ies))\b/.test(q)) {
    const totals = categoryTotals(scoped);
    if (!totals.length) return make("top-spending", `There are no expenses ${period.label}.`);
    const flexible = totals.find((t) => t.category !== "Rent" && t.category !== "Utilities");
    const merchants = merchantTotals(scoped.filter((t) => t.category === totals[0].category));
    return make(
      "top-spending",
      `Most of it went to ${totals[0].category}: ${exact(totals[0].total)}, or ${pct(totals[0].share)} of your spending ${period.label}.${flexible && flexible !== totals[0] ? ` Your largest flexible category is ${flexible.category} at ${exact(flexible.total)}.` : merchants[0] ? ` The top merchant there is ${merchants[0].merchant}.` : ""}`,
      totals.slice(0, 5).map((t) => ({ label: t.category, value: `${exact(t.total)} (${pct(t.share)})` })),
      [{ label: "See the full report", href: "/reports" }],
    );
  }

  if (/\b(spen[dt]|spending|expenses?|cost)\b/.test(q)) {
    const sum = totalExpenses(scoped);
    const count = scoped.filter((t) => t.type === "expense").length;
    return make(
      "total",
      `You spent ${exact(sum)} ${period.label}, over ${count} expense${count === 1 ? "" : "s"}.`,
      categoryTotals(scoped).slice(0, 3).map((t) => ({ label: t.category, value: exact(t.total) })),
      [{ label: "See the transactions", href: `/transactions?type=expense&${spanQuery}` }],
    );
  }

  return make("unknown", "I did not understand that one. I can answer questions about your spending, budgets, subscriptions, forecast and savings. Try one of the suggestions below.");
}

/** Facts a language model may use. Totals and names only: no notes, ids or account details. */
export function buildFactSheet(question: string, ws: Workspace, a: Analysis) {
  const currency = ws.settings.baseCurrency;
  const m = (v: number) => formatMoney(v, currency, { style: "whole" });
  const range = monthRange(a.month, a.today);
  const now = filterRange(ws.transactions, range);
  const previous = filterRange(ws.transactions, comparableRange(range.start, range.end));
  const base = project(a.baseline);
  return {
    direct_answer: answerQuestion(question, ws, a),
    today: a.today,
    currency,
    this_month: {
      income: m(totalIncome(now)),
      expenses: m(totalExpenses(now)),
      by_category: categoryTotals(now).map((c) => `${c.category}: ${m(c.total)} (${Math.round(c.share * 100)}%)`),
      top_merchants: merchantTotals(now).slice(0, 5).map((x) => `${x.merchant}: ${m(x.total)}`),
    },
    same_days_last_month: {
      expenses: m(totalExpenses(previous)),
      by_category: categoryTotals(previous).map((c) => `${c.category}: ${m(c.total)}`),
    },
    forecast: { expected: m(a.forecast.expected), low: m(a.forecast.low), high: m(a.forecast.high), days_remaining: a.forecast.daysRemaining },
    typical_month: {
      income: m(a.baseline.income),
      expenses: m(base.expenses),
      savings: m(base.savings),
      ...Object.fromEntries(SPEND_KEYS.map((k) => [k, m(a.baseline[k])])),
    },
    budgets: a.budgets.map((b) => `${b.budget.scope}: ${m(b.spent)} spent of ${m(b.limit)}, projected ${m(b.projected ?? b.spent)}`),
    subscriptions: activeRecurring(a.recurring).filter((r) => r.kind === "subscription").map((r) => `${r.name}: ${m(r.annualCost)} a year`),
    warnings: a.warnings.slice(0, 5).map((w) => w.message),
    ways_to_save: a.insights.filter((i) => i.saving).slice(0, 5).map((i) => `${i.action} About ${m(i.saving!)} a month.`),
  };
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const canonical = (s: string) => String(Number(s.replace(/,/g, "")));

/**
 * True when every figure in a model's reply also appears in the facts or in the
 * question. Counting words such as "3 steps" are allowed up to 12, unless the
 * number carries a currency or percent sign.
 */
export function isGrounded(reply: string, facts: unknown, question: string): boolean {
  const known = new Set((`${JSON.stringify(facts)} ${question}`.match(NUMBER) ?? []).map(canonical));
  for (const match of reply.matchAll(NUMBER)) {
    if (known.has(canonical(match[0]))) continue;
    const before = reply.slice(Math.max(0, match.index - 2), match.index);
    const after = reply.slice(match.index + match[0].length, match.index + match[0].length + 9);
    const isMoney = /[$€£₹¥]\s?$/.test(before) || /^\s?(%|percent|USD|EUR|GBP|INR|JPY)/.test(after);
    if (isMoney || Number(match[0].replace(/,/g, "")) > 12 || match[0].includes(".")) return false;
  }
  return true;
}

