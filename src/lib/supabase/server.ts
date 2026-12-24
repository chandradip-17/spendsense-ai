import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cloudConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

/** Acts as the signed-in user, so row-level security applies to every query. */
export async function getServerClient() {
  if (!cloudConfigured) return null;
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) store.set(name, value, options);
      },
    },
  });
}

/** The user as confirmed by the auth server, never just read from the cookie. */
export async function getServerUser() {
  const client = await getServerClient();
  return client ? (await client.auth.getUser()).data.user : null;
}
