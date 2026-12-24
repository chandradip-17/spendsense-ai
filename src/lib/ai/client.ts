"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import type { ReceiptFields } from "@/lib/receipts/parse";
import { categorySchema, currencySchema } from "@/lib/schemas";
import type { Currency, ISODate, Workspace } from "@/lib/types";

/** What the server can do. Both are false offline or without configuration. */
export interface AiStatus {
  llm: boolean;
  provider: string | null;
}

const OFF: AiStatus = { llm: false, provider: null };
let status: AiStatus = OFF;
let requested = false;
const listeners = new Set<() => void>();
const statusSchema = z.object({ llm: z.boolean(), provider: z.string().nullable() });

async function load() {
  requested = true;
  try {
    const res = await fetch("/api/ai/status", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return;
    status = statusSchema.parse(await res.json());
    listeners.forEach((l) => l());
  } catch {
    // Offline or no server: the deterministic engine covers every feature.
  }
}

export function useAiStatus(): AiStatus {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      if (!requested) void load();
      return () => listeners.delete(notify);
    },
    () => status,
    () => OFF,
  );
}

const categorizeSchema = z.object({ category: categorySchema.nullable() });

/** Ask the model for a category. Resolves to null on any failure. */
export async function categorizeWithAi(merchant: string, signal: AbortSignal) {
  try {
    const res = await fetch("/api/ai/categorize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ merchant }),
      signal,
    });
    return res.ok ? categorizeSchema.parse(await res.json()).category : null;
  } catch {
    return null;
  }
}

const answerSchema = z.object({ text: z.string().min(1).max(2000) });

/**
 * Ask the server for a model-written answer. The server recalculates every
 * figure itself. Resolves to null when the built-in answer should be used.
 */
export async function askServer(question: string, history: { role: "user" | "assistant"; text: string }[], ws: Workspace, today: ISODate) {
  try {
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, history: history.slice(-6), today, workspace: withoutPersonalDetails(ws) }),
      signal: AbortSignal.timeout(45_000),
    });
    return res.ok ? answerSchema.parse(await res.json()).text : null;
  } catch {
    return null;
  }
}

/** Notes, tags, names and receipts are not needed to answer, so they stay on the device. */
function withoutPersonalDetails(ws: Workspace): Workspace {
  return {
    ...ws,
    settings: { ...ws.settings, displayName: "" },
    transactions: ws.transactions.map((t) => ({ ...t, description: "", tags: [], receiptId: null })),
    receipts: [],
    scenarios: [],
    seenAlerts: [],
  };
}

const visionSchema = z.object({
  merchant: z.string().max(80).nullable(),
  date: z.string().nullable(),
  total: z.number().int().positive().nullable(),
  tax: z.number().int().nonnegative().nullable(),
  category: categorySchema,
  currency: currencySchema.nullable(),
});

export async function readReceiptWithAi(file: Blob, currency: Currency): Promise<ReceiptFields> {
  const body = new FormData();
  body.set("image", file);
  body.set("currency", currency);
  const res = await fetch("/api/ai/receipt", { method: "POST", body, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error("The AI service could not read this receipt.");
  return visionSchema.parse(await res.json());
}
