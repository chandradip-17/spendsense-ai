import { NextResponse } from "next/server";
import { getServerClient } from "@/lib/supabase/server";

/** Finishes email confirmation. Always lands on a fixed page, so it cannot be used as an open redirect. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const client = await getServerClient();
  const failed = !client || !code || (await client.auth.exchangeCodeForSession(code)).error;
  return NextResponse.redirect(`${origin}${failed ? "/login?error=link" : "/settings?signed-in=1"}`);
}
