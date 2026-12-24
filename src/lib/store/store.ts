"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { normalizeMerchant } from "@/lib/finance/calculations";
import { todayISO } from "@/lib/finance/dates";
import { convertMinor, minorFactor } from "@/lib/finance/money";
import type { RecurringItem } from "@/lib/finance/recurring";
import { createDemoWorkspace, createEmptyWorkspace } from "@/lib/demo/seed";
import { workspaceSchema } from "@/lib/schemas";
import type {
  Budget,
  BudgetScope,
  Category,
  Currency,
  ISODate,
  Receipt,
  SavingsGoal,
  Scenario,
  Settings,
  SubscriptionRecord,
  SubscriptionStatus,
  Transaction,
  Workspace,
} from "@/lib/types";
import { newId } from "@/lib/utils";

export type WorkspaceKind = Workspace["kind"];
export type NewTransaction = Omit<Transaction, "id" | "createdAt" | "currency">;

interface State {
  active: WorkspaceKind;
  workspaces: Record<WorkspaceKind, Workspace>;
  /** Day the demo data was generated for, and whether it has been edited since. */
  demoDate: ISODate;
  demoEdited: boolean;
  /** Account whose data is in the personal workspace, if any. */
  cloudUser: string | null;
}

interface Actions {
  setActive: (kind: WorkspaceKind) => void;
  resetDemo: (currency?: Currency) => void;
  replacePersonal: (ws: Workspace, cloudUser: string | null) => void;
  clearPersonal: () => void;

  addTransactions: (items: NewTransaction[]) => Transaction[];
  updateTransaction: (id: string, patch: Partial<NewTransaction>) => void;
  deleteTransactions: (ids: string[]) => void;
  restoreTransactions: (items: Transaction[]) => void;
  rememberMerchant: (merchant: string, category: Category) => void;
  forgetMerchant: (key: string) => void;

  saveBudget: (b: { scope: BudgetScope; amount: number; rollover: boolean }, id?: string) => void;
  deleteBudget: (id: string) => void;

  setSubscriptionStatus: (item: RecurringItem, status: SubscriptionStatus | "detected") => void;
  addManualSubscription: (manual: NonNullable<SubscriptionRecord["manual"]>) => void;

  saveGoal: (goal: Omit<SavingsGoal, "id">, id?: string) => void;
  deleteGoal: (id: string) => void;
  saveScenario: (s: Pick<Scenario, "name" | "inputs" | "baseline">) => void;
  deleteScenario: (id: string) => void;
  addReceipt: (r: Omit<Receipt, "createdAt">) => void;
  /** Forgets receipts whose purchase was deleted. Runs when the app opens, so Undo works until then. */
  dropUnusedReceipts: () => void;
  updateSettings: (patch: Partial<Omit<Settings, "baseCurrency">>) => void;
  convertCurrency: (to: Currency, rate: number) => void;
  markAlertsSeen: (ids: string[]) => void;
}

export type Store = State & Actions;

let onStorageError: (() => void) | null = null;
export function setStorageErrorHandler(fn: (() => void) | null) {
  onStorageError = fn;
}

/** localStorage that survives private mode, blocked storage and full quotas. */
const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      onStorageError?.();
    }
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name);
    } catch {}
  },
};

function initialState(): State {
  const today = todayISO();
  return {
    active: "demo",
    workspaces: { demo: createDemoWorkspace(today), personal: createEmptyWorkspace() },
    demoDate: today,
    demoEdited: false,
    cloudUser: null,
  };
}

