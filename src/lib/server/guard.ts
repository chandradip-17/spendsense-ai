import "server-only";
import type { z } from "zod";
import { cloudConfigured } from "@/lib/neon/config";
import { DatabaseError, getServerUser, type ServerUser } from "@/lib/neon/server";

export const problem = (status: number, error: string, headers?: HeadersInit) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });
export const ok = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

/** Browsers send Origin on cross-site posts, so another site cannot use a visitor's session. */
export function isCrossSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return true;
  }
}

/** Read a body without ever buffering more than `max` bytes. Null when it is too large. */
export async function readLimited(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T, max: number): Promise<{ data: z.infer<T> } | { error: Response }> {
  const bytes = await readLimited(request, max);
  if (!bytes) return { error: problem(413, "The request is too large.") };
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { error: problem(400, "The request is not valid JSON.") };
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { data: parsed.data } : { error: problem(400, "The request is not in the expected format.") };
}

/**
 * Sliding-window limits kept in memory. Each server instance counts on its own,
 * so use a shared store such as Redis if you run many instances.
 */
const hits = new Map<string, number[]>();
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 3_600_000) hits.delete(k);
  return true;
}

export const clientAddress = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

/** The signed-in user, or the response to send when there is none. */
export async function requireUser(name: string, perMinute: number): Promise<{ user: ServerUser; stop?: undefined } | { user?: undefined; stop: Response }> {
  if (!cloudConfigured) return { stop: problem(503, "Accounts are not configured.") };
  const user = await getServerUser().catch(() => undefined);
  if (user === undefined) return { stop: problem(502, "The account service could not be reached.") };
  if (!user) return { stop: problem(401, "Sign in first.") };
  if (!allow(`${name}:${user.id}`, perMinute, 60_000)) return { stop: problem(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" }) };
  return { user };
}

/** Records what kind of failure happened, never the data involved. */
export function databaseFailure(name: string, error: unknown, message: string): Response {
  console.error(`[data] ${name} failed: ${error instanceof DatabaseError ? error.code : error instanceof Error ? error.name : "unknown"}`);
  return problem(502, message);
}

/** Checks shared by every AI route. Returns a response when the request must stop. */
export async function guardAi(request: Request, name: string, perMinute: number): Promise<Response | null> {
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  let who = clientAddress(request);
  if (process.env.AI_REQUIRE_AUTH === "true") {
    const user = await getServerUser().catch(() => null);
    if (!user) return problem(401, "Sign in to use AI features.");
    who = user.id;
  }
  // The second limit caps the total spend of this instance, whoever is calling.
  if (!allow(`${name}:${who}`, perMinute, 60_000) || !allow("ai:all", Number(process.env.AI_HOURLY_LIMIT) || 300, 3_600_000))
    return problem(429, "Too many requests. Try again in a minute.", { "Retry-After": "60" });
  return null;
}

/** Records what kind of failure happened, never the question, figures or image. */
export function aiFailure(name: string, error: unknown): Response {
  const status = typeof error === "object" && error && "status" in error ? String(error.status) : "none";
  console.error(`[ai] ${name} failed: ${error instanceof Error ? error.constructor.name : "unknown"}, status ${status}`);
  return problem(502, "The AI service did not return a usable result.");
}
