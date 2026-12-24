import { z } from "zod";
import { getProvider } from "@/lib/ai/server/provider";
import { aiFailure, guardAi, ok, problem, readJson } from "@/lib/server/guard";

export const maxDuration = 60;

/** Merchant name only. Notes are private and strict parsing refuses them. */
const body = z.strictObject({ merchant: z.string().trim().min(1).max(80) });

export async function POST(request: Request) {
  const provider = getProvider();
  if (!provider) return problem(503, "No AI model is configured.");
  const stop = await guardAi(request, "categorize", 30);
  if (stop) return stop;
  const read = await readJson(request, body, 4_000);
  if ("error" in read) return read.error;
  try {
    return ok({ category: await provider.categorize(read.data) });
  } catch (error) {
    return aiFailure("categorize", error);
  }
}
