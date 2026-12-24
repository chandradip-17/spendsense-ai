import type { Category, Currency, ISODate, TransactionType } from "./types";
import { suggestCategory } from "./categorize";
import { addDays, addMonths, diffDays, isValidISODate, weekday } from "./finance/dates";
import { parseAmount } from "./finance/money";

export interface ParsedExpense {
  merchant: string;
  /** Minor units, or null when no amount was found. */
  amount: number | null;
  /** Set only when the text names a currency. */
  currency: Currency | null;
  type: TransactionType;
  category: Category;
  date: ISODate;
  description: string;
  /** What the parser had to assume, shown to the user before saving. */
  notes: string[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";

function detectCurrency(text: string): Currency | null {
  if (/₹|\b(rs|inr|rupees?)\b/i.test(text)) return "INR";
  if (/€|\b(eur|euros?)\b/i.test(text)) return "EUR";
  if (/£|\b(gbp|pounds?|quid)\b/i.test(text)) return "GBP";
  if (/¥|\b(jpy|yen)\b/i.test(text)) return "JPY";
  if (/\$|\b(usd|dollars?|bucks)\b/i.test(text)) return "USD";
  return null;
}

function buildDate(year: number, month: number, day: number): ISODate | null {
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isValidISODate(iso) ? iso : null;
}

function extractDate(text: string, today: ISODate): { date: ISODate | null; match: string } {
  const lower = text.toLowerCase();
  let m: RegExpMatchArray | null;
  const recent = (month: number, day: number, year?: string) => {
    if (year) return buildDate(Number(year), month, day);
    // Without a year, use the most recent past occurrence.
    const thisYear = Number(today.slice(0, 4));
    const candidate = buildDate(thisYear, month, day);
    return candidate && candidate > today ? buildDate(thisYear - 1, month, day) : candidate;
  };
  if ((m = lower.match(/\b(\d{4}-\d{2}-\d{2})\b/)) && isValidISODate(m[1])) return { date: m[1], match: m[0] };
  if ((m = lower.match(/\bday before yesterday\b/))) return { date: addDays(today, -2), match: m[0] };
  if ((m = lower.match(/\byesterday\b|\blast night\b/))) return { date: addDays(today, -1), match: m[0] };
  if ((m = lower.match(/\btoday\b|\btonight\b|\bjust now\b|\bthis (morning|afternoon|evening)\b/)))
    return { date: today, match: m[0] };
  if ((m = lower.match(/\b(\d{1,3}) days? ago\b/))) return { date: addDays(today, -Number(m[1])), match: m[0] };
  if ((m = lower.match(/\b(a|one|\d{1,2}) weeks? ago\b|\blast week\b/)))
    return { date: addDays(today, -7 * (Number(m[1]) || 1)), match: m[0] };
  if ((m = lower.match(/\blast month\b/))) return { date: addMonths(today, -1), match: m[0] };
  if ((m = lower.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH_RE}\\b(?:,? (\\d{4}))?`)))) {
    const d = recent(MONTHS.indexOf(m[2]) + 1, Number(m[1]), m[3]);
    if (d) return { date: d, match: m[0] };
  }
  if ((m = lower.match(new RegExp(`\\b${MONTH_RE} (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`)))) {
    const d = recent(MONTHS.indexOf(m[1]) + 1, Number(m[2]), m[3]);
    if (d) return { date: d, match: m[0] };
  }
  if ((m = lower.match(new RegExp(`\\b(?:last |on |this )?(${DAYS.join("|")})\\b`)))) {
    const back = (weekday(today) - DAYS.indexOf(m[1]) + 7) % 7 || (/last/.test(m[0]) ? 7 : 0);
    return { date: addDays(today, -back), match: m[0] };
  }
  return { date: null, match: "" };
}

const titleCase = (s: string) =>
  s.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Deterministic parser for phrases such as "Spent 450 on lunch at Starbucks yesterday". */
export function parseExpense(
  input: string,
  today: ISODate,
  baseCurrency: Currency,
  rules: Record<string, Category> = {},
): ParsedExpense {
  const notes: string[] = [];
  const text = input.replace(/\s+/g, " ").trim().slice(0, 200);
  const currency = detectCurrency(text);

  const { date: found, match } = extractDate(text, today);
  let date = found ?? today;
  if (!found) notes.push("No date found, so today is used.");
  if (diffDays(today, date) > 0) {
    date = today;
    notes.push("The date was in the future, so today is used.");
  }
  const i = match ? text.toLowerCase().indexOf(match) : -1;
  // Drop the date along with a leading "on", so it is not read as an item.
  let rest =
    i >= 0 ? `${text.slice(0, i).replace(/\bon\s*$/i, "")} ${text.slice(i + match.length)}` : text;

  let amount: number | null = null;
  const money = rest.match(
    /(?:[$€£₹¥]|\b(?:rs\.?|inr|usd|eur|gbp|jpy)\s?)?\s?(\d[\d,]*(?:\.\d+)?)(k\b)?\s?(?:[€£₹¥]|\b(?:rupees?|dollars?|bucks|euros?|pounds?|quid|yen|rs|inr|usd|eur|gbp|jpy)\b)?/i,
  );
  if (money) {
    amount = parseAmount(money[1], currency ?? baseCurrency);
    if (amount !== null && money[2]) amount *= 1000;
    rest = rest.replace(money[0], " ");
  }
  if (amount === null) notes.push("No amount found.");

  const isIncome = /\b(received|earned|got paid|salary|paycheck|refund(ed)?|income|deposit(ed)?)\b/i.test(rest);
  rest = rest.replace(/\s+/g, " ").trim();

  // The merchant follows "at", "from", "to" or "via"; the item follows "on" or "for".
  const STOP = "(?=\\s+(?:on|for|at|from|to|via|with|using)\\b|[.,;!]|$)";
  const grab = (words: string) =>
    rest.match(new RegExp(`\\b(?:${words})\\s+(?:the |a |an |my )?(.+?)${STOP}`, "i"))?.[1]?.trim() ?? "";
  let merchant = grab("at|from|to|via");
  let item = grab("on|for");
  if (!merchant && !item) {
    item = rest
      .replace(/\b(i|spent|paid|bought|buy|received|earned|got|paid|was|a|an|the|some|my|for|on)\b/gi, " ")
      .replace(/[.,;!]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (!merchant) {
    merchant = item;
    if (merchant) notes.push("No merchant named, so the description is used.");
  }
  item = item.replace(/[.,;!]+$/, "");

  const type: TransactionType = isIncome ? "income" : "expense";
  const suggestion = suggestCategory(merchant, item, rules);
  const category: Category =
    type === "income" ? "Income" : suggestion.category === "Income" ? "Other" : suggestion.category;
  if (type === "expense" && suggestion.source === "none") notes.push("No category match, so Other is used.");

  return {
    merchant: titleCase(merchant).slice(0, 80),
    amount,
    currency,
    type,
    category,
    date,
    description: item ? item[0].toUpperCase() + item.slice(1) : "",
    notes,
  };
}
