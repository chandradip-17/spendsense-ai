import "server-only";
import type { ReceiptFields } from "@/lib/receipts/parse";
import type { Currency, ExpenseCategory } from "@/lib/types";
import { anthropicProvider } from "./anthropic";

/** Anything that can fill these three jobs can replace the default provider. */
export interface AiProvider {
  /** Shown in the interface, for example "Claude". */
  name: string;
  answer(input: { question: string; history: { role: "user" | "assistant"; text: string }[]; facts: unknown }): Promise<string>;
  categorize(input: { merchant: string }): Promise<ExpenseCategory | null>;
  readReceipt(input: { data: Uint8Array; mediaType: ReceiptMediaType; currency: Currency }): Promise<ReceiptFields>;
}

export type ReceiptMediaType = "image/jpeg" | "image/png" | "image/webp";

/** The model answered, but not with something usable (refused, cut off or malformed). */
export class AiUnusableError extends Error {}

/** Null when nothing is configured. The app then uses its built-in engines. */
export function getProvider(): AiProvider | null {
  const { AI_PROVIDER, ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN } = process.env;
  if (AI_PROVIDER === "none") return null;
  // AI_PROVIDER=anthropic lets the SDK find a local `ant auth login` profile.
  return ANTHROPIC_API_KEY || ANTHROPIC_AUTH_TOKEN || AI_PROVIDER === "anthropic" ? anthropicProvider : null;
}
