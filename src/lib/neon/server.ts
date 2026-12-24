import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";
import { cookies } from "next/headers";
import { cloudConfigured } from "./config";

const SESSION_COOKIE = "__Secure-neon-auth.session_token";

let auth: ReturnType<typeof createNeonAuth> | undefined;
/** The connection to Neon Auth. Call only when accounts are configured. */
export function neonAuth() {
  return (auth ??= createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
    logLevel: "error",
  }));
}

/** Tells visitors who never signed in apart without a request to Neon. */
export const hasSession = async () => (await cookies()).has(SESSION_COOKIE);

export interface ServerUser {
  id: string;
  /** Proves to the database who is asking. Valid for a few minutes. */
  token: string;
}

/** The user as confirmed by Neon Auth, never just read from a cookie. Throws if it cannot be reached. */
export async function getServerUser(): Promise<ServerUser | null> {
  if (!cloudConfigured || !(await hasSession())) return null;
  const { data, error } = await neonAuth().token();
  if (error?.status === 401) return null;
  const token = data?.token;
  if (!token) throw new Error(`Neon Auth returned ${error?.status ?? "no token"}`);
  // This came straight from Neon Auth, and the Data API verifies the signature again.
  const { sub } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as { sub: string };
  return { id: sub, token };
}

export class DatabaseError extends Error {
  constructor(readonly code: string) {
    super(`Database error ${code}`);
  }
}

/** Runs a database function as the user, so row-level security applies to everything it does. */
export async function callDatabase(user: ServerUser, name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const res = await fetch(`${process.env.NEON_DATA_API_URL}/rpc/${name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${user.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let code = String(res.status);
    try {
      code = (JSON.parse(text) as { code?: string }).code ?? code;
    } catch {
      // Not every failure has a JSON body. The status is enough.
    }
    throw new DatabaseError(code);
  }
  return text ? JSON.parse(text) : null;
}