/** Accept saved state only if it still matches the schema. */
export function reviveState(saved: unknown, fallback: State): State {
  if (!saved || typeof saved !== "object") return fallback;
  const s = saved as Partial<State>;
  const demo = workspaceSchema.safeParse(s.workspaces?.demo);
  const personal = workspaceSchema.safeParse(s.workspaces?.personal);
  // Untouched demo data is regenerated each day so its dates stay current.
  const keepDemo = demo.success && (s.demoEdited === true || s.demoDate === fallback.demoDate);
  return {
    active: s.active === "personal" && personal.success ? "personal" : "demo",
    workspaces: {
      demo: keepDemo ? demo.data : demo.success
        ? createDemoWorkspace(fallback.demoDate, demo.data.settings.baseCurrency)
        : fallback.workspaces.demo,
      personal: personal.success ? personal.data : fallback.workspaces.personal,
    },
    demoDate: keepDemo ? s.demoDate! : fallback.demoDate,
    demoEdited: keepDemo ? s.demoEdited === true : false,
    cloudUser: personal.success && typeof s.cloudUser === "string" ? s.cloudUser : null,
  };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const edit = (fn: (ws: Workspace) => Partial<Workspace>) =>
        set((s) => {
          const ws = s.workspaces[s.active];
          return {
            workspaces: { ...s.workspaces, [s.active]: { ...ws, ...fn(ws) } },
            demoEdited: s.demoEdited || s.active === "demo",
          };
        });

      return {
        ...initialState(),

        setActive: (active) => set({ active }),
        resetDemo: (currency) =>
          set((s) => {
            const today = todayISO();
            return {
              active: "demo",
              demoDate: today,
              demoEdited: false,
              workspaces: {
                ...s.workspaces,
                demo: createDemoWorkspace(today, currency ?? s.workspaces.demo.settings.baseCurrency),
              },
            };
          }),
        replacePersonal: (ws, cloudUser) =>
          set((s) => ({ workspaces: { ...s.workspaces, personal: ws }, cloudUser })),
        clearPersonal: () =>
          set((s) => ({
            cloudUser: null,
            workspaces: {
              ...s.workspaces,
              personal: createEmptyWorkspace(s.workspaces.personal.settings.baseCurrency),
            },
          })),

        addTransactions: (items) => {
          const { workspaces, active } = get();
          const currency = workspaces[active].settings.baseCurrency;
          const now = Date.now();
          const created = items.map((t, i) => ({
            ...t,
            currency,
            id: newId(),
            createdAt: new Date(now + i).toISOString(),
          }));
          edit((ws) => ({ transactions: [...ws.transactions, ...created] }));
          return created;
        },
        updateTransaction: (id, patch) =>
          edit((ws) => ({
            transactions: ws.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
          })),
        deleteTransactions: (ids) => {
          const drop = new Set(ids);
          edit((ws) => ({ transactions: ws.transactions.filter((t) => !drop.has(t.id)) }));
        },
        restoreTransactions: (items) =>
          edit((ws) => {
            const have = new Set(ws.transactions.map((t) => t.id));
            return { transactions: [...ws.transactions, ...items.filter((t) => !have.has(t.id))] };
          }),
        rememberMerchant: (merchant, category) =>
          edit((ws) => ({
            merchantRules: { ...ws.merchantRules, [normalizeMerchant(merchant)]: category },
          })),
        forgetMerchant: (key) =>
          edit((ws) => {
            const rules = { ...ws.merchantRules };
            delete rules[key];
            return { merchantRules: rules };
          }),

        saveBudget: (b, id) =>
          edit((ws) => {
            const existing = ws.budgets.find((x) => x.id === id || x.scope === b.scope);
            const next: Budget = existing
              ? { ...existing, ...b }
              : { ...b, id: newId(), createdAt: new Date().toISOString() };
            return {
              budgets: existing
                ? ws.budgets.map((x) => (x.id === existing.id ? next : x))
                : [...ws.budgets, next],
            };
          }),
        deleteBudget: (id) => edit((ws) => ({ budgets: ws.budgets.filter((b) => b.id !== id) })),

        setSubscriptionStatus: (item, status) =>
          edit((ws) => {
            const existing = ws.subscriptions.find((r) => r.merchantKey === item.key);
            const others = ws.subscriptions.filter((r) => r.merchantKey !== item.key);
            if (status === "detected" && !existing?.manual) return { subscriptions: others };
            return {
              subscriptions: [
                ...others,
                {
                  id: existing?.id ?? newId(),
                  merchantKey: item.key,
                  status: status === "detected" ? "confirmed" : status,
                  statusDate: todayISO(),
                  manual: existing?.manual ?? null,
                },
              ],
            };
          }),
        addManualSubscription: (manual) =>
          edit((ws) => {
            const merchantKey = normalizeMerchant(manual.name);
            return {
              subscriptions: [
                ...ws.subscriptions.filter((r) => r.merchantKey !== merchantKey),
                { id: newId(), merchantKey, status: "confirmed", statusDate: todayISO(), manual },
              ],
            };
          }),

        saveGoal: (goal, id) =>
          edit((ws) => ({
            goals: id
              ? ws.goals.map((g) => (g.id === id ? { ...goal, id } : g))
              : [...ws.goals, { ...goal, id: newId() }],
          })),
        deleteGoal: (id) => edit((ws) => ({ goals: ws.goals.filter((g) => g.id !== id) })),
        saveScenario: (s) =>
          edit((ws) => ({
            scenarios: [{ ...s, id: newId(), createdAt: new Date().toISOString() }, ...ws.scenarios].slice(0, 100),
          })),
        deleteScenario: (id) =>
          edit((ws) => ({ scenarios: ws.scenarios.filter((s) => s.id !== id) })),
        addReceipt: (r) =>
          edit((ws) => ({ receipts: [{ ...r, createdAt: new Date().toISOString() }, ...ws.receipts] })),
        dropUnusedReceipts: () =>
          set((s) => {
            const ws = s.workspaces.personal;
            const used = new Set(ws.transactions.map((t) => t.receiptId));
            const receipts = ws.receipts.filter((r) => used.has(r.id));
            return receipts.length === ws.receipts.length ? {} : { workspaces: { ...s.workspaces, personal: { ...ws, receipts } } };
          }),
        updateSettings: (patch) => edit((ws) => ({ settings: { ...ws.settings, ...patch } })),

        convertCurrency: (to, rate) =>
          edit((ws) => {
            const from = ws.settings.baseCurrency;
            if (from === to) return {};
            const c = (v: number) => (v === 0 ? 0 : Math.sign(v) * Math.max(1, convertMinor(Math.abs(v), from, to, rate)));
            const inputs = <T extends Record<string, number>>(o: T) =>
              Object.fromEntries(Object.entries(o).map(([k, v]) => [k, c(v)])) as T;
            return {
              settings: {
                ...ws.settings,
                baseCurrency: to,
                openingBalance: c(ws.settings.openingBalance),
                lowBalanceThreshold: c(ws.settings.lowBalanceThreshold),
              },
              transactions: ws.transactions.map((t) => {
                const amount = c(t.amount);
                // Keep the first recorded amount as the original.
                const source = t.original ?? { amount: t.amount, currency: from };
                const effective =
                  amount / minorFactor(to) / (source.amount / minorFactor(source.currency));
                return {
                  ...t,
                  currency: to,
                  amount: source.currency === to ? source.amount : amount,
                  original: source.currency === to ? null : { ...source, rate: effective },
                };
              }),
              budgets: ws.budgets.map((b) => ({ ...b, amount: c(b.amount) })),
              subscriptions: ws.subscriptions.map((s) => ({
                ...s,
                manual: s.manual && { ...s.manual, amount: c(s.manual.amount) },
              })),
              goals: ws.goals.map((g) => ({ ...g, target: c(g.target), saved: c(g.saved) })),
              scenarios: ws.scenarios.map((s) => ({
                ...s,
                inputs: inputs({ ...s.inputs }),
                baseline: inputs({ ...s.baseline }),
              })),
            };
          }),
        // Reading a notification is not an edit to the demo data.
        markAlertsSeen: (ids) =>
          set((s) => {
            const ws = s.workspaces[s.active];
            const seenAlerts = [...new Set([...ws.seenAlerts, ...ids])].slice(-200);
            return { workspaces: { ...s.workspaces, [s.active]: { ...ws, seenAlerts } } };
          }),
      };
    },
    {
      name: "spendsense-v1",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ active, workspaces, demoDate, demoEdited, cloudUser }) => ({
        active,
        workspaces,
        demoDate,
        demoEdited,
        cloudUser,
      }),
      merge: (saved, current) => ({ ...current, ...reviveState(saved, current) }),
    },
  ),
);
