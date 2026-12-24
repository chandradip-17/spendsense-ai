import { z } from "zod";
import { callDatabase } from "@/lib/neon/server";
import { MAX_STORED_IMAGE_BYTES, RECEIPT_TYPES, receiptMediaType } from "@/lib/receipts/parse";
import { databaseFailure, isCrossSite, ok, problem, readLimited, requireUser } from "@/lib/server/guard";

const imageSchema = z.object({ mime: z.enum(RECEIPT_TYPES), data: z.string() }).nullable();

/** Shows a receipt image to its owner. */
export async function GET(_request: Request, context: RouteContext<"/api/receipts/[id]">) {
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return problem(404, "Not found.");
  const { user, stop } = await requireUser("receipts", 60);
  if (stop) return stop;
  try {
    const image = imageSchema.parse(await callDatabase(user, "load_receipt_image", { image_id: id.data }));
    if (!image) return problem(404, "Not found.");
    return new Response(Buffer.from(image.data, "base64"), {
      headers: { "Content-Type": image.mime, "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" },
    });
  } catch (error) {
    return databaseFailure("image load", error, "The image could not be loaded.");
  }
}

export async function PUT(request: Request, context: RouteContext<"/api/receipts/[id]">) {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return problem(404, "Not found.");
  const { user, stop } = await requireUser("receipts", 60);
  if (stop) return stop;
  const bytes = await readLimited(request, MAX_STORED_IMAGE_BYTES);
  if (!bytes) return problem(413, "This image is too large.");
  const mime = receiptMediaType(bytes);
  if (!mime) return problem(415, "Only JPG, PNG and WebP images can be stored.");
  try {
    await callDatabase(user, "save_receipt_image", { image_id: id.data, image_mime: mime, image_data: Buffer.from(bytes).toString("base64") });
    return ok({ saved: true });
  } catch (error) {
    return databaseFailure("image save", error, "The image could not be saved.");
  }
}
