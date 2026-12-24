/** Core domain types. All monetary values are integers in minor currency units. */

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "JPY"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const EXPENSE_CATEGORIES = [
  "Food and Dining",
  "Transport",
  "Shopping",
  "Education",
  "Entertainment",
  "Health",
  "Utilities",
  "Rent",
  "Subscriptions",
  "Travel",
  "Personal Care",
  "Other",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORIES = [...EXPENSE_CATEGORIES, "Income"] as const;
export type Category = (typeof CATEGORIES)[number];

export const PAYMENT_METHODS = [
  "Credit card",
  "Debit card",
  "Cash",
  "Bank transfer",
  "Digital wallet",
  "UPI",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type TransactionType = "income" | "expense";

/** ISO calendar date, `YYYY-MM-DD`, in the user's local calendar. */
export type ISODate = string;
/** `YYYY-MM` */
export type MonthKey = string;

export interface ForeignAmount {
  /** Minor units of the original currency. */
  amount: number;
  currency: Currency;
  /** Base-currency major units per one major unit of the original currency. */
  rate: number;
}

export interface Transaction {
  id: string;
  merchant: string;
  /** Always positive, always in the workspace base currency. */
  amount: number;
  currency: Currency;
  type: TransactionType;
  category: Category;
  date: ISODate;
  paymentMethod: PaymentMethod;
  description: string;
  tags: string[];
  recurring: boolean;
  receiptId: string | null;
  /** Present only when the purchase was made in another currency. */
  original: ForeignAmount | null;
  createdAt: string;
}

export type BudgetScope = ExpenseCategory | "Total";

export interface Budget {
  id: string;
  scope: BudgetScope;
  amount: number;
  rollover: boolean;
  createdAt: string;
}

export type BillingFrequency =
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "yearly";

export type SubscriptionStatus = "confirmed" | "dismissed" | "canceled";

/** A user decision about a detected recurring payment, or a manually added one. */
export interface SubscriptionRecord {
  id: string;
  merchantKey: string;
  status: SubscriptionStatus;
  statusDate: ISODate;
  manual: {
    name: string;
    amount: number;
    frequency: BillingFrequency;
    nextDate: ISODate;
    category: ExpenseCategory;
  } | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target: number;
  saved: number;
  startDate: ISODate;
  targetDate: ISODate;
}

export interface ScenarioInputs {
  income: number;
  food: number;
  transport: number;
  shopping: number;
  subscriptions: number;
  entertainment: number;
  other: number;
  savingsTarget: number;
}

export interface Scenario {
  id: string;
  name: string;
  inputs: ScenarioInputs;
  baseline: ScenarioInputs;
  createdAt: string;
}

export interface Receipt {
  id: string;
  fileName: string;
  /** Small data-URL thumbnail, or null in cloud mode when stored remotely. */
  thumbnail: string | null;
  storagePath: string | null;
  extraction: "ocr" | "vision" | "sample" | "manual";
  createdAt: string;
}

export interface Settings {
  displayName: string;
  baseCurrency: Currency;
  /** Balance before the first recorded transaction. */
  openingBalance: number;
  /** Warn when upcoming bills would leave less than this. */
  lowBalanceThreshold: number;
}

export interface Workspace {
  kind: "demo" | "personal";
  settings: Settings;
  transactions: Transaction[];
  budgets: Budget[];
  subscriptions: SubscriptionRecord[];
  goals: SavingsGoal[];
  scenarios: Scenario[];
  receipts: Receipt[];
  /** merchantKey → category, learned from user corrections. */
  merchantRules: Record<string, Category>;
  /** Notification ids the user has already seen. */
  seenAlerts: string[];
}
