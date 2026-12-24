import { z } from "zod";
import { buildFactSheet, isGrounded } from "@/lib/ai/assistant";
import { getProvider } from "@/lib/ai/server/provider";
import { analyze } from "@/lib/finance/analysis";
import { isValidISODate } from "@/lib/finance/dates";
import { workspaceSchema } from "@/lib/schemas";
import { aiFailure, guardAi, ok, problem, readJson } from "@/lib/server/guard";

export const maxDuration = 60;

const body = z.object({
  question: z.string().trim().min(1).max(500),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) })).max(6),
  today: z.string().refine(isValidISODate),
  workspace: workspaceSchema,
});

/** Figures are recalculated here, so the model only ever sees numbers from the engine. */
export async function POST(request: Request) {
  const provider = getProvider();
  if (!provider) return problem(503, "No AI model is configured.");
  const stop = await guardAi(request, "chat", 15);
  if (stop) return stop;
  const read = await readJson(request, body, 4_000_000);
  if ("error" in read) return read.error;
  const { question, history, today, workspace } = read.data;
  const facts = buildFactSheet(question, workspace, analyze(workspace, today));
  try {
    const text = await provider.answer({ question, history, facts });
    // A reply with a figure that is not in the facts is discarded; the app shows its own answer.
    if (!isGrounded(text, facts, question)) return problem(422, "The reply contained a figure that could not be verified.");
    return ok({ text });
  } catch (error) {
    return aiFailure("chat", error);
  }
}
