import { getProvider } from "@/lib/ai/server/provider";
import { MAX_RECEIPT_BYTES, receiptMediaType, validateReceiptFile } from "@/lib/receipts/parse";
import { currencySchema } from "@/lib/schemas";
import { aiFailure, guardAi, ok, problem, readLimited } from "@/lib/server/guard";

export const maxDuration = 60;

export async function POST(request: Request) {
  const provider = getProvider();
  if (!provider) return problem(503, "No AI model is configured.");
  const stop = await guardAi(request, "receipt", 6);
  if (stop) return stop;
  const bytes = await readLimited(request, MAX_RECEIPT_BYTES + 10_000);
  if (!bytes) return problem(413, "This image is larger than 8 MB.");
  let image: FormDataEntryValue | null;
  let currency;
  try {
    const form = await new Response(bytes, { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
    image = form.get("image");
    currency = currencySchema.safeParse(form.get("currency"));
  } catch {
    return problem(400, "The request is not in the expected format.");
  }
  if (!(image instanceof Blob) || !currency.success) return problem(400, "The request is not in the expected format.");
  const invalid = await validateReceiptFile(image);
  if (invalid) return problem(415, invalid);
  const data = new Uint8Array(await image.arrayBuffer());
  try {
    // The image is held in memory for this request only.
    return ok(await provider.readReceipt({ data, mediaType: receiptMediaType(data)!, currency: currency.data }));
  } catch (error) {
    return aiFailure("receipt", error);
  }
}
