import { cloudConfigured } from "@/lib/neon/config";
import { hasSession, neonAuth } from "@/lib/neon/server";
import { allow, clientAddress, isCrossSite, ok, problem } from "@/lib/server/guard";

/** The only sign-in requests this app makes, with how many each visitor may send per minute. */
const ALLOWED = new Map([
  ["sign-in/email", 10],
  ["sign-up/email", 5],
  ["sign-out", 20],
  ["email-otp/verify-email", 10],
  ["email-otp/send-verification-otp", 3],
  ["email-otp/request-password-reset", 3],
  ["email-otp/reset-password", 10],
]);

export async function GET(request: Request, context: RouteContext<"/api/auth/[...path]">) {
  if ((await context.params).path.join("/") !== "get-session") return problem(404, "Not found.");
  if (!cloudConfigured || !(await hasSession())) return ok(null);
  return neonAuth().handler().GET(request, context);
}

export async function POST(request: Request, context: RouteContext<"/api/auth/[...path]">) {
  if (!cloudConfigured) return problem(503, "Accounts are not configured.");
  if (isCrossSite(request)) return problem(403, "This request came from another site.");
  const path = (await context.params).path.join("/");
  const limit = ALLOWED.get(path);
  if (!limit) return problem(404, "Not found.");
  if (!allow(`auth:${path}:${clientAddress(request)}`, limit, 60_000)) return problem(429, "Too many attempts. Try again in a minute.", { "Retry-After": "60" });
  return neonAuth().handler().POST(request, context);
}
