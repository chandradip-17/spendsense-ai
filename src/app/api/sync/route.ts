import { z } from "zod";
import { callDatabase } from "@/lib/neon/server";
import { workspaceSchema } from "@/lib/schemas";
import { databaseFailure, isCrossSite, ok, problem, readJson, requireUser } from "@/lib/server/guard";
import { changesSchema } from "@/lib/sync";

export const maxDuration = 30;

const loadedSchema = z.object({ isNew: z.boolean(), workspace: workspaceSchema });

export async function GET() {
  const { user, stop } = await requireUser("sync", 60);
  if (stop) return stop;
  try {
    return ok({ userId: user.id, ...loadedSchema.parse(await callDatabase(user, "load_workspace")) });
  } catch (error) {
    return databaseFailure("load", error, "Your data could not be loaded.");
  }
}

/** Applies one batch in a single database transaction, as the signed-in user. */
export async function POST(request: Request) {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const { user, stop } = await requireUser("sync", 60);
  if (stop) return stop;
  const read = await readJson(request, changesSchema, 4_000_000);
  if ("error" in read) return read.error;
  try {
    await callDatabase(user, "apply_changes", { changes: read.data });
    return ok({ saved: true });
  } catch (error) {
    return databaseFailure("save", error, "Your changes could not be saved.");
  }
}

/** Deletes every row and receipt image the signed-in user has stored. */
export async function DELETE(request: Request) {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const { user, stop } = await requireUser("sync", 60);
  if (stop) return stop;
  try {
    await callDatabase(user, "delete_my_data");
    return ok({ deleted: true });
  } catch (error) {
    return databaseFailure("delete", error, "Your data could not be deleted.");
  }
}
