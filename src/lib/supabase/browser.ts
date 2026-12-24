"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cloudConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

let client: Promise<SupabaseClient> | null = null;

/** Downloads the Supabase library only when accounts are configured. */
export function getBrowserClient(): Promise<SupabaseClient> | null {
  if (!cloudConfigured) return null;
  return (client ??= import("@supabase/ssr").then((m) => m.createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY)));
}
