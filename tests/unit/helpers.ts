import type { Transaction, Workspace } from "@/lib/types";
import { createEmptyWorkspace } from "@/lib/demo/seed";

let n = 0;
export function tx(p: Partial<Transaction> & Pick<Transaction, "date" | "amount">): Transaction {
  n += 1;
  const type = p.type ?? "expense";
  return {
    id: `t${n}`,
    merchant: "Shop",
    currency: "USD",
    type,
    category: type === "income" ? "Income" : "Other",
    paymentMethod: "Cash",
    description: "",
    tags: [],
    recurring: false,
    receiptId: null,
    original: null,
    createdAt: `${p.date}T12:00:00.000Z`,
    ...p,
  };
}

export function workspace(p: Partial<Workspace> = {}): Workspace {
  return { ...createEmptyWorkspace("USD"), ...p };
}
