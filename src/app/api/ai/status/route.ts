import { getProvider } from "@/lib/ai/server/provider";
import { ok } from "@/lib/server/guard";

export const dynamic = "force-dynamic";

export function GET() {
  const provider = getProvider();
  return ok({ llm: provider !== null, provider: provider?.name ?? null });
}
