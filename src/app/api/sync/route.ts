import { workspaceSchema } from "@/lib/schemas";
import { allow, isCrossSite, ok, problem, readJson } from "@/lib/server/guard";
import { getServerClient } from "@/lib/supabase/server";
import { changesSchema } from "@/lib/sync";

export const maxDuration = 30;

async function session() {
  const client = await getServerClient();
  if (!client) return { error: problem(503, "Accounts are not configured.") };
  const { user } = (await client.auth.getUser()).data;
  if (!user) return { error: problem(401, "Sign in to sync.") };
  if (!allow(`sync:${user.id}`, 60, 60_000)) return { error: problem(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" }) };
  return { client, user };
}

export async function GET() {
  const s = await session();
  if (s.error) return s.error;
  const { data, error } = await s.client.rpc("load_workspace");
  const parsed = workspaceSchema.safeParse(data?.workspace);
  if (error || !parsed.success) {
    console.error(`[sync] load failed: ${error?.code ?? "unexpected shape"}`);
    return problem(502, "Your data could not be loaded.");
  }
  return ok({ userId: s.user.id, isNew: data.isNew === true, workspace: parsed.data });
}

/** Applies one batch in a single database transaction, as the signed-in user. */
export async function POST(request: Request) {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const s = await session();
  if (s.error) return s.error;
  const read = await readJson(request, changesSchema, 4_000_000);
  if ("error" in read) return read.error;
  const { error } = await s.client.rpc("apply_changes", { changes: read.data });
  if (error) {
    console.error(`[sync] save failed: ${error.code}`);
    return problem(502, "Your changes could not be saved.");
  }
  return ok({ saved: true });
}

/** Deletes every row the signed-in user has stored. */
export async function DELETE(request: Request) {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const s = await session();
  if (s.error) return s.error;
  const { error } = await s.client.rpc("delete_my_data");
  if (error) {
    console.error(`[sync] delete failed: ${error.code}`);
    return problem(502, "Your data could not be deleted.");
  }
  return ok({ deleted: true });
}
