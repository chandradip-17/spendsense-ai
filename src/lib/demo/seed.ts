import type {
  Category,
  Currency,
  ISODate,
  PaymentMethod,
  Transaction,
  Workspace,
} from "@/lib/types";
import { addDays, addMonthKey, addMonths, eachDay, monthOf, monthStart, weekday, diffDays, daysInMonth } from "@/lib/finance/dates";
import { minorFactor } from "@/lib/finance/money";

/**
 * Synthetic demo data. Every date is relative to `today`, every amount comes
 * from a fixed hash, so the same day always produces the same workspace.
 *
 * The scale is a rough price level per currency for a believable demo. It is
 * NOT an exchange rate and is never used to convert real amounts.
 */
const DEMO_SCALE: Record<Currency, { scale: number; step: number }> = {
  USD: { scale: 1, step: 0.01 },
  EUR: { scale: 0.95, step: 0.01 },
  GBP: { scale: 0.85, step: 0.01 },
  INR: { scale: 22, step: 1 },
  JPY: { scale: 140, step: 10 },
};

/** Days before today at which dining and shopping start to climb. */
const SURGE_DAYS = 38;

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function createDemoWorkspace(today: ISODate, currency: Currency = "USD"): Workspace {
  const { scale, step } = DEMO_SCALE[currency];
  const factor = minorFactor(currency);
  const money = (usd: number) =>
    Math.max(1, Math.round((Math.round((usd * scale) / step) * step) * factor));

  const transactions: Transaction[] = [];
  let n = 0;
  const add = (
    date: ISODate,
    merchant: string,
    usd: number,
    category: Category,
    extra: Partial<Pick<Transaction, "description" | "tags" | "recurring" | "paymentMethod">> = {},
  ) => {
    if (date > today) return;
    n += 1;
    transactions.push({
      id: `demo-${String(n).padStart(4, "0")}`,
      merchant,
      amount: money(usd),
      currency,
      type: category === "Income" ? "income" : "expense",
      category,
      date,
      paymentMethod: extra.paymentMethod ?? ("Credit card" as PaymentMethod),
      description: extra.description ?? "",
      tags: extra.tags ?? [],
      recurring: extra.recurring ?? false,
      receiptId: null,
      original: null,
      createdAt: `${date}T12:00:00.000Z`,
    });
  };

  const firstMonth = addMonthKey(monthOf(today), -6);
  const start = monthStart(firstMonth);

  // Income and fixed charges, by calendar month.
  for (let i = 0; i <= 6; i++) {
    const month = addMonthKey(firstMonth, i);
    const on = (day: number) => `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, "0")}`;
    const bank = { paymentMethod: "Bank transfer" as const, recurring: true };
    const sub = { recurring: true, tags: ["subscription"] };
    add(on(1), "Northwind Studio Payroll", 3900, "Income", { ...bank, description: "Monthly salary" });
    add(on(2), "Parkside Apartments", 1450, "Rent", { ...bank, description: "Monthly rent" });
    add(on(8), "Comcast Internet", 60, "Utilities", { ...bank, description: "Home internet" });
    add(on(12), "City Power & Water", 66 + hash(i, 1) * 22, "Utilities", { ...bank, description: "Electricity and water" });
    add(on(20), "T-Mobile", 45, "Utilities", { ...bank, description: "Phone plan" });
    add(on(5), "Netflix", i >= 4 ? 17.99 : 15.49, "Subscriptions", sub);
    add(on(9), "Spotify", 11.99, "Subscriptions", sub);
    add(on(14), "Hulu", 18.99, "Subscriptions", sub);
    add(on(17), "iCloud+", 2.99, "Subscriptions", sub);
    add(on(22), "Adobe Creative Cloud", 22.99, "Subscriptions", sub);
    add(on(18), "Planet Fitness", 24.99, "Health", { ...sub, description: "Gym membership" });
    add(on(11), "Coursera", 49, "Education", { ...sub, description: "Data analytics certificate" });
    if (i % 2 === 1)
      add(on(16), "Freelance design invoice", 380 + Math.round(hash(i, 2) * 180), "Income", {
        paymentMethod: "Bank transfer",
        description: "Side project",
        tags: ["freelance"],
      });
  }

  // Everyday spending, by distance from today so recent habits stay recent.
  const pick = <T,>(list: T[], r: number) => list[Math.floor(r * list.length)];
  for (const date of eachDay(start, today)) {
    const ago = diffDays(date, today);
    const r = (salt: number) => hash(ago + 1, salt);
    const day = weekday(date);
    const surge = ago <= SURGE_DAYS;

    if (ago % 5 === 1)
      add(date, pick(["Trader Joe's", "Whole Foods", "Trader Joe's"], r(10)), 40 + r(11) * 26, "Food and Dining", {
        description: "Groceries",
        paymentMethod: "Debit card",
      });
    if (r(12) < (surge ? 0.5 : 0.4))
      add(date, "Starbucks", 5.2 + r(13) * 2.6, "Food and Dining", { description: "Coffee", paymentMethod: "Digital wallet" });
    if (surge ? ago % 4 === 2 : ago % 10 === 3)
      add(date, pick(["DoorDash", "Uber Eats", "DoorDash"], r(15)), 21 + r(16) * 13, "Food and Dining", {
        description: "Food delivery",
        tags: ["delivery"],
      });
    const alternate = ago % 14 < 7;
    if (surge ? day === 6 || (day === 5 && alternate) : day === 6 && alternate)
      add(date, pick(["Chipotle", "Sakura Sushi", "The Corner Bistro", "Luigi's Pizza"], r(18)), 24 + r(19) * 24, "Food and Dining", {
        description: "Dinner out",
        tags: ["dining"],
      });
    if (r(20) < 0.2) add(date, "Uber", 9 + r(21) * 13, "Transport", { description: "Ride" });
    if (ago % 12 === 4) add(date, "Shell", 34 + r(22) * 12, "Transport", { description: "Fuel" });
    if (surge ? ago % 5 === 3 : ago % 9 === 3)
      add(date, pick(["Amazon", "Target", "Uniqlo", "Amazon"], r(24)), 22 + r(25) * 40, "Shopping", {
        description: pick(["Home supplies", "Clothes", "Household items"], r(26)),
      });
    if (day === 6 && r(27) < 0.6)
      add(date, pick(["AMC Theatres", "Steam", "Bowlero"], r(28)), 14 + r(29) * 18, "Entertainment");
    if (ago % 17 === 9) add(date, "CVS Pharmacy", 11 + r(30) * 18, "Health");
    if (ago % 38 === 21) add(date, "Great Clips", 28 + r(31) * 9, "Personal Care", { description: "Haircut" });
  }

  // One-off events.
  add(addDays(today, -13), "Best Buy", 429, "Shopping", { description: "Noise-cancelling headphones", tags: ["one-off"] });
  add(addDays(today, -96), "Airbnb", 264, "Travel", { description: "Weekend trip", tags: ["trip"] });
  add(addDays(today, -94), "Amtrak", 78, "Travel", { description: "Weekend trip", tags: ["trip"] });
  add(addDays(today, -58), "Campus Bookstore", 63.5, "Education", { description: "Course textbook" });

  const created = `${addMonths(monthStart(monthOf(today)), -4)}T09:00:00.000Z`;
  const budget = (id: string, scope: Workspace["budgets"][number]["scope"], usd: number, rollover = false) => ({
    id: `demo-budget-${id}`,
    scope,
    amount: money(usd),
    rollover,
    createdAt: created,
  });

  return {
    kind: "demo",
    settings: {
      displayName: "Alex",
      baseCurrency: currency,
      openingBalance: money(2100),
      lowBalanceThreshold: money(200),
    },
    transactions,
    budgets: [
      // Scaled to the month so the budget sits just under the pace in February too.
      budget("food", "Food and Dining", Math.round((daysInMonth(monthOf(today)) * 23.5) / 10) * 10),
      budget("transport", "Transport", 290),
      budget("utilities", "Utilities", 220),
      budget("entertainment", "Entertainment", 140, true),
      budget("subscriptions", "Subscriptions", 90),
    ],
    subscriptions: [],
    goals: [
      {
        id: "demo-goal",
        name: "Emergency fund",
        target: money(6000),
        saved: money(2700),
        startDate: addMonths(today, -8),
        targetDate: addMonths(today, 7),
      },
    ],
    scenarios: [],
    receipts: [],
    merchantRules: {},
    seenAlerts: [],
  };
}

export function createEmptyWorkspace(currency: Currency = "USD"): Workspace {
  return {
    kind: "personal",
    settings: {
      displayName: "",
      baseCurrency: currency,
      openingBalance: 0,
      lowBalanceThreshold: 200 * minorFactor(currency) * (currency === "INR" ? 20 : currency === "JPY" ? 100 : 1),
    },
    transactions: [],
    budgets: [],
    subscriptions: [],
    goals: [],
    scenarios: [],
    receipts: [],
    merchantRules: {},
    seenAlerts: [],
  };
}
